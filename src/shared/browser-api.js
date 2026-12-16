/**
 * Cross-browser MV3 WebExtension API wrapper (Chrome / Edge / Firefox).
 * Safely degrades in standalone test pages when no extension runtime exists.
 */
(function initLShotApi(root) {
  const raw = typeof globalThis.browser !== 'undefined'
    ? globalThis.browser
    : (typeof globalThis.chrome !== 'undefined' ? globalThis.chrome : null);

  const isFirefox = typeof globalThis.browser !== 'undefined'
    && typeof globalThis.browser.runtime !== 'undefined';

  function callApi(target, method, ...args) {
    if (!target || typeof target[method] !== 'function') {
      return Promise.resolve(undefined);
    }
    if (isFirefox) {
      return target[method](...args);
    }
    try {
      const maybePromise = target[method](...args);
      if (maybePromise && typeof maybePromise.then === 'function') {
        return maybePromise;
      }
      return Promise.resolve(maybePromise);
    } catch {
      return new Promise((resolve, reject) => {
        target[method](...args, (res) => {
          const err = raw?.runtime?.lastError;
          if (err) reject(new Error(err.message));
          else resolve(res);
        });
      });
    }
  }

  const STORAGE_KEY = 'lshot_settings_v2';

  const DEFAULT_SETTINGS = {
    width: 680,          // 560 | 680 | 800
    scale: 2,            // 1 | 2 | 3
    showLogo: true,
    showHeader: true,
    showReactions: true,
    showBoosts: true,
    showTopicMap: true,
    privacyBlur: false,
    expandDetails: true,
    sliceMode: false,
    sliceHeight: 1800,
  };

  async function getSettings() {
    try {
      if (raw?.storage?.local) {
        const res = await callApi(raw.storage.local, 'get', STORAGE_KEY);
        return { ...DEFAULT_SETTINGS, ...(res?.[STORAGE_KEY] || {}) };
      }
      const saved = localStorage.getItem(STORAGE_KEY);
      return { ...DEFAULT_SETTINGS, ...(saved ? JSON.parse(saved) : {}) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  async function saveSettings(partial) {
    const current = await getSettings();
    const merged = { ...current, ...partial };
    try {
      if (raw?.storage?.local) {
        await callApi(raw.storage.local, 'set', { [STORAGE_KEY]: merged });
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      }
    } catch {
      // Ignore storage errors
    }
    return merged;
  }

  async function sendMessage(message) {
    if (!raw?.runtime?.sendMessage) {
      return null;
    }
    return callApi(raw.runtime, 'sendMessage', message);
  }

  async function fetchImagesAsDataUrls(urls) {
    const unique = [...new Set((urls || []).filter(Boolean))];
    if (unique.length === 0) return {};

    if (raw?.runtime?.sendMessage) {
      try {
        const res = await sendMessage({
          type: 'FETCH_IMAGES_AS_DATA_URL',
          urls: unique,
        });
        if (res && res.ok && res.map) {
          return res.map;
        }
      } catch {
        // Fall through
      }
    }

    const map = {};
    await Promise.all(unique.map(async (url) => {
      if (url.startsWith('data:')) {
        map[url] = url;
        return;
      }
      try {
        const resp = await fetch(url, { mode: 'cors', credentials: 'same-origin' });
        if (!resp.ok) return;
        const blob = await resp.blob();
        map[url] = await blobToDataUrl(blob);
      } catch {
        // Ignore
      }
    }));
    return map;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  root.LShotAPI = {
    raw,
    isFirefox,
    DEFAULT_SETTINGS,
    getSettings,
    saveSettings,
    sendMessage,
    fetchImagesAsDataUrls,
    callApi,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
