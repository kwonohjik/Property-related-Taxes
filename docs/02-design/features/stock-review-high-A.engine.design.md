# 주식 양도세 리뷰 high 묶음 A — 엔진 설계 (ST-01 · ST-02 · ST-14 · ST-15)

- 작성일: 2027-01-01
- 근거: `docs/review/stock-transfer-2027-01/report.md` 7절, `decisions.md`(Q-1·Q-6 권고안 — 재론하지 않는다)
- 짝 문서: `stock-review-high-A.ui.design.md`(①~⑧ 화면). 이 문서는 엔진과 ④·⑧·⑫·⑭ 계약을 적는다.
- file:line은 이 작업 폴더의 현재 파일 기준이다.

## 0. 확인 방법

- 전후 값: 폼 → normalize → 대주주 자동값 → ⑧ → ④ → route 순서의 임시 시험으로 쟀다.
- 「수정 후」 값: 소스는 고치지 않고, 수정안을 적용한 **임시 사본**을 vitest 별칭으로 바꿔 끼워 쟀다. 임시 파일은 지웠다.
- 기존 테스트: 같은 사본으로 주식 관련 테스트 468파일(5,678건)과 키움 관련 32파일을 돌렸다.
- 사본에 **넣지 않은 것**: ⑧ 변경, ①②의 필드 삭제, ④의 `isListedSmallShareholder` 삭제, single-mode refines·required-inputs의 ST-15 변경, 화면. 이 부분 때문에 깨지는 테스트는 확인 필요.
- `tsc`, 브라우저, E2E는 실행하지 않았다.

## 1. 요약

| 항목 | 수정 | 바뀌는 세액(대표값, 산출세액) |
|---|---|---|
| ST-01 | 「소액주주」 선언 대신 영 §157③ 술어로 판정 | 지분 30%: 0 → 85,000,000 / 지분 1%·시총 1억(토글 OFF): 40,000,000 → 0 |
| ST-02 | 상장 3시장의 ATS는 증권시장 거래 | 비대주주: 80,000,000 → 0. 증권거래세 1,750,000 → 1,000,000(장외 값이 남은 경우) |
| ST-14 | 휴장일 표를 공휴일표에서 도출(2020~2027) | 시료 28,700,000 → 28,154,370 |
| ST-15 | 「양도일만 거래정지」를 시점별로 계산 | 시료 53,460,000 → 29,300,000 |

## 2. ST-01 — K-OTC 중소·중견 과세 제외

### 2.1 원인

- `lib/tax-engine/stock-transfer/stock-classification.ts:281~288`(judgeExemption 2번 분기)이 사용자 선언 `isListedSmallShareholder`(285행)만 보고, 지분율·시총을 보지 않는다.
- 세율용 `isMajor`를 그대로 AND하면 안 된다. 세율용은 §167의8①2호(4% 또는 10억, 벤처 40억)이고 단서용은 §157③(4% 또는 50억)이다.

### 2.2 법령 (KoreanLaw 조회, 영 2027.1.1. 시행본)

- §94①3 나목 단서: 「대통령령으로 정하는 주권비상장법인의 대주주」에 해당하지 않는 자의 K-OTC 중소·중견 양도만 제외.
- 영 §157③: 「제167조의8제1항제2호에도 불구하고」 주주 1인 + **주권비상장법인기타주주**의 합산 비율 또는 시가총액이 ②2호(코넥스) 기준 이상. 기타주주 범위는 최대주주그룹이면 §157①1호 각 목, 아니면 직계존비속·배우자·경영지배관계.
- 기준값: 4% 또는 50억(2024.1.1.~), 10억(2018~2023). `stock-rate-tables.ts:98~105` `KONEX_MAJOR_THRESHOLDS`와 같다.
- 단서 시행: 2018.1.1. 이후 양도(법률 제15225호). 이 조건(**ST-12**)은 처음에 이 묶음에서 뺐다가 함께 넣었다 — 토글이 없어지면 2018년 전 양도가 모두 비과세가 되기 때문이다.

