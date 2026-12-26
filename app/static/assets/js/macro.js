/* 宏管理：板载宏读取、全局录制、动作编辑、写回与按键绑定 */
import { api } from "./api.js";
import { state } from "./state.js";
import { icon, escapeHtml as h, keyDisplay } from "./catalog.js";
import { toast } from "./ui.js";

const DISPLAY_SLOTS = 10;
const ALL_SLOTS = 32;
const NAME_KEY = "k99-macro-names";

let slots = Array.from({ length: ALL_SLOTS }, (_, id) => ({ id, actions: [] }));
let active = 0;
let recording = false;
let pollTimer = null;
let seen = 0;
let lastT = 0;
let loading = false;

function loadNames() {
  try { return JSON.parse(localStorage.getItem(NAME_KEY) || "{}") || {}; } catch { return {}; }
}
function saveNames(names) {
  try { localStorage.setItem(NAME_KEY, JSON.stringify(names)); } catch {}
}
function slotName(id) {
  const names = loadNames();
  return names[id] || `M${id + 1}`;
}

function actionName(a) {
  if (a.kind === "mouse") {
    return ({ 1: "鼠标左键", 2: "鼠标中键", 3: "鼠标右键" })[a.code] || `鼠标 ${a.code}`;
  }
  const tuple = { type: 16, code1: 0, code2: Number(a.code) || 0 };
  const name = keyDisplay(tuple);
  if (name && name !== "无") return name;
  return a.kind === "modifier" ? `修饰键 ${a.code}` : `键码 ${a.code}`;
}

function actionOptions(selected) {
  const groups = [];
  const seenCodes = new Set();
  for (const k of (state.layout?.keys || [])) {
    const code = Number(k.code);
    if (!code || seenCodes.has(code)) continue;
    seenCodes.add(code);
    groups.push(`<option value="k:${code}"${String(selected) === `k:${code}` ? " selected" : ""}>${h(k.label || k.name || code)}</option>`);
  }
  const mouse = [[1, "鼠标左键"], [2, "鼠标中键"], [3, "鼠标右键"]];
  return `<optgroup label="键盘">${groups.join("")}</optgroup>
    <optgroup label="鼠标">${mouse.map(([v, n]) => `<option value="m:${v}"${String(selected) === `m:${v}` ? " selected" : ""}>${n}</option>`).join("")}</optgroup>`;
}

export function macroPageHTML() {
  return `
  <section class="macro-shell">
    <aside class="macro-slots panel">
      <div class="panel-head">
        <div><span class="eyebrow">ONBOARD</span><h3>输入记录列表</h3></div>
        <button class="icon-btn" id="macro-refresh" title="从键盘读取">${icon("refresh")}</button>
      </div>
      <div class="macro-slot-list" id="macro-slot-list"></div>
      <div class="macro-capacity" id="macro-capacity">板载宏区 · 等待读取</div>
      <p class="macro-note">${icon("shield")} 宏保存在键盘板载区，不上传云端。读取/写入均会回读校验。</p>
    </aside>

    <main class="macro-editor panel">
      <div class="macro-editor-head">
        <div><span class="eyebrow">MACRO EDITOR</span><h3 id="macro-title">编辑 M1</h3></div>
        <div class="macro-title-edit">
          <input id="macro-name" maxlength="20" placeholder="宏名称" aria-label="宏名称">
          <button class="btn subtle" id="macro-rename">重命名</button>
        </div>
      </div>

      <div class="macro-toolbar">
        <label class="field compact"><span>按键 / 鼠标</span><select id="macro-insert-key">${actionOptions("k:4")}</select></label>
        <label class="field compact"><span>动作</span><select id="macro-insert-action">
          <option value="both">按下并抬起</option><option value="down">按下</option><option value="up">抬起</option>
        </select></label>
        <label class="field compact"><span>延迟 (ms)</span><input id="macro-insert-delay" type="number" min="0" max="65535" value="10"></label>
        <label class="field compact"><span>重复次数</span><input id="macro-repeat" type="number" min="1" max="20" value="1"></label>
        <button class="btn ghost" id="macro-insert">${icon("plus")}插入</button>
      </div>

      <div class="macro-options">
        <label class="check"><input type="checkbox" id="macro-record-delay" checked><span>记录输入间隔时间</span></label>
        <label class="field compact inline"><span>默认间隔</span><input id="macro-default-delay" type="number" min="0" max="65535" value="10"><span>ms</span></label>
        <span class="spacer"></span>
        <button class="btn primary" id="macro-record">${icon("activity")}开始录制</button>
        <button class="btn ghost danger" id="macro-clear">${icon("trash")}清空</button>
      </div>
      <p class="macro-hint" id="macro-hint">${icon("mouse")} 点击「开始录制」后可直接切到其他窗口操作，软件会全局记录键盘和鼠标左右中键。</p>

      <div class="macro-table-wrap">
        <table class="macro-table">
          <thead><tr><th>按键</th><th>动作</th><th>延迟 (ms)</th><th class="ta-r">操作</th></tr></thead>
          <tbody id="macro-table-body"></tbody>
        </table>
        <div class="macro-empty" id="macro-empty">还没有动作。请录制，或在上方选择按键后插入。</div>
      </div>

      <div class="macro-footer">
        <span class="macro-status" id="macro-status">尚未写入</span>
        <span class="spacer"></span>
        <button class="btn ghost" id="macro-reload">${icon("download")}读取键盘</button>
        <button class="btn primary" id="macro-save">${icon("upload")}保存到键盘</button>
      </div>
    </main>

    <aside class="macro-binding panel">
      <div class="panel-head"><div><span class="eyebrow">BINDING</span><h3>绑定到按键</h3></div></div>
      <p class="macro-note">把宏槽位指派给键盘上的一个键。K99 使用原厂宏映射类型 112，写入后会回读校验。</p>
      <label class="field"><span>目标按键</span><select id="macro-bind-key"></select></label>
      <label class="field"><span>宏槽位</span><select id="macro-bind-slot"></select></label>
      <button class="btn ghost" id="macro-bind">${icon("link")}绑定并校验</button>
      <div class="macro-bind-result" id="macro-bind-result"></div>
      <div class="macro-divider"></div>
      <div class="macro-facts">
        <span>${icon("info")} 宏区 2048 字节</span>
        <span>${icon("info")} 单动作 4 字节</span>
        <span>${icon("info")} 最多 32 槽位</span>
      </div>
    </aside>
  </section>`;
}

