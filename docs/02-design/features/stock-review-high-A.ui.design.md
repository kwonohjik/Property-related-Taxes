# 주식 양도세 리뷰 high 묶음 A — UI 설계 (ST-01 · ST-02 · ST-14 · ST-15)

- 작성일: 2027-01-01
- 근거: `docs/review/stock-transfer-2027-01/report.md` 7절, `decisions.md`(Q-1 권고안, Q-6 권고안 — 재론하지 않는다)
- 짝 문서: 엔진 설계 `stock-review-high-A.engine.design.md`(엔진 담당 작성). 이 문서는 UI(①~⑧)와 엔진에 요청할 접점만 적는다.
- file:line은 이 작업 폴더의 현재 파일 기준이다. 리뷰 기준 커밋 60685ebee 이후 주식 관련 소스는 바뀌지 않았다(`git diff --stat` 결과 없음).
- 확인하지 못한 것은 「확인 필요」로 적었다. 브라우저·E2E·기존 테스트는 이번에 실행하지 않았다.

## 0. 요약

| 항목 | 화면에서 바뀌는 것 | 폼 새 값 | 사이드바 | 신고서 |
|---|---|---|---|---|
| ST-01 | 「소액주주」 토글 삭제, K-OTC일 때 합산 지분율·시가총액 입력, 결과에 §157③ 판정 표시 | 없음(1개 삭제) | 변경 없음 | 변경 없음 |
| ST-02 | 상장 ATS 토글의 설명·법령 배지 교체, 벤처 안내 카드 삭제 | 없음 | 변경 없음 | 변경 없음 |
| ST-14 | 일자별 표의 잠금 칸·기산일 안내가 바뀜, 저장된 종가를 날짜로 맞춤 | 없음 | 변경 없음 | 변경 없음 |
| ST-15 | 산정 방식 라디오에 「양도일만 거래정지」 추가 | `acquisitionStdMode` 값 1개 | 변경 없음 | 12-1·12-2 값이 echo로 따라옴 |

사이드바가 바뀌지 않는 근거: `components/calc/stock-transfer/StockSidebar.tsx`는 결과 객체의 금액과 `isExempt`(284행 부근)를 읽을 뿐이고, 위 네 항목이 더하는 입력 금액 항목이 없다.

---

## 1. ST-01 — K-OTC 과세 제외와 대주주 판정

### 1.1 법령 (KoreanLaw 직접 조회 — 영 2027.1.1. 시행본)

- 영 §157③: 비상장 K-OTC 단서의 대주주는 §167의8①2호와 별개다. 직전 사업연도 종료일 현재 주주 1인 + 주권비상장법인기타주주의 **합산** 지분율 또는 시가총액이 §157②2호 기준(4%, 50억) 이상인 경우다.
- 기타주주 범위: 최대주주그룹이면 §157①1호 각 목, 아니면 직계존비속·배우자·국기법령 §1의2③1호.
- 영 §157④2호: 비상장 시가총액의 시가는 §165④ 평가액.
- 영 §157⑨: 사업연도 중 취득으로 지분율 기준에 이르면 취득일 이후 대주주(비율만).
- 2018~2022년 양도분에 적용되던 §157③ 문언과 기준값은 **확인 필요**. UI는 4%·50억을 하드코딩하지 않고 엔진 술어를 import한다.

### 1.2 사용자 시나리오

| 번호 | 상황 | 화면 동작 | 기대 결과 |
|---|---|---|---|
| A1 | 비상장·K-OTC·중소, 합산 30% | 토글 없음, 합산 입력 | 과세. 판정 「§157③ 대주주」 |
| A2 | 합산 1%, 합산 시총 1억 | 같음 | 과세 제외 |
| A3 | 합산 1%, 합산 시총 20억 | 같음 | 과세 제외(세율용 10억 기준과 다름) |
| A4 | 본인 1%, 직계 합산 4.5%, 최대주주 아님 | 최대주주 토글 OFF 상태에서 합산 입력 | 과세. 세율 판정은 별개 |
| A5 | 합산 칸 공란 | ⑧ 오류 | 계산 차단 |
| A6 | 합산 지분율 0, 시총 0 입력 | 통과 | 과세 제외(0은 입력값) |

### 1.3 ⑤ 화면

