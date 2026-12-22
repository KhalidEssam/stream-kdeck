import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

// Read-only. Never submit a form or follow a redirect to sign-in.
const candidate = process.argv.includes('--candidate');
const release = JSON.parse(await readFile(new URL('../../../release/kdeck.json', import.meta.url), 'utf8'));
const baseURL = candidate ? release.origin : process.env.KDECK_AUDIT_URL || 'http://localhost:3000';
if (candidate) assert.equal(new URL(baseURL).protocol, 'https:');
const pages = [
  ['/app/setup', 'Pair your phone'],
  ['/delete-account', 'Delete your KDeck account'],
  ['/privacy', 'Privacy policy'],
  ['/terms', 'Terms of service'],
];
const browser = await chromium.launch({ channel: process.env.KDECK_BROWSER || 'chrome' });
try {
  const context = await browser.newContext({
    baseURL, javaScriptEnabled: false, serviceWorkers: 'block', viewport: { width: 320, height: 700 },
  });
  await context.route('**/*', route => {
    const req = route.request();
    const url = new URL(req.url());
    return req.method() === 'GET' && url.origin === baseURL && !url.pathname.startsWith('/api/')
      ? route.continue() : route.abort();
  });
  for (const [path, heading] of pages) {
    const page = await context.newPage();
    try {
      const response = await page.goto(path, { timeout: 15000 });
      assert.equal(response?.status(), 200, 'Expected public HTTP 200');
      assert.equal(page.url(), baseURL + path);
      assert.equal(response.request().redirectedFrom(), null, 'Unexpected redirect');
      assert.match(response.headers()['content-type'], /^text\/html/);
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      const main = page.locator('main');
      assert.equal(await main.getByRole('heading', { level: 1, name: heading, exact: true }).count(), 1);
      assert.ok(await main.locator('a[href="mailto:support@kdeck.rwaq.app"]').count());
      for (const destination of ['/privacy', '/terms', '/delete-account']) {
        if (destination !== path) assert.ok(await main.locator('a[href="' + destination + '"]').count(), 'Missing ' + destination);
      }
      assert.equal(await page.locator('a[href*="pricing"],a[href*="purchase"],a[href*="upgrade"],a[href*="checkout"]').count(), 0);
      assert.equal(await page.locator('.navbar, .site-footer, a[href="/setup"], a[href="/"]').count(), 0);
      if (path === '/app/setup') {
        assert.match(await page.locator('meta[name="robots"]').getAttribute('content'), /noindex/);
        if (candidate) assert.equal(await main.locator('a[href^="https://apps.microsoft.com/detail/"]').count(), 1);
      }
      const text = await main.innerText();
      if (path === '/privacy' || path === '/terms') {
        assert.equal(await main.locator('a[href="/app/setup"]').count(), 1);
        assert.match(text, /Rwaq Falak/);
        if (candidate) assert.doesNotMatch(text, /\bdraft\b|under provider and legal review/i, 'Unapproved policy text');
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
      console.log(path, 'public HTML passed');
    } catch (error) {
      process.exitCode = 1;
      console.error(path, error.message.split('\n')[0]);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
