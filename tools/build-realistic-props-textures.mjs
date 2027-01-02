/**
 * Generates high-resolution, realistic, ZERO-THAILAND Cambodian textures for:
 *  - Authentic May 1998 Cambodian wall calendars (standard, Noodle Stall clue, Ep3 torn clue)
 *  - Real Cambodian, French-Indochina & vintage hardcover/ledger book atlases + page edges
 *  - Clean glazed Cambodian Martaban water jar (`peang`) albedo + normal map
 *  - Botanical pink Khmer lotus petal (`ផ្កាឈូក`) albedo + normal map
 *  - Clean vintage speckled enamelware pot albedo (replacing spiky red-flame texture)
 *  - Classic crimson-and-cream woven checkered Khmer krama fabric
 *  - Authentic Phnom Penh French-Khmer apothecary/clinic bottle labels
 *
 * STRICT ZERO-THAILAND POLICY: zero Thai brands, zero Thai script anywhere.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  FONT_BODY,
  FONT_CONDENSED,
  FONT_DISPLAY,
  FONT_HAND,
  FONT_HERITAGE,
  FONT_LATIN,
  buildPackagingBatch,
  cambodiaEan13,
  ean13Svg,
  finishPackagingTexture,
  kbachBorderSvg,
  lotStampHtml,
  ministrySealSvg,
  motifDataUri,
  motifImgHtml,
  renderHtmlLabel,
  writeWebp,
} from "./lib/khmer-packaging.mjs";

const ROOT = process.cwd();
const VILLAGE_RAW = path.join(ROOT, "art-source/textures/ep1/village-brands/raw");
const STUDIO_TEX = path.join(ROOT, "art-source/textures/ep1");
const OUT_DIR = path.join(ROOT, "public/assets/ep1/village-brands");

const KHMER_DIGITS = ["០", "១", "២", "៣", "៤", "៥", "៦", "៧", "៨", "៩"];
function toKhmerDigits(n) {
  return String(n)
    .split("")
    .map((ch) => (ch >= "0" && ch <= "9" ? KHMER_DIGITS[Number(ch)] : ch))
    .join("");
}

/**
 * Generates an authentic 768×1024 May 1998 Cambodian wall calendar (`ប្រតិទិន ឆ្នាំ ១៩៩៨ · ព.ស. ២៥៤២`)
 * via headless Chrome (HarfBuzz/Skia Khmer shaping with Koulen/Preahvihear/Chenla) + real Poly Haven
 * paper substrate & organic moisture/fold patina (ZERO flat cartoon oval stain blotches!).
 * May 1, 1998 was a Friday — dates, weekdays, and Buddhist holy days (ថ្ងៃសីល) are historically accurate.
 *
 * @param {"standard" | "noodle" | "ep3_torn"} variant
 */
