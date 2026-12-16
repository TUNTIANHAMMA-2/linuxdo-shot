/**
 * Minimal, Shadow-DOM isolated preview & export modal using native LINUX DO CSS tokens.
 * Always renders from immutable post snapshots (100% immune to Discourse post-stream cloaking)
 * and locks background scroll while open.
 */
(function initLShotStudio(root) {
  let activeHost = null;
  let keydownHandler = null;
  let resizeHandler = null;
  let prevHtmlOverflow = '';
  let onCloseCallback = null;

  function buildModalCss(tokens) {
    const tokenDecls = Object.entries(tokens)
      .map(([k, v]) => `${k}: ${v};`)
      .join('\n      ');

    return `
      :host {
        all: initial;
      }
      *, *::before, *::after {
        box-sizing: border-box;
      }
      .ls-backdrop {
        ${tokenDecls}
        position: fixed;
        inset: 0;
        z-index: 2147483640;
        background: rgba(0, 0, 0, 0.45);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
        font-family: var(--font-family);
        color: var(--primary);
        overscroll-behavior: contain;
      }
      .ls-dialog {
        width: min(980px, 100%);
        height: min(860px, 100%);
        background: var(--primary-very-low);
        border: 1px solid var(--primary-low);
        border-radius: 8px;
        box-shadow: 0 18px 48px rgba(0, 0, 0, 0.20);
        display: flex;
        flex-direction: column;
        overflow: hidden;
        position: relative;
      }
      .ls-toolbar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 14px;
        background: var(--secondary);
        border-bottom: 1px solid var(--primary-low);
        flex-shrink: 0;
        font-size: 13px;
      }
      .ls-toolbar-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
      }
      .ls-seg {
        display: inline-flex;
        border: 1px solid var(--primary-low);
        border-radius: var(--d-border-radius);
        overflow: hidden;
        background: var(--primary-very-low);
      }
      .ls-seg button {
        border: none;
        background: transparent;
        color: var(--primary-medium);
        font-family: inherit;
        font-size: 12px;
        padding: 4px 8px;
        cursor: pointer;
      }
      .ls-seg button + button {
        border-left: 1px solid var(--primary-low);
      }
      .ls-seg button.active {
        background: var(--secondary);
        color: var(--primary);
        font-weight: 600;
      }
      .ls-check {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 12.5px;
        color: var(--primary-high);
        cursor: pointer;
        user-select: none;
      }
      .ls-check input {
        margin: 0;
        accent-color: var(--tertiary);
        cursor: pointer;
      }
      .ls-dim {
        font-size: 12px;
        color: var(--primary-low-mid);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }
      .ls-btn {
        border: 1px solid var(--primary-low);
        background: var(--secondary);
        color: var(--primary);
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 500;
        padding: 5px 11px;
        border-radius: var(--d-border-radius);
        cursor: pointer;
      }
      .ls-btn:hover:not(:disabled) {
        background: var(--primary-very-low);
      }
      .ls-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      .ls-btn-primary {
        border-color: var(--tertiary);
        background: var(--tertiary);
        color: #ffffff;
      }
      .ls-btn-primary:hover:not(:disabled) {
        background: var(--tertiary-high);
        border-color: var(--tertiary-high);
      }
      .ls-selected-strip {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 7px 14px;
        background: var(--secondary);
        border-bottom: 1px solid var(--primary-low);
        font-size: 12px;
        color: var(--primary-medium);
        flex-shrink: 0;
      }
      .ls-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 7px;
        border-radius: var(--d-border-radius);
        background: var(--primary-very-low);
        border: 1px solid var(--primary-low);
        color: var(--primary-high);
      }
      .ls-chip button {
        border: none;
        background: transparent;
        color: var(--primary-low-mid);
        cursor: pointer;
        padding: 0;
        font-size: 12px;
        line-height: 1;
      }
      .ls-chip button:hover {
        color: var(--primary);
      }
      .ls-preview-scroll {
        flex: 1;
        overflow: auto;
        overscroll-behavior: contain;
        padding: 24px;
        display: flex;
        justify-content: center;
        align-items: flex-start;
      }
      .ls-preview-shell {
        display: flex;
        justify-content: center;
        transform-origin: top center;
      }
      .ls-preview-frame {
        background: #ffffff;
        border: 1px solid var(--primary-low);
      }
      .ls-toast {
        position: absolute;
        bottom: 16px;
        left: 50%;
        transform: translateX(-50%);
        padding: 7px 14px;
        border-radius: var(--d-border-radius);
        background: var(--primary);
        color: var(--secondary);
        font-size: 12.5px;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.16s ease;
      }
      .ls-toast.show {
        opacity: 1;
      }
      .ls-toast.error {
        background: var(--danger);
        color: #ffffff;
      }
    `;
  }

  function isOpen() {
    return Boolean(activeHost);
  }

  function closeStudio() {
    if (activeHost) {
      activeHost.remove();
      activeHost = null;
      document.documentElement.style.overflow = prevHtmlOverflow;
    }
    if (keydownHandler) {
      window.removeEventListener('keydown', keydownHandler);
      keydownHandler = null;
    }
    if (resizeHandler) {
      window.removeEventListener('resize', resizeHandler);
      resizeHandler = null;
    }
    if (typeof onCloseCallback === 'function') {
      const cb = onCloseCallback;
      onCloseCallback = null;
      cb();
    }
  }

  /**
   * Opens the preview & export modal with an array of immutable post snapshots.
   * @param {Array<Object>} initialSnapshots - Already-extracted post snapshots
   * @param {Object} callbacks - Optional { onRemovePost(postNumber), onClose() }
   */
  async function openStudio(initialSnapshots, callbacks = {}) {
    closeStudio();

    const snapshots = Array.isArray(initialSnapshots)
      ? initialSnapshots.filter(Boolean).slice()
      : [];
    if (snapshots.length === 0) return;

    onCloseCallback = callbacks.onClose || null;

    const nativeTokens = root.LShotTokens.readNativeTokens(document);
    const topicMeta = root.LShotExtractor.extractTopicMeta(document, window.location);
    const settings = await root.LShotAPI.getSettings();

    let busy = false;
    let toastTimer = null;
    let lastCssWidth = null;

    // Lock background page scroll so Discourse does not cloak behind the modal
    prevHtmlOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    const host = document.createElement('div');
    host.id = 'lshot-studio-host';
    document.body.appendChild(host);
    activeHost = host;

    const shadow = host.attachShadow({ mode: 'open' });

    const modalStyleEl = document.createElement('style');
    modalStyleEl.textContent = buildModalCss(nativeTokens);
    shadow.appendChild(modalStyleEl);

    const cardStyleEl = document.createElement('style');
    shadow.appendChild(cardStyleEl);

    const backdrop = document.createElement('div');
    backdrop.className = 'ls-backdrop';
    backdrop.innerHTML = `
      <div class="ls-dialog" role="dialog" aria-modal="true" aria-label="导出帖子截图">
        <div class="ls-toolbar">
          <div class="ls-toolbar-group">
            <div class="ls-seg" data-setting="width" title="宽度 (px)">
              <button type="button" data-val="560">560</button>
              <button type="button" data-val="680">680</button>
              <button type="button" data-val="800">800</button>
            </div>
            <div class="ls-seg" data-setting="scale" title="清晰度倍率">
              <button type="button" data-val="1">1x</button>
              <button type="button" data-val="2">2x</button>
              <button type="button" data-val="3">3x</button>
            </div>
            <label class="ls-check"><input type="checkbox" data-toggle="showLogo" />Logo</label>
            <label class="ls-check"><input type="checkbox" data-toggle="showHeader" />标题</label>
            <label class="ls-check"><input type="checkbox" data-toggle="showReactions" />回应</label>
            <label class="ls-check"><input type="checkbox" data-toggle="showBoosts" />Boost</label>
            <label class="ls-check"><input type="checkbox" data-toggle="showTopicMap" />统计</label>
            <label class="ls-check"><input type="checkbox" data-toggle="privacyBlur" />匿名</label>
            <label class="ls-check"><input type="checkbox" data-toggle="sliceMode" />分段</label>
          </div>

          <div class="ls-toolbar-group">
            <span class="ls-dim" id="ls-dim"></span>
            <button type="button" class="ls-btn" id="ls-copy" title="复制 PNG (Ctrl+C)">复制图片</button>
            <button type="button" class="ls-btn ls-btn-primary" id="ls-download" title="下载 PNG (Ctrl+S)">下载 PNG</button>
            <button type="button" class="ls-btn" id="ls-close" title="返回页面继续勾选 (Esc)">继续选楼</button>
          </div>
        </div>

        <div class="ls-selected-strip" id="ls-selected-strip"></div>

        <div class="ls-preview-scroll" id="ls-preview-scroll">
          <div class="ls-preview-shell" id="ls-preview-shell">
            <div class="ls-preview-frame" id="ls-preview-mount"></div>
          </div>
        </div>

        <div class="ls-toast" id="ls-toast"></div>
      </div>
    `;
    shadow.appendChild(backdrop);

    const previewScroll = shadow.getElementById('ls-preview-scroll');
    const previewShell = shadow.getElementById('ls-preview-shell');
    const previewMount = shadow.getElementById('ls-preview-mount');
    const selectedStrip = shadow.getElementById('ls-selected-strip');
    const dimEl = shadow.getElementById('ls-dim');
    const toastEl = shadow.getElementById('ls-toast');
    const copyBtn = shadow.getElementById('ls-copy');
    const downloadBtn = shadow.getElementById('ls-download');

    function showToast(msg, isError = false) {
      toastEl.textContent = msg;
      toastEl.classList.toggle('error', isError);
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2400);
    }

    function applyAutoFitZoom() {
      const stageEl = previewMount.querySelector('.lshot-stage');
      if (!stageEl) return;
      const availableW = Math.max(320, previewScroll.clientWidth - 48);
      const cardW = stageEl.offsetWidth || settings.width;
      const zoom = cardW > availableW ? Number((availableW / cardW).toFixed(3)) : 1;
      previewShell.style.transform = zoom < 1 ? `scale(${zoom})` : 'none';
      previewShell.style.marginBottom = zoom < 1
        ? `${Math.round((stageEl.offsetHeight || 0) * (zoom - 1))}px`
        : '0px';
    }

    function renderSelectedStrip() {
      selectedStrip.innerHTML = `<span>已选 ${snapshots.length} 楼：</span>`;
      for (const snap of snapshots) {
        const chip = document.createElement('span');
        chip.className = 'ls-chip';
        chip.innerHTML = `<span>#${snap.postNumber} ${root.LShotExtractor.escapeHtml(snap.displayName)}</span>`;
        if (snapshots.length > 1) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = '×';
          btn.title = `移出 #${snap.postNumber}`;
          btn.addEventListener('click', () => {
            const idx = snapshots.findIndex((s) => s.postNumber === snap.postNumber);
            if (idx >= 0) snapshots.splice(idx, 1);
            if (typeof callbacks.onRemovePost === 'function') {
              callbacks.onRemovePost(snap.postNumber);
            }
            renderSelectedStrip();
            renderPreview();
          });
          chip.appendChild(btn);
        }
        selectedStrip.appendChild(chip);
      }
    }

    function renderPreview() {
      if (lastCssWidth !== settings.width) {
        lastCssWidth = settings.width;
        cardStyleEl.textContent = root.LShotTokens.buildCardCss(settings, nativeTokens);
      }
      const stageEl = root.LShotCardBuilder.buildCardElement(topicMeta, snapshots, settings, document);
      previewMount.innerHTML = '';
      previewMount.appendChild(stageEl);

      requestAnimationFrame(() => {
        const w = Math.round(stageEl.offsetWidth || settings.width);
        const h = Math.round(stageEl.offsetHeight || stageEl.scrollHeight);
        const scale = root.LShotRenderer.computeSafeScale(w, h, settings.scale);
        const slices = settings.sliceMode && h > settings.sliceHeight + 120
          ? Math.ceil(h / settings.sliceHeight)
          : 1;
        dimEl.textContent = `${Math.round(w * scale)}×${Math.round(h * scale)}${slices > 1 ? ` (${slices}张)` : ''}`;
        downloadBtn.textContent = slices > 1 ? `下载 (${slices}张)` : '下载 PNG';
        applyAutoFitZoom();
      });
    }

    shadow.querySelectorAll('.ls-seg').forEach((group) => {
      const key = group.dataset.setting;
      const sync = () => {
        group.querySelectorAll('button').forEach((btn) => {
          btn.classList.toggle('active', String(settings[key]) === String(btn.dataset.val));
        });
      };
      sync();
      group.querySelectorAll('button').forEach((btn) => {
        btn.addEventListener('click', () => {
          settings[key] = Number(btn.dataset.val);
          sync();
          root.LShotAPI.saveSettings({ [key]: settings[key] });
          renderPreview();
        });
      });
    });

    shadow.querySelectorAll('input[data-toggle]').forEach((input) => {
      const key = input.dataset.toggle;
      input.checked = Boolean(settings[key]);
      input.addEventListener('change', () => {
        settings[key] = input.checked;
        root.LShotAPI.saveSettings({ [key]: settings[key] });
        renderPreview();
      });
    });

    async function runExport(mode) {
      if (busy) return;
      const stageEl = previewMount.querySelector('.lshot-stage');
      if (!stageEl) return;

      busy = true;
      copyBtn.disabled = true;
      downloadBtn.disabled = true;
      const origCopy = copyBtn.textContent;
      const origDl = downloadBtn.textContent;

      try {
        const exportSettings = mode === 'copy'
          ? { ...settings, sliceMode: false }
          : settings;

        const result = await root.LShotRenderer.renderStageToPngBlobs(
          stageEl,
          exportSettings,
          (msg) => {
            if (mode === 'copy') copyBtn.textContent = msg;
            else downloadBtn.textContent = msg;
          }
        );

        if (mode === 'copy') {
          await root.LShotRenderer.copyBlobToClipboard(result.blobs[0]);
          showToast('已复制到剪贴板');
        } else {
          result.blobs.forEach((blob, idx) => {
            const name = root.LShotRenderer.buildFilename(topicMeta, snapshots, idx, result.blobs.length);
            setTimeout(() => root.LShotRenderer.downloadBlob(blob, name), idx * 240);
          });
          showToast(result.blobs.length > 1 ? `已导出 ${result.blobs.length} 张图片` : '已下载 PNG');
        }
      } catch (err) {
        console.error('[LINUX DO Shot] Export failed:', err);
        showToast(err?.message || '导出失败', true);
      } finally {
        busy = false;
        copyBtn.disabled = false;
        downloadBtn.disabled = false;
        copyBtn.textContent = origCopy;
        downloadBtn.textContent = origDl;
      }
    }

    copyBtn.addEventListener('click', () => runExport('copy'));
    downloadBtn.addEventListener('click', () => runExport('download'));

    shadow.getElementById('ls-close').addEventListener('click', closeStudio);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeStudio();
    });

    keydownHandler = (e) => {
      if (e.key === 'Escape') {
        closeStudio();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        runExport('download');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const sel = window.getSelection()?.toString();
        if (!sel) {
          e.preventDefault();
          runExport('copy');
        }
      }
    };
    window.addEventListener('keydown', keydownHandler);

    resizeHandler = () => applyAutoFitZoom();
    window.addEventListener('resize', resizeHandler);

    renderSelectedStrip();
    renderPreview();
  }

  root.LShotStudio = {
    openStudio,
    closeStudio,
    isOpen,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
