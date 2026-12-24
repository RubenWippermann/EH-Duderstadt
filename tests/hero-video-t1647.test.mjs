// T-1647 (Ruben 16.12.): Startseiten-Hero mit Video statt Fließtext, Rechtsangaben klein (<= 13 px) unter dem Hero. Lauf: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('..', import.meta.url).pathname;
const html = readFileSync(join(R, 'index.html'), 'utf8');
const hero = html.slice(html.indexOf('<section class="hero hero2">'), html.indexOf('</section>', html.indexOf('<section class="hero hero2">')));
const copy = hero.slice(hero.indexOf('hero2-copy'), hero.indexOf('hero2-media'));

test('Hero zeigt Video (autoplay muted loop playsinline, Bild darunter statt Poster, Datei vorhanden, Skript eingebunden)', () => {
  const v = hero.match(/<video class="hero-video"[^>]*>/);
  assert.ok(v, 'kein Hero-Video');
  for (const a of ['autoplay', 'muted', 'loop', 'playsinline', 'data-src="/media/hero-loop-dud.mp4"']) assert.ok(v[0].includes(a), a);
  // 17.12.: kein Poster und kein Startknopf; das Bild steht unter dem Video, film.js blendet das Video erst beim Abspielen ein
  assert.ok(!v[0].includes('poster=') && !/\scontrols/.test(v[0]), 'Poster oder Bedienknöpfe am Hero-Video');
  assert.match(hero, /<img src="\/media\/dud-01-hero\.webp"[^>]*><\/picture><video class="hero-video"/);
  assert.ok(existsSync(join(R, 'media', 'hero-loop-dud.mp4')));
  assert.match(html, /<script src="\/assets\/film\.js\?v=[0-9a-f]{8}" defer><\/script>/);
});
test('Hero-Text ohne Rechtsangaben; Angaben vollständig im kleinen Abschnitt darunter', () => {
  assert.ok(!/Veranstalter|Vertragspartner|Betreiber dieser Website/.test(copy), 'Rechtsangaben noch im Hero-Text');
  assert.ok(!copy.includes('Erste-Hilfe-Kurs für Duderstadt und das Eichsfeld:'));
  const d = html.slice(html.indexOf('<section class="hero-details">'));
  assert.match(d.slice(0, 2000), /Veranstalter und Vertragspartner der offenen Kurse ist die BWW UG \(haftungsbeschränkt\)\. Diese Website wird von Personal Paramedic e\. K\. betrieben/);
  const css = readFileSync(join(R, 'assets', 'site.css'), 'utf8');
  const m = [...css.matchAll(/\.hero-details p\{[^}]*font-size:(\d+)px/g)].pop();
  assert.ok(m && Number(m[1]) <= 13, 'Rechtsangaben nicht <= 13 px');
  const d2 = [...css.matchAll(/\.hero2-media\{display:(\w+)/g)].pop();
  assert.equal(d2[1], 'flex', 'Hero-Video mobil ausgeblendet');
});
test('Hero duzt Kunden (euer Team / zu euch)', () => {
  assert.ok(!/Ihr Team|zu Ihnen/.test(copy), 'Hero siezt nicht');
  assert.ok(copy.includes('Kurse für euer Team: wir kommen zu euch') && copy.includes('Kurs für euer Team anfragen</a>'));
});
