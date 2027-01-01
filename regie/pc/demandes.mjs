/* Ce que la Régie demande à un service, et la forme de ce qu'elle en garde. Le même texte sert à ce PC et à la copie en ligne (enligne/acces.js), qui répond quand il est éteint.
   Chacun apporte son accès, la question et la réponse sont les mêmes. Rien ici n'écrit chez un service : que des lectures.
   Matomo https://developer.matomo.org/guides/reporting-api · Search Console https://developers.google.com/webmaster-tools/v1/searchanalytics/query
   Google Analytics https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport, et runRealtimeReport à côté
   Google Ads https://developers.google.com/google-ads/api/docs/keyword-planning/generate-historical-metrics, avec un compte de service : https://developers.google.com/identity/protocols/oauth2/service-account
   Les nuits prises d'un logement, elles, sont sur le site lui-même, ouvertes à tous. */
export const refus = (code, message, o) => Object.assign(new Error(message), { code, ...o });

/** Une réponse en JSON, ou un refus qui dit lequel et pourquoi. « statut » : le numéro que le service a rendu. « motif » : son mot à lui, quand il en donne un (« invalid_grant » : cet accès n'est plus valable). */
export async function lire(nom, url, o = {}) {
  let r, t = "";
  try { r = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(o.delai || 45000), ...o }); t = await r.text(); }
  catch (e) { throw refus("server_unavailable", e.name === "TimeoutError" ? nom + " met trop de temps à répondre" : nom + " n'est pas joignable : vérifie ta connexion Internet"); }
  if (r.status === 204) return {}; // fait, rien à dire
  let j = null; try { j = JSON.parse(t); } catch { /* page d'erreur en HTML */ }
  if (!r.ok) {
    const g = j && j.error && Array.isArray(j.error.details) ? j.error.details.flatMap((d) => (d && d.errors) || [])[0] : null; // Google Ads range la vraie raison là-dessous
    const m = String((j && ((g && g.message) || (j.error && (j.error.message || j.error_description)) || j.error_description || j.message || j.title || (typeof j.error === "string" && j.error))) || "").replace(/\s+/g, " ").slice(0, 260);
    if (r.status === 429) throw refus("rate_limited", nom + " reçoit trop de demandes : réessaie dans une minute");
    const api = /^([\w ]+ API) has not been used in project|^API ([\w ]+) .*disabled/i.exec(m); if (r.status === 403 && api) throw refus("acces", nom + " attend que tu actives « " + (api[1] || api[2]) + " » dans Google Cloud");
    throw refus(r.status === 401 || r.status === 403 ? "acces" : "upstream_error", nom + (r.status === 401 || r.status === 403 ? " refuse l'accès" : " a répondu par une erreur (" + r.status + ")") + (m ? " : " + m : ""), { statut: r.status, motif: g ? String(Object.values(g.errorCode || {})[0] || "").slice(0, 60) : j && typeof j.error === "string" ? j.error.slice(0, 60) : "" });
  }
  if (j === null) throw refus("upstream_error", nom + " a répondu autre chose que des données");
  return j;
}

