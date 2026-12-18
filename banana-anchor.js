const { ipcRenderer } = require('electron');
const fs = require('fs');
const path = require('path');

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const captionEl = document.getElementById('caption');
const hudEl = document.getElementById('hud');
const stageEl = document.getElementById('stage');

const W = 540;
const H = 960;

/** 嘴型：0 闭合 → 1 半开 → 2 大开笑 → 3 O 型 */
let mouthShape = 0;
let mouthOpen = 0;
let bobPhase = 0;
let speaking = false;
let animId = 0;
let blinkT = 0;
let eyesClosed = 0;
/** 手势相位：比耶上下晃、音箱手轻摆 */
let gesturePhase = 0;
let peaceLift = 0;
let speakerSway = 0;

/** 字幕同步：每个嘴型节拍推进一个字 */
let syncChars = [];
let syncIndex = -1;
let staticCaption = '香蕉一响快乐登场';
/** 视频左上角标题（可编辑，会进导出画面） */
let videoTitle = '香蕉一响快乐登场';

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
const DIGIT_CN = {
  '1': '一', '2': '二', '3': '三', '4': '四', '5': '五',
  '6': '六', '7': '七', '8': '八', '9': '九', '10': '十',
};

/** 每个数字对应偏好嘴型 */
const DIGIT_SHAPE = {
  '1': 1, '2': 3, '3': 2, '4': 2, '5': 3,
  '6': 2, '7': 1, '8': 2, '9': 3, '10': 3,
};

let audioCtx = null;
let analyser = null;
let audioSource = null;
let lipSyncActive = false;


function setHud(msg) {
  if (hudEl) hudEl.textContent = msg;
}

function setCaption(text) {
  syncChars = [];
  syncIndex = -1;
  staticCaption = text || '';
  if (captionEl) captionEl.textContent = staticCaption;
}

/** 口播用字列：去空白，一字一拍 */
function speechCharList(text) {
  return Array.from(String(text || '').replace(/\s+/g, ''));
}

function setCaptionSync(chars, index) {
  syncChars = chars || [];
  syncIndex = index;
  staticCaption = '';
  if (captionEl) {
    captionEl.textContent = syncChars.slice(0, Math.max(0, index) + 1).join('');
  }
}

function ensureAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

/* ========== 角色绘制：动漫手绘（无耳机 + 动态手势） ========== */

function roundRect(x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawBananaBody(cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // 脚下阴影（顺着弯弧偏右）
  ctx.beginPath();
  ctx.ellipse(28, 236, 52, 16, 0.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.14)';
  ctx.fill();

  // 细长弯月香蕉：上细、中段略粗、整体向右下弯曲（不是芒果椭圆）
  ctx.beginPath();
  // 蒂部内侧
  ctx.moveTo(-22, -175);
  // 右侧外弧（凸面）
  ctx.bezierCurveTo(8, -172, 42, -130, 58, -60);
  ctx.bezierCurveTo(78, 20, 92, 110, 78, 185);
  ctx.bezierCurveTo(70, 225, 48, 248, 18, 255);
  // 尖端回转
  ctx.bezierCurveTo(-2, 252, -8, 235, 2, 215);
  // 左侧内弧（凹面，更贴身）
  ctx.bezierCurveTo(18, 150, 12, 70, -2, 0);
  ctx.bezierCurveTo(-16, -70, -28, -130, -22, -175);
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(-40, -180, 100, 240);
  bodyGrad.addColorStop(0, '#ffe97a');
  bodyGrad.addColorStop(0.4, '#ffd84a');
  bodyGrad.addColorStop(0.75, '#ffc933');
  bodyGrad.addColorStop(1, '#f0b400');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 细棱线，顺着弯弧
  ctx.strokeStyle = 'rgba(210, 150, 20, 0.3)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  [
    [-8, -140, 8, 40, 28, 180],
    [10, -145, 28, 20, 48, 160],
    [28, -120, 48, 30, 62, 140],
  ].forEach(([x0, y0, x1, y1, x2, y2]) => {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x1, y1, x2, y2);
    ctx.stroke();
  });

  // 高光条（贴凸面）
  ctx.beginPath();
  ctx.moveTo(6, -140);
  ctx.bezierCurveTo(28, -100, 42, -20, 48, 50);
  ctx.bezierCurveTo(52, 100, 42, 150, 28, 180);
  ctx.bezierCurveTo(22, 100, 12, -20, 6, -140);
  ctx.fillStyle = 'rgba(255,255,255,0.3)';
  ctx.fill();

  // 蒂头（略偏左上）
  ctx.beginPath();
  ctx.moveTo(-28, -168);
  ctx.quadraticCurveTo(-18, -205, 2, -198);
  ctx.quadraticCurveTo(8, -178, -6, -162);
  ctx.closePath();
  ctx.fillStyle = '#6b4a1a';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-10, -186, 7, 4.5, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = '#8a6420';
  ctx.fill();

  ctx.restore();
}

