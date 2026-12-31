/* Ce que la Régie demande à un service, et la forme de ce qu'elle en garde. Le même texte sert à ce PC et à la copie en ligne (enligne/acces.js), qui répond quand il est éteint.
   Chacun apporte son accès, la question et la réponse sont les mêmes. Rien ici n'écrit chez un service : que des lectures.
   Matomo https://developer.matomo.org/guides/reporting-api · Search Console https://developers.google.com/webmaster-tools/v1/searchanalytics/query
   Google Analytics https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport, et runRealtimeReport à côté */
export const refus = (code, message, o) => Object.assign(new Error(message), { code, ...o });

/** Une réponse en JSON, ou un refus qui dit lequel et pourquoi. « statut » : le numéro que le service a rendu. « motif » : son mot à lui, quand il en donne un (« invalid_grant » : cet accès n'est plus valable). */
export async function lire(nom, url, o = {}) {
  let r, t = "";
  try { r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(o.delai || 45000), ...o }); t = await r.text(); }
  catch (e) { throw refus("server_unavailable", e.name === "TimeoutError" ? nom + " met trop de temps à répondre" : nom + " n'est pas joignable : vérifie ta connexion Internet"); }
  if (r.status === 204) return {}; // fait, rien à dire
  let j = null; try { j = JSON.parse(t); } catch { /* page d'erreur en HTML */ }
  if (!r.ok) {
    const m = String((j && ((j.error && (j.error.message || j.error_description)) || j.error_description || j.message || j.title || (typeof j.error === "string" && j.error))) || "").replace(/\s+/g, " ").slice(0, 260);
    if (r.status === 429) throw refus("rate_limited", nom + " reçoit trop de demandes : réessaie dans une minute");
    const api = /^(?:Google )?([\w ]+ API) has not been used in project|^API ([\w ]+) .*disabled/i.exec(m); if (r.status === 403 && api) throw refus("acces", nom + " attend que tu actives « " + (api[1] || api[2]) + " » dans Google Cloud");
    throw refus(r.status === 401 || r.status === 403 ? "acces" : "upstream_error", nom + (r.status === 401 || r.status === 403 ? " refuse l'accès" : " a répondu par une erreur (" + r.status + ")") + (m ? " : " + m : ""), { statut: r.status, motif: j && typeof j.error === "string" ? j.error.slice(0, 60) : "" });
  }
  if (j === null) throw refus("upstream_error", nom + " a répondu autre chose que des données");
  return j;
}

