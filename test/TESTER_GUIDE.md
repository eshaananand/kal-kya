# Testing Kal Kya as a real home cook
Base URL http://127.0.0.1:8790/api (JSON). Send `Authorization: Bearer <token>` after creating or joining. This test server lets you pretend it is another day with the header `X-Now: 2026-12-24T12:30:00Z` (UTC; India is +5:30). Without a date, calls use tomorrow. AI is off here, so replies come from the built-in rules.

- POST /circle {name, assistantName, prefs:{regions:[N,P,S,G,M,B], diet:veg|egg|nonveg|mixed, jain:bool, meats:[egg,chicken,fish,mutton,prawn], vegDays:[0=Sun..6], avoid:[peanut,nuts,dairy,gluten,egg,fish,shellfish,soy,sesame,mustard,coconut,onion, or an ingredient id], plates:{lunch:[roti,rice,dal,sabzi,sabzi2,sambar,curd,salad,pickle,sweet,one], dinner:[...]}}} -> token and full state
- POST /join {code,name} (max 5 people); GET /state?date=YYYY-MM-DD (today to 7 days ahead)
- POST /talk {text, date, meal?, pending?:[cards from the last reply that are not saved yet, so a new message can add to or correct them]} -> what it understood (cards), options, reply. This saves nothing yet.
- POST /apply {date, cards:[the cards you agree with], option?:one of the options} -> saves them
- POST /meal {date, meal, action: accept|fresh|swap|never|remove|add|out|skip|restore|undo, slot, dishId, to?}; POST /acceptAll {date}
- GET /alternatives?date&meal&slot&dishId&q ; POST /suggestion {date,id,action:use|no}
- POST /answer {id,value|skip:true}; POST /made {date,meal,yes}; POST /task {date,key,action:claim|done}; POST /kitchen {remove|id,cooked:today|yesterday|older}
- GET /learned ; GET /reminder ; GET /feed?since=0
