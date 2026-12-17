# 비상장주식 PDF 자동 입력 — 엔진 설계

- 작성: 2026-12-17 · 출처 계획서: [unlisted-stock-pdf-auto-valuation.plan.md](../../00-pm/unlisted-stock-pdf-auto-valuation.plan.md) (D-1~D-9 확정 — 이 문서에서 다시 열지 않는다)
- UI 설계(`unlisted-stock-pdf-auto-valuation.ui.design.md`)는 **이 문서의 이름을 그대로 쓴다**(§1 이름 계약). 이름을 바꾸려면 이 문서를 먼저 고친다.
- 모든 file:line은 2026-12-17 워크트리에서 grep·Read로 확인했다. 확인하지 못한 것은 「확인 필요」+V-n으로 적었다. 줄 번호는 착수 시 재확인.
- 엔진 변경은 PR-0b·PR-0c **둘뿐**이다. PR-2·3·4는 `lib/tax-engine/**` diff 0이어야 한다(PR마다 확인).

## Context

사용자가 신고서·재무제표 PDF(스캔 포함)를 올리면 LLM이 숫자·사실을 **읽기만** 하고, 칸 배치는 결정론 규칙, 세무 판단은 사용자 질문, 계산은 기존 엔진(`evaluateUnlistedStockV2`)이 한다.
엔진은 두 곳만 새로 배운다 — ①자산 행별 §55① 후단 장부가액 하한(D-7·PR-0b) ②③ 유보금액 행별 합산(D-8·PR-0c).

## 1. 이름 계약 (UI가 소비하는 이름 전부)

### 1.1 엔진 타입·함수 (PR-0b·PR-0c)

| 이름 | 위치 | 형태 / 값 |
|---|---|---|
| `BookFloorJustification` | `lib/tax-engine/property-valuation/evaluation-delta.ts` | `"justified" \| "not_justified"` (정당한 사유 있음 / 없음 — D-11) |
| `BookFloorSpec` | 동상 | `{ statutoryBookAmount?: number; justification?: BookFloorJustification }` — `statutoryBookAmount` = §55① 장부가액(취득가액 − 감가상각누계, 정수 원 — V-11 ✅). 둘 다 미입력 = ⑧·⑫ 차단 |
| `EvaluationDeltaRow.bookFloor?` | 동상 | `BookFloorSpec` — **있으면 「법 §60③·§66 평가 자산」**, 없으면 지금과 같다 |
| `EvaluationDeltaResultRow` | 동상 | `EvaluationDeltaRow & { delta; bookFloorApplied?: true; enteredEvaluationAmount?: number }` — `EvaluationDeltaResult.assetRows/liabilityRows`의 원소 타입 |
| `isBookFloorRow(row)` | 동상 | 자산 행 + `assetValuationBasis === "supplementary"` (정정 — PR-0b 구현: 초판 「`bookFloor` 있음」. D-10 평가 방법과 두 속성이 같은 사실을 말하지 않게 평가 방법 하나로 판정) |
| `AssetValuationBasis` · `EvaluationDeltaRow.assetValuationBasis?` | 동상 | `"supplementary" \| "market" \| "other" \| "unset"` (§10.1 초안 이름 그대로 확정) |
| `hasSection55BookFloorRule(evaluationDate)` · `SECTION_55_BOOK_FLOOR_FROM` | `…/section-55-book-floor-era.ts`(신규) | 연혁 게이트 — `new Date(Date.UTC(2004, 0, 1))`, boolean (V-8 ✅) |
| `bookFloorIssue(row, valuationDateISO?)` · `validateBookFloorRows(rows, iso, itemName)` | `lib/calc/book-floor-validate.ts`(신규) | ⑧·⑫ 공용 leaf |
| `CorpTaxReservedTreatment` | `…/property-valuation/corp-tax-reserved.ts`(신규) | `"excluded_insurance_reserve" \| "excluded_allowance" \| "excluded_valued_asset" \| "included"` — 부표3 제2쪽 작성방법 3 ㉠/㉡/㉢/포함 (정정 — 4회차: 「반영됨/안 됨」 2값 `CorpTaxReservedReflection`을 대체) |
| `CorpTaxReservedRow` | 동상 | `{ rowId: string; accountName: string; endingBalance: number /*정수 원, 음수=△유보*/; treatment?: CorpTaxReservedTreatment }` |
| `UnlistedNetAssetCalculation.corpTaxReservedRows?` | `types/unlisted-stock-valuation.types.ts` | `CorpTaxReservedRow[]` — ③ 행별 필드 |
| `resolveCorpTaxReserved(raw)` | `corp-tax-reserved.ts` | `{ amount; source: "rows"\|"total"; rowsTotal; excludedTotal; rows: (CorpTaxReservedRow & { counted: boolean })[] }` (정정 — PR-0c 구현: 화면 합계 줄·별지 명세표용 `rowsTotal`·`excludedTotal` 추가) |
| `withResolvedCorpTaxReserved(raw)` | 동상 | `corpTaxReservedAmount`를 행 합으로 치환한 사본(행 없으면 같은 참조) — `withResolvedEvaluationDelta`의 짝 |
| `CORP_TAX_RESERVED_ROWS_MAX` | 동상 | `50` (화면·⑧·⑫ 공용 상수 — 법령 상한 아님) |
| `corpTaxReservedRowsIssue(rows)` · `validateCorpTaxReservedRows(rows, itemName)` | `lib/calc/corp-tax-reserved-validate.ts`(신규) | ⑧·⑫ 공용 leaf |

### 1.2 AI 파이프라인 (`lib/unlisted-stock-ai/` — 순수 모듈은 클라이언트도 import)

| 이름 | 위치 | 형태 / 값 |
|---|---|---|
| `UNLISTED_STOCK_AI_OPT_IN_ENV` | `access-guard.ts` | `"UNLISTED_STOCK_AI_DEV"` (값 `"1"`일 때만 연다 — D-5) |
| `checkUnlistedStockAiAccess()` | 동상 | `AccessGateResult`(1주택 `access-guard.ts`의 타입 재사용) |
| `isUnlistedStockAiEnabled()` | 동상 | `!!process.env.ANTHROPIC_API_KEY && checkUnlistedStockAiAccess().ok` — 서버 래퍼 페이지가 계산 |
| `StockValuationTool` prop | `components/calc/tools/StockValuationTool.tsx` | `pdfAiEnabled?: boolean` (기본 false) |
| `UNLISTED_AI_ROUTE` | `route-contract.ts` | `"/api/unlisted-stock-ai/extract"` |
| `UNLISTED_AI_LIMITS` | 동상 | `{ maxFiles; maxFileBytes; maxTotalBytes; maxTotalPages }` — **값은 V-2 후 확정**, 화면·서버 같은 상수 |
| `UnlistedAiDocKind` | 동상 | `"form3" \| "form15" \| "form50eul" \| "bs_fiscal" \| "bs_valuation" \| "income_stmt" \| "corp_info" \| "delta_data" \| "misc_notes" \| "other"` |
| `UnlistedAiErrorCode` | 동상 | `RATE_LIMITED \| FORBIDDEN \| INVALID_INPUT \| NOT_PDF \| FILE_TOO_LARGE \| TOO_MANY_PAGES \| AI_UNAVAILABLE \| EXTRACTION_FAILED \| AI_UPSTREAM_ERROR` |
| `UnlistedAiStreamEvent` | 동상 | `{type:"stage"; stage:"inspect"\|"classify"\|"extract"\|"crosscheck"\|"map"; done:number; total:number; label?:string}` \| `{type:"usage"; usage:UnlistedAiUsage}` \| `{type:"result"; data:UnlistedAiExtractResult}` \| `{type:"error"; code:UnlistedAiErrorCode; message:string}` |
| `UnlistedAiExtractResult` | 동상 | `{ documents; bundle; fragment; fieldSources; questions; findings; notices; usage }` (§4.6) |
| `UnlistedAiInputFragment` | 동상 | `UnlistedStockValuationInput`의 JSON-safe 부분집합(Date → `"YYYY-MM-DD"` 문자열) |
| `UnlistedAiSourceBadge` | 동상 | `{ label: string /*"199쪽 코드 06"*/; docKey: string; page: number; code?: string; textCheck: "match" \| "mismatch" \| "scan_unverified" }` |
| `fieldSources` | 동상 | `Record<fieldPath, UnlistedAiSourceBadge[]>` — `fieldPath` = 엔진 입력의 점·대괄호 경로(`fiscalYears[0].subCorporateTax` · `netAssetValueRaw.corpTaxReservedRows[<rowId>]`) |
| `UnlistedAiQuestionCode` | 동상 | `"J-1"…"J-12" \| "F-1"…"F-5"` |
| `UnlistedAiQuestion` | 동상 | `{ id; code; scope?:{fiscalYearIndex?; rowId?; findingId?}; prompt; kind:"choice"\|"amount"\|"choice_amount"; options?:{value;label}[]; basis:string; badges:UnlistedAiSourceBadge[] }` |
| `UnlistedAiAnswer` · `UnlistedAiAnswerMap` | 동상 | `{ choice?:string; amount?:number }` · `Record<questionId, UnlistedAiAnswer>` |
| `CrossCheckFinding` | `cross-check.ts` | `{ id; kind; severity:"mismatch"\|"info"; docRefs; expected?; actual?; diff?; message }` — `mismatch`마다 J-12 질문 1건 |
| `buildFragment(bundle, answers)` | `build-fragment.ts` | 순수 — `{ fragment; fieldSources; questions; notices; blocked:boolean }`. **서버(답 `{}`)와 클라이언트(답 입력 시)가 같은 함수** |
| `buildUnlistedItemFromAi(result, answers, base)` | `lib/calc/unlisted-stock-ai-apply.ts`(클라이언트) | `EstateItem`(비상장·정식평가) 반환. `base = { id; valuationDate }` |
| 서버 전용 | `llm/*`·`pipeline.ts` | UI는 import 금지(boundary 테스트가 막는다) |

## 2. 케이스 인벤토리

