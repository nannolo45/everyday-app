// Pure planning logic (no DOM): dates, durations, recurring tasks, day layout, templates.
// Kept separate from app.js so it can be unit-tested in Node.

// ---------- dates (always local time, as YYYY-MM-DD strings) ----------

const pad = (n) => String(n).padStart(2, '0');
export function dateStr(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function parseDate(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function today(now = new Date()) { return dateStr(now); }
export function addDays(s, n) { const d = parseDate(s); d.setDate(d.getDate() + n); return dateStr(d); }
export function weekday(s) { return parseDate(s).getDay(); } // 0 = Sunday
export function isDate(s) { return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s); }
export function nowMinutes(now = new Date()) { return now.getHours() * 60 + now.getMinutes(); }

// ---------- times and durations ----------

// (v82) 24 hours by default; 12 hours (3:30 pm) when chosen in Settings → Planner.
let clock12 = false;
export function setClock12(on) { clock12 = Boolean(on); }
export const isClock12 = () => clock12;
export function fmtTime(min) {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  if (clock12) { const h = Math.floor(m / 60); return `${((h + 11) % 12) + 1}:${pad(m % 60)} ${h < 12 ? 'am' : 'pm'}`; }
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function parseTime(s) {
  const raw = String(s || '').trim().toLowerCase();
  const ap = raw.match(/\s*([ap])\.?\s*m?\.?$/);
  const m = raw.replace(/\s*[ap]\.?\s*m?\.?$/, '').match(/^(\d{1,2})(?:[:.]?(\d{2}))?$/);
  if (!m) return null;
  let h = Number(m[1]); const mi = Number(m[2] || 0);
  if (ap) { if (h < 1 || h > 12) return null; if (ap[1] === 'p' && h < 12) h += 12; if (ap[1] === 'a' && h === 12) h = 0; }
  if (h > 24 || mi > 59) return null;
  return Math.min(1440, h * 60 + mi);
}

export function fmtDur(min) {
  if (!min) return '';
  const h = Math.floor(min / 60); const m = Math.round(min % 60);
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

// "30m", "45min", "1h", "1.5h", "1,5h", "1h30", "1h30m", "90" (minutes)
export function parseDuration(s) {
  const t = String(s || '').trim().toLowerCase().replace(',', '.');
  let m;
  if ((m = t.match(/^(\d+)h\s*(\d+)\s*m?(in)?$/))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = t.match(/^(\d+(?:\.\d+)?)\s*h$/))) return Math.round(Number(m[1]) * 60);
  if ((m = t.match(/^(\d+)\s*(m|min|mins)?$/))) return Number(m[1]);
  return null;
}

// Importance, 1 (very low) to 5 (very high); 3 is normal. Older tasks had a priority
// (1 high, 2 medium, 3 low), which maps onto it.
export const IMPORTANCE = [1, 2, 3, 4, 5];
export function importanceOf(task) {
  const n = Number(task?.importance);
  if (n >= 1 && n <= 5) return n;
  return { 1: 5, 2: 4, 3: 2 }[task?.priority] ?? 3;
}

// Quick add: "Call the dentist 15m !1 #health" -> title, minutes, importance, category name.
// !1 = very important … !5 = not important (!1–!3 as before; the number is the rank).
// Weekday words in the three languages (index = JS weekday, 0 = Sunday).
const DAY_WORDS = [
  // (No two-letter German forms that are also Italian words: "di", "do", "so", "mi", "sa".)
  ['sun', 'sunday', 'dom', 'domenica', 'sonntag'], ['mon', 'monday', 'lun', 'lunedi', 'lunedì', 'mo', 'montag'], ['tue', 'tuesday', 'mar', 'martedi', 'martedì', 'dienstag'],
  ['wed', 'wednesday', 'mer', 'mercoledi', 'mercoledì', 'mittwoch'], ['thu', 'thursday', 'gio', 'giovedi', 'giovedì', 'donnerstag'],
  ['fri', 'friday', 'ven', 'venerdi', 'venerdì', 'fr', 'freitag'], ['sat', 'saturday', 'sab', 'sabato', 'samstag'],
];
const dayIndex = (w) => DAY_WORDS.findIndex((ws) => ws.includes(w.toLowerCase()));
const WEEK_WORDS = ['this week', 'questa settimana', 'diese woche', 'sta settimana'];
const REL_DAYS = { today: 0, oggi: 0, heute: 0, tomorrow: 1, domani: 1, morgen: 1 };
function nextWeekday(from, wd) { let d = from; for (let i = 0; i < 7; i++) { d = addDays(d, 1); if (weekday(d) === wd) return d; } return from; }
// Month words (index + 1 = month), with the usual short forms, in the three languages.
const MONTH_WORDS = [
  ['jan', 'january', 'gen', 'gennaio', 'januar'], ['feb', 'february', 'febbraio', 'februar'], ['mar', 'march', 'marzo', 'mär', 'märz'],
  ['apr', 'april', 'aprile'], ['may', 'mag', 'maggio', 'mai'], ['jun', 'june', 'giu', 'giugno', 'juni'],
  ['jul', 'july', 'lug', 'luglio', 'juli'], ['aug', 'august', 'ago', 'agosto'], ['sep', 'sept', 'september', 'set', 'settembre'],
  ['oct', 'october', 'ott', 'ottobre', 'okt', 'oktober'], ['nov', 'november', 'novembre'], ['dec', 'december', 'dic', 'dicembre', 'dez', 'dezember'],
];
const monthIndex = (w) => MONTH_WORDS.findIndex((ws) => ws.includes(String(w || '').toLowerCase().replace(/\.$/, '')));
// A calendar date: "20 mag", "20 maggio 2027", "20/5", "20/05/2027", "2027-05-20". Without a year: the
// next time that day comes round.
function explicitDate(w1, w2, w3, todayStr) {
  const mk = (y, m, d) => {
    if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const s = `${y}-${pad(m)}-${pad(d)}`;
    return dateStr(parseDate(s)) === s ? s : null; // no 31 April
  };
  const yearOf = (y) => (y == null ? null : y < 100 ? 2000 + y : y);
  const roll = (m, d) => { const y = Number(todayStr.slice(0, 4)); const s = mk(y, m, d); return s && s >= todayStr ? s : mk(y + 1, m, d); };
  let m;
  if ((m = w1.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return { date: mk(Number(m[1]), Number(m[2]), Number(m[3])), used: 1 };
  if ((m = w1.match(/^(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?$/)) && !(m[3] == null && w1.includes('.'))) {
    const y = yearOf(m[3] != null ? Number(m[3]) : null);
    return { date: y ? mk(y, Number(m[2]), Number(m[1])) : roll(Number(m[2]), Number(m[1])), used: 1 };
  }
  if (/^\d{1,2}$/.test(w1) && w2 && monthIndex(w2) >= 0) {
    const y = w3 && /^\d{4}$/.test(w3) ? Number(w3) : null;
    return { date: y ? mk(y, monthIndex(w2) + 1, Number(w1)) : roll(monthIndex(w2) + 1, Number(w1)), used: y ? 3 : 2 };
  }
  return null;
}

// (v81) A rhythm at words[i]: { days: [ISO…], used } or { times, per, used } or { monthly, used }.
const EVERY_W = ['ogni', 'every', 'jeden', 'jede', 'jedes'];
const ALLDAY_W = ['giorno', 'day', 'tag'];
const WD_W = ['feriali', 'feriale', 'weekdays', 'weekday', 'werktags', 'werktag', 'wochentags'];
const WE_W = ['weekend', 'wochenende', 'fine-settimana'];
const MONTH_W = ['mese', 'month', 'monat'];
const AND_W = ['e', 'and', 'und', ',', '+'];
const TIMES_W = ['volte', 'volta', 'times', 'time', 'mal', 'x', '×'];
const PER_W = { settimana: 'week', sett: 'week', week: 'week', woche: 'week', mese: 'month', month: 'month', monat: 'month' };
function repeatAt(words, i) {
  const lw = (k) => String(words[k] || '').toLowerCase().replace(/[,.]$/, '');
  const ALL7 = [1, 2, 3, 4, 5, 6, 7];
  // "3 volte a settimana", "3x a settimana", "3 times a week", "3 mal pro Woche", "3x/settimana"
  let m = lw(i).match(/^(\d{1,2})(x|×)?(?:\/(\S+))?$/);
  if (m && Number(m[1]) >= 1) {
    let k = i + 1;
    if (!m[2] && TIMES_W.includes(lw(k))) k++; else if (!m[2]) return null;
    if (m[3] && PER_W[m[3]]) return { times: Number(m[1]), per: PER_W[m[3]], used: k - i };
    if (['a', 'al', 'alla', 'per', 'pro', 'in', 'each', 'every', 'ogni', 'im', 'la', 'the'].includes(lw(k))) k++;
    if (['a', 'the'].includes(lw(k))) k++;
    if (PER_W[lw(k)]) return { times: Number(m[1]), per: PER_W[lw(k)], used: k - i + 1 };
    return null;
  }
  if (['daily', 'täglich', 'quotidianamente'].includes(lw(i))) return { days: ALL7, used: 1 };
  if (lw(i) === 'tutti' && lw(i + 1) === 'i' && lw(i + 2) === 'giorni') return { days: ALL7, used: 3 };
  if (['nei', 'i'].includes(lw(i)) && WD_W.includes(lw(i + 1)) && (lw(i) === 'nei' || lw(i + 1) === 'feriali')) return null;
  if (!EVERY_W.includes(lw(i))) return null;
  const nx = lw(i + 1);
  if (ALLDAY_W.includes(nx)) return WD_W.includes(lw(i + 2)) ? { days: [1, 2, 3, 4, 5], used: 3 } : { days: ALL7, used: 2 };
  if (WD_W.includes(nx)) return { days: [1, 2, 3, 4, 5], used: 2 };
  if (WE_W.includes(nx)) return { days: [6, 7], used: 2 };
  if (MONTH_W.includes(nx)) return { monthly: true, used: 2 };
  if (dayIndex(nx) < 0) return null;
  const days = []; let k = i + 1;
  for (;;) {
    if (dayIndex(lw(k)) >= 0) { days.push(((dayIndex(lw(k)) + 6) % 7) + 1); k++; continue; }
    if (AND_W.includes(lw(k)) && dayIndex(lw(k + 1)) >= 0) { k++; continue; }
    break;
  }
  return { days: [...new Set(days)].sort((a, b) => a - b), used: k - i };
}

// "Dentist 1h !2 #health @Via Roma 12 fri" → title, length, importance, category, place, due.
// Also "entro ven" / "by fri" (due), "ogni lun" / "every mon" (weekly), "domani" / "tomorrow",
// a date ("20 mag", "20/5/2027") and a time ("21:00", "alle 21", "at 9").
// skip (v133): kinds to leave in the name: 'when' (day, time, rhythm), 'len', 'imp', 'cat', 'place'.
export function quickAdd(text, todayStr = today(), skip = []) {
  const on = (k) => !skip.includes(k); const W = on('when');
  const out = { title: '', minutes: null, priority: 0, importance: null, category: null, place: null, due: null, repeat: null, repeatDays: null, time: null };
  let str = String(text || '').trim();
  const at = on('place') && str.match(/(?:^|\s)@(.+?)(?=\s(?:[!#]\S|\d+\s?(?:h|m|min)\b)|$)/i);
  let tail = [];
  if (at) {
    const pw = at[1].trim().split(/\s+/);
    // A day word at the end ("@Via Roma 12 fri", "@Posta entro ven") belongs to the task, not the place.
    while (pw.length > 1 && (dayIndex(pw[pw.length - 1]) >= 0 || REL_DAYS[pw[pw.length - 1].toLowerCase()] != null || ['entro', 'by', 'bis', 'ogni', 'every', 'jeden'].includes(pw[pw.length - 1].toLowerCase()) || /^\d{1,2}:\d{2}$/.test(pw[pw.length - 1]))) tail.unshift(pw.pop());
    out.place = pw.join(' ').replace(/,$/, '');
    str = str.replace(at[0], ' ');
  }
  const words = [...str.split(/\s+/).filter(Boolean), ...tail];
  const kept = [];
  const TIME_PREP = ['alle', 'at', 'um', 'ore'];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]; let m; let n;
    const lw = w.toLowerCase();
    const ed = out.due || !W ? null : explicitDate(w, words[i + 1] || '', words[i + 2] || '', todayStr);
    if (ed?.date && (kept.length || ed.used > 1 || /\D/.test(w))) { out.due = ed.date; i += ed.used - 1; }
    else if (W && out.time == null && (m = w.match(/^(\d{1,2}):(\d{2})$/)) && Number(m[1]) < 24 && Number(m[2]) < 60) out.time = Number(m[1]) * 60 + Number(m[2]);
    else if (W && out.time == null && TIME_PREP.includes(lw) && words[i + 1] && (m = words[i + 1].match(/^(\d{1,2})(?:[:.](\d{2}))?$/)) && Number(m[1]) < 24) { out.time = Number(m[1]) * 60 + Number(m[2] || 0); i++; }
    else if (on('len') && out.minutes == null && /^\d/.test(w) && /[hm]|min/i.test(w) && parseDuration(w) != null) out.minutes = parseDuration(w);
    else if (on('imp') && !out.importance && (m = w.match(/^!([1-5])$/))) { out.importance = 6 - Number(m[1]); out.priority = Number(m[1]) <= 3 ? Number(m[1]) : 0; }
    else if (on('cat') && (m = w.match(/^#(\S+)$/))) { if (!out.category) out.category = m[1]; else (out.moreCats ||= []).push(m[1]); }
    else if (W && !out.repeat && (n = repeatAt(words, i))) {
      // (v81) "ogni gio", "ogni mar gio", "ogni giorno", "feriali", "3 volte a settimana", "ogni mese"
      i += n.used - 1;
      if (n.times) { out.repeat = 'times'; out.timesN = n.times; out.timesPer = n.per; continue; }
      out.repeat = n.monthly ? 'monthly' : 'weekly';
      if (!n.monthly) out.repeatDays = n.days;
      if (!n.monthly) { const first = [0, 1, 2, 3, 4, 5, 6].map((k) => addDays(todayStr, k)).find((d) => n.days.includes(((weekday(d) + 6) % 7) + 1)); out.due = out.due || first; } else out.due = out.due || todayStr;
    }
    else if (W && !out.due && ['entro', 'by', 'bis'].includes(lw) && words[i + 1] && (dayIndex(words[i + 1]) >= 0 || REL_DAYS[words[i + 1].toLowerCase()] != null)) { const n = words[i + 1].toLowerCase(); out.due = REL_DAYS[n] != null ? addDays(todayStr, REL_DAYS[n]) : nextWeekday(todayStr, dayIndex(n)); i++; }
    else if (W && !out.due && WEEK_WORDS.includes(`${lw} ${(words[i + 1] || '').toLowerCase()}`)) { out.due = addDays(weekStartOf(todayStr), 6); i++; } // (v55) "questa settimana": by Sunday
    else if (W && !out.due && REL_DAYS[lw] != null) out.due = addDays(todayStr, REL_DAYS[lw]);
    else if (W && !out.due && dayIndex(lw) >= 0 && kept.length) out.due = nextWeekday(todayStr, dayIndex(lw));
    else kept.push(w);
  }
  out.title = kept.join(' ');
  return out;
}

// ---------- recurring tasks ----------

export const REPEATS = ['daily', 'weekdays', 'weekly', 'monthly'];

// ---------- recurrence ----------
// A recurring task has `repeat` (daily | weekdays | weekly | monthly), `every` (1 = each, 2 = every
// other…), for weekly `repeatDays` (ISO weekdays, Monday = 1; empty = the start date's weekday), an
// optional `repeatUntil` (last date) and `skipped` dates. `seriesFrom` is the first occurrence (the
// due date when the rule was set); `due` is the next one still to do.
export const isoDay = (s) => ((weekday(s) + 6) % 7) + 1;
const weekStartOf = (s) => addDays(s, -(isoDay(s) - 1));
const monthsBetween = (a, b) => { const x = parseDate(a); const y = parseDate(b); return (y.getFullYear() - x.getFullYear()) * 12 + (y.getMonth() - x.getMonth()); };
const sameDayOfMonth = (anchor, s) => { const d = parseDate(anchor).getDate(); const m = parseDate(s); const last = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate(); return m.getDate() === Math.min(d, last); };

// (v54) A rule can change on a date: `next` {from, repeat, repeatDays, timesN, pickTime, seriesTime…}
// takes over from `from` on (Palestra's plan made active "from Monday"). ruleAt gives the rule of a day.
export function ruleAt(task, s) {
  const nx = task?.next;
  return nx?.from && s >= nx.from ? { ...task, ...nx, next: null, seriesFrom: nx.from, due: nx.from } : task;
}
// Is `s` an occurrence of the task's rule? (Ignores `skipped` and `repeatUntil`.)
export function isOccurrence(task, s) {
  if (task.next?.from && s >= task.next.from) return isOccurrence(ruleAt(task, s), s);
  if (task.repeat && (task.extraDates || []).includes(s)) return true; // (v118) a day in more, besides the rhythm
  const anchor = task.seriesFrom || task.due;
  if (!task.repeat || !anchor || s < anchor) return false;
  const n = Math.max(1, Number(task.every) || 1);
  const days = Math.round((parseDate(s) - parseDate(anchor)) / 864e5);
  switch (task.repeat) {
    case 'daily': return days % n === 0;
    case 'weekdays': return ![0, 6].includes(weekday(s));
    case 'weekly': {
      const set = (task.repeatDays || []).length ? task.repeatDays : [isoDay(anchor)];
      if (!set.includes(isoDay(s))) return false;
      const weeks = Math.round((parseDate(weekStartOf(s)) - parseDate(weekStartOf(anchor))) / (7 * 864e5));
      return weeks % n === 0;
    }
    case 'monthly': { const m = monthsBetween(anchor, s); return m % n === 0 && sameDayOfMonth(anchor, s); }
    default: return false;
  }
}
// (v53) A routine can rest for a while: `pauses` [{from, to}] (`to` empty = until you resume).
export const inPause = (task, d) => (task.pauses || []).some((p) => p.from && d >= p.from && (!p.to || d <= p.to));
// The occurrences between two dates (inclusive), honouring `skipped`, `repeatUntil` and `pauses`.
export function occurrences(task, from, to) {
  const out = [];
  const nx = task.next?.from && REPEATS.includes(task.next.repeat) ? task.next : null;
  if (!REPEATS.includes(task.repeat) && !nx) return out;
  const anchor = REPEATS.includes(task.repeat) ? (task.seriesFrom || task.due) : nx.from;
  if (!anchor) return out;
  const ex0 = [...(task.extraDates || [])].sort()[0]; // (v118) days in more can come before the first turn
  const first = ex0 && ex0 < anchor ? ex0 : anchor;
  const start = from > first ? from : first;
  const end = task.repeatUntil && task.repeatUntil < to ? task.repeatUntil : to;
  const skip = new Set(task.skipped || []);
  for (let d = start; d <= end; d = addDays(d, 1)) if (isOccurrence(task, d) && !skip.has(d) && !inPause(task, d)) out.push(d);
  return out;
}
// The next occurrence strictly after `after` (within two years), or null.
export function nextOccurrence(task, after) {
  const [d] = occurrences(task, addDays(after, 1), addDays(after, 731));
  return d || null;
}
// Completing a recurring task moves it to its next date after today.
export function nextDue(repeat, due, todayStr, task = null) {
  const tk = task || { repeat, due, seriesFrom: due };
  const from = due && due > todayStr ? due : todayStr;
  return nextOccurrence({ ...tk, repeat: tk.repeat || repeat, due: tk.due || due }, from);
}

export function completeTask(task, todayStr, now = Date.now()) {
  if (task.repeat && REPEATS.includes(task.repeat)) {
    const due = nextDue(task.repeat, task.due, todayStr, task);
    const { stepsDone, ...fresh } = task; void stepsDone; // the next time starts from the first step
    return due ? { ...fresh, done: false, lastDone: todayStr, due } : { ...task, done: true, doneAt: now, lastDone: todayStr }; // the series is over
  }
  return { ...task, done: true, doneAt: now };
}

export function reopenTask(task) {
  const { doneAt, stepsDone, ...rest } = task; void stepsDone; // reopened: every step counts again
  return { ...rest, done: false };
}

// Order: overdue first, then importance (most important first), then due date, then oldest first.
export function sortTasks(tasks, todayStr) {
  const key = (t) => [
    t.due && t.due < todayStr ? 0 : 1,
    6 - importanceOf(t),
    t.due || '9999-99-99',
    t.createdAt || 0,
    t.id || '', // last tie-break, so the order never changes between redraws
  ];
  return [...tasks].sort((a, b) => {
    const ka = key(a); const kb = key(b);
    for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
    return 0;
  });
}

// Groups for the task list.
export function groupTasks(tasks, todayStr) {
  const g = { overdue: [], today: [], upcoming: [], anytime: [], done: [] };
  for (const t of tasks) {
    if (t.done) g.done.push(t);
    else if (!t.due) g.anytime.push(t);
    else if (t.due < todayStr) g.overdue.push(t);
    else if (t.due === todayStr) g.today.push(t);
    else g.upcoming.push(t);
  }
  for (const k of ['overdue', 'today', 'upcoming', 'anytime']) g[k] = sortTasks(g[k], todayStr);
  g.done.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  return g;
}

// ---------- day layout ----------

// Places overlapping blocks side by side: adds {col, cols} to each block.
export function layoutBlocks(blocks) {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.minutes - a.minutes);
  const out = [];
  let cluster = []; let clusterEnd = -1; let colEnds = [];
  const flush = () => {
    const cols = colEnds.length;
    for (const b of cluster) b.cols = cols;
    cluster = []; colEnds = [];
  };
  for (const blk of sorted) {
    const b = { ...blk };
    const end = b.start + Math.max(b.minutes, 1);
    if (b.start >= clusterEnd) { flush(); clusterEnd = -1; }
    let col = colEnds.findIndex((e) => e <= b.start);
    if (col < 0) { col = colEnds.length; colEnds.push(end); } else colEnds[col] = end;
    b.col = col;
    cluster.push(b); out.push(b);
    clusterEnd = Math.max(clusterEnd, end);
  }
  flush();
  return out;
}

export function snapTo(min, snap) { return Math.round(min / snap) * snap; }

// First gap of `minutes` at or after `from`, within the day. Null if the day is full.
export function freeSlot(blocks, minutes, { from = 0, dayStart = 0, dayEnd = 1440, snap = 15 } = {}) {
  const busy = blocks.map((b) => [b.start, b.start + b.minutes]).sort((a, b) => a[0] - b[0]);
  let start = Math.ceil(Math.max(from, dayStart) / snap) * snap;
  for (;;) {
    const clash = busy.find(([s, e]) => s < start + minutes && e > start);
    if (!clash) break;
    start = Math.ceil(clash[1] / snap) * snap;
  }
  return start + minutes <= dayEnd ? start : null;
}

export function dayTotals(blocks) {
  let planned = 0; let done = 0;
  for (const b of blocks) { planned += b.minutes; if (b.done) done += b.minutes; }
  return { planned, done };
}

// ---------- day templates ----------
// A template is {id, name, days: [weekday numbers to apply automatically], blocks: [{start, minutes, title, category}]}
// Edited as text, one block per line:  "07:00 30m Morning routine #health"  or  "07:00-07:30 Morning routine"

export function parseTemplateLines(text) {
  const out = [];
  for (const raw of String(text || '').split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(\d{1,2}[:.]\d{2}|\d{1,2})(?:\s*-\s*(\d{1,2}[:.]\d{2}|\d{1,2}))?\s+(.*)$/);
    if (!m) continue;
    const start = parseTime(m[1]);
    if (start == null) continue;
    const words = m[3].split(/\s+/);
    let minutes = m[2] ? parseTime(m[2]) - start : null;
    let category = null;
    const rest = [];
    for (const w of words) {
      const c = w.match(/^#(\S+)$/);
      if (c && !category) category = c[1];
      else if (minutes == null && /^\d/.test(w) && parseDuration(w) != null) minutes = parseDuration(w);
      else rest.push(w);
    }
    if (!minutes || minutes < 0) minutes = 30;
    const title = rest.join(' ').trim();
    if (title) out.push({ start, minutes, title, category });
  }
  return out.sort((a, b) => a.start - b.start);
}

export function formatTemplateLines(blocks, categoryName = (c) => c) {
  return [...blocks].sort((a, b) => a.start - b.start).map((b) => {
    const cat = b.category ? ` #${String(categoryName(b.category)).replace(/\s+/g, '')}` : '';
    return `${fmtTime(b.start)}-${fmtTime(b.start + b.minutes)} ${b.title}${cat}`;
  }).join('\n');
}

// Block ids from a template are fixed per day, so applying the same template twice,
// or on two devices at once, never makes duplicates.
export function templateBlockId(tplId, date, i) { return `t${tplId}_${date.replace(/-/g, '')}_${i}`; }

export function templateBlocks(tpl, date) {
  return (tpl.blocks || []).map((b, i) => {
    const rec = {
      id: templateBlockId(tpl.id, date, i), date, start: b.start, minutes: b.minutes,
      title: b.title, category: b.category || null, templateId: tpl.id, done: false,
    };
    if (b.taskId) rec.taskId = b.taskId; // e.g. "Gym", so its preparation and checklist come along
    if (b.kind === 'meal') {
      Object.assign(rec, { kind: 'meal', servings: b.servings, recipes: b.recipes || (b.recipeId ? [{ recipeId: b.recipeId, servings: b.servings }] : []) });
    }
    return rec;
  });
}

// Templates set to apply on this weekday.
export function autoTemplatesFor(templates, date) {
  const wd = weekday(date);
  return templates.filter((t) => Array.isArray(t.days) && t.days.includes(wd));
}
