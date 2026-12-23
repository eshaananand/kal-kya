import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { DISHES, ALLERGENS, MEATS, INGREDIENTS } from '../server/src/dishes.js';
import * as E from '../server/src/engine.js';
import { understand } from '../server/src/understand.js';
process.env.AI_OFF = '1';
const { createApi } = await import('../server/src/api.js'); const { fileStore } = await import('../server/src/store.js');
const T = '2026-12-23', N = '2026-12-24';
const fam = (prefs) => ({ id: 'x' + Math.random(), prefs: { diet: 'veg', regions: ['N'], ...prefs }, plans: {}, kitchen: [], never: [] });
const pickSome = (a, p) => a.filter(() => Math.random() < p);

test('family circle, safety and access through the API', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk')), h = createApi({ store: fileStore(dir), adminKey: 'k', testClock: true });
  const call = async (m, u, b = {}, token = '', now = T + 'T12:00:00Z') => h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + token, 'x-now': now } }, b, 'ip');
  const [, a] = await call('POST', '/circle', { name: 'Asha', prefs: { regions: ['N'], diet: 'nonveg', meats: ['chicken'], vegDays: [4], plates: { lunch: ['roti', 'dal', 'sabzi'], dinner: ['roti', 'sabzi'] } } });
  const toks = [a.token]; for (const n of ['B', 'C', 'D', 'E']) toks.push((await call('POST', '/join', { name: n, code: a.code }))[1].token);
  assert.equal((await call('POST', '/join', { name: 'F', code: a.code }))[0], 409);
  assert.equal((await call('GET', '/state', {}, 'wrong'))[0], 401);
  // N is a Thursday (veg day): chicken must be refused with a reason.
  let [, r] = await call('POST', '/apply', { date: N, cards: [{ kind: 'suggest', dishId: 'chicken-curry', meal: 'dinner', date: N }] }, toks[1]); assert.match(r.message, /veg day/); assert.equal(r.plan.suggestions.length, 0);
  assert.equal((await call('POST', '/apply', { date: N, option: { meal: 'dinner', date: N, dishIds: [{ slot: 'nonveg', dishId: 'chicken-curry' }] } }, toks[1]))[0], 400);
  [, r] = await call('POST', '/apply', { date: N, cards: [{ kind: 'suggest', dishId: 'rajma', meal: 'dinner', date: N }] }, toks[1]); assert.equal(r.plan.suggestions.length, 1);
  assert.match((await call('GET', '/feed?since=0', {}, toks[0]))[1].items.at(-1).text, /suggests Rajma/);
  [, r] = await call('POST', '/suggestion', { date: N, id: r.plan.suggestions[0].id, action: 'use' }, toks[0]); assert.ok(r.plan.meals.dinner.items.some((i) => i.dishId === 'rajma')); assert.ok(r.plan.tasks.some((t) => t.kind === 'prep'));
  [, r] = await call('POST', '/meal', { date: N, meal: 'dinner', action: 'undo' }, toks[2]); assert.ok(!r.plan.meals.dinner.items.some((i) => i.dishId === 'rajma'));
  [, r] = await call('POST', '/acceptAll', { date: N }, toks[3]); assert.ok(E.MEALS.every((m) => r.plan.meals[m].status === 'accepted'));
  assert.equal((await call('POST', '/delete', { confirm: 'DELETE' }, toks[1]))[0], 403);
  const [, s] = await h({ method: 'GET', url: '/api/admin/stats', headers: { 'x-admin-key': 'k', 'x-now': T + 'T12:00:00Z' } }, {}, 'ip'); assert.equal(s.broken.length, 0); assert.ok(!JSON.stringify(s).includes('Asha'));
  assert.equal((await h({ method: 'GET', url: '/api/admin/stats', headers: {} }, {}, 'ip'))[0], 401);
  fs.rmSync(dir, { recursive: true });
});

