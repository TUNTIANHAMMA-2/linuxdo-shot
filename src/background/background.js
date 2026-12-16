/**
 * Background worker / script for LINUX DO Shot (Chrome MV3 & Firefox MV3).
 * Fetches post images, avatars, emojis, and onebox thumbnails without page CORS limits
 * and converts them into base64 data URLs with bounded LRU caching & in-flight deduplication.
 */
const api = typeof globalThis.browser !== 'undefined'
  ? globalThis.browser
  : globalThis.chrome;

const FETCH_TIMEOUT_MS = 10000;
const MAX_CONCURRENCY = 6;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB safety guard
const CACHE_MAX_ENTRIES = 160;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// Bounded LRU cache: Map<url, { dataUrl: string, ts: number }>
const imageCache = new Map();
// In-flight deduplication: Map<url, Promise<string|null>>
const inflightRequests = new Map();

function getCachedDataUrl(url) {
  const entry = imageCache.get(url);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL_MS) {
    imageCache.delete(url);
    return null;
  }
  // Refresh LRU order
  imageCache.delete(url);
  imageCache.set(url, entry);
  return entry.dataUrl;
}

function setCachedDataUrl(url, dataUrl) {
  if (!url || !dataUrl || dataUrl.length > 2 * 1024 * 1024) return;
  if (imageCache.has(url)) imageCache.delete(url);
  imageCache.set(url, { dataUrl, ts: Date.now() });
  while (imageCache.size > CACHE_MAX_ENTRIES) {
    const oldestKey = imageCache.keys().next().value;
    imageCache.delete(oldestKey);
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode.apply(null, slice));
  }
  return btoa(parts.join(''));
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

function fetchOneAsDataUrl(url) {
  if (!url || typeof url !== 'string') return Promise.resolve(null);
  if (url.startsWith('data:')) return Promise.resolve(url);
  if (!/^https?:\/\//i.test(url)) return Promise.resolve(null);

  const cached = getCachedDataUrl(url);
  if (cached) return Promise.resolve(cached);

  const pending = inflightRequests.get(url);
  if (pending) return pending;

  const task = (async () => {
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
      const dataUrl = `data:${mime};base64,${arrayBufferToBase64(buffer)}`;
      setCachedDataUrl(url, dataUrl);
      return dataUrl;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      inflightRequests.delete(url);
    }
  })();

  inflightRequests.set(url, task);
  return task;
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
    return true;
  }

  if (message.type === 'PING') {
    sendResponse({ ok: true, version: api.runtime.getManifest().version });
    return false;
  }

  return undefined;
});
