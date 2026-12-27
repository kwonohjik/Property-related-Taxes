# 수정 실행 계획 — 양도세 다주택 중과 전체 리뷰(2026-12-25)

- 대상: `docs/review/transfer-surcharge-2026-12-25/`의 보고서(`report.md`)와 보충(`addendum.md`)이 확정한 SR-01~SR-144, 144건.
- 결정: 같은 폴더 `decisions.md`의 Q-1~Q-54. 확정이며 다시 묻지 않는다. 보고서·보충의 권고와 다르면 결정이 우선한다.
- 기준: 소스는 master `e2238e328`. 워크트리 HEAD `edbba2ee9`는 그 위에 리뷰 문서 커밋 2개만 더한 것이다(`git log` 확인 — 소스 동일). 리뷰 기준 커밋은 `255876089`였다.
- 이 문서는 묶음 계획서 여섯 개([A](A.md) · [B](B.md) · [C](C.md) · [D](D.md) · [E](E.md) · [F](F.md))를 하나의 순서로 묶는다. 고칠 곳 · anchor · 문구 · 줄 수는 묶음 문서가 정본이고, 여기에는 순서 · 충돌 · 공통 규칙만 둔다.
- 이 단계에서 소스는 고치지 않았다. 산출물은 계획서와 `probes/<묶음>/`의 probe · 관측 기록뿐이다.

## 0. 요약

| 묶음 | PR | 항목 수 | 세액이 바뀌는 항목 | 판정 |
|---|---|---|---|---|
| A 카드만 선언 세대 · 주택 수 · 권리 · 12호 | A1 · A2 · A3 | 5 · 11 · 7 | SR-06 · 09 · 10 · 44 · 45 · 46 · 101 · 105 · 137 | 조건부 착수 |
| B 지역 데이터 · 한시 유예 · 결과 문구 | B1 · B2 · B3 | 11 · 6 · 8 | SR-07 · 47 · 49 · 107 · 110 | 조건부 착수 |
| C 장기임대주택 · 감면 · 혼인 합가 | C1 · C2 · C3 | 18 · 2 · 5 | SR-01 · 02 · 14 · 17 · 18 · 21 · 60 · 61 · 64 · 68 | 조건부 착수 |
| D 겸용주택 · 부수토지 | D1 · D2 · D3 | 14 · 1 · 6 | SR-03 · 04 · 22 · 23 · 27 · 28 · 136 · 140 | 조건부 착수 |
| E 연간 합산 · §104⑧ 완화 · 지방소득세 | E1 · E2 | 13 · 11 | SR-30 · 86 | 조건부 착수 |
| F 재개발 · 청산금 · 부담부증여 · 위기 취득 · 용도변경 | F1 · F2 · F3 | 10 · 12 · 4 | SR-08 · 33 · 34 · 35 · 36 · 52~56 · 93 · 144 | 조건부 착수 |

- PR은 17개다. 144건이 모두 어느 PR에든 들어 있다(§1.2, 스크립트 대조 — 빠진 것 0 · 겹친 것 0).
- 「이미 해결」로 빠지는 항목은 없다. 여섯 묶음 모두 리뷰 기준 커밋 뒤에도 결함 코드가 남아 있음을 지금 워크트리에서 다시 재현했다(각 묶음 문서 머리말).
- 「조건부」의 조건은 §4(공통 착수 조건)와 §6(결정이 없는 질문 10건)이다. 질문은 답이 없어도 착수할 수 있게 묶음마다 기본안이 정해져 있다.

## 1. 범위

### 1.1 하는 것과 하지 않는 것

- 하는 것: SR-01~SR-144의 수정 · 고지 · anchor. 결정 54건의 반영.
- 하지 않는 것
  - 이전 리뷰(`docs/review/multi-house-surcharge-2026-12/report.md` §3.1 · §5, `docs/00-pm/multi-house-surcharge-menu-review-fixes/`)에서 확정한 설계 가운데 `decisions.md`가 바꾸지 않은 것. 묶음 문서가 「그대로 둔다」로 적은 것: D-10 · C37 · MS-38 · 공고일 당일 포함(B), MS-09 · P-08-g(C), O-37 · O-48 · O-49 · O-50의 결론과 K-2(F), 2026-10-14 시나리오 B 결정(A).
  - `CURRENT_LAW_REVISION_LEVEL`(`lib/tax-engine/data/amendment-2027-notice.ts:355`, 지금 11)은 올리지 않는다(A §6 · E §0). 이 값은 2026.12.22. 공포 개정의 반영 수준 표지다. 다만 같은 파일 `:9` 주석은 「세액을 바꾸는 PR마다 1 올린다」고 적고 있어 두 서술이 어긋난다 — §7 확인 1.
  - 묶음 문서가 「범위 밖」으로 적은 관찰(§7).

### 1.2 SR ↔ PR 대조

`report.md` · `addendum.md`에서 뽑은 SR 번호 144개와 PR 항목 목록을 스크립트로 맞췄다. 관측값: 빠진 번호 없음, 두 PR에 든 번호 없음, 합계 144.

| PR | 건수 | SR 번호 |
|---|---|---|
| A1 | 5 | 9 · 10 · 11 · 62 · 63 |
| A2 | 11 | 6 · 40 · 42 · 43 · 45 · 97 · 99 · 100 · 101 · 102 · 103 |
| A3 | 7 | 41 · 44 · 46 · 98 · 104 · 105 · 137 |
| B1 | 11 | 7 · 47 · 48 · 106 · 107 · 108 · 109 · 110 · 111 · 116 · 143 |
| B2 | 6 | 49 · 50 · 112 · 115 · 117 · 118 |
| B3 | 8 | 113 · 114 · 130 · 131 · 132 · 133 · 134 · 135 |
| C1 | 18 | 1 · 2 · 13 · 14 · 15 · 16 · 17 · 18 · 19 · 20 · 21 · 64 · 65 · 67 · 68 · 69 · 70 · 141 |
| C2 | 2 | 12 · 66 |
| C3 | 5 | 60 · 61 · 128 · 129 · 142 |
| D1 | 14 | 3 · 4 · 22 · 23 · 24 · 25 · 26 · 71 · 72 · 73 · 74 · 75 · 76 · 77 |
| D2 | 1 | 136 |
| D3 | 6 | 5 · 27 · 28 · 29 · 139 · 140 |
| E1 | 13 | 30 · 31 · 32 · 78 · 79 · 80 · 81 · 82 · 83 · 84 · 85 · 86 · 87 |
| E2 | 11 | 57 · 58 · 59 · 120 · 121 · 122 · 123 · 124 · 125 · 126 · 127 |
| F1 | 10 | 33 · 34 · 37 · 38 · 39 · 89 · 90 · 91 · 95 · 138 |
| F2 | 12 | 8 · 35 · 51 · 52 · 53 · 54 · 55 · 56 · 92 · 94 · 119 · 144 |
| F3 | 4 | 36 · 88 · 93 · 96 |

## 2. 결정 반영 표 (54건)

