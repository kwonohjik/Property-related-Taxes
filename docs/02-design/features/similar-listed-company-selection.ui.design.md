# 유사상장법인 자동 선정 — UI 설계

> **Date**: 2026-12-17 · **단계**: Design (UI) · **Plan**: [docs/00-pm/similar-listed-company-selection.plan.md](../../00-pm/similar-listed-company-selection.plan.md) (§1·§3·§4 Q-1~Q-4·§5 D-1~D-7·§6.3~6.5 확정 — 재론 없음)
> **짝 문서**: [similar-listed-company-selection.engine.design.md](similar-listed-company-selection.engine.design.md) — 타입·필드명은 그 §1·§2 채택(2026-12-17 대조 완료: `roe`·`sales`·`verdicts`·`status`). 엔진 문서가 바뀌면 §2·§3만 맞춘다
> 코드·테스트는 건드리지 않았다(Design 전용).

---

## 1. 실측 결과 (추정 없음 — file:line)

| 질문 | 결과 | 근거 |
|---|---|---|
| v2 카드 폼 상태는 어디 있나 | 별도 store 필드가 아니다. `EstateItem.unlistedStockValuationV2`(상속 `estateItems`·증여 `giftItems`/`stockItems`·주식평가 도구 `stockItems`) 안의 `evaluationCommittee.similarListed` | `components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card.tsx:430-436`(EvaluationCommitteeToggle에 `input.evaluationCommittee` 전달) · `lib/tax-engine/types/unlisted-stock-valuation.types.ts:197` |
| ③ normalize가 모르는 키를 지우나 | **지우지 않는다.** 복원 경로는 Date 필드만 되살린다. `reviveBySpec`이 `{ ...value }`로 펼쳐 알 수 없는 키를 보존하고, `evaluationCommittee`는 `UNLISTED_V2_DATE_FIELDS`에 없다. 새 `selection` 안에 Date가 없으므로 목록 추가 불필요 | `lib/calc/unlisted-v2-restore-dates.ts:61-70`(목록)·`:77-86`(`reviveBySpec`)·`:89-91`; 호출: `components/calc/inheritance/normalize-restored-form-dates.ts:52` · `lib/stores/calc-stock-valuation-store.ts:39`. `lib/stores/`에서 `evaluationCommittee`를 읽는 곳 없음(grep 0건) |
| ④ API 변환이 객체를 건드리나 | 건드리지 않는다. 상속 `estateItems: input.estateItems` 그대로, 증여는 `withoutBoIdentity`·`withoutRcForm`·`withoutRcIdentity`·`resolveActiveUnlistedValuation` 매핑뿐(`evaluationCommittee` 무관) | `lib/calc/inheritance-api.ts:70` · `lib/calc/gift-api.ts:63-70` |
| ⑭ route | 상속은 `injectSavingsAccrualForItems(parsedData.estateItems …)`로 **Zod 파싱 결과**를 그대로 넘긴다. 증여도 같은 주입만 | `app/api/calc/inheritance/route.ts:79-83` · `app/api/calc/gift/route.ts:83-85` |
| **침묵 stripping 지점** | **⑫ Zod가 유일하다.** `similarListed: z.object({...})`는 기본 strip이라 `selection`·`companies` 외 키를 응답 전에 버린다. 새 필드를 여기 안 넣으면 UI·⑧은 통과하고 서버가 직접 입력 값으로 계산(또는 400) | `lib/validators/unlisted-stock-valuation-v2.schema.ts:292-303` |
| ⑧·⑫ 오류 함수 | 같은 `similarListedInputError`를 호출. **`companies.length < 1`이면 오류**라 자동 선정 모드(직접 입력 `companies`가 비어 있음)는 이 함수를 그대로 못 쓴다 | `lib/calc/inheritance-validate-unlisted.ts:415-418` · `unlisted-stock-valuation-v2.schema.ts:476-481` · `lib/tax-engine/property-valuation/similar-listed-comparison.ts:85-91` |
| 결과 패널이 엔진 예외를 삼키나 | 삼킨다. `evaluateUnlistedStockV2`가 던지면 `EvaluationCommitteeResultPanel`이 `null`을 돌려 결과 카드가 통째로 사라진다 | `UnlistedStockV2Card.tsx:456-464` |
| 기존 폐기 판정 | `hasSimilarListedData`는 직접 입력 값만 본다. 부모 토글이 이 함수를 불러 OFF 확인 Dialog를 띄운다 | `SimilarListedComparisonFields.tsx:238-246` · `EvaluationCommitteeToggle.tsx:70` |
| `DecimalInput`에 aria-label 없음 | props = `value·onChange·placeholder·disabled·unit·className·thousandSeparator·id·data-testid·data-field`. 접근성 이름을 줄 수 없다 | `components/calc/inputs/DecimalInput.tsx:18-32` |
| `DecimalInput` 숫자 왕복 함정 | `parseDecimal("0.")`=0 → `String(0)`=`"0"`으로 되돌아와 점이 사라진다(0.06을 못 친다). 숫자 state에 `DecimalInput`을 물리는 기존 호출처(`HeirAllocationInput.tsx:261` 등)는 소수 앞자리를 쓰지 않는 필드뿐 | `lib/calc/number-parse.ts:22-26` |

