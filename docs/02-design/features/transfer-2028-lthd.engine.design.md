# 2028년 시행 장기거주·장기보유 소득공제 — 엔진 · UI 설계 (PR-11a · 11 · 12 · 13 · 14 · 15 · 16)

> **설계 전용 — 코드 변경 0.** 작성 2027-01-02 · 실측 기준 커밋 `4305a98f1`(origin/master) · 검증 깊이 L3(세액이 바뀐다).
> 상위 문서(우선순위 순): [gap-fix.plan §6·§10](../../00-pm/2027-amendment-gap-fix.plan.md) > [transfer-2027 plan §3·§6.3·§7~9](../../00-pm/transfer-2027-amendment.plan.md) > [영향 부록](../../00-pm/transfer-2027-amendment.impact.md). 부록의 줄 번호는 낡았다. 이 문서의 `file:line`은 위 커밋에서 다시 잰 값이다.
> 표기 — 〔원문〕 법제처 조회 · 〔손계산〕 법정 산식(엔진 미구현) · 〔계획값〕 계획서·부록의 실측/손계산을 옮김(재실행하지 않음) · 「확인 필요」 미검증.

## 0. 확정 사항과 범위

**사용자 확정(다시 묻지 않는다)** — 원 계획 Q-1~Q-10 전부 권장안(**Q-3 = 12억 안분 후 한도**, 한도에 걸리면 두 값 병기 + 확인 필요). **Q-8** = 건물이 타인 소유인 토지는 건물주가 **다른 세대면 보유기간 표(③)**, **같은 세대면 거주기간 표(②) + 확인 필요**(`land-only-owner-household.ts` 술어). **Q-9** = 2026.12.31. 이전 주택→비주택 변경분은 **현행 처리 유지 + 확인 필요**.

**범위 밖** — PR-9(안정 식별자)·PR-10(비사업용 +20%p·공제 배제)·PR-16b(검증 목록 2028 교체)·PR-18(§95⑥⑦⑧ 거주기간 산입)·PR-21(§97의11①③ 세율). 다만 **PR-9·PR-10은 선행 조건**이다(§9). 지금 master(`4305a98f1`)에는 둘 다 없다: 공제 단계를 아직 한글 라벨로 찾고(`lthd-split-display.ts:26-27`), `isNblLthdExclusionEra`는 2016년 전만 참이다.

## 1. 법령 원문 대조 (2027-01-02 조회)

| 대상 | 조회 | 결과 |
|---|---|---|
| 소득세법 §95 (2028·2029 시행본) | `get_law_text(lawId=001565, jo=제95조, efYd=20280101 / 20290101)` — 법률 제22151호 | 계획 §3.1 표의 율·한도·④~⑫와 일치 |
| 소득세법 부칙 제22151호 | 같은 lawId `jo=부칙` | §1 1호(2028.1.1.)·§11①~⑤·§12·§23 확인. **§11⑤**: 시행일 전 양도분만 종전 §95⑤⑥(비주택→주택) |
| 조특법 §97의3·§97의4·§97의11·§98의2·3·5·6 (2028 시행본, 제22152호 MST 292831) | `get_law_text(efYd=20280101)` | **V-8 해소** — 아래 |
| 조특법 부칙 제22152호 | 같은 MST `jo=부칙` | §57(2028.1.1. 전 양도는 종전), §58(비거주자 §97의4, 2028 양도는 「표1(2028)」 적용) |
| 소득세법 시행령 §160(현행, 2026.12.31. 공포 MST 293911) | `get_law_text(mst=293911, jo=제160조)` | **한도 순서 미개정.** 「§95②에 따른 장기보유 특별공제액 × (양도가액−12억)/양도가액」(항 번호·명칭도 종전) |

**§95 핵심 문언**(2028 시행본): ② 주택(딸린 토지 포함)·주택 출자 원조합원 입주권 = 표1(2028은 **거주율과 보유율 중 높은 것**), 단서 1세대1주택 = 표2(2028은 **합산**). ③ 주택 아닌 토지·건물, 주택 아닌 자산 출자 입주권 = 보유 6~30%(2028·2029 동일). ④ 1호 미등기·2호 §104⑦ 각 호·3호 비사업용 토지는 배제. ⑤ **「제2항에 따른 장기거주 소득공제액」** 한도: 1호 납세자별 연간 10억(2028은 20억), 2호 **양도 주택**별(딸린 토지 포함) 10억(20억), 공동소유·분할양도는 지분·분할 비율 안분. 2호 문언에는 **조합원입주권이 없다**(1호만 적용). ⑩ 보유기간 = 취득일~양도일. ⑪⑫ 주택→비주택.

### 1.1 V-8 — 조특법 2028 시행본 결과

| 조문 | 2028 문언(요지) | 현행(2027 시행본)과 달라지는 것 |
|---|---|---|
| §97의3① | 「§95① 장기거주 소득공제액을 계산할 때 §95② **및 ⑦**에도 불구하고 100분의 70」 | 대상 **민간건설임대**. 법률 제19199호 부칙 §38 종전 등록분은 종전 규정 |
| §97의4① | 「§95② 공제율에 … 추가공제율을 더한 공제율」, 단서(표2 대상 제외) 유지 | 비거주자는 2029.1.1.부터 배제(부칙 §1 3호) |
| §97의11④⑤ | 조정대상지역 **매입임대아파트**(종전 §97의3 해당분)는 적용기간(원칙 2028년) 중 **30%**, 경과 후 종전 §97의3 **미적용** | 신설(④ 중 2028.1.1. 시행) |
| §98의2① | 「§95② 각 표 외의 부분 본문…에도 불구하고 … §95② **표2에 따른 공제율**」 | 현행 「표2에 따른 **보유기간별** 공제율」에서 「보유기간별」이 빠졌다 → 2028+는 **거주율 포함** |
| §98의3④·§98의5③·§98의6③ | 「표1(§95② 단서면 표2)에 따른 공제율」 | 표 참조가 2028 표로 바뀐다(코드에 전용 공제율 없음 — 확인 anchor만) |

`§98의2`의 2028년 표2에 §95② 단서의 「합산」 규칙이 그대로 걸리는지는 명문이 특칙에 직접 적혀 있지 않다. **거주+보유 합산**으로 읽고 결과에 확인 필요를 붙인다(거주 0이면 합산 여부가 결과를 가르지 않는다).

### 1.2 V-5 — §95⑤ 한도가 조특법 특례 공제에도 걸리는가