| # | 시나리오 | 근거 | anchor 값 | 테스트 파일 | 상태 |
|---|---|---|---|---|---|
| 1 | 사례 K 교재 해답 입력 → 1주당 | plan §1 | 301,746 | `__tests__/tax-engine/property-valuation/unlisted-case-k-anchor.test.ts` | ☐ PR-0a |
| 2 | 필지·건물별 행 + 하한(건물 장부=재무상태표 / 197쪽 합) | D-7 · J-2 | 301,746 / 301,887(실측 확정) | `book-value-floor-case-k.anchor.test.ts` | ✅ PR-0b |
| 3 | 평가액<장부 + 정당한 사유 | 상증령 §55① 후단 단서 | 평가액 유지 | `book-value-floor.test.ts` | ✅ PR-0b |
| 4 | `bookFloor` 미입력 = 현행(사례 6 자산 8행 −2,000,000 등) | D-7 | 91,548,350 | 기존 `evaluation-delta-rows.test.ts` N-1 | ✅ 존재(P-9가 겨냥) |
| 5 | ③ 행 합(「반영 안 됨」 행만) | D-8 · J-1 | 265,465,336 | `corp-tax-reserved-rows.test.ts` | ☐ PR-0c |
| 6 | ③ 행 없음 = 총액 칸 그대로 | D-8 | 기존 값 | 동상(+기존 `case-*`) | ☐ PR-0c |
| 7 | 2022 ⑧ = 21+41 (45 오기 9,900,900) | 계획 §3.5 | 596,112,288 (18+45면 596,113,188) | `mapping-case-k.anchor.test.ts` | ☐ PR-3 |
| 8 | 2022 ⑤ 손금산입측 승용차 · ⑱ 손금불산입측 | 계획 §3.5 (측,과목) | 4,265,934 · 39,911,926 | 동상 | ☐ PR-3 |
| 9 | 검산: 15호 행 합≠합계(2023 손금 +1,000,000 · 2022 제3호 45) | 계획 §2.2 | 차이 1,000,000 | `cross-check.test.ts` | ☐ PR-2 |
| 10 | 코드 17(감면세액)은 ⑨로 가지 않는다 | 계획 §3.5 | — | `mapping.test.ts` | ☐ PR-3 |

## 3. 법령 근거 (PR-0b)

KoreanLaw MCP로 2026-12-17 조회한 현행 상증령 §55① (시행 2026-10-01):

> 제1항 전단: 「…순자산가액이 0원 이하인 경우에는 0원으로 한다.」
> 제1항 후단: 「이 경우 당해 법인의 자산을 법 제60조제3항 및 법 제66조의 규정에 의하여 평가한 가액이 장부가액(취득가액에서 감가상각비를 차감한 가액을 말한다. 이하 이 항에서 같다)보다 적은 경우에는 장부가액으로 하되, 장부가액보다 적은 정당한 사유가 있는 경우에는 그러하지 아니하다.」 <개정 1998.12.31, 2000.12.29, 2003.12.30, 2009.2.4>

- **0원 하한 = 전단, 장부가액 하한 = 후단**이다 → 계획서 §3.6 별건 기록이 맞다. 기존 코드가 0원 하한을 「§55① 후단」이라 부르는 곳: `unlisted-orchestrator.ts:350`(주석)·`:596-597`(warning 문구), `net-asset-calc.ts:15`(주석), `unlisted-stock-valuation.types.ts:309·313`. **이 설계는 고치지 않는다**(별건). 신규 이름은 전부 `BookFloor`·「장부가액 하한」으로 구분한다.
- 상수: `VALUATION.UNLISTED_NET_ASSET_BOOK_FLOOR = "상증령 §55 ① 후단 (장부가액 하한)"`(`lib/tax-engine/legal-codes/inheritance-gift-valuation.ts`, 303줄)에 추가. 조문은 이미 `INH_DECREE.NET_ASSET_VALUE`(`lib/legal-verification/manifest/additions-inheritance-decree.ts:253`)에 등록돼 있다 — **키워드만 추가**: `"법 제60조제3항 및 법 제66조의 규정에 의하여 평가한 가액이 장부가액"`, `"장부가액보다 적은 정당한 사유가 있는 경우"`(위 verbatim) → 등록 후 `npm run verify:legal`.
- **장부가액의 정의**(V-11 ✅): 「취득가액 − 감가상각누계」이고 재무상태표 금액이 아니다(대법원 2024.9.12. 2024두41069). 그래서 하한 기준은 행의 `bookAmount`(재무상태표)가 아니라 **`bookFloor.statutoryBookAmount`**다(정정 — 2회차까지는 `bookAmount`를 그대로 썼다). 「재무상태표와 같음」은 UI가 사용자 선택일 때만 `bookAmount`를 복사한다 — 엔진·⑧은 복사 여부를 모른다(자동 fallback 아님). 감가상각누계의 회계/세무 구분은 V-14(안내만).
- ③ 유보금액(PR-0c)의 근거(V-4 ✅)는 **훈령**(「평가심의위원회 운영 규정」 별지 제4호 서식 부표3 제2쪽 작성방법 3)이다. 법제처 조문 API 대상이 아니므로 선례 `상증 사무처리규정`(`lib/legal-verification/coverage.ts:91-93`)처럼 `legal-codes` 상수(예: `VALUATION.UNLISTED_CORP_TAX_RESERVED_DEDUCTIONS = "평가심의위원회 운영 규정 별지 제4호 서식 부표3 작성방법 3"`) + `coverage.ts` 제외 사유 항목으로 등록한다(이름은 착수 시 확정).

## 4. PR-0b — 자산 행별 장부가액 하한

### 4.1 타입 변경 (`evaluation-delta.ts`)

```ts
export type BookFloorJustification = "justified" | "not_justified"; // D-11 — 「모름」 없음
export interface BookFloorSpec {
  /** §55① 장부가액 = 취득가액 − 감가상각누계(감가상각 대상 아니면 취득가액). 정수 원. 재무상태표 bookAmount와 별개 */
  statutoryBookAmount?: number;
  justification?: BookFloorJustification;
}
export interface EvaluationDeltaRow {
  /* …기존 필드 불변… */
  /** 자산 행에서만 뜻이 있다. 있으면 §55① 후단 장부가액 하한 대상. 미입력 = 하한 없음(기존 저장값 호환) */
  bookFloor?: BookFloorSpec;
}
export type EvaluationDeltaResultRow = EvaluationDeltaRow & {
  delta: number;
  bookFloorApplied?: true;          // 하한이 실제로 평가액을 바꾼 행
  enteredEvaluationAmount?: number; // 사용자가 입력한 원래 평가액(적용 시에만)
};
```

선례 `valuationMethod`(§58②): 선택 속성·미입력=호환, 입력 시 `resolveEvaluationDelta`가 평가액을 도출해 **행의 `evaluationAmount`를 도출값으로 바꾼 사본**(`withPayablePv`, `evaluation-delta.ts:102`)을 합계·반환 행의 단일 출처로 쓴다. 같은 모양으로 `withBookFloor(rows, valuationDate, strict)`를 두고 `resolveEvaluationDelta`가 `withPayablePv`와 나란히 호출한다.

### 4.2 `resolveEvaluationDelta` 적용 규칙

| 조건(자산 행, 행 = 자산 1건) | 적용 평가액 |
|---|---|
| `bookFloor` 없음 | 입력 그대로 (**현행**) |
| `bookFloor` 있음 · 평가액 ≥ `statutoryBookAmount` | 입력 그대로 (`bookFloorApplied` 없음) |
| `bookFloor` 있음 · 평가액 < `statutoryBookAmount` · `justification === "justified"` | 입력 그대로 |
| `bookFloor` 있음 · 평가액 < `statutoryBookAmount` · `"not_justified"`(`justification` 미입력은 ⑧·⑫ 차단 — 방어상 같게 계산) | **`statutoryBookAmount`** (`bookFloorApplied: true`, `enteredEvaluationAmount` 보존) |
| `bookFloor` 있음 · `statutoryBookAmount` 미입력 | ⑧·⑫ 차단 · 엔진 `strict` → `TaxCalculationError(INVALID_INPUT)` · 비-strict(표시용) → 입력 그대로(기준 금액이 없어 하한을 걸 수 없다 — `bookAmount`로 대신하지 않는다) |
| 부채 행 | 무시 (⑧·⑫가 `bookFloor` 부착을 막는다) |

