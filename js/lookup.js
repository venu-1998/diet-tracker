// Find nutrition for a food that isn't in the app's list.
// Sources:
//  • Indian Nutrient Databank (INDB, 2024): ~880 Indian dishes, bundled with the app (data/indb.json)
//  • Open Food Facts: packaged foods (Haldiram's, Amul, Britannia…), searched live
//  • USDA FoodData Central: generic foods, searched live (free demo key: ~10 searches an hour)
// Every result is turned into values per 100 g (or 100 ml) plus a suggested serving.

let indb = null;
async function loadIndb() {
  if (!indb) indb = fetch('data/indb.json?v=6').then(r => r.json());
  return indb;
}

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
// "HALDIRAM BHUJIA" → "Haldiram Bhujia"
const niceCase = s => s === s.toUpperCase() ? s.toLowerCase().replace(/\b\w/g, c => c.toUpperCase()) : s;
// "Curd rice (Dahi bhaat/Dahi chawal/…)" → "Curd rice"
export const shortName = s => clean(s).replace(/\s*\(.*$/, '').replace(/\/.*$/, '').trim() || clean(s);
const words = q => q.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 1);

export async function searchIndb(q) {
  const db = await loadIndb();
  const ws = words(q);
  if (!ws.length) return [];
  const ql = q.toLowerCase().trim();
  const scored = db.foods
    .map(([name, kcal, protein, carbs, fat, fiber, unit, servingG, micro]) => {
      const n = name.toLowerCase();
      const hits = ws.filter(w => n.includes(w)).length;
      if (!hits) return null;
      const score = hits * 30 + (n.includes(ws[0]) ? 8 : 0) + (shortName(name).toLowerCase() === ql ? 50 : 0) + (n.startsWith(ql) ? 20 : 0) + (n.includes(ql) ? 10 : 0) - n.length / 40;
      return {
        name: shortName(name), full: name, source: 'Indian Nutrient Databank', src: 'indb', score,
        per100: { kcal, protein, carbs, fat, fiber, ...micro },
        serving: unit && servingG ? { one: unit, g: servingG } : null, hits,
      };
    })
    .filter(Boolean);
  // every word matched; if nothing does, the closest matches (e.g. "rajma chawal" → rajma dishes)
  const full = scored.filter(x => x.hits === ws.length);
  return (full.length ? full : scored).sort((a, b) => b.score - a.score).slice(0, 10);
}

export async function searchOff(q) {
  const url = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=20&fields=product_name,brands,nutriments,serving_quantity,serving_size,countries_tags,code`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Open Food Facts ' + res.status);
  const data = await res.json();
  return (data.hits || [])
    .filter(h => h.product_name && h.nutriments?.['energy-kcal_100g'] > 0)
    .map(h => {
      const nm = h.nutriments;
      const brand = clean([].concat(h.brands || [])[0] || '').replace(/^xx:/, '');
      const india = (h.countries_tags || []).includes('en:india');
      const sq = +h.serving_quantity;
      return {
        name: niceCase(clean(h.product_name)), brand, source: 'Open Food Facts' + (india ? ' · India' : ''), src: 'off', score: india ? 1 : 0,
        url: h.code ? `https://world.openfoodfacts.org/product/${h.code}` : '',
        per100: {
          kcal: nm['energy-kcal_100g'], protein: nm.proteins_100g || 0, carbs: nm.carbohydrates_100g || 0,
          fat: nm.fat_100g || 0, fiber: nm.fiber_100g || 0,
          ...(nm['vitamin-c_100g'] ? { vitC: nm['vitamin-c_100g'] * 1000 } : {}),
          ...(nm.calcium_100g ? { calcium: nm.calcium_100g * 1000 } : {}),
          ...(nm.iron_100g ? { iron: nm.iron_100g * 1000 } : {}),
          ...(nm.potassium_100g ? { potassium: nm.potassium_100g * 1000 } : {}),
        },
        serving: sq > 0 && sq < 1000 ? { one: 'serving', g: Math.round(sq) } : null,
      };
    })
    .sort((a, b) => b.score - a.score).slice(0, 8);
}

