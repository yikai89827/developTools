const { ipcRenderer } = require('electron');

const FALLBACK_ICONS = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣', '7️⃣', '8️⃣', '9️⃣', '🔟', '⑪', '⑫'];

let payload = normalizePayload(null);
let timer = null;
let paused = false;
let index = 0;
let pageIndex = 0;
let pages = [];
let exportMode = false;

const listEl = document.getElementById('list');
const heroEl = document.getElementById('hero');
const badgeEl = document.getElementById('badge');
const titleMain = document.getElementById('title-main');
const titleSub = document.getElementById('title-sub');
const tagline = document.getElementById('tagline');
const pageEl = document.getElementById('page-indicator');
const root = document.documentElement;

function normalizePayload(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const theme = data.theme && typeof data.theme === 'object' ? data.theme : {};
  const format = data.format && typeof data.format === 'object' ? data.format : {};
  const options = data.options && typeof data.options === 'object' ? data.options : {};
  const items = Array.isArray(data.items) ? data.items : [];
  // pageSize：每页条数；兼容旧字段 maxItems
  const pageSize = Math.min(
    Math.max(Number(options.pageSize || options.maxItems) || 8, 1),
    12
  );
  return {
    theme: {
      badge: theme.badge || '排名榜',
      title: theme.title || '排名动画',
      subtitle: theme.subtitle || '',
      tagline: theme.tagline || '数据驱动 · 竖屏录制',
      accent: theme.accent || '#7dffb3',
      accent2: theme.accent2 || '#b794ff',
      badgeFrom: theme.badgeFrom || '#7c3aed',
      badgeTo: theme.badgeTo || '#5b21b6',
    },
    format: {
      prefix: format.prefix || '',
      suffix: format.suffix || '',
      compact: format.compact !== false,
    },
    options: {
      pageSize,
      pageHoldMs: Math.max(Number(options.pageHoldMs) || 2000, 500),
      minPageMs: Math.max(Number(options.minPageMs) || 7000, 7000),
      loop: options.loop !== false,
    },
    items,
  };
}

function buildPages(items, pageSize) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return [[]];
  const out = [];
  for (let i = 0; i < list.length; i += pageSize) {
    out.push(list.slice(i, i + pageSize));
  }
  return out;
}

function hexToRgba(hex, alpha) {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 3 && h.length !== 6) return `rgba(125,255,179,${alpha})`;
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function applyTheme(theme) {
  root.style.setProperty('--accent', theme.accent);
  root.style.setProperty('--accent-2', theme.accent2);
  root.style.setProperty('--glow', hexToRgba(theme.accent, 0.45));
  root.style.setProperty('--badge-from', theme.badgeFrom);
  root.style.setProperty('--badge-to', theme.badgeTo);
}