1. `components/calc/stock-transfer/CompanyTypeBlock.tsx`
   - 119~130행 「소액주주 (대주주 아님)」 토글 삭제, Props의 `isListedSmallShareholder`(22행) 삭제.
   - 비상장 K-OTC 토글 설명: 「§94①3 나목 단서 — 중소·중견기업 주식은 영 §157③ 대주주가 아니면 과세하지 않습니다. 아래 대주주 판정에서 합산 지분율·시가총액을 입력합니다」. 설명은 「§94」로 시작해야 E2E 접근 이름 정규식 `/K-OTC 거래 §94/`가 유지된다.
   - 벤처기업 토글 설명의 「K-OTC 거래 벤처기업 소액주주 비과세」는 조특법 §14①7호 이야기라 바꾸지 않는다.
2. `components/calc/stock-transfer/MajorShareholderBlock.tsx` (730행)
   - 표시 조건(K-OTC 판정 맥락): `marketType === "unlisted" && isKOTCTrading && (isSmallMediumEnterprise || isMidsizeEnterprise)`. 이 술어는 `lib/calc`에 두고 ⑤·⑧이 함께 쓴다.
   - 기존 합산 입력(직접/주식수 라디오, 합산 지분율, 합산 시가총액 — 「최대주주그룹」 ToggleCard 안)을 하위 컴포넌트 `CombinedShareInputs.tsx`로 떼어낸다. 최대주주 토글 ON이면 지금 자리, OFF이면서 K-OTC 맥락이면 토글 밖 `ToneCard`(violet, 제목 「K-OTC 과세 제외 판정 (영 §157③)」)에 **한 곳만** 렌더한다.
   - 같은 폼 필드(`combinedShareRatio`·`combinedOwnedShares`·`combinedMarketCap`)를 쓴다. 세율용 판정은 지금처럼 토글 ON일 때만 합산을 센다(`major-sync.ts` 불변).
   - OFF 맥락 라벨: 「본인+직계존비속·배우자·경영지배관계 합산 지분율」. 안내: 「최대주주그룹이면 위 토글을 켜세요. 합산할 사람이 없으면 본인 값을 입력합니다」.
   - 지분율 힌트: 「직전 사업연도 종료일 현재. 사업연도 중 취득으로 기준에 이르렀다면 취득일 이후 양도분은 취득 후 비율을 입력합니다 (영 §157⑨)」(Q-3의 문구 방향과 같다).
   - 시가총액 힌트: 「직전 사업연도 종료일 현재 §165④ 평가액 × 보유주식 수 (영 §157④2호)」.
   - 두 값이 모두 입력되면 판정 미리보기(useMemo, 엔진 술어 import). store에 쓰지 않는다.
3. 결과 — `StockMajorShareholderResultCard.tsx`
   - 엔진 echo가 있으면 한 줄 추가: 「K-OTC 과세 제외 판정 (영 §157③): 합산 지분율 a% (기준 b%) · 합산 시가총액 c (기준 d) → 대주주 아님 / 대주주이므로 과세 제외 미적용」.
   - 이때 기존 「판정:」 라벨은 「세율 판정:」으로 바꾼다. 그러지 않으면 「시총 기준 10억 · 합산 20억 · 비대주주」가 모순으로 읽힌다.
   - 카드는 과세 결과(`StockTransferTaxResultView`)와 비과세 결과(`StockTransferExemptResult`) 양쪽에 이미 들어 있다.
4. 비과세 라벨(`StockTransferExemptResult.tsx:70` 부근), 신고서 분류 라벨, 사이드바: 변경 없음.

### 1.4 ①~④, ⑧

| 지점 | 내용 |
|---|---|
| ① | `calc-wizard-stock-form-types.ts:87` `isListedSmallShareholder` 삭제 |
| ② | `calc-wizard-stock-form.ts:70` 삭제 |
| ③ | `calc-wizard-stock-normalize.ts:184` 삭제. 저장값의 남은 키는 normalize가 결과 객체에 옮기지 않아 버려진다 |
| ④ | `stock-transfer-tax-api.ts:127`, `stock-transfer-tax-api-facility.ts:36`, `gift-burdened-stock-transfer-api.ts:201`에서 전송 삭제. 합산 값 전송(117~118행 부근)은 불변 |
| ⑧ | `stock-transfer-tax-validate-step1.ts`: K-OTC 맥락이면 합산 지분율(직접 모드) 또는 합산 주식수(주식수 모드)와 합산 시가총액 필수. 「0」은 통과, 공란만 오류. 370행의 `isLargestShareholderGroup && combinedMode === "shares"` 조건에 K-OTC 맥락을 OR로 더한다 |

