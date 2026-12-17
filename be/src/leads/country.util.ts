const regions = new Intl.DisplayNames(['vi'], { type: 'region' });
const englishRegions = new Intl.DisplayNames(['en'], { type: 'region' });
const countryCodesByName = new Map<string, string>();
for (let first = 65; first <= 90; first += 1) {
  for (let second = 65; second <= 90; second += 1) {
    const code = String.fromCharCode(first, second);
    const englishName = englishRegions.of(code);
    const vietnameseName = regions.of(code);
    if (englishName && englishName !== code) countryCodesByName.set(englishName.toLocaleLowerCase('vi'), code);
    if (vietnameseName && vietnameseName !== code) countryCodesByName.set(vietnameseName.toLocaleLowerCase('vi'), code);
  }
}
Object.entries({
  'united states of america': 'US', usa: 'US', 'u.s.': 'US', 'mỹ': 'US', 'hoa kỳ': 'US',
  uk: 'GB', england: 'GB', 'uae': 'AE', 'south korea': 'KR', korea: 'KR',
}).forEach(([name, code]) => countryCodesByName.set(name, code));

export type NormalizedCountry = { code: string; name: string };

export function normalizeCountry(countryCode?: unknown, country?: unknown): NormalizedCountry | null {
  const codeValue = typeof countryCode === 'string' ? countryCode.trim().toUpperCase() : '';
  const countryValue = typeof country === 'string' ? country.trim() : '';
  let code = /^[A-Z]{2}$/.test(codeValue) && codeValue !== 'ZZ' ? codeValue : '';
  if (!code && /^[A-Za-z]{2}$/.test(countryValue)) code = countryValue.toUpperCase();
  if (!code && countryValue) code = countryCodesByName.get(countryValue.toLocaleLowerCase('vi')) ?? '';
  if (!code && countryValue) {
    try {
      const candidate = regions.of(countryValue);
      if (candidate && candidate !== countryValue && /^[A-Z]{2}$/.test(candidate)) code = candidate;
    } catch { /* Keep the source country when Intl cannot resolve it. */ }
  }
  if (code) {
    let name = code;
    try { name = code === 'US' ? 'Mỹ' : regions.of(code) || code; } catch { /* Keep ISO code. */ }
    return { code, name };
  }
  return null;
}
