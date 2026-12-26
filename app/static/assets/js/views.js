/* 页面视图 */
import {
  state, notify, keyTuple, defaultTuple, isChanged, changedCount, funcState,
  layoutKey, exportConfig, isUnapplied, isDirty, keyColorAt, keyColorCount,
} from "./state.js";
import {
  icon, escapeHtml as h, EFFECTS, LOGO_EFFECTS, effectById, logoEffectById,
  isStaticEffect, mixingAllowed, RATE_OPTIONS, DORMANCY_OPTIONS, fxName, directionOptions,
  COLOR_SWATCHES, rgbToHex, hexToRgb, keyDisplay, layerName, formatTime,
  formatRelative, clamp, KEY_GROUPS,
} from "./catalog.js";
import { KeyboardView, mountMiniKeyboard, pressedName } from "./keyboard.js";
import { mountHeroKeyboard } from "./hero-keyboard.js";
import { effectBoardHTML, logoBoardHTML, applyLightEffect, applyLogoEffect, initEffectCanvases, initLogoCanvases } from "./lightfx.js";
import { initColorWheel } from "./colorwheel.js";
import { parseFunc } from "./func.js";
import { LANGUAGES, getLanguage } from "./i18n.js";
import { macroPageHTML, mountMacro, cleanupMacro } from "./macro.js";
import { auroraPageHTML, mountAurora, cleanupAurora } from "./aurora.js";
import { mountHoverLinks } from "./hoverlinks.js";

const btn = (label, action, cls = "ghost", ico = "", attrs = "") =>
  `<button class="btn ${cls}" data-action="${action}" ${attrs}>${ico ? icon(ico) : ""}${h(label)}</button>`;

function deviceLabel() {
  const d = state.device || {};
  return d.product || (d.connection === "wired" ? "RK K99" : "K99 2.4G");
}

function connectionLabel() {
  const d = state.device || {};
  return d.connection_label || (d.connection === "wired" ? "有线" : "2.4G 无线");
}

function firmwareLabel() {
  const d = state.device || {};
  return [d.firmware ? `固件 ${d.firmware}` : "", d.rf ? `RF ${d.rf}` : ""].filter(Boolean).join(" · ") || "等待读取";
}

function layerTabs() {
  return `<div class="layer-tabs">${[0, 1, 2, 3].map((l) => {
    const n = changedCount(l);
    return `<button class="layer-tab${state.layer === l ? " active" : ""}" data-action="set-layer" data-layer="${l}">${layerName(l)}${n ? `<span class="badge">${n}</span>` : ""}</button>`;
  }).join("")}</div>`;
}

/* ================= 概览 ================= */
function dashboard() {
  const f = funcState();
  const ef = effectById(f.effect);
  const efLabel = fxName(ef, getLanguage());
  const baseChanged = changedCount(0);
  const fnChanged = changedCount(1);
  const changed = baseChanged;
  const recent = [...state.profiles].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 5);
  const dirty = isDirty();
  const unapplied = isUnapplied();

  return `
  <section class="hero dash-hero">
    <div class="hero-copy">
      <div class="hero-kicker">RK K99 · ${state.online ? h(connectionLabel()) : "有线 / 2.4G 无线"}机械键盘</div>
      <h2 data-encrypt>你的键盘，<br><span>应该完全听你的。</span></h2>
      <p>独立保存每一套配置，随时切回旧预设；逐键改键、Fn 层、键盘灯与灯箱灯，全部在本地完成。</p>
      <div class="hero-actions">
        ${state.online ? btn("应用当前配置", "apply", "primary", "bolt") : btn("重新连接键盘", "reconnect", "primary", "link")}
        ${btn("从键盘读取", "read-device", "ghost", "refresh")}
        ${btn("新建配置", "new-profile", "subtle", "plus")}
      </div>
      <div class="hero-meta">
        <span class="hero-live ${state.online ? "on" : ""}"></span>
        <span>${state.online ? "K99 已连接" : "等待键盘连接"}</span>
        <span class="hero-meta-sep">·</span>
        <span>${h(efLabel)} · 亮度 ${f.brightness}%</span>
      </div>
    </div>
    <div class="hero-kb" id="hero-kb" aria-label="K99 键盘灯效与按键预览"></div>
    <div class="hero-hint">${icon("keyboard")}<span>按下键盘任意键或点击键帽 · 键帽下压并与 K99 当前灯效同步</span></div>
  </section>

  <div class="stats">
    <div class="stat">
      <div class="stat-top"><span>设备状态</span><span class="ico">${icon(state.online ? "link" : "alert")}</span></div>
      <b style="color:${state.online ? "var(--ok)" : "var(--danger)"}">${state.online ? "已连接" : "未连接"}</b>
      <span>${state.online ? `${h(deviceLabel())} · ${h(connectionLabel())} · ${h(firmwareLabel())}` : (state.bootError ? "键盘未响应：按一下键盘唤醒，再点「重新连接」" : "请检查数据线或 2.4G 接收器")}</span>
    </div>
    <div class="stat">
      <div class="stat-top"><span>当前配置</span><span class="ico">${icon("bookmark")}</span></div>
      <b style="font-size:16px;line-height:1.35">${h(state.currentProfileName)}</b>
      <span>${state.currentProfileId ? "已关联预设" : "尚未保存为预设"}${dirty ? " · 有未保存修改" : ""}</span>
    </div>
    <div class="stat">
      <div class="stat-top"><span>已保存预设</span><span class="ico">${icon("folder")}</span></div>
      <b>${state.profiles.length}<span style="font-size:12px;font-family:var(--font);color:var(--text-3)"> 套</span></b>
      <span>独立存储，互不覆盖</span>
    </div>
    <div class="stat">
      <div class="stat-top"><span>当前灯效</span><span class="ico">${icon("sparkles")}</span></div>
      <b style="font-size:16px">${h(efLabel)}</b>
      <span>亮度 ${f.brightness}% · ${f.colorful ? "彩色" : "单色"}${ef.speed === false ? "" : ` · 速度 ${f.speed}`}</span>
    </div>
  </div>

  <div class="dash-grid">
    <div class="dash-col">
      <div class="card pad">
        <div class="card-title"><span class="ico">${icon("keyboard")}</span><h3>当前配置</h3><span class="right">基础层 ${baseChanged} 处 · Fn 层 ${fnChanged} 处自定义</span></div>
        <div class="profile-summary">
          <div class="orb">${icon("bookmark")}</div>
          <div class="info">
            <b>${h(state.currentProfileName)}</b>
            <span>${state.currentProfileId ? "已保存的独立预设" : "键盘当前状态"} · 4 层配置 · ${state.profiles.length} 套预设可选</span>
          </div>
          <div class="actions">
            ${state.online ? btn("应用", "apply", "primary small", "bolt") : ""}
            ${btn("保存", "save", "ghost small", "save")}
          </div>
        </div>
        <div class="pc-tags" style="margin-top:14px">
          <span class="tag orange">${h(deviceLabel())}</span>
          <span class="tag">${h(layerName(state.layer))}</span>
          <span class="tag">${h(RATE_OPTIONS.find((r) => r.value === f.reportRate)?.label || `${f.reportRate} Hz`)}</span>
          <span class="tag ${unapplied ? "orange" : "mint"}">${unapplied ? "有修改未写入键盘" : "已与键盘同步"}</span>
        </div>
      </div>

      <div class="card pad">
        <div class="card-title"><span class="ico">${icon("grid")}</span><h3>快速操作</h3><span class="right hint">悬停预览 · 点击进入</span></div>
        <div class="hover-links">
          ${[
            ["keys", "keyboard", "按键映射", "点击键位，为每一层单独指派功能"],
            ["light", "sparkles", "灯光效果", "键盘灯与灯箱灯分区设置，灯效、速度、亮度独立保存"],
            ["aurora", "music", "极光联动", "让键盘灯和灯箱灯跟随音乐、图片与实时律动"],
            ["macro", "activity", "宏管理", "录制键鼠动作，保存到键盘板载宏区并绑定按键"],
            ["perf", "gauge", "性能设置", "回报率、防抖、按键锁定与休眠策略"],
            ["profiles", "folder", "配置库", "每一套配置独立保存，随时加载，不会覆盖"],
            ["test", "key", "按键测试", "只读监听，检查按键触发与多键同时按下"],
            ["settings", "settings", "设置", "语言与保存位置，只影响本软件，不会改动键盘固件。"],
          ].map(([page, ico, title, desc]) => `
            <button class="hover-link" data-action="goto" data-page="${page}" data-preview="${page}">
              <span class="hl-ico">${icon(ico)}</span>
              <span class="hl-text"><b>${title}</b><span>${desc}</span></span>
              <span class="hl-go">${icon("arrowRight")}</span>
            </button>`).join("")}
        </div>
      </div>
    </div>

    <div class="dash-col">
      <div class="card pad">
        <div class="card-title"><span class="ico">${icon("clock")}</span><h3>最近保存</h3><span class="right"><button class="btn subtle small" data-action="goto" data-page="profiles">全部</button></span></div>
        <div class="recent">
          ${recent.length ? recent.map((p) => `
            <div class="recent-item">
              <span class="dot"></span>
              <div class="info"><b>${h(p.name)}</b><span>${formatRelative(p.updated_at || p.created_at)} · ${p.key_count ?? 0} 个按键</span></div>
              <button class="btn subtle" data-action="profile-edit" data-id="${p.id}">加载</button>
            </div>`).join("") : `<div class="muted" style="padding:18px 4px;font-size:11.5px">还没有保存过配置。点击右上角「保存」创建第一套预设。</div>`}
        </div>
      </div>

      <div class="card pad">
        <div class="card-title"><span class="ico">${icon("shield")}</span><h3>安全与备份</h3></div>
        <div class="modal-tip">
          每次「应用到键盘」前，软件都会自动把键盘当前状态完整备份到本地。<br>
          预设采用独立 JSON 存储，修改一套配置不会影响其他配置；删除的配置会进入回收站。
        </div>
        <div style="display:flex;gap:8px;margin-top:14px">
          <button class="btn ghost small" data-action="backups">${icon("drive")}查看备份</button>
          <button class="btn subtle small" data-action="open-folder">${icon("external")}数据目录</button>
        </div>
      </div>
    </div>
  </div>`;
}

