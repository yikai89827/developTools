const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app, ipcMain } = require('electron');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function runFfmpeg(ffmpegPath, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegPath, args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(err.slice(-800) || `ffmpeg 退出码 ${code}`));
    });
  });
}

/**
 * 录制香蕉主播 webm → mp4，并可按 copies 倍速拼接时长。
 */
async function exportBananaVideo(opts) {
  const {
    win,
    filePath,
    resolveFfmpegPath,
    sendCmd,
    mode = 'digits',
    text = '',
    copies = 1,
    speed = 1.8,
    title = '',
    onProgress = () => {},
  } = opts;

  const ffmpegPath = resolveFfmpegPath();
  if (!ffmpegPath) throw new Error('未找到 ffmpeg，无法导出视频');
  if (!win || win.isDestroyed()) throw new Error('主播窗口未打开');

  fs.mkdirSync(path.dirname(filePath), { recursive: true });

  const jobId = `banana-${Date.now()}`;
  const tempDir = path.join(app.getPath('temp'), jobId);
  fs.mkdirSync(tempDir, { recursive: true });
  const tempWebm = path.join(tempDir, 'clip.webm');
  const tempMp4 = path.join(tempDir, 'clip.mp4');
  const listFile = path.join(tempDir, 'concat.txt');

  try {
    win.setAlwaysOnTop(true);
    win.setSize(540, 960);
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  } catch (_) { /* ignore */ }

  await sleep(350);
  onProgress('开始录制口播…');

  // 字数多时循环遍数多，超时按 copies/文案放宽（最长 20 分钟）
  const recordTimeoutMs = Math.min(20 * 60 * 1000, Math.max(180000, copies * 90000));

  const recordDone = new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('录制超时'));
    }, recordTimeoutMs);

    function cleanup() {
      clearTimeout(timer);
      ipcMain.removeListener('banana-anchor-record-done', onDone);
    }

    function onDone(_e, result) {
      cleanup();
      if (result?.ok) resolve(result);
      else reject(new Error(result?.error || '录制失败'));
    }

    ipcMain.on('banana-anchor-record-done', onDone);
  });

  if (mode === 'script') {
    sendCmd({ type: 'record-script', text, tempWebm, speed, title });
  } else {
    sendCmd({ type: 'record-digits', tempWebm, speed, title });
  }

  await recordDone;
  onProgress('转码 MP4…');

  await runFfmpeg(ffmpegPath, [
    '-y',
    '-i', tempWebm,
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-an',
    '-movflags', '+faststart',
    tempMp4,
  ]);

  const n = Math.max(1, Math.min(50, Number(copies) || 1));
  if (n === 1) {
    fs.copyFileSync(tempMp4, filePath);
  } else {
    onProgress(`拼接 ${n} 份…`);
    const lines = [];
    for (let i = 0; i < n; i++) {
      lines.push(`file '${tempMp4.replace(/\\/g, '/')}'`);
    }
    fs.writeFileSync(listFile, lines.join('\n'), 'utf8');
    await runFfmpeg(ffmpegPath, [
      '-y',
      '-f', 'concat',
      '-safe', '0',
      '-i', listFile,
      '-c', 'copy',
      filePath,
    ]);
  }

  onProgress('导出完成');
  cleanupDir(tempDir);
  return { ok: true, path: filePath, copies: n };
}

function cleanupDir(dir) {
  try {
    if (!fs.existsSync(dir)) return;
    for (const f of fs.readdirSync(dir)) {
      try { fs.unlinkSync(path.join(dir, f)); } catch (_) { /* */ }
    }
    fs.rmdirSync(dir);
  } catch (_) { /* */ }
}

module.exports = { exportBananaVideo };
