/* 首页 K99 键盘（1.14.0）
 * 交互风格参考 Aceternity UI「Keyboard」组件（https://ui.aceternity.com/components/keyboard）：
 *   - 每个键是独立的圆角键帽按钮，按下时 scale(0.98) 且内高光变暗（transition 75ms）；
 *   - 监听物理键盘 keydown/keyup（只在键盘可见时挂载，离开视口自动释放），顶部显示最近按键预览；
 *   - 键帽布局与外形改为 K99 实际 101 键（state.layout），键帽背光逐帧复用 lightfx.js 的 fxLight()
 *     与当前功能参数（灯效 / 亮度 / 速度 / 混色 / 颜色 / 方向）和逐键颜色，所以首页键盘上看到的
 *     主键区灯效与灯光效果页、键盘实际写入值一致。
 * 与 Aceternity 源码的差异（详见 README 1.14.0）：用原生 DOM 实现（项目无 React/Tailwind）；
 * 24px 键帽放大到 48px 的 K99 键距并等比放大阴影；声音（enableSound）未启用（项目无音频素材）；
 * prefers-reduced-motion: reduce 时停止灯效逐帧刷新并取消预览弹性动画。
 */
import { state, funcState } from "./state.js";
import { fxLight, effectDuration, rgbHue } from "./lightfx.js";
import { effectById, escapeHtml } from "./catalog.js";

const BOARD_PAD = 14;
const BOARD_W = 1030 + BOARD_PAD * 2;
const BOARD_H = 320 + BOARD_PAD * 2;

/* KeyboardEvent.code → USB HID Usage ID（与 layout_k99.json 的 code 字段对应） */
const HID_BY_CODE = {
  Escape: 41,
  F1: 58, F2: 59, F3: 60, F4: 61, F5: 62, F6: 63, F7: 64, F8: 65, F9: 66, F10: 67, F11: 68, F12: 69,
  Backquote: 53,
  Digit1: 30, Digit2: 31, Digit3: 32, Digit4: 33, Digit5: 34, Digit6: 35, Digit7: 36, Digit8: 37, Digit9: 38, Digit0: 39,
  Minus: 45, Equal: 46, Backspace: 42,
  Tab: 43,
  KeyQ: 20, KeyW: 26, KeyE: 8, KeyR: 21, KeyT: 23, KeyY: 28, KeyU: 24, KeyI: 12, KeyO: 18, KeyP: 19,
  BracketLeft: 47, BracketRight: 48, Backslash: 49,
  CapsLock: 57,
  KeyA: 4, KeyS: 22, KeyD: 7, KeyF: 9, KeyG: 10, KeyH: 11, KeyJ: 13, KeyK: 14, KeyL: 15,
  Semicolon: 51, Quote: 52, Enter: 40,
  ShiftLeft: 225,
  KeyZ: 29, KeyX: 27, KeyC: 6, KeyV: 25, KeyB: 5, KeyN: 17, KeyM: 16,
  Comma: 54, Period: 55, Slash: 56,
  ShiftRight: 229,
  ControlLeft: 224, MetaLeft: 227, AltLeft: 226, Space: 44, AltRight: 230, MetaRight: 231, ControlRight: 228,
  PrintScreen: 70, ScrollLock: 71, Pause: 72,
  Insert: 73, Home: 74, PageUp: 75, Delete: 76, End: 77, PageDown: 78,
  ArrowRight: 79, ArrowLeft: 80, ArrowDown: 81, ArrowUp: 82,
  NumLock: 83, NumpadDivide: 84, NumpadMultiply: 85, NumpadSubtract: 86, NumpadAdd: 87, NumpadEnter: 88,
  Numpad1: 89, Numpad2: 90, Numpad3: 91, Numpad4: 92, Numpad5: 93, Numpad6: 94, Numpad7: 95, Numpad8: 96, Numpad9: 97,
  Numpad0: 98, NumpadDecimal: 99,
  IntlBackslash: 100, ContextMenu: 101,
};