| 결정 | 항목 | PR | 확정 내용(요지) |
|---|---|---|---|
| Q-1 | SR-1 | C1 | 결격에서 뺀다 + 확인 필요 |
| Q-2 | SR-3 | D1 | 1세대1주택 비과세가 적용될 때만 건물 전체, 그 밖은 주택분(단건만) |
| Q-3 | SR-4 | D1 | 유지 + 15호 확인 필요 고지 |
| Q-4 | SR-5 | D3 | ⑧·⑫에서 정착면적 필수 |
| Q-5 | SR-6 | A2 | 「소수지분」/「소유자로 봄」 둘만, 미선택은 ⑧·⑫ 차단 (권고와 다름) |
| Q-6 | SR-8 | F2 | 중과 전용 술어, 2022.10.21. 이후 계약은 양도일 현황 + 확인 필요 |
| Q-7 | SR-11 | A1 | 「이 화면에서 계산하지 않음」 안내 |
| Q-8 | SR-12 | C2 | 장기임대 선언 시 유형 필수(⑧·⑫) |
| Q-9 | SR-13 | C1 | 배제 유지 + ④ 의제 확인 필요 |
| Q-10 | SR-16 | C1 | 중과 유지 + 가목 입력 안내 |
| Q-11 | SR-23 | D1 | 건물 취득일부터(토지만 단기세율) + 확인 필요 |
| Q-12 | SR-26 | D1 | 겸용이면 12호 칸을 닫고 확인 필요 |
| Q-13 | SR-27 | D3 | 배율 초과분은 비사업용 토지 세율 + 장기보유특별공제 + 확인 필요 |
| Q-14 | SR-28 | D3 | ⑧에서 막고 겸용 대지면적에 합쳐 입력 |
| Q-15 | SR-29 · SR-140 | D3 | 「건물도 함께 양도합니까」 질문을 먼저, 아니오면 비과세·표2 닫음, 수용 예외 별도 |
| Q-16 | SR-30 | E1 | 가산율별로 따로 계산해 더함 + 확인 필요 |
| Q-17 | SR-33 | F1 | 유예 창 경계가 끼면 차단, 그 밖은 고지 |
| Q-18 | SR-34 · SR-138 | F1 | 토지만 출자 조합원 청산금은 주택 중과에서 뺌 + 비사업용 토지 확인 필요 고지 |
| Q-19 | SR-36 | F3 | 권리 수 칸을 더해 엔진에 실음 |
| Q-20 | SR-40 | A2 | 현행 유지 + §167의4③4호 확인 필요 |
| Q-21 | SR-41 | A3 | 고정 안내 + 결과 확인 필요 둘 다 |
| Q-22 | SR-42 | A2 | 칸 없이 안내 문구(2022.1.1. 이후 취득분만) |
| Q-23 | SR-43 | A2 | 가액기준 지역이면 ⑧·⑫ 필수 |
| Q-24 | SR-44 | A3 | 확인 필요만 |
| Q-25 | SR-45 | A2 | 13호·15호 판정은 비과세와 같은 제외 목록, 주택 수에만 재고 산입 + 고지 |
| Q-26 | SR-46 | A3 | 불성립 + 확인 필요 |
| Q-27 | SR-48 | B1 | 판정 현행 + 읍·면 확인 필요 고지 |
| Q-28 | SR-49 | B2 | 표 밖 조정대상지역은 4개월(나목 2026.5.10. 이후 계약은 2026.9.9.) |
| Q-29 | SR-51 | F2 | 결정 보류 — 현재 값 유지 + 확인 필요 |
| Q-30 | SR-52 | F2 | 그 행은 취득 경위를 봄(배제 + 안내) |
| Q-31 | SR-54 | F2 | 뺀다 — 집행기준 대상은 「주택」을 받은 경우 |
| Q-32 | SR-55 | F2 | 입주권을 받은 승계조합원은 배제하지 않음 + 확인 필요 |
| Q-33 | SR-56 | F2 | 특례 유지 + 「양도 예정 주택으로 바꿔 판정」 확인 필요 |
| Q-34 | SR-57 | E2 | 자동값 유지 + 고지 |
| Q-35 | SR-58 | E2 | 가산 없음 유지 + 고지와 ⑩ 적용 시 금액 병기 |
| Q-36 | SR-60 | C3 | 전액 §77만 자동 연결, 혼합 보상은 확인 필요 |
| Q-37 | SR-69 | C1 | 배제 유지 + 부칙 제4조① 확인 필요 |
| Q-38 | SR-73 | D1 | 현행 유지 + 유추 확인 필요 |
| Q-39 | SR-78 | E1 | 현행 유지 + 주석 |
| Q-40 | SR-79 | E1 | 하나라도 조정대상지역이면 같은 날 양도 차단 |
| Q-41 | SR-93 | F3 | 칸은 두고 부담부증여 채무액 부분 확인 필요 |
| Q-42 | SR-94 | F2 | 칸 안내와 결과에 기산 고지 |
| Q-43 | SR-97 | A2 | 10호 성립 유지 + 확인 필요 |
| Q-44 | SR-98 | A3 | 불성립 유지, 경고문 변경 |
| Q-45 | SR-105 | A3 | 주소 자동 판정이 있으면 라디오 읽기 전용, 고시 판정 사용 |
| Q-46 | SR-112 | B2 | 구현하지 않고 고지, 주석·문구 정정 |
| Q-47 | SR-120 | E2 | 결과에 확인 필요 고지만 |
| Q-48 | SR-122 | E2 | 계산 유지 + 근거와 확인 필요 |
| Q-49 | SR-124 | E2 | 유지(신고 단위 사실) |
| Q-50 | SR-128 | C3 | 시행 시점 안내 + 그 전 양도는 선언 시 확인 필요 |
| Q-51 | SR-129 | C3 | 중과 유지 + 구 5호 확인 필요 |
| Q-52 | SR-144 | F2 | 자가 재건축도 종전주택 취득일로 판정 + 판결 확인 필요 (권고와 다름) |
| Q-53 | SR-137 | A3 | 비교할 주소가 없으면 불성립 + 확인 필요, 다름이 확정되면 예외 |
| Q-54 | SR-136 | D2 | 당초 주택분은 취득일, 변경분은 용도변경일, 용도변경일 ⑧ 필수, 장특 기산은 그대로 |

- 권고와 다르게 정한 것은 Q-5 · Q-52 둘이다.
- 결정문을 묶음이 읽은 방식이 결과를 가르는 곳은 §6에 질문으로 올렸다(Q-17 · Q-18 · Q-25 · Q-45 · Q-51 · Q-54의 범위).
- 결정이 없는 90건은 묶음 문서의 「결정 없이 하는 것」 절에 이유가 있다(원문으로 정해짐 · 표시와 배선 · 안전망 anchor).

## 3. PR 순서

### 3.1 차례와 병행

같은 차례에 놓인 PR은 고치는 파일이 겹치지 않는다(§3.3의 대조). 다음 차례는 앞 차례가 master에 머지된 뒤 최신 master에서 시작한다.

