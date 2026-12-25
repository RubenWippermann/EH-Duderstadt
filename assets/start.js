/* Startseite Duderstadt: zurückgezogene Stimmen entfernen. Termine füllt booking.js, den Film startet film.js, Menü und Farbschema site.js.
   Muss vor site.js laufen: main.__mehr schaltet dort das Einklappen langer Absatzfolgen für diese Seite ab. */
(function () {
  'use strict';
  var d = document; d.querySelector('main').__mehr = 1;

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
