"""Chuẩn bị dữ liệu bản đồ cho QH Map (chạy 1 lần trước khi đẩy lên GitHub Pages).

- KMZ ảnh dạng super-overlay (nhiều tile + Region/Lod): giải nén vào data/<id>/ để trình duyệt
  chỉ tải những tile đang nhìn thấy (nhẹ cho điện thoại).
- KMZ ảnh đơn lớn (1 GroundOverlay, ví dụ bản đồ hành chính 13720x6350 px): cắt thành
  kim tự tháp tile + doc.kml dạng super-overlay (gx:LatLonQuad cho từng tile).
- KMZ vector (đường, ranh): giữ nguyên .kmz (nén tốt hơn KML thuần).

Cách dùng:
    python tools/prepare_data.py data_src.json
data_src.json: danh sách {"id","name","group","src","mode":"unpack|tile|copy","visible","opacity"}
"""
import io
import json
import math
import shutil
import sys
import zipfile
import re
from pathlib import Path
from xml.sax.saxutils import escape

from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def unpack(src: Path, dst: Path):
    if dst.exists():
        shutil.rmtree(dst)
    dst.mkdir(parents=True)
    with zipfile.ZipFile(src) as z:
        for n in z.namelist():
            if n.endswith("/"):
                continue
            out = dst / n
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_bytes(z.read(n))
    # đổi tên KML gốc thành doc.kml nếu cần
    kmls = [p for p in dst.rglob("*.kml")]
    if not (dst / "doc.kml").exists() and kmls:
        kmls[0].rename(dst / "doc.kml")


def _lerp_quad(q, u, v):
    """q = [LL, LR, UR, UL] (lon, lat); u: 0..1 trái->phải, v: 0..1 trên->dưới."""
    ll, lr, ur, ul = q
    top = (ul[0] + (ur[0] - ul[0]) * u, ul[1] + (ur[1] - ul[1]) * u)
    bot = (ll[0] + (lr[0] - ll[0]) * u, ll[1] + (lr[1] - ll[1]) * u)
    return (top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v)


def tile_single_overlay(src: Path, dst: Path, name: str, tile=512, quality=82):
    with zipfile.ZipFile(src) as z:
        kml = z.read([n for n in z.namelist() if n.endswith(".kml")][0]).decode("utf-8")
        href = re.search(r"<href>(.*?)</href>", kml, re.S).group(1).strip()
        img = Image.open(io.BytesIO(z.read(href))).convert("RGB")
    m = re.search(r"<gx:LatLonQuad>\s*<coordinates>(.*?)</coordinates>", kml, re.S)
    if m:
        pts = [tuple(map(float, c.split(",")[:2])) for c in m.group(1).split()]
    else:
        g = {k: float(re.search(rf"<{k}>(.*?)</{k}>", kml).group(1)) for k in ("north", "south", "east", "west")}
        pts = [(g["west"], g["south"]), (g["east"], g["south"]), (g["east"], g["north"]), (g["west"], g["north"])]
    if dst.exists():
        shutil.rmtree(dst)
    dst.mkdir(parents=True)
    W, H = img.size
    K = max(0, math.ceil(math.log2(max(W, H) / tile)))
    levels = []
    for k in range(K + 1):
        s = 2 ** (k - K)
        w, h = max(1, round(W * s)), max(1, round(H * s))
        levels.append((img if s == 1 else img.resize((w, h), Image.LANCZOS), w, h))

    def node(k, i, j, indent):
        im, w, h = levels[k]
        x0, y0 = i * tile, j * tile
        if x0 >= w or y0 >= h:
            return ""
        x1, y1 = min(w, x0 + tile), min(h, y0 + tile)
        fn = f"t{k}_{i}_{j}.jpg"
        im.crop((x0, y0, x1, y1)).save(dst / fn, quality=quality, optimize=True)
        u0, u1, v0, v1 = x0 / w, x1 / w, y0 / h, y1 / h
        quad = [_lerp_quad(pts, u0, v1), _lerp_quad(pts, u1, v1), _lerp_quad(pts, u1, v0), _lerp_quad(pts, u0, v0)]
        lons, lats = [p[0] for p in quad], [p[1] for p in quad]
        minlod = 0 if k == 0 else 256
        maxlod = -1 if k == K else 1024
        pad = " " * indent
        coords = " ".join(f"{a:.9f},{b:.9f},0" for a, b in quad)
        s = (f"{pad}<Folder><name>{fn}</name>\n"
             f"{pad} <Region><LatLonAltBox><north>{max(lats):.9f}</north><south>{min(lats):.9f}</south>"
             f"<east>{max(lons):.9f}</east><west>{min(lons):.9f}</west></LatLonAltBox>"
             f"<Lod><minLodPixels>{minlod}</minLodPixels><maxLodPixels>{maxlod}</maxLodPixels></Lod></Region>\n"
             f"{pad} <GroundOverlay><drawOrder>{k + 1}</drawOrder><Icon><href>{fn}</href></Icon>"
             f"<gx:LatLonQuad><coordinates>{coords}</coordinates></gx:LatLonQuad></GroundOverlay>\n")
        if k < K:
            for dj in (0, 1):
                for di in (0, 1):
                    s += node(k + 1, i * 2 + di, j * 2 + dj, indent + 2)
        return s + f"{pad}</Folder>\n"

    body = node(0, 0, 0, 1)
    doc = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<kml xmlns="http://www.opengis.net/kml/2.2" xmlns:gx="http://www.google.com/kml/ext/2.2">\n'
           f'<Document><name>{escape(name)}</name>\n{body}</Document></kml>\n')
    (dst / "doc.kml").write_text(doc, encoding="utf-8")


def main(cfg_path):
    cfg = json.loads(Path(cfg_path).read_text(encoding="utf-8"))
    DATA.mkdir(exist_ok=True)
    catalog = []
    for it in cfg:
        src = Path(it["src"])
        mode = it["mode"]
        if mode == "copy":
            dst = DATA / f"{it['id']}.kmz"
            shutil.copyfile(src, dst)
            url, typ = f"data/{it['id']}.kmz", "kmz"
        else:
            dst = DATA / it["id"]
            (unpack if mode == "unpack" else lambda s, d: tile_single_overlay(s, d, it["name"]))(src, dst)
            url, typ = f"data/{it['id']}/doc.kml", "kml"
        entry = {k: it[k] for k in it if k not in ("src", "mode")}
        entry.update(url=url, type=typ)
        catalog.append(entry)
        size = sum(p.stat().st_size for p in (dst.rglob("*") if dst.is_dir() else [dst]))
        print(f"{it['id']:<14} {mode:<7} {size / 1e6:7.1f} MB")
    js = json.dumps(catalog, ensure_ascii=False, indent=1)
    (DATA / "catalog.json").write_text(js, encoding="utf-8")
    (DATA / "catalog.js").write_text("/* Danh mục lớp bản đồ có sẵn – sinh bởi tools/prepare_data.py */\nwindow.QH_CATALOG = " + js + ";\n",
                                     encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
