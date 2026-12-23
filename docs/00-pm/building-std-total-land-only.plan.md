# 건물(토지 제외) 자산 — 기준시가 총액 칸이 토지분(개별공시지가 × 면적)만 채운다 · 계획서

- 버전: v1.1 (2026-12-23 — 구현 §9)
- 출처: [std-price-year-building-pre1990.plan.md](std-price-year-building-pre1990.plan.md) §5 F-2 · 사용자 지시 「남은 별건 1건 진행해」
- 상태: **Q-1 (a) · Q-2 (a) — 사용자 결정 2026-12-23 「추천안으로 진행해」** · 구현 §9
- 세액 영향: **있다.** 같은 입력에서 결정세액이 30,616,078원 다르다(§1.2). 단, 사용자가 「공시가격 조회」를 누르거나 ㎡당 단가를 넣어 총액이 자동으로 채워진 경우에 한한다. 총액을 직접 고쳐 쓰면 영향이 없다.

## 1. 현상

### 1.1 대상 경로

| 조건 | 값 |
|---|---|
| 자산 종류 | 「건물(토지 제외)」 (`assetKind: "building"`) |
| 소유 | 토지·건물 모두 본인 (`selfOwns: "both"`) |
| 취득일 | 토지·건물 같은 날 (`hasSeperateLandAcquisitionDate` 꺼짐) |
| 취득가액 | 환산 (`useEstimatedAcquisition`) |
| 칸 | ③ 취득 「취득시 기준시가」·「양도시 기준시가」 (`CompanionAcqStdPriceSection.tsx` `StandardPriceInput` 두 개) |

- 두 칸 모두 `propertyKind = building_non_residential`이다(`CompanionAcqPurchaseBlock.types.ts` `toPropertyKind`).
- 조회 대상은 개별공시지가다. `toPropertyType`이 주택이 아니면 `"land"`를 돌려준다(`StandardPriceInput.tsx:76-77`).
- 총액은 세 경로로 `㎡당 단가 × 면적`이 쓰인다:
  - 조회 버튼: `StandardPriceInput.tsx:199`
  - 단가 입력: `StandardPriceInput.tsx:148`
  - 면적 입력: `StandardPriceInput.tsx:161`
- 둘 다 입력되면 칸 안내가 「단가 × 면적 자동계산」으로 바뀐다(`StandardPriceInput.tsx:211-219`). 종전 안내 「토지분 = ㎡당 공시지가 × 면적, 건물분 = 총액 − 토지분」(`CompanionAcqStdPriceSection.tsx:203`)은 이때 가려진다.
- 그 결과 총액은 **토지분(가목)뿐**이다. 건물분(나목)은 어디에도 들어가지 않는다.
- 이 경로에는 건물 기준시가 칸이나 「건물 기준시가 계산」 런처가 없다. `AcqBuildingStdField`는 주택 소유자 분리·별개 취득에서만 그려진다.

실측:
- 취득시 칸: 앞 계획서 §1.1 P2. 건물 1995-03-01 취득, 조회 단가 500,000 × 100㎡ → 총액 50,000,000.
- 양도시 칸: 같은 컴포넌트·같은 `propertyKind`이므로 같은 동작이다(코드 확인 · 화면 실측 안 함 — V-1).

### 1.2 세액 영향 (vitest probe · ⑧ → ④ → route 실제 경로 · 세율 mock `makeMockRates`)

시료: 건물 · 매매 · 2005-06-01 취득 · 2026-02-16 양도 · 양도가 1,000,000,000 · 환산 · 토지 100㎡.

| # | 취득시 총액 | 양도시 총액 | ⑧ | 양도차익 | 개산공제 | 결정세액 |
|---|---|---|---|---|---|---|
| L (조회 결과 — 토지분만) | 100,000,000 (1,000,000 × 100) | 300,000,000 (3,000,000 × 100) | 통과 | 663,666,667 | 3,000,000 | **158,886,666** |
| LB (토지분 + 건물분 50,000,000 / 40,000,000) | 150,000,000 | 340,000,000 | 통과 | 554,323,530 | 4,500,000 | **128,270,588** |

- 손계산과 맞는다:
  - L: 환산취득가 = 1,000,000,000 × 100,000,000 ÷ 300,000,000 = 333,333,333. 차익 = 1,000,000,000 − 333,333,333 − 3,000,000 = 663,666,667.
  - LB: 환산취득가 441,176,470. 차익 554,323,530.
- 엔진은 이 경로에서 총액만 쓴다:
  - 토지 취득일이 없으면 `calcSplitGain`이 일찍 끝난다(`transfer-tax-split-gain.ts:94`).
  - 그래서 단일 경로가 `총액 ÷ 총액` 비율로 환산한다.
