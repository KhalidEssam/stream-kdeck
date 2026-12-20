import { playbackActions, playbackGrant } from '../../../../../packages/shared/src/oauth-endpoints';
import { sql } from '../../db';
import {
  CatalogPlugin,
  CatalogTool,
  getPluginById,
  getToolById,
  isPluginInstalled,
} from '../catalog';
import { getProvider } from '../oauth/providers';
import { getFreshAccessToken } from '../oauth/refresh';
import { twitchAdapter } from './providers/twitch';
import { githubAdapter } from './providers/github';
import { spotifyAdapter, SpotifyAuthorizationError } from './providers/spotify';

export interface CloudActionRequest {
  userId: string;
  pluginId: string;
  toolId: string;
  actionId: string;
  params: Record<string, unknown>;
  confirmed?: boolean;
}

export interface CloudActionResult {
  success: boolean;
  output?: string;
  error?: string;
}

interface CloudProviderAdapter {
  execute(input: {
    actionId: string;
    params: Record<string, unknown>;
    accessToken: string;
    providerAccountId?: string;
    plugin: CatalogPlugin;
    tool: CatalogTool;
  }): Promise<CloudActionResult & { providerRequestId?: string; safeResult?: Record<string, unknown> }>;
}

const PROVIDER_ADAPTERS: Record<string, CloudProviderAdapter | undefined> = {
  twitch: twitchAdapter,
  github: githubAdapter,
  spotify: spotifyAdapter,
};

export async function executeCloudAction(input: CloudActionRequest): Promise<CloudActionResult> {
  try {
    return await runCloudAction(input);
  } catch {
    console.error('[web] Cloud action failed');
    return { success: false, error: 'Cloud action failed' };
  }
}

async function runCloudAction(input: CloudActionRequest): Promise<CloudActionResult> {
  const plugin = await getPluginById(input.pluginId);
  const tool = await getToolById(input.pluginId, input.toolId);

  if (!plugin || plugin.status !== 'published' || plugin.connectorType !== 'oauth2' ||
      plugin.slug !== 'spotify' || !playbackActions.includes(input.actionId)) return { success: false, error: 'Plugin not found' };
  if (!(await isPluginInstalled(input.userId, plugin.id))) {
    return { success: false, error: 'Plugin is not installed' };
  }
  if (!tool || tool.actionId !== input.actionId) {
    return { success: false, error: 'Plugin tool not found' };
  }
  if (tool.executionMode !== 'cloud') {
    return { success: false, error: 'Plugin tool is not a cloud tool' };
  }
  if (tool.status !== 'published') {
    return { success: false, error: 'Plugin tool is not available' };
  }

  const validationError = validateParams(input.params, tool.paramsSchema);
  if (validationError) return { success: false, error: validationError };

  if (tool.requiresConfirmation && input.confirmed !== true) {
    return { success: false, error: 'Confirmation required' };
  }

  const provider = getProvider(plugin.slug);
  const token = await getFreshAccessToken({
    userId: input.userId,
    pluginId: plugin.id,
    provider,
  });
  if (token.provider !== provider.slug || !playbackGrant(token.scopes)) {
    return { success: false, error: 'Reconnect Spotify with playback permissions.' };
  }

  const adapter = PROVIDER_ADAPTERS[provider.slug];
  if (!adapter) {
    const result = { success: false, error: `Cloud provider adapter not implemented: ${provider.slug}` };
    await recordCloudActionRun(input.userId, plugin.id, tool.id, input.actionId, result);
    return result;
  }

  const result: CloudActionResult & { providerRequestId?: string; safeResult?: Record<string, unknown> } = await adapter.execute({
    actionId: input.actionId,
    params: input.params,
    accessToken: token.accessToken,
    providerAccountId: token.providerAccountId,
    plugin,
    tool,
  }).catch(async (error): Promise<CloudActionResult> => {
    if (error instanceof SpotifyAuthorizationError) {
      await sql`UPDATE kdeck.user_cloud_connections SET status='expired',updated_at=now()
        WHERE user_id=${input.userId} AND plugin_id=${plugin.id} AND status='connected'`;
      return { success: false, error: 'Reconnect Spotify to control playback.' };
    }
    return { success: false, error: 'Provider request failed' };
  });
  await recordCloudActionRun(input.userId, plugin.id, tool.id, input.actionId, result);
  return {
    success: result.success,
    output: result.output,
    error: result.error,
  };
}

async function recordCloudActionRun(
  userId: string,
  pluginId: string,
  toolId: string,
  actionId: string,
  result: CloudActionResult & { providerRequestId?: string; safeResult?: Record<string, unknown> },
): Promise<void> {
  await sql`INSERT INTO kdeck.integration_action_runs (user_id,plugin_id,tool_id,action_id,status,
    provider_request_id,safe_result,error_code) VALUES (${userId},${pluginId},${toolId},${actionId},
    ${result.success ? 'success' : 'error'},${result.providerRequestId},${result.safeResult ?? {}},
    ${result.success ? null : 'CLOUD_ACTION_FAILED'})`
    .catch(() => console.warn('[web] Failed to record cloud action run'));
}

function validateParams(params: Record<string, unknown>, schema: Record<string, unknown>): string | null {
  const required = Array.isArray(schema.required) ? schema.required : [];
  const properties = isRecord(schema.properties) ? schema.properties : undefined;

  for (const field of required) {
    if (typeof field !== 'string') continue;
    const value = params[field];
    if (value === undefined || value === null || value === '') {
      return `Missing required param: ${field}`;
    }
  }

  if (!properties) return null;

  for (const [field, rawPropSchema] of Object.entries(properties)) {
    if (!isRecord(rawPropSchema)) continue;
    const value = params[field];
    if (value === undefined || value === null || value === '') continue;

    const expectedType = typeof rawPropSchema.type === 'string' ? rawPropSchema.type : undefined;
    if (expectedType && !valueMatchesType(value, expectedType)) {
      return `Invalid type for param '${field}': expected ${expectedType}, got ${typeof value}`;
    }

    const allowedValues = Array.isArray(rawPropSchema.enum) ? rawPropSchema.enum : undefined;
    if (allowedValues && !allowedValues.includes(value)) {
      return `Invalid value for param '${field}': must be one of [${allowedValues.join(', ')}]`;
    }
  }

  return null;
}

function valueMatchesType(value: unknown, expectedType: string): boolean {
  if (typeof value === expectedType) return true;
  if (expectedType === 'number' && typeof value === 'string') return Number.isFinite(Number(value));
  if (expectedType === 'boolean' && typeof value === 'string') return value === 'true' || value === 'false';
  return false;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
