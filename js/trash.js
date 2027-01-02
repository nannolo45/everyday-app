// js/trash.js (v137): what you delete can come back. The task's tombstone keeps, under `was`, the task, its blocks that
// went with it and the things tied to it (an appointment's), for 30 days; «Eliminate di recente» in Settings restores it.
// The tombstone syncs like any other, so something deleted on the phone can be restored on the computer.
import { esc, relDay, toast } from './core.js'; // (v139) notes too: their tombstone in `config` keeps the note
import { t } from './i18n.js';
import { isEvent } from './kinds.js';
import { deleteBlock, outcomeOf, taskIcon } from './model.js';
import { dateStr, today } from './plan.js';
import { changed } from './shell.js';
import { get, live, remove, state, upsert } from './store.js';

export const TRASH_DAYS = 30;
const AGE = TRASH_DAYS * 864e5;
const tombs = () => [...state.tasks.filter((x) => x.deleted && x.was?.task), ...state.config.filter((x) => x.deleted && x.was?.note)];
const tomb = (id) => tombs().find((x) => x.id === id);
const nameOf = (x) => x.was.task?.title || x.was.note?.value.title || (x.was.note?.value.text || '').trim().split('\n')[0] || '…';
export function restoreNote(id) { const x = tomb(id); if (!x?.was.note) return false; upsert('config', x.was.note, { silent: true }); return true; }
export const trashList = () => tombs().filter((x) => Date.now() - x.updatedAt < AGE).sort((a, b) => b.updatedAt - a.updatedAt);

// What goes with the task: a one-off appointment's blocks all go; a task keeps the ones already done.
export function trashTask(id) {
  const x = get('tasks', id); if (!x) return false;
  const oneOff = isEvent(x) && !x.repeat;
  const tied = live('tasks').filter((y) => y.eventId === id).map((y) => ({ id: y.id, eventOffset: y.eventOffset ?? null }));
  const before = live('blocks');
  for (const b of before) if (b.taskId === id && (oneOff || (!b.done && b.date >= today())) && get('blocks', b.id)) deleteBlock(b);
  const left = new Set(live('blocks').map((b) => b.id));
  remove('tasks', id, { task: x, blocks: before.filter((b) => !left.has(b.id)), tied });
  return true;
}
// `all`: straight after deleting, everything goes back as it was; later, open turns whose day has passed stay off the plan.
export function restoreTask(id, { all = false } = {}) {
  const was = state.tasks.find((x) => x.id === id && x.deleted)?.was; if (!was?.task) return false;
  upsert('tasks', was.task, { silent: true });
  for (const b of was.blocks || []) if (!get('blocks', b.id) && (all || outcomeOf(b) || b.date >= today())) upsert('blocks', b, { silent: true });
  for (const y of was.tied || []) { const k = get('tasks', y.id); if (k && !k.eventId) upsert('tasks', { ...k, eventId: id, eventOffset: y.eventOffset }, { silent: true }); }
  return true;
}
// Deletes, redraws and offers to undo it: no question first. `ids`: one or several.
export function deleteTasks(ids) {
  const list = [ids].flat(); const first = get('tasks', list[0]);
  const gone = list.filter(trashTask); if (!gone.length) return;
  changed();
  toast(gone.length === 1 ? t('tr_gone', first.title) : t('tr_goneN', gone.length), 7000, [{ label: t('undo'), run: () => { for (const id of gone) restoreTask(id, { all: true }); changed(); toast(t('undone')); } }]);
}
// One block taken off (not its task): undo from the bar. `also` puts back what else was changed.
export function deleteBlockUndo(b, also = null) {
  const before = live('blocks'); deleteBlock(b);
  const left = new Set(live('blocks').map((x) => x.id)); const gone = before.filter((x) => !left.has(x.id));
  return () => toast(t('tr_gone', b.title || '…'), 7000, [{ label: t('undo'), run: () => { for (const x of gone) upsert('blocks', x, { silent: true }); also?.(); changed(); toast(t('undone')); } }]);
}
const forget = (id) => upsert(tomb(id)?.was.note ? 'config' : 'tasks', { id, deleted: true }, { silent: true }); // the tombstone stays, its content goes
export function purgeTrash() { for (const x of tombs()) if (Date.now() - x.updatedAt >= AGE) forget(x.id); }

export function trashPageHtml() {
  const l = trashList();
  const left = (x) => Math.max(1, Math.ceil((AGE - (Date.now() - x.updatedAt)) / 864e5));
  return `<p class="hint">${esc(t('tr_hint', TRASH_DAYS))}</p>
  ${l.length ? `<ul class="list arch-list tr-list">${l.map((x) => `<li><span class="item-text">${x.was.note ? '📝 ' : taskIcon(x.was.task)}${esc(nameOf(x))}<small>${esc([t('tr_when', relDay(dateStr(new Date(x.updatedAt)))), t('tr_left', left(x))].join(' · '))}</small></span>
    <button class="btn small" type="button" data-action="trash-back" data-id="${esc(x.id)}">↺ ${esc(t('tr_back'))}</button><button class="icon" type="button" data-action="trash-forget" data-id="${esc(x.id)}" aria-label="${esc(t('tr_forever', nameOf(x)))}" title="${esc(t('tr_foreverS'))}">✕</button></li>`).join('')}</ul>
  <button class="btn small ghost" type="button" data-action="trash-empty">${esc(t('tr_empty'))}</button>` : `<p class="empty">${esc(t('tr_none'))}</p>`}`;
}
export function trashClick(action, id) {
  if (action === 'trash-back') { const x = tomb(id); const name = x && nameOf(x); if (x?.was.note ? restoreNote(id) : restoreTask(id)) { changed(); toast(t('tr_backT', name)); } return true; }
  if (action === 'trash-forget') { const x = tomb(id); if (x && confirm(t('tr_foreverQ', nameOf(x)))) { forget(id); changed(); } return true; }
  if (action === 'trash-empty') { const l = trashList(); if (confirm(t('tr_emptyQ', l.length))) { for (const x of l) forget(x.id); changed(); } return true; }
  return false;
}
