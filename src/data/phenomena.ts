import type { Lang } from "../i18n";

export type PhenomenonId =
  | "splitting_bolide"
  | "aurora_curtain"
  | "singularity_lens"
  | "freighter_convoy"
  | "resonant_pulsar"
  | "supernova_remnant"
  | "eclipse_transit"
  | "meteor_shower";

export interface PhenomenonRecord {
  sighted: number;
  captured: number;
  firstSeenAt: number;
  lastCapturedAt?: number;
}

export interface PhenomenonText {
  name: string;
  classLabel: string;
  telemetryTag: string;
  hint: string;
  note: string;
  auraLabel: string;
}

export interface PhenomenonDef {
  id: PhenomenonId;
  code: string;
  auraRgb: string;
  accent: string;
  secondary: string;
  palette: readonly [string, string, string];
  dewPassive: number;
  dewCapture: number;
  auraDurationMs: number;
  text: Record<Lang, PhenomenonText>;
}

export const PHENOMENA: readonly PhenomenonDef[] = [
  {
    id: "splitting_bolide",
    code: "OBS-01",
    auraRgb: "248, 198, 126",
    accent: "#f6c478",
    secondary: "#79d4e8",
    palette: ["#fff6df", "#f4b56a", "#79d4e8"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Splitting Bolide",
        classLabel: "Dual-Tail Comet · Class I",
        telemetryTag: "FRAGMENTING BOLIDE",
        hint: "Watch the upper hull windows during calm cruise for a twin-tailed comet fracturing into glowing shards.",
        note: "An icy wanderer trailing a straight sapphire ion stream beside a broad curving champagne dust plume—its core softly fractures into four drifting ember ribbons.",
        auraLabel: "Amber Ion Glow",
      },
      zh: {
        name: "裂爆火流星",
        classLabel: "双尾碎裂彗星 · I 型奇观",
        telemetryTag: "裂爆火流星",
        hint: "在静谧巡航时留意舷窗上方，偶有双尾炽亮彗星在半空温柔碎裂成数道余烬。",
        note: "冰质漫游者拖曳着笔直的蓝宝石离子尾与弯曲的香槟尘埃尾，彗核在半空轻柔碎裂为四道流火余烬。",
        auraLabel: "琥珀电离星辉",
      },
    },
  },
  {
    id: "aurora_curtain",
    code: "OBS-02",
    auraRgb: "112, 224, 198",
    accent: "#6ee7c8",
    secondary: "#8eb2fa",
    palette: ["#6ee7c8", "#6aa8f8", "#c58bf2"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Solar-Wind Aurora",
        classLabel: "Magnetospheric Veil · Class II",
        telemetryTag: "SOLAR-WIND AURORA",
        hint: "Drifts silently across wide starfields like layered emerald and cerulean silk curtains.",
        note: "Charged particles braided along invisible magnetic shells, unfurling five flowing vertical curtains of emerald lower rims, glacier cyan, and faint zenith amethyst.",
        auraLabel: "Emerald Veil Glow",
      },
      zh: {
        name: "太阳风极光帷幕",
        classLabel: "磁层光幕 · II 型奇观",
        telemetryTag: "太阳风极光帷幕",
        hint: "如层叠的翡绿与蔚蓝丝绸，悄然在深空星野间舒展波动。",
        note: "太阳风带电粒子沿隐形磁力线编织出五层缓缓流淌的垂帘光幕，亮翡底缘与冰蓝淡紫在舷窗外如丝绸呼吸起伏。",
        auraLabel: "翡青极光星辉",
      },
    },
  },
  {
    id: "singularity_lens",
    code: "OBS-03",
    auraRgb: "218, 168, 252",
    accent: "#d6a4ff",
    secondary: "#f3b169",
    palette: ["#f3b169", "#a8d8ff", "#9b88f2"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Rogue Singularity",
        classLabel: "Gravitational Lens · Class III",
        telemetryTag: "GRAVITATIONAL LENS",
        hint: "A wandering micro-singularity that bends distant starlight while pulsing twin polar jets.",
        note: "Background stars curve around an obsidian horizon rimmed in chromatic Einstein light, while sheared plasma spirals and concentric spacetime ripples drift outward in silence.",
        auraLabel: "Event-Horizon Glow",
      },
      zh: {
        name: "游荡黑洞奇点",
        classLabel: "引力透镜 · III 型奇观",
        telemetryTag: "引力透镜 · 奇点",
        hint: "悄然掠过航道的微型黑洞，会弯曲背景星光并喷吐双极相对论喷流。",
        note: "漆黑视界边缘泛起微弱蓝金色散，远方群星随引力折弯，旋转吸积盘与多层同心折射涟漪在静默中缓缓荡开。",
        auraLabel: "视界流金星辉",
      },
    },
  },
  {
    id: "freighter_convoy",
    code: "OBS-04",
    auraRgb: "236, 192, 132",
    accent: "#ebc184",
    secondary: "#7ec8c2",
    palette: ["#d9e2f0", "#f6c478", "#74d4be"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Deep-Space Convoy",
        classLabel: "Sister Freighters · Class IV",
        telemetryTag: "FREIGHTER CONVOY",
        hint: "Three distant cargo hulls gliding in quiet parallax echelon with breathing amber beacons.",
        note: "Fellow long-haul armored hulls cruising a parallel lane with twin-layer ion wakes and starlight glints. Tap to hail—their lead bridge answers with a warm three-pulse brass salute.",
        auraLabel: "Convoy Lantern Glow",
      },
      zh: {
        name: "深空货运编队",
        classLabel: "同路货船 · IV 型奇观",
        telemetryTag: "深空货运编队",
        hint: "三艘远方长途货船排成梯队缓缓掠过，船尾闪着规律的航行信标灯。",
        note: "平行航道上的同行者，装甲船身在星光下泛起细微反光，拖曳着柔和离子尾迹。轻点致意，领航船会回以温暖的黄铜灯语。",
        auraLabel: "航灯暖金星辉",
      },
    },
  },
  {
    id: "resonant_pulsar",
    code: "OBS-05",
    auraRgb: "128, 206, 255",
    accent: "#7fd1ff",
    secondary: "#d6f2ff",
    palette: ["#ffffff", "#7fd1ff", "#5c8be8"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Resonant Pulsar",
        classLabel: "Lighthouse Beacon · Class V",
        telemetryTag: "RESONANT PULSAR",
        hint: "A crystalline sapphire beacon sweeping twin feathered lighthouse fans and magnetic wave rings.",
        note: "An ancient neutron lighthouse veiled in soft magnetospheric haze—its counter-rotating diffraction core sweeps feathered sapphire beams in calm harmony with the cabin radio.",
        auraLabel: "Sapphire Beacon Glow",
      },
      zh: {
        name: "共振脉冲星灯塔",
        classLabel: "深空灯塔 · V 型奇观",
        telemetryTag: "共振脉冲星",
        hint: "远空亮起的湛蓝中子星灯塔，旋转着羽化双翼光束与同心磁波纹。",
        note: "隐于磁层薄雾中的中子星灯塔，双极羽化蓝宝石光束与柔和磁波环规律扫过舷窗，与驾驶台收音机悄然共振。",
        auraLabel: "蓝宝石灯塔星辉",
      },
    },
  },
  {
    id: "supernova_remnant",
    code: "OBS-06",
    auraRgb: "224, 168, 176",
    accent: "#e5ad82",
    secondary: "#94b8ef",
    palette: ["#e8b27a", "#c88aa4", "#7dbce8"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Supernova Remnant",
        classLabel: "Expanding Shell · Class VI",
        telemetryTag: "SUPERNOVA REMNANT",
        hint: "A silent distant star blooms into lacy filament shells that slowly cool from warm amber to dusty violet.",
        note: "Light from an ancient stellar exhale reaches the viewport: concentric shockwaves and cellular ejecta filaments drift outward, cooling from warm ochre into rose-violet dusk around a tiny white-dwarf ember.",
        auraLabel: "Remnant Rose Glow",
      },
      zh: {
        name: "超新星遗迹",
        classLabel: "膨胀星云壳层 · VI 型奇观",
        telemetryTag: "超新星遗迹",
        hint: "远空一颗静默恒星悄然舒展为蕾丝状遗迹壳层，由暖琥珀缓缓冷却为尘玫与靛紫。",
        note: "跨越光年的古老恒星叹息抵达舷窗：球形激波与网状丝缕云壳缓缓扩散，色温从初燃的暖金渐变为静谧的尘玫与幽蓝，中央留下一枚白矮星余烬。",
        auraLabel: "遗迹尘玫星辉",
      },
    },
  },
  {
    id: "eclipse_transit",
    code: "OBS-07",
    auraRgb: "242, 206, 156",
    accent: "#f2cd98",
    secondary: "#b89cc8",
    palette: ["#fff6e4", "#e8be84", "#6e688c"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Exoplanet Eclipse",
        classLabel: "Corona Transit · Class VII",
        telemetryTag: "EXOPLANET ECLIPSE",
        hint: "A dark world glides silently across a champagne star, igniting a diamond-ring crescent at the limb.",
        note: "A shadowy exoplanet slips across its parent sun—rotating coronal streamers fan into the void while grazing starlight flashes into a fleeting diamond-ring crescent along the dark silhouette.",
        auraLabel: "Corona Gold Glow",
      },
      zh: {
        name: "系外凌星日食",
        classLabel: "日冕凌星 · VII 型奇观",
        telemetryTag: "系外凌星日食",
        hint: "一颗暗影行星悄然滑过暖金色恒星盘面，在边缘擦亮瞬间的钻石环新月。",
        note: "暗黑系外行星温柔遮蔽母星，旋转的放射状日冕丝缕在深空舒展，切入与离开之际在星盘边缘亮起清冽的钻石环衍射辉光。",
        auraLabel: "日冕暖金星辉",
      },
    },
  },
  {
    id: "meteor_shower",
    code: "OBS-08",
    auraRgb: "168, 214, 246",
    accent: "#a8d8f8",
    secondary: "#f2cfa0",
    palette: ["#f5fbff", "#a4d4f6", "#efc996"],
    dewPassive: 1,
    dewCapture: 2,
    auraDurationMs: 4 * 60 * 1000,
    text: {
      en: {
        name: "Radiant Meteor Shower",
        classLabel: "Cometary Stream · Class VIII",
        telemetryTag: "METEOR SHOWER",
        hint: "A quiet upper-sky radiant softly wakes, sending waves of silver-blue and champagne shooting stars across the glass.",
        note: "The freighter crosses a forgotten comet's debris ribbon. Silvery cyan and warm ochre meteors fan outward in unhurried waves from a distant radiant; tap to summon a silent wish cascade.",
        auraLabel: "Silver Shower Glow",
      },
      zh: {
        name: "星陨流星雨",
        classLabel: "彗星尘流 · VIII 型奇观",
        telemetryTag: "星陨流星雨",
        hint: "远空辐射点悄然苏醒，成群银蓝与暖金流星从天际缓缓斜掠过舷窗。",
        note: "货船穿过古老彗星遗留的尘埃带，银青与香槟色细长流星自远空辐射点一波波静默倾泻；轻触舷窗即可唤起一束温柔的许愿流星潮。",
        auraLabel: "银蓝星雨星辉",
      },
    },
  },
] as const;

