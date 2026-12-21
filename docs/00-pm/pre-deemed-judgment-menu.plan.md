# 판정 메뉴 — 의제취득일(1985.1.1.) 전 취득 주택의 취득일·거주기간 정규화 (계획서 v1.1)

- 작성: 2026-12-22 · 기준 master `5c28ac131` + 브랜치 `docs/pre-deemed-residence-start`(계산기 안 B — PR 대기)
- 선행: `docs/00-pm/pre-deemed-residence-start.plan.md` Q-2 — 「판정 메뉴는 별건」으로 남긴 것을 연다.
- 상태: **Q-1 = 안 A 사용자 결정(2026-12-22) · 구현 완료 §9** · Q-2(상속·증여)는 별건 유지

## 1. 현상 (throwaway probe 실측 — 2026-12-22)

시료: 교재 「강남구 양코아파트 A동」과 같은 사실 — 매매 · 취득 1983-06-15 · 거주 1983-06-15~2026-02-19 · 양도 2026-02-19.

| # | 경로 | 실측 |
|---|---|---|
| P1 | 판정 메뉴 폼 → `validateAllSteps` | 거주 구간 오류 **0건**(취득일 칸이 1983-06-15 그대로라 입주일 = 취득일) |
| P1 | 판정 메뉴 폼 → `buildOneHouseExemptionApiBody` | `acquisitionDate` **1983-06-15** · `residencePeriodMonths` **512** |
| P2 | 판정 → 계산기 넘기기(`toTransferFormPatch`) → 계산기 폼 | 자산 `acquisitionDate` **1983-06-15** · `preDeemedOriginalAcquisitionDate` **""** |
| P2 | 그 계산기 폼 → `collectStepIssues` 0~3단계 | 오류 **0건** |
| P2 | 그 계산기 폼 → `buildTransferTaxRequestBody` | `acquisitionDate` 1983-06-15 · `residencePeriodMonths` **512** · `preDeemedPurchase` **없음** |

같은 사실을 계산기 화면에 직접 입력하면(선행 계획서 안 B) 취득일 칸 1985-01-01 · 보존 1983-06-15 · 거주 **493개월** · `preDeemedPurchase` 있음이다. **같은 주택을 두 경로가 다르게 싣는다.**

## 2. 원인 (코드 정독)

| 층 | 위치 | 동작 |
|---|---|---|
| 판정 메뉴 취득일 칸 | `app/calc/one-house-exemption/steps/Step3.tsx:353-357` | 일반 `DateInput` — 계산기 `CompanionAcqDateSection.tsx:86-95`의 blur 의제취득 클램프가 없다 |
| 판정 메뉴 ⑧ 거주 구간 | `lib/calc/one-house-exemption-validate-step3.ts:147-150` | 기준일 = 칸 값(1983) |
| 판정 메뉴 ④ 거주 개월 | `lib/calc/one-house-exemption-api.ts:92-99` → `clampResidenceToHousingPeriod` | 술어 `preDeemedResidenceStart`가 「칸 = 1985-01-01 + 보존 날짜」만 알아본다 → 칸이 1983이면 자르지 않는다 |
| 넘기기 | `lib/calc/one-house-judgment-handoff.ts:140-142` | `assets`를 그대로 복사 — 계산기 표현(1985-01-01 + 보존)으로 바꾸지 않는다 |
| 계산기 | `CompanionAcqDateSection.tsx:86-95` | 클램프는 **blur 때만** 돈다 — 넘겨받은 값은 그대로 남는다 |
| 엔진 장특 기산일 | `lib/tax-engine/transfer-tax-lthd-start.ts:22-24·65` `lthdDeemedFloor` | 1985 전이면 1985-01-01로 올린다 — **장특 보유기간은 두 경로가 같다** |

## 3. 수치 영향 (현재 확인된 것과 확인 필요)

