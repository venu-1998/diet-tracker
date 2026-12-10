// Shared state, helpers and day-level maths (budgets, cheat days, exercise, weight estimate).
import { FOODS, DEFAULT_PANTRY, finalize, OLD_UNIT_G } from './foods.js?v=6';
import { energy, targets, sumItems } from './nutrition.js?v=6';
import { EX_BY_ID } from './exercise.js?v=6';

// ---------- storage (stays in this browser only) ----------
const KEY = 'diet-tracker.v1';
export const blank = () => ({
  version: 3, profile: null, pantry: DEFAULT_PANTRY.slice(), customFoods: [],
  log: {}, weights: [], sleep: [], exercise: [], cheat: {}, travel: null, waist: [], settings: {},
  plan: { mode: null, seed: 1, kcal: null, protein: null, day: 'today', items: null, sig: null, edited: false },
});
export let state = load();
if (localStorage.getItem(KEY)) save(); // keep the upgraded format
export function setState(s) { state = s; save(); }
export function clearAll() { localStorage.removeItem(KEY); state = blank(); }
function load() {
  let s;
  try { s = { ...blank(), version: 1, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return blank(); }
  return migrate(s);
}
export function migrate(s) {
  const b = blank();
  // Version 2 changed some serving sizes (e.g. curd bowl 200 g → cup 150 g); keep grams eaten the same.
  if ((s.version || 1) < 2) {
    const byId = Object.fromEntries(FOODS.map(f => [f.id, f]));
    for (const list of Object.values(s.log || {})) {
      for (const it of list) {
        const old = OLD_UNIT_G[it.foodId];
        if (old && byId[it.foodId]) it.qty = Math.round(it.qty * old / byId[it.foodId].unitG * 100) / 100;
      }
    }
  }
  // Version 3: exercise, cheat days, travel, waist, daily calorie limit, editable plans.
  if ((s.version || 1) < 3) {
    if (s.profile) {
      s.profile.kcalCap ??= 1800;
      s.profile.cheatKcal ??= 3500;
    }
    s.plan = { ...b.plan, ...(s.plan || {}), items: null, sig: null, edited: false, day: 'today' };
  }
  for (const k of ['exercise', 'waist', 'weights', 'sleep']) s[k] ||= [];
  s.cheat ||= {};
  s.settings ||= {};
  s.log ||= {};
  s.version = 3;
  s.customFoods = (s.customFoods || []).map(normCustom);
  return s;
}
export function normCustom(f) {
  const CAT_TO_QA = { protein: 'protein', carb: 'rice', curry: 'curry', veg: 'curry', fruit: 'fruit', seed: 'fruit', snack: 'fruit', drink: 'drink', fat: 'addon', extra: 'addon' };
  if (!f.one) { f.one = f.unit || 'serving'; f.many = f.one; }
  if (!f.qa?.length) f.qa = [CAT_TO_QA[f.cat] || 'addon'];
  return finalize(f);
}
export function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

// ---------- helpers ----------
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const iso = d => d.toLocaleDateString('en-CA');
export const today = () => iso(new Date());
export const addDays = (s, n) => { const d = new Date(s + 'T00:00'); d.setDate(d.getDate() + n); return iso(d); };
export const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5);
export const niceDate = s => new Date(s + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
export const shortDate = s => new Date(s + 'T00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const weekday = s => new Date(s + 'T00:00').toLocaleDateString(undefined, { weekday: 'short' });
export const r0 = v => Math.round(v);
export const r1 = v => Math.round(v * 10) / 10;
export const kc = v => Math.round(v).toLocaleString();
export const amt = (v, unit) => (v < 10 && unit !== 'kcal' ? r1(v) : r0(v)).toLocaleString() + (unit ? ' ' + unit : '');
export const uid = () => Math.random().toString(36).slice(2, 10);

export const allFoods = () => FOODS.concat(state.customFoods);
export const foodById = id => allFoods().find(f => f.id === id);
export const dietOk = (f, diet = state.profile?.diet || 'egg') =>
  diet === 'nonveg' || (diet === 'egg' ? f.diet !== 'nonveg' : f.diet === 'veg');
export const rupees = c => '₹'.repeat(c || 1);

// 1.5 → "1½", 0.5 → "½"
export const frac = q => {
  const w = Math.floor(q + 1e-9), r = Math.round((q - w) * 100) / 100;
  const sym = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' }[r];
  if (sym === undefined) return String(+q.toFixed(2));
  return (w || !sym ? String(w) : '') + sym;
};
export const amountText = (f, q) => `${frac(q)} ${q > 1 ? f.many : f.one}`;
export const weightText = (f, q) => { const w = f.unitG * q; return `${(w < 10 ? r1(w) : r0(w)).toLocaleString()} ${f.liquid && !f.solidWeight ? 'ml' : 'g'}`; };
export const qtyText = (f, q) => `${amountText(f, q)} · ${weightText(f, q)}`;

export const ui = {
  logDate: today(), logTab: 'food', nutrRange: '7', weightRange: '90', editLocked: false,
  qaTab: 'recent', qaQuery: '', qa: null, lk: { open: false, q: '', results: null, sel: null, busy: false }, ex: null, pantryTab: 'breakfast', pantryQuery: '', planSlot: null,
};

export function chip(st) {
  return `<span class="chip chip-${st.key}"><span aria-hidden="true">${st.icon}</span>${st.label}</span>`;
}
export function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2400);
}

