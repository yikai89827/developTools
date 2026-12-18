const { ipcRenderer } = require('electron');

function $(id) { return document.getElementById(id); }

function countSpeechChars(text) {
  return String(text || '').replace(/\s+/g, '').length;
}

function loopsForText(text) {
  const n = countSpeechChars(text);
  return Math.max(1, Math.ceil(n / 10));
}

function initBananaAnchorTool() {
  const openBtn = $('banana-open');
  const digitsBtn = $('banana-digits');
  const scriptBtn = $('banana-script');
  const audioBtn = $('banana-audio');
  const exportBtn = $('banana-export');
  const idleBtn = $('banana-idle');
  const scriptEl = $('banana-script-text');
  const titleEl = $('banana-video-title');
  const loopHint = $('banana-loop-hint');
  const speedEl = $('banana-speed');
  const speedLabel = $('banana-speed-label');
  const status = $('banana-status');
  if (!openBtn) return;

  function getSpeed() {
    return Math.max(0.6, Math.min(3.5, Number(speedEl?.value) || 1.8));
  }

  function getTitle() {
    return (titleEl?.value || '').trim() || '香蕉一响快乐登场';
  }

  function pushTitle() {
    return ipcRenderer.invoke('banana-cmd', { type: 'set-title', title: getTitle() }).catch(() => {});
  }

  function setStatus(msg, isError) {
    if (!status) return;
    status.textContent = msg;
    status.className = isError ? 'ranking-status error' : 'ranking-status';
  }

  function refreshLoopHint() {
    if (!loopHint || !scriptEl) return;
    const chars = countSpeechChars(scriptEl.value);
    const loops = loopsForText(scriptEl.value);
    const speed = getSpeed();
    const beat = Math.max(70, Math.round(200 / speed));
    const sec = ((chars * (beat + Math.round(40 / speed))) / 1000).toFixed(1);
    loopHint.textContent = `${chars} 字 → ${loops} 遍 1–10 · ${speed.toFixed(1)}x · 约 ${sec}s`;
  }

  function syncSpeedLabel() {
    if (speedLabel) speedLabel.textContent = `${getSpeed().toFixed(1)}x`;
    refreshLoopHint();
  }

  if (scriptEl) {
    scriptEl.addEventListener('input', refreshLoopHint);
  }
  if (titleEl) {
    titleEl.addEventListener('input', () => { pushTitle(); });
    titleEl.addEventListener('change', () => { pushTitle(); });
  }
  if (speedEl) {
    speedEl.addEventListener('input', () => {
      syncSpeedLabel();
      ipcRenderer.invoke('banana-cmd', { type: 'set-speed', speed: getSpeed() }).catch(() => {});
    });
    syncSpeedLabel();
  } else {
    refreshLoopHint();
  }

  async function openWin() {
    openBtn.disabled = true;
    try {
      await ipcRenderer.invoke('banana-open');
      await ipcRenderer.invoke('banana-cmd', { type: 'set-speed', speed: getSpeed() });
      await pushTitle();
      setStatus('主播窗口已打开（绿幕可抠像）');
    } catch (e) {
      setStatus(`❌ ${e.message}`, true);
    } finally {
      openBtn.disabled = false;
    }
  }

  openBtn.addEventListener('click', openWin);

  if (digitsBtn) {
    digitsBtn.addEventListener('click', async () => {
      await ipcRenderer.invoke('banana-open');
      await ipcRenderer.invoke('banana-cmd', {
        type: 'digits', voice: true, loops: 1, speed: getSpeed(), title: getTitle(),
      });
      setStatus(`试听单遍 1–10 · ${getSpeed().toFixed(1)}x`);
    });
  }

  if (scriptBtn) {
    scriptBtn.addEventListener('click', async () => {
      const text = (scriptEl?.value || '').trim();
      if (!text) {
        setStatus('请先填写口播文案', true);
        return;
      }
      const chars = countSpeechChars(text);
      const speed = getSpeed();
      await ipcRenderer.invoke('banana-open');
      await ipcRenderer.invoke('banana-cmd', {
        type: 'script', text, voice: true, speed, title: getTitle(),
      });
      setStatus(`正在口播：${chars} 字 · 一字一开合 · ${speed.toFixed(1)}x`);
    });
  }

  if (audioBtn) {
    audioBtn.addEventListener('click', async () => {
      const resp = await ipcRenderer.invoke('banana-pick-audio');
      if (!resp?.ok) {
        if (!resp?.canceled) setStatus(`❌ ${resp?.error || '未选择音频'}`, true);
        return;
      }
      const text = (scriptEl?.value || '').trim();
      const speed = getSpeed();
      await ipcRenderer.invoke('banana-open');
      await pushTitle();
      if (text) {
        await ipcRenderer.invoke('banana-cmd', {
          type: 'script-audio',
          text,
          audioPath: resp.path,
          speed,
          title: getTitle(),
        });
        setStatus(`音频配文案 · ${speed.toFixed(1)}x`);
      } else {
        await ipcRenderer.invoke('banana-cmd', { type: 'audio', path: resp.path });
        setStatus(`音频振幅嘴型：${resp.name}`);
      }
    });
  }

  if (idleBtn) {
    idleBtn.addEventListener('click', async () => {
      await ipcRenderer.invoke('banana-cmd', { type: 'idle' });
      await pushTitle();
      setStatus('已复位');
    });
  }

  if (exportBtn) {
    exportBtn.addEventListener('click', async () => {
      const text = (scriptEl?.value || '').trim();
      if (!text) {
        setStatus('导出需要填写口播文案', true);
        return;
      }
      const chars = countSpeechChars(text);
      const loops = loopsForText(text);
      const speed = getSpeed();
      const title = getTitle();
      exportBtn.disabled = true;
      exportBtn.textContent = '⏳ 导出中…';
      setStatus(`准备导出：${title} · ${chars} 字 · ${speed.toFixed(1)}x → D:\\屏幕录制 …`);
      try {
        const resp = await ipcRenderer.invoke('banana-export', {
          mode: 'script',
          text,
          copies: 1,
          speed,
          title,
        });
        if (!resp?.ok) {
          setStatus(`❌ 导出失败：${resp?.error || '未知错误'}`, true);
          return;
        }
        setStatus(`✅ 已导出：${resp.path}（${chars} 字 / ${speed.toFixed(1)}x / ${loops} 遍）`);
      } catch (e) {
        setStatus(`❌ ${e.message}`, true);
      } finally {
        exportBtn.disabled = false;
        exportBtn.textContent = '🎬 导出视频';
      }
    });
  }

  ipcRenderer.on('banana-export-progress', (_e, msg) => {
    if (msg) setStatus(`🎬 ${msg}`);
  });

  ipcRenderer.on('banana-anchor-done', (_e, info) => {
    if (info?.mode === 'digits') setStatus(`1–10 完成${info.loops > 1 ? `（${info.loops} 遍）` : ''}`);
    else if (info?.mode === 'script') {
      setStatus(`文案口播完成（${info.chars || '?'} 字 / ${(info.speed || getSpeed()).toFixed?.(1) || info.speed || '?'}x）`);
    } else if (info?.mode === 'audio') setStatus('音频播放完成');
  });
}

module.exports = { initBananaAnchorTool };
