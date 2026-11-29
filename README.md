# BA Bang

블루아카이브 팬 게임. 보드게임 "뱅!"의 규칙 구조를 모티브로 한 카드 게임입니다.

## 실행

```bash
npm install
npm run dev
```

## 폴더 구조

```
content/            카드 정보·이미지 (계속 추가)
  cards/            카드 정의 JSON
  decks/            미리 구성한 덱 JSON
  images/cards/     카드 앞면 (파일명 = 카드 id)
  images/backs/     카드 뒷면
  images/samples/   임시 샘플 이미지
src/
  engine/           게임 규칙 엔진 (순수 JS, React 의존 없음)
  content/          content/ 로딩·검증
  ui/components/    공용 컴포넌트 (Card3D 등)
  ui/screens/       화면 (덱 뷰어, 게임 설정, 게임 테이블)
docs/               규칙·카드 스키마 문서
```
