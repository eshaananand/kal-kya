// Which dishes belong on one plate. Facts gathered from home menus and thali guides of each region (December 2026).
// Only dishes with a strong habit are listed. Everything else follows the general rules in beside().
const L = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.split(' ').filter(Boolean)]));

// These go only with the dishes named here. An empty list means: no second main dish.
export const WITH = L({
  chole: '', rajma: 'jeera-aloo aloo-gobhi bhindi gobhi-sabzi', 'kala-chana': 'kaddu jeera-aloo', lobia: 'jeera-aloo bhindi gobhi-sabzi aloo-gobhi patta-gobhi',
  kadhi: 'jeera-aloo aloo-methi bhindi aloo-gobhi', 'dal-makhani': 'jeera-aloo aloo-gobhi bhindi bhindi-masala gobhi-matar paneer-tikka',
  'guj-kadhi': 'batata-bhaji bhindi guvar ringan-ravaiya patta-gobhi undhiyu kaddu flower-batata methi-bhaji palak-bhaji', 'cholar-dal': 'begun-bhaja alur-dom gobhi-sabzi aloo-posto phulkopir-dalna bandhakopi',
  'dal-palak': 'jeera-aloo aloo-gobhi bhindi gobhi-sabzi gajar-matar aloo-shimla gobhi-matar', 'lauki-dal': 'jeera-aloo aloo-gobhi aloo-methi bhindi karela gobhi-sabzi',
  'sarson-saag': '', undhiyu: 'guj-kadhi', pithla: '', 'matki-usal': '', 'soya-chunks': '', 'dhokar-dalna': '', sundal: 'rasam',
  shukto: 'musur-bengali moong-bhaja masoor-dal moong-dal', 'paneer-tikka': 'dal-makhani toor-dal chana-dal',
  'palak-paneer': 'toor-dal moong-dal masoor-dal chana-dal', 'matar-paneer': 'toor-dal moong-dal masoor-dal chana-dal', 'kadhai-paneer': 'toor-dal moong-dal masoor-dal chana-dal',
  'paneer-butter-masala': 'toor-dal', 'shahi-paneer': 'toor-dal', 'lauki-kofta': 'toor-dal moong-dal', 'methi-malai': 'toor-dal moong-dal', 'mushroom-matar': 'toor-dal moong-dal masoor-dal',
  'sev-tameta': 'guj-dal moong-dal', 'brinjal-curry': 'pappu rasam', moru: 'cabbage-poriyal beans-poriyal carrot-poriyal beetroot-poriyal potato-roast okra-fry-s keerai capsicum-poriyal cauliflower-poriyal',
  'vatha-kuzhambu': 'keerai kootu potato-roast okra-fry-s cabbage-poriyal beans-poriyal avial beetroot-poriyal capsicum-poriyal pumpkin-kootu cauliflower-poriyal', rasam: 'potato-roast kootu keerai beans-poriyal cabbage-poriyal carrot-poriyal okra-fry-s brinjal-curry sundal avial capsicum-poriyal pumpkin-kootu cauliflower-poriyal',
});
// A full meal with bread or rice and something fresh. No sabzi (or no dal) needed beside it.
export const ALONE = { chole: ['kachumber', 'cucumber-raita'], rajma: ['kachumber', 'boondi-raita'], 'kala-chana': ['kachumber', 'cucumber-salad'], lobia: ['kachumber', 'cucumber-raita'] };
export const NODAL = { 'sarson-saag': ['jaggery'], undhiyu: [], pithla: ['kachumber'], 'matki-usal': ['kachumber'], 'soya-chunks': ['kachumber'], 'dhokar-dalna': ['tomato-salad'] };
// What is served beside a one-pot dish.
export const SIDE = { khichdi: ['curd', 'papad'], 'bengali-khichuri': ['begun-bhaja', 'papad'], 'veg-pulao': ['cucumber-raita', 'curd'], 'paneer-pulao': ['boondi-raita', 'curd'], 'veg-biryani': ['cucumber-raita', 'curd'],
  'chicken-biryani': ['cucumber-raita', 'curd'], 'egg-biryani': ['cucumber-raita', 'curd'], 'mutton-biryani': ['cucumber-raita', 'curd'], 'masala-bhat': ['curd', 'papad'], 'bisi-bele': ['papad'], 'lemon-rice': ['papad'], 'tamarind-rice': ['papad'], 'curd-rice': ['pickle'] };
