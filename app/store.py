"""本地配置仓库：每个配置独立文件保存，绝不覆盖其它预设。"""
from __future__ import annotations

import json
import os
import re
import shutil
import tempfile
import time
import threading
import uuid
from typing import Optional

APP_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE_DATA = os.path.join(APP_ROOT, "data")
LOCATION_PATH = os.path.join(BASE_DATA, "location.json")
PATH_LOCK = threading.RLock()

DEFAULT_DATA_ROOT = BASE_DATA
DEFAULT_PRESET_ROOT = BASE_DATA
DATA_ROOT = DEFAULT_DATA_ROOT
PRESET_ROOT = DEFAULT_PRESET_ROOT
PROFILE_DIR = os.path.join(DATA_ROOT, "profiles")
LIGHT_DIR = os.path.join(DATA_ROOT, "light_presets")
BACKUP_DIR = os.path.join(DATA_ROOT, "backups")
TRASH_DIR = os.path.join(DATA_ROOT, "trash")
SETTINGS_PATH = os.path.join(DATA_ROOT, "settings.json")
LOG_PATH = os.path.join(DATA_ROOT, "app.log")


def _norm_path(path: str) -> str:
    return os.path.normpath(os.path.abspath(os.path.expanduser(str(path or ""))))


def _read_location() -> dict:
    try:
        with open(LOCATION_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _apply_paths(data_root: str | None = None, preset_root: str | None = None) -> None:
    """重新计算所有存储路径。调用方必须持有 PATH_LOCK。"""
    global DATA_ROOT, PRESET_ROOT, PROFILE_DIR, LIGHT_DIR, BACKUP_DIR, TRASH_DIR, SETTINGS_PATH, LOG_PATH
    DATA_ROOT = _norm_path(data_root or DEFAULT_DATA_ROOT)
    PRESET_ROOT = _norm_path(preset_root or DATA_ROOT)
    PROFILE_DIR = os.path.join(PRESET_ROOT, "profiles")
    LIGHT_DIR = os.path.join(PRESET_ROOT, "light_presets")
    BACKUP_DIR = os.path.join(DATA_ROOT, "backups")
    TRASH_DIR = os.path.join(DATA_ROOT, "trash")
    SETTINGS_PATH = os.path.join(DATA_ROOT, "settings.json")
    LOG_PATH = os.path.join(DATA_ROOT, "app.log")
    for d in (PROFILE_DIR, LIGHT_DIR, BACKUP_DIR, TRASH_DIR):
        os.makedirs(d, exist_ok=True)


_loc = _read_location()
_apply_paths(_loc.get("data_root"), _loc.get("preset_root"))


def paths() -> dict:
    """返回界面展示与打开目录所需的当前路径。"""
    with PATH_LOCK:
        return {
            "app_root": APP_ROOT,
            "base_data": BASE_DATA,
            "data_root": DATA_ROOT,
            "preset_root": PRESET_ROOT,
            "profile_dir": PROFILE_DIR,
            "light_dir": LIGHT_DIR,
            "backup_dir": BACKUP_DIR,
            "trash_dir": TRASH_DIR,
            "settings_path": SETTINGS_PATH,
            "log_path": LOG_PATH,
        }



def now_str() -> str:
    return time.strftime("%Y-%m-%d %H:%M:%S")


def new_id() -> str:
    return uuid.uuid4().hex[:12]


def _atomic_write(path: str, obj) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".tmp_", dir=os.path.dirname(path))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=1)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            try:
                os.remove(tmp)
            except OSError:
                pass


def _read_json(path: str):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def _safe_name(name: str, fallback: str = "未命名配置") -> str:
    name = (name or "").strip()
    name = re.sub(r"[\r\n\t]+", " ", name)
    return name[:48] or fallback


def _hex_len(value: str, length: int) -> str:
    if not isinstance(value, str):
        value = ""
    value = re.sub(r"[^0-9a-fA-F]", "", value)
    value = value[: length * 2]
    return value.ljust(length * 2, "0")


def normalize_config(cfg: dict) -> dict:
    """接受 hex 或 keys 映射，输出统一结构。"""
    cfg = cfg or {}
    func_raw = _hex_len(cfg.get("func_raw", ""), 64)
    layers_in = cfg.get("layers") or {}
    layers = {}
    for layer in range(4):
        item = layers_in.get(str(layer), layers_in.get(layer))
        if item is None:
            continue
        if isinstance(item, dict):
            buf = bytearray(512)
            keys = item.get("keys", item)
            for k, v in keys.items():
                try:
                    idx = int(k)
                except (TypeError, ValueError):
                    continue
                if 0 <= idx < 128 and isinstance(v, dict):
                    buf[idx * 3] = int(v.get("type", 0)) & 255
                    buf[idx * 3 + 1] = int(v.get("code1", 0)) & 255
                    buf[idx * 3 + 2] = int(v.get("code2", 0)) & 255
            layers[str(layer)] = bytes(buf).hex()
        else:
            layers[str(layer)] = _hex_len(item or "", 512)
    out = {
        "func_raw": func_raw,
        "layers": layers,
        # 原厂逐键颜色：128 键 × 3 字节 RGB = 384 字节。
        # 旧版本曾按 512 字节保存，这里统一截断/补齐，避免写越界。
        "key_colors": _hex_len(cfg.get("key_colors", ""), 384) if cfg.get("key_colors") else "",
        "advanced": cfg.get("advanced") or {},
    }
    return out


