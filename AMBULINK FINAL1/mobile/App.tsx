// The full application (Redux Provider, server-URL auto-detection, WebSocket,
// FCM, driver/client GPS posting, connectivity monitor, ErrorBoundary +
// OfflineIndicator) lives in src/App.tsx. This root file — which index.js loads
// via `import App from './App'` — simply re-exports it so the entry point uses
// the complete app. (Historically this root file was a stale stub missing the
// GPS-posting logic, which is why deployed ambulances never reached the map.)
export {default} from './src/App';
