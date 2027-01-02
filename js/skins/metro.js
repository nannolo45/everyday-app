// js/skins/metro.js (v143): the day as a metro line, the categories as a network, the Planner as a departures board.
import { esc, fmtDay, ui } from '../core.js';
import { t } from '../i18n.js';
import { fmtTime } from '../plan.js';
import { actsHtml, board, catName, day, focusLine, picked, pop, starts, stepNow, tray, whenText } from './data.js';
import { dock, lateRow, looseHtml, more, notesSec, pickAttr, planHead, tickBtn, viewsHtml, waitHead } from './parts.js';
import { get } from '../store.js';

const stop = (k) => `<div class="mt-stp${k.done ? ' dn' : ''}${pop(k)}" style="${k.st}"><span class="mt-h">${esc(k.h)}</span><span class="mt-trk">${tickBtn(k, 'mt-stop')}</span><button type="button" class="sk-tx" ${k.open}><span class="sk-tt">${esc(k.t)}</span><small>${esc(k.meta)}</small></button></div>`;
export function oggi() {
  const D = day(); const n = D.next; const fold = D.past.length > 3 && !ui.skMore?.past;
  const sign = n ? `<section class="mt-sign" style="${n.st}"><div class="mt-k"><span>${esc(t(n.now || n.run ? 'mt_now' : 'mt_next'))}</span><span>${esc(whenText(n, D.now))}</span></div><button type="button" class="mt-n" ${n.open}>${esc(n.t)}</button><small>${esc([`${n.h}–${fmtTime(n.e)}`, n.meta].join(' · '))}</small>${stepNow(n) ? `<small class="mt-step">${esc(stepNow(n))}</small>` : ''}${focusLine(n)}<div class="sk-acts">${actsHtml(n)}</div></section>`
    : `<section class="mt-sign end"><div class="mt-k"><span>${esc(t('mt_end'))}</span><span>${D.tot ? esc(t('sk_doneOf', D.n, D.tot)) : ''}</span></div><div class="mt-n">${esc(t(D.all.length ? 'dayDone' : 'nothingToday'))}</div></section>`;
  return `<header class="sk-h"><div><h1>${esc(t('today'))}</h1></div><small>${esc(fmtDay(D.td, { weekday: 'long', day: 'numeric', month: 'long' }))}</small></header>${sign}
    ${D.late.length ? `<section class="mt-alert"><b>${esc(t('sk_late', D.late.length))}</b>${more('late', D.late, 3, lateRow)}</section>` : ''}
    ${D.all.length ? `<section class="mt-line">${fold ? `<button type="button" class="mt-fold" data-action="sk-more" data-id="past">✓ ${esc(t('sk_nDone', D.past.length))}</button>` : D.past.map(stop).join('')}<div class="mt-train"><span>${esc(t('sk_here', fmtTime(D.now)))}</span></div>${D.all.filter((k) => !k.done && !k.late).map(stop).join('')}</section>` : ''}
    ${looseHtml(D.loose)}`;
}

