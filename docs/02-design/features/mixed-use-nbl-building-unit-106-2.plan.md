# 겸용주택 비사업용 토지 — 「1동/1구의 건물」 구분 칸 (지방세법 §106②)

- 작성일: 2026-12-16
- 대상: 양도소득세 > 겸용주택 > 면적·부수토지·지역 정보 카드(`MixedUseAreaInputs.tsx`) + 엔진 비사업용 토지 배율초과 판정
- 규모 판정: **대** — 엔진 input 신규 필드 1개 → 14 동기화 지점 + 엔진 carve 신규 + 술어 leaf 신규
- 상태: **PR-A(엔진) 머지 · PR-B(가드·Zod·화면·결과) 진행** — Q-2·Q-3·Q-4는 권장안대로 확정(사용자 «시작해», 2026-12-16). 자가 검토 루프 미수행.
- 출처: 집행기준 104의3-168의12-3·-4 대조(2026-12-15, 메모리 `project_nbl_housing_scope_106_2`) → 세액 영향 실측(2026-12-16, §1-2) → 엔진·UI 시니어 조사 2건(§9 표기)
- ⚠️ **G-4와 무관**: 다가구 구획 선택(§155⑮·집행기준 104-167의3-4)은 2026-12-13 종결 결정(재제안 금지)이다. 이 계획의 «1구»는 **지방세법 §106②의 건물 구분**이고 다가구 구획·중과 주택 수와 아무 관계가 없다. 칸 안내에 다가구 구획 선택을 넣지 않는다.

## 0. 요구

1. 비과세가 성립하지 않는 겸용주택의 비사업용 토지(NBL) 계산에 «1동의 건물 / 1구의 건물» 구분을 반영한다.
2. 구분은 사용자가 고른다(자동 판정·자동 안분 fallback 금지). 두 해석의 결과가 같으면 묻지 않는다.
3. 1동 선택(= 현행)의 결과는 바뀌지 않는다.

## 1. 현황 실측

### 1-1. 코드 (✓ = 이 계획 작성자가 직접 Read)

| 사실 | 위치 |
|---|---|
| ✓ NBL 배율초과는 «주택 부수토지(면적비율 안분) × 주택 정착면적 × 배율» 한 가지 = §106②1호(1동) 방식 | `transfer-tax-mixed-use-helpers.ts:225` `calcExcessLandRatio` |
| ✓ 건물 전체를 주택으로 보는 경로(OH-17)는 `isOneHouseExempt && 주택>비주택(엄격) && 전체가액≤12억`일 때만 | `transfer-tax-mixed-use.ts:372-381` |
| ✓ OH-17의 초과 = 전체 토지 − 건물 전체 정착면적 × 배율 | `transfer-tax-mixed-use-helpers.ts:623` `calcWholeBuildingExcessLand` |
| ✓ OH-17의 상가 부분은 **비과세 전용 처리** — 건물 소득 0, 토지분은 증축분만, 상가 장특 echo 제거, `deemedHouseBy154_3Main:true` | `transfer-tax-mixed-use-helpers.ts:639-677` `exemptCommercialPartAsHouse` |
| ✓ 화면·결과는 위 플래그를 읽어 상가분을 «과세대상 아님»으로 본다 | `MixedUseResultCardAdapter.ts:113-116` · `app/api/calc/transfer/mixed-use-part-cards.ts:183-196` |
| ✓ «수도권 여부 필수»는 두 배율의 초과면적이 갈릴 때만 — 술어 1개를 ⑤·④·⑧이 같이 읽는다 | `mixed-use-metro-required.ts:47` · `mixed-use-excess-area.ts:18` · `lib/calc/appurtenant-excess-facts.ts:33-52` |
| ✓ 두 술어 모두 whole 분기가 `주택>비주택`(엄격)으로 하드코딩 | `mixed-use-excess-area.ts:26-29` · `mixed-use-metro-required.ts:69` |
| ✓ 직전 PR #4359의 접이식 카드는 **토지 자산 + 지목 주택부지**에만 붙는다(겸용 자산 카드 아님) | `NblSectionContainer.tsx:294` → `HousingLandDetailSection.tsx` |
| ✓ 엔진 진입 가드 선례 | `transfer-tax-mixed-use.ts:202` `assertMixedMetroSelected` |

### 1-2. 세액 영향 (throwaway probe · 코드 변경 없음 · 2026-12-16)

