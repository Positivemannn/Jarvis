/* La Régie en ligne : ce que le PC confie au téléphone, dans des cases fermées à clé.
   La clé n'arrive jamais ici : ce programme garde, rend et fait passer, sans pouvoir rien lire.
   Un seul PC en est propriétaire (le premier qui se présente), un seul lien ouvre la page.
   Il lit aussi Matomo et Google pour eux, le temps d'une question, si la personne lui en a donné l'accès (acces.js). */
import { DurableObject } from "cloudflare:workers";
import { tenirAcces } from "./acces.js";
import { permis } from "../pc/page/garde.js";

const LIEN = /^[a-z0-9]{26}$/, PAGE = 8e5; // une réponse s'arrête vers 800 Ko : la suite vient à la demande suivante
const JOUR = 864e5, GARDE = 40 * JOUR; // un téléphone resté fermé plus longtemps reprend tout depuis le début
const texte = (t, code = 200, type = "text/plain") => new Response(t, { status: code, headers: { "content-type": type + "; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" } });
const json = (o, code = 200) => texte(JSON.stringify(o), code, "application/json");
const refus = (code, dit, etat) => json({ code, dit }, etat);
const csp = (hote) => `default-src 'none'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' wss://${hote} https://fonts.googleapis.com https://fonts.gstatic.com; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
const empreinte = async (t) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].map((x) => x.toString(16).padStart(2, "0")).join("");
const porteur = (q) => (q.headers.get("authorization") || "").replace(/^Bearer /, "") || (q.headers.get("sec-websocket-protocol") || "").split(/, */)[1] || "";
const COUPE = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Régie</title><body style="font:18px/1.6 system-ui;max-width:32em;margin:18vh auto;padding:0 20px"><h1>Ce téléphone a été coupé</h1><p>La copie en ligne n'existe plus. Pour en refaire une : sur ton PC, «&nbsp;Réglages&nbsp;», «&nbsp;Ton&nbsp;téléphone&nbsp;».</p>`;

export default {
  async fetch(q, env) {
    const u = new URL(q.url), [, a] = u.pathname.split("/");
    if (u.protocol === "http:" && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname)) return Response.redirect("https://" + u.host + u.pathname, 301);
    if (u.pathname === "/robots.txt") return texte("User-agent: *\nDisallow: /\n");
    if (a !== "pc" && !LIEN.test(a)) return texte("Rien ici.", 404);
    return env.ESPACE.get(env.ESPACE.idFromName("regie-" + (env.EPOQUE || "1")), { locationHint: "weur" }).fetch(q);
  },
};

