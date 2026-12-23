# 함께 양도 × 다필지 주 자산 — 총 양도비 몫 소실 · 결과 echo 역산 — 계획서

- 작성: 2026-12-23 · 상태: **v0.2 — Q-1 a · Q-2 a 확정(2026-12-23 사용자 결정) · 구현(§7)**
- 출발점: `parcel-asset-expense-hidden.plan.md` §3 범위 밖(「다필지 주 자산 + 함께 양도의 총 양도비 배분 미실측」) · 사용자 지시 「총 양도비 배분도 실측해」
- 검증 깊이: **L3**(F-1 세액)

## 1. 결함 2건

| # | 결함 | 영향 |
|---|---|---|
| F-1 | 총 양도비(폼 상단 · 자산 2건 이상에서만 보임)를 자산별 양도가액 비율로 나눈 뒤(「소득세법」 §100② 후단) 주 자산 몫을 자산 단위 `expenses`로 넘기는데(`app/api/calc/transfer/bundled-route.ts:242` `expenses: a.allocatedExpenses`), 다필지 엔진은 필지 칸만 읽는다(`multi-parcel-transfer.ts` · 분기 `transfer-tax-multi-parcel-branch.ts`) ⇒ **주 자산 몫이 사라진다**. 다른 자산에 다시 나눠지지도 않는다 | **세액 과대** |
| F-2 | 계산 후 집계 echo `resolveDisplayAcquisitionAndExpense`(`lib/tax-engine/transfer-tax-aggregate-display-echo.ts:76`)가 다필지 결과의 `parcelDetails`를 읽지 않고 취득가액을 자산 단위 칸(다필지면 0)에서, 필요경비를 「양도가액 − 취득가액 − 양도차익」으로 역산한다 ⇒ 다필지 주 자산 행이 **취득가액 0 · 필요경비 = 실제 취득가액**. 사이드바(실측)·집계 신고서 행이 같은 echo를 읽는다(신고서 화면은 미실측). 다건 route는 같은 이유로 다필지를 거부했다(`early-return-mixed-use-aggregate-audit.plan.md` F-2 · `transfer-tax-schema-multi-refines.ts:68-71`) — 함께 양도(단건 계산기)는 막지 않는다 | 표시(세액 불변) |

## 2. 실측 (route probe · master `b393371c8` 계열 · mock 세율)

주 자산: 토지 매매 2015 · 양도가 5억 · 취득가 1억(A는 단일, B·C는 필지 1개 실가 1억). 함께 양도: 토지 매매 2015 · 양도가 5억 · 취득가 3억.

| # | 총 양도비 | 주 자산 양도차익 | 다른 자산 양도차익 | 결정세액 | 계산 후 사이드바 주 자산(취득가 · 필요경비) |
|---|---|---|---|---|---|
| A 다필지 아님 | 1천만 | 395,000,000 | 195,000,000 | 158,700,000 | — |
| **B 다필지** | 1천만 | **400,000,000** | 195,000,000 | **160,260,000** | **0 · 100,000,000** |
| C 다필지 | 0 | 400,000,000 | 200,000,000 | — | — |

- B=C(주 자산)·B≠C(다른 자산): 총 양도비가 5백만씩 나뉘었고 주 자산 몫만 사라졌다.
- 계산 전 사이드바는 주 자산 취득가 100,000,000 · 필요경비 0(필지 칸)으로 맞다 — 계산 후 echo만 틀린다.

## 3. 결정 게이트

| Q | 쟁점 | 선택지 | 권장 |
|---|---|---|---|
| Q-1 ✅ a | F-1 총 양도비 몫 | **a 다필지 분기가 자산 몫을 필지 안분 양도가액 비율로 필지 양도비에 더한다**(§100② 후단 — 자산 간 배분과 같은 규칙 · 마지막 필지 잔액 흡수 · 필지별 §97②2호 단서 비교에 포함) · b 함께 양도 × 다필지 주 자산을 막는다(⑧·⑫ — 다건 route와 같은 선례) · c 다필지 주 자산이면 총 양도비 사용을 막는다(⑧ — 비우고 자산·필지 카드에 직접 입력) | a — 법령 규칙을 그대로 한 층 더 적용한다. b는 지원하던 조합을 끊는다. c는 공통 비용을 사용자가 손으로 나누게 한다 |
| Q-2 ✅ a | F-2 결과 echo | **a echo가 `parcelDetails` 합을 읽는다**(취득가액 Σ필지 취득가 · 필요경비 Σ(필지 expenses + 개산공제) — 사이드바 단건 분기와 같은 식) · b 그대로 둔다 | a — Q-1 b를 고르면 불필요 |

## 4. 설계 (권장안)

