# 다건(연간 합산) — 의제취득일 전 매수 자산, 비교할 실지거래가액이 없으면 받기

- 작성: 2026-12-21 · 상태: **구현 완료 — §8(⑧ 좁힘) 뒤 §9(후속: 실가 비교·분리 파트·일반건물까지 다건 지원)로 차단 전부 해제** · 사용자 결정 2026-12-21: Q-1~Q-3 권장안 + 분리 파트·Q-3 후속 진행
- 선행 계획서: [realestate-pre-deemed-purchase-176-2-4.plan.md](realestate-pre-deemed-purchase-176-2-4.plan.md) Q-11 (b) — 「대상 자산이면 다건에서 차단」. 이 계획은 그 차단을 **②를 산정할 수 없는 입력에 한해** 푼다.

## 1. 발단 (실제 문제 풀이에서 막힘)

교재 문제: 같은 해 토지 2필지 양도.

| | 장승포동 24 농지 | 토평동 216 감환지 |
|---|---|---|
| 양도일 | 2026.01.12. | 2026.03.25. |
| 취득 | 1975.05.24. 매매 · **취득가액 불명** → 환산 | 1995.02.18. 매매 · 환산 |
| 단건 결정세액 | 91,607,433 | 45,882,624 |

- 단건 2건은 이력에 저장됐다.
- 이력 「합산」으로 다건 화면에 넣고 「세액 계산」을 누르면 장승포동 건 때문에 막힌다. 막히는 문구:
  > "양도 1번": 의제취득일(1985.1.1.) 전 매수 자산의 취득가액 비교(소득세법 시행령 §176조의2④)는 단건 계산기에서만 지원됩니다.
- 실지거래가액을 모르니 ②는 산정할 수 없고 ①(환산)만 남는다. 그래서 다건이 막을 이유가 없는데도 막힌다.

## 2. 현행 실측 (2026-12-21 · origin/master `8b6ebfaa1`)

| # | 확인한 것 | 방법 | 결과 |
|---|---|---|---|
| V-1 | 엔진은 환산·감정·매매사례 모드에서 실가 칸이 비면 §176조의2④ STEP을 아무것도 하지 않는다 | `lib/tax-engine/transfer-pre-deemed-purchase.ts` 비실가 모드의 `actualBase`는 `pd.actualPrice ?? 0`이고, `if (!(actualBase > 0)) return undefined` | 코드상 no-op |
| V-2 | V-1을 수치로 확인 | 장승포동 단건 요청(`a-req.json`)에서 `preDeemedPurchase`만 빼고 `/api/calc/transfer`에 POST해 응답 전체를 비교 | **응답 키 차이 0개** · 결정세액 91,607,433 같음 |
| V-3 | 엔진의 다른 곳은 `originalAcquisitionDate`를 읽지 않는다(일반건물 진입 변환 제외) | `grep originalAcquisitionDate lib/tax-engine` | `general-building-entry.ts`의 날짜 변환뿐(일반건물은 이 계획 범위 밖) |
| V-4 | 다건 ④(`buildPropertyPayload`)는 원래 `preDeemedPurchase`를 싣지 않는다. 1990 전 토지 환산·자경 편입·비사업용 토지 판정 입력은 싣는다 | 일회용 vitest probe로 이력 두 건의 payload를 만들어 확인 | `preDeemedPurchase` 없음 · `pre1990Land`·`reductions[self_farming 편입]`·`isNonBusinessLand` 있음 |
| V-5 | V-4 payload를 서버 다건 라우트에 직접 보내면 계산된다(⑫ 통과) | `curl POST /api/calc/transfer/multi` | 200 · 과세표준 717,497,037 · 산출 265,408,755 · 감면 1억 · **결정 165,408,755** · 기납부 정산 추가납부 73,801,322 — 손계산과 같음 |
| V-6 | 막는 곳은 ⑧ `validateMultiSupportedMode` 한 곳뿐이다(서버 ⑫는 `preDeemedPurchase` 키가 **있을 때만** 거부하는데 ④가 보내지 않는다) | `lib/calc/multi-transfer-tax-validate.ts:145` · `lib/api/transfer-tax-schema-multi-refines.ts:75` | 확인 |
| V-7 | ⑧ 술어를 읽는 곳은 3곳이다: 다건 화면, §104⑤ 크로스 재계산(`cross-104-5-recalc.ts:81·90`), 같은 날 주택 묶음 안내(`same-day-housing-bundle.ts:34`) | grep | 셋 다 같은 술어를 읽으므로 한 곳만 고치면 함께 바뀐다(3중 패턴 유지) |

