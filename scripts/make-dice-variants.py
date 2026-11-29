"""LottieFiles "dice 6" (Himalay Diyora, Lottie Simple License) 애니메이션에서 1~6이 나오는 버전을 만든다.

원본은 굴러가서 항상 6이 위로 오는 애니메이션이다. 실제 주사위처럼 보이도록
"6 → N 으로 돌리는 주사위 회전"(마주 보는 면의 합 7, 1·2·3 반시계 배치를 지킴)을 골라
굴러가는 동안 보이는 모든 면의 눈 개수를 그 회전에 맞게 바꿔 그린다.
  - 옆면(모양 레이어 "k_ …"): 같은 면의 바탕 모양(base-r-…)에서 면의 네 꼭짓점을 구해 표준 눈 배치로 다시 그림
  - 마지막 윗면(결과): 눈 프리컴프(dot) 6개의 위치를 표준 배치로 옮기고 남는 것은 지움. 1이면 빨갛고 크게

사용: python -I scripts/make-dice-variants.py scripts/data/dice6-source.json public/dice
출력: <출력 폴더>/dice-1.json … dice-6.json
"""
import copy
import json
import os
import sys

SRC, OUT = sys.argv[1], sys.argv[2]

# 표준 주사위: 1:+X 2:+Y 3:+Z, 6:-X 5:-Y 4:-Z (1·2·3 반시계). 6 을 N 으로 보내는 회전에서 각 눈이 무엇이 되는지
SIGMA = {
    6: {1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6},
    1: {6: 1, 5: 2, 3: 3, 2: 5, 4: 4, 1: 6},
    2: {6: 2, 1: 5, 2: 1, 5: 6, 3: 3, 4: 4},
    3: {6: 3, 1: 4, 3: 1, 4: 6, 2: 2, 5: 5},
    4: {6: 4, 1: 3, 3: 6, 4: 1, 2: 2, 5: 5},
    5: {6: 5, 1: 2, 2: 6, 5: 1, 3: 3, 4: 4},
}
A, B, C = 0.24, 0.5, 0.76  # 면 안에서 눈 위치 (0~1)
LAYOUT = {
    1: [(B, B)],
    2: [(C, A), (A, C)],
    3: [(C, A), (B, B), (A, C)],
    4: [(A, A), (C, A), (A, C), (C, C)],
    5: [(A, A), (C, A), (B, B), (A, C), (C, C)],
    6: [(A, A), (A, B), (A, C), (C, A), (C, B), (C, C)],
}
BLACK = [0.098039217293, 0.098039217293, 0.098039217293, 1]
RED = [0.90588241278, 0.145098039216, 0.145098039216, 1]
ONE_SCALE = 1.4  # 1의 눈은 다른 눈보다 크게


def kf_shape(kfs, idx):
    """키프레임 idx 의 모양 (마지막 키프레임에 s 가 없으면 앞 키프레임의 e/s)"""
    k = kfs[idx]
    if 's' in k:
        return k['s'][0]
    prev = kfs[idx - 1]
    return (prev.get('e') or prev['s'])[0]


def shape_at(sh, t):
    """애니메이션 모양을 시각 t 에서 (정점 선형 보간으로) 평가"""
    ks = sh['ks']
    if not ks['a']:
        return ks['k']
    kfs = ks['k']
    times = [k['t'] for k in kfs]
    if t <= times[0]:
        return kf_shape(kfs, 0)
    if t >= times[-1]:
        return kf_shape(kfs, len(kfs) - 1)
    for j in range(len(kfs) - 1):
        if times[j] <= t <= times[j + 1]:
            a, b = kf_shape(kfs, j), kf_shape(kfs, j + 1)
            f = (t - times[j]) / (times[j + 1] - times[j]) if times[j + 1] > times[j] else 0
            lerp = lambda p, q: [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]
            return {'v': [lerp(p, q) for p, q in zip(a['v'], b['v'])], 'i': a['i'], 'o': a['o'], 'c': True}
    return kf_shape(kfs, len(kfs) - 1)


