/* 主题控制：跟随系统 / 浅色 / 深色，记住手动选择 */
import { toast } from "./ui.js";

const MODE_KEY = "k99-theme-mode";
const media = window.matchMedia("(prefers-color-scheme: dark)");
const LABELS = { system: "跟随系统", light: "浅色", dark: "深色" };
let mode = "system";
let initialized = false;

function normalize(value) {
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

function resolve(value) {
  if (value === "dark") return "dark";
  if (value === "light") return "light";
  return media.matches ? "dark" : "light";
}

function updateUI() {
  const trigger = document.getElementById("themeTrigger");
  const menu = document.getElementById("themeMenu");
  if (trigger) {
    trigger.title = `主题：${LABELS[mode]}`;
    trigger.setAttribute("aria-label", `主题：${LABELS[mode]}，点击切换`);
    trigger.setAttribute("aria-expanded", menu?.classList.contains("show") ? "true" : "false");
  }
  menu?.querySelectorAll("[data-theme-mode]").forEach((btn) => {
    const active = btn.dataset.themeMode === mode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-checked", active ? "true" : "false");
  });
}

function apply(nextMode, { persist = true, announce = false } = {}) {
  mode = normalize(nextMode);
  const resolved = resolve(mode);
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeMode = mode;

  if (persist) {
    try { localStorage.setItem(MODE_KEY, mode); } catch (_) { /* 隐私模式忽略 */ }
  }
  const meta = document.getElementById("themeColor");
  if (meta) meta.setAttribute("content", resolved === "dark" ? "#1b1a17" : "#f6f3ec");

  updateUI();
  if (announce) toast(`主题已切换为「${LABELS[mode]}」`, "ok");
}

function closeMenu() {
  const menu = document.getElementById("themeMenu");
  menu?.classList.remove("show");
  updateUI();
}

function openMenu() {
  const menu = document.getElementById("themeMenu");
  if (!menu) return;
  menu.classList.add("show");
  updateUI();
}

export function initTheme() {
  if (initialized) return;
  initialized = true;

  const trigger = document.getElementById("themeTrigger");
  const menu = document.getElementById("themeMenu");
  if (!trigger || !menu) return;

  let stored = "system";
  try { stored = normalize(localStorage.getItem(MODE_KEY)); } catch (_) { /* ignore */ }
  apply(stored, { persist: false });

  trigger.addEventListener("click", (e) => {
    e.stopPropagation();
    menu.classList.contains("show") ? closeMenu() : openMenu();
  });

  menu.querySelectorAll("[data-theme-mode]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      apply(btn.dataset.themeMode, { announce: true });
      closeMenu();
    });
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#themeSwitch")) closeMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  });

  const onSystemChange = () => {
    if (mode === "system") apply("system", { persist: false });
  };
  if (media.addEventListener) media.addEventListener("change", onSystemChange);
  else if (media.addListener) media.addListener(onSystemChange);

  window.addEventListener("storage", (e) => {
    if (e.key === MODE_KEY && e.newValue) apply(normalize(e.newValue), { persist: false });
  });
}
