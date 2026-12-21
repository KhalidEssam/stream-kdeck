import { verifyTicket } from './lib/remote.ts';

const denied = (status = 403) => new Response(null, { status });
const SESSION_MS = 30 * 60_000;
const CONNECT_TIMEOUT_MS = 12_000;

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
    // Cloudflare can retain CLOSING sockets in getWebSockets(). Only live
    // endpoints own a slot. A fresh desktop grant can also replace a stranded
    // waiting socket after the agent's upgrade timeout, never a live pair.
    const agent = this.active('agent');
    const phone = this.active('phone');
    if (phone) {
      if (role === 'phone' || agent) return denied(409);
      phone.close(4000, 'Desktop disconnected');
    }
    if (role === 'agent' && agent) {
      const { opened, connected } = agent.deserializeAttachment();
      if (!connected && opened != null && opened + CONNECT_TIMEOUT_MS > Date.now()) return denied(409);
      agent.close(4000, 'Desktop reconnected');
    }
    if (role === 'phone' && (!agent || agent.deserializeAttachment().connected)) {
      return denied(404);
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server, [role]);
    const opened = Date.now();
    const until = opened + (role === 'phone' ? SESSION_MS : 60 * 60_000);
    const session = role === 'phone' ? ticket : null;
    server.serializeAttachment({ role, connected: role === 'phone', until, opened, session });
    if (role === 'phone') {
      agent.serializeAttachment({ role: 'agent', connected: true, until, session });
      agent.send('KDECK_REMOTE_READY');
    }
    await Promise.all([storage.put('used', [...used, { ticket, expires }]), storage.setAlarm(until)]);
    return new Response(null, { status: 101, webSocket: client });
  }

  active(role) {
    return this.state.getWebSockets(role).find(s =>
      s.readyState === 1 && s.deserializeAttachment().until > Date.now());
  }

  webSocketMessage(socket, data) {
    const { role, connected, until, session } = socket.deserializeAttachment();
    if (socket.readyState !== 1) return;
    const now = Date.now();
    const rate = this.rates.get(socket) ?? { start: now, count: 0, bytes: 0 };
    if (now - rate.start >= 1000) Object.assign(rate, { start: now, count: 0, bytes: 0 });
    this.rates.set(socket, rate);
    // Pairing JSON and sealed records are ASCII. Media always travels via WebRTC.
    if (!connected || now >= until || typeof data !== 'string' || !data || data.length > 2 * 1024 * 1024 ||
        data.startsWith('KDECK_') || ++rate.count > 240 || (rate.bytes += data.length) > 4 * 1024 * 1024) {
      return this.closePair(socket);
    }
    const other = this.active(role === 'phone' ? 'agent' : 'phone');
    if (!other || other.deserializeAttachment().session !== session) return this.closePair(socket);
    try { other.send(data); } catch { this.closePair(socket); }
  }

  closePair(socket) {
    const { connected, session } = socket.deserializeAttachment();
    if (socket.readyState === 1) socket.close(4000, 'Remote session ended');
    if (!connected) return;
    for (const peer of this.state.getWebSockets()) {
      const meta = peer.deserializeAttachment();
      if (peer.readyState === 1 && meta.connected && meta.session === session) {
        peer.close(4000, 'Remote session ended');
      }
    }
  }

  webSocketClose(socket) { this.closePair(socket); }
  webSocketError(socket) { this.closePair(socket); }
  async alarm() {
    const sockets = this.state.getWebSockets();
    const now = Date.now();
    for (const socket of sockets) {
      if (socket.readyState === 1 && socket.deserializeAttachment().until <= now) this.closePair(socket);
    }
    if (sockets.some(s => s.readyState === 1 && s.deserializeAttachment().until > now)) return;
    await this.state.storage.delete('used');
  }
}
