/* ============================================================
 * SERVEUR JARVIS (Cloudflare Worker) : « Se connecter avec Google »
 * Remplace le script Google à installer : même langage que le pont ({k, a, p} -> {ok, d}).
 *
 * Réglages dans Cloudflare (Settings > Variables and Secrets), jamais dans ce fichier (ANTHROPIC_API_KEY : voir brain.js) :
 *   GOOGLE_CLIENT_ID      (texte)  identifiant du client OAuth Google
 *   GOOGLE_CLIENT_SECRET  (secret) secret du client OAuth Google
 * Liaison KV : JV (stockage des sessions, accès Google chiffrés, sauvegardes du jeu)
 *
 * Sécurité :
 *  - l'accès Google longue durée (refresh token) est chiffré (AES-GCM) avant d'être rangé ;
 *  - la session donnée au téléphone n'est rangée que sous forme d'empreinte (SHA-256) ;
 *  - aucun mail n'est stocké : lu à la demande, renvoyé, oublié ;
 *  - AUCUN ENVOI de mail dans cette version : brouillons seulement.
 * ============================================================ */

import { think as brainThink } from './brain.js';
import { wellKnown, register, authorize, finishAuthorize, token as oauthToken, mcp, corsMcp } from './mcp.js';

const APP = 'https://positivemannn.github.io/Jarvis/';
const ORIGIN = 'https://positivemannn.github.io';
const SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/gmail.modify', 'https://www.googleapis.com/auth/calendar'];
const SESSION_DAYS = 90;
const G = 'https://gmail.googleapis.com/gmail/v1/users/me/';
const C = 'https://www.googleapis.com/calendar/v3/';

/* ---------- outils ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => unb64(String(s || '').replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s || '').length + 3) % 4));
const utf8b64 = s => b64(enc.encode(String(s)));
class Err extends Error { constructor(code, msg) { super(msg); this.code = code; } }

async function aesKey(env) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('jarvis-kv|' + env.GOOGLE_CLIENT_SECRET));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text));
  return b64(iv) + '.' + b64(new Uint8Array(ct));
}
async function open(env, box) {
  const [iv, ct] = String(box).split('.');
  return dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(env), unb64(ct)));
}
const cookie = (req, name) => { const m = new RegExp('(?:^|;\\s*)' + name + '=([^;]+)').exec(req.headers.get('Cookie') || ''); return m ? m[1] : ''; };
const html = (title, body, status) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font:17px system-ui;max-width:460px;margin:40px auto;padding:0 18px;color:#0d1533"><h2>' + title + '</h2>' + body + '<p><a href="' + APP + '">Revenir à Jarvis</a></p></body>', { status: status || 200, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' } });

/* ---------- connexion Google ---------- */
async function login(req, env) {
  const base = new URL(req.url).origin, state = rand(16), verifier = rand(32);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
  const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  u.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: base + '/callback', response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state, code_challenge: challenge, code_challenge_method: 'S256' });
  const h = new Headers({ Location: u.toString(), 'Cache-Control': 'no-store' });
  h.append('Set-Cookie', 'jst=' + state + '.' + verifier + '; Path=/callback; Max-Age=600; HttpOnly; Secure; SameSite=Lax');
  return new Response(null, { status: 302, headers: h });
}

