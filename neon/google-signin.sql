-- Upgrade an existing KDeck database as its owner. No account data changes.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE kdeck.sessions DROP CONSTRAINT sessions_scope_check,
  ADD CONSTRAINT sessions_scope_check CHECK (scope IN ('account','google','staff','device','support'));
GRANT UPDATE (auth_subject) ON kdeck.accounts TO kdeck_runtime;
COMMIT;
