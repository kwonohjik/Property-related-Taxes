# 다건(연간 합산) × 이월과세 일반 기준시가 환산 — 화면 ⑧은 통과, 다건 route ⑫는 400 · 수정 계획서

- 버전: v1.2 (2026-12-23 — 구현 §8). v1.0 초안을 적대적으로 검토해 정정했다.
- 출처: `docs/00-pm/building-std-remaining-fixes.plan.md` §3.8에서 발견했다. 사용자 지시는 「다건(연간 합산) 화면의 기존 결함 - 수정 계획서 작성해」.
  - §3.8은 `origin/master`에 없다(`grep -c "3\.8"` 결과 0). 브랜치 `fix/carryover-building-owner-split-std`에만 있다. 이 브랜치의 PR-1 변경은 검토 도중 같은 세션이 로컬 커밋 `555a6e083`로 커밋했다(검토 시점 master 미머지). 이 검토는 PR-1 파일을 건드리지 않았다.
  - §3.8은 다건 ④를 `:313-318`로 인용했다. 실제로 고칠 줄은 `:174`·`:306`·`:311-315`·`:318`이다.
- 인용 기준: `origin/master` = `b06ebff1e`.
  - 작업 트리의 base는 `b393371c8`이다. 둘의 차이는 #4678 하나다.
  - **v1.0의 「#4678은 무관한 파일」은 정정한다.** #4678은 엔진 `lib/tax-engine/transfer-tax.ts`를 고쳤다(+`appurtenant-card-phrp.ts` 등). 다만 고친 곳은 「함께 양도 부수토지 카드 × ⑳ B」 경로다. 이 건 경로와는 무관하다(코드로 확인).
  - probe는 작업 트리에서 돌렸다. 이 계획서가 인용한 파일(다건 ④·단건 ④·컴패니언·⑫·⑧·UI)은 `origin/master`와 작업 트리가 같다. `multi-transfer-property-payload.ts`는 diff 0이다.
- 상태: **Q-1 ~ Q-4 모두 (a) — 사용자 결정 2026-12-23 「모두 추천안으로」** · 구현 §8
- 세액 영향: **있다.** 두 갈래다.
  1. **막다른 길**: ⑧은 통과하는데 다건 route가 400을 낸다. 화면에는 고칠 칸이 없다.
  2. **조용한 세액 차이**: 숨은 자산 단위 환산 잔재가 있으면 200인데 세액이 단건과 다르다.

## 0. 한 줄 요약

다건 ④(`lib/calc/multi-transfer-property-payload.ts`)에는 단건 ④의 `isCarryoverGeneral` 갈래(이월과세 · 증여자 취득가액 모름 · 일반 기준시가 환산)가 없다. 그래서 최상위 `useEstimatedAcquisition`과 기준시가 2키를 증여자 값으로 채우지 못한다.
- 자산 단위 환산 플래그가 꺼져 있으면(화면 정상 경로) ⑫ `transfer-tax-schema-required-refines.ts:344-349`가 400을 낸다.
- 플래그 잔재가 있으면 그 잔재 기준시가로 환산한다. 그러면 §97의2②3호 비교의 채택 시나리오가 뒤집힌다.

같은 다건 ④를 쓰는 **§104⑤ 크로스 이력 재계산**(`lib/calc/cross-104-5-recalc.ts`)도 같은 결함을 갖는다(v1.1에서 추가, §1.5).

## 1. 실측

### 1.1 다건 화면에서 이 입력을 만들 수 있다 (코드 확인 · probe 확인)

- 다건 편집 화면은 단건 계산기를 그대로 렌더한다(`app/calc/transfer-tax/multi/MultiTransferTaxCalculator.tsx:459` `<TransferTaxCalculator`).
- 취득원인이 이월과세면 `CompanionAcquisitionCauseSection.tsx:439`(조건 줄, 컴포넌트는 `:440`)가 `CarryoverGiftBlock`을 그린다.
  - 「환산취득가 사용」 토글(`CarryoverGiftBlock.tsx:314-319`)은 `carryover.useEstimatedAcquisition`만 쓴다. 자산 단위 `useEstimatedAcquisition`은 건드리지 않는다.
  - 그래서 **정상 입력 경로에서 자산 플래그는 false다.** 이 상태가 400형이다.
