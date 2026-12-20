# 사이드바 환산취득가 미리보기 — §164⑨ 양도당시 기준시가 특례 누락 수정 계획서

- 작성: 2026-12-21
- 상태: 계획(Do 전)
- 범위: 양도세 입력 화면 좌측 요약(사이드바)의 **계산 전** 취득가액·필요경비 미리보기. 세액(엔진·API)은 바꾸지 않는다.

## 1. 증상

공주 나대지 협의매도 문제(환산취득가, 2026-12-21)를 이력에서 다시 열면 사이드바 취득가액이 **150,000,000**으로 보인다. 결과 화면과 엔진의 환산취득가액은 **210,000,000**이다.

| 값 | 사이드바(계산 전) | 엔진(계산 후) |
|---|---|---|
| 양도가액 | 700,000,000 | 700,000,000 |
| 취득시 기준시가 | 150,000,000 | 150,000,000 |
| 양도시 기준시가(환산 분모) | **700,000,000** (공시지가 1,400,000 × 500㎡) | **500,000,000** (§164⑨1호 — 공시지가·보상가액·보상 기초 중 최소 1,000,000 × 500㎡) |
| 환산취득가액 | **150,000,000** | **210,000,000** |

계산 결과·세액·신고서는 엔진 값이라 맞다. 틀린 것은 입력 화면 사이드바뿐이다(계산 전·이력에서 다시 연 직후처럼 `result`가 없을 때).

## 2. 원인

`lib/stores/transfer-per-asset-summary.ts:543-552`(`canPreviewEstimated` 분기)가 환산취득가를 직접 계산하면서 분모로 `previewStdPriceAtTransfer()`(§164⑧ 동일조정기간만 반영)를 쓴다.

엔진은 같은 분모에 **소득세법 시행령 §164⑨**(원문 확인 2026-12-21 — 「다음 각 호의 가액이 … 가액보다 낮은 경우 그 차액을 … 차감하여 양도 당시 기준시가를 계산한다」)를 한 번 더 적용한다:

- 엔진 경로: `calcTransferGain`(`lib/tax-engine/transfer-tax-helpers.ts:345-353`) → `resolveConversionDenominatorAtTransfer`(`lib/tax-engine/transfer-tax-expropriation-valuation.ts:399-449`)
  - 1호 원/㎡ 트랙(토지·건물): min(양도시 ㎡당 기준시가, ㎡당 보상가액, 보상 산정 기초 ㎡당 기준시가) × 면적
  - 1호 주택 총액 트랙: min(개별주택가격, 보상액 총액, 보상 기초 총액)
  - 2호 공매·경락: min(양도시 기준시가 총액, 공매·경락가액)
- 사이드바는 이 함수를 부르지 않는다 → §164⑨가 발동하는 모든 경우에 분모가 커져 환산취득가가 **작게** 보인다.

순서: 엔진은 §164⑧ 정규화(STEP 0.47) 뒤에 §164⑨를 적용한다(`lib/tax-engine/transfer-tax-same-period-step.ts:21-25`). 사이드바도 `previewStdPriceAtTransfer()` 결과를 §164⑨ 입력의 `standardPriceAtTransfer`로 넘기면 같은 순서가 된다.

## 3. 같은 오류 전수 확인 (실측 2026-12-21)

throwaway vitest probe로 `computeTransferPerAssetSummary(form, null)`과 엔진 leaf를 같은 입력으로 대조했다(probe 삭제).

| # | 경우 | 사이드바 | 엔진 | 판정 |
|---|---|---|---|---|
| C-1 | 토지 수용 §164⑨1호(공주 문제) | 150,000,000 | 210,000,000 | 🔴 실측 |
| C-2 | 토지 공매·경락 §164⑨2호(경락가 500,000,000) | 150,000,000 | 210,000,000 | 🔴 실측 |
| C-3 | 주택 수용 총액 트랙(보상 기초 500,000,000) | 150,000,000 | 210,000,000 | 🔴 실측 |
| C-4 | 건물(토지 제외) 수용 원/㎡ 트랙 | 150,000,000 | 분모 500,000,000 → 210,000,000 | 🔴 실측 |
| C-5 | 상가·오피스텔 수용(`previewCommercialBuildingEstimated`) | 378,787,877 (수용 입력 유무와 무관하게 같은 값) | 1,136,363,631 (`chosenPerSqm` 1,000,000) | 🔴 실측 — 프리뷰 입력 화이트리스트(`lib/calc/transfer-estimated-preview.ts:103-125`)에 `transferCause`·`compensationPerSqm`·`compensationBasisStdPrice`가 없다 |
| C-6 | 일반건물 수용(`previewGeneralBuildingEstimated`) | — | — | 🟠 코드 확인만 — 프리뷰 payload(`:162-167`)에 수용 4필드가 없다. route는 `estimatedPayloadOf`(`app/api/calc/transfer/general-building-route-helper.ts:179-195`)에서 주입한다. 실행 확인은 Do의 anchor로(V-1) |

영향 없음(확인):

