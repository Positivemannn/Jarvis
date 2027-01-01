/* Lire Matomo, Google et Google Ads d'ici, même quand le PC est éteint. Et les nuits prises qu'un site publie : elles sont ouvertes à tous, rien à ouvrir pour elles.
   L'accès à chacun est rangé dans une boîte fermée, et ce qui l'ouvre n'est pas ici : le PC et le téléphone le donnent avec chaque question, et rien n'en reste après.
   Seule, cette copie en ligne ne peut donc rien lire. Que des lectures, les mêmes que sur le PC (pc/demandes.mjs), et aucun chiffre n'est gardé. */
import { coffre } from "../pc/page/coffre.js";
import { reduireLecture } from "../pc/page/garde.js";
import { refus, lire, demanderMatomo, matomo, searchConsole, pageParPage, rapportAnalytics, momentAnalytics, jetonService, PORTEE_ADS, googleAds, nuitsPrises } from "../pc/demandes.mjs";

const MINUTE = 6e4, MARGE = 2 * MINUTE; // un accès presque fini est renouvelé d'avance
const RESEAU = { redirect: "manual", delai: MINUTE }; // un accès ne suit jamais une redirection : il partirait ailleurs
const google = (a, nom = "Google") => (racine) => (chemin, corps) => lire(nom, racine + chemin, { ...RESEAU, method: corps ? "POST" : "GET", headers: { authorization: "Bearer " + a.jeton, ...(corps ? { "content-type": "application/json" } : {}) }, body: corps ? JSON.stringify(corps) : undefined })
  .catch((e) => { throw e.statut === 403 && /sufficient permission/i.test(e.message) ? refus("pas_partage", "ton compte Google n'a pas accès à ce site") : e; });
/** Ce qui se demande d'ici, et rien d'autre : service -> [boîte, outils]. « a » : l'accès ouvert. Sans boîte, aucune clé n'est demandée. */
const SERVICES = {
  Matomo: ["matomo", (a) => matomo(demanderMatomo({ url: a.url, porteur: a.jeton }, RESEAU))],
  "Searchconsole MCP": ["google", (a) => searchConsole(google(a)(a.url), google(a)(pageParPage(a.url)))],
  "Google Analytics": ["google", (a) => { const d = google(a)(a.donnees), vers = (geste) => ({ property, ...corps }) => d("/v1beta/" + property + geste, corps); return { run_report: (e) => rapportAnalytics(vers(":runReport"), e), run_realtime_report: (e) => momentAnalytics(vers(":runRealtimeReport"), e) }; }],
  "Google Ads": ["ads", (a) => googleAds(google(a, "Google Ads")(a.url), a.compte)],
  "Nuits prises": ["", () => ({ lire: (e) => nuitsPrises(e, RESEAU) })],
};
export const BOITES = [...new Set(Object.values(SERVICES).map(([b]) => b).filter(Boolean))];

