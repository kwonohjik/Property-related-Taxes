# 상속·증여 취득세 등 부대비용 칸 — 닫힌 경로 열기(2차) 계획서

- 작성: 2026-12-22 · 상태: **v0.2 — Q-1~Q-5 전부 a 확정(2026-12-22 사용자 결정) · V-1·V-4·V-5·V-6 실측 완료 · V-2·V-3·V-7 미확보**
- 선행: PR #4613(1차 · 정상 경로만) — 계획서 [mokdong-share-followups.plan.md](mokdong-share-followups.plan.md) §7
- 검증 깊이: **L3**(경로에 따라 세액·취득가액 분류가 바뀐다) — V-n 전건 해소 + Q-n 결정 후 착수

## 0. 한 줄 요약

1차에서 닫은 6개 경로는 **취득가액을 정하는 곳이 경로마다 다르다**. 엔진 `withIncidentalCost`(§163⑨ 결과에 가산) 하나로는 닿지 않으므로 경로별로 「어디서 더하는가」를 따로 정한다. 법령이 분명하고 고칠 곳이 한 곳인 경로(D-4·D2·부담부증여)를 먼저, 배분 기준이 필요한 경로(D-1·일반건물·겸용)는 결정 뒤, 법령 해석이 열린 경로(D-3)와 상위 설계가 없는 경로(D-2)는 닫힌 채 안내를 고친다.

## 1. 법령 근거 (KoreanLaw MCP 실독 2026-12-22)

| 조문 | 본문 요지 | 부대비용 처리 |
|---|---|---|
| 영 §163①1호 → §89①3호 | 상속·증여 자산 취득가액 = 취득 당시 시가 + 「취득세ㆍ등록면허세 기타 부대비용」 | 가산(1차 근거) |
| 영 §159①1호 | 부담부증여 취득가액 = A × 채무액 / 증여가액 · A = 법 §97①1호 가액 · **양도가액을 기준시가로 산정하면 취득가액도 기준시가** | 실가 A에는 포함 → × B/C · 기준시가 A면 0 |
| 법 §97의2④ | 가업상속공제 자산 취득가액 = ① 피상속인 취득가액(§97①1호 금액) × 적용률 + ② 「상속개시일 현재 해당 자산가액」 × (1 − 적용률) | ①에는 **피상속인**의 부대비용이 이미 포함 · **상속인**이 낸 부대비용을 ②나 합계에 더하는 문언 없음 → V-3 |

## 2. 경로별 실측 (조사 2026-12-22 · 인용은 실제 파일 확인)

### D-1 토지·건물 소유자 분리 (`effectiveSelfOwns ≠ both`)
- 평가액 칸은 **물건 전체 한 칸**. 엔진은 총액(평가액 + 부대비용)을 취득시 기준시가 비율로 토지·건물에 나누고(`lib/tax-engine/transfer-tax-split-acq-price.ts` `splitPair` · 컨텍스트 :578-592) 본인 파트 양도차익만 쓴다(`lib/tax-engine/transfer-tax.ts:293-296` `ownerRawGain`). → 부대비용이 소유 파트 비율만큼 깎인다(V-1 실측 −400,000 등).
- 자본적지출은 소유 파트 칸(`landDirectExpenses`/`buildingDirectExpenses`)에 **안분 없이** 붙는다(`transfer-tax-split-gain.ts:239-242`). 실가 파트라면 부대비용을 그 칸에 넣는 우회와 양도차익이 같다(확인 필요: 파트 환산 모드 §97② 단서 swap · 의제취득일 전 토지 파트).

### D-2 토지 다필지 (`parcelMode && land && parcels.length>0`)
- 다필지 엔진은 `input.acquisitionPrice`(§163⑨ 결과)를 읽지 않고 필지 칸 `parcels[].acquisitionPrice`만 쓴다(`lib/tax-engine/multi-parcel-transfer.ts:404`). 자산 단위 평가액 자체가 다필지 계산에 쓰이지 않는다.
- 필지별 상속 평가액 칸은 없다(`lib/stores/calc-wizard-parcel.ts` `ParcelFormItem`). 필지 「취득가액」 일반 칸 하나.
- **부대비용 이전에 「상속 다필지의 §163⑨ 평가액을 필지별로 받을 것인가」가 미설계** → 이번 범위에서 칸을 열지 않는다(Q-2).

