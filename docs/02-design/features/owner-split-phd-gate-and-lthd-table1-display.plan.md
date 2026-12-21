# 양도세 — 소유자 분리 × §164⑦ 3시점 환산 입력 막힘 · 표1 장특을 표2로 나눠 보이는 결과 화면

- 작성: 2026-12-21 · 상태: **구현 완료(§8)** · 사용자 결정 2026-12-21: Q-1 a · Q-2 a
- 기준 코드: origin/master `e72cf0daa`
- 범위: 결함 2건(D-1 입력 막힘 · D-2 결과 화면 설명). **세액 계산(엔진 금액)은 바꾸지 않는다.**

## 1. 발단 (교재 문제 풀이 중 발견)

교재 사례 — 서울 성북구 길음동 21-15 단독주택.
- 건물은 갑, 부수토지는 갑의 부인 소유다(같은 세대).
- 1999.05.20. 취득했고 취득 실가는 모른다(환산).
- 2026.02.16. 15억에 일괄 양도했다.
- 세대는 아파트 1채를 더 보유한 2주택이다.
- 갑의 건물분 결정세액은 100,136원, 총 110,149원이다. 이력에 저장했다.

| | 증상 | 세액 영향 |
|---|---|---|
| D-1 | 「건물만 본인 소유」 + 「주택공시가격 미공시 취득(3시점 환산)」에서 1단계 「다음」이 막힌다. 오류 문구는 「취득 당시 ㎡당 개별공시지가·면적·기준시가 총액을 입력하세요」인데, 그 칸이 화면에 없다. 같은 화면의 안내 문구는 「취득시/양도시 기준시가는 위 §164⑦ 3-시점 입력으로부터 자동 도출됩니다」이다. | 없음 — 계산 자체를 못 한다(막다른 길) |
| D-2 | 결과 화면 「보유 기간분 장특 / 거주 기간분 장특」 줄이 표1(2주택·30%)로 계산된 공제를 「※ 1세대1주택 고가주택 표2 적용」·「보유율 40% + 거주율 40%」로 반씩 나눠 보인다. | 없음 — 공제 합계·세액은 맞다. 설명과 보유분·거주분 금액이 틀린다 |

## 2. 현행 실측 (2026-12-21 · `e72cf0daa`)

일회용 probe(vitest, 단건 route 직접 호출 — `__tests__/calc/_helpers/single-multi-route-parity.ts` `runSingle`)와 Playwright로 확인했다. probe 사본: `/private/tmp/claude-501/s/141161938772/scratchpad/gileum/route-probe.test.ts`.

### D-1

| # | 확인한 것 | 결과 |
|---|---|---|
| V-1 | 막는 곳 | ⑧ `lib/calc/transfer-tax-validate-split.ts:193-213` 「V8. 소유자 분리 + 취득일 동일 — 취득시 기준시가 필수」. 조건에 PHD 제외가 없다 |
| V-2 | 화면은 그 칸을 그리지 않는다 | ⑤ `components/calc/transfer/acq-std-price-branch.ts:41` — `phdFlagEffective(asset)`이면 `"phd"` 분기(길잡이 문구만)이고, `standardPriceAtAcq` 칸은 `"standard"` 분기에서만 그린다(`acqStdFieldInStdSection`). Playwright 화면 텍스트에도 칸이 없다 |
| V-3 | ④는 그 값을 보내지 않는다 | `lib/calc/transfer-tax-api.ts:418` — `standardPriceAtAcquisition: hasPre1990 \|\| usesPhd ? undefined : …` |
| V-4 | 엔진은 그 값 없이 계산한다 | `lib/tax-engine/transfer-tax-split-gain.ts:99` — `phdSplitPathTaken(input)`(양 파트 환산)이면 3시점 경로로 먼저 반환하고, 그 아래의 `calcAcqStdPair`에는 닿지 않는다 |
| V-5 | ⑧만 막고 ④→⑫→엔진은 통과한다 | probe: 같은 폼을 ⑧과 단건 route에 넣었다. 4가지 조합(소유 `building_only`·`land_only` × 파트 모드 `""`·`"estimated"`) 모두 ⑧은 `standardPricePerSqmAtAcq` 오류, route는 **200**. `building_only` 총세액 110,149, `land_only` 246,216,869. 요청 본문은 4가지 모두 `landAcqMode`·`buildingAcqMode` `"estimated"` · `preHousingDisclosure` 있음 · `standardPriceAtAcquisition` 없음 |
| V-6 | 바로 아래 나목 검증(V8-N)은 이미 PHD를 뺀다 | `lib/calc/transfer-tax-split-acq-mode.ts:587` `ownerSplitHousingNeedsBuildingStd` — `if (phdFlagEffective(asset)) return false`(주석: 「이 입력은 엔진에 도달하지 않는다 — 요구하면 거짓 요구」). V8만 이 제외가 빠졌다 |

