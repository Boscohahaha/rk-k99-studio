/* 逐键调色盘：色相/饱和度圆盘 + 明度滑杆 + 常用色 */
import { state } from "./state.js";
import { rgbToHex, hexToRgb, clamp } from "./catalog.js";

export function rgbToHsv(rgb) {
  const r = clamp(Number(rgb?.[0]) || 0, 0, 255) / 255;
  const g = clamp(Number(rgb?.[1]) || 0, 0, 255) / 255;
  const b = clamp(Number(rgb?.[2]) || 0, 0, 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max ? d / max : 0;
  return { h, s, v: max };
}

export function hsvToRgb(h, s, v) {
  const hh = ((Number(h) % 360) + 360) % 360;
  const ss = clamp(Number(s) || 0, 0, 1);
  const vv = clamp(Number(v) || 0, 0, 1);
  const c = vv * ss;
  const x = c * (1 - Math.abs((hh / 60) % 2 - 1));
  const m = vv - c;
  let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r, g, b].map((n) => Math.round((n + m) * 255));
}

function currentValue(root) {
  const el = root.querySelector("#key-color-value");
  return el ? clamp(Number(el.value) || 0, 1, 100) / 100 : 1;
}

function rangePercent(el) {
  const min = Number(el.min || 0);
  const max = Number(el.max || 100);
  const value = Number(el.value || min);
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return 0;
  return Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100));
}

export function paintColorUI(root = document) {
  const rgb = state.keyColorDraft || [217, 119, 87];
  const hex = rgbToHex(...rgb);
  const hsv = rgbToHsv(rgb);

  const preview = root.querySelector("#kc-color-preview");
  if (preview) preview.style.background = hex;
  const hexLabel = root.querySelector("#kc-draft-hex");
  if (hexLabel) hexLabel.textContent = hex.toUpperCase();

  const valueSlider = root.querySelector("#key-color-value");
  if (valueSlider && document.activeElement !== valueSlider) {
    const v = Math.max(20, Math.round(hsv.v * 100));
    valueSlider.value = String(v);
    valueSlider.style.setProperty("--p", `${rangePercent(valueSlider)}%`);
  }

  const wheel = root.querySelector("#key-color-wheel");
  if (wheel) {
    const size = 100;
    const sat = hsv.s;
    const rad = hsv.h * Math.PI / 180;
    const x = 50 + Math.sin(rad) * sat * 48;
    const y = 50 - Math.cos(rad) * sat * 48;
    const cursor = wheel.querySelector(".cw-cursor");
    if (cursor) {
      cursor.style.left = `${x}%`;
      cursor.style.top = `${y}%`;
      cursor.style.background = hex;
    }
    wheel.style.setProperty("--draft", hex);
    wheel.setAttribute("aria-valuetext", `${hex.toUpperCase()} · 色相 ${Math.round(hsv.h)}° · 饱和度 ${Math.round(hsv.s * 100)}%`);
  }

  root.querySelectorAll("[data-kc-color]").forEach((el) => {
    el.classList.toggle("active", String(el.dataset.kcColor).toLowerCase() === hex.toLowerCase());
  });
}

export function initColorWheel(root = document) {
  paintColorUI(root);

  const wheel = root.querySelector("#key-color-wheel");
  if (wheel) {
    let dragging = false;
    const pick = (e) => {
      const rect = wheel.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      const radius = Math.min(rect.width, rect.height) / 2;
      const dist = Math.min(1, Math.hypot(dx, dy) / radius);
      // CSS conic-gradient 从正上方顺时针：0° 在上，90° 在右。
      const hue = (Math.atan2(dx, -dy) * 180 / Math.PI + 360) % 360;
      state.keyColorDraft = hsvToRgb(hue, dist, currentValue(root));
      paintColorUI(root);
    };
    wheel.addEventListener("pointerdown", (e) => {
      dragging = true;
      try { wheel.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      pick(e);
      e.preventDefault();
    });
    wheel.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      pick(e);
    });
    const stop = (e) => {
      dragging = false;
      try { wheel.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    };
    wheel.addEventListener("pointerup", stop);
    wheel.addEventListener("pointercancel", stop);
    wheel.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        state.keyColorDraft = hexToRgb("#d97757");
        paintColorUI(root);
      }
    });
  }

  const value = root.querySelector("#key-color-value");
  if (value) {
    const initial = rgbToHsv(state.keyColorDraft);
    value.value = String(Math.max(20, Math.round(initial.v * 100)));
    value.style.setProperty("--p", `${rangePercent(value)}%`);
    value.addEventListener("input", () => {
      value.style.setProperty("--p", `${rangePercent(value)}%`);
      const hsv = rgbToHsv(state.keyColorDraft);
      state.keyColorDraft = hsvToRgb(hsv.h, hsv.s, Number(value.value) / 100);
      paintColorUI(root);
    });
  }

  root.querySelectorAll("[data-kc-color]").forEach((el) => {
    el.addEventListener("click", () => {
      state.keyColorDraft = hexToRgb(el.dataset.kcColor);
      paintColorUI(root);
    });
  });
}
