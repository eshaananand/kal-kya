import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createApi } from '../server/src/api.js'; import { fileStore } from '../server/src/store.js';
const N = '2026-12-24', kinds = (r) => r.cards.map((k) => `${k.kind}:${k.dishId || k.ing || k.status}`).sort().join(' ');
const make = async (prefs = {}) => {
  const h = createApi({ store: fileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'kk'))), testClock: true, ai: { ready: () => true, ask: async () => { throw new Error('the guided questions must never call AI'); } } });
  let token = ''; const call = async (m, u, b = {}) => { const [code, r] = await h({ method: m, url: '/api' + u, headers: { authorization: 'Bearer ' + token, 'x-now': '2026-12-23T12:00:00Z' } }, { date: N, ...b }, 'ip' + Math.random()); return { code, ...r }; };
  token = (await call('POST', '/circle', { name: 'Asha', prefs: { regions: ['N'], diet: 'veg', avoid: ['peanut'], plates: { lunch: ['roti', 'dal', 'sabzi'], dinner: ['roti', 'dal', 'sabzi'] }, ...prefs } })).token;
  return { call, as: (t) => { token = t; }, say: (text, asked, pending) => call('POST', '/talk', { text, asked, pending }) };
};
test('Three questions: short answers need no verb', async () => {
  const { say } = await make();
  assert.equal(kinds(await say('aloo pyaaz gobhi', 'home')), 'kitchen:cauliflower kitchen:onion kitchen:potato');
  assert.equal(kinds(await say('आलू और पालक', 'home')), 'kitchen:potato kitchen:spinach');
  assert.equal(kinds(await say('aloo hai pyaaz nahi hai', 'home')), 'gone:onion kitchen:potato');
  assert.equal(kinds(await say('doodh aur tamatar', 'gone')), 'gone:milk gone:tomato');
  assert.equal(kinds(await say('paneer khatam ho gaya', 'gone')), 'gone:paneer');
  assert.equal(kinds(await say('chole', 'wish')), 'suggest:chole'); assert.equal(kinds(await say('bahar khayenge', 'wish')), 'status:out');
  assert.equal((await say('kuch halka', 'wish')).wish, 'light'); assert.equal(kinds(await say('kuch nahi', 'gone')), '');
});
test('A new word is asked once, then remembered', async () => {
  const { call, say } = await make(); let r = await say('aloo aur gublu hai', 'home'); assert.deepEqual(r.missed, ['gublu']); assert.equal(kinds(r), 'kitchen:potato');
  await call('POST', '/word', { word: 'gublu', as: 'same', ing: 'cauliflower' }); r = await say('aloo aur gublu hai', 'home'); assert.deepEqual(r.missed, []); assert.equal(kinds(r), 'kitchen:cauliflower kitchen:potato');
  await call('POST', '/word', { word: 'chimpu', as: 'dish', slot: 'sabzi', has: ['peanut'] }); r = await say('chimpu', 'wish'); assert.match(r.cards[0].problem, /peanut/, 'an avoided food in a new dish still blocks it');
  await call('POST', '/word', { word: 'suno', as: 'skip' }); assert.deepEqual((await say('blorp suno', 'home')).missed, ['blorp']);
  assert.equal((await call('POST', '/word', { word: '__proto__', as: 'skip' })).code, 400); assert.ok((await call('GET', '/names?q=gobh')).list.length);
});
test('The choices fit the home, and finished food goes on the buying list', async () => {
  const { call } = await make({ avoid: ['dairy'] }); let g = await call('GET', '/guide?date=' + N); assert.ok(g.home.length >= 10 && g.wishes.length >= 4);
  assert.ok(![...g.home, ...g.gone].some((x) => ['paneer', 'curd', 'milk', 'egg', 'chicken'].includes(x.ing)), 'nothing this home avoids');
  await call('POST', '/acceptAll', {}); // set first, so a finished item has to be bought
  await call('POST', '/apply', { cards: [{ kind: 'kitchen', ing: 'potato', state: 'whole' }, { kind: 'gone', ing: 'wheat' }] }); g = await call('GET', '/guide?date=' + N); assert.equal(g.home[0].ing, 'potato'); assert.ok(g.home[0].on); assert.ok(g.gone.find((x) => x.ing === 'wheat').on);
  let s = await call('GET', '/state?date=' + N); const t = s.plan.tasks.find((x) => x.key === 'get:wheat'); assert.ok(t, 'atta is on the list'); s = await call('POST', '/task', { key: t.key, action: 'done' }); g = await call('GET', '/guide?date=' + N); assert.ok(!g.gone.find((x) => x.ing === 'wheat').on);
  s = await call('POST', '/apply', { cards: [], wish: 'quick' }); assert.equal(s.plan.meals.dinner.status, 'suggested'); assert.ok(s.plan.meals.dinner.canUndo);
});
test('A taught dish is used only after every food rule was asked, and can be removed', async () => {
  const { call, say } = await make(); const teach = (o) => call('POST', '/word', { word: 'gublu', as: 'dish', slot: 'sabzi', has: [], ...o });
  await teach({}); assert.match((await say('gublu', 'wish')).cards[0].problem, /peanut/, 'never asked about peanut'); await call('POST', '/word', { word: 'Gublu', as: 'forget' });
  assert.deepEqual((await say('gublu', 'wish')).missed, ['gublu'], 'asks again after removal');
  await teach({ asked: ['peanut'] }); assert.equal((await say('gublu', 'wish')).cards[0].problem ?? null, null);
  const k = (await say('gublu', 'wish')).cards[0]; let s = await call('POST', '/apply', { cards: [{ kind: 'suggest', dishId: k.dishId, meal: 'dinner', date: N }] }); assert.ok(s.plan.meals.dinner.items.some((i) => i.dishId === k.dishId));
  s = await call('POST', '/prefs', { prefs: { avoid: ['peanut', 'sesame'] } }); assert.match((await say('gublu', 'wish')).cards[0].problem, /sesame/, 'a rule added later'); assert.ok(!s.plan.meals.dinner.items.some((i) => i.dishId === k.dishId), 'and it leaves the plan');
  const j = await make({ jain: true }); await j.call('POST', '/word', { word: 'gublu', as: 'dish', slot: 'sabzi', has: ['onion'], asked: ['peanut', 'jain'] }); assert.ok((await j.say('gublu', 'wish')).cards[0].problem);
});
test('A named dinner beats "something quick", and the family is told about a wish', async () => {
  const { call, as } = await make(); let s = await call('POST', '/apply', { wish: 'quick', cards: [{ kind: 'suggest', dishId: 'chole', meal: 'dinner', date: N }] }); assert.ok(s.plan.meals.dinner.items.some((i) => i.dishId === 'chole'));
  const ravi = (await call('POST', '/join', { code: (await call('GET', '/state')).code, name: 'Ravi' })).token; s = await call('POST', '/apply', { wish: 'quick', cards: [] }); assert.ok(s.plan.meals.dinner.canUndo); as(ravi); assert.match(JSON.stringify((await call('GET', '/feed?since=0')).items), /something quick/);
});
test('Something quick is really quick, also for a home that eats meat', async () => {
  for (const prefs of [{}, { diet: 'nonveg', meats: ['chicken'] }]) for (let i = 0; i < 12; i++) { const { call } = await make(prefs), s = await call('POST', '/apply', { wish: 'quick', cards: [] }); assert.ok(s.plan.meals.dinner.items.length); for (const x of s.plan.meals.dinner.items) assert.ok(x.mins <= 25, `${x.name} takes ${x.mins}`); }
});
