/**
 * Persistent browser Cache Storage + streaming progress + background prefetching
 * for large game assets (.glb, .ktx2, .mesh). Falls back cleanly to direct
 * network fetches when Cache Storage is unavailable or full.
 */

import { t } from "@/data/strings";

const LEGACY_ASSET_CACHE_NAMES = ["the-ghost-debt-assets-v1"];
export const ASSET_CACHE_NAME = "the-ghost-debt-assets-v2";

export type AssetGroupId = "shared" | "ep1-studio" | "ep1-taxi" | "ep1-village" | "ep2" | "ep3";

export interface AssetEntry {
  readonly path: string;
  readonly bytes: number;
}

export interface AssetGroup {
  readonly id: AssetGroupId;
  readonly label: string;
  readonly assets: readonly AssetEntry[];
}

export const ASSET_GROUPS: readonly AssetGroup[] = [
  {
    id: "shared",
    label: t("pack.shared"),
    assets: [
      { path: "assets/shared/krasue/krasue-creature.glb", bytes: 8_350_000 },
      { path: "assets/shared/sora_hand.mesh", bytes: 6_525_000 },
    ],
  },
  {
    id: "ep1-studio",
    label: t("pack.studio"),
    assets: [
      { path: "assets/ep1/ep1_area_studio.glb", bytes: 44_860_000 },
      { path: "assets/ep1/studio_lightmap.ktx2", bytes: 5_480_000 },
      { path: "assets/ep1/white_ghost.glb", bytes: 21_990_000 },
      { path: "assets/ep1/wardrobe_sora.glb", bytes: 2_240_000 },
    ],
  },
  {
    id: "ep1-taxi",
    label: t("pack.taxi"),
    assets: [
      { path: "assets/ep1/ep1_taxi_cabin.glb", bytes: 19_370_000 },
      { path: "assets/ep1/ep1_taxi_roadside.glb", bytes: 8_394_000 },
      // The road's forest and shops are the village's own, read from the village's file.
      { path: "assets/ep1/ep1_area_village.glb", bytes: 152_700_000 },
      { path: "assets/ep1/moto_cub.glb", bytes: 15_243_000 },
      { path: "assets/ep1/white_ghost.glb", bytes: 21_990_000 },
    ],
  },
  {
    id: "ep1-village",
    label: t("episode.1"),
    assets: [
      { path: "assets/ep1/ep1_area_village.glb", bytes: 152_700_000 },
      { path: "assets/ep1/phra_phum.glb", bytes: 5_605_000 },
      { path: "assets/ep1/white_ghost.glb", bytes: 21_990_000 },
      { path: "assets/ep1/old_coffin.glb", bytes: 7_307_000 },
      { path: "assets/ep1/funeral_flowers.glb", bytes: 7_123_000 },
      { path: "assets/ep1/funeral_food.glb", bytes: 8_421_000 },
      { path: "assets/ep1/funeral_things.glb", bytes: 7_808_000 },
      { path: "assets/ep1/sok_shrouded.glb", bytes: 4_486_000 },
      { path: "assets/ep1/wardrobe_sok.glb", bytes: 3_842_000 },
      { path: "assets/ep1/neakta_standing.glb", bytes: 9_865_000 },
      { path: "assets/ep1/wardrobe_kanha.glb", bytes: 3_243_000 },
      { path: "assets/ep1/krasue.glb", bytes: 1_960_000 },
      { path: "assets/ep1/hut_comb.glb", bytes: 77_000 },
    ],
  },
  {
    id: "ep2",
    label: t("episode.2"),
    assets: [
      { path: "assets/ep2/ep2_area_road.glb", bytes: 115_494_424 },
      { path: "assets/ep2/ep2_area_pagoda.glb", bytes: 91_835_000 },
      { path: "assets/ep2/ep2_area_vault.glb", bytes: 66_104_000 },
      { path: "assets/ep2/ep2_cinematics.glb", bytes: 13_235_000 },
      { path: "assets/ep2/ep2_kmaoch.glb", bytes: 1_480_000 },
      { path: "assets/ep2/chea_hand.mesh", bytes: 6_490_000 },
    ],
  },
  {
    id: "ep3",
    label: t("episode.3"),
    assets: [{ path: "assets/ep3/ep3_area_village.glb", bytes: 58_370_000 }],
  },
];