/* ---------- Les nuits prises d'un logement, que son site publie ---------- */
/* La page que lit déjà le calendrier du site : { pris: { "un-logement": ["2027-03-04"] }, maj, manque: ["un-autre"] }. Ni accès, ni nom : il n'en sort que des dates, quoi qu'elle réponde. */
const PUBLIQUE = /^https:\/\/(?:[a-z\d-]+\.)+[a-z]{2,}\/[\w./%?&=~-]*$/i, NUIT = /^\d{4}-\d\d-\d\d$/;
export async function nuitsPrises({ adresse } = {}, o = {}) {
  if (typeof adresse !== "string" || adresse.length > 300 || !PUBLIQUE.test(adresse)) throw refus("invalid_argument", "cette adresse ne se lit pas d'ici");
  const r = await lire("Ton site", adresse, { ...o, delai: 2e4, headers: { "user-agent": "Mozilla/5.0 (compatible; RegieDeSites/1.0)", accept: "application/json" } }), P = r && r.pris, L = (x) => (Array.isArray(x) ? x : []), nom = (k) => String(k).slice(0, 60);
  if (!P || typeof P !== "object") throw refus("upstream_error", "ton site a répondu autre chose que des nuits prises");
  return { le: Math.min(Date.parse(r.maj) || Date.now(), Date.now()), pris: Object.fromEntries(Object.entries(P).slice(0, 50).map(([k, N]) => [nom(k), [...new Set(L(N).filter((d) => NUIT.test(d)))].sort().slice(0, 1000)])), manque: L(r.manque).slice(0, 50).map(nom) };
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

/* ---------- Un compte de service de Google ---------- */
const enUrl = (x) => btoa(String.fromCharCode(...(x instanceof Uint8Array ? x : new TextEncoder().encode(JSON.stringify(x))))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** Il signe sa demande lui-même : ni page où dire oui, ni mot de passe. « jetons » : l'adresse où elle s'échange contre un accès d'une heure. -> { access_token, expires_in } */
export async function jetonService({ mail, cle, id, jetons }, droits, nom = "Google", o = {}) {
  const s = Math.floor(Date.now() / 1000), corps = enUrl({ alg: "RS256", typ: "JWT", ...(id ? { kid: id } : {}) }) + "." + enUrl({ iss: mail, scope: droits, aud: "https://oauth2.googleapis.com/token", iat: s - 30, exp: s + 3500 }); let sig;
  try {
    const k = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(cle.replace(/-----[^-]+-----|\s/g, "")), (c) => c.charCodeAt(0)), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
    sig = enUrl(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", k, new TextEncoder().encode(corps))));
  } catch { throw refus("acces", "la clé de ce fichier Google est illisible"); }
  try { return await lire(nom, jetons, { ...o, method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: corps + "." + sig }) }); }
  catch (e) { // ses refus, relus le 01/01/2027, https://developers.google.com/identity/protocols/oauth2/service-account (« JWT error codes ») : la clé n'existe plus là-bas, ou l'heure d'ici est fausse
    throw /^(invalid_grant|invalid_client|deleted_client|disabled_client)$/.test(e.motif) ? Object.assign(e, { code: "acces", message: /short-lived/i.test(e.message) ? "l'heure de ce PC n'est pas juste, et Google refuse l'accès : règle-la dans Windows" : "Google ne reconnaît plus cette clé : crées-en une autre pour le même compte de service, puis choisis son fichier dans « Réglages »" }) : e;
  }
}

/* ---------- Google Ads : combien de gens tapent une recherche ---------- */
/* Une seule question, et rien ne s'écrit là-bas : ni annonce, ni campagne, ni budget. Seuls des mots partent : ni le site, ni la personne. */
export const PORTEE_ADS = "https://www.googleapis.com/auth/adwords";
const FRANCE = "geoTargetConstants/2250", PLUS = 2000, MOTS = 10, LONG = 80; // au-delà de dix mots ou de 80 lettres, Google Ads refuse une recherche
const CLAIR = { NOT_ADS_USER: "ton compte Google Ads n'est plus ouvert à la Régie : invite de nouveau son adresse", USER_PERMISSION_DENIED: "ton compte Google Ads n'est plus ouvert à la Régie : invite de nouveau son adresse", CUSTOMER_NOT_ENABLED: "ton compte Google Ads est fermé, ou pas encore ouvert : regarde ce qu'il te demande",
  // Relu le 01/01/2027, https://developers.google.com/google-ads/api/docs/api-policy/access-levels : compter des recherches demande l'accès « Basic », « De base » en français
  ...Object.fromEntries(["CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION", "DEVELOPER_TOKEN_NOT_APPROVED"].map((m) => [m, "Google Ads demande l'accès « De base » pour compter des recherches : il se demande dans Google Cloud, sur la page « Google Ads API »"])) };
