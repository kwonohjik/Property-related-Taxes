# 주식 양도세 리뷰 high 묶음 B — 엔진 설계 (ST-23 · ST-24 · ST-40 · ST-41)

- 작성일: 2027-01-01
- 근거: `docs/review/stock-transfer-2027-01/report.md` 7절, `decisions.md`(재론하지 않는다), `probes/V4`
- 짝 문서: `stock-review-high-B.ui.design.md`(화면). 접점은 8절에 적는다.
- file:line은 이 작업 폴더의 현재 파일(HEAD `de9a4b69f`) 기준이다.
- 이 묶음에는 법령 해석 결정이 새로 필요하지 않다. 범위 결정 2건은 10절.

## 0. 확인 방법과 법령

- 「현행」 값 중 「실측」은 폼 → normalize → ⑧ → ④ → route 임시 시험으로 쟀다(시험 파일은 지웠다). 「report」는 리뷰 보고서 값을 옮긴 것이고 다시 돌리지 않았다.
- 「수정 후」 값은 전부 손계산이다. 소스는 고치지 않았다.
- 법령(법제처 조회, 2027.1.1. 시행본)
  - 소득세법 §94① 3호(주식등)·4호(기타자산), ② 「제1항제3호 및 제4호에 모두 해당되는 경우에는 제4호를 적용한다」
  - §97의2① 대상은 「제94조제1항제1호 및 제3호에 따른 자산이나 그 밖에 대통령령으로 정하는 자산」, 영 §163의2① 「법 제94조제1항제2호가목 및 같은 항 제4호나목의 자산」
  - §97의2② 3호(적용 시 결정세액이 더 적으면 배제), 영 §163의2②(증여세 상당액 안분·한도)
  - §104②1~3호(보유기간 기산), §104①11호 가·나목
  - 영 §167의2① 1호(같은 세율 먼저) · 2호(남은 차손은 다른 세율에 비례)
  - §103② 먼저 양도한 자산의 소득금액부터 공제

---

## 1. ST-23 — §94② 기타자산에 §97의2①이 적용된다

### 1.1 원인

| 위치 | 내용 |
|---|---|
| `stock-carryover.ts:82` | `isStockCarryoverEligible`이 `marketType === "other_asset"`만 뺀다 |
| `stock-carryover.ts:174` | `hasCarryoverLot`도 같다 |
| `stock-carryover.ts:511~516` | 대상이 아닌 종목의 B 복원 조건이 `hasCarryoverLot`에 기대므로, 「기타자산」 직접 선택 분할은 매수 건이 복원되지 않고 lot 엔진이 그대로 승계한다(N-03) |

3호 시장(kospi~unlisted)에 라목 토글·다목 게이트가 붙으면 분류는 4호인데 이월과세 게이트는 `marketType`만 본다.

### 1.2 수정

1. `stock-carryover.ts`에 술어 하나를 두고 82·174행의 `marketType` 비교를 바꾼다.

```ts
/** §94② 제4호 자산은 §97의2① 대상이 아니다. 시설물이용권(4호 나목)만 영 §163의2①로 대상 */
export function isCarryoverAssetExcluded(input: StockTransferInput): boolean {
  return !isFacilityRight(input) && isSection94_4Asset(input);
}
```

`isSection94_4Asset`(`stock-deemed-acquisition-date.ts:76`)은 분류와 같은 leaf이고 parity anchor가 있다.

2. `resolveStockCarryover`의 base 단계(511행): 제외 자산이고 이월과세 선언(종목 축 원인 또는 매수 건 원인)이 있으면 `buildStockScenarioB`(종목·매수 건 모두 증여 평가액·증여일로 되돌림)를 타고 `carryoverExclusionReason: "not_eligible_asset"`(엔진 내부 필드)을 붙인다. **제외 자산이 아닌 경우의 조건은 바꾸지 않는다**(관계 부적격 매수 건은 지금처럼 `carryoverDetail`이 없다 — `carryover-97-2-lot-necessary-expense` P-9-d).
3. 결과 echo `carryoverDetail.exclusionReason?: "not_eligible_asset"`. 경고는 「§94② — 제4호(기타자산) 자산은 §97의2① 이월과세 대상이 아닙니다(영 §163의2①). 취득가액은 증여받은 날의 평가액이고 보유기간은 증여받은 날부터 셉니다.」로 갈린다.
4. `stock-transfer-tax.ts:333~361`(echo·경고)을 `stock-transfer-carryover-echo.ts`로 옮긴 뒤 고친다(748줄).

