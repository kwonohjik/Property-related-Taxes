# 건물 기준시가 남은 결함 4건 수정 — V-2 · V-5 · V-6 · V-7(+V-8) · 계획서

- 버전: v1.3 (2026-12-24 — PR-4 V-6 구현 §6.8 · v1.2 PR-3 V-2 구현 §5.8 · v1.1 2026-12-23 PR-1 구현 §3.7)
- 출처: [building-std-land-only-other-paths.plan.md](building-std-land-only-other-paths.plan.md) §12 측정 · 사용자 지시 「4건 모두 수정 계획서 작성해」(「4건」 = 남은 확인 항목 1~4 — V-5·V-6·V-7·V-2. V-8은 V-7과 같은 경로라 함께 넣었다)
- 작성 방법: 항목별 초안(코드 확인 · 임시 probe 실측) → 항목별 적대적 검증(인용 줄·주장·수치 반박 시도, 정정 반영) → 네 계획 상호작용 점검. 에이전트 9개 · probe는 모두 실행 후 삭제.
- 상태: **사용자 결정 2026-12-23 「응 진행해」 — 네 PR 모두 추천안 (a)** (V-7/8 Q-2 a가 PR-2 Q-3 a 결정을 이월과세 환산에서 좁히는 것도 포함) · PR-1 구현 §3.7 · PR-2 구현 §4.8 · PR-3(V-2) 구현 §5.8(2026-12-24 · 커밋 전) · PR-4(V-6) 구현 §6.8(2026-12-24 · 커밋 전 · V-2 브랜치 위에 쌓음)
- 세액 영향: V-2 · V-5 · V-7은 ⑧을 통과한 채 세액이 달라진다(§12 · 각 절 실측). V-6 · V-8은 쓰이지 않는 칸을 요구하는 문제다(V-8은 지금 ⑧이 막아 계산이 막힌다).

## 사용자 결정 모음 (각 절의 원문이 정본 — 여기는 색인)

| PR | 결정 | 질문 | 추천 |
|---|---|---|---|
| PR-1 V-7·V-8 | Q-1 | V-7 수정 범위 — 이월과세 소유자 분리 블록의 취득시 건물 기준시가 칸 | a |
| PR-1 V-7·V-8 | Q-2 | V-8 방식 — 증여자 환산(일반) 건물 소유자 분리의 쓰이지 않는 건물분·합계 칸 | a |
| PR-1 V-7·V-8 | Q-3 | 이월과세 블록 취득시 기준시가 ≤ 토지분(건물 파트 취득가 0으로 조용히 계산, 265,410,000) | a |
| PR-2 V-5 | Q-1 | 안분 키 두 칸으로 넓힐 비매매 취득원인 범위 | (a) 상속·증여·이월과세·신축 모두(Q-2·Q-3 제외분 빼고) |
| PR-2 V-5 | Q-2 | 의제취득일(1985.1.1.) 전 상속·증여 건물 — ③ 환산 분모 칸이 같은 standardPriceAtTransfer를 총액으로 받는 경로 | (a) 이번 범위 제외 · 종전 위젯 유지 · 확인 필요 V-9 |
| PR-2 V-5 | Q-3 | 이월과세 C(증여자 분리)·증여자 신축 — ③ 카드(TransferStdPriceCard)가 이미 같은 양도시 부분 칸을 그리는 경로 | (a) 이번 범위 제외 · 확인 필요 V-10 |
| PR-2 V-5 | Q-4 | 옛 저장값(총액만 · 건물분 빈칸)의 비매매 건물 안분 키 | (a) ⑧이 건물분 칸을 지목해 막는다 |
| PR-3 V-2 | Q-1 | 일반건물 안분 키를 어떻게 받나 | (a) |
| PR-3 V-2 | Q-2 | 상가 안분 키 입력 방식 | (a) |
| PR-3 V-2 | Q-3 | 옛 저장값(키 ≠ gb·cb 합계) 처리 | (a) |
| PR-3 V-2 | Q-4 | 상가 부담부증여(같은 위젯으로 §159 분모를 받음)를 이번 PR에 넣나 | (a) |
| PR-4 V-6 | Q-1 | V-6 고치는 방식 — 소유자 분리 매매 환산 건물의 쓰이지 않는 양도시 총액 칸 | (a) |
| PR-4 V-6 | Q-2 | 옛 저장값(양도시 총액 ≠ 토지분 + 건물분) 처리 | (a) |
| PR-4 V-6 | Q-3 | 적용 범위 | (a) |
| PR-4 V-6 | Q-4 | 양도시 감정평가가액 basis(건물만 소유)에서는 토지분도 쓰이지 않는다 — 합계용 토지 ㎡당 공시지가를 요구할지 | (a) |

## 0. 요약 — 네 계획(V-2 · V-5 · V-6 · V-7/V-8)을 함께 놓고 본 점검 (2026-12-23)

**기준 커밋과 확인 방법**
- 작업 트리 HEAD는 `3c39842fc`이고 `99cf562eb`의 조상이다(`git merge-base --is-ancestor` 확인). 지금 `origin/master`는 `7419a24b7`이다.
- 네 계획이 고치거나 인용하는 파일을 HEAD → `origin/master`로 비교했다. 내용이 다른 파일은 3개뿐이다.
  - `AssetSectionAcquisition.tsx`
  - `lib/api/transfer-tax-schema-refines.ts`
  - `lib/calc/transfer-tax-validate-acquisition.ts` (master 690줄)
- 이 3개를 인용할 때는 V-6의 master 기준 줄 번호를 쓴다. V-2는 `AssetSectionAcquisition`의 줄 번호를 두 커밋 다 적었다.
- 나머지 공유 파일은 `99cf562eb` → `7419a24b7` 사이에도 바뀌지 않았다(15개 파일 `git diff --quiet`). 열린 PR #4676과도 파일이 겹치지 않는다.
- 술어 격자 probe `__tests__/calc/_probe-xv-matrix.test.ts`를 돌렸다. 자산 종류 3 × 일반/부담부증여 × 취득원인 5 × 소유 3 × 환산 여부를 넣었다. 실행 뒤 삭제했고 `git status`가 깨끗함을 확인했다.

**결론**

1. **술어끼리는 겹치지 않는다(실측).**
   - V-2(`general_building`·`commercial_building`), V-5(`building` · 매수 아님 · 양쪽 소유), V-6(`building` · 매수 · 소유자 분리 · 환산)이 동시에 참인 칸은 격자 전체에서 0이다.
   - V-7/8은 취득시 술어만 끈다. 꺼지는 칸은 `carryover_gift` 소유자 분리 · 환산 2칸뿐이다.
   - 그래서 고칠 때 서로의 동작을 덮어쓰지 않는다. 충돌은 **같은 함수와 같은 줄을 고치는 데서 나는 텍스트 충돌**뿐이다.
2. **어느 계획도 다루지 않는 경로가 있다(실측).** 일괄양도 안분 모드의 **건물(토지 제외) 소유자 분리**(building_only·land_only)다.
   - 취득원인 5종 모두 판매 블록이 종전 토지분 위젯(`ApportionedPriceBlock`, `CompanionSaleModeBlock.tsx:328-345`)으로 간다.
   - V-5는 양쪽 소유만 다루고, V-6은 안분 모드를 뺐다(V-6 Q-3).
   - 이 자산의 안분 키가 무엇이어야 하는지(물건 전체 가목 + 나목인지, 소유한 부분만인지)는 법령 본문을 확인하지 않았다. **확인 필요.**
3. **사용자 결정 15건(4 + 4 + 4 + 3)은 공통 확인 2건 + 개별 결정 10건 + 새 결정 1건으로 줄일 수 있다.** 아래 「항목 간 영향」 §C에 적었다.

## 1. 순서·묶음

### A. 권장 PR 순서

| 순서 | PR | 이유 |
|---|---|---|
| 1 | **V-7/V-8** (이월과세 건물 소유자 분리 — 계산기 기준일 · 쓰이지 않는 건물분 칸) | 취득시 쪽만 바꾼다(`buildingStdAcqTwoPartsApplies` `building-std-two-parts.ts:68-76`, `ownerSplitDonorTotalFromCarryover` `transfer-land-part-cause.ts:489-492`). 나머지 셋은 양도시 쪽이라 고치는 줄이 겹치지 않는다. 지금 ⑧이 쓰이지 않는 칸을 요구해 계산이 막힌다(V8-2: ⑧ 차단 ↔ ⑫ 200). 결정 3건도 다른 계획과 독립이다 |
| 2 | **V-5** (비매매 · 양쪽 소유 건물의 안분 키 두 칸) | 코드 변경이 가장 작다. 술어 1개를 추가하고 `buildingStdTransferTwoPartsApplies`에 ∨로 붙인다. ⑤·⑧은 따라온다. 세액 오류를 바로잡는다(실측 +2,625,000). V-2와 같은 줄(`CompanionSaleModeBlock.tsx:328`, `transfer-tax-validate-asset.ts:428`)을 고치므로 먼저 넣고 V-2가 그 위에 다시 맞춘다 |
| 3 | **V-2** (일반건물·상가 안분 키) | 새 컴포넌트(`DerivedSaleStdKey`), 새 ⑧ 헬퍼, `withBuildingStdTotals`에 GB·CB 갈래 추가로 범위가 가장 크다. 착수 전에 실측할 것이 남았다(V-a §164⑨, V-k 감면 기준시가). V-5 뒤에 두면 판매 블록 분기 순서(F-2·부담부증여 → V-5 → V-2)를 한 번에 정할 수 있다 |
| 4 | **V-6** (소유자 분리 매매 환산 — 쓰이지 않는 양도시 총액) | `withBuildingStdTotals` 시그니처를 바꾼다(`opts.transferTotalIsApportionKey`). 또 `engine-std-price-at-transfer.ts:60-62`를 헬퍼로 뽑는다. 이 줄은 V-2(V-k)·V-5(감면 기준시가 폴백)가 인용하는 곳이라, 둘의 실측이 끝난 뒤 옮겨야 인용이 흔들리지 않는다. 표본에서는 세액 영향이 없어(M-1·M-2) 급하지 않다. 다만 엔진 소비처 30여 곳을 재지 않아 「영향 없음」으로 단정할 수는 없다 |

### B. 한 PR로 묶어야 하는 것 (나누면 막다른 길이 생긴다)

| 묶음 | 따로 넣으면 |
|---|---|
| V-7/8의 `ownerSplitDonorTotalFromCarryover` 확장 + `buildingStdAcqTwoPartsApplies` 제외 조건 + `NonPurchaseSplitInputsBlock` 새 분기 | 앞의 것만 넣으면 ⑤ `:97` 분기가 안내만 그리고 건물분 칸이 사라진다. 그런데 V8-B(`buildingStdAcqPartsError` `:171-180`)는 그 칸을 계속 요구한다 → 화면에 없는 칸을 요구한다. 새 분기에 토지 칸(`np-land-std-acq`)이 빠지면 엔진이 읽는 ㎡당 값을 넣을 곳이 없다(V8-4·V8-5) |
| V-6의 ⑤ 읽기 전용 합계 + `withBuildingStdTotals` 기록 + ⑧ 「합과 다름」 | 기록 없이 ⑤만 읽기 전용으로 바꾸면 총액이 비어 ⑫ 400(M-5)으로 막힌다 |
| V-2의 판매 블록 분기 + GB·CB 기록 + `validate-asset.ts:432` 면제 | 분기만 넣으면 `:432`가 화면에 없는 `standardPriceAtTransfer`를 요구한다(G5 실측 메시지) |
| V-5의 술어 확장 + 의제취득일 전 제외 + 원시 플래그 제외 | 같은 술어 하나라 나눌 수 없다. 제외 조건이 빠지면 ③ 분모 총액을 `""`로 덮는다(V7) |

**한 PR로 묶을지 선택:** V-5 + V-2
- 판매 블록 분기와 `validate-asset` 안분 블록을 둘 다 고친다.
- 기준 시료도 같다. 두 계획 모두 토지 2020 매수 1억 · 계약 총액 10억 · 양도 2026-02-16 · 키 300M에서 결정세액 202,410,000이다.
- **권장은 따로 넣기**다. V-2에는 착수 전 실측(V-a·V-k)과 결정 4건이 남아 있다. V-5는 Q-1~Q-3만 정하면 착수할 수 있다.
- 두 계획의 사용자 결정이 한꺼번에 나오면 한 브랜치로 묶어 ship 1회로 줄이는 것도 가능하다(루트 CLAUDE.md 「작은 수정 여러 개는 한 브랜치에 모아 1회 ship」).
- 따로 가든 묶든 anchor 공통 시료(fixture)는 같이 쓴다.

### C. `withBuildingStdTotals` 최종 모양 — 네 PR이 모두 고치는 함수

지금 모양(`building-std-two-parts.ts:105-115`):
- `acq`·`transfer` 두 술어가 모두 거짓이면 `:109`에서 곧바로 패치를 돌려준다.
- 그다음 `ACQ_KEYS`(`:97`)·`TRANSFER_KEYS`(`:98`)가 패치에 있는지 본다.
- `transferArea`는 **두 키 목록에 다 있다.** 그래서 면적 패치 하나가 취득시·양도시 총액을 함께 다시 쓴다.

네 계획을 모두 넣은 뒤의 모양을 PR-1에서 미리 정해 두면, 뒤 PR이 다시 맞출 일이 줄어든다.

| 갈래 | 조건 | 계획 |
|---|---|---|
| 취득시 | 기존 술어(매수 양쪽 소유 ∨ 부담부증여 ∨ 소유자 분리) ∧ ¬(이월과세 환산 소유자 분리) | V-7/8 |
| 양도시 (건물) | F-2 ∨ 부담부증여 ∨ **V-5 새 술어** ∨ (**V-6 새 술어** ∧ ¬`opts.transferTotalIsApportionKey`) | V-5 · V-6 |
| 양도시 (GB·CB) | `derivedSaleStdKind` ∈ {gb, cb} | V-2 — 이 갈래는 `:109` 조기 반환 **앞**에 두어야 한다(지금은 건물이 아니면 그 줄에서 반환한다) |

