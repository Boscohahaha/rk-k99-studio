/* 应用主控制器 */
import { api } from "./api.js";
import {
  icon, escapeHtml as h, KEY_GROUPS, keyDisplay, todayStamp, hexToRgb,
  rgbToHex, deepClone, formatTime, formatRelative, clamp,
  effectById, logoEffectById,
} from "./catalog.js";
import {
  state, boot, notify, keyTuple, resetKey, resetLayer, setKeyTuple,
  isDirty, isUnapplied, exportConfig, funcState, loadProfileIntoEditor,
  saveNewProfile, updateCurrentProfile, applyCurrentConfig, applyProfileById,
  loadDeviceConfig, connectAndLoad, refreshStatus, loadProfiles, loadLightPresets,
  loadLightPresetIntoEditor, duplicateProfile, deleteProfileById, startKeytest, stopKeytest,
  setKeyColor, clearKeyColor, clearAllKeyColors, keyColorAt, keyColorCount,
  serializeKeyColors, loadKeyColors, loadSettings,
} from "./state.js";
import { patchFunc, parseFunc, isValidFuncRaw } from "./func.js";
import { pressedName } from "./keyboard.js";
import { pageHTML, mountPage, cleanupPage, updateInspector, updateTestUI } from "./views.js";
import { toast, openModal, closeModal, confirmDialog, actionCard, setBusy, clearBusy } from "./ui.js";
import { initTheme } from "./theme.js";
import { startLifecycle } from "./lifecycle.js";
import { refreshLightPreview } from "./lightfx.js";
import { initLanguage, setLanguage, getLanguage, t, localizeDOM, startLanguageObserver } from "./i18n.js";
import { encryptTextElement, encryptHeading } from "./encrypted-text.js";

const PAGE_META = {
  dashboard: ["概览", "连接键盘，开始打造属于你的输入手感"],
  keys: ["按键映射", "点击键位，为每一层单独指派功能"],
  light: ["灯光效果", "键盘灯与灯箱灯分区设置，灯效、速度、亮度独立保存"],
  aurora: ["极光联动", "让键盘灯和灯箱灯跟随音乐、图片与实时律动"],
  macro: ["宏管理", "录制键鼠动作，保存到键盘板载宏区并绑定按键"],
  perf: ["性能设置", "回报率、防抖、按键锁定与休眠策略"],
  profiles: ["配置库", "每一套配置独立保存，随时加载，不会覆盖"],
  test: ["按键测试", "只读监听，检查按键触发与多键同时按下"],
  settings: ["设置", "语言与保存位置，只影响本软件，不会改动键盘固件。"],
  about: ["关于", "设备信息、通信协议与安全说明"],
};

/* ---------------- 渲染 ---------------- */
function hydrateIcons(root = document) {
  root.querySelectorAll("[data-icon]").forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });
}

function renderChrome() {
  const meta = PAGE_META[state.page] || PAGE_META.dashboard;
  const pageTitleEl = document.getElementById("pageTitle");
  if (pageTitleEl.dataset.encPage !== state.page) {
    pageTitleEl.textContent = meta[0];
    delete pageTitleEl.dataset.encPage;
  }
  document.getElementById("pageSubtitle").textContent = meta[1];
  document.title = `${t(meta[0])} · ${t("键盘软件")}`;

  document.querySelectorAll(".nav-item").forEach((el) => {
    el.classList.toggle("active", el.dataset.page === state.page);
  });
  document.getElementById("profileCount").textContent = state.profiles.length;

  const dot = document.getElementById("sideDot");
  dot.className = "status-dot " + (state.online ? "on" : "off");
  document.getElementById("sideDeviceName").textContent = state.online ? (state.device?.product || "RK K99") : "RK K99";
  document.getElementById("sideDeviceState").textContent = state.online
    ? `已连接${state.device?.connection_label ? " · " + state.device.connection_label : ""}${state.device?.firmware ? " · 固件 " + state.device.firmware : ""}`
    : "未连接 · 检查数据线/接收器";

  const connPill = document.getElementById("connPill");
  connPill.classList.toggle("online", state.online);
  document.getElementById("connDot").className = "status-dot " + (state.online ? "on" : "off");
  document.getElementById("connTitle").textContent = state.online ? "已连接" : "未连接";
  document.getElementById("connSub").textContent = state.online
    ? `${state.device?.product || "K99 2.4G"}${state.device?.connection_label ? " · " + state.device.connection_label : ""}${state.device?.firmware ? " · " + state.device.firmware : ""}`
    : (state.bootError ? "键盘未响应，请唤醒后重试" : "请检查数据线或 2.4G 接收器");

  document.getElementById("currentProfileName").textContent = state.currentProfileName;
  document.getElementById("dirtyDot").classList.toggle("show", isDirty());

  const saveBtn = document.getElementById("saveBtn");
  saveBtn.title = state.currentProfileId ? "保存到当前配置（Ctrl+S）" : "保存为新配置（Ctrl+S）";
  const applyBtn = document.getElementById("applyBtn");
  applyBtn.title = state.online ? "写入键盘并校验（Ctrl+Enter）" : "键盘未连接，点击尝试重新连接";
  applyBtn.style.opacity = state.online ? "" : ".6";
  localizeDOM(document);
}

/* 每页主要大字：顶栏页面标题 + 页面内带 data-encrypt 的大标题，按 Aceternity EncryptedText 效果逐字揭示。
 * 只在切换页面（或首次进入）时播放一次，同页重绘不重复打扰。 */
let lastEncryptedPage = null;
function playEncryptedHeadings() {
  const opts = { encryptedClassName: "enc-muted", revealedClassName: "" };
  const titleEl = document.getElementById("pageTitle");
  if (titleEl) {
    encryptTextElement(titleEl, titleEl.textContent || "", opts);
    titleEl.dataset.encPage = state.page;
  }
  document.querySelectorAll("#main [data-encrypt]").forEach((el) => {
    encryptHeading(el, opts);
  });
}

function render({ keepScroll = true } = {}) {
  const main = document.getElementById("main");
  const top = main.scrollTop;
  cleanupPage();
  main.innerHTML = `<div class="page">${pageHTML()}</div>`;
  mountPage(main);
  if (keepScroll) main.scrollTop = top;
  renderChrome();
  if (lastEncryptedPage !== state.page) {
    lastEncryptedPage = state.page;
    playEncryptedHeadings();
  }
}

function setPage(page) {
  if (!PAGE_META[page]) return;
  if (state.page === "test" && page !== "test" && state.keytest.active) stopTest(true);
  state.page = page;
  state.selectedMatrix = null;
  render({ keepScroll: false });
  document.getElementById("main").scrollTop = 0;
}

/* ---------------- 进度 ---------------- */
function showProgress(title, text) {
  openModal({
    title,
    locked: true,
    body: `<div style="display:flex;align-items:center;gap:14px;padding:8px 0 18px">
      <span class="spinner" style="width:24px;height:24px;border-width:3px"></span>
      <div class="modal-tip" id="progress-text" style="font-size:12px">${h(text)}</div>
    </div>`,
  });
}

function progressText(text) {
  const el = document.getElementById("progress-text");
  if (el) el.textContent = text;
}

/* ---------------- 保存 ---------------- */
function openNewProfileDialog({ prefill = "", note = "", title = "保存为新配置" } = {}) {
  return new Promise((resolve) => {
    const def = prefill || `K99 配置 ${todayStamp().slice(5)}`;
    const modal = openModal({
      title,
      subtitle: "当前 4 层按键、灯效与性能设置会一起保存",
      body: `
        <div class="field"><label>配置名称</label><input id="np-name" maxlength="48" value="${h(def)}" placeholder="例如：游戏配置 / 办公配置"></div>
        <div class="field"><label>备注（可选）</label><textarea id="np-note" maxlength="200" placeholder="记录这套配置的用途，方便以后辨认">${h(note)}</textarea></div>
        <div class="modal-tip">保存为独立预设，不会覆盖任何已有配置。之后可在「配置库」中随时加载或应用。</div>`,
      footer: `<button class="btn subtle" data-act="cancel">取消</button>
               <button class="btn primary" data-act="ok">${icon("save")}保存配置</button>`,
      onMount(m) {
        const input = m.querySelector("#np-name");
        input.focus();
        input.select();
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const submit = async () => {
          const name = input.value.trim();
          if (!name) { toast("请填写配置名称", "err"); input.focus(); return; }
          const okBtn = m.querySelector('[data-act="ok"]');
          setBusy(okBtn, "保存中…");
          try {
            const p = await saveNewProfile(name, m.querySelector("#np-note").value.trim());
            closeModal();
            toast(`已保存「${p.name}」`, "ok");
            render();
            finish(p);
          } catch (e) {
            clearBusy(okBtn);
            toast(e.message, "err");
          }
        };
        m.querySelector('[data-act="ok"]').addEventListener("click", submit);
        m.querySelector('[data-act="cancel"]').addEventListener("click", () => { closeModal(); finish(null); });
        m.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", () => finish(null)));
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
      },
    });
    if (modal) {
      const mask = document.querySelector("#modal-root .modal-mask");
      if (mask) mask.addEventListener("click", () => resolve(null));
    }
  });
}

