# 사전증여 영리법인 — §3의2② 면제 → §28 증여세액공제 재분류 계획서

> 2026-11-30 · 브랜치 `fix/inheritance-corporate-prior-gift-section28`
> 선행: `inheritance-corporate-bequest-exemption.plan.md` §10 별건 · 부표 5 계획서 `inheritance-besshi-9-buppyo-5-corporate-exemption.plan.md` §0-3 시나리오 A/B(미결) 종결
> 사용자 결정(2026-11-30): **§28로 재분류**(권고안)

## 1. 근거 (KoreanLaw MCP 2026-11-30)

| 근거 | 내용 |
|---|---|
| 상증법 §3의2② | 「특별연고자 또는 수유자가 영리법인인 경우」만 지분상당액 납부의무. 사전증여 수증 영리법인은 문언에 없다 |
| 상증법 §28① | 「제13조에 따라 상속재산에 가산한 증여재산에 대한 증여세액(증여 당시 증여세산출세액)은 상속세산출세액에서 공제」. 단서: 제척기간 만료로 증여세 미부과·**상속세 과세가액 5억원 이하**면 공제하지 않는다 |
| 상증법 §28② 전단 | 한도 = 상속세산출세액 × (가산한 증여재산 과세표준 ÷ 상속세 과세표준). 후단(각자 한도)은 수증자가 상속인·수유자일 때만 |
| 상속증여세과-544 (2013.9.3.) | 상속개시 전 5년 이내 영리법인 증여재산을 가산하면 §28에 따라 **증여세 산출세액 상당액**을 상속세 산출세액에서 공제 |
| 재산세과-7 (2011.1.5.) | 같은 취지 · 갑설(개인 증여세율로 계산한 산출세액) 채택, 을설(법인세액) 기각 |
| 서면4팀-662 (2005.4.29.) | 같은 취지 |
| 별지 9호 작성방법 14 (2026.3.20.) | 「면제세액」 = 「그 영리법인이 **유증받은** 가액에 대하여 면제받은 상속세액」 — 사전증여분은 면제 블록 대상이 아니다 |

→ 부표 5 계획서 §0-3 **시나리오 B 확정**: 사전증여 영리법인 금액은 §28 증여세액공제다. 금액 산식(Min(증여세 산출세액 상당액, §28② 전단 한도))은 현행과 같다.

## 2. 현행 결함 (master b3413d519 실측)

| # | 위치 | 현상 |
|---|---|---|
| D-1 | `inheritance-corporate-exemption-step.ts` `computeCorporateExemptionStep` | 사전증여 영리법인을 `perCorporateBreakdown`(부표 5)에 넣고 주주 ⑪ 지분상당액을 계산한다 — 교재 1866 주주 가정 시 자녀1 48,000,000 · 손자 16,000,000(ANCHOR-F5-1). 법적 근거 없음 |
| D-2 | `CorporateExemptionSection.tsx` | 위 ⑪을 「면제분 납부세액 합계」로 표시. 신고서 ㊳에는 유증분만 들어가(`bequestCorporateExemptedPayable`) 납부액 합산은 없다 |
| D-3 | 같은 step | §28① 단서(과세가액 5억 이하 공제 배제) 미적용. 자연인 §28(`calcGiftTaxCredit`)은 적용 중 |
| D-4 | 표시 라벨·주석 | 사전증여분을 「§3의2② 영리법인 면제」로 표기(엔진 breakdown·결과 카드·배부표 행 라벨·lib/calc 주석 다수) |

별지 9호 재현은 이미 사전증여분을 ㉙ §28로 분류(`filing-form-9-data.ts` b29 = row-10c + row-12c) — 변경 없음.

## 3. 수치 영향 (실측)

- 과세가액 > 5억: 금액 산식 동일 → 결정세액 변동 0. 교재 1866 ⑩ 150,000,000 유지.
- 과세가액 ≤ 5억: §24 단서(3호는 과세가액 5억 초과 시만)로 일괄공제가 그대로 들어가 보통 과세표준 0 → 영향 없음(probe A 4.95억·B 3.45억 모두 결정세액 0).
- 결정세액이 바뀌는 조합: 과세가액 ≤ 5억 + §24 1호·2호 차감(상속인 외 유증·상속포기)으로 과세표준 > 0 + 사전증여 영리법인 → 종전 공제, 수정 후 0. anchor로 실측해 고정(P-3).

## 4. 설계