function drawArmPeace(cx, cy, scale) {
  const lift = peaceLift;
  const wave = Math.sin(gesturePhase * 1.6) * (speaking ? 0.18 : 0.05);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.strokeStyle = '#ffd000';
  ctx.fillStyle = '#ffd84a';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 手臂从弯弧中段伸出
  const handX = 108 + Math.sin(gesturePhase) * (speaking ? 10 : 3);
  const handY = -30 - lift * 28 + Math.cos(gesturePhase * 1.3) * (speaking ? 6 : 2);

  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(42, 10);
  ctx.quadraticCurveTo(85 + wave * 18, -8 - lift * 10, handX, handY);
  ctx.stroke();

  ctx.translate(handX, handY);
  ctx.rotate(-0.4 + wave + lift * 0.15);

  ctx.beginPath();
  ctx.arc(0, 4, 13, 0, Math.PI * 2);
  ctx.fill();

  ctx.lineWidth = 9;
  ctx.strokeStyle = '#ffd000';
  ctx.beginPath();
  ctx.moveTo(5, -6);
  ctx.lineTo(10 + lift * 4, -38 - lift * 6);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-6, -4);
  ctx.lineTo(-12 - lift * 2, -36 - lift * 5);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-11, 8);
  ctx.lineTo(-26, 4 + Math.sin(gesturePhase) * 3);
  ctx.stroke();

  if (speaking && mouthOpen > 0.3) {
    ctx.beginPath();
    ctx.arc(10, -32, 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fill();
  }

  ctx.restore();
}

