import type { BodyKind } from "./data/bodies";

export type Lang = "en" | "zh";

export const BODY_TEXT: Record<
  BodyKind,
  {
    en: { name: string; station: string; tagline: string; blurb: string };
    zh: { name: string; station: string; tagline: string; blurb: string };
  }
> = {
  earth: {
    en: {
      name: "Earth",
      station: "Low Earth Orbit Station",
      tagline: "Origin · Pale Blue Home",
      blurb: "That pale blue dot in the porthole is where every route begins. Take your time—cargo is never in a rush.",
    },
    zh: {
      name: "地球",
      station: "近地轨道站",
      tagline: "出发地 · 蓝色的家",
      blurb: "舷窗里那颗淡蓝色的点，是所有航线开始的地方。慢慢来，货物不会着急。",
    },
  },
  moon: {
    en: {
      name: "Moon",
      station: "Tranquility Outpost",
      tagline: "Stop 1 · Sea of Tranquility",
      blurb: "Tranquility is quiet. Every quiet focus session you brought settles gently into a ring of craters here.",
    },
    zh: {
      name: "月球",
      station: "静海前哨",
      tagline: "第一站 · 静海",
      blurb: "静海很安静。你带来的专注，在这里轻轻落成一圈环形山。",
    },
  },
  mars: {
    en: {
      name: "Mars",
      station: "Red Dust Relay",
      tagline: "Stop 2 · Crimson Plains",
      blurb: "Red dust drifts slowly in the distance. Today, you have already traveled farther than yesterday.",
    },
    zh: {
      name: "火星",
      station: "赤土中转站",
      tagline: "第二站 · 赤色平原",
      blurb: "红色的尘埃在远处缓慢翻涌。今天的你，已经比昨天走得更远了。",
    },
  },
  belt: {
    en: {
      name: "Asteroid Belt",
      station: "Driftwood Waystation",
      tagline: "Stop 3 · Sea of Stones",
      blurb: "Countless stones drift in their own quiet orbits, undisturbed. You can do the same: one thing at a time.",
    },
    zh: {
      name: "小行星带",
      station: "碎石带驿站",
      tagline: "第三站 · 碎石之海",
      blurb: "无数石头各自安静地漂着，互不打扰。你也可以这样：一次只做一件事。",
    },
  },
  jupiter: {
    en: {
      name: "Jupiter",
      station: "Stormwatch Observatory",
      tagline: "Stop 4 · Giant of Clouds",
      blurb: "The Great Red Spot has turned for centuries without hurrying. Great things often take shape slowly.",
    },
    zh: {
      name: "木星",
      station: "风暴观测站",
      tagline: "第四站 · 云带巨人",
      blurb: "大红斑转了几百年，也从不着急。很大的事情，往往只是在慢慢地转。",
    },
  },
  saturn: {
    en: {
      name: "Saturn",
      station: "Ring-Edge Depot",
      tagline: "Stop 5 · The Rings",
      blurb: "The rings are made of tiny grains of ice. Small on their own, yet together they form a band of light.",
    },
    zh: {
      name: "土星",
      station: "环缘补给站",
      tagline: "第五站 · 光环",
      blurb: "光环由细小的冰粒组成。每一粒都微不足道，合在一起却是一道光。",
    },
  },
  neptune: {
    en: {
      name: "Neptune",
      station: "Deep Blue Beacon",
      tagline: "Stop 6 · Deep Azure",
      blurb: "It is far out here, and deeply blue. Anyone who makes it this far deserves a warm cup of coffee.",
    },
    zh: {
      name: "海王星",
      station: "深蓝灯塔",
      tagline: "第六站 · 深蓝",
      blurb: "这里很远，也很蓝。能走到这里的人，值得一杯热咖啡。",
    },
  },
  pluto: {
    en: {
      name: "Pluto",
      station: "Heart Glacier Outpost",
      tagline: "Stop 7 · Ice Plains",
      blurb: "The heart-shaped glacier sleeps in the far dark. To reach this place, you have already come a very long way.",
    },
    zh: {
      name: "冥王星",
      station: "心形冰原哨所",
      tagline: "第七站 · 冰原",
      blurb: "心形的冰原在远方安睡。走到这里，你已经走过了很长很长的路。",
    },
  },
};

