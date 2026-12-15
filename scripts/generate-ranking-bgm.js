/**
 * 生成 5 段可循环的激昂电子风 BGM（WAV），供排名动画导出混音。
 * 运行: node scripts/generate-ranking-bgm.js
 */
const fs = require('fs');
const path = require('path');

const SAMPLE_RATE = 44100;
const OUT_DIR = path.join(__dirname, '../assets/ranking-bgm');

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function envADSR(t, a, d, s, r, dur) {
  if (t < 0 || t > dur + r) return 0;
  if (t < a) return t / a;
  if (t < a + d) return 1 - (1 - s) * ((t - a) / d);
  if (t < dur) return s;
  return s * (1 - (t - dur) / r);
}

function noise() {
  return Math.random() * 2 - 1;
}

function lowpass(state, x, alpha) {
  state.y += alpha * (x - state.y);
  return state.y;
}

/** 一段可循环的激昂编排 */
function renderTrack(cfg) {
  const {
    name,
    bpm,
    bars,
    rootMidi,
    scale,
    style,
  } = cfg;

  const beat = 60 / bpm;
  const barDur = beat * 4;
  const duration = bars * barDur;
  const n = Math.floor(duration * SAMPLE_RATE);
  const L = new Float32Array(n);
  const R = new Float32Array(n);

  const kickLp = { y: 0 };
  const bassLp = { y: 0 };
  const leadLp = { y: 0 };

  // 鼓点模式（按 16 分音符）
  const kickPat = style.kick || [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0.6, 0];
  const snarePat = style.snare || [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
  const hatPat = style.hat || [1, 0, 1, 0, 1, 0, 1, 0.5, 1, 0, 1, 0, 1, 0.4, 1, 0.7];

  // 和弦进行（度数）
  const progression = style.chords || [0, 5, 3, 4];
  // 主旋律节奏（16 分）
  const leadRhythm = style.leadRhythm || [1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0];
  const leadDegrees = style.leadDegrees || [0, 2, 4, 5, 4, 2, 0, 7, 5, 4, 2, 0, 4, 5, 7, 4];

  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const bar = Math.floor(t / barDur) % bars;
    const tInBar = t - Math.floor(t / barDur) * barDur;
    const step = Math.floor((tInBar / barDur) * 16) % 16;
    const stepPhase = ((tInBar / barDur) * 16) % 1;

    const chordDeg = progression[bar % progression.length];
    const chordRoot = rootMidi + scale[chordDeg % scale.length] + 12 * Math.floor(chordDeg / scale.length);

    let sampleL = 0;
    let sampleR = 0;

    // Kick
    if (kickPat[step] > 0 && stepPhase < 0.35) {
      const kt = stepPhase * beat * 0.25;
      const env = Math.exp(-kt * 28) * kickPat[step];
      const f = 55 + 90 * Math.exp(-kt * 40);
      const k = Math.sin(2 * Math.PI * f * kt) * env * 0.95;
      const filtered = lowpass(kickLp, k, 0.35);
      sampleL += filtered;
      sampleR += filtered;
    }

    // Snare
    if (snarePat[step] > 0 && stepPhase < 0.4) {
      const st = stepPhase * beat * 0.25;
      const env = Math.exp(-st * 18) * snarePat[step];
      const sn = (noise() * 0.7 + Math.sin(2 * Math.PI * 180 * st) * 0.3) * env * 0.45;
      sampleL += sn * 0.95;
      sampleR += sn * 1.05;
    }

    // Hi-hat
    if (hatPat[step] > 0 && stepPhase < 0.5) {
      const ht = stepPhase * beat * 0.25;
      const env = Math.exp(-ht * 55) * hatPat[step];
      const h = noise() * env * 0.12;
      sampleL += h * 1.1;
      sampleR += h * 0.9;
    }

    // Bass（根音八度下）
    {
      const bassMidi = chordRoot - 12;
      const freq = midiToFreq(bassMidi);
      const env = 0.55 + 0.2 * Math.sin(2 * Math.PI * (bpm / 60) * t);
      const phase = 2 * Math.PI * freq * t;
      const wave = Math.sin(phase) * 0.65 + Math.sin(phase * 2) * 0.25 + Math.sin(phase * 3) * 0.1;
      const b = lowpass(bassLp, wave * env * 0.38, 0.2);
      sampleL += b;
      sampleR += b;
    }

    // Pad 和弦
    {
      const notes = [0, 2, 4].map((d) => {
        const deg = chordDeg + d;
        return rootMidi + scale[deg % scale.length] + 12 * Math.floor(deg / scale.length);
      });
      let pad = 0;
      for (const m of notes) {
        const f = midiToFreq(m);
        pad += Math.sin(2 * Math.PI * f * t) * 0.18;
        pad += Math.sin(2 * Math.PI * f * 0.997 * t) * 0.08;
      }
      const padEnv = 0.22 + 0.08 * Math.sin(2 * Math.PI * t / barDur);
      sampleL += pad * padEnv;
      sampleR += pad * padEnv * 0.95;
    }

    // Lead 旋律
    if (leadRhythm[step] > 0) {
      const deg = leadDegrees[step % leadDegrees.length] + chordDeg;
      const leadMidi = rootMidi + 12 + scale[deg % scale.length] + 12 * Math.floor(deg / scale.length);
      const f = midiToFreq(leadMidi);
      const noteDur = beat * 0.22;
      const nt = stepPhase * beat * 0.25;
      const env = envADSR(nt, 0.01, 0.06, 0.55, 0.08, noteDur) * leadRhythm[step];
      const phase = 2 * Math.PI * f * t;
      let lead = Math.sin(phase) * 0.55 + Math.sin(phase * 2) * 0.25;
      // 轻微锯齿感
      lead += ((phase % (2 * Math.PI)) / Math.PI - 1) * 0.12;
      lead = lowpass(leadLp, lead * env * 0.32, 0.45);
      sampleL += lead * 1.05;
      sampleR += lead * 0.95;
    }

    // 上升张力（每 4 小节尾）
    if (bar % 4 === 3) {
      const rise = (tInBar / barDur);
      const riser = noise() * rise * rise * 0.08;
      sampleL += riser;
      sampleR += riser;
    }

    L[i] = sampleL;
    R[i] = sampleR;
  }

  // 软限幅 + 淡入淡出（循环友好：两端各淡 20ms）
  const fade = Math.floor(0.02 * SAMPLE_RATE);
  for (let i = 0; i < n; i++) {
    let g = 1;
    if (i < fade) g = i / fade;
    else if (i > n - fade) g = (n - i) / fade;
    L[i] = clamp(L[i] * g * 0.9, -1, 1);
    R[i] = clamp(R[i] * g * 0.9, -1, 1);
  }

  return { name, L, R, duration };
}

