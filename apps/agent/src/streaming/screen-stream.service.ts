import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { liveIceServers, TurnCredentials, LiveCommand, LiveDisplay, LiveEvent, LivePointer } from '@control-surface/shared';
import { BrowserWindow, desktopCapturer, screen } from 'electron';
import path from 'node:path';
import { MouseService } from '../mouse/mouse.service';
import { AgentClient } from '../websocket/paired-client';
import { PairingService } from '../websocket/pairing.service';

type Session = {
  client: AgentClient;
  id: string;
  displayId: string;
  nextDisplayId?: string;
  displays: Electron.Display[];
  follow?: { enabled: boolean };
  trackCursor: boolean;
  cursorTimer?: NodeJS.Timeout;
  dragging: boolean;
  window: BrowserWindow;
  state: 'starting' | 'offered' | 'answered' | 'connected';
  deadline: NodeJS.Timeout;
  heartbeat?: NodeJS.Timeout;
};

function send(client: AgentClient, event: LiveEvent) {
  client.send(JSON.stringify(event));
}

@Injectable()
export class ScreenStreamService implements OnModuleDestroy {
  private current?: Session;
  private locked = false;
  disabled = false;
  fetchRelay?: () => Promise<{ relay: TurnCredentials | null }>;
  onChange?: () => void;
  constructor(private pairing: PairingService, private readonly mouse: MouseService) {}

  get active() { return !!this.current; }

  setLocked(locked: boolean) {
    this.locked = locked;
    if (locked) this.stop('Desktop locked');
  }

  disconnect(client: AgentClient) {
    if (this.current?.client === client) this.stop('Disconnected');
  }

  onModuleDestroy() { this.stop(); }

  stop(reason = 'Sharing stopped') {
    const s = this.current;
    if (!s) return;
    this.current = undefined;
    this.releasePointer(s);
    clearTimeout(s.deadline);
    clearTimeout(s.heartbeat);
    clearInterval(s.cursorTimer);
    if (!s.window.isDestroyed()) {
      s.window.webContents.session.setDisplayMediaRequestHandler(null);
      s.window.destroy();
    }
    this.onChange?.();
    send(s.client, { type: 'LIVE_ENDED', session: s.id, reason });
  }

  handle(client: AgentClient, msg: LiveCommand) {
    if (typeof msg.session !== 'string' || !/^[a-f0-9-]{16,48}$/.test(msg.session)) return;
    if (msg.type === 'LIVE_START') {
      if (this.current || this.disabled || this.locked || this.pairing.pairing) {
        send(client, { type: 'LIVE_ENDED', session: msg.session, reason: 'Desktop busy or locked' });
        return;
      }
      void this.start(client, msg.session, msg.displayId, msg.followCursor).catch(() => {
        if (this.current?.client === client && this.current.id === msg.session) {
          this.stop('Check desktop screen recording permissions');
        } else if (!this.current) {
          send(client, { type: 'LIVE_ENDED', session: msg.session, reason: 'Screen unavailable' });
        }
      });
      return;
    }
    const s = this.current;
    if (!s || client !== s.client || msg.session !== s.id) return;
    if (msg.type === 'LIVE_TRACK_CURSOR') {
      if (typeof msg.enabled !== 'boolean' || s.trackCursor === msg.enabled) return;
      // The phone can receive its first frame before the renderer reports connected.
      s.trackCursor = msg.enabled;
      if (s.state === 'connected') this.watchCursor(s);
      return;
    }
    if (msg.type === 'LIVE_FOLLOW' && s.follow && s.state === 'connected' && typeof msg.enabled === 'boolean') {
      s.follow.enabled = msg.enabled;
      this.watchCursor(s);
      this.reportDisplay(s);
      return;
    }
    if (msg.type === 'LIVE_POINTER' && s.state === 'connected') {
      // A gesture begun on the previous image must never click on its replacement.
      if (s.nextDisplayId || (s.follow && msg.displayId !== s.displayId)) return;
      try {
        this.pointer(s, msg);
      } catch {
        this.releasePointer(s);
        console.warn('[agent] Direct touch failed');
      }
      return;
    }
    if (msg.type === 'LIVE_STOP') this.stop();
    if (msg.type === 'LIVE_KEEPALIVE') this.refresh(s);
    if (msg.type === 'LIVE_ANSWER' && s.state === 'offered') {
      if (typeof msg.sdp !== 'string' || !msg.sdp.startsWith('v=0') || msg.sdp.length > 65536) {
        return this.stop('Invalid video response');
      }
      s.state = 'answered';
      s.window.webContents.send('live:answer', msg.sdp);
    }
  }