⑧ 문구: 「K-OTC 과세 제외 판정에 합산 지분율(시가총액)이 필요합니다 (영 §157③). 합산할 사람이 없으면 본인 값을 입력하세요」.

### 1.5 엔진에 요청 (⑨~⑭)

- `stock-transfer-tax-schema.ts:257`의 `isListedSmallShareholder: z.boolean()`은 **필수**다. ④가 전송을 끊는 같은 PR에서 optional(무시)로 바꾸지 않으면 400이 난다. `stock-transfer-engine-input.ts:52`도 같이 본다.
- 엔진 입력 타입의 필드는 optional·deprecated로 남기는 편이 낫다. `__tests__`에서 이 이름이 든 파일이 126개다.
- §157③ 술어는 export(④⑤ 미리보기가 import). 합산만이 아니라 **본인 또는 합산** 어느 쪽이 기준 이상이면 대주주로 본다.
- 결과 echo(이름은 엔진 설계에서 확정): `{ combinedRatio, combinedMarketCap, ratioThreshold, capThreshold, isMajor }` — 과세·비과세 결과 모두.
- ④는 공란 합산값을 0으로 보낸다(117행). 직접 API는 공란과 0을 구분하지 못한다. 서버 쪽 처리는 엔진 설계에서 정한다.

### 1.6 저장 호환

- 세션: 위 ③으로 충분하다. K-OTC 맥락인데 합산이 비어 있으면 ⑧이 1단계에서 안내한다.
- 이력: 저장된 결과는 스냅샷이라 그대로다. 「다시 계산」·합산 재계산은 normalize를 거치고, `validateFilingItems`가 종목별로 `validateAllSteps`를 돌리므로 합산이 빈 종목은 순번·종목명으로 막힌다. 토글만으로 세액 0이던 대주주 건은 다시 계산하면 과세된다(의도한 변경).

---

## 2. ST-02 — 상장 ATS 거래

### 2.1 법령

조특법 §104의4(직접 조회, 2027.1.1. 시행본): 다자간매매체결회사를 통하여 거래되는 상장주식은 증권시장에서 거래되는 것으로 보아 소득세법 §94, 증권거래세법 §8, 농특세법 §5①5호를 적용한다.

### 2.2 시나리오

| 번호 | 상황 | 기대 |
|---|---|---|
| B1 | 코스피 비대주주, ATS ON | 비과세. 사유 「장내거래 비대주주」. 증권거래세는 장내 세율 |
| B2 | 장내 토글 OFF 뒤 ATS ON(숨은 false) | B1과 같음 |
| B3 | 대주주, ATS ON | 과세(대주주). 증권거래세 장내 세율 |
| B4 | 비상장 K-OTC | 변경 없음 |

### 2.3 ⑤ 화면 — `CompanyTypeBlock.tsx`

- 상장 토글 설명: 「조특법 §104의4 — 다자간매매체결회사에서 거래한 상장주식은 증권시장에서 거래한 것으로 봅니다」.
- 상장 법령 배지: 「조특법§14①7호」 → 「조특법§104의4」. 법령 문자열은 `legal-codes` 상수를 쓰고 `lib/legal-verification/manifest`에 등록한다.
- 108~117행 amber 안내(벤처기업이면 켜라) 삭제. 수정 뒤에는 벤처 여부와 무관하게 이 토글이 비과세 결과를 바꾸지 않는다.
- 토글은 남긴다. ON이면 장내 칸이 숨고(`TradingVenueBlock.tsx:41~50`) 남아 있던 장외 값이 계산에 쓰이지 않는다.
- `TradingVenueBlock`·Step3·사이드바·신고서: 변경 없음.

### 2.4 ①~④, ⑧

변경 없음. 근거: 새 입력이 없다. ④에서 `isOnMarketTransaction`을 true로 덮어쓰지 않는다 — 이 값은 특수관계인 거래가액 조정 범위(`stock-related-party-price-scope.ts:155`)도 읽는데, §104의4의 열거에는 §96③·상증법 §35가 없다.

### 2.5 엔진에 요청