def intersect(p1, p2, p3, p4):
    d = (p1[0] - p2[0]) * (p3[1] - p4[1]) - (p1[1] - p2[1]) * (p3[0] - p4[0])
    if abs(d) < 1e-6:
        return None
    a = p1[0] * p2[1] - p1[1] * p2[0]
    b = p3[0] * p4[1] - p3[1] * p4[0]
    return [(a * (p3[0] - p4[0]) - (p1[0] - p2[0]) * b) / d, (a * (p3[1] - p4[1]) - (p1[1] - p2[1]) * b) / d]


def face_corners(base):
    """둥근 사각형(정점 8개) → 면의 네 꼭짓점. 곧은 변 4개의 직선 교점 (거의 평행하면 모서리 곡선 양 끝의 중점)"""
    v, i, o = base['v'], base['i'], base['o']
    n = len(v)
    straight = [j for j in range(n) if abs(o[j][0]) + abs(o[j][1]) < 1e-6 and abs(i[(j + 1) % n][0]) + abs(i[(j + 1) % n][1]) < 1e-6]
    if len(straight) != 4:
        straight = [0, 2, 4, 6]
    edges = [(v[j], v[(j + 1) % n]) for j in straight]
    corners = []
    for e in range(4):
        (p1, p2), (p3, p4) = edges[e], edges[(e + 1) % 4]
        x = intersect(p1, p2, p3, p4)
        if x is None or abs(x[0]) > 2000 or abs(x[1]) > 2000:
            x = [(p2[0] + p3[0]) / 2, (p2[1] + p3[1]) / 2]
        corners.append(x)
    return corners


def bilinear(c, u, w):
    top = [c[0][k] + (c[1][k] - c[0][k]) * u for k in (0, 1)]
    bot = [c[3][k] + (c[2][k] - c[3][k]) * u for k in (0, 1)]
    return [top[k] + (bot[k] - top[k]) * w for k in (0, 1)]


def pip_groups(layer):
    return [g for g in layer['shapes'] if g['ty'] == 'gr']


def remake_face(layer, base_layer, count):
    """옆면 레이어를 눈 count 개의 표준 배치로 다시 그린다"""
    old = pip_groups(layer)
    src_count = len(old)
    template = old[0]
    sh_t = next(x for x in template['it'] if x['ty'] == 'sh')
    base_sh = next(x for x in base_layer['shapes'][0]['it'] if x['ty'] == 'sh')
    # 레이어 위치 차이 보정 (두 레이어의 p - a 가 조금 다름)
    def off(l):
        p, a = l['ks']['p']['k'], l['ks'].get('a', {'k': [0, 0, 0]})['k']
        return [p[0] - a[0], p[1] - a[1]]
    lo, bo = off(layer), off(base_layer)
    shift = [bo[0] - lo[0], bo[1] - lo[1]]
    scale = 1.0
    if src_count == 1:
        scale /= ONE_SCALE
    if count == 1:
        scale *= ONE_SCALE

    new_groups = []
    for slot, (u, w) in enumerate(LAYOUT[count]):
        g = copy.deepcopy(template)
        sh = next(x for x in g['it'] if x['ty'] == 'sh')
        fl = next(x for x in g['it'] if x['ty'] == 'fl')
        fl['c'] = {'a': 0, 'k': RED if count == 1 else BLACK}
        kfs = sh['ks']['k'] if sh['ks']['a'] else None
        targets = kfs if kfs else [None]
        for kf in targets:
            t = kf['t'] if kf else 0
            tmpl = shape_at(sh_t, t)
            cx = sum(p[0] for p in tmpl['v']) / len(tmpl['v'])
            cy = sum(p[1] for p in tmpl['v']) / len(tmpl['v'])
            corners = [[p[0] + shift[0], p[1] + shift[1]] for p in face_corners(shape_at(base_sh, t))]
            tx, ty = bilinear(corners, u, w)
            shape = {
                'i': [[a * scale, b * scale] for a, b in tmpl['i']],
                'o': [[a * scale, b * scale] for a, b in tmpl['o']],
                'v': [[tx + (p[0] - cx) * scale, ty + (p[1] - cy) * scale] for p in tmpl['v']],
                'c': True,
            }
            if kf is None:
                sh['ks']['k'] = shape
            else:
                kf['s'] = [shape]
                kf.pop('e', None)
        g['nm'] = f'pip {slot + 1}'
        new_groups.append(g)
    others = [g for g in layer['shapes'] if g['ty'] != 'gr']
    layer['shapes'] = new_groups + others
    layer['nm'] = f"{count}_ {layer['nm'].split(' ', 1)[-1]}"