function openLightPresetDialog(kind, { focusColors = false } = {}) {
  const isLogo = kind === "logo";
  const label = isLogo ? "灯箱灯效" : "键盘灯效";
  return new Promise((resolve) => {
    const def = `${label}${focusColors ? " · 逐键" : ""} ${todayStamp().slice(5)}`;
    const colorNote = !isLogo && focusColors
      ? `<div class="modal-tip" style="margin-top:10px">这套预设会同时保存当前的 <b>逐键颜色</b>，以后点选即可恢复整套键盘灯效。</div>`
      : "";
    const modal = openModal({
      title: focusColors ? "保存逐键颜色预设" : `保存${label}预设`,
      subtitle: "只保存这一类灯效参数，不影响另一套灯光和按键映射",
      body: `
        <div class="field"><label>预设名称</label><input id="lp-name" maxlength="48" value="${h(def)}" placeholder="例如：${label} · 夜间"></div>
        <div class="field"><label>备注（可选）</label><textarea id="lp-note" maxlength="200" placeholder="记录这套灯效的用途"></textarea></div>
        <div class="modal-tip">保存后会出现在本区域和「配置库」的${label}预设中，可随时点选载入；不会覆盖之前的预设。</div>
        ${colorNote}`,
      footer: `<button class="btn subtle" data-act="cancel">取消</button>
               <button class="btn primary" data-act="ok">${icon("save")}保存预设</button>`,
      onMount(m) {
        const input = m.querySelector("#lp-name");
        input.focus();
        input.select();
        let done = false;
        const finish = (v) => { if (!done) { done = true; resolve(v); } };
        const submit = async () => {
          const name = input.value.trim();
          if (!name) { toast("请填写预设名称", "err"); input.focus(); return; }
          const okBtn = m.querySelector('[data-act="ok"]');
          setBusy(okBtn, "保存中…");
          try {
            const cfg = exportConfig();
            const withColors = !isLogo && (focusColors || state.keyColorTouched || keyColorCount() > 0);
            await api.createLightPreset(
              kind, name, cfg.func_raw, m.querySelector("#lp-note").value.trim(),
              withColors ? (cfg.key_colors || serializeKeyColors()) : "",
            );
            await loadLightPresets();
            closeModal();
            toast(`已保存${label}预设「${name}」${withColors ? "（含逐键颜色）" : ""}`, "ok");
            render();
            finish(true);
          } catch (e) {
            clearBusy(okBtn);
            toast(e.message, "err", 5200);
          }
        };
        m.querySelector('[data-act="ok"]').addEventListener("click", submit);
        m.querySelector('[data-act="cancel"]').addEventListener("click", () => { closeModal(); finish(null); });
        m.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", () => finish(null)));
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
      },
    });
    if (modal) {
      const mask = document.querySelector("#modal-root .modal-mask");
      if (mask) mask.addEventListener("click", () => resolve(null));
    }
  });
}

async function saveMain() {
  // 主保存按钮永远创建一条新记录；要覆盖当前记录必须从下拉菜单明确选择。
  const p = await openNewProfileDialog({});
  return !!p;
}

async function saveUpdateCurrent() {
  if (!state.currentProfileId) return saveMain();
  const p = state.profiles.find((x) => x.id === state.currentProfileId);
  try {
    await updateCurrentProfile(p?.name || state.currentProfileName, p?.note || "");
    toast(`已更新「${state.currentProfileName}」`, "ok");
    renderChrome();
    return true;
  } catch (e) {
    toast(e.message, "err");
    return false;
  }
}

function openSaveMenu() {
  const has = !!state.currentProfileId;
  const modal = openModal({
    title: "保存方式",
    subtitle: "每一种保存都不会覆盖其他配置",
    body: `<div class="modal-actions-list">
      ${has ? actionCard({ iconName: "save", title: "保存到当前配置", desc: `更新「${state.currentProfileName}」`, action: "sv-update" }) : ""}
      ${actionCard({ iconName: "plus", title: "另存为新配置", desc: "保留当前配置，再创建一套新的", action: "sv-new" })}
      ${actionCard({ iconName: "keyboard", title: "保存键盘灯效预设", desc: "只保存主键区灯效，单独复用", action: "sv-key-light" })}
      ${actionCard({ iconName: "palette", title: "保存逐键颜色预设", desc: "保存当前逐键 RGB，可整套恢复", action: "sv-key-colors" })}
      ${actionCard({ iconName: "sparkles", title: "保存灯箱灯效预设", desc: "只保存 K99 灯箱灯效，单独复用", action: "sv-logo-light" })}
      ${has ? actionCard({ iconName: "download", title: "导出当前配置", desc: "保存为 JSON 文件，可备份或分享", action: "sv-export" }) : ""}
      ${actionCard({ iconName: "copy", title: "复制当前配置", desc: "以当前内容创建一个副本", action: "sv-copy" })}
    </div>`,
    footer: `<button class="btn subtle" data-close="1">关闭</button>`,
    onMount(m) {
      m.querySelectorAll("[data-action]").forEach((el) => {
        el.addEventListener("click", async () => {
          const a = el.dataset.action;
          closeModal();
          if (a === "sv-update") {
            await saveUpdateCurrent();
          } else if (a === "sv-new") {
            await openNewProfileDialog({});
          } else if (a === "sv-key-light") {
            await openLightPresetDialog("keyboard");
          } else if (a === "sv-key-colors") {
            await openLightPresetDialog("keyboard", { focusColors: true });
          } else if (a === "sv-logo-light") {
            await openLightPresetDialog("logo");
          } else if (a === "sv-export") {
            downloadCurrent();
          } else if (a === "sv-copy") {
            await copyCurrent();
          }
        });
      });
    },
  });
  if (!modal) return;
}

