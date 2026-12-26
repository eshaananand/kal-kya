import { DISHES, BY_ID, ALLERGENS, MEATS, ROOTS, ING_BY_ID, label } from './dishes.js';
import { ALONE, BREAD, NODAL, SIDE, beside, clash, strayBread } from './pairs.js';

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
  if (item.state !== 'leftover') return daysBetween(item.day, date) <= (item.state === 'cut' ? 2 : item.soon ? 3 : 5);
  return !!item.cooked && daysBetween(item.cooked, date) <= 1;
}
/** Said to be finished in the last few days, and not bought since. */
export const isOut = (c, ing, date) => !!c.out && Object.hasOwn(c.out, ing) && daysBetween(c.out[ing], date) <= 4;
/** Was this food already cooked, or already given a place on an earlier day? One bunch of palak is one meal, not four. */
export function spent(c, k, date, setOnly = false) {
  return Object.entries(c.plans || {}).some(([d, p]) => (d < date ? k.state === 'leftover' ? d >= k.day : d > k.day : !setOnly && d > date) && MEALS.some((m) => { const x = p.meals?.[m]; if (!x || !(x.status === 'accepted' || (!setOnly && d < date && d >= (c.activeDays?.at(-1) || d) && x.status === 'suggested'))) return false;
    return x.items.some((i) => (k.state === 'leftover' ? (i.leftover && (i.dishId === k.dishId || i.dishId === k.ing)) || dishOf(c, i.dishId)?.usesLeftover === k.ing : !i.leftover && dishOf(c, i.dishId)?.ing.includes(k.ing))); }));
}
export function kitchenFor(c, date) { return (c.kitchen || []).filter((k) => usable(k, date)); }

// ---- The home's own dishes, told by the family. In the first days they are all we plan from. ----
/** Dishes the family said it makes for this meal. Lunch and dinner stand in for each other when only one was answered. */
export function own(c, meal) {
  const u = c.usual; if (!u) return []; if (u[meal]?.length) return u[meal];
  return meal === 'breakfast' ? [] : u[meal === 'lunch' ? 'dinner' : 'lunch'] || [];
}
/** Has this home ever said it makes this dish, or chosen it? */
const known = (c, d) => MEALS.some((m) => c.usual?.[m]?.includes(d.id) || c.taste?.[m]?.[d.id]?.s > 0);
/** With only one or two dishes told, planning from those alone would be the same food every day. */
const enough = (c, meal) => own(c, meal).filter((i) => !STAPLES.includes(dishOf(c, i)?.slot)).length >= (meal === 'breakfast' ? 2 : 3);
export const asking = (c) => !!c.ask && (c.activeDays || []).length <= 3;
/** How much a dish from the family's own list counts: everything at first, then less, as we learn more. */
function ownBonus(c, dish, meal, date) {
  const mine = own(c, meal).includes(dish.id), near = !mine && meal !== 'breakfast' && own(c, meal === 'lunch' ? 'dinner' : 'lunch').includes(dish.id); if (!mine && !near) return 0;
  const n = c.activeDays?.length || 1, b = asking(c) ? (enough(c, meal) ? 25 : 10) : n <= 7 ? 8 : n <= 14 ? 5 : 3;
  const few = asking(c) || !mine ? 1 : Math.min(1, own(c, meal).filter((i) => dishOf(c, i)?.slot === dish.slot).length / 4); // with only one or two sabzis told, others get their turn too
  return b * (mine ? 1 : 0.5) * few * (taste(c, meal, dish.id, date) < 0 ? 0.3 : 1);
}
/** Dishes the family has fixed for a day close by: not cooked again just before or right after. */
function fixedAhead(c, date) {
  const map = new Map(); for (const [d, p] of Object.entries(c.plans || {})) { const n = daysBetween(date, d); if (!n || n < -2 || n > 3) continue; for (const m of MEALS) if (p.meals?.[m]?.fixed && p.meals[m].status === 'accepted') for (const i of p.meals[m].items) if (!STAPLES.includes(i.slot)) map.set(i.dishId, n); } return map;
}

// ---- Taste: learned separately for each meal. Old signals fade. ----
export function learn(c, meal, dishId, amount, date) {
  const t = ((c.taste ??= {})[meal] ??= {}), cur = t[dishId] || { s: 0, d: date };
  t[dishId] = { s: Math.max(-6, Math.min(8, faded(cur, date) + amount)), d: date };
}
const faded = (x, date) => x.s * Math.exp(-Math.max(0, daysBetween(x.d, date)) / 45);
export const taste = (c, meal, id, date) => { const x = c.taste?.[meal]?.[id]; return x ? faded(x, date) : 0; };