**법문만으로는 확정 불가**(두 읽기가 모두 성립). 해석례·판례는 조회하지 않았다(시행 전 규정 — 확인 필요).

- **걸린다**: §95①이 양도소득금액을 「장기거주 소득공제액」을 빼서 정하고, 조특법 §97의3·§97의4는 「§95① 장기거주 소득공제액을 **계산할 때**」 공제율만 바꾼다. §97의3은 배제 범위를 「②**및 ⑦**」로 특정했고 **⑤는 배제하지 않는다.** §98의2·3·5·6도 ②(또는 ② 표)를 바꿀 뿐이다.
- **안 걸린다**: ⑤는 「**제2항에 따른** 장기거주 소득공제액」을 제한한다. 특례 금액은 「②에도 불구하고」 계산한 값이다.

**설계(권장, 결정 필요 → §10 D-1)**: 한도를 **적용**해 주값으로 하고, 한도에 걸리면 Q-3과 같은 방식으로 **미적용 값을 병기 + 확인 필요**. 금액 예(1주택 아님, 민간건설임대 100% 임대, 차익 50억, 2028): 한도 적용 1,282,935,000 / 미적용 607,935,000〔손계산 — 70%=35억〕. 추가율(§97의4)은 ② 공제율에 더하는 형식이라 한도 적용이 더 분명하다.

## 2. 공제율 leaf (PR-11a → PR-11)

### 2.1 신규 파일

- `lib/tax-engine/data/lthd-2028-era.ts` — 상수만. `LTHD_2028_FROM = new Date("2028-01-01")`, `LTHD_2029_FROM`, 표(정수 %): 표1 2028(보유 3~15 / 거주 4~30), 표1 2029(거주 4~30), 표2 2028(보유 6~20 + 거주 12~60), 표2 2029(거주 16~80), ③(보유 6~30).
- `lib/tax-engine/lthd-rate.ts` — `lthdRateAt({ transferDate, table: "t1"|"t2"|"t3", holdingYears, residenceYears }) → { totalPct, holdingPct, residencePct, era, winner? }`(정수 %, 2028+ 전용). 가드: 보유 3년 미만 0, 거주 2년 미만이면 거주율 0. 표1 2028 = `max(보유%, 거주%)`(`winner`로 어느 쪽인지). 표2 2028 = 합, 표2 2029 = 거주만.
- `lib/tax-engine/lthd-asset-class.ts` — `resolveLthdAssetClass(input) → "house" | "non_house" | "excluded"`. default 없는 완전 열거.

| propertyType / 조건 | 분류 |
|---|---|
| `housing`, `redevelopment_apt` | house |
| `land` + `oneHouseUnitRole="appurtenant_land"` 또는 `landNature="appurtenant_to_housing"` | house |
| `land`(그 밖), `building`, `commercial_building`, `general_building`, `general_building_unit` | non_house |
| `land_only` + `landOnlyBuildingOwnerOtherHousehold`(`land-only-owner-household.ts:109`) | **non_house(③)** + 확인 필요 없음 |
| `land_only` + 같은 세대 | **house(②)** + 「건물이 타인 소유 — 같은 세대라 거주기간 표를 적용했습니다(확인 필요)」 고지 |
| `right_to_move_in` | `originalAssetType` housing(미지정 포함 — ④⑧의 `redevOriginalAssetType || "housing"` fallback과 같게, `transfer-tax-api-redev.ts:151`·`transfer-tax-validate-redev.ts:73`) → house, land → non_house(`transfer-redevelopment.types.ts:165`. 주택 아닌 **건물** 출자는 표현 못 함 → 확인 필요, 타입 추가 안 함) |
| `presale_right`, 승계 입주권, 미등기, §104⑦ 자산 | excluded(기존 경로 유지, 문구는 `transfer-lthd-exclusion.ts:34-41`가 이미 2028 분기) |
| `mixed-use-house` | 파트 단위(주택 파트 house, 상가 파트 non_house) |

표 선택: `non_house → t3`, `house ∧ useTable2 → t2`, 그 밖 house `t1`. `useTable2`(표2 대상)는 기존 `isLthdTable2SubjectAsset`(`lthd-table2-subject.ts:24`) ∧ 거주요건을 그대로 쓴다(Q-8 다른 세대 제외가 이미 안에 있다). 같은 세대 land_only이면서 SR1225-140(건물 미양도, `landOnlyNotSoldExcluded`)인 경우는 표2 제외 → t1(확인 필요).

### 2.2 PR-11a — 양도일 필수화 (세액 불변, `CURRENT_LAW_REVISION_LEVEL` 불변)

인자 순서를 바꾸지 않고 **뒤 인자 둘을 필수화**한다: `calcLongTermRate(h, r, useTable2, lthdExcluded: boolean, transferDate: Date)`(`transfer-tax-mixed-use-inheritance.ts:44`). TS가 누락 호출처를 잡는다.

| 함수 (정의) | 날짜 없이 부르거나 손봐야 하는 곳 |
|---|---|
| `calcLongTermRate` | `transfer-tax-mixed-use-helpers.ts:404,421,430,431,455,456,528,561,562,568` · `transfer-tax-mixed-use-totals.ts:81` · `conversion-holding-pct.ts:42,43` · `DetailedStatementLthdItems.ts:344,347` · `DetailedStatementRedevelopmentBuilders.ts:453` |
| `computeLthdRateSplit`(`redevelopment-lthd-table2.ts:65`)·`usesTable2`(`:45`) | `transferDate`를 필수로. 호출처는 모두 넘기고 있다(`redevelopment-lthd.ts:406,424,425,471,555,594,617,695-728`, `redevelopment-successor.ts:152`) |
| `calcTable1Rate`(`rental-housing-exception/ltc-table-split.ts:27`)·`table1RateAt`(`data/lthd-table1-era.ts:74`) | 필수화. 호출처는 넘기고 있다. `app/guide/transfer-tax/page.tsx:31`은 `BASIS_DATE` |
| `table2ResidencePct`(`data/lthd-table2-era.ts:87`) — **양도일 인자 없음** | `(residenceYears, transferDate)`로 바꾼다. `transfer-tax-lthd-steps.ts:185` · `transfer-tax-lthd.ts:363` · `redevelopment-lthd.ts:403` · `transfer-tax-rental-housing-lthd-parts.ts:222` · `one-house/spouse-carryover-residence.ts:137` · `bundled-earlier-share-residence-notice.ts:31` · `DetailedStatementLthdFormulas.ts:71` · `FilingFormTableDateHelpers.ts:192` · `app/guide/transfer-tax/page.tsx:38,39` |
| `buildCommercialPart`(`mixed-use-helpers.ts:555`)·`buildNonBusinessPart`(`mixed-use-totals.ts:56`) — 시그니처에 날짜 없음 | `transferDate` 추가. 호출 `transfer-tax-mixed-use.ts:391,445`, `transfer-tax-mixed-use-nbl-unit.ts:37`. (`buildNonBusinessPart`를 PR-10이 이미 바꿨으면 전자만) |

