# 이월과세 토지 — 주택용 환산 화면(G-1)과 부담부증여 건물 기준시가 칸(G-2)

- 작성: 2026-12-26 · 기준 master `c11ac23a6`
- 계기: [pre1990-latch-carryover-newbuild.plan.md](pre1990-latch-carryover-newbuild.plan.md) §9 G-1 · §11 G-2
- 상태: **Q-1 (b) · Q-2 (b) · Q-3 (a) · Q-4 (a) — 사용자 결정 2026-12-26** · 구현 §8

## 1. 실측 (throwaway probe — 측정은 `d565e120d`, G-1 자산 종류 표는 `c11ac23a6`)

### 1.1 G-2 — 토지 × 이월과세 × 부담부증여 (기준시가 평가)

시료: 양도시 기준시가 8억 · 채무 5억 · 당초 증여자 토지 기준시가 1억. ⑧ `validateStep` → ④ 본문 → route(테스트 세율).

| 건물 칸 | ⑧ | 총세액 | ④ `buildingStdPriceAtAcquisition` |
|---|---|---|---|
| 빈칸 | 차단(「토지·건물 기준시가」) | — | — |
| 0 | 통과 | 104,538,500 | 0 |
| 50,000,000 | 통과 | **95,066,812** (−9,471,688) | 50,000,000 |

- 취득가액 방식 「실지」·「환산」 두 시료가 같은 값이다(기준시가 평가라 두 시나리오 모두 취득시 기준시가를 읽는다).
- 렌더 확인: `BurdenedGiftCarryoverBlock`이 토지 자산에 토지·건물 두 칸을 그린다.

### 1.2 G-1 — 이월과세 환산 방식 화면

`CarryoverEstimationSection` 렌더:

| 자산 종류 | 방식 라디오 수 | 「공동주택가격 또는 개별주택가격」 문구 수 |
|---|---|---|
| land · commercial_building · presale_right · redevelopment_apt | 3 | 3 |
| housing | 3 | 3 |
| building | 3 | 1 |
| general_building · right_to_move_in | 1 | 3 |

- 토지 × `phd`·`apd`: ⑧이 「최초 고시일을 입력하세요」로 막는다. 토지 × `general`: 통과·200.
- 토지 화면에 1990.8.30.·§164④ 언급이 없다. 기준시가는 총액 `CurrencyInput` 두 칸이고 공시지가 조회가 없다.

## 2. 원인 (코드)

1. `lib/calc/bg-carryover-parts.ts:21-24` — 일반건물 분리가 아니면 `building = land`. 토지 자산도 `building: true`가 된다.
   ⑤(`BurdenedGiftCarryoverBlock.tsx`)·⑧(`transfer-tax-validate-bg-co-donor.ts:51-61`, `transfer-tax-validate-bg.ts:270-274`)이 이 값으로 건물 칸을 열고 요구한다.
   ④(`transfer-tax-api-burdened-gift-carryover-basis.ts:68`)는 입력값을 그대로 싣는다.
   같은 파일의 실지취득가액은 토지 자산이면 건물 0을 싣는다(`actualBuildingAcquisitionPrice`).
   매매사례·감정가액은 `bgPresumedInputKind`가 `"land"`라 토지 칸만 쓴다.
2. `lib/calc/phd-toggle-scope.ts:138` — `general`만 지원하는 자산이 `general_building`·`right_to_move_in`뿐이다.
3. `CarryoverEstimationSection.tsx` — 안내문이 `building`만 따로 갈리고 나머지는 모두 주택 문구다.
4. 같은 파일의 취득시 칸 배지 「시행령 §163⑨」와 라디오 설명 — §163⑨는 상속·증여받은 자산의 평가 조항이다.
   환산취득가액은 §163⑫ → §176의2②가 정한다(2026-12-26 KoreanLaw MCP §163 원문).

## 3. 사용자 결정

### Q-1 「미공시 §164⑦」·「최초고시 전」을 어느 자산에서 숨기는가
- (a) 토지만
- **(b) 권장** — 토지·건물(토지 제외)·상업용 건물. 두 방식은 주택가격 공시 전 취득용이다. 분양권은 이번에 건드리지 않는다(확인 필요 V-2).

### Q-2 토지의 기준시가 칸
- **(a) 권장** — 토지 문구 + `LandPriceLookupField`(㎡당 공시지가 조회 × 면적). 증여자 취득일이 1990.8.30. 전이면 취득시 조회를 끄고 「§164④ 환산 값을 계산해 총액에 입력」 안내를 둔다. 계산 버튼은 별건.
- (b) (a) + §164④ 계산 버튼. 당초 증여자 등급을 담을 새 폼 칸이 필요하다. 기존 `pre1990*` 칸을 같이 쓰면 매매로 되돌렸을 때 증여자 날짜의 등급이 남는다.
- (c) 문구만 수정

### Q-3 G-2 적용 자산
- (a) 토지 자산만 — 건물 칸 숨김, ④는 0
- **(b) 권장** — 토지 자산(건물 0) + 건물(토지 제외) 자산(토지 0). 건물 자산은 화면 hint가 「토지 칸은 0」이라고 적고 있다. 세액 영향은 구현 첫 anchor에서 잰다(V-1).

## 4. 변경 (권장안 기준)

