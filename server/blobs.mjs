// (v141) One app's photos and books: plain files in a folder of their own, <name>-files/images/… and <name>-files/books/….
// A file deleted or replaced goes to <name>-files/.trash for 30 days first.
import { randomBytes } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, openSync, fsyncSync, closeSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs';
import { dirname, extname, join, relative, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BadRequest } from './db.mjs';

export const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.avif': 'image/avif', '.heic': 'image/heic', '.pdf': 'application/pdf', '.epub': 'application/epub+zip', '.txt': 'text/plain; charset=utf-8',
};
const MAX = 64 * 1024 * 1024;
const TRASH_DAYS = 30;

export function openBlobs(dir) {
  const trash = join(dir, '.trash');
  const at = (path) => {
    if (path.length > 300 || !/^(images|books)(\/[\w-][\w.-]*)+$/.test(path)) throw new BadRequest('path');
    return join(dir, path);
  };
  const isFile = (f) => existsSync(f) && statSync(f).isFile();
  const toTrash = (file) => {
    mkdirSync(trash, { recursive: true });
    const to = join(trash, `${Date.now()}-${randomBytes(3).toString('hex')}-${relative(dir, file).split(sep).join('_')}`);
    renameSync(file, to);
    utimesSync(to, new Date(), new Date()); // its 30 days start now
  };
  const sync = (path) => { const fd = openSync(path, 'r'); try { fsyncSync(fd); } finally { closeSync(fd); } };
  return {
    // Written aside first and on the disk before "ok": a line that drops halfway leaves the old file, or none.
    async put(path, stream) {
      const file = at(path); let size = 0;
      const part = join(dir, '.new', randomBytes(8).toString('hex'));
      mkdirSync(dirname(part), { recursive: true });
      const count = new Transform({ transform(x, _, done) { size += x.length; done(size > MAX ? new BadRequest('too big') : null, x); } });
      try {
        await pipeline(stream, count, createWriteStream(part));
        if (!size) throw new BadRequest('empty');
        sync(part);
        mkdirSync(dirname(file), { recursive: true });
        if (isFile(file)) toTrash(file);
        renameSync(part, file);
        sync(dirname(file));
      } catch (e) { rmSync(part, { force: true }); throw e; }
      return size;
    },
    get(path) { const file = at(path); return isFile(file) ? { file, size: statSync(file).size, type: TYPES[extname(file).toLowerCase()] || 'application/octet-stream' } : null; },
    remove(path) { const file = at(path); if (!isFile(file)) return false; toTrash(file); return true; },
    list(prefix) {
      const out = [];
      for (const top of ['images', 'books']) {
        if (!existsSync(join(dir, top))) continue;
        for (const e of readdirSync(join(dir, top), { recursive: true, withFileTypes: true })) {
          if (!e.isFile()) continue;
          const file = join(e.parentPath, e.name); const path = relative(dir, file).split(sep).join('/');
          if (path.startsWith(prefix)) out.push({ path, size: statSync(file).size });
        }
      }
      return out.sort((a, b) => (a.path < b.path ? -1 : 1));
    },
    // What was deleted more than 30 days ago, and uploads that never finished.
    tidy(now = Date.now()) {
      for (const [d, days] of [[trash, TRASH_DAYS], [join(dir, '.new'), 1]]) {
        if (!existsSync(d)) continue;
        for (const f of readdirSync(d)) if (now - statSync(join(d, f)).mtimeMs > days * 86_400_000) rmSync(join(d, f), { force: true });
      }
    },
  };
}