- 「상장 3시장 && isKOTCTrading이면 장내」를 분류(`stock-classification.ts:469`)·비과세(265행)·증권거래세(`securities-transaction-tax.ts:128~160`)에 적용한다. Step3 미리보기(`Step3.tsx:191~214`)가 증권거래세 함수를 그대로 부르므로 **규칙은 함수 안에** 있어야 화면과 결과가 같다.
- 상장 ATS의 비과세 사유는 `non_major_in_market`이어야 한다. `kotc_venture`로 남으면 결과에 「K-OTC 벤처기업」이 상장 종목에 표시되므로 UI가 시장별 라벨을 따로 둬야 한다.
- 특수관계인 거래가액 조정에서 ATS를 증권시장으로 볼지는 이번 범위 밖이다(확인 필요).

### 2.6 저장 호환

폼 값은 그대로다. 이력 「다시 계산」에서 비대주주 ATS 건은 비과세로 바뀐다. 저장된 결과 스냅샷은 그대로다.

---

## 3. ST-14 (+ N-07) — 휴장일 표

### 3.1 대조 결과

`KRX_HOLIDAYS_2020_2026`의 평일 목록을 `PUBLIC_HOLIDAYS_KR` + 노동절(5/1) + 연말 휴장과 프로그램으로 대조했다.

| 연도 | 차이 |
|---|---|
| 2020·2022·2023·2024 | 없음 |
| 2021 | 08-16 누락 |
| 2025 | 01-27 누락 |
| 2026 | 06-08·10-02 잘못 들어감, 07-17 누락 |

보고서의 5건과 같고 추가 오류는 없다(주말 항목도 없음). 이 대조는 두 표 밖의 임시휴장은 잡지 못한다.

외부 확인:

| 날짜 | 결과 | 출처 |
|---|---|---|
| 2021-08-16 | 휴장 | https://news.bizwatch.co.kr/article/market/2021/08/04/0014 |
| 2025-01-27 | 휴장 | https://news.bizwatch.co.kr/article/market/2025/01/16/0023 |
| 2026-07-17 | 휴장 | bizwatch 2026/05/20/0023 등 검색 결과 |
| 2026-06-08 | 거래 | 종가 7,484.41 보도(출처 1건) |
| 2026-10-02 | 거래 | 종가 7,003.74 보도(출처 1건) |
| 2027년 목록 | **확인 필요** | 한국거래소 공식 공지를 찾지 못함 |

2027년 평일 휴장 예상(공휴일표 + 연말 규칙, 확정 아님): 01-01, 02-08, 02-09, 03-01, 05-03, 05-05, 05-13, 07-19, 08-16, 09-14, 09-15, 09-16, 10-04, 10-11, 12-27, 12-31.

### 3.2 데이터 수정 (담당은 엔진 설계와 조율)

`lib/kiwoom/data`는 주식·상속·증여가 함께 쓴다. UI 쪽 요구는 `isKrxHolidayInFixture`·`isKrxTradingDay`·`nonTradingLabel`의 이름과 의미를 유지해 달라는 것뿐이다. 범위를 2027까지 넓히면 `needsMarketCalendar(2027)`이 false가 되어 참조 종목 일봉 보정이 꺼진다는 점을 같이 정해야 한다.

### 3.3 영향 받는 화면

| 화면 | 영향 |
|---|---|
| `Pre1MonthClosingPriceTable` (양도·취득 1개월) | 06-08·10-02 입력 가능, 07-17 등 잠금, 기산일 안내 변화 |
| `PostListingClosingPriceTable` | 휴장일 잠금이 없어 변화 없음 |
| `PostListingValuationCard.tsx:55~62` 상장일 안내 | 새 휴장일이 안내됨 |
| `MajorShareholderBlock.tsx:284` 부근 사업연도 말 안내 | 새 휴장일이 안내됨 |
| 키움 라우트 transfer-1month·daily-close·post-listing-1month | 평균에 드는 날과 기산일 변화 |
| 상속·증여 2개월 평균(valuation-2month) | 같은 날짜의 포함·제외와 기산일 변화. 전용 컴포넌트 변경 없음(휴장일 함수를 import하는 화면은 주식 양도세 컴포넌트뿐) |

### 3.4 저장된 일자별 종가 — 새로 생기는 문제

일자별 표의 칸은 `displayDates`와 **순번**으로 짝지어진다. 기산일이 바뀌면 저장된 종가가 다른 날짜 칸에 붙는다.

