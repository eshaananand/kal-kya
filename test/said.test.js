// Real sentences from the persona testers. Each one was misread once.
import test from 'node:test'; import assert from 'node:assert/strict';
import * as E from '../server/src/engine.js'; import { understand } from '../server/src/understand.js';
const T = '2026-12-23', N = '2026-12-24';
const CASES = {
  'rajma nahi': 'notnow:rajma', 'chicken nahi': 'notnow:chicken', 'आज मंगलवार है, अंडा नहीं': 'notnow:egg', 'chicken bana do': 'suggest:chicken-curry', 'dinner chicken': 'suggest:chicken-curry',
  'nahi chahiye': 'hint:no', 'theek hai': 'hint:yes', undo: 'hint:undo', 'kuch jaldi wala': 'wish:quick', 'halka kuch': 'wish:light', 'kuch bhi': 'wish:any', 'sabzi change': 'wish:new',
  'मुझे हल्का चाहिए, मूंग दाल बना दो': 'suggest:moong-dal', 'दाल चावल': 'suggest:toor-dal suggest:rice',
  'Tinda bachche nahi khaate, tinda mat dikhana please': 'avoid:tinda', 'Mooli humare ghar mein koi nahi khaata': 'avoid:radish', 'Kaddu kisi ko pasand nahi hai yahan': 'avoid:pumpkin',
  'chole nahi, kuch naya khilao': 'notnow:chole wish:new', 'Lobia bachche ko pasand nahi aaya, rajma theek hai': 'avoid:lobia suggest:rajma', 'Mooli ka paratha? hmm, nahi': 'notnow:mooli-paratha',
  'Mera beta ko peanut se allergy hai, poha mein mungfali mat daalna': 'avoid:peanut', 'Kya main poha bana sakti hoon Sunday ko?': 'suggest:poha',
  'Kal dopahar mein hum bahar kha rahe hain, meri nanad ke ghar, toh lunch mat banana': 'status:lunch:out', "Thursday ko New Year's Eve hai, raat ko bahar dinner karenge": 'status:dinner:out',
  'Chole kaafi bach gaye hain mehmaanon ke baad': 'kitchen:chole:leftover', 'Aaj lunch ki chana dal bach gayi hai': 'kitchen:chana-dal:leftover', 'tiffin ke liye kuch sukha sa sabzi chahiye': 'wish:dry', 'Kal husband ghar pe hi hain, tiffin nahi banega': 'hint:tiffin',
  'Friday ko pyaz lehsun nahi khaati main': 'notnow:onion notnow:garlic', 'kal राजमा चावल बना लूँ': 'suggest:rajma suggest:rice', 'Kal nashte mein puri aloo bana dungi': 'suggest:aloo-puri', 'Chole ke saath bhature ya puri chalegi, roti nahi': 'suggest:chole suggest:bhature notnow:roti',
  'Sarson ka saag banana hai kal raat': 'suggest:sarson-saag', 'Paneer bahut ho gaya is hafte, thoda break do': 'notnow:paneer', 'Matar khatam ho gaye, palak bhi': 'gone:peas gone:spinach', 'Bhindi ab sardi mein kahan milti hai': 'notnow:okra', 'Sorry, dal makhani nahi, kadhi bana lete hain': 'notnow:dal-makhani suggest:kadhi',
};
test('reads the sentences the testers tried', () => {
  for (const [t, want] of Object.entries(CASES)) {
    const c = { id: 'x', prefs: { diet: 'nonveg', meats: ['chicken', 'egg'], regions: ['N', 'P'], plates: {} }, plans: {}, kitchen: [], never: [] }, u = understand(c, t, { today: T, date: N });
    const got = [...u.cards.map((k) => `${k.kind}:${k.dishId || k.ing || k.meal}${k.state || k.status ? ':' + (k.state || k.status) : ''}`), ...(u.wish ? ['wish:' + u.wish] : []), ...(!u.cards.length && u.hint ? ['hint:' + u.hint] : [])].sort();
    assert.deepEqual(got, want.split(' ').sort(), t);
  }
});
test('a day\'s other meals do not repeat the same dal or sabzi', () => { for (let f = 0; f < 60; f++) { const c = { id: 'h' + f, prefs: { diet: 'veg', regions: ['N'], plates: { lunch: ['roti', 'dal', 'sabzi'], dinner: ['roti', 'dal', 'sabzi'] } }, plans: {}, kitchen: [], never: [] }; for (let d = 1; d <= 7; d++) { const p = E.ensurePlan(c, E.addDays(T, d)).meals, main = (m) => p[m].items.filter((i) => ['dal', 'sabzi'].includes(i.slot)).map((i) => i.dishId); assert.ok(!main('lunch').some((x) => main('dinner').includes(x)), JSON.stringify(p)); for (const m of ['lunch', 'dinner']) for (const i of p[m].items) assert.ok(!E.dishOf(c, i.dishId).ing.includes('tinda'), 'tinda in December'); } } });
test('day names and a soft no', () => { const c = { id: 'x', prefs: { diet: 'veg', regions: ['N'], plates: {} }, plans: {}, kitchen: [], never: [] }, u = (t) => understand(c, t, { today: T, date: N }); assert.equal(u('Shaniwar ko chole bana do').cards[0].date, '2026-12-26'); assert.equal(u('Mangal ko kadhi').cards[0].date, '2026-12-29'); assert.deepEqual(u('Kal dal makhni na bane to accha hai').cards.map((k) => k.kind), ['notnow']); assert.equal(u('Sat sri akal').hint, 'chat'); });
test('long, messy messages: many items, no commas, changes of mind, spelling, follow-ups', () => {
  const c = { id: 'x', prefs: { diet: 'nonveg', meats: ['egg', 'chicken'], regions: ['N', 'P'], plates: {} }, plans: {}, kitchen: [], never: [] }, u = (t, pending) => understand(c, t, { today: T, date: N, pending });
  const s = (r) => r.cards.map((k) => `${k.kind}:${k.dishId || k.ing || k.name || k.meal}${k.state && k.state !== 'whole' ? ':' + k.state : ''}`).sort().join(' '), is = (t, w, p) => assert.equal(s(u(t, p)), w.split(' ').sort().join(' '), t);
  is('मेरे पास आलू है गोभी है पनीर नहीं है टमाटर खत्म हो गए दही रखा है और भिंडी कटी हुई है', 'kitchen:potato kitchen:cauliflower gone:paneer gone:tomato kitchen:curd kitchen:okra:cut');
  is('aloo hai pyaaz hai tamatar nahi hai palak hai lekin paneer nahi hai aur dal bachi hai subah ki kal kya banau', 'kitchen:potato kitchen:onion gone:tomato kitchen:spinach gone:paneer kitchen:toor-dal:leftover');
  assert.equal(u('dal bachi hai subah ki kal kya banau').cards[0].cooked, T);
  is('Gobhi hai, nahi gobhi nahi hai patta gobhi hai, matar bhi hai, chawal bache hain, aur haan paneer bhi rakha hai', 'gone:cauliflower kitchen:cabbage kitchen:peas kitchen:rice:leftover kitchen:paneer');
  is('Rajma banana hai kal, nahi rajma nahi chole bana do, nahi chodo dal hi bana do aur saath mein aloo gobhi', 'notnow:rajma notnow:chole suggest:toor-dal suggest:aloo-gobhi');
  is('doodh khatam dahi hai ande hain 4 bread hai aur thoda sa makhan, nashte mein kya banaun', 'gone:milk kitchen:curd kitchen:egg kitchen:bread kitchen:butter');
  is('alu gobi mattar panner tamater sab hai bas pyaz nhi hai', 'kitchen:potato kitchen:cauliflower kitchen:peas kitchen:paneer kitchen:tomato gone:onion');
  is('i have potato and paneer but no tomato', 'kitchen:potato kitchen:paneer gone:tomato');
  is('pizza bana do', 'suggest:pizza');
  const one = u('aloo hai gobhi hai palak hai'); is('gobhi nahi hai matar hai', 'kitchen:potato kitchen:spinach gone:cauliflower kitchen:peas', one.cards);
  for (const ok of ['khana bana do please', 'aaj bahut kaam tha', 'mummy ghar pe hain']) assert.equal(u(ok).fixed.length, 0, ok);
});
test('allergies in any wording, "no X" only for now, and corrections in the next message', () => {
  const c = { id: 'x', prefs: { diet: 'nonveg', meats: ['egg', 'chicken', 'fish', 'mutton', 'prawn'], regions: ['N'], plates: {} }, plans: {}, kitchen: [], never: [] }, run = (t, pending) => understand(c, t, { today: T, date: N, pending });
  const s = (r) => r.cards.map((k) => `${k.kind}:${k.dishId || k.ing || k.name || k.status}${k.kind === 'suggest' || k.kind === 'status' ? `:${k.meal || ''}:${k.date.slice(8)}` : ''}`).sort().join(' '), is = (t, w, p) => assert.equal(s(run(t, p)), w.split(' ').filter(Boolean).sort().join(' '), t);
  for (const [t, w] of [['जिंगा खाने से मेरे पति की तबीयत खराब हो जाती है', 'avoid:prawn'], ['kaju badam bilkul mana hai doctor ne bola hai', 'avoid:cashew avoid:almond'], ['ghar pe aloo hai aur til se mujhe khujli hoti hai', 'kitchen:potato avoid:sesame'], ['ammi ko doodh wali cheezein suit nahi karti', 'avoid:dairy'], ['eggs make my son sick', 'avoid:egg'], ['my son is allergic to nuts and peanuts', 'avoid:nuts avoid:peanut'], ['he cannot eat nuts', 'avoid:nuts'], ['chingri khabo na, kokhono na', 'avoid:prawn'], ['bateta nathi khata', 'avoid:potato']]) is(t, w);
  assert.equal(run('allergy hai bete ko').hint, 'allergy');
  is('we have eggs bread and milk no butter left', 'kitchen:egg kitchen:bread kitchen:milk gone:butter'); is('tomorrow breakfast poha no onion', 'suggest:poha:breakfast:24 notnow:onion'); is('no carrots', 'notnow:carrot'); is('kisi ko pasand nahi beans hai lauki hai', 'kitchen:beans kitchen:bottlegourd'); is('Paneer is there, palak is finished', 'kitchen:paneer gone:spinach');
  is('friday nahi saturday', 'suggest:rajma::26', run('friday ko rajma bana do').cards); is('ulta kar do', 'suggest:dal-makhani:lunch:24 suggest:kadhi:dinner:24', run('dinner mein dal makhani lunch mein kadhi').cards); is('saturday dinner out not lunch', 'status:out:dinner:26', run('saturday lunch bahar khayenge').cards);
  is('nahi nahi chicken nahi egg curry bana do', 'kitchen:potato kitchen:spinach notnow:chicken-curry notnow:chicken suggest:egg-curry:dinner:24', run('aloo hai palak hai raat ko chicken curry').cards);
});
test('a correction keeps everything else on the list', () => {
  const c = { id: 'x', prefs: { diet: 'veg', regions: ['N'], plates: {} }, plans: {}, kitchen: [], never: [] }, a = understand(c, 'aloo hai pyaaz hai paneer khatam chawal bache hain', { today: T, date: N }).cards;
  assert.equal(understand(c, 'Nahi, tamatar bhi khatam hai', { today: T, date: N, pending: a }).cards.map((k) => `${k.kind}:${k.ing}`).join(' '), 'kitchen:potato kitchen:onion gone:paneer kitchen:rice gone:tomato');
});