### 1.3 ④⑧⑫

UI 설계는 제외 자산에서 증여자 칸을 숨기고 ④가 `donor*` 키를 싣지 않는다. 그러면 필수 검사도 같은 커밋에서 같은 술어로 풀어야 한다.

| 지점 | 위치 | 변경 |
|---|---|---|
| ④ | `stock-transfer-tax-api.ts`(`appendCarryoverDonorBody` 호출), `-acquisition-lot.ts`, `-carryover.ts` `isDonorConversionForm` | 제외면 `donor*` 미전송. `acquisitionCause: "carryover_gift"`는 보낸다 |
| ⑧ | `validate-step1.ts:272`(매수 건), `:391~491`(종목 축), `validate-step2.ts:205` | 제외면 증여자 필수·경고 건너뜀. §163⑨ 추계 차단은 유지 |
| ⑫ | `stock-transfer-tax-refines.ts:373`(종목 축), `:493`(매수 건), `-single-mode.ts:322·330` | 같음. 판정 재료는 `refines.ts:475`의 조립을 함수로 뽑아 공유 |
| ⑨⑩⑪⑬⑭ | — | 새 입력 필드 없음 |

### 1.4 케이스 매트릭스

공통 시료: 20,000주, 2025-06-01 증여(평가 20,000원/주 = 4억), 2026-03-10 양도 50,000원/주 = 10억, 증여자 2010-01-01 취득 5,000원/주, 배우자. 기대(매매 취득과 같음): (6억 − 250만) × 42% − 3,594만 = **215,010,000**.

| # | 자산·입력 | 현행 | 수정 후 |
|---|---|---|---|
| 23-a | 비상장 + 라목, 단건 | 341,010,000 (실측) | 215,010,000 |
| 23-b | 코스피 + 라목, 분할, 증여자 5,000 | 341,010,000 (실측) | 215,010,000 |
| 23-c | 같음, 증여자 30,000 | 215,010,000 (실측, ②3호 배제) | 215,010,000, 사유 코드 |
| 23-d | 「기타자산」 분할, 증여자 5,000 | 341,010,000 (실측, 경고 0) | 215,010,000 |
| 23-e | 「기타자산」 분할, 증여자 30,000 | 133,060,000 (실측) | 215,010,000 |
| 23-f | 「기타자산」 단건 | 215,010,000 (실측) | 215,010,000, 사유 코드 |
| 23-g | 비상장 + 다목 게이트 통과 | 341,010,000 (report) | 215,010,000 |
| 23-h | 다목 게이트 미달(3호) | 209,375,000 (report, 승계) | 209,375,000 불변 |
| 23-i | 시설물이용권(4호 나목) | 승계(별도 기간) | 불변 |
| 23-j | 다종목 합산에 제외 자산 포함 | 475,385,000 (report) | 349,385,000 |

---

## 2. ST-24 — 일자별 다건에서 이월과세 자본적지출·증여세가 두 번 빠진다

### 2.1 원인

- ④는 다건 취득에서도 종목 축 원인·증여자 값을 싣는다(`effectiveSingleAcquisitionCause`가 분할 모드만 「매매」로 돌림 — `stock-acquisition-cause.ts:119`).
- `buildStockScenarioA`가 종목 축 `donorCapitalExpenditure`를 `actualExpenses`에, 증여세를 `carryoverGiftTaxExpense`에 더한다. 매수 건 몫은 `stock-transfer-expenses.ts:81~82·157~166`이 또 더한다.

### 2.2 수정

