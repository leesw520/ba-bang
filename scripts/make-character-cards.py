"""캐릭터 카드 그림 만들기 — 블루아카이브 학생 프로필 스타일.

블루아카이브 위키의 전신 스탠딩(투명 배경)을 5:7 카드 위에 올린다.
  - 바탕: 세력(학교)별 짙은 색 + 대각선 큰 도형(대비색) + 학생 로마자 이름을 크고 옅게
  - 흰 틀: 위 틀은 이름, 아래 틀은 로고(BA BANG)로 끊김. 스탠딩은 틀 안쪽(INNER)에서만 보이게 잘라
    그림이 잘리는 가장자리(날개·큰 무기)가 틀과 맞음
  - 스탠딩: 이름 아래부터 아래 틀 바로 위까지 크게 (발끝까지 보이게). 틀보다 넓은 그림은 몸 중심을 가운데 두고 좌우 틀에서 잘림
  - 글자까지 모두 그림에 넣는다: 이름(위 틀), 학교 엠블럼·영문 이름, 소속 띠(학교 / 동아리 두 줄), 생명력 하트, 로고
    → 목록·상세·3D 보기·인쇄 어디서든 같은 그림. 이름·소속·생명력을 바꾸면 이 스크립트를 다시 실행

입력: content/reference/bluearchive/ (scripts/fetch-bluearchive-refs.py 로 받은 것), content/factions.json, content/cards/characters.json
출력: content/images/cards/<캐릭터 코드>-<위키 이름 소문자>-01.jpg (예: C19-natsu-01.jpg), content/images/portraits/<위키 이름>.png (자리 아이콘용 얼굴)
사용: python -I scripts/make-character-cards.py   (윈도우 기본 글꼴 arialbd.ttf 사용)
"""
import json
import os
import shutil

from PIL import Image, ImageDraw, ImageFilter, ImageFont

REF = 'content/reference/bluearchive'
W, H = 1000, 1400  # 5:7
# 흰 틀 안쪽 영역 (좌우 8%, 위 11%, 아래 7% — 카드 폭 기준)
INNER = (80, 110, W - 80, H - 70)
FIG_TOP = int(H * 0.15)  # 스탠딩 머리 위치 (그 위는 이름 자리)
FIG_BOTTOM = INNER[3] - 30  # 발끝 위치 — 아래 틀(로고)보다 조금 위, 발이 잘리지 않게
FONTS = 'C:/Windows/Fonts/'
LATIN_FONT = FONTS + 'arialbd.ttf'
KOREAN_BOLD = FONTS + 'malgunbd.ttf'
KOREAN = FONTS + 'malgun.ttf'
LOGO_FONT = FONTS + 'arialbi.ttf'
SYMBOL_FONT = FONTS + 'seguisym.ttf'
INK = (20, 16, 40)  # 글자 외곽선·그림자 색
LOGO_ACCENT = (125, 211, 252)
HEART = (248, 113, 113)

# 세력별 색: (바탕 위, 바탕 아래, 대비 도형)
PALETTE = {
    'abydos': ((86, 158, 214), (40, 92, 160), (140, 226, 246)),
    'gehenna': ((104, 62, 168), (64, 36, 118), (226, 64, 76)),
    'trinity': ((214, 178, 98), (156, 116, 52), (255, 242, 204)),
    'millennium': ((70, 92, 186), (34, 48, 122), (96, 226, 244)),
    'hyakkiyako': ((166, 88, 152), (104, 48, 104), (246, 160, 200)),
    'shanhaijing': ((60, 150, 120), (26, 92, 74), (240, 206, 110)),
    'red-winter': ((186, 64, 64), (120, 30, 38), (240, 240, 250)),
    'valkyrie': ((70, 92, 132), (34, 48, 82), (210, 224, 240)),
    'srt': ((98, 116, 84), (54, 66, 46), (226, 210, 150)),
    'highlander': ((60, 140, 92), (28, 84, 52), (246, 220, 120)),
    'wildhunt': ((86, 72, 156), (44, 36, 98), (176, 236, 210)),
    'schale': ((86, 158, 214), (40, 92, 160), (230, 244, 255)),
}