- 차이의 방향(어느 쪽이 커지는가)은 건물분과 토지분의 시점별 비율에 달려 있다. 한쪽으로 단정할 수 없다.
- 대조군 — 같은 시료에 「건물만 본인 소유」(`selfOwns: "building_only"`)를 주면 ⑧·⑫ 모두 막는다. 양도시 건물분(나목) 칸을 따로 요구하기 때문이다(「…건물분이 필요합니다 — 「건물 기준시가 계산」으로 산정해 입력하세요」). 그 경로에는 이 결함이 없다.
  - ⚠️ **정정(2026-12-23):** 위 대조군은 **양도시** 칸만 본 것이다. 취득시 칸은 막지 않아 소유자 분리 건물도 결함이 있다(건물분 = 총액 − 토지분 = 0). → [building-std-land-only-other-paths.plan.md](building-std-land-only-other-paths.plan.md) §1 P4·P5

## 2. 원인

- 「건물(토지 제외)」은 부수토지를 함께 가진 자산으로 설계돼 있다(`AssetAreaSection.tsx` 축 A 주석 · U-12, 2026-07-30). 토지 면적 칸이 있고 `selfOwns: "both"`가 기본값이다.
- 그러면 이 자산의 기준시가 총액은 **토지(가목) + 건물(나목)**이어야 한다.
- 위젯은 토지 자산용 `단가 × 면적` 모드를 그대로 빌려 썼다. 그래서 가목만 총액에 들어간다.
- 같은 모양의 자산인 일반건물(토지+건물 일괄)은 이미 두 칸으로 받는다: 토지 ㎡당 공시지가 + 건물 기준시가 총액·계산기(`GeneralBuildingBlock`). 「건물(토지 제외)」만 한 칸이다.

## 3. 법령 (KoreanLaw MCP — 「소득세법」 §99, 시행 2026.7.1. 본문)

- §99①1호 가목 토지: 개별공시지가.
- §99①1호 나목 건물: 「건물(다목 및 라목에 해당하는 건물은 제외한다)의 신축가격, 구조, 용도, 위치, 신축연도 등을 고려하여 매년 1회 이상 국세청장이 산정·고시하는 가액」.
  - 다목(오피스텔·상업용 건물)과 달리 「이에 딸린 토지를 포함한다」가 없다.
  - 그러므로 나목 가액에는 토지가 들어가지 않는다.
- ⇒ 토지와 건물을 함께 양도하는 「건물(토지 제외)」 자산의 기준시가는 가목 + 나목이다. 개별공시지가만으로는 채워지지 않는다.

## 4. 사용자 결정

### Q-1 고치는 방식

| 안 | 내용 | 장단 |
|---|---|---|
| **(a) ★ 두 칸으로 나눈다** | 취득시·양도시 각각을 두 칸으로 나눈다: ① 토지분 = ㎡당 공시지가 × 면적(지금 조회 그대로) ② 건물분(나목) = 직접 입력 + 「건물 기준시가 계산」 모달. 건물분은 기존 필드 `buildingStandardPriceAtAcq`·`buildingStandardPriceAtTransfer`와 기존 칸 `AcqBuildingStdField`·`TransferBuildingStdFields`를 재사용한다. 총액은 같은 onChange 처리에서 「토지분 + 건물분」으로 기록하고 읽기 전용으로 보여 준다(useEffect 미러링 없음). | 일반건물·주택 소유자 분리와 같은 입력 모양이다. 총액 필드를 그대로 두므로 ④·⑥·⑫ 판독처가 바뀌지 않는다. 화면 변경이 가장 크다(예상 2~3시간). |
| (b) 한 칸 유지 · 조회가 총액을 덮지 않음 | 조회·단가 입력은 단가와 「토지분 ○원」 표시만 바꾼다. 「건물 기준시가 계산」 버튼이 「토지분 + 계산값」을 총액에 채운다. 건물분을 직접 넣으려면 사용자가 더해서 총액을 쓴다. | 새 칸이 없다(예상 1.5시간). 대신 건물분이 따로 저장되지 않아, 나중에 단가를 다시 조회하면 합계를 다시 맞춰야 한다. |
| (c) 안내만 | 칸 곁에 「총액 = 토지분 + 건물 기준시가」 경고를 단다. | 조회를 누르면 지금처럼 토지분만 들어간다. |

### Q-2 건물분이 비어 있을 때 (옛 저장분 포함)

(a)안을 고르면 이 결정이 필요하다.