- 다건 ⑧ `validateMultiSupportedMode`(`lib/calc/multi-transfer-tax-validate.ts:127`)는 이월과세를 막지 않는다(주석 `:159-163`). 재실측 probe에서도 반환값은 `null`이었다.
  - step0~2 `null`은 v1.0 probe 결과다. 이번에는 다시 재지 않았다.
- 다건 route: `app/api/calc/transfer/multi/route.ts` + `route-property-input.ts` (실재 확인).

### 1.2 막다른 길(400) — 단건 200 · 다건 400

재실측 시료 A:
- 주택 · 배우자 이월과세
- 증여 등기 2021-06-01 · 증여자 취득 2010-05-20 · 증여 평가액 7억
- 증여자 일반 환산 기준시가 2억·6억 · 증여세 0
- 양도 15억 · 2026-02-16
- 요율은 `makeMockRates`

| # | 경우 | ⑧ 다건 | 단건 | 다건 현행 | 다건 ④ 본문 | 재실측 |
|---|---|---|---|---|---|---|
| A | 주택 · 자산 플래그 꺼짐 | null | 200 · **299,343,000** (B 채택) | **400** | `useEst:false` · 2키 없음 · `actual` | ✅ 재실측 |
| LAND | 토지 | null | 200 · 299,343,000 | **400** | 같음 | ✅ 재실측 |
| A+APT | 아파트와 2건 합산 | null | 200 / 200 | **400** | 같음 | ✅ 재실측 |
| E | 지분 50% | | 132,286,000 | 400 | | v1.0만 |
| F | 1세대1주택 | | 299,343,000 | 400 | | v1.0만 |
| 상가 / C1 | 상업용건물 | | 282,711,000 / 157,219,332 | 400 | | v1.0만 |
| 건물 | 건물(토지 제외) 단독 | | 256,839,000 | 400 | | v1.0만 |
| G / OS1 | 주택 소유자 분리 | | 167,596,628 / 304,464,600 | 400 | | v1.0만 |
| H6 | 당초 증여 때 인수한 채무 부분 | | 149,030,445 | 400 | | v1.0만 |
| H·H2 | 건물(토지 제외) 소유자 분리 | | 208,791,000 / 66,334,462 | 400 | | v1.0만 · PR-1(`555a6e083`, master 미머지) 기준 |
| PB-stale | 파트 B + 자산 환산 잔재 | | 287,331,000 | 400 «환산취득가 사용 시 취득시 기준시가 필수» | | v1.0만 |

- 400 문구(재실측): `properties.0.standardPriceAtAcquisition` 「이월과세 환산취득가액은 취득시 기준시가가 필요합니다」, `properties.0.standardPriceAtTransfer` 「… 양도시 기준시가가 필요합니다」.

### 1.3 조용한 세액 차이(200) — 숨은 자산 단위 환산 잔재

| # | 경우 | 단건 | 다건 현행 | 차이 | 재실측 |
|---|---|---|---|---|---|
| B′ | A + 잔재(useEst true · 1억/5억) | 299,343,000 (B) | **346,420,800 (A)** | **+47,077,800** | ✅ 증여세 0 시료 |
| B″ | A + 잔재(2억/6억 = 증여자 값과 같음) | 299,343,000 | 299,343,000 | 0 | ✅ |
| H4 | H2 + 잔재(3억/8억) | 155,371,332 | 141,614,000 | −13,757,332 | v1.0만 |
| I | G + 잔재 | 167,596,628 | 133,871,005 | −33,725,623 | v1.0만 |

