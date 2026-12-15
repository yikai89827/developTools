const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { app, ipcMain } = require('electron');
const { pickRandomBgm, materializeBgmForFfmpeg } = require('./bgm');

/**
 * 排名动画导出：抓帧落盘 → ffmpeg 合成 → 随机 BGM。
 * 不使用 stdin 管道，避免 Windows 上 write EOF 打崩主进程。
 */
function exportRankingVideo(opts) {
  const {
    win,
    filePath,
    resolveFfmpegPath,
    sendCmd,
    fps = 30,
    onProgress = () => {},
  } = opts;

  return new Promise(async (resolve, reject) => {
    const ffmpegPath = resolveFfmpegPath();
    if (!ffmpegPath) {
      reject(new Error('未找到 ffmpeg，无法导出视频'));
      return;
    }
    if (!win || win.isDestroyed()) {
      reject(new Error('动画窗口未打开'));
      return;
    }

    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
    } catch (_) { /* ignore */ }

    const exportW = 540;
    const exportH = 960;
    try {
      win.setAlwaysOnTop(true);
      win.setSize(exportW, exportH);
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    } catch (_) { /* ignore */ }

    await sleep(400);

    const jobId = `ranking-${Date.now()}`;
    const framesDir = path.join(app.getPath('temp'), jobId);
    const tempSilent = path.join(app.getPath('temp'), `${jobId}.mp4`);
    fs.mkdirSync(framesDir, { recursive: true });

    let stopped = false;
    let settled = false;
    let frameCount = 0;
    let captureTimer = null;
    let writing = false;

    const frameInterval = Math.round(1000 / fps);

    function cleanupListeners() {
      ipcMain.removeListener('ranking-reel-export-done', onExportDone);
    }

    function cleanupTemp() {
      try {
        if (fs.existsSync(tempSilent)) fs.unlinkSync(tempSilent);
      } catch (_) { /* ignore */ }
      try {
        if (fs.existsSync(framesDir)) {
          for (const f of fs.readdirSync(framesDir)) {
            try { fs.unlinkSync(path.join(framesDir, f)); } catch (_) { /* ignore */ }
          }
          fs.rmdirSync(framesDir);
        }
      } catch (_) { /* ignore */ }
    }

    function finish(ok, err, extra = {}) {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimeout);
      cleanupListeners();
      if (captureTimer) {
        clearTimeout(captureTimer);
        captureTimer = null;
      }
      if (ok) resolve({ ok: true, path: filePath, frames: frameCount, ...extra });
      else {
        cleanupTemp();
        reject(err || new Error('导出失败'));
      }
    }

    function framePath(n) {
      return path.join(framesDir, `frame_${String(n).padStart(5, '0')}.jpg`);
    }

    /** 统计从 1 开始的连续帧数（ffmpeg 序列遇缺口会直接停） */
    function countContiguousFrames() {
      let n = 0;
      while (fs.existsSync(framePath(n + 1))) n += 1;
      return n;
    }

    /** 用最后一帧（完整揭榜）复制补齐，保证 ≥7 秒 */
    function padFramesToMin(minFrames) {
      frameCount = countContiguousFrames();
      if (frameCount < 1) return;
      const lastBuf = fs.readFileSync(framePath(frameCount));
      while (frameCount < minFrames) {
        frameCount += 1;
        fs.writeFileSync(framePath(frameCount), lastBuf);
      }
    }

    /**
     * 完整揭榜帧做封面：
     * - 另存 cover，写入 attached_pic
     * - 把首帧替换为完整榜（仅 1 帧，几乎不影响观感，资源管理器缩略图正确）
     * 不再整体挪帧，避免序列断档导致时长变短
     */
    function prepareCoverFrame() {
      frameCount = countContiguousFrames();
      if (frameCount < 1) return null;
      const coverSrc = framePath(frameCount);
      const coverJpg = path.join(framesDir, '_cover.jpg');
      fs.copyFileSync(coverSrc, coverJpg);
      // 首帧 = 完整榜（封面）；原首帧丢弃影响可忽略（33ms）
      fs.copyFileSync(coverJpg, framePath(1));
      return coverJpg;
    }

    async function attachCoverArt(videoPath, coverJpg) {
      if (!coverJpg || !fs.existsSync(coverJpg) || !fs.existsSync(videoPath)) return videoPath;
      const withCover = path.join(
        app.getPath('temp'),
        `ranking-cover-${Date.now()}.mp4`
      );
      try {
        await runFfmpeg(ffmpegPath, [
          '-y',
          '-i', videoPath.replace(/\\/g, '/'),
          '-i', coverJpg.replace(/\\/g, '/'),
          '-map', '0',
          '-map', '1',
          '-c', 'copy',
          '-c:v:1', 'mjpeg',
          '-disposition:v:1', 'attached_pic',
          withCover.replace(/\\/g, '/'),
        ]);
        fs.copyFileSync(withCover, videoPath);
        try { fs.unlinkSync(withCover); } catch (_) { /* ignore */ }
      } catch (_) {
        // 封面写入失败不影响成片
        try { if (fs.existsSync(withCover)) fs.unlinkSync(withCover); } catch (__) { /* ignore */ }
      }
      return videoPath;
    }

    async function encodeAndMux() {
      const minFrames = Math.ceil(fps * 7); // 7 秒保底
      // 等当前写盘结束
      let n = 0;
      while (writing && n < 50) {
        await sleep(50);
        n += 1;
      }

      frameCount = countContiguousFrames();
      onProgress(`对齐时长… 连续 ${frameCount} 帧 → 目标 ${minFrames}（7秒）`);
      padFramesToMin(minFrames);
      frameCount = countContiguousFrames();

      if (frameCount < 3) {
        finish(false, new Error('有效帧太少，无法导出'));
        return;
      }

      onProgress('设置完整揭榜封面…');
      const coverJpg = prepareCoverFrame();

      onProgress(`合成视频中… ${frameCount} 帧 / ${(frameCount / fps).toFixed(1)}s`);
      const patternArg = path.join(framesDir, 'frame_%05d.jpg').replace(/\\/g, '/');
      const outSilent = tempSilent.replace(/\\/g, '/');
      const encodeArgs = [
        '-y',
        '-framerate', String(fps),
        '-start_number', '1',
        '-i', patternArg,
        '-frames:v', String(frameCount),
        '-vf', `scale=${exportW}:${exportH}:flags=lanczos,format=yuv420p`,
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '23',
        '-pix_fmt', 'yuv420p',
        '-an',
        '-movflags', '+faststart',
        outSilent,
      ];
      try {
        await runFfmpeg(ffmpegPath, encodeArgs);
      } catch (e1) {
        onProgress('libx264 失败，改用兼容编码…');
        try {
          await runFfmpeg(ffmpegPath, [
            '-y',
            '-framerate', String(fps),
            '-start_number', '1',
            '-i', patternArg,
            '-frames:v', String(frameCount),
            '-vf', `scale=${exportW}:${exportH}:flags=bilinear,format=yuv420p`,
            '-c:v', 'mpeg4',
            '-q:v', '5',
            '-an',
            outSilent,
          ]);
        } catch (e2) {
          finish(false, new Error(`${e1.message}\n回退也失败：${e2.message}`));
          return;
        }
      }

      if (!fs.existsSync(tempSilent) || fs.statSync(tempSilent).size < 1000) {
        finish(false, new Error('视频合成失败：输出文件无效'));
        return;
      }

      try {
        onProgress('混入背景音乐…');
        const bgmInfo = await muxBgm(ffmpegPath, tempSilent, filePath, frameCount / fps, onProgress);
        await attachCoverArt(filePath, coverJpg);
        cleanupTemp();
        onProgress(`完成 · ${(frameCount / fps).toFixed(1)}s · ${frameCount} 帧${bgmInfo ? ` · BGM ${bgmInfo.name}` : ''}`);
        finish(true, null, { bgm: bgmInfo ? bgmInfo.name : null });
      } catch (e) {
        try {
          fs.copyFileSync(tempSilent, filePath);
          await attachCoverArt(filePath, coverJpg);
          cleanupTemp();
          onProgress(`完成（无 BGM）· ${(frameCount / fps).toFixed(1)}s：${e.message}`);
          finish(true, null, { bgm: null, bgmError: e.message });
        } catch (e2) {
          finish(false, e2);
        }
      }
    }

    function beginEnd() {
      if (stopped) return;
      stopped = true;
      if (captureTimer) {
        clearTimeout(captureTimer);
        captureTimer = null;
      }
      encodeAndMux();
    }

    function onExportDone() {
      onProgress('动画播完，正在收尾…');
      // 先停采，再补帧，避免和 captureLoop 抢写造成序号断档
      beginEnd();
    }

    ipcMain.on('ranking-reel-export-done', onExportDone);

    const hardTimeout = setTimeout(() => {
      if (!stopped) {
        onProgress('超时，强制结束并合成…');
        beginEnd();
      }
    }, 180000);

    async function captureLoop() {
      if (stopped) return;
      try {
        if (!win.isDestroyed()) {
          writing = true;
          const img = await win.webContents.capturePage();
          const jpg = img.toJPEG(82);
          frameCount += 1;
          const name = `frame_${String(frameCount).padStart(5, '0')}.jpg`;
          await fs.promises.writeFile(path.join(framesDir, name), jpg);
          writing = false;
          if (frameCount % 30 === 0) {
            onProgress(`录制中… ${Math.round(frameCount / fps)}s · ${frameCount} 帧`);
          }
        }
      } catch (e) {
        writing = false;
        if (!stopped) {
          stopped = true;
          finish(false, e);
          return;
        }
      }
      if (!stopped) {
        captureTimer = setTimeout(captureLoop, frameInterval);
      }
    }

    onProgress('开始录制动画…');
    captureLoop();
    await sleep(200);
    const started = sendCmd('export-play');
    if (!started) {
      stopped = true;
      finish(false, new Error('无法向动画窗口发送导出指令'));
    }
  });
}

