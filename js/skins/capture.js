// js/skins/capture.js (v143): «Che cosa hai in testa?». One box for everything: it reads what you write, says what it
// will become (a task with its day and time, or a note) and what it ties it to; one tap changes either.
import { catName, categories, esc, modal, quickFields, relDay, toast, ui } from '../core.js';
import { openAddMenu } from '../editors.js';
import { t, getLang } from '../i18n.js';
import { exists, guessKeys, keyIcon, nameOf, colorOf, fresh, fili } from '../links.js';
import { anchorOffset, planTask } from '../model.js';
import { addNote, openNote, tieNote } from '../notes.js';
import { addDays, fmtDur, fmtTime, quickAdd, today } from '../plan.js';
import { openPlus } from '../plus.js';
import { changed } from '../shell.js';
import { fold } from '../shoplist.js';
import { remove, uid, upsert } from '../store.js';
import { applyTravel } from '../travel-plan.js';
import { openModal } from '../widgets.js';

const EN = new Set('call buy write send book pay clean fix ask check make get read plan prepare order return pick bring find go cook wash finish review update cancel renew visit meet email text print sign draft move pack set schedule reply submit study practice learn watch try help take put do start order water feed replace repair'.split(' '));
const verb = (s) => { const w = fold(s).split(/\s+/); const a = w[0] || ''; return /..(are|ere|ire|rsi|rre|arlo|arla|arli|arle|argli|erlo|erla|irlo|irla)$/.test(a) || EN.has(a) || (getLang() === 'de' && w.length > 1 && /..(en|ern|eln)$/.test(w[w.length - 1])); };
export function guess(text, force = null) {
  const v = text.trim(); const q = quickAdd(v.split('\n')[0]); const n = v.split(/\s+/).filter(Boolean).length;
  const diary = q.due && q.due <= today() && q.time == null && !q.repeat && !q.minutes && n > 3 && !verb(v) && !verb(q.title || ''); // «Oggi mi sento leggero»
  const auto = v.includes('\n') || diary ? 'n' : q.due || q.time != null || q.repeat || q.minutes || verb(v) || (n <= 3 && !/[.:;?]/.test(v)) ? 't' : 'n';
  const by = /(^|\s)(entro|by|bis)\s/i.test(v);
  return { v, q, kind: force || auto, by, title: q.title ? q.title.charAt(0).toUpperCase() + q.title.slice(1) : v };
}
export function whenSay(g) {
  const { q } = g; if (q.repeat) return q.time != null ? `↻ ${fmtTime(q.time)}` : '↻';
  const d = q.due || (q.time != null ? today() : null);
  return [d ? (g.by && q.time == null ? t('sk_by', relDay(d)) : relDay(d)) : t('sk_noday'), q.time != null ? fmtTime(q.time) : '', q.minutes ? fmtDur(q.minutes) : ''].filter(Boolean).join(' · ');
}
export function keep(g, keys = []) {
  keys = keys.filter(exists);
  if (g.kind === 't') {
    const q = { ...g.q, title: g.title }; if (q.time != null && !q.due && !q.repeat) q.due = today();
    const cat = keys.find((k) => k[0] === 'c')?.slice(2) || null; const f = quickFields(q); if (!f.category && cat) f.category = cat;
    if (q.due && q.time == null && !q.repeat && !g.by) f.onDay = q.due;
    const x = applyTravel(upsert('tasks', { id: uid(), createdAt: Date.now(), ...f }, { silent: true }));
    let b = null; if (q.due && q.time != null && !q.repeat && q.due >= today()) b = planTask(x, q.due, Math.max(0, q.time - anchorOffset(null, x)));
    const tied = keys.filter((k) => k[0] === 'n'); for (const k of tied) tieNote(k.slice(2), `t:${x.id}`);
    changed();
    toast(b || q.due || q.repeat ? t('sk_keptTD', x.title, whenSay({ ...g, q })) : t('sk_keptT', x.title), 5000, [{ label: t('undo'), run: () => { if (b) remove('blocks', b.id); for (const k of tied) tieNote(k.slice(2), `t:${x.id}`, false); remove('tasks', x.id); changed(); toast(t('undone')); } }]);
    return x;
  }
  const [a, ...rest] = g.v.split('\n'); const short = a.length <= 60; const body = (short ? rest : [a, ...rest]).join('\n').trim();
  const f = keys.find((k) => k[0] === 'p'); const c = keys.find((k) => k[0] === 'c'); const fl = f && fili().find((y) => y.key === f);
  const on = fl ? { steps: fl.steps.map((x) => x.id), name: fl.name } : c ? { cat: c.slice(2) } : null;
  const used = fl ? f : c; const r = addNote({ title: short ? a : '', text: body, on, links: keys.filter((k) => k !== used) }); changed();
  toast(keys.length ? t('sk_keptNL', nameOf(keys[0])) : t('sk_keptN'), 5000, [{ label: t('giOpen'), run: () => openNote(r.id) }, { label: t('undo'), run: () => { remove('config', r.id); fresh(); changed(); toast(t('undone')); } }]);
  return r;
}
export function openCapture({ keys = [], text = '' } = {}) {
  let force = null; const off = new Set(); const pin = keys.filter(exists);
  openModal(`<textarea class="cp-t" name="cp" rows="3" placeholder="${esc(t('sk_ask'))}" aria-label="${esc(t('sk_ask'))}" autocapitalize="sentences">${esc(text)}</textarea>
    <div class="cp-g" aria-live="polite"></div>
    <div class="cp-b"><button type="button" class="btn" data-cp="flip"></button><button class="btn primary" value="ok">${esc(t('sk_keep'))}</button></div>
    <div class="cp-m"><button type="button" data-cp="more">${esc(t('sk_details'))}</button><button type="button" data-cp="other">${esc(t('sk_other'))}</button><button value="cancel" formnovalidate>${esc(t('cancel'))}</button></div>`, (form, a, e) => { const g = guess(form.elements.cp.value, force); if (!g.v) { e.preventDefault(); return; } keep(g, tied(g)); }, { cls: 'sheet cp-sheet' });
  const form = modal.querySelector('form'); const ta = form.elements.cp; const box = form.querySelector('.cp-g'); const flip = form.querySelector('[data-cp=flip]');
  const offered = (g) => [...new Set([...pin, ...(g.q.category ? categories().filter((c) => fold(catName(c)).replace(/\s+/g, '') === fold(g.q.category)).map((c) => `c:${c.id}`) : []), ...guessKeys(g.v, g.kind === 't' ? 'cn' : 'cpnt')])].filter((k) => g.kind === 'n' || k[0] === 'c' || k[0] === 'n');
  const tied = (g) => offered(g).filter((k) => !off.has(k));
  const draw = () => {
    const g = guess(ta.value, force); flip.textContent = t(g.kind === 't' ? 'sk_toN' : 'sk_toT'); flip.disabled = !g.v;
    const ks = g.v || pin.length ? offered(g) : [];
    box.innerHTML = g.v ? `<span class="cp-k">${g.kind === 't' ? '✓' : '📝'} <b>${esc(t(g.kind === 't' ? 'sk_isT' : 'sk_isN'))}</b>${g.kind === 't' ? ` · ${esc(whenSay(g))}` : ''}${ks.length ? ` · ${esc(t('sk_isLinked'))}` : ''}</span>${ks.map((k) => `<button type="button" class="cp-c${off.has(k) ? '' : ' on'}" data-k="${esc(k)}" aria-pressed="${!off.has(k)}" style="--lc:${esc(colorOf(k) || 'var(--muted)')}">${keyIcon(k) ? `${keyIcon(k)} ` : '<i aria-hidden="true"></i>'}${esc(nameOf(k))}</button>`).join('')}` : `<span class="cp-h">${esc(t('sk_try'))}</span>`;
  };
  form.addEventListener('input', draw);
  form.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.querySelector('[value=ok]').click(); } });
  form.addEventListener('click', (e) => {
    const c = e.target.closest('[data-k]'); if (c) { const k = c.dataset.k; if (off.has(k)) off.delete(k); else off.add(k); draw(); return; }
    const b = e.target.closest('[data-cp]'); if (!b) return; const g = guess(ta.value, force); const how = b.dataset.cp;
    if (how === 'flip') { force = g.kind === 't' ? 'n' : 't'; draw(); ta.focus(); return; }
    modal.close(); setTimeout(() => { if (how === 'other') { openAddMenu({ fab: true }); return; } if (g.v && g.kind === 'n') { const [a, ...r] = g.v.split('\n'); openNote(null, null, { links: tied(g), text: r.length ? g.v : a }); } else openPlus({ text: g.v, cat: tied(g).find((k) => k[0] === 'c')?.slice(2) || null }); }, 30);
  });
  draw(); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
}
export { addDays, ui };
