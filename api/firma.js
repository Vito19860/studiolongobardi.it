// /api/firma — firma del preventivo da parte del cliente, con codice OTP via email.
//  GET  ?t=<token>                                → il preventivo da leggere (o già firmato)
//  POST { t, azione:"otp" }                       → manda il codice all'email del cliente scritta nel preventivo
//  POST { t, azione:"firma", otp, nome, accetto } → verifica il codice e registra la firma
// La firma registra nome, email, data e ora, IP, browser e l'impronta SHA-256 del documento firmato,
// e conserva una copia del documento così com'era al momento della firma.

import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { body, clip, config, db } from "./_lib.js";
import { casellaStudio, copieStudio, corpoEmail, escHtml, inviaEmail } from "./_email.js";
import { pdfInformativa } from "./_informativa.js";

const SITO = "https://www.studiolongobardi.it";
const MINUTI = 10, TENTATIVI = 5, INVII_MAX = 8;

const tokenOk = (t) => typeof t === "string" && /^[A-Za-z0-9_-]{20,64}$/.test(t);
const hmac = (t, c) => createHmac("sha256", "otp:" + (process.env.SUPABASE_SERVICE_ROLE_KEY || "")).update(`${t}:${c}`).digest("hex");
const stabile = (v) => Array.isArray(v) ? "[" + v.map(stabile).join(",") + "]"
  : v && typeof v === "object" ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stabile(v[k])).join(",") + "}"
  : JSON.stringify(v ?? null);
const mascheraEmail = (e) => String(e || "").replace(/^(.)(.*)(.@.*)$/, (_, a, b, c) => a + "*".repeat(Math.min(b.length, 6)) + c);
const ip = (req) => String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "").split(",")[0].trim();