async function callback(req, env) {
  const url = new URL(req.url), base = url.origin, q = url.searchParams;
  if (q.get('error')) return html('Connexion annulée', '<p>Google n\'a pas donné l\'accès (' + q.get('error').replace(/[<>&"]/g, '') + ').</p>', 400);
  const [st, verifier] = cookie(req, 'jst').split('.');
  if (!st || st !== q.get('state')) return html('Connexion expirée', '<p>Relance la connexion depuis Jarvis.</p>', 400);
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: q.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: base + '/callback', grant_type: 'authorization_code', code_verifier: verifier || '' }) });
  const t = await r.json();
  if (!r.ok || !t.id_token) return html('Connexion refusée', '<p>Google a refusé l\'échange. Relance la connexion depuis Jarvis.</p>', 400);
  const granted = String(t.scope || '').split(' ');
  const missing = SCOPES.filter(s => s.startsWith('https') && granted.indexOf(s) < 0);
  if (missing.length) return html('Il manque une autorisation', '<p>Jarvis a besoin de tes mails et de ton agenda. Relance la connexion et coche toutes les cases proposées par Google.</p><p><a href="' + base + '/login">Recommencer</a></p>', 400);
  /* id_token reçu directement de Google en HTTPS : on lit son contenu sans revérifier la signature. */
  const idt = JSON.parse(dec.decode(unb64url(t.id_token.split('.')[1])));
  if (idt.aud !== env.GOOGLE_CLIENT_ID || !idt.sub) return html('Connexion refusée', '<p>Réponse de Google inattendue.</p>', 400);
  const uk = 'u:' + idt.sub, old = await env.JV.get(uk, 'json');
  const rt = t.refresh_token ? await seal(env, t.refresh_token) : old && old.rt;
  if (!rt) return html('Connexion incomplète', '<p>Google n\'a pas donné d\'accès durable. Relance la connexion.</p>', 400);
  await env.JV.put(uk, JSON.stringify({ rt, email: idt.email || '', since: (old && old.since) || Date.now() }));
  { const ek = 'e:' + idt.sub, ec = await env.JV.get(ek, 'json'); if (ec && ec.n >= 5) await env.JV.delete(ek); } /* 5 codes faux : une nouvelle connexion Google remet le code à choisir */
  await env.JV.put('t:' + idt.sub, await seal(env, JSON.stringify({ at: t.access_token, exp: Date.now() + (Number(t.expires_in) || 3000) * 1000 - 120000 })), { expirationTtl: 3600 });
  const jm = cookie(req, 'jmcp');
  if (/^[0-9a-f]{32}$/.test(jm)) { /* connexion lancée par l'ajout de Jarvis dans ChatGPT ou Claude */
    const to = await finishAuthorize(env, jm, idt.sub);
    if (to) { const hm = new Headers({ Location: to, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); hm.append('Set-Cookie', 'jst=; Path=/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax'); hm.append('Set-Cookie', 'jmcp=; Path=/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax'); return new Response(null, { status: 302, headers: hm }); }
  }
  const token = rand(32);
  await env.JV.put('s:' + await sha(token), idt.sub, { expirationTtl: SESSION_DAYS * 86400 });
  const link = APP + '#c=' + btoa(base + '/api ' + token);
  const h = new Headers({ Location: link, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  h.append('Set-Cookie', 'jst=; Path=/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
  return new Response(null, { status: 302, headers: h });
}

/* Jeton d'accès Google (1 h), renouvelé avec l'accès durable chiffré. */
async function accessToken(env, sub) {
  const box = await env.JV.get('t:' + sub);
  if (box) { try { const o = JSON.parse(await open(env, box)); if (o.exp > Date.now()) return o.at; } catch (e) {} }
  const u = await env.JV.get('u:' + sub, 'json');
  if (!u) throw new Err('bad_key', 'reconnecte-toi avec Google');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: await open(env, u.rt), grant_type: 'refresh_token' }) });
  const t = await r.json();
  if (!r.ok || !t.access_token) throw new Err('bad_key', 'Google a coupé l\'accès : reconnecte-toi avec Google');
  await env.JV.put('t:' + sub, await seal(env, JSON.stringify({ at: t.access_token, exp: Date.now() + (Number(t.expires_in) || 3000) * 1000 - 120000 })), { expirationTtl: 3600 });
  return t.access_token;
}

