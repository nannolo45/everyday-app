// connections.js: moved from app.js (v36). See app.js for how the modules fit together.
import { $, esc, hint, small, toast, ui } from './core.js';
import { askScope, openMealPick, openQuickTask, openSpare } from './editors.js';
import { detectLang, getLang, setLang, t } from './i18n.js';
import { setDecimalSeparator } from './parse.js';
import { today } from './plan.js';
import { cancelScheduledSync, render, runSync } from './shell.js';
import { COLLECTIONS, get, live, remove, replaceCollection, resetSharedSettings, RICETTE, saveMeta, saveSettings, state, upsert } from './store.js';
import { isConfigured, pauseSync, resumeSync, testConnection } from './sync.js';
import { updater } from './appupdate.js';
import { gcalKeys, gcalReady, gcalRunning, gcalSyncNow } from './gcal.js';
import { remindDefault, remindLabel, remindOn, REMINDS } from './views/settings.js';

// (v132) The Google keys, kept on this device: the sync runs in the app (no GitHub workflow any more).
function gcalKeysForm(open) {
  const k = gcalKeys();
  const field = (id, label, value, type = 'text') => `<label>${esc(t(label))}<input id="${id}" type="${type}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(value)}"></label>`;
  return `<details class="steps-box" ${open ? 'open' : ''}><summary>${esc(t('gcalKeys'))}</summary>
    ${hint('gcalKeysHint')}
    ${field('gk-id', 'gcalKeyId', k.clientId)}${field('gk-secret', 'gcalKeySecret', k.clientSecret, 'password')}${field('gk-token', 'gcalKeyToken', k.refreshToken, 'password')}
    <div class="button-row"><button class="btn small" type="button" data-action="gcal-keys-save">${esc(t('gcalKeysSave'))}</button></div>
  </details>`;
}

export function gcalSection() {
  const st = get('gcal', 'status');
  const ready = gcalReady();
  const msg = ui.gcalMsg ? `<p class="hint">${esc(typeof ui.gcalMsg === 'string' && ui.gcalMsg.startsWith('!') ? ui.gcalMsg.slice(1) : t(ui.gcalMsg))}</p>` : '';
  if (!st && !ready) {
    return `${hint('gcalIntro')}
      <details class="steps-box"><summary>${esc(t('gcalHow'))}</summary><ol class="steps">${[1, 2, 3, 4].map((i) => `<li>${esc(t(`gcalStep${i}`))}</li>`).join('')}</ol></details>
      ${gcalKeysForm(true)}${msg}`;
  }
  // The last run: this device's, or the one another device wrote in the repository, whichever is newer.
  const runs = [st?.lastRun, state.meta.gcalLastRun].filter(Boolean).map((x) => Date.parse(x));
  const last = runs.length ? Math.max(...runs) : null;
  const err = state.meta.gcalLastRun && Date.parse(state.meta.gcalLastRun) >= (Date.parse(st?.lastRun) || 0) ? state.meta.gcalError : st?.error;
  return `<div class="conn-card">
    <div class="conn-main"><span class="ok-dot ${err || !ready ? 'bad' : ''}"></span><div><b>${last ? esc(t('gcalLast', new Date(last).toLocaleString(getLang()))) : esc(t('gcal'))}</b>
      <small>${st && !err ? esc(t('gcalStats', st.events || 0, (st.imported || []).join(', ') || '—', st.blocks || 0, st.calendar || 'Everyday')) : ''}</small></div></div>
    ${err ? `<p class="conn bad">${esc(err)}</p>` : ''}
    ${!ready ? `<p class="notice warn-amber">${esc(t('gcalNeedsKeys'))}</p>` : ''}
    ${msg}
    <label class="check"><input type="checkbox" id="show-events" ${state.settings.showEvents === false ? '' : 'checked'}> ${esc(t('showEvents'))}</label>
    <label>🔔 ${esc(t('remindDefault'))}<select id="remind-default">${REMINDS.map((m) => `<option value="${m}" ${m === remindDefault() ? 'selected' : ''}>${esc(remindLabel(m))}</option>`).join('')}</select>
      ${small('remindHint')}</label>
    <div class="rm-kinds" role="group" aria-label="${esc(t('remindKinds'))}">${['leave', 'appt', 'rest'].map((k) => `<label class="check"><input type="checkbox" data-remind="${k}" ${remindOn(k) ? 'checked' : ''}> ${esc(t(`remind_${k}`))}</label>`).join('')}</div>
    ${ready ? `<div class="button-row"><button class="btn small" type="button" data-action="gcal-now" ${gcalRunning() ? 'disabled' : ''}>${esc(t(gcalRunning() ? 'gcalRunning' : 'gcalNow'))}</button>
      <button class="btn small ghost" type="button" data-action="gcal-remove">${esc(t('gcalRemove'))}</button></div>
    ${hint('gcalRemoveHint')}` : ''}
    ${gcalKeysForm(!ready)}
  </div>`;
}

