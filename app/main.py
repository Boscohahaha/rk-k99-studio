"""RK K99 Studio 本地服务：静态界面 + 设备 API。"""
from __future__ import annotations

import ctypes
import json
import mimetypes
import os
import re
import sys
import threading
import time
import traceback
import socket
import subprocess
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, unquote

APP_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(APP_DIR)
sys.path.insert(0, APP_DIR)
sys.path.insert(0, os.path.join(ROOT, "_deps"))

import hid  # noqa: E402
from rk_k99 import K99Device, KeyboardError, KeyboardDisconnected, KEY_COLOR_BYTES  # noqa: E402
import store  # noqa: E402
import macro_bank  # noqa: E402

VERSION = "1.14.0"
HOST = "127.0.0.1"
PORT = 52799
STATIC_DIR = os.path.join(APP_DIR, "static")


DEV = K99Device()
QUIT_EVENT = threading.Event()


# ---------- 页面生命周期：关闭页面即退出软件 ----------
# 设计依据见 docs/2.6-关闭页面即退出与独立窗口计划.md：
# 页面每 3 秒发一次心跳，关闭时用 sendBeacon 发关闭通知；服务端看门狗在没有存活页面时
# 等待宽限期（覆盖刷新页面）后停止全部后台计算并关闭服务。只读页面状态，不写键盘配置。
LIFECYCLE_LOCK = threading.RLock()
LIFECYCLE = {
    "armed": False,           # 收到第一个页面心跳后才允许自动退出，避免“还没开页面就自杀”
    "clients": {},            # client_id -> {"last_seen": float, "hidden": bool}
    "pending_close_at": 0.0,  # 收到关闭通知后的宽限期截止时间
}
HEARTBEAT_VISIBLE_TIMEOUT = 20.0   # 可见页面：约 6 次心跳丢失才判定离开
HEARTBEAT_HIDDEN_TIMEOUT = 120.0   # 隐藏页面：浏览器密集节流后定时器约每分钟 1 次
CLOSE_GRACE_SECONDS = 4.0          # 刷新页面时新页面会立刻心跳取消退出
SERVER_REF = None
QUIT_LOCK = threading.Lock()
QUIT_STARTED = False


def auto_exit_enabled() -> bool:
    """设置项 auto_exit_on_close，默认开启；关闭后软件常驻后台（等同 1.8.0 行为）。"""
    try:
        value = store.get_settings().get("auto_exit_on_close", True)
    except Exception:
        return True
    if isinstance(value, str):
        return value.strip().lower() not in ("0", "false", "off", "no", "")
    return bool(value)


def lifecycle_heartbeat(payload: dict) -> dict:
    client_id = str(payload.get("client_id") or "").strip()[:64]
    hidden = bool(payload.get("hidden"))
    now = time.time()
    with LIFECYCLE_LOCK:
        if client_id:
            LIFECYCLE["clients"][client_id] = {"last_seen": now, "hidden": hidden}
        LIFECYCLE["armed"] = True
        # 仍有页面在心跳：取消挂起的关闭（刷新页面 / 多标签页场景）
        LIFECYCLE["pending_close_at"] = 0.0
    return {"ok": True, "auto_exit": auto_exit_enabled(), "version": VERSION}


def lifecycle_closing(payload: dict) -> dict:
    client_id = str(payload.get("client_id") or "").strip()[:64]
    now = time.time()
    with LIFECYCLE_LOCK:
        if client_id:
            LIFECYCLE["clients"].pop(client_id, None)
        if LIFECYCLE["armed"]:
            LIFECYCLE["pending_close_at"] = now + CLOSE_GRACE_SECONDS
    return {"ok": True}


def lifecycle_status() -> dict:
    now = time.time()
    with LIFECYCLE_LOCK:
        clients = [
            {"id": cid, "age": round(now - info["last_seen"], 1), "hidden": bool(info.get("hidden"))}
            for cid, info in LIFECYCLE["clients"].items()
        ]
        pending = LIFECYCLE["pending_close_at"]
        return {
            "ok": True,
            "armed": LIFECYCLE["armed"],
            "auto_exit": auto_exit_enabled(),
            "clients": clients,
            "pending_close_in": round(max(0.0, pending - now), 2) if pending else 0.0,
            "timeouts": {
                "visible": HEARTBEAT_VISIBLE_TIMEOUT,
                "hidden": HEARTBEAT_HIDDEN_TIMEOUT,
                "grace": CLOSE_GRACE_SECONDS,
            },
        }


def _graceful_quit(reason: str) -> None:
    """停止全部后台计算并关闭服务；不写任何键盘配置。"""
    global QUIT_STARTED
    with QUIT_LOCK:
        if QUIT_STARTED:
            return
        QUIT_STARTED = True
    time.sleep(0.3)  # 让触发退出的那个响应先发完
    log(f"quit: {reason}")
    for stopper in (KEYTEST.stop, MACRO_RECORDER.stop, AURORA.stop):
        try:
            stopper()
        except Exception:
            log("stop worker error: " + traceback.format_exc())
    # 等在途设备写入结束，避免中途截断（最多 8 秒）
    try:
        if DEV.lock.acquire(timeout=8.0):
            DEV.lock.release()
    except Exception:
        pass
    QUIT_EVENT.set()
    srv = SERVER_REF
    if srv is not None:
        try:
            srv.shutdown()
        except Exception:
            pass


def _lifecycle_tick() -> None:
    now = time.time()
    with LIFECYCLE_LOCK:
        if not LIFECYCLE["armed"]:
            return
        if not auto_exit_enabled():
            LIFECYCLE["pending_close_at"] = 0.0
            return
        alive = 0
        for cid, info in list(LIFECYCLE["clients"].items()):
            timeout = HEARTBEAT_HIDDEN_TIMEOUT if info.get("hidden") else HEARTBEAT_VISIBLE_TIMEOUT
            if now - info["last_seen"] > timeout:
                LIFECYCLE["clients"].pop(cid, None)
            else:
                alive += 1
        pending = LIFECYCLE["pending_close_at"]
        if alive > 0:
            if pending:
                LIFECYCLE["pending_close_at"] = 0.0
            return
        if pending:
            if now < pending:
                return
            reason = "页面已关闭（收到关闭通知）"
        else:
            reason = "所有页面心跳超时"
    threading.Thread(target=_graceful_quit, args=(reason,), daemon=True).start()


def _lifecycle_watchdog() -> None:
    while not QUIT_EVENT.is_set():
        time.sleep(1.0)
        try:
            _lifecycle_tick()
        except Exception:
            log("lifecycle tick error: " + traceback.format_exc())


def log(msg: str) -> None:
    line = f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    try:
        log_path = store.paths().get("log_path") or os.path.join(ROOT, "data", "app.log")
        os.makedirs(os.path.dirname(log_path), exist_ok=True)
        with open(log_path, "a", encoding="utf-8") as f:
            f.write(line + "\n")
    except Exception:
        pass