사례14 픽스처, 비과세 불성립, 수도권 주거 3배, 전 파트 장특률 30%. «1구이고 주거≥50%면 토지 전부를 주택 부수토지로, 한도=건물 전체 정착면적×배율»을 가정한 값과 현행 엔진 값. 하네스(`buildTotalTax` 직접 호출)가 현행 세액을 5건 모두 원 단위로 재현함을 대조로 확인.

| 시료 | 현행 산출세액 | 규칙 가정 | 차이 |
|---|---:|---:|---:|
| 주거 60% · 토지 1000㎡ · 양도 80억 | 1,077,187,087 | 1,193,893,594 | +116,706,507 |
| 주거 60% · 토지 600㎡ · 양도 80억 | 1,420,377,899 | 1,487,878,498 | +67,500,599 |
| 주거 50%(경계) · 토지 600㎡ · 양도 80억 | 1,511,943,914 | 1,585,591,211 | +73,647,297 |
| 주거 60% · 토지 1000㎡ · 양도 30억 | 218,702,263 | ~~240,443,643~~ **258,455,776**(정정 — PR-A 손계산) | ~~+21,741,380~~ **+39,753,513** |
| 주거 21.6% · 토지 1000㎡ · 양도 80억 | 1,541,254,308 | 1,541,254,308 | 0 (합산 누진이 흡수) |

한계: 한 픽스처 · 장특률 단일(**30억 행은 이 가정이 깨져 PR-A에서 정정** — 주택 토지분 차손이 비사업용 파트 안에서 상쇄돼 장특 대상이 달라진다. 나머지 4행은 엔진 값과 원 단위 일치) · 다주택 중과 미포함 · 비과세 성립이나 전체 12억 초과 경로 미측정 · 규칙 가정 값은 하네스 계산이며 엔진을 고친 값이 아니다. **Do의 anchor 기대값은 이 표가 아니라 독립 손계산으로 새로 만든다.**

## 2. 법령 근거 (KoreanLaw MCP 본문, 2026-12-16 실독)

```
지방세법 §106② (시행 2026.7.1.) 주거용과 주거 외의 용도를 겸하는 건물 등에서 주택의 범위를 구분하는 방법, 주택 부속토지의 범위 산정은 다음 각 호에서 정하는 바에 따른다.
 1. 1동(棟)의 건물이 주거와 주거 외의 용도로 사용되고 있는 경우에는 주거용으로 사용되는 부분만을 주택으로 본다. 이 경우 건물의 부속토지는 주거와 주거 외의 용도로 사용되는 건물의 면적비율에 따라 각각 안분하여 주택의 부속토지와 건축물의 부속토지로 구분한다.
 2. 1구(構)의 건물이 주거와 주거 외의 용도로 사용되고 있는 경우에는 주거용으로 사용되는 면적이 전체의 100분의 50 이상인 경우에는 주택으로 본다.
소득세법 시행령 §154③ (시행 2026.12.3.) … 하나의 건물이 주택과 주택외의 부분으로 복합되어 있는 경우 … 그 전부를 주택으로 본다. 다만, 주택의 연면적이 주택 외의 부분의 연면적보다 적거나 같을 때에는 주택외의 부분은 주택으로 보지 아니한다.
소득세법 §104의3①5호 = 「지방세법」 제106조제2항에 따른 주택부속토지 (2026-12-15 실독 — 비사업용 토지의 주택 범위는 §106②)
집행기준 104의3-168의12-3·-4 (사용자 붙여넣기 2026-12-15): 1구의 건물은 주거부분이 50% 이상이면 전체를 주택, 1동의 건물은 주거용 부분만 주택 · 1구 = 점유상 독립성(합숙소·기숙사는 방 1개, 다가구는 침실·부엌·출입문 독립)
```

- 법문 명확: NBL의 주택 범위는 §106②다(법 §104의3①5호 명시) — «해석례가 없다»로 미루지 않는다.
- 법문에 **없는 것**: ① 2호가 «50% 미만»을 정하지 않는다(반대해석) → V-1. ② 2호가 «부속토지 전부»를 명시하지 않는다(1호는 안분을 명시) → «건물 전체가 주택이면 그 부속토지 전부»로 읽는다(집행기준 -3이 같은 읽기) → V-2.
- **경계가 둘이다**: 비과세(영 §154③) = 주거 > 비주거만 전부 주택, NBL(§106②2호) = 주거 ≥ 50%. 정확히 50%에서 같은 자산의 두 판정이 갈린다 → §5-3.
- 법령 상수: `lib/tax-engine/legal-codes/`에 §106②1·2호 상수를 추가하고 `lib/legal-verification/manifest/` 안 양도세 NBL 해당 `additions-transfer-*.ts`(Do에서 정확한 파일 확인)에 등록 후 `npm run verify:legal`.

