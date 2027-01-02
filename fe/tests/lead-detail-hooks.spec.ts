import { expect, test } from '@playwright/test';

test('lead detail keeps a stable hook count while loading the lead', async ({ page }) => {
  const pageErrors: string[] = [];
  let leadRequested = false;
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.route('**/backend/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/backend/, '');
    const json = (body: unknown) => route.fulfill({ json: body });

    if (path === '/auth/me') {
      return json({ id: 'sales-test', email: 'sales@example.test', name: 'Sales Test', role: 'sales_lead', mustChangePassword: false });
    }
    if (path === '/leads/hook-regression') {
      leadRequested = true;
      await new Promise((resolve) => setTimeout(resolve, 400));
      return json({
        _id: 'hook-regression', businessName: 'Hook Regression Salon', status: 'new',
        ownerId: 'sales-test', ownerLabel: 'Sales Test',
      });
    }
    if (path === '/leads/first-contact-limits') {
      return json({ channels: [{ channel: 'instagram', used: 0, limit: 50 }] });
    }
    if (path === '/api/settings/sales-active') return json({ salesActive: true });
    if (path === '/api/settings') return json({ dncReasons: { items: [] } });
    return json([]);
  });

  await page.goto('/leads/hook-regression');
  await expect.poll(() => leadRequested).toBe(true);
  await expect(page.locator('.detail-skeleton')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Hook Regression Salon' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