- **정정**: v1.0은 B′ 다건을 343,186,800(+43,843,800)으로 적었다. 같은 단건 결과(299,343,000)를 내는 재구성 시료(증여세 0)에서는 **346,420,800**이 나왔다.
  - v1.0 시료는 증여세·자본적지출 값이 기록되지 않았다. 시나리오 B는 이 값의 영향을 받지 않지만 시나리오 A는 받는다. 그래서 수치 차이는 시료 차이로 보인다(확인 필요).
  - 방향(다건이 잔재로 환산 → B에서 A로 뒤집힘)은 재확인했다.
- 잔재가 남는 경로(코드 확인, 브라우저 미확인):
  1. 매매에서 환산을 켜고 기준시가를 넣는다.
  2. 취득원인을 이월과세로 바꾼다.
  3. `giftEstimationClearPatch`(호출 `CompanionAcquisitionCauseSection.tsx:166`, 정의 `transfer-tax-split-acq-mode.ts:133`)는 `:147`에서 증여·상속이 아니면 `{}`를 돌려준다. 그래서 플래그가 남는다.
  4. 자산 단위 환산 토글이 있는 `CompanionAcqPurchaseBlock`(조건 줄 `:237`, 컴포넌트 `:238`)은 매매·D2·건물 이월과세에서만 그려진다. 사용자가 잔재를 끌 칸이 없다.

### 1.4 정상(결함 아님) — 회귀 대상 (v1.0 실측 · 재실측 안 함)

- K·L·K2: PHD·APD 환산, PHD + 잔재 → 다건 = 단건 299,343,000.
- 일반건물 GB2·GB4·(A): 다건 = 단건. ⑫ `ownValuation`(`required-refines.ts:327-328`)이 있으면 `:334` 조건에서 빠진다.
- PC-stale: 세액은 같고 본문만 다르다.
- PB-exp·PC-exp·BG3: ⑧ step0이 막는다.
- H1·C(실가): 다건 = 단건.

### 1.5 [추가] 같은 다건 ④를 쓰는 다른 진입점 — §104⑤ 크로스 이력 재계산

- `lib/calc/cross-104-5-recalc.ts`의 처리 순서:
  - `:90`: 단건 이력도 `validateMultiSupportedMode`로만 거른다. 이월과세는 통과한다.
  - `:163`: 그 폼을 `callMultiTransferTaxAPI` → 다건 ④로 다시 계산한다.
  - 화면: `app/calc/cross-104-5/Cross1045Client.tsx:42`.
- 결과:
  - 단건에서 200으로 저장된 「이월과세 일반 환산」 이력은 이 화면에서 재계산하면 **400으로 실패한다**.
  - 잔재형 이력은 저장 세액과 다른 값으로 재계산된다.
- 근거: probe의 `buildMultiBody`가 같은 `callMultiTransferTaxAPI`를 거쳐 400을 냈다. `recalcRealEstate` 자체는 실행하지 않았다(확인 필요).
- 같은 PR-MC1로 함께 고쳐진다. 따라서 **Q-4의 「400형은 저장된 이력이 없다」는 다건 이력에만 맞다.** 단건 이력은 이 경로로 영향을 받는다.

## 2. 원인 (층별 · `origin/master` 줄 재확인)

