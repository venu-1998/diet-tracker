// Builds a day's food plan from the foods you have, aiming for a calorie
// target, a protein target, and then filling vitamin/mineral gaps where it can.
import { nutrientsFor, sumItems, analyse } from './nutrition.js?v=6';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const shuffle = (arr, r) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

const dietOk = (f, diet) => diet === 'nonveg' || (diet === 'egg' ? f.diet !== 'nonveg' : f.diet === 'veg');

// One food per group (e.g. boiled OR omelette, not both), random within the group.
function onePerGroup(list, r) {
  const seen = new Set();
  const out = [];
  for (const f of shuffle(list, r)) {
    const g = f.group || f.id;
    if (seen.has(g)) continue;
    seen.add(g);
    out.push(f);
  }
  return out;
}

export function makePlan({ foods, pantryIds, mode, kcalTarget, proteinTarget, diet, nutrientTargets, seed = 1 }) {
  const r = rng(seed);
  const byId = Object.fromEntries(foods.map(f => [f.id, f]));
  const pantry = new Set(pantryIds);
  const avail = foods.filter(f => pantry.has(f.id) && !f.noPlan && f.plan && dietOk(f, diet));
  const cat = c => avail.filter(f => f.cat === c);
  const three = mode === 'three';

  const chosen = [];
  const add = (f, qty) => { if (f && !chosen.find(x => x.foodId === f.id)) chosen.push({ foodId: f.id, qty: qty ?? f.plan.def }); };

  // Protein: one of each kind you have (eggs, paneer, curd, meat). Whey is handled with drinks.
  onePerGroup(cat('protein').filter(f => f.id !== 'whey' && f.group !== 'eggwhite'), r).forEach(f => add(f));

  // Carbs
  const carbs = shuffle(cat('carb'), r);
  const breakfastCarb = carbs.find(f => f.meals?.includes('b'));
  const mainCarbs = carbs.filter(f => !f.meals?.includes('b') || f.meals.length > 1);
  if (three) {
    if (breakfastCarb) add(breakfastCarb);
    if (mainCarbs[0]) add(mainCarbs[0]);
    if (mainCarbs[1]) add(mainCarbs[1], mainCarbs[1].plan.min);
  } else if (carbs[0]) add(carbs[0]);

  // Curry: sambar goes with idli/dosa if you have it
  const curries = shuffle(cat('curry'), r);
  const hasSouth = chosen.some(c => ['idli', 'dosa'].includes(c.foodId));
  const sambar = curries.find(f => f.id === 'sambar');
  if (hasSouth && sambar) add(sambar);
  const other = curries.find(f => f.id !== 'sambar') || curries[0];
  if (three || !chosen.some(c => byId[c.foodId].cat === 'curry')) add(other);

  // Vegetables: up to three different ones
  onePerGroup(cat('veg'), r).slice(0, 3).forEach(f => add(f));

  // One fruit and one nut/seed if you have them
  const fruit = shuffle(cat('fruit'), r)[0];
  if (fruit) add(fruit);
  const seedFood = shuffle(cat('seed'), r)[0];
  if (seedFood) add(seedFood);

  // Drinks
  const drinks = cat('drink');
  const coffee = shuffle(drinks.filter(f => f.group === 'coffee'), r)[0];
  if (coffee) add(coffee, three ? 2 : 2);
  const bm = drinks.find(f => f.id === 'buttermilk');
  if (bm) add(bm, three ? 1 : 3);
  if (!three) {
    ['coconut_water', 'lemon_water'].forEach(id => drinks.find(f => f.id === id) && add(byId[id], 1));
  } else {
    const lw = drinks.find(f => f.id === 'lemon_water');
    if (lw) add(lw, 1);
  }
  const whey = avail.find(f => f.id === 'whey');
  if (whey) add(whey, 1);

  const total = () => sumItems(chosen, id => byId[id]);
  const delta = (item, step) => nutrientsFor(byId[item.foodId], step);
  const canUp = it => { const p = byId[it.foodId].plan; return it.qty + p.step <= p.max + 1e-9; };
  const canDown = it => { const p = byId[it.foodId].plan; return it.qty - p.step >= p.min - 1e-9; };

  const slackHi = 75;

  // Lean protein you have (egg whites, whey) joins only when needed
  const lean = avail.filter(f => f.group === 'eggwhite' || f.id === 'whey');
  // Free up calories by cutting the least protein-dense other food by one step
  // (only if it gives less protein per calorie than `ratio`, the protein food we want more of)
  const makeRoom = ratio => {
    const x = chosen
      .map(it => { const f = byId[it.foodId]; const d = nutrientsFor(f, f.plan.step); return { it, f, d, r: d.protein / Math.max(d.kcal, 1) }; })
      .filter(x => x.f.cat !== 'protein' && x.d.kcal > 15 && x.r < ratio * 0.6)
      .filter(x => x.it.qty - x.f.plan.step >= Math.max(x.f.plan.min, x.f.plan.step) - 1e-9 || ['drink', 'fruit', 'seed', 'veg'].includes(x.f.cat))
      .sort((a, b) => a.r - b.r)[0];
    if (!x) return false;
    if (x.it.qty - x.f.plan.step >= Math.max(x.f.plan.min, x.f.plan.step) - 1e-9) x.it.qty -= x.f.plan.step;
    else chosen.splice(chosen.indexOf(x.it), 1);
    return true;
  };

  // 1. Reach protein, best protein-per-calorie first; trim low-protein foods to make room
  for (let guard = 0; guard < 80; guard++) {
    const t = total();
    if (t.protein >= proteinTarget) break;
    lean.forEach(f => { if (t.protein < proteinTarget - 10) add(f, f.plan.min || f.plan.step); });
    const all = chosen
      .filter(it => ['protein', 'curry'].includes(byId[it.foodId].cat) && canUp(it))
      .map(it => { const d = delta(it, byId[it.foodId].plan.step); return { it, d, ratio: d.protein / Math.max(d.kcal, 1) }; })
      .sort((a, b) => b.ratio - a.ratio);
    const fits = all.filter(x => t.kcal + x.d.kcal <= kcalTarget + slackHi);
    if (fits.length) { fits[0].it.qty += byId[fits[0].it.foodId].plan.step; continue; }
    if (!all.length || !makeRoom(all[0].ratio)) break;
  }

  // 2. Fill remaining calories: carbs, curry, veg, then protein (round robin)
  const fillOrder = ['carb', 'curry', 'veg', 'protein'];
  for (let guard = 0, i = 0; guard < 60; guard++, i++) {
    const t = total();
    if (t.kcal >= kcalTarget - slackHi) break;
    let done = false;
    for (let k = 0; k < fillOrder.length && !done; k++) {
      const c = fillOrder[(i + k) % fillOrder.length];
      const it = chosen
        .filter(x => byId[x.foodId].cat === c && canUp(x))
        .sort((a, b) => a.qty / byId[a.foodId].plan.max - b.qty / byId[b.foodId].plan.max)[0];
      if (!it) continue;
      const d = delta(it, byId[it.foodId].plan.step);
      if (t.kcal + d.kcal > kcalTarget + slackHi) continue;
      it.qty += byId[it.foodId].plan.step;
      done = true;
    }
    if (!done) break;
  }

  // 3. Trim if over: seeds, fruit, carbs, curry, extra drinks, then the least efficient protein
  const trim = (cats) => {
    for (let guard = 0; guard < 60; guard++) {
      const t = total();
      if (t.kcal <= kcalTarget + 100) return;
      let changed = false;
      for (const c of cats) {
        const it = chosen.filter(x => byId[x.foodId].cat === c)
          .sort((a, b) => b.qty / byId[b.foodId].plan.max - a.qty / byId[a.foodId].plan.max)[0];
        if (!it) continue;
        if (canDown(it)) { it.qty -= byId[it.foodId].plan.step; changed = true; break; }
        if (['seed', 'fruit', 'drink'].includes(c)) { chosen.splice(chosen.indexOf(it), 1); changed = true; break; }
      }
      if (!changed) return;
    }
  };
  trim(['seed', 'fruit', 'carb', 'curry', 'drink', 'protein']);

  // 4. Plug the worst vitamin/mineral gaps using foods you already have
  if (nutrientTargets) {
    for (let round = 0; round < 3; round++) {
      const { gaps } = analyse(total(), nutrientTargets, foods, pantryIds);
      const fix = gaps.find(g => g.pct < 70 && g.key !== 'protein' && g.key !== 'vitD'
        && g.fromPantry.some(x => !x.f.noPlan && dietOk(x.f, diet)));
      if (!fix) break;
      const best = fix.fromPantry.find(x => !x.f.noPlan && dietOk(x.f, diet)).f;
      const existing = chosen.find(c => c.foodId === best.id);
      const t = total();
      if (existing) {
        if (!canUp(existing)) break;
        const d = delta(existing, best.plan.step);
        if (t.kcal + d.kcal > kcalTarget + 150) break;
        existing.qty += best.plan.step;
      } else {
        const d = nutrientsFor(best, best.plan.def);
        if (t.kcal + d.kcal > kcalTarget + 150) {
          // make room by trimming carbs first
          trim(['carb']);
          if (total().kcal + d.kcal > kcalTarget + 150) break;
        }
        add(best);
      }
    }
    trim(['carb', 'seed', 'curry']);
  }

  const items = chosen.filter(c => c.qty > 0).map(c => ({ ...c, qty: Math.round(c.qty * 100) / 100 }));
  const slots = three ? slotThree(items, byId) : slotOmad(items, byId);
  return { mode, items, slots, totals: sumItems(items, id => byId[id]) };
}