1. ④⑧(파생): `effectiveSingleAcquisitionCause`가 `isLotsModeForm`이면 「매매」. 순환 import를 피하려면 `isLotsModeForm`(`stock-transfer-section94-4-form.ts:160`)을 leaf로 옮기고 re-export한다. 호출처별 영향은 UI 설계 3.2 표.
2. 엔진(④를 거치지 않는 직접 API): `resolveStockCarryover` **진입부**에서 국내 종목이 `isSplitMode`(`stock-transfer-helpers.ts:335`)이면 **종목 축 이월과세 입력만** 떼어 낸다 — 원인 `carryover_gift` → `purchase`, `donor*`·`giftTaxAmount`·`transferredAssetValue`·`giftTaxableValue` 제거, 내부 필드 `itemCarryoverIgnoredForLots`.
   - `buildStockScenarioB`를 쓰면 안 된다(매수 건까지 되돌린다).
   - 이후 targets·scenarioA/B·base는 떼어 낸 배열을 읽는다.
   - 경고: 「매수 건이 있으면 이월과세 입력은 매수 건에서 정합니다. 1단계의 이월과세 입력은 계산에 쓰지 않았습니다.」 ⑫ 거부가 아니라 경고다(저장 이력을 400으로 막지 않는다).
   - 상속·합병 원인은 떼지 않는다(금액 이중 반영이 없다).
3. ⑫: 매수 건 입력이면 `refines.ts:373`의 원인을 「매매」로 읽고, `-single-mode.ts:322`의 증여자 매매사례 검사도 같다.

### 2.3 케이스 매트릭스

- V9: 코스닥 대주주 2,000주 × 90,000, 평가 60,000, 증여자 20,000, 자본적지출 600만, 증여세 800만, 양도 2026-04-20. (1.8억 − 4,000만 − 600만 − 800만 − 250만) × 20% = 24,700,000.
- G3: 코스피 대주주 1,000주 × 100,000, 2025-09-20 증여 70,000, 증여자 10,000, 자본적지출 200만, 증여세 300만, 과세가액 7,000만, 양도 2026-05-10. (1억 − 1,000만 − 200만 − 300만 − 250만) × 20% = 16,500,000.

| # | 입력 | 현행 | 수정 후 |
|---|---|---|---|
| 24-a | V9 단건 | 24,700,000 (report) | 불변(기준) |
| 24-b | V9 다건 1행(이월) + 1단계 이월, 매칭 3종 | 21,900,000 (report) | 24,700,000 |
| 24-c | G3 다건 1행(이월) + 1단계 이월 | 15,500,000 (실측) | 16,500,000 |
| 24-d | G3 다건 1행(이월) + 1단계 매매 | 16,500,000 (실측) | 불변 |
| 24-e | G3 이월 1,000주 + 매매 1,000주(2025-10-01, 80,000), 2,000주 양도, 1단계 이월 | 21,272,720 (실측) | 22,363,630 → ST-43까지 고친 뒤 22,159,090 → Q-24 뒤 **22,250,000** |
| 24-f | 매수 건 전부 매매 + 1단계 이월 | ②3호 배제 경고(정적 추적, 확인 필요) | 8,250,000, 「쓰지 않았습니다」 경고 |
| 24-g | 분할 모드 + 1단계 잔존 이월 | ④가 이미 「매매」 | 불변 |

24-e의 기대값은 1단계를 매매로 둔 같은 입력의 실측값과 같다. 산식: 차익 장기 9,000만 + 단기 2,000만, 필요경비 500만 → 과세표준 102,500,000, 단기 몫 floor(102,500,000 × 2/11) = 18,636,363 × 30% + 83,863,637 × 20% = 22,363,636 → 10원 절사. ST-43(기본공제는 먼저 매도한 것부터, 같은 날은 단기분부터)까지 적용하면 단기 (19,090,909 − 2,500,000) × 30% + 장기 85,909,091 × 20% = 22,159,090. 결정 Q-24(2027-01-02)부터는 증여 건의 필요경비 500만을 장기분에서만 빼므로 17,500,000 × 30% + 85,000,000 × 20% = **22,250,000**이다([설계서](stock-mixed-holding-expense.design.md)).
24-f: (1억 − 7,000만 − 250만) × 30% = 8,250,000.

---

## 3. ST-40 — 매도 뒤의 증자·감자가 이미 판 주식의 취득가액을 바꾼다

