import { sql } from '../db';

export interface CatalogPlugin {
  id: string;
  slug: string;
  connectorType: string | null;
  requiresConnector: boolean;
  status: string;
}

export interface CatalogTool {
  id: string;
  pluginId: string;
  actionId: string;
  executionMode: string;
  paramsSchema: Record<string, unknown>;
  requiresConfirmation: boolean;
  status: string;
}

interface RawPlugin {
  id: string;
  slug: string;
  connector_type: string | null;
  requires_connector: boolean;
  status: string;
}

interface RawTool {
  id: string;
  plugin_id: string;
  action_id: string;
  execution_mode: string;
  params_schema: Record<string, unknown> | null;
  requires_confirmation: boolean;
  status: string;
}

export async function getPluginBySlug(slug: string): Promise<CatalogPlugin | null> {
  const [data] = await sql`SELECT * FROM kdeck.integration_plugins WHERE slug = ${slug}`;

  if (!data) return null;
  return mapPlugin(data as RawPlugin);
}

export async function getPluginById(pluginId: string): Promise<CatalogPlugin | null> {
  const [data] = await sql`SELECT * FROM kdeck.integration_plugins WHERE id = ${pluginId}`;

  if (!data) return null;
  return mapPlugin(data as RawPlugin);
}

export async function getToolByActionId(pluginId: string, actionId: string): Promise<CatalogTool | null> {
  const [data] = await sql`SELECT * FROM kdeck.integration_tools WHERE plugin_id = ${pluginId} AND action_id = ${actionId}`;

  if (!data) return null;
  return mapTool(data as RawTool);
}

export async function getToolById(pluginId: string, toolId: string): Promise<CatalogTool | null> {
  const [data] = await sql`SELECT * FROM kdeck.integration_tools WHERE plugin_id = ${pluginId} AND id = ${toolId}`;

  if (!data) return null;
  return mapTool(data as RawTool);
}

export async function isPluginInstalled(userId: string, pluginId: string): Promise<boolean> {
  const [data] = await sql`SELECT * FROM kdeck.user_plugin_installs WHERE user_id = ${userId} AND plugin_id = ${pluginId} AND status = 'installed' AND deleted_at IS NULL`;

  return !!data;
}

function mapPlugin(raw: RawPlugin): CatalogPlugin {
  return {
    id: raw.id,
    slug: raw.slug,
    connectorType: raw.connector_type,
    requiresConnector: raw.requires_connector,
    status: raw.status,
  };
}

function mapTool(raw: RawTool): CatalogTool {
  return {
    id: raw.id,
    pluginId: raw.plugin_id,
    actionId: raw.action_id,
    executionMode: raw.execution_mode,
    paramsSchema: raw.params_schema ?? {},
    requiresConfirmation: raw.requires_confirmation,
    status: raw.status,
  };
}
