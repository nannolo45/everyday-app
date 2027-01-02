// js/notes.js (v139): light notes: a title and some text. On a filo (above its steps), on a category (above its things
// in Da fare) or on their own, in the 📝 Note view. A line that starts with «- » can become a task. Each note is a record
// of `config` ({id: 'note:…', value}), so it syncs with the rest and older versions of the app leave it alone.
// value: { title, text, at, on: null | { cat } | { steps, name }, made: { 'the line': task id }, links: ['t:…', …] (v143, links.js) }
import { catName, esc, modal, relDay, toast, ui } from './core.js';
import { t } from './i18n.js';
import { linkEditor, noteLinks, fresh } from './links.js';
import { nextPlanned } from './model.js';
import { changed, render } from './shell.js';
import { fold, matchesQ } from './shoplist.js';
import { get, live, remove, uid, upsert } from './store.js';
import { restoreNote } from './trash.js';
import { chainKey, chainName, chains } from './views/scaletta.js';
import { openModal, searchBox } from './widgets.js';

const PRE = 'note:';
const ITEM = /^\s*[-*•]\s+(.+?)\s*$/;
const flat = (x) => ({ id: x.id, ...x.value });
export const notes = () => live('config').filter((x) => x.id.startsWith(PRE)).map(flat).sort((a, b) => (b.at || 0) - (a.at || 0));
export const noteById = (id) => { const x = get('config', id); return x && flat(x); };
export const noteName = (n) => n.title || (n.text || '').split('\n').map((l) => (l.match(ITEM)?.[1] || l).trim()).find(Boolean) || '…';
export const noteHay = (n) => fold([n.title, n.text].join(' '));
export const filoNotes = (steps) => { const ids = new Set(steps.map((x) => x.id)); return notes().filter((n) => n.on?.steps?.some((id) => ids.has(id))); };
export const catNotes = (cat) => notes().filter((n) => n.on?.cat === cat || n.links?.includes(`c:${cat}`));
// where it lives, in words ('' on its own)
export function noteWhere(n) {
  if (n.on?.cat) return get('categories', n.on.cat) ? catName(get('categories', n.on.cat)) : '';
  if (n.on?.steps) { const c = chains().find((q) => q.steps.some((x) => n.on.steps.includes(x.id))); return c ? chainName(c.steps) : n.on.name || ''; }
  return '';
}
const put = (id, value) => { fresh(); return upsert('config', { id, value }, { silent: true }); };
export const addNote = (v) => put(`${PRE}${uid()}`, { title: '', text: '', on: null, made: {}, at: Date.now(), ...v });

// (v143) ties a note to a key of links.js, or unties it
export function tieNote(id, key, on = true) { const n = noteById(id); if (!n) return; const { id: _, ...v } = n; const l = (v.links || []).filter((k) => k !== key); put(id, { ...v, links: on ? [...l, key] : l }); }
// the page of a day (Diario): one note a day, the same on every device
export const dayNoteId = (date) => `${PRE}day-${date}`;
export function writeOnDay(date, line, title) { const id = dayNoteId(date); const n = noteById(id); const { id: _, ...v } = n || { title, text: '', on: null, made: {}, links: [] }; put(id, { ...v, text: [v.text, line].filter(Boolean).join('\n'), day: date, at: Date.now() }); }