- 계산 후(`result` 있음) — 단건은 `singleResult.estimatedBase`(엔진 값)를 읽는다.
- 다건·다필지·토지/건물 별개 취득·겸용 — 환산 프리뷰가 없어 「계산 후 표시」다.
- `computeTransferSummary`(`lib/stores/calc-wizard-store.ts:411`) — 같은 식이 있지만 화면 소비처가 없다(`components/calc/transfer/CLAUDE.md` 「사이드바 요약」). 이번 범위 밖(언급만).
- 함께 양도 컴패니언 서버 경로 `bundled-apportionment.ts:227-243`(`adjustedAcq`) — 같은 식으로 `§164⑨` 없이 계산하지만, 컴패니언 엔진 입력이 `useEstimatedAcquisition: true`라 엔진이 환산취득가를 §164⑨로 다시 계산한다(`transfer-tax-helpers.ts:345`). 세액 영향 없음으로 보이나 **확인 필요**(V-2).

## 4. 수정 방향

원칙: 사이드바가 산식을 다시 만들지 않고 **엔진 leaf와 ④ 빌더를 그대로 부른다**(3중 패턴 — 표시 = 계산).

### D-1 단건 공통 경로 (C-1~C-4)

`transfer-per-asset-summary.ts` `canPreviewEstimated` 분기:

```ts
const stdTransfer = previewStdPriceAtTransfer(a, formData.transferDate);           // §164⑧ (기존)
const { denominator } = resolveConversionDenominatorAtTransfer({                   // §164⑨ (추가)
  propertyType: primaryEnginePropertyType(a),                                       // ④와 같은 leaf
  useEstimatedAcquisition: true,
  transferDate: <UTC 자정 Date>,
  standardPriceAtTransfer: stdTransfer,
  ...buildExpropriationInput(a, formData.transferDate),                             // ④ 단일 소스
});
acqPrice = calculateEstimatedAcquisitionPrice(sale, stdAcq, denominator);
```

- `buildExpropriationInput`(`lib/calc/transfer-tax-api-helpers.ts:440`)은 ④가 쓰는 함수다 — 자산 종류 게이트·보이는 칸만 싣는 게이트(`exprCompensationSendGates`)가 그대로 따라온다.
- `primaryEnginePropertyType`(`:417`)도 ④와 같은 leaf.
- 날짜는 `lib/tax-engine/utc-date` 규약(UTC 자정)으로 만든다.
- 필요경비(개산공제)는 취득시 기준시가 기반이라 바뀌지 않는다.
- import 의존: `lib/stores` → `lib/calc` 의존이 이미 있다(`transfer-estimated-preview`). 순환 여부는 tsc·vitest로 확인.

### D-2 상가 프리뷰 (C-5)

`previewCommercialBuildingEstimated`의 엔진 입력에 `buildExpropriationInput(asset, form.transferDate)`의 수용 필드(`transferCause`·`compensationPerSqm`·`compensationBasisStdPrice`)를 펼친다. CB STEP(`transfer-tax-commercial-step.ts:74-95`)이 읽는 필드와 같다 — 파일 머리 주석의 「읽는 필드가 늘면 여기도 함께 늘려야 한다」 지점.

### D-3 일반건물 프리뷰 (C-6)

route의 `estimatedPayloadOf` 수용 주입(transferCause·expropriationNoticeDate·compensationPerSqm·compensationBasisStdPrice)을 순수 함수로 빼서 route 2곳(`general-building-route-helper.ts:179`·`general-building-part-cards.ts:137`)과 프리뷰가 같이 쓴다. 프리뷰 쪽 값은 ④가 route로 보내는 것과 같은 소스(`buildExpropriationInput`)에서 만든다.

## 5. 검증 계획

| # | 단계 | 확인 |
|---|---|---|
| 1 | anchor 먼저(Pre-Do) — C-1~C-5 각각 「사이드바 = 엔진」 단언 | 수정 전 FAIL(150,000,000 ≠ 210,000,000) 확인 |
| 2 | D-1~D-3 구현 | anchor PASS |
| 3 | 대조군 — 수용·공매 아님(일반 양도) | 150,000,000 그대로(회귀 0) |
| 4 | §164⑧ 동일조정기간 + 수용 동시 | 엔진 순서(⑧ → ⑨)와 같은 값 |
| 5 | 보상 칸이 숨겨진 조건(2009.2.4. 전 양도 등) | ④ 게이트와 같이 특례 미적용 |
| 6 | `npx tsc --noEmit` · `npx vitest run __tests__/calc/ __tests__/stores/ __tests__/tax-engine/transfer/` | 0건 · 통과 |
| 7 | 브라우저 — 공주 문제 이력 다시 열기 | 사이드바 취득가액 210,000,000 |

## 6. 확인 필요 (V)

- **V-1** 일반건물 수용(C-6) 사이드바 값 — 코드로만 확인. anchor로 실측 후 D-3 착수.
- **V-2** 함께 양도 컴패니언 `adjustedAcq`(`bundled-apportionment.ts:237`) — 엔진이 환산을 다시 하므로 세액 무영향으로 보인다. `acquisitionPrice`를 읽는 엔진 지점이 18곳이라 환산 모드에서 그 값을 읽는 곳이 없는지 확인한다. 있으면 별건으로 보고.
- **V-3** 일반건물 프리뷰 payload에 `ownershipRatio`도 없다(route는 주입). 지분 일반건물 환산 사이드바가 엔진과 같은지 별건으로 확인 — 이번 범위 밖.

## 7. 범위 밖

- `computeTransferSummary` 같은 식(화면 소비처 없음).
- 결과 화면·신고서·PDF(엔진 값 사용 — 정상).
