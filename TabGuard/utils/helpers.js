/**
 * Extracts lowercase hostname from a URL string safely.
 */
export function extractDomain(url) {
  if (!url || typeof url !== 'string') {
    return '';
  }
  try {
    const parsed = new URL(url);
    return parsed.hostname.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Checks if a URL belongs to YouTube.
 */
export function isYouTubeUrl(url) {
  const domain = extractDomain(url);
  return (
    domain === 'youtube.com' ||
    domain.endsWith('.youtube.com') ||
    domain === 'youtu.be'
  );
}

/**
 * Serializes asynchronous operations in FIFO order to prevent race conditions
 * during rapid user clicks or tab/window events.
 */
export class AsyncQueue {
  constructor() {
    this._tail = Promise.resolve();
  }

  enqueue(taskFn) {
    const run = this._tail.then(() => taskFn());
    // Keep the chain alive even if an individual task rejects
    this._tail = run.catch(() => {});
    return run;
  }
}

/**
 * Generates a compact, collision-resistant ID for groups and exclusions.
 */
export function generateId(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

/**
 * Creates a debounced version of a function.
 */
export function debounce(fn, delayMs = 150) {
  let timer = null;
  return (...args) => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, delayMs);
  };
}

/**
 * Safely sends a message to a tab's content script without throwing if no receiver exists.
 */
export async function safeSendTabMessage(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch {
    return null;
  }
}
