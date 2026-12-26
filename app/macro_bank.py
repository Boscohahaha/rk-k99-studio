"""K99 板载宏区编解码。

格式来自原厂 Web 驱动 setMacro/getMacro 的实测代码：
- 宏区共 2048 字节；
- 前 64 字节是 32 个槽位的 uint16 地址表（小端）；
- 第 64..67 字节固定为 00 00 80 00；
- 第 68 字节起是动作区；
- 每个宏：uint16 动作数 + 2 字节保留 + N 个 4 字节动作；
- 每个动作：uint16 延时(ms) + 类型/状态 + 键码。

类型/状态字节：
  bit7 = 是否最后一个动作
  bit6 = 1 按下 / 0 抬起
  bit0..5 = 1 修饰键 / 2 普通键 / 3 鼠标
修饰键的键码字节是 1 << (HID usage - 224)。
"""
from __future__ import annotations

import struct
from typing import Iterable

BANK_SIZE = 2048
SLOT_COUNT = 32
HEADER_SIZE = 68
EMPTY_ADDR = 64


class MacroFormatError(ValueError):
    pass


def _norm_action(action: dict, is_last: bool) -> bytes:
    delay = max(0, min(65535, int(action.get("delay") or 0)))
    code = int(action.get("code") or 0)
    kind = (action.get("kind") or "key").lower()
    down = bool(action.get("down", True))
    if kind == "modifier" or 224 <= code <= 231:
        base = 1
        code_byte = 1 << (code & 0x0F)
    elif kind == "mouse":
        base = 3
        code_byte = code & 0xFF
    else:
        base = 2
        code_byte = code & 0xFF
    status = base | (0x40 if down else 0) | (0x80 if is_last else 0)
    return struct.pack("<HBB", delay, status, code_byte)


def encode_bank(slots: Iterable[dict]) -> bytes:
    """把宏槽位编码成 2048 字节板载宏区。

    slots 中每项: {"id": 0..31, "actions": [{"delay","code","down","kind"}]}
    返回的字节可直接传给 K99Device.set_macro。
    """
    by_id: dict[int, list[dict]] = {}
    for slot in slots:
        sid = int(slot.get("id", -1))
        if not 0 <= sid < SLOT_COUNT:
            raise MacroFormatError(f"宏槽位超出范围：{sid}")
        actions = list(slot.get("actions") or [])
        if len(actions) > 255:
            raise MacroFormatError(f"M{sid + 1} 动作超过 255 条")
        if actions:
            by_id[sid] = actions

    offsets = [EMPTY_ADDR] * SLOT_COUNT
    blocks: list[bytes] = []
    cursor = HEADER_SIZE
    for sid in range(SLOT_COUNT):
        actions = by_id.get(sid)
        if not actions:
            continue
        body = bytearray()
        body += struct.pack("<HH", len(actions), 0)
        for i, action in enumerate(actions):
            body += _norm_action(action, i == len(actions) - 1)
        if cursor + len(body) > BANK_SIZE:
            raise MacroFormatError("宏内容超过 2048 字节板载空间")
        offsets[sid] = cursor
        blocks.append(bytes(body))
        cursor += len(body)

    out = bytearray(BANK_SIZE)
    struct.pack_into("<32H", out, 0, *offsets)
    out[64:68] = b"\x00\x00\x80\x00"
    pos = HEADER_SIZE
    for block in blocks:
        out[pos:pos + len(block)] = block
        pos += len(block)
    return bytes(out)


def _decode_action(raw: bytes) -> dict:
    if len(raw) < 4:
        raise MacroFormatError("宏动作长度不足 4 字节")
    delay, status, code_byte = struct.unpack("<HBB", raw[:4])
    base = status & 0x3F
    if base == 1:
        # 修饰键位图：bit0..7 对应 HID 224..231
        bit = (code_byte & 0xFF).bit_length() - 1
        code = 224 + max(0, min(7, bit))
        kind = "modifier"
    elif base == 3:
        code = code_byte
        kind = "mouse"
    else:
        code = code_byte
        kind = "key"
    return {
        "delay": delay,
        "code": code,
        "down": bool(status & 0x40),
        "kind": kind,
        "last": bool(status & 0x80),
    }


def decode_bank(raw: bytes) -> list[dict]:
    """把宏区解析成 32 个槽位；空槽位返回 actions=[]。"""
    data = bytes(raw or b"")
    if len(data) < HEADER_SIZE:
        data = data.ljust(BANK_SIZE, b"\x00")
    slots = []
    for sid in range(SLOT_COUNT):
        addr = struct.unpack_from("<H", data, sid * 2)[0]
        slot = {"id": sid, "actions": [], "address": addr}
        if addr in (0, EMPTY_ADDR, 0xFFFF) or addr + 4 > len(data):
            slots.append(slot)
            continue
        count = struct.unpack_from("<H", data, addr)[0]
        if count <= 0 or count > 255 or addr + 4 + count * 4 > len(data):
            slots.append(slot)
            continue
        actions = []
        for i in range(count):
            action = _decode_action(data[addr + 4 + i * 4: addr + 8 + i * 4])
            actions.append(action)
        slot["actions"] = actions
        slot["size"] = 4 + count * 4
        slots.append(slot)
    return slots


def used_bytes(raw: bytes) -> int:
    data = bytes(raw or b"")
    end = HEADER_SIZE
    for slot in decode_bank(data):
        if slot.get("address") not in (None, 0, EMPTY_ADDR, 0xFFFF):
            end = max(end, slot["address"] + int(slot.get("size") or 4))
    return end


if __name__ == "__main__":
    demo = [
        {"id": 0, "actions": [
            {"delay": 10, "code": 4, "down": True, "kind": "key"},
            {"delay": 20, "code": 4, "down": False, "kind": "key"},
            {"delay": 5, "code": 225, "down": True, "kind": "modifier"},
        ]},
        {"id": 3, "actions": [
            {"delay": 1, "code": 1, "down": True, "kind": "mouse"},
            {"delay": 2, "code": 1, "down": False, "kind": "mouse"},
        ]},
    ]
    bank = encode_bank(demo)
    parsed = decode_bank(bank)
    assert parsed[0]["actions"][0] == {
        "delay": 10, "code": 4, "down": True, "kind": "key", "last": False}
    assert parsed[0]["actions"][2]["code"] == 225
    assert parsed[0]["actions"][2]["kind"] == "modifier"
    assert parsed[3]["actions"][0]["kind"] == "mouse"
    assert all(not s["actions"] for s in parsed[1:3])
    assert len(bank) == BANK_SIZE
    print("macro_bank self-test ok")