function compactNumber(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return String(n ?? '');
  const abs = Math.abs(v);
  if (abs >= 1e8) return (v / 1e8).toFixed(1).replace(/\.0$/, '') + '亿';
  if (abs >= 1e4) return (v / 1e4).toFixed(1).replace(/\.0$/, '') + '万';
  if (abs >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  if (Number.isInteger(v)) return String(v);
  return v.toFixed(1).replace(/\.0$/, '');
}

function formatMetric(item) {
  if (item.metric != null && item.metric !== '') return String(item.metric);
  if (item.value == null || item.value === '') return '';
  const { prefix, suffix, compact } = payload.format;
  const body = compact && typeof item.value === 'number'
    ? compactNumber(item.value)
    : String(item.value);
  return `${prefix}${body}${suffix}`;
}

function shortDesc(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  return s.length > 28 ? s.slice(0, 28) + '…' : s;
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function itemName(item) {
  return item.name || item.title || '未命名';
}

function itemDesc(item) {
  return item.desc || item.description || item.descriptionZh || '';
}

function totalCount() {
  return payload.items.length;
}

function updatePageIndicator() {
  if (!pageEl) return;
  const totalPages = pages.length;
  if (totalPages <= 1) {
    pageEl.textContent = '';
    pageEl.classList.remove('show');
    return;
  }
  pageEl.textContent = `${pageIndex + 1} / ${totalPages}`;
  pageEl.classList.add('show');
}

function buildListForPage(pIdx) {
  listEl.innerHTML = '';
  const pageItems = pages[pIdx] || [];
  const offset = pIdx * payload.options.pageSize;
  pageItems.forEach((item, i) => {
    const globalRank = item.rank || offset + i + 1;
    const icon = item.icon || FALLBACK_ICONS[i % FALLBACK_ICONS.length];
    const metric = formatMetric(item);
    const row = document.createElement('div');
    row.className = 'item';
    row.innerHTML = `
      <div class="icon">${icon}</div>
      <div class="rank">${pad(globalRank)}</div>
      <div class="body">
        <div class="name">${escapeHtml(itemName(item))}</div>
        <div class="desc">${escapeHtml(shortDesc(itemDesc(item)))}</div>
      </div>
      <div class="metric">${escapeHtml(metric)}</div>
    `;
    listEl.appendChild(row);
  });
}

function clearTimers() {
  if (timer) clearTimeout(timer);
  timer = null;
}

/** 单页最短 7 秒：揭榜后多停留，凑满 minPageMs */
function timingFor(count) {
  const n = Math.max(count, 1);
  const heroMs = 600;
  const minPageMs = payload.options.minPageMs || 7000;
  // 揭榜阶段：约每条 0.7–0.9s，整体控制在 4.5–6s，留给结尾停留
  const revealBudget = Math.min(6000, Math.max(4500, n * 700));
  const itemMs = Math.max(450, Math.round((revealBudget - heroMs) / n));
  const revealMs = heroMs + itemMs * n;
  const endHoldMs = Math.max(payload.options.pageHoldMs || 2000, minPageMs - revealMs);
  return { heroMs, itemMs, endHoldMs, totalMs: revealMs + endHoldMs };
}

function subtitleForPage() {
  const theme = payload.theme;
  const total = totalCount();
  const totalPages = pages.length;
  if (theme.subtitle && totalPages <= 1) return theme.subtitle;
  if (theme.subtitle) {
    return totalPages > 1
      ? `${theme.subtitle} · ${pageIndex + 1}/${totalPages}`
      : theme.subtitle;
  }
  if (totalPages > 1) return `TOP ${total} · ${pageIndex + 1}/${totalPages}`;
  return `TOP ${total || listEl.children.length}`;
}

function playFromStart() {
  pageIndex = 0;
  playPage(true);
}

function playPage(animateHero) {
  clearTimers();
  paused = false;
  index = 0;

  buildListForPage(pageIndex);
  updatePageIndicator();

  const theme = payload.theme;
  badgeEl.textContent = theme.badge;
  titleMain.textContent = theme.title;
  titleSub.textContent = subtitleForPage();
  tagline.textContent = theme.tagline;

  const rows = [...listEl.children];
  rows.forEach((el) => el.classList.remove('in', 'pulse'));

  if (animateHero) {
    heroEl.classList.remove('show');
    const { heroMs } = timingFor(rows.length);
    requestAnimationFrame(() => {
      heroEl.classList.add('show');
      timer = setTimeout(showNext, heroMs);
    });
  } else {
    // 翻页：标题轻量刷新，条目重新揭榜
    heroEl.classList.add('show');
    titleSub.classList.remove('page-flip');
    void titleSub.offsetWidth;
    titleSub.classList.add('page-flip');
    timer = setTimeout(showNext, 350);
  }
}

function finishExport() {
  exportMode = false;
  ipcRenderer.send('ranking-reel-export-done');
}

function onPageComplete() {
  const rows = [...listEl.children];
  rows.forEach((el) => el.classList.add('pulse'));
  const { endHoldMs } = timingFor(rows.length);

  timer = setTimeout(() => {
    if (pageIndex < pages.length - 1) {
      pageIndex += 1;
      playPage(false);
      return;
    }
    // 全部页播完
    if (exportMode) {
      finishExport();
      return;
    }
    if (payload.options.loop) {
      playFromStart();
    }
  }, endHoldMs);
}

function showNext() {
  if (paused) return;
  const rows = [...listEl.children];
  const total = rows.length;
  const { itemMs } = timingFor(total);
  if (index >= total) {
    onPageComplete();
    return;
  }

  rows[index].classList.add('in');
  index += 1;
  timer = setTimeout(showNext, itemMs);
}

function togglePause() {
  if (exportMode) return { paused: false };
  paused = !paused;
  if (paused) clearTimers();
  else showNext();
  return { paused };
}

function applyPayload(raw, opts = {}) {
  const incoming = raw && typeof raw === 'object' ? { ...raw } : {};
  const skipPlay = opts.skipPlay || incoming.__noAutoplay;
  delete incoming.__noAutoplay;

  payload = normalizePayload(incoming);
  if (opts.forceLoop === false) payload.options.loop = false;
  pages = buildPages(payload.items, payload.options.pageSize);
  pageIndex = 0;
  applyTheme(payload.theme);

  if (skipPlay) {
    clearTimers();
    buildListForPage(0);
    updatePageIndicator();
    badgeEl.textContent = payload.theme.badge;
    titleMain.textContent = payload.theme.title;
    titleSub.textContent = subtitleForPage();
    tagline.textContent = payload.theme.tagline;
    heroEl.classList.remove('show');
    [...listEl.children].forEach((el) => el.classList.remove('in', 'pulse'));
    return;
  }
  playFromStart();
}

function startExportPlay() {
  exportMode = true;
  payload.options.loop = false;
  playFromStart();
}

ipcRenderer.on('ranking-reel-data', (event, data) => {
  exportMode = false;
  applyPayload(data);
});

ipcRenderer.on('ranking-reel-cmd', (event, cmd) => {
  if (cmd === 'replay') {
    exportMode = false;
    playFromStart();
  } else if (cmd === 'pause') {
    togglePause();
  } else if (cmd === 'export-play') {
    startExportPlay();
  }
});

ipcRenderer.on('trending-reel-data', (event, data) => {
  exportMode = false;
  applyPayload(data);
});
ipcRenderer.on('trending-reel-cmd', (event, cmd) => {
  if (cmd === 'replay') playFromStart();
  else if (cmd === 'pause') togglePause();
});

ipcRenderer.send('ranking-reel-ready');
