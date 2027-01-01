# 주식 양도세 리뷰 high 묶음 B — UI 설계 (ST-23 · ST-24 · ST-40 · ST-41)

- 작성일: 2027-01-01
- 근거: `docs/review/stock-transfer-2027-01/report.md` 7절, `decisions.md`(Q-9 등 — 재론하지 않는다)
- 짝 문서: 엔진 설계 `stock-review-high-B.engine.design.md`(엔진 담당). 이 문서를 쓰는 시점에는 그 파일이 없었으므로 접점(§각 절 「엔진에 요청」)은 합의 전 안이다.
- file:line은 이 작업 폴더의 현재 파일 기준이다. 리뷰 기준 커밋 60685ebee 이후 `app`·`components`·`lib`·`e2e`·`__tests__`에서 이름에 stock이 든 변경 파일은 상속·증여 주식 화면 2개뿐이다.
- 테스트·브라우저·E2E는 실행하지 않았다(코드 읽기만). 사례 수치는 report.md의 실측값을 옮겼다.

## 0. 요약

| 항목 | 화면에서 바뀌는 것 | 폼 새 값 | 사이드바 | 신고서 |
|---|---|---|---|---|
| ST-23 | §94② 기타자산이면 이월과세 증여자 입력 대신 안내, 결과에 미적용 사유 | 없음 | 코드 변경 없음 | 코드 변경 없음(echo를 따름) |
| ST-24 (+ST-25) | 일자별 다건이면 1단계 취득원인 칸 숨김, 첫 매수 행으로 값 이관, 남은 값 안내, lot 카드에 「사망」 토글 | 없음 | 코드 변경 없음 | 코드 변경 없음 |
| ST-40 | 자본조정 안내문·개별법 배정 단위 안내, 환산 카드 재구성 | 없음 | 코드 변경 없음(미리보기 함수를 따라감) | 코드 변경 없음 |
| ST-41 | 합산 요약 카드의 통산·세율 표시, 신고서 23-1 라벨 | 없음 | 없음 | 23-1 라벨 |

네 항목 모두 새 폼 필드가 없으므로 ① 타입 · ② initial · ③ normalize는 바뀌지 않고, `sessionStorage`·이력 마이그레이션도 없다. 새 입력 필드가 없어 ⑨·⑩·⑪·⑬·⑭도 바뀌지 않는다(⑫ refine만 바뀐다).

## 1. 작업 순서 (다음 묶음을 고려)

| 순서 | 묶음 | 같은 코드를 나중에 다시 고치지 않는 이유 |
|---|---|---|
| 1 | ST-23 | 「이월과세 대상인가」 술어를 먼저 고정한다. ST-24의 첫 행 이관과 ST-28(Q-9) 건별 비교가 그 술어를 쓴다 |
| 2 | ST-24 + ST-25 | 「매수 건이 정본」 규칙을 고정한다. ST-28은 매수 건 단위 비교라 종목 축 이중 입력이 먼저 없어져야 한다 |
| 3 | ST-40 + ST-46(S4-05·S4-07) | 「날짜별 보유 수량」 순수 함수를 한 번 만들어 매칭·미리보기·⑧·⑫가 공유한다. ST-44 계열(수량 검사 면제)은 그 함수로 검사만 바꾸면 된다 |
| 4 | ST-44·ST-45 | 3의 함수와 같은 ⑧ 블록을 쓴다. 3 직후가 재작업이 가장 적다 |
| 5 | ST-41 + ST-43 | 통산 입력을 (종목, 세율군)으로 펼치는 구조를 기본공제 배분(ST-43)이 같이 쓴다(report.md ST-41 「함께 고칠 곳」) |
| 6 | ST-28 (Q-9) | `solveCarryoverCombination`을 (종목, 매수 건)으로 넓히는 작업이라 1·2·3·5가 끝난 뒤가 안전하다. `accrueLotCarryoverExpense`의 분모는 3에서 이미 바뀌어 있다 |

ST-28을 위해 지금 해 둘 것: ST-23의 미적용 사유를 문자열이 아니라 코드 값(enum)으로 받고, `StockCarryoverComparisonCard`는 「사유 코드 → 문구」 표만 늘린다. 그러면 건별 행에서도 같은 표를 쓴다.

