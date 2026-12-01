# 블루아카이브 참고 자료

팬 위키 [bluearchive.wiki](https://bluearchive.wiki)(MediaWiki, 이미지 서버 `static.wikitide.net`)의 API로 받은 자료입니다.
받기: `python -I scripts/fetch-bluearchive-refs.py content/reference/bluearchive`

- 저장 위치: `content/reference/bluearchive/` — **git에 올리지 않음** (`.gitignore`). 공식 게임 이미지라 공개 저장소·Pages에 올릴지는 따로 정하기
- 앱은 이 폴더를 읽지 않음 (`content/images/`만 읽음). 실제로 쓸 그림은 골라서 `content/images/` 쪽으로 옮겨 쓰기
- `manifest.json`: 학생별 학교·동아리·일러스트레이터와 파일 목록, 원본 주소

## 위키 파일 이름 규칙

| 위키 파일 | 내용 | 크기(예) | 저장 이름 | 쓸 곳 |
|-----------|------|----------|-----------|-------|
| `<학교>.png` | 학교 엠블럼 (단색 남색, 투명 배경) | 688×624 | `schools/<학교>.png` | 세력 문양 |
| `<이름>.png` | 학생 카드 초상 (배경 있음) | 404×456 | `students/<이름>/card.png` | 플레이어 탭 |
| `Portrait_<이름>.png` | 얼굴 (투명 배경) | 252×204 | `face.png` | 작은 아바타·로그 |
| `<이름>_00.png` | 전신 스탠딩 (투명 배경) | 952×1920 | `full.png` | 캐릭터 카드 |
| `Memorial_Lobby_<이름>.jpg` | 메모리얼 로비 일러스트 (가로) | 1742×1177 | `memorial.jpg` | 참고 |
| `Card_Jp_<이름>.png` | 일본판 모집 홍보 카드 (글자 포함) | 709×1191 | `promo.png` | 참고 (아비도스 5명만 있음) |
| `Emblem_Icon_Favor_<이름>.png` | 학생 엠블럼 일러스트 (가로) | 242×92 | `favor.png` | 플레이어 표시 후보 |
| `Emblem_Icon_Group_<학교>.png` | 학교 엠블럼 (파랑·흰 테두리, 게임 안 칭호용) | 약 150×90 | — | **카드 문양으로 사용** (`content/images/factions/`) |
| `SCHALE.png` | 샬레 엠블럼 | 465×465 | — | 중립 문양 (밝게 바꿔서 사용) |

- 이름은 위키 영문 이름 (아리스 = `Arisu`). 다른 옷 버전은 `Shiroko_(Swimsuit)` 처럼 괄호
- `<이름>_01.png` ~ `_07.png`는 같은 스탠딩의 표정 차분 (받지 않음)

## 받은 학생 (25명 — 처음 16명 + 플레이어블로 정한 9명)

| 학교 | 동아리 | 학생 |
|------|--------|------|
| 아비도스 Abydos | 대책위원회 Foreclosure Task Force | 호시노, 시로코, 세리카, 노노미, 아야네 |
| 게헨나 Gehenna | 흥신소 68 Problem Solver 68 | 아루, 무츠키, 카요코, 하루카 |
| 게헨나 Gehenna | 선도부 Prefect Team | 히나, 이오리 |
| 트리니티 Trinity | 보충수업부 Make-Up Work Club | 히후미 |
| 트리니티 Trinity | 구호기사단 Remedial Knights | 세리나 |
| 트리니티 Trinity | 정의실현부 Justice Task Force | 츠루기 |
| 밀레니엄 Millennium | 세미나 Seminar | 유우카 |
| 밀레니엄 Millennium | 게임개발부 Game Development Department | 아리스 |
| 게헨나 Gehenna | 미식연구회 Gourmet Research Society | 하루나 |
| 밀레니엄 Millennium | C&C Cleaning & Clearing | 네루, 아스나 |
| 밀레니엄 Millennium | 베리타스 Veritas | 마키 |
| 트리니티 Trinity | 티파티 Tea Party / 보충수업부 / 방과후 디저트부 After-School Sweets Club | 미카 / 아즈사 / 카즈사, 나츠 |
| 백귀야행 Hyakkiyako | (동아리 없음) | 와카모 |

실제 카드에 쓰는 것: 전신 스탠딩 → 캐릭터 카드 그림(`scripts/make-character-cards.py`가 5:7 바탕에 올려 `content/images/cards/C##-001-01.jpg`), 얼굴 → 게임 자리 아이콘(`content/images/portraits/`)

학교 엠블럼은 12개 받음: 아비도스, 게헨나, 트리니티, 밀레니엄, 백귀야행, 산해경, 붉은겨울, 발키리, 아리우스, SRT, 하이랜더, 와일드헌트

## 없는 것

- **동아리 아이콘**: 위키에 동아리 엠블럼 파일이 없음 (학교 엠블럼은 `<학교>.png` 단색판과 `Emblem_Icon_Group_<학교>.png` 테두리판 두 가지가 있음) (대책위원회 등 동아리 문서에도 배경 그림만 있음). 게임 안에서도 동아리는 글자로만 나오는 편이라, 필요하면 직접 만들어야 함

## 더 받을 수 있는 것 (필요하면)

- 다른 옷 버전 전신·초상 (`Shiroko_(Swimsuit)_00.png` 등)
- 로비 꼬마 일러스트 `Lobbyillust_<이름>.png`, 전용 무기 아이콘 `Weapon_Icon_<이름>.png`, EX 스킬 아이콘
- 학교 배경 `BG_CS_Abydos_01.jpg` 등 — 게임 테이블 배경 참고
- 무기 종류 아이콘 `Weapon_Icon_AR.png`(SG·HG·SR 등) — 무기 카드(사정거리) 표시에 활용 가능
