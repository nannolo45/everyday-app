// js/skins/data.js (v143): your real data in the shape the styles draw: the day (what's next, what's behind, the plan),
// the board (categories, fili, notes), the seven days of the Planner and what waits to be placed. No drawing here beyond
// the small pieces every style shares.
import { catName, catsOf, esc, fmtDay, planSettings, relDay, ui } from '../core.js';
import { t } from '../i18n.js';
import { isEvent } from '../kinds.js';
import { around, colorOf, exists, fili, keyChip, nameOf, notesWith, once } from '../links.js';
import { blocksOn, checklistLeft, checklistOf, eventsOn, isApptLike, legTimes, mealRecipes, nextPlanned, openTasks, outcomeOf, plannedTaskIds, plannedWhen, roomy, stepTimes, timedEventsOn } from '../model.js';
import { noteName, notes } from '../notes.js';
import { isPalestra } from '../palestra.js';
import { focusMiniHtml, planLabel } from '../focus.js';
import { addDays, dayTotals, fmtDur, fmtTime, nowMinutes, parseDate, sortTasks, today } from '../plan.js';
import { trayTasks } from '../planning.js';
import { isRoutine } from '../routines.js';
import { cst } from '../skin.js';
import { get } from '../store.js';
import { runningBlock } from '../timer.js';
import { MODE_ICON } from '../travel.js';
import { recipeLink, recipesOf } from '../viewcard.js';
import { eveningMode, freeStretches, prepareDays } from '../views/planner.js';
import { allItems } from '../views/impegni.js';

