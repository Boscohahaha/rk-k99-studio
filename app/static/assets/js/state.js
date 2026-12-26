/* 全局状态与配置模型 */
import { api } from "./api.js";
import { deepClone, equalTuple } from "./catalog.js";
import { parseFunc, patchFunc, funcBytes, toHex, isValidFuncRaw } from "./func.js";

export const state = {
  page: "dashboard",
  online: false,
  device: null,
  version: "1.0.0",
  layout: null,
  layoutByMatrix: new Map(),
  profiles: [],
  lightPresets: [],
  config: null,
  funcRaw: "",
  layerMaps: {},
  defaultKeys: {},
  appliedConfig: null,
  savedConfig: null,
  currentProfileId: null,
  currentProfileName: "键盘当前配置",
  layer: 0,
  selectedMatrix: null,
  // 逐键 RGB：matrix -> [r,g,b]；touched 为 true 时才把颜色写进配置。
  keyColors: {},
  keyColorTouched: false,
  keyColorDraft: [217, 119, 87],
  pickerTab: "common",
  busy: "",
  lastApply: null,
  previewLive: localStorage.getItem("k99.previewLive") === "1",
  keytest: { active: false, pressed: new Set(), browserDown: new Set(), tested: new Set(), releasedAt: new Map(), timer: null, log: [] },
  reading: false,
  bootError: "",
  settings: {},
  paths: {},
};

const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function notify(reason = "") { for (const fn of listeners) fn(reason); }

/* ---------- 布局 ---------- */
export async function loadLayout() {
  const res = await fetch("/data/layout_k99.json", { cache: "no-store" });
  if (!res.ok) throw new Error("无法加载键盘布局文件");
  const data = await res.json();
  state.layout = data;
  state.layoutByMatrix = new Map(data.keys.map((k) => [String(k.matrix), k]));
}

export function layoutKey(matrix) { return state.layoutByMatrix.get(String(matrix)); }

const MODIFIER_MASK_BY_CODE = { 224: 1, 225: 2, 226: 4, 227: 8, 228: 16, 229: 32, 230: 64, 231: 128 };

export function defaultTuple(matrix) {
  if (String(matrix) === "101") return { type: 240, code1: 255, code2: 1 };
  const d = state.defaultKeys[String(matrix)];
  if (d && (d.type || d.code1 || d.code2)) return { type: d.type, code1: d.code1, code2: d.code2 };
  const k = layoutKey(matrix);
  if (k && k.code && MODIFIER_MASK_BY_CODE[k.code]) {
    return { type: 16, code1: MODIFIER_MASK_BY_CODE[k.code], code2: 0 };
  }
  if (k && k.code) return { type: 16, code1: 0, code2: k.code };
  return { type: 0, code1: 0, code2: 0 };
}

/* ---------- 层 ---------- */
export function parseLayerHex(hex) {
  const b = funcBytes(hex || "");
  const map = {};
  for (let i = 0; i < 128; i++) {
    const t = b[i * 3], c1 = b[i * 3 + 1], c2 = b[i * 3 + 2];
    if (t || c1 || c2) map[String(i)] = { type: t, code1: c1, code2: c2 };
  }
  return map;
}

export function serializeLayerMap(map) {
  const b = new Uint8Array(512);
  for (let i = 0; i < 128; i++) {
    const t = map[String(i)];
    if (!t) continue;
    b[i * 3] = t.type & 255;
    b[i * 3 + 1] = t.code1 & 255;
    b[i * 3 + 2] = t.code2 & 255;
  }
  return toHex(b);
}

export function keyTuple(layer, matrix) {
  const map = state.layerMaps[layer] || {};
  return map[String(matrix)] || defaultTuple(matrix);
}

export function isChanged(layer, matrix) {
  const t = keyTuple(layer, matrix);
  return !equalTuple(t, defaultTuple(matrix));
}

export function setKeyTuple(layer, matrix, tuple) {
  if (!state.layerMaps[layer]) state.layerMaps[layer] = {};
  if (!tuple || (tuple.type === 0 && !tuple.code1 && !tuple.code2)) {
    delete state.layerMaps[layer][String(matrix)];
  } else {
    state.layerMaps[layer][String(matrix)] = { ...tuple };
  }
  touchConfig();
}

export function resetKey(layer, matrix) {
  if (!state.layerMaps[layer]) state.layerMaps[layer] = {};
  delete state.layerMaps[layer][String(matrix)];
  touchConfig();
}

