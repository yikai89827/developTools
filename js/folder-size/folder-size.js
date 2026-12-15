const fs = require('fs');
const path = require('path');

const MIN_ENTRY_SIZE = 1024 * 1024;
const CONFIG_FILE = path.join(
  (process.env.APPDATA || process.env.HOME || '.'),
  'dev-tools-folder-size.json'
);

function loadConfig() {
  const fallback = { favorites: [], history: [] };
  try {
    if (!fs.existsSync(CONFIG_FILE)) return fallback;
    const config = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf-8'));
    return {
      favorites: Array.isArray(config.favorites)
        ? [...new Set(config.favorites.filter(item => typeof item === 'string' && item.trim()))]
        : [],
      history: Array.isArray(config.history)
        ? config.history.filter(item => item && typeof item.rootPath === 'string' &&
          Number.isFinite(item.timestamp) && Number.isFinite(item.totalSize))
        : []
    };
  } catch (error) {
    console.error('[folder-size] 读取配置失败:', error.message);
    return fallback;
  }
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
}

function loadFavorites() {
  return loadConfig().favorites;
}

function saveFavorites(favorites) {
  const config = loadConfig();
  config.favorites = favorites;
  saveConfig(config);
}

function loadHistory(directoryPath) {
  const normalizedPath = path.resolve(String(directoryPath || '').trim());
  return loadConfig().history
    .filter(item => item.rootPath === normalizedPath)
    .sort((a, b) => a.timestamp - b.timestamp);
}

function saveAnalysisHistory(result) {
  const config = loadConfig();
  config.history.push({
    rootPath: result.rootPath,
    timestamp: Date.now(),
    totalSize: result.totalSize,
    fileCount: result.fileCount,
    directoryCount: result.directoryCount,
    ignoredCount: result.ignoredCount,
    elapsedMs: result.elapsedMs
  });
  saveConfig(config);
  return loadHistory(result.rootPath);
}

async function scanDirectory(directoryPath) {
  const result = { size: 0, fileCount: 0, directoryCount: 0, errorCount: 0 };
  let entries;
  try {
    entries = await fs.promises.readdir(directoryPath, { withFileTypes: true });
  } catch (error) {
    result.errorCount = 1;
    return result;
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const entryPath = path.join(directoryPath, entry.name);
    try {
      if (entry.isDirectory()) {
        const child = await scanDirectory(entryPath);
        result.size += child.size;
        result.fileCount += child.fileCount;
        result.directoryCount += child.directoryCount + 1;
        result.errorCount += child.errorCount;
      } else if (entry.isFile()) {
        const stat = await fs.promises.stat(entryPath);
        result.size += stat.size;
        result.fileCount += 1;
      }
    } catch (error) {
      result.errorCount += 1;
    }
  }
  return result;
}

async function analyzeFolder(rootPath) {
  const startedAt = Date.now();
  const normalizedPath = path.resolve(String(rootPath || '').trim());
  const rootStat = await fs.promises.stat(normalizedPath);
  if (!rootStat.isDirectory()) throw new Error('选择的路径不是文件夹');

  const entries = await fs.promises.readdir(normalizedPath, { withFileTypes: true });
  const result = {
    rootPath: normalizedPath,
    totalSize: 0,
    fileCount: 0,
    directoryCount: 0,
    folders: [],
    files: [],
    ignoredCount: 0,
    ignoredSize: 0,
    errorCount: 0,
    elapsedMs: 0,
    minSize: MIN_ENTRY_SIZE
  };

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const entryPath = path.join(normalizedPath, entry.name);
    try {
      if (entry.isDirectory()) {
        const stats = await scanDirectory(entryPath);
        result.totalSize += stats.size;
        result.fileCount += stats.fileCount;
        result.directoryCount += stats.directoryCount + 1;
        result.errorCount += stats.errorCount;

        if (stats.size >= MIN_ENTRY_SIZE) {
          result.folders.push({
            name: entry.name,
            path: entryPath,
            size: stats.size,
            fileCount: stats.fileCount,
            directoryCount: stats.directoryCount
          });
        } else {
          result.ignoredCount += 1;
          result.ignoredSize += stats.size;
        }
      } else if (entry.isFile()) {
        const stat = await fs.promises.stat(entryPath);
        result.totalSize += stat.size;
        result.fileCount += 1;
        if (stat.size >= MIN_ENTRY_SIZE) {
          result.files.push({ name: entry.name, path: entryPath, size: stat.size });
        } else {
          result.ignoredCount += 1;
          result.ignoredSize += stat.size;
        }
      }
    } catch (error) {
      result.errorCount += 1;
    }
  }

  result.folders.sort((a, b) => b.size - a.size);
  result.files.sort((a, b) => b.size - a.size);
  result.elapsedMs = Date.now() - startedAt;
  return result;
}

function registerFolderSizeHandlers(ipcMain, dialog, getMainWindow) {
  ipcMain.handle('folder-size-select-directory', async () => {
    const options = {
      title: '选择要分析的文件夹',
      properties: ['openDirectory']
    };
    const mainWindow = getMainWindow();
    const selected = mainWindow
      ? await dialog.showOpenDialog(mainWindow, options)
      : await dialog.showOpenDialog(options);
    return selected.canceled ? null : selected.filePaths[0];
  });

  ipcMain.handle('folder-size-analyze', async (event, directoryPath) => {
    if (!directoryPath || !String(directoryPath).trim()) throw new Error('请先选择文件夹');
    const result = await analyzeFolder(directoryPath);
    try {
      result.history = saveAnalysisHistory(result);
    } catch (error) {
      result.history = loadHistory(result.rootPath);
      result.historySaveError = error.message;
    }
    return result;
  });

  ipcMain.handle('folder-size-get-history', (event, directoryPath) => loadHistory(directoryPath));
  ipcMain.handle('folder-size-get-favorites', () => loadFavorites());

  ipcMain.handle('folder-size-add-favorite', async (event, directoryPath) => {
    try {
      const normalizedPath = path.resolve(String(directoryPath || '').trim());
      const stat = await fs.promises.stat(normalizedPath);
      if (!stat.isDirectory()) throw new Error('选择的路径不是文件夹');
      const favorites = loadFavorites();
      if (!favorites.includes(normalizedPath)) favorites.push(normalizedPath);
      saveFavorites(favorites);
      return { ok: true, favorites };
    } catch (error) {
      return { ok: false, error: error.message, favorites: loadFavorites() };
    }
  });

  ipcMain.handle('folder-size-remove-favorite', (event, directoryPath) => {
    try {
      const favorites = loadFavorites().filter(item => item !== directoryPath);
      saveFavorites(favorites);
      return { ok: true, favorites };
    } catch (error) {
      return { ok: false, error: error.message, favorites: loadFavorites() };
    }
  });
}

module.exports = { registerFolderSizeHandlers, analyzeFolder, loadHistory, saveAnalysisHistory };
