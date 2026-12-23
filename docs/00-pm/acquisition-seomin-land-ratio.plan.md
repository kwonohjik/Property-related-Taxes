# 취득세 농어촌특별세 「서민주택」 판정 — 부수토지 배율·다가구 가구당 면적·부분 과세 (계획서)

- 브랜치·워크트리: `fix/seomin-land-ratio` · `/Users/malugeum/workspace/wt-seomin-ratio`
- 상태: **Plan(엔진 설계 + UI 설계 통합)** · 코드 수정 없음 · tsc·vitest·브라우저 확인 미수행(설계 단계)
- 작성일: 2026-12-23
- 표기: 「확인 필요」 = 이 문서 작성 시점에 실독·실측하지 못한 것. 그 밖의 file:line·법령 문언은 이 워크트리(`cf639cfa6`)와 KoreanLaw 조회로 확인한 값이다.

---

## 1. 배경·법령

### 1.1 법령 본문 (KoreanLaw 실독 2026-12-23)

**농어촌특별세법 시행령 §4⑤** (현행 시행 2026.1.2.)

> 법 제4조제9호 및 제11호에서 "대통령령으로 정하는 서민주택"이란 「주택법」 제2조제6호에 따른 국민주택 규모(「건축법 시행령」 별표 1 제1호다목에 따른 다가구주택의 경우에는 가구당 전용면적을 기준으로 한다) 이하의 주거용 건물과 이에 부수되는 토지(…)로서 주택바닥면적(아파트ㆍ연립주택 등 공동주택의 경우에는 1세대가 독립하여 구분ㆍ사용할 수 있도록 구획된 부분의 바닥면적을 말한다)에 다음 표의 용도지역별 적용배율을 곱하여 산정한 면적 이내의 토지를 말한다.

배율 표는 다음과 같다. 도시지역은 전용주거 5배, 상업·준주거 3배, 일반주거·공업 4배, 녹지 7배, 미계획 4배이다. 도시지역 외의 용도지역은 7배이다.

- 이 정의는 법 §4 **11호**(6호분 농특세 비과세)와 **9호**(서민주택 취득세 감면분 비과세)가 같이 쓴다.
- **2022.12.31. 이전 취득은 ④**이다. ③(증권시장)은 「신설 2022.2.15」이고 2023.1.1. 시행본(영 제32431호)부터 들어가 뒤 항이 하나씩 밀렸다. 같은 이동이 `lib/tax-engine/acquisition-rural-decree-era.ts:1-13`의 주석에 있고, manifest `additions-local-business.ts:100-118`가 과거 시행본 실독 근거를 남겼다. 엔진 설계 단계에서 efYd 20221231로 ④ 본문을 실독했다(엔진 설계 보고). 이 계획서 작성 중에는 다시 조회하지 않았다.

**주택법 시행규칙 §2** (주거전용면적 산정, 현행 시행 2026.8.4.)

> 1. 단독주택의 경우: 그 바닥면적(…)에서 지하실(거실로 사용되는 면적은 제외한다), 본 건축물과 분리된 창고ㆍ차고 및 화장실의 면적을 제외한 면적. 다만, 그 주택이 「건축법 시행령」 별표 1 제1호다목의 다가구주택에 해당하는 경우 그 바닥면적에서 본 건축물의 지상층에 있는 부분으로서 복도, 계단, 현관 등 2세대 이상이 공동으로 사용하는 부분의 면적도 제외한다.
> 2. 공동주택의 경우: 외벽의 내부선을 기준으로 산정한 면적. (공용면적 제외)

### 1.2 현행 결함 (코드 실독)

| # | 결함 | 위치 |
|---|---|---|
| 1 | 서민주택 판정이 면적만 본다. 부수토지 배율을 보지 않는다. 배율을 넘는 토지가 있어도 6호·감면분 농특세가 0이다(과소). | `lib/tax-engine/acquisition-tax-rate.ts:401-410` `isNationalHousingScale` |
| 2 | 면적 라벨이 「전용면적 (㎡) — 단독주택은 연면적」이다. 다가구 사용자가 총 연면적을 넣으면 85㎡를 넘어 6호 전액이 과세된다(과다). placeholder 「85㎡ 이하이면 농특세 면제」도 배율 조건과 어긋난다. | `components/calc/acquisition/Step1.tsx:77`·`:81` |
| 3 | 다가구에서 일부 가구만 85㎡를 넘는 경우 그 부분만 과세하는 계산을 엔진이 표현하지 못한다. 조심2008지0037에서는 처분청이 85㎡ 초과 가구분 과세표준을 건축물 면적으로 안분해 6호와 감면분 둘 다 과세했고, 청구는 기각됐다. | 엔진 입력에 해당 축 없음 |

### 1.3 판정 호출처 (전수 · grep `isNationalHousingScale|resolveNationalHousingScaleArea`)

| 호출처 | file:line | 용도 |
|---|---|---|
| 6호 계산 | `acquisition-tax-rate.ts:463` `calcRuralSpecialTax` | §4 11호 |
| 통합 부가세 | `acquisition-tax-rate.ts:602-640` `calcTaxWithAdditional` | 위를 부르고 `ruralSpecialTaxBase`(전부 과세 R)를 같이 돌려준다 |
| 본세 경로 | `acquisition-tax.ts:571-579` | `scaleArea = resolveNationalHousingScaleArea(input)` 뒤 `calcTaxWithAdditional` |
| 초과액 재계산 | `acquisition-tax.ts:613-616` `recalcOnExcess` | §73 대체취득·§29① 국가유공자·§92 천재지변·§80 공장 이전 초과액 경로가 같이 씀(`acquisition-reduction-select.ts:293·315·476·485·510·549·557`) |
| 부담부증여 | `acquisition-tax-burdened.ts:295`(유상)·`:311`(무상) | `input.areaSqm`을 그대로 넘긴다 |
| 간주취득 버킷 | `acquisition-deemed-bucket-tax.ts:81` | 간주취득은 Step1 면적 칸이 없어(`Step1.tsx:50-69`에서 먼저 return) 항상 과세. **변경 없음** |
| 감면분 9호 | `acquisition-reduction-surtax.ts:178` | 목록에 없는 감면 종류(생애최초·출산양육·전세사기·인구감소 등)만 이 분기로 온다 |
| 6호 감면(R 재감면) | `acquisition-reduction-surtax.ts:182-217` | 4개 블록(생애최초/감면율형/정액형/25%형) |
| 감면 후보 입력 | `acquisition-reduction-select.ts:565`·`:664`, `acquisition-reduction-stack.ts:145` | `areaSqm: resolveNationalHousingScaleArea(...)` |
| 재개발 9호 | `acquisition-urban-redev-common.ts:69` `seominScale` → `acquisition-urban-redev-era.ts:112` | 2024.2.29.+ 종전 §74① 좁은 분기 |

---

## 2. 사용자 확정 결정 (재론 금지)

- **(A) 문구·고지 수정**: Step1 라벨을 「주거전용면적 — 다가구주택은 가구당 전용면적, 단독주택은 지하실·분리된 창고·차고 제외」 취지로 바꾼다. 면적만 말하는 근거·고지 문구에는 배율 조건을 더한다.
- **(C) 함께 진행**:
  - **주택 유형 칸 신설**: 「공동주택(아파트·연립·다세대) / 단독주택 / 다가구주택」. **미선택이면 입력을 막는다**(기본값 없음).
  - **공동주택을 고르면 배율 칸은 안 보인다.** 대지권이라 현행처럼 전부 서민주택으로 본다.
  - 단독·다가구는 「부수토지가 주택바닥면적 × 용도지역 배율 이내 / 초과」를 묻고, 미선택이면 막는다. 다가구는 「국민주택규모 초과 가구 있음」도 같은 방식으로 받는다.
  - 「초과」(또는 초과 가구 있음)이면 **서민주택이 아닌 부분의 과세표준을 사용자가 직접 입력**한다(필수). 엔진은 그 금액에만 6호 농특세를 매긴다. 엔진은 면적·가액으로 나누지 않는다.
  - **감면분 농특세(§4 9호) 부분 과세 = 감면액 × (서민주택 아닌 부분 과세표준 ÷ 전체 과세표준) × 20%**. 화면·결과에 「나누는 방법은 법령에 없음 — 확인 필요」를 표시한다. 6호분 감면(R 재감면)도 같은 비율 원칙과 모순 없게 한다.
- 배율 초과·초과 가구의 효과는 「그 부분만 과세」이다. 근거는 문언과 조심2008지0037·2013지0928 유추이며, 정면 해석례가 없어 「확인 필요」로 표기한다.

---

## 3. 설계 결정 — 엔진·UI 설계 충돌 정리 (코드 재독 근거)

| 쟁점 | 엔진 설계안 | UI 설계안 | **채택** | 근거 |
|---|---|---|---|---|
| 다가구 면적 의미 | 가장 큰 가구 + 면적 무시하고 「초과 가구 있음」 질문 | **안 P**: 가장 큰 가구. 한도 이하면 질문 없음, 한도 초과면 「한도 이하 가구 있음/없음」 질문 | **안 P** (Q1) | 안 P에서는 `all` 판정이 언제나 `isNationalHousingScale(면적)=true`의 부분집합이다(단독·다가구가 배율 초과면 `partial`로 좁힐 뿐). 그래서 면적을 읽는 다른 9개 판정과 의미가 어긋나지 않는다. 엔진안은 「면적 200㎡ 다가구」가 6호에서는 `all`인데 재개발 9호(`urban-redev-common.ts:69`)·생애최초 소형 등 면적 판정에서는 초과로 갈려, 한 계산 안에서 판정이 다르게 나온다(AF-22 주석 `acquisition-tax-rate.ts:399`가 막으려는 상황). 「초과 가구 있음」 정보는 「가장 큰 가구 > 한도」와 같은 뜻이라 사용자 결정의 정보를 그대로 받는다 |
| 카드 위치 | Step1(면적 카드 아래) | Step5 읍·면 토글 바로 뒤 | **Step5** `Step5.tsx:248-257` 뒤 | 한도(85/100㎡)를 정하는 `isRuralRegion`이 Step5에 있다(`Step5.tsx:249-256`). 「계산 로직 순서 = UI 표시 순서」 규칙에 따라 한도 → 유형 → 배율 → 부분 과세 순서가 된다. Step1은 라벨만 고친다 |
| 열거 값 | `collective\|detached\|multi_family` | `apartment\|detached\|multi_unit` | **`collective\|single_family\|multi_household`** | 저장소에 이미 주택 세부 유형 어휘 `single_family`·`multi_household`가 있다(`lib/validators/acquisition-input.ts:206` `houseTypeSchema`). `apartment`는 연립·다세대를 담지 못하고 `rentalUnitKind`(`acquisition-input.ts:425`)와 겹친다 |
| 필드 접두사 | `seomin*` | `natHouse*` | **`natHousing*`** (엔진·폼 같은 이름) | `seomin*`은 지특법 §33② 서민주택 감면 칸(`form-state.ts:361-369` `seominHousehold` 등)과 혼동된다. 법령상 「서민주택」이라는 같은 말이지만 다른 제도다. `ruralHousing*`은 §16이 쓴다. 엔진·폼 이름을 맞추면 ④가 1:1 대응한다 |
| 부담부증여 금액 칸 | 전체 + 유상분 몫 | 유상분 + 무상분 2칸 | **폼은 유상분·무상분 2칸, 엔진은 전체 + 유상분** | 화면은 각 분의 과세표준과 직접 대조할 수 있는 2칸이 알기 쉽다. 엔진은 9호 비율에 전체가 필요하다. ④가 합계를 만든다. 이것은 덧셈이지 안분이 아니다 |
| 결과 echo 이름 | `seominScope` | `nationalHousingDetail` | **`natHousingScope`** | 접두사 통일 |
| normalize 이상값 | 저장 문자열 보존 | 이상값은 `""` | **저장 문자열 보존(RA-3 선례)** | `normalize.ts:262`(민간임대)·`:383-385`(`seominHousehold`) 선례. ⑧이 enum 소속 여부로 검사하므로(`isNatHousingKind`) 이상값은 미선택과 같이 막힌다 |
| 직접 API 미전송 | legacy + 고지, Zod는 모순 조합만 400 | 전부 optional, 400 없음 | **legacy + 고지. Zod는 「유형을 보냈는데 필수 하위 답이 빠진/모순인」 조합만 400** (Q9) | 선례: `acquisition-input.ts:609-689` superRefine은 「요건이 켜진 조합」만 400이다(출산일·소형주택·수도권 여부). 유형을 보내지 않은 기존 호출자는 막지 않는다. UI ④는 숨은 칸을 싣지 않으므로 이 400은 UI 경로에서 생기지 않는다 |
| `additionalTaxDetail.isRuralExemption` | — | 부분 과세면 숨기거나 문구 변경 | **변경 없음** | 엔진 어디에서도 이 값을 설정하지 않는다(grep: 타입 `acquisition.types.ts:840`과 화면 `AcquisitionTaxResultView.tsx:150` 2곳뿐). 화면 줄이 렌더되지 않는 죽은 필드다. 언급만 하고 건드리지 않는다 |

