// (v136) The Android app's own reminders and Home-screen widget. Android can't look inside this app while it's closed,
// so after every change it gets a small copy of what it needs: the reminders of the next two weeks and the list of each
// day of the next week (snapshot()). What you tap there while the app is closed (Fatto on a notification, a tick on the
// widget) waits in a list on the phone and is applied here at the next start or as soon as the app is back (drain()).
// Android side: apk/android/…/Snapshot.java, Reminders.java, TodayWidget.java, PhonePlugin.java.
import { catColor, catName, esc, fmtDay, hint, modal, relDay, small, toast } from './core.js';
import { openBlock } from './editors.js';
import { openPlus } from './plus.js';
import { gcalReady, legMinutes, remindMinutes } from './gcal.js';
import { t } from './i18n.js';
import { isEvent } from './kinds.js';
import { blocksOn, blockTimeText, eventsOn, legTimes, openTasks, outcomeOf, planBusy, plannedTaskIds, setOutcome, setTaskDone, timedEventsOn } from './model.js';
import { startFocus } from './focus.js';
import { moveBlockTo } from './placing.js';
import { autoHoursFor } from './planning.js';
import { addDays, fmtTime, freeSlot, nowMinutes, today, weekday } from './plan.js';
import { changed, render } from './shell.js';
import { get, live, onChange, saveSettings, state, upsert } from './store.js';
import { runningBlock, stopTimer } from './timer.js';
import { openTaskView, openView } from './viewcard.js';
import { remindDefault, remindLabel, remindOn, REMINDS } from './views/settings.js';
import { openWeekGrid } from './weekgrid.js';
import { openModal } from './widgets.js';

export const phone = () => (window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.Phone) || null;
const cfg = () => get('config', 'reminders')?.value || {};
// Reminders come from one place only, or each would arrive twice: this app on the phone, or Google Calendar.
export const remindByApp = () => cfg().via === 'app';
const setVia = (via) => upsert('config', { id: 'reminders', value: { ...cfg(), via } });

// ---------- what Android gets ----------
const DAYS = 14; const WIDGET_DAYS = 7;
const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#22686c');
// A minute count that may fall on another day (a reminder the day before, or before midnight).
const at = (date, min) => { const d = Math.floor(min / 1440); return { date: addDays(date, d), min: min - d * 1440 }; };

function reminders(td) {
  if (!state.settings.phoneRemind || !remindByApp()) return [];
  const out = []; const last = addDays(td, DAYS);
  for (const b of live('blocks')) {
    if (b.start == null || !b.date || b.date < td || b.date > last || b.startedAt) continue;
    const x = b.taskId ? get('tasks', b.taskId) : null;
    const leg = Math.max(0, legMinutes(b, x)); const m = remindMinutes(b, x, leg, cfg());
    if (m < 0) continue; // none wanted, or already done
    out.push({
      id: `b:${b.id}`, ...at(b.date, b.start - m), start: { date: b.date, min: b.start },
      title: leg ? `${t('leaveAt', fmtTime(b.start))} · ${b.title}` : b.title,
      text: [m >= 1440 ? relDayAt(b.date) : '', blockTimeText(b), x?.place ? `📍 ${x.place.split(',')[0]}` : b.category ? catName(get('categories', b.category)) : ''].filter(Boolean).join(' · '),
      snooze: !isEvent(x), // an appointment has its own time: it isn't yours to push back
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.min - b.min)).slice(0, 300);
}
const relDayAt = (d) => fmtDay(d, { weekday: 'long', day: 'numeric', month: 'long' });

function dayRows(d, td) {
  const rows = [];
  for (const e of eventsOn(d).filter((q) => q.allDay && !q.skipped)) rows.push({ id: '', title: e.title, sub: e.calendar || '', time: '', color: hex(e.color), done: false, tick: false });
  const items = [...blocksOn(d).filter((b) => b.start != null && (b.kind !== 'prep' || !b.parentId)), ...timedEventsOn(d).filter((e) => !e.skipped)].sort((a, b) => a.start - b.start);
  for (const b of items) {
    if (b.isEvent) { rows.push({ id: '', title: b.title, sub: b.calendar || '', time: fmtTime(b.start), color: hex(b.color), done: false, tick: false }); continue; }
    const st = outcomeOf(b); const lg = legTimes(b); const x = b.taskId ? get('tasks', b.taskId) : null;
    rows.push({
      id: `b:${b.id}`, title: b.title, time: fmtTime(b.start), color: hex(catColor(b.category)), done: Boolean(st), tick: st !== 'failed',
      sub: st === 'failed' ? t('couldnt') : lg && lg.trip > 0 ? `${t('leaveAt', fmtTime(lg.leave))} · ${t('startWord')} ${fmtTime(lg.start)}` : [x?.filo || catName(get('categories', b.category)), x?.place ? x.place.split(',')[0] : ''].filter(Boolean).join(' · '),
    });
  }
  // What's due and not on the plan: today only, because later days may still get it planned.
  if (d === td) {
    const planned = plannedTaskIds();
    for (const x of openTasks().filter((q) => q.due && q.due <= addDays(td, 6) && !planned.has(q.id) && !q.travelRole).sort((a, b) => (a.due < b.due ? -1 : 1)).slice(0, 5)) {
      rows.push({ id: `t:${x.id}`, title: x.title, sub: t(x.due < td ? 'dueLate' : 'dueOn', relDay(x.due)), time: '', color: hex(catColor(x.category)), done: false, tick: true });
    }
  }
  return rows;
}

export function snapshot() {
  const td = today(); const days = {};
  for (let i = 0; i < WIDGET_DAYS; i++) { const d = addDays(td, i); days[d] = { name: fmtDay(d), rows: dayRows(d, td) }; }
  return {
    v: 1, reminders: reminders(td), days,
    words: { done: t('esDone'), start: t('ph_start'), snooze: t('ph_snooze'), channel: t('remindDefault'), today: t('today'), count: t('ox_doneOf', '{d}', '{n}'), add: t('ph_add'), empty: t('emptyDay'), more: t('ph_more', '{n}'), old: t('ph_old') },
  };
}

let sent = ''; let timer = null;
function publish() {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const p = phone(); if (!p) return;
    const data = JSON.stringify(snapshot());
    if (data === sent) return;
    try { await p.set({ data }); sent = data; } catch { /* tried again at the next change */ }
  }, 600);
}

