/* 灯效实时预览：迷你键盘 + 灯效缩略卡 + 灯箱灯带共用同一套灯效语言（单一数据源）。
 * 键盘 26 项 / 灯箱 12 项来自原厂 K97 lighting 定义（docs/3.0-K97原厂lighting原始对象.json）。
 * 每一帧都读取与写入键盘一致的真实参数：effect 值 / brightness / speed(0..4) / direction / colorful / rgb。
 * 语义依据：原厂 Gcome 驱动语言包的官方显示名（光谱/阶梯/静态/…）+ 能力位 + 方向轴：
 *   row: 1=向左 0=向右；col: 0=向下 1=向上；wit: 1=向内 0=向外。
 * 原厂软件没有任何灯效动画资源，这里的动画是按官方显示名与能力位绘制的“对应动效”，
 * 不声称是固件逐帧复刻；写入键盘的枚举值/方向/速度/亮度/混色与界面完全一致。
 */
import { effectById, logoEffectById, fxName } from "./catalog.js";
import { state, funcState } from "./state.js";
import { getLanguage } from "./i18n.js";
import { buildLogoStage, drawLogoStage } from "./logo3d.js";

const BOARD_COLS = 12;
const BOARD_ROWS = 4;
const TAU = Math.PI * 2;
let fxRaf = 0;
let fxBoard = null;

const frac = (v) => ((v % 1) + 1) % 1;
const gauss = (v, c, w) => Math.exp(-Math.pow((v - c) / w, 2));
const clampSpeed = (v) => Math.max(0, Math.min(4, Number(v) || 0));

/** speed 0..4 → 动画周期。0 最慢 6.0s，4 最快 1.8s，档位差异一眼可见。 */
export function effectDuration(speed) {
  const s = clampSpeed(speed);
  return 6.0 - s * 1.05;
}

function hueAt(x, y) {
  const angle = Math.atan2(y - 0.5, x - 0.5) * 180 / Math.PI;
  return Math.round((angle + 360) % 360);
}

function distAt(x, y) {
  return Math.min(1, Math.hypot(x - 0.5, y - 0.5) / 0.7);
}

function keyHTML({ i, row, col, span = 1 }) {
  const x = (col + span / 2) / BOARD_COLS;
  const y = (row + 0.5) / BOARD_ROWS;
  const hue = hueAt(x, y);
  const distN = distAt(x, y);
  const dist = distN.toFixed(3);
  const ring = Math.max(0, 1 - Math.abs(distN - 0.46) / 0.54).toFixed(3);
  return `<i class="fk${span > 1 ? " wide" : ""}" style="--i:${i};--col:${col};--row:${row};--dist:${dist};--ring:${ring};--hue:${hue}"></i>`;
}

function boardHTML() {
  let i = 0;
  const rows = [];
  for (let row = 0; row < 3; row += 1) {
    const cells = [];
    for (let col = 0; col < BOARD_COLS; col += 1) {
      cells.push(keyHTML({ i: i++, row, col }));
    }
    rows.push(`<span class="fx-row">${cells.join("")}</span>`);
  }
  const last = [];
  for (let col = 0; col < 8; col += 1) {
    last.push(keyHTML({ i: i++, row: 3, col }));
  }
  last.push(keyHTML({ i: i++, row: 3, col: 8, span: 4 }));
  rows.push(`<span class="fx-row">${last.join("")}</span>`);
  return rows.join("");
}

const THUMB_MIN_BRIGHT = 30;

export function effectBoardHTML(effectId, f = funcState()) {
  // 卡片跟当前真实参数（色/混色/方向/速度），仅亮度保留 30% 下限：
  // 否则键盘调到熄灭/低亮后，所有模式卡片都会变成黑块，无法辨认。
  const previewBright = Math.max(THUMB_MIN_BRIGHT, Number(f.brightness) || 0);
  const max = Math.max(0, Math.min(0.95, previewBright / 100 * 0.95));
  const dur = effectDuration(f.speed);
  const speed = clampSpeed(f.speed);
  return `<span class="fx-board fx-canvas-board" data-effect="${Number(effectId)}"
    style="--fx-rgb:${f.rgb.join(",")};--fx-max:${max.toFixed(3)};--fx-dur:${dur.toFixed(2)}s">
    <canvas class="fx-canvas" data-effect="${Number(effectId)}"
      data-speed="${speed}" data-brightness="${previewBright}" data-direction="${Number(f.direction) || 0}"
      data-colorful="${f.colorful ? "1" : "0"}" data-rgb="${f.rgb.join(",")}"
      aria-label="灯效对应动效"></canvas>
  </span>`;
}

/* ---------------- 灯效卡片动态画布 ---------------- */
const FX_COLS = 12;
const FX_ROWS = 4;

function hslToRgb(h, s, l) {
  const hh = ((Number(h) % 360) + 360) % 360 / 360;
  const ss = Math.max(0, Math.min(1, s));
  const ll = Math.max(0, Math.min(1, l));
  if (!ss) {
    const v = Math.round(ll * 255);
    return [v, v, v];
  }
  const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss;
  const p = 2 * ll - q;
  const hue = (t) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return [hue(hh + 1 / 3), hue(hh), hue(hh - 1 / 3)].map((v) => Math.round(v * 255));
}

export function rgbHue(rgb) {
  const r = (Number(rgb?.[0]) || 0) / 255;
  const g = (Number(rgb?.[1]) || 0) / 255;
  const b = (Number(rgb?.[2]) || 0) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (!d) return 0;
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  return (h + 360) % 360;
}

