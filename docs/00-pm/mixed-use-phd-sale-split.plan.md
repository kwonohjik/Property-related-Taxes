# 겸용주택 × §164⑦ 3-시점 환산 — 양도가액 계약서 구분 기재·감정평가가액 안분 (계획서 v1.1)

- 작성: 2026-12-21 · v1.1 자가 검토 반영(같은 날 — §11 검토 기록)
- 결정: 사용자 「가」안(2026-12-21) — 일반 주택 3-시점 경로(#4559 `lib/tax-engine/transfer-tax-phd-sale-split.ts`)와 **같은 규칙**: §100③ 판정 공유 + 구분 가액이 적용되면 파트별 환산.
- 선행 계획: `docs/00-pm/mixed-use-sale-split-basis.plan.md` — §4.5에서 PHD 조합을 「나목 양도시 기준시가 축이 다르다」로 범위 밖에 뒀다. 이 계획은 그 한 줄을 연다.
- 발단: 교재 대현동 67-8 겸용주택 문제 풀이 중 화면 안내 「주택 공시 이전 취득(PHD)은 … 아직 지원하지 않습니다」(2026-12-21).

## 1. 현상 (코드 정독 — 2026-12-21 origin/master c2763fb3c)

| 층 | 위치 | 동작 |
|---|---|---|
| 단일 사유 leaf | `lib/tax-engine/mixed-use-sale-split.ts:222` `mixedSaleSplitBlockedReason` | `usePreHousingDisclosure`면 사유 문자열 반환 |
| ⑤ 화면 | `lib/calc/mixed-use-sale-split-scope.ts:33-38` → `MixedUseSaleSplitSection.tsx:45-53` | 구분 기재 카드 대신 사유 안내(`mixed-sale-split-blocked`) |
| ⑤ 감가상각비 | `lib/calc/depreciation-scope.ts:71-77` | 같은 scope로 겸용 상가건물 감가상각비 칸도 닫힘 |
| ⑫ Zod | `lib/api/transfer-tax-schema-mixed-use.ts:367-370` | 입력이 오면 400 |
| 엔진 | `mixed-use-sale-split.ts:261-266` `prepareMixedSaleSplit` | 입력이 오면 throw |

⇒ **조용히 틀린 세액은 없다.** 구분 기재가 있는 납세자가 이 조합에서 입력할 길이 없을 뿐이다(기준시가 안분으로만 계산).

## 2. 원인 — 막힌 지점 두 곳

### 2.1 2차 안분·§100③ 판정의 분모(주택 양도시 기준시가 성분)를 못 만든다

- `mixedTransferStd4`(`mixed-use-sale-split.ts:226-238`)는 주택분을 `splitMixedUseHousingStd(H_T, 가목, transferStandardPrice.housingBuildingPrice)`로 만든다.
- PHD면 ④가 `housingBuildingPrice`를 싣지 않는다 — `transfer-tax-api-mixed-use.ts:196-198`, 술어 `isHousingBuildingStdAtTransferRequired` = `usePhd !== true`(`mixed-use-housing-std.ts:55-57`). PHD의 나목은 `preHousingDisclosure.buildingStdPriceAtTransfer`(화면 `phdBuildingStdPriceAtTransfer`)다.
- 두 값의 **뜻은 같다**: PHD Step 3(`transfer-tax-pre-housing-disclosure.ts:116-119`)도 `P_T × 토지기준시가 ÷ (토지+건물)`로 H_T를 나눈다.
- 그러나 **산식 세부가 다르다(V-1 실측 ✅)**: PHD는 토지기준시가를 `landPricePerSqm * area` **부동소수 곱 그대로**(절사 없음, `:94`) 쓰고, 겸용 비-PHD는 `multiplyByArea`(정수 절사)로 만든 뒤 `splitMixedUseHousingStd`로 나눈다. 격자 34,288건 중 **9,097건(26.5%)이 몇 원씩 다르다**(예: 1,234,567원 × 0.01㎡ → 61,532 vs 61,528). 「축이 다르다」는 출처 차이 + 이 반올림 차이다.

### 2.2 주택 양도차익 PHD 분기가 주입된 파트 가액(`salePart`)을 쓰지 않는다

- `calcHousingGainSplit` PHD 분기(`transfer-tax-mixed-use-housing.ts:149-268`)는 `phd.landTransferPrice`·`phd.buildingTransferPrice`(주택 총액을 ③ 성분 비율로 나눈 값)와 `phd.landAcquisitionPrice`·`buildingAcquisitionPrice`(총액 환산을 취득시 성분 비율로 나눈 값)를 그대로 쓴다.
- 비-PHD 분기는 이미 파트별 환산을 한다(`:431` `perPartEstimatedAcq`). 상가 파트도 같다(`transfer-tax-mixed-use-commercial.ts:251-256`).

## 3. 목표·범위

**목표**: 단건 겸용 + PHD에서 「계약서에 구분 기재」·「감정평가가액으로 안분」을 받아, 비-PHD 겸용과 같은 순서(1차 토지:건물 → 2차 각 축 안에서 주택:상가)로 나누고, 주택분 환산은 파트별로 한다.

**불변식**
1. 구분 기재·감정 입력이 없거나 §100③으로 불분명 의제되면 **현행과 원 단위까지 같다**(경로 자체를 타지 않는다 — `prepareMixedSaleSplit`이 `base` 반환).
2. 구분 가액이 적용되면 주택 토지·건물 환산 = 파트 양도가액 × 취득시 환산 성분 ÷ 양도시 성분(#4559와 같은 식). 개산공제(§163⑥)는 취득시 성분 기준이라 바뀌지 않는다.

**범위 밖 (사유 안내 유지)**: 부담부증여 겸용 · 보유 중 일부 용도변경(Case A 4부분 포함) · 공익수용 · 컴패니언 겸용 — `mixedSaleSplitBlockedReason`의 나머지 줄은 그대로 둔다. 취득 측 일괄취득 안분도 범위 밖(선행 계획 Q-7과 같다).

## 4. 설계

### 4.1 엔진 — 분모 (2.1 해소) · ⚠️ v1.1 정정

`mixedTransferStd4`에 PHD 갈래를 둔다. **주택 성분은 PHD Step 3과 같은 식으로 만든다** — `splitMixedUseHousingStd`를 쓰지 않는다.

> 초판은 「V-1 결과에 따라 PHD 쪽 산식을 leaf로 뽑아 공유하거나, 그 leaf를 여기서 부른다」고 열어 뒀다. **V-1 실측으로 확정**: 두 산식은 26.5%에서 다르다. 2차 안분 분모(`mixedTransferStd4`)와 파트별 환산 분모(`phd.landHousingAtTransfer`)가 다르면 한 자산 안에 양도시 기준시가가 둘이 된다(dual-truth). ⇒ PHD Step 3의 `landHousingAtTransfer`·`buildingHousingAtTransfer` 계산을 leaf(`phdTransferHousingComponents` 가칭)로 뽑아 **PHD 엔진과 `mixedTransferStd4`가 같은 함수를 부른다**. PHD 엔진 쪽은 추출만이라 값이 바뀌지 않는다(회귀 0 — 기존 PHD anchor로 확인).

`prepareMixedSaleSplit`은 PHD 결과보다 먼저 돈다(`transfer-tax-mixed-use.ts:214` STEP 2 → `:336` STEP 3) — leaf는 입력(`preHousingDisclosure`의 양도시 ㎡당 공시지가·주택부수토지 면적·`buildingStdPriceAtTransfer`, H_T)만으로 계산한다.

같은 분모를 쓰는 곳이 하나 더 있다: 건물 귀속 양도비의 주택건물:상가건물 몫 `buildingDirectShare`(`mixed-use-sale-split.ts:370-380`)도 `mixedTransferStd4`를 부른다 — PHD 갈래가 없으면 PHD에서 `housingBuildingPrice`가 없어 몫을 못 만든다. 4.1로 함께 해소된다.

### 4.2 엔진 — 주택 PHD 분기 (2.2 해소)

`calcHousingGainSplit` PHD 분기에서 `salePart`가 있으면:

| 항목 | 현행 | 변경 |
|---|---|---|
| 토지·건물 양도가액 | `phd.land/buildingTransferPrice` | `salePart.land/building` |
| 환산 파트 취득가액 | 총액 환산 × 취득시 성분 비율 | `perPartEstimatedAcq(salePart, { acqLandStd: phd.landHousingAtAcquisition, acqBuildingStd: phd.buildingHousingAtAcquisition, transferLandStd: phd.landHousingAtTransfer, transferBuildingStd: phd.buildingHousingAtTransfer })` |
| 개산공제 | `phd.land/buildingLumpDeduction` | 변경 없음 |
| 공통 양도비 주택분 | `apportionTransferPrice(...)` | `salePart.transferExpense` (상속 분기 `:189-191`에는 이미 있음) |
| §97②2호 단서(`applyHousingProviso`) | 양도비 = `apportionTransferPrice` | `salePart.transferExpense` |
| 상속·증여 분기(`:175-222`) | `phd.land/buildingTransferPrice` | `salePart.land/building` (취득가액은 §163⑨ 의제라 그대로) |
| 건물 귀속 양도비 주택분(§97②2호 단서·Q-1) | `applyHousingProviso`(`:78-121`)가 `buildingOnlyTransferExpense`를 **넘기지 않는다** | 넘긴다 — 비-PHD(`:471`)·PHD 상속 분기(`:196`)는 이미 넘긴다. 빠지면 주택건물 몫이 **조용히 사라진다**(v1.1 신규 발견) |

오케스트레이터 `:357` 「새 안분 + 환산이면 `estimatedAcq` = 파트 합」은 이미 있다 — PHD에도 그대로 걸린다(V-4로 확인).

**합계 불변식**: 주택분 + 상가분 공통 양도비 = 입력 양도비. 상가 쪽은 새 안분이면 이미 `salePart.transferExpense`를 쓴다(`transfer-tax-mixed-use-commercial.ts:294-295`). 주택 PHD 단서 경로만 `apportionTransferPrice`(기준시가 비율)로 남으면 두 몫의 합이 입력과 어긋난다 — 위 표의 단서 행이 이것을 막는다. anchor로 합을 단언한다.

### 4.3 범위 술어 — 한 줄 삭제로 ⑤④⑧⑫ 동시 개방

`mixedSaleSplitBlockedReason`의 PHD 줄을 지운다. ⑤ scope·⑧·⑫·엔진 가드가 모두 이 leaf를 부르므로 3중 패턴이 유지된다. 감가상각비(`depreciation-scope.ts:71-77`)·건물 귀속 양도비(`hasMixedBuildingExtras`)도 같은 scope라 **함께 열린다** → Q-1.

### 4.4 결과 화면 ⑦

- ① 안분 섹션(`MixedUseApportionSection.tsx`)은 `breakdown.saleSplit`이 있으면 이미 1차·2차를 그린다 — PHD에서도 같은 echo가 나오는지 V-6.
- ② 주택 섹션의 「시행령 §164⑦ 역산 환산: 주택 양도가액 × 환산 개별주택가격 ÷ 양도시 개별주택공시가격」(`MixedUseCalculationSections.tsx:202-206`)은 구분 가액 적용 시 사실과 다르다 → 파트별 식으로 바꾼다. 기존 `PerPartConversionFormula`(`MixedUseApportionSection.tsx:237-262`)는 「§97」 라벨·양도시 분모가 `saleSplit.transferStd`라 PHD에는 라벨(§164⑦)과 취득시 분자(환산 성분)를 받게 확장한다.
- **별개 취득(파트 모델) 행 문구**: `MixedUseSeparateAcqRows.tsx:136`은 환산 파트를 항상 「환산취득가액을 취득시 토지분 : 건물분 기준시가 비율로 나눈 …」으로 적는다. 새 안분이면 실제 계산은 파트별 환산이라 **틀린 문구**다 — 이것은 **비-PHD 겸용 + 새 안분 + 별개 취득에서도 이미 틀려 있다**(기존 결함, v1.1 발견). 대현동 사례가 바로 이 경로다(토지·건물 취득일 다름). 같은 PR에서 `breakdown.saleSplit` 유무로 문구를 가른다.
- `MixedUseCalculationSections.tsx`는 762줄 — 분리 트리거(800) 근처다. 넘으면 PHD 산식 블록을 별 파일로 뺀다.

### 4.5 ①~⑭ 점검

새 입력 필드는 없다(`landTransferPrice` 등 기존 필드). 바뀌는 것은 술어(⑤⑧⑫ 공유 leaf)·엔진·⑦뿐이다. ④는 scope가 ok가 되면 기존 경로로 싣는다 — V-5.

## 5. 케이스 매트릭스

| # | 조합 | 기대 |
|---|---|---|
| C1 | PHD, 안분 방식 = 기준시가(기본) | 현행과 원 단위 같음 |
| C2 | PHD, 토지·건물 취득일 같음(총액 모델), 구분 기재(§100③ 통과) | 1차 구분 가액 → 2차 기준시가 → 주택 파트별 환산 |
| C3 | PHD, 구분 기재(§100③ 30% 이상 차이 → 불분명 의제) | C1과 같음 + 판정 echo |
| C4 | PHD, 감정평가가액 | 1차 감정 비율 → 이하 C2 |
| C5 | PHD + 토지·건물 별개 취득(B1 파트 모델) + 구분 기재 — **대현동 사례(§9)** | 환산 파트만 파트별 환산, 실가 파트는 실가 · 결과 행 문구가 파트별 환산을 말함 |
| C6 | PHD + 상속·증여 취득 + 구분 기재 | 양도가액만 구분 가액, 취득가액은 §163⑨ 그대로 |
| C7 | PHD + 구분 기재 + §97②2호 단서 채택 | 양도비 축 = 구분 가액 기준 몫 |
| C8 | PHD + 상가 감가상각비·건물 귀속 양도비(Q-1) | 비-PHD 겸용과 같은 처리 · §97②2호 단서 채택 시 건물 귀속 양도비 주택건물 몫이 필요경비에 들어감 |
| C10 | PHD + 구분 기재 + 공통 양도비 + 단서 채택 | 주택분 + 상가분 양도비 = 입력 양도비(합계 불변식) |
| C9 | PHD + 용도변경·BG·수용·컴패니언 | 지금처럼 사유 안내·⑧/⑫ 차단 |

## 6. 결정 필요 (Q-n)

| # | 질문 | 선택지 | 권장 |
|---|---|---|---|
| Q-1 ✅ (a) 2026-12-21 | 같은 차단에 묶인 상가 감가상각비(§97③)·건물 귀속 양도비도 이번에 여는가 | (a) 함께 연다 (b) 구분 기재만 열고 두 칸은 PHD에서 계속 닫는다 | **(a)** — 두 칸은 상가건물 축이고 상가 파트는 PHD와 무관한 §97 환산이다. (b)는 scope 술어를 둘로 쪼개야 해서 오히려 복잡하다 |
| Q-2 ✅ (a) 2026-12-21 | 해석례 미확인 상태로 진행 | (a) #4559와 같이 진행 + 「확인 필요」 기록 (b) 해석례 확보 후 | **(a)** — §100②·③ 문언이 겸용 여부를 가리지 않고, 일반 주택 경로는 이미 같은 규칙이다 |

## 7. 검증 레지스터 (V-n)

| # | 확인할 것 | 방법 | 상태 |
|---|---|---|---|
| V-1 | 4.1 주택 성분이 PHD Step 3과 같은가 | 격자 probe(단가 8종 × 면적 0.01~300㎡, 34,288건) | ✅ **다르다** — 9,097건(26.5%) 몇 원 차이. ⇒ 4.1을 「PHD 산식 leaf 공유」로 확정(설계 변경) |
| V-2 | C1·C3 회귀 0 | 기존 겸용·PHD 테스트 전건 + `transfer.route.split-part-carryover.regression-grid` + P-3 | ✅ `vitest run phd pre-housing mixed-use sale-split depreciation` 336파일 4,723건 통과 · C1·C3 = 교재 신고서(385,580,773 · 127,292,309) · P-3 → C3만 red |
| V-4 | B1 파트 모델(`mixed-use-part-acq.ts:356-359`)이 `est.housing`의 바뀐 양도가액·취득가액·`exp.housing`(단서용)을 그대로 쓰는가 | C5 anchor | ✅ C5(파트 모델)·C2(총액 모델) 파트 양도가액·환산취득가액이 원 단위 같음 · C8(파트 모델 단서)도 통과 |
| V-5 | ④가 PHD에서 구분 가액을 싣는가 | 정독 | ✅ `transfer-tax-api-mixed-use-sale-split.ts:36`이 같은 scope 술어 — scope가 ok면 싣는다. 감가상각비는 `:69` `depreciationSupport` → 같은 scope(`depreciation-scope.ts:71-77`) |
| V-6 | 결과 ① 섹션 echo(`saleSplit`)가 PHD에서도 채워지는가 | 컴포넌트 테스트 | ✅ echo는 PHD와 무관하게 `result.saleSplit`에 실린다(C5 단언) · ① 섹션은 PHD 분기 없음 |
| V-7 | 차단을 단언하는 기존 테스트 | mutation(차단 줄 삭제) 후 `vitest run sale-split depreciation phd mixed-use`(333파일 4,666건) | ✅ **1건만 실패** — `__tests__/calc/mixed-use-sale-split-client.test.ts` 「[S-2] 공익수용·부담부증여·PHD → blocked」. 의도된 변경으로 PHD만 빼서 갱신 |
| V-8 | 새 조문 인용 | 구현 후 diff grep | ✅ 새 조문 없음 — 화면 라벨 「시행령 §164⑦」은 같은 파일 기존 문구(「시행령 §164⑦ 역산 환산」)와 같은 인용 |
| V-9 | §97②2호 단서 비교(가목 vs 나목)가 파트별 환산 합을 가목으로 쓰는가 — 판정 위치(총액 모델: 오케스트레이터 · 파트 모델: `transfer-tax-mixed-use-acq-mode.ts:100` 환산 파트 묶음) | C7 anchor에 가목 값 단언 | ✅ 가목 1,299,723,817 = 주택 파트별 환산 합 848,950,214 + 개산공제 + 상가 파트별 환산·개산공제 |

> V-3(초판: 파트 모델 PHD 실효 vs scope 원값 어긋남)은 **삭제** — scope에서 PHD 줄 자체가 없어지므로 어긋날 술어가 없다.

### 안전망 실측 (착수 전 mutation)

차단 줄을 지워도 엔진·route 수준에서 실패하는 테스트가 **0건**이다(V-7의 1건은 범위 술어 단위 테스트). 즉 **PHD + 구분 기재 조합을 계산하는 테스트가 지금 하나도 없다** ⇒ C1~C10 anchor는 선택이 아니라 필수다. 구현 후 mutation:

| P-n | 무력화 | 실패해야 할 anchor |
|---|---|---|
| P-1 | 주택 PHD 분기에서 `salePart` 무시(현행 복원) | C2·C5 파트 양도가액·취득가액 |
| P-2 | `mixedTransferStd4` PHD 갈래를 `splitMixedUseHousingStd`로 바꿈 | V-1 격자에서 차이 나는 면적으로 만든 C2 변형(분모 일치 단언) |
| P-3 | `prepareMixedSaleSplit`이 불분명 의제에도 `parts`를 돌려줌 | C3(현행과 같음) |
| P-4 | `applyHousingProviso`에서 `buildingOnlyTransferExpense` 다시 뺌 | C8 |
| P-5 | 단서 경로 양도비를 `apportionTransferPrice`로 되돌림 | C10 합계 불변식 |

## 8. 실행 순서 (엔진 선행, 시퀀셜)

| Step | 내용 | verify |
|---|---|---|
| 0 | Pre-Do anchor — §9 기대값으로 route 경유 anchor 작성, 현행에서 400/throw 확인 | 실패 사유가 「주택 공시 이전 취득(PHD)…」 |
| 1 | 4.1 — PHD Step 3 성분 계산을 leaf로 추출 → PHD 엔진·`mixedTransferStd4`·`buildingDirectShare`가 공유 | 기존 PHD·겸용 PHD 테스트 전건 그대로(추출만) |
| 2 | 4.2 주택 PHD 분기(건물 귀속 양도비·단서 양도비 포함) + 4.3 사유 줄 삭제 + V-7 테스트 갱신 | Step 0 anchor 통과 · C1~C10 anchor · P-1~P-5 각각 해당 anchor만 red |
| 3 | ⑦ 결과 산식(주택 PHD 파트별 식 · `MixedUseSeparateAcqRows.tsx:136` 문구) + V-6 | 컴포넌트 테스트 · 표시 산식이 자기 값을 유도 |
| 4 | `npx tsc --noEmit` · `npx vitest run __tests__/tax-engine/transfer-tax/ __tests__/calc/` | 0 실패 |
| 5 | 브라우저 확인(Playwright) — 대현동 사례에 구분 기재 넣어 계산 | §9 값과 같음 |
| 6 | PR · CI 「CI 통과」 + headRefOid 일치 후 머지 | — |

## 9. 기대값 (손계산 — Step 0에서 앱 실측으로 확정)

대현동 67-8 사례 — **C5(별개 취득 파트 모델)** 이다(양도 23억 · H_T 872,000,000 · 주택부수토지 90.29㎡ × 6,216,000 = 561,242,640 · 주택건물 174,943,740 · 상가부수토지 484,910,160 · 상가건물 143,506,350 · 환산 개별주택가격 542,578,283)에 구분 기재 **토지 17억 · 건물 6억**:

| 값 | 손계산 |
|---|---|
| 양도시 기준시가 4파트 (주택토지·주택건물·상가토지·상가건물) | 664,782,173 · 207,217,827 · 484,910,160 · 143,506,350 |
| 기준시가 안분 토지·건물 | 1,762,372,213 · 537,627,787 (구분 가액과 차이 토지 3.5%·건물 11.6% → §100③ 통과) |
| 2차 파트 양도가액 (주택토지·주택건물·상가토지·상가건물) | 982,984,457 · 354,497,078 · 717,015,543 · 245,502,922 |
| 주택 양도가액 합계 | 1,337,481,535 (현행 기준시가 안분 1,336,695,501 — 주택:상가 비율이 바뀌므로 12억 초과 비과세 안분도 바뀐다) |
| 주택 환산 취득가액 토지·건물 | 502,537,778 (= 982,984,457 × 339,861,077 ÷ 664,782,173) · 346,797,658 (= 354,497,078 × 202,717,206 ÷ 207,217,827) |

C2(총액 모델) anchor는 같은 숫자에 토지·건물 취득일을 같게 바꿔 Step 0에서 따로 실측한다. §100③ 불분명 의제 케이스(C3)는 건물 차이 30% 이상이 되도록 Step 0에서 정한다(예: 토지 19억·건물 4억은 건물 차이 25.6%라 통과 — 그보다 더 벌려야 한다).

## 10. 확인 필요·별건

- **별건(이 PR에서 고치지 않음 · 보고만)**: PHD Step 3·취득시·최초공시 토지기준시가가 `㎡당 공시지가 × 면적`을 **절사 없이 부동소수 그대로** 쓴다(`transfer-tax-pre-housing-disclosure.ts:94` 등). 다른 경로는 `multiplyByArea`(정수 절사 — `lib/tax-engine/CLAUDE.md` 「면적 안분」 규칙)다. 고치면 **모든 PHD 결과가 몇 원씩 바뀔 수 있어** 범위를 넘는다. 별도 조사 대상(V-1 격자가 출발점).

- 겸용주택 + §164⑦ 환산에 계약서 구분 기재를 적용한 해석례는 찾지 못했다(#4559 일반 주택 경로와 같은 상태).
- 예상 작업량: 엔진 반나절 + ⑦·테스트 반나절(약 하루) — Step 0·1 실측 결과에 따라 달라진다.

## 11. 자가 검토 기록 (v1.0 → v1.1, 2026-12-21)

| # | 카테고리 | 우선순위 | 위치 | 문제 | 정정 |
|---|---|---|---|---|---|
| R-1 | 오류 | High | §4.1 | 「같은 함수·같은 반올림으로 맞춘다(V-1 결과에 따라)」 — 미확정 상태로 착수 가능처럼 적었다. V-1 실측 결과 두 산식이 26.5%에서 다르다 | **판정 확정**: PHD Step 3 leaf 공유(`splitMixedUseHousingStd` 사용 금지) |
| R-2 | 누락 | High | §4.2 | PHD 주택 단서 경로(`applyHousingProviso`)가 `buildingOnlyTransferExpense`를 넘기지 않는다 — Q-1로 건물 귀속 양도비를 열면 주택건물 몫이 조용히 사라진다 | 4.2 표에 행 추가 · C8 기대 · P-4 |
| R-3 | 누락 | High | §4.1 | `buildingDirectShare`도 `mixedTransferStd4`를 부른다 — PHD에서 몫을 못 만든다 | 4.1에 명시 |
| R-4 | 모순 | Medium | §4.2 | 주택 단서 경로 양도비 축(기준시가) ≠ 상가 쪽 축(`salePart`) → 두 몫 합 ≠ 입력 | 합계 불변식 · C10 · P-5 |
| R-5 | 누락(⑦) | Medium | §4.4 | `MixedUseSeparateAcqRows.tsx:136` 문구가 파트별 환산에서 틀린다 — 비-PHD 새 안분에서도 이미 틀린 기존 결함 | 4.4에 추가 · Step 3 |
| R-6 | 모순 | Medium | §9 | 대현동 사례는 별개 취득(파트 모델)인데 C2(총액 모델)처럼 읽혔다 | C5로 표기 · C2는 별도 실측 |
| R-7 | 누락 | Medium | §9 | 주택 양도가액 합계가 바뀌어 12억 초과 비과세 안분도 바뀐다는 점이 빠졌다 | 행 추가 |
| R-8 | 정책 | Medium | §7 | 「회귀 0」·「조용히 틀린 세액 없음」 같은 부정형 단언에 mutation이 없었다 | 안전망 실측(엔진·route 0건) · P-1~P-5 |
| R-9 | 오류 | Low | §2.2·§4.2 | 줄번호 `150-268`·`164-222` | `149-268`·`175-222` |
| R-10 | 개선 | Low | §7 | V-3은 scope에서 PHD 줄이 사라지면 성립하지 않는다 · V-5는 정독으로 해소 가능 | V-3 삭제 · V-5 ✅ |
| R-11 | 누락 | Low | §10 | PHD 토지기준시가 부동소수 곱(절사 없음) — 기존 규칙과 어긋남 | 별건으로 기록(이 PR 범위 밖) |

**판정 뒤집힘 1건**(R-1) · 신규 결함 발견 2건(R-2 이 경로 · R-5 기존 결함) · 안전망 실측 1건.

### 재검토 (blast-radius — v1.1 정정이 건드린 이름)

- `phdTransferHousingComponents`(가칭) — 문서 내 §4.1·§8 Step 1에만 등장. 코드에 없음(신설) ✓
- `buildingOnlyTransferExpense` — `transfer-tax-mixed-use-housing.ts:196·471`에서 이미 쓰이는 인자명 ✓ (`resolvePartNecessaryExpense` 인자)
- C10·P-1~P-5 — §5·§7·§8에서 서로 참조가 맞는지 확인 ✓
- 새 미해소 V-n 중 **설계를 바꾸는 것은 없다**(V-2·V-4·V-6·V-8·V-9는 구현 중 anchor로 확인하는 항목) → verdict **clean**(착수 가능)

## 12. 구현 기록 (2026-12-21)

| Step | 결과 |
|---|---|
| 0 | 대현동 교재 입력(화면 ④가 만든 요청 본문)으로 route anchor — C1 = 교재 신고서 원 단위 일치 · C5 = 400 「주택 공시 이전 취득(PHD)…」 확인 |
| 1 | `phdTransferHousingComponents`(3-시점 엔진, 4부분 아닌 모드) · `mixedPhdTransferHousingStd`(겸용 면적 규칙) 추출 — 기존 4,709건 그대로 |
| 2 | 주택 PHD 분기 salePart · 상속 분기 양도가액 · 단서 경로 양도비 축·건물 귀속 양도비 · 차단 줄 삭제 · S-2 갱신 — C2~C10 anchor, P-1~P-5 각각 의도한 anchor만 red |
| 3 | ⑦ `PerPartConversionFormula` §164⑦ 라벨 · `MixedUseSeparateAcqRows` 파트별 환산 문구 — R-PHD-1~3, 화면 뮤테이션 2건 각각 해당 테스트만 red |
| 5 | 브라우저(워크트리 dev 3107) — ⑤ 카드 노출·④ 요청 본문 `mixedUse.landTransferPrice` 확인 · 결과 파트 값·양도소득금액 379,613,811·산출세액 124,905,524 = anchor |

§9 손계산은 첫 풀이 면적(90.29㎡)이었다 — anchor는 교재 면적(90.2·78.1㎡)으로 다시 손계산한 값을 쓴다(파일 머리 주석).
