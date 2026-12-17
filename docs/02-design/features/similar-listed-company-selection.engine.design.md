# 유사상장법인 자동 선정 — 엔진 Design

> **Date**: 2026-12-17 · **Plan**: [similar-listed-company-selection.plan.md](../../00-pm/similar-listed-company-selection.plan.md) (Q-1~Q-4·D-1~D-7 확정 — 재론 없음)
> **범위**: 엔진·⑧·⑫·테스트. UI는 별도 설계. 코드·테스트 수정 없음(Design 단계).
> **검증 표기**: 「실측」= 2026-12-17 throwaway probe(BigInt 모의 구현, 스크래치패드)로 확인. 「확인 필요」= 미검증.

---

## 1. 타입 — 신규 `lib/tax-engine/property-valuation/similar-listed-selection.ts` (≈280줄 예상)

```ts
export const SIMILAR_LISTED_SCALE_MULTIPLE = 5;           // 운영규정 §19①3호 — 「5배를 초과하지 않을 것」(5배는 통과)
export const SIMILAR_LISTED_MAX_CANDIDATES = 30;          // D-6 — 근거 규정 없음(화면 길이 제한)
export const SIMILAR_LISTED_CAP_DIVISIONS = ["45", "46", "47", "95"] as const; // Q-4 — 소분류에서 멈춤
export const SIMILAR_LISTED_UNVERIFIED_DIVISION = "95";   // 「소비자용품 수리업」=95 여부 확인 필요(V-2)

/** 평가대상 — 직전 사업연도(평가기준일이 속하는 사업연도의 직전) 기준 (§19②③·§20③) */
export interface SimilarListedSelectionTarget {
  industryCode: string;   // 세세분류 5자리 숫자 (D-2)
  totalAssets: number;    // 자산총계(원) > 0 — 안전 정수
  sales: number;          // 매출액(원) > 0
  netIncome: number;      // 당기순이익(원) — 음수 허용, 정수
  fiscalMonths: number;   // 직전 사업연도 월수 1~12 (1개월 미만=1개월은 입력자가 1로)
}

/** 후보 — 비교요소일람표에서 옮겨 적은 값 */
export interface SimilarListedCandidate {
  name: string;
  industryCode: string;   // 세세분류 5자리
  roe: string;            // 자본이익률 십진 문자열 "0.0645" · 정규식 ^-?\d{1,2}(\.\d{1,8})?$ (아래 §1.1)
  totalAssets: number;    // 직전 사업연도 자산총계(원) ≥ 0
  sales: number;          // 직전 사업연도 매출액(원) ≥ 0
  perShareOrdinaryIncome: number;  // ㉳ 판정 + 선정 시 §21 입력 (정수, 음수 허용 — 음수면 ㉳ 탈락)
  perShareNetAsset: number;        // 동일
  avgClosingPrice?: number;        // 선정된 법인만 양의 정수 필수 (D-7)
  generalCriteriaMet: boolean;     // §19①1호 가~마목 사용자 확인 (D-3, 기본 false)
  excludedEntity: boolean;         // §19④ 제외 법인 (D-4, 기본 false)
}

export interface SimilarListedSelectionInput {
  target: SimilarListedSelectionTarget;
  candidates: SimilarListedCandidate[];   // 1~30
}

export type SimilarListedPrefixLen = 5 | 4 | 3 | 2;   // 세세분류·세분류·소분류·중분류
export type SimilarListedRejectCode =                   // 후보별 「첫 번째로 걸린」 사유 — 아래 순서로 판정
  | "excluded_entity"        // §19④
  | "general_criteria"       // §19①1호 가~마목 미충족(사용자 토글)
  | "non_positive_metrics"   // §19①1호 바목(㉳) 1주당 경상이익·순자산가액 ≤ 0
  | "scale_assets"           // §19①3호 가목
  | "scale_sales"            // §19①3호 나목
  | "industry"               // §19①2호 — 같은 중분류(캡 시 소분류) 아님
  | "not_in_level"           // 자격은 있으나 선정 단계(§20①) 밖
  | "rank_out"               // 단계 안이지만 상위·하위 2위 밖(§20②)
  | "tie_blocked";           // Q-2 동률로 선정 중단에 관여

export interface SimilarListedCandidateVerdict {
  index: number;                         // candidates 배열 위치
  name: string;
  roeText: string;                       // 정규화된 입력값(echo)
  matchedPrefixLen: 0 | 2 | 3 | 4 | 5;   // 평가대상과 일치하는 코드 접두 길이 (0=중분류 불일치)
  entityOk: boolean; generalOk: boolean; positiveOk: boolean;   // ○/× 표시용
  scaleAssetsOk: boolean; scaleSalesOk: boolean; industryOk: boolean;
  qualified: boolean;                    // 위 6개 모두 true
  inLevelGroup: boolean;                 // 적용 단계 후보군 소속
  side?: "upper" | "lower";              // 평가대상 대비 (동률은 side 없음 — tie_blocked)
  rank?: number;                         // side 안 근접 순위(1=가장 근접)
  selected: boolean;
  rejectCode?: SimilarListedRejectCode;  // selected=false일 때만
}

export type SimilarListedBlockedReason =
  | "invalid_input"        // 형식 오류(코드 자릿수·ROE 형식·월수 등)
  | "no_candidate"         // 자격 후보 0개 — §18①4호
  | "tie_equal_to_target"  // Q-2(가)
  | "tie_at_boundary";     // Q-2(나)

export interface SimilarListedSelectionResult {
  status: "selected" | "blocked";
  blockedReason?: SimilarListedBlockedReason;
  blockedMessage?: string;               // ⑧·⑫·UI 공용 한국어 문구(§3)
  tiedNames?: string[];                  // 동률 후보명
  appliedPrefixLen?: SimilarListedPrefixLen;       // 선정 단계 (1개 선정 시 가장 넓은 단계)
  appliedLevelLabel?: "세세분류" | "세분류" | "소분류" | "중분류";
  singleSelection: boolean;              // §20① 단서(1개 선정)
  capApplied: boolean;                   // 도·소매·소비자용품 수리업 소분류 캡(Q-4)
  unverifiedDivision95: boolean;         // 평가대상이 95 → 화면 「확인 필요」(Q-4)
  target: { numerator: string; denominator: string; roeText: string };
  // r_T = 당기순이익×12 ÷ (자산총계×월수) — 분수는 BigInt 문자열(JSON 안전), roeText=소수 6자리 절사 표시
  verdicts: SimilarListedCandidateVerdict[];
  selectedCompanies: SimilarListedCompany[];  // 자본이익률 내림차순(별지 부표 「높은 법인 상단」). 비교평가 입력
}
```

