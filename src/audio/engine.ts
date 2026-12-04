/**
 * 深空货运 · 程序化氛围声场（原生 Web Audio，无任何外部依赖）
 *
 * 调式：D 利底亚（D E F# G# A B C#）；和弦 Dmaj7 / Bm9 / Gmaj7(无根音) / A/C#
 * 四层：引擎低频 / 和声 pad（+升八度光晕）/ 星光钟琴 / 收音机（远方钢琴 + 电台底噪）
 */

import type { PhenomenonId } from "../data/phenomena";

type ChordDef = { name: string; pcs: string[]; color: string[]; root: string };

const CHORDS: ChordDef[] = [
  { name: "Dmaj7", pcs: ["D", "F#", "A", "C#"], color: ["G#", "E"], root: "D" },
  { name: "Bm9", pcs: ["B", "D", "F#", "A", "C#"], color: ["E"], root: "B" },
  // Gmaj7 的根音 G 不在利底亚内，这里做成无根音配置，由 E 暗示根音
  { name: "Gmaj7", pcs: ["B", "D", "F#", "E"], color: ["A", "G#"], root: "E" },
  { name: "A/C#", pcs: ["C#", "E", "A"], color: ["B"], root: "C#" },
];

const SPARK_NOTES = ["D5", "E5", "F#5", "A5", "B5", "D6", "F#6"]; // 不超过 F#6，避免尖锐
const CURIOSITY_NOTES = ["D5", "E5", "F#5", "G#5", "A5", "B5", "C#6", "D6", "E6", "F#6"]; // D 利底亚轻灵星尘音阶（未测绘星座悬停微鸣）
const PIANO_NOTES = ["D3", "E3", "F#3", "G#3", "A3", "B3", "C#4", "D4", "E4", "F#4", "A4", "B4"];
const MOTIFS = [
  ["A5", "F#5", "D5"],
  ["B5", "F#5", "D5"],
  ["A5", "E5", "B4"],
  ["A5", "F#5", "E5"],
];

interface Levels {
  bright: number;
  dark: number;
  bell: number;
  piano: number;
  stat: number;
  halo: number;
  engine: number;
}

/** 四个电台频道：各层音量目标（切换时交叉淡入淡出） */
const LEVELS: Levels[] = [
  { bright: 1, dark: 0, bell: 1, piano: 0, stat: 0, halo: 1, engine: 1 },
  { bright: 0, dark: 1, bell: 0.35, piano: 0, stat: 0, halo: 0.25, engine: 1 },
  { bright: 0.1, dark: 0, bell: 0, piano: 1, stat: 1, halo: 0.12, engine: 0.9 },
  { bright: 0, dark: 0, bell: 0, piano: 0, stat: 0, halo: 0, engine: 1.4 },
];

export interface AudioConfig {
  vol: { master: number; music?: number; engine: number; pad: number; spark: number };
  muted: boolean;
  channel: number;
  phase: "focus" | "rest";
}

type TrackKey = "nebula" | "deep" | "signal" | "rest" | "arrival";