### D-3 가업상속공제 §97의2④
- 의제 취득가액 = ⌊(피상속인 취득가 + 자본적지출) × n/d⌋ + ⌊`fb.inheritanceMarketValue` × (d−n)/d⌋(`lib/tax-engine/family-business-imputed-acquisition.ts:52-65`). 이 값이 `acquisitionOverride`로 STEP 0.45 결과를 덮는다(`transfer-tax-family-business.ts:308-312` → `transfer-tax-acquisition-override.ts:102`). 비교 기준 재귀(§18의2⑩)도 `fb.inheritanceMarketValue` 원값(:317-321).
- §95④ 후단 슬라이스 전제(`fbSlicePremiseHolds`)는 「쓰인 취득가 = tD + tH」를 요구 — override에만 더하면 비례 안분으로 후퇴한다.
- 법령상 상속인 부대비용의 자리가 문언에 없다 → **V-3 해소 전 닫힘 유지**(Q-3).

### D-4 재개발 아파트·원조합원 입주권 × 의제취득일 전 상속
- 원인 한 줄: `lib/tax-engine/inheritance-acquisition-helpers.ts:167-171` `resolveInheritedRedevelopmentAcqPrice`가 ①② 채택일 때 `max(reportedAmount, sec164Amount)` — **breakdown 원값**을 돌려준다(부대비용 없음). 이 값이 `transfer-tax-redevelopment-branch.ts:86-93`에서 `acquisitionPrice`를 다시 덮는다.
- ③ §166③ 채택이면 `null`(:164-166) → 개산공제 경로 그대로(`withIncidentalCost`도 안 더함) — 바꿀 것 없음.
- 의제취득일 이후는 `r.acquisitionPrice`(:173)라 이미 부대비용 포함(1차에서 연 근거).
- 증여는 :87 조건(`acquisitionCause === "inheritance"`)에 걸리지 않아 **이미 반영되고 칸만 닫혀 있을 가능성** → V-1.
- 우회: 「인가 전 필요경비」 칸이면 인가 전 차익이 같다(`redevelopment-split.ts:170-173`) · 자본적지출 칸은 인가 후 분(`transfer-tax-api-redev.ts:131-142`)으로 가서 **세액이 달라질 수 있다**.

### D-5 파트 카드 — §163⑨ 엔진을 타지 않는다
| 하위 | 취득가액을 정하는 곳 | 평가액 칸 |
|---|---|---|
| 일반건물(GB) | ④ `lib/calc/transfer-tax-api-gb-sec163-9.ts` `gbSec1639Acquisition`(단서 구간 §164 max도 ④) → 파트 슬롯 → route `general-building-route-actual.ts:330-344`(C1) · :368-375 | 토지 `publishedValueAtInheritance` · 건물 `gbBuildingInheritedValue` |
| 겸용주택 | 엔진 `transfer-tax-mixed-use-inheritance.ts` :295(주택 공시) · :319(주택 미공시 max) · :354(상가) | 주택분·상가분 평가액(`MixedUseAssetMajorStdPrice.tsx`) |
| D2 건물 상속·증여 + 토지 매매 | ④가 의제를 보내지 않는다(`transfer-tax-api-inheritance.ts:58`) · 건물 파트 칸 `buildingAcquisitionPrice`(단서 구간 max는 `transfer-tax-split-acq-price.ts:424-450`) | 건물 파트 칸 하나 |

- D2는 상속·증여 대상이 **건물 하나** → 배분 문제가 없다. max(§164⑦) 비교 **뒤**에 더해야 하므로 ④에서 칸 값에 미리 더하면 안 된다(비교 대상이 커진다).
- GB C1(토지·건물 모두 상속)·겸용(주택·상가)은 부대비용 배분 기준이 필요 → Q-4.

### 부담부증여 (`transferType === "burdened_gift"`)
- 취득 원인 필드 = **증여자(양도자)가** 상속·증여로 취득한 원인(`burdened-gift-apportionment.ts:12` 주석 등). 부대비용도 증여자가 그때 낸 것.
- A = 부담부증여 카드 실지 칸 값(`burdened-gift-acquisition.ts:197-241`), STEP 0.45 결과가 크면 A를 바꾼 뒤(:227-236) × B/C(:240-241). STEP 0.45는 의제취득일 전·§163⑨ 단서 구간에서만 탄다(`transfer-tax-api-inheritance.ts:63-64`).
- 기준시가 A(`acqStdPriceForced` · :164-176)면 부대비용 0 — 영 §159①1호 괄호와 일치(§1 실독).
- **이중 가산 위험**: 단서 구간은 STEP 0.45 결과에 이미 더해질 수 있다 → 단일 지점 설계 필요(§3 C-3).