### 1.1 자본이익률 표현 = 십진 문자열 (number 아님)
- 일람표 값(0.0645)은 JSON·부동소수를 거치면 분수 비교가 흔들린다. 평가대상 r_T는 분수라 후보를 **소수 8자리 정수**(`roeScaled = BigInt`, ×10⁸)로 바꿔 교차곱으로 비교한다 — `roeScaled × (TA×월수)` vs `NI × 12 × 10⁸` (TA·월수 > 0이라 부호 유지). 부동소수·`Math.round` 없음.
- `DecimalInput`은 문자열 `value`를 쓴다(`DecimalInput.tsx:20`) — 문자열 필드가 UI와 바로 맞는다. 단 `DecimalInput`은 `-`를 지운다(`:60-65` 「음수 제외」) → 후보 자본이익률 **음수는 UI에서 입력 불가**(§6 R-3).
- 엔진·Zod는 음수 문자열 허용(`"-0.01"`).

---

## 2. 기존 타입 변경 — `similar-listed-comparison.ts`

```ts
export interface SimilarListedComparisonInput {
  targetPerShareOrdinaryIncome: number;   // 선정 모드에서도 필수(§22 — 선정과 별개 입력)
  targetPerShareNetAsset: number;
  companies: SimilarListedCompany[];      // 수동 입력. 자동 선정 모드면 반드시 []
  selection?: SimilarListedSelectionInput; // 있으면 자동 선정 모드
}
export interface SimilarListedComparisonResult { /* 기존 필드 그대로 */ selection?: SimilarListedSelectionResult }
```