/* ================= 按键映射 ================= */
function inspectorHTML() {
  const m = state.selectedMatrix;
  if (m == null) {
    return `<div class="card inspector-card">
      <div class="inspector-empty">
        <div class="big">${icon("key")}</div>
        点击左侧任意键位<br>查看并修改它的功能
      </div>
    </div>
    <div class="card pad">
      <div class="card-title"><span class="ico">${icon("layers")}</span><h3>关于 Fn 层</h3></div>
      <div class="modal-tip">
        基础层是直接按下按键时的输出；Fn 层用于设置按住 Fn 组合键时的功能。切换层后，点击键位即可单独指派，不影响其他层。
      </div>
    </div>`;
  }
  const k = layoutKey(m);
  if (!k) return `<div class="card inspector-card"><div class="inspector-empty">未找到该键位</div></div>`;
  const cur = keyTuple(state.layer, m);
  const def = defaultTuple(m);
  const changed = isChanged(state.layer, m);
  return `<div class="card inspector-card">
    <div class="inspector-key-head">
      <div class="inspector-keycap">${h(k.label || k.name)}</div>
      <div class="meta">
        <b>${h(k.name || k.label)}</b>
        <span>矩阵 ${m} · ${layerName(state.layer)}</span>
      </div>
    </div>
    <div class="fn-box">
      <div class="row"><span>当前功能</span><b style="color:${changed ? "var(--accent-2)" : "var(--text)"}">${h(keyDisplay(cur))}</b></div>
      <div class="row"><span>默认功能</span><b>${h(keyDisplay(def))}</b></div>
      <div class="row"><span>状态</span><b style="color:${changed ? "var(--accent-2)" : "var(--text-3)"}">${changed ? "已自定义" : "默认"}</b></div>
    </div>
    <div class="inspector-actions">
      <button class="btn primary small" data-action="pick-key">${icon("edit")}更换功能</button>
      <button class="btn ghost small" data-action="reset-key" ${changed ? "" : "disabled"}>${icon("reset")}恢复默认</button>
    </div>
  </div>
  <div class="card pad">
    <div class="card-title"><span class="ico">${icon("info")}</span><h3>改键提示</h3></div>
    <div class="modal-tip">
      修改只会写入当前选中的层。基础层影响直接按键；如果希望保留原功能，请先切换到 Fn 层再设置组合键。
    </div>
  </div>`;
}

function keysPage() {
  const changed = state.layout ? state.layout.keys.filter((k) => isChanged(state.layer, k.matrix)) : [];
  return `
  <div class="keys-layout">
    <div>
      <div class="card kb-panel">
        <div class="kb-toolbar">
          ${layerTabs()}
          <span class="spacer"></span>
          <button class="btn subtle small" data-action="reset-layer" ${changed.length ? "" : "disabled"}>${icon("reset")}恢复本层默认</button>
        </div>
        <div class="kb-viewport"><div id="keyboard-host"></div></div>
        <div class="kb-legend">
          <span class="l1"><i></i>已自定义</span>
          <span class="l2"><i></i>默认键位</span>
          <span class="spacer"></span>
          <span>${changed.length ? `本层 ${changed.length} 个键已修改` : "本层全部为默认键位"}</span>
        </div>
      </div>

      <div class="card pad" style="margin-top:16px">
        <div class="section-title"><h2>本层改动</h2><span>${changed.length} 个</span></div>
        ${changed.length ? `<div style="display:flex;flex-direction:column;gap:6px;max-height:260px;overflow:auto">
          ${changed.map((k) => {
            const cur = keyTuple(state.layer, k.matrix);
            return `<div class="recent-item" style="padding:8px 2px">
              <span class="dot"></span>
              <div class="info"><b>${h(k.label)} <span style="color:var(--text-3);font-weight:400">→</span> ${h(keyDisplay(cur))}</b><span>矩阵 ${k.matrix} · 默认 ${h(keyDisplay(defaultTuple(k.matrix)))}</span></div>
              <button class="btn subtle small" data-action="reset-specific" data-matrix="${k.matrix}">恢复</button>
            </div>`;
          }).join("")}</div>` : `<div class="muted" style="font-size:11.5px;padding:6px 0">这一层还没有自定义按键。点击上方键位开始修改。</div>`}
      </div>
    </div>
    <div class="inspector" id="key-inspector">${inspectorHTML()}</div>
  </div>`;
}

/* ================= 灯光 ================= */
function lightPresetChips(kind) {
  const list = (state.lightPresets || []).filter((p) => p.kind === kind);
  if (!list.length) {
    return `<div class="light-preset-empty">还没有保存过${kind === "logo" ? "灯箱" : "键盘"}灯效预设。调好下方参数后，点「保存为预设」单独存一条。</div>`;
  }
  return `<div class="light-preset-chips">${list.map((p) => {
    let pf = {};
    try { pf = parseFunc(p.func_raw); } catch (e) { pf = {}; }
    const eid = kind === "logo" ? pf.logoEffect : pf.effect;
    const bright = kind === "logo" ? pf.logoBrightness : pf.brightness;
    const ef = kind === "logo" ? logoEffectById(eid) : effectById(eid);
    const rgb = kind === "logo" ? (pf.logoRgb || [255, 0, 0]) : (pf.rgb || [255, 0, 0]);
    const colorCount = p.key_colors ? (String(p.key_colors).match(/.{6}/g) || []).filter((x) => x.toLowerCase() !== "000000").length : 0;
    return `<button class="light-preset-chip" data-action="load-light-preset" data-kind="${kind}" data-id="${p.id}" title="载入「${h(p.name)}」到编辑器">
      <span class="lpc-orb" style="--orb:${h(rgbToHex(...rgb))}">${icon(kind === "logo" ? "sparkles" : "keyboard")}</span>
      <span class="lpc-text"><b>${h(p.name)}</b><small>${h(fxName(ef, getLanguage()))} · ${Number(bright) || 0}%${colorCount ? ` · ${colorCount} 键颜色` : ""}</small></span>
      ${icon("chevronRight")}
    </button>`;
  }).join("")}</div>`;
}