def config_from_device(dev) -> dict:
    layers = {}
    for layer in range(4):
        layers[str(layer)] = dev.get_matrix(0, layer).hex()
    return {
        "func_raw": dev.get_func(0).hex(),
        "layers": layers,
        "key_colors": dev.get_key_colors(0).hex(),
        "advanced": {},
    }


def create_profile(name: str, config: dict, note: str = "", source: str = "manual") -> dict:
    pid = new_id()
    ts = now_str()
    profile = {
        "id": pid,
        "name": _safe_name(name),
        "note": note or "",
        "source": source,
        "created_at": ts,
        "updated_at": ts,
        "config": normalize_config(config),
    }
    _atomic_write(os.path.join(PROFILE_DIR, pid + ".json"), profile)
    return profile


def list_profiles() -> list[dict]:
    items = []
    for fn in os.listdir(PROFILE_DIR):
        if not fn.endswith(".json"):
            continue
        try:
            p = _read_json(os.path.join(PROFILE_DIR, fn))
            layers = p.get("config", {}).get("layers", {})
            remaps = 0
            if layers.get("0"):
                raw = bytes.fromhex(layers["0"])
                # 与常见默认键比对只做粗略统计，用于展示
                remaps = sum(1 for i in range(128) if raw[i*3:i*3+3] not in (b"\x00\x00\x00", b"\xf0\xf0\xf0"))
            items.append({
                "id": p["id"],
                "name": p.get("name", "未命名配置"),
                "note": p.get("note", ""),
                "source": p.get("source", "manual"),
                "created_at": p.get("created_at", ""),
                "updated_at": p.get("updated_at", ""),
                "key_count": remaps,
            })
        except Exception:
            continue
    items.sort(key=lambda x: x.get("updated_at", ""), reverse=True)
    return items


def get_profile(pid: str) -> Optional[dict]:
    if not pid or not re.fullmatch(r"[0-9a-f]{12}", pid):
        return None
    path = os.path.join(PROFILE_DIR, pid + ".json")
    if not os.path.exists(path):
        return None
    return _read_json(path)


def update_profile(pid: str, name: Optional[str] = None, config: Optional[dict] = None,
                   note: Optional[str] = None) -> dict:
    p = get_profile(pid)
    if not p:
        raise KeyError("配置不存在")
    if name is not None:
        p["name"] = _safe_name(name)
    if note is not None:
        p["note"] = note
    if config is not None:
        p["config"] = normalize_config(config)
    p["updated_at"] = now_str()
    _atomic_write(os.path.join(PROFILE_DIR, pid + ".json"), p)
    return p


def duplicate_profile(pid: str, name: Optional[str] = None) -> dict:
    p = get_profile(pid)
    if not p:
        raise KeyError("配置不存在")
    new_name = name or (p["name"] + " 副本")
    return create_profile(new_name, p["config"], p.get("note", ""), p.get("source", "manual"))


def delete_profile(pid: str) -> None:
    p = get_profile(pid)
    if not p:
        raise KeyError("配置不存在")
    src = os.path.join(PROFILE_DIR, pid + ".json")
    dst = os.path.join(TRASH_DIR, f"{pid}_{time.strftime('%Y%m%d_%H%M%S')}.json")
    shutil.move(src, dst)


def _light_kind(kind: str) -> str:
    kind = (kind or "").lower()
    if kind not in ("keyboard", "logo"):
        raise ValueError("灯效预设类型必须是 keyboard 或 logo")
    return kind


def create_light_preset(kind: str, name: str, func_raw: str, note: str = "",
                        key_colors: str = "") -> dict:
    """保存灯效参数；键盘预设可同时携带逐键 RGB，应用时一起恢复。"""
    kind = _light_kind(kind)
    pid = new_id()
    ts = now_str()
    preset = {
        "id": pid,
        "kind": kind,
        "name": _safe_name(name, "未命名灯效"),
        "note": note or "",
        "func_raw": _hex_len(func_raw, 64),
        # 只有键盘灯效才允许携带逐键颜色；空字符串表示该预设不碰颜色区。
        "key_colors": _hex_len(key_colors, 384) if (kind == "keyboard" and key_colors) else "",
        "created_at": ts,
        "updated_at": ts,
    }
    _atomic_write(os.path.join(LIGHT_DIR, pid + ".json"), preset)
    return preset