---

## 2. 폼 상태 타입 (엔진 설계 §1·§2 채택 — 새 타입을 만들지 않는다)

폼 값 = 엔진 입력 객체 그대로(별도 FormData 없음). `SimilarListedComparisonInput`(`similar-listed-comparison.ts:35-43`)에 `selection?: SimilarListedSelectionInput`이 붙는다.

- 자동 모드: `selection.target { industryCode, totalAssets, sales, netIncome(음수 가능), fiscalMonths }` · `selection.candidates[] { name, industryCode, roe: string, totalAssets, sales, perShareOrdinaryIncome, perShareNetAsset, avgClosingPrice?, generalCriteriaMet, excludedEntity }`. 자동 모드에서 `companies`는 **반드시 `[]`**(`selection`+`companies≥1`은 ⑧·⑫ 오류).
- **모드는 필드로 저장하지 않는다**: `mode = value.selection ? "auto" : "direct"` 파생. `inputMode` 필드·`useState` 미러링 없음(①②③ 지점이 늘지 않고 저장·복원·이력 재개가 자동으로 맞는다).
- **`roe`는 문자열**(엔진 §1.1) → `DecimalInput`(`value: string`)에 그대로 물린다. 숫자 state였다면 `0.`을 치는 순간 점이 사라진다(§1 표 마지막 행).
- 평가대상 1주당 경상이익·1주당 순자산가액(`targetPerShare*`)은 **두 모드 공용**(엔진 §2 — 선정 모드에서도 필수). 상수는 엔진 export import(`SIMILAR_LISTED_MAX_CANDIDATES` 30 · `SIMILAR_LISTED_UNVERIFIED_DIVISION` 등) — UI에 30·"95" 리터럴 금지.

### 2.1 음수 자본이익률 입력 방법 — `DecimalInput`에 `allowNegative` 추가(공용·additive)

문제: `DecimalInput`은 `/[^0-9.]/g`로 `-`를 지운다(`DecimalInput.tsx:60-65`). 엔진·Zod는 `"-0.01"`을 허용(`^-?\d{1,2}(\.\d{1,8})?$`)하므로 입력 방법이 없으면 음수 후보가 조용히 입력 불가가 된다.

| 안 | 내용 | 평가 |
|---|---|---|
| **A(채택)** | `DecimalInput`에 `allowNegative?: boolean`(기본 false) 추가. `CurrencyInput.tsx:58`의 같은 이름 prop과 일관. true면 선행 `-` 1개만 보존(`^-` 외 `-` 제거) · `-.`→`-` 정리 · 전이 상태 `"-"`·`"-0."` 허용 | 공용 수정이지만 기본값이 현행 동작 |
| B | 이 칸 전용 native `<input>` + 자체 sanitize | 소수 처리·select-on-focus·스타일을 복제 — Simplicity 위반, 기각 |

**영향 범위 실측**: `<DecimalInput` 사용 파일 158개(`grep -rln "<DecimalInput" components app lib --include=*.tsx`). 새 prop은 **optional·기본 false**라 158곳 모두 코드·동작 불변(호출부 수정 0). 기존 테스트 중 DecimalInput을 직접 다루는 것은 `__tests__/components/fb-deduction-rate-decimal-input.test.tsx` — 무수정 통과가 회귀 기준. 같은 PR에서 `"aria-label"?: string`도 optional로 추가(후보 칸 접근성 이름 — 현재 props에 없음 `DecimalInput.tsx:18-32`). 새 테스트 `__tests__/components/decimal-input-allow-negative.test.tsx`(§7). `roe`가 `"-"`·`"-."`처럼 미완성이면 엔진 `invalid_input`(throw 없음) → 결과표 사유 박스 + ⑧ 형식 오류.

## 3. 엔진 계약에 대한 UI 의존 (엔진 설계 §2~§3과 대조 — 모두 충족)