const CAMPI = "id,numero,stato,cliente,voci,condizioni,relazione,totali,firma,otp_hash,otp_scade,otp_tentativi,otp_inviati,otp_ultimo";
async function trova(t) {
  let r = await db(`preventivi?token=eq.${encodeURIComponent(t)}&select=${CAMPI},scade_il`);
  // database non ancora aggiornato (manca la colonna scade_il): funziona senza scadenza
  if (!r.ok && /scade_il/.test(r.text || "")) r = await db(`preventivi?token=eq.${encodeURIComponent(t)}&select=${CAMPI}`);
  return r.ok && r.data && r.data[0];
}
const documento = (p) => ({ numero: p.numero, cliente: p.cliente, voci: p.voci, condizioni: p.condizioni, relazione: p.relazione, totali: p.totali, ...(p.scade_il ? { scadenza: p.scade_il } : {}) });
// condizioni del contratto e versione dell'informativa privacy in vigore (testi-contratto.json)
let TESTI;
const testi = async () => (TESTI ??= JSON.parse(await readFile(path.join(process.cwd(), "testi-contratto.json"), "utf8")));
const scaduto = (p) => !p.firma && p.scade_il && new Date(p.scade_il).getTime() < Date.now();
const msgScaduto = (p) => `Questa offerta è scaduta il ${new Date(p.scade_il).toLocaleDateString("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric" })}. Contatta lo studio allo 081 801 1388 per riceverne una aggiornata.`;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (!config().ok) return res.status(500).json({ error: "Configurazione mancante" });

  if (req.method === "GET") {
    const t = String(req.query?.t || "");
    const p = tokenOk(t) && await trova(t);
    if (!p) return res.status(404).json({ error: "Link non valido o scaduto. Contatta lo studio allo 081 801 1388." });
    if (p.firma) return res.status(200).json({ firmato: true, documento: p.firma.documento, firma: { ...p.firma, documento: undefined } });
    if (p.stato === "rifiutato") return res.status(410).json({ error: "Questo preventivo non è più valido. Contatta lo studio allo 081 801 1388." });
    if (scaduto(p)) return res.status(410).json({ error: msgScaduto(p) });
    const c = p.cliente || {};
    return res.status(200).json({ firmato: false, documento: documento(p), referente: c.referente || "", email: mascheraEmail(c.email) });
  }
  if (req.method !== "POST") { res.setHeader("Allow", "GET, POST"); return res.status(405).json({ error: "Metodo non consentito" }); }

  const b = body(req);
  const t = String(b.t || "");
  const p = tokenOk(t) && await trova(t);
  if (!p) return res.status(404).json({ error: "Link non valido o scaduto." });
  if (p.firma) return res.status(409).json({ error: "Il preventivo è già stato firmato." });
  if (scaduto(p)) return res.status(410).json({ error: msgScaduto(p) });
  const email = String((p.cliente || {}).email || "").trim().toLowerCase();
  if (!email) return res.status(400).json({ error: "Nel preventivo manca la tua email: contatta lo studio." });

  if (b.azione === "otp") {
    const ora = Date.now();
    if (p.otp_ultimo && ora - new Date(p.otp_ultimo).getTime() < 60000) return res.status(429).json({ error: "Ti abbiamo appena inviato un codice: attendi un minuto prima di chiederne un altro." });
    if ((p.otp_inviati || 0) >= INVII_MAX) return res.status(429).json({ error: "Troppi codici richiesti. Contatta lo studio allo 081 801 1388." });
    const codice = String(randomInt(100000, 1000000));
    const up = await db(`preventivi?id=eq.${p.id}&firma=is.null`, { method: "PATCH", prefer: "return=minimal", body: {
      otp_hash: hmac(t, codice), otp_scade: new Date(ora + MINUTI * 60000).toISOString(), otp_tentativi: 0,
      otp_inviati: (p.otp_inviati || 0) + 1, otp_ultimo: new Date(ora).toISOString(),
    } });
    if (!up.ok) return res.status(500).json({ error: "Errore temporaneo, riprova." });
    const ok = await inviaEmail({
      to: email,
      subject: `Codice di firma ${codice} · Preventivo n. ${p.numero}`,
      html: corpoEmail("Il tuo codice per firmare", [
        `Per firmare il preventivo n. ${escHtml(p.numero)} dello Studio Longobardi inserisci questo codice:`,
        `<span style="display:inline-block;font-size:30px;font-weight:bold;letter-spacing:.25em;color:#0F2C5C;background:#F3F6FB;padding:10px 18px;border:1px solid #E2E8F1">${codice}</span>`,
        `Il codice vale ${MINUTI} minuti. Se non hai chiesto tu di firmare, ignora questa email.`,
      ]),
      text: `Codice per firmare il preventivo n. ${p.numero}: ${codice}\nVale ${MINUTI} minuti. Se non hai chiesto tu di firmare, ignora questa email.`,
    });
    if (!ok) return res.status(502).json({ error: "Non siamo riusciti a inviare il codice. Riprova tra poco o contatta lo studio allo 081 801 1388." });
    return res.status(200).json({ ok: true, email: mascheraEmail(email), minuti: MINUTI });
  }

  if (b.azione === "firma") {
    const nome = clip(b.nome, 120);
    const codice = String(b.otp || "").replace(/\D/g, "");
    if (!nome) return res.status(400).json({ error: "Scrivi nome e cognome di chi firma." });
    if (b.accetto !== true) return res.status(400).json({ error: "Spunta la casella di accettazione." });
    const T = await testi();
    if (b.privacy !== true) return res.status(400).json({ error: "Spunta la casella dell'informativa privacy." });
    if (b.clausole !== true) return res.status(400).json({ error: "Spunta la casella di approvazione specifica delle clausole." });
    if (b.versione !== T.versione) return res.status(409).json({ error: "Le condizioni del contratto sono state aggiornate: ricarica la pagina e rileggile prima di firmare." });
    if (!p.otp_hash || !p.otp_scade) return res.status(400).json({ error: "Chiedi prima il codice." });
    if (new Date(p.otp_scade).getTime() < Date.now()) return res.status(400).json({ error: "Il codice è scaduto: chiedine uno nuovo." });
    if ((p.otp_tentativi || 0) >= TENTATIVI) return res.status(429).json({ error: "Troppi tentativi: chiedi un nuovo codice." });
    const atteso = Buffer.from(p.otp_hash, "hex"), dato = Buffer.from(hmac(t, codice), "hex");
    if (codice.length !== 6 || atteso.length !== dato.length || !timingSafeEqual(atteso, dato)) {
      await db(`preventivi?id=eq.${p.id}`, { method: "PATCH", prefer: "return=minimal", body: { otp_tentativi: (p.otp_tentativi || 0) + 1 } });
      return res.status(400).json({ error: `Codice non corretto. Tentativi rimasti: ${Math.max(0, TENTATIVI - (p.otp_tentativi || 0) - 1)}.` });
    }
    const doc = { ...documento(p), testi: T }; // il testo delle condizioni accettato resta legato alla firma
    const adesso = new Date().toISOString();
    const firma = {
      nome, email, metodo: "Codice OTP inviato via email", data: adesso,
      ip: ip(req), browser: clip(String(req.headers["user-agent"] || ""), 300),
      privacy_letta: { versione: T.privacy.versione, data: adesso },
      clausole_approvate: T.clausole.map((x) => `art. ${x.art} – ${x.t}`),
      hash: createHash("sha256").update(stabile(doc)).digest("hex"), documento: doc,
    };
    const up = await db(`preventivi?id=eq.${p.id}&firma=is.null`, { method: "PATCH", prefer: "return=representation", body: {
      firma, stato: "accettato", accettato_il: firma.data, otp_hash: null, otp_scade: null,
    } });
    if (!up.ok || !up.data || !up.data.length) return res.status(409).json({ error: "Il preventivo è già stato firmato." });

    const link = `${SITO}/firma?t=${t}`;
    const quando = new Date(firma.data).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "long", timeStyle: "short" });
    // informativa privacy con la presa visione del cliente, allegata in PDF (se non riesce, l'email parte lo stesso)
    let allegati;
    try {
      const pdf = await pdfInformativa({ nome, email, cliente: p.cliente?.ragione || "", numero: p.numero, data: firma.data, versione: T.privacy.versione, ip: firma.ip });
      allegati = [{ filename: `Informativa privacy - preventivo ${String(p.numero).replace(/[\/\\]/g, "-")}.pdf`, content: pdf, contentType: "application/pdf" }];
    } catch (e) { console.error("PDF informativa", (e.message || String(e)).slice(0, 300)); }
    await inviaEmail({
      to: email, bcc: copieStudio(), replyTo: casellaStudio(), attachments: allegati,
      subject: `Preventivo n. ${p.numero} firmato · Studio Longobardi`,
      html: corpoEmail("Grazie, il preventivo è firmato", [
        `Il preventivo n. ${escHtml(p.numero)}${p.cliente?.ragione ? ` per <b>${escHtml(p.cliente.ragione)}</b>` : ""} è stato firmato da <b>${escHtml(nome)}</b> il ${escHtml(quando)}.`,
        "Dal link qui sotto puoi rivedere e scaricare in PDF il documento firmato, in qualsiasi momento.",
        ...(allegati ? ["In allegato trovi l'informativa privacy dello Studio, con la tua dichiarazione di presa visione."] : []),
        "Lo studio ti contatterà a breve per i prossimi passi.",
      ], { url: link, testo: "Apri il documento firmato" }),
      text: `Il preventivo n. ${p.numero} è stato firmato da ${nome} il ${quando}.\nDocumento firmato: ${link}\n\nStudio Longobardi · 081 801 1388`,
    });
    return res.status(200).json({ ok: true, firma: { ...firma, documento: undefined }, documento: doc });
  }
  return res.status(400).json({ error: "Richiesta non valida" });
}