| 층 | 단건 ④ `transfer-tax-api.ts` | 컴패니언 ④ | 다건 ④ `multi-transfer-property-payload.ts` (607줄) |
|---|---|---|---|
| 술어 | `primaryAcquisitionModeFlags`(`transfer-tax-api-primary-context.ts:43`) `isCarryoverGeneral`(`:129`), 정의 `carryover-general-estimation.ts:14-22`(파트 건물·재개발 증여자 기준 제외) | `isGeneralEstimation`(`transfer-tax-api-carryover.ts:115`) | **없음**. `primaryAcquisitionModeFlags` import(`:61`)는 `:483` `hasPre1990ForSec164`에만 쓴다 |
| `useEstimatedAcquisition` | `:413` **`hasPre1990` \|\| 필지 \|\| 겸용 \|\| 매매사례 → false** → `:415` 상가(원 플래그) → `:416` 일반건물 → **`:417` isCarryoverGeneral → true** → `:421` isEstimated | `...cp.topLevelOverrides`(`companion-payload.ts:604`, IIFE `:598-606`). 원천 `carryover.ts:119-125`는 true 강제 | `:306` 매매사례·상속 상가 false → `isEstimated`(`:177`) |
| `standardPriceAtAcquisition` | `:422-425` `hasPre1990 \|\| usesPhd ? undefined : isCarryoverGeneral ? 증여자 값` | overrides | `:311-315` 자산 칸만(`!usesPhd`) |
| `standardPriceAtTransfer` | `:449` → `primaryEngineStdPriceAtTransfer`(`engine-std-price-at-transfer.ts:42`): `:48` PHD → `:49` hasPre1990 → `:50` 증여자 값 | overrides | `:318` `isEstimated ? 자산 칸` |
| `d2Mix` | `primary-context.ts:76` `effectiveBuildingCauseMix \|\| partCarryover().building` | — | `:174` `effectiveBuildingCauseMix`만 |
| `acquisitionMethod` | `:454-457` 자산 플래그 기준(이월과세 갈래 없음) | — | `:333` 같은 규칙. **고칠 필요 없음**(A에서 둘 다 `actual`) |
| ⑫ | `required-refines.ts:344-349` | 같음 | 같음 |

- 다건 ⑧은 필지 토지(`:182`)와 겸용(`:153`)을 막는다. 그래서 단건 `:413`의 필지·겸용 갈래는 다건에서 닿지 않는다. **`hasPre1990`은 막지 않는다.**

## 3. 변경 (PR 1개 — 다건 ④ 한 파일 · Q-1 a · Q-2 a 기준)

`lib/calc/multi-transfer-property-payload.ts`:

1. **`d2Mix`(`:174`)**: 단건 `primary-context.ts:76`과 같은 식으로 바꾼다.
   - `!!primary && (!!effectiveBuildingCauseMix(primary) || partCarryover(primary).building)`
   - `partCarryover`는 지금 import되어 있지 않다(`:12`는 `effectiveBuildingCauseMix`만). 한 줄 import를 추가한다.
   - **영향 범위(v1.1 보충)**: `d2Mix`는 `isSalesCase`·`isAppraisal`·`isEstimated`를 거쳐 다음 8개 키에 닿는다. 모두 단건과 같은 방향이다. PB-stale만 고치는 것이 아니다.
     - `:275` acquisitionPrice · `:289` expenses · `:306` · `:313` · `:318` · `:333` acquisitionMethod · `:339` appraisalValue · `:341` similarSalesValue
2. **`isCarryoverGeneral`**: 이미 import된 `primaryAcquisitionModeFlags(primary)`에서 꺼낸다. `primary`가 `undefined`일 수 있으니 가드한다.
3. **`useEstimatedAcquisition`(`:306`)**: 단건 순서를 따른다.
   - 매매사례 또는 상속 상가 → false
   - **`hasPre1990` → false** (v1.1 보충: v1.0은 이것을 빠뜨려 「같은 순서」가 아니었다)
   - 이월과세 일반 환산이고 상가·일반건물이 아님 → true
   - 그 밖 → `isEstimated`
4. **`standardPriceAtAcquisition`(`:311-315`)**:
   - `hasPre1990 || usesPhd` → undefined
   - 이월과세 일반 환산 → `parseAmount(primary.carryover?.donorStandardPriceAtAcquisition ?? "") || undefined`. 지분 스케일은 하지 않는다. 단건 `:425`와 `carryover.ts:111`의 「지분 스케일 금지」와 같다.
   - 그 밖 → 기존 식
   - 분리 축 빌더가 뒤에서 덮는 순서(`:364-367`)는 유지한다.
5. **`standardPriceAtTransfer`(`:318`)**:
   - 이월과세 일반 환산 → `primaryEngineStdPriceAtTransfer(primary, form)` (import 1줄)
   - 그 밖 → 기존 식
   - 이 leaf는 `:48-50`에서 반환한다. 그래서 안분 분기 `:59-65`에는 이월과세 일반 환산일 때 **절대 닿지 않는다.** v1.0 V-7은 코드로 해소되어 삭제했다.
   - 다건 `form`은 `TransferFormData`이므로 `Pick<…>`을 만족한다. `tsc`로 확인한다.
