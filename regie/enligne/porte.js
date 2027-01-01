/* La porte d'un espace client : la page qui demande le code, puis montre ce que la personne a préparé.
   Elle est la même pour tous et ne sait rien de personne : ni le site, ni le client. Tout s'ouvre dans le navigateur du client, avec la moitié de clé que porte son lien et le code qu'il tape. Ce qu'il répond part d'ici fermé de la même façon.
   « dansLaPage » et « vivre » partent telles quelles, en texte : elles ne se servent de rien d'extérieur à elles. */
import { vivre } from "../page/js/vivre.js";

function dansLaPage(vivre) {
  const ID = location.pathname.split("/")[2], ICI = "espace-" + ID, $ = (x) => document.getElementById(x), enc = new TextEncoder(), NONCE = document.currentScript.nonce;
  const octets = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)), texte = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const lire = () => { try { return JSON.parse(localStorage.getItem(ICI) || "{}"); } catch { return {}; } }, retenir = (o) => { try { if (o) localStorage.setItem(ICI, JSON.stringify(o)); else localStorage.removeItem(ICI); } catch { /* navigation privée : on redemandera le code */ } };
  const dire = (t, souci) => { $("dit").textContent = t; $("dit").className = souci ? "souci" : ""; }, attente = (oui) => { $("ouvrir").disabled = oui; $("ouvrir").textContent = oui ? "Ouverture" : "Ouvrir"; };
  /* « ~ » et le code derrière le lien : la personne qui a fait cette page vient la voir. Le code quitte l'adresse aussitôt, et sa visite ne se compte pas. */
  const [, deLAdresse = "", sien = ""] = /^#([\w-]{43})(?:~(\d{6}))?$/.exec(location.hash) || []; let graine = deLAdresse || lire().g || "", ouvert = null, vue = null;
  if (sien) history.replaceState(null, "", location.pathname + "#" + graine);
  const delai = (n) => (n < 60 ? n + (n > 1 ? " minutes" : " minute") : Math.round(n / 60) + (n < 90 ? " heure" : " heures"));

  /** Le lien et le code donnent trois choses : ce qui prouve qu'on les a, la clé de la page, et celle des réponses. Seule la preuve part. */
  async function cles(code) {
    const racine = await crypto.subtle.importKey("raw", octets(graine), "HKDF", false, ["deriveKey", "deriveBits"]), pour = (quoi) => ({ name: "HKDF", hash: "SHA-256", salt: enc.encode("regie-client-1 " + ID), info: enc.encode(quoi + " " + code) }), cle = (quoi) => crypto.subtle.deriveKey(pour(quoi), racine, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    return { preuve: texte(new Uint8Array(await crypto.subtle.deriveBits(pour("preuve"), racine, 256))), espace: await cle("contenu"), reponse: await cle("reponse") };
  }
  const lame = (quoi, iv) => ({ name: "AES-GCM", iv, additionalData: enc.encode(quoi + " " + ID) });
  async function ouvrir(K, quoi, c) { const u = octets(c); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(lame(quoi, u.subarray(0, 12)), K[quoi], u.subarray(12)))); }
  async function fermer(K, quoi, o) { const iv = crypto.getRandomValues(new Uint8Array(12)); return texte(new Uint8Array([...iv, ...new Uint8Array(await crypto.subtle.encrypt(lame(quoi, iv), K[quoi], enc.encode(JSON.stringify(o))))])); }
  async function poster(ou, o) { let r, j; try { r = await fetch("/c/" + ID + "/_/" + ou, { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify(o) }); j = await r.json(); } catch { throw { code: "reseau" }; } if (!r.ok) throw j; return j; }
  async function demander(code) {
    const K = await cles(code), j = await poster("ouvrir", { preuve: K.preuve, ...(sien ? { moi: true } : {}) }), o = { ...(await ouvrir(K, "espace", j.c)), le: j.le };
    /* Ce qu'il a déjà répondu, et que personne n'a encore lu : il le retrouve, tant que le texte est resté le même. */
    for (const [le, c] of j.reponses || []) { let r; try { r = await ouvrir(K, "reponse", c); } catch { continue; } const t = (o.textes || []).find((x) => x.id === r.id && x.e === r.e); if (t) Object.assign(t, { etat: r.quoi, le, mot: r.mot }); }
    return o;
  }
  /** Du texte, des liens, des dessins, et une photo qui vient avec la page : rien d'autre n'y entre. */
  function propre(html) {
    const b = new DOMParser().parseFromString(html, "text/html").body;
    for (const x of [...b.querySelectorAll("*")]) {
      if (/^(script|style|link|meta|base|iframe|object|embed|form|input|button|textarea|select|template|foreignobject)$/i.test(x.tagName)) { x.remove(); continue; }
      for (const a of [...x.attributes]) if ((/^(on|style$|src|formaction)/i.test(a.name) && !(a.name === "src" && x.tagName === "IMG" && /^data:image\/(webp|jpeg|png);base64,/.test(a.value))) || (/href$/i.test(a.name) && !/^(https?:\/\/|mailto:|#)/i.test(a.value))) x.removeAttribute(a.name);
    }
    return b.childNodes;
  }
  /** « suite » : le texte à rouvrir, ce qu'il faut en dire, et les mots déjà tapés. */
  function montrer(o, suite) {
    const st = $("habit") || Object.assign(document.createElement("style"), { id: "habit", nonce: NONCE }); st.textContent = o.css; if (!st.isConnected) document.head.append(st);
    document.title = o.titre; $("porte").hidden = true; $("espace").replaceChildren(...propre(o.html)); $("espace").hidden = $("pied").hidden = false;
    vue = vivre($("espace"), { textes: o.textes, histoire: true, ...suite, ...(sien ? { seul: "Tu regardes sa page : ce bouton ne marche que de son côté." } : { envoyer }) });
  }
  const PARTIE = { reseau: "Pas de connexion. Votre réponse n'est pas partie : réessayez.", plein: "Plusieurs réponses attendent déjà d'être lues. Réessayez plus tard.", code: "Le code de cet espace a changé. Votre réponse n'est pas partie.", ferme: "Cet espace est fermé. Votre réponse n'est pas partie.", absent: "Cet espace est fermé. Votre réponse n'est pas partie." }, pasPartie = (e) => ({ dit: PARTIE[e.code] || "L'envoi n'a pas marché. Réessayez dans une minute." });
  /** Sa réponse part fermée, comme sa page est venue. Un texte changé entre-temps se relit d'abord : il ne valide jamais ce qu'il n'a pas eu sous les yeux. */
  async function envoyer(r) {
    for (let n = 0; ; n++) {
      try { const K = await cles(ouvert.code); return (await poster("repondre", { preuve: K.preuve, vu: ouvert.page, c: await fermer(K, "reponse", r) })).le; } catch (e) { if (e.code !== "change" || n > 2) throw pasPartie(e); }
      let o; try { o = await demander(ouvert.code); } catch (e) { throw pasPartie(e); }
      const t = (o.textes || []).find((x) => x.id === r.id); ouvert.page = o.le; if (t && t.e === r.e) continue; // un chiffre a bougé ailleurs dans la page, pas ce texte
      montrer(o, { ouvrir: r.id, mot: r.mot, dit: "Ce texte vient de changer. Voici la nouvelle version. Votre réponse n'est pas partie." }); throw {};
    }
  }
  const REFUS = {
    code: (e) => "Ce code n'est pas le bon. " + (e.reste > 1 ? "Encore " + e.reste + " essais." : "Encore un essai."), pause: (e) => "Trop de codes faux. Réessayez dans " + delai(e.dans) + ".",
    ferme: () => "Cet espace est fermé. Si vous pensez que c'est une erreur, demandez à la personne qui vous a donné le lien.", absent: () => "Ce lien ne mène plus nulle part. Demandez-en un nouveau à la personne qui vous l'a donné.",
    reseau: () => "Pas de connexion. Vérifiez votre réseau, puis réessayez.",
  };
  async function entrer(code, garder) {
    attente(true); dire("");
    try { const o = await demander(code); ouvert = { code, le: Date.now(), page: o.le }; montrer(o); if (garder) retenir({ g: graine, c: code }); return true; }
    catch (e) {
      const la = lire(); if (la.c === code && ["code", "ferme", "absent"].includes(e.code)) { retenir(null); if (e.code === "code") { dire("Le code a changé. Tapez le nouveau.", true); return false; } }
      dire((REFUS[e.code] || (() => "L'ouverture n'a pas marché. Réessayez dans une minute."))(e), true); return false;
    } finally { attente(false); }
  }
  const taper = () => { $("porte").hidden = false; $("code").focus(); };
  $("formulaire").addEventListener("submit", async (e) => {
    e.preventDefault(); const code = $("code").value.replace(/\D/g, "");
    if (code.length !== 6) return dire("Le code a 6 chiffres.", true); if (!(await entrer(code, $("garder").checked))) $("code").select();
  });
  $("fermer").addEventListener("click", () => { retenir(null); location.reload(); });
  $("imprimer").addEventListener("click", () => print());
  addEventListener("hashchange", () => location.reload()); // un autre lien collé dans le même onglet
  /* Revenir dessus dix minutes plus tard : la page se remet à jour, sans rien demander. Un texte ouvert reste sous ses yeux. */
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && ouvert && !vue.occupe() && Date.now() - ouvert.le > 6e5) { ouvert.le = Date.now(); demander(ouvert.code).then((o) => { if (vue.occupe()) return; ouvert.page = o.le; montrer(o); }, () => {}); } });
  if (!graine || !(self.crypto && crypto.subtle)) { $("formulaire").hidden = true; $("quoi").textContent = graine ? "Votre navigateur est trop ancien pour ouvrir cette page. Essayez avec un autre." : "Il manque la fin du lien. Copiez-le en entier, tel que vous l'avez reçu."; $("porte").hidden = false; }
  else if (sien || (/^\d{6}$/.test(lire().c || "") && lire().g === graine)) entrer(sien || lire().c, false).then((ok) => { if (!ok) taper(); });
  else taper();
}
const STYLE = `:root{color-scheme:light dark;--f:#f4f5fb;--p:#fff;--e:#14183a;--g:#565c7d;--t:#cfd3e6;--v:#2447ff;--sv:#fff;--s:#a3240b}
@media (prefers-color-scheme:dark){:root{--f:#0f1433;--p:#1a2047;--e:#f3f4ff;--g:#b4badb;--t:#3a4275;--v:#8b9dff;--sv:#0f1433;--s:#ff9b78}}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;background:var(--f);color:var(--e);font:17px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
#porte{max-width:25rem;margin:0 auto;padding:16vh 20px 40px}#porte h1{font-size:1.9rem;line-height:1.15;letter-spacing:-.02em;margin:0 0 .5rem}#porte p{margin:0 0 1.2rem;color:var(--g)}#porte label{display:block;font-weight:600;margin:0 0 .4rem}
#code{width:100%;height:64px;border:2px solid var(--t);border-radius:12px;background:var(--p);color:inherit;font:600 1.9rem/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.32em;text-align:center;padding:0 0 0 .32em}#code:focus{outline:3px solid var(--v);outline-offset:2px;border-color:transparent}
#porte label.coche{display:flex;gap:.7rem;align-items:center;min-height:44px;margin:.7rem 0;font-weight:400}#garder{width:22px;height:22px;accent-color:var(--v)}
#ouvrir{width:100%;min-height:52px;border:0;border-radius:12px;background:var(--v);color:var(--sv);font:inherit;font-size:1.1rem;font-weight:650;cursor:pointer}#ouvrir:disabled{opacity:.6}:focus-visible{outline:3px solid var(--v);outline-offset:2px}
#porte #dit{min-height:3.2em;margin:.9rem 0 0;color:var(--e)}#porte #dit.souci{color:var(--s);font-weight:600}
#porte #donnees{font-size:.9rem;margin:1.6rem 0 0}
#pied{display:flex;flex-wrap:wrap;gap:0 1.4rem;justify-content:center;padding:8px 20px 40px}#pied button{min-height:44px;border:0;background:none;color:var(--g);font:inherit;font-size:.9rem;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
@media print{#pied{display:none}}`;
/** nonce : ce script et ce style, et eux seuls, ont le droit d'entrer dans la page. */
export const porte = (nonce) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Votre espace</title><meta name="description" content="Un espace privé, ouvert par un code."><link rel="icon" href="data:,"><style nonce="${nonce}">${STYLE}</style></head>
<body><main id="porte" hidden><h1>Votre espace</h1><p id="quoi">Tapez le code à 6 chiffres que vous avez reçu.</p>
<form id="formulaire" novalidate><label for="code">Code</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="9" aria-describedby="dit" required><label class="coche"><input type="checkbox" id="garder" checked>Rester ouvert sur cet appareil</label><button id="ouvrir">Ouvrir</button></form><p id="dit" role="status"></p><p id="donnees">Ni cookie, ni mesure d'audience. La date de votre passage est notée. Le détail est en bas de votre page, sous « Vos données ».</p></main>
<div id="espace" hidden></div><footer id="pied" hidden><button type="button" id="imprimer">Imprimer, ou enregistrer en PDF</button><button type="button" id="fermer">Fermer cet espace sur cet appareil</button></footer>
<noscript><p>Cet espace s'ouvre avec JavaScript. Activez-le dans votre navigateur.</p></noscript><script nonce="${nonce}">(${dansLaPage})(${vivre})</script></body></html>`;
export const cspPorte = (nonce) => `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