export async function renderCambodianCalendarBuffer(variant = "standard") {
  const W = 768;
  const H = 1024;
  const angkorUri = motifDataUri(path.join(VILLAGE_RAW, "angkor_wat_sunrise.jpg"));
  const crestUri = motifDataUri("angkor_gold_crest.png", { optional: true });

  const daysHeader = [
    ["អាទិត្យ", "SUN", true],
    ["ចន្ទ", "MON", false],
    ["អង្គារ", "TUE", false],
    ["ពុធ", "WED", false],
    ["ព្រហស្បតិ៍", "THU", false],
    ["សុក្រ", "FRI", false],
    ["សៅរ៍", "SAT", false],
  ];

  // Authentic lunar day notes for May 1998 (Pisak–Ches, B.E. 2542):
  // May 3 = 8 Koet (ថ្ងៃសីល), May 10 = 15 Koet (វិសាខបូជា / Visak Bochea), May 18 = 8 Roch, May 25 = 15 Roch
  const holyDays = new Set([3, 10, 18, 25]);
  const lunarNote = (day) => {
    if (day <= 10) return `${toKhmerDigits(day + 5)} កើត`;
    if (day <= 25) return `${toKhmerDigits(day - 10)} រោច`;
    return `${toKhmerDigits(day - 25)} កើត`;
  };

  // Build 6×7 May 1998 grid (May 1 = Friday, index 5)
  const ep3Marked = new Set([1, 5, 7, 10]);
  const cellsHtml = [];
  for (let idx = 0; idx < 42; idx++) {
    const day = idx - 4; // idx=5 => day=1
    const col = idx % 7;
    if (day < 1 || day > 31) {
      cellsHtml.push(
        `<div style="position:relative;border-right:${col < 6 ? "1px solid rgba(72,46,28,0.34)" : "none"};border-bottom:1px solid rgba(72,46,28,0.34);background:rgba(164,138,98,0.08)"></div>`,
      );
      continue;
    }
    const isRed = col === 0 || holyDays.has(day);
    const numColor = isRed ? "#9a1814" : "#1f1812";
    const bgHighlight = day === 10 ? "rgba(168,32,22,0.09)" : "transparent";

    // Organic hand-drawn fountain-pen / betel ink ring overlays framed around the whole day cell
    // (shifted slightly up-left so the Gregorian numeral sits clearly inside the ink loop!)
    let markSvg = "";
    if (variant === "noodle" && day === 7) {
      markSvg =
        `<svg viewBox="0 0 100 76" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible">` +
        `<path d="M5 34 C4 8, 34 1, 66 5 C92 9, 96 42, 82 62 C64 75, 20 73, 7 53 C3 45, 4 22, 16 10" fill="rgba(148,18,12,0.11)" stroke="#8c120d" stroke-width="4.6" stroke-linecap="round"/>` +
        `<path d="M12 10 C40 3, 86 9, 90 36 C92 57, 60 70, 24 65 C8 62, 4 40, 10 20" fill="none" stroke="rgba(116,14,10,0.62)" stroke-width="2.1" stroke-linecap="round"/>` +
        `</svg>`;
    } else if (variant === "ep3_torn" && ep3Marked.has(day)) {
      const rot = day === 1 ? -2 : day === 5 ? 2 : day === 10 ? -1.5 : 2;
      markSvg =
        `<svg viewBox="0 0 100 76" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;transform:rotate(${rot}deg)">` +
        `<path d="M5 34 C4 7, 32 1, 66 4 C92 8, 96 42, 81 61 C62 74, 19 72, 6 52 C2 43, 4 20, 17 9" fill="rgba(124,16,14,0.08)" stroke="#7a1310" stroke-width="3.6" stroke-linecap="round"/>` +
        `<path d="M12 9 C42 2, 87 10, 90 37 C90 58, 56 70, 22 63" fill="none" stroke="rgba(104,14,12,0.58)" stroke-width="1.8" stroke-linecap="round"/>` +
        `</svg>`;
    }

    const holyDot = holyDays.has(day)
      ? `<div style="position:absolute;right:9px;top:31px;width:8px;height:8px;border-radius:50%;background:#a41e18;box-shadow:0 0 0 1.5px rgba(218,180,82,0.55)"></div>`
      : "";

    cellsHtml.push(
      `<div style="position:relative;display:flex;flex-direction:column;justify-content:space-between;padding:8px 10px 6px 14px;` +
        `border-right:${col < 6 ? "1px solid rgba(72,46,28,0.34)" : "none"};border-bottom:1px solid rgba(72,46,28,0.34);background:${bgHighlight}">` +
        `<div style="display:flex;align-items:flex-start;justify-content:space-between">` +
        `<span style="font-family:Georgia,'Times New Roman',serif;font-size:31px;font-weight:700;line-height:1.08;color:${numColor}">${day}</span>` +
        `<span style="font-family:${FONT_BODY};font-size:14px;font-weight:700;line-height:1.3;letter-spacing:0;color:${isRed ? "#961c16" : "#564332"}">${toKhmerDigits(day)}</span>` +
        `</div>` +
        holyDot +
        `<div style="font-family:${FONT_BODY};font-size:11.5px;line-height:1.32;letter-spacing:0;text-align:center;color:${holyDays.has(day) ? "#9c1c16" : "#5e4c3a"}">${day === 10 ? "វិសាខបូជា" : lunarNote(day)}</div>` +
        markSvg +
        `</div>`,
    );
  }

  const headerCellsHtml = daysHeader
    .map(
      ([km, en, isSun], c) =>
        `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;` +
        `border-right:${c < 6 ? "1px solid rgba(235,212,162,0.28)" : "none"};padding:4px 2px">` +
        `<span style="font-family:${FONT_HERITAGE};font-size:14.5px;line-height:1.32;letter-spacing:0;color:${isSun ? "#f0d47e" : "#efe4c6"}">${km}</span>` +
        `<span style="font-family:${FONT_CONDENSED};font-size:12px;font-weight:700;letter-spacing:1.4px;color:${isSun ? "#ecc862" : "#dfd0ae"}">${en}</span>` +
        `</div>`,
    )
    .join("");

  let footerHtml;
  if (variant === "ep3_torn") {
    footerHtml =
      `<div style="display:flex;align-items:center;justify-content:space-between;width:100%;padding:0 4px">` +
      `<span style="font-family:${FONT_BODY};font-size:12.5px;letter-spacing:0;color:#62201a">● ថ្ងៃសីល · ១០ ឧសភា វិសាខបូជា</span>` +
      `<span style="font-family:${FONT_HAND};font-size:26px;font-weight:700;letter-spacing:4px;color:#681310;transform:rotate(-1.2deg)">១ · ៥ · ០ · ៧</span>` +
      `<span style="font-family:${FONT_LATIN};font-size:12px;font-weight:700;letter-spacing:1px;color:#4e3d2d">PHNOM PENH · 1998</span>` +
      `</div>`;
  } else if (variant === "noodle") {
    footerHtml =
      `<div style="display:flex;align-items:center;justify-content:center;width:100%">` +
      `<span style="font-family:Georgia,serif;font-style:italic;font-size:21px;font-weight:700;color:#6b1410">7th night of mourning — betel mark on Day 7</span>` +
      `</div>`;
  } else {
    footerHtml =
      `<div style="display:flex;align-items:center;justify-content:space-between;width:100%;padding:0 4px">` +
      `<span style="font-family:${FONT_BODY};font-size:13.5px;letter-spacing:0;color:#6e241c">● ថ្ងៃសីល · ១០ ឧសភា វិសាខបូជា (Visak Bochea)</span>` +
      `<span style="font-family:${FONT_LATIN};font-size:13px;font-weight:700;letter-spacing:1.2px;color:#4c3b2c">PHNOM PENH · CAMBODIA</span>` +
      `</div>`;
  }

  const photoFilter =
    variant === "ep3_torn"
      ? "brightness(0.84) contrast(1.04) saturate(0.68) sepia(0.18)"
      : "brightness(0.95) contrast(1.05) saturate(0.92)";

  const html =
    `<div style="position:relative;width:${W}px;height:${H}px;overflow:hidden;display:flex;flex-direction:column;` +
    `background:linear-gradient(180deg,#ebe0c6 0%,#e2d2b0 55%,#d2bc92 100%)">` +
    // Top stamped brass/tin wall-calendar binding strip + hanging hole
    `<div style="position:relative;height:24px;background:linear-gradient(180deg,#bea46e,#7e6330 55%,#4f3c1b);border-bottom:1.5px solid #3a2a10;flex-shrink:0">` +
    `<div style="position:absolute;left:50%;top:5px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:#221a12;border:2px solid #d8be84;box-shadow:inset 0 1px 3px rgba(0,0,0,0.75)"></div>` +
    `</div>` +
    `<div style="flex:1;display:flex;flex-direction:column;justify-content:space-between;padding:12px 24px 16px;gap:10px">` +
    // Angkor Wat sunrise photographic header in crimson-and-gold Cambodian frame
    `<div style="position:relative;height:324px;padding:7px;background:#761614;border-radius:3px;box-shadow:0 2px 6px rgba(24,14,6,0.28);flex-shrink:0">` +
    `<div style="position:relative;width:100%;height:100%;border:2px solid #d8b55d;overflow:hidden">` +
    `<img src="${angkorUri}" alt="" style="width:100%;height:100%;display:block;object-fit:cover;object-position:center;filter:${photoFilter}"/>` +
    `<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(20,10,4,0.08) 0%,transparent 55%,rgba(34,12,6,0.48) 100%)"></div>` +
    // Authentic subtle Angkor Beer sponsor corner crest on the 1998 Cambodian wall calendar
    `<div style="position:absolute;left:12px;bottom:8px;display:flex;align-items:center;gap:8px;padding:3px 10px;background:rgba(116,20,18,0.82);border:1px solid #d8b458;border-radius:2px">` +
    (crestUri
      ? `<img src="${crestUri}" alt="" style="width:30px;height:20px;object-fit:cover;border-radius:1px"/>`
      : "") +
    `<span style="font-family:${FONT_DISPLAY};font-size:15px;line-height:1.3;letter-spacing:0;color:#efe0b4">ស្រាបៀរអង្គរ</span>` +
    `<span style="font-family:${FONT_BODY};font-size:10px;line-height:1.3;letter-spacing:0;color:#e0c47e">ប្រទេសយើង ស្រាបៀរយើង</span>` +
    `</div>` +
    `</div>` +
    `</div>` +
    // Crimson & gold month/year banner
    `<div style="position:relative;padding:6px 14px;background:linear-gradient(90deg,#6c1412,#821816 50%,#6c1412);border:1.5px solid #d6b25c;border-radius:2px;text-align:center;flex-shrink:0">` +
    `<div style="font-family:${FONT_DISPLAY};font-size:23px;line-height:1.35;letter-spacing:0;color:#f3dfb0">ប្រតិទិន ឆ្នាំ ១៩៩៨ · ព.ស. ២៥៤២ · ខែពិសាខ</div>` +
    `<div style="font-family:Georgia,serif;font-size:15px;font-weight:700;letter-spacing:2.4px;color:#e6c87a">KINGDOM OF CAMBODIA · MAY 1998</div>` +
    `</div>` +
    // Calendar table (weekday header + 6 rows × 7 cols)
    `<div style="flex:1;display:flex;flex-direction:column;border:2px solid #683b22;background:rgba(246,240,224,0.58);overflow:hidden">` +
    `<div style="display:grid;grid-template-columns:repeat(7,1fr);height:48px;background:linear-gradient(180deg,#861915,#6d1310);border-bottom:1.5px solid #d6b25c;flex-shrink:0">${headerCellsHtml}</div>` +
    `<div style="flex:1;display:grid;grid-template-columns:repeat(7,1fr);grid-template-rows:repeat(6,1fr)">${cellsHtml.join("")}</div>` +
    `</div>` +
    // Footer notes
    `<div style="flex-shrink:0;padding-top:2px">${footerHtml}</div>` +
    `</div>` +
    // Subtle natural horizontal paper fold crease across center (NO geometric stain ovals!)
    `<div style="position:absolute;left:0;right:0;top:492px;height:4px;background:linear-gradient(180deg,rgba(78,56,34,0.16),rgba(255,248,230,0.08),rgba(78,56,34,0.06));pointer-events:none"></div>` +
    `</div>`;

  const renderedPng = await renderHtmlLabel({ width: W, height: H, html, scale: 2 });
  const finished = await finishPackagingTexture(renderedPng, {
    substrate: "matte_paper",
    wear: variant === "ep3_torn" ? 0.62 : 0.34,
    seed: `cambodia_calendar_${variant}`,
    halftone: 0.03,
    warmShift: variant === "ep3_torn" ? 0.2 : 0.12,
    desaturate: variant === "ep3_torn" ? 0.2 : 0.12,
    maxWhite: variant === "ep3_torn" ? 212 : 222,
  });

  return sharp(finished.data, {
    raw: { width: finished.width, height: finished.height, channels: finished.channels },
  })
    .png()
    .toBuffer();
}

