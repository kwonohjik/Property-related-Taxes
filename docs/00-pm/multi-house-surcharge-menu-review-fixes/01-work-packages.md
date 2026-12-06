# 실행 묶음(WP) — 다주택 중과 판정 메뉴 리뷰 수정 (2026-12-06)

- 대상: `00-main.md`의 계획 PR 51개(무조건 50 + 조건부 P-05-e 1). P-06-e는 O-11 (b) 기본안(「P-06-e로 편입」)이 사용자 결정 「나머지 기본안」으로 확정돼 무조건으로 셌다.
- 결과: **실행 묶음 14개(WP-A~WP-N)**. 묶음 하나가 브랜치 하나·PR 하나다. 묶음 안에서는 계획 PR마다 커밋을 따로 둔다.
- **이 문서의 순서가 머지 순서다.** `00-main.md` §2.3 「행 순서가 머지 순서다」를 이 문서가 대신한다. 계획 PR의 내용·착수 조건·V-n·열린 질문은 그대로이고, 바뀐 것은 머지 단위와 8곳의 순서(§4)뿐이다.
- 근거: 의존은 `00-main.md` §2.3 「선행 PR」 열, 같은 파일 순서는 §3.2, 의미 충돌은 §2.2 R-1~R-20·§3.3 S-1~S-21, 계획 PR 파일 목록은 각 묶음 절 §7·§11이다. 이 파일 목록은 리뷰 기준 `3a1b20888`에서 잰 것이다. 각 묶음은 착수할 때 최신 master에서 file:line을 다시 확인한다(§0.4).

## 0. 왜 묶는가

