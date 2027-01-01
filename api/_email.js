// Invio di email "vere" ai clienti (preventivi, codice OTP, conferma di firma).
// Usa la casella dello studio impostata su Vercel: SMTP_USER (commerciale@studiolongobardi.it) e SMTP_PASS.

export const casellaStudio = () => (process.env.SMTP_USER || "").trim();

// copie nascoste di preventivi inviati e firmati: casella dello studio + amministrazione (archivio, stampa, numerazione)
export const AMMINISTRAZIONE = ["valeria@studiolongobardi.it", "maria@studiolongobardi.it"];
export const copieStudio = () => [casellaStudio(), ...AMMINISTRAZIONE].filter(Boolean);

// motivo dell'ultimo rifiuto, senza indirizzi: serve solo alla diagnostica
export let ultimoErrore = "";

export async function inviaEmail({ to, bcc, subject, html, text, replyTo, attachments }) {
  const user = casellaStudio();
  const pass = process.env.SMTP_PASS || "";
  if (!user || !pass || !to) return false;
  const port = Number(process.env.SMTP_PORT || 465);
  try {
    const { default: nodemailer } = await import("nodemailer");
    const t = nodemailer.createTransport({
      host: (process.env.SMTP_HOST || "smtps.aruba.it").trim(), port, secure: port === 465,
      auth: { user, pass }, connectionTimeout: 7000, greetingTimeout: 7000, socketTimeout: 9000,
    });
    await t.sendMail({
      from: `"Studio Longobardi" <${user}>`, to, ...(bcc ? { bcc } : {}), ...(replyTo ? { replyTo } : {}),
      subject: String(subject).replace(/[\r\n]+/g, " ").slice(0, 160), text, html, ...(attachments ? { attachments } : {}),
    });
    return true;
  } catch (e) {
    ultimoErrore = `${e.code || ""} ${e.responseCode || ""} ${e.response || e.message || ""}`.replace(/\S+@\S+/g, "[email]").slice(0, 200);
    console.error("SMTP", e.code || "", (e.message || String(e)).slice(0, 300));
    return false;
  }
}

export const escHtml = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

// impaginazione semplice e sobria, leggibile in tutti i programmi di posta
export function corpoEmail(titolo, paragrafi, bottone) {
  const p = paragrafi.map((x) => `<p style="margin:0 0 14px">${x}</p>`).join("");
  const b = bottone ? `<p style="margin:22px 0"><a href="${escHtml(bottone.url)}" style="background:#D4A24C;color:#0A1F44;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:2px;display:inline-block">${escHtml(bottone.testo)}</a></p><p style="margin:0 0 14px;font-size:13px;color:#5E6B85">Se il pulsante non funziona, copia questo indirizzo nel browser:<br>${escHtml(bottone.url)}</p>` : "";
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#1d2433;max-width:600px">
<div style="background:#0F2C5C;color:#fff;padding:16px 20px;font-weight:bold;letter-spacing:.06em">STUDIO LONGOBARDI</div>
<div style="padding:22px 20px;border:1px solid #E2E8F1;border-top:0">
<h2 style="margin:0 0 16px;font-size:19px;color:#0F2C5C">${escHtml(titolo)}</h2>${p}${b}
<p style="margin:22px 0 0;font-size:12px;color:#5E6B85">Studio Longobardi · ADVANCE STP S.r.l. · Via Castellammare 71, 80054 Gragnano (NA) · Tel. 081 801 1388 · www.studiolongobardi.it</p>
</div></div>`;
}
