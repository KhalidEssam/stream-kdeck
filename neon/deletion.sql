-- Run once as schema owner after auth.sql. Caller owns the transaction.
CREATE TABLE kdeck.deletion_codes (
  user_id uuid PRIMARY KEY REFERENCES kdeck.identities ON DELETE CASCADE,
  proof text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE kdeck.deletions (
  receipt uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES kdeck.accounts ON DELETE SET NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  next_attempt timestamptz NOT NULL DEFAULT now(),
  lease uuid,
  attempts integer NOT NULL DEFAULT 0,
  issue text CHECK (issue IN ('billing','connections','cleanup')),
  proof text,
  proof_until timestamptz,
  alerted_at timestamptz,
  manual_disconnect boolean NOT NULL DEFAULT false
);
CREATE INDEX deletion_due ON kdeck.deletions(next_attempt) WHERE completed_at IS NULL;
CREATE TABLE kdeck.device_erasure (
  digest text PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE TABLE kdeck.billing_receipts (
  reference_hash text PRIMARY KEY,
  unmatched_at timestamptz,
  alerted_at timestamptz,
  expires_at timestamptz NOT NULL
);
-- Keep imports compatible with the existing provider tables. No changes to their column lists.
CREATE TABLE kdeck.checkout_orders (
  order_id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES kdeck.accounts ON DELETE CASCADE,
  plan text NOT NULL,
  amount_cents integer NOT NULL,
  currency text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now()+interval '90 days'
);
CREATE TABLE kdeck.subscription_checks (
  subscription_id uuid PRIMARY KEY REFERENCES kdeck.subscriptions ON DELETE CASCADE,
  checked_at timestamptz NOT NULL DEFAULT now(),
  cancelled boolean NOT NULL DEFAULT false
);

-- The email code is specific to deletion. A retry of the same proof only retrieves the same receipt.
CREATE FUNCTION kdeck.request_deletion(p_proof text, p_account uuid) RETURNS uuid
LANGUAGE plpgsql SET search_path = pg_catalog,kdeck,pg_temp AS $$
DECLARE target uuid; result uuid; deadline timestamptz;
BEGIN
  SELECT user_id,expires_at INTO target,deadline FROM deletion_codes
    WHERE proof=p_proof AND expires_at>now() AND (p_account IS NULL OR user_id=p_account) FOR UPDATE;
  IF target IS NULL THEN
    SELECT receipt INTO result FROM deletions WHERE proof=p_proof AND proof_until>now()
      AND (p_account IS NULL OR user_id=p_account);
    RETURN result;
  END IF;
  PERFORM 1 FROM identities WHERE id=target FOR UPDATE;
  DELETE FROM deletion_codes WHERE user_id=target;
  UPDATE identities SET deleted_at=coalesce(deleted_at,now()),password_hash=NULL WHERE id=target;
  INSERT INTO deletions(user_id,proof,proof_until) VALUES(target,p_proof,deadline)
    ON CONFLICT(user_id) DO UPDATE SET proof=excluded.proof,proof_until=excluded.proof_until
    RETURNING receipt INTO result;
  INSERT INTO device_erasure SELECT digest,now()+interval '90 days' FROM sessions
    WHERE user_id=target AND scope='device' ON CONFLICT DO NOTHING;
  DELETE FROM sessions WHERE user_id=target;
  DELETE FROM challenges WHERE user_id=target;
  DELETE FROM integration_oauth_states WHERE user_id=target;
  UPDATE licenses SET status='revoked',device_name=NULL,device_fingerprint=NULL WHERE user_id=target;
  RETURN result;
END $$;

-- Serialize in-flight writes with the identity lock. Late OAuth and purchase responses
-- must not create work after the external checks or restore a disabled account.
CREATE FUNCTION kdeck.require_active_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog,kdeck,pg_temp AS $$
BEGIN
  PERFORM 1 FROM identities WHERE id=NEW.user_id AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inactive identity'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER active_subscription BEFORE INSERT ON kdeck.subscriptions
  FOR EACH ROW EXECUTE FUNCTION kdeck.require_active_identity();
CREATE TRIGGER active_license BEFORE INSERT ON kdeck.licenses
  FOR EACH ROW EXECUTE FUNCTION kdeck.require_active_identity();
CREATE TRIGGER active_token BEFORE INSERT OR UPDATE OF access_token_ciphertext,refresh_token_ciphertext ON kdeck.user_cloud_connection_tokens
  FOR EACH ROW EXECUTE FUNCTION kdeck.require_active_identity();
CREATE TRIGGER active_checkout BEFORE INSERT ON kdeck.checkout_orders
  FOR EACH ROW EXECUTE FUNCTION kdeck.require_active_identity();

CREATE FUNCTION kdeck.finish_deletion(p_receipt uuid,p_lease uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,kdeck,pg_temp AS $$
DECLARE target uuid;
BEGIN
  SELECT d.user_id INTO target FROM deletions d JOIN identities i ON i.id=d.user_id
    WHERE d.receipt=p_receipt AND d.lease=p_lease AND i.deleted_at IS NOT NULL
    AND d.completed_at IS NULL FOR UPDATE OF d,i;
  IF target IS NULL OR EXISTS(SELECT FROM subscriptions s WHERE s.user_id=target AND
    (s.status<>'cancelled' OR NOT EXISTS(SELECT FROM subscription_checks c WHERE c.subscription_id=s.id AND c.cancelled)))
    OR EXISTS(SELECT FROM user_cloud_connection_tokens WHERE user_id=target)
    THEN RETURN false; END IF;
  INSERT INTO billing_receipts(reference_hash,expires_at)
    SELECT DISTINCT encode(sha256(convert_to(ref,'UTF8')),'hex'),now()+interval '90 days'
    FROM (
      SELECT paymob_order_id AS ref FROM licenses WHERE user_id=target
      UNION SELECT paymob_order_id FROM subscriptions WHERE user_id=target
      UNION SELECT order_id FROM checkout_orders WHERE user_id=target
    ) refs WHERE ref IS NOT NULL ON CONFLICT DO NOTHING;
  DELETE FROM user_plugin_installs WHERE user_id=target;
  DELETE FROM user_device_connections WHERE user_id=target;
  DELETE FROM user_cloud_connections WHERE user_id=target;
  -- Remaining user tables cascade, including the sign-in subject and encrypted credentials.
  DELETE FROM accounts WHERE id=target;
  UPDATE deletions SET completed_at=now(),issue=NULL,lease=NULL WHERE receipt=p_receipt;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION kdeck.finish_deletion(uuid,uuid),kdeck.request_deletion(text,uuid) FROM PUBLIC;
