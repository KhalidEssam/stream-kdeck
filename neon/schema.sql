-- Apply once inside the migration transaction. Existing schemas must fail closed.
CREATE SCHEMA kdeck;
REVOKE ALL ON SCHEMA kdeck FROM PUBLIC;

-- Keep the KDeck UUID stable even if the new identity provider assigns a different subject.
CREATE TABLE kdeck.accounts (
  id uuid PRIMARY KEY,
  auth_subject text UNIQUE
);

CREATE TABLE kdeck.licenses (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES kdeck.accounts(id) ON DELETE CASCADE,
  key_hash           text UNIQUE NOT NULL,
  status             text NOT NULL DEFAULT 'unused'
                       CHECK (status IN ('unused', 'active', 'revoked')),
  monthly_ai_credits int  NOT NULL DEFAULT 50,
  credits_used       int  NOT NULL DEFAULT 0,
  credits_reset_at   timestamptz,
  paymob_order_id    text UNIQUE,
  device_fingerprint text,
  device_name        text,
  activated_at       timestamptz,
  plan_id            text NOT NULL DEFAULT 'desktop_license'
                       CHECK (plan_id IN ('desktop_license', 'ai_pro_monthly', 'ai_pro_yearly')),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE kdeck.subscriptions (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 uuid NOT NULL REFERENCES kdeck.accounts(id) ON DELETE CASCADE,
  paymob_subscription_id  text UNIQUE,
  paymob_order_id         text UNIQUE,
  plan                    text NOT NULL DEFAULT 'ai_pro'
                            CHECK (plan IN ('ai_pro')),
  status                  text NOT NULL DEFAULT 'active'
                            CHECK (status IN ('active', 'cancelled', 'past_due')),
  credits_remaining       int  NOT NULL DEFAULT 500,
  credits_reset_at        timestamptz,
  current_period_end      timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE kdeck.ai_usage_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES kdeck.accounts(id) ON DELETE CASCADE,
  used_at    timestamptz NOT NULL DEFAULT now(),
  tokens_in  int,
  tokens_out int,
  provider   text
);

CREATE INDEX ai_usage_log_user_used_at ON kdeck.ai_usage_log(user_id, used_at DESC);

CREATE TABLE kdeck.platform_config (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION kdeck.set_platform_config_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_platform_config_updated_at
  BEFORE UPDATE ON kdeck.platform_config
  FOR EACH ROW
  EXECUTE FUNCTION kdeck.set_platform_config_updated_at();

CREATE TABLE kdeck.packs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text UNIQUE NOT NULL,
  name        text NOT NULL,
  description text,
  icon        text NOT NULL,
  color       text,
  "order"     int NOT NULL DEFAULT 0
);

CREATE TABLE kdeck.pack_tools (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pack_id     uuid NOT NULL REFERENCES kdeck.packs(id) ON DELETE CASCADE,
  label       text NOT NULL,
  prompt      text NOT NULL,
  output_mode text NOT NULL CHECK (output_mode IN ('clipboard','autopaste','viewer','silent')),
  context_requirements jsonb,
  kind        text NOT NULL DEFAULT 'ai' CHECK (kind IN ('ai', 'command')),
  command     text,
  CHECK ((kind = 'ai' AND output_mode IN ('clipboard', 'autopaste', 'viewer'))
      OR (kind = 'command' AND output_mode IN ('viewer', 'silent'))),
  CHECK (kind <> 'command' OR nullif(btrim(command), '') IS NOT NULL),
  CHECK (kind <> 'ai' OR nullif(btrim(prompt), '') IS NOT NULL),
  icon        text,
  color       text,
  "order"     int NOT NULL DEFAULT 0,
  phase       int NOT NULL DEFAULT 1,
  builtin_id  text
);

CREATE INDEX pack_tools_pack_id_idx ON kdeck.pack_tools(pack_id);
CREATE UNIQUE INDEX pack_tools_builtin_id_unique
  ON kdeck.pack_tools (builtin_id) WHERE builtin_id IS NOT NULL;

CREATE TABLE kdeck.integration_plugins (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                   text UNIQUE NOT NULL,
  name                   text NOT NULL,
  description            text,
  category               text NOT NULL,
  icon                   text NOT NULL,
  color                  text,
  publisher              text NOT NULL DEFAULT 'KDeck',
  version                text NOT NULL DEFAULT '1.0.0',
  status                 text NOT NULL CHECK (status IN ('draft','internal','beta','published','deprecated','disabled')),
  min_agent_capability   int NOT NULL DEFAULT 1,
  min_mobile_capability  int NOT NULL DEFAULT 1,
  supported_platforms    text[] NOT NULL DEFAULT ARRAY['win32','darwin'],
  requires_connector     boolean NOT NULL DEFAULT false,
  connector_type         text CHECK (connector_type IN ('oauth2','api-key','local-websocket','local-http','mdns-discovery','none')),
  sort_order             int NOT NULL DEFAULT 0,
  created_at             timestamptz DEFAULT now(),
  updated_at             timestamptz DEFAULT now()
);

-- Tools per plugin (public read, written by server only)
CREATE TABLE kdeck.integration_tools (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plugin_id             uuid NOT NULL REFERENCES kdeck.integration_plugins(id) ON DELETE CASCADE,
  slug                  text NOT NULL,
  name                  text NOT NULL,
  description           text,
  icon                  text,
  color                 text,
  action_id             text NOT NULL,
  execution_mode        text NOT NULL CHECK (execution_mode IN ('agent','mobile','cloud')),
  params_schema         jsonb NOT NULL DEFAULT '{}',
  result_schema         jsonb NOT NULL DEFAULT '{}',
  supports_workflows    boolean NOT NULL DEFAULT true,
  supports_state        boolean NOT NULL DEFAULT false,
  requires_confirmation boolean NOT NULL DEFAULT false,
  min_agent_capability  int NOT NULL DEFAULT 1,
  sort_order            int NOT NULL DEFAULT 0,
  status                text NOT NULL CHECK (status IN ('draft','internal','beta','published','deprecated','disabled')),
  UNIQUE (plugin_id, slug)
);

-- User install state with soft-delete (owner-only)
CREATE TABLE kdeck.user_plugin_installs (
  user_id      uuid NOT NULL REFERENCES kdeck.accounts(id),
  plugin_id    uuid NOT NULL REFERENCES kdeck.integration_plugins(id),
  status       text NOT NULL CHECK (status IN ('installed','disabled','uninstalled')),
  installed_at timestamptz DEFAULT now(),
  updated_at   timestamptz DEFAULT now(),
  deleted_at   timestamptz,
  PRIMARY KEY (user_id, plugin_id)
);

-- OAuth / API-key connections (account-wide, owner-only)
CREATE TABLE kdeck.user_cloud_connections (
  user_id      uuid NOT NULL REFERENCES kdeck.accounts(id),
  plugin_id    uuid NOT NULL REFERENCES kdeck.integration_plugins(id),
  status       text NOT NULL CHECK (status IN ('not_configured','connected','error','expired')),
  display_name text,
  metadata     jsonb NOT NULL DEFAULT '{}',
  updated_at   timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, plugin_id)
);

