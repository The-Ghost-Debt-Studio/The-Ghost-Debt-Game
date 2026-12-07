interface PrefetchRequest {
  cacheName: string;
  validatorHeader: string;
  revalidateTimeoutMs: number;
  urls: string[];
}

function validatorOf(headers: Headers): string | null {
  return headers.get("ETag") ?? headers.get("Last-Modified");
}

function contentLengthOf(headers: Headers): number | null {
  const raw = headers.get("Content-Length");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function isStale(
  url: string,
  cached: Response,
  validatorHeader: string,
  timeoutMs: number,
): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const head = await fetch(url, { method: "HEAD", cache: "no-cache", signal: controller.signal });
    if (!head.ok) return false;
    const current = validatorOf(head.headers);
    const cachedValidator = cached.headers.get(validatorHeader);
    if (current && cachedValidator) return current !== cachedValidator;
    if (!head.headers.get("Content-Encoding")) {
      const len = contentLengthOf(head.headers);
      const cachedLen = contentLengthOf(cached.headers);
      if (len !== null && cachedLen !== null) return len !== cachedLen;
    }
    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener("message", (event: MessageEvent<PrefetchRequest>) => {
  const { cacheName, validatorHeader, revalidateTimeoutMs, urls } = event.data;
  void (async () => {
    if (typeof caches === "undefined" || typeof caches.open !== "function") {
      self.postMessage({ done: true, revalidated: [] });
      return;
    }
    let cache: Cache;
    try {
      cache = await caches.open(cacheName);
    } catch {
      self.postMessage({ done: true, revalidated: [] });
      return;
    }
    const doneUrls: string[] = [];
    for (const url of urls) {
      try {
        const hit = await cache.match(url);
        if (hit && hit.ok && !(await isStale(url, hit, validatorHeader, revalidateTimeoutMs))) {
          doneUrls.push(url);
          continue;
        }
        const response = await fetch(url, { cache: "no-cache" });
        if (!response.ok) {
          void response.body?.cancel();
          continue;
        }
        const headers: Record<string, string> = {
          "Content-Type": response.headers.get("Content-Type") || "application/octet-stream",
        };
        const len = contentLengthOf(response.headers);
        if (len !== null) headers["Content-Length"] = String(len);
        const validator = validatorOf(response.headers);
        if (validator) headers[validatorHeader] = validator;
        await cache.put(url, new Response(response.body, { status: 200, headers }));
        doneUrls.push(url);
      } catch {
        /* Ignore transient network or Cache Storage quota errors during background prefetch. */
      }
    }
    self.postMessage({ done: true, revalidated: doneUrls });
  })();
});