function drawArmSpeaker(cx, cy, scale) {
  const sway = speakerSway;
  const bounce = speaking ? Math.sin(gesturePhase * 2.2) * 8 : Math.sin(gesturePhase * 0.8) * 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  const armEndX = -58 + sway * 12;
  const armEndY = 100 + bounce;

  ctx.strokeStyle = '#ffd000';
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-18, 20);
  ctx.quadraticCurveTo(-72 + sway * 8, 55 + bounce * 0.4, armEndX, armEndY);
  ctx.stroke();

  ctx.save();
  ctx.translate(armEndX - 6, armEndY - 18);
  ctx.rotate(-0.12 + sway * 0.12);
  roundRect(-26, -36, 52, 72, 10);
  ctx.fillStyle = '#fafafa';
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.1)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, -6, 15, 0, Math.PI * 2);
  ctx.fillStyle = '#1c1c1c';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -6, 9, 0, Math.PI * 2);
  ctx.strokeStyle = '#555';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  if (speaking) {
    const pulse = 12 + mouthOpen * 7;
    ctx.beginPath();
    ctx.arc(0, -6, pulse, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(125,255,179,' + (0.15 + mouthOpen * 0.35) + ')';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 26, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#444';
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#ffd000';
  ctx.fillStyle = '#ffd84a';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(armEndX + 14, armEndY - 6);
  ctx.quadraticCurveTo(armEndX + 28, armEndY + 14, armEndX + 8, armEndY + 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(armEndX + 12, armEndY + 14, 9, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawFace(cx, cy, scale) {
  ctx.save();
  // 脸跟着香蕉弯弧略偏右上
  ctx.translate(cx + 10 * scale, cy - 18 * scale);
  ctx.scale(scale * 0.92, scale * 0.92);

  const eyeY = -42;

  ctx.strokeStyle = '#4a2f14';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-30, eyeY - 18);
  ctx.quadraticCurveTo(-22, eyeY - 26, -12, eyeY - 16);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(12, eyeY - 16);
  ctx.quadraticCurveTo(22, eyeY - 26, 30, eyeY - 18);
  ctx.stroke();

  ctx.strokeStyle = '#2a180c';
  ctx.lineWidth = 4.5;
  if (eyesClosed > 0.55) {
    ctx.beginPath();
    ctx.moveTo(-28, eyeY);
    ctx.lineTo(-12, eyeY);
    ctx.moveTo(12, eyeY);
    ctx.lineTo(28, eyeY);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(-20, eyeY + 2, 9, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(20, eyeY + 2, 9, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 130, 160, 0.42)';
  ctx.beginPath();
  ctx.ellipse(-36, -14, 12, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(36, -14, 12, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  drawMouth();
  ctx.restore();
}

function drawMouth() {
  const open = Math.max(0, Math.min(1, mouthOpen));
  const shape = mouthShape;

  ctx.save();
  ctx.translate(0, 2);

  if (open < 0.08 && !speaking) {
    ctx.beginPath();
    ctx.arc(0, 10, 20, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.strokeStyle = '#4a2418';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (shape === 3) {
    const rx = 13 + open * 11;
    const ry = 9 + open * 22;
    ctx.beginPath();
    ctx.ellipse(0, 14 + open * 3, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#3a140f';
    ctx.fill();
    if (open > 0.25) {
      ctx.beginPath();
      ctx.ellipse(0, 14 + open * 3 - ry * 0.38, rx * 0.72, 5, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
    }
  } else if (shape === 1) {
    const w = 26 + open * 10;
    const h = 8 + open * 18;
    roundRect(-w / 2, 6, w, h, 10);
    ctx.fillStyle = '#3a140f';
    ctx.fill();
    if (open > 0.3) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(-w * 0.3, 8, w * 0.6, 5);
    }
  } else {
    const w = 34 + open * 16;
    const h = 12 + open * 26;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 8);
    ctx.quadraticCurveTo(0, 4 - open * 5, w / 2, 8);
    ctx.quadraticCurveTo(w / 2 + 4, 12 + h * 0.5, 0, 10 + h);
    ctx.quadraticCurveTo(-w / 2 - 4, 12 + h * 0.5, -w / 2, 8);
    ctx.closePath();
    ctx.fillStyle = '#3a140f';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-w * 0.34, 10);
    ctx.lineTo(w * 0.34, 10);
    ctx.lineTo(w * 0.3, 17);
    ctx.lineTo(-w * 0.3, 17);
    ctx.closePath();
    ctx.fillStyle = '#fffef8';
    ctx.fill();

    if (open > 0.45) {
      ctx.beginPath();
      ctx.ellipse(0, 10 + h * 0.6, w * 0.2, 7, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#e8788a';
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawVideoTitleOnCanvas() {
  const title = String(videoTitle || '').trim();
  if (!title) return;

  ctx.save();
  ctx.font = '800 22px "Microsoft YaHei", "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const padX = 14;
  const padY = 10;
  const textW = Math.min(ctx.measureText(title).width, W * 0.72);
  const boxW = textW + padX * 2;
  const boxH = 36;
  const x = 16;
  const y = 52; // 避开视频号/抖音顶部控件

  // 圆角标题胶囊
  roundRect(x, y, boxW, boxH, 18);
  const grad = ctx.createLinearGradient(x, y, x + boxW, y + boxH);
  grad.addColorStop(0, 'rgba(20, 20, 30, 0.55)');
  grad.addColorStop(1, 'rgba(40, 40, 60, 0.45)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 4;
  // 过长截断
  let drawText = title;
  while (ctx.measureText(drawText).width > W * 0.72 && drawText.length > 1) {
    drawText = drawText.slice(0, -1);
  }
  if (drawText !== title) drawText += '…';
  ctx.fillText(drawText, x + padX, y + boxH / 2);
  ctx.restore();
}

function drawCaptionOnCanvas() {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 34px "Microsoft YaHei", "PingFang SC", sans-serif';

  const bottomY = H - 100;
  const maxWidth = W * 0.88;

  if (syncChars.length && syncIndex >= 0) {
    // 逐字字幕：已读暗白、当前高亮放大、未读半透明
    const past = syncChars.slice(0, syncIndex).join('');
    const cur = syncChars[syncIndex] || '';
    const next = syncChars.slice(syncIndex + 1).join('');

    // 窗口：当前字前后各约 8 字，避免一行太长
    const win = 8;
    const from = Math.max(0, syncIndex - win);
    const to = Math.min(syncChars.length, syncIndex + win + 1);
    const slice = syncChars.slice(from, to);
    const localIdx = syncIndex - from;

    // 测量总宽以居中
    let totalW = 0;
    const widths = slice.map((ch, i) => {
      const big = i === localIdx;
      ctx.font = big
        ? '900 48px "Microsoft YaHei", "PingFang SC", sans-serif'
        : '900 32px "Microsoft YaHei", "PingFang SC", sans-serif';
      const w = ctx.measureText(ch).width + (big ? 6 : 2);
      totalW += w;
      return w;
    });

    let x = (W - totalW) / 2;
    slice.forEach((ch, i) => {
      const big = i === localIdx;
      ctx.font = big
        ? '900 48px "Microsoft YaHei", "PingFang SC", sans-serif'
        : '900 32px "Microsoft YaHei", "PingFang SC", sans-serif';
      const w = widths[i];
      const cx = x + w / 2;
      const cy = big ? bottomY - 4 : bottomY;

      ctx.lineWidth = big ? 5 : 4;
      ctx.strokeStyle = '#333';
      ctx.fillStyle = big ? '#ffe566' : (i < localIdx ? '#ffffff' : 'rgba(255,255,255,0.35)');
      ctx.strokeText(ch, cx, cy);
      ctx.fillText(ch, cx, cy);
      x += w;
    });

    // 进度点
    const progress = `${syncIndex + 1}/${syncChars.length}`;
    ctx.font = '700 14px "Segoe UI", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.strokeStyle = 'transparent';
    ctx.fillText(progress, W / 2, bottomY + 36);

    void past;
    void cur;
    void next;
    void maxWidth;
  } else if (staticCaption) {
    // 静态多行字幕
    const lines = wrapCaption(staticCaption, maxWidth, '900 30px "Microsoft YaHei", "PingFang SC", sans-serif');
    ctx.font = '900 30px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#333';
    ctx.fillStyle = '#fff';
    const startY = bottomY - (lines.length - 1) * 18;
    lines.forEach((line, i) => {
      ctx.strokeText(line, W / 2, startY + i * 36);
      ctx.fillText(line, W / 2, startY + i * 36);
    });
  }

  ctx.restore();
}

function wrapCaption(text, maxWidth, font) {
  ctx.font = font;
  const chars = Array.from(String(text || ''));
  const lines = [];
  let line = '';
  for (const ch of chars) {
    const trial = line + ch;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length >= 4) break;
    } else {
      line = trial;
    }
  }
  if (line && lines.length < 4) lines.push(line);
  if (lines.length === 4 && syncChars.length === 0 && text.length > lines.join('').length) {
    lines[3] = lines[3].slice(0, Math.max(1, lines[3].length - 1)) + '…';
  }
  return lines.length ? lines : [''];
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#00c853';
  ctx.fillRect(0, 0, W, H);

  const cx = W * 0.48;
  const cy = H * 0.44;
  const bob = Math.sin(bobPhase) * (speaking ? 5 : 2.5);
  const scale = 1.62;

  drawBananaBody(cx, cy + bob, scale);
  drawArmSpeaker(cx, cy + bob, scale);
  drawArmPeace(cx, cy + bob, scale);
  drawFace(cx, cy + bob, scale);
  drawVideoTitleOnCanvas();
  drawCaptionOnCanvas();
}

/* ========== 动画循环 ========== */

function tick(ts) {
  bobPhase += speaking ? 0.14 : 0.045;
  gesturePhase += speaking ? 0.11 : 0.035;

  // 比耶手抬起幅度：说话时更明显，并随嘴型轻微联动
  const targetLift = speaking ? 0.55 + mouthOpen * 0.45 : 0.15;
  peaceLift += (targetLift - peaceLift) * 0.12;
  speakerSway = Math.sin(gesturePhase * 0.9) * (speaking ? 1 : 0.35);

  blinkT += 1;
  if (blinkT > 180 && Math.random() < 0.02) {
    eyesClosed = 1;
    blinkT = 0;
  }
  if (eyesClosed > 0) {
    eyesClosed -= 0.15;
    if (eyesClosed < 0) eyesClosed = 0;
  }

  if (lipSyncActive && analyser) {
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i];
    const avg = sum / data.length / 255;
    mouthOpen = Math.min(1, avg * 2.8);
    mouthShape = mouthOpen > 0.55 ? 2 : mouthOpen > 0.28 ? 1 : 3;
    speaking = mouthOpen > 0.08;
  }

  draw();
  animId = requestAnimationFrame(tick);
}

/* ========== 口播：数字 / 文案 ========== */

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function speakText(text, rate = 1) {
  return new Promise((resolve) => {
    if (!window.speechSynthesis) {
      resolve();
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    u.rate = rate;
    u.pitch = 1.15;
    const voices = window.speechSynthesis.getVoices();
    const zh = voices.find((v) => /zh|Chinese/i.test(v.lang));
    if (zh) u.voice = zh;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

/**
 * 一字一开合：只做一次「张开→闭合」，不会抖好几下。
 */
async function flapMouth(shape, durationMs) {
  mouthShape = shape;
  speaking = true;
  const ms = Math.max(60, durationMs);
  const steps = Math.max(4, Math.floor(ms / 16));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // 半个正弦：0→1→0，正好一次开合
    mouthOpen = Math.sin(t * Math.PI);
    await sleep(ms / steps);
  }
  mouthOpen = 0;
  speaking = false;
}

/** 语速：1 = 基准，越大越快。节拍 = baseBeatMs / speed */
let speechSpeed = 1.8;
const BASE_BEAT_MS = 200;
const BASE_GAP_MS = 40;

function resolveTiming(opts = {}) {
  const speed = Math.max(0.6, Math.min(3.5, Number(opts.speed) || speechSpeed || 1.8));
  const beatMs = Math.max(70, Math.round((opts.beatMs ?? BASE_BEAT_MS) / speed));
  const gapMs = Math.max(10, Math.round((opts.gapMs ?? BASE_GAP_MS) / speed));
  const voiceRate = Math.max(0.7, Math.min(2, speed * 0.95));
  return { speed, beatMs, gapMs, voiceRate };
}

/** 去掉空白后的字数：100 字 → 嘴型循环 10 遍 1–10 */
function countSpeechChars(text) {
  return String(text || '').replace(/\s+/g, '').length;
}

function loopsForText(text) {
  const n = countSpeechChars(text);
  return Math.max(1, Math.ceil(n / 10));
}

/**
 * 循环嘴型读 1–10（试听单遍时用）。
 * 文案口播请用 speakScript：一字一拍与嘴型同步。
 */
async function speakDigits(opts = {}) {
  const list = opts.digits || DIGITS;
  const { beatMs, gapMs, voiceRate, speed } = resolveTiming(opts);
  const withVoice = opts.voice === true;
  const loops = Math.max(1, Math.min(200, Number(opts.loops) || 1));

  for (let round = 1; round <= loops; round++) {
    setHud(loops > 1 ? `嘴型 1–10 · 第 ${round}/${loops} 遍 · ${speed.toFixed(1)}x` : `口播 1–10 · ${speed.toFixed(1)}x`);
    for (const d of list) {
      setCaption(opts.showCn ? `${d}  ${DIGIT_CN[d] || ''}` : d);
      const shape = DIGIT_SHAPE[d] || 2;
      const utter = DIGIT_CN[d] || d;
      // 不 await TTS，避免一字被拖成好几拍
      if (withVoice) speakText(utter, voiceRate);
      await flapMouth(shape, beatMs);
      await sleep(gapMs);
    }
  }

  mouthOpen = 0;
  speaking = false;
  setCaption('香蕉一响快乐登场');
  setHud(loops > 1 ? `嘴型循环完成（${loops} 遍）` : '口播完成');
  if (!opts.silentDone) {
    ipcRenderer.send('banana-anchor-done', { mode: 'digits', loops });
  }
}

/**
 * 文案口播：每个字 = 一次开合嘴型（1→2→…→10 循环）。
 * 字幕当前字高亮；语速由 speed 控制。
 */
async function speakScript(text, opts = {}) {
  const raw = String(text || '').trim();
  if (!raw) {
    setHud('文案为空');
    return;
  }
  const chars = speechCharList(raw);
  const total = chars.length;
  const loops = Math.max(1, Math.ceil(total / 10));
  const withVoice = opts.voice !== false;
  const { beatMs, gapMs, voiceRate, speed } = resolveTiming(opts);

  setHud(`${total} 字 · ${speed.toFixed(1)}x · 一字一开合（约 ${loops} 遍 1–10）`);

  // 整段 TTS 并行，嘴型按节拍走，不被逐字语音拖慢
  const voiceP = withVoice ? speakText(raw, voiceRate) : Promise.resolve();

  for (let i = 0; i < total; i++) {
    const d = DIGITS[i % 10];
    const shape = DIGIT_SHAPE[d] || 2;
    setCaptionSync(chars, i);
    setHud(`${i + 1}/${total} · 嘴型 ${d} · ${speed.toFixed(1)}x`);
    await flapMouth(shape, beatMs);
    await sleep(gapMs);
  }

  if (withVoice) await voiceP;
  mouthOpen = 0;
  speaking = false;
  setCaption(raw);
  setHud(`文案口播完成（${total} 字 / ${speed.toFixed(1)}x）`);
  ipcRenderer.send('banana-anchor-done', { mode: 'script', chars: total, loops, speed });
}

/**
 * 音频 + 字幕嘴型同步：按字数均分音频时长，每拍推进一字 + 对应 1–10 嘴型。
 */
async function speakScriptWithAudio(text, audioPath, opts = {}) {
  const raw = String(text || '').trim();
  if (!raw) {
    setHud('文案为空');
    return;
  }
  const chars = speechCharList(raw);
  const total = chars.length;
  const loops = Math.max(1, Math.ceil(total / 10));

  stopLipSync();
  ensureAudio();
  const audioBuf = await decodeAudioFile(audioPath);
  const durationMs = audioBuf.duration * 1000;
  const beatMs = Math.max(120, Math.min(500, (durationMs / total) * 0.82));
  const gap = Math.max(20, beatMs * 0.12);

  setHud(`${total} 字 + 音频 · 每拍 ${(beatMs / 1000).toFixed(2)}s`);

  audioSource = audioCtx.createBufferSource();
  audioSource.buffer = audioBuf;
  audioSource.connect(audioCtx.destination);
  const audioDone = new Promise((resolve) => {
    audioSource.onended = () => resolve();
  });
  audioSource.start(0);

  for (let i = 0; i < total; i++) {
    const d = DIGITS[i % 10];
    const shape = DIGIT_SHAPE[d] || 2;
    setCaptionSync(chars, i);
    setHud(`字幕 ${i + 1}/${total} · 嘴型 ${d}`);
    await flapMouth(shape, beatMs);
    await sleep(gap);
  }

  await audioDone;
  mouthOpen = 0;
  speaking = false;
  setCaption(raw);
  setHud(`文案+音频完成（${total} 字 / 嘴型 ${loops} 遍）`);
  ipcRenderer.send('banana-anchor-done', { mode: 'script', chars: total, loops });
}

/* ========== 音频驱动嘴型 ========== */

async function decodeAudioFile(filePath) {
  ensureAudio();
  const buf = fs.readFileSync(filePath);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return audioCtx.decodeAudioData(ab.slice(0));
}

/** 只播音频，不驱动嘴型（嘴型由 1–10 循环负责） */
async function playAudioOnly(filePath) {
  stopLipSync();
  ensureAudio();
  const audioBuf = await decodeAudioFile(filePath);
  audioSource = audioCtx.createBufferSource();
  audioSource.buffer = audioBuf;
  audioSource.connect(audioCtx.destination);
  return new Promise((resolve) => {
    audioSource.onended = () => resolve();
    audioSource.start(0);
  });
}

async function playAudioLipSync(filePath) {
  stopLipSync();
  ensureAudio();
  const audioBuf = await decodeAudioFile(filePath);

  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 256;
  audioSource = audioCtx.createBufferSource();
  audioSource.buffer = audioBuf;
  audioSource.connect(analyser);
  analyser.connect(audioCtx.destination);

  lipSyncActive = true;
  speaking = true;
  setHud('音频口型同步中…');
  setCaption(path.basename(filePath));

  return new Promise((resolve) => {
    audioSource.onended = () => {
      stopLipSync();
      setHud('音频播放完成');
      ipcRenderer.send('banana-anchor-done', { mode: 'audio' });
      resolve();
    };
    audioSource.start(0);
  });
}

function stopLipSync() {
  lipSyncActive = false;
  try { audioSource && audioSource.stop(); } catch (_) { /* */ }
  audioSource = null;
  analyser = null;
  mouthOpen = 0;
  speaking = false;
}

/* ========== 录制导出（canvas → webm） ========== */

let mediaRecorder = null;
let recordedChunks = [];

function startRecording() {
  recordedChunks = [];
  stageEl.classList.add('exporting');
  const stream = canvas.captureStream(30);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  mediaRecorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
  mediaRecorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) recordedChunks.push(e.data);
  };
  mediaRecorder.start(100);
  setHud('录制中…');
}

function stopRecording() {
  return new Promise((resolve, reject) => {
    if (!mediaRecorder || mediaRecorder.state === 'inactive') {
      stageEl.classList.remove('exporting');
      resolve(null);
      return;
    }
    mediaRecorder.onstop = async () => {
      stageEl.classList.remove('exporting');
      try {
        const blob = new Blob(recordedChunks, { type: 'video/webm' });
        const buf = Buffer.from(await blob.arrayBuffer());
        resolve(buf);
      } catch (e) {
        reject(e);
      }
    };
    mediaRecorder.stop();
  });
}

async function recordDigitsAndSave(tempWebmPath) {
  startRecording();
  await sleep(200);
  await speakDigits({ voice: true, gapMs: 200 });
  await sleep(400);
  const buf = await stopRecording();
  if (!buf) throw new Error('录制失败');
  fs.writeFileSync(tempWebmPath, buf);
  return tempWebmPath;
}

async function recordScriptAndSave(text, tempWebmPath, opts = {}) {
  startRecording();
  await sleep(200);
  // 导出无 TTS，节拍跟语速走，一字一开合
  await speakScript(text, { voice: false, speed: opts.speed || speechSpeed });
  await sleep(400);
  const buf = await stopRecording();
  if (!buf) throw new Error('录制失败');
  fs.writeFileSync(tempWebmPath, buf);
  return tempWebmPath;
}

/* ========== IPC ========== */

ipcRenderer.on('banana-anchor-cmd', async (_e, cmd) => {
  try {
    if (!cmd || !cmd.type) return;
    if (cmd.type === 'idle') {
      window.speechSynthesis && window.speechSynthesis.cancel();
      stopLipSync();
      mouthOpen = 0;
      speaking = false;
      syncChars = [];
      syncIndex = -1;
      setCaption('香蕉一响快乐登场');
      setHud('就绪');
    } else if (cmd.type === 'set-speed') {
      speechSpeed = Math.max(0.6, Math.min(3.5, Number(cmd.speed) || 1.8));
      setHud(`语速 ${speechSpeed.toFixed(1)}x`);
    } else if (cmd.type === 'set-title') {
      videoTitle = String(cmd.title || '').trim() || '香蕉一响快乐登场';
      setHud('标题已更新');
    } else if (cmd.type === 'digits') {
      if (cmd.speed != null) speechSpeed = Number(cmd.speed) || speechSpeed;
      if (cmd.title != null) videoTitle = String(cmd.title || '').trim() || videoTitle;
      await speakDigits(cmd);
    } else if (cmd.type === 'script') {
      if (cmd.speed != null) speechSpeed = Number(cmd.speed) || speechSpeed;
      if (cmd.title != null) videoTitle = String(cmd.title || '').trim() || videoTitle;
      await speakScript(cmd.text || '', cmd);
    } else if (cmd.type === 'audio') {
      if (cmd.path) await playAudioLipSync(cmd.path);
    } else if (cmd.type === 'script-audio') {
      if (cmd.speed != null) speechSpeed = Number(cmd.speed) || speechSpeed;
      if (cmd.title != null) videoTitle = String(cmd.title || '').trim() || videoTitle;
      if (!cmd.audioPath) {
        await speakScript(cmd.text || '', { voice: false, speed: speechSpeed });
      } else {
        await speakScriptWithAudio(cmd.text || '', cmd.audioPath, { speed: speechSpeed });
      }
    } else if (cmd.type === 'record-digits') {
      if (cmd.speed != null) speechSpeed = Number(cmd.speed) || speechSpeed;
      if (cmd.title != null) videoTitle = String(cmd.title || '').trim() || videoTitle;
      await recordDigitsAndSave(cmd.tempWebm);
      ipcRenderer.send('banana-anchor-record-done', { ok: true, path: cmd.tempWebm });
    } else if (cmd.type === 'record-script') {
      if (cmd.speed != null) speechSpeed = Number(cmd.speed) || speechSpeed;
      if (cmd.title != null) videoTitle = String(cmd.title || '').trim() || videoTitle;
      await recordScriptAndSave(cmd.text || '', cmd.tempWebm, { speed: speechSpeed });
      ipcRenderer.send('banana-anchor-record-done', { ok: true, path: cmd.tempWebm });
    } else if (cmd.type === 'set-caption') {
      setCaption(cmd.text || '');
    }
  } catch (err) {
    setHud(`错误：${err.message}`);
    ipcRenderer.send('banana-anchor-record-done', { ok: false, error: err.message });
  }
});

window.addEventListener('resize', resize);
if (window.speechSynthesis) {
  window.speechSynthesis.getVoices();
  window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}

resize();
setCaption('香蕉一响快乐登场');
setHud('就绪');
animId = requestAnimationFrame(tick);
ipcRenderer.send('banana-anchor-ready');