---

## 2. ST-23 — §94② 기타자산과 §97의2①

### 2.1 법령 (KoreanLaw 조회, 2027.1.1. 시행본)

- 소득세법 §97의2①: 대상은 「제94조제1항제1호 및 제3호에 따른 자산이나 그 밖에 대통령령으로 정하는 자산」.
- 영 §163의2①: 「법 제94조제1항제2호가목 및 같은 항 제4호나목의 자산」.
- 소득세법 §94②: 「제1항제3호 및 제4호에 모두 해당되는 경우에는 제4호를 적용한다」.

따라서 제4호 다목·라목 주식은 대상이 아니다. 나목(시설물이용권)은 대상이며 별도 경로라 바뀌지 않는다.

### 2.2 사용자 시나리오

| # | 상황 | 바뀐 뒤 화면 |
|---|---|---|
| 23-1 | 비상장 + 부동산과다보유 ON, 1단계 「이월과세」 | 취득 카드에 안내, 증여자 칸 숨김, 결과에 사유 |
| 23-2 | 상장·비상장 + 다목 요건 충족(양도일 입력 뒤 판정) | 위와 같음. 요건 미달이면 3호 주식이라 종전 칸 그대로 |
| 23-3 | 시장 「기타자산」 직접 선택 + 「이월과세」 | 위와 같음 |
| 23-4 | 분할·일자별 다건의 매수 건 「이월과세(증여)」 | lot 카드에 안내, 증여자 칸 숨김 |
| 23-5 | 토글을 다시 끔 | 증여자 칸이 저장값 그대로 다시 나옴 |

### 2.3 ⑤ 화면

공용 술어(신규): `isCarryoverExcludedBy94_2Form(form) = isSection94_4Form(form) && !isFacilityRightForm(form)`. `lib/calc/stock-transfer-section94-4-form.ts`에 둔다. `isSection94_4Form`(같은 파일 74~85행)은 엔진 분류와 같은 leaf(`isSection94_4Asset`)를 부르고 분할 모드의 양도일도 `effectiveTransferDate`로 처리한다.

1. `components/calc/stock-transfer/AcquisitionInfoBlock.tsx`
   - 취득원인 「이월과세」 선택지는 막지 않는다. 판정 입력(부동산과다 토글·다목 비율)이 화면 아래 `OtherAssetBlock`에 있어 선택 시점에는 알 수 없다.
   - 술어가 참이면 증여자 중첩 카드(게이트·산정 방식·취득가·자본적지출·증여세) 대신 `ToneCard`(amber) 한 장을 그린다.
     - 문구: 「이 주식은 제4호(기타자산) 자산이라 §97의2① 이월과세 대상이 아닙니다(소득세법 §94②·§97의2①, 시행령 §163의2①). 취득가액은 증여받은 날의 평가액이고 보유기간은 증여받은 날부터 셉니다.」
   - 취득일 hint(같은 파일의 `dateHint`)에서 「2025.1.1. 이후여야 §104②2호」 문구를 「증여받은 날」로 바꾼다.
   - 저장값은 지우지 않는다.
2. `OtherAssetBlock` 아래(Step1): 이월과세 입력(1단계 원인 또는 어느 매수 건)이 있고 술어가 참이면 한 줄 안내를 둔다. 「위 취득원인의 이월과세 입력은 이 주식에 적용되지 않습니다.」 토글을 켠 자리에서 결과를 알 수 있게 한다.
3. `AcquisitionLotCard.tsx`: 이미 받는 `fbForm`(Matrix·SplitLotsBlock이 폼 전체를 넘긴다)으로 술어를 판정한다. 참이면 증여자 FieldCard 묶음 대신 같은 안내, 수증일 hint도 같이 바꾼다.
4. `Step2.tsx` 370행대의 「이월과세 적용 시의 증여자 취득가액은 1단계에서 정합니다」 문장은 술어가 참이면 그리지 않는다. `CarryoverDonorConversionSection`은 `isDonorConversionForm`이 거짓이 되어 숨는다.

### 2.4 ⑦ 결과