function hash01(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function triangleWave(t) {
  const v = ((t % 2) + 2) % 2;
  return v < 1 ? v : 2 - v;
}

function fxKeyRects(w, h) {
  const padX = 7;
  const padTop = 7;
  const padBottom = 26;
  const gap = 2;
  const aw = Math.max(1, w - padX * 2);
  const ah = Math.max(1, h - padTop - padBottom);
  const cw = (aw - gap * (FX_COLS - 1)) / FX_COLS;
  const ch = (ah - gap * (FX_ROWS - 1)) / FX_ROWS;
  const out = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < FX_COLS; col += 1) {
      out.push({
        i: out.length, row, col,
        x: padX + col * (cw + gap), y: padTop + row * (ch + gap), w: cw, h: ch,
      });
    }
  }
  for (let col = 0; col < 8; col += 1) {
    out.push({
      i: out.length, row: 3, col,
      x: padX + col * (cw + gap), y: padTop + 3 * (ch + gap), w: cw, h: ch,
    });
  }
  out.push({
    i: out.length, row: 3, col: 8,
    x: padX + 8 * (cw + gap), y: padTop + 3 * (ch + gap),
    w: cw * 4 + gap * 3, h: ch,
  });
  return out;
}

/* ---------------- 26 项键盘灯效的对应动效 ----------------
 * 以原厂官方显示名为语义依据（不是 effect[].name 内部字段——那个字段与显示名多处冲突）：
 *  0 预设（逐键颜色） 1 光谱 2 阶梯 3 静态 4 呼吸 5 百花 6 波浪(row) 7 上下波浪(col)
 *  8 喷泉(wit) 9 银河 10 旋转(col) 11 潮汐 12 海浪 13 涟漪 14 常亮涟漪 15 单点
 *  16 宫格 17 钢琴 18 流光 19 落雨 20 星光 21 烟花 22 波带 23/24 预设2/3 255 关灯
 * palette=false 的模式（1 光谱 / 5 百花 / 23 / 24）配色由固件固定，不读取 colorful；
 * palette=true 的模式 colorful=true → 多色，false → 用户单色。
 * direction（写入字节同款取值）：row 1=向左 0=向右；col 0=向下 1=向上；wit 1=向内 0=向外。
 */
