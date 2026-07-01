/**
 * AMBULINK Server URL Configuration
 *
 * Detection priority — the INTERNET (ngrok) is the DEFAULT; localhost is used only
 * when the USB cable is connected:
 *   1. User-pinned URL                 — explicit override from Server Settings
 *   2. USB / ADB-reverse (localhost)   — 1.5 s probe  ← used ONLY when cabled
 *   3. ngrok internet tunnel           — 7 s probe    ← DEFAULT transport off-cable
 *   4. Last known-good URL             — cached from previous successful session
 *   5. ENV (host PC LAN IP) + emulator — 1.5 s parallel race  (deep fallback)
 *   6. WiFi gateway + close neighbours — 2.5 s parallel race  (deep fallback)
 *   7. Full /24 WiFi subnet scan       — 3 s parallel race    (deep fallback)
 *   8. Absolute fallback               — ENV URL regardless of probe result
 *
 * Fully automatic transport switching (always-connected):
 *   • Cable plugged into the host (adb reverse tcp:3000 live) → the app uses USB
 *     (localhost) — the only time localhost is used.
 *   • No cable → the app uses the ngrok internet tunnel by default, which works
 *     over cellular or any WiFi without sharing the host's LAN. LAN/WiFi are only
 *     tried if the internet tunnel itself is unreachable.
 *   • Cable unplugged → localhost stops answering, so the app automatically falls
 *     back to the internet default on the next check (or instantly when the socket
 *     drops via recoverConnection()).
 *   • Cable re-plugged → the monitor detects USB is up again and switches back.
 *   The user never has to choose: the device stays connected over whichever
 *   transport is available, preferring USB when cabled and the internet otherwise.
 *
 * Multi-subscriber event bus (NEW):
 *   Any module can call onServerUrlChange(cb) to be notified whenever the
 *   active server URL changes — used by apiClient and websocketService to
 *   update their connections without polling.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import Config from 'react-native-config';
import NetInfo, { NetInfoState } from '@react-native-community/netinfo';

const PINNED_URL_KEY    = '@ambulink_server_url';
const LAST_GOOD_URL_KEY = '@ambulink_last_good_url';

// Probe timeouts — shorter for known candidates, longer for broad scan
const FAST_MS = 1500;  // pinned, last-good, ENV, USB, emulator
const NEAR_MS = 2500;  // gateway + close neighbours
const SCAN_MS = 3000;  // full /24 scan
// ngrok is a REMOTE round-trip (device → ngrok edge → tunnel → host → back), so it
// needs a generous timeout — on a slow phone/network the first TLS handshake alone
// can exceed the local-scan timeouts. This is the ONLY path that works when the
// WiFi uses client isolation (blocks device↔PC) and USB is unplugged, so give it
// plenty of room rather than letting it time out and leave the app unreachable.
const NGROK_MS = 7000;

const USB_URL               = 'http://localhost:3000';
const EMULATOR_URL          = 'http://10.0.2.2:3000';
const CONNECTIVITY_INTERVAL = 5_000;  // probe/reconnect every 5 s until connected

// ── Module state ─────────────────────────────────────────────────────────────
let _cachedUrl:          string | null    = null;
let _initPromise:        Promise<string> | null = null;
let _netInfoUnsub:       (() => void) | null    = null;
let _usbMonitorTimer:    ReturnType<typeof setInterval> | null = null;
const _urlListeners:     Set<(url: string) => void> = new Set();

// ── Helpers ──────────────────────────────────────────────────────────────────

const normalize = (url: string): string =>
  url.trim().replace(/\/api\/v1\/?$/, '').replace(/\/$/, '');

const getEnvUrl = (): string =>
  Config.API_BASE_URL ? normalize(Config.API_BASE_URL) : '';

// Public ngrok tunnel URL (e.g. https://xxxx.ngrok-free.app). Reachable over ANY
// network (cellular / any WiFi), so it's the cross-network fallback when the local
// USB/LAN transports can't be found.
//
// On the FREE ngrok tier this URL CHANGES on every tunnel restart. Rather than
// baking it in (which would need an app rebuild each time), the app AUTO-LEARNS the
// current URL from the backend's /public-url endpoint whenever it's on a local
// transport, and persists it. The learned value wins over the build-time NGROK_URL.
const NGROK_LEARNED_KEY = '@ambulink_ngrok_url';
let _learnedNgrokUrl: string | null = null;

const getNgrokUrl = (): string =>
  _learnedNgrokUrl || (Config.NGROK_URL ? normalize(Config.NGROK_URL) : '');

// A "local" transport (USB/LAN) — i.e. NOT the ngrok tunnel itself. Only from a
// local transport do we ask the backend for its current public URL.
const isLocalUrl = (u: string | null): boolean =>
  !!u && !/ngrok/i.test(u);

// Ask the backend (over a local transport) for its current public ngrok URL and
// remember it. Cheap, best-effort, runs from the 5 s connectivity monitor.
const learnNgrokUrl = async (localBase: string): Promise<void> => {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch(`${localBase}/public-url`, { signal: ctrl.signal });
    clearTimeout(timer);
    const j = await r.json();
    const url = j?.url ? normalize(j.url) : null;
    if (url && url !== _learnedNgrokUrl) {
      _learnedNgrokUrl = url;
      AsyncStorage.setItem(NGROK_LEARNED_KEY, url).catch(() => {});
    }
  } catch { /* tunnel not up / not reachable — keep the previous learned value */ }
};

