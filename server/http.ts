/**
 * Server-side HTTP client with AbortController timeouts, polite User-Agent,
 * per-host spacing, bounded retries on 429/503, and TTL LRU caching.
 */

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  createdAt: number;
}

const MAX_CACHE_ENTRIES = 600;
const responseCache = new Map<string, CacheEntry<unknown>>();
const hostLastRequest = new Map<string, number>();

export function getContactEmail(): string {
  const configured = process.env.CONTACT_EMAIL?.trim();
  if (configured && configured.includes('@')) return configured;
  return 'meridian-scholar-app@users.noreply.github.com';
}

export function getCacheStats(): { entries: number; maxEntries: number } {
  const now = Date.now();
  for (const [key, entry] of responseCache) {
    if (entry.expiresAt <= now) {
      responseCache.delete(key);
    }
  }
  return { entries: responseCache.size, maxEntries: MAX_CACHE_ENTRIES };
}

export function clearHttpCache(): void {
  responseCache.clear();
}

function getCached<T>(key: string): T | undefined {
  const entry = responseCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return undefined;
  }
  // Refresh LRU position
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value as T;
}

function setCached<T>(key: string, value: T, ttlMs: number): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey !== undefined) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    value,
    createdAt: Date.now(),
    expiresAt: Date.now() + ttlMs,
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function applyHostSpacing(url: string, minIntervalMs: number): Promise<void> {
  if (minIntervalMs <= 0) return;
  try {
    const host = new URL(url).host;
    const now = Date.now();
    const last = hostLastRequest.get(host) ?? 0;
    const waitMs = Math.max(0, last + minIntervalMs - now);
    hostLastRequest.set(host, now + waitMs);
    if (waitMs > 0) {
      await sleep(Math.min(waitMs, 1500));
    }
  } catch {
    // Ignore malformed URL spacing
  }
}

export interface FetchOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  retries?: number;
  ttlMs?: number;
  cacheKey?: string;
  minIntervalMs?: number;
}

export async function fetchWithCache<T = unknown>(
  url: string,
  responseType: 'json' | 'text',
  options: FetchOptions = {}
): Promise<{ data: T; cached: boolean; status: number }> {
  const method = options.method ?? 'GET';
  const ttlMs = options.ttlMs ?? 5 * 60 * 1000;
  const cacheKey = options.cacheKey ?? `${method}:${responseType}:${url}:${options.body ?? ''}`;

  if (ttlMs > 0) {
    const hit = getCached<T>(cacheKey);
    if (hit !== undefined) {
      return { data: hit, cached: true, status: 200 };
    }
  }

  const timeoutMs = options.timeoutMs ?? 12000;
  const retries = options.retries ?? 1;
  const minIntervalMs = options.minIntervalMs ?? 0;

  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    await applyHostSpacing(url, minIntervalMs);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = {
        'User-Agent': `MeridianScholar/1.0 (mailto:${getContactEmail()})`,
        ...(responseType === 'json' ? { Accept: 'application/json' } : { Accept: 'application/xml,text/xml,*/*' }),
        ...(options.headers ?? {}),
      };
      const res = await fetch(url, {
        method,
        headers,
        body: options.body,
        signal: controller.signal,
      });

      if ((res.status === 429 || res.status === 503 || res.status === 502) && attempt < retries) {
        const retryAfter = parseInt(res.headers.get('retry-after') ?? '', 10);
        const backoffMs = Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 2500)
          : 500 * (attempt + 1);
        await sleep(backoffMs);
        continue;
      }

      if (!res.ok) {
        let snippet = '';
        try {
          snippet = (await res.text()).slice(0, 160).replace(/\s+/g, ' ');
        } catch {
          // Ignore
        }
        throw new Error(`HTTP ${res.status}${snippet ? `: ${snippet}` : ''}`);
      }

      const data = responseType === 'json' ? ((await res.json()) as T) : ((await res.text()) as unknown as T);
      if (ttlMs > 0) {
        setCached(cacheKey, data, ttlMs);
      }
      return { data, cached: false, status: res.status };
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (error.name === 'AbortError') {
        lastError = new Error(`Request timed out after ${timeoutMs}ms`);
      } else {
        lastError = error;
      }
      if (attempt < retries && !lastError.message.includes('HTTP 4')) {
        await sleep(350 * (attempt + 1));
      } else {
        break;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError ?? new Error('Unknown upstream error');
}