export function resetLayer(layer) {
  state.layerMaps[layer] = {};
  touchConfig();
}

export function changedCount(layer = state.layer) {
  if (!state.layout) return 0;
  return state.layout.keys.filter((k) => isChanged(layer, k.matrix)).length;
}

function touchConfig() {
  state.config = exportConfig();
  notify("config");
}

/* ---------- 逐键颜色 ---------- */
const KEY_COLOR_COUNT = 128;

export function parseKeyColors(hex) {
  const clean = String(hex || "").replace(/[^0-9a-fA-F]/g, "").slice(0, KEY_COLOR_COUNT * 6);
  const map = {};
  for (let i = 0; i < KEY_COLOR_COUNT; i++) {
    const part = clean.slice(i * 6, i * 6 + 6).padEnd(6, "0");
    const rgb = [0, 2, 4].map((p) => parseInt(part.slice(p, p + 2), 16) || 0);
    if (rgb.some((v) => v > 0)) map[String(i)] = rgb;
  }
  return map;
}

export function serializeKeyColors(map = state.keyColors) {
  const bytes = new Uint8Array(KEY_COLOR_COUNT * 3);
  for (let i = 0; i < KEY_COLOR_COUNT; i++) {
    const c = map[String(i)];
    if (!c) continue;
    bytes[i * 3] = clampByte(c[0]);
    bytes[i * 3 + 1] = clampByte(c[1]);
    bytes[i * 3 + 2] = clampByte(c[2]);
  }
  return toHex(bytes);
}

function clampByte(v) { return Math.max(0, Math.min(255, Number(v) || 0)); }

export function keyColorAt(matrix) {
  return state.keyColors[String(matrix)] || null;
}

export function keyColorCount() {
  return Object.keys(state.keyColors).length;
}

export function setKeyColor(matrix, rgb) {
  if (matrix == null || !Array.isArray(rgb)) return;
  state.keyColors[String(matrix)] = rgb.slice(0, 3).map(clampByte);
  state.keyColorTouched = true;
  touchConfig();
}

export function clearKeyColor(matrix) {
  if (!state.keyColors[String(matrix)]) return;
  delete state.keyColors[String(matrix)];
  state.keyColorTouched = true;
  touchConfig();
}

export function clearAllKeyColors() {
  state.keyColors = {};
  state.keyColorTouched = true;
  touchConfig();
}

export function loadKeyColors(hex, { touched = false } = {}) {
  state.keyColors = parseKeyColors(hex || "");
  state.keyColorTouched = touched;
}

/* ---------- 配置模型 ---------- */
export function exportConfig() {
  const cfg = deepClone(state.config || {});
  cfg.func_raw = state.funcRaw || cfg.func_raw || "00".repeat(64);
  cfg.layers = cfg.layers || {};
  for (let l = 0; l < 4; l++) {
    if (state.layerMaps[l]) cfg.layers[String(l)] = serializeLayerMap(state.layerMaps[l]);
  }
  if (state.keyColorTouched) cfg.key_colors = serializeKeyColors();
  else if (!cfg.key_colors) cfg.key_colors = "";
  return cfg;
}

export function signature(cfg) {
  if (!cfg) return "";
  return JSON.stringify({ f: cfg.func_raw || "", l: cfg.layers || {}, k: cfg.key_colors || "" });
}

export function isDirty() {
  if (!state.config) return false;
  const sig = signature(exportConfig());
  if (state.currentProfileId && state.savedConfig) return sig !== signature(state.savedConfig);
  if (state.appliedConfig) return sig !== signature(state.appliedConfig);
  return false;
}

export function isUnapplied() {
  if (!state.config || !state.appliedConfig) return true;
  return signature(exportConfig()) !== signature(state.appliedConfig);
}

export function funcState() { return parseFunc(state.funcRaw); }

export function patchFuncState(patch) {
  state.funcRaw = patchFunc(state.funcRaw, patch);
  touchConfig();
}

/* ---------- 加载 ---------- */
export async function refreshStatus() {
  try {
    const st = await api.status();
    setStatus(st);
    return st;
  } catch (e) {
    state.online = false;
    state.device = null;
    return null;
  }
}

export function setStatus(st) {
  state.online = !!(st && st.connected);
  state.device = (st && st.device) || null;
  if (st && st.version) state.version = st.version;
}

export async function loadProfiles() {
  const res = await api.profiles();
  state.profiles = res.profiles || [];
  return state.profiles;
}

