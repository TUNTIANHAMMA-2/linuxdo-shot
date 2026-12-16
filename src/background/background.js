/**
 * Background worker / script for LINUX DO Shot (Chrome MV3 & Firefox MV3).
 * Fetches post images, avatars, emojis, and onebox thumbnails without page CORS limits
 * and converts them into base64 data URLs for crisp, untainted canvas export.
 */
const api = typeof globalThis.browser !== 'undefined'
  ? globalThis.browser
  : globalThis.chrome;

const FETCH_TIMEOUT_MS = 10000;
const MAX_CONCURRENCY = 6;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB safety guard

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

function guessMimeType(url, contentType) {
  const cleanHeader = (contentType || '').split(';')[0].trim().toLowerCase();
  if (cleanHeader.startsWith('image/')) {
    return cleanHeader;
  }
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.avif')) return 'image/avif';
  if (lower.endsWith('.ico')) return 'image/x-icon';
  return 'image/jpeg';
}

function isLinuxDoOrigin(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'linux.do' || parsed.hostname.endsWith('.linux.do');
  } catch {
    return false;
  }
}

async function fetchOneAsDataUrl(url) {
  if (!url || typeof url !== 'string') return null;
  if (url.startsWith('data:')) return url;
  if (!/^https?:\/\//i.test(url)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const resp = await fetch(url, {
      method: 'GET',
      credentials: isLinuxDoOrigin(url) ? 'include' : 'omit',
      cache: 'force-cache',
      signal: controller.signal,
    });
    if (!resp.ok) return null;

    const buffer = await resp.arrayBuffer();
    if (!buffer || buffer.byteLength === 0 || buffer.byteLength > MAX_IMAGE_BYTES) {
      return null;
    }

    const mime = guessMimeType(url, resp.headers.get('content-type'));
    const base64 = arrayBufferToBase64(buffer);
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBatch(urls) {
  const queue = [...new Set((urls || []).filter(Boolean))];
  const map = {};
  let cursor = 0;

  async function worker() {
    while (cursor < queue.length) {
      const idx = cursor++;
      const url = queue[idx];
      const dataUrl = await fetchOneAsDataUrl(url);
      if (dataUrl) {
        map[url] = dataUrl;
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(MAX_CONCURRENCY, queue.length) },
    () => worker()
  );
  await Promise.all(workers);
  return map;
}

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return undefined;

  if (message.type === 'FETCH_IMAGES_AS_DATA_URL') {
    fetchBatch(message.urls)
      .then((map) => sendResponse({ ok: true, map }))
      .catch((err) => sendResponse({ ok: false, error: String(err), map: {} }));
    return true; // keep message channel open for async response
  }

  if (message.type === 'PING') {
    sendResponse({ ok: true, version: api.runtime.getManifest().version });
    return false;
  }

  return undefined;
});
