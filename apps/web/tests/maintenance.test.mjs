import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { scheduled } from '../maintenance.mjs';

test('the candidate routes scheduled requests through its own Worker service', async () => {
  const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(config.main, 'worker.mjs');
  assert.deepEqual(config.triggers.crons, ['*/5 * * * *']);
  assert.equal(config.services.find(s => s.binding === 'WORKER_SELF_REFERENCE').service, config.name);
  const env = {
    CRON_SECRET: 'synthetic', NEXT_PUBLIC_SITE_URL: 'https://example.invalid',
    WORKER_SELF_REFERENCE: { fetch: async (url, options) => {
      assert.equal(url, 'https://example.invalid/api/cron/maintenance?scope=deletion');
      assert.equal(options.headers.Authorization, 'Bearer synthetic');
      assert.equal(options.redirect, 'error');
      return Response.json({ deletions: { overdue: 0 } });
    } },
  };
  await scheduled({}, env);
  await assert.rejects(scheduled({}, {}), /credentials/);
  env.WORKER_SELF_REFERENCE.fetch = async () => new Response(null, { status: 503 });
  await assert.rejects(scheduled({}, env), /failed/);
  env.WORKER_SELF_REFERENCE.fetch = async () => Response.json({});
  await assert.rejects(scheduled({}, env), /health report/);
  env.WORKER_SELF_REFERENCE.fetch = async () => Response.json({ deletions: { overdue: 1 } });
  await assert.rejects(scheduled({}, env), /support review/);
});