---

## 4. 케이스 매트릭스

기호: 한도 = 85㎡(읍·면 토글 on이면 100㎡), 면적 = Step1 `areaSqm`(§16 증축은 `resolveNationalHousingScaleArea`가 만든 증축 후 연면적), 비서민 = 서민주택이 아닌 부분 과세표준(직접 입력).

### 4.1 판정표 (`resolveNatHousingScope`)

| # | 유형 | 면적 | 토지 포함 원인? | 배율 답 | 한도 이하 가구 답 | scope | 6호 | 감면분 9호 |
|---|---|---|---|---|---|---|---|---|
| S1 | 미전송(API) | ≤한도 | - | - | - | `legacy` | 0(현행) | 비과세(현행) + 고지 「주택 유형 미입력 — 면적만으로 서민주택 판정(확인 필요)」 |
| S2 | 미전송 | >한도·없음 | - | - | - | `legacy` | 과세(현행) | 과세(현행) |
| S3 | 공동주택 | ≤한도 | 무관 | 안 받음 | 안 받음 | `all` | 0 | 비과세 |
| S4 | 공동주택 | >한도 | 무관 | - | - | `none` | 전액 | 감면액×20% |
| S5 | 단독 | >한도 | 무관 | - | - | `none` | 전액 | 감면액×20% |
| S6 | 단독 | ≤한도 | 예 | 이내 | - | `all` | 0 | 비과세 |
| S7 | 단독 | ≤한도 | 예 | **초과** | - | `partial` | 비서민 × 2%(+중과분) × 10% | 감면액 × 비서민/과세표준 × 20% |
| S8 | 단독 | ≤한도 | 아니오(원시취득) | 안 받음 | - | `all` | 0 | 비과세 |
| S9 | 다가구 | ≤한도(가장 큰 가구) | 예 | 이내 | 안 받음 | `all` | 0 | 비과세 |
| S10 | 다가구 | ≤한도 | 예 | 초과 | 안 받음 | `partial` | S7과 같음 | S7과 같음 |
| S11 | 다가구 | >한도 | 무관 | 받음(토지 포함 원인만) | **있음** | `partial` | 비서민(초과 가구분 + 배율 초과 토지분 합산) | 같은 비율 |
| S12 | 다가구 | >한도 | 무관 | - | 없음(모든 가구 초과) | `none` | 전액 | 감면액×20% |
| S13 | 다가구 | ≤한도 | 아니오(원시) | 안 받음 | 안 받음 | `all` | 0 | 비과세 |
| S14 | 다가구 | >한도 | 아니오(원시) | 안 받음 | 있음 | `partial` | 비서민(건물분 과세표준 기준) | 같은 비율 |

- `partial`인데 비서민 ≥ 과세표준이면 `none`과 같은 세액이 된다(anchor로 고정). 비서민 > 과세표준이면 오류다(§5.6).
- S11에서 배율 답이 「초과」이면 초과 토지분도 비서민에 합산하라고 안내한다. 엔진은 두 몫을 구분하지 않는다(합계 1칸).

### 4.2 취득 원인 × 칸 노출 (원인 enum 실측: `acquisition.types.ts:102-115`, `lib/calc/acquisition-cause-group.ts:10-18`)

| 원인 | 카드 | 주택 유형 | 배율 칸 | 한도 이하 가구 칸 | 비서민 금액 |
|---|---|---|---|---|---|
| purchase·exchange·auction·in_kind_investment | 표시 | 표시 | 단독·다가구 | 다가구 + 면적 >한도 | 1칸 |
| inheritance·inheritance_farmland | 표시 | 표시 | 단독·다가구 | 같음 | 1칸 |
| gift·donation | 표시 | 표시 | 단독·다가구 | 같음 | 1칸 |
| burdened_gift | 표시 | 표시 | 단독·다가구 | 같음 | **2칸(유상분·무상분)** |
| new_construction·extension·reconstruction·reclamation (원시) | 표시 | 표시 | **숨김**(토지를 취득하지 않는다. 과세표준은 건물분이다) | 다가구 + 면적 >한도 | 1칸(건물분 기준) |
| deemed_renovation·deemed_land_category·deemed_major_shareholder | **없음**(Step1 면적 칸 자체가 없다 — `Step1.tsx:50-69`) | - | - | - | - |

- 공통 조건: `propertyType === "housing"` · 간주취득 아님 · 면적 > 0. 개인·법인 모두(6호는 둘 다 과세).
- 공동주택을 고르면 배율·가구·금액 칸이 모두 숨는다(확정 결정).
- **주택 유형 필수 조건(권장, Q2)**: 면적 ≤ 한도이면 필수. 면적 > 한도이면 선택 사항(다가구 진입용)이고, 미선택이면 현행대로 전액 과세(`none`)한다. 이 경우 단독·공동은 어떤 유형을 골라도 세액이 같다. 다가구만 결과가 달라진다.

### 4.3 감면 유무 축

| 감면 | 9호 비과세 근거 | `partial`일 때 감면분 농특세 | 6호 감면(R 재감면) |
|---|---|---|---|
| 감면 없음 | - | - | - |
| 생애최초·출산양육·전세사기·인구감소·미분양·빈집 (9호 분기로 오는 것) | 서민주택(§4 9호) | **감면액 × 비서민/과세표준 × 20%** | 전부 과세 기준 감면 × 비서민/과세표준 (상한 실제 6호) |
| 자경·민간임대·§33②·§16·§58의2·§80·§58의3·농업용·귀농 | 자기 목록 근거(규모 무관) | **변경 없음**(비과세 유지) | 같은 비율 원칙(블록 공통) |
| 재개발 §74 (근거 = 정확히 `[9호]`일 때) | 서민주택 | 감면액 × 비율 × 20% | 같은 비율 원칙 |
| 재개발 §74 (12호·8호 목록 근거 포함) | 목록 근거 | 변경 없음 | 같은 비율 원칙 |
| §73·§29①·§92·§80 초과액 경로 | 각 목록 근거 | 변경 없음 | **Q4**(초과액 몫을 비율로 나눌지·차단할지) |

---

## 5. 엔진 설계

### 5.1 입력 (`lib/tax-engine/types/acquisition.types.ts:331` `areaSqm` 바로 뒤)

```ts
/** 농특세령 §4⑤ 서민주택 판정 — 주택 유형. 미전송 = 면적만 보는 종전 판정(legacy) + 확인 필요 고지 */
natHousingKind?: "collective" | "single_family" | "multi_household";
/** 단독·다가구 + 토지를 함께 취득하는 원인 — 부수토지가 주택바닥면적 × 용도지역 배율을 넘는가 */
natHousingLandOverRatio?: boolean;
/** 다가구 + 면적(가장 큰 가구) > 한도 — 국민주택규모 이하 가구가 있는가 */
natHousingWithinUnitsExist?: boolean;
/** 서민주택이 아닌 부분의 과세표준(원). 사용자 직접 입력 — 엔진은 면적·가액으로 나누지 않는다 */
natHousingNonScaleTaxBase?: number;
/** 부담부증여 — 위 금액 중 유상분(채무 인수분) 몫. 무상분 = 전체 − 유상분 */
natHousingNonScaleOnerousTaxBase?: number;
```

### 5.2 신규 순수 모듈 `lib/tax-engine/acquisition-nat-housing-scope.ts` (~140줄)

`acquisition-tax-rate.ts`는 707줄이라 판정을 넣지 않고 호출만 추가한다.

```ts
export type NatHousingScope =
  | { mode: "legacy" } | { mode: "none" } | { mode: "all" }
  | { mode: "partial"; nonScaleTaxBase: number; taxBase: number };
export function natHousingAreaLimit(isRuralRegion?: boolean): number;            // 85 | 100 (ACQUISITION_CONST)
export function natHousingLandAcquired(cause: string): boolean;                  // 원시·간주 아니면 true
export function natHousingInputIssue(input): { path: string; message: string } | null; // ⑫·엔진 방어 단일 술어
export function resolveNatHousingScope(input, taxBase: number, scaleAreaSqm?: number): { scope: NatHousingScope; notices: string[] };
```

- 판정은 §4.1 표 그대로다. 면적 비교는 `round2` 뒤에 하고, 면적은 `resolveNationalHousingScaleArea(input).areaSqm`(§16 증축 합산 반영)을 쓴다.
- `isNationalHousingScale`(`acquisition-tax-rate.ts:401`)은 **의미를 바꾸지 않는다.** 호출처가 9곳 이상이다. 안 P 덕분에 `all` ⊆ `isNationalHousingScale=true`가 성립하므로 기존 호출처는 그대로 두고, `partial`만 앞 분기에서 잡는다.
- UI는 `natHousingAreaLimit`·`natHousingLandAcquired`를 import한다(single-source-engine-helper). 숫자 85/100을 UI에 하드코딩하지 않는다.
- `natHousingInputIssue`는 Zod superRefine(⑫)과 엔진 방어가 같이 쓴다. 엔진 방어에서 걸리면 `TaxCalculationError(TaxErrorCode.INVALID_INPUT)`를 던지고 Route가 422로 바꾼다(`app/api/calc/acquisition/route.ts:76-79`). 취득세 엔진이 이 오류를 던지는 것은 처음이다. Route 처리는 이미 있다.
- 비서민 > 과세표준이면 엔진이 INVALID_INPUT을 던진다. 화면이 과세표준을 아는 원인(매매·신축 — `lib/calc/acquisition-form-price.ts:39` `formKnownEngineTaxBase`)은 ⑧이 먼저 막고, 나머지 원인은 422로 막힌다.

### 5.3 6호 (§4 11호) — `acquisition-tax-rate.ts`

- `AdditionalTaxInput`(`:311`)과 `calcTaxWithAdditional` options(`:612-619`)에 `natHousingScope?: NatHousingScope`를 추가한다.
- `calcRuralSpecialTax`(`:462`) 맨 앞에 분기를 둔다.
  - `all`이면 0이다.
  - `partial`이면 `Math.floor(calcRuralSpecialTaxBase({ ...input, taxBase: scope.nonScaleTaxBase }) × 10%)`이다(기존 `:468`과 같은 절사).
  - `legacy`·`none`·undefined이면 현행 그대로 `isNationalHousingScale`로 간다.