// Sync with Google now, from Settings; the result shows under the status.
export async function gcalNow() {
  ui.gcalMsg = 'gcalRunning'; render();
  const res = await gcalSyncNow();
  ui.gcalMsg = res.ok ? 'gcalDone' : res.skipped === 'offline' || res.error === 'network' ? 'err_network' : res.error ? `!${res.error}` : null;
  render();
}

// Saving the keys tries them at once.
export async function saveGcalKeys() {
  const v = (id) => String($(id)?.value || '').trim();
  await saveSettings({ gcalClientId: v('#gk-id'), gcalClientSecret: v('#gk-secret'), gcalRefreshToken: v('#gk-token') });
  if (gcalReady()) await gcalNow(); else { ui.gcalMsg = null; render(); }
}

// Connected = saved and tested (or, for setups from before this check existed, synced at least once).
export function ghConnected() { return isConfigured() && (state.meta.ghOk ?? Boolean(state.meta.lastSync)); }

// Everything this device holds, gone (the repos are untouched): for handing a device to someone
// else, or a fresh start. Settings stay.
export async function wipeLocalData() {
  // A sync still talking to the repository must not bring the data back while the device empties.
  cancelScheduledSync();
  await pauseSync();
  try {
    for (const c of [...COLLECTIONS, ...Object.keys(RICETTE)]) await replaceCollection(c, []);
    await resetSharedSettings();
    await saveSettings({ travelCache: {} });
    await saveMeta({ dirty: false, dirtyShards: {}, syncedShards: {}, lastSync: null, lastError: null, ricetteSynced: null });
    ui.assign = null;
  } finally { resumeSync(); }
}
export async function saveGithub(form, { fresh = null } = {}) {
  const prev = state.settings;
  const next = { owner: form.owner.value.trim(), repo: form.repo.value.trim(), token: form.token.value.trim() || state.settings.token, branch: form.branch.value.trim() || 'main' };
  const switching = prev.owner && prev.repo && (prev.owner !== next.owner || prev.repo !== next.repo) && live('tasks').concat(live('blocks')).length > 0;
  if (switching && fresh === null) {
    // Another repo: the data on this device would otherwise be merged into it (and its calendar
    // and tasks would keep showing until the first successful sync).
    askScope({
      title: t('switchRepoTitle'), thisLabel: t('switchRepoFresh'), followingLabel: t('switchRepoKeep'),
      onThis: () => saveGithub(form, { fresh: true }), onFollowing: () => saveGithub(form, { fresh: false }),
    });
    return;
  }
  // Nothing from the old repository after this: syncing pauses until the new one is saved.
  const moving = switching || Boolean(prev.repo && (prev.repo !== next.repo || prev.owner !== next.owner));
  if (moving) { cancelScheduledSync(); await pauseSync(); }
  try {
    if (fresh) await wipeLocalData();
    await saveSettings(next);
  } finally { if (moving) resumeSync(); }
  const res = await testConnection();
  ui.connMsg = res.ok ? 'connected' : `err_${res.error}`;
  await saveMeta({ ghOk: Boolean(res.ok) });
  if (res.ok) { ui.editGithub = false; toast(t('connected')); }
  render();
  if (res.ok) {
    await runSync();
    ui.connMsg = state.meta.lastError ? `err_${state.meta.lastError}` : 'connected';
    render();
  }
}