| 안 | 내용 |
|---|---|
| **(a) ★ ⑧에서 막는다** | 환산 분자·분모에 건물분이 없으면 「건물 기준시가(나목)를 입력하세요」로 막는다(자동 fallback 금지 규칙). 총액만 저장된 옛 이력도 건물분을 넣어야 계산된다. 칸에는 옛 총액을 안내로 보여 준다. |
| (b) 옛 총액을 그대로 쓴다 | 건물분이 비어 있으면 저장된 총액을 읽는다. 옛 이력은 그대로 계산되지만, 토지분만 들어 있던 값도 그대로 통과한다(지금 결함이 옛 이력에 남는다). |

- 「총액 − 토지분」을 건물분으로 추정하는 안은 넣지 않았다. 자동 안분 fallback 금지 규칙에 걸린다.

## 5. 범위

- **이번(Q-1 결정 뒤 PR 1개)**: 위 §1.1 경로의 취득시·양도시 칸.
- **범위 밖 · 확인 필요**:
  - 별개 취득(토지·건물 취득일 다름): 파트 카드가 이미 둘로 받는다.
  - 소유자 분리: §1.2 대조군에서 막히는 것을 확인했다.
  - 부담부증여 칸(`BurdenedGiftTrancheBasisBlock`)·비매매 분리(`NonPurchaseSplitInputsBlock`)·양도가액 모드(`CompanionSaleModeBlock`): 같은 `building_non_residential` 위젯을 쓴다. 이 결함이 있는지 보지 않았다(V-2).
  - 취득세(`components/calc/acquisition/Step1.tsx`)·재산세(`components/calc/property/Step0.tsx`)의 같은 위젯: 세목이 다르고 시가표준액 정의가 달라 보지 않았다(V-3).

## 6. 구현 계획 (Q-1 a · Q-2 a 기준)

| 단계 | 파일 | 내용 | 확인 |
|---|---|---|---|
| 0 Pre-Do anchor | `__tests__/calc/` 새 anchor | §1.2 L·LB를 route 경로로 고정한다. 「건물분 빈칸 → ⑧ 차단」 단언은 지금 실패해야 한다. | 지금 실패 → 구현 뒤 통과 |
| 1 | `lib/calc/` 새 leaf `buildingAssetStdTotal(asset, side)` | 「토지분 + 건물분」 계산과 「이 경로인가」 술어를 둔다(⑤·⑧이 공유). | 단위 테스트 |
| 2 | `CompanionAcqStdPriceSection.tsx` | 이 경로에서 취득시·양도시 칸을 「토지분(StandardPriceInput) + 건물분(`AcqBuildingStdField`·`TransferBuildingStdFields`) + 총액(읽기 전용)」으로 그린다. 총액은 같은 onChange에서 기록한다. | DOM anchor |
| 3 | `lib/calc/transfer-tax-validate-*.ts` (⑧) | 이 경로 + 환산이면 건물분 필수. 이동 칸 `data-field`. | ⑧ 단위 테스트 |
| 4 | E2E `e2e/` 새 spec | 건물 · 조회 mock → 토지분 채움 → 건물분 입력 → 총액 = 합 → 계산 → request body `standardPriceAtAcquisition` = 합 | 뮤테이션: 총액 기록에서 건물분 빼기 → 실패 |

- 14지점:
  - ①②③: 기존 필드 재사용 — 바뀌지 않는다.
  - ④: 총액 필드를 그대로 보낸다 — 바뀌지 않는다.
  - ⑤: 바뀐다.
  - ⑥: 총액을 읽는다 — 바뀌지 않는다.
  - ⑧: 바뀐다.
  - ⑫⑬⑭: 바뀌지 않는다.
- 예상 2~3시간이다. 800줄 정책: `CompanionAcqStdPriceSection.tsx`는 지금 295줄이다.

## 7. 확인 필요

- V-1: 양도시 칸의 같은 동작을 화면에서 실측한다(코드로만 확인).
- V-2: §5의 다른 양도세 호출처 3곳에 같은 결함이 있는지 본다.
- V-3: 취득세·재산세 호출처 — 세목별 시가표준액 정의로 따로 판단한다.
- V-4: 건물분 칸을 이 경로에 열 때 기존 별개 취득 testid(`split-building-std-acq-card`)와 겹치지 않게 한다. `AcqBuildingStdField`는 variant별로 testid를 나눈다 — 새 variant가 필요한지 확인한다.
- V-5: 부수토지가 없는 건물(지상권 위 건물 등)을 이 자산 종류로 입력하는 경로가 있는지 본다. 있다면 토지분이 0인 경우를 막지 않아야 한다.

## 8. 검증 기록

