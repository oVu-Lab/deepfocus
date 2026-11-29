import { BODIES, type BodyAtmosphere, type BodyKind } from "./bodies";
import { BODY_TEXT, type Lang } from "../i18n";

export type SectorId = "sol" | "expanse" | "frontier";

export type RenderKind =
  | "sphere"
  | "belt"
  | "exo_planet"
  | "binary"
  | "nebula"
  | "pulsar"
  | "superring"
  | "blackhole";

export type KeepsakeId = "astrolabe" | "prism" | "horizon_seal";
export type BotanicalTier = 0 | 1 | 2 | 3;

export interface DestinationCopy {
  name: string;
  station: string;
  tagline: string;
  blurb: string;
  spectrum: string;
}

export interface Destination {
  id: string;
  sector: SectorId;
  code: string;
  renderKind: RenderKind;
  solBodyId?: BodyKind;
  legKm: number;
  legLy: number;
  chord: number;
  scale: number;
  dockScale: number;
  seed: number;
  atmosphere: BodyAtmosphere;
  text: Record<Lang, DestinationCopy>;
}

export interface SectorGateInfo {
  gate: "heliopause" | "horizon";
  targetSector: SectorId;
  targetDestId: string;
}

const SOL_SPECTRUM: Record<BodyKind, Record<Lang, string>> = {
  earth: { en: "Nitrogen-Oxygen · 468 nm Azure", zh: "氮氧大气 · 468 nm 蔚蓝光谱" },
  moon: { en: "Silicate Regolith · Silver Albedo", zh: "硅酸盐月壤 · 银灰反照光谱" },
  mars: { en: "Iron Oxide Dust · 612 nm Rust", zh: "氧化铁尘埃 · 612 nm 赤锈光谱" },
  belt: { en: "Carbonaceous Chondrite · Warm Ochre", zh: "碳质球粒碎岩 · 暖赭微光" },
  jupiter: { en: "Ammonia Cloud Bands · Amber Ochre", zh: "氨冰云带 · 琥珀风暴光谱" },
  saturn: { en: "Crystalline Water-Ice Rings · Pale Gold", zh: "结晶水冰光环 · 淡金散射" },
  neptune: { en: "Methane Ice Giant · 445 nm Cobalt", zh: "甲烷冰巨星 · 445 nm 深蓝光谱" },
  pluto: { en: "Nitrogen Glacier · Heliopause Lavender", zh: "氮冰心原 · 日球层淡紫微光" },
};

export const SOL_DESTINATIONS: Destination[] = BODIES.map((b, idx) => ({
  id: b.id,
  sector: "sol",
  code: `SOL-${String(idx).padStart(2, "0")}`,
  renderKind: b.id === "belt" ? "belt" : "sphere",
  solBodyId: b.id,
  legKm: b.legKm,
  legLy: 0,
  chord: b.chord,
  scale: b.scale,
  dockScale: b.dockScale,
  seed: 101 + idx * 103,
  atmosphere: b.atmosphere,
  text: {
    en: {
      ...BODY_TEXT[b.id].en,
      spectrum: SOL_SPECTRUM[b.id].en,
    },
    zh: {
      ...BODY_TEXT[b.id].zh,
      spectrum: SOL_SPECTRUM[b.id].zh,
    },
  },
}));

