/* 本地 API 封装 */
const BASE = "";

async function request(path, { method = "GET", body, timeout = 30000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
    if (!res.ok) {
      throw new Error((data && (data.error || data.message)) || `请求失败（HTTP ${res.status}）`);
    }
    if (data && data.ok === false) throw new Error(data.error || "操作失败");
    return data;
  } catch (err) {
    if (err.name === "AbortError") throw new Error("操作超时，请检查键盘连接后重试");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  get: (path, timeout) => request(path, { timeout }),
  post: (path, body = {}, timeout) => request(path, { method: "POST", body, timeout }),
  put: (path, body = {}, timeout) => request(path, { method: "PUT", body, timeout }),
  del: (path, timeout) => request(path, { method: "DELETE", timeout }),

  status: () => request("/api/status", { timeout: 12000 }),
  connect: () => request("/api/connect", { method: "POST", body: {}, timeout: 12000 }),
  deviceConfig: () => request("/api/device/config", { timeout: 45000 }),
  apply: (config, profileName) => request("/api/device/apply", { method: "POST", body: { config, profile_name: profileName }, timeout: 90000 }),
  preview: (config) => request("/api/device/apply", { method: "POST", body: { config, preview: true }, timeout: 20000 }),
  setKeyColor: (index, rgb) => request("/api/device/key-color", { method: "POST", body: { index, rgb, ensure_effect: true }, timeout: 20000 }),
  setKeyColors: (colors) => request("/api/device/key-colors", { method: "POST", body: { colors, ensure_effect: true }, timeout: 30000 }),
  snapshot: () => request("/api/snapshot", { method: "POST", body: {}, timeout: 60000 }),

  profiles: () => request("/api/profiles"),
  profile: (id) => request(`/api/profiles/${id}`),
  createProfile: (name, config, note = "") => request("/api/profiles", { method: "POST", body: { name, config, note } }),
  updateProfile: (id, name, config, note) => request(`/api/profiles/${id}`, { method: "PUT", body: { name, config, note } }),
  deleteProfile: (id) => request(`/api/profiles/${id}`, { method: "DELETE" }),
  duplicateProfile: (id, name) => request(`/api/profiles/${id}/duplicate`, { method: "POST", body: { name } }),
  applyProfile: (id) => request(`/api/profiles/${id}/apply`, { method: "POST", body: {}, timeout: 90000 }),
  importProfile: (data) => request("/api/profiles/import", { method: "POST", body: data }),

  lightPresets: () => request("/api/light-presets"),
  createLightPreset: (kind, name, func_raw, note = "", key_colors = "") => request("/api/light-presets", { method: "POST", body: { kind, name, func_raw, note, key_colors } }),
  applyLightPreset: (id) => request(`/api/light-presets/${id}/apply`, { method: "POST", body: {}, timeout: 30000 }),
  deleteLightPreset: (id) => request(`/api/light-presets/${id}`, { method: "DELETE" }),
  keytestStart: () => request("/api/keytest/start", { method: "POST", body: {}, timeout: 15000 }),
  keytestPoll: () => request("/api/keytest/poll", { timeout: 5000 }),
  keytestStop: () => request("/api/keytest/stop", { method: "POST", body: {}, timeout: 5000 }),
  macros: () => request("/api/macros", { timeout: 30000 }),
  saveMacros: (slots) => request("/api/macros/save", { method: "POST", body: { slots }, timeout: 90000 }),
  bindMacro: (matrix, macro) => request("/api/macros/bind", { method: "POST", body: { matrix, macro }, timeout: 30000 }),
  macroRecordStart: () => request("/api/macros/record/start", { method: "POST", body: {}, timeout: 15000 }),
  macroRecordPoll: () => request("/api/macros/record/poll", { timeout: 5000 }),
  macroRecordStop: () => request("/api/macros/record/stop", { method: "POST", body: {}, timeout: 8000 }),
  auroraStart: (keyboard, lightbox) => request("/api/aurora/start", { method: "POST", body: { keyboard, lightbox }, timeout: 30000 }),
  auroraFrame: (colors, logo) => request("/api/aurora/frame", { method: "POST", body: { colors, logo }, timeout: 8000 }),
  auroraStop: () => request("/api/aurora/stop", { method: "POST", body: {}, timeout: 30000 }),
  auroraStatus: () => request("/api/aurora/status", { timeout: 5000 }),
  quit: () => request("/api/quit", { method: "POST", body: {}, timeout: 4000 }),

  settings: () => request("/api/settings", { timeout: 12000 }),
  setSettings: (patch) => request("/api/settings", { method: "PUT", body: patch, timeout: 12000 }),
  browsePath: (kind) => request("/api/settings/browse", { method: "POST", body: { kind }, timeout: 120000 }),
  setPath: (kind, path) => request("/api/settings/path", { method: "POST", body: { kind, path }, timeout: 180000 }),
  openPath: (kind) => request("/api/settings/open-path", { method: "POST", body: { kind }, timeout: 12000 }),
};
