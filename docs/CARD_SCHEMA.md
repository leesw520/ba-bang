# 카드·덱 데이터 작성 규칙

카드는 **카드 정의**와 **실물 카드(시리얼)** 두 층으로 관리합니다.

- **카드 정의** (`content/cards/`): 이름·효과·수치 같은 규칙. 같은 카드는 정의 1개. 예) `act-shot` 사격
- **실물 카드** (`content/prints/`): 시리얼 번호로 구분되는 카드 한 장. 무늬·숫자와 이미지 바리에이션을 가짐.
  예) `BS-P001` = 사격 A♠, `BS-P002` = 사격 2♦
- **덱** (`content/decks/`): 시리얼 목록.

앱은 실행 시 이 폴더들을 자동으로 읽고, `npm test`가 형식 오류를 검사합니다.
(오류가 있으면 앱 상단에도 경고가 표시됩니다.)

## 파일 위치

| 경로 | 내용 |
|------|------|
| `content/cards/*.json` | 카드 정의 배열. 파일 이름은 자유 (종류별로 나누는 것을 권장) |
| `content/prints/*.json` | 실물 카드 배열. 세트 단위로 파일을 나눔 (`base.json` = 기본판) |
| `content/decks/*.json` | 덱 정의. 파일 하나에 덱 하나 |
| `content/images/cards/` | 카드 앞면 이미지 (png / webp / jpg / svg) |
| `content/images/backs/<back>.<ext>` | 카드 뒷면. `<back>` = `play` / `character` / `role` |
| `content/images/samples/` | 자동 생성된 샘플 이미지 (`npm run samples`). 직접 수정하지 않음 |

## 이미지 우선순위

실물 카드 한 장의 앞면은 아래 순서로 찾습니다. 권장 크기는 630×880px (세로 5:7).

1. 시리얼에 `"image": "파일명"`이 있으면 `content/images/cards/파일명.*` (바리에이션 지정)
2. `content/images/cards/<시리얼>.*` (예: `BS-P001.png`) — 그 한 장만 다른 그림
3. `content/images/cards/<카드 id>.*` (예: `act-shot.png`) — 같은 카드 공통 그림
4. `content/images/samples/<시리얼>.svg` — 자동 생성 샘플

즉, 같은 카드 25장에 그림을 하나만 쓰려면 3번처럼 카드 id로 1장만 넣고,
일부만 다른 그림을 쓰려면 그 시리얼 이름으로 따로 넣으면 됩니다.

## 카드 정의 — 공통 항목

| 항목 | 필수 | 설명 |
|------|------|------|
| `id` | O | 영문 소문자·숫자·`-`만. 전체 카드에서 유일 |
| `type` | O | `character` / `role` / `action` / `equipment` |
| `name` | O | 표시 이름 |
| `text` | O | 카드에 적힐 효과 문구 (사람이 읽는 용도) |
| `ref` | | 대응하는 뱅! 원본 카드 이름 (참고용) |

### character (캐릭터)
| 항목 | 필수 | 설명 |
|------|------|------|
| `hp` | O | 최대 체력 (1~6). 고유 능력은 `text`에 적음 |
| `school` | | 소속 학교 |

### role (역할)
| 항목 | 필수 | 설명 |
|------|------|------|
| `roleKind` | O | `leader`(뱅의 보안관) / `guard`(부관) / `outlaw`(무법자) / `renegade`(배신자) |
| `goal` | O | 승리 조건 설명 |

### action (행동 카드 — 사용 후 버림, 뱅의 갈색 카드)
| 항목 | 필수 | 설명 |
|------|------|------|
| `effects` | O | 효과 배열 (아래 표) |
| `reaction` | | `true`면 상대 턴에 대응으로 사용 (예: 엄폐) |

### equipment (장비 카드 — 앞에 놓고 유지, 뱅의 파란 카드)
| 항목 | 필수 | 설명 |
|------|------|------|
| `equip.slot` | O | `weapon`(무기, 1개만) / `gear`(장비, 같은 카드 중복 불가) / `status`(구속·시한폭탄처럼 놓이거나 넘겨지는 카드) |
| `equip.range` | 무기 O | 사거리 (무기가 없으면 기본 사거리 1) |
| `equip.unlimitedAttacks` | | 사격 횟수 제한 해제 |
| `equip.distanceToOthers` | | 내가 남을 볼 때 거리 보정 (예: `-1`) |
| `equip.distanceFromOthers` | | 남이 나를 볼 때 거리 보정 (예: `1`) |
| `equip.placeOn` | | `self` / `other_player` — 누구 앞에 놓는지 (status 카드) |
| `equip.notOnRoles` | | 놓을 수 없는 역할 (예: `["leader"]`) |
| `equip.check` | | 판정 규칙 (아래) |