/* ---------- appels Google ---------- */
function api(at) {
  return async (url, opt) => {
    opt = opt || {};
    const r = await fetch(url, { method: opt.method || 'GET', headers: Object.assign({ Authorization: 'Bearer ' + at }, opt.body ? { 'Content-Type': 'application/json' } : {}), body: opt.body ? JSON.stringify(opt.body) : undefined });
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Err('upstream_error', (r.status === 404 ? 'introuvable' : 'Google a refusé') + ' (' + r.status + (j.error && j.error.message ? ' : ' + String(j.error.message).slice(0, 120) : '') + ')');
    return j;
  };
}
const hdr = (m, n) => { const h = ((m.payload || {}).headers || []).find(x => x.name.toLowerCase() === n.toLowerCase()); return h ? h.value : ''; };
const emails = s => String(s || '').match(/[^\s<>,;"']+@[^\s<>,;"']+/g) || [];
function names(s) {
  const out = [], parts = String(s || '').split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  for (const p of parts) { const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(p); if (m && m[1]) out.push({ emailAddress: m[2].trim(), displayName: m[1].trim() }); }
  return out;
}
function bodyText(part) {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body && part.body.data) return dec.decode(unb64url(part.body.data));
  for (const p of part.parts || []) { const t = bodyText(p); if (t) return t; }
  if (part.mimeType === 'text/html' && part.body && part.body.data) return dec.decode(unb64url(part.body.data)).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return '';
}
function files(part, out) { out = out || []; if (part) { if (part.filename) out.push({ filename: part.filename }); (part.parts || []).forEach(p => files(p, out)); } return out; }
function msg(m, full) {
  const from = hdr(m, 'From'), o = { id: m.id, sender: emails(from)[0] || '', addressDisplayNames: names(from).concat(names(hdr(m, 'To'))),
    date: new Date(Number(m.internalDate) || hdr(m, 'Date')).toISOString(), subject: hdr(m, 'Subject'), labelIds: (m.labelIds || []).indexOf('UNREAD') >= 0 ? ['UNREAD'] : [] };
  if (full) {
    o.plaintextBody = bodyText(m.payload);
    o.toRecipients = emails(hdr(m, 'To')); o.ccRecipients = emails(hdr(m, 'Cc')); o.bccRecipients = emails(hdr(m, 'Bcc'));
    o.attachments = files(m.payload);
  }
  return o;
}
const encHeader = s => /^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + utf8b64(s) + '?=';
function raw(h, body) {
  const lines = [];
  for (const k of ['To', 'Cc', 'Bcc', 'Subject', 'In-Reply-To', 'References']) if (h[k]) { const v = String(h[k]).replace(/[\r\n]+/g, ' '); lines.push(k + ': ' + (k === 'Subject' ? encHeader(v) : v)); }
  lines.push('MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', utf8b64(body || '').replace(/.{76}/g, '$&\r\n'));
  return b64url(enc.encode(lines.join('\r\n')));
}
const marks = async (env, sub) => (await env.JV.get('m:' + sub, 'json')) || [];
async function mark(env, sub, ids) { const l = await marks(env, sub); for (const i of ids) if (i && l.indexOf(i) < 0) l.push(i); await env.JV.put('m:' + sub, JSON.stringify(l.slice(-300))); }

/* ---------- actions (mêmes noms et mêmes réponses que le pont Google) ---------- */
async function slow(code, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100000 }, k, 256);
  return [...new Uint8Array(b)].map(v => v.toString(16).padStart(2, '0')).join('');
}
async function codeOk(x, code) {
  const k = 'e:' + x.sub, c = await x.env.JV.get(k, 'json');
  if (!c || !c.h) throw new Err('upstream_error', "aucun code d'envoi choisi");
  if (c.n >= 5) throw new Err('upstream_error', 'envoi bloqué après 5 codes faux : déconnecte-toi et reconnecte-toi avec Google');
  if (!/^\d{6}$/.test(String(code || '')) || await slow(String(code), c.salt) !== c.h) { c.n = (c.n || 0) + 1; await x.env.JV.put(k, JSON.stringify(c)); throw new Err('upstream_error', 'code faux, encore ' + Math.max(0, 5 - c.n) + ' essai(s)'); }
  if (c.n) { c.n = 0; await x.env.JV.put(k, JSON.stringify(c)); }
}
const routineOk = (e, u) => !!(e.CERVEAU_URL && e.CERVEAU_JETON && e.CERVEAU_POUR && u && u.email &&
  String(u.email).toLowerCase() === String(e.CERVEAU_POUR).toLowerCase() && /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[\w-]+\/fire$/.test(e.CERVEAU_URL));
