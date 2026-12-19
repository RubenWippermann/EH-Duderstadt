/* 17.12. Einheitlich für alle Videos (video[data-film]): Standbild liegt immer darunter, das Video bleibt unsichtbar
   (opacity 0), bis „playing“ kommt. Quelle erst bei Sichtbarkeit, Pause ausserhalb. Nie ein Knopf: abgelehntes play(),
   reduzierte Bewegung, Datensparmodus oder 2g lassen einfach das Standbild stehen. */
(function(){var m=window.matchMedia,c=navigator.connection;
if(!window.IntersectionObserver||(m&&m("(prefers-reduced-motion: reduce)").matches)||(c&&(c.saveData||/(^|-)2g$/.test(c.effectiveType||""))))return;
Array.prototype.forEach.call(document.querySelectorAll("video[data-film]"),function(v){
v.addEventListener("playing",function(){v.classList.add("laeuft")});
function play(){v.muted=true;if(!v.getAttribute("src")){var w=v.getAttribute("data-src-webm");var sf=navigator.vendor==="Apple Computer, Inc."&&v.canPlayType('video/quicktime; codecs="hvc1"');var mp=v.getAttribute("data-src");v.src=(w&&sf)?w.replace(/\.webm$/,".mov"):(w&&!sf&&v.canPlayType('video/webm; codecs="vp9"'))?w:mp;v.addEventListener("error",function(){var c=v.getAttribute("src");if(/\.mov$/.test(c)&&w)v.src=w;else if(c!==mp&&mp)v.src=mp;else return;v.play().catch(function(){})})}var p=v.play();if(p&&p.catch)p.catch(function(){})}
new IntersectionObserver(function(e){if(e[0].isIntersecting)play();else v.pause()},{threshold:.25}).observe(v.parentElement);});})();
