import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type { AgentClient } from '../websocket/paired-client';
import type { ConsentScope, ContextPermissionRequestMessage } from '@control-surface/shared';

type Decision = { granted: boolean; scope?: ConsentScope };
type Request = Pick<ContextPermissionRequestMessage, 'packId' | 'providerId' | 'providerLabel' | 'reason'>;

@Injectable()
export class ConsentRequestService {
  private readonly pending = new Map<string, {
    client: AgentClient;
    finish: (granted: boolean, scope?: ConsentScope) => void;
  }>();

  handleResponse(client: AgentClient, id: string, granted: boolean, scope?: ConsentScope): void {
    const entry = this.pending.get(id);
    if (entry?.client === client) entry.finish(granted, scope);
  }

  cancelForClient(client: AgentClient): void {
    for (const entry of this.pending.values()) {
      if (entry.client === client) entry.finish(false);
    }
  }

  async request(client: AgentClient, params: Request, onceOnly = false): Promise<Decision> {
    if (client.readyState !== 1) return { granted: false };
    const requestId = randomUUID();
    const msg: ContextPermissionRequestMessage = {
      type: 'CONTEXT_PERMISSION_REQUEST', requestId, ...params,
      scopeOptions: onceOnly ? ['once'] : ['once', 'session', 'permanent'],
    };
    return new Promise(resolve => {
      const expires = Date.now() + 60_000;
      const timer = setTimeout(() => finish(false), 60_000);
      const finish = (granted: boolean, scope?: ConsentScope) => {
        clearTimeout(timer);
        this.pending.delete(requestId);
        resolve(granted === true && client.readyState === 1 && Date.now() < expires &&
          scope && msg.scopeOptions.includes(scope) ? { granted: true, scope } : { granted: false });
      };
      this.pending.set(requestId, { client, finish });
      try { client.send(JSON.stringify(msg)); }
      catch { finish(false); }
    });
  }
}
