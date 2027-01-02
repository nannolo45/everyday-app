// views/impegni.js (v55): the To do tab ("Impegni") as saved views.
// Everything you keep lives in one place: one-off things, things that come back (routines) and, in its
// own view, the shopping list. A view is a set of filters with a name; the ones you pin are the tabs at
// the top (three to a row). Overview is always first: everything, newest first, with what isn't sorted
// yet tagged "to sort". Views and their order are kept on this device (Settings).
import { catName, catsOf, categories, esc, modal, relDay, toast, ui } from '../core.js';
import { sizeBars, sizeOf, sizeWord } from '../focus.js';
import { realSteps } from '../travel-plan.js';
import { t } from '../i18n.js';
import { isTodo } from '../kinds.js';
import { countedOf, nextPlanned, noRhythm, outcomeOf, taskIcon } from '../model.js';
import { addDays, fmtDur, fmtTime, sortTasks, today } from '../plan.js';
import { endedRoutines, isArchived, isRoutine, legend, routineRow, weekHeader } from '../routines.js';
import { matchesQ } from '../shoplist.js';
import { get, live, remove, saveSettings, state, upsert } from '../store.js';
import { palestraConfigured, ricetteConfigured } from '../sync.js';
import { changed, render } from '../shell.js';
import { trashTask } from '../trash.js';
import { catNoteHtml, notes, notesHtml, notesSearch } from '../notes.js';
import { isPalestra } from '../palestra.js';
import { durField, openModal, readDur, searchBox } from '../widgets.js';
import { openWeekGrid } from '../weekgrid.js';
import { weekStart } from './planner.js';
import { SH, shopReader, viewShop } from './shop.js';
import { foldBtn, folded, taskHay, taskRow } from './tasks.js';
import { pageHead } from '../viewmenu.js';
import { bxMode } from '../boxes.js';
import { chainColor, chainKey, chainName, chains } from './scaletta.js';
import { boxesView, habitHtml, kanbanHtml, layIcon, layOption, matrixHtml, stateOf as boardState, taskView, TVIEWS } from './taskviews.js';
import { isWide } from './wide.js';

// The older layouts stay reachable for the older test suites (a switch kept on the device, not a setting).
export const classic = () => { try { return localStorage.getItem('everyday-classic') === '1'; } catch { return false; } };

export const RICETTE_APP = 'https://nannolo45.github.io/ricette-app/';
export const TYPES = ['once', 'repeat'];
export const STATES = ['toplan', 'planned', 'done'];
export const WHENS = ['today', 'week', 'later', 'none'];
export const SORTS = ['due', 'added', 'when', 'cat', 'type', 'len'];
export const LEN_F = ['5', '15', '30', '60', 'big']; // (v118) the Durata filter: up to 5m · 15m · 30m · 1h, or more
const lenKey = (x) => { const m = Number(x.minutes) || 30; return m <= 5 ? '5' : m <= 15 ? '15' : m <= 30 ? '30' : m <= 60 ? '60' : 'big'; };
const lenFits = (x, l) => { const m = Number(x.minutes) || 30; return l.some((k) => (k === 'big' ? m > 60 : m <= Number(k))); };
export const VIEW_ICONS = ['🏋', '💼', '🏠', '🛒', '📚', '💊', '✈', '🎯', '⭐', '🔥', '🧹', '💡', '📞', '🎨', '🌱', '🧾'];

export function defaultViews() {
  return [
    { id: 'overview', fixed: true, pin: true, f: {}, by: classic() ? 'added' : 'due', dir: classic() ? -1 : 1 }, // (v100) by deadline
    { id: 'done', pin: true, f: { state: ['done'] }, by: 'added', dir: -1 }, // (v117) ✓ Fatte: what's done, to archive
    { id: 'rtn', pin: true, f: { type: ['repeat'] }, by: 'cat', dir: 1 }, // (v117) ↻ Routine: what repeats, this week
    { id: 'week', pin: false, f: { when: ['today', 'week'] }, by: 'when', dir: 1 },
    { id: 'shop', pin: true, shop: true, f: {} },
    { id: 'notes', pin: true, f: {} }, // (v139) 📝 Note: js/notes.js
    { id: 'workout', pin: true, f: { src: ['palestra'] }, app: 'palestra', by: 'when', dir: 1 }, // (v102) Palestra's workouts, not all of Salute
    { id: 'home', pin: true, f: { cat: ['home'] }, by: 'when', dir: 1 },
    { id: 'routine', pin: true, f: { type: ['repeat'] }, by: 'cat', dir: 1 }, // (v81) the routines' week, ready
    { id: 'toplan', pin: false, f: { state: ['toplan'] }, by: 'when', dir: 1 },
    { id: 'meals', pin: false, f: { cat: ['meals'] }, app: 'ricette', by: 'when', dir: 1 },
    { id: 'work', pin: false, f: { cat: ['work'] }, by: 'when', dir: 1 },
    { id: 'personal', pin: false, f: { cat: ['personal'] }, by: 'when', dir: 1 },
  ];
}
// (v91) Views that come with the app: ★ Salvate and 🛒 Spesa always (Everyday keeps its own list without Ricette),
// 🏋 Palestra with Palestra connected. Their name and icon are fixed; untick them (no tab) or take them away («Togli»): a
// taken-away one waits under «Viste di serie tolte» (settings.viewsGone) to be put back. Without its app a
// view hides by itself, keeping its place for when the app is back.
export const BUILTIN = { done: { ic: '✓', app: null }, rtn: { ic: '↻', app: null }, routine: { ic: '★', app: null }, shop: { ic: '🛒', app: null }, notes: { ic: '📝', app: null }, workout: { ic: '🏋', app: 'palestra' } };
const bare = (v) => v.shop || v.id === 'done' || v.id === 'notes'; // views with their own look: no layout, grouping or filters
const appOn = (a) => !a || (a === 'ricette' ? ricetteConfigured() : palestraConfigured());
export const goneViews = () => [...new Set([...(state.settings.viewsGone || []), ...(state.settings.rtViewGone ? ['routine'] : [])])].filter((id) => BUILTIN[id]);
function allViews() {
  const list = (state.settings.views || defaultViews()).filter(Boolean).map((v) => (BUILTIN[v.id] ? { ...v, name: undefined } : v))
    .map((v) => (v.id === 'workout' && JSON.stringify(v.f || {}) === JSON.stringify({ cat: ['health'] }) ? { ...v, f: { src: ['palestra'] } } : v)); // (v102) the old «Salute» filter becomes «Palestra»
  if (!list.some((v) => v.id === 'overview')) list.unshift(defaultViews()[0]);
  const gone = goneViews();
  for (const id of Object.keys(BUILTIN)) if (!gone.includes(id) && !list.some((v) => v.id === id)) { const v = { ...defaultViews().find((y) => y.id === id), pin: true }; if (id === 'done' || id === 'rtn') list.splice(Math.min(list.length, id === 'done' ? 1 : 2), 0, v); else list.push(v); } // (v117) Fatte and Routine right after Da fare
  return list.filter((v) => !gone.includes(v.id));
}
export function viewList() { return allViews().filter((v) => appOn(BUILTIN[v.id]?.app)); }
// Saving keeps the views whose app is away where they were.
function saveViewsAll(shown) {
  const all = allViews(); const hidden = all.filter((v) => !shown.some((y) => y.id === v.id));
  const out = [...shown];
  for (const h of hidden) { const i = all.indexOf(h); const prev = all.slice(0, i).reverse().find((v) => out.some((y) => y.id === v.id)); out.splice(prev ? out.findIndex((y) => y.id === prev.id) + 1 : out.length, 0, h); }
  saveSettings({ views: out });
}
export function takeAwayView(id) { saveSettings({ viewsGone: [...new Set([...(state.settings.viewsGone || []), id])] }); }
export function restoreView(id) { saveSettings({ viewsGone: (state.settings.viewsGone || []).filter((x) => x !== id), ...(id === 'routine' ? { rtViewGone: false } : {}) }); }
const saveViews = (list) => saveViewsAll(list);
export const viewName = (v) => (BUILTIN[v.id] && !classic() ? `${BUILTIN[v.id].ic} ${t(v.id === 'routine' ? 'vw_saved' : v.id === 'done' ? 'vw_doneV' : v.id === 'rtn' ? 'vw_rtn' : `vw_${v.id}`)}` : v.name ? `${v.ic && !classic() ? `${v.ic} ` : ''}${v.name}` : (v.id === 'routine' && !classic() ? t('vw_saved') : t(`vw_${v.id}`))); // (v83) Routine → Salvate; (v91) with its icon
export function curView() { const l = viewList(); return l.find((v) => v.id === (ui.view2 || state.settings.curView)) || l[0]; }
export function setView(id) { ui.view2 = id; ui.vTemp = null; ui.openRow = null; saveSettings({ curView: id }); }
function patchView(id, patch) { saveViews(viewList().map((v) => (v.id === id ? { ...v, ...patch } : v))); }

