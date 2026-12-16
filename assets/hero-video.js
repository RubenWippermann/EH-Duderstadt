/* T-1647 Hero-Video: mobil und Desktop, Start erst bei Sichtbarkeit; bei reduzierter Bewegung/Datensparmodus bleibt das Bild. Pause-Knopf 44 px. */
(function(){var v=document.querySelector("video.hero-video");if(!v)return;
var m=window.matchMedia,c=navigator.connection;
if((m&&m("(prefers-reduced-motion: reduce)").matches)||(c&&(c.saveData||/(^|-)2g$/.test(c.effectiveType||""))))return;
var btn=document.createElement("button");btn.type="button";btn.className="hero-video-pause";btn.setAttribute("aria-label","Animation pausieren");btn.textContent="Ⅱ";
function start(){v.src=v.getAttribute("data-src");v.play().then(function(){v.hidden=false;v.parentElement.appendChild(btn)}).catch(function(){v.hidden=true})}
btn.onclick=function(){if(v.paused){v.play();btn.textContent="Ⅱ";btn.setAttribute("aria-label","Animation pausieren")}else{v.pause();btn.textContent="▶";btn.setAttribute("aria-label","Animation abspielen")}};
if("IntersectionObserver"in window){var io=new IntersectionObserver(function(e){if(e[0].isIntersecting){io.disconnect();start()}});io.observe(v.parentElement)}else start();})();