def read_device_config() -> dict:
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        cfg = store.config_from_device(DEV)
        base = DEV.get_base()
        active = base[8] if len(base) > 8 else 0
        default_raw = DEV.get_matrix(0, 0, default=True)
        return {
            "connected": True,
            "device": DEV.info,
            "active_profile": active,
            "config": cfg,
            "func": K99Device.parse_func(bytes.fromhex(cfg["func_raw"])),
            "layers": {
                k: {"raw": v, "keys": parse_layer(v)}
                for k, v in cfg["layers"].items()
            },
            "key_colors": cfg.get("key_colors", ""),
            "default_keys": parse_layer(default_raw.hex()),
            "read_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        }


def parse_layer(hexstr: str) -> dict:
    raw = bytes.fromhex(hexstr) if hexstr else b"\x00" * 512
    out = {}
    for i in range(128):
        t, c1, c2 = raw[i * 3:i * 3 + 3].ljust(3, b"\x00")
        if (t, c1, c2) != (0, 0, 0):
            out[str(i)] = {"type": t, "code1": c1, "code2": c2}
    return out


def pick_folder(kind: str) -> str:
    """在用户本机弹出 Windows 原生文件夹选择器。

    不使用 tkinter：便携版 Python 没有可用的 Tcl/Tk，直接调用 shell32 的
    SHBrowseForFolderW，既不会触发 init.tcl 报错，也能正确处理中文路径。
    """
    import ctypes
    from ctypes import wintypes

    current = store.paths()
    initial = current["preset_root"] if kind == "preset" else current["data_root"]
    title = "选择预设保存目录" if kind == "preset" else "选择软件数据目录"

    class BROWSEINFOW(ctypes.Structure):
        _fields_ = [
            ("hwndOwner", wintypes.HWND),
            ("pidlRoot", ctypes.c_void_p),
            ("pszDisplayName", wintypes.LPWSTR),
            ("lpszTitle", wintypes.LPCWSTR),
            ("ulFlags", wintypes.UINT),
            ("lpfn", ctypes.c_void_p),
            ("lParam", wintypes.LPARAM),
            ("iImage", ctypes.c_int),
        ]

    shell32 = ctypes.windll.shell32
    ole32 = ctypes.windll.ole32
    user32 = ctypes.windll.user32
    # 注意：Win32 导出名是 SHParseDisplayName（Unicode-only，没有 W 后缀）。
    # 之前写成 SHParseDisplayNameW 会直接 AttributeError，导致浏览按钮 500。
    shell32.SHParseDisplayName.argtypes = [
        wintypes.LPCWSTR, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p),
        wintypes.DWORD, ctypes.POINTER(wintypes.DWORD),
    ]
    shell32.SHParseDisplayName.restype = ctypes.c_long
    shell32.SHBrowseForFolderW.argtypes = [ctypes.POINTER(BROWSEINFOW)]
    shell32.SHBrowseForFolderW.restype = ctypes.c_void_p
    shell32.SHGetPathFromIDListW.argtypes = [ctypes.c_void_p, wintypes.LPWSTR]
    shell32.SHGetPathFromIDListW.restype = wintypes.BOOL
    ole32.CoTaskMemFree.argtypes = [ctypes.c_void_p]

    ole32.CoInitialize(None)
    root_pidl = ctypes.c_void_p()
    try:
        if initial:
            shell32.SHParseDisplayName(initial, None, ctypes.byref(root_pidl), 0, None)
        display = ctypes.create_unicode_buffer(1024)
        bi = BROWSEINFOW()
        try:
            bi.hwndOwner = user32.GetForegroundWindow()
        except Exception:
            bi.hwndOwner = None
        bi.pidlRoot = root_pidl
        bi.pszDisplayName = ctypes.cast(display, wintypes.LPWSTR)
        bi.lpszTitle = title
        # BIF_RETURNONLYFSDIRS | BIF_EDITBOX | BIF_NEWDIALOGSTYLE
        bi.ulFlags = 0x00000001 | 0x00000010 | 0x00000040
        pidl = shell32.SHBrowseForFolderW(ctypes.byref(bi))
        selected = ""
        if pidl:
            path = ctypes.create_unicode_buffer(1024)
            if shell32.SHGetPathFromIDListW(pidl, path):
                selected = path.value
            ole32.CoTaskMemFree(pidl)
        return selected or ""
    finally:
        if root_pidl:
            ole32.CoTaskMemFree(root_pidl)
        ole32.CoUninitialize()



def _changed_func_indices(before_hex: str, after_hex: str) -> list[int]:
    """只比较这次真正打算改动的字节，避免把固件保留字节当成写入失败。"""
    before = bytes.fromhex(before_hex or "")
    after = bytes.fromhex(after_hex or "")
    n = min(len(before), len(after), 64)
    return [i for i in range(n) if before[i] != after[i]]


def _write_func_verified(want_raw: str, before_raw: str, attempts: int = 3) -> dict:
    """写入 func 后按“本次改动字段”回读校验，并针对无线休眠做有限重试。

    键盘的 64 字节 func 块中有部分保留/默认字节会被固件按自己的规则保存；
    之前对整块做严格比较会把“灯光已经写入成功”误报成回读失败。这里仍会
    逐项确认本次真正改动的字段，写失败（例如灯效值没有生效）依旧会返回失败。
    """
    want = bytes.fromhex(want_raw or "")
    changed = _changed_func_indices(before_raw, want_raw)
    if not changed:
        return {
            "verified": True, "changed": [], "mismatch": [],
            "read_back": before_raw, "attempts": 0,
        }
    last = bytes.fromhex(before_raw or "")
    for attempt in range(1, max(1, attempts) + 1):
        DEV.set_func(0, want)
        time.sleep(0.10 + (attempt - 1) * 0.08)
        last = DEV.get_func(0)
        mismatch = [i for i in changed if i >= len(last) or last[i] != want[i]]
        if not mismatch:
            return {
                "verified": True, "changed": changed, "mismatch": [],
                "read_back": last.hex(), "attempts": attempt,
            }
        # 无线键盘刚唤醒时偶尔会返回一帧全 0 或截断数据，重连后再试。
        if not last or all(b == 0 for b in last):
            try:
                DEV.close()
            except Exception:
                pass
            try:
                DEV.connect(timeout=2.0)
            except Exception:
                pass
    return {
        "verified": False, "changed": changed, "mismatch": mismatch,
        "read_back": last.hex(), "attempts": attempts,
    }


def _stabilize_after_rate_change(expected_hex: str) -> dict:
    """官方回报率写 func[4] 后，K99 2.4G 接收器会重启一次 HID（实测约 0.5–0.8s 内断开重枚举）。

    这里等过重启窗口后自动重连，再回读 func[4] 校验，避免界面误报“回读校验不一致/离线”。
    只用于确认 func[4] 字段；若重连后仍读不到键盘，返回 verified=False 并如实报告。
    """
    want = bytes.fromhex(expected_hex)
    time.sleep(0.80)
    reconnected = False
    last = None
    for _ in range(10):
        with DEV.lock:
            try:
                cur = DEV.get_func(0, timeout=0.45)
                last = cur
                if len(cur) > 4 and cur[4] == want[4]:
                    return {"reconnected": reconnected, "verified": True, "mismatch": [], "read_back": cur.hex()}
            except Exception:
                try:
                    DEV.close()
                except Exception:
                    pass
                try:
                    DEV.connect(timeout=1.2)
                    reconnected = True
                except Exception:
                    pass
        time.sleep(0.35)
    if last is not None:
        ok = len(last) > 4 and last[4] == want[4]
        return {"reconnected": reconnected, "verified": ok, "mismatch": [] if ok else [4], "read_back": bytes(last).hex()}
    return {"reconnected": reconnected, "verified": False, "mismatch": [4], "read_back": ""}