// ---------- the items and their facts ----------
export function allItems() {
  return live('tasks').filter((x) => !x.deleted && !x.travelRole && !isArchived(x) && ((isTodo(x) && !x.repeat) || isRoutine(x)));
}
const weekEnd = (td = today()) => addDays(weekStart(td), 6);
export const typeOf = (x) => (isRoutine(x) ? 'repeat' : 'once');
export const stateOf = (x) => (x.done ? 'done' : nextPlanned(x.id) ? 'planned' : 'toplan');
export const dateOf = (x) => nextPlanned(x.id)?.date || x.due || null;
export function whenOf(x, td = today()) {
  const d = dateOf(x);
  if (!d) return 'none';
  return d <= td ? 'today' : d <= weekEnd(td) ? 'week' : 'later';
}
// What a thing still misses to be "sorted": a group, a when (one-off things only) and a length.
export function missing(x) {
  if (x.done) return [];
  const out = [];
  if (typeOf(x) === 'once' && !dateOf(x) && !x.noDate) out.push('when');
  if (x.lenSet === false) out.push('len');
  return out;
}
export const unsorted = (x) => missing(x).length > 0;
export const unsortedList = () => allItems().filter(unsorted).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
// (v66) Nothing is "unsorted" any more: what Rivedi goes through, and the badge counts, is what's still to plan:
// one-off things with no open block from today on (newest first). A missing category or length is fine.
// (v91) What the Overview flags: things missing the minimum the planner needs, a length and a category.
// (v126) the category is optional: only a missing length makes a thing «da completare»
export const lacks = (x) => (x.done ? [] : [x.lenSet === false && 'len'].filter(Boolean));
export const incompleteList = () => allItems().filter((x) => lacks(x).length).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
export const flagCount = () => (classic() ? unsortedList() : incompleteList()).length;
export const toPlanList = () => allItems().filter((x) => !x.done && typeOf(x) === 'once' && !nextPlanned(x.id)).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
export function matches(x, f = {}) {
  if (f.type?.length && !f.type.includes(typeOf(x))) return false;
  if (f.state?.length && !f.state.includes(stateOf(x))) return false;
  if (f.when?.length && !f.when.includes(whenOf(x))) return false;
  if (f.quick?.length && (typeOf(x) === 'repeat' || sizeOf(x) !== 's')) return false; // (v100) ⚡ only the quick ones
  if (f.src?.includes('palestra') && !isPalestra(x)) return false;
  if (f.cat?.length) { const cs = catsOf(x); if (!(cs.length ? cs.some((c) => f.cat.includes(c)) : f.cat.includes(''))) return false; }
  if (f.len?.length && !lenFits(x, f.len)) return false; // (v118)
  return true;
}
const filterOf = (v) => (ui.vTemp?.id === v.id && ui.vTemp.f) || v.f || {};
// ---------- (v138) the look of a view: layout, grouping, order inside a group ----------
// Every view keeps its own (v.lay, v.by, v.dir, v.ord). What you change is only tried out (ui.vTemp) until you keep it.
// A view that never chose a layout follows the old app-wide settings, so nothing changes by itself.
export const GROUPS = ['due', 'state', 'cat', 'filo', 'len', 'none', 'when', 'type', 'added'];
export const ORDS = ['std', 'imp', 'len'];
function baseLook(v) {
  const own = TVIEWS.includes(v.lay); const lay = own ? v.lay : taskView();
  const old = own ? null : lay === 'kanban' ? (state.settings.kanbanBy === 'cat' ? 'cat' : 'state') : lay === 'boxes' ? bxMode('tasksBox') : null;
  const by = old || (v.id === 'routine' && !own && (!v.by || v.by === 'cat') ? 'saved' : v.by || 'when');
  return { lay, by, dir: old ? 1 : v.dir ?? 1, ord: v.ord || 'std' };
}
export function lookOf(v) {
  const tmp = ui.vTemp?.id === v.id ? ui.vTemp : {}; const L = baseLook(v);
  for (const k of ['lay', 'by', 'dir', 'ord']) if (tmp[k] != null) L[k] = tmp[k];
  if (L.lay === 'habit' && !isRoutineList(v)) { L.lay = 'list'; if (tmp.by == null && !v.lay) L.by = v.by || 'when'; }
  return L;
}
const tryOut = (v, patch) => { ui.vTemp = { ...(ui.vTemp?.id === v.id ? ui.vTemp : {}), id: v.id, ...patch }; };
export function setLook(patch, v = curView()) {
  if (bare(v)) return;
  if (patch.lay === 'habit' && !isRoutineList(v)) return;
  // from the old app-wide Kanban or Riquadri back to the list: the order the list had
  const back = patch.lay === 'list' && !v.lay && !(ui.vTemp?.id === v.id && ui.vTemp.by) && ['kanban', 'boxes'].includes(baseLook(v).lay);
  tryOut(v, { ...patch, ...(back ? { by: v.by || 'when', dir: v.dir ?? 1 } : {}) });
}
const lookChanged = (v) => { const a = lookOf(v); const b = baseLook(v); const grouped = !['matrix', 'habit'].includes(a.lay); return (TVIEWS.includes(ui.vTemp?.lay) && ui.vTemp.id === v.id && a.lay !== b.lay) || (grouped && a.lay === b.lay && ['by', 'dir', 'ord'].some((k) => a[k] !== b[k])); };
const filtersChanged = (v) => !sameF(filterOf(v), v.f);
// Da fare itself is always everything that's open: its filters can't be kept, only made into another view
const canKeep = (v) => !(v.fixed && filtersChanged(v));
export function resetLook() { ui.vTemp = null; render(); }
export function keepLook() {
  const v = curView(); if (!canKeep(v)) return;
  patchView(v.id, { ...lookOf(v), ...(v.fixed ? {} : { f: filterOf(v) }) });
  ui.vTemp = null; toast(t('lk_kept', viewName(v))); render();
}
const draftOf = (v) => (bare(v) ? undefined : { name: '', f: filterOf(v), ...lookOf(v) });
export const newFromLook = () => openNewView(draftOf(curView()));
const byName = (k) => t(k === 'saved' ? 'srt_type' : `srt_${k}`);
const byLabel = (k) => (k === 'none' ? t('srt_none') : t('lk_by', byName(k)));
// «Kanban per stato · Lavoro»: what a view is, in the list of views
function aboutView(v) {
  if (bare(v)) return '';
  const L = baseLook(v); const f = v.f || {};
  const lay = L.lay === 'habit' && (f.type || []).join() !== 'repeat' ? 'list' : L.lay;
  const how = `${t(`tv_${lay}`)}${['matrix', 'habit'].includes(lay) || L.by === 'none' ? '' : ` ${byLabel(L.by)}`}`;
  return [how, ...(BUILTIN[v.id] ? [] : ['type', 'state', 'when', 'cat', 'len', 'quick'].filter((k) => f[k]?.length).map((k) => f[k].map((x) => valLabel(k, x)).join(t('orWord'))))].join(' · ');
}
const nOf = (f) => Object.values(f || {}).reduce((n, l) => n + (l?.length || 0), 0);
const sameF = (a, b) => JSON.stringify(Object.entries(a || {}).filter(([, l]) => l?.length).map(([k, l]) => [k, [...l].sort()]).sort()) === JSON.stringify(Object.entries(b || {}).filter(([, l]) => l?.length).map(([k, l]) => [k, [...l].sort()]).sort());
const valLabel = (k, v) => (k === 'quick' ? `⚡ ${t('impQuick')}` : k === 'cat' ? (v ? catName(get('categories', v)) : t('noGroup')) : t(`vf_${k}_${v}`));
export function showsText(v) {
  const f = filterOf(v);
  if (v.shop) return t('vwShowsShop'); if (v.id === 'notes') return t('nt_sub');
  const parts = ['type', 'state', 'when', 'cat', 'len', 'quick', 'src'].filter((k) => f[k]?.length).map((k) => f[k].map((x) => valLabel(k, x)).join(t('orWord')));
  return t('vwShows', parts.length ? parts.join(' · ') : t('vwEverything'));
}