- 미선택(`justification` 없음)은 ⑧·⑫가 막는다(통합 검토 R-2 — UI의 「미선택=차단」 3중 패턴과 일치). 엔진이 미입력을 「없음」처럼 계산하는 것은 ⑧을 건너뛴 입력에 대한 방어일 뿐이다.
- 「없음」 = 장부가액: 본문이 「장부가액으로 하되 정당한 사유가 있으면 그러하지 아니하다」이고 입증은 납세자 몫(plan J-2)이라 사유가 없으면 하한이 걸린다.
- 행 단위다 — 합계 한 줄로 합치면 하한이 사라진다(plan §3.5·재검토 #21). `sumDelta`/`withDelta`는 치환된 행을 읽으므로 합계·`assetRows`·별지 제4쪽(`Page4ValuationDeltaTable.tsx:41·97`)·PDF가 모두 같은 값이다.
- **연혁 게이트**(V-8 ✅): `section-55-book-floor-era.ts`에 `SECTION_55_BOOK_FLOOR_FROM = new Date(Date.UTC(2004, 0, 1))`와 `hasSection55BookFloorRule(evaluationDate: Date | undefined): boolean`(`>=`, 날짜 모르면 현행 = true)을 둔다 — 모양은 `section-56-paid-in-era.ts`의 `SECTION_56_PAID_IN_FROM`·`hasSection56PaidInRule`과 같다. 근거: 후단 전체(장부가액 정의 괄호·「정당한 사유」 단서 포함)가 대통령령 제18177호(2003.12.30. 공포, 2004.1.1. 시행, MST 58826)로 한 번에 신설됐고, 부칙 제2조가 「이 영 시행후 상속이 개시되거나 증여하는 분부터 적용한다」(제9조는 §54④·§55③만). 2003.10.1. 시행본(MST 60433)에는 없고 2009.2.4. 개정(제21292호)은 전단 0원 하한만 넣었다 → 시기별 문언은 1종이라 boolean으로 충분하다.
- 게이트 밖(평가기준일 < FROM) + 보충적 행: ~~⑧·⑫가 막고 엔진 strict는 throw~~ → **정정(PR-0b 구현): 막지 않고 하한 없이 계산한다.** UI 설계 §2.2가 그 시기에 두 칸을 숨기므로, 막으면 사용자가 지울 칸을 볼 수 없다. 남은 `bookFloor` 값은 엔진이 쓰지 않는다(`withBookFloor`가 게이트를 먼저 본다).
- 정수 연산만 쓴다 — `Math.max(evaluationAmount, statutoryBookAmount)`.

### 4.3 호출 경로 — `unlisted-orchestrator.ts`(751줄)는 수정하지 않는다

`resolveEvaluationDelta`는 이미 `valuationDate`·`strict`를 받는다(`unlisted-orchestrator.ts:274-284`). 하한은 그 함수 안에서 걸리므로 orchestrator diff는 0이다. 결과 echo(`bookFloorApplied`·`enteredEvaluationAmount`)는 `EvaluationDeltaResult.assetRows`로 UI가 읽는다 — `UnlistedStockValuationResult`에 필드를 늘리지 않는다. 「모름」 고지는 없다(D-11). 이를 어기고 orchestrator를 열게 되면(751줄 ≥ 750) 루트 CLAUDE.md의 기회주의적 분리를 먼저 한다.

## 5. PR-0c — ③ 유보금액 행별 필드

### 5.1 타입·합산 규칙

```ts
// types/unlisted-stock-valuation.types.ts — UnlistedNetAssetCalculation에 추가 (evaluationDeltaRows와 같은 inline import type 방식, :130)
corpTaxReservedRows?: import("@/lib/tax-engine/property-valuation/corp-tax-reserved").CorpTaxReservedRow[];
```

| 상태 | ③ (`resolveCorpTaxReserved(raw).amount`) |
|---|---|
| `corpTaxReservedRows` 없음 또는 빈 배열 | `corpTaxReservedAmount` 총액 그대로 (**현행**, `source: "total"`) |
| 행 ≥ 1 | Σ `endingBalance` (행 중 `treatment === "included"`, `source: "rows"`). 미입력은 ⑧·⑫가 막고, 엔진은 방어로 포함 |
| 행 ≥ 1, 전부 ㉠·㉡·㉢ | 0 (**총액 칸으로 되돌아가지 않는다** — 행 존재가 우선) |

- 부호: `endingBalance`는 음수 허용(△유보). 합은 부호 그대로 더한다 — `△`행이 ㉠·㉡·㉢이면 합에서 빠진다.
- 행 상한 `CORP_TAX_RESERVED_ROWS_MAX = 50`, 정수만(`Number.isInteger`).
- 위치: 로직은 신규 `corp-tax-reserved.ts`. `net-asset-calc.ts`(108줄)는 `input.corpTaxReservedAmount` 한 곳(`:56`)을 `resolveCorpTaxReserved(input).amount`로 바꾸는 **1줄**만 고친다. `calcNetAssetTotal` 호출부(orchestrator `:288`·`:316`)는 `...input.netAssetValueRaw`를 통째로 넘기므로 행이 그대로 닿는다 → **orchestrator diff 0**.
- 선례 모양: `evaluationDeltaRows`(`resolveEvaluationDelta` — 행이 있으면 총액보다 우선, `evaluation-delta.ts:146`). 표시용은 `withResolvedEvaluationDelta`의 짝으로 `withResolvedCorpTaxReserved`.
- 근거(V-4 ✅): 부표3 제2쪽 작성방법 3 — ③ = 「자본금과 적립금조서(을)」 ⑤ 기말잔액 합계 − ㉠ 보험업법 책임준비금·비상위험준비금 부인 유보 − ㉡ 제충당금·제준비금 부인 유보 − ㉢ 상증령으로 평가한 자산의 가액에 포함된 부인 유보(훈령 제2620호·제2752호 문언 동일) · 국세청 서면4팀-520.

## 6. 14지점 확인 결과 (grep·Read로 확인)

### 6.1 ④⑬⑭ — V2 입력이 어떻게 지나는가 (계획의 「착수 시 확인」 → 확인 완료)

| 경로 | 확인 |
|---|---|
| **`/tools/stock-valuation`** | **API를 타지 않는다.** `StockValuationTool.tsx`는 `fetch` 없이 `buildStockValuationResult`(`lib/calc/stock-valuation-tool.ts:89`)를 `useMemo`로 클라이언트 호출 → `computeStockValuationDetail` → 엔진. ④⑬⑭·⑫ **해당 없음**. 상태는 `useStockValuationStore`(sessionStorage) — 복원은 `normalizeStockValuationFormData`가 날짜만 되살린다(`calc-stock-valuation-store.ts:32`), 새 필드는 그대로 통과 |
| 상속·증여 마법사 ④ | `lib/calc/inheritance-api.ts:67-70` body `estateItems: input.estateItems` 통째 · `lib/calc/gift-api.ts:63-72,131` `giftItems`가 `resolveActiveUnlistedValuation`→`injectUnlistedV2EvaluationDate`(객체 spread — 필드 매핑 없음)를 거친다 |
| ⑬ | 위 body가 그대로 `JSON.stringify` — 필드별 spread 없음 |
| ⑭ | `app/api/calc/inheritance/route.ts:56,79-80` `safeParse` 뒤 `parsedData.estateItems`를 캐스팅해 엔진에 넘김 · 증여 `route.ts:61,83-85` 동일 → **필드별 매핑·Date 변환 지점이 없다** |
| 결론 | **마법사 경로에서 새 필드가 엔진에 닿는지는 ⑫가 전부 결정한다.** `estate-item-schema.ts:170`이 `unlistedStockValuationV2Schema`를 쓰고, 미선언 필드는 `z.object`가 침묵 strip한다 |

### 6.2 PR-0b (`bookFloor`)

| 지점 | 위치(확인) | 변경 |
|---|---|---|
| ① | `evaluation-delta.ts` `EvaluationDeltaRow` | §4.1 |
| ② | `ValuationDeltaTable.tsx:84` `makeNewRow` | **미입력으로 둔다**(= 하한 없음). 「§60③·§66 평가」 토글 ON 시 `bookFloor: {}` 부착 |
| ③ | `lookup.ts:320`·`:533` | `netAssetValueRaw`를 통째 복사 — 행 안 필드는 그대로 지난다. 코드 변경 0, 이력 복원 anchor만 추가 |
| ④⑬⑭ | §6.1 | 변경 없음 |
| ⑤ | `ValuationDeltaTable.tsx` 자산 행(`:286` `delta = row.evaluationAmount − row.bookAmount`) | **`:286`은 입력값으로 차액을 직접 계산한다**(부채 행은 `derivedLiabilityAmount`, `:138`로 엔진 도출값을 쓴다). 자산 행도 `resolved.assetRows`의 적용값으로 읽어야 이중 진실이 안 생긴다. 위젯: `ToggleCard`(「§60③·§66 평가 자산」) + `RadioCardGroup<BookFloorJustification>` |
| ⑥ | `computeStockValuationSummary` 류 없음(`lib/stores/inheritance-summary.ts:132` `sumEstateItemsValuation`은 엔진 결과 합) | 신규 합계 항목 없음 → 변경 없음 |
| ⑦ | `Page4ValuationDeltaTable.tsx`·`UnlistedStockBesshiPdfDocument.tsx:351` | `resolveBesshiEvaluationDelta`의 치환 행을 이미 읽는다. 「하한 적용(입력 N원)」 표시만 추가 — 공식 서식 replica 표라 별도 부기 행 |
| ⑧ | `inheritance-validate-unlisted.ts:380-` 평가차액 행 블록 **+ 도구 빌더 `lib/calc/stock-valuation-tool.ts:104-115`**(도구는 `validateUnlistedStockV2` 전체를 부르지 않고 술어 3개만 부른다 — 통합 검토 R-6) | `validateBookFloorRows`(자산 행 전용 · 게이트 밖 날짜 · **`statutoryBookAmount` 미입력 → 차단 · 평가액 < `statutoryBookAmount`인데 사유 미선택 → 차단**) — 두 곳 같은 술어 |
| ⑨⑩⑪ | 양도세 전용 | 해당 없음 |
| ⑫ | `unlisted-stock-valuation-v2.schema.ts:113` `evaluationDeltaRowSchema` | `bookFloor: z.object({ statutoryBookAmount: z.number().int().nonnegative().optional(), justification: z.enum(["justified","not_justified"]).optional() }).optional()` — **선언 안 하면 strip**. superRefine(`:449` 부근)에서 `bookFloorIssue` |

### 6.3 PR-0c (`corpTaxReservedRows`)

| 지점 | 위치(확인) | 변경 |
|---|---|---|
| ① | `types/unlisted-stock-valuation.types.ts:95·130` | §5.1 |
| ② | `UnlistedStockV2Card.tsx:51` `EMPTY_NET_ASSET`·`createDefaultUnlistedStockV2:78` | **키를 넣지 않는다**(미입력 = 총액 경로). 행 모드 진입 시 `corpTaxReservedRows: [makeRow()]` |
| ③ | `lookup.ts:320`(`as` 캐스트)·`:533`(`src.netAssetValueRaw`) | **통째 복사라 행 배열이 빠지지 않는다**(계획의 「조용히 빠진다」는 필드별 매핑이 있을 때의 우려 — 현재 해당 없음). `:507` 주석 「17 + evaluationDeltaRows + 보험 3」에 행 배열 추가, 복원 anchor 추가 |
| ④⑬⑭ | §6.1 | 변경 없음 |
| ⑤ | `NetAssetCalculationTable.tsx:72` ③ 행·**`:165` 로컬 합계** | 「행 단위 입력」 토글(평가차액 표와 같은 방식). **`:156`의 `withResolvedEvaluationDelta` 결과에 `withResolvedCorpTaxReserved`를 겹쳐야 한다** — `:165`는 엔진과 별개로 ③을 직접 더한다 |
| ⑥ | — | 해당 없음(합계 항목 불변) |
| ⑦ | `besshi/Page2NetAssetTable.tsx:49` · `UnlistedStockBesshiPdfDocument.tsx:238` | 같은 `withResolvedCorpTaxReserved` 겹침(둘 다 `withResolvedEvaluationDelta` → `sumNetAssetRows(…, eff)`). 계획이 적은 `BesshiForm4Buppyo3PrintView.tsx`는 `Page2NetAssetTable`을 부르는 쪽. 행 명세 표시처는 UI 설계가 정한다. **PDF 파일 766줄** — 고치면 기회주의 분리(Page2·Page4를 별 파일로) |
| ⑧ | `inheritance-validate-unlisted.ts` **+ 도구 빌더 `stock-valuation-tool.ts:104-115`** | `validateCorpTaxReservedRows`(rowId 중복·과목 공백·정수 아님·상한·**반영 여부 미선택**) — 두 곳 같은 술어 |
| ⑫ | `unlisted-stock-valuation-v2.schema.ts:132-169` `unlistedNetAssetCalculationSchema` | `corpTaxReservedRows: z.array(z.object({ rowId: z.string().min(1), accountName: z.string().min(1), endingBalance: z.number().int(), treatment: z.enum(["excluded_insurance_reserve","excluded_allowance","excluded_valued_asset","included"]).optional() })).max(CORP_TAX_RESERVED_ROWS_MAX).optional()` + superRefine(`corpTaxReservedRowsIssue`) |
| 기타 | `besshi-form-constants.ts:126` `NetAssetNumericField` | 필드 목록은 숫자 필드 전용 — 행 배열은 넣지 않는다(`eff.corpTaxReservedAmount`가 치환값) |

참고(기존 동작, 이 설계 비대상): V2 타입의 `businessRegistrationNumber`·`capital`은 ⑫에 없다 → 마법사 API에선 strip된다. 둘 다 표시 전용이라 계산에 영향 없고, AI가 채워도 도구 화면에서만 쓰인다.

## 7. AI 파이프라인

### 7.1 모듈 (신규 `lib/unlisted-stock-ai/` — 파일당 ≤300줄 목표)

| 파일 | 역할 | 서버 전용 |
|---|---|---|
| `access-guard.ts` | §1.2. `AccessGateResult`·`aiRateLimitBypass`는 `lib/one-house-ai/access-guard.ts`에서 import(1주택 전용은 `checkOneHouseAiAccess`뿐) | — |
| `route-contract.ts` · `limits.ts` | 요청·이벤트·결과 타입, `UNLISTED_AI_LIMITS` — 화면·서버 공용(서버 import 금지) | — |
| `pdf-inspect.ts` | `inspectPdf(bytes) → { pageCount; pages:{ hasTextLayer; text }[] }`. `%PDF-` 확인·쪽 수·텍스트 층 유무. `pdfjs-dist/legacy/build/pdf.mjs` dynamic import(`lib/korean-law/annex-pdf-parser.ts:131-133` 선례) | O |
| `llm/pdf-source.ts` | `PdfSourceProvider` — V-2 전략 3종의 공통 인터페이스(§8.3) | O |
| `llm/run.ts` | 구조화 호출 1회 래퍼: `runStructured`(`lib/one-house-ai/tool-run.ts:16`)를 부른다 | O |
| `classify.ts` | 쪽 분류 스키마·프롬프트·결정론 점검(§7.3) | 스키마만 공용 |
| `document-schemas.ts` | 문서별 Zod(§7.2) | 공용 |
| `evidence.ts` | `parseKrwQuote`·`numberInPageText`(§7.4) | 공용 |
| `cross-check.ts` | §7.5 등식 함수 | 공용 |
| `mapping-dictionary.ts` · `build-fragment.ts` · `questions.ts` | 매핑·질문(§7.6~7.7) | 공용 |
| `usage.ts` | `sumUsage(calls) → UnlistedAiUsage` | 공용 |
| `pipeline.ts` | `runUnlistedAiPipeline({ files, hint, signal, emit })` | O |

### 7.2 재사용 vs 일반화 (`lib/one-house-ai/`)

| 1주택 조각 | 판정 | 근거(확인) |
|---|---|---|
| `model.ts` `AiUsage`·`ExtractionFailedError`·`AI_STREAMING_MAX_TOKENS` | 재사용 | 1주택 비종속 타입·상수. 모델 상수 이름만 `ONE_HOUSE_…`(값 `claude-opus-5-5`) |
| `tool-run.ts` `runStructured` | **타입 한 줄만 넓힌다** — `user: string` → `string \| BetaContentBlockParam[]` | `messages: [{ role:"user", content: params.user }]`(`:34`)는 배열도 받는다. 1주택 호출부는 string이라 불변. 도구 루프(`runWithTools`)는 안 쓴다(법령 조회 없음) |
| `usage-cost.ts` `estimateUsageCostUsd` | 호출 1회 단가 — 재사용, **합산은 신규**(`usage.ts`) | 단가표가 `claude-opus-5-5` 하나(`:13`) — 서버 대체 모델 응답은 금액 null → `costPartial: true` |
| `evidence-check.ts` `evidenceInSource` | **그대로는 부족** | 공백·따옴표만 제거(`:8`)해 `1,384,457,282` vs `1384457282`·`△`·단위 표기가 어긋난다 → 숫자 전용 `numberInPageText` 신규 |
| `access-guard.ts` | 1주택 문구·환경변수라 신규 함수 | 위 §7.1 |
| `merge-form.ts`·`validation-questions.ts` | 쓰지 않는다 | 1주택 폼에 묶임 — 비상장은 `inheritance-validate-unlisted.ts`의 술어를 칸 단위 질문으로 변환하는 새 수집기(`questions.ts`) |

### 7.3 쪽 분류 (LLM 1차) + 결정론 점검

- 파일 1개당 LLM 1회(PDF 전체). 출력 스키마 `classifyPagesSchema = { pages: { page, kind: UnlistedAiDocKind, fiscalYearEnd?: string, baseDate?: string, corpName?: string, bizNo?: string }[] }`. 날짜는 문자열로 받아 `lib/api/date-coerce.ts`의 `toOptionalDate`로 변환(**`new Date(x)` 금지**) — 변환 실패는 미입력으로 보고 질문.
- 인접 쪽을 묶어 `ClassifiedDocument { docKey; kind; fileIndex; pages:number[]; fiscalYearEnd?: string; baseDate?: string }`(`docKey = ${kind}:${fiscalYearEnd ?? baseDate ?? "-"}:${fileIndex}`).
- 결정론 점검(`CrossCheckFinding.kind`): `duplicate_document` · `missing_fiscal_year`(직전 3개 사업연도 — 종료일은 추출값 기준. `buildDefaultFiscalYears`(`fiscal-year-annualize.ts:76`)는 **12월 결산 가정**이라 기본값 제안에만 쓰고 판정에는 쓰지 않는다) · `identity_mismatch`(법인명·사업자등록번호) · `basis_date_mismatch`(50호(을) 기준일 ≠ 순자산 ① 재무상태표 기준일).

### 7.4 문서별 추출 (LLM 2차 — 문서 1건 1회, 병렬)

공통 원소 `SourcedAmount = { amount: number /*정수 원, △=음수*/; quote: string /*인쇄된 그대로*/; page: number }`. **금액의 근거는 `quote`다** — 서버가 `parseKrwQuote(quote)`로 다시 읽어 `amount`와 다르면 `quote_amount_mismatch` finding(인쇄 오기 「18,7263,640」·「220,5511,214」는 파싱 불능 → J-12). 인쇄 오기를 LLM이 고쳐 쓰지 못하게 프롬프트로 금지하고 서버가 대조한다.

| 스키마 | 필드(계획 §3.3) |
|---|---|
| `form3Schema` | `fiscalYear{start,end}` · `codes: { code: string; item: SourcedAmount }[]`(01·02·03·04·05·54·06·17·18·19·20·21·28·29·30·38~41·44~46·58·59~64) — 키가 동적이라 배열로 받고 서버에서 `Record<code,…>`로 정규화 |
| `form15Schema` | `rows: { side:"addback"\|"deduction"; account: string; amount: SourcedAmount; disposition: string; code: string }[]` + `totals: { addback; deduction }` |
| `form50eulSchema` | `baseDate` · `rows: { account; opening; decrease; increase; ending: SourcedAmount }[]` · `total` |
| `balanceSheetSchema` | `baseDate` · `lines: { account; amount; isContra: boolean }[]` · `totalAssets/Liabilities/Equity` |
| `incomeStmtSchema` | `netIncome` · `forexGain` · `forexLoss` · `incomeTaxExpense` · `revenue`(F-3 중견 참고값 — 5회차) |
| `corpInfoSchema` | `corpName` · `bizNo` · `representative`(5회차) · `evaluationDate` · `totalShares`(평가기준일 현재 — §54⑤) · `faceValue` · `businessStartDate`(F-7 확인 질문의 초기값일 뿐 — 그대로 넣지 않는다) · `fiscalYearStartDates` · `capital` · `capitalChanges: { date; shares; kind: "paid_in"\|"free_issue"\|"capital_reduction"\|"free_reduction"; paidInPricePerShare?; reductionPaymentPerShare? }[]`(정정 — 5회차: 3값 `kind`·`pricePerShare` 하나로는 유상/무상 감자와 액면가를 가리지 못했다. 엔진 `changeType`(`types:41`) 4값에 맞추고, 엔진 `pricePerShare`에는 증자 = 납입금액, 유상감자 = 지급액을 넣는다) · `isSme` |
| `deltaDataSchema` | `realEstateRows: { kind; label; acquisitionDate; bookAmount; acquisitionCost?; accumulatedDepreciation?; standardPrice; mortgageAmount }[]`(취득가액·감가상각누계는 문서에 있을 때만 — J-2 (a) 금액 칸에 출처 배지와 함께 미리 보여 주고 확정은 사용자, V-11) · `securitiesRows: { issuer; shares; ratio; acquisitionCost; bookAmount; supplementaryValue; hasMarketPrice }[]` · `otherRows: { category: "asset"\|"liability"; bsAccount?; label; bookAmount; evaluationAmount?; basis? }[]`(5회차 — 부동산·유가증권 밖의 행·미계상 자산·부채를 버리지 않는다) |
| `miscNotesSchema` | `taxesToValuationDate: { corporateTax; farmSurtax; localIncomeTax }` · `retirementEstimate` · `confirmedPayables: { dividend; officerBonus; otherConfirmed; resolutionDate }`(정정 — 5회차: 배당만 있었다. 결의일 > 평가기준일이면 넣지 않는다) · `confirmedRights` · `yearlyLocalTaxes: { fiscalYearEnd; localIncomeTax; farmSurtax }[]`(총결정세액) |

- 스키마는 plain Zod 타입만 쓴다(1주택 `extraction-schema.ts` 선례 — `betaZodOutputFormat` 제약은 PR-2 실호출로 확인 필요). 인용(citations)과 구조화 출력(`output_config.format`)을 같이 쓰면 400이다 — claude-api 스킬 문서 「Document & File Input」에서 확인(통합 검토 R-9). 쓰지 않는다.
- 텍스트 층 쪽(`pdf-inspect`의 `hasTextLayer`)은 `numberInPageText(quote, pageText)`로 대조 → `textCheck: "match" | "mismatch"`. 층이 없는 쪽(스캔 — 계획 §2.1의 199·200·201·203·206쪽 유형)은 `"scan_unverified"`로 배지를 달고 검산(§7.5)만 믿는다. 숫자가 텍스트 항목 여러 개로 쪼개지는 경우는 V-7(미검증).
- LLM 호출: `system`은 문서 종류와 무관한 공통 문구, 문서별 지시는 **PDF 블록 뒤** user 텍스트(V-2 (b)의 캐시 전제 — PDF 블록에 `cache_control`).

### 7.5 검산 함수 (결정론, `cross-check.ts`) — 값을 고쳐 넣지 않는다

| 함수 | 등식(계획 §2.2·§3.4) |
|---|---|
| `checkForm15VsForm3` | 15호 익금산입 합계 = 3호 02 · 손금산입 합계 = 3호 03 (연도별) |
| `checkForm15RowSums` | 15호 행 합 = 합계 행 (측별) — 사례 K 2023 손금 +1,000,000 |
| `checkForm3Identities` | 01 + 02 − 03 = 04 · 04 + 05 − 54 = 06 · (V-12 확정 후) 21 = 18 − 19 + 20 · 41 = 38 − 39 + 58 + 40 · 45 = 41 − 44 · 46 = 30 + 45 + 64 |
| `checkForm50eulRows` | 행별 기초 − 감소 + 증가 = 기말 · 합계 |
| `checkBalanceSheet` | 자산 = 부채 + 자본 |
| `checkIncomeStmtVsForm3` | 손익계산서 당기순이익 = 3호 01 |
| `checkDeltaBookVsBs` | 평가차이 자료 장부 합 = 재무상태표 해당 계정(사례 K 건물 불일치 2,237,515,286 vs 2,256,899,037 → J-12) |
| `checkQuoteVsAmount` · `checkTextLayer` | §7.4 |
- `mismatch` finding마다 J-12 질문 1건(`scope.findingId`). 선택지: 「추출 오류 — 직접 입력」 / 「원본 오기 — 값 선택」. 「모름」 선택지는 없다(D-11) — 둘 중 하나를 고르기 전에는 `buildFragment().blocked`라 종목을 만들지 않는다(칸을 0으로 비우면 ⑧이 「비움」과 0을 구별하지 못한다 — 2회차 R-4).

### 7.6 매핑 (`mapping-dictionary.ts` · `build-fragment.ts`)

- 사전 키는 **(측, 과목)**이다. 항목 = `{ side; accountPatterns: string[]; target: fieldPath; sources: string[] }`. 대상은 `FiscalYearAdjustment`의 필드명(`types:50-88`): ① `taxableIncome`←3호 06 · ② `addRefundInterest` · ③ `addLossFromDividend` · ④ `addCarriedDonation`←3호 54 · ⑤ `addCarriedCarPayment`(**손금산입 측** 승용차) · ⑧ `subCorporateTax`←3호 21 + 41 + 61 + 62 + J-15(07 ≠ 0이면 21 대신 J-14 · 29·63 ≠ 0이면 `blocked` — V-15) · ⑨ `subAdditionalTaxes`←기타사항 연도별 표 · ⑮ `subDonationExcess`←3호 05 + 15호 비지정기부금 · ⑭ `subExcessiveExpenses`←15호 §26 과목(5회차) · ⑯ `subEntertainmentExcess`←15호 기업업무추진비(기타사외유출 자동, 그 밖 J-13 — 정정: 「처분 무관」은 §7.6 아래 규칙과 어긋났다) · ⑰ `subNonBusinessExpenses`←J-4 「§27」(5회차) · ⑱ `subNonBusinessCarExpenses`(**손금불산입 측** 승용차) · ⑲ `subInterestPayment`←§28①1~4호·② 과목(「지급이자」·「채권자불분명사채이자」·「건설자금이자」 등) · ② 패턴에 「국세환급가산금」·「지방세환급가산금」 추가. 사전에 걸리지 않은 제15호 행(「법인세등」 제외)은 처분과 무관하게 J-4로 올린다(조용히 빠지는 행 0 — anchor로 고정). ⑦ `addOtherByOrdinance`·㉒ `subOtherByOrdinance`는 매핑하지 않고 0으로 둔다 — 상증령 §56④1호마목·2호다목의 위임을 받는 상증칙 조항이 없다(계획 V-27 ✅ 6회차). PDF 경로가 이 두 칸에 쓰면 anchor가 실패해야 한다(P-20).
- 불변식(테스트로 고정): 「법인세등」 행은 어느 칸에도 안 간다 · 코드 17 → ⑨ 금지 · ⑧은 18+45가 아니다 · ⑧에 20(법인세 가산세)이 21을 거쳐 들어 있으므로 J-4에서 법인세 가산세를 다시 빼지 않는다.
- ⑧ 범위(V-3 ✅): 법인세 총결정세액 = 21(18−19+20) + 토지등 41 + 미환류 61·62 + 외국법인세액(J-15). 07(이월결손금) ≠ 0인 연도는 21 대신 J-14 금액(이월결손금 공제 전 소득 기준 — 서식 08·09가 0으로 적혀 있을 수 있어 칸값으로 다시 계산하지 않는다). 29·63은 근거 없음(V-15) → 0이 아니면 `blocked`.
- ⑯(V-10 ✅): 처분 「기타사외유출」인 기업업무추진비 행은 자동, 그 밖의 처분 행은 J-13.
- 자동(질문 없음, V-13 ✅): 재무상태표 「개발비」 → ⑥(상증칙 §17의2 2호 → 법인세령 §24①2호바목) · 이연법인세자산 → 평가차액 행 평가액 0 · 이연법인세부채 → ⑱ 「기타(이연법인세대 등)」(국세청 재산상속46014-1667 등).
- 사업연도 → `fiscalYears[0..2]`(종료일 최신순 = ×3·×2·×1). 사용자가 직접 정하는 칸이 아니므로 `missing_fiscal_year` finding이 있으면 해당 슬롯은 비우고 질문한다(자동 채움 금지).
- ③: 50호(을) 행 → `corpTaxReservedRows` 행(과목·기말·J-1 답 → `treatment`). 평가차액: 평가차이 자료의 **필지·건물·종목별 행** → `evaluationDeltaRows`(계정 합계 한 줄 금지), 평가액 = 사용자 확인값, `bookFloor` 부착 여부는 J-2.
- 자산 차감계정 충당금(대손충당금·재고자산평가충당금 등)을 J-5에서 「아님」으로 답하면 **평가차액 행**(평가액 = 차감 전 금액, 장부 = 순액)으로 되돌린다 — 교재 사례 K 제4쪽 방식. ⑰ 「제충당금」 칸은 부채로 계상된 충당금에만 쓴다(통합 검토 R-15).
- 순자산 칸 매핑(계획 §3.5): 제2쪽 ① ⑨ ← 평가기준일 재무상태표 자산·부채총계 — **평가기준일 재무상태표가 없거나 기준일이 다르면 `blocked`**(D-12) · ④ `paidInCapitalIncrease` = 0 고정(D-12) · ⑦ `preGiftRetainedEarnings` ← J-21 · ⑩⑪⑫ ← 기타사항 − 재무상태표 계상분(J-18) · ⑬ `dividendPayable` ← 배당금 + 임원 상여금 + 기타 확정 지급의무(J-17) · ⑭ `retirementProvision` ← 기타사항 또는 J-19 · ⑮ `otherProvision` ← J-20(피상속인 사망 퇴직수당금 등 — 2026판 작성방법 13) **만** · ⑯ `reserveExcluded` ← 재무상태표 제준비금 합계(보험업은 `blocked`, D-14) · ⑰ `allowanceExcluded` ← J-5 「아님」 부채 계상 충당금(+ ⑭를 채운 경우 재무상태표 퇴직급여충당부채). 확정 숫자만 채우고, 문서에 없으면 해당 금액 질문(J-17~J-19)으로 받는다 — 기본값 0으로 진행하지 않는다(정정 — 5회차: 질문 코드가 정의돼 있지 않았다).
- 평가차액 행(5회차): `otherRows`·J-16 → `evaluationDeltaRows`(부채는 `category: "liability"`, §58② 현재가치는 기존 `valuationMethod` — `deemed_5y`는 회수기간 미정 시설물이용권 입회금·보증금에만, 2010.2.18. 게이트) · 예금 행(J-11(b)) · 10% 이하 주식 행 평가액 = J-3 답(`otherUnlistedHoldings`의 메타만으로는 ②에 안 닿는다 — `unlisted-orchestrator.ts:603-612`) · 10% 초과 주식 = J-3b · `accountName` = 재무상태표 계정명(+ 식별 괄호).
- 자본금 변동(5회차): `capitalChanges` → 엔진 `capitalChanges`(종류 4값) · `fiscalYearStartDates` → `fiscalYearStartDate`(월할 기산점 — 없으면 엔진이 12개월로 가정, `capital-increase-adjustment.ts:76-86`) · J-22 「없음」이면 빈 배열(답 없이 빈 배열로 두지 않는다).

### 7.7 질문 모델 (D-3 — 판단은 전부 질문)

`questions.ts`가 질문 정의 `QUESTION_DEFS: Record<UnlistedAiQuestionCode, { build(ctx): UnlistedAiQuestion[]; apply(draft, answer): void }>`를 둔다. `buildFragment`가 정의를 순회해 답이 없으면 질문으로 남기고, 답이 있으면 `apply`가 조각을 바꾼다. **미답 질문이 1건이라도 있으면 `blocked: true`** — 「모름」 선택지는 없다(D-11).

| 코드 | 답 → 조각 | 결과 칸 |
|---|---|---|
| J-1 | `corpTaxReservedRows[].treatment` = ㉠ `"excluded_insurance_reserve"` · ㉡ `"excluded_allowance"` · ㉢ `"excluded_valued_asset"` · 포함 `"included"` | PR-0c |
| J-2 | `evaluationDeltaRows[].bookFloor = { statutoryBookAmount, justification: "justified" \| "not_justified" }` (D-10 `assetValuationBasis = "supplementary"` 행만 · 평가기준일 ≥ 2004.1.1.만) | PR-0b |
| J-3 | 시가 → `marketValue` · 취득가액 → `movingAverageAcquisitionValue` · 보충적 → 둘 다 미설정(엔진 본칙) — `otherUnlistedHoldings[]` **+ 그 종목의 평가차액 행 `evaluationAmount` = 고른 값**(정정 — 5회차) | §54③ |
| J-4 | 고른 칸에 금액: `subFines`(⑩)·`subCompulsoryPublicCharges`(⑪)·`subPunitiveDamages`(⑫ §21의2)·`subWithholdingPenalty`(⑬ — §21 1호·영 §21 의무불이행 세액·가산세, D-15. 그 해 법인세 가산세는 ⑧에 있어 제외 — 불변식·anchor P-19. ⑬ > 0이면 `buildFragment().notices`에 법령 문언 차이 고지)·`subExcessiveExpenses`(⑭ §26)·`subNonBusinessExpenses`(⑰ §27) · 「차감 대상 아님」 → 넣지 않음. 대상 = 사전에 걸리지 않은 제15호 행 전부(처분 무관) | `FiscalYearAdjustment` |
| J-5 | 충당금만: 확정분 → **어느 칸에도 넣지 않는다**(재무상태표 부채·자산 순액에 그대로) · 아님 → 부채 계상 충당금은 `allowanceExcluded`(⑰), 자산 차감계정은 평가차액 행 (정정 — 5회차: 확정분 → `otherProvision`(⑮)은 이중 계상. 준비금은 J-5에서 빼 ⑯ 자동) | `netAssetValueRaw` |
| J-6 | `otherEarnedRights` = 확정 권리 − 장부 중복분 | `netAssetValueRaw` |
| J-7 | 있음 → 해당 자산 평가차액 행 평가액 = 시가 | `evaluationDeltaRows` |
| J-8 | 있음 → 평가액 = max(보충적 평가액, 채권액) | `evaluationDeltaRows` |
| J-9 | ⑳ `subDepreciationShortage` = (a) 시인부족액 − (b) §32① 추인액(정정 — 5회차) · `subForexValuationLoss`·`addForexValuationGain`·환입 안분 | `FiscalYearAdjustment` |
| J-10 | 있음 → `subCorporateTax` = 경정 후 세액 | `FiscalYearAdjustment` |
| J-11 | (a) 있음 → `prepaidExpenses`(선급비용 확정분, ⑥) · (b) 예금 평가차액 행(재무상태표 예금 계정에서 생성) 평가액 = 예입총액 + 미수이자 − 원천징수 상당액(상증법 §63④) | `netAssetValueRaw` · `evaluationDeltaRows` |
| J-12 | 고른 값(추출 오류 → 직접 입력값 · 원본 오기 → 선택값)을 해당 칸에 | 해당 칸 |
| J-13 | §25 손금불산입 → `subEntertainmentExcess`(⑯)에 합산 · §25 밖 → 넣지 않음 | `FiscalYearAdjustment`(`types:81`) |
| J-14 | 금액 → 그 연도 `subCorporateTax`의 21 자리를 대체 | `FiscalYearAdjustment` |
| J-15 | 있음 → `subCorporateTax`에 더함 | `FiscalYearAdjustment` |
| J-3b | 상호보유 → `blocked` · 아님 → 종목 행 `evaluationAmount` = 1주당 금액 × 보유주식수 | `evaluationDeltaRows` |
| J-16 | 행마다 → `evaluationDeltaRows`(자산/부채, 계정명, 평가액, 장부 = 재무상태표 금액 또는 0) | `evaluationDeltaRows` |
| J-17 | → `dividendPayable`(⑬) | `netAssetValueRaw` |
| J-18 | → `corporateTaxPayable`·`farmingSurtax`·`localIncomeTax`(⑩⑪⑫ — `types:103-105`) | `netAssetValueRaw` |
| J-19 | → `retirementProvision`(⑭) + 재무상태표 퇴직급여충당부채 → `allowanceExcluded`(⑰) | `netAssetValueRaw` |
| J-20 | → `otherProvision`(⑮) | `netAssetValueRaw` |
| J-21 | → `preGiftRetainedEarnings`(⑦) | `netAssetValueRaw` |
| J-22 | → `capitalChanges`(종류 4값·1주당 납입/지급액) · 없음 → `[]` | 입력 |
| J-23 | → PR-0d 신규 필드(매입 무체재산권 감가상각 후 금액 — §12) | 입력 |
| J-24 | → PR-0d 신규 필드(법인전환 단서·개인사업 기간 연도별 순손익 — §12, D-16) | 입력 |
| F-1 | 보유주식수 → `ownedShares` | |
| F-2a | 최대주주등 → `isMaxShareholder` | |
| F-2b | (평가기준일 2000.1.1.~2019.12.31.) → `isMaxShareholderOver50` | |
| F-2c | §53⑧ 2~8호 → `premiumExclusionReason`(2호면 `section53_8_2`) · 없음 → 미설정 (정정 — 5회차: `isSection22MajorShareholder`는 F-2 답으로 채우지 않는다 — `types:155-161` 「§63③와 다른 개념」) | |
| F-3 | 기업 규모 → `companySize` | |
| F-4 | 부동산과다보유법인 → `isRealEstateHeavy` (참고 비율 표시) | |
| F-5 | 3년 계속 결손 → `isContinuousLossLastThreeYears`(영업권 배제 §55③3호 + 할증 배제 §53⑧1호) · 평가기준일 < 2018.2.13.이고 해당 → `blocked` | |
| F-6 | §54④ 사유 → `netAssetOnlyReason`(가 `liquidation` · 나 `lt3y` · 라 `real_estate_80` · 마 `stock_holding_80` · 바 `remaining_3y` — `types:16-21`) · 해당 없음 → 미설정 · 여러 개 → `blocked` | |
| F-7 | 확인한 사업개시일 → `businessStartDate` | |
| F-8 | → `faceValuePerShare` | |
| F-9 | 보험업 → `blocked`(D-14) | |

- F-1~F-5는 계획서 J 표에 없지만 `UnlistedStockValuationInput`의 **필수 판단 필드**(`types:150·153·235·243`)라 D-3상 질문이어야 한다(§10 갭 #1). `netAssetOnlyReason`(§54④)은 F-6으로 묻는다(정정 — 5회차: 계획 §7이 범위 밖으로 뺀 것은 「자동 판정」뿐이었는데 이 문서가 「질문하지 않음」으로 읽었다. 비워 두면 「해당 없음」이 기본값이 되어 D-3과 어긋난다).
- 질문 `basis`는 `legal-codes` 상수(J-1은 §3의 훈령 상수, J-2는 `VALUATION.UNLISTED_NET_ASSET_BOOK_FLOOR`) — 문자열 리터럴 인용 금지. J-1에서 퇴직연금부담금 △유보처럼 ㉠~㉢ 문언에 이름이 없는 과목은 질문에 「근거 미확인」을 밝힌다(V-4 잔여). J-2 (a)에는 「상각부인액이 있는 자산은 회계상·세무상 누계 중 무엇인지 근거 미확인」을 밝힌다(V-14).
- 날짜는 전부 서버에서 문자열 → `toOptionalDate`(`lib/api/date-coerce.ts:55`)로 변환. 클라이언트가 조각을 입력에 넣을 때는 `reviveUnlistedV2Dates`(`lib/calc/unlisted-v2-restore-dates.ts:84`)를 거친다 — V2에 Date 필드를 새로 만들지 않으므로 `UNLISTED_V2_DATE_FIELDS`의 `satisfies` 게이트는 영향 없다.

### 7.8 결과(`UnlistedAiExtractResult`) 구성

`documents`(분류 결과) · `bundle`(추출 원자료 — 클라이언트가 답 입력 시 `buildFragment`를 다시 돌리는 입력) · `fragment`(= `buildFragment(bundle, {})`) · `fieldSources` · `questions` · `findings` · `notices`(스캔 쪽 대조 불가·「확인 필요」·외부 전송 고지 연결) · `usage`. 칸 값은 **추출한 것만** 담는다 — 빈 칸을 기본값으로 채우지 않는다.

## 8. Route

### 8.1 단계 (`app/api/unlisted-stock-ai/extract/route.ts`, `POST`, multipart `files`[] + 선택 `evaluationDate`)

> **구현(PR-2b, 2026-12-17)**: 선택 `evaluationDate`는 받지 않는다(평가기준일은 기본정보 문서에서 읽고 D-12 점검에 쓴다 — 화면 확인은 PR-4). `maxDuration` 300(사례 K 75~90초). 결과 `UnlistedAiExtractResult` = `{ documents; bundle; findings; blockers; notices; usage }` — `fragment`·`fieldSources`·`questions`는 PR-3이 `bundle`로 만든다. 분류 스키마에 `alsoContains`(계획 §3.8 구현 결과 1). 스트림 단계는 `inspect·classify·extract·crosscheck`(`map`은 PR-3).

| # | 단계 | 실패 |
|---|---|---|
| 0 | `checkRateLimit("unlisted-stock-ai-extract:${ip}", { limit:5, windowMs:60_000, bypass: aiRateLimitBypass(shouldBypassRateLimit(req)) })` — 1주택 선례(`one-house-ai/extract/route.ts:77`). 업로드 1회 = 요청 1회 | 429 `RATE_LIMITED` |
| 1 | `checkUnlistedStockAiAccess()` | 403 `FORBIDDEN` |
| 2 | `ANTHROPIC_API_KEY` 확인(값은 응답·로그에 남기지 않는다) | 503 `AI_UNAVAILABLE` |
| 3 | `formData()` · 개수·파일별·합계 크기(`UNLISTED_AI_LIMITS`) · `%PDF-` 시작 바이트 · `inspectPdf` 쪽 수 | 400 `NOT_PDF` · 413 `FILE_TOO_LARGE`·`TOO_MANY_PAGES` |
| 4 | 이후는 **NDJSON 스트림**(`Content-Type: application/x-ndjson`)으로 `UnlistedAiStreamEvent` 한 줄씩 | 스트림 중 오류는 `{type:"error"}` 한 줄 후 종료 |
| 5 | classify → extract(병렬 · 동시성 상한 `UNLISTED_AI_EXTRACT_CONCURRENCY` — 값은 V-2) → crosscheck → map | 문서 1건 추출 실패 = 그 문서만 `extraction_failed` finding(나머지 계속) · 전부 실패 `EXTRACTION_FAILED` |
- `export const maxDuration`: 1주택은 120(`:41`) — 문서 수 × 20~45초(계획 §3.8)라 값은 V-2 후 정한다.
- 1주택 선례와 같게 호출이 끊기면(`request.signal.aborted`) 응답 없이 끝낸다(499).

### 8.2 proxy·AbortSignal·사용량

- **proxy 10MB**: `proxy.ts:24`의 matcher 정규식 부정 선행(`_next/static|_next/image|favicon.ico|…`)에 `api/unlisted-stock-ai`를 추가해 이 route를 proxy에서 뺀다(세션 갱신 불필요 — `updateSession`은 Auth용). 근거: `node_modules/next/dist/docs/app/api-reference/config/next-config-js/proxyClientMaxBodySize.md` — proxy를 거치면 본문을 **기본 10MB까지만 버퍼링**하고 초과분은 잘리며 경고만 로그된다. 대안(`experimental.proxyClientMaxBodySize` 상향)은 전 라우트에 영향이라 택하지 않는다. matcher를 검사하는 기존 테스트는 없다(`__tests__` grep) — 변경을 고정하는 anchor(`__tests__/lib/unlisted-stock-ai/proxy-matcher.test.ts`)를 추가한다.
- **AbortSignal 전 구간**: route의 `request.signal` → `pipeline` → `AbortController`(자식) → `runStructured({ signal })`(`tool-run.ts:35`가 SDK 옵션 `{ signal }`로 전달) → 병렬 호출 전부. 사용자가 이탈하면 새 호출을 보내지 않는다.
- **사용량 합산**: `runStructured`가 호출마다 `{ model, usage }`를 돌려준다. `sumUsage`가 토큰 4종을 합하고 `estimateUsageCostUsd`를 호출마다 적용해 더한다(응답 `model`이 단가표에 없으면 그 호출은 금액 제외·`costPartial: true`). 스트림에 `{type:"usage"}`를 단계마다 보낸다.
- **boundary 테스트**: `__tests__/lib/one-house-ai/server-route-client-boundary.test.ts:50`의 `it.each` 목록에 `"app/api/unlisted-stock-ai/extract/route.ts"`를 추가한다(진입 파일에서 `"use client"` 모듈이 닿으면 실패 — `lib/calc/unlisted-stock-ai-apply.ts`는 route가 import하지 않는다).

### 8.3 문서 재사용 전략 — **V-2 ✅ → 계획 D-17 쪽 분할 (2026-12-17 실측)**

> 결과: 출력 스키마가 다르면 프롬프트 캐시를 공유하지 못한다(같은 스키마 재호출만 적중 — 새 접두 재측정으로 확인). 아래 (a)(b)는 문서 종류마다 스키마가 달라 절약이 없거나 더 비싸다(캐시 쓰기 1시간 = 정가 2배). 사용자 결정 D-17: 분류는 파일 전체 base64 1회, 추출은 `extractPdfPages`(pdf-lib)로 그 문서 쪽만. 상수 이름은 `UNLISTED_AI_DOC_REUSE` 대신 `UNLISTED_AI_DOC_TRANSPORT = "page_split"`(`limits.ts`), `PdfSourceProvider` 3구현은 만들지 않는다. 분할 함수는 `pdf-inspect.ts`에 같이 둔다(§7.1 표의 `llm/pdf-source.ts` 대신). 한도·동시성 값은 `limits.ts` 머리말.

같은 PDF를 분류 1회 + 문서 종류 최대 8회 보낸다. 세 전략은 모두 `PdfSourceProvider`(`prepare(files) → PreparedDoc[]`, `blocks(doc, pages) → BetaContentBlockParam[]`, `dispose()`)를 구현하고 `pipeline.ts`는 인터페이스만 안다 — 결정은 구현 1개를 고르는 일이 된다.

| 안 | 구현 | 확인된 것 / 미확인 |
|---|---|---|
| (a) Files API | `client.beta.files` 업로드 → `{type:"document", source:{type:"file", file_id}}`, 끝나면 삭제(`dispose`) | SDK 0.135.0에 `BetaFileDocumentSource`·`files.d.ts` 존재(확인). 베타 헤더·삭제 API 이름·보존 정책은 PR-2 착수 시 확인 필요 |
| (b) `cache_control` | `{type:"document", source:{type:"base64"}, cache_control:{type:"ephemeral", ttl:"1h"}}` 뒤에 문서별 지시 | `BetaRequestDocumentBlock.cache_control` 존재(확인). 병렬 호출은 첫 호출이 캐시를 쓰기 전에 나가면 적중 못 한다 — 순서 제어 필요(확인 필요) |
| (c) 쪽 이미지 | 쪽별 이미지 블록 | **의존성 없음** — `package.json`에 PDF 분할·렌더 라이브러리 없음(`pdfjs-dist`·`@react-pdf/renderer`만). `pdfjs` 렌더는 canvas가 필요한지 확인 필요 |
- **결정 훅**: PR-2 착수 전 V-2 probe — 같은 합성 PDF(저장소에 둘 수 있는 것)와 평가셋 1건으로 (a)(b)에 대해 총 입력 토큰·캐시 적중·소요 시간·비용을 `UnlistedAiUsage`로 재서 표에 적고, 그 표로 `UNLISTED_AI_DOC_REUSE`(`"files_api" | "cached_blocks" | "page_images"`) 상수 한 곳과 `UNLISTED_AI_LIMITS` 값을 확정한다. Anthropic 쪽 한도(요청당 32MB·600쪽)는 claude-api 스킬 문서 「Document & File Input」 기준(통합 검토 R-9) — 스킬 문서가 API보다 늦을 수 있으니 V-2 probe 때 실제 오류로 한 번 더 확인한다.

## 9. 테스트 계획

규칙: `__tests__/tax-engine/CLAUDE.md` — 교재 숫자는 원 단위 `toBe()`, 시나리오별 파일 1주제, 부정형 단언은 mutation probe로 실증. 교재 PDF·원문 문구는 저장소에 넣지 않는다(계획 §3.9 — **숫자만**).

| 구분 | 파일 | 내용 |
|---|---|---|
| PR-0a | `__tests__/tax-engine/property-valuation/unlisted-case-k-anchor.test.ts` | 교재 해답 입력 → 301,746 (엔진 무변경) |
| PR-0b | `…/property-valuation/book-value-floor.test.ts` | §4.2 표 전 행 · 부채 행 무시 · 행 단위(합계 한 줄이면 하한 소멸) |
| | `…/book-value-floor-case-k.anchor.test.ts` | 필지·건물별 행: 건물 장부 출처별 기대값(301,746 / 301,887 — 실측 후 확정) |
| | `…/section-55-book-floor-era.anchor.test.ts` | 2003-12-31 → false · 2004-01-01 → true · 날짜 미상 → true (P-11) |
| | `__tests__/calc/unlisted-book-floor-fe8-12-parity.anchor.test.ts` | ⑧(`validateBookFloorRows`)↔⑫↔도구 같은 술어·문구, 격자 전수(`feedback_fe8_vs_12_parity_grid`) + ③ 세션 복원·이력 채움 보존 ✅ |
| | `__tests__/components/valuation-delta-book-floor-row.anchor.test.tsx` | 새 행 unset · 라디오 값 · 적용액·행 차액·① 합계 = 엔진 값 · 2004 전 숨김 · 「재무상태표 금액과 같음」 · 제4쪽 부기 ✅ |
| PR-0c | `…/property-valuation/corp-tax-reserved-rows.test.ts` | §5.1 표 전 행 · 부호 · ③ 265,465,336 · 전부 ㉠~㉢ = 0 |
| | `__tests__/calc/unlisted-corp-tax-reserved-display-parity.anchor.test.tsx` | 엔진 ③ = `NetAssetCalculationTable` 합계 = `Page2NetAssetTable` ③ (PDF는 `sumNetAssetRows(eff)` 동일 입력 단위로) |
| | `__tests__/calc/unlisted-stock-valuation-lookup-rows.anchor.test.ts` | 이력 복원 후 `corpTaxReservedRows`·`bookFloor` 보존(③) |
| PR-2 | `__tests__/lib/unlisted-stock-ai/{access-guard,route-limits,evidence,cross-check,usage,pdf-inspect}.test.ts` | 게이트 4조합 · 숫자 대조 · §7.5 등식 전부(사례 K 오기 2건 포함) · 합산 · 텍스트 층 유무 |
| | `__tests__/lib/unlisted-stock-ai/pipeline.test.ts` | LLM 호출을 fake `PdfSourceProvider`·fake runner로 주입 — 문서 1건 실패 시 나머지 계속 · abort 시 추가 호출 0 |
| | `__tests__/lib/unlisted-stock-ai/proxy-matcher.test.ts` · boundary 목록 추가(§8.2) | |
| PR-3 | `__tests__/lib/unlisted-stock-ai/{mapping,questions}.test.ts` · `mapping-case-k.anchor.test.ts` | 서식 칸값 → 매핑 → 칸별 anchor(§2 #7·8·10) · 답 → 조각 표(§7.7) 전 행 · 미답 1건이면 `blocked` |
| PR-4 | `e2e/tools-stock-valuation-pdf-ai.spec.ts` + `e2e/_helpers/unlisted-ai-mock.ts` | **합성 서식 PDF**(임의 숫자, 스크립트로 생성) + `page.route`로 `UNLISTED_AI_ROUTE`의 NDJSON fixture 응답. 게이트는 서버 렌더라 `page.route`로 못 막는다(`e2e/CLAUDE.md` §5-1) → `playwright.config.ts` `webServer.env`에 `UNLISTED_STOCK_AI_DEV: "1"`·`ANTHROPIC_API_KEY ?? "e2e-dummy"` 폴백(`KOREAN_LAW_OC` 선례). E2E는 dev 서버(`npm run dev`)라 NODE_ENV=development로 게이트가 열린다(확인) |
| 저장소 밖 | `~/tax-knowledge-private/unlisted-stock-ai/` (경로는 환경변수) | 교재 PDF·정답표·칸별 채점(V-1 일치율). PR-1 ✅: `tools/score.mjs`(칸별 채점 — 추출 금액은 숫자 또는 `SourcedAmount`, 행은 측·과목 키) · `selfcheck.mjs`(정답표 §7.5 등식) · `textlayer.mjs`(텍스트 층 기준선) — 독립 Node 스크립트(저장소 코드 import 없음). PR-2 추출 결과는 정답표와 같은 문서 모양(`docKey`·`kind`)으로 내보내 채점한다 |

### mutation probe (무력화 → 실패해야 할 테스트)

| P-n | 무력화 | 실패해야 할 테스트 |
|---|---|---|
| P-1 | `withBookFloor`의 `Math.max` 제거 | `book-value-floor-case-k.anchor` (필지·건물별 행에서 토지2 381,384,900·건물2 1,424,332,768이 장부가액으로 올라가지 않아 기대값이 깨진다 — 통합 검토 R-8: 초판 설명은 합계 한 줄 시나리오였다) |
| P-9 | `bookFloor` 미입력 기본을 「하한 적용」으로 | **기존** `evaluation-delta-rows.test.ts` N-1(자산 −2,000,000·−5,500,000·−5,370,150 행 → 91,548,350 깨짐). 안 깨지면 신규 anchor |
| P-2 | `resolveCorpTaxReserved`가 「반영됨」 행도 합산 | `corp-tax-reserved-rows` ③ 265,465,336 (→ 1주당 310,735) |
| P-10 | 행 없음일 때 ③을 0으로 | 기존 ③ 총액을 쓰는 anchor(`pr-k-1`·`converted-shares`·`goodwill-textbook-cases`가 `corpTaxReservedAmount` 사용 — 값이 0이면 못 잡는다 → **신규 anchor 필수**: 총액 ≠ 0인 ③ 입력) |
| P-3 | `checkForm3Identities`의 `45 = 41 − 44` 제거 | `cross-check.test.ts` 2022 오기 |
| P-4 | 사전 키에서 측(side) 제거 | `mapping-case-k` ⑤ 4,265,934 · ⑱ 39,911,926 |
| P-5 | `checkUnlistedStockAiAccess` 항상 ok | `access-guard.test.ts` |
| P-6 | `numberInPageText` 항상 true | `evidence.test.ts` 불일치 경고 |
| P-7 | J-2 「없음」 → `justified`로 반전 | `questions.test.ts` J-2 없음 = 장부가액 |
| P-8 | ⑧ 매핑을 18+45로 | `mapping-case-k` 2022 ⑧ 596,112,288 (오기 시 596,113,188) |

- P-10은 계획 §6.1이 「기존 anchor 중 ③ 총액이 있는 것」을 기대했으나 확인 결과 `__tests__`의 `corpTaxReservedAmount:` 리터럴 중 0이 아닌 값이 없다(grep 0건) → 신규 anchor가 필수다.
  - 정정(PR-0c 구현): PR-0a 사례 K 픽스처(③ 총액 265,465,336)가 생겨 기준선 CK-1·CK-3도 잡는다. 신규 CR-1·2·K3와 함께 실측 실패 확인.
- PR-0c 테스트 파일 실제 이름: `corp-tax-reserved-rows.test.ts`(CR-1~8·K1~K3) · `__tests__/calc/unlisted-corp-tax-reserved-fe8-12-parity.anchor.test.ts`(격자 9칸·strip·③ 복원 — 위 표의 `lookup-rows` 몫 포함) · `__tests__/components/net-asset-corp-tax-reserved-rows.anchor.test.tsx`(UI-CR-1~8 — 위 표의 `display-parity` 몫) · `__tests__/lib/pdf/besshi-page2-reserve-rows.anchor.test.tsx`(PDF-CR-1~2).

## 10. 계획서와의 모순·갭

1. **갭(§3.5 J 표)**: 엔진 필수 판단 필드 `isRealEstateHeavy`·`isMaxShareholder`·`companySize`(·`ownedShares`·`isContinuousLossLastThreeYears`)를 묻는 질문이 J-1~12에 없다. D-3(판단은 전부 질문)상 F-1~F-5로 추가했다(§7.7). 계획서 J 표 보강 필요.
2. **§3.6 PR-0c ③**: 「이력에서 `netAssetValueRaw` 복사 — 행 배열 누락 시 조용히 빠진다」 → 실제는 통째 복사(`lookup.ts:320`·`:533`)라 빠지지 않는다. 코드 변경 없이 주석(`:507`)·anchor만.
3. **§3.6 PR-0c ⑦·⑤**: `NetAssetCalculationTable.tsx:165`가 엔진과 별개로 ③을 더하고, `Page2NetAssetTable.tsx:49`·PDF `:238`이 ③을 읽는다 — 계획 표에 없다(모두 `withResolvedCorpTaxReserved` 겹침 대상).
4. **§3.6 PR-0b ⑤**: `ValuationDeltaTable.tsx:286`이 자산 행 차액을 입력값으로 직접 계산(부채 행은 엔진 도출값 사용) — 하한 적용값과 어긋난다. 계획 표에 없다.
5. **§3.6 ④⑬⑭**: 「V2 입력이 통째로 지난다」 확인됨. 단 `/tools/stock-valuation`은 API 자체가 없고(클라이언트 계산) 마법사 경로만 ⑫에 의존 — 계획이 두 경로를 구분하지 않았다.
6. **§1 「그대로 쓸 수 있는 것」 `evidence-check.ts`**: 숫자(콤마·△·단위) 대조에는 부족하다 → `numberInPageText` 신규(§7.2).
7. **§3.4 「화면의 사업연도 자동 산정 함수 재사용」**: `buildDefaultFiscalYears`는 12월 결산 가정(`fiscal-year-annualize.ts:71`) — 직전 3개 사업연도 판정에는 못 쓴다.
8. **§6.1 P-10**: 기존 anchor 중 ③이 0이 아닌 것이 없다(§9) — 신규 anchor 필수.
9. 기존 코드 라벨(0원 하한을 「§55① 후단」으로 부름)은 별건 기록으로만 둔다 — 새 이름은 `BookFloor`로 구분했다(§3).

미해결: V-2(`PdfSourceProvider` 구현·`UNLISTED_AI_LIMITS`·동시성·`maxDuration` — PR-2 안에서 실측). V-3·V-4·V-8·V-9·V-10·V-11·V-12·V-13은 4회차 법령 확인으로 해소(계획 §4). 비차단 잔여 V-14~V-17.

## 10.1 D-10 반영 (사용자 결정 2026-12-17 — 계획 Q-6 (b))

- 새 자산 행은 「평가 방법」 선택이 필수다. 기존 저장 행과 새 미선택 행을 ⑧이 구별해야 하므로 속성을 하나 더 둔다(착수 시 이름 확정 — 초안):
  `EvaluationDeltaRow.assetValuationBasis?: "supplementary" | "market" | "other" | "unset"`
  - `undefined` = 이 결정 전 저장 행 → 지금처럼 계산(하한 없음, P-9 불변).
  - `"unset"` = `makeNewRow`가 만든 새 자산 행 → ⑧·⑫ 차단(「평가 방법을 고르세요」).
  - `"supplementary"`(§60③·§66) → `bookFloor` 필수(정당한 사유 있음/없음, §4.2 그대로).
  - `"market"`·`"other"` → `bookFloor` 없음(하한 없음).
- 14지점: §6.2 표에 ①②⑤⑧⑫를 같은 자리로 더한다. 부채 행에는 붙이지 않는다.
- 결정 전 저장값과 새 입력이 같은 화면에 섞인다. 기존 행에는 「평가 방법 미지정(이전 입력)」 caption을 단다(UI 문서 §2.2).

## 11. 통합 검토 반영 (2026-12-17, 계획서 §8 2회차)

- R-2 미선택 차단 · R-3 J-3 필수 · R-4 J-12 확인 단계 차단 · R-6 ⑧ 두 호출처 · R-8 P-1 설명 · R-9 스킬 문서 확인 · R-15 자산 차감 충당금 → 평가차액 행. 상세는 계획서 §8 2회차 표.
- D-11(2026-12-17): 「모름」 선택지 삭제 — 타입 2값 · `listUnknownAnswerNotices`/`unknown-notices.ts` 폐기 · 미답 = `blocked`.
- 4회차 법령 확인(2026-12-17, 계획 §8): `statutoryBookAmount` 신설(V-11) · 게이트 2004-01-01(V-8) · `CorpTaxReservedTreatment` 4값(V-4) · ⑧ 범위(V-3) · J-4 가산세(V-9) · J-11 정정·J-13~J-15 추가 · 개발비·이연법인세 자동(V-13).
- 5회차 평가서 작성요령 대조(2026-12-17, 계획 §8): J-4 ⑭·⑰ 분리 · J-5 확정분 정정 · J-9 ⑳ 두 금액 · J-3 → 종목 행 평가액 · J-3b·J-16~J-24 · F-2a~c·F-6~F-9 · 스키마(`representative`·`revenue`·`otherRows`·`confirmedPayables`·`capitalChanges` 4값) · D-12 차단 · PR-0d(§12).
- 6회차 법령 확인(2026-12-17, 계획 §8): ⑦·㉒ = 0(V-27 — 위임 조항 없음) · PR-0d 개인사업 기간 연도별 직접 입력(D-16) · 연혁 게이트 2015.2.3.(§55③2호 단서)·2020.2.11.(§59② 괄호).

## 12. PR-0d — 영업권 엔진 보완 (D-13 · 구현 2026-12-17)

> **구현 결과** — 이름: `UnlistedStockValuationInput.goodwillInputs?: UnlistedGoodwillInputs`(`purchasedIntangibleNet` · `section55_3_2Proviso` · `personalPeriodSlots: [slot|null ×3]`, slot = `{ amount?: number }`). 결과: `UnlistedGoodwillResult.section55_3_2ProvisoApplied?` · `personalPeriodSlotsUsed?`. 판정 leaf `lib/tax-engine/property-valuation/goodwill-section-55-3-2.ts`(`resolveGoodwillExclusionReason` · `resolveGoodwillProviso` · `applyPersonalPeriodSlots` · 연혁 상수 2개) · ⑧·⑫ leaf `lib/calc/goodwill-inputs-validate.ts`. 아래 초안 중 **2020.2.11. 전 처리는 정정** — 「개인 기간을 넣지 않는다」가 아니라 그 구간 + 단서를 ⑧·⑫가 막는다(구 §59② 「당해 연수」 가중평균 미지원 · 계획 PR-0d 구현 결과 정정 1). 테스트: `__tests__/tax-engine/property-valuation/goodwill-pr0d-proviso.anchor.test.ts` · `__tests__/calc/unlisted-goodwill-inputs-fe8-12-parity.anchor.test.ts` · `__tests__/components/goodwill-inputs-section.anchor.test.tsx`.

- 매입 무체재산권(영업권 상당액에 포함되는 것)의 평가기준일까지 감가상각 공제 후 금액 → `UnlistedStockValuationInput` 신규 선택 필드 → `calcGoodwill`의 「아」 공제. 지금은 orchestrator가 이 값을 넘기지 않아(`unlisted-orchestrator.ts:341-348`) 「아」가 늘 0이다. 상증령 §59② 단서(「별도로 평가하지 않되, 해당 무체재산권의 평가액이 환산한 가액보다 큰 경우에는 해당 가액을 영업권의 평가액으로」)의 비교도 함께 둔다.
- §55③2호 단서(가·나목 모두 해당) → 신규 선택 필드. 해당이면 `lt3y`(사업개시 3년 미만)여도 영업권을 합산한다(`goodwill.ts:98-99` 「단서 미적용」 주석 해소).
- §59② 괄호(개인사업 기간 포함 가중평균) → 개인사업 기간 **연도별 순손익액 직접 입력**(계획 D-16 — 법령·상증칙·작성방법에 산정 방법이 없다). 법인전환 연도는 개인+법인 합계 1칸(법인 부분은 참고값만). 엔진은 받은 금액을 `weightedAvg3y`를 만드는 기존 §56① 산식(3·2·1)의 해당 연도 자리에 넣기만 하고, 결과에 「법령에 산정 방법 없음 — 확인 필요」 notice를 싣는다.
- 연혁 게이트 2개(상속개시일·증여일 기준, 평가 실행일 아님): §55③2호 단서는 2015.2.3. 이후(대통령령 제26069호 부칙 제2조) — 그 전이면 단서 입력을 무시하고 `lt3y` 배제 유지 · §59② 괄호는 2020.2.11. 이후(대통령령 제30391호 부칙 제9조③·제18조) — 그 전이면 개인 기간 금액을 가중평균에 넣지 않는다(P-21).
- 14지점 1세트 · 미입력 = 지금과 같게(회귀 0 — mutation probe로 확인) · anchor(매입 영업권 이중 계상 · 법인전환 단서) · P-18.
- D-15(2026-12-17, 계획 Q-8): ⑬ = 평가서 작성방법 13 문언(의무불이행 세액·가산세) · V-16 차단 폐기 · 법령 문언 차이 고지.