const SHIFT_DIGITS = { 1: "!", 2: "@", 3: "#", 4: "$", 5: "%", 6: "^", 7: "&", 8: "*", 9: "(", 0: ")" };
const TWO_CHAR_LABELS = {
  "{[": ["{", "["],
  "}}": ["}", "]"],
  "|\\": ["|", "\\"],
  ":;": [":", ";"],
  "\"'": ["\"", "'"],
  ",<": ["<", ","],
  ".>": [">", "."],
  "/?": ["?", "/"],
};

/** K99 键帽字符：主键区数字行补上档符号、双字符符号键拆成上下两行（与键帽印字一致）。 */
function labelLines(k) {
  const label = String(k.label || "");
  if (k.y === 60 && k.x < 650) {
    if (label === "~") return ["~", "`"];
    if (label === "-") return ["_", "-"];
    if (label === "=") return ["+", "="];
    if (SHIFT_DIGITS[label]) return [SHIFT_DIGITS[label], label];
  }
  if (TWO_CHAR_LABELS[label]) return TWO_CHAR_LABELS[label];
  return [label];
}

function keyClass(lines) {
  const maxLen = Math.max(...lines.map((s) => s.length));
  let cls = "k99-key";
  if (lines.length > 1) cls += " two-line";
  if (maxLen >= 6) cls += " label-s";
  else if (maxLen >= 4) cls += " label-m";
  return cls;
}

function fallbackLabel(code) {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return code.slice(6);
  if (code === "Space") return "Space";
  return code.replace(/(Left|Right)$/, "");
}