let version = 26; // Google retire chaque version au bout d'un an environ : il le dit, et la suivante prend sa place
async function ads(demander, chemin, corps) {
  const depart = version;
  for (let v = depart; v < depart + 9; v++) {
    try { const r = await demander("/v" + v + "/" + chemin, corps); version = v; return r; }
    catch (e) { if (e.motif !== "UNSUPPORTED_VERSION" && (e.statut !== 404 || e.motif)) throw CLAIR[e.motif] ? Object.assign(e, { message: CLAIR[e.motif] }) : e; }
  }
  throw refus("upstream_error", "Google Ads a changé de version : il faut une mise à jour de la Régie");
}
/** Les comptes Google Ads où cet accès est invité : leurs numéros. */
export const comptesAds = async (demander) => ((await ads(demander, "customers:listAccessibleCustomers")).resourceNames || []).map((t) => (/^customers\/(\d+)$/.exec(t) || [])[1]).filter(Boolean);
/** Une recherche sans les signes que Google Ads refuse. « proche » : sans accent ni pluriel non plus, car il n'en rend qu'une pour « gîte » et « gites ». */
const permise = (t) => String(t).normalize("NFC").toLowerCase().replace(/’/g, "'").replace(/[^\p{L}\p{M}\p{N}'&+#. -]+/gu, " ").replace(/\s+/g, " ").trim();
const proche = (t) => permise(t).normalize("NFD").replace(/\p{M}/gu, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((m) => (m.length > 3 ? m.replace(/[sx]$/, "") : m)).join(" ");
/** Celle dont il veut à coup sûr : des lettres, des chiffres, et dix mots en comptant ceux qu'un trait d'union ou une apostrophe relie. */
const simple = (t) => /^[a-z0-9\u00df-\u00f6\u00f8-\u00ff\u0153' -]+$/.test(t) && t.split(/[ '-]+/).length <= MOTS, FORME = /^(KEYWORD_\w+|INVALID_KEYWORD_TEXT|ILLEGAL_CHARS|INVALID_VALUE)$/;
const DOUZE = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];
const parMois = (L) => { const P = DOUZE.map((m) => ((L || []).filter((x) => x.month === m && x.monthlySearches != null).pop() || {}).monthlySearches); return P.every((n) => n !== undefined) ? [P.map(Number)] : []; };
/** demander(chemin, corps) -> la réponse de Google. « compte » : le numéro du compte Google Ads où lire. */
export const googleAds = (demander, compte) => ({
  /** { mots } -> { lignes: [[la recherche, telle que demandée, combien de fois par mois en France, ses douze mois de janvier à décembre quand il les donne tous]] }.
      Une recherche absente de la réponse : Google n'en donne pas de nombre. Aucun mot : la question « réponds-tu ? ». */
  async volumes({ mots }) {
    if (!Array.isArray(mots) || mots.length > PLUS || !mots.every((m) => typeof m === "string" && m.length < 300)) throw refus("invalid_argument", "la Régie ne demande pas ça à Google Ads");
    if (!mots.length) { if (!(await comptesAds(demander)).includes(String(compte))) throw refus("acces", CLAIR.NOT_ADS_USER); return { lignes: [] }; }
    const M = mots.map((m) => [m, permise(m)]).filter(([, t]) => t && t.length <= LONG && t.split(" ").length <= MOTS); if (!M.length) return { lignes: [] };
    const poser = (L) => ads(demander, "customers/" + compte + ":generateKeywordHistoricalMetrics", { keywords: [...new Set(L.map(([, t]) => t))], geoTargetConstants: [FRANCE], keywordPlanNetwork: "GOOGLE_SEARCH" });
    const r = await poser(M).catch(async (e) => { // une seule recherche dont Google ne veut pas, et toute la demande est refusée : elle repart avec les plus simples
      const S = M.filter(([, t]) => simple(t)); if (!FORME.test(e.motif) || !S.length || S.length === M.length) throw e;
      await new Promise((f) => { setTimeout(f, 1200); }); return poser(S); // Google Ads ne prend qu'une demande par seconde
    });
    const J = new Map(), P = new Map(); for (const x of r.results || []) for (const t of [x.text, ...(x.closeVariants || [])]) { if (!J.has(permise(t))) J.set(permise(t), x); if (!P.has(proche(t))) P.set(proche(t), x); }
    return { lignes: M.flatMap(([m, t]) => { const k = (J.get(t) || P.get(proche(t)) || {}).keywordMetrics || {}; return k.avgMonthlySearches == null ? [] : [[m, Number(k.avgMonthlySearches) || 0, ...parMois(k.monthlySearchVolumes)]]; }) };
  },
});
