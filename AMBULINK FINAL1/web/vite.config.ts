import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  // Always use localhost here — the proxy runs ON the server PC, so
  // "localhost:3000" is always the correct backend address regardless of
  // which device is browsing the web app.
  const backendTarget = env.VITE_BACKEND_URL || 'http://localhost:3000'

  // HTTPS is required so the browser exposes the Geolocation API: it only works
  // in a "secure context" (https:// or http://localhost). Over plain
  // http://<PC-IP> Chrome instantly returns PERMISSION_DENIED with no prompt.
  // We use mkcert-issued certs (locally-trusted CA) rather than a self-signed
  // cert because Chrome BLOCKS geolocation on pages with a certificate error —
  // a self-signed cert loads the page but still denies location. The mkcert CA
  // is trusted by the OS store, so the LAN IP shows as fully secure and SOS /
  // booking / driver-deploy / tracking can read location.
  // Regenerate: cd web/certs && mkcert <LAN-IP> localhost 127.0.0.1 ::1
  const certFile = path.resolve(__dirname, 'certs/ambulink-cert.pem')
  const keyFile = path.resolve(__dirname, 'certs/ambulink-key.pem')
  const https =
    fs.existsSync(certFile) && fs.existsSync(keyFile)
      ? { cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }
      : undefined

  return {
    plugins: [react()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      port: 5173,
      // Bind on all interfaces so any device on the same WiFi can access the
      // web app at https://<PC-LAN-IP>:5173 — no extra config needed.
      host: '0.0.0.0',
      // Allow the web dashboard to be served over an ngrok tunnel. Vite 5.4+
      // blocks requests whose Host header isn't whitelisted (DNS-rebind guard);
      // localhost and bare IPs are always allowed, so LAN access is unaffected.
      // The leading dot matches every ngrok subdomain. '.trycloudflare.com'
      // covers the cloudflared quick-tunnel that exposes THIS web app over the
      // internet (startsystem.bat runs it concurrently with the ngrok backend
      // tunnel), so the dashboard is reachable publicly while its /api and /ws
      // proxy still target the backend on localhost:3000.
      allowedHosts: [
        '.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.ngrok.dev', '.ngrok.io',
        '.trycloudflare.com',
      ],
      https,
      proxy: {
        // HTTP API — forwarded server-side (PC → localhost:3000).
        // Works from any browser on the LAN because the proxy runs on the PC.
        '/api': {
          target: backendTarget,
          changeOrigin: true,
        },
        // WebSocket — proxied server-side (PC → ws://localhost:3000) so it
        // inherits the dev server's TLS. Under HTTPS a page cannot open a plain
        // ws:// (mixed content) and the backend doesn't speak wss:// on 3000, so
        // the browser reaches it as wss://<host>:5173/ws and Vite bridges to the
        // backend's root WS path ('/'). constants.ts derives this URL.
        '/ws': {
          target: backendTarget.replace(/^http/, 'ws'),
          ws: true,
          changeOrigin: true,
          // Map "/ws" (and "/ws?token=…") onto the backend's root path "/"
          // while keeping the query string intact.
          rewrite: (p) => p.replace(/^\/ws/, '/'),
        },
      },
    },
    preview: {
      port: 4173,
      host: '0.0.0.0',
    },
  }
})
