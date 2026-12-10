// The food picker: search + section tabs + tiles, and the "how much?" sheet.
// Used by the Log page (adds to the day), the Plan page (adds to the plan) and Home (suggestions).
import { QA_TABS, FAMILY_OF } from './foods.js?v=6';
import { nutrientsFor, sumItems } from './nutrition.js?v=6';
import {
  state, ui, $, $$, esc, addDays, today, r0, r1, allFoods, foodById, dayItems,
  amountText, weightText, rupees,
} from './store.js?v=6';

export const MEALS = ['Meal', 'Breakfast', 'Lunch', 'Snack', 'Dinner', 'Drink'];

export function guessMeal() {
  const h = new Date().getHours();
  return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 19 ? 'Snack' : 'Dinner';
}
export function defaultMeal(f) {
  if (f.liquid) return 'Drink';
  if (state.profile?.pattern !== 'three') return 'Meal';
  return ui.qaTab === 'breakfast' ? 'Breakfast' : guessMeal();
}

export function qaTabs() {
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
function qaList() {
  const q = (ui.qaQuery || '').trim().toLowerCase();
  let foods;
  if (q) {
    foods = allFoods().filter(f => f.name.toLowerCase().includes(q) || f.one.includes(q)
      || (FAMILY_OF[f.id]?.name.toLowerCase().includes(q)));
  } else if (ui.qaTab === 'recent') foods = recentFoods();
  else if (ui.qaTab === 'mine') foods = state.customFoods;
  else foods = allFoods().filter(f => f.qa?.includes(ui.qaTab));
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
export const sideName = id => (foodById(id)?.name || '').toLowerCase();

// marks: the items already chosen (logged for the day, or in the plan); `word` is "added" / "in plan"
export function qaGridHTML(marks = [], word = 'added') {
  const list = qaList();
  const q = (ui.qaQuery || '').trim();
  const online = q ? `<button type="button" class="food-tile lk-tile" data-act="lk-go"><span class="ft-name">🔎 Search online</span>
      <span class="ft-meta">Find “${esc(q)}” and add it with its calories</span></button>` : '';
  if (!list.length) return `<p class="empty">No foods match “${esc(q)}” in the list.</p>${online}`;
  const got = {};
  for (const it of marks) got[it.foodId] = (got[it.foodId] || 0) + it.qty;
  return list.map(({ f, fam }) => {
    const multi = fam && fam.members.length > 1;
    const name = fam ? fam.name : f.name;
    const meta = multi
      ? fam.members.slice(0, 3).map(m => m[1]).join(' · ') + (fam.members.length > 3 ? ` +${fam.members.length - 3}` : '')
      : `1 ${f.one} = ${weightText(f, 1)}`;
    const sides = fam?.sides ? `with ${fam.sides.slice(0, 2).map(([id]) => sideName(id)).join(', ')}…` : '';
    const ids = fam ? fam.members.map(m => m[0]) : [f.id];
    const done = ids.filter(id => got[id]);
    const doneText = done.length === 1
      ? `✓ ${amountText(foodById(done[0]), got[done[0]])}${multi ? ' ' + fam.members.find(m => m[0] === done[0])[1].toLowerCase() : ''} ${word}`
      : done.length > 1 ? `✓ ${done.length} types ${word}` : '';
    return `<button type="button" class="food-tile ${done.length ? 'logged' : ''}" data-act="qa-open" data-id="${f.id}">
      <span class="ft-name">${esc(name)}${multi ? ` <span class="ft-count">${fam.members.length} types</span>` : ''}</span>
      <span class="ft-meta">${esc(meta)}</span>
      ${sides ? `<span class="ft-meta ft-sides">${esc(sides)}</span>` : ''}
      ${doneText ? `<span class="ft-done">${esc(doneText)}</span>` : ''}
    </button>`;
  }).join('') + online;
}

export function qaCardBody({ marks = [], word = 'added', hint = '' } = {}) {
  const tabs = qaTabs();
  if (!tabs.some(([k]) => k === ui.qaTab)) ui.qaTab = tabs[0][0];
  return `
    <input type="search" id="qa-q" class="qa-search" placeholder="Search all foods: idli, biryani, lassi…" value="${esc(ui.qaQuery || '')}" autocomplete="off" aria-label="Search foods">
    <div class="qa-tabs" role="tablist" aria-label="Food sections" ${ui.qaQuery ? 'hidden' : ''}>
      ${tabs.map(([k, l]) => `<button type="button" role="tab" class="qa-tab ${k === ui.qaTab ? 'on' : ''}" aria-selected="${k === ui.qaTab}" data-act="qa-tab" data-k="${k}">${l}</button>`).join('')}
    </div>
    <div class="qa-grid" id="qa-grid">${qaGridHTML(marks, word)}</div>
    ${hint ? `<p class="muted small">${hint}</p>` : ''}`;
}
// Search box and tabs re-draw only the tiles
export function bindQaCard(marks, word) {
  const search = $('#qa-q');
  if (!search) return;
  ui.qaRedraw = () => { $('#qa-grid').innerHTML = qaGridHTML(marks(), word); };
  search.addEventListener('input', () => {
    ui.qaQuery = search.value;
    $('.qa-tabs').hidden = !!ui.qaQuery.trim();
    ui.qaRedraw();
  });
  if (ui.qaRefocus) { search.focus(); search.setSelectionRange(search.value.length, search.value.length); ui.qaRefocus = false; }
}

// ---------- the "how much?" sheet ----------
export function dialogHTML() {
  return `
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
        <p class="lbl" id="qd-meal-lbl">Meal</p>
        <div class="meal-chips" id="qd-meals" role="radiogroup" aria-labelledby="qd-meal-lbl"></div>
        <button type="submit" class="btn primary wide" id="qd-add">Add</button>
      </form>
    </dialog>`;
}

function defaultQty(f) { return f.step >= 1 && f.plan?.def ? f.plan.def : 1; }
function qtyChoices(f) {
  if (f.step < 1) return [0.5, 1, 1.5, 2, 3];
  const d = defaultQty(f);
  return d > 5 || f.unitG < 5 ? [3, 5, 8, 10, 15] : [1, 2, 3, 4, 5];
}

// ctx: { verb: 'Add' | 'Update', where: 'today' | 'plan' | …, meals: [...], meal, qty, mealLabel, onSubmit }
export function openQuickAdd(id, ctx) {
  const f = foodById(id);
  const dlg = $('#qa-dlg');
  if (!f || !dlg) return;
  const fam = FAMILY_OF[id] || null;
  ui.qa = { id, qty: ctx.qty ?? defaultQty(f), mode: 'sv', fam, sides: {}, ctx };
  $('#qd-name').textContent = fam ? fam.name : f.name;
  $('#qd-variants-wrap').hidden = !(fam && fam.members.length > 1);
  $('#qd-sides-wrap').hidden = !fam?.sides || ctx.noSides;
  setVariant(id, true);
  const meals = ctx.meals || MEALS;
  const meal = ctx.meal && meals.includes(ctx.meal) ? ctx.meal : meals.includes(defaultMeal(f)) ? defaultMeal(f) : meals[meals.length - 1];
  $('#qd-meal-lbl').textContent = ctx.mealLabel || 'Meal';
  $('#qd-meals').innerHTML = meals.map(m => `<label><input type="radio" name="qd-meal" value="${esc(m)}" ${m === meal ? 'checked' : ''}><span>${esc(m)}</span></label>`).join('');
  renderSides();
  updateQuickAdd();
  dlg.showModal();
}
function setVariant(id, first = false) {
  const prev = foodById(ui.qa.id), f = foodById(id);
  if (!first) {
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
  $('#qd-serving').textContent = `${fam && fam.members.length > 1 ? label + ': ' : ''}1 ${f.one} = ${weightText(f, 1)} · ${rupees(f.cost)}`;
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
  const { verb = 'Add', where = 'today' } = ui.qa.ctx;
  const a = amountText(f, Math.round(q * 100) / 100);
  add.textContent = !ok ? 'Enter an amount'
    : sides.length ? `${verb} ${a} + ${sides.length} side${sides.length > 1 ? 's' : ''}${where ? ' · ' + where : ''}`
      : `${verb} ${a} (${weightText(f, q)})${where ? ' · ' + where : ''}`;
}

// Bind the sheet's controls once per render
export function bindQuickAdd() {
  const dlg = $('#qa-dlg');
  if (!dlg) return;
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // tap outside closes
  $('#qd-chips').addEventListener('click', e => {
    const b = e.target.closest('.qty-chip'); if (!b) return;
    ui.qa.qty = +b.dataset.q; updateQuickAdd();
  });
  const stepBy = n => {
    const f = foodById(ui.qa.id);
    const cur = ui.qa.qty > 0 ? ui.qa.qty : 0;
    if (ui.qa.mode === 'sv') ui.qa.qty = Math.max(f.step, Math.round((cur + n * f.step) * 100) / 100);
    else ui.qa.qty = Math.max(10, Math.round((f.unitG * cur + n * 10) / 10) * 10) / f.unitG;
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
    if (!(ui.qa.qty > 0)) return;
    const meal = $('input[name=qd-meal]:checked')?.value;
    const qty = Math.round(ui.qa.qty * 1000) / 1000;
    const sides = activeSides();
    dlg.close();
    ui.qaRefocus = !!ui.qaQuery;
    ui.qa.ctx.onSubmit({ foodId: ui.qa.id, qty, meal, sides });
  });
}