// USDA nutrient numbers → this app's keys
const USDA = {
  1008: 'kcal', 2047: 'kcal', 2048: 'kcal', 1003: 'protein', 1005: 'carbs', 1004: 'fat', 1079: 'fiber',
  1162: 'vitC', 1106: 'vitA', 1114: 'vitD', 1177: 'folate', 1185: 'vitK', 1109: 'vitE', 1178: 'b12',
  1087: 'calcium', 1089: 'iron', 1090: 'magnesium', 1092: 'potassium', 1095: 'zinc',
};
export async function searchUsda(q, key) {
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(key || 'DEMO_KEY')}&query=${encodeURIComponent(q)}&pageSize=25`;
  const res = await fetch(url);
  if (res.status === 429) throw new Error('USDA: too many searches this hour. Add your own free key in Profile.');
  if (!res.ok) throw new Error('USDA ' + res.status);
  const data = await res.json();
  const rank = { Foundation: 3, 'SR Legacy': 3, 'Survey (FNDDS)': 2, Branded: 0 };
  return (data.foods || [])
    .map(f => {
      const per100 = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
      for (const n of f.foodNutrients || []) {
        const k = USDA[n.nutrientId];
        if (!k || n.value == null) continue;
        if (k === 'kcal' && n.unitName && n.unitName.toUpperCase() !== 'KCAL') continue;
        if (k === 'kcal' && per100.kcal) continue;
        per100[k] = n.value;
      }
      const name = clean(f.description).toLowerCase().replace(/^./, c => c.toUpperCase());
      return { name, brand: f.brandName || f.brandOwner || '', source: 'USDA FoodData Central', src: 'usda', score: rank[f.dataType] ?? 1,
        url: `https://fdc.nal.usda.gov/food-details/${f.fdcId}/nutrients`, per100, serving: null };
    })
    .filter(x => x.per100.kcal > 0)
    .sort((a, b) => b.score - a.score).slice(0, 8);
}