실측(임시 시험, 휴장일 Set만 바꿔 렌더): 양도일 2026-07-17, 구간 06-17~07-17로 저장한 종가가, 수정 뒤에는 07-17 값이 07-16 칸에, 07-16 값이 07-15 칸에 표시된다.

| 기준일 | 지금 기산일 | 수정 뒤 |
|---|---|---|
| 2021-08-16 | 08-16 | 08-13 |
| 2025-01-27 | 01-27 | 01-24 |
| 2026-06-08 | 06-05 | 06-08 |
| 2026-07-17 | 07-17 | 07-16 |
| 2026-10-02·10-03 | 10-01 | 10-02 |
| 2027-02-09 | 02-09 | 02-05 |

2027-01-01을 표에 넣으면 연말 규칙 때문에 기산일이 2026-12-28이 된다(`calendar.ts` `resolveValuationAnchor`).

### 3.5 ⑤·⑧ 설계

1. 순수 함수 `alignClosingsByDate(storedDates, closings, displayDates)`를 `lib/calc`에 둔다. `storedDates`가 비면 지금처럼 순번, 있으면 날짜로 맞춘다. 표의 렌더·미리보기·`handleCloseChange`가 이 결과를 쓴다. useEffect로 store를 고치지 않는다.
2. 저장 구간(첫날·끝날)이 현재 구간과 다르면 표 위에 안내와 「현재 구간으로 평균 다시 계산」 버튼을 둔다. 버튼은 `handleCloseChange`와 같은 patch를 한 번 보낸다.
3. ⑧: 일자별 모드에서 저장 구간이 다르면 **오류**(화면 평균과 전송 평균이 갈린다). 직접 입력 모드에서 저장 날짜가 있고 구간이 다르면 **경고**(사용자가 평균을 손으로 고쳤을 수 있다). 문구: 「휴장일 기준이 바뀌어 1개월 구간이 달라졌습니다. 종가를 다시 조회하거나 확인해 평균을 갱신하세요」.
4. 한계: 06-08·10-02가 구간 안에만 있는 건은 기산일이 같아 위 검사에 걸리지 않는다. 이전 키움 조회가 그 날을 비워 두었으므로 저장 평균은 다시 조회해야 바뀐다. 일자별 표의 미리보기에 「종가가 빈 거래일 N일」을 표시해 알린다(차단하지 않음).

①~④ 변경 없음: 폼 구조와 전송 값이 같다.

### 3.6 저장 호환

세션·이력의 키는 그대로다. 저장된 결과는 스냅샷이라 바뀌지 않는다. 상속·증여 이력도 저장된 평균은 그대로이고 재조회 때 달라진다.

---

## 4. ST-15 — 양도일만 거래정지 (Q-6: 시점별 판정)

### 4.1 법령 (직접 조회)

영 §165③은 「양도일ㆍ취득일 이전 1개월」로 요건을 두고, §165⑤는 §3항 주식 여부를 양도일 현재와 취득 당시에 따로 본다.

### 4.2 상태 표현

지금 라디오에는 「양도일 해당 × 취득일 정상」 칸만 없다. 값 하나를 더한다.

| 값 | 라벨 | 양도 당시(분모) | 취득 당시(분자) |
|---|---|---|---|
| `monthly_avg` | 취득일 이전 1개월 종가평균 | 1개월 평균 | 1개월 평균 |
| `halt_acquisition` | 취득일 거래정지·관리종목 → 보충 평가 | 1개월 평균 | 보충 평가 |
| `post_listing` | 취득 후 상장 → … | 1개월 평균 | §165⑤ |
| `halt_transfer_only` (신설) | 양도일만 거래정지·관리종목 → 양도 당시만 보충 평가 | 보충 평가 | 1개월 평균 |
| `halt_transfer` | 양도일 거래정지·관리종목 (취득일도 해당) → 양·취 모두 보충 평가 | 보충 평가 | 보충 평가 |

- `halt_transfer`의 의미가 그대로라 저장된 세션·이력은 마이그레이션 없이 「양·취 모두」로 읽힌다(Q-6).
- 라벨은 E2E 정규식 `/양도일 거래정지/`가 `halt_transfer` 하나만 잡도록 지었다(신설 라벨은 「양도일만 거래정지」).
- `halt_transfer` 설명: 「취득일 이전 1개월도 거래정지·관리종목이거나, 취득 당시 비상장이었던 경우」. 비상장 취득의 분류는 엔진 설계에서 확인한다.
- 신설 옵션도 코스피에서는 `disabled`(같은 `TRADING_HALT_MARKET_SCOPE_MESSAGE`).

