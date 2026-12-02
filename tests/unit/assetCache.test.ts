import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ASSET_CACHE_NAME,
  ASSET_GROUPS,
  clearAssetCache,
  fetchCachedAsset,
  getCacheSummary,
  nextPrefetchGroups,
  resolveAssetUrl,
  type AssetProgress,
} from "@/core/assetCache";

function cacheKey(key: RequestInfo | URL): string {
  if (typeof key === "string") return key;
  if (key instanceof URL) return key.toString();
  return key.url;
}

function createMemoryCacheStorage(options: { throwOnPut?: boolean } = {}) {
  const stores = new Map<string, Map<string, Response>>();
  const ensureStore = (name: string) => {
    let store = stores.get(name);
    if (!store) {
      store = new Map();
      stores.set(name, store);
    }
    return store;
  };
  const storage = {
    open(name: string) {
      const store = ensureStore(name);
      return Promise.resolve({
        match(key: RequestInfo | URL) {
          const hit = store.get(cacheKey(key));
          return Promise.resolve(hit ? hit.clone() : undefined);
        },
        put(key: RequestInfo | URL, response: Response) {
          if (options.throwOnPut) {
            return Promise.reject(new DOMException("Quota exceeded", "QuotaExceededError"));
          }
          store.set(cacheKey(key), response.clone());
          return Promise.resolve();
        },
      } as unknown as Cache);
    },
    delete(name: string) {
      return Promise.resolve(stores.delete(name));
    },
  } as unknown as CacheStorage;
  return { storage, stores };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("assetCache", () => {
  it("returns cached bytes without downloading again on cache hit", async () => {
    const { storage, stores } = createMemoryCacheStorage();
    vi.stubGlobal("caches", storage);
    // Only asked whether it is still current: the same size, no download.
    const fetchSpy = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200, headers: { "Content-Length": "5" } }));
    vi.stubGlobal("fetch", fetchSpy);

    const url = "/assets/ep3/ep3_area_village.glb";
    const expected = new Uint8Array([1, 2, 3, 4, 5]);
    const cache = await storage.open(ASSET_CACHE_NAME);
    await cache.put(
      url,
      new Response(expected, { status: 200, headers: { "Content-Length": "5" } }),
    );
    expect(stores.get(ASSET_CACHE_NAME)?.size).toBe(1);

    const events: AssetProgress[] = [];
    const bytes = await fetchCachedAsset(url, (p) => events.push(p));

    expect(Array.from(bytes)).toEqual([1, 2, 3, 4, 5]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0][1]).toMatchObject({ method: "HEAD" });
    expect(events).toEqual([{ loaded: 5, total: 5, cached: true }]);
    // Asked once a session.
    await fetchCachedAsset(url);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("replaces a cached copy when the server has an updated file", async () => {
    const { storage } = createMemoryCacheStorage();
    vi.stubGlobal("caches", storage);
    const url = "/assets/ep1/ep1_taxi_roadside.glb";
    const cache = await storage.open(ASSET_CACHE_NAME);
    await cache.put(
      url,
      new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "Content-Length": "3", "X-Asset-Validator": '"old"' },
      }),
    );
    const fetchSpy = vi.fn((_: string, init?: RequestInit) =>
      Promise.resolve(
        init?.method === "HEAD"
          ? new Response(null, { status: 200, headers: { ETag: '"new"', "Content-Length": "4" } })
          : new Response(new Uint8Array([7, 8, 9, 10]), {
              status: 200,
              headers: { ETag: '"new"', "Content-Length": "4" },
            }),
      ),
    );
    vi.stubGlobal("fetch", fetchSpy);
    expect(Array.from(await fetchCachedAsset(url))).toEqual([7, 8, 9, 10]);
    const stored = await cache.match(url);
    expect(stored?.headers.get("X-Asset-Validator")).toBe('"new"');
    expect(Array.from(new Uint8Array(await stored!.arrayBuffer()))).toEqual([7, 8, 9, 10]);
  });

  it("keeps the cached copy when the server cannot be asked", async () => {
    const { storage } = createMemoryCacheStorage();
    vi.stubGlobal("caches", storage);
    const url = "/assets/ep1/white_ghost.glb";
    const cache = await storage.open(ASSET_CACHE_NAME);
    await cache.put(url, new Response(new Uint8Array([4, 2]), { status: 200 }));
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchSpy);
    expect(Array.from(await fetchCachedAsset(url))).toEqual([4, 2]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("streams chunks with progress on cache miss and stores in Cache Storage", async () => {
    const { storage } = createMemoryCacheStorage();
    vi.stubGlobal("caches", storage);

    const chunk1 = new Uint8Array([10, 20, 30]);
    const chunk2 = new Uint8Array([40, 50]);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(chunk1);
        controller.enqueue(chunk2);
        controller.close();
      },
    });
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(stream, {
        status: 200,
        headers: { "Content-Length": "5", "Content-Type": "model/gltf-binary" },
      }),
    );
    vi.stubGlobal("fetch", fetchSpy);

    const url = "/assets/ep1/ep1_area_studio.glb";
    const events: AssetProgress[] = [];
    const bytes = await fetchCachedAsset(url, (p) => events.push({ ...p }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(Array.from(bytes)).toEqual([10, 20, 30, 40, 50]);
    expect(events.some((e) => !e.cached && e.loaded === 3 && e.total === 5)).toBe(true);
    expect(events.at(-1)).toEqual({ loaded: 5, total: 5, cached: false });

    const second = await fetchCachedAsset(url);
    expect(Array.from(second)).toEqual([10, 20, 30, 40, 50]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent in-flight requests for the same URL", async () => {
    const { storage } = createMemoryCacheStorage();
    vi.stubGlobal("caches", storage);

    let resolveFetch!: (res: Response) => void;
    const fetchSpy = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchSpy);

    const url = "/assets/ep2/ep2_area_pagoda.glb";
    const p1 = fetchCachedAsset(url);
    const p2 = fetchCachedAsset(url, undefined, { foreground: true });

    await vi.waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    resolveFetch(new Response(new Uint8Array([7, 8, 9]), { status: 200 }));
    const [b1, b2] = await Promise.all([p1, p2]);
    expect(Array.from(b1)).toEqual([7, 8, 9]);
    expect(Array.from(b2)).toEqual([7, 8, 9]);
  });

  it("falls back gracefully when caches is unavailable or cache.put throws quota error", async () => {
    vi.stubGlobal("caches", undefined);
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2]), { status: 200 }))
      .mockResolvedValueOnce(new Response(new Uint8Array([3, 4]), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    const withoutCaches = await fetchCachedAsset("/a.glb");
    expect(Array.from(withoutCaches)).toEqual([1, 2]);
    expect((await getCacheSummary("/")).supported).toBe(false);

    const { storage } = createMemoryCacheStorage({ throwOnPut: true });
    vi.stubGlobal("caches", storage);
    const quotaFail = await fetchCachedAsset("/b.glb");
    expect(Array.from(quotaFail)).toEqual([3, 4]);
  });

  it("maps welcome and gameplay stages to expected prefetch groups", () => {
    expect(nextPrefetchGroups("welcome-new")).toEqual(["ep1-studio", "shared"]);
    expect(nextPrefetchGroups("welcome-ep1")).toEqual(["ep1-village", "shared"]);
    expect(nextPrefetchGroups("welcome-ep2")).toEqual(["ep2", "shared"]);
    expect(nextPrefetchGroups("welcome-ep3")).toEqual(["ep3", "shared"]);
    expect(nextPrefetchGroups("ep1-studio")).toEqual(["ep1-taxi"]);
    expect(nextPrefetchGroups("ep1-taxi")).toEqual(["ep1-village"]);
    expect(nextPrefetchGroups("ep1-village")).toEqual(["ep2"]);
    expect(nextPrefetchGroups("ep2")).toEqual(["ep3"]);
  });

  it("reports cache summary and clears cached packs", async () => {
    const { storage } = createMemoryCacheStorage();
    vi.stubGlobal("caches", storage);

    const cache = await storage.open(ASSET_CACHE_NAME);
    const ep3Url = resolveAssetUrl("assets/ep3/ep3_area_village.glb", "/");
    await cache.put(
      ep3Url,
      new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Length": "3" } }),
    );

    const summary = await getCacheSummary("/");
    expect(summary.supported).toBe(true);
    expect(summary.cachedCount).toBe(1);
    expect(summary.totalCount).toBe(
      ASSET_GROUPS.reduce((sum, group) => sum + group.assets.length, 0),
    );
    const ep3Group = summary.groups.find((g) => g.id === "ep3");
    expect(ep3Group?.cachedCount).toBe(1);

    await clearAssetCache();
    const afterClear = await getCacheSummary("/");
    expect(afterClear.cachedCount).toBe(0);
  });

  it("checks staleness from headers before reading stale cached bodies into RAM", async () => {
    const arrayBufferSpy = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer);
    const fakeMatch = {
      ok: true,
      headers: new Headers({ "Content-Length": "3", "X-Asset-Validator": '"v1"' }),
      arrayBuffer: arrayBufferSpy,
    } as unknown as Response;
    const putSpy = vi.fn().mockResolvedValue(undefined);
    const storage = {
      open: vi.fn().mockResolvedValue({
        match: vi.fn().mockResolvedValue(fakeMatch),
        put: putSpy,
      }),
      delete: vi.fn().mockResolvedValue(true),
    } as unknown as CacheStorage;
    vi.stubGlobal("caches", storage);
    vi.stubGlobal(
      "fetch",
      vi.fn((_: string, init?: RequestInit) =>
        Promise.resolve(
          init?.method === "HEAD"
            ? new Response(null, { status: 200, headers: { ETag: '"v2"', "Content-Length": "4" } })
            : new Response(new Uint8Array([9, 8, 7, 6]), {
                status: 200,
                headers: { ETag: '"v2"', "Content-Length": "4" },
              }),
        ),
      ),
    );

    const bytes = await fetchCachedAsset("/assets/ep1/stale-check-test.glb");
    expect(Array.from(bytes)).toEqual([9, 8, 7, 6]);
    expect(arrayBufferSpy).not.toHaveBeenCalled();
  });
});