export function fxLight(effect, x, y, i, t, dur, max, colorful, userHue, direction = 0, presetRgb = null) {
  const dist = Math.min(1, Math.hypot(x - 0.5, y - 0.5) / 0.7);
  const angle = (Math.atan2(y - 0.5, x - 0.5) * 180 / Math.PI + 360) % 360;
  const D = Math.max(1, dur);
  const direct = Number(direction) === 1;
  const H = (hue, sat = 0.86, light = 0.6) => hslToRgb(hue, sat, light);
  const A = (a) => max * Math.max(0, Math.min(1, a));
  // 键距：键盘是 12 列 × 4 行，按格位算距离才能得到“一格宽”的光点。
  const cellDist = (px, py) => Math.hypot((x - px) * 12, (y - py) * 4);

  switch (effect) {
    case 0: {
      // 预设：只显示逐键自定义颜色；未上色键与键盘一致保持熄灭。
      if (!presetRgb) return { rgb: [0, 0, 0], alpha: 0 };
      return { rgb: presetRgb, alpha: A(0.95) };
    }
    case 1: // 光谱：全键彩虹渐变 + 色相随时间循环（color/palette=false，恒多彩）
      return { rgb: H((x * 280 + t * 130 / D) % 360, 0.9, 0.62), alpha: A(0.95) };
    case 2: { // 阶梯：6 级阶梯明暗（静态，无速度）；混色=每级不同色，单色=同色分层
      const step = Math.min(5, Math.floor(x * 6));
      const lv = 0.22 + (step / 5) * 0.78;
      const hue = colorful ? (step * 54 + 8) % 360 : userHue;
      return { rgb: H(hue, 0.84, 0.6), alpha: A(lv) };
    }
    case 3: { // 静态：整片常亮；混色=彩虹常亮，单色=用户单色常亮
      if (colorful) return { rgb: H((x * 300) % 360, 0.88, 0.62), alpha: A(0.95) };
      return { rgb: H(userHue, 0.86, 0.62), alpha: A(0.95) };
    }
    case 4: { // 呼吸：整片同步明暗呼吸；混色=彩虹一起呼吸，单色=用户色呼吸
      const br = 0.16 + 0.84 * (0.5 + 0.5 * Math.sin(TAU * t / D));
      if (colorful) return { rgb: H((x * 300 + t * 36) % 360, 0.88, 0.62), alpha: A(br) };
      return { rgb: H(userHue, 0.86, 0.62), alpha: A(br) };
    }
    case 5: { // 百花：4×2 花簇随机绽放多彩光点（color=false，恒多彩）
      const cx = Math.min(3, Math.floor(x * 4)) + (y < 0.5 ? 0 : 4);
      const period = Math.max(1.4, D * 0.75);
      const ph = frac(t / period + hash01(cx * 3.17 + 1));
      const pulse = Math.pow(Math.max(0, Math.sin(ph * Math.PI)), 2.2);
      const hue = (hash01(cx * 7.3 + 2) * 360 + t * 24) % 360;
      return { rgb: H(hue, 0.9, 0.62), alpha: A(0.05 + 0.95 * pulse) };
    }
    case 6: { // 波浪：横向波峰按方向推进（row：1=向左 0=向右）
      const sx = direct ? -1 : 1;
      const w = 0.5 + 0.5 * Math.sin(TAU * (x * 2.5 * sx - t / D));
      const hue = colorful ? (x * 220 + t * 60 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.12 + 0.88 * w * w) };
    }
    case 7: { // 上下波浪：纵向波峰按方向推进（col：0=向下 1=向上）
      const sy = direct ? -1 : 1;
      const w = 0.5 + 0.5 * Math.sin(TAU * (y * 2.5 * sy - t / D));
      const hue = colorful ? (y * 240 + t * 60 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.12 + 0.88 * w * w) };
    }
    case 8: { // 喷泉：光环从中心喷出 / 聚拢（wit：1=向内 0=向外）
      const inward = direct;
      const phase = frac(dist * 1.6 - (inward ? -1 : 1) * t / D);
      const ring = gauss(phase, 0.12, 0.15);
      const core = inward ? 0 : gauss(dist, 0, 0.1) * 0.5;
      const hue = colorful ? (dist * 300 + t * 60 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.06 + 0.94 * ring * (1 - dist * 0.5) + core) };
    }
    case 9: { // 银河：旋涡星带绕中心转动 + 闪烁；混色=多色，单色=同色星带
      const spin = t * 0.55 / D;
      const spiral = 0.5 + 0.5 * Math.sin(TAU * (1.5 * (angle / 360) + dist * 1.25 - spin));
      const twinkle = 0.72 + 0.28 * Math.sin(TAU * (t / Math.max(1.2, D * 0.5) + hash01(i * 2.7)));
      const hue = colorful ? (angle + dist * 160 + t * 46 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A((0.12 + 0.88 * Math.pow(spiral, 1.6)) * twinkle) };
    }
    case 10: { // 旋转：色带沿纵向（列方向）旋转推进；col：0=向下 1=向上
      const sy = direct ? -1 : 1;
      const s = frac(y * 2 * sy - t / D);
      const a = 0.22 + 0.78 * (0.5 + 0.5 * Math.cos(TAU * s * 2));
      const hue = colorful ? (s * 360 + t * 120 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(a) };
    }
    case 11: { // 潮汐：横向色带来回涌动（涨潮/退潮）
      const phase = Math.sin(TAU * t / D);
      const v = 0.5 + 0.5 * Math.sin(x * TAU * 1.5 - phase * 1.6);
      const hue = colorful ? (x * 220 + 190 + phase * 30) % 360 : userHue;
      return { rgb: H(hue, 0.84, 0.62), alpha: A(0.16 + 0.84 * Math.pow(v, 1.6)) };
    }
    case 12: { // 海浪：多层海浪持续向一个方向推进（原厂无方向参数）
      const w1 = Math.sin(x * TAU * 2.5 - t * TAU / D + y * 2.2);
      const w2 = Math.sin(x * TAU * 1.6 - t * TAU * 1.5 / D + 1.4);
      const v = Math.max(0, (w1 * 0.6 + w2 * 0.4 + 1) / 2);
      const hue = colorful ? (196 + 28 * v + t * 24 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.12 + 0.88 * v * v) };
    }
    case 13: { // 涟漪：光圈从中心向外扩散
      const p = frac(dist * 1.7 - t / D);
      const ring = gauss(p, 0.08, 0.13) * (1 - dist * 0.55);
      const hue = colorful ? (dist * 260 + t * 40 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.04 + 0.96 * ring) };
    }
    case 14: { // 常亮涟漪：底色常亮 + 光圈持续向外扩散
      const p = frac(dist * 1.7 - t / D);
      const ring = gauss(p, 0.08, 0.13) * (1 - dist * 0.55);
      const hue = colorful ? (dist * 260 + t * 40 / D) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.38 + 0.62 * ring) };
    }
    case 15: { // 单点：单个亮点沿键盘外圈逐键环行
      const u = frac(t / D) * 4;
      const seg = Math.floor(u);
      const f = u - seg;
      const corners = [[0.06, 0.14], [0.94, 0.14], [0.94, 0.86], [0.06, 0.86]];
      const [ax, ay] = corners[seg % 4];
      const [bx, by] = corners[(seg + 1) % 4];
      const px = ax + (bx - ax) * f;
      const py = ay + (by - ay) * f;
      const d = cellDist(px, py);
      const hue = colorful ? (u * 90) % 360 : userHue;
      return { rgb: H(hue, 0.88, 0.64), alpha: A(0.06 + 0.94 * gauss(d, 0, 0.95)) };
    }
    case 16: { // 宫格：3×2 宫格分组逐块点亮
      const gi = Math.min(1, Math.floor(y * 2)) * 3 + Math.min(2, Math.floor(x * 3));
      const ph = frac(t / D + gi / 6);
      const a = Math.pow(Math.max(0, Math.sin(ph * Math.PI)), 1.6);
      const hue = colorful ? (gi * 60 + 15) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.07 + 0.93 * a) };
    }
    case 17: { // 钢琴：琴键逐列依次点亮，身后留渐灭余辉（像连弹音阶）
      const col = Math.min(11, Math.floor(x * 12));
      const pos = frac(t / D) * 12;
      const d = ((pos - col) % 12 + 12) % 12;
      const trail = d < 2.6 ? Math.pow(1 - d / 2.6, 1.7) : 0;
      const hue = colorful ? (col * 30 + 18) % 360 : userHue;
      return { rgb: H(hue, 0.88, 0.62), alpha: A(0.05 + 0.95 * trail) };
    }
    case 18: { // 流光：光带斜向沿键盘流动
      const s = frac(x * 0.8 + y * 0.35 - t / D * 1.4);
      const band = Math.min(1, gauss(s, 0.18, 0.14) + 0.35 * gauss(s, 0.5, 0.12));
      const hue = colorful ? (t * 80 / D + x * 260) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(0.1 + 0.9 * band) };
    }
    case 19: { // 落雨：每个列位的光点自上而下掉落，带拖尾
      const col = Math.min(11, Math.floor(x * 12));
      const seed = hash01(col * 5.7 + 3);
      const ph = frac(t / Math.max(0.8, D * 0.55) + seed);
      const trail = Math.min(1, gauss(y, ph, 0.1) + 0.35 * gauss(y, ph - 0.16, 0.07));
      const hue = colorful ? (198 + seed * 30) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.64), alpha: A(0.04 + 0.96 * trail) };
    }
    case 20: { // 星光：随机星点明灭闪烁
      const tw = Math.pow(0.5 + 0.5 * Math.sin(TAU * (t / Math.max(1.2, D * 0.55)) + hash01(i * 2.3) * TAU), 4);
      const hue = colorful ? hash01(i * 4.1 + 9) * 360 : userHue;
      return { rgb: H(hue, 0.84, 0.68), alpha: A(0.05 + 0.95 * tw) };
    }
    case 21: { // 烟花：随机位置爆发放射（原厂不提供方向参数）
      const burstDur = Math.max(1.1, D * 0.9);
      const burstIdx = Math.floor(t / burstDur);
      const p = frac((t % burstDur) / burstDur);
      const cx = 0.2 + 0.6 * hash01(burstIdx * 3.1 + 1);
      const cy = 0.25 + 0.5 * hash01(burstIdx * 5.7 + 2);
      const d = Math.hypot(x - cx, (y - cy) * 1.1);
      const ring = gauss(d, p * 0.55, 0.07) * (1 - p * 0.85);
      const ray = Math.pow(0.5 + 0.5 * Math.cos(Math.atan2(y - cy, x - cx) * 8), 2) * ring;
      const core = gauss(d, 0, 0.08) * Math.max(0, 1 - p * 2.4);
      const hue = colorful ? (hash01(burstIdx * 9.1) * 360 + d * 90) % 360 : userHue;
      return { rgb: H(hue, 0.9, 0.64), alpha: A(Math.min(1, ray + core + ring * 0.35)) };
    }
    case 22: { // 波带：多条彩色波带并排推进
      const s = frac(x * 1.5 - t / D * 1.5);
      const bandIdx = Math.floor(s * 4) % 4;
      const a = 0.25 + 0.75 * (0.5 + 0.5 * Math.cos(TAU * s * 4));
      const hue = colorful ? (bandIdx * 70 + 20 + t * 30) % 360 : userHue;
      return { rgb: H(hue, 0.86, 0.62), alpha: A(a) };
    }
    case 23: { // 预设2：机载静态预设（固件内图案，软件无法读取，固定示意）
      const band = (Math.floor(x * 4) + Math.floor(y * 2)) % 2;
      return { rgb: H(200 + x * 50 + y * 30, 0.78, 0.6), alpha: A(band ? 0.5 : 0.9) };
    }
    case 24: { // 预设3：机载静态预设（固件内图案，软件无法读取，固定示意）
      const band = (Math.floor(x * 4) + Math.floor(y * 2)) % 2;
      return { rgb: H(22 + x * 70 + y * 25, 0.82, 0.6), alpha: A(band ? 0.9 : 0.48) };
    }
    case 255: // 关灯
      return { rgb: [0, 0, 0], alpha: 0 };
    default:
      return { rgb: H(38, 0.7, 0.6), alpha: A(0.5) };
  }
}

