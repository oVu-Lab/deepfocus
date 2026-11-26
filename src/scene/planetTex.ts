import type { BodyKind } from "../data/bodies";

/**
 * 程序化行星贴图（球面 3D 噪声 → 等距柱面贴图）
 *
 * 与旧版的区别：
 *  - 噪声直接在单位球面上采样（3D Perlin），横向天然无缝、两极不挤压；
 *  - 渐进式多级分辨率 256 → 512 → 1024 → 2048（宽），先出粗图，再逐级细化；
 *  - 生成放在 Web Worker 池（Blob URL，不依赖额外文件）；Worker 不可用时退回主线程分帧；
 *  - 每级贴图按自身分辨率做"带限"（只叠加不会混叠的八度），海岸线 / 陨石坑边缘按局部梯度做抗锯齿；
 *  - 除反照率外还输出：地形坡度（用于实时浮雕光照）、海面掩码（高光）、城市灯光、独立的云层。
 */

export type PlanetKind = Exclude<BodyKind, "belt">;

export interface TexLevel {
  w: number;
  h: number;
  /** RGBA8（小端打包）：RGB = 反照率，A = 海面/镜面掩码 */
  px: Uint32Array;
  /** 打包：R = 东向坡度+128，G = 北向坡度+128，B = 城市灯光；气态巨行星为 null */
  ax: Uint32Array | null;
  /** 云层密度（仅地球） */
  cl: Uint8Array | null;
}

export interface PlanetTex {
  kind: PlanetKind;
  /** 已完成的分辨率级别，按宽度升序 */
  levels: TexLevel[];
  /** 0~1 */
  progress: number;
  done: boolean;
  /** 每完成一级 +1，渲染器据此判断缓存是否失效 */
  version: number;
}

export const LEVEL_WIDTHS = [256, 512, 1024, 2048];
/** 无 Worker 时（主线程分帧）最高只生成到这一级，避免占用过久 */
const MAIN_THREAD_MAX_W = 1024;

/* ======================================================================
 * 生成内核：必须是完全自包含的函数（不引用任何外部变量），
 * 因为它会被 toString() 之后塞进 Blob Worker；同一份代码也用于主线程回退。
 * ====================================================================== */