### 판정 (`equip.check`)

뱅의 "Draw!"에 해당합니다. 덱 맨 위 카드를 펼쳐 그 카드의 **무늬·숫자**로 결과를 정합니다.

| 항목 | 설명 |
|------|------|
| `when` | `attacked`(공격받을 때) / `turn_start`(내 턴 시작 시) |
| `match` | `{ "suits": [...], "ranks": [...] }` — 이 조건에 맞으면 성공 |
| `onMatch` / `onMiss` | 결과 배열. `{ "do": "dodge" \| "discard_self" \| "skip_turn" \| "pass_left" }`, `{ "do": "damage", "amount": 3 }` |

## 효과 종류 (`effects[].kind`)

| kind | 추가 항목 | 의미 |
|------|-----------|------|
| `attack` | `target: "player_in_range"`, `countsAsShot` | 사거리 안 1명 공격. `countsAsShot`이면 턴당 1회 제한에 포함 |
| `attack_all` | `respondWith: "dodge"` 또는 `"attack"` | 다른 모두에게 공격. 지정한 종류의 카드를 버려 막음 |
| `dodge` | | 나를 향한 공격 1회 무효 |
| `heal` | `target: "self"`/`"all"`, `amount`, `noEffectAtPlayers`, `lifesaver` | 체력 회복 |
| `draw` | `amount` | 카드 뽑기 |
| `steal` | `target: "player_at_distance"`, `maxDistance` | 대상의 카드 1장 가져오기 |
| `force_discard` | `target: "any_player"` | 대상의 카드 1장 버리게 하기 |
| `duel` | `target: "any_player"` | 번갈아 사격 카드 버리기, 못 버리는 쪽 체력 −1 |
| `general_store` | | 인원수만큼 펼치고 차례로 1장씩 가져가기 |

새 효과가 필요하면 이 표에 먼저 추가하고, `src/content/validate.js`의 `EFFECT_KINDS`와
(3단계 이후) `src/engine/effects/`에 처리기를 추가합니다.

## 실물 카드 (시리얼)

```json
{ "serial": "BS-P001", "card": "act-shot", "suit": "spades", "rank": "A" }
```

| 항목 | 필수 | 설명 |
|------|------|------|
| `serial` | O | `<세트 코드>-<번호>`. 영문 대문자·숫자. 전체에서 유일. 기본판은 `BS-P###`(플레이), `BS-C###`(캐릭터), `BS-R###`(역할) |
| `card` | O | 카드 정의 id |
| `suit` | 플레이 카드 O | `spades` / `hearts` / `diamonds` / `clubs` (판정에 사용) |
| `rank` | 플레이 카드 O | `A`, `2`~`10`, `J`, `Q`, `K` |
| `image` | | 바리에이션 이미지 파일 이름 (`content/images/cards/` 기준) |
| `note` | | 메모. 상세 보기에 ⚠로 표시됨 (예: 출처 미확인) |

## 덱

```json
{
  "id": "base-deck",
  "name": "기본 덱",
  "playerCount": { "min": 4, "max": 7 },
  "roleSetup": { "4": ["leader", "renegade", "outlaw", "outlaw"], "...": [] },
  "playCards": ["BS-P001", "..."],
  "characters": ["BS-C001", "..."],
  "roles": ["BS-R001", "..."]
}
```

| 항목 | 설명 |
|------|------|
| `playerCount` | 이 덱으로 할 수 있는 인원 (4~7) |
| `roleSetup` | 인원별로 나눠 줄 역할 종류. `playerCount` 범위의 모든 인원에 대해 필요 |
| `playCards` | 뽑을 더미에 들어갈 `action`/`equipment` 시리얼 |
| `characters` | 등장 가능한 캐릭터 시리얼. 최대 인원 이상 필요 |
| `roles` | 역할 시리얼. `roleSetup`의 어떤 인원 구성도 채울 수 있어야 함 |
