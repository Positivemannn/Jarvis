/* L'aller-retour complet d'une copie en ligne : node enligne/essai.mjs https://…
   Avec des clés tirées au hasard et des cases vides de sens. Il prend la place, puis la rend. Si un PC la tient déjà, il s'arrête sans rien toucher. */
import { Buffer } from "node:buffer";
import crypto from "node:crypto";
import zlib from "node:zlib";

const BASE = String(process.argv[2] || "").replace(/\/$/, ""), hasard = (n) => crypto.randomBytes(n).toString("base64url"), sha = (t) => crypto.createHash("sha256").update(t).digest("hex"), dodo = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LIEN = crypto.randomBytes(13).toString("hex"), SECRET = hasard(32), JETON = hasard(32);
let faux = 0; const dire = (nom, ok, vu) => { if (!ok) faux++; console.log((ok ? "ok     " : "RATÉ   ") + nom + (ok ? "" : " : " + JSON.stringify(vu).slice(0, 400))); };
const demander = async (chemin, cle, o) => { const r = await fetch(BASE + chemin, { method: o ? "POST" : "GET", headers: cle ? { authorization: "Bearer " + cle } : {}, body: o && JSON.stringify(o), redirect: "manual" }), t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* une page */ } return { code: r.status, t, j, h: r.headers }; };
const pc = (g, o) => demander("/pc/" + g, SECRET, o), tel = (g, o, jeton = JETON) => demander("/" + LIEN + "/_/" + g, jeton, o);
const fil = (chemin, cle) => new Promise((ok, ko) => { const w = new WebSocket(BASE.replace(/^http/, "ws") + chemin, ["regie", cle]); w.dits = []; w.onmessage = (e) => w.dits.push(e.data); w.onclose = (e) => w.dits.push("fermé " + e.code); w.onopen = () => ok(w); w.onerror = () => ko(new Error("le fil ne s'ouvre pas")); });
const jusqua = async (f, ms = 8000) => { for (const fin = Date.now() + ms; Date.now() < fin; await dodo(60)) if (f()) return true; return !!f(); };
const recu = (w, t) => jusqua(() => w.dits.some((x) => x.includes(t)));

