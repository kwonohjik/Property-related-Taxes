# 건물(토지 제외) 1990.8.30. 전 취득 — 토지 공시지가 칸 옆 「§164④ 환산 계산」 버튼 · 계획서

- 버전: v1.1 (2026-12-23 — 구현 §10)
- 출처: [building-std-total-land-only.plan.md](building-std-total-land-only.plan.md) §9 남은 한계 1번 · 사용자 지시 「칸 옆 계산 버튼으로 계획서 작성해」(방식 (a) 선택 — 계산 로직 연결 (b)는 택하지 않음)
- 상태: **Q-1 (a) — 사용자 결정 2026-12-23 「a로 진행해」** · 구현 §10
- 세액 영향: **없다.** 칸에 들어가는 값의 종류(㎡당 원, 정수)와 그 뒤의 합계·전송·계산 경로는 그대로다. 버튼은 사용자가 지금 손으로 구해 넣어야 하는 값을 대신 계산해 줄 뿐이다.

## 1. 현상

### 1.1 대상 경로

PR #4631이 만든 두 칸 경로다(`buildingStdTwoPartsApplies` — `lib/calc/building-std-two-parts.ts:29`).

| 조건 | 값 |
|---|---|
| 자산 종류 | 「건물(토지 제외)」 (`assetKind: "building"`) |
| 취득원인·양도 | 매매 · 부담부증여 아님 |
| 소유 | 토지·건물 모두 본인 |
| 취득일 | 토지·건물 같은 날 |
| 취득가액 | 환산 |
| **이번 조건** | **취득일 < 1990-08-30** |

칸: ③ 취득 「취득시 토지 공시지가」(`LandPriceLookupField` — `CompanionAcqStdPriceSection.tsx:191-203`).

### 1.2 지금 사용자가 겪는 것

1. 「공시지가 조회」를 누르면 그 연도(1990 전)의 개별공시지가가 없어 오류가 난다 — E2E `e2e/std-price-year-pre1985.spec.ts` SY-2가 고정한 동작이다.
2. 그래서 사용자는 영 §164④ 산식으로 ㎡당 가액을 **앱 밖에서 손으로 계산해** 칸에 넣어야 한다.
3. 같은 계산기(`Pre1990LandValuationInput`)가 앱에 이미 있지만 이 칸에는 연결돼 있지 않다.
   - 「토지」 자산: `hasPre1990LandEstimation`이 `assetKind !== "land"`면 꺼진다(`lib/calc/transfer-pre1990-land-gate.ts:59`).
   - 화면도 `isLand && acqDatePre1990`일 때만 계산기를 그린다(`CompanionAcqStdPriceSection.tsx:166`).

## 2. 법령 (KoreanLaw MCP — 「소득세법 시행령」 §164, 시행 2026.12.3. 본문)

- §164④: 「「부동산 가격공시에 관한 법률」에 따라 1990년 8월 30일 개별공시지가가 고시되기 전에 취득한 **토지의 취득당시의 기준시가**는 다음 산식에 의하여 계산한 가액으로 한다.」
  - 산식: 1990년 1월 1일을 기준으로 한 개별공시지가 × 취득당시의 시가표준액 ÷ (1990년 8월 30일 현재의 시가표준액과 그 직전에 결정된 시가표준액의 합계액 ÷ 2)
- 자산 종류 제한이 없다 — 법 §99①1호 **가목(토지)의 가액**을 정하는 규정이다. 「건물(토지 제외)」의 토지분이 바로 가목이다(앞 계획서 §3: 총액 = 가목 + 나목).
- 같은 판단이 `components/calc/transfer/CLAUDE.md` 「1990 환산 표시 조건」(「법령상 토지 전용」은 오독, 2026-09-05 정정)에 있다.

## 3. 실측 — 버튼이 넣을 값이 기존 계산과 같은가

### 3.1 단가 → 토지분 끝수 (vitest probe, 2026-12-23)