# func 中真正属于用户设置、允许写入的字段（与 func.js parseFunc/patchFunc 一一对应）。
# 其余字节（例如 b32 电量 0x4e=78%）是设备实时状态，只读取、绝不回写，
# 否则前端快照稍旧就会把旧电量写回键盘，并导致“回读校验不一致”的假报错。
FUNC_WRITABLE_BYTES = (1, 4, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16,
                       23, 24, 25, 26, 27, 29, 30, 31, 35, 36)


def apply_config(payload: dict) -> dict:
    desired = store.normalize_config(payload.get("config", payload))
    profile_name = payload.get("profile_name", "未命名")
    started = time.time()
    if payload.get("preview"):
        with DEV.lock:
            if not DEV.connected:
                DEV.connect(timeout=2.0)
            before_func = DEV.get_func(0)
            desired_bytes = bytes.fromhex(desired["func_raw"])
            if len(before_func) < 64 or len(desired_bytes) < 64:
                raise KeyboardError("配置帧不完整，已中止写入")
            # 原厂 setKeyboardLight/setReportRate 等都是“先读当前 func，再改目标字段写回”。
            # 这里同样只把可写字段合并进当前帧：既不整块覆盖键盘上的其他设置，
            # 也不回写电量等只读/易变字节（b32 等），避免陈旧快照触发假“回读不一致”。
            merged = bytearray(before_func[:64])
            for i in FUNC_WRITABLE_BYTES:
                merged[i] = desired_bytes[i]
            result = _write_func_verified(bytes(merged).hex(), before_func.hex())
            resp = {
                "ok": True,
                "preview": True,
                "verified": result["verified"],
                "changed": result["changed"],
                "mismatch": result["mismatch"],
                "attempts": result["attempts"],
                "duration": round(time.time() - started, 2),
                "reconnected": False,
            }
            if 4 in result.get("changed", []):
                stab = _stabilize_after_rate_change(bytes(merged).hex())
                resp["reconnected"] = bool(stab.get("reconnected"))
                resp["duration"] = round(time.time() - started, 2)
                if not stab.get("verified"):
                    resp["verified"] = False
                    resp["mismatch"] = sorted(set(resp.get("mismatch") or []) | set(stab.get("mismatch") or []))
            return resp
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        current = store.config_from_device(DEV)
        backup_path = store.save_apply_backup(profile_name, current, desired)

        changed_keys = []
        layers_written = []
        for layer_str, want_hex in desired["layers"].items():
            layer = int(layer_str)
            have_hex = current["layers"].get(layer_str, "")
            if have_hex == want_hex:
                continue
            want = bytes.fromhex(want_hex)
            have = bytes.fromhex(have_hex) if have_hex else bytes(512)
            diffs = [i for i in range(128) if want[i*3:i*3+3] != have[i*3:i*3+3]]
            if not diffs:
                continue
            if len(diffs) >= 12:
                DEV.set_matrix(0, layer, want)
            else:
                for i in diffs:
                    t, c1, c2 = want[i*3:i*3+3]
                    DEV.set_key(0, layer, i, t, c1, c2)
            changed_keys.append({"layer": layer, "count": len(diffs), "indices": diffs[:64]})
            layers_written.append(layer)

        func_result = None
        want_func = bytes.fromhex(desired["func_raw"])
        cur_func = bytes.fromhex(current["func_raw"].ljust(128, "0")[:128]) if current.get("func_raw") else bytes(64)
        target_func = bytearray(cur_func if len(cur_func) >= 64 else bytes(64))
        for i in FUNC_WRITABLE_BYTES:
            if i < len(want_func):
                target_func[i] = want_func[i]
        target_func_hex = bytes(target_func).hex()
        func_changed = target_func_hex != (current.get("func_raw") or "").lower()
        target_effect = want_func[8] if len(want_func) > 8 else 0
        # 原厂 K97 灯效表：0 =「预设」，逐键颜色只在该模式下由固件显示
        # （原厂 Gcome 灯光页仅在 lightProps.light == 0 时允许逐键写色）。
        # 逐键颜色只在“预设”灯效下有意义。原厂固件收到写色命令后会切到
        # 预设层；如果随后还要切到厂商灯效，必须让 func 最后落盘，否则
        # 键盘实际显示的是自定义颜色，而 func 回读却是厂商灯效。
        colors_changed = False
        want_colors = desired.get("key_colors") or ""
        write_colors = bool(want_colors) and target_effect == 0
        if write_colors and want_colors != current.get("key_colors"):
            # 384 字节 = 128 键 × 3 字节 RGB，与原厂网页驱动一致。
            DEV.set_key_colors(0, bytes.fromhex(want_colors))
            colors_changed = True

        if colors_changed and target_effect == 0 and not func_changed:
            # 目标本来就是 0 时，_write_func_verified 会认为无需写 func；
            # 但本次刚写过颜色帧，仍必须在最后补落一次 0。
            DEV.set_func(0, bytes(target_func))

        if func_changed:
            func_result = _write_func_verified(target_func_hex, current["func_raw"])

        time.sleep(0.15)
        verify = store.config_from_device(DEV)
        verified = True
        func_verified = True if func_result is None else bool(func_result["verified"])
        func_mismatch = [] if func_result is None else func_result["mismatch"]
        if not func_verified:
            verified = False
        if colors_changed and verify.get("key_colors") != want_colors:
            verified = False
        if colors_changed and target_effect == 0:
            verify_func = bytes.fromhex(verify.get("func_raw") or "")
            if len(verify_func) <= 8 or verify_func[8] != 0:
                verified = False
        for layer_str in desired["layers"]:
            if layer_str in [str(x) for x in layers_written]:
                if verify["layers"].get(layer_str) != desired["layers"].get(layer_str):
                    verified = False

        reconnected = False
        if func_result and 4 in func_result.get("changed", []):
            # 回报率写入后接收器会重启 HID：等重枚举并自动重连后再确认 func[4]。
            stab = _stabilize_after_rate_change(target_func_hex)
            reconnected = bool(stab.get("reconnected"))
            if not stab.get("verified"):
                verified = False
                func_mismatch = sorted(set(func_mismatch) | set(stab.get("mismatch") or []))
            try:
                verify = store.config_from_device(DEV)
            except Exception:
                pass

        return {
            "ok": True,
            "verified": verified,
            "func_verified": func_verified,
            "func_mismatch": func_mismatch,
            "changed_keys": changed_keys,
            "func_changed": func_changed,
            "colors_changed": colors_changed,
            "backup": os.path.basename(backup_path),
            "duration": round(time.time() - started, 2),
            "reconnected": reconnected,
            "config": verify,
        }


def normalize_key_colors(value) -> str:
    """把任意格式的逐键颜色整理成 128×3 字节的 768 位十六进制。"""
    if not isinstance(value, str):
        value = ""
    raw = re.sub(r"[^0-9a-fA-F]", "", value)[:768]
    return raw.ljust(768, "0")


def _key_color_bytes(value) -> bytes:
    return bytes.fromhex(normalize_key_colors(value))