1. **막힘 = 예외가 아니라 데이터**: 엔진 R-2가 `selectSimilarListedCompanies`를 total 함수로 정해 결과 카드가 사라지지 않는다(§1 「결과 패널이 엔진 예외를 삼키나」 해소). blocked면 `rows=[]`·`comparisonValue 0`이므로 **UI는 `selection.status==="blocked"`일 때 기존 비교평가표를 렌더하지 않는다**(0원 표 노출 방지).
2. ⑧·⑫는 같은 `similarListedInputError`(엔진 §3).
3. UI가 쓰는 echo: `verdicts[]`(`entityOk`·`generalOk`·`positiveOk`·`scaleAssetsOk`·`scaleSalesOk`·`industryOk`·`matchedPrefixLen`·`side`·`rank`·`selected`·`rejectCode`), `appliedLevelLabel`, `target.roeText`, `status`·`blockedReason`·`blockedMessage`·`tiedNames`, `singleSelection`, `capApplied`, `unverifiedDivision95`. 탈락 사유는 `rejectCode` → `Record<SimilarListedRejectCode,string>`(`satisfies`)로 한국어 매핑 — 코드가 늘면 tsc가 잡는다.
4. 선정된 법인의 `rows`는 기존 `SimilarListedComparisonResult.rows`와 같은 모양 → `SimilarListedComparisonResultTable`을 **수정 없이** 재사용(`similar-listed-row-*` testid 유지).
5. **막힘 문구는 엔진 `blockedMessage`를 그대로 표시**(⑧ 오류와 같은 문자열 — 한 곳에서만 만든다). 동률 문구 두 종류(`tie_equal_to_target`·`tie_at_boundary`)는 후보 이름을 포함한다.

---

## 4. 컴포넌트 트리·파일·줄 수

```
EvaluationCommitteeToggle (253, 수정 0)           // :70이 부르는 hasSimilarListedData만 확장(Fields 파일 안)
└ SimilarListedComparisonFields (246 → ≈330)      // 모드 라디오·모드 전환 Dialog 추가, 직접 입력 표는 그대로
   ├ [mode=direct] 기존 1주당 2칸 + 표 (testid 전부 유지)
   └ [mode=auto]  SimilarListedSelectionFields (신규 ≈260)
        ├ ToneCard tone=sky  「평가대상 법인 (직전 사업연도)」  ← 칸 5개
        ├ SimilarListedCandidateCard × n (신규 ≈210)      // 후보 1개 = 카드 1개
        ├ 「+ 후보 추가」 / 후보 수 n/30
        └ (공용) TargetPerShareFields (신규 ≈45, 두 모드가 같은 컴포넌트 사용)
EvaluationCommitteeResultCard (188 → ≈196)        // :130 위에 선정표 1줄 추가
├ SimilarListedSelectionResultTable (신규 ≈230)
└ SimilarListedComparisonResultTable (94, 수정 0)
similar-listed-selection-form.ts (신규 ≈55)       // EMPTY_*·hasSelectionData·후보 수 상수 re-export (컴포넌트 순환 방지)
```

모든 파일 ≤700(최대 ≈330). `UnlistedStockV2Card.tsx`(497)·`EvaluationCommitteeToggle.tsx`는 거의 무변경.

### 4.1 UI 순서 = 엔진 순서
`입력 방식 라디오 → [자동] 평가대상(선정용) → 후보(제외·일반·규모·업종·자본이익률 순) → 평가대상 1주당 2칸(§21 비교용)`. 직접 입력은 기존 그대로(1주당 2칸 → 표). 1주당 2칸은 `TargetPerShareFields` 한 컴포넌트를 두 모드가 각자 자리에 렌더(라벨·aria 불변: `평가대상 1주당 경상이익`·`평가대상 1주당 순자산가액`).

### 4.2 입력 방식 라디오 (신규)
`RadioCardGroup` `name="similar-listed-input-mode"` · `tone="emerald"` · `layout="inline"` · `aria-label="유사상장법인 입력 방식"` · `data-testid="similar-listed-sel-mode"`.

| value | label | 옵션 testId |
|---|---|---|
| `direct` | 직접 입력 | `similar-listed-sel-mode-direct` |
| `auto` | 후보에서 자동 선정 | `similar-listed-sel-mode-auto` |

`description` 없음(안내 문구 최소화 — 지난 결정). 위치 = ToggleCard(`유사상장법인 주가 비교평가액 계산`) 펼침 영역 맨 위, 모드 의존 필드 직전.