## 3. 결정 사항

| # | 질문 | 권장 | 근거 |
|---|---|---|---|
| **Q-1** | 칸을 언제 보이고 필수로 하나 | **두 해석(1동·1구)의 초과면적이 다를 때만** 보이고 필수. 미선택 + 술어 true → ⑧·Zod·엔진 가드가 같은 메시지로 차단(자동 fallback 금지) | 수도권 여부 선례. 같으면 질문이 세액에 닿지 않는다 |
| **Q-2** 🔴사용자 | 1구 && 주거 < 50% | **안 B**: 현행(안분) 유지 + 「확인 필요」 고지. 새 분기는 `주거 ≥ 비주거` 구간에만 | 안 A(주택분 NBL 0·상가 미판정)는 «50% 미만»이 법문에 없고(V-1) 상가 부수토지(영 §168의8)를 판정하지 않아 값이 확정되지 않으며 기존 사례14류(21.6%) anchor가 흔들린다. 실측에서 21.6% 시료는 흡수로 차이 0 |
| **Q-3** 🔴사용자 | 1동 선택이 **OH-17**(비과세·≤12억·주거>비주거)의 NBL 면적에도 적용되나 | **이번 범위 밖** — 현행(전체 토지 기준) 유지 + 화면에 «이 경우 1동/1구 선택은 NBL 면적에 쓰이지 않음» 고지 | §106②1호대로면 1동은 안분이라 OH-17과 어긋나는 반대 방향 갭이 있다. 비과세 경로의 세액 영향은 **미측정**(V-3) — 측정 전 변경 금지 |
| **Q-4** 🔴사용자 | 비과세 성립 + 전체 12억 초과(split 경로) | **2단계** — probe로 세액·재산세제과-915 회신 산식(`transfer-tax-mixed-use-helpers.ts:396-405`)과의 정합을 본 뒤 결정 | 같은 갭일 가능성(코드상) · 미측정(V-4) |
| Q-5 | 정확히 50%일 때 두 경계 안내 | 포함(§6-4 amber 안내) | 같은 칸에서 비과세는 «상가 과세», NBL은 «전체 주택» — 사용자가 모순으로 읽는다 |
| Q-6 | PR 분할 | **PR-A 엔진·술어·anchor**(동작은 `unit==="gu"`일 때만, 가드 미연결) → **PR-B 가드·Zod·④⑤⑧·화면·문구** | 가드를 UI 없이 켜면 기존 흐름이 막힌다. 한 PR이 14지점+carve로 커진다 |
| Q-7 | 값 이름 | `buildingUnit?: "dong" \| "gu"`(엔진) · `mixedBuildingUnit`(폼) | 법문 용어(棟·構)와 1:1. 시니어 제안 `"whole"\|"unit"`은 OH-17의 `wholeBuildingDeemedHouse`와 혼동돼 쓰지 않는다 |

사용자 결정 필요: **Q-2 · Q-3 · Q-4**. 나머지는 권장대로 진행하고 Do 전에 뒤집을 수 있다.

## 4. 케이스 인벤토리 (행 = anchor 1개 이상 · Do 진입 조건)