export const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
export const ICO = (d, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const colOf = (b) => (b.isEvent ? b.color || '' : colorOf(`c:${catsOf(b.taskId ? get('tasks', b.taskId) || b : b)[0] || b.category || ''}`));

// ---------- one thing ----------
// a block of the plan or a calendar event
export function item(b, now = nowMinutes(), date = b.date || today()) {
  const ev = Boolean(b.isEvent); const x = !ev && b.taskId ? get('tasks', b.taskId) : null; const out = ev ? null : outcomeOf(b);
  const end = b.start + (b.minutes || 0); const td = today(); const over = date < td || (date === td && end <= now);
  const lg = ev ? null : legTimes(b); const trip = lg && lg.trip > 0 ? lg : null; const run = runningBlock()?.id === b.id;
  const f = x ? fili().find((q) => q.steps.some((y) => y.id === x.id)) : null;
  const cl = ev ? [] : checklistOf(b); const left = cl.length ? checklistLeft(cl, b.checked) : 0;
  const k = { id: b.id, b, x, ev, t: b.title, s: b.start, e: end, min: b.minutes || 0, h: fmtTime(b.start), col: colOf(b), cat: ev ? '' : catsOf(x || b)[0] || '',
    done: ev ? over : Boolean(out), failed: out === 'failed', over, late: !ev && !out && over && !run, now: date === td && b.start <= now && now < end, run, appt: ev || isApptLike(x),
    trip, notes: x ? notesWith(`t:${x.id}`) : [], text: (b.notes || x?.notes || '').trim() };
  k.meta = [trip ? `${MODE_ICON[trip.step.mode] || '🚌'} ${t('leaveAt', fmtTime(trip.leave))}` : '', fmtDur(k.min), x?.place && !isPalestra(x) ? `📍 ${x.place.split(',')[0]}` : ev && b.location ? `📍 ${b.location.split(',')[0]}` : '', f ? f.name : '', cl.length ? `☑ ${cl.length - left}/${cl.length}` : '', k.notes.length ? `📝 ${k.notes.length}` : ''].filter(Boolean).join(' · ');
  k.open = ev ? `data-action="event" data-id="${esc(b.id)}"` : `data-action="open-block" data-id="${esc(b.id)}"`;
  k.tick = ev ? '' : out ? `data-action="block-reset" data-id="${esc(b.id)}"` : `data-action="${over ? 'behind-done' : 'now-done'}" data-id="${esc(b.id)}"`;
  k.again = ev ? '' : `data-action="behind-later" data-id="${esc(b.id)}"`; k.tom = ev ? '' : `data-action="behind-tmr" data-id="${esc(b.id)}"`;
  k.st = cst(k.col); k.key = x ? `t:${x.id}` : '';
  return k;
}
// a task on its own (no block in hand)
export function taskItem(x, { where = true } = {}) {
  const td = today(); const late = !x.done && !isRoutine(x) && x.due && x.due < td; const pl = x.done || isRoutine(x) ? '' : plannedWhen(x); const c = catsOf(x)[0] || '';
  const f = where ? fili().find((q) => q.steps.some((y) => y.id === x.id)) : null;
  const when = x.done ? '' : isRoutine(x) ? (x.repeat ? '↻' : '★') : pl || (late ? t('dueLate', relDay(x.due)) : x.onDay ? relDay(x.onDay) : x.due ? t('dueOn', relDay(x.due)) : '');
  const n = notesWith(`t:${x.id}`).length;
  const k = { id: x.id, x, t: x.title, done: Boolean(x.done), late: Boolean(late), col: colorOf(`c:${c}`), cat: c, min: x.minutes || 30, h: '', meta: [when, x.lenSet === false ? '' : fmtDur(x.minutes || 30), f ? f.name : '', n ? `📝 ${n}` : ''].filter(Boolean).join(' · '), notes: n, text: (x.notes || '').trim(), key: `t:${x.id}` };
  k.open = `data-action="${isRoutine(x) ? 'routine-open' : 'task-view'}" data-id="${esc(x.id)}"`; k.tick = isRoutine(x) ? '' : `data-action="${x.done ? 'task-reopen' : 'task-done-x'}" data-id="${esc(x.id)}"`;
  k.again = `data-action="plan-task" data-id="${esc(x.id)}" data-date="${td}"`; k.tom = `data-action="plan-task" data-id="${esc(x.id)}" data-date="${addDays(td, 1)}"`; k.task = true; k.st = cst(k.col);
  return k;
}
export const pop = (k) => (ui.skPop && (ui.skPop === k.id || ui.skPop === k.x?.id) ? ' pop' : '');

// ---------- the day ----------
export const dayItems = (date, now = nowMinutes()) => [...blocksOn(date).filter((b) => !b.stepId && !(b.kind === 'prep' && b.parentId)), ...timedEventsOn(date).filter((e) => !e.skipped)].sort((a, b) => a.start - b.start || (b.minutes || 0) - (a.minutes || 0)).map((b) => item(b, now, date));
export function day() {
  return once('day', () => {
    const td = today(); const now = nowMinutes(); const all = dayItems(td, now); const run = runningBlock();
    const open = all.filter((k) => !k.done && !k.late); const cur = (run && all.find((k) => k.id === run.id)) || open.find((k) => !k.ev && k.now) || null;
    const soon = open.find((k) => !k.ev && k.s > now && (k.trip ? k.trip.leave : k.s) - now <= 15);
    const next = cur || soon || open.find((k) => k.now) || open.find((k) => k.s > now) || null;
    const planned = plannedTaskIds(); const evening = eveningMode(td);
    const wait = openTasks().filter((x) => !planned.has(x.id) && !x.travelRole && !x.repeat && ((x.due && x.due <= td) || (x.onDay && x.onDay <= td)));
    const before = (x) => (x.due && x.due < td) || (x.onDay && x.onDay < td);
    const late = [...(evening ? [] : all.filter((k) => k.late)), ...sortTasks(wait.filter(before), td).map((x) => taskItem(x))];
    const loose = sortTasks(wait.filter((x) => !before(x)), td).map((x) => taskItem(x)); // for today, without a time
    const mine = all.filter((k) => !k.ev); const doneToday = mine.filter((k) => k.done).length;
    return { td, now, all, next, rest: open.filter((k) => k !== next), past: all.filter((k) => k.done), late, loose, n: doneToday, tot: mine.length + loose.length, evening, allDay: eventsOn(td).filter((e) => e.allDay && !e.skipped), full: mine.length > 0 && !loose.length && mine.every((k) => k.done),
      planned: dayTotals(blocksOn(td).filter((b) => !roomy(b))).planned };
  });
}
// «tra 20 min», «esci tra…», «in corso · fino alle…»
export function whenText(k, now = nowMinutes()) {
  if (!k) return '';
  if (k.run && k.b.pausedAt) return t('timerPaused');
  if (k.s <= now) return t('untilTime', fmtTime(k.e));
  if (k.trip && k.b.stepState?.[k.trip.step.id] !== 'done') return t('leaveIn', fmtDur(Math.max(0, k.trip.leave - now)));
  return t('startsIn', fmtDur(k.s - now));
}
// What you can do with the thing on top, the same as today's card: leave, start the workout, open the recipe, the focus
// timer, pause; then ✓ and «Domani». [{ label, attrs, main }]
export function acts(k, now = nowMinutes()) {
  const b = k.b; const id = `data-id="${esc(b.id)}"`; const A = (label, attrs, main = false, href = '') => ({ label, attrs, main, href });
  if (k.ev) return [A(t('giOpen'), k.open, true)];
  const lg = k.trip; const leaving = lg && b.stepState?.[lg.step.id] !== 'done' && now < lg.start; const run = k.run ? runningBlock() : null;
  const done = A(t('esDone'), `data-action="${run ? 'timer-stop' : 'now-done'}" ${id}`, true); const tom = A(t('tomorrow'), `data-action="behind-tmr" ${id}`);
  if (run?.focus) return [done, A(t(run.pausedAt ? 'timerResume' : 'timerPause'), `data-action="${run.pausedAt ? 'timer-resume' : 'timer-pause'}"`), A(t('sk_timer'), 'data-action="focus-open"')];
  if (leaving) return [A(t('leftNow'), `data-action="now-left" ${id} data-step="${esc(lg.step.id)}"`, true), A(t('move'), `data-action="now-move" ${id}`)];
  if (isPalestra(k.x) && !b.startedAt) return [A(t('palStart'), `data-action="pal-start" ${id}`, true), { ...done, main: false }, tom];
  if (b.kind === 'meal' && mealRecipes(b).length && recipesOf(b).length && !b.startedAt) return [A(t('vc_openRecipe'), '', true, recipeLink(recipesOf(b)[0])), { ...done, main: false }, tom];
  return [done, ...(k.run || k.appt ? [] : [A(`▶ ${planLabel(b)}`, `data-action="focus-start" ${id} aria-label="${esc(t('vc_startFocus'))}"`)]), k.now || k.run ? A(t('move'), `data-action="now-move" ${id}`) : tom];
}
export const actsHtml = (k) => acts(k).map((a) => (a.href ? `<a class="sk-b${a.main ? ' main' : ''}" href="${esc(a.href)}" target="_blank" rel="noopener">${esc(a.label)}</a>` : `<button type="button" class="sk-b${a.main ? ' main' : ''}" ${a.attrs}>${esc(a.label)}</button>`)).join('');
export const focusLine = (k) => (k.run && runningBlock()?.focus ? focusMiniHtml(runningBlock()) : '');
// the step you're on, when the thing has steps
export function stepNow(k, now = nowMinutes()) {
  if (k.ev) return ''; const ys = stepTimes(k.b); if (ys.length < 2) return '';
  const c = ys.find((y) => y.state !== 'done' && y.start <= now && now < y.end) || ys.find((y) => y.state !== 'done'); return c ? `${ys.indexOf(c) + 1}/${ys.length} · ${c.title || t(c.travel === 'there' ? 'getThere' : c.travel === 'back' ? 'comeBack' : 'steps')}` : '';
}

// ---------- the board ----------
export const things = () => once('things', () => allItems().filter((x) => !x.archived));
const rank = (x) => { const td = today(); const b = nextPlanned(x.id); return x.done ? '9' : x.due && x.due < td ? `0${x.due}` : b ? `1${b.date}${String(b.start).padStart(4, '0')}` : x.due ? `1${x.due}` : '5'; };
export const byWhen = (l) => [...l].sort((a, b) => (rank(a) < rank(b) ? -1 : 1));
export function tasksOf(k) {
  const i = k.slice(2);
  if (k[0] === 'c') return byWhen(things().filter((x) => (i ? catsOf(x)[0] === i : !catsOf(x).length)));
  if (k[0] === 'p') return fili().find((f) => f.key === k)?.steps || [];
  if (k[0] === 'n') return around(k).filter((l) => l[0] === 't').map((l) => get('tasks', l.slice(2)));
  return [];
}
const stepDone = (x) => Boolean(x.done) || outcomeOf(nextPlanned(x.id)) === 'done';
export function board() {
  return once('board', () => {
    const one = (k) => { const all = tasksOf(k); const todo = all.filter((x) => !isRoutine(x)); const open = todo.filter((x) => !stepDone(x)); return { key: k, t: nameOf(k), col: colorOf(k), st: cst(colorOf(k)), all, open, rout: all.filter((x) => isRoutine(x)), n: open.length, done: todo.length - open.length, tot: todo.length, notes: notesWith(k).length, go: `href="#/board/${encodeURIComponent(k)}"` }; };
    const ids = [...new Set([...things().map((x) => catsOf(x)[0] || ''), ...notes().map((n) => n.on?.cat || '').filter(Boolean)])];
    const cats = ids.map((i) => one(`c:${i}`)).filter((c) => c.n || c.rout.length || c.notes || c.done).sort((a, b) => Number(!a.key.slice(2)) - Number(!b.key.slice(2)) || b.n - a.n || a.t.localeCompare(b.t));
    return { cats, fili: fili().map((f) => one(f.key)), notes: notes().map((n) => ({ key: `n:${n.id}`, id: n.id, n, t: noteName(n), x: (n.title ? n.text : (n.text || '').split('\n').slice(1).join('\n')).trim(), ln: around(`n:${n.id}`), col: colorOf(`n:${n.id}`), st: cst(colorOf(`n:${n.id}`)) })) };
  });
}
export { around, colorOf, exists, fili, keyChip, nameOf, notesWith };

// ---------- the week ----------
export function week(from) {
  const td = today(); const days = Array.from({ length: 7 }, (_, i) => addDays(from, i)); prepareDays(days.filter((d) => d >= td));
  return days.map((d) => { const it = dayItems(d); const live = it.filter((k) => !k.failed); const min = live.filter((k) => !k.ev && !roomy(k.b)).reduce((n, k) => n + k.min, 0);
    return { d, it, live, min, today: d === td, past: d < td, num: parseDate(d).getDate(), s: fmtDay(d, { weekday: 'short' }).slice(0, 3), name: d === td ? t('today') : d === addDays(td, 1) ? t('tomorrow') : fmtDay(d, { weekday: 'long' }), long: fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' }) }; });
}
export const weekFrom = (date) => { const td = today(); const n = Math.round((parseDate(date) - parseDate(td)) / 864e5); return addDays(td, Math.floor(n / 7) * 7); };
export const tray = () => once('tray', () => { const td = today(); const day1 = (x) => x.due || x.onDay || ''; return trayTasks().sort((a, b) => Number(!(day1(a) && day1(a) < td)) - Number(!(day1(b) && day1(b) < td))).map((x) => taskItem(x)); });
// where the picked thing fits on a day: up to `n` starts, spread over the free stretches
export function starts(x, date, n = 6) {
  const min = (x?.minutes || 30); const out = []; const s = planSettings(); const up = (m) => Math.ceil(m / s.snap) * s.snap;
  const free = freeStretches(date).filter((g) => up(g.start) + min <= g.start + g.min);
  for (const g of free) out.push(up(g.start));
  for (let hop = 120; out.length < n && hop <= 720; hop += 120) for (const g of free) { const m = up(g.start + hop); if (out.length < n && m + min <= g.start + g.min && !out.some((o) => Math.abs(o - m) < 60)) out.push(m); }
  return out.slice(0, n).sort((a, b) => a - b);
}
export const picked = () => (ui.skPick && get('tasks', ui.skPick)) || null;
export { catName, isEvent };