function split(qty, step, n) {
  const units = Math.round(qty / step);
  const base = Math.floor(units / n), rem = units % n;
  return Array.from({ length: n }, (_, i) => (base + (i < rem ? 1 : 0)) * step);
}

// Eating order inside the one meal: protein and veg first, carbs last.
const MEAL_ORDER = { protein: 0, veg: 1, curry: 2, carb: 3, fruit: 4, seed: 5, drink: 6 };

function slotOmad(items, byId) {
  const s = {
    morning: { name: 'Morning', note: 'Fasting window: zero or low-calorie drinks only', items: [] },
    midday: { name: 'Midday', note: 'Still fasting', items: [] },
    afternoon: { name: 'Afternoon', note: 'Still fasting', items: [] },
    meal: { name: 'The meal', note: 'One sitting, eat in this order: protein → vegetables → curry → rice/idli', items: [] },
  };
  for (const it of items) {
    const f = byId[it.foodId];
    if (f.cat !== 'drink' && f.id !== 'whey') { s.meal.items.push(it); continue; }
    if (f.group === 'coffee') {
      const [a, b] = split(it.qty, 1, 2);
      if (a) s.morning.items.push({ ...it, qty: a });
      if (b) s.afternoon.items.push({ ...it, qty: b });
    } else if (f.id === 'buttermilk') {
      const [a, b, c] = split(it.qty, 1, 3);
      if (a) s.midday.items.push({ ...it, qty: a });
      if (b) s.afternoon.items.push({ ...it, qty: b });
      if (c) s.meal.items.push({ ...it, qty: c });
    } else if (f.id === 'lemon_water') s.morning.items.push(it);
    else if (f.id === 'whey' || f.id === 'milk') s.midday.items.push(it);
    else s.afternoon.items.push(it);
  }
  s.meal.items.sort((a, b) => MEAL_ORDER[byId[a.foodId].cat] - MEAL_ORDER[byId[b.foodId].cat]);
  return Object.values(s).filter(x => x.items.length);
}

