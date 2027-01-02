// js/links.js (v143): what is tied to what. Notes, tasks, categories and fili as one web: a note can sit on a category
// or a filo (`on`), carry links of its own (`links`: 'c:…' category, 't:…' task, 'n:…' note, 'p:…' a step of a filo) and
// have made tasks out of its lines. The same web seen from the other side is what a task's card, a category's page and
// the styles' Quadro show as «Collegata a».
import { catColor, catName, categories, catsOf, esc, modal, ui } from './core.js';
import { t } from './i18n.js';
import { isEvent, isStep } from './kinds.js';
import { noteById, noteHay, noteName, notes, openNote } from './notes.js';
import { isRoutine, openRoutine } from './routines.js';
import { noteOpened } from './search.js';
import { fold, matchesQ } from './shoplist.js';
import { render } from './shell.js';
import { skinOn } from './skin.js';
import { get, live, saveSettings } from './store.js';
import { openTaskView } from './viewcard.js';
import { setView } from './views/impegni.js';
import { chainColor, chainKey, chainName, chains } from './views/scaletta.js';

// one reading of the fili for a whole drawing (shell.js clears it before each)
let M = {};
export const fresh = () => { M = {}; };
export const once = (k, f) => (k in M ? M[k] : (M[k] = f()));
export const fili = () => once('fili', () => chains().map((c) => ({ key: `p:${chainKey(c)}`, c, steps: c.steps, name: chainName(c.steps), color: chainColor(c.steps) })));
export const filoOf = (id) => fili().find((f) => f.steps.some((x) => x.id === id)) || null;
const filoBy = (key) => fili().find((f) => f.key === key) || filoOf(key.slice(2));

// ---------- a key: 'c:' category · 'p:' filo · 'n:' note · 't:' task ----------
export const exists = (k) => { const i = k.slice(2); return k[0] === 'c' ? !i || Boolean(get('categories', i)) : k[0] === 'p' ? Boolean(filoBy(k)) : k[0] === 'n' ? Boolean(noteById(i)) : Boolean(get('tasks', i)); };
export function nameOf(k) {
  const i = k.slice(2);
  if (k[0] === 'c') return i ? catName(get('categories', i)) : t('noCategory');
  if (k[0] === 'p') return filoBy(k)?.name || '';
  if (k[0] === 'n') { const n = noteById(i); return n ? noteName(n) : ''; }
  return get('tasks', i)?.title || '';
}
export function colorOf(k) {
  const i = k.slice(2);
  if (k[0] === 'c') return catColor(i);
  if (k[0] === 'p') { const c = filoBy(k)?.color || ''; return c.startsWith('#') ? c : ''; }
  if (k[0] === 'n') { const n = noteById(i); if (!n) return ''; const at = noteLinks(n).find((l) => l[0] === 'c' || l[0] === 'p') || noteLinks(n).find((l) => l[0] === 't'); return at ? colorOf(at) : ''; }
  return catColor(catsOf(get('tasks', i))[0]);
}
export function noteLinks(n) {
  const out = [];
  if (n.on?.cat) out.push(`c:${n.on.cat}`);
  if (n.on?.steps) { const f = n.on.steps.map(filoOf).find(Boolean); if (f) out.push(f.key); }
  for (const l of n.links || []) out.push(l[0] === 'p' ? filoBy(l)?.key || '' : l);
  for (const id of Object.values(n.made || {})) out.push(`t:${id}`);
  return [...new Set(out)].filter((l) => l && l !== `n:${n.id}` && exists(l));
}
export const notesWith = (k) => notes().filter((n) => noteLinks(n).includes(k));
// what's next to a key, the nearest first
export function around(k) {
  const i = k.slice(2); const out = [];
  if (k[0] === 'n') { const n = noteById(i); if (n) out.push(...noteLinks(n)); }
  if (k[0] === 't') { const x = get('tasks', i); const f = filoOf(i); if (f) out.push(f.key); const c = catsOf(x)[0]; if (c) out.push(`c:${c}`); if (x?.eventId && get('tasks', x.eventId)) out.push(`t:${x.eventId}`); }
  if (k[0] === 'p') { const f = filoBy(k); const c = f?.steps.map((x) => catsOf(x)[0]).find(Boolean); if (c) out.push(`c:${c}`); }
  if (k[0] === 'c') out.push(...fili().filter((f) => f.steps.some((x) => catsOf(x)[0] === i)).map((f) => f.key));
  out.push(...notesWith(k).map((n) => `n:${n.id}`));
  return [...new Set(out)].filter((l) => l !== k);
}

