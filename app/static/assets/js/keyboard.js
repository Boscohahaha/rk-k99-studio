/* 键盘可视化渲染 */
import { keyDisplay, escapeHtml, MODIFIERS, clamp } from "./catalog.js";
import { keyTuple, defaultTuple, isChanged, state } from "./state.js";

const MOD_CODES = new Set([224, 225, 226, 227, 228, 229, 230, 231]);

function keyClass(k, layer) {
  const cls = ["key"];
  if (k.matrix === 101 || (k.label || "").toLowerCase() === "fn") cls.push("fn");
  if (MOD_CODES.has(Number(k.code))) cls.push("mod");
  if (k.x >= 855) cls.push("numpad");
  if (isChanged(layer, k.matrix)) cls.push("changed");
  if (String(k.matrix) === String(state.selectedMatrix)) cls.push("selected");
  return cls.join(" ");
}

function tupleMatches(tuple, pressed) {
  if (!tuple || !pressed || !pressed.size) return false;
  if (tuple.type === 16) {
    let ok = false;
    if (tuple.code1) {
      MODIFIERS.forEach((m, i) => {
        if ((tuple.code1 & m.bit) && pressed.has(224 + i)) ok = true;
      });
    }
    if (tuple.code2 && pressed.has(tuple.code2)) ok = true;
    return ok;
  }
  if (tuple.type === 240) return pressed.has(240);
  return false;
}

export class KeyboardView {
  constructor(container, { interactive = true, mini = false, onSelect = null, keyColors = null } = {}) {
    this.container = container;
    this.interactive = interactive;
    this.mini = mini;
    this.onSelect = onSelect;
    this.keyColors = keyColors || {};
    this.layer = 0;
    this.pressed = new Set();
    this.root = document.createElement("div");
    this.root.className = "kb-stage-wrap" + (mini ? " mini-kb" : "");
    // 迷你键盘默认只读；逐键取色键盘需要接收点击，因此显式标记 interactive。
    this.root.classList.toggle("interactive", Boolean(interactive));
    this.stage = document.createElement("div");
    this.stage.className = "kb-stage";
    this.root.appendChild(this.stage);
    container.innerHTML = "";
    container.appendChild(this.root);
    this.stage.addEventListener("click", (e) => {
      const el = e.target.closest(".key");
      if (!el || !this.interactive) return;
      if (this.onSelect) this.onSelect(Number(el.dataset.matrix));
    });
    this.ro = new ResizeObserver(() => this.fit());
    this.ro.observe(container);
    this.render();
  }

  setLayer(layer) { this.layer = layer; this.render(); }

  setPressed(set) {
    this.pressed = set || new Set();
    this.stage.querySelectorAll(".key").forEach((el) => {
      const m = Number(el.dataset.matrix);
      const t = keyTuple(this.layer, m);
      el.classList.toggle("pressed", tupleMatches(t, this.pressed) || tupleMatches(defaultTuple(m), this.pressed));
    });
  }

  setTested(set) {
    this.tested = set || new Set();
    this.stage.querySelectorAll(".key").forEach((el) => {
      const m = Number(el.dataset.matrix);
      const t = keyTuple(this.layer, m);
      const hit = tupleMatches(t, this.tested) || tupleMatches(defaultTuple(m), this.tested);
      el.classList.toggle("tested", hit);
    });
  }

  setSelected(matrix) {
    this.stage.querySelectorAll(".key.selected").forEach((el) => el.classList.remove("selected"));
    if (matrix == null) return;
    const el = this.stage.querySelector(`.key[data-matrix="${matrix}"]`);
    if (el) el.classList.add("selected");
  }

  setKeyColors(map) {
    this.keyColors = map || {};
    this.stage.querySelectorAll(".key").forEach((el) => {
      const c = this.keyColors[String(el.dataset.matrix)];
      if (!c) {
        el.classList.remove("key-colored", "key-color-light", "key-color-dark", "key-near-white");
        el.style.removeProperty("--key-rgb");
        el.style.removeProperty("--key-ink");
        return;
      }
      const [r, g, b] = c.map((n) => clamp(Number(n) || 0, 0, 255));
      const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      el.style.setProperty("--key-rgb", `${r},${g},${b}`);
      el.style.setProperty("--key-ink", lum > 0.62 ? "#23211d" : "#fffaf2");
      el.classList.add("key-colored");
      el.classList.toggle("key-color-light", lum > 0.62);
      el.classList.toggle("key-color-dark", lum <= 0.62);
      el.classList.toggle("key-near-white", lum > 0.9 && Math.max(r, g, b) - Math.min(r, g, b) < 18);
    });
  }

  render() {
    if (!state.layout) return;
    const frag = document.createDocumentFragment();
    for (const k of state.layout.keys) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `${keyClass(k, this.layer)}${this.mini ? " mini" : ""}`;
      el.dataset.matrix = k.matrix;
      const c = this.keyColors[String(k.matrix)];
      if (c) {
        el.classList.add("key-colored");
        el.style.setProperty("--key-rgb", c.join(","));
      }
      el.style.left = `${k.x}px`;
      el.style.top = `${k.y}px`;
      el.style.width = `${k.w}px`;
      el.style.height = `${k.h}px`;
      el.title = `${k.label} · 矩阵 ${k.matrix}`;
      const cur = keyTuple(this.layer, k.matrix);
      const changed = isChanged(this.layer, k.matrix);
      el.innerHTML = (this.mini ? `<span class="key-light"></span>` : "") +
        `<span class="key-label">${escapeHtml(k.label || k.name || "")}</span>` +
        (changed ? `<span class="key-sub">${escapeHtml(keyDisplay(cur))}</span>` : "");
      frag.appendChild(el);
    }
    this.stage.innerHTML = "";
    this.stage.appendChild(frag);
    this.setKeyColors(this.keyColors);
    this.fit();
  }

  fit() {
    const w = this.container.clientWidth;
    if (!w) return;
    const scale = Math.min(1, w / 1030);
    this.stage.style.transform = `translateX(-50%) scale(${scale})`;
    this.stage.style.transformOrigin = "top center";
    this.stage.style.left = "50%";
    this.root.style.height = `${Math.round(320 * scale)}px`;
  }

  destroy() { this.ro.disconnect(); }
}

export function mountMiniKeyboard(container) {
  return new KeyboardView(container, { interactive: false, mini: true });
}

export function pressedName(code) {
  const map = {
    224: "LCtrl", 225: "LShift", 226: "LAlt", 227: "LWin",
    228: "RCtrl", 229: "RShift", 230: "RAlt", 231: "RWin",
  };
  if (map[code]) return map[code];
  if (Number(code) >= 2000) {
    const media = {
      181: "上一曲", 182: "下一曲", 183: "停止", 205: "播放/暂停",
      226: "静音", 233: "音量+", 234: "音量-",
    };
    return media[Number(code) - 2000] || `媒体键 ${Number(code) - 2000}`;
  }
  const k = state.layout?.keys.find((x) => Number(x.code) === Number(code));
  return k ? k.label : `HID ${code}`;
}
