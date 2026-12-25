/* =============================================================================
   Erste Hilfe Duderstadt — Anbindung an die Firmensoftware (software-wippermann.de)
   -----------------------------------------------------------------------------
   Lesend : GET  /api/kurse?org=&ab_datum=&stadt=&art=   -> {kurse:[…]}
            GET  /api/bewertungen?org=                   -> {bewertungen:[…]}
   Schreib: POST /api/inhouse-anfrage · /api/kurs-buchung · /api/dozent-bewerbung
            POST /api/kontakt · /api/warteliste · /api/newsletter

   WICHTIG — Mandanten-Logik:
   • Offene Kurse (Worbis) werden von BWW veranstaltet. Deren `buchungs_url`
     enthält bereits `org=bww` und wird unverändert übernommen (der Veranstalter
     steckt in der URL; Umschreiben bricht die Zuordnung).
   • Leads dieser Website gehören Personal Paramedic (`org=personal-paramedic`)
     und tragen `quelle=erstehilfe-duderstadt` zur Attribution im Arbeitsbereich.
   ========================================================================== */
(function () {
  'use strict';

  // Rechtssicherheit (§ 23 Abs. 2 SGB VII): Erstattungs-Aussagen gelten NUR für Ersthelfer-Ausbildung,
  // Ersthelfer-Fortbildung und Erste Hilfe in Bildungs-/Betreuungseinrichtungen. Der geteilte Feed
  // liefert bg_uk_abrechenbar teils fälschlich true (Brandschutz, Betriebssani, Notfalltraining,
  // Lehrkräfte, Sanitätshelfer) → strengere Whitelist als zusätzliche Absicherung gegen eine
  // falsche Rechtsaussage im Live-Badge. Bleibt auch nach Feed-Korrektur richtig (strenger).
  var BG_UK_KURSARTEN = { EHA: 1, EHF: 1, EHB: 1 };
  function istBgUk(k) { return !!(k && k.bg_uk_abrechenbar && BG_UK_KURSARTEN[k.kursart]); }

  var CFG = window.EHD_CONFIG || {};
  var API        = CFG.api        || 'https://software-wippermann.de';
  var ORG_LEAD   = CFG.orgLead    || 'personal-paramedic';
  var ORG_FEEDS  = CFG.orgFeeds   || ['bww', 'personal-paramedic'];
  var QUELLE     = CFG.quelle     || 'erstehilfe-duderstadt';
  // Anzeigen-Kennung (?quelle=ads-w|d|p|b): nur aus der Adresse gelesen, nur Allowlist, nicht gespeichert (kein Storage/Cookie)
  var KENNUNG    = (function () { var m = /[?&]quelle=(ads-[wdpb])(?:&|$)/.exec(location.search); return m ? m[1] : ''; })();
  var TEL        = CFG.tel        || '+49 5527 7488495';
  var TEL_HREF   = CFG.telHref    || '+4955277488495';

  var MONTHS = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];

  /* ---------- Helfer ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function fmtDate(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || '');
    if (!m) return esc(d);
    return parseInt(m[3], 10) + '. ' + MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1];
  }
  /* Mehrtägige Kurse als Datumsbereich („12.–14. Okt. 2026") */
  function fmtRange(k) {
    var a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k.datum || '');
    var b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k.datum_ende || '');
    if (!a) return esc(k.datum);
    if (!b || k.datum_ende === k.datum) return fmtDate(k.datum);
    var d1 = +a[3], m1 = +a[2], y1 = a[1], d2 = +b[3], m2 = +b[2], y2 = b[1];
    if (y1 === y2 && m1 === m2) return d1 + '.–' + d2 + '. ' + MONTHS[m1 - 1] + ' ' + y1;
    if (y1 === y2) return d1 + '. ' + MONTHS[m1 - 1] + ' – ' + d2 + '. ' + MONTHS[m2 - 1] + ' ' + y1;
    return fmtDate(k.datum) + ' – ' + fmtDate(k.datum_ende);
  }
  function label(t) { return String(t == null ? '' : t).replace(/\s*\([^)]*\)/g, '').trim(); }
  // Sichtbaren Titel von einem internen Zusatz befreien (alles ab " · "). Reine Anzeige.
  function titelAnzeige(t) {
    var s = String(t == null ? '' : t), kopf = s.split(/\s+[·•]\s+/)[0].trim();
    return kopf || s;
  }
  // Anmeldeschluss = Kursbeginn - 15 Min (Ruben-Regel): danach NICHT mehr anzeigen (aus der
  // Werbung, nicht aus dem Betrieb — der Buchungslink funktioniert weiter fuer Walk-ins per
  // Dozent-QR). Kurs OHNE Uhrzeit: am Kurstag selbst raus. datum=Datum, uhrzeit=Ortszeit.
  function bewerbbar(k) {
    var datum = k && k.datum || '';
    if (!datum) return true;
    if (!k.uhrzeit) return datum > today();       // ohne Uhrzeit: nur bis zum Vortag
    var start = new Date(datum + 'T' + k.uhrzeit); // Browser-lokal (dt. Publikum = Berlin)
    if (isNaN(start.getTime())) return true;
    return Date.now() < start.getTime() - 15 * 60 * 1000;
  }
  // fetch mit Zeitlimit (AbortController): Feed 15 s, Formular-POST 25 s; bei Ablauf wird der Fetch abgebrochen (Fehler name=AbortError)
  function timedFetch(url, opts, ms) {
    var ac = typeof AbortController === 'function' ? new AbortController() : null;
    var t = ac ? setTimeout(function () { ac.abort(); }, ms) : null;
    if (ac) opts.signal = ac.signal;
    return fetch(url, opts).then(function (r) { if (t) clearTimeout(t); return r; }, function (e) { if (t) clearTimeout(t); throw e; });
  }
  function jget(url) {
    return timedFetch(url, { credentials: 'omit' }, 15000).then(function (r) {
      if (!r.ok) throw new Error('http_' + r.status);
      return r.json();
    });
  }

  /* ---------- Termin-Feed (mehrere Mandanten, zusammengeführt) ---------- */
  var _feed = null;
  var _feedFallback = false; // true, sobald der eingebackene Snapshot statt Live-Daten lief
  // Der "Live"-Badge im Markup ist statisch (build.py) und behauptet Echtzeit — das stimmt
  // nicht mehr, sobald hier der Notfall-Snapshot greift. Badge dann sitzweit korrigieren.
  function markeFeedFallback() {
    _feedFallback = true;
    Array.prototype.forEach.call(document.querySelectorAll('.live-dot'), function (dot) {
      dot.classList.add('is-fallback');
      // <i></i> (Pulse-Punkt) bleibt erhalten, nur der Text "Live" wird ersetzt
      Array.prototype.slice.call(dot.childNodes).forEach(function (n) {
        if (n.nodeType === 3) dot.removeChild(n);
      });
      dot.appendChild(document.createTextNode('Zuletzt aktualisiert'));
    });
  }
  function loadFeed() {
    if (_feed) return _feed;
    var ab = today();
    _feed = Promise.all(ORG_FEEDS.map(function (org) {
      return jget(API + '/api/kurse?org=' + encodeURIComponent(org) + '&ab_datum=' + ab)
        .then(function (d) {
          return ((d && d.kurse) || []).map(function (k) { k._org = org; return k; });
        })
        .catch(function () { return null; }); // ein Mandant offline -> andere trotzdem zeigen
    })).then(function (lists) {
      var live = lists.filter(function (l) { return l !== null; });
      var all = [];
      live.forEach(function (l) { all = all.concat(l); });
      // Kein einziger Feed erreichbar -> eingebackener Snapshot als Notfall-Fallback
      if (!live.length) {
        all = (window.__EHD_TERMINE__ || []).filter(function (k) { return (k.datum || '') >= ab; });
        markeFeedFallback();
      }
      // Dubletten (gleicher Termin über zwei Mandanten) entfernen, nach Datum sortieren
      var seen = {}, out = [];
      all.forEach(function (k) {
        var id = String(k.id || (k.kursart + k.datum));
        if (seen[id]) return;
        seen[id] = 1; out.push(k);
      });
      out.sort(function (a, b) {
        return String(a.datum).localeCompare(String(b.datum)) ||
               String(a.uhrzeit || '').localeCompare(String(b.uhrzeit || ''));
      });
      return out.filter(bewerbbar);   // Anmeldeschluss -15 Min: abgelaufene raus aus der Anzeige
    });
    return _feed;
  }

  /* ---------- Herkunft: utm_*-Durchreichen an Links der Software (/buchen, /inhouse) ----------
     Kommt der Besucher mit utm_* in der URL, werden genau diese Parameter an die Software-Links gehängt
     (Attribution, keine Speicherung in der Seite). Nie eigene utm_* setzen; erlaubt nur a-z, 0-9 und -,
     höchstens 80 Zeichen (ungültige Werte werden verworfen, nicht verändert); vorhandene Parameter bleiben. */
  var UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];
  var UTM = (function () {
    var out = [];
    try {
      var q = new URLSearchParams(location.search);
      UTM_KEYS.forEach(function (k) {
        var v = q.get(k);
        if (v && /^[a-z0-9-]{1,80}$/.test(v)) out.push([k, v]);
      });
    } catch (e) {}
    return out;
  })();
  function withUtm(url) {
    if (!url || !UTM.length) return url;
    UTM.forEach(function (kv) {
      if (url.indexOf(kv[0] + '=') === -1) url += (url.indexOf('?') !== -1 ? '&' : '?') + kv[0] + '=' + encodeURIComponent(kv[1]);
    });
    return url;
  }
  // Bereits im HTML stehende Links zur Software (/buchen, /inhouse): vorhandene utm_* ergänzen.
  function decorateLinks() {
    if (!UTM.length) return;
    var apiHost = API.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    Array.prototype.forEach.call(document.querySelectorAll('a[href]'), function (a) {
      var h = a.getAttribute('href') || '';
      var m = /^https?:\/\/([^\/?#]+)(\/[^?#]*)?/.exec(h);
      if (!m || m[1] !== apiHost || !/^\/(buchen|inhouse)/.test(m[2] || '')) return;
      var hash = ''; var i = h.indexOf('#');
      if (i !== -1) { hash = h.slice(i); h = h.slice(0, i); }
      a.setAttribute('href', withUtm(h) + hash);
    });
  }

  /* ---------- Veranstalter-Hinweis BWW (Fremdbuchung): Block über jeder Terminliste + Kurzzeile je Zeile ---------- */
  var BWW_NAME = 'BWW UG (haftungsbeschränkt)';
  var VERANSTALTER = { bww: BWW_NAME, pepa: 'Personal Paramedic e.K.', 'personal-paramedic': 'Personal Paramedic e.K.', euroblood: 'Euroblood UG' };
  function veranstalterName(k) { var m = /[?&]org=([a-z0-9-]+)/.exec(k.buchungs_url || ''); return (m && VERANSTALTER[m[1]]) || ''; }
  var BWW_BLOCK = '<p class="termine-veranst">' + (location.pathname.indexOf('/offene-kurse-worbis') === 0
    ? 'Offene Erste-Hilfe-Kurse in Worbis. Veranstalter und Vertragspartner ist die ' + BWW_NAME + ', Worbiser Straße 2, 37115 Duderstadt, Amtsgericht Göttingen HRB 207725, Geschäftsführer Ruben Wippermann. Diese Website wird von Personal Paramedic e.K. betrieben; Deinen Vertrag für diese Kurse schließt du mit der BWW UG. '
    : 'Veranstalter und Vertragspartner: ' + BWW_NAME + ', Worbiser Straße 2, 37115 Duderstadt. ') +
    '<a href="https://www.multiplikatorenstelle.de/impressum/" rel="noopener">Impressum des Veranstalters</a>. Es gelten die ' +
    '<a href="https://www.multiplikatorenstelle.de/agb/" rel="noopener">AGB</a> und die ' +
    '<a href="https://www.multiplikatorenstelle.de/widerruf/" rel="noopener">Widerrufsbelehrung</a> des Veranstalters. ' +
    'Preis je Termin laut Zeile. Diese Website vermittelt den Kurs im Namen des Veranstalters. ' +
    'Kontakt für Fragen zu diesen Kursen: Telefon <a href="tel:+4955277488495">05527 7488495</a>, E-Mail <a href="mailto:info@multiplikatorenstelle.de">info@multiplikatorenstelle.de</a>.</p>';

  // Dauer je Kursart (Quelle: data.py KURSE[].ue, wie die Kursseiten); unbekannte Kursart -> keine Zeile
  var DAUER = { EHA: '9 Unterrichtseinheiten · 1 Tag', EHF: '9 Unterrichtseinheiten · 1 Tag', EHB: '9 Unterrichtseinheiten · 1 Tag',
    EHBK: 'kompakter Abendkurs', BH: 'ca. 4 Stunden · Theorie & Praxis', NFT: '4 Stunden · praxisorientiert', LK1: '3 Tage', LK2: '4 Tage',
    LKF: '16 Unterrichtseinheiten · 2 Tage', BSG: '63 UE zzgl. Prüfung (i. d. R. 8 UE)', BSA: '32 UE zzgl. Prüfung (i. d. R. 8 UE)', SanH: '6 Tage',
    LBEH: 'mind. 120 UE · 14 Tage', LBEHF: '24 Unterrichtseinheiten · 3 Tage', LKBSQ: '16 Unterrichtseinheiten · 2 Tage', LKBSAS: '8 Unterrichtseinheiten · 1 Tag' };
  // Tag und Monat, Zahl und Einheit bleiben zusammen; umbrochen wird nur nach dem Gedankenstrich (wie _fest/_ue in build.py)
  function fest(s) { return s.replace(/ /g, '\u00a0').replace(/\u00a0–\u00a0/g, '\u00a0– '); }
  function ue(s) { return s.replace(/(\d) (?=(?:Unterrichtseinheiten|UE|Tage?)\b)/g, '$1\u00a0'); }
  function dauerSmall(k) { var d = DAUER[k.kursart]; return d ? '<small class="termin-dauer">' + ue(esc(d)) + '</small>' : ''; }

  /* ---------- Rendering einer Termin-Zeile ---------- */
  /* ---------- Kursart-Farben (zentral): Farbe nur als Akzent, Name steht immer dabei ----------
     Alle Farben >= 4,5:1 auf Weiss (WCAG AA). Unbekannte Kursarten bekommen Grau. */
  var KURS_STIL = {
    EHA: ['var(--kc-eha)', 'EH-Ausbildung'], EHB: ['var(--kc-ehb)', 'EH Bildung/Betreuung'], EHBK: ['var(--kc-ehbk)', 'EH Baby & Kind'],
    EHF: ['var(--kc-ehf)', 'EH-Fortbildung'], NFT: ['var(--kc-nft)', 'Notfalltraining'], BH: ['var(--kc-bh)', 'Brandschutz'],
    BSG: ['var(--kc-bsg)', 'Betriebssan. Grund'], BSA: ['var(--kc-bsa)', 'Betriebssan. Aufbau'], LK1: ['var(--kc-lk1)', 'Lehrkraft Bereich 1'],
    LK2: ['var(--kc-lk2)', 'Lehrkraft Bereich 2'], LKF: ['var(--kc-lkf)', 'Lehrkraft-Fortbildung'], LKBSQ: ['var(--kc-lkbsq)', 'Lehrkraft Sanitätsd.'],
    LKBSAS: ['var(--kc-lkbsas)', 'Lehrkraft Arbeitsschutz'], LBEH: ['var(--kc-lbeh)', 'Lehrbeauftragter'], LBEHF: ['var(--kc-lbehf)', 'Lehrbeauftr.-Fortb.'],
    SanH: ['var(--kc-sanh)', 'Sanitätshelfer']
  };
  function artFarbe(code) { var e = KURS_STIL[code]; return e ? e[0] : 'var(--muted)'; }
  function artKurz(k) { var e = KURS_STIL[k.kursart]; return e ? e[1] : label(titelAnzeige(k.titel)).slice(0, 22); }
  var ANSICHT_CSS = '' +
    '.termin-row{position:relative}' +
    'html:root:root:root body main .termin-art{color:var(--kc)!important;font-weight:700}' +
    '.termin-streifen{position:absolute;left:0;top:0;bottom:0;width:6px;border-radius:var(--glas-radius,12px) 0 0 var(--glas-radius,12px);pointer-events:none}' +
    '.tf-ansicht{display:inline-flex;border:1px solid var(--line);border-radius:var(--r-m,10px);overflow:hidden;background:#fff}' +
    '.tf-ansicht button{font:inherit;font-weight:600;min-height:44px;min-width:44px;padding:.5rem 1rem;border:0;background:#fff;color:var(--ink);cursor:pointer}' +
    '.tf-ansicht button[aria-pressed=true]{background:var(--ink);color:#fff}' +
    '.tf-ansicht button:focus-visible,.tk-nav button:focus-visible,.tk-tag-btn:focus-visible{outline:3px solid var(--o-700);outline-offset:2px}' +
    '.termine-filter.tf-v2 .tf-ansicht{grid-column:1/-1;justify-self:start}' +
    '.tk-leg{margin:0 0 .8rem}.tk-leg summary{display:flex;align-items:center;min-height:44px;cursor:pointer;font-weight:600;font-size:.9rem;color:var(--ink)}.tk-leg summary:focus-visible{outline:3px solid var(--o-700);outline-offset:2px}.tk-legende{display:flex;flex-wrap:wrap;gap:.2rem .7rem;margin:0 0 .7rem;padding:0;list-style:none;font-size:.8rem;color:var(--ink)}' +
    '.tk-legende li{display:inline-flex;align-items:center;gap:.4rem}' +
    '.tk-punkt{width:12px;height:12px;border-radius:3px;flex:none}' +
    '.tk-hinweis{margin:0 0 .9rem;font-size:var(--t-s,.9rem);color:var(--ink-2)}' +
    '.tk{margin:0 0 1rem}.tk[hidden],html:root .termine-rows[hidden]{display:none!important}' +
    '.tk-nav{display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin-bottom:.5rem}' +
    '.tk-nav button{font:inherit;font-weight:600;min-height:44px;min-width:44px;border:1px solid var(--line);border-radius:var(--r-m,10px);background:#fff;color:var(--ink);cursor:pointer}' +
    '.tk-nav button:disabled{opacity:.4;cursor:default}' +
    '.tk-monat{margin:0;font-size:1.1rem;font-weight:700;color:var(--ink)}' +
    '.tk-grid{width:100%;border-collapse:separate;border-spacing:2px;table-layout:fixed}' +
    '.tk-grid th{font-size:.78rem;font-weight:600;color:var(--ink-2);padding:.2rem 0;text-align:center;text-transform:none;letter-spacing:0;background:none;border:0}' +
    '.tk-grid td{padding:0;height:58px;vertical-align:top;border:0;background:none}.tk-grid{margin:0;max-width:100%;min-width:0!important}' +
    '.tk-tag-btn,.tk-tag-leer{display:flex;flex-direction:column;align-items:stretch;gap:2px;width:100%;height:100%;min-height:58px;padding:3px;border-radius:8px;box-sizing:border-box;font:inherit;text-align:left}' +
    '.tk-tag-btn{border:1px solid var(--line);background:#fff;color:var(--ink);cursor:pointer}' +
    '.tk-tag-btn[aria-pressed=true]{border:2px solid var(--ink);padding:2px;background:var(--bg-soft)}' +
    '.tk-tag-leer{color:var(--muted);border:1px solid transparent}' +
    '.tk-nr{font-size:.78rem;font-weight:700;line-height:1}' +
    '.tk-m{display:block;font-size:10px;font-weight:700;line-height:1.25;color:#fff;border-radius:4px;padding:1px 3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.tk-m.voll{background:#fff!important;border:1px dashed currentColor}' +
    '.tk-k,.tk-v{display:none}.tk-mehr{font-size:10px;font-weight:700;color:var(--ink-2)}' +
    '.tk-tag-kopf{margin:1rem 0 .6rem;font-size:1.05rem;font-weight:700;color:var(--ink)}' +
    '.tk-tag-liste{display:grid;gap:.8rem}' +
    '@media(min-width:720px){.tk-grid td{height:92px}.tk-tag-btn,.tk-tag-leer{min-height:92px;padding:4px}.tk-c{display:none}.tk-k,.tk-v{display:inline}.tk-m{font-size:11.5px}.tk-grid th{font-size:.85rem}}' +
    '@media(prefers-reduced-motion:reduce){.termin-item *{transition:none!important}}';
  function stilEinfuegen() {
    if (document.getElementById('termin-ansicht-css')) return;
    var st = document.createElement('style'); st.id = 'termin-ansicht-css'; st.appendChild(document.createTextNode(ANSICHT_CSS)); document.head.appendChild(st);
  }

  function rowHTML(k) {
    var tags = [k.stadt];
    if (k.fuehrerschein_geeignet) tags.push('Führerschein');
    if (k.mehrtaegig) tags.push('mehrtägig');

    var zeit  = k.uhrzeit ? esc(k.uhrzeit) + (k.uhrzeit_ende ? '–' + esc(k.uhrzeit_ende) : '') + ' Uhr' : '';
    var preis = (k.preis != null && k.preis !== '') ? esc(k.preis) + ' €' : 'auf Anfrage';
    var voll  = !!k.ausgebucht;
    // Hausregel: freie Plätze nie als Anzahl zeigen (Kapazität 20, Plätze nicht öffentlich) —
    // unabhängig davon, ob k.freie_plaetze je belastbar wird. Keine Platzaussage, nur Termin/"Ausgebucht".
    var frei  = 'Endpreis je Person';

    var farbe = artFarbe(k.kursart);
    var streifen = '<span class="termin-streifen" aria-hidden="true" style="background:' + farbe + '"></span>';
    var artMarke = '<small class="termin-art" style="--kc:' + farbe + '">' + esc(artKurz(k)) + '</small>';
    var inner = streifen +
      '<span class="termin-date"><b>' + fest(fmtRange(k)) + '</b>' + (zeit ? '<small>' + zeit + '</small>' : '') + '</span>' +
      '<span class="termin-info">' + artMarke + '<b>' + ue(esc(titelAnzeige(k.titel))) + '</b><small>' + tags.filter(Boolean).map(esc).join(' · ') + '</small>' + dauerSmall(k) + '<small class="termin-veranst">Veranstalter und Vertragspartner: ' + esc(veranstalterName(k) || 'siehe Buchungsseite') + ' – Impressum, AGB und Widerruf unter der Liste</small></span>' +
      '<span class="termin-meta"><b>' + preis + '</b><small>' + (voll ? 'Ausgebucht' : frei) + '</small></span>';

    if (voll) {
      return '<div class="termin-row is-full">' + inner +
        '<button type="button" class="termin-cta wl-open" data-termin="' + esc(k.id) + '"' +
        ' data-titel="' + esc(titelAnzeige(k.titel)) + '"' +
        ' data-datum="' + esc(fmtRange(k)) + (k.stadt ? ' · ' + esc(k.stadt) : '') + '">Warteliste</button></div>';
    }
    // buchungs_url unverändert übernehmen (enthält den org des Veranstalters!)
    var url = k.buchungs_url || (API + '/buchen?termin=' + encodeURIComponent(k.id || ''));
    // Herkunft dieser Website anhängen (org bleibt unberührt, nur ein Parameter dazu)
    // → Buchungs-Attribution: booking_requests.quelle = erstehilfe-duderstadt statt erfundenem Default.
    if (url.indexOf('quelle=') === -1) {
      url += (url.indexOf('?') === -1 ? '?' : '&') + 'quelle=' + encodeURIComponent(QUELLE);
    }
    // Attribution Phase 1: welche SEITE die Buchung ausgelöst hat, je Ortsseite unterscheidbar.
    // ERGÄNZEND (quelle bleibt unangetastet — die Exact-Match-Auswertung darf nicht brechen).
    // Non-breaking: solange die Software die Spalte quelle_pfad nicht speichert, wird der Param
    // ignoriert. Last-Touch (die Seite vor dem Klick), reicht für „welche Ortsseite konvertiert".
    if (url.indexOf('quelle_pfad=') === -1) {
      url += '&quelle_pfad=' + encodeURIComponent(location.pathname);
    }
    if (KENNUNG) { url += '&kennung=' + encodeURIComponent(KENNUNG); }
    url = withUtm(url);
    return '<a class="termin-row" href="' + esc(url) + '"' +
      ' data-termin-id="' + esc(k.id || '') + '" data-titel="' + esc(label(titelAnzeige(k.titel))) + '">' +
      inner + '<span class="termin-cta">' + (/[?&]org=bww(&|$)/.test(url) ? 'Zur Buchung bei der BWW UG' : 'Zur Buchung') + '</span></a>';
  }

  // Grosse Terminlisten in Scheiben rendern: erste Zeilen sofort (LCP/Interaktion), Rest in
  // Leerlaufzeit. token verwirft laufende Scheiben, wenn ein Filter neu rendert.
  var CHUNK_FIRST = 12, CHUNK = 24;
  function fillRows(box, items, token) {
    var idle = window.requestIdleCallback || function (fn) { return setTimeout(function () { fn({ timeRemaining: function () { return 8; } }); }, 50); };
    box.innerHTML = items.slice(0, CHUNK_FIRST).map(rowHTML).join('');
    var pos = CHUNK_FIRST;
    (function next() {
      if (pos >= items.length || box.__tok !== token) return;
      idle(function () {
        if (box.__tok !== token) return;
        box.insertAdjacentHTML('beforeend', items.slice(pos, pos + CHUNK).map(rowHTML).join(''));
        pos += CHUNK; next();
      });
    })();
  }

  var EMPTY =
    '<p class="termine-empty">Für diesen Zeitraum sind gerade keine offenen Termine freigeschaltet. ' +
    'Neue Termine kommen laufend dazu — oder fragt direkt einen <a href="/inhouse-kurse/">Kurs bei euch vor Ort</a> an.</p>';

  /* ---------- Liste mit Filter ---------- */
  // Festes Kürzel->Name-Verzeichnis für die Lehrkräfte-Formate: der Titel des ersten Kurses
  // einer Kursart würde sonst die ganze Option benennen (z. B. LKF als "Schwerpunkt Kindernotfälle").
  var ARTEN_NAMEN = {
    LK1: 'Lehrkräfte-Ausbildung — Themenbereich 1', LK2: 'Lehrkräfte-Ausbildung — Themenbereich 2',
    LKF: 'Lehrkräfte-Fortbildung', LKFK: 'Lehrkräfte-Fortbildung — Schwerpunkt Kindernotfälle',
    LKBSQ: 'Ausbildung Lehrkraft betrieblicher Sanitätsdienst', LKBSAS: 'Arbeitsschutzschulung Lehrkraft Betriebssanitätsdienst',
    LBEH: 'Lehrbeauftragter Erste Hilfe', LBEHF: 'Lehrbeauftragten-Fortbildung'
  };
  function artOptionen(keys, arten) {
    function opt(c) { return '<option value="' + esc(c) + '">' + esc(arten[c]) + '</option>'; }
    var lehr = keys.filter(function (c) { return /^(LK|LB|AUS)/i.test(c); });
    var rest = keys.filter(function (c) { return lehr.indexOf(c) < 0; });
    return rest.map(opt).join('') +
      (lehr.length ? '<optgroup label="Lehrkräfte &amp; Ausbilder">' + lehr.map(opt).join('') + '</optgroup>' : '');
  }
  // Wochenende: Kursbeginn an einem Samstag oder Sonntag (datum JJJJ-MM-TT, Mittag-UTC gegen Zeitzonenverschiebung)
  function istWochenende(k) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k && k.datum || '');
    if (!m) return false;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).getUTCDay();
    return d === 0 || d === 6;
  }
  /* ---------- Legende + Kalender-Monatsansicht ---------- */
  function legendeBauen(ul, f) {
    if (!ul) return; var seen = {}, out = [];
    var det = ul.parentNode; if (det && det.tagName === 'DETAILS' && !det.__user) det.open = window.innerWidth >= 720;
    f.forEach(function (k) { if (!seen[k.kursart]) { seen[k.kursart] = 1; out.push(k); } });
    var hatVoll = f.some(function (k) { return k.ausgebucht; });
    ul.innerHTML = (hatVoll ? '<li class="tk-voll-legende"><span class="tk-punkt" aria-hidden="true" style="background:#fff;border:1px dashed var(--ink)"></span>gestrichelt = ausgebucht</li>' : '') + out.map(function (k) { return '<li><span class="tk-punkt" aria-hidden="true" style="background:' + artFarbe(k.kursart) + '"></span>' + esc(artKurz(k)) + '</li>'; }).join('');
  }
  var WT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], WT_LANG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var MON_LANG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  function kalTage(k) {
    var arr = (k.termine || []).map(function (x) { return x && x.datum; }).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || ''); });
    if (!arr.length && /^\d{4}-\d{2}-\d{2}$/.test(k.datum || '')) {
      arr = [k.datum];
      var a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k.datum), e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k.datum_ende || '');
      if (a && e && k.datum_ende > k.datum) {   // mehrtägig ohne termine[]: alle Tage von datum bis datum_ende
        var t0 = Date.UTC(+a[1], +a[2] - 1, +a[3]), t1 = Date.UTC(+e[1], +e[2] - 1, +e[3]);
        for (var t = t0 + 86400000, n = 0; t <= t1 && n < 60; t += 86400000, n++) { var d = new Date(t); arr.push(d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate())); }
      }
    }
    return arr.filter(function (d, i) { return arr.indexOf(d) === i; });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function kalBauen(box, f) {
    var tage = {}, monate = {};
    f.forEach(function (k) { kalTage(k).forEach(function (d) { (tage[d] = tage[d] || []).push(k); monate[d.slice(0, 7)] = 1; }); });
    var mk = Object.keys(monate).sort();
    if (!mk.length) { box.innerHTML = '<p class="termine-empty">Für diese Auswahl sind aktuell keine Termine frei.</p>'; return; }
    var cur = box.__mon && monate[box.__mon] ? box.__mon : mk[0];
    function monatsZeichnen() {
      var y = parseInt(cur.slice(0, 4), 10), m = parseInt(cur.slice(5, 7), 10);
      var erster = new Date(Date.UTC(y, m - 1, 1)), tageImMonat = new Date(Date.UTC(y, m, 0)).getUTCDate();
      var lead = (erster.getUTCDay() + 6) % 7, i0 = mk.indexOf(cur);
      var sel = box.__sel && box.__sel.slice(0, 7) === cur && tage[box.__sel] ? box.__sel : null;
      if (!sel) { for (var d = 1; d <= tageImMonat; d++) { var kk = cur + '-' + pad(d); if (tage[kk]) { sel = kk; break; } } }
      box.__sel = sel; box.__mon = cur;
      var imMonat = []; Object.keys(tage).forEach(function (dk) { if (dk.slice(0, 7) === cur) imMonat = imMonat.concat(tage[dk]); });
      legendeBauen(box.parentNode.querySelector('.tk-legende'), imMonat);
      var h = '<div class="tk-nav"><button type="button" class="tk-zurueck" aria-label="Vorheriger Monat"' + (i0 <= 0 ? ' disabled' : '') + '>‹</button>' +
        '<h3 class="tk-monat" aria-live="polite">' + MON_LANG[m - 1] + ' ' + y + '</h3>' +
        '<button type="button" class="tk-weiter" aria-label="Nächster Monat"' + (i0 >= mk.length - 1 ? ' disabled' : '') + '>›</button></div>' +
        '<table class="tk-grid"><caption class="sr-only" style="position:absolute;left:-9999px">Terminkalender ' + MON_LANG[m - 1] + ' ' + y + '</caption><thead><tr>' + WT.map(function (w) { return '<th scope="col">' + w + '</th>'; }).join('') + '</tr></thead><tbody>';
      var zelle = 0; h += '<tr>';
      for (var l = 0; l < lead; l++) { h += '<td></td>'; zelle++; }
      for (var dn = 1; dn <= tageImMonat; dn++) {
        if (zelle && zelle % 7 === 0) h += '</tr><tr>';
        var key = cur + '-' + pad(dn), ev = tage[key] || [];
        if (!ev.length) { h += '<td><div class="tk-tag-leer"><span class="tk-nr">' + dn + '</span></div></td>'; }
        else {
          var voll = ev.filter(function (k) { return k.ausgebucht; }).length;
          var lab = dn + '. ' + MON_LANG[m - 1] + ' ' + y + ': ' + ev.length + (ev.length === 1 ? ' Termin' : ' Termine') + (voll ? ', davon ' + voll + ' ausgebucht' : '') + ': ' + ev.map(artKurz).join(', ');
          h += '<td><button type="button" class="tk-tag-btn" data-tag="' + esc(key) + '" aria-pressed="' + (key === sel ? 'true' : 'false') + '" aria-label="' + esc(lab) + '"><span class="tk-nr">' + dn + '</span>' +
            ev.slice(0, 3).map(function (k) {
              var c = artFarbe(k.kursart);
              return '<span class="tk-m' + (k.ausgebucht ? ' voll' : '') + '" style="background:' + c + ';color:' + (k.ausgebucht ? c : '#fff') + '" aria-hidden="true"><span class="tk-c">' + esc(k.kursart || '·') + '</span><span class="tk-k">' + esc(artKurz(k)) + '</span>' + (k.ausgebucht ? '<span class="tk-v"> · ausgebucht</span>' : '') + '</span>';
            }).join('') + (ev.length > 3 ? '<span class="tk-mehr" aria-hidden="true">+' + (ev.length - 3) + '</span>' : '') + '</button></td>';
        }
        zelle++;
      }
      while (zelle % 7) { h += '<td></td>'; zelle++; }
      h += '</tr></tbody></table><div class="tk-tag"></div>';
      box.innerHTML = h;
      function tagZeigen(key) {
        box.__sel = key; var d = key.split('-');
        var wd = WT_LANG[new Date(Date.UTC(+d[0], +d[1] - 1, +d[2])).getUTCDay()];
        Array.prototype.forEach.call(box.querySelectorAll('.tk-tag-btn'), function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-tag') === key ? 'true' : 'false'); });
        box.querySelector('.tk-tag').innerHTML = '<h4 class="tk-tag-kopf">' + wd + ', ' + (+d[2]) + '. ' + MON_LANG[+d[1] - 1] + ' ' + d[0] + '</h4><div class="tk-tag-liste">' + (tage[key] || []).map(rowHTML).join('') + '</div>';
      }
      if (sel) tagZeigen(sel);
      Array.prototype.forEach.call(box.querySelectorAll('.tk-tag-btn'), function (b) { b.addEventListener('click', function () { tagZeigen(b.getAttribute('data-tag')); var t = box.querySelector('.tk-tag'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'start', behavior: window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }); });
      box.querySelector('.tk-zurueck').addEventListener('click', function () { cur = mk[mk.indexOf(cur) - 1]; monatsZeichnen(); });
      box.querySelector('.tk-weiter').addEventListener('click', function () { cur = mk[mk.indexOf(cur) + 1]; monatsZeichnen(); });
    }
    monatsZeichnen();
  }

  function renderFiltered(el, all) {
    var arten = {}, staedte = {};
    all.forEach(function (k) {
      if (k.kursart && !arten[k.kursart]) arten[k.kursart] = ARTEN_NAMEN[k.kursart] || label(titelAnzeige(k.titel));
      if (k.stadt) staedte[k.stadt] = 1;
    });
    var artKeys = Object.keys(arten).sort(function (a, b) { return arten[a].localeCompare(arten[b]); });
    var stadtKeys = Object.keys(staedte).sort();
    var showArt = artKeys.length > 1, showStadt = stadtKeys.length > 1;
    var hasBg = all.some(function (k) { return istBgUk(k); });
    var hasFs = all.some(function (k) { return !!k.fuehrerschein_geeignet; });
    var hasWe = all.some(function (k) { return istWochenende(k); });

    var bar = '';
    if (showArt || showStadt || hasBg || hasFs || hasWe) {
      bar = '<div class="termine-filter">' +
        (showArt ? '<select class="tf-art" aria-label="Nach Kursart filtern"><option value="">Alle Kursarten</option>' +
          artOptionen(artKeys, arten) + '</select>' : '') +
        (showStadt ? '<select class="tf-stadt" aria-label="Nach Ort filtern"><option value="">Alle Orte</option>' +
          stadtKeys.map(function (s) { return '<option value="' + esc(s) + '">' + esc(s) + '</option>'; }).join('') + '</select>' : '') +
        (hasFs ? '<label class="tf-bg"><input type="checkbox" class="tf-fschk"> Nur Führerschein-geeignet</label>' : '') +
        (hasWe ? '<label class="tf-bg"><input type="checkbox" class="tf-wechk"> Nur Wochenende</label>' : '') +
        '<span class="tf-ansicht" role="group" aria-label="Ansicht wählen"><button type="button" data-ansicht="liste" aria-pressed="true">Liste</button><button type="button" data-ansicht="kalender" aria-pressed="false">Kalender</button></span><span class="tf-count" aria-live="polite"></span></div>';
    }
    stilEinfuegen();
    el.innerHTML = BWW_BLOCK + bar + '<details class="tk-leg"><summary>Farben erklären</summary><ul class="tk-legende" aria-label="Farben der Kursarten"></ul></details><div class="termine-rows"></div><div class="tk" hidden></div>';

    var artSel = el.querySelector('.tf-art'), stadtSel = el.querySelector('.tf-stadt'),
        bgChk = el.querySelector('.tf-bgchk'), fsChk = el.querySelector('.tf-fschk'), weChk = el.querySelector('.tf-wechk'), rows = el.querySelector('.termine-rows'),
        count = el.querySelector('.tf-count');

    function apply() {
      var a = artSel ? artSel.value : '', s = stadtSel ? stadtSel.value : '', bg = bgChk && bgChk.checked;
      var fs = fsChk && fsChk.checked, we = weChk && weChk.checked;
      var f = all.filter(function (k) {
        return (!a || k.kursart === a) && (!s || k.stadt === s) && (!bg || istBgUk(k)) &&
               (!fs || !!k.fuehrerschein_geeignet) && (!we || istWochenende(k));
      });
      var tok = rows.__tok = (rows.__tok || 0) + 1;
      if (f.length) fillRows(rows, f, tok);
      else rows.innerHTML = '<p class="termine-empty">Für diese Auswahl ist gerade nichts frei. <a href="/inhouse-kurse/">Wunschtermin anfragen</a></p>';
      if (count) count.textContent = f.length + (f.length === 1 ? ' Termin' : ' Termine');
      legendeBauen(el.querySelector('.tk-legende'), f);
      kalFilter = f; if (ansicht === 'kalender') kalBauen(el.querySelector('.tk'), f);
    }
    var ansicht = 'liste', kalFilter = [];
    var legDet = el.querySelector('.tk-leg'); if (legDet) legDet.addEventListener('toggle', function () { if (document.activeElement && document.activeElement.parentNode === legDet) legDet.__user = true; });
    Array.prototype.forEach.call(el.querySelectorAll('.tf-ansicht button'), function (b) {
      b.addEventListener('click', function () {
        ansicht = b.getAttribute('data-ansicht');
        Array.prototype.forEach.call(el.querySelectorAll('.tf-ansicht button'), function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        var kal = el.querySelector('.tk'); rows.hidden = ansicht === 'kalender'; kal.hidden = ansicht !== 'kalender';
        if (ansicht === 'kalender') kalBauen(kal, kalFilter); else legendeBauen(el.querySelector('.tk-legende'), kalFilter);
      });
    });
    [artSel, stadtSel, bgChk, fsChk, weChk].forEach(function (n) { if (n) n.addEventListener('change', apply); });
    apply();
  }

  /* ---------- Alle [data-termine]-Container befüllen ---------- */
  function initTermine() {
    var els = document.querySelectorAll('[data-termine]');
    if (!els.length) return;
    Array.prototype.forEach.call(els, function (el) {
      // Vorgerenderte Zeilen NICHT durch das Platzhalter-Gerippe ersetzen: sie stehen seit dem
      // Bau im HTML (static-first) und sind das, was Crawler/Antwortmaschinen sehen. Der
      // Erfolgsfall unten ersetzt sie gleich durch frische — frisch schlägt gebacken, aber
      // erst, wenn die frischen Daten wirklich da sind.
      if (el.getAttribute('data-prerendered')) return;
      el.innerHTML = '<div class="termine-skeleton"><div class="sk-row"></div><div class="sk-row"></div><div class="sk-row"></div></div>';
    });
    loadFeed().then(function (all) {
      // Gebackener Stand-Hinweis -> Live-Hinweis (gleiche Zeilenzahl, kein Layoutsprung)
      if (!_feedFallback) Array.prototype.forEach.call(document.querySelectorAll('[data-stand]'), function (p) {
        p.textContent = 'Aktuelle Termine. Gebucht wird online.';
      });
      Array.prototype.forEach.call(els, function (el) {
        var limitA = el.getAttribute('data-limit');
        var limit  = (!limitA || limitA === 'all') ? 0 : parseInt(limitA, 10);
        var stadt  = el.getAttribute('data-stadt') || '';
        var arten  = (el.getAttribute('data-art') || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);

        var list = all.slice();
        if (stadt) list = list.filter(function (k) { return String(k.stadt || '') === stadt; });
        if (arten.length) list = list.filter(function (k) { return arten.indexOf(String(k.kursart || '')) !== -1; });

        if (!list.length) {
          el.innerHTML = arten.length
            ? '<p class="termine-empty">Für dieses Format ist gerade kein offener Termin ausgeschrieben. ' +
              'Als Kurs bei euch vor Ort jederzeit möglich — <a href="/inhouse-kurse/">Wunschtermin anfragen</a></p>'
            : EMPTY;
          return;
        }
        if (limit > 0) {
          // Vorschau-Kästen: erst buchbare Termine, ausgebuchte nur zum Auffüllen — nie ein leerer
          // oder ausschließlich voller Kasten als erster Eindruck (DK-Entscheidung 06.09.). Spiegelt
          // termin_zeilen_html() in build.py, damit SSR und Hydration dasselbe zeigen.
          var frei = list.filter(function (k) { return !k.ausgebucht; });
          var voll = list.filter(function (k) { return k.ausgebucht; });
          var auswahl = frei.slice(0, limit);
          if (auswahl.length < limit) auswahl = auswahl.concat(voll.slice(0, limit - auswahl.length));
          var hinweis = frei.length === 0
            ? '<p class="termine-empty">Diese Termine sind belegt — ' +
              '<a href="/kontakt/#nachricht">schreib uns</a>, wir finden einen Platz.</p>'
            : '';
          el.innerHTML = BWW_BLOCK + hinweis + '<div class="termine-rows">' + auswahl.map(rowHTML).join('') + '</div>';
          return;
        }
        if (arten.length) {
          el.innerHTML = BWW_BLOCK + '<div class="termine-rows"></div>';
          var box = el.querySelector('.termine-rows'); fillRows(box, list, box.__tok = 1);
          return;
        }
        renderFiltered(el, list);
      });
    }).catch(function () {
      Array.prototype.forEach.call(els, function (el) {
        // Feed zur Laufzeit weg? Dann sind die vorgerenderten Zeilen das Beste, was wir haben —
        // höchstens einen Tag alt. Sie durch „lässt sich nicht laden" zu ersetzen wäre ein
        // Rückschritt gegenüber dem Zustand vor dem Vorrendern.
        if (el.getAttribute('data-prerendered')) return;
        el.innerHTML = '<p class="termine-empty">Die Termine lassen sich gerade nicht laden. ' +
          'Bitte kurz später erneut versuchen oder anrufen: <a href="tel:' + TEL_HREF + '">' + TEL + '</a>.</p>';
      });
    });
  }

  /* ---------- Zähler „x offene Termine" ---------- */
  function initCounters() {
    var els = document.querySelectorAll('[data-termine-count]');
    if (!els.length) return;
    loadFeed().then(function (all) {
      var frei = all.filter(function (k) { return !k.ausgebucht; }).length;
      Array.prototype.forEach.call(els, function (el) { el.textContent = frei > 0 ? String(frei) : '—'; });
    }).catch(function () {});
  }

  /* ---------- Formulare (data-api="…") ---------- */
  function wireForms(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll('form[data-api]'), function (form) {
      if (form.__ehdWired) return; // Doppel-Bindung (und damit Doppel-Absendung) verhindern
      form.__ehdWired = true;
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var endpoint = form.getAttribute('data-api');
        var status = form.querySelector('.form-status');

        // Honeypot: Bot hat das versteckte Feld ausgefüllt -> stiller Abbruch
        var hp = form.querySelector('input[name="website"]');
        if (hp && hp.value) { if (status) status.textContent = 'Danke!'; return; }

        var payload = { org: ORG_LEAD, website: '', quelle: QUELLE };
        if (KENNUNG) { payload.kennung = KENNUNG; }
        Array.prototype.forEach.call(form.querySelectorAll('[name]'), function (f) {
          var n = f.getAttribute('name');
          if (n === 'website' || n === 'consent' || n === 'newsletter') return;
          if (f.type === 'checkbox') { if (f.checked) (payload[n] = payload[n] || []).push(f.value); }
          else if (f.type === 'radio') { if (f.checked) payload[n] = f.value; }
          else if (String(f.value).trim() !== '') payload[n] = f.value;
        });
        if (payload.teilnehmerzahl) payload.teilnehmerzahl = parseInt(payload.teilnehmerzahl, 10) || undefined;
        if (payload.teilnehmer)     payload.teilnehmer     = parseInt(payload.teilnehmer, 10) || undefined;

        var btn = form.querySelector('button[type="submit"]');
        var orig = btn ? btn.textContent : '';
        if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Wird gesendet …'; }
        if (status) { status.className = 'form-status'; status.textContent = ''; }

        // Newsletter separat (Opt-in). War früher fire-and-forget ohne jede Rückmeldung —
        // ein Fehlschlag beim Newsletter-Eintrag blieb für den Nutzer unsichtbar hinter der
        // "Danke"-Meldung der Hauptanfrage. Jetzt: Ergebnis wird abgewartet und bei Fehlschlag
        // in der Erfolgsmeldung als Hinweis ergänzt (Hauptanfrage bleibt davon unberührt).
        var nl = form.querySelector('input[name="newsletter"]');
        var newsletterPromise = Promise.resolve(true);
        if (nl && nl.checked) {
          var mail = (form.querySelector('[name="email"]') || {}).value || '';
          if (mail) {
            newsletterPromise = timedFetch(API + '/api/newsletter', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(KENNUNG ? { org: ORG_LEAD, email: mail, quelle: QUELLE, website: '', kennung: KENNUNG } : { org: ORG_LEAD, email: mail, quelle: QUELLE, website: '' })
            }, 25000).then(function (r) { return r.ok; }).catch(function () { return false; });
          }
        }

        var http = 0;
        timedFetch(API + '/api/' + endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
        }, 25000).then(function (r) {
          http = r.status;
          return r.json().catch(function () { return {}; });
        }).then(function (res) {
          if (res && res.ok) {
            return newsletterPromise.then(function (newsletterOk) {
              form.innerHTML =
                '<div class="form-success"><span class="form-success-ic">✓</span>' +
                '<h3>Danke — eure Anfrage ist da!</h3>' +
                '<p>Wir melden uns persönlich und zeitnah.' +
                (res.ticket_id ? ' Eure Vorgangsnummer: <b>' + esc(res.ticket_id) + '</b>.' : '') + '</p>' +
                (newsletterOk ? '' :
                  '<p class="muted">Die Newsletter-Anmeldung hat gerade nicht geklappt — bitte später erneut versuchen.</p>') +
                '<p class="muted">Dringend? Ruft uns an: <a href="tel:' + TEL_HREF + '">' + TEL + '</a></p></div>';
              form.scrollIntoView({ behavior: 'smooth', block: 'center' });
            });
          }
          var msg;
          if (http === 429 || (res && res.error === 'too_many_requests')) {
            msg = 'Es sind gerade sehr viele Anfragen eingegangen. Bitte in etwa einer Stunde erneut versuchen — oder direkt anrufen: ' + TEL + '.';
          } else if (res && res.error === 'invalid_input') {
            msg = 'Bitte prüft die Pflichtfelder und die E-Mail-Adresse.';
          } else {
            msg = 'Das hat leider nicht geklappt. Bitte erneut versuchen oder anrufen: ' + TEL + '.';
          }
          if (status) { status.className = 'form-status is-error'; status.textContent = msg; }
          if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = orig; }
        }).catch(function (err) {
          if (status) {
            status.className = 'form-status is-error';
            status.textContent = (err && err.name === 'AbortError')
              ? 'Wir haben keine Antwort erhalten. Deine Anfrage ist möglicherweise angekommen. Bitte prüf dein Postfach oder ruf uns an, bevor du erneut sendest. Telefon: ' + TEL + '.'
              : 'Verbindung fehlgeschlagen. Bitte später erneut versuchen oder anrufen: ' + TEL + '.';
          }
          if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = orig; }
        });
      });
    });
  }

  /* ---------- Warteliste für ausgebuchte Termine ---------- */
  function ensureModal() {
    if (document.getElementById('wlModal')) return;
    var d = document.createElement('div');
    d.className = 'modal-bd'; d.id = 'wlModal'; d.hidden = true;
    d.innerHTML =
      '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="wlTitle">' +
        '<button type="button" class="modal-x" aria-label="Schließen">&times;</button>' +
        '<h3 id="wlTitle">Auf die Warteliste</h3>' +
        '<p class="m-sub" id="wlSub"></p>' +
        '<form data-api="warteliste">' +
          '<input type="hidden" name="termin" value="">' +
          '<div class="field"><label for="wlName">Name <span class="req">*</span></label>' +
            '<input id="wlName" name="name" required autocomplete="name"></div>' +
          '<div class="field"><label for="wlMail">E-Mail <span class="req">*</span></label>' +
            '<input id="wlMail" name="email" type="email" required autocomplete="email"></div>' +
          '<div class="field"><label for="wlTel">Telefon</label>' +
            '<input id="wlTel" name="telefon" type="tel" autocomplete="tel"></div>' +
          '<input class="hp" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
          '<button class="btn primary block" type="submit">Auf die Warteliste setzen</button>' +
          '<p class="form-hint">Wir verwenden deine Angaben nur, um dich zu benachrichtigen, wenn ein Platz frei wird ' +
            '(Art. 6 Abs. 1 lit. b DSGVO). Mehr dazu in der <a href="/datenschutz/">Datenschutzerklärung</a>.</p>' +
          '<p class="form-status"></p>' +
        '</form>' +
      '</div>';
    document.body.appendChild(d);
    function close() { d.hidden = true; }
    d.querySelector('.modal-x').addEventListener('click', close);
    d.addEventListener('click', function (e) { if (e.target === d) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !d.hidden) close(); });
    wireForms(d); // nur das Formular im Modal anbinden
  }

  function wireWaitlist() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('.wl-open') : null;
      if (!b) return;
      ensureModal();
      var m = document.getElementById('wlModal');
      m.querySelector('[name="termin"]').value = b.getAttribute('data-termin') || '';
      m.querySelector('#wlSub').textContent =
        (b.getAttribute('data-titel') || '') + ' — ' + (b.getAttribute('data-datum') || '') +
        '. Wir melden uns, sobald ein Platz frei wird oder ein Zusatztermin steht.';
      m.hidden = false;
      setTimeout(function () { var i = m.querySelector('#wlName'); if (i) i.focus(); }, 60);
    });
  }

  /* ---------- Kundenstimmen (optional; Bereich bleibt leer, wenn nichts da ist) ---------- */
  function initReviews() {
    var el = document.getElementById('bewertungen');
    if (!el) return;
    var sec = el.closest('section');
    // Bewertungen nur des Veranstalters, der den Kurs durchführt (data-bew-org am Abschnitt); ohne Angabe: nichts laden, nichts zeigen
    var bewOrg = sec && sec.getAttribute('data-bew-org');
    if (!bewOrg) return;
    function mk(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
    jget(API + '/api/bewertungen?org=' + encodeURIComponent(bewOrg)).then(function (d) {
      var list = (d && d.bewertungen) || [];
      if (!list.length || !sec) return;
      list.slice(0, 6).forEach(function (b) {
        var fig = mk('figure', 'card');
        var n = Math.max(1, Math.min(5, +b.sterne || 5));
        var st = mk('div', null, '★★★★★'.slice(0, n));
        st.setAttribute('role', 'img');
        st.setAttribute('aria-label', n + ' von 5 Sternen');
        // Sterne in --warn (≥ 3:1 auf Weiß/Glas, Grafikkontrast) + sichtbares Textäquivalent in --muted (≥ 4,5:1)
        st.style.cssText = 'color:var(--warn);font-size:var(--fs-lead);letter-spacing:.08em';
        var wert = mk('span', null, n + ' von 5'); wert.setAttribute('aria-hidden', 'true');
        wert.style.cssText = 'color:var(--muted);font-size:var(--fs-klein);letter-spacing:0;font-weight:600;margin-left:10px';
        var kopf = mk('div'); kopf.style.cssText = 'display:flex;align-items:center;flex-wrap:wrap'; kopf.appendChild(st); kopf.appendChild(wert);
        var bq = mk('blockquote'); bq.style.cssText = 'margin:12px 0 14px;font-size:var(--fs-base);color:var(--ink-2)';
        var t = String(b.text || '');
        if (t.length > 280) {
          var cut = t.slice(0, 280).replace(/\s+\S*$/, '');
          bq.appendChild(mk('p', null, cut + ' …'));
          var det = mk('details'); det.appendChild(mk('summary', null, 'mehr lesen')); det.appendChild(mk('p', null, t));
          bq.appendChild(det);
        } else bq.appendChild(mk('p', null, t));
        var cap = mk('figcaption', 'muted', String(b.name || '').trim() || 'Teilnehmer:in'); cap.style.fontSize = '.87rem';
        fig.appendChild(kopf); fig.appendChild(bq); fig.appendChild(cap); el.appendChild(fig);
      });
      var ag = d.aggregat, ae = sec.querySelector('[data-bew-aggregat]');
      if (ae && ag && +ag.anzahl > 0 && +ag.durchschnitt > 0) {
        ae.textContent = 'Durchschnitt ' + (+ag.durchschnitt).toFixed(1).replace('.', ',') + ' von 5 aus ' + ag.anzahl + ' Bewertungen';
        ae.hidden = false;
      }
      sec.hidden = false;
    }).catch(function () {});
  }

  /* ---------- Start ---------- */
  function boot() { decorateLinks(); initTermine(); initCounters(); wireForms(); wireWaitlist(); initReviews(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