## 3. 변경안

⑧ 한 곳만 좁힌다(`lib/calc/multi-transfer-tax-validate.ts:145`):

```
차단 = isPreDeemedPurchaseAsset(a) && !preDeemedNoCompareInMulti(a)

preDeemedNoCompareInMulti(a) =
     a.assetKind !== "general_building"         // 일반건물은 실가 모드 전용(②가 늘 있다)
  && !preDeemedSplitPart(a)                     // 토지·건물 취득일 분리 파트 비교 — Q-1
  && preDeemedPurchaseUsesCompareActual(a)      // 환산·감정·매매사례 모드(실가 모드면 ②가 늘 산정된다)
  && !(parseAmount(a.preDeemedActualPrice) > 0) // 「함께 견줄 실가」 칸이 비었다
```

- 술어는 `lib/calc/transfer-pre-deemed-purchase-form.ts`에 둔다. 판정 술어를 한 곳에 두는 기존 규약을 따른다.
- ④·⑫·⑭·엔진은 바꾸지 않는다. ④는 원래 이 입력을 보내지 않고(V-4), 보내지 않아도 결과가 같다(V-2).
- 실가를 넣었거나 실가 모드이거나 분리 파트이면 **지금처럼 막는다**. 이때 ②가 들어가야 하는데 ④·⑭가 옮기지 않으므로, 계산하면 조용히 과소 취득가액이 된다(선행 Q-11의 근거는 그대로 유효).
- 매수일이 정확히 1985.1.1.인 실제 매수도 지금은 `isPreDeemedPurchaseAsset`이 참이라 막힌다. 실가 모드가 아니면 이번 변경으로 함께 풀린다(②가 적용되지 않는 날짜라 맞다).

## 4. 케이스 매트릭스

| # | 자산 | 산정방식 | 실가 칸 | 분리 파트 | 기대 |
|---|---|---|---|---|---|
| M-1 | 토지 1975 매매 | 환산 | 빔 | 없음 | **허용** · 단건 결정세액과 같음 |
| M-2 | 토지 1975 매매 | 환산 | 입력 | 없음 | 차단(현행 문구 또는 Q-2) |
| M-3 | 토지 1975 매매 | 실가 | — | 없음 | 차단 |
| M-4 | 토지 1975 매매 | 감정 / 매매사례 | 빔 | 없음 | 허용 |
| M-5 | 주택 1980 매매(토지·건물 같은 날) | 환산 | 빔 | 없음 | 허용 |
| M-6 | 주택, 토지만 1985 전(분리) | 환산 | 빔 | 토지 | 차단(Q-1 a) |
| M-7 | 일반건물 1985 전 매수 | 실가 | — | — | 차단(현행) |
| M-8 | 토지 1990 매매 | 아무거나 | — | — | 대상 아님(현행 null) |

