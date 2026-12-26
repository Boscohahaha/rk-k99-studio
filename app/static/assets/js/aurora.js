/* 极光联动：麦克风频谱 → 键盘逐键颜色 / 灯箱脉冲 */
import { api } from "./api.js";
import { state } from "./state.js";
import { icon, escapeHtml as h, clamp } from "./catalog.js";
import { KeyboardView } from "./keyboard.js";
import { toast } from "./ui.js";

const N_BANDS = 16;
const CUSTOM_DEFAULT = ["#ff6b57", "#ffb347", "#ffe66d", "#7ed957", "#42d9c8", "#4aa8ff", "#7b6cff", "#ff5fd2"];
const DISPLAY_MODES = [
  ["rainbow", "彩虹色"], ["rainbow-rev", "彩虹反向"], ["spectrum", "色谱循环"],
  ["aurora-green", "极光绿"], ["ice", "冰蓝"], ["sunset", "日落橙"], ["white", "纯白"],
];
const BG_MODES = [["none", "无"], ["breathe", "呼吸"], ["spectrum", "频谱"], ["fixed", "固定色"]];

let view = null;
let audioCtx = null;
let analyser = null;
let micStream = null;
let active = false;
let timer = null;
let sending = false;
let unloadHandler = null;
let bands = new Array(N_BANDS).fill(0);
let amp = 0;
let phase = 0;
let imageData = null;
let imageCanvas = null;
let customColors = [...CUSTOM_DEFAULT];
let currentMode = "classic";
let onlineStyle = "wave";
let bgColor = "#3a2bd8";
let lastError = "";