| 차례 | PR | 먼저 있어야 하는 것 | 이 자리에 두는 이유 |
|---|---|---|---|
| 1 | **A1** ‖ **C3** ‖ **F1** | — | A1은 보고서 §5가 맨 앞에 둔 WP-1이고 `legal-codes/transfer-house.ts`(753줄)를 나눈다. C3 · F1은 A1과 겹치는 파일이 없다 |
| 2 | **B1** ‖ **D1** | A1(`transfer-house.ts` · `selling-house-12ho-9ho.ts`), C3(`transfer-tax-one-house-warnings.ts` · `transfer-tax-mixed-use-surcharge-judge.ts`), F1(`multi-house-surcharge.ts` · `transfer-tax-redevelopment-branch.ts`) | 지역 데이터(B1)가 A3 · B2의 판정 입력이다. D1은 high 2건(SR-03 · 04) |
| 3 | **A2** | A1, B1, C3, D1 | 열한 PR과 파일이 겹쳐 혼자 둔다 |
| 4 | **B2** ‖ **B3** | B1, A2(`multi-house-surcharge-exclusion.ts` · `types/multi-house-surcharge.types.ts` · `surcharge-price-criteria.ts` · `multi-house-surcharge-group-exclusion.ts`), D1(`transfer-tax-mixed-use.ts`) | 두 PR은 서로 겹치지 않는다(B §0) |
| 5 | **C1** ‖ **D2** | A2 · B2 · B3(중과 판정 파일 7개), D1 | C1은 high 2건(SR-01 · 02). D2는 D1 다음 |
| 6 | **A3** ‖ **D3** | A2, C1(`multi-house-surcharge-count.ts` · `transfer-tax-schema-sub.ts` · `transfer-tax-api-houses.ts`), D2(`transfer-tax-lthd.ts` · `types/transfer.types.ts`), F1(`transfer-tax-redevelopment.ts` · `engine-input.ts`) | A3은 B1의 소재지 판정 뒤에 TY-1~5를 잰다 |
| 7 | **C2** ‖ **F2** | C1, A3, D3(`transfer-tax-schema-household-refines.ts`), F1 | F2의 새 표지는 A3이 넘기는 `originQuestionOpen`을 탄다(A §6) |
| 8 | **E1** | B3(`MultiHouseSurchargeDetailCard.tsx` · `ValuationDetailCards.tsx` · `transfer-tax-split-rate.ts`), F1 · F2(`transfer-tax-surcharge-predicate.ts` · `MultiHouseSurchargeDetailCard.tsx`), D1(`transfer-tax-aggregate-helpers.ts`), D3(`bundled-split-helpers.ts` · `transfer-tax-aggregate-asset-records.ts`), A2(`transfer-tax-validate-step1.ts`) | `transfer-tax-aggregate-once.ts`(797줄)의 분리 커밋이 맨 앞에 있다 |
| 9 | **F3** | F2, E1(`transfer-tax-surcharge-predicate.ts`), A1(`LTHD_EXCLUSION_LABEL`을 양도일로 고르는 함수 · `pre-designation-contract-scope.ts`), A3 · C1(`transfer-tax-api-houses.ts` · `transfer-tax-schema-sub.ts`), D3(`transfer-tax-schema-base-shape.ts` · `route-property-input.ts`) | |
| 10 | **E2** | E1, F2(위기 취득 판정일 — SR-58 고지가 그 판정을 따른다), F3 · D3(`engine-input.ts`), B2 · B3(`transfer-tax.ts` · `transfer-tax-rate-calc.ts` · `legal-codes/surcharge-transition.ts`), C1(`swap-selling-house.ts`), C2(`transfer/multi/route.ts`) | |

- 한 줄로 세우면 A1 → C3 → F1 → B1 → D1 → A2 → B2 → B3 → C1 → D2 → A3 → D3 → C2 → F2 → E1 → F3 → E2다.
- 묶음 안 순서(A1 → A2 → A3, B1 → B2 · B3, C1 → C2, D1 → D2, E1 → E2, F1 → F2 → F3)는 묶음 문서와 같다.
- 병행은 「동시에 열어도 충돌이 없다」는 뜻이다. 메모리가 적은 환경에서는 한 번에 하나씩 해도 순서는 같다.

### 3.2 묶음 문서와 달라진 순서 근거 — E1과 F1

- E §5.3은 「`transfer-tax-aggregate-helpers.ts`의 `multiHouseByInput`을 F1(SR-34)도 고치므로 E1을 F1 뒤에 둔다」고 적었다. F 문서는 교차 검토에서 이를 정정해 **F1은 그 파일을 고치지 않는다**(F §2.2 · §8).
- 지금 코드 확인: `lib/tax-engine/transfer-tax-aggregate-helpers.ts:67-70`의 `isHousingLike`는 `housing` · `right_to_move_in` · `presale_right`뿐이고 `:137-143`의 `multiHouseByInput`이 그 값을 조건으로 쓴다. 재개발 APT는 이 조건문에 들지 않는다.
- 따라서 그 조건문을 고치는 PR은 E1(SR-84) 하나다. E1을 F1 뒤에 두는 이유는 `transfer-tax-surcharge-predicate.ts`(F1 · F2 · F3과 E1의 SR-79 문구)로 바뀐다. 순서 자체는 그대로다.
- 같은 파일 `:67`은 D1(SR-71)이 고친다. D1이 먼저다.

### 3.3 같은 파일을 여는 PR — 순서 고정

PR별 파일 목록 17개를 스크립트로 둘씩 맞췄다(겹치는 짝 71개). 셋 이상이 여는 파일과 줄 수가 큰 파일만 적는다. 줄 수는 지금 워크트리의 `wc -l` 값이다.