**모드 전환(배타) 규칙** — 판별자 필드 없이 `selection !== undefined`가 곧 모드:
- `companies`를 optional로 바꾸지 않는다: `companies` 소비처(`SimilarListedComparisonFields.tsx` `hasSimilarListedData`:238~, DEFAULT_INPUT:37~)가 컴파일 오류로 줄줄이 깨지고, 옛 세션 값 호환(§6.3 ①②③)도 `[]`가 가장 안전하다.
- `selection` 있음 ∧ `companies.length > 0` → **오류**(⑧·⑫ 공용, §3). 화면은 전환 시 반대편을 비운다(폐기 확인 Dialog는 UI 설계).

`calcSimilarListedComparison` 변경(≈+25줄):
```ts
const sel = input.selection ? selectSimilarListedCompanies(input.selection) : undefined;
const companies = sel ? sel.selectedCompanies : input.companies;   // blocked면 []
const rows = companies.map(...기존...);
// blocked(sel?.status==="blocked"): rows=[], sum=0, average=0, minimumApplied=false, comparisonValue=0
return { ...기존, ...(sel ? { selection: sel } : {}) };
```
- **blocked여도 throw 하지 않는다**: `evaluateAllEstateItems`가 `evaluateUnlistedStockV2`를 try/catch 없이 호출한다(`property-valuation.ts:558,679`) — 사이드바·`inheritance-deduction-suggest` 경로에서 입력 도중(⑧ 이전) 엔진이 던지면 합계 계산 전체가 깨진다. PDF만 try/catch(`UnlistedStockBesshiPdfDocument.tsx:707-712`). §54⑥ 결과는 「참고용 메타, 본 결과 무변경」(`unlisted-orchestrator.ts:613`)이라 0을 돌려도 본 평가에 번지지 않는다.
- 선정 모드는 ㉳ 필터(경상이익·순자산 > 0)를 통과한 법인만 뽑으므로 `ratioHundredths`의 분모 0(BigInt `RangeError`)이 선정 경로에서 생기지 않는다.
- **오케스트레이터 무변경**: `unlisted-orchestrator.ts:638-642`가 `{ ...clm, premiumRate… }`로 펼쳐 `selection` echo가 자동으로 `evaluationCommitteeApplied.similarListed.selection`에 실린다(타입도 `evaluation-committee-section-54-6.ts:79` 교차 타입이라 자동).

---

## 3. 함수 시그니처·알고리즘

```ts
export function similarListedSelectionShapeError(s: SimilarListedSelectionInput): string | null; // 형식 검증(throw 없음)
export function selectSimilarListedCompanies(s: SimilarListedSelectionInput): SimilarListedSelectionResult; // 전 함수 total — throw 금지
```
`similarListedInputError`(기존, ⑧·⑫ 공용)에 선정 분기를 넣는다 — **⑧·⑫ 호출부는 무변경**(`inheritance-validate-unlisted.ts:415-417`·`schema:477-478`이 이미 같은 함수를 부른다).

### 3.1 `selectSimilarListedCompanies` 단계
0. `similarListedSelectionShapeError` → 오류면 `blocked/invalid_input`(BigInt 변환 전에 막는다 — 비정수·빈 ROE가 `BigInt()`에서 던지는 것 차단).
1. 후보별 판정(순서 고정 — `rejectCode`는 첫 실패):
   `entityOk = !excludedEntity` → `generalOk = generalCriteriaMet` → `positiveOk = perShareOrdinaryIncome>0 ∧ perShareNetAsset>0` → `scaleAssetsOk = BigInt(c.TA) ≤ 5n×BigInt(T.TA)` → `scaleSalesOk` 같은 식 → `industryOk = 코드 앞 minLen자리 일치`.
   `minLen = 대상 코드 앞 2자리 ∈ {45,46,47,95} ? 3 : 2` (`capApplied = minLen===3`).
2. 단계 정하기: `qualified`만 대상, `k ∈ [5,4,3,2]`(`k ≥ minLen`) 순서로 `G_k = {코드 앞 k자리 일치}`; 처음으로 `|G_k| ≥ 2`인 k 채택. 없으면 `G_minLen`의 크기가 1 → 그 1개 `singleSelection`(§20① 단서, 상위·하위 판정 생략) / 0 → `blocked/no_candidate`(§18①4호).
   `G_k`는 k가 줄수록 커지므로 「가장 넓은 단계 크기 1」이면 모든 단계가 ≤1이다.
