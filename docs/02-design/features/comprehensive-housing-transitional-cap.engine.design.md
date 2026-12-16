# 종합부동산세 — 주택 세부담상한제 폐지 경과조치 (엔진 설계)

> 범위: 엔진·타입·Zod(⑫)·Route(⑭)·상수. 클라이언트(①~⑧·UI)는 UI 시니어 몫. 작성 2026-12-16.

## 1. 법령 근거 (KoreanLaw 원문 실독 2026-12-16)

| 조문 | 요지 |
|---|---|
| 지방세법 §122 단서 (법률 제19230호, 2024.1.1. 시행) | 「다만, 주택의 경우에는 적용하지 아니한다.」 — 주택 세부담상한 폐지 |
| 지방세법 법률 제19230호 부칙 제15조 | §122 개정 시행 전(2024.1.1. 전)에 주택 재산세가 과세된 주택은 2028.12.31.까지 종전 규정 |
| 종합부동산세법 시행령 부칙 제35352호(2025.2.28.) 제6조① | 2024.1.1. 전 과세된 과세표준합산주택의 영 §5①1호 재산세액(해당연도)은 2028.12.31.까지 지방세법 §110③·종전 §122를 적용해 산출 |
| 같은 부칙 제6조② | 같은 주택의 영 §5②1·2호 직전 상당액은 §110③·종전 §122 적용을 **제외**하고 산출 (= 기존 엔진의 직전 표준세율 재계산, 변경 없음) |
| 종합부동산세법 §9③ | 공제 재산세 ⓐ = 주택분 재산세로 부과된 세액 (§122 상한 적용 시 그 상한 적용 세액) |
| 지방세법 시행령 §118 2호 가목 | 직전 상당액 = 직전 법령·과표 산출세액. 다만 직전 연도 실제 과세된 세액이 있으면 그 세액 |
| 종전 §122(2023.7.10. 시행본) | 본문 「100분의 150」. 단서 「주택[법인(국세기본법 §13에 따라 법인으로 보는 단체 포함) 소유의 주택은 제외한다]」은 공시가격 3억 이하 105% · 3~6억 110% · 6억 초과 130% — **법인 소유 주택은 단서가 아니라 본문 150%** |

효과: 경과조치 대상 주택의 ⓐ가 줄어 ① §9③ 재산세 공제가 줄고 ② §10 상한(150%)의 재산세 항이 줄어 헤드룸이 커진다.
(둘 다 `aValue = totalPropertyTaxAmount` 한 값으로 흐른다 — `comprehensive-tax.ts` Step 6·8.)

## 2. 결정

- 입력: `ComprehensiveProperty.previousYearHousingBaseTax?` — 직전 연도 고지서 주택 재산세 본세(감면·지분 반영 후). 재산세 계산기 `previousYearHousingBaseTax`와 같은 의미(§118 2호 가목 단서).
- 게이트: 귀속연도 ∈ [`HOUSING_TAX_CAP_ABOLISHED_YEAR` 2024, `HOUSING_TAX_CAP_EXPIRY_YEAR` 2028] ∧ `propertyTaxAmount`(고지서 직접입력) 없음 ∧ 법인은 제외하지 않는다(§9② 전 유형).
  - 값 `> 0` → ⓐ = min(당해 표준세율 재산세에 감면·지분을 먼저 곱한 값, floor(직전 본세 × 상한율)). 상한율: 개인 = `resolveHousingCapRate(당해 공시)` 재사용(`property-tax-housing-cap.ts`, 단방향 의존), **법인 소유 주택 = 150%**(`PROPERTY_CONST.HOUSING_TAX_CAP_PCT_CORPORATE`). 법인 §9②3호(corporate_special)도 §10 세부담상한만 배제될 뿐 ⓐ(§9③)는 지방세법 §122 적용 세액이라 같은 경과조치를 받는다. 정정 이력: 초판은 corporate_special을 제외하고 일반 법인에 105/110/130을 적용했으나 종전 §122 단서 문언과 달라 정정.
  - `0` → 「직전 과세 없음(신축 등)」 미적용, 경고 없음.
  - 빈칸 → 미적용 + 경고 1건(「확인 필요」, 빈칸 과세 주택 수). 합산배제 주택은 세지 않는다.