## 5. 결정 필요

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q-1 | 분리 파트(토지·건물 취득일이 다르고 한쪽만 1985 전)도 풀까 | (a) 이번엔 막아 둔다 / (b) 함께 푼다 | **(a)** — 다건 ④가 분리 파트 입력을 단건과 같이 옮기는지 실측하지 않았다(확인 필요). 범위를 작게 둔다 |
| Q-2 | 계속 막는 경우(M-2·M-3·M-6)의 문구 | (a) 다건에서 계산하는 방법을 덧붙인다: 「실지거래가액을 넣어 ②와 비교하는 경우는 단건 계산기에서만 됩니다. 실지거래가액을 모르면 그 칸을 비우면 다건에서 계산됩니다.」 / (b) 현행 유지 | **(a)** — 막다른 길이 아니라 갈 길을 알려 준다. 단, M-3(실가 모드)에서는 「칸을 비우라」가 맞지 않으므로 문구를 둘로 나눈다 |
| Q-3 | 실가를 넣은 자산(②)까지 다건에서 계산하게 할까(④·⑭에 `preDeemedPurchase` 연결 + ⑫ 규칙 해제) | (a) 별건 / (b) 이번에 함께 | **(a)** — ④·⑫·⑭·결과 카드 4곳이 바뀌는 별도 작업이다. 이번 건은 ⑧ 한 줄짜리라 섞지 않는다 |

## 6. 작업 순서 (Q 결정 후)

1. **anchor 먼저**: `__tests__/components/pre-deemed-purchase-ui.anchor.test.tsx` 「다건 계산기 차단」 describe에 M-1~M-8을 추가한다. 이때 M-1·M-4·M-5는 현행에서 실패해야 한다.
   - verify: 현행에서 M-1이 빨간색인지
   - 기존 단언 `LAND()`(실가 모드 · 1억)는 차단 그대로여서 뒤집히지 않는다
2. **술어·⑧**: 술어 `preDeemedNoCompareInMulti`를 추가하고 `validateMultiSupportedMode:145`를 바꾼다. Q-2 (a)면 문구를 상수 2개로 나눈다(`multi-transfer-support-messages.ts`).
   - verify: `npx vitest run __tests__/components/pre-deemed-purchase-*.tsx __tests__/calc/`
3. **엔진 동치 anchor**: M-1 입력으로 단건 엔진(`preDeemedPurchase` 있음/없음)과 다건 집계 엔진의 자산별 결과가 같은지 고정한다(V-2·V-5를 테스트로).
   - verify: 결정세액·취득가액·필요경비·장기보유특별공제가 같다
4. **E2E**: 단건 이력 2건(M-1 토지 + 일반 토지)을 시드하고, 이력 「합산」에서 다건으로 들어가 「세액 계산」까지 간다.
   - verify: 200 응답과 결과 화면 결정세액
   - 문구 E2E: 실가 입력 자산(M-2)은 막히고 Q-2 문구가 보이는지
5. **문서**: 선행 계획서 Q-11 행에 「2026-12-21 이 계획으로 ② 미산정 입력은 허용」 각주를 단다.

## 7. 범위 밖 · 확인 필요

- 실가 입력 자산의 다건 지원(Q-3 a면 별건).
- 분리 파트·PHD(Q-1 a면 별건). 다건 ④가 분리 파트 입력을 옮기는지는 **확인 필요**.
- 다건 자산 카드 사이드바(⑥) 표시: `transfer-per-asset-summary.ts:379` `pdPending`은 실가 칸이 비어도 계산 전 「계산 후 확정」을 보인다. 단건도 같은 동작이고 세액과는 무관하다. 다건 카드에서도 같은지는 E2E에서 화면으로 보고 기록만 한다.

## 8. 구현 기록 (2026-12-21)

