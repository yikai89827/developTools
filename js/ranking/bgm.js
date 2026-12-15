const fs = require('fs');
const path = require('path');

function getBgmDir() {
  // 开发态 / asar 内
  let dir = path.join(__dirname, '../../assets/ranking-bgm');
  // 打包后优先用 asar.unpacked（外部 ffmpeg 可读）
  if (dir.includes('app.asar')) {
    const unpacked = dir.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) return unpacked;
  }
  return dir;
}

function listBgmTracks() {
  const dir = getBgmDir();
  if (!fs.existsSync(dir)) return [];

  const manifestPath = path.join(dir, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const list = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      return list
        .map((t) => ({
          ...t,
          path: path.join(dir, t.file),
        }))
        .filter((t) => fs.existsSync(t.path));
    } catch (_) { /* fall through */ }
  }

  return fs.readdirSync(dir)
    .filter((f) => /\.(wav|mp3|m4a|aac)$/i.test(f))
    .map((f) => ({
      id: f.replace(/\.[^.]+$/, ''),
      file: f,
      name: f,
      path: path.join(dir, f),
    }));
}

function pickRandomBgm() {
  const tracks = listBgmTracks();
  if (!tracks.length) return null;
  return tracks[Math.floor(Math.random() * tracks.length)];
}

/**
 * 把 BGM 拷到系统临时目录，确保外部 ffmpeg 一定能读到
 *（asar 内路径 ffmpeg.exe 无法直接打开）
 */
function materializeBgmForFfmpeg(trackPath, tempDir) {
  const src = String(trackPath || '');
  if (!src || !fs.existsSync(src)) {
    throw new Error('BGM 文件不存在');
  }
  // 已在真实磁盘且不在 asar 内
  if (!src.includes('app.asar') && fs.existsSync(src)) {
    return src;
  }
  const unpacked = src.replace('app.asar', 'app.asar.unpacked');
  if (unpacked !== src && fs.existsSync(unpacked)) {
    return unpacked;
  }
  fs.mkdirSync(tempDir, { recursive: true });
  const dest = path.join(tempDir, path.basename(src));
  fs.copyFileSync(src, dest); // Electron fs 可读 asar
  return dest;
}

module.exports = {
  getBgmDir,
  listBgmTracks,
  pickRandomBgm,
  materializeBgmForFfmpeg,
};