### 4.3 모드 전환 폐기 Dialog (기존 패턴 복제 — `SimilarListedComparisonFields.tsx:202-232`)
- 전환 시 **버려지는 쪽**에 입력이 있으면 Dialog, 없으면 즉시 전환(`window.confirm` 금지).
  - direct→auto: `companies.some(입력 있음)`이면 Dialog. 확정 시 `{...value, companies: [], selection: EMPTY_SELECTION}`.
  - auto→direct: `hasSelectionData(selection)`이면 Dialog. 확정 시 `{...value, selection: undefined, companies: [{...EMPTY_COMPANY}]}`.
  - 공용 `targetPerShare*` 2칸은 **보존**(버려지지 않음 → 판정에서 제외).
- 대기 모드는 Dialog용 `useState<"direct"|"auto"|null>`(UI 일시 상태 — store 미러링 아님). 라디오 값은 `value.selection` 파생이라 취소하면 그대로 남는다.
- 문구: 제목 `입력 방식 전환` · 본문 직접→자동 `직접 입력한 유사상장법인 정보가 폐기됩니다. 계속 진행할까요?` / 자동→직접 `자동 선정용 평가대상·후보 입력이 폐기됩니다. 계속 진행할까요?` · 버튼 `취소 (입력 유지)` / `폐기 후 전환`(rose, 기존과 같은 클래스).
- testid: `similar-listed-sel-mode-discard-dialog` · `-cancel` · `-confirm`. 기존 `similar-listed-discard-*`(토글 OFF용)는 그대로.
- **부모 OFF 폐기 판정(필수 수정)**: `hasSimilarListedData`(`SimilarListedComparisonFields.tsx:238-246`)는 `targetPerShare*`·`companies`만 본다 → 자동 모드에서 `selection`만 입력된 채 토글을 끄면 확인 없이 `onChange(undefined)`로 날아간다. `|| (v.selection !== undefined && hasSelectionData(v.selection))`를 추가한다. 부모 `EvaluationCommitteeToggle.tsx:70`은 이 함수를 이미 호출하므로 부모 수정은 0이다(테스트 §7-9로 고정). `hasSelectionData` = 대상 5칸 중 하나라도 기본값(월수 12)과 다름·0 아님·비어 있지 않음, 또는 후보 중 이름·코드·`roe`·금액 5칸·`avgClosingPrice`·토글 둘 중 하나라도 입력됨.

### 4.4 평가대상 카드 (`ToneCard tone="sky" title="평가대상 법인 — 직전 사업연도"`)
면적·규모 성격이라 sky. 칸은 `FieldCard`(+`className="grid gap-1.5"`로 라벨 위·입력 아래 — `FieldCard.tsx:55-60` 주석대로 className이 flex를 대체), 데스크톱 `grid sm:grid-cols-2 gap-3`.

| 라벨 | 위젯 | aria-label | testid | 비고 |
|---|---|---|---|---|
| 업종코드 | native text, `inputMode=numeric` `maxLength=5`, 숫자만 | 평가대상 업종코드 | `similar-listed-sel-target-code` | hint `세세분류 5자리`. 앞 2자리 `95`면 FieldCard `warning`에 한 줄: `중분류 95(소비자용품 수리업)는 소분류까지만 적용합니다 — 해당 여부 확인 필요`(입력값 앞 2자리 = 엔진 `SIMILAR_LISTED_UNVERIFIED_DIVISION`이면 화면이 즉시 판정 — 입력 중 표시. 결과표는 echo `unverifiedDivision95` 사용) |
| 자산총계 | `CurrencyInput hideUnit` | 평가대상 자산총계 | `…-target-assets` | 직전 사업연도 재무상태표(V-4 — 순자산가액용 `bsTotalAssets` 재사용 안 함) |
| 매출액 | `CurrencyInput hideUnit` | 평가대상 매출액 | `…-target-sales` | |
| 당기순이익 | `CurrencyInput allowNegative hideUnit` | 평가대상 당기순이익 | `…-target-net-income` | hint `손실이면 -를 붙여 입력` |
| 사업연도 월수 | `CurrencyInput hideUnit`(정수 1~12) | 평가대상 사업연도 월수 | `…-target-months` | FieldCard `unit="개월"`, 초기값 12. hint `1년 미만이면 월수 입력(자본이익률을 12개월로 환산)` |

자동 계산 박스(`TONE.sky.chip`, testid `similar-listed-sel-target-rate`): `평가대상 자본이익률 = 당기순이익 ÷ 자산총계 × (12 ÷ 월수) = 0.0000`(소수 4자리, 자산총계 ≤0이면 미표시). 계산은 `useMemo` 안에서 엔진 export 함수 호출(복제 금지).

