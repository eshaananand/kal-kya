// What homes commonly make, by kind of food. Only the order of the chips people tap when we ask "What do you usually make?".
import { DISHES, BY_ID, INGREDIENTS, ING_BY_ID, MEATS } from './dishes.js';
const TOP = {
  N: ['poha aloo-paratha poha-plain plain-paratha besan-chilla veg-sandwich bread-upma gobhi-paratha paneer-paratha moong-chilla aloo-puri omelette oats', 'aloo-gobhi bhindi aloo-matar jeera-aloo matar-paneer palak-paneer patta-gobhi baingan-bharta lauki kadhai-paneer', 'toor-dal rajma chole moong-dal kadhi chana-dal masoor-dal lobia', 'khichdi veg-pulao veg-biryani pav-bhaji', 'chicken-curry egg-curry butter-chicken fish-fry mutton-curry egg-bhurji chicken-biryani'],
  P: ['aloo-paratha gobhi-paratha paneer-paratha plain-paratha mooli-paratha methi-paratha aloo-puri besan-chilla veg-sandwich omelette dalia', 'aloo-gobhi palak-paneer matar-paneer bhindi sarson-saag aloo-matar baingan-bharta paneer-bhurji gajar-matar', 'dal-makhani rajma chole toor-dal kadhi moong-dal chana-dal', 'khichdi veg-pulao paneer-pulao', 'butter-chicken chicken-curry egg-curry fish-fry mutton-curry chicken-biryani'],
  S: ['idli dosa upma masala-dosa pongal uttapam medu-vada appam pesarattu rava-dosa lemon-rice-b omelette', 'beans-poriyal cabbage-poriyal potato-roast okra-fry-s carrot-poriyal avial brinjal-curry keerai beetroot-poriyal', 'sambar rasam pappu lauki-sambar moru mullangi-sambar', 'curd-rice lemon-rice bisi-bele tamarind-rice veg-biryani', 'chicken-fry fish-curry chicken-curry egg-curry prawn-curry chicken-biryani'],
  G: ['thepla dhokla poha handvo muthia besan-chilla sabudana aloo-puri veg-sandwich', 'flower-batata batata-bhaji sev-tameta ringan-ravaiya bhindi undhiyu guvar methi-bhaji lauki', 'guj-dal guj-kadhi moong-dal panchmel', 'khichdi dal-dhokli pav-bhaji', 'egg-curry chicken-curry fish-fry'],
  M: ['poha upma sabudana misal thalipeeth aloo-puri bread-upma veg-sandwich omelette', 'batata-bhaji bhindi matki-usal pithla bharli-vangi methi-bhaji palak-bhaji patta-gobhi flower-batata', 'amti toor-dal moong-dal masoor-dal', 'masala-bhat khichdi veg-pulao pav-bhaji', 'chicken-curry fish-curry egg-curry fish-fry mutton-curry prawn-curry chicken-biryani'],
  B: ['luchi koraishutir chirer-pulao veg-sandwich omelette oats', 'alur-dom aloo-posto begun-bhaja shukto phulkopir-dalna bandhakopi palong-shaak labra', 'musur-bengali cholar-dal moong-bhaja moong-dal', 'bengali-khichuri veg-pulao', 'macher-jhol chicken-curry doi-maach egg-curry ilish-bhapa prawn-curry mutton-curry'],
};
const SHOW = [12, 8, 6, 4, 6], GROUP = { breakfast: 0, sabzi: 1, dal: 2, sambar: 2, one: 3, nonveg: 4, nonvegone: 4 };
export const isMeat = (d) => d.ing.some((i) => MEATS.includes(i));
/** Chips for one meal: the common ones first (top), then everything else that fits. `ok` is the home's own food rules. */
export function common(regions, meal, ok) {
  const out = [];
  for (const g of meal === 'breakfast' ? [0] : [2, 1, 3, 4]) {
    const fits = (d) => d && GROUP[d.slot] === g && d.meals.includes(meal) && ok(d), lists = regions.map((r) => TOP[r][g].split(' ').map((i) => BY_ID[i]).filter(fits)), top = [];
    for (let i = 0; i < 12; i++) for (const l of lists) if (l[i] && !top.includes(l[i]) && top.length < SHOW[g] + (regions.length > 1 ? 2 : 0)) top.push(l[i]);
    const rest = DISHES.filter((d) => fits(d) && !top.includes(d) && !d.usesLeftover && (d.regions.includes('*') || d.regions.some((r) => regions.includes(r))));
    out.push(...top.map((d) => ({ id: d.id, name: d.name, meat: isMeat(d), g, top: true })), ...rest.map((d) => ({ id: d.id, name: d.name, meat: isMeat(d), g })));
  }
  return out;
}
/** Meat typed in a hurry is still meat. Read wide on purpose: a veg home must never be shown it as veg. */
export const meatWords = (t) => t.replace(/(?<!\p{L})(?:ch[iaeo]*c?k+[aeiou]*n|chikk?an|chkn)s?(?!\p{L})/gu, 'chicken').replace(/(?<!\p{L})m[uao]t{1,2}[aeou]*n(?!\p{L})/gu, 'mutton').replace(/(?<!\p{L})(?:fsh|fis|phish)(?!\p{L})/gu, 'fish').replace(/(?<!\p{L})(?:egs|eg)(?!\p{L})/gu, 'egg').replace(/(?<!\p{L})praw?ns?(?!\p{L})/gu, 'prawn');
const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A dish we have never heard of: what its name alone tells us about where it sits on the plate and what is in it. */
export function guess(name, meal) {
  const t = ` ${meatWords(name.toLowerCase())} `, ing = INGREDIENTS.filter((i) => [i.id.replace('-', ' '), ...i.names].some((w) => new RegExp(`(?<!\\p{L})${esc(w.toLowerCase())}s?(?!\\p{L})`, 'u').test(t))).map((i) => i.id), meat = ing.some((i) => MEATS.includes(i));
  const whole = /biryani|pulao|pulav|khichdi|\brice\b|chawal|noodle|maggi|pasta|pizza|burger|sandwich|\broll|momo|chowmein|manchurian|soup|macaroni|thali|dosa|idli|paratha|chilla|uttapam/.test(t);
  return { slot: meal === 'breakfast' ? 'breakfast' : whole ? (meat ? 'nonvegone' : 'one') : meat ? 'nonveg' : /\b(dal|daal|kadhi|curry|sambar|rasam|rajma|chole|chana)\b/.test(t) ? 'dal' : 'sabzi', ing: ing.filter((i) => ING_BY_ID[i] && !(['rice', 'roti'].includes(i) && !whole)) };
}
