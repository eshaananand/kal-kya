# Kal Kya (working name)
Helps an Indian home settle tomorrow's breakfast, lunch and dinner together.

## Run it on this Mac
```bash
cd server && npm install && npm start
```
Open http://localhost:8787. The dashboard is at /dashboard; its key is `ADMIN_KEY` in `.env`, created on first start.

## Where things are
- `server/src/dishes.js`: dishes, ingredients, allergens
- `server/src/engine.js`: food rules, taste engine, meal building
- `server/src/understand.js`: reads English, Hinglish and Hindi without AI
- `server/src/ai.js`: optional AI layer; its picks are re-checked by the food rules
- `server/src/api.js`: family circle, meals, reminders, error tracking
- `cloudflare/`, `wrangler.jsonc`: the same server for Cloudflare's free plan
- `web/`: the app for Android and iPhone, and the dashboard
- `android/`: small APK shell (mic, speech, reminders)
- `test/`: automatic tests and the guide for persona testers

## How it understands people
Three short questions: what's at home, what's finished, any wishes. Answers are tapped, spoken or typed in Hindi, English or a mix, and read by plain rules in `understand.js`. A word it doesn't know is asked about once and remembered for that family.
There is no AI in the app. `ai.js` is an unused experiment and stays off unless `AI_ON=1` or a key is set on the server; the Cloudflare version leaves it out completely.

## Put it online for free (Cloudflare)
The free plan needs no server of your own, and stops with an error instead of charging when its daily limits are passed.
1. In the Cloudflare dashboard, create a Worker from this GitHub repository. Deploy command: `npx wrangler deploy`.
2. Add a secret called `ADMIN_KEY` (any long password). It opens `/dashboard`.
3. From then on, every push to `main` updates the app. Open apps show "The app has been updated. Tap to refresh." Family data stays, because it is kept in the Durable Object, not in the app.

To try it on a computer: `npx wrangler dev`.

## Test
```bash
cd server && npm test
```

## Android
```bash
cd android && ./gradlew assembleDebug
```
The debug APK works only in the emulator beside this server. For phones, host the server over HTTPS, then build with `./gradlew assembleRelease -PserverUrl=https://your-server` and a signing key in `android/keystore.properties`. Back up that key: without it, installed apps can't be updated.
Changes in `web/` and `server/` reach every phone without a new APK. Only changes in `android/` need one.

## Credits
Lettering: Anek Latin, SIL Open Font License (`web/anek-LICENSE.txt`).