/**
 * Generates an authentic Cambodian book cover+spine cell (512×512: left 372px cover, right 140px spine)
 * matching T_studio_print_books_a_BC.png's exact layout (4×4 cells in 2048×2048 or 1024×1024).
 */
function renderBookCellSvg({
  w = 256,
  h = 256,
  coverBg,
  spineBg,
  accent,
  textColor,
  kmTitle,
  subTitle,
  author,
  year,
  ornament = "frame",
}) {
  const cw = Math.round(w * 0.72);
  const sw = w - cw;
  const cx = cw / 2;
  const sx = cw + sw / 2;
  let decor;
  if (ornament === "frame") {
    decor = `
      <rect x="12" y="14" width="${cw - 24}" height="${h - 28}" fill="none" stroke="${accent}" stroke-width="2.5"/>
      <rect x="17" y="19" width="${cw - 34}" height="${h - 38}" fill="none" stroke="${accent}" stroke-width="1" opacity="0.7"/>
      <circle cx="${cx}" cy="${h * 0.62}" r="22" fill="none" stroke="${accent}" stroke-width="1.8" opacity="0.75"/>
      <polygon points="${cx},${h * 0.62 - 14} ${cx + 12},${h * 0.62} ${cx},${h * 0.62 + 14} ${cx - 12},${h * 0.62}" fill="${accent}" opacity="0.45"/>`;
  } else if (ornament === "ledger") {
    decor = `
      <rect x="0" y="0" width="22" height="${h}" fill="#2b1710" opacity="0.55"/>
      <rect x="28" y="34" width="${cw - 44}" height="74" fill="#efe3c5" stroke="${accent}" stroke-width="2"/>
      <line x1="36" y1="92" x2="${cw - 24}" y2="92" stroke="#6b5134" stroke-width="1"/>
      <line x1="36" y1="100" x2="${cw - 24}" y2="100" stroke="#6b5134" stroke-width="1"/>`;
  } else {
    decor = `
      <rect x="14" y="16" width="${cw - 28}" height="${h - 32}" fill="none" stroke="${accent}" stroke-width="2"/>
      <line x1="22" y1="${h * 0.5}" x2="${cw - 22}" y2="${h * 0.5}" stroke="${accent}" stroke-width="1.5"/>
      <line x1="22" y1="${h * 0.54}" x2="${cw - 22}" y2="${h * 0.54}" stroke="${accent}" stroke-width="0.8"/>`;
  }

  const labelFill = ornament === "ledger" ? "#261810" : textColor;
  return `<svg width="${w}" height="${h}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="cbg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${coverBg}"/>
        <stop offset="100%" stop-color="${spineBg}"/>
      </linearGradient>
    </defs>
    <!-- Front Cover -->
    <rect x="0" y="0" width="${cw}" height="${h}" fill="url(#cbg)"/>
    <rect x="0" y="0" width="8" height="${h}" fill="rgba(0,0,0,0.28)"/>
    <rect x="${cw - 3}" y="0" width="3" height="${h}" fill="rgba(255,255,255,0.12)"/>
    ${decor}
    <text x="${ornament === "ledger" ? cx + 6 : cx}" y="${ornament === "ledger" ? 64 : 68}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="16" font-weight="bold" fill="${labelFill}">${kmTitle}</text>
    <text x="${ornament === "ledger" ? cx + 6 : cx}" y="${ornament === "ledger" ? 84 : 96}" text-anchor="middle" font-family="Georgia, serif" font-size="11" font-weight="bold" fill="${labelFill}" opacity="0.92">${subTitle}</text>
    <text x="${cx}" y="${h - 36}" text-anchor="middle" font-family="Georgia, serif" font-size="10" fill="${textColor}" opacity="0.82">${author}</text>
    <text x="${cx}" y="${h - 20}" text-anchor="middle" font-family="Georgia, serif" font-size="10" fill="${accent}">${year}</text>

    <!-- Spine -->
    <rect x="${cw}" y="0" width="${sw}" height="${h}" fill="${spineBg}"/>
    <rect x="${cw}" y="0" width="5" height="${h}" fill="rgba(0,0,0,0.34)"/>
    <rect x="${w - 5}" y="0" width="5" height="${h}" fill="rgba(0,0,0,0.3)"/>
    <!-- Raised spine rib bands -->
    <rect x="${cw + 4}" y="22" width="${sw - 8}" height="4" fill="${accent}" opacity="0.72"/>
    <rect x="${cw + 4}" y="58" width="${sw - 8}" height="3" fill="${accent}" opacity="0.65"/>
    <rect x="${cw + 4}" y="${h - 62}" width="${sw - 8}" height="3" fill="${accent}" opacity="0.65"/>
    <rect x="${cw + 4}" y="${h - 28}" width="${sw - 8}" height="4" fill="${accent}" opacity="0.72"/>
    <rect x="${cw + 9}" y="72" width="${sw - 18}" height="106" fill="rgba(0,0,0,0.18)" stroke="${accent}" stroke-width="1" opacity="0.7"/>
    <text x="${sx}" y="125" text-anchor="middle" transform="rotate(90 ${sx} 125)" font-family="Georgia, serif" font-size="11" font-weight="bold" fill="${textColor}">${subTitle}</text>
    <text x="${sx}" y="${h - 38}" text-anchor="middle" font-family="Georgia, serif" font-size="10" fill="${accent}">${year}</text>
  </svg>`;
}