- Q-1 a: `MultiParcelInput`에 `commonTransferExpense?: number`(자산 몫) — 분기가 `effectiveInput.expenses`(함께 양도에서 `allocatedExpenses`)를 넘긴다. 엔진은 필지 안분 양도가액 비율로 나눠(`safeMultiplyThenDivide` · 마지막 필지 잔액) 필지 `transferExpense`에 더한다. 필지에 분리 필드가 없으면 분리 필드로 넣는다(swap 비교 가능). ⚠️ 단건(함께 양도 아님) 다필지에서 `expenses`가 0인지 확인 — ④는 다필지면 0을 보낸다(`transfer-tax-api.ts` `parcelModeActive`).
- Q-2 a: `resolveDisplayAcquisitionAndExpense`에 다필지 분기(`result.parcelDetails` 있으면 합).
- 결과 필지 내역(⑦): 필지 양도비에 공통 몫이 들어간 것을 행으로 표시(「총 양도비 몫」).

## 5. V-n

| ID | 항목 | 상태 |
|---|---|---|
| V-1 | 함께 양도 B 재현 | ✅ §2 |
| V-2 | 집계 신고서 화면(별지)의 다필지 행 표시 | ⏳ Do 첫 단계(Playwright) |
| V-3 | 지분 분할(축 B) × 다필지 주 자산 | ✅ 결함 없음 — §8 (2026-12-24 실측) |
| V-4 | 단건 다필지에서 자산 `expenses`가 늘 0인지(이중 가산 방지) | ✅ 화면 경로는 0 — 그러나 API 직접 호출 픽스처(`parcel-statement-gain-formula.anchor.test.ts`)가 필지 합계를 자산 `expenses`에도 실어 이중 가산됐다 ⇒ §7.1 설계 정정 |

## 6. 테스트 계획

- BX-1: B · 총 양도비 1천만 → 주 자산 양도차익 395,000,000 · 세액 158,700,000(A와 같음)
- BX-2: 필지 2개(양도가 3:2) → 몫 5백만이 3백만·2백만 · 필지 자체 양도비와 합산
- BX-3: 환산 필지 + 몫 → §97②2호 단서 비교에 포함
- BX-4: 단건 다필지(함께 양도 아님) 무변경
- BX-5: echo — 사이드바·집계 행 취득가 100,000,000 · 필요경비 = Σ필지

## 7. 구현 (v0.2 · 2026-12-23)

### 7.1 초판 설계 정정

초판(§4)은 다필지 분기가 `effectiveInput.expenses`를 공통 양도비로 넘기게 했다. **불완전했다** — 다필지 요청의 자산 단위 `expenses`는 필지 칸 합계와 겹칠 수 있다(API 직접 호출 픽스처 PF-1~5가 필지 경비 합 6,000,000을 자산 `expenses`에도 실어 4건 실패). ⇒ 함께 양도 route만 아는 **공통 몫**을 엔진 내부 전용 필드 `TransferTaxInput.parcelCommonTransferExpense`로 넘긴다(Zod에 없음 — 와이어 아님). 겸용(`withMixedUseCommonExpense`)·재개발(`withRedevCommonExpense`)·일반건물이 공통 몫을 각자 칸에 넣는 기존 패턴과 같다.

### 7.2 파일

- `app/api/calc/transfer/bundled-route.ts` — 다필지 주 자산이면 `parcelCommonTransferExpense: a.allocatedCommonExpense`(그 밖은 종전 `withCommonExpenseInDeclaredChannel`)
- `lib/tax-engine/types/transfer.types.ts` — 내부 필드
- `lib/tax-engine/transfer-tax-multi-parcel-branch.ts` — `commonTransferExpense: effectiveInput.parcelCommonTransferExpense`
- `lib/tax-engine/multi-parcel-transfer.ts` — `splitCommonTransferExpense`(필지 안분 양도가액 비율 · 마지막 필지 잔액) · `withCommonTransferExpense`(분리 필드로 더함 · 분리 필드 없던 실가 필지는 legacy `expenses`를 자본적지출 자리로 옮겨 보존) · `ParcelResult.commonTransferExpenseShare`
- `lib/tax-engine/transfer-tax-aggregate-display-echo.ts` — 다필지면 필지 합(취득가 Σ · 필요경비 Σ(expenses + 개산공제))
- `components/calc/results/transfer/ParcelDisclosure.tsx` — 「그중 총 양도비 몫」 행(환산 필지는 「개산공제만 공제」 문구)

### 7.3 검증

- anchor `__tests__/calc/bundled-parcel-common-expense.anchor.test.ts` BX-1~5: 다필지 주 자산 395,000,000 · 158,700,000(= 다필지 아님 · 종전 400,000,000 · 160,260,000) · echo·사이드바 100,000,000 · 5,000,000 · 필지 3:2 몫 · swap 포함 · legacy 보존
- 뮤테이션 5건(route 배선 · 분기 · 엔진 배분 · echo · legacy 보존) 전부 잡힘
- 회귀: 필지·함께 양도·echo·사이드바 관련 596파일 통과(PF-1~5는 §7.1 정정 후 통과)
- 미수행: 집계 신고서 화면 Playwright(V-2) — echo가 신고서 행의 소스라 같이 고쳐진다(코드 근거) · V-3 지분 분할 × 다필지

