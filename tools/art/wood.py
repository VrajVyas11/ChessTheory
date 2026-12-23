"""Makes the board's wood textures (src/board/wood/*.webp). Needs numpy and Pillow.

    python tools/art/wood.py
"""
import os
import numpy as np
from PIL import Image

N = 1024
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "src", "board", "wood")


def noise(rng, cols, rows):
    """Smooth noise, stretched to the texture: few rows and many columns give upright fibres. Tiles on both axes."""
    g = rng.random((rows, cols)).astype("float32")
    g = np.pad(g, 3, mode="wrap")
    im = Image.fromarray(g, "F").resize((int(N * (cols + 6) / cols), int(N * (rows + 6) / rows)), Image.BICUBIC)
    a = np.asarray(im)
    y, x = int(3 * N / rows), int(3 * N / cols)
    a = a[y:y + N, x:x + N]
    return (a - a.mean()) / (a.std() + 1e-6)


def wood(seed, dark, mid, light, rings, ring_depth, fibre, pores, pore_depth):
    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, N, endpoint=False)[None, :]
    warp = 0.028 * noise(rng, 5, 2) + 0.010 * noise(rng, 11, 4)
    phase = (x + warp) * rings
    ring = (phase % 1.0)
    ring = np.where(ring < 0.82, ring / 0.82, (1 - ring) / 0.18) ** 1.6      # slow darkening, sharp edge: a growth ring
    t = 0.55 - ring_depth * (ring - 0.4)
    t += fibre * (0.55 * noise(rng, 340, 9) + 0.45 * noise(rng, 150, 5)) + 0.055 * noise(rng, 6, 3)
    p = noise(rng, 512, 46)
    t -= pore_depth * np.clip(p - pores, 0, 1.2)                               # short dark pores
    t = np.clip(t, 0, 1)[..., None]
    c = [np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], "float32") for h in (dark, mid, light)]
    rgb = np.where(t < 0.5, c[0] + (c[1] - c[0]) * t * 2, c[1] + (c[2] - c[1]) * (t - 0.5) * 2)
    return Image.fromarray(np.clip(rgb, 0, 255).astype("uint8"))


os.makedirs(OUT, exist_ok=True)
maple = wood(7, "#c79f68", "#e6c795", "#f4deb6", 9, 0.20, 0.050, 1.7, 0.10)
walnut = wood(21, "#5c3721", "#996442", "#bb845a", 12, 0.34, 0.075, 1.25, 0.26)
frame = wood(33, "#1f110a", "#3d2417", "#573524", 10, 0.36, 0.080, 1.2, 0.28)
for name, im in (("maple", maple), ("walnut", walnut), ("frame", frame)):
    im.save(os.path.join(OUT, name + ".webp"), quality=80, method=6)
    print(name, im.resize((1, 1), Image.BOX).getpixel((0, 0)), os.path.getsize(os.path.join(OUT, name + ".webp")) // 1024, "KB")
sheet = Image.new("RGB", (N * 3 // 2, N // 2))
for i, im in enumerate((maple, walnut, frame)):
    sheet.paste(im.resize((N // 2, N // 2)), (i * N // 2, 0))
sheet.save(os.path.join(os.environ.get("TEMP", "."), "wood-sheet.png"))
