# 양도세 신고서 「세율구분 코드」(부표1 ③) 빈칸 — 토지·건물 파트별 세율(§104⑤) 자산 (트랙 B)

- 작성: 2026-12-21 · 상태: **구현 완료(§9)** · 사용자 결정 2026-12-21: Q-1 (a) · Q-2 (a)
- 기준 코드: origin/master `34ba7d8ca`
- 발단: [multi-filing-rate-code-blank.plan.md](multi-filing-rate-code-blank.plan.md) §1-2 · §4 Q-1 (a) — 트랙 A만 먼저(PR #4565 머지), 트랙 B는 이 문서
- 검증 깊이: **L2** — 결과에 표시용 echo 필드 하나를 더하고 신고서 칸을 채운다. 세액은 바뀌지 않는다. 단, 엔진의 `rateClause`는 **건드리지 않는다**(§3-1 이유).

## 1. 현행 실측 (2026-12-21 · 일회용 probe · 되돌림)

probe 방법:
- `resolveSplitAwareTax`가 돌려준 파트 판정(`splitPartDetail`)을 엔진에 임시로 넣은 한 줄로 캡처했다.
- 신고서 칸은 화면과 같은 빌더(`buildRows` · `buildAggregateRows` · `breakdownToFilingResult`)로 뽑았다.
- 끝난 뒤 엔진 줄과 probe 파일을 지웠다.

| 사례 | 엔진 분기 | 파트 호(과세표준) | `result.rateClause` | 단건 신고서 ③ | 다건 건별 · 합산 열 |
|---|---|---|---|---|---|
| A 3시점 환산 · 단독 소유(라우트) | 파트별(동액) | 토지 104-1-1(618,508,378) · 건물 104-1-1(4,168,935) | 없음 | `split-2col` **전 칸 빈칸** | **빈칸 · 빈칸** |
| SEP 실가 · 토지 2010 · 건물 2015(라우트) | 파트별(동액) | 토지 104-1-1(672,605,955) · 건물 104-1-1(0) | 없음 | **전 칸 빈칸** | **빈칸 · 빈칸** |
| E1 비주택 · 토지 2010 · 건물 1년 6개월 이익(엔진) | 파트별(동액) | 토지 104-1-1 · 건물 104-1-2 | 없음 | **전 칸 빈칸** | (미측정 — V-5) |
| E2 E1과 같고 건물 차손(엔진) | 파트별(동액) | 토지 104-1-1 · 건물 104-1-2(0) | 없음 | **전 칸 빈칸** | (미측정) |
| E5 비주택 · 토지 이익 큼 · 건물 1년 6개월(엔진) | **정정(1호 승)** | 토지 104-1-1 · 건물 104-1-2 | 없음 | **전 칸 빈칸** | (미측정) |
| E4 부분 비사업용 토지 40%(엔진 · 분리 취득 아님) | 부분 NBL 정정(1호 승) | 비사업용 104-1-8 · 그 외 104-1-1 | 없음 | `single` 빈칸 | (미측정) |
| 대조 SEP-ST 주택 · 건물 6개월(라우트) | 자산 단위 | (파트 판정 없음) | 104-1-3 | 1-84 | 1-84 · 1-84 |

- 「파트별(동액)」: 다섯 사례 모두 `perAssetTotal === aggregateProgressive`였다. 이 경우 엔진은 `chosen: "per_asset"`으로 표시한다(`lib/tax-engine/transfer-tax-split-rate.ts:346` `>=`). 같은 호 파트는 한 묶음으로 합산 누진하므로(`:277-318`) 두 값이 같아진다.
- 다건 건별 신고서는 한 열(`single`)이다. 어댑터가 `splitDetail`을 싣지 않기 때문이다(`components/calc/results/MultiTransferPropertyBreakdown.tsx:198-203` 주석).

### 1-1. 원인 — 호를 싣지 않는 반환 분기 넷

| 분기 | 위치 | 반환에 `rateClause` |
|---|---|---|
| 일반 split · 2호(파트별) 채택 | `transfer-tax-split-rate.ts:682-710` | 없음 |
| 일반 split · 1호 채택 + 자산 단위 세액과 다름(정정) | `:668-680` | 없음 |
| 부분 비사업용 토지 · 1호 정정 / 2호 채택 | `:484-518` | 없음 |
| §155⑳ 특례 · 배율 초과 부수토지 분리 | `transfer-tax-rental-housing-nbl-split.ts:357-385`(`resolveClause5TaxDetailed`) | 없음(코드 읽기) |
| 일반 split · 1호 채택 + 자산 단위 세액과 같음 | `:647-653` | **있음**(`...base`) — 빈칸 아님 |

파트마다 호는 이미 계산돼 있다(`SplitRatePart.rateClause` `:330`). 결과 타입으로 내보내는 길이 없을 뿐이다.

## 2. 서식 근거 (V-2 해소)

KoreanLaw MCP로 「소득세법 시행규칙」 별지 제84호서식(2026. 3. 20. 개정본)과 부표1(2024. 3. 22. 개정본) 작성방법을 읽었다.
- 부표1 작성방법 1.: 「하나의 자산에 둘 이상의 세율(단일세율, 누진세율)이 해당될 경우 해당 세율을 적용하여 계산한 양도소득 산출세액 중 큰 것 … 을 적용합니다.」
- 본지 작성방법 4.(③ 세율구분란): 주식의 같은 세율 합산 규칙만 있다.
- 본지 작성방법 8.(⑩ 산출세액란): 가(합계 과세표준 × §55①)·나(자산별 산출세액 합계) 중 큰 것. **③ 코드를 바꾸라는 말은 없다.**
- **토지·건물을 따로 계산한 자산의 ③ 기재 규칙은 서식에 없다.**
- 부표1의 ①행 「합 계」 칸은 머리글이다. 코드는 자산별 열에만 적는다.

설계는 앱 안의 같은 종류 선례를 따른다.
- 겸용주택 `fillMixedRateCodeCells`(`components/calc/results/transfer/FilingFormMixedRateCode.ts`):
  - 파트 열마다 그 파트 호의 코드를 적는다.
  - 과세분이 0인 열은 비운다.
  - 합계 열은 과세분이 있는 열의 코드가 모두 같을 때만 적는다.
- 겸용 엔진은 1호·2호 중 어느 쪽이 이겨도 파트 호를 그대로 echo한다(`transfer-tax-mixed-use-totals.ts:416` — `clause2?.terms`를 승패와 무관하게 넘긴다).
- 엔진 주석은 「§104⑤ 후단이 토지·건물을 각각 별개 자산으로 본다」고 적는다(`transfer-tax-split-rate.ts:129`). 파트가 다건 호별 합산 단위라는 예규도 인용한다(`:91-101`). 예규 원문은 이번에 대조하지 않았다(V-4).

## 3. 변경안

### 3-1. 엔진 — 표시 전용 echo 하나 (세액 불변)

- 새 결과 필드 `splitPartRateClauses?: SplitPartRateClause[]`(`types/transfer-result.types.ts`).
  - 항목: `{ kind, rateClause?, surchargeShortTermClause?, nonBusinessLandShortTerm?, taxed: boolean }`
  - `taxed`는 파트 소득금액(`SplitRatePart.income`, 차손 통산 후) > 0이다. 겸용의 「과세분 0 열 → 빈칸」과 같은 축이다.
- 싣는 곳: `transfer-tax-normal-return.ts`(313줄). `taxResult.splitPartDetail`이 있을 때만 싣는다.
  - `surchargeShortTermClause`는 파트의 `rateClause`·`candidateClauses`로 기존 `surchargeClauseBeatenByShortTerm`(`transfer-tax-rate-clause.ts:164`)을 부른다.
  - `nonBusinessLandShortTerm`을 파트에서 얻는 방법은 V-3이다.
- **`result.rateClause`는 그대로 둔다.** 이 값은 다건 호별 합산·§102② 차손 통산의 그룹 키다(`transfer-tax-aggregate-asset-records.ts:107-112` · `:414`). 채우면 세액이 바뀔 수 있다.
- 다건: 자산 echo(`transfer-tax-aggregate-once.ts:615` 근처)에 같은 필드를 그대로 싣는다. 타입은 `types/transfer-aggregate.types.ts`(786줄)에 둔다. 타입 전용 파일이라 800줄 정책의 예외지만, +5줄 안쪽으로 둔다.

### 3-2. 신고서 — 열별 코드

- 새 파일 `components/calc/results/transfer/FilingFormSplitRateCode.ts`. 겸용 파일과 같은 모양이다.
  - **`split-2col`**:
    - 토지 열 ← `land` 파트. 배율 초과 비사업용 파트(`non_business_land`)는 토지 열에 합산된다(`FilingFormTableHelpers.ts:164-166`). 둘 다 과세분이 있고 코드가 다르면 비운다.
    - 건물 열 ← `building` 파트.
    - 합계 열 ← Q-1.
  - **한 열**(다건 건별 신고서 · 다건 합산 신고서 자산 열 · 부분 비사업용 토지 `single`) ← Q-1과 같은 규칙.
- 호출: `buildRows` ③ 블록(`FilingFormTableHelpers.ts:622-632`).
  - `result.rateClause`가 있으면 **종전 그대로** 둔다.
  - 없고 echo가 있을 때만 새 함수를 탄다.
  - 파일이 716줄이라 호출 3줄 안쪽만 더한다.
- 다건 합산 열: `FilingFormTableAggregateHelpers.ts:347-358`. 같은 조건(`p.rateClause` 없음 + echo 있음)에서 한 열 규칙을 쓴다.
- 다건 건별: 어댑터 `breakdownToFilingResult`가 echo를 그대로 싣는다. 트랙 A와 같은 방식이다.

### 3-3. 범위 밖

- **§155⑳ 특례 split**(`isRH`, 열 구성 `FilingFormTableRentalSplit.ts`): 주택분 파트가 토지·건물 두 열에 걸친다. 열 귀속 규칙이 따로 필요하다. 엔진 echo는 실리지만 신고서는 지금처럼 빈칸이다. 별건으로 둔다.
- **부분 비사업용 토지**: 한 열에 104-1-8 계열과 일반 호가 섞인다. 두 코드는 늘 다르다(비사업용은 1-11·1-35·1-36). 그래서 Q-1 (a)여도 빈칸 그대로다. 테스트로 「빈칸 유지」만 고정한다.
- **부표1 ⑯ 장기보유특별공제 코드 빈칸(split-2col)**: 빈칸은 의도된 설계다. `resolveLthdFilingCode(result, ambiguous)`에 split이면 `ambiguous=true`를 넘긴다(`FilingFormTableHelpers.ts:665` · `filing-form-codes.ts:68`). 같은 종류(파트 열 코드)이지만 판정 축이 다르다. 필요하면 별건으로 다룬다.
- 1호·2호 비교, 파트 세액, 묶음 합산 — 산식은 하나도 바꾸지 않는다.

## 4. 케이스 매트릭스 (anchor)

기대값은 Q-1 (a) · Q-2 (a) 기준이다. 결정이 바뀌면 이 표를 먼저 고친다.

| # | 사례 | 단건 신고서 ③ (합계 · 토지 · 건물) | 다건 건별 · 합산 열 |
|---|---|---|---|
| B-1 | A 3시점 단독 소유 | 1-10 · 1-10 · 1-10 | 1-10 · 1-10 |
| B-2 | SEP 실가 취득일 다름 | 1-10 · 1-10 · (건물 소득 > 0이면 1-10, 0이면 빈칸) | 1-10 · 1-10 |
| B-3 | E1 비주택 · 건물 1년 6개월 이익 | **빈칸** · 1-10 · 1-15 | 빈칸 · 빈칸(V-5) |
| B-4 | E2 건물 차손 | 1-10 · 1-10 · 빈칸(과세분 0) | — |
| B-5 | E5 정정 분기(1호 승) | 빈칸 · 1-10 · 1-15 (Q-2) | — |
| B-6 | 파트 중과 단기(주택 파트 + `surchargeShortTermClause`) — 합성 echo | 코드표 직접 호출값과 같음 | 같음 |
| B-7 | 배율 초과 비사업용 + 토지 파트 같은 열 · 코드 다름 — 합성 echo | 토지 열 빈칸 | — |
| B-8 | 회귀: SEP-ST(자산 단위 104-1-3) | 1-84 그대로 · 파트 열 빈칸 그대로 | 1-84 · 1-84 |
| B-9 | 회귀: 부분 비사업용 토지 E4 | 빈칸 그대로 | — |
| B-10 | 옛 이력(echo 없음) | 빈칸 · 오류 없음 | 빈칸 |
| B-11 | **세액 불변** | B-1~B-5 `calculatedTax`·`totalTax`·`rateClause`가 변경 전과 같음 | 다건 총세액 같음 |

## 5. 결정 필요

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q-1 | 파트 코드가 둘 이상일 때 **합계 열**(+ 다건 자산 한 열) | (a) 과세분이 있는 파트의 코드가 모두 같으면 그 코드, 다르면 빈칸 / (b) split 자산은 늘 빈칸(부표1 「합계」 칸은 코드 자리가 아니다) / (c) 산출세액이 큰 파트의 코드 | **(a)** — 겸용 선례와 같은 규칙이다. 두 파트가 같은 호인 흔한 경우(B-1·B-2)는 코드가 생기고, 다르면 틀린 코드 대신 빈칸이다. (c)는 서식 근거가 없다 |
| Q-2 | 1호(합산 누진)가 이긴 정정 분기의 파트 코드 | (a) 파트 자기 호 그대로 / (b) 전 열 1-10(§55① 누진을 적용했으므로) / (c) 전 열 빈칸 | **(a)** — 본지 작성방법 8.은 가·나 비교로 ⑩ 산출세액만 정하고 ③을 바꾸지 않는다. 겸용 엔진도 승패와 무관하게 파트 호를 싣는다 |

## 6. 미검증 레지스터

| ID | 항목 | 설계 영향 | 검증 방법 | 상태 |
|---|---|---|---|---|
| V-2 | 별지 제84호서식·부표1 작성방법의 분리 계산 자산 ③ 기재 규칙 | Q-1 선택지 | KoreanLaw MCP `get_annexes`(별지 제84호서식) | ✅ 규칙 없음(§2) — 앱 선례를 따른다 |
| V-3 ✅ | 비사업용 파트의 `nonBusinessLandShortTerm`(1-35·1-36)을 `SplitRatePart`에서 얻는 법. 후보: `rateClause`가 104-1-2/3이고 `candidateClauses`에 104-1-8이 있으면 참. 일반 경로가 같은 정의인지(`transfer-tax-rate-calc.ts:499`) | echo 필드 1개의 도출식 | 코드 읽기 + probe(배율 초과 단기 사례) | ✅ 유도하지 않는다 — 파트의 `finals[i]`가 `calcTax` 결과라 `nonBusinessLandShortTerm`이 이미 있다. `SplitRatePart`에 그 값을 그대로 싣는다(세 빌더) · anchor B-9b |
| V-4 | 엔진 주석이 인용한 예규 원문(기획재정부 재산세제과-536 · 기준-2018-법령해석재산-0098) | 없음 — 파트 = 별개 자산 모델은 엔진이 이미 쓴다. 문구에 인용하지 않는다 | KoreanLaw MCP 해석례 검색 | ⏳ 설계 무관 · 확인 필요로 남김 |
| V-5 ✅ | 다건에서 비주택 split(호가 다른 두 파트)의 자산 echo. 다건(`aggregateFiling`)은 1호 동액이어도 파트를 남기는 분기(`:654-666`, `...base`라 `rateClause` 있음)를 탄다. 그 자산의 합산 열이 지금 코드를 내는지 | B-3 다건 기대값 | 라우트 probe. 이번에 「상가 + 분리 취득」 폼은 split이 만들어지지 않아(`hasSplit=false`) 재현하지 못했다. 다건 엔진 anchor(`aggregate-split-nonhouse-parts-kept.anchor.test.ts`)의 입력을 빌린다 | ✅ 자산 echo `rateClause` = 104-1-2(건물 취득일 기준 자산 단위 호) · 합산 열 1-15. 같은 입력의 단건은 빈칸 → §9 판정 정정 |

## 7. 작업 순서 (예상 2.5~3.5시간)

1. V-3·V-5 probe → echo 도출식과 B-3 다건 기대값을 확정한다.
2. 안전망 실측: 「split 자산 ③ 빈칸」을 단언하는 기존 테스트를 찾는다.
   - `grep -rln "세율구분\|rateCode" __tests__ e2e`에서 split 관련 파일을 추린다.
   - 「③ 전 칸 1-10」으로 강제한 임시 변경으로 vitest·관련 E2E를 돌려, 깨지는 단언을 미리 확인한다.
3. anchor 먼저(`__tests__/calc/split-part-filing-rate-code.anchor.test.ts`): B-1~B-11. 현행에서 B-1~B-7이 빨간색인지 본다.
4. 엔진 echo → 신고서 함수 → 다건 echo·어댑터·합산 열.
   - verify: anchor 초록 · `npx tsc --noEmit` 0건 · `npx vitest run __tests__/tax-engine/transfer split filing multi`
5. 세액 불변 확인:
   - `phd-non-estimated-method-axis` 격자(1,332칸)
   - split 엔진 anchor 전부
   - B-11
6. 뮤테이션(각 anchor가 정확히 잡는지):
   - P-1 echo의 `rateClause` 제거 → B-1~B-5
   - P-2 `taxed` 무시 → B-2·B-4
   - P-3 합계 열 규칙을 「첫 파트 코드」로 → B-3·B-5
   - P-4 `rateClause` 우선 조건 제거 → B-8
   - P-5 엔진이 `result.rateClause`까지 채움 → B-11(다건 그룹 키)
7. E2E 1건: 3시점 단독 소유 단건 신고서의 토지·건물·합계 「세율구분」 칸이 1-10인지 본다. 셀렉터는 probe로 확정한다.

## 8. 동기화 지점

- 결과 echo만 더한다 — 입력 쪽(①~⑥ · ⑧ · ⑨~⑭)은 해당 없다.
- ⑦ 결과 표시는 신고서 ③(단건 · 다건 건별 · 다건 합산 열)뿐이다. 새 필드를 읽는 다른 곳이 없게 한다(grep으로 확인).
- 이력: 저장된 옛 결과에는 필드가 없다. 지금처럼 빈칸이다(B-10).

## 9. 구현 기록 (2026-12-21)

### 9-1. 초판 판정 정정 — V-5

초판 §3-2는 「`result.rateClause`가 있으면 종전 그대로, 없을 때만 파트 echo」라고 했다. **불완전했다.**
- 다건은 1호(합산 누진)가 이기고 자산 단위 세액과 같아도 파트를 남긴다(`transfer-tax-split-rate.ts:654-666` — 비주택 split · 배율 초과).
- 이 분기는 `...base`라 자산 단위 호(건물 취득일 기준 104-1-2)를 싣는다. 그래서 합산 열에 1-15가 찍혔다.
- 그런데 다건 세액은 그 파트(토지 104-1-1 · 건물 104-1-2)로 계산된다. 같은 입력의 단건은 빈칸이다.
- 더 근본 원인: 다건 자산 echo는 **단건 결과**(`r.result`)에서 오는데, 다건 세액의 정본은 **그룹 세액 단계의 재계산**(`transfer-tax-aggregate-group-tax.ts` `assetTaxOf` · `aggregateFiling: true`)이다. 두 판정의 분기가 다를 수 있다.

⇒ 정정:
- 신고서는 **파트 echo가 있으면 파트 규칙이 우선**이다. 없으면 종전대로 `rateClause`를 쓴다.
- 다건 자산 echo는 **그룹 세액 재계산의 파트**(`assetPartTax[i].partRateClauses`)에서 싣는다.
- 회귀 B-8(파트 판정 없는 자산 104-1-3 → 1-84)은 그대로다 — echo가 없다.

### 9-2. 변경 파일

| 파일 | 변경 |
|---|---|
| `lib/tax-engine/transfer-tax-split-part-rate-clause.ts`(신규) | `SplitPartRateClause` 타입 · `splitPartRateClauses(detail)` — 파트 판정 값을 옮겨 싣기만 한다 |
| `lib/tax-engine/transfer-tax-split-rate.ts` | `SplitRatePart.nonBusinessLandShortTerm` — 세 빌더(일반 split · 부분 비사업용 · §155⑳)가 파트 `calcTax` 값을 그대로 싣는다 |
| `lib/tax-engine/transfer-tax-normal-return.ts` | 결과에 `splitPartRateClauses` echo. `rateClause`는 그대로 |
| `lib/tax-engine/transfer-tax-aggregate-group-tax.ts` | `assetPartTax[i]`에 파트 호 echo(`assetTaxOf` 재계산) |
| `lib/tax-engine/transfer-tax-aggregate-once.ts` | 자산 echo `splitPartRateClauses` ← `assetPartTax[idx]` |
| `lib/tax-engine/types/transfer-result.types.ts` · `types/transfer-aggregate.types.ts` | 필드 선언 |
| `components/calc/results/transfer/FilingFormSplitRateCode.ts`(신규) | 파트 열·한 열 규칙 · `fillSplitRateCodeCells` · `splitPartColumnsOf` |
| `components/calc/results/transfer/FilingFormTableHelpers.ts` | ③ 블록: echo 있으면 새 함수, 없으면 종전(+3줄) |
| `components/calc/results/transfer/FilingFormTableAggregateHelpers.ts` | 자산 열: echo 있으면 한 열 규칙 |
| `components/calc/results/MultiTransferPropertyBreakdown.tsx` | 어댑터가 echo를 싣는다 |

- 새 필드를 읽는 곳은 신고서 ③(단건 · 다건 건별 · 다건 합산 열)뿐이다(grep).
- 부분 비사업용 토지(한 열)도 echo가 실리지만 두 파트 코드가 늘 달라 빈칸 그대로다(B-9).
- §155⑳ 특례의 주택분 파트가 있으면 파트 열은 비운다(범위 밖 — `splitPartColumnRateCodes` 가드).

### 9-3. 검증

- anchor `__tests__/calc/split-part-filing-rate-code.anchor.test.ts` 18건.
  - 현행에서 13건 빨강(B-8 · B-10 · B-11 초록) → 수정 후 18건 초록. B-9b는 구현 중 추가.
  - 첫 구현 뒤 B-3 다건 1건이 빨강으로 남아 V-5 정정(§9-1)을 찾았다.
- 뮤테이션 9종 — 전부 잡힌다:

| P | 무력화 | 실패 |
|---|---|---|
| P-1 | echo의 `rateClause` 제거 | 7 |
| P-2 | `taxed` 무시(늘 참) | 2(B-2 · B-4) |
| P-3 | 합계 열 = 첫 과세 파트 코드 | 5 |
| P-4 | 합산 열 `rateClause` 우선 | 1(B-3 다건) |
| P-5 | 엔진이 `result.rateClause`까지 채움 | 2(B-11) |
| P-6 | 다건 echo를 단건 결과에서 | 1(B-3 다건) |
| P-7 | 코드표에 비사업용 단기 표지 미전달 | 1(B-6) |
| P-8 | 배율 초과 파트를 토지 열에서 뺌 | 1(B-7) |
| P-9 | 엔진 파트 빌더의 비사업용 단기 표지 미전달 | 1(B-9b) |

- 세액 불변: B-11(단건 엔진 4건 · 라우트 단건·다건 3쌍 — 변경 전 probe 값)과 아래 회귀.
- 회귀:
  - `npx vitest run __tests__/tax-engine/transfer __tests__/tax-engine/transfer-tax split filing multi rate-code phd` — 1,484파일 · 19,982건 통과(3시점 환산 격자 1,332칸 포함)
  - `npx vitest run __tests__/components __tests__/print __tests__/lib/calc` — 1,524파일 · 15,417건 통과
  - `npx tsc --noEmit` 0건
- 안전망: 「세율구분」을 단언하는 기존 테스트·E2E(`grep -rln 세율구분 __tests__ e2e` 24건)는 위 회귀에 포함되며 모두 통과했다. split 자산의 빈칸을 단언한 테스트는 없었다.
- E2E `e2e/split-part-filing-rate-code.spec.ts` SPRC-E1: 3시점 환산 단독 소유 주택 + 아파트 다건.
  - 응답 자산 echo가 `land:104-1-1 · building:104-1-1`이다.
  - 화면의 「세율구분」 행 3개(합산 1 + 자산별 2)가 모두 1-10이다.
  - 통과(8.8s).
  - 수정을 빼면 실패한다(실측):
    - 다건 echo 줄을 빼면 응답 단언에서 실패한다.
    - 어댑터 줄만 빼면 화면 「세율구분 코드-」에서 실패한다.