## 3. 설계 (권장안 기준 — Q 결정에 따라 바뀜)

### C-1 D-4 재개발 의제취득일 전 (엔진 1곳)
- `resolveInheritedRedevelopmentAcqPrice` :167-171 — ①② 채택이면 `confirmed + (r.incidentalCost?.added ? r.incidentalCost.amount : 0)`. 브랜치 주석(:77-84)의 「항상 같은 값 → no-op」 계약도 되살아난다.
- 술어: `redev_pre_deemed` 닫힘 제거(V-1 결과로 증여도 같이 연다).
- 청산금 수령 갈래(`redevelopment-split.ts:348-368`)는 종전 취득가액을 따로 안분 — anchor로 원 단위 확인.

### C-2 D2 건물 상속·증여 (엔진 필드 1개)
- split 입력에 `buildingIncidentalCost?: number` — `resolveBuildingPartAcquisition`(:424-450)·actual 분기(:260-263)가 정한 건물 취득가액에 **max 뒤** 가산 · splitDetail echo.
- ⑤ 건물 파트 평가액 칸(`LandBuildingSplitSection.tsx:479-541` buildingCause 모드) 아래 칸 · ④ `buildLandPartCausePayload` 옆에서 싣는다.

### C-3 부담부증여 (V-5 실측 후 정정 — 위 「초판 판정 정정」)
- (초판) 증여자 부대비용은 BG 엔진 A에서만 더한다: `burdened-gift-acquisition.ts` 실가 A 확정(:227-236 max) 뒤 `+ incidentalCost` → × B/C. 기준시가 A면 더하지 않고 산식에 이유.
- 이중 가산 차단: BG일 때 ④ `inheritanceIncidentalCostPayload`는 `inheritedAcquisition`에 싣지 않는다(BG 입력에만). V-5 probe로 단서 구간 경로 확인 후 확정.
- 자본적지출은 같은 B/C를 곱하므로 합계 우회와 같다(±1원 · `burdened-gift-acquisition.ts:315-321`) — 분류(취득가액↔필요경비)와 토지·건물 배분 축이 달라진다.

### C-4 D-1 소유자 분리 (Q-1 a 기준)
- 소유 파트에 **전액** 가산: 엔진이 총액에는 더하지 않고(`applyResultToInput`에 부대비용 제외 값) split 단계에서 소유 파트 취득가액에 더한다. echo `incidentalCost.amount`를 `calcSplitAcquisitionPrice` 다음으로 전달.
- Q-1 b(비율 안분 유지)면 엔진 무변경 — 술어에서 닫힘만 풀고 칸 문구를 「물건 전체 기준」으로.

### C-5 일반건물·겸용 (Q-4 결정 후 별도 PR)
- 권장: GB는 **파트별 칸 2개**(토지 부대비용·건물 부대비용) — 취득세는 토지·건물이 각각 과세물건이라 고지서가 파트로 나뉜다(확인 필요: 상속 취득세 고지 실물). route에서 파트 max 뒤 가산.
- 겸용은 평가액이 주택분·상가분 축이라 토지·건물 고지와 축이 다르다 → 배분 기준(V-7) 해소 전 닫힘 유지.

### C-6 D-2·D-3 — 닫힌 채 안내 교체
- D-2: 「필지별 취득가액 칸에 상속개시일 평가액과 취득세 등 부대비용을 합쳐 입력」 안내(V-4로 다필지에서 의제 섹션 평가액이 실제로 무시되는지 먼저 확인 — 무시된다면 그 자체가 별건 결함 후보).
- D-3: 현 안내 유지 + 피상속인 취득가액 칸 hint에 「피상속인이 낸 취득세 등 부대비용 포함(§97①1호)」.

## 4. 미검증 레지스터 V-n