// (v95) The repository a Ricette / Palestra form names: «repo», «owner/repo», or the owner typed under
// «Di un altro account GitHub»; and the token for it (empty = the one already saved for it, else the main one).
function extRepo(form, key, tokenKey) {
  let repo = form[key].value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '');
  const owner = form[`${key}Owner`]?.value.trim() || '';
  if (owner && !repo.includes('/') && owner !== String(state.settings.owner || '').trim()) repo = `${owner}/${repo}`;
  const typed = form[`${key}Token`]?.value.trim() || '';
  const own = repo.includes('/') && repo.split('/')[0].trim() !== String(state.settings.owner || '').trim();
  const token = typed || (own ? state.settings[tokenKey] || '' : '');
  return { repo, token };
}

export async function saveRicette(form) {
  const { repo, token } = extRepo(form, 'ricetteRepo', 'ricetteToken');
  if (!repo) return;
  const res = await testConnection(repo, token || null);
  ui.ricMsg = res.ok ? 'connected' : `err_${res.error}`;
  if (res.ok) {
    await saveSettings({ ricetteRepo: repo, ricetteToken: token });
    await runSync();
    // Items added to Everyday's own list before connecting move to Ricette's list.
    const own = live('shopping');
    for (const it of own) upsert('r_shopping', { ...it }, { silent: true });
    for (const it of own) remove('shopping', it.id);
    for (const sh of live('shops')) { upsert('r_shops', { ...sh }, { silent: true }); remove('shops', sh.id); }
    if (own.length) await runSync();
    if (state.meta.lastError) ui.ricMsg = `err_${state.meta.lastError}`;
  }
  render();
}

// (v54) Palestra: the data repository's name (v95: or another account's, see extRepo).
export async function savePalestra(form) {
  const { repo, token } = extRepo(form, 'palestraRepo', 'palestraToken');
  if (!repo) return;
  const res = await testConnection(repo, token || null);
  ui.palMsg = res.ok ? 'connected' : `err_${res.error}`;
  if (res.ok) {
    await saveSettings({ palestraRepo: repo, palestraToken: token });
    await runSync();
    if (state.meta.lastError) ui.palMsg = `err_${state.meta.lastError}`;
  }
  render();
}

export function exportData() {
  const data = {};
  for (const c of COLLECTIONS) data[c] = state[c];
  const text = JSON.stringify(data, null, 2);
  const native = updater(); // (v134) the Android app's web view can't download: Android's «Save as…» instead
  if (native) { native.saveFile({ name: `everyday-backup-${today()}.json`, text }).catch(() => toast(t('au_saveFail'))); return; }
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `everyday-backup-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function applyLang(code) {
  setLang(code || detectLang());
  setDecimalSeparator(getLang() === 'en' ? '.' : ',');
}

// Home-screen shortcuts (long-press the app icon): ?go=today | add | time | meal
export function handleShortcut() {
  const go = new URLSearchParams(location.search).get('go');
  if (!go) return;
  history.replaceState(null, '', location.pathname + (go === 'add' ? '#/tasks' : go === 'today' ? '#/today' : '#/plan'));
  render();
  if (go === 'add') setTimeout(openQuickTask, 50);
  if (go === 'time') setTimeout(openSpare, 50);
  if (go === 'meal') setTimeout(() => openMealPick(today()), 50);
}

// (v134) the Android app passes its own text, button and action (appupdate.js).
export function showUpdateBar({ text = t('newVersion'), label = t('reloadNow'), act = () => location.reload() } = {}) {
  if ($('.update-bar')) return;
  const bar = document.createElement('div');
  bar.className = 'update-bar';
  bar.innerHTML = `<span>${esc(text)}</span><button class="btn small primary" type="button">${esc(label)}</button>`;
  bar.querySelector('button').addEventListener('click', (e) => act(bar, e.currentTarget));
  document.body.append(bar);
}
