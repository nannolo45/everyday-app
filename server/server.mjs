#!/usr/bin/env node
// Everyday's own server: keeps the data, syncs the devices, and serves the web app. No dependencies: Node's own
// HTTP and SQLite. See README.md here for how to set it up.
//
//   node server.mjs                     start
//   node server.mjs user add <name>     a new person, with their own data: prints their access key
//   node server.mjs user key <name>     a new access key for them (the old one stops working)
//   node server.mjs user list
//   node server.mjs conflicts [name]    what two devices changed at once, and what was kept
//   node server.mjs history <name> <collection> <id>    every version of one record
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGzip, gzipSync } from 'node:zlib';
import { openBlobs, TYPES } from './blobs.mjs';
import { BadRequest, openDb } from './db.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_BODY = 32 * 1024 * 1024;
const KEEP_BACKUPS = 30;
// The web app: the same files as apk/copy-web.mjs, nothing else of the repository.
const PART = /^(index\.html|manifest\.webmanifest|guide-(it|en)\.html|sw\.js|(css|js|icons|guide)\/[\w./-]+)$/;
const hash = (s) => createHash('sha256').update(s).digest('hex');

// ---------- people ----------
export function people(dir) {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'users.json');
  const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
  const write = (u) => { writeFileSync(`${file}.new`, JSON.stringify(u, null, 1), { mode: 0o600 }); renameSync(`${file}.new`, file); };
  const setKey = (name, fresh) => {
    if (!/^[a-z0-9_-]{1,40}$/.test(name || '')) throw new Error('A name is lowercase letters, numbers, - and _.');
    const u = read();
    if (Boolean(u[name]) === fresh) throw new Error(fresh ? `"${name}" exists already.` : `There is no "${name}".`);
    const key = randomBytes(24).toString('base64url');
    u[name] = { key: hash(key) }; // only its hash is kept
    write(u);
    return key;
  };
  return {
    list: () => Object.keys(read()),
    add: (name) => setKey(name, true),
    renew: (name) => setKey(name, false),
    byKey: (key) => { const h = hash(key); return Object.entries(read()).find(([, v]) => v.key === h)?.[0] || null; },
  };
}

