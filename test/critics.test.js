// Each test here is something a critic, using the app as a real person, found wrong.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createApi } from '../server/src/api.js'; import { fileStore } from '../server/src/store.js'; import { BY_ID } from '../server/src/dishes.js'; import { clash } from '../server/src/pairs.js'; import * as E from '../server/src/engine.js';
const DAY = '2026-12-23', N = '2026-12-24', M3 = ['breakfast', 'lunch', 'dinner'];
const make = async (prefs = {}, at = '12:00') => {
  const h = createApi({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'kk'))), testClock: true }); let token = '';
  const call = async (m, u, b = {}) => { const [code, r] = await h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + token, 'x-now': `${DAY}T${at}:00Z` } }, m === 'GET' ? {} : { date: N, ...b }, 'ip' + Math.random()); assert.equal(code, 200, u + ' ' + JSON.stringify(r).slice(0, 200)); return r; };
  token = (await call('POST', '/circle', { name: 'Asha', prefs: { regions: ['N'], diet: 'nonveg', meats: ['chicken', 'egg', 'fish'], nonvegFreq: 'most', ...prefs } })).token;
  const say = (text, meal) => call('POST', '/talk', { text, asked: meal ? undefined : 'home', meal }), home = async (text) => { const r = await say(text); return { r, s: await call('POST', '/apply', { cards: r.cards }) }; };
  return { call, say, home, day: (d) => call('GET', '/state?date=' + d) };
};
const ids = (s, m) => (m ? [m] : M3).flatMap((x) => s.plan.meals[x].items.map((i) => i.dishId)), uses = (s, g) => ids(s).some((i) => BY_ID[i].ing.includes(g));
test('Curd that is finished is not on any plate', async () => {
  for (const regions of [['S'], ['S', 'N'], ['N'], ['G']]) { const { home, day } = await make({ regions }); await day(E.addDays(N, 1)); await day(E.addDays(N, 2)); const { s } = await home('no milk, curd is over');
    for (const x of [s, await day(E.addDays(N, 1)), await day(E.addDays(N, 2))]) assert.ok(!uses(x, 'curd'), regions + ' ' + ids(x)); }
});
test('Dosa batter means dosa for breakfast, alone on the plate, with nothing to keep ready', async () => {
  const { home } = await make({ regions: ['S'] }); const { s } = await home('ghar mein thoda palak aur dosa batter hai');
  assert.ok(ids(s, 'breakfast').includes('dosa'), ids(s)); assert.ok(!s.plan.tasks.some((t) => /batter/.test(t.text))); assert.ok(!ids(s, 'dinner').includes('dosa'));
  const { call } = await make({ regions: ['S'] }), d = await call('POST', '/apply', { cards: [{ kind: 'suggest', dishId: 'dosa', meal: 'dinner', date: N }] }); assert.ok(!d.plan.meals.dinner.items.some((i) => ['rice', 'roti', 'sabzi', 'dal'].includes(i.slot)), ids(d, 'dinner'));
});
test("Last night's chicken curry is eaten today, not cooked again", async () => {
  const { home, day } = await make({}, '04:00'); await day(DAY); const { s } = await home('leftover chicken curry from last night'); assert.match(s.message, /today/);
  const t = await day(DAY), all = M3.flatMap((m) => t.plan.meals[m].items); assert.ok(all.some((i) => /^Leftover chicken curry/.test(i.name)), all.map((i) => i.name).join());
  const m = M3.find((x) => t.plan.meals[x].items.some((i) => /^Leftover/.test(i.name))); assert.ok(t.plan.meals[m].items.some((i) => ['roti', 'rice'].includes(i.slot)));
});
test('Food this home does not eat is said plainly, not silently kept', async () => { const { home } = await make(); assert.match((await home('got some prawns')).s.message, /not in your food list/); });
test('Only the leftover in a line is a leftover', async () => {
  const { say } = await make(), r = await say('some ginger and leftover rice'), g = r.cards.find((k) => k.ing === 'ginger'), rice = r.cards.find((k) => (k.dishId || k.ing) === 'rice'); assert.equal(g.state, 'whole'); assert.equal(rice.state, 'leftover');
});
test('Spoiling food goes first, spoilt food is gone, kitchen words are not questions', async () => {
  for (const line of ['palak kharab hone wali hai', 'palak is going bad']) for (const regions of [['N'], ['G', 'N'], ['S'], ['B']]) { const { home } = await make({ regions }); assert.ok(uses((await home(line)).s, 'spinach'), line + regions); }
  const { say } = await make(); let r = await say('doodh fat gaya, tinda le aayi'); assert.equal(r.cards.find((k) => k.ing === 'milk').kind, 'gone'); assert.deepEqual(r.missed, []);
  r = await say('methi saaf karke kaat ke rakhi hai'); assert.deepEqual(r.missed, []); assert.equal(r.cards[0].state, 'cut'); assert.deepEqual((await say('half kg chicken in freezer')).missed, []);
});
test('Opening a meal again keeps the dish that was there', async () => {
  const { call } = await make(); const { options } = await call('POST', '/options', { meal: 'dinner' }); let s = await call('POST', '/apply', { cards: [], option: options[0] }); s = await call('POST', '/apply', { cards: [], option: options[1] });
  const was = ids(s, 'dinner'); s = await call('POST', '/meal', { meal: 'dinner', action: 'open' }); assert.equal(s.plan.meals.dinner.status, 'suggested'); assert.deepEqual(ids(s, 'dinner'), was);
});
test('Three ideas are three different meals, and never the one on the plate', async () => {
  for (const regions of [['N', 'G'], ['N'], ['S'], ['B'], ['M']]) { const { call, day } = await make({ regions, diet: 'veg' }), now = ids(await day(N), 'dinner').filter((i) => BY_ID[i].slot === 'sabzi'); const { options } = await call('POST', '/options', { meal: 'dinner', shown: now });
    const big = (o) => o.dishIds.map((d) => d.dishId).filter((i) => ['sabzi', 'one'].includes(BY_ID[i].slot)); for (let a = 0; a < 3; a++) for (let b = 0; b < a; b++) assert.ok(!big(options[a]).some((i) => big(options[b]).includes(i)), regions + JSON.stringify(options.map(big)));
    assert.ok(new Set(options.map((o) => o.dishIds.find((d) => ['dal', 'sambar', 'one'].includes(d.slot))?.dishId || o.names[0])).size >= 2, JSON.stringify(options.map((o) => o.names))); }
});
test('"Something light with palak" uses the palak, and choosing dinner leaves lunch alone', async () => {
  const { say, call, day } = await make({ diet: 'veg' }), before = ids(await day(N), 'lunch'), r = await say('kuch halka, palak wala', 'dinner'); assert.ok(r.options.length && r.options[0].dishIds.some((d) => BY_ID[d.dishId].ing.includes('spinach')), JSON.stringify(r.options.map((o) => o.names)));
  const s = await call('POST', '/apply', { cards: r.cards, option: r.options[0] }); assert.deepEqual(ids(s, 'lunch'), before); assert.ok(!/^Noted/.test(s.message));
});
test('Kaddu, mooli and sundal are not served beside chicken or egg', () => { for (const a of ['butter-chicken', 'egg-curry', 'pepper-chicken']) for (const b of ['kaddu', 'mooli-sabzi', 'sundal']) if (BY_ID[a]) assert.ok(clash(BY_ID[a], BY_ID[b], false)); assert.ok(clash(BY_ID['egg-bhurji'], BY_ID.sambar, false)); });
