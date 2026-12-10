"""bluearchive.wiki 에서 학생들의 학교·동아리 정보와 이미지, 학교 아이콘을 받는다.
사용: python -I scripts/fetch-bluearchive-refs.py content/reference/bluearchive [위키 이름 ...]
  위키 이름을 주면 그 학생들만 받고, manifest.json 에 덧붙인다 (없으면 아래 STUDENTS 전부)
"""
import json, os, re, sys, time, urllib.parse, urllib.request

OUT = sys.argv[1]
API = 'https://bluearchive.wiki/w/api.php'
UA = 'ba-bang-icon-fetch/1.0'
STUDENTS = ['Hoshino', 'Serika', 'Nonomi', 'Ayane', 'Shiroko', 'Mutsuki', 'Aru', 'Kayoko', 'Haruka',
            'Iori', 'Hina', 'Hifumi', 'Serina', 'Tsurugi', 'Yuuka', 'Arisu',
            'Haruna', 'Neru', 'Asuna', 'Maki', 'Mika', 'Azusa', 'Kazusa', 'Natsu', 'Wakamo',
            'Junko', 'Akane', 'Midori', 'Momoi', 'Noa', 'Koyuki', 'Hasumi', 'Suzumi', 'Ui', 'Izuna',
            'Shun', 'Cherino', 'Miyu']
if len(sys.argv) > 2:
    STUDENTS = sys.argv[2:]
SCHOOLS = ['Abydos', 'Gehenna', 'Trinity', 'Millennium', 'Hyakkiyako', 'Shanhaijing', 'Red Winter',
           'Valkyrie', 'Arius', 'SRT', 'Highlander', 'Wildhunt']
# 파일 종류: (저장 이름, 위키 파일 이름 틀)
KINDS = [
    ('card', '{n}.png'),                 # 학생 카드 초상 (배경 있음) — 플레이어 탭용
    ('face', 'Portrait_{n}.png'),        # 얼굴 (투명 배경) — 작은 아바타
    ('full', '{n}_00.png'),              # 전신 스탠딩 (투명 배경) — 캐릭터 카드용
    ('promo', 'Card_Jp_{n}.png'),        # 모집 홍보 카드 (글자 포함) — 참고용
    ('memorial', 'Memorial_Lobby_{n}.jpg'),  # 메모리얼 로비 일러스트 (가로) — 참고용
    ('favor', 'Emblem_Icon_Favor_{n}.png'),  # 학생 엠블럼 일러스트 (가로 242×92) — 플레이어 표시용 후보
]


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def api(**params):
    params['format'] = 'json'
    params['formatversion'] = '2'
    return json.loads(get(API + '?' + urllib.parse.urlencode(params)))


def file_infos(titles):
    out = {}
    for i in range(0, len(titles), 40):
        d = api(action='query', titles='|'.join(titles[i:i + 40]), prop='imageinfo', iiprop='url|size')
        norm = {n['to']: n['from'] for n in d['query'].get('normalized', [])}
        for p in d['query']['pages']:
            ii = p.get('imageinfo')
            key = norm.get(p['title'], p['title'])
            out[key] = ii[0] if ii else None
    return out


def save(url, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if not os.path.exists(path):
        with open(path, 'wb') as f:
            f.write(get(url))
        time.sleep(0.3)


manifest = {'source': 'https://bluearchive.wiki (images: static.wikitide.net)', 'schools': {}, 'students': {}}
_old = os.path.join(OUT, 'manifest.json')
if os.path.exists(_old):
    manifest = json.load(open(_old, encoding='utf-8'))
    manifest.setdefault('schools', {})
    manifest.setdefault('students', {})

# 학교 아이콘
infos = file_infos([f'File:{s}.png' for s in SCHOOLS])
for s in SCHOOLS:
    ii = infos.get(f'File:{s}.png')
    if not ii:
        print('학교 아이콘 없음:', s)
        continue
    slug = s.lower().replace(' ', '-')
    save(ii['url'], os.path.join(OUT, 'schools', f'{slug}.png'))
    manifest['schools'][s] = {'file': f'schools/{slug}.png', 'url': ii['url'], 'size': [ii['width'], ii['height']]}

# 학생 정보 (학교·동아리)
d = api(action='query', prop='revisions', rvprop='content', rvslots='main', titles='|'.join(STUDENTS))
for p in d['query']['pages']:
    text = p['revisions'][0]['slots']['main']['content'] if 'revisions' in p else ''
    field = lambda k: (re.search(rf'^\|\s*{k}\s*=\s*(.*)$', text, re.M) or [None, ''])[1].strip()
    manifest['students'][p['title']] = {
        'nameJp': field('FamilyNameJp') + ' ' + field('PersonalNameJp'),
        'school': field('School'), 'club': field('Club'), 'illustrator': field('Illustrator'), 'files': {},
    }

# 학생 이미지
titles = [f'File:{k[1].format(n=n)}' for n in STUDENTS for k in KINDS]
infos = file_infos(titles)
for n in STUDENTS:
    for kind, tpl in KINDS:
        name = tpl.format(n=n)
        ii = infos.get(f'File:{name}')
        if not ii:
            print('없음:', name)
            continue
        ext = os.path.splitext(name)[1]
        rel = f'students/{n.lower()}/{kind}{ext}'
        save(ii['url'], os.path.join(OUT, rel))
        manifest['students'].setdefault(n, {'files': {}})['files'][kind] = {'file': rel, 'url': ii['url'], 'size': [ii['width'], ii['height']]}
    print('완료:', n, manifest['students'][n].get('school'), '/', manifest['students'][n].get('club'))

with open(os.path.join(OUT, 'manifest.json'), 'w', encoding='utf-8') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)
print('manifest 저장')
