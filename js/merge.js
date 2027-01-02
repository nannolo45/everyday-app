// merge.js (v140): one edit, put on top of a record that may have changed meanwhile. Used by the app and by the
// server (server/server.mjs), so both always reach the same result.
//
// An edit is {before, after}: the record as the device saw it, and as it left it. If the record is still `before`,
// the edit is simply applied. If another device changed it too, the two edits are joined field by field: a title
// changed on the phone and a time changed on the computer both stay. Only when both changed the same field does
// the newest win (and the server keeps the other version, see `conflicts` there).

const isObj = (x) => Boolean(x) && typeof x === 'object' && !Array.isArray(x);
const NONE = Symbol('none');

export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const ka = Object.keys(a).filter((k) => a[k] !== undefined); const kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => same(a[k], b[k]));
}

// Fields that only make sense together: when both sides touched any of them, all come from the newest edit
// (never the day of one move with the hour of another).
const TOGETHER = [['date', 'start'], ['done', 'doneAt', 'outcome', 'missedAt'], ['startedAt', 'endedAt', 'pausedAt', 'pausedMs']];
// (v141) The same for one collection only, by its name on the server: Ricette's and Palestra's too. A recipe's step photos
// go with its steps by position; a preference is one value (never the days of one plan with the start of another).
const TOGETHER_IN = { recipes: [['steps', 'stepPhotos']], prefs: [['value']], pantry: [['qty', 'unit', 'track', 'level']], shopping: [['qty', 'unit']] };
const groupsOf = (c) => [...TOGETHER, ...(TOGETHER_IN[c.replace(/^[rp]_/, '')] || [])];

const allIds = (l) => l.every((x) => isObj(x) && x.id != null) && new Set(l.map((x) => x.id)).size === l.length;
// Lists of names or ids (categories, skipped days); a pair of times is one value, not a list.
const allNames = (l) => l.every((x) => typeof x === 'string' && !/^\d{1,2}:\d{2}$/.test(x)) && new Set(l).size === l.length;

// A list: what either side added, minus what either side took away, in the newest edit's order.
function mergeList(before, mine, theirs, mineWins, key, log) {
  const at = (l) => new Map(l.map((x) => [key(x), x]));
  const b = at(before); const m = at(mine); const th = at(theirs);
  const [first, second] = mineWins ? [mine, theirs] : [theirs, mine];
  const out = [];
  for (const k of new Set([...first, ...second].map(key))) {
    const v = mergeValue(b.has(k) ? b.get(k) : NONE, m.has(k) ? m.get(k) : NONE, th.has(k) ? th.get(k) : NONE, mineWins, log);
    if (v !== NONE) out.push(v);
  }
  return out;
}

function mergeValue(before, mine, theirs, mineWins, log) {
  if (same(mine, theirs)) return theirs;
  if (same(mine, before)) return theirs;
  if (same(theirs, before)) return mine;
  const b = before === NONE ? undefined : before;
  if (isObj(mine) && isObj(theirs)) return mergeFields(isObj(b) ? b : {}, mine, theirs, mineWins, log);
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const base = Array.isArray(b) ? b : [];
    const lists = [base, mine, theirs];
    if (lists.every(allIds)) return mergeList(base, mine, theirs, mineWins, (x) => x.id, log);
    if (lists.every(allNames)) return mergeList(base, mine, theirs, mineWins, (x) => x, log);
  }
  log.lost = true;
  return mineWins ? mine : theirs;
}

const field = (o, k) => (o[k] === undefined ? NONE : o[k]);
function mergeFields(before, mine, theirs, mineWins, log) {
  const out = {};
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const v = mergeValue(field(before, k), field(mine, k), field(theirs, k), mineWins, log);
    if (v !== NONE) out[k] = v;
  }
  return out;
}

// → {rec, lost}: the record to keep, and whether something one side wrote isn't in it.
// `times` (the server has it): when each field of `current` was last changed, `*` for the rest. Without it the whole
// record's time stands in, and an old title could win because something else in the record changed later.
// `c` is the collection, for its own rules (Everyday's names for the other apps' collections, r_… and p_…, count as theirs).
// `current` is null when the record isn't there; `before` is null when the device had never seen it.
export function mergeEdit(before, after, current, times = null, c = '') {
  if (!current || (before && same(before, current)) || same(after, current)) return { rec: after, lost: false };
  const mineWins = (after.updatedAt || 0) > (current.updatedAt || 0);
  // Nothing in common to compare with, or a deletion on either side: one of the two, whole.
  if (!before || before.deleted || after.deleted || current.deleted) return { rec: mineWins ? after : current, lost: !(after.deleted && current.deleted) };
  const log = { lost: false };
  const rec = {};
  const wins = (...keys) => (after.updatedAt || 0) > (times ? Math.max(...keys.map((k) => times[k] ?? times['*'] ?? 0)) : current.updatedAt || 0);
  const skip = new Set(['updatedAt']);
  for (const group of groupsOf(c)) {
    const touched = (x) => group.some((k) => !same(field(before, k), field(x, k)));
    if (!touched(after) || !touched(current)) continue;
    if (group.some((k) => !same(field(after, k), field(current, k)))) log.lost = true;
    const mine = wins(...group);
    for (const k of group) { skip.add(k); const v = (mine ? after : current)[k]; if (v !== undefined) rec[k] = v; }
  }
  for (const k of new Set([...Object.keys(current), ...Object.keys(after)])) {
    if (skip.has(k)) continue;
    const v = mergeValue(field(before, k), field(after, k), field(current, k), wins(k), log);
    if (v !== NONE) rec[k] = v;
  }
  const newest = Math.max(after.updatedAt || 0, current.updatedAt || 0);
  const strip = ({ updatedAt, ...x }) => { void updatedAt; return x; };
  // A mix of the two is a version of its own, newer than both.
  rec.updatedAt = same(rec, strip(after)) || same(rec, strip(current)) ? newest : newest + 1;
  return { rec, lost: log.lost };
}

// The times after `rec` took the place of `current` because of an edit made at `at`.
export function newTimes(times, current, rec, at) {
  if (!current || current.deleted || rec.deleted) return { '*': at };
  const out = { ...times };
  for (const k of new Set([...Object.keys(current), ...Object.keys(rec)])) if (k !== 'updatedAt' && !same(current[k], rec[k])) out[k] = at;
  return out;
}
