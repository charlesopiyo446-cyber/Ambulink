import { AppState } from 'react-native';
import { getWsBaseUrl, onServerUrlChange, recoverConnection } from '../config/serverConfig';

type EventCallback = (data: any) => void;

class MobileWebSocketService {
  private ws:                 WebSocket | null = null;
  private listeners:          Map<string, Set<EventCallback>> = new Map();
  private reconnectTimer:     ReturnType<typeof setTimeout> | null = null;
  private token:              string | null = null;
  // Fixed 5 s retry, forever — the socket must come back on its own whenever the
  // backend is restarted, the device is re-plugged, or WiFi drops and returns.
  private readonly RECONNECT_MS = 5_000;

  constructor() {
    // When the server URL changes (USB plug/unplug, WiFi network switch,
    // DHCP renewal) — force-reconnect so the WS uses the new address.
    onServerUrlChange(() => {
      if (this.token) this._forceReconnect();
    });

    // The OS often closes the socket and throttles JS timers while the app is
    // backgrounded. Reconnect immediately when the app returns to the foreground
    // instead of waiting up to 5 s for the retry timer to wake up.
    AppState.addEventListener('change', (state) => {
      if (state === 'active' && this.token && this.ws?.readyState !== WebSocket.OPEN) {
        this._open();
      }
    });
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  connect(token: string): void {
    if (this.token === token && this.ws?.readyState === WebSocket.OPEN) return;
    this.token = token;
    this._open();
  }

  disconnect(): void {
    this.token = null;
    this._clearTimer();
    if (this.ws) {
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
  }

  on(event: string, cb: EventCallback): void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
  }

  off(event: string, cb: EventCallback): void {
    this.listeners.get(event)?.delete(cb);
  }

  /**
   * Super-admin only: join (or leave) a tenant's realtime channel so the live map
   * receives that tenant's ambulance_moved / client_moved fan-out. Pass null to
   * stop watching. Remembered so it is re-asserted automatically after reconnects.
   */
  private watchedTenantId: number | null = null;
  watchTenant(tenantId: number | null): void {
    this.watchedTenantId = tenantId;
    if (this.ws?.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(
          tenantId
            ? { action: 'watch_tenant', tenantId }
            : { action: 'unwatch_tenant' },
        ));
      } catch {}
    }
  }

  // ── Internal ────────────────────────────────────────────────────────────────

  private _open(): void {
    // Clean up any existing socket before opening a new one
    if (this.ws) {
      this.ws.onopen    = null;
      this.ws.onmessage = null;
      this.ws.onerror   = null;
      this.ws.onclose   = null;
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    if (!this.token) return;

    try {
      // getWsBaseUrl() reads _cachedUrl from serverConfig, which is always
      // up-to-date because _acceptUrl() sets it before firing onServerUrlChange.
      this.ws = new WebSocket(`${getWsBaseUrl()}?token=${this.token}`);

      this.ws.onopen = () => {
        // Re-assert a super-admin tenant watch after (re)connect so the live map
        // keeps receiving the selected tenant's realtime fan-out across reconnects.
        if (this.watchedTenantId) this.watchTenant(this.watchedTenantId);
      };

      this.ws.onmessage = (e: WebSocketMessageEvent) => {
        try {
          const msg = JSON.parse(e.data as string);
          const event = msg.type || msg.event;
          if (event) this._emit(event, msg.data);
        } catch {}
      };

      this.ws.onerror = () => { /* handled by onclose */ };

      this.ws.onclose = () => {
        if (this.token) {
          // A dropped socket is the fastest signal that the current transport died
          // (e.g. the USB cable was unplugged while on localhost). Re-detect the
          // server immediately — if the URL changes, onServerUrlChange fires and
          // _forceReconnect opens the new URL (WiFi) in well under a second.
          recoverConnection().catch(() => {});
          // Fallback retry to the current URL on a fixed 5 s cadence, in case the
          // URL did not change (transient blip / backend restart at same address).
          this._clearTimer();
          this.reconnectTimer = setTimeout(() => this._open(), this.RECONNECT_MS);
        }
      };
    } catch {}
  }

  /**
   * Close the current socket and immediately re-open with the now-current
   * server URL.  Called automatically when onServerUrlChange fires.
   */
  private _forceReconnect(): void {
    this._clearTimer();
    if (this.ws) {
      this.ws.onopen    = null;
      this.ws.onmessage = null;
      this.ws.onerror   = null;
      this.ws.onclose   = null; // suppress the normal back-off reconnect
      try { this.ws.close(); } catch {}
      this.ws = null;
    }
    // Small delay lets the new network stabilise before opening the socket
    setTimeout(() => this._open(), 400);
  }

  private _clearTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private _emit(event: string, data: any): void {
    this.listeners.get(event)?.forEach(cb => {
      try { cb(data); } catch {}
    });
  }
}

export const mobileWsService = new MobileWebSocketService();
