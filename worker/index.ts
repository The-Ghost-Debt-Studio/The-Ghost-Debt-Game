const CONTENT_TYPES: Record<string, string> = {
  ".glb": "model/gltf-binary",
  ".ktx2": "image/ktx2",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
};

const ASSET_CACHE_CONTROL = "public, max-age=0, s-maxage=2592000, must-revalidate";

function resolveR2Key(pathname: string): { key: string; contentType: string } | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (
    !decoded.startsWith("/assets/") ||
    decoded.includes("..") ||
    decoded.includes("\\") ||
    decoded.includes("\0") ||
    decoded.includes("//")
  ) {
    return null;
  }

  const dot = decoded.lastIndexOf(".");
  if (dot < 0) return null;
  const contentType = CONTENT_TYPES[decoded.slice(dot).toLowerCase()];
  if (!contentType) return null;

  return { key: decoded.slice(1), contentType };
}

function buildHeaders(
  object: R2Object,
  fallbackContentType: string,
  extra?: Record<string, string>,
): Headers {
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", fallbackContentType);
  }
  headers.set("ETag", object.httpEtag);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", ASSET_CACHE_CONTROL);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      headers.set(k, v);
    }
  }
  return headers;
}

function etagMatches(ifNoneMatch: string | null, httpEtag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === "*") return true;
  const stripWeak = (tag: string): string => tag.trim().replace(/^W\//i, "");
  const target = stripWeak(httpEtag);
  return ifNoneMatch.split(",").some((part) => stripWeak(part) === target);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const method = request.method;
    if (method !== "GET" && method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" },
      });
    }

    const url = new URL(request.url);
    const resolved = resolveR2Key(url.pathname);
    if (!resolved) {
      return new Response("Not Found", { status: 404 });
    }

    const { key, contentType } = resolved;

    try {
      if (method === "HEAD") {
        const head = await env.GAME_ASSETS.head(key);
        if (head === null) {
          return new Response("Not Found", { status: 404 });
        }
        if (etagMatches(request.headers.get("If-None-Match"), head.httpEtag)) {
          return new Response(null, {
            status: 304,
            headers: {
              ETag: head.httpEtag,
              "Cache-Control": ASSET_CACHE_CONTROL,
            },
          });
        }
        return new Response(null, {
          status: 200,
          headers: buildHeaders(head, contentType, {
            "Content-Length": String(head.size),
          }),
        });
      }

      const rangeHeaders = request.headers.has("If-Range") ? undefined : request.headers;
      let object: R2Object | R2ObjectBody | null;
      try {
        object = await env.GAME_ASSETS.get(key, {
          range: rangeHeaders,
          onlyIf: request.headers,
        });
      } catch (error) {
        if (error instanceof Error && error.message.endsWith("(10039)")) {
          const head = await env.GAME_ASSETS.head(key);
          if (head === null) {
            return new Response("Not Found", { status: 404 });
          }
          return new Response("Range Not Satisfiable", {
            status: 416,
            headers: { "Content-Range": `bytes */${head.size}` },
          });
        }
        throw error;
      }

      if (object === null) {
        return new Response("Not Found", { status: 404 });
      }

      if (!("body" in object)) {
        const status = request.headers.has("If-None-Match") ? 304 : 412;
        return new Response(null, {
          status,
          headers: buildHeaders(object, contentType),
        });
      }

      const range = object.range;
      if (
        range &&
        "offset" in range &&
        typeof range.offset === "number" &&
        typeof range.length === "number" &&
        range.length > 0 &&
        range.length < object.size
      ) {
        const end = range.offset + range.length - 1;
        return new Response(object.body, {
          status: 206,
          headers: buildHeaders(object, contentType, {
            "Content-Range": `bytes ${range.offset}-${end}/${object.size}`,
            "Content-Length": String(range.length),
          }),
        });
      }

      return new Response(object.body, {
        status: 200,
        headers: buildHeaders(object, contentType, {
          "Content-Length": String(object.size),
        }),
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "r2 asset fetch failed",
          key,
          method,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      return new Response("Internal Server Error", { status: 500 });
    }
  },
} satisfies ExportedHandler<Env>;