/**
 * 「预设」卡片：把 12×3+8 的缩略格位映射回真实键盘键位，取当前逐键颜色。
 * 采取「格位覆盖窗口」而不是最近的单个键：每个有颜色的键中心落在某个格位窗口内，
 * 避免真实布局列数（K97 约 18 列）多于缩略格 12 列时，部分键的颜色被静默丢掉。
 */
export function presetRgbAt(x, y) {
  const layout = state.layout;
  const colors = state.keyColors || {};
  if (!layout || !Array.isArray(layout.keys) || !layout.keys.length) return null;
  const W = layout.width || 1030;
  const H = layout.height || 320;
  const halfW = 0.5 / FX_COLS;
  const halfH = 0.5 / 4;
  let best = null;
  let bestD = Infinity;
  for (const k of layout.keys) {
    const c = colors[String(k.matrix)];
    if (!c) continue;
    const rgb = c.map((v) => Math.max(0, Math.min(255, Number(v) || 0)));
    if (!(rgb[0] || rgb[1] || rgb[2])) continue;
    const kx = (k.x + k.w / 2) / W;
    const ky = (k.y + k.h / 2) / H;
    const dx = Math.abs(kx - x);
    const dy = Math.abs(ky - y);
    if (dx > halfW || dy > halfH) continue;
    const d = dx * dx * 144 + dy * dy * 16;
    if (d < bestD) { bestD = d; best = rgb; }
  }
  return best;
}