### 3.1 원인

- `stock-transfer-split-prepare.ts:52~57`이 매칭 **전에** `applyCapitalAdjustmentsToLots`로 모든 매수 건을 한꺼번에 환산한다. 매도일을 보지 않는다(`lot-capital-adjustments.ts:82`는 취득일만 비교).
- 미리보기 `lib/calc/stock-split-preview.ts:89`도 같은 순서를 복제한다.
- 단건(매수 건 없음) 경로의 자본조정은 표시 전용이라 세액 영향이 없다 — 범위 밖.

### 3.2 규칙

매도일 S의 매도를 매칭하기 **직전에**, `취득일 < 발생일 ≤ S`이고 아직 반영하지 않은 발생을 **그때 남아 있는 주식에만** 반영한다.

- 마지막 매도일 뒤의 발생은 반영하지 않는다.
- 발생일 = 매도일이면 먼저 반영한다(현행 단일 모드 ⑧이 같은 날을 허용하는 것과 같게 둔다 — 법령상 선후는 **확인 필요**).
- 취득일 ≥ 발생일, 의제배당 유형(이익잉여금 증자·자본환급 감자) 건너뛰기는 불변.

### 3.3 구현

1. `lot-capital-adjustments.ts`에 매도일 순 커서를 둔다(기존 `applyCapitalAdjustmentsToLots`는 남기고 그 위에 얹는다 — 계산식을 새로 만들지 않는다).
   - 매수 건마다 `기준 건`과 `기준 건 이후 발생 목록`을 든다.
   - 발생 반영 시, 직전 반영 뒤에 판 수량이 있으면 기준 건을 잔여분으로 다시 잡는다: `shareCount = 잔여`, 건 총액 항목(`donorCapitalExpenditure`, 가업상속 `decedentCapitalExpenditure`)은 `floor(총액 × 잔여 ÷ 기준 주식수)`. 증여세는 가액 비례라 그대로다.
   - 판 수량이 없으면 기준 건에 발생 목록을 이어 적용한다. **모든 발생이 첫 매도 전이면 결과가 지금과 원 단위까지 같다.**
   - 매도가 끼인 발생이 2회 이상이면 1주당 단가 floor가 한 번 더 걸린다(주당 1원 이내).
2. `allocateLots(…, cursor?)`
   - 선입선출: 매도일마다 커서 전진 후 소비.
   - 개별법(`lot-allocation.ts:303~383`): 지금은 배정 입력 순서로 돈다 → 매도일 순으로 처리하고 `matched` 출력은 입력 순서로 되돌린다. 배정 수량은 **매도 시점 주식수**다.
   - 이동평균(`:513~`): 잔고 항목마다 해당 매수 건의 변환(수량 비율·환산 단가)을 적용한다. 가업 lot의 분수 지분도 같은 비율.
3. `prepareSplitLots`와 미리보기는 사전 환산을 없애고 커서를 넘긴다(단일 소스).
4. 사전 작업: `matchMovingAvg`를 `lot-allocation-moving-avg.ts`로, 공용 helper를 `lot-allocation-common.ts`로 옮기는 순수 이동(650줄).
5. echo `lotCapitalAdjustmentsDetail`은 (매수 건 × 발생)당 1행: 기존 필드 유지(`beforeShares` = 발생일 잔여, `afterShares`, `baseTotalCost` = 잔여 원가) + `eventDate`. 반영이 없는 매수 건도 1행(기존 테스트 CA-ENGINE-2).

### 3.4 ⑧⑫

| 지점 | 위치 | 변경 |
|---|---|---|
| ⑧ step2 | `validate-step2.ts:605~635` | 분할에도 「발생일 > 마지막 매도일」 오류 |
| ⑫ | `stock-transfer-tax-refines.ts` 매수 건 블록(`:406~`) | 같은 오류(지금은 ⑫에 날짜 검사가 없다). 매수 건이 없는 단건 표시 전용은 그대로 |
| ⑧ step1 총수량 | `validate-step1.ts:306~310` | 자본조정이 있으면 날짜별 보유 수량 leaf로 비교 |
| ⑧ step1 C-20b | `:326~337` | 같음(매수 건별) |