// ---------- drawing ----------
function itemAct(n, line) {
  const x = n.made?.[line] && get('tasks', n.made[line]);
  if (!x) return `<button type="button" class="nt-mk" data-action="nt-task" data-id="${esc(n.id)}" data-line="${esc(line)}" aria-label="${esc(`${t('nt_mk')}: ${line}`)}">${esc(t('nt_mk'))} →</button>`;
  const b = nextPlanned(x.id);
  return `<button type="button" class="nt-mk is" data-action="task-view" data-id="${esc(x.id)}">${x.done ? '✓ ' : ''}${esc(x.done ? t('ch_done') : b ? relDay(b.date) : t('gr_unplanned'))}</button>`;
}
function textHtml(n) {
  let p = []; const out = [];
  const flush = () => { const s = p.join('\n').trim(); if (s) out.push(`<p>${esc(s)}</p>`); p = []; };
  for (const l of (n.text || '').split('\n')) { const m = l.match(ITEM); if (!m) { p.push(l); continue; } flush(); out.push(`<div class="nt-li"><span>${esc(m[1])}</span>${n.on?.steps ? '' : itemAct(n, m[1])}</div>`); }
  flush(); return out.join('');
}
// `list`: in the Note view, closed to a line until you tap it
function card(n, foot, list = false) {
  const open = (ui.ntOpen || []).includes(n.id); const text = (n.text || '').trim();
  const long = list ? Boolean(text) : text.length > 180 || text.split('\n').length > 4;
  const name = list ? noteName(n) : n.title;
  const head = `${name ? `<b class="nt-t">${esc(name)}</b>` : ''}`;
  return `<section class="nt${list ? ' nt-l' : ''}" data-note="${esc(n.id)}"><div class="nt-h">${long ? `<button type="button" class="nt-o" data-action="nt-open" data-id="${esc(n.id)}" aria-expanded="${open}">${head || `<b class="nt-t">${esc(t('nt_note'))}</b>`}<i aria-hidden="true">${open ? '▴' : '▾'}</i></button>` : `<div class="nt-o">${head}</div>`}<button type="button" class="icon" data-action="nt-edit" data-id="${esc(n.id)}" aria-label="${esc(t('nt_edit', noteName(n)))}" title="${esc(t('edit'))}">✎</button></div>
    ${text ? (long && !open ? `<p class="nt-cut">${esc(text)}</p>` : textHtml(n)) : ''}${foot ? `<small class="nt-f">${esc(foot)}</small>` : ''}</section>`;
}
export const filoNoteHtml = (steps) => filoNotes(steps).map((n) => card(n, '')).join('');
export function catNoteHtml(cat) {
  if (!get('categories', cat)) return '';
  const l = catNotes(cat);
  return l.length ? l.map((n) => card(n, t('nt_onCat', catName(get('categories', cat))))).join('') : `<button type="button" class="nt-add" data-action="nt-cat" data-id="${esc(cat)}">✎ ${esc(t('nt_add'))}</button>`;
}
export function notesHtml(q = '') {
  const all = notes().filter((n) => !q || matchesQ(noteHay(n), q)); const free = all.filter((n) => !n.on); const on = all.filter((n) => n.on);
  return `${free.map((n) => card(n, '', true)).join('')}
    ${!all.length ? `<p class="empty">${esc(q ? t('findNone', q) : t('nt_empty'))}</p>` : ''}
    ${q ? '' : `<button type="button" class="btn nt-new" data-action="nt-new">＋ ${esc(t('nt_new'))}</button>`}
    ${on.length ? `<h3 class="vw-gh">${esc(t('nt_elsewhere'))} <small>${on.length}</small></h3>${on.map((n) => card(n, noteWhere(n), true)).join('')}` : ''}`;
}
export const notesSearch = () => searchBox({ id: 'task-q', value: ui.taskQ || '', ph: t('searchIn', t('vw_notes')) });

