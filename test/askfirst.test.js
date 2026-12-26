import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
process.env.AI_OFF = '1';
import * as E from '../server/src/engine.js';
const { createApi } = await import('../server/src/api.js'), { fileStore } = await import('../server/src/store.js');
const D = (n) => `2026-12-${String(n).padStart(2, '0')}`, MAIN = ['breakfast', 'dal', 'sabzi', 'sambar', 'nonveg', 'one', 'nonvegone'], MEALS = ['breakfast', 'lunch', 'dinner'];
const PREFS = { regions: ['N'], diet: 'veg' }, USUAL = { breakfast: ['aloo-paratha', 'besan-chilla', 'bread-upma'], lunch: ['rajma', 'toor-dal', 'aloo-gobhi', 'jeera-aloo'], dinner: ['moong-dal', 'aloo-matar', 'matar-paneer'] };
async function home(prefs = {}, usual = USUAL) {
  const store = fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'kk'))), h = createApi({ store, testClock: true }), x = { store, now: D(1) + 'T07:00:00Z', token: '' };
  x.call = async (m, u, b = {}) => h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + x.token, 'x-now': x.now } }, b, 'ip' + Math.random());
  x.ok = async (...a) => { const [code, r] = await x.call(...a); assert.equal(code, 200, JSON.stringify(r).slice(0, 200)); return r; };
  x.at = (d, h24) => { x.now = new Date(Date.parse(`${D(d)}T00:00:00Z`) + (h24 - 5.5) * 36e5).toISOString(); };
  x.at(1, 14); const lists = await x.ok('POST', '/dishlist', { prefs: { ...PREFS, ...prefs } }); x.lists = lists;
  const known = (m) => usual[m].filter((i) => typeof i !== 'string' || lists[m].some((y) => y.id === i)); x.s = await x.ok('POST', '/circle', { name: 'A', prefs: { ...PREFS, ...prefs }, ...(usual ? { usual: Object.fromEntries(MEALS.map((m) => [m, known(m)])) } : {}) }); x.token = x.s.token; return x;
}
const mains = (s, m) => s.plan.meals[m].items.filter((i) => MAIN.includes(i.slot)).map((i) => i.dishId);

