import { QA_TABS, FAMILY_OF } from './foods.js?v=6';
import { searchIndb, searchOff, searchUsda, classify, defaultServing } from './lookup.js?v=6';
import { ACTIVITY, GOALS, ageOf, bmi, bmiLabel, energy, nutrientsFor, sumItems, analyse } from './nutrition.js?v=6';
import { makePlan } from './planner.js?v=6';
import { lineChart, barChart } from './charts.js?v=6';
import { EXERCISES, EX_BY_ID, burn } from './exercise.js?v=6';
import {
  state, setState, clearAll, migrate, normCustom, save, ui, $, $$, esc, today, addDays, daysBetween, niceDate, shortDate, weekday,
  r0, r1, kc, amt, uid, allFoods, foodById, dietOk, rupees, amountText, qtyText, chip, toast,
  sortedWeights, latestWeight, energyNow, tgtNow, dayItems, dayTotals, avgTotals,
  dayExercise, burnedOn, exName, PAYBACK_DAYS, isCheat, cheatKcal, dayBudget, weekSummary, lastCheat, weightEstimate,
} from './store.js?v=6';
import { MEALS, qaCardBody, bindQaCard, dialogHTML, openQuickAdd, bindQuickAdd, sideName } from './quickadd.js?v=6';

const monthYear = d => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const dietFoods = () => allFoods().filter(f => dietOk(f));

// ---------- shared bits ----------
function needProfile() {
  return `<section class="card onboard">
    <h2>Welcome 👋</h2>
    <p>Set up your profile (age, gender, height, current weight) so the app can work out your calorie and nutrient targets.</p>
    <a class="btn primary" href="#profile">Set up profile</a>
  </section>`;
}

// Weekly weight change: measured from the last 4 weeks of weigh-ins, otherwise expected from the budget
function weekRate() {
  const recent = sortedWeights().filter(x => x.date >= addDays(today(), -28));
  if (recent.length >= 2) {
    const days = daysBetween(recent[0].date, recent[recent.length - 1].date);
    if (days >= 6) return { rate: (recent[recent.length - 1].kg - recent[0].kg) / (days / 7), measured: true };
  }
  const en = energyNow();
  return { rate: -(en.tdee - en.target) * 7 / 7700, measured: false };
}
// Today's best guess of body weight (the estimate when you haven't weighed for a while)
function currentKg() {
  const w = latestWeight();
  const est = weightEstimate();
  const useEst = est && (state.travel || est.days >= 7);
  return { kg: useEst ? est.kg : w.kg, est: useEst ? est : null, w };
}

function budgetReason(d, b) {
  if (!b) return '';
  if (b.cheat) return `🍕 Cheat day. Extra calories are made up over the next ${PAYBACK_DAYS} days.`;
  if (b.cut) return `${kc(b.cut)} kcal lower to balance the cheat meal on ${b.from.map(weekday).join(', ')}.`
    + (b.wanted > b.cut + 5 ? ` (Held at the ${kc(energyNow().floor)} kcal safe minimum.)` : '');
  return '';
}

