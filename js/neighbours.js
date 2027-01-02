// neighbours.js (v142): Ricette and Palestra on the same phone. Android keeps every app's data closed to the others, so
// each of the three leaves one small file open to the other two (apk/android/…/SharedProvider.java, SharedPlugin.java):
// the edits it hasn't got to the server yet. So what you tick in Ricette with no signal shows here at once, and the
// other way round. An edit keeps its name wherever it goes, so the server counts it once whoever brings it; everything
// else comes from the server, as on any other device.
//
// The file: {v: 1, data: {ricette: {who, edits: [{op, c, id, before, after}], server: {url, key}}, palestra: {…}}}.
// `who` is the SHA-256 of the key: edits only pass between apps that use the same data. `server` is there only from the
// app the data belongs to: Everyday can then connect without anything to type.
import { linksOn, linkTo, onChange, takeWaiting, waitingEdits } from './store.js';

// The certificate each app's APK is signed with: another app under the same name is neither read nor let in.
const APPS = {
  ric: { name: 'ricette', app: 'io.github.nannolo45.ricette', cert: '2196a4b5dab1f518d43a813ddad6963d451d71c014769c4e53e72d9d21303130' },
  pal: { name: 'palestra', app: 'io.github.nannolo45.palestra', cert: '' }, // until its certificate is known, it stays out
};
const door = () => (window.Capacitor?.isNativePlatform?.() && window.Capacitor.Plugins?.Shared) || null;
const sha = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, '0')).join('');

const found = {}; // ric | pal → {url, key, name}: the server that app says it uses
export const foundConnection = (id) => found[id] || null;

let last = null; let timer = null;
export function tellNeighbours() { if (door()) timer ||= setTimeout(publish, 150); }
async function publish() {
  timer = null;
  const p = door(); if (!p) return;
  const data = {};
  for (const id of linksOn()) if (APPS[id]) data[APPS[id].name] = { who: await sha(linkTo(id).key), edits: waitingEdits(id) };
  const text = JSON.stringify({ v: 1, data });
  if (text === last) return;
  last = text;
  try { await p.publish({ data: text, allow: Object.values(APPS).filter((a) => a.cert).map(({ app, cert }) => ({ app, cert })) }); } catch (e) { last = null; console.error(e); }
}

// What the other apps are still holding; true when one of them has just said which server it uses. Never stops a sync: an app that isn't here, or doesn't answer, is skipped.
export async function readNeighbours() {
  const p = door(); if (!p) return false;
  const before = JSON.stringify(found);
  await Promise.all(Object.entries(APPS).filter(([, a]) => a.cert).map(async ([id, { name, app, cert }]) => {
    try {
      const { data } = await Promise.race([p.read({ app, cert }), new Promise((ok) => { setTimeout(() => ok({}), 3000); })]);
      const mine = data ? JSON.parse(data) : null;
      const d = mine?.v === 1 ? mine.data?.[name] : null;
      found[id] = d?.server?.url && d.server.key ? { ...d.server, name: new URL(d.server.url).host } : null;
      if (!Array.isArray(d?.edits) || !linksOn().includes(id) || d.who !== await sha(linkTo(id).key)) return;
      await takeWaiting(id, d.edits);
    } catch (e) { console.error(`Nothing read from ${name}`, e); }
  }));
  return JSON.stringify(found) !== before;
}

export function startNeighbours() {
  if (!door()) return;
  onChange(tellNeighbours);
  tellNeighbours();
}
