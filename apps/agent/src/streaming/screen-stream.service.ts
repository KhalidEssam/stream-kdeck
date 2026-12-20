import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { LiveCommand, LiveDisplay, LiveEvent, LivePointer } from '@control-surface/shared';
import { BrowserWindow, desktopCapturer, screen } from 'electron';
import path from 'node:path';
import { MouseService } from '../mouse/mouse.service';
import { AgentClient } from '../websocket/paired-client';
import { PairingService } from '../websocket/pairing.service';

type Session = {
  client: AgentClient;
  id: string;
  displayId: string;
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
      void this.start(client, msg.session, msg.displayId).catch(() => {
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
    if (msg.type === 'LIVE_POINTER' && s.state === 'connected') {
      try {
        this.pointer(s, msg);
      } catch (error) {
        this.releasePointer(s);
        console.warn('[agent] Direct touch failed', error);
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
    void this.mouse.clickMouse('left', 'up').catch(error => console.warn('[agent] Cannot release direct touch', error));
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
      .catch(error => {
        this.releasePointer(s);
        console.warn('[agent] Direct touch click failed', error);
      });
  }

  private refresh(s: Session) {
    clearTimeout(s.heartbeat);
    s.heartbeat = setTimeout(() => this.stop('Phone disconnected'), 12_000);
  }

  private async start(client: AgentClient, id: string, requested?: string) {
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
      client, window: win, id, displayId, dragging: false, state: 'starting',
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
            console.warn('[agent] Could not move the cursor to the shared display', error);
          }
        }
      } else fail();
    });
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    if (this.current !== s) return;
    // Only offer monitors we can map to a unique video source. Some single-screen
    // platforms omit display_id, but array order is never reliable across monitors.
    const sourceFor = (key: string) => {
      if (screens.length === 1 && sources.length === 1 && !sources[0].display_id) return sources[0];
      const matches = sources.filter(item => item.display_id === key);
      return matches.length === 1 ? matches[0] : undefined;
    };
    const source = sourceFor(displayId);
    if (!source) return this.stop('Cannot identify the selected display');
    const displays: LiveDisplay[] = screens.filter(d => sourceFor(String(d.id))).map(d => ({
      id: String(d.id), label: d.label, primary: String(d.id) === primary,
      width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor),
    })).sort((a, b) => Number(b.primary) - Number(a.primary));
    web.ipc.once('live:offer', (_e, sdp: string) => {
      if (this.current !== s) return;
      s.state = 'offered';
      send(client, { type: 'LIVE_OFFER', session: id, sdp, displayId, displays, directTouch: true });
    });
    web.session.setDisplayMediaRequestHandler((request, respond) => {
      if (this.current !== s || request.frame !== web.mainFrame || !request.videoRequested ||
          request.audioRequested || !screen.getAllDisplays().some(d => String(d.id) === displayId) ||
          String(screen.getPrimaryDisplay().id) !== primary) return respond({});
      respond({ video: source });
    });
    await win.loadFile(path.join(__dirname, '../../assets/live.html'));
    if (this.current === s) await web.executeJavaScript('startLive()', true);
  }
}
