/**
 * Audible alarm for the web dashboards (spec Section 4.12 — audible alerting).
 *
 * A silent on-screen update is easy to miss; admins/drivers monitoring the web
 * console get a looping alarm on a new emergency. Implemented with the browser's
 * built-in Web Audio API (an oscillator beep) so there is NO new dependency and
 * no audio asset to bundle.
 *
 * Browser autoplay policy blocks audio until the user has interacted with the
 * page, so we lazily "arm" the AudioContext on the first user gesture. The alarm
 * loops until it is acknowledged (the operator clicks/keys anywhere) or a safety
 * cap elapses, so it can never get stuck blaring forever.
 */

let ctx: AudioContext | null = null;
let armed = false;
let beepTimer: ReturnType<typeof setInterval> | null = null;
let stopTimer: ReturnType<typeof setTimeout> | null = null;
let soundEnabled = true; // operator can mute via setSoundEnabled

const MAX_ALARM_MS = 30_000; // safety cap — never loop longer than this

function ensureCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

/** Play one two-tone beep (urgent, ambulance-siren-like). */
function beep() {
  const c = ensureCtx();
  if (!c) return;
  const now = c.currentTime;
  const tones = [880, 660]; // alternating high/low
  tones.forEach((freq, i) => {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    const start = now + i * 0.28;
    const end = start + 0.25;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(gain).connect(c.destination);
    osc.start(start);
    osc.stop(end + 0.02);
  });
}

/**
 * Arm audio on the first user gesture so the alarm is allowed to play later.
 * Call once at app start; it self-removes after the first interaction.
 */
export function armAlarm() {
  if (armed || typeof window === 'undefined') return;
  const handler = () => {
    armed = true;
    ensureCtx();
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
  };
  window.addEventListener('pointerdown', handler, { once: true });
  window.addEventListener('keydown', handler, { once: true });
}

/** Operator mute/unmute (e.g. an "Enable sound alerts" toggle). */
export function setSoundEnabled(on: boolean) {
  soundEnabled = on;
  if (!on) stopAlarm();
}

export function isSoundEnabled() {
  return soundEnabled;
}

/** Start the looping emergency alarm (no-op if muted or not yet armed). */
export function startAlarm() {
  if (!soundEnabled || !armed) return;
  if (beepTimer) return; // already alarming
  beep();
  beepTimer = setInterval(beep, 1400);
  // Safety cap: auto-stop so a missed acknowledge can't blare indefinitely.
  stopTimer = setTimeout(stopAlarm, MAX_ALARM_MS);
}

/** Stop the alarm (call on acknowledge). */
export function stopAlarm() {
  if (beepTimer) { clearInterval(beepTimer); beepTimer = null; }
  if (stopTimer) { clearTimeout(stopTimer); stopTimer = null; }
}