| 파일 | 지금 줄 수 | 여는 순서 | 메모 |
|---|---|---|---|
| `lib/tax-engine/multi-house-surcharge.ts` | 660 | F1 → B1 → A2 → B3 → C1 → A3 | 묶음 예상 합 약 710. A2는 고지 세 개를 새 파일에 모으고 호출만 둔다(A §3.7) |
| `lib/tax-engine/multi-house-surcharge-exclusion.ts` | 721 | A2 → B2 → C1 → A3 → F3 | A2 뒤 약 738. 750을 넘기는 PR이 분리 커밋을 먼저 둔다 |
| `lib/tax-engine/multi-house-surcharge-count.ts` | 608 | A2 → C1 → A3 → C2 | C1이 `isSoldWithin1YearOfCancellation`을 지우고 C2가 유형 없는 폴백(`:159-161` · `:238`)을 정리한다 |
| `lib/tax-engine/types/multi-house-surcharge.types.ts` | 1,147 | A2 → B2 → C1 → A3 → F2 | 타입 선언만 있는 파일 — 800줄 정책의 예외로 본다 |
| `lib/tax-engine/multi-house-surcharge-group-exclusion.ts` | 173 | A2 → B3 → C1 | 같은 줄(`:85` 근처)을 셋이 고친다 |
| `lib/tax-engine/legal-codes/transfer-house.ts` | 753 | A1(분리, 약 725) → B1 → A2 → B3 → F3 | A1의 분리가 먼저여야 뒤의 상수 추가가 800을 넘지 않는다 |
| `lib/calc/transfer-tax-api-houses.ts` | 550 | A1 → C1 → A3 → F2 → F3 | ④ 행 조립. 새 필드는 한 줄에 하나씩 더한다 |
| `lib/api/transfer-tax-schema-household-refines.ts` | 409 | A2 → C1 → D3 → C2 | ⑫ refine. 각 PR이 자기 refine을 따로 둔다 |
| `lib/api/transfer-tax-schema-sub.ts` | 583 | C1 → A3 → F3 | |
| `lib/tax-engine/transfer-tax-surcharge-predicate.ts` | 442 | F1 → A2(호출처 확인) → F2 → E1 → F3 | F 뒤 약 475~483 |
| `lib/tax-engine/transfer-tax.ts` | 773 | B1 → B2 → F2 → E2 | 이미 750 이상. §4.4 |
| `lib/tax-engine/transfer-tax-rate-calc.ts` | 781 | B3 → E2 | 두 PR 뒤 약 789. 795를 넘게 되면 `:595-627` 단기 문구 조립을 먼저 떼어 낸다(B §4.6 · E §3.6) |
| `lib/tax-engine/transfer-tax-mixed-use.ts` | 741 | D1 → B2 → D2 → F2 → E2 | 묶음 예상 증분 합(B2 +5 · D1 +4 · F2 +4 · E2 +7 · D2)으로 750을 넘는다. §4.4 |
| `lib/tax-engine/transfer-tax-mixed-use-exemption.ts` | 755 | D1 → A2 → D2 | 분리 계획이 둘이다. §3.4 ① |
| `lib/tax-engine/transfer-tax-mixed-use-surcharge-judge.ts` · `transfer-tax-judgment-steps.ts` · `transfer-tax-surcharge-house-set.ts` | — | C3 → D1(judge만) → A2 | C3과 A2가 같은 길로 표지를 하나씩 보낸다. §3.4 ② |
| `lib/tax-engine/transfer-tax-redevelopment.ts` · `-steps.ts` | 627 · — | F1 → B3 → D3 | D3의 `surchargeEcho`는 F1이 만든 판정 변수를 그대로 싣는다(D §6) |
| `app/api/calc/transfer/engine-input.ts` | 662 | F1 → D3 → F3 → E2 | ⑭ |
| `app/api/calc/transfer/route.ts` | 545 | D1 → A2 → C2 | |
| `app/api/calc/transfer/bundled-route.ts` | 549 | D1(`:183-203`) → D3(`:256`) | F1이 `:515-520`을 여는지는 F1 파일 목록에 없다 — D §6 표에만 있다. F1 구현 때 확인 |
| `lib/tax-engine/legal-codes/surcharge-transition.ts` | 131 | B2 → F2 → E2 | `legal-codes/transfer.ts`(785줄)는 어느 PR도 열지 않는다 |
| `components/calc/MultiHouseSurchargeDetailCard.tsx` | 249 | B3 → F2 → E1 | D1은 읽기만 한다 |
| `lib/tax-engine/transfer-tax-aggregate-helpers.ts` | 656 | D1(`:67`) → E1(`:137-143`) | §3.2 |
| `lib/tax-engine/transfer-tax-aggregate-once.ts` | 797 | E1(분리 먼저, 약 670) | 다른 PR은 열지 않는다 |

- 나중에 여는 PR은 최신 master에서 file:line과 줄 수를 다시 잰다. 묶음 문서의 줄 번호는 `e2238e328` 기준이다.

### 3.4 묶음 사이 충돌 — 한 PR이 다른 PR의 anchor · 문구 · 구조를 건드리는 곳