function downloadProfile(id, name) {
  const a = document.createElement("a");
  a.href = `/api/profiles/${id}/export`;
  a.download = `${name || "profile"}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function downloadCurrent() {
  if (!state.currentProfileId) { toast("请先保存为配置", "info"); return; }
  downloadProfile(state.currentProfileId, state.currentProfileName);
}

async function copyCurrent() {
  const name = `${state.currentProfileName} 副本`;
  try {
    const p = await duplicateProfile(state.currentProfileId, name);
    toast(`已复制为「${p.name}」`, "ok");
    render();
  } catch (e) { toast(e.message, "err"); }
}

/* ---------------- 应用 / 读取 ---------------- */
function applyResultMsg(res) {
  const changed = (res.changed_keys || []).reduce((n, x) => n + x.count, 0);
  const bits = [];
  if (changed) bits.push(`更新 ${changed} 个按键`);
  if (res.func_changed) bits.push("灯效/性能已更新");
  if (res.colors_changed) bits.push("按键颜色已更新");
  return bits.length ? bits.join("，") : "配置与键盘一致，无需改动";
}

async function applyCurrent() {
  if (!state.online) {
    toast("键盘未连接，正在尝试重新连接…", "info");
    const ok = await reconnect({ load: false });
    if (!ok) return;
  }
  state.busy = "apply";
  showProgress("正在写入键盘", "正在备份当前配置并逐块写入，请不要拔掉接收器…");
  try {
    const res = await applyCurrentConfig();
    closeModal();
    state.busy = "";
    if (res.verified === false) {
      toast("写入完成，但回读校验不一致，请重试或重新连接", "err", 5200);
    } else {
      toast(`已应用到键盘 · ${applyResultMsg(res)}`, "ok", 4200);
    }
    render();
  } catch (e) {
    closeModal();
    state.busy = "";
    toast(e.message, "err", 6000);
  }
}

async function applyProfileWithConfirm(id) {
  const p = state.profiles.find((x) => x.id === id);
  if (!p) return;
  if (!state.online) {
    toast("键盘未连接，正在尝试重新连接…", "info");
    const ok = await reconnect({ load: false });
    if (!ok) return;
  }
  let msg = `将用「${p.name}」覆盖键盘当前配置。应用前会自动备份键盘现状。`;
  if (isDirty()) msg += `<br><br><strong style="color:var(--accent-2)">你编辑器中有未保存的修改，应用后会被该预设替换。</strong>`;
  const ok = await confirmDialog({ title: `应用「${p.name}」`, message: msg, confirmText: "继续应用" });
  if (!ok) return;
  state.busy = "apply";
  showProgress("正在应用预设", `正在写入「${p.name}」，请不要拔掉接收器…`);
  try {
    const res = await applyProfileById(id);
    closeModal();
    state.busy = "";
    toast(`已应用「${p.name}」 · ${applyResultMsg(res)}`, "ok", 4200);
    render();
  } catch (e) {
    closeModal();
    state.busy = "";
    toast(e.message, "err", 6000);
  }
}

async function reconnect({ load = true } = {}) {
  state.busy = "connect";
  showProgress("正在连接键盘", "请确认 2.4G 接收器已插入，键盘已开机…");
  try {
    let ok = false;
    if (load) {
      ok = await connectAndLoad();
    } else {
      // 应用前重连只建立连接，不把键盘现状读回编辑器，避免覆盖离线修改。
      await api.connect();
      await refreshStatus();
      ok = state.online;
    }
    closeModal();
    state.busy = "";
    if (ok) {
      toast(`已连接 ${state.device?.product || "K99"}`, "ok");
      render();
      return true;
    }
    toast(state.bootError || "未找到键盘，请检查接收器", "err", 5200);
    renderChrome();
    return false;
  } catch (e) {
    closeModal();
    state.busy = "";
    toast(e.message, "err");
    return false;
  }
}

async function readDevice() {
  if (isDirty()) {
    const ok = await confirmDialog({
      title: "从键盘读取",
      message: "读取会覆盖编辑器中尚未保存的修改。建议先保存当前配置，再读取键盘。",
      confirmText: "仍然读取",
      danger: true,
    });
    if (!ok) return;
  }
  state.busy = "read";
  showProgress("正在读取键盘", "正在读取 4 层按键、灯效与性能参数…");
  try {
    await loadDeviceConfig();
    closeModal();
    state.busy = "";
    toast("已读取键盘当前配置", "ok");
    render();
  } catch (e) {
    closeModal();
    state.busy = "";
    toast(e.message, "err", 6000);
  }
}

async function snapshot() {
  if (!state.online) { toast("请先连接键盘", "err"); return; }
  state.busy = "snapshot";
  showProgress("正在创建快照", "读取键盘全部配置并保存为一套新预设…");
  try {
    const res = await api.snapshot();
    await loadProfiles();
    state.currentProfileId = res.profile.id;
    state.currentProfileName = res.profile.name;
    state.savedConfig = deepClone(res.profile.config);
    state.appliedConfig = deepClone(res.profile.config);
    closeModal();
    state.busy = "";
    toast(`已保存快照「${res.profile.name}」`, "ok");
    render();
  } catch (e) {
    closeModal();
    state.busy = "";
    toast(e.message, "err");
  }
}

/* ---------------- 配置切换 ---------------- */
function askDirty(title) {
  return new Promise((resolve) => {
    const modal = openModal({
      title,
      body: `<div class="modal-tip" style="font-size:12px;line-height:1.9">
        当前编辑器里有<strong style="color:var(--accent-2)">尚未保存的修改</strong>。<br>
        切换配置前，你想先保存吗？
      </div>`,
      footer: `<button class="btn subtle" data-act="cancel">取消</button>
               <button class="btn ghost" data-act="discard">放弃修改</button>
               <button class="btn primary" data-act="save">${state.currentProfileId ? "保存到当前配置" : "保存为新配置"}</button>`,
      onMount(m) {
        m.querySelector('[data-act="cancel"]').addEventListener("click", () => { closeModal(); resolve("cancel"); });
        m.querySelector('[data-act="discard"]').addEventListener("click", () => { closeModal(); resolve("discard"); });
        m.querySelector('[data-act="save"]').addEventListener("click", () => { closeModal(); resolve("save"); });
      },
    });
    if (modal) {
      const mask = document.querySelector("#modal-root .modal-mask");
      if (mask) mask.addEventListener("click", () => resolve("cancel"));
    }
  });
}

async function loadProfile(id) {
  if (state.currentProfileId === id && !isDirty()) {
    toast("这已经是当前配置", "info");
    return;
  }
  if (isDirty()) {
    const choice = await askDirty("切换配置");
    if (choice === "cancel") return;
    if (choice === "save") {
      const ok = await saveMain();
      if (!ok) return;
    }
  }
  try {
    const p = await loadProfileIntoEditor(id);
    toast(`已加载「${p.name}」，点击「应用到键盘」生效`, "info", 4200);
    render();
  } catch (e) { toast(e.message, "err"); }
}

/* ---------------- 配置菜单 ---------------- */
function openProfileMenu(id) {
  const p = state.profiles.find((x) => x.id === id);
  if (!p) return;
  const modal = openModal({
    title: p.name,
    subtitle: `${formatTime(p.updated_at || p.created_at)} · ${p.key_count ?? 0} 个按键`,
    body: `<div class="modal-actions-list">
      ${actionCard({ iconName: "edit", title: "加载到编辑器", desc: "查看并修改这套配置", action: "edit" })}
      ${actionCard({ iconName: "bolt", title: "应用到键盘", desc: "写入键盘并自动校验", action: "apply" })}
      ${actionCard({ iconName: "copy", title: "复制为新配置", desc: "基于这套配置创建副本", action: "copy" })}
      ${actionCard({ iconName: "edit", title: "重命名 / 修改备注", desc: "只改名称，不影响配置内容", action: "rename" })}
      ${actionCard({ iconName: "download", title: "导出 JSON", desc: "备份到本地文件", action: "export" })}
      ${actionCard({ iconName: "trash", title: "删除到回收站", desc: "可从数据目录恢复", action: "delete", danger: true })}
    </div>`,
    footer: `<button class="btn subtle" data-close="1">关闭</button>`,
    onMount(m) {
      m.querySelectorAll("[data-action]").forEach((el) => {
        el.addEventListener("click", async () => {
          const a = el.dataset.action;
          closeModal();
          if (a === "edit") await loadProfile(id);
          else if (a === "apply") await applyProfileWithConfirm(id);
          else if (a === "copy") await copyProfile(id, p.name);
          else if (a === "rename") await renameProfile(id);
          else if (a === "export") downloadProfile(id, p.name);
          else if (a === "delete") await removeProfile(id, p.name);
        });
      });
    },
  });
  if (!modal) return;
}

async function copyProfile(id, name) {
  const newName = `${name} 副本`;
  try {
    const p = await duplicateProfile(id, newName);
    toast(`已复制为「${p.name}」`, "ok");
    render();
  } catch (e) { toast(e.message, "err"); }
}

function renameProfile(id) {
  return new Promise(async (resolve) => {
    let full;
    try {
      full = (await api.profile(id)).profile;
    } catch (e) { toast(e.message, "err"); resolve(null); return; }
    const modal = openModal({
      title: "重命名配置",
      body: `<div class="field"><label>名称</label><input id="rn-name" maxlength="48" value="${h(full.name)}"></div>
             <div class="field"><label>备注</label><textarea id="rn-note" maxlength="200">${h(full.note || "")}</textarea></div>`,
      footer: `<button class="btn subtle" data-act="cancel">取消</button><button class="btn primary" data-act="ok">保存</button>`,
      onMount(m) {
        const input = m.querySelector("#rn-name");
        input.focus(); input.select();
        const submit = async () => {
          const name = input.value.trim();
          if (!name) { toast("名称不能为空", "err"); return; }
          const b = m.querySelector('[data-act="ok"]');
          setBusy(b, "保存中…");
          try {
            await api.updateProfile(id, name, full.config, m.querySelector("#rn-note").value.trim());
            await loadProfiles();
            if (state.currentProfileId === id) {
              state.currentProfileName = name;
              if (state.savedConfig) state.savedConfig = deepClone(state.savedConfig);
            }
            closeModal();
            toast("已重命名", "ok");
            render();
            resolve(true);
          } catch (e) { clearBusy(b); toast(e.message, "err"); }
        };
        m.querySelector('[data-act="ok"]').addEventListener("click", submit);
        m.querySelector('[data-act="cancel"]').addEventListener("click", () => { closeModal(); resolve(null); });
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
      },
    });
    if (modal) {
      const mask = document.querySelector("#modal-root .modal-mask");
      if (mask) mask.addEventListener("click", () => resolve(null));
    }
  });
}

async function removeProfile(id, name) {
  const ok = await confirmDialog({
    title: "删除配置",
    message: `确定把「${h(name)}」移入回收站吗？<br><br>配置会从列表消失，但文件仍保留在数据目录的 trash 文件夹中，可手动恢复。`,
    confirmText: "删除",
    danger: true,
  });
  if (!ok) return;
  try {
    await deleteProfileById(id);
    toast("已移入回收站", "ok");
    render();
  } catch (e) { toast(e.message, "err"); }
}

/* ---------------- 导入 / 备份 ---------------- */
function importProfile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json,.json";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const res = await api.importProfile(data);
      await loadProfiles();
      toast(`已导入「${res.profile.name}」`, "ok");
      render();
    } catch (e) {
      toast("导入失败：" + e.message, "err", 5200);
    }
  };
  input.click();
}

async function openBackups() {
  try {
    const res = await api.backups();
    const list = (res.backups || []).slice(0, 40);
    const modal = openModal({
      title: "备份与恢复",
      subtitle: "每次应用到键盘前，都会自动生成一份完整备份",
      wide: true,
      body: list.length ? `<div style="display:flex;flex-direction:column;gap:6px;max-height:52vh;overflow:auto">
        ${list.map((b) => `<div class="recent-item" style="padding:10px 2px">
          <span class="dot"></span>
          <div class="info"><b>${h(b.profile_name || "未命名")}</b><span>${formatTime(b.created_at)} · ${(b.size / 1024).toFixed(0)} KB${b.reason === "apply" ? " · 应用前备份" : ""}</span></div>
          <button class="btn subtle small" data-restore="${h(b.file)}">恢复</button>
        </div>`).join("")}</div>` : `<div class="empty-state" style="padding:34px"><b>还没有备份</b>第一次应用配置后，这里会显示自动备份。</div>`,
      footer: `<button class="btn subtle" data-close="1">关闭</button>`,
      onMount(m) {
        m.querySelectorAll("[data-restore]").forEach((el) => {
          el.addEventListener("click", async () => {
            const file = el.dataset.restore;
            const ok = await confirmDialog({
              title: "恢复备份",
              message: `将把这份备份写回键盘，当前键盘状态会先被自动备份。确定继续吗？`,
              confirmText: "恢复",
              danger: true,
            });
            if (!ok) return;
            closeModal();
            state.busy = "restore";
            showProgress("正在恢复备份", "正在写回键盘并校验…");
            try {
              await api.post(`/api/backups/${encodeURIComponent(file)}/restore`, {}, 90000);
              await loadDeviceConfig();
              closeModal();
              state.busy = "";
              toast("备份已恢复", "ok");
              render();
            } catch (e) {
              closeModal();
              state.busy = "";
              toast(e.message, "err", 6000);
            }
          });
        });
      },
    });
    if (!modal) return;
  } catch (e) { toast(e.message, "err"); }
}

/* ---------------- 键位选择 ---------------- */
function openKeyPicker() {
  if (state.selectedMatrix == null) { toast("请先点击一个键位", "info"); return; }
  const k = state.layout.keys.find((x) => x.matrix === state.selectedMatrix);
  const cur = keyTuple(state.layer, state.selectedMatrix);
  state.pickerTab = state.pickerTab || "common";
  let activeGroup = state.pickerTab;
  let query = "";
  const modal = openModal({
    title: `更换「${k?.label || "按键"}」的功能`,
    subtitle: `${["基础层", "Fn 层", "Fn2 层", "Fn3 层"][state.layer] || "层"} · 矩阵 ${state.selectedMatrix}`,
    wide: true,
    body: `<div class="kp-current"><span>当前功能</span><b>${h(keyDisplay(cur))}</b></div>
      <div class="keypicker-tabs" id="kp-tabs">
        ${KEY_GROUPS.map((g) => `<button data-kp-tab="${g.id}" class="${g.id === activeGroup ? "active" : ""}">${g.name}</button>`).join("")}
      </div>
      <div class="field keypicker-search"><input id="kp-search" placeholder="搜索按键名称，例如：音量、F5、鼠标…"></div>
      <div class="kp-grid" id="kp-grid"></div>`,
    footer: `<button class="btn subtle" data-close="1">关闭</button>`,
    onMount(m) {
      const grid = m.querySelector("#kp-grid");
      const draw = () => {
        const group = KEY_GROUPS.find((g) => g.id === activeGroup) || KEY_GROUPS[0];
        let items = group.keys;
        if (query) {
          items = KEY_GROUPS.flatMap((g) => g.keys).filter((it) => it.name.toLowerCase().includes(query) || (it.short || "").toLowerCase().includes(query));
        }
        grid.innerHTML = items.length ? items.map((it) => {
          const t = it.tuple;
          const sub = t.type === 48 ? `媒体 ${t.code1}` : t.type === 32 || t.type === 33 ? "鼠标" : t.type === 240 ? "Fn" : t.type === 0 ? "禁用" : `HID ${t.code2}`;
          const active = cur.type === t.type && cur.code1 === t.code1 && cur.code2 === t.code2;
          return `<button class="kp-key${active ? " active" : ""}" data-kp='${h(JSON.stringify(t))}'>
            <b>${h(it.name)}</b><span>${sub}</span>
          </button>`;
        }).join("") : `<div class="kp-empty">没有找到匹配的按键</div>`;
        grid.querySelectorAll("[data-kp]").forEach((el) => {
          el.addEventListener("click", () => {
            const tuple = JSON.parse(el.dataset.kp);
            setKeyTuple(state.layer, state.selectedMatrix, tuple);
            closeModal();
            toast(`已改为「${keyDisplay(tuple)}」`, "ok");
            render();
          });
        });
      };
      m.querySelectorAll("[data-kp-tab]").forEach((el) => {
        el.addEventListener("click", () => {
          activeGroup = el.dataset.kpTab;
          query = "";
          m.querySelector("#kp-search").value = "";
          m.querySelectorAll("[data-kp-tab]").forEach((x) => x.classList.toggle("active", x === el));
          draw();
        });
      });
      m.querySelector("#kp-search").addEventListener("input", (e) => {
        query = e.target.value.trim().toLowerCase();
        draw();
      });
      draw();
      m.querySelector("#kp-search").focus();
    },
  });
  if (!modal) return;
}

/* ---------------- 灯光 ---------------- */
let previewTimer = null;
let lightApplySeq = 0;
let lastLightErrorAt = 0;

function setLightApplyStatus(text, kind = "") {
  const el = document.getElementById("light-apply-status");
  if (!el) return;
  el.textContent = text;
  el.className = "light-apply-status" + (kind ? " " + kind : "");
}

async function applyLightNow({ manual = false, notify = false } = {}) {
  refreshLightPreview(document);
  if (!state.online) {
    setLightApplyStatus("键盘离线，仅修改界面", "offline");
    if (manual || notify) toast("键盘离线，按一下键盘唤醒后再试", "err", 4200);
    return;
  }
  const seq = ++lightApplySeq;
  setLightApplyStatus("正在写入键盘…", "busy");
  try {
    const res = await api.preview(exportConfig());
    if (seq !== lightApplySeq) return;
    if (res && res.verified) {
      const t = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      setLightApplyStatus(`已自动应用 · ${t}`, "ok");
      if (manual || notify) toast("灯光已写入键盘，回读校验成功", "ok", 2400);
      return;
    }
    const mismatch = res && Array.isArray(res.mismatch) && res.mismatch.length
      ? `（字段 ${res.mismatch.slice(0, 6).join(", ")}${res.mismatch.length > 6 ? "…" : ""}）`
      : "";
    setLightApplyStatus("回读校验不一致，请重试", "err");
    lastLightErrorAt = Date.now();
    toast(`灯光写入后回读不一致${mismatch}，请重试或唤醒键盘`, "err", 5200);
  } catch (e) {
    if (seq !== lightApplySeq) return;
    const msg = friendlyDeviceError(e);
    setLightApplyStatus("写入失败：" + msg, "err");
    lastLightErrorAt = Date.now();
    toast(`灯光写入失败：${msg}`, "err", 5200);
  }
}

function schedulePreview({ immediate = false, manual = false, notify = false } = {}) {
  refreshLightPreview(document);
  if (!state.online) {
    setLightApplyStatus("键盘离线，仅修改界面", "offline");
    return;
  }
  clearTimeout(previewTimer);
  const delay = immediate ? 40 : 320;
  setLightApplyStatus("准备写入…", "busy");
  previewTimer = setTimeout(() => { applyLightNow({ manual, notify }); }, delay);
}

function afterLightChange({ rerender = false, immediate = false, notify = true } = {}) {
  renderChrome();
  if (rerender) render();
  schedulePreview({ immediate, notify });
}

async function applyPerformanceNow(note = "性能设置") {
  if (!state.online) {
    toast("键盘离线，按一下键盘唤醒后再试", "err", 4200);
    return false;
  }
  state.busy = "perf";
  try {
    const res = await api.preview(exportConfig());
    if (res && res.verified) {
      const extra = res.reconnected ? "（回报率切换后键盘已自动重连）" : "";
      toast(`${note}已写入键盘，回读校验成功${extra}`, "ok", 3200);
      render();
      return true;
    }
    const mismatch = res && Array.isArray(res.mismatch) && res.mismatch.length
      ? `（字段 ${res.mismatch.slice(0, 6).join(", ")}）` : "";
    throw new Error(`回读不一致${mismatch}`);
  } catch (e) {
    const msg = friendlyDeviceError(e);
    toast(`${note}写入失败：${msg}`, "err", 5200);
    // 失败时回到键盘真实值，避免界面停在“设置成功”的假象。
    try { await loadDeviceConfig({ silent: true }); } catch (reloadError) { render(); }
    return false;
  } finally {
    if (state.busy === "perf") state.busy = "";
  }
}

/* ---------------- 逐键颜色 ---------------- */
function friendlyDeviceError(e) {
  const msg = (e && e.message) || "操作失败";
  if (/未与接收器连接|设备响应超时|键盘未连接|未连接/.test(msg)) {
    return "键盘休眠或未连接，按一下键盘唤醒后重试";
  }
  return msg;
}

function setKcStatus(text, kind = "") {
  const el = document.getElementById("kc-status");
  if (!el) return;
  el.textContent = text;
  el.className = "kc-status" + (kind ? " " + kind : "");
}

async function paintKeyColor(matrix) {
  if (matrix == null) return;
  const rgb = (state.keyColorDraft || [217, 119, 87]).slice(0, 3);
  const prevFunc = state.funcRaw;
  state.selectedMatrix = matrix;
  // 逐键颜色只在原厂「预设」灯效（effect 0）下可见。
  state.funcRaw = patchFunc(state.funcRaw, { effect: 0 });
  setKeyColor(matrix, rgb);
  render();
  if (!state.online) {
    setKcStatus("已记录到本套配置，连接键盘后再写入", "info");
    return;
  }
  setKcStatus("正在写入键盘…");
  try {
    const res = await api.setKeyColor(matrix, rgb);
    if (!res.verified) throw new Error("键盘回读的颜色与发送值不一致");
    if (!isValidFuncRaw(res.func_raw)) throw new Error("键盘返回了异常配置帧，已拒绝同步");
    state.funcRaw = res.func_raw;
    setKcStatus(`已写入 ${rgbToHex(...rgb).toUpperCase()}`, "ok");
  } catch (e) {
    state.funcRaw = prevFunc;
    render();
    const msg = friendlyDeviceError(e);
    setKcStatus("写入失败：" + msg, "err");
    toast(`逐键颜色写入失败：${msg}`, "err", 5200);
  }
}

async function applyAllKeyColors() {
  if (!state.online) { toast("请先连接键盘", "err"); return; }
  const prevFunc = state.funcRaw;
  state.funcRaw = patchFunc(state.funcRaw, { effect: 0 });
  const colors = exportConfig().key_colors || serializeKeyColors();
  setKcStatus("正在写入全部逐键颜色…");
  try {
    const res = await api.setKeyColors(colors);
    if (!res.verified) throw new Error("键盘回读的颜色与发送值不一致");
    if (!isValidFuncRaw(res.func_raw)) throw new Error("键盘返回了异常配置帧，已拒绝同步");
    state.funcRaw = res.func_raw;
    setKcStatus("全部逐键颜色已写入并校验", "ok");
    toast("全部逐键颜色已写入键盘", "ok");
  } catch (e) {
    state.funcRaw = prevFunc;
    render();
    const msg = friendlyDeviceError(e);
    setKcStatus("写入失败：" + msg, "err");
    toast(msg, "err", 5200);
  }
}

async function clearAllKeyColorsAndWrite() {
  const ok = await confirmDialog({
    title: "清空全部逐键颜色",
    message: "会把编辑器里的逐键颜色全部清空，并在键盘在线时写入全黑（关闭逐键灯）。<br><br>这不会影响其他灯效和配置，确定继续吗？",
    confirmText: "清空",
    danger: true,
  });
  if (!ok) return;
  const prevFunc = state.funcRaw;
  clearAllKeyColors();
  state.funcRaw = patchFunc(state.funcRaw, { effect: 0 });
  render();
  if (!state.online) {
    setKcStatus("已清空本套配置，连接键盘后再写入", "info");
    return;
  }
  setKcStatus("正在写入…");
  try {
    const res = await api.setKeyColors(serializeKeyColors());
    if (!res.verified) throw new Error("键盘回读与发送值不一致");
    if (!isValidFuncRaw(res.func_raw)) throw new Error("键盘返回了异常配置帧，已拒绝同步");
    state.funcRaw = res.func_raw;
    setKcStatus("已清空并写入键盘", "ok");
  } catch (e) {
    state.funcRaw = prevFunc;
    render();
    const msg = friendlyDeviceError(e);
    setKcStatus("写入失败：" + msg, "err");
    toast(msg, "err", 5200);
  }
}

/* ---------------- 按键测试 ---------------- */
let testTimer = null;
let testListenersBound = false;

// 浏览器物理键位 → HID usage。页面聚焦时 keydown 比轮询更快，
// 也能捕获短于 25ms 的轻点；后台轮询继续负责页面失焦时的全局监听。
const TEST_CODE_TO_HID = {
  Escape: 41, Backspace: 42, Tab: 43, Enter: 40, Space: 44,
  Minus: 45, Equal: 46, BracketLeft: 47, BracketRight: 48, Backslash: 49,
  Semicolon: 51, Quote: 52, Backquote: 53, Comma: 54, Period: 55, Slash: 56,
  CapsLock: 57, PrintScreen: 70, ScrollLock: 71, Pause: 72,
  Insert: 73, Home: 74, PageUp: 75, Delete: 76, End: 77, PageDown: 78,
  ArrowRight: 79, ArrowLeft: 80, ArrowDown: 81, ArrowUp: 82,
  NumLock: 83, NumpadDivide: 84, NumpadMultiply: 85, NumpadSubtract: 86,
  NumpadAdd: 87, NumpadEnter: 88, NumpadDecimal: 99,
  ControlLeft: 224, ShiftLeft: 225, AltLeft: 226, MetaLeft: 227,
  ControlRight: 228, ShiftRight: 229, AltRight: 230, MetaRight: 231,
  IntlBackslash: 100, ContextMenu: 101,
};
for (let i = 0; i < 26; i += 1) TEST_CODE_TO_HID[`Key${String.fromCharCode(65 + i)}`] = 4 + i;
for (let i = 0; i < 10; i += 1) TEST_CODE_TO_HID[`Digit${i}`] = i === 0 ? 39 : 29 + i;
for (let i = 1; i <= 12; i += 1) TEST_CODE_TO_HID[`F${i}`] = 57 + i;
for (let i = 1; i <= 9; i += 1) TEST_CODE_TO_HID[`Numpad${i}`] = 88 + i;
TEST_CODE_TO_HID.Numpad0 = 98;

function testHidFromEvent(e) {
  const code = TEST_CODE_TO_HID[e.code];
  if (code) return code;
  const kc = Number(e.keyCode) || 0;
  if (kc >= 65 && kc <= 90) return kc - 61;           // A–Z → 4–29
  if (kc >= 48 && kc <= 57) return kc === 48 ? 39 : kc - 19; // 1–9 → 30–38
  if (kc >= 112 && kc <= 123) return kc - 54;          // F1–F12 → 58–69
  return 0;
}

function recordTestDown(usage) {
  if (!usage || !state.keytest.active) return;
  const kt = state.keytest;
  kt.releasedAt.delete(usage);
  kt.browserDown.add(usage);
  const isNew = !kt.pressed.has(usage);
  kt.pressed.add(usage);
  if (!kt.tested.has(usage)) {
    kt.tested.add(usage);
    kt.log.push(`<span>＋</span> 按下 ${h(pressedName(usage))} <span style="color:var(--text-3)">(${usage})</span>`);
    if (kt.log.length > 240) kt.log = kt.log.slice(-240);
  }
  if (isNew) updateTestUI();
}

function recordTestUp(usage) {
  if (!usage || !state.keytest.active) return;
  const kt = state.keytest;
  kt.browserDown.delete(usage);
  kt.releasedAt.set(usage, performance.now());
  if (kt.pressed.delete(usage)) {
    kt.log.push(`<span style="color:var(--text-3)">－</span> 松开 ${h(pressedName(usage))}`);
    if (kt.log.length > 240) kt.log = kt.log.slice(-240);
    updateTestUI();
  }
}

function bindTestKeyboard() {
  if (testListenersBound) return;
  testListenersBound = true;
  window.addEventListener("keydown", (e) => {
    if (state.page !== "test" || !state.keytest.active) return;
    if (e.repeat) return;
    recordTestDown(testHidFromEvent(e));
  }, true);
  window.addEventListener("keyup", (e) => {
    if (state.page !== "test" || !state.keytest.active) return;
    recordTestUp(testHidFromEvent(e));
  }, true);
  window.addEventListener("blur", () => {
    if (!state.keytest.active) return;
    // 页面失焦后浏览器收不到 keyup，交给后台轮询清理，避免键一直显示按下。
    state.keytest.browserDown.clear();
  });
}

function startTestPolling() {
  stopTestPolling();
  bindTestKeyboard();
  testTimer = setInterval(pollTest, 80);
}

function stopTestPolling() {
  if (testTimer) clearInterval(testTimer);
  testTimer = null;
}

async function pollTest() {
  // state.busy 只影响配置写入，不应阻断按键只读轮询；否则应用设置时
  // 测试页会静默停止，看起来像“完全识别不到按键”。
  if (state.page !== "test") return;
  try {
    const r = await api.keytestPoll();
    const prev = state.keytest.pressed;
    const serverPressed = new Set(r.pressed || []);
    const now = performance.now();
    // 浏览器已经收到 keyup，但后台 12ms 轮询可能还看到一帧按下；
    // 对刚松开的键短暂忽略后台旧状态，避免日志出现“松开又按下”的幻影。
    for (const code of [...serverPressed]) {
      const released = state.keytest.releasedAt.get(code);
      if (!state.keytest.browserDown.has(code) && released && now - released < 350) serverPressed.delete(code);
    }
    const next = new Set([...serverPressed, ...state.keytest.browserDown]);
    for (const code of next) {
      if (!prev.has(code)) {
        state.keytest.log.push(`<span>＋</span> 按下 ${h(pressedName(code))} <span style="color:var(--text-3)">(${code})</span>`);
      }
      state.keytest.tested.add(code);
    }
    for (const code of prev) {
      if (!next.has(code)) state.keytest.log.push(`<span style="color:var(--text-3)">－</span> 松开 ${h(pressedName(code))}`);
    }
    if (state.keytest.log.length > 240) state.keytest.log = state.keytest.log.slice(-240);
    state.keytest.pressed = next;
    const wasActive = state.keytest.active;
    state.keytest.active = r.active;
    if (!r.active && r.error) {
      toast(r.error, "err", 5200);
      stopTestPolling();
    }
    if (wasActive !== r.active) render();
    else updateTestUI();
  } catch (e) {
    // 不再静默吞错：以前 pressedName 未导入时，这里会把整个轮询异常藏起来，
    // 页面看起来像“完全识别不到按键”。
    console.warn("按键测试轮询失败", e);
    const status = document.getElementById("test-status");
    if (status) status.textContent = "读取按键失败：" + (e.message || e);
  }
}

async function startTest() {
  try {
    await startKeytest();
    bindTestKeyboard();
    toast("按键监听已启动；按过的键会保留绿色标记，短按也能识别", "info", 3800);
    render();
    startTestPolling();
  } catch (e) { toast(e.message, "err", 5200); }
}

async function stopTest(silent = false) {
  stopTestPolling();
  try { await stopKeytest(); } catch (e) { /* ignore */ }
  if (!silent) {
    toast("按键测试已停止；本次按过的键仍保留记录", "info");
    render();
  }
}

/* ---------------- 设置：语言与保存路径 ---------------- */
async function changeLanguage(lang) {
  if (!lang || lang === getLanguage()) return;
  setLanguage(lang, { persist: true });
  try {
    await api.setSettings({ language: lang });
  } catch (e) {
    // 本地偏好已写入；即使后端暂未响应，刷新后仍会使用该语言。
    console.warn(e);
  }
  location.reload();
}

function pathInput(kind) {
  return document.getElementById(kind === "preset" ? "path-preset" : "path-data");
}

async function browsePath(kind, btn) {
  setBusy(btn, "正在打开…");
  try {
    const res = await api.browsePath(kind);
    if (res.cancelled || !res.path) return;
    const input = pathInput(kind);
    if (input) input.value = res.path;
    input?.focus();
  } catch (e) {
    toast(e.message, "err", 6000);
  } finally {
    clearBusy(btn);
  }
}

async function applyPath(kind, btn) {
  const input = pathInput(kind);
  const target = (input?.value || "").trim();
  if (!target) { toast("请先选择目录", "err"); return; }
  const label = kind === "preset" ? "预设保存路径" : "软件数据路径";
  const ok = await confirmDialog({
    title: "应用保存路径",
    message: `确定把「${label}」切换到：<br><b>${h(target)}</b><br><br>现有文件会复制到新目录，旧目录不会被删除。`,
    confirmText: "应用更改",
  });
  if (!ok) return;
  setBusy(btn, "处理中…");
  try {
    const res = await api.setPath(kind, target);
    state.settings = res.settings || state.settings;
    state.paths = res.paths || state.paths;
    toast(res.changed ? `路径已更新，已复制 ${res.copied || 0} 个文件` : "当前已是该路径", "ok", 4200);
    render();
  } catch (e) {
    toast(e.message, "err", 6500);
  } finally {
    clearBusy(btn);
  }
}

async function resetPath(kind, btn) {
  const fallback = state.paths?.base_data;
  if (!fallback) return;
  const current = kind === "preset" ? state.paths?.preset_root : state.paths?.data_root;
  if (current === fallback) { toast("当前已是默认路径", "info"); return; }
  const input = pathInput(kind);
  if (input) input.value = fallback;
  await applyPath(kind, btn);
}

async function openPath(kind) {
  try {
    await api.openPath(kind);
    toast("已打开目录", "ok");
  } catch (e) {
    toast(e.message, "err", 5200);
  }
}

/* ---------------- 动作分发 ---------------- */
async function handleAction(action, el) {
  switch (action) {
    case "goto": setPage(el.dataset.page); break;
    case "set-language": await changeLanguage(el.dataset.lang); break;
    case "browse-path": await browsePath(el.dataset.kind, el); break;
    case "apply-path": await applyPath(el.dataset.kind, el); break;
    case "reset-path": await resetPath(el.dataset.kind, el); break;
    case "open-path": await openPath(el.dataset.kind); break;
    case "set-layer":
      state.layer = Number(el.dataset.layer);
      state.selectedMatrix = null;
      render();
      break;
    case "pick-key": openKeyPicker(); break;
    case "reset-key":
      if (state.selectedMatrix != null) {
        resetKey(state.layer, state.selectedMatrix);
        toast("已恢复默认功能", "ok");
        render();
      }
      break;
    case "reset-specific":
      resetKey(state.layer, Number(el.dataset.matrix));
      toast("已恢复默认功能", "ok");
      render();
      break;
    case "reset-layer": {
      const ok = await confirmDialog({ title: "恢复本层默认", message: `确定把「${["基础层", "Fn 层", "Fn2 层", "Fn3 层"][state.layer]}」全部按键恢复为默认吗？`, confirmText: "恢复" });
      if (ok) { resetLayer(state.layer); toast("本层已恢复默认", "ok"); render(); }
      break;
    }
    case "apply": await applyCurrent(); break;
    case "save": await saveMain(); break;
    case "new-profile": await openNewProfileDialog({}); break;
    case "read-device": await readDevice(); break;
    case "reconnect": await reconnect(); break;
    case "snapshot": await snapshot(); break;
    case "profile-edit": await loadProfile(el.dataset.id); break;
    case "profile-apply": await applyProfileWithConfirm(el.dataset.id); break;
    case "profile-menu": openProfileMenu(el.dataset.id); break;
    case "import-profile": importProfile(); break;
    case "backups": await openBackups(); break;
    case "open-folder":
      try { await api.post("/api/open-folder"); toast("已打开数据目录", "ok"); } catch (e) { toast(e.message, "err"); }
      break;
    case "toggle-auto-exit": {
      const current = state.settings?.auto_exit_on_close !== false;
      try {
        const res = await api.setSettings({ auto_exit_on_close: !current });
        state.settings = res.settings || state.settings;
        toast(!current
          ? "已开启：关闭最后一个页面后自动退出软件"
          : "已关闭：软件将常驻后台，可用「退出软件」结束", "ok", 3600);
        render();
      } catch (e) {
        toast(e.message, "err");
      }
      break;
    }
    case "quit-app": {
      const ok = await confirmDialog({
        title: "退出键盘软件",
        message: "退出后本地服务会停止，键盘上的配置不会改变。<br>下次双击「启动键盘软件」即可重新打开。",
        confirmText: "退出",
        danger: true,
      });
      if (!ok) return;
      try { await api.quit(); } catch (e) { /* 服务已退出时请求可能断开 */ }
      document.body.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center;font:15px/1.8 var(--sans);color:var(--ink-2);background:var(--bg)"><div style="text-align:center"><div style="font-family:var(--display);font-size:26px;color:var(--ink);margin-bottom:8px">键盘软件已退出</div>可以关闭此页面；键盘配置不受影响。</div></div>`;
      break;
    }
    case "test-start": await startTest(); break;
    case "test-stop": await stopTest(); break;
    case "test-clear-history":
      state.keytest.tested = new Set();
      state.keytest.log = [];
      render();
      break;
    case "set-effect": {
      const id = Number(el.dataset.effect);
      state.funcRaw = patchFunc(state.funcRaw, { effect: id });
      afterLightChange({ rerender: true, immediate: true, notify: true });
      break;
    }
    case "set-logo-effect": {
      const id = Number(el.dataset.effect);
      state.funcRaw = patchFunc(state.funcRaw, { logoEffect: id });
      afterLightChange({ rerender: true, immediate: true, notify: true });
      break;
    }
    case "set-direction": {
      const ef = effectById(funcState().effect);
      const value = Number(el.dataset.value);
      if (typeof ef.direction !== "string") break;
      if (![0, 1].includes(value)) break;
      state.funcRaw = patchFunc(state.funcRaw, { direction: value });
      afterLightChange({ rerender: true, immediate: true, notify: true });
      break;
    }
    case "set-logo-direction": {
      const lef = logoEffectById(funcState().logoEffect);
      const value = Number(el.dataset.value);
      if (typeof lef.direction !== "string") break;
      if (![0, 1].includes(value)) break;
      state.funcRaw = patchFunc(state.funcRaw, { logoDirection: value });
      afterLightChange({ rerender: true, immediate: true, notify: true });
      break;
    }
    case "jump-light-zone": {
      const target = document.getElementById(`light-zone-${el.dataset.zone === "logo" ? "logo" : "keyboard"}`);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      break;
    }
    case "save-light-preset":
      await openLightPresetDialog(el.dataset.kind === "logo" ? "logo" : "keyboard");
      break;
    case "save-key-color-preset":
      await openLightPresetDialog("keyboard", { focusColors: true });
      break;
    case "apply-key-colors":
      await applyAllKeyColors();
      break;
    case "clear-key-color": {
      if (state.selectedMatrix == null) break;
      const matrix = state.selectedMatrix;
      clearKeyColor(matrix);
      state.funcRaw = patchFunc(state.funcRaw, { effect: 0 });
      render();
      if (state.online) {
        try { await api.setKeyColor(matrix, [0, 0, 0]); setKcStatus("已清除该键颜色", "ok"); }
        catch (e) { setKcStatus("清除失败：" + e.message, "err"); }
      } else {
        setKcStatus("已从配置中清除，连接键盘后再写入", "info");
      }
      break;
    }
    case "clear-all-key-colors":
      await clearAllKeyColorsAndWrite();
      break;
    case "load-light-preset": {
      const kind = el.dataset.kind === "logo" ? "logo" : "keyboard";
      const preset = (state.lightPresets || []).find((p) => p.id === el.dataset.id && p.kind === kind);
      if (!preset) { toast("灯效预设不存在，请刷新后重试", "err"); break; }
      loadLightPresetIntoEditor(kind, preset);
      render();
      afterLightChange({ rerender: false, immediate: true });
      toast(`已载入${kind === "logo" ? "灯箱" : "键盘"}灯效预设「${preset.name}」${preset.key_colors ? "（含逐键颜色）" : ""}，正在自动写入键盘`, "info", 3600);
      break;
    }
    case "light-preset-apply": {
      if (!state.online) { toast("请先连接键盘", "err"); break; }
      const preset = (state.lightPresets || []).find((p) => p.id === el.dataset.id);
      if (!preset) { toast("灯效预设不存在，请刷新后重试", "err"); break; }
      try {
        const res = await api.applyLightPreset(preset.id);
        if (res.func_raw && !isValidFuncRaw(res.func_raw)) {
          throw new Error("键盘返回了异常配置帧，已拒绝同步，请重试");
        }
        if (res.func_raw) {
          const pf = parseFunc(res.func_raw);
          const patch = preset.kind === "logo"
            ? { logoEffect: pf.logoEffect, logoBrightness: pf.logoBrightness, logoSpeed: pf.logoSpeed, logoColorful: pf.logoColorful, logoRgb: pf.logoRgb, logoDirection: pf.logoDirection }
            : { effect: pf.effect, brightness: pf.brightness, speed: pf.speed, colorful: pf.colorful, rgb: pf.rgb, direction: pf.direction };
          state.funcRaw = patchFunc(state.funcRaw, patch);
        } else {
          await loadDeviceConfig();
        }
        if (preset.kind === "keyboard" && res.key_colors) {
          state.config = state.config || {};
          state.config.key_colors = res.key_colors;
          loadKeyColors(res.key_colors, { touched: false });
          state.selectedMatrix = null;
        }
        await loadLightPresets();
        if (res.verified === false) {
          const detail = (res.func_mismatch || []).length ? `（字段 ${res.func_mismatch.slice(0, 6).join(", ")}）` : "";
          toast(`已发送，但回读校验不一致${detail}，请重试或唤醒键盘`, "err", 5200);
        } else {
          toast(`已应用${preset.kind === "logo" ? "灯箱" : "键盘"}灯效「${preset.name}」${res.changed?.length ? `，写入 ${res.changed.length} 项` : "，键盘已一致"}`, "ok", 4200);
        }
        render();
      } catch (e) { toast(e.message, "err", 5200); }
      break;
    }
    case "delete-light-preset": {
      const preset = (state.lightPresets || []).find((p) => p.id === el.dataset.id);
      if (!preset) break;
      const ok = await confirmDialog({
        title: "删除灯效预设",
        message: `确定删除「${h(preset.name)}」吗？<br><br>文件会移入数据目录的 trash 文件夹，可手动恢复。`,
        confirmText: "删除",
        danger: true,
      });
      if (!ok) break;
      try {
        await api.deleteLightPreset(preset.id);
        await loadLightPresets();
        toast("灯效预设已移入回收站", "ok");
        render();
      } catch (e) { toast(e.message, "err", 5200); }
      break;
    }
    case "toggle-colorful":
      state.funcRaw = patchFunc(state.funcRaw, { colorful: !funcState().colorful });
      afterLightChange({ rerender: true, immediate: true });
      break;
    case "set-color": {
      const rgb = hexToRgb(el.dataset.color);
      state.funcRaw = patchFunc(state.funcRaw, { rgb });
      afterLightChange({ rerender: true, immediate: true });
      break;
    }
    case "toggle-logo-colorful":
      state.funcRaw = patchFunc(state.funcRaw, { logoColorful: !funcState().logoColorful });
      afterLightChange({ rerender: true, immediate: true });
      break;
    case "set-logo-color": {
      const rgb = hexToRgb(el.dataset.color);
      state.funcRaw = patchFunc(state.funcRaw, { logoRgb: rgb });
      afterLightChange({ rerender: true, immediate: true });
      break;
    }
    case "toggle-preview-live":
      state.previewLive = true;
      localStorage.setItem("k99.previewLive", "1");
      render();
      toast("灯效会点选即自动写入键盘", "info");
      break;
    case "preview-light":
      await applyLightNow({ manual: true });
      break;
    case "set-rate":
      state.funcRaw = patchFunc(state.funcRaw, { reportRate: Number(el.dataset.value) });
      render();
      await applyPerformanceNow("回报率");
      break;
    case "toggle-tachyon":
      state.funcRaw = patchFunc(state.funcRaw, { tachyon: !funcState().tachyon });
      render();
      await applyPerformanceNow(funcState().tachyon ? "疾速模式" : "普通模式");
      break;
    case "toggle-stable":
      state.funcRaw = patchFunc(state.funcRaw, { stable: !funcState().stable });
      render();
      await applyPerformanceNow(funcState().stable ? "稳定模式" : "性能模式");
      break;
    case "set-debounce":
      state.funcRaw = patchFunc(state.funcRaw, { debounce: Number(el.dataset.value) });
      render();
      await applyPerformanceNow("防抖时间");
      break;
    case "set-mac":
      state.funcRaw = patchFunc(state.funcRaw, { macMode: Number(el.dataset.value) });
      render();
      await applyPerformanceNow(Number(el.dataset.value) ? "macOS 布局" : "Windows 布局");
      break;
    case "toggle-lock": {
      const key = el.dataset.key;
      const keyLabel = key === "lockWin" ? "Win 键" : key === "lockAltTab" ? "Alt+Tab" : "Alt+F4";
      const next = !funcState()[key];
      const patch = { [key]: next };
      let forcedWindows = false;
      // 原厂 setLockWin/setLockAltTab 只在 Windows 布局下有意义。当前键盘
      // 若处于 macOS 布局（func[1]=1），锁定位会写进去但系统层不会生效。
      if (next && funcState().macMode) {
        patch.macMode = 0;
        forcedWindows = true;
      }
      state.funcRaw = patchFunc(state.funcRaw, patch);
      render();
      await applyPerformanceNow(
        forcedWindows ? `${keyLabel}锁定（已切回 Windows 布局）` : `${keyLabel}锁定`
      );
      break;
    }
    case "set-dormancy": {
      const v = Number(el.dataset.value);
      if (v === 0) state.funcRaw = patchFunc(state.funcRaw, { noSleep: true });
      else state.funcRaw = patchFunc(state.funcRaw, { noSleep: false, dormancy: v });
      render();
      await applyPerformanceNow(v === 0 ? "不休眠" : "休眠时间");
      break;
    }
    default: break;
  }
}