`StockCarryoverComparisonCard`: 현재 국내 배제 문구는 「결정세액이 더 적어 배제되었거나 요건을 충족하지 않습니다」로 두 사유가 한 문장이다. 사유 코드가 `not_eligible_asset`이면 「§94② 제4호(기타자산) 주식은 §97의2① 대상 자산이 아닙니다」 하나만 보이고 A/B 비교 열은 그리지 않는다. 경고 배열의 문구(`stock-transfer-tax.ts` 340~360행 부근)도 사유를 따라야 한다(엔진 몫).

### 2.5 ①~④ · ⑥ · ⑧

| 지점 | 변경 |
|---|---|
| ①②③ | 없음 |
| ④ `stock-transfer-tax-api.ts` 156행 | 술어가 참이면 `appendCarryoverDonorBody`를 부르지 않는다. `acquisitionCause: "carryover_gift"`는 그대로 보낸다(결과가 사유를 말해야 한다) |
| ④ `stock-transfer-tax-api-acquisition-lot.ts` | 술어가 참이면 lot의 `donor*` 키를 싣지 않는다 |
| ④ `stock-transfer-tax-api-carryover.ts` `isDonorConversionForm` | 술어가 참이면 false |
| ⑥ | 코드 변경 없음. 결과 전 lot 취득가 미리보기(`previewSplitAllocation`)는 ④ body를 쓰므로 donor 키가 빠지면 자기 단가를 쓴다 |
| ⑧ step1 | 증여자 취득일·관계 필수(404~427행)와 분할 lot의 donor 필수 키를 술어가 참이면 건너뛴다. 증여자 단가 경고도 같다 |
| ⑧ step2 | 다건 lot의 donor 필수 키도 같다 |

### 2.6 엔진에 요청

- `isStockCarryoverEligible`·lot 승계 함수·`hasCarryoverLot`을 `isSection94_4Asset`(나목 먼저 분리) 기준으로 바꾸고, 대상이 아니면 분할·다건 매수 건까지 증여 평가액·증여일로 되돌린다.
- ⑫ refine의 donor 필수 검사도 같은 조건으로 면제한다. **④ 변경과 같은 PR이어야 한다**(아니면 화면 통과 뒤 400).
- `carryoverDetail`에 미적용 사유 코드를 싣는다.
- 과세받은 증여재산가액 가산(영 §163⑩1호)은 지금처럼 원인 「이월과세」에서 막고 「증여」를 고르라고 안내하면 된다(`stock-taxed-gift-163-10.ts` 66행). 단 `buildStockScenarioB`를 타는 경로에서 `assertTaxedGiftBeforeCarryoverReset`에 닿지 않는지 확인이 필요하다.

### 2.7 저장 호환

저장 폼 모양은 그대로다. 기타자산 + 이월과세로 저장해 둔 입력은 다시 계산하면 세액이 바뀐다(report.md 재현: 341,010,000 → 215,010,000). 이력의 결과 스냅샷은 그대로다.

---

## 3. ST-24 (+ST-25) — 일자별 다건에서는 매수 건이 정본

ST-25(G3-02)는 배정 항목에 없지만 같은 PR이어야 한다. ST-24만 고치면 1단계 입력이 안내 없이 버려지는 범위가 넓어진다(report.md ST-24 「함께 고칠 곳」). ST-24만 하기로 하면 3.3의 안내 카드는 최소한 포함해야 한다.

### 3.1 사용자 시나리오

| # | 상황 | 바뀐 뒤 |
|---|---|---|
| 24-1 | 1단계 「이월과세」 입력 뒤 2단계에서 「일자별 다건」 첫 선택 | 첫 매수 행에 1단계 값이 들어 있음. 자본적지출·증여세 1회 공제 |
| 24-2 | 다건 상태에서 1단계로 돌아감 | 취득원인·보조 칸 대신 「2단계 매수 건에서 정합니다」 안내 |
| 24-3 | 저장 세션: 다건 행이 있고 1단계 원인이 매매가 아님 | 2단계에 안내 카드와 「1단계 취득원인을 매매로 되돌리기」 버튼 |
| 24-4 | 다건에서 다시 「1주당 단가」 | 1단계 저장값이 그대로 다시 나옴 |

### 3.2 ④⑧ — 파생 규칙