| # | 앞 PR → 뒤 PR | 무엇이 부딪히나 | 처리 |
|---|---|---|---|
| ① | D1 → A2 | `transfer-tax-mixed-use-exemption.ts`를 둘 다 나누려 한다. D1은 `deemedInput` 조립(`:371-404`)을, A2는 「중과 배제 ① 요소」(`:645-686`)와 반환값의 중과 항목을 옮긴다 | 이 순서에서는 D1이 자기 분리를 한다(D §2.1 「D1이 먼저면」). A2는 자기 변경 뒤 줄 수가 700 아래이면 커밋 5(분리만)를 건너뛴다 |
| ② | C3 → A2 | 혼인 의제 표지(C3)와 재고 의제 표지(A2)가 `transfer-tax-judgment-steps.ts` · 겸용 judge · house-set을 같은 길로 지난다 | A2가 C3의 배선 옆에 더한다. C3의 SR-61 anchor(C3-61a~i)가 A2 뒤에도 같은 값인지 A2에서 다시 돌린다 |
| ③ | A1 → B3 | `__tests__/api/transfer.route.no-roster-selling-std-price.anchor.test.ts`를 둘 다 고친다. A1은 SP-6 [N-1]을 뒤집고(양도 주택 행 1건 전송, 세액 1,141,772,500 불변) B3도 같은 파일을 연다 | B3은 A1이 바꾼 뒤의 단언 위에서 고친다 |
| ④ | A1 → D1 | A1이 카드만 적은 세대에도 양도 주택 행을 만들어 겸용 항목이 닿는 세대가 넓어진다 | D1 anchor에 「카드만 적은 세대」 한 줄을 더한다(D §0) |
| ⑤ | A1 → E2 | A1이 `surcharge-relief-scope.ts`가 읽는 주택 수 함수를 바꿔 SR-120 고지 조건이 함께 넓어진다(E §5.3) | E2의 SR-120 anchor에 카드만 세대 시료를 넣는다 |
| ⑥ | B1 → A3 | B1이 `populationDeclineLocationExcluded`(호출처 `multi-house-surcharge-12ho.ts:156`)를 고친다. A3의 TY-1~5가 같은 호출을 지난다 | A3이 B1 뒤 master에서 TY-1~5 기대값을 다시 잰다. §6 질문 2의 답도 이 값에 걸린다 |
| ⑦ | B1 → B2 · F1 | B1의 SR-07(덕양구 다섯 동)과 SR-108(지정된 적 없는 시·도 신뢰도 low → high)이 조정대상지역 판정을 바꾼다. B2의 유예 anchor와 F1의 유예 창 차단 시료가 그 판정을 입력으로 쓴다 | 이 순서에서 F1이 B1보다 먼저다. B1에서 F1의 새 anchor(F1-33 · F1-34 계열) 시료 소재지가 바뀐 코드에 걸리는지 확인한다 |
| ⑧ | B2 → E1 · F1 | B2(SR-49)가 표 밖 조정대상지역(기흥 · 구리 · 동탄구 등)에 4개월 유예를 세운다. E1의 유예 표시(SR-32)와 F1의 「유예 창 경계」 판정이 유예 성립 여부를 읽는다 | F1의 창은 양도일 구간(`SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW`)으로 정해져 지역과 무관하다(F §2.2). E1은 B2 뒤에 SR-32 anchor 시료를 표 밖 지역으로 하나 더 둔다 |
| ⑨ | B3 → 전체 | B3(SR-135)이 산식의 「(+중과 30%)」 표기를 「%p」로 바꾼다. `e2e/transfer-inventory-builder-surcharge.spec.ts:107`은 `toHaveCount(0)`이라 안 고쳐도 통과한다 | B3 뒤에 여는 PR은 새 anchor · E2E에서 옛 표기를 쓰지 않는다. §5의 역grep에 옛 표기를 넣는다 |
| ⑩ | C1 → 뒤의 전부 | C1이 입력 필드 `isSoldWithin1YearOfCancellation`을 지우고 `terminatedRegistrationType`을 더한다. 지금 이 필드를 읽는 소스는 10개 파일이다(store 2 · ④ · swap · count · types · check · ⑫ · ⑭ · 화면) | C1 뒤의 PR은 새 시료에 지운 필드를 쓰지 않는다. E2의 SW-11(`swap-selling-house-p08.test.ts`)은 C1이 고친 `swap-selling-house.ts` 위에서 고친다 |
| ⑪ | C2 → 뒤의 전부 | 장기임대 선언 행에 유형이 필수가 된다(⑧ · ⑫ 400) | C2보다 **앞에** 들어가는 PR(A1 · A2 · A3 · C1 등)도 새 anchor의 장기임대 행에는 처음부터 `rentalType`을 적는다. 그래야 C2에서 뒤집히는 수가 늘지 않는다 |
| ⑫ | A2 → 뒤의 전부 | 가액기준 지역 권리의 가액(`rightValue`)이 필수가 된다(SR-43) | A2 뒤 PR(A3 · F2 · F3)의 권리 시료는 가액을 적는다. F3의 `undatedRightCount`는 명부 · 권리 목록과 함께 오면 ⑫ 400이라 SR-43과 겹치지 않는다 |
| ⑬ | D3 → 뒤의 전부 | 「토지만 본인 소유」 경로에 새 필수 답(`landOnlyBuildingSoldTogether`, 가칭)이 생긴다. `buildingOwnerSameHousehold`를 답한 픽스처가 65개 파일 · E2E 5개다(D §4.5) | D3 뒤 PR(F2 · E1 · F3 · E2)의 새 시료는 이 답을 함께 적는다. 공용 헬퍼 4곳을 D3이 먼저 고친다 |
| ⑭ | D2 → 뒤의 전부 | 상가 → 주택 용도변경 시료에 용도변경일이 필수가 된다 | F2의 SR-08은 「잔금 전 용도변경」이라 다른 축이다. 겸용 시료를 새로 만드는 E2(SR-58 겸용 병기)는 용도변경 없는 시료를 쓴다 |
| ⑮ | A3 → F2 | 둘 다 `originalMemberRowFacts` 근처를 고친다. F2의 새 표지는 다건에서 `originQuestionOpen`이 넘어와야 실린다 | A3이 먼저 그 인자를 넘긴다. A3의 B1-8 처리(테스트는 그대로, 다건 ⑬이 인자 전달)를 F2가 되돌리지 않는다 |
| ⑯ | F2 → E2 | F2(SR-52 · 54 · 55 · 144)가 위기 취득 판정일을 바꾼다. E2의 SR-58 병기 금액 anchor가 그 판정을 따른다 | E2를 F2 뒤에 둔다. E2-58g 시료(주택 출자 원조합원, 종전 2010-06-01)는 F2 뒤에도 특례 대상이다(E §5.3) |
| ⑰ | F1 → F3, A1 → F3 | `burdenedGiftSurchargeSuspendedNotice`(F1 · F3), `pre-designation-contract-scope.ts`(A1 · F3의 부담부증여 제외), `LTHD_EXCLUSION_LABEL`(A1이 양도일로 고르는 함수로 바꾼다) | F3은 A1의 함수를 쓴다 |
| ⑱ | B3 ↔ D1 | 겸용 결과 PDF에 중과 판정 근거가 나오는지 D1은 확인하지 않았다(D §7.2). PDF 문구는 B3 담당이다 | B3이 D1 뒤라서 B3에서 겸용 PDF를 함께 본다 |

## 4. 공통 착수 조건

모든 PR에 적용한다. 묶음 문서에 같은 말이 있어도 여기 것이 기준이다.

### 4.1 시작할 때

1. 새 워크트리에서 최신 master로 시작한다. 묶음 문서의 file:line은 `e2238e328` 기준이므로 고칠 줄을 다시 찾는다.
2. 앞 차례 PR이 머지돼 있는지 확인한다(§3.1). 머지 판정은 「CI 통과」 필수 체크와 `headRefOid` 일치로 한다.
3. **anchor를 먼저 넣는다.** 묶음 문서의 기대 세액 가운데 모사(`*.sim.txt` · `*.fix.obs.txt`) · 손계산 · 보고서 관측값에서 온 것은 구현 전에 anchor 1~2건으로 다시 확인한다. A 묶음의 모사 초안은 저장돼 있지 않아 다시 만들 수 없다(A §7).
4. §6의 질문 가운데 그 PR에 걸린 것은 답을 확인한다. 답이 없으면 묶음 문서의 기본안으로 구현하고 「확인 필요」 고지를 단다.

### 4.2 엔진 · 법령

- 금액은 원 단위 정수, `applyRate()` · `safeMultiply()`, 곱셈 직후 `Math.floor()`. `Math.round()`를 쓰지 않는다.
- 새 조문을 인용하면 `lib/tax-engine/legal-codes/`에 상수로 두고 `lib/legal-verification/manifest/additions-*.ts`에 등록한 뒤 `npm run verify:legal`로 확인한다. 키워드는 조회한 본문의 글자 그대로 쓴다.
  - 등록이 예정된 PR: A1(`additions-transfer-amendment-2027.ts`), A2 · D3(`additions-transfer-decree-surcharge.ts`), C1 · C3(`additions-transfer.ts` — 766줄), E2(`additions-local.ts`), F2(`additions-transfer-decree.ts`, 새 상수를 만들 때).
  - `legal-codes/transfer.ts`(785줄)에는 더하지 않는다. B2 · E2 · F2는 `surcharge-transition.ts`, D1은 `transfer-mixed-use.ts`, D3은 다른 파일을 쓴다. D3의 PR 파일 목록에 `legal-codes/transfer.ts`가 있으나 D §4.8은 상수 위치를 파일 이름으로 정하지 않았다 — D3에서 785줄 파일이 아닌 곳으로 정한다.
  - 법령 상수 문자열에 「(법률 제N호로 …)」 꼴을 넣지 않는다. 개정 전 조문은 날짜와 부칙으로 적는다.
- 날짜는 `lib/api/date-coerce.ts`와 `lib/tax-engine/utc-date`를 쓴다. `new Date(x)`를 직접 부르지 않는다.
- 자동 안분 · 자동 대체값을 만들지 않는다. 미입력은 ⑧ · ⑫에서 막는다. 이번 계획에서 새로 막는 입력: SR-05 · 06 · 12 · 28 · 29 · 31 · 33 · 34 · 43 · 79 · 102 · 136 · 140.
- 「모름」은 혜택 불성립 + 확인 필요로 둔다(SR-18 · 35 · 36 · 46 · 137).
- 문구에 납세자 유리 · 불리, 절감 표현을 쓰지 않는다. 결과 산식은 한국어로 풀어 쓴다.

