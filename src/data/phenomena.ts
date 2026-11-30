import type { Lang } from "../i18n";

export type PhenomenonId =
  | "splitting_bolide"
  | "aurora_curtain"
  | "singularity_lens"
  | "freighter_convoy"
  | "resonant_pulsar";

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
        classLabel: "Fragmenting Comet · Class I",
        telemetryTag: "FRAGMENTING BOLIDE",
        hint: "Watch the upper hull windows during calm cruise for a blazing comet that breaks into glowing shards.",
        note: "An icy wanderer shearing through stray dust lanes—its core fractures into four ember ribbons, leaving a pale cyan ion wake across the glass.",
        auraLabel: "Amber Ion Glow",
      },
      zh: {
        name: "裂爆火流星",
        classLabel: "碎裂彗星 · I 型奇观",
        telemetryTag: "裂爆火流星",
        hint: "在静谧巡航时留意舷窗上方，偶有炽亮彗星在半空迸裂成数道余烬。",
        note: "一颗冰质漫游者划过稀薄星尘，核体在半空温柔碎裂为四枚流火碎片，留下清透的青蓝电离尾迹。",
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
        note: "Charged particles braided along invisible magnetic shells, unfurling three breathing curtains of emerald, glacier blue, and faint upper-deck violet.",
        auraLabel: "Emerald Veil Glow",
      },
      zh: {
        name: "太阳风极光帷幕",
        classLabel: "磁层光幕 · II 型奇观",
        telemetryTag: "太阳风极光帷幕",
        hint: "如层叠的翡绿与蔚蓝丝绸，悄然在深空星野间舒展波动。",
        note: "太阳风带电粒子沿隐形磁力线编织出三层呼吸起伏的光幕，翡青、冰蓝与淡紫在舷窗外缓缓流淌。",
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
        note: "Background stars curve around an obsidian core while twin relativistic jets sweep the void and faint Einstein shock rings ripple outward in silence.",
        auraLabel: "Event-Horizon Glow",
      },
      zh: {
        name: "游荡黑洞奇点",
        classLabel: "引力透镜 · III 型奇观",
        telemetryTag: "引力透镜 · 奇点",
        hint: "悄然掠过航道的微型黑洞，会弯曲背景星光并喷吐双极相对论喷流。",
        note: "漆黑视界温柔折弯了远方群星，旋转吸积盘与双极幽蓝喷流在静默中荡开一圈圈爱因斯坦激波环。",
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
        hint: "Three distant cargo hulls gliding in quiet echelon with blinking amber navigation strobes.",
        note: "Fellow long-haul vessels on a parallel lane. Tap to hail their bridge—the lead hull answers with a warm three-pulse brass lamp salute before slipping into the dark.",
        auraLabel: "Convoy Lantern Glow",
      },
      zh: {
        name: "深空货运编队",
        classLabel: "同路货船 · IV 型奇观",
        telemetryTag: "深空货运编队",
        hint: "三艘远方长途货船排成梯队缓缓掠过，船尾闪着规律的航行信标灯。",
        note: "平行航道上的同行者。轻点向它们致意，领航船会回以三声温暖的黄铜灯语闪烁，随即融入静谧星海。",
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
        hint: "A crystalline sapphire beacon sweeping twin lighthouse fans and rhythmic radio rings across space.",
        note: "An ancient neutron lighthouse keeping cosmic time—each rotation sweeps twin sapphire beams past the viewport, chiming in harmony with the cabin radio.",
        auraLabel: "Sapphire Beacon Glow",
      },
      zh: {
        name: "共振脉冲星灯塔",
        classLabel: "深空灯塔 · V 型奇观",
        telemetryTag: "共振脉冲星",
        hint: "远空亮起的湛蓝中子星灯塔，旋转着双翼光束与同心脉冲波纹。",
        note: "如宇宙深处精准计时的蓝宝石灯塔，双极光束规律扫过舷窗，与驾驶台收音机的和声悄然共振。",
        auraLabel: "蓝宝石灯塔星辉",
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
};

export function isPhenomenonId(v: unknown): v is PhenomenonId {
  return (
    v === "splitting_bolide" ||
    v === "aurora_curtain" ||
    v === "singularity_lens" ||
    v === "freighter_convoy" ||
    v === "resonant_pulsar"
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