### 4.3 ⑤ 화면

- `AcquisitionStdModeRadio.tsx`: 옵션 추가, 82행 라벨·설명 수정, 머리말 주석의 「표현력 손실이 없다」 전제 수정.
- `Step2.tsx` 신설 값의 순서(계산 순서: 분모 → 분자): `TransferStdPriceSection` 안내 → 라디오 → 「양도 당시 기준시가 — 비상장 보충 평가」(`<EstimatedUnlistedBlock transferSideOnly />`) → 기존 취득일 1개월 평균 카드(직접/일자별, 키움 조회). 572행 조건을 `monthly_avg || halt_transfer_only`로.
  - `transferSideOnly`는 간이 입력만 연다(결산서 full·장부분실·§165⑨ 토글 숨김). 새 값이라 기존 입력이 사라지는 사용자는 없다.
  - Step2는 754행이므로 산정 방식 구역을 하위 컴포넌트로 분리한다.
- `TransferStdPriceSection.tsx:43`: 두 거래정지 값 모두 안내를 띄운다. 신설 값 문구는 「아래 양도 당시 보충 평가에서 산정합니다」.
- `Step2.tsx:534` 키움 거래정지 배너: 두 거래정지 값에서 숨기고, 기존 문장 뒤에 「양도일만 정지였다면 「양도일만 거래정지」를 고르세요」를 덧붙인다(기존 anchor가 단언하는 앞 문장은 유지).
- `CarryoverDonorConversionSection.tsx:39·82`: 신설 값도 「해당」으로 읽는다(증여자 분모 전용이라 결과는 같다).
- 결과 카드 `StockTransferTaxResultViewHelpers.tsx:68~150`: 신설 경로 전용 문구와 산식.
  - 「양도일 거래정지·관리종목 — 양도 당시 기준시가만 비상장 보충 평가(§165④)로 산정했습니다 (취득 당시는 1개월 종가평균).」
  - 취득 당시 1개월 종가평균 / 양도 당시 보충평가액 / 환산취득가액 = 양도가액 × 분자 ÷ 분모.
- 신고서 12-1·12-2(`StockFilingFormAssetCostRows.ts:369~400`): echo를 그대로 읽으므로 코드 변경 없음.

### 4.4 ①~④, ⑧

공용 술어 두 개를 `lib/calc`에 둔다: `isTransferHaltMode(m)`(= `halt_transfer` | `halt_transfer_only`), `usesAcqMonthlyAvg(m)`(= `monthly_avg` | `halt_transfer_only`).

| 지점 | 위치 | 변경 |
|---|---|---|
| ① | `calc-wizard-stock-form-types.ts:42~46` | 값 추가 |
| ② | `calc-wizard-stock-form.ts:165` | 변경 없음(`monthly_avg`). `deriveAcquisitionStdMode`도 그대로 |
| ③ | `calc-wizard-stock-normalize.ts:38~43` `STD_MODES` | 값 추가. **빠뜨리면 새로고침 때 `monthly_avg`로 조용히 바뀐다** |
| ③ | 같은 파일 111~114행 | `acquisitionStdInputMode` 유지 조건을 `usesAcqMonthlyAvg`로 |
| ④ | `stock-transfer-tax-api.ts:398~416` | 증여자 환산 축소에서 신설 값은 거래정지로. 거래정지 플래그는 4.5의 계약대로 |
| ④ | 같은 파일 422·445행 | 장부분실·full 게이트는 `halt_transfer`만(불변) |
| ⑧ | `validate-step2.ts:299~308` | 코스피 차단에 신설 값 추가 |
| ⑧ | 같은 파일 309~322행 | 분모 평균 면제는 `isTransferHaltMode`. 신설 값은 `requiredUnlistedValuationKeys({scope:"transfer"})`(583행 부근 증여자 경로와 같은 방식) + 분자는 `monthly_avg` 블록 |
| ⑧ | `validate-unlisted.ts:195~215` | 연혁·순자산 단독 사유 판정에 신설 값 추가(양도측만 읽음) |

변경 없는 곳: `stock-transfer-81-4-accrual.ts:78`(§165⑨ 토글은 `halt_transfer`만), `section94-4-form.ts:217`(장부분실은 취득측도 보충 평가인 `halt_transfer`만), `acq-side-valuation.ts:29`.

