/* Le coffre du téléphone. Une seule clé, tirée sur le PC, lue par le téléphone dans le code affiché à l'écran, et connue de personne d'autre.
   Tout ce qui passe en ligne est fermé avec elle, et ne s'ouvre qu'à la place prévue. Le même fichier sert des deux côtés : Node.js et Safari. */
const enc = new TextEncoder(), dec = new TextDecoder(), DE = 32768;
const enTexte = (u) => { let s = ""; for (let i = 0; i < u.length; i += DE) s += String.fromCharCode.apply(null, u.subarray(i, i + DE)); return btoa(s); };
const enOctets = (t) => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
const adresse = (t) => t.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); // des lettres qui passent dans une adresse
const passer = async (u, flux) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(flux)).arrayBuffer());

export const serrer = (u) => passer(typeof u === "string" ? enc.encode(u) : u, new CompressionStream("gzip"));
export const cleNeuve = () => adresse(enTexte(crypto.getRandomValues(new Uint8Array(32))));
export const cleBonne = (t) => /^[\w-]{43}$/.test(t || "");
export { enTexte };

/** cle -> { jeton, acces, nom, empreinte, fermer, ouvrir }. Le jeton ouvre la porte du serveur, jamais les cases. */
export async function coffre(cle) {
  if (!cleBonne(cle)) throw Object.assign(new Error("ce code n'est pas complet"), { code: "cle" });
  const racine = await crypto.subtle.importKey("raw", enOctets(cle.replace(/-/g, "+").replace(/_/g, "/")), "HKDF", false, ["deriveKey", "deriveBits"]);
  const pour = (quoi) => ({ name: "HKDF", hash: "SHA-256", salt: enc.encode("regie-telephone-1"), info: enc.encode(quoi) });
  const K = await crypto.subtle.deriveKey(pour("contenu"), racine, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  const H = await crypto.subtle.deriveKey(pour("noms"), racine, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);
  const signer = async (t, n) => adresse(enTexte(new Uint8Array(await crypto.subtle.sign("HMAC", H, enc.encode(t))).subarray(0, n)));
  return {
    jeton: adresse(enTexte(new Uint8Array(await crypto.subtle.deriveBits(pour("jeton"), racine, 256)))),
    /** La clé d'un second coffre, pour les seuls accès aux chiffres (enligne/acces.js). Montrée le temps d'une question, elle n'ouvre aucune case. */
    acces: adresse(enTexte(new Uint8Array(await crypto.subtle.deriveBits(pour("acces"), racine, 256)))),
    /** Le nom d'une case, sans rien dire de ce qu'elle contient. */
    nom: async (genre, quoi) => genre + (await signer("nom " + genre + " " + quoi, 15)),
    /** De quoi voir, sans l'ouvrir, qu'une case a changé. */
    empreinte: (lieu, t) => signer("vu " + lieu + " " + t, 12),
    async fermer(o, lieu) {
      const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(lieu) }, K, await serrer(typeof o === "string" ? o : JSON.stringify(o)))), u = new Uint8Array(12 + c.length);
      u.set(iv); u.set(c, 12); return enTexte(u);
    },
    async ouvrir(t, lieu) {
      const u = enOctets(t);
      return JSON.parse(dec.decode(await passer(new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: u.subarray(0, 12), additionalData: enc.encode(lieu) }, K, u.subarray(12))), new DecompressionStream("gzip"))));
    },
  };
}