### 7.4 리뷰 게이트 (acquisition-cost-review · 2026-12-23)

BLOCK 0 · HIGH 0 · MEDIUM 0 · LOW 3. §100② 후단(KoreanLaw MCP 원문 — 2문) 안분 · 환산 필지 몫은 §97②2호 단서 비교에만(비다필지 환산 자산의 `withCommonExpenseInDeclaredChannel`과 일치) · 이중 계상 없음(화면 ④ 자산 `expenses` 0 · 내부 필드는 Zod·단건 route에 없음) · echo 항등식(손실·swap·③ 환산 필지) PASS. 리뷰 프로브: 필지 2(실가 60% · 환산 40%) + 컴패니언 — 실가 몫 3백만 차감 · 환산 몫 2백만은 단서 미성립으로 개산공제만(정상).

| LOW | 내용 | 처리 |
|---|---|---|
| 1 | 역방향 부수토지 분할(`splitCompanionIntoTwo`)이 내부 필드를 양쪽 카드에 복제 — `parcels` 자체도 복제하는 이미 틀린 구성이고 ⑧이 막아 화면 경로 미도달 | 기록 |
| 2 | 1990 전 상속·증여 ③ 환산 채택 실가 필지 × legacy `expenses`(분리 필드 없음) — 몫이 0이면 legacy 무시, 몫이 생기면 legacy가 단서 비교에 들어가는 불연속. 화면에는 legacy 입력 칸이 없어 미도달 | 기록 |
| 3 | 「§100② 후단」(새 문구) vs 기존 「후문」 혼용 — 법문상 후단이 맞다 | 전역 통일은 범위 밖 |

확인 필요: ~~V-3 지분 분할 × 다필지 주 자산~~(§8 해소) · 이월과세 증여 × 다필지는 echo가 이월과세 채택값을 우선해 이번 수정 효과가 없다(⑧ 차단 여부 미확인 — 기존 문제).

## 8. V-3 실측 — 지분 분할(축 B) × 다필지 주 자산 (2026-12-24)

화면 경로 그대로(⑧ `collectStepIssues` → ④ `callTransferTaxAPI` → route · mock 세율). 같은 토지 60%(주 자산) + 40%(함께 양도 · 매매 2018 · 취득가 3억 100% 기준) · `assetSplitMode: "fractional"` · 총 계약가 5억. 금액은 100% 기준 입력.

| # | 주 자산 60% | 주 자산 행(양도가 · 취득가 · 필요경비 · 양도차익) | 결정세액 | 판정 |
|---|---|---|---|---|
| S0 | 비다필지 매매 2015 · 1억 | 300,000,000 · 60,000,000 · 0 · 240,000,000 | 76,390,000 | 기준 |
| S1 | 다필지 필지 1개(같은 값) | 같음 | 76,390,000 | = S0 |
| S2 | 필지 2개(60㎡ 6천만 2015 · 40㎡ 4천만 2010) | 같음(필지 합 144M + 96M) | 73,471,600 | 손계산 일치 — 2010 필지 장특 30% vs 22%: 96,000,000 × 8% × 38% = 2,918,400 |
| S0e / S1e | 총 양도비 1천만 | 필요경비 6,000,000(함께 양도분 4,000,000) | 73,304,400 | = (#4700 몫 안분이 축 B에서도 동작) |
| S0x / S1x | 자산 칸 / 필지 칸 양도비 5백만 | 필요경비 3,000,000(× 60%) | 75,500,800 | = |
| S3 / S3p | 환산(취득시 100만/㎡ · 양도시 500만/㎡) | 취득가 60,000,000 · 개산공제 1,800,000 | 75,856,480 | = |
| S4p | 1988 상속 필지(평가액 8천만 · §164④ 1억) | 취득가 60,000,000 = max(48,000,000, 100,000,000 × 60%) | 69,094,000 | 손계산 일치(1988 보유 장특 30%: 240,000,000 × 8% × 38% = 7,296,000) |

- 필지 금액은 ④가 지분율을 곱해 보낸다(`buildParcelsPayload` `primaryFractional`). §164④ 가액만 100%로 보내고 엔진이 곱한다(`multi-parcel-sec163-9.ts:72` `applyRatio(sec164Full, ownershipRatio)`) — 개산공제 base(§164④ 100% × 3% × 지분율)와 같은 축이라 의도된 비대칭이다.
- 사이드바(계산 후)도 모든 사례에서 주 자산 행 = 위 표 취득가·필요경비.
- 결론: **결함 없음.** 코드 변경 없음.