# 마지막 윗면의 눈 프리컴프 위치 (원본 6 배치: 위·아래 줄 × 왼·가운데·오른)
def top_slots(dots):
    pts = [d['ks']['p']['k'] for d in dots]
    by_y = sorted(pts, key=lambda p: p[1])
    top, bot = sorted(by_y[:3], key=lambda p: p[0]), sorted(by_y[3:], key=lambda p: p[0])
    center = [(top[1][0] + bot[1][0]) / 2, (top[1][1] + bot[1][1]) / 2, 0]
    return {'TL': top[0], 'TM': top[1], 'TR': top[2], 'BL': bot[0], 'BM': bot[1], 'BR': bot[2], 'C': center}


TOP_LAYOUT = {
    1: ['C'], 2: ['TR', 'BL'], 3: ['TR', 'C', 'BL'], 4: ['TL', 'TR', 'BL', 'BR'],
    5: ['TL', 'TR', 'C', 'BL', 'BR'], 6: ['TL', 'TM', 'TR', 'BL', 'BM', 'BR'],
}


def make_variant(data, n):
    d = copy.deepcopy(data)
    sigma = SIGMA[n]
    assets = {a['id']: a for a in d['assets']}
    comp = assets['comp_3']['layers']
    by_ind = {l['ind']: l for l in comp}
    # 옆면들
    for l in comp:
        if l['ty'] == 4 and l['nm'][:1].isdigit() and '_' in l['nm']:
            k = int(l['nm'][0])
            base = by_ind[l['ind'] + 1]
            assert base['nm'].startswith('base'), base['nm']
            remake_face(l, base, sigma[k])
    # 마지막 윗면 (눈 프리컴프)
    dots = [l for l in comp if l['ty'] == 0 and l.get('refId') == 'comp_4']
    slots = top_slots(dots)
    want = TOP_LAYOUT[n]
    if n == 1:
        red = copy.deepcopy(assets['comp_4'])
        red['id'] = 'comp_4_red'
        for ly in red['layers']:
            for g in ly.get('shapes', []):
                for it in g.get('it', []):
                    if it['ty'] == 'fl' and ly['nm'] == 'Shape Layer 1':
                        it['c'] = {'a': 0, 'k': RED}
        d['assets'].append(red)
    keep = dots[: len(want)]
    for dl, slot in zip(keep, want):
        dl['ks']['p']['k'] = list(slots[slot])
        if n == 1:
            dl['refId'] = 'comp_4_red'
            s = dl['ks']['s']['k']
            dl['ks']['s']['k'] = [s[0] * ONE_SCALE, s[1] * ONE_SCALE, s[2]]
    drop = {id(x) for x in dots[len(want):]}
    assets['comp_3']['layers'] = [l for l in comp if id(l) not in drop]
    d['nm'] = f'dice {n}'
    return d


def rounded(x):
    """숫자 소수점 2자리로 줄여 용량 절약"""
    if isinstance(x, float):
        return round(x, 2)
    if isinstance(x, list):
        return [rounded(v) for v in x]
    if isinstance(x, dict):
        return {k: rounded(v) for k, v in x.items()}
    return x


data = json.load(open(SRC, encoding='utf-8'))
os.makedirs(OUT, exist_ok=True)
for n in range(1, 7):
    out = make_variant(data, n)
    with open(os.path.join(OUT, f'dice-{n}.json'), 'w', encoding='utf-8') as f:
        json.dump(rounded(out), f, separators=(',', ':'))
    print('저장:', f'dice-{n}.json', os.path.getsize(os.path.join(OUT, f'dice-{n}.json')) // 1024, 'KB')
