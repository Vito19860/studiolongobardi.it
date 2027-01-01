// POST /api/relazione { ordine } — manda al cliente il link della relazione fiscale già pagata.
// La chiama la funzione Supabase "checkup" dopo il pagamento. L'indirizzo è solo quello salvato nell'ordine
// e l'invio avviene una volta sola (colonna email_il), quindi non serve una chiave.

import { body, config, headers, soloPost } from "./_lib.js";
import { casellaStudio, corpoEmail, escHtml, inviaEmail, ultimoErrore } from "./_email.js";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export default async function handler(req, res) {
  if (soloPost(req, res)) return;
  const id = String(body(req)?.ordine || "");
  const { url, key } = config();
  if (!UUID.test(id)) return res.status(400).json({ error: "ordine" });
  if (!url || !key) return res.status(500).json({ error: "configurazione" });
  const aggiorna = (filtro, dati) => fetch(`${url}/rest/v1/checkup_ordini?id=eq.${id}${filtro}`, {
    method: "PATCH", headers: { ...headers(key), "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(dati),
  });
  try {
    // prenota l'invio: se due chiamate arrivano insieme, solo una trova email_il vuoto
    const r = await aggiorna("&stato=eq.pagato&email_il=is.null&report=not.is.null", { email_il: new Date().toISOString() });
    if (!r.ok) throw new Error("db " + r.status);
    const [o] = await r.json();
    if (!o) return res.status(200).json({ inviata: false });
    const link = `https://www.studiolongobardi.it/check-up-fiscale?ordine=${id}`;
    const ok = await inviaEmail({
      to: o.email, replyTo: casellaStudio(), subject: "La tua relazione fiscale 2027 è pronta",
      text: `Buongiorno,\n\nla relazione fiscale 2027 di ${o.azienda} è pronta. Puoi leggerla e scaricarla in PDF da qui:\n${link}\n\nIl link è personale: non condividerlo.\n\nRelazione venduta da Renovatio S.r.l. · P.IVA 10834871211`,
      html: corpoEmail("La tua relazione fiscale 2027 è pronta", [
        `Buongiorno,<br>la relazione fiscale 2027 di <strong>${escHtml(o.azienda)}</strong> è pronta. Puoi leggerla online e scaricarla in PDF.`,
        "Il link è personale: conserva questa email e non condividerlo.",
        "Relazione venduta da Renovatio S.r.l. · P.IVA 10834871211",
      ], { url: link, testo: "Apri la tua relazione" }),
    });
    if (!ok) { await aggiorna("", { email_il: null }); return res.status(502).json({ error: "invio", motivo: ultimoErrore }); }
    return res.status(200).json({ inviata: true });
  } catch (e) {
    console.error("relazione", e.message || e);
    return res.status(500).json({ error: "server" });
  }
}