export function kernelFactory() {
  const TAU = Math.PI * 2;
  const HALF_PI = Math.PI / 2;

  /* ---------- 3D Perlin 噪声 ---------- */
  const perm = new Uint8Array(512);
  {
    let s = 987654321;
    const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  }
  const lerpN = (t: number, a: number, b: number) => a + t * (b - a);
  const grad = (h: number, x: number, y: number, z: number) => {
    h &= 15;
    const u = h < 8 ? x : y;
    const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  };
  function noise(x: number, y: number, z: number): number {
    let X = Math.floor(x);
    let Y = Math.floor(y);
    let Z = Math.floor(z);
    x -= X;
    y -= Y;
    z -= Z;
    X &= 255;
    Y &= 255;
    Z &= 255;
    const u = x * x * x * (x * (x * 6 - 15) + 10);
    const v = y * y * y * (y * (y * 6 - 15) + 10);
    const w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = perm[X] + Y;
    const AA = perm[A] + Z;
    const AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y;
    const BA = perm[B] + Z;
    const BB = perm[B + 1] + Z;
    return lerpN(
      w,
      lerpN(
        v,
        lerpN(u, grad(perm[AA], x, y, z), grad(perm[BA], x - 1, y, z)),
        lerpN(u, grad(perm[AB], x, y - 1, z), grad(perm[BB], x - 1, y - 1, z))
      ),
      lerpN(
        v,
        lerpN(u, grad(perm[AA + 1], x, y, z - 1), grad(perm[BA + 1], x - 1, y, z - 1)),
        lerpN(u, grad(perm[AB + 1], x, y - 1, z - 1), grad(perm[BB + 1], x - 1, y - 1, z - 1))
      )
    );
  }

  /** 当前这一级贴图能表达的最高噪声频率（单位球半径 = 1），超过的八度直接丢弃（带限） */
  let FMAX = 16;
  let curW = 256;

  /** 分形噪声，返回约 [-1,1] */
  function fbm(x: number, y: number, z: number, f: number, oct: number, gain = 0.5): number {
    let s = 0;
    let a = 1;
    let t = 0;
    for (let i = 0; i < oct; i++) {
      if (i > 0 && f > FMAX) break;
      s += a * noise(x * f + i * 13.37, y * f + i * 7.13, z * f + i * 3.71);
      t += a;
      a *= gain;
      f *= 2.03;
    }
    return s / t;
  }
  /** 脊状噪声，返回约 [0,1] */
  function ridge(x: number, y: number, z: number, f: number, oct: number): number {
    let s = 0;
    let a = 1;
    let t = 0;
    for (let i = 0; i < oct; i++) {
      if (i > 0 && f > FMAX) break;
      let n = 1 - Math.abs(noise(x * f + i * 5.31, y * f + i * 9.17, z * f + i * 2.77));
      n *= n;
      s += a * n;
      t += a;
      a *= 0.5;
      f *= 2.1;
    }
    return s / t;
  }

  const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
  const ss = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const wrapPi = (d: number) => d - TAU * Math.round(d / TAU);

  /* ---------- 颜色输出寄存器 ---------- */
  let cr = 0;
  let cg = 0;
  let cb = 0;
  const setC = (r: number, g: number, b: number) => {
    cr = r;
    cg = g;
    cb = b;
  };
  const mixC = (r: number, g: number, b: number, t: number) => {
    cr += (r - cr) * t;
    cg += (g - cg) * t;
    cb += (b - cb) * t;
  };
  /** 色带：[t0,r,g,b, t1,r,g,b, ...] */
  function ramp(st: number[], t: number) {
    const n = st.length;
    if (t <= st[0]) {
      cr = st[1];
      cg = st[2];
      cb = st[3];
      return;
    }
    for (let i = 4; i < n; i += 4) {
      if (t <= st[i]) {
        const k = (t - st[i - 4]) / (st[i] - st[i - 4]);
        cr = st[i - 3] + (st[i + 1] - st[i - 3]) * k;
        cg = st[i - 2] + (st[i + 2] - st[i - 2]) * k;
        cb = st[i - 1] + (st[i + 3] - st[i - 1]) * k;
        return;
      }
    }
    cr = st[n - 3];
    cg = st[n - 2];
    cb = st[n - 1];
  }

  /* ---------- 整数哈希（陨石坑格点用） ---------- */
  function hash3(ix: number, iy: number, iz: number, s: number): number {
    let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 1274126177) + Math.imul(s, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h = Math.imul(h ^ (h >>> 16), 2246822519);
    h ^= h >>> 15;
    return h >>> 0;
  }

  /**
   * 陨石坑场：多个尺度的 3D 格点，每格至多一个坑（只检查最近的 8 格）。
   * sc = [频率, 最小半径, 最大半径, 出现概率, 盐值, ...]（半径单位：格）。
   * 返回高度（单位球半径尺度，坑深≈0.34×坑半径），并把"新鲜坑亮度"写入 crBright。
   */
  let crBright = 0;
  function craters(x: number, y: number, z: number, sc: number[], mareMask: number): number {
    let h = 0;
    crBright = 0;
    const texel = TAU / curW;
    for (let k = 0; k < sc.length; k += 5) {
      const f = sc[k];
      const rmin = sc[k + 1];
      const rmax = sc[k + 2];
      const prob = sc[k + 3];
      const salt = sc[k + 4];
      const gx = x * f;
      const gy = y * f;
      const gz = z * f;
      const bx = Math.floor(gx - 0.5);
      const by = Math.floor(gy - 0.5);
      const bz = Math.floor(gz - 0.5);
      // 月海会"淹没"小坑
      const flood = f > 8 ? 1 - 0.7 * mareMask : 1 - 0.3 * mareMask;
      for (let dz = 0; dz < 2; dz++) {
        for (let dy = 0; dy < 2; dy++) {
          for (let dx = 0; dx < 2; dx++) {
            const ix = bx + dx;
            const iy = by + dy;
            const iz = bz + dz;
            const hh = hash3(ix, iy, iz, salt);
            if (((hh >>> 20) & 1023) / 1024 > prob) continue;
            const rad = rmin + (((hh >>> 10) & 1023) / 1024) * (rmax - rmin);
            const radW = rad / f;
            if (radW < texel * 2.2) continue; // 小于 ~2 个纹素的坑会混叠，直接略过
            const h2 = hash3(iy + 17, iz - 5, ix + 3, salt + 101);
            const cx = ix + 0.2 + 0.6 * ((h2 & 1023) / 1024);
            const cy = iy + 0.2 + 0.6 * (((h2 >>> 10) & 1023) / 1024);
            const cz = iz + 0.2 + 0.6 * (((h2 >>> 20) & 1023) / 1024);
            const ddx = gx - cx;
            const ddy = gy - cy;
            const ddz = gz - cz;
            const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
            const reach = rad * 1.35;
            if (d2 > reach * reach) continue;
            const d = Math.sqrt(d2) / rad;
            let p: number;
            if (d < 1) {
              p = -(1 - d * d) * 0.34 + 0.1 * Math.exp(-(((d - 1) / 0.16) ** 2));
              if (radW > 0.05) p += 0.09 * Math.exp(-((d / 0.2) ** 2)); // 大坑的中央峰
            } else {
              p = 0.1 * Math.exp(-(((d - 1) / 0.16) ** 2)) + 0.03 * Math.exp(-(d - 1) * 4);
            }
            h += p * radW * flood;
            if (((hh >>> 4) & 255) < 36) crBright += ss(1.35, 0.95, d) * 0.5; // 新鲜坑的亮色溅射物
          }
        }
      }
    }
    return h;
  }

  /* ======================================================================
   * 各天体着色器
   * 高度函数 height(x,y,z,lat,lon) → h；颜色函数 color(...) 通过 cr/cg/cb 输出，
   * 并通过 oSpec / oLight 输出海面掩码 / 城市灯光。
   * ====================================================================== */
  let oSpec = 0;
  let oLight = 0;

  /* ---------- 地球 ---------- */
  const SEA = 0.12;
  const EARTH_OCEAN = [0, 98, 150, 166, 0.14, 58, 110, 146, 0.5, 34, 76, 120, 1, 16, 38, 78];
  const EARTH_LAND = [0, 178, 156, 120, 0.3, 152, 142, 100, 0.55, 104, 124, 78, 0.8, 66, 94, 64, 1, 52, 80, 58];
  function earthHeight(x: number, y: number, z: number): number {
    const qx = fbm(x + 1.7, y + 9.2, z + 3.3, 1.6, 3);
    const qy = fbm(x + 8.3, y + 2.8, z + 5.1, 1.6, 3);
    const qz = fbm(x + 4.1, y + 6.6, z + 7.7, 1.6, 3);
    const w = 0.34;
    const c = fbm(x + w * qx + 11, y + w * qy + 3, z + w * qz + 5, 1.15, 9, 0.52);
    if (c <= SEA) return c;
    const mt = ridge(x + 2, y + 5, z + 9, 3.2, 6);
    return c + 0.13 * mt * ss(SEA, SEA + 0.22, c);
  }
  function earthColor(x: number, y: number, z: number, lat: number, h: number, gm: number) {
    const e = h - SEA;
    const gw = Math.max(gm * 1.3, 0.0015);
    const m = ss(-gw, gw, e); // 海陆掩码：按局部梯度加宽，海岸线始终带 ~2 纹素的抗锯齿
    const al = Math.abs(lat) / HALF_PI;
    const n1 = fbm(x + 2.2, y + 6.1, z + 9.3, 2.4, 5);
    const ice = ss(0.79, 0.87, al + n1 * 0.09);
    // 海洋
    const dd = fbm(x + 11, y + 3, z + 5, 1.15, 3); // 低频深度：避免高频海岸噪声在海面上形成"烟雾"
    const shallow = Math.exp(Math.min(e, 0) * 16);
    ramp(EARTH_OCEAN, clamp((SEA - dd) * 2.4 + 0.1, 0, 1) * (1 - shallow * 0.92));
    const od = fbm(x + 5.1, y + 1.3, z + 2.9, 3, 2) * 4;
    cr += od * 0.5;
    cg += od * 0.8;
    cb += od;
    const oR = cr;
    const oG = cg;
    const oB = cb;
    // 陆地：湿度由噪声 + 纬度带（副热带干旱带、赤道湿润带）决定
    let wet = 0.68 + n1 * 1.4 - 0.6 * Math.exp(-(((al - 0.3) / 0.14) ** 2)) + 0.25 * Math.exp(-(((al - 0.05) / 0.1) ** 2));
    wet = clamp(wet + fbm(x + 7, y + 3, z + 1, 10, 3) * 0.25, 0, 1);
    ramp(EARTH_LAND, wet);
    mixC(128, 128, 108, ss(0.58, 0.78, al + n1 * 0.08) * 0.85); // 苔原
    const rock = ss(0.1, 0.34, e + fbm(x + 3, y + 8, z + 4, 12, 3) * 0.05);
    mixC(122, 110, 98, rock * 0.9);
    mixC(228, 232, 238, ss(0.38, 0.5, e - al * 0.12) * 0.9);
    const lR = cr;
    const lG = cg;
    const lB = cb;
    cr = oR + (lR - oR) * m;
    cg = oG + (lG - oG) * m;
    cb = oB + (lB - oB) * m;
    mixC(236, 240, 246, ice);
    oSpec = (1 - m) * (1 - ice);
    // 城市灯光：沿海岸、低中纬度聚集；高频噪声做出一粒粒的灯点
    let light = 0;
    if (m > 0.02 && ice < 0.5 && al < 0.74) {
      const cluster = ss(0.18, 0.55, fbm(x + 6.6, y + 1.1, z + 8.1, 4.2, 4) + 0.35 * Math.exp(-Math.max(e, 0) * 9));
      const speck = ss(0.1, 0.5, noise(x * 46 + 3.3, y * 46 + 1.7, z * 46 + 6.1) * (FMAX > 46 ? 1 : 0.5) + noise(x * 21 + 1, y * 21 + 2, z * 21 + 3) * 0.5);
      light = m * cluster * (0.18 + 0.82 * speck) * (1 - rock) * ss(0.74, 0.5, al);
    }
    oLight = light;
  }
  function earthCloud(x: number, y: number, z: number, lat: number): number {
    const wx = fbm(x + 5.5, y + 1.5, z + 8, 1.3, 3);
    const wy = fbm(x + 2.5, y + 7.5, z + 3, 1.3, 3);
    const wz = fbm(x + 9.5, y + 4.5, z + 6, 1.3, 3);
    const base = fbm(x + 0.55 * wx + 2, y + 0.55 * wy + 5, z + 0.55 * wz + 1, 2, 8, 0.55);
    const bias = 0.16 * Math.cos(lat * 6);
    let d = ss(-0.03, 0.32, base + bias - 0.02);
    d *= 0.78 + 0.22 * ss(-0.2, 0.4, noise(x * 14 + 1.1, y * 14 + 4.4, z * 14 + 2.2));
    return d;
  }

  /* ---------- 月球 ---------- */
  // 4 档精选陨石坑尺度（比原 5 档少一整层采样，更快且避免密集泥点感）
  const MOON_CR = [2.8, 0.18, 0.3, 0.22, 11, 6.2, 0.18, 0.33, 0.32, 23, 14, 0.18, 0.33, 0.36, 37, 30, 0.18, 0.33, 0.38, 53];
  // 7 个经典环形月海盆地：[nx, ny, nz, cos角半径, 权重]（单位球面点积，远快于多层 fbm）
  const MOON_BASINS = [
    -0.28, 0.34, 0.898, 0.875, 1.0, // 雨海型主盆地
    0.22, 0.26, 0.94, 0.918, 0.92, // 澄海型圆盆
    0.46, 0.08, 0.884, 0.905, 0.95, // 静海型平滑玄武平原
    0.72, 0.24, 0.651, 0.955, 0.88, // 危海型独立小圆海
    -0.62, 0.05, 0.783, 0.86, 0.84, // 风暴洋型西侧广海
    -0.12, -0.26, 0.958, 0.925, 0.82, // 云海型南侧月海
    0.28, -0.22, -0.934, 0.915, 0.78, // 背面盆地（自转时同样优雅）
  ];
  // 两座标志性亮辐射纹撞击坑中心（类第谷 / 哥白尼）
  const MOON_RAYS = [
    -0.16, -0.58, 0.799, 0.62, 0.0, // 南高地星芒辐射坑
    -0.36, 0.12, 0.925, 0.72, 2.1, // 西侧亮环坑
  ];
  function mareAt(x: number, y: number, z: number): number {
    // 单次 3 八度海岸扰动（比旧版 4 次 fbm 共 10 八度省约 70% 算力）
    const w = fbm(x + 2.4, y + 5.7, z + 1.9, 2.3, 3) * 0.055;
    let best = 0;
    for (let i = 0; i < MOON_BASINS.length; i += 5) {
      const dot = x * MOON_BASINS[i] + y * MOON_BASINS[i + 1] + z * MOON_BASINS[i + 2] + w;
      const c0 = MOON_BASINS[i + 3];
      if (dot > c0 - 0.09) {
        const m = ss(c0 - 0.085, c0 + 0.045, dot) * MOON_BASINS[i + 4];
        if (m > best) best = m;
      }
    }
    return best;
  }
  let lastAux = 0;
  function moonHeight(x: number, y: number, z: number): number {
    const mare = mareAt(x, y, z);
    lastAux = mare;
    // 月海边缘微微隆起的环形山脉带（如亚平宁山脉），月海内部平滑静谧
    const mareRim = mare * (1 - mare) * 4;
    const t = fbm(x + 4, y + 2, z + 9, 3.2, 5, 0.5);
    const cr = craters(x, y, z, MOON_CR, mare) * 0.62;
    return t * 0.022 * (1 - 0.74 * mare) + mareRim * 0.0085 + cr;
  }
  function moonColor(x: number, y: number, z: number, h: number, mare: number) {
    const mott = fbm(x + 8, y + 3, z + 1, 4.8, 4);
    const fine = noise(x * 18 + 3.1, y * 18 + 6.7, z * 18 + 1.4);
    const mareRim = mare * (1 - mare) * 4;

    // 珠玉银白高地（抵消光照表暖黄偏色，呈现澄澈月华感）
    const hiBase = 212 + mott * 18 + fine * 5 + mareRim * 14;
    const hR = hiBase * 0.985;
    const hG = hiBase * 1.0;
    const hB = hiBase * 1.045;

    // 静海玄武岩：柔和靛灰蓝调（非脏褐黑斑），内部带细微熔岩流明暗变化
    const lava = 114 + mott * 16 + fine * 4;
    const mR = lava * 0.94;
    const mG = lava * 0.99;
    const mB = lava * 1.13;

    setC(hR + (mR - hR) * mare, hG + (mG - hG) * mare, hB + (mB - hB) * mare);

    // 标志性羽状银白辐射纹（仅在坑周小锥角内计算，开销极低）
    let ray = 0;
    for (let i = 0; i < MOON_RAYS.length; i += 5) {
      const rx = MOON_RAYS[i];
      const ry = MOON_RAYS[i + 1];
      const rz = MOON_RAYS[i + 2];
      const d = x * rx + y * ry + z * rz;
      const minD = MOON_RAYS[i + 3];
      if (d > minD) {
        const core = ss(0.992, 0.9992, d);
        const fall = ss(minD, 0.995, d);
        const ang = Math.atan2(y - ry * d, x - rx * d) + MOON_RAYS[i + 4];
        const streaks = 0.5 + 0.28 * Math.cos(ang * 7) + 0.22 * Math.cos(ang * 13 + 1.1) + 0.16 * Math.sin(ang * 5 - 0.7);
        ray += core * 0.65 + fall * fall * ss(0.45, 0.92, streaks) * 0.36;
      }
    }

    // 柔和地形微调 + 新鲜陨石坑银亮坑缘
    const hShift = clamp(h * 82, -12, 14);
    const bright = clamp(crBright * 18 + ray * 36, 0, 44);
    cr += hShift + bright * 0.96;
    cg += hShift + bright * 0.99;
    cb += hShift + bright * 1.05;
  }

  /* ---------- 火星 ---------- */
  const MARS_CR = [2.4, 0.3, 0.42, 0.3, 11, 6, 0.22, 0.4, 0.38, 12, 13, 0.2, 0.4, 0.42, 13, 28, 0.2, 0.4, 0.45, 14];
  // 火山：[经度, 纬度, 半径, 高度]
  const MARS_VOL = [-2.34, 0.32, 0.1, 0.034, -1.96, 0.02, 0.07, 0.022, -1.78, 0.03, 0.07, 0.02, -1.62, 0.0, 0.07, 0.02, -2.0, 0.42, 0.08, 0.01];
  function marsHeight(x: number, y: number, z: number, lat: number, lon: number): number {
    const dich = fbm(x + 1, y + 7, z + 3, 0.9, 3);
    let h = fbm(x + 5, y + 2, z + 8, 2.2, 8, 0.52) * 0.05 + dich * 0.05;
    h += craters(x, y, z, MARS_CR, 0) * (dich > 0 ? 1 : 0.55);
    const cl = Math.cos(lat);
    for (let k = 0; k < MARS_VOL.length; k += 4) {
      const dx = wrapPi(lon - MARS_VOL[k]) * cl;
      const dy = lat - MARS_VOL[k + 1];
      const q = (dx * dx + dy * dy) / (MARS_VOL[k + 2] * MARS_VOL[k + 2]);
      if (q < 6) {
        h += MARS_VOL[k + 3] * Math.exp(-q * 0.9);
        if (k === 0) h -= 0.008 * Math.exp(-q * 40); // 奥林帕斯火山口
      }
    }
    // 水手谷
    const lm = ss(-1.95, -1.7, lon) * ss(-0.55, -0.85, lon);
    if (lm > 0) {
      const lc = -0.14 + 0.03 * Math.sin(lon * 6) + fbm(x + 3, y + 3, z + 3, 2.5, 2) * 0.03;
      const dy = (lat - lc) / 0.034;
      h -= 0.05 * lm * Math.exp(-dy * dy) * (0.7 + 0.3 * fbm(x + 1, y + 9, z + 4, 9, 2));
    }
    // 希腊平原（大型撞击盆地）
    const hd = Math.hypot(wrapPi(lon - 1.2) * cl, lat + 0.72) / 0.2;
    if (hd < 1.4) h -= 0.03 * (1 - ss(0.6, 1.1, hd));
    return h;
  }
  const MARS_RAMP = [0, 128, 74, 56, 0.35, 168, 100, 74, 0.7, 196, 138, 104, 1, 212, 164, 126];
  function marsColor(x: number, y: number, z: number, lat: number, h: number) {
    const al = Math.abs(lat) / HALF_PI;
    const dust = fbm(x + 6, y + 4, z + 2, 1.7, 5);
    const fine = fbm(x + 1, y + 9, z + 5, 9, 4);
    ramp(MARS_RAMP, clamp(0.52 + dust * 0.95 + fine * 0.22 + h * 2.2, 0, 1));
    // 暗色玄武岩区（大瑟提斯、阿西达利亚）
    const dark = ss(0.12, 0.34, fbm(x + 4, y + 8, z + 6, 2.3, 5) - 0.05 * (al - 0.4)) * ss(0.95, 0.5, al);
    mixC(78, 50, 42, dark * 0.62);
    // 峡谷与火山口略暗
    mixC(88, 56, 46, ss(-0.012, -0.05, h) * 0.5);
    mixC(214, 176, 138, ss(0.026, 0.045, h) * 0.45);
    mixC(226, 188, 150, clamp(crBright, 0, 1) * 0.25);
    // 极冠
    mixC(238, 232, 226, ss(0.86, 0.93, al + fbm(x + 3, y + 3, z + 8, 5, 3) * 0.06));
  }

  /* ---------- 冥王星 ---------- */
  const PL_CR = [2.6, 0.3, 0.42, 0.22, 21, 7, 0.22, 0.4, 0.3, 22, 15, 0.2, 0.4, 0.34, 23];
  const HC_LON = -0.55;
  const HC_LAT = 0.3;
  /** 心形亮区（斯普特尼克平原 + 汤博区），返回 0~1 */
  function heartMask(x: number, y: number, z: number, lat: number, lon: number): number {
    const dx = wrapPi(lon - HC_LON) * Math.cos(HC_LAT);
    const dy = lat - HC_LAT;
    if (Math.abs(dx) > 0.9 || Math.abs(dy) > 0.9) return 0;
    const s = 0.5;
    let X = (dx / s) * 1.12;
    let Y = (dy / s) * 1.12 + 0.18;
    const a = 0.2;
    const xr = X * Math.cos(a) - Y * Math.sin(a);
    const yr = X * Math.sin(a) + Y * Math.cos(a);
    X = xr + noise(x * 5 + 3.1, y * 5 + 7.7, z * 5 + 1.9) * 0.14;
    Y = yr + noise(x * 5 + 9, y * 5 + 2, z * 5 + 4) * 0.14;
    const q = X * X + Y * Y - 1;
    const f = q * q * q - X * X * Y * Y * Y;
    return ss(0.14, -0.14, Math.cbrt(f));
  }
  function plutoHeight(x: number, y: number, z: number, lat: number, lon: number): number {
    const hm = heartMask(x, y, z, lat, lon);
    lastAux = hm;
    const t = fbm(x + 4, y + 2, z + 9, 2.6, 8, 0.52);
    const c = craters(x, y, z, PL_CR, 0);
    return (t * 0.045 + c) * (1 - 0.85 * hm) + 0.004 * hm;
  }
  const PL_RAMP = [0, 110, 82, 70, 0.4, 150, 120, 98, 0.75, 188, 164, 138, 1, 204, 184, 158];
  function plutoColor(x: number, y: number, z: number, lat: number, h: number, hm: number) {
    const n = fbm(x + 1, y + 3, z + 7, 3, 6);
    const fine = fbm(x + 9, y + 2, z + 4, 12, 3);
    ramp(PL_RAMP, clamp(0.45 + n * 1.0 + fine * 0.25 + h * 1.5, 0, 1));
    // 暗色赤道带（克苏鲁区）：边缘不规则
    const belt = ss(0.52, 0.2, Math.abs(lat) / HALF_PI + fbm(x + 3, y + 6, z + 2, 3, 4) * 0.25);
    mixC(74, 46, 42, belt * (0.45 + 0.4 * ss(-0.1, 0.3, n)));
    mixC(206, 192, 170, clamp(crBright, 0, 1) * 0.4);
    // 心形亮区 + 左瓣表面的对流多边形纹理
    if (hm > 0) {
      const cells = 1 - Math.abs(noise(x * 16 + 2.2, y * 16 + 5.5, z * 16 + 8.8 + noise(x * 5, y * 5, z * 5) * 0.4));
      const crack = ss(0.9, 0.99, cells) * 0.14;
      const mott = fbm(x + 4, y + 4, z + 4, 7, 3);
      const px = 236 - crack * 90 - Math.max(0, mott) * 20;
      const py = 226 - crack * 96 - Math.max(0, mott) * 26;
      const pz = 210 - crack * 100 - Math.max(0, mott) * 30;
      mixC(px, py, pz, hm * 0.92);
    }
  }

  /* ---------- 气态 / 冰巨行星 ---------- */
  const bands1 = (lat: number, f: number, o: number) => noise(lat * f + o, o * 0.7 + 3.3, 1.7);
  // 涡旋：[经度, 纬度, 经向半径, 纬向半径, 扭转角]
  function vortexWarp(lon: number, lat: number, V: number[]) {
    wl = lon;
    wb = lat;
    const cl = Math.max(0.2, Math.cos(lat));
    for (let k = 0; k < V.length; k += 5) {
      const dx = wrapPi(lon - V[k]) * cl;
      const dy = lat - V[k + 1];
      const q = (dx / V[k + 2]) ** 2 + (dy / V[k + 3]) ** 2;
      if (q < 6) {
        const th = V[k + 4] * Math.exp(-q * 0.45);
        const c = Math.cos(th);
        const s = Math.sin(th);
        wl += ((dx * c - dy * s) - dx) / cl;
        wb += dx * s + dy * c - dy;
      }
    }
  }
  let wl = 0;
  let wb = 0;
  function vortexQ(lon: number, lat: number, V: number[], k: number): number {
    const dx = wrapPi(lon - V[k]) * Math.max(0.2, Math.cos(lat));
    const dy = lat - V[k + 1];
    return (dx / V[k + 2]) ** 2 + (dy / V[k + 3]) ** 2;
  }

  // 木星
  const JV = [0.35, -0.38, 0.24, 0.12, 1.15, -2.2, -0.58, 0.07, 0.04, 0.9, 2.6, -0.58, 0.06, 0.035, -0.8, -0.4, 0.5, 0.08, 0.05, -0.8, 1.2, 0.33, 0.06, 0.04, 0.9, 3.9, -0.12, 0.05, 0.03, -0.8];
  const JB = [0, 122, 90, 72, 0.3, 164, 124, 96, 0.52, 198, 160, 126, 0.74, 222, 202, 172, 1, 234, 220, 192];
  function jupiterColor(x: number, y: number, z: number, lat: number, lon: number) {
    vortexWarp(lon, lat, JV);
    const bl = wb;
    // 急流剪切：不同纬度带的经向偏移不同，带与带之间的云纹彼此错位
    const bn = wl + 0.9 * bands1(bl, 9, 3.3);
    const cbl = Math.cos(bl);
    const qx = cbl * Math.sin(bn);
    const qy = Math.sin(bl);
    const qz = cbl * Math.cos(bn);
    const t1 = fbm(qx + 4.4, qy * 4 + 1.1, qz + 8.8, 3, 5);
    const t2 = fbm(qx + 1.4, qy * 7 + 5.1, qz + 2.8, 9, 4);
    const t0 = fbm(qx + 6.1, qy * 1.6 + 2.2, qz + 3.4, 2.4, 4);
    const bb0 = bl + 0.17 * t0 * (0.5 + Math.abs(bands1(bl, 6, 8.8))) + 0.07 * t1 + 0.025 * t2;
    const b = 0.5 * Math.sin(bb0 * 12.5 + 1.2 * bands1(bb0, 2.4, 1.3)) + 0.6 * bands1(bb0, 8, 4.1);
    const edge = Math.exp(-(b * b) / 0.1);
    // 带边缘的小涡流（Kelvin-Helmholtz 卷曲）
    const t3 = fbm(qx + 8.4, qy * 2.2 + 3.1, qz + 6.8, 16, 4);
    const eb = b + t3 * 0.32 * edge;
    const zone = ss(-0.3, 0.32, eb);
    ramp(JB, clamp(0.08 + zone * 0.8 + t1 * (0.08 + 0.3 * edge) + t2 * (0.05 + 0.1 * edge) + t3 * 0.12 * edge, 0, 1));
    // 大红斑：深暖色核心 + 浅色环流带，另有若干小白斑 / 棕色椭圆
    const q0 = vortexQ(lon, lat, JV, 0);
    const spot = Math.exp(-q0 * 1.3);
    mixC(176, 100, 80, spot * 0.78);
    mixC(222, 196, 168, Math.exp(-((Math.sqrt(q0) - 1.35) ** 2) * 6) * 0.38);
    mixC(238, 228, 208, Math.exp(-vortexQ(lon, lat, JV, 5) * 1.4) * 0.55);
    mixC(236, 226, 206, Math.exp(-vortexQ(lon, lat, JV, 10) * 1.4) * 0.5);
    mixC(142, 98, 76, Math.exp(-vortexQ(lon, lat, JV, 15) * 1.4) * 0.5);
    mixC(234, 224, 204, Math.exp(-vortexQ(lon, lat, JV, 20) * 1.4) * 0.45);
    const g = fbm(x + 3, y * 3 + 2, z + 1, 30, 2) * 6;
    cr += g;
    cg += g;
    cb += g;
  }

  // 土星
  const SV = [1.5, 0.52, 0.09, 0.04, 1.1, -2.2, -0.3, 0.06, 0.04, -1.2];
  const SB = [0, 176, 148, 110, 0.5, 206, 182, 140, 1, 232, 214, 172];
  function saturnColor(x: number, y: number, z: number, lat: number, lon: number) {
    vortexWarp(lon, lat, SV);
    const bl = wb;
    const bn = wl + 0.5 * bands1(bl, 8, 6.3);
    const cbl = Math.cos(bl);
    const qx = cbl * Math.sin(bn);
    const qy = Math.sin(bl);
    const qz = cbl * Math.cos(bn);
    const t1 = fbm(qx + 2.4, qy * 4 + 8.1, qz + 1.8, 3, 5);
    const t2 = fbm(qx + 6.4, qy * 8 + 2.1, qz + 4.8, 8, 4);
    const bb = bl + 0.04 * t1 + 0.05 * fbm(qx + 1.2, qy * 1.5 + 4.4, qz + 9.1, 2.5, 3);
    const b = 0.5 * Math.sin(bb * 7.5 + 0.8 * bands1(bb, 1.6, 2.9)) + 0.5 * bands1(bb, 4.5, 7.1);
    ramp(SB, clamp(0.5 + b * 0.5 + t1 * 0.16 + t2 * 0.07, 0, 1));
    // 北极六边形涡旋
    const hex = 1.3 + 0.022 * Math.cos(6 * lon + 0.6);
    const pol = ss(hex - 0.012, hex + 0.012, lat);
    mixC(176, 170, 146, pol * 0.4);
    mixC(186, 184, 164, ss(1.5, 1.56, lat) * 0.35);
    const g = fbm(x + 3, y * 3 + 2, z + 1, 28, 2) * 4;
    cr += g;
    cg += g;
    cb += g;
  }

  // 海王星
  const NV = [-0.4, -0.38, 0.26, 0.14, 1.0, 1.9, 0.12, 0.08, 0.05, -0.8];
  const NB = [0, 36, 58, 122, 0.5, 62, 98, 162, 1, 96, 136, 194];
  function neptuneColor(x: number, y: number, z: number, lat: number, lon: number) {
    vortexWarp(lon, lat, NV);
    const bl = wb;
    const bn = wl + 0.6 * bands1(bl, 7, 2.3);
    const cbl = Math.cos(bl);
    const qx = cbl * Math.sin(bn);
    const qy = Math.sin(bl);
    const qz = cbl * Math.cos(bn);
    const t1 = fbm(qx + 7.4, qy * 3 + 8.1, qz + 3.8, 2.6, 5);
    const t2 = fbm(qx + 5.4, qy * 6 + 1.1, qz + 9.8, 7, 4);
    const bb = bl + 0.02 * t1;
    const b = 0.5 * Math.sin(bb * 6.4 + 0.6 * bands1(bb, 1.8, 5.9)) + 0.4 * bands1(bb, 4, 2.1);
    ramp(NB, clamp(0.5 + b * 0.3 + t1 * 0.16 + t2 * 0.05, 0, 1));
    // 高空卷云：沿纬向拉长的白色条纹
    const edge = Math.exp(-(b * b) / 0.12);
    const ci = fbm(qx + 3.4, qy * 7 + 4.1, qz + 6.8, 4.5, 5);
    const cirrus = ss(0.3, 0.56, ci + 0.08 * edge) * (0.25 + 0.75 * edge) * ss(-1.2, -0.15, lat) * ss(1.4, 0.7, lat);
    mixC(214, 228, 246, cirrus * 0.52);
    // 大暗斑 + 伴随亮云
    const q0 = vortexQ(lon, lat, NV, 0);
    mixC(26, 42, 98, Math.exp(-q0 * 1.3) * 0.62);
    mixC(222, 234, 250, Math.exp(-((Math.sqrt(q0) - 1.5) ** 2) * 5) * 0.22);
    mixC(26, 44, 100, Math.exp(-vortexQ(lon, lat, NV, 5) * 1.5) * 0.55);
    const g = fbm(x + 3, y * 3 + 2, z + 1, 26, 2) * 4;
    cr += g;
    cg += g;
    cb += g;
  }

  /* ======================================================================
   * 渲染一个横条带 [y0, y1)
   * ====================================================================== */
  const trigCache: Record<number, [Float64Array, Float64Array]> = {};
  const c8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0);

  // 浮雕强度（坡度 → [-1,1] 的编码系数）与"坡度计算时的最低高度"
  const RS: Record<string, number> = { earth: 0.22, moon: 0.78, mars: 3.2, pluto: 1.8 };

  function render(kind: string, W: number, H: number, y0: number, y1: number) {
    curW = W;
    FMAX = W / 15.7;
    let tr = trigCache[W];
    if (!tr) {
      const s = new Float64Array(W);
      const c = new Float64Array(W);
      for (let x = 0; x < W; x++) {
        const lon = ((x + 0.5) / W) * TAU - Math.PI;
        s[x] = Math.sin(lon);
        c[x] = Math.cos(lon);
      }
      tr = trigCache[W] = [s, c];
    }
    const sinL = tr[0];
    const cosL = tr[1];
    const rows = y1 - y0;
    const hasRelief = kind === "earth" || kind === "moon" || kind === "mars" || kind === "pluto";
    const isEarth = kind === "earth";
    const px = new Uint32Array(W * rows);
    const ax = hasRelief ? new Uint32Array(W * rows) : null;
    const cl = isEarth ? new Uint8Array(W * rows) : null;
    const rs = RS[kind] || 1;
    const minH = isEarth ? SEA : -1e9;

    // 第一遍：高度网格（含上下各 1 行，同时缓存 crBright 与辅助遮罩，避免第二遍重复算陨石坑/月海/心形区）
    let hg: Float32Array | null = null;
    let crBuf: Float32Array | null = null;
    let auxBuf: Float32Array | null = null;
    if (hasRelief) {
      hg = new Float32Array(W * (rows + 2));
      if (!isEarth) crBuf = new Float32Array(W * rows);
      if (kind === "moon" || kind === "pluto") auxBuf = new Float32Array(W * rows);
      for (let r = -1; r <= rows; r++) {
        const yy = clamp(y0 + r, 0, H - 1);
        const lat = Math.PI * (0.5 - (yy + 0.5) / H);
        const cl0 = Math.cos(lat);
        const sl0 = Math.sin(lat);
        const o = (r + 1) * W;
        const inBand = r >= 0 && r < rows;
        const bo = r * W;
        for (let x = 0; x < W; x++) {
          const lon = ((x + 0.5) / W) * TAU - Math.PI;
          const X = cl0 * sinL[x];
          const Z = cl0 * cosL[x];
          crBright = 0;
          lastAux = 0;
          let h: number;
          if (isEarth) h = earthHeight(X, sl0, Z);
          else if (kind === "moon") h = moonHeight(X, sl0, Z);
          else if (kind === "mars") h = marsHeight(X, sl0, Z, lat, lon);
          else h = plutoHeight(X, sl0, Z, lat, lon);
          hg[o + x] = h;
          if (inBand) {
            if (crBuf) crBuf[bo + x] = crBright;
            if (auxBuf) auxBuf[bo + x] = lastAux;
          }
        }
      }
    }

    // 第二遍：着色
    for (let r = 0; r < rows; r++) {
      const yy = y0 + r;
      const lat = Math.PI * (0.5 - (yy + 0.5) / H);
      const cl0 = Math.cos(lat);
      const sl0 = Math.sin(lat);
      const cosLat = Math.max(cl0, 0.05);
      const bo = r * W;
      for (let x = 0; x < W; x++) {
        const lon = ((x + 0.5) / W) * TAU - Math.PI;
        const X = cl0 * sinL[x];
        const Z = cl0 * cosL[x];
        oSpec = 0;
        oLight = 0;
        crBright = crBuf ? crBuf[bo + x] : 0;
        let sE = 0;
        let sN = 0;
        let h = 0;
        let gm = 0;
        if (hg) {
          const o = (r + 1) * W;
          const xe = x + 1 === W ? 0 : x + 1;
          const xw = x === 0 ? W - 1 : x - 1;
          h = hg[o + x];
          const hE = Math.max(hg[o + xe], minH);
          const hW = Math.max(hg[o + xw], minH);
          const hN = Math.max(hg[o - W + x], minH);
          const hS = Math.max(hg[o + W + x], minH);
          const gx = (hE - hW) * 0.5;
          const gy = (hN - hS) * 0.5;
          gm = Math.sqrt((hg[o + xe] - hg[o + xw]) ** 2 + (hg[o - W + x] - hg[o + W + x]) ** 2) * 0.5;
          sE = clamp(((gx * W) / (TAU * cosLat)) * rs, -1, 1);
          sN = clamp(((gy * H) / Math.PI) * rs, -1, 1);
        }
        switch (kind) {
          case "earth":
            earthColor(X, sl0, Z, lat, h, gm);
            break;
          case "moon":
            moonColor(X, sl0, Z, h, auxBuf![bo + x]);
            break;
          case "mars":
            marsColor(X, sl0, Z, lat, h);
            break;
          case "pluto":
            plutoColor(X, sl0, Z, lat, h, auxBuf![bo + x]);
            break;
          case "jupiter":
            jupiterColor(X, sl0, Z, lat, lon);
            break;
          case "saturn":
            saturnColor(X, sl0, Z, lat, lon);
            break;
          default:
            neptuneColor(X, sl0, Z, lat, lon);
        }
        const i = r * W + x;
        px[i] = c8(cr) | (c8(cg) << 8) | (c8(cb) << 16) | (c8(oSpec * 255) << 24);
        if (ax) ax[i] = c8(sE * 127 + 128) | (c8(sN * 127 + 128) << 8) | (c8(oLight * 255) << 16);
        if (cl) cl[i] = c8(earthCloud(X, sl0, Z, lat) * 255);
      }
    }
    return { px, ax, cl };
  }

  return { render };
}

