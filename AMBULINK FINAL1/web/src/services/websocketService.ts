/**
 * AMBULINK WebSocket Service
 *
 * Connects to ws://<host>/ws — the Vite dev-server proxies /ws to the backend,
 * so this works from any device on the same WiFi without extra firewall rules.
 *
 * Reconnection: exponential back-off, no upper limit on attempts.
 * Reconnects immediately when the tab becomes visible again after being hidden.
 */

import { WS_URL } from '@/utils/constants';
import { useRequestStore } from '@/stores/requestStore';
import { useFleetStore } from '@/stores/fleetStore';
import { useDashboardStore } from '@/stores/dashboardStore';
import { useAuthStore } from '@/stores/authStore';
import { startAlarm } from '@/utils/alarm';
import { showToast } from '@/components/ui/Toast';

export type WsStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

type WebSocketEvent =
  | 'request_created'
  | 'request_updated'
  | 'ambulance_moved'
  | 'driver_status_changed'
  | 'client_moved'
  | 'sla_violation'
  | 'emergency_admin_alert'
  | 'emergency_dispatch'
  | 'approval_closed'
  | 'lead_admin_assigned';

interface WebSocketMessage {
  type?: WebSocketEvent;
  event?: WebSocketEvent;
  data: any;
}

type StatusListener = (status: WsStatus, url: string) => void;

class WebSocketService {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  // Retry forever, capped at 5 s, so the dashboard reconnects on its own whenever
  // the backend is restarted or the network drops and returns.
  private readonly MAX_DELAY_MS = 5_000;    // cap at 5 s
  private readonly BASE_DELAY_MS = 1_000;
  private isConnecting = false;
  private currentToken: string | null = null;
  private destroyed = false;

  private listeners: Map<string, Set<(data: any) => void>> = new Map();
  private statusListeners: Set<StatusListener> = new Set();
  private _status: WsStatus = 'disconnected';
  private _url = '';

  // ── Public status API ─────────────────────────────────────────────────────

  get status(): WsStatus { return this._status; }
  get connectedUrl(): string { return this._url; }

  onStatus(cb: StatusListener): () => void {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  private setStatus(s: WsStatus, url = this._url) {
    this._status = s;
    this._url = url;
    this.statusListeners.forEach(cb => cb(s, url));
  }

  // ── Event emitter ─────────────────────────────────────────────────────────

  on(event: string, handler: (data: any) => void) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(handler);
  }

  off(event: string, handler: (data: any) => void) {
    this.listeners.get(event)?.delete(handler);
  }

  private emit(event: string, data: any) {
    this.listeners.get(event)?.forEach(h => h(data));
  }

  // ── Connection ────────────────────────────────────────────────────────────

  connect(token: string) {
    if (this.destroyed) return;
    this.currentToken = token;

    if (this.ws?.readyState === WebSocket.OPEN || this.isConnecting) return;

    this.clearTimer();
    this.isConnecting = true;
    this.setStatus('connecting');

    const wsUrl = `${WS_URL}?token=${token}`;
    this._url = wsUrl;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        this.isConnecting = false;
        this.reconnectAttempt = 0;
        this.setStatus('connected', wsUrl);
        // Re-assert any super-admin tenant watch after (re)connect so the live map
        // keeps receiving the selected tenant's realtime fan-out across reconnects.
        const actingTenantId = useAuthStore.getState().actingTenantId;
        if (actingTenantId) this.watchTenant(actingTenantId);
      };

      this.ws.onmessage = (ev) => {
        try {
          const msg: WebSocketMessage = JSON.parse(ev.data);
          if (!msg.type && msg.event) (msg as any).type = msg.event;
          this.handleMessage(msg);
        } catch { /* malformed frame; ignore */ }
      };

      this.ws.onerror = () => {
        this.isConnecting = false;
        this.setStatus('error');
      };

