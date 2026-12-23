// T-1611: Baby-/Kind-Kurs und alle Ratgeber tragen einen Medizin-Hinweis (Baustein oder gleichwertiger Satz im Text).
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync, existsSync } from 'node:fs';
const lies = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const klar = (h) => h.replace(/<(script|style).*?<\/\1>/gs, '').replace(/<[^>]+>/g, ' ');
test('Medizin-Hinweis vorhanden, Baustein höchstens einmal', () => {
  const s = ['kurse/erste-hilfe-baby-kind/index.html', ...readdirSync(new URL('../ratgeber/', import.meta.url)).map((d) => 'ratgeber/' + d + '/index.html').filter((p) => existsSync(new URL('../' + p, import.meta.url)))]
    .filter((p) => !lies(p).includes('http-equiv="refresh"'));
  assert.ok(s.length > 10);
  for (const p of s) { const h = lies(p); assert.match(klar(h), /ersetz\w* (kein|weder)[^.]{0,80}ärztlich/, p); assert.ok(h.split('class="med-hinweis"').length <= 2, p); }
});