export const EXPANSE_DESTINATIONS: Destination[] = [
  {
    id: "exo_proxima",
    sector: "expanse",
    code: "EXO-01",
    renderKind: "exo_planet",
    legKm: 0,
    legLy: 4.24,
    chord: 1,
    scale: 1.02,
    dockScale: 0.96,
    seed: 1103,
    atmosphere: { rim: [224, 118, 108], glow: [192, 92, 96], accent: "#e0766c" },
    text: {
      en: {
        name: "Proxima b",
        station: "Terminator Ring Port",
        tagline: "Expanse I · Eternal Dusk Belt",
        blurb: "One face greets a quiet crimson dwarf forever; the other sleeps under frost. Along the narrow twilight ring, the sea is always calm.",
        spectrum: "M-Dwarf Crimson · 640 nm Twilight",
      },
      zh: {
        name: "比邻星 b",
        station: "晨昏线港",
        tagline: "近星域一 · 永恒暮光带",
        blurb: "一面永昼面对安静的红矮星，一面在霜雪中沉睡。夹在中间的窄窄暮光环里，海面总是温柔平缓。",
        spectrum: "红矮星赤辉 · 640 nm 晨昏海光谱",
      },
    },
  },
  {
    id: "exo_binary",
    sector: "expanse",
    code: "EXO-02",
    renderKind: "binary",
    legKm: 0,
    legLy: 434,
    chord: 0,
    scale: 1.18,
    dockScale: 0.98,
    seed: 1217,
    atmosphere: { rim: [236, 188, 118], glow: [122, 174, 232], accent: "#ecbc76" },
    text: {
      en: {
        name: "Albireo Binary",
        station: "Twin-Light Beacon",
        tagline: "Expanse II · Gold & Sapphire Waltz",
        blurb: "An amber giant and a cobalt companion circle a shared quiet point. Even two very different rhythms can hold one steady orbit.",
        spectrum: "K3 Amber + B8 Sapphire · Dual Photosphere",
      },
      zh: {
        name: "辇道增七双星",
        station: "双辉灯塔",
        tagline: "近星域二 · 金蓝共舞",
        blurb: "琥珀巨星与钴蓝伴星绕着共同的质心缓步旋转。截然不同的两种节奏，也能彼此牵引出稳定的轨道。",
        spectrum: "K3 琥珀 + B8 钴蓝 · 双星光球",
      },
    },
  },
  {
    id: "exo_nebula",
    sector: "expanse",
    code: "EXO-03",
    renderKind: "nebula",
    legKm: 0,
    legLy: 655,
    chord: 2,
    scale: 1.32,
    dockScale: 1.08,
    seed: 1327,
    atmosphere: { rim: [108, 212, 204], glow: [198, 112, 152], accent: "#6cd4cc" },
    text: {
      en: {
        name: "Helix Eye",
        station: "Lantern Veil Observatory",
        tagline: "Expanse III · Planetary Nebula",
        blurb: "Soft turquoise gas shells drift outward from an ember-bright white dwarf. What a star lets go becomes a lantern for travelers.",
        spectrum: "O-III Cyan 501 nm · H-Alpha Rose Shell",
      },
      zh: {
        name: "螺旋星云之眼",
        station: "星纱观测台",
        tagline: "近星域三 · 行星状星云",
        blurb: "青碧色的星云薄纱从白矮星余烬缓缓散开。一颗恒星放下的旧壳，成了后来航者的温柔灯笼。",
        spectrum: "O-III 青碧 501 nm · 氢阿尔法玫瑰壳层",
      },
    },
  },
  {
    id: "exo_pulsar",
    sector: "expanse",
    code: "EXO-04",
    renderKind: "pulsar",
    legKm: 0,
    legLy: 936,
    chord: 3,
    scale: 1.24,
    dockScale: 1.02,
    seed: 1451,
    atmosphere: { rim: [130, 196, 248], glow: [94, 154, 232], accent: "#82c4f8" },
    text: {
      en: {
        name: "Vela Whisper",
        station: "Metronome Spire",
        tagline: "Expanse IV · Sapphire Pulsar",
        blurb: "Two luminous beams sweep through the void like an unhurried lighthouse. Keep a steady cadence—the universe notices patience.",
        spectrum: "Synchrotron Azure · 11.2 Hz Beacon Pulse",
      },
      zh: {
        name: "船帆座脉冲星",
        station: "节拍尖塔",
        tagline: "近星域四 · 苍蓝灯塔",
        blurb: "两束极光般的光柱在暗空缓缓扫过。保持自己的稳健节拍，星海会记住每一次安静的坚持。",
        spectrum: "同步辐射苍蓝 · 11.2 Hz 灯塔脉冲",
      },
    },
  },
  {
    id: "exo_superring",
    sector: "expanse",
    code: "EXO-05",
    renderKind: "superring",
    legKm: 0,
    legLy: 1420,
    chord: 2,
    scale: 1.26,
    dockScale: 0.96,
    seed: 1583,
    atmosphere: { rim: [188, 158, 232], glow: [142, 118, 204], accent: "#bc9ee8" },
    text: {
      en: {
        name: "Kepler Super-Ring",
        station: "Aureole Arch Depot",
        tagline: "Expanse V · Crown of Crystalline Ice",
        blurb: "Thirty concentric rings stretch across the twilight sky like vinyl grooves pressed in frost. Each quiet hour adds another fine track.",
        spectrum: "Violet Haze · Multi-Band Crystalline Albedo",
      },
      zh: {
        name: "开普勒巨环星",
        station: "光冠补给站",
        tagline: "近星域五 · 冰晶巨环",
        blurb: "数十道同心冰环横贯暮紫长空，像刻满霜纹的唱片。每一个沉心专注的小时，都为它添上一圈细密纹路。",
        spectrum: "暮紫气辉 · 多带冰晶反射谱",
      },
    },
  },
  {
    id: "exo_blackhole",
    sector: "expanse",
    code: "EXO-06",
    renderKind: "blackhole",
    legKm: 0,
    legLy: 2680,
    chord: 0,
    scale: 1.34,
    dockScale: 1.06,
    seed: 1709,
    atmosphere: { rim: [244, 190, 112], glow: [212, 134, 68], accent: "#f4be70" },
    text: {
      en: {
        name: "Gargantua Horizon",
        station: "Event-Edge Sanctuary",
        tagline: "Expanse VI · Golden Accretion Ring",
        blurb: "Starlight bends gently into a halo of liquid brass around utter stillness. Beyond this threshold lies the uncharted Deep Frontier.",
        spectrum: "Gravitational Lensing · 588 nm Accretion Gold",
      },
      zh: {
        name: "视界灯塔",
        station: "事件边缘泊所",
        tagline: "近星域六 · 鎏金吸积盘",
        blurb: "星光在绝对静谧之外弯成一道流动的黄铜光环。越过这道视界，前方便是无尽的深空边疆。",
        spectrum: "引力透镜 · 588 nm 鎏金吸积辉光",
      },
    },
  },
];

