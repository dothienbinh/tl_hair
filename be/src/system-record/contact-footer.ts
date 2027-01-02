export type ContactInfo = {
  websiteUrl?: string;
  instagramUrl?: string;
  whatsappNumber?: string;
};

export function renderTemplateBody(body: string, contact: ContactInfo | null | undefined): string {
  const lines = [
    contact?.websiteUrl?.trim() ? `Website: ${contact.websiteUrl.trim()}` : '',
    contact?.instagramUrl?.trim() ? `Instagram: ${contact.instagramUrl.trim()}` : '',
    contact?.whatsappNumber?.trim() ? `WhatsApp: ${contact.whatsappNumber.trim()}` : '',
  ].filter(Boolean);
  if (!lines.length) return body;
  return `${body.replace(/(?:\r?\n)+$/, '')}\n\n${lines.join('\n')}`;
}

export function withRenderedBody<T extends { body: string }>(template: T, contact: ContactInfo | null | undefined) {
  return { ...template, renderedBody: renderTemplateBody(template.body, contact) };
}