| # | 파일 | 내용 | 지점 |
|---|---|---|---|
| 1 | `lib/calc/bg-carryover-parts.ts` | 새 술어 `bgCoDonorStdParts(asset)` — `bgCarryoverParts`에서 토지 자산은 building=false, 건물 자산은 land=false. `bgCarryoverParts`는 바꾸지 않는다(다른 소비처 영향 차단) | 단일 소스 |
| 2 | `BurdenedGiftCarryoverBlock.tsx` | 두 기준시가 칸 노출을 새 술어로. 토지 hint에서 「없으면 0」 삭제 | ⑤ |
| 3 | `transfer-tax-validate-bg-co-donor.ts` · `transfer-tax-validate-bg.ts` | 빈칸 요구·합 0 판정을 새 술어로. 라벨이 「토지 기준시가」가 된다 | ⑧ |
| 4 | `transfer-tax-api-burdened-gift-carryover-basis.ts` | 숨긴 파트는 0 전송(남은 값 무시) | ④ |
| 5 | `lib/calc/phd-toggle-scope.ts` | `general` 전용 목록에 `land`·`building`·`commercial_building` | ⑤⑧④ 공용 |
| 6 | `CarryoverEstimationSection.tsx` | 토지 문구(개별공시지가 × 면적, §99①1호 가목) · 라디오 설명 자산별 · 배지 §176의2② | ⑤ |
| 7 | 같은 파일 + `calc-wizard-asset-carryover.ts` | 토지의 ㎡당 공시지가 2칸(화면 전용 · 선례 `donorBuiltLandPricePerSqm`) → 면적과 곱해 기존 총액 칸에 onChange로 채움 | ①②③⑤ |

- 엔진·⑫·⑭ 변경 없음. ④에 새 키 없음.
- 저장된 토지 × `phd`/`apd` 입력은 ⑧의 기존 문구(「일반 기준시가 환산」 선택)가 안내한다.

## 5. 검증

1. anchor를 먼저 쓰고 실패를 확인한다: 토지(건물 칸 빈칸 → 통과 · 남은 50,000,000 → 총세액 104,538,500) · 건물 자산 대칭 · 자산 종류별 방식 라디오 수 · 일반건물·주택 불변.
2. 뮤테이션: 술어의 토지 분기 제거 / ④ 0 전송 제거 / `general` 전용 목록에서 `land` 제거가 각각 실패해야 한다.
3. E2E: 토지 부담부증여 이월과세에 건물 칸 없음 → 계산 · 토지 이월과세 환산에서 공시지가 조회(mock) → 총액 채움.
4. `npm run test:transfer` · `npx tsc --noEmit` · eslint · pre-push · CI 「통과」.

## 6. 확인 필요 (구현 중 잰다)

- **V-1** 건물(토지 제외) 자산에서 토지 칸에 금액을 넣었을 때 세액 변화.
- **V-2** 분양권에서 이월과세 `phd`·`apd`가 의미 있는 입력인지.
- **V-3** `building`·`commercial_building`에서 `phd`·`apd`로 지금 계산이 되는지. 된다면 그 값이 어떻게 나오는지 보고 Q-1 (b)를 다시 확인한다.
- **V-4** 토지 면적으로 쓸 폼 칸(`acquisitionArea`)이 이월과세 화면에서 항상 입력 가능한지.
- **V-5** 지분 양도에서 공시지가 × 면적이 「물건 전체 기준」 안내와 맞는지.

## 7. 범위 밖

- 상가·분양권 등 토지 외 자산의 주택 문구(§1.2) — 방식은 Q-1로 줄이지만 문구는 이번에 토지만 고친다.
- 화면을 거치지 않는 API 직접 호출에 대한 ⑫ 방어선.
- §164④ 계산 버튼(Q-2 (a) 선택 시).

## 8. 구현 결과 (2026-12-26)

- **Q-3은 (a)로 줄였다.** (b)의 근거(건물 hint 「토지 칸은 0」)가 틀렸다 — 「건물(토지 제외)」 자산은 부수토지를 함께 양도하는 경로가 있어
  기준시가가 토지분 + 건물분이다(`building-std-two-parts.ts`). 그 hint와의 어긋남은 별건(확인 필요).
- **Q-4(구현 중 추가)**: 토지 건물 칸의 금액은 2026-11-04 「두 칸 합계」(Q-1 a) 테스트 K5-2와 부딪혔다. (a) — 금액이 있을 때만 칸을 보이고 ⑧이
  옮겨 적게 한다. 빈칸·0은 ④가 0을 보낸다. 엔진·⑫의 합산은 그대로다.
- Q-2 (b)는 기존 `LandSec164PerSqmButton`을 재사용했다(등급은 저장하지 않는다).
- V-3: 수정 전 `building` × `phd`·`apd`는 `general`과 다른 세액(154,011,000 vs 166,562,000)을 냈고, `commercial_building`은 같은 값이었다.
- V-4: 면적은 매매 환산과 같은 술어(일부 양도 = 양도분). ① 기본정보에서 면적을 고치면 총액은 다시 계산되지 않는다(매매 토지 칸과 같음).
- V-1은 Q-3 (a)로 불필요. V-2(분양권)·V-5(지분)는 재지 않았다.
- 검증: 새 anchor 13건 · 뮤테이션 3종(술어 토지 분기 · ④ 0 전송 · 방식 목록의 `land`) 모두 실패로 잡힘 · E2E `carryover-land-fields` 3건(3회 반복 9/9, headless) ·
  `test:transfer`는 (a) 적용 전 59,033 통과 · 9 실패(5건 부하 시간 초과 — 재실행 통과, 4건은 이번 변경에 따른 단언) · 적용 뒤 전체는 pre-push가 돌린다.
