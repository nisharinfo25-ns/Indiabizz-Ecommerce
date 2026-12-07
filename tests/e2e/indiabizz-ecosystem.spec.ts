import { expect, test } from '@playwright/test';

test.describe('INDIABIZZ Customer & Seller Web Ecosystem', () => {
  test('renders customer homepage with official branding and zero seller navigation', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('img[alt="INDIABIZZ"]').first()).toBeVisible();
    await expect(page.getByText('Code & Construct')).toBeVisible();
    // Ensure seller navigation is never displayed to customers
    await expect(page.getByText('Audit Logs')).toHaveCount(0);
    await expect(page.getByText('Payment Verification')).toHaveCount(0);
  });

  test('navigates customer catalog, categories, policies, support, and auth screens', async ({ page }) => {
    await page.goto('/categories');
    await expect(page.getByRole('heading', { name: 'All Categories' })).toBeVisible();

    await page.goto('/products');
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();

    await page.goto('/support');
    await expect(page.getByRole('heading', { name: /Contact & Customer Support/i })).toBeVisible();

    await page.goto('/policies');
    await expect(page.getByRole('heading', { name: 'Business Policies' })).toBeVisible();

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Customer Sign In' })).toBeVisible();

    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create Customer Account' })).toBeVisible();
  });

  test('protects seller dashboard and redirects unauthenticated users to seller login', async ({ page }) => {
    await page.goto('/seller/dashboard');
    await page.waitForURL(/\/seller\/login/);
    await expect(page.getByText('Seller Administration Portal')).toBeVisible();
  });

  test('health endpoint returns service metadata', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBeTruthy();
    const json = await res.json();
    expect(json.service).toBe('indiabizz-ecommerce');
    expect(json.developer).toBe('Code & Construct');
  });

  test('rejects unauthenticated order creation, expire-overdue, and payment settings updates', async ({ request }) => {
    const orderRes = await request.post('/api/orders', {
      data: { idempotencyKey: 'test-unauth-1234', items: [], shippingAddress: {} },
    });
    expect(orderRes.status()).toBe(401);

    const expireRes = await request.post('/api/seller/expire-overdue');
    expect(expireRes.status()).toBe(401);

    const settingsRes = await request.patch('/api/seller/settings', {
      data: { target: 'payment', data: { upi_id: 'attacker@upi' } },
    });
    expect(settingsRes.status()).toBe(401);
  });
});