const dedup = (arr: string[]): string[] => [...new Set(arr.filter(Boolean))];
const range = (a: number, b: number): number[] =>
  Array.from({ length: b - a + 1 }, (_, i) => a + i);

const probeUrl = (base: string, ms: number): Promise<boolean> =>
  new Promise(resolve => {
    const ctrl  = new AbortController();
    const timer = setTimeout(() => { ctrl.abort(); resolve(false); }, ms);
    // ngrok-skip-browser-warning: when probing an ngrok free tunnel, skip ngrok's
    // HTML interstitial so /health returns the real 200 JSON. No-op on LAN/USB.
    fetch(`${base}/health`, {
      method: 'GET',
      signal: ctrl.signal,
      headers: { 'ngrok-skip-browser-warning': 'true' },
    })
      .then(r => { clearTimeout(timer); resolve(r.ok || r.status < 500); })
      .catch(() => { clearTimeout(timer); resolve(false); });
  });

/**
 * Race all candidates in parallel.
 * Resolves with the FIRST URL that responds OK, or null if all fail.
 */
const raceProbe = (candidates: string[], ms: number): Promise<string | null> => {
  if (!candidates.length) return Promise.resolve(null);
  return new Promise(resolve => {
    let settled   = false;
    let remaining = candidates.length;
    const win = (url: string | null) => {
      if (!settled) { settled = true; resolve(url); }
    };
    candidates.forEach(url =>
      probeUrl(url, ms).then(ok => {
        if (ok) { win(url); return; }
        if (--remaining === 0) win(null);
      }),
    );
  });
};

/**
 * Race a large candidate list in bounded-concurrency batches, returning the
 * FIRST URL that responds OK. Used for the full /24 sweep so we don't fire 250+
 * simultaneous fetches at React Native's network stack (which can cause spurious
 * timeouts); each batch races in parallel, batches run in sequence until a hit.
 */
const raceProbeBatched = async (
  candidates: string[],
  ms: number,
  batchSize = 50,
): Promise<string | null> => {
  for (let i = 0; i < candidates.length; i += batchSize) {
    const winner = await raceProbe(candidates.slice(i, i + batchSize), ms);
    if (winner) return winner;
  }
  return null;
};

// ── URL-change event bus ─────────────────────────────────────────────────────

/** Notify all subscribers that the active server URL changed. */
const _notifyUrlChange = (url: string) => {
  _urlListeners.forEach(cb => { try { cb(url); } catch {} });
};

/**
 * Register a callback that fires whenever the active server URL changes.
 * Returns an unsubscribe function.
 *
 * Used by apiClient (update baseURL) and websocketService (reconnect).
 */
