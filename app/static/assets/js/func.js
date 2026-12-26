/* 配置块（func，56/64 字节）解析与修改 */
import { clamp } from "./catalog.js";

export function funcBytes(hex) {
  const clean = String(hex || "").replace(/[^0-9a-f]/gi, "");
  const out = new Uint8Array(64);
  for (let i = 0; i < Math.min(64, clean.length / 2); i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function toHex(bytes) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** K99 正常 func 块：64 字节 = 128 个十六进制字符，头部为 50 ?? aa bb。
 *  第 1 字节是系统模式（0/1 为 Windows 组，2/3 为 macOS 组），不是固定头。
 *  用于拒绝设备忙/半包/0x10 填充造成的坏帧，避免污染 state.funcRaw。 */
export function isValidFuncRaw(hex) {
  const clean = String(hex || "").replace(/[^0-9a-f]/gi, "").toLowerCase();
  return clean.length === 128 && clean.slice(0, 2) === "50" && clean.slice(4, 8) === "aabb";
}

export function parseFunc(hex) {
  const b = funcBytes(hex);
  const speedRaw = b[10] & 0x0f;
  const logoSpeedRaw = b[26] & 0x0f;
  return {
    macMode: b[1] ? 1 : 0,
    reportRate: b[4] & 0x0f,
    lockWin: !!(b[6] & 1),
    lockAltTab: !!(b[6] & 2),
    lockAltF4: !!(b[6] & 4),
    tachyon: !!(b[7] & 1),
    stable: !!(b[7] & 2),
    debounce: (b[7] >> 5) & 0x07,
    effect: b[8],
    brightness: b[9],
    speedRaw,
    speed: clamp(4 - speedRaw, 0, 4),
    direction: b[11],
    colorful: !!b[12],
    rgb: [b[14], b[15], b[16]],
    logoEffect: b[24],
    logoBrightness: b[25],
    logoSpeedRaw,
    logoSpeed: clamp(4 - logoSpeedRaw, 0, 4),
    logoDirection: b[23],
    logoColorful: !!b[27],
    logoRgb: [b[29], b[30], b[31]],
    dormancy: b[35],
    noSleep: !!b[36],
  };
}

export function patchFunc(hex, patch) {
  const b = funcBytes(hex);
  // 原厂简单 Win/Mac 切换写 0/2；写 1 会仍落在 Windows 组。
  if ("macMode" in patch) b[1] = patch.macMode ? 2 : 0;
  if ("reportRate" in patch) b[4] = (b[4] & 0xf0) | (Number(patch.reportRate) & 0x0f);
  if ("lockWin" in patch) b[6] = (b[6] & ~1) | (patch.lockWin ? 1 : 0);
  if ("lockAltTab" in patch) b[6] = (b[6] & ~2) | (patch.lockAltTab ? 2 : 0);
  if ("lockAltF4" in patch) b[6] = (b[6] & ~4) | (patch.lockAltF4 ? 4 : 0);
  if ("tachyon" in patch) b[7] = (b[7] & ~1) | (patch.tachyon ? 1 : 0);
  if ("stable" in patch) b[7] = (b[7] & ~2) | (patch.stable ? 2 : 0);
  if ("debounce" in patch) b[7] = (b[7] & 0x1f) | ((Number(patch.debounce) & 0x07) << 5);
  if ("effect" in patch) b[8] = Number(patch.effect) & 0xff;
  if ("brightness" in patch) b[9] = clamp(Number(patch.brightness), 0, 100);
  if ("speed" in patch) b[10] = (b[10] & 0xf0) | (clamp(4 - Number(patch.speed), 0, 4) & 0x0f);
  if ("speedRaw" in patch) b[10] = (b[10] & 0xf0) | (Number(patch.speedRaw) & 0x0f);
  if ("direction" in patch) b[11] = Number(patch.direction) & 0xff;
  if ("colorful" in patch) b[12] = patch.colorful ? 1 : 0;
  if ("rgb" in patch) {
    const [r, g, bl] = patch.rgb;
    b[14] = clamp(r, 0, 255); b[15] = clamp(g, 0, 255); b[16] = clamp(bl, 0, 255);
  }
  if ("logoEffect" in patch) b[24] = Number(patch.logoEffect) & 0xff;
  if ("logoBrightness" in patch) b[25] = clamp(Number(patch.logoBrightness), 0, 100);
  if ("logoSpeed" in patch) b[26] = (b[26] & 0xf0) | (clamp(4 - Number(patch.logoSpeed), 0, 4) & 0x0f);
  if ("logoDirection" in patch) b[23] = Number(patch.logoDirection) & 0xff;
  if ("logoColorful" in patch) b[27] = patch.logoColorful ? 1 : 0;
  if ("logoRgb" in patch) {
    const [r, g, bl] = patch.logoRgb;
    b[29] = clamp(r, 0, 255); b[30] = clamp(g, 0, 255); b[31] = clamp(bl, 0, 255);
  }
  if ("dormancy" in patch) b[35] = clamp(Number(patch.dormancy), 0, 255);
  if ("noSleep" in patch) b[36] = patch.noSleep ? 1 : 0;
  return toHex(b);
}
