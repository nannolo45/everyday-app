// js/following.js (v137): moving a step of a filo offers to move the ones after it, by as much. Appointments and what's
// done stay where they are; a step without a day yet waits for its turn anyway.
import { relDay, toast, ui } from './core.js';
import { t } from './i18n.js';
import { busyOn, followParent, isApptLike, outcomeOf } from './model.js';
import { addDays, nowMinutes, parseDate, today } from './plan.js';
import { firstFreeStart } from './placing.js';
import { changed } from './shell.js';
import { get, live, upsert } from './store.js';
import { preOf } from './views/scaletta.js';

const days = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 864e5);
const at = (b) => `${b.date} ${String(b.start).padStart(4, '0')}`;
function afterIds(id) {
  const next = new Map();
  for (const y of live('tasks')) { if (y.archived || y.repeat) continue; for (const p of preOf(y)) { if (!next.has(p.id)) next.set(p.id, []); next.get(p.id).push(y.id); } }
  const seen = new Set(); const st = [id];
  while (st.length) for (const k of next.get(st.pop()) || []) if (k !== id && !seen.has(k)) { seen.add(k); st.push(k); }
  return seen;
}
// The turns to move along with the one that went from `b0` to `b1`.
export function followers(b0, b1) {
  if (!b0?.taskId || !b1 || b0.stepId || b0.seriesId || b0.kind === 'prep') return [];
  const dd = days(b0.date, b1.date); if (!dd && b0.start === b1.start) return [];
  const ids = afterIds(b0.taskId); if (!ids.size) return [];
  const open = live('blocks').filter((b) => ids.has(b.taskId) && !b.stepId && b.kind !== 'prep' && !outcomeOf(b) && !b.startedAt && at(b) >= at(b0) && !isApptLike(get('tasks', b.taskId))).sort((a, b) => (at(a) < at(b) ? -1 : 1));
  // the same day: only the ones it now runs into
  if (!dd) { let end = b1.start + (b1.minutes || 0); const out = []; for (const b of open) { if (b.date !== b1.date || b.start >= end) break; out.push(b); end = Math.max(end, b.start + b1.start - b0.start) + (b.minutes || 0); } return out; }
  return open;
}
const freeAt = (b, date, start) => !busyOn(date).some((o) => o.id !== b.id && o.start < start + (b.minutes || 30) && start < o.start + (o.minutes || 0));
// A button for the message after a move, or null when nothing comes after. `undoFirst` puts the moved step back.
export function followAction(b0, b1, undoFirst) {
  const list = followers(b0, b1); if (!list.length) return null;
  const dd = days(b0.date, b1.date); const dm = b1.start - b0.start;
  return { label: t('fw_move', list.length), run: () => {
    const old = list.map((b) => get('blocks', b.id)).filter(Boolean).map((b) => ({ ...b }));
    for (const b of old) {
      let date = addDays(b.date, dd); if (date < today()) date = today();
      let start = dd ? b.start : Math.min(b.start + dm, 1440 - (b.minutes || 30));
      if (!freeAt(b, date, start) || (date === today() && start < nowMinutes())) start = firstFreeStart({ ...get('tasks', b.taskId), minutes: b.minutes || 30 }, date);
      followParent(upsert('blocks', { ...b, date, start, auto: false }, { silent: true }));
    }
    changed();
    const last = get('blocks', old[old.length - 1].id);
    toast(t('fw_moved', old.length, last ? relDay(last.date) : ''), 7000, [{ label: t('undoAll'), run: () => { for (const b of old) upsert('blocks', b, { silent: true }); undoFirst?.(); changed(); toast(t('undone')); } }]);
  } };
}
export const actionsAfterMove = (b0, b1, undoFirst) => { if (ui.chain) return []; const a = followAction(b0, b1, undoFirst); return a ? [a] : []; };
