/**
 * Incrementally syncs Git LFS binary assets (.glb, .ktx2, .ogg, .m4a) under
 * `public/assets/` into the Cloudflare R2 bucket `the-ghost-debt-assets`.
 *
 * Uses the Cloudflare R2 REST API (with ETag/MD5 skip) when CLOUDFLARE_API_TOKEN
 * and CLOUDFLARE_ACCOUNT_ID are set, or falls back to `wrangler r2 object put --remote`.
 *
 * Usage:
 *   node tools/sync-r2-assets.mjs [--dry-run] [--concurrency=6] [--bucket=the-ghost-debt-assets]
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const ASSETS_ROOT = path.join(ROOT, "public", "assets");
const CACHE_CONTROL = "public, max-age=0, s-maxage=2592000, must-revalidate";
const LFS_POINTER_PREFIX = "version https://git-lfs.github.com/spec/v1";

const CONTENT_TYPES = {
  ".glb": "model/gltf-binary",
  ".ktx2": "image/ktx2",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
};

function parseArgs(argv) {
  const opts = {
    dryRun: false,
    force: false,
    concurrency: 6,
    bucket: process.env.R2_BUCKET_NAME || "the-ghost-debt-assets",
  };
  for (const arg of argv) {
    if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--force") opts.force = true;
    else if (arg.startsWith("--concurrency=")) {
      const n = Number(arg.slice("--concurrency=".length));
      if (Number.isFinite(n) && n >= 1 && n <= 16) opts.concurrency = Math.floor(n);
    } else if (arg.startsWith("--bucket=")) {
      opts.bucket = arg.slice("--bucket=".length);
    }
  }
  return opts;
}

function collectLfsAssets(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectLfsAssets(full, out);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    const contentType = CONTENT_TYPES[ext];
    if (!contentType) continue;
    const stat = fs.statSync(full);
    if (stat.size < 256) {
      const head = fs.readFileSync(full, "utf8");
      if (head.startsWith(LFS_POINTER_PREFIX)) {
        throw new Error(
          `Git LFS pointer detected at ${path.relative(ROOT, full)} — run "git lfs pull" first.`,
        );
      }
    }
    const relFromPublic = path.relative(path.join(ROOT, "public"), full).split(path.sep).join("/");
    out.push({ full, key: relFromPublic, size: stat.size, contentType });
  }
  return out;
}

function fileMd5Hex(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("md5");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

async function listExistingR2Objects(accountId, token, bucket) {
  const map = new Map();
  let cursor;
  while (true) {
    const params = new URLSearchParams({ per_page: "1000" });
    if (cursor) params.set("cursor", cursor);
    const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects?${params}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      throw new Error(`Failed to list R2 objects (${res.status}): ${await res.text()}`);
    }
    const json = await res.json();
    const items = Array.isArray(json.result) ? json.result : [];
    for (const obj of items) {
      const etag = typeof obj.etag === "string" ? obj.etag.replace(/^"+|"+$/g, "") : "";
      map.set(obj.key, { etag, size: obj.size });
    }
    cursor = json.result_info?.cursor;
    if (!json.result_info?.is_truncated || !cursor) break;
  }
  return map;
}

async function uploadViaRestApi(accountId, token, bucket, item) {
  const encodedKey = item.key
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects/${encodedKey}`;
  const body = fs.readFileSync(item.full);
  const res = await fetch(url, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": item.contentType,
      "Cache-Control": CACHE_CONTROL,
    },
    body,
  });
  if (!res.ok) {
    throw new Error(`PUT ${item.key} failed (${res.status}): ${await res.text()}`);
  }
}

function uploadViaWrangler(bucket, item) {
  return new Promise((resolve, reject) => {
    const bin = path.join(ROOT, "node_modules", ".bin", "wrangler");
    const args = [
      "r2",
      "object",
      "put",
      `${bucket}/${item.key}`,
      "--file",
      item.full,
      "--content-type",
      item.contentType,
      "--cache-control",
      CACHE_CONTROL,
      "--remote",
      "-y",
    ];
    const child = spawn(bin, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    });
    let errBuf = "";
    child.stderr.on("data", (d) => {
      errBuf += String(d);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`wrangler put ${item.key} exited ${code}: ${errBuf.trim()}`));
    });
  });
}

async function uploadWithRetry(fn, label, maxAttempts = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await fn();
      return;
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        const delayMs = 1000 * attempt * attempt;
        console.warn(
          `[sync-r2] retry ${attempt}/${maxAttempts - 1} for ${label} after ${delayMs}ms`,
        );
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (idx < items.length) {
      const current = items[idx++];
      await fn(current);
    }
  });
  await Promise.all(workers);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const files = collectLfsAssets(ASSETS_ROOT);
  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  console.log(
    `[sync-r2] Found ${files.length} LFS binary assets (${(totalBytes / 1048576).toFixed(1)} MiB) for bucket "${opts.bucket}"`,
  );

  const token = process.env.CLOUDFLARE_API_TOKEN || "";
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || "";
  const useRest = Boolean(token && accountId);

  let toUpload = files;
  if (useRest && !opts.force) {
    const existing = await listExistingR2Objects(accountId, token, opts.bucket);
    const filtered = [];
    for (const f of files) {
      const remote = existing.get(f.key);
      if (remote && remote.size === f.size) {
        const md5 = await fileMd5Hex(f.full);
        if (remote.etag === md5) continue;
      }
      filtered.push(f);
    }
    console.log(
      `[sync-r2] Remote has ${existing.size} objects; ${files.length - filtered.length} unchanged, ${filtered.length} to upload`,
    );
    toUpload = filtered;
  }

  if (opts.dryRun) {
    for (const f of toUpload.slice(0, 20)) {
      console.log(`  [dry-run] ${f.key} (${(f.size / 1048576).toFixed(2)} MiB, ${f.contentType})`);
    }
    if (toUpload.length > 20) {
      console.log(`  ... and ${toUpload.length - 20} more files`);
    }
    return;
  }

  if (toUpload.length === 0) {
    console.log("[sync-r2] All R2 assets are already up to date.");
    return;
  }

  let done = 0;
  let uploadedBytes = 0;
  const targetBytes = toUpload.reduce((s, f) => s + f.size, 0);
  await runPool(toUpload, opts.concurrency, async (item) => {
    await uploadWithRetry(
      () =>
        useRest
          ? uploadViaRestApi(accountId, token, opts.bucket, item)
          : uploadViaWrangler(opts.bucket, item),
      item.key,
    );
    done++;
    uploadedBytes += item.size;
    if (done % 25 === 0 || done === toUpload.length || item.size > 20 * 1048576) {
      console.log(
        `[sync-r2] ${done}/${toUpload.length} (${(uploadedBytes / 1048576).toFixed(1)}/${(targetBytes / 1048576).toFixed(1)} MiB) — ${item.key}`,
      );
    }
  });
  console.log("[sync-r2] Complete.");
}

main().catch((err) => {
  console.error("[sync-r2] Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