function renderSlots(root) {
  const box = root.querySelector("#macro-slot-list");
  if (!box) return;
  box.innerHTML = slots.slice(0, DISPLAY_SLOTS).map((s) => `
    <button class="macro-slot${s.id === active ? " active" : ""}" data-slot="${s.id}">
      <span class="macro-slot-id">${h(slotName(s.id))}</span>
      <span class="macro-slot-meta">${s.actions.length ? `${s.actions.length} 个动作` : "空"}</span>
      <span class="macro-slot-dot${s.actions.length ? " on" : ""}"></span>
    </button>`).join("");
  const total = slots.reduce((n, s) => n + (s.actions?.length || 0), 0);
  const cap = root.querySelector("#macro-capacity");
  if (cap) cap.textContent = `板载宏区 · ${total} 个动作 · 显示前 ${DISPLAY_SLOTS} 个槽位`;
  const slotSel = root.querySelector("#macro-bind-slot");
  if (slotSel) {
    slotSel.innerHTML = slots.slice(0, DISPLAY_SLOTS)
      .map((s) => `<option value="${s.id}">${h(slotName(s.id))}</option>`).join("");
  }
}

function renderTable(root) {
  const body = root.querySelector("#macro-table-body");
  const empty = root.querySelector("#macro-empty");
  if (!body) return;
  const list = slots[active]?.actions || [];
  body.innerHTML = list.map((a, i) => `
    <tr data-index="${i}">
      <td><b>${h(actionName(a))}</b><span class="macro-kind">${a.kind === "mouse" ? "鼠标" : a.kind === "modifier" ? "修饰键" : "键盘"}</span></td>
      <td><span class="macro-act ${a.down ? "down" : "up"}">${a.down ? "按下" : "抬起"}</span></td>
      <td><input class="macro-delay" data-index="${i}" type="number" min="0" max="65535" value="${Number(a.delay) || 0}"></td>
      <td class="ta-r macro-row-actions">
        <button class="icon-btn" data-move="up" data-index="${i}" title="上移">↑</button>
        <button class="icon-btn" data-move="down" data-index="${i}" title="下移">↓</button>
        <button class="icon-btn danger" data-del="${i}" title="删除">${icon("trash")}</button>
      </td>
    </tr>`).join("");
  if (empty) empty.hidden = list.length > 0;
  const title = root.querySelector("#macro-title");
  if (title) title.textContent = `编辑 ${slotName(active)}`;
  const name = root.querySelector("#macro-name");
  if (name) name.value = loadNames()[active] || "";
}

function renderAll(root) {
  renderSlots(root);
  renderTable(root);
}

