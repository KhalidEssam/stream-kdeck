import type { ButtonAction, IntegrationPlugin, Pack } from './schema';

// These capabilities stay off across all three clients until the privacy fixes ship.
// Remote catalogs, stored tiles and entitlement claims cannot enable them.
export const releaseFeatures = Object.freeze({ ai: false, obs: false });

export function isActionEnabled(action: ButtonAction): boolean {
  switch (action.kind) {
    case 'AI_CLIPBOARD':
      return releaseFeatures.ai;
    case 'INTEGRATION_ACTION':
      return releaseFeatures.obs || !action.actionId.startsWith('obs.');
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
  return releaseFeatures.obs || (plugin.slug !== 'obs' && plugin.connectorType !== 'local-websocket');
}
