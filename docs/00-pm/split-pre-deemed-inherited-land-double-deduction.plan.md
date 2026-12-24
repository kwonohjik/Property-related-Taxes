# 배율 분리(한도 내·한도 초과 두 카드) × 상속·증여 토지 취득가액(§163⑨) 이중 공제 · 수정 계획서 (V-17)

- 상태: **사용자 결정 2026-12-24 모두 권장안 · 구현 §14** (Q-1~Q-7 모두 (a))
- 버전: v1.1 (검토 반영 — 「검토 반영(v1.1)」 절)
- 날짜: 2026-12-24
- 사용자 지시: 「수정계획서 작성해」
- 근거 문서
  - `docs/00-pm/building-std-pre-deemed-key.plan.md` — PR-A(#4736, 브랜치 `fix/pre-deemed-primary-allocated-price`)의 §13.9와 V-17 행. 열어 본 방법: `git show origin/fix/pre-deemed-primary-allocated-price:docs/00-pm/building-std-pre-deemed-key.plan.md`. 거기서 이 결함을 「결함 확인 · 사용자 결정 대기 · 별도 PR」로 넘겼다.
  - `docs/00-pm/building-std-carryover-c-donor-built-key.plan.md` §13.7 — #4735(브랜치 `fix/building-std-v10-donor-built`, 그 계획서의 V-10). 같은 날 리뷰에서 나온 다른 결함 2건을 다룬다. 이 결함과는 경로가 겹치지 않는다(§1.7).
- 인용 기준: file:line은 워크트리 `humming-sprouting-mist` HEAD `802493714`에서 열어 확인했다. 그 뒤 **PR-A(#4736)·#4735가 머지돼 기준 origin/master는 `6c22bebcb`다.** 두 커밋 사이에 바뀐 소스 중 이 문서가 인용하는 파일은 없다(`git diff --name-only 802493714 origin/master` — 이 경로에 닿는 것은 `bundled-route.ts`·`building-std-two-parts.ts`·`transfer-tax-validate-asset.ts`뿐이고 셋 다 줄 번호를 인용하지 않았다). §1의 수치는 `6c22bebcb` 스냅숏에서 다시 돌려 **모두 같음**을 확인했다(§1.7). 소스는 고치지 않았다.
- 실측 방법
  - 화면 경로: 폼 → ⑧ `validateStepDetailed`(step 0~3) → ④ `callTransferTaxAPI`(fetch 본문 가로챔) → route `POST /api/calc/transfer`.
  - 역방향(첫 자산이 부수토지): route 본문을 직접 만들어 보냈다(화면은 ⑧이 막는다 — §1.5).
  - 세율은 `makeMockRates()`(mock)다. **모든 세액 수치는 mock 세율 기준이다.**
  - 「바른 값」은 두 가지 모사로 쟀다.
    - route 모사: `splitCompanionIntoTwo`를 `vi.mock`으로 감싸 카드의 §163⑨ 금액을 면적 비율로 floor 안분.
    - 엔진 모사: `runInheritedAcquisitionStep`을 감싸, **자산 전체 기준으로 채택한 뒤** 채택값과 (③ 채택이면) 두 기준시가를 카드 몫으로 floor 안분 — 추천안 Q-2 (a)와 같은 계산.
  - 임시 probe 2개는 돌린 뒤 지웠다(§13). 출력 로그는 저장소 밖 scratchpad에 남겼다.

## 결정 색인 (각 절 원문이 정본)

| Q | 질문 | 추천 |
|---|---|---|
| Q-1 | 고칠 범위 | **(a)** §163⑨ 전 기간 — 의제취득일 전·후, 상속·증여, 정방향·역방향 모두 |
| Q-2 | 고치는 방법 | **(a)** 엔진이 **자산 전체 기준으로** ①②③ 중 하나를 고른 뒤 카드 몫만 floor로 나눈다. route는 카드에 「면적 몫」 내부 필드만 싣는다 |
| Q-3 | 나누는 기준 | **(a)** 면적 비율(`excessRatio`) — 같은 함수가 양도가액·취득가액·이월과세를 이미 이 기준으로 나눈다. 국세청 해석 서면4팀-3215(1필지 일부 양도 = 면적 비율)와 같은 방식 |
| Q-4 | 결과 카드(⑦) 표시 | **(a)** 카드 몫을 보이고 「자산 전체 ○○원 × 면적 비율」을 함께 적는다 |
| Q-5 | 형제 (가) 의제취득일 전 **매수** 토지의 ② 실가(`preDeemedPurchase.actualPrice`) 복제 | **(a)** 같은 PR — route에서 금액 필드로 floor 안분 |
| Q-6 | 형제 (나) 환산·감정·매매사례 카드의 개산공제(§163⑥) 이중 공제 | **(a)** 같은 PR(커밋은 분리) — 엔진이 개산공제를 자산 전체로 계산한 뒤 카드 몫으로 나눈다(두 카드 합 = 한 필지 공제액). (c) 기존 전용 키 `lumpSumDeductionOwnershipRatio` 재사용(2026-11-09 사용자 결정과 같은 방식 · 엔진 무변경 · 실측 1원 모자람 사례 있음)도 선택지 — §6 Q-6. 어느 쪽이든 기존 anchor 기대값 12,000,000 → 6,000,000 변경 |
| Q-7 | 역방향(첫 자산이 부수토지) | **(a)** 같은 leaf라 함께 고친다(추가 작업 없음) |

공통 관례(다시 묻지 않음): 금액 안분은 `excess = Math.floor(total × excessRatio)`, 한도 내 = `total − excess`(나머지는 한도 내 카드) — `bundled-companion-split.ts:254-257`의 기존 규칙. 새 내부 필드는 Zod에 넣지 않는다. `lib/calc/building-std-two-parts.ts`는 건드리지 않는다.

## 0. 한 줄 요약

함께 양도에서 주택부수토지가 배율 한도를 넘으면 route가 토지 한 필지를 「한도 내」·「한도 초과」 두 카드로 나눈다. 나누는 함수 `splitCompanionIntoTwo`는 `{...base}`로 시작하고, 정해 둔 금액 필드만 나눈다. **상속·증여 취득가액 입력(`inheritedAcquisition`·`pre1990Land`)은 그 목록에 없어 두 카드에 그대로 복사된다.** 엔진 STEP 0.45는 카드마다 자산 전체 값으로 취득가액을 다시 정해 카드의 (이미 나뉜) 취득가액을 덮는다. 그래서 ①(평가액)이나 ②(§164④ 기준시가)가 채택되면 **같은 취득가액이 두 번 공제된다.** 의제취득일 **이후** 상속·증여 토지(2010년 상속 등 흔한 입력)도 같다 — V-17 기록(의제취득일 전)보다 범위가 넓다. 화면에서 ⑧은 막지 않는다.

## 1. 결함과 현상 (실측)

### 1.1 공통 시료

- 주 자산: 주택, 2015-06-01 매수 3억, 양도시 기준시가 5억, 정착면적 100㎡, 수도권 주거지역(배율 3배 → 한도 300㎡).
- 두 번째 자산: 토지 600㎡, `landNature: "appurtenant"`(주택부수토지), 양도시 기준시가 5억 → 한도 300㎡ · 초과 300㎡ · `excessRatio` = 0.5.
- 계약 총액 10억 → 자산마다 5억 → 토지 카드 2.5억씩.
- 양도일 2026-02-16, 세대 주택 수 "0", `isOneHousehold: false`.
- 상속은 피상속인 취득일 1970-01-01.

### 1.2 화면 경로 (⑧ 이슈 0건 — 모든 행)

| 시료 | master 토지 카드 취득가액(각) · 사이드바 토지 취득가액 | master 결정세액 | 바른 값(모사) | 바른 결정세액 | 차이 |
|---|---|---|---|---|---|
| S0 매매 2010 실가 2억(대조) | 100,000,000 · 200,000,000 | 121,060,000 | 같음 | 121,060,000 | 0 |
| **S1 상속 2010 ① 2억** | **200,000,000 · 400,000,000** | **66,510,000** | 100,000,000 · 200,000,000 | **121,060,000**(= S0) | **−54,550,000** |
| S2 증여 2010 ① 2억 | 200,000,000 · 400,000,000 | 66,510,000 | 100,000,000 · 200,000,000 | 121,060,000 | −54,550,000 |
| S3 상속 1980 ① 5천만 | 50,000,000 · 100,000,000 | 149,060,000 | 25,000,000 · 50,000,000 | 163,060,000 | −14,000,000 |
| S4 증여 1980 ① 5천만 | 50,000,000 · 100,000,000 | 149,060,000 | 25,000,000 | 163,060,000 | −14,000,000 |
| S3i 상속 1980 ① 5천만 + 부대비용 300만 | 53,000,000 · 106,000,000 | 147,380,000 | 26,500,000 · 53,000,000 | 162,220,000 | −14,840,000 |
| S10 상속 1980 ① 1원 + 토지등급(② 채택) | 27,815,400 · 55,630,800 | 161,483,376 | 13,907,700 · 27,815,400 | 169,271,688 | −7,788,312 |
| S11 상속 1980 ① 1원 + 토지등급 + 양도시 기준시가 3억(③ 채택) | 17,384,625 · 34,769,250 / **필요경비 각 834,462** | 171,857,312 | 17,384,625 / 필요경비 각 417,231 | 172,090,960 | −233,648 (개산공제 중복 — 형제 (나)) |

- S1·S2 바른 값은 route 모사와 엔진 모사가 **같은 값**(121,060,000)이고, 같은 금액 2억을 매수 취득가액으로 넣은 S0와도 같다.
- S3·S4·S3i도 두 모사가 같다. S10은 route 모사로는 안 바뀌고(161,483,376 그대로 — §2.3) 엔진 모사만 169,271,688이다.
- S11 시료에서 토지의 양도시 기준시가가 3억으로 바뀌어 계약 총액 안분이 달라졌다(주택 6.25억 · 토지 3.75억 → 토지 카드 1.875억씩). 이 시료만 그렇다.
- ④ 본문(실측, S1): `companionAssets[0].inheritedAcquisition` = `{"mode":"post-deemed","inheritanceStartDate":"2010-06-01","assetKind":"land","reportedValue":200000000,"reportedMethod":"supplementary","useSupplementaryHelper":true,"landAreaM2":600,"publishedValueAtInheritance":200000000}` — 자산 전체(600㎡) 값이다. ④는 맞게 보낸다. 문제는 route의 분리다.
- ⑥ 사이드바(`computeTransferPerAssetSummary`)는 카드 합을 보이므로 S1에서 토지 취득가액이 **입력의 2배(400,000,000)** 로 보인다. 엔진이 고쳐지면 따라서 고쳐진다.

### 1.3 역방향 — route 본문 직접 (첫 자산이 부수토지 600㎡, 함께 양도 주택, 2주택 세대)

| 시료 | master 카드(각) | master 결정세액 | route 모사 | 바른 결정세액 | 차이 |
|---|---|---|---|---|---|
| R0 매매 2010 2억(대조) | 100,000,000 | 121,060,000 | 같음 | 121,060,000 | 0 |
| R1 상속 2010 ① 2억 | 200,000,000 | 66,510,000 | 100,000,000 | 121,060,000 | −54,550,000 |
| R2 상속 1980 ① 5천만 | 50,000,000 | 149,060,000 | 25,000,000 | 163,060,000 | −14,000,000 |

### 1.4 형제 결함 (가) — 의제취득일 전 **매수** 토지의 ② 실가 (화면 경로, ⑧ 0건)

공통: 매수 1984-06-01(취득일 칸 1985-01-01), 환산(취득시 기준시가 칸), `preDeemedActualPrice` 1억.

| 시료 | master 카드(각) | master 결정세액 | 바른 값 | 차이 |
|---|---|---|---|---|
| S9c 취득시 기준시가 5천만 | ② 101,411,574 채택(자산 전체 값) · 합 202,823,148 | 120,269,519 | ② 안분 50,705,787 → **148,664,760** (분리 없는 300㎡ 대조 148,664,759 — floor 1원 차) | −28,395,241 |
| S9 취득시 기준시가 2억 | 카드 ① 환산 100,000,000 < ② 101,411,574 → **② 채택** | 120,269,519 | 자산 전체로 비교하면 ① 2억 > ② 1.01억 → ① 채택 · 개산공제 한 번 → **119,380,000**(= 매매 환산 대조 E0) | **+889,519 (과대)** |

- S9는 방향이 반대다. 카드마다 「카드 몫 ①」과 「자산 전체 ②」를 비교해 **채택 방법 자체가 뒤집혔다.** 영 §176조의2④는 「다음 각 호의 가액 중 많은 것」이라 같은 축끼리 비교해야 한다.
- S9에서 ②만 안분(route 모사)하면 117,700,000이 된다 — 개산공제 중복(형제 (나))이 남기 때문이다. S9는 (가)·(나)를 **둘 다** 고쳐야 바른 값이 된다.

### 1.5 형제 결함 (나) — 환산 카드의 개산공제(§163⑥) 이중 공제 (화면 경로, ⑧ 0건)

| 시료 | master 카드 필요경비(각) · 합 | master 결정세액 | 바른 값 | 차이 |
|---|---|---|---|---|
| E1 매매 2010 환산(취득시 기준시가 2억) 600㎡ | 6,000,000 · 12,000,000 | 117,700,000 | 3,000,000 · 6,000,000 → 119,380,000 | −1,680,000 |
| E0 같은 입력 300㎡(분리 없음, 대조) | 6,000,000 | 119,380,000 | — | — |
| S11 상속 1980 ③ 채택(§1.2) | 834,462 · 1,668,924 | 171,857,312 | 417,231 · 834,462 → 172,090,960 | −233,648 |

- E1의 바른 값은 두 기준시가(취득시·양도시)를 같은 비율로 나눈 route 모사로 쟀다. S11은 엔진 모사로 쟀다.
- **기존 anchor가 중복값을 고정하고 있다**: `__tests__/calc/sidebar-bundled-engine-acq.anchor.test.ts` `CARDS`의 「배율 초과 부수토지 환산」 행이 카드 필요경비 합 `12_000_000`을 기대한다(같은 파일 `GRID` 「환산」 단독 행은 `6_000_000`). 이 anchor는 사이드바와 echo가 같은지를 지키는 것이지, 값을 법령으로 검증한 것이 아니다.

### 1.6 echo(⑦)

- master: 카드마다 `inheritedAcquisitionDetail.acquisitionPrice`가 **자산 전체 값**이다(실측: S1 200,000,000 · S3 50,000,000 · S10 27,815,400 · S11 ③ 34,769,250 vs 실제 카드 17,384,625).
- **엔진 모사에서 확인한 함정**: 세액 입력만 카드 몫으로 바꾸고 `result`(echo)를 그대로 두면, 결과 카드의 취득가액은 자산 전체 값(200,000,000)으로 남고 필요경비가 **음수(−100,000,000)** 로 나온다(실측 S1·S2·S3·S10). 표시 echo가 `inheritedAcquisitionDetail.acquisitionPrice`를 읽고 필요경비를 역산하기 때문이다(`lib/tax-engine/transfer-tax-aggregate-display-echo.ts:219-221` · `:234`). ⇒ 수정은 **echo의 취득가액도 카드 몫**이어야 한다(Q-4).

### 1.7 경로 범위

- **다건(합산 계산)**: 배율 분리가 없다. `resolveCompanionSplit`·`splitCompanionIntoTwo`를 부르는 곳은 `app/api/calc/transfer/bundled-split-helpers.ts:566·:595`와 `bundled-reverse-appurtenant.ts:186·:210`뿐이다(grep). `app/api/calc/transfer/multi/route.ts`는 `bundled-gb-carryover-units`만 import하고 분리 함수는 import하지 않는다(grep `:40-42`). ⇒ 다건에는 이 중복이 없다.
- **단건 주택 배율 초과 분리**(엔진 내부 `lib/tax-engine/housing-excess-split.ts`): 카드가 하나이고 STEP 0.45 결과 하나를 엔진 안에서 나눈다. `{...base}` 복제가 아니라 이 메커니즘 밖이다(코드 판독 — 이번에 실측하지 않았다).
- **화면 역방향**: ⑧이 step 0 `landNature`에서 막는다(실측: 「주택부수토지를 첫 자산으로 넣고 주택을 함께 양도하는 자산으로 넣으면 …」). ⑧을 무시하고 화면 본문을 그대로 보내면 분리 자체가 일어나지 않았다(카드 `primary`·`2` 두 장 — 실측 R0~R2 화면 본문). 분리가 일어나는 역방향은 route 본문 직접 호출뿐이다(§1.3). 화면 본문에서 분리가 안 된 이유는 조사하지 않았다(V-9).
- **겸용·일반건물 컴패니언**: §163⑨ 블록을 싣지 않는다(`lib/calc/transfer-tax-api-companion-payload-blocks.ts:98-102` `ownsAcquisitionSubobject`). 무관하다.
- **머지된 PR (v1.1 정정 — v1.0은 「열린 PR」로 적었다)**: `git merge-base --is-ancestor`로 두 브랜치 모두 origin/master의 조상임을 확인했다. origin/master = `6c22bebcb`(#4735 머지) ← `5ce3328f3`(#4736 PR-A 머지).
  - PR-A(#4736): 이 경로에 닿는 소스 변경은 `app/api/calc/transfer/bundled-route.ts` +9줄이다(`git diff 802493714 origin/master`). 주 자산 항목에 pre-deemed `inheritedAcquisition.transferPrice`가 **정의돼 있을 때만** 그 값을 `a.allocatedSalePrice`(자산 안분 양도가액)로 덮는다. 역방향에서 이 값은 분리 전 자산 전체 안분 양도가액이라, 추천안(자산 전체 기준 채택)의 입력으로 **맞는 값**이다. 분리 함수는 건드리지 않으므로 이 결함은 그대로 남는다.
  - #4735: 이 경로에 닿는 소스 변경은 `lib/calc/building-std-two-parts.ts` · `lib/calc/transfer-tax-validate-asset.ts`의 **건물 술어**뿐이다(같은 diff). 토지 배율 분리 경로에 닿지 않는다.
  - 수치가 바뀌지 않는 이유: 정방향 시료는 주 자산이 매수 주택이라 PR-A의 덮어쓰기 조건(주 자산 `inheritedAcquisition.transferPrice`)을 지나지 않는다. 역방향 R0·R1은 매매·의제취득일 후(post-deemed — `transferPrice` 없음)다. R2는 의제취득일 전이지만 ①이 채택돼(카드 50,000,000) ③ 양도가액이 바뀌어도 채택이 그대로다. #4735는 건물 술어라 토지 시료와 무관하다.
  - 실측: origin/master `6c22bebcb`를 저장소 밖 scratchpad에 풀어(`git archive`) v1.0의 두 probe를 그대로 돌렸다. S0~S4·S3i·S8·S9·S9b·S9c·S9c'·S10·S11·S11b·E0·E1·R0~R2의 master·모사 결정세액이 v1.0 표와 **모두 같다**(로그 `v17v11-master-6c22bebcb.log`).

## 2. 원인 (file:line)

### 2.1 분리 함수가 §163⑨ 입력을 나누지 않는다

- `app/api/calc/transfer/bundled-companion-split.ts:246` `splitCompanionIntoTwo`
  - `:254-257` `splitAmount` — excess = `Math.floor(total × excessRatio)`, 한도 내 = 나머지.
  - `:259-268` 나누는 필드: `transferPrice`·`acquisitionPrice`·`expenses`·`capitalExpenditure`·`transferExpense`·`depreciationAmount`·`transferArea`·`auctionPrice`·`carryoverTaxation`.
  - `:271-272`·`:299-300` `...base` — 나머지는 전부 두 카드에 복사된다. `inheritedAcquisition`·`pre1990Land`·`preDeemedPurchase`·`standardPriceAtAcquisition`·`standardPriceAtTransfer`가 여기에 해당한다.
  - `:240-244` 주석(`:242`·`:243`): 「복제가 정답인 것: 기준시가(환산 산식에서 약분)」. 환산 비율에는 맞지만, §163⑥ 개산공제(「취득당시 개별공시지가 × 3/100」)는 약분되지 않는다(형제 (나)).
- 비율: `resolveCompanionSplit` `:171` — `excessRatio = excessArea / totalArea`(면적 비율).
- 컴패니언 입력: `bundled-split-helpers.ts:455` `...toEngineSec163_9Inputs(c, ctx.transferDate, a.allocatedSalePrice)` — ③ 양도가액은 **자산 전체 안분 양도가액**이다. `:357-358`은 `preDeemedPurchase`를 그대로 싣는다.
- 역방향: `bundled-reverse-appurtenant.ts:176` `splitReversePrimaryLand` → `:210` 같은 `splitCompanionIntoTwo`.

### 2.2 엔진 STEP 0.45가 카드 취득가액을 자산 전체 값으로 덮는다

- `lib/tax-engine/transfer-tax-precalc.ts:147` `runInheritedAcquisitionStep(rawInput, input, pre1990LandResult)` → `:151` `input = inheritedStep.updatedInput`.
- `lib/tax-engine/inheritance-acquisition-helpers.ts`
  - `:497` `transferPrice: base.transferPrice ?? rawInput.transferPrice` — ③의 양도가액은 와이어 값(자산 전체)이 카드 양도가액보다 먼저다.
  - `:393-396` `shouldInjectLandMax` → `:476-479` `landValuationStdPrice`(②) = `pre1990LandResult.standardPriceAtAcquisition`(자산 전체 면적 `pre1990Land.areaSqm` 기준) × 지분율.
  - `:381-382` `shouldInjectPre1990` → 같은 값이 ③ 분자(`standardPriceAtDeemedDate`)로도 들어간다.
  - `:528` `acquisitionPrice: result.acquisitionPrice − ownedPartIncidental` — 카드의 (이미 나뉜) `acquisitionPrice`를 **덮어쓴다**.
  - `:533-537` ③ 채택이면 `useEstimatedAcquisition`과 함께 `standardPriceAtAcquisition = standardPriceAtDeemedDate`(자산 전체)를 넣는다. 하류 `calcTransferGain`이 카드 양도가액으로 다시 환산하므로 환산액은 카드 몫이 되지만, 개산공제는 자산 전체 기준이다(`lib/tax-engine/transfer-tax-helpers.ts:360` `computeEstimatedDeduction(input.standardPriceAtAcquisition ?? 0, …)`).
- 결과: ①·②가 채택되면 두 카드가 각각 자산 전체 취득가액을 공제한다. ③이 채택되면 환산액은 맞고 개산공제가 두 번이다.

### 2.3 route만 고치면 ② 경로가 고쳐지지 않거나 나빠진다 (실측)

- S10(② 채택): route에서 ①·③ 양도가액만 카드 몫으로 바꾸면 결정세액이 161,483,376 그대로다. ②는 엔진이 `pre1990Land.areaSqm`(자산 전체 600㎡)로 만들기 때문이다.
- S11(③ 채택): route에서 ③ 양도가액을 카드 몫으로 바꾸면, 카드 ③(17,384,625)보다 자산 전체 ②(27,815,400)가 커져 **②가 채택된다** → 166,483,376(바른 값 172,090,960보다 5,607,584 적다 — master보다 더 틀린다).
- `pre1990Land.areaSqm`까지 면적으로 나누면(S11) ③ 분자도 같이 줄어(`:381` 자동 주입) ②가 채택된다 → 174,282,272(바른 값보다 2,191,312 많다).
- ⇒ ①②③은 **같은 축(자산 전체)에서 비교하고, 고른 값만 나눠야** 한다. 이것이 Q-2 (a)의 근거다.

### 2.4 형제 (가)의 원인

- `lib/tax-engine/transfer-pre-deemed-purchase.ts:148` — 환산·감정·매매사례 모드면 ② 기준 실가를 `pd.actualPrice`(자산 전체)에서 읽는다. 실가 모드면 `input.acquisitionPrice`(이미 카드 몫)를 읽어 문제가 없다.
- `:161-162` ① = 카드의 환산·감정값(카드 몫), ② = 자산 전체 실가 × 물가 배율 → 축이 다른 두 값을 비교한다(S9에서 채택이 뒤집힘).

## 3. 법령 근거 (KoreanLaw MCP — 현행본)

- **소득세법 시행령 §163⑨ 본문**(2026-12-03 시행본): 「상속 또는 증여(…)받은 자산에 대하여 법 제97조제1항제1호가목을 적용할 때에는 상속개시일 또는 증여일 현재 「상속세 및 증여세법」 제60조부터 제66조까지의 규정에 따라 평가한 가액(…)을 취득당시의 실지거래가액으로 본다.」
  - 1호: 「… 1990년 8월 30일 개별공시지가가 고시되기 전에 상속 또는 증여받은 토지의 경우에는 상속개시일 또는 증여일 현재 「상속세 및 증여세법」 제60조 내지 제66조의 규정에 의하여 평가한 가액과 제164조제4항의 규정에 의한 가액중 많은 금액」
  - ⇒ 취득가액은 상속·증여받은 **그 자산(토지 한 필지 전체)의 가액 하나**이고, 「중 많은 금액」 비교도 그 자산 단위다. 의제취득일 전·후를 가리지 않는다.
- **소득세법 시행령 §176조의2④**: 「…의제취득일 전에 취득한 자산(상속 또는 증여받은 자산을 포함한다)에 대하여 제3항제1호부터 제3호까지의 규정을 적용할 때에 의제취득일 현재의 취득가액은 다음 각 호의 가액 중 많은 것으로 한다. 1. 의제취득일 현재 제3항제1호 내지 제3호의 규정에 의한 가액 2. 취득 당시 실지거래가액이나 … 확인되는 경우로서 해당 자산의 실지거래가액이나 … 그 가액에 취득일부터 의제취득일의 직전일까지의 보유기간동안의 생산자물가상승률을 곱하여 계산한 금액을 합산한가액」
  - ⇒ 「해당 자산」의 두 가액을 비교한다. 형제 (가)의 근거다.
- **소득세법 시행령 §163⑥1호**(개산공제): 「토지　취득당시의 법 제99조제1항제1호 가목의 규정에 의한 개별공시지가×3／100」
  - ⇒ 그 토지의 취득당시 기준시가가 바탕이다. 한 필지를 두 카드로 나눠도 공제액은 한 번이다. 형제 (나)의 근거다.
- **배율 분리의 근거 — 면적 범위의 정의뿐이다**
  - 소득세법 시행령 §154⑦: 「법 제89조제1항제3호 각 목 외의 부분에서 "지역별로 대통령령으로 정하는 배율"이란 다음 각 호의 구분에 따른 배율을 말한다. … 가. 「수도권정비계획법」 제2조제1호에 따른 수도권 … 내의 토지 중 주거지역ㆍ상업지역 및 공업지역 내의 토지: 3배」
  - 소득세법 시행령 §167조의5: 「법 제104조제1항제2호에서 "대통령령으로 정하는 토지"란 해당 주택이 정착된 면적에 지역별로 다음 각 호의 구분에 따른 배율을 곱하여 산정한 면적 이내의 토지를 말한다.」
  - 두 조문 모두 「면적 이내」의 범위만 정한다. **한 필지의 취득가액을 이내분·초과분으로 나누는 방법을 정한 명문은 찾지 못했다.**
- **소득세법 §100②**(2026-07-01 시행본): 「…토지와 건물 등을 함께 취득하거나 양도한 경우에는 … 가액 구분이 불분명할 때에는 취득 또는 양도 당시의 기준시가 등을 고려하여 대통령령으로 정하는 바에 따라 안분계산(按分計算)한다. 이 경우 공통되는 취득가액과 양도비용은 해당 자산의 가액에 비례하여 안분계산한다.」 — 토지·건물 축이라 한 필지를 면적으로 나누는 이 경우에 바로 적용되지는 않는다(`bundled-companion-split.ts:9-11` 헤더와 같은 판독).
- **해석례 — 1필지 일부의 취득가액 = 면적 비율**
  - 국세청 **서면인터넷방문상담4팀-3215**(2007.11.07) 요지: 「실지거래가액에 의해 양도차익을 산정함에 있어 1필지의 토지 중 일부를 양도하는 경우 취득가액은 전체 취득가액에 그 양도하는 토지의 면적이 전체 토지의 면적에서 차지하는 비율을 곱하여 계산한 금액으로 하는 것임」. 회신이 인용한 재일46014-1874(1998.09.26)도 「…그 중 일부를 양도하는 경우 취득가액은 전체 취득가액에 그 양도하는 토지의 면적이 전체 토지의 면적에서 차지하는 비율을 곱하여 계산한 금액」. 질의자는 감정가액 비율 안분을 물었고, 회신은 면적 비율 해석을 안내했다.
  - §163⑨은 평가액을 「취득당시의 실지거래가액으로 본다」고 하므로, 의제된 실지거래가액에도 같은 면적 비율이 적용된다고 읽는다. **배율 이내분·초과분 분리 자체를 다룬 해석은 찾지 못했다**(V-1).
  - 참고(법인세 — 직접 근거 아님): 서면2팀-2631(2006.12.20) 「동일 지번의 토지를 … 분할한 후 … 취득가액은 면적비율로 안분계산」.
- **검색했으나 안분 방법을 다루지 않은 것**
  - 조세심판 「주택부수토지 배율」 3건: 조심 2025서2800 · 조심 2024서2826(647㎡ 중 초과 222.83㎡를 비사업용 토지로 과세 — 면적 분리 전제, 안분 산식 없음) · 국심1993서1533.
  - 국세청 「배율 초과」 9건 중 열어 본 2건: 재일46014-2390(1995.09.07 — 부수토지 범위) · 사전-2026-법규재산-0075(2026.06.22 — 초과분 세율 §104①8호). 둘 다 취득가액 안분은 없다.
  - NOT_FOUND: 국세청 「배율 초과 부수토지 취득가액 안분」 · 「부수토지 초과 면적 양도차익 계산」 · 「일부 양도 취득가액 면적비율」, 조세심판 「주택부수토지 배율 초과 양도차익 안분」 · 「상속받은 토지 일부 양도 취득가액」.

## 4. 설계 선택지

### 정책 확인 — 「자동 안분 fallback 금지」와의 관계 (v1.1)

- 루트 CLAUDE.md 세금 엔진 규칙 「자동 안분 fallback 금지(예외: PHD §164⑦). 미입력은 검증 오류로 차단」은 **입력이 비었을 때 값을 지어내 채우는 것**을 막는다.
- 이 계획의 안분은 **미입력 대체가 아니다.** 사용자가 입력한 한 필지의 값(평가액·§164④ 가액·실가·기준시가)을, 이미 확정된 분리 규칙 — `bundled-companion-split.ts:7-13` 헤더 「법령 (배분 키)」: 「⇒ 배분 키는 **면적 비율**」 — 으로 두 카드에 나누는 것이다. 같은 함수가 양도가액·취득가액·이월과세를 이미 이 규칙으로 나눈다(`:259-268`). 그래서 이 금지 대상이 아니다. 입력이 빈 경우의 처리는 바꾸지 않는다(지금처럼 ⑧이 막는다).

### (1-a) route만 — `splitCompanionIntoTwo`에서 `inheritedAcquisition` 금액을 floor 안분하고 ③ 양도가액을 카드 양도가액으로 바꾼다

- ①(의제 전·후)·부대비용은 고쳐진다(S1~S4·S3i·R1·R2 실측).
- ② `pre1990Land`는 못 고친다(S10 그대로). ③ 채택 시료(S11)는 오히려 더 틀린다(166,483,376 — §2.3).
- **기각**.

### (1-b) 엔진 — 자산 전체 기준으로 채택한 뒤 카드 몫만 floor 안분 【추천】

- route(`splitCompanionIntoTwo`)가 두 카드에 엔진 내부 필드를 싣는다. 이름 예: `areaSplitShare?: { excessRatio: number; part: "appurtenant" | "excess" }`.
  - Zod에 넣지 않는다(클라이언트가 보낼 수 없다). 같은 성격의 선례: `lib/tax-engine/types/transfer.types.ts:1380-1384` `surchargeExcludedByReduction` 「Zod 스키마에 없다 — 클라이언트가 보낼 수 없다」.
  - 엔진 모사 실측에서 카드 item에 실은 필드가 엔진 입력까지 도달함을 확인했다(`__v17share` 시험 필드 — 세액이 바뀜).
- 엔진 STEP 0.45는 지금처럼 와이어 값(자산 전체 ①·②·③·부대비용, ③ 양도가액 = 자산 전체 안분 양도가액)으로 채택한다 — **채택 결과는 나누지 않았을 때와 같다.**
- 그 뒤 `applyResultToInput`(`inheritance-acquisition-helpers.ts:501-544`)에서 카드 몫을 낸다.
  - 몫 산식(한 곳의 helper): excess = `Math.floor(total × excessRatio)`, 한도 내 = `total − excess`. 두 카드가 같은 식을 쓰므로 합은 total이다.
  - ①·② 채택: `acquisitionPrice`(부대비용 포함 채택값)를 카드 몫으로.
  - ③ 채택: 지금처럼 하류가 카드 양도가액으로 다시 환산한다(환산액은 이미 카드 몫 — S11 master 카드 17,384,625가 엔진 모사와 같다). 개산공제는 아래 (나)에서 처리한다.
  - echo: `result.acquisitionPrice`도 카드 몫으로 바꾸고, 자산 전체 값과 면적 비율을 함께 남긴다(Q-4 · §1.6 음수 함정).
- 형제 (나) 개산공제: 엔진이 자산 전체 기준시가로 개산공제를 계산한 뒤 카드 몫으로 나눈다(`transfer-tax-helpers.ts:360`·`:372`·`:386` 세 모드가 같은 `computeEstimatedDeduction`을 부른다 — 그 결과에 몫 helper를 적용).
  - 다른 방법: 기존 전용 키 `lumpSumDeductionOwnershipRatio`(`transfer.types.ts:1542`) 재사용. 2026-11-09 사용자가 같은 종류의 과다 공제(일반건물 이월과세 환산 × 지분)를 이 방식으로 결정했다(`gb-carryover-estimated-share-lump-deduction.plan.md` §4 Q-2 (다)). 엔진은 이미 `tax-utils.ts:200-201` `lumpSumDeductionRatioOf`로 이 키를 `ownershipRatio`보다 먼저 읽고, 세 모드(`transfer-tax-helpers.ts:363`·`:375`·`:389`)가 모두 이 함수를 거친다. 그래서 route가 카드에 키만 실으면 엔진 코드 변경 없이 고쳐진다. 두 방법의 실측 비교는 §6 Q-6.
  - 두 기준시가를 route에서 나누는 방식(E1 모사)은 `standardPriceAtTransfer`의 다른 소비처(12억 판정·비사업용 판정 등)를 조사하지 않아 추천하지 않는다(V-4).
- 장점: ①②③과 개산공제가 한 지점에서 고쳐지고, 채택 방법이 흔들리지 않으며, 의제 전·후·상속·증여·정방향·역방향이 모두 같은 지점을 지난다.
- 줄 수: `inheritance-acquisition-helpers.ts` 544줄 · `transfer-tax-helpers.ts` 578줄 · `bundled-companion-split.ts` 323줄 · `transfer-pre-deemed-purchase.ts` 199줄 — 모두 700 아래에서 착지 가능하다(늘어나는 양은 구현 때 확인).

### (2) ⑧·⑫ 차단

- 의제취득일 **이후** 상속·증여(S1·S2)도 같은 결함이라, 막으면 「2010년 상속 토지 + 주택 함께 양도」 같은 흔한 입력이 통째로 막힌다. **기각**.

### (3) `pre1990Land.areaSqm` 면적 안분

- ③ 분자 자동 주입까지 줄어 S11이 174,282,272로 틀린다(§2.3). 단독 처방으로 **기각**.

### 형제 (가) 매수 의제취득일 전 ② 실가

- `preDeemedPurchase.actualPrice`는 금액 필드이고 ② = 실가 × 물가 배율로 선형이다. route `splitCompanionIntoTwo`에서 floor 안분하면 ①(카드 환산·감정 — 이미 카드 몫)과 같은 축으로 비교된다.
  - S9c: 148,664,760(분리 없는 대조 148,664,759와 floor 1원 차 — 실측).
  - S9: (가)만 고치면 117,700,000, (나)까지 고치면 **119,380,000(= E0 · v1.1 실측** — (가) `actualPrice` 안분 + (나) 카드 전용 키를 함께 모사. 카드마다 취득가액 100,000,000 · 필요경비 3,000,000).
- 실가 모드는 `input.acquisitionPrice`를 읽으므로 이미 맞다(`transfer-pre-deemed-purchase.ts:148`).

## 5. 14 동기화 지점

| 지점 | 변경 | 이유 |
|---|---|---|
| ① 폼 상태 · ② initial · ③ normalize | 없음 | 입력은 자산 전체 값이 맞다 |
| ④ API 변환 | 없음 | ④ 본문은 자산 전체 값을 맞게 보낸다(§1.2 실측) |
| ⑤ UI 위젯 | 없음 | — |
| ⑥ 사이드바 | 코드 변경 없음 · **값이 바뀐다** | 카드 echo 합을 읽는다 — S1 400,000,000 → 200,000,000 |
| ⑦ 결과 카드 | echo 문구: 「자산 전체 ○○원 × 면적 비율 = 이 카드 몫」(Q-4) | §1.6 |
| ⑦ (나) 개산공제 echo | **확인 필요(V-10)** — 카드별로 「개산공제 X = 취득시 기준시가 B × 3%」 산식을 그리는 경로가 있으면 base B도 카드 몫으로 맞춘다 | 개산공제를 나누면(Q-6 (a)·(c) 모두) 카드의 `estimatedDeduction`은 몫이 되지만, echo `estimatedStdPriceAtAcquisition`은 자산 전체 값으로 남는다(`transfer-tax-normal-return.ts:198` · `transfer-tax-finalize.ts:703`). 단건 산식 `DetailedStatementAcqExpenseFormulas.ts:338-342`은 이 echo를 base로 쓰므로 그 경로를 지나면 거짓 등식이 된다. 함께 양도 결과의 상세명세서는 `isAggregate`라 머리말 문구(`:257-262`)를 쓴다(읽어서 확인). 신고서 자산별 칸(`FilingFormTableAggregateHelpers.ts:83-84`)은 금액만 싣는다(읽어서 확인). 그 밖에 카드별 산식 화면이 있는지는 다 찾지 못했다 |
| ⑧ validation | 없음 | 막지 않는다(Q-2 (a)) |
| ⑨ ⑩ Zod enum | 없음 | — |
| ⑪ acquisitionDate fallback | 없음 | — |
| ⑫ Zod 입력 객체 | **없음 — 의도** | 새 필드는 route가 분리 뒤에 싣는 엔진 내부 필드다. 클라이언트가 보낼 수 없어야 한다 |
| ⑬ body spread | 없음 | — |
| ⑭ Route 엔진 매핑 | `splitCompanionIntoTwo`가 몫 필드를 싣고 `preDeemedPurchase.actualPrice`를 안분 | 정방향·역방향 모두 이 함수 하나 |
| 엔진 | 몫 필드 타입(`transfer.types.ts`) · STEP 0.45 `applyResultToInput`과 echo · 개산공제 몫 · (가)는 route 안분으로 충분 | §4 (1-b) |

## 6. 사용자 결정

### Q-1 고칠 범위
- **(a) 추천** — §163⑨ 전 기간: 의제취득일 전·후, 상속·증여, 정방향(컴패니언)·역방향(첫 자산) 모두.
- (b) V-17 기록대로 의제취득일 전만.
- 이유: 가장 큰 차이가 의제취득일 **이후** 시료다(S1·S2 −54,550,000). 원인 지점이 하나라 범위를 줄여도 작업이 줄지 않는다.

### Q-2 고치는 방법
- **(a) 추천** — (1-b): 엔진이 자산 전체 기준으로 채택한 뒤 카드 몫을 floor로 나눈다. route는 몫 필드만 싣는다.
- (b) (1-a) route만 — ② 경로 미해결(S10), ③ 채택 시료 악화(S11 166,483,376).
- (c) ⑧·⑫ 차단 — 흔한 입력이 막힌다.
- 이유: §163⑨ 1호 「중 많은 금액」과 §176조의2④ 「중 많은 것」은 그 자산 단위의 비교다. 카드마다 비교하면 축이 섞여 채택이 뒤집힌다(S11·S9 실측).

### Q-3 나누는 기준
- **(a) 추천** — 면적 비율(`excessRatio`). 같은 함수의 양도가액·취득가액·이월과세와 같은 기준이고, 1필지 일부의 취득가액을 면적 비율로 계산한다는 국세청 해석(서면4팀-3215 · 재일46014-1874)과 같은 방식이다. 결과 산식에 「면적 비율로 나눔」을 적는다.
- (b) 기준시가 비율 — 한 필지 안에서 ㎡당 공시지가가 같으면 (a)와 값이 같다. 근거 해석이 없다.
- 남는 것: 배율 분리 자체를 다룬 해석은 없다(V-1). 시가·감정가로 평가해 필지 안 가치 차이가 반영된 경우도 면적 비율로 나누는지는 「확인 필요」다(V-1).

### Q-4 결과 카드(⑦) 표시
- **(a) 추천** — 카드 몫을 보이고 「자산 전체 ○○원 × 면적 비율(한도 내 300㎡/600㎡)」을 함께 적는다.
- (b) 자산 전체 값 유지 + 안내.
- 이유: (b)는 표시 echo가 필요경비를 역산하는 구조(`transfer-tax-aggregate-display-echo.ts:219-221`·`:234`) 때문에 필요경비가 음수가 된다(엔진 모사 실측 −100,000,000). (b)를 고르려면 역산 쪽도 함께 바꿔야 한다.

### Q-5 형제 (가) 매수 의제취득일 전 ② 실가
- **(a) 추천** — 같은 PR. route에서 `preDeemedPurchase.actualPrice`를 floor 안분한다.
- (b) 별건.
- 이유: 같은 함수의 같은 종류 누락이고(S9c −28,395,241), S9처럼 (나)와 겹쳐야 바른 값이 되는 시료가 있다.

### Q-6 형제 (나) 개산공제 이중 공제
- **(a) 추천** — 같은 PR, 커밋은 분리. 엔진이 개산공제를 자산 전체로 계산한 뒤 카드 몫으로 나눈다(excess = floor(공제액 × excessRatio), 한도 내 = 나머지). 몫은 Q-2 (a)가 싣는 면적 몫 필드 하나를 함께 쓴다.
- (b) 별건 계획(`standardPriceAtTransfer` 소비처 조사 먼저).
- (c) 기존 전용 키 재사용 — route가 두 카드에 `lumpSumDeductionOwnershipRatio = (카드 ownershipRatio ?? 1) × 카드 면적 몫`을 싣는다. 2026-11-09 사용자 결정(`gb-carryover-estimated-share-lump-deduction.plan.md` §4 Q-2 (다))과 같은 방식이고 엔진 코드는 바꾸지 않는다(`tax-utils.ts:200-201`이 이미 읽는다). 계산은 「기준시가 × 몫」을 floor한 뒤 × 3%를 다시 floor한다(`tax-utils.ts:204-209`(`:208` `applyRatio`) `computeLumpSumDeductionBase` → `:192` `applyRate`).
- 공통: `sidebar-bundled-engine-acq.anchor.test.ts` 「배율 초과 부수토지 환산」 기대값을 `12_000_000` → `6_000_000`으로 바꾼다.
- (a)와 (c) 실측 비교(v1.1 — 화면 경로 probe, mock 세율; (a)는 `computeEstimatedDeduction`을 감싸 「전체 공제액을 몫으로 나눔」을 모사, (c)는 route 분리 결과에 전용 키를 실어 실제 엔진 경로로 계산):

  | 시료 | master 카드 개산공제(각) · 합 / 결정세액 | (a) 카드 · 합 / 결정세액 | (c) 카드 · 합 / 결정세액 |
  |---|---|---|---|
  | E1 매매 환산 600㎡ · 기준시가 2억 · 몫 1/2 | 6,000,000 · 12,000,000 / 117,700,000 | 3,000,000 · 6,000,000 / 119,380,000 | 같음 / 119,380,000 |
  | S11 상속 ③ 채택 · 몫 1/2 | 834,462 · 1,668,924 / 171,857,312 | 417,231 · 834,462 / 172,090,960 | 같음 / 172,090,960 |
  | S11o 같은 입력 900㎡ · 몫 1/3·2/3 | 1,251,693 각 · 2,503,386 / 166,755,967 | 417,231 + 834,462 = 1,251,693 / 167,106,441 | 같음 / 167,106,441 |
  | S9 매수 1984 환산 + ② 실가 1억 ((가)와 함께) | — / 120,269,519 | — | 3,000,000 각 · 6,000,000 / 119,380,000 (= E0) |
  | **E2** 매매 환산 900㎡ · 기준시가 123,456,789 · 몫 1/3·2/3 (한 필지 공제액 3,703,703) | 3,703,703 각 · 7,407,406 / 140,418,026 | 1,234,568 + 2,469,135 = **3,703,703** / 141,455,063 | 1,234,567 + 2,469,135 = **3,703,702(1원 모자람)** / 141,455,063 |
  | **E3** 같은 입력 700㎡ · 몫 3/7·4/7 | 3,703,703 각 · 7,407,406 / 140,418,026 | 1,587,302 + 2,116,401 = 3,703,703 / 141,455,062 | 1,587,301 + 2,116,402 = 3,703,703(카드 사이 1원 이동) / 141,455,062 |

  - 결정세액은 잰 시료 모두 (a)와 (c)가 같다. 차이는 카드 필요경비의 1원(E2 합 1원 모자람 · E3 카드 사이 1원 이동)이다.
- 장단점
  - (a): 두 카드 합이 늘 한 필지 공제액과 같다(§163⑥1호 「취득당시의 … 개별공시지가×3／100」은 그 토지 하나의 공제액이다). 나머지를 한도 내 카드에 두는 이 함수의 기존 규칙(`bundled-companion-split.ts:254-257`)과 같다. 몫 정보가 Q-2 (a) 필드 하나뿐이다. 대신 엔진 `transfer-tax-helpers.ts` 세 지점에 몫 적용을 더한다.
  - (c): 엔진 무변경 · 사용자가 이미 고른 메커니즘이다. 대신 합이 1원 모자랄 수 있고(E2 실측), 몫 정보가 Q-2 (a) 필드와 이 키 두 곳에 실린다. 이 키는 `ownershipRatio`를 **대신** 읽으므로(`tax-utils.ts:201` `??`) route가 지분율을 곱해 넣지 않으면 축 B 카드에서 지분 축소가 사라진다 — probe는 곱해 넣었다(축 B × 분리는 실측하지 않음 — V-2).
- 추천 이유: Q-2 (a)로 엔진에 몫 필드가 어차피 들어가므로 (a)의 추가 비용이 작고, 한 필지 공제액이 두 카드 합으로 그대로 보존된다. 사용자가 기존 결정과 같은 방식(엔진 무변경)을 원하면 (c)도 결정세액은 잰 시료에서 같다.
- 감정·매매사례 카드도 같은 세 지점을 지난다(실측하지 않음 — V-7).

### Q-7 역방향
- **(a) 추천** — 같은 leaf(`splitCompanionIntoTwo`)라 함께 고친다. 추가 작업이 없다. 테스트만 route 본문 시료로 넣는다(R1·R2).

## 7. 테스트 계획 (수정 전 실패 예상)

화면 경로 anchor 1개(`__tests__/calc/split-pre-deemed-inherited-land.anchor.test.ts` — 이름은 구현 때 확정) + route anchor 1개(역방향). 세율 `makeMockRates()`. 기대값은 §1의 모사 실측값이고, 구현 결과가 다르면 모사와 구현 중 어느 쪽이 틀렸는지 먼저 확인한다.

| T | 시료 | 수정 전(master) | 기대 |
|---|---|---|---|
| T-1 | S1 상속 2010 ① 2억 | 66,510,000 · 카드 200,000,000 · 사이드바 400,000,000 | 121,060,000 · 카드 100,000,000 · 사이드바 200,000,000 · = S0 |
| T-2 | S2 증여 2010 ① 2억 | 66,510,000 | 121,060,000 |
| T-3 | S3 · S3i | 149,060,000 · 147,380,000 | 163,060,000 · 162,220,000(카드 26,500,000) |
| T-4 | S10 ② 채택 | 161,483,376 · 카드 27,815,400 | 169,271,688 · 카드 13,907,700 |
| T-5 | S11 ③ 채택 | 171,857,312 · 필요경비 각 834,462 | 172,090,960 · 카드 17,384,625 · 필요경비 각 417,231 |
| T-6 | S9c · S9 | 120,269,519 · 120,269,519 | 148,664,760 · 119,380,000 |
| T-7 | E1 매매 환산 | 117,700,000 · 필요경비 합 12,000,000 | 119,380,000 · 6,000,000 · 기존 anchor 기대값 변경 |
| T-8 | R1 · R2 역방향(route 본문) | 66,510,000 · 149,060,000 | 121,060,000 · 163,060,000 |
| T-9 | 합 보존: 홀수 금액(예 ① 200,000,001, excessRatio 1/3) | — | 두 카드 취득가액 합 = 자산 전체 채택값 · 한도 내 카드가 나머지 |
| T-11 | 개산공제 합 보존: E2(900㎡ · 기준시가 123,456,789 · 몫 1/3·2/3) | 카드 각 3,703,703 · 합 7,407,406 · 140,418,026 | (a) 1,234,568 + 2,469,135 = 3,703,703 · 141,455,063 / (c)를 고르면 1,234,567 + 2,469,135 = 3,703,702 |
| T-10 | echo 항등식: 카드마다 양도가액 − 취득가액 − 필요경비 = 양도차익, 필요경비 ≥ 0 | (수정 전은 통과 — 수정 중 함정 방어) | 통과 |
| 대조 | S0 · R0 · E0 · 분리 없는 300㎡(S8) | 121,060,000 · 121,060,000 · 119,380,000 · 121,060,000 | 그대로 |

회귀 확인 대상(배율 분리 + 환산·상속·증여 키워드가 함께 있는 테스트 — grep): `sidebar-bundled-engine-acq.anchor` · `nbl-designated-area-derived-parts.anchor` · `land-holding-residence-direct-hint.grid` · `one-house-dec-pr5/dec17-housing-excess-b2.anchor` · `components/calc/transfer-asset-section-summary.anchor` · `api/transfer.route.axis-b-companion-residence.anchor` · `api/transfer.route.carryover-debt-purchased-part.anchor`. 값이 바뀌는지는 구현 때 돌려 확인한다(확인 필요). `new-construction-bundled-case-28-g4.test.ts`는 엔진 직접 호출(분리 함수 미경유)이라 영향 없다(읽어서 확인 — T-32는 호출자가 금액을 미리 나눠 넣는다).

## 8. 뮤테이션 목록 (각각 위 테스트 중 하나 이상이 실패해야 한다)

| M | 변이 | 잡는 테스트 |
|---|---|---|
| M-1 | `applyResultToInput`에서 카드 몫 적용 제거 | T-1~T-4 |
| M-2 | 채택 **전에** ①·③ 양도가액을 카드 몫으로(= 1-a) | T-4(161,483,376) · T-5(166,483,376) |
| M-3 | `pre1990Land.areaSqm`을 면적 안분 | T-5(174,282,272) |
| M-4 | 개산공제 몫 제거 | T-5 · T-7 |
| M-5 | 나머지를 초과 카드로 | T-9 |
| M-6 | route에서 몫 필드를 한 카드에만 싣기 | T-1(합이 1.5배) |
| M-7 | `preDeemedPurchase.actualPrice` 안분 제거 | T-6 |
| M-8 | echo `result.acquisitionPrice` 몫 제거 | T-10(필요경비 음수) · T-1 사이드바 |

## 9. 위험

- **분리되지 않는 카드에 몫 필드가 새지 않게**: 초과 카드 하나만 남는 경우(`limitArea = 0` → `[excess]`, `bundled-companion-split.ts:322`)는 excessRatio = 1이라 몫 = 전액이다. 필드를 실어도 값은 같지만, 싣지 않는 쪽이 단순하다(구현 때 정한다).
- **지분(축 B) × 분리**: ①은 ④에서 이미 지분율이 곱해져 오고 ②는 엔진이 지분율을 곱한다(`:476-479`). 몫은 그 뒤에 곱해지므로 순서는 맞아 보이나 실측하지 않았다(V-2).
- **부담부증여 × 분리**: `burdenedGiftInfo`(`bundled-split-helpers.ts:375`)도 분리 목록에 없어 두 카드에 복사된다. STEP 0.45 `bgPreDeemed.stdAtDeemed`(자산 전체)도 같은 문제가 있을 수 있다. 실측하지 않았다(V-3).
- **floor 1원 차**: 몫은 「결과를 나누는」 방식이라 두 카드 합 = 자산 전체 채택값이다. 다만 ③ 채택의 환산액은 하류가 카드마다 다시 계산하므로 합이 자산 전체 환산액과 1원 다를 수 있다(지금도 같다).
- **기존 기대값 변경**: T-7 anchor 하나는 확정이다. 다른 회귀는 §7 목록을 돌려 본다.

## 10. 범위 밖

- 다건(합산 계산) — 배율 분리가 없다(§1.7).
- 단건 주택 배율 초과 분리(`housing-excess-split.ts`) — 다른 메커니즘(§1.7).
- 겸용·일반건물 컴패니언 — §163⑨ 블록을 싣지 않는다(§1.7).
- 공동주택·상가·건물의 §163⑨ 키(`inheritedHouseValuation`·`commercialInheritanceValuation`·`inheritedBuildingSec164Value`) — 분리 대상은 토지뿐이다(`resolveCompanionSplit` `:116` `assetKind !== "land"`면 분리하지 않음). 주입 조건도 토지에서 닫힌다(`isHousePreDisclosure` `inheritance-acquisition-helpers.ts:343-347` 주택 종류만 · 상가 `takesCommercial164_6` · 건물 `propertyType === "building"`). 코드 판독이고 실측은 하지 않았다(V-6).
- 화면 역방향 — ⑧이 막는다. ⑧ 문구·정책은 바꾸지 않는다.

## 11. 확인 필요 (V-n 레지스터)

| V | 내용 | 처리 |
|---|---|---|
| V-1 | 배율 이내분·초과분 분리에서 취득가액 안분 방법을 직접 다룬 해석례가 없다. 시가·감정가 평가 시에도 면적 비율인지 | 결과 산식에 면적 비율을 적는다. 해석례가 나오면 재검토 |
| V-2 | 축 B(지분) 토지 카드 × 배율 분리 × 상속·증여 | 구현 때 시료 1건 실측 |
| V-3 | 부담부증여 × 배율 분리(`burdenedGiftInfo` 복제 · `bgPreDeemed.stdAtDeemed`) | 화면에서 닿는지부터 실측. 닿으면 별건 |
| V-4 | `standardPriceAtTransfer`의 다른 소비처(route에서 나누는 방식을 고를 때만 필요) | 추천안은 이 필드를 건드리지 않는다 |
| V-5 | 실제 DB 세율에서의 세액 — 이 문서의 모든 세액은 mock | 구현 뒤 브라우저 확인 |
| V-6 | 비토지 §163⑨ 키가 토지 카드에서 효과 없음(코드 판독만) | 구현 때 grep 재확인 |
| V-7 | 감정·매매사례 카드의 개산공제 중복(같은 `computeEstimatedDeduction` 경로라 같다고 판독, 실측 안 함) | T-7에 감정 행 추가 |
| V-8 | ~~S9 바른 값 119,380,000은 추론~~ | **v1.1 해소** — (가)+(나) 동시 모사 실측 119,380,000(= E0) |
| V-9 | 화면 본문을 ⑧ 무시하고 보내면 역방향 분리가 일어나지 않는 이유 | 범위 밖. 필요하면 별건 조사 |
| V-10 | (나) 개산공제를 나눈 뒤 echo `estimatedStdPriceAtAcquisition`(자산 전체)를 base로 「개산공제 X = 취득시 기준시가 B × 3%」를 카드별로 그리는 화면이 있는지. 함께 양도 상세명세서(`isAggregate` 머리말)·신고서 자산별 칸(금액만)은 읽어서 해당 없음을 확인했다 | 구현 때 `estimatedStdPriceAtAcquisition`·`lumpBase` 소비처를 grep하고 E1 결과 화면을 브라우저로 본다. 있으면 base도 카드 몫으로 echo |

## 12. 구현 순서 (사용자 결정 뒤)

1. T-1~T-10 anchor 작성 → master에서 T-1~T-8 실패 확인.
2. 엔진: 몫 필드 타입 · STEP 0.45 카드 몫 · echo → T-1~T-4·T-8·T-10 통과.
3. 엔진: 개산공제 몫(커밋 분리) → T-5·T-7 통과 · 기존 anchor 기대값 변경.
4. route: 몫 필드 싣기 · `preDeemedPurchase.actualPrice` 안분 · `:240-244` 주석 정정(기준시가 복제가 개산공제에는 맞지 않음) → T-6 통과.
5. 뮤테이션 M-1~M-8 · `npm run test:transfer` · 브라우저 확인(S1 시료 Network 본문과 결과 카드).

## 13. 지운 임시 파일

- (v1.1) `__tests__/calc/zz-probe-v17v11-q6.test.ts` — Q-6 (a)·(c) 비교(E0~E3·S11·S11o·S9·S9c). 사본 `zz-probe-v17v11-q6.keep.ts` · 로그 `v17v11-q6.log`.
- (v1.1) origin/master `6c22bebcb` 스냅숏(scratchpad `v17v11-master/` — `git archive`, 지움)에서 v1.0 probe 2개 재실행. 로그 `v17v11-master-6c22bebcb.log`.

- `__tests__/calc/zz-probe-v17plan-screen.test.ts` — 화면 시료 S0~S11·S9·S9c·E0·E1, route 모사·엔진 모사.
- `__tests__/api/zz-probe-v17plan-reverse.test.ts` — 역방향 route 시료 R0~R2.
- 사본과 출력 로그는 저장소 밖 scratchpad(`/private/tmp/claude-501/s/572645610473/scratchpad/v17plan-screen.log` · `v17plan-eng.log` · `v17plan-rev.log` · `zz-probe-v17plan-*.keep.ts`)에 남겼다.

## 14. 구현 (사용자 결정 2026-12-24 「모두 권장안으로」 — Q-1~Q-7 모두 (a))

브랜치 `fix/split-pre-deemed-land-double-deduction`(origin/master `224d45a41`에서 시작). 커밋 4개 — 엔진·route 몫(1) · 개산공제 몫(2, Q-6 a 「커밋 분리」) · 분수 표기 정정(3) · 이 절(4).

### 14.1 바꾼 곳 (file:line — 구현 후 HEAD 기준)

| 지점 | 내용 |
|---|---|
| `lib/tax-engine/types/transfer.types.ts:257` | `AreaSplitShare { excessRatio · part · cardAreaM2 · totalAreaM2 }` 타입 |
| `lib/tax-engine/types/transfer.types.ts:1402` | `TransferTaxInput.areaSplitShare?` — route만 싣는 엔진 내부 필드. **Zod에 넣지 않았다**(⑫ 의도 — 클라이언트가 보낼 수 없다) |
| `lib/tax-engine/tax-utils.ts:209` | `areaSplitShareOf(total, share)` — 초과 카드 = `Math.floor(total × excessRatio)`, 한도 내 카드 = 나머지(`bundled-companion-split.ts` 금액 안분과 같은 규칙 · Q-3 a). 몫이 없으면 total 그대로 |
| `app/api/calc/transfer/bundled-companion-split.ts:274-284` · `:299-303` · `:330-334` | `splitCompanionIntoTwo`가 두 카드에 `areaSplitShare`를 싣는다(한도 내 카드가 없으면 싣지 않는다 — §9 첫 항). `preDeemedPurchase.actualPrice`(Q-5 a)·`appraisalValue`·`similarSalesValue`(§14.5 ①)를 금액 필드로 나눈다. 정방향·역방향이 같은 함수라 Q-7 (a)는 추가 작업 없음 |
| 같은 파일 `:240-251` | 헤더 주석 정정 — 나누는 필드 목록 · 「기준시가 복제는 환산 비율에만 맞다 — 개산공제는 약분되지 않는다」 |
| `lib/tax-engine/inheritance-acquisition-helpers.ts:563` | STEP 0.45 `applyResultToInput` — ①②③은 지금처럼 자산 전체 기준으로 고르고, 채택값만 카드 몫으로(Q-2 a). 채택 판정 `clauseAConfirmed`는 **자산 전체 값**으로 한다(카드 몫이 0원이 되는 극단에서 환산 모드로 새지 않게) |
| 같은 파일 `:99-108` · `:513-533` | echo — `inheritedAcquisitionDetail.acquisitionPrice` = 카드 몫, `areaSplit { wholeAcquisitionPrice · cardAreaM2 · totalAreaM2 · part }`. 단계 산식에 「배율 한도 내 몫 = 자산 전체 ○○ × (이 카드 ○㎡) ÷ (필지 전체 ○㎡) = ○○」. ①②③ 후보(`preDeemedBreakdown`)는 자산 전체 값 그대로 |
| `lib/tax-engine/types/inheritance-acquisition.types.ts:298` | `InheritanceAcquisitionResult.areaSplit?` echo 타입 |
| `lib/tax-engine/transfer-tax-helpers.ts:241` · `:373` · `:381` · `:391` | Q-6 (a) — `lumpSumDeductionOfCard`: 환산·감정·매매사례 세 모드가 한 필지 개산공제(지분 축소 포함)를 구한 뒤 카드 몫으로 나눈다 |
| `components/calc/results/transfer/InheritedAcquisitionDetailCard.tsx:72` · `:101-115` | ⑦ Q-4 (a) — 「의제 취득가액 (이 카드 몫)」 + 「배율 한도 내(초과) 몫 = 자산 전체 ○○ × 분수(이 카드 ○㎡ / 필지 전체 ○㎡)」(`FormulaText` 분수 렌더) |

- 14 동기화: ①②③④⑤⑧⑨⑩⑪⑫⑬ 변경 없음(§5 표 그대로). ⑥ 사이드바는 코드 변경 없이 값이 바뀐다(카드 echo 합). ⑭ = route 분리 함수. ⑦ = 위 결과 카드.
- 줄 수: `inheritance-acquisition-helpers.ts` 544 → 579 · `transfer-tax-helpers.ts` 578 → 579 · `bundled-companion-split.ts` 323 → 346 · `tax-utils.ts` 626 → 640 · 카드 159 → 169. 모두 700 아래.
- madge(`--circular … lib components app`): 이 저장소에서 같은 트리를 두 번 돌려도 수가 달랐다(origin/master 스냅숏 1217·488·149·308 · HEAD 스냅숏 1217·1217·192 · 부하 75→10 구간). 같은 조건에서 나란히 돈 짝은 origin/master 1217 · HEAD 1217이다. 바뀐 import는 `./tax-utils`에서 named 하나를 더 받는 두 줄뿐이고(`git diff origin/master..HEAD -- lib app components`의 import 줄 전부), 두 파일 모두 이미 `./tax-utils`를 import하고 있어 의존 간선은 그대로다. `lib/calc/building-std-two-parts.ts`는 건드리지 않았다.

### 14.2 테스트

| 파일 | 건수 | 내용 |
|---|---|---|
| `__tests__/calc/split-pre-deemed-inherited-land.anchor.test.ts` (신규) | 14 | 화면 경로(⑧→④→route→사이드바) T-1~T-7 · T-9 · T-10(카드마다 양도가액 − 취득가액 − 필요경비 = 양도차익, 필요경비 ≥ 0 — 모든 분리 시료에 적용) · T-11 · 대조 S0·E0·S8 · V-7 감정 행 |
| `__tests__/api/transfer.route.split-pre-deemed-inherited-land-reverse.anchor.test.ts` (신규) | 3 | T-8 역방향 R1·R2 + 대조 R0 |
| `__tests__/components/inherited-acq-area-split-card.test.tsx` (신규) | 2 | ⑦ 카드 몫 표시 · 몫 없으면 종전 그대로 |
| `__tests__/calc/sidebar-bundled-engine-acq.anchor.test.ts` (기대값 변경) | 1행 | 아래 §14.4 |

- 수정 전 실패(소스 변경 전 같은 브랜치에서 실행): 신규 anchor 17건 중 **14건 실패**, 대조 3건(S0 · E0/S8 · R0)만 통과. 실패 값은 §1 master 값과 같다(S1 66,510,000 · S3 149,060,000 · S3i 147,380,000 · S10 161,483,376 · S11 171,857,312 · S9c·S9 120,269,519 · E1 117,700,000 · R1 카드 [200,000,000, 200,000,000] · R2 [50,000,000, 50,000,000] · T-9 카드 200,000,000 · T-11 카드 3,703,703 · 감정 카드 합 300,000,000). 카드 컴포넌트 테스트는 M-10(표시 줄 제거)으로 실패를 확인했다.
- 1번 커밋 뒤(개산공제 몫 전): T-5 · T-6 S9 · T-7 E1 · T-7 감정 · T-11 다섯 건이 남아 실패 → 2번 커밋에서 통과(커밋 분리가 축을 실제로 가른다는 확인).
- 최종: 위 4파일 55건 통과 · `npx tsc --noEmit -p .` 0건 · 바뀐 파일 eslint 0건.
- 넓은 회귀: `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,905파일을 150파일씩 40묶음 — **77,093건 중 3건 실패**.
  - `formula-fraction-render-path.anchor` C · `literal-division-render` — 이 변경이 만든 결함(카드·단계 산식의 「㎡ ÷ ㎡」가 분수 표준 밖). 3번 커밋에서 「(이 카드 ○㎡) ÷ (필지 전체 ○㎡)」 괄호 피연산자 + 카드는 `FormulaText`로 고쳐 두 가드 통과.
  - `transfer.route.fractional-bundle-ratio-sum-guard.anchor` 1건 — 부하 75(18코어) 구간의 묶음 실행에서만 실패했고 단독 실행 두 번 모두 30/30 통과. 이 변경과 무관한 시간 초과로 판단했다(확인 필요 — 실패 메시지를 남기지 못했다).

### 14.3 뮤테이션 (§8 + 추가 2건 — 각각 되돌린 뒤 `git diff` 빈 것 확인)

| M | 변이 | 실패한 테스트 |
|---|---|---|
| M-1 | `applyResultToInput` 카드 몫 제거 | 7건 — T-1 · T-2 · T-3 둘 · T-4 · T-8 둘 |
| M-2 | 채택 전에 ①·③ 양도가액을 카드 몫으로(1-a) + 채택 뒤 몫 제거 | 9건 — T-1~T-5 · T-8 둘 · T-9 |
| M-3 | route에서 `pre1990Land.areaSqm` 면적 안분 | 2건 — T-4 · T-5 |
| M-4 | 개산공제 몫 제거 | 6건 — T-5 · T-6 S9 · T-7 E1 · T-7 감정 · T-11 · 기존 「배율 초과 부수토지 환산」 |
| M-5 | 나머지를 초과 카드로 | 2건 — T-9 · T-11 |
| M-6 | 몫 필드를 한도 내 카드에만 싣기 | 14건 |
| M-7 | `preDeemedPurchase.actualPrice` 안분 제거 | 2건 — T-6 S9c · S9 |
| M-8 | echo `result.acquisitionPrice` 몫 제거(세액 입력은 몫 유지) | 8건 — T-1~T-4 · T-8 둘 · T-9 |
| M-9 (추가) | `appraisalValue` 안분 제거 | 1건 — T-7 감정 |
| M-10 (추가) | 결과 카드 몫 줄 제거 | 1건 — 카드 컴포넌트 테스트 |

### 14.4 기대값이 바뀐 기존 테스트 (의도된 변경만)

- `__tests__/calc/sidebar-bundled-engine-acq.anchor.test.ts` 「배율 초과 부수토지 환산」 필요경비 합 **12,000,000 → 6,000,000** — §6 Q-6 공통 항목 그대로. 한 필지 기준시가 2억 × 3% = 6,000,000이 두 카드에 3,000,000씩. 종전 값은 카드마다 전액을 붙인 중복을 고정하고 있었다. 계산 전 사이드바(`transfer-per-asset-summary.ts:696` — 자산 전체 기준시가 × 3%)도 6,000,000이라 계산 전·후가 이제 같다.
- 그 밖의 기존 테스트 기대값은 바꾸지 않았다(넓은 회귀에서 세액이 바뀐 기존 테스트 없음).

### 14.5 계획서 밖에서 함께 고친 것 · 실측으로 닫은 것

1. **감정가액·매매사례가액 복제(V-7 실측 중 발견)** — 계획서 V-7은 「T-7에 감정 행 추가」였다. 그 행을 수정 전에 돌리니 개산공제만이 아니라 **취득가액 자체가 카드마다 전액**이었다(감정 1.5억 600㎡: 카드 취득가액 합 300,000,000). 엔진 감정 분기가 `input.appraisalValue ?? input.acquisitionPrice`를 읽는데(`transfer-tax-helpers.ts:380`) route가 `appraisalValue`를 `{...base}`로 복제했기 때문이다. §2.1과 같은 종류의 누락이라 같은 함수에서 금액 필드로 나눴다(매매사례가액 `similarSalesValue`도 같은 이유로 — 매매사례는 첫째 자산만 고를 수 있어(`sidebar-bundled-engine-acq.anchor` GRID 「매매사례 — 첫째 자산만 가능」) 역방향 첫 자산 토지에서만 닿는다 · 실측은 하지 않았다). 수정 후 카드 합 150,000,000 · 개산공제 합 3,000,000. 감정의 결정세액 old→new는 재지 않았다.
2. **V-2 축 B(지분 1/2) × 분리 × 상속 — 실측(임시 probe, 지움)**: 600㎡ 상속 2010 ① 2억 × 지분 1/2 → 카드 50,000,000씩 · echo 자산 전체 100,000,000(④가 지분을 곱해 보냄) · 결정세액 155,726,667 = 같은 입력 매매 실가(지분 1/2) 155,726,667 = 분리 없는 300㎡ 상속 155,726,667. 1980 상속 + 토지등급(③ 채택) × 지분 1/2: 카드 9,271,800 + 9,271,799 = 18,543,599 · 개산공제 208,616 + 208,615 = 417,231(= 지분 축소 뒤 한 필지 공제액). 매매 환산 × 지분 1/2: 개산공제 1,500,000 × 2 = 3,000,000(= 2억 × 1/2 × 3%). 순서(지분 → 면적 몫)가 맞다.
3. **V-10 개산공제 echo base**: `estimatedStdPriceAtAcquisition`·`lumpBase` 소비처를 grep — 카드별 「개산공제 X = 취득시 기준시가 B × 3%」를 그리는 곳은 단건 산식(`DetailedStatementAcqExpenseFormulas.ts:46-48`·`:300-345`)과 이월과세·소유자 분리 산식뿐이고, 함께 양도 결과는 `isAggregate` 머리말을 쓴다. 브라우저(아래 4)에서 E1 명세서 필요경비 행은 자산별 금액만 있고 기준시가 × 3% 등식은 없었다 ⇒ base echo는 바꾸지 않았다.
4. **브라우저 확인**(Playwright 임시 spec — 지움 · `E2E_PORT=3102` · 워크트리 dev 서버 · 2/2 통과):
   - S1: ④ 본문 `companionAssets[0].inheritedAcquisition`은 자산 전체 값(600㎡ · 2억) 그대로, 본문에 `areaSplitShare` 없음(route만 싣는다). 응답 카드 `__appurtenant`·`__excess` 취득가액 100,000,000씩 · echo `areaSplit` 자산 전체 200,000,000 · 300㎡/600㎡ · 결정세액 121,060,000. 결과 화면 몫 줄 2개(한도 내·한도 초과)가 분수로 렌더됨.
   - E1: 카드 개산공제 3,000,000씩 · 결정세액 119,380,000 · 명세서 필요경비 합 6,000,000.
   - 두 결정세액이 mock 세율 값과 같았다(이 dev 서버의 실제 세율 출처는 확인하지 않았다 — V-5).
5. E2E spec: 계획서 §7·§12에 지정된 spec이 없어 저장소에 추가하지 않았다(위 4는 일회성 확인).

### 14.6 남은 한계

- **V-1** 배율 이내분·초과분 분리의 취득가액 안분을 직접 다룬 해석례 없음(면적 비율 — 서면4팀-3215 유추). 시가·감정 평가로 필지 안 가치 차이가 반영된 경우도 면적 비율로 나눈다.
- **V-3** 부담부증여 × 배율 분리(`burdenedGiftInfo` 복제 · `bgPreDeemed.stdAtDeemed` 자산 전체) — 이번에 실측하지 않았다. 별건.
- **V-5** 실제 DB 세율 세액 — 브라우저 결정세액이 mock 값과 같게 나와 세율 출처를 확인하지 못했다.
- **③ 채택 echo 1원**: echo `inheritedAcquisitionDetail.acquisitionPrice`는 floor(자산 전체 환산액 × 몫)이고, 세액에 쓰는 카드 환산액은 하류가 카드 양도가액으로 다시 계산한다. 두 값이 1원 다를 수 있다(S11·V-2 시료는 같았다). 합산 표시 echo는 환산 채택이면 `estimatedBase`(하류 값)를 읽으므로 신고서 칸은 하류 값이다.
- **명세서 자산별 필요경비 문구(확인 필요)**: 브라우저 E1에서 환산 카드의 자산별 필요경비가 「자산별 양도비 합계 = 3,000,000 (소득세법 §97 ① 3호)」로 적혔다 — 개산공제를 「양도비」로 부르는 문구다. 이 변경이 건드리지 않은 경로라 종전부터 같은지(master 화면) 재지 않았다. 별건 확인 필요.
- 다필지 부수토지 컴패니언은 ⑧이 막는다(`transfer-tax-validate-asset.ts:336`) — 분리 카드에 `parcels`가 복제되는 경로는 화면에서 닿지 않는다(코드 판독).
- 임시 파일: `__tests__/calc/zz-probe-v17-impl-v2.test.ts`(V-2) · `e2e/zz-probe-v17-split-inherited.spec.ts`(브라우저) — 둘 다 지웠다. 사본·로그는 저장소 밖 scratchpad `v17impl/`.

## 검토 반영(v1.1)

| # | 지적 | 재검증 | 처리 |
|---|---|---|---|
| 1 | 머리말·§1.7이 PR-A·#4735를 「열린 PR」로 적었다 | `git merge-base --is-ancestor` — 두 브랜치 모두 origin/master(`6c22bebcb`)의 조상. `git diff 802493714 origin/master`에서 이 경로에 닿는 변경은 `bundled-route.ts` +9(주 자산 pre-deemed `transferPrice`가 있을 때만 덮어씀)와 건물 술어 2파일뿐. 스냅숏 재실행으로 §1 수치 전부 같음 | **반영** — 머리말·§1.7을 「머지됨 · 기준 6c22bebcb」로 고치고 수치가 같은 이유와 실측을 적었다. 「어느 쪽이 먼저 머지돼도 충돌하지 않는다」 삭제 |
| 2 | Q-6이 사용자 기존 결정(전용 키 `lumpSumDeductionOwnershipRatio`, gb-carryover Q-2 (다))을 선택지로 올리지 않았고 1원 차이를 실측하지 않았다 | `gb-carryover-estimated-share-lump-deduction.plan.md:3`·`:53`·`:60` · `tax-utils.ts:200-201` · `transfer-tax-helpers.ts:363`·`:375`·`:389` 읽음. probe로 (a)·(c) 비교 — 결정세액은 모두 같고, E2에서 (c) 합이 1원 모자람, E3에서 카드 사이 1원 이동 | **반영** — Q-6에 (c)와 실측표·장단점을 넣었다. 추천은 (a) 유지(이유 명시), T-11 추가 |
| 3 | ⑦에 (나) 개산공제 echo base(자산 전체)가 거짓 등식이 될 수 있다는 점이 없다 | `DetailedStatementAcqExpenseFormulas.ts:34-49`·`:257-262`·`:338-341` · `transfer-tax-normal-return.ts:198` · `FilingFormTableAggregateHelpers.ts:83-84` 읽음. 카드별 산식 화면 전수는 못 찾음 | **반영(확인 필요)** — §5에 ⑦ (나) 행, V-10 추가 |
| 4 | 「자동 안분 fallback 금지」와의 관계가 적혀 있지 않다 | 루트 CLAUDE.md 규칙 문구 · `bundled-companion-split.ts:7-13` 헤더 읽음 | **반영** — §4 첫머리에 「정책 확인」 소절 |

- 덧붙여 해소: V-8(S9 (가)+(나) 바른 값) — v1.1 probe에서 119,380,000 실측.