- probe `__tests__/calc/zz-probe-f2.test.ts`는 실행 뒤 지웠다. 로그는 세션 한정 scratchpad `f2.log`에 있다.
- 법령: KoreanLaw MCP `get_law_text`(소득세법 제99조, 시행 2026.7.1.).

## 9. 구현 (2026-12-23 · Q-1 a · Q-2 a)

§6 계획에서 바뀐 점:
- 총액은 화면 칸 처리에서 쓰지 않는다. **자산 패치를 적용하는 곳**(`CompanionAssetsSection.updateAsset`)에서 다시 쓴다. ① 기본정보 면적 칸도 같은 길을 지나므로, 면적을 고쳐도 총액이 어긋나지 않는다(anchor T2).
- 토지분 칸은 `StandardPriceInput` 대신 `LandPriceLookupField`(개별공시지가 칸 필수 컴포넌트)를 쓴다. `StandardPriceInput`은 조회할 때 총액을 따로 덮어써서, 같은 패치 경로로 합계를 지킬 수 없다.

| 파일 | 변경 |
|---|---|
| `lib/calc/building-std-two-parts.ts` (새) | 술어 `buildingStdTwoPartsApplies`(건물 · 매매 · 부담부증여 아님 · 양쪽 소유 · 같은 날 취득). 토지분 `buildingAcqLandStd`·`buildingTransferLandStd`. 패치 `withBuildingStdTotals`: 부분 값이 바뀔 때만 총액 = 토지분 + 건물분이고, 하나라도 비면 빈 값이다. 자산 종류만 바뀔 때는 총액을 지우지 않는다. ⑧ `buildingStdTwoPartsError`. |
| `components/calc/transfer/CompanionAssetsSection.tsx` | `updateAsset`이 패치에 `withBuildingStdTotals`를 적용한다(언마운트 뒤 늦은 패치도 같다). |
| `components/calc/transfer/CompanionAcqStdPriceSection.tsx` | 이 경로에서 취득시·양도시를 「토지 공시지가(`LandPriceLookupField`) + 건물 기준시가 + 합계(읽기 전용)」로 그린다. |
| `components/calc/transfer/AcqBuildingStdField.tsx` | variant `bundled`(필수 표시 · 안내 · testid `bundled-building-std-acq` · 계산기에 취득시 공시지가를 넘긴다). |
| `components/calc/transfer/BuildingStdTwoPartsTotal.tsx` (새) | 합계 표시. 건물분이 비어 있는데 총액이 남아 있으면(옛 저장값) 「계산에 쓰지 않습니다」 안내를 낸다. |
| `lib/calc/transfer-tax-validate-acquisition.ts` (⑧) | 「4) 환산 기준시가」 앞에서 토지 단가·면적 → 취득시 건물분 → 양도시 토지 → 양도시 건물분 순으로 빠진 칸을 지목한다. |

- 14지점:
  - ①②③: 기존 필드 — 바뀌지 않는다.
  - ④⑫⑬⑭: 총액 필드 그대로 — 바뀌지 않는다.
  - ⑤⑧: 바뀐다.
  - ⑥: 총액을 읽는다 — 바뀌지 않는다.
- 테스트:
  - anchor `__tests__/calc/building-std-two-parts.anchor.test.ts` 6건(T1 route 결정세액 128,270,588 · T2 면적 변경 · T3·T4 ⑧ 차단 · T5·T6 대조). Pre-Do 때 T3·T4가 실패하는 것을 확인했다.
  - `__tests__/components/std-price-year-pre1985.anchor.test.tsx` H3·H4는 토지분 칸 연도를 읽도록 바꿨다. 뮤테이션: 토지분 칸 연도를 1990 고정 → H3 실패.
  - E2E `e2e/building-std-two-parts.spec.ts` BS-1·BS-2. `e2e/std-price-year-pre1985.spec.ts` SY-2는 토지분 칸으로 옮겼다.
  - 뮤테이션 2건(합계에서 건물분 빼기 · `updateAsset` 연결 끊기) → BS-1·BS-2가 실패한다.
- 계산 버튼까지 누르는 화면 흐름은 E2E에 없다. 같은 저장값이 ④ → route로 가는 것은 anchor T1이 확인한다.
- 남은 한계:
  - 1990.8.30. 전 취득 건물의 토지분은 조회해도 「없음」이다. 사용자가 §164④ 환산값(㎡당)을 직접 넣어야 한다(토지 자산의 토지등급 환산 위젯은 이 경로에 없다).
    - → 칸 옆 「§164④ 환산 계산」 버튼 계획: [building-land-sec164-button.plan.md](building-land-sec164-button.plan.md) (2026-12-23 · Q-1 결정 대기)
  - §7 V-2·V-3 그대로.