/* ======================================================================
 * 调度：Worker 池（首选）/ 主线程分帧（回退）
 * ====================================================================== */
interface Band {
  st: TexState;
  lv: number;
  y0: number;
  y1: number;
}
interface TexState extends PlanetTex {
  lvIdx: number;
  pending: number;
  cur: TexLevel | null;
  texelsDone: number;
  texelsTotal: number;
  maxIdx: number;
}
interface BandResult {
  px: Uint32Array;
  ax: Uint32Array | null;
  cl: Uint8Array | null;
}

const states = new Map<PlanetKind, TexState>();
const queue: Band[] = [];
let workers: { w: Worker; busy: boolean; job: Band | null }[] | null = null;
let useWorkers = false;
let mainKernel: ReturnType<typeof kernelFactory> | null = null;
let mainTimer = 0;

function bandRows(w: number) {
  // 每条带约 3 万个纹素（工作线程）；主线程回退时更小，单次不超过几毫秒
  const target = useWorkers ? 32768 : 2400;
  return Math.max(2, Math.min(w / 2, Math.round(target / w)));
}

function initWorkers() {
  if (workers !== null) return;
  workers = [];
  try {
    if (typeof Worker === "undefined" || typeof Blob === "undefined" || typeof URL === "undefined") return;
    const src =
      `const K=(${kernelFactory.toString()})();` +
      `onmessage=function(e){var d=e.data;var r=K.render(d.kind,d.W,d.H,d.y0,d.y1);` +
      `var t=[r.px.buffer];if(r.ax)t.push(r.ax.buffer);if(r.cl)t.push(r.cl.buffer);postMessage({r:r},t);};`;
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const hc = typeof navigator !== "undefined" && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
    const n = Math.max(1, Math.min(2, hc - 1));
    for (let i = 0; i < n; i++) {
      const w = new Worker(url);
      const slot = { w, busy: false, job: null as Band | null };
      w.onmessage = (e: MessageEvent) => {
        const job = slot.job!;
        slot.busy = false;
        slot.job = null;
        finishBand(job, e.data.r as BandResult);
        pump();
      };
      w.onerror = () => {
        // 任何 Worker 出错：整体回退到主线程，把未完成的任务重新排队
        if (!useWorkers) return;
        useWorkers = false;
        for (const s of workers!) {
          if (s.job) queue.unshift(s.job);
          s.w.terminate();
        }
        workers = [];
        pump();
      };
      workers.push(slot);
    }
    useWorkers = workers.length > 0;
  } catch {
    workers = [];
    useWorkers = false;
  }
}