// ---------- the network ----------
const W = 360; const H = 430;
const WAYS = [[[46, 58], [180, 58], [312, 190], [312, 410]], [[314, 58], [262, 58], [92, 228], [92, 410]], [[46, 150], [120, 150], [164, 194], [345, 194]], [[46, 316], [345, 316]], [[200, 22], [200, 410]], [[46, 238], [130, 238], [254, 362], [345, 362]]];
const lens = (p) => p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]));
function at(p, u) { const l = lens(p); let d = u * l.reduce((a, b) => a + b, 0); for (let i = 0; i < l.length; i++) { if (d <= l[i]) { const f = d / l[i]; return [p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f]; } d -= l[i]; } return p[p.length - 1]; }
function cross(a, b) {
  const out = [];
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const [x1, y1] = a[i - 1]; const [x2, y2] = a[i]; const [x3, y3] = b[j - 1]; const [x4, y4] = b[j]; const d = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4); if (!d) continue;
    const u = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / d; const v = ((x1 - x3) * (y1 - y2) - (y1 - y3) * (x1 - x2)) / d;
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) out.push([x1 + u * (x2 - x1), y1 + u * (y2 - y1)]);
  } return out;
}
const pct = (x, y) => `left:${((x / W) * 100).toFixed(2)}%;top:${((y / H) * 100).toFixed(2)}%`;
function map(B) {
  const L = B.cats.slice(0, WAYS.length).map((c, i) => ({ c, p: WAYS[i], end: WAYS[i][0] })); if (!L.length) return '';
  const pill = (s) => Math.min(128, s.length * 6.6 + 26); const box = L.map((l) => [l.end[0], l.end[1], pill(l.c.t) / 2 + 4, 20]); const hit = (x, y, w, h) => box.some(([a, b, c, d]) => Math.abs(a - x) < c + w && Math.abs(b - y) < d + h);
  const names = [];
  for (const n of B.notes.slice(0, 14)) {
    if (names.length >= 6) break; const own = L.find((l) => n.ln.includes(l.c.key)) || L.find((l) => n.ln.some((k) => (k[0] === 't' && l.c.all.some((x) => x.id === k.slice(2))) || (k[0] === 'p' && B.fili.find((f) => f.key === k)?.all.some((x) => l.c.all.includes(x)))));
    if (!own) continue; const s = n.t.length > 17 ? `${n.t.slice(0, 16).trim()}…` : n.t; const w = pill(s) / 2;
    const spots = [...L.filter((l) => l !== own).flatMap((l) => cross(own.p, l.p)), ...[.5, .72, .88, .35, .6, .8].map((u) => at(own.p, u))].map(([x, y]) => [Math.min(W - w - 6, Math.max(w + 6, x)), y]);
    const p = spots.find(([x, y]) => !hit(x, y, w, 14)); if (!p) continue; box.push([p[0], p[1], w, 14]); names.push({ n, s, x: p[0], y: p[1] });
  }
  const dots = [];
  for (const l of L) { const open = l.c.open.slice(0, 7); open.forEach((x, i) => { for (let z = 0; z < 24; z++) { const u = (.16 + (i / Math.max(open.length, 3)) * .82 + z * .035) % 1; const [X, Y] = at(l.p, u); if (u < .1 || hit(X, Y, 11, 9)) continue; box.push([X, Y, 11, 9]); dots.push({ x, X, Y }); break; } }); }
  const td = day().td;
  return `<div class="mt-map" role="group" aria-label="${esc(t('mt_net'))}"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${L.map((l) => `<path style="${l.c.st}" d="M${l.p.map((q) => q.join(' ')).join('L')}"/>`).join('')}</svg>
    ${dots.map((d) => `<button type="button" class="mt-st${d.x.due && d.x.due < td ? ' late' : ''}" style="${pct(d.X, d.Y)}" data-action="task-view" data-id="${esc(d.x.id)}" aria-label="${esc(d.x.title)}" title="${esc(d.x.title)}"><i></i></button>`).join('')}
    ${names.map((m) => `<button type="button" class="mt-x" style="${pct(m.x, m.y)}" data-action="nt-edit" data-id="${esc(m.n.id)}">${esc(m.s)}</button>`).join('')}
    ${L.map((l) => `<a class="mt-ter" style="${l.c.st};${pct(l.end[0], l.end[1])}" ${l.c.go}>${esc(l.c.t)}</a>`).join('')}</div><p class="sk-mu">${esc(t('mt_netS'))}</p>`;
}
const line = (c, sq) => `<a class="mt-lin" style="${c.st}" ${c.go}><span class="mt-bul${sq ? ' p' : ''}">${esc((c.t[0] || '·').toUpperCase())}</span><span class="mt-lt"><b>${esc(c.t)}</b><small>${esc(c.open[0] ? t('mt_then', c.open[0].title) : t('sk_allDone'))}</small></span><b>${c.n}</b></a>`;
export function quadro() {
  const B = board();
  return `<header class="sk-h"><div><h1>${esc(t('mt_net'))}</h1></div></header>${map(B)}
    <section class="sk-sec">${B.cats.map((c) => line(c)).join('')}</section>${B.fili.length ? `<section class="sk-sec"><h2>${esc(t('sk_chains'))}</h2>${more('fili', B.fili, 5, (f) => line(f, true))}</section>` : ''}${notesSec(B.notes)}${viewsHtml()}`;
}

// ---------- departures ----------
export function piano({ days, sel }) {
  const d = days.find((y) => y.d === sel) || days[0]; const x = picked(); const T = tray();
  const letter = (k) => (k.cat ? catName(get('categories', k.cat)) : k.t)[0]?.toUpperCase() || '·';
  return `${planHead(t('mt_dep'), days, sel)}<div class="mt-wk">${days.map((y) => `<a class="${y.d === sel ? 'on' : ''}${y.past ? ' past' : ''}" href="#/week/${y.d}" aria-label="${esc(y.long)}"><b>${y.num}</b>${esc(y.s)}<i style="width:${Math.min(100, Math.round(y.min / 4.8))}%"></i></a>`).join('')}</div>
    <section class="mt-dep" aria-label="${esc(d.long)}">${d.it.length ? d.it.map((k) => `<button type="button" class="${k.done ? 'dn' : ''}" style="${k.st}" ${k.open}><span>${esc(k.h)}</span><span class="mt-dt">${esc(k.t)}</span><span class="mt-bul">${esc(letter(k))}</span></button>`).join('') : `<p>${esc(t('mt_noDep'))}</p>`}${x && !d.past ? `<div class="mt-free">${starts(x, d.d, 6).map((m) => `<button type="button" data-action="sk-put" data-date="${d.d}" data-start="${m}">${fmtTime(m)}</button>`).join('')}</div>` : ''}</section>
    <section class="sk-sec">${waitHead()}${more('tray', T, 10, (k) => `<button type="button" class="mt-wt${ui.skPick === k.id ? ' sel' : ''}" style="${k.st}" ${pickAttr(k)}><i class="sk-dot"></i><span>${esc(k.t)}</span><small>${esc(k.meta)}</small></button>`)}</section>${dock(days, sel)}`;
}