// ---------- what comes back ----------
export function applyTap({ act, id = '', date = today() }) {
  const kind = id.slice(0, 2); const key = id.slice(2);
  const b = kind === 'b:' ? get('blocks', key) : null; const x = kind === 't:' ? get('tasks', key) : null;
  if (act === 'add') { openPlus(); return; }
  if (act === 'done' || act === 'undone') {
    const on = act === 'done';
    if (b && runningBlock()?.id === b.id && on) stopTimer(b, { done: true });
    else if (b && (outcomeOf(b) === 'done') !== on) setOutcome(b, on ? 'done' : null);
    else if (x && Boolean(x.done) !== on) setTaskDone(x, on, date);
    return;
  }
  if (act === 'start' && b) { if (!outcomeOf(b)) { location.hash = '#/today'; startFocus(b); } return; }
  if (act === 'snooze' && b) { openSnooze(b.id); return; }
  if (act === 'open') { if (b) openView(b); else if (x) openTaskView(x); else location.hash = '#/today'; }
}
let draining = false;
async function drain() {
  const p = phone(); if (!p || draining) return;
  draining = true;
  try {
    const items = (await p.take())?.items || [];
    // Ticks first; then only the last thing you asked to open.
    const ticks = items.filter((i) => i.act === 'done' || i.act === 'undone'); const other = items.filter((i) => !ticks.includes(i)).at(-1);
    for (const i of ticks) applyTap(i);
    if (ticks.length) changed();
    if (other) { if (modal.open) modal.close(); applyTap(other); if (other.act === 'start') changed(); else if (!modal.open) render(); }
  } catch { /* an older APK */ }
  draining = false;
  publish();
}

