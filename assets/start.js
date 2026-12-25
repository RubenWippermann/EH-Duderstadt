/* Startseite Duderstadt: zurückgezogene Stimmen entfernen. Anzahl der Termine, Film anhalten. Termine füllt booking.js, den Film startet film.js, Menü und Farbschema site.js.
   Muss vor site.js laufen: main.__mehr schaltet dort das Einklappen langer Absatzfolgen für diese Seite ab. */
(function () {
  'use strict';
  var d = document; d.querySelector('main').__mehr = 1;

  /* Die Anzahl erscheint erst, wenn booking.js eine Zahl eingetragen hat (ohne Termine bleibt dort ein Strich stehen). */
  var zahl = d.querySelector('[data-termine-count]');
  var zeigen = function () { zahl.parentNode.classList.toggle('da', /\d/.test(zahl.textContent)); };
  new MutationObserver(zeigen).observe(zahl, { childList: true, characterData: true, subtree: true }); zeigen();

  /* Film anhalten (Textlink wie auf der Worbis-Seite). Er erscheint erst, wenn der Film läuft; film.js darf danach nicht wieder starten. */
  var film = d.querySelector('.film video'), knopf = d.querySelector('.film-pause'), aus = false;
  film.addEventListener('playing', function () { knopf.hidden = false; });
  film.addEventListener('play', function () { if (aus) film.pause(); });
  knopf.addEventListener('click', function () {
    aus = !aus; knopf.textContent = aus ? 'Film abspielen' : 'Film anhalten';
    if (aus) film.pause(); else film.play().catch(function () {});
  });

  /* Nimmt das Büro die Freigabe einer Rückmeldung zurück, verschwindet sie sofort. */
  var glatt = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
  addEventListener('load', function () {
    fetch('https://software-wippermann.de/api/bewertungen?org=personal-paramedic', { credentials: 'omit' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (a) {
      if (!Array.isArray(a.bewertungen)) return;
      var frei = a.bewertungen.map(function (b) { return glatt(b.text); });
      [].forEach.call(d.querySelectorAll('.stimme'), function (f) { if (frei.indexOf(glatt(f.querySelector('blockquote').textContent)) < 0) f.remove(); });
      if (!d.querySelector('.stimme')) d.querySelector('section.stimmen').remove();
    }).catch(function () {});
  });
})();