def list_light_presets() -> list[dict]:
    items = []
    for fn in os.listdir(LIGHT_DIR):
        if not fn.endswith(".json"):
            continue
        try:
            p = _read_json(os.path.join(LIGHT_DIR, fn))
            items.append({
                "id": p.get("id", ""),
                "kind": p.get("kind", "keyboard"),
                "name": p.get("name", "未命名灯效"),
                "note": p.get("note", ""),
                "func_raw": p.get("func_raw", ""),
                "key_colors": p.get("key_colors", ""),
                "created_at": p.get("created_at", ""),
                "updated_at": p.get("updated_at", ""),
            })
        except Exception:
            continue
    items.sort(key=lambda x: x.get("updated_at", ""), reverse=True)
    return items


def get_light_preset(pid: str) -> Optional[dict]:
    if not pid or not re.fullmatch(r"[0-9a-f]{12}", pid):
        return None
    path = os.path.join(LIGHT_DIR, pid + ".json")
    if not os.path.exists(path):
        return None
    return _read_json(path)


def delete_light_preset(pid: str) -> None:
    p = get_light_preset(pid)
    if not p:
        raise KeyError("灯效预设不存在")
    src = os.path.join(LIGHT_DIR, pid + ".json")
    dst = os.path.join(TRASH_DIR, f"light_{pid}_{time.strftime('%Y%m%d_%H%M%S')}.json")
    shutil.move(src, dst)


def save_light_apply_backup(kind: str, before_func: str, after_func: str,
                            before_key_colors: str = "", after_key_colors: str = "") -> str:
    name = "light_apply_" + time.strftime("%Y%m%d_%H%M%S") + "_" + uuid.uuid4().hex[:4] + ".json"
    path = os.path.join(BACKUP_DIR, name)
    _atomic_write(path, {
        "created_at": now_str(),
        "reason": "light_apply",
        "kind": kind,
        "before_func": before_func,
        "after_func": after_func,
        "before_key_colors": before_key_colors,
        "after_key_colors": after_key_colors,
    })
    return path


def export_profile(pid: str) -> dict:
    p = get_profile(pid)
    if not p:
        raise KeyError("配置不存在")
    return {
        "app": "RK K99 Studio",
        "version": 1,
        "exported_at": now_str(),
        "profile": {
            "name": p["name"],
            "note": p.get("note", ""),
            "config": p["config"],
        },
    }


def import_profile(payload: dict) -> dict:
    prof = payload.get("profile") if isinstance(payload, dict) else None
    if not prof or not isinstance(prof.get("config"), dict):
        raise ValueError("不是有效的配置文件")
    return create_profile(prof.get("name", "导入的配置"), prof["config"], prof.get("note", ""), "imported")


def save_apply_backup(profile_name: str, before: dict, after: dict) -> str:
    name = "apply_" + time.strftime("%Y%m%d_%H%M%S") + "_" + uuid.uuid4().hex[:4] + ".json"
    path = os.path.join(BACKUP_DIR, name)
    _atomic_write(path, {
        "created_at": now_str(),
        "reason": "apply",
        "profile_name": profile_name,
        "before": before,
        "after": after,
    })
    return path


def save_device_snapshot(config: dict, name: str = "") -> dict:
    return create_profile(name or ("键盘快照 " + time.strftime("%Y-%m-%d %H:%M")), config, "自动记录键盘当前配置", "snapshot")


def list_backups() -> list[dict]:
    out = []
    for fn in sorted(os.listdir(BACKUP_DIR), reverse=True):
        if not fn.endswith(".json"):
            continue
        path = os.path.join(BACKUP_DIR, fn)
        try:
            data = _read_json(path)
            out.append({
                "file": fn,
                "created_at": data.get("created_at", ""),
                "reason": data.get("reason", ""),
                "profile_name": data.get("profile_name", ""),
                "size": os.path.getsize(path),
            })
        except Exception:
            continue
    return out


def get_settings() -> dict:
    if os.path.exists(SETTINGS_PATH):
        try:
            return _read_json(SETTINGS_PATH)
        except Exception:
            pass
    return {}


def set_settings(patch: dict) -> dict:
    s = get_settings()
    s.update(patch or {})
    _atomic_write(SETTINGS_PATH, s)
    return s