컴파일이 못 잡는 **율을 직접 곱하는 곳**(PR-11에서 leaf 사용으로 교체, 소스 스캔 테스트로 리터럴 재등장 방지): `transfer-tax-lthd-steps.ts:174-186`(`×4`·`×8`) · `FilingFormTableDateHelpers.ts:191`(`0.04`) · `DetailedStatementLthdFormulas.ts:70`(`×4`) · `GeneralBuildingConversionSection.tsx:112`(`years * 2`).

**anchor(11a)** — 기존 anchor 전부 불변 + `tsc` 0. PR11a-불변: 1주택 20억/5억 보유 10·거주 0, 2028-06-01 → 165,060,000〔계획값〕.

### 2.3 PR-11 — 단건·분리취득·다필지 공제율

2028.1.1. 이후는 각 함수가 `lthdRateAt`을 부르고, 그 전은 현행 식 그대로(연혁 leaf 불변). 대상:
`transfer-tax-lthd.ts:400`(rateForYears), `:445`(split 토지), `:542,608`, `appurtenant-land-lthd-rate.ts:55,58`(95-0…1 준용 — 2028은 두 후보 비교 유지, 근거 「종전 통칙 준용 — 확인 필요」 고지), `multi-parcel-lthd.ts:53`, `transfer-tax-lthd-fb-latter.ts:68`, `transfer-tax-lthd-nbl-part.ts:135`.
함수 시그니처에 `table`(또는 `assetClass`)을 **필수 인자**로 추가한다(선택 인자면 누락 호출처가 조용히 표1이 된다).

**결과 echo(PR-9가 안 냈다면 PR-11이 낸다)** — `lthdTable?: "t1"|"t2"|"t3"` · `lthdEra?: "2028"|"2029"` · `lthdWinner?: "holding"|"residence"`. 이유: `isTable2Applied`(`lthd-split-display.ts:47`)는 「거주 기간분」 단계가 있으면 표2로 본다. 2028 표1에서 거주율이 이기거나 2029 표1이 거주분만일 때 표2로 오판해 신고서 코드가 틀린다(`filing-form-codes.ts:73`, `FilingFormTableHelpers.ts:468`, `DetailedStatementLthdItems.ts:181-182,224`). 2028+는 **`lthdTable`만** 읽고 추정을 쓰지 않는다. 표1 2028에서 거주가 이기면 거주 단계 하나(「거주 N년 X% — 보유 M년 Y%보다 높음」), 보유가 이기면 보유 단계 하나.

**UI** — 결과 문구·산식만(입력 추가 없음): `transfer-tax-lthd-steps.ts` 산식, `transfer-tax-mixed-use-steps.ts:91-92`, `Step4.tsx:404-409`, 가이드. 명칭은 양도일·자산분류 leaf 하나(`lthdDeductionName`: 2028+ house=「장기거주 소득공제」, non_house=「장기보유 소득공제」, 그 전=「장기보유특별공제」)에서 만든다. 문자열 단언 테스트·E2E 파일이 329개(`git grep` 실측)라 **2027년까지 양도의 문구는 한 글자도 바꾸지 않는다.**

**고지** — `data/amendment-2027-notice.ts:376-391` `long_residence_deduction` 문구를 반영 범위에 맞게 좁힌다(「단건 주택은 새 공제율 — 겸용·재개발·임대특례·한도는 아직」). PR-13·14 뒤에 제거. 세액 불변이 아니므로 `CURRENT_LAW_REVISION_LEVEL`(`:523`, 현재 27) +1.

**anchor(11)** — 지방소득세는 국세의 10%. 과세표준은 공제 후 −250만원.

| ID | 입력 | 2027 | 2028 | 2029 |
|---|---|---:|---:|---:|
| L-1 | 1주택 32억/12억, 보유 10·거주 2 | 236,010,000 | **320,010,000** (20%+12%=32%) | **405,435,000** (16%) |
| L-3 | 1주택 20억/5억, 보유 10·거주 0 | 165,060,000 | **189,810,000** (10%) | **215,010,000** (0%) |
| L-4 | 다주택(중과 아님) 20억/5억, 보유 10·거주 0 | 472,935,000 | **540,435,000** (10%) | **607,935,000** (0%) |
| L-5·L-6 | 다주택 거주 10 / 상가·토지 20억/5억 보유 10 | 472,935,000 | 472,935,000 | 472,935,000 |
| Q8-O | land_only·다른 세대, 토지 차익 5억, 보유 15 | 113,060,000 | **113,060,000** | **113,060,000** |
| Q8-S | 〃 같은 세대, 2주택, 거주 0 | 113,060,000 | **143,060,000** (max(15,0)) | **173,060,000** |
| 경계 | L-1 물건, 2027-12-31 / 2028-01-01 / 2028-12-31 / 2029-01-01 | 48% | 32% / 32% | 16% |

손계산: L-3은 1세대1주택이라 표2가 아니라 **거주 2년 미만 → 표1**이다(2028: max(보유 10%, 거주 0)=10% → 6억×0.9−250만, 누진 189,810,000; 2029: 0%). Q8-S 2028: 5억×0.85−250만=422,500,000 → ×40%−25,940,000=143,060,000.

## 3. PR-12 — 거주기간 입력을 모든 주택으로

### 3.1 새 입력

| 필드 | 타입 · 기본값 | 의미 / 검증 |
|---|---|---|
| `AssetForm.noResidenceDeclared` | `boolean` · `false` | 「거주한 적 없음」. 거주 칸 기본값이 `"0"`(`calc-wizard-asset-residence.ts:36`)이라 미입력과 거주 0을 가를 수 없어 필요하다 |
| 엔진 전송 `noResidenceDeclared` | `z.boolean().optional()` | ⑫ 전용 확인값(계산에는 안 씀) |