const KHMER_BOOK_SPECS = [
  {
    coverBg: "#5d1c1e",
    spineBg: "#431315",
    accent: "#d6b25e",
    textColor: "#f2e2b6",
    kmTitle: "វចនានុក្រមខ្មែរ",
    subTitle: "DICTIONNAIRE KHMER",
    author: "សម្ដេច ជួន ណាត",
    year: "1967",
    ornament: "frame",
  },
  {
    coverBg: "#74211b",
    spineBg: "#521511",
    accent: "#e2be68",
    textColor: "#f7e8c0",
    kmTitle: "រឿងរាមកេរ្តិ៍",
    subTitle: "REAMKER",
    author: "វិទ្យាស្ថានពុទ្ធសាសនបណ្ឌិត្យ",
    year: "1959",
    ornament: "frame",
  },
  {
    coverBg: "#254534",
    spineBg: "#183024",
    accent: "#d8bc78",
    textColor: "#f0e6cc",
    kmTitle: "រឿងទុំទាវ",
    subTitle: "TUM TEAV",
    author: "ភិក្ខុ សោម",
    year: "1962",
    ornament: "frame",
  },
  {
    coverBg: "#1e3252",
    spineBg: "#13223b",
    accent: "#d4b464",
    textColor: "#ebe2cc",
    kmTitle: "ប្រវត្តិសាស្ត្រខ្មែរ",
    subTitle: "HISTOIRE DU CAMBODGE",
    author: "PHNOM PENH",
    year: "1969",
    ornament: "bands",
  },
  {
    coverBg: "#8a5a1c",
    spineBg: "#623d10",
    accent: "#f0d27a",
    textColor: "#fff0c8",
    kmTitle: "ព្រះត្រៃបិដក",
    subTitle: "TRIPITAKA KHMER",
    author: "សុត្តន្តបិដក",
    year: "1954",
    ornament: "frame",
  },
  {
    coverBg: "#4c1c28",
    spineBg: "#33111a",
    accent: "#d7b362",
    textColor: "#f4e6c4",
    kmTitle: "ព្រះធម្មបទ",
    subTitle: "DHAMMAPADA",
    author: "ពុទ្ធសាសនបណ្ឌិត្យ",
    year: "1964",
    ornament: "frame",
  },
  {
    coverBg: "#3a452b",
    spineBg: "#262e1c",
    accent: "#cbb37c",
    textColor: "#ece3cc",
    kmTitle: "ឱសថបុរាណខ្មែរ",
    subTitle: "HERBIER KHMER",
    author: "KAMPONG SPEU",
    year: "1971",
    ornament: "ledger",
  },
  {
    coverBg: "#4a3222",
    spineBg: "#312015",
    accent: "#b58b4e",
    textColor: "#eadcc0",
    kmTitle: "បញ្ជីបំណុលភូមិ",
    subTitle: "LEDGER 1992–1998",
    author: "សៀវភៅកត់ត្រា",
    year: "1998",
    ornament: "ledger",
  },
  {
    coverBg: "#2b3e4f",
    spineBg: "#1c2a37",
    accent: "#c8b282",
    textColor: "#eae1ce",
    kmTitle: "បញ្ជីប្រចាំភូមិ",
    subTitle: "REGISTRE COMMUNAL",
    author: "កំពង់ស្ពឺ",
    year: "1994",
    ornament: "ledger",
  },
  {
    coverBg: "#7b5c34",
    spineBg: "#574023",
    accent: "#e3cca0",
    textColor: "#f7ecd6",
    kmTitle: "វេយ្យាករណ៍ខ្មែរ",
    subTitle: "GRAMMAIRE KHMERE",
    author: "ក្រសួងអប់រំ",
    year: "1968",
    ornament: "bands",
  },
  {
    coverBg: "#472c48",
    spineBg: "#311c32",
    accent: "#d8ba76",
    textColor: "#f0e5ce",
    kmTitle: "អក្សរសិល្ប៍ខ្មែរ",
    subTitle: "LITTERATURE KHMERE",
    author: "PHNOM PENH",
    year: "1965",
    ornament: "frame",
  },
  {
    coverBg: "#2c2e33",
    spineBg: "#1b1d21",
    accent: "#d5b262",
    textColor: "#eee4cc",
    kmTitle: "សិល្បៈអង្គរ",
    subTitle: "ART D'ANGKOR",
    author: "ECOLE DES ARTS",
    year: "1961",
    ornament: "frame",
  },
  {
    coverBg: "#29463f",
    spineBg: "#192f2a",
    accent: "#c9b582",
    textColor: "#e6dfd0",
    kmTitle: "បញ្ជីអ្នកជំងឺ",
    subTitle: "REGISTRE MEDICAL",
    author: "មន្ទីរពេទ្យស្រុក",
    year: "1989",
    ornament: "ledger",
  },
  {
    coverBg: "#5e221e",
    spineBg: "#411613",
    accent: "#d8b468",
    textColor: "#f1e3c4",
    kmTitle: "ឱសថវិទ្យា",
    subTitle: "PHARMACOPEE",
    author: "FACULTE PHNOM PENH",
    year: "1972",
    ornament: "bands",
  },
  {
    coverBg: "#6a5238",
    spineBg: "#4b3825",
    accent: "#e0c794",
    textColor: "#f4ead4",
    kmTitle: "ច្បាប់ក្រមង៉ុយ",
    subTitle: "CHBAB KRAM NGOY",
    author: "ក្រម ង៉ុយ",
    year: "1963",
    ornament: "frame",
  },
  {
    coverBg: "#223b42",
    spineBg: "#16282e",
    accent: "#ceb378",
    textColor: "#ece4d0",
    kmTitle: "កំណត់ត្រាប្រចាំថ្ងៃ",
    subTitle: "JOURNAL DE NOTES",
    author: "PHNOM PENH",
    year: "1996",
    ornament: "ledger",
  },
];

