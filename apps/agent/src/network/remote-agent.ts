import WebSocket from 'ws';
import { apiUrl, BackendError } from '../backend';
import type { LicenseService } from '../license/license.service';
import type { PairingService } from '../websocket/pairing.service';

type Status = 'off' | 'connecting' | 'ready' | 'connected' | 'retrying' | 'unavailable';

// All sockets are outbound. A room gets a fresh ticket and paired handshake
// after each disconnect. No inbound listener or NAT port mapping is created.
export class RemoteAgent {
  status: Status = 'off';
  private owner?: string;
  private socket?: WebSocket;
  private retry?: NodeJS.Timeout;
  private generation = 0;
  private delay = 2000;

  constructor(
    private readonly license: LicenseService,
    private readonly pairing: PairingService,
    private readonly accept: (socket: WebSocket, allowed: () => boolean) => void,
    private readonly changed: () => void,
  ) {}

  get enabled() { return !!this.owner; }
  get available() {
    return !!this.license.canControl() && this.pairing.hasAccountPhone(this.license.getUserId());
  }

  private update(status: Status) {
    this.status = status;
    this.changed();
  }

  stop(status: 'off' | 'unavailable' = 'off') {
    this.generation++;
    this.owner = undefined;
    clearTimeout(this.retry);
    this.socket?.terminate();
    this.socket = undefined;
    this.update(status);
  }

  check() {
    if (this.owner && (!this.available || this.license.getUserId() !== this.owner)) this.stop();
  }

  start() {
    if (this.enabled || !this.available) return;
    this.owner = this.license.getUserId() ?? undefined;
    this.delay = 2000;
    void this.connect(++this.generation);
  }

  private async connect(generation: number) {
    const valid = () => this.generation === generation && this.enabled &&
      this.license.getUserId() === this.owner && this.license.canControl();
    const retry = () => {
      if (generation !== this.generation) return;
      if (!valid()) return this.stop();
      this.update('retrying');
      this.retry = setTimeout(() => void this.connect(generation), this.delay + Math.random() * 1000);
      this.delay = Math.min(60_000, this.delay * 2);
    };
    const base = apiUrl();
    if (!base || !/^https:\/\/[\w.-]+(:\d+)?$/.test(base)) return this.stop('unavailable');
    this.update('connecting');
    try {
      const { ticket } = await this.license.remoteTicket(this.pairing.desktopId);
      if (!valid()) return;
      const socket = this.socket = new WebSocket(base.replace('https:', 'wss:') + '/api/remote/socket', {
        headers: { Authorization: 'Bearer ' + ticket }, handshakeTimeout: 12000,
        maxPayload: 2 * 1024 * 1024, perMessageDeflate: false, followRedirects: false,
      });
      let alive = true;
      const heartbeat = setInterval(() => {
        if (!alive || !valid()) return socket.terminate();
        alive = false;
        if (socket.readyState === WebSocket.OPEN) socket.ping();
      }, 25000);
      socket.on('pong', () => { alive = true; });
      socket.on('error', () => socket.terminate());
      socket.once('close', () => {
        clearInterval(heartbeat);
        if (this.socket !== socket) return;
        this.socket = undefined;
        retry();
      });
      socket.once('open', () => {
        if (!valid()) return socket.terminate();
        this.delay = 2000;
        this.update('ready');
      });
      socket.once('message', (data, binary) => {
        if (binary || data.toString() !== 'KDECK_REMOTE_READY' || !valid()) return socket.terminate();
        this.update('connected');
        this.accept(socket, () => valid() && socket === this.socket && socket.readyState === WebSocket.OPEN);
      });
    } catch (error) {
      if (generation !== this.generation) return;
      if (error instanceof BackendError && [401, 403, 404, 503].includes(error.status)) return this.stop('unavailable');
      retry();
    }
  }
}