### 4.3 14지점

- 새 폼 입력 필드가 있는 PR은 14지점을 모두 맞춘다: A2(`coInheritedShareAnswer`), A3(`supplyingRightAcquisitionDate` · `acquiredViaRightUnconfirmed`), C1(`terminatedRegistrationType`, `isSoldWithin1YearOfCancellation` 삭제), D3(`landOnlyBuildingSoldTogether`), F1(`redevSettlementSeparate` → `redevelopment.settlementSeparate`), F3(`undatedRightCount`).
- ⑫ Zod 객체 · ⑬ body spread · ⑭ route 매핑은 타입 검사가 잡지 못한다. PR마다 새 필드 이름을 세 곳에서 grep한다.
- ⑧과 ⑫는 같은 격자로 맞춘다. 화면이 통과시키고 API가 400을 내거나 그 반대가 되지 않게 한다.
- 엔진 내부 값은 Zod에 넣지 않는다: `deemedRestsOnInventoryExclusion`(A2), `rosterOnPrimaryAsset`(E1), `originalReliefPossible` · `assumeLocalCrisisSurcharge`(E2), D2의 비과세 축 표지 둘. 직접 API 호출로 켜지지 않는지 anchor로 고정한다.
- 화면: 토글 · 라디오는 `ToggleCard` · `RadioCardGroup`, 안내는 `ToneCard`, `useEffect`로 store에 쓰지 않는다. 입력 칸은 select-on-focus가 적용되는 공용 컴포넌트를 쓴다.
- 완료 전 브라우저 확인(폼 → 계산 → 결과, 요청 본문의 새 필드). 못 했으면 PR에 적는다. 여섯 묶음 모두 계획 단계에서는 화면을 띄우지 않았다.

### 4.4 800줄

- 분리 트리거 800, 착지 목표 700 이하. 분리는 동작을 바꾸지 않는 커밋으로 먼저 둔다.
- 분리가 이미 계획된 곳: A1(`legal-codes/transfer-house.ts` 753 → 약 725, 상수 파일이라 더 나누지 않는다) · D1 또는 A2(`transfer-tax-mixed-use-exemption.ts` 755 → 약 700) · E1(`transfer-tax-aggregate-once.ts` 797 → 약 670).
- 지금 750 이상인데 분리 계획이 없는 파일을 여는 PR은 그 자리에서 분리를 판단한다.
  - `transfer-tax.ts` 773 — B1 · B2 · F2 · E2. 예상 합 약 778.
  - `transfer-tax-rate-calc.ts` 781 — B3 · E2. 예상 합 약 789. 떼어 낼 곳은 정해져 있다(`:595-627`).
  - `lib/pdf/ResultPdfTransferSections.tsx` 750 — B3. 약 755.
  - `transfer-tax-mixed-use.ts` 741 — 다섯 PR 뒤 750을 넘는다. 넘기는 PR이 분리한다.
  - `lib/api/transfer-tax-schema-base-shape.ts` 765 — D3 · F3.
- `transfer-tax-validate-split.ts`는 지금 570줄이다. D3에서 나누지 않는다.

### 4.5 테스트

- 작업 중에는 `npx vitest run __tests__/tax-engine/<세목>/ __tests__/calc/`처럼 좁혀 돌린다. 입력 차단을 넣는 PR은 `__tests__/api/` · `__tests__/components/` · `__tests__/lib/`도 함께 돌린다 — `api` · `calc` · `components`만 돌리면 `__tests__/lib`의 반전을 놓친다.
- 뒤집히는 기존 테스트는 묶음 문서의 「뒤집히는 기존 테스트」 절이 정본이다. 그 가운데 실측이 아니라 검색 · 정적 확인으로 뽑은 목록은 구현 때 확정한다: C2(유형 없는 장기임대 시료 82개 파일 중 실제로 깨지는 수), D2 후보 8개, D3 후보(정착면적 없는 부수토지 카드 7개 · SR-140의 65개 파일), C3/SR-60 4건, E1/SR-79 E2E 3건(브라우저 미실행).
- 공유 단언을 뒤집을 때는 같은 단언에 기대던 형제 시료가 안전망을 잃지 않는지 본다. A3의 C5는 시료를 바꿔 뒤집고 지금 시료를 예외 확인용으로 남긴다.
- E2E는 CI에서만 돈다. 입력 차단을 넣는 PR(A2 · C2 · D2 · D3 · E1 · F1)은 CI의 E2E 전체 결과를 확인한다.

## 5. 완료 판정

PR마다, 그리고 17개가 모두 머지된 뒤 한 번 더 한다.

1. **SR 마커 역grep.** 새 anchor의 `describe` · `it` 이름이나 주석에 `SR1225-NN`(이 리뷰의 SR 번호 앞에 리뷰 날짜를 붙인 꼴)을 적는다. 판정 명령:
   `grep -rhoE "SR1225-[0-9]{1,3}" __tests__ e2e lib app components | sort -u`
   - 맨 `SR-NN`은 마커로 쓰지 않는다. 지금 워크트리에 다른 작업의 시료 번호로 `SR-1`~`SR-11`이 이미 있다(관측: `__tests__/calc/selling-house-long-term-rental-section.test.tsx` · `__tests__/tax-engine/multi-house-surcharge/rental-period-dates.anchor.test.ts` · `__tests__/tax-engine/transfer/split-77-2-77-3-acq.anchor.test.ts` 등, 서로 다른 번호 11개). 그대로 쓰면 SR-01~SR-11이 고치기 전부터 「있음」으로 나온다.
   - `SR1225-`는 지금 0건이다(같은 다섯 폴더 grep).
   - PR 하나가 끝나면 그 PR의 SR 번호가 모두 나와야 한다. 전체가 끝나면 144개가 모두 나와야 한다.
   - anchor 없이 주석 · 문구 · 문서만 고치는 항목(예: SR-78 주석, SR-91 · 95 문구, SR-116 근거 표기)은 고친 소스 줄의 주석에 마커를 둔다. 마커를 어디에도 둘 수 없는 항목은 PR 본문에 「마커 없음 — 이유」로 적는다.