/** sql : la mémoire de la copie en ligne. */
export function tenirAcces(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS acces (nom TEXT PRIMARY KEY, c TEXT NOT NULL, le INTEGER NOT NULL, perdu INTEGER NOT NULL DEFAULT 0)");
  const tours = new Map(), rangee = (nom) => [...sql.exec("SELECT c, perdu FROM acces WHERE nom = ?", nom)][0];
  const perdu = () => refus("acces_perdu", "cet accès ne marche plus : redonne-le sur ton PC, dans « Réglages »");
  async function ouvrir(nom, A) {
    const x = rangee(nom); if (!x) throw refus("sans_acces", "cet accès n'est pas donné à la copie en ligne");
    let a; try { a = await A.ouvrir(x.c, "acces:" + nom); } catch { throw refus("sans_acces", "cette clé n'ouvre pas cet accès"); }
    if (x.perdu && Date.now() - x.perdu < 5 * MINUTE) throw perdu(); // refusé à l'instant : on n'insiste pas à chaque question
    return a;
  }
  /** Un accès dure une heure, puis se renouvelle. Un compte de service (« cle ») en signe un autre ; les autres en échangent un. Une fois à la fois : Matomo donne alors aussi de quoi le renouveler la fois d'après, et l'ancien ne vaut plus rien. « refuse » : celui dont le service ne veut plus. */
  function renouveler(nom, A, refuse) {
    const p = (tours.get(nom) || Promise.resolve()).catch(() => {}).then(async () => {
      const avant = rangee(nom)?.c, a = await ouvrir(nom, A); if (a.jeton !== refuse && a.fin > Date.now() + MARGE) return a; // quelqu'un vient de le faire
      let r; try { r = a.cle ? await jetonService(a, PORTEE_ADS, "Le renouvellement de l'accès", RESEAU) : await lire("Le renouvellement de l'accès", a.jetons, { ...RESEAU, method: "POST", body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: a.suite, client_id: a.client, ...(a.secret ? { client_secret: a.secret } : {}) }) }); }
      catch (e) { if (!/^(invalid_grant|(invalid|unauthorized|deleted|disabled)_client)$/.test(e.motif)) throw e; sql.exec("UPDATE acces SET perdu = ? WHERE nom = ? AND c = ?", Date.now(), nom, avant); throw perdu(); } // un service en panne n'est pas un accès perdu
      if (!r.access_token) throw refus("upstream_error", "le renouvellement de l'accès n'a rien rendu");
      const n = { ...a, jeton: r.access_token, le: Date.now(), fin: Date.now() + (Number(r.expires_in) || 3600) * 1000, suite: r.refresh_token || a.suite };
      sql.exec("UPDATE acces SET c = ?, le = ?, perdu = 0 WHERE nom = ? AND c = ?", await A.fermer(n, "acces:" + nom), Date.now(), nom, avant); return n; // retiré ou redonné entre-temps, il ne revient pas
    });
    tours.set(nom, p); return p;
  }
  return {
    /** Le PC pose une boîte déjà fermée, ou la retire. */
    poser(nom, c) { if (!BOITES.includes(nom) || (c != null && (typeof c !== "string" || c.length > 2e4))) throw refus("invalide", "accès refusé"); if (c) sql.exec("INSERT OR REPLACE INTO acces (nom, c, le, perdu) VALUES (?, ?, ?, 0)", nom, c, Date.now()); else sql.exec("DELETE FROM acces WHERE nom = ?", nom); },
    etat: () => [...sql.exec("SELECT nom, le, perdu FROM acces")].map((x) => [x.nom, x.le, x.perdu]),
    vider() { sql.exec("DELETE FROM acces"); },
    /** « cle » : ce qui ouvre les boîtes. « leger » : pour le téléphone, la lecture des pages sans ce qu'il n'affiche pas. */
    async demander(cle, { serveur, outil, entree = {} }, leger) {
      const s = Object.hasOwn(SERVICES, serveur) && SERVICES[serveur]; if (!s) throw refus("invalid_argument", "ce service ne se lit pas d'ici");
      const [nom, outils] = s, poser = (a) => { const T = outils(a); if (!Object.hasOwn(T, outil)) throw refus("invalid_argument", "ça ne se demande pas d'ici"); return T[outil](entree); };
      if (!nom) return { payload: await poser(), lu: Date.now() };
      let A; try { A = await coffre(cle); } catch { throw refus("sans_acces", "il manque la clé de cet accès"); }
      let a = await ouvrir(nom, A), payload; if (a.fin <= Date.now() + MARGE) a = await renouveler(nom, A);
      try { payload = await poser(a); } catch (e) {
        if (e.code !== "acces" || e.statut === 403) throw e;
        /* Refusé : une autre question vient de le renouveler, ou il a été retiré là-bas, et un renouvellement le dira. Tout neuf et toujours le même, il n'y est pour rien : c'est ce site-là qui ne lui est pas ouvert. */
        const b = Date.now() - (a.le || 0) < 5 * MINUTE ? await ouvrir(nom, A) : await renouveler(nom, A, a.jeton); if (b.jeton === a.jeton) throw e;
        payload = await poser(b);
      }
      return { payload: leger ? reduireLecture(outil, payload, entree) : payload, lu: Date.now() };
    },
  };
}
