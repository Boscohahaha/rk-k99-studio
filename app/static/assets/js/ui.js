/* 弹窗、Toast、通用 UI */
import { icon, escapeHtml } from "./catalog.js";

let escHandler = null;

export function toast(message, type = "ok", ms = 3200) {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  const ico = type === "ok" ? "check" : type === "err" ? "alert" : "info";
  el.innerHTML = `<span class="ico">${icon(ico)}</span><span>${escapeHtml(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add("out");
    setTimeout(() => el.remove(), 220);
  }, ms);
}

export function openModal({ title, subtitle = "", body = "", footer = "", wide = false, locked = false, onMount = null }) {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal-mask" ${locked ? "" : 'data-close="1"'}></div>
    <div class="modal${wide ? " wide" : ""}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div>
          <h3>${escapeHtml(title)}</h3>
          ${subtitle ? `<p>${escapeHtml(subtitle)}</p>` : ""}
        </div>
        ${locked ? "" : `<button class="icon-btn" data-close="1" title="关闭">${icon("x")}</button>`}
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ""}
    </div>`;
  root.classList.add("show");
  root.querySelectorAll("[data-close]").forEach((el) => el.addEventListener("click", closeModal));
  if (!locked) {
    escHandler = (e) => { if (e.key === "Escape") closeModal(); };
    document.addEventListener("keydown", escHandler);
  }
  if (onMount) onMount(root.querySelector(".modal"));
  return root.querySelector(".modal");
}

export function closeModal() {
  const root = document.getElementById("modal-root");
  if (!root) return;
  root.classList.remove("show");
  root.innerHTML = "";
  if (escHandler) document.removeEventListener("keydown", escHandler);
  escHandler = null;
}

export function confirmDialog({ title, message, confirmText = "确定", cancelText = "取消", danger = false, extra = "" }) {
  return new Promise((resolve) => {
    openModal({
      title,
      body: `<div class="modal-tip" style="font-size:12px;line-height:1.8">${message}</div>${extra}`,
      footer: `<button class="btn subtle" data-act="cancel">${escapeHtml(cancelText)}</button>
               <button class="btn ${danger ? "danger" : "primary"}" data-act="ok">${escapeHtml(confirmText)}</button>`,
      onMount(modal) {
        modal.querySelector('[data-act="cancel"]').addEventListener("click", () => { closeModal(); resolve(false); });
        modal.querySelector('[data-act="ok"]').addEventListener("click", () => { closeModal(); resolve(true); });
      },
    });
  });
}

export function actionCard({ iconName, title, desc, action, danger = false }) {
  return `<button class="action-card${danger ? " danger" : ""}" data-action="${action}">
    <span class="ico">${icon(iconName)}</span>
    <span><b>${escapeHtml(title)}</b><span>${escapeHtml(desc)}</span></span>
  </button>`;
}

export function setBusy(btn, label = "处理中…") {
  if (!btn) return;
  if (btn.dataset.original == null) btn.dataset.original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner"></span>${escapeHtml(label)}`;
}

export function clearBusy(btn) {
  if (!btn) return;
  btn.disabled = false;
  if (btn.dataset.original != null) btn.innerHTML = btn.dataset.original;
}
