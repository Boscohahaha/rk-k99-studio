/* 灯箱 3D 预览场景（3 点钟方向 / 轻微仰视 / 键盘建模 / 灯箱光带 + 墙面反射）
 * 由 lightfx.js 传入 logoLight 作为唯一光效数据源；12 种模式的灯段颜色全部来自同一个 logoLight 函数。
 * 静态层（墙面/桌面/机身/键帽）按画布尺寸缓存一次，每帧只重绘墙面反光、灯带与键帽受光。 */

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const frac = (v) => ((v % 1) + 1) % 1;
const gauss = (v, c, w) => Math.exp(-Math.pow((v - c) / w, 2));
const triangleWave = (t) => { const v = ((t % 2) + 2) % 2; return v < 1 ? v : 2 - v; };

/* ---------- 3D 基础 ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };

export const LOGO_CAMS = {
  main: { pos: [34.2, -15.5, 4.28], target: [0.4, 1.5, 4.62], fov: 31.0 },
  thumb: { pos: [30, -10, 4.4], target: [0, 4.2, 4.6], fov: 28 },
};

export const LOGO_GEO = {
  CX0: -21.2, CX1: 21.2,
  CY0: -7.2, CY1: 7.0,
  DECK_F: 1.16, DECK_B: 1.98,
  KEY_Z0: 1.94, KEY_Z1: 2.54,
  FIELD_X0: -19.85, FIELD_X1: 19.85,
  FIELD_Y0: -5.55, FIELD_Y1: 4.0,
  BOX_X0: -20.0, BOX_X1: 20.0,
  BOX_Y0: 4.45, BOX_Y1: 6.9,
  BOX_CREST: 3.98,
  WALL_Y: 10.7,
};
const G = LOGO_GEO;

// 灯箱扩散罩弧面剖线（y,z）：由前下 → 后上
const ARC = [
  [4.52, 2.82],
  [4.95, 3.52],
  [5.62, 3.98],
  [6.42, 4.10],
];
const BAND_GAIN = [0.46, 1.0, 0.72];

function makeCamera(preset, w, h) {
  const pos = preset.pos, target = preset.target;
  const f = norm(sub(target, pos));
  const r = norm(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  const focal = (h / 2) / Math.tan(preset.fov * Math.PI / 360);
  const P = (x, y, z) => {
    const d = [x - pos[0], y - pos[1], z - pos[2]];
    const cz = Math.max(0.15, dot(d, f));
    return {
      x: w / 2 + dot(d, r) / cz * focal,
      y: h / 2 - dot(d, u) / cz * focal,
      z: cz,
    };
  };
  return { P, focal, pos };
}

// 兜底键位布局（仅当 state.layout 尚未加载时使用，按 101 键全尺寸键盘近似排布）
let _fallbackLayout = null;
function fallbackLogoLayout() {
  if (_fallbackLayout) return _fallbackLayout;
  const rows = [
    "Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 PrtSc ScrLk Pause Ins Home PgUp Del End PgDn",
    "~ 1 2 3 4 5 6 7 8 9 0 - = Backspace Num / * -",
    "Tab Q W E R T Y U I O P [ ] \\ 7 8 9 +",
    "Caps A S D F G H J K L ; ' Enter 4 5 6 |",
    "Shift Z X C V B N M , . / Shift 1 2 3 Enter",
    "Ctrl Win Alt Space Alt Fn Ctrl 0 . Del",
  ];
  const keys = [];
  rows.forEach((row, ri) => {
    const names = row.split(" ");
    const kw = 986 / names.length;
    names.forEach((nm, i) => {
      keys.push({ matrix: ri, name: nm, label: nm, x: 6 + i * kw + 2, y: 8 + ri * 51, w: kw - 4, h: 45 });
    });
  });
  _fallbackLayout = { width: 1030, height: 320, keys };
  return _fallbackLayout;
}

/* ---------- 画布辅助 ---------- */
function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}
function fillPoly(ctx, pts, style) { poly(ctx, pts); ctx.fillStyle = style; ctx.fill(); }
function strokeLine(ctx, a, b, style, lw = 1) {
  ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.stroke();
}
function strokePoly(ctx, pts, style, lw = 1) {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.strokeStyle = style; ctx.lineWidth = lw; ctx.stroke();
}
function scalePoly(pts, cx, cy, k) {
  return pts.map((p) => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k }));
}
function quad3(P, pts3) { return pts3.map(([x, y, z]) => { const p = P(x, y, z); return { x: p.x, y: p.y }; }); }

