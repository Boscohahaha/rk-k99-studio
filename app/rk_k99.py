"""
RK K99 (Gcome 协议) HID 通信库
仅依赖 hidapi，协议参考官方 Web 驱动，完全独立实现。
"""
from __future__ import annotations

import os
import sys
import time
import threading
from typing import Optional, Iterable

DEPS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "_deps")
if DEPS not in sys.path:
    sys.path.insert(0, DEPS)

import hid  # type: ignore

VID = 0x19F5
# 原厂 Web 驱动（Gcome 协议）K99 设备定义：
#   {name:"RK K99",  type:101, vendorId:6645, productId:40988(0xA01C), usagePage:1, usage:0, connectType:USB}
#   {name:"K99 2.4G", type:101, vendorId:6645, productId:36619(0x8F0B), usagePage:1, usage:0, connectType:Dongle}
# 35345(0x8A11) 是 "RK K99 Upgrader"（usagePage 65280），只在刷机模式出现，不是控制接口。
PID_DONGLE = 0x8F0B   # K99 2.4G（Dongle）
PID_WIRED = 0xA01C    # RK K99（USB 有线）

CONNECTION_WIRED = "wired"
CONNECTION_24G = "2.4g"
# 有线直连优先；有线口存在但本体无响应（例如仅插线充电）时回退到 2.4G。
DEVICE_CATALOG = {
    PID_WIRED: {"connection": CONNECTION_WIRED, "connection_label": "有线", "model": "RK K99", "rank": 0},
    PID_DONGLE: {"connection": CONNECTION_24G, "connection_label": "2.4G 无线", "model": "K99 2.4G", "rank": 1},
}


def normalize_connection(value: Optional[str]) -> Optional[str]:
    """把外部传入的连接方式归一为 wired / 2.4g（空值表示自动）。"""
    if not value:
        return None
    v = str(value).strip().lower()
    if v in ("wired", "usb", "cable", "有线"):
        return CONNECTION_WIRED
    if v in ("2.4g", "2.4", "24g", "dongle", "wireless", "无线"):
        return CONNECTION_24G
    return None

CMD_CONTROL = 0x55
HEADER_LEN = 8

# 子命令
SUB_GET_INFO = 3
SUB_GET_BASE = 4
SUB_GET_FUNC = 5
SUB_SET_FUNC = 6
SUB_GET_DEFAULT_MATRIX = 7
SUB_GET_MATRIX = 8
SUB_SET_MATRIX = 9
SUB_GET_KEY_COLORS = 10
SUB_SET_KEY_COLORS = 11
SUB_GET_MACRO = 12
SUB_SET_MACRO = 13
SUB_SET_CONFIG_MODE = 14
SUB_GET_KEY_TRIGGER = 160
SUB_SET_KEY_TRIGGER = 161
SUB_GET_DKS = 162
SUB_SET_DKS = 163
SUB_GET_MT = 164
SUB_SET_MT = 165
SUB_GET_TGL = 166
SUB_SET_TGL = 167
SUB_RESET = 238

# 原厂 K99 定义 multiProfile:false；Web 驱动连接逻辑为
# `device.multiProfile && (profileIndex = getBase().profileIndex)`，否则恒用 0。
PROFILE_COUNT = 1
LAYERS = 4  # Normal, FN1, FN2, Tap
KEY_COLOR_COUNT = 128
KEY_COLOR_BYTES = KEY_COLOR_COUNT * 3  # 384


class KeyboardError(Exception):
    pass


class KeyboardNotFound(KeyboardError):
    pass


class KeyboardDisconnected(KeyboardError):
    pass


