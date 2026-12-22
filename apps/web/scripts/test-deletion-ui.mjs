import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const baseURL = 'http://localhost:3000';
const receipt = '10000000-1000-4000-8000-000000000001';
const browser = await chromium.launch({ channel: process.env.KDECK_BROWSER || 'chrome' });
try {
  for (const width of [320, 1024]) {
    const context = await browser.newContext({ baseURL, viewport: { width, height: 800 }, serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    let complete = false, confirmations = 0;
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await context.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== baseURL) return route.abort();
      if (url.pathname === '/api/dashboard/account') {
        const body = request.postDataJSON();
        if (body.action === 'code') return route.fulfill({ status: 202, json: { accepted: true } });
        if (body.action === 'status' && body.receipt === receipt)
          return route.fulfill({ json: { complete, issue: complete ? null : 'billing', manual: false } });
        if (request.method() === 'DELETE' && body.confirmed === true && body.code === '01234567') {
          confirmations++;
          return route.fulfill({ status: 202, json: { receipt } });
        }
        return route.fulfill({ status: 401, json: { error: 'INVALID_CODE' } });
      }
      if (url.pathname.startsWith('/api/') || request.method() !== 'GET') return route.abort();
      return route.continue();
    });
    async function check() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow at ' + width);
      const { violations } = await new AxeBuilder({ page }).exclude('nextjs-portal').analyze();
      assert.deepEqual(violations.map(v => [v.id, v.nodes.map(n => n.target)]), []);
    }
    await page.goto('/app/setup');
    await page.getByRole('heading', { name: 'Pair your phone' }).waitFor();
    assert.equal(await page.locator('main a[href*="checkout"], main a[href*="pricing"], main a[href*="upgrade"]').count(), 0);
    assert.equal(await page.locator('main a[href="/delete-account"]').count(), 1);
    await check();
    for (const [path, title, alias] of [
      ['/privacy', 'Privacy policy', '/privacy-policy'],
      ['/terms', 'Terms of service', '/terms-of-service'],
    ]) {
      assert.equal(await page.locator('main a[href="' + path + '"]').count(), 1);
      const response = await page.goto(alias);
      assert.equal(response.status(), 200);
      assert.equal(new URL(page.url()).pathname, path);
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      await page.getByRole('heading', { level: 1, name: title }).waitFor();
      assert.match(await page.locator('main').innerText(), /Rwaq Falak/);
      assert.equal(await page.locator('main a[href="mailto:support@kdeck.rwaq.app"]').count(), 1);
      assert.equal(await page.locator('nav a[href="/delete-account"]').count(), 1);
      assert.equal(await page.locator('main a[href*="checkout"], main a[href*="pricing"], main a[href*="upgrade"], form').count(), 0);
      await check();
    }
    await page.goto('/integration-result?integration_status=connected&provider=untrusted');
    await page.getByRole('heading', { name: 'Return to KDeck' }).waitFor();
    assert.doesNotMatch(await page.locator('main').innerText(), /untrusted|connected successfully/i);
    await page.goto('/integration-result?incomplete=1');
    await page.getByRole('heading', { name: 'Connection incomplete' }).waitFor();
    await page.goto('/account-deletion');
    assert.equal(new URL(page.url()).pathname, '/delete-account');
    await page.getByRole('heading', { name: 'Delete your KDeck account' }).waitFor();
    assert.equal(await page.getByRole('link', { name: 'support@kdeck.rwaq.app' }).getAttribute('href'), 'mailto:support@kdeck.rwaq.app');
    await check();
    await page.getByLabel('Account email').fill('synthetic@example.invalid');
    await page.getByText('Email me a deletion code').click();
    const code = page.getByLabel('Eight-digit deletion code');
    await code.fill('01234567');
    const confirm = page.getByRole('button', { name: 'Confirm permanent deletion' });
    await confirm.click();
    assert.equal(confirmations, 0);
    await page.getByRole('checkbox').check();
    await check();
    await confirm.click();
    await page.getByText('Request received').waitFor();
    assert.equal(confirmations, 1);
    assert.equal(new URL(page.url()).hash, '#' + receipt);
    await page.reload();
    await page.getByText('Deletion pending').waitFor();
    await page.getByText(/Paymob cancellation is unconfirmed/).waitFor();
    complete = true;
    await page.getByText('Check status').click();
    await page.getByText('Account deleted', { exact: true }).waitFor();
    await check();
    assert.deepEqual(errors, []);
    console.log(width, 'px · policies, confirmation, receipt, retry status, completion and accessibility passed');
    await context.close();
  }
} finally {
  await browser.close();
}
