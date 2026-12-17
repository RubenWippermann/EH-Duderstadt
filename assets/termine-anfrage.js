/* /termine/: offene Termine aus der Kursverwaltung, "Platz anfragen" füllt das Formular (data-api="kontakt", versendet booking.js).
   "Direkt buchen" führt wie bisher zur Buchungsseite. Texte nur per textContent. */
(function () {
  var API = 'https://software-wippermann.de', TEL = '05527 7488495', ORG = 'bww', QUELLE = 'erstehilfe-duderstadt';
  var ART = { EHA: 1, EHF: 1, EHB: 1, EHBK: 1 };
  var liste = document.getElementById('liste'), form = document.getElementById('platz-form');
  if (!liste || !form) return;
  function el(t, x, c) { var e = document.createElement(t); if (x) e.textContent = x; if (c) e.className = c; return e; }

  // Ohne gewählten Termin nicht absenden (readonly-Felder werden von der Browser-Prüfung ausgenommen);
  // Capture-Phase, damit der Handler von booking.js nicht mehr läuft.
  form.addEventListener('submit', function (e) {
    var b = form.querySelector('[name="betreff"]');
    if (!b.value) {
      e.preventDefault(); e.stopImmediatePropagation();
      var st = form.querySelector('.form-status');
      st.className = 'form-status is-error'; st.textContent = 'Bitte wähle zuerst oben einen Termin.';
    }
  }, true);

  var heute = new Date().toLocaleDateString('sv-SE');
  fetch(API + '/api/kurse?org=' + ORG + '&ab_datum=' + heute, { credentials: 'omit' })
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(function (d) {
      var k = (d.kurse || []).filter(function (c) {
        return ART[c.kursart] && c.eventStatus !== 'cancelled' && !c.ausgebucht && c.datum >= heute;
      }).sort(function (a, b) { return (a.datum + (a.uhrzeit || '')).localeCompare(b.datum + (b.uhrzeit || '')); });
      liste.textContent = '';
      if (!k.length) { liste.textContent = 'Gerade ist kein offener Termin ausgeschrieben. Ruf uns gern an: ' + TEL + '.'; return; }
      function zeile(c) {
        var tag = c.datum.split('-').reverse().join('.');
        var titel = String(c.titel).split(' · ')[0];
        var z = el('div', '', 'ta-zeile'), s = el('span'), a = el('div', '', 'ta-aktionen');
        s.appendChild(el('strong', tag + (c.uhrzeit ? ', ' + c.uhrzeit + ' Uhr' : '')));
        s.appendChild(el('small', titel + (c.stadt ? ' · ' + c.stadt : '')));
        var b = el('button', 'Platz anfragen', 'btn primary'); b.type = 'button';
        b.setAttribute('aria-label', titel + ' am ' + tag + ': Platz anfragen');
        b.onclick = function () {
          form.querySelector('[name="betreff"]').value = titel + ' am ' + tag + (c.kursnummer ? ' (' + c.kursnummer + ')' : '');
          document.getElementById('platz').scrollIntoView({ block: 'start' });
          form.querySelector('[name="name"]').focus();
        };
        var l = el('a', 'Direkt buchen', 'btn ghost');
        l.href = API + '/buchen/?termin=' + encodeURIComponent(c.id) + '&org=' + ORG + '&quelle=' + QUELLE + '&quelle_pfad=' + encodeURIComponent('/termine/');
        a.appendChild(b); a.appendChild(l); z.appendChild(s); z.appendChild(a); return z;
      }
      k.slice(0, 8).forEach(function (c) { liste.appendChild(zeile(c)); });
      if (k.length > 8) {
        var m = el('button', 'Alle ' + k.length + ' Termine zeigen', 'btn ghost ta-mehr'); m.type = 'button';
        m.onclick = function () { m.remove(); k.slice(8).forEach(function (c) { liste.appendChild(zeile(c)); }); };
        liste.appendChild(m);
      }
    })
    .catch(function () { liste.textContent = 'Die Termine lassen sich gerade nicht laden. Ruf uns an: ' + TEL + '.'; });
})();
