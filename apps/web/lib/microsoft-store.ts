export const windowsStoreUrl = 'https://apps.microsoft.com/detail/9mx3tgmfxkw7';

// Microsoft redirects unpublished IDs to a generic error page. Only accept a
// public product page with the matching structured data and a free offer.
export function isKDeckListing(html: string): boolean {
  const scripts = html.matchAll(/<script\b[^>]*\btype=["']application\/ld(?:\+|&#x2b;|&#43;)json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, json] of scripts) {
    try {
      const app = JSON.parse(json);
      if (app?.['@type'] === 'SoftwareApplication' && app.name === 'KDeck'
        && app['@id']?.toLowerCase() === windowsStoreUrl
        && app.offers?.['@type'] === 'Offer' && [0, '0'].includes(app.offers.price)) return true;
    } catch {
      // A page may contain other unrelated structured data.
    }
  }
  return false;
}

export async function windowsStoreAvailable(
  request = fetch, storage = globalThis.caches,
): Promise<boolean> {
  // Cache only the result at the edge. Never forward a visitor's headers or
  // cookies. The customer link leaves market and language selection to Microsoft.
  const probe = windowsStoreUrl + '?hl=en-US&gl=US';
  const cache = await storage?.open('kdeck-store-v1').catch(() => undefined);
  const cached = await cache?.match(probe).catch(() => undefined);
  if (cached) return (await cached.text()) === 'live';

  let live = false;
  try {
    const result = await request(probe, {
      redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(3500),
    });
    if (result.status === 200) live = isKDeckListing(await result.text());
    else await result.body?.cancel();
  } catch {
    return false;
  }
  await cache?.put(probe, new Response(live ? 'live' : 'pending', {
    headers: { 'Cache-Control': 'public, max-age=900' },
  })).catch(() => undefined);
  return live;
}