/** 灯效卡片的悬浮提示：描述 + 对应动效 + 写入键盘的枚举值（原厂 K97 lighting.value）。
 *  不再展示 effect[].name 内部字段——它与官方显示名多处冲突（如 喷泉=Galaxy），容易误以为不对应。 */
const fxTitle = (e) => `${h(e.desc)} · ${h(e.motion)} · 写入值 ${e.id}`;

function logoEffectCards(f) {
  const lang = getLanguage();
  return LOGO_EFFECTS.map((e) => `<button class="effect logo-effect${e.id === f.logoEffect ? " active" : ""}" data-action="set-logo-effect" data-effect="${e.id}" title="${fxTitle(e)}">
    <span class="logo-thumb">${logoBoardHTML(e.id, f, true)}</span>
    <span class="name">${h(fxName(e, lang))}</span>
    <span class="motion">${h(e.motion)}</span>
    <span class="tick">${icon("check")}</span>
  </button>`).join("");
}

const KEY_COLOR_PRESETS = [...COLOR_SWATCHES, "#ff2d55", "#00d1b2", "#7c4dff"];

function keyColorEditorHTML(f) {
  const selected = state.selectedMatrix != null ? layoutKey(state.selectedMatrix) : null;
  const selectedColor = state.selectedMatrix != null ? keyColorAt(state.selectedMatrix) : null;
  const draft = state.keyColorDraft || [217, 119, 87];
  const draftHex = rgbToHex(...draft);
  const selHex = selectedColor ? rgbToHex(...selectedColor) : "";
  const count = keyColorCount();
  return `<div class="card key-color-editor" id="key-color-editor">
    <div class="card-title">
      <span class="ico">${icon("palette")}</span>
      <h3>逐键自定义颜色</h3>
      <span class="right">${count} 个键已上色 · 对应灯效「预设」</span>
    </div>
    <div class="key-color-layout">
      <div class="key-color-stage">
        <div class="kc-stage-head">
          <span>${icon("wand")}先选颜色，再点键盘上的具体按键</span>
          <b>${state.online ? "HID 实时写入" : "离线编辑"}</b>
        </div>
        <div class="kc-keyboard" id="light-key-color-host"></div>
        <div class="kc-stage-foot">
          <span><i class="kc-dot"></i>已上色键位</span>
          <span>${selected ? `已选中 <b>${h(selected.label || selected.name || "按键")}</b> · ${selHex ? selHex.toUpperCase() : "尚未上色"}` : "点击键位即可上色"}</span>
        </div>
      </div>

      <aside class="key-color-tools">
        <div class="kc-tool-title"><span>取色盘</span><b id="kc-draft-hex">${draftHex.toUpperCase()}</b></div>
        <div class="kc-wheel-row">
          <div class="color-wheel" id="key-color-wheel" tabindex="0" role="slider" aria-label="色相与饱和度">
            <span class="cw-cursor"></span>
          </div>
          <div class="kc-wheel-meta">
            <span id="kc-color-preview" class="kc-preview"></span>
            <span>色相 / 饱和度</span>
            <span class="kc-hint">拖拽圆盘取色</span>
          </div>
        </div>
        <div class="kc-slider-row">
          <span>明度</span>
          <input id="key-color-value" type="range" min="20" max="100" value="100" style="--p:100%">
        </div>
        <div class="kc-swatches">
          ${KEY_COLOR_PRESETS.map((c) => `<button type="button" class="kc-swatch" data-kc-color="${c}" style="background:${c}" title="${c}" aria-label="常用颜色 ${c}"></button>`).join("")}
        </div>
        <div class="kc-actions">
          <button class="btn primary small" data-action="apply-key-colors" ${state.online ? "" : "disabled"}>${icon("bolt")}写入全部颜色</button>
          <button class="btn ghost small" data-action="save-key-color-preset">${icon("save")}保存为预设</button>
          <button class="btn subtle small" data-action="clear-key-color" ${selected ? "" : "disabled"}>清除选中键</button>
          <button class="btn subtle small" data-action="clear-all-key-colors">清空全部</button>
        </div>
        <div class="mini-note">
          选择颜色后点击键盘按键即可上色；每次点选都会实际写入键盘（原厂仅允许在灯光模式「预设」0 下逐键上色，写入时会自动切到「预设」）。未连接时先记录在本套配置里，连接后点「写入全部颜色」。
        </div>
        <div class="kc-status" id="kc-status">${state.online ? "键盘在线，点键即写入" : "键盘离线，当前仅记录在配置中"}</div>
      </aside>
    </div>
  </div>`;
}