export async function loadLightPresets() {
  const res = await api.lightPresets();
  state.lightPresets = res.presets || [];
  return state.lightPresets;
}

export async function loadSettings() {
  const res = await api.settings();
  state.settings = res.settings || {};
  state.paths = res.paths || {};
  return res;
}

export function lightPresetsOf(kind) {
  return (state.lightPresets || []).filter((p) => p.kind === kind);
}

export function loadLightPresetIntoEditor(kind, preset) {
  const p = parseFunc(preset.func_raw);
  const patch = kind === "logo"
    ? { logoEffect: p.logoEffect, logoBrightness: p.logoBrightness, logoSpeed: p.logoSpeed, logoColorful: p.logoColorful, logoRgb: p.logoRgb, logoDirection: p.logoDirection }
    : { effect: p.effect, brightness: p.brightness, speed: p.speed, colorful: p.colorful, rgb: p.rgb, direction: p.direction };
  patchFuncState(patch);
  // 键盘预设可以携带逐键颜色；没有颜色字段的旧预设保持当前颜色不动。
  if (kind === "keyboard" && preset.key_colors) {
    loadKeyColors(preset.key_colors, { touched: true });
    touchConfig();
    state.selectedMatrix = null;
  }
  notify("light-preset");
}

function applyConfigToEditor(cfg, respLayers) {
  state.config = deepClone(cfg);
  // 设备忙/半包时可能返回 0x10 填充或截断的 func；这类帧不能进入编辑器，
  // 否则后续“自动应用”会把坏状态写回键盘。
  if (isValidFuncRaw(cfg.func_raw)) {
    state.funcRaw = cfg.func_raw;
  } else if (!isValidFuncRaw(state.funcRaw)) {
    state.funcRaw = "00".repeat(64);
  }
  state.layerMaps = {};
  for (let l = 0; l < 4; l++) {
    const raw = cfg.layers && cfg.layers[String(l)];
    state.layerMaps[l] = parseLayerHex(raw || "");
  }
  loadKeyColors(cfg.key_colors || "", { touched: false });
  if (respLayers) {
    for (let l = 0; l < 4; l++) {
      if (respLayers[String(l)] && respLayers[String(l)].keys) {
        state.layerMaps[l] = deepClone(respLayers[String(l)].keys);
      }
    }
  }
  if (state.selectedMatrix != null) {
    const k = layoutKey(state.selectedMatrix);
    if (!k) state.selectedMatrix = null;
  }
}

export async function loadDeviceConfig({ silent = false } = {}) {
  if (!silent) state.reading = true;
  notify("reading");
  try {
    const res = await api.deviceConfig();
    setStatus({ connected: true, device: res.device, version: state.version });
    state.defaultKeys = res.default_keys || {};
    applyConfigToEditor(res.config, res.layers);
    state.appliedConfig = deepClone(exportConfig());
    state.savedConfig = null;
    state.currentProfileId = null;
    state.currentProfileName = "键盘当前配置";
    state.lastApply = { at: res.read_at, changed: 0 };
    state.bootError = "";
    matchExistingProfile();
    return res;
  } finally {
    state.reading = false;
    notify("config");
  }
}

function matchExistingProfile() {
  const sig = signature(exportConfig());
  const hit = state.profiles.find((p) => p.config && signature(p.config) === sig);
  if (hit) {
    state.currentProfileId = hit.id;
    state.currentProfileName = hit.name;
    state.savedConfig = deepClone(hit.config);
  }
}

export async function connectAndLoad() {
  state.bootError = "";
  try {
    await api.connect();
    await loadDeviceConfig();
    notify("status");
    return true;
  } catch (e) {
    state.online = false;
    state.device = null;
    state.bootError = e.message;
    notify("status");
    return false;
  }
}