뒤의 두 줄은 ST-46(S4-05)이다. 지금은 증자분까지 파는 정상 입력을 ⑧이 막는다(실측: 1,000주 매수·1:1 증자·2,000주 양도 → ⑧ 「총 매도 수량(2000)이 총 매수 수량(1000)을 초과」, route는 3,500,000). ST-40의 정상 시나리오가 여기서 막히므로 같이 고친다. 면제 조건을 더하지 않고 leaf(`lot-held-shares.ts`, ⑧·⑫·엔진 공용)로 비교하며, **자본조정이 없을 때는 종전 코드·문구 그대로**다.

### 3.5 케이스 매트릭스

새 시료 T: 비상장 비중소 대주주, a 2023-01-10 1,000주 @50,000, b 2023-06-10 1,000주 @70,000, 2026-03-02 500주 @100,000, **2026-04-15 증자 1.0**, 2026-06-01 1,000주 @60,000. 양도가액 1.1억.

| # | 입력 | 현행 | 수정 후 | 손계산(취득가액) |
|---|---|---|---|---|
| 40-a | T 선입선출 | 14,000,000 (실측) | 11,500,000 | 2,500만 + 2,500만 |
| 40-b | T 이동평균 | 12,500,000 (실측) | 9,500,000 | 500 × 60,000 + 1,000 × 30,000 |
| 40-c | T 개별법(1차→b 500, 2차→b 1,000) | 11,000,000 (실측, ⑧ C-20b 차단) | 7,500,000, ⑧ 통과 | 3,500만 + 3,500만 |
| 40-d | Q1: 1,000주 @100,000, 500 매도 @200,000 → 05-01 증자 1.0 → 500 매도 @100,000 | 19,500,000 (실측) | 14,500,000 | 7,500만 |
| 40-e | P1c: 전량 매도 뒤 증자 | 29,500,000 (report) | 19,500,000. 화면·⑫는 발생 행 삭제 요구, 엔진 직접 호출은 미반영 | |
| 40-f | V4 01a: 2,000 @50,000, 1,200 @90,000 → 증자 0.5 → 800 @70,000 | 18,966,800 (report) | 14,966,720 | 6,000만 + 800 × 33,333 |
| 40-g | V4 01b: 1,000 매도 → 감자 0.5 → 500 매도 | 0 (report) | 4,500,000 | |
| 40-h | V4 01c: 전량 매도 뒤 증자 | 22,166,800 (report) | 15,500,000 | |
| 40-i | 이월과세 매수 건: 2025-06-01 증여 1,000주 @80,000, 증여자 2015 @30,000, 500 @100,000(09-01) → 10-01 증자 1.0 → 500 @60,000(12-01) | 12,500,000 (실측) | 11,000,000 | A 취득 1,500만 + 750만, 과세표준 5,500만 × 20%. B 5,250,000이라 적용 유지 |
| 40-j | 40-i + 증여자 자본적지출 200만 | 12,300,000 (실측, 산입 100만) | 10,700,000 (산입 150만) | 100만 + 50만 |
| 40-k | 발생 전부가 첫 매도 전 | — | 불변 | 기존 anchor |
| 40-l | 증자분까지 전량 매도(2,000주 @60,000) | ⑧ 차단 / route 3,500,000 (실측) | 3,500,000, ⑧ 통과 | |
| 40-m | 매칭 부족·미래 매수 건 배정 | 경고 | 불변(ST-42·44, 다음 묶음) | |

---

## 4. ST-41 — 다종목 통산에서 혼합 종목이 세율군 하나로 취급된다

### 4.1 원인

`stock-transfer-aggregate-loss-offset.ts:74~86`이 종목당 record 1개를 만들고 세율군을 종목의 `isShortTermHolding`(1단계 취득일, `stock-transfer-tax.ts:484`)으로 정한다. 실제 세율은 매수 건별이다(`lot-allocation-tax.ts:84~`).

### 4.2 수정