class K99Device:
    def __init__(self):
        self.dev = None
        self.lock = threading.RLock()
        self.info = {}
        self.path = None
        self._last_io = 0.0

    # ---------- 设备发现 / 连接 ----------
    @staticmethod
    def enumerate_candidates() -> list[dict]:
        """枚举有线 / 2.4G 两种官方控制接口，标注连接类型并按有线优先排序。"""
        result = []
        for pid, meta in DEVICE_CATALOG.items():
            try:
                devices = hid.enumerate(VID, pid)
            except Exception:
                devices = []
            for d in devices:
                if d.get("usage_page") == 1 and d.get("usage") == 0:
                    item = dict(d)
                    item.update(meta)
                    item["product_id"] = pid
                    result.append(item)
        result.sort(key=lambda x: x.get("rank", 9))
        return result

    @classmethod
    def find(cls, timeout: float = 3.0, connection: Optional[str] = None) -> Optional[dict]:
        end = time.time() + timeout
        want = normalize_connection(connection)
        while True:
            cands = cls.enumerate_candidates()
            if want:
                cands = [c for c in cands if c.get("connection") == want]
            if cands:
                return cands[0]
            if time.time() >= end:
                return None
            time.sleep(0.2)

    def connect(self, timeout: float = 3.0, retries: int = 3, connection: Optional[str] = None) -> dict:
        """连接键盘。

        按官方设备表区分有线（PID 0xA01C「RK K99」）与 2.4G（PID 0x8F0B「K99 2.4G」）；
        默认自动：有线优先，逐个候选重试，一个候选无响应时回退到另一个。
        """
        with self.lock:
            self.close()
            want = normalize_connection(connection)
            deadline = time.time() + timeout
            cands: list[dict] = []
            while True:
                cands = self.enumerate_candidates()
                if want:
                    cands = [c for c in cands if c.get("connection") == want]
                if cands or time.time() >= deadline:
                    break
                time.sleep(0.2)
            if not cands:
                if want == CONNECTION_WIRED:
                    raise KeyboardNotFound("未找到有线 RK K99，请确认 USB 数据线已插入并切到有线模式")
                if want == CONNECTION_24G:
                    raise KeyboardNotFound("未找到 K99 2.4G，请确认 2.4G 接收器已插入")
                raise KeyboardNotFound("未找到 RK K99，请确认数据线或 2.4G 接收器已连接")
            last_err = None
            for info in cands:
                for _ in range(retries):
                    d = hid.device()
                    try:
                        d.open_path(info["path"])
                        d.set_nonblocking(0)
                        self.dev = d
                        self.path = info["path"]
                        info_try = {
                            "product": d.get_product_string() or info.get("model"),
                            "manufacturer": d.get_manufacturer_string(),
                            "serial": d.get_serial_number_string(),
                            "vendor_id": info.get("vendor_id"),
                            "product_id": info.get("product_id"),
                            "connection": info.get("connection"),
                            "connection_label": info.get("connection_label"),
                            "model": info.get("model"),
                        }
                        # 握手：读取设备信息
                        raw = self.get_info_raw()
                        info_try["firmware"] = raw.get("firmware")
                        info_try["rf"] = raw.get("rf")
                        info_try["build"] = raw.get("build")
                        self.info = info_try
                        self._last_io = time.time()
                        return self.info
                    except Exception as e:
                        last_err = e
                        try:
                            d.close()
                        except Exception:
                            pass
                        self.dev = None
                        self.path = None
                        self.info = {}
                        time.sleep(0.3)
            raise KeyboardError(f"连接键盘失败：{last_err}")

    def close(self):
        with self.lock:
            if self.dev is not None:
                try:
                    self.dev.close()
                except Exception:
                    pass
            self.dev = None
            self.path = None

    @property
    def connected(self) -> bool:
        return self.dev is not None

    # ---------- 底层收发 ----------
    def _xfer(self, cmd: int, args: Iterable[int], timeout: float = 0.6, retries: int = 3) -> bytes:
        if self.dev is None:
            raise KeyboardDisconnected("键盘未连接")
        payload = [CMD_CONTROL, cmd] + list(args)
        payload = (payload + [0] * 64)[:64]
        last = None
        for _ in range(retries):
            try:
                self.dev.write([0x00] + payload)
            except Exception as e:
                raise KeyboardDisconnected(f"写入失败：{e}") from e
            end = time.time() + timeout
            while time.time() < end:
                try:
                    r = self.dev.read(64, 30)
                except Exception as e:
                    raise KeyboardDisconnected(f"读取失败：{e}") from e
                if not r:
                    continue
                b = bytes(r)
                if b[0] in (0xA0, 0xA1, 0xA2, 0xA3):
                    continue
                if b[0] == 0xFA and b[1] == 0xFB and b[2] == 0x06 and b[3] == 0x00:
                    raise KeyboardDisconnected("键盘未与接收器连接，请检查接收器是否插入")
                if b[0] == 0xAA and b[1] == cmd:
                    self._last_io = time.time()
                    return b
                last = b
        raise KeyboardError(f"设备响应超时 (cmd=0x{cmd:02X})" + (f"，最后收到 {last[:4].hex()}" if last else ""))

    def _get_block(self, cmd: int, addr: int, length: int, timeout: float = 0.6) -> bytes:
        out = bytearray()
        n = addr
        end = addr + length
        while n < end:
            ln = min(end - n, 56)
            lo, hi = n & 255, (n >> 8) & 255
            checksum = (lo + hi + ln) & 255
            r = self._xfer(cmd, [0, checksum, ln, lo, hi], timeout=timeout)
            out += r[HEADER_LEN:HEADER_LEN + ln]
            n += 56
        return bytes(out)

    def _set_block(self, cmd: int, addr: int, data: bytes, timeout: float = 0.6) -> None:
        pos = 0
        while pos < len(data):
            chunk = data[pos:pos + 56]
            a = addr + pos
            lo, hi = a & 255, (a >> 8) & 255
            body = [len(chunk), lo, hi, 0] + list(chunk)
            checksum = sum(body) & 255
            self._xfer(cmd, [0, checksum] + body, timeout=timeout)
            pos += len(chunk)

    # ---------- 信息 / 配置 ----------
    def get_info_raw(self) -> dict:
        r = self._xfer(SUB_GET_INFO, [0, 32, 32])
        t = r[HEADER_LEN:]
        fw = (t[1] << 8) | t[0] if len(t) >= 2 else 0
        rf = (t[3] << 8) | t[2] if len(t) >= 4 else 0
        build = t[8:].split(b"\x00")[0].decode("ascii", "replace")
        return {"firmware": f"{fw >> 8}.{fw & 255:02d}", "fw_raw": fw,
                "rf": f"{rf >> 8}.{rf & 255:02d}", "rf_raw": rf, "build": build}

    def get_base(self) -> bytes:
        r = self._xfer(SUB_GET_BASE, [0, 32, 32])
        return r

    def get_func(self, profile: int = 0, timeout: float = 0.6) -> bytes:
        return self._get_block(SUB_GET_FUNC, 64 * profile, 64, timeout=timeout)

    def set_func(self, profile: int, data: bytes) -> None:
        self._set_block(SUB_SET_FUNC, 64 * profile, bytes(data[:64]))
        time.sleep(0.02)

    def get_matrix(self, profile: int = 0, layer: int = 0, default: bool = False) -> bytes:
        cmd = SUB_GET_DEFAULT_MATRIX if default else SUB_GET_MATRIX
        base = 512 * layer + 2048 * profile
        return self._get_block(cmd, base, 512)

    def set_key(self, profile: int, layer: int, index: int, t: int, c1: int, c2: int) -> None:
        addr = 2048 * layer + 512 * profile + index * 3
        self._set_block(SUB_SET_MATRIX, addr, bytes([t & 255, c1 & 255, c2 & 255]))
        time.sleep(0.012)

    def set_matrix(self, profile: int, layer: int, matrix: bytes) -> None:
        addr = 2048 * layer + 512 * profile
        self._set_block(SUB_SET_MATRIX, addr, bytes(matrix[:512]))
        time.sleep(0.02)

    def get_key_colors(self, profile: int = 0) -> bytes:
        # 原厂网页驱动最终只取前 384 字节：128 个键 × 3 字节 RGB。
        # 颜色区每个 profile 仍占 512 字节，但有效数据只有 384 字节。
        return self._get_block(SUB_GET_KEY_COLORS, 512 * profile, KEY_COLOR_BYTES)

    def set_key_colors(self, profile: int, colors: bytes) -> None:
        data = bytes(colors[:KEY_COLOR_BYTES]).ljust(KEY_COLOR_BYTES, b"\x00")
        self._set_block(SUB_SET_KEY_COLORS, 512 * profile, data)
        time.sleep(0.02)

    def set_key_color(self, profile: int, index: int, rgb: bytes) -> None:
        """单键写色：地址 = 512*profile + 键矩阵索引*3，长度 3。"""
        if not (0 <= int(index) < KEY_COLOR_COUNT):
            raise ValueError("键位索引超出范围")
        color = bytes(rgb[:3]).ljust(3, b"\x00")
        self._set_block(SUB_SET_KEY_COLORS, 512 * profile + int(index) * 3, color)
        time.sleep(0.012)

    def get_macro(self, profile: int = 0) -> bytes:
        return self._get_block(SUB_GET_MACRO, 2048 * profile, 2048)

    def set_macro(self, profile: int, data: bytes) -> None:
        self._set_block(SUB_SET_MACRO, 2048 * profile, bytes(data[:2048]))
        time.sleep(0.02)

    def get_key_trigger(self, profile: int = 0) -> bytes:
        return self._get_block(SUB_GET_KEY_TRIGGER, 1024 * profile, 1024)

    def get_dks(self, profile: int = 0) -> bytes:
        return self._get_block(SUB_GET_DKS, 1024 * profile, 1024)

    def get_mt(self, profile: int = 0) -> bytes:
        return self._get_block(SUB_GET_MT, 256 * profile, 256)

    def get_tgl(self, profile: int = 0) -> bytes:
        return self._get_block(SUB_GET_TGL, 128 * profile, 128)

    def reset(self) -> None:
        self._xfer(SUB_RESET, [0, 0])

    def start_calibration(self) -> None:
        self._xfer(168, [0, 0])

    def end_calibration(self) -> None:
        self._xfer(169, [0, 0])

    # ---------- 数据解析 ----------
    @staticmethod
    def parse_func(data: bytes) -> dict:
        b = bytes(data)
        if len(b) < 56:
            b = b + bytes(56 - len(b))
        return {
            "raw": b.hex(),
            "mac_mode": b[1] & 15,
            "lock_win": b[6] & 1,
            "lock_alt_tab": (b[6] >> 1) & 1,
            "lock_alt_f4": (b[6] >> 2) & 1,
            "report_rate": b[4] & 15,
            "tick": (b[4] >> 4) & 15,
            "debounce": (b[7] >> 5) & 7,
            "tachyon": b[7] & 1,
            "stability": (b[7] >> 1) & 1,
            "light_effect": b[8],
            "light_brightness": b[9],
            "light_speed": b[10],
            "light_direction": b[11],
            "light_colorful": b[12],
            "light_color": (b[14], b[15], b[16]),
            "logo_effect": b[24],
            "logo_brightness": b[25],
            "logo_speed": b[26],
            "logo_direction": b[23],
            "logo_colorful": b[27],
            "logo_color": (b[29], b[30], b[31]),
            "dormancy": b[35],
            "never_sleep": b[36],
        }

    @staticmethod
    def parse_matrix(data: bytes) -> list[dict]:
        keys = []
        for i in range(128):
            t, c1, c2 = data[i * 3:i * 3 + 3].ljust(3, b"\x00")
            keys.append({"index": i, "type": t, "code1": c1, "code2": c2})
        return keys


if __name__ == "__main__":
    dev = K99Device()
    print(dev.connect())
    print(K99Device.parse_func(dev.get_func(0)))
    dev.close()
