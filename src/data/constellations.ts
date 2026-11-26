import type { Lang } from "../i18n";

export type StarChartMode = "subtle" | "clear" | "stars";

export interface ChartStar {
  /** Local isotropic coordinate in roughly [-1, 1] */
  x: number;
  y: number;
  /** Relative apparent magnitude 0.35..1.0 (1.0 = brightest alpha star) */
  mag: number;
  /** Spectral tint index matching SpaceCanvas STAR_RGB_TUPLE: 0 blue-white / 1 white / 2 warm ivory / 3 amber-red */
  c: 0 | 1 | 2 | 3;
  /** Optional star label (usually alpha star) */
  alpha?: boolean;
  /** Authentic astronomical star name (English / Bayer) */
  nameEn: string;
  /** Traditional Chinese star name */
  nameZh: string;
  /** Real spectral class (e.g., A0V, M1Ia) */
  spec: string;
  /** Approximate distance in light-years */
  ly: number;
}

export interface ConstellationDef {
  id: string;
  numeral: string;
  latin: string;
  /** Total completed focus sessions required to fully illuminate this constellation */
  unlockSessions: number;
  /** Anchor position in normalized SpaceCanvas viewport [0..1] (y: 0.11..0.60) */
  ax: number;
  ay: number;
  /** Isotropic size scale relative to min(W * 0.92, H * 1.38) */
  scale: number;
  /** Real astronomical coordinates for observatory readout */
  ra: string;
  dec: string;
  /** Polar projection placement inside the circular Planisphere Dome */
  domeAngle: number; // degrees 0..360
  domeRadius: number; // 0.12..0.72 of dome inner radius
  domeScale: number; // pixel scale inside 360x360 planisphere
  /** Deep-sky atmospheric tint for the Observatory Plate & Planisphere halo */
  palette: {
    core: string;
    mid: string;
    accent: string;
  };
  /** Stars ordered along natural kindling sequence */
  stars: readonly ChartStar[];
  /** Connected star index pairs */
  edges: readonly [number, number][];
  text: {
    en: {
      name: string;
      epithet: string;
      alphaStar: string;
      lore: string;
    };
    zh: {
      name: string;
      epithet: string;
      alphaStar: string;
      lore: string;
    };
  };
}

/**
 * 12 authentic celestial constellations arranged across the panoramic porthole sky
 * and polar-projected onto the Brass Celestial Planisphere.
 */
