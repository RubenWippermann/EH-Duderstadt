/* T-1641 Teil 2: Kursseiten-Loop. Start erst im Sichtfeld, Pause ausserhalb; bei reduzierter Bewegung, Datensparmodus oder 2g bleibt das Poster. Stumm, Pause-Knopf 44 px. */
(function(){var v=document.querySelector("video.kurs-film-video");if(!v)return;
var m=window.matchMedia,c=navigator.connection;
if(!window.IntersectionObserver||(m&&m("(prefers-reduced-motion: reduce)").matches)||(c&&(c.saveData||/(^|-)2g$/.test(c.effectiveType||""))))return;
var box=v.parentElement,b=document.createElement("button"),stop=false;
b.type="button";b.className="kurs-film-pause";b.setAttribute("aria-label","Animation pausieren");b.setAttribute("data-state","play");b.hidden=true;box.appendChild(b);
function play(){v.muted=true;if(!v.getAttribute("src"))v.src=v.getAttribute("data-src");var p=v.play();if(p&&p.catch)p.catch(function(){})}
v.addEventListener("playing",function(){v.hidden=false;b.hidden=false});
b.addEventListener("click",function(){stop=!v.paused;if(stop)v.pause();else play();b.setAttribute("aria-label",stop?"Animation abspielen":"Animation pausieren");b.setAttribute("data-state",stop?"pause":"play")});
new IntersectionObserver(function(e){if(!e[0].isIntersecting)v.pause();else if(!stop)play()},{threshold:.25}).observe(box);})();
