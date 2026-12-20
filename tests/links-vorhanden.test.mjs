// Wächtertest: jede intern verlinkte Datei (js, css, Bilder, Videos) existiert im Ausgabeordner (T-Linkcheck 19.12.).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const W = process.env.SITE_ROOT || join(new URL('..', import.meta.url).pathname, '.');
const seiten = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (['node_modules', '.git', 'tests', 'build'].includes(e.name) ? [] : seiten(join(d, e.name))) : e.name.endsWith('.html') ? [join(d, e.name)] : []);
test('verlinkte Dateien existieren', () => {
  const fehl = [];
  for (const f of seiten(W)) {
    const t = readFileSync(f, 'utf8');
    for (const m of t.matchAll(/(?:src|href|poster|data-src|data-src-webm)=["'](\/[A-Za-z0-9._\/-]+\.(?:js|css|webp|png|jpe?g|avif|mp4|webm|mov))(?:\?[^"']*)?["']/g)) if (!existsSync(join(W, m[1]))) fehl.push(f.replace(W, '') + ' -> ' + m[1]);
  }
  assert.deepEqual([...new Set(fehl)].slice(0, 20), []);
});