const EXPANSE_BY_ID = new Map<string, Destination>(EXPANSE_DESTINATIONS.map((d) => [d.id, d]));
const SOL_BY_ID = new Map<string, Destination>(SOL_DESTINATIONS.map((d) => [d.id, d]));

const FRONTIER_ARCHETYPES: readonly RenderKind[] = [
  "nebula",
  "binary",
  "exo_planet",
  "pulsar",
  "superring",
  "blackhole",
];

const FRONTIER_PREFIX_EN = ["Cygnus", "Lyra", "Carina", "Vesper", "Aurelia", "Ophiuchus", "Caelum", "Sera", "Halcyon", "Kestrel", "Tauri", "Nereid"];
const FRONTIER_SUFFIX_EN: Record<RenderKind, readonly string[]> = {
  nebula: ["Veil", "Loom", "Lantern", "Drift"],
  binary: ["Twins", "Waltz", "Tandem", "Dyad"],
  exo_planet: ["Haven", "Shores", "Reach", "Dusk"],
  pulsar: ["Spire", "Beacon", "Chime", "Pulse"],
  superring: ["Crown", "Halo", "Arch", "Belt"],
  blackhole: ["Well", "Gate", "Horizon", "Mirror"],
  sphere: ["World"],
  belt: ["Field"],
};

const FRONTIER_PREFIX_ZH = ["天鹅", "天琴", "船底", "暮星", "晨光", "蛇夫", "雕具", "静潮", "澄海", "隼羽", "金牛", "沧澜"];
const FRONTIER_SUFFIX_ZH: Record<RenderKind, readonly string[]> = {
  nebula: ["星纱", "云帐", "灯云", "浮雾"],
  binary: ["双星", "双子", "共舞", "双辉"],
  exo_planet: ["暮湾", "潮境", "远岸", "微光星"],
  pulsar: ["灯塔", "脉冲", "星钟", "银标"],
  superring: ["巨环", "冰冠", "星冕", "环界"],
  blackhole: ["视界", "暗井", "金门", "静镜"],
  sphere: ["星"],
  belt: ["带"],
};

const FRONTIER_STATIONS_EN = ["Relay", "Observatory", "Anchorage", "Waystation", "Lantern Post", "Outpost"];
const FRONTIER_STATIONS_ZH = ["中继站", "观测台", "泊港", "驿站", "灯哨", "前哨"];

const FRONTIER_BLURBS_EN = [
  "Charts end long before curiosity does. Another quiet harbor takes shape in the dark.",
  "So far from Sol that even the constellations wear unfamiliar silhouettes—yet the kettle still sings.",
  "A nameless wonder enters your ship's ledger, warmed by the steady rhythm of your focus.",
  "Beyond known beacons, light travels for millennia just to meet your porthole tonight.",
];

const FRONTIER_BLURBS_ZH = [
  "星图早有尽头，但好奇没有。暗空深处又浮现出一座安静的港湾。",
  "离太阳已远到连星座都换了轮廓，但驾驶台上的水壶依然轻轻鸣响。",
  "一处未曾命名的深空奇观被写入航行册，由你平稳的专注缓缓点亮。",
  "在已知灯塔之外，这束星光跋涉千年，只为今晚落进你的舷窗。",
];

