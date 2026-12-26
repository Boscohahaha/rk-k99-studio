/* 图标、HID 键值目录、格式化工具 */

export const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 13.5h.01M18 13.5h.01M9 16h6"/>',
  sparkles: '<path d="M12 3l1.7 4.6L18 9.3l-4.3 1.7L12 15.6l-1.7-4.6L6 9.3l4.3-1.7L12 3z"/><path d="M19 14l.9 2.4L22 17l-2.1.6L19 20l-.9-2.4L16 17l2.1-.6L19 14z"/><path d="M5 15l.7 1.9L8 17.5l-2.3.7L5 20l-.7-1.8L2 17.5l2.3-.6L5 15z"/>',
  gauge: '<path d="M12 14l4-4"/><path d="M3.5 17a9 9 0 1 1 17 0"/><circle cx="12" cy="14" r="1.4"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 12l9 5 9-5"/><path d="M3 16l9 5 9-5"/>',
  activity: '<path d="M3 12h4l2.5-7 5 14 2.5-7H21"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4V4z"/>',
  save: '<path d="M5 3h11l3 3v15H5z"/><path d="M8 3v6h8V3"/><path d="M8 21v-7h8v7"/>',
  chevronDown: '<path d="M6 9l6 6 6-6"/>',
  chevronRight: '<path d="M9 6l6 6-6 6"/>',
  upload: '<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 20h16"/>',
  download: '<path d="M12 4v12"/><path d="M7 11l5 5 5-5"/><path d="M4 20h16"/>',
  check: '<path d="M4 12l5 5L20 6"/>',
  x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
  play: '<path d="M7 4l12 8-12 8V4z"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 14h10l1-14"/><path d="M10 11v6M14 11v6"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  folder: '<path d="M3 6h6l2 2h10v12H3V6z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z"/><path d="M9 12l2 2 4-4"/>',
  mouse: '<rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 6v4"/>',
  music: '<path d="M9 18V5l10-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="16" cy="16" r="3"/>',
  zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>',
  arrowRight: '<path d="M4 12h16"/><path d="M14 6l6 6-6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
  monitor: '<rect x="2.5" y="3.5" width="19" height="13.5" rx="2"/><path d="M8 21h8M12 17v4"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.5-2.8 1.8 1.8 0 0 1 1.5-2.8H18a3 3 0 0 0 3-3A9 9 0 0 0 12 3z"/><circle cx="7.5" cy="11" r="1" fill="currentColor" stroke="none"/><circle cx="10" cy="7.2" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="7.5" r="1" fill="currentColor" stroke="none"/>',
  battery: '<rect x="2" y="7" width="17" height="10" rx="2"/><path d="M22 10v4"/><path d="M5 10v4h6v-4z" fill="currentColor" stroke="none"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 1 0-5.7-5.7L11 7"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 1 0 5.7 5.7L13 17"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.6 2.6-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21h-3.6v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1L5 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H4v-3.6h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9L5.2 7.4 7.8 4.8l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5V3.5h3.6v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1L20 7.4l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.7 1z"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3.5 9h17M3.5 15h17"/><path d="M12 3c2.2 2.5 3.3 5.5 3.3 9s-1.1 6.5-3.3 9c-2.2-2.5-3.3-5.5-3.3-9S9.8 5.5 12 3z"/>',
  key: '<circle cx="8" cy="12" r="4"/><path d="M12 12h9"/><path d="M17 12v4"/><path d="M20 12v3"/>',
  alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 9v5"/><path d="M12 17h.01"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 13h6M9 17h6"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 13v6H5V6h6"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/><path d="M9 20v-6h6v6"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2"/><rect x="10" y="10" width="4" height="4" rx="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  wand: '<path d="M4 20l10-10"/><path d="M14 10l2-2"/><path d="M16 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2z"/><path d="M19 13l.7 1.3 1.3.7-1.3.7L19 17l-.7-1.3L17 15l1.3-.7L19 13z"/>',
  reset: '<path d="M4 4v6h6"/><path d="M4.5 10a8 8 0 1 1 1.3 6.5"/>',
  power: '<path d="M12 3v9"/><path d="M6.5 6.5a8 8 0 1 0 11 0"/>',
  drive: '<rect x="3" y="5" width="18" height="6" rx="1.5"/><rect x="3" y="13" width="18" height="6" rx="1.5"/><path d="M7 8h.01M7 16h.01"/><path d="M17 8h1M17 16h1"/>',
  dot: '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>',
  bolt: '<path d="M11 2L5 13h5l-1 9 8-12h-6l1-8z"/>',
  columns: '<rect x="3" y="4" width="7" height="16" rx="1.5"/><rect x="14" y="4" width="7" height="16" rx="1.5"/>',
};