### 4.5 후보 입력 — **후보 1개 = 카드 1개** (넓은 표 기각)
기각 사유: 후보당 입력 칸 8개 + 토글 2개 = 10열. 표로 두면 `min-w` ≥ 70rem 가로 스크롤이라 모바일에서 한 행을 보려면 좌우로 계속 밀어야 하고, 기존 표가 쓰는 헤더-행 대응이 스크롤 중 사라져 스크린리더·키보드 이동(Tab 순서)도 불리하다. 카드는 라벨이 칸마다 붙고 토글(`ToggleCard`)이 자연스럽게 들어간다. 단점(30개면 길다)은 카드 헤더에 요약을 넣어 접어 둘 수 있게 하지 않고 — 결과 표가 한눈 요약을 맡는다(단순성 우선).

`SimilarListedCandidateCard`: 외곽 `rounded-md border` + `TONE.emerald.card`(정적 소스), `data-testid="similar-listed-sel-candidate-{i}"`.
- 헤더: `후보 {i+1}` + 법인명 입력(native text, aria `후보 {i+1} 법인명`, `…-name-{i}`) + 우측 `삭제`(기존 rose 텍스트 버튼 패턴, aria `후보 {i+1} 삭제`, `…-remove-{i}`, 후보 1개일 땐 숨김).
- 본문 순서 = 엔진 판정 순서(§3 알고리즘): ① 토글 2개 → ② 일반기준 ㉳용 1주당 2칸 → ③ 규모 2칸 → ④ 업종·자본이익률 → ⑤ 종가평균.
  모바일 `grid-cols-1`, `sm:grid-cols-2`, `lg:grid-cols-4`(토글 행은 `sm:grid-cols-2`).

| 순 | 위젯 | 라벨(FieldCard) | aria-label / ToggleCard title | testid | 톤·비고 |
|---|---|---|---|---|---|
| ① | `ToggleCard size="sm"` | — | `후보 {n} 선정 제외 법인(집합투자기구·SPAC·지주회사 등)` | `…-excluded-{i}` | `tone="rose"`(지정 정보), 기본 OFF, `lawLinks` 없음 |
| ① | `ToggleCard size="sm"` | — | `후보 {n} 일반기준(㉮~㉲) 충족` | `…-general-{i}` | `tone="violet"`(자격 정보), 기본 OFF |
| ② | `CurrencyInput` | 1주당 경상이익 | `후보 {n} 1주당 경상이익` | — | hint 없음(㉳ 양수는 결과표가 알림) |
| ② | `CurrencyInput` | 1주당 순자산가액 | `후보 {n} 1주당 순자산가액` | — | |
| ③ | `CurrencyInput` | 자산총계 | `후보 {n} 자산총계` | — | |
| ③ | `CurrencyInput` | 매출액 | `후보 {n} 매출액` | — | |
| ④ | native text 5자리 | 업종코드 | `후보 {n} 업종코드` | `…-code-{i}` | |
| ④ | **`DecimalInput allowNegative`** | 자본이익률 | `후보 {n} 자본이익률` | `…-rate-{i}` | `FieldCard hint="비교요소일람표 값(소수 8자리 이하)"`. `value={c.roe}` `onChange={(v)=>set({roe:v})}` — 문자열 그대로(숫자 변환 없음). `allowNegative`·`aria-label` prop은 §2.1(공용 additive). FieldCard `htmlFor` 연결은 라벨 텍스트가 후보마다 같아 `getByLabel` 모호 → 비권장 |
| ⑤ | `CurrencyInput` | 2개월간 종가평균액 | `후보 {n} 2개월간 종가평균액` | — | hint `선정된 법인만 필수` |

버튼 `+ 후보 추가`(`similar-listed-sel-add`, 기존 `similar-listed-add`와 같은 스타일, `n/30` 표기, 30개면 숨김). `placeholder`는 모두 빈 값 또는 형식 설명 문구(숫자 예시 금지 — `CurrencyInput placeholder=""`는 기존 표 방식).

### 4.6 안내 문구 (최소)
- 입력부: 위 hint·warning만. 기존 직접 입력 하단 문장(`SimilarListedComparisonFields.tsx:193-196`)은 **직접 입력 모드에만** 남긴다(자동 모드에서는 모순).
- 결과표 머리 캡션 **1줄**: `일반·규모기준을 충족한 법인 중 세세분류부터 순차로 2개 이상을 고르고, 자본이익률이 가까운 상위 2·하위 2개를 선정합니다 (평가심의위원회 운영규정 §19·§20)`.

---

## 5. 결과: `SimilarListedSelectionResultTable`

