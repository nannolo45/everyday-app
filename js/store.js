// Local storage (IndexedDB) and conflict-free merging of collections.
// Same approach as Ricette: every record is {id, updatedAt, deleted?} and, when two
// versions meet, the newest updatedAt wins per id.
//
// Some collections grow forever (planned blocks, later time entries and workout logs).
// Those are "sharded": stored on GitHub as one file per month, e.g. data/blocks/2026-10.json,
// so each sync only moves a few small files.
//
// (v140) With a server of your own (js/server.js) the same records are kept, but every edit is also queued, one by one,
// until the server has it: see «your own server» below.
import { mergeEdit, same } from './merge.js';

// `shopping` is Everyday's own shopping list, used only while Ricette isn't connected.
// `shops` likewise (Ricette's data/shops.json once connected); `places` (v85) = the saved places that aren't shops; `config` = settings every device and the
// Google Calendar sync share (e.g. reminders), one record per setting: {id, value}.
export const COLLECTIONS = ['tasks', 'blocks', 'templates', 'categories', 'events', 'gcal', 'shopping', 'shops', 'places', 'config'];
export const SHARDED = { blocks: 'date', events: 'date' }; // collection -> field holding a YYYY-MM-DD date
// Local copies of Ricette's data (its private repo), kept in sync the same way.
// Recipes are only read; the pantry and the shopping list are shared both ways.
export const RICETTE = {
  r_recipes: 'data/recipes.json', r_folders: 'data/folders.json', r_tagdefs: 'data/tags.json', r_prefs: 'data/prefs.json',
  r_pantry: 'data/pantry.json', r_shopping: 'data/shopping.json', r_shops: 'data/shops.json',
  // the user's own foods and extra names for built-in ones (Ricette v40): Ricette writes it, Everyday reads it
  r_foods: 'data/foods.json',
};
// Local copies of Palestra's data (v54): its workouts and sessions are only read; its prefs are shared
// both ways, record by record (Everyday writes `planned`, Palestra the rest: contract, activePlan…).
// Sessions come one file per month (data/sessions/YYYY-MM.json): Everyday reads this month and the last.
export const PALESTRA = { p_routines: 'data/routines.json', p_prefs: 'data/prefs.json' };
export const PAL_SESSIONS = 'p_sessions';
export const PAL_CONTRACT = 1;
// Written only by others: Ricette's recipes and foods, and the Google Calendar sync (events + its status).
// (Ricette's prefs are shared both ways: list view and department order, one record per setting.)
export const READ_ONLY = new Set(['r_recipes', 'r_folders', 'r_tagdefs', 'r_foods', 'events', 'gcal', 'p_routines']);
// Data contract with Ricette (its prefs record {id: 'contract', value}). Everyday follows version 1;
// when Ricette's data says a higher one, Everyday keeps reading the shared files but stops writing them
// (and asks to update the app), so an older Everyday never damages data it doesn't understand.
export const CONTRACT = 1;
export const CONTRACT_FILES = new Set(['r_prefs', 'r_pantry', 'r_shopping', 'r_shops']);
export function contractVersion(prefs = state.r_prefs) {
  const m = (prefs || []).find((x) => x && x.id === 'contract' && !x.deleted);
  return Number(m?.value) || 0;
}
export const contractTooNew = (prefs) => contractVersion(prefs) > CONTRACT;
const ALL = [...COLLECTIONS, ...Object.keys(RICETTE), ...Object.keys(PALESTRA), PAL_SESSIONS];
const TOMBSTONE_TTL = 90 * 24 * 3600 * 1000;

const DB_NAME = 'everyday';
const STORE = 'kv';
let dbPromise = null;

function openDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
  });
}

async function db() { return (dbPromise ||= openDb()); }