function lightPage() {
  const f = funcState();
  const lang = getLanguage();
  const ef = effectById(f.effect);
  const logoEf = logoEffectById(f.logoEffect);
  const efName = fxName(ef, lang);
  const logoEfName = fxName(logoEf, lang);
  const rgbHex = rgbToHex(...f.rgb);
  const logoHex = rgbToHex(...f.logoRgb);
  const staticEffect = isStaticEffect(f.effect, "keyboard");
  const logoStatic = isStaticEffect(f.logoEffect, "logo");
  const dirOpts = typeof ef.direction === "string" ? directionOptions(ef.direction, lang) : [];
  const logoDirOpts = typeof logoEf.direction === "string" ? directionOptions(logoEf.direction, lang) : [];
  const speed = clamp(Number(f.speed) || 0, 0, 4);
  const logoSpeed = clamp(Number(f.logoSpeed) || 0, 0, 4);
  const logoDirection = Number(f.logoDirection) || 0;
  const dirVal = Number(f.direction) || 0;
  const rgbDisabled = ef.color === false;
  const rgbDisabledLogo = logoEf.color === false;
  return `
  <div class="light-page">
    <div class="light-note-bar">
      <span class="lnb-ico">${icon("sparkles")}</span>
      <div><b>键盘灯与灯箱灯分开设置</b><span>点选灯效或拖动参数会直接写入键盘，不需要再点一次「应用」。两套灯效互不覆盖，也可分别保存成独立预设。</span></div>
      <span class="lnb-spacer"></span>
      <div class="lnb-jump">
        <button data-action="jump-light-zone" data-zone="keyboard">键盘灯效</button>
        <button data-action="jump-light-zone" data-zone="logo">灯箱灯效</button>
      </div>
    </div>

    <div class="light-zones">
      <section class="light-zone" data-zone="keyboard" id="light-zone-keyboard">
        <div class="lz-head">
          <div class="lz-title">
            <span class="lz-ico">${icon("keyboard")}</span>
            <div><h2 data-encrypt>键盘灯效</h2><p>主键区 RGB · K99 原厂 26 种灯效（K97 官方表）</p></div>
          </div>
          <span class="lz-status">${h(efName)} · ${f.brightness}%</span>
        </div>

        <div class="light-preview" style="--glow:${Number(f.effect) !== 255 ? `rgba(${f.rgb[0]},${f.rgb[1]},${f.rgb[2]},.35)` : "rgba(30,34,40,.5)"}">
          <span class="pv-caption">KEYBOARD LIGHT</span>
          <span class="pv-name">${h(efName)} · ${f.brightness}%</span>
          <span class="pv-motion">${h(ef.motion)} · 写入值 ${f.effect}</span>
          <div id="light-preview-kb"></div>
        </div>

        <div class="lz-sub"><h3>灯效模式</h3><span>26 种 · K97 原厂灯效表 · 点选即写入键盘 · 卡片动效跟随当前参数</span></div>
        <div class="effect-grid">
          ${EFFECTS.map((e) => `<button class="effect${e.id === f.effect ? " active" : ""}" data-action="set-effect" data-effect="${e.id}" title="${fxTitle(e)}">
            ${effectBoardHTML(e.id, f)}
            <span class="name">${h(fxName(e, lang))}</span>
            <span class="motion">${h(e.motion)}</span>
            <span class="tick">${icon("check")}</span>
          </button>`).join("")}
        </div>

        <div class="card light-controls">
          <div class="card-title"><span class="ico">${icon("sliders")}</span><h3>键盘灯参数</h3><span class="right">${h(efName)}</span></div>
          <div class="control-row">
            <div class="control-label"><span>亮度</span><b id="brightness-val">${f.brightness}%</b></div>
            <div class="slider-wrap"><input type="range" min="0" max="100" value="${f.brightness}" data-func="brightness" style="--p:${f.brightness}%" ${ef.brightness === false ? "disabled" : ""}></div>
            <div class="control-hint">${ef.brightness === false ? "该模式由固件固定亮度" : "0–100，写入键盘背光亮度"}</div>
          </div>
          <div class="control-row">
            <div class="control-label"><span>移动速度</span><b id="speed-val">${speed} / 4</b></div>
            <div class="slider-wrap"><input type="range" min="0" max="4" step="1" value="${speed}" data-func="speed" style="--p:${speed / 4 * 100}%" ${staticEffect ? "disabled" : ""}></div>
            <div class="control-hint">0 最慢 · 4 最快（原厂 speed 0–4）${staticEffect ? " · 该模式无可调速度" : ""}</div>
          </div>
          <div class="switch-row">
            <div class="txt"><b>混色</b><span>${mixingAllowed(ef, "keyboard") ? "原厂「混色」：开启为多彩配色，关闭后使用下方单色" : "该灯效配色由固件固定，原厂不提供混色开关"}</span></div>
            <button class="switch ${f.colorful ? "on" : ""}" data-action="toggle-colorful" aria-label="混色" ${mixingAllowed(ef, "keyboard") ? "" : "disabled"}></button>
          </div>
          <div class="control-row" style="margin-top:14px">
            <div class="control-label"><span>单色颜色</span><b>${rgbHex.toUpperCase()}</b></div>
            <div class="swatches${rgbDisabled ? " is-disabled" : ""}">
              ${COLOR_SWATCHES.map((c) => `<button class="swatch${c.toLowerCase() === rgbHex.toLowerCase() ? " active" : ""}" style="background:${c}" data-action="set-color" data-color="${c}" title="${c}" ${rgbDisabled ? "disabled" : ""}></button>`).join("")}
              <input type="color" class="color-input" value="${rgbHex}" data-func="color" ${rgbDisabled ? "disabled" : ""}>
            </div>
            <div class="control-hint">${rgbDisabled ? "该灯效由固件固定配色，不接受单色/调色板参数" : "彩虹类灯效下此颜色不生效；单色灯效/静态/呼吸等生效"}</div>
          </div>
          ${dirOpts.length ? `<div class="control-row direction-row" style="margin-top:14px">
            <div class="control-label"><span>流动方向</span><b>${h((dirOpts.find((o) => o.value === dirVal) || {}).label || "—")}</b></div>
            <div class="segmented dir-segmented" data-func="direction">
              ${dirOpts.map((o) => `<button data-action="set-direction" data-value="${o.value}" class="${dirVal === o.value ? "active" : ""}">${h(o.label)}</button>`).join("")}
            </div>
            <div class="control-hint">按原厂该灯效的方向轴：${ef.direction === "row" ? "左右" : ef.direction === "col" ? "上下" : "内外"}</div>
          </div>` : ""}
        </div>

        ${keyColorEditorHTML(f)}

        <div class="light-preset-block">
          <div class="lz-sub"><h3>键盘灯效预设</h3><span>${(state.lightPresets || []).filter((p) => p.kind === "keyboard").length} 条</span></div>
          ${lightPresetChips("keyboard")}
          <button class="btn ghost small preset-save" data-action="save-light-preset" data-kind="keyboard">${icon("save")}保存当前键盘灯效为预设</button>
          <div class="mini-note">只保存键盘灯效参数与逐键颜色，不改变灯箱与按键映射。点击预设会载入并自动写入键盘。</div>
        </div>
      </section>

      <section class="light-zone" data-zone="logo" id="light-zone-logo">
        <div class="lz-head">
          <div class="lz-title">
            <span class="lz-ico warm">${icon("sparkles")}</span>
            <div><h2 data-encrypt>灯箱灯效</h2><p>K99 独立灯箱 · 原厂 12 种灯箱模式（sideEffect）</p></div>
          </div>
          <span class="lz-status">${h(logoEfName)} · ${f.logoBrightness}%</span>
        </div>

        <div class="logo-preview" style="--glow:${Number(f.logoEffect) !== 11 ? `rgba(${f.logoRgb[0]},${f.logoRgb[1]},${f.logoRgb[2]},.35)` : "rgba(30,34,40,.5)"}">
          <span class="pv-caption">LIGHT BOX</span>
          <span class="pv-name">${h(logoEfName)} · ${f.logoBrightness}%</span>
          <span class="pv-motion">${h(logoEf.motion)} · 写入值 ${f.logoEffect}</span>
          <div id="light-preview-logo">${logoBoardHTML(f.logoEffect, f)}</div>
        </div>

        <div class="lz-sub"><h3>灯效模式</h3><span>12 种 · K97 原厂灯箱表 · 点选即写入键盘 · 卡片动效跟随当前参数</span></div>
        <div class="effect-grid logo-effect-grid">
          ${logoEffectCards(f)}
        </div>

        <div class="card light-controls">
          <div class="card-title"><span class="ico">${icon("sparkles")}</span><h3>灯箱灯参数</h3><span class="right">${h(logoEfName)}</span></div>
          <div class="control-row">
            <div class="control-label"><span>亮度</span><b id="logo-brightness-val">${f.logoBrightness}%</b></div>
            <div class="slider-wrap"><input type="range" min="0" max="100" value="${f.logoBrightness}" data-func="logoBrightness" style="--p:${f.logoBrightness}%" ${logoEf.brightness === false ? "disabled" : ""}></div>
            <div class="control-hint">${logoEf.brightness === false ? "关闭灯箱时不可调亮度" : "0–100，写入灯箱亮度"}</div>
          </div>
          <div class="control-row">
            <div class="control-label"><span>移动速度</span><b id="logo-speed-val">${logoSpeed} / 4</b></div>
            <div class="slider-wrap"><input type="range" min="0" max="4" step="1" value="${logoSpeed}" data-func="logoSpeed" style="--p:${logoSpeed / 4 * 100}%" ${logoStatic ? "disabled" : ""}></div>
            <div class="control-hint">0 最慢 · 4 最快（原厂 logoSpeed 0–4）${logoStatic ? " · 该模式无可调速度" : ""}</div>
          </div>
          <div class="switch-row">
            <div class="txt"><b>混色</b><span>${mixingAllowed(logoEf, "logo") ? "原厂「混色」：开启为多彩配色，关闭后使用下方单色" : "该灯箱模式配色由固件固定，原厂不提供混色开关"}</span></div>
            <button class="switch ${f.logoColorful ? "on" : ""}" data-action="toggle-logo-colorful" aria-label="混色" ${mixingAllowed(logoEf, "logo") ? "" : "disabled"}></button>
          </div>
          <div class="control-row" style="margin-top:14px">
            <div class="control-label"><span>灯箱颜色</span><b>${logoHex.toUpperCase()}</b></div>
            <div class="swatches${rgbDisabledLogo ? " is-disabled" : ""}">
              ${COLOR_SWATCHES.map((c) => `<button class="swatch${c.toLowerCase() === logoHex.toLowerCase() ? " active" : ""}" style="background:${c}" data-action="set-logo-color" data-color="${c}" title="${c}" ${rgbDisabledLogo ? "disabled" : ""}></button>`).join("")}
              <input type="color" class="color-input" value="${logoHex}" data-func="logoColor" ${rgbDisabledLogo ? "disabled" : ""}>
            </div>
            <div class="control-hint">${rgbDisabledLogo ? "该灯箱模式由固件固定配色，不接受单色参数" : "关闭灯箱彩色后使用此单色"}</div>
          </div>
          ${logoDirOpts.length ? `<div class="control-row direction-row" style="margin-top:14px">
            <div class="control-label"><span>流动方向</span><b>${h((logoDirOpts.find((o) => o.value === logoDirection) || {}).label || "—")}</b></div>
            <div class="segmented dir-segmented" data-func="logoDirection">
              ${logoDirOpts.map((o) => `<button data-action="set-logo-direction" data-value="${o.value}" class="${logoDirection === o.value ? "active" : ""}">${h(o.label)}</button>`).join("")}
            </div>
            <div class="control-hint">灯箱只有沿灯带的左右方向（无上下/内外方向）</div>
          </div>` : ""}
        </div>

        <div class="light-preset-block">
          <div class="lz-sub"><h3>灯箱灯效预设</h3><span>${(state.lightPresets || []).filter((p) => p.kind === "logo").length} 条</span></div>
          ${lightPresetChips("logo")}
          <button class="btn ghost small preset-save" data-action="save-light-preset" data-kind="logo">${icon("save")}保存当前灯箱灯效为预设</button>
          <div class="mini-note">只保存灯箱灯效参数，不改变键盘主灯效与按键映射。点击预设会载入并自动写入键盘。</div>
        </div>
      </section>
    </div>

    <div class="card light-apply-bar auto-apply-bar">
      <div class="auto-apply-copy">
        <span class="auto-dot"></span>
        <div><b>自动应用已开启</b><span>点选灯效、拖动亮度或速度、切换彩色与单色，都会直接写入键盘并回读校验，不需要再点一次「应用」。</span></div>
      </div>
      <span class="light-apply-status" id="light-apply-status">${state.online ? "等待操作" : "键盘离线，仅修改界面"}</span>
      <div class="lab-actions">
        <button class="btn ghost small" data-action="preview-light" ${state.online ? "" : "disabled"}>${icon("refresh")}重新写入当前灯光</button>
      </div>
    </div>
  </div>`;
}

