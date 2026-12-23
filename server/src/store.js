import fs from 'node:fs';
import path from 'node:path';
// One JSON file per family, one line per event. Swappable for a hosted database later.
export function fileStore(dir) {
  fs.mkdirSync(path.join(dir, 'circles'), { recursive: true });
  const cache = new Map(), file = (id) => path.join(dir, 'circles', id + '.json'), log = path.join(dir, 'events.jsonl');
  const index = { token: new Map(), code: new Map() };
  const reindex = (c) => { for (const [k, v] of index.token) if (v === c.id) index.token.delete(k); for (const [k, v] of index.code) if (v === c.id) index.code.delete(k); c.members.forEach((m) => index.token.set(m.token, c.id)); index.code.set(c.code, c.id); };
  for (const f of fs.readdirSync(path.join(dir, 'circles'))) if (f.endsWith('.json')) { const c = JSON.parse(fs.readFileSync(path.join(dir, 'circles', f), 'utf8')); cache.set(c.id, c); reindex(c); }
  let events = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return {
    save(c) { cache.set(c.id, c); reindex(c); const t = file(c.id) + '.tmp'; fs.writeFileSync(t, JSON.stringify(c), { mode: 0o600 }); fs.renameSync(t, file(c.id)); },
    byToken: (h) => cache.get(index.token.get(h)), byCode: (k) => cache.get(index.code.get(k)), all: () => [...cache.values()],
    remove(c) { cache.delete(c.id); for (const m of Object.values(index)) for (const [k, v] of m) if (v === c.id) m.delete(k); fs.rmSync(file(c.id), { force: true }); events = events.filter((e) => e.c !== c.num); fs.writeFileSync(log, events.map((e) => JSON.stringify(e) + '\n').join('')); },
    event(e) { events.push(e); fs.appendFileSync(log, JSON.stringify(e) + '\n', { mode: 0o600 }); }, events: () => events,
    nextNum() { return 1 + Math.max(0, ...[...cache.values()].map((c) => c.num || 0), ...events.map((e) => e.c || 0)); },
  };
}