test('saved meals are re-checked when food rules change, and bad requests do no harm', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk')), mk = () => createApi({ store: fileStore(dir), adminKey: 'k', testClock: true }); let h = mk();
  const call = async (m, u, b = {}, token = '') => h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + token, 'x-now': T + 'T12:00:00Z' } }, b, 'ip');
  const [, a] = await call('POST', '/circle', { name: 'A', prefs: { regions: ['N'], diet: 'veg', plates: { dinner: ['roti', 'sabzi'] } } }), t = a.token;
  const set = (dishId) => call('POST', '/apply', { date: N, option: { meal: 'dinner', date: N, dishIds: [{ slot: 'sabzi', dishId }] } }, t);
  assert.equal((await set('matar-paneer'))[0], 200); assert.equal((await set('aloo-gobhi'))[0], 200);
  // Undo must not bring back a dish that a later rule forbids.
  await call('POST', '/apply', { date: N, cards: [{ kind: 'avoid', ing: 'paneer' }] }, t);
  await call('POST', '/meal', { date: N, meal: 'dinner', action: 'undo' }, t);
  let [, s] = await call('GET', '/state?date=' + N, {}, t); assert.ok(!s.plan.meals.dinner.items.some((i) => i.dishId === 'matar-paneer'));
  // A meal already set that breaks a new rule is replaced, and the family is told.
  await set('aloo-gobhi'); await call('POST', '/apply', { date: N, cards: [{ kind: 'avoid', ing: 'cauliflower' }] }, t);
  [, s] = await call('GET', '/state?date=' + N, {}, t); assert.notEqual(s.plan.meals.dinner.status, 'accepted'); assert.ok(JSON.stringify(s).includes('no longer fits') || JSON.stringify(JSON.parse(fs.readFileSync(path.join(dir, 'circles', fs.readdirSync(path.join(dir, 'circles'))[0])))).includes('no longer fits'));
  // Saved under older dish details: fixed when the server starts.
  const f = path.join(dir, 'circles', fs.readdirSync(path.join(dir, 'circles'))[0]), c = JSON.parse(fs.readFileSync(f)); for (const p of Object.values(c.plans)) if (p.meals.dinner) p.meals.dinner.items = [{ slot: 'sabzi', dishId: 'matar-paneer' }];
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10); c.plans[day] = { meals: { dinner: { status: 'accepted', items: [{ slot: 'sabzi', dishId: 'matar-paneer' }] } }, suggestions: [], tasks: {} }; fs.writeFileSync(f, JSON.stringify(c)); h = mk();
  assert.equal(JSON.parse(fs.readFileSync(f)).plans[day].meals.dinner, undefined);
  for (const b of [{ cards: [null, 5, 'x'] }, { cards: [{ kind: 'suggest', name: 'My dish', ingredients: 'x' }] }, { cards: [{ kind: 'suggest', dishId: 'constructor' }] }, { cards: [{ kind: 'kitchen', ing: '__proto__' }] }, { option: { meal: 'dinner', dishIds: [null] } }, { option: { meal: 'dinner', dishIds: 'abc' } }, { option: { meal: 'dinner', dishIds: [{ slot: 'sabzi', dishId: 'toString' }] } }, { option: 5 }]) assert.notEqual((await call('POST', '/apply', { date: N, ...b }, t))[0], 500, JSON.stringify(b));
  for (const [u, b] of [['/meal', { meal: 'dinner', action: 'swap', dishId: {}, slot: [] }], ['/prefs', { prefs: 'x' }], ['/prefs', { prefs: { avoid: 5, regions: {}, plates: 7 } }], ['/kitchen', { id: {}, cooked: 3 }], ['/answer', { id: 'constructor' }], ['/talk', { text: { a: 1 } }], ['/task', { key: null }]]) assert.notEqual((await call('POST', u, { date: N, ...b }, t))[0], 500, u + JSON.stringify(b));
  fs.rmSync(dir, { recursive: true });
});