factions = json.load(open('content/factions.json', encoding='utf-8'))
students = {s['name']: s for s in factions['students']}
chars = json.load(open('content/cards/characters.json', encoding='utf-8'))
os.makedirs('content/images/cards', exist_ok=True)
os.makedirs('content/images/portraits', exist_ok=True)


def background(school, roman):
    top, bottom, accent = PALETTE.get(school, PALETTE['schale'])
    bg = Image.new('RGBA', (W, H))
    draw = ImageDraw.Draw(bg)
    for y in range(H):
        f = y / (H - 1)
        draw.line([(0, y), (W, y)], fill=tuple(int(top[k] + (bottom[k] - top[k]) * f) for k in range(3)) + (255,))

    # 대각선 큰 도형 (대비색) — 오른쪽 위, 왼쪽 아래
    shapes = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shapes)
    sd.polygon([(W * 0.52, 0), (W, 0), (W, H * 0.42)], fill=accent + (210,))
    sd.polygon([(W * 0.70, 0), (W, 0), (W, H * 0.22)], fill=(255, 255, 255, 40))
    sd.polygon([(0, H * 0.48), (W * 0.46, H), (0, H)], fill=accent + (190,))
    sd.polygon([(0, H * 0.70), (W * 0.22, H), (0, H)], fill=(255, 255, 255, 36))
    bg.alpha_composite(shapes)

    # 옅은 사선 줄무늬
    stripes = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    std = ImageDraw.Draw(stripes)
    for x in range(-H, W, 46):
        std.line([(x, H), (x + H, 0)], fill=(255, 255, 255, 14), width=10)
    bg.alpha_composite(stripes)

    # 로마자 이름을 크고 옅게 (가로로 위, 세로로 오른쪽)
    text = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    td = ImageDraw.Draw(text)
    size = 250 if len(roman) <= 6 else 200
    td.text((W * 0.5, H * 0.105), roman, font=ImageFont.truetype(LATIN_FONT, size), anchor='mm', fill=(255, 255, 255, 34))
    tall = Image.new('RGBA', (H, 260), (0, 0, 0, 0))
    ImageDraw.Draw(tall).text((H * 0.62, 130), roman, font=ImageFont.truetype(LATIN_FONT, 210), anchor='mm', fill=(255, 255, 255, 22))
    tall = tall.rotate(90, expand=True)
    text.alpha_composite(tall, (W - tall.width + 40, 0))
    bg.alpha_composite(text)

    # 인물 뒤 부드러운 빛
    glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse([W * 0.15, H * 0.2, W * 0.85, H * 0.9], fill=(255, 255, 255, 70))
    bg.alpha_composite(glow.filter(ImageFilter.GaussianBlur(110)))
    return bg


def centroid_x(fig):
    alpha = fig.split()[3]
    cols = [sum(alpha.crop((x, 0, x + 1, fig.height)).getdata()) for x in range(fig.width)]
    total = sum(cols) or 1
    return sum(i * c for i, c in enumerate(cols)) / total