export function icon(name, cls = "") {
  const body = ICONS[name] || ICONS.dot;
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/* ---------------- HID ---------------- */
export const MODIFIERS = [
  { bit: 1, name: "左 Ctrl", short: "LCtrl" },
  { bit: 2, name: "左 Shift", short: "LShift" },
  { bit: 4, name: "左 Alt", short: "LAlt" },
  { bit: 8, name: "左 Win", short: "LWin" },
  { bit: 16, name: "右 Ctrl", short: "RCtrl" },
  { bit: 32, name: "右 Shift", short: "RShift" },
  { bit: 64, name: "右 Alt", short: "RAlt" },
  { bit: 128, name: "右 Win", short: "RWin" },
];

const kb = (name, code, short) => ({ name, short: short || name, tuple: { type: 16, code1: 0, code2: code } });
const media = (name, code, short) => ({ name, short: short || name, tuple: { type: 48, code1: code, code2: 0 } });
const mouse = (name, code, short) => ({ name, short: short || name, tuple: { type: 32, code1: code, code2: 0 } });

export const KEYBOARD_BASE = [
  kb("Esc", 41), kb("Tab", 43), kb("Caps Lock", 57, "Caps"), kb("Space", 44, "空格"),
  kb("Enter", 40, "回车"), kb("Backspace", 42, "退格"), kb("Delete", 76, "Del"),
  kb("Insert", 73, "Ins"), kb("Home", 74), kb("End", 77), kb("Page Up", 75, "PgUp"), kb("Page Down", 78, "PgDn"),
  kb("↑", 82), kb("↓", 81), kb("←", 80), kb("→", 79),
  kb("Print Screen", 70, "PrtSc"), kb("Scroll Lock", 71, "ScrLk"), kb("Pause", 72),
  kb("Application", 101, "Menu"),
];

export const LETTER_KEYS = Array.from({ length: 26 }, (_, i) => kb(String.fromCharCode(65 + i), 4 + i));
export const DIGIT_KEYS = [
  kb("1", 30), kb("2", 31), kb("3", 32), kb("4", 33), kb("5", 34),
  kb("6", 35), kb("7", 36), kb("8", 37), kb("9", 38), kb("0", 39),
  kb("-", 45), kb("=", 46), kb("[", 47), kb("]", 48), kb("\\", 49),
  kb(";", 51), kb("'", 52), kb("`", 53), kb(",", 54), kb(".", 55), kb("/", 56),
];
export const FUNCTION_KEYS = Array.from({ length: 12 }, (_, i) => kb(`F${i + 1}`, 58 + i));
export const NUMPAD_KEYS = [
  kb("Num Lock", 83, "NumLk"), kb("Num /", 84), kb("Num *", 85), kb("Num -", 86), kb("Num +", 87),
  kb("Num Enter", 88, "Num↵"), kb("Num 1", 89), kb("Num 2", 90), kb("Num 3", 91), kb("Num 4", 92),
  kb("Num 5", 93), kb("Num 6", 94), kb("Num 7", 95), kb("Num 8", 96), kb("Num 9", 97), kb("Num 0", 98), kb("Num .", 99),
];

export const MEDIA_KEYS = [
  media("上一曲", 182), media("播放 / 暂停", 205, "播放"), media("下一曲", 181),
  media("停止", 183), media("音量 +", 233, "音量+"), media("音量 -", 234, "音量-"), media("静音", 226),
  media("快进", 179), media("快退", 180), media("录音", 178),
  media("计算器", 402), media("邮件", 394), media("浏览器", 406), media("主页", 545),
  media("搜索", 547), media("后退", 548), media("前进", 549), media("刷新网页", 551), media("收藏夹", 554),
  media("亮度 +", 111, "亮度+"), media("亮度 -", 112, "亮度-"), media("弹出光驱", 184),
];

export const MOUSE_KEYS = [
  mouse("鼠标左键", 1), mouse("鼠标右键", 2), mouse("鼠标中键", 4),
  mouse("鼠标前进", 8), mouse("鼠标后退", 16),
  { name: "滚轮向上", short: "滚轮↑", tuple: { type: 33, code1: 0, code2: 1 } },
  { name: "滚轮向下", short: "滚轮↓", tuple: { type: 33, code1: 0, code2: 255 } },
];

export const MODIFIER_KEYS = MODIFIERS.map((m) => ({
  name: m.name, short: m.short, tuple: { type: 16, code1: m.bit, code2: 0 },
}));

export const SPECIAL_KEYS = [
  { name: "Fn 功能键", short: "Fn", tuple: { type: 240, code1: 255, code2: 1 } },
  { name: "无功能（禁用）", short: "禁用", tuple: { type: 0, code1: 0, code2: 0 } },
];

export const KEY_GROUPS = [
  { id: "common", name: "常用", keys: [...KEYBOARD_BASE, ...MODIFIER_KEYS] },
  { id: "letters", name: "字母", keys: LETTER_KEYS },
  { id: "digits", name: "数字符号", keys: DIGIT_KEYS },
  { id: "function", name: "功能键", keys: FUNCTION_KEYS },
  { id: "numpad", name: "小键盘", keys: NUMPAD_KEYS },
  { id: "media", name: "多媒体", keys: MEDIA_KEYS },
  { id: "mouse", name: "鼠标", keys: MOUSE_KEYS },
  { id: "special", name: "特殊", keys: SPECIAL_KEYS },
];

const USAGE_NAMES = new Map();
for (const g of KEY_GROUPS) {
  for (const item of g.keys) {
    const t = item.tuple;
    if (t.type === 16 && t.code1 === 0) USAGE_NAMES.set(t.code2, item.name);
    if (t.type === 48) USAGE_NAMES.set(`c${t.code1}`, item.name);
  }
}

export function keyDisplay(tuple) {
  if (!tuple) return "未设置";
  const { type, code1, code2 } = tuple;
  if (type === 0 && !code1 && !code2) return "无功能";
  if (type === 16) {
    if (code1) {
      const parts = MODIFIERS.filter((m) => code1 & m.bit).map((m) => m.short);
      if (code2) parts.push(USAGE_NAMES.get(code2) || `代码 ${code2}`);
      return parts.join(" + ") || "未设置";
    }
    if (!code2) return "无功能";
    return USAGE_NAMES.get(code2) || `HID ${code2}`;
  }
  if (type === 48) return USAGE_NAMES.get(`c${code1}`) || `多媒体 ${code1}`;
  if (type === 32) return MOUSE_KEYS.find((m) => m.tuple.code1 === code1)?.name || `鼠标 ${code1}`;
  if (type === 33) return code2 === 255 ? "滚轮向下" : "滚轮向上";
  if (type === 1 && code1 === 193) return "Fn";
  if (type === 112) return `宏 M${Number(code1) + 1}`;
  if (type === 1) return `特殊 0x${code1.toString(16).toUpperCase()}`;
  if (type === 240) return "Fn";
  return `类型 ${type}`;
}

export function keyShort(tuple) {
  const full = keyDisplay(tuple);
  return full.length > 7 ? full.slice(0, 7) : full;
}

/* 原厂 K97（RK K99 / K99 2.4G，Gcome 协议）布局 JSON 的 lighting.effect 表，
   共 26 项（0..24 + 255）。来源：原厂 Web 驱动内置 data/keyboardLayout/K97.json
   （docs/2.2-K97官方灯效表.json）。
   关键纠正：
   - 旧 16 项 (Qft) 属于另一台北鹰协议 RK-K99，不是本机的 Gcome K99；
   - value 0 =「预设」（逐键自定义颜色所在模式），255 =「关灯」；
   - 能力字段 brightness/speed/direction/color/palette 逐项照抄官方表；
   - internal = 原厂 K97 lighting 的 name 字段，仅作数据溯源保留。该字段与官方显示名
     多处冲突（8 喷泉 = "Galaxy"、9 银河 = "Colorful fountain"、14 常亮涟漪 =
     "Gluttonous snake"、15 单点 = "Light by press"、17 钢琴 = "Glowing fish"…），
     而原厂英文语言包实际是 Fountain/Galaxy/Always On Ripples/Single Point/Piano，
     所以界面文案与预览语义一律以 lang 字段的显示名为准，不在卡片上展示 internal。 */
export const EFFECTS = [
  { id: 0, cls: "fx-preset", internal: "custom", motion: "逐键颜色静态显示（未上色键熄灭）", desc: "原厂「预设」：逐键自定义颜色在此模式生效", brightness: true, speed: false, direction: false, color: true, palette: false,
    names: { "zh-CN": "预设", "zh-TW": "預設", ja: "プリセット", en: "Preset" } },
  { id: 1, cls: "fx-spectrum", internal: "Spectrum", motion: "整片色相循环", desc: "全键光谱色相循环", brightness: true, speed: true, direction: false, color: false, palette: false,
    names: { "zh-CN": "光谱", "zh-TW": "光譜", ja: "スペクトル", en: "Spectrum" } },
  { id: 2, cls: "fx-stairs", internal: "Heart-shaped", motion: "阶梯式明暗分层", desc: "阶梯层级亮度渐变", brightness: true, speed: false, direction: false, color: true, palette: true,
    names: { "zh-CN": "阶梯", "zh-TW": "階梯", ja: "階段", en: "Stairs" } },
  { id: 3, cls: "fx-static", internal: "Always light", motion: "整片常亮（混色=多彩，关=单色）", desc: "固定常亮；混色开为多色，关闭为单色", brightness: true, speed: false, direction: false, color: true, palette: true,
    names: { "zh-CN": "静态", "zh-TW": "靜態", ja: "常時点灯", en: "Static" } },
  { id: 4, cls: "fx-breathe", internal: "Breath", motion: "整片明暗呼吸（支持混色）", desc: "整片亮度缓慢呼吸；混色开为多彩呼吸", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "呼吸", "zh-TW": "呼吸", ja: "ブリージング", en: "Breathing" } },
  { id: 5, cls: "fx-flowers", internal: "custom", motion: "随机绽放多彩光点", desc: "百花：随机键位闪烁多彩", brightness: true, speed: true, direction: false, color: false, palette: false,
    names: { "zh-CN": "百花", "zh-TW": "百花", ja: "フローラル", en: "Hundred Flowers" } },
  { id: 6, cls: "fx-wave", internal: "Center surfing", motion: "横向波浪流动", desc: "波浪左右推进（可设向左/向右）", brightness: true, speed: true, direction: "row", color: true, palette: true,
    names: { "zh-CN": "波浪", "zh-TW": "波浪", ja: "ウェーブ", en: "Waves" } },
  { id: 7, cls: "fx-wave-v", internal: "Wave spectrum", motion: "纵向波浪流动", desc: "上下波浪（可设向上/向下）", brightness: true, speed: true, direction: "col", color: true, palette: true,
    names: { "zh-CN": "上下波浪", "zh-TW": "上下波浪", ja: "上下ウェーブ", en: "Up and Down Waves" } },
  { id: 8, cls: "fx-fountain", internal: "Galaxy", motion: "从中心向外喷涌", desc: "喷泉（可设向内/向外）", brightness: true, speed: true, direction: "wit", color: true, palette: true,
    names: { "zh-CN": "喷泉", "zh-TW": "噴泉", ja: "噴水", en: "Fountain" } },
  { id: 9, cls: "fx-galaxy", internal: "Colorful fountain", motion: "旋涡星带绕中心转动（支持混色）", desc: "银河：星带旋转流动；混色开为多彩，关为单色星带", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "银河", "zh-TW": "銀河", ja: "銀河", en: "Galaxy" } },
  { id: 10, cls: "fx-rotate", internal: "Rotate marquee", motion: "色带沿纵向旋转推进（向下/向上）", desc: "旋转：色带沿列方向旋转推进（可设向下/向上）", brightness: true, speed: true, direction: "col", color: true, palette: true,
    names: { "zh-CN": "旋转", "zh-TW": "旋轉", ja: "回転", en: "Rotation" } },
  { id: 11, cls: "fx-tide", internal: "Surfing cross", motion: "色彩潮汐来回涌动", desc: "潮汐：色带缓慢来回", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "潮汐", "zh-TW": "潮汐", ja: "タイド", en: "Tide" } },
  { id: 12, cls: "fx-ocean", internal: "Surfing right", motion: "多层海浪连续推进", desc: "海浪：多层波纹推进", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "海浪", "zh-TW": "海浪", ja: "オーシャンウェーブ", en: "Ocean Waves" } },
  { id: 13, cls: "fx-ripple", internal: "Ripple", motion: "光波由中心向外扩散", desc: "涟漪：光圈向外扩散", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "涟漪", "zh-TW": "漣漪", ja: "波紋", en: "Ripples" } },
  { id: 14, cls: "fx-ripple-on", internal: "Gluttonous snake", motion: "常亮底色上持续扩散", desc: "常亮涟漪：底色不灭，光波持续扩散", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "常亮涟漪", "zh-TW": "常亮漣漪", ja: "常時点灯波紋", en: "Always On Ripples" } },
  { id: 15, cls: "fx-single", internal: "Light by press", motion: "单个亮点沿键盘外圈环行", desc: "单点：一个亮点沿键位外圈绕行", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "单点", "zh-TW": "單點", ja: "単一点", en: "Single Point" } },
  { id: 16, cls: "fx-grid", internal: "Laser key", motion: "宫格分组逐块点亮", desc: "宫格：3×2 宫格分组逐块点亮", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "宫格", "zh-TW": "網格", ja: "グリッド", en: "Grid" } },
  { id: 17, cls: "fx-piano", internal: "Glowing fish", motion: "琴键逐列点亮并留余辉", desc: "钢琴：列依次点亮、余辉渐灭", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "钢琴", "zh-TW": "鋼琴", ja: "ピアノ", en: "Piano" } },
  { id: 18, cls: "fx-stream", internal: "custom", motion: "光带斜向流动", desc: "流光：光带沿键盘流动", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "流光", "zh-TW": "流光", ja: "流れる光", en: "Flowing Light" } },
  { id: 19, cls: "fx-rain", internal: "Raindrop", motion: "光点随机自上落下", desc: "落雨：光点自上而下落", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "落雨", "zh-TW": "落雨", ja: "雨滴", en: "Raindrops" } },
  { id: 20, cls: "fx-stars", internal: "Snake marquee middle", motion: "星点明灭闪烁", desc: "星光：随机星点闪烁", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "星光", "zh-TW": "星光", ja: "スターライト", en: "Starlight" } },
  { id: 21, cls: "fx-fireworks", internal: "None", motion: "随机爆发放射光芒", desc: "烟花：随机爆发放射", brightness: true, speed: true, direction: true, color: true, palette: true,
    names: { "zh-CN": "烟花", "zh-TW": "煙火", ja: "花火", en: "Fireworks" } },
  { id: 22, cls: "fx-waveband", internal: "custom", motion: "多条彩色波带推进", desc: "波带：多色波带并排推进", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "波带", "zh-TW": "波帶", ja: "ウェーブバンド", en: "Waveband" } },
  { id: 23, cls: "fx-preset2", internal: "custom", motion: "机载预设 2（静态）", desc: "原厂机载预设 2", brightness: true, speed: false, direction: false, color: false, palette: false,
    names: { "zh-CN": "预设2", "zh-TW": "預設2", ja: "プリセット 2", en: "Preset 2" } },
  { id: 24, cls: "fx-preset3", internal: "custom", motion: "机载预设 3（静态）", desc: "原厂机载预设 3", brightness: true, speed: false, direction: false, color: false, palette: false,
    names: { "zh-CN": "预设3", "zh-TW": "預設3", ja: "プリセット 3", en: "Preset 3" } },
  { id: 255, cls: "fx-off", internal: "Turn off the lights", motion: "所有背光熄灭", desc: "关闭键盘主灯（原厂值 255）", brightness: false, speed: false, direction: false, color: false, palette: false,
    names: { "zh-CN": "关灯", "zh-TW": "關燈", ja: "消灯", en: "Lights Off" } },
];

