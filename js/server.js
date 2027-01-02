// server.js (v140): your own server (server/ in this repository) in place of the GitHub repository.
// The edits waiting on this device go up, what the other devices changed comes down, in one request; an open line
// (`live`) says when something changed elsewhere, so it shows here within a second or so.
// (v141) Ricette's and Palestra's data can be there too: `id` is which link (store.js): home, ric or pal.
import { linksOn, linkTo, nameThere, nextEdits, pendingCount, sendEverything, serverPosition, state, takeFromServer } from './store.js';

export class SyncError extends Error {
  constructor(code, status) { super(code); this.code = code; this.status = status; }
}

// «casa.example.org» → «https://casa.example.org»; null when it can't be an address.
export function cleanUrl(text) {
  const s = String(text || '').trim();
  if (!s) return null;
  try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); return `${u.origin}${u.pathname.replace(/\/+$/, '')}`; } catch { return null; }
}
export const serverName = (id = 'home') => { try { const u = new URL(linkTo(id).url); return u.host + (u.pathname === '/' ? '' : u.pathname); } catch { return ''; } };

async function call(method, path, body, to = null) {
  const { url, key } = to || linkTo('home');
  const res = await fetch(`${url}/api/${path}`, {
    method, cache: 'no-store', signal: AbortSignal.timeout?.(45_000),
    headers: { Authorization: `Bearer ${key}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401) throw new SyncError('srvKey', 401);
  let json = null;
  try { json = await res.json(); } catch { /* not ours: a proxy's page, a Wi-Fi login */ }
  if (json === null || (!res.ok && res.status !== 404 && res.status !== 409)) throw new SyncError('srv', res.status);
  return { status: res.status, json };
}

// Is this an Everyday server, and does it know the key?
export async function tryServer(to) {
  if (location.protocol === 'https:' && to.url.startsWith('http:') && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(to.url)) return { error: 'srvHttps' };
  try {
    const { json } = await call('GET', 'me', null, to);
    return typeof json.rev === 'number' ? { ok: true, rev: json.rev, blobs: Boolean(json.blobs) } : { error: 'srvNot' };
  } catch (e) { return { error: e.code === 'srvKey' ? 'srvKey' : e.code ? 'srvNot' : 'srvReach' }; }
}

const device = () => `${window.Capacitor?.isNativePlatform?.() ? 'app' : 'browser'} ${/Android|iPhone|iPad|Windows|Mac|Linux/.exec(navigator.userAgent)?.[0] || ''}`.trim();

// `check` throws when this sync is no longer wanted (the device is being emptied, or moved elsewhere).
export async function syncWithServer(check, id = 'home') {
  let resets = 0;
  // Another app's data: first read, then write, in case it has just become too new for this Everyday.
  let look = id !== 'home' && pendingCount(id) > 0;
  for (;;) {
    const edits = look ? [] : await nextEdits(id);
    const ops = edits.map((p) => ({ op: p.op || p.key, c: nameThere(id, p.c), id: p.id, before: p.before, after: p.after, ...(p.moved ? { moved: true } : {}) }));
    const { json } = await call('POST', 'sync', { device: device(), ...serverPosition(id), ops }, linkTo(id));
    check();
    if (json.reset && resets++ < 2) { await sendEverything({ id }); continue; }
    if (!Array.isArray(json.records) || typeof json.cursor !== 'number') throw new SyncError('srv');
    await takeFromServer(json, edits, id);
    check();
    if (!json.more) look = false;
    if (!json.more && !pendingCount(id)) return;
  }
}
// Everything one key's data holds, before this device starts using it.
export async function readAll(to) {
  const records = new Map(); let cursor = 0; let tag = '';
  for (;;) {
    const { json } = await call('POST', 'sync', { device: device(), cursor, tag, ops: [] }, to);
    if (json.reset) { records.clear(); cursor = 0; tag = ''; continue; }
    if (!Array.isArray(json.records)) throw new SyncError('srv');
    for (const r of json.records) records.set(`${r.c}/${r.rec.id}`, r);
    ({ cursor, tag } = json);
    if (!json.more) return { records: [...records.values()], cursor, tag };
  }
}
// The collections it has: what tells Everyday's data, Ricette's and Palestra's apart.
export async function collectionsAt(to) { return Object.keys((await call('GET', 'ids', null, to)).json); }
// Is what this key opens there the very data this device has been using on that link?
export async function sameData(to, id) {
  const pos = serverPosition(id); if (!pos.cursor) return false;
  const { json } = await call('POST', 'sync', { device: device(), ...pos, ops: [] }, to);
  return !json.reset;
}
// A photo, as a blob (null when it isn't there).
export async function serverBlob(path, id) {
  const { url, key } = linkTo(id);
  const res = await fetch(`${url}/api/blob?path=${encodeURIComponent(path)}`, { signal: AbortSignal.timeout?.(45_000), headers: { Authorization: `Bearer ${key}` } });
  return res.ok && !/json|html/.test(res.headers.get('Content-Type') || '') ? res.blob() : null;
}

// ---------- files: the archive, and what the Google Calendar sync remembers ----------
export async function serverFile(path, to = null) {
  const { status, json } = await call('GET', `file?path=${encodeURIComponent(path)}`, null, to);
  return status === 404 ? { sha: null, text: null } : { sha: json.sha, text: json.text };
}
export async function putServerFile(path, text, sha, to = null) { return (await call('PUT', 'file', { path, text, sha }, to)).status !== 409; }
export async function serverFiles(prefix) { return (await call('GET', `files?prefix=${encodeURIComponent(prefix)}`)).json; }
// After a move: what is here and didn't arrive (nothing, unless something went wrong).
export async function missingOnServer(collections) {
  const { json } = await call('GET', 'ids');
  return collections.reduce((n, c) => { const there = new Set(json[c] || []); return n + state[c].filter((x) => !there.has(x.id)).length; }, 0);
}

// ---------- the open line ----------
// One for each server, whatever apps' data this device has there: browsers keep only a few connections open.
const lines = new Map(); // address → its line: {url, to (which keys), ids, stop, wait, retry}
let onNews = () => {}; let soon = null; let newest = {};
export function startLive(fn) {
  onNews = fn;
  document.addEventListener('visibilitychange', refreshLive);
  window.addEventListener('online', refreshLive);
  refreshLive();
}
// Opens, closes or reopens them, as needed: only while the app is on screen.
export function refreshLive() {
  const want = new Map();
  if (document.visibilityState === 'visible' && navigator.onLine !== false) for (const id of linksOn()) { const { url } = linkTo(id); want.set(url, [...(want.get(url) || []), id]); }
  const keysOf = (ids) => ids.map((id) => `${id} ${linkTo(id).key}`).join('|');
  for (const [url, l] of lines) if (!want.has(url) || l.to !== keysOf(want.get(url))) { clearTimeout(l.retry); l.stop.abort(); lines.delete(url); }
  for (const [url, ids] of want) {
    const l = lines.get(url);
    if (l && !l.retry) continue;
    clearTimeout(l?.retry);
    listen({ url, ids, to: keysOf(ids), wait: 1000 });
  }
}
function news(ids, revs) {
  ids.forEach((id, i) => { newest[id] = revs[i]; });
  clearTimeout(soon);
  // A moment later: what this device has just sent is announced too, and then there is nothing to fetch.
  soon = setTimeout(() => {
    const some = linksOn().some((id) => typeof newest[id] === 'number' && newest[id] !== serverPosition(id).cursor);
    newest = {};
    if (some) onNews();
  }, 250);
}
async function listen(me) {
  me.stop = new AbortController(); me.retry = null; lines.set(me.url, me);
  let quiet = null;
  const alive = () => { clearTimeout(quiet); quiet = setTimeout(() => me.stop.abort(), 60_000); }; // it beats every 25 s
  const keys = me.ids.map((id) => linkTo(id).key); const one = keys.length === 1;
  try {
    alive();
    const res = await fetch(`${me.url}/api/live`, { cache: 'no-store', signal: me.stop.signal, ...(one ? { headers: { Authorization: `Bearer ${keys[0]}` } } : { method: 'POST', body: JSON.stringify({ keys }) }) });
    if (!res.ok || !res.body) throw new Error('live');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      alive(); me.wait = 1000;
      text += value;
      const rows = text.split('\n'); text = rows.pop();
      const last = rows.filter((l) => l.startsWith('data: ')).at(-1);
      if (last) { const v = JSON.parse(last.slice(6)); news(me.ids, one ? [v] : v); }
    }
  } catch { /* opened again below; the sync every minute goes on regardless */ }
  clearTimeout(quiet);
  if (lines.get(me.url) !== me) return;
  me.wait = Math.min(me.wait * 2, 60_000);
  me.retry = setTimeout(() => { if (lines.get(me.url) === me) listen(me); }, me.wait);
}