// Nearest other day each dish is planned on, worked out once per list of candidates.
function eatenMap(c, date, setOnly = false) {
  const map = new Map();
  for (const [d, p] of Object.entries(c.plans || {})) {
    const n = Math.abs(daysBetween(d, date)); if (n === 0 || n > 7) continue;
    for (const m of MEALS) if ((setOnly ? ['accepted'] : ['accepted', 'suggested']).includes(p.meals?.[m]?.status)) for (const i of p.meals[m].items) if (n < (map.get(i.dishId) ?? 99)) map.set(i.dishId, n);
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
  const regions = c.prefs.regions || [], main0 = fresh(dish)[0];
  // Gobhi is at home but this kitchen's own food has no gobhi dish: any good gobhi dish will do.
  const rescue = !!main0 && !!ctx.orphan?.has(main0);
  if (dish.custom) s += 3; else if (dish.regions.some((r) => regions.includes(r)) || own(c, meal).includes(dish.id)) s += 3; else if (dish.regions.includes('*')) s += 1.5; else s -= rescue ? 2 : 14; // another region's dish only when nothing else fits
  const turn = meal !== 'breakfast' && regions.length > 1 && !c.prefs.plates?.[meal]?.length && turnOf(c, meal, date), near = turn === 'N' || turn === 'P' ? ['N', 'P'] : [turn];
  if (turn && !rescue && !dish.custom && !dish.regions.includes('*') && !dish.regions.some((r) => near.includes(r))) s -= 8; // no rasam with roti: a plate keeps to one kind of food
  if (dish.id.includes('kuzhambu') && regions[0] !== 'S') s -= 4; // sambar is the one most homes know
  if (dish.slot === 'roti' && c.usual && !EVERYDAY.includes(dish.id) && !known(c, dish) && !dish.regions.includes('*') && !dish.regions.includes(regions[0])) s -= 5; // the bread of another kitchen is not a surprise people ask for
  if (EVERYDAY.includes(dish.id)) s += 5; // plain roti, rice and curd unless the family shows otherwise
  const t = taste(c, meal, dish.id, date), mine = ownBonus(c, dish, meal, date); s += t * 1.2 + mine;
  // A dish turned down at lunch is a weaker "no" at dinner too, and turning down lauki twice says something about lauki.
  for (const m of MEALS) if (m !== meal) s += Math.min(0, taste(c, m, dish.id, date)) * 0.8;
  if (ctx.veg) { const main = fresh(dish)[0]; if (main) s += Math.max(-5, Math.min(2.5, (ctx.veg.get(main) || 0) - t * 0.4)); } if (!asking(c) && t >= (mine ? 4 : 2) && !EVERYDAY.includes(dish.id) && !MEALS.some((m) => taste(c, m, dish.id, date) < 0)) why.push('a favourite');
  for (const k of ctx.kitchen || []) {
    if (ctx.used?.has(k.id)) continue;
    if (k.state === 'leftover') { if (dish.usesLeftover === k.ing) { s += meal === 'breakfast' ? 9 : 6; why.unshift(`uses leftover ${label(k.ing).toLowerCase()}`); } }
    else if (dish.ing.includes(k.ing)) {
      const main = dish.ing.filter((i) => ING_BY_ID[i]?.fresh)[0] === k.ing;
      s += (k.want ? 30 : k.soon && (dish.custom || dish.regions.some((r) => r === '*' || regions.includes(r))) ? 18 : k.state === 'cut' ? 12 : 9) * (main ? 1 : 0.55); why.push(`uses ${k.state === 'cut' ? 'cut ' : ''}${label(k.ing).toLowerCase()}`);
    }
  }
  // Food at home goes first to a dish they already make.
  if (mine && !asking(c) && why.some((w) => w.startsWith('uses'))) s += 5;
  if ((ctx.fixed || fixedAhead(c, date)).has(dish.id)) s -= 40;
  if (dish.usesLeftover && !(ctx.kitchen || []).some((k) => k.state === 'leftover' && k.ing === dish.usesLeftover && !ctx.used?.has(k.id))) s -= 12;
  if (STAPLES.includes(dish.slot) && !EVERYDAY.includes(dish.id) && ((ctx.eaten || eatenMap(c, date)).get(dish.id) ?? 99) <= 2) s -= 5;
  if (!STAPLES.includes(dish.slot)) { const n = (ctx.eaten || eatenMap(c, date)).get(dish.id) ?? 99; if (n <= 2) s -= c.usual ? (n === 1 ? 18 : 10) : 9; else if (n <= 4) s -= dish.slot === 'nonveg' ? 9 : 6; else if (n <= 7) s -= 3; }
  s -= outOfSeason(c, dish, date, ctx.kitchen) * (t >= 1.5 ? 0.2 : 1); // they asked for bhindi themselves
  const weekend = [0, 6].includes(dow(date));
  const limit = c.prefs.weekdayMins || 35;
  if (!weekend && dish.mins > limit) s -= (dish.mins - limit) / (c.prefs.weekdayMins ? 2 : 5);
  if (weekend && dish.mins >= 35) s += 0.8;
  if (meal === 'dinner' && dish.heavy) s -= dish.slot === 'roti' ? 5 : 1;
  if (meal === 'lunch' && c.prefs.tiffin && !weekend) s += dish.tiffin ? 1.5 : dish.gravy ? -1 : 0;
  s += hash(c.id + date + meal + dish.id + (ctx.salt || '')) * 2;
  return { s, why };
}
const fresh = (d) => d.ing.filter((i) => ING_BY_ID[i]?.fresh && i !== 'tomato' && i !== 'curd');
function vegTaste(c, date) {
  const map = new Map(); for (const m of MEALS) for (const [id, x] of Object.entries(c.taste?.[m] || {})) { const d = dishOf(c, id), main = d && fresh(d)[0]; if (main) map.set(main, (map.get(main) || 0) + faded(x, date) * (x.s < 0 ? 0.6 : 0.4)); } return map;
}
// One dish next to another: shared vegetables, two heavy gravies, and what people really eat together.
const together = (c, d, x, date) => (fresh(x).some((i) => fresh(d).includes(i)) ? -7 : 0) + (['sabzi', 'nonveg'].includes(d.slot) && x.gravy ? (d.gravy ? (x.heavy ? -6 : 0) : d.slot === 'sabzi' ? 1.5 : 0) : 0) + beside(d, x, date, c.prefs.diet === 'mixed');
// What is finished is not planned. A side dish is simply left out; a main dish falls back only if nothing else exists.
const inStock = (c, list, slot, date) => { const l = list.filter((x) => !x.dish.ing.some((i) => isOut(c, i, date))); return l.length || ['curd', 'salad', 'pickle', 'sweet'].includes(slot) ? l : list; };
const PULSE = ['moong', 'masoor', 'chana-dal', 'chana', 'rajma', 'urad'];
const BEANS = ['chole', 'rajma', 'kala-chana', 'lobia', 'matki-usal'];
const MAINS = ['nonveg', 'sabzi', 'dal', 'sambar', 'one', 'nonvegone'];
export function candidates(c, meal, slot, date, ctx = {}) {
  const chosen = (ctx.items || []).map((i) => dishOf(c, i.dishId)).filter(Boolean);
  const late = date === c.activeDays?.at(-1); // for today there is no night left to soak anything
  const want = slot === 'sabzi2' ? 'sabzi' : slot; ctx = { ...ctx, eaten: eatenMap(c, date), fixed: fixedAhead(c, date), veg: vegTaste(c, date) };
  if (MAINS.includes(want)) { const own = (d) => d.custom || d.regions.includes('*') || d.regions.some((r) => (c.prefs.regions || []).includes(r)); ctx.orphan = new Set((ctx.kitchen || []).filter((k) => k.state !== 'leftover' && !ctx.used?.has(k.id) && ING_BY_ID[k.ing]?.fresh && !MEATS.includes(k.ing)).map((k) => k.ing).filter((g) => !allDishes(c).some((d) => ['sabzi', 'dal', 'sambar'].includes(d.slot) && own(d) && d.ing.includes(g) && !blocked(c, d, date)))); }
  // What the same day's other meals already have: no second rajma at dinner.
  const others = MEALS.filter((m) => m !== meal).flatMap((m) => { const x = c.plans?.[date]?.meals?.[m]; return x && !['out', 'skip'].includes(x.status) ? x.items : []; }).map((i) => dishOf(c, i.dishId)).filter((d) => d && !STAPLES.includes(d.slot)), otherIngs = others.flatMap(fresh);
  return allDishes(c).filter((d) => (d.slot === want || (ctx.wide && MAINS.includes(want) && MAINS.includes(d.slot))) && (d.meals.includes(meal) || c.usual?.[meal]?.includes(d.id)) && !blocked(c, d, date) && !chosen.some((x) => x.id === d.id) && !(late && /tonight|overnight/.test(d.prep || '')) && !(/two days/.test(d.prep || '') && daysBetween(c.activeDays?.at(-1) || date, date) < 2))
    .map((d) => {
      const r = score(c, d, meal, date, ctx);
      for (const x of chosen) r.s += together(c, d, x, date);
      if (c.usual && !known(c, d) && chosen.some((x) => !STAPLES.includes(x.slot) && !known(c, x)) && !STAPLES.includes(d.slot)) r.s -= 6; // one new thing on a plate is enough
      if (d.slot === 'roti' && strayBread(d, chosen)) r.s -= 14;
      if (otherIngs.some((i) => fresh(d).includes(i))) r.s -= 3;
      if (others.some((x) => x.id === d.id)) r.s -= 14;
      if (/sambar/.test(d.id) && others.some((x) => /sambar/.test(x.id))) r.s -= 9; // one sambar a day is enough
      if (d.ing.some((i) => PULSE.includes(i) && others.some((x) => x.ing.includes(i) && x.id !== d.id))) r.s -= 6; // one kind of dal a day
      if ((d.custom || others.some((x) => x.custom)) && d.slot === 'dal' && others.some((x) => x.slot === 'dal')) r.s -= 6;
      if (BEANS.includes(d.id) && others.some((x) => BEANS.includes(x.id))) r.s -= 8; // chole at lunch, then something lighter
      if (ctx.shown?.includes(d.id)) r.s -= 8;
      if (d.ing.some((i) => isOut(c, i, date))) r.s -= 14;
      if (d.slot === 'roti' && d.id !== 'roti') { const w = d.name.toLowerCase().split(' ')[0]; if (MEALS.some((m) => m !== meal && c.plans?.[date]?.meals?.[m]?.items?.some((i) => dishOf(c, i.dishId)?.name.toLowerCase().includes(w)))) r.s -= 8; } // no puri twice in a day
      if (ctx.wish && !STAPLES.includes(d.slot)) { const w = ctx.wish; r.s += w === 'quick' ? (20 - d.mins) / 2.5 : w === 'light' ? (d.heavy || /paratha|puri|bhature/i.test(d.name) ? -10 : 0) + (d.gravy ? -1 : 1) - (d.mins > 30 ? 3 : 0) : w === 'dry' ? (d.gravy ? -9 : 3) : w === 'new' && !c.taste?.[meal]?.[d.id] ? 3 : 0; }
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
  for (let i = 1; i <= 6; i++) { const pl = c.plans?.[addDays(date, -i)]; if (pl && ['lunch', 'dinner'].some((m) => !['out', 'skip'].includes(pl.meals[m]?.status) && pl.meals[m]?.items.some((x) => dishOf(c, x.dishId)?.ing.some((g) => MEATS.includes(g))))) n++; }
  // Chicken already fixed for tomorrow or the day after counts too.
  for (let i = 1; i <= 3; i++) { const pl = c.plans?.[addDays(date, i)]; if (pl && MEALS.some((m) => pl.meals[m]?.fixed && pl.meals[m].status === 'accepted' && pl.meals[m].items.some((x) => dishOf(c, x.dishId)?.ing.some((g) => MEATS.includes(g))))) { n++; if (i === 1) return false; } }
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
    const d = k.dishId ? dishOf(c, k.dishId) : k.ing === 'rice' ? BY_ID.rice : k.ing === 'roti' ? BY_ID.roti : ING_BY_ID[k.ing]?.fresh && !MEATS.includes(k.ing) ? allDishes(c).filter((x) => x.slot === 'sabzi' && x.ing[0] === k.ing && x.regions.some((g) => (c.prefs.regions || []).includes(g))).sort((a, b) => a.ing.length - b.ing.length)[0] : null; // "aloo ki sabzi bachi hai"
    const slot = d && slots.find((s) => s === d.slot || (s === 'sabzi2' && d.slot === 'sabzi')) || (d && !opts.veg && d.slot === 'nonveg' ? 'nonveg' : d && ['one', 'nonvegone'].includes(d.slot) ? 'one' : null);
    if (d && slot && !blocked(c, d, date) && !items.some((i) => i.slot === slot)) { items.push({ slot, dishId: d.id, why: 'uses the leftover', leftover: true }); used.add(k.id); slots = slots.filter((s) => s !== slot && !(slot === 'one' && ['roti', 'rice', 'dal', 'sabzi', 'sabzi2', 'sambar'].includes(s))); }
  }
  // Chicken at home is planned once, on the first day it fits, not on every day until it is eaten.
  const meatOf = (d, m) => (c.plans?.[d]?.meals?.[m]?.items || []).flatMap((i) => dishOf(c, i.dishId)?.ing || []).filter((g) => MEATS.includes(g)), day0 = c.activeDays?.at(-1) || date;
  const planned = new Set(Object.keys(c.plans || {}).filter((d) => d >= day0).flatMap((d) => MEALS.filter((m) => !(d === date && m === meal)).flatMap((m) => meatOf(d, m)))), meatToday = MEALS.some((m) => m !== meal && m !== 'breakfast' && meatOf(date, m).length);
  const asked = kitchen.some((k) => k.want && MEATS.includes(k.ing)) && !(c.prefs.vegDays || []).includes(dow(date));
  const meatHere = asked || !meatToday && kitchen.some((k) => !planned.has(k.ing) && k.state !== 'leftover' && MEATS.includes(k.ing) && !used.has(k.id) && !(c.prefs.vegDays || []).includes(dow(date)));
  const cooked = items.some((i) => ['nonveg', 'one'].includes(i.slot)); // last night's chicken curry is today's non-veg
  if (meal !== 'breakfast' && !opts.veg && !cooked && ((!meatToday && nonvegDue(c, meal, date)) || meatHere)) {
    slots.push('nonveg');
  }
  // "Pulao or khichdi" beside other dishes means now and then, not on top of a full plate.
  if (slots.includes('one')) {
    const rest = slots.filter((s) => ['roti', 'rice', 'dal', 'sabzi', 'sabzi2', 'sambar'].includes(s)), eaten = eatenMap(c, date), recent = [...eaten].some(([id, n]) => n <= 2 && dishOf(c, id)?.slot === 'one');
    const oneToday = !slots.includes('nonveg') && !recent && (!rest.length || hash(c.id + date + meal + 'one' + (opts.salt || '')) < 0.35);
    slots = oneToday ? slots.filter((s) => !rest.includes(s)) : slots.filter((s) => s !== 'one'); if (!oneToday && !rest.length) slots.push('roti', 'sabzi');
  }
  slots.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  // First days: only what this home told us it makes, or a dish for food they have at home that none of their own dishes uses.
  const mineIds = own(c, meal), spare = kitchen.filter((k) => k.state !== 'leftover' && !used.has(k.id) && ING_BY_ID[k.ing]?.fresh && !mineIds.some((i) => dishOf(c, i)?.ing.includes(k.ing))).map((k) => k.ing);
  const today1 = MEALS.filter((m) => m !== meal).flatMap((m) => (c.plans?.[date]?.meals?.[m]?.items || []).map((i) => i.dishId));
  let only = asking(c) && enough(c, meal) && (!opts.shown || opts.mine) && !opts.wish; if (opts.mine && mineIds.length) only = true; const near1 = meal === 'breakfast' ? [] : own(c, meal === 'lunch' ? 'dinner' : 'lunch'), fixed1 = fixedAhead(c, date), eaten1 = eatenMap(c, date);
  // Their own dishes for this meal first; then, rather than the same dal two days running, one they make at the other meal. What is fixed close by waits for its day.
  const ours = (l) => {
    const a = l.filter((x) => mineIds.includes(x.dish.id) || fresh(x.dish).slice(0, 1).some((g) => spare.includes(g))); if (!a.length) return a;
    const free = (x) => !today1.includes(x.dish.id) && !fixed1.has(x.dish.id), rested = (x) => free(x) && (eaten1.get(x.dish.id) ?? 9) > 1, newHere = (x) => !opts.shown?.includes(x.dish.id);
    const near2 = l.filter((x) => near1.includes(x.dish.id));
    for (const t of [...(opts.shown ? [[...a, ...near2].filter((x) => rested(x) && newHere(x)), [...a, ...near2].filter((x) => free(x) && newHere(x))] : []), a.filter(rested), near2.filter(rested), a.filter(free)]) if (t.length) return t;
    return meal === 'breakfast' ? a.filter((x) => !fixed1.has(x.dish.id)) : [];
  };
  const listFor = (slot) => {
    const list = inStock(c, candidates(c, meal, slot, date, { kitchen, used, items, salt: opts.salt, shown: opts.shown, wish: opts.wish }), slot, date);
    // "Something quick": nothing slower than 25 minutes, unless that slot has no faster dish and the meal would be empty.
    if (opts.wish === 'quick' && !STAPLES.includes(slot)) { const fast = list.filter((x) => x.dish.mins <= 25); if (fast.length || slots.length > 1) list.splice(0, list.length, ...fast); }
    if (only && !STAPLES.includes(slot) && slot !== 'sweet') list.splice(0, list.length, ...ours(list));
    if (opts.veg || (meal === 'breakfast' && !own(c, meal).some((i) => dishOf(c, i)?.ing.some((g) => MEATS.includes(g))) && !nonvegDays(c.prefs).includes(dow(date)) && !kitchen.some((k) => MEATS.includes(k.ing)) && list.some((x) => !x.dish.ing.some((i) => MEATS.includes(i))))) list.splice(0, list.length, ...list.filter((x) => !x.dish.ing.some((i) => MEATS.includes(i))));
    if (meal === 'breakfast' && c.prefs.diet === 'mixed') { const veg = list.filter((x) => !x.dish.ing.some((i) => MEATS.includes(i))); if (veg.length) list.splice(0, list.length, ...veg); } // someone here eats veg
    return list;
  };
  const tried = (x) => c.taste?.[meal]?.[x.dish.id], uses = (x) => x.why.some((w) => w.startsWith('uses')), newDay = (slot) => hash(c.id + date + meal + slot + 'new') < 1 / 7;
  const drop = (...gone) => { slots = slots.filter((s) => !gone.includes(s)); };
  const side = (ids) => { if (slots.some((s) => ['curd', 'salad'].includes(s))) return; const d = ids.map((i) => BY_ID[i]).find((x) => x && !blocked(c, x, date) && !x.ing.some((i) => isOut(c, i, date))); if (d) items.push({ slot: d.slot, dishId: d.id, why: '' }); };
  if (slots.includes('nonveg') || items.some((i) => i.slot === 'nonveg')) {
    if (slots.includes('nonveg')) add('nonveg', listFor('nonveg')[0]); drop('nonveg', 'sabzi2'); const d = dishOf(c, items.find((i) => i.slot === 'nonveg')?.dishId);
    // One non-veg dish and one more are enough work: a sabzi beside a curry, a dal beside something dry. Where someone eats only veg, both stay for them.
    if (d && c.prefs.diet !== 'mixed' && slots.includes('sabzi')) slots.some((s) => ['dal', 'sambar'].includes(s)) && !d.gravy ? drop('sabzi') : drop('dal', 'sambar');
  }
  // A pulao, a dosa dinner or a biryani from their own list is the whole meal. It comes about as often as it is on the list.
  if (meal !== 'breakfast' && !items.length && mineIds.length && !opts.shown && !slots.includes('one')) {
    const D = mineIds.map((i) => dishOf(c, i)).filter(Boolean), W = ['one', 'nonvegone', 'breakfast'], meatOk = slots.includes('nonveg'), whole = D.filter((d) => W.includes(d.slot) && !blocked(c, d, date) && (meatOk || !d.ing.some((i) => MEATS.includes(i)))), rest = D.filter((d) => ['sabzi', 'dal', 'sambar'].includes(d.slot)).length;
    const was = [...eatenMap(c, date)].some(([id, n]) => n <= 1 && W.includes(dishOf(c, id)?.slot) && !(dishOf(c, id).slot === 'breakfast' && !mineIds.includes(id))), waiting = kitchen.some((k) => !used.has(k.id) && k.state !== 'leftover' && (k.soon || k.state === 'cut' || k.want));
    const share = !rest ? 1 : was || waiting ? 0 : Math.min(0.4, whole.length / (whole.length + rest / 2));
    if (whole.length && !(meatOk && !whole.some((d) => d.slot === 'nonvegone') && D.some((d) => d.slot === 'nonveg')) && hash(c.id + date + meal + 'whole' + (opts.salt || '')) < share) {
      const l = [...new Set(whole.map((d) => d.slot))].flatMap((s) => candidates(c, meal, s, date, { kitchen, used, items, salt: opts.salt })).filter((x) => whole.includes(x.dish) && !(today1.includes(x.dish.id))).sort((a, b) => b.score - a.score)[0];
      if (l) { add(l.dish.slot === 'nonvegone' ? 'one' : l.dish.slot, l); side(SIDE[l.dish.id] || []); return { items: arrange(items), status: 'suggested' }; }
    }
  }
  if (only) { // no dal on their dinner list means no dal from us either
    const M = ['nonveg', 'sambar', 'dal', 'sabzi', 'sabzi2'], has = slots.filter((s) => M.includes(s) && (listFor(s).length || (s === 'sambar' && listFor('dal').length) || (s === 'dal' && listFor('sambar').length)));
    if (has.length || !['breakfast', 'one'].some((s) => slots.includes(s))) { if (has.length) drop(...M.filter((s) => !has.includes(s))); else if (meal !== 'breakfast') only = false; }
    if (meal === 'breakfast' && !listFor('breakfast').length) only = false;
  }
  // Dal and sabzi are chosen together, so chole never lands beside baingan bharta.
  const wet = slots.find((s) => s === 'sambar' || s === 'dal');
  if (wet && slots.includes('sabzi')) {
    let A = listFor(wet); const B = listFor('sabzi'), veg = kitchen.some((k) => k.state !== 'leftover' && !used.has(k.id) && ING_BY_ID[k.ing]?.fresh && !MEATS.includes(k.ing));
    if (wet === 'sambar') A = [...A, ...listFor('dal').filter((x) => x.dish.regions.includes('S') || mineIds.includes(x.dish.id))].sort((a, b) => b.score - a.score); else if (mineIds.length) A = [...A, ...listFor('sambar').filter((x) => mineIds.includes(x.dish.id))].sort((a, b) => b.score - a.score); // rasam and pappu are everyday too
    let best = null; const two = (a, b) => (c.usual && a && b && !known(c, a.dish) && !known(c, b.dish) ? 7 : 0), see = (s, a, b) => { s -= two(a, b); if (!best || s > best.s) best = { s, a, b }; };
    for (const a of A) { for (const b of B) see(a.score + b.score + together(c, b.dish, a.dish, date), a, b); if (ALONE[a.dish.id] && B.length) see(a.score + B[0].score - (veg && !uses(a) ? 9 : 0.5), a, null); }
    if (A.length) for (const b of B) if (NODAL[b.dish.id]) see(b.score + A[0].score - 0.5, null, b);
    if (!best && (A[0] || B[0])) best = { a: A[0], b: B[0] };
    if (best) {
      let { a, b } = best;
      // About one suggestion in seven is something new, among dishes that already score well and fit.
      if (!only && a && b && newDay('sabzi') && !uses(b) && (!c.usual || known(c, a.dish))) { const n = B.slice(0, 12).find((x) => !tried(x) && x.score > 2 && !clash(x.dish, a.dish, c.prefs.diet === 'mixed')); if (n) b = { ...n, why: asking(c) ? [] : ['new idea'] }; }
      add(a?.dish.slot || wet, a); add('sabzi', b); drop('dal', 'sambar', 'sabzi');
      if (!b && a) { drop('sabzi2'); side(ALONE[a.dish.id] || []); } if (!a && b) side(NODAL[b.dish.id] || []);
    }
  }
  // Rajma, kadhi and fish curry call for rice, unless the family told us its own plate.
  const first = items.map((i) => BREAD[i.dishId]?.[0]).find(Boolean);
  if (first && !c.prefs.plates?.[meal]?.length && slots.includes('roti') && !slots.includes('rice') && BY_ID[first]?.slot === 'rice') slots = slots.map((s) => (s === 'roti' ? 'rice' : s));
  if (first && !c.prefs.plates?.[meal]?.length && slots.includes('rice') && !slots.includes('roti') && BY_ID[first]?.slot === 'roti') { const l = listFor('roti')[0]; if (l?.dish.id === first && l.score > (listFor('rice')[0]?.score ?? 0)) slots = slots.map((s) => (s === 'rice' ? 'roti' : s)); }
  for (const slot of slots) {
    if (slot === 'sweet' && c.prefs.sweet === 'weekends' && ![0, 6].includes(dow(date))) continue;
    if (slot === 'curd' && items.some((i) => dishOf(c, i.dishId)?.ing.some((g) => g === 'fish' || g === 'prawn'))) continue; // most homes keep curd away from fish
    let list = listFor(slot); if (slot === 'sambar') list = [...list, ...listFor('dal').filter((x) => x.dish.regions.includes('S'))].sort((a, b) => b.score - a.score);
    if (MAINS.includes(slot)) list = list.filter((x) => !items.some((i) => dishOf(c, i.dishId) && clash(x.dish, dishOf(c, i.dishId), c.prefs.diet === 'mixed')));
    if (!list.length) continue;
    let pick = list[0];
    if (!only && ['breakfast', 'sabzi', 'dal'].includes(slot) && !uses(list[0]) && newDay(slot) && !(c.usual && items.some((i) => dishOf(c, i.dishId) && !STAPLES.includes(i.slot) && !known(c, dishOf(c, i.dishId))))) { const n = list.slice(0, 12).find((x) => !tried(x) && x.score > 2); if (n) pick = { ...n, why: asking(c) ? [] : ['new idea'] }; }
    add(slot === 'sambar' ? pick.dish.slot : slot, pick);
    if (slot === 'one' && pick) side(SIDE[pick.dish.id] || []);
  }
  // Non-veg is always eaten with rice or a bread. Biryani already has its rice.
  if (meal !== 'breakfast' && items.some((i) => i.slot === 'nonveg') && !items.some((i) => ['roti', 'rice', 'one'].includes(i.slot))) { const s = BY_ID[first]?.slot || (turnOf(c, meal, date) === 'S' || turnOf(c, meal, date) === 'B' ? 'rice' : 'roti'); add(s, listFor(s)[0] || listFor(s === 'rice' ? 'roti' : 'rice')[0]); }
  return { items: arrange(items), status: 'suggested' };
}
/** After someone picks a dish, the rest of the plate follows it: what clashes is replaced or taken off. Dishes in `keep` stay. */
export function settle(c, meal, date, items, keep) {
  const mixed = c.prefs.diet === 'mixed', D = (i) => dishOf(c, i.dishId), kept = items.filter((i) => keep.includes(i.dishId)), out = [...items], swap = (i) => {
    const rest = out.filter((x) => x !== i), pick = inStock(c, candidates(c, meal, i.slot, date, { kitchen: kitchenFor(c, date), items: rest }), i.slot, date).find((x) => !rest.some((y) => D(y) && clash(x.dish, D(y), mixed)));
    if (pick) out[out.indexOf(i)] = { slot: i.slot, dishId: pick.dish.id, why: '' }; else out.splice(out.indexOf(i), 1); };
  for (const i of items) if (!keep.includes(i.dishId) && !i.leftover && D(i) && kept.some((k) => D(k) && clash(D(i), D(k), mixed))) swap(i);
  const bread = kept.map((k) => BREAD[k.dishId]).find(Boolean);
  if (bread) for (const i of [...out]) if (['roti', 'rice'].includes(i.slot) && !keep.includes(i.dishId) && !i.leftover && !bread.includes(i.dishId)) { const id = bread.find((b) => BY_ID[b] && !blocked(c, BY_ID[b], date)); if (id && !out.some((x) => x.dishId === id)) out[out.indexOf(i)] = { slot: BY_ID[id].slot, dishId: id, why: '' }; }
  // Naan was right for the dish that left, not for this one.
  for (const i of [...out]) if (i.slot === 'roti' && !keep.includes(i.dishId) && !i.leftover && D(i) && strayBread(D(i), out.map(D).filter(Boolean)) && !blocked(c, BY_ID.roti, date) && !out.some((x) => x.dishId === 'roti')) out[out.indexOf(i)] = { slot: 'roti', dishId: 'roti', why: '' };
  return arrange(out);
}
const arrange = (items) => items.sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
const PLAN_V = 2;
export function ensurePlan(c, date) {
  const plan = ((c.plans ??= {})[date] ??= { meals: {}, suggestions: [], tasks: {} });
  // Plans made before dishes were matched are made again, except what the family already chose.
  if (plan.v !== PLAN_V) { if (date >= (c.activeDays?.at(-1) || date)) for (const m of MEALS) if (plan.meals[m]?.status === 'suggested' && !plan.meals[m].touched) delete plan.meals[m]; plan.v = PLAN_V; }
  // An idea made some days ago gives way when the family has since turned that food down, or just had it. Otherwise it stays as they saw it.
  // Only once, at the first look on a new day, never while someone is looking.
  const day0 = c.activeDays?.at(-1) || date, stale = plan.day && plan.day !== day0; plan.day = day0;
  if (stale && date > day0) { let veg, eaten;
    for (const m of MEALS) { const x = plan.meals[m]; if (x?.status !== 'suggested' || x.touched) continue; veg ??= vegTaste(c, date); eaten ??= eatenMap(c, date, true);
      if (x.items.some((i) => { const d = dishOf(c, i.dishId); return d && !i.leftover && !STAPLES.includes(d.slot) && (Math.min(...MEALS.map((y) => taste(c, y, d.id, date))) <= -1.5 || (veg.get(fresh(d)[0]) || 0) <= -1.5 || (!['breakfast', 'dal', 'sambar'].includes(d.slot) && eaten.get(d.id) === 1)); })) delete plan.meals[m]; } }
  const used = new Set();
  for (const m of MEALS) if (plan.meals[m] && plan.meals[m].status !== 'suggested') {
    for (const k of kitchenFor(c, date)) if (plan.meals[m].status === 'accepted' && plan.meals[m].items.some((i) => { const d = dishOf(c, i.dishId); return d && (k.state === 'leftover' ? d.usesLeftover === k.ing || (i.leftover && (k.dishId === d.id || k.ing === d.id)) : d.ing.includes(k.ing)); })) used.add(k.id);
  }
  if (MEALS.some((m) => !plan.meals[m])) for (const k of c.kitchen || []) if (!used.has(k.id) && usable(k, date) && spent(c, k, date)) used.add(k.id);
  for (const m of MEALS) if (!plan.meals[m]) { plan.meals[m] = buildMeal(c, m, date, { used, salt: plan.salt || '' }); }
  return plan;
}
// Rebuild only meals nobody has decided yet.
export function refreshOpen(c, date, changed = true) {
  if (daysBetween(c.activeDays?.at(-1) || date, date) > 7) return c.plans?.[date]; // a far day keeps only what was fixed for it
  if (!changed) return ensurePlan(c, date);
  const p = c.plans?.[date]; if (!p) return ensurePlan(c, date);
  for (const m of MEALS) if (p.meals[m]?.status === 'suggested' && !p.meals[m].touched) delete p.meals[m];
  return ensurePlan(c, date);
}
/** Yesterday's leftover has to be eaten today, so today's open meals are planned again. Meals whose time has passed stay. */
export function refreshToday(c, date, hour) {
  const p = c.plans?.[date]; if (!p) return ensurePlan(c, date);
  for (const [m, till] of [['lunch', 14], ['dinner', 22]]) if (hour < till && p.meals[m]?.status === 'suggested' && !p.meals[m].touched) delete p.meals[m];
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
  const out = [], have = new Set((c.kitchen || []).filter((k) => k.state !== 'leftover' && usable(k, date) && !((MEATS.includes(k.ing) || k.soon || k.state === 'cut') && spent(c, k, date, true))).map((k) => k.ing)), seen = new Set();
  let meal1; const push = (key, kind, text, forDish) => { if (seen.has(key)) return; seen.add(key); out.push({ key, kind, text, forDish, meal: meal1, ...(plan.tasks?.[key] || {}) }); };
  for (const m of MEALS) { const meal = plan.meals[m]; if (meal?.status !== 'accepted' || meal.eaten) continue; meal1 = m;
    for (const i of meal.items) { const d = dishOf(c, i.dishId); if (!d || i.leftover) continue;
      if (d.prep && !plan.ready?.includes(d.id)) push('prep:' + d.prep, 'prep', d.prep, d.name);
      for (const g of d.ing) if ((ING_BY_ID[g]?.fresh || isOut(c, g, date)) && !have.has(g)) push('get:' + g, 'get', label(g), d.name);
      for (const g of ['onion', 'garlic']) if (d.onion === 'must' && isOut(c, g, date) && !have.has(g)) push('get:' + g, 'get', label(g), d.name);
    } }
  return out;
}
// The dish that makes one idea different from another.
const lead = (m) => ['one', 'nonveg', 'breakfast', 'sabzi', 'dal', 'sambar'].map((s) => m.items.find((x) => x.slot === s)).find(Boolean);
export function options(c, meal, date, n = 3, wish = null, before = [], how = {}) {
  const now = (c.plans?.[date]?.meals?.[meal]?.items || []).filter((i) => !STAPLES.includes(i.slot)).map((i) => i.dishId); // an idea is never the meal already on the plate
  if (!before.length && n > 1) before = now;
  const shown = [...(before.length ? before : now)];
  const out = [], seen = new Set(before);
  for (let i = 0; out.length < n && i < 14; i++) {
    const m = buildMeal(c, meal, date, { salt: 'opt' + i, wish, shown, ...how });
    if (i && m.items.length) { const main = lead(m); if (main) {
      const alt = inStock(c, candidates(c, meal, main.slot, date, { kitchen: kitchenFor(c, date), items: m.items.filter((x) => x !== main), salt: 'opt' + i, wish, shown }), main.slot, date).filter((x) => !seen.has(x.dish.id) && (wish !== 'quick' || x.dish.mins <= 25) && (!how.veg || !x.dish.ing.some((g) => MEATS.includes(g))) && (!how.mine || known(c, x.dish)) && (!how.uses || x.dish.ing.some((g) => how.uses.includes(g))))[0];
      if (alt) { main.dishId = alt.dish.id; main.why = alt.why[0] || ''; } } }
    const main = lead(m);
    if (!main || seen.has(main.dishId)) continue;
    m.items = settle(c, meal, date, m.items, [main.dishId]);
    if (i < 7 && m.items.some((x) => !STAPLES.includes(x.slot) && out.some((o) => o.items.some((y) => y.dishId === x.dishId)))) continue; // no dal twice in one list, unless there is little to choose from
    seen.add(main.dishId); out.push({ meal, items: m.items }); shown.push(...m.items.filter((x) => !STAPLES.includes(x.slot)).map((x) => x.dishId)); // the next idea should look different
  }
  return out;
}
/** A few really different meals: no dish twice, some veg food even on a non-veg day, their own dishes first, and food at home on top. */
export function makeList(c, meal, date, { n = 4, first = null, before = [], wish = null } = {}) {
  const main = (l) => l.filter((i) => !STAPLES.includes(i.slot)).map((i) => i.dishId), list = first ? [first] : [], spare = [], day1 = addDays(date, -1), just = new Set([[day1, MEALS], [date, MEALS.filter((m) => m !== meal)]].flatMap(([d, l]) => l.flatMap((m) => (c.plans?.[d]?.meals?.[m]?.status === 'accepted' ? main(c.plans[d].meals[m].items) : [])))), meaty = (o) => o.items.some((i) => dishOf(c, i.dishId)?.ing.some((g) => MEATS.includes(g))), light = (o) => wish !== 'light' || !o.items.some((i) => dishOf(c, i.dishId)?.heavy);
  const told = own(c, meal).length > 0, allOwn = told && asking(c) && enough(c, meal) && !before.length && !wish;
  const again1 = (o) => o.items.some((i) => !STAPLES.includes(i.slot) && !i.leftover && (just.has(i.dishId) || list.filter((y) => main(y.items).includes(i.dishId)).length > 1)); // eaten just now, or twice in this list already
  const veggies = kitchenFor(c, date).filter((k) => k.state !== 'leftover' && ING_BY_ID[k.ing]?.fresh && !['onion', 'tomato', 'curd', 'milk'].includes(k.ing) && !spent(c, k, date)).map((k) => k.ing), usesIt = () => list.some((o) => o.items.some((i) => dishOf(c, i.dishId)?.ing.some((g) => veggies.includes(g))));
  const sameVeg = (o) => { const g = (y) => y.items.filter((i) => !STAPLES.includes(i.slot)).flatMap((i) => dishOf(c, i.dishId)?.ing || []).filter((x) => veggies.includes(x)), u = g(o); return u.length > 0 && list.some((y) => g(y).some((x) => u.includes(x))); };
  const add = (k, how, w = wish) => { if (k <= 0) return; const seen = [...before, ...list.flatMap((o) => main(o.items))]; for (const o of options(c, meal, date, k + 3, w, seen, how)) { if (k <= 0 || list.length >= n) break; if (!light(o) || (how.uses && !o.items.some((i) => dishOf(c, i.dishId)?.ing.some((g) => how.uses.includes(g))))) continue; if (again1(o) || sameVeg(o) || list.some((y) => sameMeal(y, o))) { spare.push(o); continue; } list.push(o); k--; } };
  if (veggies.length && !usesIt() && told) add(1, { uses: veggies, mine: true });
  if (veggies.length && !usesIt() && (!told || before.length || !asking(c))) add(1, { uses: veggies }); // food they told us about comes first
  if (!first && !list.length) add(1, {});
  const meat = !!list[0] && meaty(list[0]) && meal !== 'breakfast'; if (meat) { if (!wish) add(1, {}); add(told ? 1 : 2, { veg: true, mine: told }); }
  if (told) add((allOwn ? n : n - 1) - list.length, { mine: true, veg: meat });
  add(n - list.length, { veg: meat || !!wish });
  if (wish && list.length < 3) add(3 - list.length, { veg: true }, null);
  while (list.length < 3 && spare.length) { const o = spare.shift(); if (!list.some((y) => main(y.items).join() === main(o.items).join())) list.push(o); }
  for (const o of list) if (told && !asking(c) && o !== first && o.items.some((i) => !STAPLES.includes(i.slot) && !known(c, dishOf(c, i.dishId)))) o.why = 'new idea';
  const uses = (o) => o.items.some((i) => /^(uses|finish)/.test(i.why || '') || i.leftover); return [...list.filter(uses), ...list.filter((o) => !uses(o))];
}
/** What could be made for a meal: a short list to pick from. Their own dishes first; after the first days, one of them may be new. Kept until something changes, so the list does not move while they think. */
const sameMeal = (a, b) => { const f = (o) => o.items.filter((i) => !STAPLES.includes(i.slot)).map((i) => i.dishId), x = f(a), y = f(b); return x.some((i) => y.includes(i)); };
export function choices(c, meal, date, n = 4) {
  const x = c.plans?.[date]?.meals?.[meal]; if (!x || x.status !== 'suggested') return [];
  const main = (l) => l.filter((i) => !STAPLES.includes(i.slot)).map((i) => i.dishId), key = [x.items.map((i) => i.dishId), (c.kitchen || []).map((k) => k.id + k.state), MEALS.filter((m) => m !== meal && c.plans[date].meals[m]?.status === 'accepted').map((m) => main(c.plans[date].meals[m].items)), asking(c)].join('/');
  if (x.choices?.key === key) { const l = x.choices.list.filter((o) => o.items.every((i) => dishOf(c, i.dishId) && !blocked(c, dishOf(c, i.dishId), date))); if (l.length > 1) return l; }
  const list = makeList(c, meal, date, { n, first: { meal, items: x.items } });
  x.choices = { key, list }; return list;
}
/** They looked at the list and took one: the others count a very little less, so what is never picked slowly leaves. */
export function passed(c, meal, date, chosen, day) {
  for (const o of c.plans?.[date]?.meals?.[meal]?.choices?.list || []) { const d = lead(o); if (d && !chosen.includes(d.dishId)) learn(c, meal, d.dishId, -0.25, day); }
}
export function summary(c, date) {
  const top = (m) => Object.entries(c.taste?.[m] || {}).map(([id, x]) => [dishOf(c, id), faded(x, date)]).filter(([d, s]) => d && s >= 1.1 && !STAPLES.includes(d.slot)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([d]) => ({ id: d.id, name: d.name }));
  const fav = Object.fromEntries(MEALS.map((m) => [m, top(m)])), never = (c.never || []).map((id) => ({ id, name: dishOf(c, id)?.name || id }));
  // What they turn down: a vegetable refused in two dishes is said once, as the vegetable.
  const low = [...new Set(MEALS.flatMap((m) => Object.entries(c.taste?.[m] || {}).filter(([, x]) => faded(x, date) <= -1.5).map(([id]) => id)))].map((id) => dishOf(c, id)).filter((d) => d && !(c.never || []).includes(d.id)), count = new Map(); for (const d of low) { const g = fresh(d)[0]; if (g) count.set(g, (count.get(g) || 0) + 1); }
  const veg = [...count].filter(([, n]) => n > 1).map(([g]) => g), less = [...veg.map((g) => ({ id: 'v:' + g, name: label(g) })), ...low.filter((d) => !veg.includes(fresh(d)[0])).map((d) => ({ id: d.id, name: d.name }))].slice(0, 12);
  return { favourites: Object.fromEntries(MEALS.map((m) => [m, fav[m].map((d) => d.name)])), fav, less, never };
}
/** "No, that is wrong": forget what was learned about one dish, or one vegetable ("v:brinjal"). */
export function forget(c, id, meal) {
  for (const m of MEALS) { const t = c.taste?.[m]; if (!t || (meal && m !== meal)) continue;
    for (const k of Object.keys(t)) if (id.startsWith('v:') ? t[k].s < 0 && dishOf(c, k) && fresh(dishOf(c, k))[0] === id.slice(2) : k === id) delete t[k]; }
}

/** After something is fixed for a day, ideas just before it that repeat it are made again. Meals people chose stay. */
export function clearRepeats(c, date) {
  const day0 = c.activeDays?.at(-1) || date;
  for (let i = -3; i <= 3; i++) { const d = addDays(date, i), p = c.plans?.[d]; if (!p || d < day0 || daysBetween(day0, d) > 7) continue;
    const ids = new Set(MEALS.flatMap((m) => (c.plans[date]?.meals?.[m]?.fixed || c.plans[date]?.meals?.[m]?.eaten ? c.plans[date].meals[m].items : []).filter((x) => !STAPLES.includes(x.slot)).map((x) => x.dishId))), meat = [...ids].some((x) => dishOf(c, x)?.ing.some((g) => MEATS.includes(g)));
    let hit = false; for (const m of MEALS) { const x = p.meals[m]; if (x?.status === 'suggested' && !x.touched && x.items.some((y) => ids.has(y.dishId) || (meat && Math.abs(i) <= 1 && dishOf(c, y.dishId)?.ing.some((g) => MEATS.includes(g))))) { delete p.meals[m]; hit = true; } } if (hit) ensurePlan(c, d); }
}