/* 灯箱（sideEffect）12 项：原厂 K97 layout 的 lighting.sideEffect 与语言包 menu_21..32。
   数值顺序：0 常亮、1 呼吸、2 霓虹、3 随波逐流、4 单向跑马、5 左右扫描、
   6 闪烁、7 双区明灭、8 流光溢彩、9 涟漪、10 常亮涟漪、11 关闭灯光。 */
export const LOGO_EFFECTS = [
  { id: 0, cls: "logo-fixed", internal: "Constant Mode", motion: "整条灯箱常亮（混色=彩虹常亮）", desc: "常亮模式", brightness: true, speed: false, direction: false, color: true, palette: false,
    names: { "zh-CN": "常亮模式", "zh-TW": "常亮模式", ja: "通常点灯モード", en: "Constant Mode" } },
  { id: 1, cls: "logo-breathe", internal: "Breathing Mode", motion: "整条明暗呼吸", desc: "呼吸模式", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "呼吸模式", "zh-TW": "呼吸模式", ja: "呼吸モード", en: "Breathing Mode" } },
  { id: 2, cls: "logo-neon", internal: "Neon Mode", motion: "霓虹循环流动（关混色=单色流动）", desc: "霓虹模式", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "霓虹模式", "zh-TW": "霓虹模式", ja: "ネオンモード", en: "Neon Mode" } },
  { id: 3, cls: "logo-wave", internal: "Wave Mode", motion: "光波沿灯带推进", desc: "随波逐流（可设向左/向右）", brightness: true, speed: true, direction: "row", color: true, palette: true,
    names: { "zh-CN": "随波逐流", "zh-TW": "隨波逐流", ja: "波に乗る", en: "Wave Mode" } },
  { id: 4, cls: "logo-chase", internal: "One-way Running", motion: "单个亮点单向跑马", desc: "单向跑马（可设向左/向右）", brightness: true, speed: true, direction: "row", color: true, palette: true,
    names: { "zh-CN": "单向跑马", "zh-TW": "單向跑馬", ja: "単方向走馬灯", en: "One-way Running" } },
  { id: 5, cls: "logo-scan", internal: "Left and Right Scan", motion: "亮点固定左右往返扫描", desc: "左右扫描（固定扫描，无方向参数）", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "左右扫描", "zh-TW": "左右掃描", ja: "左右スキャン", en: "Left and Right Scan" } },
  { id: 6, cls: "logo-blink", internal: "Flashing Mode", motion: "整条灯带同步闪烁（混色=彩虹闪烁）", desc: "闪烁模式", brightness: true, speed: true, direction: false, color: true, palette: false,
    names: { "zh-CN": "闪烁模式", "zh-TW": "閃爍模式", ja: "点滅モード", en: "Flashing Mode" } },
  { id: 7, cls: "logo-dual", internal: "Double Zone Blinking", motion: "灯带左右两区交替明灭", desc: "双区明灭", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "双区明灭", "zh-TW": "雙區明滅", ja: "双区点滅", en: "Double Zone Blinking" } },
  { id: 8, cls: "logo-stream", internal: "Flow of Light", motion: "多色流光沿灯带溢彩流动", desc: "流光溢彩（可设向左/向右）", brightness: true, speed: true, direction: "row", color: true, palette: true,
    names: { "zh-CN": "流光溢彩", "zh-TW": "流光溢彩", ja: "流れる光の華麗さ", en: "Flow of Light" } },
  { id: 9, cls: "logo-ripple", internal: "Ripple", motion: "光波从中心向两侧扩散", desc: "涟漪", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "涟漪", "zh-TW": "漣漪", ja: "さざ波", en: "Ripple" } },
  { id: 10, cls: "logo-ripple-on", internal: "Always On Ripple", motion: "常亮底色上光波持续扩散", desc: "常亮涟漪", brightness: true, speed: true, direction: false, color: true, palette: true,
    names: { "zh-CN": "常亮涟漪", "zh-TW": "常亮漣漪", ja: "常時点灯さざ波", en: "Always On Ripple" } },
  { id: 11, cls: "logo-off", internal: "Turn Off Light", motion: "灯箱完全熄灭", desc: "关闭灯光", brightness: false, speed: false, direction: false, color: false, palette: false,
    names: { "zh-CN": "关闭灯光", "zh-TW": "關閉燈光", ja: "ライトを消す", en: "Turn Off Light" } },
];