- **E-1** `computeCorporateExemptionStep`: 사전증여 영리법인은 `perCorporateBreakdown`을 만들지 않는다(부표 5·⑪ 없음). 법인별 금액은 배부표 열(⑩c)용으로 `priorGiftCreditByCorporate`에 둔다. 금액·한도 산식 유지.
- **E-2** §28① 단서: 과세가액 ≤ 5억이면 사전증여 영리법인 공제 0 + breakdown에 배제 사유. 기준값은 `calcGiftTaxCredit`과 같은 `TAX_CREDIT.GIFT_TAX_CREDIT_EXCLUSION_THRESHOLD`.
- **E-3** breakdown·lawRef: `INH.TAXPAYER`(§3의2) → `TAX_CREDIT.GIFT_TAX_CREDIT`(§28). 라벨 「영리법인 사전증여 증여세액공제 — 증여세 산출세액 상당액과 §28② 한도 중 작은 금액」.
- **E-4** `CorporateExemptionResult.amount`는 그대로 합계(사전증여 §28분 + 유증 §3의2②분)로 두어 §69 기준·결정세액·배부 경로를 바꾸지 않는다. 사전증여분만 `priorGiftCreditAmount`로 구분 노출.
- **E-5** `mergeCorporateBequestExemption`: 부표 5는 유증분만(④ = 유증 재산가액, ⑤ = 유증 면제세액). 사전증여분과 합산하지 않는다 — 종전 Q-3(분리 계산 후 합산)의 「합산」 부분을 이 근거로 대체.
- **U-1** `CorporateExemptionSection`: 사전증여 §28분은 「증여세액공제(§28) — 영리법인 사전증여」 줄로 따로 표시. 「§3의2② 면제」 제목·부표 5·면제분 납부세액은 유증분이 있을 때만.
- **U-2** 배부표 `row-10c` 라벨·주석(§3의2② → §28)·법인별 금액 출처 `priorGiftCreditByCorporate`.
- **L-1** lib/calc 사전증여 영리법인 경로 주석·검증 문구의 「§3의2②」 인용 정정(사용자에게 보이는 문구 우선, 손댄 파일의 주석).

## 5. 케이스 매트릭스 (anchor)

| # | 케이스 | 기대 |
|---|---|---|
| P-1 | 교재 1866 ⑩(사전증여 7억 · 증여세 상당 150M) | 공제 150,000,000 · 결정세액 불변 · `perCorporateBreakdown` 없음 |
| P-2 | P-1 + 주주(상속인 60%·손자 20%) | ⑪ 없음 · 면제분 납부세액 0 |
| P-3 | 과세가액 ≤ 5억 + 상속인 외 유증으로 과세표준 > 0 + 사전증여 영리법인 | 공제 0 + 배제 breakdown (수정 전 > 0 — Pre-Do anchor) |
| P-4 | 같은 영리법인 유증 + 사전증여 | 부표 5 ④ = 유증분만 · ⑤ = 유증 면제만 · 사전증여분은 §28 줄 |
| P-5 | 유증만(C-1 교재) | 종전과 동일(⑤ 89,000,000 · ⑪ 15,600,000/11,700,000) |

## 6. 검증 레지스터

| ID | 확인 | 상태 |
|---|---|---|
| V-1 | 법인별 금액(⑩c 배부표 열)이 `priorGiftCreditByCorporate`로 같은 값 | Do |
| V-2 | 기존 상속세 anchor 수치 변동 0(P-3 조합 제외) | Do |
| V-3 | 화면 경로(사전증여 영리법인 + 주주 입력) 결과 카드에 ⑪·부표 5 미표시 | Playwright |

## 7. 범위 밖

- 별지 9호 2026.3.20. 번호 재정렬(별건).
- 국세청 재재산-171(2004)·서일46014-11644(2003): 영리법인 면제세액에 가산세 포함 — 개정 전 §3① 단서 시절. 현행 엔진 대조는 별건.

## 8. 구현 결과 (2026-11-30)

| 영역 | 변경 |
|---|---|
| 엔진 | `computeCorporateExemptionStep` — §28① 단서(과세가액 ≤ 5억 → 공제 0 + breakdown 「① 단서」) · 주주 없이 법인별 금액만 계산(`priorGiftCreditByCorporate`) · `perCorporateBreakdown` 미생성 · `heirs` 인자 제거·`taxableEstateValue` 추가 |
| 엔진 | `calcCorporateExemption` breakdown 라벨·lawRef → §28(헤더 주석 근거 교체). 모듈 자체의 주주 ⑪ 산식(`distributePerCorporate`)은 직접 호출 시에만 쓰인다(ANCHOR-F5 공식 테스트) — 엔진 경로는 빈 주주 |
| 엔진 | `mergeCorporateBequestExemption` — 부표 5 = 유증분만(④ 유증 재산가액·⑤ 유증 면제) · 결과에 `priorGiftCredit*` 보존 |
| 타입 | `CorporateExemptionResult.priorGiftCreditAmount?` · `priorGiftCreditByCorporate?` |
| 배부표 | `row-10c` 합계·법인별 = §28 필드 |
| 화면 | 결과 요약 행 2개(「영리법인 사전증여 증여세액공제 (§28)」·「영리법인 면제 (§3의2②)」) · 섹션 제목·배지·부제 분기 · 사전증여 관련 문구 12곳 §3의2② → §28 |

