// Draws texture maps in headless Chrome, where a canvas has the game's own fonts and good
// anti-aliasing, and saves them as WebP. Used by bake-barrel-lock.mjs and bake-hall-clock.mjs.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const OUT = "public/assets/ep1/village-brands";
export const dataUrl = (file, type) =>
  `data:${type};base64,${readFileSync(file).toString("base64")}`;

/**
 * Runs `script`, whose `bake(...args)` resolves to `{ name: { kind: pngBase64 } }`, and writes
 * each map to `<name>_<kind>.webp` at `widths[name]` pixels. Maps in `alpha` keep their alpha.
 */
export async function bakeInChrome({ css = "", script, args = [], widths, alpha = [] }) {
  const page = join(mkdtempSync(join(tmpdir(), "bake-")), "bake.html");
  writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><style>${css}</style><body><script>${script}
bake(...${JSON.stringify(args)}).then((maps) => { document.body.textContent = "BAKED" + JSON.stringify(maps) + "DONE"; });</script>`,
  );
  const dom = execFileSync(
    CHROME,
    ["--headless=new", "--virtual-time-budget=60000", "--dump-dom", pathToFileURL(page).href],
    { maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"], timeout: 180_000 },
  ).toString();
  const start = dom.lastIndexOf("BAKED{");
  const end = dom.lastIndexOf("}DONE");
  if (start < 0 || end < start) throw new Error("Chrome did not finish the drawings.");
  for (const [name, maps] of Object.entries(JSON.parse(dom.slice(start + 5, end + 1))))
    for (const [kind, png] of Object.entries(maps)) {
      const file = join(OUT, `${name}_${kind}.webp`);
      const image = sharp(Buffer.from(png, "base64"));
      const info = await (alpha.includes(`${name}_${kind}`) ? image : image.removeAlpha())
        .resize({ width: widths[name] })
        .webp({ quality: kind === "n" ? 90 : 88, smartSubsample: true })
        .toFile(file);
      console.log(`${file}  ${info.width}x${info.height}  ${Math.round(info.size / 1024)} KB`);
    }
}
