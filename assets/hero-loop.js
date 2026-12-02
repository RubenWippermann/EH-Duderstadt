/* Hero-Loop: nur Desktop (>=1024px, hover:hover), nicht bei prefers-reduced-motion/saveData/2g; Video erst nach load und beim Sichtbarwerden; Pause-Knopf. Mobil bleibt das Poster (Bild). */
(function(){var v=document.querySelector("video.hero-loop");if(!v)return;
var m=window.matchMedia;
if(!m||!m("(min-width:1024px)").matches||!m("(hover:hover)").matches||m("(prefers-reduced-motion: reduce)").matches){v.hidden=true;return;}
var c=navigator.connection;if(c&&(c.saveData||/(^|-)2g$/.test(c.effectiveType||""))){v.hidden=true;return;}
var box=v.parentElement,btn=document.createElement("button");btn.type="button";btn.className="hero-loop-pause";btn.setAttribute("aria-label","Animation pausieren");btn.textContent="Ⅱ";
btn.style.cssText="position:absolute;left:10px;bottom:10px;width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(0,0,0,.55);color:#fff;font-size:16px;cursor:pointer";
function start(){v.src=v.getAttribute("data-src");v.hidden=false;v.play().then(function(){box.appendChild(btn)}).catch(function(){v.hidden=true})}
btn.onclick=function(){if(v.paused){v.play();btn.textContent="Ⅱ";btn.setAttribute("aria-label","Animation pausieren")}else{v.pause();btn.textContent="▶";btn.setAttribute("aria-label","Animation abspielen")}};
function arm(){if("IntersectionObserver"in window){var io=new IntersectionObserver(function(e){if(e[0].isIntersecting){io.disconnect();start()}});io.observe(v)}else start()}
if(document.readyState==="complete")arm();else window.addEventListener("load",arm);})();