- 곱셈 순서: 직전 본세는 감면·지분 후 고지액이므로 당해 값도 `applyEffectiveFactor` 후 비교한다. 기존 트랙 B(`min` 후 후곱)와 다르다 — 이 경로는 별도 후처리다.
- 후처리 위치: `comprehensive-property-tax-lines.ts`의 자동 산출 5분기(단일·다가구·직전공시 결합) 공통 끝. 다가구 결합 분기도 같은 게이트.
- `getHousingTaxCapPct`는 건드리지 않는다 — 2024+ null 유지(G-5 집계 Min이 ≥2024로 확장돼 고지서 직접입력 ⓐ를 다시 깎는 문제 방지, `AUTO-C2` 유지).
- Q1 잔여 위험(사용자 결정 (a)): 2024년에 처음 과세된 신축은 2025 귀속 이후 직전 본세가 존재해도 대상이 아니다. 입력 안내문·경고로 완화(「2024.1.1. 전 과세 주택만 입력」, 신축은 0원 입력).
- 법령 상수: `COMPREHENSIVE.TAX_CAP_HOUSING_TRANSITIONAL` = "종합부동산세법 시행령 대통령령 제35352호 부칙 제6조" (기존 `UNVERIFIABLE_LAW_NAMES["종합부동산세법 시행령 대통령령"]` 키 형식에 맞춤 — 부칙은 조문 API 대상 아님, 사유 문구는 `coverage.ts`).

## 3. echo (UI가 재계산하지 않도록)

`properties[i].housingTransitionalCap?` (적용 시에만): `{ applied: true, previousYearBaseTax, capRate(개인 1.05|1.10|1.30 · 법인 1.5), capLimit, calculatedTax(상한 전, 감면·지분 후), determinedTax(=ⓐ), legalBasis }`.
`housingTaxCapDetail.imposedTax`는 경과조치 적용 후 ⓐ로 갱신(주택별 echo와 일치). `propertyTax`·`totalPropertyTax`·공제·결정세액은 모두 적용 후 값.

## 4. anchor (probe 실측 2026-12-16 — 직전 본세 = 직전연도 표준세율 재산세로 가정, 화면 경로 priorAssessedValue+previousYearAuto)

| 시나리오 (2025 귀속) | 직전 본세 | 빈칸(현행) | 입력 후 | 증감 |
|---|---|---|---|---|
| 비1주택 단일 16억(직전 12억) | 2,250,000 | 867,000 | 1,152,000 | +285,000 |
| 비1주택 단일 20억(직전 15억) | 2,970,000 | 1,869,000 | 2,178,000 | +309,000 |
| 1세대1주택 16억(직전 12억) | 1,530,000 | 45,000 | 163,623 | +118,623 |
| 2주택 14+11억(직전 10+8억) | 1,770,000 / 1,290,000 | 3,007,902 | 3,769,902 | +762,000 |
| 3주택 11×3억(직전 8×3억) | 1,290,000 ×3 | 7,230,789 | 8,229,789 | +999,000 |

호출자 시나리오 세부: ⓐ 3,210,000 → 2,925,000, 공제 1,008,000 → 918,505. 증가율이 작아 상한이 안 걸리면(+8%) 결정세액 불변.
테스트: `__tests__/tax-engine/comprehensive-housing-transitional-cap.test.ts`.

## 5. 14개 동기화 지점 (엔진 쪽)

| 지점 | 상태 |
|---|---|
| ⑫ Zod 입력 객체 | 완료 (`comprehensive-input.ts` `previousYearHousingBaseTax` 정수·0 이상·optional) |
| ⑭ Route 엔진 input 매핑 | 완료 (`route.ts` pass-through) |
| 엔진 input·result 타입 | 완료 (`comprehensive.types.ts`) |
| ①②③ 폼·initial·normalize / ④⑬ API 변환·body / ⑤ 위젯 / ⑥ 사이드바 / ⑦ 결과 카드 / ⑧ validate / error-format 라벨 | UI 시니어 |
| ⑨⑩⑪ | 해당 없음 |

## 6. 파일

