export type BodyKind =
  | "earth"
  | "moon"
  | "mars"
  | "belt"
  | "jupiter"
  | "saturn"
  | "neptune"
  | "pluto";

export interface Body {
  id: BodyKind;
  name: string;
  /** 抵达后停泊的空间站 */
  station: string;
  /** 从上一站到这一站的折算航程（公里） */
  legKm: number;
  tagline: string;
  /** 明信片短文 */
  blurb: string;
  /** 抵达时淡入的和弦（0 Dmaj7 / 1 Bm9 / 2 Gmaj7 / 3 A/C#） */
  chord: number;
  /** 窗外绘制的相对大小 */
  scale: number;
  dockScale: number;
}

export const BODIES: Body[] = [
  {
    id: "earth",
    name: "地球",
    station: "近地轨道站",
    legKm: 5_900_000_000, // 兜圈返航时使用
    tagline: "出发地 · 蓝色的家",
    blurb: "舷窗里那颗淡蓝色的点，是所有航线开始的地方。慢慢来，货物不会着急。",
    chord: 0,
    scale: 1,
    dockScale: 1,
  },
  {
    id: "moon",
    name: "月球",
    station: "静海前哨",
    legKm: 384_400,
    tagline: "第一站 · 静海",
    blurb: "静海很安静。你带来的专注，在这里轻轻落成一圈环形山。",
    chord: 1,
    scale: 0.82,
    dockScale: 0.95,
  },
  {
    id: "mars",
    name: "火星",
    station: "赤土中转站",
    legKm: 78_000_000,
    tagline: "第二站 · 赤色平原",
    blurb: "红色的尘埃在远处缓慢翻涌。今天的你，已经比昨天走得更远了。",
    chord: 2,
    scale: 0.88,
    dockScale: 1,
  },
  {
    id: "belt",
    name: "小行星带",
    station: "碎石带驿站",
    legKm: 180_000_000,
    tagline: "第三站 · 碎石之海",
    blurb: "无数石头各自安静地漂着，互不打扰。你也可以这样：一次只做一件事。",
    chord: 3,
    scale: 1,
    dockScale: 1,
  },
  {
    id: "jupiter",
    name: "木星",
    station: "风暴观测站",
    legKm: 375_000_000,
    tagline: "第四站 · 云带巨人",
    blurb: "大红斑转了几百年，也从不着急。很大的事情，往往只是在慢慢地转。",
    chord: 0,
    scale: 1.28,
    dockScale: 0.9,
  },
  {
    id: "saturn",
    name: "土星",
    station: "环缘补给站",
    legKm: 660_000_000,
    tagline: "第五站 · 光环",
    blurb: "光环由细小的冰粒组成。每一粒都微不足道，合在一起却是一道光。",
    chord: 2,
    scale: 0.9,
    dockScale: 0.78,
  },
  {
    id: "neptune",
    name: "海王星",
    station: "深蓝灯塔",
    legKm: 3_070_000_000,
    tagline: "第六站 · 深蓝",
    blurb: "这里很远，也很蓝。能走到这里的人，值得一杯热咖啡。",
    chord: 1,
    scale: 0.98,
    dockScale: 0.95,
  },
  {
    id: "pluto",
    name: "冥王星",
    station: "心形冰原哨所",
    legKm: 1_400_000_000,
    tagline: "第七站 · 冰原",
    blurb: "心形的冰原在远方安睡。走到这里，你已经走过了很长很长的路。",
    chord: 3,
    scale: 0.7,
    dockScale: 0.9,
  },
];

export const N = BODIES.length;
export const originIdx = (arrived: number) => arrived % N;
export const targetIdx = (arrived: number) => (arrived + 1) % N;

export interface Channel {
  id: string;
  name: string;
  hint: string;
}

export const CHANNELS: Channel[] = [
  { id: "nebula", name: "星云", hint: "航行时是《星云》主题曲，停泊时切为《休息·停泊》" },
  { id: "deep", name: "深空", hint: "《深空》更暗、更慢的深夜竖琴与弦乐" },
  { id: "signal", name: "远方信号", hint: "《远方信号》带收音机质感的远方电台旋律" },
  { id: "silence", name: "静默", hint: "关掉电台配乐，只留极轻的引擎底噪" },
];

export function fmtKm(km: number): string {
  if (km < 1e4) return `${Math.round(km).toLocaleString("zh-CN")} 公里`;
  if (km < 1e8) return `${(km / 1e4).toFixed(km < 1e6 ? 1 : 0)} 万公里`;
  if (km < 1e12) return `${(km / 1e8).toFixed(km < 1e9 ? 2 : 1)} 亿公里`;
  return `${(km / 1e12).toFixed(2)} 万亿公里`;
}

export function fmtDuration(sec: number): string {
  const m = Math.round(sec / 60);
  if (m < 1) return sec > 0 ? "不到 1 分钟" : "0 分钟";
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} 小时 ${r} 分` : `${h} 小时`;
}

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function fmtClock(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  return `${pad2(Math.floor(s / 60))}:${pad2(s % 60)}`;
}