### 2.3 수정

`stock-classification.ts`에 전용 술어를 export한다. 화면 미리보기도 이 함수를 부른다(산식 복제 금지).

```ts
export function judgeKotcExclusionMajor(input): {
  shareRatio: number; marketCap: number;          // 판정에 쓴 값
  ratioThreshold: number; capThreshold: number; isMajor: boolean;
}
```

- 임계: `getMajorShareholderThreshold("konex", input.transferDate)`.
- 값: `max(self, combined)` + 대차·사모 가산(`computeShareRatioAugmentation`).
- **`isLargestShareholderGroup`과 무관하게 합산을 센다.** §157③은 최대주주가 아니어도 합산한다. 이 조건이 없으면 A19가 과세 제외로 남는다.
- 2번 분기: `isListedSmallShareholder` → `!judgeKotcExclusionMajor(input).isMajor`. 벤처 분기(306행, 조특법 §14①7호)는 손대지 않는다.
- echo: `appliedThreshold.kotcExclusion?`(비상장·K-OTC·중소/중견일 때만). `stock-transfer-helpers.ts:217` `buildAppliedThreshold`에서 싣는다. 과세·비과세(`stock-transfer-exempt-result.ts:171`) 두 경로가 이 함수를 쓴다.
- ST-03에 의존하지 않는다(합산을 이 술어가 직접 센다). 합산 칸이 K-OTC 맥락에서 토글 없이 보여야 하는 것은 UI 문서 1.3이다.
- §157⑨(사업연도 중 취득)는 Q-3에 따라 안내만 둔다.

### 2.4 케이스 매트릭스

공통: 비상장 K-OTC, 20,000주, 양도 500,000,000, 취득 97,500,000, 2026-05-20, 과세표준 400,000,000. 85,000,000 = 3억×20% + 1억×25%. 40,000,000 = 10%. 80,000,000 = 20%. 지방소득세는 각 10%.

| 번호 | 입력(중소기업, 다른 표시가 없으면) | 지금 토글 ON | 지금 토글 OFF | 수정 후 |
|---|---|---|---|---|
| A1 | 1% · 1억 | 0 | 40,000,000 | 0 |
| A2 | 1% · 20억 | 0 | 85,000,000 | 0 |
| A3 | 3.99% · 1억 | 0 | 40,000,000 | 0 |
| A4 | 4% · 1억 | 0 | 85,000,000 | 85,000,000 |
| A5 | 1% · 49.99999999억 | 0 | 85,000,000 | 0 |
| A6 | 1% · 50억 | 0 | 85,000,000 | 85,000,000 |
| A7 | 30% | 0 | 85,000,000 | 85,000,000 |
| A8 | 중견 30% | 0 | 85,000,000 | 85,000,000 |
| A9 | 중견 1% · 1억 | 0 | 80,000,000 | 0 |
| A10 | 최대주주그룹, 본인 2%·합산 5% | 0 | 85,000,000 | 85,000,000 |
| A11 | 본인 0, 합산 5% | 0 | 85,000,000 | 85,000,000 |
| A12 | 대기업 1% | 80,000,000 | 80,000,000 | 80,000,000 |
| A13 | 벤처 1% · 45억 | 0 | 85,000,000 | 0 |
| A14 | 벤처 1% · 60억 | 0 | 85,000,000 | 85,000,000 |
| A15 | 벤처 4% · 1억 | 0 | 85,000,000 | 85,000,000 |
| A16 | 2023-06-01, 1% · 9.9억 | 0 | 40,000,000 | 0 |
| A17 | 2023-06-01, 1% · 10억 | 0 | 85,000,000 | 85,000,000 |
| A18 | 2024-01-02, 1% · 20억 | 0 | 85,000,000 | 0 |
| A19 | 최대주주 아님, 본인 1%·합산 4.5%·1억 | 0 | 40,000,000 | 40,000,000 |
| A20 | 본인 30%, 합산 0 | 0 | 85,000,000 | 85,000,000 |
| A21 | 최대주주 아님, 본인 1%, 합산 1%·50억 | 0 | 40,000,000 | 40,000,000 |

