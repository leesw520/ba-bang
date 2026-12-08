# BA Bang

블루아카이브 × 뱅! 팬 게임. 보드게임 "뱅!(BANG!)"의 규칙을 바탕으로 한 블루아카이브 팬 카드 게임입니다.

## 다음 할 일

자세한 내용과 진행 상황은 [docs/TODO.md](docs/TODO.md)의 "다음 할 일".

- ~~판정을 주사위로 변경~~ (완료 — 아래 "판정 확률 변경") · 문양을 세력(학교) 엠블럼으로 변경
- 캐릭터 카드 생성 (블루아카이브 학생: 캐릭터 카드 + 능력 카드 + EX 스킬 카드)
- 덱 구성 페이지 · 덱 뒷면 이미지 페이지 · 게임 시작 전 설정 단계
- 멀티플레이 (방 하나, 초대 링크·QR로 참가)
- 모바일 지원 · 카드 사용 컷씬·이펙트 · 보이스 기능 확인
- AI 봇 (규칙 기반 오토마타)

## 판정 확률 변경 (카드 펼치기 → 주사위)

원작 뱅!은 덱 맨 위 카드를 펼쳐 무늬·숫자로 판정하지만, 이 게임은 **주사위 1~3개**를 굴립니다 (덱은 건드리지 않음).
합 계산 없이 **어떤 눈이 나왔는지**만 보고, 확률은 **원작과 똑같이** 맞췄습니다.
밸런싱 때는 `content/cards/equipment.json`의 `equip.check`만 고치면 됩니다.

| 카드 | 성공하면 | 기존 판정 (카드) | 기존 확률 | 새 판정 (주사위) | 새 확률 | 변화 |
|------|----------|------------------|-----------|------------------|---------|------|
| 술통 (P13) | 뱅! 회피 | ♥ | 25.0% (20/80) | 2개, **모두 짝수** | **25.0%** (9/36) | 같음 |
| 감옥 (P16) | 풀려나 턴 진행 | ♥ | 25.0% (20/80) | 2개, **합 9 이상** | **27.8%** (10/36) | +2.8%p |
| 다이너마이트 (P17) | 폭발 (생명력 −3) | ♠2~9 | 12.5% (10/80) | 3개, **모두 홀수** | **12.5%** (27/216) | 같음 |

- 기존 확률은 기본 덱(80장)의 무늬 구성 기준 (원작 덱과 같음)
- 이 판정을 따라가는 캐릭터 능력도 문구를 맞춤: 주르도네(항상 술통) → 주사위 2개 모두 짝수, 럭키 듀크 → 주사위를 두 번 굴리고 고르기 (능력 자체는 아직 미구현)
- 카드의 무늬·숫자는 지금은 블랙 잭 능력용으로만 남아 있음 (문양 변경 작업 때 정리)

## 실행

```bash
npm install
npm run dev
```

| 명령 | 설명 |
|------|------|
| `npm run dev` | 개발 서버 (http://localhost:5173) |
| `npm test` | 카드·덱 데이터 형식 검사 + 단위 테스트 |
| `npm run samples` | 카드 정의·시리얼 기준으로 샘플 카드 이미지 다시 생성 |

## 온라인 보기 (GitHub Pages)

`master`에 push하면 GitHub Actions(`.github/workflows/pages.yml`)가 테스트 → 빌드 → 배포합니다.
주소: https://leesw520.github.io/ba-bang/

온라인 페이지에서는 덱 카드별 일러스트(시리얼) 선택이 저장되지 않습니다 (화면에서만 바뀜). 저장은 `npm run dev`에서.

## 카드 추가하기

1. `content/cards/` 의 JSON에 카드 정의(코드·이름·효과) 추가 — 작성 규칙: [docs/CARD_SCHEMA.md](docs/CARD_SCHEMA.md)
2. 덱에 넣으려면 `content/decks/*.json` 에 카드와 장수(플레이 카드는 무늬·숫자) 추가
3. 일러스트: `content/images/cards/<시리얼>.png` 로 저장 (시리얼 = `<카드 코드>-<묶음(영문 소문자)>-<번호>`, 예: `P01-hoshino-03.png`). 대사·태그는 `content/serials/` 에 묶음별로
4. 덱 뷰어(`npm run dev`)에서 카드를 열고, 일러스트는 ☆로 대표를 고르고, 시리얼은 `+ 덱`으로 필요 장수만큼 덱에 넣기 → 파일에 자동 저장
5. `npm test` 로 오류 확인

## 폴더 구조

```
content/            카드 정보·이미지 (계속 추가)
  cards/            카드 정의 JSON (코드·이름·효과)
  decks/            미리 구성한 덱 JSON (카드별 장수·무늬·숫자·고른 시리얼)
  serials/          묶음별 대사·플레이버 텍스트·태그·출처
  images/cards/     일러스트 (파일명 = 시리얼, 예: P01-hoshino-02.jpg)
  images/backs/     카드 뒷면
  images/portraits/ 학생 초상화 (게임 자리 아이콘)
  images/factions/  세력(학교) 엠블럼 (카드 문양)
  images/samples/   임시 샘플 이미지
src/
  engine/           게임 규칙 엔진 (순수 JS, React 의존 없음)
  content/          content/ 로딩·검증
  ui/components/    공용 컴포넌트 (Card3D 등)
  ui/screens/       화면 (덱 뷰어, 게임 설정, 게임 테이블)
docs/               규칙·카드 스키마 문서
```

## 사용한 외부 자료

- 판정 주사위 애니메이션: LottieFiles [dice 6](https://lottiefiles.com/free-animation/dice-6-9uRFOPwwsu) (Himalay Diyora, Lottie Simple License) — 1~6 버전으로 고쳐 씀 (`scripts/make-dice-variants.py`)

## 문서

- [docs/TODO.md](docs/TODO.md) — 진행 상황과 해야 할 일
- [docs/GAME_RULES.md](docs/GAME_RULES.md) — 엔진에 구현된 게임 규칙
- [docs/CARD_SCHEMA.md](docs/CARD_SCHEMA.md) — 카드·덱 데이터 작성 규칙
- [docs/REFERENCE.md](docs/REFERENCE.md) — 블루아카이브 참고 자료 (위키에서 받는 법, 학교·동아리)
