const { ipcRenderer } = require('electron');

let analyzing = false;

function $(id) {
  return document.getElementById(id);
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function setStatus(message, isError = false) {
  const status = $('folder-size-status');
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function formatTime(timestamp, short = false) {
  const date = new Date(timestamp);
  if (short) {
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hour = String(date.getHours()).padStart(2, '0');
    const minute = String(date.getMinutes()).padStart(2, '0');
    return `${month}-${day} ${hour}:${minute}`;
  }
  return date.toLocaleString('zh-CN', { hour12: false });
}

function drawHistoryChart(history) {
  const canvas = $('folder-size-chart');
  const width = Math.max(canvas.parentElement.clientWidth || 800, 500);
  const height = 260;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);
  ctx.clearRect(0, 0, width, height);

  const padding = { left: 82, right: 24, top: 20, bottom: 44 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const values = history.map(item => item.totalSize);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const margin = Math.max(min * 0.1, 1);
    min = Math.max(0, min - margin);
    max += margin;
  } else {
    const margin = (max - min) * 0.15;
    min = Math.max(0, min - margin);
    max += margin;
  }

  const points = history.map((item, index) => ({
    x: history.length === 1
      ? padding.left + chartWidth / 2
      : padding.left + chartWidth * index / (history.length - 1),
    y: padding.top + chartHeight * (max - item.totalSize) / (max - min)
  }));

  ctx.font = '11px sans-serif';
  for (let tick = 0; tick <= 4; tick++) {
    const y = padding.top + chartHeight * tick / 4;
    const value = max - (max - min) * tick / 4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();
    ctx.fillStyle = '#8b949e';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatSize(value), padding.left - 9, y);
  }

  if (history.length > 1) {
    ctx.strokeStyle = '#58d4c8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
  }

  points.forEach(point => {
    ctx.fillStyle = '#58d4c8';
    ctx.beginPath();
    ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  const labelIndexes = [...new Set([0, Math.floor((history.length - 1) / 2), history.length - 1])];
  ctx.fillStyle = '#8b949e';
  ctx.textBaseline = 'top';
  labelIndexes.forEach(index => {
    ctx.textAlign = index === 0 ? 'left' : index === history.length - 1 ? 'right' : 'center';
    ctx.fillText(formatTime(history[index].timestamp, true), points[index].x, height - padding.bottom + 14);
  });
}

function renderHistoryList(history) {
  const list = $('folder-size-history-list');
  list.innerHTML = '';
  history.slice(-8).reverse().forEach(item => {
    const index = history.indexOf(item);
    const previous = index > 0 ? history[index - 1] : null;
    const difference = previous ? item.totalSize - previous.totalSize : null;
    const row = document.createElement('div');
    row.className = 'folder-size-history-row';

    const time = document.createElement('span');
    time.textContent = formatTime(item.timestamp);
    const size = document.createElement('span');
    size.textContent = formatSize(item.totalSize);
    const change = document.createElement('span');
    if (difference === null) {
      change.textContent = '首次记录';
    } else if (difference === 0) {
      change.textContent = '无变化';
    } else {
      change.textContent = `${difference > 0 ? '+' : '-'}${formatSize(Math.abs(difference))}`;
      change.className = difference > 0 ? 'increase' : 'decrease';
    }
    row.append(time, size, change);
    list.appendChild(row);
  });
}

function renderHistory(history) {
  const section = $('folder-size-history-section');
  if (!history.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  $('folder-size-history-count').textContent = `（共 ${history.length} 次扫描，最近 8 次记录如下）`;
  drawHistoryChart(history);
  renderHistoryList(history);
}

async function showHistory(directoryPath) {
  try {
    const history = await ipcRenderer.invoke('folder-size-get-history', directoryPath);
    renderHistory(history);
  } catch (error) {
    $('folder-size-history-section').hidden = true;
  }
}

function renderFavorites(favorites) {
  const list = $('folder-size-favorites');
  list.innerHTML = '';
  if (!favorites.length) {
    list.innerHTML = '<div class="folder-size-empty">暂无常用文件夹，选择目录后点击「收藏当前」即可添加。</div>';
    return;
  }

  favorites.forEach(directoryPath => {
    const row = document.createElement('div');
    row.className = 'folder-size-favorite-row';

    const pathButton = document.createElement('button');
    pathButton.type = 'button';
    pathButton.className = 'folder-size-favorite-path';
    pathButton.textContent = directoryPath;
    pathButton.title = directoryPath;
    pathButton.addEventListener('click', () => {
      $('folder-size-path').value = directoryPath;
      showHistory(directoryPath);
      setStatus('已填入常用目录，点击「开始分析」执行。');
    });

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'folder-size-favorite-remove';
    removeButton.textContent = '删除';
    removeButton.addEventListener('click', async () => {
      const result = await ipcRenderer.invoke('folder-size-remove-favorite', directoryPath);
      renderFavorites(result.favorites || []);
      if (!result.ok) setStatus(result.error || '删除失败', true);
    });

    row.append(pathButton, removeButton);
    list.appendChild(row);
  });
}

function createResultRow(item, type, totalSize) {
  const row = document.createElement('div');
  row.className = 'folder-size-result-row';

  const name = document.createElement('div');
  name.className = 'folder-size-result-name';
  name.title = item.path;
  const icon = type === 'folder' ? '📁' : '📄';
  const detail = type === 'folder'
    ? `<span class="folder-size-result-detail">${item.fileCount} 个文件 · ${item.directoryCount} 个子文件夹</span>`
    : '';
  name.innerHTML = `<span>${icon}</span><div><div class="folder-size-result-label"></div>${detail}</div>`;
  name.querySelector('.folder-size-result-label').textContent = item.name;

  const size = document.createElement('div');
  size.className = 'folder-size-result-size';
  size.textContent = formatSize(item.size);

  const percent = document.createElement('div');
  percent.className = 'folder-size-result-percent';
  percent.textContent = totalSize > 0 ? `${(item.size / totalSize * 100).toFixed(1)}%` : '0%';

  row.append(name, size, percent);
  return row;
}

function renderResultGroup(containerId, items, type, totalSize) {
  const container = $(containerId);
  container.innerHTML = '';
  if (!items.length) {
    container.innerHTML = `<div class="folder-size-empty">没有 ≥1 MB 的${type === 'folder' ? '子文件夹' : '子文件'}</div>`;
    return;
  }
  items.forEach(item => container.appendChild(createResultRow(item, type, totalSize)));
}

function renderResult(result) {
  $('folder-size-results').hidden = false;
  $('folder-size-total').textContent = formatSize(result.totalSize);
  $('folder-size-analyzed-path').textContent = result.rootPath;
  $('folder-size-analyzed-path').title = result.rootPath;

  const elapsed = result.elapsedMs >= 1000
    ? `${(result.elapsedMs / 1000).toFixed(1)} 秒`
    : `${result.elapsedMs} 毫秒`;
  let meta = `${result.directoryCount} 个子文件夹 · ${result.fileCount} 个文件 · 已忽略 ${result.ignoredCount} 个小于 1 MB 的直接子项（共 ${formatSize(result.ignoredSize)}） · 耗时 ${elapsed}`;
  if (result.errorCount) meta += ` · ${result.errorCount} 项无权限或读取失败`;
  $('folder-size-meta').textContent = meta;

  renderResultGroup('folder-size-folders', result.folders, 'folder', result.totalSize);
  renderResultGroup('folder-size-files', result.files, 'file', result.totalSize);
}

async function analyze() {
  if (analyzing) return;
  const directoryPath = $('folder-size-path').value.trim();
  if (!directoryPath) {
    setStatus('请先选择或输入要分析的文件夹。', true);
    return;
  }

  analyzing = true;
  $('folder-size-analyze').disabled = true;
  $('folder-size-select').disabled = true;
  $('folder-size-results').hidden = true;
  setStatus('正在扫描，文件夹较大时请稍候…');

  try {
    const result = await ipcRenderer.invoke('folder-size-analyze', directoryPath);
    renderResult(result);
    renderHistory(result.history || []);
    setStatus(
      result.historySaveError ? `分析完成，但历史记录保存失败：${result.historySaveError}` : '分析完成，已生成历史记录。',
      Boolean(result.historySaveError)
    );
  } catch (error) {
    setStatus(`分析失败：${error.message}`, true);
  } finally {
    analyzing = false;
    $('folder-size-analyze').disabled = false;
    $('folder-size-select').disabled = false;
  }
}

async function initFolderSizeTool() {
  $('folder-size-select').addEventListener('click', async () => {
    const directoryPath = await ipcRenderer.invoke('folder-size-select-directory');
    if (directoryPath) {
      $('folder-size-path').value = directoryPath;
      await showHistory(directoryPath);
      setStatus('已选择目录，点击「开始分析」执行。');
    }
  });
  $('folder-size-analyze').addEventListener('click', analyze);
  $('folder-size-path').addEventListener('keydown', event => {
    if (event.key === 'Enter') analyze();
  });
  $('folder-size-add-favorite').addEventListener('click', async () => {
    const directoryPath = $('folder-size-path').value.trim();
    if (!directoryPath) {
      setStatus('请先选择要收藏的文件夹。', true);
      return;
    }
    const result = await ipcRenderer.invoke('folder-size-add-favorite', directoryPath);
    renderFavorites(result.favorites || []);
    setStatus(result.ok ? '已保存到常用文件夹。' : `收藏失败：${result.error}`, !result.ok);
  });

  const favorites = await ipcRenderer.invoke('folder-size-get-favorites');
  renderFavorites(favorites);
}

module.exports = { initFolderSizeTool };