- A19·A21은 과세 제외가 아니지만 세율 판정은 본인만 보는 현행(ST-03)이라 10%다. ST-03 적용 뒤의 세율 값은 ST-03 계획에서 정한다.
- 벤처 K-OTC 비대주주(세율용 40억 미만)가 중소·중견이 아니면 조특법 §14①7호 분기가 지금처럼 처리한다.

### 2.5 계약 (④ · ⑨~⑭)

| 지점 | 변경 |
|---|---|
| ①②③ | `form-types.ts:87`, `calc-wizard-stock-form.ts:70`, `normalize.ts:184`에서 삭제 |
| ④⑬ | `stock-transfer-tax-api.ts:127`, `stock-transfer-tax-api-facility.ts:36`, `gift-burdened-stock-transfer-api.ts:201` 전송 삭제 |
| ⑧ | K-OTC 맥락이면 합산 지분율(또는 주식수)·시가총액 필수. 0은 통과(UI 문서 1.4) |
| ⑫ | `stock-transfer-tax-schema.ts:257`을 `.optional()`(무시). **④ 삭제와 같은 커밋** — 아니면 400 |
| ⑭ | `stock-transfer-engine-input.ts:52` 삭제 |
| 타입 | `stock-transfer.types.ts:160`은 `?:` + `@deprecated 읽지 않음`. `__tests__`의 126파일이 이 이름을 쓴다 |
| ⑨⑩⑪ | 해당 없음 |

직접 API의 합산값 0과 「없음」은 구분하지 않는다(현행 필드 계약 그대로).

## 3. ST-02 — 상장 ATS 거래

### 3.1 원인

- `stock-classification.ts:265~266`: `!isKOTCTrading`이 아니면 장내 비과세에 들어가지 못한다.
- 같은 파일 469행: `isKOTCTrading`이면 `listed_off_market_non_major`.
- `securities-transaction-tax.ts:129`: 장내 칸이 숨어도 남은 `isOnMarketTransaction=false`를 읽는다.

### 3.2 법령

조특법 §104의4(조회, 2027.1.1. 시행본): 다자간매매체결회사를 통하여 거래되는 상장주식은 증권시장에서 거래되는 것으로 보아 소득세법 §94, 증권거래세법 §8, 농특세법 §5①5호를 적용한다.

### 3.3 수정 — 상장 3시장에서만

| 위치 | 지금 | 수정 |
|---|---|---|
| judgeExemption 1번 분기 | `!isKOTCTrading && isOnMarketTransaction !== false` | `(isKOTCTrading \|\| isOnMarketTransaction !== false)` |
| 분류 469행 | `isKOTCTrading \|\| isOnMarketTransaction === false` | `!isKOTCTrading && isOnMarketTransaction === false` |
| 증권거래세 129행 | `params.isOnMarketTransaction ?? true` | 상장 3시장 && isKOTCTrading이면 `true` |

- 비상장 K-OTC의 뜻은 그대로다. 461~468행 주석(「증권시장 밖 거래의 한 갈래」)도 고친다.
- 폼의 `isOnMarketTransaction`은 덮어쓰지 않는다. 특수관계인 거래가액 조정(`stock-related-party-price-scope.ts:155`)도 읽는데 §104의4 열거에 그 조문은 없다(확인 필요).
- 상장 벤처 ATS 비대주주의 비과세 사유는 `kotc_venture` → `non_major_in_market`으로 바뀐다(세액 0 그대로). 상장에서는 벤처 분기에 닿는 경로가 없어진다.
- ④·⑫·⑭ 변경 없음(새 입력 없음). `legal-codes`의 `TAX_SPECIAL_104_4_ATS`(stock.ts:344)와 검증 매니페스트 「조특법 §104의4」가 이미 있다.

### 3.4 케이스 매트릭스

공통: 지분 0.1%·1억, 양도 500,000,000, 취득 97,500,000, 2026-05-20.