| 축 | 판정 메뉴 / 넘긴 계산기 | 계산기 직접 입력 | 차이가 나는 경우 |
|---|---|---|---|
| 장특 보유기간 | 1985-01-01부터(엔진 하한) | 같음 | 없음 |
| 거주 개월(엔진 입력) | 512 | 493 | 표2 대상 판정(§159의4 「보유기간 중 거주 2년」)·표2 거주 공제율(10년 미만)·§155⑳ 거주주택 2년·§154① 단서 3호 1년 거주가 **1985.1.1. 전 거주로 갈릴 때**. 예: 1983.6.~1985.6. 거주 후 전출 — 512 쪽 24개월, 493 쪽 6개월. 실제 결론이 뒤집히는 시료는 **확인 필요(V-1)** |
| 비과세 거주요건(§154① 괄호) | — | — | 취득 당시 조정대상지역 요건 — 저장소 조정지역 이력의 최초 지정일이 2017-08-03(`regulated-areas-data.ts`)이라 1985 전 취득에는 닿지 않는다 |
| 취득가액(§176의2④) | 넘긴 계산기에서 「의제취득일 전 매수」 카드가 **안 뜬다**(`isPreDeemedPurchaseAsset`이 칸 = 1985-01-01을 요구) | 카드가 뜬다 | 취득 실가를 아는 납세자가 ②(실가 + 생산자물가상승분)를 견줄 길이 없다. 또 취득시 기준시가를 **1983년 값**으로 넣도록 유도될 수 있다(취득일 칸이 1983) — 교재 사례에서 1983년 값 61,300,000 vs 1984년 값 57,000,000이면 환산취득가액이 달라진다. 화면 유도 여부는 **확인 필요(V-2)** |

## 4. 법령 근거

선행 계획서 §3과 같다(부칙 제4803호 제8조 → 법 §95④·영 §154⑤ → 영 §154① 괄호·§159의4). 판정 메뉴만의 새 근거는 없다.
상속·증여 취득도 부칙 제8조 문언(「1984년 12월 31일이전에 취득한 것」)에 걸리지만, 계산기는 상속개시일·증여일을 **사실값으로 두고** 사용처에서 파생한다(`CompanionAcqDateSection.tsx:57-58` 주석). 이 계획은 **매매만** 다룬다 — 상속·증여는 §5 Q-2.

## 5. 결정 필요

### Q-1 — 판정 메뉴에서 1985 전 매매 취득일을 어떻게 다룰까

| 안 | 내용 | 장단점 |
|---|---|---|
| **A ★** | **화면은 실제 날짜 그대로, 경계에서 정규화.** ① 술어 `preDeemedResidenceStart`를 넓혀 「칸 < 1985-01-01인 매매(원인 미지정 포함) 주택」도 의제취득일 자산으로 본다 → 판정 ④ 거주 개월이 같은 클램프 leaf로 493이 된다(호출부 무변경). ② 판정 ⑧ step3 입주일 기준은 실제 날짜 그대로(이미 그렇다). ③ 넘기기(`toTransferFormPatch`)에서 계산기 표현으로 바꾼다: `acquisitionDate` 1985-01-01 + `preDeemedOriginalAcquisitionDate` 원래 날짜 → 계산기 카드·클램프·⑧이 직접 입력과 같아진다. ④ 판정 화면 취득일 칸 아래에 안내 한 줄(「1985.1.1.에 취득한 것으로 봅니다 — 보유·거주기간은 그날부터」) | 판정 메뉴 입력 UI가 바뀌지 않는다. 이미 저장된 판정 이력(칸 1983)도 넘길 때 정규화된다. 대신 술어가 두 표현(계산기 1985+보존 · 판정 원값)을 모두 알아야 한다 |
| B | 판정 메뉴 취득일 칸에도 계산기와 같은 blur 클램프를 단다 | 표현이 하나가 된다. 대신 판정 메뉴는 상속·증여 토글이 취득일 칸 **아래**(`Step3.tsx:371-372`)라, 매매로 클램프한 뒤 상속을 켜면 상속개시일이 1985-01-01로 남는다 — 원인 전환 때 복원 규칙이 추가로 필요하다. 저장된 옛 판정 이력은 여전히 넘기기에서 정규화가 필요하다 |
| C | 고치지 않고 판정 결과에 안내만 | 넘긴 계산기의 카드 누락·거주 512가 남는다 |