/* ================= 性能 ================= */
function perfPage() {
  const f = funcState();
  return `
  <div class="perf-grid">
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card perf-block">
        <div class="card-title"><span class="ico">${icon("gauge")}</span><h3>回报率</h3><span class="right">当前 ${h(RATE_OPTIONS.find((r) => r.value === f.reportRate)?.label || "—")}</span></div>
        <div class="desc">回报率越高，键盘向电脑上报按键的速度越快；无线模式下更高回报率会增加耗电。</div>
        <div class="rate-cards">
          ${RATE_OPTIONS.map((r) => `<button class="rate${f.reportRate === r.value ? " active" : ""}" data-action="set-rate" data-value="${r.value}">
            <b>${r.label.replace(" Hz", "")}</b><span>${r.label}</span><span>${r.desc}</span>
          </button>`).join("")}
        </div>
      </div>

      <div class="card perf-block">
        <div class="card-title"><span class="ico">${icon("bolt")}</span><h3>按键响应</h3></div>
        <div class="desc">疾速模式优先降低延迟；稳定模式优先保证无线连接稳定。可根据使用场景切换。</div>
        <div class="perf-list">
          <div class="switch-row">
            <div class="txt"><b>疾速模式</b><span>降低按键处理延迟，适合游戏</span></div>
            <button class="switch ${f.tachyon ? "on" : ""}" data-action="toggle-tachyon"></button>
          </div>
          <div class="switch-row">
            <div class="txt"><b>稳定模式</b><span>增强无线抗干扰，适合复杂环境</span></div>
            <button class="switch ${f.stable ? "on" : ""}" data-action="toggle-stable"></button>
          </div>
        </div>
      </div>

      <div class="card perf-block">
        <div class="card-title"><span class="ico">${icon("activity")}</span><h3>防抖等级</h3><span class="right">当前 ${f.debounce} 档</span></div>
        <div class="desc">防抖可以过滤机械轴体的抖动。等级越高越稳定，但按键响应会略微变慢；建议默认或低档位。</div>
        <div class="debounce-presets">
          ${[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `<button class="chip-btn${f.debounce === n ? " active" : ""}" data-action="set-debounce" data-value="${n}">${n === 0 ? "关闭" : n + " 档"}</button>`).join("")}
        </div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card perf-block">
        <div class="card-title"><span class="ico">${icon("cpu")}</span><h3>系统布局</h3></div>
        <div class="desc">切换 Win / Mac 键位布局，影响底排修饰键的位置。</div>
        <div class="segmented">
          <button data-action="set-mac" data-value="0" class="${!f.macMode ? "active" : ""}">Windows</button>
          <button data-action="set-mac" data-value="1" class="${f.macMode ? "active" : ""}">macOS</button>
        </div>
        <div class="mini-note" style="margin-top:12px">${f.macMode ? "当前为 macOS 布局：Command / Option 键位已互换。" : "当前为 Windows 布局：Ctrl / Win / Alt 标准排列。"}</div>
      </div>

      <div class="card perf-block">
        <div class="card-title"><span class="ico">${icon("lock")}</span><h3>按键锁定</h3></div>
        <div class="desc">锁定后对应组合键将被屏蔽，避免游戏中误触。</div>
        <div class="perf-list">
          <div class="switch-row"><div class="txt"><b>锁定 Win 键</b><span>防止游戏时弹出开始菜单</span></div><button class="switch ${f.lockWin ? "on" : ""}" data-action="toggle-lock" data-key="lockWin"></button></div>
          <div class="switch-row"><div class="txt"><b>锁定 Alt + Tab</b><span>屏蔽窗口切换组合键</span></div><button class="switch ${f.lockAltTab ? "on" : ""}" data-action="toggle-lock" data-key="lockAltTab"></button></div>
          <div class="switch-row"><div class="txt"><b>锁定 Alt + F4</b><span>屏蔽关闭窗口组合键</span></div><button class="switch ${f.lockAltF4 ? "on" : ""}" data-action="toggle-lock" data-key="lockAltF4"></button></div>
        </div>
      </div>

      <div class="card perf-block">
        <div class="card-title"><span class="ico">${icon("moon")}</span><h3>休眠与省电</h3></div>
        <div class="desc">一段时间无操作后关闭无线射频以节省电量，按下任意键即可唤醒。</div>
        <div class="debounce-presets">
          ${DORMANCY_OPTIONS.map((o) => `<button class="chip-btn${((o.value === 0 && f.noSleep) || (!f.noSleep && f.dormancy === o.value)) ? " active" : ""}" data-action="set-dormancy" data-value="${o.value}">${o.label}</button>`).join("")}
        </div>
        <div class="mini-note" style="margin-top:12px">当前：${f.noSleep ? "不休眠（耗电较高）" : `${f.dormancy} 分钟无操作后休眠`}</div>
      </div>
    </div>
  </div>`;
}

/* ================= 配置库 ================= */
function profileChangedCount(p) {
  if (!p.config || !p.config.layers || !state.layout) return 0;
  let n = 0;
  for (const k of state.layout.keys) {
    const hex = p.config.layers["0"] || "";
    const i = Number(k.matrix) * 3;
    if (!hex || hex.length < i + 6) continue;
    const t = parseInt(hex.slice(i, i + 2), 16);
    const c1 = parseInt(hex.slice(i + 2, i + 4), 16);
    const c2 = parseInt(hex.slice(i + 4, i + 6), 16);
    if (t === 0 && c1 === 0 && c2 === 0) { n++; continue; }
    if (t === 16 && c1 === 0 && c2 !== Number(k.code)) n++;
  }
  return n;
}

