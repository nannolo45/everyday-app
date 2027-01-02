// js/skins/orbita.js (v143): the day around a dial, your things as a map you walk through, the week as seven small rings.
import { esc, planSettings, ui } from '../core.js';
import { t } from '../i18n.js';
import { fmtDur, fmtTime, nowMinutes, today } from '../plan.js';
import { moveBlockTo, placeItem } from '../placing.js';
import { cst } from '../skin.js';
import { get } from '../store.js';
import { acts, actsHtml, around, board, byWhen, colorOf, day, exists, focusLine, nameOf, picked, starts, taskItem, tasksOf, things, tray, whenText } from './data.js';
import { dock, looseHtml, more, notesSec, pickAttr, planHead, row, viewsHtml, waitHead } from './parts.js';
import { isRoutine } from '../routines.js';
import { nextPlanned } from '../model.js';

const S = 340; const R = 138;
const span = (list = []) => { const s = planSettings(); return [Math.min(s.dayStart, ...list.map((k) => k.s)), Math.max(s.dayEnd, ...list.map((k) => Math.min(1440, k.e)))]; };
const ang = (m, [a, b]) => ((-150 + (300 * (m - a)) / (b - a)) * Math.PI) / 180;
const pt = (m, r, sp) => { const a = ang(m, sp); return [S / 2 + r * Math.sin(a), S / 2 - r * Math.cos(a)].map((v) => Math.round(v * 10) / 10); };
const arc = (a, b, sp, r = R) => { const [x, y] = pt(a, r, sp); const [u, v] = pt(b, r, sp); return `M${x} ${y}A${r} ${r} 0 ${((b - a) / (sp[1] - sp[0])) * 300 > 180 ? 1 : 0} 1 ${u} ${v}`; };
const pc = ([x, y]) => `left:${((x / S) * 100).toFixed(2)}%;top:${((y / S) * 100).toFixed(2)}%`;
function dial(list, sp, { now = null, cur = '', plan = false } = {}) {
  const long = [...list].sort((a, b) => b.min - a.min); const hrs = []; for (let h = Math.ceil(sp[0] / 180) * 3; h * 60 <= sp[1]; h += 3) if (h * 60 > sp[0] + 20 && h * 60 < sp[1] - 20) hrs.push(h);
  return `<svg viewBox="0 0 ${S} ${S}" aria-hidden="true"><path class="ob-ring" d="${arc(sp[0], sp[1], sp)}"/>${now != null && now > sp[0] ? `<path class="ob-gone" d="${arc(sp[0], Math.min(now, sp[1]), sp)}"/>` : ''}${long.map((k) => `<path class="ob-arc${k.done ? ' dn' : ''}${k.id === cur ? ' cur' : ''}" style="${k.st}" d="${arc(k.s + 2, Math.max(k.s + 12, Math.min(sp[1], k.e) - 2), sp)}"/>`).join('')}${now != null && now >= sp[0] && now <= sp[1] ? `<path class="ob-hand" d="M${pt(now, 114, sp).join(' ')}L${pt(now, 161, sp).join(' ')}"/>` : ''}</svg>
    ${hrs.map((h) => `<span class="ob-hr" style="${pc(pt(h * 60, 106, sp))}">${fmtTime(h * 60).replace(':00', '')}</span>`).join('')}
    ${long.map((k) => `<button type="button" class="ob-ab" style="${pc(pt(Math.min(sp[1], (k.s + k.e) / 2), R, sp))}" aria-label="${esc(`${k.h} ${k.t}`)}" ${plan || k.done ? k.open : `data-action="sk-cur" data-id="${esc(k.id)}"`}></button>`).join('')}`;
}
export function oggi() {
  const D = day(); const ring = D.all.filter((k) => !k.late); const sp = span(ring); const cand = [...ring.filter((k) => !k.done), ...D.late]; const c = cand.find((k) => k.id === ui.obCur) || D.next || D.late[0] || null;
  const lds = D.late.slice(0, 7); const extra = c && !c.late ? acts(c, D.now) : [];
  return `<header class="sk-h"><div><h1>${esc(t('today'))}</h1></div><small>${esc(t('sk_doneOf', D.n, D.tot))}</small></header>
    <div class="ob-dial" data-dial data-a="${sp[0]}" data-b="${sp[1]}">${dial(ring, sp, { now: D.now, cur: c?.id })}
      <div class="ob-ctr" style="${c ? c.st : ''}">${c ? `<small>${esc(c.late ? t('cd_behind') : c === D.next ? whenText(c, D.now) : c.h)}</small><button type="button" class="ob-ct" ${c.open}>${esc(c.t)}</button>${c.late ? `<button type="button" class="ob-go" ${c.again}>${esc(t('sk_again'))}</button>` : extra[0] ? (extra[0].href ? `<a class="ob-go" href="${esc(extra[0].href)}" target="_blank" rel="noopener">${esc(extra[0].label)}</a>` : `<button type="button" class="ob-go" ${extra[0].attrs}>${esc(extra[0].label)}</button>`) : ''}` : `<b>${esc(t(D.tot || D.all.length ? 'ob_end' : 'nothingToday'))}</b>${D.tot ? `<small>${esc(t('ob_endS'))}</small>` : ''}`}</div>
      <div class="ob-ctr ob-dropc" hidden><small>${esc(t('ob_drop'))}</small><b data-dh></b></div>
      ${lds.map((l, i) => { const step = Math.min(17, 50 / Math.max(1, lds.length - 1)); const a = ((180 + (i - (lds.length - 1) / 2) * step) * Math.PI) / 180; return `<button type="button" class="ob-ld${l.id === c?.id ? ' cur' : ''}" style="${pc([S / 2 + R * Math.sin(a), S / 2 - R * Math.cos(a)])};--w:${Math.min(44, Math.round(step * 2.5))}px" data-ld="${esc(l.id)}" data-task="${l.task ? 1 : ''}" data-action="sk-cur" data-id="${esc(l.id)}" aria-label="${esc(l.t)}"><i></i></button>`; }).join('')}</div>
    ${c && extra.length > 1 ? `<div class="sk-acts ob-ac">${actsHtml(c).replace(/^<(button|a)[\s\S]*?<\/\1>/, '')}</div>` : ''}${c ? focusLine(c) : ''}
    ${D.late.length ? `<p class="sk-mu ob-h">${esc(t('ob_drag'))}</p>` : ''}
    <section class="sk-sec">${more('late', D.late, 3, row)}${[...D.all.filter((k) => !k.done && !k.late)].map(row).join('')}${D.past.length ? `<button type="button" class="sk-more" data-action="sk-more" data-id="past">✓ ${esc(t('sk_nDone', D.past.length))} ${ui.skMore?.past ? '▴' : '▾'}</button>${ui.skMore?.past ? D.past.map(row).join('') : ''}` : ''}</section>${looseHtml(D.loose)}`;
}

