const { ipcRenderer } = require('electron');
const { listSamples, getSample, SCHEMA_HINT } = require('../ranking/samples');

function $(id) { return document.getElementById(id); }

function initRankingReelTool() {
  const preset = $('ranking-preset');
  const editor = $('ranking-json');
  const status = $('ranking-status');
  const playBtn = $('ranking-play');
  const exportBtn = $('ranking-export');
  const replayBtn = $('ranking-replay');
  const pauseBtn = $('ranking-pause');
  const formatBtn = $('ranking-format');
  const hintBtn = $('ranking-hint');
  if (!preset || !editor) return;

  listSamples().forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.label;
    preset.appendChild(opt);
  });
  const customOpt = document.createElement('option');
  customOpt.value = 'custom';
  customOpt.textContent = '自定义 JSON';
  preset.appendChild(customOpt);

  function setStatus(msg, isError) {
    if (!status) return;
    status.textContent = msg;
    status.className = isError ? 'ranking-status error' : 'ranking-status';
  }

  function pageInfo(data) {
    const n = data.items.length;
    const pageSize = data.options?.pageSize || data.options?.maxItems || 8;
    const pages = Math.max(1, Math.ceil(n / pageSize));
    return { n, pageSize, pages };
  }

  function loadPreset(id) {
    if (id === 'custom') {
      setStatus('可直接编辑下方 JSON，然后播放 / 导出');
      return;
    }
    const data = getSample(id);
    if (!data) {
      setStatus('未找到示例', true);
      return;
    }
    editor.value = JSON.stringify(data, null, 2);
    const info = pageInfo(data);
    setStatus(
      `已加载：${preset.options[preset.selectedIndex].text} · ${info.n} 条 · ${info.pages} 页（演示数据）`
    );
  }

  function parseEditor() {
    const text = editor.value.trim();
    if (!text) throw new Error('JSON 为空');
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object') throw new Error('根节点必须是对象');
    if (!Array.isArray(data.items) || !data.items.length) {
      throw new Error('items 必须是非空数组');
    }
    return data;
  }

  async function play() {
    try {
      const data = parseEditor();
      if (playBtn) {
        playBtn.disabled = true;
        playBtn.textContent = '⏳ 打开中…';
      }
      await ipcRenderer.invoke('ranking-open-reel', data);
      const info = pageInfo(data);
      setStatus(`已打开动画 · ${info.n} 条 · ${info.pages} 页`);
    } catch (e) {
      setStatus(`❌ ${e.message}`, true);
    } finally {
      if (playBtn) {
        playBtn.disabled = false;
        playBtn.textContent = '▶️ 播放动画';
      }
    }
  }

  async function exportVideo() {
    try {
      const data = parseEditor();
      if (exportBtn) {
        exportBtn.disabled = true;
        exportBtn.textContent = '⏳ 导出中…';
      }
      if (playBtn) playBtn.disabled = true;
      setStatus('准备导出：请选择保存路径…');
      const resp = await ipcRenderer.invoke('ranking-export-video', data);
      if (resp?.canceled) {
        setStatus('已取消导出');
        return;
      }
      if (!resp?.ok) {
        setStatus(`❌ 导出失败：${resp?.error || '未知错误'}`, true);
        return;
      }
      if (resp.bgm) {
        setStatus(`✅ 已导出：${resp.path}（${resp.frames || '?'} 帧 · 配乐 ${resp.bgm}）`);
      } else {
        setStatus(`✅ 已导出：${resp.path}（${resp.frames || '?'} 帧 · ⚠ 无配乐${resp.bgmError ? '：' + resp.bgmError : ''}）`);
      }
    } catch (e) {
      setStatus(`❌ ${e.message}`, true);
    } finally {
      if (exportBtn) {
        exportBtn.disabled = false;
        exportBtn.textContent = '🎬 导出视频';
      }
      if (playBtn) playBtn.disabled = false;
    }
  }

  ipcRenderer.on('ranking-export-progress', (_e, msg) => {
    if (msg) setStatus(`🎬 ${msg}`);
  });

  preset.addEventListener('change', () => loadPreset(preset.value));
  if (playBtn) playBtn.addEventListener('click', play);
  if (exportBtn) exportBtn.addEventListener('click', exportVideo);
  if (replayBtn) {
    replayBtn.addEventListener('click', async () => {
      const ok = await ipcRenderer.invoke('ranking-reel-cmd', 'replay');
      if (!ok || !ok.ok) play();
    });
  }
  if (pauseBtn) {
    pauseBtn.addEventListener('click', async () => {
      await ipcRenderer.invoke('ranking-reel-cmd', 'pause');
    });
  }
  if (formatBtn) {
    formatBtn.addEventListener('click', () => {
      try {
        const data = parseEditor();
        editor.value = JSON.stringify(data, null, 2);
        setStatus('已格式化 JSON');
      } catch (e) {
        setStatus(`❌ ${e.message}`, true);
      }
    });
  }
  if (hintBtn) {
    hintBtn.addEventListener('click', () => {
      preset.value = 'custom';
      editor.value = SCHEMA_HINT;
      setStatus('已填入数据模板，按实际内容修改后播放 / 导出');
    });
  }

  preset.value = 'electricity';
  loadPreset('electricity');
}

module.exports = { initRankingReelTool };
