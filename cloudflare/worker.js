import { DurableObject } from 'cloudflare:workers';
import { createApi } from '../server/src/api.js';
import { sqlStore } from './store.js';
import { VERSION } from './dist-version.js';
const json = (code, text) => new Response(text, { status: code, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-App': VERSION } });

/** The one small server behind the app. It holds every family in the test. */
export class Kitchen extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.handle = createApi({ store: sqlStore(ctx.storage.sql), adminKey: env.ADMIN_KEY }); }
  async fetch(req) {
    const u = new URL(req.url), raw = req.method === 'GET' ? '' : await req.text(); if (raw.length > 60000) return json(413, '{"error":"That was too long."}');
    let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch { return json(400, '{"error":"Could not read that."}'); }
    const [code, out] = await this.handle({ method: req.method, url: u.pathname + u.search, headers: Object.fromEntries(req.headers) }, body && typeof body === 'object' ? body : {}, req.headers.get('CF-Connecting-IP') || '');
    return json(code, JSON.stringify(out));
  }
}
// Only /api comes here. The screens are plain files that Cloudflare serves by itself.
export default { fetch: (req, env) => env.KITCHEN.get(env.KITCHEN.idFromName('main'), { locationHint: 'apac' }).fetch(req) };
