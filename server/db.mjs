// One person's data: a SQLite file. Every write is a transaction that is on the disk before the device hears "ok".
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mergeEdit, newTimes, same } from '../js/merge.js';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS records (c TEXT, id TEXT, rev INTEGER NOT NULL, data TEXT NOT NULL, times TEXT NOT NULL, PRIMARY KEY (c, id)) WITHOUT ROWID;
  CREATE UNIQUE INDEX IF NOT EXISTS records_rev ON records (rev);
  -- every version a record ever had; its last rev is the server's position
  CREATE TABLE IF NOT EXISTS history (rev INTEGER PRIMARY KEY AUTOINCREMENT, c TEXT, id TEXT, op TEXT, device TEXT, at INTEGER, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS history_id ON history (c, id);
  -- edits already received: one sent twice (the answer got lost) counts once
  CREATE TABLE IF NOT EXISTS ops (op TEXT PRIMARY KEY) WITHOUT ROWID;
  -- two devices changed the same thing: what didn't make it into the record
  CREATE TABLE IF NOT EXISTS conflicts (n INTEGER PRIMARY KEY, at INTEGER, c TEXT, id TEXT, device TEXT, sent TEXT, had TEXT, kept TEXT);
  CREATE TABLE IF NOT EXISTS files (path TEXT PRIMARY KEY, text TEXT NOT NULL, at INTEGER) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS file_history (n INTEGER PRIMARY KEY, path TEXT, text TEXT, at INTEGER);
`;
const PAGE = 2000;
const AHEAD = 5 * 60_000;

export const shaOf = (text) => createHash('sha256').update(text).digest('hex');
export class BadRequest extends Error {}
const check = (ok, msg) => { if (!ok) throw new BadRequest(msg); };

export function openDb(path) {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  const q = Object.fromEntries(Object.entries({
    get: 'SELECT rev, data, times FROM records WHERE c = ? AND id = ?',
    put: 'INSERT INTO records (c, id, rev, data, times) VALUES (?, ?, ?, ?, ?) ON CONFLICT (c, id) DO UPDATE SET rev = excluded.rev, data = excluded.data, times = excluded.times',
    first: 'SELECT data FROM history WHERE c = ? AND id = ? ORDER BY rev LIMIT 1',
    log: 'INSERT INTO history (c, id, op, device, at, data) VALUES (?, ?, ?, ?, ?, ?)',
    seen: 'SELECT 1 FROM ops WHERE op = ?',
    see: 'INSERT INTO ops (op) VALUES (?)',
    clash: 'INSERT INTO conflicts (at, c, id, device, sent, had, kept) VALUES (?, ?, ?, ?, ?, ?, ?)',
    last: 'SELECT rev, op FROM history ORDER BY rev DESC LIMIT 1',
    opAt: 'SELECT op FROM history WHERE rev = ?',
    since: `SELECT c, id, rev, data FROM records WHERE rev > ? ORDER BY rev LIMIT ${PAGE + 1}`,
    ids: 'SELECT c, id FROM records',
    file: 'SELECT text FROM files WHERE path = ?',
    filePut: 'INSERT INTO files (path, text, at) VALUES (?, ?, ?) ON CONFLICT (path) DO UPDATE SET text = excluded.text, at = excluded.at',
    fileLog: 'INSERT INTO file_history (path, text, at) VALUES (?, ?, ?)',
    files: 'SELECT path FROM files ORDER BY path',
    history: 'SELECT rev, at, device, op, data FROM history WHERE c = ? AND id = ? ORDER BY rev',
    conflicts: 'SELECT * FROM conflicts ORDER BY n DESC LIMIT ?',
  }).map(([k, sql]) => [k, db.prepare(sql)]));

  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  }

  function apply({ op, c, id, before = null, after, moved = false }, device, now) {
    check(typeof op === 'string' && op.length > 0 && op.length <= 200, 'op');
    check(/^[a-z_]{1,40}$/.test(c || ''), 'collection');
    check(typeof id === 'string' && id.length > 0 && id.length <= 300, 'id');
    check(after && typeof after === 'object' && after.id === id, 'after');
    check(before === null || (typeof before === 'object' && before.id === id), 'before');
    if (q.seen.get(op)) return;
    q.see.run(op);
    // A device whose clock runs ahead must not win every conflict for ever.
    if (after.updatedAt > now + AHEAD) after = { ...after, updatedAt: now };
    const row = q.get.get(c, id);
    const current = row ? JSON.parse(row.data) : null; const times = row ? JSON.parse(row.times) : {};
    // Moving from GitHub, one device after the other: the first one brought the version they all had.
    if (moved && !before && current) before = JSON.parse(q.first.get(c, id).data);
    const { rec, lost } = mergeEdit(before, after, current, times, c);
    if (lost) q.clash.run(now, c, id, device, JSON.stringify(after), JSON.stringify(current), JSON.stringify(rec));
    if (current && same(rec, current)) return;
    const data = JSON.stringify(rec);
    const { lastInsertRowid } = q.log.run(c, id, op, device, now, data);
    q.put.run(c, id, Number(lastInsertRowid), data, JSON.stringify(newTimes(times, current, rec, after.updatedAt || 0)));
  }

  return {
    // Takes a device's edits and answers with everything that changed since `cursor`. `tag` is the edit that made
    // the change at `cursor`: if it isn't the same one here, this database isn't the one the device knew (restored
    // from a backup, or new), and the device is told to start over and send all it has.
    sync({ device = '', cursor = 0, tag = '', ops = [] }, now = Date.now()) {
      check(Number.isInteger(cursor) && cursor >= 0, 'cursor');
      check(Array.isArray(ops) && ops.length <= 1000, 'ops');
      if (cursor > 0 && q.opAt.get(cursor)?.op !== tag) return { reset: true };
      return atomic(() => {
        for (const o of ops) apply(o || {}, String(device).slice(0, 80), now);
        const rows = q.since.all(cursor);
        const more = rows.length > PAGE;
        if (more) rows.pop();
        const last = more ? rows.at(-1).rev : q.last.get()?.rev || 0;
        const records = rows.map((r) => ({ c: r.c, rec: JSON.parse(r.data) }));
        // The records just sent, always: an edit that lost changes nothing here, but the device must learn it.
        const sent = new Set(records.map((r) => `${r.c}/${r.rec.id}`));
        const own = [];
        for (const { c, id } of ops) {
          if (sent.has(`${c}/${id}`)) continue;
          sent.add(`${c}/${id}`);
          const r = q.get.get(c, id);
          if (r) own.push({ c, rec: JSON.parse(r.data) });
        }
        return { records: [...own, ...records], cursor: last, tag: last ? q.opAt.get(last).op : '', more };
      });
    },
    rev: () => q.last.get()?.rev || 0,
    ids() { const out = {}; for (const r of q.ids.all()) (out[r.c] ||= []).push(r.id); return out; },

    readFile(path) { const r = q.file.get(path); return r ? { text: r.text, sha: shaOf(r.text) } : null; },
    // Writes only over the version the device read; false = someone else wrote first.
    writeFile(path, text, sha = null, now = Date.now()) {
      check(/^(data|archive)\/[\w./-]{1,200}$/.test(path) && !path.includes('..'), 'path');
      check(typeof text === 'string', 'text');
      return atomic(() => {
        const cur = q.file.get(path);
        if ((cur ? shaOf(cur.text) : null) !== sha) return false;
        if (cur?.text !== text) { q.filePut.run(path, text, now); q.fileLog.run(path, text, now); }
        return true;
      });
    },
    listFiles: (prefix) => q.files.all().map((r) => r.path).filter((p) => p.startsWith(prefix)),

    history: (c, id) => q.history.all(c, id),
    conflicts: (n = 50) => q.conflicts.all(n),
    backup(to) { db.prepare('VACUUM INTO ?').run(to); },
    close: () => db.close(),
  };
}
