/* L'espace d'un client : la page que la personne lui montre de son site, derrière un lien et un code.
   Elle arrive ici déjà fermée. Ce qui l'ouvre est en deux moitiés : l'une est dans le lien, après le « # », qu'un navigateur n'envoie jamais ; l'autre est le code. Aucune n'arrive ici.
   Cette copie garde donc une boîte qu'elle ne sait pas ouvrir, et ne la rend qu'à qui prouve qu'il a les deux.
   Le téléphone coupé ou changé, ces espaces restent : ils ne lui appartiennent pas. */
const MINUTE = 6e4, JOUR = 864e5, ESPACE = /^[a-z0-9]{26}$/, EMPREINTE = /^[0-9a-f]{64}$/;
const PLACES = 60, TAILLE = 1.5e6, SOUVENIR = 60 * JOUR; // coupé, un espace garde deux mois son seul nom : de quoi dire « fermé » à qui revient
const SERIE = 5, PAUSE = 15 * MINUTE;                    // cinq codes faux : un quart d'heure d'attente, puis deux fois plus à chaque série, un jour au plus
const refus = (code, etat, plus = {}) => Object.assign(new Error(code), { code, etat, plus });

export const lienClient = (id) => ESPACE.test(id);
export function tenirClients(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, preuve TEXT NOT NULL, c TEXT NOT NULL, le INTEGER NOT NULL, vu INTEGER NOT NULL DEFAULT 0, vues INTEGER NOT NULL DEFAULT 0, rates INTEGER NOT NULL DEFAULT 0, attend INTEGER NOT NULL DEFAULT 0)");
  const un = (id) => [...sql.exec("SELECT * FROM clients WHERE id = ?", id)][0], minutes = (ms) => Math.max(1, Math.ceil(ms / MINUTE));
  return {
    /** Ce que la personne en voit : quand la page est partie, quand elle a été ouverte, et les codes faux depuis. */
    liste: () => [...sql.exec("SELECT id, le, vu, vues, rates FROM clients WHERE c <> ''")],
    /** Rafraîchir ; créer ou changer le code (« neuf ») ; couper (« c » vide). « preuve » : l'empreinte de ce que le client devra montrer. */
    poser({ id, preuve, c, neuf }) {
      if (!ESPACE.test(id) || (c && !EMPREINTE.test(preuve)) || (c != null && (typeof c !== "string" || c.length > TAILLE))) throw refus("invalide", 400);
      const x = un(id), le = Date.now();
      sql.exec("DELETE FROM clients WHERE c = '' AND le < ?", le - SOUVENIR);
      if (!c) { sql.exec("UPDATE clients SET c = '', preuve = '', le = ? WHERE id = ?", le, id); return; }
      if (!neuf) { const non = !x ? "absent" : !x.c ? "ferme" : x.preuve !== preuve && "change"; if (non) throw refus(non, 424); sql.exec("UPDATE clients SET c = ?, le = ? WHERE id = ?", c, le, id); return; } // un appareil en retard ne rouvre pas ce qui a été coupé, et ne remet pas l'ancien code
      if (!(x && x.c) && sql.exec("SELECT COUNT(*) AS n FROM clients WHERE c <> ''").one().n >= PLACES) throw refus("plein", 424);
      sql.exec("INSERT INTO clients (id, preuve, c, le) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (id) DO UPDATE SET preuve = ?2, c = ?3, le = ?4, rates = 0, attend = 0", id, preuve, c, le);
    },
    /** « e » : l'empreinte de ce que le client montre, calculée avant d'entrer. D'ici à la sortie, rien n'attend : mille essais lancés ensemble se comptent un par un. « moi » : la personne va voir sa page, ce n'est pas une visite. */
    ouvrir(id, e, moi) {
      const x = un(id), le = Date.now(); if (!x) throw refus("absent", 404); if (!x.c) throw refus("ferme", 410);
      if (x.attend > le) throw refus("pause", 429, { dans: minutes(x.attend - le) });
      if (e !== x.preuve) {
        const n = x.rates + 1, pause = n % SERIE ? 0 : Math.min(PAUSE * 2 ** (n / SERIE - 1), JOUR);
        sql.exec("UPDATE clients SET rates = ?, attend = ? WHERE id = ?", n, pause && le + pause, id);
        throw pause ? refus("pause", 429, { dans: minutes(pause) }) : refus("code", 403, { reste: SERIE - (n % SERIE) });
      }
      if (!moi) sql.exec("UPDATE clients SET vu = ?, vues = ?, rates = 0, attend = 0 WHERE id = ?", le, x.vues + (le - x.vu > 30 * MINUTE ? 1 : 0), id);
      return { c: x.c, le: x.le };
    },
    vider() { sql.exec("DELETE FROM clients"); },
  };
}