// ---------- writing ----------
const items = (s) => (s || '').split('\n').map((l) => l.match(ITEM)?.[1]).filter(Boolean);
// a line you reworded keeps its task, as long as no line was added or taken off
function madeAfter(n, text) {
  const a = items(n.text); const b = items(text); const out = {};
  for (const [l, id] of Object.entries(n.made || {})) { if (b.includes(l)) out[l] = id; else if (a.length === b.length && a.includes(l)) out[b[a.indexOf(l)]] = id; }
  return out;
}
export function openNote(id, on = null, { links = [], text = '' } = {}) {
  const n = id ? noteById(id) : null; if (id && !n) return;
  const where = n ? noteWhere(n) : on?.cat ? catName(get('categories', on.cat)) : on?.name || '';
  let L = [...(n ? n.links || [] : links)]; // (v143) what it's tied to
  const at = (n ? n.on : on)?.cat ? [`c:${(n ? n.on : on).cat}`] : [];
  openModal(`<h2>${esc(t(n ? 'nt_note' : 'nt_new'))}${where ? ` <small class="nt-w">${esc(where)}</small>` : ''}</h2>
    <label>${esc(t('title'))}<input name="ntitle" value="${esc(n?.title || '')}" maxlength="80" autocomplete="off" autocapitalize="sentences" data-cap></label>
    <label>${esc(t('nt_text'))}<textarea name="ntext" rows="8" autocapitalize="sentences">${esc(n?.text || text)}</textarea>${(n ? n.on : on)?.steps ? '' : `<small>${esc(t('nt_hint'))}</small>`}</label>
    <div class="nt-lines"></div><div class="nt-links"></div>
    <div class="button-row"><button class="btn primary" value="ok">${esc(t('save'))}</button><button class="btn ghost" value="cancel" formnovalidate>${esc(t('cancel'))}</button>${n ? `<button class="btn danger" value="del" formnovalidate>${esc(t('delete'))}</button>` : ''}</div>`, (form, action) => {
    if (action === 'del') deleteNote(id); else save();
  }, { cls: 'sheet nt-sheet' });
  const form = modal.querySelector('form'); let over = false;
  form.addEventListener('submit', () => { over = true; });
  // closed any other way (Esc, the phone's back): what you wrote is kept
  modal.addEventListener('close', () => { if (!over) { over = true; save(); } }, { once: true });
  function save() {
    const title = form.elements.ntitle.value.trim(); const body = form.elements.ntext.value.replace(/\s+$/, '');
    const now = id ? noteById(id) : null; if (id && !now) return;
    if (!title && !body.trim()) { if (now) deleteNote(id); return; }
    if (now && now.title === title && now.text === body && (now.links || []).join() === L.join()) return;
    if (now) { const { id: _, ...v } = now; put(id, { ...v, title, text: body, links: L, at: Date.now(), made: madeAfter(now, body) }); } else { const r = addNote({ title, text: body, on, links: L }); id = r.id; if (!on) ui.ntOpen = [...(ui.ntOpen || []), r.id]; }
    changed();
  }
  // (v143) here too a line can become a task, and a note is tied to anything: a task, a category, a filo, another note
  const lines = form.querySelector('.nt-lines');
  const drawLines = () => {
    if ((n ? n.on : on)?.steps) return; const made = (id && noteById(id)?.made) || {};
    const l = [...new Set(items(form.elements.ntext.value))].filter((y) => !(made[y] && get('tasks', made[y])));
    lines.innerHTML = l.length ? `<div class="field-label">${esc(t('nt_lines'))}</div><div class="lkd-l">${l.map((y) => `<button type="button" class="lkd-add" data-line="${esc(y)}">${esc(y)} →</button>`).join('')}</div>` : '';
  };
  const redraw = linkEditor(form.querySelector('.nt-links'), { get: () => L, set: (v) => { L = v; }, fixed: () => { const m = id ? noteById(id) : null; fresh(); return m ? noteLinks({ ...m, links: [] }) : at; } });
  lines.addEventListener('click', (e) => { const b = e.target.closest('[data-line]'); if (!b) return; save(); if (!id) return; lineToTask(id, b.dataset.line); drawLines(); redraw(); });
  form.elements.ntext.addEventListener('input', drawLines); drawLines();
  if (!n) form.elements[text ? 'ntext' : 'ntitle'].focus();
}
function deleteNote(id) {
  const x = get('config', id); if (!x) return; const n = flat(x);
  remove('config', id, { note: x }); changed();
  toast(t('tr_gone', noteName(n)), 7000, [{ label: t('undo'), run: () => { restoreNote(id); changed(); toast(t('undone')); } }]);
}
function lineToTask(id, line) {
  const n = noteById(id); if (!n || (n.made?.[line] && get('tasks', n.made[line]))) return;
  const x = upsert('tasks', { id: uid(), createdAt: Date.now(), kind: 'todo', title: line.charAt(0).toUpperCase() + line.slice(1), minutes: 30, lenSet: false, importance: 3, category: n.on?.cat || null, moreCats: [], due: null, done: false, steps: [], checklist: [], notes: '' }, { silent: true });
  const link = (tid) => { const { id: _, ...v } = noteById(id) || {}; if (!v.text) return; const made = { ...(v.made || {}) }; if (tid) made[line] = tid; else delete made[line]; put(id, { ...v, made }); };
  link(x.id); changed();
  toast(t('nt_made', x.title), 7000, [{ label: t('undo'), run: () => { remove('tasks', x.id); link(null); changed(); toast(t('undone')); } }]);
}
export function noteClick(d) {
  const { action, id } = d;
  if (action === 'nt-open') { const l = ui.ntOpen || []; ui.ntOpen = l.includes(id) ? l.filter((k) => k !== id) : [...l, id]; render(); }
  if (action === 'nt-edit') openNote(id);
  if (action === 'nt-new') openNote(null);
  if (action === 'nt-cat') openNote(null, { cat: id });
  if (action === 'nt-filo') { const c = chains().find((q) => chainKey(q) === id); if (c) openNote(null, { steps: c.steps.map((x) => x.id), name: chainName(c.steps) }); }
  if (action === 'nt-task') lineToTask(id, d.line);
}
