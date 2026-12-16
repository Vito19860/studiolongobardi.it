// POST /api/preventivo-invia { id } — chiamata dall'area staff (/preventivi).
// Crea il link personale di firma, segna il preventivo come "inviato" e manda l'email al cliente
// (copia nascosta alla casella dello studio). Richiede l'accesso di un membro dello staff.

import { randomBytes } from "node:crypto";
import { body, config, db, emailOk, soloPost } from "./_lib.js";
import { casellaStudio, copieStudio, corpoEmail, escHtml, inviaEmail } from "./_email.js";

const SITO = "https://www.studiolongobardi.it";
const GIORNI_VALIDITA = 15; // l'offerta vale 15 giorni da ogni invio

export default async function handler(req, res) {
  if (soloPost(req, res)) return;
  const { url, ok } = config();
  if (!ok) return res.status(500).json({ error: "Configurazione mancante" });
  const tk = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const anon = (process.env.SUPABASE_ANON_KEY || "").trim();
  if (!tk || !anon) return res.status(401).json({ error: "Accesso richiesto" });
  const u = await fetch(`${url}/auth/v1/user`, { headers: { apikey: anon, Authorization: `Bearer ${tk}` } });
  if (!u.ok) return res.status(401).json({ error: "Accesso scaduto: rientra nell'area staff" });
  const utente = await u.json();
  const st = await db(`staff?user_id=eq.${utente.id}&attivo=is.true&select=nome`);
  if (!st.ok || !st.data || !st.data.length) return res.status(403).json({ error: "Non abilitato" });

  const id = String(body(req).id || "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return res.status(400).json({ error: "Preventivo non valido" });
  const r = await db(`preventivi?id=eq.${id}&select=id,numero,cliente,token,firma,totali`);
  if (!r.ok) return res.status(500).json({ error: /token|firma/.test(r.text || "") ? "Manca l'aggiornamento del database: esegui supabase/preventivi-firma.sql in Supabase." : "Errore del database" });
  const p = r.data && r.data[0];
  if (!p) return res.status(404).json({ error: "Preventivo non trovato" });
  if (p.firma) return res.status(409).json({ error: "Il preventivo è già stato firmato." });
  const email = String((p.cliente || {}).email || "").trim().toLowerCase();
  if (!emailOk(email)) return res.status(400).json({ error: "Manca l'email del cliente." });

  const token = p.token || randomBytes(24).toString("base64url");
  const ora = new Date();
  const scade_il = new Date(ora.getTime() + GIORNI_VALIDITA * 86400000).toISOString();
  let up = await db(`preventivi?id=eq.${id}`, { method: "PATCH", body: { token, stato: "inviato", inviato_il: ora.toISOString(), scade_il }, prefer: "return=minimal" });
  // database non ancora aggiornato (manca la colonna scade_il): invia lo stesso, senza scadenza
  if (!up.ok && /scade_il/.test(up.text || "")) up = await db(`preventivi?id=eq.${id}`, { method: "PATCH", body: { token, stato: "inviato", inviato_il: ora.toISOString() }, prefer: "return=minimal" });
  if (!up.ok) return res.status(500).json({ error: "Salvataggio non riuscito" });
  const fino = new Date(scade_il).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" });

  const link = `${SITO}/firma?t=${token}`;
  const c = p.cliente || {};
  const saluto = c.referente ? `Gentile ${escHtml(c.referente)},` : "Gentile Cliente,";
  const inviata = await inviaEmail({
    to: email,
    bcc: copieStudio(),
    replyTo: casellaStudio(),
    subject: `Preventivo n. ${p.numero} · Studio Longobardi`,
    html: corpoEmail(`Preventivo n. ${p.numero}`, [
      saluto,
      `le inviamo il preventivo dello Studio Longobardi${c.ragione ? ` per <b>${escHtml(c.ragione)}</b>` : ""}.`,
      "Dal link qui sotto può leggerlo e, se è d'accordo, firmarlo online con un codice di conferma che riceverà su questa email.",
      `L'offerta è valida fino al <b>${fino}</b>.`,
      "Per qualsiasi domanda può rispondere a questa email o chiamarci allo 081 801 1388.",
    ], { url: link, testo: "Leggi e firma il preventivo" }),
    text: `${c.referente ? `Gentile ${c.referente},` : "Gentile Cliente,"}\nle inviamo il preventivo n. ${p.numero} dello Studio Longobardi.\nPuò leggerlo e firmarlo qui: ${link}\nL'offerta è valida fino al ${fino}.\n\nStudio Longobardi · 081 801 1388`,
  });
  return res.status(200).json({ ok: true, token, link, email: inviata, scade_il });
}
