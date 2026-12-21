import { WebSocket } from 'ws';
import { PairedChannel } from '@control-surface/shared';

export interface PairedIdentity {
  readonly remote?: boolean;
  readonly accountId: string | null;
  readonly phoneId: string;
  readonly sessionId: string;
}

export interface AgentClient {
  readonly identity?: PairedIdentity;
  readonly readyState: number;
  send(message: string): void;
}

export class PairedClient implements AgentClient {
  constructor(private socket: WebSocket, private channel: PairedChannel, readonly identity: PairedIdentity) {}

  get readyState() { return this.socket.readyState; }

  send(message: string) {
    if (this.readyState === WebSocket.OPEN) this.socket.send(this.channel.seal(message));
  }

  close() { this.socket.terminate(); }
}
