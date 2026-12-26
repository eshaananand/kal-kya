import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../server/src/engine.js'; import { clash, WITH, BREAD, ALONE, NODAL, SIDE, strayBread } from '../server/src/pairs.js'; import { BY_ID, MEATS } from '../server/src/dishes.js'; import { understand } from '../server/src/understand.js';
const T = '2026-12-23', D = (i) => BY_ID[i.dishId], MAIN = ['nonveg', 'sabzi', 'dal', 'sambar'];
const home = (id, prefs, x = {}) => ({ id, prefs: { regions: ['N'], diet: 'veg', meats: [], ...prefs }, plans: {}, activeDays: [T], kitchen: [], never: [], ...x });
test('Every name in the matching lists is a real dish', () => { for (const o of [WITH, BREAD, ALONE, NODAL, SIDE]) for (const [k, l] of Object.entries(o)) for (const id of [k, ...l]) assert.ok(id === '!' || BY_ID[id], id); });
test('Dishes on a plate belong together, and non-veg always has rice or a bread', () => {
  let n = 0;
  for (const regions of [['N'], ['P'], ['S'], ['G'], ['M'], ['B'], ['N', 'S'], ['P', 'B']]) for (const diet of ['veg', 'egg', 'nonveg', 'mixed']) for (const plates of [undefined, { lunch: ['roti', 'dal', 'sabzi'], dinner: ['sabzi', 'dal'] }]) for (let k = 0; k < 2; k++) {
    const c = home('p' + k + regions + diet, { regions, diet, plates, nonvegFreq: 'most', meats: diet === 'veg' ? [] : diet === 'egg' ? ['egg'] : ['chicken', 'egg', 'fish', 'mutton', 'prawn'] });
    for (let d = 1; d <= 7; d++) { const p = E.ensurePlan(c, E.addDays(T, d)); for (const m of ['lunch', 'dinner']) {
      const l = p.meals[m].items.map(D), main = l.filter((x) => MAIN.includes(x.slot)), say = l.map((x) => x.name).join(' + '); n++;
      for (const a of main) for (const b of main) assert.ok(!clash(a, b, diet === 'mixed'), say);
      if (l.some((x) => x.ing.some((g) => MEATS.includes(g)))) assert.ok(l.some((x) => ['roti', 'rice', 'one', 'nonvegone'].includes(x.slot)), 'no rice or roti: ' + say);
      for (const x of l) if (x.slot === 'roti') assert.ok(!strayBread(x, l), say);
      if (l.some((x) => x.id === 'chole')) assert.ok(!l.some((x) => x.slot === 'sabzi'), say);
    } }
  } assert.ok(n > 1500);
});
test('The three ideas follow the same rules', () => {
  for (const regions of [['N'], ['P'], ['S'], ['G'], ['M'], ['B']]) for (const diet of ['veg', 'nonveg', 'mixed']) for (const m of ['lunch', 'dinner']) for (let d = 1; d < 6; d++) {
    const c = home('o' + regions + diet + d, { regions, diet, meats: diet === 'veg' ? [] : ['chicken', 'egg', 'fish'] }), date = E.addDays(T, d); E.ensurePlan(c, date); let shown = c.plans[date].meals[m].items.map((i) => i.dishId);
    for (let k = 0; k < 2; k++) { const o = E.options(c, m, date, 3, null, shown); assert.equal(o.length, 3, regions + diet + k); shown = [...shown, ...o.flatMap((x) => x.items.map((i) => i.dishId)).filter((i) => !['roti', 'rice', 'curd'].includes(i))];
      for (const x of o) { const l = x.items.map(D), main = l.filter((y) => MAIN.includes(y.slot)), say = l.map((y) => y.name).join(' + '); for (const a of main) for (const b of main) assert.ok(!clash(a, b, diet === 'mixed'), say); for (const y of l) if (y.slot === 'roti') assert.ok(!strayBread(y, l), say); if (l.some((y) => y.ing.some((g) => MEATS.includes(g)))) assert.ok(l.some((y) => ['roti', 'rice', 'one', 'nonvegone'].includes(y.slot)), say); } }
  }
});
test('Asking for a dish brings what goes with it', () => {
  const c = home('s', {}), items = [{ slot: 'dal', dishId: 'chole' }, { slot: 'sabzi', dishId: 'baingan-bharta' }, { slot: 'roti', dishId: 'roti' }];
  assert.deepEqual(E.settle(c, 'dinner', '2026-12-24', items, ['chole']).map((i) => i.dishId), ['chole', 'roti']);
});
test('Food at home is used', () => {
  let used = 0, all = 0; const miss = [];
  for (const r of ['N', 'P', 'S', 'G', 'M', 'B']) for (const v of ['potato', 'cauliflower', 'spinach', 'cabbage', 'peas', 'carrot', 'capsicum', 'beans', 'bottlegourd', 'brinjal', 'okra', 'paneer', 'methi', 'pumpkin', 'radish', 'mushroom']) { const c = home('k' + r + v, { regions: [r] }, { kitchen: [{ id: 'k', ing: v, state: 'whole', day: T }] }), p = E.ensurePlan(c, '2026-12-24'); all++; if (E.MEALS.some((m) => p.meals[m].items.some((i) => D(i).ing.includes(v)))) used++; else miss.push(r + v); }
  assert.ok(used / all >= 0.97, `${used}/${all} ${miss}`);
});
test('Everyday lines about the kitchen leave nothing unclear', () => {
  for (const [t, want] of Object.entries({ 'aadha kilo matar chhila hua rakha hai': 'peas', 'palak hai jo kharab hone wali hai': 'spinach', 'आलू है गोभी कटी हुई है कल का राजमा बचा है': 'potato cauliflower:cut rajma:leftover', 'baingan do din se pade hain': 'brinjal', 'aalo gobi mater': 'potato cauliflower peas', 'methi ek gaddi': 'methi', 'chole bhigo diye hain': 'chole:suggest', 'dosa batter hai': 'dosa:suggest', 'cut carrots and beans': 'carrot:cut beans' })) {
    const u = understand(home('u', {}), t, { today: T, date: '2026-12-24', asked: 'home' }), got = u.cards.map((k) => (k.dishId || k.ing) + (k.kind === 'suggest' ? ':suggest' : k.state === 'whole' ? '' : ':' + k.state)).sort().join(' ');
    assert.equal(got, want.split(' ').sort().join(' '), t); assert.deepEqual(u.missed, [], t);
  }
});