`lib/calc/stock-acquisition-cause.ts` `effectiveSingleAcquisitionCause`(119~124행)가 `isLotsModeForm`이면 「매매」를 돌려준다.

- 순환 import 주의: `stock-transfer-section94-4-form.ts`가 이미 이 파일을 import한다. `isLotsModeForm` 정의를 leaf(`stock-acquisition-cause.ts` 또는 새 파일)로 옮기고 기존 위치에서 re-export한다.
- 인자 타입 `Pick`에 `acquisitionMode`·`acquisitionActualInputMode`를 더한다.

호출처별 영향(국외주식·국외전출세·회원권은 ④·⑧·Step2가 먼저 갈라져 이 값을 쓰지 않는다):

| 호출처 | 바뀌는 동작 |
|---|---|
| ④ `stock-transfer-tax-api.ts` 96행 | top-level 원인 「매매」, 피상속인·증여자·종전 취득일·증여자 금액 키 미전송 |
| `isDonorConversionForm` | 다건에서 false |
| ⑧ step1 391행 | 1단계 원인별 필수 검사 안 함(lot 검사는 그대로) |
| ⑧ step2 562~580행 | 증여·과세 무상주의 환산 차단이 1단계 값으로는 걸리지 않음 |
| `stock-family-business.ts` 50행 | 다건에서 종목 축 가업상속 카드가 사라짐. `stockFbBlockedReason`의 「각 상속 lot 카드」 분기(73행)는 닿지 않게 되므로 지운다(분할 모드와 같은 동작) |
| `stock-split-acquisition-form.ts` 32행 | 다건에서 단건 분할취득 카드 숨김(lot 카드가 담당) |
| §45의3·재입국 폼 평가 | 이미 `hasLots`로 범위 밖. 재입국 카드의 차단 사유 문구가 원인 대신 lot 사유로만 나오는지 확인 필요 |
| Step2 96행 | 취득가 hint·증여 안내·372행 문장이 다건에서 중립값 |

### 3.3 ⑤ 화면

1. `AcquisitionInfoBlock`: `isLotsModeForm`이면 취득원인 라디오와 중첩 카드를 그리지 않고 안내만 둔다. 「취득원인과 그 보조 입력은 2단계 「일자별 다건」의 매수 건에서 정합니다.」 취득일 칸은 남긴다(⑧과 보유기간 표시가 아직 쓴다 — ST-47).
2. 첫 매수 행 이관: `lib/calc`에 순수 함수 `seedAcquisitionLotFromSingle(form)`을 만들고 `Step2.tsx` 428~440행 라디오 `onChange`(매수 행이 0건일 때)가 `createEmptyAcquisitionLot()` 대신 부른다. `useEffect`는 쓰지 않는다.

| 1단계 값 | 매수 건 필드 |
|---|---|
| `acquisitionDate`·`shareCount`·`perShareAcquisitionPrice`·`acquisitionCause` | 같은 이름 |
| `decedentAcquisitionDate`·`preMergerAcquisitionDate`·분할취득 7칸 | 같은 이름 |
| `donorAcquisitionDate`·`donorRelation`·`donorDeceased`·`donorCapitalExpenditure` | 같은 이름 |
| `donorAcquisitionPrice`(산정 방식이 실가일 때만) | `donorAcquisitionPrice` |
| `giftTaxAmount` | `donorGiftTaxAmount` |
| `giftTaxableValue` | `donorGiftTaxableValue` |
| 가업상속 7칸 | 같은 이름 |
| `transferredAssetValue` | 옮기지 않음 — lot은 매도 주식수 × 증여 평가액으로 계산한다. 직접 적은 값과 다르면 안분 금액이 달라지므로 안내에 적는다 |

   - `shareCount`는 1단계의 양도 주식수다. 일부 양도면 보유 수량과 다를 수 있으므로 안내에 「매수 건 주식수를 확인하세요」를 넣는다.
   - 행이 이미 있으면 덮어쓰지 않는다.
   - 증여자 산정 방식이 환산·매매사례면 lot에는 그 칸이 없다. 안내: 「매수 건 입력은 증여자 실지거래가액만 받습니다. 환산·매매사례는 「1주당 단가」 방식에서 계산하세요.」
   - 같은 함수를 `Step1.tsx` 113~124행(단건 → 분할 전환)에도 쓴다. 지금은 증여자·가업상속 칸을 옮기지 않는다(report.md 5절 V9 관찰).
