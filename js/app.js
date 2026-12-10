import { FOODS, DEFAULT_PANTRY, CATEGORIES, QA_TABS, FAMILY_OF, finalize, OLD_UNIT_G } from './foods.js?v=4';
import {
  NUTRIENTS, ACTIVITY, GOALS, ageOf, bmi, bmiLabel, energy, targets, nutrientsFor, sumItems, analyse,
} from './nutrition.js';
import { makePlan } from './planner.js';
import { lineChart, barChart } from './charts.js';

// ---------- storage (stays in this browser only) ----------
const KEY = 'diet-tracker.v1';
const blank = () => ({
  version: 2, profile: null, pantry: DEFAULT_PANTRY.slice(), customFoods: [],
  log: {}, weights: [], sleep: [], plan: { mode: null, seed: 1, kcal: null, protein: null },
});
let state = load();
function load() {
  let s;
  try { s = { ...blank(), version: 1, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return blank(); }
  return migrate(s);
}
// Version 2 changed some serving sizes (e.g. curd bowl 200 g → cup 150 g).
// Rescale old entries so the grams eaten stay the same.
function migrate(s) {
  if ((s.version || 1) < 2) {
    const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
    for (const list of Object.values(s.log || {})) {
      for (const it of list) {
        const old = OLD_UNIT_G[it.foodId];
        if (old && byId[it.foodId]) it.qty = Math.round(it.qty * old / byId[it.foodId].unitG * 100) / 100;
      }
    }
    s.version = 2;
  }
  s.customFoods = (s.customFoods || []).map(normCustom);
  return s;
}
function normCustom(f) {
  const CAT_TO_QA = { protein: 'protein', carb: 'rice', curry: 'curry', veg: 'curry', fruit: 'fruit', seed: 'fruit', snack: 'fruit', drink: 'drink', fat: 'addon', extra: 'addon' };
  if (!f.one) { f.one = f.unit || 'serving'; f.many = f.one; }
  f.qa = [CAT_TO_QA[f.cat] || 'addon'];
  return finalize(f);
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

// ---------- helpers ----------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const iso = d => d.toLocaleDateString('en-CA');
const today = () => iso(new Date());
const addDays = (s, n) => { const d = new Date(s + 'T00:00'); d.setDate(d.getDate() + n); return iso(d); };
const niceDate = s => new Date(s + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const shortDate = s => new Date(s + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const r0 = v => Math.round(v);
const r1 = v => Math.round(v * 10) / 10;
const amt = (v, unit) => (v < 10 && unit !== 'kcal' ? r1(v) : r0(v)).toLocaleString() + (unit ? ' ' + unit : '');
const uid = () => Math.random().toString(36).slice(2, 10);

const allFoods = () => FOODS.concat(state.customFoods);
const foodById = id => allFoods().find(f => f.id === id);
// 1.5 → "1½", 0.5 → "½"
const frac = q => {
  const w = Math.floor(q + 1e-9), r = Math.round((q - w) * 100) / 100;
  const sym = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' }[r];
  if (sym === undefined) return String(+q.toFixed(2));
  return (w || !sym ? String(w) : '') + sym;
};
const amountText = (f, q) => `${frac(q)} ${q > 1 ? f.many : f.one}`;
const weightText = (f, q) => { const w = f.unitG * q; return `${(w < 10 ? r1(w) : r0(w)).toLocaleString()} ${f.liquid && !f.solidWeight ? 'ml' : 'g'}`; };
const qtyText = (f, q) => `${amountText(f, q)} · ${weightText(f, q)}`;

const MEALS = ['Meal', 'Breakfast', 'Lunch', 'Snack', 'Dinner', 'Drink'];
const ui = { logDate: today(), nutrRange: '7', weightRange: '90', editLocked: false, qaTab: 'recent', qaQuery: '', qa: null };

function latestWeight() {
  const w = state.weights.slice().sort((a, b) => a.date.localeCompare(b.date));
  return w.length ? w[w.length - 1] : null;
}
function energyNow() {
  const w = latestWeight();
  return state.profile && w ? energy(state.profile, w.kg) : null;
}
function tgtNow() {
  const en = energyNow();
  return targets(state.profile, en?.target, en);
}
function dayItems(d) { return state.log[d] || []; }
function dayTotals(d) { return sumItems(dayItems(d), foodById); }

function avgTotals(days) {
  const dates = Array.from({ length: days }, (_, i) => addDays(today(), -i)).filter(d => dayItems(d).length);
  if (!dates.length) return { totals: null, n: 0 };
  const sum = {};
  for (const d of dates) for (const [k, v] of Object.entries(dayTotals(d))) sum[k] = (sum[k] || 0) + v;
  for (const k of Object.keys(sum)) sum[k] /= dates.length;
  return { totals: sum, n: dates.length };
}

function chip(st) {
  return `<span class="chip chip-${st.key}"><span aria-hidden="true">${st.icon}</span>${st.label}</span>`;
}

// ---------- nutrient analysis block (shared) ----------
function analysisHTML(totals, { compact = false } = {}) {
  const tgt = tgtNow();
  const { rows, gaps } = analyse(totals, tgt, allFoods(), state.pantry);
  if (compact) {
    if (!gaps.length) return '<p class="ok-line"><span class="chip chip-good"><span aria-hidden="true">✓</span>OK</span> Every tracked vitamin and mineral is at 90 % or more of target.</p>';
    return `<ul class="gap-mini">${gaps.slice(0, 5).map(g => `
      <li><span class="gap-name">${g.label}</span>${chip(g.st)}<span class="muted">${r0(g.pct)} % of target</span></li>`).join('')}</ul>`;
  }
  const table = `
    <div class="nutr-table" role="table" aria-label="Nutrients versus daily target">
      <div class="nt-head" role="row"><span role="columnheader">Nutrient</span><span role="columnheader">Amount / target</span><span role="columnheader">% of target</span><span role="columnheader">Status</span></div>
      ${rows.map(r => `
        <div class="nt-row" role="row">
          <span role="cell" class="nt-name">${r.label}</span>
          <span role="cell" class="num">${amt(r.amount, '')} / ${amt(r.target, r.unit)}</span>
          <span role="cell" class="nt-bar"><span class="meter"><span class="meter-fill fill-${r.st.key}" style="width:${Math.min(r.pct, 100)}%"></span></span><span class="num">${r0(r.pct)}%</span></span>
          <span role="cell">${chip(r.st)}</span>
        </div>`).join('')}
    </div>`;
  const cards = gaps.length ? `
    <h3 class="sub-h">How to fix the gaps</h3>
    <div class="gap-cards">
      ${gaps.map(g => `
        <article class="card gap-card">
          <header><h4>${g.label}</h4>${chip(g.st)}</header>
          <p class="muted">${r0(g.pct)} % of your ${amt(g.target, g.unit)} target. ${esc(g.why)}</p>
          ${g.fromPantry.length ? `<p class="lbl">From your list</p><ul>${g.fromPantry.map(x => `<li>${esc(x.f.name)} <span class="muted">· ${amt(x.per, g.unit)} per ${esc(x.f.unit)}</span></li>`).join('')}</ul>` : ''}
          ${g.toAdd.length ? `<p class="lbl">Worth adding</p><ul>${g.toAdd.map(x => `<li>${esc(x.f.name)} <span class="muted">· ${amt(x.per, g.unit)} per ${esc(x.f.unit)}</span></li>`).join('')}</ul>` : ''}
          <p class="tip">${esc(g.tip)}</p>
        </article>`).join('')}
    </div>` : '<p class="ok-line">Nothing below 90 % — well balanced.</p>';
  return table + cards;
}

// ---------- views ----------
const views = { dashboard, log, plan, nutrients, weight, sleep, profile };

function needProfile() {
  return `<section class="card onboard">
    <h2>Welcome 👋</h2>
    <p>Set up your profile (age, gender, height, current weight) so the app can work out your calorie and nutrient targets.</p>
    <a class="btn primary" href="#profile">Set up profile</a>
  </section>`;
}

function dashboard() {
  if (!state.profile || !latestWeight()) return needProfile();
  const en = energyNow();
  const t = dayTotals(today());
  const w = latestWeight();
  const ws = state.weights.slice().sort((a, b) => a.date.localeCompare(b.date));
  const change = w.kg - ws[0].kg;
  const b = bmi(state.profile.heightCm, w.kg);
  const sl = state.sleep.slice().sort((a, b) => a.date.localeCompare(b.date));
  const last = sl[sl.length - 1];
  const wk = sl.filter(s => s.date > addDays(today(), -7));
  const avgSleep = wk.length ? wk.reduce((a, s) => a + s.hours, 0) / wk.length : null;
  const left = en.target - t.kcal;
  const { totals: wkTot, n } = avgTotals(7);
  return `
    <div class="tiles">
      <article class="card tile">
        <p class="tile-lbl">Calories today</p>
        <p class="tile-val">${r0(t.kcal).toLocaleString()}<span class="tile-unit"> / ${en.target.toLocaleString()} kcal</span></p>
        <span class="meter"><span class="meter-fill fill-series" style="width:${Math.min(t.kcal / en.target * 100, 100)}%"></span></span>
        <p class="muted">${left >= 0 ? `${r0(left).toLocaleString()} kcal left` : `${r0(-left).toLocaleString()} kcal over`}</p>
      </article>
      <article class="card tile">
        <p class="tile-lbl">Protein today</p>
        <p class="tile-val">${r0(t.protein)}<span class="tile-unit"> / ${en.proteinIdeal} g</span></p>
        <span class="meter"><span class="meter-fill fill-series" style="width:${Math.min(t.protein / en.proteinIdeal * 100, 100)}%"></span></span>
        <p class="muted">Minimum ${en.proteinMin} g</p>
      </article>
      <article class="card tile">
        <p class="tile-lbl">Weight</p>
        <p class="tile-val">${r1(w.kg)}<span class="tile-unit"> kg</span></p>
        <p class="${change < 0 ? 'delta-good' : 'muted'}">${change === 0 ? 'Starting point' : `${change < 0 ? '▼' : '▲'} ${r1(Math.abs(change))} kg since ${shortDate(ws[0].date)}`}</p>
        <p class="muted">BMI ${r1(b)} · ${bmiLabel(b)}</p>
      </article>
      <article class="card tile">
        <p class="tile-lbl">Sleep</p>
        <p class="tile-val">${last ? r1(last.hours) : '–'}<span class="tile-unit"> h last logged</span></p>
        <p class="muted">${avgSleep ? `7-day average ${r1(avgSleep)} h` : 'No sleep logged this week'}</p>
      </article>
    </div>
    <div class="grid2">
      <section class="card"><h2>Calories, last 14 days</h2><div class="chart" id="ch-kcal"></div></section>
      <section class="card"><h2>Weight</h2><div class="chart" id="ch-weight"></div></section>
      <section class="card"><h2>Sleep, last 14 nights</h2><div class="chart" id="ch-sleep"></div></section>
      <section class="card">
        <h2>Biggest nutrient gaps</h2>
        <p class="muted">Average of the last 7 days you logged food${n ? ` (${n} day${n > 1 ? 's' : ''})` : ''}.</p>
        ${wkTot ? analysisHTML(wkTot, { compact: true }) + '<a class="link" href="#nutrients">See all nutrients and how to fix them →</a>' : '<p class="empty">Log some food to see this.</p>'}
      </section>
    </div>`;
}
dashboard.charts = () => {
  const en = energyNow();
  if (!en) return;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i - 13));
  barChart($('#ch-kcal'), days.map(d => ({ label: shortDate(d), sub: niceDate(d), value: dayTotals(d).kcal })),
    { unit: 'kcal', target: en.target, label: 'Calories eaten per day for the last 14 days' });
  const ws = state.weights.slice().sort((a, b) => a.date.localeCompare(b.date)).filter(x => x.date > addDays(today(), -90));
  lineChart($('#ch-weight'), ws.map(x => ({ x: x.date, y: x.kg })), { unit: 'kg', fmt: v => r1(v), label: 'Weight over the last 90 days' });
  const sd = Object.fromEntries(state.sleep.map(s => [s.date, s.hours]));
  barChart($('#ch-sleep'), days.map(d => ({ label: shortDate(d), sub: niceDate(d), value: sd[d] || 0 })),
    { unit: 'h', band: [7, 9], fmt: v => r1(v), label: 'Hours slept per night, last 14 nights; shaded band is 7 to 9 hours' });
};

function log() {
  if (!state.profile) return needProfile();
  const d = ui.logDate;
  const items = dayItems(d);
  const t = dayTotals(d);
  const en = energyNow();
  const groups = MEALS.map(m => [m, items.filter(i => i.meal === m)]).filter(([, l]) => l.length);
  const tabs = qaTabs();
  if (!tabs.some(([k]) => k === ui.qaTab)) ui.qaTab = tabs[0][0];
  return `
    <div class="datebar">
      <button class="btn icon" data-act="day" data-n="-1" aria-label="Previous day">‹</button>
      <input type="date" id="log-date" value="${d}" max="${today()}">
      <button class="btn icon" data-act="day" data-n="1" aria-label="Next day" ${d >= today() ? 'disabled' : ''}>›</button>
      ${d !== today() ? '<button class="btn" data-act="day-today">Today</button>' : ''}
    </div>
    <section class="card totals-row">
      <div><span class="tile-lbl">Calories</span><strong>${r0(t.kcal).toLocaleString()}</strong><span class="muted"> / ${en ? en.target.toLocaleString() : '–'}</span></div>
      <div><span class="tile-lbl">Protein</span><strong>${r0(t.protein)} g</strong><span class="muted"> / ${en ? en.proteinIdeal : '–'}</span></div>
      <div><span class="tile-lbl">Carbs</span><strong>${r0(t.carbs)} g</strong></div>
      <div><span class="tile-lbl">Fat</span><strong>${r0(t.fat)} g</strong></div>
      <div><span class="tile-lbl">Fibre</span><strong>${r0(t.fiber)} g</strong></div>
    </section>
    <div class="grid2 log-grid">
      <section class="card qa-card">
        <h2>Quick add</h2>
        <input type="search" id="qa-q" class="qa-search" placeholder="Search all foods: idli, biryani, lassi…" value="${esc(ui.qaQuery || '')}" autocomplete="off" aria-label="Search foods">
        <div class="qa-tabs" role="tablist" aria-label="Food sections" ${ui.qaQuery ? 'hidden' : ''}>
          ${tabs.map(([k, l]) => `<button type="button" role="tab" class="qa-tab ${k === ui.qaTab ? 'on' : ''}" aria-selected="${k === ui.qaTab}" data-act="qa-tab" data-k="${k}">${l}</button>`).join('')}
        </div>
        <div class="qa-grid" id="qa-grid">${qaGridHTML()}</div>
        <p class="muted small">Tap a food, pick how much, and it's added to ${d === today() ? 'today' : niceDate(d)}.</p>
        <details class="custom">
          <summary>Food not in the list? Add your own</summary>
          <form id="custom-form">
            <label class="field"><span>Name</span><input id="cf-name" required maxlength="60"></label>
            <div class="row">
              <label class="field"><span>Serving name</span><input id="cf-unit" placeholder="e.g. plate, cup, piece" required maxlength="30"></label>
              <label class="field"><span>Grams or ml per serving</span><input type="number" id="cf-g" value="100" min="1" required></label>
            </div>
            <p class="lbl">Per serving</p>
            <div class="row row5">
              <label class="field"><span>kcal</span><input type="number" id="cf-kcal" min="0" step="any" required></label>
              <label class="field"><span>Protein g</span><input type="number" id="cf-p" min="0" step="any" value="0"></label>
              <label class="field"><span>Carbs g</span><input type="number" id="cf-c" min="0" step="any" value="0"></label>
              <label class="field"><span>Fat g</span><input type="number" id="cf-f" min="0" step="any" value="0"></label>
              <label class="field"><span>Fibre g</span><input type="number" id="cf-fi" min="0" step="any" value="0"></label>
            </div>
            <label class="field"><span>Type</span><select id="cf-cat">${CATEGORIES.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
            <button class="btn" type="submit">Save food</button>
          </form>
        </details>
      </section>
      <section class="card">
        <div class="card-head"><h2>${niceDate(d)}</h2>
          ${dayItems(addDays(d, -1)).length ? '<button class="btn small" data-act="copy-prev">Copy previous day</button>' : ''}</div>
        ${groups.length ? groups.map(([m, list]) => `
          <h3 class="sub-h">${m}</h3>
          <ul class="entries">${list.map(it => {
            const f = foodById(it.foodId); if (!f) return '';
            const nn = nutrientsFor(f, it.qty);
            return `<li>
              <div><strong>${esc(f.name)}</strong><span class="muted">${esc(qtyText(f, it.qty))}</span></div>
              <div class="entry-num"><span class="num">${r0(nn.kcal)} kcal</span><span class="muted num">${r1(nn.protein)} g protein</span></div>
              <div class="entry-btns">
                <button class="btn icon small" data-act="qty" data-id="${it.id}" data-n="-1" aria-label="Less">−</button>
                <button class="btn icon small" data-act="qty" data-id="${it.id}" data-n="1" aria-label="More">+</button>
                <button class="btn icon small danger" data-act="del-entry" data-id="${it.id}" aria-label="Remove">✕</button>
              </div></li>`;
          }).join('')}</ul>`).join('') : '<p class="empty">Nothing logged for this day yet.</p>'}
      </section>
    </div>
    ${items.length ? `<details class="card"><summary><h2 class="inline-h">Vitamins & minerals for this day</h2></summary>${analysisHTML(t)}</details>` : ''}
    <dialog id="qa-dlg" class="sheet" aria-labelledby="qd-name">
      <form id="qa-form" method="dialog">
        <header class="sheet-head">
          <div><h3 id="qd-name"></h3><p class="muted small" id="qd-serving"></p></div>
          <button type="button" class="btn icon small" data-act="qa-close" aria-label="Close">✕</button>
        </header>
        <div id="qd-variants-wrap">
          <p class="lbl">Type</p>
          <div class="variant-chips" id="qd-variants" role="radiogroup" aria-label="Type"></div>
        </div>
        <p class="lbl">How much?</p>
        <div class="qty-chips" id="qd-chips" role="group" aria-label="Common amounts"></div>
        <p class="lbl">Or type the amount</p>
        <div class="stepper">
          <button type="button" class="btn icon" id="qd-minus" aria-label="Less">−</button>
          <div class="stepper-val">
            <div class="qty-entry">
              <input type="number" id="qd-input" inputmode="decimal" min="0" step="any" aria-label="Amount">
              <select id="qd-unit" aria-label="Unit"></select>
            </div>
            <span class="muted small" id="qd-weight"></span>
          </div>
          <button type="button" class="btn icon" id="qd-plus" aria-label="More">+</button>
        </div>
        <div id="qd-sides-wrap">
          <p class="lbl">With</p>
          <div class="sides" id="qd-sides"></div>
        </div>
        <div class="qd-result" id="qd-result" aria-live="polite"></div>
        <p class="lbl">Meal</p>
        <div class="meal-chips" role="radiogroup" aria-label="Meal">
          ${MEALS.map(m => `<label><input type="radio" name="qd-meal" value="${m}"><span>${m}</span></label>`).join('')}
        </div>
        <button type="submit" class="btn primary wide" id="qd-add">Add</button>
      </form>
    </dialog>`;
}

// ---------- quick add ----------
function qaTabs() {
  const tabs = [];
  if (recentFoods().length) tabs.push(['recent', 'Recent']);
  tabs.push(...QA_TABS);
  if (state.customFoods.length) tabs.push(['mine', 'My foods']);
  return tabs;
}
function recentFoods() {
  const score = {};
  for (let i = 0; i < 21; i++) {
    for (const it of dayItems(addDays(today(), -i))) score[it.foodId] = (score[it.foodId] || 0) + 1 + (21 - i) / 21;
  }
  return Object.entries(score).sort((a, b) => b[1] - a[1]).map(([id]) => foodById(id)).filter(Boolean).slice(0, 12);
}
// Foods for the current tab or search, with related foods folded into one tile.
// The tile opens on the food that matched (e.g. the tab's or the searched preparation).
function qaList() {
  const q = (ui.qaQuery || '').trim().toLowerCase();
  let foods;
  if (q) {
    foods = allFoods().filter(f => f.name.toLowerCase().includes(q) || f.one.includes(q)
      || (FAMILY_OF[f.id]?.name.toLowerCase().includes(q)));
  } else if (ui.qaTab === 'recent') foods = recentFoods();
  else if (ui.qaTab === 'mine') foods = state.customFoods;
  else foods = allFoods().filter(f => f.qa?.includes(ui.qaTab) && !f.custom);
  const seen = new Set(), out = [];
  for (const f of foods) {
    const fam = FAMILY_OF[f.id];
    const key = fam ? fam.id : f.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ f, fam });
  }
  return out;
}
const sideName = id => (foodById(id)?.name || '').toLowerCase();
function qaGridHTML() {
  const list = qaList();
  if (!list.length) return `<p class="empty">No foods match “${esc(ui.qaQuery)}”. Add it as your own food below.</p>`;
  const logged = {};
  for (const it of dayItems(ui.logDate)) logged[it.foodId] = (logged[it.foodId] || 0) + it.qty;
  return list.map(({ f, fam }) => {
    const multi = fam && fam.members.length > 1;
    const name = fam ? fam.name : f.name;
    const meta = multi
      ? fam.members.slice(0, 3).map(m => m[1]).join(' · ') + (fam.members.length > 3 ? ` +${fam.members.length - 3}` : '')
      : `1 ${f.one} = ${weightText(f, 1)}`;
    const sides = fam?.sides ? `with ${fam.sides.slice(0, 2).map(([id]) => sideName(id)).join(', ')}…` : '';
    const ids = fam ? fam.members.map(m => m[0]) : [f.id];
    const done = ids.filter(id => logged[id]);
    const doneText = done.length === 1
      ? `✓ ${amountText(foodById(done[0]), logged[done[0]])}${multi ? ' ' + fam.members.find(m => m[0] === done[0])[1].toLowerCase() : ''} added`
      : done.length > 1 ? `✓ ${done.length} types added` : '';
    return `<button type="button" class="food-tile ${done.length ? 'logged' : ''}" data-act="qa-open" data-id="${f.id}">
      <span class="ft-name">${esc(name)}${multi ? ` <span class="ft-count">${fam.members.length} types</span>` : ''}</span>
      <span class="ft-meta">${esc(meta)}</span>
      ${sides ? `<span class="ft-meta ft-sides">${esc(sides)}</span>` : ''}
      ${doneText ? `<span class="ft-done">${esc(doneText)}</span>` : ''}
    </button>`;
  }).join('');
}
function defaultQty(f) {
  return f.step >= 1 && f.plan?.def ? f.plan.def : 1;
}
function qtyChoices(f) {
  if (f.step < 1) return [0.5, 1, 1.5, 2, 3];
  const d = defaultQty(f);
  return d > 5 || f.unitG < 5 ? [3, 5, 8, 10, 15] : [1, 2, 3, 4, 5];
}
function openQuickAdd(id) {
  const f = foodById(id);
  const dlg = $('#qa-dlg');
  if (!f || !dlg) return;
  const fam = FAMILY_OF[id] || null;
  ui.qa = { id, qty: defaultQty(f), mode: 'sv', fam, sides: {} };
  $('#qd-name').textContent = fam ? fam.name : f.name;
  const multi = fam && fam.members.length > 1;
  $('#qd-variants-wrap').hidden = !multi;
  $('#qd-sides-wrap').hidden = !fam?.sides;
  setVariant(id, true);
  const meal = f.liquid ? 'Drink'
    : state.profile?.pattern === 'three' ? (ui.qaTab === 'breakfast' ? 'Breakfast' : guessMeal()) : 'Meal';
  $$('input[name=qd-meal]').forEach(r => { r.checked = r.value === meal; });
  renderSides();
  updateQuickAdd();
  dlg.showModal();
}
// Switch the picker to another preparation in the same group (e.g. Paneer → Bhurji)
function setVariant(id, first = false) {
  const prev = foodById(ui.qa.id), f = foodById(id);
  if (!first) {
    // keep the amount if it's counted the same way (e.g. cups → cups), otherwise use the usual amount
    if (!(prev.one === f.one && prev.unitG === f.unitG)) ui.qa.qty = defaultQty(f);
    ui.qa.mode = 'sv';
  }
  ui.qa.id = id;
  const fam = ui.qa.fam;
  if (fam && fam.members.length > 1) {
    $('#qd-variants').innerHTML = fam.members.map(([mid, label]) =>
      `<button type="button" class="variant-chip ${mid === id ? 'on' : ''}" role="radio" aria-checked="${mid === id}" data-variant="${mid}">${esc(label)}</button>`).join('');
  }
  const wu = f.liquid && !f.solidWeight ? 'ml' : 'g';
  $('#qd-unit').innerHTML = `<option value="sv">${esc(f.many)}</option><option value="g">${wu}</option>`;
  const label = fam?.members.find(m => m[0] === id)?.[1];
  $('#qd-serving').textContent = `${fam && fam.members.length > 1 ? label + ': ' : ''}1 ${f.one} = ${weightText(f, 1)}`;
  $('#qd-chips').innerHTML = qtyChoices(f).map(q => `<button type="button" class="qty-chip" data-q="${q}">${esc(amountText(f, q))}</button>`).join('');
}
function renderSides() {
  const fam = ui.qa.fam;
  if (!fam?.sides) { $('#qd-sides').innerHTML = ''; return; }
  $('#qd-sides').innerHTML = fam.sides.map(([sid]) => {
    const sf = foodById(sid); if (!sf) return '';
    const q = ui.qa.sides[sid] || 0;
    return `<div class="side ${q ? 'on' : ''}">
      <button type="button" class="side-toggle" data-side="${sid}" aria-pressed="${!!q}">${q ? '✓' : '+'} ${esc(sf.name)}</button>
      ${q ? `<span class="side-qty">
        <button type="button" class="side-step" data-side="${sid}" data-n="-1" aria-label="Less ${esc(sf.name)}">−</button>
        <span>${esc(amountText(sf, q))}</span>
        <button type="button" class="side-step" data-side="${sid}" data-n="1" aria-label="More ${esc(sf.name)}">+</button>
      </span>` : ''}
    </div>`;
  }).join('');
}
const activeSides = () => Object.entries(ui.qa.sides || {}).filter(([, q]) => q > 0);
// fromTyping: the person is typing in the box, so don't overwrite what they typed
function updateQuickAdd(fromTyping = false) {
  const f = foodById(ui.qa.id), q = ui.qa.qty;
  const ok = q > 0 && isFinite(q);
  const input = $('#qd-input');
  if (!fromTyping) {
    const v = ui.qa.mode === 'sv' ? +q.toFixed(2) : Math.round(f.unitG * q * 10) / 10;
    input.value = ok ? v : '';
  }
  input.step = ui.qa.mode === 'sv' ? f.step : 'any';
  $('#qd-unit').value = ui.qa.mode;
  // the other way of reading the same amount
  $('#qd-weight').textContent = !ok ? '' : ui.qa.mode === 'sv' ? `= ${weightText(f, q)}` : `= ${amountText(f, Math.round(q * 100) / 100)}`;
  const sides = activeSides();
  const parts = [{ f, q: ok ? q : 0 }, ...sides.map(([sid, sq]) => ({ f: foodById(sid), q: sq }))];
  const nn = sumItems(parts.map(x => ({ foodId: x.f.id, qty: x.q })), foodById);
  const breakdown = sides.length && ok
    ? `<p class="qd-breakdown">${parts.map(x => `${esc(x.f.name)} ${esc(amountText(x.f, Math.round(x.q * 100) / 100))} · ${r0(nutrientsFor(x.f, x.q).kcal)} kcal`).join('<br>')}</p>`
    : '';
  $('#qd-result').innerHTML = ok
    ? `<div class="qd-kcal"><strong>${r0(nn.kcal).toLocaleString()}</strong> kcal${sides.length ? ' in total' : ''}</div>
       <div class="qd-macros">${[['Protein', r1(nn.protein)], ['Carbs', r0(nn.carbs)], ['Fat', r0(nn.fat)], ['Fibre', r1(nn.fiber)]]
         .map(([l, v]) => `<div><strong>${v} g</strong><span>${l}</span></div>`).join('')}</div>${breakdown}`
    : '<p class="muted qd-empty">Pick or type an amount to see the calories.</p>';
  $$('.qty-chip').forEach(b => b.classList.toggle('on', ok && Math.abs(+b.dataset.q - q) < 1e-6));
  $('#qd-minus').disabled = !ok || q <= (ui.qa.mode === 'sv' ? f.step : 10 / f.unitG) + 1e-9;
  const add = $('#qd-add');
  add.disabled = !ok;
  const day = ui.logDate === today() ? 'today' : shortDate(ui.logDate);
  add.textContent = !ok ? 'Enter an amount'
    : sides.length ? `Add ${amountText(f, Math.round(q * 100) / 100)} + ${sides.length} side${sides.length > 1 ? 's' : ''} to ${day}`
      : `Add ${amountText(f, Math.round(q * 100) / 100)} (${weightText(f, q)}) to ${day}`;
}
log.after = () => {
  $('#log-date').addEventListener('change', e => { if (e.target.value) { ui.logDate = e.target.value; render(); } });
  const search = $('#qa-q');
  search.addEventListener('input', () => {
    ui.qaQuery = search.value;
    $('.qa-tabs').hidden = !!ui.qaQuery.trim();
    $('#qa-grid').innerHTML = qaGridHTML();
  });
  if (ui.qaRefocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); ui.qaRefocus = false; }

  const dlg = $('#qa-dlg');
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // tap outside closes
  $('#qd-chips').addEventListener('click', e => {
    const b = e.target.closest('.qty-chip'); if (!b) return;
    ui.qa.qty = +b.dataset.q; updateQuickAdd();
  });
  const stepBy = n => {
    const f = foodById(ui.qa.id);
    const cur = ui.qa.qty > 0 ? ui.qa.qty : 0;
    if (ui.qa.mode === 'sv') {
      ui.qa.qty = Math.max(f.step, Math.round((cur + n * f.step) * 100) / 100);
    } else { // grams / ml: move by 10
      const g = Math.max(10, Math.round((f.unitG * cur + n * 10) / 10) * 10);
      ui.qa.qty = g / f.unitG;
    }
    updateQuickAdd();
  };
  $('#qd-input').addEventListener('input', e => {
    const f = foodById(ui.qa.id);
    const v = parseFloat(e.target.value);
    ui.qa.qty = !(v > 0) ? 0 : ui.qa.mode === 'sv' ? v : v / f.unitG;
    updateQuickAdd(true);
  });
  $('#qd-unit').addEventListener('change', e => { ui.qa.mode = e.target.value; updateQuickAdd(); });
  $('#qd-minus').addEventListener('click', () => stepBy(-1));
  $('#qd-plus').addEventListener('click', () => stepBy(1));
  $('#qd-variants').addEventListener('click', e => {
    const b = e.target.closest('[data-variant]'); if (!b) return;
    setVariant(b.dataset.variant); updateQuickAdd();
  });
  $('#qd-sides').addEventListener('click', e => {
    const b = e.target.closest('[data-side]'); if (!b) return;
    const sid = b.dataset.side, sf = foodById(sid);
    const def = ui.qa.fam.sides.find(s => s[0] === sid)[1];
    const cur = ui.qa.sides[sid] || 0;
    if (b.classList.contains('side-toggle')) ui.qa.sides[sid] = cur ? 0 : def;
    else ui.qa.sides[sid] = Math.max(0, Math.round((cur + +b.dataset.n * sf.step) * 100) / 100);
    renderSides(); updateQuickAdd();
  });
  $('#qa-form').addEventListener('submit', e => {
    e.preventDefault();
    const f = foodById(ui.qa.id);
    if (!(ui.qa.qty > 0)) return;
    const meal = $('input[name=qd-meal]:checked')?.value || 'Meal';
    ui.qa.qty = Math.round(ui.qa.qty * 1000) / 1000;
    const sides = activeSides();
    const list = (state.log[ui.logDate] ||= []);
    list.push({ id: uid(), foodId: f.id, qty: ui.qa.qty, meal });
    for (const [sid, sq] of sides) list.push({ id: uid(), foodId: sid, qty: sq, meal });
    save();
    dlg.close();
    ui.qaRefocus = !!ui.qaQuery;
    render();
    toast(`Added ${f.name}: ${amountText(f, ui.qa.qty)}${sides.length ? ' with ' + sides.map(([sid]) => sideName(sid)).join(', ') : ''}`);
  });

  $('#custom-form').addEventListener('submit', e => {
    e.preventDefault();
    const g = +$('#cf-g').value || 100;
    const per = v => (+v || 0) / g * 100;
    const cat = $('#cf-cat').value;
    const one = $('#cf-unit').value.trim().toLowerCase();
    const f = normCustom({
      id: 'c_' + uid(), name: $('#cf-name').value.trim(), one, many: /s$/.test(one) ? one : one + 's', unitG: g, cat, diet: 'veg', custom: true,
      liquid: cat === 'drink', meals: cat === 'drink' || cat === 'fruit' || cat === 'seed' ? ['s'] : ['l', 'd'],
      plan: { def: 1, min: 1, max: 2, step: 1 },
      per100: { kcal: per($('#cf-kcal').value), protein: per($('#cf-p').value), carbs: per($('#cf-c').value), fat: per($('#cf-f').value), fiber: per($('#cf-fi').value) },
    });
    state.customFoods.push(f);
    state.pantry.push(f.id);
    ui.qaTab = 'mine'; ui.qaQuery = '';
    save(); render();
    openQuickAdd(f.id);
  });
};
function guessMeal() {
  const h = new Date().getHours();
  return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 19 ? 'Snack' : 'Dinner';
}