| ID | 항목 | 검증 방법 | 설계 영향 | 상태 |
|---|---|---|---|---|
| V-1 ✅ | D-4 **증여** 의제취득일 전 재개발에서 STEP 0.45 결과(부대비용 포함)가 split까지 가는가 | 임시 probe(엔진 · case44 · 부대비용 1,000,000) | 증여는 **이미 반영**(인가 전 취득가액 300,000,000 → 301,000,000 · 세액 17,686,385 → 17,416,885) · 상속은 카드 301,000,000인데 계산 300,000,000(세액 불변) · ③ 채택은 둘 다 0 ⇒ C-1은 상속만 고치고 칸은 둘 다 연다 | ✅ |
| V-2 | §163⑨ 평가액 + §89①3호 가산을 정면으로 다룬 양도 해석례 | KoreanLaw nts·심판·판례 검색 | 인접 해석만 확보: 소득46011-308(1999.1.25. — 상속받은 **임대용** 부동산의 취득세·등록세는 취득가액 산입 · 사업소득 감가상각 맥락). 양도 정면 해석은 미확보 → 결과 문구는 조문만 인용(1차와 같음) | ⏳ |
| V-3 | §97의2④ 가업상속 자산에서 **상속인** 부대비용 처리 | KoreanLaw nts 「가업상속공제 취득가액」 | 검색 1건(사전-2026-법규재산-0416 · 이월과세 적용 여부 — 부대비용 무관) · 정면 해석 없음 ⇒ Q-3 a(닫힘 유지)의 근거 | ⏳ |
| V-4 ✅ | 다필지 × 상속에서 의제 섹션 평가액이 계산에 쓰이는가 | route probe(`inherit-decedent-date-early-return` PARCEL 시료) | **쓰이지 않는다** — 평가액 3억 → 5억에도 세액 42,950,000 · 부대비용 주입도 불변. ⇒ 화면에 계산과 무관한 평가액 칸이 보인다 — **별건 결함 후보**(이번 범위 밖 · 사용자 보고) | ✅ |
| V-5 ✅ | 부담부증여에서 부대비용이 닿는 경로 | route probe(`bg-163-9-proviso-land-house` 시료 · 채무비율 2/5) | §163⑨ 단서 구간(§164 승·평가액 승 모두)·의제취득일 전 = **이미 × B/C 반영**(차익 −400,000) · 단서 밖 = `inheritedAcquisition`을 싣지 않아 0 ⇒ C-3 수정(아래) | ✅ |
| V-6 ✅ | GB·겸용 route가 `inheritedAcquisition`을 쓰는가 | route probe | GB: 싣지만 **무시**(세액 286,410,000 불변) · 겸용: ④가 싣지 않는다 ⇒ C-5는 파트 전용 필드가 필요(Q-4 a와 일치) | ✅ |
| V-7 | 겸용·GB C1 부대비용 배분의 법정 기준 | KoreanLaw 영 §166⑥·법 §100② | PR-C 범위 밖(Q-4 a면 겸용 닫힘 유지) | ⏳ |

### V 실측이 바꾼 설계 (초판 판정 정정)
- **C-1:** 초판은 「상속·증여 모두 0」이었다. **불완전했다** — 증여는 :87 조건에 걸리지 않아 이미 반영된다. ⇒ 엔진 수정은 상속 분기만, 술어 해제는 둘 다.
- **C-3:** 초판은 「BG 엔진 A에서만 더하고 `inheritedAcquisition`엔 싣지 않는다」였다. 실측상 단서 구간·의제취득일 전은 STEP 0.45 경로로 이미 맞게 반영된다(③ 채택·기준시가 제외도 그 경로가 처리). ⇒ **그 두 경로는 기존 `inheritedAcquisition.incidentalCost`를 그대로 쓰고**, 싣지 않는 단서 밖 경로만 BG 입력 `incidentalCost`로 A(실지 칸 값)에 더한다. 두 경로는 ④에서 배타(`inheritedAcquisition`을 싣는 조건 ↔ 싣지 않는 조건)라 이중 가산이 없다 — anchor IC2-5가 두 경로 모두를 고정.

## 5. 결정 게이트 Q-n (권장 → 첫 번째)

| ID | 질문 | 선택지 | 무엇이 달라지나 |
|---|---|---|---|
| Q-1 ✅ a(2026-12-22 사용자 결정) | D-1 소유자 분리의 부대비용 | **a 소유 파트에 전액**(상속인이 소유 파트분 취득세만 냈다) · b 물건 전체 기준으로 보고 지금처럼 비율 안분 | a: 엔진 split 단계 변경(+40줄 내외) · b: 술어·문구만 |
| Q-2 ✅ a(2026-12-22 사용자 결정) | D-2 다필지 | **a 칸 안 열고 안내 교체**(필지 취득가액 칸에 합쳐 입력) · b 필지별 부대비용 칸 신설 | b는 필지별 §163⑨ 평가액 설계가 먼저라 범위가 커진다 |
| Q-3 ✅ a(2026-12-22 사용자 결정) | D-3 가업상속 | **a V-3 해소 전 닫힘 유지** · b ②항(상속개시일 평가액)에 가산 · c 합계 밖 전액 가산 | b·c는 §95④ 슬라이스 전제(tD+tH)까지 고쳐야 한다 |
| Q-4 ✅ a(2026-12-22 사용자 결정) | 일반건물·겸용 | **a GB 파트별 칸 2개 · 겸용은 V-7 전 닫힘** · b 한 칸 + 평가액 비율 안분(GB·겸용 모두) | a는 칸 2개 · b는 배분 근거 없이 비율을 정하는 셈(V-7) |
| Q-5 ✅ a(2026-12-22 사용자 결정) | PR 나누기 | **a PR-C(C-1 D-4 · C-2 D2 · C-3 BG · C-4 D-1 · C-6 안내) → PR-D(C-5 GB)** · b 경로마다 1 PR | a: PR 2개 · b: 5개(pre-push 고정비) |

