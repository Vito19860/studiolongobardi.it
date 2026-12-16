// PDF dell'informativa privacy clienti con la dichiarazione di presa visione del cliente
// (firma online del preventivo). Il testo è letto da informativa-clienti.html, così resta uno solo.

import { readFile } from "node:fs/promises";
import path from "node:path";

const RADICE = process.cwd();
const BLU = [15 / 255, 44 / 255, 92 / 255], ORO = [201 / 255, 163 / 255, 91 / 255], GRIGIO = [94 / 255, 107 / 255, 133 / 255];

const entita = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&ndash;/g, "–").replace(/&rsquo;/g, "’");
const pulito = (s) => entita(String(s).replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

// blocchi in ordine: h1, sottotitolo, h2 e paragrafi del <main>
async function blocchi() {
  const html = await readFile(path.join(RADICE, "informativa-clienti.html"), "utf8");
  const main = (html.match(/<main>([\s\S]*?)<\/main>/) || [, ""])[1];
  const out = [];
  for (const m of main.matchAll(/<(h1|h2|p)([^>]*)>([\s\S]*?)<\/\1>/g)) {
    const t = pulito(m[3]);
    if (t) out.push({ tipo: /class="ver"/.test(m[2]) ? "ver" : m[1], testo: t });
  }
  return out;
}

export async function pdfInformativa({ nome, email, cliente, numero, data, versione, ip }) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  doc.setTitle("Informativa privacy per i clienti · Studio Longobardi");
  doc.setAuthor("ADVANCE STP S.r.l. · Studio Longobardi");
  const F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
  // i caratteri che i font standard non hanno diventano equivalenti semplici
  const ok = (s) => String(s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\x20-\x7E\xA0-\xFF–—•…€·]/g, "");

  const W = 595.28, H = 841.89, M = 48, LARG = W - 2 * M;
  let pag = doc.addPage([W, H]), y = H - M;
  const nuova = () => { pag = doc.addPage([W, H]); y = H - M; };
  const righe = (testo, font, size, larg) => {
    const out = []; let r = "";
    for (const p of ok(testo).split(" ")) {
      const prova = r ? r + " " + p : p;
      if (font.widthOfTextAtSize(prova, size) > larg && r) { out.push(r); r = p; } else r = prova;
    }
    if (r) out.push(r);
    return out;
  };
  const scrivi = (testo, { font = F, size = 9.5, colore = [0.11, 0.14, 0.2], dopo = 6, rientro = 0, larg = LARG } = {}) => {
    const lh = size * 1.38;
    for (const r of righe(testo, font, size, larg)) {
      if (y - lh < M) nuova();
      y -= lh;
      pag.drawText(r, { x: M + rientro, y, size, font, color: rgb(...colore) });
    }
    y -= dopo;
  };

  try {
    const png = await doc.embedPng(await readFile(path.join(RADICE, "img", "logo-documento.png")));
    const w = 190, h = (png.height / png.width) * w;
    pag.drawImage(png, { x: M, y: y - h, width: w, height: h });
    y -= h + 10;
  } catch { /* senza logo va bene lo stesso */ }
  pag.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5, color: rgb(...ORO) });
  y -= 14;

  for (const b of await blocchi()) {
    if (b.tipo === "h1") scrivi(b.testo, { font: B, size: 16, colore: BLU, dopo: 2 });
    else if (b.tipo === "ver") scrivi(b.testo, { size: 8.5, colore: GRIGIO, dopo: 8 });
    else if (b.tipo === "h2") { y -= 4; scrivi(b.testo, { font: B, size: 11, colore: BLU, dopo: 2 }); }
    else scrivi(b.testo);
  }

  // dichiarazione di presa visione
  const quando = new Date(data).toLocaleString("it-IT", { timeZone: "Europe/Rome", dateStyle: "long", timeStyle: "short" });
  const testo = `${nome}${cliente ? `, per ${cliente},` : ""} ha dichiarato di aver letto la presente informativa (versione ${versione}) spuntando l'apposita casella nella firma online del preventivo n. ${numero}, il ${quando}, con conferma tramite codice OTP inviato a ${email}${ip ? ` (indirizzo IP ${ip})` : ""}.`;
  const dim = 9.5, linee = righe(testo, F, dim, LARG - 24).length;
  const alto = 14 + 13 + linee * dim * 1.38 + 12;
  y -= 10;
  if (y - alto < M) nuova();
  pag.drawRectangle({ x: M, y: y - alto, width: LARG, height: alto, borderColor: rgb(46 / 255, 125 / 255, 85 / 255), borderWidth: 1.5, color: rgb(242 / 255, 250 / 255, 245 / 255) });
  y -= 14;
  scrivi("Presa visione dell'informativa", { font: B, size: 10, colore: [46 / 255, 125 / 255, 85 / 255], dopo: 1, rientro: 12, larg: LARG - 24 });
  scrivi(testo, { size: dim, rientro: 12, larg: LARG - 24 });

  const n = doc.getPageCount();
  doc.getPages().forEach((p, i) => p.drawText(ok(`Studio Longobardi · ADVANCE STP S.r.l. · P.IVA 08187871218${n > 1 ? ` · pagina ${i + 1} di ${n}` : ""}`),
    { x: M, y: 26, size: 7.5, font: F, color: rgb(...GRIGIO) }));
  return Buffer.from(await doc.save());
}