// ---------- grouping and order ----------
function addedKey(x, td) {
  const d = x.createdAt ? new Date(x.createdAt) : null;
  if (!d) return 'earlier';
  const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return s === td ? 'today' : s === addDays(td, -1) ? 'yesterday' : s >= addDays(td, -6) ? 'week' : 'earlier';
}
const DUE_GROUPS = ['late', 'soon', 'week', 'later', 'none'];
// (v138) inside a group: as the grouping says, or the important ones or the short ones first
const ORD_FN = { imp: (a, b) => (b.importance || 3) - (a.importance || 3), len: (a, b) => (a.minutes || 30) - (b.minutes || 30) };
const WHEN_COLOR = { late: 'var(--danger)', soon: 'var(--accent)', today: 'var(--accent)', week: 'var(--green)', rep: 'var(--warn)', later: 'var(--muted)', none: 'var(--muted)' };
const STATE_COLOR = { toplan: 'var(--muted)', planned: 'var(--accent)', pend: 'var(--warn)', done: 'var(--green)' };
// Each group with its colour and what its ＋ would fill in (kb-add in app.js; nothing when it can't)
export function groupsOf(list, by, dir = 1, ord = 'std') {
  const gs = rawGroups(list, by, dir);
  return gs.map((g) => ({
    ...g, list: ORD_FN[ord] && by !== 'added' ? [...g.list].sort(ORD_FN[ord]) : g.list,
    color: g.color || (by === 'state' ? STATE_COLOR[g.key] : by === 'due' || by === 'when' ? WHEN_COLOR[g.key] : 'var(--accent)'),
    add: by === 'none' ? 'toplan' : ['due', 'when'].includes(by) ? { soon: 'planned', today: 'planned', none: 'toplan' }[g.key] || '' : '',
  }));
}
function rawGroups(list, by, dir = 1) {
  const td = today();
  const flip = (l) => (dir < 0 ? l.reverse() : l);
  if (by === 'none') return list.length ? [{ key: 'all', label: t('lk_all'), list: flip(sortTasks(list, td)) }] : [];
  if (by === 'state') { // the same states as the Kanban's columns
    const m = { toplan: [], planned: [], pend: [], done: [] }; for (const x of sortTasks(list, td)) m[boardState(x)].push(x);
    return flip(Object.keys(m).filter((k) => m[k].length).map((k) => ({ key: k, label: t(`kb_${k}`), list: m[k] })));
  }
  if (by === 'filo') { // the fili of the Scaletta, each in the order of its steps, then what's on its own
    const used = new Set(); const out = [];
    for (const c of chains()) {
      const l = c.steps.map((s) => list.find((x) => x.id === s.id)).filter(Boolean); if (!l.length) continue;
      for (const x of l) used.add(x.id);
      out.push({ key: `filo:${chainKey(c)}`, label: chainName(c.steps), list: l, color: chainColor(c.steps) });
    }
    const rest = sortTasks(list.filter((x) => !used.has(x.id)), td);
    return [...flip(out), ...(rest.length ? [{ key: 'none', label: t('lk_noFilo'), list: rest, color: 'var(--muted)' }] : [])];
  }
  const cats = categories().map((c) => c.id);
  if (by === 'saved') { // (v83) Salvate: what repeats, then what you keep to do again whenever
    const rep = list.filter((x) => x.repeat); const any = list.filter((x) => !x.repeat);
    const az = (a, b) => (a.title || '').localeCompare(b.title || '');
    return [['rep', rep], ['any', any]].filter(([, l]) => l.length).map(([k, l]) => ({ key: k, label: t(`gs_${k}`), list: l.sort(az) }));
  }
  if (by === 'due') { // (v100) by deadline: late, today and tomorrow, this week, later, whenever
    const kRep = (x) => { const d = nextPlanned(x.id)?.date; if (!d) return 'none'; return d <= addDays(td, 1) ? 'soon' : d <= addDays(td, 7) ? 'week' : 'later'; };
    const k = (x) => { const d = x.due || dateOf(x); if (!d) return 'none'; if (x.due && x.due < td) return 'late'; if (d < td) return 'soon'; if (d <= addDays(td, 1)) return 'soon'; if (d <= addDays(td, 7)) return 'week'; return 'later'; };
    const smart = sortTasks(list, td); const pos = new Map(smart.map((x, i) => [x.id, i]));
    const m = new Map(); for (const x of list) { const g = typeOf(x) === 'repeat' ? kRep(x) : k(x); /* (v101) a routine is never late: its next turn decides */ if (!m.has(g)) m.set(g, []); m.get(g).push(x); }
    const kd = (x) => (typeOf(x) === 'repeat' ? nextPlanned(x.id)?.date : x.due || dateOf(x)) || '9999';
    return DUE_GROUPS.filter((g) => m.has(g)).map((g) => ({ key: g, label: t(`gd_${g}`), list: m.get(g).sort((a, b) => kd(a).localeCompare(kd(b)) || pos.get(a.id) - pos.get(b.id)) }));
  }
  const key = (x) => (by === 'added' ? addedKey(x, td) : by === 'when' ? (typeOf(x) === 'repeat' && whenOf(x) !== 'today' ? 'rep' : whenOf(x)) : by === 'cat' ? (catsOf(x)[0] || '') : by === 'len' ? lenKey(x) : typeOf(x));
  const order = by === 'added' ? ['today', 'yesterday', 'week', 'earlier'] : by === 'when' ? ['today', 'week', 'rep', 'later', 'none'] : by === 'cat' ? ['', ...cats] : by === 'len' ? LEN_F : TYPES;
  const label = (k) => (by === 'added' ? t(`ga_${k}`) : by === 'when' ? t(`gw_${k}`) : by === 'cat' ? (k ? catName(get('categories', k)) : t('noGroup')) : by === 'len' ? t(`vf_len_${k}`) : t(`vf_type_${k}`));
  const m = new Map();
  for (const x of list) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  const smart = sortTasks(list, td); const pos = new Map(smart.map((x, i) => [x.id, i]));
  const within = by === 'added' ? (a, b) => (b.createdAt || 0) - (a.createdAt || 0) : (a, b) => (dateOf(a) || '9999').localeCompare(dateOf(b) || '9999') || pos.get(a.id) - pos.get(b.id);
  const sign = by === 'added' ? -dir : dir; // "added" lists newest first when dir is -1
  return [...m.keys()].sort((a, b) => sign * ((order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)))
    .map((k) => ({ key: k, label: label(k), list: m.get(k).sort((a, b) => sign * within(a, b)) }));
}
export function sortLabel(v) {
  const by = v.by || 'when'; const dir = v.dir ?? 1;
  if (by === 'added') return dir < 0 ? t('srtNewest') : t('srtOldest');
  return `${t(`srt_${by}`)} ${dir < 0 ? '↓' : '↑'}`;
}

// ---------- rows ----------
const tag = (x) => (classic() && unsorted(x) ? `<span class="vw-tag">${esc(t('toSort'))}</span>` : ''); // (v66) no "to sort" tag
function missChips(x) {
  const mi = missing(x);
  const lab = { cat: catsOf(x).length ? catName(get('categories', catsOf(x)[0])) : `+ ${t('mGroup')}`, when: dateOf(x) ? relDay(dateOf(x)) : x.noDate ? t('vf_when_none') : `+ ${t('mWhen')}`, len: x.lenSet === false ? `+ ${t('mLen')}` : fmtDur(x.minutes || 30) };
  return `<div class="vw-miss">${['cat', ...(typeOf(x) === 'once' ? ['when'] : []), 'len'].map((k) => `<button type="button" class="mchip${mi.includes(k) ? '' : ' set'}" data-action="vw-pick" data-id="${esc(x.id)}" data-k="${k}">${esc(lab[k])}</button>`).join('')}
    <button type="button" class="mchip more" data-action="task-edit" data-id="${esc(x.id)}">${esc(t('detailsBtn'))} ›</button></div>`;
}
export function plainRow(x) {
  if (!classic() && typeOf(x) !== 'repeat') return richRow(x);
  const open = ui.openRow === x.id;
  const meta = [dateOf(x) ? relDay(dateOf(x)) : '', x.lenSet === false ? '' : fmtDur(x.minutes || 30), ...catsOf(x).map((c) => catName(get('categories', c)))].filter(Boolean).join(' · ');
  const box = typeOf(x) === 'repeat' ? '<span class="vw-rep" aria-hidden="true">↻</span>' : `<input type="checkbox" data-action="task-done" data-id="${esc(x.id)}" ${x.done ? 'checked' : ''} aria-label="${esc(t('markDone'))}">`;
  return `<li class="vw-row${open ? ' open' : ''}${x.done ? ' done' : ''}">${box}
    <button class="task-main" type="button" data-action="${typeOf(x) === 'repeat' && !classic() ? 'routine-open' : 'vw-row'}" data-id="${esc(x.id)}" aria-expanded="${open}"><span class="item-text">${taskIcon(x)}${esc(x.title)}${meta ? `<small>${esc(meta)}</small>` : ''}</span></button>${tag(x)}
    ${open ? missChips(x) : ''}</li>`;
}
// (v100) a row you take in at a glance: the category's colour on its edge, the deadline as a label (red when late,
// yellow today or tomorrow) and its weight as three little bars (quick · medium · big). Tap: the card to look at it
// (something still missing its details opens the chips to fill them in, as before).
export function dueBadge(x) {
  if (!x.due || x.done) return '';
  const td = today(); const late = x.due < td; const soon = !late && x.due <= addDays(td, 1);
  return `<span class="due-b${late ? ' late' : soon ? ' soon' : ''}">${esc(late ? t('dueLateShort', relDay(x.due)) : relDay(x.due))}</span>`;
}
// (v118) Righe compatte: one line, the category's dot, on the right when (red when late)
export const compactRows = () => !classic() && state.settings.rowsCompact === true;
function compactRow(x, un, open, color) {
  const np = nextPlanned(x.id);
  const right = x.due && !x.done ? dueBadge(x) : np && !x.done ? `<span class="cr-w">${esc(`${relDay(np.date)} ${fmtTime(np.start)}`)}</span>` : x.lenSet === false ? '' : `<span class="cr-w">${esc(fmtDur(x.minutes || 30))}</span>`;
  return `<li class="vw-row rr crow${open ? ' open' : ''}${x.done ? ' done' : ''}" style="--c:${esc(color)}"><input type="checkbox" data-action="task-done" data-id="${esc(x.id)}" ${x.done ? 'checked' : ''} aria-label="${esc(t('markDone'))}"><i class="cr-dot" aria-hidden="true"></i>
    <button class="task-main" type="button" data-action="${un ? 'vw-row' : 'task-view'}" data-id="${esc(x.id)}"${un ? ` aria-expanded="${open}"` : ''}><span class="item-text">${taskIcon(x)}${esc(x.title)}</span></button>${right}
    ${open && un ? missChips(x) : ''}</li>`;
}
export function richRow(x) {
  const open = ui.openRow === x.id; const un = unsorted(x) && !classic();
  const c = catsOf(x)[0]; const color = (c && get('categories', c)?.color) || 'var(--line)';
  if (compactRows()) return compactRow(x, un, open, color);
  const nSt = realSteps(x).length; const np = nextPlanned(x.id);
  const meta = [x.lenSet === false ? '' : fmtDur(x.minutes || 30), sizeWord(sizeOf(x)), nSt ? t('ox_nSteps', nSt) : '', c ? catName(get('categories', c)) : '', np && !x.done ? t('plannedAt', relDay(np.date), fmtTime(np.start)) : ''].filter(Boolean).join(' · ');
  return `<li class="vw-row rr${open ? ' open' : ''}${x.done ? ' done' : ''}" style="--c:${esc(color)}"><input type="checkbox" data-action="task-done" data-id="${esc(x.id)}" ${x.done ? 'checked' : ''} aria-label="${esc(t('markDone'))}">
    <button class="task-main" type="button" data-action="${un ? 'vw-row' : 'task-view'}" data-id="${esc(x.id)}"${un ? ` aria-expanded="${open}"` : ''}><span class="item-text">${taskIcon(x)}${esc(x.title)}${meta ? `<small>${esc(meta)}</small>` : ''}</span></button>
    <span class="rr-r">${dueBadge(x)}${sizeBars(x, color)}</span>
    ${open && un ? missChips(x) : ''}</li>`;
}
// (v83) A saved thing with no rhythm, in Salvate: its length, when you last did it, ▶ to plan it.
function lastDone(x) { return live('blocks').filter((b) => b.taskId === x.id && !b.deleted && outcomeOf(b) === 'done').map((b) => b.date).sort().pop() || null; }
function anyRow(x) {
  const last = lastDone(x);
  return `<li class="vw-row sv-any"><button class="task-main" type="button" data-action="routine-open" data-id="${esc(x.id)}"><span class="item-text">${taskIcon(x)}${esc(x.title)}<small>${esc(`${fmtDur(x.minutes || 30)} · ${last ? t('svLast', relDay(last)) : t('svNever')}`)}</small></span></button><button class="btn small sv-plan" type="button" data-action="saved-plan" data-id="${esc(x.id)}" aria-label="${esc(t('svPlan', x.title))}" title="${esc(t('svPlan', x.title))}">▶</button></li>`;
}
export const isSalvate = (v) => !classic() && v.id === 'routine';
function fullRow(x, ws, sv = false) {
  if (sv && !x.repeat) return anyRow(x);
  if (typeOf(x) === 'repeat') return routineRow(x, ws);
  if (!classic()) return richRow(x);
  if (!unsorted(x)) return taskRow(x);
  return plainRow(x);
}