6. 주석: 단건 줄을 가리키는 「같은 leaf · 같은 순서」.

**시뮬레이션(재실측)**: 위 3~5를 본문 덮어쓰기로 흉내 내 다건 route에 다시 보냈다(hasPre1990 가드 제외).
- A · LAND · B′(+잔재) · B″: 모두 200, 단건과 1원까지 같다(299,343,000 · B 채택).
- A+APT: 200 · 415,767,000.
- echo `scenarioA.acquisitionPrice`가 증여자 기준시가 환산값(5억)이다.

**14지점**:
- 바뀌는 곳은 ④⑬(다건 `buildPropertyPayload`)뿐이다.
- ⑭는 이미 `standardPriceAt*`를 옮긴다. 본문 값을 바꾸자 세액이 움직였다(재실측).
- ⑥ 사이드바: 다건 편집 화면은 단건 계산기 사이드바를 그대로 쓴다. ④ 변경과 무관해 영향이 없다.
- ⑦ 다건 결과: `MultiTransferPropertyBreakdown.tsx:110`이 `carryoverTaxationDetail`을 그대로 넘긴다. 변경할 것이 없다.
- 이력 저장 echo: 결과 화면 마운트 때 route 결과를 저장한다. 고친 뒤 계산분부터 정정된다(Q-4).
- 파일 크기: 607줄에 약 +14줄 → 700줄 미만.

### 3.2 범위 밖

| 항목 | 근거 | 처리 |
|---|---|---|
| 단건 H5/J: 이월과세 실가 + 잔재로 단건 세액이 바뀜(C 392,667,000 → J 346,420,800) | 단건 `primary-context.ts:84-85` `isEstimated`가 취득원인을 보지 않는다. 재실측 B′ 다건 값과 J가 같다 = 잔재 1억/5억이 시나리오 A 환산에 쓰인 결과로 보인다(확인 필요) | Q-3 |
| 잔재 정리(`giftEstimationClearPatch` 범위 확대·복원 정규화) | ⑤③ 변경 | Q-3 |
| **[추가] 이월과세 토지 + 1990 전 토지등급 래치 잔재**(`pre1990Enabled` true + 원시 취득일 1988) | probe: **단건도 400**(같은 ⑫ 문구). 다건은 수정 뒤에도 400(문구 「환산취득가 사용 시 양도시 기준시가 필수」). 화면에서 이 조합이 생기는지는 확인 필요 | V-5 |
| 부담부증여 잔재(`bgIgnoresAssetAppraisalSalesCase` 등) | v1.0: 다건은 본문만 다르고 세액은 같다 | Q-2 b |
| 재개발·입주권 | 다건 ⑧이 막는다(`:133-135`·`:150-152`) | 해당 없음 |
| 컴패니언 상가 × 이월과세 일반 환산 | v1.0: a2 적용 시 상가 −25,872,000. 컴패니언 자체는 미측정 | V-3 |
| 컴패니언 `donorAcquisitionDate` 이월과세 적재(`companion-payload.ts:590-595`) | 단건(`:601-604`)과 다건(`:441-444`)은 증여만 싣는다. 다건-단건 차이가 아니다 | 해당 없음 |

## 4. 사용자 결정

- **Q-1 수정 방식**
  - **a) §3.1 — 다건 ④에 단건 leaf를 같은 순서로 넣는다(hasPre1990 포함) — 추천.**
  - b) 공용 helper로 뽑아 단건 ④도 그 helper를 부르게 한다.
  - c) `topLevelOverrides`를 스프레드한다. v1.0에서 상가가 단건과 −25,872,000 달랐다.
  - d) 다건 ⑧에서 막는다. `:159`에 적힌 「이월과세는 연다」는 결정과 어긋나고, §1.5 크로스 재계산도 실패로 남는다.
