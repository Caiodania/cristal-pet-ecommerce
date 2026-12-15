// Links de contato com a loja. O WhatsApp só existe se `site.whatsapp` estiver
// preenchido (desde 15/12/2026 está vazio: o contato é pelo e-mail).

import { site } from "../content/site";

/** A loja tem WhatsApp no site? */
export const hasWhatsApp = site.whatsapp !== null;

/** Link do WhatsApp da loja (wa.me), com a mensagem já escrita; null se a loja está sem WhatsApp. */
export function buildWhatsAppUrl(message?: string): string | null {
  if (!site.whatsapp) return null;
  const base = `https://wa.me/${site.whatsapp.number}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

/** Link de e-mail para a loja, com o assunto e o texto já escritos. */
export function buildMailtoUrl(subject?: string, body?: string): string {
  const query = [subject && `subject=${encodeURIComponent(subject)}`, body && `body=${encodeURIComponent(body)}`]
    .filter(Boolean)
    .join("&");
  return `mailto:${site.email}${query ? `?${query}` : ""}`;
}

/** O canal de contato da loja: o WhatsApp, se houver; senão, o e-mail. */
export function contactUrl(message: string, subject = `Contato pelo site da ${site.shortName}`): string {
  return buildWhatsAppUrl(message) ?? buildMailtoUrl(subject, message);
}