async function muxBgm(ffmpegPath, silentVideo, outPath, durationHint, onProgress) {
  const track = pickRandomBgm();
  if (!track) {
    onProgress && onProgress('未找到 BGM 资源，导出无声视频');
    fs.copyFileSync(silentVideo, outPath);
    return null;
  }

  onProgress && onProgress(`配乐：${track.name}`);

  const bgmTempDir = path.join(app.getPath('temp'), `ranking-bgm-${Date.now()}`);
  let bgmFile;
  try {
    bgmFile = materializeBgmForFfmpeg(track.path, bgmTempDir);
  } catch (e) {
    throw new Error(`准备 BGM 失败：${e.message}`);
  }

  const probed = await probeDuration(ffmpegPath, silentVideo);
  const durationSec = Math.max(7, Number(durationHint) || 0, probed || 0);
  const fadeOutStart = Math.max(0.5, durationSec - 1.8);
  const filterComplex = `[1:a]volume=0.55,afade=t=in:st=0:d=0.6,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=1.6[a]`;

  const args = [
    '-y',
    '-i', silentVideo.replace(/\\/g, '/'),
    '-stream_loop', '-1',
    '-i', bgmFile.replace(/\\/g, '/'),
    '-filter_complex', filterComplex,
    '-map', '0:v:0',
    '-map', '[a]',
    '-c:v', 'copy',
    '-c:a', 'aac',
    '-b:a', '192k',
    // 用视频时长卡死，避免 -shortest 偶发裁短
    '-t', durationSec.toFixed(3),
    '-movflags', '+faststart',
    outPath.replace(/\\/g, '/'),
  ];

  try {
    await runFfmpeg(ffmpegPath, args);
    if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 2000) {
      throw new Error('混音输出文件无效');
    }
    return {
      id: track.id,
      name: track.name,
      file: track.file,
    };
  } finally {
    try {
      if (fs.existsSync(bgmTempDir)) {
        for (const f of fs.readdirSync(bgmTempDir)) {
          try { fs.unlinkSync(path.join(bgmTempDir, f)); } catch (_) { /* ignore */ }
        }
        fs.rmdirSync(bgmTempDir);
      }
    } catch (_) { /* ignore */ }
  }
}

function probeDuration(ffmpegPath, file) {
  return new Promise((resolve) => {
    const proc = spawn(ffmpegPath, ['-i', file], { windowsHide: true });
    let stderr = '';
    // 防止偶发管道错误冒泡
    if (proc.stdin) proc.stdin.on('error', () => {});
    if (proc.stdout) proc.stdout.on('error', () => {});
    proc.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
    proc.stderr.on('error', () => {});
    proc.on('close', () => {
      const m = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
      if (!m) {
        resolve(20);
        return;
      }
      const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
      resolve(Number.isFinite(sec) && sec > 0 ? sec : 20);
    });
    proc.on('error', () => resolve(20));
  });
}

function runFfmpeg(ffmpegPath, args) {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let stderr = '';
    if (proc.stdin) proc.stdin.on('error', () => {});
    proc.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
    proc.stderr.on('error', () => {});
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg 失败 (code=${code}): ${stderr.slice(-400)}`));
    });
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

module.exports = { exportRankingVideo };
