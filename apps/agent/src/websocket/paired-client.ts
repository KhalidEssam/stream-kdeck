import { WebSocket } from 'ws';
import { PairedChannel } from '@control-surface/shared';

export interface AgentClient {
  readonly readyState: number;
  send(message: string): void;
}

export class PairedClient implements AgentClient {
  constructor(private socket: WebSocket, private channel: PairedChannel) {}

  get readyState() { return this.socket.readyState; }

  send(message: string) {
    if (this.readyState === WebSocket.OPEN) this.socket.send(this.channel.seal(message));
  }

  close() { this.socket.terminate(); }
}
