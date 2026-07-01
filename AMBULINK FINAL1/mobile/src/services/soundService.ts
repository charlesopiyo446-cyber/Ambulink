/**
 * In-app ambulance siren (spec Section 4.12 — audible alerting).
 *
 * Plays the bundled siren (android/app/src/main/res/raw/emergency.wav) on a LOOP
 * while an emergency alert screen is open, so the driver/admin hears a real alarm
 * — not a silent notification — WHILE they see the full-screen Accept/Decline UI.
 *
 * This is independent of the notification system (Notifee/FCM), so it is immune to
 * OEM "recently noisy" muting and notification suppression. Notifee/FCM still
 * handle the BACKGROUND/locked case (channel siren on the lock screen).
 *
 * Every call is guarded so a missing native module (e.g. Metro before the APK is
 * rebuilt with react-native-sound linked) degrades to a no-op instead of crashing.
 */
// Pinned to react-native-sound@0.11.2 — the last pure-Java release. 0.13.0 was
// migrated to Kotlin against RN internals (BridgeReactContext / RCTDeviceEventEmitter)
// that no longer exist in RN 0.74, so it fails to compile.
import Sound from 'react-native-sound';

// Play on the ALARM stream (react-native-sound maps 'Alarm' → STREAM_ALARM). This
// is the correct stream for an emergency siren: it rings even when the phone is in
// SILENT/VIBRATE mode and uses the (usually loud) alarm volume — the media stream
// stays silent in vibrate mode, which is why the phone only buzzed before.
try { Sound.setCategory('Alarm', false); } catch {}

let siren: Sound | null = null;
let loaded = false;
let playing = false;

function ensureLoaded(): Promise<boolean> {
  return new Promise((resolve) => {
    if (loaded && siren) return resolve(true);
    try {
      // 'emergency.wav' resolves to res/raw/emergency (extension stripped on Android).
      siren = new Sound('emergency.wav', Sound.MAIN_BUNDLE, (err) => {
        if (err) { loaded = false; resolve(false); return; }
        loaded = true;
        siren?.setNumberOfLoops(-1); // loop until stopped
        resolve(true);
      });
    } catch {
      resolve(false);
    }
  });
}

/** Start (or restart) the looping siren. Safe to call repeatedly. */
export async function startSiren(): Promise<void> {
  if (playing) return;
  const ok = await ensureLoaded();
  if (!ok || !siren) return;
  playing = true;

  // Manual loop: setNumberOfLoops(-1) does NOT repeat on some devices (the player
  // just pauses after one ~5 s pass), so we re-play from the completion callback
  // until stopSiren() flips `playing` to false. This guarantees a continuous siren.
  const loop = () => {
    if (!playing || !siren) return;
    siren.setVolume(1.0);
    siren.setCurrentTime(0);
    siren.play(() => { if (playing) loop(); });
  };

  try {
    siren.setNumberOfLoops(-1); // best-effort native loop where supported
    loop();
  } catch {
    playing = false;
  }
}

/** Stop the siren (call on accept / decline / expire / unmount). */
export function stopSiren(): void {
  playing = false;
  try { siren?.stop(); } catch {}
}
