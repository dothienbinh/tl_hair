import { expect, test } from '@playwright/test';

const routes = [
  { label: 'Tổng quan', url: '/' },
  { label: 'Khách hàng', url: '/leads' },
  { label: 'Tiếp cận', url: '/outreach' },
  { label: 'Lịch sử crawl', url: '/crawl-history' },
  { label: 'Khu lưu trữ', url: '/assets' },
  { label: 'Báo cáo', url: '/reports' },
  { label: 'Cài đặt', url: '/settings' },
];

test('sidebar DOM stays mounted and visible on every screen switch', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Địa chỉ email').fill('admin@example.test');
  await page.getByLabel('Mật khẩu').fill('test-password');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL('/');
  const sidebar = page.locator('aside.sidebar');
  await expect(sidebar).toBeVisible();
  await page.screenshot({ path: 'test-results/sidebar-before.png', fullPage: true });
  await page.evaluate(() => {
    const aside = document.querySelector('aside.sidebar') as (HTMLElement & { __stableMarker?: string });
    if (!aside) throw new Error('sidebar was not rendered after login');
    aside.__stableMarker = 'sidebar-node-stable';
    (window as Window & { __sidebarObservation?: { observer: MutationObserver; lost: boolean; hidden: boolean } }).__sidebarObservation = {
      lost: false,
      hidden: false,
      observer: new MutationObserver(() => {
        const current = document.querySelector('aside.sidebar');
        const style = current ? getComputedStyle(current) : null;
        const observation = (window as Window & { __sidebarObservation?: { observer: MutationObserver; lost: boolean; hidden: boolean } }).__sidebarObservation;
        if (current !== aside || !aside.isConnected) observation!.lost = true;
        if (!style || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) < 1) observation!.hidden = true;
      }),
    };
    (window as Window & { __sidebarObservation?: { observer: MutationObserver } }).__sidebarObservation!.observer.observe(document.documentElement, {
      childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden'],
    });
  });

  for (const route of routes) {
    await page.getByRole('link', { name: route.label, exact: true }).click();
    await expect(page).toHaveURL(route.url);
    await expect.poll(() => page.locator('aside.sidebar').evaluate((el) => (el as HTMLElement & { __stableMarker?: string }).__stableMarker)).toBe('sidebar-node-stable');
    await expect(page.locator('aside.sidebar')).toBeVisible();
    await expect(page.locator('aside.sidebar')).not.toContainText('Đang kiểm tra phiên đăng nhập…');
    const sidebarStatus = await page.locator('aside.sidebar').evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        marker: (el as HTMLElement & { __stableMarker?: string }).__stableMarker,
        skeletons: el.querySelectorAll('.skeleton, .skeleton-row').length,
        opacity: Number(style.opacity),
        visibility: style.visibility,
        display: style.display,
      };
    });
    expect(sidebarStatus).toEqual({ marker: 'sidebar-node-stable', skeletons: 0, opacity: 1, visibility: 'visible', display: 'flex' });
    const observation = await page.evaluate(() => {
      const value = (window as Window & { __sidebarObservation?: { lost: boolean; hidden: boolean } }).__sidebarObservation;
      return { lost: value?.lost, hidden: value?.hidden };
    });
    expect(observation).toEqual({ lost: false, hidden: false });
  }

  await page.screenshot({ path: 'test-results/sidebar-after.png', fullPage: true });
  await page.evaluate(() => (window as Window & { __sidebarObservation?: { observer: MutationObserver } }).__sidebarObservation?.observer.disconnect());
});