// ---------- body numbers ----------
export const sortedWeights = () => state.weights.slice().sort((a, b) => a.date.localeCompare(b.date));
export function latestWeight() { const w = sortedWeights(); return w.length ? w[w.length - 1] : null; }
export function energyNow() {
  const w = latestWeight();
  return state.profile && w ? energy(state.profile, w.kg) : null;
}
export function tgtNow() {
  const en = energyNow();
  return targets(state.profile, en?.target, en);
}

// ---------- food per day ----------
export const dayItems = d => state.log[d] || [];
export const dayTotals = d => sumItems(dayItems(d), foodById);
export function avgTotals(days) {
  const dates = Array.from({ length: days }, (_, i) => addDays(today(), -i)).filter(d => dayItems(d).length);
  if (!dates.length) return { totals: null, n: 0 };
  const sum = {};
  for (const d of dates) for (const [k, v] of Object.entries(dayTotals(d))) sum[k] = (sum[k] || 0) + v;
  for (const k of Object.keys(sum)) sum[k] /= dates.length;
  return { totals: sum, n: dates.length };
}

// ---------- exercise ----------
export const dayExercise = d => state.exercise.filter(x => x.date === d);
export const burnedOn = d => dayExercise(d).reduce((a, x) => a + x.kcal, 0);
export const exName = x => EX_BY_ID[x.type]?.name || 'Activity';

// ---------- cheat days and the daily calorie budget ----------
// A cheat day's extra calories (above the normal budget) are paid back evenly over the
// next PAYBACK_DAYS days, so the week still averages out to the normal budget.
// No day is ever set below the safe floor (1,500 kcal for men, 1,200 for women).
export const PAYBACK_DAYS = 6;
export const isCheat = d => !!state.cheat[d];
export const cheatKcal = () => Number(state.profile?.cheatKcal) || 3500;
export function cheatEaten(c) {
  const eaten = dayTotals(c).kcal;
  if (c < today()) return dayItems(c).length ? eaten : cheatKcal();
  return Math.max(eaten, cheatKcal()); // today or later: expect the usual cheat meal
}
export function dayBudget(d) {
  const en = energyNow();
  if (!en) return null;
  const base = en.target;
  if (isCheat(d)) return { kcal: Math.max(cheatKcal(), base), base, cut: 0, wanted: 0, cheat: true, from: [] };
  let wanted = 0; const from = [];
  for (let i = 1; i <= PAYBACK_DAYS; i++) {
    const c = addDays(d, -i);
    if (!isCheat(c)) continue;
    wanted += Math.max(0, cheatEaten(c) - base) / PAYBACK_DAYS;
    from.push(c);
  }
  const cut = Math.min(wanted, Math.max(base - en.floor, 0));
  return { kcal: Math.round((base - cut) / 10) * 10, base, cut: Math.round(cut), wanted: Math.round(wanted), cheat: false, from };
}
// Last 7 days ending on `end`
export function weekSummary(end = today()) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(end, i - 6)).map(d => {
    const b = dayBudget(d);
    return { d, eaten: dayTotals(d).kcal, logged: dayItems(d).length > 0, budget: b?.kcal || 0, cheat: isCheat(d), burned: burnedOn(d) };
  });
  const logged = days.filter(x => x.logged);
  return {
    days,
    eaten: logged.reduce((a, x) => a + x.eaten, 0),
    budget: logged.reduce((a, x) => a + x.budget, 0),
    fullBudget: days.reduce((a, x) => a + x.budget, 0),
    burned: days.reduce((a, x) => a + x.burned, 0),
    nLogged: logged.length,
  };
}
export function lastCheat(before = addDays(today(), 1)) {
  return Object.keys(state.cheat).filter(d => state.cheat[d] && d < before).sort().pop() || null;
}

// ---------- weight estimate (for days you can't weigh, e.g. travelling) ----------
// Starts from the last weigh-in and adds up each day's balance:
// calories burned (daily burn + logged exercise) − calories eaten. 7,700 kcal ≈ 1 kg.
// Days with no food logged are assumed to have hit that day's budget.
export function weightEstimate() {
  const w = latestWeight();
  if (!w || !state.profile) return null;
  const days = daysBetween(w.date, today());
  if (days < 1) return null;
  let kg = w.kg, balance = 0, loggedDays = 0;
  for (let i = 0; i < days; i++) {
    const d = addDays(w.date, i);
    const en = energy(state.profile, kg);
    if (!en) return null;
    const eaten = dayItems(d).length ? (loggedDays++, dayTotals(d).kcal) : (dayBudget(d)?.kcal ?? en.target);
    const dayBal = en.tdee + burnedOn(d) - eaten;
    balance += dayBal;
    kg -= dayBal / 7700;
  }
  return { kg, from: w, days, balance, loggedDays };
}