/* ---------- Matomo ---------- */
const ENTITES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#039;": "'", "&#39;": "'" };
const enClair = (t) => (typeof t === "string" ? t.replace(/&(?:amp|lt|gt|quot|#0?39);/g, (x) => ENTITES[x]) : t);
/** « jeton » : celui que la personne a collé. « porteur » : celui que Matomo donne à la Régie, une fois autorisée. L'un comme l'autre voyage hors de l'adresse : une adresse finit dans des journaux.
    Matomo dit ses refus avec un code 200. */
export const demanderMatomo = ({ url, jeton, porteur }, o = {}) => async (methode, P = {}) => {
  const r = await lire("Matomo", url + "/index.php", { method: "POST", delai: 90000, ...o, ...(porteur ? { headers: { authorization: "Bearer " + porteur } } : {}), body: new URLSearchParams({ module: "API", method: methode, format: "json", language: "en", ...P, ...(porteur ? {} : { token_auth: jeton }) }) });
  if (r && r.result === "error") { const m = enClair(String(r.message || "")).replace(/\s+/g, " "); throw refus(/token|authenticat|access|privilege/i.test(m) ? "acces" : "upstream_error", /token|authenticat/i.test(m) ? "Matomo refuse ce jeton" : "Matomo : " + m.slice(0, 240)); }
  return r;
};
export const sitesMatomo = (demander) => demander("SitesManager.getSitesWithAtLeastViewAccess");
/** demander(methode, parametres) -> ce que l'écran peut demander à Matomo. */
export const matomo = (demander) => ({
  async matomo_report_processed(e) {
    const m = /^([A-Za-z]+)_([A-Za-z]+)$/.exec(e.reportUniqueId || "");
    if (!m) throw refus("invalid_argument", "rapport Matomo inconnu");
    const limite = Math.min(Number(e.filter_limit) || 250, 1000), decalage = Number(e.filter_offset) || 0;
    const report = await demander("API.getProcessedReport", { idSite: String(Number(e.idSite)), period: String(e.period), date: String(e.date), apiModule: m[1], apiAction: m[2], filter_limit: String(limite), filter_offset: String(decalage), ...(e.segment ? { segment: String(e.segment) } : {}), ...(e.apiParameters && e.apiParameters.flat ? { flat: "1" } : {}) });
    const d = report.reportData, tables = Array.isArray(d) ? [d] : d && typeof d === "object" ? Object.values(d).filter(Array.isArray) : [];
    for (const T of tables) for (const l of T) l.label = enClair(l.label);
    const lus = Math.max(0, ...tables.map((T) => T.length));
    return { report, pagination: { filter_limit: limite, filter_offset: decalage, returned_rows: lus, has_more: lus >= limite } };
  },
  matomo_site_list: async () => ({ sites: (await sitesMatomo(demander)).map((s) => ({ idsite: s.idsite, name: enClair(s.name), main_url: s.main_url, type: s.type })) }),
  matomo_goal_list: async (e) => ({ goals: Object.values((await demander("Goals.getGoals", { idSite: String(Number(e.idSite)) })) || {}).map((g) => ({ idgoal: g.idgoal, name: enClair(g.name) })) }),
});

/* ---------- Search Console ---------- */
/** demander(chemin, corps) -> la réponse de Google. */
export const searchConsole = (demander) => ({
  async query(e) {
    const r = await demander("/webmasters/v3/sites/" + encodeURIComponent(e.siteUrl) + "/searchAnalytics/query", { startDate: e.startDate, endDate: e.endDate, dimensions: (e.dimensions || []).map((d) => String(d).toLowerCase()), rowLimit: Math.min(Number(e.rowLimit) || 1000, 25000), dataState: String(e.dataState || "all").toLowerCase(), ...(e.scope === "GENERATIVE_AI" ? { scope: "generativeAi" } : {}) }), m = r.metadata || {};
    return { rows: r.rows || [], responseAggregationType: r.responseAggregationType || "auto", metadata: { firstIncompleteDate: m.first_incomplete_date || m.firstIncompleteDate || "" } };
  },
  sites_list: () => demander("/webmasters/v3/sites"),
});

/* ---------- Google Analytics ---------- */
/* Des totaux par jour. Les seules colonnes et les seules mesures que l'écran montre, rien d'autre ne se demande. « sans » : des pays à laisser de côté, le seul filtre possible. */
const COLONNES = { dimensions: ["date", "sessionDefaultChannelGroup", "sessionSource", "pagePath", "countryId", "deviceCategory", "hour", "hostName"], metrics: ["sessions", "engagedSessions", "screenPageViews", "userEngagementDuration"] };
const LIGNES = 3e3; // autant de lignes par demande : une réponse trop grosse ne passe pas
export async function rapportAnalytics(d, e) {
  const noms_ = (k) => (Array.isArray(e[k]) ? e[k] : []).map((x) => String((x || {}).name)), jour_ = (t) => /^\d{4}-\d\d-\d\d$/.test(t || ""), [plage] = e.dateRanges || [{}], sans = (Array.isArray(e.sans) ? e.sans : []).map(String);
  if (!/^properties\/\d{4,15}$/.test(e.property || "") || !jour_(plage.startDate) || !jour_(plage.endDate) || ["dimensions", "metrics"].some((k) => !noms_(k).length || noms_(k).some((n) => !COLONNES[k].includes(n))) || sans.length > 60 || !sans.every((c) => /^[A-Z]{2}$/.test(c))) throw refus("invalid_argument", "la Régie ne demande pas ça à Google Analytics");
  /* Toujours dans le même ordre : d'une page de résultats à l'autre, aucune ligne ne se perd ni ne revient. Les plus fournies d'abord. */
  const r = await d({ property: e.property, dateRanges: [{ startDate: plage.startDate, endDate: plage.endDate }], dimensions: noms_("dimensions").map((name) => ({ name })), metrics: noms_("metrics").map((name) => ({ name })), ...(sans.length ? { dimensionFilter: { notExpression: { filter: { fieldName: "countryId", inListFilter: { values: sans } } } } } : {}), orderBys: [{ metric: { metricName: noms_("metrics")[0] }, desc: true }, ...noms_("dimensions").map((dimensionName) => ({ dimension: { dimensionName } }))], limit: String(LIGNES), offset: String(Number(e.offset) || 0) });
  if (!r.kind && !r.metricHeaders) throw refus("upstream_error", "Google Analytics a répondu autre chose que des chiffres"); // sans aucune visite, il rend un rapport sans lignes, pas rien
  return { total: Number(r.rowCount) || 0, seuil: !!(r.metadata || {}).subjectToThresholding, lignes: (r.rows || []).map((x) => [(x.dimensionValues || []).map((v) => String(v.value ?? "")), (x.metricValues || []).map((v) => Number(v.value) || 0)]) };
}

/** Qui est là en ce moment : Google n'en garde qu'une demi-heure. Combien, et sur quelle page, par son titre. Jamais une ville, ni une personne. */
export async function momentAnalytics(d, e) {
  const D = (Array.isArray(e.dimensions) ? e.dimensions : []).map((x) => String((x || {}).name)), P = Array.isArray(e.minuteRanges) ? e.minuteRanges : [], sans = (Array.isArray(e.sans) ? e.sans : []).map(String), minute = (n) => Number.isInteger(n) && n >= 0 && n < 30;
  if (!/^properties\/\d{4,15}$/.test(e.property || "") || D.some((n) => n !== "unifiedScreenName") || D.length > 1 || !P.length || P.length > 2 || !P.every((x) => /^[a-z]{1,12}$/.test((x || {}).name) && minute(x.startMinutesAgo) && minute(x.endMinutesAgo)) || sans.length > 60 || !sans.every((c) => /^[A-Z]{2}$/.test(c))) throw refus("invalid_argument", "la Régie ne demande pas ça à Google Analytics");
  const r = await d({ property: e.property, dimensions: D.map((name) => ({ name })), metrics: [{ name: "activeUsers" }], minuteRanges: P.map(({ name, startMinutesAgo, endMinutesAgo }) => ({ name, startMinutesAgo, endMinutesAgo })), ...(sans.length ? { dimensionFilter: { notExpression: { filter: { fieldName: "countryId", inListFilter: { values: sans } } } } } : {}), limit: "100" });
  if (!r.kind && !r.metricHeaders) throw refus("upstream_error", "Google Analytics a répondu autre chose que des chiffres"); // personne : un rapport sans lignes, pas rien
  return { lignes: (r.rows || []).map((x) => [(x.dimensionValues || []).map((v) => String(v.value ?? "")), Number(((x.metricValues || [])[0] || {}).value) || 0]) };
}