const FRONTIER_PALETTES: readonly BodyAtmosphere[] = [
  { rim: [122, 214, 198], glow: [90, 174, 186], accent: "#7ad6c6" },
  { rim: [240, 172, 114], glow: [198, 120, 96], accent: "#f0ac72" },
  { rim: [164, 178, 246], glow: [122, 134, 214], accent: "#a4b2f6" },
  { rim: [228, 146, 176], glow: [176, 102, 148], accent: "#e492b0" },
  { rim: [232, 206, 134], glow: [188, 158, 92], accent: "#e8ce86" },
  { rim: [116, 196, 238], glow: [82, 148, 208], accent: "#74c4ee" },
];

const frontierCache = new Map<number, Destination>();

export function parseFrontierIndex(id: string): number | null {
  const m = /^drift:(\d+)$/.exec(id);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 1 && n <= 9999 ? n : null;
}

export function getFrontierDestination(n: number): Destination {
  const idx = Math.max(1, Math.min(9999, Math.floor(n)));
  const cached = frontierCache.get(idx);
  if (cached) return cached;

  const h1 = (idx * 2654435761) >>> 0;
  const h2 = ((idx + 17) * 2246822519) >>> 0;
  const kind = FRONTIER_ARCHETYPES[(idx - 1) % FRONTIER_ARCHETYPES.length];
  const palette = FRONTIER_PALETTES[(h1 >>> 4) % FRONTIER_PALETTES.length];
  const preIdx = (h1 >>> 8) % FRONTIER_PREFIX_EN.length;
  const sufListEn = FRONTIER_SUFFIX_EN[kind];
  const sufListZh = FRONTIER_SUFFIX_ZH[kind];
  const sufIdx = (h2 >>> 6) % sufListEn.length;
  const stIdx = (h2 >>> 12) % FRONTIER_STATIONS_EN.length;
  const blurbIdx = (idx - 1) % FRONTIER_BLURBS_EN.length;
  const ly = Math.round((320 + ((h1 % 1450) + idx * 140)) * 10) / 10;
  const code = `DRF-${String(idx).padStart(2, "0")}`;

  const dest: Destination = {
    id: `drift:${idx}`,
    sector: "frontier",
    code,
    renderKind: kind,
    legKm: 0,
    legLy: ly,
    chord: (idx - 1) % 4,
    scale: kind === "nebula" || kind === "blackhole" ? 1.28 : 1.14,
    dockScale: kind === "nebula" || kind === "blackhole" ? 1.04 : 0.96,
    seed: 4000 + idx * 97,
    atmosphere: palette,
    text: {
      en: {
        name: `${FRONTIER_PREFIX_EN[preIdx]} ${sufListEn[sufIdx]}`,
        station: `${FRONTIER_PREFIX_EN[preIdx]} ${FRONTIER_STATIONS_EN[stIdx]}`,
        tagline: `Deep Frontier #${idx} · Uncharted Drift`,
        blurb: FRONTIER_BLURBS_EN[blurbIdx],
        spectrum: `${code} · Deep-Sky Anomaly`,
      },
      zh: {
        name: `${FRONTIER_PREFIX_ZH[preIdx]}${sufListZh[sufIdx]}`,
        station: `${FRONTIER_PREFIX_ZH[preIdx]}${FRONTIER_STATIONS_ZH[stIdx]}`,
        tagline: `深空边疆第 ${idx} 站 · 未测绘星海`,
        blurb: FRONTIER_BLURBS_ZH[blurbIdx],
        spectrum: `${code} · 边疆深空光谱`,
      },
    },
  };
  frontierCache.set(idx, dest);
  return dest;
}

export function isValidDestinationId(id: string): boolean {
  return SOL_BY_ID.has(id) || EXPANSE_BY_ID.has(id) || parseFrontierIndex(id) !== null;
}

export function getDestination(id: string): Destination {
  const sol = SOL_BY_ID.get(id);
  if (sol) return sol;
  const exo = EXPANSE_BY_ID.get(id);
  if (exo) return exo;
  const fi = parseFrontierIndex(id);
  if (fi !== null) return getFrontierDestination(fi);
  return SOL_DESTINATIONS[0];
}

export function getDestinationText(id: string, lang: Lang): DestinationCopy {
  return getDestination(id).text[lang];
}

export function getSectorDestinations(
  sector: SectorId,
  frontierCount: number,
  currentDestId?: string,
  plannedDestId?: string | null
): Destination[] {
  if (sector === "sol") return SOL_DESTINATIONS;
  if (sector === "expanse") return EXPANSE_DESTINATIONS;
  const curIdx = currentDestId ? parseFrontierIndex(currentDestId) ?? 0 : 0;
  const planIdx = plannedDestId ? parseFrontierIndex(plannedDestId) ?? 0 : 0;
  const count = Math.max(6, frontierCount + 1, curIdx + 1, planIdx);
  const shown = Math.min(24, count);
  return Array.from({ length: shown }, (_, i) => getFrontierDestination(i + 1));
}