위치: `EvaluationCommitteeResultCard.tsx:130` 바로 위(선정표 → 기존 비교평가표 순). 렌더 조건 `result.similarListed?.selection` 있을 때만(엔진 §2 `SimilarListedComparisonResult.selection`) — 직접 입력 결과는 변화 없음. 톤 `emerald`(결과 카드 안), 막힘 박스는 `rose`. `status==="blocked"`이면 **선정표 대신 막힘 박스**를 쓰고 기존 비교평가표(`SimilarListedComparisonResultTable`)는 렌더하지 않는다(엔진이 `rows=[]`·값 0을 주므로 0원 표가 뜨는 것 방지).

**상단 요약**(selected): `적용 업종 단계 {appliedLevelLabel} · 선정 {k}개 · 평가대상 자본이익률 {target.roeText}`(`similar-listed-sel-level`, `…-target-rate-result`). `singleSelection`이면 요약에 `1개 선정(운영규정 §20① 단서)` 병기.

**표**(`overflow-x-auto`, 비율 칸 `text-right font-mono tabular-nums whitespace-nowrap`). 열은 `verdicts[]` 불리언에 1:1:

| 열 | 내용(엔진 필드) | 셀 testid |
|---|---|---|
| 법인명 | `name`(빈 값은 `후보 n`) | `similar-listed-sel-row-{i}` (tr) |
| 업종 | `matchedPrefixLen` 5·4·3·2 → `세세분류`·`세분류`·`소분류`·`중분류`, 0 → `불일치` | `…-industry-{i}` |
| 일반기준 | `generalOk && positiveOk` → `○`/`×` | `…-general-r-{i}` |
| 규모기준 | `scaleAssetsOk && scaleSalesOk` → `○`/`×` | `…-scale-{i}` |
| 제외 | `entityOk`가 false면 `해당`, true면 `—` | `…-excluded-r-{i}` |
| 자본이익률 | `roeText`(정규화 echo) | `…-rate-r-{i}` |
| 결과 | `selected`: `side` 상위/하위 + `rank` → `상위 선정`·`하위 선정` · 아니면 `rejectCode` 라벨 | `…-result-{i}` |

기호만으로 의미를 싣지 않는다: `○`/`×` 셀에 `aria-label="충족"/"미충족"`. 결과 셀은 `TONE[tone].badge`: 선정=emerald, 탈락=slate.
`rejectCode` 라벨(`Record<SimilarListedRejectCode,string>` + `satisfies`): `excluded_entity` 선정 제외 법인 · `general_criteria` 일반기준 미충족 · `non_positive_metrics` 1주당 경상이익·순자산가액이 양수 아님 · `scale_assets` 자산총계 5배 초과 · `scale_sales` 매출액 5배 초과 · `industry` 업종 불일치 · `not_in_level` 적용 단계 밖 · `rank_out` 상·하위 2위 밖 · `tie_blocked` 자본이익률 동률.

**막힘 상태**(엔진 `status="blocked"` — throw 없음, `rows=[]`·값 0). 박스는 rose·`role="alert"`·`data-testid="similar-listed-sel-blocked"`·`data-reason={blockedReason}`, 본문은 **`blockedMessage` 그대로**(⑧ 오류와 같은 문자열 — UI에서 문구를 새로 쓰지 않는다):

| `blockedReason` | 추가 표시 | 비고 |
|---|---|---|
| `tie_equal_to_target` · `tie_at_boundary` | 문구 안에 후보명 포함. `tiedNames`가 있으면 아래 선정표에서 해당 행의 결과 셀을 `자본이익률 동률`로 강조 | 문구 끝이 이미 「직접 입력으로 유사상장법인을 고르세요」 |
| `no_candidate` | (선정표 아래 같이 표시) 후보별 탈락 사유로 왜 0개인지 확인 | §18①4호 불충족 |
| `invalid_input` | 선정표 없음(검증 불가) | 입력 중간 상태 — 박스만 |

blocked일 때도 `verdicts`가 있으면 선정표는 **그대로 그린다**(`tie_blocked`·`non_*` 사유가 보여야 사용자가 입력을 고친다). `invalid_input`만 표 생략. 동률 박스에서 「직접 입력」으로 바로 가는 버튼은 만들지 않는다(안내 최소화 — 라디오가 바로 위에 있음).
`unverifiedDivision95`이면 표 하단 caption 1줄: `평가대상 업종코드 95는 소분류까지만 적용했습니다 — 소비자용품 수리업 해당 여부 확인 필요`(`similar-listed-sel-note-95`). `capApplied`(45·46·47·95)는 요약에 `(도·소매·소비자용품 수리업 — 소분류까지)` 병기.

---

## 6. 14 동기화 지점