/** Builds all 3 book atlases + page edges texture (100% real covers & spines, ZERO Thai!). */
async function buildBookTextures() {
  // 1. khmer_books_atlas.webp (1024×1024, 4×4 cells of 256×256)
  const khComps = [];
  for (let i = 0; i < 16; i++) {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const svgBuf = Buffer.from(renderBookCellSvg(KHMER_BOOK_SPECS[i]));
    const cellPng = await sharp(svgBuf).png().toBuffer();
    khComps.push({ input: cellPng, left: col * 256, top: row * 256 });
  }
  await sharp({
    create: {
      width: 1024,
      height: 1024,
      channels: 4,
      background: { r: 28, g: 22, b: 18, alpha: 1 },
    },
  })
    .composite(khComps)
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "khmer_books_atlas.webp"));

  // 2. real_books_atlas_a.webp (1024×1024 from T_studio_print_books_a_BC.png with Thai cell (2,2) replaced!)
  const replacementCell = await sharp(Buffer.from(renderBookCellSvg(KHMER_BOOK_SPECS[0])))
    .png()
    .toBuffer();
  await sharp(path.join(STUDIO_TEX, "T_studio_print_books_a_BC.png"))
    .resize(1024, 1024)
    .composite([{ input: replacementCell, left: 2 * 256, top: 2 * 256 }])
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "real_books_atlas_a.webp"));

  // 3. real_books_atlas_b.webp (1024×1024 from T_studio_print_books_b_BC.png)
  await sharp(path.join(STUDIO_TEX, "T_studio_print_books_b_BC.png"))
    .resize(1024, 1024)
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "real_books_atlas_b.webp"));

  // 4. real_book_pages.webp (256×256 finely ruled warm yellowed book page-block edge)
  let lines = "";
  for (let y = 0; y < 256; y += 3) {
    const shade = 192 + ((y * 17) % 34);
    const r = Math.min(238, shade + 14);
    const g = Math.min(226, shade + 4);
    const b = Math.max(148, shade - 22);
    lines += `<rect x="0" y="${y}" width="256" height="2" fill="rgb(${r},${g},${b})"/>`;
    lines += `<rect x="0" y="${y + 2}" width="256" height="1" fill="rgba(96,76,48,0.34)"/>`;
  }
  const pagesSvg = Buffer.from(`<svg width="256" height="256" xmlns="http://www.w3.org/2000/svg">
    <rect width="256" height="256" fill="#d8c8a2"/>
    ${lines}
    <rect x="0" y="0" width="256" height="16" fill="rgba(78,58,34,0.28)"/>
    <rect x="0" y="240" width="256" height="16" fill="rgba(78,58,34,0.28)"/>
  </svg>`);
  await sharp(pagesSvg)
    .webp({ quality: 86, effort: 5 })
    .toFile(path.join(OUT_DIR, "real_book_pages.webp"));
}