// ---------- sorting a new food into the right section ----------
const has = (n, list) => list.some(w => new RegExp(`\\b${w}`, 'i').test(n));
const K = {
  drink: ['tea', 'chai', 'coffee', 'lassi', 'juice', 'milk', 'shake', 'soda', 'water', 'chaas', 'buttermilk', 'smoothie', 'sharbat', 'sherbet', 'drink', 'cola', 'beverage', 'soup', 'rasam'],
  breakfast: ['idli', 'dosa', 'upma', 'poha', 'uttapam', 'uthappam', 'pongal', 'vada', 'cheela', 'chilla', 'toast', 'sandwich', 'omelette', 'pancake', 'paratha', 'parantha', 'appam', 'puttu', 'pesarattu', 'oats', 'cornflakes', 'muesli', 'dhokla', 'poori', 'puri'],
  rice: ['rice', 'biryani', 'biriyani', 'pulao', 'pulav', 'roti', 'chapati', 'phulka', 'naan', 'kulcha', 'khichdi', 'noodle', 'pasta', 'bhaat', 'chawal', 'paratha', 'parantha', 'bread', 'bhatura', 'thepla'],
  curry: ['dal', 'daal', 'curry', 'sabzi', 'sabji', 'masala', 'sambar', 'rasam', 'kadhi', 'korma', 'gravy', 'chole', 'chana', 'rajma', 'makhani', 'kofta', 'bhaji', 'poriyal', 'kootu', 'aviyal', 'thoran', 'palak', 'aloo', 'bhindi', 'baingan', 'gobi'],
  protein: ['egg', 'paneer', 'chicken', 'fish', 'mutton', 'tofu', 'soya', 'whey', 'meat', 'prawn', 'shrimp', 'keema', 'tikka', 'kebab', 'kabab', 'tandoori'],
  fruit: ['apple', 'banana', 'mango', 'orange', 'papaya', 'guava', 'grape', 'melon', 'chikoo', 'sapota', 'pineapple', 'pear', 'fruit', 'berry', 'berries', 'pomegranate', 'kiwi', 'dates', 'fig'],
  snack: ['chips', 'biscuit', 'namkeen', 'bhujia', 'mixture', 'cookie', 'cake', 'ladoo', 'laddu', 'barfi', 'burfi', 'halwa', 'sweet', 'chocolate', 'popcorn', 'samosa', 'pakora', 'pakoda', 'bhel', 'chaat', 'puff', 'kachori', 'murukku', 'chakli', 'gulab', 'jalebi', 'rasgulla', 'kheer', 'payasam', 'ice cream', 'nut', 'almond', 'cashew', 'peanut', 'makhana', 'seed'],
  addon: ['chutney', 'pickle', 'achar', 'sauce', 'ketchup', 'jam', 'butter', 'ghee', 'oil', 'sugar', 'honey', 'dressing', 'mayonnaise', 'mayo', 'dip', 'spread', 'raita'],
};
// Returns { qa (Quick-add section), cat (role in the planner), diet, liquid, meals }
export function classify(name, per100, { liquid } = {}) {
  const n = name.toLowerCase();
  const p = per100, kcal = Math.max(p.kcal, 1);
  const protShare = p.protein * 4 / kcal;
  const isLiquid = liquid ?? (has(n, K.drink) && !has(n, ['powder', 'mix']));
  let qa, cat;
  if (isLiquid) { qa = 'drink'; cat = 'drink'; }
  else if (has(n, K.addon)) { qa = 'addon'; cat = p.fat > 60 ? 'fat' : 'extra'; }
  else if (has(n, K.snack)) { qa = 'fruit'; cat = has(n, ['nut', 'almond', 'cashew', 'peanut', 'seed', 'makhana']) ? 'seed' : 'snack'; }
  else if (has(n, K.fruit)) { qa = 'fruit'; cat = 'fruit'; }
  else if (has(n, K.breakfast)) { qa = 'breakfast'; cat = protShare > 0.3 ? 'protein' : 'carb'; }
  else if (has(n, K.rice)) { qa = 'rice'; cat = 'carb'; }
  else if (has(n, K.protein) && !has(n, ['curry', 'masala', 'gravy'])) { qa = 'protein'; cat = 'protein'; }
  else if (has(n, K.curry) || has(n, K.protein)) { qa = 'curry'; cat = protShare > 0.3 ? 'protein' : 'curry'; }
  // nothing in the name: decide from the numbers
  else if (protShare > 0.3) { qa = 'protein'; cat = 'protein'; }
  else if (p.carbs * 4 / kcal > 0.6 && p.kcal > 120) { qa = 'rice'; cat = 'carb'; }
  else if (p.kcal < 120) { qa = 'curry'; cat = 'veg'; }
  else { qa = 'fruit'; cat = 'snack'; }
  const diet = has(n, ['chicken', 'mutton', 'fish', 'prawn', 'shrimp', 'meat', 'keema', 'beef', 'pork', 'lamb', 'crab', 'bacon', 'ham'])
    ? 'nonveg' : has(n, ['egg', 'omelette']) ? 'egg' : 'veg';
  const meals = qa === 'breakfast' ? ['b'] : ['drink', 'fruit'].includes(qa) ? ['s'] : qa === 'addon' ? ['l', 'd'] : ['l', 'd'];
  return { qa, cat, diet, liquid: isLiquid, meals };
}
// Sensible default serving when the source doesn't give one
export function defaultServing(qa, liquid) {
  if (liquid) return { one: 'glass', g: 250 };
  return { breakfast: { one: 'plate', g: 150 }, rice: { one: 'plate', g: 200 }, curry: { one: 'cup', g: 150 }, protein: { one: 'portion', g: 100 },
    fruit: { one: 'serving', g: 50 }, addon: { one: 'spoon', g: 15 } }[qa] || { one: 'serving', g: 100 };
}