// ---------- going there ----------
export function showCat(id) { setView('overview'); ui.vTemp = { id: 'overview', f: { state: ['toplan', 'planned'], cat: [id] } }; if (location.hash === '#/tasks') render(); else location.hash = '#/tasks'; }
export function showFilo(key) { const f = filoBy(key); if (!f) return; saveSettings({ planStyle: 'scaletta' }); ui.scOpen = (f.steps.find((x) => !x.done) || f.steps[0]).id; ui.lastHtml = null; if (location.hash.startsWith('#/plan')) render(); else location.hash = '#/plan'; }
export function openKey(k) {
  const go = () => {
    const i = k.slice(2);
    if (k[0] === 'n') { noteOpened(k); openNote(i); } else if (k[0] === 't') { const x = get('tasks', i); if (!x) return; noteOpened(k); if (isRoutine(x) && !isEvent(x)) openRoutine(i); else openTaskView(x); } else if (skinOn()) location.hash = `#/board/${encodeURIComponent(k)}`; else if (k[0] === 'c') showCat(i); else showFilo(k);
  };
  if (modal.open) { modal.close(); setTimeout(go, 30); } else go();
}
export const keyIcon = (k) => (k[0] === 'n' ? '📝' : k[0] === 'p' ? '⛓' : '');
export const keyChip = (k, { x = false } = {}) => `<span class="lkd${x ? ' has-x' : ''}" style="--lc:${esc(colorOf(k) || 'var(--muted)')}"><button type="button" class="lkd-b" data-lk="${esc(k)}">${keyIcon(k) ? `<span aria-hidden="true">${keyIcon(k)}</span>` : '<i aria-hidden="true"></i>'}<span>${esc(nameOf(k))}</span></button>${x ? `<button type="button" class="lkd-x" data-lkx="${esc(k)}" aria-label="${esc(t('lk_rm', nameOf(k)))}">✕</button>` : ''}</span>`;
document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-lk]'); if (!b) return; e.preventDefault(); e.stopPropagation(); openKey(b.dataset.lk); }, true);

// On a task's card: its notes, its filo, and a note of its own.
export function linkedCard(x) {
  if (!x || isStep(x)) return '';
  fresh(); const l = around(`t:${x.id}`).filter((k) => k[0] !== 'c');
  return `<div class="vc-card lkd-card"><h3>${esc(t('lk_to'))}</h3><div class="lkd-l">${l.map((k) => keyChip(k)).join('')}<button type="button" class="lkd-add" data-vc="note" data-id="${esc(x.id)}">＋ ${esc(t('nt_note'))}</button></div></div>`;
}

