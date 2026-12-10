// Energy targets, daily nutrient targets and gap analysis.

export const NUTRIENTS = [
  // key, label, unit, group, why it matters, extra tip
  { key: 'protein', label: 'Protein', unit: 'g', kind: 'macro',
    why: 'Keeps your muscle while you lose fat, and keeps you full.',
    tip: 'Eat the protein part of the meal first. Eggs, paneer, curd and dal are your main sources.' },
  { key: 'fiber', label: 'Fibre', unit: 'g', kind: 'macro',
    why: 'Prevents constipation (common when eating once a day) and keeps you full.',
    tip: 'Add a bowl of vegetables or salad to the meal and drink 3–4 litres of water.' },
  { key: 'vitC', label: 'Vitamin C', unit: 'mg', kind: 'vitamin',
    why: 'Immunity, healing, and it helps you absorb iron from dal and eggs.',
    tip: 'Squeeze a lemon over the meal. One guava or two amla cover the whole day.' },
  { key: 'vitD', label: 'Vitamin D', unit: 'mcg', kind: 'vitamin',
    why: 'Bones, mood and blood sugar control. Most Indians are low; excess weight makes it worse.',
    tip: 'Food alone rarely covers it. Get 15–20 min of sun on arms and face (10 am–1 pm) and get a blood test; a doctor can prescribe a supplement if it is low.' },
  { key: 'vitA', label: 'Vitamin A', unit: 'mcg', kind: 'vitamin',
    why: 'Eyesight, skin and immunity.',
    tip: 'Carrot, spinach and papaya are the easiest sources.' },
  { key: 'b12', label: 'Vitamin B12', unit: 'mcg', kind: 'vitamin',
    why: 'Nerves and energy. Only found in animal foods (eggs, dairy, meat).',
    tip: 'Eggs, curd, paneer and buttermilk cover it. If you go fully vegetarian, test it once a year.' },
  { key: 'folate', label: 'Folate (B9)', unit: 'mcg', kind: 'vitamin',
    why: 'Making new cells and red blood cells.',
    tip: 'Dal, chana, rajma and spinach are rich in it.' },
  { key: 'vitK', label: 'Vitamin K', unit: 'mcg', kind: 'vitamin',
    why: 'Blood clotting and bone health.',
    tip: 'One bowl of palak covers it several times over. Cucumber and beans help too.' },
  { key: 'vitE', label: 'Vitamin E', unit: 'mg', kind: 'vitamin',
    why: 'Protects cells from damage.',
    tip: 'Five almonds a day, or a tablespoon of pumpkin seeds.' },
  { key: 'calcium', label: 'Calcium', unit: 'mg', kind: 'mineral',
    why: 'Bones and muscle function.',
    tip: 'Paneer, curd and buttermilk are excellent sources.' },
  { key: 'iron', label: 'Iron', unit: 'mg', kind: 'mineral',
    why: 'Carries oxygen; low iron makes you tired.',
    tip: 'Eat dal, chana or spinach with lemon (vitamin C) and keep coffee or tea at least 1 hour away from the meal.' },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg', kind: 'mineral',
    why: 'Sleep, muscle cramps and blood sugar control.',
    tip: 'A tablespoon of pumpkin seeds, a bowl of spinach, or a handful of peanuts.' },
  { key: 'potassium', label: 'Potassium', unit: 'mg', kind: 'mineral',
    why: 'Blood pressure and muscle function; important when fasting.',
    tip: 'Coconut water, mushrooms, spinach, banana and dal.' },
  { key: 'zinc', label: 'Zinc', unit: 'mg', kind: 'mineral',
    why: 'Immunity and wound healing.',
    tip: 'Pumpkin seeds, paneer, eggs and chana.' },
  { key: 'omega3', label: 'Omega-3', unit: 'g', kind: 'fat',
    why: 'Heart health and lower inflammation.',
    tip: 'A tablespoon of flaxseed or two walnuts a day. Fish 2× a week if you eat it.' },
];

export const NUTRIENT_BY_KEY = Object.fromEntries(NUTRIENTS.map(x => [x.key, x]));

export const ACTIVITY = [
  ['1.2', 'Sedentary (desk job, little walking)'],
  ['1.375', 'Lightly active (walking most days)'],
  ['1.55', 'Moderately active (exercise 3–5 days/week)'],
  ['1.725', 'Very active (hard exercise 6–7 days/week)'],
];

export const GOALS = [
  ['1000', 'Lose fast (~1 kg/week)'],
  ['750', 'Lose steady (~0.7 kg/week)'],
  ['500', 'Lose slow (~0.5 kg/week)'],
  ['0', 'Maintain weight'],
];

export function ageOf(profile) {
  if (!profile?.birthYear) return null;
  return new Date().getFullYear() - profile.birthYear;
}

export function bmi(heightCm, kg) {
  if (!heightCm || !kg) return null;
  const m = heightCm / 100;
  return kg / (m * m);
}

export function bmiLabel(b) {
  if (b == null) return '';
  if (b < 18.5) return 'Underweight';
  if (b < 25) return 'Healthy range';
  if (b < 30) return 'Overweight';
  if (b < 35) return 'Obesity class I';
  if (b < 40) return 'Obesity class II';
  return 'Obesity class III';
}