**⑧/⑫ 규칙(동일 leaf)**: 양도일 ≥2028-01-01 ∧ 자산 분류 house(§2.1) ∧ 미등기 아님 ∧ 도출 거주개월 0 ∧ 구간 입력 비어 있음 ∧ `!noResidenceDeclared` → 「거주기간을 입력하거나 「거주한 적 없음」을 선택하세요」. 1세대1주택 여부·주택 수와 무관. 중과 배제 여부는 클라이언트가 확정하지 못하므로 요구한다(한 번 누르면 통과). 2027년까지는 현행 그대로.

**API fallback = validate fallback**: `residencePeriodMonths`는 이미 number 필수(`schema-base-shape.ts:176`)이고 서버 fallback 0을 두는 곳은 아래뿐이다 — 전부 위 규칙 뒤에서만 0이 통과한다.

### 3.2 바꿀 곳

| 동기화 | 위치 |
|---|---|
| ①②③ | `calc-wizard-asset.ts`(타입)·`calc-wizard-asset-factory.ts`·`calc-wizard-asset-migrate*.ts` |
| ⑤ 노출 | `app/calc/transfer-tax/steps/Step4.tsx:419-446`: 게이트 `isOneHousehold && isOneHouseExemptionAsset`를 `2028+ ∧ house 분류`로 **추가 OR**. 함께 양도 주택 카드마다 `ResidencePeriodSection` + 「거주한 적 없음」(`ResidencePeriodSection.tsx`) |
| ④⑬ 단건·다건 | `transfer-tax-api.ts:293,494` · `multi-transfer-property-payload.ts:158,441` |
| ④⑬ 함께 양도 | `transfer-tax-api-bundled.ts:134`(세대 기준 카드만 전송)·`:183`(축 B) → **모든 주택 컴패니언**이 자기 거주 전송 |
| ④⑬ 겸용·재개발 | 겸용은 `residencePeriodMonths`가 아니라 `mixedUse`의 거주연수로 간다(`transfer-tax-api-mixed-use.ts:147-150,287,292`). 재개발 분리 거주(`transfer-tax-api-redev.ts` `redevSplitResidenceMonths`)도 「도출 거주개월」에 넣는다 — 두 경로를 빼면 거주를 입력하고도 ⑧이 막거나 0이 통과한다 |
| ⑨⑩⑫ | `schema-base-shape.ts:176` 옆 · `schema-companion.ts:299`(optional — 컴패니언 superRefine 필요) · 다건 항목 스키마 · `schema-required-refines*.ts` 또는 `schema-household-refines.ts`에 §3.1 규칙 |
| ⑭ | `bundled-split-helpers.ts:436-440`: `c.residencePeriodMonths ?? (부수토지 ? 주자산 : 0)` — 0 fallback은 payload가 실리면 도달 안 함. 별개 주택에 주 자산 값을 **상속하지 않는다**(기존 원칙) |
| 건물 카드 | `general-building-route-cards.ts:215`(0 고정 — 상가·건물이라 2028 규칙에서 안 씀. PR-15 ⑪2호용 별도 필드) · `mixed-use-part-cards.ts:318`(상가 파트 0 유지) |
| ⑧ | `transfer-tax-validate-step1.ts:450-520`, 다건 `multi-transfer-tax-validate.ts`, 함께 양도 검증 |
| 고지 | `one-house/spouse-carryover-residence.ts:137`의 표2 한정 조건과 `bundled-earlier-share-residence-notice.ts:31`의 oneHouse 조건을 2028+ 표1 주택까지 |
| 부담부증여(증여 마법사) | `BurdenedGiftHousingFieldSet.tsx:226-240,352-362`(1세대 토글일 때만 노출) → 2028+ 주택이면 항상 노출, `bgt.residencePeriodMonths === undefined`면 ⑧ 차단(0 명시는 통과), `gift-burdened-transfer-api.ts:345` |
| 판정 메뉴 → 계산기 | `one-house-exemption-api.ts:225` 전송·인계 경로에 값이 이어지는지 착수 시 확인(확인 필요) |

**anchor(12)** — PR12-1: 함께 양도 2주택(중과 아님, 보유 10년↑), 거주 10년/0년, 2029-06-01 → 공제율 **20% / 0%**, 미입력이면 ⑧·⑫ 400, 「거주한 적 없음」 통과, 요청 본문에 둘째 카드 `residencePeriodMonths` 실림(브라우저 Network 확인). 2027-06-01에는 입력을 요구하지 않는다. 지분 축 B·주택 부수토지 승계는 불변.

## 4. PR-13 — 특수 경로

새 입력 없음. 모든 경로가 `lthdRateAt`/`resolveLthdAssetClass`를 쓴다.

| 경로 | 위치 | 규칙 |
|---|---|---|
| 겸용 | `mixed-use-helpers.ts:404-456,528,561-568` · `mixed-use-totals.ts:81` · `transfer-tax-mixed-use.ts:391,445` | 주택 파트 house(②), 상가 파트 non_house(③), 용도변경 부분(`:430-431`)은 바꾼 부분의 실제 용도(상가→③, 주택→②표1) — `usageChange` 형상에 따름(확인 필요). 배율 초과분은 PR-10의 배제 |
| 재개발 완공주택·청산금 | `redevelopment-lthd.ts:403,406,424-425,471,555,594,617,695-728` · `redevelopment-lthd-table2.ts:65-86` · `redevelopment-successor.ts:152` · `redevelopment-land-contribution.ts`·`redevelopment-housing-contribution.ts` | `computeLthdRateSplit`에 `assetClass` 필수. **청산금 수령분의 양도일은 `endDate`(소유권이전 고시일 다음 날)** — 자산 양도일로 일괄 교체하지 않는다(한 결과에서 두 표가 섞일 수 있음). 거주 귀속은 현행(기존분 종전+신축, 청산금분 신축). 청산금 분할 근거(영 §166⑤) 미개정 → 확인 필요 |
| 입주권 | `redevelopment-lthd.ts:468-480` | 주택 출자 house(②표1, 거주=취득~인가), 토지 출자 non_house(③) |
| 토지만 출자 원조합원 완공APT | `redevelopment-lthd.ts:395-435` | §95⑤ 유추(`:398` cutoff 2025)는 2028+에 끝난다(부칙 §11⑤). 2028+ = **max(③ 토지 전체 보유, ② 준공 후 보유·거주)** — 2025년 전 분기(`:423-427`)와 같은 구조를 2028 표로. 법령에 식이 없음 → §10 D-2 |
| §155⑳ 장기임대 거주주택 | `ltc-table-split.ts:27,77-78,166-185` · `rental-housing-lthd-parts.ts:113,143-144,222` · `rental-housing-nbl-split.ts:84,155-156,200-201` | 직전거주주택의 표1 쪽에도 **거주연수**를 넘긴다(시그니처 변경). 배율 초과분은 PR-10 |
| 상생임대·거주 0 | `transfer-tax-exemption-residence-waivers.ts` → 판정 불변 | 표2 대상이면 2028은 보유분만, 2029는 0%. 설명 문구 「거주 2년 미만 — 거주기간 공제 없음」(`lthd-steps.ts:188-190`) |
| 분리취득·부수토지 | `transfer-tax-lthd.ts:445-545` · `appurtenant-land-lthd-rate.ts` | 표1·표2 비교 유지(토지 20년·건물 2년이면 2029에도 토지 표1이 이길 수 있다) |
| 화면 사본 | `DetailedStatementRedevelopmentBuilders.ts:453`(표1 추정) · `DetailedStatementLthdItems.ts:343-347` · `FilingFormTableAggregateHelpers.ts` | 엔진 echo를 읽는다 |