  private releasePointer(s: Session) {
    if (!s.dragging) return;
    s.dragging = false;
    void this.mouse.clickMouse('left', 'up').catch(() => console.warn('[agent] Cannot release direct touch'));
  }

  private pointer(s: Session, msg: LivePointer) {
    if (msg.action === 'up') return this.releasePointer(s);
    if (!['move', 'click', 'right', 'down'].includes(msg.action)) return;
    if (s.dragging && msg.action !== 'move') return;
    // Only the active capture chooses the display. Never click at the old
    // cursor position if the display disappeared or the point is invalid.
    if (!this.mouse.moveToPreviewPoint(s.displayId, msg.x, msg.y) || msg.action === 'move') return;
    s.dragging = msg.action === 'down';
    void this.mouse.clickMouse(msg.action === 'right' ? 'right' : 'left', s.dragging ? 'down' : 'click')
      .catch(() => {
        this.releasePointer(s);
        console.warn('[agent] Direct touch click failed');
      });
  }

  private refresh(s: Session) {
    clearTimeout(s.heartbeat);
    s.heartbeat = setTimeout(() => this.stop('Phone disconnected'), 12_000);
  }

  private reportDisplay(s: Session) {
    if (s.follow) send(s.client, {
      type: 'LIVE_DISPLAY', session: s.id, displayId: s.displayId, followCursor: s.follow.enabled,
    });
  }

  private watchCursor(s: Session) {
    const follow = s.follow;
    clearInterval(s.cursorTimer);
    if (this.current !== s || (!follow?.enabled && !s.trackCursor)) return;
    let candidate: string | undefined;
    let last: Electron.Point | undefined;
    s.cursorTimer = setInterval(() => {
      if (this.current !== s || s.nextDisplayId || s.dragging) {
        candidate = undefined;
        return;
      }
      // Both cursor and bounds are in desktop DIP, including negative origins.
      // Require two samples inside a mapped display to filter edge jitter.
      let point: Electron.Point;
      try {
        point = screen.getCursorScreenPoint();
      } catch {
        if (follow) follow.enabled = false;
        clearInterval(s.cursorTimer);
        this.reportDisplay(s);
        return;
      }
      const { x, y } = point;
      const target = s.displays.find(({ bounds: b }) =>
        x >= b.x && x < b.x + b.width && y >= b.y && y < b.y + b.height);
      const id = target && String(target.id);
      // Never send coordinates from a monitor outside the active capture.
      if (!target || id !== s.displayId) last = undefined;
      else if (s.trackCursor && (last?.x !== x || last.y !== y)) {
        const b = target.bounds;
        send(s.client, {
          type: 'LIVE_CURSOR', session: s.id, displayId: s.displayId,
          x: (x - b.x) / Math.max(1, b.width - 1),
          y: (y - b.y) / Math.max(1, b.height - 1),
        });
        last = point;
      }
      if (follow?.enabled && id && id !== s.displayId && id === candidate) {
        candidate = undefined;
        void this.switchCapture(s, id);
      } else candidate = id;
    }, s.trackCursor ? 33 : 60);
  }

  private async switchCapture(s: Session, id: string) {
    s.nextDisplayId = id;
    s.deadline = setTimeout(() => {
      if (this.current === s) this.stop('Display switch timed out');
    }, 8000);
    try {
      await s.window.webContents.executeJavaScript('switchLiveDisplay()', true);
      s.displayId = id;
    } catch {
      // A rejected replacement leaves the original video track intact.
      if (s.follow) s.follow.enabled = false;
      this.watchCursor(s);
    } finally {
      clearTimeout(s.deadline);
      s.nextDisplayId = undefined;
    }
    if (this.current === s) this.reportDisplay(s);
  }