3. 자본이익률 비교(채택 G 안에서만): 각 후보 `cmp(c) = sign(roeScaled×(T.TA×T.월수) − T.NI×12×10⁸)`.
   - **Q-2(가)** `cmp==0`인 후보가 G에 있으면 `blocked/tie_equal_to_target`(G 밖의 동률 후보는 선정에 영향이 없으므로 막지 않는다 — 설계 판단, §6 R-6).
   - `U = {cmp>0}` roe 오름차순, `L = {cmp<0}` roe 내림차순.
   - **Q-2(나)** `|S|≥3 ∧ S[1].roe == S[2].roe`(S=U 또는 L, 2위·3위가 같은 값 = 컷 경계에 걸침)이면 `blocked/tie_at_boundary`. 1·2위 동률(둘 다 선정)이나 3·4위 동률(둘 다 탈락)은 막지 않는다.
   - `selected = U[0..2) ∪ L[0..2)` — 각 side 2개 미달이면 있는 만큼(§20②). 최대 4.
4. 출력: `selectedCompanies`는 roe 내림차순(입력 순서 안정), `verdicts`는 입력 순서. `target.numerator = (NI×12)`, `denominator = (TA×월수)` 문자열, `roeText` = 부호 보존 소수 6자리 **절사**(BigInt 나눗셈, 반올림 금지).

**실측(probe)**: 교재 ⓐ~ⓕ 6건 → A,B,D,E / A,B / C,D / B,C,D / A,B,C / A,B 전건 일치. Q-1 갈림 예 → A,B,E. 동률 (가)·(나) 차단, 1·2위 동률 비차단, 5배(=통과)/+1원(탈락), 월수 6 환산(0.03×2=0.06 → 후보 0.06과 동률 차단·0.0599/0.0601 선정), 단계 하강(세분류 불일치→소분류 641), 캡(47110 → 같은 소분류만, 46110·47820 탈락), 1개 선정, 0개 차단 모두 의도대로 동작.

### 3.2 `similarListedInputError` 변경(기존 첫 검사 뒤)
```
if (sl.selection) {
  if (sl.companies.length > 0)  → MSG_BOTH
  const sel = selectSimilarListedCompanies(sl.selection);
  if (sel.status === "blocked") return sel.blockedMessage;
  for (selected) if (!isPositiveInt(avgClosingPrice)) → MSG_PRICE(i, name)
  return null;
}
(기존 manual 분기 그대로)
```
문구(모두 「유사상장법인 비교평가 — 」 접두, 운영규정 조문 말미 인용 — 기존 방식):
| 코드 | 문구 |
|---|---|
| both | 「직접 입력」과 「후보에서 자동 선정」은 함께 쓸 수 없습니다. 한쪽 입력을 비우세요. (평가심의위원회 운영규정 §20) |
| invalid_input(대상) | 평가대상 법인의 업종코드(세세분류 5자리 숫자)·직전 사업연도 자산총계·매출액을 양수로, 월수를 1~12 정수로, 당기순이익을 정수로 입력하세요. (운영규정 §19①2·3호·§20③·④) |
| invalid_input(후보 수) | 후보 법인을 1개 이상 30개 이하로 입력하세요. (화면 입력 한도) |
| invalid_input(후보 i) | {i}번째 후보({name})의 업종코드(5자리)·자본이익률(소수 8자리 이하 숫자)·자산총계·매출액·1주당 경상이익·1주당 순자산가액을 확인하세요. (운영규정 §19①·§20③) |
| no_candidate | 자동 선정 불가 — 일반·업종·규모기준을 모두 충족하는 후보가 없습니다(유사상장법인 1개 이상 필요). 후보 입력을 확인하거나 「직접 입력」으로 선정하세요. (운영규정 §18①4호·§20①) |
| tie_equal_to_target | 후보 {names}의 자본이익률이 평가대상({roeText})과 같아 상위·하위를 정할 수 없습니다. 「직접 입력」으로 유사상장법인을 고르세요. (운영규정 §20②) |
| tie_at_boundary | {상위\|하위} 2번째 순위에 자본이익률이 같은 후보 {names}가 있어 어느 쪽을 뽑을지 정할 수 없습니다. 「직접 입력」으로 유사상장법인을 고르세요. (운영규정 §20②) |
| price | 선정된 {i}번째 유사상장법인({name})의 2개월 종가평균액을 양수로 입력하세요. (운영규정 §21③) — 선정 결과가 입력에 따라 바뀌므로 종가는 선정 뒤 요구(D-7) |
- 후보 i·names는 1부터의 입력 순번(+ 법인명). `blockedMessage`는 같은 함수가 만들어 엔진 echo·⑧·⑫·UI가 그대로 쓴다(문구 단일 소스).