-- Local connections per-device (e.g. OBS WebSocket), owner-only
CREATE TABLE kdeck.user_device_connections (
  user_id      uuid NOT NULL REFERENCES kdeck.accounts(id),
  device_id    text NOT NULL,
  plugin_id    uuid NOT NULL REFERENCES kdeck.integration_plugins(id),
  status       text NOT NULL CHECK (status IN ('not_configured','connected','error','expired')),
  display_name text,
  metadata     jsonb NOT NULL DEFAULT '{}',
  updated_at   timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, device_id, plugin_id)
);

-- Indexes
CREATE INDEX integration_tools_plugin_id_idx
  ON kdeck.integration_tools(plugin_id);

CREATE INDEX user_plugin_installs_user_id_active_idx
  ON kdeck.user_plugin_installs(user_id)
  WHERE deleted_at IS NULL;

CREATE TABLE kdeck.integration_oauth_states (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  state_hash               text UNIQUE NOT NULL,
  user_id                  uuid NOT NULL REFERENCES kdeck.accounts(id) ON DELETE CASCADE,
  plugin_id                uuid NOT NULL REFERENCES kdeck.integration_plugins(id) ON DELETE CASCADE,
  provider                 text NOT NULL,
  requested_scopes         text[] NOT NULL DEFAULT array[]::text[],
  code_verifier_ciphertext text,
  redirect_uri             text NOT NULL,
  return_url               text,
  device_id                text,
  expires_at               timestamptz NOT NULL,
  consumed_at              timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX integration_oauth_states_expires_idx
  ON kdeck.integration_oauth_states(expires_at);

CREATE TABLE kdeck.user_cloud_connection_tokens (
  user_id                  uuid NOT NULL REFERENCES kdeck.accounts(id) ON DELETE CASCADE,
  plugin_id                uuid NOT NULL REFERENCES kdeck.integration_plugins(id) ON DELETE CASCADE,
  provider                 text NOT NULL,
  provider_account_id      text,
  provider_account_name    text,
  token_type               text,
  scopes                   text[] NOT NULL DEFAULT array[]::text[],
  access_token_ciphertext  text NOT NULL,
  refresh_token_ciphertext text,
  expires_at               timestamptz,
  refresh_token_expires_at timestamptz,
  refresh_lock_until       timestamptz,
  last_refreshed_at        timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, plugin_id)
);