  private async start(client: AgentClient, id: string, requested?: string, followCursor?: boolean) {
    const primary = String(screen.getPrimaryDisplay().id);
    const displayId = requested === undefined ? primary : requested;
    const screens = screen.getAllDisplays();
    if (!screens.some(d => String(d.id) === displayId)) {
      send(client, { type: 'LIVE_ENDED', session: id, reason: 'Display unavailable. Restart Live.' });
      return;
    }

    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: 'kdeck-live', preload: path.join(__dirname, 'live-preload.js'),
        contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false,
      },
    });
    const s: Session = {
      client, window: win, id, displayId, displays: [], trackCursor: false, dragging: false, state: 'starting',
      deadline: setTimeout(() => this.stop('Video connection timed out'), 20_000),
    };
    this.current = s;
    this.refresh(s);
    this.onChange?.();
    const fail = () => { if (this.current === s) this.stop('Screen sharing ended'); };
    const web = win.webContents;
    win.once('closed', fail);
    web.once('render-process-gone', fail);
    web.setWindowOpenHandler(() => ({ action: 'deny' }));
    web.on('will-navigate', e => e.preventDefault());
    web.ipc.on('live:status', (_e, status: string) => {
      if (this.current !== s) return;
      if (status === 'connected') {
        if (s.state !== 'answered') return;
        s.state = 'connected';
        clearTimeout(s.deadline);
        // The phone supplies a display ID only for an explicit monitor switch.
        if (requested !== undefined) {
          try {
            this.mouse.moveToDisplay(displayId);
          } catch (error) {
            console.warn('[agent] Could not move the cursor to the shared display');
          }
        }
        this.watchCursor(s);
      } else fail();
    });
    let relay: TurnCredentials | null | undefined;
    if (client.identity?.remote) {
      try {
        relay = (await this.fetchRelay?.())?.relay;
        if (relay === undefined) throw new Error();
        const servers = liveIceServers(relay);
        web.ipc.handle('live:ice', event => {
          if (this.current !== s || event.senderFrame !== web.mainFrame) throw new Error('Invalid capture');
          return servers;
        });
      } catch {
        if (this.current === s) this.stop('Remote video unavailable. Check relay settings.');
        return;
      }
      if (this.current !== s) return;
    }
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    if (this.current !== s) return;
    // Only offer monitors we can map to a unique video source. Some single-screen
    // platforms omit display_id, but array order is never reliable across monitors.
    const sourceFor = (key: string) => {
      if (screens.length === 1 && sources.length === 1 && !sources[0].display_id) return sources[0];
      const matches = sources.filter(item => item.display_id === key);
      return matches.length === 1 ? matches[0] : undefined;
    };
    if (!sourceFor(displayId)) return this.stop('Cannot identify the selected display');
    const mapped = screens.filter(d => sourceFor(String(d.id)));
    s.displays = mapped;
    if (mapped.length > 1 && typeof followCursor === 'boolean') {
      s.follow = { enabled: followCursor };
    }
    const displays: LiveDisplay[] = mapped.map(d => ({
      id: String(d.id), label: d.label, primary: String(d.id) === primary,
      width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor),
    })).sort((a, b) => Number(b.primary) - Number(a.primary));
    web.ipc.once('live:offer', (_e, sdp: string) => {
      if (this.current !== s) return;
      s.state = 'offered';
      send(client, { type: 'LIVE_OFFER', session: id, sdp, relay, displayId, displays, directTouch: true, trackCursor: true,
        followCursor: s.follow?.enabled });
    });
    web.session.setDisplayMediaRequestHandler((request, respond) => {
      const target = s.nextDisplayId ?? s.displayId;
      const source = sourceFor(target);
      if (this.current !== s || !source || request.frame !== web.mainFrame || !request.videoRequested ||
          request.audioRequested || !screen.getAllDisplays().some(d => String(d.id) === target) ||
          String(screen.getPrimaryDisplay().id) !== primary) return respond({});
      respond({ video: source });
    });
    await win.loadFile(path.join(__dirname, '../../assets/live.html'));
    if (this.current !== s) return;
    await web.executeJavaScript(relay === undefined ? 'startLive()' : 'startLive(true)', true);
  }
}