function setStatus(root, text, kind = "") {
  const el = root.querySelector("#macro-status");
  if (!el) return;
  el.textContent = text;
  el.className = "macro-status" + (kind ? " " + kind : "");
}

function renderBindKeys(root) {
  const sel = root.querySelector("#macro-bind-key");
  if (!sel) return;
  const keys = [...(state.layout?.keys || [])].sort((a, b) => (a.y - b.y) || (a.x - b.x));
  sel.innerHTML = keys.map((k) => `<option value="${k.matrix}">${h(k.label || k.name || k.matrix)} · 矩阵 ${k.matrix}</option>`).join("");
}

async function loadFromDevice(root) {
  if (loading) return;
  loading = true;
  setStatus(root, "正在读取板载宏区…", "busy");
  try {
    const res = await api.macros();
    const byId = new Map((res.slots || []).map((s) => [Number(s.id), s]));
    slots = Array.from({ length: ALL_SLOTS }, (_, id) => byId.get(id) || { id, actions: [] });
    if (active >= DISPLAY_SLOTS) active = 0;
    renderAll(root);
    setStatus(root, `已读取 · ${res.used_bytes || 68}/${res.capacity || 2048} 字节`, "ok");
  } catch (e) {
    setStatus(root, "读取失败：" + e.message, "err");
    toast("读取宏失败：" + e.message, "err", 5200);
  } finally {
    loading = false;
  }
}

function addAction(kind, code, down, delay) {
  if (!slots[active]) return;
  slots[active].actions.push({ kind, code: Number(code), down: !!down, delay: Math.max(0, Number(delay) || 0) });
}

async function saveToDevice(root) {
  setStatus(root, "正在写入宏区…", "busy");
  try {
    const payload = slots.map((s) => ({
      id: s.id,
      actions: (s.actions || []).map((a) => ({ delay: a.delay, code: a.code, down: a.down, kind: a.kind })),
    }));
    const res = await api.saveMacros(payload);
    const byId = new Map((res.slots || []).map((s) => [Number(s.id), s]));
    slots = Array.from({ length: ALL_SLOTS }, (_, id) => byId.get(id) || { id, actions: [] });
    renderAll(root);
    setStatus(root, `已写入并回读校验 · ${res.used_bytes}/${res.capacity} 字节`, "ok");
    toast("宏已保存到键盘，回读校验成功", "ok", 3000);
  } catch (e) {
    setStatus(root, "保存失败：" + e.message, "err");
    toast(e.message, "err", 6000);
  }
}

async function startRecording(root) {
  if (recording) return;
  try {
    await api.macroRecordStart();
    recording = true;
    seen = 0;
    lastT = 0;
    const btn = root.querySelector("#macro-record");
    if (btn) { btn.classList.add("recording"); btn.innerHTML = `${icon("x")}停止录制`; }
    setStatus(root, "正在全局录制… 请按下键盘或鼠标键", "rec");
    pollTimer = setInterval(() => pollRecording(root), 120);
  } catch (e) {
    toast("无法开始录制：" + e.message, "err", 5200);
  }
}

async function pollRecording(root) {
  if (!recording) return;
  try {
    const res = await api.macroRecordPoll();
    const events = res.events || [];
    if (events.length > seen) {
      const useDelay = root.querySelector("#macro-record-delay")?.checked !== false;
      const def = Math.max(0, Number(root.querySelector("#macro-default-delay")?.value) || 10);
      for (const e of events.slice(seen)) {
        const delay = useDelay ? Math.max(0, Number(e.t) - lastT) : def;
        addAction(e.kind, e.code, e.down, delay);
        lastT = Number(e.t) || lastT;
      }
      seen = events.length;
      renderTable(root);
      renderSlots(root);
      setStatus(root, `正在录制… 已记录 ${events.length} 个动作`, "rec");
    }
  } catch (e) {
    // 轮询失败不打断整个页面，停止时再给出明确提示。
  }
}

async function stopRecording(root) {
  if (!recording) return;
  recording = false;
  clearInterval(pollTimer);
  pollTimer = null;
  try {
    const res = await api.macroRecordStop();
    const events = res.events || [];
    if (events.length > seen) {
      const useDelay = root.querySelector("#macro-record-delay")?.checked !== false;
      const def = Math.max(0, Number(root.querySelector("#macro-default-delay")?.value) || 10);
      for (const e of events.slice(seen)) {
        const delay = useDelay ? Math.max(0, Number(e.t) - lastT) : def;
        addAction(e.kind, e.code, e.down, delay);
        lastT = Number(e.t) || lastT;
      }
    }
    const btn = root.querySelector("#macro-record");
    if (btn) { btn.classList.remove("recording"); btn.innerHTML = `${icon("activity")}开始录制`; }
    renderAll(root);
    setStatus(root, `录制结束 · ${slots[active].actions.length} 个动作，记得保存到键盘`, "ok");
    toast("录制结束，动作已加入列表", "ok", 2600);
  } catch (e) {
    toast("停止录制失败：" + e.message, "err", 5200);
  }
}