export type PrefetchStage =
  | "welcome-new"
  | "welcome-ep1"
  | "welcome-ep2"
  | "welcome-ep3"
  | "ep1-studio"
  | "ep1-taxi"
  | "ep1-village"
  | "ep2";

export interface AssetProgress {
  loaded: number;
  total: number | null;
  cached: boolean;
}

export interface FetchAssetOptions {
  signal?: AbortSignal;
  foreground?: boolean;
  estimatedBytes?: number;
}

export interface CacheGroupSummary {
  id: AssetGroupId;
  label: string;
  cachedCount: number;
  totalCount: number;
  cachedBytes: number;
  totalBytes: number;
}

export interface CacheSummary {
  supported: boolean;
  groups: CacheGroupSummary[];
  cachedCount: number;
  totalCount: number;
  cachedBytes: number;
  totalBytes: number;
}

export interface DownloadAllProgress {
  groupLabel: string;
  loadedBytes: number;
  totalBytes: number;
  completedFiles: number;
  totalFiles: number;
}

interface InflightEntry {
  promise: Promise<Uint8Array<ArrayBuffer>>;
  listeners: Set<(p: AssetProgress) => void>;
  loaded: number;
  total: number | null;
  abortController: AbortController;
  foreground: boolean;
}

const inflight = new Map<string, InflightEntry>();
let backgroundController: AbortController | null = null;
let prefetchWorker: Worker | null = null;

/** Normalizes a relative asset path against `base` (defaults to Vite's `BASE_URL`). */
export function resolveAssetUrl(path: string, base = import.meta.env.BASE_URL): string {
  const normalizedBase = base.endsWith("/") ? base : `${base}/`;
  const normalizedPath = path.startsWith("/") ? path.slice(1) : path;
  return `${normalizedBase}${normalizedPath}`;
}

/** Returns resolved asset URLs for a named chapter/pack group. */
export function groupUrls(id: AssetGroupId, base = import.meta.env.BASE_URL): string[] {
  const group = ASSET_GROUPS.find((g) => g.id === id);
  return group ? group.assets.map((asset) => resolveAssetUrl(asset.path, base)) : [];
}

/** Maps a welcome state or active gameplay section to the next asset groups to prefetch. */
export function nextPrefetchGroups(stage: PrefetchStage): AssetGroupId[] {
  switch (stage) {
    case "welcome-new":
      return ["ep1-studio", "shared"];
    case "welcome-ep1":
      return ["ep1-village", "shared"];
    case "welcome-ep2":
      return ["ep2", "shared"];
    case "welcome-ep3":
      return ["ep3", "shared"];
    case "ep1-studio":
      return ["ep1-taxi"];
    case "ep1-taxi":
      return ["ep1-village"];
    case "ep1-village":
      return ["ep2"];
    case "ep2":
      return ["ep3"];
  }
}

/** True when the browser exposes the Cache Storage API. */
export function isAssetCacheSupported(): boolean {
  return typeof globalThis.caches !== "undefined" && typeof globalThis.caches.open === "function";
}

/** Formats byte counts into readable megabytes (e.g. "131 MB", "6.4 MB"). */
export function formatMegabytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb >= 0.1) return `${mb.toFixed(1)} MB`;
  return "0.1 MB";
}

function toArrayBufferBytes(buffer: ArrayBuffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(buffer);
}

function concatChunks(chunks: readonly Uint8Array[], totalLength: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(totalLength));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

let legacyCachesCleared = false;

async function openAssetCache(): Promise<Cache | null> {
  if (!isAssetCacheSupported()) return null;
  try {
    if (!legacyCachesCleared) {
      legacyCachesCleared = true;
      for (const oldName of LEGACY_ASSET_CACHE_NAMES) {
        void globalThis.caches.delete?.(oldName)?.catch?.(() => undefined);
      }
    }
    return await globalThis.caches.open(ASSET_CACHE_NAME);
  } catch {
    return null;
  }
}