// ---------- the tab ----------
// (v112) Da fare's lists as tabs under the title (on every screen), each with how many open things it has
function tabList(cur) {
  const nUn = flagCount(); const nShop = live(SH()).filter((i) => !i.checked).length; const items = allItems();
  const l = viewList(); const shown = [...l.filter((v) => v.pin), ...(cur.pin ? [] : [cur])];
  return [...shown.map((v) => ({ label:viewName(v), on:v.id === cur.id, action:'vw-tab', id:v.id, cls:v.pin ? '' : 'loose', sub:classic() ? '' : aboutView(v),
    n:v.id === 'done' ? items.filter((x) => x.done).length || '' : v.id === 'notes' ? notes().length || '' : v.shop ? nShop || '' : items.filter((x) => !x.done && matches(x, v.f || {})).length || '' })),
  { label:`＋ ${t('vwNew')}`, action:'vw-new', id:'', foot:true }, { label:`✎ ${t('vwEdit')}`, action:'vw-views', id:'', foot:true }];
}
const isRoutineList = (v) => { const f = filterOf(v); return (f.type || []).length === 1 && f.type[0] === 'repeat'; };
function head(v, acts = '', after = '') {
  const nV = viewList().filter((y) => y.pin || y.id === v.id).length;
  return pageHead({ title:t('tabTasks'), pickSub:showsText(v), pickTitle:t('vwViews'), pickHint:t('ph_nViews', nV), tabs:tabList(v), acts, after, titlePick:!classic() });
}
// (v138) the row under the title: how it looks ▾ · how it groups ▾ · search · filters. Then, when this view isn't as you
// kept it: keep it, make it a new view, or put it back.
const FILTER_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5h16M7 12h10M10 17.5h4"/></svg>';
const SEARCH_BTN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.500 4.500"/></svg>';
function lookBar(v, L, n) {
  const grouped = !['matrix', 'habit'].includes(L.lay); const open = Boolean(ui.tqOpen || ui.taskQ);
  return `<button type="button" class="btn small lk-b" data-action="lk-lay" aria-haspopup="dialog">${layIcon(L.lay)} ${esc(t(`tv_${L.lay}`))} <i aria-hidden="true">▾</i></button>
    ${grouped ? `<button type="button" class="btn small lk-b lk-by" data-action="lk-by" aria-haspopup="dialog"><span>${esc(byLabel(L.by))}</span> <i aria-hidden="true">▾</i></button>` : ''}<span class="lk-sp"></span>
    ${isWide() ? searchHere(v) : `<button type="button" class="btn small lk-i${open ? ' on' : ''}" data-action="lk-search" aria-expanded="${open}" aria-label="${esc(searchPh(v))}" title="${esc(searchPh(v))}">${SEARCH_BTN}</button>`}
    <button type="button" class="btn small lk-i${n ? ' on' : ''}" data-action="vw-filters" aria-haspopup="dialog" aria-label="${esc(`${t('filters')}${n ? ` · ${n}` : ''}`)}" title="${esc(t('filters'))}">${FILTER_ICO}${n ? `<b>${n}</b>` : ''}</button>`;
}
const searchPh = (v) => t('searchIn', BUILTIN[v.id] ? viewName(v).replace(/^\S+\s/, '') : v.name || viewName(v));
const searchHere = (v) => searchBox({ id: 'task-q', value: ui.taskQ || '', ph: searchPh(v) });
function lookStrip(v) {
  if (!lookChanged(v) && !filtersChanged(v)) return '';
  return `<div class="lk-strip" role="status"><span>${esc(t('lk_changed', viewName(v)))}</span>${canKeep(v) ? `<button type="button" data-action="lk-keep">${esc(t('lk_keep'))}</button>` : ''}<button type="button" data-action="lk-new">${esc(t('lk_new'))}</button><button type="button" class="lk-back" data-action="lk-reset">${esc(t('lk_reset'))}</button></div>`;
}
// (v82) Routines without a rhythm (often «ogni …» lost by the + before v81): set it with one tap, or leave them.
function rhythmCard() {
  const list = noRhythm(); if (!list.length) return '';
  return `<div class="vw-card rh-card"><b>${esc(t('rhTitle', list.length))}</b><small>${esc(t('rhSub'))}</small>
    <ul>${list.map((x) => `<li><span>${esc(x.title)}<small>${esc(fmtDur(x.minutes || 30))} · ${esc(t('wm_anytime'))}</small></span><button class="btn small" type="button" data-action="rh-week" data-id="${esc(x.id)}">${esc(t('rhWeek'))}</button><button class="icon" type="button" data-action="rh-ok" data-id="${esc(x.id)}" aria-label="${esc(t('rhOk'))}" title="${esc(t('rhOk'))}">✕</button></li>`).join('')}</ul>
    <div class="button-row left"><button class="btn small primary" type="button" data-action="rh-all">${esc(t('rhAll'))}</button><button class="btn small" type="button" data-action="rh-none">${esc(t('rhNone'))}</button></div></div>`;
}
export function setWeekly(x) { upsert('tasks', { ...x, repeat: 'times', timesN: 1, timesPer: 'week', pickTime: true, whenMode: 'repeat', due: null }); }
export function viewImpegni() {
  if (!state.settings.dueMig && !classic()) { const vs = state.settings.views; saveSettings({ dueMig: true, ...(vs ? { views: vs.map((x) => (x?.id === 'overview' && (x.by || 'added') === 'added' ? { ...x, by: 'due', dir: 1 } : x)) } : {}) }); } // (v100) Overview by deadline, once
  const v = curView();
  if (v.shop) return `${head(v)}${viewShop()}`; // (v83) the reader says where the list is
  if (v.id === 'notes') return `${head(v, notesSearch())}${notesHtml((ui.taskQ || '').trim())}`; // (v139)
  const f = filterOf(v);
  const q = (ui.taskQ || '').trim();
  const ws = ui.routineWeek || weekStart(today());
  const showDone = f.state?.includes('done');
  const pool = allItems().filter((x) => matches(x, f) && (!q || matchesQ(taskHay(x), q)));
  const list = showDone ? pool : pool.filter((x) => !x.done);
  const done = showDone || (!classic() && viewList().some((y) => y.id === 'done')) ? [] : pool.filter((x) => x.done); // (v117) the done ones live in ✓ Fatte
  const n = nOf(f);
  const changedF = filtersChanged(v); const L = classic() ? { lay: 'list', by: v.by || 'when', dir: v.dir ?? 1, ord: 'std' } : lookOf(v);
  const tools = classic() ? `<div class="task-tools ph-tools">${searchBox({ id: 'task-q', value: ui.taskQ || '' })}
    <button class="btn small tools-btn${n ? ' on' : ''}" type="button" data-action="vw-filters">⇅ ${esc(t('filters'))}${n ? ` · ${n}` : ''}</button>
    <button class="btn small tools-btn" type="button" data-action="vw-sort" aria-label="${esc(t('sortGroup'))}">▤ ${esc(sortLabel(v))}</button></div>`
    : lookBar(v, L, n);
  const after = classic() ? '' : `${!isWide() && (ui.tqOpen || ui.taskQ) ? `<div class="lk-q">${searchHere(v)}</div>` : ''}${lookStrip(v)}`;
  if (v.id === 'done' && !classic()) return `${head(v, searchBox({ id: 'task-q', value: ui.taskQ || '', ph: t('searchIn', t('vw_doneV')) }))}${doneHtml(pool.filter((x) => x.done))}`;
  const note = !classic() && !q && f.cat?.length === 1 && f.cat[0] ? catNoteHtml(f.cat[0]) : ''; // (v139) the category's note
  const nUn = flagCount();
  const card = !v.fixed || q ? '' : classic() ? (nUn ? `<div class="vw-card"><b>${esc(t('nToSort', nUn))}</b><button class="btn small primary" type="button" data-action="vw-triage">${esc(t('sortNow'))}</button></div>` : '') : overviewCards();
  const sv = isSalvate(v);
  const groups = groupsOf(list, L.by, L.dir, L.ord);
  const hasRep = !v.fixed && list.some((x) => typeOf(x) === 'repeat' && (!sv || x.repeat));
  const row = v.fixed ? plainRow : (x) => fullRow(x, ws, sv);
  const fresh = !v.fixed ? [...(ui.justAdded || [])].map((id) => get('tasks', id)).filter((x) => x && list.includes(x)) : [];
  const freshSet = new Set(fresh);
  const body = groups.map((g) => { const l = g.list.filter((x) => !freshSet.has(x)); return l.length ? `<section class="vw-grp"><h3 class="vw-gh${g.key === 'late' && L.by === 'due' ? ' late' : ''}">${esc(g.label)} <small>${l.length}${(() => { const m = classic() ? 0 : l.filter((x) => typeOf(x) !== 'repeat').reduce((n, x) => n + (x.minutes || 30), 0); return m ? ` · ${esc(fmtDur(m))}` : ''; })()}</small></h3><ul class="list tasks${v.fixed ? ' plain' : ' saved routines'}${compactRows() ? ' cmp-rows' : ''}">${l.map(row).join('')}</ul></section>` : ''; }).join('');
  // (v112) Kanban · Matrice · Abitudini instead of the list (the lists, the filters and the search stay)
  if (L.lay !== 'list') return `${head(v, tools, after)}${filterChips(v, f, changedF)}${note}${L.lay === 'boxes' ? boxesView(list, L.by, groups) : L.lay === 'kanban' ? kanbanHtml(list, done, L.by, groups) : L.lay === 'matrix' ? matrixHtml(list) : habitHtml(list)}`;
  return `${head(v, tools, after)}
  ${filterChips(v, f, changedF)}${note}
  ${card}
  ${fresh.length ? `<section class="just-added"><h2 class="part-h ja-h">${esc(t('justAdded'))} <small>${fresh.length}</small></h2><ul class="list tasks fresh">${fresh.map(row).join('')}</ul></section>` : ''}
  ${(hasRep || sv) && !q && !state.settings.rhythmAsked && (v.f?.type || []).join() === 'repeat' ? rhythmCard() : ''}
  ${sv ? `<p class="hint sv-hint">${esc(t('svHint'))}</p>` : ''}
  ${hasRep ? weekHeader(list.filter((x) => typeOf(x) === 'repeat' && (!sv || x.repeat)), ws) : ''}
  ${list.length ? body : `<p class="empty">${esc(q || n ? t('noMatch') : t('vwEmpty'))}</p>`}
  ${hasRep ? legend() : ''}
  ${endedHtml(v)}
  ${done.length ? `<section class="fold-sec grp-sec">${foldBtn('grp_done', t('grp_done'), done.length)}
    ${folded('grp_done') ? '' : `<ul class="list tasks done">${done.slice(0, 50).map((x) => taskRow(x)).join('')}</ul>
    <button class="btn small ghost" type="button" data-action="clear-done">${esc(t('clearDone'))}</button>`}</section>` : ''}`;
}

