# KDeck migration to Neon

## Staged snapshot

The [Kdeck project](https://console.neon.tech/app/projects/quiet-salad-58970191)
in Khaled Projects runs PostgreSQL 18 in Frankfurt. The private `kdeck` schema
on `main` contains a snapshot from Supabase PostgreSQL 17.6. The original
deployment and clients still target Supabase, which is currently paused.
Neon is staged only. There is no continuous replication. Keep the source
paused until a separate decision to resume or cut over.

| Source | Verified in Neon |
| --- | --- |
| 14 application tables | 182 rows compared as JSONB, including quotas, orders, devices and integrations |
| 4 verified email accounts | Same UUIDs, normalized emails, creation and last sign-in times, one admin, no owners |
| 3 active licenses | All three key hashes matched the existing derivation secret |
| 2 encrypted OAuth records | Both readable with the original encryption key |
| Supabase login secrets | Zero passwords or sessions imported |

A later comparison found one newer sign-in time. After advancing it, every
imported field matched. A later check could not reach the paused source.
Recheck at cutover after authorized restoration. The destination contains real
customer data. Use synthetic databases for development and write tests.
Running the web server with the current local Neon settings can change this copy
and send real emails.

## How sign-in works

The Next.js server owns authentication in `kdeck.identities`, `sessions`,
`challenges` and `attempts`. Neon Managed Auth is disabled. KDeck checks
permissions on the server. No database credentials belong in the mobile or
desktop builds.

- Existing users choose email sign-in at `/login`, open the link, select
  Continue and set a new password. Mobile uses an eight-digit email code.
  Both challenges expire after ten minutes and work once. Old passwords,
  recovery links, tokens and sessions remain on Supabase.
- Staff first set their password through the same email flow. At
  `/admin/login` they enter their new password and a separate email code.
  Ordinary sessions have no staff privileges. Only trusted app metadata
  supplies roles during import. There were no verified MFA factors.
- The desktop app reactivates its saved license on the bound device and
  receives a device session. A user without a cached key can use the same
  key from the dashboard. Existing installed versions still call Supabase.

## Check for changes

From the repository root install the migration dependencies with
`npm ci --prefix neon --ignore-scripts`. Source checks need a running Supabase project.
Use a signed-in Supabase CLI on PATH
or set `SUPABASE_CLI` to its native executable. Set `SUPABASE_PROJECT_REF`
to the source matching `supabase/.temp/project-ref`. Provide a direct Neon
connection on port 5432 via the server-only `NEON_DATABASE_URL`. Use a
role with read access to all imported tables for comparison.

```sh
supabase db query --remote --read-only --file neon/preflight.sql
node neon/rehearse.mjs --compare
node --env-file=apps/web/.env.local --import tsx apps/web/scripts/verify-import.ts
```

Review the preflight for schema, policy, trigger, provider, MFA, Storage and
Realtime changes. The second command reads one UTC source snapshot, compares
all projected application rows and identities, and exits nonzero on drift.
Both import paths discard local connection settings at the source. For
`user_device_connections` they preserve the keys and timestamp, clear metadata
and display name, and set the status to `not_configured`. An older snapshot
with populated settings will show drift. Follow the [Phase 1A recovery plan](../docs/google-play-phase-1a.md)
before reconciliation. Never restore those fields to make comparison pass.
It omits Neon-only sessions, passwords and challenges. The third checks
license and OAuth key compatibility against the configured app database.
Keep environment overrides consistent. None of these commands sends email.

Before cutover only, if the only difference is later source sign-ins,
`node neon/rehearse.mjs --sync-sign-ins` advances timestamps for matching
active identities and compares again. For other differences reconcile the
data explicitly or repeat the import on a clean destination. Never replace
a destination that has accepted customer writes.

## Repeat the import on an empty destination

1. Verify the source and destination. Use an approved private database with
   no `kdeck` schema. Set `NEON_DATABASE_URL` to a direct owner connection.
   The linked CLI path keeps customer data in memory and caps output at 8 MiB.
2. Run `node neon/rehearse.mjs` for a rollback-only copy of the application
   rows and account UUIDs. Even this sends data to the selected destination.
3. Run `node neon/rehearse.mjs --commit-with-identities` once to persist
   the verified accounts and data together. It checks source columns, batch
   contents and counts, rejects unsupported account states, and refuses to
   replace an existing schema. It never selects password hashes.
4. Create a login named `kdeck_runtime` with a generated password and no
   owner privileges if absent. Apply `neon/runtime.sql` as the owner.
   Use the restricted login in the app. Run the verification commands above.

The separate `migrate.mjs copy` and `seed` modes are for data-only rehearsals.
They omit identities and auth tables. Copy needs `SUPABASE_DATABASE_URL` and
uses a read-only transaction. Seed generates fresh catalog IDs. Both roll
back unless explicitly committed. Neither prepares a complete web database.

## Phase 1B deletion schema

New imports include [deletion.sql](deletion.sql) after loading the application tables.
For an existing schema with `auth.sql` already installed, rehearse [deletion.sql](deletion.sql)
once followed by [runtime.sql](runtime.sql) as the schema owner in a single transaction.
Verify the restricted login and roll back the rehearsal. Do not replay the initial schema
or import over an existing database. A live change needs a separate cutover decision.
See the [deletion runbook](../docs/google-play-phase-1b.md) for backup and legacy coverage.

## Release checklist

1. Configure the web deployment from [apps/web/.env.example](../apps/web/.env.example).
   Set the HTTPS site URL, restricted database URL, random server-only
   `KDECK_AUTH_SECRET` and `CRON_SECRET`, Resend key and sender, Paymob
   configuration, Gemini key and provider credentials. Preserve the original
   `LICENSE_KEY_SECRET` and `OAUTH_TOKEN_ENCRYPTION_KEY`. The local web
   configuration lacks `GEMINI_API_KEY`.
2. Test delivery to a controlled mailbox, password setup, staff access,
   checkout, webhook retries, OAuth refresh, activation and AI on staging.
   Check both active subscriptions with Paymob. Both have order IDs but no
   subscription ID and one is past its recorded period end. Five credit
   resets were overdue at import. The candidate Worker runs deletion and expired attempt cleanup every
   five minutes. Keep the separate credit reset and session expiry schedule
   off the staged snapshot until cutover.
3. Build desktop with `KDECK_API_URL` and mobile with
   `EXPO_PUBLIC_KDECK_WEB_URL` pointing to the HTTPS web API. Mobile runtime
   1.3.0 includes SecureStore and requires a new native build. Test upgrades
   on real devices. Plan retirement of old clients and Edge Functions so they
   cannot keep changing the old database after cutover.
4. Back up both systems, pause writes from all clients and jobs, and drain
   or queue payment events and OAuth callbacks. Repeat the comparison and
   reconcile any changes before routing traffic. Switch the deployment,
   callbacks and clients together, then verify sign-in, licensing and billing.
5. Keep Supabase available for rollback. Before new writes, restore the
   previous deployment if checks fail. After Neon has received writes,
   reconcile them first to preserve new accounts, payments and revocations.

## Staff console and desktop transfers

For an existing KDeck installation with the deletion schema, apply
[license-transfers.sql](license-transfers.sql) once, then [runtime.sql](runtime.sql)
as the schema owner in the same transaction before rolling out the web app.
Fresh imports include the transfer schema. The existing license keys stay valid
until staff approve a customer request. Verify a signed-in dashboard and
the staff queue using the restricted login.

The customer requests a move under License. Staff review pending transfers
under Overview → License transfers. Approval removes the old device sessions
and replaces the key on the same license. A customer with several purchases
can choose the correct license in Billing. Older agents may retain cached
offline access until their next check. Transfer history belongs to the
license and is removed with the account.

Keep the history and version view intact after approvals. Restoring an
older web app that derives only original keys would show customers stale keys.
Use a version-aware rollback build if needed.

## Local checks

Use a disposable loopback PostgreSQL instance with database creation
privileges as `KDECK_TEST_URL`. Both test files create and drop their own
synthetic databases. Run from the repository root.

```sh
node --test neon/migrate.test.mjs
node --import tsx --test apps/web/tests/neon.test.ts
npm test --workspace apps/agent -- --silent
npm test --workspace apps/mobile -- --silent
npm run web:build
```