def apply_key_color(payload: dict) -> dict:
    """单键实时写色。

    原厂 K97 灯效表：0 =「预设」，逐键颜色只在该灯效下显示；原厂 Gcome
    灯光页也是仅在 lightProps.light == 0 时允许点键写色。写入顺序：
    读整帧 → 修改目标键 → 整帧写回 → 最后写 func[8]=0。
    """
    index = int(payload.get("index", -1))
    if not (0 <= index < 128):
        raise ValueError("键位索引必须在 0–127 之间")
    rgb = payload.get("rgb") or []
    if not isinstance(rgb, (list, tuple)) or len(rgb) < 3:
        raise ValueError("颜色必须是 [R, G, B]")
    color = bytes([max(0, min(255, int(v))) for v in rgb[:3]])
    ensure_effect = bool(payload.get("ensure_effect", True))
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        func_before = DEV.get_func(0)
        colors_before = DEV.get_key_colors(0)
        if len(colors_before) < KEY_COLOR_BYTES:
            raise KeyboardError("逐键颜色回读不完整，已中止写入，避免覆盖其他键")
        func_changed = False
        merged = bytearray(colors_before[:KEY_COLOR_BYTES].ljust(KEY_COLOR_BYTES, b"\x00"))
        merged[index * 3:index * 3 + 3] = color
        colors_after = colors_before
        func_after = func_before
        ok = False
        # 完整颜色帧之后必须最后写一次 0（预设），保证键盘落在逐键预设模式。
        for _attempt in range(2):
            DEV.set_key_colors(0, bytes(merged))
            if ensure_effect:
                current = DEV.get_func(0)
                want = bytearray(current)
                want[8] = 0
                DEV.set_func(0, bytes(want))
                func_changed = func_changed or len(func_before) <= 8 or func_before[8] != 0
            time.sleep(0.12)
            colors_after = DEV.get_key_colors(0)
            func_after = DEV.get_func(0)
            color_ok = colors_after[index * 3:index * 3 + 3] == color
            effect_ok = (not ensure_effect) or (len(func_after) > 8 and func_after[8] == 0)
            ok = color_ok and effect_ok
            if ok:
                break
        backup = store.save_light_apply_backup(
            "keyboard", func_before.hex(), func_after.hex(),
            colors_before.hex(), colors_after.hex(),
        )
        return {
            "ok": ok,
            "verified": ok,
            "index": index,
            "rgb": list(color),
            "func_changed": func_changed,
            "func_raw": func_after.hex(),
            "key_colors": colors_after.hex(),
            "backup": os.path.basename(backup),
        }


def apply_key_colors(payload: dict) -> dict:
    """整块写入 384 字节逐键颜色；用于「写入全部颜色」和预设恢复。"""
    colors = _key_color_bytes(payload.get("colors", ""))
    ensure_effect = bool(payload.get("ensure_effect", True))
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        before_colors = DEV.get_key_colors(0)
        func_before = DEV.get_func(0)
        func_changed = False
        DEV.set_key_colors(0, colors)
        # 与单键路径一致：无论写色前是什么灯效，都在颜色帧之后最后落一次
        # 「预设」0，让键盘显示逐键颜色。
        if ensure_effect:
            after_color_func = DEV.get_func(0)
            want = bytearray(after_color_func)
            want[8] = 0
            DEV.set_func(0, bytes(want))
            func_changed = len(func_before) <= 8 or func_before[8] != 0
        time.sleep(0.12)
        after = DEV.get_key_colors(0)
        func_after = DEV.get_func(0)
        color_ok = after == colors
        effect_ok = (not ensure_effect) or (len(func_after) > 8 and func_after[8] == 0)
        ok = color_ok and effect_ok
        backup = store.save_light_apply_backup(
            "keyboard", func_before.hex(), func_after.hex(),
            before_colors.hex(), after.hex(),
        )
        return {
            "ok": ok,
            "verified": ok,
            "func_changed": func_changed,
            "func_raw": func_after.hex(),
            "key_colors": after.hex(),
            "backup": os.path.basename(backup),
        }


LIGHT_FIELDS = {
    "keyboard": [8, 9, 10, 11, 12, 14, 15, 16],
    "logo": [23, 24, 25, 26, 27, 29, 30, 31],
}


def apply_light_preset(preset: dict) -> dict:
    kind = preset.get("kind")
    if kind not in LIGHT_FIELDS:
        raise ValueError("灯效预设类型无效")
    raw = bytes.fromhex(preset.get("func_raw") or "")
    if len(raw) < 64:
        raise ValueError("灯效预设内容不完整")
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        before = DEV.get_func(0)
        before_colors = DEV.get_key_colors(0)
        desired = bytearray(before)
        changed = []
        for idx in LIGHT_FIELDS[kind]:
            if desired[idx] != raw[idx]:
                desired[idx] = raw[idx]
                changed.append(idx)
        target_effect = desired[8]
        preset_colors = preset.get("key_colors") or ""
        # 关键顺序：逐键颜色帧会让固件进入预设层，所以必须先写颜色，
        # 再写 func 的灯效字段。只有目标灯效为「预设」0 时才恢复颜色；
        # 厂商灯效下绝不碰颜色区，既避免叠加，也避免“写完回读不一致”。
        want_colors = b""
        after_colors = before_colors
        colors_changed = False
        if kind == "keyboard" and target_effect == 0 and preset_colors:
            # 逐键颜色是键盘灯效预设的一部分，按 384 字节整块恢复。
            want_colors = _key_color_bytes(preset_colors)
            DEV.set_key_colors(0, want_colors)
            time.sleep(0.06)
            after_colors = DEV.get_key_colors(0)
            colors_changed = after_colors != before_colors
        colors_verified = (not want_colors) or after_colors == want_colors

        if changed:
            result = _write_func_verified(bytes(desired).hex(), before.hex())
            func_verified = result["verified"]
            func_mismatch = result["mismatch"]
            after = bytes.fromhex(result["read_back"] or before.hex())
        else:
            if kind == "keyboard" and target_effect == 0 and want_colors:
                # 灯效字段没有差异但颜色有差异时，也要让最后一次命令是「预设」0。
                DEV.set_func(0, bytes(desired))
            func_verified = True
            func_mismatch = []
            after = before
        verified = func_verified and colors_verified
        backup = store.save_light_apply_backup(
            kind, before.hex(), after.hex(),
            before_colors.hex(), after_colors.hex(),
        )
        return {
            "ok": True,
            "verified": verified,
            "func_verified": func_verified,
            "func_mismatch": func_mismatch,
            "kind": kind,
            "changed": changed,
            "colors_changed": colors_changed,
            "func_raw": after.hex(),
            # 只有真的写了颜色才回传，避免前端把旧颜色误认为本次已恢复。
            "key_colors": after_colors.hex() if want_colors else "",
            "backup": os.path.basename(backup),
            "preset": {"id": preset.get("id"), "name": preset.get("name")},
        }


def status_payload() -> dict:
    connected = False
    with DEV.lock:
        # 状态接口每 9 秒被前端轮询一次，绝不能在这里做耗时的 connect/读矩阵。
        # 只对已打开的句柄做一次很短的本体探测；未连接时立即返回离线，
        # 由用户点「重新连接」或启动流程走 /api/connect。
        try:
            if DEV.connected:
                DEV.get_func(0, timeout=0.2)
                connected = True
        except Exception:
            connected = False
            try:
                DEV.close()
            except Exception:
                pass
    info = DEV.info if connected else None
    return {
        "ok": True,
        "app": "键盘软件",
        "version": VERSION,
        "connected": connected,
        "device": info,
        "connection": (info or {}).get("connection"),
        "connection_label": (info or {}).get("connection_label"),
        "port": PORT,
        "time": time.strftime("%Y-%m-%d %H:%M:%S"),
    }


