import crypto from 'node:crypto';
import { BY_ID, REGIONS, ALLERGENS, MEATS, ING_BY_ID, INGREDIENTS, MAYBE_NUTS, ROOTS, label } from './dishes.js';
import * as E from './engine.js';
import { understand, readBack, dishNamed, respell, nearNames } from './understand.js';
import { common, guess, isMeat, meatWords } from './usual.js';
import { BREAD } from './pairs.js';
import { askAI, aiReady, MODEL } from './ai.js';

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const rid = (n = 8) => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; return [...crypto.randomBytes(n)].map((b) => a[b % a.length]).join(''); };
const clean = (s, n = 60) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
class Fail extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const bad = (m) => { throw new Fail(400, m); };
const SLOTS = ['roti', 'rice', 'dal', 'sabzi', 'sabzi2', 'sambar', 'curd', 'salad', 'pickle', 'sweet', 'one'];
// The plate is not asked during setup: a usual one for the kind of food is used until the family says otherwise.
const PLATES = { rds: ['roti', 'dal', 'sabzi'], cds: ['rice', 'dal', 'sabzi'], rcds: ['roti', 'rice', 'dal', 'sabzi'], rs: ['roti', 'sabzi'], css: ['rice', 'sambar', 'sabzi', 'curd'] };
const QUESTIONS = [
  { id: 'usual', text: 'Your usual meal?', options: [['rds', 'Roti, dal, sabzi'], ['cds', 'Rice, dal, sabzi'], ['rcds', 'Roti, rice, dal, sabzi'], ['rs', 'Roti and sabzi'], ['css', 'Rice, sambar, sabzi, curd']], when: (c) => !c.prefs.plates?.lunch && !c.prefs.plates?.dinner },
  { id: 'nonvegFreq', text: 'How often non-veg?', options: [['most', 'Most days'], ['few', '2 to 3 times a week'], ['weekends', 'Weekends'], ['some', 'Once in a while']], when: (c) => !c.prefs.nonvegFreq && ['nonveg', 'mixed', 'egg'].includes(c.prefs.diet) },
  { id: 'weekdayMins', text: 'Time for one dish on a weekday?', options: [[15, '15 min'], [25, '25 min'], [40, '40 min or more']] },
  { id: 'tiffin', text: 'Anyone carry a packed lunch?', options: [[true, 'Yes'], [false, 'No']] },
  { id: 'people', text: 'How many people eat at home?', options: [[2, '1 to 2'], [4, '3 to 4'], [6, '5 or more']] },
  { id: 'sweet', text: 'Something sweet with meals?', options: [['daily', 'Most days'], ['weekends', 'Weekends'], ['never', "We'll add it ourselves"]] },
];
function readPrefs(p = {}, old = {}) {
  const pick = (v, list) => (Array.isArray(v) ? [...new Set(v.filter((x) => list.includes(x)))] : undefined), out = { ...old };
  if (p.regions) out.regions = pick(p.regions, Object.keys(REGIONS));
  if (p.diet !== undefined) { if (!['veg', 'egg', 'nonveg', 'mixed'].includes(p.diet)) bad('Choose what you eat at home'); out.diet = p.diet; }
  if (p.jain !== undefined) out.jain = !!p.jain;
  if (p.meats) out.meats = pick(p.meats, MEATS);
  if (p.vegDays) out.vegDays = pick(p.vegDays, [0, 1, 2, 3, 4, 5, 6]);
  if (p.avoid) out.avoid = pick(p.avoid, [...Object.keys(ALLERGENS), ...INGREDIENTS.map((i) => i.id), 'garlic']);
  if (p.plates) out.plates = { ...out.plates, ...Object.fromEntries(['lunch', 'dinner'].filter((m) => p.plates[m]).map((m) => [m, pick(p.plates[m], SLOTS)])) };
  for (const q of QUESTIONS) if (p[q.id] !== undefined) { if (!q.options.some(([v]) => v === p[q.id])) bad('Choose one of the options'); out[q.id] = p[q.id]; }
  if (p.evening && /^\d\d:\d\d$/.test(p.evening)) out.evening = p.evening;
  if (p.night && /^\d\d:\d\d$/.test(p.night)) out.night = p.night;
  if (!out.regions?.length) bad('Choose at least one type of food'); if (!out.diet) bad('Choose what you eat at home');
  return out;
}