// (v117) ✓ Fatte: what's done, newest first; ↺ opens it again; 📦 Archivia tutte moves them to the data repo
// (archive/AAAA-MM.json), out of the app; Impostazioni › Archivio brings them back.
function doneHtml(list) {
  const q = (ui.taskQ || '').trim();
  const l = [...list].sort((a, b) => (b.doneAt || b.updatedAt || 0) - (a.doneAt || a.updatedAt || 0));
  const when = (x) => (x.doneAt ? relDay(localDay(x.doneAt)) : '');
  if (!l.length) return `<p class="empty">${esc(q ? t('noMatch') : t('doneEmpty'))}</p><p class="hint dn-hint">${esc(t('doneEmptyHint'))}</p>`;
  return `<div class="dn-head"><small>${esc(t('doneN', l.length))}</small><button class="btn small" type="button" data-action="vw-archive">📦 ${esc(t('archiveAll'))}</button></div>
    <ul class="list tasks done dn-list">${l.slice(0, 200).map((x) => { const c = catsOf(x)[0]; const color = (c && get('categories', c)?.color) || 'var(--line)'; return `<li class="vw-row rr done" style="--c:${esc(color)}"><button class="task-main" type="button" data-action="task-view" data-id="${esc(x.id)}"><span class="item-text">${taskIcon(x)}${esc(x.title)}<small>${esc([when(x), c ? catName(get('categories', c)) : ''].filter(Boolean).join(' · '))}</small></span></button><button class="icon dn-re" type="button" data-action="task-reopen" data-id="${esc(x.id)}" aria-label="${esc(t("reopen"))}" title="${esc(t('reopen'))}">↺</button></li>`; }).join('')}</ul>
    ${l.length > 200 ? `<p class="hint">${esc(t('nMore', l.length - 200))}</p>` : ''}
    <p class="hint dn-hint">${esc(t('archiveHint'))}</p>`;
}
const localDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// (v117) ＋ Nuova vista: a name, what it shows, how it groups
const iconRow = (cur) => `<div class="field-label">${esc(t('vwIcon'))}</div><div class="vw-icons">${['', ...VIEW_ICONS].map((e) => `<button class="vw-ic${(cur || '') === e ? ' on' : ''}" value="ic:${e}" formnovalidate aria-pressed="${(cur || '') === e}" aria-label="${esc(e || t('vwNoIcon'))}">${e || '—'}</button>`).join('')}</div>`;
export function openNewView(draft = { name: '', f: { state: ['toplan', 'planned'] }, by: 'due' }) {
  const f = draft.f;
  const ch = (k, val) => { const on = (f[k] || []).includes(val); return `<button class="fchip${on ? ' on' : ''}" value="f:${k}:${esc(val)}" aria-pressed="${on}" formnovalidate>${esc(valLabel(k, val))}</button>`; };
  const sec = (k, vals) => `<div class="field-label">${esc(t(`vfh_${k}`))}</div><div class="filters">${vals.map((x) => ch(k, x)).join('')}</div>`;
  const n = allItems().filter((x) => matches(x, f) && (f.state?.includes('done') || !x.done)).length;
  const lay = draft.lay === 'habit' && (f.type || []).join() !== 'repeat' ? 'list' : draft.lay || 'list';
  const pick = (k, val, label, on) => `<button class="fchip${on ? ' on' : ''}" value="${k}:${val}" aria-pressed="${on}" formnovalidate>${label}</button>`;
  openModal(`<h2>＋ ${esc(t('vwNew'))}</h2>
    <label>${esc(t('vwName'))}<input name="vname" value="${esc(draft.name)}" placeholder="${esc(t('vwNamePh'))}" autocomplete="off"></label>
    <div class="field-label">${esc(t('lk_lay'))}</div><div class="filters">${TVIEWS.filter((k) => k !== 'habit' || (f.type || []).join() === 'repeat').map((k) => pick('lay', k, `${layIcon(k)} ${esc(t(`tv_${k}`))}`, lay === k)).join('')}</div>
    ${['matrix', 'habit'].includes(lay) ? '' : `<div class="field-label">${esc(t('lk_group'))}</div><div class="filters">${GROUPS.map((k) => pick('by', k, esc(t(`srt_${k}`)), (draft.by === 'saved' ? 'type' : draft.by) === k)).join('')}</div>`}
    ${iconRow(draft.ic)}
    ${sec('type', TYPES)}${sec('state', STATES)}${sec('when', WHENS)}${sec('cat', ['', ...categories().map((c) => c.id)])}${sec('len', LEN_F)}<div class="filters">${ch('quick', '1')}</div>
    <p class="hint">${esc(t('vwMatchN', n))}</p>
    <div class="button-row"><button class="btn primary" value="save">${esc(t('vwSaveView'))}</button><button class="btn ghost" value="cancel" formnovalidate>${esc(t('close'))}</button></div>`, (form, action, e) => {
    e.preventDefault();
    const name = form.vname.value;
    if (action.startsWith('f:')) { const [, k, val] = action.split(':'); const l = f[k] || []; openNewView({ ...draft, name, f: { ...f, [k]: l.includes(val) ? l.filter((y) => y !== val) : [...l, val] } }); return; }
    if (action.startsWith('by:')) { openNewView({ ...draft, name, by: action.slice(3), dir: action === 'by:added' ? -1 : 1 }); return; }
    if (action.startsWith('lay:')) { openNewView({ ...draft, name, lay: action.slice(4) }); return; }
    if (action.startsWith('ic:')) { openNewView({ ...draft, name, ic: action.slice(3) || null }); return; }
    if (action === 'save') {
      if (!name.trim()) { form.vname.focus(); return; }
      const id = `v${Date.now().toString(36)}`;
      saveViews([...viewList(), { id, name: name.trim(), ...(draft.ic ? { ic: draft.ic } : {}), pin: true, f, lay, by: draft.by === 'saved' ? 'type' : draft.by, dir: draft.dir ?? (draft.by === 'added' ? -1 : 1), ord: draft.ord || 'std' }]);
      setView(id); modal.close(); render(); return;
    }
    modal.close();
  }, { cls: 'sheet' });
}