/** The header a cached copy keeps its server version in (the ETag, else Last-Modified). */
const VALIDATOR_HEADER = "X-Asset-Validator";
/** How long a cache hit waits to ask the server whether its copy is still current. */
const REVALIDATE_TIMEOUT_MS = 2500;
/** URLs already confirmed current this session: each is asked about once. */
const revalidated = new Set<string>();

function validatorOf(headers: Headers): string | null {
  return headers.get("ETag") ?? headers.get("Last-Modified");
}

function contentLengthOf(headers: Headers): number | null {
  const raw = headers.get("Content-Length");
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

interface CachedMatch {
  response: Response;
  validator: string | null;
  contentLength: number | null;
}

async function matchCachedResponse(url: string): Promise<CachedMatch | null> {
  const cache = await openAssetCache();
  if (!cache) return null;
  try {
    const match = await cache.match(url);
    if (!match || !match.ok) return null;
    return {
      response: match,
      validator: match.headers.get(VALIDATOR_HEADER),
      contentLength: contentLengthOf(match.headers),
    };
  } catch {
    return null;
  }
}

/**
 * Whether the server now holds a different file than the cached copy (an updated asset
 * after a release): compared by ETag / Last-Modified, or by cached Content-Length header
 * WITHOUT reading the cached body into RAM first. Any doubt (offline, slow or failed HEAD)
 * keeps the cached copy.
 */
async function cachedCopyIsStale(url: string, cached: CachedMatch): Promise<boolean> {
  if (revalidated.has(url)) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REVALIDATE_TIMEOUT_MS);
  try {
    const head = await fetch(url, { method: "HEAD", cache: "no-cache", signal: controller.signal });
    if (!head.ok) return false;
    const current = validatorOf(head.headers);
    let stale = false;
    if (current && cached.validator) {
      stale = current !== cached.validator;
    } else if (!head.headers.get("Content-Encoding")) {
      const length = contentLengthOf(head.headers);
      if (length !== null && cached.contentLength !== null) {
        stale = length !== cached.contentLength;
      }
    }
    if (!stale) revalidated.add(url);
    return stale;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function storeCachedBytes(
  url: string,
  bytes: Uint8Array<ArrayBuffer>,
  contentType: string,
  validator: string | null = null,
): Promise<void> {
  const cache = await openAssetCache();
  if (!cache) return;
  try {
    const headers: Record<string, string> = {
      "Content-Type": contentType || "application/octet-stream",
      "Content-Length": String(bytes.byteLength),
    };
    if (validator) headers[VALIDATOR_HEADER] = validator;
    await cache.put(url, new Response(bytes, { status: 200, headers }));
  } catch {
    /* Ignore quota exceeded, opaque/private-mode restrictions. */
  }
}

function emitProgress(entry: InflightEntry): void {
  const snapshot: AssetProgress = {
    loaded: entry.loaded,
    total: entry.total,
    cached: false,
  };
  for (const listener of entry.listeners) listener(snapshot);
}

async function readStreamWithProgress(
  response: Response,
  entry: InflightEntry,
  knownLength: number | null,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.body || typeof response.body.getReader !== "function") {
    const buffer = await response.arrayBuffer();
    const bytes = toArrayBufferBytes(buffer);
    entry.loaded = bytes.byteLength;
    if (entry.total === null) entry.total = bytes.byteLength;
    emitProgress(entry);
    return bytes;
  }

  const reader = response.body.getReader();
  // Pre-allocate a single buffer when Content-Length is known to avoid a 2x memory
  // spike and final copy on large (100+ MB) GLBs on mobile devices.
  let prealloc: Uint8Array<ArrayBuffer> | null =
    knownLength !== null && knownLength > 0 ? new Uint8Array(new ArrayBuffer(knownLength)) : null;
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        if (prealloc) {
          if (loaded + value.byteLength <= prealloc.byteLength) {
            prealloc.set(value, loaded);
          } else {
            if (loaded > 0) chunks.push(prealloc.slice(0, loaded));
            chunks.push(value);
            prealloc = null;
          }
        } else {
          chunks.push(value);
        }
        loaded += value.byteLength;
        entry.loaded = loaded;
        emitProgress(entry);
      }
    }
  } finally {
    reader.releaseLock();
  }
  if (prealloc) {
    return loaded === prealloc.byteLength ? prealloc : prealloc.slice(0, loaded);
  }
  return concatChunks(chunks, loaded);
}

