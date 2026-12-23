-- The provisioning command creates the login with a generated password.
-- Schema ownership and staff role changes stay with the migration owner.
GRANT USAGE ON SCHEMA kdeck TO kdeck_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA kdeck TO kdeck_runtime;
GRANT INSERT (license_id,reason), UPDATE (status,reviewed_by,resolved_at)
  ON kdeck.license_transfers TO kdeck_runtime;
GRANT INSERT (id), UPDATE (auth_subject) ON kdeck.accounts TO kdeck_runtime;
GRANT INSERT (id,email,password_hash), UPDATE (password_hash,last_sign_in_at,deleted_at)
  ON kdeck.identities TO kdeck_runtime;
GRANT INSERT, UPDATE, DELETE ON kdeck.sessions,kdeck.challenges,kdeck.attempts,
  kdeck.user_cloud_connection_tokens TO kdeck_runtime;
GRANT INSERT, UPDATE ON kdeck.integration_oauth_states,kdeck.licenses,kdeck.subscriptions,
  kdeck.platform_config,kdeck.user_cloud_connections,kdeck.user_device_connections,
  kdeck.user_plugin_installs TO kdeck_runtime;
GRANT INSERT ON kdeck.integration_action_runs,kdeck.ai_usage_log TO kdeck_runtime;
GRANT EXECUTE ON FUNCTION kdeck.reset_due_credits(),kdeck.consume_integration_oauth_state(text),
  kdeck.claim_token_refresh_lock(uuid,uuid,int) TO kdeck_runtime;

GRANT INSERT, UPDATE, DELETE ON kdeck.device_erasure,kdeck.deletions,kdeck.deletion_codes,kdeck.checkout_orders,
  kdeck.subscription_checks,kdeck.billing_receipts TO kdeck_runtime;
GRANT DELETE ON kdeck.integration_oauth_states TO kdeck_runtime;
GRANT EXECUTE ON FUNCTION kdeck.request_deletion(text,uuid),kdeck.finish_deletion(uuid,uuid) TO kdeck_runtime;
