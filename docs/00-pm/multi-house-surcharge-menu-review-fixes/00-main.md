# 다주택 중과 판정 메뉴 리뷰 수정 계획서 (2026-12)

- 작성: 2026-12-06. 코드 기준은 리뷰 워크트리 `<review-worktree>`(origin/master **3a1b20888**)이다. 계획 단계라 소스는 고치지 않았다.
- 근거 보고서: `docs/review/multi-house-surcharge-2026-12/report.md`(이하 「보고서」). 검증자 원문은 `evidence/items.json`(cid로 찾는다), 리뷰 probe는 `evidence/probes/`에 있다.
- 묶음 절: P-01~P-12. 이 머리 부분 뒤에 이어 붙는다(§7). 각 절의 file:line·수치는 그 절의 작성자가 직접 열고 probe로 쟀다. 이 머리 부분은 그 절들을 합쳐 순서·충돌·미검증·질문만 정한다.
- 계획 단계 probe 사본: `evidence/probes/<라벨>/`. 워크트리의 probe 파일은 모두 지웠다.
- 이 머리 부분에서 줄 수는 3a1b20888에서 `wc -l`로 쟀다. 「예상 증감」은 묶음 절의 추정값이고, 각 PR에서 `wc -l`로 다시 확인한다.
- 사용자 결정 Q-1~Q-6(2026-12-06, 보고서 §3.1)은 다시 묻지 않는다. 이 워크플로를 시작한 사용자 발화 「b로 결정하고 다른 질문으로 넘어가자」는 보고서 §3.1의 Q-1 = (b) 기록과 같은 결정으로 읽었다(§1 Q-1, §5 O-22).
- **교차 검토 반영(2026-12-06)**: 묶음 절 검토(각 절의 L·S 항목)로 바뀐 선행·PR 분할·V-n·열린 질문을 이 머리 부분에 다시 맞췄다. 묶음 사이 충돌은 §2.2 R-11~R-19와 §3.3 S-12~S-19로 정했고, 고친 쪽 절에는 「교차 검토」 표시와 함께 참조를 남겼다. 1차 통합 때 붙인 순번은 묶음 절들이 인용하므로 그대로 두고, 옮기거나 새로 생긴 PR은 **0 · 7a · 7b · 12a · 16a · 35a**로 끼워 넣었다. 37·42·47번은 비었다(§2.3). **표의 행 순서가 머지 순서다.**
- **(2026-12-06 O-37·O-38·O-39 반영)**: 사용자 결정 O-1(기본안)·O-37·O-38·O-39(기본안과 다름)를 P-03·P-01·P-09·P-10·P-11과 이 머리 부분에 반영했다. O-38은 영향 범위가 달라 새 PR **P-03-g(10a)**로 뗐다(R-20). 결정이 남긴 질문 둘은 O-48·O-49로 더했다(§5). 바뀐 곳에는 「(2026-12-06 O-37·O-38·O-39 반영)」을 달았다. (P-03 검토 반영 O3X) 그 반영본을 다시 검토해 결론이 갈리는 질문 둘을 O-50(주택 출자 원조합원의 위기 취득 판정일)·O-51(상속·이월과세 토지 출자 신축주택의 §104② 기산)로 더했다 — 둘 다 착수를 막지 않고 기본안(현행 유지)으로 진행한다.
- **(2026-12-06 실행 묶음)** PR 51개를 실행 묶음 14개(WP-A~WP-N — 묶음 하나가 PR 하나, 안에서 계획 PR마다 커밋)로 묶었다 → `01-work-packages.md`. **머지 단위와 순서는 그 문서를 따른다**(§2.3 「행 순서가 머지 순서다」를 대신한다). 계획 PR의 내용·착수 조건은 바뀌지 않았다.

---

## 0. 요약

### 0.1 범위

| 구분 | 내용 |
|---|---|
| 대상 | 보고서 확정 결함 **MS-01~MS-80**(high 22 · medium 20 · low 38)과 제외 항목 **C37**(사용자 결정 Q-5로 재개). 그리고 P-11 검토에서 새로 찾은 **P-11-d**(명부 행·양도 주택 전용면적 미입력을 0㎡로 읽어 12호 가·나목이 성립 — 2주택이 1주택으로 읽혀 중과 → 비중과, 세액 과소 · high · 마커 `MHS2612-P11D`) |
| 묶음 | P-01~P-12. 보고서 §4 묶음 제안과 항목 배정이 같다. 80개 항목과 P-11-d는 모두 어느 한 PR에 들어간다(§2 표 「항목」 열) |
| 새 입력 칸 | 3종(Q-6). MS-15(P-02-b) · MS-23(P-07-d) · MS-05(P-07-f). 셋 다 14지점 전부와 양도세 계산기에 반영한다 |
| 판정 결론·세액이 바뀌는 PR | headline·계산기: P-01-a · P-01-b · P-02-a · P-02-b · P-03-b · P-03-c · **P-03-g**(O-38 — 비조정·비중과 양도까지) · P-04-a · P-04-b · P-05-a · P-05-b · P-06-a(MS-04 + 같은 술어의 형제 결함 N-2 — O-42) · P-07-a(MS-08 공시가격 조회) · P-07-b · P-07-d · P-07-e · P-07-f · **P-11-d** · P-08-a(전환 뒤) · P-08-d(전환 차단) · **P-05-f**(전환 뒤). 표 ⑤ 행만: P-03-a. ⑤ 시뮬레이션 세액만: P-09-b. 조건부: P-05-e · P-06-e. 나머지는 표시·근거 문구·확인 필요·안전망·정리다(묶음 절이 「결론 불변」을 anchor로 단언한다) |

### 0.2 PR 수

- **51개**다. 무조건 49개, 조건부 2개(P-05-e 겸용 형제 경로 · P-06-e 형제 결함 N-1)다. (2026-12-06 O-38 반영) 교차 검토 뒤 50개였는데 사용자 결정 반영으로 P-03-g(토지 출자 단기세율 준공일 기산 — R-20) 하나가 늘었다.
- 묶음별로 P-01 3 · P-02 3 · P-03 7 · P-04 2 · P-05 6(조건부 1) · P-06 5(조건부 1) · P-07 6 · P-08 5 · P-09 4 · P-10 2 · P-11 5 · P-12 3이다.
- 1차 통합(47개)보다 3개가 늘었다(교차 검토). P-05-f(D6 전환의 §155⑳ 카드 임대 호 — P-05 검토 S02), P-11-d(전용면적 미입력 — P-11 검토 L01), P-11-a를 a1(MS-52, 선행 없음)·a2(C37, P-11-V1·V2가 착수 조건)로 나눈 것(P-11 검토 S04)이다.
- 800줄 선행 분리 전용 PR은 만들지 않는다. 800줄을 넘는 파일 가운데 이 계획이 여는 것은 타입 전용 파일 2개뿐이다(예외). 750 위험구간 파일은 처음 여는 PR이 첫 커밋에서 분리한다(§3.1). CLAUDE.md 「기회주의적 분리」가 분리 전용 PR의 고정비를 피하라고 정하기 때문이다.

### 0.3 핵심 순서 (§2 표의 단계)

> (2026-12-06) 실제 머지 단위·순서는 `01-work-packages.md`(WP-A~WP-N)다. 아래는 계획 단계의 단계 구분으로 남긴다.

0. **안전망 먼저**: P-03-f(한시 유예 나·다목 메뉴 안전망 — 같은 게이트·문장을 고치는 PR보다 먼저, R-11)
1. **엔진 결론 high, 새 칸 없음**: P-01-a(잔금 전 멸실·시뮬레이션 메뉴 전용 사실) → P-04-a(§155④3호 시행일·구 5호 요양급여) → P-05-a(⑳ A 장특 배제 + 790줄 분리) → P-02-a(혼인일 현재 게이트·단서 경로)
2. **혼인 차감 새 칸과 그것을 읽는 연쇄**: P-02-b(MS-15 새 칸) → P-04-b(구 6·7호 합가 전 보유 구성) → P-05-b(⑳ 카드 임대 호·0061 carveout) → P-05-c(출처 표시) → P-05-f(D6 카드 임대 호) — P-05-c·f는 R-12로 P-05-b 바로 뒤
3. **12의2 기산점**: P-03-a → P-03-b(+ `Step4.tsx` 분리, R-1) → P-03-c(Q-2 · O-37 · O-39) → P-03-g(O-38 — R-20) → P-03-e(+ 설명문 사실 묶음 도입, S-14)
4. **권리 세대·양도 주택 입력(새 칸 2종)**: P-06-a → (P-06-e 조건부, R-13) → P-07-a → P-07-b → P-07-c → P-07-d(MS-23) → P-11-d(면적 미입력) → P-11-c(문구 헬퍼) → P-07-e → P-07-f(MS-05)
5. **주택 전환 대응표(새 칸이 다 들어간 뒤)**: P-08-a → P-08-c(Q-1 전제) → P-08-d → P-08-e → P-08-b → P-03-d
6. **결론이 바뀌는 medium과 사용자 결정**: P-01-b(Q-3) → P-02-c(Q-1) → P-12-a(Q-4)
7. **표 ⑤·근거 인용·시뮬레이션**: P-10-a → P-10-b → P-06-b → P-06-c → P-09-b → P-09-c → P-11-a1 → P-11-a2(Q-5) → P-11-b
8. **표시·안전망·정리**: P-05-d → P-09-d → P-06-d → P-01-c → P-12-b → P-12-c → P-09-a
9. **조건부**: P-05-e(P-06-e는 4단계 안에 끼웠다)

### 0.4 착수 전 공통 조건

- 각 PR은 Pre-Do anchor를 먼저 쓰고, 현재 코드에서 실패하는지 확인한 뒤 고친다. 묶음 절의 「수정 뒤」 값은 대부분 `vi.mock` 흉내나 시험 구현(proto)으로 낸 근사 실측이다(P-04·P-05·P-10 머리말). 그래서 실제 구현에서 다시 잰다.
- 그 PR을 막는 V-n(§4)과 열린 질문(§5)을 먼저 해소한다.

---

## 1. 사용자 결정 반영 (Q-1~Q-6)