export const onServerUrlChange = (cb: (url: string) => void): (() => void) => {
  _urlListeners.add(cb);
  return () => _urlListeners.delete(cb);
};

/** Update the cached URL, persist it, and notify all subscribers. */
const _acceptUrl = (url: string, notify = true): void => {
  if (_cachedUrl === url) return;
  _cachedUrl = url;
  AsyncStorage.setItem(LAST_GOOD_URL_KEY, url).catch(() => {});
  if (notify) _notifyUrlChange(url);
};

// ── WiFi candidate generation ─────────────────────────────────────────────────

interface WifiInfo { subnet: string | null; deviceOctet: number }

const getWifiInfo = async (): Promise<WifiInfo> => {
  try {
    const state = await NetInfo.fetch();
    if (state.type === 'wifi') {
      const ip: string | undefined = (state.details as any)?.ipAddress;
      if (ip) {
        const parts = ip.split('.');
        if (parts.length === 4) {
          return { subnet: parts.slice(0, 3).join('.'), deviceOctet: parseInt(parts[3], 10) };
        }
      }
    }
  } catch {}
  return { subnet: null, deviceOctet: 0 };
};

/**
 * Returns two ordered candidate lists for the WiFi scan:
 *   priority — gateway (.1/.254/.2) + ±5 neighbours around device IP
 *   broad    — remaining /24 IPs not already in priority
 */
const buildWifiCandidates = async (): Promise<{ priority: string[]; broad: string[] }> => {
  const { subnet, deviceOctet } = await getWifiInfo();
  const priority = new Set<string>();
  const broad    = new Set<string>();

  const add = (set: Set<string>, pfx: string, n: number) => {
    if (n >= 1 && n <= 254) set.add(`http://${pfx}.${n}:3000`);
  };

  if (subnet) {
    // Gateways are almost always .1, .254, .2
    [1, 254, 2].forEach(n => add(priority, subnet, n));

    // PC is almost always within ±5 DHCP lease slots of the device
    for (let d = -5; d <= 5; d++) {
      const n = deviceOctet + d;
      if (n !== deviceOctet) add(priority, subnet, n);
    }

    // Common static server ranges
    [...range(10, 25), ...range(100, 115)].forEach(n => add(priority, subnet, n));

    // Broader neighbourhood
    for (let d = -20; d <= 20; d++) {
      const n = deviceOctet + d;
      if (n !== deviceOctet) add(broad, subnet, n);
    }

    // FULL /24 sweep — every host on the subnet. This GUARANTEES the backend is
    // found no matter which IP the host PC was given (e.g. .55, .75, .180), rather
    // than only probing a few common bands and missing the rest of the range.
    range(1, 254).forEach(n => add(broad, subnet, n));
  }

  // Always include the ENV IP and its close neighbourhood
  const envUrl = getEnvUrl();
  if (envUrl) {
    priority.add(envUrl);
    const m = envUrl.match(/http:\/\/(\d+\.\d+\.\d+)\.(\d+)/);
    if (m) {
      const eSub = m[1];
      const eOct = parseInt(m[2], 10);
      [1, 254, 2].forEach(n => add(priority, eSub, n));
      for (let d = -5; d <= 5; d++) {
        const n = eOct + d;
        if (n >= 1 && n <= 254) add(priority, eSub, n);
      }
      // Full /24 sweep of the ENV subnet too (covers the case where the device
      // is on a different subnet than the ENV hint, e.g. USB vs WiFi).
      range(1, 254).forEach(n => add(broad, eSub, n));
    }
  }

  // Exclude priority URLs from broad to avoid re-probing them
  priority.forEach(u => broad.delete(u));

  return { priority: dedup([...priority]), broad: dedup([...broad]) };
};

// ── Core detection ────────────────────────────────────────────────────────────