2. **「배치했다」가 아니라 「처리했다」.** 고지 · 문구 항목은 그 문구를 단언하는 테스트가 있는지 문구로 역grep한다. 지운 것은 지운 이름으로 역grep해 0건인지 본다: `isSoldWithin1YearOfCancellation`(C1), 산식의 「(+중과」 표기(B3), 폼의 옛 boolean 공동상속 답(A2), 「지정된 사실이 없다」(B2), 「직접 해석은 없어」(F2).
3. **부재를 전제로 쓴 주석.** 이번에 넣는 동작을 「하지 않는다」고 적은 주석을 함께 고친다. 확인된 곳: `transfer-inventory-house-exclusion.ts:27-29` · `transfer-tax-rental-residence-composition.ts:177`(A2), `mixed-use-part-cards.ts:475-479`(D1).
4. 묶음 문서의 anchor 표에 적힌 기대 세액과 실제 값이 같다. 다르면 계획을 고치고 이유를 적는다.
5. `npx tsc --noEmit` 0건, 해당 세목 vitest 통과, `npm run verify:legal` 통과(조문을 더한 PR), CI 「CI 통과」.
6. 결과를 리뷰 폴더에 되적는다: 어느 SR이 어느 PR 번호로 닫혔는지, 남긴 확인 필요. → [results.md](../../review/transfer-surcharge-2026-12-25/results.md)

## 6. 결정이 없는 질문

> **10건 모두 확정(2026-12-25).** 답은 `docs/review/transfer-surcharge-2026-12-25/decisions.md` 「추가 결정 10건」에 있다. 1 · 2 · 6 · 7번은 아래 표의 기본안과 다르다 — 확정 내용이 우선한다.

`decisions.md`로 정해지지 않았고 답에 따라 결론이나 세액이 갈리는 것만 적는다. 모두 기본안이 있어 답 없이도 착수할 수 있다. 금액 단위는 묶음 문서를 따른다(A · C는 총액, D는 국세 산출세액, F는 표기대로).

| # | PR | 질문 | 갈리는 값 | 기본안(답이 없을 때) |
|---|---|---|---|---|
| 1 | A2 | Q-25의 범위. 질문문은 「§155①·②로 비과세를 적용한 주택」만 적었고 답은 「13호·15호 판정」 전체다. 재고주택 1 + §155⑳ 거주주택 의제 세대에도 같은 규칙을 넣는가 | 125,796,000(지금, 3주택 이상 중과) ↔ 14,124,000 + 고지 | ⑳ 갈래는 고치지 않고 지금 값을 anchor(INV-6)로 고정한다 |
| 2 | A3 | Q-45 · Q-53 예외의 범위. 법정동 코드는 있는데 취득일 현재 인구감소지역 · 관심지역 목록에 없는 곳(예: 경북 구미시)에서 토글과 유형 라디오를 입력대로 인정하는가, 고시 판정(대상 아님)으로 보는가 | 436,161,000(입력대로) ↔ 512,886,000(고시 판정) | 입력대로 인정한다. Q-53 예외의 둘째 규칙도 같은 답을 따른다 |
| 3 | C3 | SR-61. 2021.2.17.~2022.5.9. 양도, 일시적 2주택 + 혼인 합가로 영 §167의3⑨ 차감이 걸리는 세대 | (가) 중과 193,350,000 / 106,750,000 ↔ (나) · (다) 배제 46,530,000 / 15,300,000 | (가) 지금 결론 + (나) · (다)를 적은 확인 필요 고지. 「중과 배제는 …」 문장은 지운다 |
| 4 | D2 | SR-136. 취득 때도 주택 연면적이 상가보다 컸던 건물의 상가 일부를 주택으로 바꾼 경우, 바뀐 부분을 떼어 과세하는가 | 떼면 변경분 과세, 안 떼면 지금 값 | 떼지 않고 지금 계산 + 확인 필요 |
| 5 | D2 | SR-136. 변경분을 떼어 과세할 때 12억원 판정 가액이 당초 주택분만인지, 양도 당시 주택으로 쓰는 부분 전체인지 | 고가주택 해당 여부와 안분 | 주택으로 쓰는 부분 전체로 판정, 안분은 당초 주택분에만 + 확인 필요 |
| 6 | D2 | SR-136. 2024-02-28 이전 양도분에도 용도변경일을 반영하는가. (가) 일부가 이미 주택이던 건물은 양도일과 무관하게 변경분 과세 / (나) 둘 다 정본 게이트를 따라 지금 값 | (가) 변경분 과세 ↔ (나) 0원 + 고지 | (나)로 구현한다. 묶음의 권고는 (가) |
| 7 | D3 | 21건 밖 관찰. 일반 토지를 첫 자산으로 넣고 주택과 부수토지를 함께 양도하면 입력 순서만으로 세액이 갈린다. D3에서 「주택을 첫 자산으로」 차단을 넣는가 | 793,575,000 ↔ 911,875,000(2주택) | 넣지 않으면 지금 동작이 남는다. 묶음의 권고는 D3에 넣는 것 |
| 8 | F1 | 토지만 출자한 조합원의 청산금 **동시신고**(두 날 모두 유예 창 밖)에도 Q-18을 적용해 ⑧·⑫에서 막고 나눠 계산하게 하는가 | 777,435,000(동시신고 그대로) ↔ 나눠 계산한 손계산 합 719,144,442 | 막는다(F1-34-3). 2026-12-07 단기세율 축 결정은 같은 동시신고를 「고지 + 현행」으로 둔 선례다 |
| 9 | F1 | 청산금 동시신고에서 두 양도일 사이에 2018.4.1.이나 2021.6.1.이 끼는 경우도 유예 창 경계처럼 막는가. Q-17 문언은 유예 창 경계만 적었다 | 639,300,000 / 777,975,000 ↔ 손계산 595,668,886 / 741,352,776(근사 — 구현 때 재확인) | 막지 않고 고지한다 |
| 10 | F2 | 원조합원 행에서 종전주택을 같은 세대 증여 · 상속으로 받고 완공일을 취득일 칸에 넣은 경우(두 날이 다름). 이전 결정 K-2를 유지하는가 | 특례 적용 총 236,511,000 ↔ 배제 총 367,961,000(같은 사실의 자가 재건축 행) | K-2를 유지한다. 자가 재건축 행과 결론이 갈린다는 사실을 고지에 적는다 |

- 질문 3의 답이 (나)이면 Q-51(동거봉양 합가 + 혼인, SR-129)의 같은 구간 결론도 함께 다시 물어야 한다(C §6).
- 질문 1 · 2 · 8 · 10은 답이 기본안과 다르면 그 PR의 anchor 기대값이 바뀐다. 착수 전에 답을 받는 편이 재작업이 적다.

## 7. 남은 확인

묶음 문서의 「남은 확인」 절이 정본이다. 여기에는 묶음을 넘는 것과 이 통합 단계에서 새로 본 것만 적는다.

**통합 단계에서 새로 본 것**

1. `CURRENT_LAW_REVISION_LEVEL`. 파일 머리 주석(`data/amendment-2027-notice.ts:9`)과 상수 주석(`:353`)은 「세액을 바꾸는 PR마다 1 올린다 — 옛 결과를 다시 계산 필요로 가른다」고 적는다. A · E 묶음은 「2026.12.22. 개정 반영 수준의 표지라 올리지 않는다」고 읽었다. 읽는 곳은 `lib/calc/law-revision-stale.ts:73`이고, 저장된 값이 현재 값보다 낮은 이력 가운데 양도일 등으로 개정의 영향을 받는 것만 「다시 계산 필요」로 가른다(`:74-79`의 `affected(...)`). 이번 17개 PR 가운데 14개(B3 · C2 · E2를 뺀 전부)가 세액이나 입력 차단을 바꾸지만, 올려도 개정 영향 범위 밖의 옛 이력에는 표시가 붙지 않는 구조로 보인다. 묶음의 읽기(올리지 않는다)를 따르되, `affected`의 범위는 `:74-79`만 읽고 판단한 것이다 — A1 착수 때 함수 전체를 읽어 확정한다(확인 필요).
2. PR 파일 목록의 경로가 지금 저장소와 다른 곳(이름으로 찾은 실제 위치).
   - A3의 `transfer-route-multi-house.ts` → `lib/api/transfer-route-multi-house.ts`
   - F1의 `RedevelopmentDetailCard.tsx` · `FilingFormTableColumns.ts` → `components/calc/results/transfer/` 아래
   - F1의 `transfer-tax-redevelopment-branches.ts` → `lib/tax-engine/redevelopment-branches.ts`
   - F2의 `MultiHouseSurchargeResultView.tsx` → `components/calc/results/`, `surcharge-judgment-payload.ts` · `surcharge-simulation.ts` → `app/api/calc/multi-house-surcharge-judgment/`
   - 새로 만드는 파일(지금 없음이 맞다): A1 3개, A2 1개, B3 2개(`transfer-tax-surcharge-short-term-note.ts` · `lib/pdf/surcharge-decision-pdf-lines.ts`), D1 1개, D2 1개, E1 1개, E2 1개, F1 1개.
3. F3의 파일 목록은 F §4.2에만 있다. 본문에서 뽑은 파일 가운데 다른 PR과 겹치는 것: `engine-input.ts` · `route-property-input.ts` · `transfer-tax-schema-base-shape.ts`(D3), `transfer-tax-schema-sub.ts` · `transfer-tax-api-houses.ts`(A3 · C1), `multi-house-surcharge-exclusion.ts`(A2 · B2 · C1 · A3), `transfer-tax-precalc.ts`(C3), `GracePeriodSection.tsx`(B2), `legal-codes/transfer-house.ts`(A1 · A2 · B1 · B3). §3.1의 차례 9는 이를 반영했다.
4. E 문서는 D 문서가 없을 때 쓰였다. 이 단계에서 맞춘 E ↔ D의 겹침: `transfer-tax-aggregate-helpers.ts` · `MixedUseResultCard.tsx`(D1 · E1 · E2), `bundled-split-helpers.ts` · `transfer-tax-aggregate-asset-records.ts`(D3 · E1), `transfer-tax-mixed-use.ts`(D1 · D2 · E2), `engine-input.ts`(D3 · E2). 고치는 줄이 같은지는 파일 이름으로만 맞췄다 — 구현 때 확인.
5. §3.3의 겹침 대조는 PR 파일 목록(파일 이름)으로 한 것이다. 「호출처 확인」으로만 적힌 파일도 겹침으로 셌다. 목록에 없는 파일을 구현 중에 열게 되면 그때 §3.3을 다시 본다.

**묶음을 넘는 것(묶음 문서에서 옮김)**

- 모사 · 손계산 · 보고서 관측값에 기댄 기대 세액: A의 SR-44 · 46 · 98 · 105 · 137 · 45(모사 출력 대조만), D의 SR-28(엔진 값 주입 모사) · SR-136의 68,867,097(손계산, 산식 근거 확인 필요), E의 SR-121 병기 금액 두 쌍 · SR-85(보고서 값 재현 안 됨), F의 F3-93-2(대조 세액 미측정) · 질문 9의 손계산. 구현 PR이 anchor로 먼저 확정한다.
- 재지 않은 경로: 2027년 이후 양도의 장기거주 기본공제 질문이 닫히는 갈래(A1 · CARD-16), SR-47이 바꾸는 조특법 §71의2 경로(B1 · SR47-5), SR-143 · SR-112 고지의 겸용 · 다건 경로(B), SR-60의 혼합 보상 안분 경로(C3-60m), SR-58의 명부 있는 겸용 · 부담부증여 · 이월과세 비교 경로(E2).
- 원문을 다시 열지 못한 법령 · 해석: 대통령령 제31083호 부칙 제2조 · 제4조①과 제29242호 부칙 제4조②1호, 법률 제17944호 부칙의 경과조치(C1), 재산세제과-915 · 서면-2016-부동산-5151 본문 · 시행규칙 §72② 2013-02-23 개정의 적용례 부칙(D), 소득세법 부칙(2008.12.26.) 제14조① · 부동산거래관리과-331 · 서울행정법원 2025구단52314와 서울고등법원 2025누8680의 확정 여부(F), 공고 세 건의 관보게시일 · 2017.8.3. 공고 제2017-114호의 구 목록 · 새 접두 17개의 법정동코드 상태 · 옛 41597104 코드의 실재(B1). 상수로 등록하는 것은 `npm run verify:legal`로, 문구에만 쓰는 것은 「확인 필요」로 남긴다.
- 정면 해석이 없어 고지로만 다루는 것: SR-01 · 04 · 13 · 23 · 27 · 30 · 34 · 40 · 45 · 49 · 51 · 55 · 56 · 58 · 61 · 69 · 73 · 93 · 97 · 122 · 129 · 144. 해석이 나오면 그 항목만 다시 연다.
- 범위 밖으로 남긴 관찰: 2015년 무렵 지방세법 §103의3⑥과 소득세법 §104⑤의 적용 시작 차이(E §5.1), 자동 기납부가 결정세액을 쓰는 점(E), 공동상속 소수지분 권리의 §89② 취급(A), 겸용 ⑳ × 재고주택(A), 2028년 이후 양도의 재개발 · 신고서 화면 장기보유특별공제 배제 문구(A · SR-63), 재개발 완공 아파트 자기 토지의 배율 초과분(D).
- 화면 · E2E: 여섯 묶음 모두 브라우저 확인과 E2E 실행을 하지 않았다. 전체 테스트와 타입 검사도 계획 단계에서는 돌리지 않았다.

## 8. 근거 자료

- 리뷰: `docs/review/transfer-surcharge-2026-12-25/report.md`(§4 질문 · §5 묶음 · §8 항목 상세) · `addendum.md`(SR-136~144와 정정) · `decisions.md` · `findings/` · `verdicts/` · `probes/`.
- 이전 확정 설계: `docs/review/multi-house-surcharge-2026-12/report.md` §3.1 · §5, `docs/00-pm/multi-house-surcharge-menu-review-fixes/`.
- 계획 단계 probe와 관측 기록: `probes/A/` ~ `probes/F/`. 이름 끝의 `.txt`를 떼어 `__tests__/`에 두고 한 번에 하나씩 `npx vitest run <파일>`로 돌린다. 워크트리의 `__tests__/`에는 probe를 남기지 않았다(확인: 0개).
- 이 문서의 대조 두 가지(SR ↔ PR, PR ↔ PR 파일 겹침)는 일회용 스크립트로 했고 저장소에 두지 않았다. 입력은 묶음 문서의 PR 항목 · 파일 목록이다.