- 주의: V-6의 `opts` 조건은 **V-6 갈래에만** 붙인다. ∨ 전체에 붙이면 PR-1(#4645)의 매수 건물 안분 키 기록이 꺼진다. PR-1 anchor `e2e/building-std-apportioned-two-parts.spec.ts` BA-1이 깨지는지로 확인할 수 있다.
- 파일 크기: 지금 180줄이다. V-2가 약 +60줄, V-6이 약 +30줄, V-5가 약 +20줄을 더해 300줄 미만으로 예상한다. 800줄 분리 트리거와는 거리가 멀다.

## 2. 항목 간 영향

### A. 같은 파일·술어를 고치는 곳 (충돌 표)

| 파일:줄 | V-2 | V-5 | V-6 | V-7/8 | 충돌 성격 |
|---|---|---|---|---|---|
| `lib/calc/building-std-two-parts.ts:57-60` `buildingStdTransferTwoPartsApplies` | — | ∨ 새 술어 | **넓히지 않음**(따로 새 술어) | — | 두 새 술어는 소유 조건이 겹치지 않는다(both ↔ ≠both). 격자 실측 동시 참 0 |
| 같은 파일 `:68-76` `buildingStdAcqTwoPartsApplies` | — | 바꾸지 않음 | 바꾸지 않음(소유자 분리 매매는 계속 참 — probe 패치 `{transferArea}` → `standardPriceAtAcq` 다시 씀) | 이월과세 환산 소유자 분리 제외 | V-7/8만 고친다 |
| 같은 파일 `:105-115` `withBuildingStdTotals` | GB·CB 갈래 | 양도시 술어 확장 | 시그니처 `opts` 추가 | 취득시 술어 축소 | **네 PR이 모두 고친다** → 위 「순서·묶음」 §C 모양을 따른다 |
| 같은 파일 `:147-156` `buildingStdTransferPartsError` | 쓰지 않음(새 헬퍼) | 범위가 함께 넓어진다 | 본문을 내부 함수로 빼서 같이 씀 | — | V-6이 본문을 옮기면 V-5 쪽 범위 확장과 텍스트 충돌. 동작 충돌은 없다 |
| `components/calc/transfer/CompanionSaleModeBlock.tsx:328` | 앞에 GB·CB 분기 | 주석만 | — | — | 분기 순서: F-2·부담부증여(건물) → V-2(GB·CB). 자산 종류가 겹치지 않아 순서는 동작에 영향이 없다 |
| `lib/calc/transfer-tax-validate-asset.ts:428-433` | GB·CB면 `:432` 대신 새 헬퍼 | 주석만 | — | — | 텍스트 충돌만 |
| `components/calc/transfer/CompanionAssetsSection.tsx:146` | 그대로 부름 | 그대로 | `opts` 인자 추가 | 그대로 | V-6 하나 |
| `lib/calc/engine-std-price-at-transfer.ts:58-65` | 인용(V-k) | 인용(감면 폴백) | `:60-62`를 `bundleTransferStdIsApportionKey`로 추출 | — | V-6을 마지막에 넣는 이유 |
| `components/calc/transfer/CompanionAcqStdPriceSection.tsx` | — | — | `:319-366` 분기 | `:99`를 읽기만(영향 없음 — V-7/8 코드 확인) | 충돌 없음 |
| `components/calc/transfer/CarryoverEstimationSection.tsx:147,160` | — | — | — | 건물 hint를 가목 + 나목으로 | 아래 §B-3과 상호작용 |
| `components/calc/transfer/BurdenedGiftTrancheBasisBlock.tsx:64` (`withBuildingStdTotals`의 다른 호출처) | 부담부증여 제외 | 부담부증여 제외 | `opts` 없음 → 기존 동작 | 부담부증여는 `nonPurchaseOwnerSplit`이 제외 | 영향 없음(격자에서 부담부증여 행은 V-2·V-5·V-6 모두 거짓) |

### B. 어느 계획도 다루지 않거나 계획끼리 어긋나는 경로

1. **안분 모드의 건물(토지 제외) 소유자 분리 — 모든 취득원인(실측)**
   - 격자 probe에서 `building` · 일반 양도 · {purchase, gift, inheritance, carryover_gift, newConstruction} × {building_only, land_only}는 판매 블록이 모두 종전 위젯(`OLD`)이다.
   - V-5는 양쪽 소유만, V-6은 안분 모드 제외(V-6 Q-3 a)라 둘 다 이 칸을 다루지 않는다.
   - 같은 자산의 ③ 취득 섹션에도 `StandardPriceInput`이 남는다(V-6 D-1 · 안분 모드 대조). 그래서 같은 필드를 두 곳에서 그릴 가능성이 있다(코드 판독 — **화면 실측 안 함**).
   - 안분 키 집계(`transfer-per-asset-summary-helpers.ts:150-156` · `transfer-tax-api-bundled.ts:62-67`)는 `selfOwns`를 보지 않는다(grep). 바른 키(물건 전체인지 소유한 부분만인지)는 부가령 §64①·영 §166⑥ 본문을 확인해야 한다. **확인 필요** → 새 항목 **V-11**로 둔다.
2. **비주(함께 양도 둘째 이후) 자산 — V-5 술어**
   - V-5 새 술어는 `effectiveCarryoverDonorSplit(a)`·`donorBuiltActive(a)`를 opts 없이 부른다.
   - 그런데 C는 비주 자산에서 꺼진다(`transfer-land-part-cause.ts:399` `if (opts?.isNonPrimary) return false`). 그래서 C 플래그가 남은 비주 이월과세 자산은 V-5 술어가 거짓이 되어 종전 위젯이 남는다.
   - V-5 Q-3이 「술어가 주/비주를 모른다」고 적었다. V-2·V-6 술어는 이 두 함수를 쓰지 않는다. **V-5 Q-3을 (a)로 정하면 함께 해결된다.**
3. **이월과세 · 양쪽 소유 · 환산(일반) 건물 — V-5 × V-7/8(코드 판독)**
   - 안분 모드에서 V-5가 판매 블록을 두 칸으로 바꾸면, 양도시 기준시가를 두 곳에서 받게 된다.
     - 안분 키 = `standardPriceAtTransfer`(가목 + 나목 합계)
     - 환산 분모 = `carryover.donorStandardPriceAtTransfer`(`engine-std-price-at-transfer.ts:50` · `CarryoverEstimationSection.tsx:157-167` 총액 칸 하나)
   - 둘이 맞는지 보는 검사가 없다. 이 이중 입력은 **지금도 있다**(종전 위젯 + 이월과세 블록). V-5가 새로 만드는 문제는 아니다.
   - V-7/8은 그 블록의 hint만 가목 + 나목으로 바꾸고, 근본 수정은 Q-2 (b) 별건으로 미뤘다.
   - → V-5 Q-3 · V-7/8 Q-2 (b)와 함께 「이월과세 건물 양도시 기준시가 단일화」 별건으로 묶는다. **확인 필요**(두 칸이 한 화면에 함께 보이는지 실측).
4. **비매매 소유자 분리의 양도시 총액 — V-6 × V-7/8**
   - V-6 새 술어는 `acquisitionCause === "purchase"`만 받는다.
   - 다음 경우에 양도시 총액을 「쓰이지 않는데 요구」하는지는 어느 계획도 재지 않았다.
     - 이월과세 환산 소유자 분리(V-7/8 §13.6 첫째 줄에서 「재지 않았다」고 명시)
     - D2·P4 B에서 `CompanionAcqPurchaseBlock`이 열리는 경로(`CompanionAcquisitionCauseSection.tsx:236` 조건 `purchase || d2On || buildingCarryoverOn` — V-6 §13.7)
   - **확인 필요.**
5. **판정 기준의 차이 — V-5 vs V-6 「같은 날 취득」(의도된 차이로 판정)**
   - V-5는 원시 플래그 `!hasSeperateLandAcquisitionDate`를 쓴다(D2·B를 거르려고).
   - V-6은 `!isSeparateAcquisition`을 쓴다. 소유자 분리를 고르면 플래그가 강제로 켜지기 때문이다(`CompanionAcquisitionCauseSection.tsx:309` — `v !== "both" ? true`).
   - 기존 취득시 소유자 분리 술어(`:74`)와 같은 선택이라 정합하다. 두 술어를 「통일」하지 말 것 — 통일하면 V-6 범위가 0이 되거나 V-5가 D2·B를 받게 된다.
6. **모드에 따른 기록 정책이 다르다 — V-2·V-5 vs V-6**
   - V-2·V-5는 모드와 상관없이 총액을 기록한다. 둘 다 단건·구분 기재에서 세액이 같다고 실측했다(V-2 N1 · V-5 V10은 예정).
   - V-6만 안분 모드에서 기록을 끈다. 안분 키를 바꾸면 세액이 바뀌기 때문이다(M-8).
   - 같은 함수 안에 두 정책이 공존하므로, 주석에 「V-6 갈래만 모드 게이트 — 소유자 분리 안분 키가 미정(V-11)이라서」를 적는다. V-11이 정해지면 게이트를 없앨 수 있다.
7. **부담부증여**
   - 세 양도시 계획 모두 부담부증여를 뺀다. 건물 양쪽 소유 부담부증여는 PR-3(#4655)이 이미 두 칸이다(격자 `curT=true`).
   - 남은 것은 V-2 Q-4(상가 부담부증여 §159 분모 · 세액 영향 미측정)뿐이다.
   - 격자에서 부담부증여 · 비매매 취득원인 · 소유자 분리 건물은 판매 블록이 `OLD`로 나왔다. 그 조합에 화면이 닿는지(`nonPurchaseOwnerSplit`이 부담부증여를 제외 — `transfer-land-part-cause.ts:175-182`)는 **확인 필요**.
8. **축 B 지분**
   - 안분 블록(`validate-asset.ts:406` `!axisBBundle`)에는 축 B가 들어오지 않는다.
   - 다만 `withBuildingStdTotals`는 축 B 지분 카드 패치에서도 돈다(`CompanionAssetsSection.tsx:146` → `applyCardPatchWithAxisBExpropriation`). 그래서 V-2(GB·CB 지분 병합 — V-g)와 V-5(양쪽 소유 증여·상속 지분)가 지분 카드의 `standardPriceAtTransfer`를 새로 쓰게 된다.
   - 축 B에서 그 값을 읽는 곳은 환산·분리 축·1990 전 토지뿐이다(`engine-std-price-at-transfer.ts` `companionGeneralStdAtTransferShown` 주석). 그 경로에 닿는지 **확인 필요** — V-2 V-g와 같은 probe로 함께 잰다.
9. **함께 양도 컴패니언 지분**
   - V-2는 실측했다(G6 — ④가 지분율을 곱한다).
   - V-5·V-6은 지분 시료가 없다. 키를 물건 전체 값으로 기록하는 것은 V-2와 같다(코드 판독). **확인 필요**(V-5 anchor에 지분 1/2 케이스 1건 추가 권장).
   - V-7/8 컴패니언은 수정안 아래(sim)만 쟀다(V-7/8 §13.6).
10. **§164⑨ 수용 특례 · 감면 기준시가 — 세 계획이 같은 미측정 항목**
    - §164⑨: V-2 V-a와 V-6 §13.7이 같은 값(`standardPricePerSqmAtTransfer`·`transferArea`·총액)을 미측정으로 남겼다.
    - 감면 기준시가: V-2 V-k, V-5 「감면 기준시가 폴백」, V-6 §13.7(`transfer-tax-reductions-calc.ts:260,505` 등)이 같다.
    - 감면이 있는 시료 1벌(건물 · 일반건물 · 상가 × 수용 / 감면)로 **한 번에** 재고 세 계획이 결과를 같이 쓴다. V-2 착수 전에 한다.
11. **다건(합산 계산)**
    - 네 계획 모두 다건 경로를 재지 않았다. 다건이 각 건의 폼을 같은 `updateAsset` · ⑧로 지나는지는 코드로 확인하지 않았다. **확인 필요.**

### C. 사용자 결정 — 중복 통합

| 새 번호 | 합치는 원래 Q | 내용 | 처리 |
|---|---|---|---|
| **공통-1** | V-2 Q-3 · V-5 Q-4(묻지 않음) · V-6 Q-2 | 옛 저장값(총액 ≠ 부분 합)은 ⑧이 부분 칸을 지목해 막는다 | 관례(F-2 Q-2 a · Q-4 a) — **한 번만 확인** |
| **공통-2** | V-2 Q-1 · V-6 Q-1 · V-5(묵시) | 합계는 읽기 전용, 같은 이벤트 안에서 파생 기록, ④⑥⑫⑬⑭·엔진은 무변경 | 관례 — **한 번만 확인**. V-2 Q-1 (b)(④·⑥·⑧ leaf로 키 직접 산출 · 옛 이력 자동 교정)만은 다른 선택지라 반대할 때만 다시 묻는다 |
| **새 Q-X** | V-6 Q-3 (c) + V-5 범위 밖 | 안분 모드 소유자 분리 건물의 안분 키(V-11) | 법령 확인 전에는 결정 불가 — 이번 네 PR에서는 빼고 별건 |
| 이월과세 묶음 | V-5 Q-3 · V-7/8 Q-2 (b) · §B-3 | 이월과세 건물의 양도시 기준시가 입력 단일화(C · 증여자 신축 · 양쪽 소유 환산) | V-5 Q-3을 (b) 「다음 PR」로 정하면 V-7/8 Q-2 (b)와 같은 별건으로 묶는다. ⚠️ V-7/8 Q-2 (a)는 PR-2 Q-3 a(소유자 분리 건물 = 두 칸, 취득원인 무관)를 **좁히는 결정**이라 명시적으로 확인받는다 |
| 독립 결정 | V-2 Q-2 · Q-4 · V-5 Q-1 · Q-2 · V-6 Q-3 · Q-4 · V-7/8 Q-1 · Q-3 | 각 계획 그대로 | 8건 |

정리하면 15건이 **공통 확인 2 + 독립 결정 8 + 이월과세 묶음 2(V-5 Q-3 · V-7/8 Q-2) + 새 Q-X 1**로 바뀐다. 실제로 사용자가 고를 것은 11건이고, 새 Q-X는 법령을 확인한 뒤에 묻는다.

### D. 계획별 보충 (각 항목 절 「확인 필요」에 추가할 것)

- **V-2**: §B-8 축 B 지분 카드 기록 · §B-10 공통 감면 / 수용 시료 · 판매 블록 분기를 V-5 뒤에 넣는 순서.
- **V-5**: §B-2 비주 C 잔재 · §B-3 이월과세 양쪽 소유 환산의 이중 입력 · §B-9 지분 1/2 케이스 · `withBuildingStdTotals` ∨ 순서(V-6 `opts` 갈래와 분리).
- **V-6**: §B-1 안분 모드 소유자 분리(V-11)로 이관 · §B-4 비매매 소유자 분리 양도시 총액 · `opts` 조건이 V-6 갈래에만 붙는지 확인하는 BA-1 회귀 anchor.
- **V-7/V-8**: §B-3 hint 변경이 양쪽 소유 건물에도 걸린다(`asset.assetKind === "building"` 조건만). V-5와 함께 실측한다.

## 3. PR-1 · V-7·V-8 이월과세(`carryover_gift`) 소유자 분리 — 계산기 기준일 · 쓰이지 않는 건물분 칸 · 계획서 초안 (적대적 검증 반영)

- 측정 기준: 작업 트리 HEAD 3c39842fc(임무 문구의 99cf562eb와 다르다).
- 임시 probe는 모두 실행 뒤 삭제했다.
  - 초안: `_probe-v78-route` · `_probe-v78-sim` · `_probe-v78-prefill`
  - 검증: `__tests__/api/_probe-v7x-route.test.ts` · `__tests__/api/_probe-v7x-sim.test.ts` · `__tests__/calc/_probe-v7x-prefill.test.tsx`
  - 세율은 `makeMockRates`이고, 소스는 고치지 않았다.
- 시료: `transfer.route.carryover-estimated-owner-split.anchor.test.ts`의 `CARRY`에 `assetKind: "building"`, `selfOwns: "building_only"`를 넣었다.
  - 증여자 2015-06-01 취득 · 증여 등기 2023-03-01 · 양도 2025-06-30.
  - 토지 ㎡당 2,400,000 × 100㎡ = 토지분 240M.
  - 이월과세 블록: 증여자 취득 당시 기준시가 300M · 양도시 14억 · 증여일 평가액 9억.
  - ⚠️ `CARRY`는 `acquisitionDate: "2023-03-01"`(증여일)을 직접 넣는다. 실제 화면은 이 칸을 그리지 않는다(13.1-② 참조).
- 법령(KoreanLaw MCP로 본문 확인 — 공포 2025.12.23., 시행 2026.7.1.):
  - 「소득세법」 §97의2①1호: 취득가액은 배우자·직계존비속이 「해당 자산을 취득할 당시」의 §97①1호 금액이다.
  - 같은 조 ②3호: ①을 적용한 결정세액이 적용하지 않은 결정세액보다 적으면 ①을 적용하지 않는다. 엔진이 두 시나리오 중 큰 쪽을 내는 근거다.
  - §99①1호 가목(토지 = 개별공시지가) · 나목(건물 = 국세청장이 산정·고시하는 가액).

### 3.1 실측

| # | 경로 | 입력 | ⑧ | ⑫ | 산출세액 |
|---|---|---|---|---|---|
| V7-a | 건물, 증여자 실가(3억) | 건물분 245,100,000 (합계 485.1M) | 통과 | 200 | 154,955,361 |
| V7-b | 같음 | 건물분 271,500,000 (합계 511.5M) | 통과 | 200 | 152,503,988 (**−2,451,373**, §12와 같다) |
| V7-H | 주택, 증여자 실가 | 나목 360M → 200M | 통과 | 200 | 145,860,000 → 159,823,636 |
| V7-HE | 주택, 증여자 환산(일반) | 나목 360M → 200M | 통과 | 200 | 152,360,571 → 164,748,312 |
| V8-1 | 건물, 증여자 환산(일반) | 소유자 분리 칸: 건물분 100M, 합계 340M (245.1M/485.1M도 같다) | 통과 | 200 | 189,810,000 |
| V8-2 | 같음 | 건물분·합계 모두 빈칸 | **차단**(`buildingStandardPriceAtAcq`) | **200** | 189,810,000 |
| V8-2L | 같음, **토지만** | 건물분·합계 빈칸 | **차단**(`buildingStandardPriceAtAcq`) | **200** | 60,304,057 |
| V8-3 | 같음 | 이월과세 블록 300M → 200M | — | 200 | 265,410,000 (시나리오 B · 토지 파트 900,000,000 · 건물 파트 **0**) |
| V8-4 | 같음 | ㎡당 2.4M → 1.2M (토지분 120M) | 통과 | 200 | 152,360,571 (**토지 칸은 쓰인다**) |
| V8-5 | 같음 | ㎡당 빈칸 | 차단(`standardPricePerSqmAtAcq`) | 400(`standardPricePerSqmAtAcquisition`) | — |
| V8-6 | 같음 | 이월과세 블록 빈칸 | 차단(`carryover.donorStandardPriceAtAcquisition`) | 400(`standardPriceAtAcquisition`) | — |

- ① V8-1·V8-2의 ④ 본문에서 `standardPriceAtAcquisition`은 입력과 무관하게 300,000,000(이월과세 블록 값)이다. `buildingStandardPriceAtAcquisition`은 실리지 않는다.
  - 결과 splitDetail은 토지 720M · 건물 180M(= 9억 × 240 : 60), `acqMode` actual이다. 시나리오 B가 선택됐다(§97의2②3호).
  - V8-4는 `acqMode` estimated(시나리오 A)다.
- ② 계산기 prefill(렌더 probe — `BuildingStdPriceModalButton`·`LandPriceLookupField`를 mock해 props를 기록):
  - 토지 칸 `referenceDate`는 **2015-06-01**(증여자 취득일)이다.
  - 「취득시 건물 기준시가 계산」 `prefill.acquisitionDate`는 **`asset.acquisitionDate` 그대로**다. 증여일이 아니다.
    - 이월과세(일반건물 제외)에서는 이 칸이 화면에 없다. `transfer-tax-validate-asset.ts:229`의 「칸 없는 `acquisitionDate` 잔재」가 그 뜻이다.
    - API는 `carryoverAcquisitionDateFallback`(`transfer-tax-api-carryover.ts:190-197`)으로 `giftRegistryDate`를 쓴다.
  - 그래서 prefill 날짜는 다음 둘 중 하나다.
    - 새 자산(`makeDefaultAsset` 기본 `""`)이면 빈 값이다. 모달 연도가 들어가지 않는다.
    - 다른 취득원인에서 넣은 날짜가 남아 있으면 그 날짜다. probe에서 잔재 2019-01-01을 넣으면 그대로 나온다.
  - `acqLandPricePerSqm`(2,400,000 — 2015 기준 토지 값)은 bundled·proportional에서 날짜와 무관하게 넘긴다(`AcqBuildingStdField.tsx:88-89`). 잔재 날짜가 있으면 모달 연도와 공시지가 연도가 어긋난다.
  - 건물·주택(proportional)이 같다.
- ③ V7-a/V7-b의 2023 값은 「사용자가 모달에서 증여일을 기준으로 산정해 넣은 경우」다. 계산기가 증여자 취득일을 주지 않는다는 결함 자체는 유지된다.

### 3.2 원인 (층별)

| 층 | 위치 | 내용 |
|---|---|---|
| ⑤ V-7 | `NonPurchaseSplitInputsBlock.tsx:69-70` | `donorBasis`면 `acqStdRefDate = carryover.donorAcquisitionDate`다. 그런데 이 날짜는 토지 칸(`:112`·`:177`)에만 넘긴다. |
| ⑤ V-7 | 같은 파일 `:118`(bundled, 건물) · `:189-194`(proportional, 주택) | `AcqBuildingStdField`에는 `asset`만 넘긴다. 기준일을 받는 prop이 없다. |
| ⑤ V-7 | `AcqBuildingStdField.tsx:82` | `prefill.acquisitionDate: asset.acquisitionDate`다. 이월과세 자산에서 이 값은 화면에 없는 잔재(기본 빈 값)다. |
| ⑤ V-7 | `components/calc/building-std-price/BuildingStdPriceModalButton.tsx:141` · `:167-172` · `:271-272` | prefill 날짜가 있을 때만 `acquisitionYear`를 만든다. 호출부 prefill이 저장된 스냅샷보다 우선한다. 잔재 날짜가 있으면, 사용자가 모달에서 연도를 고쳐도 다시 열 때 그 잔재 연도로 돌아간다(코드 읽기 — 재열기는 실측하지 않음). 빈 값이면 연도를 주지 않아 사용자가 매번 직접 고른다. |
| ⑤ V-7 | `AcqBuildingStdField.tsx:49` · `:54`(proportional) · `:56`(bundled) | 라벨·hint가 「취득시」「취득일 직전 고시분」이다. 옆 토지 칸은 「증여자 취득 당시 토지 공시지가」라서 문구가 어긋난다. |
| ④ V-8 | `transfer-tax-api.ts:422-425` · `transfer-tax-api-carryover.ts:119-128` | 일반 환산이면 `standardPriceAtAcquisition`을 이월과세 블록 값으로 덮는다. 소유자 분리 칸의 합계는 버려진다. |
| ④ V-8 | `transfer-tax-api-split.ts:273-275` | 건물분은 별개 취득·주택·배율초과일 때만 싣는다. 비주택 비별개 소유자 분리에서는 싣지 않는다. |
| 엔진 V-8 | `lib/tax-engine/transfer-tax-split-acq-price.ts:116-119` → `lib/calc/transfer-tax-split-acq-mode.ts:368-371` | 건물분 = 이월과세 블록 총액 − 토지분(㎡당 × 면적)이고, `Math.max(…, 0)`이다. 그래서 소유자 분리 칸의 **토지 ㎡당 값은 쓰이고**, 건물분·합계는 쓰이지 않는다. |
| ⑧ V-8 | `transfer-tax-validate-split.ts:215-217`·`:227` | `ownerSplitDonorTotalFromCarryover`(`transfer-land-part-cause.ts:489-492`)는 `assetKind === "housing"`일 때만 참이다. 건물은 V8-B `buildingStdAcqPartsError`(`building-std-two-parts.ts:171-180`)가 건물분 빈칸을 막는다. ⑫(`lib/api/transfer-tax-schema-required-refines-2a.ts:383-388`)는 건물분을 요구하지 않는다(V8-2·V8-2L: ⑧ 차단 ↔ ⑫ 200). |
| ⑤ V-8 | `CarryoverEstimationSection.tsx:144-155`(`:147`) · `:157-167`(`:160`) | 이월과세 블록 hint가 「공동주택가격 또는 개별주택가격」이다. 건물(토지 제외)이 넣어야 할 값(가목 + 나목 합계)을 안내하지 않는다. V8-3처럼 토지분 이하를 넣으면 건물 파트 취득가가 조용히 0이 된다. |

### 3.3 수정안 (PR 1개 · 엔진·④·⑫⑬⑭ 변경 없음)

| 파일 | 변경 |
|---|---|
| `components/calc/transfer/AcqBuildingStdField.tsx` | 선택 prop `acqRefDate?: string`(기본 `asset.acquisitionDate`)을 둔다. `prefill.acquisitionDate`가 이 값을 쓴다. Q-1 a면 `donorBasis?: boolean`도 두어 라벨을 「증여자 취득 당시 건물 기준시가」로, hint(`:54`·`:56`)를 「증여자 취득일 직전 고시분」으로 바꾼다. 다른 호출부 **7곳**(`HousingExcessSplitCard:171` · `LandBuildingSplitSection:220` · `CompanionAcqStdPriceSection:227·294` · `BurdenedGiftTrancheBasisBlock:101` · `SelfBuiltHousingShareBlock:115` · `AssetSectionTransfer:298`)은 prop을 넘기지 않으므로 동작이 그대로다. |
| `components/calc/transfer/NonPurchaseSplitInputsBlock.tsx` | `:118`·`:189`에 `acqRefDate={acqStdRefDate}`(Q-1 a면 `donorBasis`도)를 넘긴다. 건물 + `donorTotalFromCarryover`이면 새 분기를 그린다: 토지 칸(`LandPriceLookupField`, `np-land-std-acq` — 엔진이 읽는다) + 안내(새 testid `owner-split-donor-total-note-building`). 건물분 칸·합계는 그리지 않는다. 주택 분기는 그대로 둔다. ⚠️ 지금 `:97`의 `donorTotalFromCarryover` 분기는 안내만 그린다. 건물은 `:168-169` 조건(건물 = `building_non_residential`) 때문에 아래 토지 칸 블록도 뜨지 않는다. 그래서 새 분기에 토지 칸을 꼭 넣어야 한다. |
| `lib/calc/transfer-land-part-cause.ts` | `ownerSplitDonorTotalFromCarryover`에서 `assetKind === "housing"` 조건을 빼고, JSDoc 「비주택 건물은 … 그대로 둔다」 문장을 고친다. `ownerSplitDonorEstimated`가 이미 `nonPurchaseOwnerSplit`(`:175-182` — `isLandBuildingSplitable` = 주택·건물, 겸용·부담부증여·토지 원인 혼합 제외)을 요구하므로 대상은 주택과 건물(토지 제외)이다. 소비처는 ⑤(`NonPurchaseSplitInputsBlock:72`)와 ⑧(`validate-split:215`) 두 곳뿐이다(grep). |
| `lib/calc/building-std-two-parts.ts` | `buildingStdAcqTwoPartsApplies`의 소유자 분리 갈래(`:70-75`)에 `!ownerSplitDonorTotalFromCarryover(asset)`를 더한다. 그러면 ⑤ 두 칸, V8-B, `withBuildingStdTotals`의 취득시 합계 기록이 같은 술어로 꺼진다. 남은 옛 합계는 ④가 덮어 쓰이지 않는다(V8-1 본문). 다른 소비처 `CompanionAcqStdPriceSection.tsx:99` · `transfer-tax-validate-bg.ts:593·602`는 매매·D2·부담부증여 경로다. 새 조건이 요구하는 `nonPurchaseOwnerSplit`이 이 경로들에서 거짓이므로 영향이 없다(코드 확인). import 방향: `transfer-land-part-cause.ts`는 `building-std-two-parts`를 import하지 않아 순환이 없다. |
| `lib/calc/transfer-tax-validate-split.ts` | 위 두 술어 변경만으로 V8 `hasTotal`(`:217`)·V8-B(`:227`)가 맞춰진다. Q-3 a를 고르면, 건물 + `donorTotal`이고 이월과세 블록 총액 ≤ 토지분일 때 `carryover.donorStandardPriceAtAcquisition`을 지목해 막는 검사를 더한다(⑧ 전용 — 의도된 ⑧/⑫ 비대칭). |
| `components/calc/transfer/CarryoverEstimationSection.tsx` | `asset.assetKind === "building"`이면 `:147`·`:160` hint를 바꾼다: 「증여자 취득일(양도일) 기준 토지분(㎡당 개별공시지가 × 토지 면적 — 소득세법 §99①1호 가목) + 건물분(국세청 건물 기준시가 — 같은 호 나목) 합계」. 건물 파트(`part="building"`)는 일반건물 전용이라 이 조건에 걸리지 않는다. 다른 자산 종류는 그대로 둔다. |

- 14 동기화 지점 중 닿는 곳은 ⑤(입력 칸 3개 파일)와 ⑧(validate-split, 술어 2개)뿐이다.
  - 합계 기록 `withBuildingStdTotals`는 ⑤·⑧과 같은 술어를 쓴다.
  - ①②③④⑥⑦⑨~⑭와 엔진은 바꾸지 않는다. 새 필드가 없고, ④가 이미 이월과세 블록 값을 싣는다.
- 수정안을 probe로 미리 확인했다(`_probe-v7x-sim` — vi.mock으로 술어 두 개와 `buildingStdAcqPartsError`를 바꿔 끼움).
  - 건물만, 건물분·합계 빈칸 → ⑧ 0건 · ⑫ 200 · 189,810,000(종전과 같다).
  - 토지만, 같은 입력 → ⑧ 0건 · 200 · 60,304,057.
  - ㎡당 빈칸 → ⑧ `standardPricePerSqmAtAcq` ⇔ ⑫ 400(그대로).
  - V8-6(블록 빈칸) → ⑧ ⇔ ⑫ 400(그대로).
  - 증여자 실가 대조군(V7-a/b) → 같은 세액. 실가는 `ownerSplitDonorEstimated`가 거짓이라 V8-B가 유지된다(술어 코드 확인).
  - 주택 환산(V7-HE) → 152,360,571(종전과 같다).
  - 컴패니언(둘째 자산 건물 · 환산 · 건물분·합계 빈칸) → ⑧ 0건 · 200. 둘째 자산 body의 `standardPriceAtAcquisition`은 300M(블록 값 — `transfer-tax-api-companion-payload.ts:597-604`)이다.
- 파일 크기: 수정 대상 중 가장 큰 것은 `transfer-tax-validate-split.ts` 556줄이다. 나머지는 ≤514줄이다(`CarryoverEstimationSection` 241 · `NonPurchaseSplitInputsBlock` 231).

### 3.4 사용자 결정

- **Q-1 V-7 고치는 범위**
  - (a) **추천**: 계산기 기준일(증여자 취득일)과 건물 칸 라벨·hint(「증여자 취득 당시」)를 함께 고친다. 대상은 건물 bundled와 주택 proportional 둘 다다.
    - 같은 블록의 토지 칸·합계 라벨이 이미 「증여자 취득 당시」다.
    - 지금은 계산기가 화면에 없는 잔재 날짜(기본 빈 값)를 받는다. 주택도 같은 칸이 세액을 바꾼다(V7-H·V7-HE).
  - (b) 계산기 기준일만 고친다.
  - (c) 건물만 고친다(주택 proportional 제외).
- **Q-2 V-8 방식**
  - ⚠️ 이 결정은 PR-2의 사용자 결정 Q-3 a(소유자 분리 건물 = 두 칸 + 읽기 전용 합계, 취득원인 무관)에 「이월과세 환산」 예외를 두는 것이다. 재제안이 아니라 새로 측정한 V-8에 따른 범위 조정이다. 그래도 종전 결정을 좁히므로 명시적으로 확인받는다.
  - (a) **추천**: 주택 패턴을 재사용한다. 건물분·합계를 숨기고, 토지 칸과 안내를 남기고, 이월과세 블록 hint를 가목 + 나목으로 바꾼다.
    - 이유: 엔진·④가 이미 그렇게 읽는다. 같은 값을 두 번 받지 않는다.
    - 단점: 그 경로에서 건물 기준시가 계산기 버튼이 사라진다. 이월과세 블록은 총액 칸 하나다.
  - (b) 이월과세 블록 안에 건물용 두 칸(토지 조회 + 건물 계산기 + 읽기 전용 합계 → `carryover.donorStandardPriceAtAcquisition`)을 둔다.
    - 소유자 같음(both) 건물까지 고칠 수 있다.
    - 하위 객체에 파생 기록을 해야 하고 범위가 커서 별도 PR이다.
  - (c) ⑧ V8-B만 풀고 칸은 남긴다. 「계산에 쓰이지 않음」 표시를 단다. 같은 의미의 칸 두 개가 남는다.
- **Q-3 이월과세 블록 총액 ≤ 토지분(V8-3 — 건물 파트 취득가 0, 265,410,000)**
  - (a) **추천**: ⑧이 이월과세 블록 칸을 지목해 막는다(⑧ 전용 · Q-4 a와 같은 관례).
    - 이유: 건물(토지 제외)의 총액은 정의상 가목 + 나목이다. 나목이 0인 존재 건물은 없다.
    - 지금은 시나리오 B에서도 9억 전액이 토지 파트로 간다.
  - (b) 안내만 한다(차단 없음).
  - (c) 현행대로 둔다.

### 3.5 검증 계획

1. anchor `__tests__/api/transfer.route.carryover-building-owner-split-std.anchor.test.ts`(시료는 위 `CARRY` 건물):
   - C1 건물만, 건물분·합계 빈칸 → ⑧ [] · 200 · 189,810,000. **수정 전 ⑧ `buildingStandardPriceAtAcq`로 실패.**
   - C2 토지만, 같은 입력 → [] · 200 · 60,304,057. **수정 전 실패.**
   - C3 ㎡당 빈칸 → ⑧ `standardPricePerSqmAtAcq` ⇔ ⑫ 400(전후 같다).
   - C4 (Q-3 a) 블록 200M < 토지분 240M → ⑧ `carryover.donorStandardPriceAtAcquisition`. **수정 전 통과(265,410,000).**
   - C5 증여자 실가 + 건물분 빈칸 → ⑧ 그대로 차단(대조).
   - C6 주택 환산 → 종전 152,360,571(대조).
2. DOM anchor `__tests__/components/carryover-building-owner-split-std.anchor.test.tsx`(모달 mock으로 props 포착). 시료의 `acquisitionDate`는 **빈 값(기본)**과 **잔재 날짜** 둘 다로 둔다.
   - D1 건물 실가 → `prefill.acquisitionDate` = 2015-06-01. **수정 전에는 `asset.acquisitionDate` 그대로(빈 값 / 잔재).**
   - D2 주택 실가·환산 proportional → 같은 결과.
   - D3 건물 환산 → `bundled-building-std-acq`·`np-std-total-acq` 0개, `np-land-std-acq`와 새 안내는 있음.
   - D4 다른 호출부(`LandBuildingSplitSection` separate · 상속 비매매) → 종전 날짜.
   - D5 Q-1 a 라벨.
3. 뮤테이션(원복 필수):
   - 술어의 종류 확장 끔 → C1·C2·D3.
   - `buildingStdAcqTwoPartsApplies` 제외 조건 끔(⑤ 분기만 남김) → C1.
   - `acqRefDate` 전달 끔 → D1·D2.
   - Q-3 검사 끔 → C4.
4. E2E 1건 `e2e/carryover-building-owner-split-std.spec.ts`: 이월과세 · 건물만 · 일반 환산 시드 → 건물분 칸이 없고 토지 칸·안내가 보인다 → 계산 성공 → Network body `standardPriceAtAcquisition` = 블록 값.
5. 기존 시료 영향:
   - `transfer.route.carryover-estimated-owner-split.anchor.test.ts` 「비주택 건물」 사례(합계 600M · 건물분 360M)를 sim probe로 확인했다. 수정 뒤에도 ⑧ `[buildingStandardPriceAtTransfer]` · ⑫ 400 · zod `[buildingStandardPriceAtTransfer]`로 **단언이 그대로다**.
     - 참고: 건물분·합계까지 비우면 ⑧ 지목 칸이 `buildingStandardPriceAtAcq` → `buildingStandardPriceAtTransfer`로 바뀌어 ⑫ 키와 같아진다.
   - `carryover-validate-parity.anchor.test.ts` H-5 격자는 `CARRYOVER_DEFAULTS`(`useEstimatedAcquisition: false`) + 증여자 실가 200M 시료라 대상 밖이다(코드 확인).
   - `carryover-owner-split-std-label.test.tsx`는 주택 시료다.
   - 전체 확인은 구현 뒤 `npx vitest run __tests__/calc __tests__/components __tests__/api`와 이월과세·소유자 분리 E2E spec으로 한다.

### 3.6 확인 필요

- 컴패니언(함께 양도 둘째 이후) 건물 + 이월과세 환산 소유자 분리의 **현행** ⑧/⑫ 상태. 수정안 아래(sim)만 쟀다(⑧ 0건 · 200 · 블록 값 전송).
- 양도시 쪽: 이월과세 환산이면 `standardPriceAtTransfer`도 블록 값으로 덮인다. 소유자 분리 양도시 파트 칸(`split-sale-std-card`)은 환산 분모로 쓰인다(기존 anchor). 양도시 합계 칸에도 V-6처럼 쓰이지 않는 요구가 있는지는 재지 않았다.
- 「양도시 건물 기준시가 계산」 모달의 prefill `acquisitionDate`도 `asset.acquisitionDate` 잔재다(렌더 probe — 기본 빈 값). 양도시 단일 시점 모드가 이 날짜를 쓰는지는 확인하지 않았다.
- 다른 `AcqBuildingStdField` 호출부 중 이월과세 자산이 닿을 수 있는 곳에도 같은 잔재 날짜 문제가 있는지는 확인하지 않았다. 대상은 `HousingExcessSplitCard`, 그리고 P3 A 건물 이월과세가 `CompanionAcqPurchaseBlock`을 여는 경로(`CompanionAcquisitionCauseSection.tsx:237`)다.
- 이미 계산기로 저장된 건물분 값은 어느 날짜 기준인지 정보가 없어 ⑧로 가려낼 수 없다. 남는 한계다.
- 소유자 같음(both) 건물 이월과세 환산도 이월과세 블록 총액 하나만 받는다. 토지분만 넣을 위험은 hint로만 줄어든다. 근본 수정은 Q-2 (b) 별건이다.
- V-7 수치는 위치 공시지가를 두 해에 같게 둔 단순화다(§12 주의와 같다).
- 「잔재 날짜가 있으면 모달을 다시 열 때 그 연도로 돌아간다」는 코드 읽기 결과다. 재열기 실측은 하지 않았다.

### 3.7 구현 (2026-12-23)

| 파일 | 변경 |
|---|---|
| `lib/calc/transfer-land-part-cause.ts` | `ownerSplitDonorTotalFromCarryover` — `assetKind === "housing"` 조건 삭제(대상 종류는 `nonPurchaseOwnerSplit`이 주택·건물로 이미 거른다) |
| `lib/calc/building-std-two-parts.ts` | `buildingStdAcqTwoPartsApplies` 소유자 분리 갈래에 `!ownerSplitDonorTotalFromCarryover(asset)` — ⑤ 두 칸 · ⑧ V8-B · 합계 기록이 함께 꺼진다 |
| `lib/calc/transfer-tax-validate-split.ts` | V8-C(Q-3 a): 이월과세 환산 건물 소유자 분리에서 블록 총액 ≤ 토지분(`buildingAcqLandStd` — ⑤와 같은 면적 술어)이면 `carryover.donorStandardPriceAtAcquisition` 지목 |
| `components/calc/transfer/NonPurchaseSplitInputsBlock.tsx` | 이월과세 환산 건물: 안내(`owner-split-donor-total-note-building`) + 토지 칸(`np-land-std-acq` — 엔진이 읽는다)만. 실가 두 칸·주택 비례 칸의 계산기에 `acqRefDate`(증여자 취득일)·`donorBasis` |
| `components/calc/transfer/AcqBuildingStdField.tsx` | 선택 prop `acqRefDate`(계산기 prefill 취득일 · 기본 `asset.acquisitionDate`) · `donorBasis`(라벨 「증여자 취득 당시 건물 기준시가」 · hint에 소득세법 §97의2①1호). 다른 호출부는 prop을 넘기지 않아 그대로 |
| `components/calc/transfer/CarryoverEstimationSection.tsx` | 건물(토지 제외) 자산(파트 아님)이면 취득시·양도시 hint를 「토지분(가목) + 건물분(나목) 합계」로 |

검증:
- route anchor `__tests__/api/transfer.route.carryover-building-owner-split-std.anchor.test.ts` 9건 — C1 건물만 189,810,000 · C2 토지만 60,304,057 · C3 ㎡당 빈칸 ⑧⇔⑫ 400 · C4 블록 2억·2.4억(경계) 차단 + 240,000,001 통과 · C5 실가 대조 · C6 주택 152,360,571 · C6b 주택 블록 2억 정상 169,393,714 · C7·C8 컴패니언(둘째 자산 본문 취득시 기준시가 = 블록 300M · 블록 2억 차단).
- DOM anchor `__tests__/components/carryover-building-owner-split-std.anchor.test.tsx` 5건 — D1 건물 실가 계산기 기준일 2015-06-01(빈 값·잔재 날짜 모두) · D2 주택 실가·환산 · D3 건물 환산 칸 · D4 증여 대조 · D5 라벨·블록 hint.
- 수정 전 7건 실패(대조 4건은 전후 통과). 뮤테이션 6건 catch: 술어 주택 한정 · 제외 조건 끔 · 기준일 전달 끔 · V8-C 끔 · `<=`→`<`(경계) · V8-C 종류 조건 제거(주택 오차단).
- E2E `e2e/carryover-building-owner-split-std.spec.ts` CBO-1(칸 없음 · 토지 칸·안내 · 계산 200 · 본문 취득시 기준시가 300,000,000).
- 적대적 검토 workflow(술어 파급 · ⑧↔⑫ · 화면 · 테스트 구별력 — 6 에이전트): 코드 결함 0 · 테스트 공백 3건(경계·주택 대조·컴패니언) → 위 C4·C6b·C7·C8로 보강.

### 3.8 별건 (검토 중 발견 · 이번 PR 전부터 있던 결함)

- **다건(연간 합산) × 이월과세 일반 환산 — ⑧ 통과 · ⑫ 400**: 다건 ④(`lib/calc/multi-transfer-property-payload.ts:313-318`)는 단건(`transfer-tax-api.ts:417·424-425`)·컴패니언(`transfer-tax-api-companion-payload.ts:597-604`)과 달리 `carryover.donorStandardPrice*` 덮어쓰기를 하지 않아 `properties.0.standardPriceAtAcquisition/Transfer` 「이월과세 환산취득가액은 … 기준시가가 필요합니다」(`lib/api/transfer-tax-schema-required-refines.ts:344-349`)로 400. 소유자 분리가 아닌 주택에서도 재현(probe · 삭제). 이번 diff는 다건 파일을 건드리지 않는다.

## 4. PR-2 · V-5 — 일괄양도 안분 · 비매매 건물(토지 제외)의 안분 키(양도시 기준시가)를 두 칸으로 · 수정 계획 (초안 v0.2 — 적대적 검증 반영)

- 기준 코드: 작업 트리 HEAD `3c39842fc`. master `99cf562eb`와의 차이는 #4671(다필지 상속 환산)뿐이다(`git log HEAD..99cf562eb`). 아래에서 인용하는 파일은 `git diff --stat HEAD 99cf562eb` 목록에 없다.
- 실측: 임시 probe를 돌리고 삭제했다(초안 `_probe-v5a`·`_probe-v5b` · 검증 `_probe-v5x-run`·`_probe-v5x-dom`·`_probe-v5x-sep`).
- 상태: **Q-1~Q-4 (a) — 사용자 결정 2026-12-23** · 구현 §4.8(Q-3 해석 확인 대기). Q-4(옛 저장값)는 관례(Q-4 a)를 그대로 적용한다.

### 4.1 실측

공통 시료:
- 건물(토지 제외): 양쪽 소유 · 같은 날 · 100㎡ · 양도시 ㎡당 3,000,000(토지분 300M)
- 토지(동반 자산): 2020-06-01 매수 · **취득가 1억** — v0.1은 「3억」으로 잘못 적었다. 수치는 1억에서 재현된다.
- 계약 총액 10억 · 안분 모드 · 양도일 2026-02-16

| # | 취득원인(건물) | 안분 키 300M(조회 결과 = 토지분만) | 정상 340M(토지분 + 건물분 4천만) | 차이 | ⑧(300M) |
|---|---|---|---|---|---|
| G | 증여 2005-06-01 · 신고가액 2억 | 결정세액 202,410,000 · 안분 양도가 500,000,000 | 199,785,000 · 531,250,000 | **+2,625,000** | 통과 |
| I | 상속 2005-06-01 · 평가액 2억(피상속인 취득일 입력) | 202,410,000 | 199,785,000 | **+2,625,000** (증여와 같은 값) | 통과 |
| C | 이월과세(증여) · 증여 등기 2018-06-01 · 증여자 2005 취득 | v0.1 기록: 186,450,000 / 185,925,000. 검증 재실측(증여자 취득가 2억 · 증여 당시 평가액 2.5억): 204,510,000 / 203,985,000 | — | **+525,000** (두 시료 같음 · 총액은 시료 의존) | 통과 |
| N | 신축 2005-06-01 · 사용승인일 2005-06-01 · 신축비 2억 | 202,410,000 | 199,785,000 | +2,625,000 | **통과**(사용승인일을 넣으면 ⑧이 막지 않는다) |
| PD | 상속 **1980-01-01**(의제취득일 전) · ① 5천만 · 의제취득일 기준시가 3천만 | 246,245,400 | 244,539,150 | +1,706,250 | 통과 |

- 토지 취득가를 3억으로 두면 G·I는 129,060,000 / 126,560,000(+2,500,000), PD는 170,808,000 / 169,183,000(+1,625,000)이다. 세율 구간이 바뀌어 차이 폭이 달라질 뿐, 방향(토지분만이면 세액이 많다)은 같다.
- §12의 215,010,000 / 213,697,500(+1,312,500)은 다른 표본에서 잰 값이라 다시 만들지 않았다.
- 판매 블록 DOM(probe): 매수는 `sale-land-std-transfer-persqm`과 `sale-std-total-transfer`가 있고 `[data-field="standardPriceAtTransfer"]`는 0개다. 증여·상속·이월과세·신축은 둘 다 없고 data-field가 **2개**다. 2개인 이유는 `CompanionSaleModeBlock.tsx:173-174`의 `data-field`와 `fieldPricePerSqm`이 같은 이름이기 때문이다.
- 술어: `buildingStdTransferTwoPartsApplies`가 G·I·C·N·PD 모두 false다.

### 4.2 원인 (층별)

| 층 | 위치 | 내용 |
|---|---|---|
| 술어 | `lib/calc/building-std-two-parts.ts:32-40` | `buildingStdTwoPartsApplies`가 `acquisitionCause === "purchase"`를 요구한다. 양도시 술어 `:57-60`은 이것 ∨ 부담부증여뿐이다. |
| ⑤ | `components/calc/transfer/CompanionSaleModeBlock.tsx:328-330` | 술어가 false면 `ApportionedPriceBlock`(`:132-195` · `StandardPriceInput` 단가 × 면적)을 그린다. 조회는 ㎡당 패치(`StandardPriceInput.tsx:190`) 뒤에 총액 = 토지분 패치(`:202`)를 보낸다. |
| 기록 | `building-std-two-parts.ts:105-115` | `withBuildingStdTotals` 양도시 쪽도 같은 술어를 쓴다. 비매매는 합계를 쓰지 않는다. |
| ⑧ | `lib/calc/transfer-tax-validate-asset.ts:428` → `building-std-two-parts.ts:147-156` | `buildingStdTransferPartsError`가 술어 밖이라 null을 낸다. 총액 > 0이면 통과한다(`:432-433`). 이 검사는 다자산 ∧ 축 B 아님 ∧ 안분 블록 안(`:406`·`:416`·`:419`)에만 있다. |
| ④ | `lib/calc/transfer-tax-api-bundled.ts:62-67` · `transfer-tax-api-companion-payload.ts:350-358` | 안분 키 = `asset.standardPriceAtTransfer` 그대로다. 변경할 필요가 없다. |

### 4.3 같은 필드(`standardPriceAtTransfer` · 양도시 부분 칸)를 쓰는 다른 칸 — 술어를 넓힐 때 영향

| 경로 | 그 칸 | 넓히면 | 판정 |
|---|---|---|---|
| 증여·상속 **의제취득일 후**(G·I) | ④ post-deemed 페이로드에 양도시 기준시가가 없다(probe body). 이 필드를 쓰는 컴포넌트 8개를 grep했는데 의제취득일 후 증여·상속 건물에 해당하는 칸이 없다(코드 판독). | 안분 모드에서는 안전 | 범위 안 |
| 신축(N) | `CompanionAcqNewConstructionBlock`은 신축비만 받는다(`CompanionAcquisitionCauseSection.tsx:229-234`). 매수 블록 환산 칸은 매수·D2·B에서만 열린다(`selling-std-price-scope.ts:91-100`). | 안분 모드에서는 안전 | 범위 안 |
| **의제취득일 전** 상속·증여(PD) | ③ 분모 칸 `components/calc/transfer/inheritance/PreDeemedConversionFields.tsx:136-177`(CurrencyInput 총액). 엔진 `inheritance-acquisition-price.ts:164-179`가 같은 값을 ③ 분모로 쓴다(probe `standardPriceAtTransfer` 300M/340M). ⑧ `transfer-tax-validate-clause-a.ts:349-350,358-359`가 이 칸을 요구한다. | 넓히면 면적 패치 때 ③ 분모 총액을 `""`로 지운다(아래 기제). **현재도** 판매 블록 `StandardPriceInput`과 ③ CurrencyInput이 같은 필드를 함께 그리는 것으로 보인다(코드 판독 · 화면 실측 안 함). | **제외**(Q-2) |
| 이월과세 C(증여자 쪽 분리 · `transfer-land-part-cause.ts:398-406`) | `CarryoverPartsSaleAxis.tsx:57` → `LandBuildingSaleSplitSection.tsx:135-139` → `TransferStdPriceCard`(`TransferStdPriceCards.tsx:208-219` — ㎡당·면적·건물분) | 같은 부분 칸이 판매 블록과 두 번 그려진다. C는 비-주 자산에서 꺼진다(`:399` `isNonPrimary`). 판매 블록 술어는 주/비주를 모른다. | Q-3 |
| 이월과세 증여자 신축(`donor-built-scope.ts:26-36`) | `CarryoverDonorBuiltSection.tsx:215-228` → 같은 카드 | 위와 같다 | Q-3 |
| D2(건물 상속·증여 + 토지 매수) · P4 B(건물 이월과세 + 토지 매수) | 플래그 `hasSeperateLandAcquisitionDate` | **정정:** `isSeparateAcquisition`(`transfer-tax-split-acq-mode.ts:394-405`)은 토지 취득일이 비었거나 건물과 같으면 false다. 그래도 D2·B는 유효하다(probe: gift · 토지일 빈칸/같은 날 → sep=false · D2="gift" / carryover_gift → B=true). 그래서 `!isSeparateAcquisition`만으로는 거르지 못한다. | 범위 밖 — 술어가 **원시 플래그** `!asset.hasSeperateLandAcquisitionDate`(F-2 `:38`과 같다)로 거른다 |
| 이월과세 일반 환산 분모 | `carryover.donorStandardPriceAtTransfer`(별도 필드 · `engine-std-price-at-transfer.ts:50`) | 영향 없다 | 범위 안 |
| 감면 기준시가 폴백 | 안분 모드의 주 자산·컴패니언이 같은 값을 싣는다(`engine-std-price-at-transfer.ts:59-65,79-93`) | 의미가 같다(가목 + 나목) | 범위 안 |
| 단건·구분 기재 모드 | `withBuildingStdTotals`는 모드와 무관하게 모든 자산 패치에서 돈다(`CompanionAssetsSection.tsx:146` · `BurdenedGiftTrancheBasisBlock.tsx:64`). 기제는 probe로 실측했다(매수 건물 340M → `{transferArea:"120"}` → `standardPriceAtTransfer: ""`, `standardPriceAtAcq: ""`). | 넓히면 단건 증여 건물에서 ① 면적만 고쳐도 총액이 `""`가 된다. 그 모드에서 이 값을 읽는 곳은 코드 판독으로는 없다(`primaryEngineStdPriceAtTransfer` 비환산·비안분 → undefined · `companionGeneralStdAtTransferShown` 구분 기재 비환산 → false). | **확인 필요**(anchor에 단건 케이스 추가) |
| 취득시 쪽 | 엔진 `bundled-sale-apportionment.ts:112-163`은 양도시 값만 쓴다. `buildingStdAcqTwoPartsApplies`는 바꾸지 않는다. | — | 범위 밖 |

### 4.4 수정안 (PR 1개 · Q-1 (a) · Q-2 (a) 기준)

| 파일 | 변경 |
|---|---|
| `lib/calc/building-std-two-parts.ts` | 새 술어 `buildingStdNonPurchaseSaleTwoPartsApplies(asset)`를 만들고 `buildingStdTransferTwoPartsApplies`(`:57-60`)에 ∨로 더한다. 판매 블록·⑧ 양도시 절반·`withBuildingStdTotals` 양도시 쪽이 함께 넓어진다. `buildingStdTwoPartsApplies`·`buildingTransferPartsInAcqSection`·취득시 술어는 그대로 둔다. 새 술어의 조건(아래 목록)은 표 아래에 적는다. |
| `lib/calc/selling-std-price-scope.ts:103-110` | private `preDeemedConversionFieldShown`을 export한다. `transfer-tax-api-inheritance.ts:33` `preDeemedConversionInputShown`과 이름은 비슷하지만 날짜를 보지 않아 의미가 다르니 혼동하지 않는다. |
| `components/calc/transfer/BuildingSaleStdParts.tsx` | 문구만 바꾼다. 비매매는 `buildingTransferPartsInAcqSection`이 false라(`:36`) 입력 모드가 그대로 맞다. |
| `CompanionSaleModeBlock.tsx` · `transfer-tax-validate-asset.ts` | 코드 변경 없다(`:328`·`:428`이 따라온다). 주석만 고친다. `validate-bg.ts:598`은 부담부증여만 다루므로 영향이 없다. |
| 엔진 · ④ · ⑫ · route | 변경 없다(§3 원칙). |

새 술어의 조건(모두 만족해야 한다):

- 건물
- 취득원인 ∈ {gift, inheritance, carryover_gift, newConstruction}
- 부담부증여 아님
- 양쪽 소유
- **`!asset.hasSeperateLandAcquisitionDate`**(원시 플래그 — D2·B가 날짜 빈칸·같은 날일 때도 거른다)
- `!preDeemedConversionFieldShown`
- `!effectiveCarryoverDonorSplit`
- `!donorBuiltActive`

**순환 의존(정정):**
- `selling-std-price-scope`·`donor-built-scope`·`transfer-land-part-cause`는 이미 `building-std-two-parts`와 서로 도달한다(madge 의존 그래프 실측 — 같은 강연결 요소).
- 따라서 직접 import하면 madge 순환 목록이 늘 수 있다.
- 검증 목표를 「새 순환 0건」에서 「기준선 997건 · 이 파일 포함 3건과 비교해 늘어난 순환을 보고한다」로 바꾼다. 늘면 술어를 leaf로 옮길지 정한다(확인 필요).

**14 동기화 지점:**
- 닿는 곳: ⑤(판매 블록 분기) · ⑧(`buildingStdTransferPartsError` 범위) · 자산 패치 기록(`withBuildingStdTotals`).
- ⑥ 자산별 사이드바는 확인 필요.
- 필드 추가가 없다.

### 4.5 사용자 결정

| Q | 질문 | 선택지 |
|---|---|---|
| Q-1 | 넓힐 취득원인 | **(a) 추천** 상속·증여·이월과세·신축 모두(Q-2·Q-3 제외분은 뺀다). G·I·C·N 모두 같은 위젯 결함으로 실측됐다. / (b) 상속·증여만. / (c) 「매수 아님」 전부 — 의제취득일 전·C 충돌이 생긴다. |
| Q-2 | 의제취득일 전 상속·증여 건물(PD) | **(a) 추천** 이번 범위에서 뺀다(확인 필요 V-9). 이유는 두 가지다. ③ 분모 칸이 같은 필드를 총액으로 받는다. 또 ③ 분자 안내가 「§164⑤ 건물 기준시가 × 1985년 산정기준율」뿐(`PreDeemedConversionFields.tsx:54-55`)이라, 분모만 가목 + 나목으로 바꾸면 분자·분모 척도가 갈릴 수 있다(법령 확인 전). / (b) 함께 고친다. 분모를 두 칸 + 읽기 전용 합계로 바꾸고 ⑧ clause-a를 부분 칸 지목으로 바꾼다. 분자 척도는 별도로 확정해야 한다. |
| Q-3 | 이월과세 C·증여자 신축 — ③ 카드에 같은 양도시 부분 칸이 이미 있다 | 방식은 PR-1 Q-2 a 관례로 이미 정해져 있다(③에 칸이 있으면 판매 블록은 읽기 전용 합계 + 「③에서 입력」 안내 — `BuildingSaleStdParts.tsx:36-46`). 그래서 묻는 것은 **범위**뿐이다. **(a)** 이번 PR에 포함한다 — `buildingTransferPartsInAcqSection` 확장 + `isNonPrimary` 전달이 필요하다. / **(b)** 다음 PR로 미룬다 — 그동안 종전 위젯이 남는다(확인 필요 V-10 · 화면 실측 후). |

Q-4(옛 저장값 — 총액만 있고 건물분 빈칸)는 묻지 않는다. 관례(PR-1~PR-3 · #4668 Q-4 a)대로 ⑧이 건물분 칸을 지목해 막는다.

### 4.6 검증 계획

1. **anchor**(`__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` — 화면 패치 → ⑧ → ④ → route · 위 시료, **토지 취득가 1억**):
   - V1 증여: 부분 입력 → 총액 340M · ⑧ 통과 · 안분 양도가 531,250,000 · 결정세액 199,785,000.
   - V2 상속(피상속인 취득일 포함): 같은 값.
   - V3 신축(사용승인일 포함): 같은 값.
   - V4 이월과세: 차이 +525,000을 단언한다(총액은 시료를 고정한 뒤 수정 전에 재서 정한다).
   - V5 옛 총액 300M만 → ⑧ `buildingStandardPriceAtTransfer`(수정 전 통과 → 202,410,000).
   - V6 토지 공시지가 빈칸 → `standardPricePerSqmAtTransfer`.
   - V7 의제취득일 전 상속(PD): 술어 false · `withBuildingStdTotals({transferArea})`가 ③ 분모 총액 340M을 보존한다.
   - V8 D2·B 플래그 on + 토지 취득일 빈칸/같은 날 → 술어 false.
   - V9 대조: 구분 기재(actual) 모드는 요구하지 않는다.
   - V10 단건 증여 건물 면적 패치 → 총액 변화와 세액 불변을 확인한다(확인 필요 항목을 닫는다).
   - **수정 전 코드에서 V1~V6 실패를 확인한 뒤 착수한다.**
2. **DOM anchor**(`__tests__/components/building-sale-std-parts.anchor.test.tsx`): 증여·상속·신축 → `sale-land-std-transfer-persqm` 있음 · data-field 0개(수정 전: 없음 · 2개). 의제취득일 전 상속은 종전 위젯 그대로.
3. **뮤테이션**(원복):
   - 새 술어 끔
   - 의제취득일 전 제외 끔 → V7
   - 원시 플래그 조건을 `!isSeparateAcquisition`으로 바꿈 → V8
   - gift 제외
   - ⑧ 호출 끔
4. **E2E 1건**(`e2e/building-std-apportioned-two-parts.spec.ts` BA-3): 증여 건물 + 토지 안분 → 조회 → 건물분 → 합계 340,000,000 → Network body `standardPriceAtTransferForApportion`. BA-1의 `**/api/address/standard-price**` mock을 재사용한다.
5. **기존 시료 영향**:
   - 후보: `__tests__/lib/transfer-per-asset-summary.split-carryover-{a,b}.test.ts`(route 테스트 아님) · `__tests__/api/transfer.route.{primary-apportion-key-std,engine-std-price-at-transfer,gb-fractional-reductions}.anchor.test.ts`. 영향 여부는 확인 필요이며, 구현 후 pre-push 전체로 확인한다.
   - E2E: `e2e/_helpers/validation-field-jump-cases-leaf.ts` 등 grep 후보를 실행해 확인한다.
   - madge: 기준선(997 · 이 파일 포함 3)과 비교한다.

### 4.7 확인 필요

- V-9(Q-2 a 시): 의제취득일 전 상속·증여 건물의 ③ 분자·분모 척도. KoreanLaw MCP 본문을 확인하지 않았다.
- V-9 부속: PD 안분 모드에서 판매 블록 `StandardPriceInput`과 ③ CurrencyInput이 지금도 같은 필드를 함께 그리는지(코드 판독 — `InheritedAcquisitionDeemedSection` → `PreDeemedInputs`에 안분 모드 게이트가 없다). 화면 실측은 하지 않았다.
- V-10: 이월과세 C·증여자 신축 + 일괄양도 안분에서 판매 블록과 ③ 카드를 함께 보이는지(코드 판독만).
- C 시료의 v0.1 총액(186,450,000 / 185,925,000)은 시료 세부가 기록에 없어 재현하지 못했다. 차이 +525,000만 재현했다.
- 넓힌 술어가 단건·구분 기재 모드에서 ① 면적 패치 때 총액을 `""`로 지우는 것이 세액에 무해한지(코드 판독상 소비처 없음 · V10으로 실측 예정).
- 순환 의존: 새 import가 madge 순환을 늘리는지.
- ⑥ 자산별 사이드바가 안분 미리보기에 같은 총액을 읽는지(코드 확인 안 함).
- (범위 밖 관찰 · 실측) PD 일괄양도에서 엔진 ③을 **계약 총액 10억** 기준으로 계산한다(100,000,000 · 340M이면 88,235,294). 그 값으로 3자 max를 고른 뒤 안분 비율로 줄인다(46,875,000 < ① 50,000,000). 결함으로 단정하지 않으며 별건이다.
- (별건 문구) 신축 사용승인일 ⑧ 메시지가 건물에도 「신축 주택」이다(`transfer-tax-validate-acquisition.ts:442`).

### 4.8 구현 (2026-12-24)

- `lib/calc/building-std-two-parts.ts` — `buildingStdNonPurchaseSaleTwoPartsApplies(asset, opts)`를 `buildingStdTransferTwoPartsApplies`에 ∨로 붙였다. 조건: 건물 · 취득원인 ∈ {증여·상속·이월과세·신축} · 부담부증여 아님 · 양쪽 소유 · 정규화 사본(`normalizeBuildingCauseInputs`)의 「취득일 다름」 꺼짐 · 자산 단위 환산 플래그 꺼짐 · 의제취득일 전 ③ 분모 칸 없음 · 이월과세 C 아님 · 증여자 신축 아님.
  - §4.4 초안과 다른 점(적대적 검토 반영):
    - D2·P4 B 제외를 원시 플래그 대신 **정규화 사본**으로 판정한다. D2 없이 남은 상속·증여의 옛 플래그(`hasStaleSplitInput`)는 ④가 「분리 없음」으로 읽으므로 범위에 넣는다(실측: 원시 플래그면 옛 키 300M이 ⑧ 통과 · 202,410,000).
    - **자산 단위 환산 플래그 잔재**(신축 등 — 그 라디오가 없는 카드)는 뺀다. 넣으면 단건 모드의 면적 패치가 숨은 환산 분모 총액을 비워 ⑧ 통과 · ⑫ 400(검토 실측).
    - **위치 인자** `opts.isNonPrimary`를 ⑤(`CompanionSaleModeBlock` ← `AssetSectionTransfer` `isPrimary`)·⑧(`validate-asset` 자산 인덱스)·기록(`CompanionAssetsSection.updateAsset` idx)이 넘긴다. 두 번째 이후 자산은 이월과세 C가 꺼지므로(⑤·④와 같은 인자) C 잔재 자산도 두 칸으로 받는다(실측: 종전 525,000 과다 · ⑧ 통과). 증여자 신축은 두 번째 자산에도 켜져 그대로 뺀다.
- 의제취득일 전·증여자 신축 판정은 원래 술어(`preDeemedConversionFieldShown` · `donorBuiltActive`)를 import하지 않고 날짜·플래그만 보는 지역 함수로 둔다 — import하면 이 파일이 낀 순환이 4 → 33으로 늘어 모듈 초기화 순서 오류(`RENTAL_HOUSING_EXCEPTION_DEFAULTS` before initialization · 284 파일 실패)가 났다. 지역 함수는 원래 술어보다 넓게 뺀다(빠진 자산은 종전 위젯). madge 순환 1,132 · 이 파일 4로 master와 같다.
- 기존 시료 2건 갱신(Q-4 a — 안분 모드의 옛 총액만 입력이 이제 ⑧에 막힌다): `__tests__/api/transfer.route.building-163-9-proviso.anchor.test.ts` G12 · `__tests__/api/transfer.route.companion-inherit-valuation-share.anchor.test.ts` 건물(토지 제외) 상속 행 — 합계가 같은 토지분 + 건물분 두 칸 입력으로 바꿨다(세액 단언 그대로).
- **Q-3 해석**: 이 문서 머리 색인은 Q-3 (a)를 「이번 범위 제외」로, §4.5 본문은 (a)를 「이번 PR 포함」으로 적어 어긋난다. 구현은 §4.4 술어 조건대로 **주 자산의 이월과세 C·증여자 신축을 뺐다**(종전 위젯). 주 자산 C는 함께 양도가 있으면 ⑫가 막아(「함께 양도하는 자산이 있으면 첫 자산의 토지·건물 파트 이월과세를 지원하지 않습니다」) 안분 모드에서 세액에 닿지 않는다. 증여자 신축 + 안분은 재지 않았다(V-10 유지). 사용자 확인 대기.

검증:
- `__tests__/calc/building-std-nonpurchase-apportioned-two-parts.anchor.test.ts` 15건 — V1~V3 증여·상속·신축(키 340M · 531,250,000 · 199,785,000) · V4 이월과세(531,250,000 · 203,985,000 · 종전 키와 차 525,000) · V5·V6 ⑧ · V7·V7′ 의제취득일 전과 경계(증여 1980·상속 1984-12-31 false · 1985-01-01 true) · V8 D2·P4 B · V8a 옛 플래그 · V8′·V8″ C·증여자 신축·위치 · V8‴ 환산 잔재 · V9 구분 기재 · V10 단건 면적 패치. 수정 전 V1~V6 실패.
- DOM `__tests__/components/building-sale-std-parts.anchor.test.tsx` D5(증여·상속·신축 두 칸)·D6(의제취득일 전 종전 위젯)·D7(두 번째 자산 C 잔재) — 수정 전 D5 실패.
- E2E `e2e/building-std-apportioned-two-parts.spec.ts` BA-3(증여 건물 조회 + 건물분 → 340,000,000 · 본문 안분 키) — 수정 전 실패.
- vitest calc·components·api·lib·stores·tax-engine 전 파일 통과 · tsc 0건.
- 뮤테이션 11종 모두 catch(새 술어 끔 · 의제취득일 전 · 원시 플래그 · gift 제외 · C 제외 · ⑧ 호출 · 정규화 → 원시 · 환산 잔재 · C 위치 인자 · 증여자 신축 · ⑤ 위치 인자).

## 5. PR-3 · V-2 일괄양도 안분 — 일반건물·상가 안분 키 수정 계획 (초안 2026-12-23 · 적대 검증 반영)

- 상태: **Q-1~Q-4 (a) — 사용자 결정 2026-12-23** · 구현 §5.8(2026-12-24 · V-a·V-k 실측 결과 포함)

- 기준 코드는 작업 트리 HEAD 3c39842fc다. 지시서에는 99cf562eb(HEAD를 조상으로 둔 커밋)라고 되어 있다.
  - 두 커밋은 **13개 파일**이 다르다(`git diff --stat`). 이름에 parcels가 없는 파일도 섞여 있지만(`AssetSectionAcquisition.tsx` · `transfer-tax-api.ts` · `transfer-tax-validate-acquisition.ts` · `transfer-per-asset-direct.ts` · `transfer-tax-schema-refines.ts` · plan md), 바뀐 내용은 모두 다필지(§163⑨ 상속·증여 실가 고정) 관련이다.
  - 이 절이 인용한 파일 중 내용이 다른 것은 `AssetSectionAcquisition.tsx` 하나다. 그 파일의 줄 번호는 아래에 HEAD·99cf562eb 둘 다 적었다. 나머지 인용 파일은 두 커밋에서 내용이 같다(`git diff --quiet`).
- probe 2개(`__tests__/calc/_probe-v2k-gbcb.test.ts` · `_probe-v2k-dom.test.tsx`)를 돌려 아래 수치를 쟀고, 실행 뒤 삭제했다.
- 검증 단계에서 probe `__tests__/calc/_probe-v2adv-gbcb.test.ts`로 G1~G5·G4·C1·C2·N1을 다시 재 같은 값을 얻었고, 지분 시료를 새로 쟀다. 이 probe도 삭제했다(git status에 남은 것 없음).
- 세율은 `makeMockRates` mock을 썼다. 경로는 ⑧ → ④ → route이고 소스는 고치지 않았다.

### 5.1 실측

공통 시료:
- 양도일 2026-02-16, 총 양도가 1,000,000,000.
- 동반 토지: 2020-06-01 매수, 취득가 1억, 안분 키 300,000,000.
- 일반건물(GB): 2005-06-01 매수, 실지 취득가 2억, `gbLandArea` 100, 양도시 토지 3,000,000원/㎡, 양도시 건물기준시가 200,000,000. 재실측 시료에는 취득시 토지 1,000,000원/㎡ · 취득시 건물 1억 · 바닥면적 100 · 용도지역도 넣었다. gb 칸에서 만든 키는 **500,000,000**이다.
- 상가(CB): 전용 100 + 공유 50, 양도시 ㎡당 호별고시가 3,000,000. 호별총액은 **450,000,000**이다. 환산 시료에는 대지 30 · 취득시 호별 1,500,000 · 양도시 공시지가 5,000,000 · 취득시 2,000,000 · 용도지역 commercial을 넣었다.

| # | 경로 | 안분 키(`standardPriceAtTransfer`) | ⑧ | 안분 양도가 | 결정세액 |
|---|---|---|---|---|---|
| G1 | GB 주 자산 · 판매 블록 조회(토지분만) | 300,000,000 | 통과 | 500M / 500M | 202,410,000 |
| G2 | GB 주 자산 · gb 칸 합 | 500,000,000 | 통과 | 625M / 375M | 191,910,000 (**G1이 +10,500,000 과다**) |
| G3 | GB 주 자산 · 엉뚱한 값 | 900,000,000 | **통과** | 750M / 250M | 181,410,000 — 키가 gb 칸과 맞는지 보는 검사가 없다 |
| G4 | GB 함께 양도 자산 · 300M / 500M | — | 통과 | 500/500 · 375/625(토지/GB) | 202,410,000 / 191,910,000 |
| G5 | GB 키 빈칸(gb 칸은 모두 있음) | "" | ⑧ 「양도시 기준시가를 입력하세요」(`standardPriceAtTransfer`) · ⑫ 400(`standardPriceAtTransferForApportion` 「apportioned 모드: 주 자산의 양도시점 기준시가 필수」) | — | — |
| G6 (신규) | GB 주 자산 · 지분 1/2(나머지 타인) · 300M / 500M | ④가 지분율을 곱함 → 150M / 250M | 통과 | 333,333,333/666,666,667 · 454,545,455/545,454,545 | 245,810,000 / 235,628,182 |
| C1 | CB 실지취득 · 300M / 450M | — | 통과 | 500/500 · 600/400 | 202,410,000 / 194,010,000 (**+8,400,000**) |
| C2 | CB 환산(호별 고시 후) · 판매 블록 300M / 450M | — | 통과 | 500/500 · 600/400 | 185,725,500 / 163,170,000 (**+22,555,500**) |
| C3 | CB 환산 · 엔진 `unitPriceTotalAtTransfer` | — | — | — | 450,000,000(호별 × round2(전용 + 공유) — `commercial-building-valuation.ts:213-216`). 판매 블록 키와 같은 사실을 따로 두 번 받고, 둘이 맞는지 보지 않는다 |
| N1 | 영향 범위: 단건(GB·CB × 실지·환산) · GB 구분 기재 묶음, `standardPriceAtTransfer`를 ""/300M/500M(450M)으로 바꿈 | — | 통과 | — | 모두 같다: GB 실지 198,210,000 · GB 환산 139,380,000 · CB 실지 198,210,000 · CB 환산 111,170,000 · GB 구분 기재 194,010,000. 구분 기재 값은 재실측하지 않았다. 감면 없는 시료다 |

추가 실측 — 안분 모드 주 자산의 키는 감면 기준시가로도 실린다.
- request body의 top-level `standardPriceAtTransfer`가 키와 같았다(300M → 300M · 500M → 500M).
- 출처: `engine-std-price-at-transfer.ts:58-65`(안분 모드 · 부담부증여 아님 → `primary.standardPriceAtTransfer`).

화면 실측(DOM probe — `CompanionSaleModeBlock` · `GeneralBuildingBlock` · `CommercialBuildingBlock` 렌더 · 검증 단계에서는 코드로 다시 확인):
- GB·CB, 실지·환산 네 경우 모두 판매 블록에 `data-field="standardPriceAtTransfer"` 칸 하나, 「공시가격 조회」 버튼, 입력 3칸(㎡당·면적·총액)이 있다.
- 같은 화면의 `GeneralBuildingBlock`에는 실지·환산 모두 `gbTransferLandPricePerSqm`·`gbTransferBuildingValue` 칸이 있다. 예외는 축 B 둘째 이후 지분 카드(`shareAcquisitionOnly`)다. 축 B에는 안분 키가 없다.
- `CommercialBuildingBlock`의 `cbUnitPriceAtTransfer` 칸은 **환산을 켰을 때만** 있다. CB 면적(전용·공유)은 ① 기본정보 `AssetAreaCommercial`(`AssetAreaSection.tsx:255-259`)이 취득원인과 상관없이 받는다.

주의:
- §12의 GB 차이 +11,707,897은 키 531.9M 시료이고, 이번 +10,500,000은 500M 시료다. 차이는 시료에 따라 다르다.
- §12 주의대로 동반 토지를 2010년에 취득한 시료는 결정세액 차이가 0이다.

### 5.2 법령 (KoreanLaw MCP로 본문 확인)

- 「소득세법」 §100②: 토지와 건물 등의 가액 구분이 불분명하면 「취득 또는 양도 당시의 기준시가 등을 고려하여 대통령령으로 정하는 바에 따라 안분계산」한다.
- 「소득세법 시행령」 §166⑥(시행 2026.12.3.): 「부가가치세법 시행령」 제64조제1항에 따라 안분계산한다.
  - 후단은 「상속세 및 증여세법」 §62① 선박 등의 장부가액 규정이다.
  - 단서는 없다.
- 「부가가치세법 시행령」 §64①1호: 토지와 건물등에 대한 「소득세법」 제99조에 따른 기준시가가 모두 있으면 「**공급계약일 현재의** 기준시가에 따라 계산한 가액에 비례하여 안분」한다.
  - 단서: 감정평가가액이 있으면 그 가액에 비례한다.
  - 기준 시점 문구는 V-j에서 다룬다.
- 「소득세법」 §99①1호:
  - 가목: 토지 = 개별공시지가.
  - 나목: 건물 = 「다목 및 라목에 해당하는 건물은 제외한다」 · 국세청장이 산정·고시하는 가액. 딸린 토지 문구는 없다.
  - 다목: 오피스텔 및 상업용 건물 = 「이에 딸린 토지를 포함한다」 · 「국세청장이 토지와 건물에 대하여 일괄하여 산정ㆍ고시하는 가액」.
  - 다목 범위는 영 §164⑩이 정한다: 「국세청장이 … 지정하는 지역에 소재하는」 것.
- 따라서 바른 키는 이렇다.
  - **일반건물** = 가목(양도시 ㎡당 공시지가 × 토지 면적) + 나목(건물기준시가). 증축이 있으면 건물2도 더한다.
  - **상가** = 다목 일괄고시 가액(호별 ㎡당 × 면적, 토지 포함).
  - 앱의 「상업용건물·오피스텔」은 「기준시가 공시된 것」이다(`AssetSectionBasic.tsx:49-52`). 이 자산 종류는 다목 대상으로 본다.
- 지금 판매 블록의 조회는 가목만 넣는다. 그래서 일반건물은 나목이 빠지고, 상가는 다목이 아닌 값이 들어간다.
- GB 키를 가목 + 나목으로 맞추면 자산 간 안분 → 자산 안 토지·건물 안분 두 단계가 한 번에 기준시가 비례로 나눈 결과와 같아진다(둘 다 같은 기준시가 비례).

### 5.3 원인 (층별)

| 층 | 위치 | 내용 |
|---|---|---|
| ⑤ 묶음 | `AssetSectionTransfer.tsx:176` | GB·CB를 `assetKind="building"`으로 묶어 판매 블록에 넘긴다 |
| ⑤ 분기 | `CompanionSaleModeBlock.tsx:328-330` | 두 칸 분기(`buildingStdTransferTwoPartsApplies` — `assetKind === "building"`만)에 걸리지 않아 `ApportionedPriceBlock`(`:132`) → `StandardPriceInput`(`:172`)로 간다 |
| ⑤ 위젯 | `CompanionSaleModeBlock.tsx:120-128` · `StandardPriceInput.tsx:78-80` · `:188-203` | `building_non_residential` → 조회 대상 `"land"`. 조회하면 ㎡당 값·면적·총액(`multiplyByArea(공시지가, 면적)` = 토지분)을 쓴다 |
| ⑤ 같은 사실을 두 곳에서 받음 | GB: `GeneralBuildingBlock.tsx:508-523`(양도시 토지 공시지가) · `:651-677`(양도시 건물기준시가 — 칸 `:656`·입력 `:671`·계산기 `:675`). 이 블록은 「취득방법 무관 항상 마운트」다(`AssetSectionAcquisition.tsx` HEAD `:367-369` / 99cf562eb `:374-376`).<br>CB: `CommercialBuildingBlock.tsx:266-280` `cbUnitPriceAtTransfer` — 환산 토글 안(`:95`·`:209` · `ToggleCard.tsx:320` `checked && children`) | 안분 키와 gb/cb 칸이 서로 묶여 있지 않다 |
| 기록 | `building-std-two-parts.ts:105-115` `withBuildingStdTotals` | GB·CB 경로가 없다. gb/cb 칸을 고쳐도 키가 다시 쓰이지 않는다 |
| ④ | 주 자산 `transfer-tax-api-bundled.ts:62-67` · 함께 양도 자산 `transfer-tax-api-companion-payload.ts:158,355-358`(→ `engine-std-price-at-transfer.ts:36-39`) | `standardPriceAtTransfer`를 그대로 싣는다(함께 양도 묶음 지분이면 × 지분율 — G6). 안분 모드 주 자산은 같은 값을 감면 기준시가로도 싣는다(`engine-std-price-at-transfer.ts:58-65`) |
| ⑥ | `lib/stores/transfer-per-asset-summary-helpers.ts:150-156` | 같은 값으로 안분 미리보기를 만든다 |
| ⑧ | `transfer-tax-validate-asset.ts:416-434` | 두 칸 검사(`:428`, 건물만) 뒤에는 「`standardPriceAtTransfer` > 0」(`:432`)만 본다. gb/cb 칸과 맞는지는 보지 않는다(G3). GB ⑧은 gb 양도시 칸을 「모드 무관 필수」로 요구한다(`transfer-tax-validate-gb.ts:125-129`) — ⑧을 통과하면 gb 칸으로 키를 늘 만들 수 있다 |
| route | `app/api/calc/transfer/bundled-apportionment.ts:146` · `:171-172` | 키를 그대로 안분한다 |
| 엔진 | GB `general-building-valuation.ts:157`(토지분 `multiplyByArea`) · `:169`(`stdPrice: { land, building: transferBuildingStdPrice }`) · 증축 `general-building-extension.ts:76-81`(토지 + 건물1 + 건물2 = denom3)<br>CB `commercial-building-valuation.ts:213-216`(`multiplyByArea(호별, round2(전용 + 공유))`) | 자산 **안** 토지·건물 안분과 상가 환산 분모에만 gb/cb 칸을 쓴다. 이 합계를 내보내는 함수는 없다 → 같은 leaf(`multiplyByArea` · `round2`)를 다시 쓴다(엔진은 건드리지 않음) |

### 5.4 수정안 (PR 1개 · Q-1~Q-4 모두 (a) 기준)

원칙은 F-2와 같다.
- 총액 필드(`standardPriceAtTransfer`)를 정본으로 둔다.
- 합계는 자산 패치 시점(`CompanionAssetsSection.updateAsset` `:146` → `withBuildingStdTotals`)에 같은 이벤트 안에서 파생해 기록한다(useEffect 미러링 아님).
- 판매 블록은 읽기 전용이다.
- 옛 값은 ⑧이 막는다.

| 파일 | 변경 |
|---|---|
| `lib/calc/building-std-two-parts.ts` (180 → 약 240줄) | ① 술어 `derivedSaleStdKind(asset)` → `"gb"`·`"cb"`·`undefined`. GB·CB이고 부담부증여가 아닐 때다. GB 부담부증여는 이미 판매 블록이 없다(`stdPriceAtTransferComesFromElsewhere` — `burdened-gift-transfer-price-scope.ts:93-120`).<br>② `gbTransferStdExpected` = `calcLandStdPriceAtAcq(gbTransferLandPricePerSqm, gbLandArea)`(= `multiplyByArea` — 엔진 `:157`과 같은 leaf) + `gbTransferBuildingValue` (+ `gbHasExtension`이면 `gbTransferExtensionBuildingStdPrice` — ⑧이 증축 「estimated」·「actual」 두 모드 모두에서 요구한다, `transfer-tax-validate-gb.ts:655`·`:675`). 하나라도 비면 `""`. 면적 파싱은 ④(`transfer-tax-api-gb.ts:211` `parseDecimal`)와 같게 둔다.<br>③ `cbTransferStdExpected` = `multiplyByArea(cbUnitPriceAtTransfer, round2(cbExclusiveArea + cbSharedArea))`.<br>④ `withBuildingStdTotals`: GB 키 묶음(`gbTransferLandPricePerSqm`·`gbLandArea`·`gbTransferBuildingValue`·`gbHasExtension`·`gbTransferExtensionBuildingStdPrice`) 또는 CB 키 묶음(`cbUnitPriceAtTransfer`·`cbExclusiveArea`·`cbSharedArea`)이 패치에 있으면 `standardPriceAtTransfer`를 기대값으로 쓴다. 기대값은 **물건 전체(100%) 값**이다 — 함께 양도 지분은 ④가 지분율을 곱한다(G6).<br>⑤ ⑧ 헬퍼 `derivedSaleStdKeyError(asset, label)`: 빠진 칸을 지목한다(GB는 gb 칸, CB는 `cbUnitPriceAtTransfer`·면적). 저장 총액 ≠ 기대값이면 기존 `STALE` 문구로 `gbTransferBuildingValue`·`cbUnitPriceAtTransfer`를 지목한다 |
| `components/calc/transfer/DerivedSaleStdKey.tsx` (신규 약 70줄) | GB: 읽기 전용 합계 + 「③ 일반건물 카드의 양도시 토지 공시지가 × 토지 면적 + 양도시 건물기준시가(증축이면 + 건물2)」 안내.<br>CB: 상가 카드의 양도시 호별 칸이 화면에 있으면(환산 · `CommercialBuildingBlock` 마운트 조건) 읽기 전용 합계 + 안내만. 없으면(실지취득·상속 등) 「양도시 ㎡당 호별고시가」 `CurrencyInput`(같은 필드 `cbUnitPriceAtTransfer` 양방향 · `data-field`) + 면적 표기(① 전용 + 공유) + 읽기 전용 합계. 실지 모드에서는 ④ `buildCommercialBuildingValuation`이 환산일 때만 cb 칸을 실으므로(`transfer-tax-api-commercial.ts:104`) 이 칸은 안분 키에만 쓰인다 |
| `components/calc/transfer/CompanionSaleModeBlock.tsx` | `:328` 앞에 `derivedSaleStdKind(asset)` 분기 추가 |
| `lib/calc/transfer-tax-validate-asset.ts` (538줄) | `:428-433`: GB·CB면 위 ⑧ 헬퍼로 대신한다. `:432`의 `standardPriceAtTransfer` 요구는 화면에 없는 칸이 되므로 건너뛴다. 이 블록은 축 B 밖(`:408` `!axisBBundle`)이라 축 B 지분 카드에는 걸리지 않는다 |
| 테스트 | 아래 13.6 |

14 동기화 지점:
- 바뀌는 곳: **⑤**(판매 블록), **⑧**(validate-asset), 자산 패치 기록(`withBuildingStdTotals`).
- 그대로인 곳:
  - ①②③: 새 필드 없음.
  - ④·⑥·⑫·⑬·⑭: 정본 `standardPriceAtTransfer`를 그대로 읽는다.
  - ⑦: 결과 화면.
  - 엔진: 건드리지 않음.
- 단건·구분 기재에서는 이 값이 세액에 닿지 않는다(N1, 감면 없는 시료). GB·CB의 키를 모드와 상관없이 기록해도 그 결과는 바뀌지 않는다(위 시료 기준).
- 단, 안분 모드 주 자산은 키가 감면 기준시가로도 실린다. 감면이 있는 GB·CB에서는 키 값이 바뀌면 감면 계산이 달라질 수 있다 → V-k.

### 5.5 사용자 결정

**Q-1 일반건물 안분 키**

| 안 | 내용 |
|---|---|
| **(a) 추천** | 판매 블록은 읽기 전용 합계 + 안내. 합계는 gb 칸을 패치할 때 `withBuildingStdTotals`가 `standardPriceAtTransfer`에 쓴다. ⑧은 불일치를 막는다. 이유: F-2·PR-1~3과 같은 모양이고, 판독처가 100곳 넘는 정본 필드(`building-std-two-parts.ts:10`)를 맞춰 두면 ④⑥⑫⑬⑭ 변경이 0이다 |
| (b) | ④·⑥·⑧이 같이 쓰는 leaf로 gb 칸에서 키를 직접 만들고 `standardPriceAtTransfer`는 무시한다. 옛 이력은 다시 계산할 때 자동으로 바른 값이 된다(세액이 조용히 바뀜). 그 대신 주 자산 감면 기준시가 경로(`primaryEngineStdPriceAtTransfer` `:58-65`)까지 3중 패턴을 고쳐야 한다 |
| (c) | 위젯은 그대로 두고, ⑧이 gb 합계와 다르면 막기만 한다. 사용자가 같은 값을 두 번 맞춰야 한다 |

**Q-2 상가 안분 키 입력**

| 안 | 내용 |
|---|---|
| **(a) 추천** | 상가 카드의 양도시 호별 칸이 화면에 있으면(환산) 읽기 전용 합계. 없으면 판매 블록에 `cbUnitPriceAtTransfer` 칸 + 읽기 전용 합계(호별 × round2(전용 + 공유) — 엔진과 같은 식). 이유: 다목 가액을 엔진과 같은 식으로 만든다. 환산의 이중 입력(C2 +22,555,500)도 함께 사라진다 |
| (b) | (a)에 호별 조회 버튼(`CommercialStdPriceLookupModal`)도 둔다. 지금 변형은 `estimated`(양도·취득 2시점)·`inheritance`뿐이다(`:57`). 실지취득에서 쓰이지 않는 취득 칸까지 채우므로 양도 1시점 변형을 새로 만들어야 한다 |
| (c) | 토지 조회 버튼만 빼고 총액 직접 입력 칸으로 둔다. 실지취득은 해결되지만 환산 이중 입력은 남는다 |

**Q-3 옛 저장값(키 ≠ gb·cb 합계) — 기존 관례 적용 확인**

F-2 Q-2 a와 이 계획서 Q-4 a(옛 총액은 ⑧ 차단)를 새 경로에 그대로 적용한다. 다시 정할 것이 아니라 확인만 받는다.

| 안 | 내용 |
|---|---|
| **(a) 관례** | ⑧이 `gbTransferBuildingValue`·`cbUnitPriceAtTransfer`를 지목해 막는다. 직접 맞게 넣은 값(합계와 같음)은 통과한다 |
| (b) | 막지 않는다. 칸을 다시 고칠 때까지 옛 이력이 토지분 키로 계산된다 |

**Q-4 범위 — 상가 부담부증여**

상가 부담부증여는 같은 판매 블록 위젯으로 §159 분모 기준시가를 받는다(`stdPriceAtTransferComesFromElsewhere`가 false → `AssetSectionTransfer.tsx:173`).

| 안 | 내용 |
|---|---|
| **(a) 추천** | 이번 PR에서는 뺀다(술어에서 부담부증여 제외). 세액 영향을 아직 재지 않았다 — 별건으로 실측한 뒤 정한다 |
| (b) | 함께 넣는다. 부담부증여 ⑧(`transfer-tax-validate-bg.ts`)·④ 경로까지 리뷰 범위가 늘어난다 |

### 5.6 검증 계획

1. **anchor** `__tests__/calc/bundled-apportion-key-gb-cb.anchor.test.ts` (화면 패치 → ⑧ → ④ → route, 세율 mock). 「수정 전」 칸은 구현 전에 먼저 돌려 확인한다.

| 케이스 | 단언 | 수정 전 |
|---|---|---|
| K1 GB 주 자산 | gb 칸 패치만으로 키 500,000,000 · 결정세액 191,910,000 | 실패 — 키 "" → ⑧ `standardPriceAtTransfer` |
| K2 GB 함께 양도 자산 | 191,910,000 | 실패 |
| K3 GB 증축 | 키에 건물2 포함(토지 + 건물1 + 건물2) | 실패. 수치는 구현 때 실측해 고정 |
| K4 GB 옛 키 300M | ⑧ `gbTransferBuildingValue` | 통과 → 202,410,000 |
| K5 CB 실지 | 호별 3,000,000 × 150 → 450,000,000 · 194,010,000 | 실패 |
| K6 CB 환산 | 파생 키 = 엔진 `unitPriceTotalAtTransfer`(450,000,000) · 163,170,000. 소수 면적(10 + 54.04, 엔진 주석 G-15)에서도 두 값이 같다 | 실패 |
| K7 CB 옛 키 300M | ⑧ `cbUnitPriceAtTransfer` | 통과 → 185,725,500 |
| K8 대조 | 건물(토지 제외) 두 칸 anchor 그대로 · 단건·구분 기재 결정세액 불변(N1 다섯 값) | 통과 |
| K9 GB 지분 1/2(함께 양도) | 파생 키 500,000,000(물건 전체) → ④ 250,000,000 · 결정세액 235,628,182 | 실패 — 키 "" |

2. **DOM anchor** `__tests__/components/derived-sale-std-key.anchor.test.tsx`
   - D1 GB(실지·환산): `data-field="standardPriceAtTransfer"` 없음 · 「공시가격 조회」 없음 · 입력 0 · 합계 표시.
   - D2 CB 실지: `cbUnitPriceAtTransfer` 칸 + 합계.
   - D3 CB 환산: 입력 0.
   - D4 옛 키 안내.
   - D5 토지·건물 대조.
3. **뮤테이션**(각각 잡히는지 확인 후 원복)
   - 증축 항 제거 → K3.
   - GB 키 기록 끔 → K1·K2·K9.
   - CB `round2` 제거 → K6.
   - ⑧ 불일치 검사 끔 → K4·K7.
   - 판매 블록 분기 끔 → D1~D3.
4. **E2E 1건** `e2e/bundled-apportion-key-gb-cb.spec.ts`
   - GB + 토지 안분. GB 카드 ③에 양도시 공시지가·건물기준시가를 넣는다.
   - 판매 블록 합계가 500,000,000이고 입력 칸이 없는지 본다.
   - 계산한 뒤 request body의 `standardPriceAtTransferForApportion`이 500,000,000인지 확인한다.
5. **기존 시료 영향**
   - `npx vitest run __tests__/calc __tests__/components __tests__/lib __tests__/api` 전체를 돌린다.
   - grep 후보(키워드가 함께 나오는 파일 — 영향이 확인된 수가 아니다. 검증 단계에서 다시 세지 못했다): GB 32파일 · CB 12파일 · e2e `gb-transfer-expense-sale-basis` · `sale-split-unentered-notice` · `_helpers/validation-field-jump-cases-leaf.ts`.
   - payload를 손으로 만드는 route 테스트는 ⑧·패치를 거치지 않아 영향이 없을 것으로 본다(실행으로 확인).
   - ⑧을 거치는 시료가 막히면 단언의 의미는 두고, 시료 키를 gb·cb 합계로 맞춘다.

### 5.7 확인 필요

- V-a §164⑨ 수용 특례: 판매 블록이 쓰던 `standardPricePerSqmAtTransfer`·`transferArea`가 GB·CB 함께 양도 자산 payload(`transfer-tax-api-companion-payload-blocks.ts:53-60` — `isExprValuationEligibleAssetKind`가 general_building·commercial_building 포함, `expropriation-scope.ts:79-83`) → route(`bundled-split-helpers.ts:384-385`·`engine-input.ts:77-78`)로도 실린다. 위젯이 없어진 뒤 수용 시료에서 결과가 같은지 실측해야 한다. **→ §5.8에서 실측: 16조합 모두 같다(닫음).**
- V-b GB 「일부 양도」(`areaScenario` partial): 그때 `gbLandArea`가 양도분 면적인지 재지 않았다.
- V-c 상가 부담부증여 판매 블록(§159 분모): 같은 위젯인데 세액 영향을 재지 않았다(Q-4).
- V-d 부가령 §64①1호 단서(감정평가가액 우선): 자산 간 안분 키에는 감정가액이 반영되지 않는다. 기존 한계이고 이번 범위 밖이다.
- V-e 앱 문구 「§166⑥ 단서」: 현행 영 §166⑥(시행 2026.12.3.)에는 단서가 없다(후단은 선박 등 장부가액). 과거 연혁을 확인한 뒤 문구를 별건으로 다룬다.
- V-f 상속 상가(`CommercialInheritanceStdPriceSection`): 양도시 호별 칸이 없어 판매 블록 칸이 유일한 입력이 된다. 코드 판독만 했다.
- V-g 축 B 지분 카드 패치도 `updateAsset`을 지나 `standardPriceAtTransfer`를 쓰게 된다. 지분 병합(`mergeGbPropertyLevel`·`commercial-share-object-fields`)에 영향이 없는지 실측해야 한다. **→ §5.8에서 실측: 축 B 환산 GB·CB 결정세액이 카드 키와 무관(닫음).**
- V-h 기존 시료가 실제로 몇 건 막히는지(13.6-5).
- V-i (신규) 함께 양도 지분 GB·CB: G6에서 ④가 물건 전체 키에 지분율을 곱하는 것은 쟀다. gb·cb 칸이 물건 수준 필드라는 것은 코드 판독이다(`transfer-tax-api-gb-shares.ts:84` · `commercial-share-object-fields.ts:22`). 지분 CB 시료는 재지 않았다.
- V-j (신규) 부가령 §64①1호의 기준 시점은 「공급계약일 현재」인데, 앱의 안분 키는 양도시(양도일 기준 공시) 기준시가다. 이번 변경과 무관한 기존 동작이다. 해석례·집행기준은 확인하지 않았다.
- V-k (신규) 안분 모드 주 자산 키 = 감면 기준시가(`engine-std-price-at-transfer.ts:58-65`). 감면이 있는 GB·CB 시료에서 키 변경(토지분 → 가목 + 나목 / 다목)이 감면액을 바꾸는지 재지 않았다. **→ §5.8에서 실측: 감면 기준시가 경로로는 바뀌지 않는다 · 안분 양도가 변화만큼 바뀐다(닫음).**

### 5.8 구현 (2026-12-24)

Q-1~Q-4 모두 (a). V-5(§4.8) 위에 쌓았다(같은 브랜치 계열). 엔진·④·⑥·⑫·⑬·⑭는 바꾸지 않았다.

**바꾼 파일**

| 파일 | 변경 |
|---|---|
| `lib/calc/building-std-two-parts.ts` (233 → 327줄) | `derivedSaleStdKind`(GB·CB · 부담부증여 제외 · 의제취득일 전 상속 GB·CB와 의제취득일 전 증여 CB 제외) · `gbTransferStdExpected`(`calcLandStdPriceAtAcq`(= `multiplyByArea`) · 면적 `parseDecimal` — ④ `transfer-tax-api-gb.ts`·엔진 `general-building-valuation.ts:157`과 같은 leaf · 증축이면 + 건물2) · `cbTransferStdExpected`(`multiplyByArea(호별, round2(전용 + 공유))` — 엔진 `commercial-building-valuation.ts:213-216`과 같은 식 · 전용·공유 모두 > 0 요구, ⑧ `transfer-tax-validate-commercial-asset.ts:183-184`와 같은 조건) · `derivedSaleStdKeyError` · `withBuildingStdTotals` GB·CB 갈래를 조기 반환 **앞**에 둠(§1.C). 새 import는 leaf 2개(`area-utils` · `number-parse`)뿐 |
| `components/calc/transfer/DerivedSaleStdKey.tsx` (신규 80줄) | GB: 읽기 전용 합계 + 「③ 일반건물 카드의 …」 안내. CB: ③ 상가 카드에 양도시 호별 칸이 있으면(상속 아님 ∧ 환산 ∧ 취득 시점 판정 있음 — `CommercialBuildingBlock` 마운트·토글·`hasEra`와 같은 조건) 읽기 전용, 없으면 `cbUnitPriceAtTransfer` 칸(`FieldCard field` = data-field · 같은 필드 양방향) + 면적(전용 + 공유) 표기 + 합계. 옛 키는 amber 안내 |
| `components/calc/transfer/CompanionSaleModeBlock.tsx` | 건물(토지 제외) 두 칸 분기 **뒤**에 `derivedSaleStdKind` 분기(자산 종류가 겹치지 않아 순서는 동작과 무관) |
| `lib/calc/transfer-tax-validate-asset.ts` | 안분 블록: `derivedSaleStdKind`면 `derivedSaleStdKeyError`로 대신하고 `standardPriceAtTransfer` 요구(`:432`)는 건너뜀 |

⑧ 지목 순서 — GB: `gbTransferLandPricePerSqm` → `gbLandArea` → `gbTransferBuildingValue` → (증축) `gbTransferExtensionBuildingStdPrice` → 옛 키 `gbTransferBuildingValue`. CB: `cbExclusiveArea` → `cbSharedArea` → `cbUnitPriceAtTransfer` → 옛 키 `cbUnitPriceAtTransfer`.

**§5.4 초안과 다른 점(실측 반영)**
- 의제취득일 전 상속(GB·CB)·증여(CB)는 **뺐다**(종전 위젯 유지). DOM probe(자산 카드 전체 · 안분 모드)에서 `data-field="standardPriceAtTransfer"`가 판매 블록 2개 + ③ `PreDeemedConversionFields` 1개 = **3개**였다 — 같은 필드를 ③ 환산 분모 총액으로 받는다(V-5 Q-2 a와 같은 이유 · 넣으면 gb·cb 칸 패치가 그 총액을 덮는다). GB 증여 1980은 2개(③ 칸 없음)라 넣었다.
- CB 판매 블록 입력 칸 판정: DOM에서 상가 환산이라도 취득일이 비어 `resolveCbEra`가 없으면 ③의 호별 칸이 0개였다 → 그때는 판매 블록이 칸을 받는다(막다른 길 방지).

**착수 전 실측 — V-a · V-k (probe `_probe-v2-ak` · 실행 뒤 삭제)**

시료: §5.1과 같음(토지 동반 2020 매수 1억 · 계약 10억 · 양도 2026-02-16 · GB 가목 3억 + 나목 2억 · CB 호별 3,000,000 × 150). 수용은 `transferCause: public_expropriation` · 보상 2,000,000/㎡ · 보상기초 2,500,000/㎡ + 조특법 §77 감면(현금 10억).

- **V-a §164⑨ — 결과 같음(16조합 전부).** GB 실지·GB 환산·CB 실지·CB 환산 × 수용 있음/없음 × 주 자산/함께 양도 자산에서, 새 키 + 종전 위젯 잔재(`standardPricePerSqmAtTransfer` 3,000,000 · `transferArea` 100)와 새 키 + 잔재 없음의 결정세액이 모두 같았다(예: GB 환산 수용 146,823,591 = 146,823,591 · CB 환산 수용 116,214,394 = 116,214,394). 특례가 실제로 걸렸는지는 함께 양도 자산의 보상 2필드를 body에서 지워 대조했다(GB 환산 146,823,591 → 161,939,831 · CB 환산 116,214,394 → 152,542,941 — 걸려 있다). 엔진은 GB·CB의 특례에 위젯 칸이 아니라 `gbTransferLandPricePerSqm`·`gbLandArea`(`general-building-converted-acquisition.ts:51-60`)와 `cbUnitPriceAtTransfer`·round2 연면적(`transfer-tax-commercial-step.ts:73-83`)을 쓴다 → 위젯이 없어져도 결과가 같다.
- **V-k 감면 기준시가 — 감면액 변화 없음(8조합 전부).** 주 자산(GB·CB × 실지·환산 × §77 있음/없음)에서 안분 키(`standardPriceAtTransferForApportion`)는 새 값으로 두고 top-level `standardPriceAtTransfer`(감면 기준시가 폴백)만 300,000,000으로 덮거나 지워도 결정세액·감면세액이 같았다. 키를 바꿀 때의 감면액 변화는 **안분 양도가액이 바뀐 결과뿐**이다 — GB 실지 §77: 키 300M 191,174,908(감면 11,235,092) → 키 500M 176,123,855(감면 15,786,145) · GB 환산 §77: 176,928,517 → 146,823,591 · CB 실지 §77: 191,174,908 → 179,127,042 · CB 환산 §77: 145,935,038 → 116,214,394. 법령 방향: 자산 간 안분 키는 영 §166⑥ → 부가령 §64①1호의 기준시가(법 §99①1호 가목 + 나목 · 다목)이고, §77 감면은 산출세액에 율을 곱하는 구조라(기준시가를 읽지 않음) 바른 키로 늘어난 일반건물·상가 몫의 양도소득에 따라 감면액이 바뀌는 것이 맞는 방향이다. 기준시가를 읽는 감면(장기임대 §97 계열·신축 §99 계열·미분양 §98 계열)은 자산 종류 게이트(`asset-kind-gate.ts` — 주택·입주권·분양권 계열)로 GB·CB에 닿지 않는다(코드 판독).
- **V-g 축 B 지분 카드 — 영향 없음.** `withBuildingStdTotals`가 지분 카드에서도 돈다. 축 B GB 환산·CB 환산 60:40에서 카드별 `standardPriceAtTransfer`를 "" · 500M · 300M · 999로 바꿔도 결정세액이 같았다(GB 139,380,000 · CB 111,170,000 — §5.1 N1의 환산 값과 같다).

**검증**
- anchor `__tests__/calc/bundled-apportion-key-gb-cb.anchor.test.ts` 20건: K1 GB 주 자산 키 500,000,000 · 안분 625,000,000/375,000,000 · 191,910,000 · K2 함께 양도 191,910,000 · K3 증축 건물2 5천만 → 키 550,000,000 · 안분 647,058,824/352,941,176 · 180,176,337(건물2 6천만 → 560,000,000 · 증축 끄면 500,000,000) · K4·K7 옛 키 300M → ⑧ `gbTransferBuildingValue`·`cbUnitPriceAtTransfer` · 빠진 칸 지목 · K5 CB 실지 450,000,000 · 194,010,000 · K6 CB 환산 파생 키 = 엔진 `unitPriceTotalAtTransfer` 450,000,000 · 163,170,000 · K6′ 전용 10 + 공유 54.04 → 192,120,000 = 엔진 값 · K8 단건(GB·CB × 실지·환산)·구분 기재 함께 양도에서 키 ""/300M/500M 결정세액 불변 · K9 GB 지분 1/2 → ④ 250,000,000 · 235,628,182 · K10 빼는 경로(상가 부담부증여 · 의제취득일 전 증여 상가 · 의제취득일 전 상속 상가·일반건물)는 패치가 총액을 보존 · 의제취득일 전 증여 일반건물은 파생.
  - **수정 전 코드에서 먼저 실행**(K10 추가 전 15건): **10건 실패**(K1·K2·K3·K4·K7·빠진 칸·K5·K6·K6′·K9), K8 5건 통과(대조). K10은 구현 뒤 추가한 제외 경로 단언이다.
- DOM `__tests__/components/derived-sale-std-key.anchor.test.tsx` 13건: D1 GB 실지·환산(총액 칸·입력·버튼 0 · 합계 500,000,000원) · D2 CB 실지(호별 칸 1 · 입력 1 · 150㎡ · 450,000,000원 · 입력이 `cbUnitPriceAtTransfer` 패치) · D2′ CB 상속(판매 블록이 칸을 받음) · D3 CB 환산(입력 0) · D4 옛 키 안내 · D5 대조(건물 두 칸 블록 · 토지 · 의제취득일 전 상속 상가는 종전 위젯) · D6 자산 카드 전체에서 같은 사실 칸 하나(GB 실지·증여 · CB 실지·환산·환산 취득일 없음·상속 — `standardPriceAtTransfer` 0 · `cbUnitPriceAtTransfer` 1). 판매 블록 분기를 끈 코드(= 수정 전 화면)에서 **12건 실패**, D5(대조)만 통과.
- 뮤테이션 11종 모두 catch(원복 후 diff 확인): 증축 항 제거 → K3 · GB 키 기록 끔 → K1·K2·K3·K9 · CB round2 제거 → K6′ · ⑧ 불일치 검사 끔 → K4·K7 · 판매 블록 분기 끔 → D1~D4·D6 · 의제취득일 전 상가 제외 끔 → D5 · ⑧ 헬퍼 호출 끔 → K4·K7·빠진 칸 · ③ 상가 칸 판정 항상 참 → D2·D2′·D6 3건 · CB 키 기록 끔 → K5·K6·K6′ · 의제취득일 전 상속 GB 제외 끔 → K10 · 부담부증여 제외 끔 → K10.
- E2E `e2e/bundled-apportion-key-gb-cb.spec.ts` V2-1(③ 일반건물 카드 입력만으로 판매 블록 합계 500,000,000원 · 판매 블록 입력 0 · 저장 키 500000000 · 본문 `standardPriceAtTransferForApportion` 500,000,000): 수정 전 소스로 되돌려 실행하면 실패(판매 블록 합계 요소 없음) · 수정 후 통과. 관련 E2E 5 spec 19건 통과(`building-std-apportioned-two-parts` BA-1~3 · `gb-transfer-expense-sale-basis` · `general-building-fractional-share` · `sale-split-unentered-notice` · `transfer-sidebar-asset-kind-amounts`).
- madge: 변경 전 이 HEAD 실측 1,133건 · `building-std-two-parts` 포함 4건 → 변경 후 1,133건 · 4건(지시서 기준선 1,132는 이 HEAD에서 1,133으로 쟀다 — 변경 전후 같음). `DerivedSaleStdKey` 포함 순환 0.
- `npx tsc --noEmit` 0건 · eslint 0건 · 폰트·톤·다크 짝 게이트 통과.
- 회귀: `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,839파일을 150파일 청크 39개로 실행 — 처음 실행에서 10파일 22건이 막혔고(아래 표 — 모두 옛 키 ⑧ 차단 · 대조 단언), 시료를 고친 뒤 재실행에서 **실패 0**(5,838파일 통과 · 1파일 skip · 75,813건 통과 · 14 skip · 307 todo).

**갱신한 기존 시료(Q-3 a — 안분 모드의 키 ≠ gb·cb 합이 이제 ⑧에 막힌다)**

| 파일 | 왜 막혔나 | 바꾼 것 | 단언 |
|---|---|---|---|
| `__tests__/components/statement-gb-part-tax.anchor.test.tsx` · `filing-card-asset-dates.anchor.test.tsx` · `gb-part-column-tax-any-order.anchor.test.tsx` | GB 키 2,000,000,000 ≠ gb 칸 합 710,000,000 | `G()` 시료의 `gbTransferBuildingValue`를 1,590,000,000으로(키 2,000,000,000 = 2,000,000 × 205 + 1,590,000,000 · 키 유지) | 그대로(수치 포함) |
| `__tests__/components/pre-deemed-purchase-statement-notes.anchor.test.tsx` | GB 키 500,000,000 ≠ 710,000,000 | 키를 710,000,000(gb 칸 합)으로 | 그대로(주석 단언) |
| `__tests__/calc/sidebar-bundled-engine-acq.anchor.test.ts` | GB 키 500,000,000 ≠ 710,000,000 | 키를 710,000,000으로 | 「사이드바 = 신고서 echo = 카드 합」 그대로. GB 환산 취득가액 기대값 250,000,000 → 293,388,429(= 안분 양도가 586,776,859 × 355,000,000 / 710,000,000 · 필요경비 10,650,000 그대로) |
| `__tests__/calc/nbl-designated-area-derived-parts.anchor.test.ts` | GB 키 500,000,000 ≠ 1,550,000,000 | 함께 양도 테스트만 키 1,550,000,000(1,500,000 × 900 + 200,000,000) | 선언 효과(미선언 중과 + 고지 1건 / «아님» 유예 −10%p · transfer_deferral / «지정지역» 중과) 그대로. 안분 양도가가 커져 기본세율 구간이 바뀌어 세율 기대값 0.45/0.35/0.45 → 0.48/0.38/0.48 |
| `__tests__/calc/nbl-designated-area-commercial.anchor.test.ts` | CB 컴패니언에 cb 칸 없음 → ⑧ `cbExclusiveArea` | 함께 양도 테스트의 CB에 전용 100 · 공유 100 · 호별 5,000,000(곱 = 키 1,000,000,000 유지 · 실지라 cb 칸은 키에만 쓰임) | 그대로(280,280,000 / 262,430,000) |
| `__tests__/api/transfer.route.companion-inherit-valuation-share.anchor.test.ts` | 상속 상가 1995(지분 50%·30%) 키 ≠ cb 곱 | `FLAT` 시료의 상가(의제취득일 후)에 전용 100 · 공유 100 · 호별 3,000,000 × sc(곱 = 키 600M × sc 유지) | 그대로 |
| `__tests__/api/transfer.route.companion-commercial-estimated.anchor.test.ts` CE-2 | 오피스텔 키 200,000,000 ≠ 5,000,000 × round2(36 + 33.52) = 347,600,000 | 키를 347,600,000으로 | 「⑧ 통과면 200」 그대로. 총세액 기대값 152,523,606 → 117,776,236(실측) |
| `__tests__/components/redev-apt-std-price-widget.anchor.test.tsx` | 「상업용 건물(대조)」가 안분 판매 블록의 종전 단가 × 면적 위젯·토지 조회를 단언 | ① 상가 행을 「키를 상가 칸에서 파생 — 단가·면적 칸 0」으로, ③ 토지 조회 대조를 상가 **부담부증여**(같은 위젯이 남는 경로 · Q-4 a)로 | 재개발 APT·주택·토지 단언 그대로 |

**남은 확인 필요**
- 의제취득일 전 상속 GB·CB · 의제취득일 전 증여 CB의 안분 키는 종전 위젯 그대로다(토지 조회 = 토지분만). ③ 환산 분모 총액과 같은 필드라 V-9(§4.7)와 같은 축으로 별건 — 분모·키를 함께 바꿀지 사용자 결정이 필요하다.
- V-b(GB 일부 양도 `gbLandArea`) · V-c(상가 부담부증여 §159 분모 — Q-4 a로 제외 유지) · V-d · V-e · V-j는 그대로 열려 있다.
- V-i: 지분 CB 시료는 재지 않았다(GB 지분 K9만).
- 다건(합산 계산) 경로에서 GB·CB 키 파생·⑧은 재지 않았다(§2.B-11과 같은 항목).
- 상가 실지취득의 판매 블록 호별 칸에는 조회 버튼이 없다(Q-2 (b) 미채택 — 직접 입력).
- 브라우저 수동 확인은 E2E V2-1(일반건물)로 대신했다. 상가 화면은 DOM anchor(D2·D3·D6)만 있고 E2E는 없다.
- `e2e/transfer-validation-field-jump.spec.ts`(입력칸 이동)는 실행해 815건 통과 · 20건 skip(기존 skip)이다.

**리뷰 반영 (2026-12-24 · 확정 지적 3건)**

| # | 지적 | 바꾼 것 | 수정 전 → 후 |
|---|---|---|---|
| R-1 | 새 화면 문구 「(§166⑥ 단서)」 — KoreanLaw MCP로 영 §166⑥ 현행(2026.12.3. 시행) 본문을 다시 열어 단서가 없음을 확인했다(본문은 「…「부가가치세법 시행령」 제64조제1항에 따라 안분계산 하며, …」 한 문장 · 후단은 선박 등 장부가액). | `DerivedSaleStdKey.tsx` 문구를 「(소득세법 시행령 §166⑥ → 부가가치세법 시행령 §64①1호)」로. 기존 4곳(`CompanionSaleModeBlock.tsx:42·195·329` · `BuildingSaleStdParts.tsx:41`)은 V-e 별건 그대로 — 새 인용만 늘리지 않았다 | DOM D1(실지·환산) 2건에 「단서」 없음 · 본문 인용 단언 추가 → 수정 전 2건 실패 · 수정 후 통과 |
| R-2 | 같은 자산 종류에서 날짜·취득원인·양도유형 패치로 `derivedSaleStdKind`가 「제외」 → 「파생」이 되면 키를 다시 쓰지 않아, 칸이 다 찼는데 키 ""가 남아 ⑧이 「전에 저장한 값」으로 막았다(판매 블록 amber 안내도 저장값 0이라 안 뜸) | `withBuildingStdTotals` V-2 갈래: gb·cb 칸 패치가 아니어도 `prev.assetKind === next.assetKind` ∧ `derivedSaleStdKind(prev) !== derived` ∧ 기대값 ≠ ""이면 그 패치에서 `standardPriceAtTransfer = derivedSaleStdExpected(next)`(이벤트 시점 · useEffect 아님). 칸이 덜 찼으면 저장값을 두고 ⑧이 빠진 칸을 지목한다. 자산 종류 변경 패치는 종전 원칙(되돌리면 복원)대로 쓰지 않는다 | anchor K11 3건(일반건물 상속 1980 → 2005(날짜 두 번 패치) 500,000,000 · 상가 부담부증여 → 일반 양도 450,000,000 · 상가 상속 1980 → 2005 450,000,000 · 셋 다 `derivedSaleStdKeyError` null) → 수정 전 3건 실패(키 "") · 수정 후 통과. 대조 2건(덜 찬 칸 → 저장값 340,000,000 유지 · ⑧ 「양도시 토지 공시지가」 · 토지 → 일반건물 종류 패치 → 300,000,000 유지)은 수정 전·후 통과. 뮤테이션: 같은 종류 조건 제거 → 종류 대조 실패 · 빈 값 조건 제거 → 덜 찬 칸 대조 실패(원복 확인) |
| R-3 | E2E V2-1 본문 단언 `standardPriceAtTransferForApportion ?? standardPriceAtTransfer` — 주 자산은 top-level에도 같은 키가 실려 대체값으로 통과 | `expect(body.standardPriceAtTransferForApportion).toBe(500_000_000)` | ④ `transfer-tax-api-bundled.ts`의 안분 키를 undefined로 뮤테이션: 종전 단언 **통과**(실측) · 새 단언 실패(`Received: undefined`) · 원복 후 통과 |

- R-2로 남는 한계: 의제취득일 전 상속 등 「제외」 상태에서 ③ 환산 분모 칸에 넣은 총액은 판정이 「파생」으로 바뀌며 칸이 다 찼으면 파생 합계로 덮인다. 날짜를 다시 1985 전으로 돌리면 ③ 칸에는 그 파생 합계가 보인다(같은 「양도시 기준시가」 필드). 자산 종류를 오가는 경로에서 저장값이 비어 있고 칸이 다 찬 경우(드묾)는 여전히 ⑧ 「전에 저장한 값」 문구로 막히고 amber 안내가 뜨지 않는다 — gb·cb 칸 하나를 다시 입력하면 풀린다.
- 검증: `npx tsc --noEmit` 0건 · eslint 0건 · madge 1,133건 · `building-std-two-parts` 포함 4건 · `DerivedSaleStdKey` 포함 0건(변경 전과 같음 · 새 import 없음). 영향 테스트(`scripts/test-graph-closure.mjs` — 두 소스 파일 기준 3,552파일)를 150파일 청크 24개로 실행 — **실패 0**(3,552파일 통과 · 48,394건 통과 · 4 skip · 307 todo). E2E `bundled-apportion-key-gb-cb` · `building-std-apportioned-two-parts` 4건 통과.

## 6. PR-4 · V-6 소유자 분리 · 매매 환산 — 계산에 쓰이지 않는 양도시 총액을 요구함 · 수정 계획서 (검증 반영본)

- 상태: **Q-1~Q-4 (a) — 사용자 결정 2026-12-23** · 구현 §6.8(2026-12-24 · 커밋 전)

- **기준 코드**: master 99cf562eb. 인용 줄 번호는 이 커밋 기준이고, `git show 99cf562eb:<file>`로 열어 확인했다.
- **작업 트리와의 차이**: 작업 트리 HEAD는 3c39842fc다. 두 커밋 차이는 13개 파일이고, 그중 인용한 `transfer-tax-validate-acquisition.ts`(master 690줄 / HEAD 746줄 — `validateParcelMode`를 다른 파일로 뺐다)와 `transfer-tax-schema-refines.ts`(master 594줄 / HEAD 578줄)가 들어 있다. 바뀐 동작은 다필지뿐이지만, 두 파일의 줄 번호는 커밋마다 다르다.
- **probe**: 초안 probe 2개(`_probe-v6o-owner` · `_probe-v6o-strip`)는 이미 삭제됐다. 검증 단계에서 3개를 더 돌렸다(`__tests__/api/_probe-v6r-owner.test.ts` · `__tests__/api/_probe-v6r-ext.test.ts` · `__tests__/components/_probe-v6r-dom.test.tsx`). 실행 뒤 삭제했고 `git status`로 확인했다. 세율은 mock(`makeMockRates`)이다.
- **세액 영향**: 표본에서는 없다. 문제는 입력 요구뿐이다. 다만 일괄양도 안분 모드에서는 이 총액이 안분 키로 쓰인다(M-8). 그래서 그 모드는 범위에서 뺀다.

### 6.1 실측

**공통 시료**
- 건물(토지 제외) · 매매 2005-06-01 · 양도 2026-02-16 · 토지·건물 같은 날 취득 · 환산 · 면적 100㎡.
- 취득시: ㎡당 100,000 + 건물분 5,000,000 → 총액 15,000,000.
- 양도시: ㎡당 3,000,000 + 건물분 40,000,000 → 두 부분의 합 340,000,000.
- 양도가액 10억.

| # | 경우 | 양도시 총액 바꾸기 | 결과 | ⑧ / ⑫ | 검증 |
|---|---|---|---|---|---|
| M-1 | building_only | 300M / 340M / 900M | 결정세액 모두 **10,908,917** · 결과 객체 전체 차이 0개 | 통과 / 200 | **재실측 일치** |
| M-2 | land_only | 같음 | 모두 **213,686,506** · 차이 0개 | 통과 / 200 | **재실측 일치** |
| M-3 | building_only · 신축 2023-03-01 | 같음 | 19,661,911 · 가산세 735,294 동일 | 통과 | 초안 probe만 |
| M-3′ | building_only · 증축(2023-03-01 · 100㎡ · 증축 취득시 기준시가 2천만) | 같음 | 10,908,917 동일 · 가산세 0(§114의2 분모에 닿지 않음) | 통과 | 재실측 |
| M-4 | building_only · 공매·경락 켬 | 같음 | 10,908,917 · 차이 0개 | 통과 | 초안 probe만 |
| M-5 | building_only · land_only · 빈칸 | — | — | ⑧ `standardPriceAtTransfer` 「자산: 양도 당시 기준시가를 입력하세요.」 · ⑫ **400** 「환산취득가 사용 시 양도시 기준시가 필수」 | **재실측 일치** |
| M-5′ | 부분 칸 빈칸(대조) | 총액 300M | land_only 건물분 빈칸 → ⑧·⑫ `buildingStandardPriceAtTransfer`. building_only 토지 빈칸 → ⑧ `standardPricePerSqmAtTransfer` · ⑫ `landStandardPriceAtTransfer`. 두 경우 모두 **부분 칸을 이미 요구한다** | 400 | 재실측(신규) |
| M-6 | 엔진 입력에서 총액을 지움 | undefined | 4건 모두 차이 0개 · F-2 대조 243,907,112 → 256,877,700 | — | 초안 probe만 |
| M-7 | 자산 2 · 구분 기재(actual) | 300M / 900M | 세액 동일 · 안분 표 echo 한 칸만 다름 | — | 초안 probe만 |
| M-8 | 자산 2 · **일괄양도 안분(apportioned)** | 300M / 900M | 초안: 188,834,797 ↔ 75,340,226. 재실측(다른 시료): 안분 양도가 750M/750M ↔ 1,125M/375M · 합계 결정세액 231,364,429 ↔ 104,444,471 — **안분 키로 쓰인다** | 통과 | 결론 재확인 |
| M-9 · M-9′ | 감정평가 basis(building_only) | 토지 칸 비움 · ㎡당 3M ↔ 6M | 48,895,100 · ⑧ 통과 | — | 초안 probe만. 통과 근거는 코드로 확인(`validate-split-sale-std.ts:68-73` — needLandStd=false) |
| M-10 | 사이드바 | 300M ↔ 900M | 차이 0개 | — | 초안 probe만 |
| D-1 | **DOM**(`CompanionAcquisitionCauseSection` 렌더) | 총액 300M | building_only·land_only: `[data-field="standardPriceAtTransfer"]` 1개. ㎡당 3,000,000 입력 칸 **2개**(축 A `split-land-std-transfer-persqm` + 총액 위젯). 대조 both: 총액 입력 칸 0개 · `bundled-std-total-transfer-value` 있음 | — | 재실측(신규) |

### 6.2 원인 (층별 · file:line — master 기준)

| 층 | 위치 | 내용 |
|---|---|---|
| 엔진 | `lib/tax-engine/transfer-tax-split-acq-price.ts:501-537` | `calcSplitAcquisitionPrice`의 환산 분모는 파트 값(:504-505)이다. 총액(:506)은 주택 비례 안분 `stdSplit`(:509-524)에서만 쓴다. 일반 경로 `resolveConversionDenominatorAtTransfer`(`transfer-tax-helpers.ts:347`)는 총액을 읽지만, 소유자 분리에서는 결과가 같다(M-1). 다만 총액을 읽는 다른 엔진 소비처가 30여 곳 있다(13.7) |
| ④ | `lib/calc/engine-std-price-at-transfer.ts:53` · `transfer-tax-api-split.ts:371-376` | 환산 주 자산은 :53에서 총액을 그대로 싣는다(일괄양도 안분 모드도 이 줄에서 return된다). 파트 값은 api-split이 따로 싣는다 |
| ⑤ 총액 칸 | `components/calc/transfer/CompanionAcqStdPriceSection.tsx:319-366` | `twoParts`(:95) = `buildingStdTwoPartsApplies`. 소유자 분리는 이 술어 밖이다 — 먼저 `building-std-two-parts.ts:37`(selfOwns === both)에서, 다음으로 :38(`!hasSeperateLandAcquisitionDate`, `CompanionAcquisitionCauseSection.tsx:309`가 강제로 켬)에서 빠진다. 그래서 :348-363의 `StandardPriceInput`이 그려진다(D-1) |
| ⑤ 파트 칸 | `CompanionAcqDateSection.tsx:292-307` → `LandBuildingSaleSplitSection.tsx:135-141` → `TransferStdPriceCards.tsx:208-220` | 축 A 카드가 양도시 토지(`TransferLandStdFields` :42-86 · 패치 :48-60)와 건물분(`TransferBuildingStdFields` :97-)을 받는다. **계산에 쓰이는 입력은 이 카드다** |
| ⑤ 중복 | `CompanionAcqStdPriceSection.tsx:353-354` · `TransferStdPriceCards.tsx:64-67` | 같은 폼 필드 `standardPricePerSqmAtTransfer`를 두 위젯이 그린다(D-1 실측 2칸). `StandardPriceInput`에서 ㎡당 값을 고치거나 조회하면 총액 = 토지분만이 된다(`StandardPriceInput.tsx:145-154,188-203`) |
| 기록 | `lib/calc/building-std-two-parts.ts:57-60,98,105-115` | `withBuildingStdTotals`의 양도시 술어는 F-2 ∨ 부담부증여다. 소유자 분리는 취득시 쪽(:68-76)만 들어 있고 양도시 쪽은 없다 |
| ⑧ | `lib/calc/transfer-tax-validate-acquisition.ts:566-574`(:572-573) | 환산이면 총액을 무조건 요구한다. 파트 요구(V7 `transfer-tax-validate-split-sale-std.ts:75-89`)는 그 뒤 :686에서 온다 |
| ⑫ | `lib/api/transfer-tax-schema-refines.ts:303-309` | 환산이면 총액을 요구한다. 취득시에는 파트 면제(:293-295)가 있지만 양도시에는 없다. 파트 칸은 ⑫가 따로 요구한다(M-5′) |
| ⑩ | `lib/api/transfer-tax-schema-companion-refines.ts:117-122` | 컴패니언도 같다 |
| 안분 키 | `engine-std-price-at-transfer.ts:53`(환산) · `:59-65`(비환산) · `CompanionSaleModeBlock.tsx:328-345` | 일괄양도 안분 모드에서는 같은 총액이 안분 키다(M-8) |

### 6.3 수정안 비교 (14지점)

| 안 | 내용 | 닿는 지점 | 위험 |
|---|---|---|---|
| **(a) 추천 — 관례 적용** | 이 경로를 양도시 두 칸 기록에 넣는다. 총액 = 축 A 카드 두 부분의 합(읽기 전용). ⑤ 총액 칸은 읽기 전용 합계 + 안내로 바꾼다. ⑧은 부분 칸과 「합과 다름」을 본다 | 기록 · ⑤ · ⑧ (④⑨~⑭·엔진 변경 없음 · ⑫ 요구는 합계가 채워져 저절로 충족) | ① 옛 저장값 차단. ② 엔진 소비처가 읽는 값이 「사용자 입력 → 합」으로 바뀐다 — 증축(§114의2 `building-penalty.ts:91-101`) 등에 닿으면 세액이 바뀔 수 있다(표본은 미도달). ③ 모드 전환 때 총액이 다시 계산되지 않는다(13.4 끝) |
| (b) | 칸 숨김 + ⑧·⑫·⑩ 요구 제거 + ④ 전송 중단 | ④ · ⑤ · ⑧ · ⑩ · ⑫ | 안분 모드를 본문 술어로 다시 가려야 한다. 미측정 소비처가 undefined를 받는다 |
| (c) | 유지 + 안내 | ⑤ | 쓰이지 않는 칸 요구와 중복 그리기가 남는다 |

### 6.4 변경 ((a) 기준 · PR 1개)

| 파일 | 변경 |
|---|---|
| `lib/calc/bundled-sale-mode.ts` | `bundleTransferStdIsApportionKey(form?)` = form 있음 ∧ 자산 ≥ 2 ∧ !`isFullFractionalBundle(assets, assetSplitMode)` ∧ `effectiveBundledSaleMode(form) === "apportioned"`. `engine-std-price-at-transfer.ts`의 **:60-62만** 이 헬퍼로 바꾼다. :63(`transferType !== "burdened_gift"`)은 그대로 둔다 — 헬퍼에 넣지 않아야 동작이 불변이다. `isFullFractionalBundle`은 `transfer-tax-api-helpers`에서 가져오는데, 순환 import가 없는지 확인 필요 |
| `lib/calc/building-std-two-parts.ts` | ① 새 술어 `buildingStdOwnerSplitTransferApplies(asset)` = 건물 · 매매 · 부담부증여 아님 · `selfOwns ≠ both` · `!isSeparateAcquisition` · `useEstimatedAcquisition` · `!phdFlagEffective`. ② `withBuildingStdTotals(prev, patch, opts?)` — 양도시 쪽 = 기존 술어 ∨ (새 술어 ∧ !opts.transferTotalIsApportionKey). 다른 호출처 `BurdenedGiftTrancheBasisBlock.tsx:64`는 opts가 없어도 부담부증여라 새 술어에 걸리지 않는다. ③ `buildingStdTransferPartsError` 본문(:149-154)을 내부 함수로 빼고, 새 export `buildingStdOwnerSplitTransferError`가 같은 본문을 쓴다. **기존 `buildingStdTransferTwoPartsApplies`는 넓히지 않는다** — 호출처가 `CompanionSaleModeBlock.tsx:328` · `validate-asset.ts:428` · `validate-bg.ts:598`이다 |
| `components/calc/transfer/CompanionAssetsSection.tsx:146` | `withBuildingStdTotals(base, rawPatch, { transferTotalIsApportionKey: bundleTransferStdIsApportionKey({ assets, bundledSaleMode, assetSplitMode: splitMode }) })` — 같은 이벤트 안의 파생 기록이다. props :22·:67은 이미 있다 |
| prop 경로 (4단계) | `CompanionAssetCard.tsx:468` → `asset-sections/AssetSectionAcquisition.tsx:202` → `CompanionAcquisitionCauseSection.tsx:238` → `CompanionAcqPurchaseBlock.tsx:537` → `CompanionAcqStdPriceSection`. `GeneralBuildingAcquisitionCards.tsx:376`(:94에서 그려짐)도 `CompanionAcqPurchaseBlock`을 그린다 — 기본값 false로 두면 된다 |
| `components/calc/transfer/CompanionAcqStdPriceSection.tsx:319-366` | 새 술어 ∧ 안분 키 아님이면 `StandardPriceInput` 대신 `BuildingStdTwoPartsTotal`(testId `owner-split-std-total-transfer` → `-value`/`-legacy`)과 안내 「양도시 토지 공시지가·건물 기준시가는 위 ④ 양도가액 구분 카드에서 입력합니다」를 그린다 |
| `lib/calc/transfer-tax-validate-acquisition.ts:566-574` | :572 앞에 `buildingStdOwnerSplitTransferError(asset, label, bundleTransferStdIsApportionKey(form))`를 넣는다. `form`은 선택 인자다(:131) — 헬퍼가 undefined를 받아야 한다. 690줄 → 약 696줄 |
| ④ · ⑩ · ⑫ · 엔진 | 변경 없음 |

**합계 계산 정합**
- 합계의 토지분은 `buildingTransferLandStd` = `calcLandStdPriceAtAcq` → `multiplyByArea`다.
- ④의 토지분은 `resolveLandStdAtTransfer`(`transfer-tax-split-acq-mode.ts:706-717`, `multiplyByArea`)다. 둘은 같은 곱셈이다.
- 다만 ④는 ㎡당 값이 없으면 저장된 `landStandardPriceAtTransfer`로 후퇴하고, 합계는 후퇴하지 않는다. 그래서 ㎡당 값 없이 토지분만 저장된 옛 자산은 새 ⑧이 ㎡당 칸을 요구한다(확인 필요 — 이런 저장값이 실제로 있는지).

**모드 전환**
- `withBuildingStdTotals`는 부분 키가 바뀔 때만 총액을 쓴다(:110-113).
- 안분 모드에서 `StandardPriceInput`으로 토지분만 넣은 뒤 구분 기재로 바꾸거나 자산을 지우면, ⑧ 「합과 다름」이 건물분 칸을 지목한다. 칸 하나를 다시 입력하면 풀린다. 막다른 길은 아니다.
- 반대로 구분 기재 → 안분으로 바꾸면 총액(= 합)이 안분 키로 남는다.

### 6.5 사용자 결정

**Q-1 고치는 방식 — 관례 적용(확인만)**
- 합계 읽기 전용 + 같은 이벤트 안 파생 기록은 F-2·PR-1~3·#4668과 같은 사용자 결정 관례다. (a)로 진행한다.
- 반대할 때만 알려 달라. (b)·(c)는 13.3 표의 위험 때문에 추천하지 않는다.

**Q-2 옛 저장값 — 관례 적용(확인만)**
- 옛 총액만 저장된 값은 ⑧이 막는다(Q-4 a 관례). 건물분 칸을 지목한다.

**Q-3 범위 — 결정 필요**

| 안 | 내용 |
|---|---|
| **(a) 추천** | building_only · land_only 둘 다 넣는다. 둘 다 V7·⑫가 이미 부분 칸을 요구하므로(M-5′) 새 입력 부담이 없다. 일괄양도 안분 모드(M-8)는 빼고 지금 위젯을 유지한다 → V-5와 함께 별건 |
| (b) | building_only만 |
| (c) | 안분 모드까지 넣는다 — 안분 키가 토지분 + 건물분으로 바뀌어 세액이 달라진다(M-8 규모). 먼저 안분 키를 정해야 한다 |

**Q-4 양도시 감정평가가액 basis 예외 — 결정 필요**

| 안 | 내용 |
|---|---|
| **(a) 추천** | 합계용 토지 ㎡당 공시지가 요구를 유지한다. 칸은 화면에 있고 조회할 수 있다. 지금 총액을 요구하는 것과 부담이 같다. 한계로 적는다 |
| (b) | ⑧·⑫ 둘 다 면제한다(⑫ 변경 동반) |
| (c) | 이 경우만 종전 총액 칸을 유지한다 |

### 6.6 검증 계획

1. **anchor** `__tests__/calc/building-std-owner-split-transfer-total.anchor.test.ts`(⑧ → ④ → route).
   - T1 building_only 합계 「340000000」 · ⑧ null · 결정세액 **10,908,917**
   - T2 land_only **213,686,506**
   - T3 옛 총액 300M → ⑧ `buildingStandardPriceAtTransfer`
   - T4 건물분 빈칸 → 같은 칸
   - T5 일괄양도 안분 → 총액 덮어쓰지 않음 · 세액 그대로
   - T6 감정평가 basis · 토지 칸 비움 → ⑧ `standardPricePerSqmAtTransfer`
   - T7 F-2 대조 243,907,112
   - T8 `validateAssetAcquisition`을 form 없이 불러도 throw하지 않음
   - 수정 전 실패 확인: T1·T2(⑧ `standardPriceAtTransfer`) · T3(통과해 버림)
2. **DOM anchor**: 소유자 분리 매매 환산에서
   - `data-field="standardPriceAtTransfer"` 0개(D-1 수정 전 1개)
   - ㎡당 3,000,000 입력 칸 1개(수정 전 2개)
   - `owner-split-std-total-transfer-value` 「340,000,000원」
   - 대조: 안분 모드면 `StandardPriceInput`이 남는다
3. **뮤테이션**: 새 술어 · 기록 분기 · ⑧ 「합과 다름」 · 안분 키 제외 · ⑤ 분기를 하나씩 끄고, 각각 어떤 테스트가 잡는지 확인한다(초안과 같음).
4. **E2E** OT-1: 축 A 카드에 입력 → ③ 합계 「340,000,000원」 → request body `standardPriceAtTransfer: 340000000`. 세액은 단언하지 않는다(DB 세율 의존).
5. **기존 시료**: grep 후보 21파일 중 실제로 「합과 다름」에 걸리는 수는 실행으로 확정한다.

### 6.7 확인 필요

- 술어에 `acquisitionCause === "purchase"`만 넣을지. `CompanionAcqPurchaseBlock`은 `d2On`·`buildingCarryoverOn`일 때도 그려진다(`CompanionAcquisitionCauseSection.tsx:237`). 그 경우 총액 칸이 남는지 재지 않았다.
- 엔진 소비처 중 이 경로에서 총액을 읽을 수 있는 곳(미측정):
  - 증축 §114의2 분모 `transfer-tax-building-penalty.ts:91-101` — 증축 표본은 가산세 0이라 닿지 않았다
  - §164⑧ `transfer-tax-same-period-step.ts:67`
  - §164⑨ `transfer-tax-expropriation-valuation.ts:424-444`
  - `transfer-tax-lthd.ts:647` · `transfer-tax-finalize.ts:253` · `self-farming-reduction.ts:362` · `transfer-tax-reductions-calc.ts:260,505`
  - (a)도 이 값들을 「입력값 → 합」으로 바꾸므로, 닿으면 세액이 바뀐다.
- `bundled-sale-mode.ts` → `transfer-tax-api-helpers` import에 순환이 없는지.
- 일괄양도 안분 모드에서 소유자 분리 자산의 안분 키(Q-3 c · V-5).
- ㎡당 값 없이 `landStandardPriceAtTransfer`만 저장된 옛 자산이 있는지(새 ⑧이 ㎡당 칸을 요구한다).
- M-3·M-4·M-6·M-7·M-9·M-10은 초안 probe에만 근거한다(이번 검증에서 다시 돌리지 않음).

### 6.8 구현 (2026-12-24)

Q-1~Q-4 모두 (a). V-2(§5.8) 브랜치 위에 쌓았다. **엔진·④·⑨~⑭는 바꾸지 않았다**(§6.3 (a)). 기준 HEAD `ef048feb2`.

**바꾼 파일**

| 파일 | 변경 |
|---|---|
| `lib/calc/bundled-sale-mode.ts` (29 → 47줄) | `bundleTransferStdIsApportionKey(form?)` = form 있음 ∧ 자산 ≥ 2 ∧ ¬축 B(`isFullFractionalBundle`) ∧ 실효 결정방식 「안분」. 부담부증여 제외는 넣지 않았다(④가 따로 본다). import는 `transfer-tax-api-asset-basics` 하나(§6.4 초안의 `transfer-tax-api-helpers`가 아니라 정의 파일). 파라미터 타입을 `AssetForm`으로 import하면 순환 1건이 늘어(madge 1,134 → 1,135 · `calc-wizard-asset` ↔ `bundled-sale-mode`) `Parameters<typeof isFullFractionalBundle>[0]`로 바꿨다 |
| `lib/calc/engine-std-price-at-transfer.ts` | `:59-64`의 앞 세 조건만 헬퍼로 바꿨다. `primary.transferType !== "burdened_gift"`는 그 자리에 그대로 둔다(동작 불변 — 뮤테이션 M12로 확인) |
| `lib/calc/building-std-two-parts.ts` (332 → 370줄) | ① `buildingStdOwnerSplitTransferApplies` — 건물 · 매매 · 부담부증여 아님 · `selfOwns ≠ both` · `!isSeparateAcquisition` · 환산 · `!phdFlagEffective`. ② `TotalsOpts = PosOpts & { transferTotalIsApportionKey? }` · `withBuildingStdTotals` 양도시 갈래 = 기존 술어 ∨ (새 술어 ∧ ¬opts.transferTotalIsApportionKey) — **게이트는 V-6 갈래에만**(§1.C). ③ `buildingStdTransferPartsError` 본문을 내부 `transferPartsError`로 빼고 새 `buildingStdOwnerSplitTransferError(asset, label, transferTotalIsApportionKey)`가 같이 쓴다. 기존 `buildingStdTransferTwoPartsApplies`는 넓히지 않았다. **새 import 없음** |
| `lib/calc/transfer-tax-validate-acquisition.ts` (698 → 703줄) | 「4) 환산취득가 — 기준시가」 블록에서 양도시 총액 요구 바로 앞에 `buildingStdOwnerSplitTransferError(asset, label, bundleTransferStdIsApportionKey(form))`. `form`이 없으면 안분 키 아님으로 본다 |
| `components/calc/transfer/CompanionAssetsSection.tsx` | 렌더 값 `transferStdIsApportionKey` = 헬퍼({ assets, bundledSaleMode(실효), assetSplitMode: splitMode ≠ none }) → 카드로 내림. `updateAsset`은 같은 헬퍼를 `assetsRef.current`로 불러 `withBuildingStdTotals`에 넘긴다(같은 이벤트 안 파생 기록) |
| prop 경로 4단계 | `CompanionAssetCard` → `AssetSectionAcquisition` → `CompanionAcquisitionCauseSection` → `CompanionAcqPurchaseBlock`(`BlockProps.transferStdIsApportionKey`) → `CompanionAcqStdPriceSection`. `GeneralBuildingAcquisitionCards`의 `CompanionAcqPurchaseBlock`은 넘기지 않는다(기본 false · 일반건물이라 새 술어가 거짓) |
| `components/calc/transfer/CompanionAcqStdPriceSection.tsx` (376 → 395줄) | 양도시 블록: `twoParts` 다음에 `ownerSplitTotal`(새 술어 ∧ ¬안분 키) 분기 — `StandardPriceInput` 대신 안내(`owner-split-std-total-transfer-note` 「양도시 토지 공시지가·건물 기준시가는 위 「양도시 기준시가 (§99①1호 가목·나목)」 카드에서 입력합니다 — 이 합계는 그 두 칸으로 계산합니다.」) + `BuildingStdTwoPartsTotal`(testId `owner-split-std-total-transfer`) |
| `components/calc/transfer/BuildingStdTwoPartsTotal.tsx` | `partsWhere` prop(기본 「아래 두 칸」) — 옛 총액 안내 문구의 칸 위치. 소유자 분리는 두 칸이 위 축 A 카드에 있어 「위 카드의 두 칸」 |

**착수 전 실측 (probe `_probe-v6-base` · `_probe-v6-consumers` · `_probe-v6-dom` · 실행 뒤 삭제 · 세율 mock)**

- 기준값(수정 전 코드) — §6.1과 같은 시료: M-1 건물만 10,908,917 · M-2 토지만 213,686,506(총액 300M/340M/900M 모두 같음) · 빈칸 ⑧ `standardPriceAtTransfer` · ⑫ 400 · F-2 243,907,112 · 일괄양도 안분(토지 동반 2020 매수 1억 · 계약 10억) 건물만 키 300M 131,429,765 / 340M 121,080,500 / 900M 50,906,865 · 토지만 300M 239,504,153 · 구분 기재(6억/4억) 건물만 300M = 900M = 98,312,118 · 감정평가 basis(건물만 · 토지 5억/건물 7억) ㎡당 칸 비움·3M·6M 모두 115,934,667 · ⑧ 통과.
- **§6.7 엔진 소비처 — 「사용자 입력 → 합」으로 바뀌어도 세액 변화 없음(실측).** 건물만·토지만 × {기본 · 증축 2023-03-01(100㎡ · 증축 취득시 기준시가 2천만) · 신축 2023-03-01 · 수용(보상 2,000,000/㎡ · 보상기초 2,500,000/㎡ · 분리 보상 총액 2억/2.5억) + §77(현금 10억) · 수용(감면 없음) · 공매·경락(2억)} × 총액 300M/340M/900M: 18행 모두 결정세액·가산세·감면세액이 총액과 무관했다(예: 건물만 증축 `penaltyTax` 2,941,176 · 신축 735,294 · 수용 §77 9,272,580/감면 1,636,337 · 토지만 수용 §77 177,958,530/감면 31,404,446). §164⑧(같은 조정기간 · 양도시 부분 = 취득시 부분 · `sapEnabled`)도 총액 10M(토지분만)·15M(합) 둘 다 결정세액 0. 증축 §114의2 분모(`resolveExtensionPenaltyBase`가 `standardPriceAtTransfer`를 읽는다)도 이 경로에서는 결과가 같았다 — 소유자 분리는 분리 경로가 가산세를 따로 구한다(코드 미추적 · 결과만 실측). 임대 §97 계열·자경 §69는 자산 종류 게이트로 건물에 닿지 않는다(코드 판독).
- DOM(수정 전, `CompanionAcquisitionCauseSection` 렌더): 건물만·토지만 × 양도가액 안분 방식 3종(기준시가 비율 · 구분 기재 · 감정평가) 모두 축 A 카드(`split-sale-std-card`)가 있고 ③에 `data-field="standardPriceAtTransfer"` 1개 · ㎡당 3,000,000 입력 2개(D-1 재현). 감정평가 basis에서도 축 A 카드의 토지 칸은 화면에 있다(Q-4 a 전제 확인).

**검증**

- anchor `__tests__/calc/building-std-owner-split-transfer-total.anchor.test.ts` 15건(⑧ → ④ → route): T1 건물만 총액 「340000000」 · ⑧ null · 본문 340,000,000 · 10,908,917 · T2 토지만 213,686,506 · T3 옛 총액 300M → ⑧ `buildingStandardPriceAtTransfer` 「합계가 토지분 + 건물분과 다릅니다」 · T4 건물분 빈칸 → 건물분 칸 · 토지 빈칸 → `standardPricePerSqmAtTransfer`(두 소유 모두) · T5 안분 모드 건물만·토지만 — 키 300M 유지(부분 칸을 다시 고쳐도) · ⑧ 통과 · 131,429,765 / 239,504,153(수정 전과 같음) + 헬퍼 판정(구분 기재·단건·축 B·form 없음 false · 증환지 증가분 true) · T6 감정평가 basis 토지 칸 비움 → ⑧ `standardPricePerSqmAtTransfer`(Q-4 a) / 입력 → 340M · 115,934,667 · T7 F-2 243,907,112 · T9 `transferTotalIsApportionKey: true`여도 F-2 매수 건물 키는 합으로 기록(§1.C · BA-1 회귀) · T10 구분 기재 98,312,118 · T11 술어 범위(실지·부담부증여·별개 취득·증여·양쪽 소유·주택 거짓) · T12 안분 → 구분 기재 전환: 남은 300M은 ⑧이 건물분 칸 지목 → 건물분 다시 입력하면 340M · ⑧ 통과 · T8 `validateAssetAcquisition` form 없이 throw 없음 · 옛 총액은 「합계」 오류.
  - **수정 전 코드에서 먼저 실행**(새 심볼은 지역 대역으로 바꾼 사본): **11건 실패** — 동작 실패 9(T1·T2 총액 "" · T3 ⑧ 통과 · T4 ⑧ `standardPriceAtTransfer` · T6 둘 · T10 · T12 · T8) + 새 심볼 없음 2(헬퍼 · T11). 4건 통과(T5 둘 · T7 · T9 — 대조).
- DOM `__tests__/components/owner-split-std-total-transfer.anchor.test.tsx` 11건: D1 건물만·토지만 × 안분 방식 3종 — `data-field="standardPriceAtTransfer"` 0 · ㎡당 칸 1 · 합계 「340,000,000원」 · 안내가 축 A 카드를 가리킴 · D2 옛 총액 300M → 「—」 · 안내 「300,000,000원」 「위 카드의 두 칸」 · D3 `transferStdIsApportionKey` → 종전 위젯(총액 칸 1 · ㎡당 칸 2) · D4 대조(F-2 두 칸 블록 · 실지취득 칸 없음) · D5 배선(실제 `CompanionAssetsSection`): 구분 기재에서 축 A 건물분 45,000,000 입력 → 저장 총액 345000000 · 합계 「345,000,000원」 / 안분에서 같은 입력 → 키 300M 유지 · 종전 위젯. **수정 전 소스로 되돌려 실행: 8건 실패**(D1 6 · D2 · D5 구분 기재), 3건 통과(D3 · D4 · D5 안분 — 대조).
- E2E `e2e/building-std-owner-split-transfer-total.spec.ts` OT-1(건물만 · 매매 환산 · 축 A 건물분 입력 → ③ 합계 「—」 → 「340,000,000원」 · 카드 안 `data-field="standardPriceAtTransfer"` 0 · 저장 총액 340000000 · 계산 요청 본문 `standardPriceAtTransfer` 340,000,000): 수정 전 소스로 실행하면 실패(③에 종전 「양도시 기준시가 (원) *」 위젯 · 합계 요소 없음) · 수정 후 통과.
- 뮤테이션 13종 모두 catch(원복 후 diff 확인): M1 새 술어 끔 → 18건 · M2 기록 분기 끔 → T1·T2·T6·T10·T12·D5 · M3 ⑧ 호출 끔 → T3·T4·T6·T12·T8 · M4 기록의 안분 키 제외 끔 → T5 둘·D5 안분 · M5 ⑤ 분기 끔 → D1 6·D2·D5 · M6 opts 게이트를 ∨ 전체로 → T9 · M7 ⑤ 안분 키 prop 무시 → D3·D5 안분 · M8 ⑧ form 판정 끔 → T5 둘 · M9 헬퍼 축 B 조건 제거 → 헬퍼 테스트 · M10 `CompanionAssetsSection` → 카드 배선 끊음 → D5 안분 · M11 「합과 다름」 제거 → T3·T12·T8 + 기존 K2 · M12 `engine-std-price-at-transfer` 헬퍼 갈래 끔 → 기존 `transfer.route.primary-apportion-key-std`·`engine-std-price-at-transfer`·`rental-proration-std-price-validate` anchor 다수 · M13 술어의 `!isSeparateAcquisition` 제거 → T11.
- madge: 변경 전 이 HEAD 실측 **1,134건** · `building-std-two-parts` 포함 4건 · `bundled-sale-mode` 포함 0건 → 변경 후 1,134 · 4 · 0(지시서 기준선 1,133은 이 HEAD에서 1,134로 쟀다 — 변경 전후 같음).
- `npx tsc --noEmit` 0건 · eslint(변경·신규 파일) 0건.
- 회귀: `__tests__/{calc,components,api,lib,stores,tax-engine}` 5,844파일을 150파일 청크 39개로 실행 — **실패 0**(5,843파일 통과 · 1파일 skip · 75,893건 통과 · 14 skip · 307 todo).
- E2E 회귀(E2E_PORT=3101 · `--retries=0`): 새 OT-1 + 소유자 분리(`selfOwns`)를 시드하는 spec 전부(18개)와 `building-std-apportioned-two-parts`(BA-1~3) · `bundled-apportion-key-gb-cb` · `sale-split-unentered-notice` · `transfer-sidebar-asset-kind-amounts` — 첫 실행 77건 중 1건 실패(`transfer-self-owns-filing-form` — 아래 시료 표) → 시드 수정 후 그 spec 포함 나머지 11 spec 116건 통과(앞 실행의 76건 통과분과 합쳐 192건). `transfer-validation-field-jump`(입력칸 이동 전수): 812 통과 · 20 skip(기존) · 3 타임아웃(감면 행 `new_99_3`·`unsold_98_6`·`unsold_98_7` — 30초 대기 초과) → 그 3건을 `-g`로 단독 재실행하니 통과(같은 이름 7건).

**갱신한 기존 시료(Q-2 a — 옛 저장 모양이 새 ⑧에 막힌다)**

vitest 시료는 0건이었다(§6.6-5 grep 후보 21파일 포함 — 회귀 전 파일 통과). E2E 1건:

| 파일 | 왜 막혔나 | 바꾼 것 | 단언 |
|---|---|---|---|
| `e2e/transfer-self-owns-filing-form.spec.ts` | 건물만 소유 · 매매 환산 시드가 양도시 토지분을 `landStandardPriceAtTransfer: 240,000,000`(총액)만으로 넣고 ㎡당 공시지가·양도 면적이 없다 → 새 ⑧ `standardPricePerSqmAtTransfer`(「양도시 토지 공시지가(원/㎡)와 토지 면적을 입력하세요」)에서 멈춰 결과 화면이 뜨지 않았다(§6.7 「㎡당 값 없이 토지분만 저장된 옛 자산」의 실제 사례). 현재 화면은 토지분을 ㎡당 × 면적으로만 쓴다(`TransferLandStdFields.writeLandStd`) | `standardPricePerSqmAtTransfer: "2400000"` · `transferArea: "100"` 추가(2,400,000 × 100 = 240,000,000 = 기존 토지분 · 총액 300M = 240M + 60M) | 그대로(토지 컬럼 미표시 · 합계 = 건물분) |

**§6.4 초안과 다른 점**
- 헬퍼 import는 `transfer-tax-api-helpers`가 아니라 정의 파일 `transfer-tax-api-asset-basics`(재수출 경유를 피함). 파라미터 타입도 `AssetForm` import 대신 구조 타입(순환 +1 회피 — 실측).
- `BuildingStdTwoPartsTotal`에 `partsWhere` 추가 — 옛 총액 안내의 「아래 두 칸」이 소유자 분리에서는 위 카드라 틀린 위치를 가리켰다.
- ⑧ 위치는 「취득 당시 기준시가」 요구 **뒤**, 「양도 당시 기준시가」 요구 **앞**(§6.4 「:572 앞」과 같은 자리).

**남은 확인 필요**
- 일괄양도 안분 모드의 소유자 분리 건물 안분 키(V-11 · Q-3 a로 제외 유지) — 이 모드에서는 ③ 종전 위젯과 판매 블록이 같은 총액 필드를 함께 그린다(D5 안분 · 종전과 같음).
- 감정평가가액 basis(건물만)에서도 합계용 토지 ㎡당 공시지가를 요구한다(Q-4 a 한계) — 그 값은 계산에 쓰이지 않는다.
- 모드 전환: 안분 → 구분 기재로 바꾸면 남은 키(토지분만 등)는 ⑧ 「합과 다름」이 건물분 칸을 지목한다(T12 — 막다른 길 아님). 구분 기재 → 안분이면 합이 키로 남는다(종전 「총액 = 사용자 입력」과 다를 수 있다 · 안분 키 값 자체는 V-11).
- ⑤·기록은 `splitMode`(Step1 state)로, ⑧은 `form.assetSplitMode`로 축 B를 판정한다. Step1이 모드 변경 때 `assetSplitMode`를 쓰므로 보통 같지만, 저장된 선택이 없는 옛 폼에서 「companion 화면 · 전 자산 지분」이면 ⑤는 안분 키 아님 · ⑧은 축 B로 읽을 수 있다(재지 않음).
- `CompanionAcqPurchaseBlock`이 D2·P4 B(`d2On`·`buildingCarryoverOn`)로 열리는 비매매 경로는 새 술어(매매만)가 거짓이라 종전 위젯 그대로다. `landCauseMixActive` 주석상 소유자 분리와 상호 잠금이지만 화면 실측은 하지 않았다(§2.B-4 그대로).
- ㎡당 값 없이 `landStandardPriceAtTransfer`만 저장된 옛 자산은 새 ⑧이 ㎡당 칸을 요구한다(④·V7은 토지분 총액으로 후퇴 — 새 ⑧이 더 엄격하다). E2E 시드 1건이 이 모양이었다(위 표). 사용자 이력에 이런 저장값이 있는지는 확인 못 함 — 있으면 ㎡당 칸을 다시 입력해야 계산된다(Q-2 a 관례).
- 다건(합산 계산) 경로는 재지 않았다(§2.B-11).
- 별건(이번 PR 전부터 · probe 실측): 토지만 소유(land_only) 자산에 증축 2023 입력이 있으면 결과 `penaltyTax`가 2,941,176이다(건물만 소유와 같은 값 · 결정세액과는 별도 필드). 건물을 소유하지 않는 납세자에게 건물 증축 가산세(§114의2) 값이 잡히는 것이 맞는지, 그 입력 칸이 토지만 소유 화면에 보이는지(잔재로만 생기는지) **확인 필요**.

**리뷰 반영 (2026-12-24 · 확정 지적 2건 — 같은 결함)**

- 결함: 축 A 카드(`CompanionAcqDateSection` → 「양도시 기준시가 (§99①1호 가목·나목)」)는 「취득가액 산정 방식」 라디오보다 위에 있고 자산 기본값은 실지취득(`useEstimatedAcquisition: false`)이다. 그래서 보통 순서는 「부분 칸 → 환산 선택」이다. 그런데 V-6 기록 갈래는 `TRANSFER_KEYS`를 건드린 패치에서만 총액을 썼고, 환산 라디오 패치(`{ useEstimatedAcquisition: true }`)에는 부분 키가 없다. 그 결과 총액이 ""로 남고 ③ 합계는 「—」(안내 없음)였으며, ⑧은 건물분 칸을 지목하며 「전에 저장한 값이거나 공시지가 조회가 토지분만 쓴 값」이라는 틀린 사유를 댔다. 수정 전 재현: 새 anchor T13 4건 실패(총액 "" · 문구에 「전에 저장한 값」) · DOM 하네스 1건 실패 · E2E OT-2 실패(합계 「—」).
- 수정 `lib/calc/building-std-two-parts.ts` (370 → 378줄 · **새 import 없음**): `withBuildingStdTotals`에서 V-6 갈래가 부분 키 패치가 아니어도 「V-6 밖 → V-6 안」 진입 패치면 V-2 갈래처럼 다시 쓴다. 조건은 `ownerSplit`(= 새 술어 ∧ ¬`opts.transferTotalIsApportionKey`) ∧ 같은 `assetKind` ∧ `!buildingStdOwnerSplitTransferApplies(prev)` ∧ 기대값 ≠ ""이다. 진입 패치에는 환산 선택·같은 날·소유 구분·취득원인·양도유형·PHD 해제가 들어간다. 칸이 덜 찼으면 저장값을 그대로 두고 ⑧이 빠진 칸을 지목한다. 자산 종류 변경은 종전 원칙대로 쓰지 않는다(되돌리면 복원).
- ⑧ 문구: `transferPartsError`에서 총액이 비어 있고 부분은 다 찬 경우에는 「합계가 아직 기록되지 않았습니다. 토지 공시지가나 건물 기준시가를 다시 입력하면 합계(토지분 + 건물분)를 계산합니다」(`UNRECORDED`)를 쓴다. 옛 값이 남은 경우에만 `STALE`(「전에 저장한 값…」)을 쓴다. 지목 칸은 같다(`buildingStandardPriceAtTransfer`). F-2·부담부증여·V-5 양도시 절반도 같은 함수를 지난다. 취득시 절반(`buildingStdAcqPartsError`)·V-2(`derivedSaleStdKeyError`) 문구는 바꾸지 않았다.
- ⑤ `BuildingStdTwoPartsTotal`: 총액이 비어 있고 기대값이 있으면 「—」 아래에 안내(`{testId}-unrecorded` 「… 합계가 아직 기록되지 않았습니다. {partsWhere} 중 토지 공시지가나 건물 기준시가를 다시 입력하면 합계를 계산합니다.」 · amber 다크 짝)를 그린다. 공용 컴포넌트라 F-2 등 다른 합계에도 같은 조건으로 나온다.
- 남는 경로: 일괄양도 안분 → 구분 기재 전환이나 자산 삭제로 안분 키 상태에서 벗어나는 것은 폼 단위 변경이라 이 자산의 `updateAsset`을 지나지 않는다. 그래서 진입 기록이 없다. 남은 값이 「합과 다름」이면 ⑧ `STALE`이 건물분 칸을 지목하고(T12 — 이때 「전에 저장한 값」은 사실이다), 비어 있으면 `UNRECORDED` 안내가 나온다. 둘 다 부분 칸 하나를 다시 입력하면 풀린다(막다른 길 아님). 모드 전환 핸들러에서 쓰려면 기록 지점을 넓혀야 하므로 이번 수정에서는 하지 않았다.
- 테스트 (수정 전 실패 → 수정 후 통과)
  - anchor T13 5건(통과 20/20):
    - 건물만·토지만: 실지취득 부분 입력 → 환산 → 취득시 → 총액 340000000 · 취득시 15000000 · ⑧ null.
    - 취득일 다름 → 같은 날, 양쪽 소유 → 건물만: 진입 패치에서 340000000.
    - 대조(수정 전에도 통과): 덜 참 → "" · ⑧ 건물분 칸 · 안분 키 300M 유지 · 토지 → 건물 종류 변경 300M 유지.
    - 빈 총액 ⑧ 문구에 「전에 저장한 값」 없음.
  - DOM(통과 13/13):
    - D2b 빈 총액 → `-unrecorded` 안내 · `-legacy` 없음.
    - D5 실제 `CompanionAssetsSection`: 실지취득에서 축 A 건물분 입력(총액 "") → `input[type=radio][value=estimated]` 클릭 → `useEstimatedAcquisition` true · 총액 340000000 · 「340,000,000원」.
  - E2E OT-2(`e2e/building-std-owner-split-transfer-total.spec.ts`): 실지취득 시드 → 축 A 건물분 → 환산 라디오 → 「340,000,000원」 · 저장 총액 340000000. 진입 분기를 끈 사본에서는 「—」로 실패했다.
  - 뮤테이션: 진입 분기 끔 → T13 3 · D5 1 · OT-2 실패. 같은 `assetKind` 조건 제거 → T13 「쓰지 않는 경우」 실패. 둘 다 원복했다.
- 회귀
  - `scripts/test-graph-closure.mjs`로 고른 3,557파일(변경 두 파일 기준)을 450파일 청크 8개로 돌렸다. **실패 0**(48,476건 통과 · 4 skip · 307 todo).
  - E2E(E2E_PORT=3101 · `--retries=0`): 합계 testid를 쓰는 11 spec(OT-1·OT-2 포함 · `building-std-apportioned-two-parts` BA-1~3 · `building-std-two-parts` · `building-owner-split-std-parts` · `building-bg-std-parts` · `bg-axis-b-share-building-std-parts` · `building-land-sec164-button` · `carryover-building-owner-split-std` · `std-price-year-pre1985` · `transfer-bg-mixed-use` · `transfer-self-owns-filing-form`) 32건 통과.
  - `npx tsc --noEmit` 0건 · eslint(변경 파일) 0건.
  - madge는 새 import가 없어 다시 재지 않았다.

## 7. 검증 기록

- 2026-12-23 workflow `building-std-remaining-fix-plans`(run wf_7823a303-eb0) — 초안 4 · 적대 검증 4 · 상호작용 1. 검증 단계 판정: V-2 28건 중 반박 4 · V-5 28건 중 반박 8 · V-6 15건 중 반박 9 · V-7/8 26건 중 반박 4 — 반박된 주장은 각 절에서 정정·삭제·「확인 필요」로 강등했다.
- 인용 줄 번호의 기준 커밋은 각 절 첫머리에 적었다(대부분 3c39842fc — master 99cf562eb의 조상. V-6은 master 기준). 착수 시 `git grep`으로 다시 맞춘다.

