import { DISHES, BY_ID, ALLERGENS, MEATS, ROOTS, ING_BY_ID, label } from './dishes.js';

export const MEALS = ['breakfast', 'lunch', 'dinner'];
const DAY = 86400000;
export const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const dow = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
export const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
const DAYNAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const dishOf = (c, id) => BY_ID[id] || (c.customDishes || []).find((d) => d.id === id) || null;
export const allDishes = (c) => [...DISHES, ...(c.customDishes || []).filter((d) => !d.forgot)];
const hash = (s) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 10000) / 10000; };

// ---- Fixed food rules. The taste engine and the AI can never override these. ----
// Returns null when allowed, or a short reason.
export function blocked(c, dish, date) {
  const p = c.prefs, meats = dish.ing.filter((i) => MEATS.includes(i));
  if (meats.length) {
    const ok = p.diet === 'nonveg' || p.diet === 'mixed' ? p.meats || [] : p.diet === 'egg' ? ['egg'] : [];
    const bad = meats.find((m) => !ok.includes(m));
    if (bad) return `${label(bad)} isn't something your home eats`;
    if (date && (p.vegDays || []).includes(dow(date))) return `${DAYNAME[dow(date)]} is a veg day at home`;
  }
  // A dish the family taught is used only once every food rule of the home was asked about it, including rules added later.
  if (dish.custom) {
    if (dish.forgot) return 'You removed this dish';
    const open = [...(p.avoid || []), ...(p.jain ? ['jain'] : [])].find((a) => !(dish.asked || []).includes(a) && !dish.ing.some((i) => (ALLERGENS[a] || [a]).includes(i)));
    if (open) return open === 'jain' ? "I don't know yet if it has onion, garlic or roots" : `I don't know yet if it has ${label(open).toLowerCase()}`;
  }
  for (const a of p.avoid || []) {
    const list = ALLERGENS[a] || [a];
    if (dish.ing.some((i) => list.includes(i))) return `Has ${label(a).toLowerCase()}, which your home avoids`;
    if (['onion', 'garlic'].includes(a) && dish.onion === 'must') return `Usually needs ${a}, which your home avoids`;
  }
  if (p.jain) {
    if (dish.onion === 'must') return 'Usually needs onion or garlic';
    if (dish.ing.some((i) => ROOTS.includes(i))) return 'Has a root vegetable';
    if (dish.ing.some((i) => ['onion', 'garlic'].includes(i))) return 'Has onion or garlic';
  }
  if ((c.never || []).includes(dish.id)) return 'You asked never to suggest this';
  // "Rajma nahi" or "Friday ko pyaz nahi": kept for that one day.
  const skip = date && c.plans?.[date]?.skip;
  if (skip) for (const id of [dish.id, ...dish.ing, ...(dish.onion === 'must' ? ['onion', 'garlic'] : [])]) if (Object.hasOwn(skip, id)) return `${skip[id]} asked for no ${(BY_ID[id]?.name || label(id)).toLowerCase()} that day`;
  return null;
}
export const noOnion = (c) => !!c.prefs.jain || (c.prefs.avoid || []).some((a) => a === 'onion' || a === 'garlic');

// ---- Kitchen: only leftovers cooked today are planned for tomorrow. ----
export function usable(item, date) {
  if (item.state !== 'leftover') return daysBetween(item.day, date) <= (item.state === 'cut' ? 2 : 5);
  return !!item.cooked && daysBetween(item.cooked, date) <= 1;
}
/** Said to be finished in the last few days, and not bought since. */
export const isOut = (c, ing, date) => !!c.out && Object.hasOwn(c.out, ing) && daysBetween(c.out[ing], date) <= 4;
export function kitchenFor(c, date) { return (c.kitchen || []).filter((k) => usable(k, date)); }

// ---- Taste: learned separately for each meal. Old signals fade. ----
export function learn(c, meal, dishId, amount, date) {
  const t = ((c.taste ??= {})[meal] ??= {}), cur = t[dishId] || { s: 0, d: date };
  t[dishId] = { s: Math.max(-6, Math.min(8, faded(cur, date) + amount)), d: date };
}
const faded = (x, date) => x.s * Math.exp(-Math.max(0, daysBetween(x.d, date)) / 45);
export const taste = (c, meal, id, date) => { const x = c.taste?.[meal]?.[id]; return x ? faded(x, date) : 0; };

