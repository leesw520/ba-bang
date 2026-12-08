"""
블루 아카이브 위키(bluearchive.wiki)의 게임 UI 아이콘을 받아 참고 폴더에 저장한다 (아이콘 미리보기 화면용).
사용: python -I scripts/fetch-ui-icons.py content/reference/bluearchive/icons
      python -I scripts/fetch-ui-icons.py --local   (내려받기 없이 derived/ 와 카드 아이콘만 다시 만듦)

카드에 실제로 쓰는 아이콘은 CARD_ICONS 표대로 content/images/icons/<이름>.png 에 복사한다 (참고 폴더는 git에 안 올라감)

받는 것
- skill/   COMMON_SKILLICON_*  (흰 실루엣 스킬 효과 아이콘, 128×135)
- stat/    Icon_*              (능력치·역할·기타 작은 아이콘)
- tbg/     TBG_*               (보드게임 이벤트 아이템·주사위)
- weapon/  Weapon_Icon_<종류>   (총기 종류 실루엣: SMG·AR·SR …)
- atlas/   Combat_Icon_Atlas.webp 를 아이콘 하나씩 잘라 낸 것 (atlas-RR-CC.png)
- derived/ 위 아이콘을 고쳐 만든 것: SUMMON_single(단일 대상), SUMMON_single_x3(모든 플레이어),
           그리고 그림이 한쪽으로 쏠린 아이콘의 위치를 바로잡은 것 (*_centered, TARGET_shifted)
"""
import json
import os
import sys
import urllib.parse
import urllib.request

import numpy as np
from PIL import Image

API = 'https://bluearchive.wiki/w/api.php'
UA = {'User-Agent': 'ba-bang-icon-fetch/1.0'}


def api(params):
    url = API + '?' + urllib.parse.urlencode({**params, 'format': 'json'})
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30))


def list_prefix(prefix):
    out, cont = [], {}
    while True:
        d = api({'action': 'query', 'list': 'allimages', 'aiprefix': prefix, 'ailimit': 500, 'aiprop': 'url', **cont})
        out += d['query']['allimages']
        if 'continue' not in d:
            return out
        cont = {'aicontinue': d['continue']['aicontinue']}


def save(url, path):
    if os.path.exists(path):
        return
    data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
    with open(path, 'wb') as f:
        f.write(data)


def slice_atlas(src, outdir):
    """아틀라스를 투명 칸(행·열 방향 빈 줄)으로 나눠 아이콘마다 저장"""
    im = Image.open(src).convert('RGBA')
    a = np.asarray(im)[:, :, 3] > 8
    rows = a.any(axis=1)
    bands, start = [], None
    for y, v in enumerate(list(rows) + [False]):
        if v and start is None:
            start = y
        elif not v and start is not None:
            bands.append((start, y))
            start = None
    n = 0
    for r, (y0, y1) in enumerate(bands):
        cols = a[y0:y1].any(axis=0)
        start = None
        c = 0
        for x, v in enumerate(list(cols) + [False]):
            if v and start is None:
                start = x
            elif not v and start is not None:
                if x - start >= 6:
                    im.crop((start, y0, x, y1)).save(os.path.join(outdir, f'atlas-{r:02d}-{c:02d}.png'))
                    c += 1
                    n += 1
                start = None
    return n