VK_TO_HID = {
    0x08: 42, 0x09: 43, 0x0D: 40, 0x1B: 41, 0x20: 44, 0x14: 57, 0x5D: 101,
    0x25: 80, 0x26: 82, 0x27: 79, 0x28: 81,
    0x24: 74, 0x23: 77, 0x21: 75, 0x22: 78, 0x2D: 73, 0x2E: 76,
    0x2C: 70, 0x91: 71, 0x13: 72, 0x90: 83,
    0xA0: 225, 0xA1: 229, 0xA2: 224, 0xA3: 228, 0xA4: 226, 0xA5: 230,
    0x5B: 227, 0x5C: 231,
    0xBA: 51, 0xBB: 46, 0xBC: 54, 0xBD: 45, 0xBE: 55, 0xBF: 56,
    0xC0: 53, 0xDB: 47, 0xDC: 49, 0xDD: 48, 0xDE: 52,
    0x6A: 85, 0x6B: 87, 0x6D: 86, 0x6E: 99, 0x6F: 84,
    # 多媒体键用 2000+consumer usage 标记，避免和键盘 usage 冲突
    0xB0: 2181, 0xB1: 2182, 0xB2: 2183, 0xB3: 2205,
    0xAD: 2226, 0xAE: 2234, 0xAF: 2233,
}
for _i in range(26):
    VK_TO_HID[0x41 + _i] = 4 + _i
for _i in range(10):
    VK_TO_HID[0x30 + _i] = 39 if _i == 0 else 29 + _i
for _i in range(12):
    VK_TO_HID[0x70 + _i] = 58 + _i
for _i in range(10):
    VK_TO_HID[0x60 + _i] = 98 if _i == 0 else 88 + _i


class KeyTester:
    """只读按键测试：轮询系统按键状态，不占用键盘 HID 接口。

    注意：GetAsyncKeyState 依赖调用线程的消息队列。后台线程如果从未创建
    消息队列，会一直返回 0（本机实测）。启动监听时先 PeekMessage 一次，
    建立线程消息队列，之后才能读到物理按键和注入按键。
    """

    def __init__(self):
        self.lock = threading.Lock()
        self.active = False
        self.pressed = set()
        self.thread = None
        self.ready = threading.Event()
        self.error = ""
        self.started_at = 0.0

    def start(self):
        with self.lock:
            if self.active:
                ready = self.ready
            else:
                if os.name != "nt":
                    self.error = "按键测试仅支持 Windows"
                    return False
                self.error = ""
                self.pressed = set()
                self.active = True
                self.started_at = time.time()
                ready = threading.Event()
                self.ready = ready
                self.thread = threading.Thread(target=self._loop, args=(ready,), daemon=True)
                self.thread.start()
        # 不在持锁状态等待：初始化失败时后台线程仍需要同一把锁写入错误。
        if not ready.wait(1.0):
            with self.lock:
                if self.ready is ready:
                    self.active = False
                    self.error = "按键监听启动超时，请重试"
            return False
        with self.lock:
            return bool(self.active and not self.error)

    def _loop(self, ready):
        try:
            from ctypes import wintypes
            user32 = ctypes.windll.user32
            user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
            user32.GetAsyncKeyState.restype = ctypes.c_short
            # 创建当前线程的消息队列；没有它，GetAsyncKeyState 会恒为 0。
            msg = wintypes.MSG()
            user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0)
        except Exception as e:
            with self.lock:
                self.error = f"无法启动按键监听：{e}"
                self.active = False
            ready.set()
            return
        first_scan = True
        while self.active:
            pressed = set()
            for vk, usage in VK_TO_HID.items():
                if user32.GetAsyncKeyState(vk) & 0x8000:
                    pressed.add(usage)
            with self.lock:
                self.pressed = pressed
            if first_scan:
                first_scan = False
                ready.set()
            time.sleep(0.012)

    def poll(self):
        with self.lock:
            return {
                "ok": True,
                "active": self.active,
                "ready": self.ready.is_set(),
                "pressed": sorted(self.pressed),
                "error": self.error,
                "seconds": round(time.time() - self.started_at, 1) if self.active else 0,
            }

    def stop(self):
        self.active = False
        t = self.thread
        if t and t.is_alive():
            t.join(timeout=1.0)
        with self.lock:
            self.pressed = set()
            self.ready.clear()
        return True


KEYTEST = KeyTester()


class MacroRecorder:
    """全局键鼠录制。

    原厂宏管理能记录键盘和鼠标动作，因此不能只监听网页里的 keydown——
    用户录制时很可能切到别的窗口操作。这里用 GetAsyncKeyState 轮询系统
    按键状态，记录按下/抬起和相对时间。鼠标只记录左/右/中键，滚轮不在
    宏动作表里，原厂界面也只区分按键动作。
    """

    MOUSE = {0x01: 1, 0x02: 3, 0x04: 2}

    def __init__(self):
        self.lock = threading.Lock()
        self.active = False
        self.events = []
        self.thread = None
        self.started_at = 0.0
        self.error = ""

    def start(self):
        with self.lock:
            if self.active:
                return True
            self.events = []
            self.error = ""
            self.started_at = time.perf_counter()
            self.active = True
            self.thread = threading.Thread(target=self._loop, daemon=True)
            self.thread.start()
            return True

    def _loop(self):
        try:
            from ctypes import wintypes
            user32 = ctypes.windll.user32
            user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
            user32.GetAsyncKeyState.restype = ctypes.c_short
            msg = wintypes.MSG()
            user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0)
        except Exception as e:
            with self.lock:
                self.error = f"无法启动宏录制：{e}"
                self.active = False
            return

        keys = [(vk, usage) for vk, usage in VK_TO_HID.items() if usage < 2000]
        prev = {usage: bool(user32.GetAsyncKeyState(vk) & 0x8000) for vk, usage in keys}
        prev_mouse = {code: bool(user32.GetAsyncKeyState(vk) & 0x8000) for vk, code in self.MOUSE.items()}
        while self.active:
            now = time.perf_counter()
            t_ms = int((now - self.started_at) * 1000)
            for vk, usage in keys:
                down = bool(user32.GetAsyncKeyState(vk) & 0x8000)
                if down == prev.get(usage):
                    continue
                prev[usage] = down
                kind = "modifier" if 224 <= usage <= 231 else "key"
                self._push({"t": t_ms, "code": usage, "down": down, "kind": kind})
            for vk, code in self.MOUSE.items():
                down = bool(user32.GetAsyncKeyState(vk) & 0x8000)
                if down == prev_mouse.get(code):
                    continue
                prev_mouse[code] = down
                self._push({"t": t_ms, "code": code, "down": down, "kind": "mouse"})
            time.sleep(0.008)

    def _push(self, event):
        with self.lock:
            if len(self.events) < 800:
                self.events.append(event)

    def poll(self):
        with self.lock:
            return {
                "ok": True,
                "active": self.active,
                "events": list(self.events),
                "error": self.error,
                "seconds": round(time.perf_counter() - self.started_at, 1) if self.active else 0,
            }

    def stop(self):
        self.active = False
        t = self.thread
        if t and t.is_alive():
            t.join(timeout=1.0)
        with self.lock:
            events = list(self.events)
            # 停止按钮本身通常是一个鼠标左键动作；原厂录制不会把它写进宏。
            if events and events[-1].get("kind") == "mouse":
                events.pop()
            self.events = events
            return {"ok": True, "active": False, "events": events}


MACRO_RECORDER = MacroRecorder()