function plan() {
  if (!state.profile || !latestWeight()) return needProfile();
  const en = energyNow();
  const p = state.plan;
  const mode = p.mode || state.profile.pattern || 'omad';
  const kcal = p.kcal || en.target;
  const protein = p.protein || en.proteinIdeal;
  const result = makePlan({
    foods: allFoods(), pantryIds: state.pantry, mode, kcalTarget: kcal, proteinTarget: protein,
    diet: state.profile.diet || 'egg', nutrientTargets: tgtNow(), seed: p.seed,
  });
  ui.lastPlan = result;
  const t = result.totals;
  const proteinNote = t.protein < en.proteinMin
    ? `<p class="note note-crit"><span aria-hidden="true">✕</span> Protein is ${r0(t.protein)} g, below your ${en.proteinMin} g minimum. Tick more protein foods below (egg white, chana, whey) or raise the calorie target.</p>`
    : t.protein < protein - 5
      ? `<p class="note note-warn"><span aria-hidden="true">!</span> Protein is ${r0(t.protein)} g: above your ${en.proteinMin} g minimum, short of the ${protein} g ideal with these foods. Egg whites or whey would close the gap.</p>`
      : '';
  const byCat = QA_TABS.map(([k, label]) => [label, allFoods().filter(f => f.qa?.[0] === k && !(f.noPlan && !f.custom))]).filter(([, l]) => l.length);
  return `
    <section class="card">
      <h2>Plan a day</h2>
      <form id="plan-form" class="plan-controls">
        <fieldset class="seg"><legend>Eating pattern</legend>
          <label><input type="radio" name="mode" value="omad" ${mode === 'omad' ? 'checked' : ''}> One meal + liquids</label>
          <label><input type="radio" name="mode" value="three" ${mode === 'three' ? 'checked' : ''}> 3 meals a day</label>
        </fieldset>
        <label class="field"><span>Calories</span><input type="number" id="pl-kcal" value="${kcal}" min="1000" max="5000" step="50"></label>
        <label class="field"><span>Protein (g)</span><input type="number" id="pl-p" value="${protein}" min="40" max="300" step="5"></label>
        <button class="btn" type="button" data-act="plan-reset">Use my targets</button>
        <button class="btn primary" type="button" data-act="plan-shuffle">↻ Another plan</button>
      </form>
    </section>
    <div class="grid2 plan-grid">
      <section class="card">
        <div class="card-head"><h2>${mode === 'omad' ? 'One meal + liquids' : '3 meals'}</h2>
          <span class="muted num">${r0(t.kcal).toLocaleString()} kcal · ${r0(t.protein)} g protein · ${r0(t.fiber)} g fibre</span></div>
        ${proteinNote}
        ${result.items.length ? result.slots.map(s => `
          <h3 class="sub-h">${s.name} ${s.note ? `<span class="muted small">· ${esc(s.note)}</span>` : ''}</h3>
          <ul class="entries plan-list">${s.items.map(it => {
            const f = foodById(it.foodId); const nn = nutrientsFor(f, it.qty);
            return `<li><div><strong>${esc(f.name)}</strong><span class="muted">${esc(qtyText(f, it.qty))}</span></div>
              <div class="entry-num"><span class="num">${r0(nn.kcal)} kcal</span><span class="muted num">${r1(nn.protein)} g protein</span></div></li>`;
          }).join('')}</ul>`).join('') : '<p class="empty">Tick some foods on the right to build a plan.</p>'}
        ${result.items.length ? `<div class="row end">
          <label class="field inline"><span>Log for</span><input type="date" id="pl-date" value="${today()}" max="${today()}"></label>
          <button class="btn primary" data-act="plan-log">Add this plan to my log</button></div>` : ''}
      </section>
      <section class="card">
        <h2>Foods you have</h2>
        <p class="muted">Tick what you have at home. The plan only uses ticked foods.</p>
        ${byCat.map(([label, list]) => `
          <fieldset class="pantry"><legend>${label}</legend>
            ${list.map(f => `<label class="check"><input type="checkbox" data-pantry="${f.id}" ${state.pantry.includes(f.id) ? 'checked' : ''}> ${esc(f.name)}</label>`).join('')}
          </fieldset>`).join('')}
      </section>
    </div>
    ${result.items.length ? `<section class="card"><h2>Vitamins & minerals in this plan</h2>${analysisHTML(t)}</section>` : ''}
    <section class="card tips">
      <h2>Tips</h2>
      <ul>
        ${mode === 'omad' ? '<li>Eat the meal at the same time every day. Drink water with a pinch of salt when hunger waves hit; they pass in about 20 minutes.</li>' : '<li>Make lunch the biggest meal and dinner the lightest.</li>'}
        <li>Use 1 teaspoon of oil per dish you sauté. One tablespoon is ~120 kcal.</li>
        <li>Keep coffee or tea at least 1 hour away from the meal so you absorb the iron.</li>
        <li>Check with a doctor first if you take medicine for diabetes or blood pressure.</li>
      </ul>
    </section>`;
}
plan.after = () => {
  const upd = () => {
    state.plan.mode = $('input[name=mode]:checked').value;
    state.plan.kcal = +$('#pl-kcal').value || null;
    state.plan.protein = +$('#pl-p').value || null;
    save(); render();
  };
  $$('input[name=mode]').forEach(i => i.addEventListener('change', upd));
  $('#pl-kcal').addEventListener('change', upd);
  $('#pl-p').addEventListener('change', upd);
  $$('[data-pantry]').forEach(cb => cb.addEventListener('change', () => {
    const id = cb.dataset.pantry;
    state.pantry = cb.checked ? [...new Set([...state.pantry, id])] : state.pantry.filter(x => x !== id);
    save(); render();
  }));
};