- 계산기 엔진(`calculatePre1990LandValuation`)은 ㎡당 가액을 먼저 원 미만 절사한다(`lib/tax-engine/pre-1990-land-valuation.ts:295`). 그 뒤 `floor(safeMultiply(㎡당, 면적))`이 토지 기준시가다(같은 파일 `:299-301`).
- 두 칸 경로의 토지분은 `calcLandStdPriceAtAcq(㎡당, 면적)` = `multiplyByArea` = `floorProduct`다(`lib/calc/transfer-tax-split-acq-mode.ts:351-354`, `lib/tax-engine/area-utils.ts:46-48`).
- probe: 1990 공시지가 5종 × 등급 4조 × 면적 9종(1 ~ 9,876.54㎡, `round2` 적용) = **180건 중 차이 0건**.
- ⇒ 버튼이 엔진의 `pricePerSqmAtAcquisition`(정수)을 칸에 넣으면, 「토지」 자산이 같은 등급으로 받는 토지 기준시가와 같은 금액이 토지분이 된다.

### 3.2 건물 기준시가 계산기에 섞이지 않는가

- `AcqBuildingStdField`의 bundled 변형은 토지 칸 값을 건물 계산기 prefill `acqLandPricePerSqm`으로 넘긴다(`AcqBuildingStdField.tsx:88-89`).
- 모달은 취득연도 ≤ 2000이면 그 값을 버리고 2001.1.1. 현재 공시지가 트랙을 쓴다(`BuildingStdPriceModalButton.tsx:146` → `pickAcqLocationIndexLandPrice` — `lib/calc/phd-acq-land-price-track.ts:22-35`).
- 1990 전 취득은 항상 ≤ 2000이므로 §164④ 환산값이 위치지수 계산에 들어가지 않는다(코드 확인).

### 3.3 조회 기록과 엇갈리지 않는가

- 토지 칸의 조회 기록(`standardPricePerSqmAtAcqLookupFill`)은 칸 값과 같을 때만 유효하다(`validLandPriceFill` — `lib/calc/building-std-batch-apply.ts:60-62`).
- 버튼이 값을 바꾸면 기록은 저절로 무효가 된다. 따로 지울 필요 없다(코드 확인).

## 4. 사용자 결정

### Q-1 등급 입력값을 저장하는가

| 안 | 내용 | 장점 | 단점 |
|---|---|---|---|
| **(a) 추천** — 저장 안 함 | 모달 안의 1990 공시지가·등급 3칸은 화면에만 있다. 「적용」은 ㎡당 값 하나만 토지 칸에 쓴다. | 숨은 값이 남지 않는다. 다른 경로 술어(`pre1990*` 필드를 읽는 `lib`·`app`·`components` 39개 파일 — grep 2026-12-23)에 닿지 않는다. 동기화 지점 변경 0. | 단계를 옮기거나 새로고침한 뒤 모달을 다시 열면 칸이 비어 있다(같은 화면에 있는 동안은 남는다). |
| (b) 저장 | 자산의 `pre1990*` 7필드에 저장해 다시 열면 복원한다. | 다시 계산할 때 편하다. | 「건물」 매매 자산에 그 필드가 생긴다. 자산 종류를 「토지」로 바꾸거나 취득원인을 상속·증여로 바꾸면, 그 경로의 계산기(`hasPre1990LandEstimation`·`landSec164Applies` 등)가 남은 값을 그대로 쓴다. 이 영향을 경로마다 실측해야 한다(확인 필요). |

### Q-2 (결정 불요 — 기본안) 칸 안내

- 취득일이 1990-08-30 전이면 토지 칸 hint를 바꾼다: 「1990.8.30. 개별공시지가 고시 전 취득 — 아래 「§164④ 환산 계산」으로 ㎡당 가액을 구해 넣으세요(소득세법 시행령 §164④).」
- 칸은 계속 직접 고칠 수 있다(교재·세무서 산정값을 그대로 넣는 경우).

## 5. 범위

| 포함 | 제외 |
|---|---|
| 두 칸 경로의 **취득시** 토지 칸 | 양도시 칸 — 양도일은 1990 이후라 조회가 된다 |
| 「적용」 → ㎡당 값 → 기존 합계 경로 | 엔진·④·⑧·⑫~⑭ 변경 |
| | 결과 화면·신고서에 §164④ 산식 표시 — (b) 「계산 로직 연결」안의 몫 |
| | 별개 취득(토지 취득일 따로)·소유자 분리·부담부증여·일반건물·상가 — 각자 경로가 있다(V-2) |