/* ---------------- 输入事件 ---------------- */
window.addEventListener("k99:paint-key", (e) => {
  const matrix = e.detail && e.detail.matrix;
  paintKeyColor(matrix).catch((err) => toast(err.message || "上色失败", "err", 5200));
});

document.addEventListener("click", async (e) => {
  const nav = e.target.closest(".nav-item[data-page]");
  if (nav) { setPage(nav.dataset.page); return; }
  const chip = e.target.closest("#profileChip");
  if (chip) { setPage("profiles"); return; }
  if (e.target.closest("#reconnectBtn")) { await reconnect(); return; }
  if (e.target.closest("#saveBtn")) { await saveMain(); return; }
  if (e.target.closest("#saveMenuBtn")) { openSaveMenu(); return; }
  if (e.target.closest("#applyBtn")) { await applyCurrent(); return; }

  const el = e.target.closest("[data-action]");
  if (!el) return;
  e.preventDefault();
  try {
    await handleAction(el.dataset.action, el);
  } catch (err) {
    console.error(err);
    toast(err.message || "操作失败", "err", 5200);
  }
});

document.addEventListener("input", (e) => {
  const el = e.target.closest("[data-func]");
  if (!el) return;
  const key = el.dataset.func;
  if (el.type === "range") {
    const min = Number(el.min || 0), max = Number(el.max || 100);
    const pct = ((Number(el.value) - min) / (max - min)) * 100;
    el.style.setProperty("--p", pct + "%");
  }
  if (key === "brightness") {
    document.getElementById("brightness-val").textContent = el.value + "%";
    state.funcRaw = patchFunc(state.funcRaw, { brightness: Number(el.value) });
    renderChrome();
    schedulePreview();
  } else if (key === "speed") {
    document.getElementById("speed-val").textContent = `${el.value} / 4`;
    state.funcRaw = patchFunc(state.funcRaw, { speed: Number(el.value) });
    renderChrome();
    schedulePreview();
  } else if (key === "logoBrightness") {
    document.getElementById("logo-brightness-val").textContent = el.value + "%";
    state.funcRaw = patchFunc(state.funcRaw, { logoBrightness: Number(el.value) });
    renderChrome();
    schedulePreview();
  } else if (key === "logoSpeed") {
    document.getElementById("logo-speed-val").textContent = `${el.value} / 4`;
    state.funcRaw = patchFunc(state.funcRaw, { logoSpeed: Number(el.value) });
    renderChrome();
    schedulePreview();
  } else if (key === "color") {
    state.funcRaw = patchFunc(state.funcRaw, { rgb: hexToRgb(el.value) });
    renderChrome();
    schedulePreview();
  } else if (key === "logoColor") {
    state.funcRaw = patchFunc(state.funcRaw, { logoRgb: hexToRgb(el.value) });
    renderChrome();
    schedulePreview();
  }
});

