// js/skins/parts.js (v143): pieces the four styles share: a row with its tick, what's left behind, the notes, the views
// and tools at the foot of the Quadro, a category's page, the sheet that places a thing on a day.
import { esc, fmtDay, route, ui } from '../core.js';
import { t } from '../i18n.js';
import { conflictsOn } from '../model.js';
import { catNotes, filoNotes } from '../notes.js';
import { addDays, fmtDur, fmtTime, today } from '../plan.js';
import { skin } from '../skin.js';
import { curView, viewList, viewName, BUILTIN, matches } from '../views/impegni.js';
import { toFix } from '../weekpick.js';
import { around, board, colorOf, fili, ICO, keyChip, nameOf, picked, pop, starts, tasksOf, taskItem, TICK, things, tray } from './data.js';
import { cst } from '../skin.js';
import { isRoutine } from '../routines.js';
import { linkText } from '../links.js';
import { get } from '../store.js';

export const more = (id, list, n, draw) => { const all = Boolean(ui.skMore?.[id]); const cut = all ? list : list.slice(0, n); return `${cut.map(draw).join('')}${list.length > n ? `<button type="button" class="sk-more" data-action="sk-more" data-id="${id}">${esc(all ? t('sk_less') : t('sk_more', list.length - n))}</button>` : ''}`; };
export const tickBtn = (k, cls = 'sk-ck') => (k.tick ? `<button type="button" class="${cls}" ${k.tick} aria-label="${esc(`${t(k.done ? 'reset' : 'markDone')}: ${k.t}`)}"><span class="sk-bx">${k.done ? (k.failed ? '✕' : TICK) : ''}</span></button>` : `<span class="${cls} none" aria-hidden="true"><i class="sk-dot"></i></span>`);
export const row = (k) => `<div class="sk-row${k.done ? ' dn' : ''}${k.late ? ' late' : ''}${pop(k)}" style="${k.st}">${tickBtn(k)}<button type="button" class="sk-tx" ${k.open}><span class="sk-tt">${esc(k.t)}</span><small>${esc([k.h, k.meta].filter(Boolean).join(' · '))}</small></button></div>`;
export const lateRow = (k) => `<div class="sk-ln" style="${k.st}"><button type="button" class="sk-lt" ${k.open}>${esc(k.t)}<small>${esc(k.h || k.meta)}</small></button><button type="button" ${k.again}>${esc(t('sk_again'))}</button><button type="button" ${k.tick}>${esc(t('esDone'))}</button></div>`;
export const looseRow = (k) => `<div class="sk-row${pop(k)}" style="${k.st}">${tickBtn(k)}<button type="button" class="sk-tx" ${k.open}><span class="sk-tt">${esc(k.t)}</span><small>${esc(k.meta)}</small></button><button type="button" class="sk-put" ${k.again}>${esc(t('sk_place'))}</button></div>`;
export const looseHtml = (list) => (list.length ? `<section class="sk-sec"><h2>${esc(t('sk_loose'))}</h2>${more('loose', list, 5, looseRow)}</section>` : '');

// ---------- the foot of the Quadro: every view at once, and the rest of the app ----------
export function viewsHtml() {
  const count = (v) => (BUILTIN[v.id] && v.id !== 'rtn' ? '' : v.id === 'rtn' ? things().filter(isRoutine).length : things().filter((x) => matches(x, v.f || {})).length);
  const b = (act, label, n = '') => `<button type="button" class="sk-v" ${act}><span>${esc(label)}</span>${n === '' ? '' : `<b>${n}</b>`}</button>`;
  return `<section class="sk-sec sk-views"><h2>${esc(t('sk_views'))}</h2><div class="sk-vg">${viewList().map((v) => b(`data-action="sk-view" data-id="${esc(v.id)}"`, viewName(v), count(v))).join('')}</div>
    <h2>${esc(t('sk_tools'))}</h2><div class="sk-vg">${b('data-action="sk-go" data-id="#/report"', `📊 ${t('sk_report')}`)}${b('data-action="sk-go" data-id="#/settings/cats"', `🏷 ${t('sk_cats')}`)}${b('data-action="sk-go" data-id="#/settings/shops"', `📍 ${t('placesTitle')}`)}${b('data-action="sk-go" data-id="#/settings/style"', `🎨 ${t('st_change')}`)}</div></section>`;
}
export const noteRow = (n) => `<button type="button" class="sk-note" data-action="nt-edit" data-id="${esc(n.id)}" style="${n.st}"><b>${esc(n.t)}</b>${n.x ? `<small>${esc(n.x.split('\n')[0])}</small>` : ''}${n.ln.length ? `<small class="sk-nl">${esc(n.ln.slice(0, 3).map(nameOf).join(' · '))}${n.ln.length > 3 ? ` +${n.ln.length - 3}` : ''}</small>` : ''}</button>`;
export const notesSec = (list, n = 6) => `<section class="sk-sec"><div class="sk-hh"><h2>${esc(t('sk_notes'))}</h2><button type="button" class="sk-lk" data-action="nt-new">＋ ${esc(t('sk_newNote'))}</button></div>${list.length ? more('notes', list, n, noteRow) : `<p class="sk-mu">${esc(t('nt_empty'))}</p>`}</section>`;