function profileCard(p) {
  const current = state.currentProfileId === p.id;
  const changed = profileChangedCount(p);
  return `<div class="profile-card${current ? " current" : ""}" data-name="${h(p.name).toLowerCase()}">
    <div class="pc-top">
      <div class="pc-orb">${icon("bookmark")}</div>
      <div class="pc-info">
        <b>${h(p.name)}</b>
        <span>${formatRelative(p.updated_at || p.created_at)} · ${formatTime(p.updated_at || p.created_at)}</span>
      </div>
      <button class="pc-menu" data-action="profile-menu" data-id="${p.id}" title="更多操作">${icon("more")}</button>
    </div>
    <div class="pc-tags">
      ${current ? `<span class="tag orange">当前使用</span>` : ""}
      <span class="tag">${p.key_count ?? 0} 个按键</span>
      <span class="tag">${p.source === "snapshot" ? "键盘快照" : "独立预设"}</span>
    </div>
    <div class="pc-note">${h(p.note || "没有备注")}</div>
    <div class="pc-actions">
      <button class="btn subtle" data-action="profile-edit" data-id="${p.id}">${icon("edit")}编辑</button>
      <button class="btn ${current ? "ghost" : "primary"}" data-action="profile-apply" data-id="${p.id}" ${state.online ? "" : "disabled"}>${icon("bolt")}应用</button>
    </div>
  </div>`;
}

function lightPresetCard(p) {
  let pf = {};
  try { pf = parseFunc(p.func_raw); } catch (e) { pf = {}; }
  const isLogo = p.kind === "logo";
  const eid = isLogo ? pf.logoEffect : pf.effect;
  const bright = isLogo ? pf.logoBrightness : pf.brightness;
  const rgb = isLogo ? (pf.logoRgb || [255, 0, 0]) : (pf.rgb || [255, 0, 0]);
  const eff = isLogo ? logoEffectById(eid) : effectById(eid);
  const colorCount = p.key_colors ? (String(p.key_colors).match(/.{6}/g) || []).filter((x) => x.toLowerCase() !== "000000").length : 0;
  return `<div class="light-preset-card" data-name="${h(p.name).toLowerCase()}">
    <span class="lp-orb" style="--orb:${h(rgbToHex(...rgb))}">${icon(isLogo ? "sparkles" : "keyboard")}</span>
    <div class="lp-info">
      <b>${h(p.name)}</b>
      <span>${h(fxName(eff, getLanguage()))} · ${Number(bright) || 0}%${colorCount ? ` · ${colorCount} 键逐键颜色` : ""}</span>
      <small>${formatRelative(p.updated_at || p.created_at)}</small>
    </div>
    <div class="lp-actions">
      <button class="btn subtle small" data-action="load-light-preset" data-kind="${p.kind}" data-id="${p.id}">载入</button>
      <button class="btn ghost small" data-action="light-preset-apply" data-id="${p.id}" ${state.online ? "" : "disabled"} title="直接写入键盘">应用</button>
      <button class="lp-del" data-action="delete-light-preset" data-id="${p.id}" title="删除预设">${icon("trash")}</button>
    </div>
  </div>`;
}

function profilesPage() {
  const keyLight = (state.lightPresets || []).filter((p) => p.kind === "keyboard");
  const logoLight = (state.lightPresets || []).filter((p) => p.kind === "logo");
  return `
  <div class="profiles-toolbar">
    <div class="search-box">${icon("search")}<input placeholder="搜索配置名称…" id="profile-search"></div>
    <span style="flex:1"></span>
    <button class="btn ghost" data-action="snapshot">${icon("download")}读取键盘快照</button>
    <button class="btn ghost" data-action="backups">${icon("drive")}备份</button>
    <button class="btn ghost" data-action="import-profile">${icon("upload")}导入</button>
    <button class="btn primary" data-action="new-profile">${icon("plus")}新建配置</button>
  </div>

  <div class="light-preset-library">
    <section class="lp-lib-block">
      <div class="lz-head compact">
        <div class="lz-title"><span class="lz-ico">${icon("keyboard")}</span><div><h2 data-encrypt>键盘灯效预设</h2><p>只含主键区灯效，可单独载入或应用</p></div></div>
        <span class="lz-status">${keyLight.length} 条</span>
      </div>
      ${keyLight.length ? `<div class="light-preset-list">${keyLight.map(lightPresetCard).join("")}</div>` : `<div class="light-preset-empty">还没有键盘灯效预设，去「灯光效果」页保存一条。</div>`}
    </section>
    <section class="lp-lib-block">
      <div class="lz-head compact">
        <div class="lz-title"><span class="lz-ico warm">${icon("sparkles")}</span><div><h2 data-encrypt>灯箱灯效预设</h2><p>只含 K99 灯箱灯效，与键盘灯互不影响</p></div></div>
        <span class="lz-status">${logoLight.length} 条</span>
      </div>
      ${logoLight.length ? `<div class="light-preset-list">${logoLight.map(lightPresetCard).join("")}</div>` : `<div class="light-preset-empty">还没有灯箱灯效预设，去「灯光效果」页保存一条。</div>`}
    </section>
  </div>

  <div class="section-title" style="margin-top:22px"><h2 data-encrypt>完整配置</h2><span>${state.profiles.length} 套 · 含按键映射与全部设置</span></div>
  ${state.profiles.length ? `<div class="profiles-grid" id="profiles-grid">${[...state.profiles].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).map(profileCard).join("")}</div>` : `
    <div class="empty-state">
      <div class="big">${icon("folder")}</div>
      <b>还没有任何配置</b>
      把当前键盘状态保存为一套预设，或者从键盘读取一份完整快照。
      <div style="display:flex;gap:8px;justify-content:center;margin-top:18px">
        <button class="btn primary" data-action="new-profile">${icon("plus")}新建配置</button>
        <button class="btn ghost" data-action="snapshot">${icon("download")}读取键盘快照</button>
      </div>
    </div>`}
  <div class="card pad" style="margin-top:18px">
    <div class="card-title"><span class="ico">${icon("shield")}</span><h3>关于配置库</h3></div>
    <div class="modal-tip">
      每套配置都是一个独立的 JSON 文件，保存在<strong>数据目录 / profiles</strong> 下。保存、重命名、复制都不会覆盖其他配置；删除会移入回收站，仍可从数据目录恢复。
    </div>
  </div>`;
}

/* ================= 按键测试 ================= */
function testPage() {
  const kt = state.keytest;
  return `
  <div class="test-layout">
    <div>
      <div class="card kb-panel">
        <div class="kb-toolbar">
          <div class="pressed-count"><b>${kt.pressed.size}</b><span>个按键同时按下</span></div>
          <div class="pressed-count tested"><b>${kt.tested?.size || 0}</b><span>个按键已测试</span></div>
          <span class="spacer"></span>
          <button class="btn ghost small" data-action="test-clear-history" ${(kt.tested?.size || 0) ? "" : "disabled"}>${icon("refresh")}清空记录</button>
          ${kt.active ? `<button class="btn danger small" data-action="test-stop">${icon("x")}停止测试</button>` : `<button class="btn primary small" data-action="test-start">${icon("play")}开始测试</button>`}
        </div>
        <div class="kb-viewport"><div id="test-keyboard-host"></div></div>
        <div class="kb-legend"><span class="l1"><i></i>当前按下</span><span class="l2"><i></i>按过并保留记录</span><span class="spacer"></span><span id="test-status">${kt.active ? "正在监听键盘输入…" : "点击「开始测试」后按下任意键"}</span></div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="card test-info">
        <div class="card-title"><span class="ico">${icon("activity")}</span><h3>测试记录</h3></div>
        <div class="test-log" id="test-log">${kt.log.length ? kt.log.slice(-40).map((line) => `<div>${line}</div>`).join("") : `<div class="muted">等待按键…</div>`}</div>
      </div>
      <div class="card pad">
        <div class="card-title"><span class="ico">${icon("info")}</span><h3>说明</h3></div>
        <div class="modal-tip">
          按键测试以只读方式监听键盘输入接口，不会写入任何配置。<br>
          支持同时按下多个键，用于检查按键是否正常触发、是否存在连击或失灵。
        </div>
      </div>
    </div>
  </div>`;
}

