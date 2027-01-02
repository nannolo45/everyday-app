import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { makeServer } from '../server.mjs';

let app; let url; let key; let other; let dir;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'everyday-'));
  app = makeServer({ dir });
  key = app.users.add('tom'); other = app.users.add('friend');
  await new Promise((ok) => { app.server.listen(0, '127.0.0.1', ok); });
  url = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => { app.close(); rmSync(dir, { recursive: true }); });

const req = async (method, path, body, k = key) => {
  const res = await fetch(`${url}/api/${path}`, { method, headers: { Authorization: `Bearer ${k}` }, body: body && JSON.stringify(body) });
  return { status: res.status, json: await res.json() };
};
let n = 0;
const op = (id, before, rec) => ({ op: `op${++n}`, c: 'tasks', id, before, after: { id, updatedAt: 1000 + n * 10, ...rec } });
const sync = async (ops = [], pos = { cursor: 0, tag: '' }, k = key) => (await req('POST', 'sync', { ...pos, ops }, k)).json;

test('no key, or a wrong one: nothing', async () => {
  assert.equal((await req('GET', 'me', null, 'nope')).status, 401);
  assert.equal((await req('POST', 'sync', { cursor: 0, ops: [] }, '')).status, 401);
});
test('an edit sent twice counts once', async () => {
  const a = op('once', null, { title: 'A' });
  const r1 = await sync([a]);
  await sync([op('once', a.after, { title: 'B' })], r1);
  const r3 = await sync([a], r1); // the first answer got lost: sent again
  assert.equal(r3.records.find((x) => x.rec.id === 'once').rec.title, 'B');
});
test('two devices, different fields: both stay; same field: the other version is kept aside', async () => {
  const a = op('two', null, { title: 'T', minutes: 30 }); await sync([a]);
  await sync([op('two', a.after, { title: 'T', minutes: 60 })]);
  const r = await sync([op('two', a.after, { title: 'T2', minutes: 30 })]);
  const rec = r.records.find((x) => x.rec.id === 'two').rec;
  assert.deepEqual([rec.title, rec.minutes], ['T2', 60]);
  await sync([op('two', a.after, { title: 'T3', minutes: 30 })]);
  const c = app.dbOf('tom').conflicts()[0];
  assert.deepEqual([JSON.parse(c.had).title, JSON.parse(c.kept).title], ['T2', 'T3']);
  assert.ok(app.dbOf('tom').history('tasks', 'two').length >= 4);
});
test('the same field on two devices: the newest change of that field, whatever else changed later', async () => {
  const a = op('fld', null, { title: 'T', minutes: 30, updatedAt: 100 }); await sync([a]);
  const b = op('fld', a.after, { title: 'early', minutes: 30, updatedAt: 200 }); await sync([b]);
  await sync([op('fld', b.after, { title: 'early', minutes: 60, updatedAt: 400 })]);
  const r = await sync([op('fld', a.after, { title: 'later', minutes: 30, updatedAt: 300 })]);
  const rec = r.records.find((x) => x.rec.id === 'fld').rec;
  assert.deepEqual([rec.title, rec.minutes], ['later', 60]);
});
test('only what changed since comes down, and an edit that lost is corrected', async () => {
  const a = op('lose', null, { title: 'now', updatedAt: 9000 });
  const pos = await sync([a]);
  assert.equal((await sync([], pos)).records.length, 0);
  const r = await sync([op('lose', null, { title: 'older', updatedAt: 5 })], pos);
  assert.equal(r.records[0].rec.title, 'now');
});
test('moving from GitHub on a second device joins with the version both started from', async () => {
  const a = { ...op('mv', null, { title: 'T', place: '' }), moved: true }; await sync([a]);
  await sync([op('mv', a.after, { title: 'laptop', place: '' })]);
  const r = await sync([{ ...op('mv', null, { title: 'T', place: 'phone' }), moved: true }]);
  const { title, place } = r.records.find((x) => x.rec.id === 'mv').rec;
  assert.deepEqual([title, place], ['laptop', 'phone']);
});
test('a server that is not the one the device knew says so', async () => {
  const pos = await sync();
  assert.deepEqual(await sync([], { cursor: pos.cursor, tag: 'another' }), { reset: true });
  assert.deepEqual(await sync([], { cursor: pos.cursor + 50, tag: pos.tag }), { reset: true });
});
test('many records come in pages', async () => {
  for (let i = 0; i < 5; i++) await sync(Array.from({ length: 900 }, (_, j) => op(`p${i}-${j}`, null, {})), { cursor: 0, tag: '' }, other);
  let pos = { cursor: 0, tag: '' }; const ids = new Set(); let pages = 0;
  do { pos = await sync([], pos, other); pages++; for (const r of pos.records) ids.add(r.rec.id); } while (pos.more);
  assert.equal(ids.size, 4500); assert.equal(pages, 3);
});
test('people never see each other\'s data', async () => {
  assert.ok(!(await sync([], undefined, other)).records.some((r) => r.rec.id === 'two'));
});
test('one bad edit: none of that batch is kept', async () => {
  const good = op('good', null, {});
  assert.equal((await req('POST', 'sync', { cursor: 0, ops: [good, { op: 'x', c: 'tasks', id: 'b' }] })).status, 400);
  assert.ok(!(await req('GET', 'ids')).json.tasks.includes('good'));
});
test('files: written only over the version that was read', async () => {
  const path = 'archive/2027-01.json';
  assert.equal((await req('GET', `file?path=${path}`)).status, 404);
  assert.equal((await req('PUT', 'file', { path, text: '[]', sha: null })).status, 200);
  assert.equal((await req('PUT', 'file', { path, text: '[1]', sha: null })).status, 409);
  const { sha } = (await req('GET', `file?path=${path}`)).json;
  assert.equal((await req('PUT', 'file', { path, text: '[1]', sha })).status, 200);
  assert.equal((await req('PUT', 'file', { path: 'data/../x', text: '', sha: null })).status, 400);
  assert.deepEqual((await req('GET', 'files?prefix=archive/')).json, [path]);
});
test('the open line announces changes', async () => {
  const stop = new AbortController();
  const res = await fetch(`${url}/api/live`, { headers: { Authorization: `Bearer ${key}` }, signal: stop.signal });
  const r = res.body.pipeThrough(new TextDecoderStream()).getReader();
  const first = Number((await r.read()).value.slice(6));
  await sync([op('live', null, {})]);
  assert.equal(Number((await r.read()).value.slice(6)), first + 1);
  stop.abort();
});
test('serves the app and nothing else of the repository', async () => {
  const get = async (p) => { const r = await fetch(url + p); await r.arrayBuffer(); return r.status; };
  for (const p of ['/', '/js/app.js', '/css/style.css', '/sw.js']) assert.equal(await get(p), 200, p);
  for (const p of ['/server/server.mjs', '/js/..%2fserver/server.mjs', '/js/%2e%2e/README.md', '/README.md', '/.git/config', '/js/']) assert.equal(await get(p), 404, p);
});
test('a backup a day opens as it is', () => {
  app.backups('2027-01-02'); app.backups('2027-01-02');
  assert.equal(readdirSync(join(dir, 'backups')).filter((f) => f.startsWith('tom.')).length, 1);
  assert.ok(existsSync(join(dir, 'backups', 'tom.2027-01-02.db')));
});
const blob = (method, path, body, k = key) => fetch(`${url}/api/blob?path=${encodeURIComponent(path)}`, { method, headers: { Authorization: `Bearer ${k}` }, body });
test('photos and books: bytes in, the same bytes out, per person, in the trash when deleted', async () => {
  const bytes = Buffer.from([0, 255, 1, 2, 200]);
  assert.equal((await blob('PUT', 'images/steps/a-1.jpg', bytes)).status, 200);
  assert.equal((await blob('PUT', 'images/steps/a-1.jpg', bytes)).status, 200);
  const res = await blob('GET', 'images/steps/a-1.jpg');
  assert.equal(res.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
  assert.deepEqual((await req('GET', 'blobs?prefix=images/')).json, [{ path: 'images/steps/a-1.jpg', size: 5 }]);
  assert.equal((await blob('GET', 'images/steps/a-1.jpg', undefined, other)).status, 404);
  assert.equal((await blob('GET', 'images/steps/a-1.jpg', undefined, 'nope')).status, 401);
  for (const p of ['images/../users.json', 'users.json', 'images/.trash', '../tom.db', 'images/', 'books//x']) assert.equal((await blob('PUT', p, bytes)).status, 400, p);
  assert.equal((await blob('DELETE', 'images/steps/a-1.jpg')).status, 200);
  assert.equal((await blob('GET', 'images/steps/a-1.jpg')).status, 404);
  const trash = join(dir, 'tom-files', '.trash');
  assert.equal(readdirSync(trash).length, 2);
  app.blobsOf('tom').tidy(Date.now() + 31 * 86_400_000);
  assert.equal(readdirSync(trash).length, 0);
});
test('a file too big, or cut off halfway: nothing is left behind', async () => {
  const big = await blob('PUT', 'books/big.pdf', Buffer.alloc(64 * 1024 * 1024 + 1)).then((r) => r.status, () => 'cut');
  assert.ok([400, 'cut'].includes(big));
  const stop = new AbortController();
  const half = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(1000)); setTimeout(() => stop.abort(), 100); } });
  await fetch(`${url}/api/blob?path=books/half.pdf`, { method: 'PUT', duplex: 'half', body: half, signal: stop.signal, headers: { Authorization: `Bearer ${key}` } }).catch(() => {});
  await new Promise((ok) => { setTimeout(ok, 200); });
  assert.deepEqual((await req('GET', 'blobs?prefix=books/')).json, []);
  assert.deepEqual(readdirSync(join(dir, 'tom-files', '.new')), []);
});
test('one open line for several keys', async () => {
  const stop = new AbortController();
  const res = await fetch(`${url}/api/live`, { method: 'POST', signal: stop.signal, body: JSON.stringify({ keys: [key, 'nope', other] }) });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  const next = async () => JSON.parse((await reader.read()).value.match(/data: (.*)/)[1]);
  const [a, none, b] = await next();
  assert.equal(none, null);
  await sync([op('live-many', null, { title: 'x' })], undefined, other);
  assert.deepEqual(await next(), [a, null, b + 1]);
  stop.abort();
  assert.equal((await fetch(`${url}/api/live`, { method: 'POST', body: JSON.stringify({ keys: ['nope'] }) })).status, 401);
});