/**
 * Fetches an asset via Cache Storage when available, streaming network bytes
 * with progress updates on a cache miss and deduplicating concurrent requests.
 */
export async function fetchCachedAsset(
  url: string,
  onProgress?: (progress: AssetProgress) => void,
  options: FetchAssetOptions = {},
): Promise<Uint8Array<ArrayBuffer>> {
  const cached = await matchCachedResponse(url);
  // Check freshness from headers before reading potentially 100+ MB into RAM.
  if (cached && !(await cachedCopyIsStale(url, cached))) {
    try {
      const bytes = toArrayBufferBytes(await cached.response.arrayBuffer());
      onProgress?.({ loaded: bytes.byteLength, total: bytes.byteLength, cached: true });
      return bytes;
    } catch {
      /* Fall through to network fetch if reading the cached body fails. */
    }
  }

  const existing = inflight.get(url);
  if (existing) {
    if (options.foreground) existing.foreground = true;
    if (onProgress) {
      existing.listeners.add(onProgress);
      onProgress({ loaded: existing.loaded, total: existing.total, cached: false });
    }
    try {
      return await existing.promise;
    } finally {
      if (onProgress) existing.listeners.delete(onProgress);
    }
  }

  const abortController = new AbortController();
  const forwardAbort = () => abortController.abort(options.signal?.reason);
  if (options.signal) {
    if (options.signal.aborted) abortController.abort(options.signal.reason);
    else options.signal.addEventListener("abort", forwardAbort, { once: true });
  }

  const entry: InflightEntry = {
    promise: Promise.resolve(new Uint8Array(new ArrayBuffer(0))),
    listeners: new Set(onProgress ? [onProgress] : []),
    loaded: 0,
    total: options.estimatedBytes ?? null,
    abortController,
    foreground: options.foreground ?? false,
  };

  entry.promise = (async () => {
    // Revalidate unhashed asset URLs with the server/CDN so stale browser HTTP cache
    // entries are never written back into Cache Storage after a deployment.
    const response = await fetch(url, { cache: "no-cache", signal: abortController.signal });
    if (!response.ok) {
      throw new Error(`Failed to fetch ${url} (${response.status} ${response.statusText})`);
    }
    const contentLengthHeader = response.headers.get("Content-Length");
    const parsedLength = contentLengthHeader ? Number(contentLengthHeader) : NaN;
    const knownLength = Number.isFinite(parsedLength) && parsedLength > 0 ? parsedLength : null;
    if (knownLength !== null) {
      entry.total = knownLength;
    }
    emitProgress(entry);
    const bytes = await readStreamWithProgress(response, entry, knownLength);
    const contentType = response.headers.get("Content-Type") ?? "application/octet-stream";
    await storeCachedBytes(url, bytes, contentType, validatorOf(response.headers));
    revalidated.add(url);
    return bytes;
  })();

  inflight.set(url, entry);
  try {
    return await entry.promise;
  } finally {
    inflight.delete(url);
    options.signal?.removeEventListener("abort", forwardAbort);
    entry.listeners.clear();
  }
}

/**
 * Cancels any passive background prefetch loop and aborts background-only
 * in-flight requests without interrupting active foreground loads.
 */
export function cancelBackgroundPrefetch(): void {
  if (prefetchWorker) {
    prefetchWorker.terminate();
    prefetchWorker = null;
  }
  if (backgroundController) {
    backgroundController.abort();
    backgroundController = null;
  }
  for (const entry of inflight.values()) {
    if (!entry.foreground) {
      entry.abortController.abort();
    }
  }
}

interface NetworkInformationLike {
  saveData?: boolean;
  effectiveType?: string;
}

function shouldSkipBackgroundPrefetch(): boolean {
  const conn = (navigator as Navigator & { connection?: NetworkInformationLike }).connection;
  if (!conn) return false;
  return Boolean(conn.saveData || conn.effectiveType === "slow-2g" || conn.effectiveType === "2g");
}

const PREFETCH_CONCURRENCY = 1;

/**
 * Streams an asset straight from `fetch()` into Cache Storage without buffering
 * 100+ MB GLBs into a JS `Uint8Array` on the main thread (eliminates GC stalls
 * during gameplay background prefetch).
 */
