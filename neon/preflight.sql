-- Run read-only against the Supabase source. Returns metadata and counts only.
-- Recheck before each copy, especially after periods of database inactivity.
SELECT
  current_setting('server_version') AS postgres_version,
  (SELECT array_agg(version ORDER BY version)
   FROM supabase_migrations.schema_migrations) AS applied_migrations,
  (SELECT jsonb_object_agg(tablename, rowsecurity)
   FROM pg_tables WHERE schemaname = 'public') AS table_rls,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public') AS policies,
  (SELECT count(*) FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    AND confrelid = 'auth.users'::regclass) AS user_foreign_keys,
  (SELECT array_agg(proname ORDER BY proname) FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace) AS routines,
  (SELECT jsonb_agg(jsonb_build_array(jobname, schedule, active) ORDER BY jobname)
    FROM cron.job) AS schedules,
  (SELECT count(*) FROM storage.buckets) AS storage_buckets,
  (SELECT count(*) FROM storage.objects) AS storage_objects,
  (SELECT count(*) FROM pg_publication_tables
   WHERE pubname = 'supabase_realtime') AS realtime_tables,
  (SELECT array_agg(DISTINCT provider) FROM auth.identities) AS identity_providers,
  (SELECT count(*) FROM auth.mfa_factors WHERE status = 'verified') AS verified_factors,
  (SELECT jsonb_build_object(
    'total', count(*),
    'confirmed', count(*) FILTER (WHERE email_confirmed_at IS NOT NULL),
    'anonymous', count(*) FILTER (WHERE is_anonymous),
    'admin', count(*) FILTER (WHERE raw_app_meta_data->>'role' = 'admin'),
    'owner', count(*) FILTER (WHERE raw_app_meta_data->>'role' = 'owner'),
    'banned', count(*) FILTER (WHERE banned_until > now()),
    'deleted', count(*) FILTER (WHERE deleted_at IS NOT NULL)
  ) FROM auth.users) AS accounts,
  jsonb_build_object(
    'licenses', (SELECT count(*) FROM public.licenses),
    'subscriptions', (SELECT count(*) FROM public.subscriptions),
    'ai_usage_log', (SELECT count(*) FROM public.ai_usage_log),
    'platform_config', (SELECT count(*) FROM public.platform_config),
    'packs', (SELECT count(*) FROM public.packs),
    'pack_tools', (SELECT count(*) FROM public.pack_tools),
    'integration_plugins', (SELECT count(*) FROM public.integration_plugins),
    'integration_tools', (SELECT count(*) FROM public.integration_tools),
    'user_plugin_installs', (SELECT count(*) FROM public.user_plugin_installs),
    'user_cloud_connections', (SELECT count(*) FROM public.user_cloud_connections),
    'user_device_connections', (SELECT count(*) FROM public.user_device_connections),
    'integration_oauth_states', (SELECT count(*) FROM public.integration_oauth_states),
    'user_cloud_connection_tokens', (SELECT count(*) FROM public.user_cloud_connection_tokens),
    'integration_action_runs', (SELECT count(*) FROM public.integration_action_runs)
  ) AS source_rows,
  (SELECT jsonb_build_object(
    'active', count(*),
    'device_bound', count(*) FILTER (WHERE device_fingerprint IS NOT NULL),
    'due_reset', count(*) FILTER (WHERE credits_reset_at IS NULL OR credits_reset_at <= now())
  ) FROM public.licenses WHERE status = 'active') AS license_checks,
  (SELECT jsonb_build_object(
    'active', count(*),
    'past_period_end', count(*) FILTER (WHERE current_period_end < now()),
    'missing_external_id', count(*) FILTER (WHERE paymob_subscription_id IS NULL),
    'missing_order_id', count(*) FILTER (WHERE paymob_order_id IS NULL),
    'due_reset', count(*) FILTER (WHERE credits_reset_at IS NULL OR credits_reset_at <= now())
  ) FROM public.subscriptions WHERE status = 'active') AS subscription_checks,
  (SELECT count(*) FROM public.integration_oauth_states
   WHERE expires_at > now() AND consumed_at IS NULL) AS pending_oauth,
  (SELECT count(*) FROM public.user_cloud_connection_tokens
   WHERE refresh_lock_until > now()) AS active_refresh_locks;