// (v69) Routines that have ended, folded at the bottom of views that show routines: kept, with Riprendi.
function endedHtml(v) {
  const f = filterOf(v);
  if (f.type?.length && !f.type.includes('repeat')) return '';
  const list = endedRoutines().filter((x) => !f.cat?.length || catsOf(x).some((c) => f.cat.includes(c)));
  if (!list.length) return '';
  return `<section class="fold-sec grp-sec">${foldBtn('grp_ended', t('grpEnded'), list.length)}
    ${folded('grp_ended') ? '' : `<ul class="list tasks ended">${list.map((x) => `<li class="vw-row"><span class="vw-rep" aria-hidden="true">↻</span><button class="task-main" type="button" data-action="routine-open" data-id="${esc(x.id)}"><span class="item-text">${esc(x.title)}<small>${esc(x.repeatUntil && (!x.repeatCount || countedOf(x) < x.repeatCount) ? t('endedInfo', relDay(x.repeatUntil), countedOf(x)) : t('endedN', countedOf(x)))}</small></span></button><button class="btn small" type="button" data-action="rt-resume" data-id="${esc(x.id)}">${esc(t('resumeBtn'))}</button></li>`).join('')}</ul>`}</section>`;
}

// ---------- sorting things in place ----------
// (v66) The "when" picks set the due date (no date clears it), and the one already set shows lit.
export const whenDue = (k, td = today()) => (k === 'today' ? td : k === 'tomorrow' ? addDays(td, 1) : k === 'week' ? weekEnd(td) : k === 'next' ? addDays(weekEnd(td), 7) : null);
export function setWhen(x, k) {
  const due = whenDue(k);
  upsert('tasks', k === 'none' ? { ...x, due: null, noDate: true } : { ...x, due: due || x.due || null, noDate: false });
}
export function whenPickOf(x) {
  if (x.noDate && !x.due) return 'none';
  return WHEN_PICKS.find((k) => k !== 'none' && x.due && whenDue(k) === x.due) || null;
}
// A category tapped again comes off (the first one left gives the colour).
export function setCat(x, id) {
  const cs = catsOf(x);
  if (cs.includes(id)) { const rest = cs.filter((c) => c !== id); return upsert('tasks', { ...x, category: rest[0] || null, moreCats: rest.slice(1) }); }
  return upsert('tasks', cs.length ? { ...x, moreCats: [...new Set([...(x.moreCats || []), id])] } : { ...x, category: id });
}
export const setLen = (x, m) => upsert('tasks', { ...x, minutes: m, lenSet: true });
export const LENS = [15, 30, 45, 60, 90, 120];
export const WHEN_PICKS = ['today', 'tomorrow', 'week', 'next', 'none'];
function pickChips(x, k) {
  const ch = (val, label, on) => `<button class="mchip${on ? ' set' : ''}" value="${k}:${esc(val)}">${esc(label)}</button>`;
  if (k === 'cat') return categories().map((c) => ch(c.id, catName(c), catsOf(x).includes(c.id))).join('');
  // (v66) the length it has is always lit, also when it isn't one of the six (20m, 4h…)
  if (k === 'len') { const has = x.lenSet !== false ? x.minutes || 30 : null; const l = has && !LENS.includes(has) ? [...LENS, has].sort((a, b) => a - b) : LENS; return l.map((m) => ch(m, fmtDur(m), has === m)).join('') + (classic() ? '' : ch('other', t('rvOther'), false)); }
  if (classic()) return `${WHEN_PICKS.map((w) => ch(w, t(`wp_${w}`), false)).join('')}${ch('repeat', `↻ ${t('wp_repeat')}`, false)}`;
  const nb = nextPlanned(x.id); const wp = nb ? null : whenPickOf(x);
  return `${WHEN_PICKS.map((w) => ch(w, t(`wp_${w}`), wp === w)).join('')}${ch('grid', nb ? `✓ ${relDay(nb.date)} ${fmtTime(nb.start)}` : t('rvChoose'), Boolean(nb))}`;
}
function applyPick(x, action) {
  const [k, val] = action.split(':');
  if (k === 'cat') setCat(x, val);
  if (k === 'len') { if (val === 'other') return 'other'; setLen(x, Number(val)); }
  if (k === 'when') {
    if (val === 'repeat') return 'repeat';
    if (val === 'grid') return 'grid';
    if (!classic() && whenPickOf(x) === val) upsert('tasks', { ...x, due: null, noDate: false }); // tapped again: off
    else setWhen(x, val);
  }
  return k;
}
// Back from the week grid: a quick pick sets the date; "Altre ripetizioni" opens the task sheet.
async function gridBack(id, how, k, then) {
  if (how === 'quick') setWhen(get('tasks', id), k);
  render();
  if (how === 'more') { const { openTask } = await import('../editors.js'); openTask(get('tasks', id)); return; }
  then();
}
// "Altro…" for the length: a field and OK.
function lenOther(x, back) {
  openModal(`<h2>${esc(x.title)}</h2><label>${esc(t('mLen'))}${durField('rv_len', x.minutes || 30)}</label>
    <div class="button-row"><button class="btn primary" value="ok">${esc(t('rvOk'))}</button><button class="btn ghost" value="back" formnovalidate>${esc(t('back'))}</button></div>`, (form, action, e) => {
    e.preventDefault();
    if (action === 'ok') setLen(get('tasks', x.id), readDur(form, 'rv_len', x.minutes || 30));
    render(); back();
  }, { cls: 'sheet' });
}
export function openPick(id, k) {
  const x = get('tasks', id); if (!x) return;
  openModal(`<h2>${esc(x.title)}</h2><div class="field-label">${esc(t(k === 'cat' ? 'mGroup' : k === 'len' ? 'mLen' : 'mWhen'))}</div>
    <div class="vw-miss big">${pickChips(x, k)}</div>
    <div class="button-row"><button class="btn ghost" value="cancel">${esc(t('close'))}</button></div>`, async (form, action) => {
    const r = applyPick(get('tasks', id), action);
    if (r === 'repeat') { const { openTask } = await import('../editors.js'); setTimeout(() => openTask(get('tasks', id)), 0); }
    if (r === 'grid') { setTimeout(() => openWeekGrid(get('tasks', id), { onClose: (how, k) => gridBack(id, how, k, () => modal.close()) }), 0); }
    if (r === 'other') { setTimeout(() => lenOther(get('tasks', id), () => modal.close()), 0); }
    render();
  }, { cls: 'sheet' });
}
// (v66) "Rivedi": what's still to plan, one at a time, full screen. Every tap saves; tapping again takes it
// off; the length and the when it has are always lit; "Scegli…" opens the week grid.
export function openReview(ids = toPlanList().map((x) => x.id), i = 0) {
  const all = ids.map((id) => get('tasks', id)).filter((x) => x && !x.deleted);
  const x = all[i];
  if (!x) {
    const left = all.filter((y) => !y.done && !nextPlanned(y.id));
    openModal(`<h2>${esc(t('triDone'))}</h2><p class="hint">${esc(t('rvDoneHint', all.length - left.length, left.length))}</p>
      <div class="button-row">${left.length ? `<button class="btn primary" value="auto">✦ ${esc(t('smartTitle'))} (${left.length})</button>` : ''}<button class="btn${left.length ? '' : ' primary'}" value="cancel">${esc(t('close'))}</button></div>`, async (form, action) => {
      if (action === 'auto') { const { openAutoPlanner } = await import('../editors.js'); location.hash = '#/plan'; setTimeout(() => openAutoPlanner(), 50); }
    }, { cls: 'sheet full tri rv' });
    return;
  }
  const nb = nextPlanned(x.id);
  const sec = (k) => `<div class="field-label">${esc(t(k === 'cat' ? 'mGroup' : k === 'len' ? 'mLen' : 'mWhen'))}</div><div class="vw-miss big">${pickChips(x, k)}</div>`;
  openModal(`<p class="hint tri-n">${esc(t('rvN', i + 1, all.length))}</p>
    <div class="rv-dots" aria-hidden="true">${all.map((_, j) => `<i class="${j <= i ? 'on' : ''}"></i>`).join('')}</div>
    <h2 class="tri-t">${esc(x.title)}</h2>
    ${sec('cat')}${sec('len')}${sec('when')}
    ${nb ? `<p class="hint ok-text">${esc(t('rvInPlan', `${relDay(nb.date)} ${fmtTime(nb.start)}`))}</p>` : ''}
    <div class="button-row tri-go"><button class="btn primary" value="next">${esc(t('triNext'))}</button><button class="btn ghost" value="cancel">${esc(t('triStop'))}</button></div>
    <button class="linkish danger-text rv-del" value="del" formnovalidate>${esc(t('rvDel'))}</button>`, (form, action, e) => {
    e.preventDefault();
    if (action === 'next') { openReview(ids, i + 1); render(); return; }
    if (action === 'del') { trashTask(x.id); changed(); openReview(ids.filter((y) => y !== x.id), i); return; }
    const r = applyPick(get('tasks', x.id), action);
    if (r === 'grid') { openWeekGrid(get('tasks', x.id), { onClose: (how, k) => gridBack(x.id, how, k, () => openReview(ids, i)) }); return; }
    if (r === 'other') { lenOther(get('tasks', x.id), () => openReview(ids, i)); return; }
    render(); openReview(ids, i);
  }, { cls: 'sheet full tri rv' });
}
// "Sort now": what's not sorted, one at a time, full screen (classic; v66 has Rivedi).
export function openTriage(ids, i = 0) {
  if (!classic()) { openReview(ids, i); return; }
  ids ||= unsortedList().map((x) => x.id);
  const live1 = ids.map((id) => get('tasks', id)).filter((x) => x && !x.deleted);
  const x = live1[i];
  if (!x) {
    openModal(`<h2>${esc(t('triDone'))}</h2><p class="hint">${esc(t('triDoneHint'))}</p><div class="button-row"><button class="btn primary" value="cancel">${esc(t('close'))}</button></div>`, () => {}, { cls: 'sheet full tri' });
    return;
  }
  const mi = missing(x);
  const sec = (k) => `<div class="field-label">${esc(t(k === 'cat' ? 'mGroup' : k === 'len' ? 'mLen' : 'mWhen'))}${mi.includes(k) ? '' : ' ✓'}</div><div class="vw-miss big">${pickChips(x, k)}</div>`;
  openModal(`<p class="hint tri-n">${esc(t('triN', i + 1, live1.length))}</p><h2 class="tri-t">${esc(x.title)}</h2>
    ${mi.length ? `<p class="hint">${esc(t('triMissing', mi.map((k) => t(k === 'cat' ? 'mGroup' : k === 'len' ? 'mLen' : 'mWhen').toLowerCase()).join(', ')))}</p>` : `<p class="hint ok-text">✓ ${esc(t('triSorted'))}</p>`}
    ${sec('cat')}${typeOf(x) === 'once' ? sec('when') : ''}${sec('len')}
    <div class="button-row tri-go"><button class="btn primary" value="next">${esc(t('triNext'))}</button><button class="btn" value="del">${esc(t('delete'))}</button></div>
    <div class="button-row"><button class="btn ghost" value="cancel">${esc(t('triStop'))}</button></div>`, async (form, action, e) => {
    e.preventDefault();
    if (action === 'next') { openTriage(ids, i + 1); render(); return; }
    if (action === 'del') { trashTask(x.id); changed(); openTriage(ids.filter((y) => y !== x.id), i); return; }
    const r = applyPick(get('tasks', x.id), action);
    if (r === 'repeat') { modal.close(); const { openTask } = await import('../editors.js'); setTimeout(() => openTask(get('tasks', x.id)), 0); render(); return; }
    render(); openTriage(ids, i);
  }, { cls: 'sheet full tri' });
}

