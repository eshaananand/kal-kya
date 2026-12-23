// Same shape as server/src/store.js, kept in the Durable Object's own SQLite database: one row per family, one per event.
export function sqlStore(sql) {
  sql.exec('CREATE TABLE IF NOT EXISTS circles (id TEXT PRIMARY KEY, body TEXT NOT NULL)'); sql.exec('CREATE TABLE IF NOT EXISTS events (n INTEGER PRIMARY KEY, c INTEGER, body TEXT NOT NULL)');
  const cache = new Map(), saved = new Map(), index = { token: new Map(), code: new Map() };
  const drop = (id) => { for (const m of Object.values(index)) for (const [k, v] of m) if (v === id) m.delete(k); };
  const reindex = (c) => { drop(c.id); c.members.forEach((m) => index.token.set(m.token, c.id)); index.code.set(c.code, c.id); };
  for (const r of sql.exec('SELECT id, body FROM circles')) { const c = JSON.parse(r.body); cache.set(c.id, c); saved.set(c.id, r.body); reindex(c); }
  let events = [...sql.exec('SELECT body FROM events ORDER BY n')].map((r) => JSON.parse(r.body));
  return {
    // Opening the app also calls save, so skip the write when nothing changed: the free plan counts writes.
    save(c) { cache.set(c.id, c); reindex(c); const body = JSON.stringify(c); if (saved.get(c.id) === body) return; sql.exec('INSERT INTO circles (id, body) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body', c.id, body); saved.set(c.id, body); },
    byToken: (h) => cache.get(index.token.get(h)), byCode: (k) => cache.get(index.code.get(k)), all: () => [...cache.values()],
    remove(c) { cache.delete(c.id); saved.delete(c.id); drop(c.id); events = events.filter((e) => e.c !== c.num); sql.exec('DELETE FROM circles WHERE id = ?', c.id); sql.exec('DELETE FROM events WHERE c = ?', c.num); },
    event(e) { events.push(e); sql.exec('INSERT INTO events (c, body) VALUES (?, ?)', e.c ?? null, JSON.stringify(e)); }, events: () => events,
    nextNum() { return 1 + Math.max(0, ...[...cache.values()].map((c) => c.num || 0), ...events.map((e) => e.c || 0)); },
  };
}
