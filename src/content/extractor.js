/**
 * Discourse / LINUX DO DOM extractor & content sanitizer.
 * Cloaking-safe: detects unmounted/virtualized Discourse posts and creates
 * self-contained immutable post snapshots so scrolling never loses content.
 */
(function initLShotExtractor(root) {
  function resolveUrl(rawUrl, baseHref) {
    if (!rawUrl) return '';
    if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return rawUrl;
    try {
      return new URL(rawUrl, baseHref || window.location.href).href;
    } catch {
      return rawUrl;
    }
  }

  function isTopicPage(loc) {
    const pathname = (loc || window.location).pathname || '';
    return /^\/t\//.test(pathname);
  }

  function parseTopicId(loc) {
    const pathname = (loc || window.location).pathname || '';
    const match = pathname.match(/^\/t\/(?:[^/]+\/)?(\d+)/);
    return match ? match[1] : '';
  }

  function formatDateObj(d) {
    if (!d || Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day} ${hh}:${mm}`;
  }

  function formatTimestamp(dateEl) {
    if (!dateEl) return '';
    const dataTime = dateEl.getAttribute?.('data-time');
    if (dataTime && /^\d+$/.test(dataTime)) {
      const formatted = formatDateObj(new Date(Number(dataTime)));
      if (formatted) return formatted;
    }
    const datetime = dateEl.getAttribute?.('datetime');
    if (datetime) {
      const formatted = formatDateObj(new Date(datetime));
      if (formatted) return formatted;
    }
    // Only use title when it actually contains digits (never generic tooltips like "发布日期" / "Post date")
    const title = (dateEl.getAttribute?.('title') || '').trim();
    if (title && /\d/.test(title)) {
      return title;
    }
    return (dateEl.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function extractPostDate(postEl) {
    if (!postEl) return '';
    // Strictly query inner timestamp elements BEFORE outer <a> wrappers
    // (querySelector comma-lists return earliest DOM node, where <a title="发布日期"> precedes <span class="relative-date">)
    const relEl = postEl.querySelector('.topic-meta-data .post-date .relative-date')
      || postEl.querySelector('.post-infos .relative-date')
      || postEl.querySelector('.relative-date[data-time]')
      || postEl.querySelector('.relative-date');
    if (relEl) {
      const t = formatTimestamp(relEl);
      if (t) return t;
    }

    const timeEl = postEl.querySelector('.topic-meta-data time[datetime], .post-infos time[datetime], .post-date time');
    if (timeEl) {
      const t = formatTimestamp(timeEl);
      if (t) return t;
    }

    const linkEl = postEl.querySelector('.topic-meta-data .post-date a, a.post-date');
    if (linkEl) {
      return (linkEl.textContent || '').replace(/\s+/g, ' ').trim();
    }
    return '';
  }

  // Pre-compiled patterns for fast-path sanitization
  const INVISIBLE_QUICK_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u180E\u00AD]/;
  const INVISIBLE_STRIP_RE = /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\u180E\u00AD]/g;
  const ZWJ_STANDALONE_RE = /(^|[^\uD800-\uDBFF\uDC00-\uDFFF\uFE0F\u2600-\u27BF])\u200D+(?![\uD800-\uDBFF\uDC00-\uDFFF\uFE0F\u2600-\u27BF])/g;
  const HIDDEN_STYLE_RE = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?(?:\s*;|\s*$)|font-size\s*:\s*0(?:px|em|rem|pt|%)?(?:\s*;|\s*$)|color\s*:\s*(?:transparent|rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*0(?:\.0+)?\s*\)))/i;
  const JS_URI_RE = /^\s*javascript:/i;

  /**
   * Strips invisible zero-width / format watermark characters while preserving
   * ZWJ (\u200D) inside compound emoji sequences (e.g. 👨‍👩‍👧).
   */
  function stripInvisibleChars(str) {
    if (!str) return '';
    const s = String(str);
    if (!INVISIBLE_QUICK_RE.test(s)) return s;
    return s.replace(INVISIBLE_STRIP_RE, '').replace(ZWJ_STANDALONE_RE, '$1');
  }

  function isHiddenWatermarkElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'IMG' || tag === 'SVG' || tag === 'DETAILS' || tag === 'SUMMARY' || tag === 'BR' || tag === 'HR') {
      return false;
    }
    if (el.hasAttribute?.('hidden')) return true;

    const style = el.getAttribute?.('style');
    return Boolean(style && HIDDEN_STYLE_RE.test(style));
  }

  function stripSafeAttributes(el) {
    const attrs = el.attributes;
    if (!attrs || attrs.length === 0) return;
    for (let i = attrs.length - 1; i >= 0; i--) {
      const attr = attrs[i];
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if ((name === 'href' || name === 'src') && JS_URI_RE.test(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  }

  function stripHiddenAndZeroWidth(node, sanitizeAttrs = false) {
    if (!node) return;
    if (node.nodeType === 3) {
      const cleaned = stripInvisibleChars(node.nodeValue);
      if (cleaned !== node.nodeValue) node.nodeValue = cleaned;
      return;
    }
    if (node.nodeType === 1 && sanitizeAttrs) {
      stripSafeAttributes(node);
    }
    const children = Array.from(node.childNodes || []);
    for (const child of children) {
      if (child.nodeType === 8) {
        child.remove();
      } else if (child.nodeType === 1 && isHiddenWatermarkElement(child)) {
        child.remove();
      } else {
        stripHiddenAndZeroWidth(child, sanitizeAttrs);
      }
    }
  }

  function extractBoosts(postEl, doc = document, baseHref = window.location.href) {
    if (!postEl || typeof postEl.querySelectorAll !== 'function') return [];

    // Primary: exact official LINUX DO / discourse-boosts bubble selector
    let bubbles = Array.from(postEl.querySelectorAll('.discourse-boosts__bubble'));

    // Secondary fallbacks for alternate Discourse boost plugin versions
    if (bubbles.length === 0) {
      bubbles = Array.from(postEl.querySelectorAll(
        '.discourse-boosts__list > *:not(.discourse-boosts-trigger), [data-boost-id], .post-boost, .boost-item, .boost__item, .boost'
      ));
    }

    // Keep only non-.cooked, non-trigger leaf bubbles (never drop distinct bubbles with identical text!)
    const bubbleSet = new Set(bubbles);
    const items = bubbles.filter((el) => {
      if (el.closest('.cooked')) return false;
      const cls = String(el.className || '').toLowerCase();
      if (/discourse-boosts-trigger|add-boost|create-boost|new-boost|boost-composer|boost-input/.test(cls)) {
        return false;
      }
      for (const other of bubbleSet) {
        if (other !== el && el.contains(other)) return false;
      }
      return true;
    });

    const boosts = [];

    for (const item of items) {
      // Extract small user avatar directly from original item
      const origAvatar = item.querySelector('img.avatar, img[class*="avatar"], .avatar img');
      let avatarUrl = '';
      if (origAvatar) {
        avatarUrl = resolveUrl(origAvatar.getAttribute('src') || origAvatar.getAttribute('data-src'), baseHref);
        if (avatarUrl && /\/user_avatar\/.*\/\d+\//.test(avatarUrl)) {
          avatarUrl = avatarUrl.replace(/\/(\d+)\/(\d+_\d+\.)/, '/48/$2');
        }
      }

      // Prefer exact cooked content node (.discourse-boosts__cooked) so buttons/wrappers around it never wipe text
      const origContent = item.querySelector(
        '.discourse-boosts__cooked, .boost-content, .post-boost__content, .boost__content, .boost-text'
      );

      let contentClone;
      if (origContent) {
        contentClone = origContent.cloneNode(true);
        contentClone.querySelectorAll('script, style, .sr-only').forEach((n) => n.remove());
      } else {
        contentClone = item.cloneNode(true);
        contentClone.querySelectorAll(
          'img.avatar, img[class*="avatar"], .avatar, script, style, svg, .boost-actions, .boost-delete, .d-icon, .sr-only'
        ).forEach((n) => n.remove());
      }

      // Normalize emojis / inline images inside boost text
      contentClone.querySelectorAll('img').forEach((img) => {
        const src = resolveUrl(img.getAttribute('src') || img.getAttribute('data-src'), baseHref);
        if (src) img.setAttribute('src', src);
        img.removeAttribute('srcset');
        img.removeAttribute('loading');
        img.removeAttribute('decoding');
      });

      contentClone.querySelectorAll('*').forEach((el) => {
        for (const attr of Array.from(el.attributes)) {
          if (attr.name.toLowerCase().startsWith('on')) el.removeAttribute(attr.name);
        }
      });

      stripHiddenAndZeroWidth(contentClone);

      const textOnly = stripInvisibleChars(contentClone.textContent || '').replace(/\s+/g, ' ').trim();
      const hasEmoji = Boolean(contentClone.querySelector('img'));
      if (!textOnly && !hasEmoji) continue;

      boosts.push({
        avatarUrl,
        contentHtml: contentClone.innerHTML.trim(),
        text: textOnly,
      });
    }

    return boosts;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function extractCategoryColor(doc) {
    const wrapper = doc.querySelector('#topic-title .badge-category__wrapper, #topic-title .badge-category');
    if (wrapper) {
      const inlineVar = wrapper.style?.getPropertyValue?.('--category-badge-color')?.trim();
      if (inlineVar) return inlineVar;
      const dot = wrapper.querySelector('.badge-category-bg, .badge-category__icon');
      if (dot && typeof window !== 'undefined' && window.getComputedStyle) {
        const bg = window.getComputedStyle(dot).backgroundColor;
        if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') return bg;
      }
    }
    return '';
  }

  function inlineBadgeNode(el, doc, loc) {
    const clone = el.cloneNode(true);
    clone.querySelectorAll('script, style, .sr-only').forEach((n) => n.remove());

    // Capture live computed icon colors before detaching from page CSS
    const origSvgs = Array.from(el.querySelectorAll('svg'));
    const cloneSvgs = Array.from(clone.querySelectorAll('svg'));
    if (typeof window !== 'undefined' && window.getComputedStyle) {
      cloneSvgs.forEach((cSvg, idx) => {
        const oSvg = origSvgs[idx];
        if (oSvg) {
          const cs = window.getComputedStyle(oSvg);
          if (cs?.color) cSvg.style.color = cs.color;
        }
      });
    }

    inlineSvgSprites(clone, doc);

    clone.querySelectorAll('img').forEach((img) => {
      const src = resolveUrl(img.getAttribute('src') || img.getAttribute('data-src'), loc.href);
      if (src) img.setAttribute('src', src);
      img.removeAttribute('srcset');
      img.removeAttribute('loading');
      img.removeAttribute('decoding');
    });

    clone.querySelectorAll('*').forEach((node) => {
      for (const attr of Array.from(node.attributes)) {
        if (attr.name.toLowerCase().startsWith('on')) node.removeAttribute(attr.name);
      }
    });
    stripHiddenAndZeroWidth(clone);
    return clone;
  }

  function extractTopicMeta(doc = document, loc = window.location) {
    const titleEl = doc.querySelector(
      '#topic-title .fancy-title, #topic-title h1 a, h1.topic-title, .header-title .topic-link'
    );
    let titleHtml = '';
    let titleText = '';

    if (titleEl) {
      const clone = titleEl.cloneNode(true);
      clone.querySelectorAll('.sr-only, .edit-topic').forEach((n) => n.remove());
      clone.querySelectorAll('img').forEach((img) => {
        const src = resolveUrl(img.getAttribute('src'), loc.href);
        if (src) img.setAttribute('src', src);
      });
      stripHiddenAndZeroWidth(clone);
      titleHtml = clone.innerHTML.trim();
      titleText = stripInvisibleChars(clone.textContent || '').trim();
    } else {
      titleText = stripInvisibleChars((doc.title || '').replace(/\s*-\s*LINUX DO.*$/i, '')).trim();
      titleHtml = escapeHtml(titleText);
    }

    const catWrapper = doc.querySelector(
      '#topic-title .badge-category__wrapper, #topic-title .badge-category, .extra-info-wrapper .badge-category__wrapper'
    );
    const catEl = doc.querySelector(
      '#topic-title .badge-category__name, #topic-title .category-name, .extra-info-wrapper .badge-category__name'
    );
    const category = catEl ? stripInvisibleChars(catEl.textContent).trim() : '';
    const categoryColor = extractCategoryColor(doc);
    let categoryHtml = '';
    if (catWrapper) {
      const cClone = inlineBadgeNode(catWrapper, doc, loc);
      // Preserve inline --category-badge-color if present
      const catColorVar = catWrapper.style?.getPropertyValue?.('--category-badge-color')?.trim();
      if (catColorVar) {
        cClone.style?.setProperty?.('--category-badge-color', catColorVar);
      }
      categoryHtml = cClone.innerHTML.trim();
    }

    const tagEls = doc.querySelectorAll(
      '#topic-title .discourse-tags .discourse-tag, .title-wrapper .discourse-tag, .extra-info-wrapper .discourse-tag'
    );
    const tags = [];
    const tagItems = [];
    const seenTags = new Set();
    for (const el of tagEls) {
      const text = stripInvisibleChars(el.textContent).trim();
      if (!text || seenTags.has(text)) continue;
      seenTags.add(text);
      tags.push(text);
      const tClone = inlineBadgeNode(el, doc, loc);
      tagItems.push({ text, html: tClone.innerHTML.trim() });
    }

    const topicId = parseTopicId(loc);
    const origin = loc.origin && loc.origin !== 'null' ? loc.origin : 'https://linux.do';
    const canonicalUrl = topicId ? `${origin}/t/topic/${topicId}` : loc.href;

    return {
      topicId,
      titleText,
      titleHtml,
      category,
      categoryColor,
      categoryHtml,
      tags,
      tagItems,
      canonicalUrl,
    };
  }

  function inlineSvgSprites(container, doc) {
    const uses = container.querySelectorAll('svg use');
    uses.forEach((useEl) => {
      const href = useEl.getAttribute('href') || useEl.getAttribute('xlink:href');
      if (!href || !href.startsWith('#')) return;
      const symbol = doc.getElementById(href.slice(1));
      const parentSvg = useEl.closest('svg');
      if (!symbol || !parentSvg) {
        parentSvg?.remove();
        return;
      }
      if (!parentSvg.getAttribute('viewBox') && symbol.getAttribute('viewBox')) {
        parentSvg.setAttribute('viewBox', symbol.getAttribute('viewBox'));
      }
      const g = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.innerHTML = symbol.innerHTML;
      useEl.replaceWith(g);
    });
  }

  function sanitizeCooked(cookedEl, options = {}, doc = document, baseHref = window.location.href) {
    if (!cookedEl) return '';
    const clone = cookedEl.cloneNode(true);

    // Preserve live computed icon colors on SVGs inside .cooked (e.g. category icons in quoted topic cards)
    const origSvgs = Array.from(cookedEl.querySelectorAll('svg'));
    const cloneSvgs = Array.from(clone.querySelectorAll('svg'));
    if (typeof window !== 'undefined' && window.getComputedStyle && origSvgs.length === cloneSvgs.length) {
      cloneSvgs.forEach((cSvg, idx) => {
        const cs = window.getComputedStyle(origSvgs[idx]);
        if (cs?.color) cSvg.style.color = cs.color;
      });
    }

    const removeSelectors = [
      'script',
      'style',
      'iframe',
      'object',
      'embed',
      '.codeblock-buttons',
      '.codeblock-button-wrapper > button',
      '.codeblock-button-wrapper > .codeblock-buttons',
      '.fullscreen-code-btn',
      '.lightbox-wrapper .meta',
      '.image-controls',
      '.quote-controls',
      'aside.quote .title .d-icon-chevron-down',
      'aside.quote .title .d-icon-chevron-up',
      '.post-retort__container',
      '.cooked-selection-barrier',
      'button.copy-cmd',
      '.fullscreen-table-wrapper .open-popup-link',
      '.d-icon-unlink',
    ];
    clone.querySelectorAll(removeSelectors.join(',')).forEach((el) => el.remove());

    inlineSvgSprites(clone, doc);

    clone.querySelectorAll('picture').forEach((pic) => {
      const innerImg = pic.querySelector('img');
      if (innerImg) pic.replaceWith(innerImg);
      else pic.remove();
    });

    // Replace <video> with its poster <img> or a clean static placeholder
    clone.querySelectorAll('video').forEach((video) => {
      const poster = resolveUrl(video.getAttribute('poster'), baseHref);
      if (poster) {
        const img = doc.createElement('img');
        img.setAttribute('src', poster);
        video.replaceWith(img);
      } else {
        const box = doc.createElement('div');
        box.className = 'lshot-video-placeholder';
        box.textContent = '[视频内容]';
        video.replaceWith(box);
      }
    });

    clone.querySelectorAll('img').forEach((img) => {
      const parentLightbox = img.closest('a.lightbox');
      const rawSrc = img.getAttribute('src') || '';
      const origSrc = img.getAttribute('data-orig-src') || img.getAttribute('data-src') || '';
      const candidateSrc = (rawSrc.startsWith('data:image/') && origSrc)
        ? origSrc
        : (rawSrc || origSrc || parentLightbox?.getAttribute('href') || '');
      const abs = resolveUrl(candidateSrc, baseHref);
      if (abs) img.setAttribute('src', abs);
      img.removeAttribute('srcset');
      img.removeAttribute('loading');
      img.removeAttribute('decoding');
      // Only strip large fixed dimensions; preserve small inline badge/icon dimensions (<= 120px)
      if (!img.classList.contains('emoji') && !img.classList.contains('avatar')) {
        const w = Number(img.getAttribute('width'));
        const h = Number(img.getAttribute('height'));
        if (!w || w > 120) img.removeAttribute('width');
        if (!h || h > 120) img.removeAttribute('height');
      }
    });

    if (options.expandDetails) {
      clone.querySelectorAll('details').forEach((d) => d.setAttribute('open', 'open'));
    }

    // Single combined pass: strips on*/javascript: attributes, HTML comments, hidden watermark nodes, and zero-width chars
    stripHiddenAndZeroWidth(clone, true);

    return clone.innerHTML;
  }

  function extractPostNumber(postEl) {
    if (!postEl) return 0;
    const idAttr = postEl.id || postEl.querySelector('article[id^="post_"]')?.id || '';
    const idMatch = idAttr.match(/post_(\d+)/);
    if (idMatch) return Number(idMatch[1]);

    const article = postEl.matches?.('article') ? postEl : postEl.querySelector('article');
    const dataPostNum = article?.getAttribute('data-post-number') || postEl.getAttribute?.('data-post-number');
    if (dataPostNum) return Number(dataPostNum);

    const link = postEl.querySelector('.post-infos .post-date a[href], a.post-date[href]');
    if (link) {
      const m = (link.getAttribute('href') || '').match(/\/(\d+)(?:\?.*)?$/);
      if (m) return Number(m[1]);
    }
    return 1;
  }

  /**
   * Returns true only when the post element is actually mounted (not cloaked/emptied by Discourse).
   */
  function isPostMounted(postEl) {
    if (!postEl || !postEl.isConnected) return false;
    if (postEl.classList?.contains('cloaked')) return false;
    const cooked = postEl.querySelector('.regular.contents .cooked, .cooked');
    const meta = postEl.querySelector('.topic-meta-data, .names');
    return Boolean(cooked && meta);
  }

  function extractReactions(postEl, doc = document, baseHref = window.location.href) {
    if (!postEl || typeof postEl.querySelector !== 'function') return '';
    const counterEl = postEl.querySelector(
      '.discourse-reactions-actions .discourse-reactions-counter, .discourse-reactions-counter'
    );
    if (!counterEl) return '';

    const clone = counterEl.cloneNode(true);
    clone.querySelectorAll('script, style, .sr-only, .discourse-reactions-state-panel').forEach((n) => n.remove());
    inlineSvgSprites(clone, doc);

    clone.querySelectorAll('img').forEach((img) => {
      const src = resolveUrl(img.getAttribute('src') || img.getAttribute('data-src'), baseHref);
      if (src) img.setAttribute('src', src);
      img.removeAttribute('srcset');
      img.removeAttribute('loading');
      img.removeAttribute('decoding');
    });

    const text = stripInvisibleChars(clone.textContent || '').replace(/\s+/g, ' ').trim();
    const hasVisual = Boolean(clone.querySelector('img, svg'));
    if (!text && !hasVisual) return '';
    return clone.innerHTML.trim();
  }

  function extractTopicMap(postEl, postNumber, doc = document, baseHref = window.location.href) {
    if (!postEl || postNumber !== 1 || typeof postEl.querySelector !== 'function') return null;
    const mapEl = postEl.querySelector('.topic-map')
      || doc?.querySelector?.('#post_1 .topic-map, .topic-map');
    if (!mapEl) return null;

    const stats = [];
    const seenStats = new Set();
    let statNodes = Array.from(
      mapEl.querySelectorAll(
        '.topic-map__stats .topic-map__stat, .topic-map__stats li, .topic-map__stats button, .map ul li, [class*="topic-map__"][class*="-trigger"]'
      )
    );
    if (statNodes.length === 0) {
      const statsWrap = mapEl.querySelector('.topic-map__stats, .map .information');
      if (statsWrap) statNodes = Array.from(statsWrap.children);
    }

    // Filter out nested duplicates and non-stat action triggers
    const statNodeSet = new Set(statNodes);
    statNodes = statNodes.filter((el) => {
      if (el.closest?.('.topic-map__buttons, .topic-map__additional-contents')) return false;
      for (const other of statNodeSet) {
        if (other !== el && other.contains?.(el)) return false;
      }
      return true;
    });

    for (const node of statNodes) {
      if (node.classList?.contains('avatars')) continue;

      const numEl = node.querySelector('.number, strong');
      let value = numEl ? stripInvisibleChars(numEl.textContent).trim() : '';

      const labelEl = node.querySelector('.topic-map__stat-label, [class*="stat-label"], h4');
      let label = (labelEl && labelEl !== numEl && !labelEl.contains?.(numEl))
        ? stripInvisibleChars(labelEl.textContent).trim()
        : '';

      if (!value || !label) {
        const clone = node.cloneNode(true);
        clone.querySelectorAll('img, svg, .avatars, .sr-only').forEach((n) => n.remove());
        if (numEl) clone.querySelectorAll('.number, strong').forEach((n) => n.remove());
        const restText = stripInvisibleChars(clone.textContent || '').trim().replace(/\s+/g, ' ');
        if (value && restText) {
          label = label || restText;
        } else if (!value && restText) {
          const parts = restText.split(' ').filter(Boolean);
          if (parts.length >= 2) {
            value = parts[0];
            label = label || parts.slice(1).join(' ');
          }
        }
      }

      // Reject empty, duplicate, or purely numeric labels (e.g. "5 5")
      if (!value || !label || value === label || /^\d+$/.test(label)) continue;
      const key = `${value}|${label}`;
      if (seenStats.has(key)) continue;
      seenStats.add(key);
      stats.push({ value, label });
    }

    const avatars = [];
    const seenAvatars = new Set();
    const avatarImgs = mapEl.querySelectorAll(
      '.topic-map__users-list img.avatar, .avatars img.avatar, .topic-map__stat img.avatar, img.avatar'
    );
    for (const img of avatarImgs) {
      let src = resolveUrl(img.getAttribute('src') || img.getAttribute('data-src'), baseHref);
      if (!src || seenAvatars.has(src)) continue;
      if (/\/user_avatar\/.*\/\d+\//.test(src)) {
        src = src.replace(/\/(\d+)\/(\d+_\d+\.)/, '/48/$2');
      }
      seenAvatars.add(src);
      avatars.push(src);
      if (avatars.length >= 8) break;
    }

    if (stats.length === 0 && avatars.length === 0) return null;
    return { stats, avatars };
  }

  function extractPostLinks(postEl) {
    if (!postEl || typeof postEl.querySelectorAll !== 'function') return [];
    const linkEls = postEl.querySelectorAll('.post-links-container ul.post-links li a.track-link, .post-links-container .post-links li a');
    const links = [];
    const seen = new Set();

    for (const a of linkEls) {
      const clone = a.cloneNode(true);
      const badgeEl = clone.querySelector('.badge-notification.clicks, .clicks');
      const clicks = badgeEl ? stripInvisibleChars(badgeEl.textContent).trim() : '';
      if (badgeEl) badgeEl.remove();
      clone.querySelectorAll('svg, .d-icon, .sr-only').forEach((n) => n.remove());

      const title = stripInvisibleChars(clone.textContent || '').replace(/\s+/g, ' ').trim();
      if (!title || seen.has(title)) continue;
      seen.add(title);
      links.push({ title, clicks });
    }
    return links;
  }

  function extractSolvedAnswer(postEl, doc = document, baseHref = window.location.href) {
    if (!postEl || typeof postEl.querySelector !== 'function') return '';
    const solvedEl = postEl.querySelector(
      '.accepted-answer, .solved-accepted-answer, .accepted-answers, [class*="accepted-answer"]:not(button), [class*="post-solved"]:not(button)'
    );
    if (!solvedEl || solvedEl.closest('.cooked')) return '';

    const clone = solvedEl.cloneNode(true);
    clone.querySelectorAll(
      'script, style, button, .sr-only, .quote-controls, .accepted-answer__controls, .accepted-answer--controls, .d-icon-chevron-down, .d-icon-chevron-up, .d-icon-angle-down, .d-icon-angle-up'
    ).forEach((n) => n.remove());

    clone.querySelectorAll('a').forEach((a) => {
      const txt = (a.textContent || '').trim();
      if (txt === '阅读更多' || /^read more$/i.test(txt) || a.classList?.contains('read-more')) {
        a.remove();
      }
    });

    inlineSvgSprites(clone, doc);
    clone.querySelectorAll('img').forEach((img) => {
      const src = resolveUrl(img.getAttribute('src') || img.getAttribute('data-src'), baseHref);
      if (src) img.setAttribute('src', src);
      img.removeAttribute('srcset');
      img.removeAttribute('loading');
      img.removeAttribute('decoding');
    });
    stripHiddenAndZeroWidth(clone);

    // Extract individual quote/answer items deterministically
    const quoteEls = Array.from(clone.querySelectorAll('aside.quote, .quote'));
    const items = [];
    for (const q of quoteEls) {
      const titleEl = q.querySelector('.title');
      const bodyEl = q.querySelector('blockquote') || q;
      const authorHtml = titleEl ? titleEl.innerHTML.trim() : '';
      const bodyHtml = bodyEl ? bodyEl.innerHTML.trim() : '';
      if (bodyHtml || authorHtml) {
        items.push({ authorHtml, bodyHtml });
      }
    }

    // Fallback when solved block contains a single direct blockquote without aside.quote
    if (items.length === 0) {
      const directBody = clone.querySelector('blockquote, .cooked');
      if (directBody) {
        items.push({ authorHtml: '', bodyHtml: directBody.innerHTML.trim() });
      }
    }

    if (items.length === 0) return '';

    const countMatch = stripInvisibleChars(clone.textContent || '').match(/(\d+\s*(?:个)?解决方案|\d+\s*solutions?)/i);
    const countHtml = countMatch
      ? `<span class="lshot-solved-count">${escapeHtml(countMatch[1])}</span>`
      : '';

    const itemsHtml = items.map((it) => `
      <div class="lshot-solved-item">
        ${it.authorHtml ? `<div class="lshot-solved-author">${it.authorHtml}</div>` : ''}
        ${it.bodyHtml ? `<div class="lshot-solved-body">${it.bodyHtml}</div>` : ''}
      </div>
    `).join('');

    return `
      <div class="lshot-solved-header">
        <span class="lshot-solved-badge">✓ 已解决</span>
        ${countHtml}
      </div>
      <div class="lshot-solved-list">${itemsHtml}</div>
    `.trim();
  }

  function extractPost(postEl, options = {}, doc = document, loc = window.location) {
    if (!postEl) return null;
    const postNumber = extractPostNumber(postEl);
    const article = postEl.matches?.('article') ? postEl : (postEl.querySelector('article') || postEl);
    const postId = article.getAttribute('data-post-id') || postEl.getAttribute?.('data-post-id') || String(postNumber);

    const cookedEl = postEl.querySelector('.regular.contents .cooked, .cooked');
    const metaEl = postEl.querySelector('.topic-body > .topic-meta-data')
      || postEl.querySelector('.topic-meta-data');
    // Guard against Discourse virtual-scroll cloaked placeholders
    if (!cookedEl && !metaEl) {
      return null;
    }

    const avatarImg = postEl.querySelector('.topic-avatar img.avatar, .post-avatar img.avatar, img.avatar');
    let avatarUrl = avatarImg ? resolveUrl(avatarImg.getAttribute('src'), loc.href) : '';
    if (avatarUrl && /\/user_avatar\/.*\/\d+\//.test(avatarUrl)) {
      avatarUrl = avatarUrl.replace(/\/(\d+)\/(\d+_\d+\.)/, '/96/$2');
    }

    // Strictly scope author lookup to THIS post's own .topic-meta-data .names
    // so a post without .full-name can NEVER steal a name from a nested quote or reply preview
    const namesEl = metaEl ? (metaEl.querySelector('.names') || metaEl) : null;
    const fullNameEl = namesEl?.querySelector('.full-name a, .first.full-name a') || null;
    const usernameEl = namesEl?.querySelector('.username a, .first.username a, a[data-user-card]') || null;
    const userTitleEl = namesEl?.querySelector('.user-title') || null;

    const username = (usernameEl?.textContent || usernameEl?.getAttribute('data-user-card') || '').trim().replace(/^@/, '');
    const displayName = (fullNameEl?.textContent || '').trim() || username || '匿名用户';
    const userTitle = (userTitleEl?.textContent || '').trim();

    const dateText = extractPostDate(postEl);

    const cookedHtml = sanitizeCooked(cookedEl, options, doc, loc.href);
    const excerpt = (cookedEl?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 64);
    const reactionsHtml = extractReactions(postEl, doc, loc.href);
    const solvedHtml = extractSolvedAnswer(postEl, doc, loc.href);
    const boosts = extractBoosts(postEl, doc, loc.href);
    const postLinks = extractPostLinks(postEl);
    const topicMap = extractTopicMap(postEl, postNumber, doc, loc.href);

    const topicId = parseTopicId(loc);
    const origin = loc.origin && loc.origin !== 'null' ? loc.origin : 'https://linux.do';
    const postUrl = topicId
      ? (postNumber > 1 ? `${origin}/t/topic/${topicId}/${postNumber}` : `${origin}/t/topic/${topicId}`)
      : loc.href;

    return {
      postId,
      postNumber,
      isOp: postNumber === 1,
      avatarUrl,
      displayName,
      username,
      userTitle,
      dateText,
      cookedHtml,
      solvedHtml,
      reactionsHtml,
      boosts,
      postLinks,
      topicMap,
      excerpt,
      postUrl,
    };
  }

  function listLoadedPosts(doc = document, loc = window.location) {
    const nodes = Array.from(doc.querySelectorAll('.post-stream .topic-post, .topic-post'));
    const seen = new Set();
    const list = [];
    for (const el of nodes) {
      if (!isPostMounted(el)) continue;
      const num = extractPostNumber(el);
      if (seen.has(num)) continue;
      const snap = extractPost(el, { expandDetails: true }, doc, loc);
      if (!snap) continue;
      seen.add(num);
      list.push(snap);
    }
    return list.sort((a, b) => a.postNumber - b.postNumber);
  }

  root.LShotExtractor = {
    isTopicPage,
    parseTopicId,
    isPostMounted,
    extractTopicMeta,
    extractPost,
    extractPostDate,
    extractReactions,
    extractBoosts,
    extractPostLinks,
    extractTopicMap,
    extractPostNumber,
    sanitizeCooked,
    stripInvisibleChars,
    listLoadedPosts,
    resolveUrl,
    escapeHtml,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