// (v91) Overview: «N da completare» (a length or a category missing) with «Completa»; what's still to plan is a
// plain card that goes to the Planner, without a badge.
export function overviewCards({ pane = false } = {}) {
  const nIn = incompleteList().length; const nPl = toPlanList().length;
  return `${nIn ? `<div class="vw-card"><span><b>${esc(t('nToComplete', nIn))}</b><small>${esc(t('toCompleteSub'))}</small></span><button class="btn small primary" type="button" data-action="vw-complete">${esc(t('completeBtn'))}</button></div>` : ''}
    ${nPl ? `<div class="vw-card plain"><b>${esc(t('nToSort', nPl))}</b><a class="btn small" href="#/plan">${esc(t('tabPlan'))} ›</a></div>` : ''}`;
}
// «Completa»: one at a time, asking only for what's missing; it moves on by itself once nothing is.
export function openComplete(ids = incompleteList().map((x) => x.id), i = 0) {
  const list = ids.map((id) => get('tasks', id)).filter((x) => x && !x.deleted);
  const x = list[i];
  if (!x) { modal.close?.(); render(); return; }
  const mi = lacks(x);
  if (!mi.length) { openComplete(ids, i + 1); return; }
  const sec = (k) => `<div class="field-label">${esc(t(k === 'cat' ? 'mGroup' : 'mLen'))}</div><div class="vw-miss big">${pickChips(x, k)}</div>`;
  openModal(`<p class="hint tri-n">${esc(t('cpN', list.slice(i).filter((y) => lacks(y).length).length))}</p><h2 class="tri-t">${esc(x.title)}</h2>
    ${mi.includes('len') ? sec('len') : ''}${mi.includes('cat') ? sec('cat') : ''}
    <p class="hint">${esc(t('cpHint'))}</p>
    <div class="button-row"><button class="btn" value="skip">${esc(t('cpSkip'))}</button><button class="btn ghost" value="stop">${esc(t('close'))}</button></div>`, (form, action, e) => {
    e.preventDefault();
    if (action === 'stop') { modal.close(); render(); return; }
    if (action === 'skip') { openComplete(ids, i + 1); return; }
    const r = applyPick(get('tasks', x.id), action);
    if (r === 'other') { lenOther(get('tasks', x.id), () => openComplete(ids, i)); return; }
    render(); openComplete(ids, i);
  }, { cls: 'sheet tri cp' });
}