**800줄**: `redevelopment-lthd.ts` 755 · `redevelopment-branches.ts` 773 · `mixed-use-helpers.ts` 698 → 손대면 먼저 분리(착지 ≤700).

**anchor(13)**

| ID | 입력 | 기대 |
|---|---|---|
| X-1 | 겸용 1주택(12억 초과), 보유 10·거주 5 / 상가분 보유 15↑ | 2028 주택 50%·상가 30% / 2029 40%·30% |
| X-3 | 토지 2008-01-01·건물 2020-01-01, 20억/5억, 거주 5 | 2028 두 파트 46% → 102,660,000 / 2029 40% → 117,060,000 (현행 52% → 88,550,000〔계획값〕) |
| X-4 | 상생임대(거주 0·보유 10), 20억/5억, 직전 임대 24개월·인상 3%·상생 30개월·**종료일 = 양도 전년 12-31** | 2028 20% → 165,060,000 / 2029 0% → 215,010,000 |
| X-5 | 입주권 보유 6·거주 0 — 주택 출자 / 토지 출자 | 2028 6% / 12%, 2029 0% / 12% |
| X-2 | 겸용·§155⑳·분리취득 배율 초과 토지 | 0% (PR-10 anchor 재확인) |
| 일치 | 같은 사실을 단건·다건 1건·겸용·§155⑳에 넣기 | 같은 공제율 |

## 5. PR-14 — 한도 20억/10억 (Q-3)

### 5.1 새 입력

| 필드 | 타입 · 기본값 | 검증 |
|---|---|---|
| `TransferFormData.annualLongResidenceDeductionUsed` | `string` · `"0"` (`calc-wizard-store.ts:173`의 `annualBasicDeductionUsed` 옆) | 0 이상 정수. 상한 = 양도연도 한도(2028 20억 / 이후 10억) |
| 엔진 `annualLongResidenceDeductionUsed` | `number?`(2028+만 전송) | ⑫ `z.number().int().min(0).max(2_000_000_000).optional()`, superRefine로 연도별 상한. 미전송은 0 |
| 내부 `longResidenceCapMode?: "cap_first" \| "no_cap"` | 엔진 전용(Zod에 없음) | 병기 세액 재계산용 — `cap_first` = 12억 안분 순서 병기(Q-3), `no_cap` = 조특 특례 공제의 한도 미적용 병기(D-1) |

### 5.2 leaf `lib/tax-engine/lthd-cap.ts`

```
applyLongResidenceCap({ deduction(안분 후), fullDeduction(안분 전), prorationNum/Den,
  transferDate, houseShare(=ownershipRatio ?? 1), annualUsed, isMoveInRight })
→ { deduction, houseLimit, annualRemaining, capped, capFirstDeduction }
```
- 적용 대상: §2 house 분류 ∧ 표1/표2(③·중과·미등기 제외). 조특 특례 공제(§97의3·4·§98의2·3·5·6·§97의11④)도 포함(§1.2, D-1).
- `houseLimit = floor(10억|20억 × houseShare)`. `houseShare`는 `ownershipRatio`(`transfer.types.ts:1646`, ④ `transfer-tax-api.ts:437`). **지분 분할 취득을 전부 한꺼번에 파는 경우(`soleSplitAcquisition`)는 공유가 아니다** → 주택 키로 묶어 한도 하나(비율 1).
- 입주권: `houseLimit` 없음(1호만).
- 주값 = `min(deduction, houseLimit, annualRemaining)` (안분 **후** 한도). 병기값 = `floor(min(fullDeduction, …) × num/den)`. 두 값이 다르면 결과에 둘 다(세액은 `cap_first` 재계산) + 확인 필요. 조특 특례 공제가 한도에 걸리면 `no_cap` 값도 병기한다(D-1 — `capFirst`만으로는 V5 anchor의 607,935,000이 나오지 않는다).
- 한 주택 묶음 키(토지·건물 파트, 겸용 주택 파트, 부수토지 카드, 청산금분)를 만들어 **주택 단위 1회 적용** 후 줄인 금액을 파트에 **공제액 비율로** 배분한다(원 미만은 마지막 파트).
- 겸용 상가분·배율 초과분은 한도 밖.

### 5.3 적용 지점

`transfer-tax.ts:558-590`(STEP 4 공제 → 4.05 뒤, 소득금액·기본공제 전). 다건 `transfer-tax-aggregate-asset-records.ts:387-417`(`lthd`/`income`)과 `transfer-tax-aggregate-once.ts`(통산 §102② **전**): 연간 한도는 **양도일 오름차순**, 같은 날은 공제액 비례(법에 순서 없음 — 계획 V-5와 같은 사항, 확인 필요). 기본세율만이면 합계 세액은 순서와 무관하다.