### 3.3 ⑫ Zod 변경(`unlisted-stock-valuation-v2.schema.ts:292` `similarListed` 객체 안, `companies` 뒤에 추가)
```ts
selection: z.object({
  target: z.object({
    industryCode: z.string(), totalAssets: z.number().finite(), sales: z.number().finite(),
    netIncome: z.number().finite(), fiscalMonths: z.number().finite(),
  }),
  candidates: z.array(z.object({
    name: z.string(), industryCode: z.string(), roe: z.string(),
    totalAssets: z.number().finite(), sales: z.number().finite(),
    perShareOrdinaryIncome: z.number().finite(), perShareNetAsset: z.number().finite(),
    avgClosingPrice: z.number().finite().optional(),
    generalCriteriaMet: z.boolean(), excludedEntity: z.boolean(),
  })),
}).optional(),
```
- 세부 검증(범위·형식·개수)은 스키마에 두지 않고 함수에 둔다 — 기존 `companies`와 같은 방식(스키마는 형태, `similarListedInputError`가 의미)이라 ⑧↔⑫ 문구가 한 곳에서 나온다. superRefine(:477) 무변경.
- **필수**: 이 객체를 안 넣으면 Zod 기본 strip으로 `selection`이 조용히 사라진다 → 수동 모드로 해석돼 「유사법인 0개」 오류로 보인다(실측: zod 4.6.7 `z.object({a}).parse({a,selection})` → `{"a":1}`).
- 라우트가 스키마 파싱 결과를 엔진에 넘기는지는 확인 필요(Plan §6.3 「grep」 항목 — 이번 Design에서도 미확인): ⑭는 Do 첫 단계에서 grep.

---

## 4. 테스트 매트릭스

신규 `__tests__/tax-engine/property-valuation/similar-listed-selection.anchor.test.ts` (Pre-Do anchor = ①을 먼저).
후보 기본: 코드 동일 세세분류·일반 ON·규모 통과·㉳ 양수. 평가대상 ta=1,000,000·sales=1,000,000·월수 12·NI=ta×r_T.

