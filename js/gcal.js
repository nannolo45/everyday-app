// gcal.js (v132): two-way sync with Google Calendar, run by the app itself (it used to be a GitHub Action
// in the data repository, which used up the free Actions minutes). Same behaviour and same files as before:
//
// From Google:  every calendar ticked (visible) in Google Calendar is copied into data/events/YYYY-MM.json,
//               shown here as fixed busy time.
// To Google:    every planned block goes onto a calendar named "Everyday" (created if missing), so Google's
//               own reminders and widgets work for the plan, even while the app is closed.
// Both ways:    move or rename an Everyday event in Google Calendar and the block follows; delete it there
//               and the block is deleted too.
//
// The Google keys (OAuth client id, secret, refresh token) are kept on this device only, like the GitHub
// token. What the sync remembers between runs (the calendar's id, what it last wrote) is shared by all
// devices in data/gcal-state.json, so a phone and a laptop can both run it.

import { getLang } from './i18n.js';
import { get, live, putCollection, remove, saveMeta, serialize, serverOn, state, upsert, kvGet, kvSet } from './store.js';
import { isConfigured, isSyncing, monthKnown, readRepoText, writeRepoText } from './sync.js';

const API = 'https://www.googleapis.com/calendar/v3';
const CAL_NAME = 'Everyday';
const ICON = { prep: '↳ ', meal: '🍽 ', groceries: '🛒 ' };
const isEventTask = (x) => Boolean(x) && (x.kind ? x.kind === 'event' : Boolean(x.event));

// ---------- small helpers (as in the old gcal-sync.mjs, so ids and hashes stay the same) ----------

const pad = (n) => String(n).padStart(2, '0');
const monthKey = (y, m) => `${y}-${pad(m)}`;

export function monthsAround(now = new Date()) {
  const out = [];
  for (let i = -1; i <= 2; i++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + i, 1));
    out.push(monthKey(d.getUTCFullYear(), d.getUTCMonth() + 1));
  }
  return out;
}

export function localParts(instant, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(new Date(instant)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}

export function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}

const localDateTime = (date, min) => `${date}T${pad(Math.floor(min / 60))}:${pad(min % 60)}:00`;