3. **lot 카드에 `donorDeceased` 토글 추가.** 타입(`AcquisitionLotForm.donorDeceased`)과 ④(48행)는 있으나 `AcquisitionLotCard`에 입력 위젯이 없다. 그대로 이관하면 화면에 없는 값이 세액을 바꾼다. `CarryoverGateFields.tsx` 92~103행과 같은 `ToggleCard`(amber)를 관계가 배우자·직계일 때 그린다.
4. 남은 값 안내(2단계 매수 표 위, `ToneCard`): 조건은 `isLotsModeForm && (acquisitionCause || "purchase") !== "purchase"`. 문구 「1단계에서 고른 취득원인과 보조 입력은 일자별 다건에서 쓰지 않습니다. 매수 건의 취득원인을 확인하세요.」 버튼은 `onChange({ acquisitionCause: "purchase" })` 하나다. ⑧ 차단은 두지 않는다(계산에 쓰지 않는 값이다).
5. 800줄: `Step2.tsx`가 754줄이다. 「입력 방식」 라디오와 그 아래 단가·합계 칸, 다건 안내를 `components/calc/stock-transfer/` 새 컴포넌트로 옮긴 뒤 작업한다.

### 3.4 ⑥ · ⑦

코드 변경 없음. 사이드바의 결과 전 lot 미리보기는 취득가액만 다루고 결과 뒤에는 엔진 금액을 읽는다. 결과 카드는 매수 건 몫만 남은 값이 echo로 온다.

### 3.5 엔진에 요청

④를 거치지 않는 직접 API를 위해, 매수 건이 있으면 종목 축 §97의2①2호·3호 금액을 더하지 않는다.

### 3.6 저장 호환

- 두 곳에 같은 이월과세를 넣고 저장한 입력: 다시 계산하면 매수 건 값만 쓴다(report.md 수치 21,900,000 → 24,700,000).
- 1단계만 이월과세이고 매수 건이 매매인 입력: 지금은 1단계 금액이 더해지고, 바뀐 뒤에는 더해지지 않는다. 3.3의 4번 안내가 알린다.

---

## 4. ST-40 — 자본조정은 발생일에 남아 있는 주식에만

### 4.1 사용자 시나리오

| # | 상황 | 바뀐 뒤 |
|---|---|---|
| 40-1 | 분할: 매수 → 매도 → 무상증자 → 매도 | 2차 매도만 환산 단가. 환산 카드에 발생일 잔여 수량 |
| 40-2 | 분할: 전량 매도 뒤의 증자를 입력 | ⑧이 「마지막 매도일 이후」로 알림 |
| 40-3 | 분할·개별법, 증자분까지 매도 | 배정 수량을 매도 시점 주식수로 넣으면 통과 |
| 40-4 | 단건(매수 건 없음) | 변화 없음(표시 전용 유지) |

### 4.2 ⑤ 화면

1. `CapitalAdjustmentsBlock.tsx` 102~107행 안내를 바꾼다: 「무상증자·감자는 발생일에 남아 있던 매수 건 주식에만 반영합니다. 그 전에 판 주식은 바뀌지 않습니다. 매수 건의 주식수·단가는 매수 당시(원주) 기준, 개별법 배정 수량과 매도 주식수는 그 매도 시점 주식수 기준으로 입력하세요. 무상주 보유기간은 원주 취득일로 통산합니다(국세청 서면-2019-자본거래-1671).」 현재의 「배정 수량은 매수 당시(원주) 기준」은 지금 코드와도 다르다(S4-07).
2. 같은 파일의 `isLotMode`를 `isLotsModeForm`으로 바꾼다(지금은 `acquisitionMode`를 보지 않는다).
3. 개별법 배정 칸(`AcquisitionLotsMatrix`·`SplitLotsBlock`) hint: 「그 매도 시점의 주식수(그때까지의 증자·감자 반영)」.
4. 「발생일」과 매도일이 같은 날인 경우의 선후는 법령으로 확인하지 않았다. 엔진 설계가 정한 규칙을 발생일 hint에 적는다.