test('The dishes offered at setup already follow the food rules', async () => {
  const x = await home({ jain: true, avoid: ['peanut'] }, { breakfast: [], lunch: [], dinner: [] });
  for (const m of MEALS) { assert.ok(x.lists[m].length > 5); for (const d of x.lists[m]) { assert.ok(!d.meat); assert.ok(!/aloo|potato|onion/i.test(d.name), d.name); } }
});
test('First 3 days: every main dish comes from what this home said it makes', async () => {
  const x = await home(), all = new Set(Object.values(x.s.usual).flat().map((d) => d.id)); assert.ok(x.s.asking);
  for (let d = 1; d <= 3; d++) { x.at(d, 18); const s = await x.ok('GET', '/state?date=' + D(d + 1)); assert.ok(s.asking); for (const m of MEALS) { const l = mains(s, m); assert.ok(l.length, m); for (const i of l) assert.ok(all.has(i), `${m}: ${i}`); } }
  x.at(4, 18); assert.equal((await x.ok('GET', '/state?date=' + D(5))).asking, false);
});
test('It asks about the meal that just passed, then about tomorrow, one at a time', async () => {
  const x = await home(); x.at(2, 9.5); let s = await x.ok('GET', '/state?date=auto'); assert.equal(s.ask.kind, 'ate'); assert.equal(s.ask.meal, 'breakfast');
  s = await x.ok('POST', '/ate', { meal: 'breakfast', dishes: ['aloo-paratha'] }); assert.notEqual(s.ask?.meal, 'breakfast');
  x.at(2, 14); s = await x.ok('GET', '/state?date=auto'); assert.equal(s.ask.meal, 'lunch');
  s = await x.ok('POST', '/ate', { meal: 'lunch', out: true }); assert.equal(s.ask.kind, 'plan');
  s = await x.ok('POST', '/asked', { kind: 'plan' }); assert.equal(s.ask, null);
  x.at(3, 8); await x.ok('GET', '/state?date=auto'); x.at(4, 7); s = await x.ok('GET', '/state?date=auto'); assert.equal(s.ask.kind, 'ahead');
});
test('Calendar: a fixed dish stays, is not repeated around it, and can be removed', async () => {
  const x = await home(); let s = await x.ok('POST', '/plan', { on: D(6), meals: { lunch: { dishes: ['rajma'] }, dinner: { out: true } } });
  assert.deepEqual(s.fixed.map((f) => [f.date, f.meal, f.out]), [[D(6), 'lunch', false], [D(6), 'dinner', true]]);
  for (const d of [4, 5, 7, 8]) { x.at(Math.min(d - 1, 7), 18); s = await x.ok('GET', '/state?date=' + D(d)); for (const m of MEALS) assert.ok(!mains(s, m).includes('rajma'), `${d} ${m}`); }
  x.at(3, 18); s = await x.ok('GET', '/state?date=' + D(6)); assert.ok(mains(s, 'lunch').includes('rajma')); assert.equal(s.plan.meals.dinner.status, 'out');
  s = await x.ok('POST', '/plan', { on: D(6), meals: { dinner: { clear: true } } }); assert.equal(s.fixed.length, 1);
  for (const on of [D(1).replace('12-01', '11-30'), '2027-02-20', 'x']) assert.equal((await x.call('POST', '/plan', { on, meals: { lunch: { out: true } } }))[0], 400);
});
test('A typed dish that breaks a food rule is never added, and an unknown one is asked about', async () => {
  const x = await home({ avoid: ['peanut'] }), name = async (text, meal = 'lunch') => (await x.ok('POST', '/name', { text, meal, prefs: { ...PREFS, avoid: ['peanut'] } })).list[0];
  assert.ok((await name('chicken curry')).problem); const f = await name('zunka special'); assert.ok(f.fresh); assert.ok(f.open.some((o) => o.id === 'peanut'));
  const [code, s] = await x.call('POST', '/plan', { on: D(3), meals: { lunch: { dishes: [{ name: 'zunka special', has: ['peanut'], asked: ['peanut'] }] } } });
  if (code === 200) assert.ok(!s.fixed.some((y) => y.names.includes('Zunka special'))); else assert.equal(code, 400);
  assert.notEqual((await x.call('POST', '/ate', { meal: 'lunch', dishes: ['chicken-curry'] }))[0], 500);
});
test('Homes from before are not questioned like new ones, and keep everything', async () => {
  const y = await home(), c = y.store.all()[0]; delete c.usual; delete c.ask; const before = JSON.stringify(c.taste || {});
  y.at(2, 14); const s = await y.ok('GET', '/state?date=auto'); assert.equal(s.asking, false); assert.ok(!s.ask || s.ask.kind === 'more'); assert.equal(JSON.stringify(c.taste || {}), before); for (const m of MEALS) assert.ok(s.plan.meals[m].items.length);
  await y.ok('POST', '/asked', { kind: 'more' }); assert.equal((await y.ok('GET', '/state?date=auto')).ask, null);
});