function nextBand(): Band | undefined {
  if (!queue.length) return undefined;
  // 低分辨率级别优先（先让所有天体有图可看）
  let bi = 0;
  for (let i = 1; i < queue.length; i++) if (queue[i].lv < queue[bi].lv) bi = i;
  return queue.splice(bi, 1)[0];
}

function pump() {
  if (useWorkers && workers) {
    for (const s of workers) {
      if (s.busy) continue;
      const job = nextBand();
      if (!job) break;
      s.busy = true;
      s.job = job;
      const w = LEVEL_WIDTHS[job.lv];
      s.w.postMessage({ kind: job.st.kind, W: w, H: w / 2, y0: job.y0, y1: job.y1 });
    }
  } else if (queue.length && !mainTimer) {
    mainTimer = window.setTimeout(mainSlice, 0);
  }
}

function mainSlice() {
  mainTimer = 0;
  if (useWorkers) return;
  if (!mainKernel) mainKernel = kernelFactory();
  const t0 = performance.now();
  // 每个时间片约 5ms；一条带本身已经切得很小
  do {
    const job = nextBand();
    if (!job) break;
    const w = LEVEL_WIDTHS[job.lv];
    finishBand(job, mainKernel.render(job.st.kind, w, w / 2, job.y0, job.y1));
  } while (performance.now() - t0 < 4);
  if (queue.length) mainTimer = window.setTimeout(mainSlice, 4);
}