function nutrients() {
  if (!state.profile || !latestWeight()) return needProfile();
  const r = ui.nutrRange;
  let totals, label;
  if (r === 'today') { totals = dayItems(today()).length ? dayTotals(today()) : null; label = 'today'; }
  else { const a = avgTotals(+r); totals = a.totals; label = `daily average, last ${r} days (${a.n} day${a.n === 1 ? '' : 's'} logged)`; }
  return `
    <div class="filters" role="group" aria-label="Date range">
      ${[['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days']].map(([k, v]) => `<button class="seg-btn ${r === k ? 'on' : ''}" data-act="nrange" data-r="${k}">${v}</button>`).join('')}
    </div>
    <section class="card">
      <h2>Vitamins & minerals <span class="muted small">· ${label}</span></h2>
      ${totals ? analysisHTML(totals) : '<p class="empty">No food logged in this range yet.</p>'}
      <p class="muted small">Targets are the US NIH daily recommendations for your age and gender. Iron is set 1.8× higher because most of your iron comes from plant foods and eggs. Food values are averages, so treat this as a guide, not a lab result.</p>
    </section>
    <section class="card">
      <h2>Get these blood tests</h2>
      <p>Food tracking estimates what you eat; a blood test shows what your body actually has. Ask for: <strong>vitamin D, vitamin B12, iron/ferritin + CBC, HbA1c, lipid profile, thyroid (TSH)</strong>.</p>
    </section>`;
}