/* ---------- 场景构建（静态层只画一次） ---------- */
export function buildLogoStage(w, h, dpr, kind, layout) {
  const compact = kind === "thumb";
  const camPreset = compact ? LOGO_CAMS.thumb : LOGO_CAMS.main;
  const cam = makeCamera(camPreset, w, h);
  const P = cam.P;
  const N = 28;

  /* --- 灯箱 28 段几何 --- */
  const segs = [];
  for (let i = 0; i < N; i += 1) {
    const xa = G.BOX_X0 + (i / N) * (G.BOX_X1 - G.BOX_X0);
    const xb = G.BOX_X0 + ((i + 1) / N) * (G.BOX_X1 - G.BOX_X0);
    const gap = 0.05;
    const a0 = xa + gap, a1 = xb - gap;
    const bands = [];
    for (let b = 0; b < 3; b += 1) {
      const [yA, zA] = ARC[b];
      const [yB, zB] = ARC[b + 1];
      bands.push(quad3(P, [[a0, yA, zA], [a0, yB, zB], [a1, yB, zB], [a1, yA, zA]]));
    }
    const yC = (ARC[1][0] + ARC[2][0]) / 2;
    const zC = (ARC[1][1] + ARC[2][1]) / 2;
    const core = quad3(P, [[a0, yC - 0.16, zC - 0.03], [a0, yC + 0.14, zC + 0.035], [a1, yC + 0.14, zC + 0.035], [a1, yC - 0.16, zC - 0.03]]);
    const glowPoly = quad3(P, [[a0, ARC[1][0], ARC[1][1]], [a0, ARC[3][0], ARC[3][1]], [a1, ARC[3][0], ARC[3][1]], [a1, ARC[1][0], ARC[1][1]]]);
    const c0 = P(a0, 5.35, 3.7), c1 = P(a1, 5.35, 3.7);
    segs.push({ bands, core, glowPoly, cx: (c0.x + c1.x) / 2, cy: (c0.y + c1.y) / 2 });
  }

  /* --- 墙面采样列 --- */
  const wallCols = [];
  const nCol = compact ? 60 : 160;
  const XA = -30, XB = 30;
  const KERNELS = { wide: 3.0, mid: 2.4, ripple: 2.0, narrow: 2.2 };
  for (let j = 0; j < nCol; j += 1) {
    const xw = XA + ((j + 0.5) / nCol) * (XB - XA);
    const pb = P(xw, G.WALL_Y, 0);
    const pt = P(xw, G.WALL_Y, 17);
    const pL = P(XA + (j / nCol) * (XB - XA), G.WALL_Y, 0);
    const pR = P(XA + ((j + 1) / nCol) * (XB - XA), G.WALL_Y, 0);
    const u = (xw - G.BOX_X0) / (G.BOX_X1 - G.BOX_X0);
    const kRaw = u * (N - 1);
    const k = clamp(kRaw, 0, N - 1);
    const over = Math.abs(kRaw - k);
    const halo = gauss(over, 0, 3.2);
    const kern = {};
    for (const [name, sg] of Object.entries(KERNELS)) {
      const arr = new Float32Array(N);
      let sum = 0;
      for (let i = 0; i < N; i += 1) {
        const d = i - k;
        const wgt = Math.exp(-d * d / (2 * sg * sg)) * halo;
        arr[i] = wgt; sum += wgt;
      }
      kern[name] = { arr, sum: Math.max(1e-5, sum) };
    }
    wallCols.push({
      x: pb.x, yBot: pb.y, yTop: pt.y,
      xL: Math.min(pL.x, pR.x), xR: Math.max(pL.x, pR.x),
      kern,
    });
  }

  /* --- 静态背景层 --- */
  const back = document.createElement("canvas");
  back.width = Math.round(w * dpr); back.height = Math.round(h * dpr);
  const bg = back.getContext("2d");
  bg.scale(dpr, dpr);

  bg.fillStyle = "#090807";
  bg.fillRect(0, 0, w, h);

  // 墙面
  const wallQuad = quad3(P, [[-110, G.WALL_Y, -1], [110, G.WALL_Y, -1], [110, G.WALL_Y, 46], [-110, G.WALL_Y, 46]]);
  {
    const g = bg.createLinearGradient(0, 0, 0, h * 0.85);
    g.addColorStop(0, "#0a0908");
    g.addColorStop(0.42, "#13100d");
    g.addColorStop(0.8, "#191410");
    g.addColorStop(1, "#18130f");
    fillPoly(bg, wallQuad, g);
  }
  bg.save();
  poly(bg, wallQuad); bg.clip();
  for (const sx of [-14.2, -4.8, 4.8, 14.2, 24]) {
    strokeLine(bg, P(sx, G.WALL_Y, 0), P(sx, G.WALL_Y, 46), "rgba(255,244,228,.026)", 1);
  }
  strokeLine(bg, P(-110, G.WALL_Y, 8.6), P(110, G.WALL_Y, 8.6), "rgba(255,244,228,.028)", 1);
  strokeLine(bg, P(-110, G.WALL_Y, 0.86), P(110, G.WALL_Y, 0.86), "rgba(255,244,230,.05)", 2);
  bg.restore();

  // 桌面
  const deskQuad = quad3(P, [[-110, -40, 0], [110, -40, 0], [110, G.WALL_Y, 0], [-110, G.WALL_Y, 0]]);
  {
    const pSeam = P(0, G.WALL_Y, 0);
    const g = bg.createLinearGradient(0, pSeam.y - h * 0.12, 0, h * 1.05);
    g.addColorStop(0, "#1f1a15");
    g.addColorStop(0.32, "#17130f");
    g.addColorStop(1, "#0b0908");
    fillPoly(bg, deskQuad, g);
  }
  strokeLine(bg, P(-110, G.WALL_Y, 0), P(110, G.WALL_Y, 0), "rgba(255,240,222,.085)", 1.2);

  // 桌面柔光
  {
    const p0 = P(4, 1.2, 0);
    const rx = Math.abs(P(24, 1.2, 0).x - p0.x);
    const g = bg.createRadialGradient(p0.x, p0.y, 0, p0.x, p0.y, rx * 1.5);
    g.addColorStop(0, "rgba(255,236,210,.055)");
    g.addColorStop(1, "rgba(255,236,210,0)");
    bg.save();
    bg.translate(p0.x, p0.y); bg.scale(1, 0.25); bg.translate(-p0.x, -p0.y);
    bg.fillStyle = g; bg.beginPath(); bg.arc(p0.x, p0.y, rx * 1.5, 0, TAU); bg.fill();
    bg.restore();
  }

  // 键盘接触阴影
  bg.save();
  bg.filter = "blur(9px)";
  const shadowPts = quad3(P, [[G.CX0 - 2.2, G.CY0 - 1.6, 0], [G.CX1 + 3.0, G.CY0 - 1.4, 0], [G.CX1 + 3.2, G.CY1 + 2.0, 0], [G.CX0 - 2.2, G.CY1 + 1.2, 0]]);
  fillPoly(bg, shadowPts, "rgba(0,0,0,.62)");
  bg.restore();

  /* --- 键盘 + 灯箱外壳（静态前景层） --- */
  const front = document.createElement("canvas");
  front.width = Math.round(w * dpr); front.height = Math.round(h * dpr);
  const fg = front.getContext("2d");
  fg.scale(dpr, dpr);

  const quadTop = (x, y, z) => { const p = P(x, y, z); return { x: p.x, y: p.y }; };

  // 顶面底板
  const deck = quad3(P, [[G.CX0, G.CY0, G.DECK_F], [G.CX1, G.CY0, G.DECK_F], [G.CX1, G.BOX_Y0, G.DECK_B], [G.CX0, G.BOX_Y0, G.DECK_B]]);
  {
    const a = P(G.CX0, G.CY0, G.DECK_F), b = P(G.CX1, G.BOX_Y0, G.DECK_B);
    const g = fg.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, "#1d1915");
    g.addColorStop(1, "#2a251f");
    fillPoly(fg, deck, g);
  }
  // 键区凹槽
  const well = quad3(P, [[G.FIELD_X0 - 0.25, G.FIELD_Y0 - 0.25, 1.9], [G.FIELD_X1 + 0.25, G.FIELD_Y0 - 0.25, 1.9], [G.FIELD_X1 + 0.25, G.FIELD_Y1 + 0.2, 1.9], [G.FIELD_X0 - 0.25, G.FIELD_Y1 + 0.2, 1.9]]);
  fillPoly(fg, well, "#14110e");

  // 灯箱外壳（后挡）
  {
    const bx = G.BOX_X1 + 0.32;
    const capPts = quad3(P, [
      [bx, G.BOX_Y0, G.DECK_B], [bx, 4.52, 2.8], [bx, 4.95, 3.5], [bx, 5.62, 3.96], [bx, 6.42, 4.08],
      [bx, 6.82, 3.62], [bx, G.BOX_Y1, G.DECK_B],
    ]);
    const top = quad3(P, [[G.BOX_X0 - 0.32, ARC[3][0], ARC[3][1]], [bx, ARC[3][0], ARC[3][1]], [bx, G.BOX_Y1, G.DECK_B], [G.BOX_X0 - 0.32, G.BOX_Y1, G.DECK_B]]);
    const a = P(G.BOX_X0, ARC[3][0], ARC[3][1]), b = P(bx, G.BOX_Y1, G.DECK_B);
    const g = fg.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, "#27221c");
    g.addColorStop(1, "#15120e");
    fillPoly(fg, top, g);
    fillPoly(fg, capPts, "#231f1a");
    strokePoly(fg, capPts.slice(1, 6), "rgba(255,238,214,.20)", 1);
    strokeLine(fg, P(G.BOX_X0 - 0.32, ARC[3][0], ARC[3][1]), P(bx, ARC[3][0], ARC[3][1]), "rgba(255,238,214,.22)", 1.1);
  }

  // 灯箱扩散罩底色 + 段位槽
  {
    const basePts = [quadTop(-G.BOX_X1, ARC[0][0], ARC[0][1]), quadTop(-G.BOX_X1, ARC[3][0], ARC[3][1]), quadTop(G.BOX_X1, ARC[3][0], ARC[3][1]), quadTop(G.BOX_X1, ARC[0][0], ARC[0][1])];
    const pa = P(G.BOX_X0, 5.4, 3.6), pb2 = P(G.BOX_X1, 5.4, 3.6);
    const g = fg.createLinearGradient(pa.x, pa.y, pb2.x, pb2.y);
    g.addColorStop(0, "rgba(255,244,230,.04)");
    g.addColorStop(1, "rgba(255,244,230,.075)");
    fillPoly(fg, basePts, g);
    for (const s of segs) {
      for (let b = 0; b < 3; b += 1) fillPoly(fg, s.bands[b], `rgba(255,244,230,${0.02 + b * 0.012})`);
    }
  }

  // 机身侧面
  const sidePts = quad3(P, [[G.CX1, G.CY0, 0], [G.CX1, G.CY1, 0], [G.CX1, G.CY1, G.DECK_B], [G.CX1, G.BOX_Y0, G.DECK_B], [G.CX1, G.CY0, G.DECK_F]]);
  {
    const a = P(G.CX1, G.CY0, G.DECK_F), b = P(G.CX1, G.CY1, 0);
    const g = fg.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, "#332e27");
    g.addColorStop(0.35, "#231f1a");
    g.addColorStop(1, "#0f0d0b");
    fillPoly(fg, sidePts, g);
    strokeLine(fg, P(G.CX1, G.CY0, G.DECK_F), P(G.CX1, G.BOX_Y0, G.DECK_B), "rgba(255,240,218,.24)", 1.2);
    // 右侧 USB-C 槽
    const port = quad3(P, [[G.CX1 + 0.01, -4.4, 0.42], [G.CX1 + 0.01, -2.75, 0.42], [G.CX1 + 0.01, -2.75, 0.95], [G.CX1 + 0.01, -4.4, 0.95]]);
    fillPoly(fg, port, "rgba(8,7,6,.85)");
    const portIn = quad3(P, [[G.CX1 + 0.02, -4.15, 0.55], [G.CX1 + 0.02, -3.0, 0.55], [G.CX1 + 0.02, -3.0, 0.82], [G.CX1 + 0.02, -4.15, 0.82]]);
    fillPoly(fg, portIn, "rgba(58,50,40,.9)");
  }
  // 机身前面
  const frontPts = quad3(P, [[G.CX0, G.CY0, 0], [G.CX1, G.CY0, 0], [G.CX1, G.CY0, G.DECK_F], [G.CX0, G.CY0, G.DECK_F]]);
  {
    const g = fg.createLinearGradient(0, P(0, G.CY0, G.DECK_F).y, 0, P(0, G.CY0, 0).y);
    g.addColorStop(0, "#211d18");
    g.addColorStop(1, "#0d0b09");
    fillPoly(fg, frontPts, g);
    strokeLine(fg, P(G.CX0, G.CY0, G.DECK_F), P(G.CX1, G.CY0, G.DECK_F), "rgba(255,240,218,.20)", 1.1);
  }

  // 键帽
  const list = [];
  const srcLayout = (layout && Array.isArray(layout.keys) && layout.keys.length) ? layout : fallbackLogoLayout();
  {
    const LW = srcLayout.width || 1030, LH = srcLayout.height || 320;
    for (const k of srcLayout.keys) {
      const x0 = G.FIELD_X0 + ((k.x + 0.35) / LW) * (G.FIELD_X1 - G.FIELD_X0);
      const x1 = G.FIELD_X0 + ((k.x + k.w - 0.35) / LW) * (G.FIELD_X1 - G.FIELD_X0);
      const yb = G.FIELD_Y1 - ((k.y + 0.35) / LH) * (G.FIELD_Y1 - G.FIELD_Y0);
      const yf = G.FIELD_Y1 - ((k.y + k.h - 0.35) / LH) * (G.FIELD_Y1 - G.FIELD_Y0);
      list.push({ x0, x1, y0: yf, y1: yb, label: String(k.label || k.name || "").trim() });
    }
  }
  list.sort((a, b) => {
    const da = (a.x0 + a.x1) / 2 - cam.pos[0], db = (b.x0 + b.x1) / 2 - cam.pos[0];
    const ea = (a.y0 + a.y1) / 2 - cam.pos[1], eb = (b.y0 + b.y1) / 2 - cam.pos[1];
    return (db * db + eb * eb) - (da * da + ea * ea);
  });

  const zTop = G.KEY_Z1, zBot = G.KEY_Z0, inset = 0.14;
  const topA = P(G.FIELD_X0, 0, zTop), topB = P(G.FIELD_X1, 0, zTop);
  const topGrad = fg.createLinearGradient(topA.x, topA.y, topB.x, topB.y);
  topGrad.addColorStop(0, "#9c9180");
  topGrad.addColorStop(0.5, "#c3b8a6");
  topGrad.addColorStop(1, "#e4dccd");
  // 远处键帽略微压暗，增强纵深
  const topShade = fg.createLinearGradient(topA.x, topA.y, topB.x, topB.y);
  topShade.addColorStop(0, "rgba(10,9,8,.38)");
  topShade.addColorStop(0.45, "rgba(10,9,8,.10)");
  topShade.addColorStop(1, "rgba(10,9,8,0)");

  for (const k of list) {
    const { x0, x1, y0, y1 } = k;
    const rf = quad3(P, [[x1, y0, zBot], [x1, y1, zBot], [x1 - inset, y1 - inset, zTop], [x1 - inset, y0 + inset, zTop]]);
    fillPoly(fg, rf, "#675e51");
    const ff = quad3(P, [[x0, y0, zBot], [x1, y0, zBot], [x1 - inset, y0 + inset, zTop], [x0 + inset, y0 + inset, zTop]]);
    fillPoly(fg, ff, "#8b8070");
    // 顶面
    const tl = P(x0 + inset, y1 - inset, zTop);
    const tr = P(x1 - inset, y1 - inset, zTop);
    const bl = P(x0 + inset, y0 + inset, zTop);
    const uw = x1 - x0 - 2 * inset, uh = y1 - y0 - 2 * inset;
    const a = (tr.x - tl.x) / uw, b = (tr.y - tl.y) / uw;
    const c = (bl.x - tl.x) / uh, dd = (bl.y - tl.y) / uh;
    fg.save();
    fg.setTransform(dpr * a, dpr * b, dpr * c, dpr * dd, dpr * tl.x, dpr * tl.y);
    fg.beginPath();
    const r = Math.min(3.2, uw * 0.18, uh * 0.18);
    fg.roundRect(0, 0, uw, uh, r);
    fg.fillStyle = topGrad;
    fg.fill();
    fg.fillStyle = topShade;
    fg.fill();
    fg.strokeStyle = "rgba(255,252,246,.42)";
    fg.lineWidth = 0.22;
    fg.stroke();
    if (k.label && k.label.length <= 6) {
      const fs = k.label.length >= 4 ? uh * 0.30 : uh * 0.40;
      fg.font = `600 ${fs}px "Segoe UI", system-ui, sans-serif`;
      fg.textAlign = "center";
      fg.textBaseline = "middle";
      fg.fillStyle = "rgba(58,48,38,.60)";
      fg.fillText(k.label, uw / 2, uh / 2 + fs * 0.05, uw * 0.84);
    }
    fg.restore();
  }

  // 前面右下角 RK 铭牌
  {
    const pa = P(14.2, G.CY0, 0.82), pb = P(14.2, G.CY0, 0.5), pc = P(18.6, G.CY0, 0.82);
    fg.save();
    const a = (pc.x - pa.x) / 4.4, b = (pc.y - pa.y) / 4.4;
    const c = (pb.x - pa.x) / 0.32, dd = (pb.y - pa.y) / 0.32;
    fg.setTransform(dpr * a, dpr * b, dpr * c, dpr * dd, dpr * pa.x, dpr * pa.y);
    fg.font = "700 0.34px 'Segoe UI', system-ui, sans-serif";
    fg.textAlign = "left"; fg.textBaseline = "middle";
    fg.fillStyle = "rgba(255,235,210,.32)";
    fg.fillText("RK", 0, 0.5);
    fg.restore();
  }

  // 暗角（只压背景）
  {
    const g = bg.createRadialGradient(w * 0.56, h * 0.5, h * 0.34, w * 0.56, h * 0.5, Math.max(w, h) * 0.86);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,.56)");
    bg.fillStyle = g; bg.fillRect(0, 0, w, h);
  }

  return { w, h, dpr, compact, P, focal: cam.focal, segs, wallCols, back, front, wash: document.createElement("canvas") };
}