const ACTIONS = {
  async hello(p, x) { const u = await x.env.JV.get('u:' + x.sub, 'json'), c = (await x.env.JV.get('c:' + x.sub, 'json')) || {}; return { cfg: Object.assign({}, c, { me: (u && u.email) || '', sendReply: true, server: true, brain: x.env.ANTHROPIC_API_KEY ? 'api' : routineOk(x.env, u) ? 'routine' : 'none' }) }; },
  /* Cerveau : Claude Haiku 5.5, sans outil, propose des actions que la personne valide (voir brain.js). */
  async think(p, x) { const cfg = (await x.env.JV.get('c:' + x.sub, 'json')) || {}; return brainThink(p.req || {}, x, ACTIONS, cfg); },
  /* Profil de la personne (prénom, modèle de mail avec signature, règles de tri, noms) : écrit par l'appli, relu par hello. */
  async cfg_set(p, x) {
    const c = p && typeof p.c === 'object' && p.c ? p.c : null; if (!c) throw new Err('upstream_error', 'profil vide');
    delete c.me; delete c.sendReply; delete c.server; delete c.brain;
    const s = JSON.stringify(c); if (s.length > 60000) throw new Err('upstream_error', 'profil trop gros');
    await x.env.JV.put('c:' + x.sub, s); return { ok: true };
  },

  async list_calendars(p, x) {
    const j = await x.g(C + 'users/me/calendarList?maxResults=50');
    return { calendars: (j.items || []).map(c => ({ id: c.id, summary: c.summaryOverride || c.summary, backgroundColor: c.backgroundColor, primary: !!c.primary })) };
  },
  async list_events(p, x) {
    if (p.calendarIds && p.calendarIds.length) {
      const by = [];
      await Promise.all(p.calendarIds.slice(0, 10).map(async id => { try { const r = await ACTIONS.list_events({ calendarId: id, startTime: p.startTime, endTime: p.endTime }, x); by.push({ id: String(id || ''), events: r.events, accessRole: r.accessRole }); } catch (e) {} }));
      if (!by.length) throw new Err('upstream_error', 'aucun agenda lisible');
      return { byCal: by };
    }
    const id = encodeURIComponent(p.calendarId || 'primary');
    const qs = new URLSearchParams({ timeMin: new Date(p.startTime).toISOString(), timeMax: new Date(p.endTime).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
    const [j, cal] = await Promise.all([x.g(C + 'calendars/' + id + '/events?' + qs), x.g(C + 'users/me/calendarList/' + id).catch(() => ({}))]);
    return { accessRole: j.accessRole || 'reader', events: (j.items || []).filter(e => e.status !== 'cancelled').map(e => {
      const o = { id: e.id, summary: e.summary || '', description: e.description || '', location: e.location || '', colorId: e.colorId || '', color: e.colorId ? '' : (cal.backgroundColor || ''),
        recurring: !!e.recurringEventId, start: e.start, end: e.end };
      const me = (e.attendees || []).find(a => a.self); if (me && me.responseStatus === 'declined') o.attendees = [{ self: true, responseStatus: 'declined' }];
      return o; }) };
  },
  async create_event(p, x) {
    const a = new Date(p.startTime), b = new Date(p.endTime);
    if (isNaN(a) || isNaN(b) || b <= a) throw new Err('upstream_error', 'horaire invalide');
    const body = { summary: String(p.summary || 'Sans titre'), start: { dateTime: a.toISOString() }, end: { dateTime: b.toISOString() } };
    if (p.location) body.location = String(p.location);
    if (/^(?:[1-9]|1[01])$/.test(String(p.colorId || ''))) body.colorId = String(p.colorId);
    const j = await x.g(C + 'calendars/' + encodeURIComponent(p.calendarId || 'primary') + '/events', { method: 'POST', body });
    return { id: j.id, colorId: j.colorId || '' };
  },
  async delete_event(p, x) {
    const u = C + 'calendars/' + encodeURIComponent(p.calendarId || 'primary') + '/events/' + encodeURIComponent(p.eventId);
    const e = await x.g(u); if (e.recurringEventId) throw new Err('upstream_error', 'créneau répété : il se supprime dans Google Agenda');
    await x.g(u, { method: 'DELETE' }); return { ok: true };
  },
  async update_event(p, x) {
    const u = C + 'calendars/' + encodeURIComponent(p.calendarId || 'primary') + '/events/' + encodeURIComponent(p.eventId);
    const e = await x.g(u); if (e.recurringEventId) throw new Err('upstream_error', 'créneau répété : il se modifie dans Google Agenda');
    const body = {};
    if (p.startTime || p.endTime) {
      if (e.start && e.start.date) throw new Err('upstream_error', 'journée entière : ses dates se modifient dans Google Agenda');
      const a = new Date(p.startTime || e.start.dateTime), b = new Date(p.endTime || e.end.dateTime);
      if (isNaN(a) || isNaN(b) || b <= a) throw new Err('upstream_error', 'horaire invalide');
      body.start = { dateTime: a.toISOString() }; body.end = { dateTime: b.toISOString() };
    }
    if (p.summary != null && String(p.summary).trim()) body.summary = String(p.summary).trim();
    if (p.location != null) body.location = String(p.location);
    if (p.colorId != null) { const c = String(p.colorId); if (c && !/^(?:[1-9]|1[01])$/.test(c)) throw new Err('upstream_error', 'couleur inconnue'); body.colorId = c || null; }
    const j = await x.g(u, { method: 'PATCH', body }); return { id: j.id, colorId: j.colorId || '' };
  },

  async search_threads(p, x) {
    const n = Math.min(25, Number(p.pageSize) || 25);
    const l = await x.g(G + 'threads?' + new URLSearchParams({ q: String(p.query || 'in:inbox'), maxResults: String(n) }));
    const ths = await Promise.all((l.threads || []).map(t => x.g(G + 'threads/' + t.id + '?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date')));
    return { threads: ths.map(th => {
      const ms = (th.messages || []).map(m => msg(m, false)), last = (th.messages || [])[(th.messages || []).length - 1];
      if (ms.length) ms[ms.length - 1].snippet = String((last && last.snippet) || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').slice(0, 180);
      return { id: th.id, messageCount: ms.length, viewUrl: 'https://mail.google.com/mail/#all/' + th.id, messages: ms }; }) };
  },
  async get_thread(p, x) {
    const th = await x.g(G + 'threads/' + encodeURIComponent(p.threadId) + '?format=full');
    return { id: th.id, messages: (th.messages || []).map(m => msg(m, true)) };
  },
  async list_drafts(p, x) {
    const l = await x.g(G + 'drafts?maxResults=20'), lim = Date.now() - 21 * 864e5;
    const ds = await Promise.all((l.drafts || []).map(d => x.g(G + 'drafts/' + d.id + '?format=metadata').catch(() => null)));
    return { drafts: ds.filter(d => d && Number(d.message.internalDate) >= lim).map(d => ({ id: d.id, subject: hdr(d.message, 'Subject'), date: new Date(Number(d.message.internalDate)).toISOString(),
      toRecipients: emails(hdr(d.message, 'To')), ccRecipients: emails(hdr(d.message, 'Cc')), bccRecipients: emails(hdr(d.message, 'Bcc')) })) };
  },
  async get_draft(p, x) {
    const d = await x.g(G + 'drafts/' + encodeURIComponent(p.draftId) + '?format=full'), m = d.message, l = await marks(x.env, x.sub);
    return { message: msg(m, true), threadId: hdr(m, 'In-Reply-To') ? m.threadId : '', nosend: l.indexOf(d.id) >= 0 || l.indexOf(m.id) >= 0 };
  },
  async unlabel_thread(p, x) {
    const rm = (p.labelIds || []).filter(l => l === 'UNREAD' || l === 'INBOX');
    if (rm.length) await x.g(G + 'threads/' + encodeURIComponent(p.threadId) + '/modify', { method: 'POST', body: { removeLabelIds: rm } });
    return { ok: true };
  },
  async trash_thread(p, x) { await x.g(G + 'threads/' + encodeURIComponent(p.threadId) + '/trash', { method: 'POST' }); return { ok: true }; },
  async create_draft(p, x) {
    let h = {}, threadId;
    if (p.replyToMessageId) {
      const m = await x.g(G + 'messages/' + encodeURIComponent(p.replyToMessageId) + '?format=metadata&metadataHeaders=From&metadataHeaders=Reply-To&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=References');
      const mid = hdr(m, 'Message-ID'), s = hdr(m, 'Subject');
      h = { To: hdr(m, 'Reply-To') || hdr(m, 'From'), Subject: /^re:/i.test(s) ? s : 'Re: ' + s, 'In-Reply-To': mid, References: (hdr(m, 'References') + ' ' + mid).trim() };
      threadId = m.threadId;
    } else h = { To: (p.to || []).join(', '), Subject: String(p.subject || '') };
    const d = await x.g(G + 'drafts', { method: 'POST', body: { message: Object.assign({ raw: raw(h, p.body) }, threadId ? { threadId } : {}) } });
    await mark(x.env, x.sub, [d.id, d.message && d.message.id]); return { id: d.id };
  },
  async update_draft(p, x) {
    const d = await x.g(G + 'drafts/' + encodeURIComponent(p.draftId) + '?format=full'), m = d.message;
    if (files(m.payload).length) throw new Err('upstream_error', 'brouillon avec pièce jointe : corrige-le dans Gmail');
    const h = {}; for (const k of ['To', 'Cc', 'Bcc', 'Subject', 'In-Reply-To', 'References']) h[k] = hdr(m, k);
    const n = await x.g(G + 'drafts/' + d.id, { method: 'PUT', body: { id: d.id, message: { raw: raw(h, p.body), threadId: m.threadId } } });
    await mark(x.env, x.sub, [d.id, m.id, n.message && n.message.id]); return { ok: true };
  },
  async delete_draft(p, x) { await x.g(G + 'drafts/' + encodeURIComponent(p.draftId), { method: 'DELETE' }); return { ok: true }; },

  /* Envoi : seulement une RÉPONSE à un message reçu, à son expéditeur, après le code d'envoi à 6 chiffres de la personne.
     Seule une empreinte lente du code est gardée (PBKDF2). 5 codes faux : envoi bloqué jusqu'à une nouvelle connexion Google. */
  async code_state(p, x) { const c = await x.env.JV.get('e:' + x.sub, 'json'); return { on: true, set: !!(c && c.h), blocked: !!(c && c.n >= 5) }; },
  async set_code(p, x) {
    const k = 'e:' + x.sub, c = await x.env.JV.get(k, 'json');
    if (c && c.h) throw new Err('upstream_error', "un code d'envoi existe déjà");
    if (!/^\d{6}$/.test(String(p.code || ''))) throw new Err('upstream_error', 'il faut 6 chiffres');
    const salt = rand(16); await x.env.JV.put(k, JSON.stringify({ salt, h: await slow(String(p.code), salt), n: 0 })); return { ok: true };
  },
  async check_code(p, x) { await codeOk(x, p.code); return { ok: true }; },
  async send_reply(p, x) {
    await codeOk(x, p.code);
    const body = String(p.body || '').trim(); if (!body) throw new Err('upstream_error', 'texte vide');
    const m = await x.g(G + 'messages/' + encodeURIComponent(String(p.messageId || '')) + '?format=metadata&metadataHeaders=From&metadataHeaders=Reply-To&metadataHeaders=Subject&metadataHeaders=Message-ID&metadataHeaders=References');
    const u = await x.env.JV.get('u:' + x.sub, 'json'), me = String(u && u.email || '').toLowerCase();
    const to = hdr(m, 'Reply-To') || hdr(m, 'From'), de = (emails(to)[0] || '').toLowerCase();
    if (!de || de === me) throw new Err('upstream_error', "je ne réponds qu'à un message que tu as reçu");
    const mid = hdr(m, 'Message-ID'), sj = hdr(m, 'Subject');
    await x.g(G + 'messages/send', { method: 'POST', body: { threadId: m.threadId, raw: raw({ To: to, Subject: /^re:/i.test(sj) ? sj : 'Re: ' + sj, 'In-Reply-To': mid, References: (hdr(m, 'References') + ' ' + mid).trim() }, body) } });
    if (p.draftId) { try { await x.g(G + 'drafts/' + encodeURIComponent(String(p.draftId)), { method: 'DELETE' }); } catch (e) {} }
    return { ok: true, to: de };
  },
  async send_message() { throw new Err('upstream_error', "l'envoi depuis Jarvis n'est pas encore ouvert : envoie depuis Gmail"); },
  /* Cerveau sans clé API, pour le propriétaire seul : lance sa tâche Claude dans le cloud (abonnement Claude), qui lit la demande
     dans le brouillon « [Jarvis] demande <id> » et répond par un brouillon. Réservé au compte CERVEAU_POUR : servir d'autres
     personnes avec un abonnement Claude est interdit, eux passent par think (clé API). */
  async brain(p, x) {
    const e = x.env, u = await e.JV.get('u:' + x.sub, 'json');
    if (!routineOk(e, u)) return { on: false };
    const id = /^[a-z0-9]{6,24}$/.test(String(p && p.id || '')) ? String(p.id) : '';
    const r = await fetch(e.CERVEAU_URL, { method: 'POST', headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + e.CERVEAU_JETON, 'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ text: id ? 'DEMANDE ' + id : 'Une demande attend dans les brouillons Gmail.' }) });
    return { on: true, code: r.status };
  },

  async state_get(p, x) { return { s: await x.env.JV.get('g:' + x.sub, 'json') }; },
  async state_set(q, x) {
    const s = JSON.stringify(q.s || {}); if (s.length > 300000) throw new Err('upstream_error', 'sauvegarde trop grosse');
    await x.env.JV.put('g:' + x.sub, s); return { ok: true };
  },
  /* Déconnecter cet appareil. */
  async logout(p, x) { await x.env.JV.delete('s:' + x.sh); return { ok: true }; },
  /* Tout effacer : sessions de cet appareil, accès Google (révoqué chez Google), sauvegarde. */
  async forget(p, x) {
    const u = await x.env.JV.get('u:' + x.sub, 'json');
    if (u) { try { await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: await open(x.env, u.rt) }) }); } catch (e) {} }
    await Promise.all(['u:', 't:', 'g:', 'm:', 'c:', 'e:'].map(k => x.env.JV.delete(k + x.sub)).concat([x.env.JV.delete('s:' + x.sh)]));
    return { ok: true };
  }
};

/* ---------- point d'entrée ---------- */
const cors = { 'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
const json = o => new Response(JSON.stringify(o), { headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, cors) });

async function apiCall(req, env) {
  let q; try { q = JSON.parse(await req.text() || '{}'); } catch (e) { return json({ ok: false, code: 'unknown', error: 'requête illisible' }); }
  const k = String(q.k || '');
  if (!/^[0-9a-f]{64}$/.test(k)) return json({ ok: false, code: 'bad_key', error: 'clé refusée' });
  const sh = await sha(k), sub = await env.JV.get('s:' + sh);
  if (!sub) { await new Promise(r => setTimeout(r, 800)); return json({ ok: false, code: 'bad_key', error: 'session expirée : reconnecte-toi avec Google' }); }
  const f = ACTIONS[q.a]; if (!f || typeof f !== 'function') return json({ ok: false, code: 'unknown', error: 'action inconnue' });
  try {
    const x = { env, sub, sh };
    if (['hello', 'cfg_set', 'state_get', 'state_set', 'logout', 'forget', 'code_state', 'set_code', 'check_code', 'send_message', 'brain'].indexOf(q.a) < 0) x.g = api(await accessToken(env, sub));
    return json({ ok: true, d: await f(q.p || {}, x) });
  } catch (e) { return json({ ok: false, code: e.code || 'upstream_error', error: String(e && e.message || e).slice(0, 300) }); }
}

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname;
    if (req.method === 'OPTIONS' && !/^\/(mcp|register|token)$/.test(path)) return new Response(null, { status: 204, headers: cors });
    if (path === '/api' && req.method === 'POST') return apiCall(req, env);
    if (path.startsWith('/.well-known/')) { const r = wellKnown(path, new URL(req.url).origin); if (r) return r; }
    if (path === '/mcp') return req.method === 'OPTIONS' ? corsMcp() : mcp(req, env, { ACTIONS, api, accessToken });
    if (path === '/register' && req.method === 'POST') return register(req, env);
    if (path === '/register' && req.method === 'OPTIONS') return corsMcp();
    if (path === '/authorize') return authorize(req, env, login);
    if (path === '/token' && req.method === 'POST') return oauthToken(req, env);
    if (path === '/token' && req.method === 'OPTIONS') return corsMcp();
    if (path === '/login') return login(req, env);
    if (path === '/callback') return callback(req, env);
    if (path === '/') return html('Serveur Jarvis', '<p>Rien à voir ici : ouvre Jarvis.</p>');
    return new Response('Introuvable', { status: 404 });
  }
};