/** Builds clean glazed Cambodian Martaban stoneware water jar (`peang`) albedo + normal map. */
async function buildPeangJarTextures() {
  const S = 512;
  const bc = Buffer.alloc(S * S * 4);
  const nrm = Buffer.alloc(S * S * 4);
  const height = new Float32Array(S * S);

  // Deterministic pseudo-noise
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  const vnoise = (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash(ix, iy);
    const b = hash(ix + 1, iy);
    const c = hash(ix, iy + 1);
    const d = hash(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  const fbm = (x, y) =>
    vnoise(x, y) * 0.55 +
    vnoise(x * 2.1 + 7.3, y * 2.1 + 3.1) * 0.28 +
    vnoise(x * 4.3 + 19.1, y * 4.3 + 11.7) * 0.17;

  // Remember: V=0 bottom of jar, V=1 top rim (glTF/Babylon lathe maps v=0 at y=0, v=1 at rim)
  // In image coordinates: py=0 is top (rim, v=1), py=S-1 is bottom (foot, v=0)
  for (let py = 0; py < S; py++) {
    const v = 1 - py / (S - 1);
    for (let px = 0; px < S; px++) {
      const u = px / S;
      const ang = u * Math.PI * 2;
      // Seamless horizontal wrapping via cos/sin coordinates
      const cx = Math.cos(ang) * 2.6 + 5.0;
      const cy = Math.sin(ang) * 2.6 + 5.0;
      const mottle = fbm(cx + v * 0.8, cy + v * 4.2);
      const fine = fbm(cx * 3.8, cy * 3.8 + v * 14.0);
      const wheelRing = Math.sin(v * Math.PI * 72 + mottle * 1.4) * 0.5 + 0.5;

      // Kiln-fired Khmer chestnut/mahogany glaze:
      // Un-glazed warm terracotta foot (v < 0.14), glossy rich dark brown belly, warm amber shoulder glaze drips (v = 0.62..0.86)
      const dripWave =
        0.58 +
        0.09 * Math.sin(ang * 7 + 0.5) +
        0.05 * Math.sin(ang * 13 + 2.1) +
        0.03 * Math.sin(ang * 23);
      const shoulderGlaze = Math.max(0, Math.min(1, (v - dripWave) / 0.12));
      const footRaw = Math.max(0, Math.min(1, (0.15 - v) / 0.1));

      // Subtle decorative incised horizontal shoulder bands at v = 0.68 and v = 0.78
      const band1 = Math.exp(-Math.pow((v - 0.685) / 0.014, 2));
      const band2 = Math.exp(-Math.pow((v - 0.775) / 0.011, 2));
      const waveRelief =
        Math.exp(-Math.pow((v - (0.73 + 0.016 * Math.sin(ang * 18))) / 0.008, 2)) * 0.75;
      const relief = Math.min(1, band1 + band2 + waveRelief);

      // Base stoneware dark chestnut glaze
      let r = 68 + mottle * 28 + fine * 10 - wheelRing * 4;
      let g = 41 + mottle * 18 + fine * 7 - wheelRing * 3;
      let b = 25 + mottle * 11 + fine * 4 - wheelRing * 2;

      // Warmer honey-ochre kiln shoulder glaze & relief highlight
      r = r * (1 - shoulderGlaze * 0.42) + (122 + mottle * 24) * (shoulderGlaze * 0.42);
      g = g * (1 - shoulderGlaze * 0.42) + (78 + mottle * 18) * (shoulderGlaze * 0.42);
      b = b * (1 - shoulderGlaze * 0.42) + (40 + mottle * 10) * (shoulderGlaze * 0.42);

      // Relief ridges slightly lighter golden-brown where glaze thins
      r += relief * 26;
      g += relief * 18;
      b += relief * 8;

      // Unglazed matte terracotta foot rim
      r = r * (1 - footRaw * 0.65) + (116 + fine * 18) * (footRaw * 0.65);
      g = g * (1 - footRaw * 0.65) + (76 + fine * 14) * (footRaw * 0.65);
      b = b * (1 - footRaw * 0.65) + (52 + fine * 10) * (footRaw * 0.65);

      // Rim lip dark glaze accent
      if (v > 0.92) {
        const rimT = (v - 0.92) / 0.08;
        r *= 1 - rimT * 0.25;
        g *= 1 - rimT * 0.25;
        b *= 1 - rimT * 0.25;
      }

      const idx = (py * S + px) * 4;
      bc[idx] = Math.max(0, Math.min(255, Math.round(r)));
      bc[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      bc[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      bc[idx + 3] = 255;

      height[py * S + px] = relief * 0.72 + wheelRing * 0.14 + fine * 0.14;
    }
  }

  // Sobel normal map from heightfield
  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const xm = (px - 1 + S) % S;
      const xp = (px + 1) % S;
      const ym = Math.max(0, py - 1);
      const yp = Math.min(S - 1, py + 1);
      const dx = (height[py * S + xp] - height[py * S + xm]) * 2.4;
      const dy = (height[yp * S + px] - height[ym * S + px]) * 2.4;
      let nx = -dx;
      let ny = dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (py * S + px) * 4;
      nrm[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nrm[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nrm[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nrm[idx + 3] = 255;
    }
  }

  await sharp(bc, { raw: { width: S, height: S, channels: 4 } })
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "peang_glaze_bc.webp"));
  await sharp(nrm, { raw: { width: S, height: S, channels: 4 } })
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "peang_glaze_n.webp"));
}

/** Builds photorealistic botanical pink Khmer lotus petal (`ផ្កាឈូក`) albedo + normal map. */
async function buildLotusPetalTextures() {
  const S = 512;
  const bc = Buffer.alloc(S * S * 4);
  const nrm = Buffer.alloc(S * S * 4);
  const height = new Float32Array(S * S);

  for (let py = 0; py < S; py++) {
    // py=0 => tip of petal (v=1), py=S-1 => base of petal (v=0)
    const v = 1 - py / (S - 1);
    for (let px = 0; px < S; px++) {
      const u = px / (S - 1);
      const s = u * 2 - 1; // -1..+1 across petal width

      // Converging longitudinal botanical veins (fan out from base, converge cleanly to pointed tip)
      const fanFreq = 15.0;
      const veinPhase = s * (1.0 - 0.25 * Math.pow(v, 1.3)) * fanFreq * Math.PI;
      const primaryVein = Math.pow(Math.max(0, Math.cos(veinPhase)), 8);
      const subVein = Math.pow(Math.max(0, Math.cos(veinPhase * 2.0 + 0.4)), 6) * 0.4;
      const centerMidrib = Math.exp(-Math.pow(s / 0.08, 2)) * (1 - v * 0.55);
      const vein = Math.min(1, primaryVein * 0.65 + subVein + centerMidrib * 0.45);

      // Authentic Nelumbo nucifera color gradient:
      // Base (v=0..0.18): pale celadon/cream-green
      // Mid (v=0.18..0.62): luminous warm ivory-blush pink
      // Upper/Tip (v=0.62..1.0): rich velvety rose-magenta pink, deeper along margin & tip
      const edgeBlush = Math.pow(Math.abs(s), 1.6) * 0.22;
      const tPink = Math.max(0, Math.min(1, (v - 0.12) / 0.88 + edgeBlush * v));

      let r, g, b;
      if (v < 0.2) {
        const t = v / 0.2;
        r = 188 + t * 54;
        g = 198 + t * 24;
        b = 148 + t * 68;
      } else if (v < 0.6) {
        const t = (v - 0.2) / 0.4;
        r = 242 - t * 6;
        g = 222 - t * 56;
        b = 216 - t * 24;
      } else {
        const t = (v - 0.6) / 0.4;
        r = 236 - t * 34;
        g = 166 - t * 92;
        b = 192 - t * 60;
      }

      // Deeper rose-crimson veins & delicate margin tint
      r += vein * (tPink * -14 + (1 - tPink) * -8);
      g -= vein * (14 + tPink * 22);
      b -= vein * (8 + tPink * 12);

      // Subtle petal translucency sheen near center
      const sheen = (1 - Math.abs(s)) * Math.sin(v * Math.PI) * 8;
      r += sheen;
      g += sheen * 0.85;
      b += sheen * 0.9;

      const idx = (py * S + px) * 4;
      bc[idx] = Math.max(0, Math.min(255, Math.round(r)));
      bc[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      bc[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      bc[idx + 3] = 255;

      height[py * S + px] = vein * 0.75 + Math.cos(s * Math.PI * 0.5) * 0.25;
    }
  }

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      const xm = Math.max(0, px - 1);
      const xp = Math.min(S - 1, px + 1);
      const ym = Math.max(0, py - 1);
      const yp = Math.min(S - 1, py + 1);
      const dx = (height[py * S + xp] - height[py * S + xm]) * 1.9;
      const dy = (height[yp * S + px] - height[ym * S + px]) * 1.9;
      let nx = -dx;
      let ny = dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (py * S + px) * 4;
      nrm[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nrm[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nrm[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nrm[idx + 3] = 255;
    }
  }

  await sharp(bc, { raw: { width: S, height: S, channels: 4 } })
    .webp({ quality: 90, effort: 5 })
    .toFile(path.join(OUT_DIR, "lotus_petal_bc.webp"));
  await sharp(nrm, { raw: { width: S, height: S, channels: 4 } })
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "lotus_petal_n.webp"));
}

/** Builds clean vintage speckled enamelware pot albedo (replaces garish spiky red-flame pot_enamel_01). */
async function buildCleanEnamelPotTexture() {
  const S = 512;
  const buf = Buffer.alloc(S * S * 4);
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return s - Math.floor(s);
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n1 = hash(Math.floor(x / 3), Math.floor(y / 3));
      const n2 = hash(x * 0.7, y * 0.7);
      // Classic vintage dark cobalt-slate / deep brown speckled household enamelware
      let r = 44 + n1 * 12 + n2 * 5;
      let g = 46 + n1 * 12 + n2 * 5;
      let b = 56 + n1 * 14 + n2 * 6;
      // Subtle tiny enamel white speckles (authentic speckled enamel pot look, zero flames!)
      if (n2 > 0.992) {
        r += 72;
        g += 72;
        b += 74;
      }
      const idx = (y * S + x) * 4;
      buf[idx] = Math.min(255, Math.round(r));
      buf[idx + 1] = Math.min(255, Math.round(g));
      buf[idx + 2] = Math.min(255, Math.round(b));
      buf[idx + 3] = 255;
    }
  }
  await sharp(buf, { raw: { width: S, height: S, channels: 4 } })
    .webp({ quality: 86, effort: 5 })
    .toFile(path.join(OUT_DIR, "enamel_pot_clean.webp"));
}

