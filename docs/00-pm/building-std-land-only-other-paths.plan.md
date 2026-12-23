# 건물 자산 기준시가 칸 — 조회가 토지분만 채우는 결함의 나머지 경로 · 1990 전 별개 취득 토지 · 계획서

- 버전: v1.5 (2026-12-23 — PR-1 §8 · PR-2 §9 · PR-3 §10 · PR-4 §11 · 남은 확인 항목 측정 §12)
- 출처: [building-std-total-land-only.plan.md](building-std-total-land-only.plan.md)(F-2 · PR #4631)의 남은 확인 항목 · [building-land-sec164-button.plan.md](building-land-sec164-button.plan.md)(PR #4638) §8 V-2 · 사용자 지시 「조사해」 → 「응 계획서 작성해」
- 상태: **Q-1 ~ Q-4 모두 (a) — 사용자 결정 2026-12-23 「진행해」** · PR-1 ✅ PR #4645 머지(7a530f612) · PR-2 ✅ PR #4648 머지(fa372a0e4) · PR-3 ✅ PR #4655 머지(4a0e91fdc) · PR-4 구현 §11
- 세액 영향: **있다.** 아래 §1 표의 모든 경로에서 저장 전 검사(⑧)를 통과한 채 세액이 달라진다.

## 0. 한 줄 요약

`StandardPriceInput`은 건물 자산을 「토지」로 조회한다. 조회하면 ㎡당 공시지가 × 면적(토지분, 가목)만 총액 칸에 쓴다. F-2는 매매·환산·양쪽 소유·같은 날 경로만 고쳤다. 같은 위젯을 쓰는 경로가 다섯 곳 더 있다.

## 1. 실측 (2026-12-23 · vitest probe · ⑧ → ④ → route · 세율 mock `makeMockRates` · 소스 수정 없음, probe는 삭제)

공통 시료: 2005-06-01 매수 · 2026-02-16 양도 · 토지 100㎡ · 양도시 토지분 300,000,000 / 토지 + 건물 340,000,000(경로별 차이는 표에 적는다).

| # | 경로 | 위젯 위치 | ⑧ (토지분만) | 토지분만 | 토지분 + 건물분 |
|---|---|---|---|---|---|
| P1 | 일괄양도 §166⑥ 단서 안분 + F-2 두 칸 경로(매매·환산·양쪽 소유·같은 날) | 판매 블록 `ApportionedPriceBlock`(`CompanionSaleModeBlock.tsx`) — 두 칸 경로 양도시 칸(`CompanionAcqStdPriceSection.tsx` twoParts)과 **같은 `standardPriceAtTransfer`를 함께 그림** | 통과 | 결정세액 169,180,000 | 173,992,500 |
| P2 | 일괄양도 안분 · 건물 실지취득 | 판매 블록(`AssetSectionTransfer.tsx:166-170`) | 통과 | 이 자산 안분 양도가 500,000,000 | 531,250,000 |
| P3 | 부담부증여 건물 — 보충적 / 시가·환산(K-5) | 양도시: 판매 블록(`usesSelfComputedTransferPrice`) · 취득시: `AssetSectionTransfer.tsx:272` | 통과 | 5,684,117 / 5,333,500 | 4,093,676 / 4,185,397 |
| P4 | 소유자 분리 건물 · 비매매(상속·증여 등) — 건물만 소유 | `NonPurchaseSplitInputsBlock.tsx:94` | 통과 | 16,626,176 (건물 취득가 0) | 697,058 |
| P5 | 소유자 분리 건물 · 매매·환산 — 건물만 소유 | `CompanionAcqStdPriceSection.tsx` 비-twoParts `StandardPriceInput` | 통과 | 16,626,176 (건물 환산취득가 0) | 0 (건물 환산취득가 147,058,823) |
| P6 | 별개 취득 · 토지만 1990.8.30. 전 매매(토지 1987-03-02 · 건물 1995-06-01 · 환산) | 토지 파트 칸 `PartAcqStdPrice`(`LandBuildingSplitSection.tsx:154-189`) | 1990 공시지가를 환산 없이 넣어도 통과 | 결정세액 179,242,956 (345,678/㎡ 그대로) | 182,165,074 (예시 환산값 312,226/㎡ — 실제 등급 산식이 아닌 예시) |

P4 토지만 소유: 토지분만 159,412,941 · 합계 192,280,588(취득가 3억 → 2억으로 바뀐다).

### 1.1 원인 (코드 확인)

- **조회 패치 순서:** 조회는 ㎡당 값 패치를 보내고(`StandardPriceInput.tsx:187`), 그 뒤 총액(`multiplyByArea(price, area)` — 토지분) 패치를 따로 보낸다(`:198-199`).
- **P1 덮어쓰기:** `withBuildingStdTotals`는 ㎡당 패치 때 합계를 다시 쓴다. 그 뒤 오는 총액 패치(`standardPriceAtTransfer`)는 `TRANSFER_KEYS` 밖이라 다시 계산하지 않는다(`lib/calc/building-std-two-parts.ts:66`~).
  - 그래서 건물분이 칸에 남은 채 총액은 토지분이 된다.
  - ⑧ `buildingStdTwoPartsError`는 부분 칸이 찼는지만 보고 총액 = 합인지는 보지 않는다.
- **P2:** 실지취득이면 두 칸 경로의 양도시 칸이 그려지지 않는다(`useEstimatedAcquisition` 게이트). 판매 블록의 `StandardPriceInput`이 유일한 입력이고, ⑧의 두 칸 검사는 `isEstimated` 블록 안에만 있다.
- **P3:** ④가 건물 자산을 「단일 공시가격」으로 보낸다. 총액을 `buildingStdPriceAt*`에 통째로 싣고 `landStd`는 0이다(`lib/calc/transfer-tax-api-burdened-gift.ts:478-487`).
  - 총액이 토지분이면 엔진의 취득가액·환산 분자·분모가 모두 토지분이 된다.
- **P4·P5:** 엔진은 비주택 소유자 분리의 건물분을 「총액 − 토지분」으로 구한다(`lib/tax-engine/transfer-tax-split-acq-price.ts:118` → `calcDerivedBuildingStdAtAcq`, `lib/calc/transfer-tax-split-acq-mode.ts:368-371`). 총액이 토지분이면 건물분이 0이다.
  - ⑧ V8은 ㎡당·면적·총액 세 칸만 요구한다(`lib/calc/transfer-tax-validate-split.ts:199-224`).
  - 건물분 필수(V8-N)는 주택만 본다(`:226-232`). ④도 건물분을 별개 취득·주택일 때만 싣는다(`lib/calc/transfer-tax-api-split.ts:273-275`).
- **P6:** 토지 파트 칸에 §164④ 안내·계산기가 없다. 같은 섹션의 `LandSec164Card`는 토지 취득원인이 상속·증여일 때만 그려진다. ⑧·④·엔진에 1990.8.30. 기준 판정이 없다.

### 1.2 정정

- F-2 계획서 §1.2와 MEMORY는 「소유자 분리는 ⑧·⑫가 건물분 칸을 요구해 결함 없음」이라고 적었다.
- 그 판단은 **양도시** 칸만 본 것이었다. 취득시 칸은 P4·P5대로 막지 않는다. 이 계획서가 정정한다.

## 2. 법령

- 「소득세법」 §99①1호: 가목(토지 = 개별공시지가) · 나목(건물 = 국세청장 산정 건물 기준시가, 딸린 토지 문구 없음). F-2 계획서 §3에서 KoreanLaw MCP로 확인했다.
- 「건물(토지 제외)」 자산의 부수토지는 가목으로 따로 평가한다(`AssetAreaSection.tsx:320-325` U-12). 그래서 이 자산의 기준시가 총액은 가목 + 나목이다.
- 「소득세법 시행령」 §164④: 1990.8.30. 전에 취득한 토지의 취득당시 기준시가(가목)는 토지등급으로 환산한다(시행 2026.12.3. 본문 MCP 확인 — [building-land-sec164-button.plan.md](building-land-sec164-button.plan.md) §2).

## 3. 고치는 방식 (공통 원칙)

F-2와 같은 모양으로 맞춘다. 엔진·④는 가능한 한 바꾸지 않는다.

1. 건물 자산이 기준시가 총액을 받는 칸은 **토지 공시지가(`LandPriceLookupField`) + 건물 기준시가 + 읽기 전용 합계**로 바꾼다.
2. 합계는 자산 패치 시점(`CompanionAssetsSection.updateAsset` → `withBuildingStdTotals`)이 쓴다.
3. 한 화면에 같은 폼 필드를 두 번 그리지 않는다.
4. 건물분이 비면(옛 총액 포함) ⑧이 그 칸을 지목해 막는다(Q-4).
5. 적용 범위 술어는 **시점별로 나눈다**(취득시 / 양도시). 노출(⑤)·기록(`withBuildingStdTotals`)·⑧이 같은 술어를 쓴다.
   - 지금의 `buildingStdTwoPartsApplies` 하나로는 P1~P5의 조건이 다 표현되지 않는다.

## 4. 사용자 결정

### Q-1 PR 묶음과 순서

| 안 | 내용 |
|---|---|
| **(a) 추천** | PR-1 P1·P2(일괄양도 안분 — P1은 PR #4631 경로 안의 결함) → PR-2 P4·P5(소유자 분리 — 세액 차이 가장 큼) → PR-3 P3(부담부증여) → PR-4 P6(§164④ 버튼 재사용) |
| (b) | 한 PR로 모두 — 리뷰·회귀 범위가 커진다 |

### Q-2 일괄양도 안분에서 양도시 칸이 두 곳에 나올 때 (PR-1)

| 안 | 내용 |
|---|---|
| **(a) 추천** | 두 칸 경로 칸이 화면에 있으면(매매·환산) 판매 블록은 읽기 전용 합계 + 「③ 취득정보에서 입력」 안내만 둔다. 두 칸 칸이 없으면(실지취득 등) 판매 블록이 두 칸(토지 조회 + 건물분 + 합계)을 그린다. |
| (b) | 판매 블록을 유일한 입력 위치로 하고 ③의 양도시 두 칸을 안분 모드에서 숨긴다 — ③의 환산 분모 칸이 화면에서 사라져 「환산에 쓰는 값이 어디 있나」가 흐려진다. |

### Q-3 소유자 분리 건물의 건물분 (PR-2)

| 안 | 내용 |
|---|---|
| **(a) 추천** | 두 칸 + 읽기 전용 합계. 합계 = 가목 + 나목이 되므로 엔진의 기존 「총액 − 토지분」이 건물분을 정확히 복원한다 — 엔진·④·⑫ 변경 없음. ⑧에 건물 자산 건물분 필수(V8-B)만 더한다. |
| (b) | 건물분을 엔진에 직접 보내고 「총액 − 토지분」 후퇴를 건물 소유자 분리에서 끊는다 — ④·⑫·route·엔진 동기화(14지점)가 필요하다. |

### Q-4 옛 저장값(총액만 있고 건물분 빈칸) — 새로 포함되는 P1~P5 경로

| 안 | 내용 |
|---|---|
| **(a) 추천** | F-2 Q-2 (a)와 같이 ⑧이 건물분 칸을 지목해 막는다(합계 칸 옆 「토지분만 들어 있을 수 있어 계산에 쓰지 않습니다」 안내 재사용). |
| (b) | 막지 않는다 — 옛 이력이 토지분만으로 계속 계산될 수 있다. |

## 5. 구현 계획 (Q-1~Q-4 모두 (a) 기준)

### PR-1 일괄양도 안분 (P1·P2)

1. 술어 `buildingStdTransferTwoPartsApplies(asset)` — 건물 · 양쪽 소유 · 같은 날 · 겸용 아님 · 부담부증여 아님(PR-3에서 넓힘). 취득원인·환산 여부와 무관하다.
2. `withBuildingStdTotals`의 양도시 쪽을 이 술어로 바꾼다. 매매·환산이 아니어도 양도시 합계를 쓰게 된다.
3. `ApportionedPriceBlock`:
   - ③ 두 칸이 그려지면(`useEstimatedAcquisition` ∧ 취득 쪽 두 칸 술어) 읽기 전용 합계 + 안내만 둔다.
   - 아니면 토지 조회 + `TransferBuildingStdFields` + 합계를 그린다.
4. ⑧: 안분 모드 키 검사에 양도시 건물분 필수 · 옛 총액 차단을 더한다.
5. anchor: P1 덮어쓰기 재현(수정 전 실패) · P2 배분 531,250,000 · 옛 총액 차단. E2E: 안분 모드에서 판매 블록 조회 → 합계 유지.

### PR-2 소유자 분리 건물 (P4·P5)

1. 술어 `buildingStdAcqTwoPartsApplies(asset)` — 건물 · 같은 날 · 겸용 아님 · (양쪽 소유 ∧ 매매[F-2] ∨ 소유자 분리[취득원인 무관]).
2. `CompanionAcqStdPriceSection`(매매)·`NonPurchaseSplitInputsBlock`(비매매)의 취득시 칸을 두 칸으로 바꾼다. `AcqBuildingStdField` 변형 재사용.
3. `withBuildingStdTotals` 취득시 쪽을 이 술어로 바꾼다.
4. ⑧ V8-B: 건물 자산 소유자 분리 건물분 필수 · 옛 총액 차단. 엔진·④·⑫ 그대로(Q-3 a).
5. anchor: §1 P4·P5 수치를 고정(건물만 소유 697,058 / 0) · 토지만 소유. E2E 1건.

### PR-3 부담부증여 건물 (P3)

1. 양도시 판매 블록(PR-1 위젯 재사용)·취득시 `AssetSectionTransfer.tsx:272`를 두 칸으로 바꾼다. 술어를 부담부증여까지 넓힌다(소유자 분리 `bgOwnerSplitActive`·겸용은 제외 — 각자 칸이 있다).
2. ④ `single` 경로는 그대로 둔다(총액 = 가목 + 나목이면 엔진 sum이 맞다).
3. 지분 카드 `BurdenedGiftTrancheBasisBlock.tsx:73` — V-1 실측 뒤 같은 방식 적용 여부를 정한다.
4. anchor: 보충적 4,093,676 · 시가·환산 4,185,397 고정.

### PR-4 별개 취득 · 토지 1990.8.30. 전 매매 (P6)

1. `BundledLandSec164Button`을 일반 이름(`LandSec164PerSqmButton`)으로 바꿔 `PartAcqStdPrice` 토지 칸 아래에도 둔다.
   - 술어: 별개 취득 ∧ 토지 취득원인 매매 ∧ `landAcquisitionDate` < 1990-08-30.
   - 등급 기준일·CAP-2 판정은 토지 취득일을 쓴다.
2. 안내 문구를 바꾼다. 엔진·④·⑧ 그대로 둔다(㎡당 값 하나 — PR #4638과 같은 구조).
3. anchor: 버튼 노출 경계 · 「적용」 패치 1개. E2E 1건.

## 6. 확인 필요

- V-1: 부담부증여 지분 카드(`BurdenedGiftTrancheBasisBlock`) — 코드상 P3과 같은 위젯·같은 ④ 경로. 수치는 재지 않았다.
- V-2: 일괄양도 안분 모드에서 「일반건물」·「상가건물」도 판매 블록에서 `building`으로 묶여 같은 토지 조회 위젯을 받는다(`AssetSectionTransfer.tsx:170`). 엔진이 그 값을 안분 키로 쓰는지는 재지 않았다. 상가는 국세청 일괄고시(토지 포함)라 의미가 다르다.
- V-3: P6 경로의 토지 칸 조회가 1990 전 연도에 「없음」이 되는지 화면 실측. 같은 `LandPriceLookupField`라 두 칸 경로(SY-2)와 같을 것으로 보이나 실측하지 않았다.
- V-4: P1 화면 실측(두 칸이 실제로 동시에 보이는지) — 코드 판독과 probe(패치 순서 재현)로만 확인했다.

## 7. 검증 기록

- 2026-12-23 probe 두 묶음(P1·P2·P3 / P4·P5·P6) — 임시 vitest(실행 후 삭제). 수치는 §1 표.
- 인용 줄 번호: `StandardPriceInput.tsx:187,198-199` · `transfer-tax-api-burdened-gift.ts:478-487` · `transfer-tax-split-acq-price.ts:118` · `transfer-tax-split-acq-mode.ts:368-371` · `transfer-tax-validate-split.ts:199-232` · `transfer-tax-api-split.ts:273-275` · `LandBuildingSplitSection.tsx:154-189` · `AssetAreaSection.tsx:320-325` 직접 확인.

## 8. PR-1 구현 (2026-12-23 · P1·P2)

| 파일 | 내용 |
|---|---|
| `lib/calc/building-std-two-parts.ts` | `buildingAcqStdExpected`·`buildingTransferStdExpected`(토지분 + 건물분) · `buildingTransferPartsInAcqSection`(③에 양도시 두 칸이 있는가 — 매수 · 환산 · PHD 아님) · `buildingStdTransferPartsError`(양도시 절반 + **저장 총액 ≠ 합이면 차단**) · `buildingStdTwoPartsError`도 같은 「합과 다름」 검사 |
| `components/calc/transfer/BuildingSaleStdParts.tsx` (신규) | 판매 블록의 안분 키 — ③에 두 칸이 있으면 읽기 전용 합계 + 안내(Q-2 a), 없으면 토지 조회 + 건물 기준시가 + 합계 |
| `components/calc/transfer/CompanionSaleModeBlock.tsx` | `buildingStdTwoPartsApplies` 자산은 `ApportionedPriceBlock` 대신 위 컴포넌트 · `asset`/`onAssetChange` prop 추가 |
| `components/calc/transfer/asset-sections/AssetSectionTransfer.tsx` | 판매 블록에 `asset`/`onAssetChange` 전달 |
| `lib/calc/transfer-tax-validate-asset.ts` | 안분 키 검사 앞에 `buildingStdTransferPartsError` (실지취득도 — 종전 두 칸 검사는 환산 블록 안에만 있었다) |
| `components/calc/transfer/BuildingStdTwoPartsTotal.tsx` | 옛 값 판정을 「건물분 빈칸」에서 「저장 총액 ≠ 토지분 + 건물분」으로 넓힘(같은 `expected` 함수 — ⑧과 일치) |
| `components/calc/transfer/TransferStdPriceCards.tsx` | `TransferBuildingStdFields` placement `apportion` hint |

술어 범위는 F-2 그대로(`buildingStdTwoPartsApplies` — 매수 · 양쪽 소유 · 같은 날 · 부담부증여 아님). 비매매 양쪽 소유 건물의 안분 키는 이번 범위 밖이다(V-5).

### 8.1 검증

- anchor `__tests__/calc/building-std-apportioned-two-parts.anchor.test.ts` 5건: K1 실지취득 → 이 자산 안분 양도가 531,250,000 · K2 P1 덮어쓰기 재현 → ⑧ 차단 → 부분 칸 재입력 시 통과 · K3 옛 총액 차단 · K4 토지 칸 지목 · K5 구분 기재 대조.
  - **수정 전 코드에서 K2·K3·K4 실패**(K1·K5는 수정 전에도 통과 — 화면 경로는 아래 DOM·E2E가 지킨다).
- DOM anchor `__tests__/components/building-sale-std-parts.anchor.test.tsx` 4건: D1 실지취득 두 칸 · 총액 칸 없음 · 판매 블록이 총액을 직접 쓰지 않음 / D2 환산 → 입력 칸 0개 / D3 옛 총액 안내 / D4 토지 자산 대조.
- E2E `e2e/building-std-apportioned-two-parts.spec.ts` BA-1(실지취득 조회 + 건물분 → 340,000,000) · BA-2(환산 → 판매 블록 읽기 전용 · ③에만 입력 칸).
- 뮤테이션 4건 모두 잡힘(원복): 「합과 다름」 검사 끔 → K2 / ③ 판정 false → D2 / ⑧ 호출 끔 → K3·K4 / 판매 블록 분기 끔 → D1·D2·D3 · BA-1·BA-2.
- 관련 E2E 9 spec 통과(부하 119에서 2 spec이 시간 초과 → 단독 재실행 통과).
- vitest `__tests__/calc` + `__tests__/components` 2,567파일: 3 실패 → 2건은 부하 시간 초과(단독 통과), 1건 `self-built-housing-ui-wiring` N 「비주택(건물 단독)」은 주택 시료 총액 200M을 남긴 채 건물로 바꾼 사례가 새 「합과 다름」 검사에 걸린 것 — 의도된 차단이라 시료 총액을 건물 기준 160M으로 맞춤(단언 불변).

### 8.2 확인 필요 (추가)

- V-5: 비매매(상속·증여) · 양쪽 소유 건물의 안분 키 — 판매 블록이 아직 `StandardPriceInput`이다. `PreDeemedInputs` 등 같은 필드를 쓰는 칸이 있어 술어를 넓히기 전에 실측이 필요하다(PR-2 때 함께 본다).

## 9. PR-2 구현 (2026-12-23 · P4·P5)

| 파일 | 내용 |
|---|---|
| `lib/calc/building-std-two-parts.ts` | `buildingStdAcqTwoPartsApplies` — F-2 경로 ∨ 건물 소유자 분리(취득원인 무관 · `!isSeparateAcquisition` · 부담부증여 아님). `withBuildingStdTotals`는 취득시·양도시 술어를 따로 본다(양도시는 F-2 그대로). `buildingStdAcqPartsError`(취득시 절반 — F-2 ⑧과 V8-B 공용). |
| `lib/calc/transfer-tax-validate-split.ts` | V8-B: 건물 소유자 분리 → `buildingStdAcqPartsError`. V8의 「총액 칸」 요구는 두 칸 경로에서 건너뛴다(총액은 읽기 전용 — 빈 총액은 V8-B가 건물분 칸을 지목). |
| `components/calc/transfer/NonPurchaseSplitInputsBlock.tsx` | 건물이면 토지 공시지가(`np-land-std-acq`) + `AcqBuildingStdField` bundled + 합계(`np-std-total-acq`) |
| `components/calc/transfer/CompanionAcqStdPriceSection.tsx` | 취득시 칸만 `twoPartsAcq`(새 술어) — 양도시는 F-2 `twoParts` 그대로 |

엔진·④·⑫ 변경 없음(Q-3 a) — 엔진 토지분 면적(`resolveAcqAreaForStdPrice`)과 화면 토지분 면적이 같은 술어(`usesTransferAreaForAcqStdPrice`)라 「총액 − 토지분」 = 건물분이 정확히 나온다.

### 9.1 검증

- anchor `__tests__/calc/building-std-owner-split-two-parts.anchor.test.ts` 6건: O1 증여 건물만 소유 → 결정세액 697,058 · O2 매매 환산 → 0 · O3 건물분 빈칸 · O4 옛 총액 · O5 덮어쓴 총액 차단 · O6 범위 밖 대조. **수정 전 코드에서 O1~O5 실패.**
- DOM anchor `__tests__/components/building-owner-split-std-parts.anchor.test.tsx` 4건: S1 증여 두 칸 · 총액 칸 없음 / S2 매매 / S3 옛 총액 안내 / S4 대조.
- E2E `e2e/building-owner-split-std-parts.spec.ts` BO-1: 조회는 토지분만 → 건물분 입력 → 합계 150,000,000 저장.
- 뮤테이션 4건 모두 잡힘(원복): 술어 확장 끔 → O1~O5·S1~S3 / V8-B 끔 → O3~O5 / 비매매 분기 끔 → S1·S3 / 매매 칸을 종전 술어로 → S2.

### 9.2 기존 테스트 조정 (단언의 의미는 유지)

- `__tests__/components/price-year-boundary-requery.anchor.test.tsx` (e): 건물 비매매 블록이 이제 `LandPriceLookupField`(버튼 「공시지가 조회」)다. 연도 재조회(2024 → 2025)·㎡당 패치 단언은 그대로 두고, 「총액 칸에 토지분 120,000을 쓴다」 단언은 결함 동작이라 「이 블록은 총액을 쓰지 않는다」로 바꿨다.
- `__tests__/calc/carryover-validate-parity.anchor.test.ts` H-5 격자: 건물 시료 총액을 토지분 + 건물분(200M)으로 맞추고, **의도된 ⑧/⑫ 비대칭** 4칸(건물 × 소유자 분리 2 × 「건물분 빈칸」·「총액 빈칸」)을 명시했다 — ⑧은 건물분 칸으로 막고, ⑫는 건물분을 받지 않아(「총액 − 토지분」) 구별하지 못한다(Q-3 a · Q-4 a의 귀결).
- E2E 두 spec(`transfer-self-owns-filing-form` · `transfer-companion-owner-split-std-channel`)의 건물 소유자 분리 시료가 총액만 있고 건물분 칸이 비어 있었다(= Q-4 a로 막는 옛 저장 모양). 총액 − 토지분 값을 건물분 칸에 넣었다(20M · 60M) — 엔진이 구하던 값과 같아 기대 세액 불변.
- 회귀: vitest calc+components 2,572파일 전부 통과 · 소유자 분리·건물 E2E 7 spec 18건 통과(시료 조정 후).
- 「총액 빈칸 + 부분 다 있음」도 ⑧이 막는다(`totalStale` — ⑫가 총액을 요구하므로 화면에서 건물분을 다시 입력해 합계를 다시 쓰게 한다).

### 9.3 확인한 것 · 남은 것

- 매매 환산 소유자 분리의 **양도시 총액**(`standardPriceAtTransfer`, 종전 단가×면적 위젯)은 계산에 쓰이지 않는다 — 340M/300M 입력의 결정세액이 같다(probe). 그런데 ⑧은 그 칸을 요구한다(「양도 당시 기준시가를 입력하세요」). → V-6: 쓰이지 않는 칸 요구 — 별건.
- V-7: 이월과세(`carryover_gift`) 건물 소유자 분리 — 건물분 칸의 계산기 prefill 취득일이 증여일이다(증여자 취득일이 아니다). 사용자가 계산기 안에서 날짜를 바꿔야 한다. 수치 영향은 재지 않았다.

## 10. PR-3 구현 (2026-12-23 · P3)

| 파일 | 내용 |
|---|---|
| `lib/calc/building-std-two-parts.ts` | `buildingStdBgTwoPartsApplies`(건물 · 부담부증여 · 양쪽 소유 · 같은 날 · `bgHouseSplitMode` 아님) · `buildingStdTransferTwoPartsApplies`(F-2 ∨ 부담부증여 — 판매 블록·⑧ 양도시 절반·`withBuildingStdTotals` 양도시) · 취득시 술어에 부담부증여 추가 |
| `components/calc/transfer/CompanionSaleModeBlock.tsx` · `BuildingSaleStdParts.tsx` | 부담부증여 건물의 양도시 칸도 두 칸(안내 문구는 §159 평가·환산 분모용 · `TransferBuildingStdFields` placement `bgTransfer`) |
| `components/calc/transfer/asset-sections/AssetSectionTransfer.tsx` | 부담부증여 취득시 칸 → 토지 공시지가(`bg-land-std-acq`) + 건물분 + 합계(`bg-std-total-acq`) |
| `lib/calc/transfer-tax-validate-bg.ts` | (5-c⁰ᴮ) 양도시(칸이 있을 때)·취득시(`needsBgAcqStdPriceInput`) 두 칸 검사 · K-5 총액 검사는 이 경로에서 건너뜀(빈 총액 대신 빠진 부분 칸을 지목) · **축 B 지분 카드는 제외**(아래 V-1) |

④는 그대로(「단일 공시가격」 경로가 총액을 건물 자리에 싣는다 — 총액 = 토지분 + 건물분이면 엔진 sum이 맞다).

### 10.1 검증

- anchor `__tests__/calc/building-std-bg-two-parts.anchor.test.ts` 4건: B1 두 부분 → 결정세액 11,332,800(총액 400M/200M 직접 입력과 같다) · B2 조회 결과만(토지분만) → ⑧ 차단, ⑧을 건너뛰면 **16,336,500**(5,003,700 과다) · B3 덮어쓴 총액 차단 · B4 범위 밖. **수정 전 코드에서 B1~B3 실패.**
- DOM anchor `__tests__/components/building-bg-std-parts.anchor.test.tsx` 3건: P1 양도시·취득시 두 칸 · 총액 칸 없음 / P2 옛 총액 안내 / P3 주택 대조.
- E2E `e2e/building-bg-std-parts.spec.ts` BG-1.
- 뮤테이션 4건 모두 잡힘(원복): 술어 끔 → B1~B3·P1·P2 / ⑧ (5-c⁰ᴮ) 끔 → B2·B3 / 취득시 분기 끔 → P1·P2 / 판매 블록에서 부담부증여 제외 → P1·P2.
- 기존 테스트 조정: `bg-std-mode-transfer-std-required` S-2(건물) — 총액만 넣던 시료를 두 부분(합 400M/200M — 세액 불변 11,332,800)으로, 「비움」을 양도시 건물분 칸으로(⑧ 그 칸 · route 400 그대로).

- E2E `bg-owner-split-calc` BGO-E6(소유자 같음 · 부담부증여) 시료가 총액만 있고 건물분이 비어 있었다(Q-4 a로 막는 모양) — 총액이 같도록 부분 값(양도시 1,000,000 × 100㎡ + 1억 · 취득시 300,000 × 100㎡ + 5천만)을 넣었다. 단언(「증여한 부분」 표기 없음)은 그대로.
- 회귀: vitest calc+components 2,574파일 — 부하 90에서 7파일 실패 → 단독 재실행 6파일 통과 · 1파일(`gb-bg-carryover-donor-price-residue` 5초 초과)은 **master 코드에서도 같은 부하에서 같은 시간 초과**(변경 무관). 부담부증여·건물 E2E 5 spec 20건 통과(시료 조정 후).

- pre-push(`__tests__/api` 포함)에서 7파일 16건 — 모두 **부담부증여 건물 시료가 총액만 넣은 모양**(Q-4 a로 막는 상태)이었다. 총액이 같도록 부분 값(㎡당 × 100㎡ + 건물분)을 넣었다 — 기대 세액·양도차익 불변:
  `transfer.route.bg-axis-b-share-own-acquisition-other-kinds` · `…bg-axis-b-share-std-transfer`(SD-2 건물은 빈 칸 지목이 ㎡당 공시지가 칸으로 바뀜 — 「자산 1을 짚는다」 단언 유지) · `…bg-carryover-k5-donor-std-sum` · `…bg-carryover-k5-scenario-b-sec163-9` · `…bg-gift-building-std-required`(주택·상가 대조 사례에는 붙이지 않음) · `…bg-pre-deemed-fractional-other-kinds` · `…building-163-9-proviso` PD6.

### 10.2 V-1 결론 (지분 카드)

- ⑧은 지분 카드를 자산 1과 병합한 값으로 검사한다(`mergePrimaryBasic`). 병합은 양도시 총액·㎡당 값만 자산 1에서 가져오고 **양도시 건물분은 가져오지 않는다** — 지분 카드에는 두 칸도 없다.
- 새 검사를 지분 카드에 걸면 화면에 없는 칸을 요구하는 막다른 길이 된다 → **지분 카드는 이번 범위에서 제외**(⑧ `!shareCard`). 지분 카드의 「이 지분의 취득시 기준시가(물건 전체)」는 여전히 단가×면적 위젯 — 토지분만 들어갈 수 있다(V-1 열림 · 별건).

## 11. PR-4 구현 (2026-12-23 · P6)

- `BundledLandSec164Button` → `LandSec164PerSqmButton`(testid 접두 prop — 두 칸 경로는 종전 `bundled-land-sec164-*` 그대로).
- 술어 `splitLandSec164ButtonShown`(`lib/calc/building-land-sec164.ts`): 건물(토지 제외) ∧ 호스트 매매·신축 ∧ 별개 취득(`isSeparateAcquisition`) ∧ 토지 원인 표시 없음(`landCauseDisplay === ""` — D1 상속·증여·P3 A 이월과세 제외) ∧ `landAcquisitionDate` < 1990-08-30.
- `PartAcqStdPrice` 토지 카드: 술어 ∧ 비소유 안내 없음 ∧ 실거래가(계산 미사용) 안내 없음 → 칸 hint 교체 + 버튼. 「적용」 = `standardPricePerSqmAtAcq` 하나 · 기준일 = 토지 취득일. ⑧·④·엔진 변경 없음.

### 11.1 검증

- anchor `__tests__/components/split-land-sec164-button.anchor.test.tsx` 4건(L1 경계 7사례 · L2·L3 적용 패치 · L4 비소유·실거래가 · L5 기준일 = 토지 취득일). 수정 전(버튼 없음) L2·L3 실패.
- 뮤테이션 4건 catch: 버튼 숨김 · 토지 원인 조건 제거 · 경계 `<=` · 기준일을 건물 취득일로(L5만 잡는다 — ㎡당 값은 날짜와 무관하고 1985.1.1. 전 의제취득일 라벨만 날짜를 탄다).
- E2E `e2e/split-land-sec164-button.spec.ts` SL-1 + 기존 BL-1 통과. 관련 vitest 48파일 972건 통과.

### 11.2 범위 밖 (한계)

- 건물 상속·증여 + 토지 매매(D2) — 호스트가 상속·증여라 술어가 거른다. 토지 1990 전 매매여도 버튼이 없다.
- 주택 별개 취득의 1990 전 토지 — 부수토지가 §164⑦ 3-시점 경로와 맞물려 이 PR에서 열지 않았다(확인 필요).
- V-3(그 칸의 조회가 1990 전 연도에 「없음」인지 화면 실측)은 하지 않았다.

## 12. 남은 확인 항목 측정 (2026-12-23 · 사용자 지시 「남은 확인 항목 모두 측정해」)

임시 probe 3개(`__tests__/calc/_probe-rem.test.ts` · `__tests__/api/_probe-v1a.test.ts` · `__tests__/api/_probe-v7.test.ts` — 실행 후 삭제) · master 785675c7c.

| 항목 | 경로 | 결과 | ⑧ | 판정 |
|---|---|---|---|---|
| V-2 | 일괄양도 안분 · 일반건물 · 매수 | 안분 키 토지분만 300M vs 정상 531.9M → 결정세액 합계 202,410,000 vs 190,702,103 (**+11,707,897**) · 안분 양도가 500M/500M vs 639,379,733/360,620,267 | 통과 | 결함 |
| V-2 | 일괄양도 안분 · 상가 · 매수 | 안분 키 300M vs 450M(국세청 일괄고시 예시) → 202,410,000 vs 194,010,000 (**+8,400,000**) | 통과 | 결함 |
| V-5 | 일괄양도 안분 · 건물 증여·상속 · 양쪽 소유 | 안분 키 300M vs 340M → 215,010,000 vs 213,697,500 (**+1,312,500**) · 증여·상속 같은 값 | 통과 | 결함 |
| V-6 | 건물 소유자 분리 · 매매 환산 · 양도시 총액 | 총액 300M·340M·900M 모두 결정세액 10,908,917(**안 쓰인다**) · 빈칸이면 ⑧ 「양도 당시 기준시가」 **그리고 ⑫ 400**(「환산취득가 사용 시 양도시 기준시가 필수」) | 요구 | 쓰이지 않는 칸 요구 — ⑧·⑫ 둘 다 |
| V-7 | 이월과세 · 건물 소유자 분리(건물만) · 증여자 **실가** | 건물 계산기 prefill 취득일 = 증여일. 같은 건물(2010 신축 300㎡ · 위치 공시지가 같게 둠)을 2015(증여자 취득) vs 2023(증여)으로 계산 → 245,100,000 vs 271,500,000 → 산출세액 154,955,361 vs 152,503,988 (**−2,451,373**, 증여일 값을 그대로 적용할 때) | 통과 | 결함(prefill 날짜) |
| V-8 (새로) | 이월과세 · 건물 소유자 분리 · 증여자 **환산** | 소유자 분리 칸의 건물분(245.1M → 100M)·합계를 바꿔도 산출세액 189,810,000 그대로 — 엔진은 「이월과세 블록 증여자 취득시 기준시가 − 토지분」을 쓴다(블록 값 3억 → 2억이면 265,410,000). 그런데 ⑧ V8-B는 건물분 빈칸을 막는다 | 요구 | 쓰이지 않는 칸 요구 · 같은 값 두 칸 |
| V-1a | 부담부증여 지분 카드 · 시가 + 매매사례가액(K-6)·감정가액(K-7) | 토지분만 총액 63,418,928 vs 정상 63,189,104(+229,824) · **#4668 뒤 ⑧이 막는다** | 차단 | 해소됨 |

주의:
- V-2·V-5는 표본 의존이다 — 같은 표본에서 토지(동반 자산)를 2010 취득으로 두면 두 자산 장기보유특별공제율이 모두 상한이라 결정세액 합계가 같았다(안분 양도가만 다름). 위 수치는 토지 2020 취득.
- V-2의 화면 경로(판매 블록이 일반건물·상가를 `building`으로 묶어 단가×면적 위젯을 쓴다 — `AssetSectionTransfer.tsx:173-175` · `CompanionSaleModeBlock.tsx:120-128`)는 코드 판독이다. 일반건물의 정상 키 = 토지 공시지가 × 토지 면적 + 건물 기준시가(531.9M) · 상가는 국세청 일괄고시(토지 포함) 값.
- V-7은 위치 공시지가를 두 해에 같게 둔 단순화다 — 실제 차이는 그 해 공시지가에 따라 달라진다. 이월과세 환산(V-8)에서는 이 칸이 쓰이지 않아 날짜 영향이 없다.
- V-6·V-8은 세액 오류가 아니라 입력 요구 문제다. V-6은 ⑫(Zod)도 요구하므로 ⑧만 풀면 화면 통과 ↔ ⑫ 400 모순이 된다.