### D-2

| # | 확인한 것 | 결과 |
|---|---|---|
| V-7 | 화면의 표2 판정 | `components/calc/results/transfer/lthd-split-display.ts:47-56` `isTable2Applied(steps, fallback)`. 엔진의 「보유 기간분 장특」·「거주 기간분 장특」 sub-step이 없으면 `fallback`을 쓴다. 호출 3곳이 모두 `fallback = 거주 ≥ 24개월`이다: `DetailedStatementLthdItems.ts:109`·`:141`, `FilingFormTableHelpers.ts:527` |
| V-8 | 엔진은 표2일 때만 sub-step을 낸다 | `lib/tax-engine/transfer-tax-lthd-steps.ts:156` `isOneHouseSpecial`(1세대·1주택·표2 거주요건·공제 > 0)일 때만 낸다. 분기는 `:260`(단일축 시기) · split · §95④ · `:321`(일반·§95⑤)이다. 표1이면 sub-step이 없다 |
| V-9 | 그래서 **표1 + 거주 24개월 이상**이면 모두 오판한다 — 분리 계산만의 문제가 아니다 | probe 3건(`isTable2Applied(steps, true)`). 아래 표 참조 |
| V-10 | 오판된 문구 | probe `setLongTermDeductionItems`(일반 2주택 거주 3년): 거주분 46,153,846 · 보유분 153,846,154 · 「§95② 표2 … 보유 10년 공제율 40%」 · 「1세대1주택 고가주택 표2 적용 (거주 ≥ 24개월)」. 실제는 표1 20%이고 공제 200,000,000 전액이 보유분이다 |
| V-11 | 신·구 결과를 가르는 표지 | `lthdTable2OneHouseAxis`(`lib/tax-engine/types/transfer-result.types.ts:242`). 2026-10-11(`11dc31595`)부터 일반 반환 2곳(`transfer-tax-normal-return.ts:126·283`)이 항상 싣는다. sub-step은 그보다 앞선 2026-05-12(`b996e1bbe`)부터 있다. ⇒ 이 표지가 있는 결과는 「sub-step 없음 = 표1」이 성립하는 엔진으로 계산됐다 |

V-9 probe 결과:

| 사례 | 적용 표 | sub-step | `lthdTable2OneHouseAxis` | `isTable2Applied(…, true)` |
|---|---|---|---|---|
| 길음동(분리·PHD·2주택·거주 26년) | 표1 30% | 없음 | false | **true (오판)** |
| 일반 2주택·실가·거주 3년 | 표1 20% | 없음 | false | **true (오판)** |
| 1주택 고가·거주 3년 | 표2 52% | 있음 | true | true (맞음) |

## 3. 변경안

### D-1 — ⑧ V8에 PHD 제외 한 줄

`lib/calc/transfer-tax-validate-split.ts:193`의 조건에 `!phdFlagEffective(asset)`를 더한다. 나목 검증(V-6)·⑤ 칸 분기(V-2)·④ 전송(V-3)과 같은 술어(`phdFlagEffective`)를 쓴다.

```
if (selfOwnsSplit && !isSeparateAcquisition(asset) && !phdFlagEffective(asset) && requiresAcqStdPrice(…)) { … }
```

- ④·⑫·⑭·엔진은 바꾸지 않는다(V-3~V-5).
- PHD의 3시점 칸은 각자 ⑧ 검증(`usesPhdGate` 11칸)이 이미 요구한다. 이번 변경으로 빠지는 필수 입력은 없다 — 단, 이것은 anchor로 확인한다(§5 A-3).

### D-2 — 표지가 있는 결과에서는 「sub-step 없음 = 표1」

`lthd-split-display.ts`에 대체값 한 곳을 둔다. 호출 3곳은 그 함수를 쓴다(인자 동치 — 같은 함수를 부르는 것만으로는 단일 소스가 아니다).

```
/** 엔진 sub-step이 없을 때의 대체 판정. 표지가 있는 결과는 엔진이 표2면 반드시 sub-step을 냈으므로 표1이다. */
export function table2Fallback(result: { lthdTable2OneHouseAxis?: boolean }, residenceMonths: number): boolean {
  return result.lthdTable2OneHouseAxis === undefined ? residenceMonths >= 24 : false;
}
```