// Mifflin–St Jeor.
// floor: the lowest any day's target may go (1500 men / 1200 women without a doctor).
// softFloor: 75 % of BMR, the usual "don't go below" line for the goal-based target.
// A daily limit (profile.kcalCap) the person sets can go under softFloor, never under floor.
export function energy(profile, kg) {
  const age = ageOf(profile);
  if (!profile || !kg || !age || !profile.heightCm) return null;
  const male = profile.gender === 'male';
  const bmr = 10 * kg + 6.25 * profile.heightCm - 5 * age + (male ? 5 : -161);
  const tdee = bmr * Number(profile.activity || 1.2);
  const deficit = Number(profile.deficit ?? 750);
  const floor = male ? 1500 : 1200;
  const softFloor = Math.max(floor, Math.round(bmr * 0.75 / 50) * 50);
  let target = Math.round((tdee - deficit) / 50) * 50;
  const floored = target < softFloor;
  if (floored) target = softFloor;
  const cap = Number(profile.kcalCap) || 0;
  const capped = cap > 0 && target > cap;
  if (capped) target = Math.max(cap, floor);
  // Protein: based on the weight you would have at BMI 25 (a sensible reference for larger bodies).
  const refKg = Math.min(kg, 25 * (profile.heightCm / 100) ** 2);
  const proteinMin = Math.round(1.2 * refKg);
  const proteinIdeal = Math.round(1.7 * refKg);
  return { bmr: Math.round(bmr), tdee: Math.round(tdee), target, floor, softFloor, floored: floored && !capped, capped, proteinMin, proteinIdeal };
}

// Daily targets (US NIH Dietary Reference Intakes, adults).
export function targets(profile, kcalTarget, en) {
  const male = profile?.gender !== 'female';
  const age = ageOf(profile) || 30;
  const veg = profile?.diet !== 'nonveg';
  const t = {
    protein: en?.proteinIdeal ?? (male ? 120 : 90),
    fiber: Math.max(25, Math.round((kcalTarget || 2000) / 1000 * 14)),
    vitC: male ? 90 : 75,
    vitD: 15,
    vitA: male ? 900 : 700,
    b12: 2.4,
    folate: 400,
    vitK: male ? 120 : 90,
    vitE: 15,
    calcium: age > 50 && !male ? 1200 : (age > 70 ? 1200 : 1000),
    // NIH advises 1.8× iron when most iron comes from plant foods and eggs.
    iron: Math.round((male || age > 50 ? 8 : 18) * (veg ? 1.8 : 1)),
    magnesium: male ? (age > 30 ? 420 : 400) : (age > 30 ? 320 : 310),
    potassium: male ? 3400 : 2600,
    zinc: male ? 11 : 8,
    omega3: male ? 1.6 : 1.1,
  };
  return t;
}

export function nutrientsFor(food, qty) {
  const grams = food.unitG * qty;
  const out = {};
  for (const [k, v] of Object.entries(food.per100)) out[k] = v * grams / 100;
  return out;
}

export function sumItems(items, foodById) {
  const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  for (const it of items) {
    const f = foodById(it.foodId);
    if (!f) continue;
    const nn = nutrientsFor(f, it.qty);
    for (const [k, v] of Object.entries(nn)) tot[k] = (tot[k] || 0) + v;
  }
  return tot;
}

export function status(pct) {
  if (pct >= 90) return { key: 'good', label: 'OK', icon: '✓' };
  if (pct >= 50) return { key: 'warn', label: 'Low', icon: '!' };
  return { key: 'crit', label: 'Lacking', icon: '✕' };
}

// Returns rows sorted worst-first, plus suggestions for anything below 90 %.
export function analyse(totals, tgt, foods, pantryIds) {
  const pantry = new Set(pantryIds);
  const rows = NUTRIENTS.map(nu => {
    const amount = totals[nu.key] || 0;
    const target = tgt[nu.key];
    const pct = target ? (amount / target) * 100 : 100;
    return { ...nu, amount, target, pct, st: status(pct) };
  });
  const gaps = rows.filter(r => r.pct < 90).sort((a, b) => a.pct - b.pct);
  for (const g of gaps) {
    const ranked = foods
      .filter(f => !f.noPlan || f.cat === 'fruit')
      .map(f => ({ f, per: nutrientsFor(f, 1)[g.key] || 0, kcal: nutrientsFor(f, 1).kcal || 1 }))
      .filter(x => x.per >= g.target * 0.04) // skip foods that barely contribute
      // value per serving, lightly penalised by calories so oil and nuts don't dominate
      // cheaper everyday foods rank higher (cost 1 = ₹, 2 = ₹₹, 3 = ₹₹₹)
      .map(x => ({ ...x, score: (x.per / g.target) / Math.sqrt(Math.max(x.kcal, 20) / 100) / (1 + 0.4 * ((x.f.cost || 1) - 1)) }))
      .sort((a, b) => b.score - a.score);
    g.fromPantry = ranked.filter(x => pantry.has(x.f.id)).slice(0, 3);
    g.toAdd = ranked.filter(x => !pantry.has(x.f.id)).slice(0, 3);
  }
  return { rows, gaps };
}