| Q | 결정(보고서 §3.1) | 구현 묶음·PR | 구현 방법 | 착수 전 확인 |
|---|---|---|---|---|
| **Q-1** (MS-36) | 배우자 보유 명부 행의 표 ⑤ 간이 판정 결론은 바꾸지 않는다. 반사실로 결론이 갈릴 때만 「배우자 소유 주택이라 파는 사람 기준으로 주택 수가 달라집니다 — 이 주택으로 바꿔 판정해 확인하세요」 확인 필요(S4)를 단다 | **P-02-c**(S4 민감도). 전제는 **P-08-c** | **실측 결과(결정 때 남긴 착수 전 확인 항목)**: D6 전환은 파는 사람(본인↔배우자) 관점을 바꾸지 않는다. 다른 행의 `seller_side`·배우자 보유 답이 옛 양도자 기준으로 남아, 3주택 이상 중과(+30%p)가 ⑧ 오류 없이 나온다. 근거 probe는 `probes/p02/p02-02`, `probes/ui-p02/ui-p02-01`, `probes/p08m/p08m-1`이다. 그래서 확정 문구의 「바꿔 판정해 확인」이 사실이 되도록 **P-08-c를 P-02-c보다 먼저** 넣는다. P-08-c는 파는 사람이 바뀌는 전환이면 다른 행·권리의 합가 전 보유자와 배우자 보유 답을 비우고, 중과 메뉴 ⑧에 계산기와 같은 「배우자 보유 필수」를 더한다(UI 시니어안, 기계적 relabel은 기각). P-02-c는 이 위에서 S4를 낸다. 반사실 입력은 P-02 0-10, 비중과 행 포함은 P-02 0-11이다. P-02 열린 질문 1(D6-1)은 P-08-c로 해소되므로 사용자에게 다시 묻지 않는다. (교차 검토) S4는 P-01-b가 먼저 만든 `surchargeRowSensitivity(…, opts)`의 `opts.originalSellingId`로 받고(S-15), 같은 행이 P-08-d 차단 대상(피상속인 세대 「모름」 상속 행)이면 S4 문장 바로 아래에 차단 문장이 함께 뜬다(P-02 S4-10 · P-08 §8). 그래서 P-02-c 선행에 P-08-d·P-01-b가 더해졌다 | P-02-V6(S4 반사실 값 대조) · P-02-V13 · P-08-V1(동거봉양·이중 합가 전환 뒤 재답 결과) |
| **Q-2** (MS-20) | 재개발 완공APT 승계조합원과 토지만 출자한 원조합원 모두, 12의2(·구 12호) 「법 §95④ 보유기간」을 준공일(사용승인일)부터 센다. 같은 갈래의 장기보유특별공제는 토지 취득일 기산(2026-10-12 결정, 재산세과-1693)을 유지한다 | **P-03-c** | 엔진 STEP 0.5 `withCarryoverHoldingStart`를 `withSurchargeHoldingStart`로 넓힌다. 이월과세가 우선하고, 그다음이 새 leaf `redevSurchargeDates`(검토 반영 O3X-L08 — 종전 이름 `redevSurchargeHoldingStart` 정정. 정본 `redevAptJudgmentAcquisitionDate`와 같은 술어)다. 이 leaf는 날짜 둘 — 12의2·구 12호 보유 기산 `holdingStart`(Q-2 · #12면 세대원 건물 취득일 O-39)와 위기 취득 판정일 `crisis`(O-37) — 을 넘긴다. 명부 없는 fallback(`transfer-tax-surcharge-predicate.ts:267`·`:280`)도 같은 leaf의 두 날짜를 쓴다(`:267` 위기 취득 · `:280` 보유) — (2026-12-06 반영) `SurchargeApplicationInput`에 `redevelopment?`·`carryoverHoldingStartDate?`를 더해 엔진 leaf를 안에서 부른다(P-03 §3.2). ⑧·⑫는 (2026-12-06 O-37·O-38 반영) 1세대·양도일과 무관하게 토지 출자 완공APT에 **항상** 준공일을 요구한다(p03m-1 N1: 지금은 ⑧ 0건으로 통과하고 토지 취득일로 센다 — 위기 취득·단기세율까지 준공일을 읽게 되어 창 조건을 없앴다. 옛 이력 차단 비용은 O-49). **두 축 구분 표시**: 입력 카드 `RedevHoldingStartMapNotice`(토지 출자일 때 여섯 줄 대비표 — 장특 보유는 영 §166⑤ 구분(기존건물분 토지 취득일 · 청산금 납부분 관리처분계획 인가일 — 검토 반영 O3X-L03), §154① 보유·「취득 당시」 조정대상지역·12의2 2년·단기세율(P-03-g)·위기 취득 판정일은 준공일. #12이면 §154① 줄과 12의2 줄이 세대원 건물 취득일). (2026-12-06 O-37·O-38·O-39 반영) P-03 검토 때의 「세율 줄·위기 취득 줄은 단정하지 않는다」와 「#12면 12의2 = 준공일(확인 필요)」은 결정으로 철회했다. 결과 `SurchargeHoldingStartLine`(「장기보유특별공제의 보유기간은 이와 따로 기존건물분·청산금 납부분으로 나눠 셉니다」 — 검토 반영 O3X-L03, 종전 「…토지 취득일부터 셉니다」는 청산금 납부분(영 §166⑤2호가목 — 인가일부터)과 맞지 않아 정정. 중과로 장특이 배제된 결과에서는 이 문장 대신 장특 배제 라벨. 재개발 결과에는 계산기 중과 카드가 그려지지 않아 위기 취득 판정일 줄도 이 컴포넌트가 그린다 — O3X-S01). P-09-c의 ⑤ 원조합원 안내 문구(MS-27)는 P-03-c 문구에 맞춘다(P-09-V5) | P-03-V2(이월과세와 준공일이 겹칠 때 — O-9) · P-03-V7(기대값이 바뀌는 기존 anchor 목록) · P-03-V10 · P-03-V19(구 12호 괄호 사업 범위). **(2026-12-06 결정) Q-2가 정하지 않았던 같은 갈래의 세 축**: O-37 위기 취득 판정일 = 준공일(승계·토지 출자 — P-03-c · 주택 출자 원조합원은 기본안 종전주택 취득일 + 확인 필요 W3, P-03-V20 — 결론이 갈려 O-50으로 질문) · O-38 토지 출자 단기세율 = 준공일(**P-03-g**) · O-39 #12의 12의2·구 12호 = 세대원 건물 취득일(P-03-c, 확인 필요 W1). P-03-V5·V17·V18은 해소. 남은 질문: O-48(#12 선언 때 단기세율·위기 취득 판정일) · O-49(준공일 필수 확대) · (검토 반영) O-50(주택 출자 원조합원 위기 취득 판정일) · O-51(상속·이월과세 토지 출자 §104② 기산) |
| **Q-3** (MS-25) | 양도일 현재 비거주자면 엔진이 「소득세법 시행령」 §167의3①3호(조특법 §97·§97의2·§98 감면임대 — 거주자 요건) 중과 배제를 적용하지 않는다(조심2013서4322). 5호는 확인 필요만 | **P-01-b** | 새 leaf `lib/tax-engine/surcharge-non-resident.ts`를 둔다. `runMultiHouseSurchargeStep`의 `housesForSurcharge`(`transfer-tax-judgment-steps.ts:137-149`)에서 **양도 주택 행의 3호만** 닫는다. 명부 행의 3호는 표 ⑤·겸용 경로까지 넓어져 닫지 않는다(P-01 결정표). 표 ⑤ 행 간이 판정은 결론을 바꾸지 않고, 비거주자이고 3·5호 표지를 끈 반사실로 결론이 바뀌면 그 행에 확인 필요 **S8**(1차 계획의 「S7」 — P-04-b와 id가 겹쳐 교차 검토로 바꿈, S-15)을 단다(O-2 수정안). D6 전환의 비거주자 재답 고지 문장은 P-08-c가 넣고 P-01-b는 확인 anchor만 둔다(S-16). 고지는 넷이다. N1은 3호를 쓰지 않은 이유, N2는 양도 주택 5호 확인 필요, N3은 다른 주택 3·5호로 선 10호의 확인 필요, N4는 15호·13호(§154① 연결)의 확인 필요다(MS-42, §180의2① 단서 충족자는 뺀다). 메뉴 계획서 §1(`multi-house-surcharge-judgment-menu.plan.md:52`)·§4.1(`:234`)에 결정 변경을 기록한다. **영향 정정**: 결정표의 「엔진 공용이라 양도세 계산기 결론도 바뀐다」는 현행 코드에서 성립하지 않는다. 단건 route가 `transferorNonResidentAtTransfer`를 400으로 거절하고(`app/api/calc/transfer/route.ts:119-135`), 다건 refine도 거절한다(`lib/api/transfer-tax-schema-multi-refines.ts:80`). 계산기 폼에는 비거주자 칸이 없다. 그래서 바뀌는 곳은 판정 메뉴와 엔진 직접 호출뿐이다 → O-1 | P01-V1 · V2 · V10 · V11(착수 전 probe — V5는 P01F-01로 해소) · P01-V7(verify:legal) · P01-V9(D6 전환 — P-08-c 뒤) · O-1 · O-2 |
| **Q-4** (MS-43) | 「1세대 아님」 선언 시 결론(중과)을 유지한다. 「1세대가 아니라고 선택해 1세대1주택 의제 배제(15호·13호)를 적용하지 않았다」 설명을 더하고, 1세대 OFF면 S1 민감도를 내지 않는다 | **P-12-a** | **(P-12 검토 L01로 설계 변경 — 반사실 방식)** 1차의 「호 선택 헬퍼 `closedDeemedOneHouseClause` + 1세대 OFF·중과면 늘 문장」은 버렸다. `buildSurchargeNarrative`가 1세대 OFF이고 단계가 `surcharged`일 때만 같은 입력을 `isOneHousehold: true`로 `runMultiHouseSurchargeStep`에 한 번 더 돌린다. 그 결과 `surchargeType === "none"`이면 반사실의 `exclusionReasons[].detail`을 그대로 「1세대가 아니라고 선택해 적용하지 않은 중과 배제: …」 문장으로 단다(배제 사유가 없으면 대체 문장 — P-12-V12). 그래서 15호·13호뿐 아니라 그 양도일·세대의 실제 호(구 6·8호, §155⑤, §167의11①13호 등)가 엔진 detail로 나오고, 설명문 쪽에 `resolveClause` 사본을 만들지 않는다. 문장은 결론이 중과로 남은 단계에만 단다(한시 유예·배제로 이미 비중과면 반사실을 돌리지 않는다). S1만 1세대 게이트를 따르고 S2·S3는 남는다. 이 때문에 `buildSurchargeNarrative`에 필수 값 `surchargeExclusionByReduction`이 더해지고 payload `:283` 한 줄이 바뀐다(「app/api diff 0」이 아니다). 인자는 P-03-e가 만든 사실 묶음 객체의 필드로 더한다(S-14). MS-80은 `isOneHousehold` 타입 주석이다(구 §167의11①6·7호에는 1세대 게이트가 없다는 부재 서술 포함 — O-47). 결론·`rateImpact`·행 결과가 하나라도 바뀌면 멈춘다 | O-34(반사실 방식이 Q-4 취지와 맞는지) · O-35 · O-36 · O-47(구 6·7호 1세대 게이트 — P-12-a를 막지 않음) · P-12-V9 · P-12-V12 · P-12-V13 |
| **Q-5** (C37) | 위기 취득 특례(2009.3.16.~2012.12.31. 취득) 설명문에 「소득세법」 부칙(2008.12.26.) 제14조(2010.12.27. 개정)와 기획재정부 재산세제과-1422를 근거로 표기한다(원 계획서 V-9 변경) | **P-11-a2**(출처 칸 `sources`는 P-11-a1 — R-14) | `legal-codes/surcharge-transition.ts`에 `CRISIS_ACQ_SOURCES`(부칙·해석례)를 둔다. 설명문 `NarrativeStep`에 필수 칸 `sources`를 새로 두고, 부칙·해석례는 `basis`가 아니라 `sources`에만 싣는다. `basis`에 넣으면 인용 파서가 법령명 자리가 깨진 모달을 만든다(p11-3 실측). 부칙 ②는 「삭제 <2012.1.1>」이라 ①만 표기하고, 장특 문장(「따로 판단합니다」)은 그대로 둔다. `coverage.ts`의 `UNVERIFIABLE_LAW_NAMES`에 새 키 「소득세법 부칙」을 실독 기록과 함께 넣는다. 파서가 lawAbbr를 「소득세법 부칙」으로 읽는 것을 실측했다. 계산기 카드 리터럴(`MultiHouseSurchargeDetailCard.tsx:106`)은 상수로 바꾸고, 원 계획서 V-9(`:491`)에 변경을 기록한다. 법령 상수 문자열에 「(법률 제N호…)」 표기는 쓰지 않는다 | **P-11-V1**(재산세제과-1422 원문·일자) · **P-11-V2**(부칙 ① 후속 판 존속) — 둘 다 **P-11-a2만의** 착수 조건이다(P-11-a1·P-11-b는 막지 않는다). P-05-V7은 부칙 제14조 실독(MST 131369 — ① 세율만, ② 삭제 <2012.1.1>)으로 해소됐다(X-2). **V1에서 해석례 원문·일자를 확인하지 못하면 「부칙만 싣기」로 스스로 줄이지 않는다** — Q-5가 둘 다 표기하라고 정했으므로 P-11-a2를 멈추고 사용자에게 묻는다(교차 검토 정정 — P-11 §9·§10 반영) |
| **Q-6** | 새 입력 칸 3종을 모두 신설한다 | **P-02-b**(MS-15) · **P-07-d**(MS-23) · **P-07-f**(MS-05). 전환 배선은 **P-08-e** | **MS-15**: 폼 `marriageNewAcquisition`(예/아니오/모름)을 와이어 `marriageMerge.newAcquisitionSinceMarriage`로 보낸다. 컴포넌트는 `MarriageNewAcquisitionQuestion`이다. 「예」·「모름」·미응답이면 ⑨를 차감하지 않고, 「모름」·미응답은 확인 필요 N1을 단다. 계산기는 ⑧로 막고 판정 메뉴는 막지 않는다(P-02 0-8 → O-5). ④는 값이 있으면 게이트 없이 싣는다(0-6). 같은 날 먼저 양도한 혼인 뒤 취득 주택은 응답에 맡기지 않고 ④가 와이어 `marriageMerge.sameDayPriorAcquisitionDates`로 단서 날짜를 보내 엔진이 닫는다(P-02 0-13). 위젯은 `HousesListSection`에만 두고 `Step4.tsx`는 열지 않는다(P-02 0-14). **MS-23**: `employeeHousingInUse`·`employeeHousingEndDate` 택일이다. leaf는 `employee-housing-usage-status.ts`, 컴포넌트는 `EmployeeHousingUsageFields`이고 어린이집 `DayCareUsageFields`·`daycare-usage-status.ts` 패턴을 따른다. 10년 미만이고 상태가 미상이면 §167의3④ 의제가 불성립이다. 명부 행 칸은 계산기·두 메뉴 모두에 두지만, **양도 주택 칸과 그 ⑧은 다주택 중과 메뉴에만** 둔다 — 양도 주택 자신의 4호는 10년 이상만 보고 10년 미만 상태는 표 ⑤·D6(메뉴 전용)에서만 쓰여 계산기 결론에 닿지 않기 때문이다(P-07 검토 L03·S06). Q-6 「계산기에도 반영」은 결론에 닿는 명부 행 칸으로 충족한다. **MS-05**: 9호 단서 3상태 `redevelopmentZoneAnswer`(와이어는 `redevelopmentZoneUnknown` 1키 — undefined의 뜻은 바꾸지 않는다)와, 12호 토글 `smallNewHouseDeclared` + 취득가액·전용면적·준공일·준공 후 미분양 + 아파트 여부(O-16)다. 질문 자리는 새 섹션 `SellingHouseSmallHouseFactsSection`이다. 주택1+권리1 세대도 볼 수 있게 2주택 섹션 밖에 둔다. 세 칸 모두 같은 ④·엔진을 쓰는 양도세 계산기에 그대로 반영된다 | P-02-V5 · V9 · V10 · P-07-V1 · V12 · V14 · V15 · P-08-V6 |

---

## 2. 전역 PR 순서와 의존

### 2.1 순서 원칙을 적용한 결과

- **(a) 800줄 선행 분리**: 분리 전용 PR은 없다(§0.2). `Step4.tsx`(760)는 **P-03-b** 첫 커밋에서(교차 검토 정정 — P-02-b는 Step4를 열지 않는다, P-02 0-14 · R-1), `transfer-tax-rental-housing-step.ts`(790)는 P-05-a 첫 커밋에서 기능 변경 없이 분리한다.
- **(b) 같은 파일 직렬화**: 51개를 한 줄로 세웠다(2026-12-06 P-03-g 추가). 같은 파일을 고치는 PR은 이 순서대로 머지하고, 뒤 PR이 앞 PR의 base에서 diff를 이식한다(§3.2).
- **(c) 새 입력 칸이 전환표보다 먼저**: P-02-b·P-07-d·P-07-f(그리고 전환 함수를 고치는 P-05-f)를 P-08 전체보다 먼저 둔다. 그래서 P-08-a의 완전성 가드(`SELLING_EXCLUSION_DISPOSITION satisfies`)가 새 칸까지 포함해 한 번에 선다. P-08-e는 왕복 단언과 `KEEP_FORM_KEYS` 확인만 남는다.
- **(d) 엔진 결론 high 먼저**: 1~25번이 high 22건을 모두 덮는다. MS-21·22는 (c) 때문에 20·22번이다.
- **(e) 리뷰 가능한 크기**: 묶음 절의 PR 분할을 그대로 쓴다. 가장 큰 것은 P-07-f(새 칸 7개)와 P-02-b(14지점)다. Step4 분리는 P-03-b의 첫 커밋으로 따로 둔다.

### 2.2 묶음 절과 다르게 정한 것 (통합 판단)

| # | 묶음 절의 안 | 이 계획의 결정 | 근거 |
|---|---|---|---|
| R-1 | P-02(1차): Step4 분리를 P-02-b에서. P-03: P-03-b 첫 커밋에서(섹션 ②). **P-02 검토 S06(0-14)**: P-02-b는 `Step4.tsx`를 열지 않는다 | **P-03-b 첫 커밋에서 한 번만 한다**(교차 검토로 1차 결정을 뒤집음). 기능 변경 0 커밋으로 따로 두고, 그 위에서 게이트 인자(`Step4.tsx:166-169`)만 바꾼다. P-03 §7·§11을 이 결정으로 고쳤다 | P-02-b의 새 위젯은 `HousesListSection` 한 곳에만 둔다. 게이트가 열리는 자산 종류(주택·재개발 완공 APT)는 늘 명부를 렌더해 Step4의 `PresaleRightsSection` 블록(`:420-430`·`:485-495`)에는 위젯이 보일 수 없다(P-02 0-14, `p02sync-01` [4]). 그래서 Step4를 처음 고치는 PR은 P-03-b(9번)다. CLAUDE.md 「기회주의적 분리」에 따라 그 PR이 분리한다. 이음매 후보 둘은 직접 확인했다. ① 「세대·주택 현황」 `Step4.tsx:314-436`(약 123줄), ② 「1세대1주택 비과세 판정」 `:438-619`(약 182줄). 어느 쪽이든 ≤700이다. 이음매는 P-03-b에서 props 수를 보고 정한다(P-02-V11 — 막는 PR이 P-03-b로 바뀜) |
| R-2 | P-02 열린 질문 1(D6-1을 P-8에 넣을지) · P-08 열린 질문 3(⑧ 겹침 조율) | **D6-1 = P-08-c로 확정한다.** P-08-c → P-02-c 순서로 둔다. 「배우자 보유 필수」 ⑧은 P-08-c만 넣는다 | 두 묶음의 추천이 같다. P-02는 중과 메뉴 ⑧에 배우자 보유 필수를 더하지 않는다(P-02 0-8). 그래서 코드는 겹치지 않는다. 다만 0-8의 근거 선례가 바뀌는 문제는 남는다 → O-5 |
| R-3 | P-11-c와 MS-05는 「먼저 머지되는 쪽 기준」. 1차 통합은 「P-07-f가 `?? 0`을 걷고 ND-3을 갱신한다」고 적었다 | **P-11-d(16a) → P-11-c(17) → P-07-e(18) → P-07-f(19)** 순서다 | P-11 D-10: `formatSmallNewHouseDetail` 헬퍼를 MS-05가 쓰면 한 곳만 고치면 된다. `count.ts`(747)도 P-11-d(+2)·P-11-c(+1)가 먼저 연다. **전제 정정(P-11 R-P11-1)**: P-07 계획에는 `?? 0` 변경이 없다(grep). 면적 미입력이 12호 가·나목을 성립시키는 결함은 새 PR P-11-d가 맡는다. P-07-f는 P-11-d·P-11-c 뒤에 헬퍼에 준공일·준공 후 미분양만 더하고, 회귀 목록에 MA-1~MA-6·ND-1~5를 넣는다(P-07 §11에 반영) |
| R-4 | P-04-b·P-05-b는 P-02와 「순서 무관」 | **P-02-a·b 뒤**에 둔다 | P-04-b의 배우자 차감 가드는 `marriageSubtractionApplied`를 그대로 따른다. P-02가 이 값의 성립 조건을 바꾸므로 09-10 시료 기대값이 P-02 뒤에 확정된다. P-05-b가 넣는 카드 행(취득일 = 양도일)이 ⑨ 단서 날짜 목록에 걸리는지(P-05-V2)는 P-02-a의 새 날짜 목록과 MS-15 칸이 있어야 잴 수 있다 |
| R-5 | P-03-d 「P-08 swap PR과 rebase 순서 조율」 | **P-08-a~e 뒤(25번)**에 둔다 | P-03-V16의 제안 순서(P-08 → P-02 Q-1 → P-03-d)와 같다. `assetFromRow`·`rowFromSelling`을 P-08이 먼저 표로 바꾼다 |
| R-6 | P-10-a·P-12-a·P-02-c 「S1 가드·유니온 머지 순서 합의」 | **P-02-c → P-12-a → P-10-a** 순서다 | P-10-a가 마지막에 `surchargeRowSensitivity`를 크게 고친다(+120). S4 유니온과 1세대 가드를 먼저 받아 하나로 합친다(P-10 되돌림 조건) |
| R-7 | P-06-a 선행 「P-3 MS-20 머지 순서 합의」 | **P-03-b 뒤** | 같은 `grace-period-scope.ts`(`:48` 게이트 · `:50` MS-04 술어)를 고친다. 게이트 5곳 변경이 먼저 들어간다 |
| R-8 | P-06-c 「P-7·P-1과 exclusion.ts 순서 합의」 | **P-07-f 뒤** | P-01-b는 `exclusion.ts`를 열지 않는다(P-01 §7 「건드리지 않는 파일」). 겹치는 것은 P-07-f(9호 단서)뿐이다 |
| R-9 | P-11-b 선택 커밋 D-9(`s3Message` 절대기한) | **P-10-a 뒤**에 rebase한다 | P-10-a(MS-32)가 같은 S3 문구(`multi-house-surcharge-narrative.ts:131-133` 부근)를 고친다. 같은 문장을 두 PR이 고친다 |
| R-10 | P-03 열린 질문 「Step4 분리를 어디서」 | R-1로 해소. 사용자에게 묻지 않는다 | — |
| R-11 | P-03-f(MS-68 안전망, 테스트만)는 1차 통합에서 8단계(42번) | **맨 앞(0번)**으로 옮긴다(P-03 검토 §11 요청) | 같은 게이트·문장을 고치는 PR — P-03-b(`grace-period-scope.ts:48`) · P-06-a(`:50`) · P-06-b(`narrative-steps.ts:218-221`) · P-09-c(설명문 결론) · P-11-a1(`sources` 필수) · P-11-b(나목 유예 문장) — 보다 먼저 들어가야 안전망 구실을 한다. 뒤 PR이 MH-G1~G4 단언을 바꿀 때는 의도한 변경만 갱신하고 형제 단언은 남긴다(메모리 「공유 단언 반전 = 형제 안전망 소실」). 42번은 비운다 |
| R-12 | P-05-c(출처 표시)는 1차 통합에서 37번. P-05-f(D6 카드 임대 호)는 1차 통합에 없음 | **P-05-c → 7a, P-05-f → 7b**(P-05-b 바로 뒤). 37번은 비운다 | P-05 §11·§12: P-05-b는 메뉴 표에 행을 더하지 않고 주택 수만 바꾼다(a-1이면 1 → 3). 출처 표시가 30개 PR 뒤로 밀리면 master에 설명 없는 주택 수가 남고 D6 행↔headline 갈림도 남는다. P-05-c가 앞으로 오면서 `SurchargeHouseTable`·`SurchargeSellingDetail`·`MultiHouseSurchargeDetailCard`·`MultiHouseSurchargeSidebar`·`MultiHouseSurchargeResultView`를 고치는 뒤 PR(P-03-a·P-10-b·P-11-a1·P-11-a2·P-06-d·P-12-c·P-01-c)이 P-05-c base에 이식한다(§3.2). P-05-f는 전환 함수를 고치므로 P-08-a보다 앞이어야 한다(S-12) |
| R-13 | P-06-e(조건부 N-1)는 1차 통합에서 47번 | **P-06-a 바로 뒤(12a), P-07-d 앞**(조건부 — O-11 (b)). 47번은 비운다 | P-06 머리 반영 요청. P-06-e는 P-06-a의 helper `housingPlusRightsAtTransfer`로 게이트 4종(`house-count-inputs-scope.ts` 3곳 · `tax-incentive-rental-scope.ts`)을 바꾸고, P-07-d가 같은 양도 주택 자체 배제 섹션을 연다. `household-house-count.ts`·`grace-period-scope.ts`는 P-06-e가 열지 않는다(P-06 §7) |
| R-14 | P-11-a 하나(MS-52 + C37) | **P-11-a1(35, MS-52 — 선행 없음) · P-11-a2(35a, C37 + D-11 — P-11-V1·V2 착수 조건)**로 나눈다. P-11-b의 선행은 a1이다 | P-11 검토 S04: 외부 원문 확인(V1·V2)이 막히면 MS-52와 P-11-b까지 같이 막혔다. `MultiHouseSurchargeDetailCard.tsx:106` 리터럴은 P-11-a2가 고친다(§3.2) |
| R-15 | 표 ⑤ 행 민감도 id: P-04-b(MS-09)와 P-01-b(MS-25)가 둘 다 새 id `"S7"`을 잡았다 | **P-04-b(6번, 먼저 머지)가 S7, P-01-b(26번)는 S8**로 바꾼다(P-01 전체 반영). push 순서는 P-10-a E7이 정한다: S4 → S8 → S1 → S2 → S3 → S5 → S6 → S7 | 같은 `surchargeRowSensitivity`(`multi-house-surcharge-narrative.ts:139-163`) 유니온에 같은 문자열이 두 뜻으로 들어가면 테스트 단언(`["S7"]`)이 서로를 가린다. 평가 자리도 다르다 — S7은 `:144` 가드 뒤(중과 행), S8은 S4처럼 가드 앞(비중과 행). P-10 E0·E7·§8, P-02 E5에 반영했다 |
| R-16 | 설명문 시그니처: P-03-e `carryoverCounterfactualStage?`(선택) · P-12-a 필수 인자(1차 「`isOneHousehold`」 → 검토 L01로 `surchargeExclusionByReduction`·`oneHouseholdCounterfactual`) · P-09-c `rateFacts?` · P-11-b `graceContractDate?`를 모두 위치 인자로 덧붙이는 안 | **P-03-e가 `buildSurchargeNarrative`·`buildNarrativeSteps`의 마지막 인자를 사실 묶음 객체로 만들고, 뒤 PR은 필드만 더한다**(S-14) | 위치 인자로 쌓으면 P-03-e(11)의 선택 인자 뒤에 P-12-a(28)의 필수 인자가 와서 TS 순서 오류가 나거나, P-12-a가 P-03-e 호출부의 인자 순서를 바꿔야 한다. P-09 §8은 「P-09-c(34)가 P-11 뒤」라고 적었는데 P-11-b는 36번이라 틀렸다. P-11 R-P11-3 제안을 채택했다. P-03 §3.3 · P-12 §3.1 · P-09 §3.3·§8 · P-11 E-5-1에 반영했다 |
| R-17 | D6 전환의 비거주자 재답 고지: P-01-b U-4(새 문장) · P-08-c §3.3(f)(같은 뜻 문장) | **P-08-c(21)가 문장을 넣는다. P-01-b(26)는 `swap-selling-house.ts`를 고치지 않고 확인 anchor만 둔다** | 두 PR이 같은 전환에 같은 뜻의 `reAnswer` 줄을 하나씩 넣어 두 번 뜬다. P-08-c가 먼저 머지되고 비거주 기간(`nonResidentPeriod`)까지 다룬다. P-08 §3.3(f) 끝의 요청(「P-01-b anchor에 확인 줄」)과도 맞는다. P-01 U-4·§4·§7·§11에 반영했다 |
| R-18 | `swap-selling-house.test.ts`의 SW-8: P-05-f(7b)와 P-08-a(20)가 둘 다 SW-8을 잡았다 | **P-05-f는 SW-14**로 바꾼다 | P-08-a가 SW-8~SW-13을 이미 배정했다. P-05 §7·§11·§12, P-08 §4에 반영했다 |
| R-19 | P-12 §12: P-10-b가 p3c 파일에 NR-11(MS-76)을 만든다고 적음. P-10 검토 L09는 NR-20으로 바꿨다 | **P-10-b는 NR-20, P-12-a는 `NR-Q4-1~14`** | 두 절의 서술을 맞췄다(P-12 §0·§5·§12, P-10 §5.2). 번호는 부딪치지 않는다 |
| R-20 | (2026-12-06 O-38 반영) 엔진 개정안: O-38(토지 출자 단기세율 준공일 기산)을 새 PR P-03-g로 뗀다. UI 개정안: O-37·O-38·O-39를 모두 P-03-c에 넣는다 | **P-03-g(10a)로 뗀다.** P-03-c 바로 뒤에 두고, 「단기세율」 화면 문구(hint·⑧⑫ 메시지 낱말·대비표 줄)도 P-03-g가 낸다. P-09-c(34)의 선행에 P-03-g를 더한다(S-18 해소) | O-38은 조정대상지역·다주택과 무관하게 세액을 바꾼다 — 비조정·명부 없음·1세대 아님에서 312,741,000원 → 587,125,000원(`o3x-eng-4` N2). P-03-c의 나머지 변경은 중과 판정에만 닿는다. 엔진 파일도 `transfer-tax-rate-calc.ts:437-444` 한 곳이고 `calcTax`를 모든 경로가 거쳐 회귀 목록이 따로 필요하다. 근거 해석례(사전-2021-법령해석재산-1236)가 승계 사안이라 되돌림 단위를 나눈다. 선행이 P-03-c인 이유: ⑧⑫ 준공일 필수 무조건화가 먼저 들어가야 빈 준공일이 토지 취득일로 세는 침묵 fallback이 생기지 않는다. UI 안의 이유(엔진 echo 선행)는 이 순서로 충족된다 |

### 2.3 전역 순서 표

「선행 PR」 열에는 묶음 절의 선행과, 이 계획이 통합하며 더한 교차 선행을 함께 적었다. 같은 파일 직렬화만 필요한 경우는 순번으로 갈음하고 적지 않았다. **행 순서가 머지 순서다.** 순번은 묶음 절들이 인용하는 1차 번호를 그대로 두고, 교차 검토로 옮기거나 새로 생긴 PR만 0·7a·7b·12a·16a·35a로 끼워 넣었다(37·42·47은 비움). 2026-12-06 결정 반영으로 생긴 P-03-g는 10a다. 「착수 조건」은 그 PR을 막는 V-n·열린 질문이다(§4·§5).

| 순번 | PR ID | 묶음 | 제목 | 항목 | 주 파일 | 선행 PR |
|---|---|---|---|---|---|---|
| 0 | P-03-f | P-03 | 한시 유예 나·다목 메뉴 안전망 테스트 | MS-68 | 테스트만(route anchor · result-table UI) | — (맨 앞 — R-11. 1차 통합 42번에서 옮김) |
| 1 | P-01-a | P-01 | 잔금 전 멸실 범위 밖 처리 · ⑤ 시뮬레이션의 메뉴 전용 사실 차단 | MS-01 · MS-17 | `surcharge-judgment-payload.ts` · `surcharge-simulation.ts` · `data/demolished-before-balance-era.ts` · `StepSimulation.tsx` | — |
| 2 | P-04-a | P-04 | §155④3호 2019.2.12. 시행 게이트 · 구 §167의10①5호 요양급여 게이트 | MS-11 · MS-10 | `one-house/parental-care-age.ts`(호출부 9곳) · `multi-house-surcharge-deemed-exclusion.ts` · `legal-codes/transfer-one-house.ts` · `one-house/unmet-exceptions.ts`(725) | — |
| 3 | P-05-a | P-05 | ⑳ A 거주주택 중과 시 장특 배제를 시나리오와 무관하게 + 790줄 분리 | MS-18 | `transfer-tax-rental-housing-step.ts`(790 → 첫 커밋 분리) · 신규 `-notices.ts` | — (착수 조건: P-05-V3 · V6 · V11 · O-40 답 — 없으면 기본안 (a)) |
| 4 | P-02-a | P-02 | 혼인일 현재 게이트 · 단서 경로(§167의3⑨/§167의4⑤) · 근거 · 닫힘 사유 | MS-14 · MS-13 · MS-40 · MS-55 · MS-72 | 신규 `multi-house-surcharge-marriage-subtraction.ts` · `multi-house-surcharge.ts` · `spouse-holding-at-transfer.ts` · `lib/calc/spouse-holding-scope.ts` · `narrative-steps.ts` | — |
| 5 | P-02-b | P-02 | MS-15 「혼인 뒤 새로 취득한 주택·권리」 새 칸 14지점 + 같은 날 먼저 양도 단서 날짜(`sameDayPriorAcquisitionDates`) | MS-15 | 신규 `MarriageNewAcquisitionQuestion.tsx` · `HousesListSection.tsx`(위젯 한 곳 — `Step4.tsx`는 열지 않는다, P-02 0-14) · `calc-wizard-form.types.ts` · `transfer-tax-api-body-blocks.ts` · `transfer-tax-schema-base-shape.ts`(722) · `engine-input.ts` · `route-property-input.ts` | P-02-a |
| 6 | P-04-b | P-04 | 구 §167의11①6·7호 합가 전 보유 구성 게이트 · 배우자 차감 가드 · ⑭ 배선 5곳 | MS-09 | `deemed-exclusion.ts` · `data/surcharge-old-clauses-era.ts` · `transfer-tax-judgment-steps.ts` · `mixed-use-asset-input.ts` 등 ⑭ 5곳 | P-04-a · P-02-b (착수 조건: P-04-V3 · V9) |
| 7 | P-05-b | P-05 | 중과 주택 집합에 ⑳ 카드 임대 호 합성(R2·R4·① 열기) · 0061 carveout 표식 · 메뉴 payload carveout | MS-12 · MS-19 · MS-03 · MS-45(엔진 echo) | `transfer-tax-surcharge-house-set.ts` · `one-house/merge-rental-carveout.ts` · `transfer-tax-judgment-steps.ts` · `surcharge-judgment-payload.ts` | P-05-a · P-02-a · P-02-b (착수 조건: P-05-V2 · V3① · V5 · V6 · V9 · V12 · V13 · V15 · O-41 답 — 없으면 기본안) |
| 7a | P-05-c | P-05 | 카드 임대 호 출처 표시 · 중과 메뉴 ⑧ 경고 · 카드 컴포넌트 주석 | MS-45 · MS-12(표시) | `SurchargeHouseTable.tsx` · `SurchargeSellingDetail.tsx` · `MultiHouseSurchargeResultView.tsx` · `MultiHouseSurchargeDetailCard.tsx` · `RentalHousingExceptionSection.tsx`(727, 주석만) · `one-house-exemption-validate.ts` | P-05-b (R-12 — 1차 통합 37번에서 옮김) |
| 7b | P-05-f | P-05 | D6 전환 — §155⑳ 카드 임대 호를 명부 행으로 옮기는 대응(또는 고지만) · cleared 고지 | MS-12(D6) | `lib/calc/swap-selling-house.ts` · 신규 `lib/calc/rental-units-to-roster-rows.ts`(이름은 Do에서 확정) | P-05-b (R-12 · 착수 조건 P-05-V14). P-08-a보다 먼저(S-12) |
| 8 | P-03-a | P-03 | 12의2·구 12호 기산 엔진 leaf + 명부 행 원조합원·상속 기산 | MS-16(G4-01) · MS-24 | 신규 `multi-house-surcharge-holding-start.ts` · `multi-house-surcharge-exclusion.ts`(710) · `transfer-tax-api-houses.ts` · `transfer-tax-schema-sub.ts` · `transfer-route-multi-house.ts` | — |
| 9 | P-03-b | P-03 | 양도 주택 경위 블록 원조합원 기산 + 클라이언트 leaf + 화면 게이트 5곳 | MS-16(G4-02) | `selling-house-origin-scope.ts` · 신규 `lib/calc/surcharge-holding-start.ts` · `grace-period-scope.ts` · `spouse-holding-scope.ts` · **`Step4.tsx`(760 → 첫 커밋 분리, R-1)** · `GracePeriodSection.tsx` · `Step2.tsx` | P-03-a · P-02-b(같은 `spouse-holding-scope.ts`) |
| 10 | P-03-c | P-03 | 재개발 완공APT 승계·토지 출자 12의2 준공일 기산 + 두 축 구분 표시 (Q-2) + (2026-12-06) 위기 취득 판정일 준공일(O-37) · #12 기산 세대원 건물 취득일(O-39) · 준공일 필수 무조건화 | MS-20 | `transfer-tax-judgment-steps.ts` · `one-house/redev-apt-judgment-input.ts` · `transfer-tax-surcharge-predicate.ts` · `multi-house-surcharge-holding-start.ts`(위기 취득 판정일 leaf) · `multi-house-surcharge.ts:548-549` · `transfer-tax-helpers.ts`·`transfer-result.types.ts`(echo 한 줄씩) · `transfer-tax-validate-redev.ts` · `transfer-tax-schema-required-refines.ts` · `lib/calc/redev-field-scope.ts` · `MultiHouseSurchargeDetailCard.tsx`(위기 취득 판정일 구절 — `original_member_house` 갈래만, O3X-S01) · `narrative-steps.ts`(한 문장) · 신규 `RedevHoldingStartMapNotice.tsx` · 신규 `SurchargeHoldingStartLine.tsx`(재개발 위기 취득 줄 포함 — O3X-S01) · (검토 반영) `transfer-tax-precalc.ts`(계산기 갈래 W → 호출부 `warnings` — O3X-S01) · `lib/api/transfer-tax-schema.ts`(⑫ 컴패니언 준공일 필수 — O3X-S06) · `HouseholdBuildingCarryoverSection.tsx` title(O3X-S10) · 영향 `e2e/` spec(OL-E2 등 — O3X-S05) | P-03-b (배포 전 O-49 답 — 기본안 수용) |
| 10a | P-03-g | P-03 | (2026-12-06 O-38 반영 — 신설) 토지 출자 원조합원 신축주택 단기세율(§104②) 준공일 기산 | MS-20 | `transfer-tax-rate-calc.ts`(741 → 약 747, `:437-444`·`:592`·`shortTermNote` — 가드는 원 입력 사실 O3X-L01) · (검토 반영 O3X-S02) `transfer-tax-redevelopment.ts`(**750 — 첫 커밋 분리** 뒤 결과 `shortTermNote` 전파 한 줄) · `one-house/redev-apt-judgment-input.ts`(`redevRateBasisAcquisitionDate`) · `RedevelopmentBlock.tsx`·`RedevHoldingStartMapNotice.tsx`(「단기세율」 낱말·줄) · ⑧⑫ 메시지 낱말 | **P-03-c**(R-20) |
| 11 | P-03-e | P-03 | 이월과세 대상 증여 주택 반사실 확인 필요 + 설명문 사실 묶음 객체 도입(S-14) | MS-02 | `gift-household-payload.ts` · `transfer-tax-schema-base-shape.ts` · `gift-household-basis-route-map.ts` · `engine-input.ts` · `route-property-input.ts` · `surcharge-judgment-payload.ts` · `narrative-steps.ts` | — (P-03-f 뒤) |
| 12 | P-06-a | P-06 | 한시 유예 나·다목 입력 게이트가 주택+권리 세대를 센다 | MS-04 | `lib/calc/grace-period-scope.ts` · `lib/calc/household-house-count.ts`(727 → 약 740, helper `housingPlusRightsAtTransfer`) · `SurchargeJudgmentSection.tsx` · `GracePeriodSection.tsx`(D-5 문구·조문) | P-03-b (O-42 — 형제 결함 N-2 포함 여부, 기본안 포함) |
| 12a | P-06-e (조건부) | P-06 | 형제 결함 N-1 — 양도 주택 자체 배제 섹션 게이트 4종도 주택+권리 수로 · 세 섹션 괄호 문구 병기 | N-1(리뷰 MS 밖, 마커 `MHS2612-N1`) | `lib/calc/house-count-inputs-scope.ts`(3곳) · `lib/calc/tax-incentive-rental-scope.ts` · 세 섹션 괄호 문구 | P-06-a (조건: O-11 (b) 승인 · R-13 — 1차 통합 47번에서 옮김) |
| 13 | P-07-a | P-07 | 중과 메뉴 ⑧ 정합 소형 묶음 + Step3 소재지 동·호 저장 | MS-08 · MS-57 · MS-58 · MS-59 · MS-60 | `house-row-required-issues.ts` · `transfer-tax-validate-surcharge-axis.ts` · `multi-house-surcharge-validate.ts` · `surcharge-price-criteria.ts` · `one-house-exemption/steps/Step3.tsx`(660) | — |
| 14 | P-07-b | P-07 | 양도 주택 2호 장기임대 선언 ⑧ 필수 검사 + ⑫ 양도 행 제외 제거 | MS-07 | `house-row-required-issues.ts` · `transfer-tax-validate-surcharge-axis.ts` · `transfer-tax-schema-household-refines.ts` | P-07-a |
| 15 | P-07-c | P-07 | 중과 메뉴 도입 전 주석 정정 + 중과 route 400 `property.` 접두어 정규화 | MS-61 · MS-56 | `surcharge-price-criteria.ts` · `multi-house-surcharge-validate.ts` · `multi-house-surcharge-api.ts` · 주석 7파일 | P-07-a |
| 16 | P-07-d | P-07 | 사원용 주택 4호 「양도일 현재 무상 제공 중 / 제공을 그만둔 날」 택일 (Q-6) | MS-23 | 신규 `employee-housing-usage-status.ts` · 신규 `EmployeeHousingUsageFields.tsx` · `multi-house-surcharge-group-exclusion.ts` · `transfer-tax-api-houses.ts` · `transfer-tax-schema-sub.ts` · `-required-refines.ts` · `transfer-route-multi-house.ts` · `swap-selling-house.ts` · `legal-codes/transfer-house.ts`(714) | P-07-b |
| 16a | P-11-d | P-11 | 명부 행·양도 주택 전용면적 미입력 → 12호 가·나목 불성립 + 확인 필요 | P-11 자체 발견(high · 세액 과소, 마커 `MHS2612-P11D`) | `multi-house-surcharge-12ho.ts` · `multi-house-surcharge-count.ts`(747, +2) | — (착수 조건 P-11-V9 · V10. R-3) |
| 17 | P-11-c | P-11 | count detail 문구 — 「(VALUE)」 제거 · 괄호 닫기 · `formatSmallNewHouseDetail` 헬퍼(면적 미입력 갈래 없음 — P-11-d가 먼저 불성립으로 만든다) | MS-53 | `multi-house-surcharge-count.ts`(747) · `multi-house-surcharge-exclusion.ts` · `multi-house-surcharge-12ho.ts` | P-11-d |
| 18 | P-07-e | P-07 | 인구감소지역 세컨드홈 12호 다·라목 가액 한도를 취득일 현재 기준시가로 | MS-06 | `multi-house-surcharge-12ho.ts` · `multi-house-surcharge-count.ts`(747) · `HouseEntrySpecialExclusionSection.tsx` · `HouseEntryEditor.tsx` | P-07-d · P-11-c |
| 19 | P-07-f | P-07 | 양도 주택 정비구역(9호 단서 3상태) · 소형 신축/준공 후 미분양(12호 가·나목) 칸 신설 (Q-6) | MS-05 | 신규 `selling-house-12ho-9ho.ts` · 신규 `SellingHouseSmallHouseFactsSection.tsx` · `HousesListSection.tsx` · `transfer-tax-api-houses.ts` · `multi-house-surcharge-exclusion.ts` · `multi-house-surcharge.ts` · `12ho.ts` · `swap-selling-house.ts` | P-06-a(helper) · P-07-c · P-07-d · P-07-e · P-11-d · P-11-c |
| 20 | P-08-a | P-08 | 전환 대응표 완전성 가드 · 5호 상호 이동 · 고지 라벨 · KEEP 전수 단언 | MS-21 · MS-71 · MS-50 · MS-77 · MS-22(고지 처분) | `lib/calc/swap-selling-house.ts` · 신규 `swap-selling-house-parity.anchor.test.ts` | P-02-b · P-07-d · P-07-f · P-05-f(S-12) |
| 21 | P-08-c | P-08 | 파는 사람이 바뀌는 전환(Q-1 전제) — 다른 행·권리 답 비우고 재답 + 중과 ⑧ 배우자 보유 필수 | Q-1 전제(MS-36 선행) · 마커 `MHS2612-Q1` | `swap-selling-house.ts` · `multi-house-surcharge-validate.ts` · `spouse-holding-scope.ts` · `transfer-tax-validate-step1.ts` · `MultiHouseSurchargeCalculator.tsx` | P-08-a · P-02-a |
| 22 | P-08-d | P-08 | 피상속인 세대 A2 — 「모름」·미답 상속 행 전환 차단 · OFF→행 재답 고지 | MS-22 | `swap-selling-house.ts` · `SurchargeHouseTable.tsx` · `MultiHouseSurchargeCalculator.tsx` | P-08-c |
| 23 | P-08-e | P-08 | 새 입력 칸(MS-15·MS-05·MS-23) 전환 배선 확인 | Q-6 새 칸 처분 | `swap-selling-house.ts` · `__tests__/calc/swap-selling-house.test.ts` | P-08-a · P-02-b · P-07-d · P-07-f |
| 24 | P-08-b | P-08 | 전환 시 ⑤ 시뮬레이션 취득가액·필요경비 비우기와 고지 | MS-37 | `one-house-judgment-store.ts` · `surcharge-simulation-input.ts` · `MultiHouseSurchargeCalculator.tsx` | P-08-d(같은 `handleConfirmSwap`) |
| 25 | P-03-d | P-03 | D6 전환 — 원조합원 행의 경위·기존주택 취득일을 양도 주택 블록으로 | MS-16(D6) | `swap-selling-house.ts` | P-03-b · P-08-e |
| 26 | P-01-b | P-01 | 비거주자 3호 배제 차단 · 5호·10호·§154① 연결 확인 필요 · 비거주자 고지 (Q-3) | MS-25 · MS-42 | 신규 `surcharge-non-resident.ts` · `transfer-tax-judgment-steps.ts` · `one-house/non-resident.ts` · `legal-codes/transfer-house.ts` · `surcharge-judgment-payload.ts` · `multi-house-surcharge-narrative.ts`(표 ⑤ S8 — R-15) · `one-house-exemption-validate.ts` · `manifest/additions-transfer.ts`(726) · 메뉴 계획서 | P-01-a · P-08-c(U-4 확인 anchor — R-17) |
| 27 | P-02-c | P-02 | 표 ⑤ 배우자 보유 행 S4 민감도 (Q-1) | MS-36 | `multi-house-surcharge-narrative.ts` · p3b anchor · e2e 1건 | P-02-b · P-08-c · P-08-d(S4-10 차단 짝) · P-01-b(`opts` 인자 — S-15) |
| 28 | P-12-a | P-12 | 「1세대 아님」 설명문(1세대 반사실) · S1 1세대 게이트 · `isOneHousehold` 주석 (Q-4) | MS-43 · MS-80 | `multi-house-surcharge-narrative.ts` · `narrative-steps.ts` · `surcharge-judgment-payload.ts:283`(한 줄) · 타입 파일(주석) | P-02-c · P-03-e(사실 묶음 — S-14) |
| 29 | P-10-a | P-10 | 표 ⑤ 민감도 엔진 — 위기 취득 게이트 · S2 소재지 · S3 기한·보유 · 구 호 S1 · S5(9호) · S6(지구) | MS-31 · MS-33 · MS-32 · MS-29 · MS-34 · MS-35 · MS-47 · MS-73 | `multi-house-surcharge-narrative.ts` · `narrative-steps.ts` · `exclusion.ts`(export만) | P-02-c · P-12-a · P-04-a · P-07-a · **P-03-a**(S3 leaf) · **P-03-c**(위기 취득 판정일 leaf — 원조합원 행이 새로 위기 취득 행이 된다, S-20) · P-04-b(S7) · P-01-b(S8) — O-24 답 |
| 30 | P-10-b | P-10 | 결과 화면·응답 조립·안전망 — 위기 취득 라벨·톤 · 지구·주소 미입력 · 같은 날 권리 · ③ 라벨 | MS-30 · MS-35 · MS-46 · MS-47 · MS-48 · MS-75 · MS-76 | `surcharge-labels.ts` · `SurchargeHouseTable.tsx` · `MultiHouseSurchargeResultView.tsx` · `surcharge-judgment-payload.ts` | P-10-a · P-02-a · P-02-b(RS-7 기대값) · P-02-c(MHF 번호) — O-25 답 |
| 31 | P-06-b | P-06 | 한시 유예 불성립 ⑤ 근거를 세대 구성의 호로 | MS-39 | `narrative-steps.ts`(:218-221) | P-06-a · P-03-e |
| 32 | P-06-c | P-06 | 주택+권리 세대 중과 배제 근거 leaf · §167의11①4·5·8·9호 · §167의4③4호 상수 | MS-41 | `surcharge-exclusion-basis.ts` · `exclusion.ts` · `multi-house-surcharge.ts` · `legal-codes/transfer-house.ts` · manifest | P-07-f |
| 33 | P-09-b | P-09 | ⑤ 시뮬레이션에 공동명의 지분 안분(계산기와 같은 leaf, ④⑫⑬⑭) | MS-26 | `judgment-ownership-share.ts` · `surcharge-simulation-input.ts` · `multi-house-surcharge-api.ts` · 판정 `route.ts` · `surcharge-simulation.ts` · `StepSimulation.tsx` | P-01-a (착수 조건 O-22 · P-09-V1) |
| 34 | P-09-c | P-09 | 세율 영향 카드·설명문 결론의 단기 보유·미등기 반영 · ⑤ 고지 연혁화 · 원조합원 안내 | MS-28 · MS-44 · MS-27 | 신규 `multi-house-surcharge-rate-facts.ts` · (검토 반영 O3X-L04·S04) 신규 `rate-holding-months.ts`(세율 보유 leaf) · `transfer-tax-rate-calc.ts`(P-03-g base에서 기산 블록을 leaf로 옮김 — §3.2) · `surcharge-judgment-payload.ts` · `SurchargeRateImpactCard.tsx` · `narrative(-steps).ts` · `legal-codes/transfer-house.ts` · `manifest/additions-transfer.ts`(726) | P-09-b · P-03-c · **P-03-g**(재개발 단서 삭제의 전제 — S-18 해소) · P-03-e·P-12-a(사실 묶음 — S-14) |
| 35 | P-11-a1 | P-11 | 설명문 출처 칸(`sources`) 분리 · ① 고시 문구 이동 · 화면 출처 줄 · PB 가드 | MS-52 | `narrative-steps.ts` · `SurchargeSellingDetail.tsx` | — (R-14) |
| 35a | P-11-a2 | P-11 | 위기 취득 특례 근거 표기 · 계산기 카드 장특 문장 (Q-5) | C37 · D-11 | `legal-codes/surcharge-transition.ts`(`CRISIS_ACQ_SOURCES`) · `lib/legal-verification/coverage.ts` · `narrative-steps.ts` · `MultiHouseSurchargeDetailCard.tsx`(`:106` 리터럴 + `lthdExcludedBySurcharge` prop) · `TransferTaxResultView.tsx`·`ValuationDetailCards.tsx`(호출부) · `transfer-result.types.ts` Pick · `transfer-tax-aggregate-pickers.ts` · 메뉴 계획서 `:491` | P-11-a1 · **P-03-c**(같은 카드 줄의 위기 취득 판정일 구절 — S-21) (**착수 조건 P-11-V1 · V2** — X-2) |
| 36 | P-11-b | P-11 | 양도 주택 자체 저가주택 배제 근거의 시기 분기 · 주소 없음 문구 · 나목 유예 문장 | MS-38 · MS-51 · MS-54 | `legal-codes/transfer-house.ts` · `multi-house-surcharge.ts` · 타입 파일 · `narrative(-steps).ts` | P-11-a1 · P-10-a(R-9) · P-03-e(사실 묶음 — S-14) |
| 37 | (비움) | — | → 7a로 옮김(P-05-c, R-12) | — | — | — |
| 38 | P-05-d | P-05 | headline↔핸드오프 계산기 parity 격자(`isSurchargeSuspended` · headline↔simulation 불변식) | MS-69 | 테스트만(`one-house-pr6b/_helpers.ts` · 신규 handoff-parity anchor) | P-05-a · P-05-b · P-03-e(S-10) |
| 39 | P-09-d | P-09 | ⑤ A ↔ 계산기 route 세액 대조 parity anchor | MS-70 | 테스트만 | P-09-b · P-01-a |
| 40 | P-06-d | P-06 | 권리 포함 중과 판정 주택 수의 「채」 단위 제거 | MS-67 | `MultiHouseSurchargeSidebar.tsx` · (O-14) `MultiHouseSurchargeDetailCard.tsx` | — (O-14 답) |
| 41 | P-01-c | P-01 | 중과 결과 「이 사실로 양도세 계산」 넘기기 안내 공용화 | MS-49 | 신규 `JudgmentHandoffNotes.tsx` · `MultiHouseSurchargeResultView.tsx` · `OneHouseJudgmentResultView.tsx` · `MultiHouseSurchargeCalculator.tsx` | P-01-a |
| 42 | (비움) | — | → 0으로 옮김(P-03-f, R-11) | — | — | — |
| 43 | P-12-b | P-12 | `?new=1` 재진입 판정 요청 차단(중과·1주택) · 홈 이동 오류 정리 · 안전망 | MS-62 · MS-63 · MS-78 | `lib/hooks/use-reset-on-new-param.ts` · 두 판정 Calculator | — |
| 44 | P-12-c | P-12 | 결과 표시 규칙(role=img · satisfies 키 가드 · ToneCard) · 양도일 미래 고지·세율 줄 안전망 | MS-64 · MS-65 · MS-66 · MS-74 · MS-78 | `SurchargeHouseTable.tsx` · `MultiHouseSurchargeDetailCard.tsx` · `SurchargeSellingDetail.tsx` | P-12-a · P-10-b(`EXCLUDED_REASON_LABEL` 값 — P-12 §8) |
| 45 | P-09-a | P-09 | 미사용 `buildMultiHouseTaxSimulation`·시뮬레이션 타입·MH-NEW-05 삭제 | MS-79 | `multi-house-surcharge.ts`(−92) · 타입 파일(−49) · `utilities-and-2house.test.ts` | — |
| 46 | P-05-e (조건부) | P-05 | 겸용주택 형제 경로 — carveout 카드만 · ⑳ 성립 명부 있음에서 카드 행 합성 | MS-12 · MS-19(겸용 형제) | `transfer-tax-mixed-use-rental-residence.ts` | P-05-b (조건: P-05-V4 실측에서 갈림 확인) |
| 47 | (비움) | — | → 12a로 옮김(P-06-e, R-13) | — | — | — |

---

## 3. 파일 충돌·800줄

### 3.1 800줄·750 위험구간 (3a1b20888 `wc -l`)

| 파일 | 지금 | 여는 PR(순번) | 묶음 추정 순증 | 처리 |
|---|---|---|---|---|
| `lib/tax-engine/types/transfer.types.ts` | 2072 | P-02-b(5) · P-05-b(7) | +3 | 타입 전용 예외. 분리하지 않는다 |
| `lib/tax-engine/types/multi-house-surcharge.types.ts` | 994 | P-02-a·b(4·5) · P-04-b(6) · P-05-b(7) · P-03-a(8) · P-03-c(10, +약 14 — 2026-12-06 O-37·O-39) · P-07-d·f(16·19) · P-12-a(28) · P-11-b(36) · P-09-a(45, −49) | +14 → 약 1008 | 타입 전용 예외. 분리하지 않는다. 집계 JSON에 같은 파일이 절대경로로 한 번 더 잡혀 있어(P-12 +6) 합쳐서 셌다 |
| `lib/tax-engine/transfer-tax-rental-housing-step.ts` | **790** | P-05-a(3)만 | ±0, 분리 뒤 −200 안팎 | **P-05-a 첫 커밋에서 분리**(기능 변경 0). 이음매 후보는 `:389` 이후 고지·steps 조립 → `transfer-tax-rental-housing-step-notices.ts`다. ≤700 착지(P-05-V11) |
| `lib/calc/transfer-tax-api.ts` | **772** | 없음 | 0 | 열지 않는다(P-02 0-6 무게이트 ④). **P-02-V5 격자가 깨지면** P-02-b가 `:638`을 열게 되고, 그때 같은 PR에서 분리한다 |
| `app/calc/transfer-tax/steps/Step4.tsx` | **760** | P-03-b(9)만(교차 검토 — P-02-b는 열지 않는다, P-02 0-14) | ±0(게이트 인자) | **P-03-b 첫 커밋에서 분리**(R-1). 이음매 ① `:314-436` 또는 ② `:438-619`(P-02-V11) |
| `lib/tax-engine/multi-house-surcharge-count.ts` | 747 | P-11-d(16a, +2) → P-11-c(17, +1) → P-07-e(18) | +3 → **약 750** | P-11 R-P11-5: P-11-c 착지가 약 750이라 「750 이상이면 그 PR이 분리」가 P-11-c에서 걸릴 수 있다. 세 PR 모두 착지 `wc -l`을 PR 본문에 적고, 750 이상이 된 첫 PR이 마지막 커밋에서 분리한다(≤700 착지) |
| `lib/tax-engine/types/transfer-result.types.ts` | 741 | P-02-a(4) · P-05-b(7) · (검토 반영 O3X-S13) P-03-c(10, `multiHouseSurchargeDetail`에 `crisisAcquisition` +1) · P-11-a2(35a, `TransferValuationDetailSource` Pick에 `lthdExclusionReason`) | +6 | 타입 선언 파일. 예외로 판단해 분리하지 않는다 |
| `lib/tax-engine/transfer-tax-redevelopment.ts` | **750** | (검토 반영 O3X-S02) P-03-g(10a)만 — 결과 `shortTermNote` 전파 +1 | +1 → 분리 뒤 ≤700 | **P-03-g 첫 커밋에서 분리**(기능 변경 0 · 기회주의적 분리 — 750 위험구간). 이음매 후보: 결과 조립 `:573-750`(약 180줄) → 결과 조립 helper 파일. 다른 PR은 이 파일을 열지 않는다(grep — P-05 §3.2-4·§8은 이 반환의 `multiHouseSurchargeDetail` 공백을 범위 밖으로 둔다) |
| `lib/calc/household-house-count.ts` | 727 | **P-06-a(12)** — helper `housingPlusRightsAtTransfer`(교차 검토 정정: P-06-e는 이 파일을 열지 않는다, P-06 §7) | +13 → 약 740 | 분리하지 않는다(750 미만). 착지 `wc -l`을 PR 본문에 적는다 |
| `lib/legal-verification/manifest/additions-transfer.ts` | 726 | P-01-b(26, +0~5 — 기존 규칙 5건 키워드) → P-09-c(34, +14) | +19 → 약 745 | 분리하지 않는다. 두 PR 모두 착지 `wc -l`을 PR 본문에 적고, 750을 넘기면 그 PR이 분리한다 |
| `lib/tax-engine/one-house/unmet-exceptions.ts` | 725 | P-04-a(2) | +3 | 분리하지 않는다 |
| `lib/api/transfer-tax-schema-base-shape.ts` | 722 | P-02-b(5) · P-03-e(11) | +5 → 약 727 | 분리하지 않는다 |
| `lib/tax-engine/legal-codes/transfer-house.ts` | 714 | P-07-d·f(16·19, +8) → P-01-b(26, +4) → P-06-c(32, +20 — P-06 §7) → P-09-c(34, +3) → P-11-b(36, +8) | **+43 → 약 757**(교차 검토로 묶음 §7 값에 맞춤) | 묶음마다 「750 미만」이라 했지만 누적하면 넘는다. **규칙: 이 파일을 여는 PR은 착지 `wc -l`을 PR 본문에 적고, 750 이상이면 같은 PR 마지막 커밋에서 분리해 ≤700에 착지시킨다.** 추정대로면 P-11-b가 그 PR이다. 이음매 후보는 셋이다. (가) P-06 제안: `MULTI_HOUSE`의 2주택·주택+권리 상수 → `legal-codes/transfer-house-right.ts`. (나) P-11 제안: 저가주택 근거 블록 `:132-141`. (다) 조특법 감면 상수 블록 `:420`(`NEW_99_3_ADDENDA_6762`)~`:705`(`NEW_HOUSING_SUB_ARTICLE` 끝). 응집도와 「~500 이하로 무리하게 내리지 않는다」를 보고 그 PR에서 정한다 |
| `lib/tax-engine/multi-house-surcharge-exclusion.ts` | 710 | P-04-a·b(2·6) · P-03-a(8, −2) · P-11-c(17) · P-07-f(19) · P-10-a(29, export만) · P-06-c(32) | +9 → 약 719 | 분리하지 않는다 |
| 그 밖의 700대 | `transfer-tax-validate-acquisition.ts` 719((2026-12-06 반영) P-03-c가 `transferDate` 인자 배선을 폐기해 이 계획에서 열지 않는다) · `transfer-tax-rate-calc.ts` 741(P-03-g +약 6 → 약 747 — 750 미만, 착지 `wc -l` 확인 · 검토 반영 O3X-L08 · 뒤에 P-09-c가 기산 블록을 leaf로 옮겨 약 −8 — §3.2) · `RentalHousingExceptionSection.tsx` 727(P-05-c 주석만) | — | — | 분리하지 않는다 |

- 800줄 PostToolUse 경고가 나면 우회하지 않는다. 그 PR에서 분리한다.
- 분리 커밋은 기능 변경 0으로 따로 둔다. 그래야 분리 커밋만 되돌릴 수 있다.

### 3.2 겹치는 파일과 손대는 순서

뒤 PR은 앞 PR이 머지된 base에서 diff를 이식한다(메모리 「분리 중 타 PR 이동 구간 → base diff 이식」). 줄 수는 지금 값이고, 괄호 안은 순번이다.

| 파일(지금 줄 수) | 순서 | 주의 |
|---|---|---|
| `lib/calc/swap-selling-house.ts`(359) | P-02-b(5, KEEP 키) → **P-05-f(7b, 카드 임대 호 → 명부 행)** → P-07-d(16) → P-07-f(19) → P-08-a(20) → P-08-c(21) → P-08-d(22) → P-08-e(23) → P-03-d(25) | 약 535줄로 착지한다(P-05-f +30 포함). `ROW_FIELD_DISPOSITION satisfies`(`:194`)가 `HouseEntry` 새 키의 처분을 컴파일로 강제한다. P-07-d·f는 자기 PR에서 처분을 넣는다. `KEEP_FORM_KEYS`는 컴파일로 강제되지 않으므로 P-08-e가 역grep으로 확인한다. P-05-f의 자산 칸(`rentalHousingException`) 처리는 두 처분 표 밖이라 P-08-a parity anchor에 한 줄로 옮겨 둔다(P-08 §4 교차 검토 표). P-01-b는 이 파일을 열지 않는다(R-17) |
| `lib/tax-engine/multi-house-surcharge-narrative-steps.ts`(293) | P-02-a(4) → P-05-b(7) → P-03-c(10, `:225-231` 위기 취득 문장 앞 원조합원 한 문장 — 2026-12-06 O-37) → P-03-e(11, `:219` · **사실 묶음 도입 S-14**) → P-12-a(28, `oneHouseholdCounterfactual`) → P-10-a·b(29·30) → P-06-b(31, `:218-221`) → P-09-c(34, `rateFacts`) → P-11-a1(35, `sources`) → P-11-a2(35a) → P-11-b(36, `graceContractDate`) | 약 415줄이다. **P-11-a1 뒤에는 `NarrativeStep.sources`가 필수 칸**이다. 그 뒤 PR(35a~)이 만드는 단계는 `sources`를 채워야 한다(컴파일 강제). `buildNarrativeSteps`의 마지막 인자는 P-03-e가 만든 사실 묶음이고, 뒤 PR은 필드만 더한다(S-14) |
| `lib/tax-engine/multi-house-surcharge-narrative.ts`(241) | P-04-b(6, `:102-103` 배선 · **S7**) → P-03-e(11, 사실 묶음) → **P-01-b(26, S8 · `opts` 인자)** → P-02-c(27, S4 · `opts.originalSellingId`) → P-12-a(28, S1 가드 · 1세대 반사실) → P-10-a(29, E0 게이트·E7 순서) → P-09-c(34) → P-11-b(36, D-9) | 약 450줄이다. 700을 넘기게 되면 `surchargeRowSensitivity` 계열을 `multi-house-surcharge-sensitivity.ts`로 옮긴다(P-10 §7). 민감도 id·평가 자리·push 순서는 R-15·S-15 |
| `app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload.ts`(288) | P-01-a(1) → P-05-b(7) → P-03-e(11) → P-01-b(26) → **P-12-a(28, `:283` 인자 한 줄)** → P-10-b(30) → P-09-c(34) | 약 393줄이다 |
| `lib/tax-engine/multi-house-surcharge.ts`(655) | P-02-a(4, −25) → P-03-a(8) → P-03-c(10, `:548-549` 위기 취득 판정일 인자 — 2026-12-06 O-37) → P-07-f(19) → P-06-c(32) → P-11-b(36) → P-09-a(45, −92) | 약 560줄이다 |
| `lib/tax-engine/transfer-tax-judgment-steps.ts`(343) | P-04-b(6) → P-05-b(7) → P-03-c(10, STEP 0.5) → P-01-b(26, `:137-149`·`:194`·`:203-210`) | 약 374줄이다. STEP 0.5와 `housesForSurcharge`를 셋이 연다. 줄은 다르다 |
| `lib/tax-engine/one-house/redev-apt-judgment-input.ts`(298) | P-03-c(10, `redevSurchargeDates` · 필수 술어 · W1·W2·W3 helper) → P-03-g(10a, `redevRateBasisAcquisitionDate`) | (2026-12-06 반영) 약 348줄이다. 1주택 판정 번역 leaf이기도 해 두 PR 모두 1주택 재개발 anchor(`__tests__/tax-engine/transfer-tax/redevelopment/`)를 회귀로 돌린다 |
| (검토 반영 O3X-L04·S04) `lib/tax-engine/transfer-tax-rate-calc.ts`(741) · 신규 `rate-holding-months.ts` | P-03-g(10a, `:437-444` 기산 블록을 `redevBasisUsed` 가드로 바꿈 · `:592` 가드 · `shortTermNote` 구절 · `getEffectiveAcquisitionDate` import 삭제 → 약 747) → P-09-c(34, 같은 블록을 leaf로 추출 — 동작 불변, 약 −8) | **P-09-c는 P-03-g base에서 추출한다.** P-09 §3.3의 추출 설명은 P-03-g 뒤 모양(`redevRateBasis`·`redevBasisUsed`·가드)을 leaf 안으로 옮기고 `redevBasisUsed`를 함께 돌려줘 `:592` 가드·`shortTermNote` 구절이 계속 읽게 한다. HEAD 모양(`isSuccessorRedev` → `getEffectiveAcquisitionDate`)대로 옮기면 O-38이 조용히 되돌아가거나 컴파일이 깨진다. P-09-c 회귀에 P-03 §5.3a N1·N4·N7b·N8을 넣는다 |
| `components/calc/transfer/RedevelopmentBlock.tsx`(646) · `RedevHoldingStartMapNotice.tsx`(신규) | P-03-c(10, hint #12 분기 · 대비표 다섯 줄) → P-03-g(10a, 「단기세율」 낱말 · `shortRate` 줄) | (2026-12-06 반영) P-03-c만 머지된 상태에서 화면이 엔진보다 먼저 「단기세율은 준공일」이라고 말하지 않게 나눴다 |
| `lib/tax-engine/transfer-tax-mixed-use-rental-residence.ts`(127) | P-04-b(6, `:108-127` `withRentalResidenceSurchargeHouses`에 `mergedHouseholdFirstHouse` 키·키 가드, +12) → P-05-e(46, 조건부 — `:56-57` carveout · `:102` 명부 있음, +6) | 1차 통합 표에 없던 행(교차 검토 추가). P-05-b는 이 파일을 열지 않지만 `:102` 명부 없음 met 경로의 결론이 P-05-b로 자동으로 바뀐다(P-05 §8 · MX-17 기준값) |
| `lib/calc/transfer-tax-api-houses.ts`(482) | P-03-a(8) → P-03-b(9) → P-07-c(15, 주석) → P-07-d(16) → P-07-f(19) | 약 524줄이다 |
| `lib/calc/spouse-holding-scope.ts`(90) | P-02-a(4, 술어 재정의) → P-02-b(5) → P-03-b(9, 게이트) → P-07-c(15, 주석) → P-08-c(21, 미응답 술어 공유) | — |
| `lib/calc/grace-period-scope.ts`(52) | P-03-b(9, `:48`) → P-06-a(12, `:50` · 세대 기준 자산 D-8) | P-06-e는 이 파일을 열지 않는다(P-06 §11 — 게이트 4종은 `house-count-inputs-scope.ts`·`tax-incentive-rental-scope.ts`) |
| `app/calc/transfer-tax/steps/step4-sections/GracePeriodSection.tsx`(312) | P-03-b(9, `:117-120` 보유 leaf 날짜) → P-06-a(12, `:150·152·289` 제목·모달·문구 — O-15 「바꾼다」) | 줄이 다르다. P-06-a의 문구 변경이 P-03-f(0)의 result-table·route 단언에 닿으면 의도한 문구만 갱신한다(S-19) |
| `lib/calc/multi-house-surcharge-validate.ts`(89) | P-07-a(13) → P-07-c(15) → P-07-f(19) → P-08-c(21) | — |
| `app/calc/transfer-tax/steps/step4-sections/HousesListSection.tsx`(593) | P-02-b(5, 위젯) → P-06-a(12, 주석) → P-07-c(15, `:420` 문구는 O-19) → P-07-d(16, `:484-489` `judgmentMenu` 전달) → P-07-f(19) | 약 609줄이다. P-02-b가 위젯을 둔 뒤 같은 파일의 판정 메뉴 분기 prop을 P-07-d가 다시 쓴다 |
| `lib/api/transfer-tax-schema-sub.ts`(596) · `-required-refines.ts`(576) | P-03-a(8)·P-03-c(10) → P-07-d(16) → P-07-f(19) | ⑫ 새 키와 refine이 여기 몰린다. 14지점 ⑫ grep을 PR마다 한다 |
| `lib/legal-verification/manifest/additions-transfer-decree-surcharge.ts`(231) | P-02-a(4) → P-03-a(8) → P-07-d(16) → P-07-f(19) → P-01-b(26) → P-06-c(32) | 약 348줄이다. 상수를 더하는 PR은 모두 `npm run verify:legal`을 돌린다 |
| `components/calc/results/surcharge/SurchargeHouseTable.tsx`(218) | P-02-a(4) → **P-05-c(7a)** → P-03-a(8) → P-08-d(22) → P-10-b(30) → P-12-c(44) | 약 282줄이다. P-05-c가 7a로 당겨져 뒤 PR이 그 base에 이식한다(R-12) |
| `components/calc/MultiHouseSurchargeDetailCard.tsx`(202) | P-02-a(4) → **P-05-c(7a)** → **P-03-c(10, `:104-108` 위기 취득 판정일 구절(`original_member_house` 갈래만 — 「적용하지 않았습니다」 줄은 P-03 검토 반영 O3X-S01로 `SurchargeHoldingStartLine`에 옮김) — 2026-12-06 O-37, S-21)** → P-10-b(30, `:35-36` `EXCLUDED_REASON_LABEL` 값) → **P-11-a2(35a, `:106` 리터럴 + `lthdExcludedBySurcharge` prop)** → P-06-d(40, `:113-119`) → P-12-c(44, `:31·46` 선언 줄) | 줄 구간이 서로 다르다. P-12-c는 `:35-36`의 값은 P-10-b 것을 두고 선언 줄만 바꾼다(P-12 §8) |
| `app/calc/multi-house-surcharge/MultiHouseSurchargeCalculator.tsx`(388) | **P-08-a(20, `reAnswer` 고지 줄·`swapNotice` 타입)** → P-08-c(21) → P-08-d(22) → P-08-b(24) → P-01-c(41) → P-12-b(43) | P-08 §3.5 요청으로 P-08-a를 앞에 더했다 |
| `app/calc/multi-house-surcharge/steps/StepSimulation.tsx`(121) · `lib/calc/surcharge-simulation-input.ts`(47) | P-01-a(1) → P-08-b(24, 입력 라벨) → P-09-b(33) → P-09-c(34) | — |
| `lib/tax-engine/multi-house-surcharge-12ho.ts`(171) | **P-11-d(16a, 면적 가드)** → P-11-c(17, 헬퍼) → P-07-e(18) → P-07-f(19, 헬퍼에 준공일·준공 후 미분양) | R-3 |
| `components/calc/results/MultiHouseSurchargeResultView.tsx`(162) | P-01-a(1) → **P-05-c(7a)** → P-10-b(30) → P-01-c(41) | — |
| 테스트: `__tests__/calc/multi-house-surcharge-judgment-route.anchor.test.ts`(286) | **P-03-f(0, MH-G)** → P-05-a(3, 메뉴 A1 불변식) → P-02-a(4) → P-05-b(7) → P-07-f(19) → P-12-a(28) → P-10-a(29, Q4-R1~R3 재기준) → P-10-b(30) → P-12-c(44) | 묶음 추정 합으로 약 600줄이다(테스트 파일이라 분리 정책 밖이지만 800에 가까워지면 describe 단위로 나눈다). describe 이름이 겹치지 않게 PR마다 접두(MH-G·MH-M·MH-P2·MH-5·MH-Q4·MH-D·MH-F)를 쓴다. P-03-f가 맨 앞이라 뒤 PR이 MH-G 단언을 바꿀 때는 의도한 변경만 갱신한다(R-11) |
| 테스트: `__tests__/calc/surcharge-result-table.ui.test.tsx`(220) | **P-03-f(0)** → P-02-a(4) → **P-05-c(7a)** → P-03-a(8) → P-12-a(28) → P-10-b(30) → P-12-c(44) | RV 번호는 P-12가 RV-12~15, P-10-b가 RV-16~19를 쓴다. 다른 PR은 RV를 쓰지 않는다(자기 접두 사용) |
| 테스트: `__tests__/calc/swap-selling-house.test.ts`(147) | `swap-selling-house.ts`와 같은 순서 + P-01-b(26, U-4 확인 anchor — R-17) | P-03·P-08 추정만 더해도 약 357줄이고, P-02-b·P-05-f·P-07-d·f 몫이 더 붙는다. SW 번호: 기존 SW-1~7, P-08-a·c·d가 SW-8~SW-13, **P-05-f는 SW-14**(R-18) |
| 테스트: `__tests__/tax-engine/multi-house-surcharge/surcharge-narrative-p3c.anchor.test.ts` | P-11-c(17, ND-1~5) → P-12-a(28, `NR-Q4-1~14`) → P-10-b(30, NR-20) → P-09-c(34, 회귀 — 사실 묶음 인자) → P-11-a2(35a, NX-1~5) → P-11-b(36, NC·NP) | 번호: 기존 NR-1~10. P-12-a는 접두 `NR-Q4-`, P-10-b는 NR-20(R-19). P-12-a·P-09-c가 `narrate()` 호출 인자를 바꾸므로 뒤 PR은 그 base에 이식한다 |
| 테스트: `e2e/multi-house-surcharge-flow.spec.ts`(182) | P-06-a(12, 1+분양권 다목 → 한시 유예) → P-02-c(27, S4 노출) → P-10-b(30, E2E 2건) → P-09-b(33, MHF-4b — 기존 번호의 하위 번호) | 지금 MHF-1~7이다. 새 시나리오는 **머지 시점 파일의 마지막 MHF 번호 다음**을 쓴다(P-06-a → MHF-8, P-02-c → MHF-9, P-10-b → MHF-10·11 가번호 — P-10 §5.2의 「P-02-c가 MHF-8」 가정은 P-06-a 때문에 하나씩 밀린다). E2E는 CI에서만 돈다 |
| `components/calc/results/surcharge/SurchargeSellingDetail.tsx`(73) | **P-05-c(7a)** → P-11-a1(35, 출처 줄) → P-12-c(44, ToneCard) | — |
| `components/calc/multi-house-surcharge/MultiHouseSurchargeSidebar.tsx`(78) | **P-05-c(7a, ⑥ 카드 임대 호 항목)** → P-06-d(40, `:53` 라벨) | 줄이 다르다(S-13) |
| `lib/tax-engine/multi-house-surcharge-count.ts`(747) | P-11-d(16a, 경고 1줄) → P-11-c(17, `:700`·`:719`) → P-07-e(18) | §3.1 — 750 이상이 된 첫 PR이 분리 |
| 문서: `docs/00-pm/multi-house-surcharge-judgment-menu.plan.md`(566) | P-01-b(26, `:52`·`:234` Q-3) → P-02-c(27, `:147` S4 예외 기록 — P-02 0-11) → P-09-c(34, `:199`) → P-11-a2(35a, `:491` V-9 → Q-5) | 집계 JSON의 줄 수 0은 잘못 잡힌 값이다. 실제는 566줄이다 |

### 3.3 줄 충돌이 아닌 의미 충돌 (묶음 사이)

| # | 두 PR | 내용 | 처리 |
|---|---|---|---|
| S-1 | P-05-b(7) × P-02-a·b(4·5) | P-05-b가 중과 주택 집합에 넣는 ⑳ 카드 행은 취득일이 양도일이다. 이 날짜가 §167의3⑨ 단서 「혼인 뒤 새로 취득한 주택」 날짜 목록과 합가 전 구성 분류에 들어갈 수 있다 | (교차 검토 갱신 — P-05 §12) P-05-b가 P-02-a의 새 leaf `marriageSubtractionGate`(`multi-house-surcharge-marriage-subtraction.ts`, +6)에 카드 행 id를 넘겨 단서 목록에서 뺀다(P-05 §3.1 기본안). 확정은 P-05-V2(0061 성립 혼인 시료 실측 · R2·R3·R4 혼인 · m-1~m-4)로 한다 |
| S-2 | P-04-b(6) × P-02-a·b | 구 6·7호 가드 (c)가 `marriageSubtractionApplied`를 따른다 | P-04-b의 09-10 시료 기대값은 P-02 머지 뒤 값으로 쓴다 |
| S-3 | P-08-c(21) × P-02-b(5) | P-08-c는 중과 메뉴 ⑧에 배우자 보유 필수를 더한다. P-02 0-8은 「메뉴는 배우자 행 미응답을 막지 않는 선례」를 근거로 MS-15 새 질문 미응답도 막지 않았다. 그 선례가 사라진다 | O-5로 묻는다. 답이 「막는다」면 P-08-c가 MS-15 질문도 같은 ⑧에 넣는다 |
| S-4 | P-10-a(29) × P-04-a(2) | P-04-a의 구 5호 연령 게이트가 들어가면 SX-29k(동거봉양 `parentAge` 없음)의 S1 기대값 `["S1"]`이 `[]`로 바뀔 수 있다(P-10-V2) | P-10-a Pre-Do에서 다시 잰다 |
| S-5 | P-10-a(29) × P-02-c(27) × P-12-a(28) × P-04-b(6) × P-01-b(26) | 다섯 PR이 `surchargeRowSensitivity`의 유니온·게이트·가드를 고친다 | R-6 순서대로 한다. (교차 검토 정정 — P-10 검토 L02) **S4의 비교 축은 `decisionStageOf`로 바꾸지 않는다** — P-02의 `differs`(`surchargeApplicable`·`surchargeType`)를 그대로 둔다. S4는 비중과 행에서도 평가돼 단계 전체를 비교하면 「중과 없음 → 중과 없음」 변화에도 S4가 나가기 때문이다. P-10-a E0의 `decisionStageOf` 게이트는 S1~S3·S5·S6·**S7**에만 걸고, S4·**S8**은 게이트 앞 값으로 둔다(R-15·S-15). 가드·유니온이 두 벌이 되면 P-10-a 머지 전에 하나로 합친다 |
| S-6 | P-09-c(34) × P-03-c(10) | ⑤ 원조합원 안내(`SIMULATION_REDEV_MEMBER_NOTICE`)와 P-03의 재개발 기산 안내 용어 | P-09-c가 P-03-c 머지 뒤 문구를 읽고 맞춘다(P-09-V5) |
| S-7 | P-09-d(39) × P-01-a(1) | parity anchor의 비거주자·멸실 시료 기대값(unsupported reason 이름)은 P-01-a 설계에 달렸다 | 순서로 해소된다(P-09-V4) |
| S-8 | P-11-d(16a) × P-11-c(17) × P-07-f(19) | 같은 소형 신축 술어·문구(`12ho.ts:69`·`:84` 면적 · `count.ts:719` · `exclusion.ts:531`)를 고친다 | (교차 검토 정정 — P-11 R-P11-1) 1차 서술 「P-07-f가 `?? 0`을 걷고 ND-3을 갱신한다」는 사실이 아니다(P-07 계획에 그 변경이 없다). 면적 미입력은 **P-11-d**가 불성립 + 확인 필요로 고친다. 그 뒤 P-11-c가 헬퍼를 만들고(면적 미입력 갈래 없음), P-07-f가 헬퍼에 준공일·준공 후 미분양을 더한다. ND-3은 P-11-c가 「?㎡ 부재」만 단언한다. P-07-f 회귀 목록에 MA-1~MA-6·ND-1~5를 넣었다(P-07 §11). 마커: P-11-d `MHS2612-P11D`, 헬퍼 `MHS2612-MS-53` |
| S-9 | P-06-b(31) × P-03-e(11) | `narrative-steps.ts:219`(MS-02 문장) 바로 아래가 `:220`(MS-39)이다 | 순서로 해소된다 |
| S-10 | P-05-d(38) × P-03-e(11) | parity 격자의 `KNOWN_DIVERGENT`에 MS-02 이월과세 슬롯이 있다. P-03-e는 결론을 바꾸지 않고 확인 필요만 단다 | 그 슬롯은 「확인 필요가 붙었다」를 단언하는 짝으로 남긴다. 슬롯 마커는 `MHS2612-MS-69`다(P-05 §11 — MS-02 완료 판정은 P-03-e 자체 anchor로만 한다) |
| S-11 | P-01-b(26) × 표 ⑤ | 비거주자 3호 닫기는 headline의 양도 주택에만 건다 | (교차 검토 갱신 — P-01 O-2 수정안) 표 ⑤ 행 간이 판정은 결론을 바꾸지 않는다. 비거주자이고 3·5호 표지를 끈 반사실에서 행 결론이 바뀌면 확인 필요 **S8**을 단다(Q-1과 같은 방식). 원래 양도 주택도 표 ⑤에서 닫지 않는다 — D6로 전환하면 그 주택이 3호 명부 행이 되어 headline도 닫지 않으므로, 표 ⑤에서만 닫으면 두 결과가 반대로 갈린다(P01F-01). 남는 갈림(명부 3호 2채 + 비거주: 표 ⑤ 「중과 없음 + S8」 ↔ 전환 뒤 「+30%p」)은 S8이 알린다 → O-2 |
| S-12 | P-05-f(7b) × P-08-a(20) | P-05-f가 전환 함수에 §155⑳ 카드 임대 호 → 명부 행 대응(`rentalUnitsToRosterRows`)과 고지문(`cleared`가 아니라 결과의 `notices` 필드)을 넣는다. 자산 칸 `rentalHousingException`은 P-08-a의 두 처분 표(`ROW_FIELD_DISPOSITION`·`SELLING_EXCLUSION_DISPOSITION`) 어디에도 없어 컴파일 가드가 잡지 않는다 | P-05-f를 P-08-a 앞에 둔다(R-12). P-08-a는 그 처리를 고치지 않고 parity anchor에 P-05 SW-14 시료 한 줄을 옮겨 두며, MS-50 라벨 정리가 P-05-f `notices` 문장을 덮지 않는지 SW-10에서 본다(점검 대상은 `notices`)(P-08 §4 교차 검토 표) |
| S-13 | P-05-c(7a) × P-06-d(40) | 같은 `MultiHouseSurchargeSidebar.tsx`를 연다 — P-05-c는 ⑥ 카드 임대 호 항목, P-06-d는 `:53` 「채」 라벨 | 줄이 달라 순서로 해소된다 |
| S-14 | P-03-e(11) × P-12-a(28) × P-09-c(34) × P-11-b(36) | 네 PR이 `buildSurchargeNarrative`·`buildNarrativeSteps`에 인자를 더한다 — P-03-e `carryoverCounterfactualStage?`, P-12-a 필수 `surchargeExclusionByReduction`·`oneHouseholdCounterfactual`, P-09-c `rateFacts?`, P-11-b `graceContractDate?`. 위치 인자로 쌓으면 P-03-e의 선택 인자 뒤에 P-12-a의 필수 인자가 와 TS 순서 오류가 난다 | **P-03-e가 두 함수의 마지막 인자를 사실 묶음 객체(기본값 `{}`)로 처음 만들고, 뒤 PR은 필드만 더한다.** P-12-a는 필수 필드를 더하며 기본값 `{}`를 지운다(호출처 3곳이 컴파일 오류로 드러나는 효과는 같다). 타입 이름은 P-03-e가 정하고 뒤 PR이 따른다. P-03 §3.3 · P-12 §3.1 · P-09 §3.3·§8 · P-11 E-5-1에 반영했다(R-16) |
| S-15 | P-04-b(6) × P-01-b(26) × P-02-c(27) × P-10-a(29) | 민감도 id·평가 자리·push 순서 | id는 S4(P-02-c) · S5·S6(P-10-a) · **S7(P-04-b, 가드 뒤)** · **S8(P-01-b, 가드 앞)**이다. `surchargeRowSensitivity(simplified, parsedRates, opts)`의 `opts`는 P-01-b가 만들고(`nonResident`), P-02-c가 `originalSellingId`를 더한다. push 순서는 S4 → S8 → S1 → S2 → S3 → S5 → S6 → S7(P-10 E7). 표 렌더(`SurchargeHouseTable.tsx`)는 `s.id`·`message`만 쓰므로 바뀌지 않는다(R-15) |
| S-16 | P-01-b(26) × P-08-c(21) | D6 전환에서 파는 사람이 바뀔 때 「양도일 현재 비거주자」 재답 고지를 두 PR이 각각 넣으려 했다 | P-08-c가 넣는다(비거주 기간 포함). P-01-b는 그 문장 1건·`transferorNonResident` 유지·E-3 닫기를 함께 단언하는 anchor만 둔다(R-17 · P01-V9 (나)) |
| S-17 | P-05-b(7) × P-12-a(28) | P05-O2(1세대 OFF 폼에서 ⑳ 카드에만 넣은 임대 호를 중과 주택 수에 넣을지 — R5)와 P-12-a의 1세대 반사실은 같은 축(1세대 OFF에서 카드 호의 지위)이다. P-05 §12에 따르면 R5 없이는 OFF 폼에서 카드 호가 빠지고(R1·R2가 `isOneHousehold`를 요구), ⑳이 성립하는 ON 반사실에서는 들어간다. 그래서 OFF의 주택 수가 ON보다 카드 호만큼 적어 OFF 결론이 더 가볍게 나올 수 있다(세액 과소 가능 — 수치는 P-05-V12로 실측 예정). 이 갈림은 P-12-a 문장(OFF 중과 · ON 비중과일 때만)에는 걸리지 않는다 | O-41 답을 P-05-b 착수 전에 받는다(기본안 「넣는다」). P-05-V12와 P-12-V12는 같은 시료(1세대 OFF · 카드 2호 · 명부 D)로 재서 두 PR 본문에 함께 적는다 |
| S-18 | P-03-c(10) · P-03-g(10a) × P-09-c(34) | 토지만 출자한 원조합원 신축주택의 단기세율 기산(§104② 「취득일」). P-09-c의 세율 영향 카드 `shortTerm`은 판정 메뉴 입력 규약상 사용승인일부터 센다(P-09-V10) | **(해소 — 2026-12-06 O-38)** P-03-g가 계산기 토지 출자 세율 기산을 준공일로 바꿔 두 화면이 같아진다(Step3 안내 `Step3.tsx:81-85`는 승계·토지 출자 = 사용승인일, 주택 출자 = 종전주택 취득일 — 계산기 세율 기산과 같은 세 갈래). P-09-c는 「재개발 단서」 고정 문장(P-09 §3.3 함수 4)을 만들지 않고, RI-16을 계산기와 같은 세율인지 보는 parity 셀로 바꾼다. 그래서 P-09-c 선행에 P-03-g를 더했다 |
| S-19 | P-03-f(0) × 뒤 PR 다섯 | P-03-f가 맨 앞으로 오면서(R-11) MH-G1~G4·result-table UI의 나·다목 단언이 P-03-b·P-06-a·P-06-b·P-09-c·P-11-a1·P-11-b보다 먼저 들어간다 | 뒤 PR은 그 단언을 의도한 만큼만 고치고, 고친 단언 옆에 그 PR 마커를 단다. 나머지 단언은 그대로 형제 안전망으로 남긴다 |
| S-20 | P-03-c(10) × P-10-a(29) | (2026-12-06 O-37 반영) P-03-c의 위기 취득 판정일 leaf가 주택 출자 원조합원 명부 행·블록 모델을 기존주택 취득일로 판정해, 그 행이 새로 위기 취득 행(`surchargeApplicable: false`)이 된다(`o3x-eng-3` R-member 2026-12-01 `applicable: true` → 등가 입력 `false`). P-10-a의 위기 취득 게이트(MS-31 — S1~S3 계산)·P-10-b 라벨·톤(`surchargeCardTone` amber)이 이 행에도 걸린다 | P-10-a 선행에 P-03-c를 더했다. P-10-a Pre-Do에 그 시료(SX-32m — P-10 §5.1)를 넣어 실제 값을 잰다(P-03-V27) |
| S-21 | P-03-c(10) × P-11-a2(35a) | (2026-12-06 O-37 반영) 계산기 중과 카드 위기 취득 블록(`MultiHouseSurchargeDetailCard.tsx:104-108`) — P-03-c는 첫 구절(「양도주택 취득일이」 → 판정일)을, P-11-a2는 같은 줄의 근거 리터럴(`:106`)·장특 문장(D-11)을 고친다. (검토 반영 O3X-S01 — 근거 정정) 이 카드는 일반 경로 결과에만 그려진다(재개발 반환에 표시용 `multiHouseSurchargeDetail`이 없다 — `buildMultiHouseSurchargeDetail` 호출처는 `transfer-tax-finalize.ts:551` 하나 · `o3x-rev-s-1` `hasDetail:false`). 그래서 갈림이 생기는 입력은 재개발 신축주택이 아니라 **계산기 Step4 양도 주택 경위 블록의 주택 출자 원조합원(블록 모델 — 일반 경로)**이다. 재개발 kind의 판정일·「적용하지 않았습니다」 줄은 P-03-c가 카드가 아니라 `SurchargeHoldingStartLine`에 둔다(P-11-a2와 겹치지 않는다) | 결론을 바꾸는 P-03-c가 근거 구절을 함께 낸다(P-03 §0). P-11-a2는 P-03-c base에 이식한다. P-11-a2 선행에 P-03-c를 더했다 |

---

## 4. 미검증 레지스터

V-n이 해소되기 전에는 「막는 PR」을 착수하거나 완료 보고하지 않는다. 「완료 보고」라고 적은 것은 착수는 막지 않지만, 해소하거나 「미수행」이라고 적어야 완료로 친다.

### 4.1 교차 항목 (이 머리 부분에서 새로 적은 것)

| ID | 내용 | 해소 방법 | 막는 PR |
|---|---|---|---|
| X-1 | **증거 소실**. 대소문자를 구분하지 않는 파일시스템에서 `probes/P02/P02-01`과 엔진 시니어의 `probes/p02/p02-01`이 같은 경로다. 지금 `p02/p02-01.out.txt`에는 경로 판정 반례 C0~C3만 있다(직접 열어 확인했다). 그래서 P-02 §5가 「(p02-01)」로 인용한 현재값 9곳(G-0·G-14·G-15 등)의 원 관측이 남아 있지 않다. P-12도 같은 일을 겪었다(P-12 머리말) | P-02-a Pre-Do에서 G-0·G-14·G-15를 다시 잰다. 앞으로 probe 라벨은 대소문자만 다른 이름을 쓰지 않는다 | P-02-a |
| X-2 | 「소득세법」 부칙(2008.12.26.) 제14조 조회가 세 곳에 흩어져 있었다. P-05-V7(A3 갈래 장특 배제 근거), P-11-V2(①이 2013.1.1. 뒤 판에서도 그대로인지), P-11-V1(재산세제과-1422 원문)이다 | (교차 검토 갱신) **P-05-V7은 해소됐다** — P-05 검토가 MST 131369 `jo=부칙`을 실독했다(① 세율만, ② 「삭제 <2012.1.1>」). P-11 §6도 같은 판을 읽었다. 그래서 O-12는 묻지 않는다. 남은 것은 P-11-V1·V2이고, 그 결과를 P-11-a2 PR 본문에 적는다 | **P-11-a2**만(P-05-a는 풀림) |
| X-3 | Q-3 결정표의 「양도세 계산기 결론도 바뀐다」가 코드와 다르다(§1 Q-3) | **(해소 — 2026-12-06 O-1 기본안)** 계산기에는 비거주자 칸을 만들지 않는다. 판정 메뉴는 결과 단계 「판정 시 전제된 주의사항」으로 「비거주자 사실은 이 판정에만 반영됩니다 — 양도세 계산기로 넘기면 거주자 기준…」을 이미 그린다(`one-house-exemption-validate.ts:99-102` · `MultiHouseSurchargeCalculator.tsx:89-93`·`:292-296`). P-01-b의 V-3가 그 문장을 넓힌다(P-01 §3 V-3·§8) | — (P-01-b 완료 보고에 O-1 반영을 적는다) |
| X-4 | `legal-codes/transfer-house.ts`가 누적 약 757줄이 된다는 값은 묶음 추정의 합이다. `multi-house-surcharge-count.ts`(747)도 P-11-d·P-11-c·P-07-e가 차례로 열어 약 750이 된다(P-11 R-P11-5) | 여는 PR마다 착지 `wc -l`을 PR 본문에 적는다(§3.1 규칙) | P-07-d · P-07-f · P-01-b · P-06-c · P-09-c · P-11-b · P-11-d · P-11-c · P-07-e |
| X-5 | P-03 열린 질문은 `self_rebuild` 행 D6 이동을 「P-08로 넘긴다」고 적었다. 그런데 P-08 계획에는 그 항목이 없다 | O-8 답을 받는다 | P-03-d |

### 4.2 묶음별 V-n

| ID | 내용(요약) | 해소 방법 | 막는 PR |
|---|---|---|---|
| P01-V1 | 3주택 이상 13호를 비거주자가 적용받는 시료에서 N4가 붙는지 | 3채 시료 probe(현재 excluded · 반사실 multi_house_3plus) → anchor 24 | P-01-b(착수 전) |
| P01-V2 | §154①2호 나·다목 충족 비거주자(§180의2① 단서)에게 N4가 붙지 않는지 | `resolveExemptionProviso === "both"` probe → anchor 23 | P-01-b(착수 전) |
| P01-V3 | 새 leaf `surcharge-non-resident.ts`의 순환 import | 구현 직후 `npx tsc --noEmit`. 초기화 오류가 나면 data leaf로 옮긴다 | P-01-b |
| P01-V4 | 3호 닫기 결과가 반사실 실측(3주택 +0.3·장특 배제 / 2주택 +0.2)과 같은지 | anchor 15·16 | P-01-b |
| P01-V5 | (해소 — P01F-01) 「결론을 가르는가」 술어: 위기 취득 2주택은 `surchargeApplicable false`·`surchargeType multi_house_2`·`lthdExcluded true`라 `isSurchargedStage`(= `decisionStageOf === "surcharged"`)로 확정 | anchor 19b로 고정만 | — |
| P01-V6 | (해소 — P01/P01-01) 한시 유예 창 멸실 시료의 반사실 두 축은 둘 다 false. anchor 7 기대값 notices `[]` 확정 | — | — |
| P01-V7 | 새 manifest 키워드 5건이 verify:legal을 통과하는지 | `npm run verify:legal` + coverage-complete | P-01-b |
| P01-V8 | 브라우저 수동 확인(Network의 `scope.reason`·`notices`·`simulation.reason`) | Playwright | P-01-a·b·c 완료 보고 |
| P01-V9 | 비거주자 ON 상태의 D6 전환 — (가) 파는 사람이 안 바뀌는 전환 뒤 headline이 3호를 닫는지(17b), (나) 파는 사람이 바뀌는 전환에서 P-08-c의 비거주자 재답 고지가 붙고 `transferorNonResident`가 그대로인지(U-4 확인 anchor — R-17) | (가) anchor 17b. (나) P-08-c SW-12 시료에 비거주 ON을 더해 단언 | P-01-b |
| P01-V10 | 구 13호(양도 2022)·§167의11①13호(양도 2026) 비거주자 시료의 반사실이 중과로 뒤집히는지와 `detail` 인용 상수 | P01S-02 틀로 실측 → anchor 24a·24b. 뒤집히지 않으면 「N4 없음」 | P-01-b(착수 전) |
| P01-V11 | §98 자동 표지(`unsold_98`) 닫기의 현재·수정 뒤 결과(엔진 직접 호출 전용 경로) | 구현 전 probe → anchor 25b | P-01-b(착수 전) |
| P-02-V1 | 혼인일 게이트와 「미응답 = 차감 안 함」이 기존 테스트 7개 파일·혼인 e2e를 얼마나 깨는지 | 각 PR 착수 직후 실행하고 「시료 보충」과 「진짜 회귀」로 나눈다 | P-02-a · P-02-b |
| P-02-V2 | 0-1 두 축 판정의 법령 정합 — (1) 산입 권리 세대는 4호 축(§167의4⑤)을 기본으로 하고, 3호 축(§167의3⑨)은 「⑤ 차감 뒤 3 미만 ∧ ⑨ 닫힘 ∧ 주택만 3 이상」일 때만 결론을 정한다(P-02 검토 L01 — 법 §104⑦ MST 280405 실독: 3호·4호 「어느 하나」, 둘 다 +30%p). (2) 두 축 모두 3 미만이면 기본 경로 수로 2주택 판정 | 해석례 검색(「혼인 합가 + 분양권/입주권 + 주택 수 차감」). 정반대 해석이면 `applyMarriageSubtraction`과 5.1 anchor를 되돌린다 | P-02-a(착수 동의는 O-4) |
| P-02-V3 | `low_value_local` 권리를 ⑤ 단서 날짜에 남기는 현행 | 해석례 검색. 없으면 현행 유지 + 한계 기록 | P-02-a |
| P-02-V4 | 원조합원 입주권이 ⑤ 단서 「새로운 조합원입주권 취득」으로 잡히는지 | `presale-rights-payload.ts` 경로 + G-7 변형 probe | P-02-a |
| P-02-V5 | 클라이언트 게이트가 엔진 창의 상위집합인지(0-6 무게이트 ④의 전제) | §5.3 격자 anchor. 깨지면 ④ 게이트화 + `transfer-tax-api.ts` 분리 | P-02-b |
| P-02-V6 | S4 반사실 값이 리뷰 정밀 판정과 같은지, 비중과→중과 시료가 있는지 | P-02-c Pre-Do anchor | P-02-c |
| P-02-V7 | S4 반사실에서 권리 행 배우자 응답을 바꾸지 않는 처리의 영향 | 범위 밖. 권리 없는 시료만 고정하고 후속 probe | — (후속) |
| P-02-V8 | 계산기 결과 화면이 엔진 warnings(N1·N2)를 그리는지 | grep + jsdom 단언 | P-02-a · P-02-b |
| P-02-V9 | 다건 ⑧이 새 칸을 요구하는지, `toTransferFormPatch`가 넘기는지 | grep + §5.4 인계 anchor | P-02-b |
| P-02-V10 | AI 필드 카탈로그(`lib/one-house-ai/field-catalog-top.ts`)에 폼 키 전수 가드가 있는지 | `__tests__` grep. 있으면 키 추가 | P-02-b |
| P-02-V11 | Step4 ≤700 이음매의 실제 줄 수(R-1: ① `:314-436` / ② `:438-619`) — **P-02 범위 밖으로 옮김**(P-02-b는 Step4를 열지 않는다) | 분리 커밋 후 `wc -l` + 기존 Step4 jsdom 통과 | **P-03-b** |
| P-02-V12 | MS-72 새 anchor가 리뷰 뮤턴트 M02·M03·M10을 죽이는지 | `evidence/probes/find-A11/mutation/` 절차 | P-02-a |
| P-02-V13 | D6 뒤 stale `seller_side`를 남긴 채 옛 양도 주택 행만 고쳤을 때의 결론 | route 왕복 probe | P-08-c(그 PR의 Q1 줄로 확인) |
| P-02-V14 | 범위 밖 한계 3종(1주택 이상 × 1주택 이상 요건, 혼인일 보유 후 처분 주택, 동거봉양 가족의 합가 전 주택) | 결론을 가르는 시료가 있는지만 probe → 한계 기록 | P-02-a 완료 보고 |
| P-02-V15 | 양도일 기준 제외분을 혼인일 현재 수에서 빼는 처리가 어긋나는 시료 | G-0 변형 probe | P-02-a |
| P-02-V16 | 양도일 당일 취득 행을 ⑨·⑤ 단서에서 빼는 처리(0-13) | 해석례 검색. 없으면 현행 유지 + 한계 기록(G-5c) | P-02-b |
| P-02-V17 | 3호 축 보충(E2 5)에서 뒤 단계가 4호 계열 배제 근거(`multi-house-surcharge.ts:371-377`)를 고르는 것이 3호로 결론을 정한 경우에도 맞는지 | 착수 시 grep + G-20′ 변형에서 근거 문자열 단언 | P-02-a |
| P-02-V18 | 표 ⑤ 간이 판정의 숨은 질문 값(비조정·한시배제 양도 주택에서 두 질문이 숨어도 조정지역 행은 남은 값·미응답으로 판정) — #47과 같은 한계 | 5.3 격자에 표 ⑤ 행 1건. 결론을 가르는 시료가 나오면 사용자에게 묻는다 | — (기록) |
| P-02-V19 | (교차 검토 추가 — P-08 §8 요청) ⑨ 차감으로 3→2가 된 뒤 2주택 중과를 적용하는 엔진 기존 설계와 「§167의10②는 ⑨를 준용하지 않는다」의 정합 | 해석례 검색. 없으면 현행 유지 + 남은 한계. 반대 해석이면 별건 보고 | — (기록, P-02-a 완료 보고) |
| P-03-V1 | (해소 — P-03 검토) §167의4③6의2 괄호는 MST 292131 실독 결과 12의2와 같은 문언. 공유 키워드 배열 한 줄로 검증 | — | — |
| P-03-V2 | 이월과세 증여자 취득일과 재개발 준공일이 겹치는 입력의 우선순위 | 해석례 검색. 결정은 O-9 | P-03-c |
| P-03-V3 | 자가 재건축(`self_rebuild`)의 12의2 기산 | 해석례 검색. 그 전에는 「확인 필요」 문구만 | P-03-c |
| P-03-V4 | 상가 출자 원조합원의 기존건물 취득일 칸이 명부 행·계산기 모두 없다 | **사용자 결정(O-6)**. 그 전에는 hint 확인 필요 + 결론이 갈리면 결과 `warnings` 확인 필요 | P-03-a |
| P-03-V5 | **(해소 — 2026-12-06 O-39)** #12 토지 출자의 12의2·구 12호 기산 = 세대원 건물 취득일. 정면 해석례 없음 → 준공일 반사실이 갈리면 확인 필요 W1 | — (P-03-c가 구현. #12 단기세율·위기 취득 판정일은 O-48) | — |
| P-03-V6 | 지분 취득일·상속개시일·원조합원 날짜가 겹치는 행의 우선순위 | Pre-Do L11 셀 | P-03-a |
| P-03-V7 | Q-2로 기대값이 바뀌는 기존 재개발·중과 anchor 목록((2026-12-06) O-37·O-39 몫 포함. O-38 몫은 P-03-V26) | (검토 반영 O3X-S05·S13 — P-03 §9와 같은 범위로 맞춤) 엔진 변경을 임시로 넣고 `npx vitest run __tests__/calc/ __tests__/tax-engine/transfer/ __tests__/tax-engine/transfer-tax/ __tests__/api/ __tests__/components/ __tests__/lib/calc/` 실패 목록을 PR 본문에 기록. **`e2e/`도** — 토지 출자 완공APT · 준공일 없음 · 1세대 아님 seed grep(확인된 셀 `e2e/original-member-land-164-4.spec.ts` OL-E2) → 시료 보강 또는 400 기대로 바꾸고 `npx playwright test <spec>`을 PR 완료 조건에 넣는다(E2E는 CI에서만 돈다) | P-03-c |
| P-03-V8 | `GiftHouseholdBasis.donorRelation` 추가가 1주택 판정을 바꾸지 않는지 | M02-5 + `gift-household-judgment-g45.anchor.test.ts` | P-03-e |
| P-03-V9 | 증여 승계의 15호 축 반사실 | 범위 밖. 별도 probe | — (후속) |
| P-03-V10 | 명부 없는 fallback(재개발 승계·토지 출자)의 현재·기대값 — (2026-12-06) 모사로 쟀다(P-03 §5.3 R20-9a~c) | 실제 구현 값을 Pre-Do로 다시 잰다(세율·장특 함께 단언) | P-03-c |
| P-03-V11 | 닫힌 질문의 명부 행 경위 값도 ④가 싣는다. 양도 주택보다 먼저 취득한 원조합원 행은 완공일로 센다 | 남은 한계로 기록 | P-03-a 완료 보고 |
| P-03-V12 | (해소) 판정 메뉴가 증여자 관계를 필수로 받는가 | 해소 — `one-house-exemption-validate-step3.ts:117-119` · `multi-house-surcharge-validate.ts:72-73` | — |
| P-03-V13 | `lib/calc/surcharge-holding-start.ts` 순환 import | `npx tsc --noEmit` | P-03-b |
| P-03-V14 | 브라우저 수동 확인(`houses[].originalMemberHouseAcquisitionDate`·`giftDonorRelation`) | Playwright | P-03 각 PR 완료 보고 |
| P-03-V15 | 「수정 뒤」 값이 대조 셀과 경계 함수 실측에서 옮긴 기대값이다 | Pre-Do anchor로 현재 실패 → 구현 뒤 통과 | P-03 각 PR |
| P-03-V16 | P-08과 같은 `assetFromRow`를 고친다 | **순서로 해소**(R-5) | — |
| P-03-V17 | **(해소 — 2026-12-06 O-37)** 위기 취득 판정일 = 준공일(승계·토지 출자). 주택 출자 원조합원은 종전주택 취득일(현행 유지 — 대법원 2009두5527·2008두16261, P-03 §6) | — | — |
| P-03-V18 | **(해소 — 2026-12-06 O-38)** 토지 출자 단기세율 기산 = 준공일. 장특은 기존 결정 유지(영 §166⑤ 구분 — 기존건물분 토지 취득일 · 청산금 납부분 인가일, P-03 검토 반영 O3X-L03) | — (P-03-g가 구현) | — |
| P-03-V19 | 구 12호(2020) 괄호 사업 범위는 「소규모재건축사업」(MST 214635)으로 12의2보다 좁다. 구 §167의4③6호·§167의11①11호 괄호는 미조회 | 착수 전 MST 214635로 두 호 실독. 2020 괄호 밖 사업 조합원이 원조합원 기산을 받는 경우가 생기면 2020 창 원조합원 행에 확인 필요 | P-03-a |
| P-03-V20 | (2026-12-06 O-37) 부칙 제14조① × 주택 출자 원조합원의 직접 해석례 없음(판례 두 건·부동산납세과-777은 영 §155① 맥락) | (검토 반영 O3X-L05) 기본안은 종전주택 취득일이지만 반대 논거(영 §162①4호 문언 · 영 §166⑦2호 · 12의2 괄호의 반대해석)가 있어 **O-50으로 질문**. 기본안으로 착수하고 판정이 뒤집히는 입력에만 W3·W3′ | P-03-c 완료 보고(W3 문구 승인 기록) · O-50 답 |
| P-03-V21 | (2026-12-06 O-38) 사전-2021-법령해석재산-1236은 승계 사안 — 토지 출자 확장은 사용자 결정에 기댄다 | 기록. 반대 해석례가 나오면 P-03-g만 되돌린다 | — (기록) |
| P-03-V22 | 승계 + 이월과세 증여(R20-11)의 위기 취득 판정일·⑧ 통과 여부 | Pre-Do R20-11 | P-03-c |
| P-03-V23 | O-38 × 토지 출자 + 상속·이월과세 취득원인 가드. (검토 반영 O3X-L01) 종전 가드(`resolveRateBasis(input).rule === "own"`)는 이월과세 A 입력(`acquisitionCause: "gift"` → rule `own`)을 거르지 못해 12의2 축(증여자 취득일)과 §104② 축(준공일)이 갈렸다 → 원 입력 사실(`carryoverHoldingStartDate` · rule `decedent`·`donor`)로 고침. 어느 날이 맞는지는 O-51 | Pre-Do N7a·N7b·N7c(P-03 §5.3a — 기대 「확인 필요」, O-51 기본안이면 HEAD 값) | P-03-g |
| P-03-V24 | 준공일 필수 무조건화로 막힐 옛 저장 이력의 모수 | 로컬 IndexedDB라 코드로 알 수 없다 → O-49 | P-03-c 배포 |
| P-03-V25 | `shortTermNote` 구절로 승계의 기존 출력 문자열이 바뀐다. (검토 반영 O3X-S02) 재개발 결과는 지금 `shortTermNote`를 싣지 않아(`o3x-rev-s-1`) P-03-g가 전파 한 줄을 넣는다 — 재개발 결과·신고서 주석·상세명세서 비고에 문자열이 새로 생긴다 | P-03-g 착수 때 `__tests__/`·`e2e/`에서 단기 특례세율 문구·재개발 결과 `shortTermNote`·신고서 주석 단언 grep | P-03-g |
| P-03-V26 | P-03-g로 기대값이 바뀌는 기존 anchor 목록(토지 출자 시료 다수) | O-38 분기를 임시로 넣고 P-03-V7과 같은 범위 실패 목록을 PR 본문에 기록 | P-03-g |
| P-03-V27 | 원조합원 명부 행이 위기 취득 행이 되어 P-10-a 게이트·P-10-b 라벨에 걸리는 값 | P-10-a Pre-Do SX-32m(S-20) | P-10-a |
| P-03-V28 | 명부 없는 fallback × #12(두 날짜가 갈려 한 칸 모사로 재지 못함) | Pre-Do로 R20-9b 사실에 #12를 더한 셀(R20-9d) | P-03-c |
| P-03-V29 | (검토 반영 O3X-S09) 명부 없는 fallback은 W·`holdingStart`·`crisisAcquisition` echo를 내지 않는다. 중과가 걸린 fallback은 기존 확인 필요(명부 입력 안내)가 덮지만 유예 fallback(#12 등)은 고지 0줄 | 남은 한계로 결과 보고서에 적는다 · R20-9a~d 고지 줄 수 단언 | P-03-c 완료 보고 |
| P-03-V30 | (검토 반영 O3X-S07) 함께 양도 경로 §104⑤ 세율군 `classifyRateGroup`(토지 취득일 기산)과 자산 `calcTax`(P-03-g 뒤 준공일 기산)의 갈림 — 정적 확인뿐 | Pre-Do R20-B1. 비교과세 값이 바뀌면 P-09-c 단일 leaf를 분류에도 쓴다 | P-03-g |
| P-04-V1 | (해소 — P-04 검토) 서면4팀-1551은 `house_only` 쪽이 양도한 사안이고 주택+권리 갈래를 다루지 않는다. 5팀-347은 일반론 | 주택+권리 갈래는 `unmet`(고지 없음) 유지 — O-10 기본안이 결론 | — |
| P-04-V2 | §155① 중첩 의제 경로의 MS-10 게이트 뒤 결론 | 엔진 anchor 시료 probe(구 8호가 먼저 서면 그 배제 유지) | P-04-a |
| P-04-V3 | `SHARE_HOUSE_FACT_KEYS`에 `mergedHouseholdFirstHouse`를 넣으면 축 B 지분 카드 §89②가 바뀌는지 | route probe 전후 비교. 바뀌면 별도 PR | P-04-b |
| P-04-V4 | 10-8(2019.2.12. 이후 care_benefit · 전액 비과세)의 headline이 none → multi_house_2가 되는 표지 | Playwright. 잘못 읽히면 P-11과 문구 협의 | P-04-a 완료 보고 |
| P-04-V5 | 기존 단언이 뒤집히는 곳 전수(F2-*, e14ef `:455-470`, RF-2, `parental-care-parent-age.anchor.test.ts:55-64`) | 착수 직후 `__tests__/tax-engine/transfer/ __tests__/calc/ __tests__/api/ __tests__/lib/` 실행. 형제 안전망은 보존 | P-04-a · P-04-b |
| P-04-V6 | (해소 — P-04 검토) 표 ⑤의 양도 주택이 아닌 행도 구 6·7호에 닿는다(P04L-1 · P04SY-1). 선언을 넘기지 않고 S7로 대신한다 | — | — |
| P-04-V7 | `vi.mock` 흉내 「수정 뒤」 값과 실제 구현이 같은지(흉내조차 안 잰 칸 포함) | 구현 뒤 anchor로 다시 재기 | P-04-a · P-04-b |
| P-04-V8 | 증여세 부담부 양도의 2019.2.12. 전 증여 + care_benefit | gift-burdened route anchor 1건 | P-04-a |
| P-04-V9 | 겸용 ⑳ 명부 없음 경로(`transfer-tax-mixed-use-rental-residence.ts:108-127`)에 실제로 닿는 시료 | 겸용 + ⑳ + 명부 없음 + 주택1·권리1 + 2023.2.28. 전 혼인 시료로 계산기 route probe. 닿지 않으면 키 가드만 두고 「도달 시료 없음」 기록 | P-04-b(착수 전) |
| P-05-V1 | 해석례 원문 4건(서면-2020-부동산-2226 · 조심2021서4988 · 사전-2019-법령해석재산-0448 · 기준-2024-법규재산-0061) 미열람 | KoreanLaw `search_decisions`·`get_decision_text` | P-05-b |
| P-05-V2 | 혼인 합가 carveout × 카드만, 카드 행 취득일 = 양도일의 ⑨ 단서·구성 분류 영향 | 0061 성립 혼인 시료 실측. S-1 | P-05-b |
| P-05-V3 | 부담부증여 화면 도달 — ① R4·① 열기(명부 없음 · 세대 1 · ⑳ 카드) ② 판정 보류 갈래(세대 주택 수 < 1 + 카드 호수)가 화면 입력으로 가능한지(②는 MS-18 게이트 · O-40) | **P-05-a 착수 전**: 부담부증여 ⑧이 ②를 막는지 확인 + `gift-burdened-rental-155-20-*` 사전 실행. P-05-b 착수 전: ① 수정 전·후 probe | **P-05-a** · P-05-b |
| P-05-V4 | 겸용 형제 경로의 갈림 | 겸용 시료 probe. 갈림이 있으면 P-05-e를 연다 | P-05-e 개시 |
| P-05-V5 | 「장기임대」 표시 없는 명부 임대 행 + ⑳ 성립의 이중 계상 | probe → O-13 | P-05-b |
| P-05-V6 | 결과가 뒤집힐 수 있는 기존 anchor 11개의 기준값 | 수정 전에 실행해 기록 | P-05-a · P-05-b |
| P-05-V7 | (해소 — P-05 검토) A3 장특 배제 근거: 부칙 제14조 MST 131369 실독(① 세율만 · ② 삭제 <2012.1.1>). 2018.4.1. 이후 양도의 장특 배제 근거는 §95② 괄호. O-12는 전제가 서지 않아 묻지 않는다 | — | — |
| P-05-V8 | 수정 뒤 미측정 값(b-1 × MS-18, c-1~c-3, S1~S7 핸드오프) | Pre-Do 1차 실행 | P-05-a · P-05-b |
| P-05-V9 | ① 열기가 `qualifiesRentalResidenceDeeming` 모든 호출처에 미치는 영향 | 역grep + 시료 1건 | P-05-b |
| P-05-V10 | `countStep` 문장 추가로 문장 배열 전체 비교 테스트가 깨지는지 | 수정 전 실행. 카드 호 시료 단언만 갱신 | P-05-b |
| P-05-V11 | 790줄 분리 이음매 | 분리 전용 커밋 후 `__tests__/tax-engine/transfer/`·`__tests__/api/rental-155-20-*` 그대로인지 | P-05-a |
| P-05-V12 | 1세대 OFF + ⑳ 카드(명부 밖 임대 호): 지금 중과 주택 수에서 빠지는지와 R5를 넣었을 때 값 | 중과 메뉴·계산기 시료(1세대 OFF · 카드 2호 · 명부 D)로 수정 전·후 실측 → O-41에 붙인다. P-12-V12와 같은 시료(S-17) | P-05-b |
| P-05-V13 | 완공APT 세대에서 R2·① 요소(번역 없는 입력)와 완공APT ⑳ 모듈(번역본)이 갈리는지 | 완공APT ⑳ A 성립 시료로 대조. 갈리면 번역본으로 판정 | P-05-b |
| P-05-V14 | D6 전환 대응: 카드 필드 → 명부 `RENTAL_KEYS` 대응이 엔진 `rentalCardSurchargeRows`와 같은 2호 판정을 내는지 | P-05-f Pre-Do(b-1·b-3·a-1). 옮길 수 없는 사실이 남으면 고지만 하는 대안 | P-05-f |
| P-05-V15 | ① 열기를 중과 술어에만 둔 실제 구현에서 K1~K3의 비과세 결과가 수정 전과 같은지(p05w-03·04는 mock으로 더 넓게 쟀다) | P-05-b Pre-Do에서 실제 구현으로 재고 anchor 고정 | P-05-b |
| P-06-V1 | 다건 route가 1+분양권 물건의 `gracePeriod`로 유예 판정하는지 | E9-6 확장 시 `isSurchargeSuspended` 단언 | P-06-a |
| P-06-V2 | 1+1 세대 자기 배제 행의 화면 도달성 — §155⑧(엔진 직접 호출로는 `:579` 도달) · 양도 주택 자체 배제 섹션 행(N-1 게이트에 닫힘, P-06-e 전까지 엔진·직접 API 전용) | P-06-e(승인 시) 뒤 jsdom으로 섹션 노출 단언, §155⑧은 jsdom probe. 닿지 않아도 엔진 anchor로 문구 고정 | P-06-c |
| P-06-V3 | `exclusion.ts:634` 다른 주택 경로가 권리 ≥1·유효 2에서 도달하는지 — R2는 미도달, R3은 `regionCode` 없는 시료라 불산입 미성립으로 결론 없음 | `effectiveHouseCount` 감산 지점 grep + `regionCode` 기반 불산입 시료로 재측정. 닿으면 결론 축을 따로 판단(범위 밖) | P-06-c(착수 전) |
| P-06-V4 | 새 manifest 키워드(§167의11①4·5·8·9호)의 verify:legal | `npm run verify:legal` | P-06-c |
| P-06-V5 | MS-41 문자열 변경이 기존 단언 테스트에 주는 영향 | `__tests__/tax-engine/multi-house-surcharge/ __tests__/tax-engine/transfer/` + route anchor 3파일 | P-06-c |
| P-06-V6 | 사이드바 새 라벨의 lg 이상 줄바꿈 | Playwright | P-06-d |
| P-06-V7 | 계산기 HousesListSection에서 선언 1채 + 분양권 1건일 때 GracePeriodSection 렌더 | `houses-list-grace-period-transition.test.tsx` jsdom | P-06-a |
| P-06-V8 | P06W 결정세액이 fallback 세율 기준 | anchor는 같은 mock. 브라우저 확인 때 DB 경로 대조 | P-06-a 완료 보고 |
| P-06-V9 | 주택 1 + 권리 2 이상 세대의 영 §167의4③4호(문언상 「1개의 주택만 소유」) — 엔진은 다른 주택이 0이면 4호를 적용하지 않는다. 해석례 0건 | 해석례 확보 전에는 엔진 결론 불변(확인 필요). 그 세대 route 결론은 anchor로 고정하지 않는다 | — (기록) |
| P-06-V10 | D-10(목 신설 전 양도의 「가목」 인용) 변경이 기존 테스트 13개 파일 단언에 주는 영향 | P-06-b에서 그 파일들을 돌려 깨지는 단언의 출처·양도일을 본다 | P-06-b |
| P-07-V1 | 계산기 Step4에서 주택1 + 권리1 세대에 HousesListSection이 마운트되는지(MS-05 섹션 자리) | jsdom probe. 안 열리면 자리를 옮긴다 | P-07-f |
| P-07-V2 | MS-07 ⑫ 변경으로 깨지는 anchor(확인된 것은 `zod-required-2-oh-m2:232`) | grep 후 해당 파일만 실행 | P-07-b |
| P-07-V3 | 계산기·다건 ⑧의 MS-07·MS-59 형제 경로 | 계산기 폼 probe | P-07-a · P-07-b |
| P-07-V4 | 양도 주택 2호에서 `rentalType` 미선택이 위젯에서 막히는지 | jsdom | P-07-b |
| P-07-V5 | 결과 화면이 엔진 warnings(MS-05 9호 모름, MS-06 미입력)를 그리는 위치 | grep + jsdom 1건 | P-07-e · P-07-f |
| P-07-V6 | MS-06 수정 뒤 세액은 주택 수별 실측값을 옮긴 기대값 | anchor #1~#3 | P-07-e |
| P-07-V7 | MS-07·MS-08 세액 차이 미측정 | anchor에 simulation을 붙여 실측 | P-07-a · P-07-b |
| P-07-V8 | Vworld NED가 동·호 없을 때 첫 행, D6 스왑 뒤 재선택에서 옛 동·호 | 브라우저 + jsdom | P-07-a |
| P-07-V9 | 계산기가 입주권 양도에서 양도 주택 전용 섹션을 여는지 | 계산기 Step4 jsdom | P-07-a |
| P-07-V10 | 12호 나목(수도권 밖 준공 후 미분양) 양도 주택 경로 | anchor #14에서 처음 측정 | P-07-f |
| P-07-V11 | MS-05 「모름」 결과(168,465,000 + 경고)는 주입 실측과 같은 분기라 기대값이다 | anchor #3 | P-07-f |
| P-07-V12 | 새 키의 persist·migration·이력 복원·`callTransferTaxAPI` 침묵 stripping(⑫⑬⑭는 TS 미감지) | `dayCareInUse` 경로 대조 + ④→route 왕복 anchor | P-07-d · P-07-f |
| P-07-V13 | MS-06·MS-23으로 깨지는 기존 테스트(후보 12·16개 파일) | 후보 파일만 실행, 의도를 유지하는 쪽으로 픽스처 갱신 | P-07-d · P-07-e |
| P-07-V14 | 제공을 그만둔 사원용 주택이 §167의3④ 의제 대상이 아니라는 직접 해석례 | `search_decisions` 「사원용주택 의무무상기간」 1회 | P-07-d(착수 전) |
| P-07-V15 | 새 ⑧ field 키마다 data-field 앵커 | `transfer-validation-field-anchor-coverage.test.ts` | P-07-b · P-07-d · P-07-f |
| P-07-V16 | MS-23 「종료일 = 양도일」 경계(양도일에 제공을 그만둔 주택)의 직접 해석례 없음 | 설계는 「종료」(불성립). 착수 전 `search_decisions` 1회. 반대 해석이면 ⑧ 경계를 `>=`로 | P-07-d(착수 전) |
| P-07-V17 | 12호 「취득가액」과 계산기 자산 카드 취득가액이 같은 개념인지(부대비용 포함 여부 — 영 §163①) | KoreanLaw로 정의·해석례 확인. 같으면 계산기에서 3중 패턴, 다르면 따로 받고 hint | P-07-f(착수 전) |
| P-07-V18 | 명부 없는 양도 주택 행에 9호가 「정비구역 아님」으로 적용되는 경로가 화면으로 닿는지 | 계산기 probe(⑳ 불성립 · 명부 없음 · 세대 1 · 임대 카드 1 · 기준시가 9천만). 결과로 §8 (가)·(나) 선택 | P-07-f |
| P-08-V1 | 동거봉양 단일 합가·이중 합가 행 전환 뒤 재답 headline | parity anchor Q1-8 줄 route 실측 | P-08-c |
| P-08-V2 | 메뉴 ⑧ 배우자 보유 필수로 빨강이 되는 기존 시료 | `npx vitest run __tests__/calc/` 1회. 단언 의미 확인 후 보충 | P-08-c |
| P-08-V3 | `spouseHoldingUnansweredIndexes(withDerivedHouseCount(form))` 타입 호환 | `npx tsc --noEmit` | P-08-c |
| P-08-V4 | 조정대상지역 `…Touched`만 남은 폼에서 잃는 판정 사실 | 필요하면 probe 1건(결과 영향 없음) | — (선택) |
| P-08-V5 | `SELLING_EXCLUSION_DISPOSITION satisfies`가 키 추가·누락에 실제로 실패하는지 | 임시 키 1개로 tsc 실패 확인 → PR 본문 기록 | P-08-a |
| P-08-V6 | (이름은 해소) P-02·P-07 새 칸의 이름·처분은 확정됐다(P-08 §4). 남은 확인 둘: 12호 취득가액(`sellingHouseExclusion.acquisitionPrice`)과 ⑤ 시뮬레이션 취득가액(`simulationInput.acquisitionPrice`)이 섞이지 않는지(P-08-b SS-5 짝 1줄), `isApartment`의 `:318` 임대 예외와 P-07-f `sellingHouseApartmentFact`의 관계 | **순서로 해소** — P-08-a 착수 때 P-07-f 머지본 `SellingExclusion` 키를 `keyof`로 대조. P-08-e는 남의 마커가 아니라 새 키가 SW-1·SW-10·SW-11 단언에 들어 있는지 grep으로 확인한다(P-08 §11) | P-08-a · P-08-e · P-08-b |
| P-08-V7 | MS-37 세액 수치는 리뷰 인용이다 | anchor는 초기화·고지만 단언하므로 막지 않는다 | — |
| P-08-V8 | 분양권·입주권 행 팩토리의 `isSpouseOwned` 기본값 | 권리 팩토리 grep | P-08-c |
| P-08-V9 | 브라우저 수동 확인(② 고지 3종·차단 문장·⑤ 빈 칸·Network) | Playwright | P-08 각 PR 완료 보고 |
| P-08-V10 | ⑥ 5호 이음(§3.3(c))의 변환 사슬 — `rowSpecialHouseExclusions` 폼 선언 타입과 `mapSpecialHouseExclusionsToEngine` 입력 타입이 맞는지, 클라이언트 모듈이 `lib/api/transfer-route-multi-house.ts`를 import해도 되는지 | P-08-a에서 `npx tsc --noEmit` + import 경계 확인 | P-08-a |
| P-08-V11 | 표 ⑤ 피상속인 세대 「모름」 상속 행에 확인 필요가 실제로 뜨는지 | P-08-d parity anchor 22-4 줄에 그 행 `sensitivity` 기록. 뜨지 않으면 O-11 (c)와 같은 축으로 보고 | P-08-d |
| P-09-V1 | ⑤(필요경비 합계 × 지분율)와 계산기(항목별 × 지분율)의 1원 차이 | 지분 30% · 자본적지출 3,333,333 + 양도비 1,000,001 probe. 차이가 나면 고지 또는 tolerance | P-09-b(착수 전) |
| P-09-V2 | MS-27 미측정 갈래 4종 | vB-C26 하네스로 실측해 PR 본문 기록 | P-09-c |
| P-09-V3 | 판정 본문에 상속·이월과세 기산 사실이 실리는지(RI-12) | 상속 8개월·피상속인 10년 probe. 빠지면 매매가 아닌 취득은 `shortTerm=null` | P-09-c(착수 전) |
| P-09-V4 | MS-70 비거주자·멸실 시료 기대값 | **순서로 해소**(P-01-a 먼저) | — |
| P-09-V5 | MS-27 원조합원 용어와 P-03 문구 정합 | P-03-c 머지 뒤 문구 확정(S-6) | P-09-c |
| P-09-V6 | §104⑦ 후단 verbatim 키워드 2개의 verify:legal | `npm run verify:legal` | P-09-c |
| P-09-V7 | 삭제·추가 뒤 줄 수 추정 | `wc -l` | P-09-a · P-09-c |
| P-09-V8 | RI-5 경계 짝(2021-05-31 / 06-01 · 보유 17개월) route 세액 | RI-5 첫 실행 | P-09-c |
| P-09-V9 | 판정 메뉴 본문의 감면 선언(5호·3호)에서 엔진 `suppressShortTermRate`가 켜지는지 | 5호·3호 선언 · 보유 8개월 시료로 ⑤ A `appliedRate` 확인. 단기세율이 아니면 같은 술어일 때 `shortTerm` null | P-09-c(착수 전) |
| P-09-V10 | **(해소 — 2026-12-06 O-38)** 토지 출자 원조합원의 판정 메뉴 `shortTerm`(사용승인일 기산)과 계산기 재개발 경로의 세율 기산이 P-03-g 뒤 같아진다 | RI-16을 「메뉴 단기 줄 = 같은 사실의 계산기 route 세율」 parity 셀로 바꾼다(재개발 단서 문장 없음 — S-18) | P-09-c |
| P-09-V11 | PA-1~7 기대값은 계산기 ⑧ 오류가 남은 폼으로 잰 값이다 | P-09-d 첫 실행에서 소재지를 채우고 `issues` 0건과 함께 다시 잰다 | P-09-d |
| P-10-V1 | 구 8호 「3년 지남」 행 S1 여부가 SX-29b·f·31e 기대값을 정한다 | O-24 답 | P-10-a |
| P-10-V2 | P-04-a 연령 게이트 뒤 SX-29k 기대값 | P-04-a 머지 뒤 다시 재기(S-4) | P-10-a |
| P-10-V3 | 구 호 후보 날짜 거르기가 D6 전환 뒤 정밀 판정과 같은지(P·3년 지남 미실측) | 화면 경로 전환 실측 | P-10-a |
| P-10-V4 | S2 게이트에 카드 임대 호 `isCapitalArea` 반영 | 카드 호 시료 probe | P-10-a |
| P-10-V5 | 간이 행에 닿는 다른 판정 불가 경고(3호·다른 주택 1호) | 부득이 + 취득 당시 기준시가 0 명부 행의 ⑧·⑫ 통과 probe(P-07-a MS-57 뒤) | P-10-a |
| P-10-V6 | §155⑱ 각 호 2018~2023 연혁 | 문구를 유지하면 불필요 | — |
| P-10-V7 | 주택1 + 권리1 세대의 9호(S5)·구 §167의11①1·6·7호(S1). 구 6·7호 합가는 P-04-b S7이 일부 채운다(S-15) | P-06-c 머지 뒤 권리 시료 | — (후속, P-06-c 뒤) |
| P-10-V8 | §5.1 「수정 뒤 기대」는 proto 출력이다 | Pre-Do 6건(SX-29a·31a·32c·33a·34a·35a) | P-10-a |
| P-10-V9 | 입주권 양도에서 같은 날 권리를 보유로 셀 때 행 판정 | route probe | P-10-b |
| P-10-V10 | RS-7·RS-7u 기대값(행별 주택 수)은 P-02-a·b 뒤 달라진다. 새 칸이 입주권 양도 화면에서 열리는지 미확인 | P-02-a·b 뒤 vB-C65 시료에 새 칸 「아니오」를 넣어 재측정. O-27과 함께 판단 | P-10-b |
| P-10-V11 | 비중과 간이 결과에서 S4 반사실이 중과로 바뀌는 시료가 있는지(P-02-V6과 같은 질문) | P-02-c Pre-Do 결과를 받는다. 없으면 「S4를 게이트 뒤로」 뮤턴트는 동치로 기록 | P-10-a |
| P-10-V12 | SX-32j·k·l(원조합원 행 · 상속 행 · 모름 보정) 값은 P-03-a의 leaf가 있어야 잰다 | P-03-a 뒤 Pre-Do로 먼저 잰다 | P-10-a |
| P-11-V1 | 재산세제과-1422 번호·일자·요지 원문 | KoreanLaw `discover_tools` 또는 국세법령정보시스템. **일자까지 확인하지 못하면 번호만 표기하지 않고, 「부칙만 싣기」로 줄이지도 않는다 — P-11-a2를 멈추고 사용자에게 묻는다**(Q-5 · 교차 검토 정정) | **P-11-a2 착수 조건** |
| P-11-V2 | 부칙 제14조①이 MST 131369(시행 2013.1.1.) 뒤 판에서도 그대로인지 | `get_law_text`(efYd 메뉴 하한 이후) 또는 개정본 MST 부칙 단위(X-2) | **P-11-a2 착수 조건** |
| P-11-V3 | 새 상수의 verify:legal | 구현 직후 실행. 실패하면 개정 신호로 원문 재대조 | P-11-a2 · P-11-b |
| P-11-V4 | 「소득세법 부칙」 키 추가 후 unverifiable·coverage-complete 테스트 | 두 테스트 실행 | P-11-a2 |
| P-11-V5 | (**해소 — P-11 검토 L08 · p11r-1 A**) 계산기 카드 위기 취득 × 한시 유예 창(2024-03-01 양도)에서 엔진은 `isSurchargeSuspended=true`·장특 312,000,000·사유 없음인데 카드는 「별도 배제됩니다」를 그린다 → 결함 확정, **P-11-a2의 D-11**(`lthdExcludedBySurcharge` prop)로 고친다. O-11 (e)는 이 계획 안으로 들어왔다 | route 경유 값은 NX-6 구현 때 같은 시료로 다시 본다 | P-11-a2 |
| P-11-V6 | D-9 현재 문장과 4·6개월 지역 S3 실측 | D-9를 넣으면 첫 실행에서 기록 | P-11-b(D-9 커밋) |
| P-11-V7 | 변이 4건이 anchor를 실패시키는지 | 각 변이 적용·확인·되돌림 | P-11 각 PR 완료 보고 |
| P-11-V8 | 출처 줄·배지 수·위기 취득 ⑤ 출처 화면 확인 | Playwright | P-11-a1 · P-11-a2 완료 보고 |
| P-11-V9 | P-11-d가 깰 기존 테스트 범위 — 12호 술어를 쓰는 테스트·e2e 20개 파일. 면적 없는 픽스처로 특례 성립을 단언하는 것이 있는지, 1주택 메뉴가 같은 술어를 부르는지 | 착수 직후 실행해 「시료 보충」과 「진짜 회귀」로 나눈다(메모리 「픽스처 기본값이 게이트 결함을 가린다」) | P-11-d(착수 전) |
| P-11-V10 | P-11-d의 계산기 route 경유 결론·세액(MA-6) 미실측 | 착수 전 probe로 폼 형태(`exclusiveArea: ""`) 현재 값 기록 | P-11-d(착수 전) |
| P-11-V11 | 일괄(`BundledAllocationSubCards.tsx:180`) breakdown이 `pickValuationDetails`를 거치는지 | P-11-a2 착수 때 grep. 안 거치면 장특 문장 미표시를 남은 한계로 | P-11-a2 |
| P-11-V12 | §167의10①12의2 최초 신설 판(2022.5.31.)의 기한 문언 미조회 | 12의2 시기별 문장 별건(O-46)을 열 때 efYd 20220601 조회 | — (별건) |
| P-12-V1 | `hasNewParam` 가드가 두 메뉴에서 fetch 0회·step 0인지 | CI-12·s13-3 「하위 2」 빨강 → 가드 → 초록 → 뮤테이션 | P-12-b |
| P-12-V2 | 브라우저·StrictMode 이중 effect에서 판정 요청 0회 | Playwright Network | P-12-b 완료 보고 |
| P-12-V3 | role=img 뒤 eslint(jsx-a11y)·RV-3·RV-4 | eslint + vitest. VoiceOver는 수동 | P-12-c |
| P-12-V4 | MS-65 `satisfies` 뒤 소비처 3곳 tsc와 키 누락·추가 감지 | tsc(힙 8192) + 뮤테이션 | P-12-c |
| P-12-V5 | MS-66 ToneCard 라이트·다크 화면 | Playwright 스크린샷 2장 | P-12-c 완료 보고 |
| P-12-V6 | (해소 — P-12 검토 L02) 주택1+권리1 · 2023.2.28. 전: 구 6·7호는 1세대 OFF로 닫히지 않는다(게이트 없음 — O-47). 구 1호는 코드 경로상 닫히나 양성 시료 미구성 | — | — |
| P-12-V7 | (해소 — P-12 검토 L03) NR-1·NR-6 입력의 1세대 OFF 값 실측(NR-1 `not_regulated`, NR-6 `excluded` 문장 없음). **NR-Q4-13·14**가 쓴다 | — | — |
| P-12-V8 | (해소 — p12fix-02) route anchor `form()` 계약가에서도 Q4 시료 결론이 같다(서초 행 `acquisitionOrigin: "general"` 필요 — MH-Q4가 넣는다) | — | — |
| P-12-V9 | S2(§155⑧·4호) 민감도와 4호 배제의 1세대 게이트 | 1세대 OFF + 부득이 probe + MST 292131 대조 → O-11 (g) | — (별건 판단) |
| P-12-V10 | MS-78·MS-74 뮤턴트가 새 단언에서 죽는지 | 뮤턴트 직접 적용 | P-12-a · P-12-c |
| P-12-V11 | 계산기 parity(MH-P2)가 1세대 OFF 일시적 2주택에서도 성립하는지 | 임시로 OFF 사례를 더해 실행 | — (선택) |
| P-12-V12 | 1세대 반사실이 비중과가 되면서 배제 사유가 0건인 갈래(대체 문장)에 닿는 시료가 있는지 — 후보는 §155⑳ 불성립 임대 호 복원 경로 | Do에서 1세대 OFF·⑳ 카드 입력으로 재 본다. P-05-V12와 같은 시료(S-17) | P-12-a |
| P-12-V13 | 1세대 반사실 판정(OFF·중과일 때 한 번 더)이 판정 메뉴 응답 시간에 주는 영향 | MH-Q4 실행 시간을 수정 전후로 비교해 완료 보고에 적는다 | P-12-a 완료 보고 |

---

## 5. 열린 질문

Q-1~Q-6은 다시 묻지 않는다. 아래는 묶음 절이 남긴 질문 중 사용자 판단이 필요한 것만 모았다. (교차 검토) O-10은 P-04-V1로 해소, O-12는 P-05-V7로 철회했다. 묶음 절 검토가 새로 남긴 질문은 O-37~O-47로 더했고(2026-12-06 결정 반영으로 O-48·O-49를, 그 반영본의 P-03 검토(O3X)로 O-50·O-51을 더 더했다), O-2·O-3·O-4·O-14·O-15·O-34는 바뀐 설계에 맞춰 문장을 고쳤다. **2026-12-06 사용자 결정**: O-1(기본안)·O-37·O-38·O-39(기본안과 다름)·O-48~O-51(기본안)을 정했고 O-22는 대화 기록으로 해소했다. 그 밖의 열린 질문은 사용자에게 「기본안대로 진행」으로 알렸다(이의가 있으면 그 항목만 다시 연다). 각 질문에 **기본안**을 적었다. 「기본안대로」라고 답하면 그대로 진행한다. 「막는 PR」은 답이 나오기 전에 착수하거나 완료할 수 없는 PR이다.

| O | 묶음 | 질문 | 기본안 | 막는 PR |
|---|---|---|---|---|
| O-1 | P-01 | (**결정 2026-12-06 — 기본안**) 계산기에는 비거주자 칸을 만들지 않는다. 판정 메뉴 결과에 「양도세 계산기는 비거주자 사실을 반영하지 않아 결론이 다를 수 있다」 안내만 둔다 | — | P-01-b 완료 보고 |
| O-2 | P-01 | (P-01 검토 L02·S01 반영 수정안) 비거주자 3호 닫기는 **headline의 양도 주택 3호에만** 건다. 표 ⑤ 행 간이 판정은 결론을 바꾸지 않고, 비거주자이고 조특법 감면임대(3호)·감면주택(5호) 표지를 끈 반사실에서 행 결론이 바뀌면 확인 필요 **S8**(「…이 주택으로 바꿔 판정해 확인하세요」 — Q-1과 같은 방식)을 단다. 원래 양도 주택은 소유자를 알지만 표 ⑤에서 닫지 않는다 — D6로 전환하면 그 주택이 3호 명부 행이 되어 headline도 닫지 않으므로(P01F-01: 전환 뒤 `none:only_general_two_house`), 표 ⑤에서만 닫으면 표 ⑤(중과)와 전환 결과(중과 없음)가 반대로 갈린다. 다른 주택(명부 행)의 3·5호로 10호가 서는 경우는 닫지 않고 N3만 단다. 이 방식에서도 같은 화면의 표 ⑤ 행 결과와 그 행으로 전환한 결과가 갈릴 수 있다 — 예: 명부 3호 2채 + 비거주에서 표 ⑤ 행 「중과 없음 + S8」, 전환 뒤 「3주택 이상 중과 +30%p」(P01F-01 닫기 흉내 실측). 이 범위로 확정할까? | 확정. 확정하면 §3.3 S-11·이 행 문구가 그대로 결론이다 | P-01-b |
| O-3 | P-02 | MS-15 새 질문의 hint를 「이미 처분한 것도 「예」. 목록에 적은 것(같은 날 먼저 양도하는 주택 포함)은 취득일로 따로 판단하니 빼고 답한다」로 좁힌다(목록의 2021 전 분양권 때문에 「예」라고 답해 MS-13이 되살아나는 것을 막는다. 같은 날 먼저 양도하는 주택은 ④가 단서 날짜로 보낸다 — P-02 0-13). 남는 한계: 주택만 세는 세대에서 혼인 뒤 취득했다가 처분한 분양권·입주권만 있어도 「예」면 차감하지 않는다(⑨ 단서는 「주택」만 적으므로 세액 과대). 이 경우 `declared_new_acquisition` 문장에 확인 필요 꼬리를 단다. 이 한계를 기록만 할까, 나중에 답을 「주택 / 권리만」으로 나눌까? | 기록만 한다 | P-02-b |
| O-4 | P-02 | (P-02 검토 L01로 원칙 변경) 0-1 두 축 판정 원칙 — 양도일 현재 산입 권리가 있는 세대는 §167의4⑤(4호 축)로 차감하는 것이 기본이다. 다만 ⑤ 차감으로 3 미만이 되는데 ⑨가 닫혀 있고 주택만 센 수가 3 이상이면 차감하지 않는다(법 §104⑦3호로 3주택 이상). 엔진 시니어 병행안(⑨·⑤ 중 낮은 쪽)과 다르고, 반례 G-9에서 현행 결론을 유지하며 반례 L-A(G-20)에서 세액 과소를 해소한다. 해석례 확인(P-02-V2) 전에 착수해도 될까? | 착수한다. V2가 반대로 나오면 `applyMarriageSubtraction` 한 함수와 5.1 anchor를 되돌린다 | P-02-a |
| O-5 | P-02 × P-08 | P-08-c가 중과 메뉴 ⑧에 「배우자 보유 필수」를 더한다. 그러면 P-02가 MS-15 새 질문을 메뉴에서 막지 않은 근거(「배우자 행 미응답을 막지 않는 선례」)가 사라진다. MS-15 질문도 메뉴 ⑧에서 막을까? | 막지 않는다(P-02 0-8 유지). 미응답이면 차감하지 않고 N1 확인 필요가 붙어 결론 표시가 남는다. 배우자 보유 미응답은 조용히 +30%p가 나와서 막는 것이다. 두 경우가 다르다 | P-02-b · P-08-c |
| O-6 | P-03 | 상가(비주택 건물)를 출자한 원조합원의 기존건물 취득일 칸을 명부 행(`original_member_non_house`)과 계산기 재개발 입력에 새로 둘까? 12의2 괄호 문언상 기산 대상인데 지금은 완공일로 센다 | 두지 않는다. hint에 확인 필요만 단다 | P-03-a |
| O-7 | P-03 | 양도 주택 경위 블록에서 「원조합원」을 고르고 취득일 칸에 완공일을 넣은 입력을 ⑧로 막아 Step3 규약(취득일 = 헐기 전 종전주택 취득일)으로 강제할까? | 막지 않는다. 문구로 유도하고 12의2는 ④ echo로 맞춘다. §154⑧1호 보유 통산 차이는 남는다 | P-03-b |
| O-8 | P-03 | 자가 재건축(`self_rebuild`) 행도 D6 전환 때 양도 주택 블록으로 옮길까? 12의2 결론과 무관하고 §155① 축만 바뀐다. P-03은 P-08로 넘긴다고 했지만 P-08 계획에 없다(X-5) | 이번 범위 밖. 별건으로 기록한다 | P-03-d |
| O-9 | P-03 | 이월과세 증여 기산과 재개발 준공일이 겹치는 입력(증여받은 입주권이 완공된 승계조합원)에 확인 필요를 낼까? | 내지 않는다. 이월과세 우선을 유지한다(P-03-V2 해석례가 나오면 재검토) | P-03-c |
| O-10 | P-04 | (**해소 — P-04-V1**) MS-09 「주택 + 권리」 갈래에서 상대방이 합가 당시 보유분을 나중에 처분했을 수 있는 경우의 고지 | 서면4팀-1551은 `house_only` 쪽 양도 사안이고 주택+권리 갈래를 다루지 않으며, 5팀-347은 일반론이다. 기본안(고지 없는 불성립)이 결론이다. 다시 묻지 않는다 | — |
| O-11 | 여러 묶음 | **형제 결함 편입 여부.** (a) §156의2⑨ 합가 예외가 상대방이 「제1호에 해당하는 다른 자」인지 보지 않는다(P-04, 계산기 세액 340,038,600원 과소 보고). (b) N-1: 양도 주택 자체 배제 섹션 게이트 **4종**(`house-count-inputs-scope.ts` 3곳 · `tax-incentive-rental-scope.ts`)이 주택만 센다(P-06, 712,435,000원 → 선언 시 356,130,000원). (c) 중과 headline 카드가 「피상속인 세대 모름」 확인 필요를 그리지 않는다(P-08). (d) MS-28 보강 2건(미등기 × 한시 유예 카드 문구가 엔진과 반대 · 중과 없음 × 단기 보유를 「기본세율」로 표시)(P-09). (e) 계산기 카드 위기 취득 × 한시 유예 장특 문구 — **P-11-V5 실측으로 결함 확정, P-11-a2 D-11이 처리**(별건 아님). (f) 비사업용토지 메뉴의 `?new=1` 같은 구조(P-12). (g) S2 1세대 게이트(P-12-V9 결과 따라). (h) P-07 인접 관찰 — 12호 가목4) 도시형 생활주택 아파트 예외 · 장기임대 나·라목 0 통과 · 판정 메뉴 ⑧ 양도일 형식 · 주소 변경 뒤 M1 잔존(Q-P07-6). 「주택+권리 9호 사유 조문 출력」은 별건이 아니라 **P-06-c(MS-41)가 처리**한다(P-06·P-07 검토 정정). (i) **N-2**: 토지가 첫 자산인 함께 양도 묶음에서 나·다목 입력이 버려진다(2주택에도 있는 결함 — **P-06-a D-8이 함께 고친다, O-42**). (j) 재개발·겸용 반환에 `multiHouseSurchargeDetail` echo가 없어 계산기 중과 카드가 그려지지 않는다(P-05 §3.2-4). (k) P-08 §8 표 ⑤ 형제 결함 — (가) 표 ⑤가 행 자신의 ⑥ 5호 선언을 읽지 않는다 (나) 표 ⑤·headline이 양도 주택 5호 토글을 보유 주택 5호로 읽는다 (다) 계산기 행 칩 설명이 §77을 포함한다((나)(다)는 O-43과 함께 정한다) | (b)는 P-06-e로 편입(MS-04와 같은 처방). (d)는 MS-28에 묶어 P-09-c에서 처리. (i)는 P-06-a(O-42 기본안). 나머지는 별건으로 등록하고 이 계획 밖에 둔다 | P-06-e · P-09-c · P-06-a |
| O-12 | P-05 | (**철회 — X-2**) 부칙 제14조가 §104⑦ 자산 지위까지 배제하는 문언이면 MS-18 게이트를 넓힐지 | P-05-V7 실독 결과 ① 세율만 · ② 삭제라 전제가 서지 않는다. 묻지 않는다 | — |
| O-13 | P-05 (조건부) | P-05-V5에서 「장기임대」 표시 없는 명부 임대 행 + ⑳ 성립 경로의 이중 계상이 나오면, ⑧ 경고로 둘까, R2 게이트를 좁힐까? | 실측 결과가 나올 때만 묻는다 | P-05-b |
| O-14 | P-06 | MS-67을 계산기 결과 카드(`MultiHouseSurchargeDetailCard.tsx:113-119`)의 「채」 표기까지 넓힐까? **하위 질문(P-06 검토 S05)**: 같은 카드의 헤더 배지 「2주택」(`:79-84`)과 2주택 전용 배제 사유 라벨 3종(`:62·64·65`)도 1+1 세대에서 「2주택」으로 보인다. 라벨을 세대별로 고르려면 배제 경로 결과에 `countedRightCount` echo를 실어야 한다(지금 그 경로는 `undefined` — P06-02). 배지·라벨까지 넓힐까? | 본 질문: 넓힌다(「보유 주택·조합원입주권·분양권 N개」 · 「중과 산정 주택 수(조합원입주권·분양권 포함) N」). 하위 질문: 넓히지 않고 남은 한계로 기록하며 현재 배지·라벨을 테스트로 고정한다 | P-06-d |
| O-15 | P-06 | MS-04 뒤 1+권리 세대에도 열리는 GracePeriodSection의 제목·법령 모달이 「§167의3①12의2 나·다목」만 인용한다. 이번에 바꿀까? | (P-06 검토로 기본안 변경) **바꾼다** — P-06-a의 D-5(`SurchargeJudgmentSection.tsx:121·142·145`, `GracePeriodSection.tsx:150·152·289` 문구·조문) | P-06-a |
| O-16 | P-07 | 12호 가목 4)(아파트가 아닐 것) 때문에 Q-6 목록 밖의 「양도 주택 아파트 여부」 칸을 가목 경로에서만 묻는다. 이 칸을 승인할까? 빼면 가목은 「아파트 여부 모름 → 불성립 + 확인 필요」가 된다 | 승인한다(칸을 둔다) | P-07-f |
| O-17 | P-07 | 양도 주택 자신이 인구감소 세컨드홈인 backstop(`exclusion.ts:539`)에 「취득일 현재 기준시가」 칸을 열까? 열지 않으면 그 경로는 늘 「산입 + 확인 필요」다 | 열지 않는다 | P-07-e |
| O-18 | P-07 | 10년 이상 무상 제공한 뒤 그만둔 사원용 주택을 지금처럼 4호로 계속 배제할까? 문언 「제공하는 … 10년 이상인 주택」은 현재시제다 | 현행 유지. 10년 이상 경로는 상태 칸을 묻지 않는다 | P-07-d |
| O-19 | P-07 | `HousesListSection.tsx:420`의 화면 문구 「— 1세대1주택 비과세 판정입니다.」가 중과 메뉴에도 뜬다. 중립 문구로 바꿀까? 바꾸면 `one-house-judgment-menu-roster-context-pr12b.anchor.test.tsx:118`을 갱신한다 | 묶음은 기본안을 정하지 않았다. 통합 제안은 P-07-c에 포함하는 것이다(같은 파일 주석 정정 PR) | P-07-c |
| O-20 | P-07 | MS-56에서 1주택 리뷰 I-12(houses·gracePeriod 계열 키, `sellingRightValue`·`simulation.*` 한국어 라벨 부재)도 같이 처리할까? | `property.` 접두어 정규화만 한다 | P-07-c |
| O-21 | P-08 | MS-22 근본 수정 A1(양도 주택 피상속인 세대 칸을 행과 같은 3상태로)을 할까? 자산 boolean 소비처 43개 파일과 계산기·1주택 메뉴 결론이 바뀐다. 기존 저장분의 OFF가 「모름」으로 읽혀 7호·§155② 특례가 불성립 + 확인 필요가 된다 | 이번에는 A2(전환 차단 + 재답 고지)만 한다. 상속 양도 주택 미답이 별도세대로 읽히는 형제 결함은 남는다 | P-08-d |
| O-22 | P-09 | (**해소 — 2026-12-06**) MS-26 설계 (a)/(b) | 사용자의 「b로 결정」은 대화 기록상 Q-1(배우자 보유 행 = (b) 확인 필요만)에 대한 답이었다. MS-26은 (a)(지분을 ⑤ 본문에 싣고 계산기와 같은 leaf로 안분)로 확정한다. 다시 묻지 않는다 | — |
| O-23 | P-09 | MS-27: 판정 폼에 「주택 출자한 원조합원 지위로 받은 신축주택」 표식 칸(안 B)을 새로 둘까? 14지점이 모두 새로 생긴다 | 두지 않는다. ⑤ 고정 안내 1줄(안 A)만 둔다 | P-09-c |
| O-24 | P-10 | MS-29: 2023.2.28. 전 2주택 행에서 다른 주택 취득일부터 3년이 지났어도 S1(구 8호, 「매각 의뢰·경매 등 연장 사유가 있을 때만」 꼬리)을 달까? | 단다(모름 = 확인 필요). 그 시기 2주택 행에 S1이 자주 붙는다 | P-10-a |
| O-25 | P-10 | MS-30: 위기 취득 결론 카드 톤을 amber로 한다(세율 가산은 없지만 장특 배제가 남는다) | amber | P-10-b |
| O-26 | P-10 | MS-47: 소비처가 SN-3 테스트뿐인 응답 필드 `regionCodeMissing`을 지울까? | JSDoc만 바로잡는다 | P-10-a |
| O-27 | P-10 | MS-75: 입주권 양도에서 닫힌 배우자 보유 응답이 ④로 계속 실리는 잔존 값 전송(`transfer-tax-api-houses.ts:355`)을 정리할까? | RS-7 안전망 anchor만 더한다 | P-10-b |
| O-28 | P-10 | MS-32: S3 문구를 고치며 리터럴 「§167의3①12의2」를 세대 구성별 호(2주택이면 §167의10①12의2)로 바꾸는 것을 함께 할까? | 함께 한다 | P-10-a |
| O-29 | P-10 | MS-31: 위기 취득 행의 S1~S3 문구 「중과가 배제될 수 있습니다」는 실제로 「장특 배제가 풀릴 수 있다」는 뜻이다. 그대로 둘까, 위기 행 전용 꼬리를 붙일까? | 묶음은 기본안을 정하지 않았다. 통합 제안은 전용 꼬리를 붙이는 것이다(결론 카드 amber와 맞춘다) | P-10-a |
| O-30 | P-11 | D-9: 표 ⑤ S3 안내에 「토지거래허가 대상이고 2026-05-10 이후 계약이면 2026-09-09(6개월 지역 2026-11-09)까지」를 덧붙일까? | 선택 커밋으로 분리해 둔다. 답이 없으면 빼고 머지한다 | P-11-b(D-9 커밋만) |
| O-31 | P-11 | D-8: 「지방 저가주택」 용어(엔진 문구 `multi-house-surcharge.ts:392·470·476`, `group-exclusion.ts:84`, 카드 라벨 `:35·61`)를 일괄 정리할까? | 별건 | — |
| O-32 | P-11 | MS-38 범위: self_low_price가 아닌 단계의 ③ 근거 「§167의3」을 권리 세대에서 §167의11②·§167의4②로 넓힐까? 신고서 전용 echo 계약(R-c10-04)을 건드린다 | 남은 한계로 기록 | — |
| O-33 | P-11 | P-11 자체 발견: 주택+권리 각 1 갈래의 2024.2.29. 이후 근거를 「§167의11①3호·②」에서 「②1호」로 좁히는 변경을 넣을까?(화면 경로로는 도달하지 않고 직접 API만) | 넣는다 | P-11-b |
| O-34 | P-12 | (P-12 검토 L01로 설계 변경) Q-4 설명을 **1세대 반사실 방식**으로 단다. 「1세대 아님」이고 결론이 중과일 때 같은 입력을 1세대로 다시 판정해, 중과가 아니게 될 때만 그 판정이 실제로 낸 배제 사유를 「1세대가 아니라고 선택해 적용하지 않은 중과 배제: …」로 적는다. 그래서 (1) 의제 후보가 없는 세대(1세대여도 같은 중과)에는 문장이 없고, (2) 호는 15호·13호만이 아니라 그 양도일·세대의 실제 호(구 6·8호, §155⑤, §167의11①13호 등)가 엔진 문장 그대로 나온다. Q-4 문안 「1세대1주택 의제 배제(15호·13호)를 적용하지 않았다」를 이렇게 「결론을 가를 때만, 실제 호로」 읽어도 Q-4 취지와 맞는가? | 맞는 것으로 진행한다(보고서 MS-43 수정 방향 「15호가 결론을 가를 때에만」과 같다) | P-12-a |
| O-35 | P-12 | Q-4 문장을 결론이 중과로 남은 경우(위기 취득 특례 포함)에만 달고, 한시 유예·다른 배제로 이미 비중과면 달지 않는다. 이 범위로 확정할까? | 확정 | P-12-a |
| O-36 | P-12 | Q-4 설명을 판정 메뉴 narrative에만 붙이고, 양도세 계산기 결과 카드에는 달지 않는다. 이대로 둘까? | 둔다 | P-12-a |
| O-37 | P-03 | (**결정 2026-12-06 — 기본안과 다름**) 재개발 신축주택의 위기 취득 특례(「소득세법」 부칙(2008.12.26.) 제14조①) 「취득한 자산」 판정일을 **준공일(사용승인일, 영 §162①4호)**로 본다 — Q-2와 같은 독법. 적용 갈래: 승계조합원·토지만 출자한 원조합원(질문 범위). (2026-12-06 P-03 개정) 질문 범위 밖이던 주택(기존건물+부수토지)을 출자한 원조합원은 **종전주택 취득일(현행 유지)**을 기본안으로 둔다. (P-03 검토 반영 O3X-L05) 종전 서술 「…결론이 갈리지 않는다」는 철회하고 **O-50으로 질문**한다 — 기본안 근거는 「재건축주택은 기존주택의 연장」 법리(대법원 2009두5527·2008두16261 · 부동산납세과-777, 셋 다 영 §155① 맥락)이고, 반대 논거(영 §162①4호 문언 · 영 §166⑦2호 · O-48과 같은 논리의 12의2 괄호 반대해석)가 있다. 부칙 맥락의 직접 해석은 없어 판정이 뒤집히는 입력에만 확인 필요 W3(준공일 미입력이면 W3′)을 단다(P-03-V20). 메뉴의 블록 모델 입력도 같은 결론이 되게 위기 취득 판정이 기존주택 취득일을 읽는다(P-03 §3.2) | — | — (P-03-c가 구현) |
| O-38 | P-03 | (**결정 2026-12-06 — 기본안과 다름**) 토지만 출자한 원조합원 신축주택의 단기세율(「소득세법」 §104②) 보유기간을 **준공일**부터 센다(엔진이 승계조합원에만 쓰던 준공일 기산을 이 갈래로 넓힌다). 장기보유특별공제는 토지 취득일부터 세는 기존 결정(2026-10-12 · 재산세과-1693)을 유지한다. (2026-12-06 P-03 개정) 조정대상지역·다주택과 무관하게 세액이 바뀌어 새 PR P-03-g(10a)로 뗐다(R-20). 장특과 단기세율이 한 결과에 함께 서는 이유는 `shortTermNote` 한 구절로 말한다. (P-03 검토 반영 O3X-L03·S02) 결정의 「장기보유특별공제는 토지 취득일부터」는 기존 결정 유지라는 뜻으로 읽고 코드는 건드리지 않는다 — 엔진의 실제 장특 기산은 영 §166⑤ 구분(기존건물분 토지 취득일 · 청산금 납부분 관리처분계획 인가일, 1세대 표2는 재산세과-1693 결정대로)이라 화면 문구는 날짜를 단정하지 않고 「이와 따로 §166⑤ 구분대로 셉니다」로 쓴다. 재개발 결과는 지금 `shortTermNote`를 싣지 않아 P-03-g가 결과 전파 한 줄을 함께 넣는다. 상속·이월과세로 받은 토지 출자 갈래는 이 결정 범위 밖이라 O-51로 묻는다 | — | — (P-03-g가 구현) |
| O-39 | P-03 | (**결정 2026-12-06 — 기본안과 다름**) 세대원 건물 출자 통산(#12)을 선언한 토지 출자 원조합원의 12의2(·구 12호) 「법 §95④ 보유기간」은 **세대원 건물 취득일**부터 센다 — 세대가 기존건물과 그 부수토지를 함께 제공한 것으로 보고 괄호를 세대 단위로 적용(§154① 비과세 보유 기산 Q-B1과 같음). 정면 해석례 없음. (2026-12-06 P-03 개정) 준공일로 세면 결론 단계가 갈리는 입력에만 확인 필요 W1을 단다 | — | — (P-03-c가 구현) |
| O-40 | P-05 | (P05-O1) ⑳ A 장특 배제(MS-18)를 시나리오와 무관하게 넓힐 때 **판정 보류 갈래**(명부 없음 · 세대 주택 수 < 1 + 카드 호수 · 원시 플래그로 중과)를 어떻게 할까? 이 입력은 V-9의 400 거절 범위(조특법 제외 선언 변형) 밖이라 지금도 route를 통과한다(계산기 화면은 ⑧이 막고, 직접 API로는 들어오며, 부담부증여 화면은 확인 필요 — P-05-V3). (a) 게이트에 `composition.status !== "undetermined"`를 더해 D-2(2026-11-04)의 「종전 값(장특 적용) 유지」를 지킨다. (b) 이 갈래도 장특을 배제한다 — 일반 경로 L-1과 같아지지만 D-2 범위가 바뀌고 2021.2.17. 이후 양도도 세액이 바뀐다(p05L-01: 341,957,000 → 597,025,000 · 167,360,600 → 422,521,000 · 403,392,000 → 699,600,000 · 199,997,600 → 497,046,000). (c) 입력 모순을 V-9처럼 route 400으로 거절한다 | (a) — 사용자 결정 범위를 넘지 않는다 | P-05-a |
| O-41 | P-05 | (P05-O2) 「1세대 아님」 폼에서 ⑳ 카드에만 넣은 임대 호를 중과 주택 수에 넣을까? Q-4로 이 폼에서도 중과 결론은 유지된다. 지금은 R1이, 수정 뒤에는 R2도 `isOneHousehold`를 요구해 이 호가 빠져 세액이 과소일 수 있다(수치는 P-05-V12로 실측 예정). 1세대가 아니면 ⑳ 의제가 서지 않아 임대주택은 일반 주택이다 | 넣는다(R5 — 시나리오 A·B 모두, R1과 같은 이중 계상 규칙). ⑧ 문장·카드 설명의 1세대 조건도 함께 뺀다. 「넣지 않는다」면 확인 필요 고지 한 줄만 둔다. P-12-a와 같은 축(S-17) | P-05-b |
| O-42 | P-06 | (P-06 검토 S01) N-2 범위: P-06-a의 D-8은 술어가 세대 기준 자산을 고르게 바꾼다. 그러면 토지가 첫 자산인 함께 양도 묶음에서 **2주택** 세대의 결론도 바뀐다 — 지금은 화면에 넣은 나·다목 값이 버려져 중과되는데, 바뀐 뒤에는 유예로 판정된다(총세액 269,907,000 → 154,286,000, mock 세율, P06R-01 (c)). 같은 술어라 MS-04와 한 PR(P-06-a)에 넣을까, 별도 PR로 뗄까? | 한 PR(P-06-a)에 넣는다 | P-06-a |
| O-43 | P-08 | (P-08 열린 질문 2) 양도 주택의 「조특법 감면주택(5호)」 토글은 조특법 §77(공익사업 시행자 양도·수용 감면)과 §98의2 등 주택 자체의 감면을 한 칸으로 받는다. §77은 그 주택을 이번에 팔 때만 성립하므로, D6 전환으로 이 값을 보유 주택에 옮기면 없던 5호가 생겨 세액이 과소해질 수 있다. (a) 계획대로 옮기고 「§77 때문에 켰다면 보유 주택 편집에서 끄세요」 고지만 단다(새 칸 없음 — 옮기지 않으면 §98의2 등 다른 5호가 사라지는 MS-21 세액 과대가 되돌아온다). (b) 토글 안에 「§77 때문인가요」 예/아니오 칸을 새로 두고 「예」면 옮기지 않는다(새 입력 칸 — Q-6의 3종 밖). (c) §77을 별도 칸으로 떼고 계산기 명부 행 칩의 §77 표시도 함께 정리한다 | (a)로 착수하고 (b)·(c)는 별건. O-11 (k)(나)(다)도 그 별건에서 함께 정한다 | P-08-a |
| O-44 | P-11 | (P-11 검토 S01 · D-12) 양도 주택이 1호 저가(지방 기준시가 3억 이하)이고 유효 주택 수가 1 이하인 갈래(Step 3, `one_house_or_less`)에서 설명문 ②③ 근거를 어떻게 둘까? 이 갈래는 1호를 빼면 다주택 세대 유형(§167의3·§167의10·§167의11·§167의4) 어디에도 들지 않는다. (a) 현행대로 §167의3①1호·§167의3을 유지하고 남은 한계로 둔다(SL-11이 현재 동작을 고정). (b) 원시 구성으로 호를 고른다(포승+강남 1채면 §167의10①1호, 포승+입주권이면 §167의11①3호·②). 비조정(Step 4)·Step 4.5 갈래는 이미 4갈래 근거로 고치기로 했다 | (a) | P-11-b |
| O-45 | P-11 | (P-11 검토 S09) 위기 취득 특례를 적는 다른 화면 출력 3곳 — nbl 라벨 `nbl-surcharge-exclusion-label.ts:33`(anchor `nbl-rate-deferral-era.anchor.test.ts:299`가 리터럴을 단언), 겸용 산식 `MixedUseTotalTaxSection.tsx:144`, 판정 메뉴 세율 영향 카드 `SurchargeRateImpactCard.tsx:12`(근거 없음) — 을 별건으로 고칠까? 이번 C37 완료는 판정 메뉴 설명문 ⑤와 계산기 중과 카드로만 한정했다. 그대로 두면 화면마다 「소득세법 부칙(2008.12.26.) 제14조①」과 「부칙 §9270호 §14①」이 섞인다 | 별건으로 등록한다 | — |
| O-46 | P-11 | (P-11 검토 L02) 한시 유예 가목의 시기별 문장·근거를 별건으로 고칠까? 2022.5.10.~2026.2.26. 양도분은 그때 §167의10①12의2 등에 목이 없었고, 기한도 판마다 달랐다(2023.2.28. 판 2024.5.9. · 2024.2.29. 판 2025.5.9. · 2025.2.28. 판 2026.5.9. — KoreanLaw 실독). 설명문 ⑤는 「12의2 가목」·「2026-05-09까지 양도」로 쓴다. 유예라는 결론은 같다. 이번에는 NX-2가 이 문장을 단언하지 않게만 했다 | 별건으로 등록한다(P-11-V12와 함께) | — |
| O-47 | P-12 | (O-P12-1 · P-12 검토 L02) 2023.2.28. 전 양도에서 「1세대 아님」을 고른 경우, 주택 2채의 구 §167의10①5·6호(동거봉양·혼인 합가) 배제는 닫히는데(`merge-deeming.ts:199`), 주택 1 + 조합원입주권·분양권 1의 구 §167의11①6·7호 합가 배제는 닫히지 않는다(`resolveOldMergeRightClause`에 1세대 게이트 없음 — p12l-01 L1·L1′: ON·OFF 모두 구 7호 excluded). 두 호의 문언은 짜임이 같고, §167의11① 본문도 「…1세대가 소유하고 있는 주택」이다(MST 229391). 구 6·7호에도 1세대 게이트를 달아 주택 2채 쪽과 맞출까? 달면 엔진 공용이라 계산기 결론도 「배제 → 중과」로 바뀐다(1세대 OFF·주택1+권리1·합가·2023.2.28. 전 양도) | P-12에서는 고치지 않고 별건으로 등록한다. 달기로 하면 그 PR이 MS-80 주석의 부재 서술(마커 `MHS2612-MS-80`)을 역grep해 함께 고친다 | — (P-12-a를 막지 않음) |
| O-48 | P-03 | (**결정 2026-12-06 — 기본안: 둘 다 준공일(단기세율·위기 취득 판정일 — 12의2만 세대원 건물 취득일)**) (2026-12-06 결정 반영으로 새로 생긴 질문) 세대원 건물 출자 통산(#12)을 선언한 토지 출자 원조합원의 **단기세율(§104②) 보유기간**과 **위기 취득 특례 판정일**도 O-39처럼 세대원 건물 취득일로 볼까? O-38·O-37은 「토지만 출자한 원조합원」을 준공일로 정했고 #12도 본인은 토지만 출자했다. 세대 단위 괄호는 영 §167의3①12의2 문언에만 있고 §104②·부칙 제14조에는 없다. 금액이 크다 — 실측 T1(토지 2013-03-01 · 건물 2010-05-01 · 준공 2024-06-01 · 강남 3주택 · 15억 · 양도 2025-03-04): 준공일 기산이면 단기 70%로 587,125,000원, 건물 취득일로 세면 보유 2년 이상이라 단기세율이 서지 않는다(그 세액은 미실측). 위기 취득 판정일은 건물 취득일이 2009.3.16.~2012.12.31.에 드는 #12 시료에서만 갈린다 | **두 축 모두 준공일**(O-37·O-38 문언 그대로). 그러면 같은 입력에서 12의2는 건물 취득일, 단기세율·위기 취득은 준공일로 기산이 갈린다 — 대비표가 줄마다 다른 날을 보인다(P-03 §3.6) | P-03-c(위기 취득 갈래) · P-03-g(단기세율 갈래) — 답이 기본안과 다를 때만 그 갈래를 바꾼다. 착수는 막지 않는다 |
| O-49 | P-03 | (**결정 2026-12-06 — 기본안: 토지 출자 완공APT 준공일 항상 필수(옛 이력 재계산 차단 감수)**) (2026-12-06 결정 반영으로 새로 생긴 질문) 토지만 출자한 완공APT의 준공일(사용승인일)을 **1세대 여부·양도일과 무관하게 항상 필수**로 넓혀도 될까? O-37(위기 취득)·O-38(단기세율)로 준공일이 모든 양도의 결론에 쓰여, 비워 두면 엔진이 토지 취득일로 세는 침묵 fallback이 된다(자동 안분 fallback 금지). 비용: 준공일 없이 저장된 토지 출자 옛 이력(1세대 아님·한시 유예 창 밖 포함)은 재계산이 ⑧·⑫에서 막힌다 — 모수는 로컬 저장소라 코드로 알 수 없다. 막지 않으려면 빈 준공일을 토지 취득일로 대신해야 하는데 이는 정책 위반이다 | **항상 필수**(P-03 검토안의 「12의2·12호 창 안 또는 1세대일 때만」을 폐기). 막힘 메시지가 넣을 칸을 말한다 | P-03-c 배포 |
| O-50 | P-03 | (**결정 2026-12-06 — 기본안: 주택 출자 원조합원 위기 취득 판정일 = 종전주택 취득일 + 갈리면 확인 필요 W3**) (P-03 검토 반영 O3X-L05로 새로 생긴 질문 — O-37이 묻지 않은 갈래) **주택(기존건물+부수토지)을 출자한 원조합원** 신축주택의 위기 취득 특례(「소득세법」 부칙(2008.12.26.) 제14조① 「2009년 3월 16일부터 2012년 12월 31일까지 취득한 자산」) 판정일을 (a) **종전주택 취득일**로 볼까, (b) 승계·토지 출자처럼 **준공일(사용승인일, 영 §162①4호)**로 볼까? (a) 근거: 「재건축주택은 별개 취득이 아니라 기존주택의 연장」 — 대법원 2009두5527·2008두16261(둘 다 상고기각) · 부동산납세과-777(2014.10.17.). 셋 다 영 §155① 일시적 2주택 「취득한 날」 맥락이다. (b) 근거: 영 §162①4호 「자기가 건설한 건축물」은 문언상 주택 출자 신축주택에도 걸리고, 영 §166⑦2호가 바로 그 원조합원 신축건물의 「준공일(제162조제1항제4호의 규정에 의한 취득일)」을 쓴다. O-48이 「부칙 제14조에는 12의2 같은 기산 괄호가 없다」를 근거로 괄호를 넓히지 않았으므로, 같은 논리면 주택 출자에도 괄호 없는 부칙은 신축주택 취득시기를 따른다는 반대해석이 선다. 부칙 맥락의 직접 해석례는 양쪽 다 없다(국세청·조세심판원 검색 0건 — P-03 §6). 결론이 갈리는 시료: 종전 2010-03-01 · 준공 2024-06-01 · 양도 2026-12-01 · 3주택 — (a) 421,311,000원(위기 취득 배제) / (b) 750,486,000원(`o3x-eng-1` H1 A·F), 종전 2005-03-01 · 준공 2011-06-01 — (a) 750,486,000원 / (b) 421,311,000원(`o3x-eng-5` H2) | **(a) 종전주택 취득일(현행 유지)** + 판정이 뒤집히는 입력에만 확인 필요 W3(준공일 미입력이면 W3′). (b)를 고르면 계산기 `redevSurchargeDates` crisis를 주택 출자에도 주고, 메뉴 위기 취득 leaf의 `originalMemberHouseAcquisitionDate` 갈래를 끄고, 메뉴 모델 1 입력(취득일 = 종전주택 취득일)의 완공일 입력 규약을 새로 정해야 한다(P-03 §3.2) | 착수는 막지 않는다. P-03-c 완료 보고 전 답이면 그 PR에서, 뒤면 W3 상수·leaf 갈래만 바꾸는 후속 |
| O-51 | P-03 | (**결정 2026-12-06 — 기본안: 상속·이월과세 얽힌 토지 출자 신축주택 단기세율 = 피상속인·증여자 취득일(현행, P-03-g가 덮어쓰지 않음)**) (P-03 검토 반영 O3X-L01로 새로 생긴 질문 — O-38이 묻지 않은 갈래) **상속·이월과세로 얽힌 토지 출자 신축주택**의 단기세율(「소득세법」 §104②) 보유기간 기산 — 원조합원 본인이 상속·증여(이월과세 대상)받은 토지를 출자한 경우와, 토지 출자 원조합원의 완공 신축주택을 상속·이월과세 증여로 받은 경우. §104② 단서 1호 「상속받은 자산은 피상속인이 그 자산을 취득한 날」·2호 「제97조의2제1항에 해당하는 자산은 증여자가 그 자산을 취득한 날」(MST 280405 실독)의 「그 자산」을 (a) **입력된 피상속인·증여자 취득일**(지금 엔진 — 토지 취득일 쪽)로 둘까, (b) O-38 독법을 그대로 넣어 **신축주택 취득시기 = 준공일**로 볼까? (b)면 원조합원 본인이 상속받은 토지를 출자한 경우(e2e OL-E2 사실 — 2000년 상속 토지 · 2015 인가)도 신축주택은 본인이 건설한 것이라 준공일이 된다. 이월과세 B 시나리오(이월과세 미적용 — 본문 취득일 = 증여 등기일)에서 완공 뒤 증여를 받았다면 준공일이 증여 등기일보다 앞서 기산이 길어지는 문제도 같은 질문에 걸린다(승계조합원은 지금도 취득원인과 무관하게 준공일 — 함께 본다). 정면 해석례 없음. 이월과세 A는 12의2 축도 증여자 취득일(P-03-V2 현행 유지)이라 (a)가 두 축을 맞춘다. 상속은 12의2 축이 §95④ 본문(상속인 자신의 취득 — 토지 출자면 준공일, Q-2)이고 §104②에는 단서 1호가 따로 있어, 어느 답이든 두 축의 근거 조문이 다르다 | **(a) 현행 유지** — P-03-g 가드가 `carryoverHoldingStartDate`가 있거나 rule `decedent`·`donor`면 준공일로 덮지 않는다(P-03 §3.2a). N7a·N7b·N7c 기대는 답 전까지 「확인 필요」 | 착수는 막지 않는다. P-03-g 완료 보고 전 답이면 그 PR에서 가드만 바꾼다 |

---

## 6. 공통 규칙

### 6.1 마커와 완료 판정

- 처리한 코드와 테스트에 `MHS2612-MS-xx`(두 자리)를 남긴다. 예외는 넷이다. C37은 `MHS2612-C37`, Q-1 전환 보강(P-08-c)은 `MHS2612-Q1`, 형제 결함 N-1(P-06-e)은 `MHS2612-N1`, P-11 자체 발견 결함(P-11-d)은 `MHS2612-P11D`다.
- **MS-78은 하위 마커 셋으로 판정한다**(P-12 검토 S05). CI-11 `MHS2612-MS-78-M18`·SS-5b `-M19`(P-12-b), RV-7 짝 `-M15`(P-12-c). 세 개가 모두 있어야 MS-78 완료다. P-12-b만 머지된 시점은 미완료다.
- **완료 판정은 역grep으로 한다.** ID마다 코드(`lib` · `app` · `components`) 1곳 이상과 테스트(`__tests__` · `e2e`) 1곳 이상이 있어야 한다. **테스트 전용 항목은 code=0을 허용한다**: MS-68(P-03-f) · MS-69(P-05-d) · MS-70(P-09-d) · MS-72(P-02-a의 anchor) · MS-78(위 하위 마커) — 의미 없는 코드 주석을 만들지 않는다(P-05 §11). **MS-74는 테스트만 더하는 항목이라 code=0을 허용한다**(P-12 §3 「테스트만 더한다」). **MS-65는 컴파일 시점 `satisfies` 가드라 test=0을 허용한다**(P-12 §5 「vitest로는 단언하지 않는다」 — 뮤테이션은 tsc로 확인) — 코드 마커 1곳은 있어야 한다. **MS-79는 삭제 항목이라 test=0을 허용한다**(P-09 §5 「MS-79는 anchor를 두지 않는다 — 삭제 증명(grep 0건·tsc·vitest)이 확인」) — 코드 마커 1곳은 있어야 한다. **MS-80은 타입 주석만 고치는 항목이라 test=0을 허용한다**(P-12 §MS-80 「주석만 고친다(코드 변경 없음)」 — WP-N 마감 역grep에서 확인) — 코드 마커 1곳은 있어야 한다. 의미 없는 테스트 마커를 만들지 않는다. MS-61은 P-07-c가 정적 테스트 `__tests__/lib/mhs2612-ms61-stale-comment.test.ts`(마커 `MHS2612-MS-61`)를 두므로 예외가 아니다(교차 검토 정정 — 1차의 「MS-61 test=0 예외」는 지웠다). 번호 접두가 겹치지 않게(예: MS-01과 MS-010) 숫자 뒤 경계를 둔다.

```bash
cd <작업 워크트리>
for i in $(seq -w 1 80); do
  c=$(grep -rlE "MHS2612-MS-$i([^0-9]|$)" lib app components 2>/dev/null | wc -l | tr -d ' ')
  t=$(grep -rlE "MHS2612-MS-$i([^0-9]|$)" __tests__ e2e 2>/dev/null | wc -l | tr -d ' ')
  echo "MS-$i code=$c test=$t"
done | awk '$2=="code=0" || $3=="test=0"' | grep -vE "^MS-(68|69|70|72|74|78) code=0 test=[1-9]|^MS-(65|79|80) code=[1-9] test=0"
for m in C37 Q1 N1 P11D; do
  c=$(grep -rlE "MHS2612-$m([^0-9A-Z]|$)" lib app components 2>/dev/null | wc -l | tr -d ' ')
  t=$(grep -rlE "MHS2612-$m([^0-9A-Z]|$)" __tests__ e2e 2>/dev/null | wc -l | tr -d ' ')
  echo "$m code=$c test=$t"
done | awk '$2=="code=0" || $3=="test=0"'   # N1은 P-06-e(조건부)를 했을 때만 본다
for k in M15 M18 M19; do grep -rqE "MHS2612-MS-78-$k([^0-9]|$)" __tests__ || echo "MS-78-$k 없음"; done
```

- 출력이 비어야 끝난다(N1 줄은 P-06-e를 하지 않았으면 무시). 「배치했다」와 「처리했다」는 다르다. 묶음 §3의 지점마다 실제로 고쳐졌는지 역grep으로 대조한다(메모리 「배치했다 ≠ 처리했다」).

### 6.2 테스트 명령

- 반복 검증은 그 PR의 파일만 돌린다: `npx vitest run <묶음 §11의 파일들>`. **전체 `npm test` 반복 금지.**
- 세목 회귀(엔진을 바꾸는 PR): `npm run test:transfer`.
- `__tests__/lib`를 반드시 포함한다. api·calc·components만 돌리면 lib 반전을 놓친다(메모리 교훈). 법령 상수·manifest를 바꾸는 PR은 다음을 돌린다.
  - `npx vitest run __tests__/lib/legal-verification-coverage-complete.test.ts __tests__/lib/legal-verification-unverifiable.test.ts`
  - `npm run verify:legal`(`.env.local`의 `KOREAN_LAW_OC` 필요). verify:legal 실패는 개정 신호로 본다(메모리).
- 타입은 `npx tsc --noEmit` 0건이어야 한다. 힙이 부족하면 `NODE_OPTIONS=--max-old-space-size=8192`.
- 새 칸·와이어 필드 PR(P-02-b · P-03-a · P-03-b · P-03-e · P-04-b · P-07-d · P-07-f · P-09-b)은 14지점 자가 점검(⑫⑬⑭ grep)을 하고 `ui-engine-sync-checker`를 돌린다. 3중 패턴(UI fallback = ④ = ⑧)을 확인하고, useEffect → store 미러링을 쓰지 않는다.
- Pre-Do anchor를 먼저 쓰고 현재 코드에서 실패하는지 확인한 뒤 고친다. 공유 단언을 뒤집을 때는 형제 안전망을 보존한다(메모리 ★).
- 브라우저 수동 확인은 Playwright로 한다(폼 → 판정·계산 → 결과, Network 탭 request body에 새 필드). 하지 못하면 완료 보고에 「미수행」이라고 적는다.

### 6.3 코드 규칙(묶음 공통)

- 금액은 정수(원)로 다룬다. `applyRate()`·`safeMultiply()`를 쓰고 `Math.round()`를 쓰지 않는다. 날짜는 `lib/api/date-coerce`·`lib/tax-engine/utc-date`로 다루고, 신규 코드에서 `new Date(x)`를 직접 부르지 않는다.
- 법령 조문은 `lib/tax-engine/legal-codes/` 상수로 쓰고 `lib/legal-verification/manifest/additions-{세목}.ts`에 등록한다. 상수 문자열에 「(법률 제N호…)」를 쓰지 않는다(날짜·부칙 표기).
- 「모름」은 혜택 불성립 + 확인 필요다. 자동 안분 fallback을 쓰지 않는다.
- UI는 ToggleCard·RadioCardGroup·ToneCard, 라벨 정본 클래스, hint 150자 이하를 지킨다. placeholder에 숫자 예시를 쓰지 않는다.
- 신규 import는 한 줄에 named 하나만 쓴다(lint-staged `eslint --fix` 함정).
- 문구에 「납세자 유리/불리」를 쓰지 않는다. 「세액 과대/과소」, 「중과 → 비중과로 뒤집힘」으로 쓴다.
- 파일 크기는 800 트리거, ≤700 착지다(§3.1).
- (2026-12-06 문서 PR 시점 추가) 리뷰·계획 기준 `3a1b20888` 뒤 master에 함께 양도 자산 키 커버리지 런타임 가드가 들어왔다(`7d296b9d9`, `__tests__/api/transfer.route.companion-key-coverage.test.ts`). 새 입력 칸(MS-15·MS-23·MS-05)이나 다른 필드를 ⑫ `companionAssetSchema`에 더하는 PR은 그 키를 이 가드의 「⑭ 매핑 · 값이 있으면 400 · 근거 있는 무효과」 중 하나로 분류해야 한다. 같은 기간 계획 대상 파일 4개(`lib/legal-verification/coverage.ts`·`coverage-collect.ts`·`lib/stores/calc-wizard-asset-factory.ts`·`calc-wizard-store.ts`)가 다른 축 변경으로 바뀌었으므로, 각 PR은 착수 시 최신 master에서 file:line을 다시 확인한다(§0.4).

### 6.4 작업 공간·CI·머지 (CLAUDE.md · 메모리)

- 새 작업은 워크트리에서 먼저 한다. 새 워크트리에는 husky 훅이 없으므로 생성 줄에 `npx husky`를 둔다(인자 없이). push 로그에 훅 출력이 없으면 「통과」라고 하지 않는다.
- 워크트리에서 E2E를 돌렸다면 push 전에 `.next`를 지운다(`.next/dev/types`가 tsc를 OOM시킨다).
- push 전 load<25 게이트는 명령 안에서 건다. `uptime` 출력만 보는 것으로는 부족하다.
- 머지는 `git push -u origin <branch> && gh pr create --fill --base master` 뒤에 한다. `statusCheckRollup` conclusion이 전건 `SUCCESS`(범위 판정으로 생략된 job은 `SKIPPED`, 단 `typecheck + lint`는 반드시 `SUCCESS`)이고 `headRefOid`가 일치해야 한다. 그 뒤 `gh pr merge <n> --merge --delete-branch`. **`--auto` 금지, `ship.sh` 즉시 머지 금지.** `gh pr checks --watch`의 exit code로 판정하지 않는다.
- PR 체크가 0건이면 master 충돌(CI 미트리거)을 먼저 의심한다.
- 커밋·PR은 한국어로 쓰고, 본문에 처리한 MS ID·마커 역grep 결과·착지 `wc -l`(§3.1 대상 파일)·브라우저 확인 여부를 적는다.

---

## 7. 묶음별 상세

P-01 … P-12 절은 아래에 이어진다.

| 절 | 제목 | 항목 | PR |
|---|---|---|---|
| P-01 | 판정 범위·메뉴 전용 사실(잔금 전 멸실·비거주자·계산기 넘기기 안내) | MS-01 · MS-17 · MS-25 · MS-42 · MS-49 | P-01-a · b · c |
| P-02 | 혼인 배우자 차감 — 「소득세법 시행령」 §167의3⑨·§167의4⑤ | MS-14 · MS-13 · MS-15 · MS-55 · MS-40 · MS-36 · MS-72 | P-02-a · b · c |
| P-03 | 12의2·구 12호 「법 §95④ 보유기간」 기산점 | MS-02 · MS-16 · MS-24 · MS-20 · MS-68 | P-03-a ~ g(g는 2026-12-06 O-38) |
| P-04 | 구 호·연혁 게이트(구 §167의11①6·7호 · 구 §167의10①5호 · §155④3호 시행일) | MS-09 · MS-10 · MS-11 | P-04-a · b |
| P-05 | 중과 주택 집합 조립(STEP 0.5) — §155⑳ 카드 임대 호 · 0061 carveout · ⑳ A 장특 · parity | MS-12 · MS-03 · MS-19 · MS-18 · MS-45 · MS-69 | P-05-a ~ f(e는 조건부) |
| P-06 | 주택+조합원입주권·분양권 세대 | MS-04 · MS-39 · MS-41 · MS-67 | P-06-a ~ e |
| P-07 | 양도 주택 입력 칸과 ⑧⑫ 정합 | MS-05 · MS-06 · MS-07 · MS-08 · MS-23 · MS-56 · MS-57 · MS-58 · MS-59 · MS-60 · MS-61 | P-07-a ~ f |
| P-08 | 주택 전환(D6) 대응표 + Q-1 착수 전 확인 | MS-21 · MS-22 · MS-37 · MS-50 · MS-71 · MS-77 | P-08-a ~ e |
| P-09 | 세부담 시뮬레이션·세율 영향 카드 | MS-26 · MS-27 · MS-28 · MS-44 · MS-70 · MS-79 | P-09-a ~ d |
| P-10 | 표 ⑤ 간이 판정·민감도(S1~S6)·표와 결론 카드 표시 | MS-29 · MS-30 · MS-31 · MS-32 · MS-33 · MS-34 · MS-35 · MS-46 · MS-47 · MS-48 · MS-73 · MS-75 · MS-76 | P-10-a · b |
| P-11 | 설명문·근거 인용 문구 | MS-38 · MS-51 · MS-52 · MS-53 · MS-54 · C37 · P-11-d(자체 발견 · `MHS2612-P11D`) | P-11-a1 · a2 · b · c · d |
| P-12 | 화면 흐름·UI 규칙·안전망·「1세대 아님」 설명 | MS-62 · MS-63 · MS-64 · MS-65 · MS-66 · MS-74 · MS-78 · MS-43 · MS-80 | P-12-a · b · c |

각 절 안의 PR 분할(§11)과 선행 조건이 이 머리 부분 §2와 다르면 **§2가 우선한다**(§2.2 R-1~R-20). 교차 검토에서 묶음 절을 직접 고친 곳에는 「교차 검토」 표시를 남겼다.