/** Builds classic Cambodian red-and-cream woven cotton checkered krama fabric texture. */
async function buildKramaCheckTexture() {
  const S = 512;
  const buf = Buffer.alloc(S * S * 4);
  const cell = 16;
  for (let y = 0; y < S; y++) {
    const ry = Math.floor(y / cell) % 2;
    const wy = y % 2;
    for (let x = 0; x < S; x++) {
      const rx = Math.floor(x / cell) % 2;
      const wx = x % 2;
      // Plain cotton warp/weft interlock shading
      const warpRed = rx === 0;
      const weftRed = ry === 0;
      const isWarp = (wx + wy) % 2 === 0;
      const threadRed = isWarp ? warpRed : weftRed;
      const weaveShade = 0.92 + 0.08 * Math.sin((isWarp ? y : x) * 1.4);
      // Crimson red vs warm unbleached cotton cream
      let r, g, b;
      if (warpRed && weftRed) {
        r = 138 * weaveShade;
        g = 28 * weaveShade;
        b = 26 * weaveShade;
      } else if (!warpRed && !weftRed) {
        r = 224 * weaveShade;
        g = 212 * weaveShade;
        b = 188 * weaveShade;
      } else if (threadRed) {
        r = 156 * weaveShade;
        g = 46 * weaveShade;
        b = 42 * weaveShade;
      } else {
        r = 202 * weaveShade;
        g = 182 * weaveShade;
        b = 160 * weaveShade;
      }
      const idx = (y * S + x) * 4;
      buf[idx] = Math.round(r);
      buf[idx + 1] = Math.round(g);
      buf[idx + 2] = Math.round(b);
      buf[idx + 3] = 255;
    }
  }
  await sharp(buf, { raw: { width: S, height: S, channels: 4 } })
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "krama_check_red.webp"));
}

/**
 * Builds two authentic letterpress rag-paper Cambodian pharmacy / clinic bottle labels:
 *  - `clinic_apothecary_a.webp`: ឱសថស្ថានភ្នំពេញ PPM (Alcool Camphré 90° · ២៥០ ម.ល.)
 *  - `clinic_apothecary_b.webp`: ឱសថបុរាណ គ្រូខ្មែរ (Sirop Tonique Herbal · ១៥០ ម.ល.)
 * Rendered in headless Chrome + real Poly Haven rag-paper tooth, ink soak, and organic patina.
 */
async function buildClinicApothecaryLabels() {
  const labelAHtml =
    `<div style="position:relative;width:512px;height:256px;overflow:hidden;display:flex;background:linear-gradient(155deg,#e5dcc4,#d8ccb0 65%,#cbbca0);color:#201812">` +
    kbachBorderSvg({
      width: 512,
      height: 256,
      color: "#861b16",
      accentColor: "#2e241c",
      style: "pharmacy",
      inset: 8,
      opacity: 0.86,
    }) +
    // Left apothecary side panel (usage + ministry seal)
    `<div style="width:108px;height:100%;padding:18px 8px 18px 16px;display:flex;flex-direction:column;justify-content:space-between;border-right:0.9px solid rgba(134,27,22,0.34);font-family:${FONT_BODY};font-size:7.2px;line-height:1.42;letter-spacing:0">` +
    `<div>` +
    `<div style="font-weight:700;color:#861b16;margin-bottom:2px">ប្រើខាងក្រៅប៉ុណ្ណោះ</div>` +
    `<div style="opacity:0.84">ហាមទទួលទាន។ រក្សាទុកឱ្យឆ្ងាយពីភ្លើង និងកុមារ។</div>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:4px">` +
    ministrySealSvg({ regNo: "PPM-89", color: "#761c18", size: 32, label: "ឱសថ" }) +
    `<span style="font-family:Menlo,monospace;font-size:6.5px;opacity:0.75">250 ml · 90°</span>` +
    `</div>` +
    `</div>` +
    // Center letterpress hero panel
    `<div style="flex:1;padding:16px 14px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center">` +
    `<div style="display:flex;align-items:center;gap:8px;border-bottom:1.2px solid #861b16;padding-bottom:5px;width:100%;justify-content:center">` +
    `<svg width="20" height="20" viewBox="0 0 24 24"><rect x="9.5" y="3" width="5" height="18" rx="0.8" fill="#861b16"/><rect x="3" y="9.5" width="18" height="5" rx="0.8" fill="#861b16"/></svg>` +
    `<span style="font-family:${FONT_HERITAGE};font-size:17px;line-height:1.35;letter-spacing:0;color:#861b16">ឱសថស្ថានភ្នំពេញ PPM</span>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:3px">` +
    `<div style="font-family:${FONT_DISPLAY};font-size:25px;line-height:1.3;letter-spacing:0;color:#1d1612">អាល់កុលកំបោរ ៩០°</div>` +
    `<div style="font-family:Georgia,serif;font-size:15px;font-weight:700;letter-spacing:1.6px;color:#342820">ALCOOL CAMPHRÉ</div>` +
    `<div style="font-family:${FONT_BODY};font-size:9.5px;line-height:1.38;letter-spacing:0;color:#5a221c">ប្រើខាងក្រៅ • លាងរបួស និងសម្លាប់មេរោគ • ២៥០ ម.ល.</div>` +
    `</div>` +
    `<div style="display:flex;align-items:center;justify-content:space-between;width:100%;border-top:0.8px solid rgba(134,27,22,0.42);padding-top:5px">` +
    lotStampHtml({
      lot: "១៩៨៩-A",
      exp: "1999",
      color: "#761915",
      bg: "rgba(218,206,180,0.45)",
      rotate: -2.2,
      compact: true,
    }) +
    `<span style="font-family:${FONT_BODY};font-size:8.5px;color:#3e2f24;letter-spacing:0">ភ្នំពេញ • កម្ពុជា</span>` +
    `</div>` +
    `</div>` +
    // Right barcode & formula strip
    `<div style="width:104px;height:100%;padding:18px 16px 18px 8px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;border-left:0.9px solid rgba(134,27,22,0.34);font-family:${FONT_BODY};font-size:6.8px;line-height:1.38;letter-spacing:0">` +
    `<div style="text-align:center">` +
    `<div style="font-weight:700;color:#861b16">រូបមន្តឱសថ</div>` +
    `<div style="opacity:0.82">អាល់កុល ៩០°<br/>កំបោរស ១០%<br/>ទឹកបរិសុទ្ធ</div>` +
    `</div>` +
    ean13Svg(cambodiaEan13("884202000250"), {
      width: 78,
      height: 32,
      fg: "#1c1612",
      bg: "#e6dec8",
      border: true,
    }) +
    `<div style="font-family:Menlo,monospace;font-size:6.2px;opacity:0.76">PHARMACIE PPM</div>` +
    `</div>` +
    `</div>`;

  const herbThumb = motifImgHtml("herbal_lemongrass.png", {
    optional: true,
    frame: "oval",
    blendMode: "multiply",
    opacity: 0.78,
    filter: "sepia(0.32) contrast(1.04) saturate(0.84)",
    borderColor: "rgba(28,74,54,0.7)",
    borderWidth: 1.1,
    style: "width:68px;height:52px;flex-shrink:0;",
  });

  const labelBHtml =
    `<div style="position:relative;width:512px;height:256px;overflow:hidden;display:flex;background:linear-gradient(155deg,#e2dac0,#d5cbb0 65%,#c6ba9c);color:#1c201a">` +
    kbachBorderSvg({
      width: 512,
      height: 256,
      color: "#1c4a36",
      accentColor: "#8a6828",
      style: "classic",
      inset: 8,
      opacity: 0.86,
    }) +
    // Left herbal directions & seal
    `<div style="width:108px;height:100%;padding:18px 8px 18px 16px;display:flex;flex-direction:column;justify-content:space-between;border-right:0.9px solid rgba(28,74,54,0.34);font-family:${FONT_BODY};font-size:7px;line-height:1.4;letter-spacing:0">` +
    `<div>` +
    `<div style="font-weight:700;color:#1c4a36;margin-bottom:2px">គ្រឿងផ្សំធម្មជាតិ</div>` +
    `<div style="opacity:0.84">ឫសឈើបុរាណខ្មែរ ស្លឹកគ្រៃ ខ្ញី និងទឹកឃ្មុំព្រៃ។</div>` +
    `</div>` +
    `<div style="display:flex;flex-direction:column;align-items:center;gap:3px">` +
    ministrySealSvg({ regNo: "KSP-89", color: "#1c4a36", size: 30, label: "គ្រូខ្មែរ" }) +
    `<span style="font-family:Menlo,monospace;font-size:6.4px;opacity:0.75">150 ml</span>` +
    `</div>` +
    `</div>` +
    // Center traditional apothecary panel
    `<div style="flex:1;padding:15px 12px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center">` +
    `<div style="font-family:${FONT_HERITAGE};font-size:16px;line-height:1.34;letter-spacing:0;color:#1c4a36;border-bottom:1.1px solid #1c4a36;padding-bottom:4px;width:100%">ឱសថបុរាណ គ្រូខ្មែរ</div>` +
    `<div style="display:flex;align-items:center;justify-content:center;gap:10px;width:100%">` +
    herbThumb +
    `<div style="display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:2px">` +
    `<div style="font-family:${FONT_DISPLAY};font-size:21px;line-height:1.3;letter-spacing:0;color:#18241d">ទឹកថ្នាំបំប៉នរុក្ខជាតិ</div>` +
    `<div style="font-family:Georgia,serif;font-size:12.5px;font-weight:700;letter-spacing:1.2px;color:#284836">SIROP TONIQUE</div>` +
    `<div style="font-family:${FONT_BODY};font-size:8.5px;line-height:1.35;letter-spacing:0;color:#4a3c2c">មន្ទីរពេទ្យស្រុក • ១៥០ ម.ល.</div>` +
    `</div>` +
    `</div>` +
    // Handwritten prescription dose line in Freehand script
    `<div style="display:flex;align-items:center;justify-content:space-between;width:100%;border-top:0.8px solid rgba(28,74,54,0.38);padding-top:4px">` +
    `<span style="font-family:${FONT_HAND};font-size:12px;color:#2a221c;transform:rotate(-0.8deg)">ពិសា ១ ស្លាបព្រា × ២ ដង/ថ្ងៃ</span>` +
    `<span style="font-family:${FONT_BODY};font-size:8px;color:#1c4a36;letter-spacing:0">កំពង់ស្ពឺ • កម្ពុជា</span>` +
    `</div>` +
    `</div>` +
    // Right lot & barcode
    `<div style="width:104px;height:100%;padding:18px 16px 18px 8px;display:flex;flex-direction:column;align-items:center;justify-content:space-between;border-left:0.9px solid rgba(28,74,54,0.34)">` +
    lotStampHtml({
      lot: "៨៩-04",
      exp: "1998",
      color: "#1c4a36",
      bg: "rgba(216,210,186,0.45)",
      rotate: 1.8,
      compact: true,
    }) +
    ean13Svg(cambodiaEan13("884202100150"), {
      width: 78,
      height: 32,
      fg: "#181612",
      bg: "#e5dec8",
      border: true,
    }) +
    `<div style="font-family:${FONT_BODY};font-size:6.8px;color:#2d4638;text-align:center;letter-spacing:0">រូបមន្តបុរាណខ្មែរ</div>` +
    `</div>` +
    `</div>`;

  await buildPackagingBatch([
    {
      id: "clinic_apothecary_a",
      width: 512,
      height: 256,
      substrate: "matte_paper",
      wear: 0.56,
      misregister: 0.5,
      outPath: path.join(OUT_DIR, "clinic_apothecary_a.webp"),
      html: labelAHtml,
    },
    {
      id: "clinic_apothecary_b",
      width: 512,
      height: 256,
      substrate: "matte_paper",
      wear: 0.58,
      misregister: 0.5,
      outPath: path.join(OUT_DIR, "clinic_apothecary_b.webp"),
      html: labelBHtml,
    },
  ]);
}

