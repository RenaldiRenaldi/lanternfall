#!/usr/bin/env python3
"""Generate Lanternfall's install icons using only Pillow and procedural shapes."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "icons"
SIZE = 1024
BG = (11, 16, 38, 255)
GOLD = (255, 201, 40, 255)


def make_icon():
    image = Image.new("RGBA", (SIZE, SIZE), BG)

    # A subdued, broad lantern halo sits behind the compact central mark.
    glow = Image.new("RGBA", image.size, (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse((314, 232, 710, 628), fill=(255, 174, 28, 118))
    glow = glow.filter(ImageFilter.GaussianBlur(78))
    image.alpha_composite(glow)

    # Keeper: a dark hood and cloak, kept inside the maskable safe circle.
    keeper = ImageDraw.Draw(image)
    keeper.polygon(
        [(422, 500), (365, 568), (333, 754), (371, 823), (654, 823),
         (694, 754), (658, 568), (594, 500)],
        fill=(5, 9, 23, 255),
    )
    keeper.ellipse((397, 238, 623, 515), fill=(5, 9, 23, 255))
    keeper.polygon([(396, 342), (510, 178), (625, 342)], fill=(5, 9, 23, 255))
    keeper.ellipse((443, 310, 577, 457), fill=(2, 5, 17, 255))
    keeper.line([(405, 493), (371, 770)], fill=(35, 41, 65, 255), width=9)
    keeper.line([(615, 493), (656, 770)], fill=(35, 41, 65, 255), width=9)

    # Handle, crown, and brass frame of the lantern.
    metal = ImageDraw.Draw(image)
    metal.arc((451, 300, 569, 432), start=188, end=352, fill=GOLD, width=18)
    metal.line([(466, 368), (466, 413)], fill=(244, 164, 28, 255), width=17)
    metal.line([(554, 368), (554, 413)], fill=(244, 164, 28, 255), width=17)
    metal.polygon([(430, 410), (590, 410), (635, 530), (597, 638),
                   (423, 638), (385, 530)], fill=(102, 54, 20, 255))

    # Warm, bright glass gives the small launcher icon a clear focal point.
    glass = Image.new("RGBA", image.size, (0, 0, 0, 0))
    glass_draw = ImageDraw.Draw(glass)
    glass_draw.polygon([(445, 433), (575, 433), (606, 527), (579, 611),
                        (441, 611), (414, 527)], fill=(255, 190, 35, 255))
    glass_draw.ellipse((434, 456, 585, 592), fill=(255, 221, 91, 245))
    glass = glass.filter(ImageFilter.GaussianBlur(7))
    image.alpha_composite(glass)

    frame = ImageDraw.Draw(image)
    frame.line([(430, 410), (590, 410), (635, 530), (597, 638),
                (423, 638), (385, 530), (430, 410)], fill=GOLD, width=18, joint="curve")
    frame.line([(461, 425), (461, 620)], fill=(255, 232, 135, 255), width=11)
    frame.line([(559, 425), (559, 620)], fill=(255, 232, 135, 255), width=11)
    frame.line([(410, 527), (610, 527)], fill=(255, 220, 105, 255), width=12)
    frame.rounded_rectangle((424, 625, 596, 658), radius=13, fill=(226, 145, 24, 255))
    frame.ellipse((484, 483, 536, 563), fill=(255, 250, 200, 255))

    return image


def main():
    OUT.mkdir(exist_ok=True)
    icon = make_icon()
    for filename, size in (("lantern-192.png", 192), ("lantern-512.png", 512),
                           ("lantern-maskable-512.png", 512)):
        resized = icon.resize((size, size), Image.Resampling.LANCZOS)
        resized.save(OUT / filename, format="PNG", optimize=True)
        print(f"{OUT / filename}: {size}x{size}, {(OUT / filename).stat().st_size} bytes")


if __name__ == "__main__":
    main()