document.addEventListener("change", (e) => {
  const el = e.target.closest("[data-func]");
  if (!el) return;
  const key = el.dataset.func;
  if (key === "logoEffect") {
    state.funcRaw = patchFunc(state.funcRaw, { logoEffect: Number(el.value) });
    afterLightChange({ rerender: true, immediate: true, notify: true });
  } else {
    renderChrome();
    schedulePreview({ immediate: true, notify: true });
  }
});

/* ---------------- 快捷键 ---------------- */
document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveMain();
  } else if (mod && e.key === "Enter") {
    e.preventDefault();
    applyCurrent();
  }
});

/* ---------------- 启动 ---------------- */
async function init() {
  initLanguage();
  startLanguageObserver();
  hydrateIcons();
  initTheme();
  document.getElementById("main").innerHTML = `<div class="page"><div class="empty-state" style="margin-top:8vh">
    <div class="big"><span class="spinner" style="width:26px;height:26px;border-width:3px"></span></div>
    <b>正在连接键盘</b>读取 4 层按键与灯效配置，请稍候…
  </div></div>`;
  try {
    await boot();
  } catch (e) {
    state.bootError = e.message;
    console.error(e);
  }
  try {
    await loadSettings();
    const savedLang = state.settings?.language;
    if (savedLang && savedLang !== getLanguage()) setLanguage(savedLang, { persist: true });
  } catch (e) {
    console.warn("读取设置失败", e);
  }
  const wanted = new URLSearchParams(location.search).get("page");
  if (wanted && PAGE_META[wanted]) state.page = wanted;
  render({ keepScroll: false });

  if (state.bootError && !state.online) {
    setTimeout(() => toast("未连接键盘：按一下键盘唤醒，确认 2.4G 接收器已插好，再点「重新连接」", "err", 5200), 400);
  }

  setInterval(async () => {
    if (state.busy) return;
    const was = state.online;
    const prevDevice = state.device?.product;
    await refreshStatus();
    renderChrome();
    if (was !== state.online) {
      if (state.online) {
        toast("键盘已连接", "ok");
      } else {
        toast("键盘连接已断开，当前修改仍保留在编辑器中", "err", 5200);
      }
    } else if (state.online && prevDevice !== state.device?.product) {
      renderChrome();
    }
  }, 9000);
}

init();
startLifecycle();
