// id | name | slot | meals | regions | ingredients | minutes | flags
// flags: g=gravy h=heavy O=needs onion/garlic o=onion/garlic optional t=packs well lr=uses leftover rice lt=uses leftover roti soak=... 
const RAW = `
poha|Poha|breakfast|B|N,M,G|poha,potato,peanut,mustard|15|o,t
poha-plain|Matar poha|breakfast|B|N,M,G|poha,peas,mustard|15|o,t
upma|Upma|breakfast|B|S,M|suji,cashew,mustard|20|o,t
veg-upma|Vegetable upma|breakfast|B|S,M|suji,carrot,beans,peas,cashew,mustard|20|o,t
idli|Idli with chutney|breakfast|B|S|rice,urad,coconut,mustard|25|t,soak=Keep batter ready, it ferments overnight
dosa|Dosa with chutney|breakfast|BD|S|rice,urad,coconut,mustard|25|soak=Keep batter ready, it ferments overnight
masala-dosa|Masala dosa|breakfast|BD|S|rice,urad,potato,coconut,mustard|35|h,O,soak=Keep batter ready, it ferments overnight
rava-dosa|Rava dosa|breakfast|BD|S|suji,riceflour,cashew|25|o
uttapam|Uttapam|breakfast|BD|S|rice,urad,tomato|25|o,soak=Keep batter ready, it ferments overnight
pongal|Ven pongal|breakfast|B|S|rice,moong,ghee,cashew|30|
medu-vada|Medu vada|breakfast|B|S|urad|35|h,soak=Soak urad dal tonight
appam|Appam|breakfast|B|S|rice,coconut|30|soak=Keep appam batter ready, it ferments overnight
pesarattu|Pesarattu|breakfast|B|S|moong|25|o,soak=Soak whole moong tonight
aloo-paratha|Aloo paratha|breakfast|BL|N,P|wheat,potato|30|h,o,t
gobhi-paratha|Gobhi paratha|breakfast|BL|N,P|wheat,cauliflower|30|o,t
paneer-paratha|Paneer paratha|breakfast|BL|N,P|wheat,paneer|30|h,o,t
mooli-paratha|Mooli paratha|breakfast|B|N,P|wheat,radish|30|
methi-paratha|Methi paratha|breakfast|BL|N,P|wheat,methi|25|t
palak-paratha|Palak paratha|breakfast|BL|N,P|wheat,spinach|25|t
plain-paratha|Ajwain paratha with curd|breakfast|B|N,P|wheat,curd|20|t
thepla|Methi thepla|breakfast|BL|G|wheat,methi,curd|25|t,o
dhokla|Khaman dhokla|breakfast|B|G|besan,mustard,sesame|30|t
handvo|Handvo|breakfast|B|G|rice,chana-dal,bottlegourd,curd,sesame,mustard|45|soak=Grind handvo batter in the morning, it ferments overnight
muthia|Dudhi muthia|breakfast|BD|G|wheat,bottlegourd,sesame,mustard|35|t
besan-chilla|Besan chilla|breakfast|B|N,P,G|besan|15|o
moong-chilla|Moong dal chilla|breakfast|B|N,P,G|moong|20|o,soak=Soak moong dal tonight
veg-sandwich|Vegetable sandwich|breakfast|B|*|bread,cucumber,tomato|10|o,t
paneer-sandwich|Paneer sandwich|breakfast|B|*|bread,paneer|12|o,t
bread-upma|Bread upma|breakfast|B|M,S,N|bread,tomato|12|O
sabudana|Sabudana khichdi|breakfast|B|M,G|sabudana,potato,peanut|25|soak=Soak sabudana tonight
misal|Misal pav|breakfast|B|M|matki,bread|40|h,O,soak=Needs matki sprouts, start two days before
thalipeeth|Thalipeeth|breakfast|B|M|jowar,besan,wheat|25|o,t
dalia|Vegetable dalia|breakfast|BD|N,P|dalia,peas,carrot|25|o
oats|Vegetable oats|breakfast|B|*|oats,peas|12|o
sprouts-chaat|Sprouts chaat|breakfast|B|*|moong,tomato,cucumber|10|o,soak=Needs moong sprouts, start two days before
aloo-puri|Puri aloo|breakfast|B|N,P,G,M|wheat,potato|35|h,o
luchi|Luchi with aloo tarkari|breakfast|B|B|maida,potato|35|h
koraishutir|Koraishutir kochuri|breakfast|B|B|maida,peas|45|h
chirer-pulao|Chirer pulao|breakfast|B|B|poha,peas,potato|20|o,t
fried-rice-b|Tadka rice|breakfast|BL|N,P,B,M|rice,peas|12|o,t,lr
gobhi-rice|Gobhi fried rice|breakfast|BL|N,P,B,M|rice,cauliflower|15|o,t,lr
lemon-rice-b|Lemon rice|breakfast|BL|S|rice,peanut,mustard|12|t,lr
phodnicha-poli|Phodni poli|breakfast|B|M,N,G|wheat|10|o,lt
omelette|Masala omelette with toast|breakfast|B|*|egg,bread|12|o
anda-bhurji-b|Egg bhurji with pav|breakfast|B|*|egg,bread,tomato|15|O
toor-dal|Dal tadka|dal|LD|N,P,M|toor|25|g,o
moong-dal|Moong dal|dal|LD|N,P,G,B,M|moong|20|g,o
masoor-dal|Masoor dal|dal|LD|N,B,M|masoor|20|g,o
chana-dal|Chana dal|dal|LD|N,P,B|chana-dal|35|g,o,soak=Soak chana dal for an hour
panchmel|Panchmel dal|dal|LD|N,G|toor,moong,chana-dal|35|g,o
dal-palak|Dal palak|dal|LD|N,P|toor,spinach|25|g,o
lauki-dal|Lauki chana dal|dal|LD|N,P|chana-dal,bottlegourd|30|g,o,soak=Soak chana dal for an hour
dal-makhani|Dal makhani|dal|LD|P|urad,rajma,cream,butter|60|g,h,O,soak=Soak whole urad and rajma tonight
rajma|Rajma|dal|LD|N,P|rajma,tomato|45|g,h,O,soak=Soak rajma tonight
chole|Chole|dal|LD|N,P|chana,tomato|45|g,h,O,soak=Soak chana tonight
kala-chana|Kala chana|dal|LD|N,P|kala-chana|40|g,h,o,soak=Soak kala chana tonight
lobia|Lobia|dal|LD|N,P|lobia,tomato|35|g,o,soak=Soak lobia tonight
kadhi|Kadhi pakora|dal|LD|N,P|curd,besan|40|g,h,o
guj-kadhi|Gujarati kadhi|dal|LD|G|curd,besan,mustard|20|g
guj-dal|Gujarati dal|dal|LD|G|toor,peanut,mustard|30|g
amti|Amti|dal|LD|M|toor,mustard|25|g,o
cholar-dal|Cholar dal|dal|LD|B|chana-dal,coconut|35|g,soak=Soak chana dal for an hour
rasam|Rasam|dal|LD|S|toor,tomato,mustard|20|g,o
pappu|Tomato pappu|dal|LD|S|toor,tomato,mustard|25|g,o
sambar|Sambar|sambar|LD|S|toor,drumstick,brinjal,mustard|35|g,o
lauki-sambar|Bottle gourd sambar|sambar|LD|S|toor,bottlegourd,mustard|35|g,o
moru|Mor kuzhambu|sambar|LD|S|curd,coconut,ashgourd,mustard|30|g
aloo-gobhi|Aloo gobhi|sabzi|LD|N,P|potato,cauliflower|25|o,t
gobhi-sabzi|Gobhi sabzi|sabzi|LD|N,P,B|cauliflower|20|o,t
gobhi-matar|Gobhi matar|sabzi|LD|N,P|cauliflower,peas|25|o,t
aloo-matar|Aloo matar|sabzi|LD|N,P|potato,peas|25|g,o
jeera-aloo|Jeera aloo|sabzi|LD|N,P|potato|20|t
aloo-methi|Aloo methi|sabzi|LD|N,P|potato,methi|25|o,t
bhindi|Bhindi fry|sabzi|LD|N,P,M,G|okra|20|o,t
bhindi-masala|Bhindi masala|sabzi|LD|N,P|okra,tomato|25|O,t
lauki|Lauki sabzi|sabzi|LD|N,P,G|bottlegourd|20|o
lauki-kofta|Lauki kofta|sabzi|LD|N,P|bottlegourd,besan,tomato|45|g,h,O
tori|Tori sabzi|sabzi|LD|N,P,G|ridgegourd|20|o
tinda|Tinda masala|sabzi|LD|N,P|tinda|25|o
karela|Karela fry|sabzi|LD|N,P,M|bittergourd|30|o,t
baingan-bharta|Baingan bharta|sabzi|LD|N,P,M|brinjal,tomato|30|O
aloo-baingan|Aloo baingan|sabzi|LD|N,B|potato,brinjal|25|o
patta-gobhi|Patta gobhi matar|sabzi|LD|N,P,M,G|cabbage,peas|20|o,t
cabbage-poriyal|Cabbage poriyal|sabzi|LD|S|cabbage,coconut,mustard|15|t
beans-poriyal|Beans poriyal|sabzi|LD|S|beans,coconut,mustard|15|t
carrot-poriyal|Carrot poriyal|sabzi|LD|S|carrot,coconut,mustard|15|t
beetroot-poriyal|Beetroot poriyal|sabzi|LD|S|beetroot,coconut,mustard|20|t
potato-roast|Potato roast|sabzi|LD|S|potato,mustard|25|t
okra-fry-s|Vendakkai fry|sabzi|LD|S|okra|20|t
avial|Avial|sabzi|LD|S|drumstick,carrot,beans,coconut,curd,mustard|30|
brinjal-curry|Gutti vankaya|sabzi|LD|S|brinjal,peanut,sesame,mustard|35|g,O
kootu|Cabbage kootu|sabzi|LD|S|cabbage,moong,coconut,mustard|25|g
gajar-matar|Gajar matar|sabzi|LD|N,P|carrot,peas|20|t
aloo-beans|Aloo beans|sabzi|LD|N,P|potato,beans|20|o,t
palak-paneer|Palak paneer|sabzi|LD|N,P|spinach,paneer|30|g,o
matar-paneer|Matar paneer|sabzi|LD|N,P|peas,paneer,tomato|30|g,o
paneer-bhurji|Paneer bhurji|sabzi|LD|N,P,M|paneer,tomato|15|O,t
kadhai-paneer|Kadhai paneer|sabzi|LD|N,P|paneer,capsicum,tomato|30|g,O
paneer-butter-masala|Paneer butter masala|sabzi|LD|P,N|paneer,tomato,butter,cream,cashew|35|g,h,O
paneer-tikka|Paneer tikka|sabzi|LD|P,N|paneer,curd,capsicum|35|o
shahi-paneer|Shahi paneer|sabzi|LD|P,N|paneer,cream,cashew|35|g,h,O
paneer-simla|Paneer capsicum|sabzi|LD|N,P|paneer,capsicum|20|o,t
besan-shimla|Besan shimla mirch|sabzi|LD|M,G,N|capsicum,besan|20|o,t
aloo-shimla|Aloo shimla mirch|sabzi|LD|N,P|potato,capsicum|20|o,t
kaddu|Kaddu sabzi|sabzi|LD|N,G|pumpkin|20|
mushroom-matar|Mushroom matar|sabzi|LD|N,P|mushroom,peas,tomato|25|g,O
methi-malai|Methi matar malai|sabzi|LD|P,N|methi,peas,cream|30|g,h,o
sarson-saag|Sarson da saag|sabzi|LD|P|mustard-greens,spinach|50|g,h,o
soya-chunks|Soya chunks curry|sabzi|LD|N,P,B|soy,tomato|25|g,O
mooli-sabzi|Mooli ki sabzi|sabzi|LD|N,P|radish|20|
flower-batata|Flower batata bhaji|sabzi|LD|M,G|cauliflower,potato,mustard|25|o,t
palak-bhaji|Palak bhaji|sabzi|LD|M,G|spinach,mustard|20|o
methi-bhaji|Methi bhaji|sabzi|LD|M,G|methi,mustard|20|o,t
dudhi-bhaji|Dudhi bhopla bhaji|sabzi|LD|M|bottlegourd,mustard|20|o
bhopla-bhaji|Bhopla bhaji|sabzi|LD|M|pumpkin,mustard|20|
mullangi-sambar|Mullangi sambar|sambar|LD|S|toor,radish,mustard|35|g,o
pumpkin-kootu|Pumpkin kootu|sabzi|LD|S|pumpkin,moong,coconut,mustard|25|g
capsicum-poriyal|Capsicum poriyal|sabzi|LD|S|capsicum,coconut,mustard|15|t
cauliflower-poriyal|Cauliflower poriyal|sabzi|LD|S|cauliflower,mustard|20|o,t
phulkopir-dalna|Phulkopir dalna|sabzi|LD|B|cauliflower,potato,peas,tomato|30|g
bandhakopi|Bandhakopir torkari|sabzi|LD|B|cabbage,potato,peas|25|
palong-shaak|Palong shaak|sabzi|LD|B|spinach,mustard|20|
undhiyu|Undhiyu|sabzi|LD|G|potato,brinjal,beans,peanut,coconut,besan,wheat,sesame,methi|60|h,t
sev-tameta|Sev tameta|sabzi|LD|G|tomato,besan,mustard|15|g,o
ringan-ravaiya|Ringan ravaiya|sabzi|LD|G|brinjal,peanut|35|o
guvar|Guvar nu shaak|sabzi|LD|G|clusterbeans|25|t,o
batata-bhaji|Batata bhaji|sabzi|LD|M,G|potato,mustard|20|o,t
matki-usal|Matki usal|sabzi|LD|M|matki|30|g,o,soak=Needs matki sprouts, start two days before
pithla|Pithla|sabzi|LD|M|besan,mustard|15|g,o
bharli-vangi|Bharli vangi|sabzi|LD|M|brinjal,peanut,coconut|35|g,O
shukto|Shukto|sabzi|L|B|bittergourd,potato,drumstick,milk,mustard|40|g
aloo-posto|Aloo posto|sabzi|LD|B|potato,poppy|25|
alur-dom|Alur dom|sabzi|LD|B|potato,tomato|35|g,o
begun-bhaja|Begun bhaja|sabzi|LD|B|brinjal|15|
labra|Labra|sabzi|LD|B|pumpkin,brinjal,potato,radish|30|
dhokar-dalna|Dhokar dalna|sabzi|LD|B|chana-dal,potato|50|g,h,soak=Soak chana dal tonight
roti|Roti|roti|LD|*|wheat|15|t
puri|Puri|roti|LD|N,P,G,M,B|wheat|25|h
naan|Naan|roti|LD|P,N|maida,curd|35|h
bhature|Bhature|roti|LD|P,N|maida,curd|40|h
missi-roti|Missi roti|roti|LD|P,N|wheat,besan|20|o,t
makki-roti|Makki roti|roti|LD|P|maize|20|
bajra-roti|Bajra rotla|roti|LD|G,N|bajra|20|
jowar-bhakri|Jowar bhakri|roti|LD|M,G|jowar|20|
rice|Steamed rice|rice|LD|*|rice|20|t
jeera-rice|Jeera rice|rice|LD|N,P|rice|20|t
peas-rice|Matar rice|rice|LD|N,P,B|rice,peas|25|t
curd-rice|Curd rice|one|LD|S|rice,curd,mustard|15|t
lemon-rice|Lemon rice|one|L|S|rice,peanut,mustard|20|t
tamarind-rice|Tamarind rice|one|L|S|rice,peanut,sesame,mustard|25|t
bisi-bele|Bisi bele bath|one|LD|S|rice,toor,carrot,beans,cashew,mustard|45|h,o,t
khichdi|Moong dal khichdi|one|LD|N,G,P,M|rice,moong|25|o
bengali-khichuri|Khichuri|one|LD|B|rice,moong,potato,cauliflower|40|
veg-pulao|Vegetable pulao|one|LD|N,P,M,B|rice,carrot,peas,beans|30|o,t
paneer-pulao|Paneer pulao|one|LD|N,P|rice,paneer,peas|30|o,t
veg-biryani|Vegetable biryani|one|LD|N,S|rice,carrot,peas,beans,curd,cashew|55|h,O,t
pav-bhaji|Pav bhaji|one|D|M,N,G|bread,potato,peas,butter,tomato|40|h,O
dal-dhokli|Dal dhokli|one|LD|G|wheat,toor,peanut|40|h
masala-bhat|Masale bhat|one|LD|M|rice,ivygourd,cashew|35|o,t
veg-pasta|Vegetable pasta|one|D|*|maida,capsicum,tomato|25|O
curd|Curd|curd|LD|*|curd|1|
boondi-raita|Boondi raita|curd|LD|N,P|curd,besan|5|
cucumber-raita|Cucumber raita|curd|LD|*|curd,cucumber|5|
kachumber|Kachumber|salad|LD|*|cucumber,tomato|5|o
cucumber-salad|Cucumber salad|salad|LD|*|cucumber|3|
carrot-salad|Carrot koshimbir|salad|LD|M,G|carrot,peanut|7|
tomato-salad|Tomato salad|salad|LD|*|tomato|3|
pickle|Pickle|pickle|LD|*|mustard,sesame|1|
papad|Papad|pickle|LD|*|urad|3|
kheer|Rice kheer|sweet|LD|N,P,B|rice,milk,cashew,almond|40|
suji-halwa|Suji halwa|sweet|LD|N,P|suji,ghee,cashew,almond|20|
jaggery|Jaggery|sweet|LD|*|jaggery|1|
payasam|Semiya payasam|sweet|LD|S|maida,milk,cashew|25|
sukhdi|Sukhdi|sweet|LD|G|wheat,jaggery,ghee|20|
lapsi|Lapsi|sweet|LD|G,M|dalia,jaggery,ghee|25|
shrikhand|Shrikhand|sweet|LD|G,M|curd,cashew,almond|10|soak=Hang the curd overnight
mishti-doi|Mishti doi|sweet|LD|B|curd,milk|10|soak=Set mishti doi the night before
badam-halwa|Badam halwa|sweet|LD|S,N|almond,ghee,milk|40|
gajar-halwa|Gajar halwa|sweet|LD|N,P|carrot,milk,cashew,almond,ghee|50|
moong-halwa|Moong dal halwa|sweet|LD|N|moong,ghee,milk,cashew,almond|45|
fruit|Cut fruit|sweet|LD|*||5|
keerai|Keerai masiyal|sabzi|LD|S|spinach,mustard|20|o
vatha-kuzhambu|Vatha kuzhambu|sambar|LD|S|sesame,mustard|30|g,o
sundal|Chana sundal|sabzi|LD|S|kala-chana,coconut,mustard|20|t,soak=Soak chana tonight
musur-bengali|Musur dal|dal|LD|B|masoor|20|g,o
moong-bhaja|Bhaja moong dal|dal|LD|B|moong|25|g
lau-ghonto|Lau ghonto|sabzi|LD|B|bottlegourd,moong|25|
egg-curry|Egg curry|nonveg|LD|*|egg,tomato|30|g,O
egg-bhurji|Egg bhurji|nonveg|LD|*|egg,tomato|12|O,t
chicken-curry|Chicken curry|nonveg|LD|*|chicken,tomato|45|g,h,O
butter-chicken|Butter chicken|nonveg|LD|P,N|chicken,cream,butter,cashew,tomato|50|g,h,O
chicken-fry|Pepper chicken|nonveg|LD|S|chicken|35|O,t
chicken-biryani|Chicken biryani|nonvegone|LD|*|chicken,rice,curd,cashew|60|h,O
egg-biryani|Egg biryani|nonvegone|LD|*|egg,rice,curd,cashew|50|h,O
mutton-biryani|Mutton biryani|nonvegone|LD|*|mutton,rice,curd,cashew|60|h,O
fish-curry|Fish curry|nonveg|LD|S,M,B|fish,coconut|35|g,O
ilish-bhapa|Bhapa ilish|nonveg|LD|B|fish,mustard,coconut|30|
doi-maach|Doi maach|nonveg|LD|B|fish,curd|35|g,o
macher-jhol|Macher jhol|nonveg|LD|B|fish,potato,mustard|35|g,o
fish-fry|Fish fry|nonveg|LD|*|fish|20|o
mutton-curry|Mutton curry|nonveg|LD|*|mutton,tomato|75|g,h,O
prawn-curry|Prawn curry|nonveg|LD|S,B,M|prawn,coconut|30|g,O
`;
const parse = (l) => {
  const [id, name, slot, meals, regions, ing, mins, flags = ''] = l.split('|');
  const f = flags.split(',').filter(Boolean), has = (x) => f.includes(x);
  return { id, name, slot, meals: [...meals].map((m) => ({ B: 'breakfast', L: 'lunch', D: 'dinner' })[m]),
    regions: regions.split(','), ing: ing ? ing.split(',') : [], mins: +mins, gravy: has('g'), heavy: has('h'),
    onion: has('O') ? 'must' : has('o') ? 'opt' : null, tiffin: has('t'), usesLeftover: has('lr') ? 'rice' : has('lt') ? 'roti' : null,
    prep: (flags.match(/soak=(.*)$/) || [])[1] || null };
};
export const DISHES = RAW.trim().split('\n').map(parse);
export const BY_ID = Object.assign(Object.create(null), Object.fromEntries(DISHES.map((d) => [d.id, d])));
export const REGIONS = { N: 'North Indian', P: 'Punjabi', S: 'South Indian', G: 'Gujarati', M: 'Maharashtrian', B: 'Bengali' };