1. **record를 (종목, 세율군)으로 펼친다.** 나누는 조건은 `calcSplitModeTax`의 `shortTermSplitsRate`와 같다(비중소 ∧ listed/unlisted major ∧ `lotMatchingDetail` ∧ 비과세 아님). 나머지는 지금처럼 1개.
2. 종목 소득금액 I의 분해: 단기 차익 g_s = Σ 단기 `perLotGain`(① 정산이 있으면 `settledGroupGains`), 전체 G.
   - 두 군 부호가 같으면 I_s = floor(I × g_s ÷ G), I_l = I − I_s
   - 부호가 갈리면 손실 군은 총차손 그대로, 이익 군이 필요경비를 진다(현행 단건 결과와 같음)
   - 공통 필요경비를 차익 비례로 나누는 것은 현행 방식이며 법령 근거는 **확인 필요** → 2027-01-02 결정 Q-25로 양도가액 비율이 됐다([설계서](stock-mixed-holding-expense.design.md) §10)
3. `offsetLossesCore`(`loss-offset-core.ts`)는 바꾸지 않는다. 결과를 종목 단위로 다시 묶는다.
   - `offsetIncome[종목]` = Σ `incomeAfterOffset`
   - 종목 echo(`fromSame`·`fromOther`·`givenAway`)와 그룹 `totalOffset`은 **종목이 다른 행만** 센다(종목 안 통산은 지금처럼 양도소득금액에 이미 반영)
   - `expired = after − net + crossIn − given`(0 이상). `givenAway`는 순이익 종목에도 실릴 수 있다
   - 종목 간 행이 하나도 없으면 echo를 싣지 않는다(현행과 같음)
4. 세액: **종목 간 통산에 참여한 종목만** 통산 후 군별 금액을 `calcSplitModeTax`의 `groupGains`로 넘긴다. 나머지는 지금 경로 그대로(1원 흔들림 방지). `resolveSplitRateResult`의 5번째 인자를 옵션 객체 `{ clause1Settlement?, partsAfterOffset? }`로 바꾼다 — ST-43은 이 함수 안의 공제 배분만 고치면 된다.
5. echo(UI 설계 5.4의 모양 그대로): 통산에 참여한 2군 종목에만 `lossOffsetParts[]` `{ holding, incomeBefore, fromSameGroup, fromOtherGroup, givenAway, expired, incomeAfter }`. **parts에는 종목 안 통산 행도 들어가므로 parts의 합은 종목 echo와 다를 수 있다** — 화면은 합산해 종목 값을 만들지 않는다.
6. `lossOffsetRateKey`는 불변. 기타자산은 군이 하나라 `cross-102-2`·§104⑤ 경로에 영향이 없다.
7. `stock-transfer-aggregate.ts`(775줄)는 먼저 `processItem`(394행~)을 `stock-transfer-aggregate-item.ts`로 옮긴다(순수 이동).

④⑧⑨~⑭ 변경 없음.

### 4.3 케이스 매트릭스

| # | 입력 | 현행 | 수정 후 | 손계산 |
|---|---|---|---|---|
| 41-a | P4a: A 분할(장기 1,000·단기 1,000 각 @100,000 → 2,000 @200,000) + B 단기 차손 1억 | 24,375,000 (실측) | 19,500,000 | (1억 − 250만) × 20% |
| 41-b | 03b: 병(장기 +8,000만·단기 −6,000만) + 정(단기 +6,000만) | 21,250,000 (실측) | 15,500,000 | (8,000만 − 250만) × 20% |
| 41-c | 06m: I(개별법, 단기 건만 +8,000만) + L 장기 −6,000만 + G 장기 +8,000만 | 24,250,000 (실측) | 27,250,000 | (8,000만 − 250만) × 30% + 2,000만 × 20% |
| 41-d | 03a: 갑(단·장 각 +8,000만) + 을 단기 −6,000만 | 24,375,000 (실측) | **21,450,000** (ST-43까지 21,250,000) | 1,950만 × 30% + 7,800만 × 20% |
| 41-e | 혼합 종목 1건만 / 병 단독 | 3,500,000 (실측) | 불변 | |
| 41-f | 중소기업·비대주주·기타자산·국외 | | 불변(record 1개) | |
| 41-g | 비과세 종목 포함 | | 불변(제외) | |
| 41-h | 두 종목이 서로 주고받음(A 단기+·장기−, B 단기−·장기+) | 확인 필요 | 통산 0, 두 종목 모두 `given`·`from` 동시 | |