function hslToRgb(hue, sat = 1, light = 0.5) {
  const hh = ((hue % 360) + 360) % 360 / 60;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(hh % 2 - 1));
  let r = 0, g = 0, b = 0;
  if (hh < 1) [r, g, b] = [c, x, 0];
  else if (hh < 2) [r, g, b] = [x, c, 0];
  else if (hh < 3) [r, g, b] = [0, c, x];
  else if (hh < 4) [r, g, b] = [0, x, c];
  else if (hh < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = light - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function hexRgb(hex) {
  const s = String(hex || "#ffffff").replace("#", "");
  const n = parseInt(s.length === 3 ? s.split("").map((c) => c + c).join("") : s, 16);
  if (!Number.isFinite(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  return [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t));
}

function scaleRgb(rgb, v) {
  const k = clamp(v, 0, 1);
  return rgb.map((c) => Math.round(c * k));
}

function displayColor(band, nx, t) {
  const mode = document.querySelector("#aurora-display")?.value || "rainbow";
  if (mode === "white") return [255, 255, 255];
  if (mode === "aurora-green") return hslToRgb(120 + band * 3, 0.85, 0.5);
  if (mode === "ice") return hslToRgb(185 + band * 2, 0.8, 0.6);
  if (mode === "sunset") return hslToRgb(12 + band * 4, 0.95, 0.55);
  if (mode === "spectrum") return hslToRgb((band / N_BANDS) * 320 + t * 18, 0.95, 0.52);
  const hue = mode === "rainbow-rev" ? 320 - nx * 320 + t * 22 : nx * 320 + t * 22;
  return hslToRgb(hue, 0.92, 0.52);
}

function onlineColor(nx, ny, i, t) {
  if (onlineStyle === "stars") {
    const v = 0.35 + 0.65 * Math.abs(Math.sin(i * 12.9898 + t * 2.1));
    return hslToRgb(190 + i * 7 + t * 12, 0.55, 0.45 + v * 0.25);
  }
  if (onlineStyle === "breathe") {
    const v = 0.45 + 0.55 * Math.sin(t * 1.2 + nx * 6);
    return hslToRgb(255 + v * 50, 0.78, 0.5 + v * 0.16);
  }
  const v = 0.5 + 0.5 * Math.sin((nx * 2.4 - ny * 1.6) * Math.PI * 2 + t * 2.2 + i * 0.08);
  return hslToRgb(nx * 300 + t * 35, 0.9, 0.35 + v * 0.35);
}

function currentBands() {
  let raw;
  if (analyser) {
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteFrequencyData(data);
    raw = new Array(N_BANDS).fill(0);
    // 对数分频：低频占更多可视宽度，高频不至于挤成一条线。
    for (let i = 0; i < N_BANDS; i++) {
      const start = Math.floor(Math.pow(i / N_BANDS, 2.1) * data.length * 0.62);
      const end = Math.max(start + 1, Math.floor(Math.pow((i + 1) / N_BANDS, 2.1) * data.length * 0.62));
      let sum = 0, n = 0;
      for (let j = start; j < end; j++) { sum += data[j]; n++; }
      raw[i] = n ? sum / n : 0;
    }
  } else {
    // 没有麦克风时用可解释的演示频谱，保证预览仍能展示律动。
    raw = [];
    for (let i = 0; i < N_BANDS; i++) {
      const v = 0.5 + 0.5 * Math.sin(phase * 1.7 + i * 0.62) * Math.cos(phase * 0.55 + i * 0.23);
      raw.push(clamp(v, 0.05, 1) * 180);
    }
  }
  // 时间平滑：避免 FFT/演示数据在帧与帧之间突然跳变，看起来像“狂闪”。
  return raw.map((v, i) => bands[i] * 0.62 + v * 0.38);
}

function computeColors() {
  const keys = state.layout?.keys || [];
  const layoutW = Number(state.layout?.width) || 1030;
  const layoutH = Number(state.layout?.height) || 320;
  const gain = 0.55 + (Number(document.querySelector("#aurora-amplitude")?.value) || 65) / 100 * 1.3;
  const bgMode = document.querySelector("#aurora-bg-mode")?.value || "none";
  const bgLevel = (Number(document.querySelector("#aurora-bg-brightness")?.value) || 35) / 100;
  const map = {};
  const colors = new Array(128 * 3).fill(0);
  const t = phase;
  const mode = currentMode;
  const custom = customColors.map(hexRgb);

  for (const k of keys) {
    const nx = clamp((k.x + k.w / 2) / layoutW, 0, 0.999);
    const ny = clamp((k.y + k.h / 2) / layoutH, 0, 0.999);
    const band = Math.min(N_BANDS - 1, Math.floor(nx * N_BANDS));
    const energy = clamp((bands[band] / 255) * gain, 0, 1);
    const overall = clamp(amp / 255 * gain, 0, 1);
    let rgb;
    if (mode === "online") {
      rgb = scaleRgb(onlineColor(nx, ny, Number(k.matrix) || 0, t), 0.46 + overall * 0.44);
    } else if (mode === "image") {
      if (imageData) {
        const ix = Math.min(159, Math.floor(nx * 160));
        const iy = Math.min(79, Math.floor(ny * 80));
        const p = (iy * 160 + ix) * 4;
        rgb = [imageData[p], imageData[p + 1], imageData[p + 2]];
        rgb = scaleRgb(rgb, 0.38 + overall * 0.55);
      } else {
        rgb = scaleRgb(hslToRgb(nx * 300, 0.6, 0.45), 0.42);
      }
    } else if (mode === "custom") {
      rgb = scaleRgb(custom[Math.min(custom.length - 1, band)], 0.18 + energy * 0.82);
    } else {
      rgb = scaleRgb(displayColor(band, nx, t), 0.18 + energy * 0.82);
    }

    if (bgMode !== "none" && energy < 0.18) {
      let bg;
      if (bgMode === "fixed") bg = hexRgb(bgColor);
      else if (bgMode === "spectrum") bg = hslToRgb(nx * 300 + t * 15, 0.7, 0.5);
      else bg = hslToRgb(190 + nx * 80, 0.5, 0.5);
      const pulse = bgMode === "breathe" ? 0.18 + 0.82 * (0.5 + 0.5 * Math.sin(t * 1.4)) : 1;
      rgb = mix(rgb, scaleRgb(bg, bgLevel * pulse), 0.55);
    }

    const id = Number(k.matrix);
    if (Number.isFinite(id) && id >= 0 && id < 128) {
      colors[id * 3] = rgb[0];
      colors[id * 3 + 1] = rgb[1];
      colors[id * 3 + 2] = rgb[2];
      map[String(id)] = rgb;
    }
  }
  let sum = [0, 0, 0], n = 0;
  for (let i = 0; i < 128; i++) {
    sum[0] += colors[i * 3]; sum[1] += colors[i * 3 + 1]; sum[2] += colors[i * 3 + 2]; n++;
  }
  const avg = n ? sum.map((v) => Math.round(v / n)) : [255, 255, 255];
  return { colors, map, avg };
}

function drawBars() {
  const canvas = document.querySelector("#aurora-dots");
  if (!canvas) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, w, h);
  const n = 28;
  const gap = 4 * dpr;
  const bw = (w - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    const b = bands[Math.min(N_BANDS - 1, Math.floor(i / n * N_BANDS))] / 255;
    const bh = Math.max(2 * dpr, b * h * 0.92);
    const x = i * (bw + gap);
    const hue = 18 + i * 7 + phase * 20;
    const grad = ctx.createLinearGradient(0, h - bh, 0, h);
    grad.addColorStop(0, `hsla(${hue}, 92%, 62%, .95)`);
    grad.addColorStop(1, `hsla(${hue + 30}, 90%, 50%, .25)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    const r = Math.min(bw / 2, 3 * dpr);
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, h - bh, bw, bh, r);
    } else {
      ctx.rect(x, h - bh, bw, bh);
    }
    ctx.fill();
  }
}

function renderLightbox(avg) {
  const box = document.querySelector("#aurora-lightbox");
  if (!box || !box.children.length) return;
  const level = 0.25 + clamp(amp / 255, 0, 1) * 0.75;
  const rgb = avg || [120, 90, 255];
  Array.from(box.children).forEach((el, i) => {
    const local = clamp(level * (0.55 + 0.45 * Math.abs(Math.sin(phase * 2 + i * 0.5))), 0.08, 1);
    el.style.background = `rgb(${rgb.map((c) => Math.round(c * local)).join(",")})`;
    el.style.boxShadow = `0 0 ${Math.round(8 + 18 * local)}px rgba(${rgb.join(",")},${0.16 + local * 0.55})`;
  });
}

function renderPreview(result) {
  if (view) view.setKeyColors(result.map);
  drawBars();
  renderLightbox(result.avg);
  const status = document.querySelector("#aurora-level");
  if (status) status.textContent = `${Math.round(clamp(amp / 255, 0, 1) * 100)}%`;
}

function tick() {
  phase += 0.055;
  bands = currentBands();
  const nextAmp = bands.reduce((a, b) => a + b, 0) / N_BANDS;
  amp = amp * 0.64 + nextAmp * 0.36;
  const result = computeColors();
  renderPreview(result);
  if (!active) return;
  if (sending) return;
  sending = true;
  const logo = {
    brightness: Math.round(clamp(18 + (amp / 255) * 82, 0, 100)),
    color: result.avg,
  };
  api.auroraFrame(result.colors, logo).then(() => {
    lastError = "";
  }).catch((e) => {
    lastError = e.message;
    if (active) {
      setRunning(false);
      toast("极光联动已停止：" + e.message, "err", 6000);
    }
  }).finally(() => { sending = false; });
}

function setRunning(on) {
  active = on;
  const box = document.querySelector(".aurora-shell");
  if (box) box.classList.toggle("running", on);
  const start = document.querySelector("#aurora-start");
  const stop = document.querySelector("#aurora-stop");
  if (start) start.disabled = on;
  if (stop) stop.disabled = !on;
  const tag = document.querySelector("#aurora-run-state");
  if (tag) tag.textContent = on ? "实时输出中" : "未启动";
  if (tag) tag.className = "aurora-run-state" + (on ? " on" : "");
}

async function startAudio() {
  if (analyser) return true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("当前浏览器不支持麦克风");
    const request = navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    let timedOut = false;
    request.then((s) => {
      if (timedOut) s.getTracks().forEach((t) => t.stop());
    }).catch(() => {});
    // 浏览器权限提示在后台标签页可能一直不返回；超时后先用演示律动，
    // 不让“启动联动”按钮看起来毫无反应。
    micStream = await Promise.race([
      request,
      new Promise((_, reject) => setTimeout(() => { timedOut = true; reject(new Error("麦克风请求超时")); }, 4200)),
    ]);
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const src = audioCtx.createMediaStreamSource(micStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.72;
    src.connect(analyser);
    const mic = document.querySelector("#aurora-mic-state");
    if (mic) mic.textContent = "麦克风已接入";
    return true;
  } catch (e) {
    const mic = document.querySelector("#aurora-mic-state");
    if (mic) mic.textContent = "未获取麦克风 · 演示律动";
    toast("没有取得麦克风权限，已切换为演示律动；点击浏览器地址栏的权限图标可重新允许。", "info", 5200);
    return false;
  }
}

async function startAurora() {
  const keyboard = document.querySelector("#aurora-keyboard")?.checked !== false;
  const lightbox = document.querySelector("#aurora-lightbox-toggle")?.checked !== false;
  if (!keyboard && !lightbox) {
    toast("请至少勾选「背光灯」或「灯箱灯」", "err");
    return;
  }
  try {
    await startAudio();
    await api.auroraStart(keyboard, lightbox);
    setRunning(true);
    toast("极光联动已启动：键盘逐键跟随音频，灯箱使用固件呼吸（不再高频重写）", "ok", 3600);
  } catch (e) {
    setRunning(false);
    toast("启动失败：" + e.message, "err", 6000);
  }
}

async function stopAurora(showToast = true) {
  if (!active) return;
  setRunning(false);
  try {
    await api.auroraStop();
    if (showToast) toast("极光联动已停止，键盘灯已恢复", "ok", 2600);
  } catch (e) {
    toast("停止时恢复灯效失败：" + e.message, "err", 6000);
  }
}

function buildCustomControls(box) {
  if (!box) return;
  box.innerHTML = `<div class="aurora-custom-grid">${customColors.map((c, i) => `
    <label class="aurora-color"><input type="color" data-custom="${i}" value="${c}"><span>${i + 1}</span></label>`).join("")}</div>`;
}

function buildModeExtra() {
  const box = document.querySelector("#aurora-extra");
  if (!box) return;
  if (currentMode === "custom") {
    buildCustomControls(box);
  } else if (currentMode === "image") {
    box.innerHTML = `<label class="field compact"><span>选择图片（映射到键位）</span><input id="aurora-image" type="file" accept="image/*"></label>
      <p class="macro-note">图片会按键盘的相对位置采样；没有图片时使用渐变占位。</p>`;
  } else if (currentMode === "online") {
    box.innerHTML = `<label class="field compact"><span>在线动效</span><select id="aurora-online">
      <option value="wave">彩虹波</option><option value="stars">星光闪烁</option><option value="breathe">极光呼吸</option></select></label>`;
  } else {
    box.innerHTML = `<p class="macro-note">经典律动：低频在左侧，高频在右侧；麦克风越响，颜色越亮。</p>`;
  }
}

export function auroraPageHTML() {
  return `
  <section class="aurora-shell">
    <div class="aurora-stage panel">
      <div class="aurora-stage-head">
        <div><span class="eyebrow">AURORA LINK</span><h3>音乐与灯光，实时联动</h3></div>
        <div class="aurora-stage-badges">
          <span class="aurora-mic" id="aurora-mic-state">麦克风未接入</span>
          <span class="aurora-run-state" id="aurora-run-state">未启动</span>
        </div>
      </div>
      <div class="aurora-visual">
        <canvas id="aurora-dots" aria-label="音频频谱"></canvas>
        <div class="aurora-level"><span>振幅</span><b id="aurora-level">0%</b></div>
        <div class="aurora-keyboard" id="aurora-kb"></div>
        <div class="aurora-lightbox-wrap">
          <span class="aurora-lightbox-label">灯箱</span>
          <div class="aurora-lightbox" id="aurora-lightbox">${Array.from({ length: 26 }).map(() => "<i></i>").join("")}</div>
        </div>
      </div>
      <div class="aurora-stage-foot">
        <span>${icon("music")} 音频分析 512 FFT</span>
        <span>${icon("keyboard")} 逐键 RGB 实时输出</span>
        <span>${icon("sparkles")} 灯箱低频脉冲</span>
      </div>
    </div>

    <aside class="aurora-controls panel">
      <div class="panel-head"><div><span class="eyebrow">RHYTHM</span><h3>极光设置</h3></div></div>
      <div class="aurora-mode-list" role="tablist">
        <button class="aurora-mode active" data-aurora-mode="classic"><b>经典律动</b><span>音频驱动整块键盘</span></button>
        <button class="aurora-mode" data-aurora-mode="custom"><b>自定义律动</b><span>每一段频率单独配色</span></button>
        <button class="aurora-mode" data-aurora-mode="image"><b>图片映射</b><span>把图片采样到键位</span></button>
        <button class="aurora-mode" data-aurora-mode="online"><b>在线动效</b><span>无需音频的程序化动画</span></button>
      </div>
      <div id="aurora-extra" class="aurora-extra"></div>

      <div class="aurora-zone-checks">
        <label class="check"><input type="checkbox" id="aurora-keyboard" checked><span>背光灯（键盘）</span></label>
        <label class="check"><input type="checkbox" id="aurora-lightbox-toggle" checked><span>灯箱灯</span></label>
      </div>

      <label class="field"><span>显示模式</span><select id="aurora-display">${DISPLAY_MODES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>
      <label class="field"><span>背景显示模式</span><select id="aurora-bg-mode">${BG_MODES.map(([v, n]) => `<option value="${v}">${n}</option>`).join("")}</select></label>
      <label class="field range-field"><span>振幅 <b id="aurora-amplitude-value">65%</b></span><input id="aurora-amplitude" type="range" min="0" max="100" value="65"></label>
      <label class="field range-field"><span>背景亮度 <b id="aurora-bg-value">35%</b></span><input id="aurora-bg-brightness" type="range" min="0" max="100" value="35"></label>

      <div class="aurora-actions">
        <button class="btn primary" id="aurora-start">${icon("play")}启动联动</button>
        <button class="btn ghost" id="aurora-stop" disabled>${icon("x")}停止并恢复</button>
      </div>
      <p class="macro-hint">${icon("info")} 启动后键盘临时进入逐键自定义模式；灯箱只写入一次固件呼吸，运行中不再重写整块配置，避免整块键盘闪烁。停止时自动恢复启动前的键盘灯、灯箱灯和逐键颜色。</p>
    </aside>
  </section>`;
}

export function mountAurora(root) {
  if (!root) return;
  const host = root.querySelector("#aurora-kb");
  if (host) {
    view = new KeyboardView(host, { interactive: false });
    view.setKeyColors({});
  }
  buildModeExtra();
  setRunning(false);
  const tickTimer = setInterval(tick, 120);
  timer = tickTimer;

  root.addEventListener("click", (e) => {
    const modeBtn = e.target.closest("[data-aurora-mode]");
    if (modeBtn) {
      currentMode = modeBtn.dataset.auroraMode;
      root.querySelectorAll("[data-aurora-mode]").forEach((el) => el.classList.toggle("active", el === modeBtn));
      buildModeExtra();
      return;
    }
    if (e.target.closest("#aurora-start")) { startAurora(); return; }
    if (e.target.closest("#aurora-stop")) { stopAurora(); return; }
  });

  root.addEventListener("input", (e) => {
    if (e.target.id === "aurora-amplitude") {
      const val = root.querySelector("#aurora-amplitude-value");
      if (val) val.textContent = `${e.target.value}%`;
    }
    if (e.target.id === "aurora-bg-brightness") {
      const val = root.querySelector("#aurora-bg-value");
      if (val) val.textContent = `${e.target.value}%`;
    }
    if (e.target.dataset.custom != null) {
      customColors[Number(e.target.dataset.custom)] = e.target.value;
    }
  });

  root.addEventListener("change", async (e) => {
    if (e.target.id === "aurora-online") onlineStyle = e.target.value;
    if (e.target.id === "aurora-image") {
      const file = e.target.files?.[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => {
        imageCanvas = document.createElement("canvas");
        imageCanvas.width = 160; imageCanvas.height = 80;
        const ctx = imageCanvas.getContext("2d");
        ctx.drawImage(img, 0, 0, 160, 80);
        imageData = ctx.getImageData(0, 0, 160, 80).data;
        toast("图片已载入，正在映射到键位", "ok", 2200);
      };
      img.src = URL.createObjectURL(file);
    }
    // 运行中切换「背光灯 / 灯箱灯」时，重启会话让后端同步启用/停用对应灯区。
    if (active && (e.target.id === "aurora-keyboard" || e.target.id === "aurora-lightbox-toggle")) {
      const keyboard = root.querySelector("#aurora-keyboard")?.checked !== false;
      const lightbox = root.querySelector("#aurora-lightbox-toggle")?.checked !== false;
      try {
        await api.auroraStop();
        await api.auroraStart(keyboard, lightbox);
        toast("灯光区域已更新", "ok", 2200);
      } catch (err) {
        setRunning(false);
        toast("更新灯光区域失败：" + err.message, "err", 5200);
      }
    }
  });

  // 页面刷新/关闭时尽量恢复，避免键盘停留在自定义灯效。
  if (!unloadHandler) {
    unloadHandler = () => {
      if (active) navigator.sendBeacon?.("/api/aurora/stop", "{}");
    };
    window.addEventListener("beforeunload", unloadHandler);
  }
}

export function cleanupAurora() {
  if (unloadHandler) {
    window.removeEventListener("beforeunload", unloadHandler);
    unloadHandler = null;
  }
  if (timer) { clearInterval(timer); timer = null; }
  if (active) {
    active = false;
    api.auroraStop().catch(() => {});
  }
  if (micStream) {
    micStream.getTracks().forEach((t) => t.stop());
    micStream = null;
  }
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
  analyser = null;
  if (view) { try { view.destroy(); } catch {} view = null; }
}
