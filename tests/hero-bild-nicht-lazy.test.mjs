// T-1641 Ladezeit: erstes sichtbares Bild (Text davor <= 800 Zeichen) nie lazy, hoechstens ein img mit fetchpriority=high; Seiten mit Preload-high bleiben unberuehrt.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const W = process.env.SITE || new URL("..", import.meta.url).pathname;
const seiten = (d) => readdirSync(d).flatMap((n) => { if (n === "node_modules" || n === ".git" || n === "tests") return []; const p = join(d, n); return statSync(p).isDirectory() ? seiten(p) : p.endsWith(".html") ? [p] : []; });
test("erstes sichtbares Bild nicht lazy, max. ein img high", () => {
  let geprueft = 0;
  for (const p of seiten(W)) {
    const h = readFileSync(p, "utf8");
    assert.ok((h.match(/<img[^>]*fetchpriority="high"/g) || []).length <= 1, p);
    if (/<link[^>]*rel="preload"[^>]*as="image"[^>]*fetchpriority="high"/.test(h)) continue;
    const k = h.indexOf("<body");
    for (const m of h.slice(k).matchAll(/<img[^>]*>/g)) {
      if (/logo|brand|\.svg|wappen|icon/i.test(m[0])) continue;
      const text = h.slice(k, k + m.index).replace(/<[^>]+>/g, "").trim();
      if (text.length <= 800) { geprueft++; assert.ok(!/lazy/.test(m[0]) && /fetchpriority="high"/.test(m[0]), p + ": " + m[0].slice(0, 100)); }
      break;
    }
  }
  assert.ok(geprueft >= 3, "geprueft: " + geprueft);
});