      this.ws.onclose = () => {
        this.isConnecting = false;
        if (!this.destroyed) {
          this.setStatus('disconnected');
          this.scheduleReconnect();
        }
      };
    } catch {
      this.isConnecting = false;
      this.setStatus('error');
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect() {
    if (this.destroyed || !this.currentToken) return;
    this.clearTimer();
    const delay = Math.min(
      this.BASE_DELAY_MS * Math.pow(2, this.reconnectAttempt),
      this.MAX_DELAY_MS,
    );
    this.reconnectAttempt++;
    this.reconnectTimer = setTimeout(() => {
      if (!this.destroyed && this.currentToken) this.connect(this.currentToken);
    }, delay);
  }

  private clearTimer() {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  disconnect() {
    this.clearTimer();
    this.currentToken = null;
    this.reconnectAttempt = 0;
    if (this.ws) {
      this.ws.onclose = null; // suppress auto-reconnect
      this.ws.close();
      this.ws = null;
    }
    this.setStatus('disconnected');
  }

  /** Reconnect immediately (e.g. after manual token refresh). */
  reconnect() {
    if (!this.currentToken) return;
    this.clearTimer();
    if (this.ws) {
      this.ws.onclose = null;
      this.ws.close();
      this.ws = null;
    }
    this.isConnecting = false;
    this.connect(this.currentToken);
  }

  send(event: string, data: any) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ event, data }));
    }
  }

  /**
   * Super-admin only: join (or leave) a tenant's realtime channel so the live map
   * receives that tenant's ambulance_moved / client_moved fan-out. Pass null to
   * stop watching. Safe to call before the socket is open — onopen re-asserts it.
   */
  watchTenant(tenantId: number | null) {
    if (this.ws?.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(
      tenantId
        ? { action: 'watch_tenant', tenantId }
        : { action: 'unwatch_tenant' },
    ));
  }

  // ── Message dispatch ──────────────────────────────────────────────────────

  private handleMessage(message: WebSocketMessage) {
    const eventType = message.type || message.event;
    const { data } = message;

    switch (eventType) {
      case 'request_created': {
        useRequestStore.getState().addRequest(data);
        useDashboardStore.getState().incrementPendingRequests();
        // request_created is a GLOBAL broadcast (no tenant known yet at create
        // time). Only the super_admin — who oversees every tenant — alarms on it.
        // Tenant operators alarm instead on the tenant-scoped emergency_admin_alert
        // below, so they never hear another tenant's emergencies (data isolation).
        if (useAuthStore.getState().user?.role === 'super_admin') startAlarm();
        this.emit('request_created', data);
        break;
      }

      // Tenant-scoped emergency alert (spec Section 4.12) — fired only to the
      // admins of the tenant whose ambulance was just dispatched. Alarms + shows a
      // toast with who/where so the operator is interrupted and can act fast.
      case 'emergency_admin_alert': {
        startAlarm();
        const who = data?.clientName ? `Patient ${data.clientName}` : 'New emergency';
        const dist = (data?.roadDistanceKm ?? data?.distanceKm);
        const where = dist != null ? ` — ${Number(dist).toFixed(1)} km away` : '';
        showToast(`🚑 ${who}${where}. Tap Requests to respond.`, 'warning', 12000);
        useDashboardStore.getState().fetchMetrics();
        this.emit('emergency_admin_alert', data);
        break;
      }

      // Driver received a dispatch (web driver console parity with mobile).
      case 'emergency_dispatch': {
        startAlarm();
        const dist = (data?.roadDistanceKm ?? data?.distanceKm);
        const where = dist != null ? ` — ${Number(dist).toFixed(1)} km away` : '';
        showToast(`🚑 Emergency dispatch${where}. Open the Driver console to accept.`, 'warning', 12000);
        this.emit('emergency_dispatch', data);
        break;
      }

      case 'request_updated':
        useRequestStore.getState().updateRequest(data);
        useDashboardStore.getState().fetchMetrics();
        this.emit('request_updated', data);
        break;

      case 'ambulance_moved':
        useFleetStore.getState().updatePosition(data.ambulanceId, {
          lat: data.lat,
          lng: data.lng,
          heading: data.heading,
          speed: data.speed_kmh,
          ts: data.ts,
        });
        // Each GPS ping carries the ambulance's live operational status, so the
        // fleet-map markers recolour in real time without waiting for a page
        // refresh or a separate driver_status_changed event (spec Section 4.6.4).
        if (data.status) {
          useFleetStore.getState().updateAmbulanceStatus(data.ambulanceId, data.status);
        }
        this.emit('ambulance_moved', data);
        this.emit('location_update', data);
        break;

      case 'driver_status_changed':
        // Undeploy → ambulance goes 'offline': drop its live marker IMMEDIATELY
        // (don't wait for the periodic /location/fleet reconcile) so the fleet map
        // only ever shows currently-deployed units.
        if (data.status === 'offline') {
          useFleetStore.getState().removePosition(data.ambulanceId);
        }
        useFleetStore.getState().updateAmbulanceStatus(data.ambulanceId, data.status);
        this.emit('driver_status_changed', data);
        break;

      case 'client_moved':
        useFleetStore.getState().updateClientPosition(data.clientId, {
          lat: data.lat,
          lng: data.lng,
          ts: data.ts,
        });
        this.emit('client_moved', data);
        break;

      case 'sla_violation':
        this.emit('sla_violation', data);
        break;

      // Change Set A (approval gate): an admin approved the release (or it was
      // cancelled) → other admins' popups close; Lead Admin announced.
      case 'approval_closed':
        this.emit('approval_closed', data);
        break;
      case 'lead_admin_assigned':
        this.emit('lead_admin_assigned', data);
        break;

      default:
        break;
    }
  }
}

export const websocketService = new WebSocketService();

// Reconnect immediately when the tab becomes visible again (e.g. user switches back)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      websocketService.reconnect();
    }
  });
}

// Reconnect immediately when the browser regains network connectivity
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => websocketService.reconnect());
}