export function mountHeroKeyboard(container) {
  if (!container) return null;
  if (container._heroKb) {
    try { container._heroKb.destroy(); } catch (e) { /* ignore */ }
    container._heroKb = null;
  }
  const layout = state.layout && Array.isArray(state.layout.keys) && state.layout.keys.length
    ? state.layout
    : null;
  if (!layout) return null;

  const reduceMotion = typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const root = document.createElement("div");
  root.className = "k99-hero";
  const keyHTML = layout.keys.map((k) => {
    const lines = labelLines(k);
    const cap = lines.map((l) => `<span>${escapeHtml(l)}</span>`).join("");
    const aria = `${k.label || ""} 键`.trim();
    return `<button type="button" tabindex="-1" class="${keyClass(lines)}" data-matrix="${k.matrix}" data-code="${k.code}"` +
      ` style="left:${k.x}px;top:${k.y}px;width:${k.w}px;height:${k.h}px" aria-label="${escapeHtml(aria)}">` +
      `<span class="k99-lit" aria-hidden="true"></span>` +
      `<span class="k99-cap" aria-hidden="true">${cap}</span></button>`;
  }).join("");
  root.innerHTML =
    `<div class="k99-preview" aria-hidden="true"><span class="k99-preview-pop"><span class="k99-preview-key"></span></span></div>` +
    `<div class="k99-board"><div class="k99-keys" role="group" aria-label="K99 101 键键盘预览">${keyHTML}</div></div>`;
  container.appendChild(root);

  const board = root.querySelector(".k99-board");
  const preview = root.querySelector(".k99-preview");
  const previewPop = root.querySelector(".k99-preview-pop");
  const previewKey = root.querySelector(".k99-preview-key");

  /* ---------- 自适应缩放（1058×348 设计稿 → 容器宽） ---------- */
  let scale = 1;
  function fit() {
    const w = container.clientWidth || root.clientWidth || 985;
    scale = Math.min(1.15, w / BOARD_W);
    board.style.transform = `translateX(-50%) scale(${scale})`;
    root.style.height = `${Math.round(BOARD_H * scale)}px`;
  }
  fit();
  let ro = null;
  if (typeof ResizeObserver !== "undefined") {
    ro = new ResizeObserver(() => fit());
    ro.observe(container);
  } else {
    window.addEventListener("resize", fit);
  }

  /* ---------- 键位索引 ---------- */
  const keyEls = Array.from(root.querySelectorAll(".k99-key"));
  const byCode = new Map();
  const items = keyEls.map((el, i) => {
    const k = layout.keys.find((x) => String(x.matrix) === el.dataset.matrix) || { matrix: el.dataset.matrix, x: 0, y: 0, w: 48, h: 48 };
    const it = {
      el, k, i,
      code: String(k.code),
      nx: (Number(k.x) + Number(k.w) / 2) / (layout.width || 1030),
      ny: (Number(k.y) + Number(k.h) / 2) / (layout.height || 320),
      litRgb: "", litA: -1,
    };
    if (!byCode.has(it.code)) byCode.set(it.code, []);
    byCode.get(it.code).push(it);
    return it;
  });

  /* ---------- 按压状态（物理键盘 + 鼠标/触摸共用） ---------- */
  const held = new Map(); // code -> Set<source>
  let previewVisible = false;

  function markKey(code, down) {
    const list = byCode.get(String(code));
    if (!list) return;
    list.forEach((it) => it.el.classList.toggle("is-down", down));
  }

  function updatePreviewHeld() {
    preview.classList.toggle("is-held", held.size > 0 && previewVisible);
  }

  function showPreview(label) {
    previewKey.textContent = label;
    previewVisible = true;
    preview.classList.add("show");
    if (reduceMotion) { return; }
    try {
      preview.getAnimations().forEach((a) => a.cancel());
      previewPop.getAnimations().forEach((a) => a.cancel());
      preview.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 220, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
      );
      previewPop.animate(
        [
          { transform: "translateY(5px) scale(0.5)" },
          { transform: "translateY(0px) scale(1)" },
        ],
        { duration: 260, easing: "cubic-bezier(0.34, 1.56, 0.64, 1)" },
      );
      previewKey.animate(
        [{ opacity: 0, filter: "blur(10px)" }, { opacity: 0.6, filter: "blur(0px)" }],
        { duration: 50, fill: "forwards" },
      );
    } catch (e) { /* ignore */ }
  }

  function hidePreview() {
    previewVisible = false;
    preview.classList.remove("show", "is-held");
  }

  function onPress(code) {
    const list = byCode.get(code);
    if (!list) return;
    // 与 Aceternity KeystrokePreview 一致：空格 / Shift 不显示预览
    if (code === "44" || code === "225" || code === "229") { hidePreview(); return; }
    const label = (list[0].k.label || fallbackLabel(code) || "").trim();
    if (label) showPreview(label);
  }

  function setDown(code, src, down) {
    const c = String(code);
    if (!byCode.has(c)) return;
    let set = held.get(c);
    if (down) {
      if (!set) { set = new Set(); held.set(c, set); }
      const wasDown = set.size > 0;
      set.add(src);
      if (!wasDown) {
        markKey(c, true);
        onPress(c);
      }
    } else if (set) {
      set.delete(src);
      if (!set.size) {
        held.delete(c);
        markKey(c, false);
      }
    }
    updatePreviewHeld();
  }

  function clearHeld() {
    held.forEach((_, code) => markKey(code, false));
    held.clear();
    updatePreviewHeld();
  }

  /* ---------- 鼠标 / 触摸点击键帽 ---------- */
  items.forEach((it) => {
    const el = it.el;
    const srcFor = (e) => `ptr:${e.pointerId}`;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      setDown(it.code, srcFor(e), true);
    });
    const release = (e) => { if (e && e.pointerId !== undefined) setDown(it.code, srcFor(e), false); };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("lostpointercapture", release);
  });

  /* ---------- 物理键盘（仅当键盘可见时） ---------- */
  function onKeyDown(e) {
    if (e.repeat) return;
    const hid = HID_BY_CODE[e.code];
    if (hid === undefined) return;
    if (!byCode.has(String(hid))) return;
    setDown(hid, "kb", true);
  }
  function onKeyUp(e) {
    const hid = HID_BY_CODE[e.code];
    if (hid === undefined) return;
    setDown(hid, "kb", false);
  }
  function onBlur() { clearHeld(); }
  function attachKeys() {
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
  }
  function detachKeys() {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    clearHeld();
  }

  /* ---------- 灯效：逐帧复用 lightfx.fxLight（与灯光页/键盘写入同一套数学） ---------- */
  let raf = null;
  let visible = false;
  let destroyed = false;

  function applyLit(it, rgb, alpha) {
    const a = rgb && alpha > 0.004 ? Math.max(0, Math.min(0.96, alpha)) : 0;
    let rs = "";
    let luma = 0;
    if (a > 0) {
      const v = rgb.map((x) => Math.round(Math.max(0, Math.min(255, Number(x) || 0))));
      rs = v.join(",");
      luma = 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2];
    }
    if (it.litRgb === rs && Math.abs(it.litA - a) < 0.004) return;
    it.litRgb = rs;
    it.litA = a;
    const el = it.el;
    if (rs) el.style.setProperty("--lit-rgb", rs);
    el.style.setProperty("--lit-a", a.toFixed(3));
    el.style.setProperty("--lit-glow", Math.min(0.8, a * 0.62).toFixed(3));
    // 深色/高饱和背光切成白字；白、黄、浅色背光切成深字（暗色主题下键帽会被强背光盖成亮色）
    el.classList.toggle("lit-strong", a > 0.42 && !!rs && luma < 150);
    el.classList.toggle("lit-bright", a > 0.42 && !!rs && luma >= 150);
  }

  function paint(now) {
    raf = null;
    if (destroyed || !visible || !root.isConnected) return;
    const f = funcState();
    const fx = effectById(f.effect);
    const effect = fx ? fx.id : Number(f.effect) || 0;
    const brightness = Number(f.brightness) || 0;
    const max = Math.max(0, Math.min(0.95, brightness / 100 * 0.95));
    const dur = effectDuration(f.speed);
    const colorful = !!f.colorful;
    const hue = rgbHue(f.rgb);
    const dir = Number(f.direction) || 0;
    const t = now / 1000;
    for (const it of items) {
      if (effect === 0) {
        // 预设：按固件逐键颜色显示
        const c = state.keyColors && state.keyColors[String(it.k.matrix)];
        if (c && brightness > 0) applyLit(it, c, Math.min(0.96, brightness / 100 * 0.9));
        else applyLit(it, null, 0);
      } else if (effect === 255 || max <= 0) {
        applyLit(it, null, 0);
      } else {
        const L = fxLight(effect, it.nx, it.ny, it.i, t, dur, max, colorful, hue, dir);
        applyLit(it, L && L.alpha > 0.004 ? L.rgb : null, L ? L.alpha : 0);
      }
    }
    if (!reduceMotion) raf = requestAnimationFrame(paint);
  }

  function schedule() {
    if (destroyed || !visible) return;
    if (raf === null) raf = requestAnimationFrame(paint);
  }

  let io = null;
  if (typeof IntersectionObserver !== "undefined") {
    io = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      const nowVisible = !!(entry && entry.isIntersecting);
      if (nowVisible === visible) return;
      visible = nowVisible;
      if (visible) {
        attachKeys();
        schedule();
      } else {
        detachKeys();
      }
    }, { threshold: 0.1 });
    io.observe(root);
  } else {
    visible = true;
    attachKeys();
    schedule();
  }

  function destroy() {
    destroyed = true;
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    if (io) { io.disconnect(); io = null; }
    detachKeys();
    if (ro) { ro.disconnect(); ro = null; } else { window.removeEventListener("resize", fit); }
    if (root.parentNode) root.parentNode.removeChild(root);
  }

  container._heroKb = { root, destroy, fit };
  return container._heroKb;
}