function slotThree(items, byId) {
  const s = {
    b: { name: 'Breakfast', note: '', items: [] },
    l: { name: 'Lunch', note: '', items: [] },
    s: { name: 'Snack', note: 'Evening', items: [] },
    d: { name: 'Dinner', note: 'Keep it lighter than lunch', items: [] },
  };
  const has = id => items.some(i => i.foodId === id);
  const breakfastCarb = has('idli') || has('dosa');
  const carbs = items.filter(i => byId[i.foodId].cat === 'carb' && !['idli', 'dosa'].includes(i.foodId));
  for (const it of items) {
    const f = byId[it.foodId];
    let prefs = (f.meals || ['l']).slice();
    if (f.id === 'sambar') prefs = breakfastCarb ? ['b'] : ['l'];
    if (f.cat === 'carb' && carbs.length === 2) prefs = [carbs[0] === it ? 'l' : 'd'];
    if (f.cat === 'curry' && f.id !== 'sambar' && breakfastCarb && has('sambar')) prefs = ['l', 'd'];
    const step = f.plan?.step || 1;
    if (prefs.length > 1 && it.qty / step >= 2) {
      split(it.qty, step, prefs.length).forEach((q, i) => q && s[prefs[i]].items.push({ ...it, qty: q }));
    } else s[prefs[0]].items.push(it);
  }
  for (const k of Object.keys(s)) s[k].items.sort((a, b) => MEAL_ORDER[byId[a.foodId].cat] - MEAL_ORDER[byId[b.foodId].cat]);
  return Object.values(s).filter(x => x.items.length);
}