function langName(names, id) {
  return names[id] || names["zh-CN"] || "";
}

export function effectById(id) {
  const n = Number(id);
  const e = EFFECTS.find((x) => x.id === n);
  if (e) return e;
  return { id: n, name: `未识别灯效 ${n}`, names: { "zh-CN": `未识别灯效 ${n}` }, cls: "fx-off", motion: "K97 官方灯效表未包含", desc: "该值不在 K97 lighting.effect 中", brightness: false, speed: false, direction: false, color: false, palette: false };
}

export function logoEffectById(id) {
  const n = Number(id);
  const e = LOGO_EFFECTS.find((x) => x.id === n);
  if (e) return e;
  return { id: n, name: `未识别灯箱模式 ${n}`, names: { "zh-CN": `未识别灯箱模式 ${n}` }, cls: "logo-off", motion: "K97 官方灯箱表未包含", desc: "该值不在 K97 lighting.sideEffect 中", brightness: false, speed: false, direction: false, color: false, palette: false };
}

/** 当前界面语言下的官方灯效名（四语言来自原厂语言包）。 */
export function fxName(e, lang) {
  if (!e) return "";
  return langName(e.names || {}, lang || "zh-CN") || e.name || "";
}

/** 原厂方向控件取值（与原厂 Gcome 灯光页一致）：
 *  row: 1=向左 0=向右；col: 0=向下 1=向上（原厂 col 模板先列 0=向下 再列 1=向上）；
 *  wit: 1=向内 0=向外。 */