| # | 시나리오 | 기대 | 상태 |
|---|---|---|---|
| 1 | 1동 · 주거 150/비주거 100 · 비과세 불성립 | **현행 값 불변**(회귀 고정) | ☐ |
| 2 | 1구 · 150/100 · 불성립 | 초과 = 전체 토지 − 전체 정착면적×배율. 주택 토지분 + **상가 토지분** × 같은 비율이 비사토로 이동 | ☐ |
| 3 | 1구 · 정확히 50%(100/100) · 불성립 | 2와 같은 whole (§106②2호 «이상») | ☐ |
| 4 | 1구 · 정확히 50% · **비과세 성립 ≤12억** | 비과세는 단서(상가 과세·`:372` 불변), NBL만 whole → 상가 토지분만 비사토 carve, 건물·잔여는 과세 | ☐ |
| 5 | 1구 · 주거 < 50% | Q-2 안 B: 현행 값 불변 + 고지 | ☐ |
| 6 | 비과세·≤12억·주거>비주거 (OH-17) | 현행 값 불변(Q-3) — 1동/1구 값과 무관 | ☐ |
| 7 | 비과세 성립·>12억·1구 | 2단계(Q-4) — 이번에는 현행 + 고지 | ☐ |
| 8 | 미선택 + 두 해석 초과면적 다름 | ⑧·Zod refine·엔진 가드 **동일 메시지** 차단 | ☐ |
| 9 | 미선택 + 두 해석 초과면적 같음 | 통과, 키 미전송 | ☐ |
| 10 | 수도권 미선택 + 배율 갈림 + 1동/1구 갈림 | 오류 순서 «건물 구분 → 수도권 → 용도지역»(순환 해소) | ☐ |
| 11 | 술어 true→false 후 선택값 잔존 | store 유지 · ④가 술어로 게이트해 키 미전송 · 다시 true면 복원 | ☐ |
| 12 | 컴패니언·함께 양도 카드 | 카드 합 = 단건 (`app/api/calc/transfer/mixed-use-part-cards.ts:183-196`이 새 carve를 따름) | ☐ |
| 13 | 축 B 지분 카드 | 둘째 이후 지분에 값 유지(`MIXED_SHARE_OBJECT_FIELDS`) | ☐ |
| 14 | 이력·sessionStorage 복원 | 부재 = undefined, 기본값 안 지음 · 결과 echo 없으면 옛 분기 | ☐ |
| 15 | 배율 초과분 유예 입력 칸 노출 | 1구 선택에 따라 `housingExcessGraceApplies`가 같은 술어로 켜짐/꺼짐 | ☐ |

기대값 방법: 기존 anchor처럼 **독립 손계산(1원 단위)** — 파트별 장특률이 다르면 §1-2 하네스 가정(전 파트 30%)이 깨지므로 장특률 다른 시료를 하나 이상 넣는다(V-5).

## 5. 설계

### 5-1. 엔진

- 새 분기 `nblWholeBuilding = buildingUnit === "gu" && 주거 ≥ 비주거`(정수 비교 `isAreaAtMost(비주거, 주거)` — `area-limit.ts:73`). **`wholeBuildingDeemedHouse`와 독립**이다: `:372`는 §154③(비과세) 엄격 `>` 그대로 둔다.
- `nblWholeBuilding && !wholeBuildingDeemedHouse`일 때 `excessResult`만 `calcWholeBuildingExcessLand`로 바꾼다. (OH-17은 이미 whole — Q-3.)
- **새 carve 함수 필요**(`exemptCommercialPartAsHouse` 재사용 금지 — 건물 소득 0·잔여 토지 소멸·플래그가 비과세 의미라 비과세 불성립에 쓰면 상가 건물·잔여 토지 과세분이 사라져 **조용한 과소 계산**이 된다). 새 함수는: 상가 토지분 양도차익·취득가·개산공제에서 `× nonBizRatio` 몫을 비사토로 옮기고, **잔여 토지의 상가 장특을 재계산**하며, `deemedHouseBy154_3Main`은 세우지 않는다.
- **이중 계상 방지**(실측 `MixedUseResultCardAdapter.ts:113-116`: `commercialPart.transferGain`(총액) + `nb.transferGain`을 더함): carve 몫을 상가 쪽에서 빼는 echo 필드를 추가하고 소비처 4곳을 맞춘다 — 어댑터 · 신고서 `FilingFormTableFinancials`(`:92` 부근) · `app/api/calc/transfer/mixed-use-part-cards.ts:193-196`(지금 `wholeHouse`일 때만 carve) · `MixedUseCalculationSections.tsx` 해당 분기. 키는 `nonBusinessLandPart.commercialLandTransferredGain > 0`안(추정 — Do에서 확정).
- echo: `excessBasis`에 `basis: "unit_gu_106_2" | "main_154_3" | "split"`(가칭)과 주거면적비율. `wholeBuildingDeemedHouse:true` 재사용 금지 — 결과 화면이 «시행령 §154③ 본문»이라고 **거짓을 말하게 된다**(`MixedUseNblSection.tsx:70-71`).
- `buildTotalTax`·`mixedPartRateClauses`가 carve 후 상가 토지 소득을 어떻게 읽는지는 **확인 필요**(V-6).
- 가드: `assertMixedBuildingUnitSelected`를 `:202` 옆에(PR-B). 미선택이면 엔진은 `dong` 취급.

