"""Builds the README images in .github/media from the game's own art.

Run from the repo root:  python tools/readme-art.py
Needs Pillow (and OpenCV for the gameplay GIF).
"""
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEDIA = os.path.join(ROOT, 'submission', 'media')
OUT = os.path.join(ROOT, '.github', 'media')
os.makedirs(OUT, exist_ok=True)

BRASS = (244, 203, 130)
PAPER = (236, 228, 210)
MUTED = (166, 172, 184)
NIGHT = (13, 18, 28)
FONTS = 'C:/Windows/Fonts/'


def font(name, size):
    return ImageFont.truetype(FONTS + name, size)


def cover(img, w, h, focus_x=0.5):
    """Scale to cover w x h, cropping around focus_x (0..1 of the source width)."""
    scale = max(w / img.width, h / img.height)
    big = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    left = min(max(0, round(big.width * focus_x - w / 2)), big.width - w)
    top = (big.height - h) // 2
    return big.crop((left, top, left + w, top + h))


def gradient(w, h, stops, horizontal=True):
    """Alpha mask from (position, alpha) stops."""
    mask = Image.new('L', (w, h))
    px = mask.load()
    length = w if horizontal else h
    for i in range(length):
        t = i / max(1, length - 1)
        for (p0, a0), (p1, a1) in zip(stops, stops[1:]):
            if p0 <= t <= p1:
                a = a0 + (a1 - a0) * (t - p0) / max(1e-6, p1 - p0)
                break
        for j in range(h if horizontal else w):
            if horizontal:
                px[i, j] = int(a)
            else:
                px[j, i] = int(a)
    return mask


def shadowed_text(base, xy, text, fnt, fill, blur=8, offset=(0, 3)):
    shadow = Image.new('RGBA', base.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((xy[0] + offset[0], xy[1] + offset[1]), text, font=fnt, fill=(0, 0, 0, 200))
    base.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(blur)))
    ImageDraw.Draw(base).text(xy, text, font=fnt, fill=fill)


def rule(draw, x, y, w=72):
    draw.rectangle((x, y, x + w, y + 3), fill=BRASS)


banner = Image.open(os.path.join(MEDIA, 'subreddit-banner-1920x384.png')).convert('RGBA')

# ---------- hero (top of the README) ----------
hero = cover(banner, 1280, 420, focus_x=0.42)
dark = Image.new('RGBA', hero.size, NIGHT + (255,))
hero = Image.composite(dark, hero, gradient(1280, 420, [(0, 235), (0.34, 200), (0.55, 40), (1, 0)]))
hero = Image.composite(dark, hero, gradient(1280, 420, [(0, 0), (0.8, 0), (1, 180)], horizontal=False))
d = ImageDraw.Draw(hero)
d.text((74, 82), 'A DAILY GAME FOR REDDIT', font=font('seguisb.ttf', 20), fill=BRASS)
shadowed_text(hero, (66, 120), 'Shut-In', font('palab.ttf', 120), BRASS)
rule(d, 74, 272)
d.text((72, 296), 'Board up an old house, outlast two waves of ghosts,', font=font('segoeui.ttf', 26), fill=PAPER)
d.text((72, 332), 'and use as few gadgets as you can.', font=font('segoeui.ttf', 26), fill=PAPER)
hero.convert('RGB').save(os.path.join(OUT, 'hero.png'), optimize=True)

# ---------- social preview (GitHub link cards) ----------
social = cover(banner, 1280, 640, focus_x=0.40)
social = Image.composite(Image.new('RGBA', social.size, NIGHT + (255,)), social,
                         gradient(1280, 640, [(0, 0), (0.45, 30), (0.72, 215), (1, 250)], horizontal=False))
d = ImageDraw.Draw(social)
shadowed_text(social, (80, 408), 'Shut-In', font('palab.ttf', 110), BRASS)
rule(d, 88, 548)
d.text((86, 568), 'A daily ghost-defence puzzle for Reddit', font=font('segoeui.ttf', 30), fill=PAPER)
social.convert('RGB').save(os.path.join(OUT, 'social-preview.png'), optimize=True)

# ---------- screenshot gallery ----------
shots = [
    ('02-parlour-plan.png', 'Plan the parlour'),
    ('03-parlour-night.png', 'Hold the first wave'),
    ('05-bedroom-plan.png', 'Carry gadgets upstairs'),
    ('07-results.png', 'Beat your time'),
]
W, H, GAP, PAD = 264, 553, 28, 36
gallery = Image.new('RGBA', (PAD * 2 + len(shots) * W + (len(shots) - 1) * GAP, PAD + H + 74), NIGHT + (255,))
cap = font('seguisb.ttf', 20)
for i, (name, label) in enumerate(shots):
    x = PAD + i * (W + GAP)
    shot = Image.open(os.path.join(MEDIA, name)).convert('RGBA').resize((W, H), Image.LANCZOS)
    mask = Image.new('L', (W, H))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, W - 1, H - 1), 18, fill=255)
    glow = Image.new('RGBA', gallery.size, (0, 0, 0, 0))
    ImageDraw.Draw(glow).rounded_rectangle((x - 2, PAD + 6, x + W + 2, PAD + H + 10), 20, fill=(0, 0, 0, 170))
    gallery.alpha_composite(glow.filter(ImageFilter.GaussianBlur(10)))
    gallery.paste(shot, (x, PAD), mask)
    ImageDraw.Draw(gallery).rounded_rectangle((x, PAD, x + W - 1, PAD + H - 1), 18, outline=(92, 82, 64), width=2)
    gd = ImageDraw.Draw(gallery)
    tw = gd.textlength(label, font=cap)
    gd.text((x + (W - tw) / 2, PAD + H + 24), label, font=cap, fill=PAPER)
gallery.convert('RGB').save(os.path.join(OUT, 'gallery.png'), optimize=True)

# ---------- gameplay GIF from the walkthrough video ----------
video = os.path.join(MEDIA, 'Shut-In - Hackathon Walkthrough.mp4')
if os.path.exists(video):
    import cv2
    cap_v = cv2.VideoCapture(video)
    fps = cap_v.get(cv2.CAP_PROP_FPS) or 24
    total = int(cap_v.get(cv2.CAP_PROP_FRAME_COUNT))
    vw = int(cap_v.get(cv2.CAP_PROP_FRAME_WIDTH))
    sx = vw / 1600
    crop = tuple(round(v * sx) for v in (918, 20, 1478, 878))  # the phone in the walkthrough
    step_s, out_fps, gif_w = 0.36, 10, 300  # about 3.6x speed
    frames, t = [], 4.0
    while t < total / fps - 0.5:
        cap_v.set(cv2.CAP_PROP_POS_FRAMES, int(t * fps))
        ok, frame = cap_v.read()
        if not ok:
            break
        img = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)).crop(crop)
        img = img.resize((gif_w, round(gif_w * img.height / img.width)), Image.LANCZOS)
        frames.append(img)
        t += step_s
    palette = frames[len(frames) // 3].quantize(colors=96, method=Image.Quantize.MEDIANCUT)
    gif = [f.quantize(palette=palette, dither=Image.Dither.NONE) for f in frames]
    gif[0].save(os.path.join(OUT, 'gameplay.gif'), save_all=True, append_images=gif[1:],
                duration=int(1000 / out_fps), loop=0, optimize=True, disposal=1)

for f in sorted(os.listdir(OUT)):
    print(f, os.path.getsize(os.path.join(OUT, f)) // 1024, 'KB')