// ---------- the server ----------
export function makeServer({ dir, root = ROOT }) {
  const users = people(dir);
  const dbs = new Map(); const live = new Map(); // name → its database, its open devices
  const dbOf = (name) => { if (!dbs.has(name)) dbs.set(name, openDb(join(dir, `${name}.db`))); return dbs.get(name); };
  const files = new Map();
  const blobsOf = (name) => { if (!files.has(name)) files.set(name, openBlobs(join(dir, `${name}-files`))); return files.get(name); };
  const tell = (name) => { for (const say of live.get(name) || []) say(); };
  // An open line: the position of each of `names` (one number, or a list when several were asked for), at once and each time one moves.
  function openLine(res, names, many) {
    const revs = () => (many ? JSON.stringify(names.map((n) => (n ? dbOf(n).rev() : null))) : dbOf(names[0]).rev());
    const say = () => res.write(`data: ${revs()}\n\n`);
    res.writeHead(200, { ...CORS, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    const mine = new Set(names.filter(Boolean));
    for (const n of mine) { if (!live.has(n)) live.set(n, new Set()); live.get(n).add(say); }
    say();
    const beat = setInterval(() => res.write(': \n\n'), 25_000);
    res.on('close', () => { clearInterval(beat); for (const n of mine) live.get(n).delete(say); });
  }

  const CORS = { // the key travels in a header, never in a cookie, so any page may ask (the APK's and GitHub Pages' among them)
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400', 'Access-Control-Allow-Private-Network': 'true',
  };
  function send(req, res, status, body) {
    let out = Buffer.from(JSON.stringify(body));
    const head = { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (out.length > 2000 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { out = gzipSync(out); head['Content-Encoding'] = 'gzip'; }
    res.writeHead(status, { ...head, 'Content-Length': out.length }).end(out);
  }
  async function bodyOf(req) {
    const parts = []; let n = 0;
    for await (const p of req) { n += p.length; if (n > MAX_BODY) throw new BadRequest('too big'); parts.push(p); }
    try { return JSON.parse(Buffer.concat(parts).toString('utf8')) || {}; } catch { throw new BadRequest('json'); }
  }

  async function api(req, res, url) {
    if (req.method === 'OPTIONS') { res.writeHead(204, CORS).end(); return; }
    const path = url.pathname.slice('/api/'.length); const route = `${req.method} ${path}`;
    if (route === 'GET hello') { send(req, res, 200, { everyday: 1 }); return; }
    const refuse = async () => { await new Promise((ok) => { setTimeout(ok, 300); }); send(req, res, 401, { error: 'auth' }); };
    if (route === 'POST live') { // (v141) one line for several apps' data: browsers keep few connections open
      const { keys } = await bodyOf(req);
      if (!Array.isArray(keys) || !keys.length || keys.length > 10) throw new BadRequest('keys');
      const names = keys.map((k) => users.byKey(String(k)));
      if (names.some(Boolean)) openLine(res, names, true); else await refuse();
      return;
    }
    const name = users.byKey(/^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || '');
    if (!name) { await refuse(); return; }
    const db = dbOf(name);
    if (route === 'GET me') { send(req, res, 200, { name, rev: db.rev(), blobs: true }); return; }
    if (route === 'POST sync') {
      const b = await bodyOf(req); const was = db.rev();
      const out = db.sync(b);
      send(req, res, 200, out);
      if (db.rev() !== was) tell(name);
      return;
    }
    if (route === 'GET live') { openLine(res, [name], false); return; }
    if (route === 'GET ids') { send(req, res, 200, db.ids()); return; }
    if (route === 'GET file') { const f = db.readFile(url.searchParams.get('path') || ''); send(req, res, f ? 200 : 404, f || { error: 'notfound' }); return; }
    if (route === 'PUT file') { const b = await bodyOf(req); const ok = db.writeFile(b.path, b.text, b.sha ?? null); send(req, res, ok ? 200 : 409, { ok }); return; }
    if (route === 'GET files') { send(req, res, 200, db.listFiles(url.searchParams.get('prefix') || '')); return; }
    // Photos and books: the bytes as they are.
    if (path === 'blobs' && req.method === 'GET') { send(req, res, 200, blobsOf(name).list(url.searchParams.get('prefix') || '')); return; }
    if (path === 'blob') {
      const at = url.searchParams.get('path') || ''; const blobs = blobsOf(name);
      if (req.method === 'PUT') { send(req, res, 200, { ok: true, size: await blobs.put(at, req) }); return; }
      if (req.method === 'DELETE') { send(req, res, 200, { ok: true, deleted: blobs.remove(at) }); return; }
      const f = req.method === 'GET' ? blobs.get(at) : null;
      if (f) {
        res.writeHead(200, { ...CORS, 'Content-Type': f.type, 'Content-Length': f.size, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff' });
        createReadStream(f.file).on('error', () => res.destroy()).pipe(res);
        return;
      }
    }
    send(req, res, 404, { error: 'notfound' });
  }

  function page(req, res, url) {
    const path = normalize(decodeURIComponent(url.pathname)).replace(/^\/+/, '') || 'index.html';
    const file = join(root, path);
    if (!['GET', 'HEAD'].includes(req.method) || !PART.test(path) || path.includes('..') || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found'); return; }
    const st = statSync(file); const tag = `"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
    const head = { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag, 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return; }
    const zip = /\.(html|js|css|svg|webmanifest)$/.test(path) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, { ...head, ...(zip ? { 'Content-Encoding': 'gzip' } : {}) });
    if (req.method === 'HEAD') { res.end(); return; }
    const src = createReadStream(file).on('error', () => res.destroy());
    (zip ? src.pipe(createGzip()) : src).pipe(res);
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) await api(req, res, url); else page(req, res, url);
    } catch (e) {
      const bad = e instanceof BadRequest || e instanceof URIError || e?.code === 'ERR_INVALID_URL';
      if (!bad && e?.code !== 'ECONNRESET') console.error(e); // (an upload cut off halfway: sent again)
      if (res.headersSent) res.destroy(); else send(req, res, bad ? 400 : 500, { error: bad ? e.message : 'server' });
    }
  });

  // One copy a day of each person's data, the last 30 kept.
  function backups(day = new Date().toISOString().slice(0, 10)) {
    const to = join(dir, 'backups'); mkdirSync(to, { recursive: true });
    for (const name of users.list()) {
      blobsOf(name).tidy();
      const file = join(to, `${name}.${day}.db`);
      if (!existsSync(file)) { rmSync(`${file}.new`, { force: true }); dbOf(name).backup(`${file}.new`); renameSync(`${file}.new`, file); }
      const mine = readdirSync(to).filter((f) => f.startsWith(`${name}.`) && f.endsWith('.db')).sort();
      for (const f of mine.slice(0, -KEEP_BACKUPS)) rmSync(join(to, f));
    }
  }
  return {
    server, users, dbOf, blobsOf, backups,
    close() { server.closeAllConnections(); server.close(); for (const d of dbs.values()) d.close(); dbs.clear(); },
  };
}

// ---------- from the command line ----------
function main([cmd, ...args]) {
  const dir = process.env.EVERYDAY_DATA || join(ROOT, 'server', 'data');
  const { server, users, dbOf, backups, close } = makeServer({ dir });
  if (cmd === 'user') {
    const [what, name] = args;
    if (what === 'list') console.log(users.list().join('\n'));
    else if (what === 'add' || what === 'key') console.log(`Access key for ${name}: ${what === 'add' ? users.add(name) : users.renew(name)}`);
    else throw new Error('user add|key|list');
    return;
  }
  if (cmd === 'conflicts' || cmd === 'history') {
    const name = args[0] || users.list()[0];
    if (!users.list().includes(name)) throw new Error(`There is no "${name}".`);
    const rows = cmd === 'history' ? dbOf(name).history(args[1], args[2]) : dbOf(name).conflicts();
    for (const r of rows) console.log(JSON.stringify({ ...r, at: new Date(r.at).toISOString() }, null, 1));
    if (!rows.length) console.log('None.');
    return;
  }
  if (cmd) throw new Error(`Unknown command: ${cmd}`);
  const port = Number(process.env.PORT) || 8787;
  if (!users.list().length) console.log(`\n  Your access key (shown only now, type it in the app): ${users.add(process.env.EVERYDAY_USER || 'me')}\n`);
  const copy = () => { try { backups(); } catch (e) { console.error('Backup failed:', e.message); } };
  copy(); setInterval(copy, 3600_000);
  server.listen(port, process.env.HOST || '0.0.0.0', () => console.log(`Everyday is on port ${port}, data in ${dir}`));
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { close(); process.exit(0); });
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(1); }
}
