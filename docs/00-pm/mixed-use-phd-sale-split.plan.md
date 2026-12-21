# 겸용주택 × §164⑦ 3-시점 환산 — 양도가액 계약서 구분 기재·감정평가가액 안분 (계획서 v1.0)

- 작성: 2026-12-21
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
- 두 값의 **뜻은 같다**: PHD Step 3(`transfer-tax-pre-housing-disclosure.ts:116-119`)도 `P_T × 토지기준시가 ÷ (토지+건물)`로 H_T를 나눈다. 다른 것은 값의 출처(칸)뿐이다 — 「축이 다르다」는 실제로는 출처 차이다. 단 산식 세부가 같은지는 V-1(아래)로 확인해야 한다(PHD는 `landPricePerSqm * area` 부동소수 곱 `:94`, 비-PHD는 `multiplyByArea`).

### 2.2 주택 양도차익 PHD 분기가 주입된 파트 가액(`salePart`)을 쓰지 않는다

- `calcHousingGainSplit` PHD 분기(`transfer-tax-mixed-use-housing.ts:150-268`)는 `phd.landTransferPrice`·`phd.buildingTransferPrice`(주택 총액을 ③ 성분 비율로 나눈 값)와 `phd.landAcquisitionPrice`·`buildingAcquisitionPrice`(총액 환산을 취득시 성분 비율로 나눈 값)를 그대로 쓴다.
- 비-PHD 분기는 이미 파트별 환산을 한다(`:431` `perPartEstimatedAcq`). 상가 파트도 같다(`transfer-tax-mixed-use-commercial.ts:251-256`).

## 3. 목표·범위

**목표**: 단건 겸용 + PHD에서 「계약서에 구분 기재」·「감정평가가액으로 안분」을 받아, 비-PHD 겸용과 같은 순서(1차 토지:건물 → 2차 각 축 안에서 주택:상가)로 나누고, 주택분 환산은 파트별로 한다.

