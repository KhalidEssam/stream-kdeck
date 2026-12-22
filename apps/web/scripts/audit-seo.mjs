import assert from 'node:assert/strict';
import { chromium } from 'playwright';

// Test the server HTML, including the head seen by social crawlers before hydration.
const baseURL = process.env.KDECK_AUDIT_URL || 'http://localhost:3000';
const browser = await chromium.launch({ channel: process.env.KDECK_BROWSER || 'chrome' });
try {
  const context = await browser.newContext({
    baseURL, javaScriptEnabled: false, userAgent: 'facebookexternalhit/1.1',
  });
  const page = await context.newPage();
  const meta = name => page.locator(`head meta[${name.startsWith('og:') ? 'property' : 'name'}="${name}"]`)
    .getAttribute('content', { timeout: 3000 });
  async function asset(path) {
    const response = await context.request.get(path);
    assert.equal(response.status(), 200, path);
    return response;
  }
  async function checkPng(path, width, height) {
    const response = await asset(path);
    assert.match(response.headers()['content-type'], /^image\/png/);
    const png = await response.body();
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height], path);
  }

  const urls = [];
  const titles = new Set();
  const images = new Set();
  for (const path of ['/', '/setup']) {
    assert.equal((await page.goto(path + '?utm_source=audit')).status(), 200);
    const canonical = new URL(await page.locator('head link[rel=canonical]').getAttribute('href'));
    assert.equal(canonical.protocol, 'https:');
    assert.equal(canonical.pathname, path);
    assert.equal(canonical.search, '');
    assert.equal(new URL(await meta('og:url')).href, canonical.href);
    urls.push(canonical.href);
    assert.match(await meta('robots'), /\bindex\b/);
    const title = await page.title();
    titles.add(title);
    const description = await meta('description');
    assert.ok(description && title.includes('KDeck'));
    assert.equal(await meta('twitter:card'), 'summary_large_image');
    const image = new URL(await meta('og:image'));
    assert.equal(image.origin, canonical.origin);
    images.add(image.href);
    for (const prefix of ['og', 'twitter']) {
      assert.equal(await meta(prefix + ':title'), title);
      assert.equal(await meta(prefix + ':description'), description);
      assert.equal(await meta(prefix + ':image'), image.href);
      assert.ok(await meta(prefix + ':image:alt'));
    }
    await checkPng(image.pathname, 1200, 630);
    if (path === '/') {
      const data = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
      assert.ok(data['@graph'].some(item => item['@type'] === 'WebSite' && item.url === canonical.href));
      assert.equal(await page.locator('head link[rel="apple-touch-icon"]').count(), 1);
      assert.equal(await page.locator('head link[rel="icon"][href^="/favicon.ico"]').count(), 1);
    }
  }
  assert.equal(titles.size, 2);
  assert.equal(images.size, 2);
  for (const path of ['/app/setup', '/login', '/login/confirm', '/admin/login', '/forbidden', '/checkout/success', '/checkout/failure']) {
    assert.equal((await page.goto(path)).status(), 200, path);
    assert.match(await meta('robots'), /noindex/, path);
    assert.equal(await page.locator('link[rel=canonical]').count(), 0, path);
  }
  const sitemap = await (await asset('/sitemap.xml')).text();
  assert.deepEqual([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => new URL(m[1]).href), urls);
  assert.ok((await (await asset('/robots.txt')).text()).includes('Sitemap: ' + urls[0] + 'sitemap.xml'));
  const ico = await (await asset('/favicon.ico')).body();
  assert.equal(ico.readUInt16LE(2), 1);
  await checkPng('/apple-icon.png', 180, 180);
  const manifest = await (await asset('/manifest.webmanifest')).json();
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(item => item.sizes === `${size}x${size}`);
    await checkPng(icon.src, size, size);
  }
  console.log('Verified sharing metadata, structured data, indexing, sitemap and icons.');
} finally {
  await browser.close();
}
