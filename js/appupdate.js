// (v134) Updates inside the Android app. The browser version updates through sw.js; the APK has its files inside,
// so here a new version published on GitHub is downloaded next to them (only the files that changed, each checked
// against its git hash) and opened at the next start, or at once from the bar. If it doesn't start, the Android side
// goes back to the previous one (WebVersions.java). When the Android code itself changed (apk/native.json has a
// higher build), the bar offers the new APK instead: Android always asks to confirm that one.
import { APP_VERSION, toast } from './core.js';
import { t } from './i18n.js';
import { showUpdateBar } from './connections.js';

const SITE = 'https://nannolo45.github.io/everyday-app/';
const API = 'https://api.github.com/repos/nannolo45/everyday-app/';
const EVERY = 30 * 60_000;
// What the app loads: the same list as apk/copy-web.mjs.
const PART = /^(index\.html|manifest\.webmanifest|guide-(it|en)\.html|sw\.js|(css|js|icons|guide)\/.+)$/;

export const updater = () => (window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.Updater) || null;
const num = (v) => Number(String(v).replace(/^v/, '')) || 0;
const published = (src) => num(/APP_VERSION = '(v\d+)'/.exec(src)?.[1]);

async function get(url, headers = {}) {
  const res = await fetch(url, { cache: 'no-store', headers, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

let busy = false; let last = 0;

// Resolves to 'web' | 'apk' | 'latest'.
async function look(app) {
  const info = await app.info();
  const now = num(APP_VERSION);
  if (info.waiting > now) { offerWeb(app); }
  const online = published(await (await get(`${SITE}js/core.js?t=${Date.now()}`)).text());
  if (online > Math.max(now, info.waiting) && online !== info.bad) {
    // One commit for everything, so files of two versions never mix.
    const commit = (await (await get(`${API}commits/main`, { Accept: 'application/vnd.github.sha' })).text()).trim();
    const tree = await (await get(`${API}git/trees/${commit}?recursive=1`)).json();
    if (tree.truncated) throw new Error('truncated');
    const files = tree.tree.filter((f) => f.type === 'blob' && PART.test(f.path)).map((f) => ({ path: f.path, sha: f.sha }));
    const version = published(await (await get(`https://raw.githubusercontent.com/nannolo45/everyday-app/${commit}/js/core.js`)).text());
    if (version > now && version !== info.bad) { await app.download({ version, commit, files }); offerWeb(app); return 'web'; }
  }
  if (info.waiting > now) return 'web';
  const apk = await get(`${SITE}apk/native.json?t=${Date.now()}`).then((r) => r.json()).catch(() => ({ build: 0 }));
  if (apk.build > info.build && apk.url && apk.sha256) { offerApk(app, apk); return 'apk'; }
  return 'latest';
}

function offerWeb(app) { showUpdateBar({ act: () => app.apply().catch(() => location.reload()) }); }

function offerApk(app, apk) {
  showUpdateBar({ text: t('au_apk'), label: t('au_install'), act: async (bar, btn) => {
    btn.disabled = true; btn.textContent = t('au_loading');
    try { const r = await app.installApk({ url: apk.url, sha256: apk.sha256 }); if (r?.needsPermission) toast(t('au_allow'), 6000); } catch { toast(t('au_fail')); }
    btn.disabled = false; btn.textContent = t('au_install');
  } });
}

export async function checkAppUpdate(asked = false) {
  const app = updater();
  if (!app || busy || (!asked && Date.now() - last < EVERY)) return;
  busy = true; last = Date.now();
  if (asked) toast(t('au_checking'));
  try { const r = await look(app); if (asked && r === 'latest') toast(t('au_latest')); } catch { last = 0; if (asked) toast(t('au_fail')); }
  busy = false;
}

// At the end of boot(): reaching this point is what tells Android that this version works.
export function startAppUpdates() {
  const app = updater();
  if (!app) return;
  app.ready({ version: num(APP_VERSION) }).catch(() => {});
  setTimeout(checkAppUpdate, 5000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkAppUpdate(); });
}