def _validate_user_dir(raw: str, label: str) -> str:
    """校验新的保存目录；拒绝 C 盘与软件源码目录，避免误改原文件。"""
    path = _norm_path(raw)
    if not path or path == os.path.abspath(os.sep):
        raise ValueError(f"{label}不能为空")
    drive, _ = os.path.splitdrive(path)
    if drive.upper().startswith("C:"):
        raise ValueError(f"{label}不能放在 C 盘，请选择 D 盘或其它数据盘")
    if path == _norm_path(APP_ROOT):
        raise ValueError(f"{label}不能直接使用软件安装目录")
    app_dir = _norm_path(os.path.join(APP_ROOT, "app"))
    if path == app_dir or path.startswith(app_dir + os.sep):
        raise ValueError(f"{label}不能放在软件源码目录 app 内")
    if os.path.exists(path) and not os.path.isdir(path):
        raise ValueError(f"{label}指向的是文件，请选择文件夹")
    os.makedirs(path, exist_ok=True)
    return path


def _copy_file_safe(src: str, dst_dir: str) -> bool:
    """复制一个文件；同名但内容不同时加时间戳，绝不覆盖用户已有文件。"""
    os.makedirs(dst_dir, exist_ok=True)
    name = os.path.basename(src)
    dst = os.path.join(dst_dir, name)
    if os.path.exists(dst):
        try:
            if os.path.getsize(src) == os.path.getsize(dst):
                return False
        except OSError:
            pass
        stem, ext = os.path.splitext(name)
        dst = os.path.join(dst_dir, f"{stem}_migrated_{time.strftime('%Y%m%d_%H%M%S')}{ext}")
    shutil.copy2(src, dst)
    return True


def _copy_tree_safe(src_dir: str, dst_dir: str) -> int:
    copied = 0
    if not os.path.isdir(src_dir):
        return copied
    os.makedirs(dst_dir, exist_ok=True)
    for root, _dirs, files in os.walk(src_dir):
        rel = os.path.relpath(root, src_dir)
        target = dst_dir if rel == "." else os.path.join(dst_dir, rel)
        os.makedirs(target, exist_ok=True)
        for fn in files:
            if _copy_file_safe(os.path.join(root, fn), target):
                copied += 1
    return copied


def _write_location(data_root: str, preset_root: str) -> None:
    os.makedirs(BASE_DATA, exist_ok=True)
    _atomic_write(LOCATION_PATH, {
        "data_root": _norm_path(data_root),
        "preset_root": _norm_path(preset_root),
        "updated_at": now_str(),
    })


def change_preset_root(raw_path: str) -> dict:
    """把配置/灯效预设复制到新目录并切换；旧目录保留不删。"""
    with PATH_LOCK:
        new_root = _validate_user_dir(raw_path, "预设保存路径")
        if new_root == PRESET_ROOT:
            return {"changed": False, "copied": 0, "paths": paths()}
        copied = _copy_tree_safe(PROFILE_DIR, os.path.join(new_root, "profiles"))
        copied += _copy_tree_safe(LIGHT_DIR, os.path.join(new_root, "light_presets"))
        _write_location(DATA_ROOT, new_root)
        _apply_paths(DATA_ROOT, new_root)
        return {"changed": True, "copied": copied, "paths": paths()}


def change_data_root(raw_path: str) -> dict:
    """把软件数据（设置/备份/回收站）复制到新目录并切换；旧目录保留不删。

    如果预设目录仍是默认值（跟随数据目录），会一并跟随迁移；如果用户
    单独设置过预设目录，则保持该自定义目录不变。
    """
    with PATH_LOCK:
        new_root = _validate_user_dir(raw_path, "软件数据路径")
        old_data_root = DATA_ROOT
        old_preset_root = PRESET_ROOT
        if new_root == old_data_root:
            return {"changed": False, "copied": 0, "paths": paths()}
        preset_follows_data = _norm_path(old_preset_root) == _norm_path(old_data_root)
        new_preset_root = new_root if preset_follows_data else old_preset_root
        copied = 0
        # 设置文件要在切换前复制，否则语言等偏好会丢失。
        if os.path.exists(SETTINGS_PATH):
            if _copy_file_safe(SETTINGS_PATH, new_root):
                copied += 1
        for folder in ("backups", "trash"):
            copied += _copy_tree_safe(os.path.join(old_data_root, folder), os.path.join(new_root, folder))
        # 默认预设跟随数据目录时，把配置与灯效也带过去。
        if preset_follows_data:
            copied += _copy_tree_safe(PROFILE_DIR, os.path.join(new_root, "profiles"))
            copied += _copy_tree_safe(LIGHT_DIR, os.path.join(new_root, "light_presets"))
        _write_location(new_root, new_preset_root)
        _apply_paths(new_root, new_preset_root)
        return {"changed": True, "copied": copied, "paths": paths()}