## 6. 구현 계획 (Q-1 a 기준)

1. **순수 헬퍼** `lib/calc/building-land-sec164.ts`
   - `buildingLandSec164ButtonShown(asset)`: `buildingStdTwoPartsApplies(asset)` ∧ `acquisitionDate < LAND_PRICE_NOTICE_START`.
   - `sec164PerSqmFromSlice(slice, acquisitionDate, transferDate, areaSqm)`: 등급 3칸·1990 공시지가를 `calculatePre1990LandValuation`에 넣어 `pricePerSqmAtAcquisition`을 돌려준다. 입력이 모자라거나 등급이 범위 밖이면 `null`.
   - 등급 파싱은 `Pre1990LandValuationInput`과 같은 규칙(등급번호=정수부, 등급가액=그대로)이다. `transfer-pre1990-housing-land-bridge.ts:57-61`·`transfer-tax-api-helpers.ts:298-302`의 `buildGrade`와 같은 규칙이다.
   - → verify: anchor A1(§7).
2. **모달 컴포넌트** `components/calc/transfer/BundledLandSec164Button.tsx`
   - 런처: `<Button variant="modalLauncher">` 「§164④ 환산 계산」(components/calc/CLAUDE.md 「모달 런처 버튼 규칙」).
   - 본문: `Pre1990LandValuationInput`, `alwaysOpen`. `form`은 컴포넌트 `useState` 조각이다. `onCalculatedPrice`는 넘기지 않아 자동 입력 effect(`Pre1990LandValuationInput.tsx:111`)가 돌지 않는다.
     - 1990 공시가격 조회(`:155`)·토지등급 조회(`:247`)는 그대로 쓴다. `jibun`·`acquisitionDate`·`transferDate`·면적(두 칸 경로와 같은 `usesTransferAreaForAcqStdPrice` 면적)을 넘긴다.
   - 하단: 「㎡당 가액 N원 · 토지분 M원(면적 × ㎡당)」 미리보기와 「적용」 버튼. 값이 `null`이면 「적용」은 비활성.
   - 「적용」은 `onAssetChange({ standardPricePerSqmAtAcq: String(n) })` 하나다 → `CompanionAssetsSection.updateAsset`의 `withBuildingStdTotals`가 합계를 다시 쓴다(useEffect 미러링 아님 — 클릭 이벤트).
3. **배치** `CompanionAcqStdPriceSection.tsx` twoParts 분기
   - 「취득시 토지 공시지가」 바로 아래, 「취득시 건물 기준시가」 위(계산 순서 = 표시 순서). `AcqBuildingStdField`와 같이 `flex justify-end` 줄에 둔다.
   - hint는 Q-2 문구로 바꾼다(1990 전일 때만).
   - testid: `bundled-land-sec164-open` · `bundled-land-sec164-apply` · `bundled-land-sec164-preview`.

## 7. 검증 계획

| # | 무엇 | 방법 |
|---|---|---|
| A1 | 헬퍼 ㎡당 값 = 엔진 `pricePerSqmAtAcquisition` · 그 값 × 면적 = 엔진 `standardPriceAtAcquisition` (§3.1 격자 고정) | vitest anchor |
| A2 | 버튼 노출: 1990-08-29 취득 보임 / 1990-08-30 안 보임 / 토지 자산·별개 취득·건물만 소유에서 안 보임 | DOM anchor(.test.tsx) |
| A3 | 「적용」 → `standardPricePerSqmAtAcq` = ㎡당 값, `standardPriceAtAcq` = 토지분 + 건물분 | DOM anchor |
| E1 | 1987 취득 건물 — 모달 열기 → 1990 공시지가·등급 3칸 입력 → 「적용」 → ㎡당 칸·합계 칸 값·sessionStorage | E2E 신규 spec |
| M | 뮤테이션: 헬퍼가 1990 공시지가를 그대로 돌려줌 / 버튼 게이트를 `<=`로 / 「적용」이 합계 칸에 직접 씀 → 각각 A1·A2·A3/E1이 잡는지 | 뮤테이션 |

회귀: `npx vitest run __tests__/calc/ __tests__/components/` · 건물 관련 E2E(`building-std-two-parts`·`std-price-year-pre1985` 등).