// Google event ids may only use 0-9 and a-v: the block id in base32hex.
export function eventIdFor(blockId) {
  const alphabet = '0123456789abcdefghijklmnopqrstuv';
  const bytes = new TextEncoder().encode(`ev${blockId}`);
  let bits = 0; let value = 0; let out = '';
  for (const b of bytes) {
    value = ((value << 8) | b) & 0xffff; bits += 8;
    while (bits >= 5) { out += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}

// SHA-1 (hex), small and synchronous: imported events keep the same ids they had from the old script.
export function sha1(text) {
  const msg = new TextEncoder().encode(text);
  const len = msg.length; const words = new Uint32Array((((len + 8) >> 6) + 1) * 16);
  for (let i = 0; i < len; i++) words[i >> 2] |= msg[i] << (24 - (i % 4) * 8);
  words[len >> 2] |= 0x80 << (24 - (len % 4) * 8);
  words[words.length - 1] = len * 8;
  let [a, b, c, d, e] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  const w = new Uint32Array(80);
  const rol = (x, n) => (x << n) | (x >>> (32 - n));
  for (let i = 0; i < words.length; i += 16) {
    for (let t = 0; t < 80; t++) w[t] = t < 16 ? words[i + t] : rol(w[t - 3] ^ w[t - 8] ^ w[t - 14] ^ w[t - 16], 1);
    let [A, B, C, D, E] = [a, b, c, d, e];
    for (let t = 0; t < 80; t++) {
      const f = t < 20 ? (B & C) | (~B & D) : t < 40 ? B ^ C ^ D : t < 60 ? (B & C) | (B & D) | (C & D) : B ^ C ^ D;
      const k = t < 20 ? 0x5a827999 : t < 40 ? 0x6ed9eba1 : t < 60 ? 0x8f1bbcdc : 0xca62c1d6;
      const tmp = (rol(A, 5) + f + E + k + w[t]) >>> 0;
      E = D; D = C; C = rol(B, 30) >>> 0; B = A; A = tmp;
    }
    a = (a + A) >>> 0; b = (b + B) >>> 0; c = (c + C) >>> 0; d = (d + D) >>> 0; e = (e + E) >>> 0;
  }
  return [a, b, c, d, e].map((x) => x.toString(16).padStart(8, '0')).join('');
}
const short = (s) => sha1(s).slice(0, 10);
const blockHash = (b, remind = null, leg = 0) => short(JSON.stringify([b.title, b.date, b.start, b.minutes, b.outcome === 'partial' ? 'p' : Boolean(b.done), b.notes || '', b.kind || '', remind, leg]));

// How many minutes before its start a block is announced; -1 = never. `leg`: the trip it starts with, `cfg`: config/reminders.
export function remindMinutes(b, x, leg, cfg) {
  if (b.done || b.outcome) return -1;
  const own = b.remind ?? x?.remind;
  if (own == null) { const kind = leg > 0 ? 'leave' : isEventTask(x) || x?.appt ? 'appt' : 'rest'; if (cfg[kind] === false) return -1; }
  const m = own ?? cfg.default ?? 10;
  return Number.isFinite(Number(m)) ? Number(m) : 10;
}

// A block that starts with a "Get there" leg is one Google event from the moment you leave.
export function legMinutes(b, task) {
  if (!task || b.stepId || b.kind === 'prep') return 0;
  const steps = (task.steps || []).filter((y) => y.title);
  if (!steps.length) return 0;
  const total = steps.reduce((n, y) => n + (Number(y.minutes) || 10), 0) || 1;
  const k = (b.minutes || 0) / total;
  let going = 0;
  for (const y of steps) { if (y.travel === 'there') going += Number(y.minutes) || 0; else break; }
  return Math.min(b.minutes - 5, Math.round(going * k));
}

// ---------- Google API ----------

export function google({ clientId, clientSecret, refreshToken, fetchImpl = (...a) => fetch(...a) }) {
  let token = null;
  const timeout = () => ({ signal: AbortSignal.timeout?.(30_000) });
  async function auth() {
    const res = await fetchImpl('https://oauth2.googleapis.com/token', {
      method: 'POST', ...timeout(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token' }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(`Google sign-in failed: ${json.error_description || json.error || res.status}`); e.auth = true; throw e; }
    token = json.access_token;
  }
  async function call(method, path, { query, body } = {}) {
    if (!token) await auth();
    const url = new URL(API + path);
    for (const [k, v] of Object.entries(query || {})) if (v != null) url.searchParams.set(k, v);
    const res = await fetchImpl(url, {
      method, ...timeout(),
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(`${method} ${path}: ${json.error?.message || res.status}`); e.status = res.status; throw e; }
    return json;
  }
  async function all(path, query) {
    const items = []; let pageToken;
    do {
      const r = await call('GET', path, { query: { ...query, pageToken } });
      items.push(...(r.items || []));
      pageToken = r.nextPageToken;
    } while (pageToken);
    return items;
  }
  return { call, all };
}

// ---------- shared files: in the data repository when GitHub is connected, else on this device ----------

async function readShared(path) {
  if (isConfigured()) { const f = await readRepoText(path); return { sha: f.sha, text: f.text }; }
  const text = await kvGet(`file:${path}`);
  return { sha: null, text: text ?? null };
}
async function writeShared(path, text, sha) {
  if (isConfigured()) return writeRepoText(path, text, sha);
  await kvSet(`file:${path}`, text);
  return true;
}
const parse = (text, fallback) => { try { return text == null ? fallback : JSON.parse(text); } catch { return fallback; } };

// ---------- the sync ----------

export async function run({ g, now = new Date() }) {
  const months = monthsAround(now);
  const timeMin = `${months[0]}-01T00:00:00Z`;
  const [ly, lm] = months[months.length - 1].split('-').map(Number);
  const timeMax = new Date(Date.UTC(ly, lm, 1)).toISOString();
  // The plan goes to Google only for months this device has the blocks of (downloaded at least once),
  // so a month it has never seen is never taken for an empty one.
  const planMonths = new Set(months.filter((m) => !isConfigured() || monthKnown(m) || state.meta.dirtyShards?.[`blocks/${m}`]));

  const calendars = await g.all('/users/me/calendarList', { minAccessRole: 'reader' });
  const primary = calendars.find((c) => c.primary) || calendars[0];
  const tz = primary?.timeZone || 'UTC';
  const statePath = 'data/gcal-state.json';
  const stFile = await readShared(statePath);
  const gs = parse(stFile.text, { pushed: {} });
  gs.pushed ||= {};
  const before = JSON.stringify(gs);
  const ours = calendars.filter((c) => c.summary === CAL_NAME && c.accessRole === 'owner' && !c.deleted);
  let mine = ours.find((c) => c.id === gs.calendarId) || ours[0];
  if (!mine) mine = await g.call('POST', '/calendars', { body: { summary: CAL_NAME, timeZone: tz, description: 'Planned with Everyday. Changes here sync back to the app.' } });
  gs.calendarId = mine.id;
  const others = ours.filter((c) => c.id !== mine.id);
  const sources = calendars.filter((c) => c.selected && c.id !== mine.id && !others.includes(c) && !c.deleted);
  const myPath = `/calendars/${encodeURIComponent(mine.id)}/events`;

  // ---- 0. Invitations you said No to here («Rispondi No anche su Google»): declined once on Google.
  const asks = get('config', 'gcalRsvp')?.value || [];
  gs.rsvpDone ||= [];
  for (const a of Array.isArray(asks) ? asks : []) {
    const key = `${a.cal}|${a.ev}`;
    if (!a.cal || !a.ev || gs.rsvpDone.includes(key)) continue;
    try {
      const path = `/calendars/${encodeURIComponent(a.cal)}/events/${encodeURIComponent(a.ev)}`;
      const ev = await g.call('GET', path);
      const attendees = (ev.attendees || []).map((x) => (x.self ? { ...x, responseStatus: 'declined' } : x));
      if (attendees.some((x) => x.self)) await g.call('PATCH', path, { query: { sendUpdates: 'all' }, body: { attendees } });
    } catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    gs.rsvpDone.push(key);
  }

  // ---- 1. Google → Everyday: the other calendars become read-only busy time.
  const byMonth = Object.fromEntries(months.map((m) => [m, []]));
  let imported = 0;
  for (const cal of sources) {
    const events = await g.all(`/calendars/${encodeURIComponent(cal.id)}/events`, { timeMin, timeMax, singleEvents: 'true', maxResults: '2500' });
    const calName = cal.summaryOverride || cal.summary;
    const calKey = short(cal.id).slice(0, 6);
    for (const ev of events) {
      if (ev.status === 'cancelled') continue;
      if (ev.extendedProperties?.private?.everyday) continue; // one of our own blocks
      if (ev.attendees?.some((a) => a.self && a.responseStatus === 'declined')) continue;
      const me = (ev.attendees || []).find((a) => a.self);
      const invite = me && !ev.organizer?.self && !me.organizer ? { rsvp: me.responseStatus || 'needsAction', from: ev.organizer?.displayName || ev.organizer?.email || '', gcal: { cal: cal.id, ev: ev.id } } : {};
      const base = {
        title: ev.summary || '(busy)', calendar: calName, color: cal.backgroundColor || '#6b7280',
        location: ev.location || '', link: ev.htmlLink || '', busy: ev.transparency !== 'transparent', updatedAt: Date.parse(ev.updated) || 0,
        ...invite, ...(ev.organizer?.self || (ev.attendees || []).length === 0 ? { own: true } : {}),
      };
      const parts = [];
      if (ev.start?.date) {
        for (let d = ev.start.date; d < ev.end.date; d = addDays(d, 1)) parts.push({ date: d, allDay: true, busy: false });
      } else if (ev.start?.dateTime) {
        const s = localParts(ev.start.dateTime, tz); const e = localParts(ev.end.dateTime, tz);
        for (let d = s.date; d <= e.date; d = addDays(d, 1)) {
          const from = d === s.date ? s.min : 0; const to = d === e.date ? e.min : 1440;
          if (to > from) parts.push({ date: d, start: from, minutes: to - from });
        }
      }
      for (const p of parts) {
        const rec = { ...base, ...p, id: `e${calKey}_${short(ev.id)}_${p.date.replace(/-/g, '')}` };
        const m = p.date.slice(0, 7);
        if (byMonth[m]) { byMonth[m].push(rec); imported++; }
      }
    }
  }
  // Written to the data repository first (the other devices read them from there), then here.
  for (const m of months) {
    const text = serialize(byMonth[m]);
    if (isConfigured() && !serverOn()) { // (v140) the server gets them as records, just below
      const f = await readRepoText(`data/events/${m}.json`);
      if (f.text !== text && !(f.text == null && !byMonth[m].length)) await writeRepoText(`data/events/${m}.json`, text, f.sha);
    }
  }
  const inMonths = (x) => months.includes(String(x.date || '').slice(0, 7));
  await putCollection('events', [...state.events.filter((x) => !inMonths(x)), ...months.flatMap((m) => byMonth[m])].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)));

  // Copies left in another "Everyday" calendar: removed, so they show nowhere twice.
  for (const cal of others) {
    for (const ev of await g.all(`/calendars/${encodeURIComponent(cal.id)}/events`, { timeMin, timeMax, singleEvents: 'true', maxResults: '2500' })) {
      if (ev.status === 'cancelled' || !ev.extendedProperties?.private?.everyday) continue;
      await g.call('DELETE', `/calendars/${encodeURIComponent(cal.id)}/events/${ev.id}`);
    }
  }

  // ---- 2. Everyday ↔ the "Everyday" calendar.
  const blocks = state.blocks.filter((b) => !b.deleted && b.date && planMonths.has(b.date.slice(0, 7)));
  const existing = new Map((await g.all(myPath, { timeMin, timeMax, singleEvents: 'true', showDeleted: 'true', maxResults: '2500' })).map((e) => [e.id, e]));
  const nowMs = now.getTime();
  let pushed = 0; let pulled = 0; let removed = 0;
  const tasks = new Map(live('tasks').map((x) => [x.id, x]));
  const cfg = get('config', 'reminders')?.value || {};
  const legOf = (b) => Math.max(0, legMinutes(b, tasks.get(b.taskId)));
  // (v136) when the Android app sends the reminders itself, Google's events carry none
  const remindOf = (b) => (cfg.via === 'app' ? -1 : remindMinutes(b, tasks.get(b.taskId), legOf(b), cfg));
  const when = (date, from, to) => ({
    start: { dateTime: localDateTime(date, from), timeZone: tz },
    end: to >= 1440 ? { dateTime: localDateTime(addDays(date, 1), to - 1440), timeZone: tz } : { dateTime: localDateTime(date, to), timeZone: tz },
  });
  const reminder = (m) => (m >= 0 ? { useDefault: false, overrides: [{ method: 'popup', minutes: m }] } : { useDefault: false, overrides: [] });
  const hhmm = (m) => `${pad(Math.floor((((m % 1440) + 1440) % 1440) / 60))}:${pad(m % 60)}`;
  const leaveWord = { it: 'parti', de: 'los', en: 'leave' }[getLang()] || 'parti';
  const toEvent = (b) => {
    const leg = legOf(b);
    return {
      id: eventIdFor(b.id),
      summary: `${b.outcome === 'partial' ? '◐ ' : b.done ? '✓ ' : ''}${ICON[b.kind] || (isEventTask(tasks.get(b.taskId)) ? '📅 ' : '')}${b.title}${leg ? ` ${hhmm(b.start + leg)} · ${leaveWord} ${hhmm(b.start)}` : ''}`,
      description: b.notes || undefined,
      ...when(b.date, b.start, b.start + b.minutes),
      status: 'confirmed',
      reminders: reminder(remindOf(b)),
      extendedProperties: { private: { everyday: b.id, h: blockHash(b, remindOf(b), leg) } },
    };
  };
  const save = async (b, ev) => {
    const body = toEvent(b);
    const out = ev ? await g.call('PUT', `${myPath}/${body.id}`, { body }) : await g.call('POST', myPath, { body });
    gs.pushed[b.id] = { at: nowMs, updated: Date.parse(out?.updated) || nowMs };
    pushed++;
    const goEv = existing.get(eventIdFor(`${b.id}-go`)); // older versions wrote a second event for the leg
    if (goEv && goEv.status !== 'cancelled') await g.call('DELETE', `${myPath}/${goEv.id}`);
  };

  const liveIds = new Set();
  for (const b of blocks) {
    if (b.start == null) continue;
    liveIds.add(b.id);
    const ev = existing.get(eventIdFor(b.id));
    const last = gs.pushed[b.id];
    const editedInApp = !last || (b.updatedAt || 0) > last.at;
    if (ev && ev.status === 'cancelled') {
      if (last && !editedInApp) { remove('blocks', b.id); delete gs.pushed[b.id]; removed++; continue; } // deleted in Google
      await save(b, ev); continue;
    }
    if (ev && last && !editedInApp && Date.parse(ev.updated) > last.updated + 2000) {
      // Changed in Google Calendar since it was last written: the time and title come back.
      const s = localParts(ev.start.dateTime || `${ev.start.date}T00:00:00Z`, tz);
      const e = localParts(ev.end.dateTime || `${ev.end.date}T00:00:00Z`, tz);
      const minutes = e.date > s.date ? 1440 - s.min + e.min : e.min - s.min;
      const title = String(ev.summary || b.title).replace(/^(✓|◐) /u, '').replace(/^(↳|🍽|🛒|📅) /u, '').replace(/ \d\d:\d\d · (leave|parti|los) \d\d:\d\d$/, '');
      const nb = upsert('blocks', { ...b, date: s.date, start: s.min, minutes: Math.max(5, minutes), title, notes: ev.description || b.notes || '' });
      gs.pushed[b.id] = { at: nb.updatedAt, updated: Date.parse(ev.updated) };
      if (ev.extendedProperties?.private?.h !== blockHash(nb, remindOf(nb), legOf(nb))) await save(nb, ev);
      pulled++;
      continue;
    }
    if (!ev || ev.extendedProperties?.private?.h !== blockHash(b, remindOf(b), legOf(b))) await save(b, ev);
  }
  // All-day events (no block): written to Google, one way.
  for (const x of tasks.values()) {
    if (!isEventTask(x) || !x.allDay || !x.due || !planMonths.has(x.due.slice(0, 7))) continue;
    const id = `ad-${x.id}`;
    liveIds.add(id);
    const ev = existing.get(eventIdFor(id));
    if (ev && ev.status === 'cancelled') continue; // removed in Google: stays removed
    const h = `${x.due}|${x.title}|${x.notes || ''}`;
    if (ev && ev.extendedProperties?.private?.h === h) continue;
    const body = { id: eventIdFor(id), summary: `📅 ${x.title}`, description: x.notes || undefined, start: { date: x.due }, end: { date: addDays(x.due, 1) }, status: 'confirmed', reminders: reminder(-1), extendedProperties: { private: { everyday: id, h } } };
    if (ev) await g.call('PUT', `${myPath}/${body.id}`, { body }); else await g.call('POST', myPath, { body });
    pushed++;
  }
  // Events whose block is gone (deleted here), in the months this device knows.
  for (const ev of existing.values()) {
    const id = ev.extendedProperties?.private?.everyday;
    if (ev.status === 'cancelled' || !id || liveIds.has(id)) continue;
    const day = ev.start?.date || (ev.start?.dateTime && localParts(ev.start.dateTime, tz).date) || '';
    if (!planMonths.has(day.slice(0, 7))) continue;
    await g.call('DELETE', `${myPath}/${ev.id}`);
    delete gs.pushed[id];
    removed++;
  }

  if (JSON.stringify(gs) !== before) await writeShared(statePath, `${JSON.stringify(gs, null, 1)}\n`, stFile.sha);
  await writeStatus({
    id: 'status', updatedAt: nowMs, lastRun: now.toISOString(), timeZone: tz, calendar: CAL_NAME,
    imported: sources.map((c) => c.summaryOverride || c.summary), events: imported, blocks: liveIds.size, error: null,
  });
  return { imported, pushed, pulled, removed };
}

// The status (shown in Settings): written to the repository only when something in it changed or it is
// over 2 hours old, so a sync with nothing new makes no commit.
const sameStatus = (old, status) => old && JSON.stringify({ ...old, updatedAt: 0, lastRun: '' }) === JSON.stringify({ ...status, updatedAt: 0, lastRun: '' })
  && Date.now() - Date.parse(old.lastRun) < 2 * 3600e3;
async function writeStatus(status) {
  await saveMeta({ gcalLastRun: status.lastRun, gcalError: status.error || null });
  if (serverOn()) {
    const now = get('gcal', status.id);
    if (!sameStatus(now, status)) await putCollection('gcal', [status]);
    return;
  }
  const path = 'data/gcal.json';
  const f = await readShared(path);
  const old = parse(f.text, [])[0];
  if (!sameStatus(old, status)) await writeShared(path, `${JSON.stringify([status], null, 1)}\n`, f.sha);
  await putCollection('gcal', [status]);
}

// ---------- when it runs ----------

export const gcalKeys = () => {
  const s = state.settings;
  return { clientId: String(s.gcalClientId || '').trim(), clientSecret: String(s.gcalClientSecret || '').trim(), refreshToken: String(s.gcalRefreshToken || '').trim() };
};
export const gcalReady = () => { const k = gcalKeys(); return Boolean(k.clientId && k.clientSecret && k.refreshToken); };

let running = null;
// Runs the sync now (one at a time). Resolves to {ok}, {error} or {skipped}.
export function gcalSyncNow() {
  if (!gcalReady()) return Promise.resolve({ skipped: 'keys' });
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve({ skipped: 'offline' });
  if (running) return running;
  running = (async () => {
    const startedAt = Date.now();
    try {
      const res = await run({ g: google(gcalKeys()) });
      await saveMeta({ gcalAt: startedAt });
      return { ok: true, ...res };
    } catch (e) {
      const offline = e?.name === 'TimeoutError' || e instanceof TypeError;
      if (!offline) await saveMeta({ gcalLastRun: new Date().toISOString(), gcalError: e.message || String(e) });
      return { error: offline ? 'network' : (e.message || String(e)) };
    } finally { running = null; }
  })();
  return running;
}
export const gcalRunning = () => Boolean(running);

// Called every minute and when the app comes back to the screen: syncs when the plan changed since the
// last run (a couple of minutes after the change, so a burst of edits is one sync), and at least
// every half hour while the app is open. Not while the GitHub sync is busy: it may be bringing in
// what other devices changed.
const lastChange = () => {
  let t = 0;
  for (const c of ['blocks', 'tasks', 'config']) for (const x of state[c]) if ((x.updatedAt || 0) > t) t = x.updatedAt || 0;
  return t;
};
export function gcalTick({ onDone } = {}) {
  if (!gcalReady() || running || isSyncing()) return;
  const at = state.meta.gcalAt || 0; const now = Date.now();
  const changed = lastChange() > at;
  if (now - at < (changed ? 90_000 : 30 * 60_000)) return;
  if (changed && now - lastChange() < 60_000) return; // still editing
  gcalSyncNow().then((r) => onDone?.(r));
}