def derive_person(root):
    """SUMMON(사람 3명)에서 가운데 사람만 오려 단일 대상 아이콘을, 그걸 3명으로 겹쳐 모든 플레이어 아이콘을 만든다.
    다른 스킬 아이콘과 크기가 맞도록 원래 캔버스(128×135)와 원래 크기·위치를 그대로 쓴다."""
    from scipy import ndimage
    src = Image.open(os.path.join(root, 'skill', 'COMMON_SKILLICON_SUMMON.png')).convert('RGBA')
    a = np.asarray(src).copy()
    lab, n = ndimage.label(a[:, :, 3] > 40)
    big = max(range(1, n + 1), key=lambda i: (lab == i).sum())
    a[~ndimage.binary_dilation(lab == big, iterations=2), 3] = 0
    fig = Image.fromarray(a)
    box = fig.getbbox()
    person = fig.crop(box)
    W, H = src.size
    out = os.path.join(root, 'derived')
    os.makedirs(out, exist_ok=True)
    # 단일: 128×135 캔버스 가운데, 원래 크기 그대로
    one = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    one.alpha_composite(person, ((W - person.width) // 2, box[1]))
    one.save(os.path.join(out, 'SUMMON_single.png'))
    # 3명: 가운데는 원래 크기, 양옆은 0.62배·조금 옅게, 바닥선을 맞춰 뒤에 겹침
    side = person.resize((round(person.width * 0.62), round(person.height * 0.62)), Image.LANCZOS)
    sa = np.asarray(side).copy()
    sa[:, :, 3] = (sa[:, :, 3] * 0.75).astype('uint8')
    side = Image.fromarray(sa)
    Wx = max(W, person.width + side.width * 2 - 8)
    three = Image.new('RGBA', (Wx, H), (0, 0, 0, 0))
    base = box[3]
    three.alpha_composite(side, (Wx // 2 - person.width // 2 - side.width + 6, base - side.height))
    three.alpha_composite(side, (Wx // 2 + person.width // 2 - 6, base - side.height))
    three.alpha_composite(person, ((Wx - person.width) // 2, box[1]))
    three.save(os.path.join(out, 'SUMMON_single_x3.png'))


def recenter(src, dst, dx=0, center_y=True):
    """캔버스 크기는 그대로 두고 그림만 옮긴다: center_y 면 위아래 가운데로, dx 만큼 가로로"""
    im = Image.open(src).convert('RGBA')
    W, H = im.size
    b = im.split()[3].point(lambda v: 255 if v > 40 else 0).getbbox()
    full = im.getbbox()
    part = im.crop(full)
    y = full[1] + ((H - (b[3] - b[1])) // 2 - b[1] if center_y else 0)
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    out.alpha_composite(part, (full[0] + dx, y))
    out.save(dst)


def derive_fixes(root):
    d = os.path.join(root, 'derived')
    sk = lambda n: os.path.join(root, 'skill', f'COMMON_SKILLICON_{n}.png')
    for n in ['SUMMON_single', 'SUMMON_single_x3']:
        recenter(os.path.join(d, f'{n}.png'), os.path.join(d, f'{n}_centered.png'))
    recenter(sk('EVASION'), os.path.join(d, 'EVASION_centered.png'))  # 위쪽 여백 때문에 아래로 처짐
    recenter(sk('TARGET'), os.path.join(d, 'TARGET_shifted.png'), dx=-9, center_y=False)  # 오른쪽 이펙트 때문에 오른쪽으로 쏠림


def derive_everyone(root):
    """'모든 플레이어'(자신 포함) 아이콘: 3명 아이콘에서 가운데 사람(=자신)만 속을 비우고 점선 테두리로.
    자신을 뺀 다른 모든 플레이어(SUMMON_single_x3_centered)와 구분하기 위한 후보."""
    from PIL import ImageDraw
    from scipy import ndimage
    from skimage import measure
    d = os.path.join(root, 'derived')
    one = np.asarray(Image.open(os.path.join(d, 'SUMMON_single_centered.png')).convert('RGBA'))
    three = Image.open(os.path.join(d, 'SUMMON_single_x3_centered.png')).convert('RGBA')
    W, H = three.size
    ox = (W - one.shape[1]) // 2
    m = one[:, :, 3] > 100
    # 가운데 사람 자리를 지움 (조금 넓게: 뒤에 겹친 양옆 사람과 틈이 생기도록)
    a = np.asarray(three).copy()
    a[:, ox:ox + one.shape[1], 3][ndimage.binary_dilation(m, iterations=4)] = 0
    # 테두리를 따라 같은 길이로 점선: 4배 크기로 그린 뒤 줄여서 매끈하게
    S, dash, gap, width = 4, 9, 6, 4.5
    big = Image.new('L', (W * S, H * S), 0)
    dr = ImageDraw.Draw(big)
    inner = ndimage.binary_erosion(m, iterations=2)  # 선 굵기만큼 안쪽으로
    for c in measure.find_contours(np.pad(inner, 1).astype(float), 0.5):
        pts = (c[:, ::-1] - 1 + [ox, 0]) * S
        seg = np.r_[0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
        total = seg[-1]
        n = max(1, round(total / ((dash + gap) * S)))
        period = total / n  # 한 바퀴에 점선이 딱 맞게
        for k in range(n):
            t = np.linspace(k * period, k * period + period * dash / (dash + gap), 12)
            xy = np.c_[np.interp(t, seg, pts[:, 0]), np.interp(t, seg, pts[:, 1])]
            dr.line([tuple(p) for p in xy], fill=255, width=round(width * S), joint='curve')
    line = np.asarray(big.resize((W, H), Image.LANCZOS))
    out = Image.fromarray(a)
    white = Image.new('RGBA', (W, H), (255, 255, 255, 0))
    white.putalpha(Image.fromarray(line))
    out.alpha_composite(white)
    out.save(os.path.join(d, 'SUMMON_everyone_dashed.png'))


# 실제 카드에 쓰는 아이콘: 카드 데이터의 아이콘 이름 → 참고 폴더 안 원본. content/images/icons/<이름>.png 로 복사한다
CARD_ICONS = {
    'inRange': 'skill/COMMON_SKILLICON_DAMAGEBYHIT_DAMAGED',  # 사정거리 내의 대상
    'bang': 'derived/TARGET_shifted',                          # 뱅! 공격
    'evade': 'derived/EVASION_centered',                       # 회피
    'heal': 'skill/COMMON_SKILLICON_HEAL',                     # 회복
    'duel': 'skill/COMMON_SKILLICON_DUALBUFF',                 # 결투
    'cover': 'skill/COMMON_SKILLICON_OBSTACLE',                # 엄폐물 (주사위로 회피)
    'cloud': 'skill/COMMON_SKILLICON_CLOUD',                   # 공격이 확률적으로 빗나감 (스킬용)
    'dice': 'tbg/TBG_Item_DiceResultConfirm',                  # 주사위 판정
    'one': 'derived/SUMMON_single_centered',                   # 단일 대상
    'others': 'derived/SUMMON_everyone_dashed',                # 자신을 제외한 모든 플레이어 (가운데 점선 = 빠지는 자신)
    'everyone': 'derived/SUMMON_single_x3_centered',           # 자신을 포함한 모든 플레이어 (가운데 = 자신도 포함)
    'beam': 'skill/COMMON_SKILLICON_EN0004_SCENARIOEXSKILL01',  # 빔! 공격 (슈퍼노바)
    'fear': 'skill/COMMON_SKILLICON_FEAR',                     # 공포
    'shield': 'skill/COMMON_SKILLICON_SHIELD',                 # 보호막
    'reload': 'skill/COMMON_SKILLICON_RELOAD',                 # 재장전 (카드를 버리고 뽑기)
    'stunned': 'skill/COMMON_SKILLICON_STUNNED',               # 혼란
    'summon': 'skill/COMMON_SKILLICON_SUMMON',                 # 소환 (드론·페로로 인형)
    'immortal': 'skill/COMMON_SKILLICON_IMMORTAL',             # 무적 (미카)
    'dispel': 'skill/COMMON_SKILLICON_DISPEL',                 # 정화 — 상태 카드 없애기 (나츠)
    'fury': 'skill/COMMON_SKILLICON_FURY',                     # 분노 (네루)
    'luck': 'stat/Icon_Unique_gear',                           # 행운 — 네잎클로버 (아스나)
    'taunt': 'tbg/TBG_Item_Defence',                           # 도발 — 페로로 (페로로 인형)
    'mark': 'skill/COMMON_SKILLICON_MARK',                     # 표식 (결속 카드 표식)
}


def trim_sides(path):
    """좌우 투명 여백을 잘라 낸다 (높이는 그대로). 카드에서 아이콘+글 묶음을 가운데 맞출 때 보이는 그림 기준이 되게."""
    im = Image.open(path).convert('RGBA')
    box = im.split()[3].point(lambda v: 255 if v > 20 else 0).getbbox()
    if box and (box[0] > 0 or box[2] < im.width):
        im.crop((box[0], 0, box[2], im.height)).save(path)


def export_card_icons(root, dest):
    import shutil
    os.makedirs(dest, exist_ok=True)
    for name, src in CARD_ICONS.items():
        out = os.path.join(dest, name + '.png')
        shutil.copyfile(os.path.join(root, src + '.png'), out)
        trim_sides(out)


def main(root):
    groups = {
        'skill': [i for i in list_prefix('COMMON_SKILLICON_') if i['name'].endswith('.png')],
        'stat': [i for i in list_prefix('Icon_') if i['name'].endswith('.png')],
        'tbg': list_prefix('TBG_'),
        'weapon': [i for i in list_prefix('Weapon_Icon_') if i['name'].split('_')[2].split('.')[0].isalpha() and i['name'].split('_')[2].split('.')[0].isupper()],
    }
    for g, items in groups.items():
        os.makedirs(os.path.join(root, g), exist_ok=True)
        for i in items:
            save(i['url'], os.path.join(root, g, i['name']))
        print(g, len(items))
    atlas = list_prefix('Combat_Icon_Atlas')[0]
    os.makedirs(os.path.join(root, 'atlas'), exist_ok=True)
    src = os.path.join(root, atlas['name'])
    save(atlas['url'], src)
    print('atlas', slice_atlas(src, os.path.join(root, 'atlas')))
    derive_person(root)
    derive_fixes(root)
    derive_everyone(root)
    print('derived', 7)
    export_card_icons(root, 'content/images/icons')
    print('card icons', len(CARD_ICONS))


if __name__ == '__main__':
    if sys.argv[1:2] == ['--local']:  # 내려받기 없이 고친 아이콘·카드 아이콘만 다시 만듦
        r = sys.argv[2] if len(sys.argv) > 2 else 'content/reference/bluearchive/icons'
        derive_person(r); derive_fixes(r); derive_everyone(r); export_card_icons(r, 'content/images/icons')
        sys.exit()
    main(sys.argv[1] if len(sys.argv) > 1 else 'content/reference/bluearchive/icons')
