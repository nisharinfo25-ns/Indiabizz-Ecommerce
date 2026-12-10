import { expect, test } from '@playwright/test';

test.describe('INDIABIZZ Unified E-Commerce & PWA Ecosystem', () => {
  test('renders unified homepage with official branding, PWA manifest, and zero seller navigation', async ({ page, request }) => {
    await page.goto('/');
    await expect(page.locator('img[alt="INDIABIZZ"]').first()).toBeVisible();
    await expect(page.getByText('Code & Construct')).toBeVisible();
    await expect(page.getByText('Audit Logs')).toHaveCount(0);
    await expect(page.getByText('Bulk Product Listing')).toHaveCount(0);

    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBeTruthy();
    const manifestJson = await manifestRes.json();
    expect(manifestJson.name).toBe('INDIABIZZ');
    expect(manifestJson.display).toBe('standalone');

    const swRes = await request.get('/sw.js');
    expect(swRes.ok()).toBeTruthy();
  });

  test('navigates catalog, categories, policies, support, common login (no role selector), and registration', async ({ page }) => {
    await page.goto('/categories');
    await expect(page.getByRole('heading', { name: 'All Categories' })).toBeVisible();

    await page.goto('/products');
    await expect(page.getByRole('heading', { name: 'Products' })).toBeVisible();

    await page.goto('/support');
    await expect(page.getByRole('heading', { name: /Contact & Customer Support/i })).toBeVisible();

    await page.goto('/policies');
    await expect(page.getByRole('heading', { name: 'Business Policies' })).toBeVisible();

    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Sign In to INDIABIZZ' })).toBeVisible();
    // Single common login page must NEVER display a Seller/Customer role picker
    await expect(page.getByText('Select Role')).toHaveCount(0);

    await page.goto('/register');
    await expect(page.getByRole('heading', { name: 'Create Customer Account' })).toBeVisible();
    await expect(page.getByText('Confirm Password')).toBeVisible();
  });

  test('protects seller dashboard & bulk listing and redirects unauthenticated users to common login', async ({ page }) => {
    await page.goto('/seller/dashboard');
    await page.waitForURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'Sign In to INDIABIZZ' })).toBeVisible();

    await page.goto('/seller/bulk-listing');
    await page.waitForURL(/\/login/);
  });

  test('health endpoint returns service metadata', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.ok()).toBeTruthy();
    const json = await res.json();
    expect(json.service).toBe('indiabizz-ecommerce');
    expect(json.developer).toBe('Code & Construct');
  });

  test('rejects unauthenticated order creation, bulk import, expire-overdue, and payment settings updates', async ({ request }) => {
    const orderRes = await request.post('/api/orders', {
      data: { idempotencyKey: 'test-unauth-1234', items: [], shippingAddress: {} },
    });
    expect(orderRes.status()).toBe(401);

    const bulkRes = await request.post('/api/seller/bulk-import', {
      data: { action: 'init_job' },
    });
    expect(bulkRes.status()).toBe(401);

    const expireRes = await request.post('/api/seller/expire-overdue');
    expect(expireRes.status()).toBe(401);

    const settingsRes = await request.patch('/api/seller/settings', {
      data: { target: 'payment', data: { upi_id: 'attacker@upi' } },
    });
    expect(settingsRes.status()).toBe(401);
  });
});