---

## 5. 커밋 순서

같은 PR이면 중간 상태는 배포되지 않는다. 각 커밋은 자기 anchor로 독립 확인한다.

| # | 커밋 | 담당 |
|---|---|---|
| 0 | 순수 이동 3건: carryover echo, moving-avg·공용 helper, aggregate `processItem` | 엔진 |
| 1 | ST-23: 술어·복원·echo + ④⑧⑫ (한 커밋) → 안내·결과 문구 | 엔진 → UI |
| 2 | ST-24: 진입부 분리·⑫ + 파생 규칙 ④⑧ → ST-25 첫 행 이관 | 엔진 → UI |
| 3 | ST-40 + ST-46: 커서·leaf·매칭 3종·미리보기·⑧⑫ → 카드·안내 | 엔진 → UI |
| 4 | ST-41: 통산 record·세액·echo → 요약 카드·라벨 | 엔진 → UI |

### 다음 묶음에서 같은 함수를 다시 뜯지 않기 위한 조건

| 다음 항목 | 이번에 해 둘 것 |
|---|---|
| ST-44·ST-42·ST-45 | 커밋 3의 보유 수량 leaf를 ⑧ step1·step2·⑫의 면제 분기가 그대로 부르게 설계. 엔진 매칭 부족 → 오류는 ST-42·44에서 |
| ST-43(+N-12) | `resolveSplitRateResult`의 옵션 객체, (종목, 세율군) record. N-12(공제 순서를 매도 건 단위로)는 `allocationOrder`까지 바꾸므로 별도 커밋 |
| ST-28(Q-9) | `buildStockScenarioB`의 매수 건 복원을 건 단위 함수(`restoreLotToGift`)로 뽑는다. 대상 여부는 `isCarryoverAssetExcluded` 한 곳. 조합 대상을 (종목, 매수 건)으로 넓히는 것은 커밋 3의 잔여분 재기준 뒤라야 자본적지출 분모가 확정된다 |
| ST-30(Q-11) | ④ 다건의 합성 양도 건을 건드리므로 이 묶음 뒤 |

---

## 6. 기존 테스트 영향 (정적 확인 — 실행하지 않음)

| 파일 | 영향 |
|---|---|
| `__tests__/calc/stock-family-business-lots-wiring.anchor.test.ts` A-7 | 깨짐 — 다건에서 `stockFbBlockedReason`이 null(커밋 2) |
| `__tests__/components/stock-family-business-card.anchor.test.tsx` K-1-5, `…-lots-card` | 깨짐 — 다건에서 단건 가업상속 카드가 사라짐(UI 설계 6.2) |
| `split-capital-adjustments-a2`, `capital-adjustments-integer-ratio`, `lot-axis-carryover-matching` LOT-CA, `fb-97-2-4-stock-lots` L-e | 유지 예상 — 발생이 모두 첫 매도 전. 파일 머리 주석의 함수 이름 설명만 확인 |
| `carryover-97-2-lots-regression` R-3, `stock-carryover-97-2-wiring` W-5, `carryover-97-2-lot-necessary-expense` P-9-d | 유지 예상 — 제외 자산이 아닌 조건과 종전 문구를 바꾸지 않음 |
| `stock-split-lots-defaults` SP-1 | 유지 예상 — 미리보기와 엔진이 같은 커서 |
| 다종목 anchor(`aggregate-exempt-split-deduction`, `loss-offset-102-2`) | 유지 예상 — 혼합 분할 종목 + 타 종목 차손 조합은 찾지 못함 |

## 7. 새 anchor (Do 진입 전 23-a·24-c·40-a·41-a를 먼저 실패시킨다)