function drawFxCanvas(canvas, now) {
  const effect = Number(canvas.dataset.effect) || 0;
  const speed = clampSpeed(canvas.dataset.speed);
  const direction = Number(canvas.dataset.direction) || 0;
  const bright = Math.max(0, Math.min(100, Number(canvas.dataset.brightness) || 0));
  const colorful = canvas.dataset.colorful === "1";
  const rgb = (canvas.dataset.rgb || "217,119,87").split(",").map(Number);
  const userHue = rgbHue(rgb);
  const max = Math.min(0.95, bright / 100 * 0.92);
  const dur = effectDuration(speed);

  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#28241e");
  bg.addColorStop(1, "#191713");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const t = now / 1000;
  const keyRects = fxKeyRects(w, h);

  for (const k of keyRects) {
    const x = (k.x + k.w / 2) / w;
    const y = (k.y + k.h / 2) / h;
    const presetRgb = effect === 0 ? presetRgbAt(x, y) : null;
    const light = fxLight(effect, x, y, k.i, t, dur, max, colorful, userHue, direction, presetRgb);
    const hh = Math.max(1, k.h - 1);
    ctx.fillStyle = "#39342c";
    ctx.beginPath();
    ctx.roundRect(k.x, k.y, k.w, hh, Math.min(2.4, hh / 3));
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.045)";
    ctx.lineWidth = .6;
    ctx.stroke();
    if (light.alpha > .012) {
      const [r, g, b] = light.rgb;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.fillStyle = `rgba(${r},${g},${b},${Math.min(.94, light.alpha)})`;
      ctx.beginPath();
      ctx.roundRect(k.x + .5, k.y + .5, Math.max(0, k.w - 1), Math.max(0, hh - 1), Math.min(2.2, hh / 3));
      ctx.fill();
      // 键帽中心的一点高光，远看更像真实 LED 灯珠。
      ctx.fillStyle = `rgba(255,255,255,${Math.min(.5, light.alpha * .38)})`;
      ctx.beginPath();
      ctx.ellipse(k.x + k.w * .5, k.y + hh * .36, Math.max(.4, k.w * .18), Math.max(.35, hh * .12), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

export function initEffectCanvases(root = document) {
  root.querySelectorAll("canvas.fx-canvas").forEach((canvas) => {
    if (canvas._fxStarted) return;
    canvas._fxStarted = true;
    const loop = (now) => {
      if (!canvas.isConnected) return;
      drawFxCanvas(canvas, now);
      canvas._fxRaf = requestAnimationFrame(loop);
    };
    canvas._fxRaf = requestAnimationFrame(loop);
  });
}

/* ---------------- 灯箱动态画布 ----------------
 * 灯箱只有一条 28 段 LED 灯带，12 项模式按原厂 sideEffect 官方显示名与能力位绘制：
 * 0 常亮 1 呼吸 2 霓虹 3 随波逐流(row) 4 单向跑马(row) 5 左右扫描(固定往返)
 * 6 闪烁 7 双区明灭 8 流光溢彩(row) 9 涟漪 10 常亮涟漪 11 关闭灯光。
 * 混色门控按 1.11.0 校准结果：除 11 关闭外全部允许混色（0 常亮 / 6 闪烁通过 color:true 放行）。
 */
export function logoLight(effect, i, n, t, dur, max, colorful, userRgb, direction = 0) {
  const baseUser = (userRgb && userRgb.length === 3) ? userRgb : [255, 96, 70];
  const rainbow = !!colorful && effect !== 11;
  const H = (hue, alpha = max) => ({ rgb: hslToRgb((hue + 360) % 360, 0.88, 0.62), alpha });
  const C = (alpha = max) => ({ rgb: baseUser, alpha });
  const mix = (hue, alpha = max) => (rainbow ? H(hue, alpha) : C(alpha));
  const x = n <= 1 ? 0.5 : i / (n - 1);
  const D = Math.max(1, dur);
  const ph = frac(t / D);
  const direct = Number(direction) === 1; // row：1=向左
  const sx = direct ? -1 : 1;

  switch (effect) {
    case 0: // 常亮：混色=彩虹常亮，单色=单色常亮
      return mix(x * 300, max * 0.92);
    case 1: { // 呼吸：整条同步呼吸；混色=彩虹呼吸
      const b = 0.14 + 0.86 * (0.5 + 0.5 * Math.sin(TAU * t / D));
      return mix(x * 300, max * b);
    }
    case 2: { // 霓虹：亮度波沿灯带流动；混色=彩色循环，单色=单色流动
      const a = 0.72 + 0.28 * Math.sin(TAU * (x * sx * 1.5 - t / D));
      return mix(x * sx * 280 + t * 150 / D, max * a);
    }
    case 3: { // 随波逐流：光波沿灯带按方向推进
      const w = 0.5 + 0.5 * Math.sin(TAU * (x * 1.5 * sx - t / D));
      return mix(x * 260 + t * 45 * sx, max * (0.18 + 0.82 * w * w));
    }
    case 4: { // 单向跑马：单个亮点按方向单向循环
      const head = direct ? 1 - ph : ph;
      const a = 0.05 + 0.95 * gauss(x, head, 0.055);
      return mix(x * 300 + t * 50, max * a);
    }
    case 5: { // 左右扫描：固定左右往返，无方向参数
      const p = triangleWave(t / Math.max(1.2, D));
      return mix(x * 300, max * (0.05 + 0.95 * gauss(x, p, 0.055)));
    }
    case 6: { // 闪烁：整条同步闪烁；混色=彩虹闪烁
      const sharp = 0.5 + 0.5 * Math.tanh(4 * Math.sin(TAU * t / Math.max(0.8, D * 0.6)));
      return mix(x * 300, max * (0.06 + 0.94 * sharp));
    }
    case 7: { // 双区明灭：左右两区交替明灭；混色=两区不同色
      const left = x < 0.5;
      const v = 0.5 + 0.5 * Math.sin(TAU * t / D + (left ? 0 : Math.PI));
      return mix(left ? 15 : 205, max * (0.15 + 0.85 * v));
    }
    case 8: { // 流光溢彩：多色流光沿灯带按方向流动
      const s = frac(x * sx - t / D * 1.2);
      const a = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.cos(TAU * s * 2), 1.6);
      return mix(x * sx * 360 + t * 120 / D, max * a);
    }
    case 9: { // 涟漪：光波从中心向两侧扩散
      const d = Math.abs(x - 0.5) * 2;
      const p = frac(d * 1.6 - t / D);
      const a = 0.06 + 0.94 * gauss(p, 0.1, 0.14) * (1 - d * 0.45);
      return mix(x * 280 + t * 40, max * Math.min(1, a));
    }
    case 10: { // 常亮涟漪：底色常亮 + 光波持续扩散
      const d = Math.abs(x - 0.5) * 2;
      const p = frac(d * 1.6 - t / D);
      const ring = gauss(p, 0.1, 0.14) * (1 - d * 0.45);
      return mix(x * 280 + t * 40, max * (0.4 + 0.6 * ring));
    }
    case 11: // 关闭灯光
      return { rgb: [0, 0, 0], alpha: 0 };
    default:
      return C(max * 0.55);
  }
}

// 3D 静态层缓存：页面每次重绘会新建 13 个 canvas，同尺寸/类型的场景静态层直接复用，避免重复构建
const logoStageCache = new Map();
function getLogoStage(w, h, dpr, kind, layoutRef) {
  const lk = layoutRef ? `${layoutRef.width || 0}x${layoutRef.height || 0}:${layoutRef.keys ? layoutRef.keys.length : 0}` : "none";
  const key = `${Math.round(w * dpr)}x${Math.round(h * dpr)}|${kind}|${lk}`;
  let entry = logoStageCache.get(key);
  if (!entry) {
    entry = { key, layoutRef, stage: buildLogoStage(w, h, dpr, kind, layoutRef) };
    if (logoStageCache.size >= 8) logoStageCache.delete(logoStageCache.keys().next().value);
    logoStageCache.set(key, entry);
  }
  return entry;
}

function drawLogoCanvas(canvas, now) {
  const board = canvas.closest(".logo-board");
  if (!board) return;
  const thumb = board.dataset.thumb === "1";
  // 12 张缩略卡同屏动画，限制在约 25fps；主预览保持 60fps
  if (thumb) {
    if (canvas._logoLast && now - canvas._logoLast < 40) return;
    canvas._logoLast = now;
  }
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  // 只绘制视口附近的画布：灯箱分区滚出屏幕时不再空转，节省 CPU
  const vh = window.innerHeight || 900;
  if (rect.bottom < -60 || rect.top > vh + 60) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (w < 8 || h < 8) return;
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw) canvas.width = pw;
  if (canvas.height !== ph) canvas.height = ph;

  const layoutRef = state.layout || null;
  const kind = thumb ? "thumb" : "main";
  let cached = canvas._logoStage;
  if (!cached || cached.key !== `${pw}x${ph}|${kind}` || cached.layoutRef !== layoutRef) {
    let entry = null;
    try {
      entry = getLogoStage(w, h, dpr, kind, layoutRef);
    } catch (err) {
      console.warn("logo 3D stage build failed", err);
    }
    cached = canvas._logoStage = entry ? { key: `${pw}x${ph}|${kind}`, layoutRef, stage: entry.stage } : null;
  }
  if (!cached) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const effect = Number(board.dataset.effect) || 0;
  const colorful = board.dataset.colorful === "1";
  const direction = Number(board.dataset.direction) || 0;
  const cs = getComputedStyle(board);
  const rgb = (cs.getPropertyValue("--fx-rgb") || "255,96,70").split(",").map(Number);
  const max = Number.parseFloat(cs.getPropertyValue("--fx-max")) || .7;
  const dur = Number.parseFloat(cs.getPropertyValue("--fx-dur")) || 3;
  const userRgb = rgb.length === 3 && rgb.every((v) => Number.isFinite(v)) ? rgb : [255, 96, 70];
  const t = now / 1000;
  drawLogoStage(cached.stage, ctx, t, { effect, colorful, direction, rgb: userRgb, max, dur }, logoLight);
}

export function initLogoCanvases(root = document) {
  root.querySelectorAll("canvas.logo-canvas").forEach((canvas) => {
    if (canvas._logoStarted) return;
    canvas._logoStarted = true;
    const loop = (now) => {
      if (!canvas.isConnected) { canvas._logoStarted = false; canvas._logoRaf = 0; return; }
      drawLogoCanvas(canvas, now);
      canvas._logoRaf = requestAnimationFrame(loop);
    };
    canvas._logoRaf = requestAnimationFrame(loop);
  });
}
/** 灯箱画布。thumb=true 用于 12 张模式缩略卡：跟当前参数（色/混色/方向/速度），
 *  仅亮度保留 30% 下限；主预览（thumb=false）使用真实亮度。 */
export function logoBoardHTML(effectId, f = funcState(), thumb = false) {
  const bright = Number(f.logoBrightness ?? f.brightness) || 0;
  const previewBright = thumb ? Math.max(THUMB_MIN_BRIGHT, bright) : bright;
  const speed = clampSpeed(f.logoSpeed ?? f.speed);
  const rgb = f.logoRgb || f.rgb || [255, 0, 0];
  const max = Math.max(0, Math.min(0.95, previewBright / 100 * 0.95));
  const dur = effectDuration(speed);
  return `<span class="logo-board" data-thumb="${thumb ? "1" : "0"}" data-effect="${Number(effectId)}"
    data-colorful="${f.logoColorful ? "1" : "0"}" data-direction="${Number(f.logoDirection) || 0}"
    style="--fx-rgb:${rgb.join(",")};--fx-max:${max.toFixed(3)};--fx-dur:${dur.toFixed(2)}s">
    <canvas class="logo-canvas" aria-hidden="true"></canvas>
  </span>`;
}

export function applyLogoEffect(container, f = funcState()) {
  const board = container && container.querySelector(".logo-board");
  if (!board) return;
  const bright = Number(f.logoBrightness ?? f.brightness) || 0;
  const max = Math.max(0, Math.min(0.95, bright / 100 * 0.95));
  const rgb = f.logoRgb || f.rgb || [255, 0, 0];
  board.dataset.effect = String(Number(f.logoEffect));
  board.dataset.colorful = f.logoColorful ? "1" : "0";
  board.dataset.direction = String(Number(f.logoDirection) || 0);
  board.style.setProperty("--fx-rgb", rgb.join(","));
  board.style.setProperty("--fx-max", max.toFixed(3));
  board.style.setProperty("--fx-dur", `${effectDuration(f.logoSpeed).toFixed(2)}s`);
}

/* 主预览键盘：由 fxLight 单一数据源逐帧驱动每个键的 --lit-rgb / --lit-a。 */
function stopLightPreview() {
  if (fxRaf) cancelAnimationFrame(fxRaf);
  fxRaf = 0;
  fxBoard = null;
}

function startLightPreview(board) {
  if (fxBoard === board && fxRaf) return;
  stopLightPreview();
  fxBoard = board;
  const loop = (now) => {
    if (!board.isConnected) {
      fxRaf = 0;
      fxBoard = null;
      return;
    }
    drawMiniLight(board, now / 1000);
    fxRaf = requestAnimationFrame(loop);
  };
  fxRaf = requestAnimationFrame(loop);
}

function drawMiniLight(board, t) {
  const effect = Number(board.dataset.effect) || 0;
  if (effect === 0 || effect === 255) return; // 预设/关灯：静态显示
  const dur = Number(board.dataset.fxDur) || 3;
  const max = Number(board.dataset.fxMax) || 0.7;
  const colorful = board.dataset.fxColorful === "1";
  const userHue = Number(board.dataset.fxHue) || 0;
  const direction = Number(board.dataset.fxDirection) || 0;
  for (const k of board._fxKeys || []) {
    if (!k.light) continue;
    const L = fxLight(effect, k.x, k.y, k.i, t, dur, max, colorful, userHue, direction);
    k.light.style.setProperty("--lit-rgb", `${L.rgb[0]},${L.rgb[1]},${L.rgb[2]}`);
    k.light.style.setProperty("--lit-a", Math.max(0, Math.min(0.96, L.alpha)).toFixed(3));
  }
}

export function applyLightEffect(container, f = funcState()) {
  const board = container.querySelector(".mini-kb");
  if (!board || !state.layout) return;
  const max = Math.max(0, Math.min(0.95, (Number(f.brightness) || 0) / 100 * 0.95));
  const dur = effectDuration(f.speed);
  // 预览层使用固件灯效值（K97 官方 26 项，0=预设，255=关灯）。
  const fx = effectById(f.effect);
  const displayEffect = fx.id;
  board.dataset.effect = String(displayEffect);
  board.dataset.fxDur = String(dur);
  board.dataset.fxMax = String(max);
  board.dataset.fxColorful = f.colorful ? "1" : "0";
  board.dataset.fxHue = String(Math.round(rgbHue(f.rgb)));
  board.dataset.fxDirection = String(Number(f.direction) || 0);
  board.style.setProperty("--fx-rgb", f.rgb.join(","));
  board.style.setProperty("--fx-max", max.toFixed(3));
  board.style.setProperty("--fx-dur", `${dur.toFixed(2)}s`);

  const disc = board.querySelector(".kb-fx-disc");
  if (disc) disc.remove();

  const W = state.layout.width || 1030;
  const H = state.layout.height || 320;
  const byMatrix = new Map(state.layout.keys.map((k) => [String(k.matrix), k]));
  const keys = [];
  board.querySelectorAll(".key").forEach((el, i) => {
    const k = byMatrix.get(String(el.dataset.matrix));
    if (!k) return;
    const x = (k.x + k.w / 2) / W;
    const y = (k.y + k.h / 2) / H;
    const d = distAt(x, y);
    el.style.setProperty("--i", i);
    el.style.setProperty("--hue", hueAt(x, y));
    el.style.setProperty("--col", Math.round(x * BOARD_COLS));
    el.style.setProperty("--row", Math.round(y * BOARD_ROWS));
    el.style.setProperty("--dist", d.toFixed(3));
    el.style.setProperty("--ring", Math.max(0, 1 - Math.abs(d - 0.46) / 0.54).toFixed(3));
    el.dataset.nx = x.toFixed(4);
    el.dataset.ny = y.toFixed(4);
    // 逐键颜色只属于原厂「预设」模式（effect 0）。厂商灯效绝不能把
    // state.keyColors 叠在预览上，否则界面会显示成“灯效 + 自定义颜色”
    // 的混合效果，与键盘实际固件行为不一致。
    const matrix = String(el.dataset.matrix);
    const custom = displayEffect === 0 ? state.keyColors[matrix] : null;
    if (custom) {
      const c = custom.map((n) => Math.max(0, Math.min(255, Number(n) || 0)));
      const lum = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
      el.style.setProperty("--key-rgb", c.join(","));
      el.style.setProperty("--key-ink", lum > 0.62 ? "#23211d" : "#fffaf2");
      el.classList.add("key-colored");
      el.classList.toggle("key-color-light", lum > 0.62);
      el.classList.toggle("key-color-dark", lum <= 0.62);
      el.classList.toggle("key-near-white", lum > 0.9 && Math.max(...c) - Math.min(...c) < 18);
    } else {
      el.style.removeProperty("--key-rgb");
      el.style.removeProperty("--key-ink");
      el.classList.remove("key-colored", "key-color-light", "key-color-dark", "key-near-white");
    }
    const light = el.querySelector(".key-light");
    if (light) {
      light.style.setProperty("--lit-rgb", "30,26,20");
      light.style.setProperty("--lit-a", "0");
    }
    keys.push({ el, light, x, y, i, matrix });
  });
  board._fxKeys = keys;

  if (displayEffect === 0) {
    // 原厂「预设」：逐键颜色静态显示；未上色键保持熄灭。
    const a = Math.max(0, Math.min(0.96, (Number(f.brightness) || 0) / 100 * 0.9));
    keys.forEach((k) => {
      if (!k.light) return;
      if (k.el.classList.contains("key-colored")) {
        const rgb = state.keyColors[k.matrix] || [0, 0, 0];
        k.light.style.setProperty("--lit-rgb", rgb.join(","));
        k.light.style.setProperty("--lit-a", a.toFixed(3));
      } else {
        k.light.style.setProperty("--lit-a", "0");
      }
    });
    stopLightPreview();
  } else if (displayEffect === 255) {
    keys.forEach((k) => { if (k.light) k.light.style.setProperty("--lit-a", "0"); });
    stopLightPreview();
  } else {
    drawMiniLight(board, performance.now() / 1000);
    startLightPreview(board);
  }
}

export function refreshLightPreview(root = document) {
  const f = funcState();
  const lang = getLanguage();
  const kbEf = effectById(f.effect);
  const logoEf = logoEffectById(f.logoEffect);

  const host = root.querySelector("#light-preview-kb");
  if (host) {
    applyLightEffect(host, f);
    const preview = host.closest(".light-preview");
    if (preview) {
      preview.style.setProperty("--glow", Number(f.effect) !== 255
        ? `rgba(${f.rgb[0]},${f.rgb[1]},${f.rgb[2]},.35)`
        : "rgba(30,34,40,.5)");
      const name = preview.querySelector(".pv-name");
      if (name) name.textContent = `${fxName(kbEf, lang)} · ${f.brightness}%`;
      const motion = preview.querySelector(".pv-motion");
      if (motion) motion.textContent = `${kbEf.motion} · 写入值 ${kbEf.id}`;
    }
    const status = root.querySelector("#light-zone-keyboard .lz-status");
    if (status) status.textContent = `${fxName(kbEf, lang)} · ${f.brightness}%`;
  }
  const logoHost = root.querySelector("#light-preview-logo");
  if (logoHost) {
    applyLogoEffect(logoHost, f);
    const preview = logoHost.closest(".logo-preview");
    if (preview) {
      preview.style.setProperty("--glow", Number(f.logoEffect) !== 11
        ? `rgba(${f.logoRgb[0]},${f.logoRgb[1]},${f.logoRgb[2]},.35)`
        : "rgba(30,34,40,.5)");
      const name = preview.querySelector(".pv-name");
      if (name) name.textContent = `${fxName(logoEf, lang)} · ${f.logoBrightness}%`;
      const motion = preview.querySelector(".pv-motion");
      if (motion) motion.textContent = `${logoEf.motion} · 写入值 ${logoEf.id}`;
    }
    const status = root.querySelector("#light-zone-logo .lz-status");
    if (status) status.textContent = `${fxName(logoEf, lang)} · ${f.logoBrightness}%`;
  }

  // 键盘灯效卡片：共享参数（颜色/混色/方向/速度/亮度）与键盘实际写入同步，
  // 各自保留 data-effect；亮度与初始渲染一致保留 30% 下限。
  const thumbBright = Math.max(THUMB_MIN_BRIGHT, Math.min(100, Number(f.brightness) || 0));
  const max = Math.min(0.95, thumbBright / 100 * 0.95);
  const dur = effectDuration(f.speed);
  root.querySelectorAll(".fx-board").forEach((board) => {
    board.style.setProperty("--fx-rgb", f.rgb.join(","));
    board.style.setProperty("--fx-max", max.toFixed(3));
    board.style.setProperty("--fx-dur", `${dur.toFixed(2)}s`);
    const canvas = board.querySelector("canvas.fx-canvas");
    if (canvas) {
      canvas.dataset.speed = String(clampSpeed(f.speed));
      canvas.dataset.brightness = String(thumbBright);
      canvas.dataset.colorful = f.colorful ? "1" : "0";
      canvas.dataset.rgb = f.rgb.join(",");
      canvas.dataset.direction = String(Number(f.direction) || 0);
    }
  });

  // 灯箱 12 张模式缩略卡：同样跟随当前灯箱颜色/混色/方向/速度与亮度下限。
  const logoBright = Math.max(THUMB_MIN_BRIGHT, Math.min(100, Number(f.logoBrightness) || 0));
  const logoMax = Math.min(0.95, logoBright / 100 * 0.95);
  const logoDur = effectDuration(f.logoSpeed);
  const logoRgb = f.logoRgb || [255, 0, 0];
  root.querySelectorAll('.logo-board[data-thumb="1"]').forEach((board) => {
    board.dataset.colorful = f.logoColorful ? "1" : "0";
    board.dataset.direction = String(Number(f.logoDirection) || 0);
    board.style.setProperty("--fx-rgb", logoRgb.join(","));
    board.style.setProperty("--fx-max", logoMax.toFixed(3));
    board.style.setProperty("--fx-dur", `${logoDur.toFixed(2)}s`);
  });
}