// Ingredient names: English | spoken variants (Latin) | Devanagari. fresh=1 means bought fresh.
const ING = `
potato|aloo,aaloo,alu,potatoes,batata,urulaikizhangu,bateta|आलू,बटाटा|1
cauliflower|gobhi,gobi,phool gobhi,phoolgobhi,ful gobi,phulkopi,fulkopi|गोभी,फूलगोभी,फूल गोभी|1
cabbage|patta gobhi,pattagobhi,patta gobi,band gobhi,bandh gobhi,muttaikose,kobi,bandhakopi|पत्ता गोभी,पत्तागोभी,बंद गोभी|1
okra|vendakkai,bhinda,bhindi,bhendi,ladyfinger,lady finger,ladies finger,vendakkai|भिंडी,भिन्डी|1
bottlegourd|lau,lauki,loki,dudhi,ghiya,bottle gourd|लौकी,घीया,दूधी|1
ridgegourd|turiya,tori,turai,torai,ridge gourd,jhinge|तोरी,तुरई|1
bittergourd|karela,bitter gourd,pavakkai,uchhe,uchche|करेला,करेले|1
tinda|tinde|टिंडा,टिंडे|1
brinjal|kathirikkai,ringan,baingan,baigan,began,eggplant,vangi,begun,ringna|बैंगन|1
spinach|palak,keerai|पालक|1
methi|fenugreek|मेथी|1
mustard-greens|sarson,saag|सरसों,साग|1
peas|matar,mutter,mattar|मटर|1
carrot|gajar,carrots|गाजर|1
radish|mooli,muli|मूली|1
beetroot|chukandar,beet|चुकंदर|1
beans|french beans,farasbi|बीन्स,फलियां|1
clusterbeans|guvar,gavar|ग्वार,गवार|1
capsicum|shimla mirch,shimla,bell pepper|शिमला मिर्च|1
pumpkin|kaddu,kaddoo,kumro|कद्दू|1
mushroom|mushrooms|मशरूम|1
drumstick|murungakkai,sahjan,moringa|सहजन|1
ivygourd|tendli,tindora,kundru|कुंदरू|1
ashgourd|petha,ash gourd|पेठा|1
cucumber|kheera,khira,kakdi|खीरा,ककड़ी|1
tomato|tamatar,tomatoes,thakkali,tameta|टमाटर|1
onion|vengayam,pyaaz,pyaz,pyaj,kanda,dungli,dungri,peyaj|प्याज,प्याज़|1
paneer|panir,cottage cheese|पनीर|1
curd|chaas,thayir,doi,dahi,yogurt,yoghurt|दही|1
milk|doodh,dudh|दूध|1
cream|malai|मलाई|1
garlic|lahsun,lehsun,lasan,poondu|लहसुन|1
butter|makhan|मक्खन|1
bread|pav,double roti|ब्रेड,पाव|1
egg|dim,anda,ande,eggs,muttai|अंडा,अंडे,अण्डा|1
chicken|murga,murgi,kozhi|चिकन,मुर्गा|1
fish|maach,rui,katla,ilish,hilsa,machli,machhli,machi,meen|मछली|1
mutton|gosht|मटन|1
prawn|chingri,shrimp,jhinga,prawns|झींगा|1
coconut|nariyal,thengai|नारियल|1
rice|saadam,sadam,chawal,chaawal,chawl,bhaat,bhat|चावल,भात,राइस|0
roti|rotli,chapati,chapatti,rotiyan,phulka|रोटी,रोटियां,रोटियाँ,चपाती|0
toor|arhar,tuvar,toor dal,arhar dal,paruppu,tuvar dal|अरहर,तूर|0
moong|mung,mag|मूंग,मूँग|0
masoor|masur,musur|मसूर|0
urad|udad|उड़द|0
chana-dal|chana dal|चना दाल|0
chana|kabuli chana,chickpeas,chickpea|काबुली चना|0
kala-chana|kala chana,kale chane|काला चना,काले चने|0
lobia|chawli|लोबिया|0
matki|moth|मटकी|0
soy|soya,soyabean,soya chunks|सोया|0
besan|gram flour|बेसन|0
suji|rava,sooji|सूजी|0
sabudana|sago|साबूदाना|0
wheat|gehu,gehun,aata,atta|आटा,गेहूं|0
maida|refined flour|मैदा|0
peanut|peanuts,moongphali,mungfali,moongfali,singdana,groundnut,groundnuts,verkadalai,nilakadalai,kadalai|मूंगफली,मूँगफली|0
cashew|kaju,cashews,mundhiri|काजू|0
almond|badam,almonds|बादाम|0
ghee|desi ghee|घी|0
sesame|til,ellu|तिल|0
mustard|rai|राई|0
pointedgourd|parwal,potol|परवल|1
ginger|adrak,adrakh|अदरक|0
mint|pudina,podina|पुदीना,पुदिना|0
coriander|dhaniya,dhania,hara dhaniya,kothmir|धनिया,हरा धनिया|0
green-chilli|hari mirch,hari mirchi,mirchi|हरी मिर्च|0
lemon|nimbu,neembu|नींबू,निम्बू|0
tofu|tofu|टोफू|0
noodles|noodle,maggi,chowmein|नूडल्स,मैगी|0
cumin|jeera,zeera|जीरा|0
sugar|cheeni,chini|चीनी|0
poppy|khus khus,posto|खसखस|0
taro|arbi,arvi,ghuiya,kachalu,colocasia|अरबी,घुइयां|1
sweet-potato|shakarkandi,shakarkand,sweet potato|शकरकंद,शकरकंदी|1
kachcha-kela|kachcha kela,kaccha kela,kacha kela,vazhakkai|कच्चा केला|1
kela|kele|केला,केले|1
jackfruit|kathal,katahal|कटहल|1
apple|seb,apples|सेब|1
yam|suran,jimikand|सूरन,जिमीकंद|1
broccoli|brokoli|ब्रोकली|1
corn|makka,bhutta,sweet corn|मक्का,भुट्टा|1
`;
export const INGREDIENTS = ING.trim().split('\n').map((l) => {
  const [id, a, d, fresh] = l.split('|');
  return { id, names: [id.replace('-', ' '), ...a.split(',')], deva: d.split(','), fresh: fresh === '1' };
});
export const ING_BY_ID = Object.assign(Object.create(null), Object.fromEntries(INGREDIENTS.map((i) => [i.id, i])));
const LABEL = { bottlegourd: 'Lauki', cauliflower: 'Gobhi', cabbage: 'Patta gobhi', okra: 'Bhindi', potato: 'Aloo', ridgegourd: 'Tori', bittergourd: 'Karela', brinjal: 'Baingan', spinach: 'Palak', methi: 'Methi', peas: 'Matar', carrot: 'Gajar', radish: 'Mooli', capsicum: 'Shimla mirch', pumpkin: 'Kaddu', clusterbeans: 'Guvar', 'mustard-greens': 'Sarson', ivygourd: 'Tendli', ashgourd: 'Ash gourd', toor: 'Toor dal', moong: 'Moong dal', masoor: 'Masoor dal', urad: 'Urad dal', chana: 'Kabuli chana', soy: 'Soya', 'taro': 'Arbi', 'sweet-potato': 'Shakarkandi', 'kachcha-kela': 'Kachcha kela', 'jackfruit': 'Kathal', 'apple': 'Apple', 'yam': 'Suran', 'broccoli': 'Broccoli', 'corn': 'Corn' };
// Often made with nuts at home or outside, though our recipe has none. Shown as a reminder to homes that avoid nuts.
export const MAYBE_NUTS = new Set(['idli', 'dosa', 'masala-dosa', 'uttapam', 'medu-vada', 'appam', 'pesarattu', 'matar-paneer', 'kadai-paneer', 'palak-paneer', 'paneer-butter-masala', 'lauki-kofta', 'methi-malai', 'malai-kofta', 'veg-pulao', 'dal-makhani', 'paneer-bhurji', 'thepla', 'dhokla', 'handvo', 'poha-plain', 'baingan-bharta', 'ringan-ravaiya', 'sabudana-khichdi']);
export const label = (id) => LABEL[id] || id.replace('-', ' ').replace(/^./, (c) => c.toUpperCase());
export const ALLERGENS = {
  dairy: ['milk', 'curd', 'paneer', 'cream', 'butter', 'ghee'], gluten: ['wheat', 'maida', 'suji', 'bread', 'dalia', 'oats'],
  peanut: ['peanut'], nuts: ['cashew', 'almond'], egg: ['egg'], fish: ['fish'], shellfish: ['prawn'], soy: ['soy'], sesame: ['sesame'], mustard: ['mustard'], coconut: ['coconut'],
};
export const MEATS = ['egg', 'chicken', 'fish', 'mutton', 'prawn'];
export const ROOTS = ['potato', 'carrot', 'radish', 'beetroot', 'onion', 'taro', 'sweet-potato', 'yam'];
