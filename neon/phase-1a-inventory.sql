-- Read-only. Set search_path to kdeck (Neon) or public (legacy Supabase)
-- inside a read-only transaction. Use a role with full visibility. No row samples.
WITH inventory AS (
  SELECT user_id, metadata <> '{}'::jsonb AS has_settings,
    EXISTS (
      SELECT FROM jsonb_path_query(metadata, 'strict $.** ? (@.type() == "object")') AS obj
      CROSS JOIN LATERAL jsonb_object_keys(obj) AS field
      WHERE field ~* '(pass(word|wd)?|secret|token|api[_-]?key|authorization|credential|cookie)'
    ) AS sensitive_key
  FROM user_device_connections
)
SELECT count(*)::int AS connections,
       count(*) FILTER (WHERE has_settings)::int AS with_settings,
       count(*) FILTER (WHERE sensitive_key)::int AS flagged_rows,
       count(DISTINCT user_id) FILTER (WHERE sensitive_key)::int AS flagged_accounts
FROM inventory;