// Nearest other day each dish is planned on, worked out once per list of candidates.
function eatenMap(c, date) {
  const map = new Map();
  for (const [d, p] of Object.entries(c.plans || {})) {
    const n = Math.abs(daysBetween(d, date)); if (n === 0 || n > 7) continue;
    for (const m of MEALS) if (['accepted', 'suggested'].includes(p.meals?.[m]?.status)) for (const i of p.meals[m].items) if (n < (map.get(i.dishId) ?? 99)) map.set(i.dishId, n);
  }
  return map;
}
// Vegetables that are hard to find, or not at their best, at this time of year. Less strict where winters are mild.
const SUMMER = { okra: 5, tinda: 6, bittergourd: 4, ridgegourd: 4, bottlegourd: 3 }, WINTER = { peas: 3, carrot: 2, radish: 5, methi: 4, 'mustard-greens': 7, cauliflower: 2 };
function outOfSeason(c, dish, date, kitchen = []) {
  const m = +date.slice(5, 7), list = m >= 11 || m <= 2 ? SUMMER : m >= 4 && m <= 9 ? WINTER : null; if (!list) return 0;
  const north = (c.prefs.regions || []).some((r) => r === 'N' || r === 'P');
  return Math.max(0, ...dish.ing.map((i) => (list[i] && !kitchen.some((k) => k.ing === i) ? list[i] * (north ? 1 : 0.4) : 0)));
}
const EVERYDAY = ['roti', 'rice', 'curd', 'kachumber', 'pickle'];
const STAPLES = ['roti', 'rice', 'curd', 'salad', 'pickle'];
export function score(c, dish, meal, date, ctx = {}) {
  let s = 0; const why = [];
  const regions = c.prefs.regions || [];
  if (dish.custom) s += 3; else if (dish.regions.some((r) => regions.includes(r))) s += 3; else if (dish.regions.includes('*')) s += 1.5; else s -= 14; // another region's dish only when nothing else fits
  const turn = meal !== 'breakfast' && regions.length > 1 && !c.prefs.plates?.[meal]?.length && turnOf(c, meal, date), near = turn === 'N' || turn === 'P' ? ['N', 'P'] : [turn];
  if (turn && !dish.custom && !dish.regions.includes('*') && !dish.regions.some((r) => near.includes(r))) s -= 8; // no rasam with roti: a plate keeps to one kind of food
  if (dish.id.includes('kuzhambu') && regions[0] !== 'S') s -= 4; // sambar is the one most homes know
  if (EVERYDAY.includes(dish.id)) s += 5; // plain roti, rice and curd unless the family shows otherwise
  const t = taste(c, meal, dish.id, date); s += t * 1.2;
  // A dish turned down at lunch is a weaker "no" at dinner too, and turning down lauki twice says something about lauki.
  for (const m of MEALS) if (m !== meal) s += Math.min(0, taste(c, m, dish.id, date)) * 0.5;
  if (ctx.veg) { const main = fresh(dish)[0]; if (main) s += Math.max(-5, Math.min(2.5, (ctx.veg.get(main) || 0) - t * 0.4)); } if (t >= 2) why.push('a favourite');
  for (const k of ctx.kitchen || []) {
    if (ctx.used?.has(k.id)) continue;
    if (k.state === 'leftover') { if (dish.usesLeftover === k.ing) { s += meal === 'breakfast' ? 9 : 6; why.unshift(`uses leftover ${label(k.ing).toLowerCase()}`); } }
    else if (dish.ing.includes(k.ing)) {
      const main = dish.ing.filter((i) => ING_BY_ID[i]?.fresh)[0] === k.ing;
      s += (k.state === 'cut' ? 6 : 3.5) * (main ? 1 : 0.6); why.push(`uses ${k.state === 'cut' ? 'cut ' : ''}${label(k.ing).toLowerCase()}`);
    }
  }
  if (dish.usesLeftover && !(ctx.kitchen || []).some((k) => k.state === 'leftover' && k.ing === dish.usesLeftover && !ctx.used?.has(k.id))) s -= 12;
  if (STAPLES.includes(dish.slot) && !EVERYDAY.includes(dish.id) && ((ctx.eaten || eatenMap(c, date)).get(dish.id) ?? 99) <= 2) s -= 5;
  if (!STAPLES.includes(dish.slot)) { const n = (ctx.eaten || eatenMap(c, date)).get(dish.id) ?? 99; if (n <= 2) s -= 9; else if (n <= 4) s -= 6; else if (n <= 7) s -= 3; }
  s -= outOfSeason(c, dish, date, ctx.kitchen);
  const weekend = [0, 6].includes(dow(date));
  const limit = c.prefs.weekdayMins || 35;
  if (!weekend && dish.mins > limit) s -= (dish.mins - limit) / 5;
  if (weekend && dish.mins >= 35) s += 0.8;
  if (meal === 'dinner' && dish.heavy) s -= dish.slot === 'roti' ? 5 : 1;
  if (meal === 'lunch' && c.prefs.tiffin && !weekend) s += dish.tiffin ? 1.5 : dish.gravy ? -1 : 0;
  s += hash(c.id + date + meal + dish.id + (ctx.salt || '')) * 2;
  return { s, why };
}
const fresh = (d) => d.ing.filter((i) => ING_BY_ID[i]?.fresh && i !== 'tomato' && i !== 'curd');
function vegTaste(c, date) {
  const map = new Map(); for (const m of MEALS) for (const [id, x] of Object.entries(c.taste?.[m] || {})) { const d = dishOf(c, id), main = d && fresh(d)[0]; if (main) map.set(main, (map.get(main) || 0) + faded(x, date) * 0.4); } return map;
}
const MAINS = ['nonveg', 'sabzi', 'dal', 'sambar', 'one', 'nonvegone'];
export function candidates(c, meal, slot, date, ctx = {}) {
  const chosen = (ctx.items || []).map((i) => dishOf(c, i.dishId)).filter(Boolean);
  const late = date === c.activeDays?.at(-1); // for today there is no night left to soak anything
  const want = slot === 'sabzi2' ? 'sabzi' : slot; ctx = { ...ctx, eaten: eatenMap(c, date), veg: vegTaste(c, date) };
  // What the same day's other meals already have: no second rajma at dinner.
  const others = MEALS.filter((m) => m !== meal).flatMap((m) => { const x = c.plans?.[date]?.meals?.[m]; return x && !['out', 'skip'].includes(x.status) ? x.items : []; }).map((i) => dishOf(c, i.dishId)).filter((d) => d && !STAPLES.includes(d.slot)), otherIngs = others.flatMap(fresh);
  return allDishes(c).filter((d) => (d.slot === want || (ctx.wide && MAINS.includes(want) && MAINS.includes(d.slot))) && d.meals.includes(meal) && !blocked(c, d, date) && !chosen.some((x) => x.id === d.id) && !(late && /tonight|overnight/.test(d.prep || '')))
    .map((d) => {
      const r = score(c, d, meal, date, ctx);
      if (chosen.some((x) => fresh(x).some((i) => fresh(d).includes(i)))) r.s -= 7;
      if (otherIngs.some((i) => fresh(d).includes(i))) r.s -= 3;
      if (others.some((x) => x.id === d.id)) r.s -= 14;
      if (ctx.shown?.includes(d.id)) r.s -= 8;
      if (d.ing.some((i) => isOut(c, i, date))) r.s -= 14;
      if (d.slot === 'roti' && d.id !== 'roti') { const w = d.name.toLowerCase().split(' ')[0]; if (MEALS.some((m) => m !== meal && c.plans?.[date]?.meals?.[m]?.items?.some((i) => dishOf(c, i.dishId)?.name.toLowerCase().includes(w)))) r.s -= 8; } // no puri twice in a day
      if (ctx.wish && !STAPLES.includes(d.slot)) { const w = ctx.wish; r.s += w === 'quick' ? (20 - d.mins) / 2.5 : w === 'light' ? (d.heavy || /paratha|puri|bhature/i.test(d.name) ? -10 : 0) + (d.gravy ? -1 : 1) - (d.mins > 30 ? 3 : 0) : w === 'dry' ? (d.gravy ? -9 : 3) : w === 'new' && !c.taste?.[meal]?.[d.id] ? 3 : 0; }
      if ((want === 'sabzi' || want === 'nonveg') && chosen.some((x) => x.heavy && x.gravy) && d.gravy) r.s -= 6;
      if (want === 'sabzi' && chosen.some((x) => x.gravy) && !d.gravy) r.s += 1.5;
      return { dish: d, score: r.s, why: r.why };
    }).sort((a, b) => b.score - a.score);
}
// A home that chose several kinds of food gets each in turn. The one tapped first is the main one and comes most.
function turnOf(c, meal, date) {
  const r = c.prefs.regions || []; if (r.length < 2 || !date) return r[0];
  const round = r.length === 2 ? [r[0], r[0], r[1]] : r.slice(1).flatMap((x) => [r[0], x]);
  return round[(Math.round(Date.parse(date) / 864e5) * 2 + (meal === 'dinner' ? 1 : 0)) % round.length];
}
export function plateFor(c, meal, date) {
  if (meal === 'breakfast') return ['breakfast'];
  const p = c.prefs.plates?.[meal];
  if (p?.length) return p;
  const x = turnOf(c, meal, date);
  return x === 'S' ? ['rice', 'sambar', 'sabzi', 'curd'] : x === 'B' ? ['rice', 'dal', 'sabzi'] : ['roti', 'dal', 'sabzi'];
}
// Non-veg comes on a few steady days, spread over the week, so it never piles up. Sunday first, veg days left out.
const nonvegDays = (p) => { const free = [0, 3, 5, 1, 6, 2, 4].filter((d) => !(p.vegDays || []).includes(d)), f = p.nonvegFreq || 'few'; return f === 'weekends' ? free.filter((d) => [0, 6].includes(d)) : free.slice(0, { most: 6, few: 3, some: 1 }[f] ?? 1); };
function nonvegDue(c, meal, date) {
  const p = c.prefs;
  if (!['nonveg', 'mixed', 'egg'].includes(p.diet) || (p.vegDays || []).includes(dow(date))) return false;
  const weekend = [0, 6].includes(dow(date));
  if (meal !== (weekend ? 'lunch' : 'dinner')) return false;
  const freq = p.nonvegFreq || 'few';
  if (!nonvegDays(p).includes(dow(date))) return false;
  if (freq === 'weekends') return true;
  const target = { most: 6, few: 3, some: 1 }[freq] ?? 1;
  let n = 0;
  for (let i = 1; i <= 6; i++) { const pl = c.plans?.[addDays(date, -i)]; if (pl && MEALS.some((m) => pl.meals[m]?.items.some((x) => dishOf(c, x.dishId)?.ing.some((g) => MEATS.includes(g))))) n++; }
  return n < target;
}
const ORDER = ['nonveg', 'one', 'sambar', 'dal', 'sabzi', 'sabzi2', 'roti', 'rice', 'curd', 'salad', 'pickle', 'sweet'];
export function buildMeal(c, meal, date, opts = {}) {
  const kitchen = kitchenFor(c, date), used = opts.used || new Set(), items = [];
  let slots = [...plateFor(c, meal, date)];
  const add = (slot, pick, extra = {}) => {
    if (!pick) return;
    items.push({ slot, dishId: pick.dish.id, why: pick.why?.[0] || '', ...extra });
    for (const k of kitchen) if (pick.dish.usesLeftover === k.ing && k.state === 'leftover') used.add(k.id); else if (k.state !== 'leftover' && pick.dish.ing.includes(k.ing)) used.add(k.id);
  };
  // A cooked leftover (say rajma) is served as itself.
  if (meal !== 'breakfast') for (const k of kitchen) {
    if (k.state !== 'leftover' || used.has(k.id)) continue;
    const d = k.dishId ? dishOf(c, k.dishId) : k.ing === 'rice' ? BY_ID.rice : k.ing === 'roti' ? BY_ID.roti : null;
    const slot = d && slots.find((s) => s === d.slot || (s === 'sabzi2' && d.slot === 'sabzi'));
    if (d && slot && !blocked(c, d, date) && !items.some((i) => i.slot === slot)) { items.push({ slot, dishId: d.id, why: 'finish the leftover first', leftover: true }); used.add(k.id); slots = slots.filter((s) => s !== slot); }
  }
  // Chicken at home is planned once, on the first day it fits, not on every day until it is eaten.
  const meatOf = (d, m) => (c.plans?.[d]?.meals?.[m]?.items || []).flatMap((i) => dishOf(c, i.dishId)?.ing || []).filter((g) => MEATS.includes(g)), day0 = c.activeDays?.at(-1) || date;
  const planned = new Set(Object.keys(c.plans || {}).filter((d) => d >= day0).flatMap((d) => MEALS.filter((m) => !(d === date && m === meal)).flatMap((m) => meatOf(d, m)))), meatToday = MEALS.some((m) => m !== meal && m !== 'breakfast' && meatOf(date, m).length);
  const meatHere = !meatToday && kitchen.some((k) => !planned.has(k.ing) && k.state !== 'leftover' && MEATS.includes(k.ing) && !used.has(k.id) && !(c.prefs.vegDays || []).includes(dow(date)));
  if (meal !== 'breakfast' && !opts.veg && ((!meatToday && nonvegDue(c, meal, date)) || meatHere)) {
    slots.push('nonveg');
    // One non-veg dish and one sabzi are enough work. Where someone eats only veg, the dal stays for them.
    slots = slots.filter((s) => s !== 'sabzi2' && !(['dal', 'sambar'].includes(s) && slots.includes('sabzi') && c.prefs.diet !== 'mixed'));
  }
  // "Pulao or khichdi" beside other dishes means now and then, not on top of a full plate.
  if (slots.includes('one')) {
    const rest = slots.filter((s) => ['roti', 'rice', 'dal', 'sabzi', 'sabzi2', 'sambar'].includes(s)), eaten = eatenMap(c, date), recent = [...eaten].some(([id, n]) => n <= 2 && dishOf(c, id)?.slot === 'one');
    const oneToday = !slots.includes('nonveg') && !recent && (!rest.length || hash(c.id + date + meal + 'one' + (opts.salt || '')) < 0.35);
    slots = oneToday ? slots.filter((s) => !rest.includes(s)) : slots.filter((s) => s !== 'one'); if (!oneToday && !rest.length) slots.push('roti', 'sabzi');
  }
  slots.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  for (const slot of slots) {
    if (slot === 'sweet' && c.prefs.sweet === 'weekends' && ![0, 6].includes(dow(date))) continue;
    const list = candidates(c, meal, slot, date, { kitchen, used, items, salt: opts.salt, shown: opts.shown, wish: opts.wish });
    // "Something quick": nothing slower than 25 minutes, unless that slot has no faster dish and the meal would be empty.
    if (opts.wish === 'quick' && !STAPLES.includes(slot)) { const fast = list.filter((x) => x.dish.mins <= 25); if (fast.length || slots.length > 1) list.splice(0, list.length, ...fast); }
    if (!list.length) continue;
    if (opts.veg || (meal === 'breakfast' && !nonvegDays(c.prefs).includes(dow(date)) && !kitchen.some((k) => MEATS.includes(k.ing)) && list.some((x) => !x.dish.ing.some((i) => MEATS.includes(i))))) list.splice(0, list.length, ...list.filter((x) => !x.dish.ing.some((i) => MEATS.includes(i))));
    if (meal === 'breakfast' && c.prefs.diet === 'mixed') { const veg = list.filter((x) => !x.dish.ing.some((i) => MEATS.includes(i))); if (veg.length) list.splice(0, list.length, ...veg); } // someone here eats veg
    // About one suggestion in seven is something new, among dishes that already score well.
    let pick = list[0];
    if (['breakfast', 'sabzi', 'dal'].includes(slot) && !list[0].why.some((w) => w.startsWith('uses')) && hash(c.id + date + meal + slot + 'new') < 1 / 7) {
      const n = list.slice(0, 12).find((x) => !c.taste?.[meal]?.[x.dish.id] && x.score > 2); if (n) pick = { ...n, why: ['something new'] };
    }
    add(slot, pick);
  }
  return { items: arrange(items), status: 'suggested' };
}
const arrange = (items) => items.sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
export function ensurePlan(c, date) {
  const plan = ((c.plans ??= {})[date] ??= { meals: {}, suggestions: [], tasks: {} });
  const used = new Set();
  for (const m of MEALS) if (plan.meals[m] && plan.meals[m].status !== 'suggested') {
    for (const k of kitchenFor(c, date)) if (plan.meals[m].status === 'accepted' && plan.meals[m].items.some((i) => { const d = dishOf(c, i.dishId); return d && (k.state === 'leftover' ? d.usesLeftover === k.ing || (i.leftover && (k.dishId === d.id || k.ing === d.id)) : d.ing.includes(k.ing)); })) used.add(k.id);
  }
  for (const m of MEALS) if (!plan.meals[m]) { plan.meals[m] = buildMeal(c, m, date, { used, salt: plan.salt || '' }); }
  return plan;
}
// Rebuild only meals nobody has decided yet.
export function refreshOpen(c, date, changed = true) {
  if (!changed) return ensurePlan(c, date);
  const p = c.plans?.[date]; if (!p) return ensurePlan(c, date);
  for (const m of MEALS) if (p.meals[m]?.status === 'suggested' && !p.meals[m].touched) delete p.meals[m];
  return ensurePlan(c, date);
}
// Drop anything that breaks a rule, e.g. after preferences change.
/** Drops upcoming meals that break the food rules, so they get rebuilt. Returns the ones the family had already set. */
export function sanitize(c, today) {
  const gone = [], bad = (i, d) => { const x = dishOf(c, i.dishId); return !x || blocked(c, x, d); };
  for (const [d, p] of Object.entries(c.plans || {})) if (d >= today) for (const m of MEALS) {
    const meal = p.meals[m]; if (!meal) continue;
    for (let x = meal; x?.prev; ) if (x.prev.items?.some((i) => bad(i, d))) x.prev = x.prev.prev; else x = x.prev;
    if (meal.items.some((i) => bad(i, d))) { if (meal.status === 'accepted') gone.push({ date: d, meal: m }); delete p.meals[m]; }
  }
  return gone;
}
export function tasksFor(c, date) {
  const plan = c.plans?.[date]; if (!plan) return [];
  const out = [], have = new Set((c.kitchen || []).filter((k) => k.state !== 'leftover').map((k) => k.ing)), seen = new Set();
  const push = (key, kind, text, forDish) => { if (seen.has(key)) return; seen.add(key); out.push({ key, kind, text, forDish, ...(plan.tasks?.[key] || {}) }); };
  for (const m of MEALS) { const meal = plan.meals[m]; if (meal?.status !== 'accepted') continue;
    for (const i of meal.items) { const d = dishOf(c, i.dishId); if (!d || i.leftover) continue;
      if (d.prep) push('prep:' + d.prep, 'prep', d.prep, d.name);
      for (const g of d.ing) if ((ING_BY_ID[g]?.fresh || isOut(c, g, date)) && !have.has(g)) push('get:' + g, 'get', label(g), d.name);
    } }
  return out;
}
export function options(c, meal, date, n = 3, wish = null) {
  const shown = wish === 'new' || wish === 'any' ? (c.plans?.[date]?.meals?.[meal]?.items || []).map((i) => i.dishId) : [];
  const out = [], seen = new Set();
  for (let i = 0; out.length < n && i < 14; i++) {
    const m = buildMeal(c, meal, date, { salt: 'opt' + i, wish, shown });
    if (i && m.items.length) { const main = m.items.find((x) => ['one', 'nonveg', 'sabzi', 'breakfast', 'dal', 'sambar'].includes(x.slot)); if (main) {
      const alt = candidates(c, meal, main.slot, date, { kitchen: kitchenFor(c, date), items: m.items.filter((x) => x !== main), salt: 'opt' + i, wish, shown }).filter((x) => !seen.has(x.dish.id) && (wish !== 'quick' || x.dish.mins <= 25))[0];
      if (alt) { main.dishId = alt.dish.id; main.why = alt.why[0] || ''; } } }
    const main = m.items.find((x) => ['one', 'nonveg', 'sabzi', 'breakfast', 'dal', 'sambar'].includes(x.slot));
    if (!main || seen.has(main.dishId)) continue;
    seen.add(main.dishId); out.push({ meal, items: m.items });
  }
  return out;
}
export function summary(c, date) {
  const top = (m) => Object.entries(c.taste?.[m] || {}).map(([id, x]) => [dishOf(c, id), faded(x, date)]).filter(([d, s]) => d && s >= 1 && !STAPLES.includes(d.slot)).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([d]) => d.name);
  return { favourites: Object.fromEntries(MEALS.map((m) => [m, top(m)])), never: (c.never || []).map((id) => ({ id, name: dishOf(c, id)?.name || id })) };
}
