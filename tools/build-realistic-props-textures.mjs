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
 * Generates an authentic 768×1024 May 1998 Cambodian wall calendar (`ប្រតិទិន ឆ្នាំ ១៩៩៨ · ព.ស. ២៥៤២`).
 * May 1, 1998 was a Friday — dates, weekdays, and Buddhist holy days (ថ្ងៃសីល) are historically accurate.
 *
 * @param {"standard" | "noodle" | "ep3_torn"} variant
 */
export async function renderCambodianCalendarBuffer(variant = "standard") {
  const W = 768;
  const H = 1024;

  // Real golden-hour Angkor Wat sunrise photo for the top 34% header panel
  const photoW = W - 56;
  const photoH = 310;
  const angkorPhoto = await sharp(path.join(VILLAGE_RAW, "angkor_wat_sunrise.jpg"))
    .resize(photoW, photoH, { fit: "cover", position: "center" })
    .modulate({
      brightness: variant === "ep3_torn" ? 0.82 : 0.96,
      saturation: variant === "ep3_torn" ? 0.65 : 0.94,
    })
    .png()
    .toBuffer();

  // Build exact May 1998 calendar cells (May 1, 1998 = Friday, column index 5 in Sun..Sat)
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

  const gx = 32;
  const gy = 486;
  const gw = W - 64;
  const cw = gw / 7;
  const ch = 76;

  let gridSvg = "";

  // Weekday header bar
  gridSvg += `<rect x="${gx}" y="${gy - 52}" width="${gw}" height="52" fill="#8d1b16" rx="3"/>`;
  for (let c = 0; c < 7; c++) {
    const [km, en, isSun] = daysHeader[c];
    const cx = gx + c * cw + cw / 2;
    const fill = isSun ? "#ffe28a" : "#fbf0d4";
    gridSvg += `<text x="${cx.toFixed(1)}" y="${gy - 27}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="16" font-weight="bold" fill="${fill}">${km}</text>`;
    gridSvg += `<text x="${cx.toFixed(1)}" y="${gy - 9}" text-anchor="middle" font-family="Georgia, serif" font-size="12" font-weight="bold" fill="${isSun ? "#ffd66b" : "#ebd8b2"}">${en}</text>`;
    if (c > 0) {
      gridSvg += `<line x1="${(gx + c * cw).toFixed(1)}" y1="${gy - 52}" x2="${(gx + c * cw).toFixed(1)}" y2="${gy + ch * 6}" stroke="rgba(76,48,30,0.38)" stroke-width="1.5"/>`;
    }
  }

  // Outer grid border & horizontal row lines
  gridSvg += `<rect x="${gx}" y="${gy}" width="${gw}" height="${ch * 6}" fill="rgba(255,250,236,0.55)" stroke="#6d3e24" stroke-width="2"/>`;
  for (let r = 1; r < 6; r++) {
    gridSvg += `<line x1="${gx}" y1="${gy + r * ch}" x2="${gx + gw}" y2="${gy + r * ch}" stroke="rgba(76,48,30,0.36)" stroke-width="1.5"/>`;
  }

  // Populate days 1..31 (May 1 = col 5, row 0; May 31 = col 0, row 5)
  const ep3Marked = new Set([1, 5, 7, 10]);
  for (let day = 1; day <= 31; day++) {
    const idx = 5 + (day - 1);
    const r = Math.floor(idx / 7);
    const c = idx % 7;
    const x = gx + c * cw;
    const y = gy + r * ch;
    const cx = x + cw / 2;
    const isRed = c === 0 || holyDays.has(day);
    const numColor = isRed ? "#a31814" : "#221a14";

    if (day === 10) {
      gridSvg += `<rect x="${x + 2}" y="${y + 2}" width="${cw - 4}" height="${ch - 4}" fill="rgba(182,36,24,0.08)"/>`;
    }
    // Big crisp Gregorian numeral (top-left/center) + Khmer numeral (top-right)
    gridSvg += `<text x="${(x + 14).toFixed(1)}" y="${(y + 40).toFixed(1)}" font-family="Georgia, serif" font-size="32" font-weight="bold" fill="${numColor}">${day}</text>`;
    gridSvg += `<text x="${(x + cw - 10).toFixed(1)}" y="${(y + 27).toFixed(1)}" text-anchor="end" font-family="Khmer Sangam MN, Khmer MN" font-size="16" font-weight="bold" fill="${isRed ? "#9e1c16" : "#5a4636"}">${toKhmerDigits(day)}</text>`;
    // Authentic lunar calendar line
    gridSvg += `<text x="${cx.toFixed(1)}" y="${(y + 63).toFixed(1)}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="12" fill="${holyDays.has(day) ? "#a61e18" : "#6c5945"}">${day === 10 ? "វិសាខបូជា" : lunarNote(day)}</text>`;
    if (holyDays.has(day)) {
      // Traditional tiny Buddhist stupa/lotus dot marker
      gridSvg += `<circle cx="${(x + cw - 16).toFixed(1)}" cy="${(y + 42).toFixed(1)}" r="4.5" fill="#b4221a"/>`;
    }

    // Noodle stall puzzle clue: hand-smeared red betel-juice ring around Day 7
    if (variant === "noodle" && day === 7) {
      gridSvg += `<ellipse cx="${cx.toFixed(1)}" cy="${(y + ch * 0.48).toFixed(1)}" rx="${(cw * 0.43).toFixed(1)}" ry="${(ch * 0.44).toFixed(1)}" transform="rotate(-8 ${cx.toFixed(1)} ${(y + ch * 0.48).toFixed(1)})" fill="rgba(162,18,14,0.16)" stroke="#9a120e" stroke-width="7.5"/>`;
      gridSvg += `<ellipse cx="${(cx + 2).toFixed(1)}" cy="${(y + ch * 0.5).toFixed(1)}" rx="${(cw * 0.46).toFixed(1)}" ry="${(ch * 0.42).toFixed(1)}" transform="rotate(5 ${cx.toFixed(1)} ${(y + ch * 0.48).toFixed(1)})" fill="none" stroke="rgba(130,14,10,0.65)" stroke-width="3.5"/>`;
    }

    // Ep3 clinic torn calendar clue: dark red ink circles around safe numbers 1, 5, 10 (0), 7
    if (variant === "ep3_torn" && ep3Marked.has(day)) {
      gridSvg += `<ellipse cx="${cx.toFixed(1)}" cy="${(y + ch * 0.46).toFixed(1)}" rx="${(cw * 0.4).toFixed(1)}" ry="${(ch * 0.4).toFixed(1)}" fill="rgba(128,16,14,0.14)" stroke="#7c1210" stroke-width="5"/>`;
    }
  }

  // Variant-specific weathering & annotations
  let extraSvg = "";
  if (variant === "noodle") {
    extraSvg += `
      <rect x="0" y="${H - 135}" width="${W}" height="135" fill="rgba(92,66,38,0.24)"/>
      <ellipse cx="160" cy="${H - 72}" rx="190" ry="62" fill="rgba(78,54,28,0.2)"/>
      <ellipse cx="610" cy="${H - 58}" rx="180" ry="52" fill="rgba(70,48,26,0.24)"/>
      <text x="${W / 2}" y="${H - 22}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="22" font-weight="bold" fill="#6b1410">7th night of mourning — betel mark on Day 7</text>`;
  } else if (variant === "ep3_torn") {
    extraSvg += `
      <rect x="0" y="0" width="${W}" height="${H}" fill="rgba(96,82,56,0.22)"/>
      <ellipse cx="140" cy="860" rx="220" ry="110" fill="rgba(64,52,36,0.28)"/>
      <ellipse cx="640" cy="240" rx="180" ry="120" fill="rgba(68,54,36,0.22)"/>
      <text x="${W / 2}" y="${H - 22}" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="24" font-weight="bold" fill="#681210">១ · ៥ · ០ · ៧</text>`;
  } else {
    extraSvg += `
      <text x="36" y="${H - 24}" font-family="Khmer Sangam MN, Khmer MN" font-size="14" fill="#6e2820">● ថ្ងៃសីល · ១០ ឧសភា វិសាខបូជា (Visak Bochea)</text>
      <text x="${W - 36}" y="${H - 24}" text-anchor="end" font-family="Georgia, serif" font-size="14" fill="#524030">PHNOM PENH · CAMBODIA</text>`;
  }

  // Subtle paper texture & vintage crease lines
  const baseSvg = Buffer.from(`<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="paperBg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#f2e7cf"/>
        <stop offset="55%" stop-color="#e9dab8"/>
        <stop offset="100%" stop-color="#d8c39b"/>
      </linearGradient>
      <linearGradient id="metalBar" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#c8b07a"/>
        <stop offset="50%" stop-color="#8b6f38"/>
        <stop offset="100%" stop-color="#5c4720"/>
      </linearGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#paperBg)"/>
    <!-- Top brass/tin wall-calendar binding strip + hanging hole -->
    <rect x="0" y="0" width="${W}" height="24" fill="url(#metalBar)"/>
    <circle cx="${W / 2}" cy="12" r="6" fill="#2b2116" stroke="#dfc78e" stroke-width="2"/>
    <!-- Decorative Cambodian double gold-crimson frame around Angkor Wat header -->
    <rect x="20" y="34" width="${W - 40}" height="${photoH + 16}" fill="#7c1614" rx="4"/>
    <rect x="24" y="38" width="${W - 48}" height="${photoH + 8}" fill="none" stroke="#e4c26b" stroke-width="2.5" rx="2"/>
    <!-- Title banner below Angkor Wat photo -->
    <rect x="20" y="366" width="${W - 40}" height="62" fill="#7c1614" rx="3"/>
    <rect x="24" y="370" width="${W - 48}" height="54" fill="none" stroke="#e0bc66" stroke-width="1.5" rx="2"/>
    <text x="${W / 2}" y="395" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="24" font-weight="bold" fill="#fce8b4">ប្រតិទិន ឆ្នាំ ១៩៩៨ · ព.ស. ២៥៤២ · ខែពិសាខ</text>
    <text x="${W / 2}" y="418" text-anchor="middle" font-family="Georgia, serif" font-size="17" font-weight="bold" letter-spacing="2" fill="#f3d68a">KINGDOM OF CAMBODIA · MAY 1998</text>
    ${gridSvg}
    <!-- Subtle horizontal fold crease across center -->
    <line x1="0" y1="490" x2="${W}" y2="490" stroke="rgba(90,68,42,0.12)" stroke-width="2"/>
    ${extraSvg}
  </svg>`);

  return sharp(baseSvg)
    .composite([{ input: angkorPhoto, left: 28, top: 42 }])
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

/** Builds two crisp vintage Phnom Penh French-Khmer clinic apothecary bottle labels (for Ep3). */
async function buildClinicApothecaryLabels() {
  const mkLabel = (bg, border, kmHead, frHead, sub, code) =>
    Buffer.from(`<svg width="512" height="256" xmlns="http://www.w3.org/2000/svg">
      <rect width="512" height="256" fill="${bg}"/>
      <rect x="12" y="12" width="488" height="232" fill="none" stroke="${border}" stroke-width="5"/>
      <rect x="20" y="20" width="472" height="216" fill="none" stroke="${border}" stroke-width="1.5"/>
      <text x="256" y="64" text-anchor="middle" font-family="Khmer Sangam MN, Khmer MN" font-size="26" font-weight="bold" fill="${border}">${kmHead}</text>
      <line x1="52" y1="80" x2="460" y2="80" stroke="${border}" stroke-width="2"/>
      <text x="256" y="132" text-anchor="middle" font-family="Georgia, serif" font-size="34" font-weight="bold" fill="#1e1712">${frHead}</text>
      <text x="256" y="168" text-anchor="middle" font-family="Georgia, serif" font-size="18" fill="#46372a">${sub}</text>
      <line x1="88" y1="192" x2="424" y2="192" stroke="${border}" stroke-width="1.2"/>
      <text x="256" y="220" text-anchor="middle" font-family="Georgia, serif" font-size="15" font-weight="bold" fill="${border}">${code}</text>
    </svg>`);

  await sharp(
    mkLabel(
      "#e8dec2",
      "#8c1d18",
      "ឱសថស្ថានភ្នំពេញ · កំពង់ស្ពឺ",
      "ALCOOL CAMPHRÉ",
      "USAGE EXTERNE · 90° · 250 ml",
      "PHARMACIE DU CAMBODGE · LOT 1989",
    ),
  )
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "clinic_apothecary_a.webp"));

  await sharp(
    mkLabel(
      "#e3dbb8",
      "#1c4c38",
      "ទឹកថ្នាំបុរាណ · មន្ទីរពេទ្យស្រុក",
      "SIROP TONIQUE",
      "ÉLIXIR HERBAL · FORMULE KHMÈRE",
      "PHNOM PENH · CAMBODGE · 150 ml",
    ),
  )
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "clinic_apothecary_b.webp"));
}

export async function buildAllRealisticPropTextures() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const calStd = await renderCambodianCalendarBuffer("standard");
  await sharp(calStd)
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "cambodia_real_calendar.webp"));

  const calNoodle = await renderCambodianCalendarBuffer("noodle");
  await sharp(calNoodle)
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "cambodia_calendar_noodle.webp"));

  const calEp3 = await renderCambodianCalendarBuffer("ep3_torn");
  await sharp(calEp3)
    .webp({ quality: 88, effort: 5 })
    .toFile(path.join(OUT_DIR, "cambodia_calendar_ep3_torn.webp"));

  await buildBookTextures();
  await buildPeangJarTextures();
  await buildLotusPetalTextures();
  await buildCleanEnamelPotTexture();
  await buildKramaCheckTexture();
  await buildClinicApothecaryLabels();

  console.log(
    "Built realistic prop textures: 3 Cambodian calendars, 3 real book atlases + page edges, peang glaze PBR, lotus petal PBR, clean enamel, krama check, clinic apothecary labels.",
  );
  return { calStd };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildAllRealisticPropTextures().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