const TRACK_FILES: Record<TrackKey, string> = {
  nebula: "/audio/Nebula Drift.mp3",
  deep: "/audio/Simplified Harp Ambient Cover.mp3",
  signal: "/audio/Radio from the Stars.mp3",
  rest: "/audio/Space Station Break.mp3",
  arrival: "/audio/Arrival Motif.mp3",
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const sq = (x: number) => x * x;
/** 整体补偿增益：音量滑块 0~1 平方映射后再乘以它（已用分析器实测标定） */
const MAKEUP = 0.7;

const PC: Record<string, number> = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
const midiOf = (n: string) => {
  const m = /^([A-G]#?)(-?\d)$/.exec(n)!;
  return PC[m[1]] + (parseInt(m[2], 10) + 1) * 12;
};
const hz = (n: string | number) => 440 * Math.pow(2, ((typeof n === "string" ? midiOf(n) : n) - 69) / 12);

function pickInRange(pcs: string[], lo: number, hi: number): string | null {
  const c: string[] = [];
  for (let o = 1; o <= 7; o++) for (const pc of pcs) {
    const n = `${pc}${o}`;
    const m = midiOf(n);
    if (m >= lo && m <= hi) c.push(n);
  }
  return c.length ? pick(c) : null;
}

interface FmOpts {
  harm: number;
  idx: number;
  dec: number;
  peak: number;
  atk?: number;
  mdec?: number;
  modType?: OscillatorType;
}

class AmbientEngine {
  ready = false;
  private starting?: Promise<void>;
  private ctx!: AudioContext;
  private phase: "focus" | "rest" = "rest";
  private channel = 0;
  private chord = 0;
  private levels: Levels = LEVELS[0];
  private vol = { master: 0.75, music: 0.75, engine: 0.08, pad: 0.06, spark: 0.08 };
  private muted = false;
  private lastSpark = "";
  private lastHoverAt = 0;
  private lastHoverIdx = -1;
  private modIdx = 5;
  private timers: number[] = [];
  private sparkT?: number;
  private pianoT?: number;
  private arrivalTimer?: number;
  private suspendTimer?: number;
  private arrivalPlaying = false;
  private currentLoopTrack: TrackKey | null = null;
  private tracks: Partial<Record<TrackKey, { el: HTMLAudioElement; gain: GainNode; broken?: boolean }>> = {};

  private master!: GainNode;
  private musicUser!: GainNode;
  private engUser!: GainNode;
  private padUser!: GainNode;
  private sparkUser!: GainNode;
  private engPhase!: GainNode;
  private engCh!: GainNode;
  private brightCh!: GainNode;
  private darkCh!: GainNode;
  private bellCh!: GainNode;
  private pianoCh!: GainNode;
  private statCh!: GainNode;
  private haloCh!: GainNode;
  private padFilter!: BiquadFilterNode;
  private sparkFilter!: BiquadFilterNode;
  private sub!: OscillatorNode;
  private sub2!: OscillatorNode;
  private tuneFilter!: BiquadFilterNode;
  private tuneBuf!: AudioBuffer;
  private padIn!: AudioNode;
  private haloIn!: AudioNode;
  private darkIn!: AudioNode;
  private bellIn!: AudioNode;
  private pianoIn!: AudioNode;
  private chimeIn!: AudioNode;
  private dropIn!: AudioNode;
  private crackIn!: AudioNode;

  /* ---------- 小工具 ---------- */
  private g(v = 1) {
    const n = this.ctx.createGain();
    n.gain.value = v;
    return n;
  }
  private filt(type: BiquadFilterType, f: number, q = 0.7) {
    const n = this.ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return n;
  }
  private lfo(freq: number, min: number, max: number, param: AudioParam) {
    const o = this.ctx.createOscillator();
    o.frequency.value = freq;
    const d = this.g((max - min) / 2);
    param.value = (max + min) / 2;
    o.connect(d);
    d.connect(param);
    o.start();
  }
  private ramp(p: AudioParam, v: number, T: number) {
    const now = this.ctx.currentTime;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.setTargetAtTime(v, now, Math.max(0.01, T / 3));
  }
  private noiseBuf(kind: "white" | "brown" | "pink", sec: number) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") d[i] = w;
      else if (kind === "brown") {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.11;
      }
    }
    return buf;
  }
  private loopNoise(kind: "white" | "brown" | "pink", sec: number) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf(kind, sec);
    s.loop = true;
    s.start();
    return s;
  }
  /** 卷积混响：返回输入节点，湿声接到 dest（同时保留 1-wet 的干声） */
  private reverb(sec: number, wet: number, dest: AudioNode, dark = 5000): AudioNode {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * sec);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8);
    }
    const conv = ctx.createConvolver();
    conv.buffer = buf;
    const input = this.g(1);
    const lp = this.filt("lowpass", dark, 0.3);
    const wetG = this.g(wet * 1.6);
    const dryG = this.g(1 - wet);
    input.connect(dryG).connect(dest);
    input.connect(conv).connect(lp).connect(wetG).connect(dest);
    return input;
  }
  private voice(type: OscillatorType, f: number, t: number, dur: number, atk: number, rel: number, peak: number, out: AudioNode, detune = 0) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    const e = this.g(0);
    const hold = t + Math.max(atk, dur);
    e.gain.setValueAtTime(0, t);
    e.gain.setTargetAtTime(peak, t, atk / 3.2);
    e.gain.setValueAtTime(peak * (1 - Math.exp(-3.2)), hold);
    e.gain.setTargetAtTime(0, hold, rel / 3.2);
    o.connect(e).connect(out);
    o.start(t);
    o.stop(hold + rel + 0.2);
    o.onended = () => {
      o.disconnect();
      e.disconnect();
    };
  }
  private fm(f: number, t: number, len: number, o: FmOpts, out: AudioNode) {
    const ctx = this.ctx;
    const car = ctx.createOscillator();
    car.type = "sine";
    car.frequency.value = f;
    const mod = ctx.createOscillator();
    mod.type = o.modType ?? "sine";
    mod.frequency.value = f * o.harm;
    const mg = this.g(0);
    const dev = f * o.harm * o.idx * 0.22;
    mg.gain.setValueAtTime(dev, t);
    mg.gain.setTargetAtTime(dev * 0.04, t + 0.01, (o.mdec ?? 0.45) / 3);
    mod.connect(mg).connect(car.frequency);
    const e = this.g(0);
    const atk = o.atk ?? 0.005;
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(o.peak, t + atk);
    e.gain.setTargetAtTime(0, t + atk, o.dec / 4);
    car.connect(e).connect(out);
    car.start(t);
    mod.start(t);
    const end = t + len + o.dec * 1.2;
    car.stop(end);
    mod.stop(end);
    car.onended = () => {
      car.disconnect();
      mod.disconnect();
      e.disconnect();
      mg.disconnect();
    };
  }
  private later(sec: number, fn: () => void) {
    return window.setTimeout(fn, sec * 1000);
  }

  /* ---------- 启动（必须在用户点击手势里调用） ---------- */
  start(cfg: AudioConfig): Promise<void> {
    if (this.starting) return this.starting;
    this.vol = { ...cfg.vol, music: cfg.vol.music ?? 0.75 };
    this.muted = cfg.muted;
    this.channel = cfg.channel;
    this.phase = cfg.phase;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    this.starting = this.ctx.resume().then(() => this.init());
    return this.starting;
  }

  private async init() {
    const ctx = this.ctx;
    // 输出链：master → 压缩器 → 补偿增益 → 限幅器 → 扬声器
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.25;
    limiter.connect(ctx.destination);
    const makeup = this.g(MAKEUP);
    makeup.connect(limiter);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -26;
    comp.knee.value = 24;
    comp.ratio.value = 3;
    comp.attack.value = 0.05;
    comp.release.value = 1;
    comp.connect(makeup);
    this.master = this.g(0);
    this.master.connect(comp);
    this.musicUser = this.g(0);
    this.engUser = this.g(0);
    this.padUser = this.g(0);
    this.sparkUser = this.g(0);
    this.musicUser.connect(this.master);
    this.engUser.connect(this.master);
    this.padUser.connect(this.master);
    this.sparkUser.connect(this.master);

    // 共享单个 4.2s 立体声卷积混响（替代 5 个独立 6~11s 卷积器，大幅降低音频线程 CPU 占用）
    const sharedRev = this.reverb(4.2, 1, this.master, 5200);
    const busRev = (wet: number, dest: AudioNode, wetScale = 1): AudioNode => {
      const input = this.g(1);
      const dryG = this.g(1 - wet);
      const wetG = this.g(wet * wetScale);
      input.connect(dryG).connect(dest);
      input.connect(wetG).connect(sharedRev);
      return input;
    };
    const revPad = busRev(0.7, this.padUser, 0.32);
    const haloOut = this.g(0.8);
    haloOut.connect(this.padUser);
    const revHalo = busRev(0.95, haloOut, 0.25);
    const revSpark = busRev(0.65, this.sparkUser, 0.32);
    const revPiano = busRev(0.35, this.sparkUser, 0.25);
    const revChime = busRev(0.7, this.master, 0.65);

    /* 1. 引擎低频：棕噪音（340Hz 低通，笔记本喇叭也听得到）+ D2 / D3 正弦 */
    const brown = this.loopNoise("brown", 6);
    const engLp = this.filt("lowpass", 340, 0.5);
    this.lfo(0.043, 240, 460, engLp.frequency);
    this.engPhase = this.g(1);
    this.engCh = this.g(1);
    const brownG = this.g(0.5);
    brown.connect(brownG).connect(engLp).connect(this.engPhase).connect(this.engCh).connect(this.engUser);
    this.sub = ctx.createOscillator();
    this.sub.frequency.value = hz("D2");
    const subG = this.g(0.1);
    this.lfo(0.07, 0.07, 0.13, subG.gain);
    this.sub.connect(subG).connect(this.engCh);
    this.sub.start();
    this.sub2 = ctx.createOscillator();
    this.sub2.frequency.value = hz("D3");
    const sub2G = this.g(0.05);
    this.lfo(0.052, 0.03, 0.07, sub2G.gain);
    this.sub2.connect(sub2G).connect(this.engCh);
    this.sub2.start();

    /* 2. 和声 pad：三角波 + 正弦，慢起慢落，低通 + 大混响 */
    this.padFilter = this.filt("lowpass", 1500, 0.3);
    this.brightCh = this.g(0);
    this.darkCh = this.g(0);
    this.padFilter.connect(this.brightCh).connect(revPad);
    this.padIn = this.padFilter;
    const darkFilter = this.filt("lowpass", 520, 0.4);
    this.lfo(0.025, 360, 760, darkFilter.frequency);
    darkFilter.connect(this.darkCh).connect(revPad);
    this.darkIn = darkFilter;

    /* 4. 光晕：升八度的纯音 → 长混响 */
    this.haloCh = this.g(0);
    this.haloCh.connect(revHalo);
    this.haloIn = this.haloCh;

    /* 3. 星光钟琴：低通 → 回声 → 混响 */
    this.sparkFilter = this.filt("lowpass", 3200, 0.2);
    this.bellCh = this.g(1);
    const delay = ctx.createDelay(2);
    delay.delayTime.value = 0.47;
    const fb = this.g(0.4);
    const delayWet = this.g(0.45);
    this.sparkFilter.connect(this.bellCh);
    this.sparkFilter.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(delayWet).connect(this.bellCh);
    this.bellCh.connect(revSpark); // 干声与湿声都在 reverb 内接到 sparkUser，且受频道电平控制
    this.bellIn = this.sparkFilter;
    this.chimeIn = revChime;
    this.dropIn = revSpark;

    /* 远方信号：稀疏钢琴 + 电台底噪 */
    this.pianoCh = this.g(0);
    const pianoLp = this.filt("lowpass", 2600, 0.7);
    pianoLp.connect(this.pianoCh).connect(revPiano); // pianoCh 是频道电平门
    this.pianoIn = pianoLp;

    this.statCh = this.g(0);
    const pink = this.loopNoise("pink", 5);
    const pinkG = this.g(0.22);
    const statBp = this.filt("bandpass", 1900, 0.8);
    const statAmp = this.g(0.5);
    this.lfo(0.13, 0.25, 0.9, statAmp.gain);
    pink.connect(pinkG).connect(statBp).connect(statAmp).connect(this.statCh).connect(this.sparkUser);
    const crackBp = this.filt("bandpass", 2800, 1);
    crackBp.connect(this.statCh);
    this.crackIn = crackBp;

    // 调台“沙”的一声
    this.tuneFilter = this.filt("bandpass", 600, 3);
    this.tuneFilter.connect(this.master);
    this.tuneBuf = this.noiseBuf("pink", 1);

    // 生成式调度：17 / 23 / 29 / 41 秒（pad）与 31 / 47 秒（深空）相互错开
    [
      { every: 17, lo: 55, hi: 66, start: 0.6 },
      { every: 23, lo: 62, hi: 74, start: 5.5 },
      { every: 29, lo: 48, hi: 62, start: 2.2 },
      { every: 41, lo: 69, hi: 81, start: 9.5 },
    ].forEach((v) => this.loop(v.every, v.start, () => this.padNote(v)));
    [
      { every: 31, lo: 40, hi: 53, start: 1.5 },
      { every: 47, lo: 46, hi: 60, start: 7.5 },
    ].forEach((v) => this.loop(v.every, v.start, () => this.darkNote(v)));

    if (typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "1") {
      const an = ctx.createAnalyser();
      an.fftSize = 2048;
      limiter.connect(an);
      const buf = new Float32Array(2048);
      (window as unknown as Record<string, unknown>).__audioDebug = {
        level: () => {
          an.getFloatTimeDomainData(buf);
          let s = 0;
          for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
          return 20 * Math.log10(Math.sqrt(s / buf.length) + 1e-9);
        },
        state: () => this.ctx.state,
        chord: () => CHORDS[this.chord].name,
        channel: () => this.channel,
      };
    }

    this.ready = true;
    this.applyChannel(this.channel, false, 0.01);
    this.applyPhase(true);
    this.scheduleChordChange();
    this.nextSpark(rnd(2, 4));
    this.nextPiano(rnd(5, 9));
    this.nextCrackle();
    // 淡入（配合画面）；先立刻铺一个和弦，让人马上确认声音正常
    const now = ctx.currentTime;
    this.musicUser.gain.value = sq(this.vol.music);
    this.engUser.gain.value = sq(this.vol.engine);
    this.padUser.gain.value = sq(this.vol.pad);
    this.sparkUser.gain.value = sq(this.vol.spark);
    this.master.gain.setValueAtTime(0, now);
    this.master.gain.linearRampToValueAtTime(this.muted ? 0 : sq(this.vol.master), now + 4.5);
    if (this.muted) {
      void this.ctx.suspend();
    } else {
      this.swell(now + 0.2);
      this.syncMusicTrack(2.5);
    }
  }

  /** 按需创建并加载音轨，避免启动时同时拉取全部 17MB MP3 */
  private ensureTrack(key: TrackKey) {
    let entry = this.tracks[key];
    if (entry) return entry;
    const el = new Audio(encodeURI(TRACK_FILES[key]));
    el.loop = key !== "arrival";
    el.preload = "none";
    const gain = this.g(0);
    entry = { el, gain };
    el.addEventListener("error", () => {
      entry!.broken = true;
    });
    if (key === "arrival") {
      el.addEventListener("ended", () => this.finishArrival());
    }
    const src = this.ctx.createMediaElementSource(el);
    src.connect(gain).connect(this.musicUser);
    this.tracks[key] = entry;
    return entry;
  }

  private targetTrackForState(): TrackKey | null {
    if (this.channel === 3) return null;
    if (this.channel === 1) return "deep";
    if (this.channel === 2) return "signal";
    return this.phase === "focus" ? "nebula" : "rest";
  }

  private syncMusicTrack(fadeSec = 3.5) {
    if (!this.ready || this.arrivalPlaying) return;
    const target = this.targetTrackForState();
    this.currentLoopTrack = target;
    if (target) this.ensureTrack(target);
    (Object.keys(this.tracks) as TrackKey[]).forEach((key) => {
      if (key === "arrival") return;
      const t = this.tracks[key];
      if (!t || t.broken) return;
      if (key === target) {
        if (t.el.paused) void t.el.play().catch(() => {});
        this.ramp(t.gain.gain, 1, fadeSec);
      } else {
        this.ramp(t.gain.gain, 0, fadeSec);
        this.later(fadeSec + 0.5, () => {
          if (this.currentLoopTrack !== key && !t.el.paused) t.el.pause();
        });
      }
    });
  }

  private finishArrival() {
    if (!this.arrivalPlaying) return;
    this.arrivalPlaying = false;
    if (this.arrivalTimer !== undefined) {
      clearTimeout(this.arrivalTimer);
      this.arrivalTimer = undefined;
    }
    const arr = this.tracks.arrival;
    if (arr) {
      this.ramp(arr.gain.gain, 0, 2.5);
      this.later(2.8, () => {
        if (!this.arrivalPlaying && !arr.el.paused) arr.el.pause();
      });
    }
    this.syncMusicTrack(4);
  }

  private loop(every: number, start: number, fn: () => void) {
    const run = () => {
      fn();
      this.timers.push(this.later(every, run));
    };
    this.timers.push(this.later(start, run));
  }

  /* ---------- 生成逻辑 ---------- */
  private padNote(v: { every: number; lo: number; hi: number }) {
    if (this.muted || this.vol.master <= 0.001 || this.vol.pad <= 0.001) return;
    if (this.levels.bright < 0.03 && this.levels.halo < 0.03) return;
    if (Math.random() < 0.12) return;
    const chord = CHORDS[this.chord];
    const pcs = [...chord.pcs];
    if (v.every >= 29 && Math.random() < 0.3) pcs.push(...chord.color);
    const note = pickInRange(pcs, v.lo, v.hi);
    if (!note) return;
    this.padVoice(hz(note), this.ctx.currentTime + rnd(0.05, 2), v.every * 0.95 + rnd(0, 3), 0.8);
  }

  private padVoice(f: number, t: number, dur: number, vel: number) {
    const a = 7;
    const r = 7.5;
    this.voice("triangle", f, t, dur, a, r, 0.16 * vel, this.padIn, -11);
    this.voice("triangle", f, t, dur, a, r, 0.16 * vel, this.padIn, 0);
    this.voice("triangle", f, t, dur, a, r, 0.16 * vel, this.padIn, 11);
    this.voice("sine", f, t, dur, a + 1, r, 0.09 * vel, this.padIn, 7);
    this.voice("sine", f * 2, t, dur, a + 2, r, 0.05 * vel, this.haloIn, -5); // 升八度光晕
  }

  private darkNote(v: { every: number; lo: number; hi: number }) {
    if (this.muted || this.vol.master <= 0.001 || this.vol.pad <= 0.001) return;
    if (this.levels.dark < 0.03) return;
    if (Math.random() < 0.1) return;
    const note = pickInRange(CHORDS[this.chord].pcs, v.lo, v.hi);
    if (!note) return;
    const f = hz(note);
    const t = this.ctx.currentTime + rnd(0.05, 2);
    [-13, 0, 13].forEach((d) => this.voice("triangle", f, t, v.every * 1.05, 12, 14, 0.2, this.darkIn, d));
  }

  /** 立即淡入一个和弦（频道切换 / 抵达时用） */
  private swell(t: number, chordIdx = this.chord) {
    const chord = CHORDS[chordIdx];
    if (this.levels.bright > 0.03) {
      ([[52, 62], [58, 68], [64, 74], [70, 79]] as [number, number][]).forEach(([lo, hi], i) => {
        const n = pickInRange(chord.pcs, lo, hi);
        if (n) this.padVoice(hz(n), t + i * 0.9, rnd(15, 19), 0.7);
      });
    }
    if (this.levels.dark > 0.03) {
      ([[40, 52], [48, 58]] as [number, number][]).forEach(([lo, hi], i) => {
        const n = pickInRange(chord.pcs, lo, hi);
        if (!n) return;
        [-13, 0, 13].forEach((d) => this.voice("triangle", hz(n), t + i * 1.4, 26, 12, 14, 0.2, this.darkIn, d));
      });
    }
  }

  private scheduleChordChange() {
    this.timers.push(
      this.later(rnd(40, 60), () => {
        this.advanceChord();
        this.scheduleChordChange();
      })
    );
  }

  private advanceChord(next?: number) {
    const n = next ?? (this.chord + 1 + Math.floor(Math.random() * 3)) % CHORDS.length;
    this.chord = n;
    if (!this.ready) return;
    this.ramp(this.sub.frequency, hz(`${CHORDS[n].root}2`), 14);
    this.ramp(this.sub2.frequency, hz(`${CHORDS[n].root}3`), 14);
    const base = this.phase === "rest" ? 2200 : 1500;
    this.ramp(this.padFilter.frequency, base * rnd(0.8, 1.25), 20);
  }

  private nextSpark(delay?: number) {
    if (this.sparkT !== undefined) clearTimeout(this.sparkT);
    const [a, b] = this.phase === "rest" ? [3.5, 8] : [10, 20];
    const d = delay ?? rnd(a, b) * (this.channel === 1 ? 1.6 : 1);
    this.sparkT = this.later(d, () => {
      this.sparkT = undefined;
      this.playSpark();
      this.nextSpark();
    });
  }

  private bellNote(n: string, vel: number, t: number) {
    this.fm(hz(n), t, 2.5, { harm: 3.01, idx: this.modIdx, dec: 3.2, peak: 0.34 * vel }, this.bellIn);
  }

  private playSpark() {
    if (this.muted || this.vol.master <= 0.001 || this.vol.spark <= 0.001) return;
    if (this.levels.bell < 0.03) return;
    let n = pick(SPARK_NOTES);
    if (n === this.lastSpark) n = pick(SPARK_NOTES);
    this.lastSpark = n;
    this.bellNote(n, rnd(0.45, 0.85), this.ctx.currentTime + 0.03);
  }

  private nextPiano(delay?: number) {
    if (this.pianoT !== undefined) clearTimeout(this.pianoT);
    this.pianoT = this.later(delay ?? rnd(18, 40), () => {
      this.pianoT = undefined;
      if (!this.muted && this.vol.master > 0.001 && this.vol.spark > 0.001 && this.levels.piano > 0.03) {
        this.fm(hz(pick(PIANO_NOTES)), this.ctx.currentTime + 0.03, 2.2, { harm: 2, idx: 1.4, dec: 3.2, peak: 0.4 * rnd(0.5, 0.9), atk: 0.012, mdec: 1.3, modType: "triangle" }, this.pianoIn);
      }
      this.nextPiano();
    });
  }

  private nextCrackle() {
    this.timers.push(
      this.later(rnd(2.5, 7), () => {
        if (!this.muted && this.vol.master > 0.001 && this.vol.spark > 0.001 && this.levels.stat > 0.03) {
          const burst = (dt: number) => {
            const s = this.ctx.createBufferSource();
            s.buffer = this.tuneBuf;
            const e = this.g(0.5);
            s.connect(e).connect(this.crackIn);
            const t = this.ctx.currentTime + dt;
            e.gain.setValueAtTime(0.5, t);
            e.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
            s.start(t, Math.random() * 0.5, 0.04);
          };
          burst(0);
          if (Math.random() < 0.4) burst(rnd(0.05, 0.2));
        }
        this.nextCrackle();
      })
    );
  }

  /* ---------- 外部控制 ---------- */
  private applyVol(fade = 0.25) {
    if (!this.ready) return;
    this.ramp(this.master.gain, this.muted ? 0 : sq(this.vol.master), fade);
    this.ramp(this.musicUser.gain, sq(this.vol.music), fade);
    this.ramp(this.engUser.gain, sq(this.vol.engine), fade);
    this.ramp(this.padUser.gain, sq(this.vol.pad), fade);
    this.ramp(this.sparkUser.gain, sq(this.vol.spark), fade);
  }

  setVolumes(v: { master: number; music?: number; engine: number; pad: number; spark: number }) {
    this.vol = { ...v, music: v.music ?? this.vol.music };
    this.applyVol(0.2);
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.suspendTimer !== undefined) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = undefined;
    }
    if (!m) {
      if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
      this.applyVol(0.6);
      if (this.ready) this.syncMusicTrack(1.5);
    } else {
      this.applyVol(0.6);
      if (this.ready && this.ctx) {
        // 淡出完成后真正挂起 AudioContext，避免卷积混响和常驻噪音源空耗 CPU
        this.suspendTimer = this.later(0.8, () => {
          this.suspendTimer = undefined;
          if (this.muted && this.ctx && this.ctx.state === "running") void this.ctx.suspend();
        });
      }
    }
  }

  private applyChannel(i: number, blip: boolean, T = 6) {
    const L = LEVELS[i];
    this.levels = L;
    this.channel = i;
    if (!this.ready) return;
    this.ramp(this.brightCh.gain, L.bright, T);
    this.ramp(this.darkCh.gain, L.dark, T);
    this.ramp(this.bellCh.gain, L.bell, T);
    this.ramp(this.pianoCh.gain, L.piano, T);
    this.ramp(this.statCh.gain, L.stat, T);
    this.ramp(this.haloCh.gain, L.halo, T);
    this.ramp(this.engCh.gain, L.engine, T);
    if (blip) this.tuneBlip();
    this.swell(this.ctx.currentTime + 0.6);
    if (L.piano > 0.5) this.nextPiano(rnd(3, 6));
    if (i === 3 && this.arrivalPlaying) this.finishArrival();
    else this.syncMusicTrack(3);
  }

  setChannel(i: number, blip = true) {
    this.applyChannel(i, blip);
  }

  private tuneBlip() {
    const t = this.ctx.currentTime + 0.02;
    const s = this.ctx.createBufferSource();
    s.buffer = this.tuneBuf;
    const e = this.g(0);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(0.22, t + 0.08);
    e.gain.setTargetAtTime(0, t + 0.08, 0.15);
    s.connect(e).connect(this.tuneFilter);
    this.tuneFilter.frequency.cancelScheduledValues(t);
    this.tuneFilter.frequency.setValueAtTime(500, t);
    this.tuneFilter.frequency.exponentialRampToValueAtTime(2600, t + 0.7);
    s.start(t, 0, 0.8);
  }

  /** 'focus'：闪烁稀疏；'rest'（含停泊）：密度提高，音色略明亮 */
  setPhase(p: "focus" | "rest") {
    this.phase = p;
    this.applyPhase(false);
  }

  private applyPhase(initial: boolean) {
    if (!this.ready) return;
    const rest = this.phase === "rest";
    const T = initial ? 0.5 : 8;
    this.ramp(this.padFilter.frequency, rest ? 2200 : 1500, T);
    this.ramp(this.sparkFilter.frequency, rest ? 5000 : 3200, initial ? 0.5 : 6);
    this.modIdx = rest ? 6.5 : 5;
    this.ramp(this.engPhase.gain, rest ? 0.55 : 1, T);
    if (!initial) {
      this.nextSpark(rest ? rnd(2, 4) : undefined);
      if (!rest && this.arrivalPlaying) this.finishArrival();
      else this.syncMusicTrack(3.5);
    }
  }

  private chime(n: string, t: number, vel: number) {
    this.fm(hz(n), t, 4, { harm: 1.5, idx: 2.2, dec: 5, peak: 0.3 * vel, atk: 0.03, mdec: 1.2 }, this.chimeIn);
  }

  /** 抵达新天体：和声淡入新和弦，伴《抵达》乐句或轻钟音 */
  arrive(chordIdx: number) {
    if (!this.ready) {
      this.chord = chordIdx;
      return;
    }
    this.advanceChord(chordIdx);
    const now = this.ctx.currentTime;
    MOTIFS[chordIdx % MOTIFS.length].forEach((n, i) => this.chime(n, now + 0.15 + i * 1.5, 1 - i * 0.15));
    this.swell(now + 1.6, chordIdx);

    const arr = this.channel !== 3 ? this.ensureTrack("arrival") : undefined;
    if (arr && !arr.broken) {
      this.arrivalPlaying = true;
      if (this.arrivalTimer !== undefined) clearTimeout(this.arrivalTimer);
      (Object.keys(this.tracks) as TrackKey[]).forEach((key) => {
        if (key === "arrival") return;
        const t = this.tracks[key];
        if (t) this.ramp(t.gain.gain, 0, 2);
      });
      arr.el.currentTime = 0;
      void arr.el.play().catch(() => {});
      this.ramp(arr.gain.gain, 1, 1.5);
      this.arrivalTimer = this.later(45, () => this.finishArrival());
    }
  }

  /** 休息结束、自动发车时的一声柔和钟响 */
  departChime() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.chime("D5", now + 0.1, 0.8);
    this.chime("A5", now + 1.2, 0.65);
  }

  /** 星际跃迁过渡音效：轻柔带通噪声推进 + 上升 D 利底亚泛音列（一次性节点，播毕即释放） */
  warpJump(durSec = 3.2) {
    if (!this.ready || this.muted) return;
    const now = this.ctx.currentTime + 0.03;
    const dur = Math.max(1.0, Math.min(4.5, durSec));

    // Soft rising bandpass wind sweep
    const src = this.ctx.createBufferSource();
    src.buffer = this.tuneBuf;
    src.loop = true;
    const bp = this.filt("bandpass", 220, 1.4);
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(1650, now + dur * 0.56);
    bp.frequency.exponentialRampToValueAtTime(340, now + dur);

    const env = this.g(0);
    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(0.16, now + dur * 0.52);
    env.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(bp).connect(env).connect(this.master);
    src.start(now);
    src.stop(now + dur + 0.08);

    // Rising D-Lydian crystal chord bloom
    const notes = ["D4", "A4", "E5", "F#5", "A5", "D6"];
    notes.forEach((n, i) => {
      const t = now + (dur * 0.12) + i * (dur * 0.11);
      this.chime(n, t, 0.42 + (i % 2) * 0.14);
    });
  }

  /** 互动音效（可点击的物件） */
  poke(kind: "rock" | "station" | "cup" | "water" | "lamp" | "journal" | "check" | "seal" | "astrolabe" | "prism") {
    if (!this.ready) return;
    const now = this.ctx.currentTime + 0.03;
    switch (kind) {
      case "rock":
        this.bellNote(pick(SPARK_NOTES), 0.9, now);
        break;
      case "station":
        ["D5", "F#5", "A5", "B5"].forEach((n, i) => this.bellNote(n, 0.75, now + i * 0.34));
        break;
      case "cup":
        this.chime("A3", now, 0.9);
        this.chime("E4", now + 0.5, 0.65);
        break;
      case "water":
        ["A5", "F#5", "D5"].forEach((n, i) => this.drop(hz(n), now + i * 0.26));
        break;
      case "lamp":
        this.lampClick(now);
        break;
      case "journal":
        this.pageTurn(now);
        this.bellNote("F#5", 0.45, now + 0.06);
        break;
      case "check":
        this.bellNote("D6", 0.42, now);
        break;
      case "seal":
        ["D5", "F#5", "A5"].forEach((n, i) => this.chime(n, now + i * 0.22, 0.72 - i * 0.1));
        break;
      case "astrolabe":
        ["D5", "A5", "F#5"].forEach((n, i) => this.bellNote(n, 0.58 - i * 0.08, now + i * 0.14));
        break;
      case "prism":
        ["F#5", "C#6", "D6"].forEach((n, i) => this.bellNote(n, 0.54 - i * 0.06, now + i * 0.12));
        break;
    }
  }

  /** 捕获罕见深空奇观时的轻柔 D 利底亚共鸣和弦（按奇观音色区分，一次性短节点零常驻开销） */
  phenomenonCapture(kind: PhenomenonId) {
    if (!this.ready || this.muted) return;
    const now = this.ctx.currentTime + 0.02;
    switch (kind) {
      case "splitting_bolide":
        ["A5", "D6", "F#6", "E6"].forEach((n, i) => this.bellNote(n, 0.62 - i * 0.08, now + i * 0.09));
        break;
      case "aurora_curtain":
        ["D5", "F#5", "A5", "C#6"].forEach((n, i) => this.chime(n, now + i * 0.16, 0.56 - i * 0.06));
        break;
      case "singularity_lens":
        this.chime("D4", now, 0.72);
        this.chime("A4", now + 0.18, 0.64);
        this.bellNote("F#5", 0.58, now + 0.36);
        break;
      case "freighter_convoy":
        // Three warm Morse-like ship-to-ship bell pulses
        ["E5", "E5", "A5"].forEach((n, i) => this.bellNote(n, 0.56 + (i === 2 ? 0.12 : 0), now + i * 0.17));
        break;
      case "resonant_pulsar":
        ["F#5", "B5", "D6", "F#6"].forEach((n, i) => this.bellNote(n, 0.54 - i * 0.05, now + i * 0.11));
        break;
      case "supernova_remnant":
        // Warm blooming Lydian shimmer chord
        this.chime("F#4", now, 0.62);
        this.chime("C#5", now + 0.16, 0.56);
        this.bellNote("A5", 0.54, now + 0.34);
        this.bellNote("D6", 0.44, now + 0.50);
        break;
      case "eclipse_transit":
        // Quiet golden coronal fifths
        this.chime("E4", now, 0.64);
        this.chime("B4", now + 0.18, 0.58);
        this.bellNote("F#5", 0.52, now + 0.36);
        break;
      case "meteor_shower":
        // Delicate cascading silver starlight arpeggio
        ["D6", "B5", "A5", "F#5", "E6"].forEach((n, i) => this.bellNote(n, 0.52 - i * 0.05, now + i * 0.085));
        break;
    }
  }

  /** 已捕获奇观再次轻触时的短促星光共鸣回应（单次轻节点，零常驻开销） */
  phenomenonPulse(kind: PhenomenonId) {
    if (!this.ready || this.muted) return;
    const now = this.ctx.currentTime + 0.015;
    switch (kind) {
      case "singularity_lens":
        this.chime("A4", now, 0.48);
        this.bellNote("D6", 0.42, now + 0.11);
        break;
      case "freighter_convoy":
        this.bellNote("E5", 0.44, now);
        this.bellNote("A5", 0.48, now + 0.16);
        break;
      case "resonant_pulsar":
        this.bellNote("F#6", 0.44, now);
        break;
      case "aurora_curtain":
        this.chime("A5", now, 0.42);
        break;
      case "splitting_bolide":
        this.bellNote("E6", 0.46, now);
        break;
      case "supernova_remnant":
        this.chime("C#5", now, 0.46);
        this.bellNote("A5", 0.40, now + 0.14);
        break;
      case "eclipse_transit":
        this.chime("B4", now, 0.46);
        this.bellNote("F#5", 0.42, now + 0.13);
        break;
      case "meteor_shower":
        this.bellNote("D6", 0.44, now);
        this.bellNote("F#6", 0.38, now + 0.09);
        break;
    }
  }

  /** 稀有宇宙事件悄然浮现时的极轻单音预兆（复用一次性短节点，零常驻节点、不改变整体电平） */
  phenomenonOmen(kind: PhenomenonId) {
    if (!this.ready || this.muted) return;
    const now = this.ctx.currentTime + 0.04;
    switch (kind) {
      case "splitting_bolide":
        this.bellNote("A5", 0.18, now);
        break;
      case "aurora_curtain":
        this.chime("D5", now, 0.2);
        break;
      case "singularity_lens":
        this.chime("A3", now, 0.22);
        break;
      case "freighter_convoy":
        this.bellNote("E5", 0.16, now);
        break;
      case "resonant_pulsar":
        this.bellNote("F#5", 0.18, now);
        break;
      case "supernova_remnant":
        this.chime("F#4", now, 0.18);
        break;
      case "eclipse_transit":
        this.chime("E4", now, 0.18);
        break;
      case "meteor_shower":
        this.bellNote("D6", 0.16, now);
        break;
    }
  }

  /** 轻触背景星图星座时的一段柔和星光琶音（复用现有 D 利底亚音阶，零额外常驻节点） */
  constellation(idx: number, lit: boolean) {
    if (!this.ready || this.muted) return;
    const now = this.ctx.currentTime + 0.02;
    if (!lit) {
      this.bellNote(SPARK_NOTES[idx % SPARK_NOTES.length], 0.36, now);
      return;
    }
    const base = idx % (SPARK_NOTES.length - 2);
    const notes = [SPARK_NOTES[base], SPARK_NOTES[base + 1], SPARK_NOTES[base + 2]];
    notes.forEach((n, i) => this.bellNote(n, 0.52 - i * 0.08, now + i * 0.16));
  }

  /** 在星图观测盘中轻触单颗星辰时的清脆星光单音 */
  starNote(starIdx: number, lit: boolean) {
    if (!this.ready || this.muted) return;
    const now = this.ctx.currentTime + 0.015;
    const note = SPARK_NOTES[starIdx % SPARK_NOTES.length];
    this.bellNote(note, lit ? 0.56 : 0.28, now);
  }

  /** 悬停尚未点亮的星座时，奏出一声短暂轻盈的利底亚玻璃星辉微鸣以回应好奇心 */
  unchartedHover(idx: number) {
    if (!this.ready || this.muted || this.vol.master <= 0.001) return;
    const nowMs = performance.now();
    if (idx === this.lastHoverIdx && nowMs - this.lastHoverAt < 360) return;
    if (nowMs - this.lastHoverAt < 130) return;
    this.lastHoverAt = nowMs;
    this.lastHoverIdx = idx;

    const now = this.ctx.currentTime + 0.01;
    const base = ((idx % 8) + 8) % 8;
    const rootNote = CURIOSITY_NOTES[base];
    const shimmerNote = CURIOSITY_NOTES[base + 2];
    this.fm(
      hz(rootNote),
      now,
      0.24,
      { harm: 2, idx: 0.38, dec: 0.48, peak: 0.068, atk: 0.014, mdec: 0.22 },
      this.chimeIn
    );
    this.fm(
      hz(shimmerNote),
      now + 0.062,
      0.28,
      { harm: 2.5, idx: 0.24, dec: 0.56, peak: 0.044, atk: 0.018, mdec: 0.18 },
      this.chimeIn
    );
  }

  private pageTurn(t: number) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.tuneBuf;
    const bp = this.filt("bandpass", 1500, 1.1);
    const e = this.g(0);
    e.gain.setValueAtTime(0.001, t);
    e.gain.linearRampToValueAtTime(0.14, t + 0.035);
    e.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    s.connect(bp).connect(e).connect(this.master);
    s.start(t, Math.random() * 0.4, 0.16);
  }

  private lampClick(t: number) {
    // 轻脆的台灯机械拨动声
    const s = this.ctx.createBufferSource();
    s.buffer = this.tuneBuf;
    const bp = this.filt("bandpass", 2200, 1.8);
    const e = this.g(0);
    e.gain.setValueAtTime(0.001, t);
    e.gain.linearRampToValueAtTime(0.32, t + 0.004);
    e.gain.exponentialRampToValueAtTime(0.001, t + 0.038);
    s.connect(bp).connect(e).connect(this.master);
    s.start(t, Math.random() * 0.4, 0.045);

    const o = this.ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(420, t);
    o.frequency.exponentialRampToValueAtTime(160, t + 0.045);
    const oe = this.g(0);
    oe.gain.setValueAtTime(0.001, t);
    oe.gain.linearRampToValueAtTime(0.16, t + 0.003);
    oe.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(oe).connect(this.master);
    o.start(t);
    o.stop(t + 0.06);
  }

  private drop(f: number, t: number) {
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    const e = this.g(0);
    e.gain.setValueAtTime(0, t);
    e.gain.linearRampToValueAtTime(0.28, t + 0.002);
    e.gain.setTargetAtTime(0, t + 0.002, 0.06);
    o.connect(e).connect(this.dropIn);
    o.start(t);
    o.stop(t + 0.6);
  }

  resumeContext() {
    if (!this.muted && this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }
}

export const audio = new AmbientEngine();