| 번호 | 상황 | 지금 결정세액 / 증권거래세 | 수정 후 |
|---|---|---|---|
| B1 | 코스피 장내 | 0 / 1,000,000 | 같음 |
| B2 | 코스피 ATS | 80,000,000 / 1,000,000 | 0 / 1,000,000 |
| B3 | ATS + 숨은 장외 false | 80,000,000 / 1,750,000 | 0 / 1,000,000 |
| B4 | 코스닥 ATS | 80,000,000 / 1,000,000 | 0 / 1,000,000 |
| B5 | 코넥스 ATS | 80,000,000 / 500,000 | 0 / 500,000 |
| B6 | ATS + 벤처 | 0(kotc_venture) | 0(non_major_in_market) |
| B7 | 대주주 3% ATS | 85,000,000 / 1,000,000 | 같음 |
| B8 | 대주주 + ATS + 숨은 장외 | 85,000,000 / 1,750,000 | 85,000,000 / 1,000,000 |
| B9 | ATS OFF 장외 | 80,000,000 / 1,750,000 | 같음 |
| B10 | 비상장 K-OTC 대기업 | 80,000,000 | 같음 |

## 4. ST-14 (+ N-07) — 휴장일 표

### 4.1 원인과 대조

`lib/kiwoom/data/krx-holidays-2020-2026.ts`는 손으로 적은 목록이고 2026년에서 끝난다. 평일 행을 `PUBLIC_HOLIDAYS_KR` ∪ 5/1 ∪ 연말 마지막 평일과 전수 대조했다(주말 행 없음).

| 차이 | 날짜 | 거래소 실제(외부 자료) |
|---|---|---|
| 표에만 있음(잘못) | 2026-06-08, 2026-10-02 | 거래 — 코스피 종가 보도 |
| 표에 없음 | 2021-08-16 | 휴장 — https://news.bizwatch.co.kr/article/market/2021/08/04/0014 |
| 표에 없음 | 2025-01-27 | 휴장 — https://news.bizwatch.co.kr/article/market/2025/01/16/0023 |
| 표에 없음 | 2026-07-17 | 휴장 — https://news.bizwatch.co.kr/article/market/2026/05/20/0023 |

그 밖의 차이는 없다. 2027년 한국거래소 공식 목록은 찾지 못했다(**확인 필요**).

### 4.2 수정

파일을 `krx-holidays.ts`, 상수를 `KRX_HOLIDAYS`로 바꾸고 목록 대신 도출한다.

- 2020~2027 각 연도: `PUBLIC_HOLIDAYS_KR`의 평일 ∪ 평일 5/1 ∪ 그 해 마지막 평일. 날짜 계산은 UTC.
- `KRX_HOLIDAY_FIXTURE_RANGE`는 **{2020, 2026} 그대로** 두고 뜻을 「거래 실적과 대조한 범위」로 적는다. 2027은 표를 적용하면서 `needsMarketCalendar`(market-calendar.ts:46~49)가 true로 남아 키움 조회의 참조 달력 보정도 계속 돈다. 범위를 2027로 넓히면 이 보정이 꺼지고 MC-2·FR-1이 깨진다.
- importer: `lib/kiwoom/calendar.ts:11`, `market-calendar.ts:33`, `one-month-before-anchor-fixture-range.anchor.test.ts:24`.
- `public-holidays-kr.ts:9` 주석(「다른 달력이다 — 쓰지 않는다」)을 고친다.
- `isKrxTradingDay` 등 함수 이름·뜻은 그대로다.

2027 평일 휴장(도출값): 01-01, 02-08, 02-09, 03-01, 05-03, 05-05, 05-13, 07-19, 08-16, 09-14, 09-15, 09-16, 10-04, 10-11, 12-27, 12-31.

### 4.3 케이스 매트릭스

기산일:

