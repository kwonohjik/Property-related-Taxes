# 양도세 신고서 「세율구분 코드」(부표1 ③) 빈칸 — 다건 자산별 신고서 · 토지·건물 파트별 세율 자산

- 작성: 2026-12-21 · 상태: **트랙 A 구현 완료(§8) · 트랙 B → [split-part-filing-rate-code.plan.md](split-part-filing-rate-code.plan.md)** · 사용자 결정 2026-12-21: Q-1 (a) 트랙 A만
- 기준 코드: origin/master `ce20edb55`
- 발단: [multi-phd-164-7-support.plan.md](multi-phd-164-7-support.plan.md) §5 Q-3(별건으로 미룸)
- 검증 깊이: **L2** — 표시만 바뀌고 세액은 바뀌지 않는다. 트랙 B는 엔진 결과에 표시용 echo를 더할 수 있다.

## 1. 현행 실측 (2026-12-21 · 일회용 probe · 되돌림)

같은 폼을 세 화면 빌더로 돌렸다. 다건은 일반 주택 1건과 합산했다.
- 단건 신고서: `buildRows(단건 결과)`
- 다건 자산별 신고서: `buildRows(breakdownToFilingResult(자산))`. 화면 `perPropertyFilingProps`와 같은 입력이다.
- 다건 합산 신고서의 자산 열: `buildAggregateRows`

| 사례 | 엔진 `rateClause`(단건 / 다건 자산 echo) | 단건 신고서 | 다건 자산별 신고서 | 다건 합산 신고서 열 |
|---|---|---|---|---|
| P 일반 주택(2015 취득 · 실가) | 104-1-1 / 104-1-1 | 1-10 | **빈칸** | 1-10 |
| B 3시점 · 건물만 본인 | 104-1-1 / 104-1-1 | 1-10 | **빈칸** | 1-10 |
| ST 주택 1년 미만 보유 | 104-1-3 / 104-1-3 | 1-84 | **빈칸** | 1-84 |
| L 토지 | 104-1-1 / 104-1-1 | 1-10 | **빈칸** | 1-10 |
| A 3시점 · 단독 소유(토지·건물 두 파트) | **없음 / 없음** | **빈칸** | **빈칸** | **빈칸** |
| SEP 3시점 아님 · 토지 2010·건물 2015 취득 · 실가(두 파트) | **없음** | **빈칸** | (미측정) | (미측정) |

### 1-1. 트랙 A — 다건 자산별 신고서: 어댑터가 세율 echo를 넘기지 않는다

- 자산 echo에는 값이 있다. 타입 `lib/tax-engine/types/transfer-aggregate.types.ts:309-322`에 다음 필드가 있고, 합산 신고서는 이 값으로 코드를 만든다(`FilingFormTableAggregateHelpers.ts:347-358`).
  - `rateClause` · `specialRateBasis` · `nonBusinessLandShortTerm` · `surchargeShortTermClause` · `surchargeHouseholdHasCountedRight` · `nblSurchargeExcluded`
- 어댑터 `breakdownToFilingResult`(`components/calc/results/MultiTransferPropertyBreakdown.tsx:60~`)는 이 중 아무것도 싣지 않는다. 그래서 단건 빌더(`FilingFormTableHelpers.ts:622-632`)의 `resolveFilingRateCode`가 `rateClause` 없음으로 빈칸을 낸다(`filing-rate-code.ts:174`).
- **확인한 수정 효과(probe)**: 어댑터 결과에 위 echo와 `multiHouseSurchargeEvaluation`을 덧붙였다. 그러자 P·B·ST·L 네 사례 모두 단건과 같은 코드가 나왔다(1-10 · 1-10 · 1-84 · 1-10).
- 부수 확인:
  - `buildRows`는 「입주권·분양권 산입 세대」 여부를 `surchargeHouseholdHasCountedRight(result)`로 읽는다(`lib/tax-engine/transfer-tax-rate-clause.ts:210`). 이 함수는 `multiHouseSurchargeEvaluation`·`surchargeEcho`·`surchargeCountedRightCount`를 본다.
  - 자산 echo에는 `multiHouseSurchargeEvaluation`이 있다. 어댑터는 그것도 싣지 않는다(grep 0건).
- 합산 신고서 주석 `FilingFormTableAggregateHelpers.ts:347` 「집계 breakdown에는 `rateClause`가 없어 그룹 분류를 쓴다」는 현행과 맞지 않는다. 바로 아래 코드가 `p.rateClause`를 읽는다. → 주석만 정정한다.

### 1-2. 트랙 B — 토지·건물 파트별 세율(§104⑤2호)이 이긴 자산: 단건부터 코드가 없다