/* ================= 关于 ================= */
function aboutPage() {
  const d = state.device || {};
  const rows = [
    ["软件名称", "键盘软件"],
    ["软件版本", state.version],
    ["设备型号", d.product || "RK K99 2.4G"],
    ["制造商", d.manufacturer || "RK"],
    ["VID / PID", d.vendor_id != null ? `0x${Number(d.vendor_id).toString(16).toUpperCase()} / 0x${Number(d.product_id).toString(16).toUpperCase()}` : "0x19F5 / 0x8F0B"],
    ["固件版本", d.firmware || "—"],
    ["射频版本", d.rf || "—"],
    ["连接方式", "2.4G Dongle（Gcome 协议）"],
    ["配置层数", "4 层 × 128 键"],
  ];
  return `
  <div class="about-hero">
    <div class="mark">${icon("keyboard")}</div>
    <div>
      <h2 data-encrypt>键盘软件</h2>
      <p>为 RK K99 2.4G 重新设计的本地配置工具。保留原厂通信协议，重写全部界面与配置管理逻辑。</p>
    </div>
  </div>
  <div class="about-grid">
    <div class="card pad">
      <div class="card-title"><span class="ico">${icon("cpu")}</span><h3>设备信息</h3></div>
      ${rows.map(([k, v]) => `<div class="about-item"><span>${h(k)}</span><b>${h(v)}</b></div>`).join("")}
    </div>
    <div class="card pad">
      <div class="card-title"><span class="ico">${icon("shield")}</span><h3>设计与安全</h3></div>
      <div class="about-item"><span>原厂软件</span><b>只读分析，未修改</b></div>
      <div class="about-item"><span>数据存储</span><b>本地 JSON，不上传</b></div>
      <div class="about-item"><span>应用前备份</span><b>自动完整备份</b></div>
      <div class="about-item"><span>网络访问</span><b>仅本机 127.0.0.1</b></div>
      <div class="about-item"><span>固件升级</span><b>不提供（避免风险）</b></div>
      <div class="notice">
        本软件是独立第三方重写版本，与 RK 官方无隶属关系。它不会修改原厂驱动的任何文件，也不会自动升级固件。
      </div>
    </div>
  </div>
  <div class="card pad" style="margin-top:16px">
    <div class="card-title"><span class="ico">${icon("sparkles")}</span><h3>这一版做了什么</h3></div>
    <div class="about-grid" style="margin-top:0">
      <div>
        <div class="about-item"><span>配置保存</span><b>一条条独立保存</b></div>
        <div class="about-item"><span>历史预设</span><b>随时选中、加载、应用</b></div>
        <div class="about-item"><span>改键</span><b>逐键 + 4 层独立设置</b></div>
      </div>
      <div>
        <div class="about-item"><span>灯效</span><b>26 种键盘 + 12 种灯箱（K97 原厂表）</b></div>
        <div class="about-item"><span>性能</span><b>回报率 / 防抖 / 锁定</b></div>
        <div class="about-item"><span>安全</span><b>应用前自动备份</b></div>
      </div>
    </div>
    <div style="display:flex;gap:8px;margin-top:16px">
      <button class="btn ghost small" data-action="open-folder">${icon("external")}打开数据目录</button>
      <button class="btn subtle small" data-action="backups">${icon("drive")}查看备份</button>
      <button class="btn subtle small" data-action="quit-app">${icon("power")}退出软件</button>
    </div>
  </div>`;
}

/* ================= 设置 ================= */
function settingsPage() {
  const paths = state.paths || {};
  const activeLang = state.settings?.language || getLanguage();
  const presetRoot = paths.preset_root || "…";
  const dataRoot = paths.data_root || "…";
  const appRoot = paths.app_root || "…";
  const profileDir = paths.profile_dir || `${presetRoot}\\profiles`;
  const lightDir = paths.light_dir || `${presetRoot}\\light_presets`;
  const backupDir = paths.backup_dir || `${dataRoot}\\backups`;
  const trashDir = paths.trash_dir || `${dataRoot}\\trash`;
  const logPath = paths.log_path || `${dataRoot}\\app.log`;
  const langCards = LANGUAGES.map((lang) => `
    <button class="lang-option${activeLang === lang.id ? " selected" : ""}" data-action="set-language" data-lang="${h(lang.id)}">
      <span class="lang-mark">${lang.id === "zh-CN" ? "简" : lang.id === "zh-TW" ? "繁" : lang.id === "ja" ? "あ" : "Aa"}</span>
      <span class="lang-copy" data-no-i18n><b>${h(lang.label)}</b><small>${h(lang.en)}</small></span>
      <span class="lang-check">${icon("check")}</span>
    </button>
  `).join("");
  const autoExit = state.settings?.auto_exit_on_close !== false;

  return `
  <div class="settings-stack">
    <div class="settings-intro">
      <div class="settings-kicker">RK K99 · LOCAL PREFERENCES</div>
      <h2 data-encrypt>让这套工具，<br>按你的习惯工作。</h2>
      <p>这里只改变本软件的界面与文件位置，不会改写键盘固件，也不会动原厂软件。所有路径都可以随时换回来。</p>
    </div>

    <section class="settings-card">
      <div class="settings-card-head">
        <div class="settings-card-icon">${icon("globe")}</div>
        <div><h3>界面语言</h3><p>选择界面显示语言。切换后会立即重新加载界面。</p></div>
        <span class="settings-badge">${h(LANGUAGES.find((x) => x.id === activeLang)?.label || "简体中文")}</span>
      </div>
      <div class="lang-grid">${langCards}</div>
      <div class="settings-hint">${icon("info")} 设置会同时保存在本机设置文件和浏览器本地，下次打开仍然生效。</div>
    </section>

    <section class="settings-card">
      <div class="settings-card-head">
        <div class="settings-card-icon">${icon("power")}</div>
        <div><h3>关闭页面时自动退出软件</h3><p>开启后，关闭最后一个软件窗口或标签页会在几秒内停止后台服务与全部计算；想让它常驻后台可关闭此项。</p></div>
        <span class="settings-badge">${autoExit ? "已开启" : "已关闭"}</span>
      </div>
      <div class="switch-row">
        <div class="txt"><b>关闭窗口即退出</b><span>页面每 3 秒发送一次心跳，关闭时立即通知服务退出。多开标签页时，只有最后一个页面关闭才会退出。</span></div>
        <button class="switch ${autoExit ? "on" : ""}" data-action="toggle-auto-exit" aria-label="关闭页面时自动退出软件"></button>
      </div>
      <div class="settings-hint">${icon("info")} 浏览器崩溃或误关标签页也会触发退出；重新双击「键盘软件」即可再次打开。键盘上的配置不会被改动。</div>
    </section>

    <section class="settings-card">
      <div class="settings-card-head">
        <div class="settings-card-icon">${icon("folder")}</div>
        <div><h3>预设保存路径</h3><p>配置和灯效预设会保存在该目录下的 profiles 与 light_presets 子目录。切换时只复制现有文件，旧目录会保留。</p></div>
        <span class="settings-badge">${state.profiles.length} 套配置</span>
      </div>
      <div class="path-block">
        <label class="path-label" for="path-preset">当前路径</label>
        <div class="path-row">
          <input class="path-input" id="path-preset" value="${h(presetRoot)}" spellcheck="false" data-no-i18n>
          <button class="btn ghost small" data-action="browse-path" data-kind="preset">${icon("folder")}浏览…</button>
          <button class="btn primary small" data-action="apply-path" data-kind="preset">${icon("check")}应用更改</button>
          <button class="btn subtle small" data-action="open-path" data-kind="preset">${icon("external")}打开目录</button>
          <button class="btn subtle small" data-action="reset-path" data-kind="preset">恢复默认</button>
        </div>
        <div class="path-subgrid">
          <div><span>配置文件</span><code data-no-i18n>${h(profileDir)}</code></div>
          <div><span>灯效预设</span><code data-no-i18n>${h(lightDir)}</code></div>
        </div>
      </div>
      <div class="settings-hint">${icon("shield")} 只复制，不删除。旧目录中的文件会原样保留，方便回退。</div>
    </section>

    <section class="settings-card">
      <div class="settings-card-head">
        <div class="settings-card-icon">${icon("drive")}</div>
        <div><h3>软件数据路径</h3><p>存放设置、备份、回收站与日志。切换后旧数据仍保留，不会删除。</p></div>
        <span class="settings-badge">数据目录</span>
      </div>
      <div class="path-block">
        <label class="path-label" for="path-data">当前路径</label>
        <div class="path-row">
          <input class="path-input" id="path-data" value="${h(dataRoot)}" spellcheck="false" data-no-i18n>
          <button class="btn ghost small" data-action="browse-path" data-kind="data">${icon("folder")}浏览…</button>
          <button class="btn primary small" data-action="apply-path" data-kind="data">${icon("check")}应用更改</button>
          <button class="btn subtle small" data-action="open-path" data-kind="data">${icon("external")}打开目录</button>
          <button class="btn subtle small" data-action="reset-path" data-kind="data">恢复默认</button>
        </div>
        <div class="path-subgrid">
          <div><span>备份</span><code data-no-i18n>${h(backupDir)}</code></div>
          <div><span>回收站</span><code data-no-i18n>${h(trashDir)}</code></div>
          <div><span>日志</span><code data-no-i18n>${h(logPath)}</code></div>
        </div>
      </div>
      <div class="settings-hint">${icon("info")} 为避免影响系统，路径不能放在 C 盘；建议放在 D 盘或其它数据盘。</div>
    </section>

    <section class="settings-card compact">
      <div class="settings-card-head">
        <div class="settings-card-icon">${icon("monitor")}</div>
        <div><h3>软件安装目录</h3><p>软件本体与运行环境所在位置。这里只读，避免误移动正在运行的文件。</p></div>
        <span class="settings-badge">只读</span>
      </div>
      <div class="path-row single">
        <input class="path-input" value="${h(appRoot)}" readonly>
        <button class="btn subtle small" data-action="open-path" data-kind="app">${icon("external")}打开目录</button>
      </div>
    </section>

    <div class="settings-footnote">
      <span>${icon("shield")} 原厂 RK Driver 和原厂数据始终只读，本软件不会修改、移动或删除它们。</span>
      <span>Keyboard Studio · v${h(state.version || "1.4.0")}</span>
    </div>
  </div>`;
}