- 2026-10-11 전 이력(표지 없음)은 지금과 같다(거주 24개월 휴리스틱).
- 분리 자산은 `sumSplitLthdAmounts` echo를 이미 쓰는 다건 경로(`DetailedStatementLthdItems.ts:120`)처럼 단건도 echo를 읽게 할 수도 있다. 하지만 표1이면 echo도 「거주분 0」이라 위 수정으로 결과가 같다. 범위를 넓히지 않는다.
- 엔진·결과 타입은 바꾸지 않는다(Q-1 a).

## 4. 케이스 매트릭스

| # | 입력 | 기대 (수정 후) |
|---|---|---|
| M-1 | 주택 · 건물만 본인 · 같은 날 취득 · 환산 · PHD | ⑧ 통과 · 총세액 110,149(V-5와 같음) |
| M-2 | M-1 · 토지만 본인(같은 세대·합가 아님) | ⑧ 통과 · 총세액 246,216,869 |
| M-3 | M-1 · PHD 끔(2005.4.30. 이후 취득) | ⑧이 **지금처럼** V8 오류(칸이 보인다) — 부정 짝 |
| M-4 | M-1 · 토지·건물 취득일 다름(별개 취득) | 변화 없음(V8은 원래 별개 취득을 보지 않는다) |
| M-5 | M-1 · PHD는 켰지만 실거래가 방식 | `phdFlagEffective` false → V8이 지금처럼 적용된다(칸이 보이는 경로) |
| M-6 | 표1 2주택 · 거주 ≥ 24개월 · 새 결과 | 명세서: 보유분 = 공제 전액, 거주분 0, 「§95② 표1」. 신고서 보유분·거주분 칸도 같다 |
| M-7 | 표2 1주택 고가 · 새 결과 | 변화 없음(엔진 sub-step 정본) |
| M-8 | 표지 없는 2026-10-11 전 이력 · 거주 ≥ 24개월 | 변화 없음(휴리스틱 유지) |
| M-9 | 길음동(분리·PHD·표1·거주 26년) | 명세서 보유분 1,786,686 · 거주분 0 · 표1 문구 |

## 5. 결정 필요

| # | 질문 | 선택지 | 권장 |
|---|---|---|---|
| Q-1 | D-2의 표1·표2 신호를 무엇으로 할까 | **a** 기존 표지(`lthdTable2OneHouseAxis` 존재)로 「새 결과」를 가린다 — 화면 1파일 + 호출 3곳. **b** 엔진 결과에 `lthdTableApplied: 1 \| 2` echo를 새로 싣는다 — 엔진·타입·화면 수정, 구 이력은 여전히 휴리스틱 | **a** — 엔진이 표2면 반드시 sub-step을 내는 구조(V-8)라 새 신호를 만들 이유가 없다 |
| Q-2 | D-1과 D-2를 한 PR로 낼까 | **a** 한 PR(같은 사례에서 나왔고 둘 다 작다) · **b** 2 PR | **a** |

## 6. 작업 순서 (Q 결정 후)

1. anchor 먼저(빨강 확인):
   - A-1: ⑧ M-1·M-2 통과, M-3·M-5 차단.
   - A-2: `isTable2Applied` / `table2Fallback` 표 — M-6~M-8.
   - A-3: M-1에서 PHD 3시점 칸 하나를 비우면 ⑧이 그 칸 오류를 낸다(빠지는 필수 입력 없음 확인).
   - A-4: `setLongTermDeductionItems` M-6·M-9 문구·금액.
   → verify: 수정 전 A-1·A-2·A-4 실패.
2. D-1 한 줄, D-2 함수 + 호출 3곳 → verify: anchor 통과. 뮤테이션(각 수정 되돌리기)으로 다시 빨강.
3. E2E 1건: 길음동 폼을 넣고 「다음」으로 2단계 진입 → 계산 → 총세액 110,149 · 명세서 거주분 0 → verify: 통과.
4. `npx tsc --noEmit` · `npx vitest run __tests__/calc/ __tests__/components/ __tests__/tax-engine/transfer/` → `rm -rf .next` → `scripts/ship.sh`.

예상 소요: 약 1시간(anchor 20분 · 수정 10분 · E2E 15분 · 회귀·ship 15분). 단, V-12~V-14에서 추가 경로가 나오면 늘어난다.

## 7. 범위 밖 · 확인 필요

