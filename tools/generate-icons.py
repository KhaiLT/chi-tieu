"""Vẽ icon app (thanh đo + kim cam) ở các kích thước cần cho iPhone/PWA.

Chạy: python3 tools/generate-icons.py   (cần Pillow)
"""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "icons"
S = 1024  # vẽ to rồi thu nhỏ để viền mịn
BG, TRACK, FILL, TICK, NEEDLE = "#111214", "#34373c", "#e9eaec", "#7a7e86", "#ff4f00"


def draw_master() -> Image.Image:
    img = Image.new("RGB", (S, S), BG)
    d = ImageDraw.Draw(img)
    x0, x1, y0, y1 = 200, 824, 500, 610
    # vạch chia phía trên thanh đo
    for i in range(11):
        x = x0 + (x1 - x0) * i / 10
        top = 410 if i % 5 == 0 else 440
        d.rounded_rectangle([x - 5, top, x + 5, 470], radius=5, fill=TICK)
    d.rounded_rectangle([x0, y0, x1, y1], radius=26, fill=TRACK)
    fx = x0 + (x1 - x0) * 0.62
    d.rounded_rectangle([x0, y0, fx, y1], radius=26, fill=FILL)
    d.rectangle([fx - 30, y0, fx, y1], fill=FILL)
    # kim chỉ màu cam + đầu tam giác
    d.rounded_rectangle([fx - 14, 380, fx + 14, 670], radius=10, fill=NEEDLE)
    d.polygon([(fx - 40, 340), (fx + 40, 340), (fx, 400)], fill=NEEDLE)
    return img


def main() -> None:
    OUT.mkdir(exist_ok=True)
    master = draw_master()
    sizes = {
        "apple-touch-icon.png": 180,
        "icon-192.png": 192,
        "icon-512.png": 512,
        "icon-maskable-512.png": 512,
        "favicon-32.png": 32,
    }
    for name, size in sizes.items():
        master.resize((size, size), Image.LANCZOS).save(OUT / name, optimize=True)
        print("ghi", OUT / name)


if __name__ == "__main__":
    main()
