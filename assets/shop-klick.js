/* Shop-Klickschranke: laedt shop-einbau.js erst nach Klick (Jurist 235/251). */
(function () {
  var box = document.getElementById('shop-schranke');
  var ziel = document.getElementById('pepa-shop');
  if (!box || !ziel) return;
  var knopf = box.querySelector('[data-shop-laden]');
  if (!knopf) return;
  box.hidden = false;
  knopf.addEventListener('click', function () {
    knopf.disabled = true;
    ziel.style.minHeight = '80vh';
    var s = document.createElement('script');
    s.src = 'https://shop-wippermann.de/shop-einbau.js';
    s.referrerPolicy = 'strict-origin';
    s.onerror = function () { box.hidden = false; knopf.disabled = false; };
    box.hidden = true;
    document.body.appendChild(s);
  });
})();