| 동기화 | 위치 |
|---|---|
| ①②③ | `calc-wizard-store.ts`(타입·초기값 `"0"`·migration) |
| ④⑬ | `transfer-tax-api.ts` · `multi-transfer-property-payload.ts` · `transfer-tax-api-bundled.ts` · `transfer-calc-actions.ts:116` |
| ⑤ | `Step5.tsx:702-714` 옆 칸(양도 2028+ ∧ 주택), `AggregateSettingsPanel.tsx:91-92` |
| ⑥ | 사이드바 합계 대상 아님(기본공제와 같음) |
| ⑦ | 결과 카드·신고서·PDF에 「한도 적용 전/후, 병기」 |
| ⑧ | `transfer-tax-validate.ts` · `multi-transfer-tax-validate.ts` |
| ⑫ | `schema-base-shape.ts` · `schema-companion.ts` · 다건 스키마 |
| ⑭ | `engine-input.ts:284` 부근 · `app/api/calc/transfer/route.ts:250,338,418` · `multi/route.ts:276-355` · `bundled-route.ts:426` · `mixed-use-asset-input.ts:121,329` · `general-building-route-helper.ts`(`annualBasicDeductionUsed`가 지나는 모든 곳을 grep해 옆에 둔다). 특히 `carryover-debt-route.ts` · `general-building-fractional.ts` · `general-building-route-actual.ts`·`-carryover.ts` · `multi-gb-expansion.ts` · `multi-carryover-debt-units.ts` · `multi/route-property-input.ts` · `mixed-use-companion-items.ts` · 엔진 `transfer-tax-mixed-use.ts`·`-multi-parcel-branch.ts`·`-redevelopment.ts`·`-rental-housing-step.ts`·`-preliminary-filing.ts` · 부담부증여 `gift-burdened-transfer-api.ts` · 합산 `lib/calc/cross-104-5-*.ts` |

결과 타입: `longResidenceCap?: { houseLimit, annualRemaining, before, after, capFirst, noCapTax? }`(`transfer-result.types.ts` — `:244-273` 부근). 고지 `long_residence_deduction` 제거(⑥⑦⑧ 미반영 고지는 별도 문장으로 남긴다). `CURRENT_LAW_REVISION_LEVEL` +1.

**anchor(14)**

| ID | 입력 | 2028 | 2029 |
|---|---|---:|---:|
| L-2 | 1주택 75억/25억, 보유·거주 10 (공제 33.6억) | **922,935,000** (병기 1,066,935,000) | **1,372,935,000** (병기 1,444,935,000) |
| L-2s | 공유 50%(물건 120억/취득 20억, 지분 양도) | **1,507,935,000** (병기 1,552,935,000) | **1,732,935,000** (병기 1,755,435,000) |
| B-1 | leaf 경계: 공제 = 한도 / 한도+1원 | 20억 → 20억 / 20억+1 → 20억 | 10억 → 10억 / 10억+1 → 10억 |
| B-2 | 연간 기사용 8억 + 이번 5억 | — | 이번 **2억** |
| L-8 | 1주택 20억/5억, 보유·거주 10, 기본공제 2,500만(공제 4.8억 < 한도) | 17,810,000 불변 | 불변(순서 뒤집으면 46,560,000이 되어 실패) |
| 다건 | 주택 2 + 상가(각 차익 50억, 30%) | 주택 합 20억, 상가 15억 제한 없음 | 10억 |
| T | 주택 카드 + 부수토지 카드 | 한 주택 한도 공유 |

## 6. PR-15 — 용도변경 2종

### 6.1 주택 → 비주택 (§95⑪⑫, 부칙 §12: **변경 ≥2027-01-01 ∧ 양도 ≥2028-01-01**)

**⑪1호**(양도일 기준 변경 전 주택이 §104⑦ 각 호 주택) → 비주택 기간만. **2호** → 주택 기간 중 거주기간 + 비주택 기간(합산 후 연·개월, 내림). ⑪은 ③(비주택) 보유기간을 바꾼다. ⑫ 비주택 기산일 = 사실상 주거 미사용일(불분명하면 공부상 변경일). 전 2027-01-01 변경분은 **현행 유지 + 확인 필요**(Q-9). 변경 ≥2027-01-01이고 양도 <2028-01-01도 현행.

현재 이 용도변경 입력은 **일반건물 카드에만** 있다(`transfer-tax-api-gb.ts:533-535,637-639`). 그 밖의 건물·상가 카드는 용도변경을 표현하지 못해 적용 대상 아님(확인 필요 — 범위 확장하지 않음).

| 필드 (자산 폼) | 타입 · 기본값 | 조건·검증 |
|---|---|---|
| `gbConversionSurchargeHouseAtTransfer` | `"yes"｜"no"｜null` · `null` | 변경 ≥2027 ∧ 양도 ≥2028이면 필수. **`gbWasMultiHouseAtConversion`(변경 시점) 재사용 금지** — 시점이 다르다. 미답 ⑧·⑫ 차단 |
| `gbHouseResidenceMonths` | `string` · `""` | 2호(`"no"`)일 때 필수(0 명시 가능). 상한 = 취득일~변경일 개월 |
| `gbConversionDate` | 기존 | 라벨·hint를 「사실상 주거용으로 쓰지 않은 날(분명하지 않으면 건축물대장 변경일)」로(`GeneralBuildingConversionSection.tsx:63-86`) |

엔진: `conversionSurchargeHouseAtTransfer?: boolean`, `conversionHouseResidenceMonths?: number`(`general-building.types.ts:347-351`, `transfer.types.ts:1378-1382`). 산식 위치: `transfer-tax-lthd-start.ts:27-68`은 **기산일**만 돌려주므로 ⑪2호(기간 합)는 새 leaf `lthd-conversion-holding.ts`가 「보유 개월」을 내고 `transfer-tax-lthd.ts`가 ③에 넣는다. 세율 보유기간(§104②)은 **바꾸지 않는다**(`resolveLTHDStartDate` 소비처 `transfer-tax-lthd.ts:580`, `-finalize.ts:648`, `-redevelopment.ts:556`를 그대로 둔다).

| 동기화 | 위치 |
|---|---|
| ①②③ | `calc-wizard-asset-gb.ts`(타입·초기값, `gbConversionDate` 옆) · `calc-wizard-asset-factory.ts` · `calc-wizard-asset-migrate*.ts` |
| ⑥⑦ | 사이드바 합계 대상 아님 · 결과 단계·신고서의 보유기간 표기(새 leaf echo) |
| ④⑬ | `transfer-tax-api-gb.ts:533-535,637-639` · `-gb-shares.ts:90` |
| ⑤ | `GeneralBuildingConversionSection.tsx:95-268`(선택지 2문항, 미리보기 `:100-135`는 2028+면 새 leaf로) |
| ⑧ | `transfer-tax-validate-gb.ts:715` |
| ⑫ | `transfer-tax-building-schemas.ts:478-540` · `-building-share-schemas.ts:61-63` · `schema-required-refines-gb.ts:92,226` |
| ⑭ | `general-building-route-actual.ts:72,551-555` · `-route-actual.types.ts:75-77` · `-route-cards.ts:312-316` · `general-building-entry.ts:225-229` · `general-building-valuation.ts:565-569` · `general-building-share-events.ts:66-107` |
| 표시 | `transfer-tax-aggregate-display-echo.ts:366-370`, 판정 메뉴 `judgment-amendment-notices.ts:41` |