// Bread or rice, best first. '!' means it is hardly ever eaten with anything else.
export const BREAD = L({
  chole: 'bhature puri jeera-rice rice roti', rajma: 'rice jeera-rice roti', 'kala-chana': 'puri roti rice', kadhi: 'rice jeera-rice roti', 'dal-makhani': 'naan jeera-rice roti rice', lobia: 'roti rice jeera-rice',
  'sarson-saag': '! makki-roti', undhiyu: '! puri roti', pithla: '! jowar-bhakri bajra-roti roti', 'bharli-vangi': 'jowar-bhakri roti', 'baingan-bharta': 'bajra-roti roti rice', 'ringan-ravaiya': 'bajra-roti roti',
  'butter-chicken': 'naan roti jeera-rice', 'paneer-butter-masala': 'naan roti jeera-rice', 'shahi-paneer': 'naan roti jeera-rice', 'cholar-dal': 'puri rice', 'alur-dom': 'puri rice roti', kaddu: 'puri roti',
  'fish-curry': 'rice', 'macher-jhol': 'rice', 'doi-maach': 'rice', 'ilish-bhapa': 'rice', 'prawn-curry': 'rice', rasam: 'rice', sambar: 'rice', 'mullangi-sambar': 'rice', 'lauki-sambar': 'rice', moru: 'rice', 'vatha-kuzhambu': 'rice', pappu: 'rice',
});
// Bhature, naan, makki roti and puri come only with the dishes that name them.
const RARE = ['bhature', 'naan', 'makki-roti', 'puri'];
export const strayBread = (b, dishes) => RARE.includes(b.id) && !dishes.some((d) => BREAD[d.id]?.includes(b.id));
const MEATS = ['chicken', 'mutton', 'fish', 'prawn', 'egg'], BIG = ['chole', 'rajma', 'kala-chana', 'lobia', 'kadhi', 'dal-makhani', 'guj-kadhi', 'moru'];
// Sweet or humble sabzis and snacks that are not served beside chicken, egg or fish.
const PLAIN = ['kaddu', 'mooli-sabzi', 'sundal', 'karela', 'vatha-kuzhambu'];
const CORE = ['besan', 'curd', 'paneer', 'moong', 'chana-dal'], MAIN = ['nonveg', 'sabzi', 'dal', 'sambar'];
const meat = (d) => d.ing.some((i) => MEATS.includes(i)), sea = (d) => d.ing.some((i) => i === 'fish' || i === 'prawn');
const ok = (a, b) => !WITH[a.id] || WITH[a.id].includes(b.id);
/** True when two main dishes do not belong on one plate. */
export function clash(a, b, mixed = false) {
  if (a.id === b.id || !MAIN.includes(a.slot) || !MAIN.includes(b.slot) || a.custom || b.custom) return false;
  if (meat(a) !== meat(b)) {
    const m = meat(a) ? a : b, v = meat(a) ? b : a;
    if (PLAIN.includes(v.id) || (m.id === 'egg-bhurji' && v.slot === 'sambar')) return true;
    if (BIG.includes(v.id) || NODAL[v.id] || v.id === 'brinjal-curry' || v.id === 'paneer-tikka') return true;
    return v.ing.includes('paneer') && (!mixed || sea(m)); // where someone eats only veg, paneer is their main dish
  }
  return !(ok(a, b) && ok(b, a));
}
/** How well a dish sits beside one already chosen. Higher is better. */
export function beside(d, x, date, mixed) {
  if (clash(d, x, mixed)) return -20;
  const starch = (y) => y.slot === 'roti' || y.slot === 'rice';
  if (starch(d) !== starch(x)) {
    const [b, m] = starch(d) ? [d, x] : [x, d], l = BREAD[m.id]; if (!l) return 0;
    const must = l[0] === '!', names = must ? l.slice(1) : l, at = names.indexOf(b.id), winter = [11, 12, 1, 2].includes(+String(date).slice(5, 7));
    if (at < 0) return -8; if (b.id === 'bajra-roti' && !winter) return 0;
    return at ? (b.id === 'roti' || b.id === 'rice' ? 0 : 3) : must ? 18 : 7;
  }
  if (sea(d) !== sea(x) && (d.slot === 'curd' || x.slot === 'curd')) return -20; // most homes keep curd away from fish
  return MAIN.includes(d.slot) && MAIN.includes(x.slot) && d.ing.some((i) => CORE.includes(i) && x.ing.includes(i)) ? -6 : 0;
}