// Spelling in Roman letters differs from home to home: daal and dal, choley and chole, gobi and gobhi are the same.
const fold = (t) => t.toLowerCase().replace(/ph/g, 'f').replace(/w/g, 'v').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/(.)\1+/g, '$1').replace(/ey\b/g, 'e').replace(/y/g, 'i').replace(/i+/g, 'i').replace(/([bdgkptj])h/g, '$1');
const likes = (name, q) => { const n = fold(name); return fold(q).split(/\s+/).filter(Boolean).every((w) => n.includes(w)); };
// Words that say how, not what: "aloo ki sabzi", "rajma chawal".
const FILL = new Set(['ki', 'ke', 'ka', 'vali', 'vala', 'sabzi', 'sabji', 'subzi', 'chaval', 'rice', 'roti', 'drai', 'fri', 'masala', 'kuri', 'curi', 'vit', 'and', 'simple', 'ghar', 'wali'].map((w) => fold(w)));
export function createApi({ store, testClock = false, adminKey = '', ai = { ask: askAI, ready: aiReady } }) {
  const clock = (req) => { const t = testClock && req.headers['x-now']; return t ? new Date(t) : new Date(); };
  const today = (now) => new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10); // India time
  const hits = new Map();
  const limit = (key, max, ms) => { const n = Date.now(), a = (hits.get(key) || []).filter((t) => n - t < ms); if (a.length >= max) throw new Fail(429, 'Too many tries. Please wait a little and try again.'); a.push(n); hits.set(key, a); if (hits.size > 5000) hits.clear(); };
  const log = (c, type, data = {}, now = new Date()) => store.event({ t: now.toISOString(), c: c?.num ?? null, type, ...data });
  const feed = (c, me, text, now) => { c.feedN = (c.feedN || 0) + 1; (c.feed ??= []).push({ n: c.feedN, by: me?.id, who: me?.name || c.assistantName, text, t: now.toISOString() }); c.feed = c.feed.slice(-60); };
  /** Re-checks saved meals after any rule change, and says so when a meal the family had set must change. */
  const recheck = (c, day, now) => { const list = E.sanitize(c, day); for (const g of list) feed(c, null, `${dayWord(g.date, day).replace(/^./, (x) => x.toUpperCase())}'s ${g.meal} no longer fits your food rules, so there is a new idea`, now); return list; };
  /** The first person names themselves when they invite others. What they did before gets the name too. */
  const rename = (c, me, name) => { const old = me.name; me.name = name; if (old) return; for (const p of Object.values(c.plans)) { for (const x of Object.values(p.meals)) if (x.by === '') x.by = name; for (const x of p.suggestions) if (x.who === '') x.who = name; for (const t of Object.values(p.tasks || {})) if (t.by === '') t.by = name; } };
  const phase = (c) => { const n = c.activeDays.length; return n <= 3 ? 'asking' : n <= 7 ? 'checking' : n <= 10 ? 'sure' : 'brief'; };
  // "Tonight" is only right the evening before; for Saturday's chole seen on Wednesday it is Friday night.
  const hourOf = (now) => new Date(now.getTime() + 198e5).getUTCHours();
  const prepText = (t, date, day, now, meal) => { if (now && t && date === day && /tonight|overnight/.test(t)) { const h = hourOf(now); if ({ breakfast: h >= 11, lunch: h >= 16, dinner: h >= 23 }[meal]) return null; if (meal === 'dinner' && h < 11 && /^Soak/.test(t)) return t.replace(/ tonight.*/, ' this morning'); } const n = date && day ? E.daysBetween(day, date) : 1; return t && n <= 0 && /tonight|overnight/.test(t) ? 'Only if it is already soaked or ready' : t && n > 1 ? t.replace(/\btonight\b/, n === 2 ? 'tomorrow night' : `on ${dayWord(E.addDays(date, -1), day)} night`) : t; };
  const noteFor = (c, d) => { const a = c.prefs.avoid || [], nut = a.some((x) => ['nuts', 'peanut', 'cashew', 'almond'].includes(x)); return [E.noOnion(c) && !c.prefs.jain && d.onion === 'opt' && 'Make without onion and garlic', nut && MAYBE_NUTS.has(d.id) && (/chutney|dosa|idli|uttapam|appam|vada/i.test(d.name) ? 'Check the chutney has no nuts' : 'Make without nuts')].filter(Boolean).join('. '); };
  const meaty = (d) => !!d && d.ing.some((i) => MEATS.includes(i));
  const itemView = (c, i, date, day, now, meal) => { const d = E.dishOf(c, i.dishId); return { slot: i.slot, dishId: i.dishId, meat: meaty(d), out: i.leftover ? [] : d.ing.filter((g) => E.isOut(c, g, date) && !c.plans?.[date]?.tasks?.['get:' + g]?.done).map((g) => label(g)), name: i.leftover ? `Leftover ${d.name.toLowerCase()}` : d.name, mins: i.leftover ? 5 : d.mins, why: i.why || (c.usual && !i.leftover && !['roti', 'rice', 'curd', 'salad', 'pickle', 'sweet'].includes(i.slot) && !E.MEALS.some((m) => c.usual[m]?.includes(d.id) || c.taste?.[m]?.[d.id]) ? 'new idea' : ''), prep: i.leftover || c.plans?.[date]?.ready?.includes(d.id) ? null : prepText(d.prep, date, day, now, meal), note: noteFor(c, d) }; };
  const planView = (c, date, day, me, now) => { const p = E.ensurePlan(c, date); return { date, meals: Object.fromEntries(E.MEALS.map((m) => { const x = p.meals[m]; return [m, { status: x.status, ...(x.status === 'skip' && x.sorted ? { sorted: true } : {}), by: x.by || '', canUndo: !!x.prev, choices: E.choices(c, m, date).map((o) => ({ ...optView(c, o, date, day), notes: [...new Set(o.items.map((i) => itemView(c, i, date, day, now, m).note).filter(Boolean))], need: [...new Set(o.items.flatMap((i) => itemView(c, i, date, day, now, m).out))] })), items: ['out', 'skip'].includes(x.status) ? [] : x.items.map((i) => itemView(c, i, date, day, now, m)) }]; })), suggestions: p.suggestions.filter((s) => s.status === 'open').map((s) => ({ id: s.id, meal: s.meal, dishIds: s.dishIds, name: s.dishIds.map((i) => E.dishOf(c, i)?.name).filter(Boolean).join(' and '), who: s.who, mine: s.by === me?.id, by: s.by })), tasks: E.tasksFor(c, date).map((t) => ({ ...t, text: prepText(t.text, date, day, now, t.meal) })).filter((t) => t.text) }; };
  // ---- The home's own dishes: told in setup, in the first days' questions, or in Our home. ----
  const clip = (d) => ({ id: d.id, name: d.name, meat: meaty(d) });
  /** A typed name becomes a dish we know, or a new one with what its name tells us. `open`: foods to ask about before it can be planned. */
  function resolve(c, text, meal, again = false) {
    let name = clean(String(text ?? '').replace(/<[^<>]*>/g, ' '), 200); if (name.length < 2 || !/\p{L}{2}/u.test(name)) return [];
    if (name.length > 40) return [{ name: name.slice(0, 24).trim() + '…', problem: 'This is too long. Type only the name of the dish' }];
    // "chiken curry" is chicken curry. A new dish keeps the name as typed, but what is in it is read from the corrected words.
    if (!again && !dishNamed(c, name)) { const t = tidy(c, name, meal); if (t !== name.toLowerCase()) { const r = resolve(c, t, meal, true); if (r.length && r.every((x) => x.id)) return r.map((x) => ({ ...x, was: name })); const plain = meatWords(respell(name)); if (plain !== name.toLowerCase()) { const x = resolve(c, plain, meal, true); return x.map((y) => ({ ...y, was: name })); } } }
    if (!again && !dishNamed(c, name) && !E.allDishes(c).some((d) => fold(d.name) === fold(name)) && !dishesIn(c, name, meal).length) { const meat = guess(name, meal).ing.some((i) => MEATS.includes(i)); for (const t of nearNames(c, name)) { const r = resolve(c, t, meal, true); if (r.length && r.every((x) => x.id) && (!meat || r.some((x) => x.meat))) return r.map((x) => ({ ...x, was: name })); } }
    let id = dishNamed(c, name) || E.allDishes(c).find((d) => fold(d.name) === fold(name))?.id;
    let ids = id ? [id] : [];
    if (!id) ids = dishesIn(c, name, meal);
    if (ids.length) return [...new Set(ids)].map((i) => { const d = E.dishOf(c, i); return { ...clip(d), problem: E.blocked(c, d, c.nameDay) || '' }; });
    const g = guess(name, meal), rules = [...(c.prefs.avoid || []), ...(c.prefs.jain ? ['jain'] : [])], d = { id: '', name: name.replace(/^./, (x) => x.toUpperCase()), ing: g.ing, onion: null };
    return [{ name: d.name, fresh: true, meat: meaty(d), problem: E.blocked(c, d, c.nameDay) || '', open: rules.filter((a) => !g.ing.some((i) => (ALLERGENS[a] || [a]).includes(i))).map((a) => ({ id: a, name: a === 'jain' ? 'Onion, garlic or roots' : label(a) })) }];
  }
  function dishesIn(c, name, meal) { const u = understand(c, name + ' banana hai', { today: '2026-01-01', date: '2026-01-02', meal, pending: [] }); if (!u.missed.length && !u.fixed.length) return u.cards.filter((k) => k.kind === 'suggest' && k.dishId && fold(name).split(/\s+/).filter((w) => !FILL.has(w)).every((w) => [E.dishOf(c, k.dishId).name, ...E.dishOf(c, k.dishId).ing.filter((i) => ING_BY_ID[i]?.fresh && !['tomato', 'onion', 'curd', 'coconut'].includes(i)).slice(0, 1).flatMap((i) => ING_BY_ID[i].names || [])].some((n) => fold(n).split(/\s+/).some((y) => y === w || (w.length > 3 && (y.startsWith(w.slice(0, -1)) || (w.startsWith(y) && y.length > 3))))))).map((k) => k.dishId); return []; }
  function tidy(c, name, meal) { let t = meatWords(respell(name)); const u = understand(c, name + ' banana hai', { today: '2026-01-01', date: '2026-01-02', meal, pending: [] }); for (const [a, b] of u.fixed) t = t.replace(a, b); return t; }
  /** Dishes sent by the app: known ids, or new names (with the foods the family was asked about). Returns dishes that suit the home. */
  function take(c, list, meal) {
    const out = [];
    for (const x of (Array.isArray(list) ? list : []).slice(0, 60)) {
      let d = typeof x === 'string' ? E.dishOf(c, x) : null;
      if (!d && x && typeof x === 'object') { const name = clean(x.name, 40); if (name.length < 2) continue; const r = resolve(c, name, meal), id = r.length === 1 && r[0].id; d = id ? E.dishOf(c, id) : E.allDishes(c).find((y) => y.name.toLowerCase() === name.toLowerCase());
        if (!d && (c.customDishes || []).length < 200) { const g = guess(name, meal), has = (Array.isArray(x.has) ? x.has : []).flatMap((a) => (Object.hasOwn(ALLERGENS, a) ? ALLERGENS[a].slice(0, 1) : ING_BY_ID[a] ? [a] : [])); d = { id: 'c-' + rid(6), name: name.replace(/^./, (y) => y.toUpperCase()), slot: g.slot, meals: meal === 'breakfast' ? ['breakfast'] : ['lunch', 'dinner'], regions: ['*'], ing: [...new Set([...g.ing, ...has])], mins: 25, gravy: false, heavy: false, onion: null, tiffin: false, usesLeftover: null, prep: null, custom: true, asked: (Array.isArray(x.asked) ? x.asked : []).filter((a) => typeof a === 'string').slice(0, 30) }; (c.customDishes ??= []).push(d); } }
      if (d && !d.forgot && !E.blocked(c, d) && !out.includes(d)) out.push(d);
    }
    return out;
  }
  function setUsual(c, usual, day) {
    const was = c.usual || {}; c.usual = { ...was };
    for (const m of E.MEALS) { if (!Array.isArray(usual?.[m])) continue; const ids = take(c, usual[m], m).map((d) => d.id), old = was[m] || [];
      for (const i of ids) if (!old.includes(i)) { c.never = c.never.filter((x) => x !== i); E.learn(c, m, i, 2, day); } c.usual[m] = ids; }
    for (const i of new Set(E.MEALS.flatMap((m) => was[m] || []))) { for (const m of E.MEALS) if (was[m]?.includes(i) && !c.usual[m]?.includes(i)) E.forget(c, i, E.MEALS.some((y) => c.usual[y]?.includes(i)) ? m : undefined); }
  }
  const addUsual = (c, m, d) => { if (!c.usual || ['roti', 'rice', 'curd', 'salad', 'pickle'].includes(d.slot)) return; const l = (c.usual[m] ??= []); if (!l.includes(d.id)) l.push(d.id); };
  /** Puts exactly these dishes on a day, with roti or rice where the food needs it. Nothing of ours is added. */
  function fix(c, me, date, m, list, day, amount) {
    const p = ((c.plans ??= {})[date] ??= { meals: {}, suggestions: [], tasks: {} }), x = (p.meals[m] ??= { items: [], status: 'suggested' }), prev = snap(x); p.date = date;
    x.items = (['out', 'skip'].includes(x.status) ? [] : x.items).filter((i) => ['roti', 'rice'].includes(i.slot) && !i.leftover); if (!x.items.length && m !== 'breakfast') { const s = E.plateFor(c, m, date).find((y) => ['roti', 'rice'].includes(y)) || 'roti'; x.items = [{ slot: s, dishId: s, why: '' }]; }
    const L = [...list].sort((a, b) => ['one', 'nonvegone', 'breakfast'].includes(b.slot) - ['one', 'nonvegone', 'breakfast'].includes(a.slot)), side = L.filter((d) => ['roti', 'rice'].includes(d.slot)); L.forEach((d, i) => putDish(c, p, m, d, L.slice(0, i).map((y) => y.id)));
    const goes = L.map((d) => BREAD[d.id]).find(Boolean)?.find((i) => ['roti', 'rice'].includes(i)); if (goes && !side.length) for (const i of x.items) if (['roti', 'rice'].includes(i.slot) && !BREAD[L.find((d) => BREAD[d.id]).id].includes(i.dishId) || (i.dishId === 'roti' && goes === 'rice')) Object.assign(i, { slot: goes, dishId: goes }); // kadhi and rajma go with rice
    if (side.length) x.items = x.items.filter((i) => !['roti', 'rice'].includes(i.slot) || side.some((d) => d.id === i.dishId));
    x.prev = prev; x.status = 'accepted'; x.touched = true; x.by = me.name; delete x.eaten; list.forEach((d) => E.learn(c, m, d.id, amount, day)); prev.learned = Object.fromEntries(list.map((d) => [d.id, amount]));
  }
  // ---- First three days: we ask before we suggest. One question at a time, by the time of day. ----
  const DUE = { breakfast: 9, lunch: 13, dinner: 20 };
  function askCard(c, day, now) {
    if (!c.ask) return c.usual || c.asks?.more ? null : { kind: 'more' }; // a home from before this was asked
    const n = c.activeDays.length, a = c.asks?.[day] || {}, h = hourOf(now);
    if (E.asking(c)) {
      const last = [...E.MEALS].reverse().find((x) => h >= DUE[x]), m = a.stop > h || h < 4 || (c.asks?.skips || 0) >= 3 || !last || a[last] ? null : last; // only the meal just gone, never a pile of old ones; three skips and we stop asking
      if (m) { const x = c.plans?.[day]?.meals?.[m]; return { kind: 'ate', meal: m, planned: x?.status === 'accepted' ? x.items.filter((i) => !['roti', 'rice', 'curd', 'salad', 'pickle'].includes(i.slot)).map((i) => E.dishOf(c, i.dishId)?.name).filter(Boolean).join(' and ') || null : null }; }
      const t = c.plans?.[E.addDays(day, 1)]; if (!a.plan && (n === 1 || h >= 12) && E.MEALS.every((x) => !t?.meals?.[x] || (t.meals[x].status === 'suggested' && !t.meals[x].touched))) return { kind: 'plan' };
      return null;
    }
    if (n >= 5 && !c.asks?.more) return { kind: 'more' };
    return null;
  }
  const usualView = (c) => Object.fromEntries(E.MEALS.map((m) => [m, (c.usual?.[m] || []).map((i) => E.dishOf(c, i)).filter((d) => d && !d.forgot && !E.blocked(c, d)).map(clip)]));
  function question(c, day) {
    if (E.asking(c)) return null; // the first days have their own questions
    if (c.qPausedUntil && day < c.qPausedUntil) return null;
    if (c.activeDays.length < 2 || c.qLast === day || c.asks?.ahead === day || c.asks?.more === day) return null;
    const q = QUESTIONS.find((x) => !(x.id in (c.answered || {})) && !(c.skipped?.[x.id] && E.daysBetween(c.skipped[x.id], day) < 6) && (!x.when || x.when(c)));
    return q ? { id: q.id, text: q.text, options: q.options } : null;
  }
  function view(c, me, date, now) {
    const day = today(now), n = c.activeDays.reduce((s, d, i, l) => s + (i ? Math.min(2, E.daysBetween(l[i - 1], d)) : 1), 0); // one missed day still counts as a day
    const ask = askCard(c, day, now), fixed = Object.entries(c.plans || {}).filter(([d]) => d >= day && E.daysBetween(day, d) <= 34).flatMap(([d, p]) => E.MEALS.filter((m) => p.meals?.[m] && (p.meals[m].fixed || ['out', 'accepted'].includes(p.meals[m].status))).map((m) => ({ date: d, meal: m, out: p.meals[m].status === 'out', names: p.meals[m].status === 'out' ? [] : p.meals[m].items.map((i) => E.dishOf(c, i.dishId)?.name).filter(Boolean) }))).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const y = c.plans?.[day], madeAsk = !E.asking(c) && y && !y.madeAsked && c.activeDays.length >= 2 && c.activeDays.length % 2 ? E.MEALS.filter((m) => y.meals[m]?.status === 'accepted' && hourOf(now) >= { breakfast: 11, lunch: 15, dinner: 20 }[m]).slice(-1)[0] : null; // one small card a day at most, and only about a meal that is over
    return { taught: [...(c.customDishes || []).filter((d) => !d.forgot).map((d) => ({ word: d.name, what: E.blocked(c, d) || 'A dish you make' })), ...Object.entries(c.words || {}).map(([w, v]) => ({ word: w, what: v.skip ? 'Ignored' : `Means ${v.say}` }))], today: day, assistantName: c.assistantName, code: c.code, me: { id: me.id, name: me.name, owner: me.id === c.owner }, members: c.members.map((m) => ({ id: m.id, name: m.name })), prefs: c.prefs,
      plan: planView(c, date, day, me, now), finished: Object.keys(c.out || {}).filter((i) => E.isOut(c, i, day)).map((i) => label(i)), kitchen: c.kitchen.filter((k) => (k.state === 'leftover' ? E.daysBetween(k.cooked || k.day, day) <= 2 : E.usable(k, day)) && !((k.state !== 'whole' || k.soon || MEATS.includes(k.ing)) && E.spent(c, k, E.addDays(day, 1), true))).map((k) => ({ id: k.id, name: k.dishId ? E.dishOf(c, k.dishId)?.name : label(k.ing), state: k.state, soon: !!k.soon, amount: k.amount || '', cooked: k.cooked || null, usable: E.usable(k, date), old: k.state === 'leftover' && !!k.cooked && E.daysBetween(k.cooked, day) >= 2 })),
      phase: phase(c), dayCount: Math.max(1, n), summaryDue: n >= 10 && !c.summaryOk, ask, asking: E.asking(c), usual: usualView(c), fixed, question: (ask && c.ask) || madeAsk || (y?.madeAsked && c.activeDays.length % 2) ? null : question(c, day), madeAsk: madeAsk ? { date: day, meal: madeAsk, name: y.meals[madeAsk].items.map((i) => E.dishOf(c, i.dishId)?.name).filter(Boolean).slice(0, 2).join(' and ') } : null, feedN: c.feedN || 0, ai: aiReady() };
  }
  const toDate = (d, day) => { if (!/^\d{4}-\d\d-\d\d$/.test(d || '')) return E.addDays(day, 1); const n = E.daysBetween(day, d); if (Number.isNaN(n) || n < 0 || n > 7) bad('Choose a day within the next week'); return d; };
  const mealName = (m) => (E.MEALS.includes(m) ? m : bad('Choose breakfast, lunch or dinner'));
  const dayWord = (d, day) => { const n = E.daysBetween(day, d); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][E.dow(d)]; };
  const snap = (x) => ({ items: structuredClone(x.items), status: x.status, by: x.by, touched: x.touched, ...(x.prev ? { prev: trim(x.prev, 4) } : {}) });
  const trim = (x, n) => { const y = structuredClone(x); let z = y; while (z.prev && --n > 0) z = z.prev; delete z.prev; return y; }; // undo goes back up to 5 steps
  function putDish(c, plan, meal, dish, keep = []) {
    const m = plan.meals[meal]; let slot = dish.slot === 'nonvegone' ? 'one' : dish.slot;
    if (['out', 'skip'].includes(m.status)) m.items = [];
    const item = { slot, dishId: dish.id, why: '' };
    if (slot === 'one' || slot === 'breakfast' || meal === 'breakfast') { m.items = [...m.items.filter((i) => keep.includes(i.dishId)), item, ...(meal === 'breakfast' ? [] : m.items.filter((i) => ['curd', 'salad', 'pickle', 'sweet'].includes(i.slot)))]; if (c.prefs.diet === 'mixed' && dish.ing.some((i) => MEATS.includes(i))) { const v = E.candidates(c, meal, meal === 'breakfast' ? 'breakfast' : 'one', plan.date || '', { items: m.items }).find((x) => !x.dish.ing.some((i) => MEATS.includes(i))); if (v) m.items.push({ slot: meal === 'breakfast' ? 'breakfast' : 'one', dishId: v.dish.id, why: 'veg choice' }); } return; }
    m.items = m.items.filter((i) => keep.includes(i.dishId) || (i.slot !== 'one' && i.slot !== 'breakfast'));
    const at = m.items.findIndex((i) => i.slot === slot && !i.leftover && !keep.includes(i.dishId)); if (at >= 0) m.items[at] = item; else m.items.push(item);
    if (dish.ing.includes('curd') && slot === 'dal') m.items = m.items.filter((i) => i.slot !== 'curd');
    if (!m.items.some((i) => ['roti', 'rice', 'one', 'breakfast'].includes(i.slot)) && !['sweet', 'curd', 'salad', 'pickle'].includes(slot)) m.items.push({ slot: 'roti', dishId: 'roti', why: '' });
    m.items = E.settle(c, meal, plan.date, m.items, [...keep, dish.id]).filter((i) => { const d = E.dishOf(c, i.dishId); return d && !E.blocked(c, d, plan.date); });
  }
  const mainMeal = (dish, meal) => meal || (dish.meals.includes('dinner') ? 'dinner' : dish.meals[0]);
  function cardView(c, k, date) {
    if (k.kind === 'kitchen') { const a = (c.prefs.avoid || []).some((x) => (ALLERGENS[x] || [x]).includes(k.ing)); return { ...k, text: k.dishId ? E.dishOf(c, k.dishId).name : label(k.ing), note: a ? "Your home avoids this, so I won't use it" : '' }; }
    if (k.kind === 'notnow') return { ...k, text: k.dishId ? E.dishOf(c, k.dishId).name : label(k.ing) };
    if (k.kind === 'gone' || k.kind === 'avoid') return { ...k, text: label(k.ing) };
    if (k.kind === 'status') return { ...k, text: k.status === 'out' ? 'Eating out' : 'Not cooking' };
    const d = k.dishId ? E.dishOf(c, k.dishId) : { name: k.name, ing: k.ingredients || [], onion: null };
    return { ...k, text: d.name, note: k.kind === 'suggest' && !k.dishId ? "New to me. I don't know what's in it, so check it suits everyone" : '', problem: k.kind === 'suggest' || k.like ? E.blocked(c, { ...d, id: k.dishId || '' }, k.date || date) : null, prep: d.prep || null };
  }
  const VOICE = { blocked: 'ये आपके घर के खाने के नियम में नहीं आता। वजह स्क्रीन पर लिखी है।', noted: 'ठीक है, ध्यान रखा जाएगा। एक बार देख लीजिए।', ok: 'ठीक है। एक बार देख लीजिए, सही है?', opts: 'ये कुछ आइडियाज़ हैं। कौन सा अच्छा लगा?', none: 'माफ़ कीजिए, ठीक से समझ नहीं आया। एक बार फिर बोलेंगे?', when: 'ये खाना कब बना था, आज या कल?' };
  // The AI's list in the app's own card form, and back again for the next message.
  const KIND = { kitchen: 'home', gone: 'finished', suggest: 'want', notnow: 'not_now', avoid: 'never' };
  function forAI(cards, day) { return cards.map((k) => ({ kind: k.kind === 'taste' ? (k.like ? 'like' : 'never') : k.kind === 'status' ? (k.status === 'out' ? 'out' : 'not_cooking') : KIND[k.kind], id: k.dishId || k.ing || null, name: k.name || '', state: k.state || null, cooked: k.state !== 'leftover' ? null : !k.cooked ? 'unknown' : ['today', 'yesterday'][E.daysBetween(k.cooked, day)] || 'older', meal: k.meal || null, date: k.date || null })); }
  function fromAI(c, items, date, day, lost = []) {
    const cards = new Map(), cookedOn = { today: day, yesterday: E.addDays(day, -1), older: E.addDays(day, -2) }, put = (k) => cards.set([k.kind, k.dishId || k.ing || k.name || '', ['status', 'suggest', 'notnow'].includes(k.kind) ? k.date + (k.meal || '') : '', k.state || ''].join(':'), k);
    for (const x of items.slice(0, 40)) {
      let dt = date; try { dt = toDate(x.date, day); } catch {}
      if (x.id && !ING_BY_ID[x.id] && !Object.hasOwn(ALLERGENS, x.id) && !E.dishOf(c, x.id)) x.id = dishNamed(c, x.name) || dishNamed(c, x.id.replace(/-/g, ' ')); // a near miss on the id: go by the name
      else if (!x.id && x.kind !== 'never') x.id = dishNamed(c, x.name);
      const dish = x.id && E.dishOf(c, x.id), ing = x.id && ING_BY_ID[x.id] ? x.id : null, group = x.id && Object.hasOwn(ALLERGENS, x.id), left = x.state === 'leftover', cookedDish = dish && (left || !ing), what = cookedDish ? { ing: dish.id, dishId: dish.id } : { ing };
      if (x.kind === 'home' && (dish || ing)) put({ kind: 'kitchen', ...what, state: cookedDish && !ing ? 'leftover' : x.state || 'whole', cooked: left || !ing ? cookedOn[x.cooked] || null : null });
      else if (x.kind === 'finished' && ing) put({ kind: 'gone', ing });
      else if (x.kind === 'never' && (group || ing)) put({ kind: 'avoid', ing: x.id });
      else if (['never', 'like'].includes(x.kind) && dish) put({ kind: 'taste', dishId: dish.id, like: x.kind === 'like', meal: x.meal });
      else if (x.kind === 'not_now' && (dish || ing)) put({ kind: 'notnow', ...(dish && !ing ? { dishId: dish.id } : { ing }), meal: x.meal, date: dt });
      else if (x.kind === 'want' && dish) put({ kind: 'suggest', dishId: dish.id, meal: x.meal, date: dt });
      else if (x.kind === 'want' && clean(x.name, 40)) put({ kind: 'suggest', name: clean(x.name, 40), slot: x.newDish?.slot || 'one', ingredients: (x.newDish?.ingredients || []).filter((i) => ING_BY_ID[i]), meal: x.meal, date: dt });
      else if (x.kind === 'out' && !x.meal) put({ kind: 'status', meal: 'dinner', date: dt, status: 'out' }); // no meal said: shown as dinner, and the reply asks
      else if (['out', 'not_cooking'].includes(x.kind) && x.meal) put({ kind: 'status', meal: x.meal, date: dt, status: x.kind === 'out' ? 'out' : 'skip' });
      else if (clean(x.name || x.id, 30)) lost.push(clean(x.name || x.id, 30)); // heard, but not something the app knows: say so
    }
    return [...cards.values()];
  }
  function withKitchen(c, cards, day) {
    const t = structuredClone(c); applyKitchen(t, cards, day);
    for (const k of cards) { if (k?.kind === 'avoid' && (ING_BY_ID[k.ing] || Object.hasOwn(ALLERGENS, k.ing))) t.prefs.avoid = [...(t.prefs.avoid || []), k.ing]; if (k?.kind === 'taste' && !k.like && k.dishId) t.never.push(k.dishId); if (k?.kind === 'notnow' && /^\d{4}-\d\d-\d\d$/.test(k.date || '')) (((t.plans[k.date] ??= { meals: {}, suggestions: [], tasks: {} }).skip) ??= {})[k.dishId || k.ing] = 'You'; }
    return t;
  }
  function applyKitchen(c, cards, day) {
    for (const k of cards) { if (!k) continue;
      if (k.kind === 'gone' && ING_BY_ID[k.ing]) (c.out ??= {})[k.ing] = day;
      if (k.kind === 'kitchen' && c.out && k.state !== 'leftover') delete c.out[k.ing];
      if (k.kind === 'gone') { c.kitchen = c.kitchen.filter((x) => x.ing !== k.ing); for (const [d, p] of Object.entries(c.plans || {})) if (d >= day) for (const m of Object.values(p.meals)) if (m.status === 'suggested') m.items = m.items.filter((i) => !['curd', 'salad', 'pickle', 'sweet'].includes(i.slot) || !E.dishOf(c, i.dishId)?.ing.includes(k.ing)); }
      if (k.kind === 'kitchen') { if (!(ING_BY_ID[k.ing] || E.dishOf(c, k.dishId))) continue; c.kitchen = c.kitchen.filter((x) => !(x.ing === k.ing && (x.state === 'leftover') === (k.state === 'leftover'))); c.kitchen.push({ id: rid(6), ing: k.dishId ? k.dishId : k.ing, dishId: k.dishId && E.dishOf(c, k.dishId) ? k.dishId : undefined, state: ['whole', 'cut', 'leftover'].includes(k.state) ? k.state : 'whole', amount: clean(k.amount, 20), ...(k.soon === true ? { soon: true } : {}), cooked: k.state === 'leftover' && /^\d{4}-\d\d-\d\d$/.test(k.cooked || '') ? k.cooked : null, day }); }
    }
  }
  const optView = (c, o, date, day) => ({ meal: o.meal, date, meat: o.items.some((i) => itemView(c, i).meat), dishIds: o.items.map((i) => ({ slot: i.slot, dishId: i.dishId, leftover: !!i.leftover })), names: o.items.map((i) => itemView(c, i).name), why: o.why || o.items.map((i) => i.why).find(Boolean) || '', mins: Math.max(...o.items.map((i) => itemView(c, i).mins)), prep: [...new Set(o.items.map((i) => itemView(c, i, date, day).prep).filter(Boolean))] });

  // Dish and allergy details can improve with an update, so re-check every saved plan once at start.
  { const now = new Date(), day = today(now); for (const c of store.all()) { const n = JSON.stringify(c.plans); recheck(c, day, now); if (JSON.stringify(c.plans) !== n) store.save(c); } }

  const R = {
    'POST /circle': ({ body, now, ip }) => {
      limit('new' + ip, 200, 3600e3); const name = clean(body.name, 24), day = today(now), token = crypto.randomBytes(24).toString('base64url');
      const me = { id: rid(6), name, token: sha(token) };
      const c = { id: crypto.randomUUID(), num: store.nextNum(), code: rid(8), owner: me.id, created: now.toISOString(), assistantName: clean(body.assistantName, 20) || 'Tadka', members: [me], prefs: readPrefs(body.prefs), kitchen: [], taste: {}, never: [], customDishes: [], plans: {}, activeDays: [day], answered: {} };
      if (body.usual && typeof body.usual === 'object') { c.ask = true; setUsual(c, body.usual, day); }
      E.ensurePlan(c, E.addDays(day, 1)); store.save(c); log(c, 'circle_created', { regions: c.prefs.regions.join('') }, now);
      return { token, ...view(c, me, E.addDays(day, 1), now) };
    },
    // Setup asks "What do you usually make?" before the home exists, so these two need no sign-in and keep nothing.
    'POST /dishlist': ({ body, ip }) => { limit('list' + ip, 300, 3600e3); const c = { prefs: readPrefs(body.prefs), never: [] }; return Object.fromEntries(E.MEALS.map((m) => [m, common(c.prefs.regions, m, (d) => !E.blocked(c, d))])); },
    'POST /name': ({ body, ip }) => { limit('name' + ip, 600, 3600e3); const c = { prefs: readPrefs(body.prefs), never: [], customDishes: [], plans: {}, kitchen: [], taste: {}, nameDay: /^\d{4}-\d\d-\d\d$/.test(body.on) ? body.on : undefined }, m = mealName(body.meal); const parts = clean(String(body.text ?? '').replace(/<[^<>]*>/g, ' '), 300).split(/[,;\n]|\band\b|\baur\b|\+/i).map((x) => x.trim()).filter(Boolean).slice(0, 12), long = parts.some((x) => x.length > 40); return { list: long ? resolve(c, parts.find((x) => x.length > 40), m) : parts.flatMap((x) => resolve(c, x, m)) }; },
    'POST /usual': ({ c, me, body, date, now, day }) => {
      setUsual(c, body.usual, day); (c.asks ??= {}).more = day; feed(c, me, `${me.name} updated the dishes you make`, now); for (const d of Object.keys(c.plans)) if (d > day) E.refreshOpen(c, d); log(c, 'usual', { n: E.MEALS.reduce((n, m) => n + (c.usual[m]?.length || 0), 0) }, now); store.save(c); return view(c, me, date, now);
    },
    // "What was lunch today?" Real meals, so they teach the most.
    'POST /ate': ({ c, me, body, date, now, day }) => {
      const m = mealName(body.meal), a = ((c.asks ??= {})[day] ??= {}), p = E.ensurePlan(c, day), x = p.meals[m]; for (const d of Object.keys(c.asks)) if (/^\d/.test(d) && E.daysBetween(d, day) > 3) delete c.asks[d];
      a[m] = 1;
      if (body.skip) { const h = hourOf(now), next = Object.values(DUE).find((t) => t > h) || 24; a.stop = next; c.asks.skips = (c.asks.skips || 0) + 1; } // a skip means "not now": quiet until the next meal
      else if (body.out) { setStatus(c, me, day, m, 'out', now); }
      else if (body.yes && x.status === 'accepted') { x.items.forEach((i) => E.learn(c, m, i.dishId, 1, day)); x.eaten = true; }
      else { const list = take(c, body.dishes, m); if (!list.length) bad('Tap a dish, or type its name'); fix(c, me, day, m, list, day, 2); x.eaten = true; for (const d of list) addUsual(c, m, d); E.clearRepeats(c, day); }
      log(c, 'ate', { meal: m, how: body.skip ? 'skip' : body.out ? 'out' : body.yes ? 'yes' : 'told' }, now); store.save(c); return view(c, me, date, now);
    },
    'POST /undoOut': ({ c, me, body, date, now, day }) => { const p = E.ensurePlan(c, date); for (const m of E.MEALS) { const x = p.meals[m]; if (x?.status === 'out' && (!Array.isArray(body.meals) || body.meals.includes(m))) { const old = x.prev; if (old?.items?.length && !['out', 'skip'].includes(old.status)) { delete x.prev; delete x.fixed; Object.assign(x, old); } else delete p.meals[m]; } } E.ensurePlan(c, date); log(c, 'undo', {}, now); store.save(c); return view(c, me, date, now); },
    'POST /asked': ({ c, me, body, date, now, day }) => { const a = (c.asks ??= {}); if (body.kind === 'plan') (a[day] ??= {}).plan = 1; else if (['ahead', 'more'].includes(body.kind)) a[body.kind] = day; else bad('Unknown question'); log(c, 'asked', { kind: body.kind }, now); store.save(c); return view(c, me, date, now); },
    // The calendar, and "What are you planning for tomorrow?": the family's own word for a day, up to 4 weeks ahead.
    'POST /plan': ({ c, me, body, date, now, day }) => {
      const on = String(body.on || ''), n = /^\d{4}-\d\d-\d\d$/.test(on) ? E.daysBetween(day, on) : -1; if (!(n >= 0 && n <= 28)) bad('Choose a day in the next 4 weeks');
      const said = []; if (n <= 7) E.ensurePlan(c, on); if (body.asked) ((c.asks ??= {})[day] ??= {}).plan = 1;
      for (const m of E.MEALS) { const v = body.meals?.[m]; if (!v || typeof v !== 'object') continue; const p = ((c.plans ??= {})[on] ??= { meals: {}, suggestions: [], tasks: {} });
        if (v.clear) { if (p.meals[m]) { for (const [id, a] of Object.entries(p.meals[m].prev?.learned || {})) E.learn(c, m, id, -a, day); delete p.meals[m]; said.push(`${m} is open again`); } continue; }
        if (v.out) { if (!p.meals[m]) p.meals[m] = { items: [], status: 'suggested' }; const x = p.meals[m]; if (x.status !== 'out') { x.prev = snap(x); x.status = 'out'; x.by = me.name; } x.fixed = true; said.push(`${m} out`); continue; }
        const list = take(c, v.dishes, m), no = (Array.isArray(v.dishes) ? v.dishes : []).length && !list.length; if (no) bad("That dish doesn't fit your home's food rules"); if (!list.length) continue;
        for (const d of list) { const why = E.blocked(c, d, on); if (why) bad(`${d.name}: ${why.replace(/^(Has|Usually|You)\b/, (y) => y.toLowerCase())}.`); } fix(c, me, on, m, list, day, body.asked ? 2.5 : 1); p.meals[m].fixed = true; if (body.asked) for (const d of list) addUsual(c, m, d); /* one special Sunday is not a habit */ said.push(`${m}: ${list.map((d) => d.name).join(', ')}`); }
      if (said.length) { E.clearRepeats(c, on); if (n <= 7) E.ensurePlan(c, on); feed(c, me, `${me.name} planned ${n > 7 ? on.slice(8) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+on.slice(5, 7) - 1] : dayWord(on, day)}. ${said.join('. ')}`, now); }
      log(c, 'plan', { days: n, meals: said.length }, now); store.save(c); return view(c, me, date, now);
    },
    'POST /join': ({ body, now, ip }) => {
      limit('join' + ip, 60, 600e3); const c = store.byCode(clean(body.code, 12).toUpperCase()); if (!c) throw new Fail(404, "That code didn't match a family circle. Check it and try again.");
      if (c.members.length >= 5) throw new Fail(409, 'This circle already has 5 people.');
      const name = clean(body.name, 24) || bad('Tell us your name'), token = crypto.randomBytes(24).toString('base64url'), me = { id: rid(6), name, token: sha(token) };
      c.members.push(me); feed(c, me, `${name} joined the circle`, now); store.save(c); log(c, 'joined', { size: c.members.length }, now);
      return { token, ...view(c, me, E.addDays(today(now), 1), now) };
    },
    'GET /invite': ({ q, ip }) => { limit('inv' + ip, 60, 600e3); const c = store.byCode(clean(q.get('code'), 12).toUpperCase()); if (!c) throw new Fail(404, "That code didn't match a family circle."); return { from: c.members.find((m) => m.id === c.owner)?.name || c.members[0].name, assistantName: c.assistantName }; },
    'GET /state': ({ c, me, q, date, now, day }) => { if (q.get('date') === 'auto' && hourOf(now) >= 4 && hourOf(now) < 11 && c.plans?.[day] && c.activeDays.length > 1) date = day; /* in the morning, today comes first */ const v = view(c, me, date, now); store.save(c); return v; },
    'POST /talk': async ({ c, me, body, date, now, day }) => {
      const text = clean(body.text, 1200); if (!text) bad('Say or type something first'); limit('talk' + me.id, 80, 3600e3);
      const meal = E.MEALS.includes(body.meal) ? body.meal : null, step = ['home', 'gone', 'wish'].includes(body.asked) ? body.asked : null; let cards, reply, voice, opts = [], used = 'rules', when = date, wantMeal = meal, hint = null, wish = null, fixed = [], missed = []; const pending = (Array.isArray(body.pending) ? body.pending : []).filter((k) => k && typeof k === 'object' && (!k.dishId || E.dishOf(c, k.dishId)) && (!k.ing || ING_BY_ID[k.ing] || Object.hasOwn(ALLERGENS, k.ing) || E.dishOf(c, k.ing))).slice(0, 30).map(({ text: _t, problem: _p, prep: _q, ...k }) => k);
      if (!step && ai.ready() && (c.aiDay === day ? c.aiN : 0) < 40) {
        c.aiN = (c.aiDay === day ? c.aiN : 0) + 1; c.aiDay = day;
        try {
          const a = await ai.ask({ text, today: day, date, meal, days: [-1, 0, 1, 2, 3, 4, 5, 6, 7].map((n) => { const d = E.addDays(day, n); return `${d} ${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][E.dow(d)]}${n === 0 ? ' (today)' : n === 1 ? ' (tomorrow)' : ''}`; }), kitchen: E.kitchenFor(c, date).map((k) => ({ id: k.ing, state: k.state })), custom: (c.customDishes || []).map((d) => `${d.id}: ${d.name}`).join('; '), list: forAI(pending, day) }), o = a.out;
          let dt = date; try { dt = toDate(o.date, day); } catch {}
          const lost = [], list = fromAI(c, o.items, dt, day, lost);
          // Second pair of eyes on allergies: what the rules clearly heard is never dropped because the AI missed it.
          const u = understand(c, text, { today: day, date, meal, pending: [] }), covered = (i) => list.some((k) => k.kind === 'avoid' && (k.ing === i || ALLERGENS[k.ing]?.includes(i)));
          for (const k of u.ill) if (!covered(k.ing)) { for (let n = list.length - 1; n >= 0; n--) if (list[n].ing === k.ing) list.splice(n, 1); list.push(k); }
          cards = list; when = dt; used = 'ai'; wantMeal = o.ideasMeal || meal; wish = o.wish; reply = clean(o.reply, 300); voice = clean(o.voice, 400); fixed = o.spelling.map((x) => [clean(x.said, 30), clean(x.read, 30)]); missed = [...new Set([...lost, ...(/\?/.test(reply) ? [] : o.unclear.map((x) => clean(x, 30)))])].filter(Boolean).slice(0, 2); // a reply that already asks doesn't need "I didn't catch" too
          if (o.wantsIdeas || cards.some((k) => k.kind === 'kitchen')) opts = null;
          if (u.allergyText && !cards.some((k) => k.kind === 'avoid' || (k.kind === 'taste' && !k.like))) hint = 'allergy';
          log(c, 'ai', { ms: a.ms, in: a.tokensIn, out: a.tokensOut, read: a.cacheRead, write: a.cacheWrite, model: MODEL }, now);
        } catch (e) { cards = undefined; used = 'rules'; when = date; wantMeal = meal; wish = null; hint = null; fixed = []; missed = []; opts = []; reply = voice = undefined; log(c, 'ai_error', { msg: clean(e.name + ': ' + e.message, 160) }, now); }
      }
      if (used === 'rules') { const u = understand(c, text, { today: day, date, meal, pending, asked: step }); fixed = u.fixed; missed = u.missed; cards = u.cards; when = E.daysBetween(day, u.date) > 7 ? date : u.date; wantMeal = u.meal; hint = u.hint; wish = u.wish; if (u.asks || cards.some((k) => k.kind === 'kitchen')) opts = null; if (step) { log(c, u.cards.length ? 'talk' : 'not_understood', { voice: !!body.voice, step, cards: u.cards.length, missed: u.missed.length }, now); store.save(c); const v = u.cards.map((k) => cardView(c, k, when)); return { cards: v, date: when, missed: u.missed, fixed: u.fixed.slice(0, 3), wish: u.wish, reply: u.hint === 'allergy' ? "I didn't catch which food the allergy is to. Please say just its name." : u.hint === 'whichsabzi' ? 'Which sabzi? Say its name, like "aloo sabzi bachi hai".' : '', voice: v.length ? readBack(u.cards, (k) => v[u.cards.indexOf(k)]?.text || '') : VOICE.none, used }; }
        if (!u.understood) { log(c, 'not_understood', { voice: !!body.voice }, now); store.save(c); return { cards: pending.map((k) => cardView(c, k, when)), options: [], date: when, reply: "Sorry, I didn't catch a dish or ingredient. Could you say it another way?", voice: VOICE.none, used }; } }
      if (!wantMeal) { // "chole nahi" is about lunch or dinner: offer ideas for the first of those still open
        const about = cards.filter((k) => ['notnow', 'taste'].includes(k.kind) && k.dishId).map((k) => E.dishOf(c, k.dishId))[0];
        if (about) { const p = E.ensurePlan(c, when); wantMeal = about.meals.find((m) => p.meals[m].items.some((i) => i.dishId === about.id)) || about.meals.find((m) => p.meals[m].status === 'suggested') || about.meals[0]; }
      }
      // "paneer" typed under Other ideas is a wish, not something in the kitchen, unless they say it is there.
      const wanted = body.want && !/(?<!\p{L})(?:hai|hain|have|has|got|fridge|ghar|home|rakh\p{L}*|left ?over\p{L}*|bach\p{L}*|है|हैं|फ्रिज|घर|बच\p{L}*)(?!\p{L})/u.test(text.toLowerCase()) ? cards.filter((k) => k.kind === 'kitchen' && k.state !== 'leftover' && ING_BY_ID[k.ing]).map((k) => k.ing) : []; if (wanted.length) cards = cards.filter((k) => !wanted.includes(k.ing));
      const t = withKitchen(c, cards, day), ask = cards.some((k) => k.kind === 'kitchen' && k.state === 'leftover' && !k.cooked);
      if (wanted.length) t.kitchen = [...t.kitchen.filter((k) => !wanted.includes(k.ing)), ...wanted.map((g) => ({ id: 'want-' + g, ing: g, state: 'whole', want: true, day: when }))];
      if (opts === null) {
        // No meal named: lunch and dinner matter most, and never a meal that is already over today.
        const hour = +new Date(now.getTime() + 5.5 * 3600e3).toISOString().slice(11, 13), meat = cards.some((k) => MEATS.includes(k.ing) && k.ing !== 'egg');
        const ms = wantMeal ? [wantMeal] : when === day && hour >= 15 ? ['dinner'] : when === day && hour >= 10 ? ['lunch', 'dinner'] : meat ? ['dinner', 'lunch'] : ['dinner', 'lunch', 'breakfast'];
        opts = ms.flatMap((m, i) => E.options(t, m, when, ms.length === 1 ? 3 : i ? 1 : 2, wish));
      }
      if (hint === 'no' && !cards.length) opts = E.options(t, wantMeal || 'dinner', when, 3, 'new');
      if (wanted.length) { const fit = opts.filter((o) => o.items.some((i) => E.dishOf(c, i.dishId)?.ing.some((g) => wanted.includes(g)))); if (fit.length) opts = fit; } // two egg ideas beat two egg ideas and a chicken
      const none = wanted.filter((g) => !opts.some((o) => o.items.some((i) => E.dishOf(c, i.dishId)?.ing.includes(g)))); for (const o of opts) for (const i of o.items) if (wanted.some((g) => i.why?.includes(label(g).toLowerCase()))) i.why = '';
      const views = cards.map((k) => cardView(c, k, when));
      if (used === 'rules') {
        const blockedOne = views.find((v) => v.problem), names = (f) => views.filter(f).map((v) => v.text.toLowerCase()).join(' and '), never = names((v) => v.kind === 'avoid' || (v.kind === 'taste' && !v.like)), notNow = names((v) => v.kind === 'notnow'), dw = dayWord(when, day), home = c.assistantName;
        const HINTS = { allergy: ["I didn't catch which food. This is important, so please say just its name, or choose it in Our home, under What we eat.", 'किस चीज़ से एलर्जी है? यह ज़रूरी है, सिर्फ़ उसका नाम बताइए।'], whichsabzi: ['Which sabzi is left over?', 'कौन सी सब्ज़ी बची है?'], mixed: ['Okay, only now and then. I\'ll keep suggesting it, but you can always swap it.', 'ठीक है, कभी कभी ही।'], chat: ['Good to hear from you. Tell me what\'s at home, or a dish you\'d like.', 'अच्छा लगा सुनकर। बताइए, घर में क्या है या क्या बनाना है?'], yes: ['Good. Tap the tick on a meal to set it.', 'बढ़िया। जो खाना पक्का करना है, उस पर टिक दबा दीजिए।'], no: ["No problem. Here's something else.", 'कोई बात नहीं। ये देखिए, कुछ और है।'], undo: ['To go back, tap More on that meal, then "Undo last change".', 'वापस करने के लिए, उस खाने पर More दबाइए।'], vrat: [`${home} can't plan fasting food yet. You can mark the meal as "Not cooking", or tell me what you'd like.`, 'व्रत का खाना मुझे अभी नहीं आता। आप जो बनाना चाहें, बता दीजिए।'], guests: ["I can't work out quantities for guests yet, but tell me a dish and I'll add it.", 'मेहमानों के लिए क्या बनाना है, बता दीजिए।'], tiffin: ["Okay, no packed lunch. Lunch at home stays as it is. Tell me if you'd like something else.", 'ठीक है, टिफिन नहीं। घर का लंच वैसा ही रहेगा।'] };
        const lead = never ? `Okay, no ${never} from now on.` : notNow ? `Okay, no ${notNow} ${dw}.` : '';
        const WISHED = { quick: 'Here are some quick ones.', light: 'Here are some lighter ideas.', dry: 'Here are some dry ones that pack well.', new: 'Here is something different.' };
        if (blockedOne) { reply = `${blockedOne.text}: ${blockedOne.problem.replace(/^(Has|Usually|You)\b/, (x) => x.toLowerCase())}.`; voice = VOICE.blocked; }
        else if (hint && !cards.length) [reply, voice] = HINTS[hint];
        else if (ask) { reply = 'When was the leftover food cooked?'; voice = VOICE.when; }
        else { reply = [lead, opts.length ? WISHED[wish] || (lead ? 'How about one of these?' : 'Here are some ideas.') : lead ? 'Is that right?' : 'Is this right?'].filter(Boolean).join(' '); voice = opts.length ? VOICE.opts : lead ? VOICE.noted : VOICE.ok; if (hint === 'vrat') reply += ' ' + HINTS.vrat[0]; }
      }
      if (used === 'rules' && views.length) {
        const unknown = views.find((v) => v.kind === 'suggest' && !v.dishId);
        if (unknown && !ask) reply = `I don't know "${unknown.text}" yet. Shall I add it?`, voice = 'ये डिश मेरे लिए नई है। जोड़ दूँ?';
        else if (views.length >= 3 && !views.some((v) => v.problem)) { voice = readBack(cards, (k) => views.find((v) => v.dishId === k.dishId && v.ing === k.ing)?.text || ''); reply = ask ? `I noted ${views.length} things. When was the leftover food cooked?` : `I noted ${views.length} things. Did I get them all right?`; if (ask) voice += ' ' + VOICE.when; }
        if (missed.length) reply += ` I didn't catch "${missed.join('" and "')}".`;
        if (hint === 'whichsabzi') { reply += ' Which sabzi is left over?'; voice += ' कौन सी सब्ज़ी बची है?'; }
        if (fixed.length) reply += ` I read ${fixed.slice(0, 3).map(([a, b]) => `"${a}" as ${b}`).join(', ')}.`;
      }
      if (none.length && opts.length) reply = `I have no ${none.map((g) => label(g).toLowerCase()).join(' or ')} dish that fits this meal. Here are other ideas.`;
      if (used === 'ai') {
        const no = views.find((v) => v.problem), asked = /\?/.test(reply), whole = views.length >= 3;
        if (no) { reply = `${no.text}: ${no.problem.replace(/^(Has|Usually|You)\b/, (x) => x.toLowerCase())}.`; voice = VOICE.blocked; }
        else if (hint === 'allergy') { reply = "I didn't catch which food the allergy is to. This is important, so please say just its name."; voice = 'किस चीज़ से एलर्जी है? यह ज़रूरी है, सिर्फ़ उसका नाम बताइए।'; }
        else if (whole) { const list = readBack(cards, (k) => views[cards.indexOf(k)]?.text || ''); voice = asked ? `${list} ${voice}` : list; reply = `I noted ${views.length} things. ${asked ? reply : 'Did I get them all right?'}`; }
        else if (!reply) { reply = views.length ? 'Is this right?' : "Sorry, I didn't catch a dish or ingredient. Could you say it another way?"; voice = views.length ? VOICE.ok : VOICE.none; }
        if (missed.length) reply += ` I didn't catch "${missed.join('" and "')}".`;
        if (fixed.length) reply += ` I read ${fixed.slice(0, 3).map(([x, y]) => `"${x}" as ${y}`).join(', ')}.`;
      }
      log(c, 'talk', { voice: !!body.voice, cards: cards.length, used }, now); store.save(c);
      return { cards: views, options: opts.map((o) => optView(t, o, when, day)), date: when, meal: wantMeal, reply, voice, used };
    },
    // What the three quick questions show: only food this home eats, most used first.
    'GET /guide': ({ c, date, day, now }) => {
      const p = E.ensurePlan(c, date), no = new Set((c.prefs.avoid || []).flatMap((a) => ALLERGENS[a] || [a])), meats = ['nonveg', 'mixed'].includes(c.prefs.diet) ? c.prefs.meats || [] : c.prefs.diet === 'egg' ? ['egg'] : [];
      const fits = (i) => ING_BY_ID[i] && !no.has(i) && (!MEATS.includes(i) || meats.includes(i)) && !(c.prefs.jain && [...ROOTS, 'onion', 'garlic'].includes(i)), at = [...new Set(E.kitchenFor(c, day).filter((k) => !((k.state !== 'whole' || k.soon) && E.spent(c, k, E.addDays(day, 1), true)) && k.state !== 'leftover' && ING_BY_ID[k.ing]).map((k) => k.ing))], uniq = (l) => [...new Set(l)].filter(fits);
      const ownIngs = Object.entries(E.MEALS.flatMap((m) => c.usual?.[m] || []).flatMap((i) => E.dishOf(c, i)?.ing || []).filter((i) => ING_BY_ID[i]?.fresh && !['onion', 'tomato'].includes(i)).reduce((n, i) => ((n[i] = (n[i] || 0) + 1), n), {})).sort((a, b) => b[1] - a[1]).slice(0, 9).map(([i]) => i);
      const often = Object.entries(c.used || {}).sort((a, b) => b[1] - a[1]).map(([i]) => i), planned = E.MEALS.flatMap((m) => p.meals[m].items.flatMap((i) => E.dishOf(c, i.dishId)?.ing || [])), view1 = (i, on) => ({ ing: i, name: label(i), on, ...(on && c.kitchen.some((k) => k.ing === i && k.state === 'cut') ? { cut: true } : {}) });
      const home = uniq([...at, ...often, ...ownIngs, ...meats, 'potato', 'onion', 'tomato', 'spinach', 'cauliflower', 'carrot', 'peas', 'paneer', 'okra', 'curd', 'capsicum', 'beans', 'bottlegourd', 'brinjal', 'cabbage']).slice(0, Math.max(14, at.length + 4));
      const gone = uniq([...Object.keys(c.out || {}).filter((i) => E.isOut(c, i, date)), 'onion', 'tomato', 'milk', 'curd', ...planned.filter((i) => ING_BY_ID[i]?.fresh), 'potato', 'paneer', 'wheat', 'rice', 'egg', 'bread']).slice(0, 12);
      const cooked = [day, E.addDays(day, -1)].flatMap((d) => E.MEALS.flatMap((m) => (c.plans?.[d]?.meals?.[m]?.status === 'accepted' && (d < day || c.plans[d].meals[m].eaten || hourOf(now) >= DUE[m]) ? c.plans[d].meals[m].items : []).map((i) => ({ dish: E.dishOf(c, i.dishId), cooked: d })))).filter((x) => x.dish && !['roti', 'curd', 'salad', 'pickle', 'breakfast'].includes(x.dish.slot)).filter((x, i, l) => l.findIndex((y) => y.dish.id === x.dish.id) === i).slice(0, 5).map((x) => ({ dishId: x.dish.id, name: x.dish.name, cooked: x.cooked, on: c.kitchen.some((k) => k.dishId === x.dish.id && k.state === 'leftover') }));
      const now1 = new Set(p.meals.dinner.items.map((i) => i.dishId)), main = (d) => d && ['one', 'nonveg', 'sabzi', 'dal', 'sambar'].includes(d.slot) && d.meals.includes('dinner') && !E.blocked(c, d, date) && !now1.has(d.id);
      const liked = Object.entries(c.taste?.dinner || {}).filter(([, x]) => x.s >= 1).sort((a, b) => b[1].s - a[1].s).map(([id]) => E.dishOf(c, id)), ideas = E.options(c, 'dinner', date, 8).flatMap((o) => o.items.map((i) => E.dishOf(c, i.dishId))), wishes = [...new Map([...liked.slice(0, 4), ...ideas].filter(main).map((d) => [d.id, d])).values()].slice(0, 7).map((d) => ({ dishId: d.id, name: d.name }));
      return { home: home.map((i) => view1(i, at.includes(i))), gone: gone.map((i) => view1(i, E.isOut(c, i, date))), cooked, wishes };
    },
    // Names to pick from when a new word is another name for something the app knows.
    'GET /names': ({ c, q }) => { const s = clean(q.get('q'), 30).toLowerCase(); if (s.length < 2) return { list: [] }; const hit = (n) => (n.startsWith(s) ? 2 : n.includes(s) ? 1 : 0), best = (l) => Math.max(...l.map((n) => hit(n.toLowerCase()))); return { list: [...INGREDIENTS.map((i) => ({ ing: i.id, name: label(i.id), r: best([label(i.id), ...i.names]) })), ...E.allDishes(c).map((d) => ({ dishId: d.id, name: d.name, r: best([d.name]) }))].filter((x) => x.r).sort((a, b) => b.r - a.r || a.name.length - b.name.length).slice(0, 8).map(({ r, ...x }) => x) }; },
    'POST /word': ({ c, me, body, now, day, date }) => {
      const w = clean(body.word, 40).toLowerCase(); if (w.length < 2 || (w.includes(' ') && body.as !== 'forget') || w === '__proto__') bad('That word is too short'); const words = (c.words ??= {}); if (Object.keys(words).length >= 200) delete words[Object.keys(words)[0]];
      if (body.as === 'forget') { delete words[w]; for (const d of c.customDishes || []) if (d.name.toLowerCase() === clean(body.word, 40).toLowerCase()) d.forgot = true; recheck(c, day, now); log(c, 'word', { as: 'forget' }, now); store.save(c); return view(c, me, date, now); }
      if (body.as === 'same') { const say = ING_BY_ID[body.ing] ? ING_BY_ID[body.ing].names[0] : E.dishOf(c, body.dishId)?.name.toLowerCase(); if (!say) bad('Choose one from the list'); words[w] = { say }; }
      else if (body.as === 'dish') {
        const slot = ['breakfast', 'sabzi', 'dal', 'one', 'nonveg', 'sweet'].includes(body.slot) ? body.slot : bad('Choose what kind of dish it is'), ing = (Array.isArray(body.has) ? body.has : []).flatMap((a) => (Object.hasOwn(ALLERGENS, a) ? ALLERGENS[a].slice(0, 1) : ING_BY_ID[a] ? [a] : []));
        if (slot === 'nonveg' && !ing.some((i) => MEATS.includes(i))) bad("Choose what's in it"); if (!E.allDishes(c).some((d) => d.name.toLowerCase() === w)) (c.customDishes ??= []).push({ id: 'c-' + rid(6), name: w.replace(/^./, (x) => x.toUpperCase()), slot, meals: slot === 'breakfast' ? ['breakfast'] : ['lunch', 'dinner'], regions: ['*'], ing, mins: 25, gravy: false, heavy: false, onion: null, tiffin: false, usesLeftover: null, prep: null, custom: true, asked: [...(c.prefs.avoid || []), ...(c.prefs.jain ? ['jain'] : [])].filter((a) => Array.isArray(body.asked) && body.asked.includes(a)) }); delete words[w];
      } else if (body.as === 'skip') words[w] = { skip: true }; else bad('Choose one of the options');
      log(c, 'word', { as: body.as }, now); store.save(c); return { ok: true };
    },
    'POST /options': ({ c, body, date, day, now }) => { if (body.none && E.MEALS.includes(body.meal)) { E.passed(c, body.meal, date, [], day); log(c, 'none', { meal: body.meal }, now); store.save(c); } const t = withKitchen(c, Array.isArray(body.cards) ? body.cards.slice(0, 30) : [], day), m = E.MEALS.includes(body.meal) ? body.meal : null; return { options: (m && body.fresh ? E.makeList(t, m, date, { before: (Array.isArray(body.shown) ? body.shown : []).filter((x) => typeof x === 'string').slice(0, 60), wish: ['quick', 'light', 'new'].includes(body.wish) ? body.wish : null }) : m ? E.options(t, m, date, 3, ['quick', 'light', 'new'].includes(body.wish) ? body.wish : null, (Array.isArray(body.shown) ? body.shown : []).filter((x) => typeof x === 'string').slice(0, 40)) : [...E.options(t, 'breakfast', date, 2), ...E.options(t, 'dinner', date, 2)]).map((o) => optView(t, o, date, day)) }; },
    'POST /apply': ({ c, me, body, date, now, day }) => {
      const cards = (Array.isArray(body.cards) ? body.cards : []).filter((k) => k && typeof k === 'object').slice(0, 30), said = [], warn = [], groups = new Map();
      if (body.removed) log(c, 'cards_corrected', { n: +body.removed || 0 }, now);
      for (const k of cards) if (k.kind === 'kitchen' && k.state === 'whole' && ING_BY_ID[k.ing]) (c.used ??= {})[k.ing] = (c.used[k.ing] || 0) + 1;
      applyKitchen(c, cards, day); if (cards.some((k) => ['kitchen', 'gone'].includes(k.kind))) said.push(`noted in the kitchen: ${cards.filter((k) => ['kitchen', 'gone'].includes(k.kind)).map((k) => (E.dishOf(c, k.dishId)?.name || label(k.ing)) + (k.kind === 'gone' ? ' finished' : '')).slice(0, 4).join(', ')}`);
      const custom = (k) => { const name = clean(k.name, 40); if (!name) return null; const ex = E.allDishes(c).find((d) => d.name.toLowerCase() === name.toLowerCase()); if (ex) return ex; const slot = ['breakfast', 'sabzi', 'dal', 'roti', 'rice', 'one', 'sweet', 'nonveg'].includes(k.slot) ? k.slot : 'sabzi'; const d = { id: 'c-' + rid(6), name: name.replace(/^./, (x) => x.toUpperCase()), slot, meals: slot === 'breakfast' ? ['breakfast'] : ['lunch', 'dinner'], regions: ['*'], ing: (Array.isArray(k.ingredients) ? k.ingredients : []).filter((i) => ING_BY_ID[i]), mins: 25, gravy: false, heavy: false, onion: null, tiffin: false, usesLeftover: null, prep: null, custom: true }; (c.customDishes ??= []).push(d); return d; };
      for (const k of cards) {
        if (k.kind === 'avoid' && (ING_BY_ID[k.ing] || Object.hasOwn(ALLERGENS, k.ing))) { c.prefs.avoid = [...new Set([...(c.prefs.avoid || []), k.ing])]; said.push(`asked to avoid ${label(k.ing).toLowerCase()}`); }
        if (k.kind === 'taste') { const d = k.dishId ? E.dishOf(c, k.dishId) : custom(k); if (!d) continue; if (k.like) (k.meal && d.meals.includes(k.meal) ? [k.meal] : d.meals).forEach((m) => E.learn(c, m, d.id, 2, day)); else c.never = [...new Set([...c.never, d.id])]; said.push(k.like ? `added ${d.name} to your regulars` : `removed ${d.name} from suggestions`); }
        if (k.kind === 'status' && E.MEALS.includes(k.meal) && ['out', 'skip'].includes(k.status)) { const dt = toDate(k.date || date, day); setStatus(c, me, dt, k.meal, k.status === 'out' ? 'out' : 'skip', now); }
        if (k.kind === 'notnow') {
          const dt = toDate(k.date || date, day), p = E.ensurePlan(c, dt), old = k.dishId ? E.dishOf(c, k.dishId) : null, id = old?.id || (ING_BY_ID[k.ing] && k.ing); if (!id) continue;
          const hit = (i) => (old ? i.dishId === old.id : E.dishOf(c, i.dishId)?.ing.includes(id) || (['onion', 'garlic'].includes(id) && E.dishOf(c, i.dishId)?.onion === 'must')), at = E.MEALS.includes(k.meal) ? k.meal : null;
          if (!at) (p.skip ??= {})[id] = me.name;
          for (const m of E.MEALS) { const x = p.meals[m]; if ((at && m !== at) || !x.items.some(hit)) continue; const prev = snap(x);
            for (const i of x.items.filter(hit)) { const alt = E.candidates(c, m, i.slot, dt, { kitchen: E.kitchenFor(c, dt), items: x.items.filter((y) => y !== i) }).find((r) => !hit({ dishId: r.dish.id })); if (alt) x.items[x.items.indexOf(i)] = { slot: i.slot, dishId: alt.dish.id, why: '' }; else x.items = x.items.filter((y) => y !== i); }
            x.prev = prev; x.touched = true; }
          if (old) old.meals.forEach((m) => E.learn(c, m, old.id, -1, day)); said.push(`asked for no ${(old?.name || label(id)).toLowerCase()} ${dayWord(dt, day)}`);
        }
        if (k.kind === 'suggest') { const d = k.dishId ? E.dishOf(c, k.dishId) : custom(k); if (!d) continue; const dt = toDate(k.date || date, day), sk = c.plans[dt]?.skip; if (sk) for (const i of [d.id, ...d.ing]) if (Object.hasOwn(sk, i) && sk[i] === me.name) delete sk[i]; /* own change of mind */ if (sk && Object.hasOwn(sk, d.id)) { warn.push(`${sk[d.id]} had asked for no ${d.name.toLowerCase()} that day, so check with them.`); delete sk[d.id]; } const why = E.blocked(c, d, dt); if (why) { warn.push(`${d.name}: ${why.replace(/^(Has|Usually|You)\b/, (x) => x.toLowerCase())}.`); continue; } const m = mainMeal(d, E.MEALS.includes(k.meal) && d.meals.includes(k.meal) ? k.meal : E.MEALS.includes(body.meal) && d.meals.includes(body.meal) ? body.meal : null), g = groups.get(dt + m); if (g) g.list.push(d); else groups.set(dt + m, { dt, m, list: [d] }); }
      }
      for (const g of groups.values()) addSuggestion(c, me, g.dt, g.m, g.list, now);
      for (const k of cards) if (k.kind === 'suggest' && k.ready && E.dishOf(c, k.dishId)) { const p = E.ensurePlan(c, toDate(k.date || date, day)); p.ready = [...new Set([...(p.ready || []), k.dishId])]; }
      const moved = recheck(c, day, now);
      if (body.option) { const o = body.option, dt = toDate(o.date || date, day), m = mealName(o.meal), p = E.ensurePlan(c, dt); const items = (Array.isArray(o.dishIds) ? o.dishIds : []).filter((i) => i && typeof i === 'object').slice(0, 12).map((i) => ({ slot: SLOTS.concat('breakfast', 'nonveg').includes(i.slot) ? i.slot : 'sabzi', dishId: i.dishId, why: '', leftover: !!i.leftover })); if (!items.length || items.some((i) => { const d = E.dishOf(c, i.dishId); return !d || E.blocked(c, d, dt); })) bad("That choice doesn't fit your home's food rules"); const x = p.meals[m]; if (x.status === 'suggested') E.passed(c, m, dt, items.map((i) => i.dishId), day); x.prev = snap(x); x.items = items; x.status = 'accepted'; x.by = me.name; items.forEach((i) => E.learn(c, m, i.dishId, 1.5, day)); x.prev.learned = Object.fromEntries(items.map((i) => [i.dishId, 1.5])); feed(c, me, `${me.name} chose ${items.map((i) => E.dishOf(c, i.dishId).name).slice(0, 3).join(', ')} for ${dayWord(dt, day)}'s ${m}`, now); log(c, 'meal', { act: 'option', meal: m }, now); }
      const dinnerAsked = cards.some((k) => (k.kind === 'suggest' || k.kind === 'status') && k.meal === 'dinner' && (!k.date || k.date === date)) || groups.has(date + 'dinner'); // a named dish beats "something quick"
      if (['quick', 'light'].includes(body.wish) && !dinnerAsked) { const x = E.ensurePlan(c, date).meals.dinner, o = !['out', 'skip'].includes(x.status) && E.options(c, 'dinner', date, 1, body.wish)[0]; if (o) { x.prev = snap(x); x.items = o.items; x.status = 'suggested'; x.touched = true; delete x.by; said.push(`asked for something ${body.wish} for ${dayWord(date, day)}'s dinner`); } }
      const shift1 = cards.some((k) => ['kitchen', 'gone', 'avoid', 'taste'].includes(k.kind)); E.refreshOpen(c, date, shift1 && !body.option); /* choosing a dinner leaves lunch alone */ if (shift1) for (const d of Object.keys(c.plans)) if (d > date) E.refreshOpen(c, d); if (date > day && cards.some((k) => k.kind === 'kitchen' && k.state === 'leftover' && k.cooked && E.daysBetween(k.cooked, date) > 1)) E.refreshToday(c, day, new Date(now.getTime() + 198e5).getUTCHours()); /* later days must not count on what is finished */ if (said.length) feed(c, me, `${me.name} ${[...new Set(said)].join(', ')}`, now); store.save(c);
      // Say what a saved note means for meals already set, instead of only "Saved."
      if (moved.length) warn.push(`Saved. ${moved.map((g) => `${dayWord(g.date, day).replace(/^./, (x) => x.toUpperCase())}'s ${g.meal}`).join(' and ')} had it, so there is a new idea to check.`);
      const out = cards.filter((k) => k.kind === 'gone').map((k) => k.ing), hit = E.MEALS.flatMap((m) => { const x = c.plans[date]?.meals?.[m]; return x?.status !== 'accepted' ? [] : x.items.filter((i) => !i.leftover).map((i) => E.dishOf(c, i.dishId)).filter((d) => d?.ing.some((g) => out.includes(g))).map((d) => ({ m, d, g: d.ing.find((g) => out.includes(g)) })); });
      if (hit.length) warn.push(`Saved. ${label(hit[0].g)} is finished, but ${dayWord(date, day)}'s ${hit[0].m} has ${hit[0].d.name}. Buy it, or tap the dish to change it.`);
      // Say plainly where the food at home went.
      const old = cards.filter((k) => k.kind === 'kitchen' && k.state === 'leftover' && k.cooked && E.daysBetween(k.cooked, date) > 1), at = cards.filter((k) => !old.includes(k) && k.kind === 'kitchen' && (Object.hasOwn(ING_BY_ID, k.ing) || E.dishOf(c, k.dishId))), low = (k) => (E.dishOf(c, k.dishId)?.name || label(k.ing)).toLowerCase(), and = (l) => [l.slice(0, -1).join(', '), l.at(-1)].filter(Boolean).join(' and ');
      if (old.length && !warn.length) { const T = c.plans[day]?.meals, m = date > day && T && ['lunch', 'dinner'].find((x) => T[x].items.some((i) => i.leftover && old.some((k) => k.dishId === i.dishId || k.ing === i.dishId))); warn.push(`${and(old.map(low)).replace(/^./, (x) => x.toUpperCase())}: ${m ? `planned for today's ${m}` : 'best to finish today'}.`); }
      const never = at.filter((k) => MEATS.includes(k.ing) && !k.dishId && !(['nonveg', 'mixed'].includes(c.prefs.diet) ? c.prefs.meats || [] : c.prefs.diet === 'egg' ? ['egg'] : []).includes(k.ing));
      if (never.length) { for (const k of never) at.splice(at.indexOf(k), 1); warn.push(`${and(never.map(low)).replace(/^./, (x) => x.toUpperCase())} is not in your food list, so I won't plan it. You can add it in Our home.`); }
      if (at.length && !body.option && warn.length <= (old.length ? 1 : 0) + (never.length ? 1 : 0)) {
        const P = c.plans[date].meals, inMeal = (k, m) => !['out', 'skip'].includes(P[m].status) && P[m].items.some((i) => i.dishId === k.dishId || E.dishOf(c, i.dishId)?.ing.includes(k.ing) || (k.state === 'leftover' && E.dishOf(c, i.dishId)?.usesLeftover === k.ing)), used = at.filter((k) => E.MEALS.some((m) => inMeal(k, m))), later = at.filter((k) => !used.includes(k)), D = dayWord(date, day).replace(/^./, (x) => x.toUpperCase());
        const set = E.MEALS.every((m) => P[m].status !== 'suggested');
        warn.unshift(used.length ? `${D}: ${and(E.MEALS.map((m) => [m, used.filter((k) => used.find((u) => u === k) && E.MEALS.find((x) => inMeal(k, x)) === m)]).filter(([, l]) => l.length).map(([m, l]) => `${and(l.map(low))} for ${m}`))}.${later.length ? ` ${and(later.map(low)).replace(/^./, (x) => x.toUpperCase())} noted for later.` : ''}` : set ? `Noted. ${D} is already set. Tap a meal to change it.` : `Noted: ${and(at.map(low))}.`);
      }
      return { ...view(c, me, date, now), message: (old.length || never.length ? warn.slice(0, 3).join(' ') : warn[0]) || (body.option && E.MEALS.includes(body.option.meal) ? `${body.option.meal.replace(/^./, (x) => x.toUpperCase())} is set.` : '') };
    },
    'POST /meal': ({ c, me, body, date, now, day }) => {
      const m = mealName(body.meal), p = E.ensurePlan(c, date), x = p.meals[m], act = body.action, taste0 = structuredClone(c.taste?.[m] || {}); p.date = date;
      if (['out', 'skip'].includes(act)) setStatus(c, me, date, m, act, now);
      else if (act === 'sorted') setStatus(c, me, date, m, 'skip', now, true); // they have it in hand: nothing to plan, buy or remind
      else if (act === 'accept') { if (Array.isArray(body.seen) && x.status !== 'accepted' && body.seen.join() !== x.items.map((i) => i.dishId).join()) { store.save(c); return { ...view(c, me, date, now), message: 'This meal changed a moment ago. Here is the new one.' }; } acceptMeal(c, me, date, m, now); }
      else if (act === 'open') { if (x.status !== 'accepted') bad('This meal is already open'); for (const [id, v] of Object.entries(x.prev?.learned || {})) E.learn(c, m, id, -v, day); if (x.prev) delete x.prev.learned; x.status = 'suggested'; x.touched = true; delete x.by; feed(c, me, `${me.name} opened ${dayWord(date, day)}'s ${m} again`, now); }
      else if (act === 'undo') { if (!x.prev) bad('Nothing to undo'); const was = x.prev; for (const [id, v] of Object.entries(was.learned || {})) E.learn(c, m, id, -v, day); /* what is undone is not learned */ p.meals[m] = { ...was, touched: true }; delete p.meals[m].learned; feed(c, me, `${me.name} went back a step for ${dayWord(date, day)}'s ${m}: ${['out', 'skip'].includes(was.status) ? (was.status === 'out' ? 'eating out' : 'not cooking') : was.items.map((i) => E.dishOf(c, i.dishId)?.name).filter(Boolean).slice(0, 3).join(', ')}`, now); }
      else if (act === 'restore') { if (x.prev && !['out', 'skip'].includes(x.prev.status)) p.meals[m] = x.prev; else delete p.meals[m]; recheck(c, day, now); E.ensurePlan(c, date); feed(c, me, `${me.name}: ${dayWord(date, day)}'s ${m} is at home after all`, now); }
      else if (act === 'veg') { const prev = snap(x), isMeat = (i) => E.dishOf(c, i.dishId)?.ing.some((g) => MEATS.includes(g)); if (!x.items.some(isMeat)) bad('This meal is already veg'); p.meals[m] = { ...E.buildMeal(c, m, date, { salt: p.salt || '', veg: true }), prev, touched: true }; if (prev.status === 'accepted') feed(c, me, `${me.name} made ${dayWord(date, day)}'s ${m} veg`, now); log(c, 'meal', { act: 'veg', meal: m }, now); }
      else if (act === 'fresh') { const prev = snap(x); (x.items || []).forEach((i) => { if (!['roti', 'rice', 'curd'].includes(i.slot)) E.learn(c, m, i.dishId, -0.5, day); }); p.salt = rid(4); { const shown = [...(x.shown || []), ...x.items.map((i) => i.dishId)].slice(-24); p.meals[m] = { ...E.buildMeal(c, m, date, { salt: p.salt, shown }), prev, shown }; } if (prev.status === 'accepted') feed(c, me, `${me.name} opened ${dayWord(date, day)}'s ${m} again. New idea: ${p.meals[m].items.map((i) => E.dishOf(c, i.dishId).name).slice(0, 2).join(', ')}`, now); log(c, 'meal', { act: 'fresh', meal: m }, now); }
      else if (['swap', 'remove', 'never', 'add'].includes(act)) {
        const old = x.items.find((i) => i.dishId === body.dishId && i.slot === body.slot), prev = snap(x);
        if (act !== 'add' && !old) bad('That dish has already changed. Take another look.');
        if (act === 'never') { E.learn(c, m, old.dishId, -3, day); c.never = [...new Set([...c.never, old.dishId])]; log(c, 'never', { dish: old.dishId.startsWith('c-') ? 'custom' : old.dishId }, now); }
        if (act === 'remove') x.items = x.items.filter((i) => i !== old);
        else { const slot = act === 'add' ? (SLOTS.includes(body.slot) ? body.slot : bad('Choose what to add')) : old.slot; let d = body.to ? E.dishOf(c, body.to) : null; if (d) { const why = E.blocked(c, d, date); if (why) bad(why); } else d = E.candidates(c, m, slot, date, { kitchen: E.kitchenFor(c, date), items: x.items.filter((i) => i !== old), salt: rid(3) }).find((r) => r.dish.id !== old?.dishId)?.dish; if (!d) { if (act === 'never') x.items = x.items.filter((i) => i !== old); else bad('No other dish fits here. Try adding your own by voice.'); } else { const it = { slot: act === 'swap' && slot !== 'sabzi2' && ['nonveg', 'sabzi', 'dal', 'sambar'].includes(d.slot) ? d.slot : slot, dishId: d.id, why: '' }; if (act === 'swap' && slot !== 'one' && ['one', 'nonvegone'].includes(d.slot) && m !== 'breakfast') { it.slot = 'one'; x.items = [it, ...x.items.filter((i) => ['curd', 'salad', 'pickle', 'sweet'].includes(i.slot))]; } /* biryani replaces the roti, dal and sabzi */ else if (old) x.items[x.items.indexOf(old)] = it; else x.items.push(it); if (body.to) E.learn(c, m, d.id, 1, day); } }
        if (act === 'swap') { E.learn(c, m, old.dishId, E.own(c, m).includes(old.dishId) ? -1.5 : -3, day); /* their own dish, only not this time */ if (body.to && E.dishOf(c, body.to)) E.learn(c, m, body.to, 1.5, day); log(c, 'swap', { dish: old.dishId.startsWith('c-') ? 'custom' : old.dishId, meal: m }, now); }
        x.prev = prev; x.touched = true; x.by = me.name;
        const now2 = x.items.filter((i) => !prev.items.some((y) => y.dishId === i.dishId)).map((i) => E.dishOf(c, i.dishId).name).join(' and '), was = old && E.dishOf(c, old.dishId).name;
        if (act === 'never') feed(c, me, `${me.name} asked not to see ${was} again. You can bring it back in Our home`, now);
        if (act === 'never') recheck(c, day, now), E.ensurePlan(c, date);
        if (prev.status === 'accepted') feed(c, me, now2 ? `${me.name} changed ${dayWord(date, day)}'s ${m} to ${now2}` : `${me.name} took ${was} out of ${dayWord(date, day)}'s ${m}`, now);
        const meat = (i) => E.dishOf(c, i.dishId).ing.some((g) => MEATS.includes(g));
        if (c.prefs.diet === 'mixed' && p.meals[m].items.some(meat) && !p.meals[m].items.some((i) => !meat(i) && !['roti', 'rice', 'curd', 'salad', 'pickle', 'sweet'].includes(i.slot))) { store.save(c); return { ...view(c, me, date, now), message: 'This plate has no veg dish now. Add one for those who eat veg.' }; }
      } else bad('Unknown action');
      if (['swap', 'fresh', 'remove', 'add'].includes(act) && p.meals[m].prev) { const t1 = c.taste?.[m] || {}, dl = {}; for (const id in t1) { const v = t1[id].s - (taste0[id]?.s || 0); if (Math.abs(v) > 0.01) dl[id] = v; } p.meals[m].prev.learned = dl; } store.save(c); return view(c, me, date, now);
    },
    'POST /acceptAll': ({ c, me, body, date, now, day }) => { const p = E.ensurePlan(c, date); if (body.seen && E.MEALS.some((m) => p.meals[m].status === 'suggested' && Array.isArray(body.seen[m]) && body.seen[m].join() !== p.meals[m].items.map((i) => i.dishId).join())) { store.save(c); return { ...view(c, me, date, now), message: 'A meal changed a moment ago. Take a look, then set them.' }; } const clean1 = E.MEALS.every((m) => !p.meals[m].touched); let n = 0; const wait = E.MEALS.map((m) => [m, p.suggestions.find((x) => x.meal === m && x.status === 'open' && x.by !== me.id)]).filter(([m, x]) => x && p.meals[m].status === 'suggested'); for (const m of E.MEALS) if (p.meals[m].status === 'suggested' && !wait.some(([w]) => w === m)) { acceptMeal(c, me, date, m, now, true); n++; } if (n) feed(c, me, `${me.name} set the meals for ${dayWord(date, day)}`, now); log(c, 'accept_all', { unchanged: clean1 }, now); store.save(c); return { ...view(c, me, date, now), message: wait.length ? `${wait[0][1].who} has an idea for ${wait[0][0]}. Take a look before you set it.` : '' }; },
    'GET /alternatives': ({ c, q, date }) => { const m = mealName(q.get('meal')), slot = q.get('slot'), p = E.ensurePlan(c, date), items = p.meals[m].items.filter((i) => !(i.slot === slot && i.dishId === q.get('dishId'))), s = clean(q.get('q'), 40).toLowerCase(); const list = E.candidates(c, m, slot, date, { kitchen: E.kitchenFor(c, date), items, wide: !!s }); return { list: list.filter((x) => x.dish.id !== q.get('dishId') && (!s || likes(x.dish.name, s))).slice(0, s ? 20 : 8).map((x) => ({ dishId: x.dish.id, name: x.dish.name, mins: x.dish.mins, why: x.dish.ing.filter((g) => E.isOut(c, g, date)).slice(0, 1).map((g) => `${label(g)} is finished`)[0] || x.why[0] || '', prep: x.dish.prep, meat: meaty(x.dish) })) }; },
    'POST /suggestion': ({ c, me, body, date, now, day }) => { const p = E.ensurePlan(c, date), s = p.suggestions.find((x) => x.id === body.id && x.status === 'open'); if (!s) bad('Someone already dealt with that suggestion.'); p.date = date; if (body.action === 'use') { const list = s.dishIds.map((i) => E.dishOf(c, i)).filter(Boolean); for (const d of list) { const why = E.blocked(c, d, date); if (why) bad(why); } const was = p.meals[s.meal].status; useDishes(c, p, s.meal, list, me, day); s.status = 'used'; feed(c, me, `${me.name} chose ${s.who === me.name ? 'their own' : s.who + "'s"} idea for ${dayWord(date, day)}'s ${s.meal}: ${list.map((d) => d.name).join(' and ')}${was === 'out' ? ', instead of eating out' : ''}`, now); } else { s.status = 'no'; if (s.by !== me.id) feed(c, me, `${me.name} kept ${dayWord(date, day)}'s ${s.meal} as it is. ${s.dishIds.map((i) => E.dishOf(c, i)?.name).join(' and ')} can wait for another day`, now); } log(c, 'suggestion', { act: s.status }, now); store.save(c); return view(c, me, date, now); },
    'POST /kitchen': ({ c, me, body, date, now, day }) => { if (body.remove) c.kitchen = c.kitchen.filter((k) => k.id !== body.remove); if (body.id && ['today', 'yesterday', 'older'].includes(body.cooked)) { const k = c.kitchen.find((x) => x.id === body.id); if (k) k.cooked = E.addDays(day, { today: 0, yesterday: -1, older: -2 }[body.cooked]); } for (const d of Object.keys(c.plans)) if (d >= date) E.refreshOpen(c, d); store.save(c); return view(c, me, date, now); },
    'POST /prefs': ({ c, me, body, date, now, day }) => { c.prefs = readPrefs(body.prefs, c.prefs); if (body.allow) c.never = c.never.filter((x) => x !== body.allow); if (body.assistantName) c.assistantName = clean(body.assistantName, 20) || c.assistantName; if (body.summaryOk) c.summaryOk = true; if (clean(body.myName, 24)) rename(c, me, clean(body.myName, 24)); recheck(c, day, now); for (const d of Object.keys(c.plans)) if (d >= day) E.refreshOpen(c, d); store.save(c); return view(c, me, date, now); },
    'POST /answer': ({ c, me, body, date, now, day }) => { const q = QUESTIONS.find((x) => x.id === body.id) || bad('Unknown question'); c.qLast = day; if (body.skip) { (c.skipped ??= {})[q.id] = day; c.skips = (c.skips || 0) + 1; if (c.skips >= 3) { c.qPausedUntil = E.addDays(day, 7); c.skips = 0; } } else { c.prefs = readPrefs({ [q.id]: body.value }, c.prefs); if (q.id === 'usual') c.prefs.plates = { lunch: PLATES[body.value], dinner: PLATES[body.value], ...c.prefs.plates }; c.answered[q.id] = 1; c.skips = 0; recheck(c, day, now); if (q.id === 'sweet' && body.value !== 'never') for (const m of ['lunch']) c.prefs.plates = { ...c.prefs.plates, [m]: [...new Set([...E.plateFor(c, m), 'sweet'])] }; if (['usual', 'nonvegFreq'].includes(q.id)) E.refreshOpen(c, date); /* the others count from the next new idea, so nothing on the screen moves by itself */ } store.save(c); return view(c, me, date, now); },
    'POST /made': ({ c, me, body, date, now, day }) => { const p = c.plans?.[body.date]; if (p && !p.madeAsked) { p.madeAsked = true; const m = mealName(body.meal); p.meals[m].items.forEach((i) => E.learn(c, m, i.dishId, body.yes ? 0.7 : -0.7, day)); log(c, 'made', { yes: !!body.yes }, now); } store.save(c); return view(c, me, date, now); },
    'POST /task': ({ c, me, body, date, now, day }) => { const p = E.ensurePlan(c, date), t = E.tasksFor(c, date).find((x) => x.key === body.key) || bad('That reminder is no longer needed.'); const s = ((p.tasks ??= {})[t.key] ??= {}); if (body.action === 'done') { s.done = !s.done; if (!s.done) feed(c, me, `${me.name}: ${t.text.toLowerCase()} is still to do`, now); if (s.done) { if (t.kind === 'get' && c.out) delete c.out[t.key.slice(4)]; feed(c, me, `${me.name}: ${t.kind === 'get' ? t.text + ' is at home' : t.text.replace(/ tonight.*| a day before/, '') + ', done'}`, now); } } else if (s.by === me.name) delete s.by; else if (s.by) bad(`${s.by} is already on it.`); else { s.by = me.name; feed(c, me, t.kind === 'get' ? `${me.name} will get ${t.text.toLowerCase()}` : `${me.name} will do this: ${t.text.toLowerCase()}`, now); } store.save(c); return view(c, me, date, now); },
    'GET /feed': ({ c, me, q, now }) => { const n = +q.get('since') || 0; return { feedN: c.feedN || 0, items: (c.feed || []).filter((f) => f.n > n && f.by !== me.id && now - new Date(f.t) < 864e5).slice(-5).map(({ n, text }) => ({ n, text })) }; },
    'GET /reminder': ({ c, now, day }) => { const d = E.addDays(day, 1), p = E.ensurePlan(c, d), open = E.MEALS.filter((m) => p.meals[m].status === 'suggested'), names = open.map((m) => { const n = E.dishOf(c, p.meals[m].items[0]?.dishId)?.name; return n && `${m.replace(/^./, (x) => x.toUpperCase())}: ${n}`; }).filter(Boolean), prep = E.tasksFor(c, d).filter((t) => t.kind === 'prep' && !t.done && !/for an hour/.test(t.text)).map((t) => t.text); store.save(c); if (E.asking(c) && open.length === 3) return { evening: { title: "Is tomorrow's food sorted?", text: 'If not, open me and I will help with ideas.' }, night: prep.length ? { title: 'Before you sleep', text: prep.join('. ') } : { title: "Is tomorrow's food sorted?", text: 'If not, I can help in a minute.' }, times: { evening: c.prefs.evening || '18:00', night: c.prefs.night || '21:00' } };
      return { evening: open.length ? { title: phase(c) === 'brief' ? 'My idea for tomorrow' : "Tomorrow's meals. What do you think?", text: names.join(', ') } : null, night: prep.length ? { title: 'Before you sleep', text: prep.join('. ') + (open.length ? `. ${open.map((m) => m.replace(/^./, (x) => x.toUpperCase())).join(' and ')} still open` : '') } : open.length ? { title: 'Tomorrow is still open', text: 'Take a quick look and choose your meals.' } : null, times: { evening: c.prefs.evening || '18:00', night: c.prefs.night || '21:00' } }; },
    'POST /forget': ({ c, me, body, date, now }) => { if (typeof body.id === 'string') { E.forget(c, body.id, E.MEALS.includes(body.meal) ? body.meal : null); if (c.usual) for (const m of E.MEALS) if (c.usual[m] && (!body.meal || body.meal === m) && !body.id.startsWith('v:')) c.usual[m] = c.usual[m].filter((i) => i !== body.id); } store.save(c); return view(c, me, date, now); },
    'GET /learned': ({ c, now, day }) => { log(c, 'viewed_learned', {}, now); return { ...E.summary(c, day), custom: (c.customDishes || []).map((d) => d.name) }; },
    'POST /member': ({ c, me, body, now }) => { const id = body.remove; if (id !== me.id && me.id !== c.owner) throw new Fail(403, 'Only the person who created the circle can remove others.'); const m = c.members.find((x) => x.id === id) || bad('That person has already left.'); c.members = c.members.filter((x) => x !== m); if (!c.members.length) { store.remove(c); return { left: true }; } if (c.owner === id) c.owner = c.members[0].id; c.code = rid(8); feed(c, null, `${m.name} left the circle`, now); store.save(c); return { left: id === me.id }; },
    'POST /delete': ({ c, me, body }) => { if (me.id !== c.owner) throw new Fail(403, 'Only the person who created the circle can delete it.'); if (body.confirm !== 'DELETE') bad('Please confirm first'); store.remove(c); return { deleted: true }; },
    'POST /report': ({ c, body, now }) => { limit('rep' + c.id, 20, 3600e3); log(c, 'report', { text: clean(body.text, 500), said: clean(body.said, 500) }, now); return { ok: true }; },
    'POST /clientError': ({ c, body, now }) => { limit('err' + c.id, 30, 3600e3); log(c, 'client_error', { msg: clean(body.msg, 200), where: clean(body.where, 80) }, now); return { ok: true }; },
  };
  function acceptMeal(c, me, date, m, now, quiet) { const x = E.ensurePlan(c, date).meals[m], day = today(now); if (['out', 'skip'].includes(x.status)) bad('Bring this meal back first'); if (x.status !== 'accepted') { if (!x.items.length) bad('Add a dish first'); x.prev = snap(x); x.status = 'accepted'; x.by = me.name; /* a plain yes says less than a dish they chose */ x.items.forEach((i) => E.learn(c, m, i.dishId, 0.6, day)); x.prev.learned = Object.fromEntries(x.items.map((i) => [i.dishId, 0.6])); log(c, 'meal', { act: 'accept', meal: m, unchanged: !x.touched }, now); if (!quiet) feed(c, me, `${me.name} set ${dayWord(date, day)}'s ${m}: ${x.items.map((i) => E.dishOf(c, i.dishId).name).slice(0, 3).join(', ')}`, now); } }
  function setStatus(c, me, date, m, st, now, sorted = false) { const p = E.ensurePlan(c, date), x = p.meals[m]; if (x.status === st && !!x.sorted === sorted) return; x.prev = ['out', 'skip'].includes(x.status) ? x.prev : snap(x); x.status = st; delete x.sorted; if (sorted) x.sorted = true; x.by = me.name; log(c, 'meal', { act: sorted ? 'sorted' : st, meal: m }, now); feed(c, me, `${me.name}: ${sorted ? `${dayWord(date, today(now))}'s ${m} is sorted` : `${st === 'out' ? 'eating out' : 'not cooking'} for ${dayWord(date, today(now))}'s ${m}`}`, now); }
  // One open idea per person per meal; several dishes said together count as one idea.
  function addSuggestion(c, me, date, m, list, now) {
    const day = today(now), p = E.ensurePlan(c, date), names = list.map((d) => d.name).join(' and '); p.date = date;
    if (p.suggestions.some((s) => s.by === me.id && s.meal === m && s.status === 'open' && s.dishIds.join() === list.map((d) => d.id).join())) return;
    const same = p.suggestions.find((s) => s.meal === m && s.status === 'open' && s.dishIds.join() === list.map((d) => d.id).join()); // two people, one idea: show it once
    if (same) { if (!(same.also ??= []).includes(me.id)) { same.also.push(me.id); feed(c, me, `${me.name} also suggests ${names} for ${dayWord(date, day)}'s ${m}`, now); } return; }
    p.suggestions = p.suggestions.filter((s) => !(s.by === me.id && s.meal === m && s.status === 'open'));
    if (c.members.length === 1) { useDishes(c, p, m, list, me, day); log(c, 'meal', { act: 'own_dish', meal: m }, now); return; }
    p.suggestions.push({ id: rid(6), by: me.id, who: me.name, meal: m, dishIds: list.map((d) => d.id), status: 'open' }); feed(c, me, `${me.name} suggests ${names} for ${dayWord(date, day)}'s ${m}`, now); log(c, 'suggestion', { act: 'added' }, now);
  }
  function useDishes(c, p, m, list, me, day) {
    const x = p.meals[m], prev = snap(x), sorted = [...list].sort((a, b) => (b.slot === 'one' || b.slot === 'nonvegone') - (a.slot === 'one' || a.slot === 'nonvegone'));
    sorted.forEach((d, i) => putDish(c, p, m, d, sorted.slice(0, i).map((y) => y.id)));
    x.prev = prev; x.status = 'accepted'; x.by = me.name; list.forEach((d) => E.learn(c, m, d.id, 2.5, day)); prev.learned = Object.fromEntries(list.map((d) => [d.id, 2.5]));
  }

  function stats(now) {
    const ev = store.events(), cs = store.all(), day = today(now), of = (t) => ev.filter((e) => e.type === t), n = (t) => of(t).length;
    const acc = ev.filter((e) => e.type === 'meal' && e.act === 'accept'), week = (e) => Math.floor((Date.parse(e.t) - Date.parse(cs.find((c) => c.num === e.c)?.created || e.t)) / (7 * 864e5));
    const byWeek = {}; for (const e of acc) { const w = (byWeek[week(e)] ??= [0, 0]); w[1]++; if (e.unchanged) w[0]++; }
    const count = (t, k) => Object.entries(of(t).reduce((a, e) => ((a[e[k]] = (a[e[k]] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, x]) => ({ name: BY_ID[id]?.name || id, n: x }));
    // Safety audit: re-check every upcoming meal against the rules.
    const broken = []; for (const c of cs) for (const [d, p] of Object.entries(c.plans)) if (d >= day) for (const m of E.MEALS) for (const i of p.meals[m]?.items || []) { const x = E.dishOf(c, i.dishId); if (!x || E.blocked(c, x, d)) broken.push(`Family ${c.num}: ${x?.name || i.dishId} on ${d}`); }
    const aged = (k) => cs.filter((c) => E.daysBetween(today(new Date(c.created)), day) >= k), kept = (k) => aged(k).filter((c) => c.activeDays.some((d) => E.daysBetween(today(new Date(c.created)), d) >= k)).length;
    const calls = of('ai');
    return { families: cs.length, people: cs.reduce((a, c) => a + c.members.length, 0), activeToday: cs.filter((c) => c.activeDays.includes(day)).length, accepted: acc.length, unchanged: acc.filter((e) => e.unchanged).length, byWeek, talks: n('talk') + n('not_understood'), voiceTalks: of('talk').filter((e) => e.voice).length, notUnderstood: n('not_understood'), corrected: n('cards_corrected'), swaps: count('swap', 'dish'), nevers: count('never', 'dish'), day7: [kept(7), aged(7).length], day30: [kept(30), aged(30).length], ai: { on: ai.ready(), model: MODEL, calls: calls.length, errors: n('ai_error'), blocked: n('ai_pick_blocked'), tokensIn: calls.reduce((a, e) => a + e.in, 0), tokensOut: calls.reduce((a, e) => a + e.out, 0), avgMs: calls.length ? Math.round(calls.reduce((a, e) => a + e.ms, 0) / calls.length) : 0 }, broken, errors: ev.filter((e) => ['server_error', 'client_error', 'ai_error', 'report', 'slow'].includes(e.type)).slice(-40).reverse() };
  }
  return async function handle(req, body, ip) {
    const url = new URL(req.url, 'http://x'), route = req.method + ' ' + url.pathname.replace(/^\/api/, ''), now = clock(req), t0 = Date.now(); let c;
    try {
      if (route === 'GET /admin/stats') { limit('adm' + ip, 120, 60e3); const k = String(req.headers['x-admin-key'] || ''); if (!adminKey || !crypto.timingSafeEqual(Buffer.from(sha(k)), Buffer.from(sha(adminKey)))) throw new Fail(401, 'That key is not right.'); return [200, stats(now)]; }
      const fn = R[route]; if (!fn) throw new Fail(404, 'Not found');
      const open = ['POST /circle', 'POST /join', 'GET /invite', 'POST /dishlist', 'POST /name'].includes(route), day = today(now); let me, date;
      if (!open) { const h = sha(String(req.headers.authorization || '').replace(/^Bearer /, '')); c = store.byToken(h); me = c?.members.find((m) => m.token === h); if (!me) throw new Fail(401, 'Please join or create your circle again.'); if (!['GET /feed', 'GET /reminder'].includes(route) && !c.activeDays.includes(day)) c.activeDays = [...c.activeDays, day].slice(-400); date = toDate(body.date && route !== 'POST /made' ? body.date : url.searchParams.get('date'), day); }
      const out = await fn({ c, me, body, q: url.searchParams, date, now, day, ip });
      if (Date.now() - t0 > 8000) log(c, 'slow', { msg: route + ' took ' + (Date.now() - t0) + ' ms' }, now);
      return [200, out];
    } catch (e) { if (e instanceof Fail) return [e.code, { error: e.message }]; console.error(route, e); store.event({ t: now.toISOString(), c: c?.num ?? null, type: 'server_error', msg: clean(route + ' ' + e.message, 200) }); return [500, { error: "Something went wrong on our side. We've noted it. Please try again." }]; }
  };
}
