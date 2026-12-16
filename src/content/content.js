/**
 * SPA-aware content script entrypoint for LINUX DO (Discourse).
 * Zero-redundancy native UX:
 *   - Single native icon button in .timeline-footer-controls (right next to reply & bell).
 *   - Clicking toggles in-page selection mode: minimal checkbox appears on each floor,
 *     checked posts are snapshotted immediately (immune to Discourse post-stream cloaking),
 *     and a compact native bottom bar provides Preview / Copy / Download / Close.
 */
(function initLShotContent(root) {
  const CHECK_ATTR = 'data-lshot-floor-check';
  const TIMELINE_BTN_ATTR = 'data-lshot-timeline-btn';
  const MAX_SELECTED = 12;

  const CAMERA_SVG = '<svg class="fa d-icon svg-icon svg-node" viewBox="0 0 512 512" fill="currentColor" aria-hidden="true"><path d="M149.1 64.8L138.7 96 64 96C28.7 96 0 124.7 0 160L0 416c0 35.3 28.7 64 64 64l384 0c35.3 0 64-28.7 64-64l0-256c0-35.3-28.7-64-64-64l-74.7 0L362.9 64.8C356.4 45.2 338.1 32 317.4 32L194.6 32c-20.7 0-39 13.2-45.5 32.8zM256 192a96 96 0 1 1 0 192 96 96 0 1 1 0-192z"/></svg>';

  let selecting = false;
  let currentTopicId = '';
  let scanTimer = null;
  let scanRaf = false;
  let barHost = null;
  let barShadow = null;
  let barBusy = false;
  let barToastTimer = null;
  let lastStyledSibling = null;

  // Track already-injected post elements without repeated DOM queries
  const injectedPosts = new WeakSet();
  // Map<postNumber, ImmutablePostSnapshot>
  const selectedPosts = new Map();

  function refreshMountedSnapshots() {
    for (const postNumber of selectedPosts.keys()) {
      const el = document.getElementById(`post_${postNumber}`)?.closest('.topic-post')
        || document.querySelector(`.topic-post[data-post-number="${postNumber}"]`);
      if (el && root.LShotExtractor.isPostMounted(el)) {
        const fresh = root.LShotExtractor.extractPost(
          el,
          { expandDetails: true },
          document,
          window.location
        );
        if (fresh) selectedPosts.set(postNumber, fresh);
      }
    }
  }

  function getSortedSnapshots() {
    return Array.from(selectedPosts.values()).sort((a, b) => a.postNumber - b.postNumber);
  }

  function findBestVisiblePost() {
    const posts = Array.from(document.querySelectorAll('.post-stream .topic-post, .topic-post'));
    const mounted = posts.filter((p) => root.LShotExtractor.isPostMounted(p));
    if (mounted.length === 0) return null;
    const op = document.getElementById('post_1')?.closest('.topic-post');
    if (window.scrollY < 320 && op && root.LShotExtractor.isPostMounted(op)) return op;
    for (const p of mounted) {
      const rect = p.getBoundingClientRect();
      if (rect.bottom > 120 && rect.top < window.innerHeight * 0.75) {
        return p;
      }
    }
    return mounted[0];
  }

  function toggleFloorSelection(postEl, forceState) {
    if (!postEl) return;
    const postNumber = root.LShotExtractor.extractPostNumber(postEl);
    if (!postNumber) return;

    const shouldSelect = typeof forceState === 'boolean'
      ? forceState
      : !selectedPosts.has(postNumber);

    if (shouldSelect) {
      if (!selectedPosts.has(postNumber) && selectedPosts.size >= MAX_SELECTED) {
        showBarToast(`最多同时选择 ${MAX_SELECTED} 个楼层`, true);
        syncPostDomState(postEl, postNumber);
        return;
      }
      const snapshot = root.LShotExtractor.extractPost(
        postEl,
        { expandDetails: true },
        document,
        window.location
      );
      if (!snapshot) {
        showBarToast('该楼层内容尚未加载完成，请稍候重试', true);
        return;
      }
      selectedPosts.set(postNumber, snapshot);
    } else {
      selectedPosts.delete(postNumber);
    }

    syncPostDomState(postEl, postNumber);
    renderSelectionBar();
  }

  function unselectByNumber(postNumber) {
    selectedPosts.delete(postNumber);
    const el = document.getElementById(`post_${postNumber}`)?.closest('.topic-post')
      || document.querySelector(`.topic-post[data-post-number="${postNumber}"]`);
    if (el) syncPostDomState(el, postNumber);
    renderSelectionBar();
  }

  function syncPostDomState(postEl, postNumber) {
    const isChecked = selectedPosts.has(postNumber);
    postEl.classList.toggle('lshot-post-selected', selecting && isChecked);
    const label = postEl.querySelector(`[${CHECK_ATTR}]`);
    if (label) {
      const input = label.querySelector('input[type="checkbox"]');
      if (input) input.checked = isChecked;
    }
  }

  function injectFloorCheckboxes() {
    const posts = document.querySelectorAll('.post-stream .topic-post, .topic-post');
    posts.forEach((postEl) => {
      const postNumber = root.LShotExtractor.extractPostNumber(postEl);
      if (!injectedPosts.has(postEl)) {
        if (!root.LShotExtractor.isPostMounted(postEl)) return;
        const metaContainer = postEl.querySelector('.topic-meta-data .post-infos')
          || postEl.querySelector('.topic-meta-data');
        if (metaContainer && !metaContainer.querySelector(`[${CHECK_ATTR}]`)) {
          const label = document.createElement('label');
          label.className = 'lshot-floor-select';
          label.setAttribute(CHECK_ATTR, '1');
          label.title = `勾选第 #${postNumber} 楼`;

          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.setAttribute('aria-label', `选择第 ${postNumber} 楼`);

          label.appendChild(checkbox);
          label.addEventListener('click', (e) => e.stopPropagation());
          checkbox.addEventListener('change', (e) => {
            e.stopPropagation();
            toggleFloorSelection(postEl, checkbox.checked);
          });

          metaContainer.appendChild(label);
        }
        injectedPosts.add(postEl);
      }

      if (selecting) {
        syncPostDomState(postEl, postNumber);
      }
    });
  }

  function findTimelineFooterTarget() {
    // Strictly prioritize bottom footer controls (next to reply & notification bell)
    // Never combine with .timeline-controls in one querySelector (DOM order would hit top controls first)
    return document.querySelector('.timeline-container .timeline-footer-controls')
      || document.querySelector('.topic-timeline .timeline-footer-controls')
      || document.querySelector('.timeline-footer-controls')
      || document.querySelector('.timeline-controls');
  }

  function syncTimelineButton() {
    const controls = findTimelineFooterTarget();
    if (!controls) return;

    // Remove stray duplicate button if timeline container changed
    document.querySelectorAll(`[${TIMELINE_BTN_ATTR}]`).forEach((el) => {
      if (!controls.contains(el)) el.remove();
    });

    let btn = controls.querySelector(`[${TIMELINE_BTN_ATTR}]`);
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-default btn-icon lshot-timeline-btn';
      btn.setAttribute(TIMELINE_BTN_ATTR, '1');
      btn.innerHTML = CAMERA_SVG;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (selecting) {
          exitSelectionMode();
        } else {
          enterSelectionMode(null);
        }
      });
      controls.appendChild(btn);
    }

    // Match exact square dimensions, border, radius, and color of sibling icon button (reply / bell),
    // skipping wide text buttons like "热门回复"
    const siblingBtns = Array.from(controls.querySelectorAll('button:not([' + TIMELINE_BTN_ATTR + '])'));
    const siblingBtn = siblingBtns.find((b) => {
      const r = b.getBoundingClientRect();
      return r.height >= 24 && r.width <= r.height * 1.35;
    }) || siblingBtns[0];

    if (siblingBtn && siblingBtn !== lastStyledSibling) {
      lastStyledSibling = siblingBtn;
      const rect = siblingBtn.getBoundingClientRect();
      if (rect.height >= 28 && rect.height <= 48) {
        const side = Math.round(rect.height);
        btn.style.height = `${side}px`;
        btn.style.width = `${side}px`;
      }
      if (typeof window.getComputedStyle === 'function') {
        const cs = window.getComputedStyle(siblingBtn);
        if (cs.borderColor) btn.style.borderColor = cs.borderColor;
        if (cs.borderWidth) btn.style.borderWidth = cs.borderWidth;
        if (cs.borderRadius) btn.style.borderRadius = cs.borderRadius;
        if (cs.color) btn.style.color = cs.color;
      }
    }

    btn.classList.toggle('is-active', selecting);
    btn.title = selecting ? '退出截图勾选模式 (Esc)' : '导出帖子截图';
    btn.setAttribute('aria-pressed', selecting ? 'true' : 'false');
  }

  // ---- Compact Floating Bottom Selection Bar (Shadow DOM isolated) ----

  function buildSelectionBarCss(tokens) {
    const tokenDecls = Object.entries(tokens)
      .map(([k, v]) => `${k}: ${v};`)
      .join('\n      ');

    return `
      :host { all: initial; }
      *, *::before, *::after { box-sizing: border-box; }
      .lsb-wrap {
        ${tokenDecls}
        position: fixed;
        left: 50%;
        bottom: 18px;
        transform: translateX(-50%);
        z-index: 2147483600;
        width: min(680px, calc(100vw - 28px));
        background: var(--secondary);
        color: var(--primary);
        border: 1px solid var(--primary-low);
        border-radius: 8px;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.14);
        font-family: var(--font-family);
        font-size: 13px;
        padding: 9px 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .lsb-left {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
      }
      .lsb-logo {
        width: 20px;
        height: 20px;
        flex-shrink: 0;
        display: block;
      }
      .lsb-count {
        font-weight: 600;
        color: var(--primary);
        white-space: nowrap;
        font-size: 12.5px;
      }
      .lsb-chips {
        display: flex;
        align-items: center;
        gap: 4px;
        overflow-x: auto;
        max-width: 100%;
      }
      .lsb-chip {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        padding: 2px 6px;
        border-radius: var(--d-border-radius);
        background: var(--primary-very-low);
        border: 1px solid var(--primary-low);
        color: var(--primary-high);
        font-size: 12px;
        white-space: nowrap;
        flex-shrink: 0;
      }
      .lsb-chip-x {
        border: none;
        background: transparent;
        color: var(--primary-low-mid);
        cursor: pointer;
        padding: 0;
        font-size: 12px;
        line-height: 1;
      }
      .lsb-chip-x:hover { color: var(--primary); }
      .lsb-right {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .lsb-btn {
        border: 1px solid var(--primary-low);
        background: var(--secondary);
        color: var(--primary);
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 500;
        padding: 5px 10px;
        border-radius: var(--d-border-radius);
        cursor: pointer;
        white-space: nowrap;
      }
      .lsb-btn:hover:not(:disabled) {
        background: var(--primary-very-low);
      }
      .lsb-btn:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
      .lsb-btn-primary {
        border-color: var(--tertiary);
        background: var(--tertiary);
        color: #ffffff;
      }
      .lsb-btn-primary:hover:not(:disabled) {
        background: var(--tertiary-high);
        border-color: var(--tertiary-high);
      }
      .lsb-close {
        border: none;
        background: transparent;
        color: var(--primary-low-mid);
        width: 26px;
        height: 26px;
        border-radius: var(--d-border-radius);
        cursor: pointer;
        font-size: 16px;
        line-height: 1;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .lsb-close:hover {
        background: var(--primary-very-low);
        color: var(--primary);
      }
      .lsb-toast {
        position: absolute;
        bottom: calc(100% + 8px);
        left: 50%;
        transform: translateX(-50%);
        padding: 6px 12px;
        border-radius: var(--d-border-radius);
        background: var(--primary);
        color: var(--secondary);
        font-size: 12px;
        white-space: nowrap;
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.15s ease;
      }
      .lsb-toast.show { opacity: 1; }
      .lsb-toast.error { background: var(--danger); color: #ffffff; }
    `;
  }

  function showBarToast(msg, isError = false) {
    if (!barShadow) return;
    const el = barShadow.getElementById('lsb-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('error', isError);
    el.classList.add('show');
    clearTimeout(barToastTimer);
    barToastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  async function quickDirectExport(mode) {
    if (barBusy || selectedPosts.size === 0) return;
    barBusy = true;
    renderSelectionBar();

    refreshMountedSnapshots();
    const snapshots = getSortedSnapshots();
    const topicMeta = root.LShotExtractor.extractTopicMeta(document, window.location);
    const settings = await root.LShotAPI.getSettings();
    const tokens = root.LShotTokens.readNativeTokens(document);

    const tempHost = document.createElement('div');
    tempHost.style.cssText = 'position:fixed;left:-99999px;top:0;pointer-events:none;z-index:-1;';
    document.body.appendChild(tempHost);
    const tempShadow = tempHost.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.textContent = root.LShotTokens.buildCardCss(settings, tokens);
    tempShadow.appendChild(styleEl);

    const stageEl = root.LShotCardBuilder.buildCardElement(topicMeta, snapshots, settings, document);
    tempShadow.appendChild(stageEl);

    try {
      showBarToast(mode === 'copy' ? '正在生成并复制...' : '正在生成 PNG...');
      const exportSettings = mode === 'copy'
        ? { ...settings, sliceMode: false }
        : settings;
      const result = await root.LShotRenderer.renderStageToPngBlobs(stageEl, exportSettings);

      if (mode === 'copy') {
        await root.LShotRenderer.copyBlobToClipboard(result.blobs[0]);
        showBarToast('已复制高清截图到剪贴板');
      } else {
        result.blobs.forEach((blob, idx) => {
          const name = root.LShotRenderer.buildFilename(topicMeta, snapshots, idx, result.blobs.length);
          setTimeout(() => root.LShotRenderer.downloadBlob(blob, name), idx * 240);
        });
        showBarToast(result.blobs.length > 1 ? `已导出 ${result.blobs.length} 张分段图片` : '已下载 PNG');
      }
    } catch (err) {
      console.error('[LINUX DO Shot] Quick export failed:', err);
      showBarToast(err?.message || '导出失败', true);
    } finally {
      tempHost.remove();
      barBusy = false;
      renderSelectionBar();
    }
  }

  function ensureSelectionBar() {
    if (barHost) return;
    const tokens = root.LShotTokens.readNativeTokens(document);
    barHost = document.createElement('div');
    barHost.id = 'lshot-selection-bar-host';
    document.body.appendChild(barHost);

    barShadow = barHost.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.textContent = buildSelectionBarCss(tokens);
    barShadow.appendChild(styleEl);

    const wrap = document.createElement('div');
    wrap.className = 'lsb-wrap';
    wrap.innerHTML = `
      <div class="lsb-toast" id="lsb-toast"></div>
      <div class="lsb-left">
        ${root.LShotCardBuilder.LINUXDO_LOGO_SVG.replace('class="lshot-brand-svg"', 'class="lsb-logo"')}
        <span class="lsb-count" id="lsb-count">勾选要导出的楼层</span>
        <div class="lsb-chips" id="lsb-chips"></div>
      </div>
      <div class="lsb-right">
        <button type="button" class="lsb-btn" id="lsb-preview">预览</button>
        <button type="button" class="lsb-btn" id="lsb-copy">复制</button>
        <button type="button" class="lsb-btn lsb-btn-primary" id="lsb-download">下载 PNG</button>
        <button type="button" class="lsb-close" id="lsb-exit" title="退出截图模式 (Esc)">×</button>
      </div>
    `;
    barShadow.appendChild(wrap);

    barShadow.getElementById('lsb-copy').addEventListener('click', () => quickDirectExport('copy'));
    barShadow.getElementById('lsb-download').addEventListener('click', () => quickDirectExport('download'));
    barShadow.getElementById('lsb-preview').addEventListener('click', () => {
      if (selectedPosts.size === 0) return;
      openPreviewWithCurrentSelection();
    });
    barShadow.getElementById('lsb-exit').addEventListener('click', exitSelectionMode);
  }

  function renderSelectionBar() {
    if (!selecting || !barShadow) return;
    const snapshots = getSortedSnapshots();
    const countEl = barShadow.getElementById('lsb-count');
    const chipsEl = barShadow.getElementById('lsb-chips');
    const empty = snapshots.length === 0;

    countEl.textContent = empty ? '请勾选楼层' : `已选 ${snapshots.length} 楼`;
    chipsEl.innerHTML = '';

    for (const snap of snapshots) {
      const chip = document.createElement('span');
      chip.className = 'lsb-chip';
      chip.title = `#${snap.postNumber} ${snap.displayName}`;
      chip.innerHTML = `<span>#${snap.postNumber}</span>`;
      const xBtn = document.createElement('button');
      xBtn.type = 'button';
      xBtn.className = 'lsb-chip-x';
      xBtn.textContent = '×';
      xBtn.title = `取消 #${snap.postNumber}`;
      xBtn.addEventListener('click', () => unselectByNumber(snap.postNumber));
      chip.appendChild(xBtn);
      chipsEl.appendChild(chip);
    }

    barShadow.getElementById('lsb-preview').disabled = empty || barBusy;
    barShadow.getElementById('lsb-copy').disabled = empty || barBusy;
    barShadow.getElementById('lsb-download').disabled = empty || barBusy;
  }

  function openPreviewWithCurrentSelection() {
    refreshMountedSnapshots();
    const snapshots = getSortedSnapshots();
    if (snapshots.length === 0) return;
    root.LShotStudio.openStudio(snapshots, {
      onRemovePost: (postNumber) => {
        unselectByNumber(postNumber);
      },
      onClose: () => {
        renderSelectionBar();
      },
    });
  }

  function handleSelectionEsc(e) {
    if (e.key === 'Escape' && selecting && !root.LShotStudio.isOpen()) {
      exitSelectionMode();
    }
  }

  function handleBlankAreaClick(e) {
    if (!selecting || root.LShotStudio.isOpen()) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    // Do not interfere when user is selecting text
    if (window.getSelection && window.getSelection().toString().trim().length > 0) return;

    const target = e.target;
    if (!target || typeof target.closest !== 'function') return;

    const postEl = target.closest('.topic-post');
    if (!postEl || !root.LShotExtractor.isPostMounted(postEl)) return;

    // Ignore clicks on links, buttons, inputs, media, text blocks, and interactive widgets
    const ignoreSelector = [
      'a', 'button', 'input', 'label', 'select', 'textarea', 'summary', 'details',
      'img', 'svg', 'video', 'pre', 'code',
      '.cooked p', '.cooked li', '.cooked h1', '.cooked h2', '.cooked h3', '.cooked h4',
      '.cooked blockquote', '.cooked table', '.cooked aside',
      '.post-controls .actions', '.discourse-boosts__list', '.discourse-reactions-actions',
      '.topic-map', '.accepted-answer', '.post-links-container', '.names',
    ].join(', ');

    if (target.closest(ignoreSelector)) return;

    toggleFloorSelection(postEl);
  }

  function enterSelectionMode(initialPostEl) {
    const topicId = root.LShotExtractor.parseTopicId(window.location);
    if (topicId && topicId !== currentTopicId) {
      selectedPosts.clear();
      currentTopicId = topicId;
    }

    if (!selecting) {
      selecting = true;
      document.body.classList.add('lshot-selecting');
      ensureSelectionBar();
      window.addEventListener('keydown', handleSelectionEsc);
      document.addEventListener('click', handleBlankAreaClick);
    }

    injectFloorCheckboxes();

    if (initialPostEl && root.LShotExtractor.isPostMounted(initialPostEl)) {
      toggleFloorSelection(initialPostEl, true);
    } else {
      renderSelectionBar();
    }
    syncTimelineButton();
  }

  function exitSelectionMode() {
    selecting = false;
    selectedPosts.clear();
    document.body.classList.remove('lshot-selecting');
    window.removeEventListener('keydown', handleSelectionEsc);
    document.removeEventListener('click', handleBlankAreaClick);
    if (barHost) {
      barHost.remove();
      barHost = null;
      barShadow = null;
    }
    document.querySelectorAll('.topic-post').forEach((el) => {
      syncPostDomState(el, root.LShotExtractor.extractPostNumber(el));
    });
    syncTimelineButton();
  }

  function scan() {
    scanRaf = false;
    if (!root.LShotExtractor.isTopicPage(window.location)) {
      if (selecting) exitSelectionMode();
      currentTopicId = '';
      lastStyledSibling = null;
      return;
    }
    const tid = root.LShotExtractor.parseTopicId(window.location);
    if (currentTopicId && tid && tid !== currentTopicId) {
      if (selecting) exitSelectionMode();
      lastStyledSibling = null;
    }
    currentTopicId = tid;
    injectFloorCheckboxes();
    syncTimelineButton();
  }

  function scheduleScan() {
    if (scanTimer || scanRaf) return;
    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (scanRaf) return;
      scanRaf = true;
      requestAnimationFrame(scan);
    }, 60);
  }

  function isOwnMutation(mutations) {
    for (const m of mutations) {
      const target = m.target;
      if (target && target.nodeType === 1) {
        if (target.id === 'lshot-studio-host' || target.id === 'lshot-selection-bar-host') continue;
        if (target.classList?.contains('lshot-timeline-btn') || target.classList?.contains('lshot-floor-select')) continue;
      }
      if (m.addedNodes && m.addedNodes.length > 0) {
        let allOwn = true;
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (
            n.id !== 'lshot-studio-host' &&
            n.id !== 'lshot-selection-bar-host' &&
            !n.classList?.contains('lshot-timeline-btn') &&
            !n.classList?.contains('lshot-floor-select')
          ) {
            allOwn = false;
            break;
          }
        }
        if (allOwn) continue;
      }
      return false;
    }
    return true;
  }

  const observer = new MutationObserver((mutations) => {
    if (!isOwnMutation(mutations)) {
      scheduleScan();
    }
  });
  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });

  window.addEventListener('popstate', scheduleScan);

  if (root.LShotAPI?.raw?.runtime?.onMessage) {
    root.LShotAPI.raw.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message || typeof message !== 'object') return undefined;

      if (message.type === 'LSHOT_PING_PAGE') {
        const onTopic = root.LShotExtractor.isTopicPage(window.location);
        const topicMeta = onTopic ? root.LShotExtractor.extractTopicMeta(document, window.location) : null;
        sendResponse({
          ok: true,
          onTopic,
          selecting,
          selectedCount: selectedPosts.size,
          title: topicMeta?.titleText || '',
        });
        return false;
      }

      if (message.type === 'LSHOT_ENTER_SELECT') {
        if (message.mode === 'op') {
          const opCandidate = document.getElementById('post_1')?.closest('.topic-post');
          const op = (opCandidate && root.LShotExtractor.isPostMounted(opCandidate))
            ? opCandidate
            : findBestVisiblePost();
          enterSelectionMode(op);
          if (selectedPosts.size > 0) {
            openPreviewWithCurrentSelection();
          }
          sendResponse({ ok: true });
        } else {
          enterSelectionMode(null);
          sendResponse({ ok: true });
        }
        return false;
      }

      return undefined;
    });
  }

  scheduleScan();
})(typeof globalThis !== 'undefined' ? globalThis : window);
