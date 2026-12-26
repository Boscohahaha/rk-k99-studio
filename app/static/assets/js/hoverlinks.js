/* 首页「悬浮图片链接」交互（原生实现，无第三方依赖）。
 *
 * 行为依据（2026-12-26 取自 ui.aceternity.com/interactions/hover-image-links 的公开描述）：
 *   竖排链接列表；悬停某一条时出现对应图片，图片跟随指针、带弹簧拖尾、并随移动速度倾斜；
 *   原生元素、键盘可用、系统要求减少动效时降级。
 * 该组件源码为付费内容，这里不复制、不引用其代码；弹簧与倾斜参数为自定值。
 *
 * 预览图来自本软件各页面的真实截图（tools/capture-previews.mjs 生成），按当前主题选 light / dark。
 * 只负责展示，不读写键盘配置。
 */

const SPRING_STIFFNESS = 0.18;   // 每 16.67ms 向目标点靠拢的比例
const SPRING_DAMPING = 0.72;     // 每 16.67ms 保留的速度比例（越小停得越快）
const TILT_PER_SPEED = 0.55;     // 每 px/帧 的倾斜角度（度）
const TILT_MAX = 13;             // 倾斜上限（度）
const TILT_SMOOTH = 0.18;        // 倾斜角平滑系数
const FOLLOW_MS = 1100;          // 指针静止多久后关闭倾斜与弹簧拖尾

export function previewUrl(page, theme) {
  return `assets/img/preview-${page}-${theme === "dark" ? "dark" : "light"}.jpg`;
}

