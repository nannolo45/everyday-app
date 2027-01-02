// js/search.js (v137): one search for everything: the 🔍 at the top, Ctrl+K (⌘K) or / . With nothing typed it lists what
// you opened last. What was archived isn't here (it lives in the repository, not on the device).
import { esc, catColor, catsOf, modal, relDay, ui } from './core.js';
import { openEvent, openPlaceRec } from './editors.js';
import { t } from './i18n.js';
import { isEvent, isStep } from './kinds.js';
import { noteById, noteHay, noteName, notes, noteWhere, openNote } from './notes.js';
import { eventDate, eventStart, isEnded, nextPlanned, taskIcon } from './model.js';
import { addDays, fmtTime, today } from './plan.js';
import { allPlaces, placeEmoji } from './places.js';
import { isRoutine as isRoutineX, openRoutine } from './routines.js';
import { fold, matchesQ } from './shoplist.js';
import { get, live, state } from './store.js';
import { openTaskView } from './viewcard.js';
import { SH } from './views/shop.js';
import { taskHay } from './views/tasks.js';
import { openModal, searchBox } from './widgets.js';

const KEY = 'everyday-recent'; const MAX = 8; // per group
const recents = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
export function noteOpened(key) { try { localStorage.setItem(KEY, JSON.stringify([key, ...recents().filter((k) => k !== key)].slice(0, 12))); } catch { /* private mode */ } }