| 기준일 | 지금 | 수정 후 |
|---|---|---|
| 2021-08-16 | 08-16 | 08-13 |
| 2025-01-27 | 01-27 | 01-24 |
| 2026-06-08 | 06-05 | 06-08 |
| 2026-07-17 | 07-17 | 07-16 |
| 2026-10-02 | 10-01 | 10-02 |
| 2027-01-01 | 01-01 | 2026-12-28(연말 규칙, 8절) |
| 2027-02-09 | 02-09 | 02-05 |
| 2027-03-01 | 03-01 | 02-26 |
| 2027-07-19 | 07-19 | 07-16 |

평균(그 날만 50,000, 나머지 80,000인 모의 일봉):

| 기준일 / 특이일 | 지금(일수) | 수정 후(일수) |
|---|---|---|
| 2026-06-10 / 06-08 | 80,000(20) | 78,571(21) |
| 2026-07-20 / 07-17 | 78,571(21) | 80,000(20) |
| 2026-10-07 / 10-02 | 80,000(19) | 78,500(20) |
| 2025-02-10 / 01-27 | 78,421(19) | 80,000(18) |
| 2021-09-03 / 08-16 | 78,750(24) | 80,000(23) |
| 상속·증여 2개월(평가기준일 2026-06-10, 06-08=50,000, 06-09=80,000) | 80,000(1) | 65,000(2) |

세액 시료(코스닥 대주주 10,000주, 양도 300,000,000, 2026-06-10, 취득일 평균 40,000): 양도일 평균 80,000 → 78,571. 취득가액 150,000,000 → 152,728,105, 과세표준 143,500,000 → 140,771,895, 산출세액 28,700,000 → 28,154,370(지방 2,870,000 → 2,815,430).

### 4.4 상속·증여 영향과 저장 자료

- `twoMonthSurroundingAvg`·`valuation-2month`가 같은 표를 써서 위 날짜가 구간에 든 평가의 평균과 평가기준일 보정이 바뀐다.
- 기존 anchor: 키움 관련 32파일 251건이 사본에서 모두 통과했다.
- 일자별 표의 저장 종가는 순번으로 짝지어져 있어 기산일이 바뀌면 다른 날짜 칸에 붙는다(UI 문서 3.4). **데이터 수정과 UI 정렬 수정을 같은 PR에 넣는다.**
- ④·⑨~⑭ 변경 없음.

## 5. ST-15 — 양도일만 거래정지

### 5.1 원인

`stock-acquisition-basis.ts:176`의 `tradingHaltAtTransfer` 분기가 `calcUnlistedValuation`으로 **양·취 두 시점**을 보충 평가한다. 취득일 정지 여부를 읽지 않는다. 비과세 참고 취득가(`exempt-informational-acquisition.ts:131`)도 같다.

### 5.2 법령

- 영 §165③: 「양도일ㆍ취득일 이전 1개월」로 시점마다 요건을 본다. 거래정지 제외는 코스닥·코넥스(§99①3 밖 → §99①4)에 걸린다.
- 영 §165⑤: 3항 해당 여부를 양도일 현재와 취득 당시에 따로 본다.

### 5.3 계약

새 optional boolean `tradingHaltTransferOnly`를 둔다(UI 문서 4.5의 (나)).

- 직접 API `{tradingHaltAtTransfer: true}`의 뜻(양·취 모두)은 그대로다. 저장 이력은 폼 값 `halt_transfer`라 Q-6대로 종전 의미로 읽힌다.
- 기각: 기존 두 boolean을 시점별로 다시 읽는 방식. 계산값은 같지만 직접 API의 뜻이 바뀌고, 사본 시험에서 기존 테스트 12건을 고쳐야 했다.

폼 ↔ 전송(코스닥·코넥스):

| `acquisitionStdMode` | AtTransfer | TransferOnly | AtAcquisition |
|---|---|---|---|
| `monthly_avg` | false | 없음 | false |
| `halt_acquisition` | false | 없음 | true |
| `halt_transfer`(양·취) | true | 없음 | false |
| `halt_transfer_only`(신설) | true | true | false |

