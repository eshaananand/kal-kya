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
test('After two weeks the ideas fit the home, and looking ahead does not freeze old ones', async () => {
  let right = [0, 0], n = [0, 0]; const no = ['potato', 'spinach'], bad = (i) => BY_ID[i.dishId].ing.some((g) => no.includes(g));
  for (const regions of [['N'], ['G'], ['S'], ['M']]) { const h = createApi({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'kk'))), testClock: true }); let token = '', day = '2026-12-01';
    const call = async (m, u, b) => { const [code, r] = await h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + token, 'x-now': day + 'T13:00:00Z' } }, b || {}, 'ip' + Math.random()); assert.equal(code, 200, JSON.stringify(r).slice(0, 200)); return r; };
    token = (await call('POST', '/circle', { name: 'A', prefs: { regions, diet: 'veg' } })).token;
    for (let i = 0; i < 16; i++) { day = E.addDays('2026-12-01', i); const D = E.addDays(day, 1); let s = await call('GET', '/state?date=' + D); if (i % 3 === 0) for (let k = 2; k < 7; k++) await call('GET', '/state?date=' + E.addDays(day, k));
      for (const m of ['lunch', 'dinner']) { const w = i < 4 ? 0 : i > 11 ? 1 : -1, x = s.plan.meals[m].items.filter(bad); if (w >= 0) { n[w]++; if (!x.length) right[w]++; }
        for (const i1 of x) { const { list } = await call('GET', `/alternatives?date=${D}&meal=${m}&slot=${i1.slot}&dishId=${i1.dishId}`), to = list.find((y) => !bad(y)); if (to) s = await call('POST', '/meal', { date: D, meal: m, action: 'swap', slot: i1.slot, dishId: i1.dishId, to: to.dishId }); } } // the plate must not change under the finger
      await call('POST', '/acceptAll', { date: D }); } }
  assert.ok(right[1] / n[1] >= 0.9, `after two weeks ${right[1]} of ${n[1]}`); assert.ok(right[1] / n[1] > right[0] / n[0], `${right} of ${n}`);
});
test('Living with it: palak once, buying list, wishes, non-veg days, corrections', async () => {
  const h = createApi({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'kk'))), testClock: true }); let token = '', at = '2026-12-01T13:30:00Z';
  const call = async (m, u, b) => { const [code, r] = await h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + token, 'x-now': at } }, b || {}, 'ip' + Math.random()); assert.equal(code, 200, JSON.stringify(r).slice(0, 200)); return r; }, day = (n) => E.addDays('2026-12-01', n - 1), go = (n, t = '13:30') => { at = `${day(n)}T${t}:00Z`; }, has = (s, g) => ids(s).some((i) => BY_ID[i].ing.includes(g));
  token = (await call('POST', '/circle', { name: 'R', prefs: { regions: ['N'], diet: 'nonveg', meats: ['chicken', 'egg', 'fish'], nonvegFreq: 'few' } })).token;
  let r = await call('POST', '/talk', { text: 'palak kharab hone wali hai', asked: 'home', date: day(2) }), s = await call('POST', '/apply', { cards: r.cards, date: day(2) }), n = has(s, 'spinach') ? 1 : 0; for (const d of [3, 4, 5]) if ((await call('GET', '/state?date=' + day(d))).plan.meals.lunch.items.concat((await call('GET', '/state?date=' + day(d))).plan.meals.dinner.items).some((i) => /palak/i.test(i.why || ''))) n++; assert.equal(n, 1, 'one bunch, one meal');
  await call('POST', '/acceptAll', { date: day(2) }); go(3); s = await call('GET', '/state?date=' + day(4)); assert.ok(!s.kitchen.some((k) => k.name === 'Palak'), 'cooked, so no longer listed');
  r = await call('POST', '/talk', { text: 'chicken hai', asked: 'home', date: day(4) }); await call('POST', '/apply', { cards: r.cards, date: day(4) });
  go(10); await call('POST', '/apply', { date: day(11), cards: [{ kind: 'suggest', dishId: 'chicken-curry', meal: 'dinner', date: day(11) }] }); s = await call('GET', '/state?date=' + day(11)); assert.ok(s.plan.tasks.some((t) => t.key === 'get:chicken'), 'week-old chicken has to be bought again');
  r = await call('POST', '/talk', { text: 'paneer', want: true, meal: 'dinner', date: day(12) }); assert.equal(r.cards.length, 0, 'a wish is not stock'); assert.ok(r.options.every((o) => o.dishIds.some((d) => BY_ID[d.dishId].ing.includes('paneer'))), JSON.stringify(r.options.map((o) => o.names)));
  r = await call('POST', '/talk', { text: 'egg', want: true, meal: 'lunch', date: day(12) }); assert.ok(r.options.length && r.options.every((o) => o.dishIds.some((d) => BY_ID[d.dishId].ing.includes('egg'))), JSON.stringify(r.options.map((o) => o.names)));
  go(11, '02:30'); s = await call('GET', '/state?date=auto'); assert.equal(s.plan.date, day(11), 'morning opens on today'); assert.ok(!s.madeAsk, 'dinner is not over at 8 AM'); go(11); assert.equal((await call('GET', '/state?date=auto')).plan.date, day(12));
  s = await call('GET', '/state?date=' + day(12)); const x = s.plan.meals.dinner.items.find((i) => ['sabzi', 'dal', 'nonveg'].includes(i.slot)), { list } = await call('GET', `/alternatives?date=${day(12)}&meal=dinner&slot=${x.slot}&dishId=${x.dishId}`); await call('POST', '/meal', { date: day(12), meal: 'dinner', action: 'swap', slot: x.slot, dishId: x.dishId, to: list[0].dishId });
  let l = await call('GET', '/learned'); assert.ok(l.fav.dinner.some((d) => d.id === list[0].dishId)); assert.ok(l.less.some((d) => d.id === x.dishId)); await call('POST', '/forget', { id: x.dishId }); l = await call('GET', '/learned'); assert.ok(!l.less.some((d) => d.id === x.dishId));
});
test('Non-veg comes as often as the home said, whatever breakfast is', () => {
  for (const [f, lo, hi] of [['few', 5, 7], ['most', 11, 13]]) for (const r of ['N', 'S', 'M', 'B']) { const c = { id: r + f, prefs: { diet: 'nonveg', regions: [r], meats: ['chicken', 'egg', 'fish'], nonvegFreq: f }, plans: {}, activeDays: [], kitchen: [], never: [], taste: {} }; let n = 0;
    for (let i = 1; i < 15; i++) { c.activeDays.push(E.addDays('2026-12-01', i - 1)); const p = E.ensurePlan(c, E.addDays('2026-12-01', i)); if (['lunch', 'dinner'].some((m) => p.meals[m].items.some((x) => ['nonveg', 'nonvegone'].includes(BY_ID[x.dishId].slot)))) n++; } assert.ok(n >= lo && n <= hi, `${r} ${f}: ${n}`); }
});
