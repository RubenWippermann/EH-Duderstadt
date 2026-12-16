// Du-Wächter über das GEBAUTE HTML (T-1666): Kunden werden geduzt (Ruben 17.12.).
// Fehlschlag bei Anrede-„Sie/Ihnen/Ihr(e)“ außerhalb der Rechtstexte (impressum, datenschutz, agb, widerruf, barrierefreiheit).
// Erlaubt: „Ihr“ + kleingeschriebenes Verb (Gruppenanrede, „Ihr stellt einen Raum“) und die wörtlichen Phrasen in AUSNAHMEN (3. Person: „Sie gilt für …“).
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = join(dirname(fileURLToPath(import.meta.url)), "..");
const RECHT = /^(impressum|datenschutz|agb|widerruf|barrierefreiheit)(\/|\.html$)/;
const AUSNAHMEN = new Set([
  "Sie auf Rückfragen Legt",
  "Sie besteht aus zwei",
  "Sie gilt als Nachweis",
  "Sie gilt für alle",
  "Sie gilt für jede",
  "Sie hilft beim Eingrenzen",
  "Sie hilft die Atemwege",
  "Sie lässt sich aus",
  "Sie nimmt Anliegen auf",
  "Sie setzt eine abgeschlossene",
  "Sie sind hier stimmt",
  "Sie stellt während einer",
  "Sie verlängert nur eine",
  "Sie vermittelt dieselben Grundlagen",
  "Sie winkt den Rettungsdienst"
]);

function walk(d, out = []) { for (const n of readdirSync(d)) { if (n === ".git" || n === "node_modules" || n === "tests") continue; const p = join(d, n); statSync(p).isDirectory() ? walk(p, out) : out.push(p); } return out; }
const klartext = (s) => s.replace(/<(script|style)\b(?![^>]*ld\+json)[^>]*>[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");
export function treffer(text) {
  const res = [];
  const re = /\b(Sie|Ihnen|Ihr|Ihre[mnrs]?)\b((?:\s+[^\s]+){0,3})/g;
  let m;
  while ((m = re.exec(text))) {
    const phrase = (m[1] + m[2]).replace(/[^\p{L}\p{N} ]+/gu, "").trim();
    if (m[1] === "Ihr" && /^\s+[a-zäöüß]/.test(m[2])) continue; // Gruppenanrede „Ihr stellt …“
    if (!AUSNAHMEN.has(phrase)) res.push(phrase);
  }
  return res;
}

test("gebautes HTML: keine Kunden-Sie-Anrede außerhalb der Rechtstexte", { skip: false && !existsSync(SITE) ? "gebauter Ordner fehlt" : false }, () => {
  const fehler = [];
  for (const f of walk(SITE)) {
    const rel = relative(SITE, f);
    if (RECHT.test(rel) || !/(\.html|llms[^/]*\.txt)$/.test(rel)) continue;
    let t = readFileSync(f, "utf8");
    if (rel.endsWith(".txt")) t = t.split(/^## /m).filter((s) => !/^(Impressum|Datenschutz|AGB|Widerruf|Barrierefreiheit)/.test(s)).join("## ");
    for (const p of treffer(klartext(t))) fehler.push(`${rel}: „${p}“`);
  }
  assert.deepEqual(fehler, [], "Sie-Anrede im gebauten HTML:\n" + fehler.slice(0, 20).join("\n"));
});

test("Wächter erkennt eine eingefügte Sie-Anrede (Rot-Kontrolle)", () => {
  assert.ok(treffer("Bitte rufen Sie uns an. Wir melden uns bei Ihnen.").length >= 2);
  assert.equal(treffer("Ihr stellt einen Raum, wir bringen alles mit.").length, 0);
});