async function prefetchToCache(url: string, signal: AbortSignal): Promise<void> {
  if (inflight.has(url)) return;
  const cache = await openAssetCache();
  if (!cache || signal.aborted) return;
  const response = await fetch(url, { cache: "no-cache", signal });
  if (!response.ok || signal.aborted) {
    void response.body?.cancel();
    return;
  }
  const contentType = response.headers.get("Content-Type") ?? "application/octet-stream";
  const validator = validatorOf(response.headers);
  if (!response.body) {
    const bytes = toArrayBufferBytes(await response.arrayBuffer());
    await storeCachedBytes(url, bytes, contentType, validator);
    revalidated.add(url);
    return;
  }
  const headers: Record<string, string> = {
    "Content-Type": contentType || "application/octet-stream",
  };
  const len = contentLengthOf(response.headers);
  if (len !== null) headers["Content-Length"] = String(len);
  if (validator) headers[VALIDATOR_HEADER] = validator;
  try {
    await cache.put(url, new Response(response.body, { status: 200, headers }));
    revalidated.add(url);
  } catch {
    /* Ignore quota exceeded, abort, or private-mode Cache Storage errors. */
  }
}

/**
 * Prefetches asset groups in the background (with bounded concurrency) so
 * upcoming scenes open from local Cache Storage instead of waiting on the network.
 * Respects browser Data Saver / 2G signals on mobile connections.
 */
export function startBackgroundPrefetch(
  groups: readonly AssetGroupId[],
  base = import.meta.env.BASE_URL,
): void {
  if (!isAssetCacheSupported() || groups.length === 0 || shouldSkipBackgroundPrefetch()) return;
  cancelBackgroundPrefetch();
  const entries: AssetEntry[] = [];
  for (const id of groups) {
    const group = ASSET_GROUPS.find((g) => g.id === id);
    if (group) entries.push(...group.assets);
  }

  // Run large chapter GLB prefetching on a dedicated Web Worker thread so Chrome's
  // Cache Storage Mojo IPC never blocks the main WebGPU render loop.
  if (typeof Worker !== "undefined" && typeof location !== "undefined" && entries.length > 0) {
    const urls = entries
      .map((asset) => resolveAssetUrl(asset.path, base))
      .filter((url) => !revalidated.has(url) && !inflight.has(url))
      .map((url) => new URL(url, location.href).href);
    if (urls.length === 0) return;
    try {
      const worker = new Worker(new URL("./prefetchWorker.ts", import.meta.url), {
        type: "module",
      });
      prefetchWorker = worker;
      const cleanup = () => {
        worker.terminate();
        if (prefetchWorker === worker) prefetchWorker = null;
      };
      worker.addEventListener("message", (ev: MessageEvent<{ revalidated?: string[] }>) => {
        for (const u of ev.data?.revalidated ?? []) {
          revalidated.add(u);
          try {
            revalidated.add(new URL(u).pathname);
          } catch {
            /* ignore */
          }
        }
        cleanup();
      });
      worker.addEventListener("error", cleanup);
      worker.postMessage({
        cacheName: ASSET_CACHE_NAME,
        validatorHeader: VALIDATOR_HEADER,
        revalidateTimeoutMs: REVALIDATE_TIMEOUT_MS,
        urls,
      });
      return;
    } catch {
      /* Fall back to main-thread streaming prefetch when module workers are unavailable. */
    }
  }

  const controller = new AbortController();
  backgroundController = controller;

  let cursor = 0;
  const worker = async () => {
    while (!controller.signal.aborted) {
      const index = cursor++;
      if (index >= entries.length) return;
      const asset = entries[index];
      const url = resolveAssetUrl(asset.path, base);
      try {
        // Avoid reading 100+ MB cached assets into RAM just to discard them during prefetch.
        const cached = await matchCachedResponse(url);
        if (cached && !(await cachedCopyIsStale(url, cached))) continue;
        await prefetchToCache(url, controller.signal);
      } catch {
        if (controller.signal.aborted) return;
      }
    }
  };

  const workers = Array.from({ length: Math.min(PREFETCH_CONCURRENCY, entries.length) }, worker);
  void Promise.all(workers).finally(() => {
    if (backgroundController === controller) {
      backgroundController = null;
    }
  });
}