추천 이유: A는 화면 입력을 바꾸지 않고, 「넘기기」라는 한 경계에서 계산기 표현으로 맞춘다. B도 옛 이력 때문에 넘기기 정규화가 어차피 필요하다.

### Q-2 — 1985 전 **상속·증여** 취득 주택의 거주기간도 1985.1.1.부터 자를까 (추천: 이번 범위 밖 · 별건)

부칙 제8조 문언은 원인을 가리지 않는다. 그러나 상속은 §154⑧3호(동일세대 상속 전 거주 통산)·§176의2④ 3자 max 등 기존 축이 상속개시일 원값을 읽는다. 자르는 순간 그 축들과 맞물리는지 따로 실측해야 한다(V-3).

## 6. 미검증 항목

| # | 항목 | 방법 | 상태 |
|---|---|---|---|
| V-1 | 512 vs 493 차이로 판정 결론(§155⑳ 거주주택 2년·§154① 단서 3호·표2 대상)이 실제로 뒤집히는 시료 | 판정 route 직접 호출 probe(1983.6.~1985.6. 거주 후 전출 + §155⑳ 시나리오) | 확인 필요 |
| V-2 | 넘긴 계산기 화면이 「취득시 기준시가」 연도를 취득일 칸(1983)으로 잡아 1983년 값을 권하는가 | E2E probe(넘기기 → ③ 취득 섹션 연도 선택 기본값) | 확인 필요 |
| V-3 | 상속·증여 1985 전 취득의 거주 자르기가 §154⑧3호 통산과 맞물리는 방식 | Q-2 별건에서 | 범위 밖 |
| V-4 | 판정 엔진의 비과세 보유기간이 1983 기산인 것이 결론을 바꾸는 경우가 있는가(보유 2년·3년 요건은 1985 전 취득이면 어느 쪽이든 충족 — 문언상 차이 없음으로 보이나 실측 전) | 판정 route probe — 보유기간 표시값 비교 | 확인 필요 |
| V-5 | 넘기기 정규화 후 계산기 「의제취득일 전 매수」 카드가 뜨고 ⑧이 실제 취득일을 요구하지 않는가(보존 날짜가 채워지므로) | E2E | 구현 중 |

## 7. 구현 (안 A 기준)

1. **술어** — `lib/stores/calc-wizard-asset-residence.ts` `preDeemedResidenceStart`에 두 번째 모양 추가: `acquisitionDate < "1985-01-01"`이고 원인이 매매(또는 미지정)이면 `1985-01-01`. 인자 타입에 `acquisitionCause?` 추가.
   → verify: 판정 body `residencePeriodMonths` 493(§1 P1 시료) · 계산기 기존 14건 그대로
   ⚠️ 계산기 ⑧(`transfer-tax-validate-step1.ts`)은 `residenceStart.start === preDeemedResidenceStart(primary)`로 비교 기준을 고른다 — 넓힌 모양(칸 1983)에서는 `residenceStart.start`가 1983이라 이 조건이 거짓이 되어 종전대로 칸 값과 비교한다(그 값이 실제 날짜라 맞다). 구현 때 단위 셀로 고정한다.
2. **넘기기** — `lib/calc/one-house-judgment-handoff.ts` `toTransferFormPatch`의 양도 자산 매핑(`:140-142`)에서 매매 주택 `acquisitionDate < 1985-01-01`이면 `{ acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: 원값 }`. 날짜 상수는 `PRE_DEEMED_RESIDENCE_DATE` 재사용.
   → verify: §1 P2 시료 body `acquisitionDate` 1985-01-01 · `residencePeriodMonths` 493 · `preDeemedPurchase.originalAcquisitionDate` 1983-06-15