export const CHANNEL_TEXT: Record<
  string,
  { en: { name: string; hint: string }; zh: { name: string; hint: string } }
> = {
  nebula: {
    en: { name: "Nebula", hint: "Nebula Drift while cruising, Space Station Break while docked" },
    zh: { name: "星云", hint: "航行时是《星云》主题曲，停泊时切为《休息·停泊》" },
  },
  deep: {
    en: { name: "Deep Space", hint: "Darker, slower late-night harp & strings" },
    zh: { name: "深空", hint: "《深空》更暗、更慢的深夜竖琴与弦乐" },
  },
  signal: {
    en: { name: "Signal", hint: "Distant radio texture with warm static & melody" },
    zh: { name: "远方信号", hint: "《远方信号》带收音机质感的远方电台旋律" },
  },
  silence: {
    en: { name: "Silence", hint: "Radio off—only the faint hum of the engine remains" },
    zh: { name: "静默", hint: "关掉电台配乐，只留极轻的引擎底噪" },
  },
};

export function fmtKmLocalized(km: number, lang: Lang): string {
  if (lang === "en") {
    if (km < 1e3) return `${Math.round(km).toLocaleString("en-US")} km`;
    if (km < 1e6) return `${(km / 1e3).toFixed(1)}K km`;
    if (km < 1e9) return `${(km / 1e6).toFixed(km < 1e7 ? 2 : 1)}M km`;
    return `${(km / 1e9).toFixed(2)}B km`;
  }
  if (km < 1e4) return `${Math.round(km).toLocaleString("zh-CN")} 公里`;
  if (km < 1e8) return `${(km / 1e4).toFixed(km < 1e6 ? 1 : 0)} 万公里`;
  if (km < 1e12) return `${(km / 1e8).toFixed(km < 1e9 ? 2 : 1)} 亿公里`;
  return `${(km / 1e12).toFixed(2)} 万亿公里`;
}

export function fmtDurationLocalized(sec: number, lang: Lang): string {
  const m = Math.round(sec / 60);
  if (lang === "en") {
    if (m < 1) return sec > 0 ? "< 1 min" : "0 min";
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h}h ${r}m` : `${h}h`;
  }
  if (m < 1) return sec > 0 ? "不到 1 分钟" : "0 分钟";
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} 小时 ${r} 分` : `${h} 小时`;
}