const SETS = [['style', '🎨', 'st_title'], ['day', '☀️', 'myDay'], ['planner', '📅', 'tabPlan'], ['travel', '🚌', 'travelSettings'], ['cats', '🏷', 'categories'], ['shops', '📍', 'placesTitle'], ['trash', '🗑', 'tr_title'], ['lang', '🌐', 'langLook'], ['adv/sync', '🔄', 'sync'], ['adv/ric', '🍲', 'ricette'], ['adv/pal', '🏋', 'palestra'], ['adv/gcal', '📆', 'gcal'], ['adv/tasks', '☑', 'advTasks'], ['adv/rules', '🧩', 'advancedFeatures'], ['adv/data', '💾', 'advData']];
function taskRow(x) {
  const b = nextPlanned(x.id); const ev = isEvent(x); const d = ev ? eventDate(x) : b?.date || x.due; const s = ev ? eventStart(x) : b ? b.start : null;
  const sub = x.done ? [t('kb_done'), x.doneAt && relDay(dayOf(x.doneAt))] : [d ? `${relDay(d)}${s != null ? ` ${fmtTime(s)}` : ''}` : x.repeat ? '' : t('gr_unplanned'), x.place];
  return { key: `t:${x.id}`, title: x.title, ic: x.repeat || isRoutineX(x) ? '↻ ' : taskIcon(x), sub: sub.filter(Boolean).join(' · '), c: catColor(catsOf(x)[0]), done: x.done, hay: taskHay(x), ev, d: d || '' };
}
const noteRow = (n) => ({ key: `n:${n.id}`, title: noteName(n), ic: '📝 ', sub: noteWhere(n) });
const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function groups(q) {
  const td = today(); const hit = (hay) => matchesQ(hay, q); const nq = fold(q);
  const tasks = live('tasks').filter((x) => !x.travelRole && !isStep(x) && x.title && !x.palOut && hit(taskHay(x)));
  // the title first, then notes, places, steps…; then by day
  const rank = (r) => (fold(r.title).startsWith(nq) ? 0 : fold(r.title).includes(nq) ? 1 : 2);
  const sorted = (l) => l.sort((a, b) => rank(a) - rank(b) || (a.d || '9999').localeCompare(b.d || '9999'));
  const of = (f) => sorted(tasks.filter(f).map(taskRow));
  const rep = (x) => isRoutineX(x) || (x.repeat && !isEvent(x)) || isEnded(x);
  const g = live('events').filter((e) => e.date >= addDays(td, -30) && hit(fold([e.title, e.location].join(' ')))).map((e) => ({ key: `g:${e.id}`, title: e.title, ic: '📅 ', sub: [`${relDay(e.date)}${e.start != null && !e.allDay ? ` ${fmtTime(e.start)}` : ''}`, e.calendar].filter(Boolean).join(' · '), c: e.color, d: e.date }));
  const weak = ([, l]) => Number(!l.some((r) => rank(r) < 2)); // groups found only by their notes or category go last
  return [
    ['tabTasks', of((x) => !x.done && !isEvent(x) && !rep(x))],
    ['se_appt', sorted([...tasks.filter((x) => isEvent(x) && !x.done).map(taskRow), ...g.filter((e) => e.d >= td)])],
    ['se_rout', of((x) => !x.done && !isEvent(x) && rep(x))],
    ['vw_notes', sorted(notes().filter((n) => hit(noteHay(n))).map(noteRow))],
    ['placesTitle', allPlaces().filter((p) => hit(fold([p.name, p.place].join(' ')))).map((p) => ({ key: `p:${p.id}`, title: p.name, ic: `${placeEmoji(p)} `, sub: p.place && p.place !== p.name ? p.place : '' }))],
    ['tabShop', live(SH()).filter((i) => !i.checked && hit(fold([i.name, i.note].join(' ')))).map((i) => ({ key: `s:${i.id}`, title: i.name, ic: '🛒 ', sub: i.note || '' }))],
    ['se_past', sorted([...tasks.filter((x) => x.done).map(taskRow), ...g.filter((e) => e.d < td)]).sort((a, b) => b.d.localeCompare(a.d))],
    ['tabSettings', SETS.map(([id, ic, k]) => ({ key: `o:${id}`, title: t(k), ic: `${ic} `, sub: '' })).filter((o) => hit(fold(o.title)))],
  ].filter(([, l]) => l.length).sort((a, b) => weak(a) - weak(b));
}
function recentRows() {
  return recents().map((k) => { const id = k.slice(2);
    if (k[0] === 't') { const x = get('tasks', id); return x ? taskRow(x) : null; }
    if (k[0] === 'p') { const p = allPlaces().find((y) => y.id === id); return p ? { key: k, title: p.name, ic: `${placeEmoji(p)} `, sub: p.place || '' } : null; }
    if (k[0] === 'n') { const n = noteById(id); return n ? noteRow(n) : null; }
    return null; }).filter(Boolean).slice(0, MAX);
}
const row = (r, i) => `<li role="option" aria-selected="${i === S.i}"><button type="button" class="se-r${i === S.i ? ' on' : ''}${r.done ? ' done' : ''}" data-se="${esc(r.key)}" style="--c:${esc(r.c || 'transparent')}"><b>${esc(r.ic || '')}${esc(r.title)}</b>${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</button></li>`;
let S = { q: '', i: 0, more: {}, keys: [] };
function bodyHtml() {
  const q = S.q.trim(); const gs = q ? groups(q) : [['se_recent', recentRows()]].filter(([, l]) => l.length);
  let i = 0; S.keys = [];
  if (!gs.length) return `<p class="empty">${esc(q ? t('findNone', q) : t('se_start'))}</p>`;
  return gs.map(([k, l]) => { const cut = S.more[k] ? l : l.slice(0, MAX); return `<h3 class="vw-gh">${esc(t(k))} <small>${q ? l.length : ''}</small></h3><ul class="list se-list" role="listbox">${cut.map((r) => { S.keys.push(r.key); return row(r, i++); }).join('')}</ul>${l.length > cut.length ? `<button type="button" class="linkish" data-se-more="${esc(k)}">${esc(t('nMore', l.length - cut.length))}</button>` : ''}`; }).join('');
}
function open(key) {
  const id = key.slice(2); modal.close(); if ('tpn'.includes(key[0])) noteOpened(key);
  setTimeout(() => {
    if (key[0] === 't') { const x = get('tasks', id); if (!x) return; if (isRoutineX(x) && !isEvent(x)) openRoutine(id); else openTaskView(x); }
    if (key[0] === 'g') { const e = state.events.find((y) => y.id === id); if (e) openEvent(e); }
    if (key[0] === 'p') { const p = allPlaces().find((y) => y.id === id); if (p) openPlaceRec(p); }
    if (key[0] === 'n') openNote(id);
    if (key[0] === 's') { ui.shopQ = ''; location.hash = '#/shop'; }
    if (key[0] === 'o') location.hash = `#/settings/${id}`;
  }, 0);
}
export function openSearch() {
  S = { q: '', i: 0, more: {}, keys: [] };
  openModal(`<div class="se-top">${searchBox({ id: 'se-q', ph: t('se_ph') })}<button class="btn ghost" value="cancel" formnovalidate>${esc(t('close'))}</button></div><div class="se-body">${bodyHtml()}</div>`, (form, action, e) => e.preventDefault(), { cls: 'sheet se-sheet' });
  const form = modal.querySelector('form'); const inp = form.querySelector('#se-q'); const body = form.querySelector('.se-body');
  const draw = () => { body.innerHTML = bodyHtml(); body.querySelector('.se-r.on')?.scrollIntoView({ block: 'nearest' }); };
  form.addEventListener('input', () => { S.q = inp.value; S.i = 0; S.more = {}; draw(); });
  form.addEventListener('keydown', (e) => {
    if (e.target !== inp || e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = S.keys.length; if (n) { S.i = (S.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; draw(); } }
    if (e.key === 'Enter') { e.preventDefault(); if (S.keys[S.i]) open(S.keys[S.i]); }
  });
  form.addEventListener('click', (e) => { const r = e.target.closest('[data-se]'); if (r) { open(r.dataset.se); return; } const m = e.target.closest('[data-se-more]'); if (m) { S.more[m.dataset.seMore] = true; draw(); } });
  inp.focus();
}