export function mountMacro(root) {
  if (!root) return;
  renderBindKeys(root);
  renderAll(root);
  loadFromDevice(root);

  root.addEventListener("click", async (e) => {
    const slot = e.target.closest("[data-slot]");
    if (slot) {
      active = Number(slot.dataset.slot);
      renderAll(root);
      return;
    }
    if (e.target.closest("#macro-refresh") || e.target.closest("#macro-reload")) {
      await loadFromDevice(root);
      return;
    }
    if (e.target.closest("#macro-save")) {
      await saveToDevice(root);
      return;
    }
    if (e.target.closest("#macro-record")) {
      if (recording) await stopRecording(root); else await startRecording(root);
      return;
    }
    if (e.target.closest("#macro-clear")) {
      if (!slots[active]?.actions.length) return;
      slots[active].actions = [];
      renderAll(root);
      setStatus(root, "已清空当前宏（尚未写入键盘）", "warn");
      return;
    }
    if (e.target.closest("#macro-rename")) {
      const name = (root.querySelector("#macro-name")?.value || "").trim();
      const names = loadNames();
      if (name) names[active] = name; else delete names[active];
      saveNames(names);
      renderAll(root);
      toast("宏名称已更新（仅保存在本软件）", "ok", 2200);
      return;
    }
    if (e.target.closest("#macro-insert")) {
      const raw = root.querySelector("#macro-insert-key")?.value || "k:4";
      const [kind, code] = raw.split(":");
      const mode = root.querySelector("#macro-insert-action")?.value || "both";
      const delay = Math.max(0, Number(root.querySelector("#macro-insert-delay")?.value) || 0);
      const repeat = Math.max(1, Math.min(20, Number(root.querySelector("#macro-repeat")?.value) || 1));
      for (let i = 0; i < repeat; i++) {
        if (mode === "both" || mode === "down") addAction(kind === "m" ? "mouse" : "key", code, true, delay);
        if (mode === "both" || mode === "up") addAction(kind === "m" ? "mouse" : "key", code, false, delay);
      }
      renderAll(root);
      setStatus(root, "已插入动作（尚未写入键盘）", "warn");
      return;
    }
    const del = e.target.closest("[data-del]");
    if (del) {
      const i = Number(del.dataset.del);
      slots[active].actions.splice(i, 1);
      renderAll(root);
      return;
    }
    const mv = e.target.closest("[data-move]");
    if (mv) {
      const i = Number(mv.dataset.index);
      const j = mv.dataset.move === "up" ? i - 1 : i + 1;
      const list = slots[active].actions;
      if (j >= 0 && j < list.length) {
        [list[i], list[j]] = [list[j], list[i]];
        renderAll(root);
      }
      return;
    }
    if (e.target.closest("#macro-bind")) {
      const matrix = Number(root.querySelector("#macro-bind-key")?.value);
      const macro = Number(root.querySelector("#macro-bind-slot")?.value);
      const box = root.querySelector("#macro-bind-result");
      try {
        const res = await api.bindMacro(matrix, macro);
        if (box) box.innerHTML = `${icon("check")} 已绑定：矩阵 ${res.matrix} → M${res.macro + 1}（原值 ${res.previous.join(",")}）`;
        toast(`已绑定 ${slotName(macro)} 到矩阵 ${matrix}，回读校验成功`, "ok", 3200);
      } catch (err) {
        if (box) box.innerHTML = `${icon("alert")} 绑定失败：${h(err.message)}`;
        toast(err.message, "err", 5600);
      }
    }
  });

  root.addEventListener("change", (e) => {
    const delay = e.target.closest(".macro-delay");
    if (delay) {
      const i = Number(delay.dataset.index);
      if (slots[active]?.actions[i]) {
        slots[active].actions[i].delay = Math.max(0, Number(delay.value) || 0);
        setStatus(root, "动作已修改（尚未写入键盘）", "warn");
      }
    }
  });
}

export function cleanupMacro() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  if (recording) {
    recording = false;
    api.macroRecordStop().catch(() => {});
  }
}