test('family fixes: one-day no, undo steps, eating out and back, tasks, same idea twice', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kk')), h = createApi({ store: fileStore(dir), testClock: true });
  const call = async (m, u, b = {}, token = '') => (await h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + token, 'x-now': T + 'T12:00:00Z' } }, { date: N, ...b }, 'ip'));
  const [, a] = await call('POST', '/circle', { name: 'Asha', prefs: { regions: ['N'], diet: 'veg', plates: { lunch: ['roti', 'dal', 'sabzi'], dinner: ['roti', 'dal', 'sabzi'] } } }), [, b] = await call('POST', '/join', { name: 'Ravi', code: a.code }), A = a.token, B = b.token;
  const ids = (r, m = 'dinner') => r.plan.meals[m].items.map((i) => i.dishId), pick = (id, t = A) => call('POST', '/apply', { option: { meal: 'dinner', date: N, dishIds: [{ slot: 'dal', dishId: id }, { slot: 'roti', dishId: 'roti' }] } }, t);
  await pick('rajma'); await pick('chole'); await pick('kadhi');
  let [, r] = await call('POST', '/meal', { meal: 'dinner', action: 'undo' }, A); assert.ok(ids(r).includes('chole')); [, r] = await call('POST', '/meal', { meal: 'dinner', action: 'undo' }, B); assert.ok(ids(r).includes('rajma'));
  // Ravi says no rajma tomorrow: gone from the plate, stays away on "Show another", and is refused for others with a reason.
  [, r] = await call('POST', '/apply', { cards: [{ kind: 'notnow', dishId: 'rajma', date: N }] }, B); assert.ok(!ids(r).includes('rajma'));
  for (let i = 0; i < 6; i++) { [, r] = await call('POST', '/meal', { meal: 'dinner', action: 'fresh' }, A); assert.ok(!ids(r).includes('rajma')); }
  [, r] = await call('POST', '/apply', { cards: [{ kind: 'suggest', dishId: 'rajma', meal: 'dinner', date: N }] }, A); assert.match(r.message, /Ravi had asked for no rajma/i); await call('POST', '/apply', { cards: [{ kind: 'notnow', ing: 'cauliflower', date: N }] }, B); [, r] = await call('POST', '/apply', { cards: [{ kind: 'suggest', dishId: 'aloo-gobhi', meal: 'dinner', date: N }] }, A); assert.match(r.message, /Ravi asked for no gobhi/i);
  [, r] = await call('POST', '/apply', { cards: [{ kind: 'suggest', dishId: 'rajma', meal: 'dinner', date: N }] }, B); assert.equal(r.message, ''); assert.equal(r.plan.suggestions.length, 1);
  await call('POST', '/apply', { cards: [{ kind: 'suggest', dishId: 'rajma', meal: 'dinner', date: N }] }, B); const f = (await call('GET', '/feed?since=0', {}, A))[1].items.filter((x) => /suggests Rajma/.test(x.text)); assert.equal(f.length, 1);
  await pick('chole'); await call('POST', '/meal', { meal: 'dinner', action: 'out' }, B); [, r] = await call('POST', '/meal', { meal: 'dinner', action: 'restore' }, A); assert.ok(ids(r).includes('chole')); assert.equal(r.plan.meals.dinner.status, 'accepted');
  const k = r.plan.tasks[0].key; await call('POST', '/task', { key: k, action: 'take' }, A); assert.equal((await call('POST', '/task', { key: k, action: 'take' }, B))[0], 400);
  const [, talk] = await call('POST', '/talk', { text: 'chole nahi, kuch naya khilao', meal: 'dinner' }, A); assert.ok(talk.options.length && !talk.options.some((o) => o.dishIds.some((i) => i.dishId === 'chole'))); assert.match(talk.reply, /no chole/);
  assert.match((await call('POST', '/talk', { text: 'chicken bana do' }, A))[1].reply, /Chicken isn't something your home eats/);
  fs.rmSync(dir, { recursive: true });
});
