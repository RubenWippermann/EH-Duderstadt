/* Hero-Loop: lädt das Video erst beim Sichtbarwerden, spielt nicht bei prefers-reduced-motion, Pause-Knopf. */
(function(){var v=document.querySelector("video.hero-loop");if(!v)return;
var rm=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;if(rm){v.hidden=true;return;}
var box=v.parentElement,btn=document.createElement("button");btn.type="button";btn.className="hero-loop-pause";btn.setAttribute("aria-label","Animation pausieren");btn.textContent="Ⅱ";
btn.style.cssText="position:absolute;left:10px;bottom:10px;width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.4);background:rgba(0,0,0,.55);color:#fff;font-size:16px;cursor:pointer";
function start(){v.src=v.getAttribute("data-src");v.hidden=false;v.play().then(function(){box.appendChild(btn)}).catch(function(){v.hidden=true})}
btn.onclick=function(){if(v.paused){v.play();btn.textContent="Ⅱ";btn.setAttribute("aria-label","Animation pausieren")}else{v.pause();btn.textContent="▶";btn.setAttribute("aria-label","Animation abspielen")}};
if("IntersectionObserver"in window){var io=new IntersectionObserver(function(e){if(e[0].isIntersecting){io.disconnect();start()}});io.observe(v)}else start();})();