| # | 케이스 | 기대 |
|---|---|---|
| ① | 교재 ⓐ~ⓕ 6건(Plan §3 표) | 선정 A,B,D,E / A,B / C,D / B,C,D / A,B,C / A,B · `appliedPrefixLen` 5 |
| ② | Q-1 갈림 예: t=.06, A.08 B.07 C.05 D.04 E.03, C·D 규모 미달 | A,B,E (3개) — verdict C·D `scale_assets` |
| ③ | 단계 하강 | 세세분류 1개뿐 → 세분류 2개면 `appliedPrefixLen` 4 · 세분류도 1개면 3 · 소분류도 1개면 2 · 각 단계에서 상위·하위 판정은 그 군집 안에서만 |
| ④ | 캡: 대상 47110 | 46110(다른 중분류)·47820(다른 소분류) `industry` 탈락, 소분류 471만 후보 · `capApplied` true · 대상 95xxx → `unverifiedDivision95` true · 대상 64110 → capApplied false |
| ⑤ | 1개 선정 | 가장 넓은 단계에 자격 1개 → `singleSelection`, 상위·하위 판정 없이 선정 · 종가 입력 요구 |
| ⑥ | 0개 | 전원 탈락 → `blocked/no_candidate`·`selectedCompanies=[]` · ⑧·⑫ 문구 일치 |
| ⑦ | 규모 5배 경계(자산·매출 각각) | 후보 = T×5 → 통과 · T×5+1 → `scale_assets`/`scale_sales` · 큰 값: T.TA=1.8e15, 후보 9e15 통과·9e15+1 탈락(BigInt 경로, `MAX_SAFE_INTEGER` 근방) |
| ⑧ | 환산 | 월수 6: NI=3e4/TA=1e6 → r_T=0.06 · 후보 .0599/.0601 선정, 후보 .06 → 동률 차단 · 월수 1·12 경계 |
| ⑨ | 일반기준 OFF | `generalCriteriaMet=false` → `general_criteria` 탈락(기본 false인 후보는 선정 안 됨) |
| ⑩ | §19④ 제외 | `excludedEntity=true` → `excluded_entity`가 `general`보다 먼저 보고 |
| ⑪ | ㉳ 음수·0 | 1주당 경상이익 0·-1 / 순자산 0·-1 → `non_positive_metrics` |
| ⑫ | 동률 (가) | 후보 roe == r_T(G 안) → `tie_equal_to_target` · 같은 값이 G 밖(다른 단계)이면 차단 안 함 |
| ⑬ | 동률 (나) | U: .07 .08 .08 → 차단 · U: .07 .07 .09 → 선정(1·2위 동률) · U: .07 .08 .09 .09 → 선정(3·4위 동률) · L도 대칭 |
| ⑭ | 입력 형식 | roe "" / "0.1234567890"(9자리) / "abc" · 코드 4자리·문자 포함 · 월수 0·13·소수 · TA 0 · 비정수 → `invalid_input`이고 **throw 없음** |
| ⑮ | 종가 누락 | 선정된 법인만 `avgClosingPrice` 필수 — 탈락 법인 종가 없어도 통과(D-7) · 선정 법인 종가 0/없음 → price 오류 |
| ⑯ | 후보 수 | 0개·31개 → invalid_input · 30개 정상 |
| ⑰ | 통합 | `calcSimilarListedComparison`에 selection 입력 → `rows`가 선정 법인과 일치 · `result.selection` echo · blocked일 때 rows=[]·comparisonValue 0·throw 없음 · 교재 사례(F·I·J·K 비교평가액 23,065)를 후보 4개+탈락 후보로 재현 시 선정 결과로 같은 값 |
| ⑱ | 모드 배타 | `selection`+`companies≥1` → both 오류 · `selection` 없는 기존 입력은 기존 anchor 전건 무변경 |

`similar-listed-validate-parity.anchor.test.ts` GRID 추가(⑧·⑫가 같은 문구 포함 — 기존 `expected` 부분문자열 방식 유지):
- 선정 ON · 정상(종가 입력) → null
- 선정 ON · `companies` 1개 동시 → 「함께 쓸 수 없습니다」
- 선정 ON · 자격 후보 0 → 「자동 선정 불가」
- 선정 ON · 동률(가) / (나) → 「직접 입력」으로
- 선정 ON · 선정 법인 종가 0 → 「2개월 종가평균액을 양수」
- 선정 ON · 형식 오류(roe "abc") → 「자본이익률」
- 선정 ON · DCF + selection → 기존 「평가심의위 신청 평가액」(method≠clm이면 계산기 비활성 — 기존 행과 같은 규칙)
- **⑫ strip 가드**: `unlistedStockValuationV2Schema.parse` 결과 `evaluationCommittee.similarListed.selection`이 살아있는지(스키마에 객체가 없으면 조용히 사라지는 회귀 차단).

---

## 5. 파일·줄 수 영향

| 파일 | 변경 | 줄 수 |
|---|---|---|
| `similar-listed-selection.ts`(신규) | 타입·select·shape·문구 | ≈280 (≤700 OK) |
| `similar-listed-comparison.ts` | 타입 2필드·분기·`similarListedInputError` 선정 분기 | 168 → ≈215 |
| `unlisted-stock-valuation-v2.schema.ts` | `selection` 객체 +16 | 546 → ≈562 |
| `unlisted-orchestrator.ts`(751)·`inheritance-validate-unlisted.ts`(463)·`evaluation-committee-section-54-6.ts` | **무변경** | — |

법령 상수: 운영규정은 `verify:legal` 매니페스트 비대상(V-5) — 기존 계산기와 같이 모듈 로컬 상수·문구 인용. 새 상수 4개는 선정 파일 안에 둔다(`legal-codes/` 이동은 매니페스트 등록 방식이 정해진 뒤 — 별건).

---

## 6. Plan 대비 발견 사항·리스크