// ---------- finding something to tie ----------
export function findKeys(q, skip = []) {
  const no = new Set(skip); const nq = fold(q.trim()); if (!nq) return [];
  const all = [...categories().map((c) => `c:${c.id}`), ...fili().map((f) => f.key), ...notes().filter((n) => matchesQ(noteHay(n), q)).map((n) => `n:${n.id}`),
    ...live('tasks').filter((x) => x.title && !x.travelRole && !isStep(x) && !x.palOut && !x.archived).sort((a, b) => Number(Boolean(a.done)) - Number(Boolean(b.done))).map((x) => `t:${x.id}`)];
  const hit = all.filter((k) => !no.has(k) && (k[0] === 'n' || matchesQ(fold(nameOf(k)), q)));
  return hit.sort((a, b) => Number(!fold(nameOf(a)).startsWith(nq)) - Number(!fold(nameOf(b)).startsWith(nq))).slice(0, 7);
}
// Names of yours found in a text: whole words of four letters or more that start the same («lisbona», «cucina»).
const STOP = new Set('alla alle allo dalla dalle della delle dello degli nella nelle sulla sulle quando dopo prima come cosa cose fare fatto questo questa quella quello sono essere anche ancora oggi domani per con senza with from that this what when then have make about after before your into over today tomorrow eine einen einer nicht oder aber auch heute morgen nach über unter mehr noch wenn dann lunedi martedi mercoledi giovedi venerdi sabato domenica monday tuesday wednesday thursday friday saturday sunday nota note notizen chiamare comprare prenotare preparare inviare scrivere rispondere pulire cercare leggere chiedere portare prendere finire'.split(' '));
const words = (s) => fold(s).split(/[^\p{L}\d]+/u).filter((w) => w.length >= 4 && !STOP.has(w));
const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && a.slice(0, Math.min(a.length, b.length) - 1) === b.slice(0, Math.min(a.length, b.length) - 1));
export function guessKeys(text, kinds = 'cpnt', max = 4) {
  const ws = words(text); if (!ws.length) return [];
  const pool = [...(kinds.includes('c') ? categories().map((c) => `c:${c.id}`) : []), ...(kinds.includes('p') ? fili().map((f) => f.key) : []), ...(kinds.includes('n') ? notes().map((n) => `n:${n.id}`) : []),
    ...(kinds.includes('t') ? live('tasks').filter((x) => !x.done && x.title && !x.travelRole && !isStep(x) && !x.palOut && !x.archived && !x.repeat).map((x) => `t:${x.id}`) : [])];
  const score = (k) => { const nw = words(nameOf(k)); return ws.filter((w) => nw.some((v) => same(w, v))).length; };
  return pool.map((k) => [k, score(k)]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => k);
}
// A text with the names of your notes, fili and categories as links (Diario's page).
export function linkText(text) {
  const names = once('names', () => [...notes().filter((n) => n.title).map((n) => `n:${n.id}`), ...fili().map((f) => f.key), ...categories().map((c) => `c:${c.id}`)].map((k) => [nameOf(k), k]).filter(([n]) => n.length >= 4).sort((a, b) => b[0].length - a[0].length));
  let s = String(text || ''); let out = '';
  while (s) {
    let best = null; const low = s.toLowerCase();
    for (const [n, k] of names) { const i = low.indexOf(n.toLowerCase()); if (i < 0 || (best && best.i <= i)) continue; if (/[\p{L}\d]/u.test(s[i - 1] || '') || /[\p{L}\d]/u.test(s[i + n.length] || '')) continue; best = { i, n, k }; }
    if (!best) { out += esc(s); break; }
    out += `${esc(s.slice(0, best.i))}<button type="button" class="il" data-lk="${esc(best.k)}" style="--lc:${esc(colorOf(best.k) || 'var(--accent)')}">${esc(s.slice(best.i, best.i + best.n.length))}</button>`; s = s.slice(best.i + best.n.length);
  }
  return out;
}

// The links of a note, in its sheet: the chips, ✕ to untie, «＋ Collega» with a search.
export function linkEditor(box, { get: read, set, fixed = () => [] }) {
  let open = false; let q = '';
  const draw = () => {
    const ks = [...new Set([...fixed(), ...read()])].filter(exists);
    box.innerHTML = `<div class="field-label">${esc(t('lk_to'))}</div><div class="lkd-l">${ks.map((k) => keyChip(k, { x: read().includes(k) })).join('')}${open ? '' : `<button type="button" class="lkd-add" data-lkopen>＋ ${esc(t('lk_add'))}</button>`}</div>
      ${open ? `<input type="search" class="lkd-q" placeholder="${esc(t('lk_ph'))}" aria-label="${esc(t('lk_ph'))}" autocomplete="off" value="${esc(q)}"><div class="lkd-r"></div>` : ''}`;
    if (open) { const i = box.querySelector('.lkd-q'); i.focus(); i.setSelectionRange(q.length, q.length); results(); }
  };
  const results = () => { const r = box.querySelector('.lkd-r'); const hit = findKeys(q, [...fixed(), ...read()]); r.innerHTML = hit.length ? hit.map((k) => `<button type="button" data-lkadd="${esc(k)}" style="--lc:${esc(colorOf(k) || 'var(--muted)')}">${keyIcon(k) ? `<span aria-hidden="true">${keyIcon(k)}</span>` : '<i aria-hidden="true"></i>'}${esc(nameOf(k))}</button>`).join('') : q.trim() ? `<small class="hint">${esc(t('findNone', q.trim()))}</small>` : ''; };
  box.addEventListener('input', (e) => { if (!e.target.classList.contains('lkd-q')) return; q = e.target.value; results(); });
  box.addEventListener('keydown', (e) => { if (!e.target.classList?.contains('lkd-q')) return; if (e.key === 'Enter') { e.preventDefault(); box.querySelector('[data-lkadd]')?.click(); } if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); open = false; q = ''; draw(); } });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('lkopen' in b.dataset) { open = true; draw(); }
    if (b.dataset.lkx) { set(read().filter((k) => k !== b.dataset.lkx)); draw(); }
    if (b.dataset.lkadd) { set([...read(), b.dataset.lkadd]); open = false; q = ''; draw(); }
  });
  draw(); return draw;
}
