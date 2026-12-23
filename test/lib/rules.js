import test from 'node:test';
import assert from 'node:assert/strict';
import { DISHES, ALLERGENS, MEATS, INGREDIENTS } from '../../server/src/dishes.js';
import * as E from '../../server/src/engine.js';
import { understand } from '../../server/src/understand.js';
const T = '2026-12-23', N = '2026-12-24';
const fam = (prefs) => ({ id: 'x' + Math.random(), prefs: { diet: 'veg', regions: ['N'], ...prefs }, plans: {}, kitchen: [], never: [] });
const pickSome = (a, p) => a.filter(() => Math.random() < p);

export const checkRules = (part) => test(`rules hold for random homes over 7 days, part ${part + 1} of 3`, () => {
  for (let i = part * 200; i < part * 200 + 200; i++) {
    const c = fam({ regions: [['N', 'P', 'S', 'G', 'M', 'B'][i % 6]], diet: ['veg', 'egg', 'nonveg', 'mixed'][i % 4], meats: pickSome(MEATS, 0.6), vegDays: pickSome([0, 1, 2, 3, 4, 5, 6], 0.3), avoid: pickSome(Object.keys(ALLERGENS), 0.15), jain: i % 4 === 0 && i % 8 === 0, nonvegFreq: 'most', plates: { lunch: pickSome(['roti', 'rice', 'dal', 'sabzi', 'sabzi2', 'curd', 'one', 'sambar'], 0.6), dinner: ['roti', 'sabzi'] } });
    c.kitchen = [{ id: 'a', ing: 'potato', state: 'cut', day: T }, { id: 'b', ing: 'rice', state: 'leftover', cooked: T, day: T }, { id: 'e', ing: 'egg', state: 'whole', day: T }];
    for (let d = 1; d <= 7; d++) { const date = E.addDays(T, d), p = E.ensurePlan(c, date); for (const m of E.MEALS) for (const it of p.meals[m].items) {
      const x = E.dishOf(c, it.dishId); assert.equal(E.blocked(c, x, date), null);
      if (c.prefs.diet === 'veg') assert.ok(!x.ing.some((g) => MEATS.includes(g)));
      if (c.prefs.vegDays.includes(E.dow(date))) assert.ok(!x.ing.some((g) => MEATS.includes(g)));
      for (const a of c.prefs.avoid) assert.ok(!x.ing.some((g) => ALLERGENS[a].includes(g)));
      if (c.prefs.jain) assert.ok(!x.ing.includes('potato') && x.onion !== 'must'); } }
  }
});