export function mountHoverLinks(list) {
  if (!list) return null;
  const links = Array.from(list.querySelectorAll(".hover-link"));
  if (!links.length) return null;

  const reduceMq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  const preview = document.createElement("div");
  preview.className = "hover-preview";
  preview.setAttribute("aria-hidden", "true");
  const img = document.createElement("img");
  img.alt = "";
  img.draggable = false;
  preview.appendChild(img);
  document.body.appendChild(preview);

  let active = -1;        // 当前高亮的链接下标
  let visible = false;
  let mode = "pointer";   // pointer | focus
  let tx = 0, ty = 0;     // 目标位置（左上角）
  let cx = 0, cy = 0;     // 当前渲染位置（左上角）
  let vx = 0, vy = 0;     // 当前速度（px/帧）
  let tilt = 0;           // 当前倾斜角
  let pw = 320, ph = 227;
  let raf = 0;
  let lastTs = 0;
  let lastMove = 0;
  let broken = new Set(); // 加载失败过的图片地址，避免反复尝试

  const reduced = () => !!(reduceMq && reduceMq.matches);
  const theme = () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function measure() {
    const r = preview.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) { pw = r.width; ph = r.height; }
  }

  function placeTarget(x, y) {
    // 指针落在预览左侧外 24px、垂直居中：浮层跟随指针，但不挡住正在悬停的那一行文字
    tx = clamp(x + 24, 8, Math.max(8, window.innerWidth - pw - 8));
    ty = clamp(y - ph / 2, 8, Math.max(8, window.innerHeight - ph - 8));
  }

  function show(i) {
    if (i < 0 || i >= links.length) return;
    const link = links[i];
    const page = link.dataset.preview || link.dataset.page || "";
    const url = previewUrl(page, theme());
    if (broken.has(url)) { hide(); return; }
    if (active !== i || !visible) {
      active = i;
      if (img.getAttribute("src") !== url) img.src = url;
    }
    if (!visible) {
      visible = true;
      measure();
      if (mode === "pointer") { cx = tx; cy = ty; }
      preview.classList.add("show");
      loop();
    }
  }

  function hide() {
    if (!visible) return;
    visible = false;
    active = -1;
    preview.classList.remove("show");
  }

  img.addEventListener("load", () => { measure(); if (visible && mode === "pointer") placeTarget(lastX, lastY); });
  img.addEventListener("error", () => {
    const src = img.getAttribute("src") || "";
    if (src) broken.add(src);
    hide();
  });

  let lastX = 0, lastY = 0;
  function onPointerMove(e) {
    if (mode !== "pointer") return;
    lastX = e.clientX;
    lastY = e.clientY;
    lastMove = performance.now();
    placeTarget(lastX, lastY);
    loop();
  }

  function linkIndexFromEvent(e) {
    const el = e.target && e.target.closest ? e.target.closest(".hover-link") : null;
    return el ? links.indexOf(el) : -1;
  }

  function onPointerOver(e) {
    const i = linkIndexFromEvent(e);
    if (i < 0) return;
    mode = "pointer";
    lastX = e.clientX;
    lastY = e.clientY;
    lastMove = performance.now();
    placeTarget(lastX, lastY);
    show(i);
  }

  function onPointerLeave() {
    if (document.activeElement && list.contains(document.activeElement) && mode === "focus") return;
    hide();
  }

  function onFocusIn(e) {
    const i = linkIndexFromEvent(e);
    if (i < 0) return;
    mode = "focus";
    const r = links[i].getBoundingClientRect();
    // 键盘聚焦：把预览固定在链接右侧，不跟随鼠标
    tx = clamp(r.right + 18, 8, Math.max(8, window.innerWidth - pw - 8));
    ty = clamp(r.top + r.height / 2 - ph / 2, 8, Math.max(8, window.innerHeight - ph - 8));
    cx = tx; cy = ty; vx = 0; vy = 0; tilt = 0;
    show(i);
  }

  function onFocusOut() {
    if (mode === "focus") hide();
  }

  function onScrollOrResize() {
    if (mode === "focus" && active >= 0) { onFocusIn({ target: links[active] }); return; }
    if (mode === "pointer" && visible) {
      // 列表/页面滚动时元素会从指针底下滑走，按指针当前位置重新判断悬停项
      const el = document.elementFromPoint(lastX, lastY);
      const link = el && el.closest ? el.closest(".hover-link") : null;
      const i = link ? links.indexOf(link) : -1;
      if (i < 0) { hide(); return; }
      placeTarget(lastX, lastY);
      show(i);
      loop();
    }
  }

  function onReduceChange() { if (reduced()) { tilt = 0; vx = 0; vy = 0; } }

  function loop() {
    if (raf) return;
    lastTs = 0;
    raf = requestAnimationFrame(step);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  function step(ts) {
    raf = 0;
    if (!visible) return;
    const dt = lastTs ? Math.min(48, Math.max(8, ts - lastTs)) : 16.67;
    lastTs = ts;
    const k = dt / 16.67;

    if (reduced()) {
      cx = tx; cy = ty; vx = 0; vy = 0; tilt = 0;
    } else {
      // 位置：阻尼弹簧追随目标点（带拖尾）
      const stiff = 1 - Math.pow(1 - SPRING_STIFFNESS, k);
      const damp = Math.pow(SPRING_DAMPING, k);
      vx = (vx + (tx - cx) * stiff) * damp;
      vy = (vy + (ty - cy) * stiff) * damp;
      cx += vx * k;
      cy += vy * k;
      // 倾斜：随水平速度增大，静止一小会儿后回正
      const idle = performance.now() - lastMove > FOLLOW_MS || mode === "focus";
      const targetTilt = idle ? 0 : clamp(vx * TILT_PER_SPEED, -TILT_MAX, TILT_MAX);
      tilt += (targetTilt - tilt) * Math.min(1, TILT_SMOOTH * k);
      if (Math.abs(tilt) < 0.02) tilt = 0;
    }

    preview.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg)`;

    // 停稳后彻底停帧；下一次 pointermove / focus 会重新 loop()。隐藏页不占 CPU。
    const settled = Math.abs(tx - cx) < 0.2 && Math.abs(ty - cy) < 0.2 &&
      Math.abs(vx) < 0.05 && Math.abs(vy) < 0.05 && tilt === 0;
    if (visible && !settled) raf = requestAnimationFrame(step);
  }

  list.addEventListener("pointermove", onPointerMove);
  list.addEventListener("pointerover", onPointerOver);
  list.addEventListener("pointerleave", onPointerLeave);
  list.addEventListener("focusin", onFocusIn);
  list.addEventListener("focusout", onFocusOut);
  window.addEventListener("scroll", onScrollOrResize, true);
  window.addEventListener("resize", onScrollOrResize, true);
  if (reduceMq) {
    if (reduceMq.addEventListener) reduceMq.addEventListener("change", onReduceChange);
    else if (reduceMq.addListener) reduceMq.addListener(onReduceChange);
  }

  // 预热当前主题的预览图，避免第一次悬停闪烁
  const warmTheme = theme();
  links.forEach((link) => {
    const page = link.dataset.preview || link.dataset.page || "";
    const pre = new Image();
    pre.src = previewUrl(page, warmTheme);
  });

  return {
    destroy() {
      stop();
      list.removeEventListener("pointermove", onPointerMove);
      list.removeEventListener("pointerover", onPointerOver);
      list.removeEventListener("pointerleave", onPointerLeave);
      list.removeEventListener("focusin", onFocusIn);
      list.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize, true);
      if (reduceMq) {
        if (reduceMq.removeEventListener) reduceMq.removeEventListener("change", onReduceChange);
        else if (reduceMq.removeListener) reduceMq.removeListener(onReduceChange);
      }
      preview.remove();
    },
  };
}