function weight() {
  if (!state.profile) return needProfile();
  const ws = state.weights.slice().sort((a, b) => a.date.localeCompare(b.date));
  const w = ws[ws.length - 1];
  const b = w ? bmi(state.profile.heightCm, w.kg) : null;
  const recent = ws.filter(x => x.date >= addDays(today(), -28));
  let rate = null;
  if (recent.length >= 2) {
    const days = (new Date(recent[recent.length - 1].date) - new Date(recent[0].date)) / 864e5;
    if (days >= 6) rate = (recent[recent.length - 1].kg - recent[0].kg) / (days / 7);
  }
  const goal = state.profile.goalKg;
  const eta = goal && w && rate && rate < 0 && w.kg > goal ? Math.ceil((w.kg - goal) / -rate) : null;
  return `
    <div class="grid2">
      <section class="card">
        <h2>Log weight</h2>
        <form id="w-form" class="row end">
          <label class="field"><span>Date</span><input type="date" id="w-date" value="${today()}" max="${today()}" required></label>
          <label class="field"><span>Weight (kg)</span><input type="number" id="w-kg" step="0.1" min="30" max="350" value="${w ? w.kg : ''}" required></label>
          <button class="btn primary" type="submit">Save</button>
        </form>
        <p class="muted small">Weigh once a week, same day, first thing in the morning. Daily numbers swing 1–2 kg with water.</p>
      </section>
      <section class="card stats">
        <div><span class="tile-lbl">Current</span><strong>${w ? r1(w.kg) + ' kg' : '–'}</strong></div>
        <div><span class="tile-lbl">Change</span><strong class="${w && w.kg < ws[0].kg ? 'delta-good' : ''}">${w ? (w.kg - ws[0].kg > 0 ? '+' : '') + r1(w.kg - ws[0].kg) + ' kg' : '–'}</strong></div>
        <div><span class="tile-lbl">BMI</span><strong>${b ? r1(b) : '–'}</strong><span class="muted small">${bmiLabel(b)}</span></div>
        <div><span class="tile-lbl">Per week (last 4 wks)</span><strong>${rate == null ? '–' : (rate > 0 ? '+' : '') + r1(rate) + ' kg'}</strong></div>
        ${goal ? `<div><span class="tile-lbl">Goal</span><strong>${goal} kg</strong><span class="muted small">${eta ? `~${eta} weeks at this pace` : w ? `${r1(Math.max(w.kg - goal, 0))} kg to go` : ''}</span></div>` : ''}
      </section>
    </div>
    <section class="card">
      <div class="card-head"><h2>Weight trend</h2>
        <div class="filters" role="group" aria-label="Range">${[['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All']].map(([k, v]) => `<button class="seg-btn ${ui.weightRange === k ? 'on' : ''}" data-act="wrange" data-r="${k}">${v}</button>`).join('')}</div>
      </div>
      <div class="chart" id="ch-w"></div>
    </section>
    <section class="card">
      <h2>All entries</h2>
      ${ws.length ? `<table class="tbl"><thead><tr><th>Date</th><th class="num">kg</th><th class="num">BMI</th><th></th></tr></thead><tbody>
        ${ws.slice().reverse().map(x => `<tr><td>${niceDate(x.date)}</td><td class="num">${r1(x.kg)}</td><td class="num">${r1(bmi(state.profile.heightCm, x.kg))}</td>
        <td class="num"><button class="btn icon small danger" data-act="del-w" data-d="${x.date}" aria-label="Delete">✕</button></td></tr>`).join('')}
      </tbody></table>` : '<p class="empty">No entries yet.</p>'}
    </section>`;
}
weight.after = () => {
  $('#w-form').addEventListener('submit', e => {
    e.preventDefault();
    const date = $('#w-date').value, kg = +$('#w-kg').value;
    state.weights = state.weights.filter(x => x.date !== date).concat({ date, kg });
    save(); render();
  });
  weight.charts();
};
weight.charts = () => {
  const from = ui.weightRange === 'all' ? '' : addDays(today(), -+ui.weightRange);
  const ws = state.weights.slice().sort((a, b) => a.date.localeCompare(b.date)).filter(x => x.date >= from);
  lineChart($('#ch-w'), ws.map(x => ({ x: x.date, y: x.kg })), { unit: 'kg', fmt: v => r1(v), height: 260, label: 'Weight trend' });
};