export async function kvGet(key) {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve, reject) => {
    const r = d.transaction(STORE).objectStore(STORE).get(key);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function kvSet(key, value) {
  const d = await db();
  if (!d) return;
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Several things at once, all or nothing. `fn` gets the object store.
async function kvAll(fn) {
  const d = await db();
  if (!d) return;
  await new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, 'readwrite');
    fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
// Every value whose key starts with `prefix`, in key order.
async function kvWith(prefix) {
  const d = await db();
  if (!d) return [];
  return new Promise((resolve, reject) => {
    const r = d.transaction(STORE).objectStore(STORE).getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

const DEFAULT_SETTINGS = { dayStart: 6, dayEnd: 23, snap: 15, buffer: 5, maxLoad: 8 };
export const state = {
  tasks: [], blocks: [], templates: [], categories: [], events: [], gcal: [], shopping: [], shops: [], config: [], r_recipes: [], r_folders: [], r_tagdefs: [], r_prefs: [], r_pantry: [], r_shopping: [], r_shops: [], r_foods: [],
  settings: {
    lang: '', owner: '', repo: '', branch: 'main', token: '',
    dayStart: 6, dayEnd: 23, snap: 15, buffer: 5, maxLoad: 8, splitOver: 4, ricetteRepo: '', palestraRepo: '', ricetteToken: '', palestraToken: '',
  },
  // dirtyShards: {"blocks/2026-10": stamp} = months edited here and not yet uploaded
  // syncedShards: {"blocks/2026-10": time} = months this device has downloaded at least once
  meta: { dirty: false, lastSync: null, lastError: null, dirtyShards: {}, syncedShards: {} },
};

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(kind) { for (const fn of listeners) fn(kind); }

export async function load() {
  for (const c of ALL) state[c] = (await kvGet(c)) || [];
  Object.assign(state.settings, (await kvGet('settings')) || {});
  Object.assign(state.meta, (await kvGet('meta')) || {});
  state.meta.dirtyShards ||= {};
  state.meta.syncedShards ||= {};
  if (serverOn()) await loadServerSide();
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function live(collection) { return state[collection].filter((x) => !x.deleted); }
export function get(collection, id) { return state[collection].find((x) => x.id === id && !x.deleted); }
export function has(collection, id) { return state[collection].some((x) => x.id === id); } // tombstones count

export function shardOf(collection, rec) {
  const field = SHARDED[collection];
  if (!field) return null;
  const v = rec?.[field];
  return typeof v === 'string' && /^\d{4}-\d{2}/.test(v) ? v.slice(0, 7) : 'undated';
}

let lastStamp = 0;
function stamp() { lastStamp = Math.max(Date.now(), lastStamp + 1); return lastStamp; }

// `at` lets callers write a record with a deliberately old timestamp (see plan.js
// autoApply): any real edit or deletion made on another device then always wins.
export function upsert(collection, item, { silent = false, at = null } = {}) {
  const rec = { ...item, updatedAt: at ?? stamp() };
  const list = state[collection];
  const i = list.findIndex((x) => x.id === rec.id);
  const prev = i >= 0 ? list[i] : null;
  if (i >= 0) list[i] = rec; else list.push(rec);
  touch(collection, prev);
  touch(collection, rec);
  persist(collection, silent, rec);
  return rec;
}

// `was` (v137): what the tombstone keeps of a deleted task, so it can come back (trash.js).
export function remove(collection, id, was = null) {
  const list = state[collection];
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) return;
  const field = SHARDED[collection];
  // A tombstone keeps its date so it lands in (and deletes from) the right monthly file.
  const tomb = { id, deleted: true, updatedAt: stamp() };
  if (field && list[i][field]) tomb[field] = list[i][field];
  if (was) tomb.was = was;
  list[i] = tomb;
  touch(collection, tomb);
  persist(collection, false, tomb);
}

function touch(collection, rec) {
  if (!rec || !SHARDED[collection]) return;
  state.meta.dirtyShards[`${collection}/${shardOf(collection, rec)}`] = stamp();
}

function persist(collection, silent, rec) {
  state.meta.dirty = true;
  if (serverOn() && COLLECTIONS.includes(collection)) {
    const edit = queueEdit(collection, rec);
    kvAll((s) => { putWhole(s, collection); s.put(edit, edit.key); s.put(state.meta, 'meta'); }).catch((e) => console.error('Not saved on this device', e));
  } else {
    kvSet(collection, state[collection]);
    kvSet('meta', state.meta);
  }
  if (!silent) emit(collection);
}

export async function replaceCollection(collection, items) {
  // After a sync most files come back unchanged: then there's nothing to save or redraw.
  if (JSON.stringify(items) === JSON.stringify(state[collection])) return;
  state[collection] = items;
  await kvSet(collection, items);
  emit(collection);
}

// Settings that describe how you plan (not this device) travel with your data: each is one record in
// `config` ({id: 'set:<key>', value}), so the newest change on any device wins, per setting. The token,
// the repositories, the language, view toggles and what is folded stay on the device.
export const SHARED_SETTINGS = ['dayStart', 'dayEnd', 'buffer', 'taskBuffer', 'maxLoad', 'splitOver', 'weekCardDay', 'weekCardHour', 'weekCardLater', 'defaultView', 'freeWeekends', 'smartLearn', 'autoHours',
  'travel', 'snap', 'longUnits', 'advancedFeatures', 'glance', 'taskGroups'];
export async function saveSettings(patch) {
  Object.assign(state.settings, patch);
  let shared = false;
  for (const k of Object.keys(patch)) {
    if (!SHARED_SETTINGS.includes(k) || same(get('config', `set:${k}`)?.value, patch[k])) continue;
    upsert('config', { id: `set:${k}`, value: patch[k] }, { silent: true });
    shared = true;
  }
  await kvSet('settings', state.settings);
  emit('settings');
  if (shared) emit('config');
}
// Take what other devices saved (after a sync, and at start).
export async function applySharedSettings() {
  let changed = false;
  for (const k of SHARED_SETTINGS) {
    const r = get('config', `set:${k}`);
    if (r && !same(state.settings[k], r.value)) { state.settings[k] = r.value; changed = true; }
  }
  if (changed) { await kvSet('settings', state.settings); emit('settings'); }
  return changed;
}
// Emptying the device (or starting fresh in another repository): shared settings go back to the
// defaults, so one person's home address or hours never travel into another person's repository.
export async function resetSharedSettings() {
  for (const k of SHARED_SETTINGS) { if (k in DEFAULT_SETTINGS) state.settings[k] = DEFAULT_SETTINGS[k]; else delete state.settings[k]; }
  await kvSet('settings', state.settings);
}
// Once: settings made before they were shared go up, dated as old, so any real change elsewhere wins.
export function seedSharedSettings() {
  for (const k of SHARED_SETTINGS) {
    if (state.settings[k] === undefined || has('config', `set:${k}`)) continue;
    upsert('config', { id: `set:${k}`, value: state.settings[k] }, { silent: true, at: 1 });
  }
}

export async function saveMeta(patch) {
  Object.assign(state.meta, patch);
  await kvSet('meta', state.meta);
  emit('meta');
}

export function mergeLists(a = [], b = []) {
  const map = new Map();
  for (const x of [...a, ...b]) {
    if (!x || !x.id) continue;
    const y = map.get(x.id);
    if (!y || (x.updatedAt || 0) > (y.updatedAt || 0)) map.set(x.id, x);
  }
  return [...map.values()];
}

export function purgeTombstones(list, now = Date.now()) {
  return list.filter((x) => !x.deleted || now - (x.updatedAt || 0) < TOMBSTONE_TTL);
}

export function serialize(list) {
  const sorted = [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return JSON.stringify(sorted, null, 1) + '\n';
}

// ---------- (v140) your own server ----------
// Every edit becomes an entry of its own, {before, after}, written to this device's storage together with the change
// itself and taken off only when the server says it has it. So an edit made offline, or sent just as the line drops,
// is sent again (the server counts it once), and the server can join it with what another device did (merge.js).
//
// Each tab has its own copy of the data in memory and writes whole collections, so a collection is always saved with
// the position in the server's changes it goes up to (`cur:<collection>`): a tab left behind can at worst make the
// app fetch something twice. Edits waiting are separate entries, so no tab can ever overwrite another's.
export const serverOn = () => Boolean(state.settings.serverUrl && state.settings.serverKey);
const tab = uid();
const srv = { pending: [], seen: new Map(), cursor: 0, tag: '', lastKey: 0 };
const copy = (x) => JSON.parse(JSON.stringify(x));
const nameOf = (c, id) => `${c}/${id}`;

// What each record looked like when last saved: an edit's `before`, whatever the code did to the object meanwhile.
function remember() {
  srv.seen.clear();
  for (const c of COLLECTIONS) for (const x of state[c]) srv.seen.set(nameOf(c, x.id), JSON.stringify(x));
}
function newKey() { srv.lastKey = Math.max(Date.now(), srv.lastKey + 1); return `op:${String(srv.lastKey).padStart(15, '0')}-${tab}`; }
function queueEdit(c, rec, more = null) {
  const k = nameOf(c, rec.id); const was = srv.seen.get(k); const now = JSON.stringify(rec);
  const edit = { key: newKey(), c, id: rec.id, before: was && !more ? JSON.parse(was) : null, after: JSON.parse(now), ...more };
  srv.seen.set(k, now);
  srv.pending.push(edit);
  return edit;
}
function putWhole(s, c) { s.put(state[c], c); s.put({ cursor: srv.cursor, tag: srv.tag, tab }, `cur:${c}`); }
// A collection that didn't change only moves its position forward, unless another tab saved it last.
function putPosition(s, c) {
  const r = s.get(`cur:${c}`);
  r.onsuccess = () => { if (r.result?.tab === tab) s.put({ cursor: srv.cursor, tag: srv.tag, tab }, `cur:${c}`); else putWhole(s, c); };
}

async function loadServerSide() {
  const d = await db();
  let from = null;
  if (d) {
    const got = {};
    await new Promise((resolve, reject) => {
      const tx = d.transaction(STORE); const s = tx.objectStore(STORE);
      for (const c of COLLECTIONS) for (const k of [c, `cur:${c}`]) { const r = s.get(k); r.onsuccess = () => { got[k] = r.result; }; }
      tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error);
    });
    for (const c of COLLECTIONS) {
      state[c] = got[c] || [];
      const cur = got[`cur:${c}`] || { cursor: 0, tag: '' };
      if (!from || cur.cursor < from.cursor) from = cur;
    }
    srv.pending = await kvWith('op:');
  }
  srv.cursor = from?.cursor || 0; srv.tag = from?.tag || '';
  srv.lastKey = Math.max(0, ...srv.pending.map((p) => Number(p.key.slice(3, 18)) || 0));
  // An edit waiting here may be missing from a collection another tab saved after it.
  for (const p of srv.pending) setRecord(p.c, mergeEdit(p.before, p.after, state[p.c].find((x) => x.id === p.id) || null).rec);
  remember();
}
function setRecord(c, rec) {
  const i = state[c].findIndex((x) => x.id === rec.id);
  if (i >= 0) state[c][i] = copy(rec); else state[c].push(copy(rec));
}

export const pendingCount = () => srv.pending.length;
export const serverPosition = () => ({ cursor: srv.cursor, tag: srv.tag });
// The edits to send next, oldest first; those another tab left behind included.
export async function nextEdits(max = 500, maxChars = 4_000_000) {
  const mine = new Set(srv.pending.map((p) => p.key));
  const others = (await kvWith('op:')).filter((p) => !mine.has(p.key));
  const all = [...srv.pending, ...others].sort((a, b) => (a.key < b.key ? -1 : 1));
  const out = []; let n = 0;
  for (const p of all) { n += JSON.stringify(p).length; if (out.length && (out.length >= max || n > maxChars)) break; out.push(p); }
  return out;
}

// The server's answer: its records, with the edits still waiting here put back on top.
export async function takeFromServer({ records, cursor, tag }, sent) {
  const done = new Set(sent.map((p) => p.key));
  srv.pending = srv.pending.filter((p) => !done.has(p.key));
  const waiting = new Map();
  for (const p of srv.pending) { const k = nameOf(p.c, p.id); if (!waiting.has(k)) waiting.set(k, []); waiting.get(k).push(p); }
  const index = new Map(); const touched = new Set();
  for (const { c, rec: got } of records) {
    if (!COLLECTIONS.includes(c) || !got?.id) continue;
    const k = nameOf(c, got.id);
    let rec = got;
    for (const p of waiting.get(k) || []) rec = mergeEdit(p.before, p.after, rec).rec;
    const was = srv.seen.get(k);
    if (was && same(JSON.parse(was), rec)) continue;
    const text = JSON.stringify(rec);
    if (!index.has(c)) index.set(c, new Map(state[c].map((x) => [x.id, x])));
    index.get(c).set(rec.id, JSON.parse(text));
    srv.seen.set(k, text);
    touched.add(c);
  }
  // Same order every time (by id), on every device. A new list: nothing on screen holds a half-changed one.
  for (const c of touched) state[c] = [...index.get(c).values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  srv.cursor = cursor; srv.tag = tag;
  await kvAll((s) => {
    for (const c of COLLECTIONS) if (touched.has(c)) putWhole(s, c); else putPosition(s, c);
    for (const k of done) s.delete(k);
  });
  for (const c of touched) emit(c);
}

// Everything here goes up (again): the first time, or when the server isn't where this device left it (restored from
// a backup). `moved`: these records come from the GitHub repository the server was filled from.
export async function sendEverything({ url = null, key = null, moved = false } = {}) {
  if (url) { srv.pending = []; Object.assign(state.settings, { serverUrl: url, serverKey: key }); }
  srv.cursor = 0; srv.tag = '';
  const waiting = new Set(srv.pending.map((p) => nameOf(p.c, p.id)));
  const fresh = [];
  for (const c of COLLECTIONS) for (const x of state[c]) if (!waiting.has(nameOf(c, x.id))) fresh.push(queueEdit(c, x, { before: null, ...(moved ? { moved: true } : {}) }));
  state.meta.dirty = true;
  await kvAll((s) => {
    if (url) { s.delete(IDBKeyRange.bound('op:', 'op:\uffff')); s.put(state.settings, 'settings'); }
    for (const c of COLLECTIONS) putWhole(s, c);
    for (const p of fresh) s.put(p, p.key);
    s.put(state.meta, 'meta');
  });
  if (url) emit('settings');
}
// Forget what came from the server and what was waiting for it (emptying the device, or leaving the server).
export async function forgetServerSide() {
  srv.pending = []; srv.cursor = 0; srv.tag = '';
  remember();
  await kvAll((s) => { s.delete(IDBKeyRange.bound('op:', 'op:\uffff')); s.delete(IDBKeyRange.bound('cur:', 'cur:\uffff')); });
}

// A whole collection written by this device (the Google Calendar sync's): with a server, only what changed goes up.
export async function putCollection(collection, items) {
  if (!serverOn()) { await replaceCollection(collection, items); return; }
  const next = new Map(items.map((x) => [x.id, x])); const now = new Map(state[collection].map((x) => [x.id, x]));
  const field = SHARDED[collection]; const changes = [];
  for (const [id, x] of next) if (!now.has(id) || !same(now.get(id), x)) changes.push(x);
  for (const [id, x] of now) if (!next.has(id) && !x.deleted) changes.push({ id, deleted: true, updatedAt: stamp(), ...(field && x[field] ? { [field]: x[field] } : {}) });
  if (!changes.length) return;
  for (const x of changes) now.set(x.id, x);
  state[collection] = [...now.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
  const edits = changes.map((x) => queueEdit(collection, x));
  state.meta.dirty = true;
  await kvAll((s) => { putWhole(s, collection); for (const p of edits) s.put(p, p.key); s.put(state.meta, 'meta'); });
  emit(collection);
}
