/* Ce qui bouge dans la page d'un client : lire un texte en entier, le valider, demander une modification, le copier pour Substack.
   La page arrive dessinée (page-client.js), sans un seul bouton. « data-bouton » dit où en mettre un, « data-champ » où écrire, « data-de » de quel texte il s'agit, « data-si » dans quel état une partie se montre.
   Une seule fonction, qui ne se sert de rien d'extérieur à elle : la porte (enligne/porte.js) l'envoie telle quelle, en texte, et l'aperçu de la Régie l'emploie aussi. Ce que la personne voit ici est donc ce que le client aura. */
export function vivre(racine, o) {
  const T = new Map((o.textes || []).map((x) => [x.id, { ...x }])), tous = (q, de = racine) => [...de.querySelectorAll(q)], sien = (b) => b.closest("[data-de]"), page = racine.querySelector("[data-page]"), boite = o.boite || document.scrollingElement || document.documentElement;
  const jour = (le) => new Date(le).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }).replace(/^1 /, "1er "), viser = (x) => { if (x) { if (x.tagName !== "BUTTON") x.tabIndex = -1; x.focus({ preventScroll: true }); } };
  const montree = (L) => L.find((x) => !x.closest("[data-si][hidden]"));
  const dire = (de, t, souci) => { for (const x of tous("[data-dit]", de)) { x.textContent = t; x.className = "e-dit" + (souci ? " e-souci" : ""); } };
  /** Chaque partie attend son état : « attente », « oui », « non », « publie ». */
  function poser(id) {
    const t = T.get(id);
    for (const de of tous("[data-de]").filter((x) => x.dataset.de === id)) {
      for (const x of tous("[data-si]", de)) x.hidden = !x.dataset.si.split(" ").includes(t.etat);
      for (const x of tous("[data-quand]", de)) x.textContent = t.le ? jour(t.le) : "";
      for (const x of tous("[data-mot]", de)) { x.textContent = t.mot || ""; x.hidden = !t.mot; }
      for (const x of tous("[data-demande]", de)) x.hidden = true;
      for (const x of tous('[data-bouton="changer"]', de)) x.setAttribute("aria-expanded", "false");
    }
  }
  /** Un texte à la fois, en entier, ou la page. */
  let ouvert = "", haut = 0;
  function voir(id) {
    const avant = ouvert; if (!avant) haut = boite.scrollTop;
    ouvert = id; page.hidden = !!id; for (const x of tous("[data-texte]")) x.hidden = x.dataset.texte !== id;
    boite.scrollTop = id ? 0 : haut; if (id !== avant) viser(id ? racine.querySelector('[data-texte="' + id + '"] h1') : montree(tous('[data-de="' + avant + '"] [data-bouton="lire"]', page)));
  }
  const retour = () => { if (o.histoire && history.state && history.state.texte) history.back(); else voir(""); };

  async function repondre(b, quoi, mot = "") {
    const de = sien(b), id = de.dataset.de, t = T.get(id); if (!o.envoyer) return dire(de, o.seul || "");
    b.disabled = true; dire(de, "Envoi en cours");
    try { const le = await o.envoyer({ id, e: t.e, quoi, mot }); T.set(id, { ...t, etat: quoi, le, mot }); dire(de, ""); poser(id); viser(montree(tous("[data-recu]", de))); } catch (x) { dire(de, (x && x.dit) || "", true); }
    b.disabled = false;
  }
  /** Avec sa mise en forme quand il y en a une. Un navigateur plus ancien passe par l'événement de copie. */
  async function copier(t, h) {
    const sortes = h ? { "text/html": h, "text/plain": t } : { "text/plain": t };
    try { await navigator.clipboard.write([new ClipboardItem(Object.fromEntries(Object.entries(sortes).map(([k, v]) => [k, new Blob([v], { type: k })])))]); return true; } catch { /* par l'autre chemin */ }
    let ok = false; const z = document.createElement("span"), r = document.createRange(), s = window.getSelection(), mettre = (e) => { e.preventDefault(); for (const [k, v] of Object.entries(sortes)) e.clipboardData.setData(k, v); ok = true; };
    z.textContent = "-"; z.style.position = "fixed"; z.style.opacity = "0"; document.body.append(z); r.selectNodeContents(z); s.removeAllRanges(); s.addRange(r);
    document.addEventListener("copy", mettre); try { document.execCommand("copy"); } catch { /* ni l'un ni l'autre */ } document.removeEventListener("copy", mettre); s.removeAllRanges(); z.remove(); return ok;
  }
  const fait = (b, t) => { const x = b.parentNode.querySelector("[data-fait]"); if (x) x.textContent = t; };
  function enregistrer(b, image) {
    const [tete, c] = image.split(","), type = tete.slice(5).split(";")[0], a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(c), (x) => x.charCodeAt(0))], { type }));
    a.download = "photo." + type.split("/")[1].replace("jpeg", "jpg"); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); fait(b, "Photo enregistrée");
  }
  const GESTES = {
    lire: (b) => { const id = sien(b).dataset.de; if (o.histoire) history.pushState({ texte: id }, ""); voir(id); }, retour,
    oui: (b) => repondre(b, "oui"), publie: (b) => repondre(b, "publie"),
    changer(b) { const d = racine.querySelector('[data-texte="' + sien(b).dataset.de + '"] [data-demande]'), ferme = d.hidden; d.hidden = !ferme; b.setAttribute("aria-expanded", String(ferme)); if (ferme) { d.scrollIntoView({ block: "nearest" }); d.querySelector("textarea").focus({ preventScroll: true }); } },
    non(b) { const z = b.closest("[data-demande]").querySelector("textarea"), mot = z.value.trim(); if (mot) return repondre(b, "non", mot); dire(sien(b), "Écrivez en quelques mots ce qui doit changer.", true); z.focus(); },
    async copier(b) { const c = T.get(sien(b).dataset.de).copie, [t, h] = c[b.dataset.quoi]; fait(b, (await copier(t, h)) ? "Copié" : "La copie est bloquée ici"); },
    photo: (b) => enregistrer(b, sien(b).querySelector("[data-photo]").src),
  };
  for (const x of tous("[data-bouton]")) {
    const b = document.createElement("button"); b.type = "button"; b.className = x.className; for (const a of [...x.attributes]) if (/^(data|aria)-/.test(a.name)) b.setAttribute(a.name, a.value);
    b.append(...x.childNodes); x.replaceWith(b); b.onclick = () => GESTES[b.dataset.bouton](b);
  }
  for (const x of tous("[data-champ]")) { const z = document.createElement("textarea"); z.rows = 5; z.maxLength = 1000; x.replaceWith(z); }
  for (const id of T.keys()) poser(id);
  if (o.histoire) { window.onpopstate = () => voir(T.has((history.state || {}).texte) ? history.state.texte : ""); if (!o.ouvrir && T.has((history.state || {}).texte)) voir(history.state.texte); }
  if (o.ouvrir && T.has(o.ouvrir)) {
    voir(o.ouvrir); const de = racine.querySelector('[data-texte="' + o.ouvrir + '"]'); dire(de, o.dit || "", true);
    if (o.mot) { const d = de.querySelector("[data-demande]"); d.hidden = false; d.querySelector("textarea").value = o.mot; }
  }
  return { occupe: () => !!ouvert };
}
