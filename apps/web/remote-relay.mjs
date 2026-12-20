import { verifyTicket } from './lib/remote.ts';

const denied = (status = 403) => new Response(null, { status });
const SESSION_MS = 30 * 60_000;

export async function upgradeRemote(request, env) {
  const url = new URL(request.url);
  if (env.KDECK_REMOTE_ENABLED !== 'true' || !env.REMOTE_ROOMS) return denied(404);
  if (url.protocol !== 'https:' || url.search || request.method !== 'GET' ||
      request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return denied(400);
  const token = request.headers.get('Authorization')?.match(/^Bearer ([\w.-]{1,2048})$/)?.[1];
  if (!token) return denied(401);
  let grant;
  try { grant = await verifyTicket(token, env.KDECK_REMOTE_SECRET); }
  catch { return denied(401); }
  const rooms = env.REMOTE_ROOMS;
  const room = rooms.get(rooms.idFromName(grant.room));
  // Construct fresh headers. No client-supplied role, cookies or bearer enter the room.
  return room.fetch('https://room.invalid/', { headers: {
    Upgrade: 'websocket', role: grant.role, ticket: grant.jti, expires: String(grant.expires),
  } });
}

export class RemoteRoom {
  constructor(state) {
    this.state = state;
    this.rates = new WeakMap();
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('KDECK_PING', 'KDECK_PONG'));
  }

  async fetch(request) {
    const role = request.headers.get('role');
    const ticket = request.headers.get('ticket');
    const expires = Number(request.headers.get('expires'));
    if (!ticket || (role !== 'phone' && role !== 'agent')) return denied();
    const storage = this.state.storage;
    const used = (await storage.get('used') ?? []).filter(item => item.expires > Date.now());
    if (!(expires > Date.now()) || used.some(item => item.ticket === ticket)) return denied();
    if (this.state.getWebSockets(role).length) return denied(409);
    const agent = this.state.getWebSockets('agent')[0];
    if (role === 'phone' && (!agent || agent.readyState !== 1 || agent.deserializeAttachment().connected)) {
      return denied(404);
    }
    if (role === 'agent' && this.state.getWebSockets('phone').length) return denied(409);

    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server, [role]);
    const until = Date.now() + (agent ? SESSION_MS : 60 * 60_000);
    server.serializeAttachment({ role, connected: !!agent, until });
    if (agent) {
      agent.serializeAttachment({ role: 'agent', connected: true, until });
      agent.send('KDECK_REMOTE_READY');
    }
    await Promise.all([storage.put('used', [...used, { ticket, expires }]), storage.setAlarm(until)]);
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(socket, data) {
    const { role, connected, until } = socket.deserializeAttachment();
    const now = Date.now();
    const rate = this.rates.get(socket) ?? { start: now, count: 0, bytes: 0 };
    if (now - rate.start >= 1000) Object.assign(rate, { start: now, count: 0, bytes: 0 });
    this.rates.set(socket, rate);
    // Pairing JSON and sealed records are ASCII. Media always travels via WebRTC.
    if (!connected || now >= until || typeof data !== 'string' || !data || data.length > 2 * 1024 * 1024 ||
        data.startsWith('KDECK_') || ++rate.count > 240 || (rate.bytes += data.length) > 4 * 1024 * 1024) {
      return this.closeRoom();
    }
    const other = this.state.getWebSockets(role === 'phone' ? 'agent' : 'phone')[0];
    if (other?.readyState !== 1 || socket.readyState !== 1) return this.closeRoom();
    try { other.send(data); } catch { this.closeRoom(); }
  }

  closeRoom() {
    for (const socket of this.state.getWebSockets()) {
      if (socket.readyState === 1) socket.close(4000, 'Remote session ended');
    }
  }

  webSocketClose(socket) {
    if (socket.deserializeAttachment()?.connected) this.closeRoom();
  }
  webSocketError() { this.closeRoom(); }
  async alarm() {
    const sockets = this.state.getWebSockets();
    if (sockets.some(s => s.deserializeAttachment().until > Date.now())) return;
    this.closeRoom();
    await this.state.storage.delete('used');
  }
}