| # | 내용 | 근거 | 처리 |
|---|---|---|---|
| R-1 | Plan §6.3 「⑧ 호출에 선정 오류 추가」는 불필요 — ⑧·⑫가 이미 같은 `similarListedInputError`를 호출한다. 오히려 **⑫ 스키마 객체 누락=침묵 strip**이 진짜 위험 | `inheritance-validate-unlisted.ts:415-417`·`schema:477-478` · zod strip 실측 | 함수만 확장 + strip 가드 테스트(§4) |
| R-2 | 엔진이 blocked에서 throw하면 클라이언트 합계 경로가 깨진다 | `property-valuation.ts:558,679` try/catch 없음 · PDF만 catch(`UnlistedStockBesshiPdfDocument.tsx:707-712`) | select는 total 함수, blocked→0값 결과(§2) |
| R-3 | Plan D-5 「`DecimalInput`」은 음수를 못 받는다 → 일람표 자본이익률이 음수인 후보(㉳는 경상이익 기준이라 순이익 음수 법인이 후보에 남을 수 있음) 입력 불가. 후보가 하위 순위에서 밀리는 정도라 결과 영향은 작을 수 있으나 **확인 필요**(일람표에 음수 ROE 후보 실재 여부 미확인) | `DecimalInput.tsx:60-65` | UI 설계에서 `-` 허용 텍스트 입력 또는 한계 고지 결정 |
| R-4 | Plan §3 「후보 값은 소수 그대로」의 number 표현은 위험 → 문자열 채택 | §1.1 | Plan 문구 정정 필요(데이터 타입 = 문자열) |
| R-5 | 업종코드: 국세청 기준경비율 업종코드가 6자리(세세분류 5자리+1)일 수 있다 — 사용자가 6자리를 옮겨 적으면 5자리 규칙 오류. **확인 필요**(기준경비율 코드표·비교요소일람표의 코드 자릿수 미확인) | Plan D-2 | 엔진은 정확히 5자리 숫자만 허용·UI hint로 안내, 6자리 요구가 확인되면 앞 5자리 절단 여부 별건 결정 |
| R-6 | Q-2(가) 범위: 「G 안」에서만 동률 차단(설계 판단). 전체 자격 후보 기준으로 하면 단계 밖 후보가 선정에 영향이 없는데도 멈춘다 | §3.1-3 | 사용자 이견 없으면 G 안 유지 |
| R-7 | 후보 `roe`·평가대상의 1년 미만 연환산 — 평가대상만 환산한다. 일람표 후보 값이 이미 환산값인지 **확인 필요**(§20④ 산식은 이미지, V-1) | Plan §2 | 후보는 입력값 그대로 비교 |
| R-8 | 평가대상 월수 칸은 입력자가 정한다(달력 월수·1개월 미만=1개월을 엔진이 계산하지 않음). 날짜 입력 방식으로 바꾸려면 UTC 달력 헬퍼(`utc-date.ts`)로 별건 | Plan §2 ④ | 월수 정수 1~12 |
| R-9 | 선정 모드에서도 평가대상 1주당 경상이익·순자산가액은 별도 필수(§22 비교평가비율 분모·분자) — Plan UI 칸 목록(6.4)에 없음 | `similar-listed-comparison.ts:86-88` | UI 설계에 포함 |
| R-10 | Plan §6.1 타입 「`SimilarListedCandidate`=`SimilarListedCompany`+…」는 `avgClosingPrice` 필수 때문에 D-7(선정자만 필수)과 충돌 | `similar-listed-comparison.ts:27` | 후보는 독립 타입(`avgClosingPrice?`), 선정 시 `SimilarListedCompany`로 변환 |
| R-11 | 규모 기준 값은 BigInt 비교(5×T가 `MAX_SAFE_INTEGER`를 넘을 수 있음) — Number 곱 금지 | `tax-utils.ts:312-319` 방식과 같은 취지 | ⑦ 테스트 |

미검증(확인 필요): 라우트 ⑭ 파라미터 경로(스키마 출력이 엔진까지 가는지)·`applyEvaluationCommittee`에 `taxpayerPerShareValuation=0`이 들어갈 때의 경고 문구(blocked 시 `out_of_range_below` 경고가 사이드바에 노출되는지 — 계산 결과에는 무영향)·store normalize가 `selection` 키를 보존하는지(Plan §6.3 ①②③ 항목).