| 파일(`__tests__/tax-engine/stock-transfer/`) | 케이스 |
|---|---|
| `carryover-94-2-excluded.anchor.test.ts` | 23-a·b·d·e·f·g·h·j, ⑫ donor 키 없음 통과 |
| `carryover-lots-no-item-axis.anchor.test.ts` | 24-b(3종)·c·e·f, 직접 API 경고, 「단건 = 다건」 |
| `lot-capital-timeline.anchor.test.ts` | 40-a~d·f~j·l, echo 행, 미리보기 = 엔진, ⑧↔⑫ 같은 판정(e) |
| `loss-offset-102-2-lot-rate-groups.anchor.test.ts` | 41-a~e·h, `lossOffsetParts` 항등식, 18행·18-1행 합 |

실행: `npx vitest run <파일> --maxWorkers=2`, 한 번에 한 프로세스. PR 전 `__tests__/tax-engine/stock-transfer/`와 `__tests__/calc/`의 주식 파일.

## 8. UI 설계와의 접점

| UI 절 | 엔진 답 |
|---|---|
| 2.4 사유 코드 | `exclusionReason: "not_eligible_asset"` 채택 |
| 2.6 `assertTaxedGiftBeforeCarryoverReset` | 종목 축 원인만 본다. 지금도 대상이 아닌 `carryover_gift`는 B를 타므로 동작이 같다 |
| 2.7·8절 보유기간 | 제외 자산은 증여일 기산(§104②2호는 §97의2① 해당 자산만) |
| 3.5 | 2.2의 2 |
| 4.4 ⑧ 수량 검사 | 이번에는 step1 총수량·C-20b만 leaf로 교체. step2·⑫의 면제 분기 교체(ST-44)는 다음 묶음. **UI 설계는 이번에 전부 교체로 적혀 있어 맞춰야 한다** |
| 4.5 ⑫ 마지막 매도 뒤 발생 | 채택(3.4) |
| 5.3 18-1행 「코드 변경 없음」 | **변경 필요.** `StockFilingFormTableHelpers.ts:329~335`의 `offsetCell`은 흡수액이 있으면 내보낸 금액을 버린다. 41-h처럼 한 종목이 주고받으면 가로 합이 어긋난다 → `given − absorbed`(778줄 파일이라 먼저 분리) |
| 8절 혼합 종목 `appliedRate` | 0(`resolveSplitRateResult`의 혼합 규약) |

## 9. 파일 크기

| 파일 | 현재 | 조치 |
|---|---|---|
| `stock-transfer-aggregate.ts` | 775 | 먼저 분리(커밋 0) |
| `stock-transfer-tax.ts` | 748 | echo 블록 분리(커밋 0) |
| `lot-allocation.ts` | 650 | 이동평균·helper 분리 후 배선 |
| `stock-transfer-tax-api.ts` | 730 | 추가분 작음. 750에 닿으면 이월과세 전송을 `-carryover.ts`로 |
| `validate-step2`·`step1`·`refines` | 640·627·605 | +10~30 |
| `stock-carryover.ts` / `lot-capital-adjustments.ts` | 548 / 184 | +60 / +120 |
| `StockFilingFormTableHelpers.ts`·`Step2.tsx` | 778·754 | UI 담당 분리 |
| `types/stock-transfer.types.ts` | 1897 | 타입 전용 예외 |

## 10. 결정이 필요한 범위 · 확인 필요

범위 결정
1. ST-43(+N-12)을 이번 PR에 넣을지. 새 법령 결정은 필요 없다. 안 넣으면 41-d는 21,450,000으로 고정하고 주석을 남긴다.
2. ST-25(일자별 다건 전환 시 1단계 값 이관)를 같은 PR에 넣을지. 넣지 않으면 ST-24 뒤에는 1단계 입력이 경고만 남기고 빠진다. UI 설계는 넣는 안이다(엔진 변경 없음).

확인 필요
- 발생일 = 매도일의 선후(3.2).
- 공통 필요경비·증여세를 단기·장기에 차익 비례로 나누는 근거(4.2). → 증여세는 Q-24, 공통 필요경비는 Q-25로 바꿨다.
- 「report」 표시 수치(23-g·h·j, 24-a·b, 40-e~h)는 다시 돌리지 않았다.
- 6절은 실행 결과가 아니다. `tsc`·브라우저·E2E도 실행하지 않았다.