- **Q-2 파트 B 잔재 400**
  - **a) `d2Mix`에 한 항을 더한다(8키 영향은 단건과 같은 방향) — 추천.**
  - b) 세 플래그를 통째로 교체한다(probe 없음).
  - c) 별건으로 둔다.
- **Q-3 잔재 자체와 단건 H5**
  - **a) 별건으로 조사 계획을 세운다 — 추천.**
  - b) 이번에 함께 넓힌다.
- **Q-4 저장된 이력**
  - **a) 그대로 둔다. 다시 계산하면 정정된다 — 추천.** 다만 단건 이력의 §104⑤ 크로스 재계산은 이 PR로 400에서 정상 계산으로 바뀐다(§1.5).
  - b) 다건 결과를 열 때 잔재를 감지해 「다시 계산」 안내를 띄운다.

## 5. 검증 계획

1. **anchor**: `__tests__/calc/multi-carryover-parity.anchor.test.ts`(276줄)에 `[CO-6]`을 추가한다. 수정 전에 실패하는지 먼저 확인한다.
   - 단언:
     - 다건 route 200
     - 다건 `totalTax`가 단건 route 값과 같다(기대값은 테스트 안에서 단건으로 구한다)
     - 다건 본문 2키가 증여자 값이다
   - 시료:
     - 400형: A · LAND · 지분(E — **v1.0 3차 parity 목록에 없었다**) · 상가 · 건물 단독 · 주택 소유자 분리 · H6 · PB-stale
     - 잔재형: B′ · H4 · I
     - 회귀: 일반건물 · PHD(K)
     - 2건 합산: 200 + 신고단위 비교 근거만
   - 고정 수치: 299,343,000(A) 하나. B′은 시료 값을 테스트에 모두 적고 그 값으로 고정한다.
   - 건물 소유자 분리 H·H2는 PR-1 머지 뒤에 추가한다.
   - **[추가]** §1.5 크로스 재계산 1건: 단건 이력 레코드(A) → `checkRealEstateRecalc` ok → `recalcRealEstate`의 fetch를 다건 route로 연결 → 200.
2. **뮤테이션** — 각각 CO-6이 실패해야 한다.
   - ① useEst 갈래 삭제
   - ② 상가 제외 조건 삭제
   - ③ 증여자 값 대신 자산 칸 사용
   - ④ `!usesPhd` 삭제
   - ⑤ `d2Mix` 파트 B 항 삭제
   - ⑥ `standardPriceAtTransfer` 갈래 삭제
   - `hasPre1990` 가드는 단건도 400인 조합이라 뮤테이션으로 잡히지 않는다. 단건 대칭 근거로만 둔다.
3. **E2E**: `e2e/multi-carryover.spec.ts`(76줄)의 `seedMulti`로 `MCO-E2`를 만든다.
   - 확인: 오류 Alert 없음 · 요청 본문 `properties[0].standardPriceAtAcquisition`이 증여자 값
   - **정정**: 총액을 343,186,800으로 하드코딩하지 않는다. 그 값은 재현되지 않았고, E2E의 dev 서버 요율이 `makeMockRates`와 같은지도 확인 필요다. 같은 폼의 단건 화면 값과 같은지로 확인한다.
4. **실행(파일 단위)**:
   - `npx vitest run __tests__/calc/multi-carryover-parity.anchor.test.ts __tests__/calc/multi-phd-164-7.anchor.test.ts __tests__/calc/multi-burdened-gift-parity.anchor.test.ts __tests__/calc/multi-gb-shares-parity.anchor.test.ts __tests__/calc/multi-gb-bg-carryover-donor-built.anchor.test.ts __tests__/api/transfer.route.multi-carryover-reject-f5.anchor.test.ts` (모두 `origin/master`에 있다. 줄 수 276·251·257·258·157·100)
   - → `npx tsc --noEmit`
   - → `npx playwright test e2e/multi-carryover.spec.ts`