class AuroraSession:
    """极光联动会话：键盘逐键颜色实时流 + 灯箱低频脉冲。"""

    def __init__(self):
        self.lock = threading.Lock()
        self.active = False
        self.keyboard = True
        self.lightbox = False
        self.baseline_func = None
        self.baseline_colors = None
        self.last_logo_at = 0.0
        self.frames = 0
        self.error = ""

    def start(self, keyboard=True, lightbox=False):
        with self.lock:
            if self.active:
                return {"ok": True, "active": True, "already": True}
            with DEV.lock:
                if not DEV.connected:
                    DEV.connect(timeout=2.0)
                self.baseline_func = DEV.get_func(0)
                self.baseline_colors = DEV.get_key_colors(0)
                func = bytearray(self.baseline_func)
                if keyboard:
                    # 0 =「预设」（原厂 K97 灯效表中逐键颜色的承载模式）。
                    func[8] = 0
                    func[9] = 100
                    func[11] = 0
                    func[12] = 0
                if lightbox:
                    # 灯箱只在启动时切到固件“呼吸”模式并写一次颜色/亮度。
                    # 运行期间不再重写 func：整块配置写入会触发 LED 区刷新，
                    # 之前每 160ms 写一次正是键盘狂闪的根因。
                    func[24] = 1
                    func[25] = 80
                    func[23] = 0
                    func[27] = 0
                    if not (func[29] or func[30] or func[31]):
                        func[29], func[30], func[31] = 255, 140, 90
                if keyboard:
                    # 先写清零颜色帧，再把「预设」0 作为最后一条配置命令落下。
                    DEV.set_key_colors(0, bytes(KEY_COLOR_BYTES))
                DEV.set_func(0, bytes(func))
                time.sleep(0.12)
                applied = DEV.get_func(0)
                if keyboard and applied[8] != 0:
                    # 无线刚唤醒时可能返回旧帧，再落一次并确认。
                    DEV.set_func(0, bytes(func))
                    time.sleep(0.12)
                    applied = DEV.get_func(0)
                    if applied[8] != 0:
                        raise KeyboardError("键盘未进入逐键预设模式（func[8] 回读不是 0）")
            self.active = True
            self.keyboard = bool(keyboard)
            self.lightbox = bool(lightbox)
            self.last_logo_at = 0.0
            self.frames = 0
            self.error = ""
            return {"ok": True, "active": True, "mode": applied[8] if len(applied) > 8 else None}

    def frame(self, colors, logo=None):
        if not self.active:
            return {"ok": False, "error": "极光联动尚未开始"}
        try:
            with self.lock:
                with DEV.lock:
                    if self.keyboard and colors:
                        data = bytes(colors[:KEY_COLOR_BYTES]).ljust(KEY_COLOR_BYTES, b"\x00")
                        DEV.set_key_colors(0, data)
                    # 灯箱在 start() 已切到固件呼吸，运行期间不再写 func。
                    # 这样键盘逐键颜色可以稳定刷新，不会把整块 LED 配置反复重置。
                self.frames += 1
            return {"ok": True, "frames": self.frames}
        except Exception as e:
            self.error = str(e)
            return {"ok": False, "error": self.error}

    def stop(self):
        with self.lock:
            if not self.active:
                return {"ok": True, "active": False}
            try:
                with DEV.lock:
                    # 先恢复颜色，再把 func 恢复为原厂商灯效。固件收到写色
                    # 命令可能切到自定义层，若最后写 func 之前写颜色，会把
                    # 厂商灯效又顶掉；因此 func 必须最后落盘。
                    if self.baseline_colors is not None:
                        DEV.set_key_colors(0, self.baseline_colors)
                    if self.baseline_func is not None:
                        DEV.set_func(0, self.baseline_func)
            except Exception as e:
                self.error = str(e)
            self.active = False
            self.baseline_func = None
            self.baseline_colors = None
            return {"ok": True, "active": False, "error": self.error}


AURORA = AuroraSession()


def read_macros() -> dict:
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        raw = DEV.get_macro(0)
    slots = macro_bank.decode_bank(raw)
    return {
        "ok": True,
        "slots": slots,
        "used_bytes": macro_bank.used_bytes(raw),
        "capacity": macro_bank.BANK_SIZE,
        "raw_hex": raw.hex(),
    }


def save_macros(payload: dict) -> dict:
    slots = payload.get("slots") or []
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        before = DEV.get_macro(0)
        try:
            bank = macro_bank.encode_bank(slots)
            DEV.set_macro(0, bank)
            after = DEV.get_macro(0)
        except Exception:
            try:
                DEV.set_macro(0, before)
            except Exception:
                pass
            raise
        expected = macro_bank.decode_bank(bank)
        actual = macro_bank.decode_bank(after)

    def clean(items):
        return [{"id": s["id"], "actions": [
            {k: a[k] for k in ("delay", "code", "down", "kind")}
            for a in s.get("actions", [])
        ]} for s in items]

    if clean(expected) != clean(actual):
        raise ValueError("宏写入后回读校验不一致，已保留原宏区")
    try:
        os.makedirs(store.BACKUP_DIR, exist_ok=True)
        name = "macro_" + time.strftime("%Y%m%d_%H%M%S") + ".bin"
        with open(os.path.join(store.BACKUP_DIR, name), "wb") as f:
            f.write(before)
    except Exception:
        pass
    return {"ok": True, "slots": actual, "used_bytes": macro_bank.used_bytes(after),
            "capacity": macro_bank.BANK_SIZE, "verified": True}


def bind_macro(payload: dict) -> dict:
    """把某个宏槽绑定到键盘按键。K99 的宏映射类型是 112，不是新版协议的 3。"""
    matrix = int(payload.get("matrix", -1))
    macro_id = int(payload.get("macro", -1))
    if not (0 <= matrix < 128):
        raise ValueError("键位索引超出范围")
    if not (0 <= macro_id < macro_bank.SLOT_COUNT):
        raise ValueError("宏槽位超出范围")
    with DEV.lock:
        if not DEV.connected:
            DEV.connect(timeout=2.0)
        before = DEV.get_matrix(0, 0)
        old = before[matrix * 3:matrix * 3 + 3]
        try:
            DEV.set_key(0, 0, matrix, 112, macro_id, 0)
            after = DEV.get_matrix(0, 0)
        except Exception:
            try:
                DEV.set_key(0, 0, matrix, old[0], old[1], old[2])
            except Exception:
                pass
            raise
        got = after[matrix * 3:matrix * 3 + 3]
        if tuple(got) != (112, macro_id, 0):
            try:
                DEV.set_key(0, 0, matrix, old[0], old[1], old[2])
            except Exception:
                pass
            raise ValueError("宏绑定回读校验失败，已恢复原键位")
    return {"ok": True, "matrix": matrix, "macro": macro_id, "tuple": list(got),
            "previous": list(old), "verified": True}