/** Inspects Cache Storage to report how many chapter packs/bytes are currently cached. */
export async function getCacheSummary(base = import.meta.env.BASE_URL): Promise<CacheSummary> {
  const supported = isAssetCacheSupported();
  const cache = await openAssetCache();

  const groups: CacheGroupSummary[] = [];
  let cachedCount = 0;
  let totalCount = 0;
  let cachedBytes = 0;
  let totalBytes = 0;

  for (const group of ASSET_GROUPS) {
    let groupCachedCount = 0;
    let groupCachedBytes = 0;
    let groupTotalBytes = 0;

    for (const asset of group.assets) {
      groupTotalBytes += asset.bytes;
      if (cache) {
        try {
          const hit = await cache.match(resolveAssetUrl(asset.path, base));
          if (hit) {
            groupCachedCount += 1;
            const len = Number(hit.headers.get("Content-Length"));
            groupCachedBytes += Number.isFinite(len) && len > 0 ? len : asset.bytes;
          }
        } catch {
          /* Treat unreadable entry as uncached. */
        }
      }
    }

    groups.push({
      id: group.id,
      label: group.label,
      cachedCount: groupCachedCount,
      totalCount: group.assets.length,
      cachedBytes: groupCachedBytes,
      totalBytes: groupTotalBytes,
    });

    cachedCount += groupCachedCount;
    totalCount += group.assets.length;
    cachedBytes += groupCachedBytes;
    totalBytes += groupTotalBytes;
  }

  return {
    supported,
    groups,
    cachedCount,
    totalCount,
    cachedBytes,
    totalBytes,
  };
}

/**
 * Downloads all uncached chapter packs sequentially for offline/instant play,
 * reporting aggregate byte progress across the entire manifest.
 */
export async function downloadAllChapters(
  onProgress?: (state: DownloadAllProgress) => void,
  signal?: AbortSignal,
  base = import.meta.env.BASE_URL,
): Promise<void> {
  cancelBackgroundPrefetch();
  const items = ASSET_GROUPS.flatMap((group) =>
    group.assets.map((asset) => ({ groupLabel: group.label, asset })),
  );
  const totalBytes = items.reduce((sum, item) => sum + item.asset.bytes, 0);
  const totalFiles = items.length;
  let completedBytes = 0;
  let completedFiles = 0;

  for (const { groupLabel, asset } of items) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    const url = resolveAssetUrl(asset.path, base);
    let currentAssetTotal = asset.bytes;

    // Skip reading already-cached, up-to-date packs into RAM during bulk downloads.
    const cached = await matchCachedResponse(url);
    if (cached && !(await cachedCopyIsStale(url, cached))) {
      completedBytes += Math.max(cached.contentLength ?? 0, asset.bytes);
      completedFiles += 1;
      onProgress?.({
        groupLabel,
        loadedBytes: Math.min(totalBytes, completedBytes),
        totalBytes,
        completedFiles,
        totalFiles,
      });
      continue;
    }

    const bytes = await fetchCachedAsset(
      url,
      (progress) => {
        if (progress.total !== null) currentAssetTotal = progress.total;
        onProgress?.({
          groupLabel,
          loadedBytes: Math.min(totalBytes, completedBytes + progress.loaded),
          totalBytes,
          completedFiles,
          totalFiles,
        });
      },
      {
        signal,
        foreground: true,
        estimatedBytes: asset.bytes,
      },
    );

    completedBytes += Math.max(bytes.byteLength, currentAssetTotal);
    completedFiles += 1;
    onProgress?.({
      groupLabel,
      loadedBytes: Math.min(totalBytes, completedBytes),
      totalBytes,
      completedFiles,
      totalFiles,
    });
  }
}

/** Deletes all cached chapter assets from browser Cache Storage. */
export async function clearAssetCache(): Promise<void> {
  cancelBackgroundPrefetch();
  if (!isAssetCacheSupported()) return;
  try {
    await globalThis.caches.delete(ASSET_CACHE_NAME);
  } catch {
    /* Ignore storage errors. */
  }
}