| # | 지점 | 할 일 | 증거·위치 |
|---|---|---|---|
| ① | 폼 상태 타입 | `SimilarListedComparisonInput.selection?` + 엔진 문서 §1 타입(`SimilarListedSelectionInput` 등) | `similar-listed-comparison.ts:35-43` |
| ② | initial | `EMPTY_SELECTION`(대상 월수 12·후보 1행) · 직접 입력 `DEFAULT_INPUT`은 그대로 | `SimilarListedComparisonFields.tsx:30-41` → `similar-listed-selection-form.ts` |
| ③ | normalize | **변경 없음**(Date 없음·키 보존) | `unlisted-v2-restore-dates.ts:77-86` · 호출 `normalize-restored-form-dates.ts:52` |
| ④ | API 변환 | **변경 없음**(객체 통과) — 단 증여 `.map(...)` 체인이 `evaluationCommittee`를 안 건드림을 테스트로 고정 | `inheritance-api.ts:70` · `gift-api.ts:63-70` |
| ⑤ | UI 위젯 | §4 | — |
| ⑥ | 사이드바 | 해당 없음(계산기 내부 값) | — |
| ⑦ | 결과 카드 | §5 | `EvaluationCommitteeResultCard.tsx:130` |
| ⑧ | validate | 선정 오류 분기(엔진 `similarListedInputError` 확장) — UI 통과↔차단 모순 방지 | `inheritance-validate-unlisted.ts:415-418` |
| ⑨⑩⑪ | 양도세 전용 | 해당 없음 | — |
| ⑫ | Zod | `similarListed` 객체에 `selection` + 후보 배열(≤30)·엔진 문서 §3.3 그대로(`roe: z.string()`·`sales`) — superRefine 무변경(함수가 의미 검증) | `unlisted-stock-valuation-v2.schema.ts:292-303` · `:476-481` |
| ⑬ | body spread | 변경 없음(`estateItems` 통째 전송) | `inheritance-api.ts:70` |
| ⑭ | route 매핑 | 변경 없음(Zod 파싱 결과 통과) — ⑫ 누락이 곧 침묵 stripping | `route.ts:79-83` |

**3중 패턴**: 자동 모드에는 UI display fallback이 없다(빈 값은 ⑧이 막는다) — 월수 12만 초기값. 자동 안분·보정 금지: 후보 종가평균·1주당 값이 빈 채 선정되면 ⑧이 오류로 막는다(Plan D-7).

---

## 7. 테스트

**컴포넌트** (`__tests__/components/calc/SimilarListedSelection.test.tsx`, jsdom `.test.tsx`; 기존 `SimilarListedComparison.test.tsx` 무수정 통과가 회귀 기준)
1. 라디오 기본 = 직접 입력, 기존 `similar-listed-company-*` 4행 testid 유지.
2. 값 있는 직접 입력 → 자동: Dialog 표시·`onChange` 미호출 → 취소(입력 유지) → 확정 시 `{companies: [], selection: …}`. 값 없으면 Dialog 없이 전환.
3. 자동 → 직접도 같은 방식, `targetPerShare*`는 보존.
4. 후보 추가/삭제·30개에서 추가 버튼 사라짐·1개일 때 삭제 숨김.
5. `DecimalInput`에서 `0.0645`를 한 글자씩 입력해도 `"0.0645"` 문자열이 그대로(점 소실 회귀 방지). 후보 칸에서 `-0.01`·`-`·`-.` 입력이 보존된다. 별도 `__tests__/components/decimal-input-allow-negative.test.tsx`: 기본(`allowNegative` 없음)은 `-`가 지워지고(기존 동작) `allowNegative`면 선행 `-` 1개만 남음 · 중간 `-` 제거 · `aria-label` 전달.
6. 후보 토글 기본 OFF·톤 클래스 유지(OFF에도 `bg-{tone}-50/70`).
7. 평가대상 코드 앞 2자리 95 → warning 한 줄·월수 입력 시 자본이익률 박스 값 갱신(음수 당기순이익 포함).
8. 결과표: 6후보 렌더(상위/하위 배지·탈락 사유 라벨), blocked(`tie_equal_to_target`·`tie_at_boundary`·`no_candidate`·`invalid_input` 각 1건)에서 `blockedMessage` 정확 일치(`role="alert"`·`data-reason`)·**비교평가표 미렌더**, `unverifiedDivision95` caption, 결과 카드가 `selection` 있을 때만 선정표를 비교평가표 **위에** 렌더(DOM 순서).
9. 부모 OFF: `selection`만 입력된 상태에서도 폐기 Dialog가 뜬다(`hasSimilarListedData` 확장).
10. `rejectCode` 라벨 `Record<SimilarListedRejectCode,string>` 누락은 tsc가 잡는다(`satisfies`) — 별도 런타임 테스트 불필요.