/**
 * Pure server finder — probes every candidate transport (pinned, last-good,
 * USB/localhost, emulator, WiFi subnet) and returns the FIRST URL that answers
 * /health, or null if none respond. Has no side effects on module state, so it
 * is safe to call repeatedly from the connectivity monitor.
 *
 * If the user has pinned a URL it is treated as authoritative: we only ever
 * return that URL (when reachable) and never auto-switch away from it.
 */
const probeForServer = async (): Promise<string | null> => {
  const envUrl = getEnvUrl();

  // 1. User-pinned URL — authoritative when set
  try {
    const pinned = await AsyncStorage.getItem(PINNED_URL_KEY);
    if (pinned) {
      return (await probeUrl(pinned, FAST_MS)) ? pinned : null;
    }
  } catch {}

  // 2. USB / ADB-reverse (localhost) — used ONLY when the cable to the host is
  //    plugged in. With the cable in (adb reverse tcp:3000 live) localhost:3000
  //    answers and we use USB. When the cable is unplugged this probe fails fast
  //    (connection refused) and we fall through to the internet (ngrok) default.
  if (await probeUrl(USB_URL, FAST_MS)) return USB_URL;

  // 3. ngrok public tunnel — the DEFAULT transport whenever USB is not connected.
  //    Reachable over cellular or ANY WiFi (no need to share the host's LAN), so it
  //    is the primary connection for the mobile app off-cable. The build-time
  //    NGROK_URL seeds it; the live URL is auto-learned from /public-url while on a
  //    local transport and persists across launches.
  const ngrokUrl = getNgrokUrl();
  if (ngrokUrl && (await probeUrl(ngrokUrl, NGROK_MS))) return ngrokUrl;

  // ── Deep local fallbacks (only if USB is out AND the internet tunnel is down) ──

  // 4. Last known-good URL — cached from a previous successful session.
  try {
    const last = await AsyncStorage.getItem(LAST_GOOD_URL_KEY);
    if (last && (await probeUrl(last, FAST_MS))) return last;
  } catch {}

  // 5. LAN (host PC IP from ENV) + emulator host. On a real device on the same WiFi
  //    this resolves to the computer's IP; on an emulator it resolves to 10.0.2.2.
  const lanWinner = await raceProbe(dedup([envUrl, EMULATOR_URL]), FAST_MS);
  if (lanWinner) return lanWinner;

  // 6. WiFi — gateway + close neighbours first (fast, free, local).
  const { priority, broad } = await buildWifiCandidates();
  if (priority.length) {
    const nearWinner = await raceProbe(priority, NEAR_MS);
    if (nearWinner) return nearWinner;
  }

  // 7. Full /24 WiFi sweep — last local resort (finds the PC at any LAN IP even if
  //    the ENV hint is stale).
  if (broad.length) {
    const scanWinner = await raceProbeBatched(broad, SCAN_MS, 50);
    if (scanWinner) return scanWinner;
  }

  return null;
};

export const detectServerUrl = async (): Promise<string> => {
  const found = await probeForServer();
  if (found) {
    _acceptUrl(found, false); // caches + persists last-good (no notify on first detect)
    return found;
  }
  // Absolute fallback — keep the app usable; the monitor keeps searching every 5 s
  const fallback = getEnvUrl() || EMULATOR_URL;
  _cachedUrl = fallback;
  return fallback;
};

// ── Public API ────────────────────────────────────────────────────────────────