function startLevel(st: TexState) {
  const w = LEVEL_WIDTHS[st.lvIdx];
  const h = w / 2;
  const hasAux = st.kind === "earth" || st.kind === "moon" || st.kind === "mars" || st.kind === "pluto";
  st.cur = {
    w,
    h,
    px: new Uint32Array(w * h),
    ax: hasAux ? new Uint32Array(w * h) : null,
    cl: st.kind === "earth" ? new Uint8Array(w * h) : null,
  };
  const rows = bandRows(w);
  let n = 0;
  for (let y = 0; y < h; y += rows) {
    queue.push({ st, lv: st.lvIdx, y0: y, y1: Math.min(h, y + rows) });
    n++;
  }
  st.pending = n;
  pump();
}

function finishBand(job: Band, res: BandResult) {
  const st = job.st;
  const lvl = st.cur!;
  const off = job.y0 * lvl.w;
  lvl.px.set(res.px, off);
  if (lvl.ax && res.ax) lvl.ax.set(res.ax, off);
  if (lvl.cl && res.cl) lvl.cl.set(res.cl, off);
  const n = (job.y1 - job.y0) * lvl.w;
  st.texelsDone += n;
  st.progress = Math.min(1, st.texelsDone / st.texelsTotal);
  if (--st.pending > 0) return;
  // 一级完成：对外可见，并开始下一级
  st.levels.push(lvl);
  st.version++;
  st.cur = null;
  if (st.lvIdx < st.maxIdx) {
    st.lvIdx++;
    startLevel(st);
  } else {
    st.done = true;
    st.progress = 1;
  }
}

