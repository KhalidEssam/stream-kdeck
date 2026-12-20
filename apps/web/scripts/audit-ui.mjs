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

  for (const route of ['/', '/setup', '/login', '/admin/login', '/checkout/failure', '/checkout/success']) {
    const response = await page.goto(route);
    assert.equal(response?.ok(), true, route);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 390, 768, 1024, 1360]) {
      await page.setViewportSize({width, height: 850});
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (extra > 0) failures.push(`${route} at ${width}px overflows by ${extra}px`);
      if (width === 390 || width === 1360) await scan(`${route} at ${width}px`);
    }
  }

  await page.setViewportSize({width: 390, height: 844});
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
  assert.equal(await page.locator('.checkout-v2').count(), 1);
  await page.locator('.hero-actions a').first().click();
  await page.getByRole('switch').click();
  for (const [cycle, suffix] of [['Monthly', '/mo'], ['Yearly', '/yr']]) {
    const button = page.getByRole('button', {name: new RegExp(cycle, 'i')});
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.doesNotMatch(await page.locator('.cv2-foot .cv2-base-top').innerText(), /\/(mo|yr)/);
    assert.ok((await page.locator('.cv2-foot [aria-live]').innerText()).includes(suffix));
  }
  await scan('Expanded pricing');

  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.getByRole('button', {name: 'Coding', exact: true}).click();
  await page.locator('.deck-render > div svg').waitFor();
  await page.getByRole('group', {name: 'Coding controls'}).waitFor();
  assert.equal(await page.locator('.deck-outcome').count(), 0);
  await page.getByRole('button', {name: 'Pause background animation'}).click();
  await page.waitForFunction(() => document.querySelector('.signal-lines').animationsPaused());
  await page.getByRole('button', {name: 'Resume background animation'}).click();
  await page.waitForFunction(() => !document.querySelector('.signal-lines').animationsPaused());
  for (const preset of ['Coding', 'Streaming', 'Editing']) {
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
