import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const baselineUrl = process.env.DESKTOP_BASELINE_URL;
const currentUrl = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3101';
const widths = [768, 1024, 1440];
const routes = {
  admin: ['/', '/theo-doi-sales', '/reports', '/leads', '/leads/fixture', '/bao-gia', '/bao-gia/da-luu', '/settings', '/cai-dat-gia'],
  sales_lead: ['/', '/theo-doi-sales', '/leads', '/leads/fixture', '/bao-gia', '/bao-gia/da-luu', '/settings'],
} as const;

async function mockApi(page: any, role: keyof typeof routes) {
  await page.route('**/backend/**', async (route: any) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/backend/, '');
    const json = (body: unknown) => route.fulfill({ json: body });
    if (path === '/auth/me') return json({ id: `fixture-${role}`, email: `${role}@example.test`, name: 'Fixture User', role, mustChangePassword: false });
    if (path === '/api/settings/sales-active') return json({ salesActive: true });
    if (path === '/api/vpn-check') return json({ vpn: true, clientIp: '127.0.0.1' });
    if (path === '/reports') return json({ leads: [], leadsByStatus: [], leadsBySource: [], leadsByCountry: [], leadsByDay: [], bySales: [], funnel: [], messagesSent: 0, replies: 0, replyRate: 0, averageTimeToCloseHours: null, revenue: [], statusCounts: [], mediaPosted: 0, crawl: {}, contactQuality: {}, contactChannels: [], lostReasons: [], templatePerformance: [], doNotContact: 0, mediaLibraries: [] });
    if (path === '/reports/geo') return json({ byCountry: [], byCity: [] });
    if (path.startsWith('/api/sales-tracking/summary')) return json({ items: [] });
    if (path.startsWith('/leads/counts')) return json({ statuses: {}, total: 0, held: 0, replied: 0 });
    if (path.startsWith('/leads/first-contact-limits')) return json({ date: '2027-01-02', channels: [] });
    if (path === '/leads/fixture') return json({ _id: 'fixture', businessName: 'Fixture Salon', status: 'new', ownerId: 'fixture-admin', ownerLabel: 'Fixture User', country: 'US', city: 'Austin', phone: '+15125550188', canClaim: false, inQueue: false });
    if (path.startsWith('/leads?')) return json([]);
    if (path === '/api/pricing/prices') return json([{ _id: 'price-1', table: 1, product: 'bulk', lengthInch: 20, lengthCm: 51, grade: 'Super Double', amountCents: 12500 }]);
    if (path === '/api/pricing/market-groups') return json([{ _id: 'group-a', key: 'A', name: 'Groups A', table: 1, countries: ['US'], zones: ['A', 'B'] }, { _id: 'group-b', key: 'B', name: 'Groups B', table: 3, countries: ['GB'] }]);
    if (path === '/api/pricing/surcharges' || path === '/api/pricing/shipping-rates' || path === '/api/pricing/vouchers' || path === '/api/pricing/reference') return json([]);
    if (path === '/api/pricing/settings') return json([{ key: 'exchangeRateVndUsd', value: 25000 }, { key: 'bulkGroupBPriceTable', value: 1 }]);
    if (path === '/api/pricing/history') return json({ rows: [] });
    if (path === '/api/settings' || path === '/api/settings/users' || path === '/api/settings/api-keys') return json([]);
    if (path === '/api/seeding/networks') return json([{ _id: 'network', name: 'Instagram', active: true }]);
    if (path.startsWith('/api/seeding/accounts')) return json({ items: [], total: 0 });
    if (path === '/api/seeding/people' || path === '/api/seeding/summary') return json([]);
    return json([]);
  });
}

test('desktop routes match badb2bc screenshots at 768, 1024 and 1440px', async ({ browser }) => {
  test.setTimeout(240_000);
  test.skip(!baselineUrl, 'Set DESKTOP_BASELINE_URL to the badb2bc FE server.');
  const diffDir = '/tmp/desktop-diff';
  fs.mkdirSync(diffDir, { recursive: true });
  const comparisons: Array<{ role: string; width: number; route: string; changedPixels: number; ratio: number }> = [];
  for (const width of widths) for (const [role, paths] of Object.entries(routes) as Array<[keyof typeof routes, readonly string[]]>) for (const routePath of paths) {
    const captures: Buffer[] = [];
    for (const baseUrl of [baselineUrl!, currentUrl]) {
      const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await mockApi(page, role);
      await page.goto(`${baseUrl}${routePath}`, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(200);
      captures.push(await page.screenshot({ fullPage: true, animations: 'disabled' }));
      await context.close();
    }
    const images = await Promise.all(captures.map((input) => sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
    const [base, current] = images;
    expect(current.info.width, `${role} ${width}px ${routePath} width`).toBe(base.info.width);
    expect(current.info.height, `${role} ${width}px ${routePath} height`).toBe(base.info.height);
    let changed = 0;
    for (let i = 0; i < base.data.length; i += 4) {
      const delta = Math.max(Math.abs(base.data[i] - current.data[i]), Math.abs(base.data[i + 1] - current.data[i + 1]), Math.abs(base.data[i + 2] - current.data[i + 2]));
      if (delta > 8) changed++;
    }
    const ratio = changed / (base.info.width * base.info.height);
    comparisons.push({ role, width, route: routePath, changedPixels: changed, ratio });
    if (ratio > 0.0001) {
      const diff = Buffer.alloc(base.data.length);
      for (let i = 0; i < base.data.length; i += 4) {
        const delta = Math.max(Math.abs(base.data[i] - current.data[i]), Math.abs(base.data[i + 1] - current.data[i + 1]), Math.abs(base.data[i + 2] - current.data[i + 2]));
        if (delta > 8) { diff[i] = 235; diff[i + 1] = 20; diff[i + 2] = 50; diff[i + 3] = 255; }
        else { diff[i] = base.data[i]; diff[i + 1] = base.data[i + 1]; diff[i + 2] = base.data[i + 2]; diff[i + 3] = 65; }
      }
      const name = `${role}-${width}-${routePath.replace(/\//g, '_') || 'home'}-diff.png`;
      await sharp(diff, { raw: { width: base.info.width, height: base.info.height, channels: 4 } }).png().toFile(path.join(diffDir, name));
    }
    expect.soft(ratio, `${role} ${width}px ${routePath}: ${changed} changed pixels (${(ratio * 100).toFixed(4)}%)`).toBeLessThanOrEqual(0.0001);
  }
  fs.writeFileSync(path.join(diffDir, 'summary.json'), JSON.stringify(comparisons, null, 2));
});
