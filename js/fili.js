// js/fili.js (v137): a filo to use again. «Salva per riusarlo» keeps its steps, how they're linked, and how many days apart
// they are; starting it again asks for a name and a date and makes new things. Each one is a record of `config`
// ({id: 'filo:…', value}), so it syncs with the rest and older versions of the app leave it alone.
import { esc, modal, relDay, toast, ui } from './core.js';
import { t } from './i18n.js';
import { isEvent } from './kinds.js';
import { addNote, filoNotes } from './notes.js';
import { busyOn, isApptLike, outcomeOf, planFrom, planTask } from './model.js';
import { addDays, parseDate, today } from './plan.js';
import { changed } from './shell.js';
import { get, live, remove, uid, upsert } from './store.js';
import { dateBox, isoOk, openModal } from './widgets.js';

const PRE = 'filo:';
export const savedFili = () => live('config').filter((x) => x.id.startsWith(PRE)).map((x) => ({ id: x.id, ...x.value })).sort((a, b) => a.name.localeCompare(b.name));
const diff = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
// what belongs to that one time, not to the filo
const ONCE = ['id', 'createdAt', 'updatedAt', 'done', 'doneAt', 'due', 'checked', 'stepsDone', 'doneLog', 'filo', 'onDay', 'dates', 'datesAt', 'datesTimes', 'planBlockId', 'planDate', 'planTime', 'next', 'skipped', 'archived', 'seriesFrom'];
const blockOf = (id) => { const bs = live('blocks').filter((b) => b.taskId === id && !b.stepId && b.kind !== 'prep').sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.start - b.start)); return bs.find((b) => !outcomeOf(b)) || bs[bs.length - 1] || null; };

export function saveFilo(steps, name) {
  const ids = new Set(steps.map((x) => x.id)); const has = new Map(steps.map((x) => [x.id, blockOf(x.id)]));
  const dayOf = (x) => has.get(x.id)?.date || x.due || null;
  const appt = steps.find((x) => isApptLike(x) && dayOf(x));
  const base = appt ? dayOf(appt) : steps.map(dayOf).filter(Boolean).sort()[0] || null;
  const value = { name, appt: appt?.id || null, notes: filoNotes(steps).map((n) => ({ title: n.title, text: n.text })), steps: steps.map((x) => {
    const f = { ...x }; for (const k of ONCE) delete f[k];
    f.after = (x.after || []).filter((id) => ids.has(id)); f.afterNext = (x.afterNext || []).filter((id) => ids.has(id));
    if (x.eventId && !ids.has(x.eventId)) { f.eventId = null; f.eventOffset = null; }
    const d = dayOf(x); const b = has.get(x.id);
    return { key: x.id, f, off: d && base ? diff(base, d) : null, dueOff: x.due && base ? diff(base, x.due) : null, start: b ? b.start : null, minutes: b?.minutes || null };
  }) };
  const same = savedFili().find((y) => y.name === name);
  return upsert('config', { id: same?.id || `${PRE}${uid()}`, value });
}

export function startFilo(tpl, name, date) {
  const map = new Map(tpl.steps.map((s) => [s.key, uid()])); const to = (id) => map.get(id) || id; const made = [];
  tpl.steps.forEach((s, i) => {
    const f = JSON.parse(JSON.stringify(s.f));
    f.after = (f.after || []).map(to); f.afterNext = (f.afterNext || []).map(to);
    if (f.eventId) f.eventId = to(f.eventId);
    if (f.prep) f.prep = f.prep.map((p) => ({ ...p, taskId: to(p.taskId) }));
    for (const k of ['rules', 'allRules']) if (f[k]) f[k] = f[k].map((r) => (r.taskId ? { ...r, taskId: to(r.taskId) } : r));
    const due = s.dueOff != null ? addDays(date, s.dueOff) : isEvent(f) ? addDays(date, s.off || 0) : null;
    made.push({ s, x: upsert('tasks', { ...f, id: map.get(s.key), title: f.title === tpl.name ? name : f.title, filo: name, done: false, createdAt: Date.now() + i, due: due && due < today() ? today() : due }, { silent: true }) });
  });
  // On the plan: appointments at their time; the others at the time they had, or the first free one that day. A step that
  // comes by itself after another one waits for its turn.
  const waits = (x) => x.after?.length > 0 && x.after.every((id) => (x.afterNext || []).includes(id));
  const order = [...made].sort((a, b) => Number(isEvent(b.x)) - Number(isEvent(a.x)) || (a.s.off ?? 99) - (b.s.off ?? 99));
  let n = 0;
  for (const { s, x } of order) {
    if (x.allDay || waits(x)) continue;
    if (s.start == null) { if (tpl.steps.every((q) => q.off == null) && x === made[0].x && planFrom(x, date)) n++; continue; }
    const d = addDays(date, s.off || 0);
    if (isEvent(x)) { planTask(x, d, s.start); n++; continue; }
    if (d < today()) { if (planFrom(x, today())) n++; continue; }
    const free = d > today() && !busyOn(d).some((o) => o.start < s.start + (s.minutes || 30) && s.start < o.start + (o.minutes || 0));
    if (free ? planTask(x, d, s.start) : planFrom(x, d)) n++;
  }
  const nts = (tpl.notes || []).map((q) => addNote({ ...q, on: { steps: made.map((m) => m.x.id), name } }).id); // (v139)
  return { ids: made.map((m) => m.x.id), n, nts };
}