function sleep() {
  const sl = state.sleep.slice().sort((a, b) => a.date.localeCompare(b.date));
  const avg = n => { const l = sl.filter(s => s.date > addDays(today(), -n)); return l.length ? l.reduce((a, s) => a + s.hours, 0) / l.length : null; };
  const q = sl.filter(s => s.date > addDays(today(), -30));
  const avgQ = q.length ? q.reduce((a, s) => a + s.quality, 0) / q.length : null;
  const last = sl[sl.length - 1];
  return `
    <div class="grid2">
      <section class="card">
        <h2>Log sleep</h2>
        <form id="s-form">
          <div class="row">
            <label class="field"><span>Woke up on</span><input type="date" id="s-date" value="${today()}" max="${today()}" required></label>
            <label class="field"><span>Went to bed</span><input type="time" id="s-bed" value="23:00" required></label>
            <label class="field"><span>Woke up</span><input type="time" id="s-wake" value="07:00" required></label>
          </div>
          <div class="row">
            <label class="field"><span>How rested? (1–5)</span><select id="s-q">${[5, 4, 3, 2, 1].map(v => `<option value="${v}" ${v === 3 ? 'selected' : ''}>${v} · ${['', 'Exhausted', 'Tired', 'OK', 'Good', 'Great'][v]}</option>`).join('')}</select></label>
            <label class="field grow"><span>Notes</span><input id="s-notes" maxlength="120" placeholder="Optional"></label>
          </div>
          <p class="muted" id="s-preview"></p>
          <button class="btn primary" type="submit">Save</button>
        </form>
      </section>
      <section class="card stats">
        <div><span class="tile-lbl">Last logged</span><strong>${last ? r1(last.hours) + ' h' : '–'}</strong><span class="muted small">${last ? niceDate(last.date) : ''}</span></div>
        <div><span class="tile-lbl">7-day average</span><strong>${avg(7) ? r1(avg(7)) + ' h' : '–'}</strong></div>
        <div><span class="tile-lbl">30-day average</span><strong>${avg(30) ? r1(avg(30)) + ' h' : '–'}</strong></div>
        <div><span class="tile-lbl">Avg. how rested</span><strong>${avgQ ? r1(avgQ) + ' / 5' : '–'}</strong></div>
        <p class="muted small span-all">Aim for 7–9 hours. Short sleep raises hunger hormones and makes fasting much harder.</p>
      </section>
    </div>
    <section class="card"><h2>Last 30 nights</h2><div class="chart" id="ch-s"></div></section>
    <section class="card">
      <h2>All entries</h2>
      ${sl.length ? `<table class="tbl"><thead><tr><th>Woke up on</th><th>Bed → wake</th><th class="num">Hours</th><th class="num">Rested</th><th>Notes</th><th></th></tr></thead><tbody>
        ${sl.slice().reverse().map(s => `<tr><td>${niceDate(s.date)}</td><td>${esc(s.bed)} → ${esc(s.wake)}</td><td class="num">${r1(s.hours)}</td><td class="num">${s.quality}/5</td><td>${esc(s.notes || '')}</td>
        <td class="num"><button class="btn icon small danger" data-act="del-s" data-d="${s.date}" aria-label="Delete">✕</button></td></tr>`).join('')}
      </tbody></table>` : '<p class="empty">No entries yet.</p>'}
    </section>`;
}
const sleepHours = (bed, wake) => {
  const [bh, bm] = bed.split(':').map(Number), [wh, wm] = wake.split(':').map(Number);
  let m = (wh * 60 + wm) - (bh * 60 + bm);
  if (m <= 0) m += 1440;
  return m / 60;
};
sleep.after = () => {
  const pv = () => { $('#s-preview').textContent = `${r1(sleepHours($('#s-bed').value || '23:00', $('#s-wake').value || '07:00'))} hours`; };
  $('#s-bed').addEventListener('input', pv); $('#s-wake').addEventListener('input', pv); pv();
  $('#s-form').addEventListener('submit', e => {
    e.preventDefault();
    const date = $('#s-date').value, bed = $('#s-bed').value, wake = $('#s-wake').value;
    state.sleep = state.sleep.filter(s => s.date !== date).concat({ date, bed, wake, hours: sleepHours(bed, wake), quality: +$('#s-q').value, notes: $('#s-notes').value.trim() });
    save(); render();
  });
  sleep.charts();
};
sleep.charts = () => {
  const days = Array.from({ length: 30 }, (_, i) => addDays(today(), i - 29));
  const sd = Object.fromEntries(state.sleep.map(s => [s.date, s.hours]));
  barChart($('#ch-s'), days.map(d => ({ label: shortDate(d), sub: niceDate(d), value: sd[d] || 0 })),
    { unit: 'h', band: [7, 9], fmt: v => r1(v), height: 240, label: 'Hours slept per night for the last 30 nights; shaded band is 7 to 9 hours' });
};