## 6. 케이스 매트릭스 · anchor (PR-C 기준)

| # | 경로 | 입력 | 기대 | 지키는 것 |
|---|---|---|---|---|
| IC2-1 | D-4 상속 의제 전 ①② 채택 | 평가액 + 부대비용 1,000,000 | 종전 취득가액 +1,000,000 · 인가 전 차익 −1,000,000 | C-1 |
| IC2-2 | D-4 ③ §166③ 채택 | 같은 부대비용 | 변화 0 · 산식에 「더하지 않음」 | 개산공제 경로 보존 |
| IC2-3 | D-4 청산금 수령 갈래 | 부대비용 있음 | 원 단위 기대값(실측 후 고정) | 안분 절사 |
| IC2-4 | D2 건물 상속 + §164⑦ 단서 | 평가액 < §164 가액 | max(§164) **뒤** +부대비용 | max 순서 |
| IC2-5 | 부담부증여 실가 β 0.5 | 부대비용 1,000,000 | 취득가액 +500,000 · 이중 가산 없음(단서 구간 포함) | C-3 단일 지점 |
| IC2-6 | 부담부증여 기준시가 A | 부대비용 있음 | 0 · 산식에 이유 | 영 §159①1호 괄호 |
| IC2-7 | D-1 토지만 소유(Q-1 a) | 부대비용 1,000,000 | 토지 파트 취득가액 +1,000,000(안분 없음) | C-4 |
| IC2-8 | 술어 | D-2·D-3·겸용·GB | 닫힘 · 새 안내 문구 | 범위 밖 차단 |

- 착수 전 mutation probe: 각 경로 「현재 0 또는 깎임」을 지키는 테스트가 있는지 — 1차 IC-8b가 닫힘만 고정하고 엔진 경로는 안전망 0으로 예상(실측 필요).
- 구현 후: C-1 가산 끔 → IC2-1 · max 순서 뒤집기 → IC2-4 · BG 단일 지점 해제 → IC2-5 · 기준시가 가드 끔 → IC2-6 · 소유 파트 가산 끔 → IC2-7. 각각 그 anchor만 실패해야 한다.

## 7. 14 동기화 지점 (PR-C)

| 지점 | C-1 D-4 | C-2 D2 | C-3 BG | C-4 D-1 |
|---|---|---|---|---|
| ①②③ | 기존 `inheritanceIncidentalCost` 재사용 | 같음 | 같음 | 같음 |
| ④ | 기존 payload(술어 해제) | split payload `buildingIncidentalCost` | BG payload `incidentalCost` · `inheritedAcquisition`엔 안 실음 | 기존 payload(엔진이 처리) |
| ⑤ | 기존 칸 | 건물 파트 칸 아래 | `BurdenedGiftBlock` 실지 칸 아래 | 기존 칸 · 문구 「소유 파트분」 |
| ⑥ | 사이드바 프리뷰 확인 | 건물 파트 합계 | BG 프리뷰 × B/C | 소유 파트 |
| ⑦ | 산식 줄(엔진 echo) | splitDetail 산식 | BG 산식 | split 산식 |
| ⑧ | 변경 없음(0 이상 정수) | 같음 | 같음 | 같음 |
| ⑫⑬⑭ | 없음 | split Zod·route 매핑 | BG Zod·route 매핑 | 없음 |

## 8. 범위 밖

- 상속 다필지의 필지별 §163⑨ 평가액 설계(D-2 상위 설계).
- 겸용 주택·상가 부대비용 배분(V-7 해소 후 별도).
- 함께 양도 안분 `allocatedAcquisitionPrice`가 부대비용을 모르는 문제(1차 §7.4) — 열린 경로는 엔진 값이 덮는다.