검증:
- Pre-Do anchor `corporate-prior-gift-section28.test.ts` P-1·P-1b·P-2·P-3 — 수정 전 4건 실패(P-3 종전 공제 30,000,000 > 산출세액 10,000,000) → 통과.
- 반전한 기존 단언 2건: C-6(부표 5 ④ 8억 → 5억, ⑤ = 유증분만 · 합계 금액 단언 유지) · CORP-10C-1(출처 `perCorporateBreakdown` → `priorGiftCreditByCorporate`, 법인별 값·합계 단언 추가).
- 회귀 `__tests__/{tax-engine/inheritance,calc,lib,components,api}` 3,096파일 통과 — 교재 1866(150,000,000)·comprehensive-case 수치 불변. tsc 0 · lint 0.
- E2E: CE-1·CE-2(사전증여 영리법인 화면 — §28 행·부표 5 미렌더로 갱신) · BQ-1·BQ-2 · CG-1 · CH-1·CH-2 통과(로컬).


## 후속 — §28① 단서 전단(증여세 부과제척기간 만료)을 영리법인 행에도 적용 (2026-12-13)

- 종전: 영리법인 행은 §28① 단서 후단(과세가액 5억 이하)만 걸렸고 전단(제척기간 만료, `PriorGift.giftTaxTimeBarred`)은 화면 토글을 숨기고 엔진도 거르지 않았다(`giftTaxTimeBarred: true`여도 공제 동일 — 2026-12-12 실측: 공제 40,000,000 · 결정세액 502,460,000 불변).
- 결정(사용자, 2026-12-13): 영리법인에도 적용. 근거 — 집행기준 28-0-2 ②는 「사전증여재산」 전체에 대한 문장이고 영리법인 제외 서술이 없다. 국기법 §26의2④⑤ 부과제척기간이 영리법인 증여에 어떻게 닿는지(영리법인은 증여세 비과세 — 부과 자체가 없다)는 별도 서술을 찾지 못해 **확인 필요**.
- 변경: `computeCorporateExemptionStep`이 `filterCreditableGifts`로 공제 합계(⑩a 합)·한도 분자(⑩b)·법인별 입력에서 만료 회차를 뺀다. §13 가산(`corporateGiftTaxBase` — 간접배부 분모·분자)은 그대로(자연인 행과 같다). 배부표 영리법인 행에 `priorGiftTimeBarredTax`·`priorGiftTimeBarredTaxBase` echo(⑩a는 서식 칸대로 만료분 포함). 행 편집기 토글을 영리법인 행에도 노출, 요약 「영리법인 증여세 산출세액 상당액 합계 (§28)」는 만료 회차 제외.
- 테스트: `corporate-prior-gift-time-barred.anchor.test.ts`(6건 — 엔진 변경 각각 원복 시 4건·2건 실패) · `prior-gift-corporate-time-barred-toggle.test.tsx` · `gift-credit-28-1-proviso-cards.anchor.test.tsx` 영리법인 케이스 2건.

## 후속 — 과세표준 0원일 때 간접배부 분자·분모가 음수로 표시되던 문제 (2026-12-13)

- **실측(수정 전)**: 상속재산 1억 + 영리법인 사전증여 3억 → 과세가액 3.95억 ≤ 5억이라 §24 단서로 가산 증여재산이 종합한도에서 빠지고, 상속공제 3.95억이 과세가액 전부를 덮어 과세표준 0원. 이때 간접배부 분자 = 0 − 300,000,000 = −300,000,000, 산출세액상당액 분모 −300,000,000, 상속인 자연인 행의 간접배부·과세표준상당액도 −300,000,000으로 표시됐다(세액은 0원). 5억 이하 공제 배제 자체가 원인이 아니라 「과세표준 0원 + 과세표준보다 큰 가산 증여 과세표준」이 원인이다.
- **수정**: `inheritance-allocation.ts` — 과세표준이 0이면 분자·분모를 0으로 둔다(배부할 과세표준·세액이 없다). 과세표준이 양수인데 분자가 음수인 경우(창업자금 특례 등)는 사용자 결정(「배분 계산은 바꾸지 않음」 + `negative-indirect-note` 고지, `special-prior-gift-24-3-exclusion.anchor.test.ts`)대로 그대로 둔다.
- **테스트**: `allocation-zero-tax-base-no-negative.anchor.test.ts` 6건(뮤테이션 4건 실패 확인). 상속세 전체 회귀 4,869건 통과.
- 확인 필요: 과세표준 0원일 때 영 §3의2 분자·분모를 0으로 보는 직접 근거는 없다 — 배부 대상 과세표준이 0원이라는 결과에 맞춘 표시 보정이다(세액 영향 없음).