- 추출(동작 불변): `comprehensive-property-tax-lines.ts` (주택별 재산세 루프). `comprehensive-tax.ts` 794 → 653줄.
- 기능: 위 파일 후처리 + 경고, 타입, Zod, route, legal-codes, coverage.

## 7. 법인 소유 주택 anchor (정정, probe 실측 — 2025 귀속, 단일 16억, 당해 표준 3,210,000)

| 직전 본세 | 개인(130%) 상한 → ⓐ | 법인(150%) 상한 → ⓐ |
|---|---|---|
| 2,250,000 | 2,925,000 → 2,925,000 | 3,375,000 → 3,210,000(상한 미충족) |
| 1,800,000 | 2,340,000 → 2,340,000 | 2,700,000 → 2,700,000 |

법인 일반(§9②1·2호 `corporate_general`)·§9②3호(`corporate_special`) 동일. 빈칸 경고는 법인이면 「법인 소유 주택은 직전 연도 재산세액 상당액의 150%」 문구.

## 8. ≤2023 기존 경로(주택별 §122)의 법인 — 수정 완료 (2026-12-16)

`buildHousingPropertyTaxWithCap`(`comprehensive-housing-tax-cap.ts`)가 법인 구분 없이 `getHousingTaxCapPct`(105/110/130)를 써서, 2022 귀속 법인(공공주택사업자) 단일 16억·직전 공시 5억이 개인과 같은 `capPct` 130·`capAmount` 741,000이 나오던 것을 수정했다. 종전 §122 문언대로 법인 소유 주택은 단서 제외 → 본문 150%(855,000).

**연도별 시행본 실독(KoreanLaw `get_law_text` efYd)**

| 귀속(과세기준일) | 적용 시행본 | 법인 괄호 | 법인 상한율 |
|---|---|---|---|
| 2021 (2021.6.1.) | 2021.6.1. 시행(제17473호) — 개정 2011.12.31, 2016.12.27 | 없음 | 개인과 동일 105/110/130 |
| 2022 (2022.6.1.) | 2022.1.1. 시행(제18655호, 2021.12.28. 공포) — 「주택[법인(…) 소유의 주택은 제외한다]」 신설 | 있음 | 150 |
| 2023 (2023.6.1.) | 2023.3.14. 시행(제19230호) — 괄호 유지 | 있음 | 150 |

제18655호 부칙 제2조: 「이 법 시행 이후 납세의무가 성립하는 경우부터 적용」 → 과세기준일 2022.6.1.부터. 그래서 연도 게이트 `PROPERTY_CONST.HOUSING_TAX_CAP_CORPORATE_FIRST_YEAR = 2022`(2021 귀속 법인은 개인과 같은 구간별). 2024+는 폐지(null) 후 경과조치 경로(§2) 소관.

**구현**: `getHousingTaxCapPct(year, 공시, isCorporate = false)` — 법인이면 2022~2023 귀속 150. `buildHousingPropertyTaxWithCap(…, rates, isCorporate = false)` — 호출부(`comprehensive-property-tax-lines.ts` 다가구 결합·단일 2곳)가 §9② 전 유형의 `isCorporate`를 전달. 법인 판별은 경과조치 경로(§2)와 동일 술어. 직접입력(`propertyTaxAmount`)은 상한 경로를 타지 않아 불변. 집계 G-5 Min(`comprehensive-tax.ts`)은 법인이면 `previousYearEquivalent`가 없어 해당 없음(미변경).

**anchor**(probe 실측, 단일 16억·직전 5억, 직전 표준 570,000·당해 표준 3,210,000): 2022·2023 법인 150% → 상한 855,000(개인 741,000) / 2021 법인 130% 741,000. 공시 2억·직전 1억: 개인 105% 63,000 vs 법인 150% 90,000 / 4억·직전 3억: 110% 297,000 vs 150% 405,000. `__tests__/tax-engine/comprehensive-housing-cap-corporate-pre2024.test.ts`.

**화면**: 결과 카드는 `capPct` echo(`HousingPayableTaxCalcCard.tsx` `cap.capPct`)를 읽어 별도 수정 없음. 직전 공시 칸 hint(`PropertyCardEditor.tsx` `priorCapHint`)는 「105/110/130」을 말하지 않아 수정 없음.
