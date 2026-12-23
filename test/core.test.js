import test from 'node:test';
import assert from 'node:assert/strict';
import { DISHES, ALLERGENS, MEATS, INGREDIENTS } from '../server/src/dishes.js';
import * as E from '../server/src/engine.js';
import { understand } from '../server/src/understand.js';
const T = '2026-12-23', N = '2026-12-24';
const fam = (prefs) => ({ id: 'x' + Math.random(), prefs: { diet: 'veg', regions: ['N'], ...prefs }, plans: {}, kitchen: [], never: [] });
const pickSome = (a, p) => a.filter(() => Math.random() < p);

test('mixed homes always get a veg dish beside non-veg', () => { const c = fam({ diet: 'mixed', meats: ['chicken', 'egg'], nonvegFreq: 'most', plates: { dinner: ['roti', 'sabzi'], lunch: ['roti', 'sabzi'] } }); let seen = 0; for (let d = 1; d <= 7; d++) { const p = E.ensurePlan(c, E.addDays(T, d)); for (const m of ['lunch', 'dinner']) if (p.meals[m].items.some((i) => i.slot === 'nonveg')) { seen++; assert.ok(p.meals[m].items.some((i) => ['sabzi', 'dal'].includes(i.slot))); } } assert.ok(seen > 2); });
test('leftover rice from today goes to breakfast; older leftovers are not planned', () => { const c = fam({}); c.kitchen = [{ id: 'b', ing: 'rice', state: 'leftover', cooked: T, day: T }]; assert.equal(E.dishOf(c, E.ensurePlan(c, N).meals.breakfast.items[0].dishId).usesLeftover, 'rice'); const o = fam({}); o.kitchen = [{ id: 'b', ing: 'rice', state: 'leftover', cooked: '2026-12-22', day: T }, { id: 'c', ing: 'rajma', dishId: 'rajma', state: 'leftover', cooked: null, day: T }]; for (const m of E.MEALS) assert.ok(!E.ensurePlan(o, N).meals[m].items.some((i) => i.leftover || E.dishOf(o, i.dishId).usesLeftover)); });
test('taste is learned per meal', () => { const c = fam({}); for (let i = 0; i < 5; i++) E.learn(c, 'dinner', 'lauki', 1, T); assert.ok(E.taste(c, 'dinner', 'lauki', T) > 4); assert.equal(E.taste(c, 'lunch', 'lauki', T), 0); });
test('no dish repeats on consecutive days', () => { const c = fam({ plates: { lunch: ['roti', 'dal', 'sabzi'], dinner: ['roti', 'sabzi'] } }); let prev = []; for (let d = 1; d <= 7; d++) { const p = E.ensurePlan(c, E.addDays(T, d)), now = E.MEALS.flatMap((m) => p.meals[m].items.filter((i) => ['sabzi', 'dal', 'breakfast'].includes(i.slot)).map((i) => i.dishId)); assert.equal(now.filter((x) => prev.includes(x)).length, 0); assert.equal(new Set(now).size, now.length); prev = now; } });
test('understands Hinglish and Hindi', () => {
  const c = fam({}), u = (t) => understand(c, t, { today: T, date: N }).cards.map((k) => `${k.kind}:${k.dishId || k.ing || k.meal}${k.state ? ':' + k.state : ''}${k.kind === 'taste' ? ':' + k.like : ''}`).sort();
  const same = (t, w) => assert.deepEqual(u(t), w.sort(), t);
  same('Half gobhi cut hai, aur thode rice bache hain', ['kitchen:cauliflower:cut', 'kitchen:rice:leftover']);
  same('gobhi hai, nahi, gobhi khatam ho gayi', ['gone:cauliflower']);
  same('hum poha, upma aur aloo paratha banate hain', ['taste:poha:true', 'taste:upma:true', 'taste:aloo-paratha:true']);
  same('kal rajma bana do', ['suggest:rajma']); same('karela pasand nahi', ['avoid:bittergourd']);
  same('फ्रिज में पनीर है और भिंडी कटी है', ['kitchen:paneer:whole', 'kitchen:okra:cut']);
  same('kal raat bahar khayenge', ['status:dinner']); same('bahut accha mausam hai', []);
  same('no brinjal please', ['notnow:brinjal']); same('my son hates brinjal', ['avoid:brinjal']); same('no cashew ok', ['avoid:cashew']); same('badam halwa', ['suggest:badam-halwa']); same('musur dal bana do', ['suggest:masoor-dal']); same('bina pyaaz ke', ['notnow:onion']); same('khichdi kadhi', ['suggest:khichdi', 'suggest:kadhi']);
});
test('every dish uses known ingredients', () => { const ok = new Set([...INGREDIENTS.map((i) => i.id), 'poha', 'dalia', 'oats', 'jowar', 'bajra', 'maize', 'riceflour', 'jaggery', 'rajma']); for (const d of DISHES) for (const i of d.ing) assert.ok(ok.has(i), d.id + ' ' + i); });


test('nut-allergic homes never see dishes that usually have nuts', () => { const c = fam({ regions: ['S'], avoid: ['nuts'] }); for (const id of ['pongal', 'badam-halwa', 'kheer', 'veg-biryani', 'suji-halwa']) assert.ok(E.blocked(c, E.dishOf(c, id), N), id); });
test('one-dish meals are now and then, not every day', () => { const c = fam({ regions: ['G'], plates: { lunch: ['roti', 'sabzi'], dinner: ['one'] } }); let n = 0; for (let d = 1; d <= 7; d++) if (E.ensurePlan(c, E.addDays(T, d)).meals.dinner.items.some((i) => i.slot === 'one')) n++; assert.ok(n >= 1 && n <= 4, 'got ' + n); });