CREATE INDEX user_cloud_connection_tokens_user_plugin_idx
  ON kdeck.user_cloud_connection_tokens(user_id, plugin_id);

CREATE TABLE kdeck.integration_action_runs (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES kdeck.accounts(id) ON DELETE CASCADE,
  plugin_id           uuid NOT NULL REFERENCES kdeck.integration_plugins(id) ON DELETE CASCADE,
  tool_id             uuid REFERENCES kdeck.integration_tools(id) ON DELETE SET NULL,
  action_id           text NOT NULL,
  execution_mode      text NOT NULL DEFAULT 'cloud',
  status              text NOT NULL CHECK (status IN ('success', 'error')),
  provider_request_id text,
  safe_result         jsonb NOT NULL DEFAULT '{}',
  error_code          text,
  created_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX integration_action_runs_user_plugin_idx
  ON kdeck.integration_action_runs(user_id, plugin_id, created_at DESC);

CREATE FUNCTION kdeck.consume_integration_oauth_state(p_state_hash text)
RETURNS kdeck.integration_oauth_states
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row kdeck.integration_oauth_states;
BEGIN
  UPDATE kdeck.integration_oauth_states
  SET consumed_at = now()
  WHERE state_hash = p_state_hash
    AND expires_at > now()
    AND consumed_at IS NULL
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'invalid_or_expired_state';
  END IF;

  RETURN v_row;
END;
$$;

CREATE FUNCTION kdeck.claim_token_refresh_lock(
  p_user_id uuid,
  p_plugin_id uuid,
  p_lock_seconds int DEFAULT 30
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
DECLARE
  v_updated int;
BEGIN
  UPDATE kdeck.user_cloud_connection_tokens
  SET
    refresh_lock_until = now() + (p_lock_seconds || ' seconds')::interval,
    updated_at = now()
  WHERE user_id = p_user_id
    AND plugin_id = p_plugin_id
    AND (refresh_lock_until IS NULL OR refresh_lock_until < now());

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- Call from a trusted scheduler. Retries in the same month leave spent credits intact.
CREATE FUNCTION kdeck.reset_due_credits()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
SET timezone = 'UTC'
AS $$
DECLARE
  next_reset timestamptz := date_trunc('month', now()) + interval '1 month';
BEGIN
  UPDATE kdeck.licenses
  SET credits_used = 0, credits_reset_at = next_reset
  WHERE status = 'active' AND (credits_reset_at IS NULL OR credits_reset_at <= now());

  UPDATE kdeck.subscriptions
  SET credits_remaining = COALESCE(
        (SELECT NULLIF(value, '')::int FROM kdeck.platform_config WHERE key = 'ai_pro_monthly_credits'),
        500
      ),
      credits_reset_at = next_reset
  WHERE status = 'active' AND (credits_reset_at IS NULL OR credits_reset_at <= now());
END;
$$;

-- Only the migration owner can access this schema until explicit server grants are added.
REVOKE ALL ON ALL TABLES IN SCHEMA kdeck FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA kdeck FROM PUBLIC;
