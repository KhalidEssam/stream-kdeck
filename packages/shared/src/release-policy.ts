import { oauthEndpoints, playbackActions } from './oauth-endpoints';
import type { ButtonAction, IntegrationPlugin, Pack } from './schema';

// These capabilities stay off across all three clients until the privacy fixes ship.
// Remote catalogs, stored tiles and entitlement claims cannot enable them.
export const releaseFeatures = Object.freeze({ ai: false, obs: false });

export function isActionEnabled(action: ButtonAction): boolean {
  switch (action.kind) {
    case 'AI_CLIPBOARD':
      return releaseFeatures.ai;
    case 'INTEGRATION_ACTION':
      return enabledTool(action.actionId);
    case 'WORKFLOW':
      // Reject the entire workflow before any earlier steps can run.
      return Array.isArray(action.steps) && action.steps.every(({ action: step }) =>
        isWorkflowStepEnabled(step));
    default:
      return true;
  }
}

function isWorkflowStepEnabled(action: ButtonAction): boolean {
  return action.kind !== 'WORKFLOW' && isActionEnabled(action);
}

export function visiblePacks(packs: Pack[]): Pack[] {
  if (releaseFeatures.ai) return packs;
  return packs.map(pack => ({ ...pack, tools: pack.tools.filter(tool => tool.kind === 'command') }))
    .filter(pack => pack.tools.length > 0);
}

export function isPluginEnabled(plugin: Pick<IntegrationPlugin, 'slug' | 'connectorType'>): boolean {
  if (plugin.connectorType === 'oauth2' || Object.prototype.hasOwnProperty.call(oauthEndpoints, plugin.slug)) {
    return plugin.slug === 'spotify';
  }
  return releaseFeatures.obs || (plugin.slug !== 'obs' && plugin.connectorType !== 'local-websocket');
}

function enabledTool(actionId: string) {
  const provider = actionId.split('.')[0];
  if (provider === 'obs') return releaseFeatures.obs;
  if (Object.prototype.hasOwnProperty.call(oauthEndpoints, provider)) return playbackActions.includes(actionId);
  return true;
}

export function visiblePlugins(plugins: IntegrationPlugin[]) {
  return plugins.filter(isPluginEnabled).map(plugin => {
    if (!plugin.tools) return plugin;
    return { ...plugin, tools: plugin.tools.filter(tool =>
      plugin.connectorType === 'oauth2' || tool.executionMode === 'cloud'
        ? plugin.slug === 'spotify' && playbackActions.includes(tool.actionId)
        : enabledTool(tool.actionId)) };
  });
}
