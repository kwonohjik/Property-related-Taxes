# 이월과세(증여)·신축(자가건축) 자산에 남은 「자산 단위 취득가액 산정 방식」 플래그 — ⑧ 통과 · ⑫ 400 또는 조용한 세액 차이 · 수정 계획서 (결함 3)

- 상태: **사용자 결정 2026-12-24 모두 권장안 · 구현 §13** (Q-1~Q-10 — Q-6만 (b), 나머지 (a)) · 리뷰 후속 §13.4
- 버전: v1.1 (2026-12-24 — 적대적 검토 6건 반영 · 「검토 반영(v1.1)」 절)
- 날짜: 2026-12-24
- 사용자 지시: 「수정계획서 작성해」
- 근거 문서
  - `docs/00-pm/building-std-carryover-c-donor-built-key.plan.md` §13.7 「남은 한계」 — 이 결함을 별건으로 적었다(PR #4735 · 2026-12-24 03:34Z 머지 · `gh pr view 4735`).
  - `docs/00-pm/building-std-pre-deemed-key.plan.md` §13.9 / V-17 — 같은 리뷰에서 나온 별건 목록(PR #4736 · 2026-12-24 03:33Z 머지).
  - `docs/00-pm/pre1990-latch-residue.plan.md` — 같은 부류(숨은 플래그 잔재)를 「읽는 쪽 술어」로 푼 선례(2026-12-23 「모두 추천안으로」). 그 계획서 Q-2 (b)가 이번 해법(신축·이월과세는 ④·⑧ leaf)을 후보로 적었지만 범위 밖으로 남겼다(`:386`, §9 F3·F4 `:430-431`).
  - **(v1.1 추가)** `docs/00-pm/multi-carryover-estimated.plan.md` — 2026-12-23 「모두 추천안으로」. 그 Q-3 (a)(`:176-177`)가 「잔재 자체와 단건 H5 — 별건으로 조사 계획을 세운다」로 정했다. 그 계획서는 이 결함의 단건 H5/J(C 392,667,000 → J 346,420,800)를 쟀고, 「`giftEstimationClearPatch` 범위 확대」를 Q-3 후보로 적었다(`:157-158`). **이 계획서가 그 후속이다.**
- 인용 기준: 워크트리 `humming-sprouting-mist`, 브랜치 `docs/pre-existing-defects-3-plans` = `802493714`. 소스는 고치지 않았다. 이 문서의 file:line은 모두 이 커밋에서 열어 확인했다(§2 끝 「코드 판독만」 표시가 붙은 것은 렌더·실행으로 재지 않은 것).
  - **(v1.1)** 검토 시점 origin/master는 `6b5bbe681`(#4735·#4736·#4737·#4738 머지)이다. `git diff 802493714 origin/master`로 이 문서가 인용한 파일을 대조했다. 바뀐 것은 `building-std-two-parts.ts`(:101 이월과세 예외 · `donorBuiltOn` 삭제 · `derivedSaleStdKind`) · `CompanionAcquisitionCauseSection.tsx`(:363 이후 1줄 — 인용한 :149-172·:240은 그대로) · `selling-std-price-scope.ts`(:100-107) · `transfer-tax-validate-asset.ts`(주석 1줄) · `CompanionSaleModeBlock.tsx`(주석) · `bundled-route.ts`(#4736)뿐이다. 이 계획이 고치는 파일(`acq-estimated-leaf.ts`·`multi-transfer-property-payload.ts`·`lib/stores/transfer-per-asset-*.ts`·`transfer-tax-validate.ts`)은 diff 0이다. `building-std-two-parts.ts`는 아래에서 origin/master 줄로 인용한다.
- 실측 방법: 화면 폼 → ⑧ `validateStepDetailed` → ④ `callTransferTaxAPI` / `callMultiTransferTaxAPI`(fetch 본문 가로챔) → route `POST /api/calc/transfer` · `/api/calc/transfer/multi`. 세율은 `makeMockRates`(mock) — 결정세액은 실제 세율 값이 아니라 비교용이다. probe는 §12 목록대로 돌린 뒤 모두 지웠다.
- 세액 영향: **있다.** 두 갈래다.
  1. 숨은 값이 비어 있으면 **⑧ 통과 · ⑫ 400**(「환산취득가 사용 시 취득시 기준시가 필수」 또는 「감정가액 방식 선택 시 감정가액을 입력하세요」). 사용자가 끌 칸이 없다.
  2. 매매 화면에서 넣은 기준시가·감정가액·매매사례가액이 숨은 채 남으면 **⑧·⑫를 모두 통과하고 세액이 조용히 달라진다.** 이월과세 A 채택 시료: 바른 값 169,060,000 → 133,060,000(환산 잔재) / 236,010,000(감정·매매사례 잔재). 신축 시료: 165,060,000 → 142,766,667 / 181,410,000.
  3. (v1.1) 신축 건물 × 일괄양도 안분은 수정 전 ⑧ 통과 · 400이지만, leaf만 고치면 옛 키(토지분만)로 +2,625,000 조용한 차이가 된다 — Q-6 (b)로 함께 막는다(§4.5).

## 결정 색인 (각 절 원문이 정본)

| Q | 질문 | 추천 |
|---|---|---|
| Q-1 | 잔재를 어떻게 처리할지 | **(a)** 읽는 쪽 단일 leaf 술어 — ④ 단건(`acqEstimatedLeaf`)·④ 다건·⑥(`isLumpSumMode` + 환산 프리뷰 게이트 + 「계산 후 표시」 + 매매사례 취득가액 — v1.1)·⑧ 컴패니언 매매사례 제한·`building-std-two-parts.ts:101`(v1.1)이 같은 술어를 본다. 저장값은 지우지 않는다 |
| Q-2 | 원인 범위 | **(a)** 이월과세(증여) + 신축(자가건축) 둘 다 |
| Q-3 | 상가(`commercial_building`) | **(a)** 감정·매매사례 잔재만 무시 · 환산 토글은 화면에 보이므로 현행 유지 |
| Q-4 | 다건 ④ | **(a)** 같은 PR에서 다건 3플래그에도 같은 술어를 건다(다건 ④를 `acqEstimatedLeaf`로 통째로 바꾸지는 않는다) |
| Q-5 | 엔진 방어선(시나리오 A·B) | **(a)** 이번에는 하지 않는다(별건) |
| Q-6 | `building-std-two-parts.ts:101`(#4735가 바꾼 줄 · 머지됨) | **(b)** (v1.1 변경) 같은 PR에서 예외를 `causeHidesAssetAcqMode(asset) \|\| useEstimatedAcquisition !== true`로 넓힌다 — 안 넓히면 신축 건물 안분에서 400이 조용한 +2,625,000으로 바뀐다(§4.5) |
| Q-7 | 1990 래치 F3(이월과세 토지)·F4(신축 토지) | **(a)** 별건 유지 |
| Q-8 | 화면 안내 · 저장 이력 고지 | **(a)** 둘 다 없음(pre1990 Q-6·Q-7 · PHD Q-8·Q-9 선례) |
| Q-9 | (v1.1 신설) 다건 완성도 `calcPropertyCompletion`(`multi-transfer-tax-validate.ts:107`) | **(a)** 범위 밖 — 표시 전용(세액 무관) |
| Q-10 | (v1.1 신설) `transfer-per-asset-summary.ts`(760줄 · 기회주의적 분리 구간) | **(a)** 같은 PR의 별도 커밋에서 ≤700으로 분리(CLAUDE.md 「기회주의적 분리」) |

공통 관례(다시 묻지 않음): useEffect 미러링 없음. 엔진·⑨~⑭ 변경 없음. 새 술어는 leaf(타입 import + 타입만 import하는 모듈)로 둔다 — `lib/calc/building-std-two-parts.ts`가 나중에 import해도 순환이 늘지 않게(그 파일의 madge 4 → 33 사고 주석 `building-std-two-parts.ts:65-68`).

## 검토 반영(v1.1)

적대적 검토 6건을 하나씩 다시 확인했다. 실측은 probe P3·P4(§12 · 모두 지움), 법령은 KoreanLaw MCP `get_law_text`(조회기준일 2026-12-24).

| # | 지적 | 재확인 | 반영 |
|---|---|---|---|
| 1 | ⑥은 `isLumpSumMode`만 바꾸면 ④·⑧과 맞는다(§4.2 · §5 · R10 · M6) | **맞음(결함).** P3: `isLumpSumMode`만 술어로 바꾸면 환산(값 없음) `acqPending` true · 환산 + 숨은 기준시가 `acqPrice` 266,666,666 · 매매사례 + 1.5억 `acqPrice` 150,000,000이 남는다(필요경비 pending만 풀림). 원인 `transfer-per-asset-summary.ts:172`·`:590-593` · `transfer-per-asset-direct.ts:149`(직접 읽음) | §1.5 표 · §2.2 행 3개 · §4.2 변경 지점 3개 + `visibleAssetAcqFlags` · §5 ⑥ · R10을 사이드바 행 단언으로 · M6 → M6a~d |
| 2 | `building-std-two-parts.ts:101`은 이번에 안 건드려도 된다 · #4735 미머지(Q-6 · §9 · V-6) | **맞음(결함).** #4735(03:34Z)·#4736(03:33Z) 머지 확인(`gh pr view`). origin/master :101은 `(carryover_gift \|\| useEst !== true)` — 신축 잔재는 빠진다. P3(신축 건물 + 환산 잔재 + 안분 + 옛 키 3억): 수정 전 ⑧ 통과 · 400 → leaf만 고치면 ⑧ 통과 · 200 · 202,410,000(바른 값 199,785,000 · +2,625,000). 숨은 취득시 기준시가 1.5억 시료는 186,387,000 → 202,410,000(검토가 적은 211,328,000은 이 시료로 재현하지 않았다 — 숨은 값이 달랐을 수 있다). 「옛 위젯이 키 3억을 만든다」는 렌더 실측이 아니다(V-6 ①) | Q-6 추천 (a) → **(b)** · §4.5 신설 · R12 · C6(V8‴ 기대값 변경) · M9 · 머리말·§9 갱신 |
| 3 | 원시 플래그 소비처는 매매로 한정된 5곳뿐(§10) | **맞음(결함).** 위 ⑥ 세 곳 + `multi-transfer-tax-validate.ts:107` `calcPropertyCompletion`(표시 전용 — 배지·탭·0% 판정 · 코드 판독). 세 원시 플래그를 읽는 파일은 128개라 목록이 전수일 수 없다 | §10 정정 · §5 ⑥ · Q-9 신설(a 범위 밖) · V-14 |
| 4 | 영 §163⑨ 단서 1·2호는 「10년 이월과세 기간(증여일 기준)」과 겹치지 않는다(§3.2) | **기간 서술은 틀림 · 겹침 여부는 확인 못 함.** 법 §97의2①은 「양도일부터 소급하여 10년」, ③은 등기부 소유기간. 겹치는지는 앱 양도일 범위·종전 5년에 달렸다. 다만 단서 금액도 「평가액과 영 §164④/⑤~⑦ 가액 중 많은 금액」이라 결론(수증자 추계 3종 자리 없음)은 유지 | §3.2 정정 · V-13 |
| 5 | 재개발 이월과세 기존 anchor가 일반 범위 술어(M3)의 그물(C3) | **맞음 — 실측으로 확정.** P4: C3 후보 두 파일 복사본에 M3 leaf mock → 8건 실패(원본은 같은 실행에서 통과) | C3에 파일명·실측 결과 |
| 6 | 선례는 pre1990·B1뿐(근거 문서 · §6.1) | **맞음(누락).** `multi-carryover-estimated.plan.md` Q-3 (a)(`:176-177`)가 이 별건을 정했고, `:157-158`에 단건 H5/J·patch 범위 확대 후보가 있다. 모순 없음. CO-6b는 다건 ④에서 `isCarryoverGeneral`이 먼저 판정돼 세액 경로는 안 바뀐다(본문 `acquisitionMethod`만 — 코드 판독) | 근거 문서 · §6.1 · §7.4에 CO-6 명시 |

추가로 찾은 것: `lib/stores/transfer-per-asset-summary.ts`가 760줄이라 CLAUDE.md 「기회주의적 분리」 대상이다(Q-10 신설).

## 0. 한 줄 요약

매매 화면에서 「환산취득가」·「감정가액」·「매매사례가액」을 고른 뒤 취득원인을 **이월과세(증여)** 또는 **신축(자가건축)**으로 바꾸면, 자산 단위 플래그(`useEstimatedAcquisition`·`isAppraisalAcquisition`·`isSalesCaseAcquisition`)가 그대로 남는다. 두 원인의 화면에는 그 라디오가 없어 끌 수 없다. ⑧은 두 원인을 플래그와 상관없이 검증하지만(이월과세 `transfer-tax-validate-acquisition.ts:375-376`, 신축 `:394-409`), ④는 플래그를 읽는다(`acq-estimated-leaf.ts:57-63` → `transfer-tax-api.ts:377-465`, 다건 `multi-transfer-property-payload.ts:180-182`). 증여·상속으로 바꿀 때는 전환 patch가 지우지만(`giftEstimationClearPatch`), 이월과세·신축은 그 patch 범위 밖이다(`transfer-tax-split-acq-mode.ts:147`).

## 1. 결함과 현상 (실측)

### 1.1 화면에서 잔재가 생긴다 (조사 probe S0 · jsdom)

`CompanionAcquisitionCauseSection`을 상태를 가진 harness로 렌더했다. 매매 + 해당 자산 종류에서 시작해 라디오를 두 번 눌러 원인을 바꾼 뒤 자산 상태를 읽었다.

| 시작(매매) → 클릭 | land | housing | building | commercial_building |
|---|---|---|---|---|
| 환산취득가 → 이월과세(증여) | `useEstimatedAcquisition` **true 남음** | true | true | true |
| 감정가액 → 이월과세 | `isAppraisalAcquisition` **true 남음** | true | true | true |
| 매매사례가액 → 이월과세 | `isSalesCaseAcquisition` **true 남음** | true | true | true |
| 환산 → 상속 | false(지워짐) | false | false | false |
| 환산 → 증여 | false(지워짐) | false | false | false |
| 환산 → 신축(자가건축) | **true 남음** | true | true | true |

- 끌 칸이 없다(조사 probe S9): 이월과세·신축(토지·주택·건물·상가)에 잔재를 넣고 렌더하면 `[data-field=useEstimatedAcquisition]`(매매 블록 라디오 `CompanionAcqPurchaseBlock.tsx:435`)는 0개다. 매매 블록은 `asset.acquisitionCause === "purchase" || d2On || buildingCarryoverOn`일 때만 그려진다(`CompanionAcquisitionCauseSection.tsx:240`).
- **예외 — 상가 환산 토글**: `AssetSectionAcquisition.tsx:358`이 상가 환산 블록 `CommercialBuildingBlock`(토글 `:210` `onChange({ useEstimatedAcquisition: v })`)을 `acquisitionCause !== "inheritance"`(+ 의제 전 증여·부담부증여 제외) 조건으로 그린다. 그래서 상가 이월과세·신축에서는 환산 토글이 **보인다**(코드 판독). 감정·매매사례 플래그는 상가에서도 숨는다(코드 판독 · 상가 블록 렌더 실측 안 함).
- 저장값 복원: `migrateAsset`는 이 잔재를 지우지 않는다(조사 probe S8 — 세 잔재 모두 남음). 복원 정리는 증여(`calc-wizard-asset-migrate.ts:665`)와 상속(`:771`)에만 있다.

### 1.2 단건 주 자산 — 이월과세 (재실측 probe P1)

시료: 단건 · 양도 2026-02-16 · 양도가 8억 · 증여 등기 2023-06-01 · 증여자 취득 2005-06-01 · 증여자 취득가액 1억(실가 · `carryover.useEstimatedAcquisition=false`) · 증여일 평가액 4억 · 배우자 · 증여세 0 · 면적 100/100. 「숨은 기준시가」 = `standardPriceAtAcq` 1억 · `standardPriceAtTransfer` 3억. 토지와 주택이 같은 값이다.

| 잔재 | ⑧ | ④ 본문 (useEst / method / 취득시 기준시가) | route |
|---|---|---|---|
| 없음 | 통과 | false / actual / 없음 | 200 · **169,060,000** |
| 환산(숨은 값 없음) | **통과** | true / estimated / 없음 | **400** `standardPriceAtAcquisition` 「환산취득가 사용 시 취득시 기준시가 필수」 + `standardPriceAtTransfer` 「환산취득가 사용 시 양도시 기준시가 필수」 |
| 환산 + 숨은 기준시가 | 통과 | true / estimated / 1억 | 200 · **133,060,000** (−36,000,000) |
| 감정 + 숨은 `fixedAcquisitionPrice` 1.5억 | 통과 | false / appraisal / 없음 | 200 · **236,010,000** (+66,950,000) |
| 감정(값 없음) | 통과 | false / appraisal / 없음 | **400** `appraisalValue` 「감정가액 방식 선택 시 감정가액을 입력하세요」 |
| 매매사례 + 숨은 `similarSalesValue` 1.5억 | 통과 | false / salesCase / 없음 | 200 · **236,010,000** |

조사 probe에서 더 잰 것(이번에 다시 돌리지 않음):
- 환산 + 숨은 기준시가 행의 내역: 시나리오 A가 숨은 기준시가로 다시 환산된다(A 차익 530,333,334 · A 세액 121,553,333 · echo 취득가액은 1억 그대로). 그래서 §97의2②3호 비교가 뒤집혀 B가 채택된다.
- 감정·매매사례 행: A·B 둘 다 1.5억으로 계산된다(B echo 취득가액은 4억으로 표시).
- B가 이미 채택되는 시료(평가액 2.5억): 잔재 없음 194,010,000 · 감정·매매사례 + 1.5억 236,010,000(+42,000,000) · 환산 + 숨은 기준시가 194,010,000(최종값은 같고 A 내역만 바뀜).
- 이전 입력 형식 `directExpenses` 3천만(이월과세 기간을 넘긴 시료): 잔재가 있으면 ④가 `expenses` 0을 보낸다(`transfer-tax-api.ts:377-383`) — 잔재 없음 151,940,000 vs 환산 + 숨은 기준시가 162,260,000.
- 이월과세 「증여자 취득가액 모름 · 일반 기준시가 환산」(`isCarryoverGeneral`): 환산 잔재는 세액에 영향이 없다(194,010,000 그대로 — `transfer-tax-api.ts:419` `isCarryoverGeneral ? true`가 `:423` `isEstimated`보다 앞선다). 본문 `acquisitionMethod`만 actual → estimated로 바뀐다. 감정·매매사례 + 1.5억은 235,380,000으로 바뀐다.

### 1.3 신축(자가건축) 단건 (재실측 probe P1)

시료: 토지 · 신축 2015-06-01(사용승인일 같은 날) · 신축비용(`fixedAcquisitionPrice`) 2억 · 양도가 8억.

| 잔재 | ⑧ | ④ method | route |
|---|---|---|---|
| 없음 | 통과 | actual | 200 · **165,060,000** |
| 환산 | **통과** | estimated | **400** 같은 두 문구 |
| 환산 + 숨은 기준시가 | 통과 | estimated | 200 · **142,766,667** (신축비용을 버리고 환산) |
| 감정(값 = 신축비용 칸 2억) | 통과 | appraisal | 200 · 165,060,000 (같은 칸을 읽고, 기준시가가 없어 개산공제 0) |
| 매매사례 + 1.5억 | 통과 | salesCase | 200 · **181,410,000** |

조사 probe S7에서 주택·건물(토지 제외)도 같은 값이었다. 이 400은 `pre1990-latch-residue.plan.md` §9 F4(`:431`)에 이미 적혀 있다.

### 1.4 위치별 (함께 양도 · 다건)

| 위치 | 결과 |
|---|---|
| 다건(연간 합산) 주 자산 — §1.2 시료 (재실측 probe P1 · `totalTax`, 지방소득세 포함) | 없음 **185,966,000** · 환산 → **400** `properties.0.standardPriceAtAcquisition`·`properties.0.standardPriceAtTransfer` · 환산 + 숨은 기준시가 **146,366,000** · 감정·매매사례 + 1.5억 **259,611,000**. ⑧은 모두 통과(조사 probe S6 — `validateMultiSupportedMode`도 null) |
| 함께 양도 주 자산(이월과세 토지 + 매매 토지 · 안분 · 계약 16억 · 키 3억/3억 · 조사 probe S5) | 없음 436,935,000 · 환산 → 400(`standardPriceAtAcquisition`만 — 안분 키가 양도시 칸을 채운다) · 환산 + 숨은 기준시가 396,435,000 · 감정·매매사례 + 1.5억 508,935,000 · ⑧ 모두 통과 |
| 함께 양도 두 번째 자산(이월과세 · 조사 probe S5) | 세액은 잔재와 무관(436,935,000). 컴패니언 ④는 매매에서만 플래그를 읽는다(`transfer-tax-api-companion-payload.ts:99` `acquisitionCause === "purchase" && …` · `:263` 감정 `acquisitionCause === "purchase"`). **단 매매사례 잔재는 ⑧ 막다른 길**: 「자산 2: 매매사례가액 추계(소득세법 시행령 제176조의2 제3항 제1호)는 첫 번째 자산에서만 계산할 수 있습니다. … 이 자산의 취득가액 산정 방식을 실지거래가액·환산·감정가액 중에서 선택하세요.」 — 이월과세 화면에는 그 라디오가 없다. 원인: `transfer-tax-validate.ts:445`의 `continue` 조건에 원인 축이 없다 |

### 1.5 ⑥ 사이드바 (재실측 probe P1 · 조사 probe S9)

`isLumpSumMode`(`lib/stores/transfer-per-asset-summary-helpers.ts:54-58`)는 원시 3플래그를 그대로 읽는다. §1.2 시료 자산에서 잔재 없음 false · 환산 잔재 true(재실측). 조사 probe S9: 환산 잔재면 `acqPending true · expensePending true`, 감정·매매사례 + 1.5억이면 `acqPrice 150,000,000`(숨은 값)이 표시된다.

**(v1.1 재실측 probe P3 · `computeTransferPerAssetSummary(form, null).rows[0]` · §1.2 시료 단건)** — 「isLumpSumMode만 술어로」(v1.0 설계)를 mock으로 넣고 비교했다.

| 잔재 | 수정 전 (acq / acqPending / expensePending) | `isLumpSumMode`만 술어 |
|---|---|---|
| 없음 | 0 / false / false | 0 / false / false |
| 환산(값 없음) | 0 / **true** / **true** | 0 / **true** / false |
| 환산 + 숨은 기준시가 | **266,666,666** / false / **true** | **266,666,666** / false / false |
| 매매사례 + 1.5억 | **150,000,000** / false / **true** | **150,000,000** / false / false |
| 감정(값 없음) | 0 / false / **true** | 0 / false / false |
| 감정 + 숨은 `fixedAcquisitionPrice` 1.5억 | 150,000,000 / false / true | 150,000,000 / false / false |
| (대조) 플래그 없음 + `fixedAcquisitionPrice` 1.5억 | 150,000,000 / false / false | 같음 |

→ `isLumpSumMode`만 고치면 필요경비 pending만 풀리고 취득가액 쪽 세 갈래가 남는다. 원인은 원시 플래그를 직접 읽는 세 곳이다(§2.2 추가 행). 마지막 두 행의 150,000,000은 플래그가 아니라 자산 단위 `fixedAcquisitionPrice` 칸 값이다(`transfer-per-asset-direct.ts:152-153` ⑤ 갈래) — 감정 플래그를 걸러도 남는다(V-15).

## 2. 원인 (file:line — `802493714`)

### 2.1 잔재가 생기는 곳 (⑤ 쓰기)

- 원인 전환 patch `CompanionAcquisitionCauseSection.tsx:149-172` — 추계 플래그 정리는 `:169` `giftEstimationGenericScope(asset) ? giftEstimationClearPatch(value, asset) : {}`뿐이다.
- `giftEstimationClearPatch`(`lib/calc/transfer-tax-split-acq-mode.ts:133-153`) — `:147` `if (cause !== "gift" && cause !== "inheritance") return {};`. 이월과세·신축은 빈 patch다.

### 2.2 잔재를 읽는 곳

| 층 | 위치 | 읽는 방식 |
|---|---|---|
| ④ 단건 주 자산 | `acq-estimated-leaf.ts:57-63` → `transfer-tax-api-primary-context.ts:41` → `transfer-tax-api.ts:377-383`(`expenses` 0) · `:415-423`(`useEstimatedAcquisition`) · `:424-447`(`standardPriceAtAcquisition`) · `:451` → `engine-std-price-at-transfer.ts:54`(`standardPriceAtTransfer`) · `:456-458`(`acquisitionMethod`) · `:463`·`:465`(`appraisalValue`·`similarSalesValue`) | leaf가 거르는 축은 D2·P2 C·P4 B(`:54`)·승계 APT(`:48`)·부담부증여(`:56`)·원조합원 입주권(`:49`)뿐 — 이월과세·신축 축이 없다 |
| ④ 다건 주 자산 | `multi-transfer-property-payload.ts:180-182` → `:316-320`(`useEstimatedAcquisition`)·`:325-334`(`standardPriceAtAcquisition`)·`:339-341`(`standardPriceAtTransfer`)·`:357`(`acquisitionMethod`) | 원시 플래그(`d2Mix`만 거름) |
| ④ 컴패니언 | `transfer-tax-api-companion-payload.ts:99`·`:263` | 매매로 한정 — 영향 없음 |
| ⑥ | `transfer-per-asset-summary-helpers.ts:54-58` `isLumpSumMode` | 원시 플래그(승계 APT만 거름) |
| ⑥ 환산 프리뷰 게이트 (v1.1) | `lib/stores/transfer-per-asset-summary.ts:169-180` `canPreviewEstimated`(`:172` `primary.useEstimatedAcquisition`) → `:576-589` 환산 프리뷰 | 원시 `useEstimatedAcquisition` — 숨은 기준시가로 환산취득가액을 미리 보인다(P3 266,666,666) |
| ⑥ 「계산 후 표시」 (v1.1) | 같은 파일 `:590`·`:591-593` `acqPrice === 0 && !result && a.useEstimatedAcquisition` → `acqPending` | 원시 `useEstimatedAcquisition` |
| ⑥ 매매사례 취득가액 (v1.1) | `lib/stores/transfer-per-asset-direct.ts:149` `if (a.isSalesCaseAcquisition) return { value: parseRaw(a.similarSalesValue) … }` | 원시 `isSalesCaseAcquisition` |
| 안분 키 두 칸 술어 (v1.1) | `building-std-two-parts.ts:101`(origin/master `6b5bbe681`) `(asset.acquisitionCause === "carryover_gift" \|\| asset.useEstimatedAcquisition !== true)` | 원시 `useEstimatedAcquisition` — 신축 건물 잔재는 두 칸 경로에서 빠진다. 그 주석(:87-88)의 근거는 「④가 환산으로 계산하므로」다 |
| ⑧ 본 검증 | `transfer-tax-validate-acquisition.ts:375-376`(이월과세 → `validateCarryoverAsset`) · `:394-409`(신축 — 신축비용을 실가로 요구) | 플래그를 읽지 않는다 — **④와 모순**(3중 패턴 위반) |
| ⑧ 컴패니언 매매사례 제한 | `transfer-tax-validate.ts:445` | 원시 `isSalesCaseAcquisition`(원인 축 없음) |
| ⑧ 상가 환산 | `transfer-tax-validate-acquisition.ts:258-260` | 이월과세 분기(`:375`)보다 앞 — 상가 환산 토글은 화면에 보이므로 잔재가 아니다(Q-3) |

### 2.3 엔진에서 세액이 달라지는 이유 (코드 판독 · §1.2 수치와 맞음)

- 시나리오 A: `lib/tax-engine/transfer-tax-carryover.ts:264-282` `inputABase`가 `...rawInput`을 펼치고 `useEstimatedAcquisition: rawInput.useEstimatedAcquisition || (…)`(`:280-282`)로 둔다. 증여자 실가여도 최상위 잔재가 true면 A를 숨은 기준시가로 다시 환산한다.
- 시나리오 B: `lib/tax-engine/transfer-tax-carryover-inputs.ts:58-67` `buildInputB`는 `acquisitionPrice: ct.giftDateValuation`·`useEstimatedAcquisition: false`만 덮는다. `acquisitionMethod`·`appraisalValue`·`similarSalesValue`는 rawInput 그대로라 감정·매매사례 잔재가 증여일 평가액을 덮는다.

### 2.4 일반 범위 술어가 필요한 이유

`giftEstimationGenericScope`(`transfer-tax-validate-gift-163-9.ts:26-33`)는 일반건물·재개발 APT·입주권·겸용을 뺀다. 재개발·입주권의 자산 단위 `useEstimatedAcquisition`은 §166③ 환산 플래그이고, 재개발 이월과세 화면은 그 값을 직접 쓴다(`components/calc/transfer/asset-sections/AssetAreaRedevelopment.tsx:126` `normalizeRedevCarryoverAcqMode(asset).useEstimatedAcquisition`). 이 범위를 빼면 재개발 이월과세 환산이 꺼진다 — 그래서 새 술어도 같은 범위로 좁힌다. 이 파일의 import는 타입 하나뿐이다(`:19`) — leaf다.

## 3. 법령 근거 (KoreanLaw MCP `get_law_text` · 조회기준일 2026-12-24 · verbatim)

### 3.1 「소득세법」(법률) 제97조의2 (시행 2026.7.1.)

- 제1항 제1호: 「취득가액은 거주자의 배우자 또는 직계존비속이 해당 자산을 취득할 당시의 제97조제1항제1호에 따른 금액으로 한다.」
- 제2항 제3호: 「제1항을 적용하여 계산한 양도소득 결정세액이 제1항을 적용하지 아니하고 계산한 양도소득 결정세액보다 적은 경우」

→ 시나리오 A의 취득가액은 **증여자 쪽** 금액이다. 앱에서 증여자의 산정 방식은 이월과세 블록(`carryover.useEstimatedAcquisition`·`estimationMode`·`donorAcquisitionPrice`)이 정한다. 수증자의 자산 단위 플래그는 A에 쓸 자리가 없다.

### 3.2 「소득세법 시행령」(대통령령) 제163조 (시행 2026.12.3.)

- 제9항 본문: 「상속 또는 증여(…)받은 자산에 대하여 법 제97조제1항제1호가목을 적용할 때에는 상속개시일 또는 증여일 현재 「상속세 및 증여세법」 제60조부터 제66조까지의 규정에 따라 평가한 가액(같은 법 제76조에 따라 세무서장등이 결정ㆍ경정한 가액이 있는 경우 그 결정ㆍ경정한 가액으로 한다)을 취득당시의 실지거래가액으로 본다.」
- 제9항 단서 1호: 「「부동산 가격공시에 관한 법률」에 따라 1990년 8월 30일 개별공시지가가 고시되기 전에 상속 또는 증여받은 토지의 경우에는 상속개시일 또는 증여일 현재 「상속세 및 증여세법」 제60조 내지 제66조의 규정에 의하여 평가한 가액과 제164조제4항의 규정에 의한 가액중 많은 금액」 · 2호: 건물 기준시가 고시 전 증여받은 건물은 평가액과 「제164조제5항 내지 제7항의 규정에 의한 가액중 많은 금액」.
- (v1.1 정정) v1.0은 「10년 이월과세 기간(증여일 기준)과 겹치지 않는다」고 적었다. 기간은 증여일 기준이 아니다. 「소득세법」(법률) 제97조의2 제1항은 「거주자가 양도일부터 소급하여 10년(…) 이내에 그 배우자(…) 또는 직계존비속(…)으로부터 증여받은」이고, 제3항은 「제1항에서 규정하는 연수는 등기부에 기재된 소유기간에 따른다.」이다(종전 5년 기간의 적용 범위는 조회하지 않았다). 단서 1·2호와 겹치는지는 앱이 받는 양도일 범위와 종전 5년 기간에 달려 있어 **확인 필요(V-13)** 로 둔다. 다만 단서 1·2호가 정하는 금액도 「평가액과 영 §164④ 또는 §164⑤~⑦ 가액 중 많은 금액」이라 **수증자의 자산 단위 추계 3종(§163⑫ → §176의2②~④)이 들어갈 자리는 아니다** — 이 결함의 결론(시나리오 B는 잔재를 읽을 근거가 없다)은 단서와 무관하게 유지된다.
- 제12항: 「법 제97조제1항제1호나목에서 "대통령령으로 정하는 매매사례가액, 감정가액 또는 환산취득가액"이란 제176조의2제2항부터 제4항까지의 규정에 따른 가액을 말한다.」

→ 시나리오 B(수증자 기준 일반 계산)의 취득가액은 증여일 평가액(실가 의제)이다. 수증자의 매매사례가액·감정가액·환산취득가액이 들어갈 자리가 없다.

### 3.3 신축(자가건축)

이 앱의 신축 원인은 신축비용을 실가(`fixedAcquisitionPrice`)로 받는다(⑧ `transfer-tax-validate-acquisition.ts:404-406`). 신축 + 감정·환산(§114조의2 가산세 대상)은 매매 + `isSelfBuilt` 경로가 맡는다. 신축 원인에서 추계를 쓰는 법령상 경로가 따로 있어야 하는지는 조회하지 않았다(**확인 필요 V-8**). 다만 그 선택지가 화면에 없으므로 ④가 읽을 근거도 없다.

### 3.4 해석례·심판례

조세심판원 재결례를 「증여받은 자산 증여일 평가액 환산취득가액」·「이월과세 환산취득가액」으로 찾았으나 [NOT_FOUND]였다. 이 결함의 쟁점은 법령 해석이 아니라 「화면에 없는 값을 ④가 읽는가」이므로, 법령 판단은 §3.1·§3.2 본문으로 충분하다.

## 4. 설계

### 4.1 선택지 비교 (Q-1)

| | (a) 읽는 쪽 leaf 술어 | (b) 전환 patch + 복원 migrate | (c) ⑧ 차단 |
|---|---|---|---|
| 방법 | 「이 원인 화면에 자산 단위 산정 방식 라디오가 없다」는 leaf 술어를 ④ 단건·다건·⑥·⑧ 컴패니언이 함께 본다 | `giftEstimationClearPatch`를 `carryover_gift`·`newConstruction`까지 넓히고 `migrateAsset`에도 넣는다(증여·상속 B1 선례) | 「이월과세·신축 + 숨은 플래그」를 ⑧이 막는다 |
| 저장 이력·세션 | 자동 해소 | migrate patch 필요 | 일괄 차단 |
| 매매 → 이월과세 → 매매 왕복 | 고른 방식이 살아난다 | 사라진다 | — |
| 다른 진입 경로(종류 전환·D2/P4 B 끔·API 직접 호출) | 덮는다(읽는 쪽) | 하나씩 막아야 한다 | — |
| ④·⑥이 원시 플래그를 읽는 구조 | 술어로 정리 | 그대로 남는다 | 그대로 |
| 막다른 길 | 없음 | 없음 | **있음** — 끌 라디오가 없다(pre1990 Q-1 (c) 기각 사유와 같다) |

추천 (a). pre1990 Q-1 (a)·PHD 비환산 잔재(2026-10-24)와 같은 방향이다.

### 4.2 (a)의 모양

새 leaf 하나(이름은 구현 때 정한다 · 예: `lib/calc/asset-acq-mode-hidden.ts`):

```ts
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { giftEstimationGenericScope } from "./transfer-tax-validate-gift-163-9";

/** 자산 단위 「취득가액 산정 방식」 라디오가 이 원인 화면에 없다 — 남은 추계 플래그를 읽지 않는다(이월과세는 증여자 방식을 이월과세 블록이, 신축은 신축비용이 정한다). */
export function causeHidesAssetAcqMode(asset: Pick<AssetForm, "assetKind" | "isMixedUseHouse" | "acquisitionCause">): boolean {
  return giftEstimationGenericScope(asset) && (asset.acquisitionCause === "carryover_gift" || asset.acquisitionCause === "newConstruction");
}
```

쓰는 곳(상가는 Q-3 (a) — 환산 토글이 보이므로 `useEstimatedAcquisition`만 읽는다):

| 곳 | 바꿈 |
|---|---|
| ④ 단건 `acq-estimated-leaf.ts:57-63` | `hidden = causeHidesAssetAcqMode(asset)` · 감정·매매사례는 `!hidden` · 환산은 `!(hidden && asset.assetKind !== "commercial_building")` |
| ④ 다건 `multi-transfer-property-payload.ts:180-182` | 같은 두 조건을 덧붙인다(Q-4 a) |
| ⑥ `transfer-per-asset-summary-helpers.ts:54-58` | `hidden`이면 상가는 `useEstimatedAcquisition`만, 나머지는 false |
| ⑥ (v1.1) `transfer-per-asset-summary.ts:172` `canPreviewEstimated` | `primary.useEstimatedAcquisition` → 같은 술어로 거른 값(상가는 이 게이트에서 이미 빠진다 `:178`) |
| ⑥ (v1.1) 같은 파일 `:590`·`:591` | `a.useEstimatedAcquisition` → 같은 술어로 거른 값(상가 환산은 그대로) |
| ⑥ (v1.1) `transfer-per-asset-direct.ts:149` | `a.isSalesCaseAcquisition` → 같은 술어로 거른 값 |
| ⑧ 컴패니언 `transfer-tax-validate.ts:445` | `continue` 조건에 `causeHidesAssetAcqMode(form.assets[i])` 추가 |
| ⑤⑧ 두 칸 술어 (v1.1 · Q-6 b) `building-std-two-parts.ts:101`(origin/master) | `(asset.acquisitionCause === "carryover_gift" \|\| asset.useEstimatedAcquisition !== true)` → `(causeHidesAssetAcqMode(asset) \|\| asset.useEstimatedAcquisition !== true)`. 이 술어는 `assetKind === "building"`만 받으므로(`:96`) 상가 예외는 닿지 않는다. 주석 `:87-91`의 「④가 환산으로 계산하므로」도 고친다 |

(v1.1) 같은 「거른 세 플래그」를 여러 곳이 쓰므로 leaf에 두 번째 함수를 함께 둔다(이름은 구현 때 · 예):

```ts
/** 이 원인 화면에서 실제로 보이는 자산 단위 산정 방식 플래그 — 상가 환산 토글만 보인다(Q-3 a). */
export function visibleAssetAcqFlags(asset: Pick<AssetForm, "assetKind" | "isMixedUseHouse" | "acquisitionCause" | "useEstimatedAcquisition" | "isAppraisalAcquisition" | "isSalesCaseAcquisition">) {
  const hidden = causeHidesAssetAcqMode(asset);
  return {
    useEst: asset.useEstimatedAcquisition === true && !(hidden && asset.assetKind !== "commercial_building"),
    appraisal: asset.isAppraisalAcquisition === true && !hidden,
    salesCase: asset.isSalesCaseAcquisition === true && !hidden,
  };
}
```

④ 다건 3플래그 · ⑥ 네 곳 · `acqEstimatedLeaf`가 이 함수를 읽는다. leaf의 import는 타입 + `transfer-tax-validate-gift-163-9.ts`(그 파일의 import는 타입 하나 `:19`)뿐이라 `building-std-two-parts.ts`가 import해도 런타임 순환이 늘지 않는다(코드 판독 — madge 실행은 Pre-Do에서 · V-6).

- ⑧ 본 검증·⑤는 바꾸지 않는다. ⑧은 이미 두 원인에서 플래그를 읽지 않는다 — 이 술어로 ④·⑥이 ⑧에 맞춰진다.
- `acqEstimatedLeaf`를 쓰는 `hasPre1990LandEstimation`(`transfer-pre1990-land-gate.ts:75`)은 매매에서만 leaf를 읽으므로 1990 게이트는 바뀌지 않는다(코드 판독 — 대조 anchor로 고정 · §7.1 C4).
- 파일 크기: `acq-estimated-leaf.ts` 65줄 · `transfer-tax-validate.ts` 710줄 · `multi-transfer-property-payload.ts` 633줄 · `transfer-per-asset-summary-helpers.ts` 212줄. 각 +1~4줄이라 800줄 트리거에 닿지 않는다. `transfer-tax-api.ts`(785줄)는 고치지 않는다.
  - (v1.1) `lib/stores/transfer-per-asset-summary.ts` 760줄 · `transfer-per-asset-direct.ts` 193줄 · `building-std-two-parts.ts`(origin/master). 앞의 것은 바꾸는 줄이 식 안의 치환이라 +1(import)이지만 이미 ≥750 위험구간이다 — CLAUDE.md 「기회주의적 분리」 대상(Q-10).

### 4.3 (a) 시제품 실측 (probe P2 — `acqEstimatedLeaf`만 mock으로 바꿈)

`acqEstimatedLeaf`를 「이월과세·신축이면 세 플래그 false」로 감싼 mock으로 §1.2·§1.3 시료를 다시 돌렸다(상가 예외·다건·⑥·⑧ 컴패니언은 시제품에 넣지 않았다).

| 시료 | 결과 |
|---|---|
| 이월과세 토지·주택 — 없음 · 환산 · 환산 + 숨은 기준시가 · 감정 + 1.5억(+ 숨은 `standardPriceAtAcq` 1억) · 감정(값 없음) · 매매사례 + 1.5억 | **모두 ⑧ 통과 · 200 · 169,060,000** · 본문 useEst false / actual / 취득시 기준시가 없음 |
| 신축 토지 — 같은 5행 | **모두 200 · 165,060,000** |

→ 단건은 leaf 한 곳으로 「잔재 없음」 행과 같아진다. 다건(`multi-transfer-property-payload.ts`)은 leaf를 쓰지 않으므로 이 시제품으로 고쳐지지 않는다 — Q-4가 따로 필요하다. 이월과세 일반 환산은 조사 probe에서 잔재 없음 상태의 본문이 `acquisitionMethod: actual`이고 194,010,000이었다 — 수정 뒤 잔재 행이 그 상태가 된다(대조 anchor C1로 고정).

### 4.4 엔진 방어선 (Q-5)

`buildInputB`에서 `acquisitionMethod`를 actual로 두고 `appraisalValue`·`similarSalesValue`를 지우는 것(근거 영 §163⑨), `inputABase`에서 `ct.useEstimatedAcquisition`이 false면 최상위 useEst를 무시하는 것. API 직접 호출에도 효과가 있다. 다만 최상위 appraisal·salesCase·useEst를 일부러 싣는 이월과세 경로가 있는지 확인하지 않았다 — 후보: 일반건물 route 카드(`transfer-tax-carryover.ts:270-279` 주석의 `usedEstimatedAcquisition`) · 부담부증여 K-6/K-7(V-7). 그래서 별건으로 둔다.

### 4.5 (v1.1) 신축 건물 × 일괄양도 안분 — `building-std-two-parts.ts:101` (probe P3)

시료: `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts`의 신축 건물(`NEW` · 사용승인 2005-06-01 · 신축비용 2억 · 100㎡ · 양도시 ㎡당 300만 · 건물분 4천만) + 매매 토지 · 계약 10억 · 안분. 잔재 = 자산 `useEstimatedAcquisition: true` + 옛 위젯 키 `standardPriceAtTransfer` 3억(토지분만). 세율 mock.

| 자산 | 수정 전(현행 술어) | Q-1 (a) leaf만 (술어 :101 그대로) | Q-6 (b) 함께 |
|---|---|---|---|
| 잔재 + 옛 키 3억 | 두 칸 술어 false · ⑧ 통과 · **400** `standardPriceAtAcquisition` 「환산취득가 사용 시 취득시 기준시가 필수」 | 술어 false · ⑧ 통과 · 200 · 결정세액 **202,410,000** (키 3억) | ⑧ `buildingStandardPriceAtTransfer`(건물분 칸 지목) |
| 잔재 + 옛 키 3억 + 숨은 `standardPriceAtAcq` 1.5억 | ⑧ 통과 · 200 · **186,387,000**(신축비용을 버리고 환산 · `acquisitionMethod: estimated`) | 202,410,000 | 위와 같음 |
| 두 칸 입력(키 3.4억) | — | — | ⑧ 통과 · 200 · **199,785,000**(바른 값 · `acquisitionMethod: actual`) |

- 즉 leaf만 고치면 400 막다른 길이 **+2,625,000 조용한 세액 차이**로 바뀐다(202,410,000 − 199,785,000). 숨은 취득시 기준시가가 있던 자산은 186,387,000 → 202,410,000으로 바뀌지만 여전히 틀린다.
- 「Q-6 (b) 함께」 열은 직접 재지 않았다. 대리 시료로 쟀다: 잔재 없는 같은 자산(옛 키 3억)은 술어 true · ⑧ `buildingStandardPriceAtTransfer`, 두 칸 입력은 키 340,000,000 · 199,785,000(현행 코드 · leaf mock 유무 둘 다 같음). leaf와 넓힌 :101이 잔재를 무시하면 이 경로의 나머지 소비처가 잔재를 읽지 않는다는 것은 코드 판독이다 — Pre-Do anchor R12로 실제 확인한다.
- 이 경로의 줄은 #4735 머지 뒤(origin/master `6b5bbe681`)와 `802493714`가 신축 자산에서 같은 값을 낸다 — 두 판의 차이(:101 이월과세 예외 · `donorBuiltOn`)는 둘 다 `acquisitionCause === "carryover_gift"`에서만 갈린다(diff 판독). probe는 `802493714` 워크트리에서 돌렸다.
- 「잔재 상태에서 옛 위젯이 키 3억(토지분만)을 만든다」는 `building-std-remaining-fixes.plan.md` 서술과 위 anchor 머리말(:5)을 근거로 한 시료다 — 잔재 상태의 화면 렌더로 재지는 않았다.
- 기존 anchor `building-std-nonpurchase-apportioned-two-parts.anchor.test.ts:169-173` V8‴(「신축 잔재 — 술어 false · 면적 패치가 3.4억 총액을 지우지 않는다」)는 Q-6 (b)로 뒤집힌다. 그 전제(「④가 환산으로 계산하므로 숨은 환산 분모를 지키면 안 된다」)가 Q-1 (a)로 사라지므로 **기대값을 바꾸는 것이 맞다**(술어 true · 면적 패치 뒤 ④가 그 칸을 읽지 않음을 함께 고정).

## 5. 14 동기화 지점 ((a) + Q-3 a + Q-4 a 기준)

| 지점 | 변경 |
|---|---|
| ① 폼 타입 | 없음 |
| ② initial | 없음 |
| ③ normalize(`migrateAsset`) | 없음 — 저장 잔재는 읽는 쪽이 무시한다 |
| ④ API 변환 | **변경** — 단건 `acq-estimated-leaf.ts`(→ `transfer-tax-api.ts`·`engine-std-price-at-transfer.ts`가 자동으로 따른다) · 다건 `multi-transfer-property-payload.ts:180-182` |
| ⑤ UI | (v1.1) 신축 건물 안분에서 판매 블록이 두 칸 위젯(`BuildingSaleStdParts`)으로 바뀐다 — `building-std-two-parts.ts:101` 술어 경유(Q-6 b). 그 밖에는 없음(라디오가 없다 · 상가 토글 유지) |
| ⑥ 사이드바 | **변경** — `isLumpSumMode` + (v1.1) `transfer-per-asset-summary.ts:172`(`canPreviewEstimated`)·`:590`·`:591` + `transfer-per-asset-direct.ts:149` |
| ⑦ 결과 | 없음(엔진 결과가 바르게 될 뿐) |
| ⑧ validation | **변경** — 컴패니언 매매사례 제한 `transfer-tax-validate.ts:445` + (v1.1) 두 칸 키 검증(`buildingStdTransferPartsError` — 같은 :101 술어를 따른다). 본 검증은 이미 맞다 |
| ⑨⑩ Zod enum | 없음 |
| ⑪ acquisitionDate fallback | 없음 |
| ⑫ Zod 입력 | 없음 |
| ⑬ body spread | 없음 |
| ⑭ route 매핑 | 없음 |
| 엔진 | 없음(Q-5 a) |

3중 패턴 점검: ⑤(라디오 없음) = ④(술어로 무시) = ⑧(본 검증이 플래그를 안 읽음 · 컴패니언 제한도 술어로 무시) = ⑥(`isLumpSumMode`·환산 프리뷰 게이트·「계산 후 표시」·매매사례 취득가액 네 곳 모두 술어로 무시 — v1.0은 `isLumpSumMode`만 적어 세 곳이 원시 플래그를 읽은 채 남았다 · §1.5 P3). 두 칸 술어(⑤⑧ 공용)도 같은 술어를 본다(Q-6 b). 상가 환산 토글은 ⑤에 보이고 ④·⑥·⑧ 모두 지금대로 읽는다.

## 6. 사용자 결정

| Q | 질문 | 선택지 |
|---|---|---|
| Q-1 | 잔재 처리 방식 | **(a) 추천** 읽는 쪽 leaf 술어(§4.1·§4.2). 이유: 저장 이력·세션·API 형태와 무관하게 한 곳에서 해소되고, 매매로 돌아가면 고른 방식이 살아나며, pre1990 Q-1 (a)와 같은 방향이다. 시제품으로 단건 「잔재 없음」 값과 같아짐을 확인했다(§4.3). / (b) 전환 patch + migrate — 저장값 migrate가 필요하고, 왕복 시 방식이 사라지고, 다른 진입 경로를 하나씩 막아야 하며 ④·⑥의 원시 플래그 읽기는 남는다. / (c) ⑧ 차단 — 끌 라디오가 없어 막다른 길. |
| Q-2 | 원인 범위 | **(a) 추천** 이월과세 + 신축 둘 다. 이유: 같은 꼴(라디오 없음 · 전환 patch 빈 값)이고 같은 400·조용한 차이가 실측됐으며(§1.2·§1.3), ⑧이 이미 둘 다 플래그를 읽지 않는다. / (b) 이월과세만 — 신축은 pre1990 F4와 묶어 별건. |
| Q-3 | 상가 | **(a) 추천** 감정·매매사례 잔재만 무시하고, 환산은 화면 토글(`AssetSectionAcquisition.tsx:358`)이 보이므로 지금대로 읽는다. 상가 × 이월과세 × 환산 토글 ON이 법령·엔진상 무엇을 뜻하는지는 별건(V-5). / (b) 상가도 세 플래그 모두 무시 — 그러면 보이는 토글이 아무 일도 안 하게 되므로 ⑤에서 토글을 이월과세·신축에서 숨기는 변경이 함께 필요하다. |
| Q-4 | 다건 ④ | **(a) 추천** 같은 PR에서 다건 3플래그에 같은 술어를 덧붙인다. 이유: 같은 결함이 다건에서 같은 꼴로 재현된다(§1.4 — 400 · 146,366,000 · 259,611,000). 다건을 `acqEstimatedLeaf`로 통째로 바꾸면 승계 APT·부담부증여·원조합원 입주권 축까지 바뀌어 범위가 넓어진다(미측정). / (b) 단건만. / (c) 다건을 `acqEstimatedLeaf`로 바꾼다(pre1990 Q-3 a처럼 단건 식과 맞춤 — 그 밖의 축 영향 측정 필요). |
| Q-5 | 엔진 방어선 | **(a) 추천** 이번에는 하지 않음(§4.4). 이유: 화면 경로는 Q-1 (a)로 닫히고, 최상위 추계 값을 일부러 싣는 경로를 확인하지 않았다(V-7). / (b) 같은 PR에서 `buildInputB`·`inputABase`를 고친다. |
| Q-6 | `building-std-two-parts.ts:101`(비매매 건물 안분 키 두 칸 술어 — origin/master `(acquisitionCause === "carryover_gift" \|\| useEstimatedAcquisition !== true)`) | (v1.1 변경) **(b) 추천** 같은 PR에서 예외를 `causeHidesAssetAcqMode(asset) \|\| useEstimatedAcquisition !== true`로 넓힌다. 이유: #4735는 머지됐다(2026-12-24 03:34Z). 그 줄은 신축 잔재를 「④가 환산으로 계산하므로」 두 칸 경로에서 뺀다(주석 `:87-88`) — Q-1 (a)가 그 전제를 거짓으로 만든다. 넓히지 않으면 신축 건물 안분에서 400 막다른 길이 +2,625,000 조용한 차이로 바뀐다(§4.5). 새 leaf만 import하므로 그 파일의 「leaf만 import」 조건(origin/master `:64-68`)을 지킨다(madge 실행은 Pre-Do · V-6). 기존 anchor V8‴의 기대값을 바꾼다(§4.5). / (a) (v1.0 추천) 이번 PR은 건드리지 않는다 — 위 조용한 차이가 PR 사이에 생긴다. |
| Q-7 | 1990 래치 F3(이월과세 토지)·F4(신축 토지) | **(a) 추천** 별건 유지. 이유: 래치(`pre1990Enabled`)는 다른 필드이고, 이월과세는 증여자 쪽 축(`carryover.useEstimatedAcquisition`)을 따로 걸어야 한다(pre1990 Q-2 이유 `:386`). 이번 술어를 그 후속에서 재사용한다. / (b) 이번에 `hasPre1990LandEstimation`도 좁힌다. |
| Q-8 | 화면 안내 · 저장 이력 고지 | **(a) 추천** 둘 다 없음. 이유: 수정 뒤 숨은 값이 계산에 쓰이지 않는다(pre1990 Q-6·Q-7 · PHD Q-8·Q-9 선례). / (b) 이월과세·신축 카드에 한 줄 · 이력 카드 고지. |
| Q-9 | (v1.1) 다건 완성도 `calcPropertyCompletion`(`lib/calc/multi-transfer-tax-validate.ts:98-114` · `:107` `primary?.useEstimatedAcquisition ? standardPriceAtAcq && standardPriceAtTransfer : true`) | **(a) 추천** 범위 밖. 이유: 완성도 %는 다건 배지(`app/calc/transfer-tax/multi/MultiTransferSteps.tsx:89` variant)·탭(`components/calc/transfer/AssetTabBar.tsx:75-76`)·빈 항목 판정(`lib/calc/transfer-multi-load-entry.ts:110` — 0%일 때만)에 쓰여 세액에 닿지 않는다(코드 판독). P3에서 §1.2 시료 환산 잔재(값 없음)는 83% · 나머지 100%였다. / (b) 같은 술어(`visibleAssetAcqFlags(primary).useEst`)로 바꾼다 — 1줄. |
| Q-10 | (v1.1) `lib/stores/transfer-per-asset-summary.ts` 760줄 | **(a) 추천** 같은 PR의 별도 커밋에서 ≤700으로 분리한다. 이유: CLAUDE.md 「기회주의적 분리 — 기능 작업으로 이미 연 파일이 ≥750 위험구간이면 그 김에 깊게 분리」. / (b) 이번엔 식 치환(+1줄)만 하고 분리는 별건. |

### 6.1 기존 사용자 결정과의 관계

- 증여·상속 전환(B1 · 2026-10-02 · 상속 2026-10-26)은 쓰는 쪽 patch + 복원 migrate를 골랐다. 이 계획서는 그 결정을 건드리지 않는다 — 두 원인에는 계속 patch가 돈다. 이번 술어는 이월과세·신축에만 건다.
- pre1990 래치 잔재(2026-12-23 「모두 추천안으로」)와 같은 방향(읽는 쪽 · 안내·고지 없음)이다.
- (v1.1) **multi-carryover-estimated Q-3 (a)**(2026-12-23 「모두 추천안으로」 · `docs/00-pm/multi-carryover-estimated.plan.md:176-177`) — 「잔재 자체와 단건 H5는 별건으로 조사 계획을 세운다」. 이 계획서가 그 별건이다. 그 계획서가 후보로 적은 「`giftEstimationClearPatch` 범위 확대」(`:158`)는 이 계획서 Q-1 (b)에 해당하고, 추천은 (a)(읽는 쪽 술어)다 — 그 결정은 방법을 정하지 않았으므로 모순이 아니다. 그 PR이 고친 다건 `isCarryoverGeneral` 갈래(CO-6)는 다건 ④에서 `useEstimatedAcquisition`(`multi-transfer-property-payload.ts:316-320`)·기준시가 2키(`:325-341`)를 `isEstimated`보다 먼저 판정하므로 새 술어의 영향을 받지 않는다(코드 판독). 바뀌는 것은 본문 `acquisitionMethod`(`:357` — 잔재가 있으면 estimated → actual)뿐이다. 단건에서는 같은 본문 차이가 세액을 바꾸지 않았다(§1.2 조사 probe · 194,010,000) — 다건 CO-6b(299,343,000)는 §7.4 회귀로 확인한다.

## 7. 테스트 계획

### 7.1 Pre-Do anchor (수정 전 실패를 먼저 확인)

새 파일 `__tests__/calc/cause-hidden-acq-mode-residue.anchor.test.ts`(경로: 화면 폼 → ⑧ → ④ fetch 가로챔 → route · `makeMockRates`). 수정 전 기대값과 다른 값이 나와야 한다.

| ID | 시료 | 기대(수정 뒤) | 수정 전 실측 |
|---|---|---|---|
| R1 | §1.2 이월과세 토지 · 환산 잔재(값 없음) | ⑧ 통과 · 200 · 169,060,000 | 400 |
| R2 | 같은 · 환산 + 숨은 기준시가 | 169,060,000 | 133,060,000 |
| R3 | 같은 · 감정 + 1.5억 / 매매사례 + 1.5억 | 169,060,000 / 169,060,000 | 236,010,000 / 236,010,000 |
| R4 | 같은 · 감정(값 없음) | 200 · 169,060,000 | 400 `appraisalValue` |
| R5 | 주택으로 R1~R3 | 169,060,000 | R1~R3과 같은 값 |
| R6 | §1.3 신축 토지 · 환산 / 환산 + 숨은 기준시가 / 매매사례 + 1.5억 | 165,060,000 | 400 / 142,766,667 / 181,410,000 |
| R7 | 다건 §1.2 시료 · 환산 / 환산 + 숨은 기준시가 / 감정·매매사례 + 1.5억 | `totalTax` 185,966,000 | 400 / 146,366,000 / 259,611,000 |
| R8 | 함께 양도 주 자산(§1.4 조사 시료) · 환산 + 숨은 기준시가 / 감정 + 1.5억 | 436,935,000 | 396,435,000 / 508,935,000(조사 probe 값 — anchor 작성 때 수정 전 값을 다시 잰다) |
| R9 | 함께 양도 두 번째 자산 이월과세 · 매매사례 잔재 | ⑧ 0건 · 436,935,000 | ⑧ 「첫 번째 자산에서만」 |
| R10 | (v1.1 고침) ⑥ `computeTransferPerAssetSummary(form, null).rows[0]` — §1.2 이월과세 토지 · 환산(값 없음) / 환산 + 숨은 기준시가 / 매매사례 + 1.5억 / 감정(값 없음), 신축 토지 같은 4행 | `acqPrice`·`acqPending`·`expensePending`이 잔재 없음 행과 같다(0 · false · false) | §1.5 P3: (0 · true · true) / (266,666,666 · false · true) / (150,000,000 · false · true) / (0 · false · true) |
| R12 | (v1.1) §4.5 신축 건물 + 환산 잔재 + 안분 — 옛 키 3억 / 두 칸 입력 | ⑧ `buildingStandardPriceAtTransfer` / 200 · 199,785,000 | ⑧ 통과 · 400 / (잔재 상태에선 두 칸 위젯이 안 그려짐) |
| R11 | 상가 이월과세 · 감정·매매사례 + 1.5억 | 잔재 없음 값(anchor 작성 때 잰다) | 조사 probe 236,010,000 |

대조(수정 전후 같아야 한다):
- C1 이월과세 일반 환산(`carryover.useEstimatedAcquisition` + `general`) · 환산 잔재 → 194,010,000(조사 시료) 불변.
- C2 매매 + 환산 / 감정 / 매매사례 — 기존 anchor 값 불변.
- C3 재개발 이월과세(`AssetAreaRedevelopment` 경로 · §166③ 환산) — 기존 anchor 값 불변(일반 범위 술어를 지키는 그물). (v1.1) 파일: `__tests__/components/redev-carryover-est-pre-approval-expense.anchor.test.tsx` · `__tests__/components/redev-carryover-residue-bundle.anchor.test.tsx`. **M3 실측(probe P4)**: 두 파일을 복사해 `acqEstimatedLeaf`를 「일반 범위 없이 이월과세·신축이면 세 플래그를 끈다」로 mock하자 8건이 깨졌다(est-pre-approval-expense 3건 — `B 채택` 기대 → A 채택 · 결정세액 452,679,899 기대 → 589,002,899·586,508,099 / residue-bundle 5건 — 322,607,280 기대 → 334,290,000 · 명세서 인가 전 분 「§166③ — 권리가액 × 증여자 취득 당시 기준시가」 라벨이 「증여자 취득가액 = 0」으로). 같은 실행에서 원본 두 파일은 통과했다(62건). 이 실측은 ④ 단건 leaf 갈래만 뮤테이션했다 — 다건·⑥ 갈래의 M3는 Pre-Do 때 같은 방법으로 잰다.
- C6 (v1.1) `building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V1~V10 — V8‴(:169-173)만 기대값을 바꾸고(§4.5) 나머지는 불변. 이월과세 V4·V8′·V8″도 불변(술어가 이미 이월과세를 넣는다).
- C4 1990 래치 anchor(`pre1990-latch-residue` 계열) 불변.
- C5 상가 이월과세 · 환산 토글 ON — 수정 전후 같은 결과(값은 V-5 확인 전이므로 「같음」만 고정).

### 7.2 화면 anchor

`CompanionAcquisitionCauseSection` harness: 매매 → 「환산취득가」 클릭 → 「이월과세(증여)」 클릭 → 상태에 잔재가 남음을 고정(이 계획은 잔재를 지우지 않는다) → ⑧ → ④ → route 200 · 169,060,000.

### 7.3 E2E 1건

`e2e/` 양도 화면: 매매 토지에서 환산 선택 + 기준시가 입력 → 취득원인 이월과세 → 증여자 실가 입력 → 계산 → Network 본문 `acquisitionMethod: "actual"` · 결과 표시. 브라우저 수동 확인도 Playwright로 한다(V-9).

### 7.4 회귀 범위

`npx vitest run __tests__/calc/ __tests__/components/ __tests__/api/` 중 carryover·newConstruction·acq-estimated·pre1990·successor·redev·commercial 관련, 그다음 `npm run test:transfer`.
- (v1.1) 반드시 포함: `__tests__/calc/multi-carryover-parity.anchor.test.ts` [CO-6](특히 CO-6b 숨은 자산 환산 잔재 · 299,343,000 · CO-6d 파트 B + 잔재) · `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` · `__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts`(#4735) · C3 두 파일 · ⑥ 사이드바 anchor(`__tests__/lib/transfer-per-asset-summary.*` · `__tests__/stores/transfer-per-asset-summary-*`).

## 8. 뮤테이션 목록 (각각 원복 · 잡히는 anchor)

| # | 뮤테이션 | 잡혀야 할 anchor |
|---|---|---|
| M1 | 술어 원인 목록에서 `newConstruction` 제거 | R6 |
| M2 | `carryover_gift` → `gift` | R1~R5 |
| M3 | 일반 범위(`giftEstimationGenericScope`) 조건 제거 | C3(재개발 이월과세 환산이 꺼진다) |
| M4 | 상가 예외 제거(상가도 환산 무시) | C5 |
| M5 | 다건 갈래 제거 | R7 |
| M6a | (v1.1 분할) ⑥ `isLumpSumMode` 갈래 제거 | R10 `expensePending` |
| M6b | ⑥ `canPreviewEstimated`(`transfer-per-asset-summary.ts:172`) 갈래 제거 | R10 환산 + 숨은 기준시가 행 `acqPrice`(266,666,666) |
| M6c | ⑥ `:590`·`:591` 갈래 제거 | R10 환산(값 없음) 행 `acqPending` |
| M6d | ⑥ `transfer-per-asset-direct.ts:149` 갈래 제거 | R10 매매사례 행 `acqPrice`(150,000,000) |
| M7 | ⑧ 컴패니언 갈래 제거 | R9 |
| M8 | leaf의 감정·매매사례 축만 제거(환산 축 유지) | R3·R4 |
| M9 | (v1.1) `building-std-two-parts.ts:101`을 origin/master 식으로 되돌림 | R12 |

## 9. 위험

- 재개발·입주권·일반건물·겸용에서 자산 단위 플래그가 다른 뜻으로 쓰인다 — 일반 범위 술어로 막고 C3·M3으로 고정한다.
- P4 B(건물만 이월과세 + 토지 매매)는 매매 블록이 보이는 경로다(`CompanionAcquisitionCauseSection.tsx:240` `buildingCarryoverOn`). ④ 단건은 `d2Mix`(`acq-estimated-leaf.ts:54`)가 이미 플래그를 무시하므로 바뀌지 않는다. ⑥·⑧ 컴패니언은 새 술어가 원인만 보므로 P4 B에서도 플래그를 무시하게 된다 — 그 화면 라디오가 무엇을 쓰는지 확인 필요(V-10). 문제가 되면 술어에서 P4 B를 빼야 하는데, `partCarryover`는 `transfer-land-part-cause.ts`(leaf 아님)에 있다.
- 같은 파일 충돌: (v1.1) #4735·#4736·#4737은 모두 머지됐다(origin/master `6b5bbe681`). 착수는 그 위에서 한다. 이 계획은 `CompanionAcquisitionCauseSection.tsx`를 고치지 않는다. `building-std-two-parts.ts`는 Q-6 (b)로 :101 한 줄과 주석을 고친다 — 착수 직전에 열린 PR이 같은 파일을 건드리는지 다시 본다.
- (v1.1) Q-6 (b)는 신축 건물 잔재 자산의 판매 블록을 두 칸 위젯으로 바꾼다. 단건 모드에서 면적 패치가 숨은 환산 분모 총액을 비우게 되지만, Q-1 (a) 뒤에는 ④가 그 자산을 환산으로 보내지 않으므로 읽는 곳이 없다(코드 판독 — R12·C6로 고정).
- 감정·매매사례 잔재 사용자는 수정 뒤 세액이 내려가거나 올라간다(§1.2 — 방향은 시료마다 다르다). 저장 이력을 다시 계산하면 값이 바뀐다(Q-8 고지 없음).

## 10. 범위 밖

- 엔진 방어선(Q-5) · 1990 래치 F3·F4(Q-7) · 다건 완성도 `calcPropertyCompletion`(Q-9 a — `multi-transfer-tax-validate.ts:107` 원시 `useEstimatedAcquisition` · 표시 전용). (v1.1: `building-std-two-parts.ts:101`은 Q-6 (b)로 범위 안이 됐다.)
- 일반건물 이월과세(파트 모드 `gbPartModes`가 따로 있다) · 재개발 APT·입주권(§166③ 토글) · 겸용(이월과세 차단 `isMixedCarryoverUnsupported`).
- 그 밖에 원시 플래그를 읽지만 매매로 이미 한정된 곳(코드 판독 · 이번 결함과 무관 · 줄은 `802493714`): `selling-std-price-scope.ts:92-99` · `transfer-phrp-stdprice-link.ts:23-26` · `building-std-two-parts.ts:126-131`·`:238` · `transfer-tax-validate-depreciation.ts:36-40` · `phd-toggle-scope.ts:212`.
- (v1.1 정정) v1.0은 「그 밖에는 매매로 이미 한정된 5곳뿐」이라고 읽히게 적었다. 매매로 한정되지 않은 소비처가 더 있었다: ⑥ `transfer-per-asset-summary.ts:172`·`:590-593` · `transfer-per-asset-direct.ts:149`(→ §4.2로 범위 안) · `multi-transfer-tax-validate.ts:107`(Q-9 범위 밖). `lib`·`app`·`components`에서 세 원시 플래그를 읽는 파일은 128개다(`grep -rln` 실측) — 위 목록은 전수가 아니다. 이월과세·신축 자산에 닿는 소비처 전수 열거는 **확인 필요(V-14)**.

## 11. 확인 필요 (V-n 레지스터)

| V | 내용 | 막는 것 |
|---|---|---|
| V-1 | 이월과세 phd·apd 방식(`carryover.estimationMode`) + 자산 단위 잔재 — 잔재 없음 상태와 같아지는지 | R 행 추가 여부 |
| V-2 | 일반건물 이월과세 + 잔재(시료가 ⑧ 「토지면적」에서 먼저 멈춤) | 범위 밖 판단 확정 |
| V-3 | 부담부증여 × 이월과세 + 환산 잔재(감정·매매사례는 `bgIgnoresAssetAppraisalSalesCase`가 이미 거름) | 술어에 부담부증여를 넣을지 |
| V-4 | 승계 입주권 이월과세(`isCarryoverSuccessorRight` 경로 · 입주권은 일반 범위 밖) + 잔재 | 범위 밖 판단 확정 |
| V-5 | 상가 × 이월과세 × 환산 토글 ON의 법령·엔진 동작(⑧은 상가 환산 검증 `:258-260`이 이월과세 분기보다 앞) | Q-3 (b) 재검토 |
| V-6 | (v1.1 갱신) #4735는 머지됐고 신축 건물 안분의 ④⑧ 값은 §4.5로 쟀다. 남은 것: ① 잔재 상태 화면 렌더에서 옛 위젯이 키 3억(토지분만)을 만드는지 · ② 넓힌 :101 + leaf를 함께 넣은 실제 값(§4.5는 잔재 없는 자산으로 대리) · ③ 새 leaf를 import한 뒤 `npx madge --circular` 수 불변 | R12 · Q-6 (b) |
| V-7 | 엔진 A·B에 최상위 추계 값을 일부러 싣는 경로(일반건물 route 카드 · 부담부증여 K-6/K-7) | Q-5 (b) |
| V-8 | 신축 원인 + 추계의 법령상 경로(신축 + 감정·환산은 매매 + `isSelfBuilt` 경로) | 없음(화면에 선택지 없음) |
| V-9 | 브라우저(Playwright) 재현 — 이번 실측은 jsdom harness·route 호출뿐 | §7.3 |
| V-10 | P4 B(건물만 이월과세)에서 매매 블록 라디오가 자산 단위 플래그를 쓰는지 · ⑥·⑧ 컴패니언 변화 | §9 · 술어 범위 |
| V-11 | `engine-std-price-at-transfer.ts:86` 컴패니언 양도시 칸 노출 술어가 잔재로 「칸이 보인다」고 판정하는 영향(⑧ 컴패니언 이월과세) | 컴패니언 갈래 추가 여부 |
| V-12 | 증여·상속 전환에서 일반 범위 밖 종류(일반건물·재개발·입주권·겸용)의 잔재 | 없음(각자 경로 — `CompanionAcquisitionCauseSection.tsx:166-168` 주석) |
| V-13 | (v1.1) 영 §163⑨ 단서 1·2호(1990.8.30. 전 증여 토지 · 건물 기준시가 고시 전 증여 건물)와 법 §97의2① 「양도일부터 소급하여 10년」(종전 5년) 기간이 앱이 받는 양도일 범위에서 겹치는지 · 겹치면 시나리오 B가 단서 금액을 쓰는지 | 없음(단서 금액에도 수증자 추계 3종 자리가 없다 · §3.2) |
| V-14 | (v1.1) 원시 3플래그 소비처(128개 파일) 중 이월과세·신축 자산에 닿는 곳 전수 | §4.2 범위 확정 |
| V-15 | (v1.1) 이월과세·신축 화면에 자산 단위 `fixedAcquisitionPrice` 칸이 보이는지 — 안 보이면 ⑥이 숨은 칸 값을 취득가액으로 보인다(P3: 플래그 없이 그 칸만 1.5억이어도 150,000,000 · `transfer-per-asset-direct.ts:152-153`). 신축은 그 칸이 신축비용이라 보인다(⑧ `transfer-tax-validate-acquisition.ts:404-406`) | 별건 여부 |

## 12. 실측 probe 목록 (모두 지움)

- 조사 probe `__tests__/calc/zz-probe-d3est-residue.test.tsx`(jsdom) — S0(화면 전환) · S2·S3·S4(이월과세 단건) · S5(함께 양도) · S6(다건) · S7(신축 3종) · S8(복원) · S9(렌더·사이드바). 이 계획서의 「조사 probe」 값.
- 재실측 probe P1 `__tests__/calc/zz-probe-d3plan-residue.test.ts` — §1.2 토지·주택 6행 · §1.3 신축 토지 5행 · 다건 5행 · `isLumpSumMode`. 조사 값과 원 단위까지 같았다(169,060,000 · 133,060,000 · 236,010,000 · 400 2종 · 165,060,000 · 142,766,667 · 181,410,000 · 185,966,000 · 146,366,000 · 259,611,000).
- 시제품 probe P2 `__tests__/calc/zz-probe-d3plan-proto.test.ts` — `acqEstimatedLeaf` mock(§4.3).
- (v1.1) probe P3 `__tests__/calc/zz-probe-d3rev-main.test.ts` — §1.5 ⑥ 표(`isLumpSumMode` mock 유무) · §1.2 단건 route 재확인(수정 전 169,060,000 · 400 · 133,060,000 · 236,010,000 · 400 `appraisalValue` / leaf mock 뒤 모두 169,060,000) · §4.5 신축 건물 안분(400 · 186,387,000 · 202,410,000 · 199,785,000). 이 probe의 단건 폼은 `addressJibun`이 비어 ⑧이 주소에서 멈췄다 — ⑧ 통과 여부는 P1 값을 쓴다. 워크트리 `802493714`에서 돌렸다.
- (v1.1) probe P4 `__tests__/components/zz-probe-d3rev-m3-*.test.tsx` — C3 두 anchor 복사본 + M3 leaf mock(§7.1 C3).
- 열린 PR 확인: `git diff --stat origin/master...origin/<branch>` — #4735(`building-std-two-parts.ts`·`CompanionSaleModeBlock.tsx`·`transfer-tax-validate-asset.ts` 등) · #4736(`bundled-route.ts`만) · #4737(`building-std-two-parts.ts`·`selling-std-price-scope.ts`·`transfer-tax-validate-asset.ts`·화면 컴포넌트). 이 계획이 고치는 파일(`acq-estimated-leaf.ts`·`multi-transfer-property-payload.ts`·`transfer-per-asset-summary-helpers.ts`·`transfer-tax-validate.ts`·새 leaf)은 셋 다 건드리지 않는다. #4736의 주 자산 ③ 양도가액 변경은 의제취득일 전 상속·증여 경로라 이 시료(이월과세 2023 · 신축 2015)와 닿지 않는다(코드 판독).

## 13. 구현 (사용자 결정 2026-12-24 「모두 권장안으로」)

결정: Q-1 (a) · Q-2 (a) · Q-3 (a) · Q-4 (a) · Q-5 (a) · **Q-6 (b)** · Q-7 (a) · Q-8 (a) · Q-9 (a) · Q-10 (a). 브랜치 `fix/carryover-stale-estimated-flag`(origin/master `9fca33b61`에서 분기). 착수 전에 인용한 file:line을 모두 다시 열었다 — 고친 파일의 줄은 계획서와 같았다(`transfer-per-asset-summary.ts:172`·`:590-591` · `transfer-per-asset-direct.ts:149` · `transfer-tax-validate.ts:445` · `building-std-two-parts.ts:101` · `multi-transfer-property-payload.ts:180-182` · `acq-estimated-leaf.ts:57-63`).

### 13.1 바꾼 곳 (줄은 구현 커밋 기준)

| 층 | 파일:줄 | 내용 |
|---|---|---|
| 새 leaf | `lib/calc/asset-acq-mode-hidden.ts:15` `causeHidesAssetAcqMode` · `:23` `visibleAssetAcqFlags` | 일반 범위(`giftEstimationGenericScope`) × 이월과세(증여)·신축(자가건축). 상가는 환산만 그대로 읽는다(Q-3 a). import는 타입 1개 + `transfer-tax-validate-gift-163-9.ts`(그 파일도 타입 import 1개)뿐 |
| ④ 단건 | `lib/calc/acq-estimated-leaf.ts:59` | 감정·매매사례·환산 세 플래그를 `visibleAssetAcqFlags`로 읽는다 |
| ④ 다건 | `lib/calc/multi-transfer-property-payload.ts:182-185` | 같은 함수로 3플래그(Q-4 a — `acqEstimatedLeaf`로 통째로 바꾸지 않았다) |
| ⑥ | `lib/stores/transfer-per-asset-summary-helpers.ts:59` `isLumpSumMode` · `lib/stores/transfer-per-asset-summary.ts:165` 환산 프리뷰 게이트 · `:442` 다건 「계산 후 표시」 · `lib/stores/transfer-per-asset-single-acq.ts:105` 단건 「계산 후 표시」 · `lib/stores/transfer-per-asset-direct.ts:150` 매매사례 취득가액 | 네 곳 모두 같은 함수 |
| ⑧ | `lib/calc/transfer-tax-validate.ts:448` | 컴패니언 매매사례 제한의 첫 조건을 `!visibleAssetAcqFlags(…).salesCase`로 |
| ⑤⑧ 두 칸 술어 | `lib/calc/building-std-two-parts.ts:102` | `(causeHidesAssetAcqMode(asset) \|\| asset.useEstimatedAcquisition !== true)` (Q-6 b) · 주석 `:88-92` 고침 |
| 분리(Q-10 a · 별도 커밋) | `lib/stores/transfer-per-asset-summary.ts` 761 → 611줄 | 결과 매칭 블록 → `lib/stores/transfer-per-asset-result-echo.ts`(102줄 · `assetResultEchoOf`), 단건 취득가액 fallback 체인 → `lib/stores/transfer-per-asset-single-acq.ts`(107줄 · `singleAcqFallback`). 원문을 그대로 옮겼고 테스트는 고치지 않았다 |

엔진·⑨~⑭·⑤ 위젯·①②③(저장값)은 바꾸지 않았다. 남은 플래그는 지우지 않는다 — 매매로 돌아가면 고른 방식이 살아난다.

### 13.2 테스트

- 새 anchor `__tests__/calc/cause-hidden-acq-mode-residue.anchor.test.ts` 38건(R1~R12 · R11 · C1 · C2 · C5) · 화면 anchor `__tests__/calc/cause-hidden-acq-mode-residue.render.test.tsx` 1건(§7.2 — 매매 → 환산 클릭 → 이월과세 클릭 · 플래그 남음 · 라디오 0개 · ⑧ 통과 · route 200 · 169,060,000).
- **수정 전 실패**: 소스(lib)만 되돌리고 두 파일을 돌리면 39건 중 **32건 실패**(통과 7건은 잔재 없음 기준값 4건 · C1 환산 잔재 · C2 매매 · C5 상가 환산 토글 — 수정 전후 같아야 하는 대조). 화면 anchor는 `expected 'estimated' to be 'actual'`로 실패.
- 수정 전 실측값(anchor 머리 주석에 기록): 이월과세 토지·주택 환산 400 · 환산 + 숨은 기준시가 133,060,000 · 감정·매매사례 + 1.5억 236,010,000 · 감정(값 없음) 400 → 모두 169,060,000. 신축 토지 400 · 142,766,667 · 181,410,000 → 165,060,000. 다건 400 · 146,366,000 · 259,611,000 → 185,966,000. 함께 양도 주 자산 400 · 396,435,000 · 508,935,000 → 436,935,000. 두 번째 자산 매매사례 잔재 ⑧ 「첫 번째 자산에서만」 → 통과 · 436,935,000. 상가 이월과세 감정·매매사례 236,010,000 → 169,060,000. 이월과세 일반 기준시가 환산 + 감정·매매사례 잔재 234,750,000 → 133,060,000(이 시료는 증여일 평가액 4억이라 §1.2 조사 시료의 194,010,000과 다르다). 신축 건물 안분 옛 키 3억: ⑧ 통과 · ⑫ 400 → ⑧ `buildingStandardPriceAtTransfer` · 두 칸 입력 199,785,000. ⑥(§1.5 표 그대로) → 잔재 없음 행과 같음.
- **기대값을 바꾼 기존 테스트 2건**(Q-6 b로 전제가 사라짐 — 「④가 잔재로 환산 계산」):
  - `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` V8‴: 술어 false · 면적 패치 뒤 총액 340,000,000 유지 → **술어 true · 면적 패치 뒤 총액 "" · `acqEstimatedLeaf().isEstimated` false**.
  - `__tests__/calc/building-std-donor-built-apportioned-two-parts.anchor.test.ts` DB8c(계획서 C6에 없던 같은 전제의 짝): 신축 잔재 술어 false → **true**.
- 뮤테이션(각각 원복 · `git diff` 일치 확인 · 대상 6파일 113건): M1 9건 실패(R6·R10 신축·R12·V8‴·DB8c) · M2 32건 · M3 8건(C3 두 파일 — 계획서 P4와 같은 8건) · M4 1건(C5) · M5 4건(R7) · M6a 3건 · M6b 1건 · M6c 1건 · M6d 2건(R10) · M7 1건(R9) · M8 19건(R3·R4 등) · M9 4건(R12·V8‴·DB8c). **12개 모두 잡혔다.** M6a~d는 분리 커밋 뒤 새 위치에서 다시 돌려 같은 결과.
- 회귀: 관련 491파일(carryover·신축·acq-estimated·pre1990·successor·redev·commercial·per-asset·two-parts 등) 전부 통과. 분리 뒤 사이드바 관련 76파일 1,448건 통과. 전체 `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,894파일을 150개씩 40회 — **실패 0**(5,893파일 통과 · 1파일 기존 skip · 76,679건 통과). `npx tsc --noEmit -p .` 0건.
- E2E `e2e/carryover-stale-acq-mode-flag.spec.ts`(§7.3): 매매 토지 환산 + 기준시가 시드 → 「이월과세(증여)」 클릭 → 플래그 남음 · 라디오 0개 → 이월과세 블록 값 주입 → 계산 → 요청 본문 `["actual", false, undefined]`. 수정 후 통과(`E2E_PORT=3102 … --retries=0 --workers=1`) · 소스를 되돌리면 `["estimated", true, 100000000]`으로 실패.
- madge(`--circular --extensions ts,tsx --ts-config tsconfig.json lib components app`): 기본 1,213 → 1,214(수정 커밋) → 1,217(분리 커밋). 늘어난 4개는 모두 `import type` 간선(새 leaf의 `AssetForm` · 분리 파일의 `TransferAPIResult`)으로 닫히는 고리다. 타입 import를 빼고 센 런타임 고리(`.madgerc` `skipTypeImports`)는 **126 → 126 → 126** — 늘지 않았다.

### 13.3 남은 한계

- Q-5: 엔진 방어선(`buildInputB`·`inputABase`)은 없다 — API를 직접 부르면 잔재가 여전히 세액을 바꾼다(V-7).
- Q-7: 1990 래치 F3·F4는 별건.
- Q-9: 다건 완성도 `calcPropertyCompletion`(`lib/calc/multi-transfer-tax-validate.ts:107`)은 원시 `useEstimatedAcquisition`을 읽는다 — 표시 전용(배지·탭).
- V-15: 감정 잔재 + 자산 단위 `fixedAcquisitionPrice` 칸 값이 있으면 ⑥ 취득가액은 그 칸 값(1.5억)을 보인다(필요경비 pending만 풀린다 — anchor R10 마지막 행이 고정). 신축은 그 칸이 신축비용이라 맞다.
- V-14: 세 원시 플래그의 소비처 전수는 확인하지 않았다 — 이번에 고친 곳은 §4.2 목록뿐이다.
- V-5(상가 × 이월과세 × 환산 토글 ON의 법령·엔진 동작)·V-10(P4 B)·V-1·V-3·V-4는 그대로 확인 필요.
- 브라우저 확인은 Playwright E2E 1건(§7.3)으로만 했다. 다건 화면·사이드바 표시는 jsdom·순수 함수 anchor로만 확인했다.

### 13.4 리뷰 후속 — §164⑨ 공익수용·공매 칸(⑤)과 검증(⑧)도 남은 환산 플래그를 읽고 있었다

**리뷰 지적(확인함)**: §5의 「⑤ = ④ = ⑧이 남은 플래그를 읽지 않는다」가 §164⑨ 게이트에서는 지켜지지 않았다. ⑧ 어댑터 `exprFactsFromAsset`(`lib/calc/transfer-tax-validate-expropriation.ts` 구 `:50`)이 원시 `useEstimatedAcquisition`을 그대로 넘겼고, 같은 사실을 ⑤ 칸 노출(`isExprPerSqmShown`) · ⑧ 필수 검사(원/㎡·주택 총액·토지분 총액·공매) · ④ 보상액 전송 게이트(`exprCompensationSendGates`)가 썼다. ⑤ `ExpropriationBlock.tsx` 구 `:73`·`:76`과 `AuctionBlock.tsx` 구 `:54`도 원시 플래그를 직접 읽었다. 이 PR 뒤 ④는 이월과세(증여자 실가)·신축 자산에 환산을 보내지 않으므로(엔진 `applyExpropriationValuation`은 `!useEstimatedAcquisition`이면 null) 남은 플래그로 칸이 열리고 ⑧이 값을 요구해도 그 값은 계산에 쓰이지 않았다.

수정 전 실측(anchor로 고정 — 시료는 §13.2와 같다 · 양도원인 공익수용 또는 공매·경락 토글):

| 자산 | 잔재 | 수정 전 ⑧ | 수정 후 |
|---|---|---|---|
| 이월과세 토지 × 공익수용 | 환산 / 환산 + 숨은 기준시가 | `compensationPerSqm` 차단 | 통과 · 169,060,000(잔재 없음과 같음) |
| 이월과세 토지 × 공매·경락 | 같음 | `auctionPrice` 차단 | 통과 · 169,060,000 |
| 신축 토지 × 공익수용 / 공매·경락 | 같음 | `compensationPerSqm` / `auctionPrice` 차단 | 통과 · 165,060,000 |
| 이월과세 주택 × 공익수용 | 같음 | `housingCompensationTotal` 차단 | 통과 · 169,060,000 |
| ⑤ 이월과세·신축 토지 · 이월과세 주택 | 환산 | 원/㎡(또는 주택 총액) 칸·공매 토글 보임 | 숨김(매매 대조는 보임) |
| ⑤ 신축 건물 × 토지 취득일 분리 | 환산 | 토지분 보상 총액 칸 보임 | 숨김(매매 대조는 보임) |

**리뷰 처방을 그대로 쓰지 않은 부분**: 처방은 「`visibleAssetAcqFlags(asset).useEst`로 바꾼다」였다. 그대로 바꾸면 회귀 확인에서 `__tests__/components/carryover-donor-built-164-9-results.ui.anchor.test.tsx` 7건이 깨졌다(수용·공매 가산세 기준 75,000,000 → 56,250,000 · 특례 문구 사라짐). 이 시료는 이월과세 「증여자 취득가액 모름 · 일반 기준시가 환산」(`isCarryoverGeneralEstimation`)이다. 이 갈래에서는 ④가 최상위 `useEstimatedAcquisition: true`를 보내고(`transfer-tax-api.ts:419` `isCarryoverGeneral ? true`) 엔진이 §164⑨ 특례를 실제로 건다. 즉 자산 플래그를 읽는 것이 「잔재를 읽는 것」이 아니라 ④와 같은 판정이다. 그래서 게이트 함수를 하나 두고 이 갈래만 종전대로 둔다.

| 층 | 파일:줄 | 내용 |
|---|---|---|
| 새 함수 | `lib/calc/transfer-tax-validate-expropriation.ts:46` `exprUsesEstimated` | `isCarryoverGeneralEstimation(asset) ? 원시 플래그 : visibleAssetAcqFlags(asset).useEst` |
| ⑧ · ④ 전송 게이트 · ⑤ `isExprPerSqmShown` | 같은 파일 `:64`(`exprFactsFromAsset`) | 위 함수를 쓴다 |
| ⑤ | `components/calc/transfer/ExpropriationBlock.tsx:75-79` · `components/calc/transfer/AuctionBlock.tsx:56` | 원시 플래그 대신 같은 함수 |

엔진·⑨~⑭·①②③은 바꾸지 않았다. ⑫ 어댑터(`lib/api/transfer-tax-schema-required-refines-2a.ts:189`)는 이월과세를 환산으로 보지 않는다(⑧보다 좁음 — 막다른 길 없음, 종전과 같다). 신축은 ④가 이제 `false`를 보내 ⑫도 요구하지 않는다.

테스트:
- 기존 anchor 파일에 [R13] 7건(`__tests__/calc/cause-hidden-acq-mode-residue.anchor.test.ts:266-`) · 화면 anchor 파일에 ⑤ 2건(`__tests__/calc/cause-hidden-acq-mode-residue.render.test.tsx:85-`). [R13] 대조 3건: 매매 토지 환산 × 수용은 지금대로 `compensationPerSqm` 요구 · 상가 이월과세 환산 토글(보인다 — Q-3 a)도 지금대로 요구 · 이월과세 일반 기준시가 환산 + 자산 플래그는 `compensationPerSqm`·`auctionPrice`를 지금대로 요구하고, 자산 플래그가 없으면 지금처럼 닫혀 있다.
- **수정 전 실패**: 소스 3파일만 되돌리고 두 anchor 파일 + 위 donor-built 파일을 돌리면 57건 중 **7건 실패**(R13 5건 · ⑤ 2건). 대조와 donor-built 파일은 수정 전후 모두 통과.
- 뮤테이션(각각 원복 · `git diff` 일치 확인 · 대상 3파일): MX1 ⑧ 어댑터를 원시 플래그로 → 6건 실패 · MX2 `ExpropriationBlock`의 `useEst`를 원시 플래그로 → 2건 · MX3 `AuctionBlock` → 1건 · MX4 `:79` 토지분 총액 게이트만 → 1건(처음에는 0건이라 ⑤ 신축 건물 분리 행을 추가했다) · MX5 `:76` 주택 총액 게이트만 → 1건 · MX6 리뷰 처방 그대로(`visibleAssetAcqFlags`만) → 8건(donor-built 7건 + 대조 1건) · MX7 일반 기준시가 환산이면 플래그 없이도 연다 → 1건(대조 「플래그 없으면 닫힘」 — 처음에는 0건이라 추가했다). **7개 모두 잡혔다.**
- madge(`--circular … lib components app`): 수정 전 1,217 → 수정 후 1,217, 고리 목록도 같다(정렬 diff 0줄). 새 import는 `transfer-tax-validate-expropriation.ts` → `asset-acq-mode-hidden.ts`(leaf) · `carryover-general-estimation.ts`, 컴포넌트 2개 → `transfer-tax-validate-expropriation.ts`(이미 import하던 파일).
- `npx tsc --noEmit -p .` 0건. 기대값을 바꾼 기존 테스트 없음.
- 회귀: §164⑨ 관련 237파일(`ExpropriationBlock`·`AuctionBlock`·`validate-expropriation`·`isAuctionTransfer`·`public_expropriation` 등을 읽는 테스트) 통과(위 donor-built 7건은 처방 그대로일 때만 실패 — 현재 통과). 전체 `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,894파일을 150개씩 40회 — 76,664건 통과 · 24건 실패(12파일, 모두 `Test timed out in 5000ms` · 같은 기계에서 다른 세션의 vitest가 돌아 load 60~87) → 그 12파일만 다시 돌려 **322건 모두 통과**. 1파일 기존 skip.
- E2E `e2e/carryover-stale-acq-mode-flag.spec.ts`(§7.3) 다시 통과(`E2E_PORT=3102 … --retries=0 --workers=1`). 공익수용·공매 화면 E2E는 새로 만들지 않았다 — ⑤는 jsdom 화면 anchor 2건으로만 확인했다.

남은 한계(이번에 고치지 않음 · 확인 필요):
- **이월과세 일반 기준시가 환산 × §164⑨는 자산 플래그가 있어야 칸이 열린다** — 그 플래그는 이월과세 화면에 라디오가 없어 사용자가 켤 수 없다(매매에서 켜고 원인을 바꾼 잔재로만 생긴다). 플래그가 없으면 ④가 환산을 보내 엔진이 특례를 걸 수 있는데도 ⑤가 칸을 열지 않아 보상액이 실리지 않는다(이 PR 전부터 같다 · 위 대조가 「닫힘」을 고정). 플래그 없이 `isCarryoverGeneralEstimation`만으로 여는지는 사용자 결정이 필요하다 — 열면 수용·공매 양도분에 새 필수 칸이 생기고 세액이 바뀐다. donor-built 테스트(`carryover-donor-built-164-9-results.ui.anchor.test.tsx:126` 주석 「자산 단위 환산 토글이 켜져야 … 칸이 열리고」)도 이 플래그를 전제로 한다.
- **같은 부류의 다른 소비처(관찰 · V-14)**: 신축 건물 × 토지 취득일 분리 × 남은 환산 플래그에서 ⑧ `transfer-tax-validate-split.ts:311-321`(`effectivePartAcqMode` → `requiresAcqStdPricePart`)이 `buildingStandardPriceAtAcq`를 요구한다(잔재 없음은 `buildingAcquisitionPrice`부터 묻는다 — throwaway probe, 지움). 파트 방식 fallback이 원시 플래그를 읽는 것으로 보이나 ④·엔진에서 그 값이 쓰이는지는 재지 않았다 — 확인 필요.