export const getServerUrl  = (): string => _cachedUrl ?? getEnvUrl() ?? EMULATOR_URL;
export const getApiBaseUrl = (): string => `${getServerUrl()}/api/v1`;
export const getWsBaseUrl  = (): string =>
  getServerUrl()
    .replace(/^http:\/\//, 'ws://')
    .replace(/^https:\/\//, 'wss://');

export const initServerUrl = (): Promise<string> => {
  if (_initPromise) return _initPromise;
  _initPromise = (async () => {
    // Restore the last auto-learned ngrok URL so the internet fallback is current
    // even before the first /public-url fetch this session.
    try { _learnedNgrokUrl = await AsyncStorage.getItem(NGROK_LEARNED_KEY); } catch {}
    return detectServerUrl();
  })()
    .then(url => { _cachedUrl = url; return url; })
    .catch(() => {
      const fallback = getEnvUrl() || EMULATOR_URL;
      _cachedUrl = fallback;
      return fallback;
    });
  return _initPromise;
};

export const isServerUrlReady    = (): boolean => _cachedUrl !== null;

export const retryServerDetection = (): Promise<string> => {
  _cachedUrl   = null;
  _initPromise = null;
  return initServerUrl();
};

// ── Connectivity-status event bus ─────────────────────────────────────────────
let _connected = false;
const _connListeners: Set<(connected: boolean) => void> = new Set();

/** Subscribe to backend reachability changes (true = reachable). */
export const onConnectivityChange = (cb: (connected: boolean) => void): (() => void) => {
  _connListeners.add(cb);
  return () => _connListeners.delete(cb);
};

export const isServerReachable = (): boolean => _connected;

const _setConnected = (val: boolean): void => {
  if (_connected === val) return;
  _connected = val;
  _connListeners.forEach(cb => { try { cb(val); } catch {} });
};

// ── Unified connectivity monitor (every 5 s) ──────────────────────────────────
/**
 * Runs every 5 s for the whole app lifetime and keeps the device connected to
 * the backend no matter what happens to the network:
 *
 *   • USB when cabled — whenever the cable to the host is plugged in (adb reverse
 *     tcp:3000 live) the app switches to USB/localhost. This is the only time
 *     localhost is used; USB is preferred over the internet when present.
 *   • Cable unplugged — localhost stops answering, so the app automatically falls
 *     back to the ngrok internet tunnel (instantly on socket drop, else within 5 s).
 *   • Server reachable — confirm the current URL still answers /health.
 *   • Server lost (moved IP, WiFi switch, or backend was stopped) — re-detect all
 *     transports (USB first when cabled, then the internet default) and switch.
 *
 * On any switch it notifies subscribers (apiClient updates baseURL,
 * websocketService force-reconnects). The WebSocket independently retries every
 * 5 s, so a backend restart at the SAME URL also reconnects on its own.
 */
let _checkBusy = false;

/**
 * One connectivity check — shared by the periodic monitor and the on-demand
 * recoverConnection() trigger. Switches the active server URL when needed.
 */
const _runConnectivityCheck = async (): Promise<void> => {
  if (_checkBusy) return;
  _checkBusy = true;
  try {
    // A pinned URL is authoritative — never auto-switch transports away from it.
    let pinned: string | null = null;
    try { pinned = await AsyncStorage.getItem(PINNED_URL_KEY); } catch {}

    // 1. USB is the preferred default: whenever the cable to the host is plugged in
    //    (localhost:3000 answers), switch to USB even if the current WiFi/LAN
    //    connection still works. When the cable is out this probe fails fast
    //    (connection refused) and we keep / re-detect the WiFi route below.
    if (!pinned && _cachedUrl !== USB_URL && (await probeUrl(USB_URL, FAST_MS))) {
      _acceptUrl(USB_URL, true); // notify → API baseURL + WS reconnect to USB
      _setConnected(true);
      learnNgrokUrl(USB_URL).catch(() => {}); // auto-learn the current ngrok URL
      return;
    }

    // 2. Is the current server still reachable? Keep the connection if so.
    //    Use the generous ngrok timeout when the active URL is the tunnel so a slow
    //    remote round-trip isn't mistaken for a dropped connection (which would
    //    bounce the app off ngrok every 5 s on a client-isolated WiFi).
    const curTimeout = /ngrok/i.test(_cachedUrl || '') ? NGROK_MS : FAST_MS;
    if (_cachedUrl && (await probeUrl(_cachedUrl, curTimeout))) {
      _setConnected(true); // WebSocket self-heals via its own retry loop
      if (isLocalUrl(_cachedUrl)) learnNgrokUrl(_cachedUrl).catch(() => {}); // refresh learned ngrok URL
      return;
    }

    // 3. Connection lost (e.g. USB cable unplugged, or backend moved/stopped) —
    //    re-detect (USB first, then WiFi/LAN) and switch to whatever is now up.
    _setConnected(false);
    const found = await probeForServer();
    if (found && found !== _cachedUrl) {
      _acceptUrl(found, true); // notify → API baseURL + WS reconnect to new URL
      _setConnected(true);
    } else if (found) {
      _setConnected(true);
    }
  } catch {
    /* keep trying next tick */
  } finally {
    _checkBusy = false;
  }
};

/**
 * Trigger an immediate connectivity check (don't wait for the 5 s tick). Called
 * by the WebSocket the instant its socket drops, so when the USB cable is removed
 * the app re-detects and switches to WiFi in well under a second instead of after
 * the next monitor interval.
 */
export const recoverConnection = (): Promise<void> => _runConnectivityCheck();

export const startConnectivityMonitor = (): void => {
  if (_usbMonitorTimer) return;
  _usbMonitorTimer = setInterval(() => { _runConnectivityCheck(); }, CONNECTIVITY_INTERVAL);
};

export const stopConnectivityMonitor = (): void => {
  if (_usbMonitorTimer) { clearInterval(_usbMonitorTimer); _usbMonitorTimer = null; }
};

// Backwards-compatible aliases (the connectivity monitor supersedes the old
// USB-only poller and runs every 5 s instead of 15 s).
export const startUsbMonitor = startConnectivityMonitor;
export const stopUsbMonitor  = stopConnectivityMonitor;

// ── Network-change listener ───────────────────────────────────────────────────
/**
 * Watches for network TYPE changes (WiFi ↔ cellular ↔ none) AND for
 * WiFi IP-address changes (switching between access points / DHCP renewal).
 * On any change, re-runs full detection and notifies all subscribers.
 */
export const startNetworkListener = (): void => {
  if (_netInfoUnsub) return;
  let lastType: string | null = null;
  let lastIp:   string | null = null;

  _netInfoUnsub = NetInfo.addEventListener((state: NetInfoState) => {
    const ip: string | undefined = (state.details as any)?.ipAddress ?? undefined;
    const typeChanged = lastType !== null && lastType !== state.type;
    const ipChanged   = state.type === 'wifi' && lastIp !== null && lastIp !== (ip ?? null);

    if (typeChanged || ipChanged) {
      _cachedUrl   = null;
      _initPromise = null;
      detectServerUrl().then(url => _acceptUrl(url, true));
    }

    lastType = state.type;
    lastIp   = ip ?? null;
  });
};

export const stopNetworkListener = (): void => {
  _netInfoUnsub?.();
  _netInfoUnsub = null;
};

// ── Manual URL management ─────────────────────────────────────────────────────

export const setCustomServerUrl = async (url: string): Promise<void> => {
  const n = normalize(url);
  _cachedUrl   = n;
  _initPromise = null;
  _notifyUrlChange(n);
  await AsyncStorage.setItem(PINNED_URL_KEY, n);
};

export const clearCustomServerUrl = async (): Promise<void> => {
  _cachedUrl   = null;
  _initPromise = null;
  await AsyncStorage.removeItem(PINNED_URL_KEY);
};

// ── Server presets ────────────────────────────────────────────────────────────
export const SERVER_PRESETS = [
  {
    label:       'Auto-detect (Recommended)',
    url:         '',
    description: 'Uses the internet (ngrok) by default; uses USB/localhost only when the cable is connected — switches automatically',
  },
  {
    label:       'USB / ADB Forward',
    url:         USB_URL,
    description: 'Requires: adb reverse tcp:3000 tcp:3000  (auto-detected within 15 s)',
  },
  {
    label:       'Android Emulator',
    url:         EMULATOR_URL,
    description: 'Default gateway for Android Studio emulator on this PC',
  },
  {
    label:       'Current WiFi (10.92.49.54)',
    url:         'http://10.92.49.54:3000',
    description: 'Direct WiFi connection to the AMBULINK backend (host PC LAN IP)',
  },
  {
    label:       'Internet / ngrok',
    url:         'https://your-server.com',
    description: 'Public internet URL or ngrok tunnel',
  },
];