export const PHENOMENON_MAP: Record<PhenomenonId, PhenomenonDef> = {
  splitting_bolide: PHENOMENA[0],
  aurora_curtain: PHENOMENA[1],
  singularity_lens: PHENOMENA[2],
  freighter_convoy: PHENOMENA[3],
  resonant_pulsar: PHENOMENA[4],
  supernova_remnant: PHENOMENA[5],
  eclipse_transit: PHENOMENA[6],
  meteor_shower: PHENOMENA[7],
};

export function isPhenomenonId(v: unknown): v is PhenomenonId {
  return (
    v === "splitting_bolide" ||
    v === "aurora_curtain" ||
    v === "singularity_lens" ||
    v === "freighter_convoy" ||
    v === "resonant_pulsar" ||
    v === "supernova_remnant" ||
    v === "eclipse_transit" ||
    v === "meteor_shower"
  );
}

export function getPhenomenon(id: PhenomenonId): PhenomenonDef {
  return PHENOMENON_MAP[id];
}

export function getDiscoveredPhenomenaCount(
  records: Partial<Record<PhenomenonId, PhenomenonRecord>>
): number {
  let n = 0;
  for (const p of PHENOMENA) {
    const r = records[p.id];
    if (r && (r.sighted > 0 || r.captured > 0)) n++;
  }
  return n;
}

export function getCapturedPhenomenaCount(
  records: Partial<Record<PhenomenonId, PhenomenonRecord>>
): number {
  let n = 0;
  for (const p of PHENOMENA) {
    const r = records[p.id];
    if (r && r.captured > 0) n++;
  }
  return n;
}
