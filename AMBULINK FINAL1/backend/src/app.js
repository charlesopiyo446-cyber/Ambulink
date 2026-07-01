const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const routes = require('./routes');
const errorHandler = require('./middleware/errorHandler');
const logger = require('./config/logger');

const app = express();

// Disable ETag/conditional caching for API responses. This is real-time emergency
// data: with ETags on, the mobile HTTP client (okhttp) caches a response and, on the
// next poll, the server answers 304 Not Modified with an EMPTY body — so the app keeps
// seeing the STALE result (e.g. an empty pending-approvals list) and never surfaces a
// new emergency. A 304 served a stale "no approvals" to the admin's 10 s poll, which is
// why the approval popup stopped appearing. No-store guarantees every poll gets fresh data.
app.set('etag', false);

// Security middleware. CSP is disabled because this same server also serves the
// web dashboard SPA, which loads Google Maps + Firebase from external origins
// that a default `default-src 'self'` policy would block. The API itself returns
// only JSON, so it doesn't rely on CSP for protection.
app.use(helmet({ contentSecurityPolicy: false }));

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

// Private-network CIDR patterns — any device on a LAN (192.168.x.x,
// 10.x.x.x, 172.16-31.x.x) browsing the web app or using the mobile app
// is treated as a trusted local client.
const PRIVATE_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?$/;

// ngrok public tunnel domains (free + paid + legacy). When the backend is exposed
// over ngrok, the web app / mobile app reaches it via an https://*.ngrok-free.app
// (or *.ngrok.app / *.ngrok.io) origin — treat those as trusted.
const NGROK_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.(ngrok-free\.app|ngrok-free\.dev|ngrok\.app|ngrok\.dev|ngrok\.io)$/i;

app.use(cors({
  origin: (origin, callback) => {
    // No-origin requests (same-origin, mobile native fetch, curl) always pass
    if (!origin) return callback(null, true);
    // Dev mode: allow everything
    if (process.env.NODE_ENV === 'development') return callback(null, true);
    // Explicitly whitelisted origins
    if (allowedOrigins.includes(origin)) return callback(null, true);
    // Any private-network origin (LAN web browsers, multiple devices on WiFi)
    if (PRIVATE_ORIGIN_RE.test(origin)) return callback(null, true);
    // Any ngrok public-tunnel origin (remote access over the internet)
    if (NGROK_ORIGIN_RE.test(origin)) return callback(null, true);
    callback(new Error(`CORS: origin '${origin}' not allowed`));
  },
  credentials: true,
}));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression
app.use(compression());

// HTTP logging
app.use(morgan('combined', {
  stream: {
    write: (message) => logger.info(message.trim()),
  },
}));

// Never let the client cache API responses — emergency data must always be fresh, and a
// cached/304 reply would hide new emergencies from the mobile poll (see app.set('etag')).
app.use('/api/v1', (req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.set('Pragma', 'no-cache');
  next();
});

// API routes
app.use('/api/v1', routes);

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Reports the backend's CURRENT public (ngrok) URL by asking the local ngrok agent
// (its inspector API on 127.0.0.1:4040). The mobile app calls this while it's on a
// LOCAL transport (USB/LAN) to AUTO-LEARN the latest tunnel URL, which changes on
// every ngrok free-tier restart — so the phone keeps working over the internet
// (cellular) with no rebuild. Returns { url: null } when no tunnel is running.
let _ngrokUrlCache = { url: null, at: 0 };
app.get('/public-url', (req, res) => {
  const now = Date.now();
  if (now - _ngrokUrlCache.at < 20000) return res.json({ url: _ngrokUrlCache.url });
  const httpMod = require('http');
  const r = httpMod.get('http://127.0.0.1:4040/api/tunnels', { timeout: 1500 }, (resp) => {
    let d = '';
    resp.on('data', (c) => (d += c));
    resp.on('end', () => {
      let url = null;
      try {
        const j = JSON.parse(d);
        const t = (j.tunnels || []).find((x) => x.proto === 'https') || (j.tunnels || [])[0];
        url = t ? t.public_url : null;
      } catch (_) {}
      _ngrokUrlCache = { url, at: now };
      res.json({ url });
    });
  });
  r.on('error', () => { _ngrokUrlCache = { url: null, at: now }; res.json({ url: null }); });
  r.on('timeout', () => { r.destroy(); res.json({ url: null }); });
});

// ── Direct APK download (reliable alternative to Xender) ──────────────────────
// Other phones install AMBULINK by opening /app in a browser (over WiFi/LAN or the
// ngrok internet URL) and tapping Download — no Xender, no AirDrop, no cable.
const APK_CANDIDATES = [
  'C:\\ambulink-build\\app\\outputs\\apk\\release\\app-release.apk',
  path.join(__dirname, '..', '..', 'mobile', 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk'),
];
const findApk = () => APK_CANDIDATES.find((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });

app.get('/download/ambulink.apk', (req, res) => {
  const apk = findApk();
  if (!apk) return res.status(404).send('APK not built yet');
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.download(apk, 'ambulink.apk');
});

app.get(['/app', '/download'], (req, res) => {
  const ready = !!findApk();
  res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Install AMBULINK</title></head>
<body style="font-family:system-ui,-apple-system,sans-serif;text-align:center;padding:40px 20px;background:#f8fafc;color:#0f172a">
<h1 style="color:#DC2626;margin-bottom:4px">AMBULINK</h1>
<p style="color:#475569">Emergency Ambulance Dispatch — Android app</p>
${ready
  ? `<a href="/download/ambulink.apk" style="display:inline-block;background:#DC2626;color:#fff;padding:16px 30px;border-radius:12px;text-decoration:none;font-weight:700;font-size:17px;margin-top:16px">⬇ Download &amp; Install</a>`
  : `<p style="color:#b91c1c;font-weight:600">APK not built yet.</p>`}
<p style="color:#64748b;font-size:13px;max-width:420px;margin:28px auto 0;line-height:1.5">After it downloads, open the file and allow <b>"Install unknown apps"</b> for your browser. If an older AMBULINK is installed, uninstall it first.</p>
</body></html>`);
});

// ── Serve the built web dashboard (so the SAME public URL exposes both the API
// and the web app) ────────────────────────────────────────────────────────────
// When `web/dist` exists (after `npm run build` in web/), serve it as static
// files with an SPA fallback to index.html for client-side routes. Requests to
// /api/* and /health are excluded so the API keeps its own JSON 404s. Skipped
// entirely when no build is present (pure-API / dev-only deployments).
const webDist = path.join(__dirname, '..', '..', 'web', 'dist');
if (fs.existsSync(path.join(webDist, 'index.html'))) {
  app.use(express.static(webDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path === '/health') return next();
    res.sendFile(path.join(webDist, 'index.html'));
  });
  logger.info('🖥️  Serving web dashboard from web/dist');
}

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      message: 'Endpoint not found',
      code: 'NOT_FOUND',
    },
  });
});

// Global error handler
app.use(errorHandler);

module.exports = app;