// ---------- the map ----------
const GW = 360; const GH = 420; const C = [GW / 2, 208];
// names never sit on top of each other: nudge the ones that do, keeping the middle still
function spread(P, mid) {
  const R = { c: 18, p: 10, n: 8, t: 6, m: 10 }; const bx = [...P].map(([k, p]) => { const w = (k === 'me' ? t('ob_me') : nameOf(k)).length * 6.9; const r = k === mid && k !== 'me' ? 42 : R[k[0]]; return { k, p, r, w: Math.max(2 * r, Math.min(98, w)) / 2 + 3, b: r + 6 + Math.ceil(w / 92) * 15 }; });
  for (let n = 0; n < 80; n += 1) {
    let hit = false;
    for (let i = 0; i < bx.length; i += 1) for (let j = i + 1; j < bx.length; j += 1) {
      const a = bx[i]; const b = bx[j]; const ox = a.w + b.w - Math.abs(a.p[0] - b.p[0]); const oy = Math.min(a.p[1] + a.b, b.p[1] + b.b) - Math.max(a.p[1] - a.r, b.p[1] - b.r); if (ox <= 0 || oy <= 0) continue; hit = true;
      const ax = ox < oy ? 0 : 1; const d = (ax ? oy : ox) * .55 + .5; const s = (a.p[ax] - b.p[ax] || i - j) < 0 ? -1 : 1; const fa = a.k === mid ? 0 : b.k === mid ? 2 : 1; a.p[ax] += (s * d * fa) / 2; b.p[ax] -= (s * d * (2 - fa)) / 2;
    }
    for (const a of bx) if (a.k !== mid) { a.p[0] = Math.max(a.w - 4, Math.min(GW - a.w + 4, a.p[0])); a.p[1] = Math.max(a.r + 4, Math.min(GH - a.b, a.p[1])); }
    if (!hit) break;
  }
}
function graph(foc) {
  const B = board(); const P = new Map(); const E = []; const ln = (a, b) => { if (P.has(a) && P.has(b)) E.push([P.get(a), P.get(b)]); };
  if (!foc) {
    P.set('me', C); const cats = B.cats.slice(0, 7); const catOf = (k) => (k[0] === 'c' ? k : around(k).find((l) => l[0] === 'c') || around(k).flatMap((l) => around(l)).find((l) => l[0] === 'c') || '');
    const pool = [...B.fili.map((f) => f.key), ...B.notes.map((n) => n.key)]; const out = cats.flatMap((c) => { const mine = pool.filter((k) => catOf(k) === c.key); return mine.length ? mine.map((k) => [c.key, k]) : [[c.key, null]]; });
    const per = new Map(); const cut = out.filter(([c]) => { const n = (per.get(c) || 0) + 1; per.set(c, n); return n <= Math.max(1, Math.floor(13 / Math.max(1, cats.length))) + 1; }).slice(0, 15); const N = cut.length || 1; const an = new Map();
    cut.forEach(([c, k], i) => { const a = ((i + .5) / N) * 2 * Math.PI - Math.PI * .72; an.set(c, [...(an.get(c) || []), a]); if (k) P.set(k, [C[0] + 128 * Math.cos(a), C[1] + 172 * Math.sin(a)]); });
    for (const c of cats) { const l = an.get(c.key) || [0]; const a = l.reduce((x, y) => x + y, 0) / l.length; P.set(c.key, [C[0] + 72 * Math.cos(a), C[1] + 92 * Math.sin(a)]); ln('me', c.key); }
    for (const [, k] of cut) if (k) for (const l of around(k)) ln(k, l); for (const [c, k] of cut) if (k && !around(k).includes(c)) ln(k, c);
  } else {
    P.set(foc, C); const near = around(foc); const own = tasksOf(foc).filter((x) => !x.done && !isRoutine(x)).map((x) => `t:${x.id}`); const l = [...new Set([...near.filter((k) => k[0] !== 't'), ...own, ...near])].filter(exists).slice(0, 11);
    l.forEach((k, i) => { const a = (i / l.length) * 2 * Math.PI - Math.PI / 2; const r = l.length > 7 && i % 2 ? .74 : 1; P.set(k, [C[0] + 128 * r * Math.cos(a), C[1] + 164 * (l.length > 7 && i % 2 ? .82 : 1) * Math.sin(a)]); });
    for (const k of l) ln(foc, k); l.forEach((a, i) => l.slice(i + 1).forEach((b) => { if (around(a).includes(b)) ln(a, b); }));
  }
  spread(P, foc || 'me');
  return `<div class="ob-sky"><svg viewBox="0 0 ${GW} ${GH}" aria-hidden="true"><path d="${E.map(([a, b]) => `M${a.map(Math.round).join(' ')}L${b.map(Math.round).join(' ')}`).join('')}"/></svg>${[...P].map(([k, [x, y]]) => { const nm = k === 'me' ? t('ob_me') : nameOf(k); return `<button type="button" class="ob-nd k-${k[0]}${k === foc ? ' foc' : ''}" data-nd="${esc(k)}" style="left:${((x / GW) * 100).toFixed(2)}%;top:${((y / GH) * 100).toFixed(2)}%;${k === 'me' ? '--c:var(--ink)' : cst(colorOf(k))}" data-action="sk-foc" data-id="${k === 'me' ? '' : esc(k)}"><i></i><span>${esc(nm.length > 26 ? `${nm.slice(0, 24).trim()}…` : nm)}</span></button>`; }).join('')}</div>`;
}
export function quadro() {
  const foc = ui.obFoc && exists(ui.obFoc) ? ui.obFoc : ''; const B = board(); const n = foc && foc[0] === 'n' ? B.notes.find((q) => q.key === foc) : null;
  const l = foc ? tasksOf(foc).filter((x) => !x.done && !isRoutine(x)) : byWhen(things().filter((x) => !x.done && !isRoutine(x) && (nextPlanned(x.id) || x.due)));
  const go = foc ? (foc[0] === 'c' || foc[0] === 'p' ? `<a class="sk-lk" href="#/board/${encodeURIComponent(foc)}">${esc(t('ob_openP'))} ›</a>` : `<button type="button" class="sk-lk" data-lk="${esc(foc)}">${esc(t('ob_openP'))} ›</button>`) : '';
  return `<header class="sk-h"><div><h1>${esc(foc ? nameOf(foc) : t('ob_sys'))}</h1></div>${foc ? `<button type="button" class="sk-lk" data-action="sk-foc" data-id="">${esc(t('ob_all'))}</button>` : ''}</header>${graph(foc)}
    <section class="ob-pan"><div class="sk-hh"><b>${esc(foc ? (n?.x ? n.x.split('\n')[0] : foc[0] === 't' ? taskItem(get('tasks', foc.slice(2))).meta || t('sk_isT') : l.length ? t('sk_open', l.length) : t('sk_empty')) : t('ob_next'))}</b>${go}</div>${l.slice(0, foc ? 5 : 4).map((x) => row(taskItem(x))).join('')}</section>
    ${foc ? '' : `<section class="sk-sec"><h2>${esc(t('sk_cats'))}</h2><div class="ob-cl">${[...B.cats, ...B.fili].map((c) => `<a style="${c.st}" ${c.go}><i class="sk-dot"></i>${esc(c.t)} <b>${c.n}</b></a>`).join('')}</div></section>${notesSec(B.notes)}${viewsHtml()}`}`;
}
export function piano({ days, sel }) {
  const d = days.find((y) => y.d === sel) || days[0]; const x = picked(); const sp = span(d.live); const now = d.today ? nowMinutes() : null; const T = tray();
  return `${planHead(t('sk_week'), days, sel)}<div class="ob-mw">${days.map((y) => { const q = span(y.live); return `<a class="${y.d === sel ? 'on' : ''}${y.past ? ' past' : ''}" href="#/week/${y.d}" aria-label="${esc(y.long)}"><svg viewBox="0 0 ${S} ${S}" aria-hidden="true"><path class="ob-ring" d="${arc(q[0], q[1], q)}"/>${y.live.map((k) => `<path class="ob-arc" style="${k.st}" d="${arc(k.s, Math.max(k.s + 40, Math.min(q[1], k.e)), q)}"/>`).join('')}</svg><b>${y.num}</b>${esc(y.s)}</a>`; }).join('')}</div>
    <div class="ob-dial">${dial(d.live, sp, { now, plan: true })}<div class="ob-ctr"><b>${esc(d.name)}</b><small>${esc(d.min ? t('sk_busy', fmtDur(d.min)) : t('ob_free'))}</small></div>${x && !d.past ? starts(x, d.d, 8).map((m) => `<button type="button" class="ob-sl" style="${pc(pt(m, R, sp))}" data-action="sk-put" data-date="${d.d}" data-start="${m}">${fmtTime(m)}</button>`).join('') : ''}</div>
    <p class="sk-mu ob-h">${esc(x ? t('ob_time', x.title) : T.length ? t('ob_put') : t('sk_nowait'))}</p><div class="ob-ty">${more('tray', T, 12, (k) => `<button type="button" class="${ui.skPick === k.id ? 'sel' : ''}" style="${k.st}" ${pickAttr(k)}>${esc(k.t)}</button>`)}</div>
    ${d.it.length ? `<section class="sk-sec"><h2>${esc(d.long)}</h2>${d.it.map(row).join('')}</section>` : ''}${T.length ? '' : waitHead()}${dock(days, sel)}`;
}
// the red dots: drag one onto the hour you want
export function wire() {
  let d = null; const at = (e, el) => { const r = el.getBoundingClientRect(); return [((e.clientX - r.left) * S) / r.width, ((e.clientY - r.top) * S) / r.height]; };
  const hour = (x, y, a, b) => { if (Math.hypot(x - S / 2, y - S / 2) < 84) return null; const g = (Math.atan2(x - S / 2, S / 2 - y) * 180) / Math.PI; if (g < -150 || g > 150) return null; const m = Math.round((a + ((g + 150) / 300) * (b - a)) / 15) * 15; return m < nowMinutes() - 5 || m > b - 10 ? null : m; };
  document.addEventListener('pointerdown', (e) => { const l = e.target.closest?.('[data-ld]'); if (!l || e.button > 0) return; const el = l.closest('[data-dial]'); d = { l, el, x: e.clientX, y: e.clientY, on: false, id: e.pointerId, a: Number(el.dataset.a), b: Number(el.dataset.b) }; });
  document.addEventListener('pointermove', (e) => {
    if (!d || e.pointerId !== d.id) return; if (!d.on) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return; d.on = true; ui.dragging = true; d.css = d.l.style.cssText; try { d.l.setPointerCapture(e.pointerId); } catch { /* gone */ } d.el.classList.add('drop'); }
    const [x, y] = at(e, d.el); d.l.style.cssText = pc([x, y]); d.m = hour(x, y, d.a, d.b); const c = d.el.querySelector('.ob-dropc'); c.hidden = false; c.querySelector('[data-dh]').textContent = d.m == null ? '…' : fmtTime(d.m);
  });
  const end = (e) => {
    if (!d || e.pointerId !== d.id) return; const q = d; d = null; if (!q.on) return; ui.dragging = false; q.el.classList.remove('drop'); q.el.querySelector('.ob-dropc').hidden = true; q.l.style.cssText = q.css; ui.obHold = Date.now();
    if (e.type !== 'pointerup' || q.m == null) return; navigator.vibrate?.(12); const id = q.l.dataset.ld; ui.obCur = null; if (q.l.dataset.task) placeItem(get('tasks', id), today(), q.m); else moveBlockTo(id, today(), q.m);
  };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
}