// Nutrient table + gap cards (shared by Vitamins, Log and Plan)
function analysisHTML(totals, { compact = false, add = true } = {}) {
  const { rows, gaps } = analyse(totals, tgtNow(), dietFoods(), state.pantry);
  if (compact) {
    if (!gaps.length) return '<p class="ok-line"><span class="chip chip-good"><span aria-hidden="true">✓</span>OK</span> Every tracked vitamin and mineral is at 90 % or more of target.</p>';
    return `<ul class="gap-mini">${gaps.slice(0, 5).map(g => `
      <li><span class="gap-name">${g.label}</span>${chip(g.st)}<span class="muted">${r0(g.pct)} % of target</span></li>`).join('')}</ul>`;
  }
  const food = (x, g) => `<li><span>${esc(x.f.name)} <span class="muted">· ${amt(x.per, g.unit)} per ${esc(x.f.one)} · ${rupees(x.f.cost)}</span></span>
    ${add ? `<button type="button" class="mini-add" data-act="suggest-add" data-id="${x.f.id}" aria-label="Add ${esc(x.f.name)}">+ Add</button>` : ''}</li>`;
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
    <p class="muted small">Everyday Indian foods, cheapest first: ₹ cheap · ₹₹ moderate · ₹₹₹ costly.</p>
    <div class="gap-cards">
      ${gaps.map(g => `
        <article class="card gap-card">
          <header><h4>${g.label}</h4>${chip(g.st)}</header>
          <p class="muted">${r0(g.pct)} % of your ${amt(g.target, g.unit)} target. ${esc(g.why)}</p>
          ${g.fromPantry.length ? `<p class="lbl">From your list</p><ul class="sug-list">${g.fromPantry.map(x => food(x, g)).join('')}</ul>` : ''}
          ${g.toAdd.length ? `<p class="lbl">Worth adding</p><ul class="sug-list">${g.toAdd.map(x => food(x, g)).join('')}</ul>` : ''}
          <p class="tip">${esc(g.tip)}</p>
        </article>`).join('')}
    </div>` : '<p class="ok-line">Nothing below 90 % — well balanced.</p>';
  return table + cards;
}

// Cheap protein ideas that fit what's left of today's calories
function proteinIdeas(kcalLeft, proteinLeft, n = 4) {
  const pantry = new Set(state.pantry);
  const seen = new Set();
  return dietFoods()
    .filter(f => !f.noPlan && ['protein', 'curry', 'veg', 'seed', 'drink'].includes(f.cat) && f.cost <= 2)
    .map(f => {
      const q = f.step >= 1 && f.plan?.def ? Math.min(f.plan.def, 4) : 1;
      const nn = nutrientsFor(f, q);
      const score = nn.protein / Math.max(nn.kcal, 30) * (pantry.has(f.id) ? 1.3 : 1) / (1 + 0.4 * (f.cost - 1));
      return { f, q, nn, score };
    })
    .filter(x => x.nn.protein >= 6 && x.nn.kcal <= Math.max(kcalLeft, 150) + 50 && x.nn.protein / x.nn.kcal * 100 >= 6)
    .sort((a, b) => b.score - a.score)
    .filter(x => { const k = FAMILY_OF[x.f.id]?.id || x.f.group || x.f.id; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, n);
}
const ideaRow = x => `<li>
  <span><strong>${esc(x.f.name)}</strong> <span class="muted">${esc(amountText(x.f, x.q))}</span><br>
  <span class="muted small">${r0(x.nn.protein)} g protein · ${r0(x.nn.kcal)} kcal · ${rupees(x.f.cost)}</span></span>
  <button type="button" class="mini-add" data-act="suggest-add" data-id="${x.f.id}" data-q="${x.q}">+ Add</button></li>`;

// ---------- Home ----------
function dashboard() {
  if (!state.profile || !latestWeight()) return needProfile();
  const en = energyNow();
  const d = today();
  const t = dayTotals(d);
  const b = dayBudget(d);
  const left = b.kcal - t.kcal;
  const sl = state.sleep.slice().sort((a, c) => a.date.localeCompare(c.date));
  const last = sl[sl.length - 1];
  const wk = sl.filter(s => s.date > addDays(d, -7));
  const avgSleep = wk.length ? wk.reduce((a, s) => a + s.hours, 0) / wk.length : null;
  const exToday = dayExercise(d);
  const week = weekSummary(d);
  const exMinWeek = state.exercise.filter(x => x.date > addDays(d, -7)).reduce((a, x) => a + x.minutes, 0);
  const { totals: wkTot, n } = avgTotals(7);
  const gaps = wkTot ? analyse(wkTot, tgtNow(), dietFoods(), state.pantry).gaps : [];
  const ideas = proteinIdeas(left, en.proteinIdeal - t.protein);
  const proteinLeft = en.proteinIdeal - t.protein;
  return `
    ${state.travel ? `<p class="banner"><span aria-hidden="true">✈</span> Travel mode is on since ${shortDate(state.travel.since)}. Weight is estimated from the food you log. <a href="#log" data-act="log-tab-go" data-k="weight">Manage</a></p>` : ''}
    <div class="tiles">
      <article class="card tile">
        <p class="tile-lbl">Calories today ${b.cheat ? '<span class="tag">🍕 cheat day</span>' : ''}</p>
        <p class="tile-val">${kc(t.kcal)}<span class="tile-unit"> / ${kc(b.kcal)} kcal</span></p>
        <span class="meter"><span class="meter-fill ${left < 0 ? 'fill-warn' : 'fill-series'}" style="width:${Math.min(t.kcal / b.kcal * 100, 100)}%"></span></span>
        <p class="muted">${left >= 0 ? `${kc(left)} kcal left` : `${kc(-left)} kcal over`}</p>
        ${b.cut ? `<p class="muted small">${budgetReason(d, b)}</p>` : ''}
      </article>
      <article class="card tile">
        <p class="tile-lbl">Protein today</p>
        <p class="tile-val">${r0(t.protein)}<span class="tile-unit"> / ${en.proteinIdeal} g</span></p>
        <span class="meter"><span class="meter-fill fill-series" style="width:${Math.min(t.protein / en.proteinIdeal * 100, 100)}%"></span></span>
        <p class="muted">Minimum ${en.proteinMin} g</p>
      </article>
      <article class="card tile">
        <p class="tile-lbl">Exercise today</p>
        <p class="tile-val">${kc(burnedOn(d))}<span class="tile-unit"> kcal burned</span></p>
        <p class="muted">${exToday.length ? exToday.map(x => `${exName(x)} ${x.minutes} min`).join(', ') : 'Nothing logged yet'}</p>
        <p class="muted small">${exMinWeek} of 150 min this week</p>
      </article>
      <article class="card tile">
        <p class="tile-lbl">Sleep</p>
        <p class="tile-val">${last ? r1(last.hours) : '–'}<span class="tile-unit"> h ${last ? (last.date === d ? 'last night' : shortDate(last.date)) : ''}</span></p>
        <p class="muted">${avgSleep ? `7-day average ${r1(avgSleep)} h` : 'No sleep logged this week'}</p>
      </article>
    </div>
    <div class="grid2">
      ${goalCard()}
      ${weekCard(week)}
    </div>
    <div class="grid2">
      <section class="card">
        <h2>What to eat today</h2>
        ${b.cheat ? '<p>It\'s your cheat day. Enjoy it. Some protein first (eggs, paneer, chicken) helps you feel full sooner.</p>'
          : proteinLeft > 10 ? `<p class="muted">You still need about <strong>${r0(proteinLeft)} g protein</strong>${left > 0 ? ` in about <strong>${kc(left)} kcal</strong>` : ''}. Cheap ways to get it:</p>
            ${ideas.length ? `<ul class="sug-list ideas">${ideas.map(ideaRow).join('')}</ul>` : '<p class="empty">Not many calories left, so egg whites or whey are the lightest options.</p>'}`
          : '<p class="ok-line"><span class="chip chip-good"><span aria-hidden="true">✓</span>OK</span> Protein target met for today.</p>'}
        ${gaps.length ? `<h3 class="sub-h">For this week's gaps</h3>
          <ul class="sug-list">${gaps.slice(0, 4).map(g => {
            const pick = [...g.fromPantry, ...g.toAdd].sort((a, c) => (a.f.cost - c.f.cost) || (c.score - a.score))[0];
            return pick ? `<li><span><strong>${g.label}</strong> ${chip(g.st)}<br><span class="muted small">${esc(pick.f.name)}: ${amt(pick.per, g.unit)} per ${esc(pick.f.one)} · ${rupees(pick.f.cost)}</span></span>
              <button type="button" class="mini-add" data-act="suggest-add" data-id="${pick.f.id}">+ Add</button></li>` : '';
          }).join('')}</ul>` : ''}
      </section>
      <section class="card">
        <h2>Nutrient gaps</h2>
        <p class="muted">Average of the last 7 days you logged food${n ? ` (${n} day${n > 1 ? 's' : ''})` : ''}.</p>
        ${wkTot ? analysisHTML(wkTot, { compact: true }) + '<a class="link" href="#nutrients">See all nutrients and how to fix them →</a>' : '<p class="empty">Log some food to see this.</p>'}
        <p class="tip">Cheapest fixes for an Indian veg + egg diet: a lemon on every meal (vitamin C, iron uptake), a handful of roasted chana or soya chunks (protein, iron), a bowl of palak or methi (vitamin K, folate), and 20 minutes of morning sun (vitamin D).</p>
      </section>
    </div>
    <div class="grid2">
      <section class="card"><h2>Calories, last 14 days</h2><div class="chart" id="ch-kcal"></div></section>
      <section class="card"><h2>Weight</h2><div class="chart" id="ch-weight"></div></section>
      <section class="card"><h2>Sleep, last 14 nights</h2><div class="chart" id="ch-sleep"></div></section>
      <section class="card"><h2>Exercise, last 14 days</h2><div class="chart" id="ch-ex"></div></section>
    </div>
    ${dialogHTML()}`;
}

function goalCard() {
  const p = state.profile;
  const ws = sortedWeights();
  const start = ws[0];
  const { kg: now, est } = currentKg();
  const goal = p.goalKg;
  const h = p.heightCm / 100;
  const { rate, measured } = weekRate();
  const bmiKg = v => Math.round(v * h * h * 10) / 10;
  const head = `
    <div class="card-head"><h2>Weight goal</h2>${est ? '<span class="tag">estimated</span>' : ''}</div>
    <form id="goal-form" class="row goal-form">
      <label class="field"><span>Goal (kg)</span><input type="number" id="g-kg" min="40" max="300" step="0.5" value="${goal ?? ''}" placeholder="e.g. ${Math.round(now - 10)}"></label>
      <label class="field"><span>By (optional)</span><input type="date" id="g-date" min="${addDays(today(), 7)}" value="${p.goalDate ?? ''}"></label>
    </form>`;
  if (!goal) {
    return `<section class="card goal">${head}
      <p class="muted">Set a goal to see your progress, pace and milestones. Some good ones:</p>
      <div class="chips">
        ${[[Math.round((now - 10) * 2) / 2, 'First 10 kg'], [bmiKg(35), 'BMI 35'], [bmiKg(30), 'BMI 30'], [bmiKg(25), 'Healthy BMI 25']]
          .filter(([kg]) => kg < now).map(([kg, l]) => `<button type="button" class="pill" data-act="goal-set" data-kg="${kg}">${l} · ${kg} kg</button>`).join('')}
      </div></section>`;
  }
  const total = start.kg - goal;
  const done = start.kg - now;
  const pct = total > 0 ? Math.max(0, Math.min(100, done / total * 100)) : 0;
  const toGo = Math.max(now - goal, 0);
  const weeks = rate < 0 && toGo > 0 ? Math.ceil(toGo / -rate) : null;
  let needLine = '';
  if (p.goalDate && toGo > 0) {
    const wl = Math.max(daysBetween(today(), p.goalDate) / 7, 0.1);
    const need = toGo / wl;
    const st = need > 1.5 ? ['crit', '✕', 'Too fast to be safe; push the date out'] : rate < 0 && -rate >= need * 0.9 ? ['good', '✓', 'On track'] : ['warn', '!', 'Behind: needs a faster pace'];
    needLine = `<p>To reach it by <strong>${shortDate(p.goalDate)}</strong> you need <strong>−${r1(need)} kg/week</strong>.
      <span class="chip chip-${st[0]}"><span aria-hidden="true">${st[1]}</span>${st[2]}</span></p>`;
  }
  const marks = [];
  for (let k = Math.floor(now / 5) * 5; k > goal; k -= 5) marks.push([k, `${r1(start.kg - k)} kg lost`]);
  for (const [v, l] of [[40, 'BMI under 40'], [35, 'BMI under 35'], [30, 'BMI under 30'], [25, 'Healthy BMI']]) {
    const kg = bmiKg(v);
    if (kg < now && kg >= goal) marks.push([kg, l]);
  }
  const next = marks.sort((a, b) => b[0] - a[0]).filter((m, i, arr) => !i || Math.abs(arr[i - 1][0] - m[0]) > 1).slice(0, 3);
  const when = kg => rate < 0 ? monthYear(new Date(Date.now() + (now - kg) / -rate * 7 * 864e5)) : '–';
  return `<section class="card goal">${head}
    <div class="goal-nums">
      <div><span class="tile-lbl">Start</span><strong>${r1(start.kg)}</strong><span class="muted small">${shortDate(start.date)}</span></div>
      <div><span class="tile-lbl">Now${est ? ' (est.)' : ''}</span><strong>${r1(now)}</strong><span class="muted small">${done > 0 ? `−${r1(done)} kg` : 'kg'}</span></div>
      <div><span class="tile-lbl">Goal</span><strong>${r1(goal)}</strong><span class="muted small">${r1(toGo)} kg to go</span></div>
    </div>
    <span class="meter goal-meter" role="img" aria-label="${r0(pct)} percent of the way to the goal"><span class="meter-fill fill-good" style="width:${pct}%"></span></span>
    <p class="muted small">${r0(pct)} % of the way there.</p>
    <p>${measured ? 'Last 4 weeks' : 'Expected at your calorie budget'}: <strong>${rate < 0 ? '−' : '+'}${r1(Math.abs(rate))} kg/week</strong>${weeks ? ` → goal around <strong>${when(goal)}</strong> (~${weeks} weeks)` : ''}.</p>
    ${needLine}
    ${next.length ? `<p class="lbl">Next milestones</p><ul class="milestones">${next.map(([kg, l]) => `<li><strong>${r1(kg)} kg</strong><span>${l}</span><span class="muted small">${when(kg)}</span></li>`).join('')}</ul>` : ''}
  </section>`;
}

function weekCard(week) {
  const d = today();
  const b = dayBudget(d);
  const lc = lastCheat(d);
  const diff = week.eaten - week.budget;
  const max = Math.max(...week.days.map(x => Math.max(x.eaten, x.budget)), 1);
  return `<section class="card">
    <div class="card-head"><h2>This week</h2><span class="muted small">${kc(week.eaten)} of ${kc(week.fullBudget)} kcal</span></div>
    <div class="cheat-row">
      <button type="button" class="cheat-toggle ${b.cheat ? 'on' : ''}" data-act="cheat" data-d="${d}" aria-pressed="${b.cheat}">
        <span aria-hidden="true">🍕</span> Today is ${b.cheat ? 'a cheat day' : 'a normal day'}</button>
      <span class="muted small">${b.cheat ? `Budget ${kc(b.kcal)} kcal today. The next ${PAYBACK_DAYS} days get a little less to balance it.`
        : lc ? `Last cheat day: ${niceDate(lc)}.${b.cut ? ` Today's budget is ${kc(b.cut)} kcal lower because of it.` : ''}` : 'Tap if today is your cheat day.'}</span>
    </div>
    <div class="week-strip" role="list">
      ${week.days.map(x => {
        const over = x.logged && x.eaten > x.budget;
        return `<button type="button" role="listitem" class="wk-day ${x.d === d ? 'is-today' : ''} ${x.cheat ? 'cheat' : ''}" data-act="goto-day" data-d="${x.d}"
          aria-label="${niceDate(x.d)}: ${x.logged ? kc(x.eaten) : 'nothing'} of ${kc(x.budget)} kcal${x.cheat ? ', cheat day' : ''}">
          <span class="wk-name">${weekday(x.d)}</span>
          <span class="wk-bar"><span class="wk-bud" style="height:${x.budget / max * 100}%"></span><span class="wk-fill ${over ? 'over' : ''}" style="height:${x.eaten / max * 100}%"></span></span>
          <span class="wk-val num">${x.logged ? kc(x.eaten) : '–'}</span>
          <span class="wk-sub num">${x.cheat ? '🍕' : kc(x.budget)}</span>
        </button>`;
      }).join('')}
    </div>
    <p class="muted small">Grey = that day's budget, blue = eaten (amber when over). Tap a day to open it.</p>
    <p>${week.nLogged ? `Logged ${week.nLogged} of 7 days: <strong>${kc(Math.abs(diff))} kcal ${diff <= 0 ? 'under' : 'over'}</strong> budget on those days.` : 'Nothing logged this week yet.'}
      ${week.burned ? ` Exercise burned another ${kc(week.burned)} kcal.` : ''}</p>
  </section>`;
}

dashboard.after = () => {
  bindQuickAdd();
  const save1 = () => {
    const kg = +$('#g-kg').value || null;
    state.profile.goalKg = kg;
    state.profile.goalDate = $('#g-date').value || null;
    save(); render();
  };
  $('#g-kg')?.addEventListener('change', save1);
  $('#g-date')?.addEventListener('change', save1);
  $('#goal-form')?.addEventListener('submit', e => { e.preventDefault(); save1(); });
  dashboard.charts();
};
dashboard.charts = () => {
  const en = energyNow();
  if (!en) return;
  const days = Array.from({ length: 14 }, (_, i) => addDays(today(), i - 13));
  barChart($('#ch-kcal'), days.map(d => ({ label: shortDate(d), sub: niceDate(d) + (isCheat(d) ? ' · cheat day' : ''), value: dayTotals(d).kcal })),
    { unit: 'kcal', target: en.target, targetLabel: 'Budget', label: 'Calories eaten per day for the last 14 days' });
  const ws = sortedWeights().filter(x => x.date > addDays(today(), -90));
  lineChart($('#ch-weight'), ws.map(x => ({ x: x.date, y: x.kg })), { unit: 'kg', fmt: v => r1(v), label: 'Weight over the last 90 days' });
  const sd = Object.fromEntries(state.sleep.map(s => [s.date, s.hours]));
  barChart($('#ch-sleep'), days.map(d => ({ label: shortDate(d), sub: niceDate(d), value: sd[d] || 0 })),
    { unit: 'h', band: [7, 9], fmt: v => r1(v), label: 'Hours slept per night, last 14 nights; shaded band is 7 to 9 hours' });
  barChart($('#ch-ex'), days.map(d => ({ label: shortDate(d), sub: niceDate(d), value: burnedOn(d) })),
    { unit: 'kcal', label: 'Calories burned in exercise per day, last 14 days' });
};

// ---------- Log: food, exercise, weight and sleep for one day ----------
const LOG_TABS = [['food', '🍽', 'Food'], ['exercise', '🚶', 'Exercise'], ['weight', '⚖', 'Weight'], ['sleep', '☾', 'Sleep']];

function log() {
  if (!state.profile || !latestWeight()) return needProfile();
  const d = ui.logDate;
  return `
    <div class="datebar">
      <button class="btn icon" data-act="day" data-n="-1" aria-label="Previous day">‹</button>
      <input type="date" id="log-date" value="${d}" max="${today()}">
      <button class="btn icon" data-act="day" data-n="1" aria-label="Next day" ${d >= today() ? 'disabled' : ''}>›</button>
      ${d !== today() ? '<button class="btn" data-act="day-today">Today</button>' : ''}
    </div>
    ${checkinHTML(d)}
    <div class="log-tabs" role="tablist" aria-label="What to log">
      ${LOG_TABS.map(([k, i, l]) => `<button type="button" role="tab" class="log-tab ${ui.logTab === k ? 'on' : ''}" aria-selected="${ui.logTab === k}" data-act="log-tab" data-k="${k}"><span aria-hidden="true">${i}</span>${l}</button>`).join('')}
    </div>
    ${{ food: logFood, exercise: logExercise, weight: logWeight, sleep: logSleep }[ui.logTab](d)}
    ${dialogHTML()}`;
}

function checkinHTML(d) {
  const t = dayTotals(d), b = dayBudget(d);
  const ex = dayExercise(d);
  const w = state.weights.find(x => x.date === d);
  const lw = latestWeight();
  const s = state.sleep.find(x => x.date === d);
  const big = !b.cheat && t.kcal > 2800;
  const tile = (k, lbl, val, sub, extra = '') => `<button type="button" class="ci ${ui.logTab === k ? 'on' : ''}" data-act="log-tab" data-k="${k}">
    <span class="tile-lbl">${lbl}</span><strong class="num">${val}</strong><span class="muted small">${sub}</span>${extra}</button>`;
  return `<section class="card checkin">
    <div class="ci-grid">
      ${tile('food', 'Food', `${kc(t.kcal)}`, `of ${kc(b.kcal)} kcal · ${r0(t.protein)} g protein`,
        `<span class="meter"><span class="meter-fill ${t.kcal > b.kcal ? 'fill-warn' : 'fill-series'}" style="width:${Math.min(t.kcal / b.kcal * 100, 100)}%"></span></span>`)}
      ${tile('exercise', 'Exercise', ex.length ? `${kc(burnedOn(d))} kcal` : '–', ex.length ? `${ex.reduce((a, x) => a + x.minutes, 0)} min` : 'Nothing yet')}
      ${tile('weight', 'Weight', w ? `${r1(w.kg)} kg` : '–', w ? (w.src === 'other' ? 'other scale' : 'weighed') : state.travel ? '✈ travelling' : `last ${r1(lw.kg)} kg, ${shortDate(lw.date)}`)}
      ${tile('sleep', 'Sleep', s ? `${r1(s.hours)} h` : '–', s ? `${s.bed} → ${s.wake}` : 'Not logged')}
    </div>
    <div class="cheat-row">
      <button type="button" class="cheat-toggle ${b.cheat ? 'on' : ''}" data-act="cheat" data-d="${d}" aria-pressed="${b.cheat}">
        <span aria-hidden="true">🍕</span> ${b.cheat ? 'Cheat day' : 'Normal day'}</button>
      <span class="muted small">${b.cheat || b.cut ? budgetReason(d, b) : big ? `<strong>${kc(t.kcal)} kcal is a big day.</strong> Was it your cheat day? Tap to mark it so the next days balance it.` : 'Tap to mark this as a cheat day.'}</span>
    </div>
  </section>`;
}

function logFood(d) {
  const items = dayItems(d);
  const t = dayTotals(d);
  const groups = MEALS.map(m => [m, items.filter(i => i.meal === m)]).filter(([, l]) => l.length);
  return `
    <div class="grid2 log-grid">
      <section class="card qa-card">
        <h2>Quick add</h2>
        ${qaCardBody({ marks: items, hint: `Tap a food, pick how much, and it's added to ${d === today() ? 'today' : niceDate(d)}.` })}
        <details class="custom" id="lookup" ${ui.lk.open ? 'open' : ''}>
          <summary>Food not in the list? Find it online</summary>
          <form id="lk-form" class="lk-form">
            <input type="search" id="lk-q" value="${esc(ui.lk.q)}" placeholder="e.g. pongal, chole bhature, Haldiram bhujia" autocomplete="off" aria-label="Food to look up">
            <button class="btn primary" type="submit">Search</button>
          </form>
          <p class="muted small">Looks in the Indian Nutrient Databank (880+ Indian dishes, built in), Open Food Facts (packaged foods) and USDA. Your search words are sent to Open Food Facts and USDA.</p>
          <div id="lk-results" aria-live="polite">${lkResultsHTML()}</div>
          <div id="lk-edit">${lkEditHTML()}</div>
          <details class="manual">
            <summary>Or type the values yourself</summary>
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
              <p class="muted small">The section is picked from the name; you can change it after saving by adding it again.</p>
              <button class="btn" type="submit">Save food</button>
            </form>
          </details>
        </details>
      </section>
      <section class="card">
        <div class="card-head"><h2>Eaten on ${niceDate(d)}</h2>
          ${dayItems(addDays(d, -1)).length ? '<button class="btn small" data-act="copy-prev">Copy previous day</button>' : ''}</div>
        <p class="muted small macro-line">${r0(t.protein)} g protein · ${r0(t.carbs)} g carbs · ${r0(t.fat)} g fat · ${r0(t.fiber)} g fibre</p>
        ${groups.length ? groups.map(([m, list]) => `
          <h3 class="sub-h">${m}</h3>
          <ul class="entries">${list.map(it => {
            const f = foodById(it.foodId); if (!f) return '';
            const nn = nutrientsFor(f, it.qty);
            return `<li>
              <button type="button" class="entry-main" data-act="entry-edit" data-id="${it.id}" aria-label="Change ${esc(f.name)}"><strong>${esc(f.name)}</strong><span class="muted">${esc(qtyText(f, it.qty))}</span></button>
              <div class="entry-num"><span class="num">${r0(nn.kcal)} kcal</span><span class="muted num">${r1(nn.protein)} g protein</span></div>
              <div class="entry-btns">
                <button class="btn icon small" data-act="qty" data-id="${it.id}" data-n="-1" aria-label="Less">−</button>
                <button class="btn icon small" data-act="qty" data-id="${it.id}" data-n="1" aria-label="More">+</button>
                <button class="btn icon small danger" data-act="del-entry" data-id="${it.id}" aria-label="Remove">✕</button>
              </div></li>`;
          }).join('')}</ul>`).join('') + '<p class="muted small">Tap an item to change its type or amount.</p>' : '<p class="empty">Nothing logged for this day yet.</p>'}
      </section>
    </div>
    ${items.length ? `<details class="card"><summary><h2 class="inline-h">Vitamins & minerals for this day</h2></summary>${analysisHTML(t)}</details>` : ''}`;
}

function logExercise(d) {
  const list = dayExercise(d);
  const kg = currentKg().kg;
  const x = ui.ex;
  const ex = x && EX_BY_ID[x.type];
  const weekList = state.exercise.filter(e => e.date > addDays(d, -7) && e.date <= d);
  const wMin = weekList.reduce((a, e) => a + e.minutes, 0);
  const wSteps = weekList.reduce((a, e) => a + (e.steps || 0), 0);
  return `
    <div class="grid2">
      <section class="card">
        <h2>Add exercise or walking</h2>
        <div class="ex-grid">
          ${EXERCISES.map(e => `<button type="button" class="ex-tile ${x?.type === e.id ? 'on' : ''}" data-act="ex-pick" data-id="${e.id}"><span aria-hidden="true">${e.icon}</span>${esc(e.name)}</button>`).join('')}
        </div>
        ${ex ? `<form id="ex-form" class="ex-form">
          <h3>${ex.icon} ${esc(ex.name)}</h3>
          ${ex.steps ? `<div class="filters" role="group" aria-label="Count by">
            <button type="button" class="seg-btn ${x.by === 'min' ? 'on' : ''}" data-act="ex-by" data-by="min">Minutes</button>
            <button type="button" class="seg-btn ${x.by === 'steps' ? 'on' : ''}" data-act="ex-by" data-by="steps">Steps</button></div>` : ''}
          <div class="qty-chips">${(x.by === 'steps' ? [2000, 4000, 6000, 8000, 10000] : [15, 30, 45, 60, 90])
            .map(v => `<button type="button" class="qty-chip ${+x.val === v ? 'on' : ''}" data-act="ex-val" data-v="${v}">${x.by === 'steps' ? v.toLocaleString() + ' steps' : v + ' min'}</button>`).join('')}</div>
          <div class="row end">
            <label class="field"><span>${x.by === 'steps' ? 'Steps' : 'Minutes'}</span><input type="number" id="ex-val" min="1" step="1" value="${x.val || ''}" inputmode="numeric"></label>
            <button class="btn primary" type="submit">Add</button>
          </div>
          <p class="ex-result" id="ex-result" aria-live="polite"></p>
        </form>` : '<p class="muted small">Tap an activity, then pick how long.</p>'}
      </section>
      <section class="card">
        <h2>Activity on ${niceDate(d)}</h2>
        ${list.length ? `<ul class="entries">${list.map(e => `<li>
          <div><strong>${EX_BY_ID[e.type]?.icon || ''} ${esc(exName(e))}</strong><span class="muted">${e.minutes} min${e.steps ? ` · ${e.steps.toLocaleString()} steps` : ''}</span></div>
          <div class="entry-num"><span class="num">${kc(e.kcal)} kcal</span></div>
          <div class="entry-btns"><button class="btn icon small danger" data-act="ex-del" data-id="${e.id}" aria-label="Remove">✕</button></div></li>`).join('')}</ul>`
          : '<p class="empty">No activity logged for this day.</p>'}
        <div class="stats ex-stats">
          <div><span class="tile-lbl">Last 7 days</span><strong>${wMin} min</strong><span class="muted small">goal 150 min</span></div>
          <div><span class="tile-lbl">Steps (logged)</span><strong>${wSteps ? wSteps.toLocaleString() : '–'}</strong></div>
          <div><span class="tile-lbl">Burned</span><strong>${kc(weekList.reduce((a, e) => a + e.kcal, 0))} kcal</strong></div>
        </div>
        <p class="muted small">Burned calories are worked out for your weight (${r1(kg)} kg). They are <strong>not</strong> added to your food budget; they count as extra loss. A 20-minute walk after your meal also helps blood sugar.</p>
      </section>
    </div>`;
}
function exCalc() {
  const x = ui.ex, ex = EX_BY_ID[x.type];
  const v = +x.val || 0;
  const minutes = x.by === 'steps' ? Math.round(v / ex.steps) : v;
  return { minutes, steps: x.by === 'steps' ? v : ex.steps ? Math.round(v * ex.steps) : null, kcal: burn(ex, minutes, currentKg().kg) };
}

function logWeight(d) {
  const p = state.profile;
  const ws = sortedWeights();
  const w = ws[ws.length - 1];
  const onDay = state.weights.find(x => x.date === d);
  const b = bmi(p.heightCm, w.kg);
  const { rate, measured } = weekRate();
  const est = weightEstimate();
  const waist = state.waist.slice().sort((a, c) => a.date.localeCompare(c.date));
  const wLast = waist[waist.length - 1];
  return `
    <div class="grid2">
      <section class="card">
        <h2>Weigh-in for ${niceDate(d)}</h2>
        <form id="w-form">
          <div class="row end">
            <label class="field"><span>Weight (kg)</span><input type="number" id="w-kg" step="0.1" min="30" max="350" value="${onDay ? onDay.kg : ''}" placeholder="${r1(w.kg)}" required></label>
            <button class="btn primary" type="submit">Save</button>
          </div>
          <div class="seg" role="radiogroup" aria-label="Which scale">
            <label><input type="radio" name="w-src" value="home" ${onDay?.src !== 'other' ? 'checked' : ''}> My scale</label>
            <label><input type="radio" name="w-src" value="other" ${onDay?.src === 'other' ? 'checked' : ''}> Other scale (gym, hotel, pharmacy)</label>
          </div>
        </form>
        <p class="muted small">Weigh once a week, same day, first thing in the morning. Daily numbers swing 1–2 kg with water.</p>
      </section>
      <section class="card stats">
        <div><span class="tile-lbl">Latest</span><strong>${r1(w.kg)} kg</strong><span class="muted small">${shortDate(w.date)}</span></div>
        <div><span class="tile-lbl">Change</span><strong class="${w.kg < ws[0].kg ? 'delta-good' : ''}">${(w.kg - ws[0].kg > 0 ? '+' : '') + r1(w.kg - ws[0].kg)} kg</strong><span class="muted small">since ${shortDate(ws[0].date)}</span></div>
        <div><span class="tile-lbl">BMI</span><strong>${r1(b)}</strong><span class="muted small">${bmiLabel(b)}</span></div>
        <div><span class="tile-lbl">${measured ? 'Per week (4 wks)' : 'Expected per week'}</span><strong>${(rate > 0 ? '+' : '') + r1(rate)} kg</strong></div>
      </section>
    </div>
    <section class="card travel">
      <div class="card-head"><h2><span aria-hidden="true">✈</span> Can't weigh yourself? (travelling)</h2>
        <button type="button" class="cheat-toggle ${state.travel ? 'on' : ''}" data-act="travel" aria-pressed="${!!state.travel}">${state.travel ? 'Travel mode on' : 'Turn on travel mode'}</button></div>
      ${est ? `<div class="est">
          <div><span class="tile-lbl">Estimated weight today</span><strong>~${r1(est.kg)} kg</strong>
          <span class="muted small">From your ${r1(est.from.kg)} kg weigh-in ${est.days} day${est.days > 1 ? 's' : ''} ago and the food you logged (${est.loggedDays} of ${est.days} days; days without food logs count as on-budget).</span></div>
        </div>` : ''}
      <div class="grid2 travel-grid">
        <div>
          <p class="lbl">Do this instead</p>
          <ol class="steps">
            <li><strong>Keep logging food.</strong> The app estimates your weight from it (above), so the trend doesn't stop.</li>
            <li><strong>Use any scale you find</strong> (gym, hotel, pharmacy, railway station) and save it as "Other scale". Scales differ by 1–2 kg, so treat it as a rough check.</li>
            <li><strong>Measure your waist</strong> at the belly button with a tape, or note your belt hole. It's a scale-free check that fits in a bag.</li>
            <li><strong>Back home, wait 2–3 days</strong> before weighing. Salty restaurant food holds 1–2 kg of water that goes away on its own.</li>
            <li>Missing a week or two of weigh-ins changes nothing. Your trend picks up when you're back.</li>
          </ol>
        </div>
        <div>
          <p class="lbl">Waist (cm)</p>
          <form id="waist-form" class="row end">
            <label class="field"><span>Waist on ${shortDate(d)}</span><input type="number" id="wa-cm" min="50" max="250" step="0.5" value="${state.waist.find(x => x.date === d)?.cm ?? ''}" placeholder="${wLast ? wLast.cm : 'e.g. 120'}" required></label>
            <button class="btn" type="submit">Save</button>
          </form>
          ${waist.length ? `<p>${waist.length > 1 ? `<strong class="${wLast.cm < waist[0].cm ? 'delta-good' : ''}">${wLast.cm - waist[0].cm > 0 ? '+' : ''}${r1(wLast.cm - waist[0].cm)} cm</strong> since ${shortDate(waist[0].date)}. ` : ''}Latest ${wLast.cm} cm on ${shortDate(wLast.date)}.</p>
            <ul class="waist-list">${waist.slice(-5).reverse().map(x => `<li>${shortDate(x.date)} · ${x.cm} cm <button type="button" class="link-btn" data-act="del-waist" data-d="${x.date}">remove</button></li>`).join('')}</ul>` : '<p class="muted small">Measure standing, relaxed, tape level at the belly button.</p>'}
        </div>
      </div>
    </section>
    <section class="card">
      <div class="card-head"><h2>Weight trend</h2>
        <div class="filters" role="group" aria-label="Range">${[['30', '30 days'], ['90', '90 days'], ['365', '1 year'], ['all', 'All']].map(([k, v]) => `<button class="seg-btn ${ui.weightRange === k ? 'on' : ''}" data-act="wrange" data-r="${k}">${v}</button>`).join('')}</div>
      </div>
      <div class="chart" id="ch-w"></div>
    </section>
    <section class="card">
      <h2>All weigh-ins</h2>
      <table class="tbl"><thead><tr><th>Date</th><th class="num">kg</th><th class="num">BMI</th><th>Scale</th><th></th></tr></thead><tbody>
        ${ws.slice().reverse().map(x => `<tr><td>${niceDate(x.date)}</td><td class="num">${r1(x.kg)}</td><td class="num">${r1(bmi(p.heightCm, x.kg))}</td><td>${x.src === 'other' ? 'Other' : 'Mine'}</td>
        <td class="num"><button class="btn icon small danger" data-act="del-w" data-d="${x.date}" aria-label="Delete">✕</button></td></tr>`).join('')}
      </tbody></table>
    </section>`;
}

function logSleep(d) {
  const sl = state.sleep.slice().sort((a, b) => a.date.localeCompare(b.date));
  const avg = n => { const l = sl.filter(s => s.date > addDays(today(), -n)); return l.length ? l.reduce((a, s) => a + s.hours, 0) / l.length : null; };
  const q = sl.filter(s => s.date > addDays(today(), -30));
  const avgQ = q.length ? q.reduce((a, s) => a + s.quality, 0) / q.length : null;
  const cur = state.sleep.find(s => s.date === d);
  return `
    <div class="grid2">
      <section class="card">
        <h2>Sleep, woke up on ${niceDate(d)}</h2>
        <form id="s-form">
          <div class="row">
            <label class="field"><span>Went to bed</span><input type="time" id="s-bed" value="${cur?.bed || '23:00'}" required></label>
            <label class="field"><span>Woke up</span><input type="time" id="s-wake" value="${cur?.wake || '07:00'}" required></label>
          </div>
          <p class="lbl">How rested?</p>
          <div class="meal-chips" role="radiogroup" aria-label="How rested">
            ${[1, 2, 3, 4, 5].map(v => `<label><input type="radio" name="s-q" value="${v}" ${(cur?.quality ?? 3) === v ? 'checked' : ''}><span>${['', '😫 Exhausted', '🥱 Tired', '😐 OK', '🙂 Good', '😄 Great'][v]}</span></label>`).join('')}
          </div>
          <label class="field"><span>Notes</span><input id="s-notes" maxlength="120" placeholder="Optional" value="${esc(cur?.notes || '')}"></label>
          <p class="muted" id="s-preview"></p>
          <button class="btn primary" type="submit">${cur ? 'Update' : 'Save'}</button>
        </form>
      </section>
      <section class="card stats">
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

// Opening the food sheet for the log (add, or change an entry)
function logCtx(edit) {
  const d = currentView() === 'log' ? ui.logDate : today();
  return {
    verb: edit ? 'Update' : 'Add', where: edit ? '' : d === today() ? 'today' : shortDate(d),
    meal: edit?.meal, qty: edit?.qty, noSides: !!edit,
    onSubmit: ({ foodId, qty, meal, sides }) => {
      const list = (state.log[d] ||= []);
      const f = foodById(foodId);
      if (edit) { const it = list.find(x => x.id === edit.id); if (it) Object.assign(it, { foodId, qty, meal }); }
      else list.push({ id: uid(), foodId, qty, meal });
      for (const [sid, sq] of sides) list.push({ id: uid(), foodId: sid, qty: sq, meal });
      save(); render();
      toast(`${edit ? 'Updated' : 'Added'} ${f.name}: ${amountText(f, qty)}${sides.length ? ' with ' + sides.map(([sid]) => sideName(sid)).join(', ') : ''}`);
    },
  };
}

// ---------- new foods: look up online, sort into a section, save ----------
const QA_LABEL = Object.fromEntries(QA_TABS);
const QA_CAT = { breakfast: 'carb', rice: 'carb', curry: 'curry', protein: 'protein', drink: 'drink', fruit: 'snack', addon: 'extra' };
const plural = one => /s$/.test(one) ? one + 'es' : /(sh|ch|x)$/.test(one) ? one + 'es' : one + 's';
function makeCustom({ name, per100, one, g, source, url = '', qa: pickQa }) {
  const c = classify(name, per100);
  const qa = pickQa || c.qa;
  const liquid = qa === 'drink' || (c.liquid && !pickQa);
  return normCustom({
    id: 'c_' + uid(), name, one: one || 'serving', many: plural(one || 'serving'), unitG: g, custom: true, source, url,
    cat: qa === c.qa ? c.cat : QA_CAT[qa], diet: c.diet, liquid, meals: c.meals, qa: [qa],
    plan: { def: 1, min: 1, max: 2, step: 1 }, per100,
  });
}
function addCustom(f) {
  state.customFoods.push(f);
  state.pantry.push(f.id);
  ui.qaTab = f.qa[0]; ui.qaQuery = '';
  ui.lk = { open: false, q: '', results: null, sel: null, busy: false };
  ui.logTab = 'food';
  save(); render();
  openQuickAdd(f.id, logCtx());
  toast(`Saved ${f.name} under ${QA_LABEL[f.qa[0]] || 'My foods'}`);
}
const LK_SOURCES = [['indb', 'Indian dishes · Indian Nutrient Databank'], ['off', 'Packaged foods · Open Food Facts'], ['usda', 'General foods · USDA']];
function lkResultsHTML() {
  const L = ui.lk;
  if (L.busy) return '<p class="muted">Searching…</p>';
  if (!L.results) return '';
  const groups = LK_SOURCES.map(([k, label]) => [k, label, L.results[k] || [], L.errors?.[k]]);
  if (!groups.some(g => g[2].length)) return `<p class="empty">Nothing found for “${esc(L.q)}”. Try a simpler name (e.g. "pongal" instead of "ven pongal with ghee"), or type the values yourself below.</p>`;
  return groups.map(([k, label, list, err]) => list.length || err ? `
    <p class="lbl">${label}</p>
    ${err ? `<p class="muted small">${esc(err)}</p>` : ''}
    <ul class="lk-list">${list.map((r, i) => {
      const sv = r.serving ? Math.round(r.per100.kcal * r.serving.g / 100) : null;
      return `<li><button type="button" class="lk-item ${L.sel?.key === k + i ? 'on' : ''}" data-act="lk-pick" data-src="${k}" data-i="${i}">
        <strong>${esc(r.name)}</strong>${r.brand ? ` <span class="muted small">${esc(r.brand)}</span>` : ''}
        <span class="muted small">${r0(r.per100.kcal)} kcal per 100 g · ${r1(r.per100.protein)} g protein${sv != null ? ` · 1 ${esc(r.serving.one)} (${r.serving.g} g) = ${sv} kcal` : ''}</span>
      </button></li>`;
    }).join('')}</ul>` : '').join('');
}
function lkEditHTML() {
  const s = ui.lk.sel;
  if (!s) return '';
  return `<div class="lk-card" id="lk-card">
    <div class="card-head"><h3>Save this food</h3><span class="tag">${esc(s.source)}</span></div>
    <label class="field"><span>Name</span><input id="lk-name" value="${esc(s.name)}" maxlength="60"></label>
    <div class="row">
      <label class="field"><span>Serving name</span><input id="lk-one" value="${esc(s.one)}" maxlength="30"></label>
      <label class="field"><span>${s.qa === 'drink' ? 'ml' : 'Grams'} per serving</span><input type="number" id="lk-g" min="1" max="2000" value="${s.g}"></label>
    </div>
    <p class="lbl">Section <span class="muted small">(picked for you; tap to change)</span></p>
    <div class="variant-chips">${QA_TABS.map(([k, l]) => `<button type="button" class="variant-chip ${s.qa === k ? 'on' : ''}" data-act="lk-qa" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="qd-result lk-sum" id="lk-sum">${lkSumHTML()}</div>
    <div class="row">
      <button type="button" class="btn primary" data-act="lk-save">Save and add</button>
      <button type="button" class="btn" data-act="lk-cancel">Cancel</button>
    </div>
    ${s.url ? `<p class="muted small">Source: <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.source)}</a></p>` : `<p class="muted small">Source: ${esc(s.source)}${s.full && s.full !== s.name ? ` · “${esc(s.full)}”` : ''}</p>`}
  </div>`;
}
function lkSumHTML() {
  const s = ui.lk.sel, k = s.g / 100, p = s.per100;
  return `<div class="qd-kcal"><strong>${r0(p.kcal * k)}</strong> kcal per ${esc(s.one || 'serving')}</div>
    <div class="qd-macros">${[['Protein', r1(p.protein * k)], ['Carbs', r0(p.carbs * k)], ['Fat', r0(p.fat * k)], ['Fibre', r1((p.fiber || 0) * k)]]
      .map(([l, v]) => `<div><strong>${v} g</strong><span>${l}</span></div>`).join('')}</div>
    <p class="qd-breakdown">Per 100 ${s.qa === 'drink' ? 'ml' : 'g'}: ${r0(p.kcal)} kcal · ${r1(p.protein)} g protein · ${r1(p.carbs)} g carbs · ${r1(p.fat)} g fat</p>`;
}
async function runLookup(q) {
  q = q.trim();
  if (!q) return;
  ui.lk = { ...ui.lk, open: true, q, busy: true, results: null, errors: {}, sel: null };
  const paint = () => { const r = $('#lk-results'); if (r) r.innerHTML = lkResultsHTML(); const e = $('#lk-edit'); if (e) e.innerHTML = lkEditHTML(); };
  paint();
  const [a, b, c] = await Promise.allSettled([searchIndb(q), searchOff(q), searchUsda(q, state.settings?.usdaKey)]);
  if (ui.lk.q !== q) return; // a newer search started
  const take = (r, k, label) => { if (r.status === 'fulfilled') return r.value; const m = r.reason?.message || ''; ui.lk.errors[k] = m.includes('too many') ? m : `${label} didn't answer${m ? ` (${m})` : ''}. Check your connection and try again.`; return []; };
  ui.lk.results = { indb: take(a, 'indb', 'Indian Nutrient Databank'), off: take(b, 'off', 'Open Food Facts'), usda: take(c, 'usda', 'USDA') };
  ui.lk.busy = false;
  paint();
}
function bindLookup() {
  const det = $('#lookup');
  det.addEventListener('toggle', () => { ui.lk.open = det.open; });
  $('#lk-form').addEventListener('submit', e => { e.preventDefault(); runLookup($('#lk-q').value); });
  $('#lk-edit').addEventListener('input', e => {
    const s = ui.lk.sel; if (!s) return;
    if (e.target.id === 'lk-name') s.name = e.target.value;
    if (e.target.id === 'lk-one') s.one = e.target.value;
    if (e.target.id === 'lk-g') s.g = +e.target.value || 0;
    $('#lk-sum').innerHTML = lkSumHTML();
  });
  if (ui.lk.autorun) { ui.lk.autorun = false; det.scrollIntoView({ behavior: 'smooth', block: 'start' }); runLookup(ui.lk.q); }
}

log.after = () => {
  $('#log-date').addEventListener('change', e => { if (e.target.value) { ui.logDate = e.target.value; render(); } });
  bindQuickAdd();
  const d = ui.logDate;
  if (ui.logTab === 'food') {
    bindQaCard(() => dayItems(ui.logDate), 'added');
    $('#custom-form').addEventListener('submit', e => {
      e.preventDefault();
      const g = +$('#cf-g').value || 100;
      const per = v => (+v || 0) / g * 100;
      const name = $('#cf-name').value.trim();
      const one = $('#cf-unit').value.trim().toLowerCase();
      const per100 = { kcal: per($('#cf-kcal').value), protein: per($('#cf-p').value), carbs: per($('#cf-c').value), fat: per($('#cf-f').value), fiber: per($('#cf-fi').value) };
      const f = makeCustom({ name, per100, one, g, source: 'Typed in by you' });
      addCustom(f);
    });
    bindLookup();
  }
  if (ui.logTab === 'exercise' && $('#ex-form')) {
    const show = () => {
      const c = exCalc();
      $('#ex-result').innerHTML = c.minutes > 0
        ? `≈ <strong>${kc(c.kcal)} kcal</strong> burned · ${c.minutes} min${c.steps && ui.ex.by === 'steps' ? '' : c.steps ? ` · ~${c.steps.toLocaleString()} steps` : ''}`
        : 'Enter how long.';
    };
    $('#ex-val').addEventListener('input', e => { ui.ex.val = e.target.value; $$('[data-act="ex-val"]').forEach(b => b.classList.toggle('on', +b.dataset.v === +ui.ex.val)); show(); });
    $('#ex-form').addEventListener('submit', e => {
      e.preventDefault();
      const c = exCalc();
      if (!(c.minutes > 0)) return;
      state.exercise.push({ id: uid(), date: d, type: ui.ex.type, minutes: c.minutes, steps: c.steps || null, kcal: Math.round(c.kcal) });
      const name = EX_BY_ID[ui.ex.type].name;
      ui.ex = null;
      save(); render();
      toast(`Added ${name}: ${c.minutes} min · ${kc(c.kcal)} kcal`);
    });
    show();
  }
  if (ui.logTab === 'weight') {
    $('#w-form').addEventListener('submit', e => {
      e.preventDefault();
      const kg = +$('#w-kg').value;
      const src = $('input[name=w-src]:checked').value;
      state.weights = state.weights.filter(x => x.date !== d).concat({ date: d, kg, src });
      if (state.travel && src === 'home') state.travel = null; // back on your own scale
      save(); render(); toast(`Saved ${r1(kg)} kg`);
    });
    $('#waist-form').addEventListener('submit', e => {
      e.preventDefault();
      state.waist = state.waist.filter(x => x.date !== d).concat({ date: d, cm: +$('#wa-cm').value });
      save(); render(); toast('Waist saved');
    });
  }
  if (ui.logTab === 'sleep') {
    const pv = () => { $('#s-preview').textContent = `${r1(sleepHours($('#s-bed').value || '23:00', $('#s-wake').value || '07:00'))} hours`; };
    $('#s-bed').addEventListener('input', pv); $('#s-wake').addEventListener('input', pv); pv();
    $('#s-form').addEventListener('submit', e => {
      e.preventDefault();
      const bed = $('#s-bed').value, wake = $('#s-wake').value;
      state.sleep = state.sleep.filter(s => s.date !== d).concat({ date: d, bed, wake, hours: sleepHours(bed, wake), quality: +($('input[name=s-q]:checked')?.value || 3), notes: $('#s-notes').value.trim() });
      save(); render(); toast(`Saved ${r1(sleepHours(bed, wake))} h of sleep`);
    });
  }
  log.charts();
};
log.charts = () => {
  if (ui.logTab === 'weight' && $('#ch-w')) {
    const from = ui.weightRange === 'all' ? '' : addDays(today(), -+ui.weightRange);
    const ws = sortedWeights().filter(x => x.date >= from);
    lineChart($('#ch-w'), ws.map(x => ({ x: x.date, y: x.kg })), { unit: 'kg', fmt: v => r1(v), height: 260, label: 'Weight trend' });
  }
  if (ui.logTab === 'sleep' && $('#ch-s')) {
    const days = Array.from({ length: 30 }, (_, i) => addDays(today(), i - 29));
    const sd = Object.fromEntries(state.sleep.map(s => [s.date, s.hours]));
    barChart($('#ch-s'), days.map(d => ({ label: shortDate(d), sub: niceDate(d), value: sd[d] || 0 })),
      { unit: 'h', band: [7, 9], fmt: v => r1(v), height: 240, label: 'Hours slept per night for the last 30 nights; shaded band is 7 to 9 hours' });
  }
};

// ---------- Plan ----------
const SLOTS = {
  omad: [['Morning', 'Fasting window: water, black coffee or tea, low-calorie drinks'], ['Midday', 'Still fasting'], ['Afternoon', 'Still fasting'], ['The meal', 'One sitting. Eat in this order: protein → vegetables → curry → rice / idli']],
  three: [['Breakfast', ''], ['Lunch', ''], ['Snack', 'Evening'], ['Dinner', 'Keep it lighter than lunch']],
};
const planDay = () => state.plan.day === 'tomorrow' ? addDays(today(), 1) : today();
const planMode = () => state.plan.mode || state.profile.pattern || 'omad';
const slotNames = () => SLOTS[planMode()].map(s => s[0]);
function planTargets() {
  const en = energyNow();
  const b = dayBudget(planDay());
  return { kcal: state.plan.kcal || b.kcal, protein: state.plan.protein || en.proteinIdeal, budget: b, en };
}
function planSig() {
  const t = planTargets();
  return JSON.stringify([planMode(), t.kcal, t.protein, state.plan.seed, state.profile.diet, state.pantry.slice().sort()]);
}
function buildPlan() {
  const t = planTargets();
  const res = makePlan({
    foods: allFoods(), pantryIds: state.pantry, mode: planMode(), kcalTarget: t.kcal, proteinTarget: t.protein,
    diet: state.profile.diet || 'egg', nutrientTargets: tgtNow(), seed: state.plan.seed,
  });
  const items = [];
  for (const s of res.slots) {
    for (const it of s.items) {
      const ex = items.find(x => x.slot === s.name && x.foodId === it.foodId);
      if (ex) ex.qty += it.qty; else items.push({ id: uid(), foodId: it.foodId, qty: it.qty, slot: s.name });
    }
  }
  Object.assign(state.plan, { items, sig: planSig(), edited: false });
  save();
}
function planCtx(edit, slot) {
  const slots = slotNames();
  return {
    verb: edit ? 'Update' : 'Add', where: edit ? '' : 'to plan', meals: slots, mealLabel: 'When',
    meal: edit?.slot || slot || ui.planSlot || slots[slots.length - 1], qty: edit?.qty, noSides: !!edit,
    onSubmit: ({ foodId, qty, meal, sides }) => {
      const items = state.plan.items;
      const f = foodById(foodId);
      if (edit) Object.assign(items.find(x => x.id === edit.id) || {}, { foodId, qty, slot: meal });
      else items.push({ id: uid(), foodId, qty, slot: meal });
      for (const [sid, sq] of sides) items.push({ id: uid(), foodId: sid, qty: sq, slot: meal });
      state.plan.edited = true;
      ui.planSlot = meal;
      save(); render();
      toast(`${edit ? 'Updated' : 'Added'} ${f.name} ${edit ? '' : 'to ' + meal}`);
    },
  };
}

function pantryListHTML() {
  const q = ui.pantryQuery.trim().toLowerCase();
  const foods = dietFoods().filter(f => !(f.noPlan && !f.custom))
    .filter(f => q ? (f.name.toLowerCase().includes(q) || FAMILY_OF[f.id]?.name.toLowerCase().includes(q)) : f.qa?.[0] === ui.pantryTab || (ui.pantryTab === 'mine' && f.custom));
  if (!foods.length) return '<p class="empty">No foods here.</p>';
  const have = new Set(state.pantry);
  const fams = new Map(), singles = [];
  for (const f of foods) {
    const fam = FAMILY_OF[f.id];
    if (fam && fam.members.length > 1) { if (!fams.has(fam.id)) fams.set(fam.id, { fam, list: [] }); fams.get(fam.id).list.push(f); }
    else singles.push(f);
  }
  const pchip = (f, label) => `<button type="button" class="pan-chip ${have.has(f.id) ? 'on' : ''}" data-act="pantry" data-id="${f.id}" aria-pressed="${have.has(f.id)}">${have.has(f.id) ? '✓ ' : ''}${esc(label)} <span class="cost">${rupees(f.cost)}</span></button>`;
  return [...fams.values()].map(({ fam, list }) => `<div class="pan-row"><span class="pan-name">${esc(fam.name)}</span><div class="pan-chips">
      ${list.map(f => pchip(f, fam.members.find(m => m[0] === f.id)[1])).join('')}</div></div>`).join('')
    + (singles.length ? `<div class="pan-chips pan-singles">${singles.map(f => pchip(f, f.name)).join('')}</div>` : '');
}

function plan() {
  if (!state.profile || !latestWeight()) return needProfile();
  if (!state.plan.items || (state.plan.sig !== planSig() && !state.plan.edited)) buildPlan();
  const tg = planTargets();
  const { en, budget } = tg;
  const items = state.plan.items;
  const slots = SLOTS[planMode()];
  const names = slots.map(s => s[0]);
  for (const it of items) if (!names.includes(it.slot)) it.slot = names[names.length - 1];
  const t = sumItems(items, foodById);
  const stale = state.plan.sig !== planSig();
  const cost = items.reduce((a, it) => a + (foodById(it.foodId)?.cost || 1), 0) / Math.max(items.length, 1);
  const day = planDay();
  const meter = (v, max, cls = 'fill-series') => `<span class="meter"><span class="meter-fill ${cls}" style="width:${Math.min(v / max * 100, 100)}%"></span></span>`;
  const proteinNote = t.protein < en.proteinMin
    ? `<p class="note note-crit"><span aria-hidden="true">✕</span> Protein is ${r0(t.protein)} g, below your ${en.proteinMin} g minimum. Add eggs, curd, soya chunks or roasted chana (all ₹).</p>`
    : t.protein < tg.protein - 5
      ? `<p class="note note-warn"><span aria-hidden="true">!</span> Protein is ${r0(t.protein)} g: above your ${en.proteinMin} g minimum but short of ${tg.protein} g. Egg whites, soya chunks or whey close the gap.</p>` : '';
  const kDiff = t.kcal - tg.kcal;
  const { gaps } = items.length ? analyse(t, tgtNow(), dietFoods(), state.pantry) : { gaps: [] };
  const hasCustom = state.customFoods.length > 0;
  return `
    <section class="card plan-top">
      <div class="plan-row">
        <div class="filters" role="group" aria-label="Plan for">
          <button type="button" class="seg-btn ${state.plan.day !== 'tomorrow' ? 'on' : ''}" data-act="plan-day" data-k="today">Today · ${shortDate(today())}</button>
          <button type="button" class="seg-btn ${state.plan.day === 'tomorrow' ? 'on' : ''}" data-act="plan-day" data-k="tomorrow">Tomorrow · ${shortDate(addDays(today(), 1))}</button>
        </div>
        <div class="filters" role="group" aria-label="Eating pattern">
          <button type="button" class="seg-btn ${planMode() === 'omad' ? 'on' : ''}" data-act="plan-mode" data-k="omad">One meal + liquids</button>
          <button type="button" class="seg-btn ${planMode() === 'three' ? 'on' : ''}" data-act="plan-mode" data-k="three">3 meals</button>
        </div>
      </div>
      <div class="sliders">
        <label class="slider"><span>Calories <strong class="num" id="pl-kcal-v">${kc(tg.kcal)}</strong></span>
          <input type="range" id="pl-kcal" min="1200" max="4000" step="50" value="${tg.kcal}"></label>
        <label class="slider"><span>Protein <strong class="num" id="pl-p-v">${tg.protein} g</strong></span>
          <input type="range" id="pl-p" min="40" max="220" step="5" value="${tg.protein}"></label>
      </div>
      <p class="muted small">${budget.cheat ? `🍕 ${niceDate(day)} is marked as a cheat day, so the budget is ${kc(budget.kcal)} kcal.`
        : `Your budget for ${niceDate(day)} is <strong>${kc(budget.kcal)} kcal</strong>.${budget.cut ? ' ' + budgetReason(day, budget) : ''}`}
        ${state.plan.kcal || state.plan.protein ? ' You changed the targets above.' : ''}</p>
      <div class="row">
        ${state.plan.kcal || state.plan.protein ? '<button class="btn" type="button" data-act="plan-reset">Use my budget</button>' : ''}
        <button class="btn primary" type="button" data-act="plan-shuffle">↻ Another plan</button>
      </div>
    </section>
    <div class="grid2 plan-grid">
      <div>
      <section class="card">
        <div class="card-head"><h2>Plan for ${state.plan.day === 'tomorrow' ? 'tomorrow' : 'today'}</h2>${state.plan.edited ? '<span class="tag">edited by you</span>' : ''}</div>
        <div class="plan-meters">
          <div><span class="tile-lbl">Calories</span><strong class="num">${kc(t.kcal)}</strong><span class="muted small"> / ${kc(tg.kcal)}</span>${meter(t.kcal, tg.kcal, kDiff > 100 ? 'fill-warn' : 'fill-series')}
            <span class="muted small">${Math.abs(kDiff) < 50 ? 'On target' : kDiff > 0 ? `${kc(kDiff)} over` : `${kc(-kDiff)} under`}</span></div>
          <div><span class="tile-lbl">Protein</span><strong class="num">${r0(t.protein)} g</strong><span class="muted small"> / ${tg.protein}</span>${meter(t.protein, tg.protein)}
            <span class="muted small">${t.protein >= tg.protein - 5 ? 'On target' : `${r0(tg.protein - t.protein)} g short`}</span></div>
          <div><span class="tile-lbl">Fibre</span><strong class="num">${r0(t.fiber)} g</strong>${meter(t.fiber, tgtNow().fiber)}<span class="muted small">Cost ${rupees(Math.round(cost))}</span></div>
        </div>
        ${stale ? '<p class="note note-warn"><span aria-hidden="true">!</span> Your foods or targets changed since you edited this plan. <button type="button" class="link-btn" data-act="plan-rebuild">Make a new plan</button></p>' : ''}
        ${proteinNote}
        ${slots.map(([name, note]) => {
          const list = items.filter(it => it.slot === name);
          if (!list.length && planMode() === 'omad' && name !== 'The meal' && name !== 'Morning') return '';
          return `<h3 class="sub-h">${name} ${note ? `<span class="muted small">· ${esc(note)}</span>` : ''}</h3>
          <ul class="entries plan-list">${list.map(it => {
            const f = foodById(it.foodId); if (!f) return '';
            const nn = nutrientsFor(f, it.qty);
            return `<li>
              <button type="button" class="entry-main" data-act="plan-edit" data-id="${it.id}" aria-label="Change ${esc(f.name)}"><strong>${esc(f.name)}</strong><span class="muted">${esc(qtyText(f, it.qty))} · ${rupees(f.cost)}</span></button>
              <div class="entry-num"><span class="num">${r0(nn.kcal)} kcal</span><span class="muted num">${r1(nn.protein)} g protein</span></div>
              <div class="entry-btns">
                <button class="btn icon small" data-act="plan-qty" data-id="${it.id}" data-n="-1" aria-label="Less">−</button>
                <button class="btn icon small" data-act="plan-qty" data-id="${it.id}" data-n="1" aria-label="More">+</button>
                <button class="btn icon small danger" data-act="plan-del" data-id="${it.id}" aria-label="Remove">✕</button>
              </div></li>`;
          }).join('')}</ul>
          <button type="button" class="add-slot" data-act="plan-add" data-slot="${esc(name)}">+ Add to ${esc(name.toLowerCase())}</button>`;
        }).join('')}
        <p class="muted small">Tap a food to change its type or amount. Use − + to adjust, ✕ to remove.</p>
        <div class="row end">
          ${state.plan.day === 'tomorrow' ? '<span class="muted small">Plan saved. Come back tomorrow to add it to your log.</span>'
            : '<button class="btn primary" data-act="plan-log">Add this plan to today\'s log</button>'}
        </div>
      </section>
      <section class="card" id="plan-add-card">
        <h2>Add a food to the plan</h2>
        ${qaCardBody({ marks: items, word: 'in plan', hint: `Adding to <strong>${esc(ui.planSlot && names.includes(ui.planSlot) ? ui.planSlot : names[names.length - 1])}</strong>. You can change it in the next step.` })}
      </section>
      </div>
      <div>
      <section class="card">
        <div class="card-head"><h2>Foods you have</h2><span class="muted small">${state.pantry.length} ticked</span></div>
        <p class="muted small">Tap to tick what's at home; new plans only use ticked foods. ₹ cheap · ₹₹ moderate · ₹₹₹ costly.</p>
        <input type="search" id="pan-q" class="qa-search" placeholder="Find a food" value="${esc(ui.pantryQuery)}" autocomplete="off" aria-label="Find a food in your list">
        <div class="qa-tabs" id="pan-tabs" role="tablist" aria-label="Food sections" ${ui.pantryQuery ? 'hidden' : ''}>
          ${QA_TABS.concat(hasCustom ? [['mine', 'My foods']] : []).map(([k, l]) => `<button type="button" role="tab" class="qa-tab ${k === ui.pantryTab ? 'on' : ''}" aria-selected="${k === ui.pantryTab}" data-act="pan-tab" data-k="${k}">${l}</button>`).join('')}
        </div>
        <div id="pan-list" class="pan-list">${pantryListHTML()}</div>
      </section>
      ${items.length ? `<section class="card">
        <h2>Vitamins in this plan</h2>
        ${gaps.length ? `<p class="muted small">Below 90 % of target. Tap + to add a cheap fix to the plan.</p>
          <ul class="sug-list">${gaps.slice(0, 6).map(g => {
            const pick = [...g.fromPantry, ...g.toAdd].sort((a, c) => (a.f.cost - c.f.cost) || (c.score - a.score))[0];
            return `<li><span><strong>${g.label}</strong> ${chip(g.st)} <span class="muted small">${r0(g.pct)} %</span>
              ${pick ? `<br><span class="muted small">${esc(pick.f.name)}: ${amt(pick.per, g.unit)} per ${esc(pick.f.one)} · ${rupees(pick.f.cost)}</span>` : ''}</span>
              ${pick ? `<button type="button" class="mini-add" data-act="suggest-add" data-id="${pick.f.id}">+ Add</button>` : ''}</li>`;
          }).join('')}</ul>` : '<p class="ok-line"><span class="chip chip-good"><span aria-hidden="true">✓</span>OK</span> Every tracked vitamin and mineral is at 90 % or more.</p>'}
      </section>` : ''}
      <section class="card tips">
        <h2>Tips</h2>
        <ul>
          ${planMode() === 'omad' ? '<li>Eat the meal at the same time every day. When hunger waves hit, drink water with a pinch of salt; they pass in about 20 minutes.</li>' : '<li>Make lunch the biggest meal and dinner the lightest.</li>'}
          <li>Use 1 teaspoon of oil per dish you sauté. One tablespoon is ~120 kcal.</li>
          <li>Keep coffee or tea at least 1 hour away from the meal so you absorb the iron.</li>
          <li>Cheapest protein per rupee: eggs, soya chunks, roasted chana, curd, dal.</li>
        </ul>
      </section>
      </div>
    </div>
    ${dialogHTML()}`;
}
plan.after = () => {
  bindQuickAdd();
  bindQaCard(() => state.plan.items || [], 'in plan');
  const k = $('#pl-kcal'), p = $('#pl-p');
  k.addEventListener('input', () => { $('#pl-kcal-v').textContent = kc(+k.value); });
  p.addEventListener('input', () => { $('#pl-p-v').textContent = p.value + ' g'; });
  k.addEventListener('change', () => { state.plan.kcal = +k.value; buildPlan(); render(); });
  p.addEventListener('change', () => { state.plan.protein = +p.value; buildPlan(); render(); });
  const pq = $('#pan-q');
  pq.addEventListener('input', () => {
    ui.pantryQuery = pq.value;
    $('#pan-tabs').hidden = !!pq.value.trim();
    $('#pan-list').innerHTML = pantryListHTML();
  });
};

// ---------- Vitamins ----------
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
      <p class="muted small">Targets are the US NIH daily recommendations for your age and gender. Iron is set 1.8× higher because most of your iron comes from plant foods and eggs. Food values are averages, so treat this as a guide, not a lab result. "+ Add" logs the food to today.</p>
    </section>
    <section class="card">
      <h2>Get these blood tests</h2>
      <p>Food tracking estimates what you eat; a blood test shows what your body actually has. Ask for: <strong>vitamin D, vitamin B12, iron/ferritin + CBC, HbA1c, lipid profile, thyroid (TSH)</strong>.</p>
    </section>
    ${dialogHTML()}`;
}
nutrients.after = () => bindQuickAdd();

// ---------- Profile ----------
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
            <label class="field"><span>Daily calorie limit (kcal)</span><input type="number" id="p-cap" min="1200" max="4000" step="50" value="${p?.kcalCap ?? 1800}"></label>
            <label class="field"><span>Usual cheat meal day (kcal)</span><input type="number" id="p-cheat" min="2000" max="6000" step="100" value="${p?.cheatKcal ?? 3500}"></label>
          </div>
          <p class="muted small">Your daily budget never goes above the limit. After a cheat day the extra is spread over the next ${PAYBACK_DAYS} days, but no day goes under ${p?.gender === 'female' ? '1,200' : '1,500'} kcal.</p>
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
            <dt>Calories burned at rest (BMR)</dt><dd>${kc(en.bmr)} kcal</dd>
            <dt>Calories burned per day</dt><dd>${kc(en.tdee)} kcal</dd>
            <dt>Daily calorie budget</dt><dd><strong>${kc(en.target)} kcal</strong>${en.capped ? ' (your limit)' : ''}</dd>
            <dt>Weekly budget</dt><dd>${kc(en.target * 7)} kcal, cheat day included</dd>
            <dt>Expected loss</dt><dd>~${r1((en.tdee - en.target) * 7 / 7700)} kg/week</dd>
            <dt>Protein</dt><dd><strong>${en.proteinIdeal} g</strong> ideal · ${en.proteinMin} g minimum</dd>
          </dl>
          ${en.capped && en.target < en.softFloor ? `<p class="note note-warn"><span aria-hidden="true">!</span> ${kc(en.target)} kcal is below 75 % of your resting burn (${kc(en.softFloor)}). That's fine for most people with plenty of protein, but tell your doctor, and eat more on days you feel dizzy or weak.</p>` : ''}
          ${en.floored ? `<p class="note note-warn"><span aria-hidden="true">!</span> Your goal would put you below ${kc(en.softFloor)} kcal, so the target is held there.</p>` : ''}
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
      <details class="manual">
        <summary>Online food search</summary>
        <form id="usda-form" class="row end">
          <label class="field grow"><span>Your USDA FoodData Central key (optional)</span><input id="usda-key" value="${esc(state.settings?.usdaKey || '')}" placeholder="Empty = shared demo key, about 10 searches an hour" autocomplete="off"></label>
          <button class="btn" type="submit">Save</button>
        </form>
        <p class="muted small">Indian dishes and packaged foods don't need a key. For more USDA searches, get a free key at <a href="https://api.data.gov/signup/" target="_blank" rel="noopener">api.data.gov/signup</a> (1,000 an hour) and paste it here. It stays in this browser.</p>
      </details>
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
      kcalCap: +$('#p-cap').value || null,
      cheatKcal: +$('#p-cheat').value || 3500,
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
  $('#usda-form').addEventListener('submit', e => {
    e.preventDefault();
    state.settings.usdaKey = $('#usda-key').value.trim();
    save(); toast(state.settings.usdaKey ? 'USDA key saved' : 'Using the shared demo key');
  });
  $('#imp').addEventListener('change', async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (typeof data !== 'object' || !data || !('log' in data)) throw new Error('bad');
      if (!confirm('Replace all data in this browser with the backup?')) return;
      setState(migrate({ version: 1, ...data })); render(); toast('Backup imported');
    } catch { alert('That file is not a backup from this app.'); }
  });
};