const DIRECTION_LABELS = {
  row: [
    { value: 1, "zh-CN": "向左", "zh-TW": "向左", ja: "左へ", en: "Left" },
    { value: 0, "zh-CN": "向右", "zh-TW": "向右", ja: "右へ", en: "Right" },
  ],
  col: [
    { value: 0, "zh-CN": "向下", "zh-TW": "向下", ja: "下へ", en: "Down" },
    { value: 1, "zh-CN": "向上", "zh-TW": "向上", ja: "上へ", en: "Up" },
  ],
  wit: [
    { value: 1, "zh-CN": "向内", "zh-TW": "向內", ja: "内側へ", en: "Inward" },
    { value: 0, "zh-CN": "向外", "zh-TW": "向外", ja: "外側へ", en: "Outward" },
  ],
};

export function directionOptions(direction, lang = "zh-CN") {
  const list = DIRECTION_LABELS[String(direction)] || [];
  return list.map((o) => ({ value: o.value, label: o[lang] || o["zh-CN"] }));
}

export function isStaticEffect(id, kind = "keyboard") {
  const e = kind === "logo" ? logoEffectById(id) : effectById(id);
  return e.speed === false;
}

/** 原厂 Gcome 灯光页「混色」开关是否可用。
 *  原厂模板：`l = effect.mixing === false ? false : (!!palette || (!!color && lightTable !== "light"))`
 *  （设备级 disableAuxConstantMixing 只有 R99 有，K99 没有该字段，不参与判断）
 *  → 键盘灯页只看 palette；灯箱页 palette 或 color 任一为真即可。
 *  依据：原厂 web 驱动 gcome-light 组件 light-controls 模板 + K97 lighting 原始对象。 */