### 5-2. 술어 leaf (⑤·④·⑧·⑫·`appurtenant-excess-facts`·엔진 가드가 같은 함수) — **PR-B 구현으로 정정**

`lib/tax-engine/mixed-use-building-unit-required.ts` (`mixed-use-metro-required.ts`와 같은 모양):

```
mixedBuildingUnitMatters(a, date)        // ⑤ 노출 · ④ 전송 조건 (선택 여부와 무관)
  = 주거 ≥ 비주거 && ( 1동 안분 초과 > 0 || 1구 전체 초과 > 0 )          // 후보 배율 전부(수도권 미선택이면 둘 다)
isMixedBuildingUnitSelectionRequired     // ⑧ · ⑫ · 엔진 가드
  = buildingUnit === undefined && mixedBuildingUnitMatters
mixedUnitGuHasWholeExcess(a, date)       // 1구 + 증축 충돌(`MIXED_UNIT_GU_EXTENSION_DETAIL`)의 발동 조건 — ⑧·⑫·엔진 같은 조건
```
- ⚠️ **초안(1동 쪽 = max(안분, 전체))은 틀렸다.** 주거 > 비주거에서 «OH-17이면 전체»라는 상위집합을 잡으면 두 값이 같아져 질문이 사라지는데, 비과세가 아니면 1동은 안분이라 결과가 갈린다 — 1구 건물이 조용히 1동으로 계산된다. 1동 쪽은 안분만 본다. 비과세·12억 이하·주거>비주거(OH-17)는 클라이언트가 모르므로 과다 질문이 남고, 그때 선택값은 쓰이지 않는다(Q-3 · 화면 접이식 안내에 적음).
- ⚠️ «두 초과 **면적**이 다를 때»로 좁히지 않는다 — 면적이 같아도 옮기는 양도차익 몫(상가 토지분 × 초과 **비율**)이 달라질 수 있다. 어느 해석에서든 초과가 있으면 묻는다.
- 묻는 순서: 건물의 구분 → 수도권 → 용도지역(수도권 판정이 이 값을 기다리지 않도록 미선택이면 두 배율을 모두 본다). ⑧·⑫·엔진 가드가 이 순서다.
- 칸이 숨겨져도 선택값은 지우지 않는다(`useEffect → store` 금지). ④가 `mixedBuildingUnitMatters`로 게이트해 숨겨진 값은 전송하지 않는다(stale 방지).
- 증축 충돌 가드는 «1구 + 전체 토지 기준 초과가 있을 때만»이다(초과가 없으면 옮길 몫이 없어 증축 한도와 충돌하지 않는다).

### 5-3. 경계 불일치

`:372`·`transfer-tax-mixed-use-reduction-surcharge.ts:50`·`mixed-use-surcharge-std-price.ts:33`은 `>` 그대로(기존 anchor `one-house-a3-…whole-house` «경계 짝»이 «연면적 같음 → 단서»를 고정). NBL 쪽만 `≥`. 정확히 50% + 비과세 성립 ≤12억에서는 **비과세 = 상가 과세, NBL = 전체 토지 판정**이 공존하며(케이스 4) 결과 화면에 사유를 나눠 적는다.

### 5-4. 호출 순서 = 표시 순서

면적 카드 → **건물의 구분(1동/1구)** → 지역(수도권 → 용도지역) 순. 건물 범위가 먼저 정해져야 배율을 적용한다. ⑧ 오류 순서는 §4 케이스 10.

## 6. 클라이언트·API 동기화 (14지점)

