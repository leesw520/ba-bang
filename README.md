# BA Bang

블루아카이브 팬 게임. 보드게임 "뱅!"의 규칙 구조를 모티브로 한 카드 게임입니다.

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

## 카드 추가하기

1. `content/cards/` 의 JSON에 카드 정의(이름·효과) 추가 — 작성 규칙: [docs/CARD_SCHEMA.md](docs/CARD_SCHEMA.md)
2. `content/prints/` 에 실물 카드(시리얼·무늬·숫자) 추가
3. 덱에 넣으려면 `content/decks/*.json` 에 시리얼 추가
4. 이미지: `content/images/cards/<카드 id 또는 시리얼>.png` 로 저장, 없으면 `npm run samples`
5. `npm test` 로 오류 확인

## 폴더 구조

```
content/            카드 정보·이미지 (계속 추가)
  cards/            카드 정의 JSON (이름·효과)
  prints/           실물 카드 JSON (시리얼·무늬·숫자·이미지 바리에이션)
  decks/            미리 구성한 덱 JSON (시리얼 목록)
  images/cards/     카드 앞면 (파일명 = 카드 id 또는 시리얼)
  images/backs/     카드 뒷면
  images/samples/   임시 샘플 이미지
src/
  engine/           게임 규칙 엔진 (순수 JS, React 의존 없음)
  content/          content/ 로딩·검증
  ui/components/    공용 컴포넌트 (Card3D 등)
  ui/screens/       화면 (덱 뷰어, 게임 설정, 게임 테이블)
docs/               규칙·카드 스키마 문서
```

## 문서

- [docs/TODO.md](docs/TODO.md) — 진행 상황과 해야 할 일
- [docs/GAME_RULES.md](docs/GAME_RULES.md) — 엔진에 구현된 게임 규칙
- [docs/CARD_SCHEMA.md](docs/CARD_SCHEMA.md) — 카드·덱 데이터 작성 규칙