/** 按需计算目标最大宽度对应的级别索引（不超过硬件/主线程上限） */
function levelIdxForWidth(maxNeededW?: number): number {
  let limit = LEVEL_WIDTHS.length - 1;
  if (!useWorkers) while (limit > 0 && LEVEL_WIDTHS[limit] > MAIN_THREAD_MAX_W) limit--;
  if (!maxNeededW) return limit;
  for (let i = 0; i <= limit; i++) {
    if (LEVEL_WIDTHS[i] >= maxNeededW) return i;
  }
  return limit;
}

/** 取得（并在首次调用时开始异步生成）某天体的贴图对象。按当前屏幕所需的最高分辨率按需计算，不浪费算力。 */
export function getPlanetTex(kind: PlanetKind, maxNeededW?: number): PlanetTex {
  initWorkers();
  const reqMaxIdx = levelIdxForWidth(maxNeededW);
  let st = states.get(kind);
  if (st) {
    // 如果窗口放大或天体拉近需要更高分辨率级别，按需续算
    if (reqMaxIdx > st.maxIdx) {
      let total = 0;
      for (let i = 0; i <= reqMaxIdx; i++) total += (LEVEL_WIDTHS[i] * LEVEL_WIDTHS[i]) / 2;
      st.maxIdx = reqMaxIdx;
      st.texelsTotal = total;
      if (st.done) {
        st.done = false;
        st.progress = Math.min(0.99, st.texelsDone / st.texelsTotal);
        st.lvIdx++;
        startLevel(st);
      }
    }
    return st;
  }
  let total = 0;
  for (let i = 0; i <= reqMaxIdx; i++) total += (LEVEL_WIDTHS[i] * LEVEL_WIDTHS[i]) / 2;
  st = { kind, levels: [], progress: 0, done: false, version: 0, lvIdx: 0, pending: 0, cur: null, texelsDone: 0, texelsTotal: total, maxIdx: reqMaxIdx };
  states.set(kind, st);
  startLevel(st);
  return st;
}

