/* EncryptedText —— Aceternity UI 组件 components/ui/encrypted-text.tsx 的原生 JS 移植。
 * 本项目是纯静态前端（无 React / 打包器），所以把 React 组件改写成可挂到任意元素的命令式 API：
 *   - 行为、字符集、空格保留、aria-label 与 role="text" 均按源码；
 *   - 速度按父亲反馈放慢：revealDelayMs 默认 120ms（源码 50ms）、flipDelayMs 默认 90ms（源码 50ms），
 *     仍可通过选项逐处覆盖；
 *   - useInView(ref, { once: true }) → IntersectionObserver（只触发一次）；
 *   - setRevealCount + rAF 循环 → 同样的 rAF 循环（直接更新每个字符的 span）；
 *   - 额外：prefers-reduced-motion: reduce 时直接显示最终文本（源码没有 reduced-motion 分支，
 *     这里按项目其余动效的约定处理）；元素被移出 DOM 时自动停止 rAF。
 */

export const DEFAULT_CHARSET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*()_+-={}[];:,.<>/?";

function generateRandomCharacter(charset) {
  const index = Math.floor(Math.random() * charset.length);
  return charset.charAt(index);
}

export function generateGibberishPreservingSpaces(original, charset) {
  if (!original) return "";
  let result = "";
  for (let i = 0; i < original.length; i += 1) {
    const ch = original[i];
    result += ch === " " ? " " : generateRandomCharacter(charset);
  }
  return result;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * 把 el 的文本替换成 EncryptedText 效果。
 * @param {HTMLElement} el 目标元素（其原有文本会被替换成逐字符 span）
 * @param {string} text 真实文本
 * @param {object} [opts] revealDelayMs / charset / flipDelayMs / encryptedClassName / revealedClassName / keepRole
 * @returns {{ el: HTMLElement, replay: () => void, destroy: () => void } | null}
 */
export function encryptTextElement(el, text, {
  revealDelayMs = 120,
  charset = DEFAULT_CHARSET,
  flipDelayMs = 90,
  encryptedClassName = "",
  revealedClassName = "",
  keepRole = false,
} = {}) {
  if (!el) return null;
  if (el.__encDestroy) {
    try { el.__encDestroy(); } catch (e) { /* ignore */ }
    el.__encDestroy = null;
  }
  el.textContent = "";
  if (!text) return null;
  if (!keepRole) el.setAttribute("role", "text");
  el.setAttribute("aria-label", text);

  const chars = text.split("");
  const total = chars.length;
  const scrambleChars = (text ? generateGibberishPreservingSpaces(text, charset) : "").split("");
  const spans = chars.map((ch, i) => {
    const s = document.createElement("span");
    const isSpace = ch === " ";
    s.textContent = isSpace ? " " : (scrambleChars[i] ?? generateRandomCharacter(charset));
    s.className = encryptedClassName;
    return s;
  });
  const frag = document.createDocumentFragment();
  spans.forEach((s) => frag.appendChild(s));
  el.appendChild(frag);

  let revealCount = 0;
  let cancelled = false;
  let started = false;
  let raf = null;
  let startTime = 0;
  let lastFlipTime = 0;
  let io = null;

  function setRevealed(index) {
    const span = spans[index];
    if (!span) return;
    span.textContent = chars[index];
    span.className = revealedClassName;
  }

  function showFinal() {
    for (let i = 0; i < total; i += 1) setRevealed(i);
    revealCount = total;
  }

  function update(now) {
    if (cancelled) return;
    raf = null;
    if (!el.isConnected) { cancelled = true; io?.disconnect(); return; }
    const elapsedMs = now - startTime;
    const currentRevealCount = Math.min(total, Math.floor(elapsedMs / Math.max(1, revealDelayMs)));
    if (currentRevealCount !== revealCount) {
      for (let i = revealCount; i < currentRevealCount; i += 1) setRevealed(i);
      revealCount = currentRevealCount;
    }
    if (currentRevealCount >= total) return;
    // Re-randomize unrevealed scramble characters on an interval
    const timeSinceLastFlip = now - lastFlipTime;
    if (timeSinceLastFlip >= Math.max(0, flipDelayMs)) {
      for (let index = 0; index < total; index += 1) {
        if (index >= revealCount) {
          if (chars[index] !== " ") {
            scrambleChars[index] = generateRandomCharacter(charset);
          } else {
            scrambleChars[index] = " ";
          }
          spans[index].textContent = scrambleChars[index];
        }
      }
      lastFlipTime = now;
    }
    raf = requestAnimationFrame(update);
  }

  function start() {
    if (started || cancelled) return;
    started = true;
    // Reset state for a fresh animation whenever dependencies change（与源码 useEffect 一致）
    const initial = text ? generateGibberishPreservingSpaces(text, charset) : "";
    const initialChars = initial.split("");
    for (let i = 0; i < total; i += 1) {
      scrambleChars[i] = initialChars[i] ?? generateRandomCharacter(charset);
      spans[i].textContent = chars[i] === " " ? " " : scrambleChars[i];
      spans[i].className = encryptedClassName;
    }
    revealCount = 0;
    startTime = performance.now();
    lastFlipTime = startTime;
    raf = requestAnimationFrame(update);
  }

  function replay() {
    if (cancelled) return;
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    started = false;
    start();
  }

  function destroy() {
    cancelled = true;
    if (raf !== null) { cancelAnimationFrame(raf); raf = null; }
    if (io) { io.disconnect(); io = null; }
    if (el.__encDestroy === destroy) el.__encDestroy = null;
  }

  if (prefersReducedMotion()) {
    showFinal();
  } else if (typeof IntersectionObserver === "undefined") {
    start();
  } else {
    io = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        io.disconnect();
        io = null;
        start();
      }
    }, { threshold: 0 });
    io.observe(el);
  }

  el.__encDestroy = destroy;
  return { el, replay, destroy };
}

/**
 * 给标题（h1/h2）加 EncryptedText 效果。支持 <br> + <span> 这类分行/强调结构：
 * 每个文本段单独跑一次效果，外层标题保留原有语义（不改 role），只写 aria-label 为完整文本。
 */
export function encryptHeading(el, opts = {}) {
  if (!el) return [];
  const kids = Array.from(el.childNodes);
  const hasStructure = kids.some((n) => n.nodeType === 1 && n.tagName !== "BR");
  if (!hasStructure) {
    const text = el.textContent || "";
    const ctrl = encryptTextElement(el, text, { ...opts, keepRole: true });
    return ctrl ? [ctrl] : [];
  }
  const ctrls = [];
  const parts = [];
  kids.forEach((node) => {
    if (node.nodeType === 3) {
      if (!node.nodeValue || !node.nodeValue.trim()) return;
      const text = node.nodeValue;
      const seg = document.createElement("span");
      seg.className = "enc-seg";
      node.parentNode.replaceChild(seg, node);
      parts.push(text.trim());
      const ctrl = encryptTextElement(seg, text, { ...opts, keepRole: true });
      if (ctrl) ctrls.push(ctrl);
    } else if (node.nodeType === 1 && node.tagName !== "BR") {
      const text = node.textContent || "";
      if (!text) return;
      parts.push(text.trim());
      const ctrl = encryptTextElement(node, text, { ...opts, keepRole: true });
      if (ctrl) ctrls.push(ctrl);
    }
  });
  if (parts.length) el.setAttribute("aria-label", parts.join(""));
  return ctrls;
}