function profile() {
  const p = state.profile;
  const locked = p && !ui.editLocked;
  const w = latestWeight();
  const en = energyNow();
  const age = ageOf(p);
  return `
    <div class="grid2">
      <section class="card">
        <h2>${p ? 'Your profile' : 'Set up your profile'}</h2>
        <form id="p-form">
          <div class="row">
            <label class="field"><span>Gender ${locked ? '🔒' : ''}</span>
              <select id="p-gender" ${locked ? 'disabled' : ''} required>
                <option value="">Choose…</option>
                <option value="male" ${p?.gender === 'male' ? 'selected' : ''}>Male</option>
                <option value="female" ${p?.gender === 'female' ? 'selected' : ''}>Female</option>
              </select></label>
            <label class="field"><span>Height (cm) ${locked ? '🔒' : ''}</span><input type="number" id="p-h" min="120" max="230" step="0.5" value="${p?.heightCm ?? ''}" ${locked ? 'disabled' : ''} required></label>
          </div>
          ${locked ? '<p class="muted small">Height and gender are locked. <button type="button" class="link-btn" data-act="unlock">Change them</button></p>' : ''}
          <div class="row">
            <label class="field"><span>Age</span><input type="number" id="p-age" min="15" max="100" value="${age ?? ''}" required></label>
            ${!w ? '<label class="field"><span>Current weight (kg)</span><input type="number" id="p-w" min="30" max="350" step="0.1" required></label>' : ''}
            <label class="field"><span>Goal weight (kg, optional)</span><input type="number" id="p-goal" min="30" max="350" step="0.5" value="${p?.goalKg ?? ''}"></label>
          </div>
          <label class="field"><span>Activity</span><select id="p-act">${ACTIVITY.map(([v, l]) => `<option value="${v}" ${String(p?.activity ?? '1.2') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="field"><span>Goal</span><select id="p-def">${GOALS.map(([v, l]) => `<option value="${v}" ${String(p?.deficit ?? '750') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <div class="row">
            <label class="field"><span>Diet</span><select id="p-diet">
              <option value="veg" ${p?.diet === 'veg' ? 'selected' : ''}>Vegetarian</option>
              <option value="egg" ${(p?.diet ?? 'egg') === 'egg' ? 'selected' : ''}>Vegetarian + eggs</option>
              <option value="nonveg" ${p?.diet === 'nonveg' ? 'selected' : ''}>Non-vegetarian</option></select></label>
            <label class="field"><span>Usual eating pattern</span><select id="p-pat">
              <option value="omad" ${(p?.pattern ?? 'omad') === 'omad' ? 'selected' : ''}>One meal + liquids</option>
              <option value="three" ${p?.pattern === 'three' ? 'selected' : ''}>3 meals a day</option></select></label>
          </div>
          <button class="btn primary" type="submit">Save profile</button>
        </form>
      </section>
      <section class="card">
        <h2>Your numbers</h2>
        ${en ? `
          <dl class="kv">
            <dt>BMI</dt><dd>${r1(bmi(p.heightCm, w.kg))} · ${bmiLabel(bmi(p.heightCm, w.kg))}</dd>
            <dt>Calories burned at rest (BMR)</dt><dd>${en.bmr.toLocaleString()} kcal</dd>
            <dt>Calories burned per day</dt><dd>${en.tdee.toLocaleString()} kcal</dd>
            <dt>Daily calorie target</dt><dd><strong>${en.target.toLocaleString()} kcal</strong></dd>
            <dt>Protein</dt><dd><strong>${en.proteinIdeal} g</strong> ideal · ${en.proteinMin} g minimum</dd>
          </dl>
          ${en.floored ? `<p class="note note-warn"><span aria-hidden="true">!</span> Your goal would put you below ${en.floor.toLocaleString()} kcal, so the target is held at that floor. Going lower needs a doctor's supervision.</p>` : ''}
          <p class="muted small">Uses the Mifflin–St Jeor formula with your latest weight (${r1(w.kg)} kg), so targets update as you lose weight.</p>`
        : '<p class="empty">Fill in your profile to see your targets.</p>'}
      </section>
    </div>
    <section class="card">
      <h2>Your data</h2>
      <p class="muted">Everything is saved only in this browser, on this device. Nothing is sent anywhere. Export a backup now and then, or to move your data to another phone or laptop.</p>
      <div class="row">
        <button class="btn" data-act="export">Export backup</button>
        <label class="btn">Import backup<input type="file" id="imp" accept="application/json" hidden></label>
        <button class="btn danger" data-act="reset">Delete all data</button>
      </div>
    </section>`;
}
profile.after = () => {
  $('#p-form').addEventListener('submit', e => {
    e.preventDefault();
    const old = state.profile || {};
    state.profile = {
      ...old,
      gender: $('#p-gender').value || old.gender,
      heightCm: +$('#p-h').value || old.heightCm,
      birthYear: new Date().getFullYear() - +$('#p-age').value,
      goalKg: +$('#p-goal').value || null,
      activity: $('#p-act').value,
      deficit: $('#p-def').value,
      diet: $('#p-diet').value,
      pattern: $('#p-pat').value,
    };
    const pw = $('#p-w');
    if (pw && pw.value) state.weights.push({ date: today(), kg: +pw.value });
    ui.editLocked = false;
    state.plan.kcal = null; state.plan.protein = null;
    save(); render();
    toast('Profile saved');
  });
  $('#imp').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (typeof data !== 'object' || !data || !('log' in data)) throw new Error('bad');
      if (!confirm('Replace all data in this browser with the backup?')) return;
      state = migrate({ ...blank(), version: 1, ...data }); save(); render(); toast('Backup imported');
    } catch { alert('That file is not a backup from this app.'); }
  });
};