/** 供 UI 显示：生成状态 */
export function texStatus(kind: PlanetKind): { progress: number; done: boolean; maxW: number; mode: "worker" | "main" } {
  const st = states.get(kind);
  const maxW = st && st.levels.length ? st.levels[st.levels.length - 1].w : 0;
  return { progress: st ? st.progress : 0, done: !!st && st.done, maxW, mode: useWorkers ? "worker" : "main" };
}

/* ---------------- 向后兼容：旧接口 ---------------- */
export const TEX_W = 1024;
export const TEX_H = 512;
const compatCache = new Map<string, { w: number; cv: HTMLCanvasElement }>();
/** 兼容旧代码：返回 2×宽的画布（右半是左半的拷贝）。新渲染器不再使用它。 */
export function planetTexture(kind: PlanetKind): HTMLCanvasElement {
  const st = getPlanetTex(kind);
  const lvl = st.levels.length ? st.levels[st.levels.length - 1] : null;
  const hit = compatCache.get(kind);
  const w = lvl ? lvl.w : 0;
  if (hit && hit.w === w) return hit.cv;
  const cv = document.createElement("canvas");
  cv.width = (lvl ? lvl.w : TEX_W) * 2;
  cv.height = lvl ? lvl.h : TEX_H;
  const g = cv.getContext("2d")!;
  if (lvl) {
    const img = g.createImageData(lvl.w, lvl.h);
    const d32 = new Uint32Array(img.data.buffer);
    for (let i = 0; i < d32.length; i++) d32[i] = lvl.px[i] | 0xff000000;
    g.putImageData(img, 0, 0);
    g.drawImage(cv, 0, 0, lvl.w, lvl.h, lvl.w, 0, lvl.w, lvl.h);
  } else {
    g.fillStyle = "#555";
    g.fillRect(0, 0, cv.width, cv.height);
  }
  compatCache.set(kind, { w, cv });
  return cv;
}
