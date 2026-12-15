#!/usr/bin/env node
/**
 * Bakes high-detail, alpha-transparent studio 3D portraits of every item in SATCHEL_CATALOG
 * (`public/assets/ui/satchel/<id>.webp`) by running `tests/browser/satchel-bake.html` in
 * headless Google Chrome against a local Vite server, then trimming, centering, and encoding
 * each 256×256 WebP via Sharp.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import sharp from "sharp";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT_DIR = path.join(process.cwd(), "public/assets/ui/satchel");
const PROOF_PATH =
  "/Users/bondeth/.gemini/antigravity/brain/a3997823-6726-4a75-82c7-07596879f2d1/scratch/satchel_proof.png";
fs.mkdirSync(OUT_DIR, { recursive: true });

const received = [];

// 1. Start local receiver server for baked PNG data URLs
const rxServer = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  const url = new URL(req.url, "http://127.0.0.1");
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", async () => {
    const body = Buffer.concat(chunks).toString("utf8");
    if (url.pathname === "/item") {
      const id = url.searchParams.get("id");
      const b64 = body.replace(/^data:image\/png;base64,/, "");
      const rawBuf = Buffer.from(b64, "base64");
      try {
        // Trim transparent edges, fit nicely inside 224x224 centered on a 256x256 transparent square
        const trimmed = await sharp(rawBuf).trim({ threshold: 4 }).toBuffer();
        const fitted = await sharp(trimmed)
          .resize(224, 224, { fit: "inside", withoutEnlargement: false })
          .sharpen({ sigma: 0.65 })
          .toBuffer();
        const meta = await sharp(fitted).metadata();
        const padX = Math.max(0, Math.floor((256 - (meta.width ?? 224)) / 2));
        const padY = Math.max(0, Math.floor((256 - (meta.height ?? 224)) / 2));
        const outPath = path.join(OUT_DIR, `${id}.webp`);
        const saved = await sharp({
          create: {
            width: 256,
            height: 256,
            channels: 4,
            background: { r: 0, g: 0, b: 0, alpha: 0 },
          },
        })
          .composite([{ input: fitted, left: padX, top: padY }])
          .webp({ quality: 88, alphaQuality: 94, smartSubsample: true })
          .toFile(outPath);
        received.push(id);
        console.log(
          `[${received.length}] ${id}.webp  ${saved.width}x${saved.height}  ${Math.round(saved.size / 1024)} KB`,
        );
      } catch (err) {
        console.error(`Failed processing ${id}:`, err);
      }
      res.writeHead(200);
      res.end("ok");
    } else if (url.pathname === "/done") {
      res.writeHead(200);
      res.end("ok");
      resolveDone();
    } else if (url.pathname === "/error") {
      res.writeHead(200);
      res.end("ok");
      rejectDone(new Error(body));
    } else {
      res.writeHead(404);
      res.end();
    }
  });
});

let resolveDone;
let rejectDone;
const donePromise = new Promise((resolve, reject) => {
  resolveDone = resolve;
  rejectDone = reject;
});

await new Promise((resolve) => rxServer.listen(0, "127.0.0.1", resolve));
const rxPort = rxServer.address().port;

// 2. Start temporary Vite server on an available port
const vitePort = 4193;
const vite = spawn(
  "npx",
  ["vite", "--host", "127.0.0.1", "--port", String(vitePort), "--strictPort"],
  {
    stdio: ["ignore", "pipe", "pipe"],
  },
);

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Vite start timeout")), 20_000);
  const onOut = (d) => {
    const s = d.toString();
    if (s.includes(`http://127.0.0.1:${vitePort}`)) {
      clearTimeout(timer);
      resolve();
    }
  };
  vite.stdout.on("data", onOut);
  vite.stderr.on("data", onOut);
  vite.on("exit", (code) => {
    clearTimeout(timer);
    reject(new Error(`Vite exited early with code ${code}`));
  });
});

// 3. Launch headless Chrome with WebGL enabled to render all 50 items cleanly
const bakeUrl = `http://127.0.0.1:${vitePort}/tests/browser/satchel-bake.html?post=${encodeURIComponent(`http://127.0.0.1:${rxPort}`)}`;
console.log("Opening Chrome:", bakeUrl);
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--disable-gpu-sandbox",
    "--use-gl=angle",
    "--use-angle=metal",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
    "--window-size=600,600",
    bakeUrl,
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
);
chrome.stderr.on("data", (d) => {
  const s = d.toString();
  if (s.includes("ERROR") || s.includes("satchel-bake")) process.stderr.write(s);
});

try {
  await Promise.race([
    donePromise,
    new Promise((_, rej) => setTimeout(() => rej(new Error("Bake timed out after 120s")), 120_000)),
  ]);
} finally {
  chrome.kill("SIGKILL");
  vite.kill("SIGKILL");
  rxServer.close();
}

// 4. Build a dark-satchel 50-item visual proof sheet so we can verify every single icon!
const CELL = 160;
const COLS = 10;
const ROWS = Math.ceil(received.length / COLS);
const composites = [];
for (let i = 0; i < received.length; i++) {
  const id = received[i];
  const file = path.join(OUT_DIR, `${id}.webp`);
  const thumb = await sharp(file).resize(136, 136, { fit: "inside" }).toBuffer();
  composites.push({
    input: thumb,
    left: (i % COLS) * CELL + 12,
    top: Math.floor(i / COLS) * CELL + 12,
  });
}
await sharp({
  create: {
    width: COLS * CELL,
    height: ROWS * CELL,
    channels: 4,
    background: { r: 22, g: 18, b: 15, alpha: 1 },
  },
})
  .composite(composites)
  .png()
  .toFile(PROOF_PATH);
console.log(`Baked ${received.length} satchel item portraits -> ${OUT_DIR}`);
console.log(`Visual proof sheet -> ${PROOF_PATH}`);
process.exit(0);