- `calcTaxWithAdditional`이 돌려주는 `ruralSpecialTaxBase`(`:636`)는 **전부 과세 기준 R로 유지**한다. §5.5의 비율 원칙에서 쓴다.
- `acquisition-tax.ts:571` 옆에서 `resolveNatHousingScope`를 **한 번만** 호출한다. 결과를 본세 경로 `calcTaxWithAdditional`에 넘기고, 감면 선택(`selectAcquisitionReduction`)에도 같은 scope를 전달한다. 결정은 한 곳에서 하고 나머지는 전달만 한다.
  - ⚠️ **`recalcOnExcess`(`:613-616`)가 같은 `additionalOptions`를 재사용한다.** scope를 `additionalOptions`에 그대로 실으면 초과액·0원 재계산에도 「비서민 전액」 6호가 나와 §29① 1호·§92⑤(초과 0) 6호 감면이 0이 된다(반증 검토 R-1 — 실측 200,000 → 0). 본세 경로에만 넘기고, 재계산 경로는 Q4 결정에 따른 scope를 **명시적으로** 넘긴다(기본값 없이).
- 이 파일 증가는 약 +20줄로 ≈727줄이다. 800 미만이고 750 위험 구간이 아니다.

### 5.4 부담부증여 — `acquisition-tax-burdened.ts:295`·`:311`

- `partial`이면 유상분 scope는 `partial(onerous, onerousTaxBase)`, 무상분 scope는 `partial(전체 − onerous, gratuitousTaxBase)`이다. 한쪽 몫이 0이면 그쪽은 `all`이다.
- 유상·무상 배분은 법령에 없다. 채무가 초과 토지·초과 가구 중 어디에 대응하는지 정하는 조문이 없으므로 비율 안분은 자동 안분 금지에 걸린다. 그래서 **사용자 입력**으로 받는다(Q3).
- 제약: `0 ≤ 유상분 몫 ≤ 유상분 과세표준`, `0 ≤ 무상분 몫 ≤ 무상분 과세표준`, `합계 > 0`. 어기면 INVALID_INPUT이다.
- 두 분이 모두 비중과이면 6호 기준율이 0.2%로 같아 배분이 세액을 바꾸지 않는다(1원 floor 차이만 남는다). 한쪽만 중과(§13의2①8%·②12%·법인·사치성)이면 기준율이 달라 배분이 세액을 바꾼다.

### 5.5 감면분 농특세(§4 9호)와 6호 감면 — `acquisition-reduction-surtax.ts`

- **9호**: `:178` `else if (isNationalHousingScale(args))` 바로 앞에 `else if (args.natHousingScope?.mode === "partial")`를 둔다.
  ```
  ruralSpecialTaxOnReduction = applyRate(safeMultiplyThenDivide(reductionAmount, nonScaleTaxBase, taxBase), 20%)
  legalBasis += [RURAL_ON_REDUCTION(§5①1호), RURAL_EXEMPT_SEOMIN_REDUCTION(§4 9호)]
  warnings += "서민주택이 아닌 부분만 감면분 농어촌특별세를 매겼습니다 — 감면액을 과세표준 비율로 나누는 방법은 법령에 없습니다(확인 필요)."
  ```
  이 분기 위의 목록 근거 감면(자경·민간임대·§33② 등 `:157-177`)은 규모와 무관하므로 그대로 비과세다.
- **재개발 9호**(`:130-138` `urbanRedevSurtax` 조기 반환 분기 **와** `:156-158` 목록 분기 — 둘 다 근거가 비지 않으면 0을 돌려준다. 반증 검토 R-9 정정: 종전 인용 `:122-130`은 §29①·§92 분기다): `urbanRedevRuralBasisOf(args)`가 정확히 `[RURAL_EXEMPT_SEOMIN_REDUCTION]`이고 `partial`이면 위와 같은 비율 산식을 쓴다. 목록 근거(12호·8호)가 하나라도 있으면 현행대로 비과세이고, 근거가 비면 현행대로 전액 과세다. `acquisition-urban-redev-common.ts:69` `seominScale`은 scope가 `all`·`partial`일 때 true로 넘긴다.
- **6호 감면(R 재감면, `:182-217`)**: 4개 블록 공통으로 다음과 같이 한다.
  ```
  if (scope.mode === "partial" && ruralBefore > 0):
    fullReduction = (현행 산식을 R_full로 계산한 값: floor(R_full × 10%) − ruralAfter_full)
    ruralSpecialTaxReduction = min(ruralBefore, floor(fullReduction × nonScaleTaxBase ÷ taxBase))  // safeMultiplyThenDivide
  ```
  - 「R_nonScale에 직접 적용」을 쓰지 않는 이유가 있다. 한도형 감면(생애최초 200만원 등)에서는 한도가 작은 R에 덜 물려 감면이 부푼다. 예시 3(§6)에서 직접 적용은 **200,000원**(R_nonScale 2,000,000 ≤ 한도 → 전액 면제 → 6호 전액 감면), 비율 적용은 40,000원이다. 비율 적용이 9호 산식(감면액 × 비율)과 같은 원칙이다. *(반증 검토 R-6 정정: 종전 「100,000원」은 오기 — probe 실측. 100,000은 종전 50% 구간(pre_19232)의 값이고 그 구간에서는 직접 적용 = 비율 적용이다.)*
  - **이 4블록 밖에도 같은 산식(「감면 전 6호 − (전부 과세 기준 R로 다시 계산한 값)」)이 있다** — `acquisition-urban-redev-legacy.ts:210-216`(종전 §74 면제분·과세분), `acquisition-factory-reloc-reduction.ts:184-189`(§80 초과액 > 0). 둘 다 `partial`이면 0으로 떨어진다(반증 검토 R-2). 같은 비율 원칙을 적용하는 대상에 넣는다.
  - `ruralBefore > 0` 가드는 유지한다. 그래서 6호가 이미 0인 경로(자경 §4 10호 등)는 건드리지 않는다.
- **순차 적용**(`acquisition-reduction-stack.ts:56`·`:82`, `acquisition-reduction-select.ts:549-568` `remainingRuralBase`): 같은 scope를 통과시킨다. 값은 **Pre-Do anchor로 먼저 실측한다**. 설계와 다르면 순차 적용 × `partial` 조합만 「확인 필요」 고지로 분리한다.
- **초과액 경로**(§73·§29①·§92·§80 — `recalcOnExcess`, `acquisition-tax.ts:613-616`): Q4 결정 전까지 설계를 보류한다. 권장안은 `partial(safeMultiplyThenDivide(nonScale, excess, taxBase), excess)`로 재계산하고 확인 필요를 고지하는 것이다.
- 파일 크기: 245줄 → 약 290줄.

### 5.6 결과 echo (`AcquisitionTaxResult`, `acquisition.types.ts:688`)

```ts
natHousingScope?: {
  mode: "legacy" | "none" | "all" | "partial";
  housingKind?: "collective" | "single_family" | "multi_household";
  taxBase?: number; nonScaleTaxBase?: number;            // partial일 때
  onerousNonScaleTaxBase?: number;                       // 부담부증여 partial
  reductionShareApplied?: boolean;                       // 9호·6호 감면에 비율을 적용했는가
  legalBasis: string;                                    // 취득일 < 2023.1.1. → §4④, 아니면 §4⑤
};
```

echo-field-pattern을 따른다. 산식은 바뀌지 않고, 화면·PDF가 읽기만 한다.

### 5.7 법령 상수·manifest

| 상수 | 값 | 사용처 | manifest |
|---|---|---|---|
| `ACQUISITION.RURAL_RURAL_REGION_EXEMPT`(기존 `legal-codes/acquisition.ts:147`) | 「농어촌특별세법 시행령 §4⑤」 | 2023.1.1. 이후 취득 | 기존 `SURTAX_DECREE.NON_TAXABLE`(`additions-common.ts:561`)에 verbatim 키워드 추가: `"가구당 전용면적을 기준으로 한다"`, `"주택바닥면적"`, `"용도지역별 적용배율"` (2026-12-23 실독 문구) |
| **신규** `ACQUISITION.RURAL_SEOMIN_DEF_4_4` | 「농어촌특별세법 시행령 §4④」 | 2022.12.31. 이전 취득. `ruralDecreeListBasis(date, current, legacy)`(`acquisition-rural-decree-era.ts:11`)로 고른다 | `additions-local-business.ts:100-118` `SURTAX_DECREE.RURAL_EXEMPT_LIST_LEGACY_6_5`의 주석 목록에 상수 이름을 추가한다(과거 시행본은 다시 바뀌지 않으므로 같은 「③ 신설」 키워드로 감시) |
| **신규** `ACQUISITION.HOUSING_ACT_RULE_2` | 「주택법 시행규칙 §2」 | Step1 면적 hint·결과 고지 | **신규 항목** `additions-common.ts`(또는 취득세 소관 파일): keywords `"지하실(거실로 사용되는 면적은 제외한다)"`, `"본 건축물과 분리된 창고ㆍ차고 및 화장실의 면적을 제외한 면적"`, `"2세대 이상이 공동으로 사용하는 부분의 면적도 제외한다"`, keywordMode ALL (2026-12-23 실독) |

- 기존 `RURAL_RURAL_REGION_EXEMPT`의 기존 사용처 3곳(`acquisition-rural-vacant-reduction.ts:44` 등)은 이번에 시기 분기하지 않는다(surgical). 2023.1.1. 전 취득에서도 「§4⑤」로 적히는 문제는 **언급만** 한다. 새로 만드는 고지·echo만 시기 분기한다.
- 조심2008지0037·2013지0928은 법령 상수가 아니다. 고지 문구의 근거 서술로만 쓴다. 사건 본문은 이번에 다시 조회하지 않았으므로 「유추·정면 해석례 없음 — 확인 필요」를 병기한다.
- 등록 뒤 `npm run verify:legal`로 확인한다(게이트 `__tests__/lib/legal-verification-coverage-complete.test.ts`).

---

## 6. 계산 예시 (손계산 — anchor 기대값)

공통 조건: 개인·주택·5억·잔금 2026-06-01·수도권·비중과·읍면 off. 기본세율 1%, 6호 기준율 2%×10% = 0.2%, 교육세 0.5%.