// ---------- Posticipa ----------
// Each choice is a free place on the plan, so what you push back doesn't land on something else.
export function snoozeChoices(b) {
  const td = today(); const now = Math.ceil(nowMinutes() / 5) * 5; const len = b.minutes || 30;
  const base = b.date === td ? Math.max(b.start, now) : now;
  const free = (d, from, to) => freeSlot(planBusy(d, (y) => y.id !== b.id), len, { from, dayStart: from, dayEnd: to, snap: 5 });
  const out = [];
  const add = (k, d, from, to = 1440) => { if (from + len > to) return; const s = free(d, from, to); if (s != null && s + len <= to && !out.some((o) => o.date === d && o.start === s)) out.push({ k, date: d, start: s }); };
  add('30', td, base + 30); add('60', td, base + 60);
  if (base < 1080) add('eve', td, 1080);
  const tom = addDays(td, 1); const mon = addDays(td, ((8 - weekday(td)) % 7) || 7);
  for (const [k, d] of [['tom', tom], ['mon', mon]]) { if (k === 'mon' && d === tom) continue; const [h0, h1] = autoHoursFor(d); add(k, d, h0, h1); }
  return out;
}
export function openSnooze(id) {
  const b = get('blocks', id); if (!b) return;
  if (outcomeOf(b)) { openView(b); return; }
  const list = snoozeChoices(b);
  openModal(`<h2>${esc(t('ph_snooze'))}</h2><p class="hint">${esc(b.title)} · ${esc(t('ph_snoozeSub'))}</p>
    <div class="choose ph-sn">${list.map((o, i) => `<button class="btn choose-opt" value="s:${i}"><b>${esc(t(`ph_s_${o.k}`))}</b><small>${esc(o.date === today() ? fmtTime(o.start) : `${fmtDay(o.date, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(o.start)}`)}</small></button>`).join('')}
    <button class="btn choose-opt" value="pick"><b>${esc(t('ph_s_pick'))}</b></button></div>
    <div class="button-row"><button class="btn ghost" value="cancel">${esc(t('cancel'))}</button></div>`, (form, action) => {
    if (action.startsWith('s:')) { const o = list[Number(action.slice(2))]; moveBlockTo(id, o.date, o.start); return; }
    const cur = get('blocks', id); const x = cur && get('tasks', cur.taskId);
    // after this sheet has closed
    setTimeout(() => { if (x) openWeekGrid(x, { block: cur, onClose: () => { modal.close(); render(); } }); else if (cur) openBlock(cur); }, 0);
  }, { cls: 'sheet choose-sheet' });
}

// ---------- settings ----------
export const remindSettingsHtml = () => `
  <label>🔔 ${esc(t('remindDefault'))}<select id="remind-default">${REMINDS.map((m) => `<option value="${m}" ${m === remindDefault() ? 'selected' : ''}>${esc(remindLabel(m))}</option>`).join('')}</select>
    ${small('remindHint')}</label>
  <div class="rm-kinds" role="group" aria-label="${esc(t('remindKinds'))}">${['leave', 'appt', 'rest'].map((k) => `<label class="check"><input type="checkbox" data-remind="${k}" ${remindOn(k) ? 'checked' : ''}> ${esc(t(`remind_${k}`))}</label>`).join('')}</div>`;
export const phoneSettingsHtml = () => { const on = Boolean(state.settings.phoneRemind) && remindByApp(); return `<div class="card">
  <label class="check"><input type="checkbox" id="phone-remind" ${on ? 'checked' : ''}> ${esc(t('ph_on'))}</label>
  ${hint('ph_onHint')}
  ${on ? remindSettingsHtml() : ''}</div>
  <div class="card"><h2>${esc(t('ph_widget'))}</h2>${hint('ph_widgetHint')}
  <div class="button-row"><button class="btn small" type="button" data-action="phone-widget">${esc(t('ph_widgetAdd'))}</button></div></div>`; };

export async function setPhoneReminders(on) {
  if (on) {
    let r = null; try { r = await phone()?.allow(); } catch { /* no answer: same as no */ }
    if (!r?.allowed) { toast(t('ph_denied'), 6000); return false; }
  }
  await saveSettings({ phoneRemind: on });
  setVia(on ? 'app' : 'gcal');
  changed();
  if (on) toast(t(gcalReady() || get('gcal', 'status') ? 'ph_nowOnG' : 'ph_nowOn'), 5000);
  return on;
}
export async function remindByGoogle() { await saveSettings({ phoneRemind: false }); setVia('gcal'); changed(); }
export async function addWidget() {
  let r = null; try { r = await phone()?.pinWidget(); } catch { /* same as not offered */ }
  if (!r?.asked) toast(t('ph_widgetHow'), 7000);
}

// At the end of boot().
export function startPhone() {
  const p = phone(); if (!p) return;
  try { p.addListener('tap', drain); } catch { /* the list is also read below */ }
  onChange((kind) => { if (kind !== 'meta') publish(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') drain(); });
  drain();
  // Asked once; after that it's in Settings.
  if (!state.settings.phoneAsked) {
    saveSettings({ phoneAsked: true });
    if (!state.settings.phoneRemind) setTimeout(() => toast(t('ph_ask'), 20000, [{ label: t('ph_askYes'), run: () => setPhoneReminders(true) }]), 1500);
  }
}
