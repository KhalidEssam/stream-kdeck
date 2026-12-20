-- Authentication is owned by the KDeck server. Passwords start unset on import.
CREATE TABLE kdeck.identities (
  id uuid PRIMARY KEY REFERENCES kdeck.accounts ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(trim(email)) AND length(email) BETWEEN 3 AND 320) UNIQUE,
  role text CHECK (role IN ('admin', 'owner')),
  password_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_sign_in_at timestamptz,
  deleted_at timestamptz
);

CREATE TABLE kdeck.sessions (
  digest text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES kdeck.identities ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('account','google','staff','device','support')),
  license_id uuid REFERENCES kdeck.licenses ON DELETE CASCADE,
  device_id text,
  expires_at timestamptz NOT NULL,
  CHECK ((scope = 'device') = (license_id IS NOT NULL AND device_id IS NOT NULL))
);
CREATE INDEX sessions_user ON kdeck.sessions(user_id);
CREATE INDEX sessions_expiry ON kdeck.sessions(expires_at);

CREATE TABLE kdeck.challenges (
  user_id uuid NOT NULL REFERENCES kdeck.identities ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('link','code','staff','support')),
  digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, purpose)
);

CREATE TABLE kdeck.attempts (
  key text PRIMARY KEY,
  attempts integer NOT NULL,
  expires_at timestamptz NOT NULL
);
REVOKE ALL ON ALL TABLES IN SCHEMA kdeck FROM PUBLIC;