### 4.5 엔진에 요청 (⑨~⑭)

- 「양도일만」을 구분할 신호가 필요하다. 두 안 중 하나를 엔진 설계에서 정한다.
  - (가) 기존 두 boolean을 시점별 의미로 읽는다. ④는 `halt_transfer`에 둘 다 true, `halt_transfer_only`에 양도만 true. 직접 API의 `{true,false}` 뜻이 바뀐다.
  - (나) 신규 optional boolean. 없으면 종전 의미. ⑫(스키마)·⑭(`stock-transfer-engine-input.ts:153` 부근) 등록 필수 — 빠지면 조용히 제거된다.
  - UI는 (나)를 권한다. 직접 API의 기존 뜻이 유지된다.
- `stock-transfer-required-inputs.ts:63` `netAssetOnlyReasonSidesRead`는 ⑧·⑫·부담부증여가 함께 쓴다. 양도일만이면 `transfer`만 true.
- `stock-transfer-tax-refines.ts:249` 부근: 신설 값은 양도 평균 면제 + 취득 평균 필수.
- `isBookLostAtAcquisition`(`gift-acquisition-163-9.ts:48~62`)과 비과세 참고 취득가(`exempt-informational-acquisition.ts:131`)도 시점을 나눠야 한다.
- 결과 echo: 신설 `valuationDetail.method`(또는 구분 가능한 appliedRules), `conversionAcqStdPerShare`(1개월 평균), `conversionTransferStd`(보충 평가).
- 양도일만 정지일 때 §165⑨·소칙 §81④ 동일 기준시가 보정 적용 여부: **확인 필요**. 적용되면 UI에 토글이 하나 더 필요하다.

### 4.6 기대값

코스닥 대주주 10,000주, 양도가액 300,000,000, 취득일 평균 10,000, 양도연도 순손익·순자산 20,000 → 환산취득가액 150,000,000, 개산공제 1,000,000, 산출세액 29,300,000. 지금은 취득가액 30,000,000, 53,460,000(보고서 실측).

---

## 5. 테스트

### 5.1 바뀌는 기존 테스트

| 파일 | 이유 |
|---|---|
| `__tests__/components/stock-off-market-venue-label.test.tsx` OV-2-2·OV-2-3 | 벤처 안내 삭제. OV-2-1·OV-1-1은 유지 |
| `__tests__/tax-engine/stock-transfer/listed-off-market-category-merge.anchor.test.ts` LM-1-2·LM-1-3 | ST-02 반전(엔진 담당) |
| `kotc-listed-exemption-guard.anchor.test.ts` K-1 | 장외 값을 함께 준 시료 — 엔진 담당 결정 |
| `isListedSmallShareholder`를 폼 fixture에 넣은 테스트 | 필드 삭제. 대상은 `tsc`로 추린다 |
| K-OTC 비과세를 토글로 만들던 anchor(case-9-11 케이스 16, on-market-venue OM-8 등) | 합산 입력 기준으로(엔진 담당) |
| `__tests__/kiwoom/one-month-before-anchor-fixture-range.anchor.test.ts` FR-1 | 범위를 넓히면 `endYear` 기대값 |
| 거래정지 anchor(case-12-18-20-22-24, halt-extension, halt-acquisition-c1:123, MTX-R4, citation-only 66·111행) | 4.5 (가)면 엔진 입력에 취득측 플래그 추가, (나)면 불변 |
| `kospi-halt-option-disabled.anchor.test.tsx` | 신설 옵션도 코스피 비활성 단언 추가 |

### 5.2 새 테스트

- ST-01: ⑤ 비상장 K-OTC 중소에서 토글 OFF여도 합산 칸이 보이고 한 곳만 렌더, ON이면 토글 안. ⑧ 공란 차단·0 통과·주식수 모드. ③ 옛 키 세션. 결과 카드 판정 줄.
- ST-02: ⑤ 상장 ATS 설명에 §104의4, 「증권시장 밖 거래」 없음. Step3 미리보기가 장외 값이 남아 있어도 장내 세율.
- ST-14: `alignClosingsByDate` 단위, 표 렌더(07-17 사례), ⑧ 오류·경고.
- ST-15: 라디오 5개, 신설 값의 블록 구성, ④ body, ⑧ 취득 평균 필수·양도 보충값 필수, ③ 값 보존, 결과 문구.