def place_figure(card, fig):
    """스탠딩을 이름 아래부터 아래 틀 바로 위까지 크게 올린다.
    틀보다 넓은 그림(날개·큰 무기)은 몸 중심을 카드 가운데에 두고 틀 안쪽(INNER)만 남겨서,
    그림이 잘리는 가장자리가 좌우 흰 틀과 정확히 겹치게 한다."""
    fig = fig.crop(fig.getbbox())
    scale = (FIG_BOTTOM - FIG_TOP) / fig.height
    fig = fig.resize((round(fig.width * scale), round(fig.height * scale)), Image.Resampling.LANCZOS)
    inner_w = INNER[2] - INNER[0]
    if fig.width > inner_w:
        cx = centroid_x(fig)
        x = round(W / 2 - cx)
        x = min(INNER[0], max(INNER[2] - fig.width, x))  # 틀 안쪽에 빈 곳이 생기지 않게
    else:
        x = (W - fig.width) // 2
    y = FIG_BOTTOM - fig.height

    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    sil = Image.new('RGBA', fig.size, (10, 10, 30, 0))
    sil.putalpha(fig.split()[3].point(lambda a: int(a * 0.35)))
    layer.alpha_composite(sil, (x + 12, y + 10))
    layer = layer.filter(ImageFilter.GaussianBlur(9))
    layer.alpha_composite(fig, (x, y))
    mask = Image.new('L', (W, H), 0)
    ImageDraw.Draw(mask).rectangle([INNER[0], INNER[1], INNER[2] - 1, INNER[3] - 1], fill=255)
    layer.putalpha(Image.composite(layer.split()[3], Image.new('L', (W, H), 0), mask))
    card.alpha_composite(layer)
    return card


def text_size(draw, text, font):
    l, tp, r, b = draw.textbbox((0, 0), text, font=font)
    return r - l, b - tp