| 지점 | 변경 |
|---|---|
| ①③ | 값 추가. `normalize.ts:38~43` `STD_MODES`에 빠뜨리면 조용히 `monthly_avg`가 된다. 111~117행 `acquisitionStdInputMode` 유지 조건에도 추가 |
| ④⑬ | `stock-transfer-tax-api.ts:415~416`. `TransferOnly`는 상장 시장에서만 싣는다(비상장에 남은 선택값 차단). 398~402행 증여자 환산 축소는 신설 값을 `halt_transfer`로(분자가 덮여 같다). 422·445행은 불변 |
| ⑧ | UI 문서 4.4 |
| ⑨⑫ | 스키마에 `z.boolean().optional()`(406행 옆) |
| ⑩ | `refines.ts:249~263`: 취득 평균 면제에서 `TransferOnly`를 빼 **필수**로. 새 거부: `TransferOnly`인데 `AtTransfer` 아님 / `AtAcquisition` true / 코스닥·코넥스 아님. `refines-single-mode.ts:73`(§165⑨ 대상 아님)·133·195~200(보충 입력은 `transfer`만)·315 |
| ⑭ | `stock-transfer-engine-input.ts:153~154` 옆에 매핑. 빠지면 조용히 제거된다 |
| 공용 | `stock-transfer-required-inputs.ts:63` `netAssetOnlyReasonSidesRead`에 인자 추가(양도측만). 호출처 `validate-unlisted.ts:206`, `refines-single-mode.ts:130` |
| ⑪ | 해당 없음 |

### 5.4 엔진

- 술어 하나: 상장 시장 && `tradingHaltAtTransfer` && `tradingHaltTransferOnly === true`. 취득가 분기·비과세 참고 분기·`isBookLostAtAcquisition`이 함께 쓴다.
- `stock-acquisition-basis.ts` 176행 **앞에** 분기를 둔다.
  - 분모: `calcTransferStdPriceForFaceValue(input).perShare`(§165④ 양도측 — 가중평균·80% 하한·부동산과다 반전·순자산 단독을 이미 처리).
  - 분자: `acquisitionStdPriceOverridePerShare ?? floor(acquisitionDatePriceAvg1Month)`.
  - 환산취득가 = `floor(BigInt(양도가)×분자 / 분모)`, 개산공제 base = 분자×주식수. 어느 한쪽이 0 이하면 0 + 경고.
  - `valuationDetail.method = "halt_transfer_conversion"`(타입 1212행 union), `conversionAcqStdPerShare`·`conversionTransferStd`·`acquisitionStdPriceTotal`·`netAssetFloorApplied`. 양도측 echo 헬퍼는 `haltAcquisitionValuationEcho` 옆에 둔다. `appliedRules`는 기존 「거래정지우회」.
- `exempt-informational-acquisition.ts:131` 앞에 같은 분기.
- `gift-acquisition-163-9.ts:62`: 양도일만 정지면 취득 당시 장부분실 액면가가 열리지 않게 한다.
- §165⑨·소칙 §81④: 두 시점의 평가방법이 다를 때의 적용은 **확인 필요**. 적용하지 않고, 분자=분모일 때만 확인 필요 경고를 낸다.
- `method`를 읽는 화면: `StockTransferTaxResultViewHelpers.tsx:69`, `shared/stock-valuation-basis-lines.ts:52`.

### 5.5 케이스 매트릭스

공통: 코스닥 대주주, 10,000주, 양도 300,000,000(2026-06-01), 취득 2020-01-02, 양도일 평균 25,000, 취득일 평균 10,000, 보충 입력 양도 20,000·20,000 / 취득 2,000·2,000, 1년 이상, 기본공제 2,500,000.