### 5.3 E2E

| spec | 변경 |
|---|---|
| `stock-transfer-securities-tax.spec.ts` E-3 | 소액주주 토글 조작 삭제. **지금도 회사 규모를 고르지 않아 비과세 분기(`stock-classification.ts:281~287`)에 닿지 않는다**(정적 확인, 실행 안 함). 「중소기업」 선택 + 합산 입력 + 「K-OTC 중소·중견」 라벨 단언으로 바꾸고 `isVisible` 우회를 없앤다 |
| `stock-transfer-trading-halt.spec.ts` | 기존 E-1~E-3 유지, 「양도일만」 시나리오 추가(4.6 값) |
| `e2e/_helpers/stock-conversion.ts` | `halt_transfer_only: /양도일만 거래정지/` 추가, `conversionToggleTitle`의 `halt_transfer` 문자열 갱신 |
| `stock-kospi-halt-market-scope.spec.ts` | 신설 라디오도 비활성 확인 |
| 상장 ATS | 해당 E2E 없음. 비대주주 ATS ON → 비과세 1건 추가 |
| `stock-listed-conversion-kiwoom-autofetch`, `kiwoom-1month-mock` | 사용 날짜(2025-06-10, 2015-02-19) 구간에 바뀌는 날이 없어 불변 |
| `stock-post-listing-daily-closing` | 양도일 2025-02-26 구간에 01-27이 있지만 일자별로 넣는 것은 상장일 표뿐이라 불변(실행 확인 안 함) |

## 6. 브라우저 확인 절차 (Do 단계)

개발 서버에서 Playwright로 확인하고 계산 요청의 body를 함께 본다.

1. ST-01: 비상장 → 중소기업 → K-OTC ON → 소액주주 토글이 없는지 → 합산 칸 비운 채 다음 → 1단계 오류 → 30% 입력 → 과세, 1%·1억 입력 → 비과세, 20억 → 비과세와 판정 줄. body에 `isListedSmallShareholder`가 없는지.
2. ST-02: 코스피 0.1% → 장내 OFF → ATS ON → Step3 증권거래세 미리보기가 장내 세율 → 결과 비과세. 새로고침 뒤 반복.
3. ST-14: 양도일 2026-06-10 일자별 표에서 06-08 입력 가능, 2026-07-17 안내 「07-16 기산」, 2027-02-09 → 02-05. 수정 전에 저장한 2026-07-17 세션을 열어 날짜 짝과 ⑧ 안내.
4. ST-15: 코스닥 → 환산 → 「양도일만」 → 블록 순서 → 4.6 값 → body의 거래정지 신호와 `acquisitionDatePriceAvg1Month` → 새로고침 뒤 선택 유지 → 코스피로 바꾸면 비활성·차단 → 신고서 12-1·12-2.
5. 다크 모드에서 새 카드의 톤 확인.

## 7. 조율할 것

- ST-01의 합산 입력은 ST-03(Q-2: 비상장은 토글 없이 합산을 묻는다)의 일부를 먼저 만든다. `CombinedShareInputs`를 ST-03이 그대로 넓혀 쓴다.
- ST-12(K-OTC 2018.1.1. 조건)는 같은 술어를 건드린다. 2018년 전 양도에는 판정 카드가 필요 없다.
- ST-14는 ST-16·ST-17과 같은 일자별 표·정렬 문제를 건드린다. `alignClosingsByDate`를 공용으로 둔다.
- `lib/kiwoom` 수정 담당을 엔진 설계와 하나로 정한다.
- 연말 규칙(12-29~31 전부 비거래)은 2026-05-28 사용자 결정이다(`lib/kiwoom/year-end-holiday.ts`). 2026-12-30이 마지막 거래일이었다는 보도가 있어, 같은 1개월 평균에서 실제 종가가 빠질 수 있다. 이번 설계는 바꾸지 않고 확인을 요청한다.

## 8. 확인 필요

1. 2027년 한국거래소 공식 휴장일.
2. 2026-06-08·10-02 거래(각 보도 1건).
3. 2018~2022년 §157③ 문언과 기준값.
4. 양도일만 거래정지일 때 §165⑨ 보정.
5. 특수관계인 거래가액 조정에서 ATS의 취급.
6. 휴장일 표를 고친 상태로 기존 테스트를 돌린 결과(이번에는 임시 시험으로 표의 날짜 짝과 기산일만 확인).