class Handler(BaseHTTPRequestHandler):
    server_version = "RK99Studio/" + VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        pass

    # ---------- 响应工具 ----------
    def send_json(self, obj, status=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def send_error_json(self, message, status=400):
        self.send_json({"ok": False, "error": str(message)}, status)

    def read_json(self):
        raw = getattr(self, "_body", b"") or b""
        if not raw:
            return {}
        return json.loads(raw.decode("utf-8"))

    def cache_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        self._body = self.rfile.read(length) if length > 0 else b""

    def send_file(self, path):
        if not os.path.isfile(path):
            self.send_error_json("文件不存在", 404)
            return
        ctype = mimetypes.guess_type(path)[0] or "application/octet-stream"
        if path.endswith(".js"):
            ctype = "text/javascript; charset=utf-8"
        elif path.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        elif path.endswith(".html"):
            ctype = "text/html; charset=utf-8"
        elif path.endswith(".json"):
            ctype = "application/json; charset=utf-8"
        with open(path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    # ---------- 路由 ----------
    def do_GET(self):
        try:
            path = unquote(urlparse(self.path).path)
            if path.startswith("/api/"):
                return self.handle_api_get(path)
            if path == "/" or path == "":
                return self.send_file(os.path.join(STATIC_DIR, "index.html"))
            if path == "/favicon.ico":
                return self.send_file(os.path.join(STATIC_DIR, "assets", "favicon.ico"))
            # 静态文件
            rel = path.lstrip("/")
            full = os.path.realpath(os.path.join(STATIC_DIR, rel))
            if not full.startswith(os.path.realpath(STATIC_DIR) + os.sep):
                return self.send_error_json("非法路径", 403)
            return self.send_file(full)
        except BrokenPipeError:
            pass
        except Exception as e:
            log("GET error: " + traceback.format_exc())
            self.send_error_json(f"服务器错误：{e}", 500)

    def do_POST(self):
        self.cache_body()
        try:
            path = unquote(urlparse(self.path).path)
            return self.handle_api_post(path)
        except BrokenPipeError:
            pass
        except Exception as e:
            log("POST error: " + traceback.format_exc())
            self.send_error_json(f"{e}", 500)

    def do_PUT(self):
        self.cache_body()
        try:
            path = unquote(urlparse(self.path).path)
            return self.handle_api_put(path)
        except BrokenPipeError:
            pass
        except Exception as e:
            log("PUT error: " + traceback.format_exc())
            self.send_error_json(f"{e}", 500)

    def do_DELETE(self):
        self.cache_body()
        try:
            path = unquote(urlparse(self.path).path)
            return self.handle_api_delete(path)
        except BrokenPipeError:
            pass
        except Exception as e:
            log("DELETE error: " + traceback.format_exc())
            self.send_error_json(f"{e}", 500)

    # ---------- API ----------
    def handle_api_get(self, path):
        if path == "/api/status":
            return self.send_json(status_payload())
        if path == "/api/device/config":
            return self.send_json(read_device_config())
        if path == "/api/profiles":
            return self.send_json({"ok": True, "profiles": store.list_profiles()})
        if path == "/api/light-presets":
            return self.send_json({"ok": True, "presets": store.list_light_presets()})
        m = re.fullmatch(r"/api/profiles/([0-9a-f]{12})", path)
        if m:
            p = store.get_profile(m.group(1))
            if not p:
                return self.send_error_json("配置不存在", 404)
            return self.send_json({"ok": True, "profile": p})
        m = re.fullmatch(r"/api/profiles/([0-9a-f]{12})/export", path)
        if m:
            p = store.export_profile(m.group(1))
            data = json.dumps(p, ensure_ascii=False, indent=1).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Disposition", f"attachment; filename=profile_{m.group(1)}.json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        if path == "/api/backups":
            return self.send_json({"ok": True, "backups": store.list_backups()})
        if path == "/api/keytest/poll":
            return self.send_json(KEYTEST.poll())
        if path == "/api/macros":
            return self.send_json(read_macros())
        if path == "/api/macros/record/poll":
            return self.send_json(MACRO_RECORDER.poll())
        if path == "/api/aurora/status":
            return self.send_json({"ok": True, "active": AURORA.active, "frames": AURORA.frames})
        if path == "/api/settings":
            return self.send_json({"ok": True, "settings": store.get_settings(), "paths": store.paths()})
        if path == "/api/lifecycle/status":
            return self.send_json(lifecycle_status())
        if path == "/api/settings/paths":
            return self.send_json({"ok": True, "paths": store.paths()})
        return self.send_error_json("未知接口", 404)

    def handle_api_post(self, path):
        if path == "/api/connect":
            try:
                body = self.read_json() or {}
            except Exception:
                body = {}
            want_conn = body.get("connection") if isinstance(body, dict) else None
            with DEV.lock:
                info = DEV.connect(timeout=4.0, connection=want_conn)
                # 接收器/有线握手成功不代表键盘本体在线；用一条短探测确认，
                # 休眠时快速失败，避免前端卡在“正在连接键盘”几十秒。
                try:
                    DEV.get_func(0, timeout=0.3)
                except Exception as e:
                    DEV.close()
                    raise KeyboardError("键盘本体未响应，请按一下键盘唤醒后重试") from e
            return self.send_json({"ok": True, "device": info})
        if path == "/api/device/refresh":
            return self.send_json(read_device_config())
        if path == "/api/device/apply":
            payload = self.read_json()
            return self.send_json(apply_config(payload))
        if path == "/api/device/key-color":
            payload = self.read_json()
            return self.send_json(apply_key_color(payload))
        if path == "/api/device/key-colors":
            payload = self.read_json()
            return self.send_json(apply_key_colors(payload))
        if path == "/api/snapshot":
            cfg = store.config_from_device(DEV)
            p = store.save_device_snapshot(cfg)
            return self.send_json({"ok": True, "profile": p})
        if path == "/api/keytest/start":
            ok = KEYTEST.start()
            return self.send_json({"ok": ok, "error": KEYTEST.error, "active": KEYTEST.active})
        if path == "/api/keytest/stop":
            KEYTEST.stop()
            return self.send_json({"ok": True, "active": False})
        if path == "/api/macros/save":
            body = self.read_json()
            try:
                return self.send_json(save_macros(body))
            except ValueError as e:
                return self.send_error_json(str(e), 400)
        if path == "/api/macros/bind":
            body = self.read_json()
            try:
                return self.send_json(bind_macro(body))
            except ValueError as e:
                return self.send_error_json(str(e), 400)
        if path == "/api/macros/record/start":
            ok = MACRO_RECORDER.start()
            return self.send_json({"ok": ok, "active": MACRO_RECORDER.active,
                                   "error": MACRO_RECORDER.error})
        if path == "/api/macros/record/stop":
            return self.send_json(MACRO_RECORDER.stop())
        if path == "/api/aurora/start":
            body = self.read_json()
            try:
                return self.send_json(AURORA.start(bool(body.get("keyboard", True)),
                                                   bool(body.get("lightbox", False))))
            except Exception as e:
                return self.send_error_json(f"无法启动极光联动：{e}", 500)
        if path == "/api/aurora/frame":
            body = self.read_json()
            colors = body.get("colors") or []
            try:
                return self.send_json(AURORA.frame(colors, body.get("logo")))
            except Exception as e:
                return self.send_error_json(f"极光帧写入失败：{e}", 500)
        if path == "/api/aurora/stop":
            return self.send_json(AURORA.stop())
        if path == "/api/open-folder":
            try:
                os.startfile(ROOT)
            except Exception as e:
                return self.send_error_json(f"无法打开目录：{e}")
            return self.send_json({"ok": True})
        if path == "/api/settings/browse":
            body = self.read_json()
            kind = (body.get("kind") or "").lower()
            if kind not in ("preset", "data"):
                return self.send_error_json("目录类型必须是 preset 或 data", 400)
            try:
                selected = pick_folder(kind)
            except Exception as e:
                log("folder picker error: " + traceback.format_exc())
                return self.send_error_json(f"无法打开文件夹选择器：{e}", 500)
            return self.send_json({"ok": True, "path": selected, "cancelled": not bool(selected)})
        if path == "/api/settings/path":
            body = self.read_json()
            kind = (body.get("kind") or "").lower()
            target = (body.get("path") or "").strip()
            if kind not in ("preset", "data"):
                return self.send_error_json("目录类型必须是 preset 或 data", 400)
            if not target:
                return self.send_error_json("请先选择目录", 400)
            try:
                result = store.change_preset_root(target) if kind == "preset" else store.change_data_root(target)
            except ValueError as e:
                return self.send_error_json(str(e), 400)
            log(f"settings path changed kind={kind} path={target} copied={result.get('copied')}")
            return self.send_json({
                "ok": True,
                "changed": result.get("changed", False),
                "copied": result.get("copied", 0),
                "settings": store.get_settings(),
                "paths": store.paths(),
            })
        if path == "/api/settings/open-path":
            body = self.read_json()
            kind = (body.get("kind") or "").lower()
            p = store.paths()
            mapping = {
                "data": p["data_root"],
                "preset": p["preset_root"],
                "profile": p["profile_dir"],
                "light": p["light_dir"],
                "backup": p["backup_dir"],
                "trash": p["trash_dir"],
                "app": p["app_root"],
            }
            target = mapping.get(kind)
            if not target:
                return self.send_error_json("未知目录类型", 400)
            try:
                os.startfile(target)
            except Exception as e:
                return self.send_error_json(f"无法打开目录：{e}")
            return self.send_json({"ok": True, "path": target})
        if path == "/api/profiles":
            body = self.read_json()
            p = store.create_profile(body.get("name", "新配置"), body.get("config", {}), body.get("note", ""), body.get("source", "manual"))
            return self.send_json({"ok": True, "profile": p})
        if path == "/api/light-presets":
            body = self.read_json()
            p = store.create_light_preset(
                body.get("kind"), body.get("name", "未命名灯效"),
                body.get("func_raw", ""), body.get("note", ""),
                body.get("key_colors", ""),
            )
            return self.send_json({"ok": True, "preset": p})
        m = re.fullmatch(r"/api/light-presets/([0-9a-f]{12})/apply", path)
        if m:
            p = store.get_light_preset(m.group(1))
            if not p:
                return self.send_error_json("灯效预设不存在", 404)
            return self.send_json(apply_light_preset(p))
        m = re.fullmatch(r"/api/profiles/([0-9a-f]{12})/duplicate", path)
        if m:
            body = self.read_json()
            p = store.duplicate_profile(m.group(1), body.get("name"))
            return self.send_json({"ok": True, "profile": p})
        m = re.fullmatch(r"/api/profiles/([0-9a-f]{12})/apply", path)
        if m:
            p = store.get_profile(m.group(1))
            if not p:
                return self.send_error_json("配置不存在", 404)
            body = self.read_json()
            body["config"] = p["config"]
            body["profile_name"] = p["name"]
            return self.send_json(apply_config(body))
        if path == "/api/profiles/import":
            body = self.read_json()
            p = store.import_profile(body)
            return self.send_json({"ok": True, "profile": p})
        m = re.fullmatch(r"/api/backups/(.+)/restore", path)
        if m:
            fn = m.group(1)
            if "/" in fn or "\\" in fn or not fn.endswith(".json"):
                return self.send_error_json("非法备份文件名", 400)
            full = os.path.join(store.BACKUP_DIR, fn)
            if not os.path.isfile(full):
                return self.send_error_json("备份不存在", 404)
            data = json.load(open(full, encoding="utf-8"))
            before = data.get("before")
            if not before:
                return self.send_error_json("备份内容无效", 400)
            return self.send_json(apply_config({"config": before, "profile_name": "恢复备份 " + data.get("created_at", "")}))
        if path == "/api/quit":
            self.send_json({"ok": True})
            threading.Thread(target=_graceful_quit, args=("用户退出软件",), daemon=True).start()
            return
        if path == "/api/lifecycle/heartbeat":
            return self.send_json(lifecycle_heartbeat(self.read_json()))
        if path == "/api/lifecycle/closing":
            return self.send_json(lifecycle_closing(self.read_json()))
        return self.send_error_json("未知接口", 404)

    def handle_api_put(self, path):
        m = re.fullmatch(r"/api/profiles/([0-9a-f]{12})", path)
        if m:
            body = self.read_json()
            p = store.update_profile(m.group(1), body.get("name"), body.get("config"), body.get("note"))
            return self.send_json({"ok": True, "profile": p})
        if path == "/api/settings":
            body = self.read_json()
            return self.send_json({"ok": True, "settings": store.set_settings(body)})
        return self.send_error_json("未知接口", 404)

    def handle_api_delete(self, path):
        m = re.fullmatch(r"/api/profiles/([0-9a-f]{12})", path)
        if m:
            store.delete_profile(m.group(1))
            return self.send_json({"ok": True})
        m = re.fullmatch(r"/api/light-presets/([0-9a-f]{12})", path)
        if m:
            store.delete_light_preset(m.group(1))
            return self.send_json({"ok": True})
        return self.send_error_json("未知接口", 404)


def server_is_running() -> bool:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.35)
    try:
        return s.connect_ex((HOST, PORT)) == 0
    finally:
        s.close()


def resolve_edge_path() -> str:
    """定位系统自带 Edge（用于 --app 独立窗口模式）。找不到返回空串，调用方回退普通浏览器。"""
    for env in ("ProgramFiles(x86)", "ProgramFiles", "LocalAppData"):
        base = os.environ.get(env)
        if not base:
            continue
        candidate = os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")
        if os.path.isfile(candidate):
            return candidate
    return ""


def open_ui(app_mode: bool = True) -> None:
    """打开界面。app_mode=True 时用 Edge 应用窗口（无地址栏/标签栏，像独立软件）。"""
    url = f"http://{HOST}:{PORT}"
    if app_mode:
        edge = resolve_edge_path()
        if edge:
            try:
                subprocess.Popen([edge, f"--app={url}", "--window-size=1440,900"], close_fds=True)
                log(f"open app window: {edge}")
                return
            except Exception as e:
                log(f"app window failed, fallback to browser: {e}")
        else:
            log("msedge.exe not found, fallback to default browser")
    try:
        webbrowser.open(url)
    except Exception:
        pass


def main():
    global SERVER_REF
    os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
    argv = sys.argv[1:]
    want_open = "--open" in argv
    app_mode = "--browser" not in argv
    if "--check-launch" in argv:
        # 只打印解析结果，不启动服务也不开窗口（供验证用）
        print(f"edge={resolve_edge_path() or '(not found)'}")
        print(f"mode={'app' if app_mode else 'browser'}")
        print(f"url=http://{HOST}:{PORT}")
        return
    if want_open and server_is_running():
        open_ui(app_mode=app_mode)
        return
    try:
        httpd = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError:
        if want_open:
            open_ui(app_mode=app_mode)
        else:
            print("already running")
        return
    httpd.daemon_threads = True
    SERVER_REF = httpd
    print(f"键盘软件 {VERSION} running at http://{HOST}:{PORT}")
    log(f"server start {VERSION} port {PORT}")
    threading.Thread(target=_lifecycle_watchdog, daemon=True).start()
    if want_open:
        threading.Timer(0.9, open_ui, kwargs={"app_mode": app_mode}).start()
    try:
        httpd.serve_forever()
    finally:
        try:
            DEV.close()
        except Exception:
            pass
        log("server stop")


if __name__ == "__main__":
    main()
