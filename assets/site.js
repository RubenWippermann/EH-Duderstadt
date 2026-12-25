/* Erste Hilfe Duderstadt — UI (Navigation, Reveal, Theme, Kleinigkeiten) */
(function () {
  'use strict';

  /* ---------- Theme (System, mit manuellem Umschalter) ---------- */
  try {
    var saved = localStorage.getItem('ehd-theme');
    if (saved === 'dark' || saved === 'light') document.documentElement.setAttribute('data-theme', saved);
  } catch (e) {}

  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme');
    if (!cur) cur = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    var next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('ehd-theme', next); } catch (e) {}
  }

  /* ---------- Mobiles Menü ---------- */
  function initNav() {
    var btn = document.querySelector('.menu-toggle');
    if (btn) {
      btn.addEventListener('click', function () {
        var open = document.body.classList.toggle('menu-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        btn.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
      });
      // Beim Klick auf einen Link schließen
      Array.prototype.forEach.call(document.querySelectorAll('.nav-links a'), function (a) {
        a.addEventListener('click', function () {
          document.body.classList.remove('menu-open');
          btn.setAttribute('aria-expanded', 'false');
        });
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { document.body.classList.remove('menu-open'); btn.setAttribute('aria-expanded', 'false'); }
      });
    }
    var hdr = document.querySelector('.site-header');
    if (hdr) {
      var onScroll = function () { hdr.classList.toggle('is-stuck', window.scrollY > 6); };
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-theme-toggle]'), function (b) {
      b.addEventListener('click', toggleTheme);
    });
  }

  /* ---------- Sanftes Einblenden ---------- */
  function zaehleStatistik(block) {
    var zahlen = block.querySelectorAll ? block.querySelectorAll('.stat b') : [];
    Array.prototype.forEach.call(zahlen, function (z) {
      var ziel = (z.textContent || '').trim();
      if (!/^\d{1,5}$/.test(ziel) || z.dataset.gezaehlt) return;
      z.dataset.gezaehlt = '1';
      /* Kein Hochzählen mehr (kein Zwischenwert „0“): die Zahl steht sofort da, nur tabellarische Ziffern */
      z.style.fontVariantNumeric = 'tabular-nums';
    });
  }
  function initReveal() {
    var els = document.querySelectorAll('.rv');
    if (!els.length) return;
    if (!('IntersectionObserver' in window) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Array.prototype.forEach.call(els, function (el) { el.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        zaehleStatistik(en.target);
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    Array.prototype.forEach.call(els, function (el, i) {
      el.style.transitionDelay = (Math.min(i % 4, 3) * 70) + 'ms';
      io.observe(el);
    });
    // Sicherheitsnetz: falls der Observer aus irgendeinem Grund nicht auslöst,
    // wird der Inhalt trotzdem sichtbar — nichts darf dauerhaft ausgeblendet bleiben.
    setTimeout(function () {
      Array.prototype.forEach.call(els, function (el) {
        if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('in');
      });
    }, 2500);
  }

  /* ---------- Kooperationshinweis im Anfrageweg ----------
     Sobald ein Lehrgang gewählt ist, den die BWW UG durchführt, muss sichtbar
     werden, wer Vertragspartner ist — das ist eine wesentliche Information. */
  function initKoop() {
    var box = document.getElementById('koopHinweis');
    if (!box) return;
    var boxes = document.querySelectorAll('input[name="kursart"][data-traeger]');
    if (!boxes.length) return;
    function sync() {
      var bww = false;
      Array.prototype.forEach.call(boxes, function (b) {
        if (b.checked && b.getAttribute('data-traeger') === 'bww') bww = true;
      });
      box.hidden = !bww;
    }
    Array.prototype.forEach.call(boxes, function (b) { b.addEventListener('change', sync); });
    sync();
  }

  /* ---------- Kursformat aus dem Link vorbelegen ----------
     Wer von einer Kursseite auf "Als Kurs vor Ort anfragen" klickt, hat schon ein Format
     gewählt — ?kurs=<Kürzel> in der URL übernimmt das ins Formular, statt es erneut
     abzufragen. Rein additiv: ohne Parameter bleibt das Formular wie bisher leer. */
  function initKursartVorbelegung() {
    var params = new URLSearchParams(location.search);
    var kurs = params.get('kurs');
    if (!kurs) return;
    var box = Array.prototype.find.call(
      document.querySelectorAll('input[name="kursart"]'),
      function (b) { return b.value === kurs; }
    );
    if (!box) return;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
  }

  /* ---------- Jahreszahl im Footer ---------- */
  function initYear() {
    var y = String(new Date().getFullYear());
    Array.prototype.forEach.call(document.querySelectorAll('[data-year]'), function (el) { el.textContent = y; });
  }

  /* ---------- „Nach oben"-Verhalten bei Formular-Anker ---------- */
  function initAnchorFocus() {
    if (!location.hash) return;
    var t = document.getElementById(location.hash.slice(1));
    if (t) setTimeout(function () { t.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 120);
  }

  /* Hero-Loop (nur wenn build.py ein <video data-hero-video> ausgibt, d. h. media/hero-duderstadt.mp4 existiert).
     Standbild (poster) bleibt, bis geladen wird; kein Start bei Datensparmodus, langsamer Verbindung
     oder prefers-reduced-motion. Start erst nach window load, danach höchstens HERO_LOOPS Wiederholungen. */
  function initHeroVideo() {
    var v = document.querySelector('video[data-hero-video]');
    if (!v) return;
    var HERO_LOOPS = 1;
    var c = navigator.connection || {};
    var langsam = /(^|-)2g$/.test(c.effectiveType || '');
    var ruhig = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (c.saveData || langsam || ruhig) return;
    function start() {
      var q = v.querySelector('source[data-src]');
      if (!q) return;
      q.src = q.getAttribute('data-src'); q.removeAttribute('data-src');
      var n = 0;
      v.addEventListener('ended', function () {
        if (n++ < HERO_LOOPS) { v.currentTime = 0; v.play().catch(function () {}); }
      });
      v.load();
      v.play().catch(function () {});
    }
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start, { once: true });
  }

  /* ---------- Offene Kurse: Schnellfilter nach Thema (nur Anzeige, JS-Zusatz; ohne JS bleibt die volle Liste) ---------- */
  function initTerminFilter() {
    if (!/\/offene-kurse-worbis\/?$/.test(location.pathname)) return;
    var box = document.querySelector('[data-termine]');
    if (!box || !box.parentNode) return;
    var kats = [['Alle', null], ['Führerschein', /Führerschein/i], ['Betrieb', /Betrieb/i],
                ['Kinder & Bildung', /Kind|Baby|Bildungs|Kita/i], ['Brandschutz', /Brandschutz/i],
                ['Sanitätsdienst & Lehrkräfte', /Sanit|Lehr/i]];
    var bar = document.createElement('div');
    bar.className = 'chips termin-filter'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Termine nach Thema filtern');
    var status = document.createElement('p');
    status.className = 'muted termin-filter-status'; status.setAttribute('aria-live', 'polite');
    var aktiv = null;
    function apply() {
      var rows = box.querySelectorAll('.termin-row'), n = 0;
      for (var i = 0; i < rows.length; i++) {
        var show = !aktiv || aktiv.test(rows[i].textContent);
        rows[i].style.display = show ? '' : 'none';
        if (show) n++;
      }
      status.textContent = aktiv ? (n ? n + ' Termine in dieser Auswahl.' : 'Für diese Auswahl gibt es aktuell keine Termine. Wähle „Alle“ oder frag einen Kurs vor Ort an.') : '';
    }
    kats.forEach(function (k, idx) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = k[0]; b.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      b.addEventListener('click', function () {
        aktiv = k[1];
        var all = bar.querySelectorAll('.chip');
        for (var j = 0; j < all.length; j++) all[j].setAttribute('aria-pressed', all[j] === b ? 'true' : 'false');
        apply();
      });
      bar.appendChild(b);
    });
    box.parentNode.insertBefore(bar, box);
    box.parentNode.insertBefore(status, box);
    if (window.MutationObserver) new MutationObserver(function () { if (aktiv) apply(); }).observe(box, { childList: true, subtree: true });
  }

  /* Mobile Sticky-Leiste: ruhig, solange der Hero-Knopf im Bild ist (IntersectionObserver, nur Klassenwechsel) */
  function initStickyRuhe() {
    var bar = document.querySelector('.sticky-cta'), hb = document.querySelector('.hero .btn.primary');
    if (!bar || !hb || !('IntersectionObserver' in window)) return;
    document.documentElement.classList.add('sticky-by-hero');
    new IntersectionObserver(function (es) { bar.classList.toggle('is-quiet', es[0].isIntersecting); }, { threshold: 0.01 }).observe(hb);
  }

  function boot() { initHeroVideo(); initNav(); initStickyRuhe(); initReveal(); initKoop(); initKursartVorbelegung(); initYear(); initAnchorFocus(); initTerminFilter(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* WA-054 (Web-Totalprüfung): Links, die in einem neuen Tab öffnen, für Screenreader ankündigen (auch dynamisch erzeugte Terminzeilen). */
(function () {
  var T = " (öffnet in neuem Tab)";
  function f() {
    var l = document.querySelectorAll('a[target="_blank"]:not([data-ext])');
    for (var i = 0; i < l.length; i++) {
      var a = l[i]; a.setAttribute("data-ext", "1");
      var tx = (a.textContent || "").toLowerCase(), al = (a.getAttribute("aria-label") || "").toLowerCase();
      if (tx.indexOf("neuem tab") > -1 || tx.indexOf("neuen tab") > -1 || tx.indexOf("neues fenster") > -1 || al.indexOf("neu") > -1) continue;
      var s = document.createElement("span"); s.className = "sr-only"; s.textContent = T; a.appendChild(s);
    }
  }
  f();
  if (window.MutationObserver && document.body) {
    var t; new MutationObserver(function () { clearTimeout(t); t = setTimeout(f, 150); }).observe(document.body, { childList: true, subtree: true });
  }
})();

;(function(){/* Keine Textwände (Ruben 11.12.): lange Absatzfolgen klappen unter „Mehr Infos“ ein; Text bleibt im HTML. */
function los(){var m=document.querySelector("main")||document.body;
if(/(agb|datenschutz|impressum|widerruf|barriere)/i.test(location.pathname)||m.__mehr)return;m.__mehr=1;
var st=document.createElement("style");st.textContent="details.mehr{margin:.25em 0 1em;text-align:inherit}details.mehr>summary{cursor:pointer;font-weight:600;min-height:44px;display:flex;align-items:center;gap:.4em;text-decoration:underline;text-underline-offset:3px}";document.head.appendChild(st);
function passt(e){return e&&/^(P|UL|OL|H3|H4|TABLE|BLOCKQUOTE)$/.test(e.tagName)&&!e.querySelector("input,button,select,textarea,img,[data-termine]")&&!/(^| )(btn|knopf|stand|status|btn-row|art$)/.test(e.className)}
function w(e){return e.textContent.trim().split(/\s+/).length}
m.querySelectorAll("h2").forEach(function(h){if(h.closest("details,form,nav,footer,aside,[role=dialog]"))return;
var r=[],e=h.nextElementSibling;while(passt(e)){r.push(e);e=e.nextElementSibling}
var start=r.length&&r[0].tagName==="P"&&w(r[0])<=70?1:0,rest=r.slice(start),n=rest.reduce(function(s,x){return s+w(x)},0);if(n<60)return;
var d=document.createElement("details"),s=document.createElement("summary");d.className="mehr";s.textContent="Mehr Infos";d.appendChild(s);h.parentNode.insertBefore(d,rest[0]);rest.forEach(function(x){d.appendChild(x)})});
function auf(){var t=location.hash&&document.getElementById(location.hash.slice(1));var d=t&&t.closest("details.mehr");if(d){d.open=true;t.scrollIntoView()}}
auf();addEventListener("hashchange",auf);addEventListener("beforeprint",function(){document.querySelectorAll("details.mehr").forEach(function(d){d.open=true})})}
document.readyState==="loading"?document.addEventListener("DOMContentLoaded",los):los()})();
