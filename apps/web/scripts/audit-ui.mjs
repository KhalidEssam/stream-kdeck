import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { AxeBuilder } from '@axe-core/playwright';

const baseURL = process.env.KDECK_AUDIT_URL || 'http://localhost:3000';
const browser = await chromium.launch({channel: process.env.KDECK_BROWSER || 'chrome'});
const failures = [];
try {
  const context = await browser.newContext({ baseURL, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('pageerror', error => failures.push(error.message));

  async function scan(view) {
    const {violations} = await new AxeBuilder({page}).exclude('nextjs-portal').analyze();
    for (const issue of violations) {
      failures.push(`${view} · ${issue.id} · ${issue.nodes.map(n => n.target).join(', ')}`);
    }
    console.log(`${view} · ${violations.length} axe violations`);
  }

  for (const route of ['/', '/setup', '/app/setup', '/login', '/admin/login', '/checkout/failure', '/checkout/success']) {
    const response = await page.goto(route);
    assert.equal(response?.ok(), true, route);
    if (route === '/' || route === '/setup' || route === '/app/setup') {
      const chromeCount = route === '/app/setup' ? 0 : 1;
      assert.equal(await page.locator('.navbar').count(), chromeCount, route);
      assert.equal(await page.locator('.site-footer').count(), chromeCount, route);
    }
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 768, 1024, 1360]) {
      await page.setViewportSize({width, height: 850});
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (extra > 0) failures.push(`${route} at ${width}px overflows by ${extra}px`);
      if (width === 390 || width === 1360) await scan(`${route} at ${width}px`);
    }
  }

  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/setup');
  await page.getByRole('button', {name: 'Open menu'}).click();
  const mobileNav = page.getByRole('navigation', {name: 'Mobile navigation'});
  await mobileNav.getByRole('link', {name: 'Get KDeck'}).click();
  await page.waitForURL('**/setup#download');
  await mobileNav.waitFor({state: 'hidden'});
  await page.locator('.site-footer').getByRole('link', {name: 'Setup guide'}).click();
  await page.waitForURL('**/setup#install');
  await page.goto('/');
  const menu = page.getByRole('button', {name: 'Open menu'});
  await menu.click();
  await page.getByRole('navigation', {name: 'Mobile navigation'}).waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor();

  const demo = page.getByRole('button', {name: 'Editing', exact: true});
  await demo.click();
  const controls = page.getByRole('group', {name: 'Editing controls'});
  await controls.waitFor();
  assert.equal(await controls.getByRole('button').count(), 8);
  assert.equal(await page.locator('.signal-lines animate').count(), 0);
  const split = controls.getByRole('button', {name: 'Split', exact: true});
  await split.focus();
  await page.keyboard.press('Enter');
  assert.equal(await split.getAttribute('aria-pressed'), 'true');
  assert.match(await page.locator('.deck-feedback').innerText(), /Clip split/);
  assert.equal(await demo.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.hero-actions a').first().getAttribute('href'), 'https://apps.microsoft.com/detail/9mx3tgmfxkw7');
  if ((await page.locator('#pricing').innerText()).includes('New purchases are paused')) {
    assert.equal(await page.locator('.checkout-v2').count(), 0);
  } else {
    assert.equal(await page.locator('.checkout-v2').count(), 1);
    if (await page.getByRole('switch').count()) {
      await page.getByRole('switch').click();
      for (const [cycle, suffix] of [['Monthly', '/mo'], ['Yearly', '/yr']]) {
        const button = page.getByRole('button', {name: new RegExp(cycle, 'i')});
        await button.click();
        assert.equal(await button.getAttribute('aria-pressed'), 'true');
        assert.doesNotMatch(await page.locator('.cv2-foot .cv2-base-top').innerText(), /\/(mo|yr)/);
        assert.ok((await page.locator('.cv2-foot [aria-live]').innerText()).includes(suffix));
      }
    }
  }
  for (const [name, detail] of [['Live', 'pinch'], ['Deck', 'shortcut'], ['Home', 'scroll']]) {
    await page.locator('.switcher').getByRole('button', {name}).click();
    assert.ok((await page.locator('.tour-details').innerText()).includes(detail));
  }
  for (const [i, chapter] of (await page.locator('.chapters button').all()).entries()) {
    await chapter.click();
    assert.equal(await page.locator('.movie-bar span').innerText(), (i + 1) + ' / 5');
  }
  await scan('Manual walkthrough');
  await page.getByRole('button', {name:'Play tour'}).click();
  await page.getByRole('button', {name:'Replay tour'}).waitFor({timeout:12000});
  await page.getByRole('button', {name:'Replay tour'}).click();
  await page.getByRole('button', {name:'Pause', exact:true}).click();
  assert.equal(await page.locator('.movie-bar span').innerText(), '1 / 5');

  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.getByRole('button', {name: 'Coding', exact: true}).click();
  await page.locator('.deck-render > div svg').waitFor();
  await page.getByRole('group', {name: 'Coding controls'}).waitFor();
  assert.equal(await page.locator('.deck-outcome').count(), 0);
  await page.getByRole('button', {name: 'Pause background animation'}).click();
  await page.waitForFunction(() => document.querySelector('.signal-lines').animationsPaused());
  await page.getByRole('button', {name: 'Resume background animation'}).click();
  await page.waitForFunction(() => !document.querySelector('.signal-lines').animationsPaused());
  for (const preset of ['Coding', 'Desktop', 'Editing']) {
    await page.getByRole('button', {name: preset, exact: true}).click();
    const keys = page.getByRole('group', {name: preset + ' controls'}).getByRole('button');
    assert.equal(await keys.count(), 8);
    const answers = new Set();
    for (const key of await keys.all()) {
      await key.click();
      assert.equal(await key.getAttribute('aria-pressed'), 'true');
      answers.add(await page.locator('.deck-outcome').innerText());
    }
    assert.equal(answers.size, 8);
  }
  assert.deepEqual(failures, []);
  console.log('Passed navigation, demo, pricing and responsive checks. No forms submitted.');
} finally {
  await browser.close();
}
