import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isKDeckListing, windowsStoreAvailable, windowsStoreUrl } from '../lib/microsoft-store.ts';

const listing = (changes = {}) => '<script type="application/ld&#x2B;json">' + JSON.stringify({
  '@type': 'SoftwareApplication', '@id': 'https://apps.microsoft.com/detail/9mx3tgmfxkw7',
  name: 'KDeck', offers: { '@type': 'Offer', price: 0 }, ...changes,
}) + '</script>';

test('only the free KDeck Store listing enables downloads', () => {
  assert.equal(isKDeckListing(listing()), true);
  assert.equal(isKDeckListing(listing().replace('&#x2B;', '+')), true);
  for (const html of [
    '<title>KDeck</title>', listing({ name: 'Other' }), listing({ '@id': windowsStoreUrl + '1' }),
    listing({ offers: undefined }), listing({ offers: { '@type': 'Offer', price: 1 } }),
    '<script type="application/ld+json">bad data</script>',
  ]) assert.equal(isKDeckListing(html), false);
});

test('unpublished, redirected, invalid and offline pages keep the link hidden', async () => {
  for (const status of [302, 404, 410, 503]) {
    assert.equal(await windowsStoreAvailable(async () => new Response(listing(), { status })), false);
  }
  assert.equal(await windowsStoreAvailable(async () => new Response('Microsoft Store')), false);
  assert.equal(await windowsStoreAvailable(async () => { throw new Error('offline'); }), false);
});

test('an expired pending result can become live without redeployment or visitor data', async () => {
  let saved, calls = 0;
  const request = async (url, options) => {
    assert.equal(url, windowsStoreUrl + '?hl=en-US&gl=US');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers, undefined);
    return ++calls === 1 ? new Response(null, { status: 302 }) : new Response(listing());
  };
  const storage = { open: async () => ({
    match: async () => saved?.clone(),
    put: async (_, response) => { saved = response; },
  }) };
  assert.equal(await windowsStoreAvailable(request, storage), false);
  assert.equal(saved.headers.get('Cache-Control'), 'public, max-age=900');
  assert.equal(await windowsStoreAvailable(request, storage), false);
  assert.equal(calls, 1);
  saved = undefined;
  assert.equal(await windowsStoreAvailable(request, storage), true);
  assert.equal(await windowsStoreAvailable(request, storage), true);
  assert.equal(calls, 2);
});