/* Une adresse toute neuve répond d'abord à moitié, le temps d'arriver partout : on attend cinq bonnes réponses de suite. */
let r, bons = 0; for (const fin = Date.now() + 18e4; Date.now() < fin && bons < 5; await dodo(1500)) { r = await demander("/robots.txt").catch((e) => ({ code: 0, t: e.message })); const x = await pc("etat").catch(() => ({})); bons = r.code === 200 && r.t.startsWith("User-agent: *\nAllow: /i/\nDisallow: /") && x.j && x.j.code ? bons + 1 : 0; }
dire("l'adresse répond, et demande aux moteurs de passer leur chemin", bons === 5, r);
r = await demander("/"); dire("sans le lien, il n'y a rien à voir", r.code === 404, r);
r = await demander("/pc/etat"); dire("un PC qui ne se présente pas est refusé", r.code === 401, r);
/* La porte des espaces clients est la même pour tous, et ne sait rien de personne. */
const ESPACE = crypto.randomBytes(13).toString("hex"), chez = (preuve) => demander("/c/" + ESPACE + "/_/ouvrir", null, { preuve });
r = await demander("/c/" + ESPACE + "/"); dire("la porte d'un espace client s'affiche, avec ses protections", r.code === 200 && r.t.includes("<h1>Votre espace</h1>") && /default-src 'none'; script-src 'nonce-[0-9a-f]{32}'/.test(r.h.get("content-security-policy")) && /no-store/.test(r.h.get("cache-control")) && /noindex/.test(r.h.get("x-robots-tag")), { t: r.t, h: Object.fromEntries(r.h) });
r = await chez(hasard(32)); dire("un espace qui n'existe pas ne s'ouvre pas", r.code === 404 && r.j.code === "absent", r);
r = await demander("/i/" + crypto.randomBytes(16).toString("hex") + ".jpg"); dire("une image que personne n'a prêtée ne se trouve pas", r.code === 404, r);
r = await pc("etat"); if (r.code === 403) { console.log("Un PC tient déjà cette copie : le reste n'est pas essayé."); process.exit(faux ? 1 : 0); }
dire("rien n'est relié", r.code === 410, r);
r = await pc("ouvrir", { lien: LIEN, tel: sha(JETON) }); dire("le PC ouvre la copie", r.code === 200, r);
try {
  r = await demander("/pc/etat", hasard(32)); dire("un autre PC est refusé", r.code === 403, r);
  r = await tel("cases?depuis=0", null, hasard(32)); dire("un autre téléphone est refusé", r.code === 401, r);
  const gz = (t) => zlib.gzipSync(t).toString("base64");
  r = await pc("fichiers", { version: "essai-1", fichiers: [["index.html", "text/html", gz("<h1>Voilà é</h1>")], ["js/a.js", "text/javascript", gz("let a = 1;")], ["sw.js", "text/javascript", gz("//")]], fin: true }); dire("le PC dépose la page", r.code === 200, r);
  r = await demander("/" + LIEN + "/"); dire("la page s'ouvre, avec ses protections", r.code === 200 && r.t === "<h1>Voilà é</h1>" && /default-src 'none'/.test(r.h.get("content-security-policy")) && /noindex/.test(r.h.get("x-robots-tag")) && /no-store/.test(r.h.get("cache-control")), { t: r.t, h: Object.fromEntries(r.h) });
  r = await demander("/" + LIEN + "/v/essai-1/js/a.js"); dire("ses fichiers aussi", r.code === 200 && r.t === "let a = 1;" && /immutable/.test(r.h.get("cache-control")), r);
  const gros = "A".repeat(5e5); r = await pc("cases", { cases: [["d1", "e1", gros], ["d2", "e2", gros], ["d3", "e3", "court"]] }); dire("le PC range trois cases", r.code === 200, r);
  const p1 = (await tel("cases?depuis=0")).j, p2 = (await tel("cases?depuis=" + p1.rang)).j; dire("le téléphone les reçoit en deux fois", p1.neuf && p1.suite && p1.cases.length === 1 && !p2.suite && p2.cases.length === 2, [p1.suite, p1.cases.length, p2.suite, p2.cases.length]);
  const T = await fil("/" + LIEN + "/_/fil", JETON); dire("le fil du téléphone s'ouvre, PC absent", await recu(T, '"pc":false'), T.dits);
  const P = await fil("/pc/fil", SECRET); dire("le PC arrive, le téléphone le sait", await recu(T, '"pc":true'), T.dits);
  T.send(JSON.stringify({ c: "question" })); dire("une question passe", await recu(P, "question"), P.dits);
  const de = (JSON.parse(P.dits.find((x) => x.includes("question")) || "{}")).de; P.send(JSON.stringify({ a: de, c: "réponse" })); dire("la réponse revient", await recu(T, "réponse"), T.dits);
  P.send("ping"); dire("le fil se tient sans réveiller personne", await recu(P, "pong"), P.dits);
  r = await tel("boite", { id: "essai-00001", c: "changement" }); dire("un changement attend le PC", r.code === 200 && (await recu(P, '"boite":1')), P.dits);
  r = await pc("boite"); dire("le PC le trouve", r.j.boite.length === 1 && r.j.boite[0][1] === "changement", r);
  r = await pc("cases", { cases: [["d3", "e4", "neuf"], ["d1", "", null]], faits: ["essai-00001"] }); dire("il le range, le téléphone le sait", r.code === 200 && (await recu(T, "essai-00001")), T.dits);
  r = await tel("cases?depuis=" + p2.rang); dire("seul ce qui a changé repart", r.j.cases.length === 2 && !r.j.attente.length && r.j.cases[1][1] === null, r);
  /* Un accès fermé à clé, posé par le PC : sans ce qui l'ouvre, il ne sert à rien, et il ne se demande que de ce qui se lit d'ici. */
  r = await pc("acces", { nom: "matomo", c: "fermé" }); dire("le PC pose un accès fermé", r.code === 200 && r.j.acces.length === 1 && r.j.acces[0][0] === "matomo", r);
  const Q = { serveur: "Matomo", outil: "matomo_site_list", entree: {} }; r = await tel("outil", { cle: hasard(32), ...Q }); dire("une clé tirée au hasard ne l'ouvre pas", r.code === 424 && r.j.code === "sans_acces", r);
  r = await tel("outil", { cle: hasard(32), serveur: "Brevo", outil: "contacts_get_contacts", entree: {} }); dire("des inscrits ne se demandent pas ici", r.code === 424 && r.j.code !== "sans_acces", r);
  r = await demander("/" + LIEN + "/_/outil", hasard(32), { cle: hasard(32), ...Q }); dire("un inconnu ne demande rien", r.code === 401, r);
  r = await pc("acces", { nom: "ads", c: "fermé" }); dire("Google Ads a sa place aussi", r.code === 200 && r.j.acces.length === 2, r);
  r = await tel("outil", { cle: hasard(32), serveur: "Google Ads", outil: "volumes", entree: { mots: [] } }); dire("et rien ne l'ouvre sans sa clé", r.code === 424 && r.j.code === "sans_acces", r);
  for (const nom of ["ads", "matomo"]) r = await pc("acces", { nom, c: null }); dire("et le PC les retire", r.code === 200 && !r.j.acces.length, r);
  /* Les nuits prises d'un site : une page ouverte à tous, sans accès. La copie va la lire dehors, et n'en rend rien d'autre que des dates. */
  const nuits = (adresse, de = JETON) => tel("outil", { cle: hasard(32), serveur: "Nuits prises", outil: "lire", entree: { adresse } }, de);
  r = await nuits("https://example.com/"); dire("la copie lit un site, et refuse une page qui n'a pas de nuits prises", r.code === 424 && /a répondu autre chose/.test(r.t) && !/Example/.test(r.t), r);
  r = await nuits("http://127.0.0.1/"); dire("une adresse privée ne se lit pas d'ici", r.code === 424 && /cette adresse ne se lit pas d'ici/.test(r.t), r);
  r = await nuits("https://example.com/", hasard(32)); dire("et un inconnu ne fait lire aucun site", r.code === 401, r);
  /* L'espace d'un client : une boîte fermée, qui ne se rend qu'à qui a le lien et le code. */
  const juste = hasard(32); r = await pc("client", { id: ESPACE, preuve: sha(juste), c: "fermé", neuf: true }); dire("le PC pose un espace client", r.code === 200 && r.j.clients.length === 1, r);
  r = await chez(hasard(32)); dire("un code faux n'ouvre rien", r.code === 403 && r.j.reste === 4, r); r = await chez(juste); dire("le bon l'ouvre", r.code === 200 && r.j.c === "fermé", r); r = await tel("clients"); dire("le téléphone le voit ouvert", r.code === 200 && r.j.clients.length === 1 && r.j.clients[0].vues === 1, r);
  /* Ce que le client répond : fermé aussi, et seulement sur la page qu'il a lue. */
  const repondre = (o) => demander("/c/" + ESPACE + "/_/repondre", null, { preuve: juste, c: "avis", ...o }), vu = (await chez(juste)).j.le;
  r = await repondre({ vu, preuve: hasard(32) }); dire("sans le code, aucune réponse n'entre", r.code === 403, r); r = await repondre({ vu: vu - 1 }); dire("ni sur une page changée depuis", r.code === 409 && r.j.code === "change", r);
  r = await repondre({ vu }); dire("la bonne entre, et le PC l'apprend aussitôt", r.code === 200 && (await recu(P, '"reponses":true')), [r, P.dits]); r = await pc("clients"); const avis = (r.j.clients[0] || {}).reponses || []; dire("il la lit", avis.length === 1 && avis[0][2] === "avis", r);
  r = await pc("lues", { id: ESPACE, L: [avis[0][0]] }); dire("lue, elle s'efface, et l'espace reste ouvert", r.code === 200 && !r.j.clients[0].reponses && (await chez(juste)).code === 200, r);
  await pc("client", { id: ESPACE, c: "" }); r = await chez(juste); dire("coupé, il ne s'ouvre plus", r.code === 410 && r.j.code === "ferme", r);
  /* Une image prêtée à un réseau : tout le monde peut la lire, le temps qu'il vienne la chercher. */
  const JPEG = Buffer.from("ffd8ffe000104a46494600ffd9", "hex"), pretee = async (nom) => { const x = await fetch(BASE + "/i/" + nom + ".jpg"); return { code: x.status, type: x.headers.get("content-type"), octets: Buffer.from(await x.arrayBuffer()) }; };
  r = await pc("image", { c: Buffer.from("<html>").toString("base64") }); dire("seule une image se prête", r.code === 400 && r.j.code === "invalide", r);
  r = await pc("image", { c: JPEG.toString("base64") }); const nom = r.j.nom; dire("le PC prête une image", r.code === 200 && /^[0-9a-f]{32}$/.test(nom), r);
  r = await pretee(nom); dire("elle se lit telle quelle", r.code === 200 && r.type === "image/jpeg" && r.octets.equals(JPEG), r);
  await pc("image", { rendre: nom }); r = await pretee(nom); dire("reprise, elle ne se lit plus", r.code === 404, r);
  P.close(); dire("le PC s'en va, le téléphone le sait", await jusqua(() => T.dits.at(-1).includes('"pc":false')), T.dits);
  r = await tel("cases?depuis=0"); dire("et depuis quand", !r.j.pc && Math.abs(Date.now() - r.j.pcVu) < 6e4, r.j.pcVu);
  await pc("couper", {}); dire("coupé depuis le PC, le téléphone l'apprend", await recu(T, "fermé 4001"), T.dits);
  r = await tel("cases?depuis=0"); const page = await demander("/" + LIEN + "/"); dire("et il ne reste rien", r.code === 410 && page.code === 410 && !page.t.includes("Voilà"), [r.code, page.code]);
} finally { await pc("couper", { place: true }).catch(() => {}); }
r = await pc("etat"); dire("la place est rendue", r.code === 410, r);
console.log(faux ? faux + " raté(s)" : "Tout passe."); process.exit(faux ? 1 : 0);