### 6.2 비주택 → 주택 혼합공제 종료 (부칙 §11⑤)

`transfer-tax-lthd.ts:322-330`·`redevelopment-lthd.ts:398`·`mixed-use-usage-change.ts:178`·`NonHousingConversionSection.tsx:89` 조건에 `transferDate < 2028-01-01`을 더한다(새 상수 `LTHD_CONVERSION_95_5_END`, `tax-utils.ts:630` 옆). 2028+는 일반 주택 표(②) — 보유는 §95⑩ 문언대로 취득일부터, 거주는 주거사용일 이후(현행 ④ 절단 유지). 비주택 기간을 주택 보유에서 빼는 규정이 신법에 없다(⑬ 위임 → 확인 필요 고지).

**anchor(15)**

| ID | 입력 | 기대 |
|---|---|---|
| L-10 | 20억/5억, 2010-06-01 취득, 변경 2027-01-04, 거주 60개월, 2028-06-01, 2호 | 76개월 → 12% → **526,935,000** (현행 30% → 405,435,000) |
| U-1 | 〃 1호 | 비주택 1년 → 0% → 607,935,000 |
| U-2 | 변경 2026-12-31, 2028-06-01 | 현행 유지(405,435,000 또는 변경 때 다주택이면 607,935,000) + 확인 필요 |
| U-3 | 변경 2027-01-04, 양도 2027-12-31 | 현행 |
| C-1 | 2013-06-01 취득, 주거사용 2020-06-01, 거주 84개월, 20억/5억 | 2027-12-31: 68% → 52,070,000 / 2028-06-01: 62% → **65,750,000** / 2029-06-01: 56% → **79,430,000** |

고지 `usage_conversion`(`amendment-2027-notice.ts:398-409`) 제거, `CURRENT_LAW_REVISION_LEVEL` +1.

## 7. PR-16 — 조특 연동

### 7.1 §97의3 · §97의11④⑤ — 새 입력

기존 감면 행 `rental_97_3`(`transfer-tax-schema-reductions.ts:165-204`)에 추가. 노출: 양도 ≥2028 ∧ `isPrivateConstructionRental !== true`(건설임대는 §97의11 대상 아님) ∧ `rentalHousingType !== "public_support_private"`(§97의11①1호는 종전 장기일반·단기 매입임대 아파트만이라 공공지원은 제외). `rentalHousingType`(`long_term_private`·`public_support_private`)은 매입·건설을 가르지 않는다.

| 필드 | 타입 · 기본값 | 의미 |
|---|---|---|
| `regulatedPurchaseApt97_11` | `"yes"｜"no"｜"unknown"` · 미답 | 「양도일 조정대상지역의 매입임대아파트(§97의11①)인가」 |
| `purchaseAptGrace97_11` | `"yes"｜"no"｜"unknown"` · 미답 | ⑧ 단서(임대의무기간 중·조정지역 신규 지정·정비사업 시행 등) 해당 |

적용: 비아파트(`no`) → 종전(70%). 조정 매입임대아파트 ∧ 단서 `yes` → 종전 + 확인 필요(단서의 적용기간은 대통령령 대기). 그 밖(`no`·`unknown`) → 2028년 **30%**, 2029~ **미적용**(일반 ② 공제), 확인 필요. 미답은 ⑧·⑫ 차단(aptPurchase973 질문과 같은 패턴). `rentalHousingType`만으로 아파트를 가를 수 없다 — 질문 문구가 아파트 여부를 함께 묻는다. 30%는 법문상 「임대기간 중 발생하는 양도소득」에만 걸리고 나머지는 ② 공제율이다(70% 경로의 안분을 그대로 쓴다).

| 동기화 | 위치 |
|---|---|
| ①②③ | `calc-wizard-asset-reduction-rental.ts` · `UnifiedReductionPanel-defaults.ts`(`rental_97_3` 기본값, `:155-161` 부근) · `calc-wizard-asset-migrate-rental-split.ts` |
| ④⑬ | `transfer-tax-api-reductions.ts:317-324` |
| ⑤ | `components/calc/transfer/rental/Rental973InputForm.tsx`(`aptPurchaseAfter0711_973` 질문 `:301-317`과 같은 형태) |
| ⑥⑦ | 사이드바 대상 아님 · 결과 감면 카드·신고서에 30%/미적용 사유 |
| ⑧ | `transfer-tax-validate-rental-97.ts` |
| ⑫ | `transfer-tax-schema-reductions.ts` · `-schema-reduction-refines.ts:173-181`(미답 차단) |
| ⑭ | `transfer-reductions/types.ts` · `rental-97-router.ts:96-125`(`case "rental_97_3"` 매핑 — 여기서 안 넘기면 조용히 70%) · 재개발 경로 `transfer-tax-redevelopment-lthd.ts` |

### 7.2 계산 지점

| 조문 | 위치 | 변경 |
|---|---|---|
| §97의3 70% | `transfer-reductions/rental-97-3.ts:337-425` · `transfer-tax-lthd-rental97.ts` · `-rental97-split.ts` · `transfer-tax-redevelopment-lthd.ts:137` | 비임대분 `rate`는 새 표. 70%는 불변. §97의11 분기 |
| §97의4 추가율 | `transfer-tax-lthd-rental97.ts:117-150` · `-rental97-split.ts:152-153` | ⚠️ **현행 `rate > 0` 게이트**(`:135`, split `:152-153`)는 2029 거주 0(기본 0%)에서 추가율까지 지운다 → 2029+는 **보유 3년 이상**이 게이트(추가율만 적용 + 확인 필요 — 계획 V-16). 비거주자 배제는 2029+(기존 2027-01-01 D-3 안내) |
| §98의2 | `data/lthd-table2-era.ts:71`(`table2HoldingRateAt`) · `transfer-tax-lthd-982-step.ts:144-147` · `-982-split.ts:53` · `mixed-use-unsold982.ts:67,73` · 안내 `unsold-hybrid-p4.ts` | 2028+는 보유+거주(2028)/거주(2029) — 새 함수 `table2Rate982At(date, holdingYears, residenceYears)`. 2027까지 불변 |
| §98의3·5·6 | 전용 코드 없음 | anchor로 자동 연동 확인만 |
| 명칭·신고서·검색 별칭 | 항 번호 §95④→⑩, 결과 라벨(`filing-form-codes.ts`) | 2028+만 |