5. **브라우저 확인(Playwright)**:
   - 다건 화면에서 계산 → Network 본문의 2키를 확인한다.
   - 잔재 경로(매매 환산 → 이월과세 전환)를 재현한다.
   - §104⑤ 크로스 화면에서 재계산이 되는지 확인한다.

## 6. 확인 필요

- **V-1** 잔재 경로는 브라우저에서 재현하지 않았다.
- **V-2** 상가 이월과세 일반 환산의 `useEstimatedAcquisition` 값(단건은 원 플래그, 컴패니언은 true)이 법령상 어느 쪽이 맞는지 판단하지 않았다. 이번 목표는 단건과의 일치다.
- **V-3** 컴패니언 상가 차이는 측정하지 않았다.
- **V-4** H5·J에서 엔진이 잔재를 읽는 시나리오를 추적하지 않았다.
- **V-5** 이월과세 토지 + `pre1990Enabled` 잔재(원시 취득일 1990.8.30. 전): 단건·다건(수정 전후) 모두 400이다(probe). 화면에서 만들 수 있는 조합인지는 확인하지 않았다. 원인 전환 때 `sec164LandLatchClearPatch`(`transfer-163-9-base-date.ts:238`)가 이월과세에서 래치를 지우는지도 확인 필요다.
- **V-6** H·H2의 단건 200은 PR-1(`555a6e083`, master 미머지) 기준이다.
- **V-8** 다건 자산별 `determinedTax`와 단건 결정세액이 약 105만원 다르다(v1.0). 이 건과 무관하다.
- **V-9** 지시문의 280,770,600원 시료는 재현하지 않았다.
- **V-10** Q-2 b probe는 하지 않았다.
- **V-11 [추가]** v1.0의 B′ 343,186,800 · H4 · I · 상가·건물·소유자 분리 수치는 재실측하지 않았다. 재실측한 것은 A · LAND · 2건 · B′(시료 재구성) · B″이다.
- **V-12 [추가]** `recalcRealEstate`를 직접 실행하지 않았다(§1.5는 같은 함수를 거치는 것을 코드로 확인했다).
- 법령(v1.0, KoreanLaw MCP 확인): 소득세법 §97의2①1호 · ②3호. 이 계획은 배관 정합만 다루고 법령 해석은 바꾸지 않는다.

## 7. 검증 기록