- A·SEP 모두 엔진 `shortTermNote`가 「파트별 세율(소득세법 §104⑤2호): 토지 42% … + 건물 6% …」다. `resolveSplitAwareTax`의 파트별 분기(`lib/tax-engine/transfer-tax-split-rate.ts:682-710`)가 결과를 만든다.
- 이 분기는 반환 객체에 `rateClause`를 싣지 않는다. 같은 파일의 「합산 누진이 크다 → 정정」 분기(`:668-680`)도 싣지 않는다.
- 파트마다 호는 있다(`parts.parts[i].rateClause`, `:330`). 그러나 단건 결과 타입에는 파트 호를 내보내는 필드가 없다(`splitPartDetail`은 결과 타입에 없음 — grep).
- 그래서 단건 신고서·다건 합산 신고서 모두 빈칸이다. 3시점 환산만의 문제가 아니다. 실가로 토지·건물 취득일이 다른 자산(SEP)도 같다.

## 2. 변경안

### 트랙 A (어댑터 · 표시 전용)

| 파일 | 변경 |
|---|---|
| `components/calc/results/MultiTransferPropertyBreakdown.tsx` `breakdownToFilingResult` | `rateClause`·`specialRateBasis`·`nonBusinessLandShortTerm`·`surchargeShortTermClause`·`nblSurchargeExcluded`·`nblSurchargeExcludedBy`·`multiHouseSurchargeEvaluation`을 자산 echo에서 그대로 싣는다 |
| `FilingFormTableAggregateHelpers.ts:347` | 낡은 주석 정정 |

- 「입주권·분양권 산입」 신호: 자산 echo `surchargeHouseholdHasCountedRight`(boolean)와 단건 빌더가 읽는 `multiHouseSurchargeEvaluation.countedRightCount`가 같은 사실인지는 **확인 필요(V-1)**. 같지 않으면 어댑터에서 boolean을 `surchargeCountedRightCount`(1/0)로 옮기는 방식을 쓴다.
- 파일 크기: 672줄. 7줄 안팎이 더해져 700 아래다.

### 트랙 B (엔진 echo + 신고서 열별 코드) — Q-1 결정에 따라

- 엔진: 파트별 분기 결과에 파트별 호 echo를 싣는다. 예: `splitDetail.land.rateClause`·`splitDetail.building.rateClause` 또는 새 echo 필드. 세액은 불변이다.
- 신고서: `split-2col`의 토지·건물 열에 열별 코드를 채운다. 겸용주택 `fillMixedRateCodeCells`(`FilingFormMixedRateCode.ts`)와 같은 형태다. 합계 열을 어떻게 적을지는 Q-2다.
- 다건: 합산 신고서 자산 열(한 열)도 Q-2와 같은 규칙을 따른다.

## 3. 케이스 매트릭스 (anchor)

| # | 사례 | 트랙 | 기대 |
|---|---|---|---|
| A-1 | 일반 주택 · 다건 | A | 자산별 신고서 코드 = 단건 = 합산 열(1-10) |
| A-2 | 단기 1년 미만 주택 | A | 1-84 · 세 화면 같음 |
| A-3 | 3시점 · 건물만 본인 | A | 1-10 |
| A-4 | 토지 | A | 1-10 |
| A-5 | echo 필드별 대조(합성 breakdown) | A | 각 필드를 넣은 자산 echo를 어댑터 → `buildRows`에 넣은 코드 = 같은 입력의 `resolveFilingRateCode` 직접 호출. 대상: `rateClause` 104-7-1(중과) · `nonBusinessLandShortTerm`(1-35·1-36) · `surchargeShortTermClause` · `specialRateBasis`(1-92) · `nblSurchargeExcluded` · 입주권 산입 세대. 필드를 하나 빼면 그 행만 빨개지게 만든다(뮤테이션 대상) |
| A-6 | 옛 이력(echo 없는 breakdown) | A | 빈칸 그대로 · 오류 없음 |
| B-1 | 3시점 단독 소유(두 파트 · §104⑤2호) | B | 열별 코드 · 합계 열은 Q-2 |
| B-2 | 실가 · 토지·건물 취득일 다름 | B | B-1과 같음 |
| B-3 | 파트 호가 서로 다른 경우(예: 건물 단기) | B | 토지 열 ≠ 건물 열 · 합계 열은 Q-2 |
| B-4 | 합산 누진 정정 분기(`:668-680`) | B | 코드 규칙 Q-2(확인 필요) |

## 4. 결정 필요

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q-1 | 범위 | (a) 이번엔 트랙 A만, 트랙 B는 별도 계획서 / (b) A·B 함께 | **(a)** — A는 어댑터 수정이고 효과를 실측했다. B는 엔진 결과 타입 추가와 서식 작성 규칙 확인(V-2)이 필요해 성격이 다르다 |
| Q-2 | (B를 할 때) 두 파트 자산의 합계 열 코드 | (a) 두 파트 코드가 같으면 그 코드, 다르면 빈칸 / (b) 합계 열은 늘 빈칸 · 파트 열에만 / (c) 서식 작성요령을 확인한 뒤 정함 | **(c)** — 별지 제84호서식 부표1 작성요령에서 「토지·건물 분리 계산 자산」의 ③ 기재 규칙을 확인하지 않았다(V-2) |

## 5. 미검증 레지스터