| 지점 | 위치 (보고 = 시니어 조사, 미재확인) |
|---|---|
| ① 폼 타입 | `lib/stores/calc-wizard-asset-gb.ts:371` 옆 · `calc-wizard-asset-mixed-use.ts:59` Pick 유니온 (보고) |
| ② initial | `MIXED_USE_DEFAULTS` `calc-wizard-asset-mixed-use.ts:104` — `undefined` (보고) |
| ③ normalize | `migrateMixedUseFields`(`calc-wizard-asset-mixed-use.ts:168`, 선례 `:202`) 부재 = undefined. `calc-wizard-migration.ts`에 겸용 키 없음 (보고) |
| 축 B | `lib/calc/mixed-use-share-object-fields.ts` `MIXED_SHARE_OBJECT_FIELDS`에 추가 — 건물 사실. 빠뜨리면 둘째 지분에서 막다른 길 (보고) |
| ④ API 변환 | `lib/calc/transfer-tax-api-mixed-use.ts:301` 옆, **술어 true일 때만** 키 전송. 컴패니언은 같은 `buildMixedUsePayload` (보고) |
| ⑤ 위젯 | `MixedUseAreaInputs.tsx` 면적 카드 뒤·지역 그룹 앞. `FieldCard` + `RadioCardGroup`(tone sky·옵션 2·native 금지). `transferDate` prop을 `AssetAreaSection`에서 전달 (보고) |
| ⑥ 사이드바 | 해당 없음 — 초과면적 표시 없음 (보고) |
| ⑦ 결과 | `MixedUseNblSection.tsx:45,70-71` — 산식·사유를 `excessBasis.basis`로 분기 (✓) |
| ⑧ validate | `lib/calc/transfer-tax-validate-mixed-area.ts:91-154` 옆, 같은 술어. `e2e/_helpers/validation-field-jump-cases-mixed.ts`에 케이스 + `transfer-validation-field-anchor-coverage.test.ts`가 `data-field` 일치 확인 (보고) |
| ⑨⑩⑫ Zod | `lib/api/transfer-tax-schema-mixed-use.ts:95` — **없으면 침묵 strip**. 필수 refine은 `transfer-tax-schema-mixed-metro-refine.ts`와 같은 모양으로 신규(단건 + `companionAssets[i]`) (보고) |
| ⑪ | 날짜 필드 아님 — 해당 없음(추정) |
| ⑬ | `buildMixedUsePayload` 한 곳 (보고) |
| ⑭ Route | `mixed-use-asset-input.ts:240` `...s.mixedUse` 스프레드 — **엔진 타입에 빠져도 컴파일 통과**(초과 속성 검사 없음). 엔진 타입 `transfer-mixed-use.types.ts:235` 근처에 반드시 추가 (보고) |
| 술어 소비처 | `appurtenant-excess-facts.ts:32-52` `mixedExcessAreaOfAsset`이 새 값을 넘기지 않으면 `housingExcessGraceApplies`가 갈린다 → 유예 입력 칸 ⑤·④·⑧(`transfer-tax-validate-housing-excess-grace.ts:13`) 동시 영향 (✓ 일부 · 보고) |

## 7. 화면 문구 (초안 — PR-B 확정)

- 라벨: 「건물의 구분」 · 옵션 «1동의 건물» «1구의 건물»
- 옵션 설명(150자 미만): 1동 «한 건물 안에서 주거용 부분과 주거 외 부분이 나뉩니다. 주거용 부분만 주택으로 봅니다.» / 1구 «한 점유 단위가 주거와 주거 외 용도로 함께 쓰입니다. 주거용 면적이 전체의 50% 이상이면 건물 전체를 주택으로 봅니다.»
- hint: «「지방세법」 §106②1호·2호에 따라 구분합니다. 1구는 소유가 아니라 점유가 독립된 단위입니다.» (선택별로 달라지는 문장은 hint에 넣지 않고 접이식 안내로)
- 접이식 안내: 기존 `CollapsibleHintCard` 재사용(새 카드 안 만듦). 내부 용어(엔진·가드 등)·「절감/유리/불리」 금지.
- 정확히 50%: «주거용 면적이 정확히 50%이면 비과세 판정은 주거용 부분만 주택으로 보고(「소득세법 시행령」 §154③), 비사업용 토지 판정은 1구의 건물이면 건물 전체를 주택으로 봅니다(「지방세법」 §106②2호). 두 기준이 다릅니다.»
- 1구 + 주거 50% 미만(Q-2 B): «주거용 면적이 50% 미만인 1구의 건물은 「지방세법」 §106②2호가 정하지 않아 1동과 같은 방식으로 계산합니다 — 확인 필요.»
- **#4359 카드 정정**: `HousingLandDetailSection.tsx:57` 마지막 문장을 «토지 자산으로 입력하는 이 카드는 위 구분을 판정하지 않습니다. 겸용주택이면 「겸용주택」 자산의 「건물의 구분」 칸에서 고르거나 …»로 갱신 → `__tests__/lib/calc/nbl-housing-scope-hint.anchor.test.tsx:51` 단언과 `nbl-section-container-baseline.json`의 `housing_site` 키(`NBL_BASELINE_WRITE=1`) 갱신.