한도(PR-14)는 특례 공제에도 적용 + 병기(§1.2). `CURRENT_LAW_REVISION_LEVEL` +1. 새 조문 상수(§97의11④⑤)는 `additions-transfer-amendment-2027.ts`에 `announced`(`announcedMst` 292831)로 등록(PR-16b에서 `enforced`).

**anchor(16)** — 차익 5억(과세표준 = 차익×(1−율)−250만)

| ID | 입력 | 2028 | 2029 |
|---|---|---:|---:|
| L-9 | §98의2, 보유 10년↑·거주 0 | 20% → **133,060,000** (현행 표2 40%면 93,110,000) | 0% → **173,060,000** |
| X-6 | §97의3 민간건설임대 100% | 70% → 36,185,000 | 36,185,000 |
| X-6a | 조정 매입임대아파트(단서 아님), 거주 0 | 30% → **113,060,000** | 미적용 → **173,060,000** |
| X-7 | §97의4 10%, 거주 0·보유 12 | 12+10=22% → **129,060,000** | 10% → **153,060,000** |
| X-8 | §98의3·5·6, 조정지역 2주택, 보유 18·거주 0 | 표1 15% | 0% |
| V5 | §97의3 100% 임대, 차익 50억 | 1,282,935,000 (병기 607,935,000) | — |

## 8. 공통 — 14개 동기화 점검 요약

| PR | 새 필드 | ⑨⑩ enum | ⑫⑬⑭ 필수 확인 |
|---|---|---|---|
| 11a | 없음 | — | — |
| 11 | 없음(결과 echo 3개) | — | 결과 타입만 |
| 12 | `noResidenceDeclared` | 없음 | 컴패니언 `residencePeriodMonths` 실림 |
| 13 | 없음 | — | — |
| 14 | `annualLongResidenceDeductionUsed` | 없음 | 모든 라우트 매핑 |
| 15 | `gbConversionSurchargeHouseAtTransfer`·`gbHouseResidenceMonths` | 없음 | 지분·다건 경로 |
| 16 | `regulatedPurchaseApt97_11`·`purchaseAptGrace97_11` | 감면 discriminatedUnion 객체 ⑫ | 재개발·다건 감면 전달 |

모든 PR: anchor 먼저 작성해 실패 확인 → 구현, `tsc` 0, 시행일 전날·당일 고정, 2027까지 결과 불변, 브라우저 요청 본문 확인. E2E는 2028 비1세대 거주 입력·한도 표시 각 1건 + 2026 대조군(계획 §7).

## 9. PR 순서와 충돌

```
[PR-9 안정 식별자] → [PR-10 비사업용] → 11a → 11 → 12 → 13 → 14 → 16
                                              └→ 15 (12 뒤, 13·14와 순차 권장)
```
- 11a는 PR-10이 건드린 `mixed-use-totals.ts:81` 뒤에 와야 한다(gap-fix §1 「동시에 열지 않는다」).
- 14는 13(경로별 주택 묶음 키) 뒤. 16은 11(새 표)·14(한도) 뒤. 13·15는 14 앞.
- **PR-9를 건너뛰면** PR-11이 `lthdTable` 명시 echo를 직접 낸다(§2.3) — 이 경우 라벨 결합은 남는다.
- PR-11만 머지된 상태에서는 함께 양도 카드가 거주 0, 겸용·재개발이 종전 율이다. 2028+ 양도일만 영향이나 **12·13까지 고지 유지**, 세 PR은 2027.12.31. 전 머지.

| 같이 고치는 파일 | PR |
|---|---|
| `transfer-tax-lthd.ts`(691)·`-lthd-steps.ts` | 11a·11·13·15 |
| `mixed-use-helpers.ts`(698)·`mixed-use-totals.ts` | 11a·13 |
| `redevelopment-lthd.ts`(755)·`-table2.ts` | 11a·13·15 |
| `data/amendment-2027-notice.ts`(+ `CURRENT_LAW_REVISION_LEVEL`) | 11·13·14·15·16 — 번호 충돌: 머지 직전 master 값+1 |
| `schema-reductions.ts`·`rental97*` | 16 단독 |
| `calc-wizard-store.ts`·`schema-base-shape.ts` | 12·14 |

## 10. 남은 결정

| ID | 질문 | 권장 | 갈리는 값 | 막는 PR |
|---|---|---|---|---|
| D-1 | §95⑤ 한도를 조특법 특례 공제에도 적용하나(§1.2) | 적용 + 미적용 병기 + 확인 필요 | 1,282,935,000 / 607,935,000 | 14·16 |
| D-2 | 토지만 출자한 원조합원 완공주택의 2028+ 공제(§95⑤ 유추 소멸) | max(③ 토지 전체 보유, ② 준공 후) + 확인 필요 | 사례별 | 13 |

D-1·D-2 없이 11a·11·12·15는 착수할 수 있다.

## 11. 확인 필요 (설계에 영향 없음, 착수 시 고지)

- 12억 안분과 한도 순서(영 §160 미개정 — Q-3 확정으로 진행) · 연간 한도의 자산 간 순서 · 공유 지분 한도 산정(분할 양도 비율 방법 시행령 대기)
- §98의2의 2028 표2 합산 · §97의4 2029 추가율 단독 적용 · 입주권에 2호 한도 없음(문언 해석) · 재개발 청산금 거주 귀속(영 §166⑤)
- 기본통칙 95-0…1의 2028 존치 · 건물 타인 소유 토지(Q-8) 같은 세대 적용 · 주택 아닌 건물 출자 입주권 표현 불가
- 일반건물 외 카드의 주택→비주택 표현 · 판정 메뉴→계산기 거주 인계 · 겸용 용도변경 부분의 자산 분류
- 부칙 §11⑤(「시행일 전에 … 변경하여 양도한」)는 **양도일**이 2027.12.31. 이전인 분으로 읽었다(계획 §3.1, §12의 「변경한 후 … 시행일 이후 양도」 문형과 대비). 「용도변경만 시행일 전이면 종전」으로 읽을 여지가 있는지는 해석례 미조회 — C-1의 2028년이 갈린다
- 하지 않은 것: 엔진 probe·테스트 실행(이 문서는 설계 전용). 〔손계산〕 값은 누진세율표로 계산했으며 구현 시 anchor로 먼저 실패를 확인한다.