**현행 값**(엔진 설계 단계 throwaway probe 실측 — 이 계획서 작성 중 재실행 안 함. Pre-Do anchor #1이 다시 고정한다)

| 시료 | 본세 | 6호 | 교육세 | 감면 | 감면분 9호 | 6호 감면 | 최종 |
|---|---|---|---|---|---|---|---|
| A 84㎡ 매매 | 5,000,000 | 0 | 500,000 | 0 | - | - | 5,500,000 |
| B 86㎡ 매매 | 5,000,000 | 1,000,000 | 500,000 | 0 | - | - | 6,500,000 |
| C 생애최초 84㎡ | 5,000,000 | 0 | 500,000 | 2,000,000 | 0 | 0 | 3,500,000 |
| D 생애최초 86㎡ | 5,000,000 | 1,000,000 | 500,000 | 2,000,000 | 400,000 | 200,000 | 4,700,000 |
| E 부담부증여 84㎡(5억·채무 2억) | 12,500,000 | 0 | 1,100,000 | 0 | - | - | 13,600,000 |
| E2 같은 건 86㎡ | 12,500,000 | 1,000,000 | 1,100,000 | 0 | - | - | 14,600,000 |

**예시 1 — 단독 84㎡·배율 초과·비서민 1억(S7)**: 6호 = 1억 × 2% × 10% = **200,000**. 최종 = 5,000,000 + 500,000 + 200,000 = **5,700,000**.

**예시 2 — 다가구 가장 큰 가구 90㎡·한도 이하 가구 있음·비서민 1.5억(S11)**: 6호 = **300,000**. 최종 = **5,800,000**. 종전처럼 총 연면적을 넣으면 6호 1,000,000이 과다 부과됐다(결함 2).

**예시 3 — 생애최초 + 단독 배율 초과·비서민 1억**: 감면 2,000,000(한도). 6호 감면 전 200,000. 비율 0.2.
- 6호 감면 = 전부 과세 기준 6호 감면 200,000 × 0.2 = **40,000** (직접 적용안은 **200,000** — 채택 안 함 · 반증 검토 R-6 정정)
- 9호 = 2,000,000 × 0.2 × 20% = **80,000**
- 최종 = 5,000,000 + 500,000 + 200,000 − 2,000,000 − 40,000 + 80,000 = **3,740,000**
- 검산: C(3,500,000)와 D(4,700,000) 사이에 선형으로 놓인다. 3,500,000 + 0.2 × 1,200,000 = 3,740,000.

**예시 4 — 부담부증여 단독 배율 초과·비서민 유상 4천만·무상 6천만(비중과)**: 6호 = 80,000 + 120,000 = **200,000**. 최종 = 12,500,000 + 1,100,000 + 200,000 = **13,800,000**. 한쪽만 중과(유상분 §13의2①8%)이면 유상 기준율이 (2%+4%)×10% = 0.6%가 되어, 배분 입력이 세액을 바꾼다.

---

## 7. UI 설계

### 7.1 폼 필드 (`components/calc/acquisition/form-state.ts:369` `seominResideIntent` 뒤 · 현재 705줄 → 약 720줄)

| 필드 | 타입 | initial | 의미 |
|---|---|---|---|
| `natHousingKind` | `"" \| "collective" \| "single_family" \| "multi_household"` | `""` | 주택 유형 |
| `natHousingLandRatio` | `"" \| "within" \| "over"` | `""` | 부수토지 배율 이내/초과 |
| `natHousingWithinUnits` | `"" \| "exists" \| "none"` | `""` | 다가구 + 면적 >한도: 한도 이하 가구 있음/없음 |
| `natHousingNonScaleBase` | string(원) | `""` | 비서민 과세표준(부담부증여면 유상분) |
| `natHousingNonScaleBaseGratuitous` | string(원) | `""` | 부담부증여 무상분 |

### 7.2 가시성 단일 술어 — 신규 `lib/calc/acquisition-nat-housing-fields.ts` (`acquisition-seomin-fields.ts:33` 같은 모양)

`natHousingFieldFlags(form)`가 돌려주는 값은 다음과 같다.
- `visible` = 주택 ∧ 간주취득 아님 ∧ 면적 > 0
- `withinLimit` = round2(면적) ≤ `natHousingAreaLimit(form.isRuralRegion)` (엔진 헬퍼)
- `kindRequired` = `visible ∧ withinLimit` (Q2 권장안)
- `landRatio` = `visible ∧ kind ∈ {single_family, multi_household} ∧ natHousingLandAcquired(cause) ∧ (withinLimit ∨ (kind = multi_household ∧ withinUnits = exists))`
- `withinUnits` = `visible ∧ kind = multi_household ∧ ¬withinLimit`
- `nonScaleBase` = `(landRatio ∧ landRatio답 = over) ∨ (withinUnits ∧ withinUnits답 = exists)`
- `burdenedTwo` = `nonScaleBase ∧ cause = burdened_gift`

⑤·④·⑧이 이 함수 하나만 읽는다. **useEffect → store 미러링은 쓰지 않는다.** 유형을 바꿔도 하위 값을 지우지 않는다. 숨은 잔존값은 ④가 싣지 않고 ⑧이 막지 않는다(`acquisition-tax-api-seomin.ts:16-26`·`acquisition-tax-validate.ts:319-330` 선례).

### 7.3 ⑤ 위젯 — 신규 `components/calc/acquisition/Step5NatHousing.tsx` (`Step5.tsx:257` 읍·면 ToggleCard 바로 뒤에 1줄로 렌더)

`<ToneCard tone="violet" title="농특세 서민주택 판정 (농어촌특별세법 §4 9호·11호 · 영 §4⑤)">` 안에 다음 순서로 둔다.
1. 첫 줄 안내: 「1단계 면적 N㎡ · 한도 85㎡(읍·면 100㎡)」. `seomin-area-price-line` 선례를 따른다.
2. 주택 유형 `RadioCardGroup`(violet, 3지선다, OFF도 tone 유지). testId는 `nat-housing-kind-collective|single_family|multi_household`. 면적 > 한도면 hint 「다가구주택이고 일부 가구만 국민주택규모 이하일 때 선택」을 보인다.
3. 배율 `RadioCardGroup`: 「부수토지가 주택바닥면적 × 용도지역 배율 이내」 / 「초과」. testId는 `nat-housing-land-ratio-within|over`. `TaxHelp`에 배율 표(전용주거 5·상업/준주거 3·일반주거/공업 4·녹지 7·미계획 4·도시지역 외 7)를 둔다. 조문 표기는 §5.7 상수를 쓴다.
4. 한도 이하 가구 `RadioCardGroup`: 「국민주택규모 이하 가구가 있음 / 없음(모든 가구 초과)」. testId는 `nat-housing-within-units-exists|none`.
5. 비서민 과세표준 `CurrencyInput`(`inputs/CurrencyInput`). 부담부증여면 2칸이다. `FieldCard` hint는 「배율을 넘는 부수토지분과 국민주택규모를 넘는 가구분의 과세표준을 합산해 입력 · 지분 취득이면 취득 지분 기준」으로 쓴다. placeholder에 숫자 예시를 넣지 않는다.
6. 금액 칸이 보이면 `ToneCard tone="amber"`를 붙인다. 문구: 「배율을 넘는 토지분·국민주택규모를 넘는 가구분만 과세한다는 해석은 법문과 조세심판원 2008지0037·2013지0928 유추이며 정면 해석례가 없습니다(확인 필요). 감면이 있으면 감면분 농어촌특별세는 감면액을 과세표준 비율로 나눠 매기며, 나누는 방법은 법령에 없습니다(확인 필요).」

### 7.4 ⑦ 결과·PDF

- 신규 `components/calc/results/acquisition/NatHousingDetailCard.tsx`를 만든다. `AcquisitionTaxResultView.tsx`는 666줄이라 분리한다. 위치는 `:506-513` `surtax-detail` PrintSection 바로 뒤이고 `PrintSection id="nat-housing"`을 쓴다. print id는 `lib/print/acquisition-print-sections.ts:35`(타입)·`:61`(목록)에 등록하고, `AcquisitionTaxResultView.tsx:345` 패턴대로 `if (result.natHousingScope?.mode === "partial") s.add("nat-housing")`를 넣는다.
- 표시 문구는 한국어 풀어쓰기로 한다(변수 약어·`floor()` 금지).
  - 「서민주택 판정: 일부만 서민주택 — 주택 유형 단독주택, 부수토지 배율 초과」
  - 「농어촌특별세 = 서민주택이 아닌 부분 과세표준 {Y}원에 표준세율을 100분의 2로 적용한 취득세액 {R}원 × 100분의 10 = {Z}원」
  - 「감면분 농어촌특별세 = 감면세액 {A}원 × (서민주택이 아닌 부분 과세표준 {Y}원 ÷ 전체 과세표준 {X}원) × 100분의 20 = {W}원」
  - 그 아래 amber 고정 문구: 「나누는 방법은 법령에 없습니다 — 확인 필요」
- 6호 감면 값은 echo 그대로 보이고 화면이 산식을 다시 만들지 않는다.
- `mode === "legacy"`이고 고지가 있으면 결과 warnings에 이미 나오므로 카드는 만들지 않는다.
- PDF: `lib/pdf/sections/acquisition-reduction-details-section.tsx:267-270` 옆에 `isRecord(r.natHousingScope) && r.natHousingScope.mode === "partial"` 분기로 `NatHousingPdf`를 추가한다. `ResultPdfDocument.tsx:225-249`의 농특세 3줄은 엔진 값이라 변경하지 않는다.
- 이력 상세 `components/history/HistoryDetailDrawer.tsx:162`는 `ruralSpecialTax` 숫자만 읽는다. 새 echo를 표시할지는 **확인 필요**(이번 범위 밖 제안).
- 사이드바(⑥): `AcquisitionSidebar.tsx:100-123`은 면적을 중과 배제 판정에만 쓰고 농특세 합계를 그리지 않는다(grep `농어촌|ruralSpecial` 0건). **변경 없음.**

---

## 8. 14개 동기화 지점 (취득세 기준)

| # | 지점 | file:line | 할 일 |
|---|---|---|---|
| ① | 폼 상태 | `components/calc/acquisition/form-state.ts:369` 뒤 | §7.1 5필드 + 주석 |
| ② | initial | `form-state.ts:639`(`seominHousehold: ""`) 부근 `INITIAL_FORM` | 5필드 모두 `""` |
| ③ | normalize | `components/calc/acquisition/normalize.ts:383-387` 뒤 | 문자열이면 보존(RA-3), 아니면 `INITIAL_FORM` 값. 옛 이력은 `""`가 되어 ⑧이 막는다 |
| ④ | API 변환 | `lib/calc/acquisition-tax-api.ts:524`(`isRuralRegion`) 바로 뒤 `Object.assign(body, natHousingBody(form))` 1줄 + 신규 `lib/calc/acquisition-tax-api-nat-housing.ts` | 메인 파일이 726줄이라 직접 늘리지 않는다. 플래그가 보이는 칸만 싣는다. 금액은 `parseAmount`. 부담부증여: `natHousingNonScaleTaxBase = 유상 + 무상`, `natHousingNonScaleOnerousTaxBase = 유상` |
| ⑤ | UI 위젯 | `Step5.tsx:257` 뒤 + 신규 `Step5NatHousing.tsx` · `Step1.tsx:77`·`:81` 문구 | §7.3 · §9 |
| ⑥ | 사이드바 | `AcquisitionSidebar.tsx:100-123` | 변경 없음(§7.4). 단계 완료 표시는 `validateStep`을 거치므로 ⑧ 추가가 자동 반영된다 — 호출 위치 **확인 필요** |
| ⑦ | 결과 카드·PDF | `AcquisitionTaxResultView.tsx:345`·`:506-513`, 신규 `NatHousingDetailCard.tsx`, `lib/print/acquisition-print-sections.ts:35`·`:61`, `lib/pdf/sections/acquisition-reduction-details-section.tsx:267-270` | §7.4 |
| ⑧ | validation | `lib/calc/acquisition-tax-validate.ts`의 **step 5 감면 검사 맨 끝**(`:149-152` `validateUrbanRedev` 블록 뒤, `:154` step 3 블록 앞)에 `validateNatHousing(form)` *(반증 검토 R-7 정정: 종전 「`:113-117` validateSeomin 앞」은 카드 표시 순서(`Step5.tsx:248` 읍·면 토글 뒤 = 모든 감면 카드 뒤)와 어긋나 위 카드의 오류보다 이 카드 오류가 먼저 뜬다 · 회귀도 63 → 25건)* — 함수는 신규 `lib/calc/acquisition-tax-validate-nat-housing.ts`(`acquisition-tax-validate-local-reduction.ts` 선례) | §8.1 |
| ⑨ | Zod enum 메인 | 양도세 전용 지점 — 취득세는 ⑫ 안에서 `z.enum` 정의 | `natHousingKind: z.enum(["collective","single_family","multi_household"]).optional()` |
| ⑩ | Zod 컴패니언·`addPropertyRefines` | 양도세 전용 — 취득세 해당 없음(취득세 schema에 `addPropertyRefines` 없음: grep 0건) | ⑫ superRefine(`acquisition-input.ts:609-689`)에 `natHousingInputIssue` 호출 추가 |
| ⑪ | 자산 수준 `acquisitionDate` fallback | 양도세 전용 — 해당 없음 | - |
| ⑫ | Zod 입력 객체 | `lib/validators/acquisition-input.ts:400`(`areaSqm`) 바로 뒤 | 5필드 optional. 금액은 `z.number().int().nonnegative().optional()`, boolean은 `z.boolean().optional()`. 키를 빼면 `_zodEngineSyncGuards`(`:700-706`)가 tsc 실패로 막는다 |
| ⑬ | body spread | 취득세는 `acquisition-tax-api.ts`가 body를 직접 조립한다(`Object.assign` 체인 `:494-591`) | ④의 1줄이 곧 ⑬이다. E2E `postDataJSON`으로 fetch body 도달을 단언한다 |
| ⑭ | Route 엔진 입력 매핑 | `app/api/calc/acquisition/route.ts:67` `const input: AcquisitionTaxInput = parsed.data` | 직접 대입이라 ⑫만 맞으면 도달한다. Date 필드 없음. INVALID_INPUT은 `:76-79`가 422로 바꾼다 |

### 8.1 ⑧ `validateNatHousing(form)` (step 5)

| # | 조건(같은 `natHousingFieldFlags`) | 오류 문구 |
|---|---|---|
| V1 | `kindRequired ∧ ¬isNatHousingKind(natHousingKind)` | 「농특세 서민주택 판정 — 주택 유형(공동주택 / 단독주택 / 다가구주택)을 선택하세요.」 |
| V2 | `landRatio ∧ 답 ∉ {within, over}` | 「부수토지가 주택바닥면적 × 용도지역 배율 이내인지 선택하세요.」 |
| V3 | `withinUnits ∧ 답 ∉ {exists, none}` | 「국민주택규모 이하 가구가 있는지 선택하세요.」 |
| V4 | `nonScaleBase ∧ ¬burdenedTwo ∧ 금액 ≤ 0` | 「서민주택이 아닌 부분의 과세표준(원)을 입력하세요.」 |
| V5 | `burdenedTwo ∧ (유상 < 0 ∨ 무상 < 0 ∨ 유상 + 무상 ≤ 0)` — 한 분은 0 허용(Q3) | 「유상분·무상분의 서민주택이 아닌 부분 과세표준을 입력하세요(한쪽은 0 가능).」 |
| V6 | `formKnownEngineTaxBase(form)`가 있고 금액 > 그 값 | 「서민주택이 아닌 부분이 전체 과세표준보다 큽니다.」 |

- 숨은 칸은 막지 않는다.
- **⑧ ⊇ ⑫**이다. UI는 미선택(V1)을 막고 API는 미전송을 legacy로 받는다. 이것은 의도된 하위호환이다. 반대 방향 모순(UI 통과 ↔ Zod 400)은 같은 술어 격자 anchor로 막는다(feedback_fe8_vs_12_parity_grid).
- 오류 칸 이동 E2E 케이스를 `e2e/_helpers/validation-field-jump-cases-acq.ts`에 V1~V5 각 1건 추가한다. `data-field` 속성은 폼 키와 같게 단다.

### 8.2 ⑫ superRefine (`natHousingInputIssue` — 엔진과 공유)

- `natHousingKind` 미전송이면 검사하지 않는다(legacy).
- `collective`인데 `natHousingLandOverRatio`·`natHousingWithinUnitsExist`·`natHousingNonScaleTaxBase` 중 하나라도 보냈으면 400이다(모순 입력은 조용히 무시하지 않는다).
- 단독·다가구 + 토지 포함 원인 + 배율 질문 대상인데 `natHousingLandOverRatio`가 없으면 400이다.
- 다가구 + 면적 > 한도인데 `natHousingWithinUnitsExist`가 없으면 400이다.
- `partial` 조합인데 금액이 없거나 ≤ 0이면 400이다. 부담부증여 `partial`인데 `natHousingNonScaleOnerousTaxBase`가 없으면 400이다.
- 금액 > 과세표준 검사는 Zod가 과세표준을 모르므로 엔진(422)에 맡긴다.

---

## 9. 문구 (A) 변경 목록

| # | 위치 | 현행 | 변경 |
|---|---|---|---|
| A1 | `Step1.tsx:77` 라벨 | 「전용면적 (㎡) — 단독주택은 연면적」 | 「주거전용면적 (㎡) — 다가구주택은 가구당 전용면적 중 가장 큰 가구, 단독주택은 지하실·분리된 창고·차고 제외」 + hint 1줄 「「주택법 시행규칙」 §2 — 단독주택은 지하실(거실 제외)·본 건축물과 분리된 창고·차고·화장실 제외, 다가구주택은 공용 복도·계단·현관도 제외」(상수 `HOUSING_ACT_RULE_2`) |
| A2 | `Step1.tsx:81` placeholder | 「85㎡ 이하이면 농특세 면제」 | 삭제하고 `data-testid="acq-area-sqm"`을 붙인다. E2E 9개 spec 15곳의 `getByPlaceholder`를 `getByTestId`로 치환한다(Q6) |
| A3 | `Step5.tsx:253` 읍·면 토글 description | 「농특세 비과세 한도 100㎡ 적용 (기본 85㎡에서 확대) — …§4⑤ · 「주택법」 §2 6호 국민주택 규모」 | 뒤에 「· 부수토지는 주택바닥면적 × 용도지역 배율 이내만 — 아래 서민주택 판정 카드」 추가 |
| A4 | `acquisition-reduction-surtax.ts:235` `ruralOnReductionTaxed` 경고 | 「…국민주택 규모(85㎡, 수도권 외 읍·면 100㎡) 이하 주택이면 비과세입니다」 | 「…국민주택 규모(85㎡, 수도권 외 읍·면 100㎡ · 다가구는 가구당) 이하 주택과 주택바닥면적 × 용도지역 배율 이내 부수토지이면 비과세입니다」 |
| A5 | `acquisition-urban-redev-era.ts:102` notice | 「…국민주택 규모를 넘는 주택이나 주택이 아닌 것은 감면세액의 20%가 과세됩니다」 | 「…국민주택 규모를 넘는 주택·배율을 넘는 부수토지나 주택이 아닌 것은 …」 |
| A6 | `acquisition-urban-redev-era.ts:115` notice | 「…국민주택 규모 이하 주택(9호)이 아니면 …」 | 「…서민주택(국민주택 규모 이하 주택과 배율 이내 부수토지 · 9호)이 아니면 …」 |
| A7 | `acquisition-tax-rate.ts:396-400`·`:458-460` 주석, `types/acquisition.types.ts:330`·`:360-363` 주석, `legal-codes/acquisition.ts:144-146`·`:164` 주석 | 면적만 서술 | 배율 조건·다가구 가구당 기준 1구절 추가(주석만) |
| A8 | `acquisition-rural-vacant-reduction.ts:44` §16 증축 고지 | 「국민주택 규모 … 「1호(戶) 또는 1세대당 85제곱미터 이하」」 | 변경 없음 — 면적 판정 단위 고지이며 배율과 무관 |

- `lib/calc/acquisition-tax-validate.ts:325`·`acquisition-seomin-reduction.ts:72`의 「단독주택은 연면적」은 **지특법 §33② 서민주택 감면**(지특령 §15② 「연면적 또는 전용면적이 40제곱미터 이하」 — 2026-12-23 실독) 문구다. 농특세 정의와 다른 조문이라 **바꾸지 않는다**. 다만 A1로 같은 면적 칸이 주거전용면적이 되면, 단독주택 §33② 40㎡ 판정에 연면적 대신 주거전용면적이 들어간다. 이 문제는 Q7로 올린다.

---

## 10. anchor·E2E

### 10.1 Pre-Do anchor (Do 첫 커밋 — 설계 환류용)

1. **현행 동결**: `natHousingKind` 미전송 시 A·B·C·D·E·E2가 5,500,000 / 6,500,000 / 3,500,000 / 4,700,000 / 13,600,000 / 14,600,000과 일치해야 한다.
2. **예시 1~4**: 5,700,000 / 5,800,000 / 3,740,000 / 13,800,000.
3. **순차 적용·초과액·재개발 9호 × partial**을 먼저 실측한다(§5.5). 설계와 다르면 그 조합만 확인 필요로 분리한다.

### 10.2 엔진 anchor — 신규 `__tests__/tax-engine/acquisition-tax/nat-housing-scope.anchor.test.ts`

- §4.1 S1~S14 전 격자(세액 + scope echo).
- 경계: 85.00 / 85.004 / 85.005(`round2`), 읍·면 100 / 100.01, 다가구 85 / 85.01에서 가구 질문 전환.
- 직선성: 예시 3에서 비서민 → 과세표준이면 D(4,700,000), → 0⁺이면 C에 수렴. `partial(=과세표준)`과 `none`의 세액이 같아야 한다.
- 6호 감면 4블록(first_home / 감면율형 / 정액형 / 25%형) 각각 `ruralSpecialTaxReduction ≤ ruralBefore` 불변식. 예시 3에서 「직접 적용 ≠ 비율 적용」을 고정한다(뮤테이션: 비율 곱 제거 시 red).
- 9호: 목록 근거 감면(자경·민간임대·§33②)은 `partial`이어도 0이다(뮤테이션: partial 분기를 목록 분기 위로 올리면 red).
- 부담부증여: 비중과 배분 합 불변(1원 이내), 한쪽 중과 시 배분이 세액을 바꾼다. 범위 위반은 INVALID_INPUT.
- 시기 라벨: 취득일 2022-12-31 → §4④, 2023-01-01 → §4⑤.
- 간주취득 버킷은 유형을 보내도 변화가 없다(면적 칸 없음).

### 10.3 클라이언트 anchor — 신규 `__tests__/calc/acquisition-nat-housing-inputs.anchor.test.ts`

- `natHousingFieldFlags` 가시성 표: 원인 6군 × 유형 3종(+미선택) × 면적(≤/>) × 읍·면 on/off × 배율 답.
- ④: 숨은 칸 잔존값 비전송, 공동주택은 배율·금액 미전송, 부담부증여 합계·유상분 매핑.
- ⑧ V1~V6 + 숨은 칸 비차단.
- **⑧↔⑫ 격자**: 같은 격자에서 「⑧ 통과 ⇒ `natHousingInputIssue(④ body) === null`」을 단언한다.
- 기존 vitest 회귀: Step5 검증을 타는 취득세 테스트 중 주택·면적 ≤85를 쓰는 것이 V1에 걸린다. **실측(반증 검토 R-8 · throwaway 뮤테이션, 취득세 관련 169개 파일)**: V1을 step 5 끝에 두면 **8개 파일 25건**, 종전 계획 위치(validateSeomin 앞)면 같은 8개 파일 63건이 깨진다 — `__tests__/calc/acquisition-{seomin,rental-reduction,urban-redev,local-reduction,veteran-calamity}-inputs.anchor.test.ts`·`__tests__/components/acquisition-aq3-aq4.anchor.test.tsx`·`__tests__/tax-engine/acquisition-tax/{first-home-small-house,reduction-whole-house-value}.anchor.test.ts`. 엔진 legacy 고지(S1)는 0건. 고칠 때는 픽스처에 `natHousingKind: "collective"`를 추가한다. 테스트 의도(그 감면 검증)를 유지하는 쪽이다.

### 10.4 E2E (신규 `e2e/acquisition-nat-housing.spec.ts`, CI 전용)

1. 아파트 84㎡ 매매: 유형 미선택으로 계산하면 V1 차단 → 공동주택 선택 → 계산된다. 배율·금액 칸은 hidden이다. body에 `natHousingKind: "collective"`가 있고 `natHousingLandOverRatio`는 없다.
2. 단독 80㎡ 매매 → 배율 초과 → 금액 미입력이면 V4 → 1억 입력 → 결과 농특세 200,000, 「일부만 서민주택」, 「나누는 방법은 법령에 없습니다 — 확인 필요」 표시. `postDataJSON`으로 확인한다.
3. 단독 → 이내: 금액 칸 없음, 농특세 0.
4. 다가구 90㎡ → 한도 이하 가구 있음 → 금액 → 계산. 「없음」이면 금액 칸 없이 현행대로 과세한다.
5. 단독 → 초과 → 금액 입력 뒤 공동주택으로 바꾸면 잔존 배율·금액이 body에 없고 계산이 막히지 않는다.
6. 읍·면 on + 95㎡: 유형 필수. off: 선택 사항.
7. 신축 + 다가구 90㎡: 배율 칸 숨김, 가구 칸만 보인다.
8. 부담부증여 + 단독 초과: 금액 2칸.
9. 생애최초 + 단독 초과: 결과에 「감면세액 × (… ÷ …) × 100분의 20」 줄이 나온다.
10. 인쇄: 「전체 선택」 뒤 `nat-housing` 섹션이 보인다.

**기존 E2E 보정**: 면적 ≤85를 넣고 계산까지 가는 helper에 공동주택 선택 1줄을 추가한다. 대상은 `acquisition-browser-findings.spec.ts:356`·`:627`, `acquisition-veteran-calamity.spec.ts:71`, `acquisition-agri-seomin-6-33.spec.ts:95`, `acquisition-urban-redev-74.spec.ts:67`, `acquisition-local-reductions.spec.ts:103`·`:118`, `acquisition-reduction-review.spec.ts:71`·`:112`이다. (`acquisition-tax.spec.ts:67`·`:110`·`acquisition-owned-houses-f1.spec.ts:23`·`acquisition-house-count-p3.spec.ts:28`은 칸 표시만 단언 — placeholder → testId 치환 대상일 뿐 유형 선택은 불필요. 반증 검토 R-12 정정) `"100"`을 넣는 `browser-findings.spec.ts:325`·`:393`은 Q2 권장안이면 영향이 없다. helper별 시나리오 수는 **확인 필요**. 단독주택이 전제인 시나리오(§16 농어촌 주택개량 등)는 「단독주택 + 이내」를 고른다.

**브라우저 수동 확인**: 미수행(설계 단계). Do 완료 보고에서 Playwright로 폼 → 계산 → 결과와 Network body 신규 필드를 확인한다.

---

## 11. 파일 크기

| 파일 | 현재 | 예상 |
|---|---|---|
| `acquisition-tax-rate.ts` | 707 | ≈727 (판정은 신규 파일) |
| `acquisition-tax.ts` | 655 | ≈670 |
| `acquisition-tax-burdened.ts` | 400 | ≈415 |
| `acquisition-reduction-surtax.ts` | 245 | ≈290 |
| `acquisition.types.ts` | 958 | ≈985 — 타입 전용 예외(CLAUDE.md 「타입 전용 파일 예외」) |
| `form-state.ts` | 705 | ≈720 |
| `normalize.ts` | 522 | ≈530 |
| `acquisition-tax-api.ts` | 726 | 727 (1줄) |
| `acquisition-tax-validate.ts` | 441 | ≈445 (본체는 신규 파일) |
| `acquisition-input.ts` | 706 | ≈715 |
| `Step5.tsx` | 293 | ≈296 |
| `Step1.tsx` | 233 | ≈236 |
| `AcquisitionTaxResultView.tsx` | 666 | ≈672 (카드는 신규 파일) |

---

## 12. 남는 확인 필요

1. 「배율 초과 토지분·초과 가구분만 과세」 효과: 문언과 조심2008지0037·2013지0928 유추이며 정면 해석례가 없다. 결과에 상시 고지한다. 두 사건 본문은 이번에 다시 조회하지 않았다.
2. 9호·6호 감면의 과세표준 비율 배분: 법령에 없다(사용자 확정). 상시 고지한다.
3. 부담부증여에서 감면이 있으면 9호 비율을 전체 비서민 ÷ 전체 과세표준으로 할지, 감면이 걸린 분(유상분) 기준으로 할지 근거가 없다. 기본은 전체 기준 + 고지이고, Pre-Do에서 실제로 부담부증여 + 감면 조합이 엔진에서 열리는지 먼저 확인한다.
4. 순차 적용(§73·§74 종전·§92) × `partial`의 `remainingRuralBase` 값은 Pre-Do로 실측한다.
5. 공동주택 대지권: 문언상 「1세대가 … 구분ㆍ사용할 수 있도록 구획된 부분의 바닥면적 × 배율」이 걸리지만 판정하지 않는다(사용자 결정). 고지 여부는 Q5.
6. 다른 면적 요건(생애최초 소형 60㎡ `acquisition-first-home-era.ts:69`, §33의3④ 85㎡ `acquisition-pop-decline-reduction.ts:227`, 국가유공자 85㎡ `acquisition-veteran-loan-reduction.ts:82-83`, 민간임대 `acquisition-private-rental-reduction.ts:171`, 재개발 `acquisition-urban-redev-legacy.ts`)이 다가구를 가구 단위로 보는지는 조사하지 않았다. 안 P(가장 큰 가구)는 그 요건들에 보수적(불성립) 방향이다(Q8).
7. 2022.12.31. 이전 취득 ④ 본문은 엔진 설계 단계 실독 보고에 의존한다. Do 단계에서 efYd로 한 번 더 조회해 manifest 주석에 MST를 남긴다.
8. 기존 `RURAL_RURAL_REGION_EXEMPT` 사용처가 2023.1.1. 전 취득에서도 「§4⑤」로 적히는 문제는 언급만 하고 이번에 고치지 않는다.
9. 기존 vitest·E2E 회귀 수는 Do 첫 실행에서 집계한다.
10. ~~사이드바 단계 완료 표시가 `validateStep`을 거치는지 호출 위치를 확인한다.~~ 확인됨: `AcquisitionSidebar.tsx:467` `validateStep(i, form) !== null` → 「attention」. ⑧ 추가가 자동 반영된다(반증 검토).

---

## 13. 사용자에게 물을 질문 (권고안 포함)

**Q1. 다가구 면적 칸의 의미 — 안 P로 가도 되는가?** (권장: 예)
- 안 P: 면적 칸 = 「가구당 전용면적 중 가장 큰 가구」. 가장 큰 가구가 85㎡(100㎡) 이하면 모든 가구가 서민주택이라 가구 질문이 필요 없다. 넘으면 「국민주택규모 이하 가구가 있음/없음」을 묻고, 있으면 초과 가구분 과세표준을 입력받는다.
- 확정 결정의 「85㎡ 초과 가구가 있음」과 같은 정보를 반대 방향에서 받는 것이다. 이렇게 하면 면적을 읽는 다른 9개 판정과 한 계산 안에서 서민주택 여부가 엇갈리지 않는다.
- 대안(문구 그대로 「초과 가구 있음」 질문 + 면적 무시)은 면적 200㎡ 다가구가 6호에서는 서민주택, 재개발 9호에서는 비서민으로 갈린다.

**Q2. 주택 유형 칸 표시·필수 조건** (권장: 가)
- (가) 면적 ≤ 한도면 필수, 초과면 표시하되 선택(다가구 진입용). 미선택은 현행대로 전액 과세.
- (나) 면적과 무관하게 항상 필수. E2E 2곳(`"100"` 입력)이 더 깨진다.
- (다) 지시 그대로 ≤ 한도일 때만 표시. 이 경우 가장 큰 가구가 85㎡를 넘는 다가구에서 「일부 가구만 초과」(조심2008지0037 유형)를 입력할 수 없다.

**Q3. 부담부증여 금액 2칸(유상분·무상분)을 필수로 받는가?** (권장: 예, 한쪽은 0 허용)
- 비율로 나누면 근거 없는 안분이다. 두 분이 모두 비중과면 세액에 영향이 없는데도 2칸을 입력해야 하는 번거로움이 있다.
- 단순안(기준율이 같을 때만 합계 1칸)은 화면이 계산 전에 중과 여부를 몰라 ⑧로 구현하기 어렵다.

**Q4. 초과액 재계산 경로(§73 대체취득·§29① 국가유공자·§92 천재지변·§80) × 부분 과세** (권장: 가)
- (가) 비서민 과세표준을 초과액 몫으로 과세표준 비율로 나누고 「확인 필요」 고지. 9호에 승인한 비율 원칙과 같은 방식이다.
- (나) 이 조합은 입력을 막는다(⑧·Zod).

**Q5. 공동주택 대지권 배율을 판정하지 않는다는 고지를 넣는가?** (권장: 넣지 않음) 사용자 결정 「아파트에는 안 보여도 됨」의 취지가 화면을 단순하게 두는 것이라고 보았다. 넣으면 공동주택 결과에 「대지권 배율은 판정하지 않았습니다(확인 필요)」 한 줄이 추가된다.

**Q6. Step1 placeholder 「85㎡ 이하이면 농특세 면제」를 지우고 E2E 9개 spec 15곳을 testId로 바꿔도 되는가?** (권장: 예) 배율 조건 때문에 이 문구는 틀린 안내가 된다.

**Q7. Step1 면적 칸을 「주거전용면적(단독은 지하실·분리된 창고·차고 제외)」으로 바꾸면 §33② 서민주택 감면 40㎡ 판정에도 그 값이 들어간다.** 지특령 §15②는 「연면적 또는 전용면적이 40제곱미터 이하」이고 현행 문구는 「단독주택은 연면적」이다. (권장: 칸은 하나로 두고, §33② 카드의 면적 안내 줄에 「단독주택은 연면적 또는 전용면적 — 어느 쪽인지 해석 확인 필요」 고지를 추가한다. 별도 연면적 칸은 만들지 않는다.)

**Q8. 다른 면적 요건(소형 60㎡·§33의3④ 85㎡·국가유공자 85㎡ 등)이 다가구를 가구 단위로 보는지는 이번 범위 밖으로 둬도 되는가?** (권장: 예 — 안 P는 그 요건들에 보수적 방향)

**Q9. 직접 API에서 `natHousingKind` 미전송이면 현행(면적만) 계산 + 「확인 필요」 고지로 두는가?** (권장: 예) 「미선택이면 막는다」는 화면(⑧)에만 적용하는 것이다. Zod에서 400으로 막으면 기존 API 호출자가 깨지고, vitest는 **14개 파일 46건**이 깨진다(반증 검토 R-8 실측 — 종전 「약 50개 파일」은 엔진 직접 호출 테스트까지 센 값. 엔진 직접 호출은 Zod를 거치지 않는다).

---

## 14. 반증 검토 (2026-12-23)

목표: 구현 뒤 세액이 조용히 틀리거나 동기화가 빠질 곳. 방법: 인용 file:line 직접 열람, 현행 엔진 throwaway probe(`/private/tmp/claude-501/s/419461701850/scratchpad/seomin-plan/review/p1.ts`·`p2.ts`, 출력 `p1.out`·`p2.out`), 회귀 규모 throwaway 뮤테이션(소스 임시 수정 → 취득세 관련 169개 테스트 파일 실행 → `git checkout`으로 원복, 로그 `m1.log`·`m1b.log`·`m2.log`·`m3.log`), KoreanLaw 실독(농특세령 §4 현행·2016.2.5.·2011.8.3. 시행본, 주택법 시행규칙 §2 현행).

### 14.1 실측으로 확인된 것 (계획서 서술과 일치)

- §6 현행 값 A·B·C·D·E·E2 = 5,500,000 / 6,500,000 / 3,500,000 / 4,700,000 / 13,600,000 / 14,600,000 — probe 일치(D: 6호 1,000,000 · 6호 감면 200,000 · 감면분 400,000).
- 예시 1·2·3·4 산술: 비서민 1억 6호 200,000(=`calcTaxWithAdditional(1억, …, 86㎡)`), 예시 3 비율 6호 감면 40,000 · 9호 80,000 · 최종 3,740,000 — probe 일치.
- 법령: 현행 ⑤ 본문·배율 표, 주택법 시행규칙 §2 1호·2호 문언이 §1.1 인용과 일치. 2011.8.3.·2016.2.5. 시행본 ④에도 「다가구주택 … 가구당 전용면적」·「주택바닥면적 × 용도지역별 적용배율」이 있다 → 2022.12.31. 이전 = ④ 라벨만 다르고 요건은 같다(이 계산기 범위 안에서 요건 연혁 게이트 불필요).
- 파일 줄 수(§11) 13개 전부 일치. `isNationalHousingScale` 호출처·`calcTaxWithAdditional` 호출처(§1.3) 일치. `isRuralExemption` 죽은 필드 주장 일치. Route 422 변환(`route.ts:76-79`) 일치, 취득세 엔진에 `throw`가 없다는 주장 일치.
- placeholder 「85㎡ 이하이면 농특세 면제」 = E2E 9개 spec 15곳 — 일치.

### 14.2 발견 (심각도순)

| # | 심각도 | 발견 | 근거 | 조치 |
|---|---|---|---|---|
| R-1 | **높음 — 조용한 세액 오류** | §5.3대로 scope를 `additionalOptions`에 실으면 `recalcOnExcess`(`acquisition-tax.ts:613-616`)가 그대로 물려받는다. `partial` 분기는 `scope.nonScaleTaxBase`로 6호를 매기므로 재계산 과세표준(초과액·0)을 무시한다. §29① 1호(`acquisition-veteran-loan-reduction.ts:102-105`, excess=0)·§92⑤ 유족(`acquisition-calamity-reduction.ts:93-98`, `recalc(0)`)에서 6호 감면 = 200,000 − min(200,000, 200,000) = **0**(정답 200,000 — 전액 면제면 6호 과세표준도 0). 반대로 scope를 버리면 초과액 2억 경로(§73·§29① 2호·§92①)는 legacy 84㎡ → 재계산 6호 0 → 6호 전액 감면 200,000(비율안 120,000) — 과소 | probe `p2.out` 마지막 두 줄 | §5.3 본문 정정(재계산 경로는 scope 명시 전달). **Q4는 「보류」로 둘 수 없다** — 어느 기본값이든 틀린다. 초과 0 경로는 비율안·차단안 어느 쪽이든 결론이 같으므로(감면 전액) Q4와 무관하게 `partial(0, 0)`을 넘긴다 |
| R-2 | **높음 — 조용한 세액 오류** | 6호 R 재감면 산식이 §5.5의 4블록 밖에 2곳 더 있다: `acquisition-urban-redev-legacy.ts:210-216`(종전 §74 면제분·과세분 — `args.ruralSpecialTax`는 partial 값, `R`은 전부 과세 기준)·`acquisition-factory-reloc-reduction.ts:184-189`(§80 초과액 > 0 — `rem.ruralSpecialTax` partial, `R`·`remR` 전부 기준). partial이면 둘 다 `max(0, 작은 값 − 큰 값)` = 0 | probe: 종전 §74(과세분 2억·면제율 1) 현행식 그대로 0, 비율안 120,000 | §5.5 본문에 두 곳 추가. anchor 격자에 종전 §74 partial·§80 초과액 partial 추가 |
| R-3 | **높음 — 결과·PDF 산식 자기모순** | `acquisition-tax-steps.ts:124-133` 「농어촌특별세」 단계 산식이 `과세표준 {전체} × 10% = {6호}`로 쓰인다(부담부증여는 부분별 과세표준). partial이면 「500,000,000 × (2%) × 10% = 200,000」이 된다. `:244-251` 감면분 농특세 「감면세액 2,000,000 × 20% = 80,000」, `:236-243` 6호 감면 「…다시 적용한 농어촌특별세 160,000」도 비율안과 안 맞는다. steps는 PDF 「계산 단계」 표(`steps` PDF leaf)로도 나간다 | 코드 열람 | ⑦에 `acquisition-tax-steps.ts` 3곳 추가(서민주택 아닌 부분 과세표준·비율을 풀어 쓴 산식). §7.4 「화면이 산식을 다시 만들지 않는다」는 steps 문구 갱신과 별개 |
| R-4 | **높음 — 다른 감면 판정이 조용히 바뀜** | A1이 Step1 면적 칸을 「주거전용면적(단독은 지하실·분리 창고·차고 제외)」으로 바꾸면, 같은 칸을 **연면적**으로 읽는 §16 농어촌 주택개량(150㎡ — `acquisition-rural-vacant-reduction.ts:79-91`, `Step5RuralHousing.tsx:48`·`:96` 「연면적」)에도 주거전용면적이 들어간다 → §16 판정이 느슨해진다(연면적 > 전용). §9 Q7은 §33②만 다룬다. `Step5RuralHousing.tsx:96` 안내는 「증축 후 **연면적**으로 … 농특세 국민주택 규모를 판정」이라 A1과 정면으로 어긋난다 | 코드 열람 | 사용자 질문 Q10 신설(아래) |
| R-5 | 중간 — ⑧↔⑫ 모순 | §7.2 `withinLimit`은 Step1 면적만 보는데 엔진·⑫(§5.2)는 `resolveNationalHousingScaleArea`(§16 증축 카드 on이면 기존 연면적 + 증축)를 쓴다. 예: §16 증축 40㎡ + 기존 60㎡ + 다가구 → 화면은 ≤85라 가구 칸을 숨기고 안 보냄 → ⑫/엔진은 100㎡ > 85라 「`natHousingWithinUnitsExist` 없음」 400/422 | `acquisition-rural-vacant-reduction.ts:33-47`, `acquisition-tax.ts:571` | `natHousingFieldFlags`가 같은 해석 면적을 쓰게(폼 → `resolveNationalHousingScaleArea` 입력 매핑을 공용 헬퍼로). ⑧↔⑫ 격자에 §16 증축 축 추가 |
| R-6 | 중간 — 수치 오기 | §5.5·§6 예시 3 「직접 적용 100,000」 → 실측 **200,000**(R_nonScale 2,000,000 = 한도 → 면제). 100,000은 pre_19232(50%) 구간 값이고 그 구간은 직접 = 비율이다 | probe `p2.out` | **본문 정정함**(§5.5·§6) |
| R-7 | 중간 — UI 순서 규칙 위반 | ⑧ 위치를 `validateSeomin` 앞(`:113-117`)으로 잡았으나 카드는 `Step5.tsx:248` 읍·면 토글 뒤 = 모든 감면 카드 뒤다. 위 카드의 미입력보다 이 카드 오류가 먼저 뜬다 | `Step5.tsx:100-257` 렌더 순서 | **본문 정정함**(⑧ 행: step 5 감면 검사 맨 끝 `:150` 뒤) |
| R-8 | 중간 — 회귀 규모 주장 | ⑧ V1: 8개 파일 25건(끝에 둘 때)/63건(종전 위치) — 「19개 파일 후보」는 grep 상한일 뿐. 엔진 legacy 고지: **0건**. Zod 400안: **14개 파일 46건**(「약 50개 파일」 아님 — 엔진 직접 호출 테스트는 Zod를 안 거친다). 그 밖 확정 회귀: `__tests__/print/acquisition-print-sections.test.ts:21-34` `ALL_LEAVES` 11종 고정(새 leaf `nat-housing` 추가 시 갱신) | 뮤테이션 로그 m1·m1b·m2·m3 | **본문 정정함**(§10.3·Q9) |
| R-9 | 중간 — 인용 오류 | §5.5 「재개발 9호(`:122-130`)」 → 실제 `urban_redev` 분기는 `:130-138`(urbanRedevSurtax 조기 반환 — 근거 있으면 무조건 0)과 `:156-158`(목록 분기). partial 비율을 **두 곳 모두**에 넣어야 한다. 또 `acquisition-urban-redev-common.ts:69`는 `resolveNationalHousingScaleArea`가 아니라 `args.input.areaSqm`을 읽는다(§16 증축과 갈림 — 기존 차이) | 코드 열람 | **본문 정정함**(§5.5). seominScale에 scope를 넘기는 배선(`ruralExemptBasisOf` ctx)을 파일 목록에 명시 |
| R-10 | 중간 — 부담부증여 배우자·직계 | `burdened_gift` + 증여자 배우자·직계존비속이면 엔진이 전부 증여로 바꾼다(`acquisition-tax.ts:131-139` P1-6 — 유상분 과세표준 없음). §7.2 `burdenedTwo = cause === burdened_gift`면 화면이 유상·무상 2칸을 받고 §5.4 제약 「유상분 몫 ≤ 유상분 과세표준(=0)」이 422가 된다 | 코드 열람 | `burdenedTwo`·⑫·엔진 제약을 `resolveBurdenedGiftRelation` 결과(실제 분리 여부)로 판정. 그 경우는 1칸 |
| R-11 | 낮음(기존) — 부담부증여 6호 감면 경로 없음 | `computeBurdenedGiftResult`의 `additional`에 `ruralSpecialTaxBase`가 없다(`acquisition-tax-burdened.ts:341-346`) → 4블록이 전부 `!== undefined` 가드로 건너뛴다. 부담부증여 + 감면 + partial의 6호 감면은 현행처럼 0. §12-3 Pre-Do에 포함 | 코드 열람 | 언급만(범위 밖 기존 동작) |
| R-12 | 낮음 — E2E 목록 | `acquisition-tax.spec.ts:67`·`:110`은 칸 표시 단언뿐(계산 안 함) — 유형 선택 보정 대상 아님 | 코드 열람 | **본문 정정함**(§10.4) |
| R-13 | 낮음 | 사이드바 「확인 필요」(§12-10) 해소: `AcquisitionSidebar.tsx:467` | 코드 열람 | **본문 정정함**(§12) |

### 14.3 확정 결정과의 관계

- **어긋남(사용자 승인 필요)**: 확정 결정은 「국민주택규모 이하 주택일 때 보임 · 미선택이면 막음 · 다가구는 『85㎡ 초과 가구 있음』」이다. 계획의 안 P(면적 = 가장 큰 가구) + Q2 (가)(면적 > 한도에서도 표시하되 **미선택 허용**)는 ① 한도 초과에서 카드가 보이고 ② 보이는데 미선택이 통과한다는 두 점에서 문언과 다르다. Q1·Q2가 이를 묻고 있으나 「같은 정보를 반대 방향에서 받는 것」이라는 서술만으로는 이 차이가 드러나지 않는다 — 질문에 이 두 점을 명시해야 한다.
- **일치**: 공동주택 → 배율·가구·금액 칸 숨김 / 비서민 과세표준 직접 입력·엔진 안분 없음 / 9호 = 감면액 × 비서민 ÷ 과세표준 × 20% + 확인 필요 / 「그 부분만 과세」 확인 필요 표기.
- **자동 안분 금지 규칙**: 6호·9호 비율은 사용자 확정 결정이라 규칙 위반 아님. 부담부증여 유상·무상 몫은 사용자 입력이라 위반은 아니나, 채무 인수는 물건 전체에 대한 것이어서 사용자 대부분이 「비서민 × 채무/전체」를 손으로 계산해 넣게 된다 — 근거 없는 배분을 화면 밖으로 옮긴 것에 가깝다(Q3에 이 점 명시 권장). 초과액 경로 Q4 (가)는 「사용자 승인 비율 원칙의 확장」이므로 승인 전 구현 금지.

### 14.4 14지점 대조

①②③④⑤⑧⑨~⑭ 인용 위치는 실제와 일치(⑧ 위치만 R-7 정정). **누락**: ⑦에 `lib/tax-engine/acquisition-tax-steps.ts`(R-3), ⑤/⑧ 헬퍼가 §16 증축 해석 면적을 쓰는 배선(R-5), 엔진 측 R 재감면 2곳(R-2)·재개발 seominScale 배선(R-9)·`recalcOnExcess` scope 분리(R-1), 인쇄 레지스트리 테스트(R-8).

### 14.5 남은 사용자 질문 (기존 Q1~Q9에 더해)

- **Q4 재질문(필수 — 보류 불가)**: 초과액 경로(§73·§29① 2호·§92①·§80) × partial을 (가) 비서민 × 초과액/과세표준 비율로 나눌지 (나) 막을지. 보류하면 R-1처럼 어느 기본값이든 조용히 틀린다. 초과 0 경로(§29① 1호·§92⑤)는 어느 쪽이든 「6호 전액 감면」이므로 이 질문과 무관하게 처리한다.
- **Q10(신규)**: Step1 면적 칸 하나를 §16(연면적 150㎡)·§33②(연면적 또는 전용 40㎡)·농특세(주거전용·다가구 가구당)가 함께 쓴다. (가) 칸 하나 + 라벨을 주거전용으로 바꾸고 §16 카드에 「연면적」 별도 칸 신설 (나) Step1은 그대로 두고 서민주택 판정 카드에 「주거전용면적(다가구는 가장 큰 가구)」 칸 신설 — 농특세만 그 칸을 읽음 (다) 칸 하나로 두고 §16·§33②에 해석 확인 필요 고지만. 권장: (나) — 다른 감면 판정 의미를 바꾸지 않고(A1의 영향 범위를 농특세로 가둠), 안 P와 다른 면적 판정의 정합 문제(Q8)도 농특세 칸에 국한된다. 단 (나)는 확정 결정 (A)(Step1 라벨 수정)과 다르므로 사용자 승인 필요.
- **Q1·Q2 보완**: 위 14.3의 두 차이(한도 초과에서 표시 · 그때 미선택 허용)를 명시해 다시 묻는다.
- **Q3 보완**: 유상·무상 몫을 사용자가 사실상 채무 비율로 손계산하게 된다는 점, 배우자·직계 부담부증여는 1칸(R-10)이라는 점을 함께 제시.

## 15. 사용자 결정 2차 (2026-12-23 · 재론 금지)

- **Q1 = 예 · Q2 = (가)**: 다가구 면적 칸 = 「가장 큰 가구의 전용면적」(안 P). 주택 유형 칸은 **주택이면 항상 보인다**. 면적이 85㎡(읍·면 100㎡) 이하이면 필수(미선택 차단), 넘으면 선택이며 미선택 = 현행(전액 과세). 한도 초과 + 「다가구」 선택이면 「국민주택규모 이하 가구 있음/없음」과 서민주택 아닌 부분 과세표준을 받는다.
- **Q3 = 예**: 부담부증여는 서민주택 아닌 부분 과세표준을 유상분·무상분 2칸 직접 입력(한쪽 0 허용). 배우자·직계존비속 간(엔진이 전부 증여로 보는 경우)은 1칸(R-10).
- **Q4 = (가)**: 초과액 경로(§73·§29① 2호·§92①·§80) × 부분 과세는 과세표준 비율로 나누고 「확인 필요」 표시. 초과액 0 경로(§29① 1호·§92⑤)는 6호 전액 감면(R-1).
- **Q5 = 넣지 않음**(공동주택 대지권 고지 없음) · **Q6 = 예**(placeholder 삭제·E2E 셀렉터 testId) · **Q8 = 예**(다른 면적 요건의 다가구 가구 단위 여부는 범위 밖) · **Q9 = 예**(직접 API 유형 미전송 = 현행 + 「확인 필요」 고지, 「미선택 차단」은 화면 ⑧만).
- **Q7**: §33② 40㎡는 지특령 §15② 「연면적 또는 전용면적」 — 전용면적 ≤ 연면적이므로 전용면적으로 판정해도 요건을 넓히지 않는다. 고지 추가 없음(문구에 근거만 맞춤).
- **Q10 = (가)**: Step1 라벨은 확정 결정 (A)대로 주거전용면적으로 바꾸고, **§16 농어촌 주택개량 카드에 「연면적」 칸을 신설**(§16 선택 시만 보임·필수). §16 150㎡ 판정은 그 칸으로 한다(R-4). 증축 합산(R-5)도 그 칸 기준으로 정합화.

## 16. 구현 결과 (2026-12-23 · Do + 검사 발견 반영)

### 16.1 변경 요약

- **엔진**: 신규 `lib/tax-engine/acquisition-nat-housing-scope.ts`(판정·⑫ 공유 술어·부분별 scope·6호 감면 비율). `calcRuralSpecialTax` partial 분기, 감면분 9호 비율(`acquisition-reduction-surtax.ts`), 6호 R 재감면 4블록 + 종전 §74·§80 2곳(R-2), `recalcOnExcess` scope 분리(R-1·Q4 (가)), 부담부증여 부분별 scope(Q3·R-10), 재개발 `seominScale` 배선(R-9), steps 산식(R-3), 결과 echo `natHousingScope`.
- **UI·API**: 14지점 — ①②③ 폼 5필드, ④ `acquisition-tax-api-nat-housing.ts`, ⑤ `Step5NatHousing.tsx`·Step1 라벨(A1·A2), ⑦ `NatHousingDetailCard`·PDF·print leaf, ⑧ `acquisition-tax-validate-nat-housing.ts`, ⑫ Zod 5필드 + superRefine. §16 연면적 칸 `ruralHousingGrossArea` 신설(Q10).
- **검사 발견 반영(이번 회차)**:
  1. (high) 부담부증여 한쪽 몫 0 → 그 분 scope를 `all` 대신 `partial(0, 그 분 과세표준)`로. 종전엔 다가구 한도 초과(S11)에서 면적 판정으로 떨어져 6호가 과다(유상분 0: 600,000 · 무상분 0: 800,000 → 정답 200,000).
  2. (medium) ⑦ 감면분 농특세 줄 — 순차 적용(§73 + 생애최초)이면 `stackedReduction.amount`(9호가 걸린 감면분)로 적는다. 종전 「감면세액 5,000,000 × … = 80,000」(산술 불일치) → 「함께 적용된 감면의 감면세액 2,000,000 × … = 80,000」.
  3. (medium) ⑧ §16 카드가 켜지면 1단계 주거전용면적 미입력을 다시 막는다(연면적 칸 신설로 빠졌던 종전 검사 복원). 비우면 서민주택 카드가 숨고 6호가 고지 없이 전부 과세됐다(5억 신축: 6호 1,000,000 · 납부 12,720,000 vs 80㎡ 12,000,000).
  4. (medium) §16 증축 서민주택 판정 면적 = 기존 연면적 + **§16 연면적 칸**(§15 Q10 「증축 합산도 그 칸 기준」 · 종전 Q-1 (b) 「증축 후 전체 연면적」). 종전 구현은 연면적 + 1단계 주거전용면적(단위 혼합)이었다. 칸 미전송 직접 API만 1단계 면적을 증축분으로 읽는다. 고지·Step5RuralHousing hint 문구 정정, `natHousingFieldFlags`도 같은 입력(⑧↔⑫ 정합).
  5. (medium) ⑧ 부담부증여 부분별 상한 — 유상분 몫 ≤ min(채무, 시가인정액), 무상분 몫 ≤ 시가인정액 − 채무(시가인정액 입력 시). 시가인정액이 없으면 전체 가액(시가표준액)을 화면이 몰라 무상분 상한은 엔진 422 문구가 계산 오류로 보인다(route anchor로 고정).
  6. (low) 재개발 종전 §74① 면제(2024.2.28. 이전 취득·부칙 §11① 밖) × partial — 「2024.2.29. 이후 감면받으면 … 20% 과세」 고지가 partial에서도 유지되게(`seominPartial`).
  7. (low) §92⑤ anchor가 §92 불성립 시료라 단언이 실행되지 않던 것 → 상속 유족 시료로 교체 + `reductionType === "calamity"` 단언.
  8. (nit) 결과 판정 줄에 사유(부수토지 배율 초과 / 국민주택 규모 초과 가구 — echo `partialReasons`, §7.4). `RURAL_SEOMIN_DEF_4_4` 주석·manifest 주석에 「lawId 003233 + efYd=20221231 조회 기준(mst만으로 조회하면 미시행 ③이 낀 본문이라 ⑤로 보임)」 추가(KoreanLaw 재조회로 확인).

### 16.2 anchor 값 (전부 통과)

| 시료 | 값 |
|---|---|
| 현행 동결 A·B·C·D·E·E2(유형 미전송) | 5,500,000 / 6,500,000 / 3,500,000 / 4,700,000 / 13,600,000 / 14,600,000 |
| 예시 1·2·3·4 | 5,700,000 / 5,800,000 / 3,740,000(6호 감면 40,000 · 9호 80,000) / 13,800,000 |
| 부담부증여 × S11 90㎡ × 유상분 몫 0 / 무상분 몫 0 | 6호 200,000 · 합계 13,800,000 (둘 다) |
| §73 → 생애최초 순차 × 비서민 1억 | 감면 5,000,000(생애최초분 2,000,000) · 9호 80,000 · 결과 줄 「감면세액 2,000,000원」 |
| §92⑤ 유족 상속 3억 84㎡ × partial 1억 | path bereaved · 6호 200,000 · 6호 감면 200,000 |
| §29① 1호(초과 0) × partial | 6호 감면 200,000 |
| §73 초과액 2억 × partial 1억 | 6호 200,000 · 6호 감면 120,000 |
| S11 배율 답 이내/초과 | 6호 300,000 동일 · 사유 echo만 다름 |
| 재개발 종전 §74① 2024-02-28 × 다가구 partial 2.5억 | 9호 0(⑦5호 목록) · 부칙 제2조① 고지 유지 |

뮤테이션(소스 임시 되돌림 → 원복) 7건 전부 red: 몫 0 → all, stacked 미사용, 초과액 scope 미분리, `seominPartial` 제거, 증축 합산 1단계 면적 사용, §16 1단계 면적 검사 제거, 부담부증여 상한 제거.

### 16.3 기각한 발견 (근거)

- **S11 배율 질문이 판정에 안 쓰인다**: 의도된 설계. §4.1 S11 「배율 답 받음(토지 포함 원인만)」 + 각주 「초과이면 초과 토지분도 비서민에 합산하라고 안내 — 엔진은 두 몫을 구분하지 않는다(합계 1칸)」. 검사 보고의 「body에 natHousingLandOverRatio가 없음을 단언」은 사실과 다르다 — `acquisition-nat-housing-inputs.anchor.test.ts`는 S11 body에 `natHousingLandOverRatio: false`가 **있음**을 단언한다. 엔진 `classify`에 의도 주석을 달고, 답은 결과 사유 echo에 반영했다.
- **결과 카드가 partial일 때만 보인다**: §7.4가 정한 범위(「partial이면 s.add」 · legacy는 warnings로만). 산식 불변.
- **`acquisition.types.ts` 991줄**: 로직 없는 타입 전용 파일(`export const|function` 0건) — CLAUDE.md 「타입 전용 파일 예외」, §11에서 이미 예외로 정함. HEAD 958줄부터 800 초과.

### 16.4 남는 확인 필요

- §12의 1~2·5·6·8 그대로(「그 부분만 과세」·비율 배분 법령 근거 없음 — 상시 고지).
- §16 증축의 서민주택 판정 단위(증축분 vs 증축 후 전체)·면적 기준(연면적 vs 주거전용) — 해석례 없음, 고지 유지.
- 부담부증여 무상분 상한은 시가인정액이 없으면 ⑧이 못 막는다(엔진 422 문구로 표시) — 의도된 한계.
- 이력 상세(`HistoryDetailDrawer`) 표시는 범위 밖(§7.4).
- 브라우저 수동 확인·E2E(CI 전용)·`npm run verify:legal`은 이 회차에서 실행하지 않았다.