- **V-12 (확인 필요)**: 신고서 양식(`FilingFormTableHelpers.ts:527`)의 보유분·거주분 칸이 M-6에서 실제로 틀리게 나오는지 렌더 실측을 아직 못 했다. 같은 함수를 부르므로 같은 결함으로 추정되며, 작업 1단계 A-4에 신고서도 넣어 실측한다.
- **V-13 (확인 필요)**: 다건 합산 신고서(`FilingFormTableAggregateHelpers.ts:288`)는 `filingDisplay` echo가 없을 때만 `거주 ≥ 24` 휴리스틱을 쓴다. 새 결과에 echo가 늘 있는지 확인하지 못했다. 없을 수 있으면 같은 대체값을 쓴다.
- **V-14 (확인 필요)**: 같은 날 함께 양도하는 두 번째 자산(컴패니언)도 V8을 같은 함수로 거친다(`opts.isNonPrimary`). 컴패니언 ④도 PHD에서 기준시가 총액을 빼는지 확인하지 못했다.
- 범위 밖: PHD에서 ④가 `standardPricePerSqmAtAcquisition`(930,000)을 계속 보내는 것. 엔진이 쓰지 않아 무해하다(V-4).
- 범위 밖: 저장된 길음동 이력에는 우회용으로 넣은 숨은 칸 값(㎡당 930,000 · 총액 275,369,102)이 남아 있다. 세액에는 영향이 없다(V-3·V-4). 결과 화면 설명은 렌더할 때 다시 계산되므로, 수정이 머지되면 재저장 없이 바로 고쳐 보인다(표지 있음).

## 8. 구현 기록 (2026-12-21)

| 결함 | 바꾼 곳 | 내용 |
|---|---|---|
| D-1 | `lib/calc/transfer-tax-validate-split.ts` V8 | 조건에 `!phdFlagEffective(asset)` — ⑤ 칸 분기·④ 전송·V8-N과 같은 술어 |
| D-2 단건 | `components/calc/results/transfer/lthd-split-display.ts` `table2Fallback` + `DetailedStatementLthdItems.ts`(단건 줄) · `FilingFormTableHelpers.ts` | 표지가 있는 새 결과는 sub-step 없음 = 표1 · 옛 결과는 거주 ≥ 24개월 추정 유지 |
| D-2 다건 | `lib/tax-engine/transfer-tax-aggregate-display-echo.ts` `resolveLthdPartsEcho` | 표지가 있고 sub-step이 없으면(겸용 제외) `{ holding: 공제 전액 }` — 거주분은 싣지 않는다(「존재 = 표2 신호」 규약 유지) |
| D-2 다건 명세서 | `DetailedStatementLthdItems.ts` `engineEcho` | 재개발만 읽던 `filingDisplay` echo를 모든 비분리 자산에서 읽는다(분리 자산은 종전대로 파트 echo) |

- §7 확인 결과:
  - **V-12**: 단건 신고서 보유·거주 칸도 같은 오판이었다. anchor M-6에서 확인했고 수정했다.
  - **V-13**: 다건은 echo가 표2·재개발·배율초과 분리일 때만 있어 표1 자산이 추정으로 떨어졌다. 엔진 echo로 고쳤다.
  - **V-14**: 다건은 PHD 자산을 ⑧이 「지원하지 않음」으로 먼저 막는다(`multi-transfer-tax-validate.ts:179`). PHD 토글은 첫 자산에만 있다.
- 바뀐 표시:
  - 다건 상세명세서 합계 행이 새 결과에서는 늘 「자산별 합계 — …」 산식이다. 금액은 자산별 합과 같다.
  - 옛 이력의 종전 합계 경로는 그대로 둔다. 기존 anchor `split-acq-result-display.c.owner-split.ui`는 echo를 걷은 옛 이력으로 그 경로를 지킨다.
- 픽스처 정정:
  - `lthd-table2-pre2021-split.anchor`의 「옛 이력」 사본은 sub-step만 걷고 표지를 남겨 두었다.
  - 실제 옛 이력에는 둘 다 없으므로 표지도 걷도록 고쳤다.
- 검증:
  - anchor `__tests__/calc/owner-split-phd-lthd-table1.anchor.test.ts` 13건 — 수정 전 빨강 7건.
  - 뮤테이션 5곳 각각 빨강.
  - E2E `e2e/owner-split-phd-lthd-table1.spec.ts` 통과(총세액 110,149 · 명세서 표1 문구).
  - tsc 0건.
  - vitest calc·components·tax-engine/transfer·lib 3,474파일: 위 픽스처 2파일을 고친 뒤 통과.
- #4555(같은 날 다른 세션 — 별개 취득 3시점 경로의 파트 카드 칸 면제)와는 다른 블록이다. 그 PR은 V3·V5·V6·V7을 다루고, 이 계획은 V8 소유자 분리·같은 날 취득을 다룬다.
