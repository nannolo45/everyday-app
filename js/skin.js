// js/skin.js (v143): the app's style (Settings → Stile), per device like the theme: today's look, or Metro, Carte,
// Orbita, Diario. <html data-skin="…"> carries it (index.html sets it before the first paint); css/skins.css has the
// colours and type of each, js/skins/ draws their Oggi, Quadro and Planner. Everything else of the app (Impegni with
// its views, the whole Planner, Resoconto, every sheet) stays the same underneath, in the style's colours.
import { isDark } from './theme.js';

export const SKINS = ['base', 'metro', 'carte', 'orbita', 'diario'];
const KEY = 'everyday-skin';
let choice = 'base';
try { choice = localStorage.getItem(KEY) || 'base'; } catch { /* no storage */ }
const old = () => { try { return localStorage.getItem('everyday-classic') === '1'; } catch { return false; } };
export const skinChoice = () => (SKINS.includes(choice) ? choice : 'base');
export const skin = () => (old() ? 'base' : skinChoice());
export const skinOn = () => skin() !== 'base';
const BAR = { metro: ['#ffffff', '#101318'], carte: ['#e9e7f5', '#17142b'], orbita: ['#eef0fb', '#0c1022'], diario: ['#fcfdff', '#12162a'] };
export function applySkin(c = skinChoice()) {
  choice = SKINS.includes(c) ? c : 'base';
  try { localStorage.setItem(KEY, choice); } catch { /* no storage */ }
  const s = skin();
  if (s === 'base') delete document.documentElement.dataset.skin; else document.documentElement.dataset.skin = s;
  const bar = BAR[s] || ['#ffffff', '#151a1b'];
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', bar[isDark() ? 1 : 0]);
}

// Each style gives your categories' colours its own strength: same hue, its light and saturation.
const HEX = /^#([\da-f]{3}|[\da-f]{6})$/i;
const TONE = { metro: [[.74, .40], [.78, .60]], carte: [[.92, .72], [.88, .72]], orbita: [[.72, .46], [.88, .68]], diario: [[.76, .38], [.82, .70]] };
function hsl(hex) {
  const h6 = hex.length === 4 ? `#${[...hex.slice(1)].map((x) => x + x).join('')}` : hex;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h6.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn; const l = (mx + mn) / 2;
  if (!d) return [0, 0, l];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}
const rgb = (h, s, l) => { const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
const hex = (c) => `#${c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
const lum = (c) => { const [r, g, b] = c.map((v) => (v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const mem = new Map();
export function tone(color) {
  const s = skin(); const dark = isDark(); const src = HEX.test(color || '') ? color : '#7d8594'; const k = `${s}${dark}${src}`;
  if (mem.has(k)) return mem.get(k);
  const [h, sat] = hsl(src); const [S, L] = (TONE[s] || TONE.metro)[dark ? 1 : 0];
  const c = rgb(h, sat < .14 ? sat : S, L); const l = lum(c);
  const out = { c: hex(c), i: 1.05 / (l + .05) >= 4 ? '#ffffff' : '#11141f' };
  mem.set(k, out); return out;
}
export const cst = (color) => { const q = tone(color); return `--c:${q.c};--ci:${q.i}`; };
