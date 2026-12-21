# 다건(연간 합산) — 개별주택가격 미공시 취득 3시점 환산(소득세법 시행령 §164⑦) 자산 받기

- 작성: 2026-12-21 · 상태: **구현 완료(§9)** · 사용자 결정 2026-12-21: Q-1~Q-3 모두 권장안 (a)
- 검증 깊이: **L3** — 막혀 있던 세액 경로를 연다(V-n·Q-n·착수 전 안전망 실측 적용)
- 기준 코드: origin/master `e3610ed06` (#4559 「3-시점 분리 경로 양도가액 구분 기재」 머지 뒤)
- 선행: [owner-split-phd-gate-and-lthd-table1-display.plan.md](owner-split-phd-gate-and-lthd-table1-display.plan.md) — 같은 교재 사례(길음동 21-15)에서 나온 후속 항목

## 1. 발단

교재 문제 길음동 21-15(1999.5.20. 취득 · 2026.2.16. 15억 양도 · 개별주택가격 최초 공시 2005.4.30.)는 단건으로 계산해 이력에 저장했다.
같은 해에 다른 부동산도 양도했다면 연간 합산(다건)으로 신고해야 한다. 그런데 다건은 이 자산을 받지 않는다.

> 개별주택가격 미공시 환산취득가(영 §164⑦)는 단건 계산기에서만 지원됩니다.

## 2. 현행 실측 (2026-12-21 · `e3610ed06`)

### 2-1. 막는 곳·보내지 않는 곳

| # | 지점 | 위치 | 현행 |
|---|---|---|---|
| V-1 | ⑧ 화면 검증 | `lib/calc/multi-transfer-tax-validate.ts:179` | `phdFlagEffective(a)`면 `MULTI_PHD_UNSUPPORTED_MESSAGE`로 막는다 |
| V-2 | ④ 전송 | `lib/calc/multi-transfer-property-payload.ts:247-250` | `preHousingDisclosure`를 만들지 않는다(주석: 「⑭가 매핑하지 않으므로 전송하지 않는다」). 단건 ④는 `transfer-tax-api.ts:664`에서 `buildPreHousingDisclosurePayload`로 싣는다 |
| V-3 | ④ 취득시 기준시가 | `multi-transfer-property-payload.ts:309-312` | 환산이면 `standardPriceAtAcq`를 싣는다. 단건 ④는 PHD면 싣지 않는다(`transfer-tax-api.ts:418` `hasPre1990 \|\| usesPhd ? undefined`) |
| V-4 | ⑫ 서버 검증 | `lib/api/transfer-tax-schema-multi-refines.ts:78` | `preHousingDisclosure` 키가 있으면 같은 문구로 400 |
| V-5 | ⑭ 엔진 매핑 | `app/api/calc/transfer/multi/route-property-input.ts` | `preHousingDisclosure`를 옮기지 않는다. 단건은 `app/api/calc/transfer/engine-input.ts:449-454`(최초 고시일만 Date로) |

- 차단의 유래: F-12(`d7ff48a73`, 2026-09-19)가 「⑭가 옮기지 않는 키는 ⑫가 거부」로 막았다. 사유는 배관 미비였고, 3시점 산식이 합산에서 틀린다는 근거가 아니었다.
- ⑤ 입력 화면: 다건 건별 입력은 단건 마법사를 그대로 쓴다(`app/calc/transfer-tax/multi/MultiTransferSteps.tsx:27` `TransferTaxCalculator`). 그래서 3시점 칸·토글은 이미 다건 화면에 있다.

### 2-2. 🔴 막히지 않고 서버에서 400이 나는 경로 — 이월과세 × 증여자 취득가액 3시점 환산

⑧은 자산 토글(`usePreHousingDisclosure`)만 본다. 이월과세(증여) 자산이 「증여자 취득가액 환산 방식」으로 3시점(phd·apd)을 고르면 다른 술어(`carryoverPhdMode`, `lib/calc/phd-toggle-scope.ts:83`)를 탄다. 이 경로는 ⑧이 막지 않는다.

일회용 probe로 확인했다(주 자산 1건 · 증여자 1999.5.20. 매수 · 환산 방식 phd · 3시점 칸 모두 입력):

| | 단건 | 다건 |
|---|---|---|
| ⑧ | 오류 없음 | 오류 없음(`validateMultiSupportedMode` = null) |
| 응답 | 200 · 총세액 248,142,918 | **400** |

다건 400의 문구:

> 이월과세 환산취득가액은 취득시 기준시가가 필요합니다 / 양도시 기준시가가 필요합니다

원인: 다건 ④가 `preHousingDisclosure`를 싣지 않는다. 그래서 ⑫ `lib/api/transfer-tax-schema-required-refines.ts:343`의 「3시점 값이 없으면 기준시가 필수」 규칙이 걸린다.

다건 ④는 그 두 키를 자산 최상위가 환산일 때만 싣는다(`multi-transfer-property-payload.ts:309-315` `isEstimated` 조건). 이월과세 자산은 해당하지 않는다. 그래서 **어떤 입력으로도 통과할 수 없는 막다른 길**이다. 세액이 조용히 틀리지는 않는다.

(검토 정정: 초판은 「이 칸은 화면에 없다」고 했다. 화면을 확인하지 않은 서술이었다. 근거를 ④ 코드로 바꿨다.)

### 2-3. 막힘을 임시로 풀면 단건과 같다 (일회용 probe · 되돌림)

probe는 네 곳을 바꿨다.
- ⑧ 차단을 끔
- ④에 단건과 같은 빌더 `buildPreHousingDisclosurePayload`를 펼치고, PHD면 `standardPriceAtAcquisition`을 뺌
- ⑫ 거부 규칙을 끔
- ⑭에 `firstDisclosureDate`의 `toDate`를 추가

그다음 같은 폼을 단건 route와 다건 route로 돌렸다.

| # | 사례 | 단건 총세액 | 다건 총세액 |
|---|---|---|---|
| P-A | 단독 소유 · 2주택 · 3시점 | 248,142,918 | 248,142,918 |
| P-B | 건물만 본인(길음동 교재) | 110,149 | 110,149 |
| P-C | 토지만 본인 | 246,216,869 | 246,216,869 |
| P-D | 1세대 1주택 고가(표2) | 4,096,028 | 4,096,028 |
| P-S1 | 토지·건물 취득일 다름 · 신축 · 일괄 양도가액(#4559 시료) | 25,260,303 | 25,260,303 |
| P-S2 | 같은 시료 · 양도가액 구분 기재(#4559) | 22,560,939 | 22,560,939 |
| P-CO | 이월과세 × 증여자 3시점(2-2) | 248,142,918 | 248,142,918 |
| P-E | P-A + 일반 주택 1건 합산 | — | 359,022,918 |
| P-90 | 1990.8.30. 전 취득 주택(영 §164④ 토지등급 환산이 취득시 ㎡당 가액 598,517을 채움) | 316,824,025 | 316,824,025 |
| P-S50a | 단독 소유 · 지분 50% | 107,905,009 | 107,905,009 |
| P-S50b | 1세대 1주택 고가 · 지분 50% | 1,148,764 | 1,148,764 |
| P-R | 토지 2013 · 건물 2025 신축(파트 보유기간이 크게 다름) | 121,025,537 | 121,025,537 |

- P-E 손계산은 다건 값과 같다:
  - 소득금액 합 = 625,177,313 + 240,000,000 = 865,177,313
  - 기본공제 2,500,000을 빼면 과세표준 862,677,313
  - 862,677,313 × 42% − 35,940,000 = 326,384,471
  - 지방소득세 32,638,447을 더하면 **359,022,918**
- P-S1·S2는 다건 자산 echo의 토지·건물 양도가액(538,010,067 / 176,989,933 · 500,000,000 / 215,000,000)과 출처 `declared`도 단건과 같다.
- P-R은 두 파트 모두 70%가 적용됐다. 엔진이 주택 세율 기준일을 건물 쪽(2025.3.1.)으로 잡는다(`rateBasisRule`). 단건과 다건의 파트별 세율 키도 같다(`lossOffsetParts` 두 행 `rate:0.7`). 이 세율 기준일 규칙이 맞는지는 이 계획 범위 밖이다.
- **격자 실측**: 4곳을 모두 푼 상태로 기존 격자 `__tests__/calc/phd-non-estimated-method-axis.anchor.test.ts`(1,332셀)를 돌렸다.
  - 범위: 단건·함께 양도·다건 × 취득일 2 × 방식 8 × 지분 100/50 × 공동주택
  - D1~D4(⑧ 통과 ⇒ 400 아님 · 비환산이면 PHD 미전송 · 쌍둥이 동치 · 환산 불변): **위반 0**
  - 실패는 D5(「다건 환산 PHD는 막혀야 한다」) 24셀뿐이다. 옛 계약이라 뒤집을 대상이다(§6-3).
- **취득시 기준시가 동봉 실측**: 3시점 자산의 단건 본문에 `standardPriceAtAcquisition`을 더해 보내도 세액이 같다(건물만 110,149 · 단독 248,142,918). 따라서 ④ 「PHD면 기준시가를 빼기」는 세액에 닿지 않는 **본문 동치 항목**이다. 뮤테이션은 M-10 본문 단언만 잡는다.

### 2-4. 다건 결과 화면 — 자산별 신고서·상세명세서 (probe)

실제 화면과 같은 함수로 비교했다. 단건은 `buildRows(단건 결과)`, 다건은 `perPropertyFilingProps`와 같은 입력으로 `buildRows(breakdownToFilingResult(자산), …, filingTransferPriceOverride(자산))`을 불렀다.

| 항목 | 결과 |
|---|---|
| 합계 열 금액 13행 | P-A~D 모두 같음: 양도가액·취득가액·필요경비·전체/비과세/과세대상 양도차익·장특·보유/거주분·소득금액·감면후 |
| 토지·건물 열 | 단건은 2열(`split-2col`). 다건은 합계 1열(`single`) — **아래 Q-2** |
| 세율구분 코드 | 단건 「1-10」 · 다건 빈칸. **PHD가 아닌 일반 주택(대조 P)도 다건은 빈칸** — 다건 공통의 기존 문제(§7) |
| 상세명세서 | 다건에만 있는 집계 항목(차손 통산·기본공제 합계·비교과세) 외에는 차이 없음 |
| 합산 신고서 자산 열(`buildAggregateRows`) | PHD 자산 열의 금액 행(양도가액·취득가액·장특 등)은 단건 합계와 같다(P-A·B·C + 일반 주택). 날짜 행 「-」와 세액 행 빈칸은 **일반 주택 열도 같다**. probe가 화면의 날짜 표를 넘기지 않은 탓이라 PHD와 무관하다 |
| 3시점 상세 카드 | 다건 자산 echo에 `preHousingDisclosureDetail`이 실린다(`transfer-tax-aggregate-pickers.ts:52`). 다건 자산 카드가 `ValuationDetailCards`를 그리고, 공동주택 문구 축(`phdApartment`)도 넘긴다(`MultiTransferPropertyBreakdown.tsx:588-600`). 화면 렌더는 **확인 필요**(V-a · E2E) |

### 2-5. ⑧ 술어를 함께 읽는 곳

`validateMultiSupportedMode`를 읽는 곳은 화면 말고도 두 곳이 더 있다. 한 곳만 바꿔도 셋이 함께 바뀐다.

- **§104⑤ 크로스 재계산**(`lib/calc/cross-104-5-recalc.ts:81·90`): PHD 단건 이력도 다건으로 다시 계산하게 된다. 2-3에서 단건과 같은 값을 확인했다.
- **같은 날 주택 묶음 안내**(`lib/calc/same-day-housing-bundle.ts:34`): 안내 문구만 「다건에서 별도 건으로」 쪽으로 바뀐다.

## 3. 변경안

| 지점 | 파일 | 변경 |
|---|---|---|
| ⑧ | `lib/calc/multi-transfer-tax-validate.ts:179` | PHD 차단 3줄 삭제. 주석은 「막지 않는다 — ④⑫⑭가 단건과 같은 leaf」로 바꾼다(다른 해제 항목과 같은 형식) |
| ④ | `lib/calc/multi-transfer-property-payload.ts` | (1) `...buildPreHousingDisclosurePayload(primary, isMixed, form.transferDate)`를 펼친다. `isMixed`는 단건과 **같은 식**(`transfer-tax-api.ts:217` `assetKind === "housing" && isMixedUseHouse`)으로 만든다. 상수 `false`로 박지 않는다. 겸용은 ⑧·⑫가 막지만, 막힘이 풀리는 날 조용히 겸용에 일반 3시점 본문을 싣지 않게 하기 위해서다. (2) `standardPriceAtAcquisition` 조건에 `&& !usesPhd`를 넣는다(단건 `:418`과 같은 본문 · 세액 무영향 실측 2-3). (3) 주석 `:187-189`·`:247-250`의 「PHD는 보내지 않는다」를 고친다 |
| ⑫ | `lib/api/transfer-tax-schema-multi-refines.ts:78` | `preHousingDisclosure` 거부 규칙을 삭제한다. 키는 단건 shape에 이미 있다(`transfer-tax-schema-base-shape.ts:617`). F-12 키 분류 가드(`transfer.route.multi-key-coverage-f12.test.ts`)는 ⑭ 매핑(`p.preHousingDisclosure`)으로 분류가 옮겨 가 통과한다 |
| ⑭ | `app/api/calc/transfer/multi/route-property-input.ts` | `preHousingDisclosure: p.preHousingDisclosure ? { ...p.preHousingDisclosure, firstDisclosureDate: toDate(…, "preHousingDisclosure.firstDisclosureDate") } : undefined`. 단건과 같은 키이고, 신규 코드 `new Date` 금지 규칙대로 `toDate`를 쓴다 |
| 고아 정리 | `lib/calc/multi-transfer-support-messages.ts:30` | `MULTI_PHD_UNSUPPORTED_MESSAGE`가 쓰이지 않게 되므로 상수와 import 2곳을 지운다 |

- 엔진·⑤ 입력 화면·결과 카드는 바꾸지 않는다. 다건 건별 입력은 단건 마법사와 같은 화면이고, 엔진은 자산마다 단건 엔진을 부른다(2-3 동치).
- 이월과세 축(2-2)은 ④ 빌더가 이미 두 축의 합집합(`phdPayloadActive`)을 보므로 위 ④ (1)만으로 함께 풀린다(P-CO 실측).

### 3-1. 14 동기화 지점

| 지점 | 판정 |
|---|---|
| ①②③ 폼 상태·초깃값·정규화 | 변경 없음 — 기존 3시점 칸(`AssetForm.phd*`)을 그대로 쓴다 |
| ④⑬ 변환·본문 | 변경 — 위 ④ |
| ⑤ 입력 위젯 | 변경 없음 — 다건이 단건 마법사를 쓴다(2-1) |
| ⑥ 사이드바 | 변경 없음 — 표시는 E2E에서 기록만(V-b) |
| ⑦ 결과 카드 | 변경 없음 — 자산 echo·카드가 이미 있다(2-4) · 렌더는 V-a |
| ⑧ 검증 | 변경 — 차단 삭제. 3시점 칸 필수 검사는 건별 ⑧(`validateStep`)이 단건과 같이 한다 |
| ⑨⑩⑪ enum·컴패니언·취득일 fallback | 해당 없음 — 새 enum·날짜 키 없음 |
| ⑫ Zod | 변경 — 거부 규칙 삭제(키 정의는 단건 shape 공유) |
| ⑭ Route | 변경 — 위 ⑭ |

## 4. 케이스 매트릭스 (anchor로 고정)

기대값은 하드코딩하지 않고 **같은 폼의 단건 route 결과**로 정한다(헬퍼 `__tests__/calc/_helpers/single-multi-route-parity.ts`).

| # | 사례 | 현행 | 변경 후 |
|---|---|---|---|
| M-1 | 단독 소유 · 3시점 (P-A) | ⑧ 차단 | ⑧ 통과 · 다건 = 단건(총세액·양도차익·장특·자산 취득가액) |
| M-2 | 건물만 본인 (P-B 길음동) | ⑧ 차단 | 같음 = 110,149 |
| M-3 | 토지만 본인 (P-C) | ⑧ 차단 | 같음 |
| M-4 | 1세대 1주택 고가 (P-D) | ⑧ 차단 | 같음 · `lthdTable2OneHouseAxis` true |
| M-5 | 취득일 분리 · 구분 기재 (P-S2) | ⑧ 차단 | 같음 · 자산 echo 파트 양도가액 = 계약서 가액 |
| M-6 | 이월과세 × 증여자 3시점 (P-CO) | ⑧ 통과 → **400** | 200 · 같음 |
| M-7 | PHD 자산 + 일반 주택 2건 (P-E) | ⑧ 차단 | 200 · 각 자산의 양도차익·장특이 그 자산 단건과 같음 |
| M-8 | 부정 짝 — PHD 토글이 켜져 있지만 실가 모드(`phdFlagEffective` false) | 다건 허용 · PHD 미전송 | 그대로 — ④가 `preHousingDisclosure`를 싣지 않는다 |
| M-9 | 부정 짝 — 겸용주택 PHD | ⑧ 겸용 차단 | 그대로(겸용 차단이 먼저) |
| M-10 | ④ 본문 | 다건에 `preHousingDisclosure` 없음 | 다건 본문의 `preHousingDisclosure` = 단건 본문 값(`toEqual`) · `standardPriceAtAcquisition` 없음 |
| M-11 | 1990.8.30. 전 취득 주택 (P-90) | ⑧ 차단 | 같음 · 다건 본문 `landPricePerSqmAtAcquisition` = 단건(§164④ 파생값) |
| M-12 | 지분 50% (P-S50a·b) | ⑧ 차단 | 같음 |
| M-13 | 합산 신고서 PHD 자산 열 (M-7 결과) | ⑧ 차단 | 금액 행이 그 자산 단건 신고서 합계 열과 같다 |

- M-8은 실측했다: 실가 모드면 단건·다건 본문 모두 `preHousingDisclosure` 없음 · 총세액 347,391,000으로 같음.

## 5. 결정 필요

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q-1 | 범위 | (a) 자산 토글 + 이월과세 증여자 3시점(2-2 막다른 길) 함께 / (b) 자산 토글만 풀고, 이월과세 3시점은 ⑧이 문구로 막는다 | **(a)** — 같은 ④ 한 줄로 둘 다 풀린다(P-CO 실측). (b)는 ④에서 이월과세 축만 다시 빼는 조건과, ⑧에 이월과세 3시점 차단 술어·문구·anchor를 새로 둬야 한다 |
| Q-2 | 다건 자산별 신고서의 토지·건물 2열 | (a) 지금처럼 합계 1열 / (b) 3시점 자산만 2열로 | **(a)** — 다건의 다른 분리 자산(소유자 분리·취득일 분리)도 1열이 현행 동작이다. 어댑터(`breakdownToFilingResult`)가 `splitDetail`을 싣지 않고, 양도가액 override로 합계만 맞춘다(`MultiTransferPropertyBreakdown.tsx:181-191`). 합계 금액은 같다(2-4). 2열은 다건 분리 자산 전체의 별건이다 |
| Q-3 | 세율구분 코드 빈칸(2-4 · 다건 모든 자산 공통) | (a) 별건 / (b) 이번에 함께 | **(a)** — PHD와 무관하다(일반 주택도 빈칸 실측). 고칠 곳(어댑터가 `rateClause` 등을 싣는가)과 영향 범위를 따로 실측해야 한다 |

## 6. 작업 순서 (Q 결정 후 · 예상 2~3시간)

1. **anchor 먼저**(`__tests__/calc/multi-phd-164-7.anchor.test.ts`): M-1~M-13을 쓴다.
   - verify: 현행에서 M-1~M-7·M-10~M-13이 빨간색이고 M-8·M-9는 초록색인지
2. **④·⑫·⑭·⑧**: 3절 변경을 적용한다.
   - verify: anchor 전부 초록색 · `npx tsc --noEmit` 0건
3. **뒤집히는 기존 단언** — 착수 전 안전망 실측으로 확정한 목록(§8 P-0):
   - `__tests__/calc/phd-non-estimated-method-axis.anchor.test.ts` 격자 D5(`:309-311`): 계약을 「다건은 3시점 자산을 막지 않는다 · 비환산은 종전대로 차단 사유 없음」으로 바꾼다. D2 양성 대조(`:285` `c.path !== "multi"`)에 다건을 넣는다(다건 본문에도 PHD 키가 있어야 한다).
   - 같은 파일 Q-6 개별 테스트(`:105-111`): `est.multiBlock`을 null + 200으로 바꾼다.
   - `__tests__/lib/calc/multi-transfer-api-sync.test.ts` H-2 차단 모드 표의 `["PHD(환산)", …]` 행(`:237`): 차단 목록에서 빼고, 「차단 사유 없음」 단언으로 옮긴다(같은 파일 `:274` 비환산 테스트 옆).
   - `__tests__/api/transfer.route.multi-single-only-keys-f12.anchor.test.ts:312` F12-R2(PHD 400 기대): 「200」으로 바꾼다. 이 테스트는 ⑫ 거부를 지킨다(⑧만 지웠을 때는 초록, 4곳을 다 풀면 빨강 — 실측).
   - `__tests__/calc/owner-split-phd-lthd-table1.anchor.test.ts:173` 주석을 고친다(「다건은 PHD를 막는다」가 틀리게 된다).
   - verify: `npx vitest run multi phd same-day cross-104`(파일명 필터 · 284파일) + `npx vitest run __tests__/tax-engine/transfer/`
4. **뮤테이션**: 하나씩 되돌리고 무엇이 빨개지는지 본다.
   - ⑧ 복원 → M-1~M-7
   - ④ 빌더 제거 → M-1(400)·M-10
   - ④ 기준시가 제외 제거 → M-10만(세액 무영향 실측 2-3)
   - ⑫ 복원 → M-1(400)·F12-R2
   - ⑭ 제거 → M-1(세액 불일치 또는 400 — 착수 때 기록)
5. **E2E**(`e2e/multi-phd-164-7.spec.ts`): 길음동 단건 + 일반 주택 단건 2건을 다건 store에 시드하고 「세액 계산」까지 간다. 확인할 것:
   - 200 응답
   - 막힘 문구 0건
   - 결과 화면 총세액
   - 길음동 자산 카드에 3시점 상세 카드가 렌더되는지(2-4 확인 필요)
6. **이력 저장은 하지 않는다**(검토 정정): 초판은 「길음동 + 일반 주택 1건을 합산해 사용자 이력에 저장」을 넣었다. 그런데 교재에는 둘째 자산이 없어서 지어낸 조합이 사용자 이력에 남는다. 「문제 풀이 저장」 규칙은 교재 문제를 풀 때의 규칙이다. 화면 확인은 5의 E2E가 맡는다.

## 7. 범위 밖 · 확인 필요

- **다건 자산별 신고서 「세율구분 코드」 빈칸**(Q-3) — 다건 모든 자산 공통. 실측 대조 P(일반 주택): 단건 「1-10」, 다건 빈칸.
- **단건 3시점 신고서의 「장기보유특별공제 코드 (부표1 ⑯)」 빈칸**: 단건 `split-2col` 신고서에서 이 행이 비었다(다건 1열은 「02」·「01」). 의도된 것인지 **확인 필요**. 이번 범위 밖이다.
- 다건 자산 카드 사이드바(⑥)의 3시점 환산 취득가액 표시: E2E에서 화면으로 보고 기록만 한다(V-b).
- P-R의 주택 세율 기준일(토지 파트도 건물 신축일 기준 70%) 규칙의 법령 근거: 단건 엔진의 기존 판정이라 이 계획 범위 밖이다. 다건은 단건과 같다.
- 겸용주택 PHD(`mixedUse.preHousingDisclosure`)는 겸용 차단이 그대로 막는다.

### 7-1. 미검증 레지스터

| ID | 항목 | 설계 영향 | 검증 방법 | 상태 |
|---|---|---|---|---|
| V-a | 다건 결과 화면에 3시점 상세 카드가 실제로 그려지는가 | 없음 — 카드·echo·props는 있다(2-4). 안 그려지면 ⑦ 별도 수정 | E2E(§6-5) | ✅ 2026-12-21 `e2e/multi-phd-164-7.spec.ts` MPHD-E1 — 「개별주택가격 미공시 취득 환산 (소득세법 시행령 §164⑦)」 카드 DOM 존재 |
| V-b | 다건 자산 카드 사이드바(⑥) 표시 | 없음 — 세액 무관, 기록만 | E2E 화면 | ⏳ 미확인 — E2E는 시드한 결과 화면만 보고 입력 단계 사이드바는 보지 않았다 |
| V-c | ⑭ 제거 뮤테이션이 잡히는가 | 없음 | §6-4 | ✅ 11건 실패(§9 P-5) |

설계를 바꿀 수 있는 미검증은 없다.

## 8. 자가 검토 기록 (2026-12-21 · 1회)

### P-0 착수 전 안전망 실측

⑧ 차단 3줄만 지우고 `npx vitest run multi phd same-day cross-104`(284파일 · 3,182건)를 돌렸다. **3건 실패**했다.

- 격자 D5
- 격자 Q-6
- `multi-transfer-api-sync` H-2

이 차단을 지키는 계약은 실재한다. 초판 §6-3은 이 중 **하나도 적지 않았다**. 대신 ⑫를 지키는 F12-R2만 적었다. → §6-3 목록 정정.

### 검토 표

| # | 카테고리 | 우선 | 위치 | 문제 | 정정 |
|---|---|---|---|---|---|
| R-1 | 누락 | High | §6-3 | 차단을 단언하는 기존 테스트 3건(D5·Q-6·H-2)이 목록에 없었다(P-0 실측) | 목록 추가 · D2 양성 대조에 다건 포함 |
| R-2 | 누락 | High | §4 | 1990.8.30. 전 취득 주택(§164④ 브리지)·지분 50%·합산 신고서 자산 열이 매트릭스에 없었다 | P-90·P-S50·합산 열 실측(모두 단건과 같음) → M-11~M-13 추가 |
| R-3 | 오류 | Medium | §2-2 | 「이 칸은 화면에 없다」 — 화면을 확인하지 않은 서술 | 근거를 ④ 코드(`:309-315` `isEstimated` 조건)로 교체 |
| R-4 | 판정 정정 | Medium | §6-4 | 「④ 기준시가 제외가 세액에 닿지 않으면…」(미확인 가정) | 동봉 실측: 세액 불변 → 본문 동치 항목으로 확정 · 뮤테이션 대상은 M-10뿐 |
| R-5 | 오류 | Low | §5 Q-2 | 「의도된 설계다」 — 주석은 한계를 설명할 뿐 의도를 말하지 않는다 | 「현행 동작 · override로 합계만 맞춤」으로 교체 |
| R-6 | 개선 | Low | §5 Q-1 | (b)를 「일이 더 많다」로만 평가 | 필요한 작업(④ 조건·⑧ 술어·문구·anchor)을 적시 |
| R-7 | 개선 | Medium | §3 ④ | `isMixed=false` 상수 | 단건과 같은 식 사용 |
| R-8 | 누락 | Medium | §3 | 14 동기화 지점 판정 없음 | §3-1 표 추가(⑤는 같은 마법사 실측) |
| R-9 | 정책 | Medium | §6-6 | 교재에 없는 둘째 자산을 지어내 사용자 이력에 저장 | 삭제 — E2E가 화면 확인 |
| R-10 | 누락 | Low | §2-1 | 차단 유래(F-12 배관 미비) 미기재 | 추가 |
| R-11 | 증거 보강 | — | §2-3 | 4곳 다 푼 상태의 격자(1,332셀) D1~D4 위반 0 | 추가 |

### 판정

- 뒤집힘: R-3·R-4·R-5 · 정책 위반 정정 R-9
- 미해소 Critical/High 0 · 설계 영향 V-n 0 → **clean**
- 남은 것: 사용자 결정 Q-1~Q-3

probe 원본(되돌림): `/private/tmp/claude-501/s/141161938772/scratchpad/zz-probe-multi-phd.test.ts` · `probe-gate-lift.diff`

## 9. 구현 기록 (2026-12-21)

결정: Q-1 (a) 자산 토글 + 이월과세 증여자 3시점 함께 · Q-2 (a) 다건 자산별 신고서 합계 1열 유지 · Q-3 (a) 세율구분 코드 빈칸은 별건.

### 변경

| 지점 | 파일 | 내용 |
|---|---|---|
| ⑧ | `lib/calc/multi-transfer-tax-validate.ts` | PHD 차단 삭제 · 「차단하지 않는다」 주석 · 고아 import 2개 삭제 |
| ④ | `lib/calc/multi-transfer-property-payload.ts` | `buildPreHousingDisclosurePayload(primary, 단건과 같은 isMixed 식, transferDate)` 펼침 · PHD면 `standardPriceAtAcquisition` 미전송 · 주석 정정 |
| ⑫ | `lib/api/transfer-tax-schema-multi-refines.ts` | `preHousingDisclosure` 거부 규칙·import 삭제 |
| ⑭ | `app/api/calc/transfer/multi/route-property-input.ts` | `preHousingDisclosure` 매핑(최초 고시일 `toDate`) |
| 고아 | `lib/calc/multi-transfer-support-messages.ts` | `MULTI_PHD_UNSUPPORTED_MESSAGE` 삭제 |

### 테스트

- 신규 anchor `__tests__/calc/multi-phd-164-7.anchor.test.ts` 14건(M-1~M-13 · M-5 2건). 현행에서 12건 빨강 · M-8·M-9 초록 → 변경 후 14건 초록.
- 뒤집은 기존 단언:
  - `phd-non-estimated-method-axis.anchor.test.ts`: Q-6 · D2(다건 포함) · D5. D5에는 「환산 다건 셀 총세액 = 같은 축 단건 셀」 parity를 추가했다. 31건 통과.
  - `multi-transfer-api-sync.test.ts`: H-2 표의 「PHD(환산)」 행 → 통과 테스트로 이동.
  - `transfer.route.multi-single-only-keys-f12.anchor.test.ts`: F12-R2 → 200.
  - `owner-split-phd-lthd-table1.anchor.test.ts`: 주석만.
- 뮤테이션(하나씩 되돌림 · anchor + F12 + api-sync 69건 기준):

| P | 되돌린 것 | 실패 |
|---|---|---|
| P-1 | ⑧ 차단 복원 | 9건(M-1~M-5·M-11·M-12 · api-sync 통과 테스트). M-6(이월과세)은 종전 ⑧도 막지 않았으므로 초록 — 예상대로 |
| P-2 | ④ 빌더 제거 | 12건(M-1~M-7·M-10~M-13) |
| P-3 | ④ 기준시가 제외 제거 | **M-10 1건만** — 세액 무영향 실측(2-3)과 같다 |
| P-4 | ⑫ 거부 복원 | 12건(F12-R2 포함) |
| P-5 | ⑭ 제거 | 11건 — V-c 해소(M-1~M-13 중 11건이 잡는다) |

### E2E

- `e2e/multi-phd-164-7.spec.ts` MPHD-E1(워크트리 포트 3147 · headless): 3시점 주택 + 아파트 다건 → 차단 문구 0 · 200 · 본문 `preHousingDisclosure` 있음 · `standardPriceAtAcquisition` 없음 · 결과 화면 3시점 환산 카드 존재. 통과(12.3s).
- 사람이 브라우저로 직접 한 수동 확인은 아니다.
- **CI에서 잡힌 누락(정정)**: 기존 E2E `e2e/transfer-phd-non-estimated-mode.spec.ts` PH-6(「환산 + PHD면 다건이 막는다」)이 CI E2E 9/12에서 실패했다. 착수 전 안전망 실측(§8 P-0)은 vitest만 돌렸고 E2E는 보지 않았다.
  - PH-6을 「환산 + PHD도 다건 200 · 본문에 3시점 값」으로 뒤집었다.
  - 교훈: 차단 해제 작업의 안전망 실측에는 `grep -rl "<차단 문구>" e2e/`도 포함한다.