// ---------- global actions ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  if (a === 'day') { ui.logDate = addDays(ui.logDate, +b.dataset.n); if (ui.logDate > today()) ui.logDate = today(); render(); }
  if (a === 'day-today') { ui.logDate = today(); render(); }
  if (a === 'qa-tab') {
    ui.qaTab = b.dataset.k;
    $$('.qa-tab').forEach(t => { const on = t === b; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    $('#qa-grid').innerHTML = qaGridHTML();
  }
  if (a === 'qa-open') openQuickAdd(b.dataset.id);
  if (a === 'qa-close') $('#qa-dlg')?.close();
  if (a === 'qty' || a === 'del-entry') {
    const list = state.log[ui.logDate] || [];
    const it = list.find(x => x.id === b.dataset.id);
    if (!it) return;
    if (a === 'qty') {
      const step = foodById(it.foodId)?.step ?? 0.5;
      it.qty = Math.round((it.qty + step * +b.dataset.n) * 100) / 100;
    }
    if (a === 'del-entry' || it.qty <= 0) state.log[ui.logDate] = list.filter(x => x !== it);
    save(); render();
  }
  if (a === 'copy-prev') {
    const prev = dayItems(addDays(ui.logDate, -1));
    (state.log[ui.logDate] ||= []).push(...prev.map(x => ({ ...x, id: uid() })));
    save(); render(); toast(`Copied ${prev.length} items`);
  }
  if (a === 'plan-shuffle') { state.plan.seed = (state.plan.seed || 1) + 1; save(); render(); }
  if (a === 'plan-reset') { state.plan.kcal = null; state.plan.protein = null; save(); render(); }
  if (a === 'plan-log') {
    const d = $('#pl-date').value || today();
    const omad = ui.lastPlan.mode !== 'three';
    const entries = ui.lastPlan.slots.flatMap(s => s.items.map(it => ({
      id: uid(), foodId: it.foodId, qty: it.qty,
      meal: omad ? (foodById(it.foodId).liquid ? 'Drink' : 'Meal') : (s.name === 'Snack' && foodById(it.foodId).liquid ? 'Drink' : s.name),
    })));
    (state.log[d] ||= []).push(...entries);
    save(); ui.logDate = d; location.hash = '#log'; toast(`Added ${entries.length} items to ${niceDate(d)}`);
  }
  if (a === 'nrange') { ui.nutrRange = b.dataset.r; render(); }
  if (a === 'wrange') { ui.weightRange = b.dataset.r; render(); }
  if (a === 'del-w') { if (confirm('Delete this weight entry?')) { state.weights = state.weights.filter(x => x.date !== b.dataset.d); save(); render(); } }
  if (a === 'del-s') { if (confirm('Delete this sleep entry?')) { state.sleep = state.sleep.filter(x => x.date !== b.dataset.d); save(); render(); } }
  if (a === 'unlock') { ui.editLocked = true; render(); }
  if (a === 'export') {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = `diet-tracker-backup-${today()}.json`; link.click();
    URL.revokeObjectURL(link.href);
  }
  if (a === 'reset') {
    if (confirm('Delete ALL your data (profile, food log, weight, sleep) from this browser? This cannot be undone. Export a backup first if you want to keep it.')) {
      localStorage.removeItem(KEY); state = blank(); render();
    }
  }
});

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200);
}

// ---------- router ----------
function render() {
  const name = (location.hash.slice(1) || 'dashboard');
  const view = views[name] || dashboard;
  $$('.nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + (views[name] ? name : 'dashboard')));
  const main = $('#view');
  main.innerHTML = view();
  view.after?.();
  if (!state.profile && name === 'profile') $('#p-gender')?.focus();
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
dashboard.after = () => dashboard.charts();
let rz, lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    const v = views[location.hash.slice(1) || 'dashboard'];
    if (state.profile && latestWeight() && $('.chart')) v?.charts?.();
  }, 150);
});
render();
