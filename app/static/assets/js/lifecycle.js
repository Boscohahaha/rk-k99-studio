/* 页面生命周期：心跳 + 关闭通知，用于「关闭页面即退出软件」。
 *
 * 设计依据见 docs/2.6-关闭页面即退出与独立窗口计划.md：
 * - 每个页面实例用独立 client_id（刷新会生成新 id），多标签页互不影响；
 * - 页面加载后立即发一次心跳，之后每 3 秒一次；页面重新可见时补发；
 * - 关闭/跳转时用 sendBeacon 发关闭通知，服务端等待宽限期后退出，
 *   期间任何页面心跳都会取消退出（刷新页面不会误退）；
 * - 连续多次心跳失败说明服务已退出，提示并尝试关闭窗口。
 * 只上报页面状态，不读写键盘配置。
 */

const CLIENT_ID = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const HEARTBEAT_MS = 3000;
const MAX_FAILURES = 4;

let timer = null;
let failures = 0;
let closed = false;
let serverGone = false;

async function beat() {
  if (closed || serverGone) return;
  try {
    const res = await fetch("/api/lifecycle/heartbeat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: CLIENT_ID, hidden: document.visibilityState === "hidden" }),
      keepalive: true,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    failures = 0;
  } catch (err) {
    failures += 1;
    if (failures >= MAX_FAILURES) {
      serverGone = true;
      notifyServerGone();
    }
  }
}

function sendClosing() {
  if (closed) return;
  closed = true;
  const url = "/api/lifecycle/closing";
  const body = JSON.stringify({ client_id: CLIENT_ID });
  let sent = false;
  try {
    if (navigator.sendBeacon) {
      sent = navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
    }
  } catch (err) {
    sent = false;
  }
  if (!sent) {
    try {
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
    } catch (err) {
      /* 页面已在卸载，忽略 */
    }
  }
}

function notifyServerGone() {
  try { window.close(); } catch (err) { /* 应用窗口通常允许脚本关闭，普通标签页会被忽略 */ }
  const root = document.getElementById("toast-root") || document.body;
  if (!root) return;
  const el = document.createElement("div");
  el.className = "toast err";
  el.textContent = "软件已退出，可以关闭此窗口";
  root.appendChild(el);
}

export function startLifecycle() {
  beat();
  if (!timer) timer = setInterval(beat, HEARTBEAT_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") beat();
  });
  // bfcache 恢复：页面其实没关，恢复心跳
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) {
      closed = false;
      failures = 0;
      serverGone = false;
      beat();
    }
  });
  window.addEventListener("pagehide", sendClosing);
  window.addEventListener("beforeunload", sendClosing);
}

export function lifecycleClientId() {
  return CLIENT_ID;
}
