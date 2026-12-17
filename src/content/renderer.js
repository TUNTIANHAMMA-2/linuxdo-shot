/**
 * High-DPI PNG renderer for LINUX DO Shot.
 * Uses extension background worker to inline all images as base64 data URLs (0 CORS taint),
 * serializes the card into a self-contained SVG <foreignObject>, and rasterizes via <canvas>
 * using the browser's own native CJK & CSS layout engine (identical in Chrome & Firefox).
 */
(function initLShotRenderer(root) {
  // Safe max canvas dimension across Chrome & Firefox
  const MAX_CANVAS_SIDE = 15000;
  const MAX_CANVAS_AREA = 64 * 1024 * 1024; // 64MP
  const SESSION_DATA_URL_CACHE_MAX = 150;
  const sessionDataUrlCache = new Map();

  function cacheSessionDataUrl(url, dataUrl) {
    if (!url || !dataUrl || dataUrl.length > 1.5 * 1024 * 1024) return;
    if (sessionDataUrlCache.has(url)) sessionDataUrlCache.delete(url);
    sessionDataUrlCache.set(url, dataUrl);
    while (sessionDataUrlCache.size > SESSION_DATA_URL_CACHE_MAX) {
      const oldest = sessionDataUrlCache.keys().next().value;
      sessionDataUrlCache.delete(oldest);
    }
  }

  const BROKEN_IMG_PLACEHOLDER = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80" viewBox="0 0 120 80">' +
    '<rect width="120" height="80" rx="8" fill="#E5E7EB"/>' +
    '<text x="60" y="44" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#6B7280">图片无法加载</text>' +
    '</svg>'
  );

  function waitForImagesInDom(el, timeoutMs = 4000) {
    const imgs = Array.from(el.querySelectorAll('img'));
    if (imgs.length === 0) return Promise.resolve();
    return Promise.race([
      Promise.all(imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
      })),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = 'sync';
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(() => resolve(img)).catch(() => resolve(img));
        } else {
          resolve(img);
        }
      };
      img.onerror = (e) => reject(new Error('Failed to load serialized SVG image: ' + String(e?.message || '')));
      img.src = src;
    });
  }

  function canvasToBlob(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas export returned null blob'));
      }, 'image/png');
    });
  }

  function computeSafeScale(width, height, requestedScale) {
    let scale = Number(requestedScale) || 2;
    if (width * scale > MAX_CANVAS_SIDE) {
      scale = Math.min(scale, MAX_CANVAS_SIDE / width);
    }
    if (height * scale > MAX_CANVAS_SIDE) {
      scale = Math.min(scale, MAX_CANVAS_SIDE / height);
    }
    if (width * height * scale * scale > MAX_CANVAS_AREA) {
      scale = Math.min(scale, Math.sqrt(MAX_CANVAS_AREA / (width * height)));
    }
    return Math.max(1, Number(scale.toFixed(2)));
  }

  function sanitizeForXmlAndSvg(rootNode) {
    // Remove HTML comments (comments containing "--" break XML/SVG parsing)
    const walk = (node) => {
      for (const child of Array.from(node.childNodes || [])) {
        if (child.nodeType === 8) {
          child.remove();
        } else {
          if (child.nodeType === 1 && child.tagName?.toLowerCase() === 'svg') {
            child.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          }
          walk(child);
        }
      }
    };
    walk(rootNode);
  }

  async function resolveBlobUrlLocally(blobUrl) {
    try {
      const resp = await fetch(blobUrl);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }

  function buildForeignObjectSvg(clonedStage, cssText, width, height) {
    const serializer = new XMLSerializer();
    // Ensure xmlns is set on the HTML root inside foreignObject for strict XML/XHTML parsing
    clonedStage.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    sanitizeForXmlAndSvg(clonedStage);
    // Strip illegal XML 1.0 control characters (common in pasted terminal logs)
    const xhtml = serializer
      .serializeToString(clonedStage)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

    // Escape any stray ]]> in CSS just in case
    const safeCss = cssText.replace(/\]\]>/g, ']]&gt;');

    return [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `<defs><style type="text/css"><![CDATA[${safeCss}]]></style></defs>`,
      `<foreignObject x="0" y="0" width="100%" height="100%">`,
      xhtml,
      `</foreignObject>`,
      `</svg>`,
    ].join('');
  }

  function computeSmartSlices(stageEl, totalHeight, targetSliceHeight) {
    const stageRect = stageEl.getBoundingClientRect();
    const scaleFactor = (stageRect.height && stageEl.offsetHeight)
      ? (stageEl.offsetHeight / stageRect.height)
      : 1;

    // Collect safe horizontal cut points in the whitespace gap BELOW each block/row/list-item
    const breakYs = new Set([0, totalHeight]);
    const candidates = stageEl.querySelectorAll(
      '.lshot-header, .lshot-post, .lshot-author, .lshot-cooked > *, .lshot-cooked li, .lshot-cooked tr, .lshot-solved, .lshot-reactions, .lshot-boosts, .lshot-post-links, .lshot-topic-map'
    );
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      // Place cut in the margin gap below the element (+5px buffer) so text descenders are never grazed
      const rawBottom = (r.bottom - stageRect.top) * scaleFactor;
      const y = Math.min(totalHeight, Math.round(rawBottom + 5));
      if (y > 40 && y < totalHeight - 20) {
        breakYs.add(y);
      }
    }
    const sortedBreaks = Array.from(breakYs).sort((a, b) => a - b);

    const slices = [];
    let startY = 0;
    const minSliceHeight = Math.round(targetSliceHeight * 0.45);

    while (startY < totalHeight) {
      if (totalHeight - startY <= targetSliceHeight + 120) {
        slices.push({ y: startY, h: totalHeight - startY });
        break;
      }
      const idealEnd = startY + targetSliceHeight;
      let chosenEnd = idealEnd;
      // Pick the largest safe break <= idealEnd that keeps at least minSliceHeight
      for (let i = sortedBreaks.length - 1; i >= 0; i--) {
        const bp = sortedBreaks[i];
        if (bp <= idealEnd && bp >= startY + minSliceHeight) {
          chosenEnd = bp;
          break;
        }
      }
      slices.push({ y: startY, h: chosenEnd - startY });
      startY = chosenEnd;
    }
    return slices;
  }

  /**
   * Renders a live stage DOM element into one or more PNG Blobs.
   * @param {HTMLElement} stageEl - The live rendered `.lshot-stage` element (measured in-DOM)
   * @param {Object} settings - Current studio settings
   * @param {Function} onProgress - Optional status callback
   * @returns {Promise<{ blobs: Blob[], width: number, height: number, scale: number }>}
   */
  async function renderStageToPngBlobs(stageEl, settings, onProgress) {
    const report = (msg) => {
      if (typeof onProgress === 'function') onProgress(msg);
    };

    report('正在准备资源...');
    await waitForImagesInDom(stageEl, 3500);

    // Measure exact unscaled layout dimensions (immune to preview auto-fit CSS zoom)
    const width = Math.ceil(stageEl.offsetWidth || Number(settings.width) || 680);
    const height = Math.ceil(stageEl.offsetHeight || stageEl.scrollHeight || 400);

    // Deep clone stage so we never mutate the live preview
    const cloned = stageEl.cloneNode(true);

    // Collect all remote/blob image URLs (<img>, SVG <image>, and inline style background-image url(...))
    const imgNodes = Array.from(cloned.querySelectorAll('img'));
    const svgImageNodes = Array.from(cloned.querySelectorAll('image'));
    const styledNodes = Array.from(cloned.querySelectorAll('[style*="url("]'));

    const urlSet = new Set();
    const blobUrls = new Set();
    const collectUrl = (u) => {
      if (!u || u.startsWith('data:')) return;
      if (u.startsWith('blob:')) blobUrls.add(u);
      else if (/^https?:\/\//i.test(u)) urlSet.add(u);
    };

    for (const img of imgNodes) collectUrl(img.getAttribute('src'));
    for (const sImg of svgImageNodes) {
      collectUrl(sImg.getAttribute('href') || sImg.getAttribute('xlink:href'));
    }
    for (const el of styledNodes) {
      const styleVal = el.getAttribute('style') || '';
      const matches = styleVal.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi);
      for (const m of matches) collectUrl(m[1]);
    }

    const dataUrlMap = {};
    const uncachedUrls = [];
    for (const u of urlSet) {
      const hit = sessionDataUrlCache.get(u);
      if (hit) dataUrlMap[u] = hit;
      else uncachedUrls.push(u);
    }

    if (uncachedUrls.length > 0) {
      report(`正在无损内联 ${uncachedUrls.length} 张图片...`);
      const fetched = await root.LShotAPI.fetchImagesAsDataUrls(uncachedUrls);
      for (const [u, d] of Object.entries(fetched)) {
        dataUrlMap[u] = d;
        cacheSessionDataUrl(u, d);
      }
    }
    if (blobUrls.size > 0) {
      await Promise.all(Array.from(blobUrls).map(async (bUrl) => {
        const resolved = await resolveBlobUrlLocally(bUrl);
        if (resolved) dataUrlMap[bUrl] = resolved;
      }));
    }

    for (const img of imgNodes) {
      const origSrc = img.getAttribute('src');
      if (!origSrc || origSrc.startsWith('data:')) continue;
      img.setAttribute('src', dataUrlMap[origSrc] || BROKEN_IMG_PLACEHOLDER);
      img.removeAttribute('srcset');
      img.removeAttribute('crossorigin');
    }
    for (const sImg of svgImageNodes) {
      const hrefAttr = sImg.hasAttribute('href') ? 'href' : 'xlink:href';
      const orig = sImg.getAttribute(hrefAttr);
      if (!orig || orig.startsWith('data:')) continue;
      if (dataUrlMap[orig]) sImg.setAttribute(hrefAttr, dataUrlMap[orig]);
      else sImg.remove();
    }
    for (const el of styledNodes) {
      const styleVal = el.getAttribute('style') || '';
      const replaced = styleVal.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi, (full, rawUrl) => {
        if (!rawUrl || rawUrl.startsWith('data:')) return full;
        return dataUrlMap[rawUrl] ? `url("${dataUrlMap[rawUrl]}")` : 'none';
      });
      el.setAttribute('style', replaced);
    }

    report('正在生成图片...');
    const cssText = root.LShotTokens.buildCardCss(settings);
    const svgMarkup = buildForeignObjectSvg(cloned, cssText, width, height);
    const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);

    const renderedImg = await loadImage(svgDataUrl);
    const effectiveScale = computeSafeScale(width, height, settings.scale);

    // Support auto-slicing for ultra-tall posts (e.g. Xiaohongshu / WeChat friendly)
    const sliceEnabled = Boolean(settings.sliceMode);
    const sliceCssHeight = Math.max(600, Number(settings.sliceHeight) || 1600);

    if (!sliceEnabled || height <= sliceCssHeight + 120) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * effectiveScale);
      canvas.height = Math.round(height * effectiveScale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.scale(effectiveScale, effectiveScale);
      ctx.drawImage(renderedImg, 0, 0, width, height);

      const blob = await canvasToBlob(canvas);
      return {
        blobs: [blob],
        width: canvas.width,
        height: canvas.height,
        scale: effectiveScale,
      };
    }

    // Multi-slice export (snapped to clean block/row gaps with comfortable top/bottom white margins)
    const slices = computeSmartSlices(stageEl, height, sliceCssHeight);
    const blobs = [];
    for (let i = 0; i < slices.length; i++) {
      report(`正在分段渲染 (${i + 1}/${slices.length})...`);
      const { y: sy, h: sh } = slices[i];
      const padTop = i > 0 ? 24 : 0;
      const padBottom = i < slices.length - 1 ? 24 : 0;
      const outH = sh + padTop + padBottom;

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(width * effectiveScale);
      canvas.height = Math.round(outH * effectiveScale);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.scale(effectiveScale, effectiveScale);

      // Fill clean pure white background and clip strictly to the slice region
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, outH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, padTop, width, sh);
      ctx.clip();
      ctx.drawImage(renderedImg, 0, padTop - sy, width, height);
      ctx.restore();

      blobs.push(await canvasToBlob(canvas));
    }

    return {
      blobs,
      width: Math.round(width * effectiveScale),
      height: Math.round(height * effectiveScale),
      scale: effectiveScale,
    };
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function copyBlobToClipboard(blob) {
    if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
      throw new Error('当前浏览器环境不支持直接复制 PNG 到剪贴板，请使用下载按钮');
    }
    const item = new ClipboardItem({ 'image/png': blob });
    await navigator.clipboard.write([item]);
  }

  function buildFilename(topicMeta, posts, partIndex, totalParts) {
    const tid = topicMeta.topicId ? `t${topicMeta.topicId}` : 'post';
    const floorPart = posts.length === 1
      ? `p${posts[0].postNumber}`
      : `p${posts[0].postNumber}-${posts[posts.length - 1].postNumber}`;
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const suffix = totalParts > 1 ? `-part${partIndex + 1}` : '';
    return `linuxdo-${tid}-${floorPart}-${stamp}${suffix}.png`;
  }

  root.LShotRenderer = {
    renderStageToPngBlobs,
    downloadBlob,
    copyBlobToClipboard,
    buildFilename,
    computeSafeScale,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
