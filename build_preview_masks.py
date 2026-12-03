"""Bundle collision silhouettes for offline comparisons of the two art folders."""

import base64
import gzip
import json
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops


ROOT = Path(__file__).resolve().parent
ITEMS = Path("RoomSortOffline/Items")
ORIGINAL = ROOT / "Art" / "Original" / ITEMS
NEW = ROOT / "Art" / "New" / ITEMS


def read_alpha(path):
    with Image.open(path) as image:
        return image.convert("RGBA").getchannel("A")


def art_masks(alpha):
    full_alpha = alpha.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    # Preserve the alpha values used by bilinear interpolation in the Unity cover test.
    pixels = base64.b64encode(zlib.compress(full_alpha.tobytes(), level=6)).decode("ascii")
    alpha = alpha.copy()
    alpha.thumbnail((40, 40))
    bits = bytearray((alpha.width * alpha.height + 7) // 8)
    for index, value in enumerate(alpha.tobytes()):
        if value > 32:
            bits[index // 8] |= 1 << (index % 8)
    return [alpha.width, alpha.height, base64.b64encode(bits).decode("ascii")], [full_alpha.width, full_alpha.height, pixels]


def alignment(original, new):
    """Find a small translation of the visible silhouette, independent of alpha 255."""
    if original.size != new.size:
        return None
    solid = [0] * 33 + [255] * 223
    before = original.point(solid, mode="1")
    after = new.point(solid, mode="1")
    first, second = before.getbbox(), after.getbbox()
    if not first or not second:
        return None
    radius = 4
    left = min(first[0], second[0]) - radius
    top = min(first[1], second[1]) - radius
    right = max(first[2], second[2]) + radius
    bottom = max(first[3], second[3]) + radius
    before = before.crop((left, top, right, bottom))
    total = before.histogram()[255] + after.histogram()[255]
    center_x = (first[0] + first[2] - second[0] - second[2]) / 2
    center_y = (first[1] + first[3] - second[1] - second[3]) / 2

    def overlap(dx, dy):
        shifted = after.crop((left - dx, top - dy, right - dx, bottom - dy))
        area = ImageChops.logical_and(before, shifted).histogram()[255]
        return area / (total - area)

    base = overlap(0, 0)
    best = (base, 0, 0, 0)
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if (dx or dy) and abs(dx - center_x) <= 1.5 and abs(dy - center_y) <= 1.5:
                best = max(best, (overlap(dx, dy), -(dx * dx + dy * dy), dx, dy))
    score, _, dx, dy = best
    if score < .94 or score - base < .003:
        return None
    return [dx, dy]


def item_masks(name):
    original_alpha, new_alpha = read_alpha(ORIGINAL / name), read_alpha(NEW / name)
    original, original_pixels = art_masks(original_alpha)
    new, new_pixels = art_masks(new_alpha)
    return [name, original, new if original != new else None,
            original_pixels, new_pixels if original_pixels != new_pixels else None, alignment(original_alpha, new_alpha)]


def main():
    names = sorted({p.name for p in ORIGINAL.glob("*.png")} & {p.name for p in NEW.glob("*.png")})
    if not names:
        raise RuntimeError("No item PNGs were found in both art folders.")
    with ThreadPoolExecutor(max_workers=8) as pool:
        rows = list(pool.map(item_masks, names))
    payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    encoded = base64.b64encode(gzip.compress(payload, mtime=0)).decode("ascii")
    target = ROOT / "data" / "preview-masks.js"
    temporary = target.with_suffix(".tmp")
    temporary.write_text(f'window.TIDY_PREVIEW_MASKS_GZIP = "{encoded}";\n', encoding="utf-8")
    temporary.replace(target)
    print(f"{len(rows)} paired sprites, {sum(row[4] is not None for row in rows)} with different Unity alpha masks.")
    print(f"{sum(row[5] is not None for row in rows)} visible silhouettes with a reliable translation.")


if __name__ == "__main__":
    main()
