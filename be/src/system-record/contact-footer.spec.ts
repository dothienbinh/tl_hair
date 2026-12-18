import { renderTemplateBody } from './contact-footer';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ContactInfoDto } from './system-record.controller';

describe('message template contact footer', () => {
  it('trims contact fields and validates URL and WhatsApp formats', async () => {
    const valid = plainToInstance(ContactInfoDto, { websiteUrl: ' https://example.com ', instagramUrl: '', whatsappNumber: ' +1 555 123 ' });
    expect(valid.websiteUrl).toBe('https://example.com');
    expect(valid.whatsappNumber).toBe('+1 555 123');
    await expect(validate(valid)).resolves.toHaveLength(0);
    const invalid = plainToInstance(ContactInfoDto, { websiteUrl: 'ftp://example.com', instagramUrl: 'instagram.com/foo', whatsappNumber: '555+12' });
    expect(await validate(invalid)).toHaveLength(3);
  });

  it('renders all contact fields after one blank line and preserves the raw body separately', () => {
    const body = 'Hello salon';
    const rendered = renderTemplateBody(body, {
      websiteUrl: 'https://example.com',
      instagramUrl: 'https://instagram.com/example',
      whatsappNumber: '+1 555 123 4567',
    });
    expect(rendered).toBe('Hello salon\n\nWebsite: https://example.com\nInstagram: https://instagram.com/example\nWhatsApp: +1 555 123 4567');
    expect(body).toBe('Hello salon');
  });

  it.each([
    [{ instagramUrl: 'https://instagram.com/example', whatsappNumber: '+123' }, 'Hello\n\nInstagram: https://instagram.com/example\nWhatsApp: +123'],
    [{ websiteUrl: 'https://example.com', whatsappNumber: '+123' }, 'Hello\n\nWebsite: https://example.com\nWhatsApp: +123'],
    [{ websiteUrl: 'https://example.com', instagramUrl: 'https://instagram.com/example' }, 'Hello\n\nWebsite: https://example.com\nInstagram: https://instagram.com/example'],
  ])('omits empty fields', (contact, expected) => {
    expect(renderTemplateBody('Hello\n\n', contact)).toBe(expected);
  });

  it.each([undefined, {}, { websiteUrl: '', instagramUrl: '', whatsappNumber: '' }])('does not append an empty footer', (contact) => {
    expect(renderTemplateBody('Hello\n', contact)).toBe('Hello\n');
  });
});