**불변식**
1. 구분 기재·감정 입력이 없거나 §100③으로 불분명 의제되면 **현행과 원 단위까지 같다**(경로 자체를 타지 않는다 — `prepareMixedSaleSplit`이 `base` 반환).
2. 구분 가액이 적용되면 주택 토지·건물 환산 = 파트 양도가액 × 취득시 환산 성분 ÷ 양도시 성분(#4559와 같은 식). 개산공제(§163⑥)는 취득시 성분 기준이라 바뀌지 않는다.

**범위 밖 (사유 안내 유지)**: 부담부증여 겸용 · 보유 중 일부 용도변경(Case A 4부분 포함) · 공익수용 · 컴패니언 겸용 — `mixedSaleSplitBlockedReason`의 나머지 줄은 그대로 둔다. 취득 측 일괄취득 안분도 범위 밖(선행 계획 Q-7과 같다).

## 4. 설계

### 4.1 엔진 — 분모 (2.1 해소)

`mixedTransferStd4`에 PHD 갈래를 둔다: PHD면 주택 성분을 `preHousingDisclosure`의 양도시 값(㎡당 공시지가 × 주택부수토지 면적, `buildingStdPriceAtTransfer`)과 H_T로 만든다. **PHD Step 3과 같은 함수·같은 반올림**을 쓰도록 맞춘다(V-1 결과에 따라 PHD 쪽 산식을 leaf로 뽑아 공유하거나, 그 leaf를 여기서 부른다). `prepareMixedSaleSplit`은 PHD 결과보다 먼저 돈다(`transfer-tax-mixed-use.ts:214` STEP 2 → `:336` STEP 3) — 그래서 PHD 결과를 기다리지 않고 입력에서 직접 만든다.

### 4.2 엔진 — 주택 PHD 분기 (2.2 해소)

`calcHousingGainSplit` PHD 분기에서 `salePart`가 있으면:

| 항목 | 현행 | 변경 |
|---|---|---|
| 토지·건물 양도가액 | `phd.land/buildingTransferPrice` | `salePart.land/building` |
| 환산 파트 취득가액 | 총액 환산 × 취득시 성분 비율 | `perPartEstimatedAcq(salePart, { acqLandStd: phd.landHousingAtAcquisition, acqBuildingStd: phd.buildingHousingAtAcquisition, transferLandStd: phd.landHousingAtTransfer, transferBuildingStd: phd.buildingHousingAtTransfer })` |
| 개산공제 | `phd.land/buildingLumpDeduction` | 변경 없음 |
| 공통 양도비 주택분 | `apportionTransferPrice(...)` | `salePart.transferExpense` (상속 분기 `:189-191`에는 이미 있음) |
| §97②2호 단서(`applyHousingProviso`) | 양도비 = `apportionTransferPrice` | `salePart.transferExpense` |
| 상속·증여 분기(`:164-222`) | `phd.land/buildingTransferPrice` | `salePart.land/building` (취득가액은 §163⑨ 의제라 그대로) |

오케스트레이터 `:357` 「새 안분 + 환산이면 `estimatedAcq` = 파트 합」은 이미 있다 — PHD에도 그대로 걸린다(V-4로 확인).

### 4.3 범위 술어 — 한 줄 삭제로 ⑤④⑧⑫ 동시 개방

`mixedSaleSplitBlockedReason`의 PHD 줄을 지운다. ⑤ scope·⑧·⑫·엔진 가드가 모두 이 leaf를 부르므로 3중 패턴이 유지된다. 감가상각비(`depreciation-scope.ts:71-77`)·건물 귀속 양도비(`hasMixedBuildingExtras`)도 같은 scope라 **함께 열린다** → Q-1.

### 4.4 결과 화면 ⑦

- ① 안분 섹션(`MixedUseApportionSection.tsx`)은 `breakdown.saleSplit`이 있으면 이미 1차·2차를 그린다 — PHD에서도 같은 echo가 나오는지 V-6.
- ② 주택 섹션의 「시행령 §164⑦ 역산 환산: 주택 양도가액 × 환산 개별주택가격 ÷ 양도시 개별주택공시가격」(`MixedUseCalculationSections.tsx:202-206`)은 구분 가액 적용 시 사실과 다르다 → 파트별 식으로 바꾼다. 기존 `PerPartConversionFormula`(`MixedUseApportionSection.tsx:237-262`)는 「§97」 라벨·양도시 분모가 `saleSplit.transferStd`라 PHD에는 라벨(§164⑦)과 취득시 분자(환산 성분)를 받게 확장한다.
- `MixedUseCalculationSections.tsx`는 762줄 — 분리 트리거(800) 근처다. 넘으면 PHD 산식 블록을 별 파일로 뺀다.

### 4.5 ①~⑭ 점검

새 입력 필드는 없다(`landTransferPrice` 등 기존 필드). 바뀌는 것은 술어(⑤⑧⑫ 공유 leaf)·엔진·⑦뿐이다. ④는 scope가 ok가 되면 기존 경로로 싣는다 — V-5.

## 5. 케이스 매트릭스

| # | 조합 | 기대 |
|---|---|---|
| C1 | PHD, 안분 방식 = 기준시가(기본) | 현행과 원 단위 같음 |
| C2 | PHD, 구분 기재(§100③ 통과) | 1차 구분 가액 → 2차 기준시가 → 주택 파트별 환산 |
| C3 | PHD, 구분 기재(§100③ 30% 이상 차이 → 불분명 의제) | C1과 같음 + 판정 echo |
| C4 | PHD, 감정평가가액 | 1차 감정 비율 → 이하 C2 |
| C5 | PHD + 토지·건물 별개 취득(B1 파트 모델) + 구분 기재 | 환산 파트만 파트별 환산, 실가 파트는 실가 |
| C6 | PHD + 상속·증여 취득 + 구분 기재 | 양도가액만 구분 가액, 취득가액은 §163⑨ 그대로 |
| C7 | PHD + 구분 기재 + §97②2호 단서 채택 | 양도비 축 = 구분 가액 기준 몫 |
| C8 | PHD + 상가 감가상각비·건물 귀속 양도비(Q-1 포함 시) | 비-PHD 겸용과 같은 처리 |
| C9 | PHD + 용도변경·BG·수용·컴패니언 | 지금처럼 사유 안내·⑧/⑫ 차단 |

## 6. 결정 필요 (Q-n)

| # | 질문 | 선택지 | 권장 |
|---|---|---|---|
| Q-1 | 같은 차단에 묶인 상가 감가상각비(§97③)·건물 귀속 양도비도 이번에 여는가 | (a) 함께 연다 (b) 구분 기재만 열고 두 칸은 PHD에서 계속 닫는다 | **(a)** — 두 칸은 상가건물 축이고 상가 파트는 PHD와 무관한 §97 환산이다. (b)는 scope 술어를 둘로 쪼개야 해서 오히려 복잡하다 |
| Q-2 | 해석례 미확인 상태로 진행 | (a) #4559와 같이 진행 + 「확인 필요」 기록 (b) 해석례 확보 후 | **(a)** — §100②·③ 문언이 겸용 여부를 가리지 않고, 일반 주택 경로는 이미 같은 규칙이다 |

## 7. 검증 레지스터 (V-n — 착수 전·중 실측)

| # | 확인할 것 | 방법 |
|---|---|---|
| V-1 | 4.1의 주택 성분이 PHD Step 3(`landHousingAtTransfer`)과 원 단위로 같은가 — `landPricePerSqm * area`(`:94`) vs `multiplyByArea` | 면적 소수 2자리 격자 probe(대현동 90.29 포함) |
| V-2 | C1 회귀 0 | 기존 겸용·PHD 테스트 전건 + `transfer.route.split-part-carryover.regression-grid` |
| V-3 | `mixedUsePhdEffective`(파트 모델에서 환산 파트가 없으면 PHD 무효) 조합에서 scope·엔진이 어긋나지 않는가 | C5 변형(양쪽 실가 + PHD 토글 잔재) probe |
| V-4 | B1 파트 모델(`mixed-use-part-acq.ts`)이 `est.housing`의 바뀐 양도가액·취득가액을 그대로 쓰는가 | C5 anchor |
| V-5 | ④ `transfer-tax-api-mixed-use-sale-split.ts`가 PHD에서 구분 가액을 싣는가 | API 변환 단위 테스트 |
| V-6 | 결과 ① 섹션 echo(`saleSplit`)가 PHD에서도 채워지는가 | 컴포넌트 테스트 |
| V-7 | 차단을 단언하는 기존 테스트 — `__tests__/calc/mixed-use-sale-split-client.test.ts:131`(blocked) 외 | `rg "PHD|usePreHousingDisclosure" __tests__ e2e`로 전수 후 의도된 변경으로 갱신 |
| V-8 | 새 조문 인용이 있는가(있으면 `manifest/additions-transfer.ts` 등록) | 구현 후 diff grep |

## 8. 실행 순서 (엔진 선행, 시퀀셜)

| Step | 내용 | verify |
|---|---|---|
| 0 | Pre-Do anchor — §9 기대값으로 route 경유 anchor 작성, 현행에서 400/throw 확인 | 실패 사유가 「주택 공시 이전 취득(PHD)…」 |
| 1 | V-1 probe → 4.1 분모 leaf | 격자 전건 PHD Step 3과 같음 |
| 2 | 4.2 주택 PHD 분기 + 4.3 사유 줄 삭제 | Step 0 anchor 통과 · C1~C9 anchor · 뮤테이션(salePart 무시로 되돌리면 red) |
| 3 | ⑦ 결과 산식 + V-6 | 컴포넌트 테스트 · 표시 산식이 자기 값을 유도 |
| 4 | V-7 테스트 갱신 · `npx tsc --noEmit` · `npx vitest run __tests__/tax-engine/transfer-tax/ __tests__/calc/` | 0 실패 |
| 5 | 브라우저 확인(Playwright) — 대현동 사례에 구분 기재 넣어 계산 | §9 값과 같음 |
| 6 | PR · CI 「CI 통과」 + headRefOid 일치 후 머지 | — |

## 9. 기대값 (손계산 — Step 0에서 앱 실측으로 확정)

대현동 67-8 사례(양도 23억 · H_T 872,000,000 · 주택부수토지 90.29㎡ × 6,216,000 = 561,242,640 · 주택건물 174,943,740 · 상가부수토지 484,910,160 · 상가건물 143,506,350 · 환산 개별주택가격 542,578,283)에 구분 기재 **토지 17억 · 건물 6억**:

| 값 | 손계산 |
|---|---|
| 양도시 기준시가 4파트 (주택토지·주택건물·상가토지·상가건물) | 664,782,173 · 207,217,827 · 484,910,160 · 143,506,350 |
| 기준시가 안분 토지·건물 | 1,762,372,213 · 537,627,787 (구분 가액과 차이 토지 3.5%·건물 11.6% → §100③ 통과) |
| 2차 파트 양도가액 (주택토지·주택건물·상가토지·상가건물) | 982,984,457 · 354,497,078 · 717,015,543 · 245,502,922 |
| 주택 환산 취득가액 토지·건물 | 502,537,778 (= 982,984,457 × 339,861,077 ÷ 664,782,173) · 346,797,658 (= 354,497,078 × 202,717,206 ÷ 207,217,827) |

§100③ 불분명 의제 케이스(C3)는 건물 차이 30% 이상이 되도록 Step 0에서 정한다(예: 토지 19억·건물 4억은 건물 차이 25.6%라 통과 — 그보다 더 벌려야 한다).

## 10. 확인 필요

- 겸용주택 + §164⑦ 환산에 계약서 구분 기재를 적용한 해석례는 찾지 못했다(#4559 일반 주택 경로와 같은 상태).
- 예상 작업량: 엔진 반나절 + ⑦·테스트 반나절(약 하루) — Step 0·1 실측 결과에 따라 달라진다.