export class Espace extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS reperes (nom TEXT PRIMARY KEY, valeur TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS cases (nom TEXT PRIMARY KEY, n INTEGER NOT NULL, e TEXT NOT NULL, le INTEGER NOT NULL, c TEXT);
      CREATE INDEX IF NOT EXISTS cases_n ON cases (n);
      CREATE TABLE IF NOT EXISTS boite (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, le INTEGER NOT NULL, c TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS fichiers (version TEXT NOT NULL, chemin TEXT NOT NULL, type TEXT NOT NULL, c BLOB NOT NULL, PRIMARY KEY (version, chemin));`);
    this.acces = tenirAcces(this.sql);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // tenir le fil ne réveille personne
  }
  lire(nom) { const [x] = this.sql.exec("SELECT valeur FROM reperes WHERE nom = ?", nom); return x ? x.valeur : ""; }
  noter(nom, valeur) { if (valeur) this.sql.exec("INSERT INTO reperes VALUES (?1, ?2) ON CONFLICT (nom) DO UPDATE SET valeur = ?2", nom, String(valeur)); else this.sql.exec("DELETE FROM reperes WHERE nom = ?", nom); }
  compter(table) { return this.sql.exec("SELECT COUNT(*) AS n FROM " + table).one().n; }
  rang() { return Number(this.lire("rang")) || 0; }
  coupes() { return JSON.parse(this.lire("coupes") || "[]"); }

  async fetch(q) {
    const u = new URL(q.url), [, a, ...reste] = u.pathname.split("/");
    try { return a === "pc" ? await this.pc(q, reste.join("/")) : await this.tel(q, u, a, reste); }
    catch (e) { console.error(e.message); return refus("panne", "La copie en ligne n'a pas répondu", 500); }
  }

  /* ---------- Le PC ---------- */
  async pc(q, geste) {
    const secret = porteur(q), qui = secret.length >= 40 ? await empreinte(secret) : "", maitre = this.lire("pc");
    if (!qui) return refus("inconnu", "Ce PC ne s'est pas présenté", 401);
    if (maitre && maitre !== qui) return refus("prise", "Un autre PC tient déjà cette copie en ligne", 403);
    if (geste === "ouvrir" && q.method === "POST") {
      const { lien, tel } = await q.json();
      if (!LIEN.test(lien) || !/^[0-9a-f]{64}$/.test(tel)) return refus("invalide", "Lien refusé", 400);
      this.ctx.storage.transactionSync(() => { if (lien !== this.lire("lien")) this.vider(); this.noter("pc", qui); this.noter("lien", lien); this.noter("tel", tel); });
      return json({ rang: this.rang() });
    }
    if (!maitre) return refus("coupe", "Aucun téléphone n'est relié", 410);
    if (geste === "couper" && q.method === "POST") { const { place } = await q.json(); this.ctx.storage.transactionSync(() => { this.vider(); if (place) this.noter("pc", ""); }); return json({}); }
    if (!this.lire("lien")) return refus("coupe", "Aucun téléphone n'est relié", 410);
    if (geste === "etat") return json({ lien: this.lire("lien"), rang: this.rang(), version: this.lire("version"), vu: Number(this.lire("vu")) || 0, attente: this.compter("boite"), cases: this.compter("cases"), taille: this.sql.databaseSize, acces: this.acces.etat() });
    if (geste === "cases" && q.method === "GET") return json({ cases: [...this.sql.exec("SELECT nom, e, le FROM cases WHERE c IS NOT NULL")].map((x) => [x.nom, x.e, x.le]) });
    if (geste === "cases" && q.method === "POST") {
      const { cases = [], faits = [] } = await q.json(); let n = this.rang(); const le = Date.now();
      this.ctx.storage.transactionSync(() => {
        for (const [nom, e, c] of cases) this.sql.exec("INSERT INTO cases VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (nom) DO UPDATE SET n = ?2, e = ?3, le = ?4, c = ?5", String(nom), ++n, String(e || ""), le, c || null);
        for (const id of faits) this.sql.exec("DELETE FROM boite WHERE id = ?", String(id));
        this.noter("rang", n);
        const [v] = this.sql.exec("SELECT MAX(n) AS n FROM cases WHERE c IS NULL AND le < ?", le - GARDE);
        if (v && v.n) { this.noter("socle", v.n); this.sql.exec("DELETE FROM cases WHERE c IS NULL AND le < ?", le - GARDE); }
      });
      if (cases.length || faits.length) this.crier("tel", { n, faits });
      return json({ rang: n });
    }
    if (geste === "boite") return json({ boite: [...this.sql.exec("SELECT id, c FROM boite ORDER BY n LIMIT 60")].map((x) => [x.id, x.c]) });
    if (geste === "fichiers" && q.method === "POST") {
      const { version, fichiers = [], fin } = await q.json(), avant = this.lire("version");
      if (!/^[\w-]{6,40}$/.test(version)) return refus("invalide", "Version refusée", 400);
      this.ctx.storage.transactionSync(() => {
        for (const [chemin, type, c] of fichiers) this.sql.exec("INSERT OR REPLACE INTO fichiers VALUES (?, ?, ?, ?)", version, String(chemin), String(type), Uint8Array.from(atob(c), (x) => x.charCodeAt(0)));
        if (fin) { this.noter("version", version); this.sql.exec("DELETE FROM fichiers WHERE version NOT IN (?, ?)", version, avant); } // celle d'avant reste : une page ouverte en a peut-être encore besoin
      });
      if (fin && version !== avant) this.crier("tel", { version });
      return json({});
    }
    if (geste === "acces" && q.method === "POST") { const { nom, c } = await q.json(); try { this.acces.poser(nom, c); } catch (e) { if (!e.code) throw e; return refus(e.code, e.message, 400); } return json({ acces: this.acces.etat() }); }
    if (geste === "outil" && q.method === "POST") return this.chiffres(await q.json(), false);
    if (geste === "fil") return this.brancher(q, "pc");
    return refus("inconnu", "Rien ici", 404);
  }
  /** Une question à Matomo ou à Google. « cle » ouvre l'accès : elle arrive avec la question, et ne reste pas. Leur refus porte un numéro à lui (424) : pour un téléphone, 401 et 410 veulent dire « coupé ». */
  async chiffres({ cle, ...o }, leger) { try { return json(await this.acces.demander(cle, o, leger)); } catch (e) { if (!e.code) throw e; return refus(e.code, e.message, 424); } }
  /** Lien changé ou coupé : tout s'en va, et l'ancien lien le dit au téléphone, qui vide aussi le sien. */
  vider() {
    const lien = this.lire("lien");
    if (lien) this.noter("coupes", JSON.stringify([lien, ...this.coupes()].slice(0, 20)));
    this.sql.exec("DELETE FROM cases"); this.sql.exec("DELETE FROM boite"); this.sql.exec("DELETE FROM fichiers"); this.acces.vider();
    for (const k of ["lien", "tel", "version", "vu", "pcvu", "socle"]) this.noter(k, "");
    for (const f of this.ctx.getWebSockets()) try { f.close(4001, "coupe"); } catch { /* déjà parti */ }
  }

  /* ---------- Le téléphone ---------- */
  async tel(q, u, lien, reste) {
    const api = reste[0] === "_";
    if (lien !== this.lire("lien")) return !this.coupes().includes(lien) ? texte("Rien ici.", 404) : api ? json({ coupe: true }, 410) : texte(COUPE, 410, "text/html");
    if (!api) return q.method === "GET" || q.method === "HEAD" ? this.fichier(u, lien, reste.join("/")) : texte("", 405);
    const jeton = porteur(q);
    if (!jeton || (await empreinte(jeton)) !== this.lire("tel")) return refus("inconnu", "Ce téléphone n'est pas relié", 401);
    const le = Date.now();
    if (le - (Number(this.lire("vu")) || 0) > 3e5) this.noter("vu", le);
    if (reste[1] === "cases" && q.method === "GET") return json(this.depuis(Number(u.searchParams.get("depuis")) || 0, u.searchParams.has("suite")));
    if (reste[1] === "boite" && q.method === "POST") {
      const { id, c } = await q.json();
      if (!/^[\w-]{8,60}$/.test(id) || typeof c !== "string" || c.length > 1.5e6) return refus("invalide", "Envoi refusé", 400);
      if (this.compter("boite") >= 500) return refus("pleine", "Trop de changements attendent ton PC", 507);
      this.sql.exec("INSERT OR IGNORE INTO boite (id, le, c) VALUES (?, ?, ?)", id, le, c);
      this.crier("pc", { boite: this.compter("boite") });
      return json({});
    }
    if (reste[1] === "outil" && q.method === "POST") { const o = await q.json(); return permis(o.serveur, o.outil, o.entree) ? this.chiffres(o, true) : refus("sur_pc", "Ça se fait sur ton PC", 424); }
    if (reste[1] === "fil") return this.brancher(q, "tel");
    return refus("inconnu", "Rien ici", 404);
  }
  /** Tout ce qui a changé après un rang. Une case partie arrive vide. « neuf » : le téléphone remplace sa copie au lieu de la compléter.
      « suite » : il est en train de tout reprendre, les cases parties depuis longtemps ne le concernent pas. */
  depuis(d, suivant) {
    const neuf = !d || d > this.rang() || (!suivant && d < (Number(this.lire("socle")) || 0)), cases = []; let n = neuf ? 0 : d, poids = 0, suite = false;
    for (const x of this.sql.exec("SELECT nom, n, c FROM cases WHERE n > ? " + (neuf ? "AND c IS NOT NULL " : "") + "ORDER BY n", n)) {
      if (cases.length && poids + (x.c || "").length > PAGE) { suite = true; break; }
      cases.push([x.nom, x.c]); poids += (x.c || "").length + 60; n = x.n;
    }
    return { rang: suite ? n : this.rang(), neuf, cases, suite, attente: [...this.sql.exec("SELECT id FROM boite ORDER BY n")].map((x) => x.id), ...this.lui(), version: this.lire("version") };
  }
  fichier(u, lien, chemin) {
    if (!u.pathname.startsWith("/" + lien + "/")) return new Response(null, { status: 301, headers: { location: "/" + lien + "/" } });
    const v = /^v\/([\w-]+)\/(.+)$/.exec(chemin), page = !chemin, [x] = this.sql.exec("SELECT type, c FROM fichiers WHERE version = ? AND chemin = ?", v ? v[1] : this.lire("version"), v ? v[2] : page ? "index.html" : chemin === "sw.js" ? "sw.js" : "");
    if (!x) return texte(page ? "La Régie arrive : ton PC l'envoie. Recharge dans une minute." : "Rien ici.", page ? 503 : 404);
    return new Response(x.c, { encodeBody: "manual", headers: {
      "content-type": x.type + (/^(text|application\/json)/.test(x.type) ? "; charset=utf-8" : ""), "content-encoding": "gzip",
      "cache-control": v ? "private, max-age=31536000, immutable, no-transform" : "no-store, no-transform", "content-security-policy": csp(u.host), "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow", "cross-origin-resource-policy": "same-origin", "strict-transport-security": "max-age=31536000",
    } });
  }

  /* ---------- Le fil : ce qui passe en direct entre les deux, sans rien garder ---------- */
  brancher(q, role) {
    if (q.headers.get("upgrade") !== "websocket") return refus("invalide", "Un fil est attendu ici", 426);
    const [client, ici] = Object.values(new WebSocketPair()), id = crypto.randomUUID().slice(0, 8);
    if (role === "pc") for (const f of this.ctx.getWebSockets("pc")) try { f.close(4000, "remplace"); } catch { /* déjà parti */ }
    this.ctx.acceptWebSocket(ici, [role, id]); ici.serializeAttachment({ role, id, le: Date.now() });
    if (role === "tel") ici.send(JSON.stringify({ ...this.lui(), n: this.rang(), version: this.lire("version") }));
    else { this.crier("tel", { pc: true }); ici.send(JSON.stringify({ boite: this.compter("boite") })); }
    return new Response(null, { status: 101, webSocket: client, headers: { "sec-websocket-protocol": "regie" } });
  }
  /** Le PC est là s'il a donné signe de vie il y a peu : éteint d'un coup, il ne dit pas au revoir. */
  lePC(sauf) { return this.ctx.getWebSockets("pc").filter((f) => f !== sauf && f.readyState === 1 && Date.now() - this.vie(f) < 7e4).sort((x, y) => this.vie(y) - this.vie(x))[0]; }
  vie(f) { return Math.max((f.deserializeAttachment() || {}).le || 0, Number(this.ctx.getWebSocketAutoResponseTimestamp(f)) || 0); }
  /** Est-il là, et sinon depuis quand se tait-il ? */
  lui(sauf) { const pc = !!this.lePC(sauf); return pc ? { pc } : { pc, pcVu: Math.max(Number(this.lire("pcvu")) || 0, ...this.ctx.getWebSockets("pc").map((f) => this.vie(f))) }; }
  crier(role, o) { const t = JSON.stringify(o); for (const f of this.ctx.getWebSockets(role)) try { f.send(t); } catch { /* il est parti */ } }
  webSocketMessage(f, t) {
    if (typeof t !== "string" || t === "ping") return;
    const { role, id } = f.deserializeAttachment() || {}; let o; try { o = JSON.parse(t); } catch { return; }
    if (typeof o.c !== "string") return;
    if (role === "tel") { const p = this.lePC(); if (p) p.send(JSON.stringify({ de: id, c: o.c })); else f.send(JSON.stringify(this.lui())); }
    else if (role === "pc" && typeof o.a === "string") for (const x of this.ctx.getWebSockets(o.a === "*" ? "tel" : o.a)) if ((x.deserializeAttachment() || {}).role === "tel") try { x.send(JSON.stringify({ c: o.c })); } catch { /* il est parti */ }
  }
  webSocketClose(f, code) { try { f.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* déjà fermé */ } this.partir(f); }
  webSocketError(f) { this.partir(f); }
  partir(f) {
    if ((f.deserializeAttachment() || {}).role !== "pc") return;
    if (this.lire("lien") && this.vie(f) > (Number(this.lire("pcvu")) || 0)) this.noter("pcvu", this.vie(f));
    if (!this.lePC(f)) this.crier("tel", this.lui(f));
  }
}