export function mixingAllowed(e, kind = "keyboard") {
  if (!e || e.mixing === false) return false;
  if (e.palette) return true;
  return kind !== "keyboard" && !!e.color;
}

export const COLOR_SWATCHES = ["#ff3b30", "#ff8a2b", "#ffd60a", "#34c759", "#32d4c8", "#2f9bff", "#ffffff", "#b06bff", "#ff5fa2"];

/* 原厂 Gcome 性能设置（setfun）回报率枚举：
   1 = 8000Hz、2 = 4000Hz、3 = 2000Hz、4 = 1000Hz（func[4] 低 4 位）。
   桌面原厂语言包 2052.lan/1033.lan：80=8000Hz / 81=4000Hz / 82=2000Hz / 83=1000Hz。
   原厂全部资料中没有 5000Hz 档位。 */
export const RATE_OPTIONS = [
  { value: 1, label: "8000 Hz", desc: "原厂最高档 · 疾速响应" },
  { value: 2, label: "4000 Hz", desc: "高回报率 · 电竞档" },
  { value: 3, label: "2000 Hz", desc: "均衡档" },
  { value: 4, label: "1000 Hz", desc: "省电档 · 续航优先" },
];

export const DORMANCY_OPTIONS = [
  { value: 0, label: "不休眠" }, { value: 1, label: "1 分钟" }, { value: 2, label: "2 分钟" },
  { value: 5, label: "5 分钟" }, { value: 10, label: "10 分钟" }, { value: 15, label: "15 分钟" },
  { value: 30, label: "30 分钟" }, { value: 60, label: "60 分钟" },
];

export function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

export function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }

export function equalTuple(a, b) {
  if (!a || !b) return (!a || a.type === 0) && (!b || b.type === 0);
  return a.type === b.type && a.code1 === b.code1 && a.code2 === b.code2;
}

export function formatTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatRelative(iso) {
  if (!iso) return "";
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return "";
  const diff = Date.now() - d;
  if (diff < 60e3) return "刚刚";
  if (diff < 3600e3) return `${Math.floor(diff / 60e3)} 分钟前`;
  if (diff < 86400e3) return `${Math.floor(diff / 3600e3)} 小时前`;
  if (diff < 7 * 86400e3) return `${Math.floor(diff / 86400e3)} 天前`;
  return formatTime(iso).slice(0, 10);
}

export function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export function todayStamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map((v) => clamp(Number(v) || 0, 0, 255).toString(16).padStart(2, "0")).join("");
}

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function layerName(layer) {
  return { 0: "基础层", 1: "Fn 层", 2: "Fn2 层", 3: "Fn3 层" }[layer] || `层 ${layer}`;
}
