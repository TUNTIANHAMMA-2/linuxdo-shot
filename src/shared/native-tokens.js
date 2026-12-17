/**
 * Native LINUX DO (Discourse) CSS Token extractor & white-background stylesheet builder.
 * Reads live :root CSS custom properties directly from linux.do so typography,
 * spacing, borders, and accents match the community's native design system,
 * while guaranteeing a clean pure-white (#ffffff) export canvas even if the user
 * is currently browsing in dark mode.
 */
(function initLShotNativeTokens(root) {
  const DISCOURSE_LIGHT_DEFAULTS = {
    '--secondary': '#ffffff',
    '--primary': '#222222',
    '--primary-very-high': '#434343',
    '--primary-high': '#4d4d4d',
    '--primary-medium': '#646464',
    '--primary-low-mid': '#919191',
    '--primary-low': '#e9e9e9',
    '--primary-very-low': '#f8f8f8',
    '--tertiary': '#0088cc',
    '--tertiary-high': '#006699',
    '--tertiary-low': '#e1f2fa',
    '--tertiary-very-low': '#f0f8fc',
    '--highlight-low': '#ffffc8',
    '--danger': '#e45735',
    '--success': '#009900',
    '--font-family': '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Roboto, Helvetica, Arial, sans-serif',
    '--heading-font-family': '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Roboto, Helvetica, Arial, sans-serif',
    '--base-font-size': '15px',
    '--line-height-medium': '1.4',
    '--line-height-large': '1.7',
    '--d-border-radius': '4px',
  };

  const ALWAYS_INHERIT_TOKENS = [
    '--font-family',
    '--heading-font-family',
    '--base-font-size',
    '--line-height-medium',
    '--line-height-large',
    '--d-border-radius',
    '--d-button-border-radius',
    '--danger',
    '--success',
  ];

  const LIGHT_COLOR_TOKENS = [
    '--primary',
    '--primary-very-high',
    '--primary-high',
    '--primary-medium',
    '--primary-low-mid',
    '--primary-low',
    '--primary-very-low',
    '--tertiary',
    '--tertiary-high',
    '--tertiary-low',
    '--tertiary-very-low',
    '--highlight-low',
  ];

  function parseColorRgb(colorStr) {
    if (!colorStr || typeof colorStr !== 'string') return null;
    const s = colorStr.trim().toLowerCase();

    const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (hex) {
      const h = hex[1];
      if (h.length === 3) {
        return [
          parseInt(h[0] + h[0], 16),
          parseInt(h[1] + h[1], 16),
          parseInt(h[2] + h[2], 16),
        ];
      }
      return [
        parseInt(h.slice(0, 2), 16),
        parseInt(h.slice(2, 4), 16),
        parseInt(h.slice(4, 6), 16),
      ];
    }

    const rgb = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/);
    if (rgb) {
      return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
    }
    return null;
  }

  function relativeLuminance(rgb) {
    if (!rgb) return 1;
    const [r, g, b] = rgb.map((c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function isDarkColor(colorStr) {
    const rgb = parseColorRgb(colorStr);
    if (!rgb) return false;
    return relativeLuminance(rgb) < 0.45;
  }

  function readNativeTokens(doc = typeof document !== 'undefined' ? document : null) {
    const tokens = { ...DISCOURSE_LIGHT_DEFAULTS };

    if (!doc || typeof window === 'undefined' || !window.getComputedStyle) {
      return tokens;
    }

    const rootStyle = window.getComputedStyle(doc.documentElement);
    const getVar = (name) => (rootStyle.getPropertyValue(name) || '').trim();

    for (const name of ALWAYS_INHERIT_TOKENS) {
      const val = getVar(name);
      if (val) tokens[name] = val;
    }

    const liveSecondary = getVar('--secondary');
    const pageIsDark = liveSecondary ? isDarkColor(liveSecondary) : false;

    if (!pageIsDark) {
      for (const name of LIGHT_COLOR_TOKENS) {
        const val = getVar(name);
        if (val) tokens[name] = val;
      }
    } else {
      const liveTertiary = getVar('--tertiary');
      if (liveTertiary && relativeLuminance(parseColorRgb(liveTertiary)) < 0.55) {
        tokens['--tertiary'] = liveTertiary;
      }
    }

    tokens['--secondary'] = '#ffffff';
    return tokens;
  }

  function buildCardCss(settings, tokensOverride) {
    const tokens = tokensOverride || readNativeTokens();
    const width = Number(settings?.width) || 680;
    const tokenDecls = Object.entries(tokens)
      .map(([k, v]) => `${k}: ${v};`)
      .join('\n        ');

    return `
      .lshot-stage {
        ${tokenDecls}
        width: ${width}px;
        padding: 28px 36px 34px;
        background: var(--secondary);
        color: var(--primary);
        font-family: var(--font-family);
        font-size: var(--base-font-size);
        line-height: var(--line-height-large);
        overflow: hidden;
        -webkit-font-smoothing: antialiased;
        -moz-osx-font-smoothing: grayscale;
      }
      .lshot-stage, .lshot-stage * {
        box-sizing: border-box;
      }

      /* Clean native LINUX DO brand header bar */
      .lshot-brand-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 14px;
      }
      .lshot-brand-left {
        display: inline-flex;
        align-items: center;
        gap: 9px;
      }
      .lshot-brand-svg {
        width: 28px;
        height: 28px;
        flex-shrink: 0;
        display: block;
      }
      .lshot-brand-wordmark {
        font-family: var(--heading-font-family);
        font-size: 15.5px;
        font-weight: 600;
        letter-spacing: 0.01em;
        color: #2b2b2d;
        line-height: 1;
      }
      .lshot-brand-url {
        font-size: 12px;
        color: var(--primary-low-mid);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        max-width: ${Math.max(160, width - 220)}px;
      }

      /* Topic Header */
      .lshot-header {
        padding-bottom: 16px;
        margin-bottom: 18px;
        border-bottom: 1px solid var(--primary-low);
      }
      .lshot-title {
        margin: 0;
        font-family: var(--heading-font-family);
        font-size: 21px;
        font-weight: 700;
        line-height: 1.38;
        letter-spacing: -0.01em;
        color: var(--primary);
        word-break: break-word;
      }
      .lshot-title img.emoji {
        width: 1.05em;
        height: 1.05em;
        vertical-align: -0.14em;
        margin: 0 2px;
      }
      .lshot-meta-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
        margin-top: 9px;
        font-size: 12.5px;
        color: var(--primary-medium);
      }
      .lshot-category,
      .lshot-category .badge-category {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        color: var(--primary-high);
        font-weight: 600;
      }
      .lshot-category svg, .lshot-category .d-icon {
        width: 13px;
        height: 13px;
        fill: currentColor;
        flex-shrink: 0;
        vertical-align: middle;
      }
      .lshot-category-dot, .lshot-category .badge-category-bg {
        width: 8px;
        height: 8px;
        border-radius: 2px;
        flex-shrink: 0;
        display: inline-block;
      }
      .lshot-tag {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 1px 7px;
        border-radius: var(--d-border-radius);
        background: var(--primary-very-low);
        color: var(--primary-medium);
        font-size: 12px;
      }
      .lshot-tag svg, .lshot-tag .d-icon {
        width: 12px;
        height: 12px;
        fill: currentColor;
        flex-shrink: 0;
      }

      /* Posts */
      .lshot-post + .lshot-post {
        margin-top: 22px;
        padding-top: 20px;
        border-top: 1px solid var(--primary-low);
      }
      .lshot-author {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 14px;
      }
      .lshot-author-left {
        display: flex;
        align-items: center;
        gap: 10px;
        min-width: 0;
      }
      .lshot-avatar-wrap {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        overflow: hidden;
        flex-shrink: 0;
        background: var(--primary-very-low);
        border: 1px solid var(--primary-low);
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .lshot-avatar {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .lshot-avatar.lshot-blurred {
        filter: blur(5px);
        transform: scale(1.15);
      }
      .lshot-avatar-fallback {
        font-weight: 600;
        font-size: 14px;
        color: var(--primary-medium);
      }
      .lshot-author-info {
        min-width: 0;
      }
      .lshot-author-name-row {
        display: flex;
        align-items: baseline;
        flex-wrap: wrap;
        gap: 6px;
      }
      .lshot-author-name {
        font-size: 14.5px;
        font-weight: 700;
        color: var(--primary);
        line-height: 1.3;
      }
      .lshot-author-handle {
        font-size: 13px;
        color: var(--primary-medium);
      }
      .lshot-author-title {
        font-size: 12px;
        color: var(--primary-low-mid);
      }
      .lshot-post-meta-right {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
        font-size: 12.5px;
        color: var(--primary-low-mid);
      }

      /* Native Discourse .cooked typography */
      .lshot-cooked {
        color: var(--primary);
        font-size: var(--base-font-size);
        line-height: var(--line-height-large);
        word-wrap: break-word;
        overflow-wrap: anywhere;
      }
      .lshot-cooked > *:first-child { margin-top: 0; }
      .lshot-cooked > *:last-child { margin-bottom: 0; }
      .lshot-cooked p {
        margin: 0 0 12px;
      }
      .lshot-cooked h1, .lshot-cooked h2, .lshot-cooked h3, .lshot-cooked h4 {
        font-family: var(--heading-font-family);
        margin: 18px 0 8px;
        font-weight: 700;
        line-height: var(--line-height-medium);
        color: var(--primary);
      }
      .lshot-cooked h1 { font-size: 1.32em; }
      .lshot-cooked h2 { font-size: 1.2em; }
      .lshot-cooked h3 { font-size: 1.08em; }
      .lshot-cooked a {
        color: var(--tertiary);
        text-decoration: none;
      }
      .lshot-cooked strong, .lshot-cooked b {
        font-weight: 700;
      }
      .lshot-cooked del, .lshot-cooked s {
        color: var(--primary-medium);
      }
      .lshot-cooked mark {
        background: var(--highlight-low);
        color: var(--primary);
        padding: 0 3px;
        border-radius: 2px;
      }
      .lshot-cooked ul, .lshot-cooked ol {
        margin: 8px 0 14px;
        padding-left: 22px;
      }
      .lshot-cooked li {
        margin: 4px 0;
      }
      .lshot-cooked ul.contains-task-list {
        list-style: none;
        padding-left: 4px;
      }
      .lshot-cooked input[type="checkbox"] {
        margin-right: 6px;
        accent-color: var(--tertiary);
      }
      .lshot-cooked hr {
        border: none;
        border-top: 1px solid var(--primary-low);
        margin: 16px 0;
      }
      .lshot-cooked img {
        max-width: 100%;
        width: auto;
        height: auto;
        display: block;
        margin: 10px 0;
        border-radius: var(--d-border-radius);
        border: 1px solid var(--primary-low);
      }
      .lshot-cooked img.emoji {
        display: inline-block;
        width: 1.25em;
        height: 1.25em;
        margin: 0 1px;
        vertical-align: -0.22em;
        border: none;
        border-radius: 0;
      }
      .lshot-cooked .lightbox-wrapper {
        margin: 10px 0;
        display: block;
      }
      .lshot-cooked .lightbox-wrapper a.lightbox {
        display: block;
      }
      .lshot-cooked blockquote {
        margin: 12px 0;
        padding: 10px 14px;
        background: var(--primary-very-low);
        border-left: 4px solid var(--primary-low);
        color: var(--primary-high);
      }
      .lshot-cooked blockquote p:last-child {
        margin-bottom: 0;
      }
      .lshot-cooked aside.quote {
        margin: 12px 0;
        background: var(--primary-very-low);
        border-left: 4px solid var(--primary-low);
      }
      .lshot-cooked aside.quote .title {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 7px;
        padding: 8px 12px 4px;
        font-size: 13px;
        color: var(--primary-medium);
      }
      .lshot-cooked aside.quote .title img.avatar {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        margin: 0;
        border: none;
        display: inline-block;
        flex-shrink: 0;
      }
      .lshot-cooked aside.quote .title .badge-category__wrapper,
      .lshot-cooked aside.quote .title .badge-category {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        margin-left: auto;
        font-size: 12px;
        color: var(--primary-medium);
      }
      .lshot-cooked svg.d-icon,
      .lshot-cooked aside.quote svg,
      .lshot-cooked aside.onebox svg {
        width: 14px;
        height: 14px;
        max-width: 16px;
        max-height: 16px;
        fill: currentColor;
        flex-shrink: 0;
        display: inline-block;
        vertical-align: -0.15em;
      }
      .lshot-cooked aside.quote blockquote {
        margin: 0;
        border: none;
        background: transparent;
        padding: 6px 12px 10px;
      }
      .lshot-cooked .callout {
        margin: 12px 0;
        padding: 10px 14px;
        border-left: 4px solid var(--tertiary);
        background: var(--tertiary-very-low);
        border-radius: var(--d-border-radius);
      }
      .lshot-cooked aside.onebox {
        margin: 12px 0;
        padding: 12px 14px;
        border: 1px solid var(--primary-low);
        border-radius: var(--d-border-radius);
        background: var(--secondary);
      }
      .lshot-cooked aside.onebox header.source {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--primary-medium);
        margin-bottom: 4px;
      }
      .lshot-cooked aside.onebox header.source img {
        width: 14px;
        height: 14px;
        margin: 0;
        border: none;
        display: inline-block;
      }
      .lshot-cooked aside.onebox img.site-icon {
        width: 16px;
        height: 16px;
        margin: 0 4px 0 0;
        border: none;
        display: inline-block;
        vertical-align: -0.2em;
      }
      .lshot-cooked aside.onebox .aspect-image,
      .lshot-cooked aside.onebox .aspect-image-full-size {
        max-width: 100%;
        height: auto !important;
        padding-bottom: 0 !important;
        position: static !important;
      }
      .lshot-cooked aside.onebox h3, .lshot-cooked aside.onebox h4 {
        margin: 4px 0;
        font-size: 14.5px;
      }
      .lshot-cooked aside.onebox p {
        font-size: 13px;
        color: var(--primary-high);
        margin: 0;
      }
      .lshot-cooked aside.onebox .thumbnail {
        max-height: 140px;
        width: auto;
        margin: 8px 0 0;
      }
      .lshot-video-placeholder {
        margin: 10px 0;
        padding: 12px 14px;
        border: 1px dashed var(--primary-low);
        border-radius: var(--d-border-radius);
        background: var(--primary-very-low);
        color: var(--primary-medium);
        font-size: 13px;
        text-align: center;
      }
      .lshot-cooked code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
        font-size: 0.88em;
        padding: 2px 5px;
        border-radius: 3px;
        background: var(--primary-very-low);
        color: var(--primary);
      }
      .lshot-cooked .codeblock-button-wrapper {
        margin: 12px 0;
      }
      .lshot-cooked .codeblock-button-wrapper > pre {
        margin: 0;
      }
      .lshot-cooked pre {
        margin: 12px 0;
        padding: 12px 14px;
        border-radius: var(--d-border-radius);
        background: var(--primary-very-low);
        border: 1px solid var(--primary-low);
        color: var(--primary);
        overflow-x: auto;
        white-space: pre-wrap;
        word-break: break-word;
        line-height: 1.52;
        font-size: 13px;
      }
      .lshot-cooked pre code {
        background: transparent;
        padding: 0;
        border-radius: 0;
        font-size: 13px;
      }
      .lshot-cooked pre .hljs-keyword, .lshot-cooked pre .hljs-selector-tag { color: #d73a49; }
      .lshot-cooked pre .hljs-string, .lshot-cooked pre .hljs-attr { color: #032f62; }
      .lshot-cooked pre .hljs-number, .lshot-cooked pre .hljs-literal { color: #005cc5; }
      .lshot-cooked pre .hljs-comment { color: #6a737d; font-style: italic; }
      .lshot-cooked pre .hljs-title, .lshot-cooked pre .hljs-function { color: #6f42c1; }
      .lshot-cooked pre .hljs-built_in, .lshot-cooked pre .hljs-type { color: #e36209; }

      .lshot-cooked table {
        width: 100%;
        border-collapse: collapse;
        margin: 12px 0;
        font-size: 13.5px;
      }
      .lshot-cooked th, .lshot-cooked td {
        padding: 7px 10px;
        border: 1px solid var(--primary-low);
        text-align: left;
        overflow-wrap: break-word;
        word-break: normal;
        vertical-align: top;
      }
      .lshot-cooked td a, .lshot-cooked td code {
        overflow-wrap: anywhere;
        word-break: break-all;
      }
      .lshot-cooked th {
        background: var(--primary-very-low);
        font-weight: 600;
      }
      .lshot-cooked details {
        margin: 10px 0;
        padding: 8px 12px;
        border: 1px solid var(--primary-low);
        border-radius: var(--d-border-radius);
      }
      .lshot-cooked details summary {
        font-weight: 600;
        color: var(--primary);
      }
      .lshot-cooked .mention, .lshot-cooked a.mention {
        display: inline-block;
        padding: 0 5px;
        border-radius: 3px;
        background: var(--primary-very-low);
        color: var(--primary-high);
        font-weight: 500;
        font-size: 0.94em;
      }
      .lshot-cooked .footnotes-sep {
        margin: 14px 0 8px;
      }
      .lshot-cooked .footnotes-list {
        font-size: 12.5px;
        color: var(--primary-medium);
      }

      /* Native Discourse Solved / Accepted Answer block */
      .lshot-solved {
        margin-top: 14px;
        border: 1px solid var(--success, #009900);
        border-radius: var(--d-border-radius);
        overflow: hidden;
        background: var(--secondary);
        color: var(--primary);
        font-size: 13.5px;
      }
      .lshot-solved a {
        color: var(--primary-high);
        text-decoration: none;
        font-weight: 600;
      }
      .lshot-solved-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 7px 14px;
        background: var(--success, #009900);
        color: #ffffff;
        font-weight: 600;
        font-size: 13px;
      }
      .lshot-solved-count {
        font-size: 12px;
        font-weight: 500;
        opacity: 0.92;
      }
      .lshot-solved-list {
        background: var(--secondary);
        color: var(--primary);
      }
      .lshot-solved-item {
        padding: 10px 14px;
      }
      .lshot-solved-item + .lshot-solved-item {
        border-top: 1px solid var(--primary-low);
      }
      .lshot-solved-author {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-bottom: 6px;
        font-size: 13px;
        color: var(--primary-medium);
      }
      .lshot-solved-author img.avatar {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        margin: 0;
        border: none;
        display: inline-block;
        flex-shrink: 0;
      }
      .lshot-solved-body {
        color: var(--primary);
        line-height: 1.6;
        word-break: break-word;
      }
      .lshot-solved-body p {
        margin: 0 0 6px;
      }
      .lshot-solved-body p:last-child {
        margin-bottom: 0;
      }
      .lshot-solved-body img.emoji {
        width: 1.2em;
        height: 1.2em;
        vertical-align: -0.2em;
        margin: 0 1px;
        border: none;
        display: inline-block;
      }

      /* Native Discourse Reactions counter */
      .lshot-reactions {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-top: 14px;
      }
      .lshot-reactions .discourse-reactions-list {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }
      .lshot-reactions .discourse-reactions-list .reaction {
        display: inline-flex;
        align-items: center;
      }
      .lshot-reactions img, .lshot-reactions img.emoji {
        width: 18px;
        height: 18px;
        display: inline-block;
        vertical-align: middle;
        border: none;
        margin: 0;
      }
      .lshot-reactions svg, .lshot-reactions .d-icon {
        width: 16px;
        height: 16px;
        fill: currentColor;
        display: inline-block;
        vertical-align: middle;
      }
      .lshot-reactions .reactions-counter,
      .lshot-reactions .total-count {
        font-size: 13px;
        color: var(--primary-medium);
        font-weight: 500;
        margin-left: 2px;
      }

      /* Native LINUX DO Boost pills */
      .lshot-boosts {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 10px;
      }
      .lshot-reactions + .lshot-boosts {
        margin-top: 8px;
      }
      .lshot-boost-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 10px 3px 4px;
        border-radius: 999px;
        background: var(--primary-very-low);
        border: 1px solid var(--primary-low);
        color: var(--primary-high);
        font-size: 12.5px;
        line-height: 1.4;
        max-width: 100%;
      }
      .lshot-boost-pill.no-avatar {
        padding-left: 10px;
      }
      .lshot-boost-avatar-wrap {
        width: 20px;
        height: 20px;
        border-radius: 50%;
        overflow: hidden;
        flex-shrink: 0;
        background: var(--secondary);
      }
      .lshot-boost-avatar {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .lshot-boost-avatar.lshot-blurred {
        filter: blur(4px);
        transform: scale(1.18);
      }
      .lshot-boost-text {
        word-break: break-word;
      }
      .lshot-boost-text p {
        display: inline;
        margin: 0;
      }
      .lshot-boost-text img.emoji {
        display: inline-block;
        width: 1.15em;
        height: 1.15em;
        margin: 0 1px;
        vertical-align: -0.2em;
        border: none;
        border-radius: 0;
      }

      /* Native Discourse Post Links (backlinks) */
      .lshot-post-links {
        margin-top: 12px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .lshot-post-link-item {
        display: flex;
        align-items: center;
        gap: 7px;
        font-size: 13px;
        color: var(--primary-medium);
        line-height: 1.4;
      }
      .lshot-link-icon {
        width: 13px;
        height: 13px;
        color: var(--primary-low-mid);
        flex-shrink: 0;
      }
      .lshot-post-link-title {
        color: var(--primary-medium);
        word-break: break-word;
      }
      .lshot-post-link-clicks {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: 1px 6px;
        border-radius: 999px;
        background: var(--primary-low);
        color: var(--primary-medium);
        font-size: 11px;
        font-weight: 600;
        flex-shrink: 0;
      }

      /* Native Discourse Topic Map (views / likes / users) */
      .lshot-topic-map {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-top: 14px;
        padding: 10px 14px;
        border-radius: var(--d-border-radius);
        background: var(--primary-very-low);
      }
      .lshot-tm-stats {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 18px;
      }
      .lshot-tm-stat {
        display: flex;
        flex-direction: column;
        align-items: center;
        line-height: 1.25;
      }
      .lshot-tm-num {
        font-size: 15px;
        font-weight: 600;
        color: var(--tertiary);
      }
      .lshot-tm-label {
        font-size: 11.5px;
        color: var(--primary-medium);
        margin-top: 2px;
      }
      .lshot-tm-avatars {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-wrap: wrap;
      }
      .lshot-tm-avatar-wrap {
        width: 26px;
        height: 26px;
        border-radius: 50%;
        overflow: hidden;
        background: var(--primary-very-low);
        border: 1px solid var(--primary-low);
      }
      .lshot-tm-avatar {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .lshot-tm-avatar.lshot-blurred {
        filter: blur(4px);
        transform: scale(1.18);
      }
    `;
  }

  root.LShotTokens = {
    DISCOURSE_LIGHT_DEFAULTS,
    readNativeTokens,
    buildCardCss,
    isDarkColor,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
