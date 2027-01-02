// js/skins/diario.js (v143): a page a day you can write on, a notebook with its tabs, the week as a spread.
import { esc, fmtDay, ui } from '../core.js';
import { t } from '../i18n.js';
import { linkText } from '../links.js';
import { dayNoteId, noteById, noteName } from '../notes.js';
import { addDays, fmtDur, fmtTime } from '../plan.js';
import { outcomeOf, blocksOn } from '../model.js';
import { cst } from '../skin.js';
import { weekStart } from '../views/planner.js';
import { actsHtml, board, colorOf, day, focusLine, nameOf, picked, pop, stepNow, tray, whenText } from './data.js';
import { dock, lateRow, looseHtml, more, notesSec, pageBody, pickAttr, planHead, tickBtn, viewsHtml, waitHead } from './parts.js';

const entry = (k, nx, now) => `<div class="dr-en${k.done ? ' dn' : ''}${nx ? ' nx' : ''}${pop(k)}" style="${k.st}"><span class="dr-h">${esc(k.h)}</span>${tickBtn(k)}<button type="button" class="sk-tx" ${k.open}><span class="sk-tt">${esc(k.t)}</span>${nx ? '' : k.done ? '' : `<small>${esc(k.meta)}</small>`}</button></div>${nx ? `<div class="dr-nx"><small>${esc([k.meta, stepNow(k, now)].filter(Boolean).join(' · '))}</small>${focusLine(k)}<div class="sk-acts">${actsHtml(k)}</div></div>` : ''}${!k.done && (k.text || k.notes.length) ? `<p class="dr-ex">${k.text ? linkText(k.text.length > 220 ? `${k.text.slice(0, 216)}…` : k.text) : ''}${k.notes.length ? ` ${k.notes.slice(0, 3).map((n) => `<button type="button" class="il" data-lk="n:${esc(n.id)}" style="--lc:var(--accent)">${esc(noteName(n))}</button>`).join(' ')}` : ''}</p>` : ''}`;
export function oggi() {
  const D = day(); const ws = weekStart(D.td); const list = D.all.filter((k) => !k.late); const page = noteById(dayNoteId(D.td)); const fold = D.past.length > 5 && !ui.skMore?.past; let lined = false;
  const now = (k) => { if (lined) return ''; lined = true; return `<div class="dr-now"><span>${fmtTime(D.now)}</span><b>${esc(k ? whenText(k, D.now) : '')}</b></div>`; };
  const ink = (d) => { const b = blocksOn(d).filter((y) => !y.stepId); return b.length ? Math.round((b.filter((y) => outcomeOf(y) === 'done').length / b.length) * 100) : 0; };
  const rows = list.filter((k) => !(fold && k.done)).map((k) => `${k.e > D.now && !k.done ? now(k === D.next ? k : null) : ''}${entry(k, k === D.next, D.now)}`).join('');
  return `<div class="dr-pg"><header class="sk-h"><div><h1>${esc(fmtDay(D.td, { weekday: 'long', day: 'numeric', month: 'long' }))}</h1></div></header>
    <nav class="dr-wk" aria-label="${esc(t('thisWeek'))}">${Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d) => `<a class="${d === D.td ? 'on' : ''}" href="#/week/${d}" aria-label="${esc(fmtDay(d))}"><i style="--h:${ink(d)}%"></i>${esc(fmtDay(d, { weekday: 'short' }).slice(0, 3))}</a>`).join('')}</nav>
    ${D.late.length ? `<section class="dr-car"><b>${esc(t('sk_lateT'))}</b>${more('late', D.late, 3, lateRow)}</section>` : ''}
    ${fold ? `<button type="button" class="sk-more" data-action="sk-more" data-id="past">✓ ${esc(t('sk_nDone', D.past.length))}</button>` : ''}${rows || (D.all.length ? '' : `<p class="sk-mu">${esc(t('nothingToday'))}</p>`)}${list.length ? now(null) : ''}
    ${D.full ? `<span class="dr-stmp">${esc(t('dr_full'))}</span>` : ''}${looseHtml(D.loose)}
    <section class="dr-jr">${page ? `<div data-lines>${(page.text || '').split('\n').filter(Boolean).map((l) => `<p>${linkText(l.replace(/^\s*[-*•]\s+/, '– '))}</p>`).join('')}</div><button type="button" class="sk-lk" data-action="nt-edit" data-id="${esc(page.id)}">✎ ${esc(t('edit'))}</button>` : ''}
      <form id="sk-write" autocomplete="off"><input id="sk-w" name="w" placeholder="${esc(t('dr_write'))}" aria-label="${esc(t('dr_write'))}" autocapitalize="sentences" enterkeyhint="done"><small id="sk-ws">${esc(t('dr_writeS'))}</small></form></section></div>`;
}
const tabs = (sel, B) => `<nav class="dr-tbs" aria-label="${esc(t('dr_book'))}"><a class="${sel === '' ? 'on' : ''}" style="--c:var(--accent);--ci:var(--accent-ink)" href="#/board">${esc(t('ob_all'))}</a>${B.cats.slice(0, 8).map((c) => `<a class="${sel === c.key ? 'on' : ''}" style="${c.st}" ${c.go}>${esc(c.t)}</a>`).join('')}<a class="${sel === 'notes' ? 'on' : ''}" style="--c:var(--muted);--ci:var(--surface)" href="#/board/notes">${esc(t('sk_notes'))}</a></nav>`;
const mini = (c) => `<a class="dr-mp" style="${c.st}" ${c.go}><b><span>${esc(c.t)}</span><i>${c.n}</i></b>${c.open.slice(0, 3).map((x) => `<small>${esc(x.title)}</small>`).join('') || `<small>${esc(t('sk_allDone'))}</small>`}<span class="dr-pb"><i style="width:${c.tot ? Math.round((c.done / c.tot) * 100) : 0}%"></i></span></a>`;
export function quadro(k = '') {
  const B = board();
  const body = k === 'notes' ? `<header class="sk-h"><div><h1>${esc(t('sk_notes'))}</h1></div></header>${notesSec(B.notes, 40)}`
    : k ? `<header class="sk-h"><div><small class="sk-kind">${esc(t(`sk_kind_${k[0]}`))}</small><h1>${esc(nameOf(k))}</h1></div></header>${pageBody(k)}`
      : `<header class="sk-h"><div><h1>${esc(t('dr_book'))}</h1></div></header><div class="dr-g2">${[...B.cats, ...B.fili].map(mini).join('')}</div>${notesSec(B.notes, 5)}${viewsHtml()}`;
  return `<div class="dr-bk" ${k && k !== 'notes' ? `style="${cst(colorOf(k))}"` : ''}><div class="dr-bm">${body}</div>${tabs(k, B)}</div>`;
}
export function piano({ days, sel }) {
  const x = picked(); const T = tray();
  const d1 = (y) => `<button type="button" class="dr-dy${x && !y.past ? ' can' : ''}${y.past ? ' past' : ''}${y.d === sel ? ' pk' : ''}" ${x ? `data-action="sk-drop" data-id="${y.d}"` : `data-action="sk-full" data-id="${y.d}"`} aria-label="${esc(y.long)}"><b>${esc(y.today ? t('today') : fmtDay(y.d, { weekday: 'long' }))}<i>${y.num}</i></b>${y.live.slice(0, 6).map((k) => `<small class="${k.done ? 'dn' : ''}" style="${k.st}"><i>${esc(k.h)}</i><span>${esc(k.t)}</span></small>`).join('')}${y.live.length > 6 ? `<small class="m">+${y.live.length - 6}</small>` : ''}${y.live.length ? '' : `<small class="m">${esc(t('sk_free'))}</small>`}</button>`;
  return `${planHead(t('sk_week'), days, sel)}<div class="dr-spr">${days.map(d1).join('')}<div class="dr-dy w"><b>${esc(t('sk_wait'))}<i>${T.length}</i></b><small class="m">${esc(T.length ? t('sk_waitS') : t('sk_nowait'))}</small></div></div>
    <section class="sk-sec">${T.length ? `<h2>${esc(t('sk_wait'))}</h2>` : waitHead()}${more('tray', T, 10, (k) => `<button type="button" class="dr-pr${ui.skPick === k.id ? ' sel' : ''}" style="${k.st}" ${pickAttr(k)}><i class="sk-dot"></i><span>${esc(k.t)}</span><small>${esc([k.late ? k.meta.split(' · ')[0] : '', fmtDur(k.min)].filter(Boolean).join(' · '))}</small></button>`)}</section>${dock(days, sel)}`;
}