## 8. 위험

- **파일 줄 수(800줄 정책)**: `transfer-tax-mixed-use.ts` 735(분기+가드로 750 이상 위험구간 → 분리 동반) · `transfer-tax-mixed-use-helpers.ts` 680(carve +40 → 새 파일로 둔다) · `transfer-tax-mixed-use-totals.ts` 715 · `MixedUseCalculationSections.tsx` 758(만지면 분리).
- **기존 anchor 영향**: `one-house-a3-mixed-use-154-3-whole-house` · `one-house-l10-…high-value-whole-building` · `mixed-use-high-value-row-oh61-oh17` · `nbl2611-c5-mixed-use-facts`(`:44` candidate 단위) · `mixed-use-metro-three-state.nbl2611`(api·components) · `nbl2611-c5-mixed-use-deeming` · `_helpers/mixed-use-fixture.ts`(사례14). 겸용 + `mixedIsMetropolitanArea` 시드를 쓰는 anchor 약 40·E2E 약 25는 **시드가 새 술어에 걸리는지 probe 먼저**(추정 — 바탕 시드 100/100·토지 200은 두 해석 모두 초과 0이라 영향 없을 것).
- **이력·복원**: 이미 저장된 폼을 재계산할 때만 새로 막힐 수 있다(미선택 + 면적 갈림). 저장된 `resultData`는 echo 없으면 옛 분기로 폴백.
- **동시 세션**: 착수·push 전 열린 PR·원격 브랜치 확인(메모리 `feedback_check_open_prs_before_backlog_item`).

## 9. 검증 레지스터 (미검증 = 「확인 필요」)

| # | 항목 | 상태 |
|---|---|---|
| V-1 | §106②2호 «50% 미만» 처리 — 법문에 없음, 반대해석(건물 전체 비주택) | 해석례 미확인 → Q-2 안 B로 회피 |
| V-2 | §106②2호의 «주택으로 본다» = 부속토지 **전부** (1호는 안분을 명시, 2호는 침묵) | 집행기준 -3(사용자 붙여넣기)과 같은 읽기 · 예규·판례 미확인 |
| V-3 | OH-17(비과세 ≤12억) 경로에서 1동이면 §106②1호 안분이라 현행(전체 토지)과 어긋나는 **반대 방향 갭** | **세액 미측정** — Q-3 |
| V-4 | 비과세 성립 + 전체 12억 초과 + 1구 | **세액 미측정** — Q-4 |
| V-5 | 파트별 장특률이 다른 시료에서의 영향 | §1-2의 «전 파트 30%» 가정은 차손 파트가 있으면 틀린다 — 30억 시료로 실측 정정(PR-A anchor 손계산 258,455,776). 파트별 장특률이 **다른** 시료(상가 토지와 주택 토지의 취득일이 다른 경우)는 아직 없다 |
| V-6 | carve 후 `buildTotalTax`/`mixedPartRateClauses`의 상가 토지 소득 읽기 · `part-cards`·신고서 합 일치 | Pre-Do anchor로 실측 |
| V-7 | 상가 부수토지 기준면적(영 §168의8) 판정은 이 엔진에 없음(BX04·BX05 Q-8 (가) 고지) — 1구 whole은 상가 토지를 주택 부수토지로 흡수하므로 이 갭의 일부가 사라지지만, 1동 선택·<50%에서는 그대로 | 이번 범위 밖 |
| V-8 | 시니어 조사의 파일:줄 중 «보고» 표기 | Do 첫 단계에서 `git grep`으로 재확인 |

## 10. 범위 밖 (재제안 금지로 처리)

- 무허가·사용승인 없는 주거용 면적 50% 이상(§106②2호의2) — 양도세 NBL 적용 여부는 별도 항목(메모리 `project_nbl_housing_scope_106_2`).
- 컨테이너=비주택 근거 — 집행기준 외 근거 못 찾음.
- 다가구 구획 선택 — G-4 종결.
- 1동/1구 **자동 판정**(점유 독립성은 사실판단) — 사용자 선언만.

## 11. 다음 단계

1. 사용자: Q-2·Q-3·Q-4 답.
2. 자가 검토 루프(`plan-design-self-review-loop`) 1사이클 — V-6·V-8 실측 포함.
3. Pre-Do anchor: 케이스 2·4의 독립 손계산 값 + carve 후 총세액 하네스(V-6).
4. PR-A → PR-B (§3 Q-6).