- CI 실측(2026-12-06, #4020·#4021·#4023): 첫 체크 시작부터 마지막 체크 완료까지 41~46분. PR 생성부터 머지까지는 42~66분(러너 대기 포함).
- 계획 PR 51개를 하나씩 머지하면 CI만 약 38시간(51 × 45분)이다. 14개로 묶으면 약 10.5시간이다. pre-push 전체 테스트(엔진 경로를 바꾸면 전체 vitest)도 묶음당 한 번으로 준다.
- 되돌림 단위는 커밋으로 남긴다. 그래서 P-03-g를 P-03-c에서 뗀 이유(R-20 — 되돌림 단위)는 커밋 분리로 지킨다. 분리 전용 커밋(Step4·임대 step·재개발 결과 조립)도 기능 변경 0 커밋으로 따로 둔다.

## 1. 묶는 기준

1. **선행을 깨지 않는다.** 계획 PR의 선행 PR은 같은 묶음의 앞 커밋이거나 앞 묶음에 있다.
2. **같은 파일을 연이어 고치는 계획 PR은 한 묶음에 넣는다.** 같은 파일을 여는 계획 PR이 여러 묶음에 흩어질 때는 §3.2 순서를 지키도록 묶음 순서를 정했다.
3. **외부 확인이 착수 조건인 계획 PR은 따로 둔다.** P-11-a2(재산세제과-1422 원문·부칙 ① 존속 — P-11-V1·V2)는 막혀도 다른 묶음이 계속 간다(WP-N).
4. **조건부 계획 PR은 그 묶음의 마지막 커밋에 둔다.** P-05-e는 P-05-V4 실측에서 갈림이 나올 때만 넣는다. 갈림이 없으면 커밋 없이 머지한다.
5. **묶음 크기는 계획 PR 2~7개다.** 새 입력 칸(14지점)이 둘 이상 겹치지 않게 했다. 예외는 WP-H(MS-23·MS-05)로, 두 칸이 같은 양도 주택 섹션·같은 파일 묶음(`transfer-tax-api-houses.ts`·`-schema-sub.ts`·`-required-refines.ts`·`swap-selling-house.ts`)을 연이어 고쳐 나누면 같은 파일을 두 번 연다.

## 2. 묶음 표

순서대로 머지한다. 「묶음 선행」은 그 묶음 안의 계획 PR이 선행으로 요구하는 앞 묶음이다(같은 파일 순서만 요구하는 경우는 괄호). 착수 조건의 상세는 `00-main.md` §4·§5와 각 묶음 절 §9에 있다.

| 순서 | 묶음 | 이름 | 계획 PR(커밋 순서) | 항목 | 묶음 선행 | 착수 조건(요약) | 결론·세액 변화 |
|---|---|---|---|---|---|---|---|
| 1 | **WP-A** | 안전망 · ⑤ 시뮬레이션 · 결과 흐름 · 정리 | P-03-f → P-01-a → P-09-b → P-09-d → P-01-c → P-12-b → P-09-a | MS-68 · MS-01 · MS-17 · MS-26 · MS-70 · MS-49 · MS-62 · MS-63 · MS-78(M18·M19) · MS-79 | — | P-09-V1(P-09-b) · P-09-V11(P-09-d 첫 실행 — 값이 바뀌면 원인 먼저 보고) | P-01-a headline · P-09-b ⑤ 세액만. 새 와이어 필드 `simulation.ownershipRatio`(④⑫⑬⑭) |
| 2 | **WP-C** | 구 호 연혁 · ⑳ A 장특 배제 | P-04-a → P-05-a(첫 커밋 `transfer-tax-rental-housing-step.ts` 790 분리) | MS-11 · MS-10 · MS-18 | — | P-05-V3 · V6 · V11 · O-40 기본안 (a) | 둘 다 headline·계산기 |
| 3 | **WP-B** | 혼인 차감 · MS-15 새 칸 | P-02-a → P-02-b | MS-14 · MS-13 · MS-40 · MS-55 · MS-72 · MS-15 | — | X-1(G-0·G-14·G-15 재측정) · P-02-V5 · V9 · V10 · O-3 · O-4 · O-5 기본안 · §6.3 함께 양도 키 커버리지 가드 분류 | 둘 다 headline·계산기. 새 칸 MS-15 |
| 4 | **WP-D** | 합가 전 구성 · ⑳ 카드 임대 호 | P-04-b → P-05-b → P-05-c → P-05-f → (P-05-e 조건부) | MS-09 · MS-12 · MS-19 · MS-03 · MS-45 | WP-C · WP-B | P-04-V3 · V9 · P-05-V2 · V3① · V5 · V6 · V9 · V12 · V13 · V15 · O-41 기본안 · (O-13 실측 시) · P-05-V14(P-05-f) · P-05-V4(P-05-e 조건) | P-04-b · P-05-b headline·계산기 · P-05-f 전환 뒤 · P-05-e(넣을 때) |
| 5 | **WP-E** | 12의2 기산 leaf · 주택+권리 세대 게이트 | P-03-a → P-03-b(첫 커밋 `Step4.tsx` 760 분리) → P-06-a → P-06-e | MS-16(G4-01·G4-02) · MS-24 · MS-04 · N-1 | WP-B(P-02-b) · WP-A(P-03-f 안전망) | O-6 · O-7 기본안 · P-02-V11(이음매) · O-42 · O-15 기본안 · O-11 (b) | P-03-b · P-06-a · P-06-e headline·계산기. P-03-a는 표 ⑤ 행만 |
| 6 | **WP-F** | 재개발 완공APT 준공일 기산 (Q-2 · O-37~O-39 · O-38) | P-03-c → P-03-g(첫 커밋 `transfer-tax-redevelopment.ts` 750 분리) | MS-20 | WP-E | P-03-V2 · V7 · V10 · V19 · V20 · O-9 기본안 · O-48~O-51 결정 반영 | 둘 다 headline·계산기. P-03-g는 비조정·비중과 양도의 세액까지 바꾼다(R-20) |
| 7 | **WP-G** | 중과 ⑧ 정합 · 12호 면적 · count 문구 | P-07-a → P-07-b → P-07-c → P-11-d → P-11-c | MS-08 · MS-57 · MS-58 · MS-59 · MS-60 · MS-07 · MS-61 · MS-56 · P11D · MS-53 | — (독립) | O-19 · O-20 기본안 · P-11-V9 · V10 · `multi-house-surcharge-count.ts` 착지 `wc -l`(750 이상이면 그 커밋에서 분리 — X-4) | P-07-a · P-07-b · P-11-d headline·계산기 |
| 8 | **WP-H** | 양도 주택 새 칸 (Q-6 MS-23 · MS-05) | P-07-d → P-07-e → P-07-f | MS-23 · MS-06 · MS-05 | WP-G · WP-E(P-06-a helper) · (WP-F · WP-D — 같은 파일 순서) | P-07-V1 · V12 · V14 · V15 · O-16 · O-17 · O-18 기본안 · `legal-codes/transfer-house.ts` 착지 `wc -l` | 셋 다 headline·계산기. 새 칸 MS-23 · MS-05 |
| 9 | **WP-I** | D6 전환 대응표 | P-08-a → P-08-c → P-08-d → P-08-e → P-08-b → P-03-d | MS-21 · MS-71 · MS-50 · MS-77 · MS-22 · Q1 · MS-37 · MS-16(D6) | WP-H · WP-D(P-05-f) · WP-B · WP-E(P-03-b) | O-21 · O-43 · O-8 기본안 · P-08-V1 · V6 | P-08-a · P-08-d 전환 뒤·전환 차단 |
| 10 | **WP-J** | 설명문 사실 묶음 · 사용자 결정 (Q-3 · Q-1 · Q-4) | P-03-e → P-01-b → P-02-c → P-12-a | MS-02 · MS-25 · MS-42 · MS-36 · MS-43 · MS-80 | WP-I(P-08-c·d) · WP-A(P-01-a) · (WP-F — 같은 파일 순서) | P01-V1 · V2 · V10 · V11 · V7(`verify:legal`) · V9 · P-02-V6 · V13 · O-34 · O-35 · O-36 · O-47 · P-12-V9 · V12 · V13 | P-01-b headline. 나머지는 설명문·확인 필요 |
| 11 | **WP-K** | 표 ⑤ 민감도 · 결과 조립 · 근거 호 | P-10-a → P-10-b → P-06-b → P-06-c | MS-31 · MS-33 · MS-32 · MS-29 · MS-34 · MS-35 · MS-47 · MS-73 · MS-30 · MS-46 · MS-48 · MS-75 · MS-76 · MS-39 · MS-41 | WP-J · WP-C · WP-D · WP-E · WP-F · WP-G · WP-H(P-07-f) | O-24~O-29 기본안 · P-10-V2 · P-03-V27(SX-32m) | 표시·근거·확인 필요(결론 불변 anchor) |
| 12 | **WP-L** | 세율 영향 · 출처 칸 · 저가주택 근거 | P-09-c → P-11-a1 → P-11-b | MS-28 · MS-44 · MS-27 · MS-52 · MS-38 · MS-51 · MS-54 | WP-K · WP-A(P-09-b) · WP-F(P-03-g) · WP-J | P-09-V3 · V5 · V9 · V10 · O-23 · O-33 기본안 · O-30(D-9 선택 커밋 — 답 없으면 뺀다) · `transfer-house.ts` 750 이상이면 P-11-b 마지막 커밋에서 분리 | 표시·근거 |
| 13 | **WP-M** | 안전망 · 표시 규칙 정리 | P-05-d → P-06-d → P-12-c | MS-69 · MS-67 · MS-64 · MS-65 · MS-66 · MS-74 · MS-78(M15) | WP-L · WP-K · WP-J · WP-D | O-14 기본안 | 없음(테스트·표시) |
| 14 | **WP-N** | 위기 취득 특례 근거 표기 (Q-5) | P-11-a2 | C37 · D-11 | WP-L(P-11-a1) · WP-F(P-03-c) | **P-11-V1 · V2** — 확인하지 못하면 「부칙만 싣기」로 줄이지 않고 멈춰 묻는다 | 표시·근거 |

- 항목 대조: MS-01~MS-80 80개와 C37 · P11D · N-1 · Q1이 모두 한 번씩 들어 있다(§6 역grep으로 완료 판정 — `00-main.md` §6.1).
- 새 입력 칸 3종의 묶음: MS-15는 WP-B, MS-23·MS-05는 WP-H. 전환 배선(P-08-e)은 WP-I다. `00-main.md` §2.1 (c)(새 칸이 전환표보다 먼저)를 지킨다.

## 3. 의존과 병행

```
WP-A ─────────────────────────────┐(P-03-f 안전망 · P-01-a · P-09-b)
WP-C ──┐                          │
WP-B ──┼─▶ WP-D ──────────┐       │
       └─▶ WP-E ─▶ WP-F ──┼─▶ WP-H ─▶ WP-I ─▶ WP-J ─▶ WP-K ─▶ WP-L ─▶ WP-M
WP-G ─────────────────────┘                                     └─▶ WP-N(외부 확인)
```

- **앞 묶음 없이 시작할 수 있는 묶음**: WP-A · WP-C · WP-B · WP-G. 앞 묶음의 CI(약 45분)를 기다리는 동안 이 넷 가운데 하나를 최신 master에서 따로 개발한다. WP-G는 WP-H 전이면 언제 머지해도 된다.
- **앞 묶음에 기대는 묶음**: 앞 묶음 브랜치 위에서 이어 개발하고(스택), 앞 묶음이 머지되면 master로 rebase한 뒤 push한다. 머지는 늘 이 문서 순서대로 한다.
- 가장 긴 사슬은 WP-B → WP-E → WP-F → WP-H → WP-I → WP-J → WP-K → WP-L → WP-M(9개)이다. WP-B를 일찍 시작할수록 전체가 짧아진다.
- WP-N은 WP-L 뒤면 언제든 된다. 외부 원문 확인(P-11-V1·V2)은 그 전에 미리 해 둔다.

## 4. 계획 순서(`00-main.md` §2.3)와 달라진 곳

모두 「선행 PR」을 깨지 않는다. 같은 파일을 여는 다른 계획 PR과는 줄 구간이 다르거나 읽는 값이 순서와 무관한 것을 묶음 절에서 확인했다.

| # | 옮긴 계획 PR(원 순번) | 새 자리 | 확인한 것 |
|---|---|---|---|
| M-1 | P-09-b(33) · P-09-d(39) | WP-A | 선행은 P-01-a뿐이다(P-09 §11). P-09-b는 `surcharge-simulation-input.ts`·`StepSimulation.tsx`에서 P-08-b(24)보다 앞이 된다. P-09-b의 지분은 ④에서 `form.assets[0]`으로 그때 읽어(P-09 §3.1) 전환 뒤 값을 따라간다. P-08-b(전환 시 취득가액·필요경비 비우기 — MS-37)는 지분을 다루지 않는다(P-08 문서에 P-09·지분 언급 없음). P-09-d는 parity 안전망이라 앞당기면 뒤 묶음이 ⑤↔계산기 값을 바꾸는지 더 일찍 잡는다. 뒤 묶음이 의도해서 바꾸면 그 값만 갱신하고 나머지 단언은 남긴다. `e2e/multi-house-surcharge-flow.spec.ts`에서 P-09-b가 P-06-a · P-02-c · P-10-b보다 앞이 되지만, P-09-b는 기존 번호의 하위 번호 MHF-4b를 쓰고 뒤 PR은 「머지 시점 마지막 MHF 번호 다음」을 쓰므로(§3.2) 번호가 겹치지 않는다 |
| M-2 | P-01-c(41) · P-12-b(43) | WP-A | P-01-c 선행은 P-01-a뿐이다(P-01 §11). P-12-b는 선행이 없다(P-12 §11). `MultiHouseSurchargeCalculator.tsx`에서 P-12-b는 `:82`·`:145`·`:238-241`, P-01-c는 `:308-318` `<StepResult>` prop을 고친다. P-08 묶음은 `reAnswer`·`swapNotice`·`handleConfirmSwap`을 고친다. `MultiHouseSurchargeResultView.tsx`에서 P-01-c는 `:143` 앞에 블록을 더하고, 뒤의 P-05-c(WP-D) · P-10-b(WP-K)가 그 base에 이식한다 |
| M-3 | P-09-a(45) | WP-A | 선행 없음(P-09 §11). 지우는 대상(`buildMultiHouseTaxSimulation`·`MultiHouseTaxSimulation` 타입·MH-NEW-05)을 다른 묶음 절이 언급하지 않는다(grep 0건) |
| M-4 | P-05-e(46, 조건부) | WP-D 끝 | 선행 P-05-b. 같은 파일 `transfer-tax-mixed-use-rental-residence.ts`의 앞 순서인 P-04-b가 WP-D 첫 커밋이다 |
| M-5 | P-06-a · P-06-e(12 · 12a) | WP-E(P-03-c · P-03-g · P-03-e보다 앞) | 선행은 P-03-b뿐이다. P-06-a(`grace-period-scope.ts`·`household-house-count.ts`·`SurchargeJudgmentSection.tsx`·`GracePeriodSection.tsx`)와 P-06-e(`house-count-inputs-scope.ts`·`tax-incentive-rental-scope.ts`·세 섹션 괄호 문구)는 P-03-c · P-03-g · P-03-e 파일과 겹치지 않는다. P-03-b와 `grace-period-scope.ts`·`GracePeriodSection.tsx`를 이어서 고쳐 한 묶음이 맞다 |
| M-6 | P-11-d · P-11-c(16a · 17) | WP-G(P-07-d(16)보다 앞) | 둘은 `multi-house-surcharge-12ho.ts`·`-count.ts`·`-exclusion.ts`(`:528-531`)만 연다. P-07-d 파일과 겹치지 않는다. P-07-e · P-07-f의 선행이라 둘보다 앞이어야 하는 것은 그대로다. `-exclusion.ts`에서 앞 묶음 P-03-a(WP-E)는 `:317-342`·`:669-675`를 고친다 |
| M-7 | P-03-e(11) | WP-J 첫 커밋 | 선행 없음(P-03-f 뒤). P-03-e가 여는 파일(`surcharge-judgment-payload.ts` · `multi-house-surcharge-narrative.ts` · `-narrative-steps.ts` · `transfer-tax-schema-base-shape.ts` · `engine-input.ts` · `route-property-input.ts` · `gift-household-*`)을 그 사이 묶음 WP-G · WP-H · WP-I가 고치지 않는다(P-07 §7 · P-08 §7 · P-11 §11의 P-11-c · P-11-d 행 — 둘은 `12ho.ts` · `count.ts` · `exclusion.ts`만 연다). 그래서 같은 파일의 상대 순서는 §3.2와 같다. 사실 묶음 객체를 읽는 P-12-a · P-06-b · P-09-c · P-11-b · P-05-d는 모두 WP-J 이후다(S-14 · S-10) |
| M-8 | P-11-a2(35a) | WP-N(맨 끝) | 선행 P-11-a1 · P-03-c. `MultiHouseSurchargeDetailCard.tsx`에서 P-11-a2(`:106` · `lthdExcludedBySurcharge` prop)는 P-06-d(`:113-119`) · P-12-c(`:31·46`)와 줄이 다르다. `narrative-steps.ts`에서 P-11-b(36)가 앞이 되지만, P-11-a1 뒤라 P-11-b가 만드는 단계도 필수 `sources`를 채운다(컴파일 강제). p3c anchor 번호는 P-11-a2 NX · P-11-b NC/NP로 겹치지 않는다. 메뉴 계획서 `:491`(P-11-a2)는 이 파일의 마지막 수정이라 순서가 그대로다 |

- WP-C(P-04-a · P-05-a)는 WP-B(P-02-a · P-02-b)보다 먼저 머지한다. 계획 순번(2 · 3 → 4 · 5)과 같고, route anchor 테스트 파일의 순서(P-05-a → P-02-a)도 그대로다.

## 5. 묶음 안 진행 규칙

1. **워크트리·브랜치**: 묶음마다 새 워크트리(생성 줄에 `npx husky` — 인자 없이)와 브랜치 `fix/mhs-wp-<a~n>-<짧은 이름>`. 워크트리 `node_modules`는 `npm ci`로 만든다(옛 사본을 복사하지 않는다).
2. **계획 PR 하나 = 커밋 하나 이상**. 커밋 제목 앞에 계획 PR ID를 둔다(예: `[P-01-a] 잔금 전 멸실 범위 밖 처리 …`). 분리 커밋은 `[P-05-a 분리]`처럼 따로 두고 기능 변경 0으로 한다.
3. **계획 PR마다 Pre-Do anchor 먼저**(§0.4). 현재 코드에서 실패하는지 확인한 뒤 고친다. anchor 결과가 계획과 다르면 그 계획 PR에서 멈추고 원인을 먼저 보고한다.
4. **반복 검증은 그 계획 PR의 테스트 파일만** 돌린다(`00-main.md` §6.2 · 각 묶음 절 §11). 묶음 끝에서 `npx tsc --noEmit` · 바꾼 파일 `npx eslint` · `npm run test:transfer`(엔진을 바꾼 묶음) · 법령 상수를 바꾼 묶음은 `npm run verify:legal` · 마커 역grep을 한 번에 한다.
5. **한 계획 PR이 막히면**(착수 조건 미해소 · anchor 결과가 계획과 다름) 그 계획 PR과 그것을 선행으로 둔 같은 묶음의 뒤 계획 PR만 다음 묶음으로 넘긴다. 앞 커밋은 그대로 머지한다. 넘긴 사실과 이유를 PR 본문과 이 문서 §7에 적는다.
6. **PR 본문**: 계획 PR별 표(ID · MS · 마커 역grep 결과 · 결론 변화) · §3.1 대상 파일 착지 `wc -l` · 14지점 자가 점검(새 칸 · 새 와이어 필드 계획 PR) · 브라우저 확인 여부(못 했으면 「미수행」).
7. **머지**: push 전 load<25 게이트를 명령 안에 둔다 → `gh pr create --fill --base master` → `statusCheckRollup` 전건 SUCCESS(범위 판정으로 생략된 job은 SKIPPED, `typecheck + lint`는 반드시 SUCCESS) · `headRefOid` 일치 → `gh pr merge <n> --merge --delete-branch`. `--auto` · `ship.sh` 즉시 머지 금지(`00-main.md` §6.4).

## 6. 완료 판정

- 묶음마다 그 묶음 항목의 마커 역grep(코드 1곳 이상 · 테스트 1곳 이상, 테스트 전용 항목은 code=0 허용 — `00-main.md` §6.1).
- WP-N까지 머지한 뒤 `00-main.md` §6.1의 전체 역grep 스크립트 출력이 비어야 끝난다. P-05-e를 넣지 않았으면 MS-12 · MS-19의 겸용 형제 갈래는 남은 한계로 적는다.

## 7. 진행 기록

| 묶음 | PR | 머지 커밋 | 넘긴 계획 PR · 비고 |
|---|---|---|---|
| WP-A | #4034 | eb28156d7 | 넘긴 계획 PR 없음. 보완 커밋 5. 남은 한계: ⑤ 필요경비 한 칸 ↔ 계산기 자본적지출·양도비 두 칸이라 원 단위 갈림 가능(S-19 고정). 00-main §6.1에 MS-79 test=0 허용 정정 |
| WP-C | (이 PR) | — | 넘긴 계획 PR 없음. 보완 커밋 2. 열린 항목 P-04-V4(2019.2.12. 이후 요양급여 갈래 전액 비과세 결과에 「2주택 중과」 표지·MS-10 설명이 나감 — 세액 0 불변, 현재 동작을 메뉴 10-8m anchor로 고정, 화면 확인 뒤 표지·문구 결정). verify:legal은 법제처 API 장애로 미실행 — 새 키워드는 KoreanLaw MCP로 현행 시행령 §155④3호 verbatim 확인 |