export const CONSTELLATIONS: readonly ConstellationDef[] = [
  {
    id: "ursa_minor",
    numeral: "I",
    latin: "Ursa Minor",
    unlockSessions: 0,
    ax: 0.13,
    ay: 0.17,
    scale: 0.068,
    ra: "02h 31m",
    dec: "+89° 15′",
    domeAngle: 335,
    domeRadius: 0.16,
    domeScale: 24,
    palette: { core: "#d8b882", mid: "#2c3d59", accent: "#f0d6a4" },
    stars: [
      { x: -0.92, y: -0.36, mag: 0.96, c: 2, alpha: true, nameEn: "α Polaris", nameZh: "α 勾陈一（北极星）", spec: "F7Ib", ly: 433 },
      { x: -0.52, y: -0.22, mag: 0.56, c: 1, nameEn: "δ Yildun", nameZh: "δ 勾陈二", spec: "A1Vn", ly: 172 },
      { x: -0.14, y: -0.06, mag: 0.58, c: 1, nameEn: "ε UMi", nameZh: "ε 勾陈三", spec: "G5III", ly: 303 },
      { x: 0.24, y: 0.12, mag: 0.62, c: 0, nameEn: "ζ Alifa", nameZh: "ζ 勾陈四", spec: "A3Vn", ly: 376 },
      { x: 0.78, y: 0.04, mag: 0.84, c: 3, nameEn: "β Kochab", nameZh: "β 北极二（帝星）", spec: "K4III", ly: 131 },
      { x: 0.84, y: 0.44, mag: 0.72, c: 0, nameEn: "γ Pherkad", nameZh: "γ 北极一（太子）", spec: "A3Iab", ly: 487 },
      { x: 0.34, y: 0.46, mag: 0.54, c: 1, nameEn: "η Anwar", nameZh: "η 勾陈增九", spec: "F5V", ly: 97 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
    text: {
      en: {
        name: "Ursa Minor",
        epithet: "Origin Bearing · The North Guide",
        alphaStar: "α Polaris",
        lore: "Every long crossing begins with a single fixed point. Polaris stays quiet at the pole so you never have to hurry to find north.",
      },
      zh: {
        name: "小熊座",
        epithet: "启航方位 · 极星引航",
        alphaStar: "α 北极星",
        lore: "每一段远航都始于一个安静的定点。北极星守在天极，让你不必匆忙也能辨清方向。",
      },
    },
  },
  {
    id: "cassiopeia",
    numeral: "II",
    latin: "Cassiopeia",
    unlockSessions: 1,
    ax: 0.32,
    ay: 0.15,
    scale: 0.066,
    ra: "00h 40m",
    dec: "+56° 32′",
    domeAngle: 28,
    domeRadius: 0.45,
    domeScale: 24,
    palette: { core: "#9ec2e6", mid: "#303d62", accent: "#c8dff5" },
    stars: [
      { x: -0.92, y: -0.24, mag: 0.78, c: 1, nameEn: "β Caph", nameZh: "β 王良一", spec: "F2III", ly: 55 },
      { x: -0.44, y: 0.26, mag: 0.92, c: 2, alpha: true, nameEn: "α Schedar", nameZh: "α 王良四", spec: "K0III", ly: 228 },
      { x: 0.02, y: -0.06, mag: 0.86, c: 0, nameEn: "γ Tsih", nameZh: "γ 策星", spec: "B0IV", ly: 550 },
      { x: 0.46, y: 0.34, mag: 0.76, c: 0, nameEn: "δ Ruchbah", nameZh: "δ 阁道三", spec: "A5V", ly: 99 },
      { x: 0.92, y: -0.26, mag: 0.66, c: 0, nameEn: "ε Segin", nameZh: "ε 阁道二", spec: "B3III", ly: 410 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
    text: {
      en: {
        name: "Cassiopeia",
        epithet: "First Milestone · The Crowned W",
        alphaStar: "α Schedar",
        lore: "Five bright anchors tracing the edge of the Milky Way. Finishing your first focus leg turns distant pinpricks into a path.",
      },
      zh: {
        name: "仙后座",
        epithet: "初航印记 · 银河冠冕",
        alphaStar: "α 王良四",
        lore: "五颗星落在银河边缘。完成第一段专注后，原本零散的微光便连成了航迹。",
      },
    },
  },
  {
    id: "lyra",
    numeral: "III",
    latin: "Lyra",
    unlockSessions: 3,
    ax: 0.5,
    ay: 0.14,
    scale: 0.058,
    ra: "18h 36m",
    dec: "+38° 47′",
    domeAngle: 268,
    domeRadius: 0.52,
    domeScale: 21,
    palette: { core: "#7cb8f0", mid: "#1d385c", accent: "#b6dcff" },
    stars: [
      { x: -0.56, y: -0.64, mag: 1.0, c: 0, alpha: true, nameEn: "α Vega", nameZh: "α 织女一（织女星）", spec: "A0Va", ly: 25 },
      { x: -0.14, y: -0.38, mag: 0.64, c: 0, nameEn: "ζ¹ Lyr", nameZh: "ζ 织女三", spec: "A7m", ly: 152 },
      { x: -0.24, y: 0.28, mag: 0.72, c: 0, nameEn: "β Sheliak", nameZh: "β 渐台二", spec: "B7Ve", ly: 960 },
      { x: 0.38, y: 0.64, mag: 0.76, c: 0, nameEn: "γ Sulafat", nameZh: "γ 渐台三", spec: "B9III", ly: 620 },
      { x: 0.48, y: -0.06, mag: 0.62, c: 1, nameEn: "δ² Lyr", nameZh: "δ 渐台一", spec: "M4II", ly: 740 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 1],
    ],
    text: {
      en: {
        name: "Lyra",
        epithet: "Early Cadence · The Celestial Harp",
        alphaStar: "α Vega",
        lore: "Anchored by sapphire-white Vega, Lyra is small yet unmistakable—much like a steady daily rhythm that needs no fanfare.",
      },
      zh: {
        name: "天琴座",
        epithet: "初成节律 · 蓝白琴弦",
        alphaStar: "α 织女星",
        lore: "由澄澈蓝白的织女星领衔，天琴座小巧却清晰——正如安静建立起来的日常专注节律。",
      },
    },
  },
  {
    id: "cygnus",
    numeral: "IV",
    latin: "Cygnus",
    unlockSessions: 6,
    ax: 0.68,
    ay: 0.18,
    scale: 0.078,
    ra: "20h 41m",
    dec: "+45° 16′",
    domeAngle: 302,
    domeRadius: 0.56,
    domeScale: 24,
    palette: { core: "#6ab4ba", mid: "#1c3b4c", accent: "#a8e0e4" },
    stars: [
      { x: 0.68, y: -0.62, mag: 0.96, c: 0, alpha: true, nameEn: "α Deneb", nameZh: "α 天津四", spec: "A2Ia", ly: 2615 },
      { x: 0.14, y: -0.12, mag: 0.84, c: 2, nameEn: "γ Sadr", nameZh: "γ 天津一", spec: "F8Ib", ly: 1830 },
      { x: -0.66, y: 0.56, mag: 0.74, c: 2, nameEn: "β Albireo", nameZh: "β 辇道增七", spec: "K3II", ly: 430 },
      { x: -0.44, y: -0.62, mag: 0.74, c: 1, nameEn: "δ Fawaris", nameZh: "δ 天津二", spec: "B9.5III", ly: 165 },
      { x: 0.66, y: 0.38, mag: 0.76, c: 2, nameEn: "ε Aljanah", nameZh: "ε 天津九", spec: "K0III", ly: 73 },
      { x: 0.98, y: 0.62, mag: 0.54, c: 1, nameEn: "ζ Cyg", nameZh: "ζ 天津八", spec: "G8III", ly: 143 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
      [4, 5],
    ],
    text: {
      en: {
        name: "Cygnus",
        epithet: "Milky Way Drift · The Northern Cross",
        alphaStar: "α Deneb",
        lore: "Gliding wingspan-wide down the river of the Milky Way. Consistent legs turn effort into effortless momentum.",
      },
      zh: {
        name: "天鹅座",
        epithet: "银河巡航 · 北天十字",
        alphaStar: "α 天津四",
        lore: "展翼滑行在银河长河之中。一次次持续的航段，会让专注逐渐变得轻盈而自然。",
      },
    },
  },
  {
    id: "orion",
    numeral: "V",
    latin: "Orion",
    unlockSessions: 10,
    ax: 0.86,
    ay: 0.23,
    scale: 0.082,
    ra: "05h 55m",
    dec: "+07° 24′",
    domeAngle: 96,
    domeRadius: 0.72,
    domeScale: 24,
    palette: { core: "#b87c96", mid: "#312c52", accent: "#e4b2c4" },
    stars: [
      { x: -0.54, y: -0.78, mag: 0.96, c: 3, alpha: true, nameEn: "α Betelgeuse", nameZh: "α 参宿四", spec: "M1Ia", ly: 548 },
      { x: 0.42, y: -0.66, mag: 0.82, c: 0, nameEn: "γ Bellatrix", nameZh: "γ 参宿五", spec: "B2III", ly: 250 },
      { x: -0.22, y: 0.02, mag: 0.8, c: 0, nameEn: "ζ Alnitak", nameZh: "ζ 参宿一", spec: "O9.5Ib", ly: 1260 },
      { x: 0.02, y: -0.04, mag: 0.84, c: 0, nameEn: "ε Alnilam", nameZh: "ε 参宿二", spec: "B0Ia", ly: 1340 },
      { x: 0.26, y: -0.1, mag: 0.78, c: 0, nameEn: "δ Mintaka", nameZh: "δ 参宿三", spec: "O9.5II", ly: 1200 },
      { x: -0.44, y: 0.76, mag: 0.74, c: 0, nameEn: "κ Saiph", nameZh: "κ 参宿六", spec: "B0.5Ia", ly: 650 },
      { x: 0.56, y: 0.72, mag: 0.98, c: 0, nameEn: "β Rigel", nameZh: "β 参宿七", spec: "B8Ia", ly: 863 },
      { x: -0.06, y: -0.98, mag: 0.56, c: 1, nameEn: "λ Meissa", nameZh: "λ 觜宿一", spec: "O8III", ly: 1100 },
    ],
    edges: [
      [7, 0],
      [7, 1],
      [0, 1],
      [0, 2],
      [1, 4],
      [2, 3],
      [3, 4],
      [2, 5],
      [4, 6],
      [5, 6],
    ],
    text: {
      en: {
        name: "Orion",
        epithet: "Double Digits · The Deep-Sky Voyager",
        alphaStar: "α Betelgeuse · β Rigel",
        lore: "Amber Betelgeuse and ice-blue Rigel frame the three belt stars. Ten focus legs completed—your voyage now has unmistakable stride.",
      },
      zh: {
        name: "猎户座",
        epithet: "十段里程 · 深空行者",
        alphaStar: "α 参宿四 · β 参宿七",
        lore: "橙红的参宿四与冰蓝的参宿七守望腰带三星。十段专注已成，你的航程有了稳健的步伐。",
      },
    },
  },
  {
    id: "aquila",
    numeral: "VI",
    latin: "Aquila",
    unlockSessions: 15,
    ax: 0.24,
    ay: 0.34,
    scale: 0.068,
    ra: "19h 50m",
    dec: "+08° 52′",
    domeAngle: 282,
    domeRadius: 0.74,
    domeScale: 21,
    palette: { core: "#82b4d4", mid: "#213650", accent: "#c2dff2" },
    stars: [
      { x: 0.06, y: -0.12, mag: 0.96, c: 1, alpha: true, nameEn: "α Altair", nameZh: "α 河鼓二（牛郎星）", spec: "A7V", ly: 17 },
      { x: -0.16, y: -0.46, mag: 0.72, c: 2, nameEn: "γ Tarazed", nameZh: "γ 河鼓三", spec: "K3II", ly: 395 },
      { x: 0.26, y: 0.2, mag: 0.64, c: 1, nameEn: "β Alshain", nameZh: "β 河鼓一", spec: "G8IV", ly: 45 },
      { x: -0.84, y: 0.06, mag: 0.62, c: 2, nameEn: "ζ Okab", nameZh: "ζ 吴越", spec: "A0Vn", ly: 83 },
      { x: 0.82, y: -0.34, mag: 0.66, c: 0, nameEn: "θ Tseen Foo", nameZh: "θ 天桴一", spec: "B9.5III", ly: 286 },
      { x: -0.26, y: 0.76, mag: 0.64, c: 1, nameEn: "λ Al Thalimain", nameZh: "λ 天弁七", spec: "B9Vn", ly: 125 },
    ],
    edges: [
      [1, 0],
      [0, 2],
      [3, 1],
      [1, 4],
      [2, 5],
      [0, 4],
    ],
    text: {
      en: {
        name: "Aquila",
        epithet: "Steady Cadence · The Star Eagle",
        alphaStar: "α Altair",
        lore: "Flanked closely by Tarazed and Alshain, Altair cuts cleanly across the summer stream. Fifteen legs show quiet resolve.",
      },
      zh: {
        name: "天鹰座",
        epithet: "稳步续航 · 河鼓飞鹰",
        alphaStar: "α 牛郎星",
        lore: "河鼓三星并列于银河岸边。完成十五段航行，稳定与耐心已成为你最可靠的推进器。",
      },
    },
  },
  {
    id: "ursa_major",
    numeral: "VII",
    latin: "Ursa Major",
    unlockSessions: 21,
    ax: 0.44,
    ay: 0.29,
    scale: 0.088,
    ra: "11h 03m",
    dec: "+61° 45′",
    domeAngle: 162,
    domeRadius: 0.44,
    domeScale: 26,
    palette: { core: "#92b8e2", mid: "#233658", accent: "#d2e4fa" },
    stars: [
      { x: -0.96, y: -0.38, mag: 0.84, c: 0, nameEn: "η Alkaid", nameZh: "η 摇光", spec: "B3V", ly: 104 },
      { x: -0.58, y: -0.24, mag: 0.82, c: 1, nameEn: "ζ Mizar", nameZh: "ζ 开阳", spec: "A2Vp", ly: 83 },
      { x: -0.24, y: -0.06, mag: 0.88, c: 0, nameEn: "ε Alioth", nameZh: "ε 玉衡", spec: "A1III", ly: 83 },
      { x: 0.14, y: 0.04, mag: 0.66, c: 1, nameEn: "δ Megrez", nameZh: "δ 天权", spec: "A3V", ly: 81 },
      { x: 0.24, y: 0.48, mag: 0.76, c: 0, nameEn: "γ Phecda", nameZh: "γ 天玑", spec: "A0Ve", ly: 83 },
      { x: 0.74, y: 0.44, mag: 0.78, c: 0, nameEn: "β Merak", nameZh: "β 天璇", spec: "A1IV", ly: 80 },
      { x: 0.82, y: -0.08, mag: 0.92, c: 2, alpha: true, nameEn: "α Dubhe", nameZh: "α 天枢", spec: "K0III", ly: 123 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 3],
    ],
    text: {
      en: {
        name: "Ursa Major",
        epithet: "Habit Horizon · The Great Plough",
        alphaStar: "α Dubhe",
        lore: "Seven familiar beacons circling the high vault without rest. Twenty-one sessions mark the threshold where practice becomes second nature.",
      },
      zh: {
        name: "大熊座",
        epithet: "习惯成形 · 北斗七星",
        alphaStar: "α 天枢",
        lore: "北斗七星常年环绕北天。二十一段专注沉淀之后，静心启航已悄然化作自然而然的习惯。",
      },
    },
  },
  {
    id: "corona",
    numeral: "VIII",
    latin: "Corona Borealis",
    unlockSessions: 28,
    ax: 0.11,
    ay: 0.47,
    scale: 0.056,
    ra: "15h 34m",
    dec: "+26° 42′",
    domeAngle: 222,
    domeRadius: 0.57,
    domeScale: 20,
    palette: { core: "#a596d4", mid: "#2d2a52", accent: "#d4caf2" },
    stars: [
      { x: -0.84, y: -0.32, mag: 0.56, c: 0, nameEn: "θ CrB", nameZh: "θ 贯索二", spec: "B6Vn", ly: 311 },
      { x: -0.58, y: 0.14, mag: 0.68, c: 1, nameEn: "β Nusakan", nameZh: "β 贯索三", spec: "F0p", ly: 112 },
      { x: -0.14, y: 0.44, mag: 0.92, c: 0, alpha: true, nameEn: "α Alphecca", nameZh: "α 贯索四", spec: "A0V", ly: 75 },
      { x: 0.34, y: 0.36, mag: 0.66, c: 0, nameEn: "γ CrB", nameZh: "γ 贯索五", spec: "B9IV", ly: 146 },
      { x: 0.68, y: 0.08, mag: 0.58, c: 2, nameEn: "δ CrB", nameZh: "δ 贯索六", spec: "G3.5III", ly: 165 },
      { x: 0.86, y: -0.28, mag: 0.58, c: 2, nameEn: "ε CrB", nameZh: "ε 贯索七", spec: "K2III", ly: 221 },
      { x: 0.72, y: -0.62, mag: 0.5, c: 1, nameEn: "ι CrB", nameZh: "ι 贯索八", spec: "A0p", ly: 312 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
    ],
    text: {
      en: {
        name: "Corona Borealis",
        epithet: "Lunar Cycle · The Northern Crown",
        alphaStar: "α Alphecca",
        lore: "A quiet crescent of seven jewels set away from the busy galactic plane. Twenty-eight legs—an entire lunar cycle of showing up.",
      },
      zh: {
        name: "北冕座",
        epithet: "满月周期 · 静夜星冠",
        alphaStar: "α 贯索四",
        lore: "七颗星弯成一弧淡雅的冠冕。二十八段专注，恰如一整轮月相的守候与积淀。",
      },
    },
  },
  {
    id: "scorpius",
    numeral: "IX",
    latin: "Scorpius",
    unlockSessions: 36,
    ax: 0.76,
    ay: 0.44,
    scale: 0.084,
    ra: "16h 29m",
    dec: "−26° 25′",
    domeAngle: 244,
    domeRadius: 0.74,
    domeScale: 24,
    palette: { core: "#cf8365", mid: "#47292e", accent: "#f0b99e" },
    stars: [
      { x: -0.84, y: -0.62, mag: 0.76, c: 0, nameEn: "β Acrab", nameZh: "β 房宿四", spec: "B1V", ly: 404 },
      { x: -0.78, y: -0.26, mag: 0.78, c: 0, nameEn: "δ Dschubba", nameZh: "δ 房宿三", spec: "B0.3IV", ly: 444 },
      { x: -0.36, y: -0.18, mag: 0.98, c: 3, alpha: true, nameEn: "α Antares", nameZh: "α 心宿二（大火）", spec: "M1.5Iab", ly: 550 },
      { x: -0.06, y: 0.14, mag: 0.74, c: 2, nameEn: "ε Larawag", nameZh: "ε 尾宿一", spec: "K1III", ly: 64 },
      { x: 0.06, y: 0.54, mag: 0.68, c: 0, nameEn: "ζ² Sco", nameZh: "ζ 尾宿三", spec: "K4III", ly: 135 },
      { x: 0.42, y: 0.76, mag: 0.84, c: 2, nameEn: "θ Sargas", nameZh: "θ 尾宿五", spec: "F1II", ly: 300 },
      { x: 0.78, y: 0.62, mag: 0.72, c: 2, nameEn: "κ Girtab", nameZh: "κ 尾宿七", spec: "B1.5III", ly: 480 },
      { x: 0.9, y: 0.28, mag: 0.88, c: 0, nameEn: "λ Shaula", nameZh: "λ 尾宿八", spec: "B2IV", ly: 570 },
      { x: 0.74, y: 0.16, mag: 0.66, c: 0, nameEn: "υ Lesath", nameZh: "υ 尾宿九", spec: "B2IV", ly: 580 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
    ],
    text: {
      en: {
        name: "Scorpius",
        epithet: "Deep Regular · Heart of Antares",
        alphaStar: "α Antares",
        lore: "At its heart burns warm red Antares, guiding the long sweep down the tail. Thirty-six sessions deep—your craft burns steady and unhurried.",
      },
      zh: {
        name: "天蝎座",
        epithet: "深空常客 · 赤心长尾",
        alphaStar: "α 心宿二",
        lore: "赤红的心宿二在星弧中央缓缓明灭。三十六段专注之后，你的节奏已如深空航标般从容。",
      },
    },
  },
  {
    id: "taurus",
    numeral: "X",
    latin: "Taurus",
    unlockSessions: 48,
    ax: 0.9,
    ay: 0.49,
    scale: 0.066,
    ra: "04h 35m",
    dec: "+16° 30′",
    domeAngle: 64,
    domeRadius: 0.72,
    domeScale: 22,
    palette: { core: "#d9a468", mid: "#42332c", accent: "#f2cfa0" },
    stars: [
      { x: 0.06, y: 0.12, mag: 0.96, c: 3, alpha: true, nameEn: "α Aldebaran", nameZh: "α 毕宿五", spec: "K5III", ly: 65 },
      { x: -0.24, y: 0.24, mag: 0.64, c: 2, nameEn: "θ² Chamukuy", nameZh: "θ 毕宿六", spec: "A7III", ly: 150 },
      { x: -0.52, y: 0.1, mag: 0.66, c: 2, nameEn: "γ Prima Hyadum", nameZh: "γ 毕宿四", spec: "G8III", ly: 154 },
      { x: -0.26, y: -0.14, mag: 0.64, c: 2, nameEn: "δ¹ Secunda", nameZh: "δ 毕宿三", spec: "K0III", ly: 153 },
      { x: 0.02, y: -0.22, mag: 0.68, c: 2, nameEn: "ε Ain", nameZh: "ε 毕宿一", spec: "K0III", ly: 147 },
      { x: 0.76, y: -0.74, mag: 0.84, c: 0, nameEn: "β Elnath", nameZh: "β 五车五", spec: "B7III", ly: 134 },
      { x: 0.84, y: 0.3, mag: 0.72, c: 0, nameEn: "ζ Tianguan", nameZh: "ζ 天关", spec: "B1IV", ly: 440 },
      { x: -0.84, y: -0.44, mag: 0.76, c: 0, nameEn: "η Alcyone", nameZh: "η 昴宿六", spec: "B7III", ly: 440 },
    ],
    edges: [
      [5, 4],
      [4, 3],
      [3, 2],
      [2, 1],
      [1, 0],
      [0, 6],
      [2, 7],
    ],
    text: {
      en: {
        name: "Taurus",
        epithet: "Long-Haul Navigator · The Hyades V",
        alphaStar: "α Aldebaran",
        lore: "Golden Aldebaran gazes across the Hyades toward the misty Pleiades. Forty-eight completed legs honor patient, unbreakable endurance.",
      },
      zh: {
        name: "金牛座",
        epithet: "远航舵手 · 毕宿星群",
        alphaStar: "α 毕宿五",
        lore: "金橙色的毕宿五隔着毕宿星团遥望昴星。四十八段航程，见证了不动声色的长久坚持。",
      },
    },
  },
  {
    id: "pegasus",
    numeral: "XI",
    latin: "Pegasus",
    unlockSessions: 64,
    ax: 0.24,
    ay: 0.56,
    scale: 0.074,
    ra: "23h 04m",
    dec: "+15° 12′",
    domeAngle: 344,
    domeRadius: 0.68,
    domeScale: 22,
    palette: { core: "#7aa0cc", mid: "#22304c", accent: "#bad4f2" },
    stars: [
      { x: -0.42, y: 0.34, mag: 0.84, c: 0, alpha: true, nameEn: "α Markab", nameZh: "α 室宿一", spec: "B9III", ly: 133 },
      { x: -0.36, y: -0.4, mag: 0.86, c: 3, nameEn: "β Scheat", nameZh: "β 室宿二", spec: "M2.5II", ly: 196 },
      { x: 0.44, y: -0.38, mag: 0.82, c: 0, nameEn: "α Alpheratz", nameZh: "α 壁宿二", spec: "B8IV", ly: 97 },
      { x: 0.38, y: 0.36, mag: 0.76, c: 0, nameEn: "γ Algenib", nameZh: "γ 壁宿一", spec: "B2IV", ly: 390 },
      { x: -0.88, y: 0.48, mag: 0.62, c: 1, nameEn: "ζ Homam", nameZh: "ζ 雷电一", spec: "B8V", ly: 204 },
      { x: -0.96, y: -0.02, mag: 0.84, c: 3, nameEn: "ε Enif", nameZh: "ε 危宿三", spec: "K2Ib", ly: 690 },
      { x: -0.74, y: -0.68, mag: 0.64, c: 2, nameEn: "η Matar", nameZh: "η 离宫四", spec: "G2II", ly: 167 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [4, 5],
      [1, 6],
    ],
    text: {
      en: {
        name: "Pegasus",
        epithet: "Celestial Cartographer · The Great Square",
        alphaStar: "α Markab",
        lore: "An open window of four stars framing deep extragalactic space. Sixty-four focus legs—your map now stretches beyond ordinary horizons.",
      },
      zh: {
        name: "飞马座",
        epithet: "星图测绘师 · 秋季大四边",
        alphaStar: "α 室宿一",
        lore: "四颗星围出一扇望向河外深空的窗。六十四段专注，让你的星图延伸到了更辽阔的远方。",
      },
    },
  },
  {
    id: "draco",
    numeral: "XII",
    latin: "Draco",
    unlockSessions: 85,
    ax: 0.57,
    ay: 0.48,
    scale: 0.088,
    ra: "17h 56m",
    dec: "+51° 29′",
    domeAngle: 202,
    domeRadius: 0.34,
    domeScale: 24,
    palette: { core: "#d8b478", mid: "#3b3248", accent: "#f2d8a6" },
    stars: [
      { x: -0.78, y: -0.58, mag: 0.9, c: 3, alpha: true, nameEn: "γ Eltanin", nameZh: "γ 天棓四", spec: "K5III", ly: 154 },
      { x: -0.96, y: -0.24, mag: 0.76, c: 2, nameEn: "β Rastaban", nameZh: "β 天棓三", spec: "G2Ib", ly: 380 },
      { x: -0.62, y: -0.08, mag: 0.6, c: 1, nameEn: "ξ Grumium", nameZh: "ξ 天棓一", spec: "K2III", ly: 112 },
      { x: -0.5, y: -0.44, mag: 0.62, c: 0, nameEn: "ν Kuma", nameZh: "ν 天棓二", spec: "A4m", ly: 99 },
      { x: -0.18, y: 0.16, mag: 0.66, c: 2, nameEn: "δ Altais", nameZh: "δ 天厨一", spec: "G9III", ly: 97 },
      { x: 0.24, y: 0.02, mag: 0.76, c: 2, nameEn: "η Athebyne", nameZh: "η 紫微左垣三", spec: "G8III", ly: 92 },
      { x: 0.52, y: 0.32, mag: 0.72, c: 1, nameEn: "ι Edasich", nameZh: "ι 紫微左垣二", spec: "K2III", ly: 101 },
      { x: 0.84, y: 0.18, mag: 0.74, c: 0, nameEn: "α Thuban", nameZh: "α 右枢", spec: "A0III", ly: 303 },
      { x: 0.96, y: -0.26, mag: 0.62, c: 2, nameEn: "λ Giausar", nameZh: "λ 少辅", spec: "M0III", ly: 333 },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [2, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
    ],
    text: {
      en: {
        name: "Draco",
        epithet: "Grand Consistency · The Circumpolar Arc",
        alphaStar: "γ Eltanin · α Thuban",
        lore: "Winding silently between the bears through every season, Draco never sets. Eighty-five focus legs—a quiet monument to long-term devotion.",
      },
      zh: {
        name: "天龙座",
        epithet: "恒星之誓 · 拱极长弧",
        alphaStar: "γ 天棓四 · α 右枢",
        lore: "蜿蜒穿梭在南北星野之间，终年不落。八十五段专注，是写给长期主义最安静的纪念。",
      },
    },
  },
];

export const TOTAL_CONSTELLATIONS = CONSTELLATIONS.length;
export const TOTAL_CHART_STARS = CONSTELLATIONS.reduce((sum, c) => sum + c.stars.length, 0);

export type ConstellationState = "lit" | "kindling" | "uncharted";

export interface ConstellationProgress {
  state: ConstellationState;
  litStars: number;
  totalStars: number;
  /** Sessions remaining to fully illuminate (0 if lit) */
  remainingSessions: number;
  /** 0..1 fill ratio within this constellation's span */
  ratio: number;
}

export function getConstellationProgress(idx: number, sessions: number): ConstellationProgress {
  const c = CONSTELLATIONS[idx];
  const totalStars = c.stars.length;
  if (sessions >= c.unlockSessions) {
    return { state: "lit", litStars: totalStars, totalStars, remainingSessions: 0, ratio: 1 };
  }
  const prevReq = idx === 0 ? 0 : CONSTELLATIONS[idx - 1].unlockSessions;
  if (sessions >= prevReq) {
    const span = Math.max(1, c.unlockSessions - prevReq);
    const doneInSpan = Math.max(0, sessions - prevReq);
    const ratio = doneInSpan / span;
    const rawStars = Math.floor(ratio * totalStars);
    const litStars = doneInSpan > 0 ? Math.min(totalStars - 1, Math.max(1, rawStars)) : 0;
    return {
      state: "kindling",
      litStars,
      totalStars,
      remainingSessions: c.unlockSessions - sessions,
      ratio,
    };
  }
  return {
    state: "uncharted",
    litStars: 0,
    totalStars,
    remainingSessions: c.unlockSessions - sessions,
    ratio: 0,
  };
}

export function getLitConstellationCount(sessions: number): number {
  let n = 0;
  for (let i = 0; i < CONSTELLATIONS.length; i++) {
    if (sessions >= CONSTELLATIONS[i].unlockSessions) n++;
  }
  return n;
}

export function getLitStarCount(sessions: number): number {
  let n = 0;
  for (let i = 0; i < CONSTELLATIONS.length; i++) {
    n += getConstellationProgress(i, sessions).litStars;
  }
  return n;
}

export function getNewlyUnlockedConstellation(prevSessions: number, nextSessions: number): ConstellationDef | null {
  for (let i = 0; i < CONSTELLATIONS.length; i++) {
    const req = CONSTELLATIONS[i].unlockSessions;
    if (req > prevSessions && req <= nextSessions) {
      return CONSTELLATIONS[i];
    }
  }
  return null;
}

export function getActiveFrontierIndex(sessions: number): number {
  for (let i = 0; i < CONSTELLATIONS.length; i++) {
    if (sessions < CONSTELLATIONS[i].unlockSessions) return i;
  }
  return CONSTELLATIONS.length - 1;
}

export interface ConsistencyStats {
  activeDays: number;
  currentStreak: number;
  bestStreak: number;
  /** 0 = Silver (0-2d), 1 = Horizon Warmth (3-6d), 2 = Astral Gold (7-13d), 3 = Zenith Gold (14+d) */
  resonanceTier: 0 | 1 | 2 | 3;
}

function dayKeyFromDate(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function parseDayKeyUtcDay(k: string): number | null {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(k);
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(ms) ? null : Math.floor(ms / 86_400_000);
}

export function getConsistencyStats(
  focusHistory: Record<string, number>,
  todayDate: string,
  todaySessions: number
): ConsistencyStats {
  const merged: Record<string, number> = { ...focusHistory };
  if (todaySessions > 0) {
    merged[todayDate] = Math.max(merged[todayDate] ?? 0, todaySessions);
  }

  const activeDayNums: number[] = [];
  for (const [k, count] of Object.entries(merged)) {
    if (count > 0) {
      const dn = parseDayKeyUtcDay(k);
      if (dn !== null) activeDayNums.push(dn);
    }
  }
  activeDayNums.sort((a, b) => a - b);

  // Deduplicate sorted days
  const uniqueDays: number[] = [];
  for (let i = 0; i < activeDayNums.length; i++) {
    if (i === 0 || activeDayNums[i] !== activeDayNums[i - 1]) {
      uniqueDays.push(activeDayNums[i]);
    }
  }

  let bestStreak = 0;
  let run = 0;
  for (let i = 0; i < uniqueDays.length; i++) {
    if (i === 0 || uniqueDays[i] === uniqueDays[i - 1] + 1) run++;
    else run = 1;
    if (run > bestStreak) bestStreak = run;
  }

  // Current streak: anchored to today, or yesterday if today hasn't started yet
  const now = new Date();
  const todayNum = parseDayKeyUtcDay(dayKeyFromDate(now)) ?? 0;
  const daySet = new Set(uniqueDays);
  let cursor = daySet.has(todayNum) ? todayNum : daySet.has(todayNum - 1) ? todayNum - 1 : -1;
  let currentStreak = 0;
  while (cursor >= 0 && daySet.has(cursor)) {
    currentStreak++;
    cursor--;
  }

  const resonanceTier: 0 | 1 | 2 | 3 =
    currentStreak >= 14 ? 3 : currentStreak >= 7 ? 2 : currentStreak >= 3 ? 1 : 0;

  return {
    activeDays: uniqueDays.length,
    currentStreak,
    bestStreak,
    resonanceTier,
  };
}

export function getResonanceLabel(tier: 0 | 1 | 2 | 3, lang: Lang): string {
  const labels = {
    en: ["Silver Starlight", "Warm Horizon", "Astral Gold", "Zenith Gold"],
    zh: ["银白星辉", "微暖星芒", "鎏金星轨", "天顶金辉"],
  } as const;
  return labels[lang][tier];
}
