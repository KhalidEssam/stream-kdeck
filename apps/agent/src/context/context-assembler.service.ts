import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import type { AgentClient } from '../websocket/paired-client';
import { ToolContextRequirement, ContextProviderId } from '@control-surface/shared';
import { ContextRegistryService } from './context-registry.service';
import { ConsentStoreService } from './consent-store.service';
import { ConsentRequestService } from './consent-request.service';
import { ContextEvaluatorService } from './context-evaluator.service';

export class ContextAssemblyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ContextAssemblyError';
  }
}

const PROVIDER_LABELS: Record<ContextProviderId, string> = {
  user_input:      'User Intent',
  clipboard:       'Clipboard',
  active_window:   'Active Window',
  active_terminal: 'Terminal',
  project_files:   'Project Files',
  git:             'Git',
  media:           'Media',
  obs:             'OBS',
};

const DESTINATION = 'KDeck cloud and Google Gemini';

export function redactContext(text: string): string {
  return text
    .replace(/-----BEGIN [^\r\n]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\r\n]*PRIVATE KEY-----|$)/gi, '[redacted]')
    .replace(/(https?:\/\/|postgres(?:ql)?:\/\/)[^/\s@]+@/gi, '$1[redacted]@')
    .replace(/\b(?:bearer|basic)\s+\S+/gi, '[redacted]')
    .replace(/\b[\w-]*(?:password|passwd|secret|token|api[_-]?key|authorization|cookie)["']?\s*[:=]\s*[^\r\n]*/gi, '[redacted]')
    .replace(/\b(?:sk-[\w-]{16,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/g, '[redacted]')
    .replace(/^Project root: .*$/gm, 'Project root: [redacted]');
}

interface Operation {
  label: string;
  prompt: string;
  outputMode: string;
}

@Injectable()
export class ContextAssemblerService {
  constructor(
    private readonly contextRegistry: ContextRegistryService,
    private readonly consentStore: ConsentStoreService,
    private readonly consentRequest: ConsentRequestService,
    private readonly evaluator?: ContextEvaluatorService,
  ) {}

  async prepare(
    requirements: ToolContextRequirement[], client: AgentClient, packId: string, toolId: string,
    userIntent: string | undefined, packSlug: string | undefined, operation: Operation,
  ) {
    const generation = this.consentStore.generation;
    const assertCurrent = () => {
      if (generation !== this.consentStore.generation || client.readyState !== 1) {
        throw new ContextAssemblyError('Permission expired');
      }
    };
    const previews: string[] = [];
    const context = await this.assemble(requirements, client, packId, toolId, userIntent, packSlug, operation, previews);
    assertCurrent();
    const prompt = redactContext(operation.prompt);
    const result = await this.consentRequest.request(client, {
      packId, providerId: 'cloud', providerLabel: 'Send to Gemini?',
      reason: [
        'Send this instruction and the listed data to ' + DESTINATION + ' for ' + operation.label + '?',
        'Instruction · ' + prompt.slice(0, 160),
        ...(userIntent ? ['Your input · ' + Buffer.byteLength(redactContext(userIntent)) + ' bytes'] : []),
        ...previews,
        'Result goes to the ' + (operation.outputMode === 'viewer' ? 'phone viewer.' : 'desktop clipboard.'),
        'Only partial previews are shown. Automatic masking can miss secrets. Cancel if unsure.',
      ].join('\n\n'),
    }, true);
    assertCurrent();
    if (!result.granted || result.scope !== 'once') throw new ContextAssemblyError('Cloud send canceled');
    return { prompt, context, assertCurrent };
  }

  async assemble(
    requirements: ToolContextRequirement[],
    client: AgentClient,
    packId: string,
    toolId: string,
    userIntent?: string,
    packSlug?: string,
    operation: Operation = { label: toolId, prompt: '', outputMode: 'viewer' },
    previews: string[] = [],
  ): Promise<string> {
    const identity = client.identity;
    if (!identity?.accountId || !identity.phoneId || !identity.sessionId || !packId || !toolId) {
      throw new ContextAssemblyError('Reconnect a paired phone to use AI');
    }
    const generation = this.consentStore.generation;
    const assertCurrent = () => {
      if (client.readyState !== 1 || generation !== this.consentStore.generation) {
        throw new ContextAssemblyError('Permission expired');
      }
    };
    assertCurrent();
    const trustedSections: string[] = [];
    const supportingSections: string[] = [];

    for (const req of requirements) {
      if (req.provider === 'user_input') continue;

      const label = PROVIDER_LABELS[req.provider] ?? req.provider;

      const permission = {
        ...identity, accountId: identity.accountId, packId, toolId, providerId: req.provider,
        purposeHash: createHash('sha256').update(JSON.stringify([DESTINATION, operation, req])).digest('hex'),
      };
      if (!this.consentStore.isGranted(permission)) {
        const result = await this.consentRequest.request(client, {
          packId,
          providerId: req.provider,
          providerLabel: label,
          reason: [
            'Read ' + label + ' on the desktop for ' + operation.label + '? ' + req.reason,
            ...(req.provider === 'git' ? ['Includes Git status, recent commit summaries and the README.'] : []),
            ...(req.provider === 'project_files' ? ['Includes the README and project manifests.'] : []),
            'Instruction · ' + redactContext(operation.prompt).slice(0, 160),
            'Your phone will show a preview before you choose whether to send data to ' + DESTINATION + '.',
            'Saved read access applies to this phone and task. Review it in the desktop tray.',
          ].join('\n\n'),
        });

        assertCurrent();
        if (!result.granted) {
          if (req.required) throw new ContextAssemblyError(`${label} access denied by user`);
          continue;
        }

        if (result.scope && result.scope !== 'once') this.consentStore.grant(permission, result.scope);
      }

      let payload: Awaited<ReturnType<ContextRegistryService['read']>>;
      try {
        payload = await this.contextRegistry.read(req.provider, { toolId, packId });
      } catch {
        assertCurrent();
        if (req.required) throw new ContextAssemblyError(label + ' required but unavailable');
        continue;
      }
      assertCurrent();
      if (!payload.content) {
        if (req.required) throw new ContextAssemblyError(label + ' required but unavailable');
        continue;
      }

      let content = redactContext(payload.content);
      if (req.maxBytes && Buffer.byteLength(content, 'utf8') > req.maxBytes) {
        const buf = Buffer.from(content, 'utf8');
        let end = req.maxBytes;
        // Walk back to a valid UTF-8 character boundary
        while (end > 0 && (buf[end] & 0xc0) === 0x80) end--;
        content = buf.slice(0, end).toString('utf8') + '\n[truncated]';
      }

      if (!req.required && packSlug && this.evaluator) {
        const toolDomain = this.evaluator.domainForPackSlug(packSlug);
        if (toolDomain !== 'unknown') {
          const evalResult = this.evaluator.evaluate(content, toolDomain);
          if (evalResult.decision === 'rejected') {
            continue;
          }
        }
      }

      const sample = ['clipboard', 'project_files', 'git'].includes(req.provider)
        ? ' · ' + content.slice(0, 120) : '';
      previews.push(label + ' · ' + Buffer.byteLength(content) + ' bytes' + sample);
      const section = `### ${label}\n${content}`;
      if (req.required) {
        trustedSections.push(section);
      } else {
        supportingSections.push(section);
      }
    }

    const sections = [...trustedSections, ...supportingSections];
    if (!userIntent) return sections.join('\n\n');

    const parts = [`### User Intent\n${redactContext(userIntent)}`];
    if (sections.length) parts.push(sections.join('\n\n'));
    return parts.join('\n\n');
  }
}
