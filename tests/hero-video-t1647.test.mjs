// Startseite seit 25.12.2026 (vorher T-1647, Hero-Video): Stadtansicht mit Binde im ersten Bildschirm, Film weiter unten, Rechtsangaben
// nicht im Hero, sondern bei den Terminen. Lauf: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('..', import.meta.url).pathname;
const html = readFileSync(join(R, 'index.html'), 'utf8');
const hero = html.slice(html.indexOf('<section class="hero">'), html.indexOf('</section>', html.indexOf('<section class="hero">')));

test('Hero: Haupt-Suchbegriff in der H1, Zeichnung im HTML, Leute-Bild sofort geladen, alle Dateien vorhanden', () => {
  assert.match(hero, /<h1>Erste-Hilfe-Kurs für Duderstadt, der wirklich sitzt<\/h1>/);
  assert.equal((hero.match(/class="gang"/g) || []).length, 8);
  assert.match(hero, /<img src="\/media\/start\/leute-860\.webp"[^>]*fetchpriority="high" alt="Illustration:/);
  for (const [, f] of html.matchAll(/["\s](\/(?:media|assets)\/[^"?\s]+)/g)) assert.ok(existsSync(join(R, f)), f + ' fehlt');
});
test('Film: autoplay muted loop playsinline, Standbild darunter, kein Startknopf, Textlink zum Anhalten, startet über film.js', () => {
  const v = html.match(/<video[^>]*data-film[^>]*>/g);
  assert.equal(v.length, 1);
  for (const a of ['autoplay', 'muted', 'loop', 'playsinline', 'preload="none"', 'data-src-webm="/media/start/ueben-loop.webm"']) assert.ok(v[0].includes(a), a);
  assert.ok(!v[0].includes('poster=') && !/\scontrols/.test(v[0]));
  assert.ok(existsSync(join(R, 'media/start/ueben-loop.mov')), 'Fassung mit Transparenz für Safari');
  assert.ok(html.includes('<button class="film-pause" type="button" hidden>Film anhalten</button>'));
  assert.match(html, /<script src="\/assets\/film\.js\?v=[0-9a-f]{8}" defer><\/script>/);
});
test('Hero ohne Rechtsangaben; Angaben vollständig bei den Terminen', () => {
  assert.ok(!/Veranstalter|Vertragspartner|Betreiber dieser Website/.test(hero));
  const d = html.slice(html.indexOf('id="naechste-termine"'), html.indexOf('id="duderstadt"'));
  assert.match(d, /Veranstalter und Vertragspartner der offenen Kurse ist die BWW UG \(haftungsbeschränkt\)\. Diese Website wird von Personal Paramedic e\. K\. betrieben/);
});
test('Hero duzt Kunden (euer Team / zu euch)', () => {
  assert.ok(!/Ihr Team|zu Ihnen/.test(hero));
  assert.ok(hero.includes('Kurse für euer Team: wir kommen zu euch') && hero.includes('Kurs für euer Team anfragen</a>'));
});
test('Startseite trägt eigene Gestaltung: start.css und start.js vor site.js, Schriftlizenz liegt bei', () => {
  assert.match(html, /\/assets\/start\.css\?v=[0-9a-f]{8}/);
  assert.ok(!html.includes('/assets/site.css'));
  assert.ok(html.indexOf('/assets/start.js') > 0 && html.indexOf('/assets/start.js') < html.indexOf('/assets/site.js'));
  assert.ok(existsSync(join(R, 'assets/fonts/young-serif-OFL.txt')));
});