| ID | 항목 | 설계 영향 | 검증 방법 | 상태 |
|---|---|---|---|---|
| V-1 | 자산 echo `surchargeHouseholdHasCountedRight`와 단건 빌더의 산입 판정이 같은 사실인가 | 트랙 A 어댑터가 실을 필드 선택 | 코드 읽기 | ✅ 같은 함수다 — echo는 단건 결과에 `surchargeHouseholdHasCountedRight(r.result)`를 부른 값(`transfer-tax-aggregate-once.ts:620`). 어댑터는 판정 객체 전체(`multiHouseSurchargeEvaluation`) 대신 결과 필드 `surchargeCountedRightCount`(1)로 옮긴다 — 다른 칸에 닿는 객체를 늘리지 않는다 |
| V-2 | 별지 제84호서식 부표1 ③ 작성요령 — 토지·건물을 별개 자산으로 보는 분리 계산의 기재 규칙 | 트랙 B 합계 열 규칙(Q-2) | KoreanLaw MCP 별지 서식 조회 | ⏳ 트랙 B 착수 전 |

## 6. 작업 순서 (트랙 A · 예상 1~1.5시간)

1. V-1 probe → 어댑터가 실을 필드를 확정한다.
2. anchor 먼저(`__tests__/components/multi-filing-rate-code.anchor.test.ts`): A-1~A-6. 현행에서 A-1~A-5가 빨간색인지 본다.
3. 어댑터 수정 · 주석 정정. verify: anchor 초록 · `npx tsc --noEmit` 0건 · `npx vitest run multi filing breakdown`.
4. 뮤테이션: 어댑터에서 필드를 하나씩 빼면 A-5의 해당 행만 빨개지는지 본다.
5. 안전망: 변경 전에 `grep -rl "세율구분 코드" __tests__ e2e`로 이 칸을 단언하는 기존 테스트를 찾고, 어댑터 수정만 넣은 상태로 돌려 깨지는 단언을 미리 확인한다(직전 PR에서 E2E를 빠뜨린 교훈).
6. E2E: 기존 다건 신고서 spec(`e2e/transfer-multi-filing-form.spec.ts`)에 자산별 신고서 「세율구분 코드」 칸 단언 1줄을 더할 수 있는지 본다. 셀렉터는 probe로 확정한다.

## 7. 범위 밖

- 트랙 B(Q-1 (a)이면 별도 계획서).
- 단건 3시점 `split-2col` 신고서의 「장기보유특별공제 코드 (부표1 ⑯)」 빈칸: 같은 종류(파트 열 코드)일 수 있다. 트랙 B 계획서에서 함께 확인한다.

## 8. 구현 기록 — 트랙 A (2026-12-21)

| 파일 | 변경 |
|---|---|
| `components/calc/results/MultiTransferPropertyBreakdown.tsx` `breakdownToFilingResult` | `rateClause`·`specialRateBasis`·`nonBusinessLandShortTerm`·`surchargeShortTermClause`·`nblSurchargeExcluded`·`nblSurchargeExcludedBy`를 그대로 싣고, `surchargeHouseholdHasCountedRight`를 `surchargeCountedRightCount: 1`로 옮긴다 |
| `components/calc/results/transfer/FilingFormTableAggregateHelpers.ts` | 낡은 주석(「집계 breakdown에는 `rateClause`가 없다」) 정정 |

- 어댑터 결과를 읽는 곳은 자산별 신고서(`perPropertyFilingProps` → `FilingFormTable`)뿐이다. 새로 실은 필드를 그 빌더가 읽는 곳도 ③ 세율구분 코드(`FilingFormTableHelpers.ts:622-632`)뿐이다(grep). 다른 칸은 바뀌지 않는다.
- anchor `__tests__/calc/multi-filing-rate-code.anchor.test.ts` 11건(계획서 §6의 `__tests__/components/` 대신 단건 parity 헬퍼가 있는 `__tests__/calc/`):
  - 현행에서 9건 빨강 · A-6(옛 이력)과 구별력 확인 2건 초록
  - 수정 후 11건 초록
- 뮤테이션(필드를 하나씩 뺌):
  - `rateClause` → 8건
  - `specialRateBasis` → §98 1건
  - `nonBusinessLandShortTerm` → 비사업용 토지 단기 1건
  - `surchargeShortTermClause` → 2건(A-2 실제 단기 주택 포함)
  - 산입 수 → 1건
  - `nblSurchargeExcluded` → 1건
  - 6필드 모두 잡힌다.
- 안전망: 「세율구분」을 단언하는 기존 테스트 3건(`filing-rate-code-major-m7` · E2E `transfer-multi-loss-offset-same-rate` · `transfer-multi-stale-source-banner`)은 합산 신고서의 값을 「포함」으로만 본다. 자산별 신고서에 코드가 생겨도 깨지지 않는다.
- 회귀: `npx vitest run multi filing breakdown rate-code` 318파일 · 3,564건 통과 · `tsc` 0건.
- E2E `e2e/multi-per-asset-filing-rate-code.spec.ts` MRC-E1: 일반 주택 2건 다건 → 화면의 「세율구분」 행 3개(합산 1 + 자산별 2) 모두 1-10. 통과(12.3s). 어댑터의 `rateClause` 한 줄을 빼면 「세율구분 코드-」로 실패한다(실측).