### 4.3 ⑦ 결과

- `components/calc/results/LotCapitalAdjustmentsCard.tsx`: 행을 (매수 건, 발생) 단위로 바꾼다. 열은 매수 건(「매수 #n · 취득일」) · 발생일 · 발생일 잔여 · 조정 후 · 환산 단가 · 증여자 환산 단가 · 적용. 내부 식별자 표시(ST-53, 63행)가 같이 없어진다. 머리 문구 「발생일 이전 보유 lot만 희석」은 「발생일에 남아 있던 수량만 환산」으로.
- `LotMatchingDetailCard`: 자본조정이 있으면 각주 「발생일 뒤 매도분의 매수단가는 환산 단가입니다.」

### 4.4 ①~⑧

| 지점 | 변경 |
|---|---|
| ①②③④ | 없음(입력 값 그대로) |
| 미리보기 `lib/calc/stock-split-preview.ts` | 호출 순서를 복제하지 말고 엔진의 같은 함수(자본조정 + 매칭)를 부른다. 사이드바·배분 미리보기 카드가 따라온다 |
| ⑧ step2 자본조정 블록(607~630행) | 분할 모드에도 「발생일 > 마지막 매도일」 오류. 단건·다건의 기존 규칙과 같다 |
| ⑧ step1 분할 총수량·C-20b·시계열, step2 다건 수량 | `hasCapitalAdj` 면제를 없애고 날짜별 보유 수량으로 비교(ST-46·ST-44 계열) |
| ⑧ 매도별 배정 합계 = 매도 수량 | 지금처럼 면제 없이 유지 |

ST-45(다건 모드의 발생일 하한을 1단계 취득일과 비교)도 같은 블록이다. 이번에 다시 쓰면서 가장 이른 매수 건 일자와 비교하는 것을 권한다(범위 밖이므로 확인 필요).

### 4.5 엔진에 요청

- 날짜별 보유 수량·단가 순수 함수(매칭 3종·⑧·⑫·미리보기 공유).
- echo: `lotCapitalAdjustmentsDetail`을 (lotId, eventDate, 발생일 잔여, 조정 후, 단가, 증여자 단가, 유형) 행으로.
- ⑫: 마지막 매도일 이후 발생 차단, 수량 검사 정합.

### 4.6 저장 호환

저장 모양은 같다. 매도 사이·매도 뒤에 발생이 있는 입력은 다시 계산하면 세액이 바뀌고, 마지막 매도 뒤의 발생 행은 ⑧이 삭제를 요구한다. 개별법에서 발생일 전 매도분의 배정 숫자는 「환산 뒤 단위」에서 「매도 시점 단위」로 읽는 법이 달라진다. 매도별 합계 검사가 이미 실제 매도 수량을 요구하므로 합이 안 맞으면 ⑧이 드러낸다.

---

## 5. ST-41 — 다종목 통산의 세율군

### 5.1 입력 화면

바뀌지 않는다. 결함은 통산 코어(`stock-transfer-aggregate-loss-offset.ts` 75행)가 종목당 세율축 하나를 만드는 데 있고, 필요한 사실(매수 건 일자)은 이미 입력받는다. 따라서 ①~④·⑧ 변경이 없다.

### 5.2 사용자 시나리오

| # | 상황 | 바뀐 뒤 |
|---|---|---|
| 41-1 | 단기·장기 혼합 분할 종목 + 단기 차손 종목 | 단기 차손이 단기분에서 먼저 빠지고 카드가 「단기분 동일그룹」으로 표시 |
| 41-2 | 다건 취득에서 1단계 취득일과 판 매수 건의 장단기가 다름 | 판 매수 건 기준(입력 화면 변화 없음) |
| 41-3 | 종목 1건만 | 변화 없음(종목 안 통산은 이미 나눠 계산) |

### 5.3 ⑦ 결과

- `StockAggregateSummaryCard.tsx`(113~132행): 세율군이 둘 이상인 종목만 통산 줄을 「단기분 / 장기분」으로 나눠 적고, 세율 열은 「혼합」. 한 세율군이면 지금과 같다.
- 신고서 18-1·18-2행: 코드 변경 없음. 엔진이 종목 합계 필드(`lossOffsetFromSameGroup`·`OtherGroup`·`GivenAway`)를 계속 합으로 준다는 조건이다.
- 신고서 23-1행: `StockFilingFormLabels.ts`의 `rateGroupLabel`이 키 하나만 만든다. 혼합 종목은 「단기·장기 혼합」으로 적는다. 23행의 「0.0% (§55 누진)」(ST-48)은 같은 칸의 별도 결함이라 같이 고칠지 정해야 한다.
- `StockFilingFormTableHelpers.ts`는 778줄이다. 라벨 판단은 Labels 파일에 두고 Helpers를 늘리지 않는다. 늘려야 하면 먼저 분리한다.
- 사이드바: 합산 결과 총액을 읽으므로 변경 없음. PDF: `lib/pdf`에 주식 양도세 결과 컴포넌트 참조가 없다(인쇄는 브라우저).

### 5.4 엔진에 요청

종목 결과에 세율군이 둘 이상일 때만 echo:

```ts
lossOffsetParts?: {
  holding: "short" | "long";
  incomeBefore: number; fromSameGroup: number; fromOtherGroup: number;
  givenAway: number; expired: number; incomeAfter: number;
}[];
```

`lossOffsetRateKey`(aggregate echo)를 읽는 `lib/calc/cross-102-2-loss-offset.ts`는 기타자산만 다루므로 단기 구분의 영향이 없다(report.md 확인).

### 5.5 저장 호환

입력 모양 같음. 합산 재계산 시 세액이 바뀔 수 있고 저장된 결과 스냅샷은 그대로다.

---

## 6. 테스트

실행은 `npx vitest run <파일> --maxWorkers=2`, 한 번에 한 프로세스.

### 6.1 새 컴포넌트·calc 테스트

| 파일(안) | 단언 |
|---|---|
| `__tests__/components/calc/stock-transfer/carryover-94-2-notice.anchor.test.tsx` | 단건·lot 카드에서 증여자 칸 숨김·안내, 토글 해제 시 값 복원, 다목 미달은 종전 화면 |
| `__tests__/calc/stock-carryover-94-2-wiring.anchor.test.ts` | ④ donor 키 없음, ⑧ 통과, ⑫ 통과, 단건·분할·다건 세액 = 매매 입력 세액 |
| `__tests__/calc/stock-lot-seed-from-single.anchor.test.ts` | 3.3 표의 필드 대응, 환산 방식은 증여자 단가 미이관 |
| `__tests__/calc/stock-lots-single-cause.anchor.test.ts` | 「단건 = 다건」 24,700,000(산정방법 3종), 국외주식 잔존 lots 값에서도 이월과세 전송 유지 |
| `__tests__/components/calc/stock-transfer/lot-capital-card.anchor.test.tsx` | 「매수 #n」 표기, 발생일 잔여 수량 |
| `__tests__/calc/stock-split-capital-timeline-fe8.anchor.test.ts` | 매도 뒤 발생 차단, 증자분 매도 통과, 초과 매도 차단, ⑧↔⑫ 같은 판정 |
| `__tests__/components/stock-aggregate-summary-card.test.tsx`(추가) | 혼합 종목의 단기분·장기분 줄, 단일 세율군은 종전 |

### 6.2 고쳐야 하는 기존 테스트

| 파일 | 이유 |
|---|---|
| `__tests__/components/stock-family-business-card.anchor.test.tsx` K-1-5 | 다건에서 단건 카드가 사라짐 |
| `__tests__/components/stock-family-business-lots-card.anchor.test.tsx` L-4-1 | 같음 |
| `__tests__/calc/stock-family-business-lots-wiring.anchor.test.ts` A-7 | `stockFbBlockedReason`이 null |
| `__tests__/calc/stock-split-stale-single-cause.anchor.test.ts` | 다건 모드 칸 추가 |
| `__tests__/calc/stock-carryover-97-2-wiring.anchor.test.ts` | 기타자산 케이스 추가 |

단언을 뒤집을 때는 lot 카드 쪽 단언을 함께 남긴다(뒤집은 단언만 남으면 가업상속 안내를 지키는 테스트가 없어진다).

### 6.3 E2E

| spec | 변경 |
|---|---|
| `e2e/stock-transfer-carryover-97-2.spec.ts` | 추가: 비상장 + 부동산과다보유 → 안내, body에 donor 키 없음, 215,010,000 |
| `e2e/stock-transfer-carryover-97-2-lot.spec.ts` | L-E1 유지(1단계 원인 매매). 추가 L-E2: 1단계 이월과세 → 다건 → 이관 확인, body top-level donor 키 없음 |
| `e2e/stock-transfer-split-capital.spec.ts` | E-1 유지. 추가: 분할 매도 사이 증자(14,500,000) |
| `e2e/stock-transfer-split-lots.spec.ts` | 분할 전환 이관을 바꾸면 SPL 전체 재실행 |
| `e2e/stock-multi-item-aggregate.spec.ts` | 추가: ST-41 A(혼합)+B(단기 차손) → A 19,500,000 |
| `e2e/stock-fb-97-2-4-lots.spec.ts` | 단언 변화 없음 예상, 재실행으로 확인 |

## 7. 브라우저 확인 절차

워크트리이므로 `E2E_PORT`를 3000이 아닌 값으로 준다. 각 사례에서 Network 탭의 `/api/calc/stock-transfer` request body를 같이 본다.

1. ST-23: 비상장 · 20,000주 · 양도 2026-03-10, 10억 · 2025-06-01 증여 평가 합계 4억 · 증여자 2010-01-01 취득가 1억. 1단계 「이월과세」를 고르고 부동산과다보유를 켠다 → 증여자 칸이 사라지고 안내가 뜬다 → body에 `donor*` 없음, 산출세액 215,010,000 · 지방소득세 21,501,000. 토글을 끄면 칸이 저장값 그대로 돌아온다. 분할 입력 · 시장 「기타자산」으로 반복.
2. ST-24: 코스닥 대주주 · 2,000주 × 90,000 · 2025-08-04 증여 평가 1주 60,000 · 증여자 단가 20,000 · 자본적지출 6,000,000 · 증여세 8,000,000 · 과세가액 120,000,000(전량 비율 1이 되도록 둔 값) · 양도 2026-04-20. 단건 결과 24,700,000을 본 뒤 「일자별 다건」 → 첫 행 이관 확인 → 24,700,000. 1단계로 돌아가 취득원인 칸이 없는지 확인. 라디오·버튼은 새로고침(세션 복원) 뒤에도 확인.
3. ST-40: 비상장 비중소 대주주 · 2024-01-10 1,000주 @100,000 · 2026-03-02 500주 @200,000 · 2026-05-01 자본준비금 무상증자 1.0 · 2026-06-01 500주 @100,000 → 취득가액 75,000,000 · 산출세액 14,500,000. 전량 매도 뒤 증자를 넣으면 ⑧ 안내.
4. ST-41: 종목 A(분할, 2024-01-10 1,000주 · 2026-01-05 1,000주 각 @100,000, 2026-06-01 2,000주 @200,000) + 종목 B(2026-01-05 1,000주 @200,000 → 2026-06-01 @100,000) → A 산출세액 19,500,000, 카드에 단기분 동일그룹 줄.
5. 확인한 화면의 다크 모드와 인쇄 미리보기에서 새 안내·환산 카드가 잘리지 않는지 본다.

## 8. 범위 밖 · 확인 필요

- 확인 필요: 발생일과 매도일이 같은 날의 선후(ST-40).
- 확인 필요: 합산 결과에서 혼합 종목의 `appliedRate` 표시값(요약 카드) — 실측하지 않았다.
- 확인 필요: §94② 제외 뒤 보유기간 기산(증여일)이 엔진 설계와 일치하는지.
- 배정에 없지만 함께 다뤄야 하는 것: ST-25(3절), ST-46(4절), ST-43(1절 5번), ST-45·ST-48(같은 블록·같은 칸), lot 카드의 `donorDeceased` 위젯 부재(report.md에서 찾지 못한 새 관찰).
- ST-51(다건 → 분할 전환이 매수 행을 1건으로 바꿈)은 이관 함수를 공유하면 고치기 쉬우나 이번 범위에 넣지 않는다.