// ---------- a category or a filo, as a page ----------
export function pageBody(k) {
  const all = tasksOf(k).map((x) => taskItem(x, { where: k[0] !== 'p' })); const rout = all.filter((y) => isRoutine(y.x)); const todo = all.filter((y) => !isRoutine(y.x));
  const open = k[0] === 'p' ? todo : todo.filter((y) => !y.done); const done = k[0] === 'p' ? [] : todo.filter((y) => y.done);
  const i = k.slice(2); const B = board(); const mine = B.notes.filter((n) => n.ln.includes(k)); const ln = around(k).filter((l) => l[0] !== 'n'); const left = todo.filter((y) => !y.done).length;
  return `<div class="sk-pg-acts">${k[0] === 'c' ? `<button type="button" class="sk-b main" data-action="sk-add" data-id="${esc(k)}">＋ ${esc(t('sk_newTask'))}</button>` : `<button type="button" class="sk-b main" data-action="sk-filo" data-id="${esc(k)}">${esc(t('sk_chain'))}</button>`}<button type="button" class="sk-b" data-action="sk-newnote" data-id="${esc(k)}">＋ ${esc(t('nt_note'))}</button>${k[0] === 'c' ? `<button type="button" class="sk-b" data-action="sk-list" data-id="${esc(i)}">${esc(t('sk_list'))}</button>` : ''}</div>
    ${mine.length ? `<section class="sk-sec sk-pn">${more('pn', mine, 4, (n) => `<button type="button" class="sk-note" data-action="nt-edit" data-id="${esc(n.id)}" style="${n.st}"><b>${esc(n.t)}</b>${n.x ? `<span class="sk-ntx">${esc(n.x)}</span>` : ''}</button>`)}</section>` : ''}
    <section class="sk-sec"><h2>${esc(left ? t('sk_open', left) : todo.length ? t('sk_allDone') : t('sk_empty'))}</h2>${more('pt', open, 20, row)}</section>
    ${rout.length ? `<section class="sk-sec"><h2>${esc(t('sk_rout'))}</h2>${more('pr', rout, 8, row)}</section>` : ''}
    ${done.length ? `<section class="sk-sec">${`<button type="button" class="sk-more" data-action="sk-more" data-id="pd">${esc(t('sk_doneList', done.length))} ${ui.skMore?.pd ? '▴' : '▾'}</button>`}${ui.skMore?.pd ? done.slice(0, 40).map(row).join('') : ''}</section>` : ''}
    ${ln.length ? `<section class="sk-sec"><h2>${esc(t('lk_to'))}</h2><div class="lkd-l">${ln.map((l) => keyChip(l)).join('')}</div></section>` : ''}
    ${k[0] === 'c' && i ? `<button type="button" class="sk-more" data-action="cat-edit" data-id="${esc(i)}">✎ ${esc(t('sk_edit'))}</button>` : ''}`;
}
export const page = (k) => `<div class="sk sk-page" style="${cst(colorOf(k))}"><a class="sk-back" href="#/board">‹ ${esc(t('sk_board'))}</a><header class="sk-h"><div><small class="sk-kind">${esc(t(`sk_kind_${k[0]}`))}</small><h1>${esc(nameOf(k))}</h1></div></header>${pageBody(k)}</div>`;

// ---------- the Planner's head and the sheet that places a thing ----------
export function planHead(title, days, sel) {
  const td = today(); const to = days[6].d; const nF = toFix(td, addDays(td, 6)).length; const nC = days.filter((d) => !d.past).reduce((n, d) => n + conflictsOn(d.d).length, 0);
  return `<header class="sk-h"><div><h1>${esc(title)}</h1></div><nav class="sk-wn"><a href="#/week/${addDays(days[0].d, -7)}" aria-label="${esc(t('sk_prevW'))}">‹</a><span>${esc(`${fmtDay(days[0].d, { day: 'numeric', month: 'short' })} – ${fmtDay(to, { day: 'numeric', month: 'short' })}`)}</span><a href="#/week/${addDays(days[0].d, 7)}" aria-label="${esc(t('sk_nextW'))}">›</a></nav></header>
    <div class="sk-tools"><button type="button" class="sk-b" data-action="sk-auto" data-id="${esc(sel)}"><span aria-hidden="true">✦</span> ${esc(t('sk_auto'))}</button><a class="sk-b" href="#/plan/${esc(sel)}">${esc(t('sk_fullPlan'))}${nF + nC ? ` <i class="sk-badge">${nF + nC}</i>` : ''}</a></div>`;
}
export const pickAttr = (k) => `data-action="sk-pick" data-id="${esc(k.id)}" aria-pressed="${ui.skPick === k.id}"`;
export function dock(days, sel) {
  const x = picked(); if (!x) return ''; const td = today(); const st = sel >= td ? starts(x, sel, 6) : [];
  return `<div class="sk-dock" role="dialog" aria-label="${esc(t('sk_pick', x.title))}"><div class="sk-dh"><b>${esc(t('sk_pick', x.title))}</b><small>${esc(fmtDur(x.minutes || 30))}</small><button type="button" class="icon" data-action="sk-pick" data-id="" aria-label="${esc(t('close'))}">✕</button></div>
    <div class="sk-dd">${days.map((d) => `<button type="button" class="${d.d === sel ? 'on' : ''}" data-action="sk-day" data-id="${d.d}" ${d.past ? 'disabled' : ''}><small>${esc(d.s)}</small><b>${d.num}</b></button>`).join('')}</div>
    <div class="sk-dt">${st.length ? st.map((m) => `<button type="button" data-action="sk-put" data-date="${sel}" data-start="${m}">${fmtTime(m)}</button>`).join('') : `<small>${esc(t('sk_full'))}</small>`}</div></div>`;
}
export const waitHead = (sub = true) => { const n = tray().length; return `<div class="sk-hh"><h2>${esc(n ? t('sk_wait') : t('sk_nowait'))}</h2>${n ? `<b class="sk-n">${n}</b>` : ''}</div>${n && sub ? `<p class="sk-mu">${esc(t('sk_waitS'))}</p>` : ''}`; };
export { ICO, linkText, route, skin, catNotes, filoNotes, get, fili, curView };