| 번호 | 상황 | 분자 / 분모 | 취득가액 | 개산공제 | 산출세액 |
|---|---|---|---|---|---|
| C0 | 정지 없음 | 10,000 / 25,000 | 120,000,000 | 1,000,000 | 35,300,000 |
| C1 | 취득일만 | 2,000 / 25,000 | 24,000,000 | 200,000 | 54,660,000 |
| C2 | 양·취 모두 | 2,000 / 20,000 | 30,000,000 | 200,000 | 53,460,000 (불변) |
| C3 | 양도일만 | 10,000 / 20,000 | 150,000,000 | 1,000,000 | **29,300,000** (지금 53,460,000) |
| C4 | 양도일만, 양도측 10,000·30,000(80% 하한 24,000) | 10,000 / 24,000 | 125,000,000 | 1,000,000 | **34,300,000** |
| C5 | 양도일만, 양도측 순자산 단독 30,000 | 10,000 / 30,000 | 100,000,000 | 1,000,000 | **39,300,000** |
| C6 | 양도일만, 취득일 평균 없음 | — | — | — | ⑧ 오류 · ⑫ 400 |
| C7 | 코스피에 남은 거래정지 선택 | — | — | — | ⑧ 오류, ④가 플래그 제거(35,300,000) |
| C8 | 직접 API `{AtTransfer: true}`만 | 2,000 / 20,000 | 30,000,000 | 200,000 | 53,460,000 (불변) |

## 6. 깨지는 기존 테스트

사본 시험 결과(휴장일 범위를 2026으로 둔 설계 기준) **4파일 10건**. 같은 파일들은 원본에서 통과한다.

| 파일 | 건 | 이유 | 고치는 방법 |
|---|---|---|---|
| `kotc-listed-exemption-guard.anchor.test.ts` K-1-kospi·kosdaq·konex·세액·중견 | 5 | ATS + 장외 false 시료가 이제 장내 비과세 | 감도를 유지하려면 「세율용 대주주이지만 §157③ 기준 미만」 시료로 바꾼다(코스피 1~4%, 코스닥 2~4%, 시총 50억 미만). 이때 비상장 가드를 지우면 과세 제외가 되어 잡힌다. 코넥스는 두 기준이 같아 감도 시료를 만들 수 없다 — 단순 과세 단언으로 바꾼다. 세액은 Do에서 다시 잰다 |
| 같은 파일 K-3-1 | 1 | 사유 `kotc_venture` → `non_major_in_market` | 기대값 갱신(ST-02) |
| `listed-off-market-category-merge.anchor.test.ts` LM-1-2·LM-1-3 | 2 | ATS 상장은 장내. 19,500,000 → 0 | 반전하고, 「장외 false」 경로의 카테고리 단언은 남긴다 |
| `case-9-11-other-asset.test.ts` C16-06 | 1 | 선언 false로 과세를 만들었으나 지분이 §157③ 미만 | 지분을 4% 이상으로 |
| `pre-deemed-lots-clause1.anchor.test.ts` LC1-20 | 1 | 선언 true로 비과세를 만들었으나 지분이 §157③ 대주주 | 지분·시총을 낮춘다 |

그 밖에 확인 필요:

- 폼 타입에서 필드를 지우면 `tsc` 초과 속성 오류가 날 수 있다. 후보(`StockTransferFormData`와 이 이름이 함께 있는 파일) 9개: `pr2-validate`, `stock-revised-filing-notice`, `stock-prelim-multi-period-result`, `stock-related-party-price-ui`, `wording-render/results-b`, `post-listing-display-textbook-2026`, `post-listing-halt-display-minor`, `route.required-inputs-2`, `stock-exit-tax-reentry-118-17-5`.
- 화면 문구·⑧ 변경으로 깨지는 것은 UI 문서 5.1.
- ST-14 범위를 2027로 넓히기로 바꾸면 `market-calendar` MC-2, `fixture-range` FR-1이 추가로 깨진다(사본에서 확인).

## 7. 새 anchor와 커밋 순서

Do 진입 전에 각 항목의 첫 anchor를 먼저 써서 **지금 실패**하는 것을 확인한다.