// ---------- the sheets: views, filters, order ----------
export function openViews() {
  const l = viewList();
  const row = (v) => `<li class="vw-li" ${v.fixed ? '' : `data-sort-key="${esc(v.id)}"`}>${v.fixed ? '<span class="vw-grip off"></span>' : `<button type="button" class="drag-handle vw-grip" aria-label="${esc(t('dragToMove'))}">⠿</button>`}<label class="check"><input type="checkbox" data-pin="${esc(v.id)}" ${v.pin ? 'checked' : ''} ${v.fixed ? 'disabled' : ''}><span>${esc(viewName(v))}${BUILTIN[v.id] ? ` <small class="vw-builtin">${esc(t('vwBuiltin'))}</small>` : ''}</span></label>
    <span class="vw-li-btns">${v.fixed ? `<small class="hint">${esc(t('vwFixed'))}</small>` : `<button class="icon" value="more:${esc(v.id)}" aria-label="${esc(t('options'))}">⋯</button>`}</span></li>`;
  const gone = goneViews().filter((id) => appOn(BUILTIN[id].app));
  const away = allViews().filter((v) => !appOn(BUILTIN[v.id]?.app));
  openModal(`<h2>✎ ${esc(t('vwViews'))}</h2><p class="hint">${esc(t('vwViewsHint2'))}</p>
    <ul class="list vw-ul">${row(l[0])}</ul><ul class="list vw-ul vw-sort" data-sortable="views">${l.slice(1).map(row).join('')}</ul>
    ${gone.length ? `<div class="field-label">${esc(t('vwGone'))}</div><ul class="list vw-ul">${gone.map((id) => `<li class="vw-li gone"><span>${esc(viewName({ id }))}</span><button class="btn small" value="back:${id}">↺ ${esc(t('vwRestore'))}</button></li>`).join('')}</ul>` : ''}
    ${away.length ? `<p class="hint">${esc(t('vwAway', away.map((v) => viewName(v)).join(', ')))}</p>` : ''}
    <div class="button-row"><button class="btn primary" value="cancel">${esc(t('doneBtn'))}</button></div>`, (form, action, e) => {
    e.preventDefault();
    const [a, id] = action.split(':');
    if (a === 'more') { setTimeout(() => openViewMenu(id), 0); return; }
    if (a === 'back') restoreView(id);
    render(); openViews();
  }, { cls: 'sheet' });
  const form = modal.querySelector('form');
  form.addEventListener('change', (e) => {
    const id = e.target.dataset.pin; if (!id) return;
    patchView(id, { pin: e.target.checked }); render();
  });
  form.addEventListener('sorted', (e) => {
    const keys = e.detail.keys; const cur = viewList();
    saveViews([cur[0], ...keys.map((k) => cur.find((v) => v.id === k)).filter(Boolean)]); render();
  });
}
function openViewMenu(id, ic) {
  const v = viewList().find((y) => y.id === id); if (!v) return;
  const bi = Boolean(BUILTIN[id]); const icon = ic === undefined ? v.ic || '' : ic;
  openModal(`<h2>${esc(viewName(v))}</h2>
    ${bi ? '' : `<label>${esc(t('vwName'))}<input name="name" value="${esc(v.name || viewName(v))}" autocomplete="off"></label>${iconRow(icon)}`}
    <p class="hint">${esc(t(bi ? 'vwTakeAwayHint' : 'vwDelHint'))}</p>
    <div class="button-row">${bi ? '' : `<button class="btn primary" value="save">${esc(t('save'))}</button>`}<button class="btn danger" value="del">${esc(t(bi ? 'vwTakeAway' : 'vwDelete'))}</button><button class="btn ghost" value="back">${esc(t('back'))}</button></div>`, (form, action) => {
    if (action.startsWith('ic:')) { const nm = form.name?.value; setTimeout(() => { openViewMenu(id, action.slice(3)); const i = modal.querySelector('input[name="name"]'); if (i && nm != null) i.value = nm; }, 0); return; }
    if (action === 'save' && form.name?.value.trim()) patchView(id, { name: form.name.value.trim(), ic: icon || null });
    if (action === 'del') { if (bi) takeAwayView(id); else saveViews(viewList().filter((y) => y.id !== id)); if (curView().id === id) setView('overview'); }
    render(); setTimeout(openViews, 0);
  }, { cls: 'sheet' });
}
// (v137) The filters that are on, above the list, each with its ✕. A view that comes with the app shows only what you
// added to it: «Routine» on top of ↻ Routine would say nothing.
function filterChips(v, f, changedF) {
  if (classic()) return changedF ? `<p class="vw-shows"><span class="vw-changed">${esc(t('vwChanged'))}</span></p>` : '';
  const own = BUILTIN[v.id] ? v.f || {} : {};
  const on = ['type', 'state', 'when', 'cat', 'len', 'quick', 'src'].flatMap((k) => (f[k] || []).filter((x) => !(own[k] || []).includes(x)).map((x) => [k, x]));
  if (!on.length) return '';
  const chip = (k, val, label, color = '') => `<button type="button" class="fchip on fx${color ? ' cat' : ''}"${color ? ` style="--c:${esc(color)}"` : ''} data-action="vf-x" data-k="${k}" data-v="${esc(val)}" aria-label="${esc(t('vf_rm', label))}" title="${esc(t('vf_rm', label))}">${color ? '<i class="chip-dot"></i>' : ''}${esc(label)} <span aria-hidden="true">✕</span></button>`;
  return `<div class="filters fx-row">${on.map(([k, x]) => chip(k, x, valLabel(k, x), k === 'cat' && x ? get('categories', x)?.color : '')).join('')}</div>`;
}
export function filterClick(action, d) {
  const v = curView();
  if (action === 'vf-reset') ui.vTemp = null;
  else { const cur = filterOf(v); tryOut(v, { f: { ...cur, [d.k]: (cur[d.k] || []).filter((x) => x !== d.v) } }); }
  render();
}
export function openFilters() {
  const v = curView();
  const f = filterOf(v);
  const ch = (k, val) => { const on = (f[k] || []).includes(val); return `<button class="fchip${on ? ' on' : ''}" value="f:${k}:${esc(val)}" aria-pressed="${on}">${esc(valLabel(k, val))}</button>`; };
  const sec = (k, vals) => `<div class="field-label">${esc(t(`vfh_${k}`))}</div><div class="filters">${vals.map((x) => ch(k, x)).join('')}</div>`;
  const changedF = !sameF(f, v.f);
  openModal(`<h2>⇅ ${esc(t('filters'))} · ${esc(viewName(v))}</h2>
    ${sec('type', TYPES)}${sec('state', STATES)}${sec('when', WHENS)}${sec('cat', ['', ...categories().map((c) => c.id)])}${classic() ? '' : `${sec('len', LEN_F)}<div class="filters">${ch('quick', '1')}</div>`}
    ${classic() ? `<label class="vw-save">${esc(t('vwSaveAs'))}<span class="row"><input name="vname" placeholder="${esc(t('vwNamePh'))}" autocomplete="off"><button class="btn small" value="saveas">＋ ${esc(t('vwSave'))}</button></span></label>` : ''}
    <div class="button-row"><button class="btn primary" value="cancel">${esc(t('vwShow'))}</button>${changedF ? `<button class="btn" value="reset">${esc(t('vwAsBefore'))}</button>` : ''}${classic() && changedF && !v.fixed ? `<button class="btn" value="keep">${esc(t('vwKeep'))}</button>` : ''}</div>`, (form, action, e) => {
    e.preventDefault();
    if (action.startsWith('f:')) {
      const [, k, val] = action.split(':');
      const cur = filterOf(v); const l = cur[k] || [];
      tryOut(v, { f: { ...cur, [k]: l.includes(val) ? l.filter((y) => y !== val) : [...l, val] } });
    }
    if (action === 'reset') tryOut(v, { f: null });
    if (action === 'keep') { patchView(v.id, { f: filterOf(v) }); ui.vTemp = null; }
    if (action === 'saveas') {
      const name = form.vname.value.trim(); if (!name) { form.vname.focus(); return; }
      const id = `v${Date.now().toString(36)}`;
      saveViews([...viewList(), { id, name, pin: true, f: filterOf(v), by: v.by || 'when', dir: v.dir ?? 1 }]);
      ui.vTemp = null; setView(id); modal.close(); render(); return;
    }
    render(); openFilters();
  }, { cls: 'sheet' });
}
// (v138) «Mostra come»: the layouts; a tap uses one. The small options of the one in use stay under it.
export function openLook() {
  const v = curView(); const L = lookOf(v); const rt = isRoutineList(v); const o = layOption(L.lay);
  openModal(`<h2>${esc(t('lk_lay'))}</h2>
    <div class="add-opts">${TVIEWS.filter((k) => k !== 'habit' || rt).map((k) => `<button class="add-opt${k === L.lay ? ' on' : ''}" value="lay:${k}" aria-pressed="${k === L.lay}">${layIcon(k)}<span class="item-text">${esc(t(`tv_${k}`))}<small>${esc(t(`lkH_${k}`))}</small></span></button>`).join('')}</div>
    ${o ? `<div class="field-label">${esc(o[0])}</div><div class="filters">${o[3].map(([val, l]) => `<button class="fchip${val === o[2] ? ' on' : ''}" value="opt:${val}" aria-pressed="${val === o[2]}">${esc(l)}</button>`).join('')}</div>` : ''}
    <div class="button-row"><button class="btn primary" value="cancel">${esc(t('doneBtn'))}</button></div>`, (form, action, e) => {
    e.preventDefault();
    if (action.startsWith('lay:')) { setLook({ lay: action.slice(4) }); modal.close(); render(); return; }
    if (action.startsWith('opt:')) { const val = Number(action.slice(4)); saveSettings({ [o[1]]: o[1] === 'rowsCompact' ? val === 1 : val }); render(); openLook(); }
  }, { cls: 'sheet' });
}
// «Raggruppa per»: a tap groups by it, tapped again it turns the order round; below, what comes first in each group.
export function openGroup() {
  const v = curView(); const L = lookOf(v);
  const opts = [...(v.id === 'routine' ? ['saved'] : []), ...GROUPS];
  openModal(`<h2>${esc(t('lk_group'))}</h2><p class="hint">${esc(t('sortAgainHint'))}</p>
    <div class="add-opts lk-opts">${opts.map((k) => `<button class="add-opt${k === L.by ? ' on' : ''}" value="by:${k}" aria-pressed="${k === L.by}"><span class="item-text">${esc(k === 'saved' ? t('srt_saved') : t(`srt_${k}`))}${k === L.by && !['saved', 'none'].includes(k) ? ` ${L.dir < 0 ? '↓' : '↑'}` : ''}${k === L.by ? `<small>${esc(t(`srtH_${k}`))}</small>` : ''}</span></button>`).join('')}</div>
    ${L.by === 'added' ? '' : `<div class="field-label">${esc(t('lk_ord'))}</div><div class="filters">${ORDS.map((k) => `<button class="fchip${k === L.ord ? ' on' : ''}" value="ord:${k}" aria-pressed="${k === L.ord}">${esc(t(`ord_${k}`))}</button>`).join('')}</div>`}
    <div class="button-row"><button class="btn primary" value="cancel">${esc(t('doneBtn'))}</button></div>`, (form, action, e) => {
    e.preventDefault(); const [a, k] = action.split(':');
    if (a === 'ord') { setLook({ ord: k }); render(); openGroup(); return; }
    if (k === L.by) { if (k !== 'saved') setLook({ dir: -L.dir }); render(); openGroup(); return; }
    setLook({ by: k, dir: k === 'added' ? -1 : 1 }); modal.close(); render();
  }, { cls: 'sheet' });
}
export function openSort() {
  const v = curView(); const by = v.by || 'when'; const dir = v.dir ?? 1;
  openModal(`<h2>▤ ${esc(t('sortGroup'))}</h2><p class="hint">${esc(t('sortAgainHint'))}</p>
    <div class="add-opts">${SORTS.map((k) => `<button class="add-opt${k === by ? ' on' : ''}" value="${k}"><span class="item-text">${esc(t(`srt_${k}`))}${k === by ? ` · ${esc(by === 'added' ? sortLabel(v) : dir < 0 ? '↓' : '↑')}` : ''}<small>${esc(t(`srtH_${k}`))}</small></span></button>`).join('')}</div>
    <div class="button-row"><button class="btn primary" value="cancel">${esc(t('doneBtn'))}</button></div>`, (form, action, e) => {
    e.preventDefault();
    patchView(v.id, action === by ? { dir: -dir } : { by: action, dir: action === 'added' ? -1 : 1 });
    render(); openSort();
  }, { cls: 'sheet' });
}

// ---------- what the + knows about the view you're on ----------
export const catToken = (id) => `#${catName(get('categories', id)).toLowerCase().replace(/\s+/g, '')}`;
export function viewTokens(v = curView()) {
  if (v.shop || v.fixed) return '';
  const f = v.f || {};
  const bits = [...(f.cat || []).filter(Boolean).slice(0, 2).map(catToken)];
  if (f.when?.length && !f.when.includes('none')) bits.push(f.when.includes('today') && f.when.length === 1 ? t('tokToday') : t('tokWeek'));
  return bits.length ? `${bits.join(' ')} ` : '';
}
// Would a thing with these fields show in the view? (the + warns when it wouldn't)
export function wouldShow(v, fields) {
  const f = v.f || {};
  const x = { ...fields, id: '_new', createdAt: Date.now() };
  if (f.cat?.length && !catsOf(x).some((c) => f.cat.includes(c))) return false;
  if (f.when?.length) { const d = x.due; const w = !d ? 'none' : d <= today() ? 'today' : d <= weekEnd() ? 'week' : 'later'; if (!f.when.includes(w)) return false; }
  return true;
}
