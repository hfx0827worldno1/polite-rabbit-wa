"""从 Mac 原版兔兔 PNG 生成 Windows 托盘图和多尺寸 ICO。只读原图，不改 polite-rabbit-wa。"""
from __future__ import annotations

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / "polite-rabbit-wa" / "assets" / "polite_rabbit_icon.png"
OUT_DIR = ROOT / "assets"
SIZES = (16, 32, 48, 64, 128, 256)


def _paeth(a: int, b: int, c: int) -> int:
    estimate = a + b - c
    da, db, dc = abs(estimate - a), abs(estimate - b), abs(estimate - c)
    if da <= db and da <= dc:
        return a
    if db <= dc:
        return b
    return c


def read_png(path: Path):
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("不是 PNG")
    pos = 8
    width = height = None
    color = None
    compressed = b""
    while pos + 8 <= len(data):
        length = struct.unpack(">I", data[pos:pos + 4])[0]
        kind = data[pos + 4:pos + 8]
        chunk = data[pos + 8:pos + 8 + length]
        pos += 12 + length
        if kind == b"IHDR":
            width, height, bit, color, comp, filt, inter = struct.unpack(">IIBBBBB", chunk)
            if bit != 8 or color not in (2, 6) or comp or filt or inter:
                raise ValueError("只接受 8 位非隔行 RGB/RGBA PNG")
        elif kind == b"IDAT":
            compressed += chunk
        elif kind == b"IEND":
            break
    if not width or not height:
        raise ValueError("PNG 缺少尺寸")
    channels = 4 if color == 6 else 3
    raw = zlib.decompress(compressed)
    stride = width * channels
    rows = []
    index = 0
    previous = bytearray(stride)
    for _y in range(height):
        filter_type = raw[index]
        index += 1
        row = bytearray(raw[index:index + stride])
        index += stride
        for x in range(stride):
            left = row[x - channels] if x >= channels else 0
            up = previous[x]
            up_left = previous[x - channels] if x >= channels else 0
            if filter_type == 1:
                row[x] = (row[x] + left) & 255
            elif filter_type == 2:
                row[x] = (row[x] + up) & 255
            elif filter_type == 3:
                row[x] = (row[x] + ((left + up) // 2)) & 255
            elif filter_type == 4:
                row[x] = (row[x] + _paeth(left, up, up_left)) & 255
            elif filter_type != 0:
                raise ValueError(f"不认识的 PNG 过滤 {filter_type}")
        if channels == 3:
            expanded = bytearray(width * 4)
            for x in range(width):
                expanded[x * 4:x * 4 + 3] = row[x * 3:x * 3 + 3]
                expanded[x * 4 + 3] = 255
            row = expanded
        previous = row
        rows.append(bytes(row))
    return width, height, rows


def scale(rows, width: int, height: int, size: int):
    output = []
    for y in range(size):
        sy = min(height - 1, y * height // size)
        src = rows[sy]
        row = bytearray(size * 4)
        for x in range(size):
            sx = min(width - 1, x * width // size)
            row[x * 4:x * 4 + 4] = src[sx * 4:sx * 4 + 4]
        output.append(bytes(row))
    return output


def write_png(size: int, rows) -> bytes:
    def chunk(tag: bytes, payload: bytes) -> bytes:
        return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + row for row in rows)
    ihdr = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def write_ico(pngs) -> bytes:
    count = len(pngs)
    header = struct.pack("<HHH", 0, 1, count)
    entries = b""
    blobs = b""
    offset = 6 + 16 * count
    for size, blob in pngs:
        edge = 0 if size >= 256 else size
        entries += struct.pack("<BBBBHHII", edge, edge, 0, 0, 1, 32, len(blob), offset)
        offset += len(blob)
        blobs += blob
    return header + entries + blobs


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pngs = []
    try:
        from PIL import Image
        image = Image.open(SOURCE).convert("RGBA")
        for size in SIZES:
            resized = image.resize((size, size), Image.Resampling.LANCZOS)
            blob_path = OUT_DIR / f"_tmp_{size}.png"
            resized.save(blob_path, format="PNG")
            pngs.append((size, blob_path.read_bytes()))
            blob_path.unlink()
        pngs_by_size = dict(pngs)
    except ImportError:
        width, height, rows = read_png(SOURCE)
        pngs = [(size, write_png(size, scale(rows, width, height, size))) for size in SIZES]
        pngs_by_size = dict(pngs)
    (OUT_DIR / "polite_rabbit_64.png").write_bytes(pngs_by_size[64])
    ico = write_ico(pngs)
    (OUT_DIR / "polite_rabbit.ico").write_bytes(ico)
    print(f"ico={OUT_DIR / 'polite_rabbit.ico'} bytes={len(ico)} png64={len(pngs_by_size[64])}")


if __name__ == "__main__":
    main()
