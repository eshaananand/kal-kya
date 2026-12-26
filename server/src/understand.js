// Works without AI: finds ingredients, dishes, meals, days and intent in English, Hinglish or Hindi.
import { INGREDIENTS, ALLERGENS, MEATS, label } from './dishes.js';
import { allDishes, addDays, dow, blocked, candidates } from './engine.js';

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const norm = (s) => s.toLowerCase().normalize('NFC').replace(/ज़/g, 'ज़').replace(/[“”"!?]/g, ' ').replace(/\s+/g, ' ').trim();
// Common other spellings, from typing and from speech-to-text.
const SPELL = { aalo: 'aloo', aalloo: 'aloo', alloo: 'aloo', mater: 'matar', mattar: 'matar', muttar: 'matar', gobee: 'gobhi', gobhee: 'gobhi', gobbi: 'gobhi', timatar: 'tamatar', tamater: 'tamatar', piyaz: 'pyaz', pyaj: 'pyaz', dinr: 'dinner', diner: 'dinner', dinnar: 'dinner', lunh: 'lunch', lanch: 'lunch', satrday: 'saturday', saterday: 'saturday', fryday: 'friday', sundy: 'sunday', mondy: 'monday', wensday: 'wednesday', cury: 'curry', dall: 'dal', makhni: 'makhani', phoha: 'poha', potatos: 'potatoes', tomatos: 'tomatoes', panner: 'paneer', paner: 'paneer', he: 'hai', hei: 'hai', hain: 'hain', hn: 'hain', khtm: 'khatam', khatum: 'khatam', ktm: 'khatam', omlet: 'omelette', omlette: 'omelette', parantha: 'paratha', paranthe: 'paratha', prantha: 'paratha', parathas: 'paratha', halva: 'halwa', makhni: 'makhani', panir: 'paneer', paner: 'paneer', chiken: 'chicken', chikan: 'chicken', kari: 'curry', kadhai: 'kadai', gaajar: 'gajar', dinar: 'dinner', nasta: 'nashta', keema: 'mutton', kheema: 'mutton', machhi: 'fish', macchi: 'fish', sabji: 'sabzi', subzi: 'sabzi', bhujia: 'bhurji', parson: 'parso', parsoon: 'parso', nai: 'nahi', nhi: 'nahi', nahin: 'nahi', naa: 'nahi', chhole: 'chole', chholey: 'chole', rajmah: 'rajma', aalu: 'aloo', bnao: 'banao', bna: 'bana', hor: 'aur', banawan: 'banau', banaiye: 'banaye', banawa: 'banau' };
// "No", "finished" and "have" as said in other kitchens, turned into the words the rest of this file knows.
const PHRASE = [[/\b(?:khabo na|khai na|khay na|khaye na|khabe na|nathi khata|nathi khati|nathi khatu|saapida maattom|saapida mattom|saapidamaattan|(?:can ?not|can't|cant|does not|doesn't|don't|do not|never) eats?|nahi kha sakt[aei])\b/g, 'pasand nahi'], [/\b(?:kokhono na|kyarey nahi|eppovum vendaam|kabhi mat|bilkul nahi khaa?t[aei])\b/g, 'kabhi nahi'], [/\b(?:mat|nahi) hata(?:o|na|iye)\b/g, 'rakhna'], [/\b(?:theendhu pochu|theernthu pochu|puro thai gayu|shesh)\b/g, 'khatam'], [/\b(?:vadhi che|vadhyu che|beche geche|irukku meedhi)\b/g, 'bacha hai'], [/\b(?:vendaam|venda|venam)\b/g, 'nahi chahiye'], [/\b(?:nei|illa|illai|nathi)\b/g, 'nahi hai'], [/\b(?:che|ache|aache|irukku)\b/g, 'hai']];
const spell = (t) => PHRASE.reduce((x, [r, w]) => x.replace(r, w), t).replace(/kuch hor/g, 'kuch aur').replace(/kuch aur/g, 'kuch_aur').replace(/\p{L}+/gu, (w) => (Object.hasOwn(SPELL, w) ? SPELL[w] : w));
const PART = /[\p{L}\p{M}\p{N}]/u; // a name counts only as a whole word; plain search is far quicker than one pattern per name
const COMMON = new Set(); // every word this file already knows, so spelling repair leaves it alone
const any = (list) => { for (const w of list) for (const x of w.split(' ')) COMMON.add(x); return new RegExp(`(?<![\\p{L}\\p{M}])(?:${list.map(esc).join('|')})(?![\\p{L}\\p{M}])`, 'u'); };

const CUT = any(['kaat', 'kaat ke', 'kaati','cut', 'kati', 'kata', 'kate', 'katti', 'kaati', 'chopped', 'cutted', 'kat', 'कटी', 'कटा', 'कटे', 'कट', 'काट', 'कट्स']);
const LEFT = any(['leftover', 'left over', 'leftovers', 'bacha', 'bache', 'bachi', 'bacha hua', 'left', 'cooked', 'bach', 'bach gaya', 'bachi hui', 'पका', 'पके', 'बचा', 'बचे', 'बची', 'बच', 'लेफ्टओवर', 'लेफ्ट ओवर']);
const SOON = /(?:kharab|khrab) (?:hone|ho rah|ho ja)|going bad|about to (?:spoil|go bad)|use (?:it |them |this )?(?:first|soon|up)\b|jaldi (?:khatam|use|bana|pak)|(?:खराब|ख़राब) (?:होने|हो रह|हो जा)/;
const GONE = any(['fat gaya', 'fat gayi', 'phat gaya', 'phat gayi', 'फट गया', 'spoiled', 'spoilt', 'went bad', 'gone bad', 'rotten', 'khatam', 'khatm', 'sad gaya', 'sad gaye', 'sad gayi', 'kharab ho gaya', 'kharab ho gaye', 'kharab ho gayi', 'phenk diya', 'phenk di', 'phenk diye', 'सड़ गया', 'सड़ गए', 'खराब हो गया', 'खराब हो गई', 'खराब हो गए', 'फेंक दिया', 'finished', 'over', 'no more', 'nahi hai', 'nahi hain', 'nahi bacha', 'nahi bache', 'nahi bachi', "don't have", 'dont have', 'खत्म', 'ख़त्म', 'नहीं है', 'नहीं हैं', 'नहीं बचा', 'नहीं बची', 'नहीं बचे']);
const NOT = any(['no', 'without', 'not', 'hate', 'hates', 'dislikes', 'allergic', 'allergy', 'avoid', 'bina', 'बिना', 'एलर्जी']);
const DISLIKE = any(['khujli', 'suit nahi', 'suit nahin', 'mana hai', 'mana kiya', 'mana kar', 'parhez', 'tabiyat kharab', 'tabiyat bigad', 'tabiyat khrab', 'bimar ho', 'beemar ho', 'reaction', 'sick', 'intolerant', 'intolerance', 'rash', 'saans phool', 'खुजली', 'सूट नहीं', 'मना है', 'मना किया', 'परहेज', 'परहेज़', 'तबीयत खराब', 'तबियत खराब', 'तबीयत बिगड़', 'बीमार हो', 'सांस फूल', 'एलर्जिक', 'hates', 'dislikes', "doesn't like", 'doesnt like', "doesn't eat", 'doesnt eat', 'allergic', 'allergy', 'एलर्जी', 'pasand nahi', 'pasand nahin', 'nahi pasand', 'nahin pasand', "don't like", 'dont like', 'hate', 'nahi khate', 'nahi khata', 'nahi khati', "don't eat", 'dont eat', 'never', 'kabhi nahi', 'mat dikhana', 'mat dikhao', 'nahi khaate', 'nahi khaata', 'nahi khaati', 'nahin khate', 'nahin khata', 'nahin khati', 'nahin khaate', 'nahi khayega', 'nahi khayenge', 'पसंद नहीं', 'नहीं पसंद', 'नहीं खाते', 'नहीं खाता', 'नहीं खाती', 'कभी नहीं']);
const REGULAR = any(['banate hain', 'banate hai', 'banate hen', 'banati hu', 'banati hoon', 'banati hun', 'banata hu', 'banata hoon', 'we make', 'i make', 'usually', 'pasand hai', 'like', 'love', 'har hafte', 'बनाते हैं', 'बनाती हूं', 'बनाती हूँ', 'बनाता हूं', 'बनाता हूँ', 'पसंद है', 'हर हफ्ते']);
const WANT = any(['bana do', 'banado', 'bana dena', 'banao', 'banani hai', 'banana hai', 'banaye', 'banayenge', 'banaenge', 'khana hai', 'khani hai', 'chahiye', 'want', 'make', 'cook', "let's have", 'lets have', 'mann hai', 'man hai', 'bana de', 'banade', 'kar do', 'kar de', 'kar dena', 'dikha', 'dikhao', 'rakhna', 'rakh', 'rakho', 'ho jaye', 'khila', 'bana dete', 'bana dete hain', 'bana lu', 'bana lun', 'bana loon', 'bana lo', 'bana lete', 'bana lenge', 'bana dungi', 'bana dunga', 'bana denge', 'bana dun', 'bana sakti', 'bana sakte', 'bana sakta', 'banaungi', 'banaunga', 'chalega', 'chalegi', 'chalenge', 'theek hai', 'thik hai', 'theek rahega', 'khilao', 'kha lenge', 'बना लूँ', 'बना लूं', 'बना लो', 'बना लेते', 'बना दूँ', 'बना दूंगी', 'बना देंगे', 'बनाऊँगी', 'बनाऊंगी', 'चलेगा', 'चलेगी', 'ठीक है', 'खिलाओ', 'बना दो', 'बनाओ', 'बनाना है', 'बनानी है', 'बनाएंगे', 'बनाएँगे', 'खाना है', 'चाहिए', 'मन है', 'बना देना']);
const BANA = /(?<![\p{L}])bana(?![\p{L}])(?!\s+(?:hai|tha|hua|liya|diya|pada))/u; // "chicken bana"
const CHAT = any(['namaste', 'namaskar', 'sat sri akal', 'hello', 'नमस्ते', 'thank you', 'thanks', 'shukriya', 'dhanyavad', 'kaise ho', 'kaisi ho', 'pasand aaya', 'pasand aayi', 'maza aa gaya', 'badhiya', 'vadiya', 'vadhiya', 'accha laga', 'धन्यवाद', 'शुक्रिया', 'बढ़िया']);
const OUT = any(['eat outside', 'eating outside', 'eat out', 'dine out', 'bahr', 'bhar khana', 'bahar', 'baahar', 'बाहर', 'dinner out', 'lunch out', 'eating out', 'shaadi mein', 'shadi mein', 'party mein', 'khana wahin', 'wahin khana', 'शादी में', 'eat out', 'bahar khayenge', 'bahar khaenge', 'bahar khana', 'bahar ja rahe', 'going out', 'order karenge', 'ordering in', 'बाहर खाएंगे', 'बाहर खाएँगे', 'बाहर खाना', 'बाहर जा रहे']);
const SKIP = any(['mat banana', 'mat banao', 'मत बनाना', 'मत बनाओ', 'not cooking', 'nahi banana', 'nahi banayenge', 'nahi banega', 'skip', 'नहीं बनाना', 'नहीं बनाएंगे', 'नहीं बनेगा']);
const NEG = /(?<![\p{L}\p{M}])(?:nahi|नहीं|नही|mat|मत|rehne do|na bane|na banao|na banana|rehne de|chhad|chhod|chhodo|chodo|hatao|रहने दो|छोड़ो)(?![\p{L}\p{M}])/gu;
// "rajma to bhigoye hi nahi": everything up to the last "no" is refused.
const lastNo = (t) => [...t.matchAll(NEG)].at(-1)?.index ?? -1, hasNo = { test: (t) => lastNo(t) >= 0 };
const ALLERGY = any(['khujli', 'suit nahi', 'suit nahin', 'mana hai', 'mana kiya', 'mana kar', 'parhez', 'tabiyat kharab', 'tabiyat bigad', 'tabiyat khrab', 'bimar ho', 'beemar ho', 'reaction', 'sick', 'intolerant', 'intolerance', 'rash', 'saans phool', 'खुजली', 'सूट नहीं', 'मना है', 'मना किया', 'परहेज', 'परहेज़', 'तबीयत खराब', 'तबियत खराब', 'तबीयत बिगड़', 'बीमार हो', 'सांस फूल', 'एलर्जिक', 'allergy', 'allergic', 'एलर्जी']);
const TIRED = any(['roz roz', 'roz banta', 'roz banti', 'roz bante', 'roz hi', 'रोज बनता', 'रोज बनती', 'रोज़ बनता', 'रोज रोज', 'bahut ho gaya', 'bahut ho gayi', 'bahut ho gaye', 'break do', 'bore', 'tired of', 'enough', 'बहुत हो गया', 'बहुत हो गई']);
const NOSEASON = any(['kahan milti', 'kahan milta', 'kahan milte', 'nahi milti', 'nahi milta', 'nahi milte', 'nahi mil', 'nahi mila', 'not available', 'नहीं मिलती', 'नहीं मिलता', 'नहीं मिल']);
const WISH = { any: any(['kuch bhi', 'anything', 'कुछ भी', 'jo bhi']), quick: any(['jaldi', 'quick', 'fast', 'jhatpat', 'easy', 'aasan', 'जल्दी', 'झटपट', 'आसान']), light: any(['halka', 'halki', 'halke', 'light', 'हल्का', 'हल्की']), dry: any(['sukha', 'sukhi', 'sookha', 'sookhi', 'dry', 'सूखी', 'सूखा']), new: any(['naya', 'nayi', 'new', 'different', 'alag', 'change', 'badal do', 'kuch_aur', 'dusra', 'doosra', 'नया', 'नई', 'कुछ और']) };
const SWEET = any(['meetha', 'mitha', 'sweet', 'dessert', 'मीठा']);
const HINT = { vrat: any(['vrat', 'fast hai', 'upvas', 'fasting', 'व्रत', 'उपवास']), guests: any(['mehmaan aa', 'mehman aa', 'guests', 'log aayenge', 'log aa rahe', 'मेहमान आ', 'लोग आ']), undo: any(['undo', 'wapas karo', 'pehle wala']) };
const FILLER = new Set('hmm haan han ha yes ok okay theek thik hai h arre are ruko wait acha accha achha nahi nahin no nope na ji sorry please chahiye rehne do हाँ हां ठीक है नहीं अच्छा'.split(' '));
const HAVE = any(['is there', 'are there', 'hai', 'hain', 'have', 'got', 'rakha', 'rakhi', 'rakhe', 'fridge', 'pada', 'padi', 'है', 'हैं', 'फ्रिज', 'रखा', 'रखी', 'रखे', 'पड़ा', 'पड़ी']);
const MEAL = { breakfast: any(['breakfast', 'nashta', 'naashta', 'nashte', 'naashte', 'subah', 'morning', 'नाश्ता', 'नाश्ते', 'सुबह', 'ब्रेकफास्ट']), lunch: any(['lunch', 'dopahar', 'dopeher', 'dopahr', 'tiffin', 'afternoon', 'दोपहर', 'लंच', 'टिफिन']), dinner: any(['dinner', 'raat', 'rat ko', 'night', 'shaam', 'evening', 'रात', 'डिनर', 'शाम']) };
const DAYS = [['sunday', 'ravivar', 'raviwar', 'itvaar',  'itwar', 'रविवार', 'इतवार', 'संडे'], ['monday', 'somvar', 'somwar',  'सोमवार', 'मंडे'], ['tuesday', 'mangalvar', 'mangalwar', 'mangal',  'मंगलवार'], ['wednesday', 'budhvar', 'budhwar', 'budh',  'बुधवार'], ['thursday', 'guruvar', 'guruwar', 'veervar', 'brihaspativar',  'गुरुवार'], ['friday', 'shukravar', 'shukrawar', 'shukrwar',  'शुक्रवार', 'फ्राइडे'], ['saturday', 'shanivar', 'shaniwar', 'shanichar',  'शनिवार', 'सैटरडे']].map(any);
const COOKED = { today: any(['subah', 'aaj', 'today', 'morning', 'lunch', 'dopahar', 'सुबह', 'आज', 'दोपहर', 'abhi', 'अभी']), yesterday: any(['raat ki', 'raat ka', 'raat ke', 'raat wali', 'raat wale', 'रात की', 'रात का', 'रात के', 'kal ka', 'kal ke', 'kal ki', 'kal raat', 'yesterday', 'last night', 'कल का', 'कल के', 'कल की', 'कल रात']), older: any(['parso', 'परसों', 'days old', 'din purana', 'din purane', 'दिन पुराना', 'दिन पुराने']) };

// ---- Spelling: "panner", "tamater", "bhindee". Matches by sound, then by one letter. Every repair is told to the person. ----
const EVERYDAY = new Set('saaf saf karke dhoke dhokar chheel chhil rakhi rakha rakhe freezer fridge bro bhai yaar guys bhigo bhige bhiga soaked batter shayad pata lagta lagti matlab waise yahan wahan zyada kam thik sunday monday cannot katli zeher poison allergy allergic nuts nut tree dairy gluten lactose simple please never always again only other another instead mere mera meri paas pass hamare humare hamara humara ghar gharpe sab sabko kuch thoda thodi thode bahut kaafi aadha aadhi half banana banane banani khana khane khaana khayenge bachche bachchon bacche mummy papa dadi nani beta beti bhai didi husband please matlab wala wali wale woh yeh inka uska unka iska usse isse jaise aisa aise waise phir abhi baad pehle saath sath andar fridge market bazaar kharab taaza taza fresh kilo pack packet little some have with without make made cook want need today tomorrow morning evening night lunch dinner breakfast because about there which that this from they them what when where would could should chahiye karna karni karo karte raha rahi rahe hoga hogi honge gaya gayi gaye liya diya rakha rakhi rakhe bana banaya khatam baaki bacha bachi bache accha acha achha mausam kaise kaisi batao bata sirf only bilkul roz agar magar lekin mausi chacha guest office school tiffin khush thand garam masala gravy sukha pyaar kahan kabhi subah dopahar shaam raat chhila chhile chhili chila hone hui hue hua hoon pada pade padi gaddi gucchi guchha dozen darjan gram paav pav-kilo katori plate dabba piece pieces teen char paanch aayi aaye laayi laye laya lene kaat kaate kaati kata kate dhoke dhuli dhula uble ubla ubli boiled chopped washed peeled rahne khareeda kharida mila mile bachaa puraana purana purane purani jaldi use using bought left over few lots bunch हुई हुआ हुए पड़ा पड़े पड़ी छिला छिले छिली गड्डी किलो पाव आधा आधी ग्राम दर्जन कटोरी वाली वाला वाले रखा रखे रखी फ्रिज थोड़ा थोड़ी थोड़े बहुत दिन दो तीन चार लाई लाया लाए उबले उबला ताज़ा ताजा खराब होने घर हमारे पास मेरे'.split(' ').flatMap((w) => [w, w.normalize('NFC'), w.replace(/\u095c/g, 'ड़')]));
const sound = (w) => w.replace(/ph/g, 'f').replace(/(?<=[bcdgjkpst])h/g, '').replace(/aa+/g, 'a').replace(/ee+|ii+|ey$/g, 'i').replace(/oo+/g, 'u').replace(/[yw]/g, (x) => (x === 'w' ? 'v' : 'i')).replace(/z/g, 'j').replace(/ck/g, 'k').replace(/(.)\1+/g, '$1');
const near = (a, b) => { if (Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; let j = 0; while (j < a.length - i && j < b.length - i && a.at(-1 - j) === b.at(-1 - j)) j++; return Math.max(a.length, b.length) - i - j <= 1; };
// Hindi letters to Latin by sound, so "ऑमलेट" finds omelette without listing every dish twice.
const CON = { क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h' }, VOW = { अ: 'a', आ: 'aa', इ: 'i', ई: 'i', उ: 'u', ऊ: 'u', ए: 'e', ऐ: 'e', ओ: 'o', औ: 'o', ऑ: 'o' }, SIGN = { 'ा': 'aa', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'e', 'ो': 'o', 'ौ': 'o', 'ॉ': 'o' };
function latin(w) {
  const ch = [...w.normalize('NFD').replace(/\u093c/g, '')], out = [];
  ch.forEach((c, i) => { if (CON[c]) { const n = ch[i + 1]; out.push(CON[c]); if (!SIGN[n] && n !== '\u094d') out.push('@'); } else if (VOW[c]) out.push(VOW[c]); else if (SIGN[c]) out.push(SIGN[c]); else if (c === 'ं' || c === 'ँ') out.push('n'); });
  let t = out.join('').replace(/@$/, ''); return t.replace(/([aeiou])([a-z]+?)@(?=[a-z]+[aeiou])/g, '$1$2').replace(/@/g, 'a'); // unspoken "a": raj(a)ma
}
let VOCAB = null;
function repair(text, names, own = new Set()) {
  VOCAB ??= [...new Set(names.flatMap((n) => n.split(' ')).filter((w) => /^[a-z]{4,}$/.test(w)))].map((w) => ({ w, s: sound(w) })); const known = new Set(VOCAB.map((v) => v.w)), fixed = [];
  const out = text.replace(/[a-z]{4,}/g, (w) => {
    if (own.has(w) || known.has(w) || COMMON.has(w) || EVERYDAY.has(w) || FILLER.has(w)) return w;
    const s = sound(w), same = VOCAB.find((v) => v.s === s), close = !same && s.length >= 6 ? VOCAB.filter((v) => v.s.length >= 6 && v.s[0] === s[0] && near(v.s, s)) : [];
    const hit = same || (new Set(close.map((v) => v.s)).size === 1 ? close[0] : null); if (!hit) return w; // two possible words: do not guess
    fixed.push([w, hit.w]); return hit.w;
  });
  const out2 = out.replace(/[\u0900-\u097f]+/g, (w) => { if (known2(w, names)) return w; const l = latin(w); if (l.length < 4) return w; const x = sound(l), v = VOCAB.find((y) => y.s === x); return v ? v.w : w; });
  return { out: out2, fixed };
}
let DEVA = null; const known2 = (w, names) => (DEVA ??= new Set(names.flatMap((n) => n.split(' ')).filter((x) => /[\u0900-\u097f]/.test(x)))).has(w) || COMMON.has(w);
const DISH_DEVA = { 'moong-dal': 'मूंग दाल', 'masoor-dal': 'मसूर दाल', 'chana-dal': 'चना दाल', 'sarson-saag': 'सरसों का साग', rajma: 'राजमा', chole: 'छोले', poha: 'पोहा', upma: 'उपमा', idli: 'इडली', dosa: 'डोसा', 'aloo-paratha': 'आलू पराठा', 'gobhi-paratha': 'गोभी पराठा', 'plain-paratha': 'पराठा', 'methi-paratha': 'मेथी पराठा', 'paneer-paratha': 'पनीर पराठा', khichdi: 'खिचड़ी', sambar: 'सांबर', kadhi: 'कढ़ी', 'palak-paneer': 'पालक पनीर', 'matar-paneer': 'मटर पनीर', 'veg-pulao': 'पुलाव', 'veg-biryani': 'बिरयानी', 'toor-dal': 'दाल', dhokla: 'ढोकला', thepla: 'थेपला', 'paneer-bhurji': 'पनीर भुर्जी', 'pav-bhaji': 'पाव भाजी', 'dal-makhani': 'दाल मखनी', bhindi: 'भिंडी की सब्जी', 'aloo-gobhi': 'आलू गोभी', 'egg-curry': 'अंडा करी', 'chicken-curry': 'चिकन करी', kheer: 'खीर', 'suji-halwa': 'हलवा' };
const DISH_ALIAS = { 'dal-makhani': ['maa ki dal', 'maa di dal', 'kali dal', 'kaali dal', 'black dal', 'makhani dal'], 'sarson-saag': ['sarson ka saag', 'sarso ka saag', 'sarson saag'], puri: ['puri', 'poori', 'pooris'], bhature: ['bhature', 'bhatura', 'bhatoore'], 'aloo-puri': ['puri aloo', 'aloo puri', 'poori aloo', 'puri sabzi', 'puri bhaji'], 'curd-rice': ['thayir sadam', 'dahi chawal', 'dahi bhaat'], 'tamarind-rice': ['puli sadam', 'puliyodarai', 'puliyogare'], keerai: ['keerai'], 'vatha-kuzhambu': ['vatha kuzhambu', 'vathal kuzhambu'], sundal: ['sundal'], 'masoor-dal': ['musur dal', 'masur dal'], luchi: ['luchi'], 'badam-halwa': ['badam ka halwa', 'badam halwa'], 'gajar-halwa': ['gajar ka halwa', 'gajar halwa'], 'moong-halwa': ['moong ka halwa'], 'fish-curry': ['fish curry', 'machli curry'], 'jeera-aloo': ['jeera aloo'], chole: ['chhole', 'chole bhature'], 'toor-dal': ['dal', 'daal', 'dal fry', 'yellow dal'], 'plain-paratha': ['paratha', 'parathe'], 'veg-pulao': ['pulao', 'pulav'], 'veg-biryani': ['biryani', 'veg biryani'], sambar: ['sambhar'], bhindi: ['bhindi ki sabji', 'bhindi ki sabzi', 'bhindi sabzi'], lauki: ['lauki ki sabji', 'lauki ki sabzi'], 'matar-paneer': ['paneer ki sabji', 'paneer ki sabzi', 'mutter paneer'], 'chicken-biryani': ['chicken biryani', 'chicken wali biryani'], 'mutton-biryani': ['mutton biryani', 'mutton wali biryani'],  khichdi: ['khichdi', 'khichri'], 'besan-chilla': ['chilla', 'cheela'], 'veg-sandwich': ['sandwich'], omelette: ['omelette', 'omlet', 'omelet'], 'gobhi-sabzi': ['gobhi ki sabji', 'gobhi ki sabzi'], 'aloo-gobhi': ['aloo gobi'], dhokla: ['dhokla'], kadhi: ['kadhi', 'kadi'], 'suji-halwa': ['halwa'], kheer: ['kheer'], 'veg-pasta': ['pasta'], 'egg-curry': ['anda curry'], 'egg-bhurji': ['anda bhurji', 'egg bhurji', 'ande ki bhurji'], jeeraaloo: [], 'baingan-bharta': ['bharta'], 'methi-paratha': ['methi parathe'], idli: ['idli', 'idly'], dosa: ['dosa', 'dose'], upma: ['upma'] };
const find = (text, entries) => { // longest name wins, no overlaps
  const hits = [];
  for (const [id, names] of entries) for (const n of names) for (let at = text.indexOf(n); at >= 0; at = text.indexOf(n, at + 1)) { const end = at + n.length; if (n && !(at && PART.test(text[at - 1])) && !(end < text.length && PART.test(text[end]))) hits.push({ id, at, end }); }
  hits.sort((a, b) => (b.end - b.at) - (a.end - a.at)); const out = [];
  for (const h of hits) if (!out.some((o) => h.at < o.end && o.at < h.end)) out.push(h);
  return out.sort((a, b) => a.at - b.at);
};
const ka = (n) => { const w = n.split(' '); return w.length === 2 ? ['ka', 'ke', 'ki'].map((k) => `${w[0]} ${k} ${w[1]}`) : []; };
// "chicken bana do": the dish this home would most likely mean. A forbidden one is still returned, so the reason can be shown.
function dishFor(c, ing, meal, date) {
  const slots = meal === 'breakfast' ? ['breakfast'] : ['nonveg', 'sabzi', 'dal', 'one', 'breakfast'], rank = (d) => (blocked(c, d, date) ? 100 : 0) + (d.regions.some((r) => r === '*' || (c.prefs.regions || []).includes(r)) ? 0 : 20) + slots.indexOf(d.slot) * 3 + (d.ing[0] === ing ? 0 : 5) + d.ing.length;
  const other = (d) => d.ing.some((i) => MEATS.includes(i) && i !== ing), best = allDishes(c).filter((d) => d.ing.includes(ing) && slots.includes(d.slot) && !d.usesLeftover && (!meal || d.meals.includes(meal))).sort((a, b) => rank(a) + other(a) * 200 - rank(b) - other(b) * 200)[0];
  return best && other(best) && blocked(c, best, date) ? undefined : best; // "kaju curry" must not become butter chicken in a veg home
}
const dishFits = (c, id, m) => !!m && !!allDishes(c).find((d) => d.id === id)?.meals.includes(m);
// Speech has no commas: "aloo hai pyaaz hai tamatar nahi hai". A new part starts after each verb when more food follows.
const VERB = /(?<![\p{L}\p{M}])(?:(?:pasand nahi|nahi pasand|पसंद नहीं|नहीं पसंद)(?: aaya| aata| aati| hai| hain| है| हैं)?|(?:sad|kharab ho) (?:gaya|gaye|gayi)(?: hai| hain)?|phenk (?:diya|di|diye)|(?:is|are) (?:there|finished|over|left|gone)|mat (?:dena|banana|banao|rakhna|daalna)|(?:(?:nahi|नहीं) )?(?:hai|hain|h|है|हैं)|(?:khatam|khatm|खत्म|ख़त्म)(?: ho| हो)?(?: gaya| gayi| gaye| gya| gai| गया| गयी| गई| गए| गये)?(?: hai| hain| hai| है| हैं)?|(?:bana|बना) (?:do|lo|dena|de|denge|lenge|dungi|दो|लो|देना|देंगे|लेंगे)|banao|बनाओ|(?:nahi|नहीं) (?:khate|khaate|khata|khaata|khati|khaati|खाते|खाता|खाती)|chahiye|चाहिए|jayenge|khayenge|khaenge|जाएंगे|खाएंगे)(?![\p{L}\p{M}])/gu;
const asks = any(['kya banau', 'kya banaun', 'kya bana', 'ki banau', 'kal ki banaye', 'ki banaye', 'what can', 'what should', 'what to', 'suggest', 'batao', 'bata do', 'btao', 'kuch aisa', 'kuch banana', 'kuch bana', 'बताओ', 'बता दो', 'कुछ ऐसा', 'कुछ बनाना', 'kya banaye', 'soch rahi', 'soch raha', 'क्या बनाऊं', 'क्या बनाऊँ', 'क्या बना', 'सोच रही', 'सोच रहा']);
const WHENWORDS = 'breakfast|nashta|naashta|nashte|naashte|subah|lunch|dopahar|dopeher|dinner|raat|shaam|नाश्ता|नाश्ते|सुबह|लंच|दोपहर|डिनर|रात|शाम|kal|aaj|parso|कल|आज|परसों|sunday|monday|tuesday|wednesday|thursday|friday|saturday|itwar|somvar|mangalvar|budhvar|guruvar|shukravar|shanivar|shaniwar|रविवार|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार';
const WHEN = new RegExp(`(?<![\\p{L}\\p{M}])(?:(?:${WHENWORDS})(?![\\p{L}\\p{M}])(?: (?:ko|mein|me|main|ke liye|को|में|के लिए)(?![\\p{L}\\p{M}]))?\\s*)+`, 'gu');
// Words we have no idea about, after leaving out everyday ones.
const SMALL = new Set('ko ka ki ke hi bhi to toh na do mein me mujhe hum main ek two teen char paanch din log time kaam mera tera koi kisi sabhi se ne tha the thi is us in un ya we the and is are as it my i you he she कोई को का की के ही भी तो में मुझे हम एक दो से ने था थे थी मेरे पास घर सब बस सब्जी सब्ज़ी सबको बहुत थोड़ा थोड़ी थोड़े वो यह ये sabzi ghar bas naan curry kari gravy sabji subzi dish करी'.split(' '));
// Words about people, not food: never asked as "What is ...?"
const PEOPLE = new Set('for me my mine us our we you your him her his he she they them their husband wife son daughter kid kids child children baby mother father mom dad mummy papa mama sasu sasur saas dadi dada nani nana bhai behen didi bhaiya bhabhi pati patni beta beti bacha bache bachche bachcho baccho everyone someone sabke sabko sab mere mera meri hamare unke unko uske usko iske liye guests guest family one two and also with without only just maybe really very some more less want wants need would like likes love loves eat eats eating make cook please dinner lunch breakfast'.split(' '));
const odd = (t) => t.split(' ').filter((w) => /^\p{L}[\p{L}\p{M}]{2,}$/u.test(w) && !COMMON.has(w) && !EVERYDAY.has(w) && !FILLER.has(w) && !SMALL.has(w) && !PEOPLE.has(w));
const RUDE = /ma+d+a?r|b(?:e|a)h?e?n ?ch|chut|bhos|gand|lund|harami|kutt|kamin|randi|saal[ae]|fuck|shit|bitch|bastard|मादर|चूत|गांड|हरामी|कुत्त/i;
const VERBHAVE = /(?<!\p{L})(?:hai|hain|है|हैं)(?!\p{L})/u;
const LATER = /ke liye (?:rakh|bach)|bacha ke rakh|के लिए (?:रख|बच)/;
const namesOf = (c) => allDishes(c).map((d) => [d.id, [d.name.toLowerCase(), ...ka(d.name.toLowerCase()), ...(DISH_ALIAS[d.id] || []), ...(DISH_DEVA[d.id] ? [DISH_DEVA[d.id]] : [])]]);
// The dish whose name is exactly these words, or null.
/** Only the well-known other spellings: "chiken" is chicken. */
/** "rajma chawl", "choley rice": other readings of a name, one letter away from words in dishes we know. The caller keeps one only if it is a real dish. */
export function nearNames(c, name) {
  const near = (a, b) => { if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)); };
  const words = new Set(['chawal', 'chaval', 'rice', 'roti', ...namesOf(c).flatMap(([, l]) => l.flatMap((n) => n.split(/\s+/)))].filter((w) => /^[a-z]{4,}$/.test(w))); let outs = [''], odd1 = 0;
  for (const w of String(name).toLowerCase().split(/\s+/)) { let to = [w]; if (/^[a-z]{4,}$/.test(w) && !words.has(w) && !COMMON.has(w)) { const l = [...words].filter((x) => near(w, x)); if (l.length) { to = l.slice(0, 5); odd1++; } } outs = outs.flatMap((o) => to.map((x) => (o ? o + ' ' : '') + x)).slice(0, 12); }
  return odd1 ? outs : [];
}
export const respell = (t) => spell(norm(String(t || ''))).replace(/_/g, ' ');
export function dishNamed(c, name) { const n = norm(String(name || '')); return (n && namesOf(c).find(([, names]) => names.includes(n))?.[0]) || null; }

/** asked: the question on the screen ('home', 'gone' or 'wish'), so a bare list of names is enough of an answer. */
export function understand(c, raw, { today, date, meal: fallbackMeal, pending = [], asked = null }) {
  const dishEntries = namesOf(c);
  const ingEntries = INGREDIENTS.map((i) => [i.id, [...i.names, ...i.deva]]);
  // Words this family taught the app: "gublu" is read as the name they chose.
  const own = new Set([...Object.keys(c.words || {}), ...(c.customDishes || []).filter((d) => !d.forgot).map((d) => d.name.toLowerCase())].flatMap((w) => w.split(' '))), taught = Object.entries(c.words || {}).filter(([, v]) => v.say).reduce((t, [w, v]) => t.split(' ').map((x) => (x.replace(/[,.।]+$/, '') === w ? v.say + x.slice(w.length) : x)).join(' '), norm(raw));
  const { out: text, fixed } = repair(spell(taught), [...ingEntries, ...dishEntries].flatMap(([, n]) => n), own);
  const hasFood = (t) => find(t, ingEntries).length + find(t, dishEntries).length > 0;
  const clauses = text.split(/\s*(?:,|\.|।|\n|;|\baur\b|\band\b|\bpar\b|\blekin\b|\bmagar\b|\bbut\b|\bphir\b|(?<=\s)(?:और|लेकिन|मगर|पर|फिर)(?=\s)|(?<=\p{L})(?= no \p{L}))\s*/u).filter(Boolean).flatMap((t) => {
    const out = []; let from = 0;
    for (const m of t.matchAll(VERB)) { let end = m.index + m[0].length; const when = LEFT.test(t.slice(from, end)) && t.slice(end).match(/^\s+(?:aaj|kal|subah|raat|dopahar|आज|कल|सुबह|रात|दोपहर)(?: hi)? (?:ki|ka|ke|की|का|के)(?=\s|$)/u); if (when) end += when[0].length; /* "dal bachi hai subah ki" */ const rest = t.slice(end).trim(); if (rest && t.slice(from, end).trim().split(' ').length > 1 && (hasFood(rest) || (WANT.test(rest) || asks.test(rest)))) { out.push(t.slice(from, end).trim()); from = end; } }
    out.push(t.slice(from).trim()); return out.filter(Boolean);
  }).flatMap((t) => {
    // "breakfast mein upma lunch mein kadhi chawal": a meal or a day also starts a new part ("upma breakfast mein kadhi lunch mein" ends one).
    const marks = [...t.matchAll(WHEN)].filter((m) => !/^\s*(?:hi )?(?:ki|ka|ke|wali|wala|wale|की|का|के)(?=\s|$)/.test(t.slice(m.index + m[0].trimEnd().length))); if (!marks.length || !hasFood(t)) return [t];
    const last = marks.at(-1), after = !hasFood(t.slice(last.index + last[0].length)) && hasFood(t.slice(0, marks[0].index)) && marks.length > 1, out = []; let from = 0;
    for (const m of marks) { const cut = after ? m.index + m[0].length : m.index, before = t.slice(from, cut), rest = t.slice(cut); if (before.trim() && rest.trim() && hasFood(before) && (hasFood(rest) || OUT.test(rest) || SKIP.test(rest))) { out.push(before.trim()); from = cut; } }
    out.push(t.slice(from).trim()); return out.filter(Boolean);
  });
  const dayIn = (t) => {
    const i = DAYS.findIndex((r) => r.test(t)); if (i >= 0) return addDays(today, (i - dow(today) + 7) % 7);
    if (LEFT.test(t) || /(?:^|\s)(?:aaj|आज) (?:ka|ke|ki|का|के|की)(?! (?:liye|लिए))(?=\s|$)/.test(t)) return null; // "chawal aaj ke hain" is about when it was cooked
    if (any(['parso', 'परसों', 'day after tomorrow']).test(t)) return addDays(today, 2);
    if (any(['kal', 'tomorrow', 'कल', 'टुमारो']).test(t)) return addDays(today, 1);
    return any(['aaj', 'today', 'tonight', 'आज']).test(t) ? today : null;
  };
  let target = date, first = null;
  const keyOf = (k) => ({ kitchen: 'k:' + (k.dishId || k.ing), gone: 'gone:' + k.ing, avoid: 'a:' + k.ing, taste: 't:' + k.dishId, suggest: 's:' + (k.dishId || k.name), notnow: 'no:' + (k.dishId || k.ing), status: 'status:' + k.meal }[k.kind]);
  // Cards from the message before, not saved yet: "gobhi nahi hai" now corrects them.
  const cards = new Map(pending.filter((k) => k && keyOf(k)).map((k) => [keyOf(k), k])), start = JSON.stringify([...cards.values()]); let meal = null, wish = null, hint = null; const missed = new Set();
  const put = (key, card) => { cards.delete(key); cards.set(key, card); };
  const mealsIn = (t) => Object.keys(MEAL).filter((m) => MEAL[m].test(t));
  // "poha, upma aur paratha banate hain": the verb at the end covers the whole list.
  const allRegular = REGULAR.test(text) && !WANT.test(text) && !HAVE.test(text.replace(REGULAR, '')) && !LEFT.test(text);
  // A short clause with no verb of its own ("tinda, lauki pasand nahi", "matar khatam, palak bhi") shares its neighbour's.
  const say = (t) => (DISLIKE.test(t) ? 'pasand nahi' : GONE.test(t) ? 'khatam' : LEFT.test(t) ? 'bacha hai' : ''), wantBhi = (t) => (WANT.test(t) && !HAVE.test(t) ? 'bana do' : ''), bare = (t) => t.split(' ').length <= 3 && ![GONE, LEFT, CUT, DISLIKE, NOT, hasNo, HAVE, WANT, REGULAR, OUT, SKIP, TIRED, any(['half', 'aadha', 'aadhi', 'thoda', 'thode', 'आधा', 'आधी'])].some((r) => r.test(t)) && !mealsIn(t).length;
  const said = clauses.map((t, i) => { if (!bare(t)) return t; const next = clauses.slice(i + 1).find((x) => !bare(x)), prev = clauses.slice(0, i).reverse().find((x) => !bare(x)); return `${t} ${(/(?:^| )(?:bhi|too|also|भी)$/.test(t) ? '' : next && !/^(?:some |thoda |thode )?left ?overs? /.test(next) && say(next)) || ((!next || /(?:^| )(?:bhi|too|also|भी)$/.test(t)) && prev && (say(prev) || (/(?:^| )(?:bhi|too|also|भी)$/.test(t) && wantBhi(prev)))) || ''}`.trim(); });
  if (asked) said.forEach((t, i) => {
    const rest = [...find(t, ingEntries), ...find(t, dishEntries)].sort((a, b) => b.at - a.at).reduce((x, h) => x.slice(0, h.at) + ' '.repeat(h.end - h.at) + x.slice(h.end), t);
    for (const w of odd(rest.replace(/[,.।]/g, ' ').replace(/\s+/g, ' ').trim())) if (w.length <= 30 && !RUDE.test(w) && !c.words?.[w]?.skip) missed.add(w);
    if (hasFood(t) && ![GONE, LEFT, CUT, DISLIKE, NOT, hasNo, HAVE, WANT, REGULAR, OUT, SKIP, TIRED, ALLERGY].some((r) => r.test(t))) said[i] = t + { home: ' hai', gone: ' khatam hai', wish: ' bana do' }[asked];
  });
  let lastIng = [], lastKeys = [...cards.keys()], scope = null, swap = null;
  const takeBack = () => { const wishes = lastKeys.some((x) => cards.get(x)?.kind === 'suggest'); for (const key of lastKeys) { const k = cards.get(key); if (!k || !['suggest', 'kitchen'].includes(k.kind) || (k.kind === 'kitchen' && (wishes || pending.includes(k)))) continue; cards.delete(key); if (k.kind === 'suggest') swap = k; if (k.kind === 'suggest' && k.dishId) put('no:' + k.dishId, { kind: 'notnow', dishId: k.dishId, meal: k.meal || null, date: k.date || target }); } };
  // Whole groups: "allergic to nuts" is more than one ingredient.
  const GROUP = { nuts: /(?<!\p{L})(?:tree nuts?|nuts?|dry ?fruits?|mewa|meva|मेवा|मेवे|नट्स)(?!\p{L})/u, dairy: /(?<!\p{L})(?:dairy|lactose|milk products?)(?!\p{L})/u, gluten: /(?<!\p{L})gluten(?!\p{L})/u, shellfish: /(?<!\p{L})(?:shellfish|sea ?food)(?!\p{L})/u };
  const allergyText = ALLERGY.test(text); for (const [g, r] of Object.entries(GROUP)) if (ALLERGENS[g] && r.test(text) && (allergyText || NOT.test(text) || DISLIKE.test(text) || hasNo.test(text))) put('a:' + g, { kind: 'avoid', ing: g });
  const ill = new Set();
  for (const part of text.split(/\s*(?:,|\.|।|\n|;|\baur\b|\band\b|\bpar\b|\blekin\b|\bbut\b|(?<=\s)(?:और|लेकिन|पर)(?=\s))\s*/u)) { const m = part.match(ALLERGY); if (!m) continue; const said0 = find(part, ingEntries), before = said0.filter((i) => i.at < m.index), home = part.slice(m.index).search(/(?<!\p{L})(?:ghar (?:pe|par|mein|me)|fridge|at home|घर (?:पे|पर|में)|फ्रिज)(?!\p{L})/u), all = before.length && home >= 0 ? said0.filter((i) => i.at < m.index + home) : said0, near = all.length > 1 && VERBHAVE.test(part.slice(0, before.at(-1)?.at ?? 0)) ? before.slice(-1) : all; for (const i of near) ill.add(i.id); if (/(?:doodh|milk|दूध) (?:wali|wale|ki|products?|वाली|वाले|की)/.test(part)) { ill.delete('milk'); put('a:dairy', { kind: 'avoid', ing: 'dairy' }); } }
  for (const cl0 of said) {
    let cl = cl0;
    // "Paneer hai, lekin parso ke liye rakhna hai": at home, but not for this day.
    if (LATER.test(cl) && !hasFood(cl)) { for (const key of lastKeys) { const k = cards.get(key); if (k?.kind === 'kitchen' && !k.dishId) put('no:' + k.ing, { kind: 'notnow', ing: k.ing, meal: null, date: target }); } continue; }
    // "..., nahi chodo, dal hi bana do": the start of this part takes back the part before.
    if (!hasFood(cl)) {
      const plans = [...cards.values()].filter((k) => ['suggest', 'status'].includes(k.kind)), rekey = (k, ch) => { const old = keyOf(k); cards.delete(old); Object.assign(k, ch); put(keyOf(k), k); };
      if (/(?<!\p{L})(?:ulta|ulti|palat|swap|उल्टा|उलटा)(?!\p{L})/u.test(cl) && plans.length > 1) { const [a, b] = plans.slice(-2), am = a.meal, ad = a.date; Object.assign(a, { meal: b.meal, date: b.date }); Object.assign(b, { meal: am, date: ad }); continue; }
      const sw = cl.match(/^(.*?)\s*(?<!\p{L})(nahi|nahin|नहीं|not)(?!\p{L})\s*(.*)$/u);
      if (sw && sw[1].trim() && sw[3].trim() && plans.length) { const [bad, good] = sw[2] === 'not' ? [sw[3], sw[1]] : [sw[1], sw[3]], bm = mealsIn(bad)[0], gm = mealsIn(good)[0], bd = dayIn(bad), gd = dayIn(good); if ((bm && gm) || (bd && gd)) { const k = plans.filter((x) => (!bm || !x.meal || x.meal === bm) && (!bd || (x.date || target) === bd)).at(-1); if (k) { rekey(k, { ...(bm && gm ? { meal: gm } : {}), ...(gd ? { date: gd } : {}) }); if (gd) { target = gd; first = gd; } continue; } } }
    }
    const lead = cl.match(/^(?:(?:arre|are|sorry|ruko|acha|accha|nahi|नहीं)\s+)*(?:nahi|नहीं|chodo|chhodo|chhod do|jaane do|rehne do|छोड़ो|रहने दो)\s+(?=\S)/u);
    if (lead && hasFood(cl.slice(lead[0].length)) && !GONE.test(cl)) { takeBack(); cl = cl.slice(lead[0].length); }
    const d0 = dayIn(cl); if (d0) { target = d0; first ??= d0; }
    const words = cl.split(' ');
    if (words.every((w) => FILLER.has(w))) { // "hmm, nahi" takes back what was just said
      if (hasNo.test(cl) || /^(no|nope)\b/.test(cl)) { takeBack(); if (!lastKeys.length) hint ??= 'no'; } else if (!cards.size) hint ??= 'yes';
      continue;
    }
    const ms = mealsIn(cl); if (ms.length && !((LEFT.test(cl) || CUT.test(cl)) && COOKED.today.test(cl))) { scope = ms[0]; meal ??= ms[0]; }
    const allIngs = find(cl, ingEntries), dishes = find(cl, dishEntries).filter((h, i, l) => !(i && /(?:^|\s)(?:ya|or|या)\s*$/.test(cl.slice(l[i - 1].end, h.at)))), food = dishes.length + allIngs.length > 0;
    if (!food && (HAVE.test(cl) || GONE.test(cl) || LEFT.test(cl))) { if (LEFT.test(cl) && /sabzi|सब्जी|सब्ज़ी/.test(cl)) hint = 'whichsabzi'; else if (![OUT, SKIP, CHAT, ...Object.values(HINT), ...Object.values(WISH)].some((r) => r.test(cl)) ) for (const w of odd(cl)) missed.add(w); }
    if (!food) {
      const at = scope || fallbackMeal || 'dinner', whole = !scope && !fallbackMeal && any(['khana', 'kuch', 'khaana', 'खाना', 'कुछ', 'poora din', 'pura din']).test(cl) && !OUT.test(cl);
      if (OUT.test(cl)) { put('status:' + at, { kind: 'status', meal: at, date: target, status: 'out' }); continue; }
      if (SKIP.test(cl)) { if (any(['tiffin', 'टिफिन', 'dabba']).test(cl)) hint ??= 'tiffin'; else for (const m of whole ? ['breakfast', 'lunch', 'dinner'] : [at]) if (!cards.has('status:' + m)) put('status:' + m, { kind: 'status', meal: m, date: target, status: 'skip' }); continue; }
      // "Mujhe karela pasand nahi, lekin papa ko pasand hai": then it is not a never.
      if (/pasand (?:hai|h)|पसंद है/.test(cl) && lastKeys.some((k) => ['avoid', 'taste'].includes(cards.get(k)?.kind) && !cards.get(k).like)) { lastKeys.forEach((k) => cards.delete(k)); hint = 'mixed'; continue; }
      if (CHAT.test(cl)) hint ??= 'chat';
      // "Pizza bana do": a dish we don't know. Offer to add it, and say that its ingredients are unknown.
      if (!asked && (/(?:bana|बना) (?:do|lo|dena|de|दो|लो|देना)|banao|बनाओ|banana hai|बनाना है/.test(cl)) && !hint && !asks.test(cl) && !Object.values(WISH).some((r) => r.test(cl)) && !SWEET.test(cl) && !hasNo.test(cl)) {
        const left = odd(cl);
        if (left.length && left.length <= 3 && !RUDE.test(left.join(' '))) { const name = left.join(' '); put('s:' + name, { kind: 'suggest', name, slot: scope === 'breakfast' ? 'breakfast' : 'one', ingredients: [], meal: scope || fallbackMeal || null, date: target, unknown: true }); lastKeys = ['s:' + name]; continue; }
      }
    }
    for (const [k, r] of Object.entries(HINT)) if (r.test(cl)) hint ??= k;
    for (const [k, r] of Object.entries(WISH)) if (r.test(cl)) wish ??= k;
    if (!food && SWEET.test(cl) && !hasNo.test(cl)) { const m = ['lunch', 'dinner'].includes(scope || fallbackMeal) ? scope || fallbackMeal : 'dinner', x = candidates(c, m, 'sweet', target)[0]; if (x) put('s:' + x.dish.id, { kind: 'suggest', dishId: x.dish.id, meal: m, date: target }); continue; }
    const cooked = COOKED.older.test(cl) ? addDays(today, -2) : COOKED.yesterday.test(cl) ? addDays(today, -1) : COOKED.today.test(cl) ? today : null;
    const lasting = DISLIKE.test(cl), allergy = ALLERGY.test(cl), gone = !lasting && !NOSEASON.test(cl) && (GONE.test(cl) || (/^no /.test(cl) && /\b(?:have|got)\b/.test(text))) && !/(?:khatam|khatm) kar|(?:खत्म|ख़त्म) कर/.test(cl), left = LEFT.test(cl), cut = CUT.test(cl);
    // "Friday ko pyaz nahi khaati" is about that day only. An allergy never is.
    const oneDay = !allergy && ((lasting && !!d0) || TIRED.test(cl) || NOSEASON.test(cl)), dislike = lasting && !oneDay;
    const refuse = !gone && !dislike && (NOT.test(cl) || (hasNo.test(cl) && ALLERGY.test(text))), neg = !gone && !dislike && !refuse && !oneDay ? lastNo(cl) : -1, contrast = neg >= 0 && find(cl.slice(neg), ingEntries).length > 0 && !HAVE.test(cl), want = WANT.test(cl) || BANA.test(cl) || contrast, regular = REGULAR.test(cl);
    const kitchenish = left || cut || (HAVE.test(cl) && !want && !regular && !dislike);
    const no = (h, of) => { for (const [key, k] of cards) if (k.kind === 'suggest' && (key === 's:' + h.id || (of.ing && allDishes(c).find((d) => d.id === k.dishId)?.ing.includes(of.ing)))) { swap = k; cards.delete(key); } cards.delete('k:' + h.id); put('no:' + h.id, { kind: 'notnow', ...of, meal: ms[0] || fallbackMeal || null, date: target }); };
    let reach = 0; if (neg >= 0) { const all = [...dishes, ...allIngs].filter((h) => h.at < neg).sort((x, y) => y.at - x.at); reach = all[0]?.at ?? 0; const isDish = (h) => dishes.includes(h) && !allIngs.some((i) => i.at === h.at && i.end === h.end); for (const h of all) if (h.end >= reach || (isDish(h) === isDish(all[0]) || !/^\s*$/.test(cl.slice(h.end, reach))) && /^\s*(?:(?:aur|bhi|ya|और|भी|या)\s*)*$/.test(cl.slice(h.end, reach))) reach = Math.min(reach, h.at); }
    const covered = [], before = new Set(cards.keys()), next = /\bleft ?overs? /.exec(cl), leftAt = next && [...dishes, ...allIngs].some((x) => x.at === next.index + next[0].length) ? next.index : -1; // "some ginger and leftover rice": only the rice is cooked
    for (const h of dishes) {
      const single = find(cl.slice(h.at, h.end), ingEntries).length > 0;
      // "poha mein mungfali mat daalna" is about the peanuts, not the poha.
      if ((refuse || dislike || neg >= 0) && /^\s*(?:mein|me|main|में)\s/.test(cl.slice(h.end)) && allIngs.some((i) => i.at > h.end)) { covered.push(h); continue; }
      if (gone) { cards.delete('k:' + h.id); if (!single) covered.push(h); continue; }
      if (refuse || oneDay || (h.at < neg && h.at >= reach)) { no(h, { dishId: h.id }); covered.push(h); }
      else if (dislike) { if (single && !allDishes(c).find((d) => d.id === h.id).name.includes(' ') && allIngs.some((i) => i.at === h.at && i.end === h.end)) continue; cards.delete('s:' + h.id); put('t:' + h.id, { kind: 'taste', dishId: h.id, like: false, meal: scope }); covered.push(h); }
      else if (left && h.at > leftAt) { put('k:' + h.id, { kind: 'kitchen', ing: h.id, dishId: h.id, state: 'leftover', cooked }); covered.push(h); }
      else if (allRegular || (regular && !WANT.test(cl.replace(REGULAR, '')))) { put('t:' + h.id, { kind: 'taste', dishId: h.id, like: true, meal: scope }); covered.push(h); }
      else if (asked === 'home' && !left && /bhigo|bhige|bhiga|soak|batter|ghol\b|भिगो|घोल/.test(cl)) { const d = allDishes(c).find((x) => x.id === h.id), mm = d.slot === 'breakfast' || !d.meals.includes('dinner') ? d.meals[0] : 'dinner'; put('s:' + h.id, { kind: 'suggest', dishId: h.id, meal: scope || mm, date: target, ready: true }); covered.push(h); } // soaked chole is for cooking, not a leftover
      else if (asked === 'home' && kitchenish && !single) { put('k:' + h.id, { kind: 'kitchen', ing: h.id, dishId: h.id, state: 'leftover', cooked }); covered.push(h); }
      else if (want || !kitchenish || !single) { if (!asks.test(cl)) { put('s:' + h.id, { kind: 'suggest', dishId: h.id, meal: scope || (dishFits(c, h.id, fallbackMeal) ? fallbackMeal : null), date: target }); covered.push(h); } }
    }
    const ings = allIngs.filter((i) => !covered.some((h) => i.at < h.end && h.at < i.end)), wantsDish = [...cards.values()].some((k) => k.kind === 'suggest' && !before.has('s:' + k.dishId));
    const pair = ings.filter((i) => !(neg >= 0 && i.at < neg)); if (want && !left && !cut && !gone && !dislike && !refuse && !oneDay && pair.length === 2 && !asks.test(cl)) { const d = allDishes(c).filter((x) => pair.every((i) => x.ing.includes(i.id)) && (!scope || x.meals.includes(scope)) && !x.usesLeftover).sort((x, y) => (blocked(c, x, target) ? 9 : 0) + x.ing.length - (blocked(c, y, target) ? 9 : 0) - y.ing.length)[0]; if (d) { put('s:' + d.id, { kind: 'suggest', dishId: d.id, meal: scope || null, date: target }); for (const i of pair) ings.splice(ings.indexOf(i), 1); } }
    for (const i of ings) { i.raw = !!INGREDIENTS.find((x) => x.id === i.id)?.fresh;
      const meaty = ['chicken', 'fish', 'mutton', 'prawn'].includes(i.id);
      if (gone) { put('gone:' + i.id, { kind: 'gone', ing: i.id }); cards.delete('k:' + i.id); }
      else if (refuse && !allergy && !['peanut', 'cashew', 'almond', 'sesame'].includes(i.id) && !/(?<!\p{L})(?:avoid|never|hates?|ever|kabhi|allerg\p{L}*)(?!\p{L})/u.test(cl) && !ALLERGY.test(text)) { cards.delete('k:' + i.id); if (/\b(?:have|hav|got|left|there)\b/.test(text)) put('gone:' + i.id, { kind: 'gone', ing: i.id }); else no(i, { ing: i.id }); }
      else if (refuse || dislike) { cards.delete('k:' + i.id); put('a:' + i.id, { kind: 'avoid', ing: i.id }); }
      else if (oneDay || (i.at < neg && i.at >= reach)) no(i, { ing: i.id });
      else if (!left && !cut && ['rice', 'roti'].includes(i.id) && (want || (wantsDish && !HAVE.test(cl)))) put('s:' + i.id, { kind: 'suggest', dishId: i.id, meal: scope, date: target });
      else if (!left && !cut && !asks.test(cl) && !any(['kuch', 'something', 'with', 'se', 'कुछ', 'से']).test(cl) && (want || ((meaty ? ms.length || d0 : ms.length) && !HAVE.test(cl) && !gone)) && dishFor(c, i.id, scope, target)) { const d = dishFor(c, i.id, scope || fallbackMeal, target) || dishFor(c, i.id, scope, target); put('s:' + d.id, { kind: 'suggest', dishId: d.id, meal: scope || (d.meals.includes(fallbackMeal) ? fallbackMeal : null), date: target }); }
      else { cards.delete('gone:' + i.id); put('k:' + i.id, { kind: 'kitchen', ing: i.id, state: (left && i.at > leftAt && (!i.raw || /cook|pak|sabzi|पक|सब्जी/.test(cl))) || (i.id === 'roti' && kitchenish) ? 'leftover' : cut ? 'cut' : 'whole', cooked, ...(SOON.test(cl) ? { soon: true } : {}) }); }
    }
    const added = [...cards.keys()].filter((k) => !before.has(k));
    if (swap && added.some((k) => k.startsWith('s:'))) { for (const key of added) { const k = cards.get(key); if (k.kind === 'suggest' && !k.meal && swap.meal && (!k.dishId || dishFits(c, k.dishId, swap.meal))) { k.meal = swap.meal; if (!d0) k.date = swap.date; } } swap = null; }
    if (food) lastKeys = added.length ? added : lastKeys;
    if (ings.length) lastIng = ings.map((i) => i.id);
    else if (gone && lastIng.length && !food) lastIng.forEach((i) => { cards.delete('k:' + i); put('gone:' + i, { kind: 'gone', ing: i }); });
    else if (left && !food && lastKeys.some((k) => cards.get(k)?.kind === 'suggest' && cards.get(k).dishId)) for (const key of lastKeys) { const k = cards.get(key); if (k?.kind !== 'suggest' || !k.dishId) continue; cards.delete(key); put('k:' + k.dishId, { kind: 'kitchen', ing: k.dishId, dishId: k.dishId, state: 'leftover', cooked: cooked ?? (/aaj|आज/.test(text) ? today : null) }); }
    else if ((cut || left) && lastIng.length && !dishes.length) { const k = cards.get('k:' + lastIng.at(-1)); if (k) { k.state = left ? 'leftover' : 'cut'; k.cooked = cooked ?? k.cooked; } }
  }
  if (c.prefs.regions?.[0] === 'G') for (const k of cards.values()) if (k.dishId === 'kadhi') k.dishId = 'guj-kadhi';
  for (const m of ['chicken', 'mutton', 'egg']) if (cards.has('s:veg-biryani') && new RegExp(m === 'egg' ? '\\b(?:egg|anda|ande)\\b|अंडा' : m).test(text) && !cards.has('no:' + m)) { const k = cards.get('s:veg-biryani'); cards.delete('s:veg-biryani'); cards.delete('k:' + m); for (const [key, x] of cards) if (x.kind === 'suggest' && x.dishId === m + '-curry') cards.delete(key); put('s:' + m + '-biryani', { ...k, dishId: m + '-biryani' }); }
  for (const i of ill) { for (const k of ['k:', 'no:', 'gone:']) cards.delete(k + i); put('a:' + i, { kind: 'avoid', ing: i }); }
  if (cards.has('a:dairy')) for (const k of ['k:milk', 'no:milk', 'a:milk']) cards.delete(k);
  // An allergy we could not place must never pass silently.
  if (allergyText && ![...cards.values()].some((k) => k.kind === 'avoid')) { const f = find(text, ingEntries).map((i) => i.id); if (f.length) for (const i of f) { cards.delete('k:' + i); cards.delete('no:' + i); put('a:' + i, { kind: 'avoid', ing: i }); } else hint = 'allergy'; }
  if (/(?<!\p{L})(?:zeher|zehar|poison|ज़हर|जहर)(?!\p{L})/u.test(text)) { cards.clear(); hint = null; }
  const list = [...cards.values()], wants = asks.test(text) || (!!wish && !list.some((k) => ['suggest', 'taste', 'avoid', 'status'].includes(k.kind)));
  return { ill: [...cards.values()].filter((k) => k.kind === 'avoid' && (ill.has(k.ing) || (allergyText && Object.hasOwn(ALLERGENS, k.ing)))), allergyText, cards: list, meal: meal || fallbackMeal || null, date: first || date, asks: wants, wish: wants ? wish : null, hint, fixed, missed: [...missed].slice(0, asked ? 3 : 2), understood: JSON.stringify(list) !== start || wants || !!hint };
}
const deva = (k) => (k.dishId && k.dishId !== k.ing ? DISH_DEVA[k.dishId] : null) || DISH_DEVA[k.dishId] || INGREDIENTS.find((i) => i.id === k.ing)?.deva[0] || null;
/** Reads a long list back in Hindi, so a busy person can check it by ear. */
export function readBack(cards, nameOf) {
  const say = (k) => deva(k) || nameOf(k), n = (f) => cards.filter(f).map(say).join(', '), out = [], add = (f, t) => { const x = n(f); if (x) out.push(`${t}: ${x}`); }, M = { breakfast: 'नाश्ते में', lunch: 'दोपहर में', dinner: 'रात में' };
  add((k) => k.kind === 'kitchen' && k.state === 'whole', 'घर में है'); add((k) => k.kind === 'kitchen' && k.state === 'cut', 'कटा हुआ'); add((k) => k.kind === 'kitchen' && k.state === 'leftover', 'बचा हुआ'); add((k) => k.kind === 'gone', 'खत्म');
  for (const m of ['breakfast', 'lunch', 'dinner', null]) add((k) => k.kind === 'suggest' && (k.meal || null) === m, m ? M[m] : 'बनाना है');
  for (const k of cards) if (k.kind === 'status') out.push(`${M[k.meal]} ${k.status === 'out' ? 'बाहर खाना' : 'खाना नहीं बनेगा'}`);
  add((k) => k.kind === 'notnow', 'इस बार नहीं'); add((k) => k.kind === 'avoid' || (k.kind === 'taste' && !k.like), 'कभी नहीं');
  return out.join('। ') + '। सही है?';
}
export { label };