export function openStartFilo(id) {
  const tpl = savedFili().find((y) => y.id === id); if (!tpl) return;
  const appt = tpl.steps.find((s) => s.key === tpl.appt); const first = Math.min(0, ...tpl.steps.map((s) => s.off ?? 0));
  const d0 = addDays(today(), 7 - first);
  openModal(`<h2>${esc(t('fl_startT', tpl.name))}</h2>
    <label>${esc(t('ch_nameL'))}<input name="fname" value="${esc(tpl.name)}" maxlength="60" autocomplete="off"></label>
    <label>${esc(appt ? t('fl_dayAppt', appt.f.title) : t('fl_dayFirst'))}${dateBox(`<input name="fdate" type="date" value="${d0}" min="${today()}" required>`, d0)}<small>${esc(t('fl_dayHint'))}</small></label>
    <ol class="fl-steps">${tpl.steps.map((s) => `<li>${esc(s.f.title)}</li>`).join('')}</ol>
    <div class="button-row"><button class="btn primary" value="go">${esc(t('fl_go'))}</button><button class="btn ghost" value="cancel" formnovalidate>${esc(t('cancel'))}</button></div>`, (form, action, e) => {
    if (action !== 'go') return;
    const name = form.elements.fname.value.trim() || tpl.name; const date = form.elements.fdate.value;
    if (!isoOk(date) || date < today()) { e.preventDefault(); return; }
    const r = startFilo(tpl, name, date); ui.chOpen = [...(ui.chOpen || []), [...r.ids].sort()[0]];
    modal.close(); changed();
    toast(t('fl_started', name, relDay(date)), 7000, [{ label: t('undo'), run: () => { for (const k of r.ids) { for (const b of live('blocks').filter((y) => y.taskId === k)) remove('blocks', b.id); remove('tasks', k); } for (const k of r.nts) remove('config', k); changed(); toast(t('undone')); } }]);
  }, { cls: 'sheet' });
}

export function savedFiliHtml() {
  const l = savedFili(); if (!l.length) return '';
  return `<div class="ch-lb">${esc(t('fl_saved'))} <small>${l.length}</small></div><ul class="list fl-list">${l.map((f) => `<li><button type="button" class="task-main" data-action="sc-fl-start" data-id="${esc(f.id)}"><span class="item-text">⧉ ${esc(f.name)}<small>${esc(t('fl_n', f.steps.length))}</small></span></button><button type="button" class="btn small" data-action="sc-fl-start" data-id="${esc(f.id)}">▶ ${esc(t('fl_use'))}</button><button type="button" class="icon" data-action="sc-fl-rm" data-id="${esc(f.id)}" aria-label="${esc(t('fl_rm', f.name))}" title="${esc(t('fl_rm', f.name))}">✕</button></li>`).join('')}</ul>`;
}
export function filoClick(action, id, steps, name) {
  if (action === 'sc-fl-save') {
    const upd = savedFili().some((y) => y.name === name); const r = saveFilo(steps, name); changed();
    toast(t(upd ? 'fl_updT' : 'fl_savedT', name), 7000, [{ label: t('fl_useNow'), run: () => openStartFilo(r.id) }]); return true;
  }
  if (action === 'sc-fl-start') { openStartFilo(id); return true; }
  if (action === 'sc-fl-rm') {
    const r = get('config', id); if (!r) return true; remove('config', id); changed();
    toast(t('tr_gone', r.value.name), 7000, [{ label: t('undo'), run: () => { upsert('config', r, { silent: true }); changed(); } }]); return true;
  }
  return false;
}
