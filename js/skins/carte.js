// js/skins/carte.js (v143): one card at a time. Drag it right: done; left: tomorrow; «Gira» for what you wrote on it.
import { esc, ui } from '../core.js';
import { t } from '../i18n.js';
import { linkText } from '../links.js';
import { fmtDur } from '../plan.js';
import { acts, around, board, day, focusLine, keyChip, picked, pop, tray, whenText } from './data.js';
import { dock, more, pickAttr, planHead, row, viewsHtml, waitHead } from './parts.js';
import { noteName } from '../notes.js';

const big = (k) => (k.h ? k.h : k.late ? '!' : '·');
const nextIn = (o, k) => { const i = o.indexOf(k); return o[i + 1]?.id || ''; };
export function oggi() {
  const D = day(); const base = [D.next, ...D.rest, ...D.loose, ...D.late].filter(Boolean); const i = Math.max(0, base.findIndex((k) => k.id === ui.cdTop)); const o = [...base.slice(i), ...base.slice(0, i)];
  const [k, k2, k3] = o; const nx = k ? nextIn(o, k) : ''; const back = k && ui.cdBack === k.id; const nn = esc(nx);
  const A = k ? (k.task ? [{ label: t('esDone'), attrs: k.tick, main: true }] : acts(k, D.now)) : []; const fin = A.find((a) => a.main) || A[0]; const extra = k && !k.task ? A.filter((a) => a !== fin && !/behind-tmr/.test(a.attrs)) : [];
  const why = k ? (k.late ? t('cd_behind') : k === D.next ? `${t(k.s > D.now ? 'cd_next' : 'cd_turn')} · ${whenText(k, D.now)}` : k.task ? t('cd_any') : t('cd_after')) : '';
  const ln = k?.key ? around(k.key).filter((l) => l[0] !== 'c') : []; const text = k ? k.text || (Array.isArray(k.notes) && k.notes[0] ? `${noteName(k.notes[0])}\n${(k.notes[0].text || '').slice(0, 180)}` : '') : '';
  const top = k ? `<div class="cd tp${back ? ' bk' : ''}" style="${k.st}" data-swipe><div class="cd-in">${back ? `<div class="cd-r"><b>${esc(k.t)}</b><button type="button" class="cd-p" data-action="sk-flip" data-id="${esc(k.id)}">${esc(t('cd_flip'))}</button></div><p class="cd-x">${text ? linkText(text) : esc(t('cd_noNote'))}</p><div class="lkd-l">${ln.map((l) => keyChip(l)).join('')}<button type="button" class="lkd-add" ${k.open}>✎ ${esc(t('cd_write'))}</button></div>`
    : `<div class="cd-r"><span class="cd-h">${esc(big(k))}</span><button type="button" class="cd-p" data-action="sk-flip" data-id="${esc(k.id)}">${esc(t('cd_flip'))}</button></div><span class="cd-w">${esc(why)}</span><button type="button" class="cd-t" ${k.open}>${esc(k.t)}</button><span class="cd-m">${esc(k.meta)}</span>${focusLine(k)}${extra.length ? `<div class="cd-e">${extra.map((a) => (a.href ? `<a class="cd-p" href="${esc(a.href)}" target="_blank" rel="noopener">${esc(a.label)}</a>` : `<button type="button" class="cd-p" ${a.attrs}>${esc(a.label)}</button>`)).join('')}</div>` : ''}`}</div></div>`
    : `<div class="cd end"><div class="cd-in"><span class="cd-h">${D.n || ''}</span><span class="cd-t">${esc(t(D.all.length || D.tot ? 'cd_end' : 'nothingToday'))}</span></div></div>`;
  const under = (q, c) => (q ? `<div class="cd ${c}" style="${q.st}" aria-hidden="true"><div class="cd-in"><span class="cd-h">${esc(big(q))}</span><span class="cd-t">${esc(q.t)}</span></div></div>` : '');
  const btn = (a, label, c, d = '') => `<button type="button" class="sk-b ${c}" ${a} data-next="${nn}" ${d}>${esc(label)}</button>`;
  return `<header class="sk-h"><div><h1>${esc(t('today'))}</h1></div><small>${esc(t('sk_doneOf', D.n, D.tot))}</small></header>
    <div class="cd-tab">${under(k3, 'u2')}${under(k2, 'u1')}${top}</div>
    ${k ? `<div class="cd-act">${btn('data-action="sk-top"', t('cd_later'), '', o.length < 2 ? 'disabled' : '')}${k.ev ? btn(k.open, t('giOpen'), 'main') : fin.href ? `<a class="sk-b main" href="${esc(fin.href)}" target="_blank" rel="noopener">${esc(fin.label)}</a>` : btn(fin.attrs, fin.label, 'main', /now-done|behind-done|task-done-x/.test(fin.attrs) ? 'data-sw="r"' : '')}${btn(k.ev ? 'disabled' : k.tom, t('tomorrow'), '', k.ev ? '' : 'data-sw="l"')}</div><p class="sk-mu cd-hint">${esc(t('cd_swipe'))}</p>` : ''}
    <div class="cd-pips">${[...D.late, ...D.all.filter((q) => !q.late), ...D.loose].map((q) => `<button type="button" class="cd-pip${q.done ? ' dn' : ''}${q.late ? ' late' : ''}${q === k ? ' cur' : ''}${pop(q)}" style="${q.st}" aria-label="${esc(`${q.h} ${q.t}`)}" ${q.done ? q.open : `data-action="sk-top" data-next="${esc(q.id)}"`}><span>${esc(q.h || '·')}</span><span>${q.done ? (q.failed ? '✕' : '✓') : q.late ? '!' : ''}</span></button>`).join('')}</div>`;
}
const deck = (c) => `<a class="cd-dk" style="${c.st}" ${c.go}><i></i><i></i><span class="cd-dn"><b>${esc(c.t)}</b><small>${esc(c.key[0] === 'p' ? t('sk_doneOf', c.done, c.tot) : c.open[0]?.title || t('sk_allDone'))}</small><span>${c.n}</span></span></a>`;
export function quadro() {
  const B = board();
  return `<header class="sk-h"><div><h1>${esc(t('cd_decks'))}</h1></div></header><div class="cd-grd">${[...B.cats, ...B.fili].map(deck).join('')}</div>
    <section class="sk-sec"><div class="sk-hh"><h2>${esc(t('sk_notes'))}</h2><button type="button" class="sk-lk" data-action="nt-new">＋ ${esc(t('sk_newNote'))}</button></div>${B.notes.length ? `<div class="cd-ng">${more('notes', B.notes, 8, (n) => `<button type="button" class="cd-nc" data-action="nt-edit" data-id="${esc(n.id)}" style="${n.st}"><b>${esc(n.t)}</b><small>${esc(n.x.split('\n')[0])}</small></button>`)}</div>` : `<p class="sk-mu">${esc(t('nt_empty'))}</p>`}</section>${viewsHtml()}`;
}
export function piano({ days, sel }) {
  const x = picked(); const d = days.find((y) => y.d === sel) || days[0]; const T = tray(); const top = Math.max(360, ...days.map((y) => y.live.reduce((n, k) => n + Math.max(30, k.min), 0)));
  return `${planHead(t('sk_week'), days, sel)}<div class="cd-sky">${days.map((y) => `<button type="button" class="cd-co${x && !y.past ? ' can' : ''}${y.d === sel ? ' pk' : ''}${y.past ? ' past' : ''}" data-action="${x ? 'sk-drop' : 'sk-day'}" data-id="${y.d}" aria-label="${esc(y.long)}"><span class="cd-cs">${y.live.map((k) => `<span class="cd-bl${k.done ? ' dn' : ''}" style="${k.st};height:${((Math.max(30, k.min) / top) * 100).toFixed(1)}%">${esc(k.h)}</span>`).join('')}</span><span class="cd-dd"><b>${y.num}</b>${esc(y.s)}</span></button>`).join('')}</div>
    <section class="sk-sec"><div class="sk-hh"><h2>${esc(d.long)}</h2>${d.min ? `<small class="sk-mu">${esc(fmtDur(d.min))}</small>` : ''}</div>${d.it.length ? d.it.map(row).join('') : `<p class="sk-mu">${esc(t('sk_freeDay'))}</p>`}</section>
    <section class="sk-sec">${T.length ? `<h2>${esc(t('cd_hand', T.length))}</h2><p class="sk-mu">${esc(t('sk_waitS'))}</p>` : waitHead()}<div class="cd-hand">${more('tray', T, 12, (k) => `<button type="button" class="cd-hc${ui.skPick === k.id ? ' sel' : ''}${k.late ? ' late' : ''}" style="${k.st}" ${pickAttr(k)}><span>${esc(k.t)}</span><small>${esc(fmtDur(k.min))}</small></button>`)}</div></section>${dock(days, sel)}`;
}
// the drag: right is done, left is tomorrow
export function wire() {
  let d = null; let hold = 0;
  document.addEventListener('click', (e) => { if (Date.now() < hold && e.target.closest?.('[data-swipe]')) { e.preventDefault(); e.stopPropagation(); } }, true); // the tap a drag ends with
  document.addEventListener('pointerdown', (e) => { const c = e.target.closest?.('[data-swipe]'); if (!c || e.button > 0) return; d = { c, x: e.clientX, y: e.clientY, on: false, id: e.pointerId }; });
  document.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return; const dx = e.clientX - d.x;
    if (!d.on) { if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - d.y)) return; d.on = true; ui.dragging = true; try { d.c.setPointerCapture(e.pointerId); } catch { /* gone */ } d.c.classList.add('drag'); }
    d.c.style.transform = `translateX(${dx}px) rotate(${(dx / 18).toFixed(1)}deg)`; d.c.dataset.to = dx > 80 ? 'r' : dx < -80 ? 'l' : '';
  });
  const end = (e) => {
    if (!d || e.pointerId !== d.id) return; const { c, on } = d; d = null; if (!on) return; ui.dragging = false; c.classList.remove('drag');
    hold = Date.now() + 120;
    const b = e.type === 'pointerup' && c.dataset.to ? document.querySelector(`.cd-act [data-sw="${c.dataset.to}"]`) : null;
    if (!b) { c.style.transform = ''; c.dataset.to = ''; return; }
    c.style.transform = `translateX(${c.dataset.to === 'r' ? 130 : -130}%) rotate(${c.dataset.to === 'r' ? 20 : -20}deg)`; navigator.vibrate?.(12); setTimeout(() => { b.click(); if (c.isConnected) { c.style.transform = ''; c.dataset.to = ''; } }, 140);
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
}