function writeWavStereo(filePath, L, R) {
  const n = L.length;
  const dataSize = n * 2 * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2 * 2, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  let o = 44;
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(clamp(Math.round(L[i] * 32767), -32768, 32767), o);
    buf.writeInt16LE(clamp(Math.round(R[i] * 32767), -32768, 32767), o + 2);
    o += 4;
  }
  fs.writeFileSync(filePath, buf);
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];

const TRACKS = [
  {
    file: 'bgm-01-rise.wav',
    name: 'Rise',
    bpm: 128,
    bars: 8,
    rootMidi: 57, // A3
    scale: MINOR,
    style: {
      chords: [0, 5, 3, 4],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0.5, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0.4],
      hat: [1, 0.3, 1, 0.3, 1, 0.3, 1, 0.6, 1, 0.3, 1, 0.3, 1, 0.5, 1, 0.8],
      leadDegrees: [0, 2, 4, 7, 5, 4, 2, 0, 4, 5, 7, 9, 7, 5, 4, 2],
    },
  },
  {
    file: 'bgm-02-charge.wav',
    name: 'Charge',
    bpm: 140,
    bars: 8,
    rootMidi: 55, // G3
    scale: MINOR,
    style: {
      chords: [0, 3, 5, 4],
      kick: [1, 0, 0.5, 0, 1, 0, 0, 0.4, 1, 0, 0.5, 0, 1, 0, 1, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0.5, 0],
      hat: [1, 1, 0.5, 1, 1, 0.4, 1, 1, 1, 0.5, 1, 0.4, 1, 1, 0.6, 1],
      leadDegrees: [7, 5, 4, 2, 0, 2, 4, 5, 7, 9, 7, 5, 4, 0, 2, 4],
    },
  },
  {
    file: 'bgm-03-triumph.wav',
    name: 'Triumph',
    bpm: 120,
    bars: 8,
    rootMidi: 60, // C4
    scale: MAJOR,
    style: {
      chords: [0, 4, 5, 3],
      kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [0.8, 0, 0.8, 0, 0.8, 0, 0.8, 0.4, 0.8, 0, 0.8, 0, 0.8, 0.3, 0.8, 0.5],
      leadDegrees: [0, 2, 4, 5, 4, 5, 7, 5, 4, 2, 0, 2, 4, 7, 5, 4],
    },
  },
  {
    file: 'bgm-04-pulse.wav',
    name: 'Pulse',
    bpm: 132,
    bars: 8,
    rootMidi: 62, // D4
    scale: MINOR,
    style: {
      chords: [0, 6, 3, 4],
      kick: [1, 0, 0, 0.4, 1, 0, 0, 0, 1, 0, 0.5, 0, 1, 0, 0, 0.5],
      snare: [0, 0, 0, 0, 1, 0, 0.3, 0, 0, 0, 0, 0, 1, 0, 0, 0.3],
      hat: [1, 0.2, 0.7, 0.2, 1, 0.2, 0.7, 0.5, 1, 0.2, 0.7, 0.2, 1, 0.4, 0.8, 0.6],
      leadDegrees: [4, 2, 0, 2, 4, 5, 7, 5, 4, 7, 9, 7, 5, 4, 2, 0],
    },
  },
  {
    file: 'bgm-05-glory.wav',
    name: 'Glory',
    bpm: 124,
    bars: 8,
    rootMidi: 58, // A#3 / Bb
    scale: MAJOR,
    style: {
      chords: [0, 5, 4, 3],
      kick: [1, 0, 0, 0, 1, 0, 0.5, 0, 1, 0, 0, 0, 1, 0, 0.4, 0],
      snare: [0, 0, 0, 0, 1, 0, 0, 0.3, 0, 0, 0, 0, 1, 0, 0, 0],
      hat: [1, 0, 1, 0.4, 1, 0, 1, 0.5, 1, 0, 1, 0.3, 1, 0.4, 1, 0.7],
      leadDegrees: [0, 4, 5, 7, 5, 4, 2, 0, 2, 4, 5, 7, 9, 7, 5, 4],
    },
  },
];