- 술어 `preDeemedNoCompareInMulti` — `lib/calc/transfer-pre-deemed-purchase-form.ts`. ⑧ `validateMultiSupportedMode`가 읽는다.
- 문구(Q-2 a): 실가 칸 입력 → `MULTI_PRE_DEEMED_COMPARE_ACTUAL_ENTERED_MESSAGE`(칸을 비우면 다건에서 계산) · 실가 모드 → `MULTI_PRE_DEEMED_ACTUAL_MODE_MESSAGE` · 일반건물·분리 파트 → 종전 `MULTI_PRE_DEEMED_PURCHASE_UNSUPPORTED_MESSAGE`(서버 ⑫와 같은 문구).
- anchor: `__tests__/components/pre-deemed-purchase-ui.anchor.test.tsx` M-1~M-6·M-8(현행에서 7건 red 확인 후 green) · 엔진 동치 `__tests__/calc/multi-pre-deemed-no-compare.anchor.test.ts`(단건 있음·없음·다건의 취득가액·필요경비·양도차익·장기보유특별공제·결정세액이 같음).
- E2E: `e2e/multi-pre-deemed-no-compare.spec.ts` MPD-E1(200 · 본문에 `preDeemedPurchase` 없음) · MPD-E2(실가 칸 입력 → 막힘 · 안내 문구).
- 실측 메모: 1990.8.30. 전 토지 환산은 다건 ⑫가 `standardPriceAtAcquisition`을 요구한다(단건 route는 `pre1990Land`로 채운다). 화면은 그 칸을 채워 두므로(장승포동 이력 1,263,171) 이번 범위의 차단 사유는 아니다 — 픽스처는 화면 값과 같게 칸을 채웠다. 칸이 빈 옛 저장값이 다건에서 막히는지는 **확인 필요**.

## 9. 후속 구현 — 실가 비교(Q-3)·분리 파트(Q-1)·일반건물까지 다건 지원 (2026-12-21)

사용자 결정: 「권장안으로 진행하고 후속으로 토지·건물 다른 경우와 Q-3 진행」. §7 「확인 필요」였던 「다건 ④가 분리 파트 입력을 옮기는가」를 실측했다.

| # | 확인한 것 | 결과 |
|---|---|---|
| V-8 | 다건 ④(`multi-transfer-property-payload.ts`)는 분리 파트 입력(`buildSplitPayload`)을 단건과 같은 빌더로 싣는다 | 확인 — 빠진 것은 `preDeemedPurchase` 한 키 |
| V-9 | 일반건물은 다건 ④가 이미 `generalBuildingValuation.preDeemedPurchase`를 싣고(`buildPrimaryGeneralBuildingValuation` → `buildGbPreDeemedPurchasePayload`), ⑭ `multi-gb-expansion`이 단건과 같은 카드 함수로 ②를 계산한다 | 확인 — ⑧만 막고 있었다. 응답 `generalBuildingDetailsByAsset[자산].preDeemedPurchase`가 단건 명세와 같다 |
| V-10 | ⑦ 다건 자산 행은 `ValuationDetailCards`를 쓰고, 집계 picker(`transfer-tax-aggregate-pickers.ts`)가 `preDeemedPurchaseDetail`을 옮긴다 | 확인 — ⑦ 변경 없음(E2E MPD-E2에서 카드 렌더) |

변경(4곳):

1. ④ `buildPropertyPayload` — 단건과 같은 빌더 `buildPreDeemedPurchasePayload(primary, ratioed)`(분리 파트 `part` 포함).
2. ⑫ `MULTI_REJECT_RULES.preDeemedPurchase` 삭제.
3. ⑭ `toMultiEngineItem` — 단건 `engine-input.ts`와 같은 leaf(날짜만 Date).
4. ⑧ `validateMultiSupportedMode` — 의제취득일 전 매수 차단 삭제. §8의 술어 `preDeemedNoCompareInMulti`·문구 상수 2개는 쓰는 곳이 없어져 지웠다.

anchor(`__tests__/calc/multi-pre-deemed-no-compare.anchor.test.ts`): P-2 환산+실가 3억 · P-3 실가 모드 · P-6 주택 토지 파트만 1985 전 · P-7 일반건물 일괄 — 단건 route와 결정세액(> 0)·비교 명세가 같다. 뮤테이션: ④ 한 줄을 빼면 4건 red.
픽스처 주의: 계약 총액이 양도가액과 다르면 일반건물은 계약 총액으로 안분해 차손 → 결정세액 0끼리 같아지는 무구별 상태였다(고침).

남은 확인 필요: 다필지·겸용·부담부증여 등 §176조의2④ 1차 범위 밖 자산은 단건도 비교하지 않으므로(⑤ 안내) 다건도 같다 — 별도 차단 없음.
