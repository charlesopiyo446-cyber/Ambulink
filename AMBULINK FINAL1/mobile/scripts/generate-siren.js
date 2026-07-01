/**
 * Generates emergency.wav — a two-tone ambulance-siren alarm for the emergency
 * notification channel. Zero dependencies: writes a 16-bit PCM mono WAV by hand
 * (same self-contained approach as generate-icon.js).
 *
 * The tone alternates 880 Hz / 660 Hz every 0.4 s (urgent, siren-like, matching
 * the web Web-Audio alarm) for ~5 s, with short fades so each segment doesn't
 * click. Output: android/app/src/main/res/raw/emergency.wav
 */
const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 22050;
const DURATION_S = 5;
const SEG_S = 0.4;               // length of each tone before switching
const TONES = [880, 660];        // alternating high/low
const AMPLITUDE = 0.6;           // 0..1
const FADE_S = 0.01;             // fade in/out each segment to avoid clicks

const totalSamples = Math.floor(SAMPLE_RATE * DURATION_S);
const segSamples = Math.floor(SAMPLE_RATE * SEG_S);
const fadeSamples = Math.floor(SAMPLE_RATE * FADE_S);

const pcm = Buffer.alloc(totalSamples * 2); // 16-bit => 2 bytes/sample

for (let i = 0; i < totalSamples; i++) {
  const seg = Math.floor(i / segSamples);
  const freq = TONES[seg % TONES.length];
  const posInSeg = i % segSamples;

  // envelope: linear fade in at the start and fade out at the end of each segment
  let env = 1;
  if (posInSeg < fadeSamples) env = posInSeg / fadeSamples;
  else if (posInSeg > segSamples - fadeSamples) env = (segSamples - posInSeg) / fadeSamples;

  const sample = Math.sin((2 * Math.PI * freq * i) / SAMPLE_RATE) * AMPLITUDE * env;
  const s16 = Math.max(-1, Math.min(1, sample)) * 32767;
  pcm.writeInt16LE(s16 | 0, i * 2);
}

// ── WAV header ────────────────────────────────────────────────────────────────
const header = Buffer.alloc(44);
const dataSize = pcm.length;
header.write('RIFF', 0);
header.writeUInt32LE(36 + dataSize, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);           // PCM fmt chunk size
header.writeUInt16LE(1, 20);            // audio format = PCM
header.writeUInt16LE(1, 22);            // channels = mono
header.writeUInt32LE(SAMPLE_RATE, 24);
header.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate (sr * blockAlign)
header.writeUInt16LE(2, 32);           // block align (channels * bytes/sample)
header.writeUInt16LE(16, 34);          // bits per sample
header.write('data', 36);
header.writeUInt32LE(dataSize, 40);

const wav = Buffer.concat([header, pcm]);

const outDir = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res', 'raw');
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'emergency.wav');
fs.writeFileSync(outPath, wav);
console.log(`Wrote ${outPath} (${(wav.length / 1024).toFixed(1)} KB, ${DURATION_S}s)`);
