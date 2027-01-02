// js/skins/index.js (v143): the styles of Settings → Stile. In a style the three tabs are Oggi, Quadro and Planner, each
// drawn by its own module from the same data (data.js); what isn't drawn here (Impegni and its views, the whole Planner,
// Resoconto, Settings, every sheet) is the app as it is, one tap away, in the style's colours.
import { esc, fmtDay, route, toast, ui } from '../core.js';
import { t } from '../i18n.js';
import { exists, nameOf, showCat, showFilo } from '../links.js';
import { prepareDays, behindCard } from '../views/planner.js';
import { morningReflow } from '../planning.js';
import { isDate, parseDate, today } from '../plan.js';
import { giornataHtml } from '../views/giornata.js';
import { placeItem, firstFreeStart } from '../placing.js';
import { changed, render } from '../shell.js';
import { skin } from '../skin.js';
import { get } from '../store.js';
import { leadOf } from '../model.js';
import { leaveShop } from '../views/shop.js';
import { setView, viewList } from '../views/impegni.js';
import { openNote, writeOnDay } from '../notes.js';
import { day, week, weekFrom, fili } from './data.js';
import { page } from './parts.js';
import { guess, keep, openCapture, whenSay } from './capture.js';
import { guessKeys } from '../links.js';
import * as metro from './metro.js';
import * as carte from './carte.js';
import * as orbita from './orbita.js';
import * as diario from './diario.js';

const S = { metro, carte, orbita, diario };
carte.wire(); orbita.wire();

export function skinToday() {
  const td = today(); prepareDays([td]); morningReflow(); const D = day();
  return `<div class="sk sk-oggi">${ui.reflow ? `<div class="reflow"><span>${esc(t('reflowMoved', ui.reflow.moved))}</span><button class="linkish" type="button" data-action="reflow-undo">${esc(t('undo'))}</button><button class="icon" type="button" data-action="reflow-ok" aria-label="${esc(t('close'))}">✕</button></div>` : ''}
    ${D.allDay.length ? `<div class="today-allday">${D.allDay.map((e) => `<button class="allday-chip" type="button" data-action="event" data-id="${esc(e.id)}" style="--c:${esc(e.color)}">📅 ${esc(e.title)}</button>`).join('')}</div>` : ''}
    ${S[skin()].oggi()}${D.evening ? behindCard(td) : ''}
    <section class="sk-sec sk-rest"><h2>${esc(t('sk_rest'))}</h2>${giornataHtml(td, { skip: ['brief'], closed: true, bar: false })}</section></div>`;
}
export function skinBoard() {
  const k = route().id || ''; const s = skin();
  if (k && k !== 'notes' && !exists(k)) return `<div class="sk"><a class="sk-back" href="#/board">‹ ${esc(t('sk_board'))}</a><p class="empty">${esc(t('sk_empty'))}</p></div>`;
  if (s === 'diario') return `<div class="sk sk-quadro">${diario.quadro(k)}</div>`;
  return k && k !== 'notes' ? page(k) : `<div class="sk sk-quadro">${S[s].quadro()}</div>`;
}
export const weekDate = () => { const r = route(); return r.name === 'week' && isDate(r.id) ? r.id : today(); };
export function skinWeek() { const sel = weekDate(); return `<div class="sk sk-piano">${S[skin()].piano({ days: week(weekFrom(sel)), sel })}</div>`; }
// from the parts of the app that stay as they are, the way back
export function skinBack() {
  const r = route();
  if (r.name === 'tasks' || r.name === 'shop' || r.name === 'report') return `<a class="sk-back" href="#/board">‹ ${esc(t('sk_back'))}</a>`;
  if (r.name === 'plan') return `<a class="sk-back" href="#/week${isDate(r.id) ? `/${r.id}` : ''}">‹ ${esc(t('sk_backPlan'))}</a>`;
  return '';
}