**E2E** (`e2e/inheritance-unlisted-similar-listed-selection-textbook.spec.ts`, 기존 `inheritance-unlisted-similar-listed-textbook.spec.ts:36-60`의 진입부 재사용)
- 교재 유형 ⓐ(Plan §3): 평가대상 자본이익률 0.06 → 자산총계 1,000,000,000 · 매출액 2,000,000,000 · 당기순이익 60,000,000 · 월수 12 · 업종코드 6곳 모두 같은 5자리.
- 후보 6개(모두 일반기준 ON·제외 OFF·자산총계·매출액은 평가대상의 5배 이하): C .11 · B .10 · A .08 · D .05 · E .03 · F .02.
- 선정될 4개(A·B·D·E)에 **기존 교재 사례 숫자**를 매핑 → 기대 결과를 새로 계산하지 않고 재사용: A=F(1,957/296/7,506), B=I(725/309/2,881), D=J(6,244/3,628/23,057), E=K(650/182/987) (종가평균/1주당 경상이익/1주당 순자산가액). C·F는 임의 양수(종가평균 비움 — 탈락이라 필수 아님을 확인).
- 단언: `similar-listed-sel-level`=세세분류 · 행 결과 `상위 선정`(A·B)·`하위 선정`(D·E)·C·F `상·하위 2위 밖` · 비교평가표 `similar-listed-row-*` 4행의 비율 10.06·12.17·1.20·25.55, 합계 52,609 · 평균 13,152 · 최소 평가액 23,065 · 비교평가액 23,065(`similar-listed-sum/average/minimum/comparison-value`).
- ※ 위 기대값은 **A·B·D·E를 교재 F·I·J·K 값으로 넣었을 때** 기존 anchor(`similar-listed-comparison.anchor.test.ts`)와 같은 입력이 되므로 성립한다. 엔진 Pre-Do anchor 실측 전 확정 아님.
- 추가 E2E 2건: ① 동률(B와 같은 .10 후보 추가) → `similar-listed-sel-blocked`(`data-reason=tie_at_boundary`)·비교평가표 없음·계산 차단 ② 모드 전환 Dialog(취소 시 입력 유지). 음수 자본이익률은 컴포넌트 테스트로만(E2E 생략).
- `fillCurrency`는 `getByLabel(label,{exact:true})`를 쓰므로 위 aria-label이 후보마다 유일해야 한다(`후보 {n} …` 접두 필수).

---

## 8. 플랜과의 불일치·열린 항목

| # | 항목 | 내용 |
|---|---|---|
| C-1 | 플랜 §6.4 「후보 표」 | **표 대신 카드 목록**으로 설계(§4.5 사유). 결과 표는 표 그대로. |
| C-2 | 플랜 §6.3 ④·⑭ 「확인 필요」 | 실측으로 **변경 없음** 확정(§1) — 엔진 문서 §3.3 말미의 「⑭ 미확인」도 해소: `route.ts:79-83`이 Zod 결과 통과. 침묵 stripping 위험은 ⑫ 한 곳. |
| C-3 | 막힘 문구 | 지시 문구 「자본이익률이 같은 법인이 있어 자동 선정할 수 없습니다 — 직접 입력으로 고르세요」는 **엔진 `blockedMessage`(후보명·상위/하위 위치 포함, 같은 취지)로 대체** — 문구 단일 소스(⑧↔UI) 유지. 0개(no_candidate)도 동일. |
| C-4 | 공용 `DecimalInput` 수정 | `allowNegative`·`aria-label` additive 2건(기본값=현행, 158개 사용 파일 무영향 — §2.1). 반대 시 대안 B(전용 native input)는 중복 비용이 커서 비권장. |
| C-5 | 1주당 2칸 위치 | 자동 모드는 후보 뒤(엔진 순서). 직접 입력 위치는 기존과 동일. 두 모드 공용 `TargetPerShareFields` 컴포넌트. |
| V-UI-1 | 일람표 자본이익률 음수 존재 | 입력은 가능(`allowNegative`). 실제 일람표에 음수 값이 나오는지는 확인 필요(없어도 무해). |
| V-UI-2 | 95 경고 | 입력 중에는 화면 즉시 판정, 결과표는 echo — 같은 엔진 상수 사용(불일치 없음). |

Do 순서 제안: 엔진(타입·상수·anchor) → `DecimalInput` additive prop + 테스트 → `similar-listed-selection-form.ts` → 입력 컴포넌트 → 결과표 → 컴포넌트 테스트 → E2E → `ui-engine-sync-checker`(⑫ 우선).