| 순서 | 커밋 묶음 | 먼저 쓸 anchor | 나머지 anchor |
|---|---|---|---|
| 1 | ST-14: 표 도출 + 저장 종가 날짜 정렬·⑧(UI) | 2026-06-10 평균 78,571 | 기산일 표, 5개 평균, 2개월 65,000, 2027 휴장일, 2020~2026 도출값이 「종전 목록 − 2 + 3」과 같음, 2027 `needsMarketCalendar` true |
| 2 | ST-02: 분류·비과세·증권거래세 + 토글 설명(UI) + K-1·LM 갱신 | B2 결정세액 0 | B3 증권거래세 1,000,000, B5, B7·B9 불변, Step3 미리보기 |
| 3 | ST-01: 술어·echo → ④⑫⑭·①②③ → 화면·⑧ (전송과 스키마는 한 커밋) | A7 85,000,000 | A1(0)·A4·A5·A6·A11·A14·A17·A19·A21, 옛 키를 보내도 결과 같음, echo 값 |
| 4 | ST-15: 타입·엔진·⑫⑭ → ④⑧ → 화면 | C3 29,300,000 | C4·C5·C6, C2·C8 불변, ③ 값 보존, 비과세 참고 취득가 |

- ST-02와 ST-01은 같은 함수를 고치므로 이 순서로 둔다.
- 법령 검증: ST-01 커밋에서 `additions-transfer-decree.ts:325` 부근 §157 항목 키워드에 ③ 문언 「주권비상장법인기타주주」를 더하고 `npm run verify:legal`을 돌린다. 커버리지는 조 단위라 새 상수는 필요 없다.
- 각 PR 전에 `npx tsc --noEmit`, 주식·키움 테스트, 브라우저 확인(UI 문서 6절).

## 8. 800줄 · 조율 · 확인 필요

### 8.1 파일 크기(현재 → 예상)

| 파일 | 줄 | 비고 |
|---|---|---|
| `legal-codes/stock.ts` | 793 | **이번에 열지 않는다**(기존 `ENFORCEMENT_DECREE_157`·`TAX_SPECIAL_104_4_ATS` 재사용). 열게 되면 먼저 분리 |
| `stock-transfer-aggregate.ts` / `stock-transfer-tax.ts` | 775 / 748 | 열지 않는다 |
| `stock-classification.ts` | 691 → 약 715 | 750 전. 분리하지 않는다 |
| `calc-wizard-stock-normalize.ts` | 731 | 거의 불변(1줄 삭제, 2줄 수정) |
| `stock-transfer-tax-api.ts` | 730 | 거의 불변. 늘어 750에 닿으면 거래정지 플래그 매핑을 분리 |
| `stock-transfer-tax-validate-step2.ts` / `step1.ts` | 640 / 627 | +15~20 |
| `stock-transfer-tax-refines.ts` | 605 | +15 |
| `stock-acquisition-basis.ts` | 450 | +40 |
| `Step2.tsx` / `MajorShareholderBlock.tsx` | 754 / 730 | UI 문서의 하위 컴포넌트 분리를 따른다 |
| `stock-transfer.types.ts` | 1,897 | 타입 전용 파일(예외) |

### 8.2 다른 묶음과의 관계

- ST-12: 이 묶음에서 함께 고쳤다(`isKotcExclusionContext`의 양도일 조건).
- ST-03: 같은 합산 입력을 세율 판정까지 넓힌다.
- ST-16·ST-17: ST-14의 일자별 표 정렬과 같은 화면이다.

### 8.3 확인 필요

1. 2027년 한국거래소 공식 휴장일.
2. **연말 규칙**: `year-end-holiday.ts`는 매년 12-29~31을 비거래일로 본다(2026-05-28 사용자 결정). 2025-12-30 코스피 종가, 2026-12-30 거래가 보도돼 실제 거래일 이틀이 평균에서 빠질 수 있다. 이번 설계는 바꾸지 않는다.
3. 양도일만 거래정지일 때 §165⑨·소칙 §81④.
4. 특수관계인 거래가액 조정에서 ATS의 취급(§104의4 열거 밖).
5. 2026-06-08·10-02 거래는 각 보도 1건.