test('One dal on the list and it is fixed for a day close by: it waits for that day', async () => {
  const x = await home({}, { breakfast: ['aloo-paratha', 'besan-chilla'], lunch: ['rajma', 'aloo-gobhi', 'jeera-aloo'], dinner: ['moong-dal', 'aloo-matar', 'matar-paneer'] });
  await x.ok('POST', '/plan', { on: D(5), meals: { lunch: { dishes: ['rajma'] } } });
  for (const d of [3, 4]) { x.at(d - 1, 18); const s = await x.ok('GET', '/state?date=' + D(d)); assert.ok(mains(s, 'lunch').length); for (const m of MEALS) assert.ok(!mains(s, m).includes('rajma')); }
});
test('A misspelt chicken dish is still chicken: never shown as veg, never on a veg day', async () => {
  const x = await home({ diet: 'nonveg', meats: ['chicken'], vegDays: [2] });
  for (const t of ['chiken curry', 'chikan special', 'chkn roast', 'chikn tikka gravy']) { const l = (await x.ok('POST', '/name', { text: t, meal: 'dinner', prefs: { ...PREFS, diet: 'nonveg', meats: ['chicken'] } })).list; assert.ok(l.length && l.every((d) => d.meat), t);
    const v = (await x.ok('POST', '/name', { text: t, meal: 'dinner', prefs: PREFS })).list; assert.ok(v.every((d) => d.problem), t + ' in a veg home'); }
  const n = x.store.all()[0].customDishes?.length || 0; await x.ok('POST', '/usual', { usual: { dinner: [{ name: 'chiken curry' }, 'moong-dal'] } }); assert.equal(x.store.all()[0].customDishes?.length || 0, n, 'no second chicken curry');
  assert.equal((await x.call('POST', '/plan', { on: D(8), meals: { dinner: { dishes: [{ name: 'chiken curry' }] } } }))[0], 400, '8 Dec is a Tuesday');
});
test('A whole sentence is not turned into dishes', async () => {
  const x = await home(), l = (await x.ok('POST', '/name', { text: 'this is a really long dish that my flatmate and I make on sunday nights, chilli flakes', meal: 'breakfast', prefs: PREFS })).list; assert.equal(l.length, 1); assert.match(l[0].problem, /too long/);
});
test('Three skips and the meal questions stop; a dish fixed once is not made a habit', async () => {
  const x = await home(); for (const h of [9, 14, 21]) { x.at(2, h); assert.equal((await x.ok('GET', '/state?date=auto')).ask.kind, 'ate'); await x.ok('POST', '/ate', { meal: h < 12 ? 'breakfast' : h < 20 ? 'lunch' : 'dinner', skip: true }); }
  x.at(3, 14); assert.notEqual((await x.ok('GET', '/state?date=auto')).ask?.kind, 'ate');
  const s = await x.ok('POST', '/plan', { on: D(20), meals: { dinner: { dishes: [{ name: 'Maggi', has: [], asked: [] }] } } }); assert.ok(!s.usual.dinner.some((d) => d.name === 'Maggi'));
});
test('Eating out all day can be taken back for the whole day', async () => {
  const x = await home(); x.at(1, 18); const a = await x.ok('GET', '/state?date=' + D(2)), was = MEALS.map((m) => mains(a, m).join()); await x.ok('POST', '/acceptAll', { date: D(2) });
  for (const m of MEALS) await x.ok('POST', '/meal', { date: D(2), meal: m, action: 'out' });
  const s = await x.ok('POST', '/undoOut', { date: D(2), meals: MEALS }); assert.deepEqual(MEALS.map((m) => mains(s, m).join()), was); for (const m of MEALS) assert.equal(s.plan.meals[m].status, 'accepted');
});
test('Chicken set for dinner: the other meals that day and the days beside it are not chicken too', async () => {
  const x = await home({ diet: 'nonveg', meats: ['chicken'], nonvegFreq: 'most' }, { ...USUAL, lunch: ['chicken-curry', 'rajma', 'aloo-gobhi', 'jeera-aloo'] }); x.at(4, 18); for (const d of [5, 6, 7]) await x.ok('GET', '/state?date=' + D(d));
  await x.ok('POST', '/plan', { on: D(6), meals: { dinner: { dishes: ['chicken-curry'] } } });
  for (const d of [5, 6, 7]) { const s = await x.ok('GET', '/state?date=' + D(d)); for (const m of MEALS) if (d !== 6 || m !== 'dinner') assert.ok(!mains(s, m).includes('chicken-curry'), `${d} ${m}`); }
});
