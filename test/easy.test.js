import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
process.env.AI_OFF = '1';
import * as E from '../server/src/engine.js';
import { MEATS } from '../server/src/dishes.js';
import { understand } from '../server/src/understand.js';
const { createApi } = await import('../server/src/api.js'), { fileStore } = await import('../server/src/store.js');
const T = '2026-12-26', N = '2026-12-27'; // N is a Sunday
const home = async (prefs, name) => { const h = createApi({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'kk'))), testClock: true }); let token = ''; const call = async (m, u, b = {}, t = token) => h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + t, 'x-now': T + 'T12:00:00Z' } }, { date: N, ...b }, 'ip'); const [code, s] = await call('POST', '/circle', { name, prefs: { regions: ['N'], diet: 'nonveg', meats: ['chicken', 'egg'], ...prefs } }); assert.equal(code, 200); token = s.token; return { call, s }; };
const meaty = (m) => m.items.some((i) => i.meat);

test('Setup needs no name; it is asked when inviting, and earlier choices then carry it', async () => {
  const { call, s } = await home(); assert.equal(s.me.name, ''); await call('POST', '/acceptAll', {});
  const [, r] = await call('POST', '/prefs', { myName: 'Asha' }); assert.equal(r.me.name, 'Asha'); assert.equal(r.plan.meals.lunch.by, 'Asha');
  assert.equal((await call('GET', '/invite?code=' + s.code))[1].from, 'Asha');
  assert.equal((await call('POST', '/join', { code: s.code, name: '' }))[0], 400);
});
test('Both veg and non-veg: a few steady days, never on a veg day, never stacked up', () => {
  for (const [freq, max] of [['some', 1], ['few', 3], ['most', 6]]) for (const diet of ['nonveg', 'mixed']) for (let k = 0; k < 20; k++) {
    const c = { id: 'x' + k, prefs: { diet, regions: ['N'], meats: ['chicken', 'egg'], nonvegFreq: freq, vegDays: [2] }, plans: {}, kitchen: [], never: [] }; let days = 0;
    for (let d = 1; d <= 7; d++) { const dt = E.addDays(T, d), p = E.ensurePlan(c, dt), n = E.MEALS.filter((m) => p.meals[m].items.some((i) => E.dishOf(c, i.dishId).ing.some((g) => MEATS.includes(g)))); if (n.length) days++; if (E.dow(dt) === 2) assert.equal(n.length, 0); if (diet === 'mixed') for (const m of n) assert.ok(m !== 'breakfast' && p.meals[m].items.some((i) => ['sabzi', 'dal'].includes(i.slot))); }
    assert.ok(days >= 1 && days <= max, `${freq}: ${days}`);
  }
});
test('Make it veg removes only the non-veg, and can be undone', async () => {
  const { call, s } = await home(); assert.ok(meaty(s.plan.meals.lunch), 'Sunday lunch has non-veg');
  let [, r] = await call('POST', '/meal', { meal: 'lunch', action: 'veg' }); assert.ok(r.plan.meals.lunch.items.length && !meaty(r.plan.meals.lunch));
  assert.equal((await call('POST', '/meal', { meal: 'lunch', action: 'veg' }))[0], 400);
  [, r] = await call('POST', '/meal', { meal: 'lunch', action: 'undo' }); assert.ok(meaty(r.plan.meals.lunch));
});
test('Search finds veg dishes in place of a non-veg one, but never a forbidden one', async () => {
  const { call, s } = await home({ avoid: ['mushroom'] }), x = s.plan.meals.lunch.items.find((i) => i.meat), find = async (q) => (await call('GET', `/alternatives?date=${N}&meal=lunch&slot=${x.slot}&dishId=${x.dishId}&q=${q}`))[1].list;
  const l = await find('paneer'); assert.ok(l.some((d) => !d.meat)); assert.equal((await find('mushroom')).length, 0);
  const [code, r] = await call('POST', '/meal', { meal: 'lunch', action: 'swap', slot: x.slot, dishId: x.dishId, to: l.find((d) => !d.meat).dishId }); assert.equal(code, 200); assert.ok(!meaty(r.plan.meals.lunch));
});
test('Words about people are never asked as an unknown food', () => { for (const t of ['chicken curry for husband at dinner, bhindi for me', 'bachche ke liye pasta', 'mummy wants khichdi']) assert.deepEqual(understand({ prefs: {} }, t, { today: T, date: N, asked: 'wish' }).missed.filter((w) => w !== 'pasta'), [], t); });
test('Without a plate answer, the usual plate fits the kind of food', () => { const p = (...regions) => E.plateFor({ prefs: { regions } }, 'lunch'); assert.ok(p('S').includes('sambar')); assert.ok(p('B').includes('rice')); assert.ok(p('N', 'S').includes('roti')); });
test('a home with two kinds of food keeps each plate to one kind, and the main one comes most', async () => {
  const E = await import('../server/src/engine.js');
  for (const id of ['r1', 'r2', 'r3', 'r4']) {
    const c = { id, prefs: { diet: 'veg', regions: ['N', 'S'], meats: [], vegDays: [] }, plans: {}, activeDays: ['2026-12-26'], kitchen: [], never: [] }; let roti = 0, rice = 0;
    for (let n = 1; n <= 7; n++) { const p = E.ensurePlan(c, E.addDays('2026-12-26', n)); for (const m of ['lunch', 'dinner']) { const d = p.meals[m].items.map((i) => E.dishOf(c, i.dishId)), r = d.some((x) => x.slot === 'roti'); r ? roti++ : rice++; if (r) assert.ok(!d.some((x) => /rasam|sambar|kuzhambu/i.test(x.name)), d.map((x) => x.name).join()); } }
    assert.ok(roti > rice && rice >= 3, `${roti} roti, ${rice} rice`);
  }
});
test('A typed line about what the home eats is understood', () => {
  const src = fs.readFileSync(new URL('../web/app.js', import.meta.url), 'utf8'), readDiet = new Function(src.slice(src.indexOf('/* readDiet'), src.indexOf('/* end readDiet')) + ';return readDiet')();
  const ok = (line, want) => { const r = readDiet(line); assert.ok(r, line); for (const k in want) assert.deepEqual(Array.isArray(r[k]) ? [...r[k]].sort() : r[k], want[k], `${line}: ${k}`); };
  ok('chicken only on Sunday', { diet: 'both', meats: ['chicken'], freq: 'some', vegDays: [1, 2, 3, 4, 5, 6] });
  ok('Jain', { diet: 'veg', jain: true }); ok('pure veg', { diet: 'veg', jain: false }); ok('veg and eggs', { diet: 'egg' }); ok('only egg', { diet: 'egg' });
  ok('mostly veg, little bit of non veg', { diet: 'both', freq: 'some' }); ok('mainly veg but fish sometimes', { diet: 'both', meats: ['fish'], freq: 'some', only: false });
  ok('non-veg but not on tuesday and thursday', { diet: 'both', vegDays: [2, 4] }); ok('chicken and fish daily except Tuesday', { diet: 'both', meats: ['chicken', 'fish'], freq: 'most', vegDays: [2] });
  ok('husband eats chicken and I am veg', { diet: 'both', only: true, meats: ['chicken'] }); ok('no non veg', { diet: 'veg' }); ok('no onion garlic, veg', { diet: 'veg', avoid: ['onion'] });
  ok('chicken but no mutton', { diet: 'both', meats: ['chicken'] }); ok('chicken on weekends', { diet: 'both', freq: 'few', vegDays: [1, 2, 3, 4, 5] }); ok('चिकन सिर्फ रविवार', { diet: 'both', meats: ['chicken'], freq: 'some' }); ok('veg on Monday, non veg other days', { diet: 'both', vegDays: [1] }); ok('vegan', { diet: 'veg', avoid: ['dairy'] });
  assert.equal(readDiet('hello there'), null); assert.equal(readDiet('sat with my son'), null);
});
