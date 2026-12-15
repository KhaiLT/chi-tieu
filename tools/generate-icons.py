"""Vẽ icon app (tờ hoá đơn + đồng xu ₫ cam) ở các kích thước cần cho iPhone/PWA.

Hoá đơn = ghi chép khoản chi, đồng xu ₫ = tiền: nhìn là biết app chi tiêu, kể cả ở cỡ 32px.
Chạy: python3 tools/generate-icons.py   (cần Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
S = 1024  # toạ độ thiết kế
K = 2     # vẽ gấp đôi rồi thu nhỏ: Pillow không khử răng cưa đa giác
BG, PAPER, LINE, ACCENT = "#111214", "#e9eaec", "#8b9098", "#ff4f00"


class Pen:
    def __init__(self, img: Image.Image) -> None:
        self.d = ImageDraw.Draw(img)

    def rect(self, box, r, fill) -> None:
        self.d.rounded_rectangle([v * K for v in box], radius=r * K, fill=fill)

    def circle(self, cx, cy, r, fill=None, outline=None, width=0) -> None:
        self.d.ellipse([(cx - r) * K, (cy - r) * K, (cx + r) * K, (cy + r) * K],
                       fill=fill, outline=outline, width=int(width * K))

    def poly(self, pts, fill) -> None:
        self.d.polygon([(x * K, y * K) for x, y in pts], fill=fill)


def draw_dong(p: Pen, cx: float, cy: float, h: float, fill: str) -> None:
    """Ký hiệu ₫ dựng bằng hình khối (không phụ thuộc font trên máy): bụng tròn, thân, gạch ngang, gạch chân."""
    st = 0.13 * h
    rb = 0.27 * h
    bx, by = cx - 0.1 * h, cy + 0.12 * h
    p.circle(bx, by, rb, outline=fill, width=st)
    sx = bx + rb - st
    p.rect([sx, cy - 0.44 * h, sx + st, by + rb], st * 0.3, fill)
    p.rect([sx - 0.15 * h, cy - 0.34 * h, sx + st + 0.08 * h, cy - 0.26 * h], 0.03 * h, fill)
    p.rect([bx - rb, cy + 0.5 * h, sx + st, cy + 0.58 * h], 0.03 * h, fill)


def draw_receipt(p: Pen, x0, x1, y0, y1, teeth=6, depth=34) -> None:
    p.rect([x0, y0, x1, y1], 44, PAPER)
    w = (x1 - x0) / teeth
    pts = [(x0, y1 - 60)]
    for i in range(teeth):
        pts += [(x0 + w * i, y1), (x0 + w * (i + 0.5), y1 + depth)]
    pts += [(x1, y1), (x1, y1 - 60)]
    p.poly(pts, PAPER)


def draw_master() -> Image.Image:
    img = Image.new("RGB", (S * K, S * K), BG)
    p = Pen(img)
    draw_receipt(p, 236, 656, 190, 744)
    for y, w in [(292, 236), (372, 172), (452, 204)]:
        p.rect([300, y, 300 + w, y + 36], 18, LINE)
    cx, cy = 716, 704
    p.circle(cx, cy, 190, fill=BG)  # viền nền tách đồng xu khỏi tờ hoá đơn
    p.circle(cx, cy, 160, fill=ACCENT)
    draw_dong(p, cx + 6, cy - 6, 230, BG)
    return img.resize((S, S), Image.LANCZOS)


def maskable(master: Image.Image) -> Image.Image:
    """Android cắt icon theo hình tròn/giọt nước: thu nhỏ còn 76% để nằm trọn trong vùng an toàn."""
    inner = int(S * 0.76)
    out = Image.new("RGB", (S, S), BG)
    out.paste(master.resize((inner, inner), Image.LANCZOS), ((S - inner) // 2, (S - inner) // 2))
    return out


def main() -> None:
    OUT.mkdir(exist_ok=True)
    master = draw_master()
    targets = {
        "apple-touch-icon.png": (master, 180),
        "icon-192.png": (master, 192),
        "icon-512.png": (master, 512),
        "icon-maskable-512.png": (maskable(master), 512),
        "favicon-32.png": (master, 32),
    }
    for name, (img, size) in targets.items():
        img.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
        print("ghi", OUT / name)


if __name__ == "__main__":
    main()
