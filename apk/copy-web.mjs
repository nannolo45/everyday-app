// Copies the web app (the repository root) into apk/www, the folder Capacitor bundles in the APK.
// Only what the app loads: the page, styles, scripts, icons, manifest and the guides.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const www = join(here, 'www');
rmSync(www, { recursive: true, force: true });
mkdirSync(www);
for (const f of ['index.html', 'manifest.webmanifest', 'guide-it.html', 'guide-en.html', 'sw.js', 'css', 'js', 'icons', 'guide']) {
  cpSync(join(root, f), join(www, f), { recursive: true });
}
console.log('Copied the web app into', www);
