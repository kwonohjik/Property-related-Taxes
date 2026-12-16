# 종합부동산세 — 주택 세부담상한 경과조치 (UI·클라이언트 설계)

> 엔진 설계: [comprehensive-housing-transitional-cap.engine.design.md](comprehensive-housing-transitional-cap.engine.design.md). 작성 2026-12-16.

## 1. 결정과 근거

| 결정 | 근거 |
|---|---|
| 토글 없음 — 주택 편집 창에 「직전 연도 재산세 (본세)」 칸만 둔다 (Q1 (a)) | 엔진 게이트가 capMode와 무관하고, 빈칸은 엔진 경고가 모든 2024~2028 일반 계산에 뜨므로 어느 모드에서든 입력 가능해야 한다 |
| 빈칸은 막지 않는다 (⑧) | 신축·직전 무과세·직접입력 사용자가 있다. 빈칸 = 엔진이 미적용 + 경고(확인 필요) |
| 0원 입력 가능 = 「직전 과세 없음」 | 엔진 계약: 0 = 미적용·경고 없음. 화면은 빈칸→0 변환을 하지 않는다(문자열 `""` ≠ `"0"`) |
| 노출 술어 = 귀속 2024~2028 ∧ 재산세 부과세액(직접입력) 없음 — **법인(§9② 전 유형, §9②3호 포함)도 대상** | 엔진 게이트와 같다. 종전 지방세법 §122 단서가 「주택[법인 소유의 주택은 제외한다]」이라 법인 주택은 단서(105/110/130)가 아니라 본문 150%를 받는다(엔진 f09a98f2d). 연도는 `PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR`·`HOUSING_TAX_CAP_EXPIRY_YEAR` 재사용(하드코딩 금지) |
| 상한율·상한액은 화면이 재계산하지 않고 `housingTransitionalCap` echo를 읽는다 | 이중 진실 차단. 이력 저장분에는 echo가 없으므로 optional 가드 |
| 직전 공시 칸은 §10 직전 상당액용임을 흐리지 않는다 | 입력 의미 불변. 2024+ hint에서 「재산세 세부담 상한 계산용」만 제거 |

## 2. 14지점

| 지점 | 변경 |
|---|---|
| ① 폼 상태 | `comprehensive-wizard-store.ts` `PropertyEntry.previousYearHousingBaseTax: string` |
| ② initial | `makeProperty` `""` |
| ③ normalize | `normalizeComprehensiveFormData`(persist rehydrate·이력 재개 공용 leaf) `?? ""`. persist 버전·`calc-wizard-migration.ts` 변경 불필요(이 스토어는 zustand `version` 없이 normalize leaf로 보정) |
| ④ API 변환 | 새 leaf `lib/calc/comprehensive-housing-transitional-cap.ts` `previousYearHousingBaseTaxApiValue` — 술어(연도·직접입력) 불성립·빈칸 = 미전송, 값(0 포함) = number. 법인 여부 인자 없음. `comprehensive-api.ts`는 호출 1줄 |
| ⑤ 위젯 | `PropertyCardEditor.tsx` ③ 「면적·지역·재산세」 섹션의 직접입력 칸 바로 아래 `CurrencyInput` + hint. `page.tsx`에 amber `ToneCard` 안내(법인 §9②3호의 violet 「§10 상한 미적용」 안내와 별개라 그 분기 밖에 둔다), `Step1Basic` 연도 요약 한 줄. 개인/법인 문구는 기존 `taxpayerType !== "individual"` 판정으로 분기(개인: 3억·6억 구간 105/110/130, 법인: `PROPERTY_CONST.HOUSING_TAX_CAP_PCT_CORPORATE` 150%) |
| ⑥ 사이드바 | 종부세 마법사에 합계 사이드바 없음(`app/calc/comprehensive-tax`·store grep 0건) |
| ⑦ 결과 | `TransitionalCapRows.tsx`(신규) — ②ⓐ 주택별 「직전연도 재산세(고지서 본세) → 세부담 상한액 = 본세 × 상한율 → 부과된 재산세액 [= … 중 작은 금액]」. 1주택은 합계 행 중복 생략 |
| ⑧ validate | 같은 leaf `validateHousingTransitionalCap` — 값이 있으면 0 이상 정수만. `page.tsx` 2단계 다음 + 최종 계산 직전 체인(과세연도 사후 변경 방어)에 연결. 기존 `validatePriorAssessedValue`도 최종 체인에 추가 |
| ⑨⑩⑪ | 해당 없음 |
| ⑫ Zod · ⑭ Route | 엔진 쪽 완료 |
| ⑬ body spread | 주택별 객체 안(`properties`가 body에 통째로 실림) — ④와 같은 편집 |
| 부수 | `comprehensive-error-format.ts` 필드 라벨 |

## 3. 안내 문구 정리

| 위치 | 처리 |
|---|---|
| `PropertyCardEditor` 직전 공시 hint | ≤2023: 종부세 상한·재산세 상한 / 2024+: 종부세 상한(150%)의 직전연도 상당액 계산용 |
| `Step1Basic` 연도 요약 | 2024~2028: 「2024.1.1. 전 과세 주택은 2028.12.31.까지 재산세에 종전 지방세법 §122 세부담상한 적용」 |
| `page.tsx` 안내 카드 | 2024~2028: 개인은 구간별 상한율, 법인은 「법인 소유 주택은 직전 연도 재산세액 상당액의 150%(종전 제122조 본문)」. 숫자는 `PROPERTY_CONST` |
| `PropertyCardEditor` 새 칸 hint | 법인이면 「— 법인 소유 주택은 직전 연도 재산세의 150%」 덧붙임 |

## 4. 알려진 한계

- 결과 카드의 직접입력 분기(`hasManualPropertyTax`)는 주택 일부만 직접입력한 혼재를 합계 한 줄로 그린다(기존 동작) — 혼재 주택의 경과조치 행은 그 분기에서 보이지 않는다.
- (정정) 법인 처리는 확정됐다 — 종전 §122 단서가 법인 소유 주택을 제외하므로 법인은 본문 150%로 같은 칸을 쓴다. 남은 미확인: ≤2023 귀속 주택별 경로(트랙 B, 직전 공시 입력)의 법인 처리는 엔진 설계 §8에서 사실 확인만 했다.