/* ================= 导出 ================= */
export function pageHTML() {
  switch (state.page) {
    case "keys": return keysPage();
    case "light": return lightPage();
    case "aurora": return auroraPageHTML();
    case "macro": return macroPageHTML();
    case "perf": return perfPage();
    case "profiles": return profilesPage();
    case "test": return testPage();
    case "about": return aboutPage();
    case "settings": return settingsPage();
    default: return dashboard();
  }
}

export function mountPage(root) {
  if (state.page === "dashboard") {
    const host = root.querySelector("#hero-kb");
    if (host) {
      mountHeroKeyboard(host);
      state._heroKb = host._heroKb || null;
    }
    const links = root.querySelector(".hover-links");
    if (links) state._hoverLinks = mountHoverLinks(links);
  }
  if (state.page === "keys") {
    const host = root.querySelector("#keyboard-host");
    if (host) {
      const view = new KeyboardView(host, {
        onSelect: (m) => {
          state.selectedMatrix = m;
          const box = document.getElementById("key-inspector");
          if (box) box.innerHTML = inspectorHTML();
          view.setSelected(m);
        },
      });
      view.setLayer(state.layer);
      state._kbView = view;
    }
  }
  if (state.page === "light") {
    initEffectCanvases(root);
    initLogoCanvases(root);
    const host = root.querySelector("#light-preview-kb");
    if (host) {
      mountMiniKeyboard(host);
      applyLightEffect(host, funcState());
    }
    const colorHost = root.querySelector("#light-key-color-host");
    if (colorHost) {
      const view = new KeyboardView(colorHost, {
        interactive: true,
        onSelect: (matrix) => {
          window.dispatchEvent(new CustomEvent("k99:paint-key", { detail: { matrix } }));
        },
      });
      view.setKeyColors(state.keyColors);
      state._lightColorView = view;
    }
    initColorWheel(root);
    const logoHost = root.querySelector("#light-preview-logo");
    if (logoHost) applyLogoEffect(logoHost, funcState());
  }
  if (state.page === "aurora") {
    mountAurora(root);
  }
  if (state.page === "macro") {
    mountMacro(root);
  }
  if (state.page === "test") {
    const host = root.querySelector("#test-keyboard-host");
    if (host) {
      const view = new KeyboardView(host, { interactive: false });
      state._testView = view;
      view.setPressed(state.keytest.pressed);
      view.setTested(state.keytest.tested);
    }
  }
  if (state.page === "profiles") {
    const input = root.querySelector("#profile-search");
    if (input) {
      input.addEventListener("input", () => {
        const q = input.value.trim().toLowerCase();
        root.querySelectorAll(".profile-card").forEach((el) => {
          el.style.display = !q || (el.dataset.name || "").includes(q) ? "" : "none";
        });
      });
    }
  }
}

export function cleanupPage() {
  if (state._heroKb) { try { state._heroKb.destroy(); } catch (e) {} state._heroKb = null; }
  if (state._hoverLinks) { try { state._hoverLinks.destroy(); } catch (e) {} state._hoverLinks = null; }
  if (state._kbView) { try { state._kbView.destroy(); } catch (e) {} state._kbView = null; }
  if (state._lightColorView) { try { state._lightColorView.destroy(); } catch (e) {} state._lightColorView = null; }
  if (state._testView) { try { state._testView.destroy(); } catch (e) {} state._testView = null; }
  try { cleanupMacro(); } catch (e) {}
  try { cleanupAurora(); } catch (e) {}
}

export function updateInspector() {
  const box = document.getElementById("key-inspector");
  if (box) box.innerHTML = inspectorHTML();
  if (state._kbView) state._kbView.setSelected(state.selectedMatrix);
}

export function updateTestUI() {
  const count = document.querySelector(".pressed-count b");
  if (count) count.textContent = state.keytest.pressed.size;
  const tested = document.querySelector(".pressed-count.tested b");
  if (tested) tested.textContent = state.keytest.tested?.size || 0;
  const clear = document.querySelector('[data-action="test-clear-history"]');
  if (clear) clear.disabled = !(state.keytest.tested?.size || 0);
  const log = document.getElementById("test-log");
  if (log) {
    log.innerHTML = state.keytest.log.length
      ? state.keytest.log.slice(-50).map((line) => `<div>${line}</div>`).join("")
      : `<div class="muted">等待按键…</div>`;
    log.scrollTop = log.scrollHeight;
  }
  const status = document.getElementById("test-status");
  if (status) status.textContent = state.keytest.active
    ? `正在监听键盘输入… 已识别 ${state.keytest.tested?.size || 0} 个不同按键`
    : "点击「开始测试」后按下任意键";
  if (state._testView) {
    state._testView.setPressed(state.keytest.pressed);
    state._testView.setTested(state.keytest.tested);
  }
}

export { profileChangedCount, profileCard, inspectorHTML };
