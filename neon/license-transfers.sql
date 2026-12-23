-- Add after auth.sql. Keep the imported licenses table shape unchanged.
CREATE TABLE kdeck.license_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  license_id uuid NOT NULL REFERENCES kdeck.licenses ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('replacement','reinstall','lost')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','cancelled')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES kdeck.identities ON DELETE SET NULL,
  resolved_at timestamptz,
  CHECK ((status='pending') = (resolved_at IS NULL))
);
CREATE UNIQUE INDEX one_pending_transfer ON kdeck.license_transfers(license_id) WHERE status='pending';
CREATE INDEX transfer_history ON kdeck.license_transfers(license_id,requested_at DESC);
CREATE INDEX license_customer ON kdeck.licenses(user_id);
CREATE INDEX subscription_customer ON kdeck.subscriptions(user_id);
REVOKE ALL ON kdeck.license_transfers FROM PUBLIC;

-- Approved IDs are permanent key versions. A later cancellation must never restore an old key.
CREATE VIEW kdeck.current_license_versions AS
  SELECT DISTINCT ON (license_id) license_id, id AS version
  FROM kdeck.license_transfers WHERE status='approved'
  ORDER BY license_id, resolved_at DESC, id DESC;