// ---------- global actions ----------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  const view = currentView();
  if (a === 'day') { ui.logDate = addDays(ui.logDate, +b.dataset.n); if (ui.logDate > today()) ui.logDate = today(); render(); }
  if (a === 'day-today') { ui.logDate = today(); render(); }
  if (a === 'log-tab') { ui.logTab = b.dataset.k; render(); }
  if (a === 'log-tab-go') { ui.logTab = b.dataset.k; }
  if (a === 'goto-day') { ui.logDate = b.dataset.d; ui.logTab = 'food'; location.hash = '#log'; }
  if (a === 'cheat') {
    const d = b.dataset.d;
    if (state.cheat[d]) delete state.cheat[d]; else state.cheat[d] = true;
    save(); render();
    toast(state.cheat[d] ? `🍕 ${niceDate(d)} marked as a cheat day` : `${niceDate(d)} is a normal day again`);
  }
  if (a === 'qa-tab') {
    ui.qaTab = b.dataset.k;
    $$('.qa-tab[data-act="qa-tab"]').forEach(t => { const on = t === b; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    ui.qaRedraw?.();
  }
  if (a === 'qa-open') openQuickAdd(b.dataset.id, view === 'plan' ? planCtx() : logCtx());
  if (a === 'suggest-add') {
    const ctx = view === 'plan' ? planCtx() : logCtx();
    if (b.dataset.q) ctx.qty = +b.dataset.q;
    openQuickAdd(b.dataset.id, ctx);
  }
  if (a === 'qa-close') $('#qa-dlg')?.close();
  // looking up a new food
  if (a === 'lk-go') {
    ui.lk = { ...ui.lk, open: true, q: ui.qaQuery.trim(), autorun: true };
    if (view === 'log' && ui.logTab === 'food') render();
    else { ui.logTab = 'food'; location.hash = '#log'; }
  }
  if (a === 'lk-pick') {
    const r = ui.lk.results?.[b.dataset.src]?.[+b.dataset.i];
    if (!r) return;
    const c = classify(r.name, r.per100);
    const sv = r.serving || defaultServing(c.qa, c.liquid);
    ui.lk.sel = { key: b.dataset.src + b.dataset.i, name: r.name, full: r.full, per100: r.per100, source: r.source, url: r.url, qa: c.qa, one: sv.one, g: sv.g };
    $$('.lk-item').forEach(x => x.classList.toggle('on', x === b));
    $('#lk-edit').innerHTML = lkEditHTML();
    $('#lk-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  if (a === 'lk-qa') {
    ui.lk.sel.qa = b.dataset.k;
    $$('[data-act="lk-qa"]').forEach(x => x.classList.toggle('on', x === b));
    $('#lk-sum').innerHTML = lkSumHTML();
  }
  if (a === 'lk-cancel') { ui.lk.sel = null; $('#lk-edit').innerHTML = ''; $$('.lk-item').forEach(x => x.classList.remove('on')); }
  if (a === 'lk-save') {
    const s = ui.lk.sel;
    if (!s.name.trim() || !(s.g > 0)) { toast('Add a name and a serving size'); return; }
    addCustom(makeCustom({ name: s.name.trim(), per100: s.per100, one: s.one.trim().toLowerCase() || 'serving', g: s.g, source: s.source, url: s.url, qa: s.qa }));
  }
  if (a === 'entry-edit') {
    const it = dayItems(ui.logDate).find(x => x.id === b.dataset.id);
    if (it) openQuickAdd(it.foodId, logCtx(it));
  }
  if (a === 'qty' || a === 'del-entry') {
    const list = state.log[ui.logDate] || [];
    const it = list.find(x => x.id === b.dataset.id);
    if (!it) return;
    if (a === 'qty') it.qty = Math.round((it.qty + (foodById(it.foodId)?.step ?? 0.5) * +b.dataset.n) * 100) / 100;
    if (a === 'del-entry' || it.qty <= 0) state.log[ui.logDate] = list.filter(x => x !== it);
    save(); render();
  }
  if (a === 'copy-prev') {
    const prev = dayItems(addDays(ui.logDate, -1));
    (state.log[ui.logDate] ||= []).push(...prev.map(x => ({ ...x, id: uid() })));
    save(); render(); toast(`Copied ${prev.length} items`);
  }
  // exercise
  if (a === 'ex-pick') { const ex = EX_BY_ID[b.dataset.id]; ui.ex = ui.ex?.type === ex.id ? null : { type: ex.id, by: 'min', val: 30 }; render(); }
  if (a === 'ex-by') { ui.ex.by = b.dataset.by; ui.ex.val = b.dataset.by === 'steps' ? 6000 : 30; render(); }
  if (a === 'ex-val') { ui.ex.val = +b.dataset.v; render(); }
  if (a === 'ex-del') { state.exercise = state.exercise.filter(x => x.id !== b.dataset.id); save(); render(); }
  // plan
  if (a === 'plan-day') { state.plan.day = b.dataset.k; save(); render(); }
  if (a === 'plan-mode') { state.plan.mode = b.dataset.k; ui.planSlot = null; buildPlan(); render(); }
  if (a === 'plan-shuffle') { state.plan.seed = (state.plan.seed || 1) + 1; buildPlan(); render(); }
  if (a === 'plan-rebuild') { buildPlan(); render(); }
  if (a === 'plan-reset') { state.plan.kcal = null; state.plan.protein = null; buildPlan(); render(); }
  if (a === 'plan-add') {
    ui.planSlot = b.dataset.slot;
    render();
    $('#plan-add-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#qa-q')?.focus({ preventScroll: true });
  }
  if (a === 'plan-edit') { const it = state.plan.items.find(x => x.id === b.dataset.id); if (it) openQuickAdd(it.foodId, planCtx(it)); }
  if (a === 'plan-qty' || a === 'plan-del') {
    const it = state.plan.items.find(x => x.id === b.dataset.id);
    if (!it) return;
    if (a === 'plan-qty') it.qty = Math.round((it.qty + (foodById(it.foodId)?.step ?? 1) * +b.dataset.n) * 100) / 100;
    if (a === 'plan-del' || it.qty <= 0) state.plan.items = state.plan.items.filter(x => x !== it);
    state.plan.edited = true;
    save(); render();
  }
  if (a === 'plan-log') {
    const omad = planMode() !== 'three';
    const entries = state.plan.items.map(it => {
      const liquid = foodById(it.foodId)?.liquid;
      return { id: uid(), foodId: it.foodId, qty: it.qty, meal: omad ? (liquid ? 'Drink' : 'Meal') : (it.slot === 'Snack' && liquid ? 'Drink' : it.slot) };
    });
    (state.log[today()] ||= []).push(...entries);
    save(); ui.logDate = today(); ui.logTab = 'food'; location.hash = '#log'; toast(`Added ${entries.length} items to today`);
  }
  if (a === 'pantry') {
    const id = b.dataset.id;
    const on = !state.pantry.includes(id);
    state.pantry = on ? [...state.pantry, id] : state.pantry.filter(x => x !== id);
    if (!state.plan.edited) buildPlan();
    save(); render();
    toast(`${foodById(id).name} ${on ? 'ticked' : 'unticked'}${state.plan.edited ? '' : ', plan updated'}`);
  }
  if (a === 'pan-tab') {
    ui.pantryTab = b.dataset.k;
    $$('#pan-tabs .qa-tab').forEach(t => { const on = t === b; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); });
    $('#pan-list').innerHTML = pantryListHTML();
  }
  // home
  if (a === 'goal-set') { state.profile.goalKg = +b.dataset.kg; save(); render(); toast(`Goal set: ${b.dataset.kg} kg`); }
  // weight / sleep / travel
  if (a === 'travel') {
    state.travel = state.travel ? null : { since: today() };
    save(); render();
    toast(state.travel ? '✈ Travel mode on: weight will be estimated from your food log' : 'Travel mode off');
  }
  if (a === 'nrange') { ui.nutrRange = b.dataset.r; render(); }
  if (a === 'wrange') { ui.weightRange = b.dataset.r; render(); }
  if (a === 'del-w') {
    if (state.weights.length <= 1) { alert('Keep at least one weigh-in: your targets are based on it.'); return; }
    if (confirm('Delete this weight entry?')) { state.weights = state.weights.filter(x => x.date !== b.dataset.d); save(); render(); }
  }
  if (a === 'del-s') { if (confirm('Delete this sleep entry?')) { state.sleep = state.sleep.filter(x => x.date !== b.dataset.d); save(); render(); } }
  if (a === 'del-waist') { state.waist = state.waist.filter(x => x.date !== b.dataset.d); save(); render(); }
  if (a === 'unlock') { ui.editLocked = true; render(); }
  if (a === 'export') {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); link.download = `diet-tracker-backup-${today()}.json`; link.click();
    URL.revokeObjectURL(link.href);
  }
  if (a === 'reset') {
    if (confirm('Delete ALL your data (profile, food log, weight, sleep, exercise) from this browser? This cannot be undone. Export a backup first if you want to keep it.')) {
      clearAll(); render();
    }
  }
});

// ---------- router ----------
const views = { dashboard, log, plan, nutrients, profile };
// Old links (#weight, #sleep, #food, #exercise) open the matching tab of the Log page
const ALIAS = { weight: 'weight', sleep: 'sleep', food: 'food', exercise: 'exercise' };
function currentView() {
  const name = location.hash.slice(1) || 'dashboard';
  return views[name] ? name : 'dashboard';
}
function render() {
  const raw = location.hash.slice(1);
  if (ALIAS[raw]) { ui.logTab = ALIAS[raw]; history.replaceState(null, '', '#log'); }
  const name = currentView();
  const view = views[name];
  $$('.nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + name));
  const open = $('#qa-dlg');
  if (open?.open) open.close();
  $('#view').innerHTML = view();
  // Pages other than Profile show only a "set up your profile" card until there is a profile and a weight
  if (name === 'profile' || (state.profile && latestWeight())) view.after?.();
  if (!state.profile && name === 'profile') $('#p-gender')?.focus();
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
let rz, lastW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(rz);
  rz = setTimeout(() => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    if (state.profile && latestWeight() && $('.chart')) views[currentView()]?.charts?.();
  }, 150);
});
render();