/* ---------- 单帧绘制 ---------- */
export function drawLogoStage(stage, ctx, t, params, lightFn) {
  const { w, h, dpr, compact, segs, wallCols, P } = stage;
  if (stage.wash.width !== Math.round(w * dpr) || stage.wash.height !== Math.round(h * dpr)) {
    stage.wash.width = Math.round(w * dpr); stage.wash.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(stage.back, 0, 0, w, h);

  const N = 28;
  const sr = new Float32Array(N), sg = new Float32Array(N), sb = new Float32Array(N), sa = new Float32Array(N);
  let anyOn = 0;
  for (let i = 0; i < N; i += 1) {
    const L = lightFn(params.effect, i, N, t, params.dur, params.max, params.colorful, params.rgb, params.direction);
    const a = clamp(L.alpha, 0, 0.96);
    sr[i] = L.rgb[0]; sg[i] = L.rgb[1]; sb[i] = L.rgb[2]; sa[i] = a;
    if (a > anyOn) anyOn = a;
  }

  const eff = params.effect;
  const kernelName = (eff === 4 || eff === 5) ? "narrow" : (eff === 9 || eff === 10) ? "ripple" : (eff === 2 || eff === 3 || eff === 8) ? "mid" : "wide";
  const washCtx = stage.wash.getContext("2d");

  if (anyOn > 0.012) {
    // ---- 墙面反光：先画进独立图层（source-over 避免接缝双倍叠加），再整体叠加到场景 ----
    washCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    washCtx.clearRect(0, 0, w, h);
    for (const col of wallCols) {
      const kn = col.kern[kernelName];
      const kw = kn.arr;
      let wsum = 0, rr = 0, gg = 0, bb = 0, peak = 0;
      for (let i = 0; i < N; i += 1) {
        const a = sa[i];
        if (a <= 0.004) continue;
        const wa = kw[i] * a;
        wsum += wa; rr += wa * sr[i]; gg += wa * sg[i]; bb += wa * sb[i];
        if (wa > peak) peak = wa;
      }
      if (wsum <= 0.0004) continue;
      const avgA = wsum / kn.sum;
      const energy = Math.min(1, Math.max(avgA, peak * 0.86));
      if (energy <= 0.004) continue;
      const R = rr / wsum, G = gg / wsum, B = bb / wsum;
      const A = energy * 0.92;
      const g = washCtx.createLinearGradient(0, col.yTop, 0, col.yBot);
      g.addColorStop(0, `rgba(${R | 0},${G | 0},${B | 0},0)`);
      g.addColorStop(0.28, `rgba(${R | 0},${G | 0},${B | 0},${(A * 0.09).toFixed(3)})`);
      g.addColorStop(0.52, `rgba(${R | 0},${G | 0},${B | 0},${(A * 0.33).toFixed(3)})`);
      g.addColorStop(0.69, `rgba(${R | 0},${G | 0},${B | 0},${(A * 0.68).toFixed(3)})`);
      g.addColorStop(0.80, `rgba(${R | 0},${G | 0},${B | 0},${(A * 0.92).toFixed(3)})`);
      g.addColorStop(0.90, `rgba(${R | 0},${G | 0},${B | 0},${(A * 0.46).toFixed(3)})`);
      g.addColorStop(1, `rgba(${R | 0},${G | 0},${B | 0},0)`);
      const xL = Math.round(col.xL), xR = Math.round(col.xR);
      if (xR <= xL) continue;
      washCtx.fillStyle = g;
      washCtx.fillRect(xL, col.yTop - 2, xR - xL, col.yBot - col.yTop + 4);
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(stage.wash, 0, 0, w, h);

    // ---- 桌面光池（灯箱在桌面上的倒影） ----
    const poolN = compact ? 5 : 9;
    for (let k = 0; k < poolN; k += 1) {
      const u = (k + 0.5) / poolN;
      const idx = u * (N - 1);
      let wsum = 0, rr = 0, gg = 0, bb = 0;
      for (let i = 0; i < N; i += 1) {
        const a = sa[i]; if (a <= 0.01) continue;
        const wgt = Math.exp(-Math.pow(i - idx, 2) / (2 * 2.4 * 2.4)) * a;
        wsum += wgt; rr += wgt * sr[i]; gg += wgt * sg[i]; bb += wgt * sb[i];
      }
      if (wsum <= 0.02) continue;
      const e = Math.min(0.92, wsum / 4.2);
      const wx = G.BOX_X0 + u * (G.BOX_X1 - G.BOX_X0);
      const pc = P(wx, G.WALL_Y - 2.1, 0);
      const pr = Math.abs(P(wx + 4.6, G.WALL_Y - 2.1, 0).x - P(wx - 4.6, G.WALL_Y - 2.1, 0).x) / 2 + 2;
      const g = ctx.createRadialGradient(pc.x, pc.y, 0, pc.x, pc.y, pr);
      g.addColorStop(0, `rgba(${(rr / wsum) | 0},${(gg / wsum) | 0},${(bb / wsum) | 0},${(e * 0.34).toFixed(3)})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.save();
      ctx.translate(pc.x, pc.y); ctx.scale(1, 0.36); ctx.translate(-pc.x, -pc.y);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pc.x, pc.y, pr * 1.4, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // ---- 涟漪：墙面上的扩散光环（模式 9 / 10） ----
    if (eff === 9 || eff === 10) {
      const D = Math.max(1, params.dur);
      for (let ring = 0; ring < 2; ring += 1) {
        const d = (t / D + 0.1 + ring) / 1.6;
        if (d < 0.02 || d > 1.0) continue;
        const R = 1.2 + d * 15;
        const alpha = (eff === 10 ? 0.30 : 0.46) * (1 - d * 0.5) * (params.max / 0.8);
        const col = params.colorful ? [sr[14], sg[14], sb[14]] : params.rgb;
        const ringPath = () => {
          const SEGS = 44;
          ctx.beginPath();
          for (let s = 0; s <= SEGS; s += 1) {
            const th = (s / SEGS) * TAU;
            const wx = Math.cos(th) * R;
            const wz = 4.0 + Math.sin(th) * R * 0.62;
            const pp = P(wx, G.WALL_Y, Math.max(0.5, wz));
            if (s === 0) ctx.moveTo(pp.x, pp.y); else ctx.lineTo(pp.x, pp.y);
          }
        };
        ctx.lineCap = "round";
        ringPath();
        ctx.strokeStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${(alpha * 0.16).toFixed(3)})`;
        ctx.lineWidth = compact ? 5 : 9; ctx.stroke();
        ringPath();
        ctx.strokeStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${(alpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = compact ? 1.6 : 2.6; ctx.stroke();
      }
    }
    ctx.restore();
  }

  ctx.drawImage(stage.front, 0, 0, w, h);

  if (anyOn > 0.012) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < N; i += 1) {
      const a = sa[i];
      if (a <= 0.012) continue;
      const s = segs[i];
      const r = sr[i] | 0, g = sg[i] | 0, b = sb[i] | 0;
      // 光晕（三层，柔光漫射）
      ctx.fillStyle = `rgba(${r},${g},${b},${(a * 0.10).toFixed(3)})`;
      poly(ctx, scalePoly(s.glowPoly, s.cx, s.cy, compact ? 2.15 : 2.5)); ctx.fill();
      ctx.fillStyle = `rgba(${r},${g},${b},${(a * 0.17).toFixed(3)})`;
      poly(ctx, scalePoly(s.glowPoly, s.cx, s.cy, compact ? 1.6 : 1.78)); ctx.fill();
      ctx.fillStyle = `rgba(${r},${g},${b},${(a * 0.26).toFixed(3)})`;
      poly(ctx, scalePoly(s.glowPoly, s.cx, s.cy, 1.32)); ctx.fill();
      // 灯体三段弧面
      for (let band = 0; band < 3; band += 1) {
        ctx.fillStyle = `rgba(${r},${g},${b},${clamp(a * BAND_GAIN[band], 0, 1).toFixed(3)})`;
        poly(ctx, s.bands[band]); ctx.fill();
      }
      if (a > 0.3) {
        ctx.fillStyle = `rgba(255,250,240,${(a * 0.42).toFixed(3)})`;
        poly(ctx, s.core); ctx.fill();
      }
    }
    // ---- 键帽受光：灯箱在键帽后缘的一层彩色反射 ----
    const spillN = compact ? 4 : 7;
    for (let k = 0; k < spillN; k += 1) {
      const u = (k + 0.5) / spillN;
      const idx = u * (N - 1);
      let wsum = 0, rr = 0, gg = 0, bb = 0;
      for (let i = 0; i < N; i += 1) {
        const a = sa[i]; if (a <= 0.01) continue;
        const wgt = Math.exp(-Math.pow(i - idx, 2) / (2 * 2.2 * 2.2)) * a;
        wsum += wgt; rr += wgt * sr[i]; gg += wgt * sg[i]; bb += wgt * sb[i];
      }
      if (wsum <= 0.03) continue;
      const e = Math.min(0.8, wsum / 4.0);
      const wx = G.BOX_X0 + u * (G.BOX_X1 - G.BOX_X0);
      const pc = P(wx, 3.1, G.KEY_Z1);
      const pr = compact ? 16 : 64;
      const g = ctx.createRadialGradient(pc.x, pc.y, 0, pc.x, pc.y, pr);
      g.addColorStop(0, `rgba(${(rr / wsum) | 0},${(gg / wsum) | 0},${(bb / wsum) | 0},${(e * 0.20).toFixed(3)})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pc.x, pc.y, pr, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }
}