function tryConvertMp3(wavPath) {
  let ffmpegPath = null;
  try {
    ffmpegPath = require('ffmpeg-static');
  } catch (_) {
    return null;
  }
  if (!ffmpegPath || !fs.existsSync(ffmpegPath)) return null;
  const { spawnSync } = require('child_process');
  const mp3Path = wavPath.replace(/\.wav$/i, '.mp3');
  const r = spawnSync(
    ffmpegPath,
    ['-y', '-i', wavPath, '-codec:a', 'libmp3lame', '-q:a', '4', mp3Path],
    { encoding: 'utf8' }
  );
  if (r.status !== 0 || !fs.existsSync(mp3Path)) return null;
  try { fs.unlinkSync(wavPath); } catch (_) { /* ignore */ }
  return mp3Path;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  // 清理旧曲目
  for (const f of fs.readdirSync(OUT_DIR)) {
    if (/\.(wav|mp3)$/i.test(f)) {
      try { fs.unlinkSync(path.join(OUT_DIR, f)); } catch (_) { /* ignore */ }
    }
  }

  const manifest = [];
  for (const track of TRACKS) {
    process.stdout.write(`生成 ${track.file} (${track.name}, ${track.bpm} BPM)… `);
    const { L, R, duration, name } = renderTrack(track);
    const wavOut = path.join(OUT_DIR, track.file);
    writeWavStereo(wavOut, L, R);
    const mp3Out = tryConvertMp3(wavOut);
    const finalPath = mp3Out || wavOut;
    const finalFile = path.basename(finalPath);
    const sizeKb = Math.round(fs.statSync(finalPath).size / 1024);
    console.log(`OK ${duration.toFixed(1)}s · ${sizeKb} KB · ${finalFile}`);
    manifest.push({
      id: finalFile.replace(/\.(wav|mp3)$/i, ''),
      file: finalFile,
      name,
      bpm: track.bpm,
      durationSec: Number(duration.toFixed(2)),
    });
  }
  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`\n完成：${manifest.length} 段 BGM → ${OUT_DIR}`);
}

main();
