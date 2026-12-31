/* Les images que la Régie prête à un réseau, le temps qu'il vienne les chercher.
   Instagram n'accepte pas un fichier : il veut une adresse publique au moment de publier (https://developers.facebook.com/documentation/instagram-platform/content-publishing, relu le 31/12/2026).
   Rien n'arrive ici sans un clic « Publier », et l'image est celle du post : elle allait devenir publique. Son nom ne se devine pas. Reprise dès qu'elle a servi, effacée au bout d'une heure de toute façon. */
export const UNE_HEURE = 36e5;
const MAX = 4e6, PLACES = 30;
/** « /i/<nom>.jpg » : le nom, ou rien. */
export const nomImage = (chemin) => (/^\/i\/([0-9a-f]{32})\.jpg$/.exec(chemin) || [])[1] || "";

export function tenirImages(sql) {
  sql.exec("CREATE TABLE IF NOT EXISTS prets (nom TEXT PRIMARY KEY, le INTEGER NOT NULL, c BLOB NOT NULL)");
  const non = (code, message) => { throw Object.assign(new Error(message), { code }); }, ranger = () => sql.exec("DELETE FROM prets WHERE le < ?", Date.now() - UNE_HEURE);
  return {
    ranger,
    /** Un JPEG, et rien d'autre : c'est ce qu'Instagram accepte, et ça ne s'exécute nulle part. */
    preter(c) {
      if (typeof c !== "string" || c.length > MAX * 1.4) non("invalide", "Image refusée"); let o; try { o = Uint8Array.from(atob(c), (x) => x.charCodeAt(0)); } catch { non("invalide", "Image refusée"); }
      if (!(o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff)) non("invalide", "Image refusée"); ranger();
      if (sql.exec("SELECT COUNT(*) AS n FROM prets").one().n >= PLACES) non("plein", "Trop d'images attendent déjà");
      const nom = crypto.randomUUID().replaceAll("-", ""); sql.exec("INSERT INTO prets VALUES (?, ?, ?)", nom, Date.now(), o); return { nom };
    },
    rendre(nom) { sql.exec("DELETE FROM prets WHERE nom = ?", String(nom)); return {}; },
    lire(nom) { const [x] = sql.exec("SELECT c FROM prets WHERE nom = ? AND le > ?", nom, Date.now() - UNE_HEURE); return x ? x.c : null; },
    vider() { sql.exec("DELETE FROM prets"); },
  };
}