def decorate(card, c, s):
    """흰 틀(이름·로고로 끊김), 모서리 꺾쇠, 학교 엠블럼·영문 이름, 소속 띠, 생명력"""
    d = ImageDraw.Draw(card)
    L, T, R, B = INNER
    line = 6
    white = (255, 255, 255, 255)

    # 이름 (위 틀 가운데)
    name_font = ImageFont.truetype(KOREAN_BOLD, 125)
    nw, nh = text_size(d, c['name'], name_font)
    shadow = Image.new('RGBA', card.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((W / 2, T + 8), c['name'], font=name_font, anchor='mm', fill=INK + (140,), stroke_width=5, stroke_fill=INK + (140,))
    card.alpha_composite(shadow)
    d.text((W / 2, T), c['name'], font=name_font, anchor='mm', fill=white, stroke_width=5, stroke_fill=INK + (230,))
    name_gap = nw / 2 + 30

    # 로고 (아래 틀 가운데): BA 흰색 + BANG 하늘색
    logo_font = ImageFont.truetype(LOGO_FONT, 42)
    a, b = 'BA ', 'BANG'
    aw, _ = text_size(d, a, logo_font)
    bw, _ = text_size(d, b, logo_font)
    lx = W / 2 - (aw + bw) / 2
    d.text((lx, B), a, font=logo_font, anchor='lm', fill=white)
    d.text((lx + aw, B), b, font=logo_font, anchor='lm', fill=LOGO_ACCENT + (255,))
    logo_gap = (aw + bw) / 2 + 24

    # 틀: 위·아래는 가운데가 끊긴 선, 좌우는 이어진 선
    d.rectangle([L - line / 2, T - line / 2, W / 2 - name_gap, T + line / 2], fill=white)
    d.rectangle([W / 2 + name_gap, T - line / 2, R + line / 2, T + line / 2], fill=white)
    d.rectangle([L - line / 2, B - line / 2, W / 2 - logo_gap, B + line / 2], fill=white)
    d.rectangle([W / 2 + logo_gap, B - line / 2, R + line / 2, B + line / 2], fill=white)
    d.rectangle([L - line / 2, T, L + line / 2, B], fill=white)
    d.rectangle([R - line / 2, T, R + line / 2, B], fill=white)
    # 모서리 꺾쇠
    k, kt = 70, 10
    for cx, cy, sx, sy in [(L, T, 1, 1), (R, T, -1, 1), (L, B, 1, -1), (R, B, -1, -1)]:
        ox, oy = cx - sx * kt, cy - sy * kt
        d.rectangle(sorted_box(ox, oy, ox + sx * k, oy + sy * kt), fill=white)
        d.rectangle(sorted_box(ox, oy, ox + sx * kt, oy + sy * k), fill=white)

    faction = next((f for f in factions['factions'] if f['id'] == s['faction']), None)
    # 학교 엠블럼 + 영문 이름 (오른쪽 위)
    emblem_path = f"content/images/factions/{s['faction']}.png"
    right = R - 30
    y = 210
    if os.path.exists(emblem_path) and faction and not faction.get('neutral'):
        em = Image.open(emblem_path).convert('RGBA')
        em.thumbnail((170, 130), Image.Resampling.LANCZOS)
        glow = Image.new('RGBA', card.size, (0, 0, 0, 0))
        sil = Image.new('RGBA', em.size, (0, 0, 0, 160))
        sil.putalpha(em.split()[3])
        glow.alpha_composite(sil, (right - em.width, y))
        card.alpha_composite(glow.filter(ImageFilter.GaussianBlur(6)))
        card.alpha_composite(em, (right - em.width, y))
        y += em.height + 8
        en_font = ImageFont.truetype(LATIN_FONT, 28)
        d = ImageDraw.Draw(card)
        en = ' '.join(faction['nameEn'].upper())  # 자간 넓게
        d.text((right, y), en.replace('   ', '  '), font=en_font, anchor='ra', fill=white, stroke_width=2, stroke_fill=INK + (120,))

    # 소속 띠 (학교 / 동아리 두 줄, 오른쪽 틀에 붙음)
    lines = []
    if faction and not faction.get('neutral'):
        lines.append((faction['name'], ImageFont.truetype(KOREAN, 24), (203, 213, 225, 255)))
    if s.get('club'):
        lines.append((s['club'], ImageFont.truetype(KOREAN_BOLD, 29), white))
    if lines:
        widths = [text_size(d, tx, fn)[0] for tx, fn, _ in lines]
        heights = [fn.size * 1.25 for _, fn, _ in lines]
        pad_l, pad_r, pad_v = 38, 24, 10
        bw_ = max(widths) + pad_l + pad_r
        bh_ = sum(heights) + pad_v * 2
        top = 390
        box_r = R
        box_l = box_r - bw_
        d.polygon([(box_l + 28, top), (box_r, top), (box_r, top + bh_), (box_l, top + bh_)], fill=INK + (210,))
        yy = top + pad_v
        for (tx, fn, col), hh in zip(lines, heights):
            d.text((box_r - pad_r, yy + hh / 2), tx, font=fn, anchor='rm', fill=col)
            yy += hh

    # 생명력 (왼쪽 아래)
    heart_font = ImageFont.truetype(SYMBOL_FONT, 40)
    hearts = '♥' * c['hp']
    hw, hh = text_size(d, hearts, heart_font)
    hx, hy = L + 25, B - 25
    d.rounded_rectangle([hx, hy - hh - 22, hx + hw + 30, hy], radius=18, fill=INK + (180,))
    d.text((hx + 15, hy - 11), hearts, font=heart_font, anchor='ls', fill=HEART + (255,))
    return card


def sorted_box(x1, y1, x2, y2):
    return [min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2)]


for c in chars:
    s = students.get(c.get('student'))
    if not s:
        print('no student:', c['id'])
        continue
    folder = os.path.join(REF, 'students', s['wiki'].lower())
    full = os.path.join(folder, 'full.png')
    if not os.path.exists(full):
        print('no standing art (run fetch-bluearchive-refs.py first):', s['wiki'])
        continue
    card = background(s['faction'], s['wiki'].upper())
    card = place_figure(card, Image.open(full).convert('RGBA'))
    card = decorate(card, c, s)
    out = f"content/images/cards/{c['code']}-{s['wiki'].lower()}-01.jpg"
    card.convert('RGB').save(out, quality=90)
    face = os.path.join(folder, 'face.png')
    if os.path.exists(face):
        shutil.copyfile(face, f"content/images/portraits/{s['wiki'].lower()}.png")
    print(c['code'], s['wiki'], '->', out, os.path.getsize(out) // 1024, 'KB')
