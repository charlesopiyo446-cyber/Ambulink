/**
 * Emergency alarm service (spec Section 4.12 — audible alerting).
 *
 * Uses Notifee to (a) create a high-importance "Emergency Dispatch" notification
 * channel whose sound is the bundled ambulance siren (res/raw/emergency.wav), and
 * (b) display a loud heads-up / full-screen alarm notification on that channel.
 *
 * Why this is needed on top of FCM + Vibration:
 *   • In the FOREGROUND, @react-native-firebase does NOT auto-display a push, so
 *     nothing sounds — we display it ourselves here so the siren plays while the
 *     app is open on the RequestAlert screen.
 *   • On the LAN/WebSocket path there is no FCM at all — this is the only thing
 *     that makes a sound when an emergency arrives over the socket.
 *   • In the BACKGROUND/quit state, FCM auto-displays its notification on this
 *     SAME channelId, so once the channel exists the OS plays the siren too.
 *
 * Every call is wrapped so a missing native module (e.g. running in Metro before
 * the APK is rebuilt with Notifee linked) degrades to a no-op instead of crashing.
 */
import notifee, { AndroidImportance, AndroidVisibility, AndroidCategory } from '@notifee/react-native';

// Android notification channels are IMMUTABLE after creation — once a channel id
// exists, calling createChannel again with a different sound is ignored. A prior
// build (or FCM auto-creating the channel from a message referencing this id with
// the DEFAULT sound) can therefore leave the siren permanently silent. Bumping the
// id to a fresh value guarantees the channel is created anew WITH the siren sound.
export const EMERGENCY_CHANNEL_ID = 'ambulink_emergency_v2';
const LEGACY_CHANNEL_ID = 'ambulink_emergency';

let channelReady = false;

/** Create (idempotently) the emergency channel with the siren sound. */
export async function ensureEmergencyChannel(): Promise<void> {
  try {
    // Drop the old (possibly soundless) channel so it can't be used by mistake.
    await notifee.deleteChannel(LEGACY_CHANNEL_ID).catch(() => {});
    await notifee.createChannel({
      id: EMERGENCY_CHANNEL_ID,
      name: 'Emergency Dispatch',
      importance: AndroidImportance.HIGH,
      sound: 'emergency',            // → res/raw/emergency.wav (no extension)
      vibration: true,
      vibrationPattern: [300, 600, 300, 600],
      visibility: AndroidVisibility.PUBLIC,
      bypassDnd: true,
    });
    channelReady = true;
  } catch {
    /* native module unavailable (pre-rebuild) — no-op */
  }
}

// De-dupe: FCM data + WebSocket can both deliver the same dispatch in the
// foreground within a moment of each other — only sound once per request.
let lastKey = '';
let lastAt = 0;
const DEDUP_MS = 8000;

/**
 * Display the audible emergency alarm. `dedupeKey` (e.g. the requestId) prevents
 * a double-siren when the same emergency arrives over two transports at once.
 */
export async function displayEmergencyAlarm(
  title: string,
  body: string,
  dedupeKey?: string | number,
  data?: Record<string, string>,
): Promise<void> {
  const key = String(dedupeKey ?? '');
  const now = Date.now();
  if (key && key === lastKey && now - lastAt < DEDUP_MS) return;
  lastKey = key;
  lastAt = now;

  try {
    if (!channelReady) await ensureEmergencyChannel();
    await notifee.displayNotification({
      // Stable id per request → a repeat (FCM + WebSocket) UPDATES the same
      // notification instead of stacking a second one (which Android would mute).
      id: key ? `emergency-${key}` : undefined,
      title,
      body,
      data: data || {},
      android: {
        channelId: EMERGENCY_CHANNEL_ID,
        importance: AndroidImportance.HIGH,
        sound: 'emergency',
        smallIcon: 'ic_launcher',
        pressAction: { id: 'default' },
        category: AndroidCategory.CALL,
        // Wake the screen and show over the lock screen for a true "alarm".
        fullScreenAction: { id: 'default' },
        vibrationPattern: [300, 600, 300, 600],
      },
    });
  } catch {
    /* native module unavailable (pre-rebuild) — no-op */
  }
}
