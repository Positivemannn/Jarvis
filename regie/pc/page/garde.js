/* Ce que le téléphone peut demander à ce PC. La même liste sert des deux côtés.
   « garde » : la dernière réponse part aussi dans sa copie, pour les heures où ce PC est éteint. « direct » : seulement PC allumé.
   Le reste (les clés, les réglages, un brouillon à déposer, le contenu de Notion) se fait sur le PC. */
const G = "garde", D = "direct";
export const PERMIS = {
  "Searchconsole MCP": { query: G, sites_list: D, page: D, plans: D },
  Matomo: { matomo_report_processed: D, matomo_goal_list: D, matomo_site_list: D },
  "Google Analytics": { run_report: D, run_realtime_report: D }, // il ne le demande que par l'accès direct
  "Google Ads": { volumes: D }, // lui non plus : ce PC a déjà lu les mêmes
  "Nuits prises": { lire: G },
  Brevo: { contacts_get_contacts: G, email_campaign_management_get_email_campaigns: G, lists_get_lists: D },
  "Google Sheets": { get_values: G, get_spreadsheet: D },
  "Google Calendar": { list_events: G, list_calendars: D },
  Calendly: { "users-get_current_user": G, "meetings-list_events": G },
  /* Une vérification : le service répond-il ? Elle ne rend rien d'autre. */
  Notion: { "notion-get-self": D }, Gmail: { list_labels: D }, "Google Drive": { list_shared_drives: D }, Canva: { "list-brand-kits": D }, Jotform: { get_teams: D },
};
/** Ce que les gens lisent dans chaque page, sur une période : le seul relevé de Matomo gardé. Les autres sont déjà dans la base, jour par jour. */
export const lecture = (outil, e) => outil === "matomo_report_processed" && !!e && e.period === "range" && e.reportUniqueId === "Events_getAction";
export const permis = (serveur, outil, entree) => (!Object.hasOwn(PERMIS, serveur) || !Object.hasOwn(PERMIS[serveur], outil) ? "" : lecture(outil, entree) ? G : PERMIS[serveur][outil]);

/** Une ligne par geste, et seulement ce que la page en compte. */
const LIGNE = ["label", "nb_events", "sum_event_value", "avg_event_value"];
export const reduireLecture = (outil, p, e) => (lecture(outil, e) && Array.isArray(((p || {}).report || {}).reportData) ? { ...p, report: { ...p.report, reportData: p.report.reportData.map((l) => Object.fromEntries(LIGNE.filter((k) => l[k] !== undefined).map((k) => [k, l[k]]))) } } : p);

const jours = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** Sous quel nom une réponse se garde. Les dates glissent d'un jour à l'autre : la lecture d'hier répond encore à la question d'aujourd'hui. */
export function cleReponse(serveur, outil, entree = {}) {
  const e = { ...entree };
  if (outil === "query") { const n = jours(e.startDate, e.endDate); e.jours = n > 60 ? "tout" : n; delete e.startDate; delete e.endDate; }
  if (lecture(outil, e)) e.date = jours(...e.date.split(","));
  if (outil === "list_events") { delete e.startTime; delete e.endTime; }
  if (outil === "meetings-list_events") delete e.min_start_time;
  return JSON.stringify([serveur, outil, ...Object.keys(e).sort().filter((k) => e[k] !== undefined).map((k) => [k, e[k]])]);
}