/**
 * Rebuilds ONLY the upgraded calendars (`cambodia_real_calendar.webp`,
 * `cambodia_calendar_ep3_torn.webp`) and apothecary bottle labels
 * (`clinic_apothecary_a.webp`, `clinic_apothecary_b.webp`).
 *
 * CRITICAL COORDINATION GUARD: NEVER touches `cambodia_calendar_noodle.webp`
 * (exclusively owned by `tools/build-puzzle-props-textures.mjs`), nor existing
 * book atlases, peang glaze, lotus petals, enamel pot, or krama textures.
 */
export async function buildCalendarsAndApothecaryLabels() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const calStd = await renderCambodianCalendarBuffer("standard");
  await writeWebp(path.join(OUT_DIR, "cambodia_real_calendar.webp"), calStd, { quality: 88 });

  const calEp3 = await renderCambodianCalendarBuffer("ep3_torn");
  await writeWebp(path.join(OUT_DIR, "cambodia_calendar_ep3_torn.webp"), calEp3, { quality: 88 });

  await buildClinicApothecaryLabels();

  console.log(
    "Built realistic calendars & apothecary labels: cambodia_real_calendar, cambodia_calendar_ep3_torn, clinic_apothecary_a, clinic_apothecary_b (cambodia_calendar_noodle untouched).",
  );
  return { calStd };
}

export async function buildAllRealisticPropTextures(opts = {}) {
  const { includeStaticAssets = false } = opts;
  const { calStd } = await buildCalendarsAndApothecaryLabels();

  // Only regenerate static book/peang/lotus/enamel/krama assets when explicitly requested
  // or if missing on disk, keeping existing curated static textures untouched by default.
  const staticChecks = [
    ["khmer_books_atlas.webp", buildBookTextures],
    ["peang_glaze_bc.webp", buildPeangJarTextures],
    ["lotus_petal_bc.webp", buildLotusPetalTextures],
    ["enamel_pot_clean.webp", buildCleanEnamelPotTexture],
    ["krama_check_red.webp", buildKramaCheckTexture],
  ];
  for (const [marker, fn] of staticChecks) {
    if (includeStaticAssets || !fs.existsSync(path.join(OUT_DIR, marker))) {
      await fn();
    }
  }

  return { calStd };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const includeStaticAssets = process.argv.includes("--all");
  buildAllRealisticPropTextures({ includeStaticAssets }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