- v1.0 probe: 임무 A 4개, 임무 B 1개. 모두 삭제했다.
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-carryover-general.txt`
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-carryover-fix.txt`
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-carryover-kinds.txt`
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-carryover-a2.txt`
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-b.txt`
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-b2.txt`
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-b3.txt`
- v1.1 적대적 검토 probe: `__tests__/calc/_probe-mc-adv.test.ts`. 3회 실행 후 삭제했다.
  - 로그 `/private/tmp/claude-501/s/572645610473/scratchpad/mc-adv.txt`(마지막 실행분만 남음)
  - `git status`에 probe 파일 없음을 확인했다.
- 재확인한 인용: 다건 `:61`·`:120`·`:174-177`·`:274-289`·`:306`·`:311-318`·`:333`·`:364-367`·`:441-444`·`:483` · 단건 `:413-425`·`:449`·`:454-457`·`:601-604` · `primary-context.ts:43`·`:76`·`:78`·`:84-85`·`:129` · `carryover-general-estimation.ts:14-22` · `transfer-tax-api-carryover.ts:111-128` · `companion-payload.ts:590-606` · `required-refines.ts:327-349` · `engine-std-price-at-transfer.ts:42-66` · `multi-transfer-tax-validate.ts:127-215` · `CompanionAcquisitionCauseSection.tsx:166`·`:237-238`·`:439-440` · `transfer-tax-split-acq-mode.ts:133-153` · `MultiTransferTaxCalculator.tsx:459` · `MultiTransferPropertyBreakdown.tsx:110` · `cross-104-5-recalc.ts:63-94`·`:120-166`.
- 이 검토 중 소스·PR-1 파일은 수정하지 않았다.
  - 검토 도중 같은 세션이 PR-1을 로컬 커밋 `555a6e083`로 커밋했다(작업 트리 clean).
- 문서 위치 제안: `docs/00-pm/multi-carryover-general-estimation.plan.md` (아직 쓰지 않음).

## 8. 구현 (2026-12-23)

`lib/calc/multi-transfer-property-payload.ts` 한 파일(Q-1 a · Q-2 a):
- `d2Mix`에 `partCarryover(primary).building`(단건 `transfer-tax-api-primary-context.ts`와 같은 식).
- `isCarryoverGeneral = primaryAcquisitionModeFlags(primary).isCarryoverGeneral`.
- `useEstimatedAcquisition`: 매매사례·상속 상가 · `hasPre1990` → false → 이월과세 일반 환산(상가·일반건물 제외) → true → `isEstimated`.
- `standardPriceAtAcquisition`: `hasPre1990 || usesPhd` → undefined → 이월과세 일반 환산 → 증여자 취득 당시 기준시가 → 기존 식.
- `standardPriceAtTransfer`: 이월과세 일반 환산 → `primaryEngineStdPriceAtTransfer`(단건 leaf) → 기존 식.

검증:
- `__tests__/calc/multi-carryover-parity.anchor.test.ts` [CO-6] 5건 — a 주택(본문 2키 = 2억·6억 · 단건 = 다건 299,343,000) · b 숨은 잔재 1억/5억 · c 지분 50% · 상업용건물 · 건물(토지 제외) · d 파트 B + 잔재 · e 아파트와 2건. **수정 전 5건 모두 실패.**
- `__tests__/calc/cross-104-5-recalc-carryover-general.anchor.test.ts` — §104⑤ 크로스 재계산(단건 이력 → 다건 route)이 단건과 같은 세액. 수정 전 400.
- 뮤테이션 6종(계획 §5.2) 모두 catch — ④ `!usesPhd` 삭제는 기존 `multi-phd-164-7` M-10이 잡는다.
- E2E `e2e/multi-carryover.spec.ts` MCO-E2(본문 2키 = 증여자 값 · 오류 Alert 없음) — 수정 전 실패 확인.
- 기존 시료 조정: `__tests__/lib/calc/multi-transfer-pre1990-support.test.ts` round-3 — 1990 전 토지 환산의 취득시 기준시가는 이제 싣지 않는다(단건 ④와 같다). 엔진 `pre1990Land`가 산출하므로 세액·표시 취득가액 불변(적대적 검토 probe: 116,430,780 · 25,640,625 · 같은 파일 end-to-end anchor 통과).
- 적대적 검토 workflow(단건 parity · 기존 다건 회귀 · 테스트 구별력 — 6 에이전트): 위 round-3 회귀 1건(조정) · 기존 결함 1건(아래 §9).

## 9. 별건 (검토 중 발견 · 이번 PR 전부터 있던 결함)

- **1990 전 토지 환산 래치 잔재(`pre1990Enabled` true) + 자산 환산 꺼짐**: 단건 ④는 `hasPre1990`이면 취득가액 0 · 필요경비 0 · `acquisitionMethod` actual · 양도시 기준시가(자산 칸)를 싣고 엔진이 등급 환산한다. 다건 ④는 `acquisitionPrice`·`expenses`·`standardPriceAtTransfer`를 `isEstimated`로만 갈라 실가로 계산한다 — 시료에서 단건 116,430,780 vs 다건 124,328,092(+7,897,312) · 다른 시료 단건 121,800,952 vs 다건 124,328,092. ⑧은 양쪽 모두 통과. 이번 diff 전후 같다.
  - 단건도 사용자가 고른 실가를 버리고 **화면에 보이지 않는 래치 값**으로 환산한다(실가로 바꿔도 래치를 지우는 코드가 없다 · 1990 전 카드는 실가 모드에서 숨는다 — `acq-std-price-branch.ts:37`). 다건을 단건에 맞추기 전에 「실가 전환 때 래치를 지울지 · ⑧로 막을지」를 먼저 정해야 한다. 화면 재현은 확인 필요.

