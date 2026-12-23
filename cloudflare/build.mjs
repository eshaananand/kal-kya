// Copies the screens to dist/ and stamps them with a version, so open apps can offer "Tap to refresh" after an update.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), web = path.join(root, 'web'), dist = path.join(root, 'dist');
const h = crypto.createHash('sha256'); for (const f of ['index.html', 'style.css', 'app.js']) h.update(fs.readFileSync(path.join(web, f))); const v = h.digest('hex').slice(0, 10);
fs.rmSync(dist, { recursive: true, force: true }); fs.cpSync(web, dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'index.html'), fs.readFileSync(path.join(web, 'index.html'), 'utf8').replace('__APP__', v));
fs.writeFileSync(path.join(dist, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  Cache-Control: no-cache\n  Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'\n`);
fs.writeFileSync(path.join(root, 'cloudflare/dist-version.js'), `export const VERSION = '${v}';\n`); console.log('Built version', v);