3. **판정 화면 안내** — `Step3.tsx` 취득일 `FieldCard` hint에 조건부 한 줄(칸 < 1985-01-01 · 매매).
4. 판정 엔진·Zod·route는 바꾸지 않는다(엔진 input 키 추가 없음 — 개월 값만 바뀐다).

## 8. 테스트

| # | 셀 | 기대 |
|---|---|---|
| 1 | 판정 폼 매매 1983-06-15 · 거주 1983-06-15~2026-02-19 | ④ body 493 · ⑧ 오류 0 |
| 2 | 같은 폼 · 상속 원인 | 512 그대로(Q-2 범위 밖 — 회귀 0) |
| 3 | 판정 폼 매매 2015-07-21 | 종전 값 그대로 |
| 4 | 넘기기 → 계산기 body | 1985-01-01 · 493 · `preDeemedPurchase` 있음 |
| 5 | 넘기기 — 이미 1985-01-01 이후 | 자산 그대로(키 추가 없음) |
| 6 | 계산기 ⑧ — 칸 1983(넘기기 전 옛 저장값) · 입주 1983-06-15 | 통과 · 개월 493 |

- 위치: `__tests__/calc/pre-deemed-judgment-menu.test.ts`(신규).
- E2E: 판정 메뉴 입력 → 「계산기로 넘기기」 → 계산기 「의제취득일 전 매수」 카드 보임 · 요청 `residencePeriodMonths` 493.
- 뮤테이션: 술어 두 번째 모양 제거 → 셀 1 실패 · 넘기기 정규화 제거 → 셀 4 실패.

## 9. 구현 결과 (안 A · 2026-12-22)

| 층 | 위치 | 변경 |
|---|---|---|
| 술어 | `lib/stores/calc-wizard-asset-residence.ts` `preDeemedResidenceStart` | 두 번째 모양 — 칸 < 1985-01-01 · 원인 매매/미지정. 인자에 `acquisitionCause` 추가. `clampResidenceToHousingPeriod` 인자 타입에도 같은 키 |
| 판정 ④ | 무변경 | `judgmentResidence` → 같은 클램프 leaf라 493 |
| 넘기기 | `lib/calc/one-house-judgment-handoff.ts` `preDeemedHandoffAsset` | 주택 양도 · 술어 두 번째 모양이면 `acquisitionDate` 1985-01-01 + `preDeemedOriginalAcquisitionDate` 원값 |
| 판정 화면 | `app/calc/one-house-exemption/steps/Step3.tsx` | 취득일 칸 hint 한 줄(`one-house-acq-deemed-hint`) · `ResidencePeriodSection deemedStartDate`(안내·합계 493) |
| 계산기 | 무변경 | 칸이 실제 날짜인 옛 저장값도 술어 두 번째 모양으로 잘린다(셀 6) |

**검증**
- 단위 `__tests__/calc/pre-deemed-judgment-menu.test.ts` 10건(술어 3 · 판정 ④⑧ 3 · 넘기기 3 · 계산기 옛 저장값 1). 셀 3 기대값은 손계산(127)이 틀려 leaf 계산(126)으로 바꿨다.
- 뮤테이션 2/2 KILLED(술어 두 번째 모양 제거 → 5건 실패 · 넘기기 정규화 제거 → 셀 4 실패).
- 회귀 `__tests__/calc` `__tests__/lib` `__tests__/api` `__tests__/tax-engine/transfer` 2,907 파일 통과.
- E2E `e2e/pre-deemed-judgment-menu.spec.ts`: 판정 화면 입력 → 안내 · 합계 41년 1개월(493) · 판정 요청 493 → 넘기기 → 계산기 취득일 칸 1985 · 「의제취득일 전 매수」 카드 · 실제 취득일 1983. 넘기기 원복 뮤테이션에서 실패 확인.
- V-1·V-2·V-4는 이번에 실측하지 않았다(값을 맞췄으므로 두 경로 차이 자체가 사라졌다 — V-2는 넘기기 후 칸이 1985라 연도 기본값도 계산기 직접 입력과 같다고 보이나 **확인 필요**로 남긴다).