## 8. 확인 필요

- V-1: 1985.1.1. 전 취득(의제취득일)에서 계산기 셋째 등급 칸 라벨이 의제취득일 라벨로 바뀌는지 화면 실측. 코드는 `sec164AcqTimePointLabel`(`lib/calc/transfer-163-9-base-date.ts:131-136`)이 의제취득 적용 시 `DEEMED_ACQUISITION_LABEL`을 돌려준다. 「토지」 자산 경로와 같은 `acquisitionDate`를 넘기므로 CAP-2 판정도 같다(`transfer-tax-api-helpers.ts:327` — 「토지」 자산 ④도 원래 취득일을 보낸다).
- V-2: 별개 취득(토지 취득일만 1990 전)인 「건물」 자산의 토지 파트가 지금 어떻게 1990 전 값을 받는지 — 이 계획 범위 밖이며 조사하지 않았다.
- V-3: Q-1 (b)를 고르면 §4 표의 경로별 영향 실측.

## 9. 검증 기록

- 2026-12-23 §3.1 probe: 임시 vitest 파일(실행 후 삭제) — 180건 차이 0.
- §2 법령: KoreanLaw MCP `get_law_text` 「소득세법 시행령」 제164조(시행 2026.12.3.) 본문 확인.

## 10. 구현 (2026-12-23 · Q-1 a)

| 파일 | 내용 |
|---|---|
| `lib/calc/building-land-sec164.ts` (신규) | `buildingLandSec164ButtonShown`(두 칸 경로 ∧ 취득일 < 1990-08-30) · `sec164PerSqmFromSlice`(엔진 `pricePerSqmAtAcquisition` 그대로 · 날짜는 `toDate`) |
| `components/calc/transfer/BundledLandSec164Button.tsx` (신규) | `modalLauncher` 「§164④ 환산 계산」 → Dialog 안 `Pre1990LandValuationInput`(`alwaysOpen` · `onCalculatedPrice` 없음 · 상태는 `useState`) → 미리보기 → 「적용」 |
| `components/calc/transfer/CompanionAcqStdPriceSection.tsx` | 두 칸 경로 토지 칸 바로 아래에 버튼 · 1990 전이면 hint 교체 · 「적용」은 토지 칸 입력과 같은 `handleAcqPricePerSqmChange` |

엔진·④·⑧·⑫~⑭ 변경 없음(계획 §5).

### 10.1 검증

- anchor `__tests__/calc/building-land-sec164.anchor.test.ts` 6건: A1 격자 180건 · null 3종 · 등급가액 모드 · A2 노출 경계·범위 밖 3종 · A4 적용값 → ⑧ 통과 → ④ → route 취득시 기준시가 = 토지분 + 건물분.
- DOM anchor `__tests__/components/building-land-sec164-button.anchor.test.tsx` 3건: A2 버튼 유무 · A3 모달 입력 → 「적용」 패치가 `{ standardPricePerSqmAtAcq }` 하나(등급 저장 안 함) · 합계 · A5 1983 취득 → 셋째 등급 칸 「의제취득일(1985.1.1.) 유효 등급」(§8 V-1 해소).
- E2E `e2e/building-land-sec164-button.spec.ts` BL-1: 모달 → 「적용」 → ㎡당 칸·합계 칸·sessionStorage · `pre1990*` 빈 값.
- 뮤테이션 3건 모두 잡힘(원복): 헬퍼가 1990 공시지가를 그대로 반환 → A1 등 3건 실패 / 게이트 `<=` → A2 2건 실패 / 「적용」이 합계 칸에 직접 씀 → A3·BL-1 실패.
- 관련 E2E(BL-1 · `building-std-two-parts` · `std-price-year-pre1985`) 5건 통과 · vitest `__tests__/calc` + `__tests__/components` 2,561파일 통과(A5 추가 전 실행 · A5는 단독 통과).

### 10.2 남은 것

- §8 V-1은 A5로 해소(jsdom 렌더 확인). V-2 그대로.
- 브라우저 수동 확인(계산 버튼까지) 안 함 — A4가 같은 저장값의 ⑧ → route 경로를 고정한다.