export async function boot() {
  await loadLayout();
  try {
    const st = await api.status();
    setStatus(st);
  } catch (e) {
    state.bootError = e.message;
  }
  await loadProfiles();
  try { await loadLightPresets(); } catch (e) { state.lightPresets = []; }

  if (state.online) {
    try {
      await loadDeviceConfig();
    } catch (e) {
      state.bootError = e.message;
      state.online = false;
    }
  } else {
    // 键盘休眠时接收器仍可能应答握手，但读矩阵会连续超时。
    // /api/connect 现在会在握手后做一次短探测，休眠时快速失败；
    // 成功才继续读完整配置，避免整个界面卡几十秒。
    try {
      await api.connect();
      await loadDeviceConfig();
      notify("status");
    } catch (e) {
      state.bootError = e.message || "键盘未响应，按一下键盘唤醒后点「重新连接」";
      state.online = false;
    }
  }

  if (!state.config) {
    if (state.profiles.length) {
      await loadProfileIntoEditor(state.profiles[0].id, { silent: true });
    } else {
      state.config = { func_raw: "00".repeat(64), layers: { 0: "", 1: "", 2: "", 3: "" }, key_colors: "" };
      state.funcRaw = state.config.func_raw;
      state.layerMaps = { 0: {}, 1: {}, 2: {}, 3: {} };
      notify("config");
    }
  }

  if (state.online && state.profiles.length === 0) {
    try {
      const res = await api.snapshot();
      await loadProfiles();
      state.currentProfileId = res.profile.id;
      state.currentProfileName = res.profile.name;
      state.savedConfig = deepClone(res.profile.config);
      notify("profiles");
    } catch (e) { /* 快照失败不阻塞 */ }
  }
}

export async function loadProfileIntoEditor(id, { silent = false } = {}) {
  const res = await api.profile(id);
  const p = res.profile;
  applyConfigToEditor(p.config);
  state.savedConfig = deepClone(p.config);
  state.currentProfileId = p.id;
  state.currentProfileName = p.name;
  state.layer = 0;
  state.selectedMatrix = null;
  if (!silent) notify("profile");
  return p;
}

/* ---------- 保存 / 应用 ---------- */
export async function saveNewProfile(name, note = "") {
  const res = await api.createProfile(name, exportConfig(), note);
  await loadProfiles();
  state.currentProfileId = res.profile.id;
  state.currentProfileName = res.profile.name;
  state.savedConfig = deepClone(exportConfig());
  notify("profiles");
  return res.profile;
}

export async function updateCurrentProfile(name, note = "") {
  if (!state.currentProfileId) return saveNewProfile(name, note);
  const res = await api.updateProfile(state.currentProfileId, name, exportConfig(), note);
  await loadProfiles();
  state.currentProfileName = res.profile.name;
  state.savedConfig = deepClone(exportConfig());
  notify("profiles");
  return res.profile;
}

export async function applyCurrentConfig() {
  const res = await api.apply(exportConfig(), state.currentProfileName);
  if (res.config) {
    applyConfigToEditor(res.config);
    state.appliedConfig = deepClone(exportConfig());
  }
  state.lastApply = { at: new Date().toISOString(), changed: (res.changed_keys || []).reduce((n, x) => n + x.count, 0) };
  notify("config");
  return res;
}

export async function applyProfileById(id) {
  const res = await api.applyProfile(id);
  await loadProfiles();
  const p = await loadProfileIntoEditor(id, { silent: true });
  if (res.config) {
    applyConfigToEditor(res.config);
    state.appliedConfig = deepClone(exportConfig());
  }
  state.currentProfileId = p.id;
  state.currentProfileName = p.name;
  state.savedConfig = deepClone(p.config);
  state.lastApply = { at: new Date().toISOString(), changed: (res.changed_keys || []).reduce((n, x) => n + x.count, 0) };
  notify("profile");
  return res;
}

export async function duplicateProfile(id, name) {
  const res = await api.duplicateProfile(id, name);
  await loadProfiles();
  notify("profiles");
  return res.profile;
}

export async function deleteProfileById(id) {
  await api.deleteProfile(id);
  await loadProfiles();
  if (state.currentProfileId === id) {
    state.currentProfileId = null;
    state.currentProfileName = "键盘当前配置";
    state.savedConfig = null;
  }
  notify("profiles");
}

/* ---------- 按键测试 ---------- */
export async function startKeytest() {
  const res = await api.keytestStart();
  if (!res.ok) throw new Error(res.error || "无法启动按键监听");
  state.keytest.active = true;
  state.keytest.pressed = new Set();
  state.keytest.browserDown = new Set();
  state.keytest.tested = new Set();
  state.keytest.releasedAt = new Map();
  state.keytest.log = [];
  notify("keytest");
}

export async function stopKeytest() {
  try { await api.keytestStop(); } catch (e) { /* ignore */ }
  state.keytest.active = false;
  state.keytest.pressed = new Set();
  state.keytest.browserDown = new Set();
  state.keytest.releasedAt = new Map();
  notify("keytest");
}
