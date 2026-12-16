/**
 * Builds the minimal white-background screenshot DOM using authentic post content
 * and the exact vector LINUX DO circular tri-band logo.
 */
(function initLShotCardBuilder(root) {
  // Exact pure-path vector LINUX DO circular tri-band emblem (no clipPath IDs):
  // Top cap #1c1c1e (27%), middle band #f0f0f0 (46%), bottom cap #ffb003 (27%),
  // white inner rim + subtle #e5e5e5 hairline ring.
  const LINUXDO_LOGO_SVG = [
    '<svg xmlns="http://www.w3.org/2000/svg" class="lshot-brand-svg" viewBox="0 0 100 100" width="28" height="28" aria-hidden="true">',
    '<circle cx="50" cy="50" r="49" fill="#ffffff" stroke="#efefef" stroke-width="1"/>',
    '<circle cx="50" cy="50" r="44.5" fill="#f0f0f0"/>',
    '<path d="M10.48 29.53 A44.5 44.5 0 0 1 89.52 29.53 Z" fill="#1c1c1e"/>',
    '<path d="M89.52 70.47 A44.5 44.5 0 0 1 10.48 70.47 Z" fill="#ffb003"/>',
    '</svg>',
  ].join('');

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderAuthorBlock(post, settings) {
    const blurred = Boolean(settings.privacyBlur);
    const displayName = blurred
      ? (post.isOp ? '楼主' : `用户 #${post.postNumber}`)
      : post.displayName;
    const handleHtml = (!blurred && post.username && post.username !== post.displayName)
      ? `<span class="lshot-author-handle">@${escapeHtml(post.username)}</span>`
      : '';
    const titleHtml = (!blurred && post.userTitle)
      ? `<span class="lshot-author-title">${escapeHtml(post.userTitle)}</span>`
      : '';

    const initials = (displayName || 'U').slice(0, 1).toUpperCase();
    const avatarHtml = post.avatarUrl
      ? `<img class="lshot-avatar${blurred ? ' lshot-blurred' : ''}" src="${escapeHtml(post.avatarUrl)}" alt="" />`
      : `<span class="lshot-avatar-fallback">${escapeHtml(initials)}</span>`;

    return `
      <div class="lshot-author">
        <div class="lshot-author-left">
          <div class="lshot-avatar-wrap">${avatarHtml}</div>
          <div class="lshot-author-info">
            <div class="lshot-author-name-row">
              <span class="lshot-author-name">${escapeHtml(displayName)}</span>
              ${handleHtml}
              ${titleHtml}
            </div>
          </div>
        </div>
        <div class="lshot-post-meta-right">
          ${post.dateText ? `<span>${escapeHtml(post.dateText)}</span>` : ''}
          <span>#${post.postNumber}</span>
        </div>
      </div>
    `;
  }

  function renderSolvedBlock(post) {
    if (!post.solvedHtml) return '';
    return `<div class="lshot-solved">${post.solvedHtml}</div>`;
  }

  function renderReactionsBlock(post, settings) {
    if (settings.showReactions === false || !post.reactionsHtml) return '';
    return `<div class="lshot-reactions">${post.reactionsHtml}</div>`;
  }

  function renderBoostsBlock(post, settings) {
    if (settings.showBoosts === false) return '';
    const boosts = Array.isArray(post.boosts) ? post.boosts : [];
    if (boosts.length === 0) return '';

    const blurred = Boolean(settings.privacyBlur);
    const pills = boosts.map((b) => {
      const hasAvatar = Boolean(b.avatarUrl);
      const avatarHtml = hasAvatar
        ? `<span class="lshot-boost-avatar-wrap"><img class="lshot-boost-avatar${blurred ? ' lshot-blurred' : ''}" src="${escapeHtml(b.avatarUrl)}" alt="" /></span>`
        : '';
      return `
        <span class="lshot-boost-pill${hasAvatar ? '' : ' no-avatar'}">
          ${avatarHtml}
          <span class="lshot-boost-text">${b.contentHtml}</span>
        </span>
      `;
    }).join('');

    return `<div class="lshot-boosts">${pills}</div>`;
  }

  function renderPostLinksBlock(post, settings) {
    if (settings.showTopicMap === false) return '';
    const links = Array.isArray(post.postLinks) ? post.postLinks : [];
    if (links.length === 0) return '';

    const linkIcon = '<svg class="lshot-link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>';
    const rows = links.map((l) => `
      <div class="lshot-post-link-item">
        ${linkIcon}
        <span class="lshot-post-link-title">${escapeHtml(l.title)}</span>
        ${l.clicks ? `<span class="lshot-post-link-clicks">${escapeHtml(l.clicks)}</span>` : ''}
      </div>
    `).join('');

    return `<div class="lshot-post-links">${rows}</div>`;
  }

  function renderTopicMapBlock(post, settings) {
    if (settings.showTopicMap === false || !post.topicMap) return '';
    const { stats = [], avatars = [] } = post.topicMap;
    if (stats.length === 0 && avatars.length === 0) return '';

    const blurred = Boolean(settings.privacyBlur);
    const statsHtml = stats.map((s) => `
      <div class="lshot-tm-stat">
        <span class="lshot-tm-num">${escapeHtml(s.value)}</span>
        <span class="lshot-tm-label">${escapeHtml(s.label)}</span>
      </div>
    `).join('');

    const avatarsHtml = avatars.length > 0
      ? `<div class="lshot-tm-avatars">${avatars.map((src) =>
          `<span class="lshot-tm-avatar-wrap"><img class="lshot-tm-avatar${blurred ? ' lshot-blurred' : ''}" src="${escapeHtml(src)}" alt="" /></span>`
        ).join('')}</div>`
      : '';

    return `
      <div class="lshot-topic-map">
        <div class="lshot-tm-stats">${statsHtml}</div>
        ${avatarsHtml}
      </div>
    `;
  }

  function buildCardElement(topicMeta, posts, settings, doc = document) {
    const stage = doc.createElement('div');
    stage.className = 'lshot-stage';

    const shareUrl = (posts.length === 1 && posts[0]?.postUrl)
      ? posts[0].postUrl
      : (topicMeta.canonicalUrl || 'https://linux.do/');
    const cleanUrl = shareUrl.replace(/^https?:\/\//i, '');

    let brandBarHtml = '';
    if (settings.showLogo !== false) {
      brandBarHtml = `
        <div class="lshot-brand-bar">
          <div class="lshot-brand-left">
            ${LINUXDO_LOGO_SVG}
            <span class="lshot-brand-wordmark">LINUX DO</span>
          </div>
          <span class="lshot-brand-url">${escapeHtml(cleanUrl)}</span>
        </div>
      `;
    }

    let headerHtml = '';
    if (settings.showHeader && (topicMeta.titleHtml || topicMeta.titleText)) {
      const metaParts = [];
      if (topicMeta.categoryHtml) {
        metaParts.push(`<span class="lshot-category">${topicMeta.categoryHtml}</span>`);
      } else if (topicMeta.category) {
        const dotStyle = topicMeta.categoryColor
          ? `style="background:${escapeHtml(topicMeta.categoryColor)}"`
          : 'style="background:var(--primary-low-mid)"';
        metaParts.push(
          `<span class="lshot-category">` +
          `<span class="lshot-category-dot" ${dotStyle}></span>` +
          `${escapeHtml(topicMeta.category)}</span>`
        );
      }

      if (Array.isArray(topicMeta.tagItems) && topicMeta.tagItems.length > 0) {
        for (const item of topicMeta.tagItems) {
          metaParts.push(`<span class="lshot-tag">${item.html || escapeHtml(item.text)}</span>`);
        }
      } else if (topicMeta.tags && topicMeta.tags.length > 0) {
        for (const tag of topicMeta.tags) {
          metaParts.push(`<span class="lshot-tag">${escapeHtml(tag)}</span>`);
        }
      }

      headerHtml = `
        <header class="lshot-header">
          <h1 class="lshot-title">${topicMeta.titleHtml || escapeHtml(topicMeta.titleText)}</h1>
          ${metaParts.length > 0 ? `<div class="lshot-meta-row">${metaParts.join('')}</div>` : ''}
        </header>
      `;
    }

    const postsHtml = posts.map((post) => `
      <article class="lshot-post" data-post-number="${post.postNumber}">
        ${renderAuthorBlock(post, settings)}
        <div class="lshot-cooked">${post.cookedHtml}</div>
        ${renderSolvedBlock(post)}
        ${renderReactionsBlock(post, settings)}
        ${renderBoostsBlock(post, settings)}
        ${renderPostLinksBlock(post, settings)}
        ${renderTopicMapBlock(post, settings)}
      </article>
    `).join('');

    stage.innerHTML = `${brandBarHtml}${headerHtml}<div class="lshot-posts">${postsHtml}</div>`;
    return stage;
  }

  root.LShotCardBuilder = {
    buildCardElement,
    LINUXDO_LOGO_SVG,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