// ---------- taps ----------
// before the app's own: what's on top next (Carte), what just got done (it springs once)
export function skinPre(btn) {
  const { action, id, next } = btn.dataset;
  if (next != null) { ui.cdTop = next || null; ui.cdBack = null; }
  if (['now-done', 'behind-done', 'task-done-x', 'timer-stop'].includes(action)) { ui.skPop = id; navigator.vibrate?.(10); }
}
export function skinClick(btn) {
  const { action, id } = btn.dataset; if (!action?.startsWith('sk-')) return false;
  switch (action) {
    case 'sk-more': ui.skMore = { ...(ui.skMore || {}), [id]: !ui.skMore?.[id] }; render(); break;
    case 'sk-view': { const v = viewList().find((y) => y.id === id); if (!v) break; if (!v.shop) leaveShop(); setView(id); location.hash = '#/tasks'; break; }
    case 'sk-go': location.hash = id; break;
    case 'sk-list': showCat(id); break;
    case 'sk-filo': showFilo(id); break;
    case 'sk-add': openCapture({ keys: [id] }); break;
    case 'sk-newnote': { const f = id[0] === 'p' && fili().find((y) => y.key === id); openNote(null, f ? { steps: f.steps.map((x) => x.id), name: f.name } : id.slice(2) ? { cat: id.slice(2) } : null); break; }
    case 'sk-auto': ui.pl = { ...(ui.pl || {}), open: false }; ui.skPick = null; ui.skAuto = true; location.hash = `#/plan/${id}`; break;
    case 'sk-pick': ui.skPick = id && ui.skPick !== id ? id : null; render(); break;
    case 'sk-day': case 'sk-full': if (action === 'sk-full') { location.hash = `#/plan/${id}`; ui.view = 'day'; break; } location.hash = `#/week/${id}`; break;
    case 'sk-put': { const x = get('tasks', ui.skPick); ui.skPick = null; if (x) { navigator.vibrate?.(10); placeItem(x, btn.dataset.date, Math.max(0, Number(btn.dataset.start) - leadOf(x))); } render(); break; }
    case 'sk-drop': { const x = get('tasks', ui.skPick); if (!x) break; if (id < today()) { toast(t('pastDay')); break; } ui.skPick = null; navigator.vibrate?.(10); placeItem(x, id, firstFreeStart(x, id)); render(); break; }
    case 'sk-flip': ui.cdBack = ui.cdBack === id ? null : id; render(); break;
    case 'sk-top': render(); window.scrollTo({ top: 0, behavior: 'smooth' }); break;
    case 'sk-cur': if (Date.now() - (ui.obHold || 0) < 200) break; ui.obCur = id; render(); break;
    case 'sk-foc': ui.obFoc = ui.obFoc === id ? '' : id; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); break;
    default: return false;
  }
  return true;
}
// Diario's writing line: a task if it reads like one, else it stays on today's page
export function skinWrite(form) {
  const v = form.w.value.trim(); if (!v) return; const g = guess(v); form.w.value = '';
  if (g.kind === 't') keep(g, guessKeys(v, 'cn', 2)); else { writeOnDay(today(), v, t('dr_page', fmtDay(today(), { day: 'numeric', month: 'long' }))); changed(); }
  document.getElementById('sk-w')?.focus();
}
export function skinTyping(el) { const g = guess(el.value); const s = document.getElementById('sk-ws'); if (s) s.textContent = !g.v ? t('dr_writeS') : g.kind === 't' ? `${t('dr_enterT')} · ${whenSay(g)}` : t('dr_enterN'); }

// after each drawing: Orbita's map glides from where each thing was
let was = new Map();
export function skinDrawn() {
  if (ui.skAuto && route().name === 'plan') { ui.skAuto = false; setTimeout(() => document.querySelector('.plan-dock [data-action=pl-open], .pane [data-action=pl-open]')?.click(), 0); }
  ui.skPop = null; const now = new Map(); const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  for (const el of document.querySelectorAll('[data-nd]')) { const x = el.offsetLeft; const y = el.offsetTop; now.set(el.dataset.nd, [x, y]); const o = was.get(el.dataset.nd); if (calm || !was.size) continue; if (!o) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420 }); else if (o[0] !== x || o[1] !== y) el.animate([{ transform: `translate(${o[0] - x}px,${o[1] - y}px)` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.3,.8,.3,1)' }); }
  was = now;
}
export { openCapture, parseDate, nameOf };
