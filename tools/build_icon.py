from pathlib import Path

from PIL import Image, ImageDraw


SCALE = 4
CANVAS = 1024
BACKGROUND = '#F5F5F7'
FOREGROUND = '#1D1D1F'
ACCENT = '#009E9A'
SVG_PATH = 'M680 300 H340 Q280 300 280 360 V664 Q280 724 340 724 H664 Q724 724 724 664 V460'


def quadratic(start, control, end, steps=32):
    points = []
    for index in range(1, steps + 1):
        t = index / steps
        inverse = 1 - t
        points.append((
            inverse * inverse * start[0] + 2 * inverse * t * control[0] + t * t * end[0],
            inverse * inverse * start[1] + 2 * inverse * t * control[1] + t * t * end[1],
        ))
    return points


def main() -> None:
    repository = Path(__file__).resolve().parents[1]
    build_dir = repository / 'proto-app' / 'build'
    public_dir = repository / 'proto-app' / 'public'
    out_dir = repository / 'out'
    build_dir.mkdir(parents=True, exist_ok=True)
    public_dir.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)

    size = CANVAS * SCALE
    image = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle(
        (0, 0, size - 1, size - 1),
        radius=224 * SCALE,
        fill=BACKGROUND,
    )

    points = [(680, 300), (340, 300)]
    points.extend(quadratic(points[-1], (280, 300), (280, 360)))
    points.append((280, 664))
    points.extend(quadratic(points[-1], (280, 724), (340, 724)))
    points.append((664, 724))
    points.extend(quadratic(points[-1], (724, 724), (724, 664)))
    points.append((724, 460))
    scaled_points = [(x * SCALE, y * SCALE) for x, y in points]
    draw.line(scaled_points, fill=FOREGROUND, width=56 * SCALE, joint='curve')

    for x, y in (points[0], points[-1]):
        draw.ellipse(
            ((x - 28) * SCALE, (y - 28) * SCALE, (x + 28) * SCALE, (y + 28) * SCALE),
            fill=FOREGROUND,
        )
        draw.ellipse(
            ((x - 64) * SCALE, (y - 64) * SCALE, (x + 64) * SCALE, (y + 64) * SCALE),
            fill=BACKGROUND,
        )
        draw.ellipse(
            ((x - 52) * SCALE, (y - 52) * SCALE, (x + 52) * SCALE, (y + 52) * SCALE),
            fill=ACCENT,
        )

    icon = image.resize((CANVAS, CANVAS), Image.Resampling.LANCZOS)
    (build_dir / 'icon.svg').write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">\n'
        '  <rect width="1024" height="1024" rx="224" fill="#F5F5F7"/>\n'
        f'  <path d="{SVG_PATH}" fill="none" stroke="#1D1D1F" stroke-width="56" stroke-linecap="round" stroke-linejoin="round"/>\n'
        '  <g fill="#F5F5F7"><circle cx="680" cy="300" r="64"/><circle cx="724" cy="460" r="64"/></g>\n'
        '  <g fill="#009E9A"><circle cx="680" cy="300" r="52"/><circle cx="724" cy="460" r="52"/></g>\n'
        '</svg>\n',
        encoding='utf-8',
    )
    icon.save(build_dir / 'icon.png', optimize=True)
    icon.resize((256, 256), Image.Resampling.LANCZOS).save(
        public_dir / 'icon.png', optimize=True
    )
    icon.save(
        build_dir / 'icon.ico',
        format='ICO',
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    preview = Image.new('RGBA', (768, 320), (229, 229, 234, 255))
    large = icon.resize((256, 256), Image.Resampling.LANCZOS)
    preview.paste(large, (28, 32), large)
    for size, x in [(128, 340), (64, 500), (32, 596), (16, 660)]:
        resized = icon.resize((size, size), Image.Resampling.LANCZOS)
        preview.paste(resized, (x, 160 - size // 2), resized)
    preview.convert('RGB').save(out_dir / 'icon-preview.png', optimize=True)

    print(build_dir / 'icon.png')
    print(build_dir / 'icon.ico')
    print(public_dir / 'icon.png')


if __name__ == '__main__':
    main()