export function getSectorGateInfo(
  currentDestId: string,
  unlockedSectors: readonly SectorId[]
): SectorGateInfo | null {
  if (currentDestId === "pluto" && !unlockedSectors.includes("expanse")) {
    return { gate: "heliopause", targetSector: "expanse", targetDestId: "exo_proxima" };
  }
  if (currentDestId === "exo_blackhole" && !unlockedSectors.includes("frontier")) {
    return { gate: "horizon", targetSector: "frontier", targetDestId: "drift:1" };
  }
  return null;
}

export function getNaturalNextDestId(
  currentDestId: string,
  unlockedSectors: readonly SectorId[],
  frontierCount: number
): string {
  const solIdx = SOL_DESTINATIONS.findIndex((d) => d.id === currentDestId);
  if (solIdx >= 0) {
    if (solIdx < SOL_DESTINATIONS.length - 1) return SOL_DESTINATIONS[solIdx + 1].id;
    return unlockedSectors.includes("expanse") ? EXPANSE_DESTINATIONS[0].id : SOL_DESTINATIONS[0].id;
  }

  const exoIdx = EXPANSE_DESTINATIONS.findIndex((d) => d.id === currentDestId);
  if (exoIdx >= 0) {
    if (exoIdx < EXPANSE_DESTINATIONS.length - 1) return EXPANSE_DESTINATIONS[exoIdx + 1].id;
    return unlockedSectors.includes("frontier")
      ? `drift:${Math.max(1, frontierCount + 1)}`
      : EXPANSE_DESTINATIONS[0].id;
  }

  const fi = parseFrontierIndex(currentDestId);
  if (fi !== null) return `drift:${fi + 1}`;
  return SOL_DESTINATIONS[1].id;
}

export function resolveTargetDestId(
  currentDestId: string,
  plannedDestId: string | null,
  unlockedSectors: readonly SectorId[],
  frontierCount: number
): string {
  if (plannedDestId && plannedDestId !== currentDestId && isValidDestinationId(plannedDestId)) {
    return plannedDestId;
  }
  return getNaturalNextDestId(currentDestId, unlockedSectors, frontierCount);
}

const lerpCh = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);

export function getBlendedDestAtmosphere(
  fromId: string,
  toId: string,
  t: number
): { rimRgb: string; glowRgb: string; accentHex: string } {
  const k = Math.min(1, Math.max(0, t));
  const a = getDestination(fromId).atmosphere;
  const b = getDestination(toId).atmosphere;
  const r = lerpCh(a.rim[0], b.rim[0], k);
  const g = lerpCh(a.rim[1], b.rim[1], k);
  const bl = lerpCh(a.rim[2], b.rim[2], k);
  const gr = lerpCh(a.glow[0], b.glow[0], k);
  const gg = lerpCh(a.glow[1], b.glow[1], k);
  const gb = lerpCh(a.glow[2], b.glow[2], k);
  const hex = `#${[r, g, bl].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return {
    rimRgb: `${r}, ${g}, ${bl}`,
    glowRgb: `${gr}, ${gg}, ${gb}`,
    accentHex: hex,
  };
}

export function getBotanicalTier(
  waters: number,
  unlockedSectors: readonly SectorId[],
  unlockedAt: Record<string, number>
): BotanicalTier {
  if (waters >= 18 && !!unlockedAt.exo_blackhole) return 3;
  if (waters >= 12 && unlockedSectors.includes("expanse")) return 2;
  if (waters >= 7) return 1;
  return 0;
}

export function deriveKeepsakes(
  unlockedSectors: readonly SectorId[],
  unlockedAt: Record<string, number>,
  existing: readonly KeepsakeId[] = []
): KeepsakeId[] {
  const set = new Set<KeepsakeId>(existing);
  if (unlockedSectors.includes("expanse")) set.add("astrolabe");
  if (unlockedAt.exo_nebula || unlockedAt.exo_pulsar) set.add("prism");
  if (unlockedAt.exo_blackhole) set.add("horizon_seal");
  return Array.from(set);
}

export function fmtLyLocalized(ly: number, lang: Lang): string {
  const val = ly < 10 ? ly.toFixed(2) : ly < 100 ? ly.toFixed(1) : Math.round(ly).toLocaleString(lang === "en" ? "en-US" : "zh-CN");
  return lang === "en" ? `${val} ly` : `${val} 光年`;
}
