import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'), envFile = path.join(root, '.env');
if (!fs.existsSync(envFile)) fs.writeFileSync(envFile, `# Private. Never commit or share.\nADMIN_KEY=${crypto.randomBytes(12).toString('hex')}\n# ANTHROPIC_API_KEY=\n# AI_MODEL=claude-opus-5-6\n`, { mode: 0o600 });
for (const l of fs.readFileSync(envFile, 'utf8').split('\n')) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].trim(); }
const { createApi } = await import('./api.js'), { fileStore } = await import('./store.js'), { understand } = await import('./understand.js');
const handle = createApi({ store: fileStore(process.env.DATA_DIR || path.join(root, 'data')), testClock: process.env.TEST_CLOCK === '1', adminKey: process.env.ADMIN_KEY });
const web = path.join(root, 'web'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2' };
// One short code for the current screens. An open app compares it with its own and offers a refresh when they differ.
let ver = '', verAt = 0; const version = () => { if (Date.now() - verAt > 3000) { verAt = Date.now(); const h = crypto.createHash('sha256'); for (const f of ['index.html', 'style.css', 'app.js']) h.update(fs.readFileSync(path.join(web, f))); ver = h.digest('hex').slice(0, 10); } return ver; };
const HEAD = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'", 'Cache-Control': 'no-cache' };
http.createServer(async (req, res) => {
  const send = (code, type, data) => { // text goes compressed, which matters on slow mobile data
    const zip = data.length > 900 && /text|json|javascript|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || ''); res.writeHead(code, { ...HEAD, 'X-App': version(), 'Content-Type': type, Vary: 'Accept-Encoding', ...(zip ? { 'Content-Encoding': 'gzip' } : {}) }); res.end(zip ? zlib.gzipSync(data) : data); };
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.startsWith('/api/')) {
    let raw = ''; for await (const ch of req) { raw += ch; if (raw.length > 60000) return send(413, 'application/json', '{"error":"That was too long."}'); }
    let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch { return send(400, 'application/json', '{"error":"Could not read that."}'); }
    const [code, out] = await handle(req, body && typeof body === 'object' ? body : {}, req.socket.remoteAddress); return send(code, 'application/json', JSON.stringify(out));
  }
  const f = path.join(web, p === '/' || p.startsWith('/join/') ? 'index.html' : p === '/dashboard' ? 'dashboard.html' : p);
  if (!f.startsWith(web + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(404, 'text/plain', 'Not found');
  const data = fs.readFileSync(f); send(200, TYPES[path.extname(f)] || 'application/octet-stream', path.basename(f) === 'index.html' ? data.toString().replace('__APP__', version()) : data);
}).listen(+process.env.PORT || 8787, process.env.HOST || '127.0.0.1', () => {
  // The first message is slow while word patterns are prepared, so do that now.
  for (const t of ['aloo hai pyaaz hai tamater nahi hai aur dal bachi hai subah ki kal kya banau', 'मेरे पास आलू है गोभी नहीं है', 'rajma bana do raat ko']) understand({ prefs: {} }, t, { today: '2026-01-01', date: '2026-01-02' }); console.log('Ready on', process.env.PORT || 8787);
});
