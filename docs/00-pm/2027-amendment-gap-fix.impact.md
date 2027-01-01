# 2027 개정 세법 미반영분 수정 — 부록(영향 지점·anchor 상세)

> 본문: [2027-amendment-gap-fix.plan.md](./2027-amendment-gap-fix.plan.md). 본문과 다르면 **본문이 우선**한다.
> 작성 2027-01-01 · 조사 기준 커밋 `7a8ddd0e4`(줄 번호는 착수할 때 다시 grep한다) · 조사 6건과 반박 검증 3건의 결과를 PR별로 묶었다.
> 코드는 바꾸지 않았다. 「깨질 테스트」의 「실측」은 저장소 사본에 시험 패치를 넣어 실행한 결과다.


## 1번 — 2027년 계산이 이미 틀리는 것(양도 지방소득세·재산세)

### A-1 · 지특법 §167의2 효력 연장(2029.12.31.) — 2027~2029년 양도분의 지방소득세에서 국세 감면액 10%를 다시 뺀다

`local-income-1` · 크기 M

**법령** — 지방세특례제한법 §167의2①(MST 294285, 본문 불변): 국세 공제·감면 최종금액의 100분의 10을 개인지방소득세에서 공제·감면한다. 효력은 법률 제12955호 부칙 §2가 정한다. 2015.1.1. 시행본(MST 166370)에서 부칙 §2가 「제167조의2의 개정규정은 2016년 12월 31일까지 적용한다」임을 실독했다. 그 뒤 제14477·16865·17771·18656·19862호로 이어졌고, 제22178호(2026.12.31. 공포) 개정문이 「제2조 중 "2026년 12월 31일"을 "2029년 12월 31일"로 한다」로 고쳤다(law.go.kr 개정문 lsiSeq=294285 확인). 제22178호 부칙 §1에 이 개정의 별도 시행일이 없어 2027.1.1. 시행이다. 종전 기한이 2026.12.31.까지라 공백은 없다.

**현행 동작** — lib/tax-engine/transfer-local-income-tax.ts:63의 `getUTCFullYear() < 2027` 때문에 2027.1.1. 이후 양도분은 OWN_LOCAL_RELIEF_TYPES(자경·대토·임대·미분양) 감면만 지방소득세에서 뺀다. 수용(§77)·대토보상(§77의2)·§97의10 등은 빼지 않아 지방소득세가 국세 감면액의 10%만큼 많다. 고지 local_tax_reduction과 산식 문구도 「2026.12.31. 양도분까지」라고 사실과 다르게 안내한다.

**바꿀 곳**
- lib/tax-engine/transfer-local-income-tax.ts:58-66 localReducibleAmount — 분기를 2030.1.1. 전이면 total로 바꾼다. 기한은 이름 있는 상수 하나로 두고 고지와 함께 쓴다. 2030.1.1. 이후는 지금의 OWN_LOCAL_RELIEF_TYPES 방식을 그대로 둔다(질문 1)
- lib/tax-engine/transfer-local-income-tax.ts:40-56 주석(적용기한·근거)과 :124-127 localIncomeTaxFormula의 reliefSunset 문구 → 2029.12.31.
- lib/tax-engine/data/amendment-2027-notice.ts:254-267 local_tax_reduction — 발동 조건 Y2027 → 2030.1.1., 문구의 기한을 2029.12.31.로, 「2027년 초에 소급해 연장될 수 있으므로」 문장 삭제
- lib/tax-engine/data/amendment-2027-notice.ts:414-416 CURRENT_LAW_REVISION_LEVEL 23 → 24, 연혁 주석에 「24 = §167의2 기한 연장(법률 제22178호). 22의 차감 제거를 되돌림」 추가
- components/calc/results/transfer/DetailedStatementFormulaBuilders.ts:452-456 지방세 감면세액 산식 문구의 기한
- lib/calc/law-revision-stale.ts:18-19 LAW_REVISION_STALE_NOTICE — 「2026.12.22. 공포 개정세법」을 2026.12.22.·12.31. 공포로 넓힌다
- 호출처 9곳은 고치지 않는다(같은 함수를 부르므로 함께 바뀜): transfer-tax-finalize.ts:319, transfer-tax-redevelopment.ts:400, transfer-tax-multi-parcel-branch.ts:339, transfer-tax-rental-housing-step.ts:482, transfer-tax-mixed-use-totals.ts:260·555, transfer-tax-aggregate-once.ts:363·503, transfer-tax-aggregate-property-breakdown.ts:160, transfer-tax-aggregate-reduction-step.ts:528, transfer-tax-104-5-after-reduction.ts:104
- docs/00-pm/transfer-2027-amendment.plan.md:14·144·318·475 — V-3 결정을 「연장 공포로 전제가 바뀌어 되돌림(법률 제22178호)」으로 기록

**문구·법령 상수·검증 목록**
- lib/tax-engine/legal-codes/transfer-amendment-2027.ts:49 LOCAL_TAX_REDUCTION 주석의 유효기간 → 2029.12.31.
- lib/legal-verification/manifest/additions-transfer-amendment-2027.ts:155-161 주석(「2027.1.1. 직후 직접 확인」) 갱신. 키워드는 본문 불변이라 유지. 부칙은 검증기가 조회하지 못하므로 다음 확인 시점(2029년 말)을 적는다
- lib/legal-verification/coverage.ts의 「지방세특례제한법 법률」 사유에 제22178호 개정문 확인 내용 추가(상수에 부칙을 새로 인용하는 경우)

**깨질 테스트**
- 스크래치 사본에 시험 패치를 적용해 실측한 결과 18파일 54건 실패. 이 파일들은 패치 전 사본에서는 모두 통과했다. 대부분 PR #5083이 바꾼 기대값이라 그 diff를 거꾸로 적용하면 된다
- __tests__/api/carryover-expropriation-97-2-77-9.anchor.test.ts (16건)
- __tests__/api/carryover-expropriation-filing-unit.anchor.test.ts (5건)
- __tests__/api/general-building-expropriation-clause-c.route.anchor.test.ts (1건: 345,551,092 → 340,469,718)
- __tests__/api/long-residence-split-part-reduction.wiring.anchor.test.ts (2건)
- __tests__/api/reduction-choice-multi-penalty.route.anchor.test.ts (1건: 511,213,950 → 503,349,120)
- __tests__/api/surcharge-relief-2027-penalty.wiring.anchor.test.tsx (1건 — §133 한도 사례)
- __tests__/api/transfer.route.buyer-paid-tax.anchor.test.ts (5건 — 구간 경계가 움직이므로 매매대금 표본을 다시 고른다)
- __tests__/api/transfer.route.reduction-deadlines-2027.anchor.test.ts (4건)
- __tests__/calc/amendment-2027-form-notices.anchor.test.ts (1건)
- __tests__/calc/public-rental-land-97-10-per-clause-t27-35.anchor.test.ts (4건)
- __tests__/calc/split-part-carryover-multi-rate-basis.anchor.test.ts (2건)
- __tests__/calc/transfer-split-basic-order-parity-extra.anchor.test.ts (1건: X-2)
- __tests__/components/farming-limit-remainder-notice.anchor.test.tsx (3건)
- __tests__/components/local-income-tax-direct-display.anchor.test.tsx (1건)
- __tests__/tax-engine/transfer-tax/amendment-2027-notice.anchor.test.ts (2건)
- __tests__/tax-engine/transfer/local-income-tax-direct.anchor.test.ts (2건 — 단건·다건 수용·대토)
- __tests__/tax-engine/transfer/local-income-tax-relief-sunset.anchor.test.ts (2건 — 경계를 2029-12-31 / 2030-01-01로 옮긴다)
- __tests__/tax-engine/transfer/reduction-choice-net-tax.anchor.test.ts (1건: 428,196,300 → 421,642,275)
- __tests__/print/transfer-pdf-confirm-notices-t2745.anchor.test.tsx:195 주석 — 이 PR에서는 통과하나 전제 설명이 틀리게 된다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| LI1-1 | 토지 양도 7억·취득 2억·2010-01-01 취득, 현금 전액 수용 감면(2020-01-01 고시), 2027-01-01 양도 | 결정세액 96,101,000 · 지방소득세 11,306,000 · 총 110,798,800 | 결정세액 96,101,000 · 지방소득세 9,610,100 · 총 109,102,900 | 과표 347,500,000 × 40% − 25,940,000 = 113,060,000. 감면 15% = 16,959,000. 지방 = (113,060,000 − 16,959,000) × 10% = 9,610,100. 농특세 16,959,000 × 20% = 3,391,800. 합 96,101,000 + 9,610,100 + 3,391,800. 시험 패치 실행값과 일치 |
| LI1-2 | 위와 같고 2028-12-31 양도(§77 양도기한 마지막 날) · 대조군 2026-12-31 | 2028-12-31 지방 11,306,000 / 2026-12-31 지방 9,610,100 | 둘 다 9,610,100 · 총 109,102,900 | LI1-1과 같은 산식 |
| LI1-3 | R-1 route: 토지 20억(취득 4억·2012-01-01 취득) 현금보상 20억, 2027-01-01 및 2028-12-31 양도 | 감면 65,540,250 · 총 428,196,300 | 감면 65,540,250 · 총 421,642,275, 고지 local_tax_reduction 없음 | 산출 436,935,000 − 65,540,250 = 371,394,750. × 1.1 = 408,534,225. + 농특세 13,108,050 = 421,642,275 |
| LI1-4 | R-2 route: 현금 10억 + 대토 10억, 2027-01-01 양도 | 감면 87,582,496 · 총 410,562,503 | 총 401,804,253 | 현행과의 차이 8,758,250 = 감면 87,582,496의 10%(절사 끝수 포함). 2026-12-31 양도 기대값과 같고 시험 패치 실행값과 일치 |
| LI1-5 | leaf localReducibleAmount: 수용 10,000,000 / 자경 7,000,000 + 수용 5,000,000(총 10,000,000), 양도일 2029-12-31과 2030-01-01 | 두 날짜 모두 0 / 7,000,000 | 2029-12-31: 10,000,000 / 10,000,000. 2030-01-01: 0 / 7,000,000 | 부칙 §2 「2029년 12월 31일까지」. 2030년부터는 지특법 자체 조문이 있는 유형만(질문 1 권장안) |
| LI1-6 | 표지 23으로 저장된 2027-01-01 수용 감면 단건 이력 | needsLawRevisionRecalc = false | true (표지 24 미만 · 2027.1.1. 이후 양도) | law-revision-stale.ts:73 비교식 |

### A-2 · 지방세법 §103의3⑪ 다주택 중과 완화를 개인지방소득세에 반영(2027년 +0.5/+1.0%p · 2028년 +1.0/+1.5%p · 2026.5.10.~12.31. 소급)

`local-income-2` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** mayHaveFiledWithRelief를 전부 지우면 local-income-5가 든 사실과 모순된다. 2026년 9~12월 양도분은 당초 국세는 원칙 세율(2026년 신고), 지방은 완화 세율(2027년 신고)이었을 수 있어 당초 지방소득세가 국세의 10%가 아니다. 삭제하면 이런 신고의 수정신고·경정청구가 확인 필요 표시 없이 국세 차액의 10%로 확정된다.
  - 고칠 내용: 2027~2028년 양도분에서만 경고를 없앤다. 국세와 지방의 신고 연도가 갈릴 수 있는 2026년 양도분(일반 9.1.~12.31., 부담부증여 8.1.~12.31.)에는 술어를 남기고 RELIEF_FILED_CAUSE 문구를 「지방소득세만 완화 세율로 신고했다면」으로 바꾼다. LI2-15에 2026-10-15 양도 사례(확인 필요 유지)를 추가한다.
  - 근거: 술어는 transfer-amendment-2027.ts:45, 사유는 transfer-tax-amendment.ts:323·329에 있다. 호출 7곳은 grep으로 확인했다. 시험 패치(술어 유지) 상태에서 2027-06-01 수정신고·경정청구에는 「당초 신고에서 … 완화를 적용했다면」 고지가 남는다. 2027년분에서 이 고지를 없애는 것은 맞다.
- **[low]** 함께 고쳐야 할 안내 몇 곳이 목록에 없다. 이용 안내 페이지는 완화를 소득세법 개정으로만 설명한다. 정정 신고 입력칸 안내와 세율 계산 주석도 국세와 지방이 갈린다는 전제로 적혀 있다.
  - 고칠 내용: app/guide/transfer-tax/page.tsx:96 안내에 개인지방소득세 가산율도 낮아진다는 점(지방세법 §103의3⑪)을 더할지 정한다. components/calc/transfer/AmendmentBlock.tsx:80·220의 hint, transfer-tax-finalize.ts:316 주석을 확인 목록에 넣는다.
  - 근거: grep과 해당 줄 실독. finalize:316 주석은 「국세와 지방의 중과 가산율이 갈리는 양도(2027년 다주택 완화 등)」라고 적고 있다.

**법령** — 지방세법(법률 제22177호, 2026.12.31. 공포, MST 294261) §103의3⑪ 신설: 「제10항에도 불구하고 … 보유기간 등을 고려하여 대통령령으로 정하는 주택」을 2027년에 양도하면 1천분의 5(3·4호 1천분의 10), 2028년에 양도하면 1천분의 10(3·4호 1천분의 15)을 더한다. ⑫ 신설: 보유 2년 미만이면 ⑩ 또는 ⑪ 세액과 ①2호·3호 세액 중 큰 세액. 부칙 §10①: 시행 이후 양도분부터. 부칙 §10②: 「제103조의3제11항의 개정규정에 따른 주택을 2026년 5월 10일부터 2026년 12월 31일까지의 기간에 양도한 경우로서 이 법 시행 이후 제103조의5에 따른 예정신고 또는 제103조의7에 따른 확정신고를 하는 경우에는 종전의 제103조의3제10항에도 불구하고 … 1천분의 5(… 1천분의 10)를 더한 세율」. 소득세법 부칙 §14②와 같은 구조지만 신고 조문이 지방세법 것이다. 대상 주택 시행령은 미공포다: 지방세법 시행령(MST 294127) §100에 ⑪을 받는 항이 없고, 소득세법 시행령(2026.12.31. 공포 MST 293911)에도 「제104조제8항」을 받는 조문이 없다. ⑥2호는 국세 §104⑤2호처럼 ①~⑤·⑩만 인용하고 ⑪은 인용하지 않는다.

**현행 동작** — 완화 대상으로 답해도 지방소득세는 +2.0/+3.0%p로 계산한다. 과표 497,500,000의 2027년 2주택에서 국세 197,935,000, 지방 27,256,000(법대로면 19,793,500)이다. 적용 고지는 「개인지방소득세에는 이 완화가 없어 종전 중과세율로 계산」이라고 사실과 반대로 안내한다. 수정신고·경정청구에는 「당초 신고에서 완화를 적용했다면 지방소득세가 소득세의 10%와 다른데」 고지가 붙는다.

**바꿀 곳**
- lib/tax-engine/data/local-surcharge-rate-history.ts:14-31 — 지방 완화 표(2028: 0.1/0.15, 2027: 0.05/0.1, 2026.5.10.~: 0.05/0.1, 국세 눈금)와 resolveLocalSurchargeReliefRate 추가. resolveLocalSurchargeAddonRate에 relief 인자를 필수로 추가. 국세 표에서 파생하지 않는 원칙은 유지하고 머리 주석(「지방세법에 없다」)을 고친다
- lib/tax-engine/transfer-tax-rate-calc.ts:264-269 — `!isLocal` 조건을 없애고 기준(국세·지방)에 맞는 완화 표를 읽는다. :91의 함수 선택은 이미 relief를 넘기므로(:490·:561) 그대로 닿는다
- lib/tax-engine/transfer-tax-mixed-use-rate-parts.ts:167-170 — mixedSurchargeAddons의 지방 가산율에 surchargeApplication.reliefHouse 전달. 겸용(transfer-tax-mixed-use.ts:477)과 용도변경 중과(transfer-tax-mixed-use-usage-change-surcharge.ts:39)가 함께 바뀐다
- lib/tax-engine/transfer-tax-aggregate-group-tax.ts:477-486 — 코드는 그대로(지방 기준도 `relief:` 버킷으로 나뉨). 「지방 기준에서는 갈리지 않는다」 주석만 수정
- lib/tax-engine/transfer-amendment-2027.ts:40-46 mayHaveFiledWithRelief 삭제와 호출부 7곳의 인자 제거: transfer-tax-aggregate-once.ts:611, transfer-tax-redevelopment.ts:452, transfer-tax-rental-housing-step.ts:502, transfer-tax-loss-return.ts:208, transfer-tax-finalize.ts:404·568, transfer-tax-mixed-use.ts:591. 완화로 신고한 지방소득세도 소득세의 10%가 되어 이 전제가 사라진다
- lib/tax-engine/transfer-tax-amendment.ts:206-212·297-328 — reliefPossible 인자와 RELIEF_FILED_CAUSE 제거, :211 주석 수정. basisDelta ≠ 0이면 참고값으로 두는 경로는 남긴다(2028년 비사업용 토지 세율에서 필요)
- lib/tax-engine/transfer-tax-local-crisis-notice.ts:31-35와 계산 — 위기 취득 주택의 병기 금액도 완화 「예」이면 ⑪ 가산율로 낸다. 지금은 transfer-tax-surcharge-predicate.ts:359가 세율이 배제된 주택에 reliefHouse를 싣지 않아 항상 ⑩이다. transfer-tax-rate-calc.ts의 assumeLocalCrisisSurcharge 분기와 mixedSurchargeAddons에서 사용자의 답을 따로 읽는다. surchargeEcho.reliefHouse에는 싣지 않는다(transfer-surcharge-relief.ts:85 고지가 잘못 켜진다)
- lib/tax-engine/data/amendment-2027-notice.ts:115-116 RELIEF_APPLIED_TAIL에서 지방소득세 문장 교체(「개인지방소득세에도 같은 완화(지방세법 §103의3⑪)를 적용했다」). 대상 주택 고지에 지방세법 시행령도 미공포임을 함께 적는다
- lib/tax-engine/transfer-local-income-tax.ts:127 「2026.12.22. 개정은 소득세 세율만 바꿨다」 문구 교체
- components/calc/transfer/SurchargeReliefQuestion.tsx:69-97 — 질문 카드와 신고 시기 안내에 지방세법 §103의3⑪·부칙 §10②를 함께 적고 같은 답을 지방소득세에도 쓴다고 밝힌다. 새 질문은 만들지 않는다
- lib/tax-engine/data/amendment-2027-notice.ts:414-416 CURRENT_LAW_REVISION_LEVEL +1
- 판정 메뉴(multi-house-surcharge-judgment)와 시뮬레이션(surcharge-simulation.ts:73)은 엔진 결과를 옮기므로 코드 변경 없음. 증여 마법사 부담부증여·함께 양도·다건 route도 기존 배선 그대로
- docs/00-pm/transfer-2027-amendment.plan.md:14·130-142(§3.4)·457(Q-2)·317 갱신

**새 필드**
- 없음 — surchargeReliefHouse와 filedFrom2027을 그대로 쓴다. 14개 동기화 지점 중 닿는 곳은 ⑤ 안내 문구와 ⑦ 결과 문구뿐이다

**문구·법령 상수·검증 목록**
- legal-codes/transfer-amendment-2027.ts에 상수 추가: LOCAL_SURCHARGE_RELIEF 「지방세법 §103의3 ⑪」, LOCAL_SURCHARGE_RELIEF_RETRO 「지방세법 법률 제22177호 부칙 제10조 ②」, 필요하면 LOCAL_SURCHARGE_SHORT_TERM_COMPARE 「지방세법 §103의3 ⑫」. 「(법률 제N호로…)」 괄호는 쓰지 않는다(파서 오독)
- manifest는 additions-transfer-amendment-2027.ts(162줄)에 등록한다. additions-local.ts는 777줄이라 800줄에 닿는다
- ⑪ 키워드(본문 그대로): 「보유기간 등을 고려하여 대통령령으로 정하는 주택을 양도하는 경우에는 다음 각 호의 구분에 따른 세율을 적용한다」, 「1천분의 5(제10항제3호 및 제4호의 경우 1천분의 10)를 더한 세율」, 「1천분의 10(제10항제3호 및 제4호의 경우 1천분의 15)을 더한 세율」. ⑫ 키워드: 「제10항 또는 제11항에 따른 세율을 적용하여 계산한」. 이미 시행 중이라 announced가 아니다
- additions-local.ts:219 주석 「지방세법이 바뀌면 여기서 알린다」 수정 — ⑩ 문언이 그대로여서 이번 ⑪ 신설은 키워드 대조로 잡히지 않았다
- coverage.ts 「지방세법 법률」 사유에 제22177호 부칙 §10 실독 기록 추가
- RETRO_SHORT_TERM_UNSETTLED(amendment-2027-notice.ts:190) — 지방세법 부칙 §10②에도 단기세율 비교 규정이 없으므로 함께 적을지 검토

**깨질 테스트**
- 시험 패치 실측: local-income-1과 별개로 추가로 깨지는 것 82건(17파일). 값 교체로 끝나는 것과 검사 전제를 잃는 것을 나눠 처리한다
- 값 교체: __tests__/tax-engine/transfer/surcharge-relief-2027.anchor.test.ts (9건), surcharge-relief-2026-retro.anchor.test.ts (7건)
- 값 교체: __tests__/api/surcharge-relief-2027.wiring.anchor.test.tsx (6건 — 「지방은 완화 여부와 무관」 단언 3곳을 반대로 뒤집는다)
- 값 교체: __tests__/api/surcharge-relief-2026-filing-timing.wiring.anchor.test.tsx (5건), surcharge-relief-2027-question-scope.wiring.anchor.test.tsx (4건), transfer.route.sr1225-75-mixed-safety-net.anchor.test.ts (1건: 병기 지방 70,506,074 → 55,710,153)
- 값 교체: __tests__/calc/sr1225-e2-relief-boundary-amend-local.anchor.test.ts (3건), sr1225-e2-relief-reference-land-filed.anchor.test.ts (2건), transfer-split-basic-order-2027.anchor.test.ts (4건), transfer-split-basic-order-parity-extra.anchor.test.ts (1건), split-part-clause-set-separate-rate.anchor.test.ts (1건: 71,832,000 → 58,256,000)
- 검사 전제 상실(국세만 완화된다는 전제): __tests__/api/amendment-local-income-tax-2027.wiring.anchor.test.tsx (12건), __tests__/api/surcharge-relief-2027-penalty.wiring.anchor.test.tsx (17건 중 「10%로 본 금액이면 밝힌다」 계열), __tests__/components/local-income-penalty-assumptions.anchor.test.tsx (6건), __tests__/calc/full-reduction-floor-residue.anchor.test.ts (2건), __tests__/print/transfer-pdf-confirm-notices-t2745.anchor.test.tsx (1건), __tests__/tax-engine/transfer/aggregate-general-104-5-asset-columns.anchor.test.ts (1건: 지방 2,084,500 → 2,078,500)
- 전제를 잃는 파일은 지우지 말고 지방 완화율만 mock으로 끄거나 2028년 비사업용 +20%p 세율표(local-income-tax-direct.anchor.test.ts의 nblRates 방식)로 옮긴다. 그래야 국세와 지방의 세율이 갈리는 경로의 안전망이 남는다
- 통과하지만 고칠 것: local-income-tax-direct.anchor.test.ts:1-12 머리 주석과 「지방 가산율 표 = 개정 전 국세 표」 사례에 relief 인자 추가, sr1225-e2-amend-local-unconfirmed.anchor.test.tsx:5 주석
- 날짜·양도 조건으로 거른 나머지 양도 관련 503개 파일(6,827건)은 두 패치를 함께 적용해도 모두 통과했고, tsc 오류도 나오지 않았다. 위 시험 패치에는 mayHaveFiledWithRelief 삭제와 위기 취득 병기 수정이 들어 있지 않으므로 구현 때 다시 돌린다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| LI2-1 | 2주택·조정지역, 양도 7억·취득 2억·2015-01-01 취득, 완화 「예」, 2027-01-01 양도 | 국세 197,935,000 · 지방 27,256,000 · 총 225,191,000 | 지방 19,793,500 · 총 217,728,500 | 과표 497,500,000. 기본 17,306,000 + 497,500,000 × 0.5%(2,487,500) = 19,793,500 |
| LI2-2 | 같은 조건 3주택, 2027-12-31 양도 | 국세 222,810,000 · 지방 32,231,000 | 지방 22,281,000 · 총 245,091,000 | 17,306,000 + 497,500,000 × 1.0%(4,975,000) |
| LI2-3 | 2028-01-01 2주택 / 2028-12-31 3주택 | 지방 27,256,000 / 32,231,000 | 지방 22,281,000 / 24,768,500 · 총 245,091,000 / 272,453,500 | 17,306,000 + 1.0%(4,975,000) / + 1.5%(7,462,500) |
| LI2-4 | 2029-01-01 2주택·3주택(완화 종료) | 지방 27,256,000 / 32,231,000 | 불변 | ⑪은 2028.12.31.까지. 17,306,000 + 2.0%(9,950,000) / + 3.0%(14,925,000) |
| LI2-5 | 소급: 2026-05-10·2026-12-31 2주택, 주택 「예」·신고 「예」 / 신고 「아니오」 | 지방 27,256,000 / 27,256,000 | 19,793,500 / 27,256,000 | 부칙 §10② +0.5%p / 종전 ⑩ +2.0%p |
| LI2-6 | 2026-05-09 2주택(중과 유예) | 지방 12,906,000 · 총 141,966,000 | 불변 | 유예 기간 — 과표 387,500,000 × 40% − 25,940,000 = 129,060,000의 10% |
| LI2-7 | 완화 「모름」, 2027-06-01 2주택 | 본 지방 27,256,000, 병기 197,935,000 / 27,256,000 / 225,191,000 | 본 세액 불변, 병기 197,935,000 / 19,793,500 / 217,728,500 | 병기는 LI2-1과 같은 계산 |
| LI2-8 | 3주택·보유 18개월(2025-12-01 취득), 2027-06-01 양도, 완화 「예」 | 국세 298,500,000(단기 60%) · 지방 32,231,000 | 지방 29,850,000 · 총 328,350,000 | ⑫: max(완화 22,281,000, 497,500,000 × 6% = 29,850,000). 현행은 ⑩ 32,231,000이 이긴다 |
| LI2-9 | 다건 A(8억−3억)·B(7억−3억) 2027년, 둘 다 「예」 | 국세 385,885,000 · 지방 52,051,000 | 지방 38,588,500 · 총 424,473,500 | 897,500,000 × 47% − 35,940,000 = 385,885,000의 10% |
| LI2-10 | 다건 A 「예」·B 「아니오」, 입력 순서 두 가지 | 국세 411,620,000 · 지방 52,051,000 | 지방 41,162,000(순서 무관) · 총 452,782,000 | (5억 × 45% − 25,940,000) + (397,500,000 × 60% − 25,940,000) = 199,060,000 + 212,560,000의 10% |
| LI2-11 | 가산세: 3주택 2028년 양도(과표 797,500,000), 완화 「예」, 전액 미납 137일(기존 penalty wiring 사례) | 지방 53,826,000 · 지방 납부지연 1,622,315 · 총 492,319,055 | 지방 41,863,500 · 지방 납부지연 1,261,765 · 총 479,996,005 | (797,500,000 × 57% − 35,940,000) = 418,635,000의 10%. 41,863,500 × 0.00022 × 137 = 1,261,765 |
| LI2-12 | 증여 부담부증여 2027-06-01, 2주택, 완화 「예」(기존 wiring 사례) | 지방 2,515,000(「아니오」와 같음) | 지방 1,461,250 | 과표 70,250,000 × 24% − 5,760,000 = 11,100,000, + 5% 3,512,500 = 14,612,500의 10% |
| LI2-13 | 겸용 2027년 완화 「예」(기존 wiring 사례) | 지방 79,643,256 | 지방 65,927,460 | 주택분 과표 914,386,400 × 1.5%(2.0% − 0.5%) = 13,715,796만큼 감소. 79,643,256 − 13,715,796 |
| LI2-14 | 위기 취득(2010-06-01) 2주택, 2027-06-01 양도, 완화 「예」 | 지방 17,306,000, 고지의 병기 금액 27,256,000 | 지방 17,306,000 불변, 병기 금액 19,793,500(⑪) | 17,306,000 + 497,500,000 × 0.5%. 완화 「모름·아니오」이면 27,256,000 유지 |
| LI2-15 | 수정신고·경정청구: 완화로 신고한 주택, 당초 지방소득세 칸 비움 | 「확정할 수 없습니다 — 확인 필요」 참고값 고지 | 고지 없이 국세 차액 × 10% | 완화 주택의 지방 결정세액 = 국세 결정세액 × 10%라 차액의 10%와 일치 |

### A-3 · 1세대 1주택 특례세율과 전세사기피해주택 경감을 겹쳐 적용하지 않게 한다(§111의2④)

`property-tax-2` · 크기 M

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 두 후보를 어느 단계에서 비교할지 정하지 않았고 주택 세부담상한 경과조치(2024~2028년)를 다루지 않았다. 상한 전 세액으로 비교하면 잘못된 쪽을 고를 수 있다. 후보마다 세율, 상한, 경감, 부가세를 다시 구해야 하므로 leaf 비교 함수 하나로 끝나지 않는다.
  - 고칠 내용: (가)와 (나)를 각각 세율 → 상한 → 경감까지 계산한 뒤 비교한다. 상한의 직전 세액은 영 §118 3호에 따라 후보마다 따로 구한다. 검증 단계가 제시한 기대값 214,500은 특례세율 직전세액을 (나)에도 쓴 값이라 틀렸다(원문 확인 후 정정: PT2-A6 286,000, PT2-A7 382,800). calculatedTax·appliedRate·legalBasis도 고른 후보의 값으로 바꾼다.
  - 근거: property-tax.ts의 순서는 Step 2 세율 → computeHousingTransitionalStep3 → 경감(Step 4.5)이다. probe: 직전 본세 260,000이면 특례 286,000, 표준+경감 214,500. 직전 370,000이면 407,000과 305,250. 직전 본세가 없으면 420,000과 427,500. 상한율은 110%(3억 초과 6억 이하).

**법령** — 지방세법 §111의2④(2027 시행본 확인, 이번 개정에서 바뀌지 않음): 「동일한 주택이 제1항과 「지방세특례제한법」에 따른 재산세 경감 규정(같은 법 제92조의2 … 제외)의 적용 대상이 되는 경우에는 중복하여 적용하지 아니하고 둘 중 경감 효과가 큰 것 하나만을 적용한다」. 재산세 경감 규정은 2027년부터 지특법 §36의4③이다.

**현행 동작** — lib/tax-engine/property-tax.ts:464-473에서 특례세율을 쓰고 :620-651에서 전세사기 경감을 그 위에 다시 곱한다. 중복 배제 판정은 재산세 엔진·화면에 없다(grep 0건). 2026년분은 이미 이중 적용이다. 2027년분은 특례가 꺼져 있어 우연히 이중 적용이 없지만, property-tax-1이 들어가면 생긴다.

**바꿀 곳**
- lib/tax-engine/property-tax.ts:464-473, 620-651 — 1세대1주택·9억 이하·유효기간 안이면서 전세사기 경감이 성립하면 두 후보를 계산해 재산세액이 적은 쪽만 적용: (가) 특례세율, 경감 없음 (나) 표준세율 + 경감
- property-tax.ts가 695줄이라 비교 로직은 lib/tax-engine/property-jeonse-fraud-reduction.ts(155줄) 또는 새 leaf에 둔다
- 1주택 공정시장가액비율(영 §109①2호 단서)은 §111의2①과 별개 규정이므로 (나)에서도 유지한다
- (가)를 고르면 oneHouseSpecialApplied=true, jeonseFraudReduction.applied=false와 사유. (나)를 고르면 반대로 echo
- 결과 화면 components/calc/results/PropertyJeonseFraudRows.tsx — 적용하지 않은 쪽의 사유 표시

**새 필드**
- 입력 필드 없음
- 결과 echo: jeonseFraudReduction에 미적용 사유 1개 추가(타입 property-jeonse-fraud.types.ts) — 동기화 지점은 ⑦ 결과 카드만 해당

**문구·법령 상수·검증 목록**
- PROPERTY에 ONE_HOUSE_SPECIAL_NO_DUPLICATE: 「지방세법 §111의2④」 상수 추가
- 매니페스트에 §111의2 ④ 키워드 「중복하여 적용하지 아니하고 둘 중 경감 효과가 큰 것 하나만을 적용한다」 추가(조문 단위 대조)
- components/calc/property/Step0JeonseFraud.tsx 안내 본문에 1세대 1주택 특례와 중복 불가 한 줄

**깨질 테스트**
- __tests__/tax-engine/property-jeonse-fraud-reduction.anchor.test.ts와 property-jeonse-fraud-ui.anchor.test.tsx, e2e/property-jeonse-fraud-36-4-2.spec.ts에는 isOneHousehold를 쓰는 사례가 없다(grep 0건). 깨질 테스트는 찾지 못했다. 겹침 사례가 테스트되지 않던 공백이다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PT2-A1 | 5억, 1세대1주택, 전세사기 50㎡, 비도시지역, 2027 | 285,000(특례 실효 때문). property-tax-1만 반영한 사본에서는 210,000 | 285,000 | (가) 420,000, (나) 570,000×50%=285,000 → 적은 쪽 |
| PT2-A2 | 같은 조건, 70㎡, 2027 | 427,500. property-tax-1만 반영하면 315,000 | 420,000 | (가) 420,000, (나) 570,000×75%=427,500 |
| PT2-A3 | 같은 조건, 50㎡, 2026(기존 결함) | 130,000 | 185,000 | 과표 5억×44%=2.2억. 표준 195,000+0.7억×0.25%=370,000, ×50%=185,000. 특례 260,000보다 적음 |
| PT2-A4 | 같은 조건, 70㎡, 2026 | 195,000 | 260,000 | 표준 370,000×75%=277,500, 특례 260,000 |
| PT2-A5 | 5억, 70㎡, 도시지역, 2027(비교 기준 Q-2를 가르는 사례) | 본세 427,500 · 도시 315,000 · 합계 828,000 | 도시지역분 포함 비교면 828,000 유지. 본세만 비교면 특례 420,000+420,000+84,000=924,000 | (가) 840,000, (나) (570,000+420,000)×75%=742,500 |
| PT2-A6 | 5억·70㎡·비도시·2027, 직전 본세 260,000(특례세율 고지분), 직전 공시 5억 | 214,500(실측 — 표준세율에 특례 직전세액의 상한을 걸고 25% 경감) | 286,000 | 영 §118 3호: 후보마다 직전 연도에도 같은 규정이 적용된 것으로 본다. (가) 260,000×110%=286,000, (나) 표준 직전 370,000×110%=407,000×75%=305,250 |
| PT2-A7 | 6억·70㎡·비도시·2027, 직전 본세 348,000, 직전 공시 6억 | 287,100(실측) | 382,800 | (가) min(630,000, 348,000×110%)=382,800, (나) min(810,000, 480,000×110%)=528,000×75%=396,000. 상한 전에 비교하면 630,000 대 607,500이라 (나)를 잘못 고른다 |

### A-3 · 재산세 1세대 1주택 특례세율(§111의2)을 2029년 성립분까지 적용하고 2027년 1주택 비율을 고지

`property-tax-1` · 크기 S

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 감면율과 특례세율의 중복을 직전연도 상당액에서만 지적했다. 종부세의 당해 재산세도 특례세율을 쓴 세액에 감면율을 다시 곱한다. property-tax-1이 들어가면 2027~2029 귀속에서 표시되는 재산세도 중복된다.
  - 고칠 내용: V-4에 comprehensive-property-tax-lines.ts의 당해 재산세 경로를 추가한다. 입력한 감면율이 지특법 감면인지 가릴 수 없으므로 고지로 처리할지 함께 정한다.
  - 근거: 같은 파일의 단일 주택 경로는 isOneHousehold=true로 calculatePropertyTax를 부른 뒤 applyEffectiveFactor(propTax, rate, …)를 곱한다. 직전 공시가격 경로와 다가구 경로도 같다.

**법령** — 지방세법 법률 제17769호 부칙 제2조 <개정 2023.12.29, 2026.12.31>: 「제111조의2, 제112조 및 제113조의 개정규정은 같은 개정규정 시행일부터 2029년 12월 31일까지 성립한 납세의무에 한정하여 적용한다」(MST 294261 부칙 원문 확인). 제18294호 부칙 제3조는 9억원 기준의 유효기간을 §111의2와 같게 둔다. 본칙 §111의2①의 세율과 9억원은 그대로이고, ②만 「위탁자등」으로 바뀌었다. 개정법(제22177호)은 2027.1.1. 시행이다. 재산세는 6.1.에 성립하므로 2027·2028·2029년분이 들어가고 2030년분은 빠진다. 지방세법 시행령 §109①2호 단서(2027.1.1. 시행본 MST 294127)는 「2026년도에 납세의무가 성립하는 재산세」만 43/44/45%로 정한다. 2027년분 특례 비율은 없어 본칙 60%다.

**현행 동작** — ONE_HOUSE_SPECIAL_LAST_YEAR=2026이라 2027년분부터 표준세율로 계산하고 「이후 연장 여부 확인 필요」 경고를 낸다. 소비처는 모두 술어 isOneHouseSpecialRateYear 하나를 쓴다: 재산세 계산기, 종부세 당해 재산세, 종부세 직전연도 상당액(comprehensive-prior-year.ts:147), 주택별 직전 표준세액(comprehensive-housing-tax-cap.ts), 종부세 화면 토글 안내(comprehensive-prior-special-rate.ts:13). 1주택 비율은 ONE_HOUSE_FMR_BRACKET_YEARS=[2024,2025,2026]이라 2027년분이 이미 60%이고, 현행 시행령과 일치한다. 종부세에는 「43~45%는 2026년분까지」 고지가 있으나(comprehensive-amendment-2027-notice.ts:42-47) 재산세 계산기에는 없다.

**바꿀 곳**
- lib/tax-engine/legal-codes/property.ts:272 — ONE_HOUSE_SPECIAL_LAST_YEAR 2026 → 2029
- lib/tax-engine/legal-codes/property.ts:60, 264-270 — 주석 「6년이 되는 날까지·2026.6.1. 성립분까지」를 「2029.12.31.까지(2026.12.31. 개정)」로 정정
- lib/tax-engine/property-tax.ts:276-308 — isOneHouseSpecialRateYear·oneHouseSpecialLapsedWarning 주석의 2027 표기 정정. 경고 문구는 상수를 읽으므로 2030년분부터 자동으로 「2029년 과세기준일까지」가 된다(사본에서 실측)
- lib/tax-engine/property-tax.ts:464-473 — 주석 「2021~2026」 정정. 주택·1세대1주택이고 taxYear가 ONE_HOUSE_FMR_BRACKET_YEARS의 마지막 연도보다 크면 60% 적용 고지를 warnings에 추가(Q-1). 고지는 엔진 순수 함수로 두고, 연도가 배열에 들어가면 저절로 사라지게 한다
- lib/tax-engine/comprehensive-prior-year.ts:146 및 lib/tax-engine/comprehensive-housing-tax-cap.ts의 「2021~2026」 주석 정정
- app/calc/comprehensive-tax/page.tsx:189-196 — 코드 변경 없음. 2028~2030 귀속에서 직전연도 특례 안내가 다시 보이게 되는 것만 확인

**문구·법령 상수·검증 목록**
- lib/legal-verification/coverage.ts:62 — 「시행일부터 6년이 되는 날까지 … 2023.12.29. 개정」을 2029.12.31.(2026.12.31. 개정, MST 294261 부칙)로 갱신. 부칙이라 조문 API 대조 대상이 아니다
- verifier-manifest.ts:330 PROPERTY.ONE_HOUSE_SPECIAL 키워드(1세대 1주택·9억원)는 2027 본문에도 있어 변경 불필요
- docs/00-pm/comprehensive-2027-amendment.plan.md PR-13·V-5(§111의2 연장) 완료 표시
- 메모리 project_comprehensive_exec_standard_review.md의 「§111의2를 2027+로 확장 재제안 금지(연장 입법 확인 전)」는 공포로 전제가 해소됐음을 기록

**깨질 테스트**
- 저장소 사본에서 상수만 2029로 바꿔 vitest property·comprehensive를 실행한 결과 정확히 3파일 13건이 실패했다
- __tests__/tax-engine/property/one-house-special-rate-year-gate.anchor.test.ts — 11건(OHY-1 2건, OHY-2 3건, OHY-3 2건, OHY-4 2건, OHY-5 2건)
- __tests__/tax-engine/comprehensive-prior-year-special-rate.test.ts — SPR-4 「직전 2027(귀속 2028) = 표준세율」 1건
- __tests__/components/comprehensive-prior-special-rate-ui.test.tsx — 「과세연도 2028 → false」 1건
- E2E는 실행하지 않았다. grep으로는 e2e/comprehensive-prior-special-rate.spec.ts가 직전 2021년 사례만 써서 영향이 없어 보인다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PT1-A1 | 주택 5억, 1세대1주택, 도시지역, 2027-06-01 | 본세 570,000 · 도시지역분 420,000 · 교육세 114,000 · 합계 1,104,000(특례 미적용) | 본세 420,000 · 도시지역분 420,000 · 교육세 84,000 · 합계 924,000 | 과표 5억×60%=3억. 120,000+(3억−1.5억)×0.2%=420,000. 도시 3억×0.14%=420,000. 교육세 420,000×20%=84,000 |
| PT1-A2 | 주택 1억, 같은 조건, 2027 | 본세 60,000 · 합계 156,000 | 본세 30,000 · 합계 120,000 | 과표 6천만×0.05%=30,000. 도시 84,000. 교육 6,000 |
| PT1-A3 | 주택 8억, 같은 조건, 2027 | 본세 1,290,000 · 합계 2,220,000 | 본세 1,050,000 · 합계 1,932,000 | 과표 4.8억. 420,000+1.8억×0.35%=1,050,000. 도시 672,000. 교육 210,000 |
| PT1-A4 | 주택 9억 정확히, 2027 | 본세 1,530,000 | 본세 1,260,000 | 과표 5.4억. 420,000+2.4억×0.35%=1,260,000 |
| PT1-A5 | 주택 9억+1원, 2027(가액 경계) | 1,530,000 | 1,530,000(불변) | 시가표준액 9억원 초과는 §111의2① 괄호에서 제외. 570,000+2.4억×0.4% |
| PT1-A6 | 주택 5억, 2029-06-01과 2030-06-01(기한 경계) | 둘 다 본세 570,000 | 2029년 420,000 · 2030년 570,000과 실효 경고 1건(「2029년 과세기준일까지」) | 2029.6.1. 성립분은 2029.12.31. 이내, 2030.6.1. 성립분은 기한 밖 |
| PT1-A7 | 주택 5억, 직전 공시 4억(과세표준상한 §110③), 2027, 도시지역 | 과표 2.55억 · 본세 457,500 · 합계 906,000 | 본세 330,000 · 합계 753,000 | 상한 4억×60%+3억×5%=2.55억. 120,000+1.05억×0.2%=330,000. 도시 357,000. 교육 66,000 |
| PT1-A8 | 종부세 2027 귀속, 1세대1주택 8억 1채의 properties[0].propertyTax | 1,290,000과 실효 고지 1건 | 1,050,000, 실효 고지 0건(종부세 세액은 0으로 불변) | 과표 4.8억 × 특례세율. 9억 이하 1주택은 납세의무 기준 12억·14억 아래 |
| PT1-A9 | 종부세 2028 귀속 직전연도 재산세 상당액, 직전 공시 8.8억 1주택(oneHouseSpecial) | 1,482,000 | 1,218,000 | 8.8억×60%=5.28억. 5.28억×0.35%−630,000. 귀속 2030(직전 2029)도 1,218,000, 귀속 2031(직전 2030)은 1,482,000 |
| PT1-A10 | 종부세 2028, 1주택 15억 거주, 직전 8.8억 자동계산, 주택의 직전 본세 1,218,000 입력, 연령·기간공제 0 | 결정세액 260,434 · 농특세 포함 312,520(상한 미도달) | 결정세액 243,600 · 농특세 포함 292,320(상한 적용) | 상한 1,218,000×150%=1,827,000. 당해 재산세 1,218,000×130%=1,583,400. 차액 243,600. 농특세 20%=48,720 |
| PT1-A11 | 종부세 2028, 1주택 30억 거주, 직전 9억, 직전 본세 1,260,000 | 결정세액 657,000 · 788,400 | 결정세액 252,000 · 302,400 | 1,260,000×150%=1,890,000에서 1,260,000×130%=1,638,000을 뺀 252,000 |
| PT1-A12 | 종부세 2027, 1주택 15억, 직전(2026) 8.8억, 직전 본세 756,000 | 결정세액 151,200 | 151,200(불변) | 직전 2026년은 이미 특례 기간. 756,000×1.5−756,000×1.3 |

### A-4 · 재산세 문구 2027 개정 반영 — 전세사기 경감 항 번호와 공장 지역 표기

`property-tax-3` · 크기 S

**법령** — 지특법 §36의4(법률 제22178호, MST 294285): 취득세 추징 ②가 신설돼 재산세 경감이 ②에서 ③으로 이동. 경감률 50%·25%와 3년은 같다. 2026년 시행본(MST 281907)은 ②. 부칙 제7조는 새 ②(추징)에만 적용례를 두고, 경감은 시행일 2027.1.1.에 따른다. 지방세법 시행령 §101①1호·§102①(제37060호): 「특별시ㆍ광역시…시지역」 열거를 「다음 각 목의 어느 하나에 해당하는 지역 외의 지역」으로 바꿨다. 각 목은 읍ㆍ면지역, 산업단지, 공업지역으로 그대로다.

**현행 동작** — 과세연도와 관계없이 「§36의4②」로 표시한다. 계산은 맞다. 공장 입지 선택지 라벨은 통합특별시가 빠진 열거형이다(Step2Separated.tsx:46).

**바꿀 곳**
- lib/tax-engine/legal-codes/property.ts:25-26 — 과세연도로 항을 고르는 함수(2026 이전 §36의4②, 2027부터 ③) 또는 상수 2개
- lib/tax-engine/property-jeonse-fraud-reduction.ts:2, 68, 81, 86, 124 — args.taxYear로 조문 선택
- components/calc/property/Step0JeonseFraud.tsx:25, 30, 32, 45 — resolvePropertyTaxBaseDate의 연도로 조문 선택
- components/calc/results/PropertyJeonseFraudRows.tsx:27 — result.targetDate의 연도로 선택. 저장된 2026년 이력은 ② 유지
- components/calc/property/request-body.ts:193, 195 — 오류 문구의 항 번호
- lib/validators/property-input.ts:406 — 오류 문구. ⑧과 ⑫가 같은 문자열을 내도록 한 곳에서 만든다
- 주석만: Step0.tsx:206, shared.ts:162·385, request-body.ts:159·208, property-tax.ts:620, property-input.ts:83·396, PropertyTaxResultView.tsx:329, property-jeonse-fraud.types.ts:2·8, legal-codes/property.ts:412
- components/calc/property/Step2Separated.tsx:46 — 라벨을 「읍·면지역, 산업단지, 공업지역이 아닌 그 밖의 지역」 취지로 변경. 주석 :27-28도 정정

**문구·법령 상수·검증 목록**
- lib/legal-verification/manifest/additions-local.ts:691-701 — 주석의 항 번호 정정. citation은 조 단위(§36의4)이고 키워드 3개가 2027 본문에 그대로 있어 대조는 통과한다
- 같은 파일 :679-690 ACQUISITION.JEONSE_FRAUD_REDUCTION의 키워드 「2026년 12월 31일까지 취득세를 감면한다」는 2027 본문(2029년 12월 31일까지)과 맞지 않아 verify:legal이 실패한다. 취득세 담당 PR에서 고친다
- additions-local.ts는 777줄이다. 새 규칙은 다른 파일에 넣는다

**깨질 테스트**
- __tests__/tax-engine/property-jeonse-fraud-reduction.anchor.test.ts:129-131은 targetDate 2026-06-01이라 연도별로 가르면 그대로 통과한다. 2027 사례(§36의4③)를 추가한다
- 라벨 「그 밖의 특별시·광역시」를 찾는 e2e/transfer-nbl-factory-land.spec.ts:95는 양도세 컴포넌트(FactoryLandSection.tsx:121)라 재산세 라벨 변경에 영향받지 않는다
- __tests__/components/property-separated-factory.anchor.test.tsx가 재산세 컴포넌트를 렌더한다. 라벨 문자열 단언은 grep에서 나오지 않았지만 구현 때 실행해 확인한다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PT3-A1 | 3억 주택, 전세사기 59.99㎡, 최초 2027년, targetDate 2027-06-01 | legalBasis에 「지방세특례제한법 §36의4②」 | 「지방세특례제한법 §36의4③」 | 2027.1.1. 시행본의 재산세 경감 항은 ③ |
| PT3-A2 | 같은 주택, targetDate 2026-06-01 | §36의4② | §36의4②(불변) | 2026.6.1. 시행본의 재산세 경감 항은 ② |

### A-5 · 별도합산 제외 — 저가 건축물 부속토지(영 §101①2호 다목) 엔진 판정

`property-tax-4` · 크기 M

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 「공장용지이면 다목 불적용」은 법문보다 넓다. 2호가 제외하는 것은 「제1호에 따른 공장용 건축물」이고, 1호는 읍·면지역, 산업단지, 공업지역 밖의 공장만 가리킨다. 이 세 지역의 공장용 건축물은 2호에 들어가므로 나목·다목이 문언상 적용될 수 있다. 화면의 공장 토글은 소재 지역을 묻지 않는다.
  - 고칠 내용: 나목·다목 제외 조건을 「1호 지역의 공장용 건축물」로 좁힌다. 공장 토글이 켜졌을 때 소재 지역을 어떻게 가릴지 정한다(용도지역이 공업지역이면 1호가 아니고, 읍·면과 산업단지는 지금 입력으로 알 수 없다). 질문을 늘리지 않으면 공장에는 판정하지 않고 확인 필요를 고지한다. PT4-A7은 1호 지역 공장으로 한정한다.
  - 근거: 영 §101①1호·2호 원문(MST 294127): 「다음 각 목의 어느 하나에 해당하는 지역 외의 지역의 공장용 건축물」, 「건축물(제1호에 따른 공장용 건축물은 제외한다)」. 코드는 separate-aggregate-land.ts의 calculateBaseArea가 isFactory이면 곧바로 1호로 표시하고, Step2SeparateAggregate.tsx의 공장 토글에는 지역 선택이 없다.
- **[medium]** 「해석례 검색 2회 모두 0건」이라 미확정으로 남긴 여러 건축물의 비교 단위는 행정안전부 해석으로 상당 부분 정해져 있다.
  - 고칠 내용: V-3에 부동산세제과-1292(2022.5.3.)를 근거로 적는다. 하나의 울타리 안에 여러 건축물이 위치·용도·사업현황에서 유기적으로 연결돼 있으면 전체 건축물의 시가표준액과 전체 토지의 시가표준액을 비교한다. 입력칸 안내에 「울타리 안 건축물 전체의 합계」라고 적고, 건축물 여러 동의 합산 사례를 anchor에 추가한다. 이 해석은 나목에 대한 것이므로 다목에도 같은지는 확인 필요로 남긴다.
  - 근거: mois 도메인 본문 검색 「부속토지 시가표준액 100분의 2 미달 별도합산」 7건 중 ID 422732 회답 질의2: 「울타리 내 전체 건축물의 시가표준액이 전체 토지의 시가표준액의 100분의 2에 미달하는지를 비교하여야 함」.
- **[low]** 나목을 함께 판정하면(Q-3 (a)) 과거 연도에 2%를 그대로 적용하게 된다. 구 지방세법 시행령의 기준은 3%였다. API는 과거 targetDate를 받는데 연도 구분이 계획에 없다.
  - 고칠 내용: 나목 2%의 적용 시작을 확인된 시행본으로 묶는다. 2011.5.30. 시행본에서는 2%를 확인했고, 그 전 연도는 판정하지 않고 고지한다. 다목의 첫 연도 2027은 그대로 둔다. 경계 anchor로 2011-06-01과 그 전 연도를 추가한다.
  - 근거: 영 §101①2호 나목 2011.5.30. 시행본(MST 113621)은 「100분의 2에 미달」이다. 2008년 해석 지방세운영과-676·1489가 옮긴 구 영 §131의2①은 「100분의 3에 미달」이다.
- **[low]** 화면은 공시가격 합계를 면적으로 나눠 원 미만을 버린 단가를 보낸다. 그 단가×면적을 L로 쓰면 실제 토지 시가표준액보다 최대 면적 수치만큼 작아져 2%·5% 경계 판정이 어긋날 수 있다.
  - 고칠 내용: 비율 판정의 L은 입력한 토지 공시가격 합계(publishedPrice)를 쓰거나, 단가 절사로 경계가 바뀌는 사례를 anchor로 고정한다.
  - 근거: request-body.ts의 buildSeparateAggregateItem: officialLandPrice = Math.floor(publishedTotal / landArea). 엔진은 splitByBaseArea에서 safeMultiplyArea(단가, 면적)를 쓴다.

**법령** — 지방세법 시행령 §101①2호 다목(제37060호 신설, MST 294127): 「건축물의 시가표준액이 해당 부속토지의 시가표준액의 100분의 2 이상 100분의 5 미만인 건축물의 부속토지 중 그 건축물의 바닥면적을 제외한 부속토지(법인이 소유한 토지로서 해당 건축물을 법 제85조제1항제10호에 따른 사업장으로 사용하지 않는 토지만 해당한다)」. 부칙 제7조: 시행 이후 납세의무가 성립하는 경우부터이므로 2027.6.1. 과세기준일부터다. 나목(100분의 2 미달)은 2026.6.1. 시행본에도 있다. 법 §85①10호 사업장: 「인적 설비 또는 물적 설비를 갖추고 사업 또는 사무가 이루어지는 장소」. 두 목은 2호(공장용 제외)에만 있고 1호 공장용 건축물에는 없다. 영 §103의2(철거·멸실)는 §101②의 배율만 빌려 쓰므로 나·다목이 붙지 않는다.

**현행 동작** — isSeparateAggregateLand(separate-aggregate-land.ts:198 부근~)는 허가 → 건축물 존재 → 철거 → 바닥면적×배율만 본다. 시가표준액 비율, 법인 소유, 사업장 사용을 읽는 칸이 없다. 나목도 없다. 같은 조문의 나목 판정은 양도세 쪽에만 있다(non-business-land/other-land-helpers.ts:35-36, mixed-use-commercial-site-required.ts:77-101).

**바꿀 곳**
- lib/tax-engine/property-separate-requirements.ts(602줄)에 순수 판정 leaf 추가 — 입력: 과세기준일, 공장 여부, 건축물 시가표준액 B, 부속토지 시가표준액 L, 법인 소유, 사업장 사용. 정수 비교: 나목 B×100 < L×2, 다목 B×100 ≥ L×2 그리고 B×100 < L×5
- lib/tax-engine/separate-aggregate-land.ts(739줄) 4단계 기준면적 블록 — 나·다목이면 recognizedArea=min(토지면적, 바닥면적), 나머지는 excessArea. L은 splitByBaseArea와 같은 safeMultiplyArea(공시지가, 토지면적)를 쓴다
- separate-aggregate-land.ts:57-95 타입 SeparateAggregateLandItem과 LandSeparateCheckResult에 입력 3개와 판정 echo 추가
- lib/tax-engine/property-tax-land-split.ts:50-60 transferReasonsOf — 현재 isSeparateAggregate면 무조건 area_excess다. 새 사유를 먼저 돌려준다
- lib/tax-engine/types/property.types.ts:222-262(입력), :468-478(사유 union). 793줄이라 새 타입은 별도 파일에 두고 import한다
- lib/tax-engine/property-land-split-tax.ts PROPERTY_LAND_SPLIT_TRANSFER_REASON_LABEL — Record 타입이라 사유 추가 시 라벨이 강제된다
- 값이 없으면 종전대로 계산하고 확인 필요 고지를 낸다. 입구 차단은 property-tax-5에서 한다

**새 필드**
- separateAggregateItem.buildingStandardValue — 건축물 시가표준액(원)
- separateAggregateItem.corporateOwned — 법인 소유 여부
- separateAggregateItem.usedAsWorkplace — 사업장 사용 여부(예·아니오·모름)

**문구·법령 상수·검증 목록**
- PROPERTY_SEPARATE(legal-codes/property.ts:491~)에 LOW_VALUE_BUILDING_NA 「지방세법 시행령 §101①2호 나목」, LOW_VALUE_BUILDING_DA 「… 다목」, WORKPLACE 「지방세법 §85①10호」 추가
- PROPERTY_SEPARATE_CONST에 2%·5%·적용 첫 연도 2027
- additions-local-decree.ts:309-327 §101 규칙에 다목 키워드 「100분의 2 이상 100분의 5 미만인 건축물의 부속토지」와 「법인이 소유한 토지로서 해당 건축물을 법 제85조제1항제10호에 따른 사업장으로 사용하지 않는 토지만 해당한다」 추가. 나목 키워드는 :326에 이미 있다
- 지방세법 §85는 매니페스트에 없다(grep 0건). 상수를 만들면 등록해야 커버리지 게이트를 통과한다
- separate-aggregate-land.ts 머리 주석의 판정 단계 설명 갱신

**깨질 테스트**
- 입력이 없으면 세액이 그대로라 기존 세액 anchor는 깨지지 않게 설계한다. 고지를 warnings에 넣으면 경고 배열을 통째로 비교하는 테스트가 걸릴 수 있다(__tests__/tax-engine/_helpers/separate-aggregate-nondemolished-frozen-s2.ts, building-chain-s2.anchor.test.ts). 구현 때 실행해 확인한다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PT4-A1 | 1,000㎡ × 5,000,000원/㎡ = 50억, 상업지역, 바닥 300㎡, 허가 예, 타 토지 0, 비도시. 건축물 시가표준액 1.5억(3%), 법인 소유, 사업장 아님, 2027 | 별도합산 45억 → 11,400,000, 종합합산 5억 → 1,500,000. 본세 12,900,000 · 합계 15,480,000 | 별도합산 15억 → 3,000,000, 종합합산 35억 → 12,000,000. 본세 15,000,000 · 합계 18,000,000 | 별도 15억×70%=10.5억: 2,800,000+0.5억×0.4%. 종합 35억×70%=24.5억: 250,000+23.5억×0.5%. 교육세 20%. 두 분류 세액은 현행 엔진에 각각 넣은 실측(3,000,000, 12,000,000)과 일치 |
| PT4-A2 | A1에서 건축물 1억(정확히 2%) | 12,900,000 | 15,000,000, 근거 다목 | 100분의 2 「이상」이라 다목 포함. 1억×100 = 50억×2 |
| PT4-A3 | A1에서 건축물 249,999,999원과 250,000,000원(5% 경계) | 둘 다 12,900,000 | 249,999,999원은 15,000,000 · 250,000,000원은 12,900,000 | 100분의 5 「미만」. 50억×5%=2.5억 |
| PT4-A4 | A1에서 건축물 99,999,999원(2% 미달) | 12,900,000 | 15,000,000, 근거 나목. 소유자·사업장과 무관 | 나목은 법인·사업장 요건이 없다. 개인에게도 적용할지는 Q-3 |
| PT4-A5 | A1에서 사업장으로 사용, 또는 개인 소유 | 12,900,000 | 12,900,000(불변) | 다목 괄호의 두 요건 중 하나가 불성립 |
| PT4-A6 | A1에서 과세기준일 2026-06-01 | 12,900,000 | 12,900,000(불변) | 부칙 제7조 — 시행 후 성립분부터 |
| PT4-A7 | A1에서 공장용지, 또는 철거 경로 | 기존 판정 | 불변 | 다목은 1호 공장용 건축물을 뺀 2호에만 있고, §103의2는 배율만 준용 |

### A-5 · 별도합산 제외(다목) 입력 화면과 차단 — 폼·요청·검증·결과 표시

`property-tax-5` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 「해석례 검색 2회 모두 0건」이라 미확정으로 남긴 여러 건축물의 비교 단위는 행정안전부 해석으로 상당 부분 정해져 있다.
  - 고칠 내용: V-3에 부동산세제과-1292(2022.5.3.)를 근거로 적는다. 하나의 울타리 안에 여러 건축물이 위치·용도·사업현황에서 유기적으로 연결돼 있으면 전체 건축물의 시가표준액과 전체 토지의 시가표준액을 비교한다. 입력칸 안내에 「울타리 안 건축물 전체의 합계」라고 적고, 건축물 여러 동의 합산 사례를 anchor에 추가한다. 이 해석은 나목에 대한 것이므로 다목에도 같은지는 확인 필요로 남긴다.
  - 근거: mois 도메인 본문 검색 「부속토지 시가표준액 100분의 2 미달 별도합산」 7건 중 ID 422732 회답 질의2: 「울타리 내 전체 건축물의 시가표준액이 전체 토지의 시가표준액의 100분의 2에 미달하는지를 비교하여야 함」.

**법령** — property-tax-4와 같다(영 §101①2호 나·다목, 부칙 제7조).

**현행 동작** — 별도합산 상세 화면은 토지 면적 → 공장용지 → 철거 → 허가 → 용도지역·바닥면적 순서이고 비율을 묻지 않는다. 화면은 targetDate를 보내지 않아 과세기준일이 올해 6.1.(2027-06-01)이다. 따라서 오늘부터 모든 화면 계산이 이 요건의 대상 연도다.

**바꿀 곳**
- 질문 순서(권장안): 바닥면적 다음에 건축물 시가표준액 → 비율이 2% 이상 5% 미만일 때만 법인 소유 → 예일 때만 사업장 사용. 토지면적이 바닥면적 이하이거나 공장용지·철거·허가 불성립이면 묻지 않는다
- ① components/calc/property/shared.ts:191-207 FormState와 ② :307-320 INITIAL_FORM. ③ 재산세 폼에는 별도 normalize 함수가 없다(grep 0건)
- ④⑬ components/calc/property/request-body.ts:29-58 buildSeparateAggregateItem과 lib/calc/property-separate-requirements.ts buildingWireFields — 사슬이 읽은 칸만 전송
- 엔진 사슬 propertyBuildingChain·propertyBuildingFactIssue(lib/tax-engine/property-separate-requirements.ts:423-456)를 넓혀 ⑤ 노출, ④ 전송, ⑧ 차단, ⑫ 400이 한 술어를 읽게 한다. 지금은 공장 여부와 토지가액을 받지 않아 인자를 늘려야 한다
- ⑤ 새 컴포넌트 components/calc/property/SeparateAggregateLowValueBuilding.tsx를 Step2SeparateAggregate.tsx:122 뒤에 배치. separate-sequence.ts의 칸 목록·확인 집합·낭독 문구에 새 칸 추가
- ⑥ 재산세에는 사이드바 합계가 없다(관련 심볼 grep 0건)
- ⑦ components/calc/results/PropertyLandSplitCard.tsx — 새 이관 사유 라벨 표시
- ⑧ components/calc/property/shared.ts:478-490 validateStep(2)
- ⑩ 추가 없음. ⑫ lib/validators/property-input.ts:187-224 객체에 3필드 선언(빠지면 조용히 제거된다), superRefine :582-597
- ⑭ app/api/calc/property/route.ts는 parsed.data를 그대로 넘겨 매핑 변경 없음. 날짜 필드도 없다

**새 필드**
- 폼: saBuildingStdValue, saCorporateOwned, saUsedAsWorkplace
- 와이어: separateAggregateItem.buildingStandardValue, corporateOwned, usedAsWorkplace
- 닿는 동기화 지점: ① ② ④ ⑤ ⑦ ⑧ ⑫ ⑬

**문구·법령 상수·검증 목록**
- 칸 안내: 건축물 시가표준액은 지방자치단체가 정한 과세기준일 현재 값이며 국세청 기준시가와 다르다
- 신탁재산은 법 §107②5호 후단에 따라 위탁자등이 소유한 것으로 본다는 안내. 수탁자가 법인인 것만으로 법인 소유로 답하지 않게 한다
- 금액은 CurrencyInput, 3지선다는 RadioCardGroup. 기본값 없음

**깨질 테스트**
- 사본에서 「2027년부터 비철거 건축물에 새 필수 칸」을 흉내 내 실행한 결과 7파일 35건이 실패했다(공장용지·저면적 제외를 넣지 않은 최대치)
- __tests__/api/property.route.land-split-inputs.anchor.test.ts 18건
- __tests__/components/calc/property-land-split-card.anchor.test.tsx 10건
- __tests__/components/calc/property-land-split-inputs.anchor.test.tsx 3건
- __tests__/api/property.route.separate-aggregate-required.anchor.test.ts, __tests__/calc/property-precalc-parity-grid.anchor.test.ts, __tests__/components/calc/property-shared.test.ts, __tests__/tax-engine/property/psa-su-low-fixes.anchor.test.ts 각 1건
- 대부분 과세기준일 기본값이 올해라서 깨진다. 픽스처에 새 값을 채운다
- E2E(미실행): property-separate-requirements-api.spec.ts, property-separate-building-permit.spec.ts, property-separate-sequential.spec.ts가 별도합산 비철거 흐름을 탄다
- property-building-permit-parity-grid.anchor.test.ts는 연도 격자가 2026까지라 2027과 새 칸 축을 추가한다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PT5-A1 | 폼에서 property-tax-4의 A1 값을 입력 → 요청 본문 → Zod → 엔진 | 새 키가 없어 본세 12,900,000 | 본세 15,000,000. 본문에 3필드가 실린다 | PT4-A1과 같은 식 |
| PT5-A2 | 비율 2~5%인데 법인 소유 미선택 | 통과 | ⑧ 차단과 ⑫ 400이 같은 필드·같은 문구 | ⑧↔⑫ 격자 대조 |
| PT5-A3 | 건축물 시가표준액 5% 이상으로 바꾼 뒤 남은 법인·사업장 답 | 해당 없음 | 본문에 싣지 않고 세액 12,900,000 | 사슬이 읽지 않는 칸은 전송하지 않음 |

### A-6 · 2026년 양도분 — 국세는 2026년, 지방소득세는 2027년에 신고한 경우의 안내

`local-income-5` · 크기 S · 대기: 질문 3의 사용자 결정

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 안내 대상 기간이 너무 좁다. 2026.11.1.~12.31. 양도분도 국세를 2026년에 일찍 예정신고하고 지방소득세는 2027년에 예정신고할 수 있다. 「11월 양도는 국세 기한도 2027.1.31.이라 국세 답으로 충분하다」는 근거는 기한만 보고 실제 신고일을 보지 않았다.
  - 고칠 내용: 조건을 「국세 답 아니오 + 지방소득세 예정신고기한이 2027년」으로 바꾼다. 일반 매매는 2026-09-01~12-31 양도, 부담부증여는 2026-08-01~12-31 양도다. LI5-2 기대값은 2026-08-31 없음 / 09-01 있음 / 10-31 있음 / 11-01 있음 / 12-31 있음으로 정정한다. 부담부증여 경계 2026-07-31 없음 / 08-01 있음도 추가한다. 질문 3의 「9~10월 양도분」도 「9~12월 양도분」으로 고친다.
  - 근거: 지방세법 §103의5①(MST 294261)은 국세 예정신고 「해당 신고기한에 2개월을 더한 날」까지 신고하게 한다. 부칙 §10②의 요건은 「이 법 시행 이후 제103조의5에 따른 예정신고」다. 2026-11-20 양도의 국세 기한은 2027.1.31., 지방 기한은 3월 말이라 국세 12월 신고 + 지방 2027년 신고가 가능하다. probe: 2026-10-15와 2026-11-20 모두 「아니오」이면 국세 272,560,000 · 지방 27,256,000으로 같다.

**법령** — 지방세법 부칙 §10②의 요건은 지방세법 §103의5 예정신고 또는 §103의7 확정신고이고, 그 기한은 국세 신고기한에 2개월을 더한 날이다(§103의5①·§103의7①). 국세 예정신고기한(소득세법 §105①1호)이 2026.11.30.·12.31.인 2026년 9월·10월 양도분은 지방 기한이 2027년 1월 말·2월 말이다. 부담부증여(같은 항 3호, 3개월)는 8월·9월 양도분이다.

**현행 동작** — 신고 시기 답(filedFrom2027)이 하나뿐이다. 국세를 2026년에 예정신고하고 2027년에 확정신고하지 않는 사람이 「아니오」로 답하면, 지방소득세를 2027년에 기한 안 예정신고하더라도 종전 가산율로 계산한다.

**바꿀 곳**
- 권장안(안내만): lib/calc/surcharge-relief-scope.ts:96-108 filedFrom2027NoAnswerNotice와 같은 자리에서, 「아니오」이고 위 기간의 양도이면 지방소득세 예정신고기한이 2027년이라 그때 신고하면 지방세법 부칙 §10②의 완화 대상이 될 수 있다는 줄을 더한다. 화면 줄과 PDF(FiledFrom2027PdfNote)가 같은 함수를 쓰므로 함께 나온다
- 기한 계산은 lib/calc/filing-deadline.ts의 기존 국세 기한과 transfer-tax-local-income-penalty.ts:156-164의 「2개월을 더한 날」 규칙을 재사용한다

**새 필드**
- 권장안은 없음. 별도 질문을 두는 안을 고르면 지방소득세 신고 시기 필드 1개가 생기고 ①②③④⑤⑧⑨⑩⑫⑬⑭와 증여 마법사·겸용·판정 메뉴 배선에 모두 닿는다(크기 L)

**문구·법령 상수·검증 목록**
- local-income-2의 LOCAL_SURCHARGE_RELIEF_RETRO 상수 사용

**깨질 테스트**
- __tests__/calc/sr1225-e2-filed-from-2027-no-notice.anchor.test.tsx — 고지가 늘어나는지 실행해 확인 필요(이번에 이 변경은 시험하지 않았다)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| LI5-1 | 2026-10-15 양도 2주택(과표 497,500,000), 주택 「예」·신고 「아니오」 | 국세 272,560,000 · 지방 27,256,000, 지방 신고 시기 안내 없음(같은 조건의 2026-12-31 양도 실측값) | 세액 불변 + 안내 줄 1개. 별도 질문안이면 지방 19,793,500 | 지방 기한 = 2026.12.31. + 2개월 = 2027.2.28. 별도 질문안의 값은 17,306,000 + 497,500,000 × 0.5% |
| LI5-2 | 경계(일반 매매): 2026-08-31 / 09-01 / 10-31 / 11-01 / 12-31. 부담부증여: 2026-07-31 / 08-01 | 안내 없음 | 없음 / 있음 / 있음 / 있음 / 있음. 부담부증여 없음 / 있음 | 검증 정정: 국세를 2026년에 일찍 예정신고하고 지방은 2027년에 신고할 수 있으므로 기한이 아니라 지방 신고기한 연도로 판단 |

## 2번 — 취득세

### B-1 · 2027년으로 연장된 감면·중과 제외 기한 반영(전세사기·자경농민·농업시설·국가유공자·지방 미분양·§28의2 16·18호) + 신설 추징 안내

`acquisition-1` · 크기 M

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 17호 공포본 대조가 끝났는데도 기존 테스트 주석에 「17호 본문은 2026.12.31.이다. 개정 공포본이 DB에 반영되면 대조한다」가 남는다.
  - 고칠 내용: __tests__/tax-engine/acquisition-tax/unsold-apt-2026-17ho.anchor.test.ts:12 주석을 「제37060호 §28의2 17호 2026.1.1.~2027.12.31.로 대조 완료」로 바꾼다.
  - 근거: grep으로 해당 주석을 확인했다. 시행령 제37060호 §28의2 17호 본문은 「2026년 1월 1일부터 2027년 12월 31일까지」다.

**법령** — 원문 확인(KoreanLaw). 지특법 제22178호(MST 294285, 2027.1.1. 시행): §36의4① 2029.12.31.까지, ② 추징 신설(전세사기특별법 §15의2①1·3호로 결정 취소) — 부칙 §7 「시행 이후 취득하는 전세사기피해주택에 대하여 감면받는 경우부터」. §6①② 2029.12.31.까지(④ 귀농인은 2027.12.31. 그대로). §29① 2029.12.31.까지. §33의3④ 2027.12.31.까지, ⑥ 신설(취득일부터 3년 이내 매각·증여 시 추징) — 부칙 §6 「시행 이후 취득하는 아파트」. 지방세법 시행령 제37060호(MST 294127) §28의2 16호 「2024.3.28.~2027.12.31.」, 18호 「2026.1.1.~2027.12.31.」 — 부칙 §5① 시행 이후 납세의무 성립분. 17호도 본문이 「2026.1.1.~2027.12.31.」로 공포되어, 사용자 결정으로 미리 넣은 UNSOLD_17HO_END 값과 일치한다.

**현행 동작** — 2027.1.1. 이후 취득은 모두 「감면 기한 경과」로 감면 0이 된다. 16·18호를 고르면 법인 12%로 계산하고 「2026.12.31.까지 취득분만 해당」 경고를 낸다. 감면 가능성 패널은 기한 경과 사유가 있으면 자경농지 안내를 숨긴다(ReductionPossibilityPanel.tsx:95-96). 미분양 감면 결과는 「④⑤에는 추징 규정이 없습니다」라고 안내한다(2027년 취득분에는 틀린 문구).

**바꿀 곳**
- lib/tax-engine/legal-codes/acquisition.ts:600-601 — JEONSE_FRAUD_UNTIL → 2029-12-31, :652-653 SELF_CULTIVATION_UNTIL → 2029-12-31, :252 주석. 이 파일은 795줄이라 줄을 늘리지 않는다
- lib/tax-engine/legal-codes/acquisition-agri.ts:42-43 — AGRI_FACILITY_UNTIL → 2029-12-31
- lib/tax-engine/legal-codes/acquisition-veteran-calamity.ts:9,30-31 — VETERAN_UNTIL → 2029-12-31
- lib/tax-engine/legal-codes/acquisition-regional-housing.ts:60-61 — UNSOLD_UNTIL → 2027-12-31, §33의3⑥ 상수 추가
- lib/tax-engine/acquisition-surcharge/acquired-house-exclusion.ts:241-257 — 16호·18호 until → 2027-12-31, requirement 문구, 18호 label 「(2026년)」 → 「(2026~2027년)」
- lib/tax-engine/acquisition-fixed-deduction-reductions.ts:208-225 — 취득일 2027.1.1. 이후면 §36의4② 추징 안내 추가
- lib/tax-engine/acquisition-pop-decline-reduction.ts:200, 결과 경고 「④⑤에는 추징 규정이 없습니다」 — 취득일로 갈라 2027.1.1. 이후는 ⑥ 3년 추징 안내
- 고정 연도 문구: acquisition-self-cultivation-reduction.ts:4,278-281 · acquisition-agri-reduction.ts:95 · acquisition-veteran-loan-reduction.ts:61 · acquisition-regional-housing-era.ts:13 · acquisition-veteran-calamity-era.ts:9 · acquisition-agri-era.ts:15,31
- components/calc/acquisition/Step5BirthJeonse.tsx:90,96,99 · Step5Farm.tsx:67-68,110 · Step5VeteranLoan.tsx:46,71,81 · Step5UnsoldApt.tsx:23,36,49,65 — 화면 기한 문구
- components/calc/results/acquisition/ReductionPossibilityPanel.tsx:95 — 주석의 기한
- lib/calc/acquisition-local-reduction-fields.ts:135 · acquisition-veteran-calamity-fields.ts:55 — 주석

**문구·법령 상수·검증 목록**
- lib/legal-verification/manifest/additions-local.ts:413-415 (§6 「2026년 12월 31일까지 경감한다」 → 2029), :684 (§36의4)
- additions-local-veteran-calamity.ts:4,14 (§29①)
- additions-local-regional-housing.ts:41 (§33의3④) + ⑥ 추징 키워드 추가
- additions-local-decree.ts:183-184,193 (§28의2) — 17호 어순이 바뀌어 「분양되지 않은 아파트를 2026년 1월 1일부터」가 더는 본문에 없다 → 「2026년 1월 1일부터 2027년 12월 31일까지 최초로 유상승계취득하는 아파트로서」. 16호 기한도 교체
- legal-codes/acquisition.ts:755-760 UNSOLD_17HO_END 주석 「개정 공포본이 DB에 반영되면 대조한다」 → 제37060호로 대조 완료
- legal-codes/acquisition-28-2-exclusion.ts — 표에 제37060호 행과 ADDENDA_37060 상수
- app/help/acquisition-tax/sections/MultiHouseExclusionSection.tsx:41-42 (17·18호 「2026년」), HouseCountExclusionSection.tsx:33 (「2026년 한시」)

**깨질 테스트**
- 스크래치 복사본에서 상수만 바꿔 실행해 확인(21건)
- __tests__/components/acquisition-self-cultivation-legal-basis.anchor.test.tsx:35
- __tests__/components/acquisition-veteran-calamity-card.anchor.test.tsx:58-65
- __tests__/print/acquisition-reduction-details-pdf.anchor.test.tsx:73-76
- __tests__/calc/acquisition-agri-inputs.anchor.test.ts:78-82, :223-226
- __tests__/calc/acquisition-local-reduction-inputs.anchor.test.ts:105-114, :173, :307
- __tests__/calc/acquisition-veteran-calamity-inputs.anchor.test.ts:88-92, :186, :240-243, :285-289
- __tests__/tax-engine/acquisition-tax/acquired-house-28-2-exclusion.anchor.test.ts:119-121
- __tests__/tax-engine/acquisition-tax/agri-facility-6-2.anchor.test.ts:157-161
- __tests__/tax-engine/acquisition-tax/agri-seomin-era.anchor.test.ts (§6② 시점 게이트)
- __tests__/tax-engine/acquisition-tax/birth-jeonse-reduction.anchor.test.ts:207-211
- __tests__/tax-engine/acquisition-tax/regional-housing-era.anchor.test.ts:20-24
- __tests__/tax-engine/acquisition-tax/self-cultivation-law-gap.anchor.test.ts:35-40
- __tests__/tax-engine/acquisition-tax/unsold-apt-33-3.anchor.test.ts:41-43
- __tests__/tax-engine/acquisition-tax/veteran-calamity-era.anchor.test.ts:11-15
- __tests__/tax-engine/acquisition-tax/veteran-loan-29.anchor.test.ts:102-107
- 주의: 기한 경과 단언은 지우지 말고 새 기한 다음 날(2030-01-01 · 2028-01-01)로 옮긴다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A1-1 | 전세사기피해자, 주택 매매 3억·59㎡, 취득 2027-01-01 | 감면 0, 납부 합계 3,300,000 | 감면 2,000,000, 합계 1,300,000 | 본세 3억×1%=3,000,000 > 200만 → 200만 공제. 교육세 300,000은 정액 공제라 유지. 1,000,000+300,000 |
| A1-2 | 자경농민 농지 매매 2억·3,000㎡, 취득 2027-01-01 | 감면 0, 합계 6,800,000(농특세 400,000 포함) | 감면 3,000,000, 합계 3,200,000 | 2억×3%=6,000,000×50%=3,000,000. 교육세 400,000×50%=200,000. 농특세 0(농특세법 §4 10호) |
| A1-3 | 고정식 온실 매매 1억, 자경농민, 취득 2027-01-01 | 감면 0, 합계 4,600,000 | 감면 2,000,000, 합계 2,300,000 | 4,000,000×50%. 교육세 400,000→200,000. 농특세 (2,000,000−1,000,000)×10%=100,000 |
| A1-4 | 국가유공자 대부금 1억, 주택 59㎡ 3억, 취득 2027-01-01 | 감면 0, 합계 3,300,000 | 감면 3,000,000, 합계 0 | 85㎡ 이하 주택은 대부금 초과분까지 면제(§29①1호), §29는 §177의2①2호로 최소납부 제외 |
| A1-5 | 비수도권 준공 후 미분양 아파트 4억·84㎡, 취득 2027-01-01 / 2027-12-31 | 감면 0, 합계 4,400,000 | 감면 1,000,000, 합계 3,300,000 | 4,000,000×25%=1,000,000, 교육세 400,000×25%=100,000 |
| A1-6 | 같은 아파트, 취득 2028-01-01 | 감면 0, 합계 4,400,000 | 감면 0, 합계 4,400,000(기한 경과 사유) | §33의3④ 2027.12.31.까지 |
| A1-7 | 법인 5억 비수도권 아파트 + 16호, 취득 2027-01-01 / 2027-12-31 / 2028-01-01 | 세 날 모두 본세 60,000,000 | 5,000,000 / 5,000,000 / 60,000,000 | 중과 제외 5억×1%, 기한 뒤 5억×12% |
| A1-8 | 법인 5억 + 18호, 취득 2027-06-01 | 본세 60,000,000, 합계 62,000,000 | 본세 5,000,000, 합계 5,500,000 | 5억×1% + 교육세 5억×1%×50%×20%=500,000 |

### B-2 · 시행령 §28의2 8호 재편(나목7)·라목 신설, 사후 요건 변경)과 19호 신설

`acquisition-2` · 크기 M

**법령** — 원문 확인. 지방세법 시행령 제37060호 §28의2 8호: 가목은 공공기관·지방공기업의 공익사업 중 「주택건설사업은 제외」, 나목7) 공공기관·지방공기업의 주택건설사업 신설, 라목 「도시개발법 등 개발 관련 법령에 따른 사업시행자가 토지를 조성 또는 공급하는 사업을 위하여 해당 사업구역 내에서 취득하는 주택」 신설. 단서: 가목·라목은 3년 안 멸실만, 나목5)는 2년 멸실·6년 신축(변경 없음), 나목6)은 1년 멸실·3년 신축·7년 판매(종전 5년), 그 밖은 3년 멸실·7년 신축. 19호: 공항소음방지법 §15의2 매수청구로 공항시설관리자·공항개발사업시행자가 취득하는 주택. 부칙 §5①: 원칙은 2027.1.1. 이후 납세의무 성립분. 1호 — 나목6) 7년은 2021.4.27.~2026.12.31. 멸실 목적 취득분에도 적용. 2호 — 가목 완화는 시행 전 공익사업(주택건설사업 제외) 멸실 목적 취득분에도 적용. ② 19호는 2027.1.1. 이후 성립분.

**현행 동작** — 선택지가 8_ga, 8_na_1to4, 8_na_5, 8_na_6, 8_da뿐이라 라목·나목7)·19호 취득자는 고를 호가 없어 12%로 계산된다. 나목6) 안내는 5년 판매, 가목 안내는 7년 신축까지 요구한다.

**바꿀 곳**
- lib/tax-engine/acquisition-surcharge/acquired-house-exclusion.ts:19-24 — 코드 8_na_7, 8_ra, 19 추가(from 2027-01-01, fromBasis 제37060호 부칙 §5)
- 같은 파일:53-77 demolitionClawback — 나목6)은 2021-04-27 이후 취득 전부 7년 판매. 멸실 전용(3년) 변형을 새로 두어 8_ra와 8_ga(2027.1.1. 이후, 그 전 취득은 「주택건설사업이 아닌 공익사업」이면 3년 멸실만·주택건설사업이면 종전 3년/7년)에 적용
- 같은 파일:150-155 — 8_ga 요건 문구에 2027.1.1. 이후 주택건설사업 제외(→ 나목7)) 안내
- 같은 파일:1-16 머리 주석
- components/calc/acquisition/AcquiredHouseExclusionSection.tsx:4 — 주석. 선택지는 엔진 표를 그대로 읽어 자동 반영
- 같은 표를 읽는 곳 확인: acquisition-tax-burdened.ts:170, AcquisitionSidebar.tsx:136-138, acquisition-surcharge/index.ts:338

**새 필드**
- 새 입력 필드 없음. acquiredHouseExclusion 열거값만 3개 늘어난다. Zod(lib/validators/acquisition-input.ts:626)는 같은 배열을 써서 자동 반영, normalize.ts:473은 문자열을 그대로 통과

**문구·법령 상수·검증 목록**
- additions-local-decree.ts:175-196 LOCAL_DECREE.HOUSE_SURCHARGE_EXCEPTION에 라목·나목7)·19호·「7년이 경과할 때까지 신축 주택을 판매하지 않은」 키워드 추가
- legal-codes/acquisition-28-2-exclusion.ts — ADDENDA_37060(「지방세법 시행령 대통령령 제37060호 부칙 제5조」). 기존 호와 같은 표기를 쓴다
- app/help/acquisition-tax/sections/MultiHouseExclusionSection.tsx:32 (8호 「3년 내 멸실, 7년 내 신축」), 표에 19호 행 추가

**깨질 테스트**
- __tests__/tax-engine/acquisition-tax/acquired-house-28-2-exclusion.anchor.test.ts 마지막 테스트(「나목6) 2021.4.27. 취득도 현행 단서(5년 판매)」) — 실행 확인
- 같은 파일 나목1)~4)·나목5) 테스트는 그대로 통과해야 한다(형제 경로 확인용)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A2-1 | 법인 5억 비수도권 59㎡ 매매 + 8_ra, 취득 2027-06-01 | 본세 60,000,000, 합계 62,000,000(코드가 없어 무시, 경고도 없음) | 본세 5,000,000, 합계 5,500,000, 사후 요건 「3년 멸실」만 | 5억×1%, 교육세 500,000 |
| A2-2 | 같은 조건 + 19 | 본세 60,000,000 | 본세 5,000,000 | 19호 중과 제외 |
| A2-3 | 8_ra, 취득 2026-12-31 | 본세 60,000,000 | 본세 60,000,000 + 「2027.1.1. 이후 취득분부터」 경고 | 부칙 §5① 본문 |
| A2-4 | 8_na_6, 취득 2021-04-27 / 2027-06-01 | 안내 「5년이 지날 때까지 신축 주택을 판매」 | 두 날 모두 「7년이 지날 때까지 신축 주택을 판매」 | 부칙 §5①1호 |
| A2-5 | 8_ga, 취득 2025-06-01(주택건설사업이 아닌 공익사업) / 2027-06-01 | 안내 「3년 멸실 · 7년 신축」 | 「3년 멸실」만 | 부칙 §5①2호, 개정 단서 |
| A2-6 | 8_na_7, 취득 2027-06-01 | 코드 없음 | 본세 5,000,000, 사후 요건 「3년 멸실 · 7년 신축」 | 단서 중 「가목, 나목5)·6) 및 라목 외」 |

### B-3 · 생애최초 감면 — 40세 미만 300만원 한도와 무주택 간주 사유 개정(주택)

`acquisition-3` · 크기 M

**법령** — 원문 확인. 지특법 §36의3(제22178호): ①1호 바목 「40세 미만인 사람이 취득하는 주택등」 신설(면적·지역 요건 없음, 본문 12억원 이하는 적용), 종전 라목 인구감소지역은 마목으로 이동. ② 총 감면액 300만/200만 유지. ③ 1호 상속 지분은 취득 전 또는 취득일부터 6개월 이내 처분, 2호 처분 기한 3개월 → 6개월, 7호(2027.1.1. 전 취득 오피스텔 소유·처분), 8호(전용 40㎡ 이하·시가표준 2억(수도권 4억) 이하 아파트 외 주택등을 취득 전 또는 6개월 이내 처분, 둘 이상 처분하면 제외) 신설. 기한 2028.12.31. 유지. 부칙 §4: ①~④는 시행 이후 납세의무 성립분.

**현행 동작** — 나이를 묻지 않고 소형주택·인구감소지역만 300만원 한도를 준다(acquisition-first-home-era.ts:206-235). 2027년 취득에도 인구감소지역 근거를 「라목」으로 표시하는데 개정 라목은 오피스텔이다. 도움말의 처분 기한은 3개월이다.

**바꿀 곳**
- lib/tax-engine/acquisition-first-home-era.ts:20-36 — 2027.1.1.~2028.12.31. 구간을 새로 추가, :40-42 isFirstHomeSmallTierInForce, :206-207 depopInForce에 새 구간 포함
- 같은 파일:128-145, 200-238 — isUnder40FirstHome 입력, 40세 미만이면 300만원, 사유 표시값 under_40. 2027 전 취득에 켜져 있으면 200만원 + 안내
- 같은 파일:81, 222-224 — 인구감소지역 목 표기를 취득일로 갈라 라목/마목
- lib/tax-engine/acquisition-surcharge/first-home-reduction.ts:14-20, 62-72 — 입력 전달
- lib/tax-engine/acquisition-reduction-select.ts:200-204 — 라벨 「생애최초 감면 (40세 미만 300만 한도)」
- lib/tax-engine/acquisition-surcharge/index.ts:159-167 · acquisition-tax.ts:468-473 — 입력 전달
- components/calc/acquisition/Step5.tsx:85-90, 105-115, 128-145, 165-200 — depopTierInForce와 추징 문구가 small_300_depop 한 값만 비교하므로 함께 고친다. 40세 미만 토글 추가
- components/calc/results/acquisition/ReductionPossibilityPanel.tsx:62-70 — 「소형 300만원」에 40세 미만 추가(2027.1.1. 이후)
- 상수는 새 파일 lib/tax-engine/legal-codes/acquisition-first-home.ts로 둔다(acquisition.ts 795줄)

**새 필드**
- isUnder40FirstHome(취득일 현재 40세 미만) — ① form-state.ts:171 옆 ② :562 ③ normalize.ts:173 옆 ④⑬ lib/calc/acquisition-tax-api.ts:477-485 ⑤ Step5.tsx ⑦ 결과 라벨 ⑧ 차단 없음(끄면 200만원) ⑨⑫ lib/validators/acquisition-input.ts:533 옆 ⑭ 라우트는 Zod 결과를 그대로 넘기는지 착수 때 확인. ⑥ 사이드바 금액 영향은 착수 때 화면 소비처를 확인

**문구·법령 상수·검증 목록**
- lib/legal-verification/verifier-manifest.ts:372-386 (「12억원 이하인 주택을」 → 「주택등을」)
- additions-local.ts:461-466 FIRST_HOME_JOINT_CAP(「주택등을」), :636-645 §36의3①1호에 마목·바목 추가, :656-660 FIRST_HOME_CLAWBACK(「해당 주택등을 취득한 날」)
- Step5.tsx:128-140 무주택 간주 사유 — 취득일별로 3개월/6개월, 7·8호 추가
- 2026.12.31. 이전 취득은 종전 문구를 유지한다

**깨질 테스트**
- 스크래치 복사본에서 2027 구간만 추가해 관련 154개 파일 실행 — 이 변경으로 새로 깨진 것 0건
- 안내 문구를 바꿀 때 확인할 파일: __tests__/components/acquisition-first-home-era-ui.anchor.test.tsx, __tests__/tax-engine/acquisition-tax/first-home-small-house.anchor.test.ts, reduction-review-notices.anchor.test.ts, rural-6ho-after-reduction.anchor.test.ts(모두 「라목」을 2026 취득으로 단언)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A3-1 | 40세 미만, 비수도권 아파트 59㎡ 2.8억, 취득 2027-03-02 | 감면 2,000,000, 합계 1,080,000 | 감면 2,800,000, 합계 0 | 2,800,000 ≤ 300만 → 면제. 교육세 280,000은 면제율 1로 감면(기존 사용자 결정 (가)) |
| A3-2 | 40세 미만, 수도권 84㎡ 4억, 취득 2027-01-01 | 감면 2,000,000, 합계 2,400,000 | 감면 3,000,000, 합계 1,400,000 | 4,000,000−3,000,000+교육세 400,000 |
| A3-3 | A3-2와 같고 취득 2026-12-31 | 합계 2,400,000 | 합계 2,400,000 + 2027.1.1. 이후 적용 안내 | 부칙 §4 |
| A3-4 | 40세 미만, 조정대상지역 3주택 입력 5억 84㎡, 취득 2027-03-02 | 감면 2,000,000, 합계 3,500,000 | 감면 3,000,000, 합계 2,500,000 | §13의2 배제 5억×1%=5,000,000−3,000,000+500,000 |
| A3-5 | 40세 미만, 지분 50%, 지분가액 2억, 취득 2027-03-02 | 감면 1,000,000, 합계 1,200,000 | 감면 1,500,000, 합계 700,000 | 한도 300만×0.5. 2,000,000−1,500,000+200,000 |
| A3-6 | 40세 이상, 인구감소지역 3.5억, 취득 2027-03-02 | 감면 3,000,000, 합계 850,000, 근거 라목 | 금액 같음, 근거 마목 | 목 번호 이동 |

### B-4 · 생애최초 감면 — 오피스텔(준주택)로 대상 확대

`acquisition-4` · 크기 L

**법령** — 원문 확인. 지특법 §36의3① 본문 「주택법 §2 4호 준주택 중 오피스텔」 포함, 1호 라목(전용 60㎡ 이하·취득당시가액 3억(수도권 6억) 이하 오피스텔 300만원), 산출세액은 지방세법 §11①7호나목(4%) 적용. 1호 외 오피스텔은 200만원(2호), 마목·바목도 「주택등」이라 오피스텔에 적용. 부칙 §4 시행 이후 성립분. 감면분 농특세: 농특세령 §4⑦5호 목록에 §36의3이 없고, 오피스텔은 「주택법」 주택이 아니라 서민주택 비과세 대상이 아니다(조심 2021지2081, 2022.6.20.) → 감면세액의 20% 과세.

**현행 동작** — 물건 유형이 주택이 아니면 안내 없이 감면 0(first-home-reduction.ts:22). 카드도 주택·개인만 보인다(components/calc/acquisition/shared.ts:131-133). 건물 경로는 전용면적과 수도권 여부를 묻지 않는다(Step1.tsx:98, shared.ts:211-213).

**바꿀 곳**
- lib/tax-engine/acquisition-surcharge/first-home-reduction.ts:21-22 — 2027.1.1. 이후 오피스텔로 표시한 건물 허용, 그 전 취득은 사유 안내
- lib/tax-engine/acquisition-surcharge/index.ts:625 — 주택이 아니면 계산하지 않는 조건에 오피스텔 예외
- lib/tax-engine/acquisition-first-home-era.ts:66-80 — 60㎡·3억/6억 요건 함수를 오피스텔(라목)에도 사용, 사유 문구 분리
- components/calc/acquisition/shared.ts:131-133 isFirstHomeReductionVisible, :211-213 isMetroRegionAsked — 건물·오피스텔 경로 추가(④ API, ⑧ 검증, 국가유공자 카드의 겹침 안내 lib/calc/acquisition-veteran-calamity-fields.ts:158이 함께 쓴다)
- components/calc/acquisition/Step5.tsx:102-103 — 카드 노출, 오피스텔 토글·전용면적 칸
- lib/calc/acquisition-tax-validate.ts:123-139, lib/validators/acquisition-input.ts:724-750 — 오피스텔의 면적·수도권·가액 확인
- lib/calc/acquisition-tax-api.ts:355, 477-485 — 건물일 때 전용면적·수도권 전송(민간임대 경로 acquisition-tax-api-rental.ts:64-67이 이미 실었으면 덮지 않는다)
- 공유지분 입력은 주택에만 있다(Step5.tsx 지분 토글) — 오피스텔 공동취득의 한도 비례를 위해 노출 조건을 넓힌다
- components/calc/results/acquisition/ReductionPossibilityPanel.tsx:45 — 건물은 오피스텔 여부를 몰라 안내하지 않는다(현행 유지)

**새 필드**
- isOfficetelFirstHome(건물이 주택법 §2 4호 오피스텔) — ① form-state.ts ② initial ③ normalize.ts ④⑬ acquisition-tax-api.ts ⑤ Step5.tsx ⑦ 결과 라벨 ⑧ acquisition-tax-validate.ts ⑨⑫ acquisition-input.ts ⑭ 라우트 통과 확인
- 기존 areaSqm·isMetropolitanRegion을 건물 경로에서도 사용

**문구·법령 상수·검증 목록**
- §36의3①1호 라목 키워드 「준주택 중 오피스텔」, 본문 「제11조제1항제7호나목 또는 같은 항 제8호의 세율」 추가
- 감면분 농특세 20% 과세 사유를 결과에 안내(국민주택 규모라도 오피스텔은 비과세 아님)
- lib/validators/acquisition-input.ts는 772줄이라 오피스텔 검증을 별도 파일로 빼야 800줄을 넘지 않는다

**깨질 테스트**
- 직접 단언하는 기존 테스트 없음(생애최초 테스트는 모두 물건 유형 주택). 노출 조건을 바꾸므로 __tests__/components/acquisition-first-home-era-ui.anchor.test.tsx와 단계 수를 세는 테스트를 구현 때 실행해 확인

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A4-1 | 개인 40세 이상, 비수도권 오피스텔 40㎡ 2억, 취득 2027-03-02 | 감면 0, 합계 9,200,000(본세 8,000,000·농특 400,000·교육 800,000) | 감면 3,000,000, 합계 6,500,000 | 8,000,000−3,000,000=5,000,000. 교육세 800,000 유지. 농특 부과분 (4,000,000−3,000,000)×10%=100,000. 감면분 농특 3,000,000×20%=600,000 |
| A4-2 | 비수도권 오피스텔 40㎡ 5,000만, 취득 2027-03-02 | 합계 2,300,000 | 감면 2,000,000, 합계 400,000 | 2,000,000 ≤ 300만 면제, 교육세 200,000 감면, 부과분 농특 (1,000,000−1,000,000)=0, 감면분 농특 2,000,000×20% |
| A4-3 | 40세 이상, 인구감소지역 아님, 비수도권 오피스텔 84㎡ 3억, 취득 2027-03-02 | 합계 13,800,000 | 감면 2,000,000, 합계 12,000,000 | 12,000,000−2,000,000=10,000,000 + 교육 1,200,000 + (6,000,000−2,000,000)×10%=400,000 + 2,000,000×20%=400,000 |
| A4-4 | A4-1과 같고 취득 2026-12-31 | 감면 0, 안내 없음(2027-03-02 취득에서 실측한 경로와 같은 조건) | 감면 0 + 「2027.1.1. 이후 취득분부터」 안내 | 부칙 §4 |
| A4-5 | 오피스텔 60㎡ 비수도권 3억 / 3억 1원, 40세 이상 | 감면 0 | 3억은 한도 300만원, 3억 초과는 한도 200만원 | 라목 「3억원(수도권은 6억원) 이하」 |

### B-5 · 창업중소기업 감면(§58의3) — 2029년 연장, 지역 기준 변경, 인구감소지역 면제

`acquisition-5` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[high]** 부칙 §9②를 넓게 읽었다. 종전 규정으로 돌리는 것은 「제58조의3제1항 각 호 외의 부분의 개정규정」뿐이고, 신설된 1호 단서(인구감소지역 취득 부동산 면제)는 경과조치 대상이 아니다. 문언대로면 2027년 전에 과밀억제권역 외 수도권에서 창업한 기업도 2027년에 인구감소지역 부동산을 취득하면 면제(85%) 대상이다. 계획은 이 집단을 일률 75%로 설계했다. 질문도 연천·가평 등 수도권 인구감소지역 창업자만의 문제로 좁혀 적었지만, 실제로는 용인 등에서 창업해 비수도권 인구감소지역을 취득하는 경우까지 걸린다.
  - 고칠 내용: Q-3을 「2027.1.1. 전 과밀억제권역 외 수도권 창업기업 전체」로 고치고, 부칙 문언이 「각 호 외의 부분」에 한정된다는 점을 적는다. 권고는 문언에 맞는 (b) 1호 단서 적용으로 바꾸고, 직접 해석례를 찾지 못했다는 「확인 필요」 안내를 붙인다. 1호 단서에는 별도 적용례가 없어 부칙 §1의 일반 시행일(2027.1.1.)을 따른다는 점도 적는다. anchor 추가: 과밀억제권역 밖 수도권 2026-12-31 창업·삼척 건물 10억·취득 2027-06-01 → 현행 합계 11,500,000, 단서 적용 시 6,900,000(본세 6,000,000+교육 600,000+농특 300,000).
  - 근거: 지특법 제22178호 부칙 제9조② 원문: 「… 제58조의3제1항 각 호 외의 부분의 개정규정에도 불구하고 종전의 규정에 따른다」. ①항도 「각 호 외의 부분의 개정규정」만 적는다. 2026년 시행본 ①1호에는 단서가 없어 면제 단서는 이번 신설이다. 현행값 probe: 2026-12-31 창업·10억·2027-06-01 취득 → 11,500,000.
- **[medium]** 면제로 바뀌면 §177의2①의 1년 합산 세액 칸(minTaxSameOwnerPriorTax)이 창업 카드에도 필요하다. 계획 본문에는 「합산 세액 입력 요구」가 한 줄 있지만 newFields와 14개 동기화 지점에는 빠져 있다. 지금 이 칸은 민간임대·재개발·공장이전 카드에만 나온다. 그대로 구현하면 산출세액 200만원 이하인 경우에 입력할 칸이 없다.
  - 고칠 내용: 기존 필드 minTaxSameOwnerPriorTax를 재사용 항목으로 적는다. 닿는 곳: startupFlags에 노출 플래그, Step5Startup.tsx 입력 칸, acquisition-tax-api-business-reduction.ts의 창업 분기 전송, acquisition-tax-validate-business-reduction.ts 검증. 200만원 이하·합산 200만원 초과 anchor도 추가한다.
  - 근거: grep 결과 minTaxSameOwnerPriorTax를 쓰는 화면은 Step5FactoryRelocation.tsx:247, Step5RentalBusiness.tsx:240, Step5UrbanRedevelopment.tsx:288뿐이다. StartupFlags(lib/calc/acquisition-business-reduction-fields.ts)에 해당 플래그가 없다. 지특법 §177의2①2호 제외 목록에 §58의3은 없다.

**법령** — 원문 확인. 지특법 §58의3: ① 2029.12.31.까지 「수도권 외의 지역(수도권 내 인구감소지역 포함)」에서 창업하고 「수도권 외의 지역에서 취득하는 부동산」. 1호 75% 경감, 단서로 인구감소지역 취득 부동산은 면제. ② 창업벤처는 기한만 2029.12.31.로 연장(75%, 지역 요건 없음, 면제 단서 없음). ⑦ 문언 정비. 부칙 §9①: ① 본문 개정은 시행 이후 납세의무 성립분부터, ②: 시행 전 과밀억제권역 외 수도권에서 창업한 기업은 종전 규정. 면제에는 §177의2① 적용(§58의3은 제외 목록에 없음) → 산출세액 200만원 초과면 85%. 감면분 농특세 비과세(농특세법 §4 4의2호).

**현행 동작** — 창업일 2027.1.1. 이후면 무조건 불성립(acquisition-business-era.ts:48-51). 지역은 「과밀억제권역 밖」만 묻고 취득 부동산 소재지는 묻지 않으며 감면율은 75% 하나다(acquisition-startup-reduction.ts:68-73, 106).

**바꿀 곳**
- lib/tax-engine/legal-codes/acquisition-business.ts:59-61 — SU_FOUNDED_UNTIL → 2029-12-31, 지역 기준 변경일 2027-01-01 상수
- lib/tax-engine/acquisition-startup-reduction.ts:5-9, 54-60 — 기한 문구
- 같은 파일:68-73 — 창업중소기업 지역 판정을 셋으로 가른다: (가) 취득 2026.12.31. 이전 → 현행 질문, (나) 취득 2027.1.1. 이후 + 2026.12.31. 이전 과밀억제권역 외 수도권 창업 → 종전(75%, 취득지 제한 없음), (다) 그 밖의 2027.1.1. 이후 취득 → 창업지·취득지 모두 수도권 외(수도권 인구감소지역 포함)
- 같은 파일:106-130 — 취득지가 인구감소지역이면 면제 + calcMinTax177_2(200만원 초과 85%). 산출세액 200만원 이하면 합산 세액 입력 요구
- 인구감소지역은 지정 고시 그대로 봐야 한다. classifyPopulationDeclineArea는 부산 서구 같은 광역시 자치구를 미리 뺀 세법용 집합이라 taxFilteredPopulationDeclineDesignation을 함께 확인
- lib/tax-engine/acquisition-business-era.ts:13, 47-51
- components/calc/acquisition/Step5Startup.tsx:42-66, 104-106, 124-134 — 안내와 지역 입력
- lib/calc/acquisition-business-reduction-fields.ts:108-128, acquisition-tax-api-business-reduction.ts:52-66, acquisition-tax-validate-business-reduction.ts:49-65

**새 필드**
- startupFoundedRegionCode(창업지 시군구), startupPropertyRegionCode(취득 부동산 시군구) — ①② form-state-business-reductions.ts:29-40, 77-88 ③ normalize ④⑬ acquisition-tax-api-business-reduction.ts ⑤ Step5Startup.tsx(기존 SigunguSelect 재사용) ⑦ BusinessReductionDetailCards.tsx ⑧ acquisition-tax-validate-business-reduction.ts ⑫ acquisition-input-business.ts:28-45 ⑭ 라우트 통과 확인
- 기존 startupOutsideCongestion은 종전 규정 판정용으로 유지

**문구·법령 상수·검증 목록**
- additions-local-business.ts:6 주석, :25-37 LOCAL_SPECIAL.STARTUP_58_3 키워드 3개 교체(① 기한·지역, 「수도권 외의 지역에서 취득하는 부동산」, ② 기한) + 「인구감소지역에서 취득하는 부동산에 대해서는 취득세를 면제한다」 추가
- 최소납부 근거 §177의2①을 결과 근거에 추가
- 창업벤처 안내에는 지역 기준 변경이 없음을 유지

**깨질 테스트**
- 스크래치 복사본에서 상수만 바꿔 실행해 확인
- __tests__/tax-engine/acquisition-tax/business-era.anchor.test.ts:41-45
- __tests__/tax-engine/acquisition-tax/startup-58-3.anchor.test.ts:43-46, :96-98
- 지역 입력이 필수가 되면 추가로 볼 파일: __tests__/tax-engine/acquisition-tax/business-fixtures.ts의 su() 공용 입력(2027년 취득 사례), __tests__/calc/acquisition-business-reduction-inputs.anchor.test.ts, e2e/acquisition-business-reductions.spec.ts

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A5-1 | 법인, 강릉(51150) 2027-01-04 창업, 강릉 건물 매매 10억, 취득 2027-06-01 | 감면 0, 합계 46,000,000 | 감면 30,000,000, 합계 11,500,000 | 40,000,000×75%. 교육 4,000,000→1,000,000, 농특 (20,000,000−15,000,000)×10%=500,000 |
| A5-2 | 강릉 2022-03-01 창업(청년 5년), 삼척(51230, 인구감소지역) 건물 10억, 취득 2027-02-01 | 감면 30,000,000, 합계 11,500,000 | 감면 34,000,000, 합계 6,900,000 | 면제 → §177의2 85%. 교육 4,000,000×15%=600,000, 농특 (20,000,000−17,000,000)×10%=300,000, 본세 6,000,000 |
| A5-3 | 강릉 2022-03-01 창업, 수원(41110) 건물 10억, 취득 2027-02-01 | 감면 30,000,000, 합계 11,500,000 | 감면 0, 합계 46,000,000 | 개정 ① 「수도권 외의 지역에서 취득하는 부동산」 + 부칙 §9① |
| A5-4 | 과밀억제권역 밖 수도권에서 2026-12-31 창업, 같은 지역 건물 10억, 취득 2027-06-01 | 감면 30,000,000, 합계 11,500,000 | 같음 | 부칙 §9② 종전 규정 |
| A5-5 | 과밀억제권역 밖 수도권(인구감소지역 아님)에서 2027-01-04 창업, 취득 2027-06-01 | 감면 0(기한 경과 사유) | 감면 0(수도권 창업 사유) | 개정 ① 지역 요건 |
| A5-6 | 창업벤처, 2027-01-04 창업·2027-02-01 확인, 건물 10억, 취득 2027-06-01 | 감면 0, 합계 46,000,000 | 감면 30,000,000, 합계 11,500,000 | §58의3② 75% |
| A5-7 | 창업일 2029-12-31 / 2030-01-01 | 둘 다 기한 경과 | 성립 / 기한 경과 | ①② 2029.12.31.까지 창업 |
| A5-8 | 과밀억제권역 밖 수도권 2026-12-31 창업, 삼척 건물 10억, 취득 2027-06-01 | 합계 11,500,000 | 합계 6,900,000(Q-3 권장안) | ①1호 단서 면제 → 85%. 6,000,000+600,000+300,000 |

### B-6 · 재개발 시행자의 협의·수용·매도청구 취득 감면(§74⑥ 신설)

`acquisition-6` · 크기 M

**법령** — 원문 확인. 지특법 §74⑥: 재개발사업 시행자가 도시정비법 §73① 협의, ② 수용재결 또는 매도청구소송으로 취득하는 부동산 — 2027년 100%, 2028년 75%, 2029년 50% 감면. 취득일부터 2년 이내 미착공 시 추징. 「제5항 각 호 외의 부분 본문 및 같은 항 제1호에도 불구하고」. 부칙 §12: 2026.8.13. 이후 관리처분계획인가를 받은 사업의 시행자가 2027.1.1. 이후 취득하는 부동산부터. 100%는 §177의2①의 면제(세액감면율 100%)에 해당하고 제외 목록에 §74가 없어 산출세액 200만원 초과면 85%. 농특세령 §4④는 「제74조제4항ㆍ제5항」만 열거(MST 293867 본문)해 ⑥은 비과세 목록에 없다.

**현행 동작** — 시행자 대지 조성(⑤1호)만 있어 50%로 계산한다. 2029년 취득은 기한 경과로 0이다.

**바꿀 곳**
- lib/tax-engine/types/acquisition-urban-redev.types.ts:13-16 — 호 developer_compulsory 추가(재개발 전용)
- lib/tax-engine/acquisition-urban-redev-era.ts:25-85 — 이 호의 기한 2029.12.31., 관리처분계획 인가일 필요. 인가일이 2026.8.13. 전이거나 취득이 2027.1.1. 전이면 ⑤1호 50%로 판정하고 사유 안내. ⑤ 기한 2028.12.31.은 그대로
- lib/tax-engine/acquisition-urban-redev-reduction.ts:90-130 — 연도별 율, 2027년은 exemptWithMinTax 사용, 2년 착공 추징 안내(⑤의 5년 사치성 추징 문구는 붙이지 않는다)
- lib/tax-engine/legal-codes/acquisition-urban-redev.ts:10-83 — SECTION_74_6, 기한·인가일·율 상수
- 감면분 농특세: lib/tax-engine/acquisition-urban-redev-common.ts ruralExemptBasisOf — ⑥은 8호 목록 근거를 싣지 않고 서민주택(§4 9호)만 인정, 아니면 20% 과세
- components/calc/acquisition/Step5UrbanRedevelopment.tsx:23-36, 66-100 — 선택지와 안내
- lib/calc/acquisition-urban-redev-fields.ts:69-97, 126-131 — 관리처분계획 인가일·합산 세액 칸 노출
- lib/calc/acquisition-tax-validate.ts:309 이후 — 인가일 필수
- components/calc/results/acquisition/UrbanRedevReductionDetailCard.tsx:18-22 — 라벨

**새 필드**
- 새 필드 없음. urbanRedevClause 열거값 1개 추가 — lib/validators/acquisition-input.ts:486, 타입, 화면 선택지, 결과 라벨. 기존 urbanRedevMgmtPlanDate·minTaxSameOwnerPriorTax 재사용

**문구·법령 상수·검증 목록**
- additions-local.ts §74 그룹(:577-605)에 LOCAL_SPECIAL.URBAN_REDEV_74_6 추가(「수용재결 또는 매도청구소송을 통하여 취득하는 부동산」, 연도별 율, 「2년 이내에 착공하지 아니하는 경우」). 이 파일은 777줄이라 새 매니페스트 파일로 분리
- 도시정비법 §73 등록 여부 확인(상수로 인용하면 등록 필요)

**깨질 테스트**
- 기존 §74 테스트는 ④⑤ 기한을 그대로 두면 영향 없음. 선택지 개수를 세는 __tests__/components/acquisition-urban-redev-card.anchor.test.tsx는 구현 때 확인

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A6-1 | 법인 시행자, 재개발, 사업시행계획 인가 2025-05-01, 관리처분 인가 2026-09-01, 토지 5억 협의 취득 2027-03-02 | (⑤1호로 입력) 감면 10,000,000, 합계 11,500,000 | 감면 17,000,000, 합계 6,850,000 | 20,000,000×85%. 본세 3,000,000 + 교육 2,000,000×15%=300,000 + 농특 (10,000,000−8,500,000)×10%=150,000 + 감면분 농특 17,000,000×20%=3,400,000. 감면분 농특을 비과세로 보면 3,450,000(Q-2) |
| A6-2 | A6-1과 같고 취득 2028-03-02 | 합계 11,500,000 | 감면 15,000,000, 합계 8,750,000 | 75%. 5,000,000+500,000+250,000+3,000,000 |
| A6-3 | A6-1과 같고 취득 2029-03-02 | 감면 0, 합계 23,000,000(기한 경과) | 감면 10,000,000, 합계 13,500,000 | 50%. 10,000,000+1,000,000+500,000+2,000,000 |
| A6-4 | 84㎡ 주택 5억 협의 취득 + 중과 제외 8호 나목, 2027-03-02 | 감면 2,500,000, 합계 2,750,000 | 감면 4,250,000, 합계 825,000 | 5,000,000×85%, 교육 500,000×85%=425,000. 84㎡라 감면분 농특 비과세(농특세법 §4 9호) |
| A6-5 | A6-1에서 관리처분 인가 2026-08-12 | 합계 11,500,000 | ⑤1호 50% 유지, 합계 11,500,000 + 사유 안내 | 부칙 §12(2026.8.13. 이후 인가) |
| A6-6 | 경계: 취득 2026-12-31 / 2027-12-31 / 2028-01-01 / 2028-12-31 / 2029-01-01 / 2029-12-31 / 2030-01-01 | 새 호 없음(2028.12.31.까지 50%, 그 뒤 0) | 50%(⑤) / 85% / 75% / 75% / 50% / 50% / 0 | §74⑥ 각 호 |

### B-7 · 외국에 주소를 둔 피상속인 — 상속 차량 비과세 기한과 상속 신고기한 9개월

`acquisition-7` · 크기 S

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 상속 신고기한 도움말이 빠졌다. 도움말 표는 「외국 거주 상속인: 9개월」이라고만 적어, 개정 §20①의 「피상속인이나 상속인」과 어긋난 채 남는다.
  - 고칠 내용: app/help/acquisition-tax/sections/FilingDeadlineSection.tsx:26-27을 바꿀 파일에 추가한다. 피상속인만 외국 주소인 경우는 2026.7.1. 이후 상속부터라는 점을 함께 적는다.
  - 근거: FilingDeadlineSection.tsx:27 「외국 거주 상속인: 9개월. 상속개시일 = 피상속인 사망일」. 지방세법 §20①(MST 294261): 「외국에 주소를 둔 피상속인이나 상속인이 있는 경우에는 각각 9개월」.

**법령** — 원문 확인. 지방세법 제22177호 §9⑦2호, §13⑤3·4호 단서, §20①: 「외국에 주소를 둔 피상속인이나 상속인이 있는 경우 9개월」(종전은 상속인만). 부칙 §5: 시행 전 납세의무가 성립했어도 6개월 기한이 시행일에 아직 지나지 않았으면 적용 → 피상속인만 외국 주소인 경우 상속개시 2026.7.1. 이후분(2026.6월 상속은 2026.12.31. 만료).

**현행 동작** — 차량 말소등록 기한은 상속인만 묻는다(InheritedVehicleExemptField.tsx:48-58, acquisition-inherited-vehicle-exempt.ts:66-75). 상속 신고기한은 외국 주소 여부와 무관하게 늘 6개월로 표시한다(acquisition-timing.ts:196-221). 9개월 표시 누락은 상속인 쪽도 개정 전부터 있던 공백이다.

**바꿀 곳**
- lib/tax-engine/acquisition-inherited-vehicle-exempt.ts:34-35, 66-75, 95 — 피상속인 조건 추가(상속개시 2026-07-01 이후 9개월)
- components/calc/acquisition/InheritedVehicleExemptField.tsx:45-60 — 토글 추가, 안내 문구
- lib/calc/acquisition-inherited-vehicle-fields.ts:12, 19-28 — 전송
- lib/tax-engine/acquisition-timing.ts:196-221 — 외국 주소면 9개월(피상속인만이면 2026-07-01 이후 상속부터)
- lib/tax-engine/legal-codes/acquisition.ts:628-629 — 9개월 상수(795줄 파일이라 acquisition-non-realty.ts 등 다른 상수 파일에 두는 편이 안전)
- components/calc/acquisition/Step0.tsx 상속 취득 칸 — 외국 주소 토글(Q-6에서 (a)일 때)

**새 필드**
- hasOverseasDecedent — ① form-state.ts:133 옆 ② :533 ③ normalize.ts:126 옆 ④⑬ acquisition-inherited-vehicle-fields.ts와 acquisition-tax-api.ts ⑤ 위젯 ⑦ 신고기한 표시(AcquisitionTaxResultView.tsx:444) ⑧⑫ acquisition-input.ts:419 옆 ⑭ 라우트 통과 확인. 기존 hasOverseasHeir는 차량 밖 상속에도 보내도록 넓힌다

**문구·법령 상수·검증 목록**
- additions-local-non-realty.ts:123-124 §9⑦ 키워드(「피상속인이나 상속인이 있는 경우에는 9개월」)
- additions-local.ts:159-160 §20에 9개월 문구 추가
- Step1.tsx:231의 「외국 주소 9개월」은 이미 있어 피상속인 포함만 명시

**깨질 테스트**
- __tests__/tax-engine/acquisition-tax/inherited-vehicle-exempt.anchor.test.ts:57-77과 textbook-126-pr1.anchor.test.ts:220은 새 필드가 선택값이라 그대로 통과해야 한다(코드 대조, 실행 확인은 구현 때)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A7-1 | 차령 초과 차량 상속 2026-07-15, 피상속인만 외국 주소, 말소등록 2027-03-15 | 기한 2027-02-01 경과 → 과세 | 기한 2027-04-30 → 비과세 | 7월 말일부터 9개월. 부칙 §5 |
| A7-2 | 상속 2026-06-30, 피상속인만 외국 주소, 말소등록 2027-03-15 | 기한 2026-12-31 → 과세 | 같음(과세) | 6개월 기한이 시행일 전에 끝남 |
| A7-3 | 상속 2026-06-30, 상속인이 외국 주소 | 기한 2027-03-31 | 같음 | 종전 규정으로도 9개월 |
| A7-4 | 주택 상속 2027-01-15, 피상속인 외국 주소 | 신고기한 2027-07-31 | 2027-10-31(화면은 말일이 휴일이면 다음 날) | 1월 말일부터 9개월 |

### B-8 · [문구] 고급주택 기준 안내 개정(시행령 §28④)

`acquisition-8` · 크기 S

**법령** — 원문 확인. 지방세법 시행령 제37060호 §28④: 시가표준액 9억 → 12억원 초과(1·2·4호). 단독 연면적 수도권 331㎡/비수도권 497㎡, 대지 662㎡/993㎡ 초과. 공동주택 245㎡(복층 274㎡)/368㎡(복층 411㎡) 초과 — 복층이라도 한 층이 245/368㎡를 넘으면 그 기준 적용. 공용면적 제외는 전용면적 100% + 필수공용면적까지만(시행규칙 §6의2: 주차 25㎡, 부대·주민공동시설 각 최소 10㎡). 2의2호(엘리베이터)·3호(에스컬레이터·수영장) 삭제. 부칙 §4 시행 이후 성립분. 부칙 §8: 수도권 공동주택으로 시행 전 건축허가 후 건축 중(원시취득)이거나 매매·분양계약과 계약금 지급이 증빙되면 「제28조제4항제4호의 개정규정에도 불구하고 종전의 규정」.

**현행 동작** — 엔진은 사용자가 켠 사치성 재산 선택을 그대로 믿는다. Step1.tsx:220-234 도움말은 9억원, 전국 단일 면적, 엘리베이터·수영장 기준을 싣고 「시행령 §28④는 아직 그대로」라고 적는다. 도움말을 따라 켜면 11%로 과다 계산될 수 있다. 별도 도움말 페이지 LuxuryDefinitionSection.tsx:34-39의 기준(공시가격 9억·전용 300㎡ 6억)은 개정 전 시행령과도 맞지 않는다.

**바꿀 곳**
- components/calc/acquisition/Step1.tsx:220-234 — 취득일 2027.1.1. 전후 두 기준, 부칙 §8 경과조치, 「아직 그대로」 삭제
- app/help/acquisition-tax/sections/LuxuryDefinitionSection.tsx:31-41 — 시행령 §28④ 기준으로 교체
- 엔진·입력 필드 변경 없음(Q-5에서 자동 판정을 고르면 별도 PR)

**문구·법령 상수·검증 목록**
- additions-local-decree.ts:447-454 §28 키워드에 497제곱미터·993제곱미터·「12억원을 초과하는 경우」 추가(기존 331·662는 통과)
- 시행규칙 §6의2를 상수로 인용하면 additions-local-rule.ts에 등록

**깨질 테스트**
- __tests__·e2e에서 Step1 고급주택 도움말 문구나 LuxuryDefinitionSection을 단언하는 테스트는 grep 0건

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A8-1 | 수도권 공동주택 250㎡, 실거래 10억(시가표준 12억 이하), 취득 2027-03-02 — 도움말대로 고급주택을 켠 경우와 끈 경우 | 도움말 기준(9억 초과·245㎡ 초과)이면 켜게 됨 → 본세 110,000,000, 합계 123,000,000 | 12억원 이하라 고급주택 아님 → 끈 계산 본세 30,000,000, 합계 35,000,000 | 10억×3%. 농특 2,000,000, 교육 3,000,000 |
| A8-2 | Step1 도움말 렌더 | 「9억 원 초과」「아직 그대로」 포함 | 「12억 원 초과」「497㎡」「993㎡」「368㎡」 포함, 「아직 그대로」 없음 | 시행령 §28④ 본문 |

### B-9 · [문구] 취득세 추징·요건 안내 정리(지특 §177②·§31의3②, 지방세법 §15①3호, 농업 외 소득 기준)

`acquisition-9` · 크기 S

**법령** — 원문 확인. 지특법 §177②(부칙 §15: 시행 이후 취득분): 취득 후 5년 이내 골프장·고급주택·고급오락장·고급선박이 되면 이 법에 따라 감면된 취득세 추징. ①은 지방세법 §13⑤ 인용으로 정비. 지특법 §31의3②(부칙 §4): 「실제 입주한 사실」에서 대통령령 임대주택의 건축주가 체결한 임대차계약의 임차인 입주는 제외 — 시행령 제37058호 §13의2① → §13② 각 호(도시정비법 §10·§55④, 도심복합개발법 §38③, 소규모주택정비법 §43의5 임대주택 등). 지방세법 §15①3호 단서(부칙 §7): 법인세법 §44② 합병(③ 적격 간주 제외) 후 합병등기일부터 3년 이내 §44의3③ 각 호 사유가 생기면 세율특례 배제, 시행 전 합병에도 적용(시행 전 사유 발생은 종전). 지특령 §3①3호·⑨: 농업 외 소득 기준은 농식품부장관 고시 금액 = 「농업 외의 종합소득금액 기준」(농식품부고시 제2026-89호, 2026.11.13. 시행) 4,700만원.

**현행 동작** — §177② 추징 안내는 §74 경로의 별도 5년 문구뿐이다. 합병 세율특례 결과에 3년 사후 사유 안내가 없다. 민간임대 카드는 예외 없이 「실제 입주한 사실이 없는」이라고 적는다. 자경농민 결과는 「3,700만원 조항 삭제, 확인 필요」, 귀농인 결과는 「3,700만원」을 싣는다.

**바꿀 곳**
- lib/tax-engine/acquisition-tax.ts:743-749 — 취득일 2027.1.1. 이후이고 적용된 감면이 있으면 §177② 안내 1회(함수는 작은 새 파일에 둔다. acquisition-tax.ts는 765줄). §74⑤ 5년 문구와 겹치지 않게 정리
- lib/tax-engine/acquisition-tax-rate-special.ts:251-257 또는 acquisition-tax.ts:438 — corp_merger 적용 시 3년 사후 사유 안내
- lib/tax-engine/acquisition-private-rental-reduction.ts:147, components/calc/acquisition/Step5RentalBusiness.tsx:193 — 예외 안내(2027.1.1. 이후 취득)
- lib/tax-engine/acquisition-self-cultivation-reduction.ts:143-146 — 취득일 2026.11.13. 이후 「고시 4,700만원」으로 교체(2026.11.13.~12.31. 취득의 근거는 삭제된 시행령 조항을 함께 가리키던 기간이라 문구를 나눈다)
- lib/tax-engine/acquisition-agri-reduction.ts:272 — 「영 §3⑧⑨ 3,700만원」 → 기준 금액 시점별 표기
- components/calc/acquisition/Step5Farm.tsx:260-263 — 기준 금액 표시
- components/calc/acquisition/Step5Replacement.tsx:199 — 「시·도」에 통합특별시 포함 안내(§73① 문언 정비, 판정 영향 없음)

**문구·법령 상수·검증 목록**
- additions-local.ts:648-652 §177에 「5년 이내에 해당 부동산 등이」 추가, :137-138 §15에 「합병등기일부터 3년 이내에」 추가, :509-511 §31의3에 「임차인이 입주한 사실은 제외한다」 추가(777줄 — 분리 필요)
- 지특령 §13의2①·§13②를 상수로 인용하면 additions-local-decree.ts에 등록. 지특령 §13의2는 ①이 신설되며 항 번호가 밀렸다 — 코드에서 지특령 §13의2를 인용한 곳은 grep 0건
- 농식품부 고시는 조문 검증 대상이 아니므로 주석에 고시 번호를 남긴다

**깨질 테스트**
- __tests__/tax-engine/acquisition-tax/self-cultivation-law-gap.anchor.test.ts:106-108 (「2026.11.13. 삭제」 단언)
- 경고 배열 전체를 비교하는 테스트가 있으면 §177② 안내 추가로 깨질 수 있다 — 2027년 취득 + 감면 성립 테스트를 구현 때 실행해 확인

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A9-1 | 출산·양육 등 감면 성립, 취득 2026-12-31 / 2027-01-01 | 두 날 모두 §177② 안내 없음 | 2026-12-31 없음 / 2027-01-01 있음, 세액 변화 없음 | 부칙 §15 |
| A9-2 | 법인 합병 건물 10억, 취득 2027-03-02 | 본세 20,000,000, 사후 사유 안내 없음 | 본세 20,000,000 + 3년 사후 사유 안내 | §15①3호 단서 |
| A9-3 | 자경농민 취득 2027-01-01(acquisition-1 반영 뒤) | 감면 기한 경과 | 감면 성립 + 기준 금액 4,700만원 안내 | 고시 제2026-89호 제2조① |

## 3번 — 상속·증여

### C-1 · 2027.7.1. 이후 증여의 가업승계 증여특례(조특법 §30의6) 계산 차단 — 상속 가업공제 차단과 같은 방식

`inh-gift-1` · 크기 S

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 조특법 부칙 §1 1호·§49 원문을 읽지 않았다고 미확인으로 남겼지만, 이번에 원문을 확인했다. 착수 조건으로 둘 필요가 없다.
  - 고칠 내용: unverified에서 지우고 law에 원문을 적는다. §1 1호 「제30조의6 및 제30조의7의 개정규정: 2027년 7월 1일」, §49 「2027년 7월 1일 전에 증여받은 경우 … 종전의 규정에 따른다」.
  - 근거: KoreanLaw get_law_text MST 292831, 부칙 제22152호 제1조 1호와 제49조. 잘리지 않은 앞부분에서 확인했다.

**법령** — 조특법 §30의6①③⑦(법률 제22152호, MST 292831, efYd 20270701 본문 실독). 바뀐 내용: ① 가업 요건 = 상증법 §18의2①1호 가~라목 전부(20년 이상 경영, 중소·중견, 별표 업종, 가업상속공제심사위원회 인정), 한도 = 경영 연수(1년 미만 버림)×20억, 50년 이상 1,000억. ③ 사후관리 5년→10년(상속과 달리 20~30년 경영의 가산기간은 없음). ⑦ 2개 이상 업종은 대통령령으로 안분. 공제 10억·세율 10%/20%·120억 문턱은 그대로. 조문시행일 2027.7.1.은 조문 개정이력으로 확인. 부칙 §1 1호·§49(그 전 증여는 종전 규정)는 감사 문서와 메모의 기록이며 이번에 원문을 다시 읽지 않았다.

**현행 동작** — 증여일 2027-07-01을 넣어도 2024-01-01 구간(10/20/30년 = 300/400/600억)으로 계산하고 안내가 없다. 실측: 350억·영위 15년 = 총 6,554,550,000원으로 2027-06-30과 같다. 영위기간을 비우면 10년으로 보고 특례를 적용한다.

**바꿀 곳**
- lib/calc/special-treatment-era-rule.ts:61-66 specialTreatmentEraMessage — family_business이고 증여일이 2027-07-01 이상이면 차단 문구를 돌려준다. 이 함수 한 곳이 아래 경로를 모두 덮는다(호출처 grep 확인): ⑤ GiftSpecialTreatmentSection.tsx:75, ⑧ gift-required-inputs.ts:402(주 건·동시증여 추가 건), ⑫ inheritance-gift-required-refines.ts:586
- 사전증여 행도 같은 함수를 쓴다(era-rule.ts:69 checkSpecialTreatmentEraRule): 증여 ⑧ gift-tax-form-validate-prior.ts:46·gift-required-inputs.ts:404, 상속 ⑧ inheritance-validate-items.ts:358, ⑫ prior-gift-schema.ts:169, 안내 GiftRowSpecialNotices.tsx:49 — inh-gift-4 전까지 함께 막힌다
- lib/calc/special-treatment-era-rule.ts:42 specialTreatmentBeforeEnactment는 바꾸지 않는다. 한도 누적·연령 칸이 「신설 전」 뜻으로 쓴다
- lib/tax-engine/legal-codes/inheritance-gift-tax-credit.ts:226 부근 — 개정 조문 상수 1개(FAMILY_BUSINESS_AMENDMENT_2027)와 부칙 §49 상수 1개 추가
- 시행일 상수는 lib/calc/inheritance-required-inputs.ts:398 FAMILY_BUSINESS_AMENDED_FROM과 값이 같지만 근거 법률이 다르므로 따로 둔다

**문구·법령 상수·검증 목록**
- 차단 문구는 상속 문구(inheritance-required-inputs.ts:400-401)와 같은 형식: 「2027.7.1. 이후 증여의 가업승계 과세특례는 계산하지 않습니다 … 「해당 없음」을 고르면 일반 증여세로 계산합니다」. 사전증여 행은 권할 행동이 다르므로 문구를 나눈다
- lib/legal-verification/manifest/additions-inheritance.ts에 조특법 §30의6 공포본 규칙(basis announced, announcedMst 292831) 추가. 키워드는 본문 그대로: 「경영 연수(年數, 1년 미만의 기간은 산입하지 아니한다」, 「주식등을 증여받은 날부터 10년 이내」
- 800줄 근접: additions-inheritance.ts는 779줄이라 규칙 2개면 800에 닿는다. 새 규칙은 별도 파일(additions-inheritance-amendment-2027.ts)에 둔다

**깨질 테스트**
- 없음(실측) — 저장소 사본에 이 차단을 넣고 가업승계·특례 관련 189개 파일을 실행해 2,884건 전부 통과

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| FB27-1 | 부→성년 자녀, 가업주식 350억, 영위 15년, 증여일 2027-07-01 | 총 6,554,550,000원(특례 46억 + 일반 19.5455억) | ⑧·⑫·API 모두 차단 문구, 세액 없음 | 요건 「20년 이상」 미달인데도 특례를 적용 중. 부적격이 맞다면 (350억−0.5억)×50%−4.6억 = 170.15억, 신고공제 3%를 빼면 16,504,550,000원 |
| FB27-2 | 같은 입력, 증여일 2027-06-30 | 6,554,550,000원 | 6,554,550,000원(불변) | (300억−10억): 120억×10%+170억×20% = 46억. 초과 50억: (49.5억×50%−4.6억)×97% = 19.5455억 |
| FB27-3 | 상속 사전증여 행: 가업승계, 증여일 2027-07-15, 250억, 15년 | 한도 검사 통과(null) | 차단 문구 | 개정 ① 20년 이상 요건. inh-gift-4 뒤에는 「20년 이상」 문구로 바뀐다 |
| FB27-4 | 창업자금 특례, 증여일 2027-07-15 | 차단 없음 | 차단 없음(불변) | §30의5는 이번 구분과 무관 |

### C-2 · 가업상속 납부유예 추징 — 지분 감소 전액 징수 기간 5년→10년(경영 20년대는 가산)

`inh-gift-2` · 크기 M

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[high]** 재차 납부유예(§72의2⑥)분의 지분 감소는 기간과 관계없이 감소 비율만 징수한다(법 §72의2⑦ 후단, 영 §69의3⑥). 계획대로 전액 징수 기간을 5년에서 10년 이상으로 늘리면, 지금 맞게 계산되는 「재차 유예·5년 초과 10년 이내 감소」가 전부 징수로 바뀐다. 계획은 이 문제를 개정 전부터 있던 별건으로 빼 두었지만, 이 PR이 오류 구간을 새로 넓힌다.
  - 고칠 내용: inh-gift-2 범위에 넣는다. 사유 03이고 isRenewedDeferral이면 기간을 보지 않고 B÷C를 쓴다. 경영 연수 칸도 재차 유예에는 요구하지 않는다. anchor 추가: 상속 2027-07-01·감소 2034-01-01·10%/50%·10억·재차 유예 → 현행 200,000,000, 기대 200,000,000(계획대로면 1,000,000,000). 감소 2031-01-01 → 현행 1,000,000,000, 기대 200,000,000(개정 전부터 있던 오류). 기존 5년 이내 구간까지 고치는지만 사용자에게 묻는다.
  - 근거: 법 §72의2⑦(MST 292827, efYd 20270701): 「제3항제3호가목 중 "납부유예된 세액의 전부"는 "납부유예된 세액 중 지분 감소 비율을 고려하여 … 계산한 세액"으로 보고」. 2026년 시행본도 같은 문언이다. 영 §69의3⑥은 「같은 조 제7항 후단」을 같은 산식에 연결한다. calcDeferralRecapture probe: 재차 유예 2034-01-01 → 200,000,000, 2031-01-01 → 1,000,000,000.

**법령** — 상증법 §72의2③3호 가·나목(법률 제22150호, MST 292827, efYd 20270701 본문 실독): 상속개시일부터 10년(피상속인 경영기간이 20년 이상 30년 미만이면 30년에서 경영 연수를 뺀 기간을 더함) 이내 감소는 납부유예 세액 전부, 그 뒤는 지분 감소 비율. 경영 연수는 1년 미만을 버린다(§18의2①2호가목의 정의가 §72의2에도 적용). 부칙 §1 1호·§17 실독: 2027.7.1. 전 상속은 종전 5년. 비율·이자 산식인 영 §69의3⑥⑦은 종전 그대로 쓸 수 있다. 법률만으로 구현된다.

**현행 동작** — family-business-deferral-recapture.ts:57이 상속개시일과 관계없이 5년 고정이다. 실측: 상속 2027-07-01, 지분 감소 2034-01-01(10%/50%), 유예세액 10억이면 추징 2억원. 카드에 시기 안내가 없고 page.tsx:716에서 항상 표시된다. 가업공제를 쓰지 않는 사람의 제도라 현행 가업공제 차단과 겹치지 않는다.

**바꿀 곳**
- lib/tax-engine/deductions/family-business-deferral-recapture.ts:20-37 DeferralRecaptureInput에 decedentManagementYears(정수) 추가
- 같은 파일 :50-62 ratioOf — 전액 징수 기간 함수를 분리: 2027-07-01 전 상속 5년, 이후 10 + max(0, 30 − 경영 연수)년. 비교식 「위반일 > 만료일이면 비율」은 그대로
- components/calc/inheritance/besshi-buppyo-7/BesshiBuppyo7Calculator.tsx:38-75, 추징사유 선택 뒤 — 2027-07-01 이후 상속이고 사유 03일 때만 「피상속인 경영 연수」 칸 표시. 비었거나 20 미만이면 결과를 내지 않고 이유를 보인다(20년 미만은 개정 §18의2①1호가목의 가업이 아님)
- besshi-buppyo-7-table.ts:103 bp7Notes — 적용한 전액 징수 기간과 근거를 한 줄로 적는다(서식 칸에는 쓰지 않는다)

**새 필드**
- decedentManagementYears — 이 카드 안의 지역 상태만 사용(저장소·API·Zod를 지나지 않음). 14개 지점 중 ⑤ 입력과 ⑦ 서식 주석, 엔진 input만 해당

**문구·법령 상수·검증 목록**
- 파일 머리말(:1-8)과 사유 03 안내에 5년/10년 구분을 적는다
- §72의2③ 상수와 공포본 규칙(292827)을 별도 매니페스트 파일에 추가. 키워드 「상속개시일부터 10년(피상속인의 경영기간이 20년 이상 30년 미만인 경우에는」

**깨질 테스트**
- 없음 — 저장소 사본에 기간 분기를 넣고 관련 테스트를 실행해 통과. 기존 __tests__/print/besshi-buppyo-7.anchor.test.tsx:41(「5년 이내 전부, 5년 후 B÷C」)는 2024년 상속이라 그대로 맞다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| DR-1 | 상속 2027-07-01, 경영 30년, 감소 2034-01-01, 10%/50%, 유예세액 10억 | 200,000,000 | 1,000,000,000 | 10년 이내(~2037-07-01)이므로 전부 |
| DR-2 | 상속 2027-06-30, 나머지 DR-1과 같음 | 200,000,000 | 200,000,000(불변) | 부칙 §17 종전 5년. 10억×10/50 |
| DR-3 | 상속 2027-07-01, 경영 30년, 감소 2037-07-01 / 2037-07-02 | 200,000,000 / 200,000,000 | 1,000,000,000 / 200,000,000 | 10년 경계일은 포함(현행 5년 경계와 같은 처리) |
| DR-4 | 경영 25년, 감소 2042-07-01 / 2042-07-02 | 200,000,000 / 200,000,000 | 1,000,000,000 / 200,000,000 | 10 + (30−25) = 15년 |
| DR-5 | 경영 20년, 감소 2047-07-01 / 2047-07-02 | 200,000,000 / 200,000,000 | 1,000,000,000 / 200,000,000 | 10 + (30−20) = 20년. 사본에 구현해 DR-1~5 기대값을 모두 실측했다. 이자상당액은 장래 이자율이 바뀌므로 anchor에 고정하지 않는다 |
| DR-6 | 재차 납부유예, 상속 2027-07-01, 감소 2034-01-01, 10%/50%, 유예세액 10억 | 200,000,000 | 200,000,000(불변) | 법 §72의2⑦ 후단 — 기간과 관계없이 감소 비율 |
| DR-7 | 같은 입력, 감소 2031-01-01 | 1,000,000,000 | 200,000,000 | 개정 전부터 있던 오류(Q-6) |

### C-3 · 2027.1.1. 시행 중인 증여·평가 개정의 미반영 고지(자기주식 처분·취득, 해외 상장신청)와 §18의2⑩ 검증 규칙 환원

`inh-gift-3` · 크기 S

**법령** — 상증법(법률 제22150호, MST 292827, 2027.1.1. 본문과 부칙 실독). §39③: 자기주식등 처분에 ①·② 준용, 부칙 §4로 시행 후 처분분부터. §39의2②: 자기주식등 취득에 ① 준용, 증여일은 대금지급일, 부칙 §5로 시행 후 취득분부터. 두 조문 모두 이익 계산방법을 대통령령에 위임(§39④·§39의2③). §63②4호: 해외시장 상장신청 법인의 주식, 시장·기간·방법 모두 대통령령, 부칙 §8. §18의2⑩: 소득세법 §17⑤2호 소득세 추가, 부칙 §2①로 시행 후 상속세 부과분부터. 상증령 최신본은 MST 290845(2026.10.1.)이며 §15·§29·§29의2·§57·§69의3에 새 규정이 없음을 본문으로 확인했다.

**현행 동작** — 증자·감자 이익 화면에 자기주식 처분·취득 안내가 없어 사용자가 증자·감자 칸에 넣으면 증자 산식으로 계산된다. 상장 준비 토글은 §63②1호·2호만 있다. §18의2⑩은 고지가 이미 있다(app/calc/family-business-postmgmt/page.tsx:428-432).

**바꿀 곳**
- components/calc/deemed-gift/capital-forms-shared.tsx:268 CiGiftDateEraNotice 옆에 고지 컴포넌트 1개 추가(증여일 2027-01-01 이상). 부착 위치: capital-forms.tsx:43(증자), :243(주주별 증자), :442 CapitalDecreaseFields 상단
- components/calc/inheritance/unlisted-stock-v2/PreIpoListingToggle.tsx — ToneCard 안, 토글 앞에 평가기준일 2027-01-01 이상일 때 §63②4호 미반영 고지
- lib/legal-verification/verifier-manifest.ts:226-242 — 이제 시행 중이므로 INH.FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_2027과 INH.FAMILY_BUSINESS_CGT_INCOME_TAX_17_5_2의 basis·announcedMst를 지운다(파일 주석이 지시한 작업). FAMILY_BUSINESS_AMENDMENT_2027(:218)은 2027.7.1.까지 그대로 둔다
- lib/tax-engine/legal-codes/inheritance-gift.ts:375·409 부근 — §39③, §39의2②, §63②4호 상수와 매니페스트 규칙 추가

**문구·법령 상수·검증 목록**
- 고지 예: 「2027.1.1. 이후 법인이 자기주식을 처분해 얻은 이익도 상증법 §39③에 따라 증여로 봅니다. 계산방법을 정하는 시행령이 아직 공포되지 않아 이 계산기는 계산하지 않습니다 — 확인 필요」. 취득은 증여일이 대금지급일임을 함께 적는다
- 조 제목이 「증자 등」「감자 등에 따른 이익의 증여」로 바뀌었지만 화면 라벨은 증자·감자만 계산하므로 그대로 둔다
- capital-forms.tsx는 701줄 — 부착 한 줄씩만 넣고 문구는 shared 파일에 둔다

**깨질 테스트**
- 없음 — 저장소 사본에 증자 쪽 고지를 넣고 증자·감자·상장주식·상장 준비·추징 관련 테스트를 실행해 389개 파일 중 388개 통과(1개는 원래 생략), 5,214건 통과. 상장 준비 토글과 매니페스트 변경은 실행해 보지 않았다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| NT-1 | 증자에 따른 이익 화면, 증여일 2026-12-31 / 2027-01-01 | 고지 없음 / 고지 없음 | 없음 / 자기주식 처분 고지 1건, 계산값 불변 | 부칙 §4 시행일 경계 |
| NT-2 | 감자에 따른 이익 화면, 증여일 2026-12-31 / 2027-01-01 | 없음 / 없음 | 없음 / 자기주식 취득 고지 1건, 계산값 불변 | 부칙 §5 |
| NT-3 | 비상장 정식평가, 평가기준일 2026-12-31 / 2027-01-01 | 없음 / 없음 | 없음 / §63②4호 고지 1건, 평가액 불변 | 부칙 §8 |

### C-4 · §30의6 개정 한도·요건을 연혁표에 반영하고 사전증여 행부터 연다(법률 확정분)

`inh-gift-4` · 크기 M

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 300/400/600억과 「빈칸이면 10년」을 적은 주석 위치가 일부 빠졌다. 새 구간에서 빈칸을 차단하면 이 설명이 틀리게 된다.
  - 고칠 내용: lib/calc/gift-special-treatment-facts.ts:55, lib/tax-engine/gift-tax-two-stream.ts:225, lib/tax-engine/gift-family-business-cross-era-tax.ts:22-23, lib/validators/gift-aux-schemas.ts:65, components/calc/gift-tax-form-shared.tsx:188을 목록에 더한다.
  - 근거: grep 「300억|400억|600억」 결과. 계획에는 inheritance-tax-credit.types.ts:182, inheritance-prior-gift.types.ts:208, gift-aux-schemas.ts:64, gift-tax-form-shared.tsx:187만 있다.

**법령** — 조특법 §30의6①1·2호(경영 20년 이상 50년 미만은 연수×20억, 50년 이상 1,000억, 1년 미만 버림), 공제 10억·10%·120억 초과 20%. ⑦→⑧ 창업자금 중복배제, ⑧→⑨ 추징 신고로 항 번호 이동. 모두 법률 본문만으로 정해진다. 안분(⑦)과 업종·심사 요건은 inh-gift-5로 넘긴다.

**현행 동작** — 사전증여 행 실측(2027-07-15): 25년 450억은 「한도 400억 초과」로 막힘, 50년 900억은 「한도 600억 초과」로 막힘, 15년 250억은 통과. 50년 900억의 기납부 자동값은 600억 한도로 잘려 10,600,000,000원이다.

**바꿀 곳**
- lib/tax-engine/special-treatment-eras.ts:73-93 — 2027-07-01 구간 추가. 20~50년 표(연수×20억)를 기존 limitByYears 형식으로 만들면 familyBusinessLimit(:116)은 수정 없이 동작하고 20.9년도 20년으로 처리된다(사본 실측)
- lib/tax-engine/gift-special-stream-by-type.ts:372-380 — 「10년 미만」 고정 비교와 문구를 그 구간의 최소 연수로 교체. :372의 빈칸 기본값 10년은 새 구간에 쓰면 조용히 부적격이 되므로 새 구간은 입력 필수로 한다
- lib/calc/special-treatment-era-rule.ts — :184 빈칸 10년(새 구간은 차단), :243-253 「10년 이상」 고정 문구, :285-290 구간 나열(31칸이 그대로 나열됨 → 산식 문구), :476-486 세 구간 분해(새 표를 넣으면 「10년 이상 960억」으로 표시됨 — 실측), :522-531 사전증여 안내
- 같은 파일 :478·:524 — 증여일이 비면 「연혁표 마지막 구간」을 현행으로 본다. 미래 구간을 넣으면 오늘도 개정 문구가 나오므로 오늘 날짜 기준 구간으로 바꾼다
- lib/calc/prior-gift-auto-tax-special.ts:66 — 자동값용 최대 연수 30을 50으로(주석 :120 포함)
- lib/tax-engine/gift-special-exclusion-gate.ts:51 exclusionClause — 2027-07-01 이후 §30의6⑧
- inh-gift-1의 차단을 금번 증여(동시증여 포함)로 좁히고 사전증여 행은 연다

**새 필드**
- 새 필드 없음. 기존 familyBusinessYears(금번 증여 creditInput, 사전증여 행)를 그대로 쓴다. 영향 지점: ⑤ 안내 문구, ⑧·⑫ 새 구간 빈칸 차단. ④·⑬·⑭는 이미 전달 중

**문구·법령 상수·검증 목록**
- lib/tax-engine/legal-codes/inheritance-gift-tax-credit.ts:243-252 — 중복배제 조항 상수에 2027.7.1. 이후 ⑧ 추가, 기존 ⑦은 2024.1.1.~2027.6.30.로 설명 정정
- lib/legal-verification/manifest/additions-inheritance.ts:746-749 — ⑦ 규칙은 2027.7.1. 시행본에서 항 번호가 어긋난다. 시행일에 ⑧로 바꾸는 예약 작업으로 적어 둔다
- 타입 주석의 300/400/600억 설명: inheritance-tax-credit.types.ts:182, inheritance-prior-gift.types.ts:208, gift-aux-schemas.ts:64, gift-tax-form-shared.tsx:187
- 800줄 근접: components/calc/prior-gift/GiftRowEditor.tsx 773줄 — 건드리지 않고 문구 함수만 바꾼다

**깨질 테스트**
- 없음(실측) — 저장소 사본에 구간·최소 연수·50년을 넣고 관련 189개 파일 2,884건 통과. 안내 문구 변경 뒤 다시 볼 파일: __tests__/components/prior-gift-family-business-years.test.tsx:39-40, __tests__/components/calc/special-treatment-eras-inputs.test.tsx:61(둘 다 2023~2026 문구를 고정)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| ER-1 | 사전증여 행 2027-07-15, 25년, 450억 | 차단(한도 400억) | 통과 | 25×20억 = 500억 |
| ER-2 | 사전증여 행 2027-07-15, 50년, 900억의 기납부 자동값 | 10,600,000,000 | 16,600,000,000 | (900억−10억): 120억×10%+770억×20% = 12억+154억 |
| ER-3 | 엔진 직접 호출, 금번 500억, 25년, 2027-07-01 | 10,979,550,000 | 8,600,000,000 | 한도 500억. 490억: 12억+370억×20% = 86억 |
| ER-4 | 금번 700억, 35년, 2027-07-01 (대조 2027-06-30) | 14,979,550,000 | 12,600,000,000 (2027-06-30은 14,979,550,000 불변) | 한도 700억. 690억: 12억+570억×20% = 126억 |
| ER-5 | 금번 1,000억, 49년 / 1,200억, 50년 | 29,529,550,000 / 39,229,550,000 | 18,801,400,000 / 27,829,550,000 | 49년: 980억 한도 → 182억 + (19.5억×40%−1.6억)×97% = 6.014억. 50년: 1,000억 한도 → 186억 + (199.5억×50%−4.6억)×97% = 92.2955억 |
| ER-6 | 금번 300억, 19년 / 400억, 20년 / 400억, 20.9년 | 4,600,000,000 / 6,600,000,000 / 6,600,000,000 | 14,079,550,000(특례 없음) / 6,600,000,000 / 6,600,000,000 | 19년: (299.5억×50%−4.6억)×97%. 20년·20.9년: 400억 한도, 390억 → 12억+54억 |

### C-5 · 2028.1.1. 시행분 고지 — 저평가 상장주식(§63④), 특수관계인 거래(§35③2호), 물납(§73②)과 예금 조문 번호(§63④→⑦)

`inh-gift-8` · 크기 M

**법령** — 상증법(법률 제22150호, MST 292827, efYd 20280101 본문과 부칙 실독). §63④: 최대주주등의 상장주식 평가액이 순자산가치의 80%보다 낮으면 비상장 방식으로 평가. 예외는 업종 내 주가순자산비율 순위, 밸류업 등 요건, 자본잠식, 조세회피 목적 없음 증명. ⑤는 §4①4~6호·§4② 증여에 적용 제외. §63③의 20% 할증은 ④ 평가액에도 적용(부칙 §9). §35③ 단서 2호(부칙 §3, 2028.1.1. 이후 양수·양도). §73②(부칙 §13). 순자산가치·업종 구분·대상 최대주주·특수관계인 범위가 모두 대통령령 위임이라 지금은 계산할 수 없다.

**현행 동작** — 2028년 평가기준일에도 전후 2개월 평균에 할증만 적용하고 안내가 없다. §35③ 과세제외 토글을 켜면 0원이다(실측: 시가 20억, 대가 10억, 특수관계인 → 토글 켜짐 0원, 꺼짐 7억원).

**바꿀 곳**
- lib/tax-engine/property-valuation/max-shareholder-premium-era.ts:344 뒤 — 상장주식이고 평가기준일 2028-01-01 이상이면 §63④ 미반영 고지. listed-stock.ts:314와 stock-market-value-premium.ts:104를 거쳐 결과 경고로 나온다. 할증 0%인 중소기업도 호출된다
- components/calc/inheritance/shared/MaxShareholderEraNotice.tsx — 입력 단계에 같은 문구
- components/calc/deemed-gift/shared.tsx:374-381 — 특수관계인이고 거래일 2028-01-01 이상이며 과세제외를 켰을 때 §35③ 단서 2호 고지
- components/calc/results/payment-in-kind/PaymentInKindCard.tsx:259 부근 — 상속개시일 2028-01-01 이상이고 상장주식이 있으면 §73② 안내
- 예금 조문 번호: lib/tax-engine/legal-codes/inheritance-gift-valuation.ts:38, lib/calc/inheritance-validate-items.ts:175-187, lib/validators/estate-item-schema.ts:247-249, EstateBodyFinancial.tsx:51·131·149·165·206·290, EstateBodyFinancialFund.tsx:31 — 평가기준일에 따라 ④/⑦

**문구·법령 상수·검증 목록**
- §63④·§35③2호·§73② 공포본 규칙(292827) 추가
- 2028.1.1. 이후 작업: 공포본 규칙을 시행본 대조로 환원
- components/calc/results/InheritanceTaxResultView.tsx는 696줄 — 물납 안내는 카드 안에만 넣는다

**깨질 테스트**
- 없음 — 저장소 사본에 상장주식 2028 고지를 넣고 관련 테스트를 실행해 통과(inh-gift-3과 같은 실행). 나머지 고지와 예금 번호 변경은 실행하지 않았다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| LV-1 | 상장주식, 최대주주, 평가기준일 2027-12-31 / 2028-01-01 | 고지 없음 / 없음 | 없음 / §63④ 고지 1건, 평가액 불변 | 부칙 §9 경계 |
| LV-2 | 특수관계인 저가양수, 시가 20억, 대가 10억, 과세제외 켜짐, 2027-12-31 / 2028-01-01 | 0 / 0, 고지 없음 | 0 / 0 + 고지 | 부칙 §3. 단서 2호에 해당하면 20억−10억−min(6억, 3억) = 7억원이라는 점을 고지에 적는다 |
| LV-3 | 예금 평가 안내의 조문 번호, 평가기준일 2027-12-31 / 2028-01-01 | §63④ / §63④ | §63④ / §63⑦, 평가액 불변 | §63④~⑥ 신설로 예금 조항이 ⑦로 이동(부칙 §1 2호) |

## 5번 — 2028년 이후 시행분: 지금 넣을 고지

### D-1 · 지특법 §167의7(2028년 매입임대아파트 지방소득세 중과 특례) 고지와 검증 등록 — 세액 불변

`local-income-3` · 크기 S

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** purchased_rental_apartment 고지는 2027.1.1. 양도분부터 나온다. 지특법 §167의7은 2028.1.1. 시행이므로 2027년 양도분에 같은 문장을 붙이면 적용되지 않는 규정을 안내하게 된다. anchor도 2028년 사례뿐이다.
  - 고칠 내용: 추가 문장은 2028.1.1. 이후 양도일 때만 붙인다. 경계 anchor 2027-12-31(문장 없음)과 2028-01-01(문장 있음)을 추가한다.
  - 근거: 지특법 제22178호 부칙 §1 3호: 「제167조의7의 개정규정: 2028년 1월 1일」. amendment-2027-notice.ts의 발동 조건은 t >= Y2027 && f.longTermRentalRelief다.

**법령** — 지방세특례제한법 §167의7 신설(법률 제22178호, 부칙 §1 3호로 2028.1.1. 시행). ① 조특법 §97의11①에 따라 매입임대아파트를 양도하는 거주자의 주택이 지방세법 §103의3⑩ 각 호에 해당하면 +1천분의 10(3·4호 1천분의 15). ③ 세무서에 조특법 §97의11⑨ 신청을 하면 지방소득세 특례도 함께 신청한 것으로 본다.

**현행 동작** — 결과 고지 purchased_rental_apartment(amendment-2027-notice.ts:283-299)가 조특법 특례만 말하고 지방소득세는 언급하지 않는다. lib·app·components 어디에도 지특법 §167의7 인용이 없다.

**바꿀 곳**
- lib/tax-engine/data/amendment-2027-notice.ts:283-299 — 개인지방소득세 중과 가산율 특례(2028.1.1. 시행)가 있고 이 계산은 반영하지 않았다는 문장을 더한다
- 국세 §97의11 담당 PR이 같은 문자열을 고치면 그 PR에 합친다

**문구·법령 상수·검증 목록**
- legal-codes/transfer-amendment-2027.ts에 LOCAL_PURCHASED_RENTAL_APARTMENT 「지방세특례제한법 §167의7」 추가
- additions-transfer-amendment-2027.ts에 basis: announced, announcedMst: 294285로 등록. 키워드: 「제97조의11제1항에 따라 매입임대아파트를 양도하는 경우로서」, 「1천분의 15)을 더한 세율을 적용한다」. 2028.1.1. 이후 PR-16b에서 enforced로 되돌릴 목록에 추가

**깨질 테스트**
- 시험 패치를 돌리지 않았다. 예상 지점은 __tests__/tax-engine/transfer-tax/amendment-2027-notice.anchor.test.ts의 「감면·장기임대·분양권·용도변경」과 __tests__/calc/amendment-2027-form-notices.anchor.test.ts이며 착수 때 실행해 확인한다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| LI3-1 | 2028-06-01 양도, §97의3 선택 주택의 결과 고지 | 조특법 특례 문장만 있음 | 지방세특례제한법 §167의7 문장 포함, 세액 전부 불변 | 문구 전용 PR이라 세액 산식 없음. 전후 totalTax가 같은지 단언한다 |

### D-1 · 고지(부동산): §30의8② 기업승계 · §97의11⑥ 매입임대아파트(지특법 §167의7 포함) · §97의12② 대체주택

`new-2028-2029-1` · 크기 S

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[high]** assetClassOf(input) === "other"로 판정하면 주택에 딸린 토지 카드에도 기업승계 고지가 뜬다. assetClassOf는 주택 부수토지와 배율 초과 토지를 "other"로 바꿔 돌려주기 때문이다. 질문 3의 권장안(주택이 아닌 건물과 그 딸린 토지)과 어긋난다. 화면 쪽(assetClass === "other")은 토지를 "land"로 두므로 입력 화면과 결과도 서로 달라진다.
  - 고칠 내용: 엔진 쪽 조건을 「amendment2027AssetClassOf(input.propertyType) === "other" 또는 (propertyType이 land이고 lawChangeNoticeFacts.partOfBuildingSale이 참)」으로 바꾸고, landNature "appurtenant_to_housing"과 oneHouseUnitRole이 있는 카드는 제외한다. 겸용 카드의 주택 부수토지도 partOfBuildingSale을 달고 나오므로 상가 파트만 가르는 표지가 필요하다. 2028-06-01 양도로 landNature appurtenant_to_housing과 oneHouseUnitRole appurtenant_excess는 고지 없음 anchor를 추가한다.
  - 근거: transfer-amendment-2027.ts:82-91의 isPart 조건 네 가지가 모두 "other"로 바뀐다. amendment-2027-form-facts.ts는 amendment2027AssetClassOf(primaryEnginePropertyType(asset))를 그대로 쓴다. mixed-use-part-cards.ts:368은 파트 카드에 partOfBuildingSale: true를 일괄로 싣는다.
- **[medium]** 겸용주택 단건은 자산 종류가 housing이라 상가분이 있어도 기업승계 고지가 없는데, 같은 물건을 함께 양도하면 카드로 갈라져 고지가 뜬다. 조사자가 깨진다고 적은 테스트 2건(겸용 함께 양도)이 이 불일치를 드러내는데, 기대값 갱신으로만 처리하려 한다.
  - 고칠 내용: 겸용 단건에서도 상가 파트가 있으면 같은 고지를 싣거나, 함께 양도의 겸용 상가 카드에서도 빼서 두 경로를 맞춘다. 어느 쪽인지 질문 3의 선택지에 한 줄로 넣는다.
  - 근거: amendment2027AssetClassOf("mixed-use-house")는 "housing"이다. mixed-use-part-cards.ts:366 주석은 「겸용 단건 결과와 같은 고지가 나오게 카드가 잃는 사실을 싣는다」고 적고 있다. 해당 테스트는 transfer.route.amendment-2027.anchor.test.ts:75·:84다.
- **[low]** 2026-12-31 대조군을 실측하지 않았고, N1-3은 세율표를 무엇으로 쓰느냐에 따라 결과가 비과세로 바뀐다.
  - 고칠 내용: N1-3 2026-12-31은 212,560,000 · [surcharge_relief]. 반드시 loadFallbackTransferRates를 쓴다고 명시한다. N8-3 2026-12-31은 298,500,000 · 고지 없음.
  - 근거: 직접 실행: loadFallbackTransferRates로는 2026-06-01~2027-06-01 모두 212,560,000(multi_house_2). makeMockRates로는 같은 입력이 모두 「1세대1주택 비과세」 0이다.

**법령** — 원문 확인(KoreanLaw MCP).
① 조특법 §30의8②: 소득세법 적용 기업의 사업용 자산을 2028.1.1.~2030.12.31. 기업승계를 위해 양도하면 양도소득세 20% 감면, 한도 경영 연수×5천만원. 부칙(제22152호) §1 2호·§13①로 2028.1.1. 이후 양도분부터. 사업용 자산의 범위·비율, 「기업승계」의 정의, 20년 경영 산정은 대통령령 위임(조특령 MST 293949에 후속 개정 없음).
② 조특법 §97의11⑥⑦: 공공지원민간임대·공공매입임대로 공급하려는 자에게 양도하면 2027년 25%(거주자별 한도 2억원), 2028년 15%(1억원). ①③은 2028년 적용기간 중 가산율 10·15%p와 §95② 공제. 대상 주택과 양수인은 대통령령 위임. 시행은 ①⑥⑦이 2027.1.1., ③④가 2028.1.1.(부칙 §1 2호).
③ 지특법 §167의7①(제22178호, 2028.1.1. 시행): §97의11①로 양도하는 매입임대아파트의 개인지방소득세 가산율 1%p(지방세법 §103의3⑩3·4호는 1.5%p).
④ 조특법 §97의12②(2027.1.1. 시행): 현물보상분양권 보유 세대가 사업 시행기간 중 거주하려고 취득한 주택을 대통령령 요건을 갖춰 양도하면 §89② 단서를 갖춘 것으로 보아 비과세.

**현행 동작** — 엔진 실측(npx tsx).
- 상가건물(양도 20억, 취득 10억, 2005년 취득)은 2027-12-31·2028-01-01·2030-12-31·2031-01-01 모두 산출세액 257,010,000, 고지 0건.
- 조정대상지역 2주택(10억/5억, 감면 미선택) 2027-06-01은 272,560,000에 `surcharge_relief`만 뜬다. `purchased_rental_apartment`는 `f.longTermRentalRelief`가 있을 때만 발동한다(amendment-2027-notice.ts:283).
- 1주택+분양권 세대의 주택 양도 2027-06-01은 212,560,000에 `surcharge_relief`만 뜬다. `compensation_presale_right`는 분양권 자체를 양도할 때만 발동한다(:299).
- 지특법 §167의7은 코드와 고지에 없다.

**바꿀 곳**
- lib/tax-engine/data/amendment-2027-notice.ts:36-52 — `Amendment2027NoticeId`에 `business_succession` 추가
- lib/tax-engine/data/amendment-2027-notice.ts:72-108 — `Amendment2027Facts`에 `isBusinessBuilding?`·`isRegulatedArea?`·`holdsPresaleRight?` 추가. 비우면 고지하지 않는다
- lib/tax-engine/data/amendment-2027-notice.ts:283-297 — `purchased_rental_apartment`에 세 번째 분기: 감면 미선택 · 2027~2028년 양도 · 과세 주택 · 1주택 아님 · 조정대상지역. 같은 id라 `longTermRentalRelief`가 있으면 기존 문구를 쓴다. 2028년 문구에는 지방소득세 가산율 1%p·1.5%p를 덧붙인다
- lib/tax-engine/data/amendment-2027-notice.ts:299-307 — `compensation_presale_right`에 분양권 보유 세대의 주택 양도 분기 추가(같은 id, 다른 문구)
- lib/tax-engine/data/amendment-2027-notice.ts:307 뒤 — `business_succession` 블록. 양도일 [2028-01-01, 2031-01-01), `isBusinessBuilding`, 양도차익 있음
- lib/tax-engine/transfer-amendment-2027.ts:119-146 `amendment2027NoticesForTransfer` — 세 사실을 싣는다. `isBusinessBuilding`은 `assetClassOf(input) === "other"`, `holdsPresaleRight`는 presale_right 중 `isHouseCountedRight`(long-residence-basic-deduction.ts:94)
- lib/calc/amendment-2027-form-facts.ts:165-189 `amendment2027FormFacts` — 같은 사실을 폼에서 만든다. `regulated`와 `heldRightsForEngine(view)`가 이미 있다
- app/calc/transfer-tax/steps/Step5.tsx:664 — `Amendment2027NoticeCard` ids에 `business_succession` 추가
- app/calc/transfer-tax/steps/Step4.tsx:523 — ids에 `compensation_presale_right` 추가. 지금은 이 id를 그리는 입력 카드가 없고 양도일 배너와 결과에만 나온다
- 표시 네 위치는 기존 배선을 그대로 쓴다: 양도일 배너 `collectStepWarnings`(lib/calc/transfer-tax-validate.ts:670) · 입력 카드 `Amendment2027NoticeCard.tsx` · 결과 `CalculationWarningsCard` · PDF `lib/pdf/sections/transfer-confirm-notes.tsx`
- 새 사실은 계산기 어댑터 두 곳만 채운다. 비사업용 토지 판정(app/api/calc/non-business-land-judgment/route.ts:92)과 cross-104-5 route가 `assetClass: "other"`를 넘기므로 `assetClass`만으로 발동시키면 그 결과에 기업승계 고지가 샌다
- `CURRENT_LAW_REVISION_LEVEL`은 올리지 않는다(세액 불변)

**새 필드**
- 사용자 입력 필드 없음. 고지 판정용 내부 사실 3개(`isBusinessBuilding`, `isRegulatedArea`, `holdsPresaleRight`)만 추가하므로 14개 지점 중 ⑤(카드 ids)와 결과 고지만 닿는다

**문구·법령 상수·검증 목록**
- lib/tax-engine/legal-codes/transfer-amendment-2027.ts — `BUSINESS_SUCCESSION: "조특법 §30의8"`, `LOCAL_PURCHASED_RENTAL: "지방세특례제한법 §167의7"` 추가
- lib/legal-verification/manifest/additions-transfer-amendment-2027.ts — 두 규칙을 `basis: "announced"`로 등록(announcedMst 292831 · 294285). 키워드 후보: 「2028년 1월 1일부터 2030년 12월 31일까지」·「양도소득세의 100분의 20에 상당하는 세액」 / 「제97조의11제1항에 따라 매입임대아파트를 양도하는 경우」·「1천분의 10」. 2028.1.1. 뒤 enforced로 되돌린다
- 문구 초안(§30의8②): 「60세 이상이고 20년 이상 경영한 사업자가 기업승계를 위해 사업용 자산을 양도하면 양도소득세의 20%를 감면하는 규정이 신설됐습니다(2028~2030년 양도, 한도 경영 연수 × 5천만원). 사업용 자산의 범위와 기업승계의 요건을 정하는 시행령이 공포되지 않아 이 계산은 감면을 반영하지 않습니다.」
- 문구 초안(§97의12②): 「도심 공공주택 복합사업 등에서 현물보상으로 받은 분양권을 보유한 세대가 사업 시행기간 중 거주하려고 취득한 주택을 양도하면, 일정한 요건을 갖춘 경우 1세대1주택 비과세를 적용합니다. 이 계산은 보유한 분양권을 일반 분양권으로 보고 계산합니다.」
- docs/00-pm/transfer-2027-amendment.plan.md §6.1 고지 표(320행) 갱신

**깨질 테스트**
- 스크래치 사본에 시제품을 넣고 관련 vitest 27,257건을 실행해 확인. PR 1·2를 합쳐 21건 실패했고 그중 16건이 이 PR 몫이다
- __tests__/api/transfer.route.amendment-2027.anchor.test.ts 3건 — 일반건물 고지 없음 · 겸용(함께 양도) · 겸용 일부 용도변경(함께 양도). 원인 business_succession
- __tests__/calc/amendment-2027-form-notices.anchor.test.ts 4건 — 「상가 2027·2028년에는 고지가 없다」·「일반건물 주택→상가」(business_succession), 「2026-05-09 → 2027년 완화」·「중과 완화는 … 질문 안내로」(purchased_rental_apartment)
- __tests__/tax-engine/transfer-tax/amendment-2027-notice.anchor.test.ts 4건 — 「다주택 중과」·「집계 2028년」(purchased_rental_apartment), 「상가 건물 …」·「건물·주택에 딸린 토지 카드」(business_succession)
- __tests__/calc/amendment-2027-judgment-menus.anchor.test.tsx 1건 — 다주택 중과 시뮬레이션 화면(purchased_rental_apartment)
- __tests__/components/amendment-2027-result-notices.anchor.test.tsx 4건 — 단건 2 · 다건 1 · 일괄 1(purchased_rental_apartment)
- E2E(코드로 확인, 실행 안 함): e2e/transfer-amendment-2027-notice.spec.ts:46의 미반영 배너 `toHaveCount(0)`이 깨진다. 강남 2주택 2027-06-01에 배너가 뜨게 된다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N1-1 | 상가건물, 양도 20억·취득 10억, 2005-01-01 취득, 양도 2027-12-31 / 2028-01-01 / 2030-12-31 / 2031-01-01 | 네 날짜 모두 산출세액 257,010,000 · 고지 [] | 산출세액 257,010,000 불변. 고지는 [] / [business_succession] / [business_succession] / [] | §30의8② 「2028년 1월 1일부터 2030년 12월 31일까지」. 차익 10억 × (1−30%) − 250만 = 697,500,000 × 42% − 35,940,000 = 257,010,000 |
| N1-2 | 조정대상지역 2주택, 양도 10억·취득 5억, 감면 미선택, 양도 2026-11-30 / 2027-06-01 / 2028-06-01 / 2029-06-01 | 272,560,000 · 고지 [surcharge_relief] / [surcharge_relief] / [surcharge_relief] / [] | 272,560,000 불변. 2027·2028년에만 purchased_rental_apartment가 추가되고, 2028년 문구에만 지방소득세 가산율이 들어간다 | §97의11⑥ 감면 기간은 2027~2028년, 지특법 §167의7은 2028.1.1. 시행. 497,500,000 × 60% − 25,940,000 = 272,560,000 |
| N1-3 | 1주택(2023-01-01 취득, 10억/6억, 거주 48개월, 강남) + 분양권 1개(2022-01-01 취득), 양도 2026-12-31 / 2027-06-01 | 2027-06-01: 212,560,000 · [surcharge_relief]. 2026-12-31 대조군은 실측하지 않았다 | 2027-06-01: 212,560,000 · [surcharge_relief, compensation_presale_right]. 2026-12-31은 compensation_presale_right 없음 | §97의12는 부칙 §1 본문에 따라 2027.1.1. 시행. 397,500,000 × 60% − 25,940,000 = 212,560,000 |
| N1-4 | 비사업용 토지 판정 메뉴 · §104⑤ 합산 route, 양도 2028-06-01 | non_business_land만 표시 | 변화 없음(business_succession 없음) | 두 route는 `isBusinessBuilding`을 넘기지 않는다 |

### D-2 · 고지(주식): §94①3호 후단 국외·기타자산 주식 · §30의8① 기업승계 · 기타자산 주식의 재입국 취득가액 · 국외주식 재입국(2032)

`new-2028-2029-2` · 크기 S

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** §17②1호의2 단서 가목·나목을 나란히 적어, 나목(포괄적 교환·이전의 주식매수청구권) 거래도 양도소득에 남는 것처럼 읽힌다. 후단이 인용하는 것은 가목뿐이다.
  - 고칠 내용: 「후단은 §17②1호의2 가목(증권시장·다자간매매체결회사)에 따라 의제배당으로 보지 않는 주식등의 양도소득으로 한정한다」로 고친다. 고지 문구에 나목 거래를 양도소득의 예로 들지 않는다.
  - 근거: 소득세법 §94①3호 후단 원문(MST 292829): 「제17조제2항제1호의2가목에 따라 의제배당으로 보지 아니하는 해당 주식등의 양도로 발생하는 소득으로 한정한다」.

**법령** — 원문 확인(KoreanLaw MCP).
- 소득세법 §94①3호 후단은 가~다목 전부에 붙는다(다목 = 국외주식). 부칙(제22151호) §4②로 2027.1.1. 이후 자기주식을 취득하는 경우부터.
- §17②1호의2 본문은 「법인이 자기주식등을 취득함에 따라」로 주식 종류를 가리지 않는다. 단서 가목(증권시장·다자간매매체결회사), 나목(§94①3호가목2) 해당 주식의 매수청구권).
- §94②는 3호와 4호에 모두 해당하면 4호를 적용한다. 후단은 3호에만 있어 기타자산 주식에 미치는지 법문만으로 정해지지 않는다.
- 조특법 §30의8①: 최대주주·60세 이상·20년 경영 거주자의 주식 양도 20% 감면, 2028~2030년 양도. 비율·소득 계산·기업승계 정의는 대통령령.
- 소득세법 §118의17⑤와 부칙 §15: 2027.1.1. 이후 재입국분. §118의9①(법률 제21221호)은 2027.1.1. 이후 출국분부터 국외주식(다목)을 포함하고 기타자산 다·라목도 대상이다.

**현행 동작** — `withStockAmendment2027Notices`(stock-amendment-2027.ts:29)가 국내 7개 분류(:18)에만 자기주식·재입국 고지를 싣는다.
- 국외주식은 단건에서 먼저 반환되고(stock-transfer-tax.ts:95-97) 다종목에서는 분류로 걸러져 고지 0건이다. 기존 anchor가 이 동작을 고정하고 있다.
- 기타자산 주식은 2028년 9호 가산율 고지만 나온다. 재입국 입력 카드는 열리는데(stock-exit-tax-reentry-form.ts:31) 입력하지 않았을 때의 고지가 없다.
- 비상장 대주주 2028년 양도에는 §30의8 고지가 없다.

**바꿀 곳**
- lib/tax-engine/data/amendment-2027-notice.ts:352-390 `stockAmendment2027Notices` — 인자 `isDomesticStock`에 `stockKind?: "foreign" | "other_asset"`와 `mayBeBusinessSuccession?`을 더한다. 국외·기타자산 자기주식 고지는 새 id `treasury_stock_foreign`·`treasury_stock_other_asset`(머리표 「확인 필요」)로 둔다. `mergeAmendment2027Notices`(:393)가 id당 첫 문구만 남기므로 국내용과 id를 나눠야 한다
- lib/tax-engine/data/amendment-2027-notice.ts:370 — `exit_tax_reentry`를 기타자산(다·라목) 주식에도 싣는다(2027-01-01부터). 국외주식은 2032-01-02 양도부터 싣고 「이 계산은 반영하지 않습니다」로 적는다
- lib/tax-engine/stock-transfer/stock-amendment-2027.ts:18-37 — 분류를 나눈다. other_asset_block_shareholder(_nbl)·other_asset_heavy_re(_nbl) = 기타자산, foreign_stock = 국외. 회원권(other_asset_facility_right)·out_of_scope_foreign·exit_tax·장내 소액주주는 제외. 기업승계 대상은 listed_major·unlisted_major·위 기타자산 4종
- lib/tax-engine/stock-transfer/foreign-stock-resolved.ts:15-22 `calculateForeignStockTaxResolved` — 단건 국외 결과에 고지를 싣는다. stock-transfer-tax.ts가 748줄이라 배선을 여기 둔다. 납세의무 없음(`not_liable`)에는 싣지 않는다
- lib/tax-engine/stock-transfer/types/foreign-stock.types.ts:416 — `ForeignStockResult`에 `lawChangeNotices?` 추가
- components/calc/results/ForeignStockResultCard.tsx:415 — `CalculationWarningsCard`로 고지를 그린다(현재 440줄)
- lib/tax-engine/stock-transfer/stock-amendment-2027.ts:4-5 주석(「국외주식은 걸러진다」)을 새 동작에 맞춘다
- app/api/calc/cross-104-5/route.ts:74는 새 인자를 넘기지 않으므로 그대로 둔다

**새 필드**
- 없음. 결과 타입 `ForeignStockResult.lawChangeNotices?`만 추가(⑦)

**문구·법령 상수·검증 목록**
- legal-codes/transfer-amendment-2027.ts — `TREASURY_STOCK_DEEMED_DIVIDEND: "소득세법 §17 ②"` 추가. 현행 시행 조문이라 manifest 규칙에 basis 없음. 키워드 후보 「법인이 자기주식등을 취득함에 따라 주주ㆍ사원이나 출자자가 해당 법인으로부터 취득하는 금전」
- `BUSINESS_SUCCESSION`은 PR new-2028-2029-1에서 만든 상수를 쓴다. 이 PR을 먼저 내면 여기서 등록한다
- 기타자산 문구 초안: 「2027.1.1. 이후 발행법인이 자기주식으로 취득하는 주식은 원칙적으로 의제배당으로 봅니다(소득세법 §17②1호의2). 기타자산에 해당하는 주식에도 양도소득에서 빼는 규정(§94①3호 후단)이 적용되는지는 분명하지 않아 확인이 필요합니다. 이 계산은 양도소득으로 계산합니다.」
- 국외 문구는 외국법인의 자기주식 취득에 §17②1호의2가 적용되는지를 확인 필요로 적는다
- 주식 결과에는 PDF와 입력 배너 경로가 없어(lib/pdf에 주식양도 결과 경로 없음) 표시 위치는 결과 화면뿐이다

**깨질 테스트**
- __tests__/calc/amendment-2027-stock-transfer.anchor.test.tsx 5건(시제품 실행으로 확인): 「9호 주식 2027-12-31 없음」·「기타자산(1호 세율)·장내 소액주주·국외주식에는 없다」·「합산 결과에 같은 항목은 한 번 — 국외 종목에는 싣지 않는다」·「2026년 합산·국외만 합산에는 없다」·「결과 화면은 합산 요약까지 … 한 번」. 장내 소액주주와 2026년 무고지 단언은 남긴다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N2-1 | 국외주식(US) 단건 100주, 양도 2026-12-31 / 2027-01-01 | 기존 anchor로 2027-06-01 고지 키 없음 확인. 2026-12-31은 실측하지 않았다 | 세액 불변. 2026-12-31 키 없음 / 2027-01-01 [treasury_stock_foreign] | 부칙 §4② 「이 법 시행 이후 자기주식등을 취득하는 경우」 = 2027.1.1. |
| N2-2 | 기존 fixture NBL_CORP(라목 · 비사업용 60%) 비상장, 양도 2026-12-31 / 2027-12-31 / 2028-01-01 | 2027-12-31 키 없음 / 2028-01-01 [non_business_land] (기존 anchor) | 2026-12-31 키 없음 / 2027-12-31 [treasury_stock_other_asset, exit_tax_reentry] / 2028-01-01 위 2건 + business_succession + non_business_land. 세액은 세 날짜 모두 현행과 같다 | §118의9①이 4호 다·라목을 포함. §30의8①은 2028~2030년. 9호 가산율은 부칙 §1 1호로 2028.1.1. |
| N2-3 | 비상장 대주주(중소기업) 1,000주, 1주 양도 1,000,000·취득 400,000, 양도 2027-12-31 / 2028-01-01 / 2030-12-31 / 2031-01-01 | 네 날짜 모두 산출세액 134,375,000. 고지 [treasury_stock, exit_tax_reentry] | 134,375,000 불변. 2028-01-01과 2030-12-31에만 business_succession 추가 | 600,000,000 − 2,500,000 = 597,500,000. 60,000,000 + 297,500,000 × 25% = 134,375,000 |
| N2-4 | 국외주식, 양도 2032-01-01 / 2032-01-02 | 고지 없음(국외는 전 기간 제외) | 2032-01-01에는 재입국 고지 없음 / 2032-01-02부터 있음. 계산은 불변 | 국외주식은 2027.1.1. 이후 출국분부터 대상. §118의17⑤은 「출국일부터 5년 후」 입국이고 `judgeExitTaxReentry`는 5년이 되는 날까지를 5년 이내로 본다. 2027-01-01 출국의 가장 빠른 입국은 2032-01-02 |

### D-3 · §97의4 비거주자 배제(2029.1.1.~): 거주자 전제 안내와 잘못된 권유 문구 수정

`new-2028-2029-3` · 크기 S

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 거주 여부 칸과 엔진 게이트 신설은 사용자가 2026-11-14에 기각했고 메모에 「재제안하지 말 것」이라고 적혀 있다. 그 안을 선택지 (b), newFields, anchor N3-2로 다시 올렸다.
  - 고칠 내용: (a) 안내만 표시로 확정하고 Q1, 칸 신설 newFields, N3-2를 뺀다. 계획서 본문에는 「기존 계획 282행의 §97의4 비거주자 별도 필드는 2026-11-14 결정과 충돌해 안내로 바꾼다」고 한 줄만 적는다. §97의4가 그 결정의 대상 조문은 아니었으므로 이 사실은 보고에 한 줄로 알린다.
  - 근거: memory/project_rental_97_3_5_resident_only_notice.md: 「거주 여부 칸·엔진 게이트 신설을 재제안하지 말 것」, 이유는 「계산기 전체가 사실상 거주자 전제라 칸 하나로 해결되지 않는다」. §97의4①의 2029년 변경 자체는 조특법 부칙 §1 3호·§58 원문으로 확인했다.

**법령** — 원문 확인(KoreanLaw MCP). 조특법 §97의4① 「거주자 또는 비거주자가」 → 「거주자가」. 부칙(제22152호) §1 3호로 2029.1.1. 시행. 부칙 §58: 비거주자가 2028.12.31.까지 양도한 경우 종전 규정, 2028년 양도는 §95② 표1의 2028년 공제율을 쓴다. 시행령 위임 없이 확정된 내용이다.

**현행 동작** — - `evaluateRental974`(rental-97-4.ts:89)에 거주자 판정이 없다. 비조정 2주택 10년 임대, 2029-01-01 양도에 `transferorNonResidentAtTransfer: true`를 줘도 추가율 10%가 붙어 산출세액 105,060,000(실측).
- 안내는 §97의3·§97의5 폼에만 있고, 그 문구가 비거주자에게 「거주자·비거주자 모두 적용되는 §97의4를 검토하세요」라고 권한다(RentalResidentOnlyNotice.tsx:15). 2029.1.1. 이후 양도에는 틀린 안내다.
- 사용자 결정(2026-11-14, 메모 project_rental_97_3_5_resident_only_notice)은 §97의3·§97의5에 거주 여부 칸을 만들지 않고 안내만 하는 것이다. 이 PR도 같은 방식으로 한다.

**바꿀 곳**
- components/calc/transfer/rental/RentalResidentOnlyNotice.tsx:11-18 — `article`에 `"§97의4"`, 새 prop `transferDate`. 2029-01-01 이후 양도면 §97의3·§97의5 문구에서 §97의4 권유 문장을 뺀다
- components/calc/transfer/rental/Rental974InputForm.tsx:69 — ① 등록·신분 카드 맨 위에 안내. 양도일이 2029-01-01 이후일 때만 보인다
- components/calc/transfer/rental/Rental973InputForm.tsx:143 · Rental975InputForm.tsx:155 — `transferDate`를 넘긴다
- lib/tax-engine/data/amendment-2027-notice.ts:283 부근 — `longTermRentalRelief === "97_4"`이고 2029-01-01 이후면 새 id `rental_resident_only`(머리표 「확인 필요」)를 결과·PDF에 싣는다. 상수 `Y2029`가 이미 있다
- app/calc/transfer-tax/steps/Step5.tsx:664 — 이 id는 카드 ids에 넣지 않는다(폼 안내와 중복)
- lib/tax-engine/transfer-reductions/rental-97-4.ts:16 — 주석 「비거주자 포함」을 「2028.12.31. 양도분까지 비거주자 포함」으로
- docs/00-pm/transfer-2027-amendment.plan.md:282 — 「비거주자 별도 필드」의 §97의4 부분을 결정에 맞게 고친다

**문구·법령 상수·검증 목록**
- lib/legal-verification/manifest/additions-transfer.ts:485 `SPECIAL.LONG_RENTAL_LTHD_EXTRA` — 키워드 「보유기간별 공제율」은 2028.1.1. 시행본에서 「공제율」로 바뀐다. 교체는 기존 계획의 PR-16b 몫이라 여기서는 건드리지 않는다
- 결과 문구 초안: 「2029.1.1. 이후 양도분부터 이 특례(조특법 §97의4①)는 거주자에게만 적용됩니다. 이 계산은 양도자를 거주자로 보고 계산했습니다.」

**깨질 테스트**
- 기본안: 기존 단언이 깨지는 테스트는 없을 것으로 본다(미실행). __tests__/components/rental-resident-only-notice.anchor.test.tsx의 §97의4 폼 무안내 단언은 양도일이 2025-01-01이라 유지된다. 같은 파일의 §97의3 테스트는 공통 양도일이 2029-12-01이고 안내에 「§97의4」가 들어 있기를 기대하므로, 권유 문장을 빼면 양도일을 2028년으로 옮기고 2029년 케이스를 새로 둬야 한다
- __tests__/tax-engine/transfer-tax/amendment-2027-notice.anchor.test.ts의 §97의4 케이스는 양도일이 2027-06-01이라 영향 없음

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N3-1 | 비조정 2주택, 10억/5억, 2016-12-01 취득, 2017-01-02부터 10년 이상 임대(비아파트), 양도 2028-12-31 / 2029-01-01, §97의4 선택 | 두 날짜 모두 공제율 34%, 산출세액 105,060,000 | 기본안: 세액 불변. 2029-01-01에만 폼 안내와 결과 `rental_resident_only` | 500,000,000 × 66% − 2,500,000 = 327,500,000 × 40% − 25,940,000 = 105,060,000 (개정 전 표1 24% + 추가율 10%) |

## 5번 — 기존 계획 PR-9~16b 정정

### PR-9 · PR-9 안정 식별자 도입(세액 불변) — 계획 정정

`lthd-nbl-2028-1` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 기준 커밋 이후 master에 머지된 변경으로 MixedUseCalculationSections.tsx의 줄 번호가 이미 어긋났다.
  - 고칠 내용: 계획서에 기준 커밋 7a8ddd0e4를 적고 이 파일은 함수·문구로도 찾을 수 있게 쓴다. 현재 origin/master에서는 :463의 공제율 문구가 :471이다.
  - 근거: git diff HEAD origin/master: 해당 파일 30줄 변경. transfer-tax-lthd.ts와 amendment-2027-notice.ts는 변경이 없다.

**법령** — 세액 규칙 변경 없음. 명칭 변경 근거: 소득세법 법률 제22151호(MST 292829, 2026.12.22. 공포) §95①~③ «장기거주 소득공제액»·«장기보유 소득공제액», 부칙 §1 1호(2028.1.1. 시행)·§11②③(시행일 전 양도는 종전 규정). efYd=20280101 본문과 부칙 원문 확인.

**현행 동작** — 미착수. CalculationStep(types/transfer.types.ts:2269)에 식별자 필드가 없고 화면은 한글 라벨로 단계를 찾는다. 표2 여부는 isTable2Applied가 거주분 단계의 유무로 추정한다.

**바꿀 곳**
- docs/00-pm/transfer-2027-amendment.plan.md:375 — 미착수 상태 유지. 라벨로 단계를 찾는 곳은 7곳: MultiTransferPropertyBreakdown.tsx:281·:326, DetailedStatementIncomeItems.ts:251, DetailedStatementLthdItems.ts:125·:275·:276, DetailedStatementFormulaBuilders.ts:358
- 부분 선행분 반영: «보유/거주 기간분 장특» 라벨은 이미 엔진 상수(LTHD_HOLDING_STEP_LABEL·LTHD_RESIDENCE_STEP_LABEL)를 lthd-split-display.ts가 import한다. 남은 것은 «장기보유특별공제»·«기본공제» 문자열 조회와 적용 표의 명시 필드다
- isTable2Applied 소비처: filing-form-codes.ts:73, FilingFormTableHelpers.ts:468, DetailedStatementLthdItems.ts:180·:181. 2028년부터 표1도 거주율을 쓰므로 거주분 단계가 있으면 표2라는 추정이 깨진다
- 부록 줄 정정: transfer-tax-lthd-steps.ts 239→242, MultiTransferPropertyBreakdown.tsx 314→326·432→445, MixedUseCalculationSections.tsx 518→437, FilingFormTableRowDefs.ts 94→98, FilingFormTableAggregateHelpers.ts 599→585, DetailedStatementLthdItems.ts 79→128·176→275·177→276, ResultPdfTransferSections.tsx 576→601. DetailedStatementLthdItems.ts:76과 ResultPdfTransferSections.tsx:197은 문장이 바뀌었다
- 800줄 근접: lib/pdf/ResultPdfTransferSections.tsx 757, MultiTransferPropertyBreakdown.tsx 705

**새 필드**
- CalculationStep의 단계 식별자(선택 필드, 없으면 옛 라벨로 읽기) — 결과 타입 ⑦만 닿는다
- 결과의 적용 공제 표 명시 필드 — ⑦만 닿는다

**문구·법령 상수·검증 목록**
- 화면 문구 불변. 명칭 전환은 PR-11·PR-16에서 한다

**깨질 테스트**
- 세액·문구 불변이라 깨지는 테스트가 없어야 한다. «장기보유특별공제» 문자열을 담은 __tests__·e2e 파일은 278개(git grep 실측, 계획 부록은 282개)다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PR9-불변 | 1주택 32억/12억, 보유 10년·거주 2년, 2027-12-31 양도 | 산출세액 236,010,000 · 지방소득세 23,601,000 | 동일 | 과세차익 20억×(32−12)/32=12.5억, 공제 48% 6억, −250만 = 과세표준 647,500,000 → ×42%−35,940,000=236,010,000 |

### PR-10 · PR-10 비사업용 토지 +20%p와 공제 배제 — 경로 현황과 지방소득세 기대값 정정

`lthd-nbl-2028-2` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[high]** 공제 배제 술어를 보지 않는 곳은 두 곳이 아니라 세 곳이다. §155⑳ 장기임대 거주주택 특례의 배율 초과분이 빠졌다. 안대로 고치면 그 경로에서만 세율은 +20%p인데 공제 30%가 남아 세액이 적게 나온다. 계획의 완료 기준 X-2(겸용·§155⑳·분리취득 배율 초과 토지 0%)도 충족하지 못한다.
  - 고칠 내용: changes에 lib/tax-engine/transfer-tax-rental-housing-nbl-split.ts:84(splitAppurtenantExcess의 calcTable1Rate)를 세 번째 지점으로 추가한다. 같은 함수의 산식 문구 「§95② 표1 N%」도 함께 고친다. anchor 추가: __tests__/tax-engine/transfer/rental-housing-appurtenant-excess.anchor.test.ts의 픽스처를 2028-06-01 양도로 바꿔 특례 on/off 모두 초과분 차익 127,272,727, 현행 공제 38,181,818(30%) → 개정 0.
  - 근거: 직접 실행(2028-06-01): rhe=true와 false 모두 nonBusinessLandPart.longTermRate 0.3, 공제 38,181,818. 이 경로는 isNblLthdExclusionEra를 import하지 않는다. 기존 부록 impact.md lthd-3의 「검증(코드) 정정」에도 이 누락이 이미 적혀 있다. 조사자의 임시 수정 범위(단건/부분/다필지/단일 초과분, 겸용)에도 §155⑳은 없었다.
- **[medium]** 배율 초과분 세 경로에는 수용 의제·유예로 «비사업용 토지로 보지 않는» 초과분(deemedBusiness)이 섞여 있다. 안은 양도일 조건만 적었다. 날짜만으로 배제하면 §95④3호 대상이 아닌 토지까지 공제를 잃는다. 반대로 위기취득 토지(2009.3.16.~2012.12.31. 취득)는 가산율만 0이고 §104의3 비사업용 토지라 공제는 배제해야 한다.
  - 고칠 내용: 세 경로의 조건을 「2028.1.1. 이후 양도이고 deemedBusiness가 없음」으로 적는다: applyExcessLandPartLthd는 nb.deemedBusiness, buildNonBusinessPart는 rate.deemedBusiness, splitAppurtenantExcess는 excess.deemedBusiness. additionalRate === 0을 배제 조건으로 쓰지 않는다. anchor 2건 추가: 의제 초과분은 공제 유지, 위기취득 초과분은 가산 0·공제 0.
  - 근거: transfer-tax-mixed-use-nbl-rate.ts resolveMixedNblRate는 deemedBusiness와 crisis_acquisition을 둘 다 additionalRate 0으로 돌려준다. SplitNonBusinessLandBlock.tsx:40과 rental-housing-nbl-split.ts:84 이하에도 deemedBusiness 분기가 있다. 소득세법 §95④3호 원문은 「제104조의3에 따른 비사업용 토지」이고 세율 가산 여부를 조건으로 두지 않는다.
- **[medium]** 공제 배제 술어를 2028년에도 참으로 바꾸면 화면이 「양도일이 2016.1.1. 전이라 당시 §95②가 비사업용 토지를 제외했습니다」를 2028년 양도에 띄운다. 안은 nbl-surcharge-exclusion-label.ts의 :33(+10%p)만 적고 공제 문구를 빠뜨렸다. 다필지와 §98의2 문구도 틀리게 된다. 입력 화면의 「+10%p」 고정 문구도 여러 곳 빠졌다.
  - 고칠 내용: 추가할 공제 문구: components/calc/results/transfer/nbl-surcharge-exclusion-label.ts:16-23, CommercialNblPartCard.tsx:57, lib/tax-engine/multi-parcel-lthd.ts:67(사유 라벨 직접 참조), transfer-reductions/unsold-hybrid-p4.ts:101 UNSOLD982_EXCESS_LAND_NOTICE(초과분 「표1 공제율 적용」)와 그 발동 조건 transfer-tax-lthd-982-step.ts:144·transfer-tax-mixed-use-unsold982.ts:67. 추가할 +10%p 문구: CommercialAppurtenantLandSection.tsx:77·:172, GeneralBuildingNblSection.tsx:87, NblScreeningToggle.tsx:38·:73, MixedUseCommercialSiteInputs.tsx:82, transfer-tax-commercial-nbl-part.ts:180.
  - 근거: nblLthdBannerPhrase는 longTermDeductionExcluded가 참이면 2016년 문구를 고정으로 돌려준다. engine.ts:398이 그 값을 isNblLthdExclusionEra로 만든다. 나머지는 grep "10%p"로 확인했고, 부록 ui-9 위치 목록에도 이미 있다.
- **[medium]** 시드 위치에서 실제로 세액에 닿는 행이 빠졌다. 2024-01-10 이후 양도는 역사 시드 행을 읽는다. 시드나 DB에 2028년 행을 넣는 방식으로 읽히면 계획 §5 원칙 1(규칙값은 코드의 양도일 표, DB 불변)과도 어긋난다.
  - 고칠 내용: lib/tax-engine/data/transfer-rate-seed-historical.ts:37을 목록에 넣고 「시드·DB 값은 그대로 두고 transfer-tax-rate-calc.ts:311이 양도일 표를 읽는다」고 명시한다. DB Map 값이 0.10이어도 2028-01-01 양도가 +20%p인지 확인하는 anchor를 둔다.
  - 근거: transfer-rate-seed-historical.ts:37 non_business_land additionalRate 0.10. transfer-tax-rate-calc.ts:311은 surchargeRates.non_business_land.additionalRate를 그대로 쓴다. 부록 satellite-2·rate-14의 검증 정정과 같다.
- **[low]** 현행값이 「다시 실행하지 않음」으로 비어 있다.
  - 고칠 내용: 현행 377,460,000(2027·2028 동일)으로 채운다. 식: 795,000,000 × 52% − 35,940,000. 개정 기대값 456,960,000은 맞다.
  - 근거: app/api/calc/cross-104-5 route의 POST를 직접 호출했다(8호 497,500,000 + 9호 297,500,000). taxYear 2027과 2028 모두 calculatedTax 377,460,000이다.

**법령** — 국세: 소득세법 §104①8호 표(26~65%)·9호(제8호에 따른 세율), §95④3호(비사업용 토지 공제 배제), 부칙 §1 1호·§11①·§23(2028.1.1. 이후 양도, 그 전 양도는 종전). 지방: 지방세법 법률 제22177호(MST 294261) §103의3①8호 표는 1천분의 16~55(기본+10/1000), 9호도 같은 표로 그대로다. 2028.1.1. 조회분(2027.9.9. 시행 통합본 MST 289387)도 같다. 2026.12.31. 개정은 ⑩~⑫(다주택)뿐이다. 지정지역 비사업용 토지는 국세 §104④3호와 지방 §103의3⑤3호 모두 8호 세율에 +10%p / +10/1000.

**현행 동작** — 미착수. 2028-01-01 이후에도 +10%p와 표1 공제를 적용하고 non_business_land 고지만 싣는다. 지방 가산율은 LOCAL_NON_BUSINESS_ADDON_RATE=0.1로 국세와 분리돼 있어 국세만 고쳐도 지방소득세가 법대로 나온다(임시 사본에서 국세만 바꿔 실행 확인).

**바꿀 곳**
- plan.md:130-142(§3.4) — «지방세법 미개정» 표를 교체한다. 과세표준 497,500,000의 지방소득세: 2027 2주택 19,793,500 · 2027 3주택 22,281,000 · 2028 2주택 22,281,000 · 2028 3주택 24,768,500(모두 국세의 10%와 같다). 2028 비사업용만 22,281,000으로 10%(27,256,000)와 4,975,000 차이가 남는다
- plan.md:376 완료 기준 «지방소득세 §3.4 일치» → «비사업용 행(22,281,000)과 9호 주식 12,286,000 일치»로 바꾼다. 다주택 행은 2026.12.31. 지방세법 중과 완화 반영 PR의 완료 기준으로 옮긴다
- plan.md:255 «+10%p가 시드 2곳 외에 흩어져 있다» → 현재 위치: data/transfer-rate-seed.ts(non_business_land), transfer-tax-rate-calc.ts:311, transfer-tax-mixed-use-nbl-rate.ts:23·:55, transfer-tax-mixed-use-totals.ts:79·:135, non-business-land/engine.ts:385·:428의 0.10, stock-transfer/stock-rate-tables.ts:306과 stock-basic-progressive-era.ts:50, app/api/calc/cross-104-5/route.ts:47
- 주식은 이미 nblHeavyCorpBracketsFor(transferDate) 한 함수로 모여 있다(stock-transfer-tax.ts:608, stock-transfer-aggregate-other-asset.ts:149). 이 함수에 2028 분기를 넣고, 크로스 라우트의 자체 +10 파생(route.ts:47-56)만 과세기간 기준으로 통일하면 된다
- 부록 lthd-3 ③ «다필지에는 비사업용 인자가 없다»는 낡은 서술이다. 다필지는 multi-parcel-lthd.ts:60·:118과 transfer-tax-multi-parcel-branch.ts:447이 isNblLthdExclusionEra를 쓴다. ④ 부분 비사업용도 transfer-tax-lthd-nbl-part.ts:44가 같은 술어를 쓴다. multi-parcel-transfer.ts의 calcLandLongTermRate는 없어졌다
- 공제 배제 술어(data/lthd-non-business-land-era.ts:44)를 2028.1.1.부터도 참이 되게 하면 단건(transfer-tax-lthd.ts:169)·부분·다필지·판정 메뉴(engine.ts:398)가 함께 바뀐다. 이 술어를 보지 않는 두 곳은 따로 고친다: applyExcessLandPartLthd(transfer-tax-lthd-nbl-part.ts:131-141, 단일 주택 배율 초과분), buildNonBusinessPart(transfer-tax-mixed-use-totals.ts:81, 양도일 인자 없음 — transfer-tax-mixed-use.ts:444에서 전달)
- 배제 사유 키 non_business_land_pre_2016(legal-codes/transfer-lthd-exclusion.ts:12·24)은 2016년 전 문구라 2028년용 사유(§95④3호)를 추가한다. 사용처 transfer-tax-lthd.ts:174, multi-parcel-lthd.ts:118, transfer-tax-multi-parcel-branch.ts:448. §95④ 1·2호 문구는 이미 반영돼 있다(isLthdExclusionClause4Era)
- transfer-tax-lthd-982-step.ts:279-293의 «비사업용 토지 배제는 미반영, 종전 표1로 계산» 고지를 함께 제거한다
- 부록 줄 정정: transfer-tax-lthd.ts 166→169, transfer-tax-lthd-nbl-part.ts 42→44, transfer-tax-mixed-use-totals.ts 75→79·77→81, cross-104-5/route.ts 44→47·125→149, transfer-tax-rate-calc.ts 454→311
- data/local-surcharge-rate-history.ts 머리 주석의 비사업용 부분은 계속 맞다. 다주택 완화는 지방세법에 없다는 부분은 지방 중과 완화 PR이 고친다

**문구·법령 상수·검증 목록**
- data/amendment-2027-notice.ts:325-333(부동산)·:381-388(주식)의 non_business_land 고지 제거, CURRENT_LAW_REVISION_LEVEL(현재 23) +1, 주식 결과에도 계산 기준 표지 추가(계획 PR-1 구현 메모의 미처리분)
- 지정지역 비사업용 토지 추가 +10%p(§104④3호) 미반영 고지 신설 — 지방도 §103의3⑤3호 +10/1000이 있으므로 고지에 함께 적는다
- «+10%p» 고정 문구: NonBusinessLandResultCard.tsx:113·:375, OtherAssetBlock.tsx:496·:505, MixedUseSection.tsx:145, CommercialNblPartCard.tsx:48·:55, MixedUseNblSection.tsx:167, SplitNonBusinessLandBlock.tsx:40, BurdenedGiftTransferSection.tsx:426, appurtenant-excess-deeming.ts:133·:155, nbl-surcharge-exclusion-label.ts:33, transfer-tax-mixed-use-nbl-notices.ts:20, transfer-tax-mixed-use-nbl-basis.ts:68, transfer-tax-mixed-use-steps.ts:443, 가이드 page.tsx:339
- 새 조문 상수 불필요(§95④·§104①8호는 TRANSFER_AMENDMENT_2027에 있고 announced로 등록됨). 지방세법 §103의3①8호를 새로 인용하면 additions-local.ts에 등록

**깨질 테스트**
- 임시 사본에서 국세만 바꿔(세율·단건/부분/다필지/단일 초과분 공제, 겸용 세율, 9호 표) 2028년 이후 날짜가 적힌 테스트 190개 파일을 실행: 5개 파일 11건 실패(수정 전 3,367건 전부 통과)
- __tests__/tax-engine/stock-transfer/clause9-local-basis.anchor.test.ts 5건(국세 표를 주입해 비교하던 전제가 바뀜)
- __tests__/tax-engine/transfer/local-income-tax-direct.anchor.test.ts 3건(다필지 · 일부만 비사업용 · «2028년 비사업용 +20%p = 2주택 +20%p» 32,054,000 — 공제 배제로 전제 소멸)
- __tests__/tax-engine/transfer-tax/amendment-2027-notice.anchor.test.ts «비사업용 토지: 2028-01-01부터 고지하고 세액은 종전 그대로다»
- __tests__/calc/amendment-2027-stock-transfer.anchor.test.tsx 9호 주식 고지
- __tests__/calc/sr1225-27-surcharge-excess-land-lthd.anchor.test.ts §95④ 미반영 확인 필요 문구
- 고지를 지우면 추가 확인: __tests__/components/amendment-2027-result-notices.anchor.test.tsx, __tests__/calc/amendment-2027-form-notices.anchor.test.ts, __tests__/calc/amendment-2027-judgment-menus.anchor.test.tsx, __tests__/api/transfer.route.amendment-2027.anchor.test.ts

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N-1 | 비사업용 토지 10억/5억, 2014-06-01 취득, 2027-12-31 / 2028-01-01 양도 | 두 날짜 모두 157,810,000 · 지방 15,781,000 (공제 26% 1.3억) | 157,810,000 · 15,781,000 / 272,560,000 · 지방 22,281,000 | 과세표준 5억−250만=497,500,000. 국세 ×60%−25,940,000=272,560,000. 지방 (497,500,000×50%−25,940,000)÷10=22,281,000. 임시 사본 실행값과 일치 |
| N-2 | 기타자산 9호 주식(비사업용 비율 50%), 과세표준 297,500,000, 2027-12-31 / 2028-01-01 | 두 날짜 모두 122,860,000 · 지방 12,286,000 | 122,860,000 · 12,286,000 / 152,610,000 · 지방 12,286,000 | 297,500,000×58%−19,940,000=152,610,000. 지방 (297,500,000×48%−19,940,000)÷10=12,286,000 |
| L-7 | 비사업용 토지 20억/5억, 보유 10년, 2028-06-01 | 592,685,000 · 지방 59,268,500 (공제 20% 3억) | 907,435,000 · 지방 75,768,500 | 과세표준 1,497,500,000. 국세 ×65%−65,940,000=907,435,000. 지방 (×55%−65,940,000)÷10=75,768,500 (국세의 10%인 90,743,500이 아니다) |
| 크로스 8·9호 | 8호 과세표준 497,500,000 + 9호 297,500,000, 2028 과세기간 | 377,460,000(2027·2028 같음) | 합산 국세 456,960,000 | 795,000,000×62%−35,940,000=456,960,000(국세만. 크로스 화면은 지방소득세를 내지 않는다) |
| 다건 비사업용+일반 2028 | 비사업용 과세표준 1억 + 일반 1억, 2028 | 기존 테스트가 국세 세율을 주입해 지방 5,606,000으로 고정(local-income-tax-direct.anchor.test.ts:201) | 국세 59,120,000(자산별 합) · 지방 5,606,000(전체 누진) | 국세 2호 (1억×55%−15,440,000)+(1억×35%−15,440,000)=39,560,000+19,560,000=59,120,000 > 1호 2억×38%−19,940,000=56,060,000. 지방 2호 29,560,000+19,560,000=49,120,000 < 1호 56,060,000 → ÷10=5,606,000. 지방세법 개정 뒤에도 그대로 |

### PR-11a · PR-11a 양도일 필수화(세액 불변) — 호출처 목록 정정

`lthd-nbl-2028-3` · 크기 M

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 양도일을 받지 않는 table2ResidencePct 호출처를 세지 않았다. 안은 calcLongTermRate 생략 호출처만 집계했다. 또 확인 고지 두 곳은 「표2일 때만」 발동하는데, 2028년부터 표1도 거주기간을 쓰므로 표1 주택에서 고지가 조용히 빠진다. 이 문제는 tsc로 잡히지 않는다.
  - 고칠 내용: PR-11a에 table2ResidencePct 호출처를 추가한다: transfer-tax-lthd-steps.ts:185, transfer-tax-lthd.ts:363, redevelopment-lthd.ts:403, transfer-tax-rental-housing-lthd-parts.ts:222, one-house/spouse-carryover-residence.ts:137, app/api/calc/transfer/bundled-earlier-share-residence-notice.ts:31, DetailedStatementLthdFormulas.ts:71, FilingFormTableDateHelpers.ts:192. PR-12에 「spouse-carryover-residence.ts:136의 table2Applied 조건과 bundled-earlier-share-residence-notice.ts의 oneHouse 조건을 2028년 이후 표1 주택까지 넓힌다」를 넣는다.
  - 근거: data/lthd-table2-era.ts:87 table2ResidencePct(residenceYears)는 양도일 인자가 없다. 2028년은 연 6%, 2029년은 연 8%로 달라진다(§95② 표 2 원문). 고지 조건은 두 파일에서 직접 읽어 확인했다.

**법령** — 소득세법 §95② 표 1·표 2는 양도일로 2028년용과 2029년용이 갈린다(원문 확인). 이 PR은 세액 불변.

**현행 동작** — 미착수. calcLongTermRate의 transferDate가 아직 선택 인자이고(transfer-tax-mixed-use-inheritance.ts:44-66) 생략하면 현행 식으로 계산한다.

**바꿀 곳**
- plan.md:377 «겸용 9곳·용도변경 2곳·결과 화면 3곳» → 겸용 11곳(transfer-tax-mixed-use-helpers.ts:404·421·430·431·455·456·528·561·562·568, transfer-tax-mixed-use-totals.ts:81) · 용도변경 2곳(conversion-holding-pct.ts:42·43) · 결과 화면 3곳(DetailedStatementLthdItems.ts:343·:345-346, DetailedStatementRedevelopmentBuilders.ts:453). :430·431은 계획 뒤에 추가된 용도변경 부분(SR1225-136)
- buildCommercialPart(transfer-tax-mixed-use-helpers.ts:555)와 buildNonBusinessPart(transfer-tax-mixed-use-totals.ts:56)는 양도일 매개변수 자체가 없어 시그니처를 바꿔야 한다. PR-10이 buildNonBusinessPart에 먼저 넣으면 여기서는 전자만 남는다
- plan.md:256의 함수 목록에서 calcLandLongTermRate 삭제(함수가 없어졌고 transfer-tax-multi-parcel-branch.ts 주석에만 이름이 남음). 다필지는 multi-parcel-lthd.ts의 table1RateAt 직접 호출이다
- plan.md:256의 율 직접 곱셈 위치 정정: transfer-tax-lthd-steps.ts 177→180, DetailedStatementLthdFormulas.ts 67→70, FilingFormTableDateHelpers.ts 179→191, GeneralBuildingConversionSection.tsx:112는 그대로
- 가이드 app/guide/transfer-tax/page.tsx도 table1RateAt·table2HoldingRateAt·table2ResidencePct를 직접 부르므로 필수화 대상에 넣는다

**깨질 테스트**
- 세액 불변이 완료 기준. 인자를 생략하는 테스트는 tsc 오류로 드러난다(건수는 착수 때 tsc로 집계)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PR11a-불변 | 1주택 20억/5억, 보유 10년·거주 0, 2028-06-01 | 165,060,000 (공제 20%) | 165,060,000 (이 PR에서는 그대로) | 6억×80%−250만=477,500,000 → ×40%−25,940,000 |

### PR-11 · PR-11 공제율 leaf + 자산종류 분리 — 실측·기대값 정정

`lthd-nbl-2028-4` · 크기 L · 대기: V-9 사용자 결정(questions 1번)

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 양도일을 받지 않는 table2ResidencePct 호출처를 세지 않았다. 안은 calcLongTermRate 생략 호출처만 집계했다. 또 확인 고지 두 곳은 「표2일 때만」 발동하는데, 2028년부터 표1도 거주기간을 쓰므로 표1 주택에서 고지가 조용히 빠진다. 이 문제는 tsc로 잡히지 않는다.
  - 고칠 내용: PR-11a에 table2ResidencePct 호출처를 추가한다: transfer-tax-lthd-steps.ts:185, transfer-tax-lthd.ts:363, redevelopment-lthd.ts:403, transfer-tax-rental-housing-lthd-parts.ts:222, one-house/spouse-carryover-residence.ts:137, app/api/calc/transfer/bundled-earlier-share-residence-notice.ts:31, DetailedStatementLthdFormulas.ts:71, FilingFormTableDateHelpers.ts:192. PR-12에 「spouse-carryover-residence.ts:136의 table2Applied 조건과 bundled-earlier-share-residence-notice.ts의 oneHouse 조건을 2028년 이후 표1 주택까지 넓힌다」를 넣는다.
  - 근거: data/lthd-table2-era.ts:87 table2ResidencePct(residenceYears)는 양도일 인자가 없다. 2028년은 연 6%, 2029년은 연 8%로 달라진다(§95② 표 2 원문). 고지 조건은 두 파일에서 직접 읽어 확인했다.

**법령** — 소득세법 §95② 표 1·표 2(2028년용 · 2029년 이후용), ③ 장기보유 소득공제 표(6~30%), 부칙 §11②③. 원문으로 계획 §3.1 표의 율이 모두 맞음을 확인(표 1 2028: 보유 3~15%와 거주 4~30% 중 높은 것 · 표 2 2028: 보유 6~20% + 거주 12~60% · 2029: 거주 16~80% / 4~30%).

**현행 동작** — 미착수. 2028·2029년 양도도 종전 표로 계산하고 long_residence_deduction 고지를 싣는다.

**바꿀 곳**
- plan.md:216(L-8) 현행 25,685,000 → 17,810,000으로 정정. PR-6(기본공제 2,500만원)이 들어가 요건을 답한 입력은 이미 기대값과 같다. 2028·2029년에도 공제율이 80%라 L-8은 PR-11의 실패 확인용 anchor가 되지 못하고 mutation ④(한도와 안분 순서) 확인용으로만 남는다. 요건을 답하지 않으면 현행 25,685,000
- plan.md:209-215(L-1·L-3~L-6) 현행값은 다시 실행해 모두 일치. 기대값도 손계산과 일치
- 임시 사본에서 단건 경로만 새 표로 바꿔 L-1·L-3~L-5·X-3 기대값이 그대로 나옴을 확인
- 부록 줄 정정: transfer-tax-mixed-use-inheritance.ts 41→44·70→73·76→79, transfer-tax-lthd.ts 387→395·392→400, types/transfer.types.ts 258→280·1873→2018·1908→2053, transfer-tax-lthd-982-step.ts:85는 내용이 바뀜
- V-9: 저장소에는 다른 세대가 소유한 건물의 토지를 일반 토지로 보는 선례가 있다(land-only-owner-household.ts — 표2 미적용 · 중과 미적용 · 단기세율 일반 토지). 사용자 결정은 아직 없다

**새 필드**
- 자산종류(1주택 · 일반주택 · 비주택) — 기존 propertyType · landNature · selfOwns · buildingOwnerSameHousehold에서 파생하므로 입력 추가 없음

**문구·법령 상수·검증 목록**
- 공제율 설명 문구: transfer-tax-mixed-use-steps.ts:91·:92, MixedUseCalculationSections.tsx:463·:464, Step4.tsx:404·:409, CommercialBuildingValuationDetailCard.tsx:325, transfer-tax-split-display.ts:554
- long_residence_deduction 고지는 PR-14까지 유지하되 «아직 종전 공제율로 계산합니다»를 반영 범위에 맞게 바꾼다. CURRENT_LAW_REVISION_LEVEL +1

**깨질 테스트**
- 임시 사본에서 단건 경로의 표 1(주택)·표 2만 바꿔 190개 파일 실행: 15개 파일 30건 실패. 겸용·재개발 등은 바꾸지 않았으므로 하한이다
- __tests__/api/transfer.route.surcharge-3ho-sale-deadline.anchor.test.ts 7건, transfer.route.apt-deadline-11-3ho-conditions 2건, transfer.route.apt-deadline-extension-inputs 2건, transfer.route.apt-deadline-no-fact-unfavorable 1건, transfer.route.rental-97-3-apt-purchase-0711 1건, amendment-local-income-tax-2027.wiring 1건
- __tests__/tax-engine/transfer-tax/carryover-relation-scope.anchor.test.ts 4건, carryover-donor-death.anchor.test.ts 3건
- __tests__/calc/split-part-carryover-multi-rate-basis 2건, roster-2ho-urban-life-apt-deadline 1건, selling-2ho-urban-life-apt-deadline 1건, win-win-no-end-date-155-20-path 1건
- __tests__/tax-engine/transfer/rental-97-3-purchase-reg-deadline 2건, rental-97-5-period-end-sec90 1건, rental-housing-97-5-housing-only-b 1건

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| L-1 | 1주택 32억/12억, 보유 10년·거주 2년 | 2028·2029 모두 236,010,000 · 지방 23,601,000 | 2028 320,010,000 · 32,001,000 / 2029 405,435,000 · 40,543,500 | 12.5억×(1−0.32)−250만=847,500,000×42%−35,940,000. 12.5억×(1−0.16)−250만=1,047,500,000×45%−65,940,000 |
| L-3 | 1주택 20억/5억, 보유 10년·거주 0 | 165,060,000 · 지방 16,506,000 | 2028 189,810,000 · 18,981,000 / 2029 215,010,000 · 21,501,000 | 6억×0.9−250만=537,500,000×42%−35,940,000. 6억−250만=597,500,000×42%−35,940,000 |
| L-4 | 다주택(중과 아님) 20억/5억, 보유 10년·거주 0 | 472,935,000 · 지방 47,293,500 | 2028 540,435,000 · 54,043,500 / 2029 607,935,000 · 60,793,500 | 15억×0.9−250만=1,347,500,000×45%−65,940,000. 15억−250만=1,497,500,000×45%−65,940,000 |
| L-5·L-6 불변 | 다주택 거주 10년 / 상가 · 사업용 토지, 20억/5억, 보유 10년 | 472,935,000 · 47,293,500 | 2028·2029 모두 472,935,000 · 47,293,500 | 표 1 max(10,20)=20%, ③ 보유 20% → 1,197,500,000×45%−65,940,000 |
| 경계일 | L-1과 같은 물건(11년 보유가 되지 않게 취득일 조정), 양도 2027-12-31 / 2028-01-01 / 2028-12-31 / 2029-01-01 | 네 날짜 모두 48% | 48% / 32% / 32% / 16% | 부칙 §11②③과 §95② 괄호의 기간 |

### PR-12 · PR-12 거주기간 입력을 모든 주택으로 — 선행분 반영 정정

`lthd-nbl-2028-5` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 양도일을 받지 않는 table2ResidencePct 호출처를 세지 않았다. 안은 calcLongTermRate 생략 호출처만 집계했다. 또 확인 고지 두 곳은 「표2일 때만」 발동하는데, 2028년부터 표1도 거주기간을 쓰므로 표1 주택에서 고지가 조용히 빠진다. 이 문제는 tsc로 잡히지 않는다.
  - 고칠 내용: PR-11a에 table2ResidencePct 호출처를 추가한다: transfer-tax-lthd-steps.ts:185, transfer-tax-lthd.ts:363, redevelopment-lthd.ts:403, transfer-tax-rental-housing-lthd-parts.ts:222, one-house/spouse-carryover-residence.ts:137, app/api/calc/transfer/bundled-earlier-share-residence-notice.ts:31, DetailedStatementLthdFormulas.ts:71, FilingFormTableDateHelpers.ts:192. PR-12에 「spouse-carryover-residence.ts:136의 table2Applied 조건과 bundled-earlier-share-residence-notice.ts의 oneHouse 조건을 2028년 이후 표1 주택까지 넓힌다」를 넣는다.
  - 근거: data/lthd-table2-era.ts:87 table2ResidencePct(residenceYears)는 양도일 인자가 없다. 2028년은 연 6%, 2029년은 연 8%로 달라진다(§95② 표 2 원문). 고지 조건은 두 파일에서 직접 읽어 확인했다.

**법령** — 소득세법 §95② 표 1도 거주기간별 공제율을 쓴다(2028.1.1. 이후 양도, 부칙 §11). 원문 확인.

**현행 동작** — 미착수. 거주 입력은 1세대1주택일 때만 나온다(Step4.tsx:426). 함께 양도하는 주택의 거주기간은 세대 기준 주택 카드와 축 B 지분 카드만 전송하고, 그 밖의 주택은 서버가 0을 넣는다(bundled-split-helpers.ts:436-440).

**바꿀 곳**
- plan.md:291 «함께 양도하는 주택의 거주기간이 요청 본문에 실리지 않는다» → 세대 기준 주택 카드(transfer-tax-api-bundled.ts:134)와 지분 카드(:183)는 이제 전송한다. 나머지 함께 양도 주택만 0으로 계산된다
- 부록 줄 정정: Step4.tsx 408→426·409→427, transfer-tax-api-bundled.ts 114→129·119→134·138→183, bundled-split-helpers.ts 421→436, bundled-route.ts 327→344-356, mixed-use-part-cards.ts 303→307, multi-transfer-property-payload.ts 398→441, transfer-tax-schema-base-shape.ts 169→176, transfer-tax-schema-companion.ts 287→299, transfer-tax-api.ts 532→494, engine-input.ts 90→93, gift-burdened-transfer-api.ts 383→399, one-house-exemption-api.ts 216→225
- 거주 0 고정이 남은 곳: general-building-route-cards.ts:215, mixed-use-part-cards.ts:307(상가 파트라 0이 맞음 — 주택 파트와 구분)
- 미입력과 «거주한 적 없음»의 구별은 아직 없다

**새 필드**
- «거주한 적 없음» 명시 답(양도일 2028.1.1. 이후 주택) — ①폼 ②초기값 ③normalize ④⑬전송 ⑤화면 ⑧검증 ⑫Zod ⑭Route. 거주기간 자체는 기존 residencePeriodMonths 재사용

**문구·법령 상수·검증 목록**
- Step4 거주기간 섹션의 1세대1주택 전제 문구
- field-catalog 등 안내 문구는 부록 satellite-5·6 목록 그대로

**깨질 테스트**
- 필수 답을 추가하면 2028년 이후 주택 양도를 쓰는 ⑧·⑫ 테스트와 e2e(transfer-rental-97-4-voluntary-cancel, transfer-apt-deadline-extension-inputs, transfer-capital-apartment-sale-deadline, rental-urban-life-apt-deadline 등)가 입력을 더 요구받는다. 건수는 필드 확정 뒤 실행으로 집계

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PR12-1 | 함께 양도 2주택(중과 아님, 보유 10년 이상), 거주 10년 / 거주 없음, 2029-06-01 | 이번에 실행하지 않음(서버가 둘째 주택의 거주를 0으로 넣는 것은 코드로 확인) | 공제율 20% / 0%, 미입력은 ⑧에서 차단, «거주한 적 없음»은 통과 | 표 1(2029년 이후) 10년 이상 11년 미만 20%, 2년 미만 칸 없음 |

### PR-13 · PR-13 특수 경로 연결 — 위치·실측 정정

`lthd-nbl-2028-6` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 현행 117,060,000은 상생임대 종료일이 충분히 늦을 때만 나온다. 입력에 종료일이 없어 그대로 작성하면 현행값이 165,060,000으로 달라진다. 이 값은 2028년 개정 기대값과 같아 실패를 확인할 수 없다.
  - 고칠 내용: 입력에 직전 임대 24개월, 인상률 3%, 상생임대 30개월, 임대 종료일 = 양도 전년 12-31을 명시한다. 2029년 행도 종료일을 2028-12-31로 둔다.
  - 근거: 직접 실행: 종료일 2024-07-01이면 2028-06-01 양도가 20%·165,060,000. 종료일 2027-12-31이면 2028-06-01은 40%·117,060,000, 2029-06-01은 20%·165,060,000. 부록 lthd-17의 검증에도 종료일 조건이 적혀 있다.

**법령** — 소득세법 §95②(주택분 입주권은 관리처분 전 주택분 양도차익)·③(토지·건물분 입주권). 원문 확인. 청산금 납부분(영 §166⑤)과 상생임대(영 §155의3)는 후속 개정 없음.

**현행 동작** — 미착수. 겸용 · 재개발 · 분리취득 · §155⑳ · 상생임대가 모두 종전 표로 계산한다.

**바꿀 곳**
- 부록 줄 정정: redevelopment-lthd.ts 387→389·469→471·553→555·592→594·615→617, redevelopment-land-contribution.ts 188→194, redevelopment-housing-contribution.ts 250→255, transfer-redevelopment.types.ts 164→165, transfer-tax-lthd.ts 433→443·578→596, transfer-tax-rental-housing-lthd-parts.ts 134→143, transfer-tax-mixed-use.ts 485→390, transfer-tax-exemption-residence-waivers.ts 223→256, transfer-tax-rental-housing-step.ts 286→236
- 겸용 주택의 용도변경 부분(SR1225-136, transfer-tax-mixed-use-helpers.ts:430-431)이 계획 뒤에 생겼다. 이 부분은 표 1을 쓰므로 §95② 표 1(주택)과 ③(비주택) 중 어느 쪽인지 자산종류를 정해 넘겨야 한다
- 800줄 근접: redevelopment-lthd.ts 755 · redevelopment-branches.ts 773 · transfer-tax-mixed-use-helpers.ts 698 · transfer-tax-rental-housing-step.ts 697

**새 필드**
- 재개발 원자산 종류에 «주택 아닌 건물»을 추가할지 판단 필요(현재 originalAssetType은 land | housing뿐)

**문구·법령 상수·검증 목록**
- 상생임대 2029년 0%일 때 설명 문구(거주 2년 미만 — 거주기간 공제 없음)

**깨질 테스트**
- PR-11의 30건 목록에 들지 않는 겸용 · 재개발 · §155⑳ 2028년 이후 테스트. 이번에 그 경로를 바꿔 실행하지 않았으므로 착수 때 집계

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| X-3 | 토지 2008-01-01 · 건물 2020-01-01 취득, 20억/5억, 거주 5년 1주택, 2028-06-01 | 공제율 52% · 산출 88,550,000 · 지방 8,855,000 | 46% · 102,660,000 · 10,266,000 (2029: 40% · 117,060,000 · 11,706,000) | 주택 보유 8년 16%+거주 5년 30%=46%. 6억×0.54−250만=321,500,000×40%−25,940,000=102,660,000. 2029: 거주 5년 40%, 357,500,000×40%−25,940,000=117,060,000 |
| X-4 | 상생임대(거주 0 · 보유 10년), 20억/5억, 직전 임대 24개월 · 인상률 3% · 상생임대 30개월 · 임대 종료일 = 양도 전년 12-31 | 117,060,000(계획 부록 실측 40% — 이번에 다시 실행하지 않음) | 2028 165,060,000 · 지방 16,506,000 / 2029 215,010,000 · 21,501,000 | 표 2 보유 20%+거주 0 → 477,500,000×40%−25,940,000. 2029 0% → 597,500,000×42%−35,940,000 |

### PR-14 · PR-14 공제 한도 20억/10억 — 선행조건 재확인

`lthd-nbl-2028-7` · 크기 XL

**법령** — 소득세법 §95⑤1호(납세자별 연간 10억, 2028년 20억)·2호(양도 주택별 10억, 2028년 20억, 공동소유·분할양도는 비율 안분), ⑨(고가주택 차익·공제액은 대통령령 위임), 부칙 §11①. 원문 확인. 영 §160은 개정되지 않았다 — 현행 시행령 MST 293911(제37050호, 2026.12.31.)은 §153①4호·§168의8③9호의 법률명만 바꾼 타법개정이다.

**현행 동작** — 미착수. 한도 로직이 없고 고지 문구에만 있다. 75억/25억 · 보유·거주 10년 2028년 양도에 33.6억을 전부 공제한다.

**바꿀 곳**
- Q-3(안분 후 한도 + 두 값 병기)은 2026-12-23 사용자 확정이고 이를 바꿀 시행령이 아직 없다. 착수 가능
- plan.md:210(L-2) 현행 315,810,000과 기대값 922,935,000 / 1,372,935,000 확인. 병기할 반대 순서 값은 1,066,935,000 / 1,444,935,000
- 부록 줄 정정: transfer-tax-lthd.ts 661→685, transfer-tax-aggregate-asset-records.ts 380→389, transfer-tax-aggregate-once.ts 165→179, types/transfer.types.ts 262→284·1522→1646, transfer-tax-one-house-unit.ts 109→118, engine-input.ts 275→284
- 800줄 근접: transfer-tax-aggregate-once.ts 732 · transfer-tax-aggregate-group-tax.ts 720
- multi-transfer-tax-validate.ts:269와 AggregateSettingsPanel.tsx:64·:88의 «250만원»·과세연도 지적은 PR-6에서 처리돼 해당 줄이 바뀌었다

**새 필드**
- 올해 이미 쓴 장기거주 소득공제액(양도 2028.1.1. 이후 주택) — ①②③④⑤⑧⑫⑬⑭와 다건 입력, 결과의 한도 적용 전후 금액 ⑦

**문구·법령 상수·검증 목록**
- long_residence_deduction 고지 제거(⑥⑦⑧ 산입 미반영은 별도 항목으로 남김), CURRENT_LAW_REVISION_LEVEL +1
- §95⑤·⑨ 조문 상수를 추가하면 additions-transfer-amendment-2027.ts에 announced로 함께 등록

**깨질 테스트**
- 공제액이 10억을 넘는 2028년 이후 테스트만 영향. 이번에 한도를 넣어 실행하지 않았다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| L-2 | 1주택 75억/25억, 보유·거주 10년 | 2028·2029 모두 315,810,000 · 지방 31,581,000 | 2028 922,935,000 · 92,293,500 / 2029 1,372,935,000 · 137,293,500 | 과세차익 50억×(75−12)/75=42억, 80%=33.6억 → 한도 20억/10억. (42억−20억−250만)×45%−65,940,000 · (42억−10억−250만)×45%−65,940,000 |
| L-8 순서 확인 | 1주택 20억/5억, 보유·거주 10년 + 기본공제 2,500만원, 2029 | 17,810,000 · 지방 1,781,000 | 17,810,000(안분 뒤 공제 4.8억 < 10억이라 한도에 안 걸림) | 순서를 뒤집으면 12억→10억으로 잘린 뒤 ×40%=4억 → 175,000,000×38%−19,940,000=46,560,000이 되어 실패한다 |

### PR-15 · PR-15 용도변경 2종 — 부칙 원문과 호출처 정정

`lthd-nbl-2028-8` · 크기 M · 대기: V-10 사용자 결정(questions 2번) — 2027.1.1. 이후 변경분은 결정 없이 착수 가능

**법령** — 소득세법 §95⑪1호(양도일 기준 §104⑦ 각 호 주택이면 비주택 보유기간만)·2호(주택 거주기간+비주택 보유기간)·⑫(기산일), 부칙 §12(2027.1.1. 이후 변경 + 2028.1.1. 이후 양도). 비주택→주택은 부칙 §11⑤로 시행일 전 양도만 종전 §95⑤⑥. 원문 확인.

**현행 동작** — 미착수. 주택→비주택은 변경 당시 다주택이면 변경일, 아니면 취득일부터 센다(transfer-tax-lthd-start.ts의 resolveLTHDStartDate). 비주택→주택 혼합공제는 시작일(2025-01-01)만 있고 종료일이 없다.

**바꿀 곳**
- 비주택→주택 혼합공제 종료를 넣을 곳은 5곳: transfer-tax-lthd.ts:325, redevelopment-lthd.ts:398, transfer-tax-mixed-use-usage-change.ts:178(계획 뒤 추가), NonHousingConversionSection.tsx:89(화면), 상수 tax-utils.ts:630
- 부록 줄 정정: types/transfer.types.ts 1273→1378·1277→1382, tax-utils.ts 616→630, redevelopment-lthd.ts 396→398, Step4.tsx 384→402, transfer-tax-building-schemas.ts 533→536
- V-10(2026.12.31. 이전에 바꾼 주택→비주택): 부칙 §12가 ⑪⑫ 적용을 2027.1.1. 이후 변경으로 한정하고 그 전 변경분의 규정이 없음을 원문으로 확인. 시행령도 없다 → questions 2번
- L-10 현행값을 다시 실행: 다주택 아님 405,435,000 / 다주택 607,935,000으로 계획과 같다

**새 필드**
- 양도일 기준으로 종전 주택이 §104⑦ 각 호에 해당하는지(3지선택) — ①②③④⑤⑧⑫⑬⑭. 기존 gbWasMultiHouseAtConversion(변경 당시 기준)은 재사용하지 않는다

**문구·법령 상수·검증 목록**
- usage_conversion 고지 제거(V-10 잔여 고지는 유지), CURRENT_LAW_REVISION_LEVEL +1
- Step4.tsx:404·:409의 §95⑤ 문구

**깨질 테스트**
- __tests__/tax-engine/transfer-tax/conversion-lthd-start-date.anchor.test.ts와 case-35-house-to-commercial.test.ts는 2024년 양도라 불변이어야 한다. 2028년 이후 양도 용도변경 테스트는 이번에 바꿔 실행하지 않았다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| L-10 | 주택→상가, 취득 2010-06-01, 변경 2027-01-04, 거주 60개월, 20억/5억, 2028-06-01 양도, 양도일 기준 중과 아님 | 405,435,000 · 지방 40,543,500 (보유 18년 30%) | 526,935,000 · 52,693,500 | 거주 60개월 + 비주택 16개월=76개월 → 6년 12%. 15억×0.88−250만=1,317,500,000×45%−65,940,000 |
| L-10b | L-10에서 양도일 기준 §104⑦ 각 호 해당 | 405,435,000(변경 당시 다주택 아님으로 입력한 경우) | 607,935,000 · 60,793,500 | 비주택 보유 1년 4개월 → 3년 미만 0%. 1,497,500,000×45%−65,940,000 |
| 경계일 | 변경 2026-12-31 / 2027-01-01, 양도 2027-12-31 / 2028-01-01 | 모두 종전 처리 | 변경 2027-01-01 그리고 양도 2028-01-01인 경우만 ⑪ 적용 | 부칙 §12 |

### PR-16 · PR-16 조특법 공제율 연동 — 완료분 제외와 경로 수 정정

`lthd-nbl-2028-9` · 크기 L

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 현행값 125,060,000(24%)은 추가공제율이 붙지 않은 입력의 값이라 anchor의 입력(추가율 10%)과 맞지 않는다. 이 값을 실패 확인 기준으로 쓰면 다른 사안을 비교하게 된다.
  - 고칠 내용: 현행을 2028·2029 모두 105,060,000 · 지방 10,506,000(보유 12년 24% + 추가율 10% = 34%)으로 고친다. 식: 500,000,000 × 66% − 2,500,000 = 327,500,000 × 40% − 25,940,000. 기대값 129,060,000 / 153,060,000은 맞다. 입력은 new-2028-2029-3 N3-1의 것(2017-01-02 등록·임대개시, 비아파트)을 쓴다.
  - 근거: new2829/p1.ts 재실행: 2028-12-31·2029-01-01·2029-06-01 모두 공제율 34%, 산출 105,060,000, 지방 10,506,000. §97의4를 고르지 않으면 125,060,000이다.

**법령** — 조특법 제22152호(MST 292831) §97의3·§97의4·§98의2·§98의3·5·6, §97의11(매입임대아파트) — 계획 §3.5와 감사 기록을 따랐고 이번에 조특법 본문을 다시 조회하지 않았다. 새로 확인한 것: 지특법 제22178호(MST 294285) §167의7 신설 — 2028.1.1.부터 조특법 §97의11① 양도의 개인지방소득세 가산율 +10/1000(3주택 이상 +15/1000).

**현행 동작** — 미착수. §98의4 양도기한과 §97·§97의2·§98 양도기한(R-6·R-8)은 이미 반영돼 있다(unsold-98-period-gates.ts:98-104, capital-apartment-sale-deadline.ts).

**바꿀 곳**
- plan.md:383 완료 기준 «L-9·R-6·R-8·X-6~X-8» → «L-9·X-6~X-8». R-6·R-8은 2027-01-01에 구현 완료
- plan.md:159 «§97의3 2경로(일반·재개발)» → 4경로: transfer-tax-lthd.ts:659, transfer-tax-lthd-rental97-split.ts:56(분리취득), transfer-tax-redevelopment-steps.ts:404, transfer-tax-mixed-use-rental97.ts:72(겸용)
- §98의2도 분리취득(transfer-tax-lthd-982-split.ts)과 겸용(transfer-tax-mixed-use-unsold982.ts)이 table2HoldingRateAt을 따로 부른다
- 지방소득세: 공제율 연동은 과세표준을 통해서만 지방에 닿으므로 중과가 없는 X-6·X-7·L-9의 지방소득세는 국세의 10%다. 중과 주택인 매입임대아파트는 지특법 §167의7이 필요하므로 PR-21 항목에 함께 적는다
- 부록 줄 정정: transfer-tax-lthd-rental97.ts 43→55·47→59·63→77·139→145, rental-97-router.ts 123→132·173→183, transfer-tax-schema-reductions.ts 195→205, transfer-tax-lthd-982-step.ts 76→129, unsold-hybrid-p4.ts 123→188·220→285, unsold-hybrid-p5.ts 99→104, transfer-tax-precalc.ts 353→361, filing-form-codes.ts 45→46·58→61, filing-rate-code.ts 50→51·184→191

**새 필드**
- 조정대상지역 매입임대아파트 여부, §97의11⑧ 단서 해당 여부(§97의3 선택 + 양도 2028.1.1. 이후) — ①②③④⑤⑧⑫⑬⑭

**문구·법령 상수·검증 목록**
- 명칭 전환(장기거주 소득공제 · 장기보유 소득공제), 항 번호 상수: legal-codes/transfer.ts:243·249·253·255·695
- purchased_rental_apartment 고지에 지특법 §167의7(지방소득세 특례) 추가. 상수를 만들면 검증 목록에 announced로 등록

**깨질 테스트**
- 단건 표만 바꾼 임시 실행에서 이미 실패한 rental-97-3-purchase-reg-deadline 2건 · transfer.route.rental-97-3-apt-purchase-0711 1건은 PR-11에서 재계산한다. §98의2 2028·2029 테스트는 이 PR에서 집계

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| L-9 | §98의2, 차익 5억, 거주 0, 보유 18년 이상 | 2028·2029 모두 93,110,000 · 지방 9,311,000 (40%) | 2028 133,060,000 · 13,306,000 / 2029 173,060,000 · 17,306,000 | 표 2 보유 20%: 397,500,000×40%−25,940,000. 2029 0%: 497,500,000×40%−25,940,000 |
| X-6 | §97의3 민간건설임대 100% 임대, 차익 5억 | 36,185,000 · 지방 3,618,500 (70%) | 동일(2028·2029) | 5억×0.3−250만=147,500,000×35%−15,440,000 |
| X-7 | §97의4 추가율 10%, 거주 0, 보유 12년, 차익 5억, 비아파트 | 2028·2029 모두 105,060,000 · 지방 10,506,000(24%+추가율 10%) | 2028 129,060,000 · 12,906,000 / 2029 153,060,000 · 15,306,000 | 12%+10%=22%: 387,500,000×40%−25,940,000. 10%: 447,500,000×40%−25,940,000(V-16) |
| §97의3 매입임대아파트 | 조정대상지역 매입임대아파트, ⑧ 단서 비해당 · 모름, 차익 5억 | 36,185,000(종전 70%) | 2028 113,060,000 · 지방 11,306,000 / 2029 173,060,000 · 17,306,000(거주 0, 중과 아님) | 30%: 347,500,000×40%−25,940,000. 미적용: 497,500,000×40%−25,940,000 |

### PR-16b · PR-16b 검증 목록 2차 — 건수 정정

`lthd-nbl-2028-10` · 크기 S · 대기: 2028.1.1. 이후 머지

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 지금 확인할 수 있는 항목을 착수 때로 미뤘다.
  - 고칠 내용: 「있음」으로 확정한다. lib/legal-verification/manifest/additions-local.ts:216-224 PROPERTY.LOCAL_INCOME_TAX_RATE에 「과세표준의 1천분의 16」이 이미 들어 있다.
  - 근거: manifest 파일 직접 확인. 현행 지방세법 §103의3①8호 원문(MST 294261)에도 같은 문언이 있다.

**법령** — 소득세법 제22151호 부칙 §1 1호: 2028.1.1. 시행. 원문 확인.

**현행 동작** — 양도세 announced 규칙은 2028.1.1. 시행분 8건이다(additions-transfer-amendment-2027.ts:21·32·40·52·60·68·76·85).

**바꿀 곳**
- plan.md:384 «검증 목록 2차(5건)» → 8건: §95②·③·④·④1호·④2호·⑩·⑪·§104①. PR-14·16에서 새로 announced로 등록하는 조문도 더한다
- §104① 키워드 «100분의 26»은 2028.1.1. 시행본에서 그대로 통과한다
- 지방세법 §103의3①8호가 바뀌는지 감지할 키워드(«1천분의 16»)가 목록에 있는지 착수 때 확인
- 가이드(app/guide/transfer-tax/page.tsx:339) 비사업용 행에 2028년 값 추가

**문구·법령 상수·검증 목록**
- basis · announcedMst 제거, npm run verify:legal:refresh 후 통과 확인

**깨질 테스트**
- __tests__/lib/legal-verification-coverage-complete.test.ts의 고정 문언

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| 16b | npm run verify:legal (2028.1.1. 이후) | 8건이 공포본(MST 292829) 대조 | 전건 시행본 대조로 통과 | 세액 불변 — 계산 anchor 없음 |

## 시행령·시행일 대기

### W-1 · 2027년분 1세대 1주택 공정시장가액비율 반영

`property-tax-6` · 크기 S · 대기: 지방세법 시행령 §109①2호 단서의 2027년분 개정 미공포(2027-01-01 현행본 MST 294127 확인)

**법령** — 지방세법 시행령 §109①2호 단서. 2027.1.1. 시행본은 「2026년도에 납세의무가 성립하는 재산세」만 정한다. 이 항의 개정 이력은 2022.6.30, 2023.3.14, 2023.6.30, 2024.5.28, 2025.5.27, 2026.5.29로 최근 3년은 매년 5월 말이었다.

**현행 동작** — 2027년분은 60%로 계산한다. 현행 시행령과 일치하므로 지금 고칠 세액은 없다.

**바꿀 곳**
- lib/tax-engine/legal-codes/property.ts:334 ONE_HOUSE_FMR_BRACKET_YEARS에 2027 추가(비율이 같을 때). 비율이 달라지면 연도별 표로 바꾼다
- lib/tax-engine/data/comprehensive-historical.ts:322-336 getPropertyFmrForProration은 같은 배열을 읽고 6억 초과 비율만 쓴다
- 배열에 2027이 들어가면 종부세 고지(comprehensive-amendment-2027-notice.ts:42)와 property-tax-1의 고지가 함께 사라진다

**문구·법령 상수·검증 목록**
- legal-codes/property.ts:52-53, 328-333과 property-tax.ts:8, 85-86, 126의 연도 표기
- 매니페스트에 §109 규칙이 있으면 개정 시행 뒤 키워드의 연도를 확인한다

**깨질 테스트**
- 세액이 바뀌는 2027 anchor: property-tax-1의 새 anchor, 종부세 2027 anchor(residence-deduction-2027, one-house-credit-2027, joint-comparison-2027, prior-year-2027 중 1주택 사례). 비율이 확정된 뒤 실행해 확인한다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| PT6-A1 | 5억 1세대1주택, 도시지역, 2027 | property-tax-1 반영 뒤 924,000 | 2027년분 비율이 공포된 뒤 확정 | 참고: 2026년과 같은 44%라고 가정하면 620,000. 법정 근거가 없어 기대값으로 쓰지 않는다 |

### W-2 · [보류] 성실신고확인 세액공제(지특 §92의4, 2027.7.1. 시행)

`acquisition-10` · 크기 S · 대기: 지방세법 시행령·지특법 시행령의 위임 규정(대상 취득, 확인자, 한도 금액) 미공포. 2027.1.1. 시행본 두 시행령의 목차에 해당 조문이 없음을 확인

**법령** — 원문 확인. 지방세법 §20의2①: 「대통령령으로 정하는 취득」에 한해 세무사 등이 작성한 성실신고확인서 제출 가능. 지특법 §92의4①: 제출하면 취득세의 5%를 납부할 세액에서 공제, 한도는 「120만원(법인 150만원)의 범위에서 대통령령으로 정하는 금액」. ② 과소신고 10% 이상이면 추징, ③ 5년간 배제. §180 단서에 §92의4 추가(다른 감면과 함께 적용). 시행: 부칙 §1 2호·§14, 지방세법 부칙 §8 — 2027.7.1. 이후 취득분.

**현행 동작** — 관련 입력·계산·안내가 없다(grep 0건).

**바꿀 곳**
- 시행령 공포 뒤 착수. 공제는 acquisition-reduction-select.ts의 「큰 것 하나」 비교 뒤에 별도로 차감하는 구조가 필요하다(§180 단서)
- lib/legal-verification/manifest/additions-local.ts:561-565 — §180 키워드 「제92조 및 제92조의2와 다른 지방세 특례 규정이」가 2027.7.1. 시행본에서 깨진다. 이 교체는 시행일에 맞춰 단독으로도 해야 한다

**새 필드**
- 예상: 성실신고확인서 제출 여부 1개(개인·법인은 기존 취득자 구분 사용). 확정은 시행령 공포 뒤

**문구·법령 상수·검증 목록**
- 지방세법 §20의2, 지특법 §92의4 등록
- 2027.7.1. 이후 취득에 「확인서를 내면 공제가 있을 수 있음」 고지를 먼저 넣을지는 Q-7

**깨질 테스트**
- 없음(신설)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| A10-1 | 개인 건물 신축 취득세 본세 20,000,000, 취득 2027-07-01, 확인서 제출 | 공제 없음(입력 칸 없음) | 시행령 대기 — 산식상 5%=1,000,000이며 시행령이 정할 대상·한도를 알 수 없어 확정하지 않는다 | §92의4① 20,000,000×5% |
| A10-2 | 같은 건물 취득 2027-06-30 | 공제 없음 | 공제 없음 | 부칙 §14 |

### W-3 · 2027.7.1. 이후 금번 증여의 가업승계 특례 계산 열기(가업 요건·업종 안분)

`inh-gift-5` · 크기 L · 대기: 조특령 §27의6과 상증령 §15의 후속 개정(미공포). 2026.12.31. 공포된 조특령(MST 293949)은 농어촌공사 법명 변경뿐인 타법개정이며 §27의6은 종전 문언이다.

**법령** — 조특법 §30의6①(상증법 §18의2①1호 가~라목 요건)·⑦(업종별 안분). 대통령령 위임: 업종 범위(다목), 제외 사업(라목 단서), 매출액 비율 등 안분방법(⑦), 가업 승계 요건(①). 10년 사후관리의 정당한 사유와 대표이사 유지 기간(현행 영 §27의6⑥1호는 5년)도 영 개정을 확인해야 한다.

**현행 동작** — inh-gift-1의 차단 상태가 유지된다.

**바꿀 곳**
- lib/tax-engine/gift-family-business-asset-equivalent.ts — 가업자산상당액에 업종 안분을 더한다. 법인 총자산 비율(영 §27의6⑩)과의 적용 순서는 영에 따른다
- components/calc/gift/GiftSpecialTreatmentSection.tsx:128 부근 — 2개 이상 업종 여부와 영이 정하는 매출액 입력, 심사위원회 인정 여부 확인 칸
- lib/calc/special-treatment-era-rule.ts — 금번 증여 차단 해제

**새 필드**
- 2개 이상 업종 영위 여부, 가업 업종 매출액, 전체 매출액(가칭 — 영 공포 후 확정). 금번 증여 creditInput 또는 특례 주식 행에 두며 ①②③④⑤⑦⑧⑩⑫⑭와 이력 불러오기에 닿는다. 사이드바(⑥)는 확인 필요

**문구·법령 상수·검증 목록**
- 영 공포 후 안분 조항 상수와 매니페스트 등록
- 사후관리 10년은 계산 기능이 없으므로 안내 문구로만 적는다

**깨질 테스트**
- 영 공포 후 다시 확인

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| SP-1 | 단일 업종, 500억, 25년, 2027-07-01 | 차단(inh-gift-1 이후) | 8,600,000,000 | ER-3과 같음. 안분이 필요 없는 경우라 법률만으로 정해진다 |

### W-4 · 자기주식 처분·취득에 따른 이익의 증여 계산

`inh-gift-6` · 크기 L · 대기: 상증령 §29·§29의2 후속 개정(미공포). 현행 영은 「증자에 의하여 증가한 주식수」「감자후 지분비율」로만 산식을 정한다.

**법령** — 상증법 §39③④, §39의2②③(본문 실독). 처분·취득은 발행주식총수가 변하지 않아 현행 영의 산식을 그대로 대입하면 자기주식을 분모에 넣는지에 따라 값이 달라진다. 법률에 답이 없다.

**현행 동작** — 계산 유형이 없다(inh-gift-3 이후 고지만).

**바꿀 곳**
- lib/tax-engine/gift-deemed/capital-increase.ts·capital-increase-allocation.ts·capital-decrease.ts·capital-decrease-multi.ts — 영이 정한 주식수 기준에 맞춰 처분·취득 분기 추가
- lib/calc/gift-deemed-type-meta.ts:22-24, components/calc/deemed-gift/shared.tsx:76-79 — 별도 유형으로 둘지 증자·감자 안의 선택지로 둘지 영을 보고 정한다

**새 필드**
- 거래 구분(신주 발행/자기주식 처분, 소각/자기주식 취득), 법인 보유 자기주식수(가칭)

**문구·법령 상수·검증 목록**
- lib/legal-verification/manifest/additions-inheritance-decree-gift-deemed.ts:39·77의 영 조 제목 키워드가 영 개정 때 바뀔 수 있다

**깨질 테스트**
- 영 공포 후 다시 확인

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| TS-1 | 발행 10만 주(자기주식 2만 주 포함), 처분 전 1주 1만원, 특수관계 제3자에게 2만 주를 5천원에 처분 | 계산 없음 | 영 공포 전 확정 불가: 80,000,000 또는 83,320,000 | 유통주식 기준 (1만원×8만+5천원×2만)÷10만 = 9,000원 → 4,000원×2만. 발행주식총수 기준 ÷12만 = 9,166원 → 4,166원×2만 |
| TS-2 | 대주주 5만/10만 주, 특수관계인 주식 2만 주를 회사가 시가 1만원보다 낮은 5천원에 취득 | 계산 없음 | 영 공포 전 확정 불가: 50,000,000 또는 62,500,000 | 5천원×2만×지분비율. 자기주식 포함 50%, 제외 5만÷8만 = 62.5% |

### W-5 · §18의2⑩ 소득세 상당액 공제와 §63②4호 해외 상장신청 법인 평가 계산

`inh-gift-7` · 크기 M · 대기: 상증령 §15㉑(현행은 양도소득세 상당액만 규정)과 §57(4호의 시장·기간·평가방법 규정 없음) 후속 개정.

**법령** — 상증법 §18의2⑩(2027.1.1. 이후 부과분, 상속개시일과 무관, 부칙 §2①), §63②4호(2027.1.1. 이후 상속·증여, 부칙 §8). 두 규정 모두 계산방법을 대통령령에 위임했다.

**현행 동작** — 추징 계산기의 공제 칸은 사용자가 금액을 직접 넣고 라벨이 「양도소득세 환원 공제」다(app/calc/family-business-postmgmt/page.tsx:420-426). 결과의 산출세액에서 입력액을 그대로 뺀다.

**바꿀 곳**
- app/calc/family-business-postmgmt/page.tsx:421-425 라벨·설명과 components/calc/inheritance/postmgmt/FamilyBusinessResultSection.tsx:92·248, lib/calc/besshi-buppyo-6-data.ts:69 문구를 영 문언에 맞춘다
- lib/tax-engine/property-valuation/pre-ipo-listing-section-63-2.ts:42 preparationType에 해외 상장신청 추가, PreIpoListingToggle.tsx 선택지, Zod 열거형

**새 필드**
- preparationType에 해외 상장신청 값(가칭 overseas_listing) — ④·⑤·⑦·⑧·⑫·⑭

**문구·법령 상수·검증 목록**
- lib/calc/inheritance-required-inputs.ts:410-412 고지와 inh-gift-3의 §63②4호 고지를 지운다
- 상증령 매니페스트 규칙 갱신

**깨질 테스트**
- __tests__/components/inheritance-family-business-amended-2027.anchor.test.tsx(⑩ 고지 표시를 확인하는 테스트)는 고지를 지울 때 함께 고친다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| OV-1 | 영 공포 후 작성 | 해외 상장신청은 선택할 수 없고 보충적 평가가 적용됨 | 영 공포 전 확정 불가 | 시장·기간·평가방법이 모두 대통령령 위임 |

### W-6 · (시행령 뒤) §71의3 수도권 밖 이주 시 수도권주택 감면 계산

`new-2028-2029-4` · 크기 L · 대기: 조특법 시행령(§71의3 위임) 미공포. 현행 조특령 MST 293949에 해당 조문 없음. 기존 계획의 PR-20과 같은 작업

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[medium]** 입력이 1세대1주택·거주 120개월·양도 20억·특수관계인 아닌 매수인이므로 소득세법 §103① 단서의 기본공제 2,500만원 대상이다. 그런데 기본공제를 250만원으로 두고 12,840,000에서 감면을 계산했다. §71의3 요건(특수관계인 외의 자에게 양도)을 모두 충족했다고 하면서 기본공제 요건은 모르는 것으로 둔 셈이라 법정 기대값이 아니다.
  - 고칠 내용: longResidenceFacts(특수관계인 아님·비거주자 아님)를 입력에 넣고 현행을 7,440,000으로 바꾼다. N4-1: 감면 3,720,000 → 결정 3,720,000, 농특세 744,000. N4-2: 감면 1,860,000 → 결정 5,580,000, 농특세 372,000. N4-3(2028): 감면 2,232,000 → 결정 5,208,000. 식: 400,000,000 × 20% − 25,000,000 = 55,000,000 × 24% − 5,760,000 = 7,440,000. 질문 4의 예시도 「7,440,000 → 3,720,000」으로 고친다. 거주 기간을 5~9년으로 바꾼 사례를 따로 두면 250만원 경우도 검증된다.
  - 근거: 직접 실행: 같은 입력에 사실을 답하면 2027-06-01·2028-06-01 모두 과세표준 55,000,000, 산출 7,440,000. 기존 계획 B-1의 정부 예시도 7,440,000이다. §71의3① 원문에 「대통령령으로 정하는 특수관계인 외의 자에게 양도」가 있다.

**법령** — 원문 확인(KoreanLaw MCP). 조특법 §71의3, 2027.1.1. 시행.
- ① 60세 이상: 2027년 50%·한도 5억원, 2028년 30%·3억원.
- ② 지방주택을 취득해 이주: 2027년 25%·2억원, 2028년 15%·1억원.
- 한도는 수도권주택 단위이고 공동소유·분할양도는 비율로 안분(③). ①②는 중복 적용하지 않는다(⑥). 5년 내 수도권 주택 취득·재이주 등은 추징(④⑤).
- 법률로 정해진 요건: 거주 5년 이상, 양도일 현재 2년 이상 계속 거주, 양도일 전후 6개월 내 이주, 특수관계인 외의 자에게 양도.
- 대통령령 위임: 수도권주택의 정의, 이주 지역, 연령의 배우자 예외, 이주용 주택, 특수관계인, 이주 판정.
- §133 종합한도 열거에 없다. 농특세법 §4·농특세령 §4(MST 293867)의 비과세 열거에도 없다.

**현행 동작** — 감면 계산 없음. 1주택·수도권(또는 모름)·거주 60개월 이상·2027~2028년이면 `capital_area_relocation` 고지만 나온다(amendment-2027-notice.ts:268-281). 강남 1주택 20억/10억, 거주 10년: 2027·2028년 모두 12,840,000(실측 — 기본공제 2,500만원 사실을 답하지 않은 입력. 답하면 7,440,000).

**바꿀 곳**
- lib/tax-engine/transfer-reductions/metadata.ts · types.ts:50 · period-check.ts:396 부근 — 감면 id 추가(가칭 `capital_relocation_71_3`), 양도일 2027.1.1.~2028.12.31.
- lib/tax-engine/transfer-tax-reductions-calc.ts:166 `calcReductions` — 후보 추가. 주택 단위 한도라 aggregate-reduction-limits.ts의 연간·5년 한도군에 넣지 않는다
- lib/tax-engine/transfer-tax-rural-surtax.ts:87 `RURAL_SURTAX_TABLE` — 공포된 농특세령을 확인해 등재(지금 문언으로는 taxable)
- lib/tax-engine/transfer-local-income-tax.ts:47 `OWN_LOCAL_RELIEF_TYPES` — 지특법 자체 조문이 없다. §167의2 기한 처리는 지방소득세 담당 PR의 결과를 따른다
- §97의10 구현(`public_rental_land`)이 닿은 곳을 그대로 따른다: transfer-tax-schema.ts:153 · transfer-tax-schema-reductions.ts:110 · transfer-tax-api-reductions.ts:165 · transfer-tax-validate-reductions.ts:167 · UnifiedReductionPanel.tsx:577 · UnifiedReductionPanel-defaults.ts:20 · asset-kind-gate.ts:249 · transfer-tax-aggregate-pickers.ts:311 · transfer-reduction-type-labels.ts:34 · reduction-eligible-income.ts:71
- 고지 `capital_area_relocation` 제거 또는 확인 필요로 전환, `CURRENT_LAW_REVISION_LEVEL` +1(현재 23)

**새 필드**
- 연령(또는 60세 이상 여부), 이주일과 이주 지역, 이주용 주택 취득 여부, 양도일 현재 계속 거주 2년 여부, 특수관계인 아님, 지분율(기존 값 재사용). 이름과 형태는 시행령 확인 뒤 정한다. 닿는 지점은 ①~⑧과 ⑨⑩⑫⑬⑭ 전부
- 특수관계 여부는 `rpSaleCounterparty`(relatedPartyCounterpartyOf)를 먼저 읽는다

**문구·법령 상수·검증 목록**
- 상수를 `TRANSFER_AMENDMENT_2027.CAPITAL_AREA_RELOCATION`에서 정본(`TRANSFER_REDUCTION_ARTICLE`)으로 옮긴다
- Step5.tsx:655 「총 25개 조문」 문구와 UnifiedReductionPanel.tsx:5 주석
- 조특령 신설 조문을 additions-transfer-decree*.ts에 등록

**깨질 테스트**
- __tests__/tax-engine/transfer-tax/reduction-inventory-count.anchor.test.ts:30-31 — `ALL_REDUCTION_IDS` 25개 고정(grep 확인)
- 고지를 없애면 `capital_area_relocation`을 기대하는 6개 파일: amendment-2027-form-notices · amendment-2027-judgment-menus · amendment-2027-notice · amendment-2027-form-notice-card · long-residence-actual-one-house.wiring · long-residence-non-resident.wiring

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N4-1 | 강남 1주택 20억/10억, 2014-12-01 취득, 거주 120개월, 기본공제 2,500만원(특수관계인 아님·비거주자 아님), §71의3① 요건 전부 충족, 양도 2027-06-01 | 7,440,000 (기본공제 2,500만원 사실을 답한 입력) | 감면 3,720,000 → 결정세액 3,720,000. 농특세 744,000(농특세령 개정이 없을 때) | 검증 정정: 400,000,000×20%−25,000,000=55,000,000×24%−5,760,000=7,440,000에 감면율 적용 |
| N4-2 | 같은 사안, §71의3②만 충족, 양도 2027-06-01 | 7,440,000 (기본공제 2,500만원 사실을 답한 입력) | 감면 1,860,000 → 결정세액 5,580,000. 농특세 372,000 | 검증 정정: 400,000,000×20%−25,000,000=55,000,000×24%−5,760,000=7,440,000에 감면율 적용 |
| N4-3 | 같은 사안, §71의3①, 양도 2028-06-01 | 7,440,000 (기본공제 2,500만원 사실을 답한 입력) | 감면 2,232,000 → 결정세액 5,208,000 | 검증 정정: 400,000,000×20%−25,000,000=55,000,000×24%−5,760,000=7,440,000에 감면율 적용 |
| N4-4 | 경계: 2026-12-31 / 2028-12-31 / 2029-01-01 양도, 한도 초과 사안(산출세액 12억, 2027년, ①) | 2026-12-31과 2029-01-01은 capital_area_relocation 고지 없음(실측). 한도 사안은 계산 기능이 없다 | 2026-12-31·2029-01-01 감면 0 / 2028-12-31 30%. 한도 사안은 6억이 아니라 5억 | ① 기간 문언, ③1호 min(1,200,000,000 × 50%, 500,000,000) |

### W-7 · 지특법 §167의7① 세율 구현 — 국세 §97의11①과 같은 PR에서(시행령 공포 후)

`local-income-4` · 크기 M · 대기: 조특법 시행령(대상 주택·§97의11⑧ 단서의 적용기간) 미공포. 지특법 시행령(MST 294289)에도 §167의7을 받는 조문이 없다.

**법령** — 지특법 §167의7①과 조특법 §97의11①③⑧. 가산율은 지방세법 §103의3⑪2호(2028년)와 숫자가 같다(+1.0/+1.5%p). 그래서 이 특례가 따로 세액을 바꾸는 경우는 둘이다: 그 주택이 §103의3⑪의 대상이 아닐 때, 조특법 §97의11⑧ 단서로 적용기간이 2028년 밖일 때.

**현행 동작** — 조특법 §97의11① 자체가 미구현이라 국세·지방 모두 원칙 또는 §104⑧ 완화 가산율로 계산한다.

**바꿀 곳**
- lib/tax-engine/data/local-surcharge-rate-history.ts의 지방 가산율 해석에 매입임대아파트 특례 답을 더한다
- 국세 쪽 입력(매입임대아파트 해당 여부·적용기간 해당 여부)을 그대로 읽는다. 지방 전용 입력은 만들지 않는다
- local-income-3의 고지 문장을 제거하거나 적용 고지로 바꾸고 CURRENT_LAW_REVISION_LEVEL +1

**새 필드**
- 국세 §97의11 PR이 정하는 필드를 재사용(지방 전용 없음)

**문구·법령 상수·검증 목록**
- 2028.1.1. 이후 manifest의 basis·announcedMst 제거

**깨질 테스트**
- 미구현이라 아직 판단할 수 없다

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| LI4-1 | 2028-06-01 양도 매입임대아파트 2주택, 과표 497,500,000, §104⑧ 완화는 「아니오」 | 지방 27,256,000 (현행 일반 2주택 「아니오」 계산값) | 지방 22,281,000 | 17,306,000 + 497,500,000 × 1.0%. 과표가 같다는 전제이며 실제로는 조특법 §97의11③의 공제 적용으로 과표도 바뀌므로 국세 PR 확정 후 다시 계산한다 |

### W-7 · (시행령 뒤) §97의11 매입임대아파트: ⑥⑦ 감면, ①③ 완화 가산율과 공제, 지특법 §167의7

`new-2028-2029-5` · 크기 XL · 대기: 조특법 시행령(§97의11 대상 주택·양수인·⑧ 단서 기간) 미공포. 기존 계획의 PR-21과 같은 작업. 5a와 5b로 나눠 낸다

**법령** — 원문 확인(KoreanLaw MCP).
- ①: 적용기간 중 양도 시 기본세율 + 10%p(§104⑦1·2호) 또는 + 15%p(3·4호).
- ③: §95④에도 불구하고 §95② 공제를 적용(2028.1.1. 시행).
- ④: 종전 §97의3 대상은 임대기간분 공제율 30%. ⑤: 적용기간 뒤에는 종전 §97의3 미적용.
- ⑥⑦: 2027년 25%·2억원, 2028년 15%·1억원. 거주자별 누적 한도이고 공동소유는 지분으로 안분.
- ⑧: 적용기간은 2028년. 임대의무기간 중·조정대상지역 신규 지정·정비사업 등은 대통령령이 정하는 기간.
- 지특법 §167의7①: 지방 가산율 1%p / 1.5%p(2028.1.1. 시행).
- 대상 주택, 양수인, ⑧ 단서 기간은 모두 대통령령 위임.

**현행 동작** — 조정대상지역 2주택 10억/5억: 2027·2028년 모두 272,560,000(공제 0, +20%p), 지방소득세 27,256,000. 감면 선택지 없음. §97의3을 고르면 고지만 나오고 종전 70%로 계산한다.

**바꿀 곳**
- 5a(⑥⑦ 감면, M): lib/tax-engine/transfer-tax-reductions-calc.ts:166 후보 추가 · aggregate-reduction-limits.ts에 거주자별 누적 한도(⑦)를 별도 군으로 · transfer-tax-rural-surtax.ts:87 · 새 감면 id의 나머지 지점은 new-2028-2029-4와 같다
- 5b(①③, L): lib/tax-engine/data/multi-house-surcharge-rate-history.ts — 2028년 10·15%p는 §104⑧2호와 같은 율이지만 공제를 허용하는 점이 다르다. 공제 배제 축(transfer-tax-lthd.ts, 691줄)에서 이 주택만 예외
- 5b: lib/tax-engine/data/local-surcharge-rate-history.ts — 지특법 §167의7 가산율
- ④⑤(§97의3 30%·미적용)는 기존 계획 §6.4(399행)에서 PR-16이 질문 방식으로 처리하기로 했다. 여기서는 시행령의 대상 주택·적용기간으로 그 질문을 바꾸는 일만 한다
- 고지 `purchased_rental_apartment` 제거, `CURRENT_LAW_REVISION_LEVEL` +1

**새 필드**
- 매입임대아파트 해당 여부, 양수인 요건 충족, 적용기간 단서 해당, 이미 받은 §97의11⑥ 감면세액. 이름은 시행령 확인 뒤 정한다. 기존 임대 명부의 아파트·자동말소 사실과 겹치는지 먼저 확인한다

**문구·법령 상수·검증 목록**
- `PURCHASED_RENTAL_APARTMENT` 규칙에 ⑥⑦ 키워드 추가, 지특법 §167의7 규칙을 enforced로 전환, 조특령 신설 조문 등록

**깨질 테스트**
- __tests__/tax-engine/transfer-tax/reduction-inventory-count.anchor.test.ts:30 (개수 25)
- 고지를 제거하면 `purchased_rental_apartment`를 기대하는 단언(new-2028-2029-1에서 갱신된 것 포함)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N5-1 | 조정대상지역 2주택 10억/5억, 2016-12-01 취득, §97의11⑥ 요건 충족, 양도 2027-06-01(§104⑧ 완화 답 없음) | 272,560,000 | 감면 68,140,000 → 결정세액 204,420,000. 농특세 13,628,000(농특세령 개정이 없을 때) | 497,500,000 × 60% − 25,940,000 = 272,560,000. × 25% = 68,140,000 (한도 2억 미달). × 20% = 13,628,000 |
| N5-2 | 같은 주택, §97의11①③ 충족, 거주 0, 양도 2028-06-01 | 272,560,000 · 공제 0 · 지방 27,256,000 | 산출세액 195,310,000. 지방소득세 산출세액 19,531,000. 3주택이면 산출세액 217,435,000 | 2028년 표1 보유 11년 11%: 500,000,000 × 89% − 2,500,000 = 442,500,000. × 50% − 25,940,000 = 195,310,000. 3주택 × 55% − 25,940,000 = 217,435,000. 지방 442,500,000 × (4%+1%) − 2,594,000 = 19,531,000 |
| N5-3 | 경계: 2026-12-31 / 2027-12-31 / 2028-01-01 / 2028-12-31 / 2029-01-01 양도, ⑧ 단서 미해당 | 조정대상지역 2주택은 2026-11-30·2027-06-01·2028-06-01·2029-06-01 모두 272,560,000(기존 anchor) | ⑥ 감면율 0 / 25% / 15% / 15% / 0. ①은 2028년에만 | ⑥1·2호와 ⑧ 본문의 기간 문언 |

### W-8 · (시행령 뒤) §30의8② 기업승계 사업용 자산 감면 계산

`new-2028-2029-6` · 크기 L · 대기: 조특법 시행령(§30의8 위임) 미공포. 2028.1.1. 전 양도에는 영향 없음

**법령** — 원문 확인(KoreanLaw MCP).
- §30의8②: 양도소득세 20%, 한도 경영 연수 × 5천만원(①4호). 2028.1.1.~2030.12.31. 양도(부칙 §13①).
- 법률로 정해진 요건: 양도인은 60세 이상 거주자이고 20년 이상 경영. 양수인은 동종업종 10년 이상 경영한 내국인 또는 5년 이상 근무한 임직원인 거주자. 5년 내 양도인에게 되팔면 추징(③).
- 대통령령 위임: 사업용 자산의 범위와 비율, 기업승계의 정의, 경영기간 산정, 업종 제외.
- §133 종합한도(2028 시행본)에 30의8 없음. §127④⑤·§128·§132 연동은 승계기업의 ④ 감면에만 해당한다.
- 농특세: 농특세법 §4(MST 292823)·농특세령 §4(MST 293867)에 열거가 없어 지금 문언으로는 감면세액의 20% 과세.
- 지방소득세: 지특법에 대응 조문이 없어 §167의2(국세 감면액의 10%)에만 기댄다.

**현행 동작** — 감면 없음. 상가건물 20억/10억 2028-01-01 양도 257,010,000, 지방소득세 25,701,000, 농특세 0(실측).

**바꿀 곳**
- lib/tax-engine/transfer-tax-reductions-calc.ts:166 `calcReductions` 후보와 metadata.ts · period-check.ts(2028.1.1.~2030.12.31.). 나머지 지점은 new-2028-2029-4와 같다
- lib/tax-engine/transfer-reductions/asset-kind-gate.ts:249 — 시행령의 사업용 자산 범위에 맞춰 자산 종류를 제한
- app/api/calc/transfer/general-building-route-cards.ts:160 — 일반건물 토지·건물 파트에 감면을 나누는 규칙. 한도는 승계 1건 단위라 파트마다 중복 적용하지 않는다
- lib/tax-engine/transfer-tax-rural-surtax.ts:87 · transfer-local-income-tax.ts:47
- 고지 `business_succession`(부동산) 제거, `CURRENT_LAW_REVISION_LEVEL` +1

**새 필드**
- 기업승계 요건 충족 확인, 경영 연수(한도). 이름은 시행령 확인 뒤 정한다. 지점 ①~⑧과 ⑨⑩⑫⑬⑭

**문구·법령 상수·검증 목록**
- `TRANSFER_AMENDMENT_2027.BUSINESS_SUCCESSION`을 정본 상수로 옮기고 조특령 신설 조문 등록
- 농특세 판정표의 누락 감지 테스트(rural-surtax-table-covers-reduction-ids)에 새 id 반영

**깨질 테스트**
- __tests__/tax-engine/transfer-tax/reduction-inventory-count.anchor.test.ts:30 (개수 25)
- new-2028-2029-1에서 추가한 business_succession 고지 단언

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N6-1 | 상가건물 20억/10억, 2005-01-01 취득, 경영 20년, 요건 전부 충족, 양도 2028-01-01 | 257,010,000 · 지방 25,701,000 · 농특세 0 | 감면 51,402,000 → 결정세액 205,608,000. 농특세 10,280,400. 지방소득세는 §167의2가 2029.12.31.까지 연장된 경우 20,560,800 | 257,010,000 × 20% = 51,402,000. 한도 20 × 50,000,000 = 1,000,000,000 미달. 농특세 51,402,000 × 20%. 지방 205,608,000 × 10% |
| N6-2 | 같은 사안, 양도 2027-12-31 / 2030-12-31 / 2031-01-01 | 세 날짜 모두 257,010,000 · 지방 25,701,000 | 감면 0 / 51,402,000 / 0. 2030년 지방소득세는 §167의2가 2029.12.31.로 끝나면 25,701,000 | ② 기간 문언. 지방 감면은 §167의2의 적용기한에만 의존 |

### W-8 · (시행령 뒤) §30의8① 기업승계 주식 감면 계산

`new-2028-2029-7` · 크기 L · 대기: 조특법 시행령(주식 비율, 사업용 자산 비중을 고려한 소득 계산, 기업승계 정의) 미공포

**법령** — 원문 확인(KoreanLaw MCP). §30의8①: 법인세법 적용 기업의 주식 중 대통령령 비율 이상을 기업승계를 위해 양도한 소득(사업용 자산 비중을 고려해 대통령령으로 계산한 소득에 한정)에 20% 감면, 한도 경영 연수 × 5천만원. 양도인은 최대주주·60세 이상·20년 경영 거주자. 부칙 §13①로 2028.1.1. 이후 양도.

**현행 동작** — 주식 계산기에는 조특법 세액감면 단계가 없다. stock-transfer-finalize.ts:152의 `reductionAmount`는 0으로 고정이고 농특세 행도 없다. 비상장 대주주 차익 6억, 2028-01-01 양도 134,375,000(실측).

**바꿀 곳**
- lib/tax-engine/stock-transfer/stock-transfer-finalize.ts — 산출세액과 결정세액 사이에 감면 단계, 가산세 기준과 지방소득세 연동(현재 252줄)
- lib/tax-engine/stock-transfer/stock-transfer-aggregate.ts(775줄)·stock-transfer-tax.ts(748줄) — 둘 다 800줄에 가까워 새 모듈로 분리하고 호출만 더한다
- 새 파일(가칭 stock-business-succession.ts) — 요건, 감면 대상 소득 비율, 한도, 농특세
- 결과 카드·별지 제84호서식(StockFilingFormTable)에 감면세액과 농특세 행
- app/calc/stock-transfer-tax/steps/Step2.tsx(754줄)·Step3.tsx(708줄) — 입력 카드를 별도 컴포넌트로
- 고지 `business_succession`(주식) 제거

**새 필드**
- 기업승계 요건 확인, 경영 연수, 사업용 자산 비중(대상 소득 계산). 이름은 시행령 확인 뒤 정한다. 주식 마법사의 폼·normalize·④·⑤·⑦·⑧·Zod(stock-transfer-tax-schema.ts)·stock-transfer-engine-input.ts

**문구·법령 상수·검증 목록**
- 농특세 근거(농특세법 §5①1호)를 주식 결과에 표시
- 조특령 신설 조문 등록

**깨질 테스트**
- new-2028-2029-2에서 추가한 business_succession 고지 단언
- 별지 제84호서식 행 구성 snapshot은 구현 때 확인 필요

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N7-1 | 비상장 대주주(중소기업), 차익 600,000,000, 경영 20년, 대상 소득 비율 100%로 가정, 양도 2028-01-01 | 134,375,000 · 지방 13,437,500 | 감면 26,875,000 → 결정세액 107,500,000. 농특세 5,375,000. 지방 10,750,000(§167의2가 연장된 경우) | 597,500,000: 60,000,000 + 297,500,000 × 25% = 134,375,000. × 20% = 26,875,000. 한도 10억 미달. × 20% = 5,375,000 |
| N7-2 | 같은 사안, 2027-12-31 / 2030-12-31 / 2031-01-01 | 세 날짜 모두 134,375,000 | 감면 0 / 26,875,000 / 0 | ① 기간 문언 |

### W-9 · (시행령 뒤) §97의12 공공주택 현물보상분양권 특례 계산

`new-2028-2029-8` · 크기 L · 대기: 조특법 시행령(대상 사업, 기준일, ② 요건, ⑤ 양도차익 계산) 미공포

**검증 정정 — 아래 내용과 다르면 이 정정을 따른다**
- **[low]** 2026-12-31 대조군을 실측하지 않았고, N1-3은 세율표를 무엇으로 쓰느냐에 따라 결과가 비과세로 바뀐다.
  - 고칠 내용: N1-3 2026-12-31은 212,560,000 · [surcharge_relief]. 반드시 loadFallbackTransferRates를 쓴다고 명시한다. N8-3 2026-12-31은 298,500,000 · 고지 없음.
  - 근거: 직접 실행: loadFallbackTransferRates로는 2026-06-01~2027-06-01 모두 212,560,000(multi_house_2). makeMockRates로는 같은 입력이 모두 「1세대1주택 비과세」 0이다.

**법령** — 원문 확인(KoreanLaw MCP). 조특법 §97의12, 2027.1.1. 시행(부칙에 별도 적용례 없음).
- ① 요건을 갖춘 1세대의 현물보상분양권을 조합원입주권으로 보아 §89①4호 비과세. 요건: 기준일 현재 §89①3호가목 주택 보유, 양도일 현재 다른 주택·권리 없음 또는 거주용 1주택 취득 후 3년 이내 양도.
- ② 대체주택은 §89② 단서로 비과세.
- ③ 기존주택이 표2 대상이었던 분양권은 표2 공제율.
- 대통령령 위임: 대상 사업의 범위, 기준일, ②의 요건, 양도차익 계산(⑤), 신청.

**현행 동작** — 일반 분양권으로 계산한다. 분양권 10억/5억 2027-06-01 양도 298,500,000(60% 단일세율), 고지 `compensation_presale_right`. 분양권 보유 세대의 주택 양도는 212,560,000이고 이 고지가 없다(new-2028-2029-1에서 보완).

**바꿀 곳**
- lib/tax-engine/transfer-tax.ts 비과세 단계와 조합원입주권 비과세(§89①4호) 경로를 현물보상분양권에도 연다. 분양권 60·70% 세율(§104①1~3호)에서 제외
- 입주권 공제 계산(관리처분인가 전 차익)에 대응하는 양도차익 구분은 ⑤ 시행령을 따른다
- 주택 수 판정(`isHouseCountedRight`, long-residence-basic-deduction.ts:94)과 보유 권리 목록에 현물보상분양권 표지
- 고지 `compensation_presale_right` 제거, `CURRENT_LAW_REVISION_LEVEL` +1

**새 필드**
- 분양권이 현물보상분양권인지, 기준일, 기준일 현재 1세대1주택 여부, 대체주택 취득일. 보유 권리 행(presaleRights)과 양도 자산 양쪽. 이름은 시행령 확인 뒤 정한다. 지점 ①~⑧과 ⑨⑩⑫⑬⑭

**문구·법령 상수·검증 목록**
- `COMPENSATION_PRESALE_RIGHT` 상수를 정본으로 옮기고 ①③ 키워드 추가

**깨질 테스트**
- 고지를 제거하면 `compensation_presale_right`를 기대하는 단언: amendment-2027-form-notices.anchor.test.ts:123, amendment-2027-notice.anchor.test.ts:186

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N8-1 | 현물보상분양권 10억/5억, ① 요건 충족, 양도 2027-06-01 | 298,500,000 (497,500,000 × 60%) | 비과세, 0 | ①로 §89①4호를 적용하고 양도가액 10억원이 12억원 이하 |
| N8-2 | 분양권 보유 세대의 대체주택 10억/6억, ② 요건 충족, 양도 2027-06-01 | 212,560,000 | 비과세, 0 | ②로 §89① 3호를 적용하고 양도가액 10억원이 12억원 이하 |
| N8-3 | N8-1을 2026-12-31에 양도 | 실측하지 않음 | 일반 분양권 그대로(특례 미적용) | 2027.1.1. 시행 |

### W-10 · (시행령 뒤) §71의2①3호 그 밖의 비수도권 지역 요건 판정

`new-2028-2029-9` · 크기 S · 대기: 조특법 시행령 §68의2 개정(3호 대상 주택의 소재지·가액) 미공포

**법령** — 원문 확인(KoreanLaw MCP). 조특법 §71의2①3호 「수도권 밖의 지역으로서 제1호 및 제2호에 해당하지 아니하는 지역」. 부칙 §16으로 2027.1.1. 이후 취득분부터, 취득기한은 2029.12.31. 대상 주택의 소재지·가액은 대통령령 위임인데 조특령 §68의2(MST 293949)에는 1·2호만 있다.

**현행 동작** — 이미 처리돼 있어 시행령 전에는 할 일이 없다. `popDeclineOtherRegion`(population-decline-71-2.ts)이 3호 지역을 가리고, 법률 요건(선후·1채)에서 탈락하면 침묵, 나머지는 불성립 + 확인 필요(`POP_DECLINE_OTHER_REGION_PENDING`)로 비과세 결론을 가를 때 알린다.

**바꿀 곳**
- lib/tax-engine/transfer-reductions/population-decline-71-2.ts `evaluate` — `if (otherRegion) return entry(...)` 조기 반환을 실제 가액·소재지 판정으로 바꾼다
- 같은 파일의 한도 상수(CAP_4·CAP_9)에 3호 가액 추가, `POP_DECLINE_CURRENT_DECREE_NOTICE`(1·2호 2027년 이후 취득분 안내)도 시행령에 맞춰 정리
- lib/calc/pop-decline-71-2-scope.ts — 3호 행에서 공시가격·증여 질문을 연다
- 종합부동산세(②)는 담당 영역 밖이지만 같은 시행령이 §68의2를 바꾸므로 함께 확인

**새 필드**
- 없음. 기존 행 필드(`acquisitionOfficialPrice`, `popDecl*`)를 재사용

**문구·법령 상수·검증 목록**
- additions-transfer-decree-overseas.ts:197 `TRANSFER_DECREE.POP_DECLINE_HOUSE_68_2`와 additions-comprehensive.ts:97의 키워드에 3호 문언 추가

**깨질 테스트**
- __tests__/tax-engine/transfer/population-decline-71-2.anchor.test.ts, __tests__/components/pop-decline-71-2-block.anchor.test.tsx의 3호 불성립 단언(grep으로 파일만 확인, 실행 안 함)

**anchor**

| ID | 입력 | 현행 | 기대 | 산식 |
|---|---|---|---|---|
| N9-1 | 2027-02-01에 3호 지역 주택 1채를 취득한 뒤 종전 주택 양도 | 불성립 + 확인 필요(코드와 기존 계획 R-5로 확인, 이번에 재실행하지 않음) | 시행령 요건 충족이면 적격. 취득 2026-12-31은 대상 아님, 2029-12-31은 대상, 2030-01-01은 대상 아님 | 부칙 §16과 ① 취득기간 문언. 가액 기준은 시행령 공포 뒤 확정 |

## 결정이 필요한 질문(원문)

### 양도 지방소득세
- **2030.1.1. 이후 양도의 감면을 지방소득세에서 어떻게 처리할까요?**
  - (a) 지금 방식 유지: 지특법에 자체 감면 조문이 있는 유형만 국세 감면액의 10%를 빼고 「2029.12.31. 양도분까지」 고지
  - (b) 2030년 이후에도 모두 10%를 빼고 연장 여부 확인 필요 고지
  - (c) 2030년 이후에는 아무것도 빼지 않음
  - 권장: (a) — V-3 때 정한 원칙(기한이 끝나면 근거 조문이 있는 감면만)을 날짜만 옮겨 유지한다. 코드 변경도 가장 작다.
  - 차이: 수용 감면은 조특법 기한이 2028.12.31.이라 2030년에는 국세 감면 자체가 없다. 갈리는 것은 2030년에도 남는 그 밖의 감면뿐이며 차이는 그 국세 감면액의 10%다.
- **완화 대상 주택인지를 지방소득세에 대해서도 국세 답 하나로 함께 판정해도 될까요? 지방세법 §103의3⑪도 별도의 대통령령에 위임했고 아직 공포되지 않았습니다.**
  - (a) 국세와 같은 답을 쓰고, 지방세법 시행령도 미공포라 확인이 필요하다고 고지
  - (b) 지방소득세용 질문을 따로 둔다
  - 권장: (a) — ⑩의 대상 주택은 지방세법 시행령 §100⑬~⑯이 소득세법 시행령을 그대로 가리킨다. ⑪도 같을지는 시행령이 나오면 확인한다.
  - 차이: 예시(과표 4억 9,750만원, 2027년 2주택)에서 지방소득세 19,793,500원과 27,256,000원, 차이 7,462,500원.
- **2026년 9~10월 양도분처럼 국세는 2026년에, 지방소득세는 2027년에 예정신고하는 경우를 어떻게 다룰까요? 지방세법 부칙은 지방소득세 신고 시점을 따로 봅니다.**
  - (a) 입력은 하나로 두고, 국세 답이 「아니오」일 때 결과에 안내만 붙인다
  - (b) 지방소득세 신고 시기를 따로 묻고 세액도 따로 계산한다
  - (c) 다루지 않는다
  - 권장: (a) — 2027년 5월에 국세 확정신고를 하면 두 세목 모두 완화되므로 답이 갈리는 경우는 국세 확정신고를 하지 않는 때로 좁다.
  - 차이: (a)는 세액이 바뀌지 않는다. (b)는 예시에서 국세 272,560,000원은 그대로이고 지방소득세만 27,256,000원 → 19,793,500원.
- **다건에서 완화 주택과 비완화 주택이 섞이면 지방소득세도 가산율별로 따로 계산해 더할까요? 지방세법 §103의3⑥2호는 ⑩만 인용하고 ⑪은 인용하지 않습니다.**
  - (a) 국세(2026-12-23 결정 Q-9)와 같게 따로 계산해 합산
  - (b) 지방은 과세표준을 합쳐 높은 가산율 적용
  - 권장: (a) — 국세 §104⑤2호도 ⑧을 인용하지 않아 문언 구조가 같다.
  - 차이: 예시(과표 합계 8억 9,750만원, 한 채만 완화)에서 지방소득세 (a) 41,162,000원, (b) 52,051,000원.

### 재산세
- **Q-1. 재산세 계산기에서 2027년 1세대 1주택을 60% 비율로 계산할 때 고지를 넣을까요? 특례세율 실효 경고가 사라지면 비율이 2026년보다 오른 이유를 알리는 문구가 없어집니다.**
  - (a) 「1주택 43~45%는 2026년분까지만 정해져 본칙 60%로 계산했고, 2027년분이 정해지면 달라질 수 있음」 고지를 넣는다. 종부세 화면과 같은 방식
  - (b) 고지 없이 60%로 계산한다
  - 권장: (a). 종부세 계산기에 같은 고지가 이미 있고, 2027년분이 배열에 들어가면 저절로 사라진다.
  - 차이: 세액은 같다. 5억 1주택·도시지역 기준 2026년 620,000원, 2027년 924,000원이다.
- **Q-2. 1세대 1주택 특례세율과 전세사기피해주택 경감이 겹칠 때 어느 금액으로 「경감 효과가 큰 것」을 고를까요?**
  - (a) 본세와 도시지역분을 합한 재산세액으로 비교한다
  - (b) 본세만 비교한다
  - 권장: (a). 법 §112①이 두 세액을 합산한 것을 재산세액으로 부과한다고 정하고, 앱도 도시지역분까지 경감하고 있다. 다만 도시지역분이 경감 대상인지는 해석례를 찾지 못해 이미 「확인 필요」로 표시 중이다.
  - 차이: 5억·70㎡·도시지역·2027년: (a) 합계 828,000원, (b) 924,000원. 비도시지역은 두 안이 같다.
- **Q-3. 같은 시가표준액 칸을 새로 받는 김에 종전부터 있던 나목(건축물이 토지의 2% 미달, 개인·법인 모두)도 함께 판정할까요?**
  - (a) 나목과 다목을 함께 판정한다. 모든 비공장 건축물에 시가표준액을 묻고, 2~5%일 때만 법인·사업장을 묻는다
  - (b) 2027년 신설된 다목만 반영한다. 법인 소유를 먼저 묻고 법인일 때만 시가표준액을 묻는다. 이때도 법인의 2% 미달은 나목으로 처리하고, 개인의 나목은 안내만 한다
  - 권장: (a). 2% 미달이면 나목, 2~5%면 다목이라 한 비교로 함께 갈리고, 개인에게만 빠진 판정이 남지 않는다. 단 나목은 2027 개정분이 아니므로 범위 확대다.
  - 차이: 토지 50억·건축물 5천만원(1%)·바닥 300㎡·상업지역·개인: (a) 본세 15,000,000원, (b) 12,900,000원.
- **Q-4. 사업장으로 쓰는지 「모름」이면 어떻게 계산할까요?**
  - (a) 별도합산 요건을 확인하지 못한 것으로 보고 바닥면적 밖을 종합합산으로 계산하고 확인 필요로 표시한다
  - (b) 별도합산으로 두고 확인 필요로 표시한다
  - 권장: (a). 허가·사용승인과 철거 요건의 「모름」도 같은 방식으로 처리하고 있다.
  - 차이: PT4-A1 사례에서 (a) 본세 15,000,000원, (b) 12,900,000원.

### 취득세
- **Q-1. 생애최초 40세 미만 여부를 어떻게 받을까요?**
  - (a) 「취득일 현재 40세 미만」 토글
  - (b) 취득자 생년월일을 받아 취득일 기준으로 자동 판정
  - 권장: (a) — 소형주택·인구감소지역 한도도 토글로 받고, 미성년 여부도 안내만 한다. 생일 당일에 40세가 된다는 점은 설명에 적는다.
  - 차이: 판정 결과는 같다. 잘못 켜면 1건당 최대 1,000,000원(300만−200만) 차이.
- **Q-2. 재개발 시행자 §74⑥ 감면분에 농어촌특별세 20%를 매길까요?**
  - (a) 과세 — 농특세 시행령 §4④가 「제74조제4항ㆍ제5항」만 열거하고 2026.12.31. 개정에서도 ⑥을 넣지 않음. 국민주택 규모 이하 주택은 비과세
  - (b) ⑤와 같은 취지로 보아 비과세 + 확인 필요 안내
  - 권장: (a) — 비과세는 열거된 감면만 해당한다. 「시행령에 ⑥이 없어 과세로 계산」이라는 안내를 붙인다.
  - 차이: 토지 5억, 2027년 취득: (a) 합계 6,850,000 / (b) 3,450,000 — 3,400,000원
- **Q-3. 2027.1.1. 전 과밀억제권역 외 수도권에서 창업한 기업이 2027년 이후 인구감소지역 부동산을 취득하면?**
  - (a) 종전 규정 75%
  - (b) 개정된 ①1호 단서(면제, 200만원 초과면 85%) 적용 + 확인 필요 안내
  - 권장: (b) — 부칙 §9②가 종전 규정으로 돌리는 것은 「제58조의3제1항 각 호 외의 부분의 개정규정」뿐이고 1호 단서는 경과조치 대상이 아니다(검증 정정).
  - 차이: 건물 10억: (a) 합계 11,500,000 / (b) 6,900,000 — 4,600,000원
- **Q-4. 창업중소기업의 창업지·취득지를 어떻게 입력받을까요?**
  - (a) 시·군·구를 골라 수도권·인구감소지역을 자동 판정
  - (b) 「수도권 밖인가」「인구감소지역인가」를 예·아니오로 질문
  - 권장: (a) — 지식산업센터 카드가 이미 같은 방식이고, 인구감소지역 목록은 고시 시점마다 달라 사용자가 답하기 어렵다.
  - 차이: 정답 세액은 같다. 인구감소지역을 잘못 고르면 건물 10억 기준 4,600,000원 차이.
- **Q-5. 고급주택은 안내 문구만 고칠까요, 면적·시가표준액으로 자동 판정할까요?**
  - (a) 안내만 수정(현재처럼 사용자가 직접 선택)
  - (b) 연면적·대지·공용면적·시가표준액·계약일을 받아 자동 판정하는 별도 PR 추가
  - 권장: (a) — 개정 반영 범위를 넘지 않는다. 지금도 판정 입력이 없다.
  - 차이: 엔진 계산은 같다. (b)는 입력 칸 5개 안팎이 늘어난다.
- **Q-6. 상속 신고기한 9개월을 차량 밖 상속(주택·토지)에도 표시할까요?**
  - (a) 상속 취득 전체에 외국 주소 토글을 추가해 신고기한 표시까지 반영
  - (b) 차량 비과세 기한만 고치고 신고기한은 안내 문구만 추가
  - 권장: (a) — §20①이 이번 개정 대상이고 결과 화면이 신고기한을 날짜로 보여 준다.
  - 차이: 세액 차이 없음(차량 비과세 제외). 2027-01-15 상속의 표시 기한이 2027-07-31 → 2027-10-31.
- **Q-7. 성실신고확인 세액공제는 시행령 공포 전까지 어떻게 할까요?**
  - (a) 시행령 공포 뒤 한 번에 구현하고 그전에는 아무것도 넣지 않음
  - (b) 2027.7.1. 이후 취득에 「공제가 있을 수 있음」 안내만 먼저 추가
  - 권장: (b) — 계산은 못 하지만 2027.7.1. 이후 날짜를 넣은 사용자가 공제 존재를 알 수 있다. 안내는 acquisition-9에 한 줄로 넣는다.
  - 차이: 공제액은 최대 개인 1,200,000원, 법인 1,500,000원 범위(시행령이 정할 금액).

### 상속·증여
- **2027.7.1. 이후 금번 증여의 가업승계 특례를 시행령 공포 전에 어떻게 할까요?**
  - a. 차단한다. 시행령이 나오면 연다(inh-gift-1 → 4 → 5)
  - b. 법률로 정해진 한도(연수×20억)로 지금 계산하고, 업종이 2개 이상이면 차단, 업종·심사 요건은 「확인 필요」로 알린다
  - c. 지금처럼 옛 규정으로 계산하고 고지만 붙인다
  - 권장: a. 상속 가업공제를 2026-12-26에 차단으로 정했고 두 제도가 같은 가업 요건(상증법 §18의2①1호)을 쓴다. 실제 해당 증여는 6개월 뒤부터다.
  - 차이: 500억·25년: a 계산 안 함 / b 8,600,000,000원 / c 10,979,550,000원. 350억·15년: b 16,504,550,000원 / c 6,554,550,000원(요건 미달인데 특례 적용)
- **시행령이 공포되면 상속 가업공제(§18의2)와 증여특례(§30의6)의 차단을 함께 풀까요?**
  - a. 함께 푼다. 가업 요건·한도·업종 안분을 공용 코드로 한 번에 만든다
  - b. 증여특례만 먼저 푼다
  - c. 상속 가업공제를 먼저 푼다
  - 권장: a. 요건 조문과 한도 산식이 같아 따로 만들면 두 번 고친다. 상속 쪽(본 계산·사후관리 10년·별지)은 별도 계획이 필요하다.
  - 차이: 세액 차이는 없다. 한쪽만 풀면 같은 기업이 증여는 계산되고 상속은 막힌다.
- **2027.7.1. 이후 특례를 받은 사전증여 행은 시행령 전에 열까요?**
  - a. 연다(inh-gift-4). 이미 신고한 금액을 적는 칸이고 한도·세율은 법률로 정해졌다
  - b. 금번 증여와 함께 시행령까지 막는다
  - 권장: a
  - 차이: 2028년 상속에 2027년 8월 특례 증여 450억(25년)이 있는 경우: a 계산됨 / b 상속세 전체를 계산할 수 없음. 현행은 한도 400억 초과로 막힌다.
- **2027.7.1. 이후 행과 금번 증여에서 경영 연수를 비우면 어떻게 할까요?**
  - a. 입력하라고 막는다
  - b. 20년(한도 400억)으로 본다
  - c. 지금처럼 10년으로 본다
  - 권장: a. 2023~2026년 증여의 「빈칸=10년」 결정은 그대로 두고 새 구간만 바꾼다. 10년은 새 요건에 미달하고 연수마다 한도가 20억씩 달라진다.
  - 차이: 350억·빈칸: a 차단 / b 특례 적용 / c 특례 없이 16,504,550,000원
- **자기주식 처분·취득 이익을 시행령 전에 어떻게 다룰까요?**
  - a. 고지만 한다(inh-gift-3)
  - b. 현행 증자·감자 산식에 대입해 계산하고 「확인 필요」를 붙인다
  - 권장: a. 자기주식을 주식수 분모에 넣는지 법률에 답이 없다.
  - 차이: inh-gift-6 예: 처분 80,000,000 대 83,320,000원, 취득 50,000,000 대 62,500,000원
- **2028년 이후 평가기준일의 최대주주 상장주식은 고지만 할까요, 막을까요?**
  - a. 계산하고 고지한다
  - b. 해당 여부를 물어 「해당」이면 막는다
  - c. 2028년 이후 최대주주 상장주식을 모두 막는다
  - 권장: a. 아직 1년이 남았고 예외가 많아 대부분의 주식이 해당하는지 지금은 알 수 없다. 시행령 공포 때 다시 정한다.
  - 차이: 해당하면 비상장 방식 평가액으로 바뀌고 20% 할증이 붙는다. 순자산가치 산식이 없어 금액 차이는 지금 계산할 수 없다.

### 장특·비사업용 2028
- **V-9: 건물이 타인 소유인 토지를 2028.1.1. 이후 양도할 때 «주택에 딸린 토지»(거주기간 표, §95②)로 볼지 «주택이 아닌 토지»(보유기간 표, §95③)로 볼지**
  - (a) 건물 소유자가 양도일 현재 다른 세대면 주택이 아닌 토지(보유기간 표), 같은 세대면 주택에 딸린 토지(거주기간 표) + 확인 필요 고지
  - (b) 세대와 관계없이 주택에 딸린 토지(거주기간 표)
  - (c) 세대와 관계없이 보유기간 표
  - 권장: (a) — 저장소는 이미 다른 세대 토지에 1주택 비과세 · 표2 · 다주택 중과를 적용하지 않고 단기세율도 일반 토지로 본다(land-only-owner-household.ts, 서면법규과-944). §95②③의 괄호를 직접 해석한 회신은 확인하지 못했으므로 고지를 함께 둔다
  - 차이: 차익 5억 · 보유 15년 · 거주 0 기준. 2028년: 보유기간 표 30% 113,060,000 / 거주기간 표(2028년은 보유율 15% 선택) 143,060,000. 2029년: 113,060,000 / 0% 173,060,000
- **V-10: 2026.12.31. 이전에 주택을 비주택으로 바꾼 자산을 2028.1.1. 이후 양도할 때의 보유기간**
  - (a) 현행 처리 유지(변경 당시 공제 배제 대상 다주택이었으면 변경일부터, 아니면 취득일부터) + 확인 필요 고지
  - (b) §95⑩ 문언대로 모두 취득일부터
  - 권장: (a) — 계획서 V-10의 잠정 처리이고, 부칙 §12는 ⑪⑫ 적용을 2027.1.1. 이후 변경으로 한정할 뿐 그 전 변경분을 정하지 않는다
  - 차이: 20억/5억 · 2010년 취득 · 2028-06-01 양도, 변경 당시 다주택이었던 경우 (a) 607,935,000 / (b) 405,435,000. 다주택이 아니었으면 둘 다 405,435,000

### 2028~2029 신설
- **§97의11⑥ 매입임대아파트 감면 고지를 어느 범위에 띄울까요? 계산기는 주택이 아파트인지, 등록임대였는지 묻지 않습니다.**
  - (a) 2027~2028년에 양도하는 조정대상지역 과세 주택 전부(1세대1주택 제외)
  - (b) 결과에는 띄우지 않고 감면 선택 단계의 입력 카드에만 표시
  - (c) 지금처럼 §97의3·§97의4를 고른 경우에만 표시
  - 권장: (a). 감면을 고르지 않은 사람에게 안내가 없는 것이 이번에 메우려는 공백입니다.
  - 차이: (a)는 해당하지 않는 중과 주택 결과에도 한 줄이 늘고 기존 테스트 9건을 고칩니다. (b)는 결과 화면과 PDF에 남지 않습니다. (c)는 2027년 25% 감면(예시 272,560,000 중 68,140,000)을 모르고 지나갈 수 있습니다.
- **§30의8② 기업승계 고지(2028~2030년 양도)를 어떤 부동산에 띄울까요?**
  - (a) 상가·일반건물 등 주택이 아닌 건물(딸린 토지 포함)
  - (b) 건물과 토지 단독 양도 모두
  - (c) 띄우지 않고 시행령을 기다림
  - 권장: (a). 사업용 자산을 일정 비율 이상 넘기는 거래라 건물 없는 토지만 파는 경우는 드물 것으로 봤습니다. 사업용 자산의 범위는 시행령이 정합니다.
  - 차이: (b)는 농지·임야 양도 결과에도 모두 나옵니다. (c)는 2028년 이후 날짜로 계산할 때 20% 감면을 알 수 없습니다.
- **§71의3(수도권 밖 이주 감면)은 이미 시행 중입니다. 시행령을 기다릴까요, 「요건에 모두 해당한다」고 답하면 지금 계산할까요?**
  - (a) 시행령 공포까지 고지만 유지
  - (b) 기본공제 2,500만원 때처럼 요건 질문에 모두 해당한다고 답하면 감면을 계산하고 확인 필요로 고지
  - 권장: (a). 대상 주택과 이주 지역 자체가 시행령 사항이고, 감면 한도가 5억원까지라 나중에 요건이 달라지면 차이가 큽니다.
  - 차이: (b)를 고르면 2027년 1~2월 양도분의 예상 세액을 바로 볼 수 있습니다(예시 7,440,000 → 3,720,000). 대신 시행령이 나온 뒤 질문과 판정을 다시 고쳐야 합니다.
- **기타자산(부동산 과다보유 법인) 주식을 발행법인에 판 경우의 문구는?**
  - (a) 「원칙적으로 의제배당이나 기타자산에도 적용되는지 분명하지 않아 확인 필요」로 표시
  - (b) 국내주식과 같은 문구로 표시
  - (c) 표시하지 않음
  - 권장: (a). 양도소득에서 빼는 문장은 §94①3호에만 있고 §94②는 겹치면 4호를 적용하라고 합니다. 반면 의제배당 규정(§17②1호의2)은 주식 종류를 가리지 않습니다.
  - 차이: 세 안 모두 세액은 바뀌지 않고 결과 화면의 안내만 달라집니다.

## 확인하지 못한 것

### 양도 지방소득세
- 지방세법 §103의3⑪·소득세법 §104⑧의 「대통령령으로 정하는 주택」 범위: 2027-01-01 현재 두 시행령(MST 294127·293911) 모두 받는 조문이 없다. 두 시행령의 대상이 서로 다르게 정해질 가능성은 확인할 수 없다.
- 지특법 §167의7은 2028.1.1. 시행인데 조특법 §97의11①은 2027.1.1. 시행이다. §97의11⑧ 단서의 시행령이 2028년 전에 시작하는 적용기간을 정하면 그 사이 지방소득세에 쓸 가산율을 정한 규정이 없다. 시행령 공포 후 확인한다.
- 2026년에 예정신고를 마친 사람이 2027년에 확정신고하는 경우 지방세법 부칙 §10②를 적용하는지에 관한 해석례는 찾아보지 않았다. 국세에서 이미 쓰는 해석(적용하고 해석례 없음을 고지)을 그대로 따른다는 전제다.
- 지방자치단체장이 보낸 납부서로 2027년에 납부한 경우(지방세법 §103의5⑤)에 예정신고한 것으로 보아 부칙 §10②가 적용되는지는 확인하지 못했다.
- 이자상당가산액과 추징(§167의2③) 경로가 효력 연장으로 달라지는 곳이 있는지는 코드로 점검하지 않았다.
- 브라우저 확인과 E2E는 실행하지 않았다. e2e 파일에서 옛 금액(27,256,000·225,191,000·32,231,000)을 쓰는 곳은 검색에서 나오지 않았다.
- local-income-3·local-income-5의 문구 변경과 local-income-2의 mayHaveFiledWithRelief 삭제·위기 취득 병기 수정은 시험 패치에 넣지 않아, 깨질 테스트는 구현 때 다시 확인해야 한다.

### 재산세
- V-1. 영 §101①2호 다목의 「사업장으로 사용」을 소유 법인 본인의 사용으로 한정하는지, 임차인의 사업장이면 충족되는지. 법문은 주체를 적지 않았고 해석례 검색 2회가 모두 0건이었다. 임대용 건물을 가진 법인의 판정을 가른다
- V-2. 다목의 「법인」에 법인으로 보는 단체가 들어가는지. §101에 정의가 없다
- V-3. 다목 부속토지의 시가표준액을 한 필지 전체로 볼지, 여러 필지·여러 건축물이면 어떻게 나눌지. 앱은 단일 필지·단일 건축물만 받는다
- V-4. 종부세 직전연도 상당액에서 감면율 입력과 §111의2 특례가 겹치면 지금은 둘을 곱한다. 기존 메모리에 「확인 필요」 한계로 적혀 있고, property-tax-1로 2028~2030 귀속에도 생긴다. 입력된 감면율이 지특법 감면인지 구분할 칸이 없다
- V-5. 2027년분 1주택 공정시장가액비율과 공정시장가액비율 본칙의 추가 개정 여부. 2027년 5~6월 재확인
- V-6. 지방세법 시행규칙(MST 294295)과 지특법 시행령(MST 294289)은 2027.1.1. 시행본이 있는 것만 확인했고, 재산세 관련 조문은 대조하지 않았다
- V-7. E2E는 실행하지 않았다. 영향 판단은 grep 기준이다
- V-8. 재산세 이력 복원 때 새 폼 필드가 초기값으로 채워지는지 확인하지 않았다. property-tax-5 착수 전에 확인

### 취득세
- §74⑥과 부칙 제16865호 §17(2020.1.1. 전 사업시행계획 인가 재개발은 종전 §74③)이 함께 걸리는 사업의 적용 순서 — 해석례를 찾지 못했다. 이 조합을 차단할지 안내할지가 acquisition-6 설계를 가른다
- 수용재결로 취득한 부동산을 지금의 취득 원인 「매매」(4%)로 계산해도 되는지 — 이번에 따로 확인하지 않았다
- §28의2 8호 라목의 「도시개발법 등 개발 관련 법령」에 어떤 법령이 들어가는지 — 시행령·시행규칙에 열거가 없다. 사용자 선택을 그대로 믿는 방식으로 설계했다
- 지특법 시행령 제37058호의 농업 외 소득 기준 적용례(부칙)는 직접 읽지 않았다. 감사표의 「납세의무 성립분」 기재에 의존한다. 세액 영향은 없다
- 행정안전부 고시 「생애최초 주택 구입에 대한 취득세 감면 운영기준」(2026.1.13. 발령)의 2027년 개정 여부 — 무주택 확인 방법과 40세 판정 기준일이 여기서 정해질 수 있다. 본문은 읽지 않았다
- 재개발 §74⑥ 감면분 농특세에 대한 유권해석 — 찾지 못했다(Q-2)
- 라우트(app/api/calc/acquisition/route.ts)가 Zod 결과를 그대로 엔진에 넘기는지(⑭)는 파일을 열어 확인하지 않았다
- npm run verify:legal은 실행하지 않았다. 깨질 키워드는 개정 본문과 매니페스트 문자열을 눈으로 대조한 결과다
- 깨질 테스트는 acquisition-1·2·3·5만 상수·구간을 바꾼 임시 복사본에서 실제로 돌려 확인했다. 4·6·7·8·9는 grep과 코드 대조다
- 브라우저 화면 확인은 하지 않았다

### 상속·증여
- 조특법 제22152호 부칙 §1 1호·§49 원문은 이번에 다시 읽지 않았다(부칙 응답이 길어 앞선 감사에서도 잘렸다). 감사 문서와 2026-12-26 메모의 기록을 따랐고, 조문시행일 2027.7.1.만 조문 개정이력으로 확인했다. inh-gift-1 착수 때 부칙 §49 문언을 확인한다.
- 상증령·조특령 후속 개정의 공포 시기. 2027-01-01 현재 상증령은 MST 290845가 최신이고 시행예정본이 검색되지 않는다. 조특령의 2026.12.31. 공포본은 타법개정이다.
- 상증법 별표(가업 업종) 본문은 읽지 않았다. inh-gift-5의 업종 확인 칸 설계에 필요하다.
- 업종 안분(§30의6⑦)과 가업자산상당액 비율(영 §27의6⑩)의 적용 순서, 한도를 안분 전후 어느 금액에 거는지는 법률 문언만으로 정하지 못했다.
- 경영기간 20년 이상 30년 미만의 가산기간에 쓰는 경영 연수를 1년 미만 버림으로 읽었다(§18의2①2호가목 정의가 §72의2에도 적용된다는 문언). 해석례는 찾지 않았다.
- 2개 이상 가업을 승계할 때 새 한도를 기업별로 어떻게 적용하는지(상증칙 §5의 통합 한도 규정 개정 여부)는 확인하지 않았다.
- 깨질 테스트는 관련 파일만 골라 실행했다(특례 189개 파일, 평가·증자·감자·추징 389개 파일). 전체 테스트와 E2E는 실행하지 않았다.
- 영 §29의2·§57 외에 자기주식 처분·취득의 의제배당 과세와 증여세의 관계(소득세가 과세되면 증여세를 매기지 않는 규정)는 조사하지 않았다. inh-gift-6 착수 조건이다.

### 장특·비사업용 2028
- 소득세법 시행령 · 조특법 시행령의 위임 사항은 2027-01-01 현재 없음(확인 완료): 소득령 현행본 MST 293911(제37050호, 2026.12.31.)은 농업발전기금법 시행령 부칙에 따른 법률명 변경뿐이고, 직전 제36973호(2026.12.29.)도 사업소득 · 기부금만 다룬다. 조특령 MST 293949도 같은 타법개정이다. 따라서 부득이한 비거주(§95⑥) · 임대주택 가산(⑦) · 공사기간(⑧) · 공동소유 한도 안분 · 영 §160 개정 · §104⑧ 대상 주택은 모두 미확정이다(PR-17·18·19·21 착수 불가)
- 지방세법 §103의3⑪의 «대통령령으로 정하는 주택»도 미확정: 지방세법 시행령 제37060호 §100 원문에는 ⑩ 각 호 위임(⑬~⑯)만 있고 ⑪ 위임 조항이 없다
- 지방세법 제22177호 부칙 §10(2026.5.10.~12.31. 양도분 소급)은 이번에 직접 조회하지 않고 감사 기록의 원문 확인을 따랐다. 2028년 양도분에는 영향이 없다
- 별지 제84호서식(V-12): 소득세법 시행규칙 현행본은 MST 284987(2026.3.20. 공포)로 2026.12.22. 이후 개정이 없다. 공제 명칭 · 세율구분 코드는 미확정
- 조특법 §97의3·§97의4·§98의2·§98의3·5·6·§97의11의 2028.1.1. 시행본은 이번에 다시 조회하지 않았다 — PR-16 착수 전 원문 재확인
- X-1·X-2·X-4·X-5·X-8과 겸용 · 재개발 · §155⑳ 경로의 현행값은 다시 실행하지 않았다. X-7은 실행했으나 추가공제율이 붙지 않아(24%) 계획의 전제(추가율 10%)와 같은 입력인지 확인 필요
- 깨질 테스트 건수는 2028년 이후 날짜가 글자로 적힌 190개 파일만 임시 사본에서 실행한 하한이다. PR-11은 단건 표만 바꾼 값이고 PR-12·13·14·15·16은 실행하지 않았다. e2e도 실행하지 않았다
- V-14(지정지역에 주택 외 부동산 유형이 있는지), V-5·V-6(한도의 주택 간 배분 · 입주권 적용), V-7, V-8, V-16은 이번에 새로 해소된 것이 없다

### 2028~2029 신설
- §30의8·§71의3·§97의11·§97의12·§71의2①3호를 위임받은 조특령 개정은 조회 시점에 없다. search_law가 안내한 현행본은 MST 293949(2026.12.31. 공포)이고, §68의2는 본문을 읽어 1·2호만 있음을 확인했다. 나머지 신설 조문은 목차까지 확인하지 않았다.
- 농특세 기대값(§30의8·§71의3·§97의11⑥ 감면세액의 20%)은 현행 농특세법 §4와 농특세령 §4에 열거가 없다는 데 근거한다. 후속 시행령이 비과세로 추가하면 0이 된다.
- 외국법인의 자기주식 취득에 소득세법 §17②1호의2가 적용되는지, 기타자산 주식에 §94①3호 후단이 적용되는지는 해석례를 찾지 않았다. 고지 문구는 확인 필요로 둔다.
- 주주회원권처럼 주식 형태인 시설물 이용권(§94①4호나목 괄호)을 발행법인이 취득하는 경우는 이번 고지에서 뺐다. 같은 의제배당 문제가 생길 수 있으나 엔진이 주식형인지 구분하지 못한다.
- 시제품 실행에서 27,257건 중 21건이 실패했다. 실행 대상은 관련 키워드로 고른 파일이지 전체 테스트가 아니다. 변경 전 기준선을 같은 사본에서 따로 돌리지는 않았지만 21건의 실패 메시지는 모두 새 고지 id로 설명된다. 다만 judgment-menus와 result-notices의 실패 메시지는 늘어난 id 이름까지 보이지 않아 코드로 원인을 판단했다.
- E2E는 실행하지 않았다. transfer-amendment-2027-notice.spec.ts:46이 깨진다는 판단은 코드 대조다. 2027년 이후 양도일을 쓰는 다른 E2E에 새 고지가 영향을 주는지도 전수 확인하지 않았다.
- 시행령 대기 PR(4~9)의 입력 필드 이름과 파일별 수정 범위는 §97의10(`public_rental_land`) 구현이 닿은 곳을 grep한 결과를 본뜬 것이다. 시행령을 본 뒤 다시 확정해야 한다.
- 브라우저 화면 확인은 하지 않았다.
- new-2028-2029-3의 테스트 영향은 시제품으로 돌리지 않았다.

## 범위 밖

### 양도 지방소득세
- 2028년 비사업용 토지: 지방세법 §103의3①8호·9호 표는 여전히 1.6~5.5%(+1%p)이고 국세만 +20%p가 된다. 국세 담당 PR은 LOCAL_NON_BUSINESS_ADDON_RATE(0.1)를 그대로 두어야 한다. 과표 497,500,000이면 지방소득세 22,281,000(국세의 10%는 27,256,000).
- 지특법 §141(미분양주택 20% 특례의 지방세 대응 조문) 양도기한 신설(2031.12.31., 수도권 아파트 2029.12.31.): 조특법 §98과 같은 기한이라 국세 기한 판정을 따라간다. 별도 구현은 이번 범위에 넣지 않았다.
- 지특법 §129 자경농지의 자체 산식과 §173 종합한도(연 2천만원 등) 미구현: 기존부터 고지로 처리 중이며 2030년 이후 양도에만 영향이 있다.
- 지특법 §167의7②와 지방세법 §103의31(내국법인의 토지등 양도소득): 법인은 이 계산기의 범위 밖이다.
- 조특법 §97의11 본체(공공매각 감면·공제율 30%)는 조특법 담당 항목이다.
- 주식·국외자산 지방소득세의 외국납부세액공제 10%(foreign-stock.ts:419)는 기한 분기 없이 계산하고 있어 이번 연장으로 바뀌지 않는다.

### 재산세
- 유언대용신탁·수익자연속신탁 수익자의 재산세 납세의무(법 §107②5호 다목, 영 §110의2①8호): components/calc/property/Step0.tsx:290은 「위탁자가 납세의무자」로만 안내한다. 이번 담당 범위에 없어 별도 배정이 필요하다
- 영 §101③18호·19호(자동차 시험용, 조종사 훈련용 토지)와 §102⑥13호(주민조합 태양광) 신설, §102⑦ 개발사업 토지 기간 상한: 앱의 별도합산은 건축물 부속토지(§101①)만 판정하고 이 유형들의 선택지가 없다
- 재산세 납부유예 소득 기준 상향(법 §118의2①3호, 8천만원): 앱에 재산세 납부유예 계산이 없다
- 지방주거복지세(법 §155~§160): 담배소비세에만 붙는다(§157①). 재산세분 지방교육세 20%(§151①6호)는 그대로다
- 조례 세율 가감 요건 강화(법 §111③2호): 앱은 표준세율만 쓴다
- 종부세 별도합산 토지: 사용자가 분류된 가액을 직접 넣는 구조라 다목이 자동으로 이어지지 않는다
- 양도소득세 비사업용 토지의 2% 판정: 다목은 법인 소유 토지에만 적용돼 개인 양도세 판정에는 닿지 않는다
- 전세사기피해자 취득세 감면 기한 2029.12.31. 연장과 추징(지특법 §36의4①②): 취득세 담당

### 취득세
- 지특법 §33의3① 사업주체가 임대하는 미분양 아파트 감면(2027.12.31. 연장) — 앱에 ① 경로가 없다
- 전기자동차·친환경선박(§66④·§64④⑤), 농기계·어업·복지·교육·의료 등 앱에 없는 감면(감사표 acquisition-21·22·23)
- 개발사업 체비지·보류지 과세표준, 사업시행자 납세의무, 신탁(유언대용·수익자연속) 취득과 시행령 §28의6②3호(acquisition-24·25) — 해당 입력이 없다
- 지방세법 시행령 §101①2호 다목 별도합산, 공장용지 지역 문언, 지특법 §36의4③ 재산세 감면 항 번호 이동(종전 ②), §31⑧ — 재산세 담당
- 감면 추징세액 자체의 계산 — 앱은 추징을 안내만 한다
- 장기대여 자동차 세율(지방세법 §12③, 2029.7.1. 이후 취득)
- 시행령 §28의4 주택 수 제외의 유효기간(2028.12.31.) — 본문은 2026년 시행본과 글자까지 같고, 코드는 취득일로만 판정해 2028.12.31. 이전 계산에 영향이 없다
- 고급주택 자동 판정 기능(Q-5에서 (b)를 고를 때만)

### 상속·증여
- 상속 가업상속공제 본 계산과 사후관리(§18의2①⑤, 10년+가산, 고용 90%)의 차단 해제 — 기존 사용자 결정(차단)이 유지 중이고 시행령 대기다. 질문 2에서 정한 뒤 별도 계획으로 만든다.
- 조특법 §30의7 가업승계 증여세 납부유예(5년→10년) — 앱에 계산이 없고 별지 제10호서식 ㊻ 칸에 「—」만 적는다(lib/tax-engine/gift-tax-filing-form-besshi10.ts:270). 바꿀 코드가 없다.
- 재차 납부유예(§72의2⑦)의 지분 감소: 법은 기간 안이라도 감소 비율만 징수하도록 읽는데 코드는 전부로 계산한다(실측: 재차 유예, 10%/50%, 10억 → 10억원, 법문대로면 2억원). 2027 개정 전부터 있던 문제라 계획에 넣지 않았다. inh-gift-2와 같은 함수이므로 함께 고칠지는 사용자가 정한다.
- §87 과태료, §18의2⑪~⑯ 심사위원회·공시 — 세액 계산과 무관하다.
- §67⑥·§68③ 재신고와 §69의 재신고분 신고공제 제외(2028.1.1.) — §63④ 계산을 만들 때 함께 다룬다.
- §45의3~5의 「주식등 보유비율」 용어와 §46 5호 생활비 문구 — 담당 범위 밖의 문구 변경이며 세액에 영향이 없다.
- 증여세 물납 안내 — 앱에 증여세 물납 기능이 없다.

### 장특·비사업용 2028
- 다주택 중과의 지방소득세 완화(지방세법 §103의3⑩~⑫) 구현과 «지방소득세에는 이 완화가 없어» 문구(amendment-2027-notice.ts RELIEF_APPLIED_TAIL), surcharge-relief-2027.anchor.test.ts의 27,256,000 · 32,231,000 기대값 정정 — 지방세 묶음
- 지특법 §167의2 유효기간 연장(제22178호)에 따른 localReducibleAmount와 V-3 결정 정정 — 지방세 묶음. PR-16의 감면 사례 지방소득세는 그 결과를 따른다
- 소득세법 §104④3호 · 지방세법 §103의3⑤3호 지정지역 비사업용 토지 추가 가산 구현(PR-10에서는 고지만)
- 조특법 §30의8(2028.1.1. 기업승계 양도 20% 감면), §97의11 · 지특법 §167의7 구현(시행령 대기, PR-21)
- §95⑥⑦⑧ 거주기간 산입 · 가산(PR-18, 시행령 대기)

### 2028~2029 신설
- 국외주식 §118의17⑤ 취득가액 계산: 국외주식이 국외전출세 대상이 된 것이 2027.1.1. 이후 출국분부터라 실제 적용은 2032-01-02 이후 양도다. 이번에는 고지만 넣고 계산 구현은 그 시점이 가까워지면 별도로 정한다. 국외주식은 입력·엔진이 국내와 갈라져 있어(foreign-stock.ts) 기존 `stock-exit-tax-reentry.ts`를 그대로 쓸 수 없다.
- §97의4①의 2028년 공제율 연동(표1 2028년 표 + 추가율, 부칙 §57·§58)과 검증 키워드 「보유기간별 공제율」 교체: 기존 계획의 PR-16·PR-16b.
- §97의3의 2028년 30%·2029년 이후 미적용(§97의11④⑤): 기존 계획 §6.4에서 PR-16이 질문 방식으로 처리하기로 확정했다.
- 비사업용 토지 과다보유 법인 주식(§104①9호) 가산율 20%p: 고지가 있고 다른 영역이다.
- 양수인이 발행법인인지 묻는 입력과 의제배당 계산: 제외 거래의 범위가 시행령 대기이고 배당소득은 이 계산기의 범위가 아니다. 국내주식 고지는 이미 있다.
- §30의8④⑤ 승계기업의 소득세·법인세 10% 감면과 추징, §97의11②(법인), 지특법 §167의7②(법인): 개인 양도소득세 계산기 밖이다.
- §71의2② 종합부동산세: 종부세 담당 영역.
- 중과 완화의 지방소득세(지방세법 §103의3⑩~⑫)와 `RELIEF_APPLIED_TAIL` 문구 수정, `local_tax_reduction` 고지 수정: 지방소득세 담당 영역.
- 상속·증여로 받은 이주용 주택 등 §71의3의 세부 예외 안내.

## 감사 보고서 정정

### 양도 지방소득세
- 감사 income-realestate-1은 옛 부칙을 대조하지 않았다고 적었으나, 이번에 법률 제12955호 부칙 §2 원문(2015.1.1. 시행본)과 제22178호 개정문의 「제2조 중 2026년 12월 31일을 2029년 12월 31일로 한다」를 모두 확인했다. 684~689행의 「연장 여부 재확인」 항목은 해소됐다.
- 감사의 경로 목록에는 수정신고·경정청구가 빠져 있다. 지방세 완화가 반영되면 transfer-amendment-2027.ts:45 mayHaveFiledWithRelief와 transfer-tax-amendment.ts:329 고지의 전제가 사라지므로 같은 PR에서 고쳐야 한다.
- 감사에 없는 영향: 위기 취득 주택의 지방소득세 병기 고지(transfer-tax-local-crisis-notice.ts)도 ⑩ 가산율만 써서, 2027~2028년 완화 대상이면 금액이 맞지 않는다(27,256,000 대신 19,793,500).
- 감사에 없는 영향: 지방세법 부칙 §10②의 신고 요건은 지방세법상 신고(국세 기한 + 2개월)라서 2026년 9~10월 양도분은 국세와 지방의 답이 갈릴 수 있다.
- 감사는 §103의3⑫를 「신설」로 적었다. 엔진은 이미 지방 기준에서도 단기세율과 비교하므로 새 로직은 필요 없고, 비교 대상에 ⑪ 세액이 들어가는 것만 바뀐다.
- 소득세법 시행령은 2026.12.31.에도 공포됐지만(MST 293911) 타법개정으로 §153·§168의8의 법률 이름만 바뀌었다. 완화 대상 주택 규정은 들어 있지 않다.
- 검증 규칙 PROPERTY.LOCAL_INCOME_TAX_RATE(additions-local.ts:215)는 지방세법이 바뀌면 알리려고 둔 것이지만 ⑩ 문언이 유지돼 이번 개정을 잡지 못했다. ⑪ 키워드를 따로 등록해야 한다.

### 재산세
- cre-property-1: 「감사 측 정답은 420,000원」은 본세만의 금액이다. 현행 1,104,000원은 도시지역분과 교육세를 포함한 합계이므로 비교 대상은 924,000원이다
- cre-property-1: 영 §109①2호 단서가 2026년분으로 끝나 2027년 1주택 비율이 60%라는 점이 빠졌다. 그래서 연장을 반영해도 2026년(620,000원)보다 높다
- cre-property-1: 「세부담상한에 영향이 남을 수 있다」를 실측했다. 직전 공시 9억 이하 1주택의 2028 귀속에서 결정세액이 260,434 → 243,600원, 657,000 → 252,000원으로 바뀐다. 주택의 직전 본세를 입력하지 않으면 두 경우 모두 0원이라 차이가 없다
- 감사가 놓친 점: 특례 연장만 반영하면 전세사기피해주택 경감과 이중 적용된다(법 §111의2④ 위반). 2026년분은 지금도 이중 적용이며 5억·50㎡에서 130,000원(정답 185,000원)이다
- cre-property-4: 실제 표시 지점은 감사 목록보다 많다. 항 번호를 적은 비테스트 줄은 25곳이고, 그중 화면·오류 문구로 나가는 것은 Step0JeonseFraud.tsx, PropertyJeonseFraudRows.tsx, request-body.ts, property-input.ts와 엔진 경고다
- local-decrees-procedure-7과 cre-property-2는 같은 항목의 중복이다. 공장용 건축물(1호)과 철거 경로(§103의2)에는 다목이 적용되지 않는다는 점도 적혀 있지 않다
- refute-cp-m1: 공장 지역 문언 변경은 표기 문제다. 재산세 세액은 바뀌지 않는다

### 취득세
- acquisition-7·local-decrees-procedure-12: 농식품부 고시 금액 「미조회」는 해소됐다 — 「농업 외의 종합소득금액 기준」(고시 제2026-89호, 2026.8.26. 발령, 2026.11.13. 시행) 제2조① 4,700만원
- acquisition-19: 2027년 「100%」는 그대로 전액 면제가 아니다. §177의2①로 산출세액 200만원 초과면 85%이고, 농특세령 §4④에 §74⑥이 없어 감면분 농특세 문제가 추가로 있다
- acquisition-10: 인구감소지역 면제는 창업중소기업(①1호)에만 있고 창업벤처(②)에는 없다. 면제도 200만원 초과면 85%다. 또 부칙 §9① 때문에 2027 전 비수도권 창업기업도 2027년 이후 수도권 부동산을 취득하면 감면이 없어진다 — 지금 앱은 75%를 적용하므로 세액을 적게 계산하는 방향의 오류다
- acquisition-14·local-decrees-procedure-5: 19호는 매수청구를 한 사람이 아니라 공항시설관리자·공항개발사업시행자가 취득하는 주택에 적용된다
- local-decrees-procedure-4·acquisition-15: 가목 완화의 소급은 「주택건설사업을 제외한」 공익사업 취득분만이다. 나목5)(2년 멸실·6년 신축)는 변경이 없다
- acquisition-2: 오피스텔이 모두 300만원 한도인 것은 아니다. 라·마·바목에 해당하지 않으면 200만원이다. 감면분 농특세 20%도 붙는다(조심 2021지2081)
- acquisition-1: 종전 라목(인구감소지역)이 마목으로 밀려, 2027년 취득에도 「라목」으로 표시하는 현재 근거 표기가 틀리게 된다 — 감사표에 없음
- acquisition-16·17: 피상속인만 외국 주소인 경우의 소급 범위는 상속개시 2026.7.1. 이후분이다(2026.6월 상속은 2026.12.31.에 기한이 끝남)
- acquisition-11·local-decrees-procedure-6: 부칙 §8 경과조치는 제4호(공동주택 면적)만 종전으로 돌린다. 시가표준액 12억원 기준은 각 호 밖 단서라 그대로 개정 기준이 적용된다고 읽힌다
- 감사표 누락: 도움말 페이지 app/help/acquisition-tax/sections/LuxuryDefinitionSection.tsx:34-39의 고급주택 기준은 개정 전 시행령과도 다르다. MultiHouseExclusionSection.tsx:41-42, HouseCountExclusionSection.tsx:33의 「2026년」도 낡았다
- 감사표 누락: §28의2 17호는 사용자 결정(2026-11-27)으로 2027.12.31.을 먼저 넣어 두었고 이번 공포본으로 확정됐다. 코드 주석과 매니페스트 키워드만 정리하면 된다
- 감사표 누락: 2027.1.1. 시행본과 맞지 않는 검증 키워드가 §6, §29, §33의3, §36의3(본문·②·④), §36의4, §58의3, 지방세법 §9⑦, 시행령 §28의2(2개)에 있다. §180은 2027.7.1.에 깨진다
- acquisition-m1: 한도는 120만원(법인 150만원)이 아니라 그 범위에서 시행령이 정하는 금액이고 시행령은 아직 없다 — 지금은 구현할 수 없다

### 상속·증여
- inh-gift-4의 「실제로 문제가 되는 위반일은 2032년 7월 이후」는 맞다. 다만 범위가 10년으로 끝나지 않고, 경영 20년이면 상속개시일부터 20년(2047-07-01)까지 이어진다.
- inh-gift-5·6·national-decrees-22의 「시행령 위임 대기」를 본문으로 확인했다. 현행 영 §29·§29의2에는 자기주식 처분·취득의 주식수 기준이 없다.
- national-decrees-19는 「후속 시행령이 없다」고만 적었다. 2026.12.31. 공포된 조특령(MST 293949)이 있으나 농어촌공사 법명을 바꾼 타법개정이라 결론은 같다.
- 감사 문서는 §30의6 개정으로 항 번호가 옮겨지는 점(중복배제 ⑦→⑧, 추징 신고 ⑧→⑨)을 적지 않았다. gift-special-exclusion-gate.ts:51의 인용과 additions-inheritance.ts:746의 검증 규칙이 2027.7.1.에 어긋난다.
- 감사 문서는 연혁표에 구간만 더하면 되는 것처럼 읽힌다. 실측하면 안내 문구가 「10년 이상 960억 / 20년 이상 980억 / 30년 이상 1000억」으로 깨지고, 증여일이 비었을 때 오늘도 2027.7. 기준이 보이며, 사전증여 자동값의 「영위 30년」 고정이 한도를 잘라 낸다. 이를 잡는 기존 테스트가 없다.
- 사후관리 기간은 증여특례(§30의6③)가 10년 고정이다. 경영 20~30년의 가산기간은 상속 쪽(§18의2⑤·§72의2③)에만 있다.

### 장특·비사업용 2028
- 미착수 확인: PR-9·10·11a·11·12·13·14·15·16·16b 모두 구현이 없다. 계획 §5.1의 새 파일 중 data/nbl-surcharge-rate-history.ts · lthd-rate.ts · data/lthd-2028-era.ts · lthd-cap.ts가 없고, 2028-01-01 이후 실행 결과가 종전 규정 그대로이며 non_business_land · long_residence_deduction · usage_conversion 고지만 나온다. 먼저 들어간 것은 배제 사유 문구의 §95④1·2호 표기(transfer-lthd-exclusion.ts), 검증 목록 8건, 9호 세율표의 양도일 함수뿐이다
- 감사 문서의 2028 비사업용 · 9호 판정은 맞다. 지방세법 §103의3①8호 · 9호는 1천분의 16~55로 개정되지 않아 2028년에는 이 두 항목만 지방소득세가 국세의 10%와 달라진다
- 계획 §0 2번 · §3.4 제목 «지방세법 §103의3 미개정»과 §9 V-2 «개정 없음»은 2026.12.31. 법률 제22177호로 틀리게 됐다. 바뀌는 것은 다주택 4행이고 비사업용 1행은 그대로다
- 계획 §3.4의 차이 금액: 2027 2주택 7,462,500 · 3주택 9,950,000, 2028 2주택 4,975,000 · 3주택 7,462,500은 이제 과소가 아니라 현행 코드의 과대 금액이다(실행 확인: 2027·2028 완화 2주택 지방 27,256,000, 3주택 32,231,000 / 법정 19,793,500 · 22,281,000, 22,281,000 · 24,768,500). 비사업용 4,975,000 차이는 유지된다
- 계획 §5.1의 local-income-tax-direct.ts는 그 이름으로 만들어지지 않았다. 실제 파일은 lib/tax-engine/transfer-local-income-tax.ts(resolveLocalIncomeTax :80, localReducibleAmount :58)이다
- 계획 §5 7번 800줄 목록의 현재 줄 수: transfer-tax-api.ts 776→701, transfer-tax-mixed-use.ts 775→678, transfer-tax-schema-base-shape.ts 756→637, transfer-tax.ts 755→672, transfer-tax-mixed-use-totals.ts 746→594, aggregate-once.ts 743→732. 2단계에서 주의할 파일은 redevelopment-branches.ts 773, ResultPdfTransferSections.tsx 757, redevelopment-lthd.ts 755, aggregate-group-tax.ts 720, mixed-use-helpers.ts 698, rental-housing-step.ts 697, transfer-tax-lthd.ts 691
- 부록의 PR-9~16b 해당 파일:줄 341곳을 기준 커밋 4fbfd18e6과 대조: 그대로 123 · 이동 170 · 내용 변경 48. 부록 줄 번호는 그대로 쓰지 말고 각 PR의 changes 정정값을 쓴다
- 계획 §4.2·§4.3 현행값(N-1·N-2·L-1~L-7·L-9·L-10·X-3·X-6)은 다시 실행해 일치. 다른 것은 L-8(현행 25,685,000 → 17,810,000)뿐이다. 기대값(국세)은 손계산으로 전부 일치
- 지방소득세 기대값 추가: N-1 22,281,000 · N-2 12,286,000 · L-7 75,768,500만 10%와 다르고, 나머지 L · X 사례는 국세의 10%다
- 계획 §6.3 PR-16 완료 기준의 R-6 · R-8은 이미 구현됐다(같은 문서 §3.5 표에 «반영»으로 적혀 있어 내부 불일치)
- 계획 PR-16b «5건»은 8건이다
- 착수 순서(정정안): ① PR-9와 PR-10 병렬(겹치는 파일은 일부 결과 문구뿐. PR-10은 지방 중과 완화 PR 뒤) → ② PR-11a → PR-11(V-9 결정 뒤) → ③ PR-12 → ④ PR-13과 PR-15 병렬(redevelopment-lthd.ts와 transfer-tax-lthd.ts는 서로 다른 구간이지만 나중 PR이 재기준) → ⑤ PR-14 → ⑥ PR-16 → ⑦ PR-16b(2028.1.1. 이후). PR-10과 PR-11a는 transfer-tax-mixed-use-totals.ts:81을 함께 고치므로 동시에 열지 않는다
- 선행조건: Q-8(2027년 상반기 착수)과 Q-3은 확정돼 있고 시행령도 없어 그대로 유효하다. 막는 것은 PR-11의 V-9와 PR-15의 V-10(2026년 이전 변경분만)이다. PR-9 · PR-10 · PR-11a는 결정 없이 착수할 수 있다. 세액에 닿는 PR은 2027.12.31. 전 머지 원칙 유지
- 계획 §6 «단계별 설계 문서를 착수 전에 작성»: PR-9~16용 엔진 · UI 설계 문서는 docs/00-pm과 docs/02-design/features에 아직 없다

### 2028~2029 신설
- joteuk-transfer-3의 「이주용 주택을 먼저 취득하면 고지가 0건」은 좁은 경우다. §71의3②3호 사안(양도 전 6개월 안에 지방주택 취득)은 대부분 일시적 2주택으로 1주택 판정이 서서 고지가 나온다. 2027-02-01 취득, 2027-06-01 양도로 실측하면 basic_deduction과 capital_area_relocation이 모두 뜬다. 고지가 빠지는 것은 2주택으로 과세되는 경우(실측 282,210,000, 고지 0건)인데, 이주용 주택의 범위가 시행령 사항이라 이번 고지 PR에 넣지 않았다.
- joteuk-transfer-6은 미반영이 맞지만, 감사 문서가 빠뜨린 사실이 둘 있다. 거주 여부 칸을 만들지 않고 안내만 하기로 한 사용자 결정(2026-11-14, §97의3·§97의5)이 있고, 그 안내가 비거주자에게 §97의4를 권하고 있어(RentalResidentOnlyNotice.tsx:15) 2029년 이후 양도에는 틀린 문구가 된다.
- income-stock-2(국외·기타자산 자기주식 고지)에 더해, 기타자산 주식에는 국외전출세 재입국 고지(`exit_tax_reentry`)도 없다. 입력 카드는 기타자산에도 열리는데 결과 고지는 국내주식 분류에만 붙는다(stock-amendment-2027.ts:32).
- inh-gift-20과 income-stock-4의 §30의8은 부동산(②)과 주식(①)이 각각 다른 엔진에 걸린다. 부동산은 기존 감면 구조에 후보를 더하면 되지만, 주식 계산기에는 세액감면과 농특세 단계 자체가 없어 작업 크기가 다르다.
- joteuk-transfer-11(§71의2①3호)은 「고지만」이 맞고, 시행령 전에 추가로 할 일은 없다. 법률로 정해진 요건 판정과 확인 필요 안내가 이미 들어 있다.
- income-realestate-missed-1과 verify-local-missed-2는 같은 내용(지특법 §167의7)의 중복 행이다. 적용 대상이 「§97의11①에 따라 양도하는 경우」라 2028년 적용기간의 중과 주택에만 닿고, 2027년 양도와 ⑥ 감면에는 영향이 없다.

## 검증 단계가 추가로 지적한 것

### local
- property-tax-4·5: 기준면적 안에 있던 토지도 나목·다목에 걸리면 종합합산분이 새로 생겨 「같은 관할구역 종합합산 가액」 칸이 필수가 된다. propertyLandSplitRequiredFor(property-land-split-tax.ts:90)가 같은 판정 함수를 부르므로 따라오지만 anchor가 없다. 토지 900㎡·바닥 300㎡·상업지역 사례를 ⑧·⑫ 양쪽에 추가한다.
- property-tax-4: 세부담상한 처리. 이관분이 있으면 직전 세액 직접입력은 상한을 적용하지 않고 고지하며, 재산정 방식은 당해 구분 비율로 나눈다(영 §118 1호 다목). 기존 코드가 이미 이렇게 동작하지만 다목 사례의 anchor가 계획에 없다.
- property-tax-5 V-8은 해소된다: PropertyTaxForm.tsx:45가 이력 복원 때 { ...INITIAL_FORM, ...saved }로 새 필드를 초기값으로 채운다. 다만 옛 별도합산 이력은 다시 계산할 때 새 필수 칸에서 막히므로 그 동작을 테스트로 고정한다.
- local-income: 2027년에 지방자치단체장의 납부서로 납부하는 경우는 지방세법 §103의5⑤가 「예정신고를 하고 납부한 것으로 본다」고 정한다. unverified에서 「부칙 §10②에도 이 의제가 미치는지」로 질문을 좁힌다.
- property-tax-2는 2026년분 결과도 바꾼다(130,000→185,000 등). 2027 개정분이 아니라 기존 결함 수정이므로 계획서에서 구분해 사용자에게 알린다.
- local-income-1: 「호출처 9곳」은 9개 파일의 11개 호출이다. 고치지 않는다는 결론은 맞다.

확인하지 않은 것:
- LI1-5(leaf 경계)와 LI1-6(이력 재계산 표지)은 코드만 읽었고 따로 실행하지 않았다.
- LI2-14의 병기 수정과 LI2-15의 경고 제거는 구현된 패치가 없어 실행값으로 확인하지 못했다.
- PT4-A2~A7과 PT5 anchor의 기대값은 식만 확인했다. 현행 엔진이 PT4-A1에 12,900,000을 내는 것만 실측했다.
- property-tax-5의 깨지는 테스트 7파일 35건은 재현하지 않았다.
- 두 지방소득세 패치를 적용한 나머지 양도 테스트 503파일의 통과와 tsc 결과는 다시 실행하지 않았다.
- 브라우저 확인, E2E, verify:legal은 실행하지 않았다.
- 2010년 이전 영의 3% 기준이 언제 2%로 바뀌었는지 정확한 시행일은 확인하지 않았다.
- 지방세법 시행규칙(MST 294295)과 지특법 시행령(MST 294289)은 조회하지 않았다.
- 나목·다목의 「사업장으로 사용」 주체와 법인으로 보는 단체 포함 여부는 해석례를 추가로 찾지 않았다.

### acq-inh
- inh-gift-2: 재차 납부유예 회귀 anchor와 지분 감소 비율 분기
- acquisition-5: 2027년 전 과밀억제권역 외 수도권 창업기업이 비수도권 인구감소지역 부동산을 취득하는 anchor
- acquisition-5: 기존 필드 minTaxSameOwnerPriorTax의 창업 카드 노출·전송·검증
- acquisition-7: app/help/acquisition-tax/sections/FilingDeadlineSection.tsx
- 감사표 inh-gift-20(조특법 §30의8 기업승계 주식 양도 감면 20%, 2028.1.1. 이후 양도)이 상속·증여 계획의 PR에도 outOfScope에도 없다. 감사표는 양도 담당으로 옮기라고 적었으므로 이관했다는 한 줄이 필요하다
- 감사표 inh-gift-18(상증법 §60①의 §63④ 제외 등)도 처리 위치가 적혀 있지 않다. inh-gift-8 또는 2028년 계산 구현 때 함께 다룬다고 적어야 한다

확인하지 않은 것:
- 상증법 제22150호 부칙 원문(§2①·§3·§4·§5·§8·§9·§13·§17)은 읽지 않았다. 계획의 기재를 그대로 두었다
- 지방세법 제22177호 부칙 원문(§5 상속 9개월 적용례, §7 합병, §8 성실신고확인서)은 읽지 않았다. 상속개시 2026.7.1. 경계는 계획의 기재에 의존한다
- 지특법 시행령 제37058호(§3①3호·⑨, §13의2, §13②)와 시행규칙 §6의2 본문·부칙
- 상증법 §73②와 §39③ 등의 위임 시행령 후속 개정 유무 전체(영 §29의2와 §69의3 본문만 확인)
- A1-2~A1-6 현행값은 실행하지 않고 식만 확인했다. A7 기한 계산은 코드 대조와 달력 계산만 했다
- acquisition-4·6·7·8·9와 inh-gift-3·4·8의 깨질 테스트는 실행하지 않았다(계획대로 구현한 복사본을 만들지 않음)
- npm run verify:legal, typecheck, 브라우저 확인, E2E는 실행하지 않았다. 매니페스트 키워드는 개정 본문과 눈으로 대조했다
- §58의3 부칙 §9②의 범위에 대한 해석례는 검색하지 않았다

### y2028
- PR-10: 배율 초과분 세 경로(분리취득·겸용·§155⑳)가 같은 배제 결과를 내는지 확인하는 정합 anchor. 분리취득 660㎡(초과 60㎡) 2028-06-01은 공제 38,181,818 → 0이다
- PR-10: 1년 미만·1~2년 보유 비사업용 토지의 적용 호 변화. 과세표준 497,500,000이면 50% 248,750,000, 40% 199,000,000보다 8호 272,560,000이 커져 적용 호와 신고서 코드가 바뀐다(부록 rate-6)
- PR-10: 일부만 비사업용인 토지의 2028년 anchor(비사업용 파트만 공제 0). 깨질 테스트로는 적었지만 새 기대값이 없다
- PR-11·14·16: §95⑤ 한도(장기거주 소득공제 20억/10억)가 조특법 특례 공제(§97의3 70%·30%, §98의2 표2)에도 걸리는지 적지 않았다. 부록 reductions의 법령 검증이 「한도 적용 여부 미확정」으로 남긴 항목이라 PR-14의 unverified에 올려야 한다
- PR-16: 종전 §97의3을 부칙 §38로 쓰는 2022년 이전 등록 매입임대에는 개정 §97의3①의 「제2항 및 제7항에도 불구하고」가 직접 닿지 않는다. 확인 필요 표시가 안에 없다
- PR-13: 계획의 완료 기준 X-1·X-5에 해당하는 anchor(금액)가 없다
- PR-12: 첫 anchor에 금액이 없고 공제율만 있다
- new-2028-2029-1: §97의11⑥ 고지 문구에 법률로 이미 정해진 대상(종전 장기일반·단기민간임대 중 아파트인 매입임대, 도시형 생활주택 제외, 공공지원민간임대·공공매입임대로 공급하려는 자에게 양도)을 넣으면 해당 없는 사용자가 스스로 걸러낼 수 있다

확인하지 않은 것:
- 조사자의 임시 사본 테스트 결과(190개 파일 11건·30건, 27,257건 중 21건)는 다시 실행하지 않았다. 실패 원인은 해당 테스트와 코드 일부만 읽어 대조했다
- 주식 경로의 현행값(N-2 단건, N2-1~N2-4)은 직접 실행하지 않고 산식과 코드로만 확인했다
- 조특법 §98의3·§98의5·§98의6의 2028.1.1. 시행본과 §133·§127 본문은 조회하지 않았다. §30의8·§71의3·§97의3·§97의4·§97의11·§97의12·§98의2와 부칙 §1·§16·§35·§57·§58·§59는 원문을 확인했다
- 조특법 부칙 §13(§30의8 적용례)은 검색이 다른 조항에 걸려 원문을 읽지 못했다. §30의8 본문의 2028.1.1.~2030.12.31. 기간과 부칙 §1 2호의 시행일은 확인했다
- 조특법·소득세법 시행령의 후속 개정이 없다는 점은 다시 조회하지 않았다
- 농특세 기대값의 근거(농특세법 §4·영 §4에 열거 없음)는 다시 조회하지 않았다
- 브라우저 화면과 E2E는 실행하지 않았다
- 부록의 341개 줄 번호 대조는 전수로 다시 하지 않았다. 안에 적힌 정정 줄 번호 중 약 150곳을 출력해 확인했고 틀린 곳은 찾지 못했다
- 작업 중 git fetch로 원격 추적 참조(origin/master)가 갱신됐다. 작업 트리와 로컬 브랜치, 저장소 파일은 바꾸지 않았다