export const UI = {
  en: {
    pageTitle: "Deep Space Freight · Focus Companion",
    brand: "DEEP SPACE FREIGHT",
    introSub: "DEEP SPACE FREIGHT",
    introTitle: "Deep Space Freight",
    introDesc1: "A quiet cargo ship on a long voyage.",
    introDesc2: "Focus moves you forward; rest brings you into port.",
    introBtn: "Board & Launch",
    introHint: "Best experienced with headphones · Adjust volume to a comfortable level",
    welcomeWhisper: "Welcome aboard, Officer. Launch whenever you're ready.",
    departWhisper: (name: string) => `Departing · Bound for ${name}`,
    arriveWhisper: (name: string) => `Arrived at ${name}. Docked—tune the radio, water the plant, or tap the lights outside.`,
    arriveToastTitle: (name: string) => `Arrived at ${name}`,
    arriveToastSub: "New postcard received",
    pauseAutoWhisper: "Gently paused while you were away · Press Resume when you're back.",
    pauseWhisper: "Voyage paused.",
    resumeWhisper: "Resuming voyage.",
    stopWhisper: "Docked. Progress saved—resume anytime.",
    breakStartWhisper: (min: number) =>
      min > 0
        ? `Short break started · ${min} min docked at station. Stretch and breathe.`
        : "Short break started · Take a quick breather.",
    radioWhisper: (name: string, hint: string) => `Radio · "${name}" — ${hint}`,
    bloomWhisper: "It bloomed.",
    bloomedWhisper: "It's thriving, blooming quietly.",
    waterGrowWhispers: [
      "A new leaf is slowly unfurling…",
      "Water seeps into the soil; the leaves stretch gently.",
      "It drank the water and grew a little taller.",
    ],
    waterMoistWhisper: "The soil is still moist, and the leaves are slowly stretching.",
    cupWhispers: [
      "Just the right temperature.",
      "Warm steam drifts up; your shoulders relax a little.",
      "Good coffee for a good route.",
      "Take a sip, and look out the porthole.",
    ],
    lampOnWhisper: "Desk lamp on · A warm glow fills the console.",
    lampOffWhisper: "Desk lamp off · The starlight outside feels closer.",

    rockWhispers: [
      "A tiny stone glints in the distance, as if answering you.",
      "It slowly turns over in the dark.",
      "A pebble lights up softly, then settles back into quiet.",
    ],
    stationWhispers: [
      "The station lights flicker on, one by one.",
      "Warm light flows gently along the truss.",
      "The station blinks back at you.",
    ],
    consoleAria: "Cockpit Console",
    viewPostcard: "View",
    closeToast: "Close notification",
    exitDnd: "Exit Do Not Disturb (Esc)",
    // HUD
    hudAutoPaused: "Gently paused · Resume when ready",
    hudDockedAt: (station: string) => `Docked · ${station}`,
    hudToTarget: (paused: boolean, name: string, km: string) =>
      `${paused ? "Paused · " : ""}Bound for ${name} · ${km} left`,
    hudResting: (paused: boolean, station: string) =>
      `${paused ? "Paused · " : ""}Docked · ${station} · Take a breather`,
    btnLaunch: "Launch",
    btnPause: "Pause",
    btnResume: "Resume",
    btnSkipRest: "Depart Early",
    btnDock: "Dock",
    btnDockTitle: "Docking keeps all your progress",
    hideTime: "Hide timer",
    showTime: "Show timer",
    // Orbital Countdown Timer
    timerAria: "Focus & Break Countdown Clock",
    timerFocus: "Focus",
    timerBreak: "Break",
    timerPaused: "Paused",
    timerReady: "Ready",
    timerStart: "Start",
    timerStop: "Stop",
    timerResume: "Resume",
    timerReset: "Reset",
    timerShortBreak: (min: number) => `Short Break (${min}m)`,
    timerStartFocus: (min: number) => `Focus (${min}m)`,
    timerStoppedPrompt: "Switch to a short break?",
    timerBreakPausedPrompt: "Break paused",
    timerPhaseLeft: (h: number, m: number) =>
      h > 0 ? (m > 0 ? `${h}h ${m}m left` : `${h}h left`) : `${m}m left`,
    timerOpenPlan: "Open Captain's Log",
    timerOpenSettings: "Adjust durations in Voyage Log",
    timerCollapse: "Minimize clock",
    timerExpand: "Expand clock",
    timerDragHint: "Drag anywhere on screen",
    timerDockHome: "Return to bottom-left desk",
    timerRescueBadge: "Rescue",
    // Toolbar
    toolbarAria: "Toolbar",
    tbSound: "Sound",
    tbJournal: "Voyage Journal (24h)",
    tbTodo: "To-Do",
    tbAlbum: "Postcards",
    tbLog: "Voyage Log & Settings",
    tbDnd: "Do Not Disturb",
    tbLang: "Switch to 中文",
    tbLangLabel: "中文",
    // Drawer & Sound
    closePanel: "Close panel",
    soundTitle: "Sound",
    volMaster: "Master Volume",
    volMusic: "Radio Music",
    volEngine: "Engine Hum",
    volPad: "Ambient Pad",
    volSpark: "Starlight Chimes",
    mutedLabel: "Muted · Click to Unmute",
    muteLabel: "Mute",
    radioChannels: "Radio Channels",
    dockedOnlyHint: "The radio stays quiet during flight—switch channels while docked.",
    // Todo
    todoTitle: "Today's Tasks",
    todoPlaceholder: "What to focus on this leg?",
    todoAdd: "Add",
    todoEmpty: "No tasks yet. Jot down one small thing—a little starlight will spark when you finish it.",
    todoDoneCount: (done: number, total: number) => `${done} / ${total} completed`,
    todoClearDone: "Clear completed",
    todoUncheck: (t: string) => `Mark incomplete: ${t}`,
    todoCheck: (t: string) => `Complete: ${t}`,
    todoDelete: (t: string) => `Delete: ${t}`,
    // Log & Settings
    logTitle: "Voyage Log",
    logToday: "Today",
    logFocus: "Focus Time",
    logDistance: "Distance",
    logLegs: "Legs Completed",
    logCurrent: "Current Location",
    logNext: (name: string) => `Next: ${name}`,
    logTotal: "All-Time",
    logTotalFocus: "Total Focus",
    logTotalDist: "Total Distance",
    logUnlocked: "Bodies Unlocked",
    logLaps: (lap: number) => `${lap} full ${lap === 1 ? "tour" : "tours"} completed`,
    logSettings: "Voyage Settings",
    logDebugNote: "Debug mode: 10s focus, 5s break, separate save.",
    setFocusMin: "Focus Duration",
    setBreakMin: "Break Duration",
    minUnit: "min",
    setDecrease: (l: string) => `Decrease ${l}`,
    setIncrease: (l: string) => `Increase ${l}`,
    setNextLegHint: "New durations apply on the next leg.",
    setAutoPause: "Pause gently when switching tabs",
    setAutoPauseDesc: "Leaving the tab pauses without losing any progress",
    setShowTime: "Show timer digits",
    setShowTimeDesc: "You can also click the time below the porthole",
    setReducedMotion: "Parallax and particle speed reduced to match system motion settings.",
    // Album & Postcard
    postcardTitle: "Postcard",
    albumTitle: "Postcard Album",
    backToAlbum: "← Back to Album",
    flipToFront: "Flip to front",
    flipToBack: "Flip to back",
    postcardHeader: "DEEP SPACE FREIGHT",
    arrivedOn: (date: string) => `Arrived on ${date}`,
    routeDist: (dist: string) => `Route distance: ${dist}`,
    originLabel: "Origin",
    flipHint: "Click the postcard to flip and read the back",
    albumDesc: (count: number, total: number) =>
      `Receive a new postcard whenever you arrive at a new celestial body. Collected ${count} / ${total}`,
    viewPostcardAria: (name: string) => `View ${name} postcard`,
    lockedAria: "Not yet reached",
    lockedLabel: "Uncharted",
    postcardAlt: (kind: string) => `${kind} postcard illustration`,
    // Cockpit
    miniCruising: "CRUISE",
    miniRest: "PORT",
    miniIdle: "DOCK",
    radioAria: "Radio: click to switch channel",
    lampAria: "Desk lamp: click to toggle light",
    plantAria: "Plant: click to water",
    cupAria: "Coffee cup: click to take a sip",
    journalAria: "Voyage Journal: click to open 24h checklist",
  },
  zh: {
    pageTitle: "深空货运 · 专注陪伴",
    brand: "深空货运",
    introSub: "DEEP SPACE FREIGHT",
    introTitle: "深空货运",
    introDesc1: "一艘长途货运飞船，一段安静的航程。",
    introDesc2: "专注就是向前，休息就是靠港。",
    introBtn: "点击启航",
    introHint: "建议佩戴耳机，音量调到舒适即可",
    welcomeWhisper: "欢迎登舰，值班员。准备好了就出发。",
    departWhisper: (name: string) => `出发 · 前往 ${name}`,
    arriveWhisper: (name: string) => `抵达 ${name}。靠港了，可以摸摸收音机、浇浇花，也能点点窗外的灯和石头。`,
    arriveToastTitle: (name: string) => `抵达 ${name}`,
    arriveToastSub: "收到一张新的明信片",
    pauseAutoWhisper: "已为你温和暂停，回来后点“继续”就好。",
    pauseWhisper: "航行已暂停。",
    resumeWhisper: "继续航行。",
    stopWhisper: "已停靠。航程已保存，随时可以继续。",
    breakStartWhisper: (min: number) =>
      min > 0
        ? `短休开始 · 靠港休整 ${min} 分钟，起身放松一下吧。`
        : "短休开始 · 靠港歇一会儿。",
    radioWhisper: (name: string, hint: string) => `收音机 · 「${name}」 ${hint}`,
    bloomWhisper: "它开花了。",
    bloomedWhisper: "它长得很好，花开得安安静静。",
    waterGrowWhispers: [
      "一片新叶正在慢慢展开……",
      "水渗进土里，叶子悄悄舒展。",
      "它喝到水了，慢慢长高了一点。",
    ],
    waterMoistWhisper: "土还是润润的，叶子正在慢慢舒展。",
    cupWhispers: [
      "温度刚刚好。",
      "热气慢慢散开，肩膀也松了一点。",
      "好咖啡，配一段好航线。",
      "喝一口，再看看窗外。",
    ],
    lampOnWhisper: "台灯亮了，操作台落下一片暖光。",
    lampOffWhisper: "台灯关了，窗外的星光显得更近了一些。",

    rockWhispers: [
      "小石头在远处闪了一下，像是在回应你。",
      "它慢慢转了个身。",
      "一粒碎石轻轻亮起，又安静下来。",
    ],
    stationWhispers: [
      "站台的灯一盏一盏亮了起来。",
      "灯光顺着桁架缓缓流过。",
      "站台向你眨了眨眼。",
    ],
    consoleAria: "驾驶舱操作台",
    viewPostcard: "翻看",
    closeToast: "关闭提示",
    exitDnd: "退出勿扰模式（Esc）",
    // HUD
    hudAutoPaused: "已为你温和暂停 · 回来就继续",
    hudDockedAt: (station: string) => `停泊 · ${station}`,
    hudToTarget: (paused: boolean, name: string, km: string) =>
      `${paused ? "暂停 · " : ""}前往 ${name} · 还有 ${km}`,
    hudResting: (paused: boolean, station: string) =>
      `${paused ? "暂停 · " : ""}停泊 · ${station} · 休息一会儿`,
    btnLaunch: "出发",
    btnPause: "暂停",
    btnResume: "继续",
    btnSkipRest: "提前出发",
    btnDock: "停靠",
    btnDockTitle: "停下不会扣除任何进度",
    hideTime: "隐藏时间",
    showTime: "显示时间",
    // Orbital Countdown Timer
    timerAria: "专注与短休倒计时表",
    timerFocus: "专注",
    timerBreak: "短休",
    timerPaused: "已暂停",
    timerReady: "就绪",
    timerStart: "开始",
    timerStop: "停止",
    timerResume: "继续",
    timerReset: "重置",
    timerShortBreak: (min: number) => `短休 (${min}分)`,
    timerStartFocus: (min: number) => `专注 (${min}分)`,
    timerStoppedPrompt: "要切换为短休计时吗？",
    timerBreakPausedPrompt: "短休已暂停",
    timerPhaseLeft: (h: number, m: number) =>
      h > 0 ? (m > 0 ? `余 ${h}小时${m}分` : `余 ${h}小时`) : `余 ${m}分`,
    timerOpenPlan: "打开舰长手账",
    timerOpenSettings: "在航行日志中调整时长",
    timerCollapse: "收起计时表",
    timerExpand: "展开计时表",
    timerDragHint: "按住可拖到屏幕任意位置",
    timerDockHome: "放回左下角操作台",
    timerRescueBadge: "急救",
    // Toolbar
    toolbarAria: "工具栏",
    tbSound: "声音",
    tbJournal: "航行手账（24h 规程）",
    tbTodo: "待办",
    tbAlbum: "明信片图鉴",
    tbLog: "航行日志与设置",
    tbDnd: "勿扰模式",
    tbLang: "Switch to English",
    tbLangLabel: "EN",
    // Drawer & Sound
    closePanel: "关闭面板",
    soundTitle: "声音",
    volMaster: "总音量",
    volMusic: "电台配乐",
    volEngine: "引擎低频",
    volPad: "和声 Pad",
    volSpark: "星光闪烁",
    mutedLabel: "已静音 · 点击恢复",
    muteLabel: "静音",
    radioChannels: "收音机频道",
    dockedOnlyHint: "航行途中收音机会安静地守着，停泊时再来换台。",
    // Todo
    todoTitle: "今日待办",
    todoPlaceholder: "这一程想做什么？",
    todoAdd: "添加",
    todoEmpty: "还没有待办。写下一件小事，完成时会亮起一点光。",
    todoDoneCount: (done: number, total: number) => `已完成 ${done} / ${total}`,
    todoClearDone: "收起已完成",
    todoUncheck: (t: string) => `取消完成：${t}`,
    todoCheck: (t: string) => `完成：${t}`,
    todoDelete: (t: string) => `删除：${t}`,
    // Log & Settings
    logTitle: "航行日志",
    logToday: "今日",
    logFocus: "专注",
    logDistance: "航行里程",
    logLegs: "完成航段",
    logCurrent: "当前位置",
    logNext: (name: string) => `下一站 ${name}`,
    logTotal: "累计",
    logTotalFocus: "累计专注",
    logTotalDist: "已航行里程",
    logUnlocked: "已解锁天体",
    logLaps: (lap: number) => `已完成 ${lap} 圈巡游`,
    logSettings: "航行设置",
    logDebugNote: "调试模式：专注 10 秒，休息 5 秒，存档独立保存。",
    setFocusMin: "专注时长",
    setBreakMin: "休息时长",
    minUnit: "分",
    setDecrease: (l: string) => `${l}减少`,
    setIncrease: (l: string) => `${l}增加`,
    setNextLegHint: "新的时长会在下一段航程生效。",
    setAutoPause: "切换标签页时温和暂停",
    setAutoPauseDesc: "离开页面只会暂停，不扣任何进度",
    setShowTime: "显示计时数字",
    setShowTimeDesc: "也可以直接点击窗前的时间来切换",
    setReducedMotion: "已根据系统的“减少动态效果”降低视差与粒子速度。",
    // Album & Postcard
    postcardTitle: "明信片",
    albumTitle: "明信片图鉴",
    backToAlbum: "← 返回图鉴",
    flipToFront: "翻到正面",
    flipToBack: "翻到背面",
    postcardHeader: "深空货运 · 明信片",
    arrivedOn: (date: string) => `抵达于 ${date}`,
    routeDist: (dist: string) => `折算航程 ${dist}`,
    originLabel: "起点",
    flipHint: "点击明信片，翻到背面读一读",
    albumDesc: (count: number, total: number) =>
      `每抵达一个新的天体，就会收到一张明信片。已收集 ${count} / ${total}`,
    viewPostcardAria: (name: string) => `查看${name}明信片`,
    lockedAria: "尚未解锁",
    lockedLabel: "尚未抵达",
    postcardAlt: (kind: string) => `${kind} 明信片插画`,
    // Cockpit
    miniCruising: "巡航",
    miniRest: "靠港",
    miniIdle: "停泊",
    radioAria: "收音机：点击切换频道",
    lampAria: "台灯：点击开关灯光",
    plantAria: "小植物：点击浇水",
    cupAria: "咖啡杯：点击喝一口",
    journalAria: "航行手账：点击翻开 24 小时规程",
  },
} as const;
