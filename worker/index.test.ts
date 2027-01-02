import { describe, expect, it, vi } from "vitest";
import worker from "./index";

function makeFakeR2Object(
  data: Uint8Array,
  opts?: { etag?: string; range?: { offset: number; length: number }; body?: boolean },
) {
  const etag = opts?.etag ?? '"abc123"';
  const base = {
    size: data.byteLength,
    httpEtag: etag,
    range: opts?.range,
    writeHttpMetadata(headers: Headers) {
      headers.set("Content-Type", "model/gltf-binary");
    },
  };
  if (opts?.body === false) return base;
  const slice = opts?.range
    ? data.subarray(opts.range.offset, opts.range.offset + opts.range.length)
    : data;
  return {
    ...base,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(slice);
        controller.close();
      },
    }),
  };
}

function makeEnv(overrides?: { get?: ReturnType<typeof vi.fn>; head?: ReturnType<typeof vi.fn> }) {
  return {
    GAME_ASSETS: {
      get: overrides?.get ?? vi.fn().mockResolvedValue(null),
      head: overrides?.head ?? vi.fn().mockResolvedValue(null),
    },
    ASSETS: { fetch: vi.fn() },
  } as unknown as Parameters<typeof worker.fetch>[1];
}

describe("Cloudflare Worker R2 asset handler", () => {
  it("rejects non-GET/HEAD requests with 405", async () => {
    const res = await worker.fetch(
      new Request("https://example.com/assets/ep1/ep1_area_village.glb", { method: "POST" }),
      makeEnv(),
    );
    expect(res.status).toBe(405);
    expect(res.headers.get("Allow")).toBe("GET, HEAD");
  });

  it("rejects path traversal and non-LFS extensions with 404", async () => {
    const env = makeEnv();
    for (const path of [
      "/assets/../secret.glb",
      "/assets/ep1/%2e%2e/ep1_area_village.glb",
      "/assets/ep1/studio-brands/hero_ink_label.webp",
      "/other/file.glb",
    ]) {
      const res = await worker.fetch(new Request(`https://example.com${path}`), env);
      expect(res.status).toBe(404);
    }
  });

  it("streams a full R2 .glb object with cache, ETag, and Accept-Ranges headers", async () => {
    const bytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00]);
    const get = vi.fn().mockResolvedValue(makeFakeR2Object(bytes));
    const res = await worker.fetch(
      new Request("https://example.com/assets/ep1/ep1_area_village.glb"),
      makeEnv({ get }),
    );
    expect(get).toHaveBeenCalledWith("assets/ep1/ep1_area_village.glb", expect.any(Object));
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("model/gltf-binary");
    expect(res.headers.get("ETag")).toBe('"abc123"');
    expect(res.headers.get("Accept-Ranges")).toBe("bytes");
    expect(res.headers.get("Content-Length")).toBe("6");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(bytes);
  });

  it("returns 206 Partial Content for ranged audio/model requests", async () => {
    const bytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const get = vi
      .fn()
      .mockResolvedValue(makeFakeR2Object(bytes, { range: { offset: 2, length: 4 } }));
    const res = await worker.fetch(
      new Request("https://example.com/assets/ep1/audio/test.m4a", {
        headers: { Range: "bytes=2-5" },
      }),
      makeEnv({ get }),
    );
    expect(res.status).toBe(206);
    expect(res.headers.get("Content-Range")).toBe("bytes 2-5/10");
    expect(res.headers.get("Content-Length")).toBe("4");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array([2, 3, 4, 5]));
  });

  it("returns 304 Not Modified on HEAD/GET matching If-None-Match", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    const head = vi.fn().mockResolvedValue(makeFakeR2Object(bytes, { body: false }));
    const headRes = await worker.fetch(
      new Request("https://example.com/assets/ep1/ep1_area_studio.glb", {
        method: "HEAD",
        headers: { "If-None-Match": '"abc123"' },
      }),
      makeEnv({ head }),
    );
    expect(headRes.status).toBe(304);

    const get = vi.fn().mockResolvedValue(makeFakeR2Object(bytes, { body: false }));
    const getRes = await worker.fetch(
      new Request("https://example.com/assets/ep1/ep1_area_studio.glb", {
        headers: { "If-None-Match": '"abc123"' },
      }),
      makeEnv({ get }),
    );
    expect(getRes.status).toBe(304);
  });

  it("returns 416 Range Not Satisfiable when R2 rejects an out-of-bounds range", async () => {
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const get = vi
      .fn()
      .mockRejectedValue(new Error("The requested range is not satisfiable (10039)"));
    const head = vi.fn().mockResolvedValue(makeFakeR2Object(bytes, { body: false }));
    const res = await worker.fetch(
      new Request("https://example.com/assets/ep1/ep1_area_studio.glb", {
        headers: { Range: "bytes=999-1000" },
      }),
      makeEnv({ get, head }),
    );
    expect(res.status).toBe(416);
    expect(res.headers.get("Content-Range")).toBe("bytes */4");
  });
});
