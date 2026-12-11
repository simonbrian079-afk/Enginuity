// src/lib/answerCache.ts
//
// Remembers AI answers in the browser, so asking the same question again is instant and free.
// Bump CACHE_VERSION whenever the tutor prompts change, so old answers are not served.

const CACHE_VERSION = 'v1';
const PREFIX = `enginuity-answer-${CACHE_VERSION}:`;
const MAX_ENTRIES = 150;
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000; // two weeks

interface Entry {
  t: number; // when it was saved
  a: string; // the AI's reply
}

// Small, stable key: same question (ignoring spacing and case) in the same mode gives the same key
export function cacheKey(query: string, mode: string, hard: boolean): string {
  const text = query.toLowerCase().replace(/\s+/g, ' ').trim();
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return `${PREFIX}${mode}:${hard ? 'h' : 'n'}:${(h >>> 0).toString(36)}:${text.length}`;
}

export function getCached(key: string): string | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const entry: Entry = JSON.parse(raw);
    if (!entry?.a || Date.now() - entry.t > MAX_AGE_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return entry.a;
  } catch {
    return null;
  }
}

export function setCached(key: string, answer: string): void {
  try {
    localStorage.setItem(key, JSON.stringify({ t: Date.now(), a: answer } satisfies Entry));
    prune();
  } catch {
    /* storage full or blocked: caching is optional, so carry on */
  }
}

// Keeps the cache from growing forever: drops the oldest entries past the limit
function prune(): void {
  const entries: { key: string; t: number }[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(PREFIX)) continue;
    try {
      entries.push({ key, t: (JSON.parse(localStorage.getItem(key) ?? '{}') as Entry).t ?? 0 });
    } catch {
      localStorage.removeItem(key);
    }
  }
  if (entries.length <= MAX_ENTRIES) return;
  entries.sort((a, b) => a.t - b.t);
  for (const e of entries.slice(0, entries.length - MAX_ENTRIES)) localStorage.removeItem(e.key);
}