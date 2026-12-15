// Duderstadt 16.12.: Ortsbezug (T-1617), Medizin-Hinweis auf Ratgeber/Lernseiten, „Schule“ im Kita/Hort-Kontext. Lauf: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('..', import.meta.url).pathname;
const MED = /Reanimation|Herzdruckmassage|Defibrillator|AED|stabile Seitenlage|Blutung|Verbrennung|Vergiftung|Schlaganfall|Herzinfarkt|Wundversorgung|Bewusstlos|Atemstillstand|Krampf|Unterzucker|Anaphyla|Notruf|Verletz|Wunde|Verband/gi;
const SCHON = /ersetzt (kein|weder)[^.<]{0,60}(ärztlich|medizinisch)/;
const alle = (d, aus = []) => { for (const n of readdirSync(d)) { if (n === '.git' || n === 'tests') continue; const p = join(d, n); statSync(p).isDirectory() ? alle(p, aus) : n.endsWith('.html') && aus.push(p); } return aus; };
test('Ortsseiten ohne Angebot: noindex und nicht in sitemap.xml, Seiten bleiben', () => {
  const sm = readFileSync(join(R, 'sitemap.xml'), 'utf8');
  for (const s of ['bad-lauterberg', 'bad-sachsa', 'goettingen', 'herzberg-am-harz', 'northeim', 'osterode-am-harz']) {
    assert.match(readFileSync(join(R, 'standorte', s, 'index.html'), 'utf8'), /<meta name="robots" content="noindex,follow">/, s);
    assert.ok(!sm.includes(`/standorte/${s}/`), s);
  }
  assert.ok(sm.includes('/standorte/duderstadt/'));
});
test('Ratgeber/Lernseiten mit Medizininhalt tragen den Medizin-Hinweis', () => {
  let n = 0;
  for (const f of alle(R)) {
    const rel = f.slice(R.length);
    if (!/^(ratgeber|lernen)\//.test(rel) || /^(ratgeber|lernen)\/index\.html$/.test(rel)) continue;
    const h = readFileSync(f, 'utf8'); if (h.includes('http-equiv="refresh"')) continue;
    const t = h.slice(h.indexOf('<main'), h.indexOf('</main>')).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    if ((t.match(MED) || []).length < 3) continue; n++;
    assert.ok(SCHON.test(t), rel);
  }
  assert.ok(n >= 10, 'zu wenige Seiten geprüft: ' + n);
});
test('Ortsbezug: keine Südharz/Raum-Göttingen-Einzugsgebiet-Sätze, „bundesweit als Inhouse-Schulung in Betrieben“ steht', () => {
  const inh = readFileSync(join(R, 'inhouse-kurse/index.html'), 'utf8');
  assert.match(inh, /bundesweit als Inhouse-Schulung in Betrieben/);
  assert.doesNotMatch(inh, /im Eichsfeld, im Südharz und im Raum Göttingen/);
  assert.doesNotMatch(readFileSync(join(R, 'standorte/index.html'), 'utf8'), /gesamte Eichsfeld, den Südharz/);
  assert.doesNotMatch(readFileSync(join(R, 'index.html'), 'utf8'), /Eichsfeld, Untereichsfeld, Südharz und der Raum Göttingen/);
});
test('„Schule“ nicht im Kita/Hort-Kontext', () => {
  const bad = /Kita, Schule &amp; Betreuung|Kita oder Schule|Kita und Schule|Kitas und Schulen gibt|Betrieb · Kita · Schule/;
  for (const f of alle(R)) assert.doesNotMatch(readFileSync(f, 'utf8'), bad, f);
});
