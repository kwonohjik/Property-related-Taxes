# UI 설계 — 비상장주식 보충적 평가 PDF 자동 입력 (PR-0b · PR-0c · PR-4)

> 계획서: `docs/00-pm/unlisted-stock-pdf-auto-valuation.plan.md` (사용자 결정 D-1~D-9 확정 · J-1~J-12 · 14지점 §3.6)
> 엔진 설계: `docs/02-design/features/unlisted-stock-pdf-auto-valuation.engine.design.md` — **타입·필드·함수·route 이름은 그 문서 §1 이름 계약이 소유한다.** 통합 검토(계획서 §8 2회차)에서 §8 표에 실제 이름을 채웠다 — 본문의 「(엔진 문서 이름 계약 따름)」은 §8 표의 이름으로 읽는다.
> 작성일: 2026-12-17 · 검증 깊이 L3 · 세목: 상속·증여 평가 엔진을 쓰는 `/tools/stock-valuation` (+ 같은 카드를 쓰는 상속·증여 마법사는 PR-0b·0c 위젯만 영향)

**이름 규칙** — 이 문서의 「(엔진 문서 이름 계약 따름)」은 자리표시자다. 엔진 문서가 확정하면 §8 표의 행 단위로 치환한다. 이 문서가 확정하는 이름은 컴포넌트·`data-testid`·화면 문구뿐이다.
**원칙** — LLM은 읽기만, 세무 판단은 질문(D-3), 계산은 기존 엔진. 「모름」 선택지는 없다(D-11) — 모든 질문은 확정 답만 받고, 미답이 있으면 종목을 만들지 않는다.

---

## 1. 현행 UI 사실 (2026-12-17 master — 전부 grep·Read로 확인)

| # | 사실 | 근거 (경로 · 컴포넌트) |
|---|---|---|
| F-1 | 도구 페이지는 `"use client"`이며 `<StockValuationTool />` 한 줄이다. 서버 환경변수를 못 읽는다 | `app/tools/stock-valuation/page.tsx` |
| F-2 | 도구는 store(`useStockValuationStore`: `valuationDate`·`stockItems`)를 읽고 `StockValuationForm`을 `valuationOnly`·`mode="gift"`로 렌더한다. 사이드바(`WizardSidebar`)는 없다(grep 0건) | `components/calc/tools/StockValuationTool.tsx` |
| F-3 | `StockValuationForm`이 편집 Dialog(`data-testid="stock-edit-dialog"`)를 소유하고, 열림 상태 `selectedItemId`는 **내부 `useState`** 다. 외부에서 특정 종목을 열 수단이 없다. `addPanelOpen`/`onAddPanelOpenChange`만 controlled 선례가 있다 | `components/calc/StockValuationForm.tsx` (`useState<string \| null>`, `handleAdd`) |
| F-4 | Dialog 내용물은 `StockItemEditor` → (정식평가 모드) `UnlistedStockV2Card`. 경로: Tool → Form → Editor(Dialog) → Card | `components/calc/inheritance/stock/StockItemEditor.tsx` (`<UnlistedStockV2Card …/>`) |
| F-5 | 카드 섹션 번호: 평가차액 `ValuationDeltaTable` = 5, 순자산 `NetAssetCalculationTable` = 6. 기본값 `createDefaultUnlistedStockV2()` · `EMPTY_NET_ASSET` · 행 폐기 핸들러 `handleDiscardEvaluationDeltaRows`(U-11 — 총액 이월을 **한 번의 쓰기**로) | `components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card.tsx` (497줄) |
| F-6 | `ValuationDeltaTable`: 「행 단위 입력 모드」 `ToggleCard`(tone emerald) + 자산 행 grid `[1fr_1fr_1fr_5rem_auto]`(계정과목·평가액·장부·차액·×) + 부채 행. 자산 행 차액은 `row.evaluationAmount − row.bookAmount`를 **직접** 계산한다(부채 현가 행만 `resolved.liabilityRows`로 도출). 모드 OFF·데이터 있음 → `ConfirmDialog`(destructive) → `onDiscardToTotal`. 572줄 | `…/ValuationDeltaTable.tsx` |
| F-7 | `NetAssetCalculationTable`: ③은 `ASSET_ROWS`의 한 줄(`corpTaxReservedAmount`, `SIGNED_NET_ASSET_KEYS`라 음수 허용). ② 행 모드 잠금(`isDeltaRowLocked`)·보험법인 토글(`insuranceHasValue` 파생 + `insuranceUserOpened`, IG-059) 선례. 364줄 | `…/NetAssetCalculationTable.tsx` |
| F-8 | 별지 부표3 화면 = `BesshiForm4Buppyo3PrintView`(200줄, 쪽 구분 `print:break-before-page`, 제3쪽 미사용) → `besshi/Page1CoverSection`·`Page2NetAssetTable`(③은 `BESSHI_P2_ASSET_ROWS`)·`Page4ValuationDeltaTable`(8열 좌우 블록)·`Page5…`·`Page6…`, 라벨 단일 출처 `besshi/besshi-form-constants.ts`. PDF는 `lib/pdf/UnlistedStockBesshiPdfDocument.tsx` **766줄** | `components/calc/inheritance/unlisted-stock-v2/` |
| F-9 | 1주택 AI 패턴: 서버 페이지가 `!!process.env.ANTHROPIC_API_KEY && checkOneHouseAiAccess().ok`를 계산해 prop으로 내리고(`dynamic` export 없음), 클라이언트 Dialog는 `Button variant="modalLauncher"` 런처 + `DialogDescription` + `ToneCard` 미리보기 + `OneHouseAiUsageCost`(1회 단가)·`useUnmountSignal`(언마운트에서만 abort) | `app/calc/one-house-exemption/page.tsx` · `components/calc/one-house/OneHouseAiExtractDialog.tsx` · `use-unmount-signal.ts` · `lib/one-house-ai/access-guard.ts`(`ONE_HOUSE_AI_DEV=1` opt-in) |
| F-10 | 도구의 계산 차단 문구는 `buildStockValuationResult`가 모은다. **`validateUnlistedStockV2` 전체를 부르지 않고** `unlistedV2PremiumEraError`·`stockSmeReasonLargeSizeError`·`unlistedV2LinkedInjectionRowError` 3개만 부른다 → 새 ⑧ 술어는 **두 곳**(`inheritance-validate-unlisted.ts` + 도구 빌더)에 걸어야 한다 | `lib/calc/stock-valuation-tool.ts:104-115` · `lib/calc/inheritance-validate-unlisted.ts` |
| F-11 | 도구 오류는 `<ToneCard tone="rose" title="평가하지 않은 종목이 있습니다">`(`data-testid="stock-valuation-errors"`), 엔진 고지는 `<ToneCard tone="amber" title="평가 고지">`(`stock-valuation-notices`) | `StockValuationTool.tsx` |
| F-12 | 공용 입력: `RadioCardGroup`(`layout`·`tone`·`options[].testId`·`description`), `ToggleCard`(`variant="chip"` 인라인 지원, `"data-testid"` 전달), `ConfirmDialog`, `Dialog*`, `Button variant="modalLauncher"`(`size xs/sm`). 「모름」 라디오 선례 `{ value: "unknown", label: "모름" }` 다수 | `components/calc/inputs/` · `components/ui/` · `components/calc/property/Step1.tsx` |
| F-13 | `proxy.ts` matcher는 정적 자산만 제외하고 `/api/*`를 덮는다(계획서 §3.8의 10MB 잘림 대응은 엔진 문서 소관) | `proxy.ts` |
| F-14 | Zod `evaluationDeltaRowSchema`는 `accountName.min(1)`·`evaluationAmount/bookAmount.nonnegative()`이고 미선언 필드는 침묵 strip(⑫). ③ 총액 `corpTaxReservedAmount`는 `z.number()`(음수 허용) | `lib/validators/unlisted-stock-valuation-v2.schema.ts:113-135` |
| F-15 | 도구에는 사이드바가 없다(grep 0건). `StockValuationForm`의 「주식 합계 (예상)」(`TotalStockValue`)은 `computeStockValuation`을 부른다. **마법사 사이드바가 같은 함수를 쓰는지는 「확인 필요」** | `components/calc/StockValuationForm.tsx`(`TotalStockValue`) · `StockValuationTool.tsx` |

---

## 2. PR-0b — 평가차액 자산 행의 평가 방법 + §55① 장부가액 + 정당한 사유

### 2.1 위치·순서
`ValuationDeltaTable` **자산 행**(F-6). 엔진 순서(평가액 vs 장부 → 하한 판정 → 차액)대로 **평가액·장부 입력 직후, 차액 열 앞뒤가 아니라 행 아래 줄**에 둔다(「연결할 보유주식」 줄과 같은 형제 줄). 부채 행에는 두지 않는다(§55① 후단은 자산 평가 하한).

### 2.2 행 레이아웃 (평가 방법 보충적 · 평가액 < §55① 장부가액 · 사유 「없음」)
```
계정과목     평가액           장부(재무상태표)  차액    ×
[건물A    ] [ 4,100,000,000] [ 4,300,000,000]  0   [×]
 평가 방법 (RadioCardGroup inline)  (●) 보충적 §60③·§66  ( ) 시가  ( ) 기타
 §55① 장부가액(취득가액 − 감가상각누계) [ 4,300,000,000 ]  [재무상태표 금액과 같음]
 정당한 사유 (RadioCardGroup inline tone=amber)
   ( ) 있음   (●) 없음
 ┌ 적용액 4,300,000,000원 — 장부가액 하한 적용(입력 평가액 4,100,000,000원) ┐  ← read-only, amber
```
- 칩 라벨 「§60③·§66 평가 자산」(title), description 「평가액이 장부가액보다 작으면 정당한 사유가 있을 때만 평가액을 씁니다 (상증령 §55① 후단)」. **평가기준일 ≥ 2004.1.1.에만 §55① 장부가액·정당한 사유 줄을 보인다**(V-8 ✅ — 대통령령 제18177호 부칙 제2조). 그 전 평가기준일은 평가 방법이 보충적이어도 두 줄을 숨기고 하한이 없다.
- §55① 장부가액 칸: `CurrencyInput`(정수 원, 빈 칸 시작 — 자동 채움 금지), `data-testid="delta-floor-statutory-book-{rowId}"`. 옆 버튼 「재무상태표 금액과 같음」(공용 `Button`, 런처 아님)은 **누를 때만** 행의 장부(재무상태표) 금액을 이 칸에 넣는다(onChange 경로 — `useEffect` 미러링 금지). hint: 「취득가액에서 감가상각누계액을 뺀 금액입니다(감가상각 대상이 아니면 취득가액). 재무상태표 금액이 아닙니다(대법원 2024두41069). 상각부인액이 있는 자산은 회계상·세무상 누계 중 무엇을 쓰는지 근거가 확인되지 않았습니다.」(V-11 ✅·V-14)
- 하한 판정과 적용액은 이 칸(엔진 `bookFloor.statutoryBookAmount`) 기준이다 — 행의 장부(재무상태표) 칸이 아니다.
- 사유 RadioCardGroup `name={`delta-floor-reason-${rowId}`}`, 옵션 `있음|없음`(value `justified|not_justified` — 엔진 `BookFloorJustification`, D-11), `testId`는 `delta-floor-reason-{rowId}-justified|not_justified`. 미선택이 초기값(자동 선택 금지).
- 칩 `data-testid="delta-floor-marker-{rowId}"`. 새 행(`makeNewRow`) 기본 = **표시 OFF(미입력 속성)** → 기존 입력·저장값은 지금과 같게 계산(계획서 §3.6 「미입력 행 = 지금과 같게」, P-9).

- **D-10(2026-12-17)**: 새 자산 행은 칩 대신 「평가 방법」 `RadioCardGroup`(보충적 §60③·§66 / 시가 / 기타, 미선택 시작)을 먼저 보인다. 보충적을 고르면 정당한 사유 라디오가 나온다. 결정 전 저장 행(속성 없음)은 지금처럼 계산하고 「평가 방법 미지정(이전 입력)」 caption만 단다. 이름은 엔진 문서 §10.1.
- **구현(PR-0b, 2026-12-17)**: 위젯은 `BookFloorRowFields.tsx`(별도 파일 — `ValuationDeltaTable` 583줄 유지). 이전 저장 행에도 평가 방법 라디오를 보인다(미선택 상태 + caption — 고르지 않으면 지금처럼 계산). 칩(`delta-floor-marker`)은 만들지 않았다 — 평가 방법 라디오가 그 역할을 한다. testid: `delta-basis-{rowId}-{supplementary|market|other}` · `delta-floor-statutory-book-{rowId}` · `delta-floor-copy-book-{rowId}` · `delta-floor-reason-{rowId}-{justified|not_justified}` · `delta-floor-applied-{rowId}` · `delta-floor-error-{rowId}` · 행 차액 `valuation-delta-row-delta-{rowId}` · 제4쪽 부기 `p4-book-floor-note`.

### 2.3 표시 분기 표

| 평가 방법 | 평가액 vs §55① 장부가액 | 사유 | 평가액 칸 | 적용액 줄 | 차액 열 | 확인 필요 칩 |
|---|---|---|---|---|---|---|
| 미지정(이전 입력)·시가·기타·평가기준일 < 2004.1.1. | 무관 | (숨김) | 입력값 | 없음 | 입력 평가액 − 장부 (현행) | 없음 |
| 보충적 | §55① 장부가액 미입력 | 무관 | 입력값 | 없음 | — | rose 줄 + ⑧ 차단 문구(§5) |
| 보충적 | 평가액 ≥ §55① 장부가액 | 라디오 노출(「이상이면 사유와 무관하게 평가액」 caption) | 입력값 | 없음 | 평가액 − 장부 | 없음 |
| 보충적 | 평가액 < §55① 장부가액 | 있음 | 입력값 | 없음 | 평가액 − 장부(△) | 없음 |
| 보충적 | 평가액 < §55① 장부가액 | 없음 | 입력값 | **장부가액 하한 적용** | 0 | 없음 |
| 보충적 | 평가액 < §55① 장부가액 | 미선택 | 입력값 | 없음 | — | rose 줄 + ⑧ 차단 문구(§5) |

- **적용액·차액·합계는 엔진 `resolveEvaluationDelta`의 행 도출값(「(엔진 문서 이름 계약 따름) 행별 적용액」)을 읽는다.** UI가 하한을 따로 계산하면 dual-truth다 — 현재 자산 행이 `evaluationAmount − bookAmount`를 직접 쓰는 부분(F-6)을 `resolved` 읽기로 바꾼다(부채 현가 행의 `derivedLiabilityAmount` 맵과 같은 모양). 입력 평가액 칸은 **고치지 않고** 그대로 둔다(저장값=사용자 입력).
- 합계 줄(① 자산 합계·평가차액)은 이미 `resolved`라 자동으로 따라온다.

### 2.4 다크 모드 짝 · 톤
- 적용액 박스: `rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-mono tabular-nums text-right text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200` (기존 `payable-derived` 박스와 같은 클래스 조합 — F-6).
- 확인 필요 칩: `TONE.amber.chip`. ⑧ rose 줄: `<ToneCard tone="rose" className="py-2"><p role="alert" className="text-caption">…` (기존 `valuation-delta-linked-injection-error` 선례).
- 칩 `tone="amber"`, 사유 라디오 `tone="amber"`(분리계산·특례 모드 의미 — 가이드 표). 미선택 옵션도 톤 배경 유지(컴포넌트 기본).

### 2.5 별지·결과 표시 (⑦)
- **제4쪽 `Page4ValuationDeltaTable`**: 자산 행 「평가액」 열에 **적용액**을 찍어 `평가액 − 장부 = 차액`이 닫히게 한다. 하한 적용 행은 계정과목 끝에 `*`, 표 아래(양식 틀 밖) 각주 1줄: 「* 장부가액 하한 적용 행 — 입력 평가액 N원, 정당한 사유 없음」. 문구·열 구성은 `besshi-form-constants.ts`에 단일 출처로 두고 PDF(`UnlistedStockBesshiPdfDocument`)와 공유한다. 공식 서식 replica 표는 gray 유지(톤 색 금지).
- 「모름」·「확인 필요」 고지는 없다(D-11). 하한 적용은 적용액 줄과 별지 각주로만 알린다.
- 마법사(상속·증여)에서도 같은 카드이므로 위젯이 그대로 나타난다 — 기본 OFF라 기존 입력 회귀 0(P-9 anchor는 엔진 쪽).

### 2.6 파일 크기
`ValuationDeltaTable.tsx` 572줄 + 약 60줄 ≈ 630줄(≤700 목표 안). 자산 행 JSX가 커지면 `ValuationDeltaAssetRow.tsx`로 추출(기회주의 — 700 초과 시).

---

## 3. PR-0c — 순자산 ③ 유보금액 행 단위 입력 모드

### 3.1 위치·순서
`NetAssetCalculationTable` 가. 자산총액의 ③ 줄 **바로 아래**(② 행 모드 잠금·평가차액 안내 `ToneCard`가 같은 자리에 끼는 선례 — F-7). UI 순서 = 엔진 순서(③은 행이 있으면 행 합, 없으면 총액).

### 3.2 레이아웃
```
③ + 법인세법상 유보금액              [ 265,465,336 ]  ← 행 모드 ON이면 disabled·계산값
 ┌ ToggleCard variant=card tone=violet ─────────────────────────────┐
 │ ☑ 행 단위 입력 모드   유보금액을 제50호(을) 행(과목)별로 입력      │
 │  과목        기말잔액(△ 가능)   ③에서 빼는 유보인가          ×  │
 │  [대손충당금][ -12,000,000 ] ( )㉠ (●)㉡ ( )㉢ ( )포함  [×] │
 │  [감가상각비][  80,000,000 ] ( )㉠ ( )㉡ ( )㉢ (●)포함  [×] │
 │  [+ 유보 행 추가]                                                 │
 │  행 합계 xxx원 − 빼는 행(㉠·㉡·㉢) xxx원 = ③ 산입액 xxx원          │
 └───────────────────────────────────────────────────────────────────┘
```
- 행 = 과목(text) · 기말잔액(`CurrencyInput allowNegative hideLabel hideUnit`) · 처리(`RadioCardGroup layout="inline" tone="violet"`, `㉠|㉡|㉢|포함` — value는 엔진 `CorpTaxReservedTreatment`, 각 옵션 `description`에 사유 전문: ㉠ 보험업법 책임준비금·비상위험준비금 부인 유보 / ㉡ 제충당금·제준비금 부인 유보 / ㉢ 상증령으로 평가한 자산의 가액에 포함된 부인 유보 / 포함 = 그 밖의 유보) · 삭제 ×. 행 추가 버튼은 `ValuationDeltaTable`의 행 추가 버튼 모양을 따른다(런처 아님).
- 행 한도: 「(엔진 문서 이름 계약 따름) 행 최대 수」 — 초과 시 추가 버튼 disabled + `n/최대` 표시(평가차액 표 `MAX_ASSET_ROWS` 패턴).
- 안내(`text-caption`): 「㉠·㉡·㉢은 평가서 작성방법이 ③에서 빼라고 정한 유보입니다(「평가심의위원회 운영 규정」 별지 제4호 서식 부표3 작성방법 3). 평가차액 행으로 다시 평가한 자산·예금의 유보는 ㉢입니다. 퇴직연금부담금처럼 ㉠~㉢에 이름이 없는 과목은 근거가 확인되지 않았습니다.」(V-4 ✅·잔여)
- 합계 줄은 세 숫자를 분리해 보인다(행 합계 / 제외 / ③ 산입액) — 이 값들은 엔진 도출값(「(엔진 문서 이름 계약 따름) ③ 행 도출 결과」)을 읽고 UI가 합산 술어를 복제하지 않는다.
- 엔진 `warnings`와 ③ 산입액 표시는 `useMemo(withResolvedEvaluationDelta …)` 경로 옆에서 같은 도출 함수로 미리보기 ⑧소계에 반영한다(`effectiveRaw` 확장 — 미리보기와 엔진 불일치 방지).

### 3.3 모드 전환 (평가차액 표 선례 + 보험법인 토글 파생 선례)
- ON 여부는 **데이터에서 파생**한다: `rowMode = rows.length > 0 || userOpened`(보험법인 토글 `insuranceHasValue || insuranceUserOpened` 패턴, IG-059 — `useState(hasRows)` 초기화 방식은 이력 복원 때 stale이라 따르지 않는다). `useEffect` 미러링 금지.
- OFF→ON: 빈 행 1개 생성. 기존 ③ 총액 칸 값은 **건드리지 않는다**(행이 있으면 엔진이 행 우선, 행을 지우면 총액으로 복귀).
- ON→OFF: 실제 입력(과목 또는 기말잔액≠0)이 있으면 `ConfirmDialog destructive` — 제목 「유보금액 행 입력을 폐기할까요?」, 설명 「입력한 행 N개가 모두 삭제되고 총액 입력으로 돌아갑니다. 지금 계산된 ③ 산입액(X원)이 총액 칸으로 이월됩니다. 행별 반영 여부 답은 사라집니다.」 확인 라벨 「삭제하고 총액 모드로」. 빈 행뿐이면 확인 없이 정리(`hasRowData` 기준 — 평가차액 표와 같음).
- 쓰기는 **한 번에**: 카드에 `handleDiscardReserveRows(carriedTotal)` 추가(U-11 — 행 비움과 총액을 한 객체로). 두 콜백 연달아 호출 금지.
- 이월값 = 현재 ③ 산입액(「(엔진 문서 이름 계약 따름)」). 반영 여부 판단이 총액에 접힌다는 사실을 확인 Dialog가 밝힌다.

### 3.4 별지 제2쪽 ③ 표시·인쇄
- `Page2NetAssetTable`의 ③ 줄은 **산입액 총액**을 찍는다(양식 틀 유지). 참조열(`BESSHI_P2_ASSET_ROWS[③].ref`)에 행 모드일 때 「행 명세 참조」를 넣는다(문구는 `besshi-form-constants.ts` 단일 출처).
- 표 아래(양식 틀 밖)에 **부속 명세표** 「③ 유보금액 행 명세 (별지 서식 외 부속)」: 열 `과목 | 기말잔액(△) | 반영 여부 | ③ 산입액`, 합계·제외 줄. gray replica 스타일(`border border-black text-micro`, 금액 `text-right font-mono tabular-nums`), `print:break-inside-avoid`. 행 모드가 아니면 렌더하지 않는다(총액 모드 = 현행 표시, 회귀 0).
- 제2쪽 분량 초과 여부는 **「확인 필요」** — 인쇄 미리보기로 실측 후, 넘치면 명세를 제2쪽→제4쪽 break 사이 자체 쪽으로 분리(제3쪽은 현재 미사용 — F-8).
- PDF: `UnlistedStockBesshiPdfDocument`에 같은 명세 추가 — 766줄이라 고치면 쪽 단위 파일로 기회주의 분리(계획서 §3.6). 화면·PDF 문구는 `besshi-form-constants.ts` 공유.
- 화면 입력 위젯 전체는 인쇄 대상 아님(`print:hidden` 부모 안). 인쇄에는 별지 영역만 나온다(기존 `StockValuationTool`의 `print:hidden` 구조 유지).

### 3.4.1 구현 결과 (PR-0c, 2026-12-17)
- 위젯 `ReserveRowsInput.tsx`(201줄) — 토글·행·합계 줄·오류·폐기 확인을 모두 담고, `NetAssetCalculationTable`(377줄)은 ③ 줄 아래에서 호출만 한다. 폐기는 카드 핸들러 없이 `onChange` 한 번(행 비움 + ③ 산입액 이월)으로 쓴다 — 표가 `netAssetValueRaw` 전체를 넘기는 구조라 U-11 조건을 그대로 만족한다.
- 처리 라디오 라벨에 사유를 붙였다(「㉠ 뺌 · 보험 책임준비금 등」 …) — inline 배치에선 `description`이 보이지 않는다(브라우저 실측).
- 행이 하나도 없는데 토글이 켜져 있으면 「행이 없으면 위 ③ 총액 칸의 금액을 씁니다」를 보인다(엔진 = 총액 경로).
- 별지 명세표: 화면은 `Page2NetAssetTable` 안 `ReserveRowsSpecTable`, PDF는 `UnlistedStockBesshiPdfNetAssetPages.tsx`의 `ReserveRowsPdf`(제2쪽과 함께 분리). 문구는 `BESSHI_P2_RESERVE_ROWS` 단일 출처. 제2쪽 분량 초과 여부는 「확인 필요」 그대로(PDF는 `wrap={false}`로 표가 쪽을 넘으면 다음 쪽으로 통째 이동).
- testid: `reserve-rows-toggle` · `reserve-row-add` · `reserve-row-account-{rowId}` · `reserve-row-balance-{rowId}` · `reserve-row-treatment-{rowId}-{value}` · `reserve-row-remove-{rowId}` · `reserve-rows-summary`·`-total`·`-excluded`·`-amount` · `reserve-rows-error` · 입력표 칸 `net-asset-{field}` · 별지 `p2-reserve-rows`·`p2-reserve-row-{rowId}`·`p2-reserve-total`·`-excluded`·`-amount`.
- ⑥ 마법사 사이드바: 엔진 결과 합만 읽어 변경 없음. 수동 브라우저: 상속 마법사 정식평가 편집창에서 행 2개 입력·처리 선택·합계 줄·③ 잠금·OFF 이월 확인(throwaway Playwright). API 요청 본문의 행 도달은 ⑫ strip 단언으로 대신했다(브라우저 Network 확인은 미수행).

### 3.5 파일 크기·톤
`NetAssetCalculationTable.tsx` 364 + 약 110 ≈ 475줄. 행 목록 JSX는 `ReserveRowsInput.tsx`(신규, 같은 폴더)로 분리해 표는 호출만 한다. 톤: ToggleCard·라디오 violet(표 카드가 violet — 평가차액 표가 emerald 카드에 emerald 토글을 쓰는 선례), 행 영역 안쪽 박스 `border-violet-200 bg-violet-50/60 dark:bg-violet-950/40`, ⑧ 오류 rose `ToneCard`.

---

## 3A. PR-0d — 영업권 입력 (구현 2026-12-17 · 초안 없이 구현 — 계획 D-13·D-16)

- 위치: `UnlistedStockV2Card` 영업권 표(섹션 8) 바로 앞, 번호 없는 amber `ToneCard` 「영업권 입력」(`GoodwillInputsSection.tsx`) — 계산 순서(입력 → 영업권 표). 번호를 달지 않아 뒤 섹션 번호가 그대로다.
- 칸: ① 「아. 매입 무체재산권(감가상각 후)」 `FieldCard`+`CurrencyInput`(`goodwill-intangible-input` · 빈칸 = undefined) ② 2호(사업개시일 자동 또는 칩) + 상속개시일·증여일 2015.2.3. 이후일 때만 `ToggleCard` 「§55③2호 단서 해당」(`goodwill-proviso-toggle` · 끄면 개인 기간 칸도 지운다) ③ 단서 ON + 2020.2.11. 이후: 연도 3칸마다 `RadioCardGroup inline`(`goodwill-slot-kind-{i}` 값 `corporate`/`personal`) + 직접 입력이면 `CurrencyInput allowNegative`(`goodwill-personal-amount-{i}`) · 칸 옆 법인 사업연도 순손익액(참고값) ④ 단서 ON + 2020.2.11. 전: rose 차단 안내(`goodwill-proviso-pre2020`) ⑤ 오류 rose(`goodwill-inputs-error` — ⑧·⑫와 같은 leaf 문구).
- 연동 표시: `CorporateInfoSection` 자동 판정 카드가 단서 ON이면 「영업권 합산(§55③2호 단서)」, 아니면 종전 문구 + 「해당하면 영업권 입력에서 켜세요」(2015.2.3. 전에는 안내 없음). 영업권 표: 단서 적용 한 줄(`goodwill-proviso-applied`) · 가 hint에 직접 입력 연도 · 아 hint 「§59② 단서」.
- 별지 제5쪽(화면·PDF)은 종전 「아」 칸이 엔진 값을 그대로 읽는다(변경 없음).
- 브라우저 확인(2026-12-17, 일회성 Playwright probe — 커밋 안 함): 상속 2025-06-30 · 사업개시 2023-03-01 · 순손익 5억·3억·0 · 자산 10억 → 단서 ON 영업권 284,309,007 → 2022 칸 직접 입력 1.2억 322,216,873 → 「아」 22,216,873 → 300,000,000 · 계산 요청 본문 `"goodwillInputs":{"section55_3_2Proviso":true,"personalPeriodSlots":[null,null,{"amount":120000000}],"purchasedIntangibleNet":22216873}` · API 정상 응답. 기존 `inheritance-unlisted-goodwill-textbook` E2E 통과.

## 4. PR-4 — PDF로 비상장주식 추가 (진입·분석·확인)

### 4.1 서버 래퍼 + prop 체인 (D-6)
```
app/tools/stock-valuation/page.tsx        (server — "use client" 제거, metadata 추가)
  pdfImportEnabled = !!process.env.ANTHROPIC_API_KEY
                     && (엔진 문서 이름 계약 따름: 전용 opt-in 게이트).ok   // D-5
  └ <StockValuationTool pdfImportEnabled={…} />        (client, 기존 파일)
      ├ state: editingItemId  (useState — store 아님)
      ├ <UnlistedPdfImportLauncher … />                 (Dialog 밖 · 신규)
      └ <StockValuationForm … selectedItemId={editingItemId}
            onSelectedItemIdChange={setEditingItemId} />   (controlled prop 신규)
            └ 편집 Dialog → StockItemEditor → UnlistedStockV2Card (변경 없음)
```
- `page.tsx`가 서버가 되므로 `metadata`(제목·설명)를 추가한다. `process.env` 평가 시점(요청마다/빌드 시)은 **「확인 필요」** — 1주택 페이지와 같은 패턴이고 production은 게이트가 `ok:false`라 해가 없다(F-9). 서버 route도 같은 게이트로 다시 막는다(엔진 문서).
- `StockValuationForm`에 **controlled 선택 prop**을 추가한다 — `addPanelOpen`/`onAddPanelOpenChange`와 같은 선례(F-3): 둘 다 주면 외부 상태, 아니면 기존 내부 `useState`. 마법사 호출부는 prop을 안 넘겨 회귀 0. (계획서 §3.1 「편집 Dialog를 연다」에 필요한데 계획서에 빠진 변경 — §9 C-1)
- `?new=1` 리셋(`useResetOnNewParam`)과의 관계: 출처 근거 상태(§4.8)는 `stockItems`에 있는 id만 렌더하도록 **파생**한다 — effect 불필요.

### 4.2 런처
`<Button type="button" variant="modalLauncher" size="sm" data-testid="unlisted-pdf-import-open" title="신고서·재무제표 PDF를 올려 비상장주식 평가 입력을 채웁니다(개발 서버 전용)">PDF로 비상장주식 추가</Button>` — 헤더와 평가기준일 카드 사이 `print:hidden flex justify-end`. `pdfImportEnabled === false`면 **렌더하지 않는다**(1주택 AI와 같음 — 안내 문구 없음). 런처는 편집 Dialog **밖**이라 Dialog 중첩이 없다.

### 4.3 업로드 Dialog (D-1·D-2·D-9)
```
┌ 신고서·재무제표 PDF로 비상장주식 추가 ───────────────────── [X] ┐
│ DialogDescription:                                               │
│  올린 PDF 내용이 분석을 위해 외부 AI 서비스(Anthropic)로          │
│  전송됩니다.  ← D-9 문구 그대로                                   │
│  AI는 문서의 숫자·사실만 읽고, 세무 판단은 질문으로 묻습니다.     │
│ [PDF 선택(여러 개)]  스캔 PDF도 읽습니다(느릴 수 있음)             │
│  1 법인세과표.pdf  3.2MB  [×]      합계 N개 · X MB / 상한 Y MB   │
│  2 재무제표.pdf    1.1MB  [×]                                    │
│  (rose role=alert) 형식·크기 오류 줄                              │
│                       [취소]            [분석 시작]              │
└──────────────────────────────────────────────────────────────────┘
```
- 파일 입력은 `type="file" accept="application/pdf,.pdf" multiple`(선택 대상 제외 타입 — 전체 선택 규칙 무관)을 숨기고 `<Button variant="outline">`으로 연다. 서식별 슬롯 없음(계획서 §3.1).
- **클라이언트 선검사**(서버가 다시 한다): 확장자·`file.type`, 앞 5바이트 `%PDF-`(`file.slice(0,5).text()`), 파일당·합계 크기 상한 — 상한 값은 「(엔진 문서 이름 계약 따름) 공유 상수」(V-2 확정 후, 화면·서버 같은 값). 같은 이름·크기 중복은 추가 거부 + 안내. 쪽 수·암호화 PDF는 클라이언트가 모르므로 서버 오류로 받아 표시.
- 분석 시작 = **요청 1회**(rate limit 1회로 센다 — 계획서 §3.8). 시작 전 caption: 「이 도구에 입력한 종목은 그대로 두고 새 비상장 종목 1건을 추가합니다.」
- 닫기: 분석 중에는 닫기/ESC/바깥 클릭을 가로채 `ConfirmDialog`(destructive, 「분석을 중단하고 닫기」). 분석 전·결과 확인 전 닫기는 확인 후 결과 폐기. 화면 언마운트(페이지 이동)는 abort(`useUnmountSignal` 패턴 — 파일은 `components/calc/one-house/`에 있으므로 **import 재사용 가능, 공용 위치 이동은 별건**).
- 컴포넌트 분리: `UnlistedPdfImportDialog.tsx`(상태기계 orchestrator) + `…UploadStep` `…ProgressStep` `…ReviewStep` `…QuestionPanel` `…MismatchPanel`(각 ≤300줄).

### 4.4 진행 화면 (NDJSON · 중단)
```
 분석 중입니다 (보통 1~3분 — 텍스트 1건 20~45초, 스캔 쪽은 더 걸립니다)
 ✓ 1 업로드·검사
 ✓ 2 쪽 분류        (총 N쪽 → M개 문서)
 ◐ 3 문서별 추출    2/7 완료
     ✓ 별지 제3호 2024   ✓ 별지 제15호 2024   ◐ 별지 제3호 2023   ○ …
 ○ 4 검산·매핑
 이번 분석 비용 약 $0.xxx (정가 기준 추정, 호출 n회 합산)          [분석 중단]
```
- 응답은 `fetch` + `res.body.getReader()`로 줄(NDJSON)마다 읽어 이벤트 reducer로 상태를 갱신한다. **이벤트 종류·필드명은 「(엔진 문서 이름 계약 따름)」**. `AbortController`는 실행마다 새로 만들어 `fetch`에 넘기고 「분석 중단」·확인 닫기·언마운트가 abort한다. 컨트롤러는 `useRef`, 생성은 시작 핸들러 안(렌더 중 생성 금지 — 개발 모드 effect 이중 실행 함정).
- 비용 줄은 호출별 usage를 **합산**해 보인다(1주택의 `OneHouseAiUsageCost`는 1회 단가라 합산 표시용 새 컴포넌트 `UnlistedPdfImportUsageCost`; 단가 계산 `usage-cost.ts` 재사용 — 계획서 §1).
- 경과 시간 라이브 카운터는 넣지 않는다(타이머 effect 불필요 — 이벤트 도착 때만 갱신).
- 중단 결과: 받은 이벤트는 화면에 남기되 「중단했습니다 — 결과를 쓰지 않습니다」 + 「파일 단계로 돌아가기」(파일 목록 유지).

### 4.5 분류 결과 요약 (진행 4단계 직후 ReviewStep 첫 카드)
`<ToneCard tone="sky" title="찾은 문서 · 빠진 문서">` — 문서 점검표(모든 줄 `data-testid="unlisted-pdf-doc-{kind}-{year}"`):

| 점검 항목 | 표시 |
|---|---|
| 별지 제3호 / 제15호 × 직전 3개 사업연도 | ✓ 「2024 · 199쪽」 / ✕ 「2022 없음」 |
| 평가기준일 재무상태표(가결산) · 별지 제50호(을) | ✓ / ✕ + 두 기준일 비교 |
| 손익계산서 · 회사 기본정보 · 평가차이 자료 · 기타사항 | ✓ / ✕ |
| 스캔 쪽 | 「스캔 — 원문 대조 불가, 검산으로만 확인」 caption |

- **누락 처리**: 빠진 항목은 amber 줄로 「이 문서가 없으면 해당 금액을 질문으로 받습니다.」 + 두 버튼 `[파일 추가하고 다시 분석]`(업로드 단계 복귀, 목록 유지) / `[없는 채로 계속]`. 값을 추정해 채우지 않는다. **평가기준일(가결산) 재무상태표가 없으면 rose 줄 「평가기준일 현재 재무상태표가 있어야 평가할 수 있습니다」 + `[없는 채로 계속]` 없음**(D-12). 보험업 법인(D-14)도 같은 방식으로 막는다. (정정 — 5회차: 「계산 시 입력 누락으로 막힙니다」는 사실이 아니었다. ⑧·Zod는 자산·부채 총계 0을 통과시킨다.)
- **분류 점검 질문(계획서 §3.2 결정론 점검 → 질문)** — 이 문서에서 UI 로컬 번호 C-1~C-4: C-1 같은 문서·연도 중복(라디오: 쪽 선택) · C-2 직전 3개 사업연도 누락(위 누락 처리와 통합) · C-3 법인명·사업자등록번호 불일치(라디오: 같은 법인의 표기 차이 / 다른 법인 쪽이라 제외) · C-4 제50호(을)↔재무상태표 기준일 불일치(라디오: 어느 쪽 기준일이 맞는지). 답이 없으면 확인 버튼 비활성.

### 4.6 J-1~J-12 질문 패널 (D-3)
`<ToneCard tone="amber" title="세무 판단 질문 {n}건 — 답하지 않으면 종목을 만들 수 없습니다">`, 질문마다 하위 카드: 번호 배지 `J-2`(`TONE.amber.badge`) + 질문문 + 대상 줄 목록(자산 행·제50호(을) 행 등 — 행마다 답).

| J·F | 위젯 | 옵션 (확정 답만 — D-11) |
|---|---|---|
| J-1 행별 | `RadioCardGroup inline` | ㉠ · ㉡ · ㉢ · 포함 (§3.2와 같은 위젯) |
| J-2 행별 | `CurrencyInput` + 〃 | (a) §55① 장부가액 금액(「재무상태표 금액과 같음」 버튼) · (b) 있음 · 없음 — 평가기준일 ≥ 2004.1.1.만 |
| J-3 종목별 | `RadioCardGroup stack` | 시가(금액) · 이동평균법 취득가액(금액) · 보충적 |
| J-4 항목별 | `stack` | ⑩ 벌금·과료·과태료·가산금·강제징수비 / ⑪ 의무 아닌 공과금 / ⑫ 징벌적 손해배상금 등(§21의2) / ⑬ 의무불이행 세액·가산세(§21 1호 — 원천징수·대리납부·간접국세 징수불이행분 포함, D-15) / ⑭ 과다경비 등(§26) / ⑰ 업무무관 비용(§27) / 차감 대상 아님 — 대상은 사전에 걸리지 않은 제15호 행 전부(처분 무관). 패널 머리 caption: 「그 해 법인세 가산세는 법인세액(⑧)에 이미 들어 있어 여기서 다시 빼지 않습니다」 |
| J-5 | `inline` | 확정분 · 아님 — 충당금만(준비금은 묻지 않음). caption: 「확정분은 재무상태표 금액 그대로 두고 따로 더하지 않습니다」 |
| J-6 | `CurrencyInput`(없으면 0 입력) | 금액 |
| J-7·J-8·J-10·J-11(a)·J-15 | `inline` 있음·없음 + 「있음」이면 `CurrencyInput`(금액) | 있음 / 없음 |
| J-9 ⑳ | `CurrencyInput` 2칸 | (a) 시인부족액 합계 · (b) 그 해 손금 추인한 전기 상각부인액 합계(제15호 추인 행 합계를 참고 caption) — 적용액 = (a) − (b) |
| J-11(b) | `CurrencyInput` 2칸 | 경과 미수이자(장부 미계상분) · 원천징수세액 상당액 |
| J-3b 종목별 | `inline` + `CurrencyInput` | 상호보유(→ 종목 생성 불가) / 아님 + 1주당 상증법 평가액 |
| J-16 | 행 추가 표(자산/부채 `RadioCardGroup inline` · 계정명 · 장부 · 평가액) + 「없음」 확인 | 있음 / 없음 — 안내: 확정 권리는 J-6, 영업권은 넣지 않음, 우발부채는 근거 미확인 |
| J-17·J-18·J-19 | `CurrencyInput`(없으면 0 입력) | 금액 — 문서에 값이 있으면 질문 대신 출처 배지 |
| J-20(상속만)·J-21·J-23 | `inline` 있음·없음 + 금액 | 있음 / 없음 |
| J-22 | 자본금 변동표 행 확인 표(종류 4값 `RadioCardGroup`·일자·주식수·1주당 납입/지급액) + 「없음」 확인 | 있음 / 없음 |
| J-24 | `inline` 해당·해당 안 함 + 개인사업 기간 **연도별 순손익액** 금액 칸(D-16 — 연도마다 1칸 · 법인전환 연도는 개인+법인 합계 1칸, 옆에 법인 부분 세무조정 금액을 참고값으로 표시 · FieldCard `hint`에 근거 「구법 국세청 해석 재삼46014-197: 사업소득금액 기준 + 법인 순손익 가감 규정 준용」 · 결과 확인 화면에 「법령에 산정 방법 없음 — 확인 필요」 고지). 상속개시일·증여일 2015.2.3. 전이면 J-24를 띄우지 않고, 2020.2.10.까지는 금액 칸을 숨긴다 | 해당 / 해당 안 함 |
| J-13 행별 | `inline` | §25 손금불산입(처분 오기) · §25 밖 조정 |
| J-14 연도별 | `CurrencyInput` | 이월결손금 공제 전 소득 기준 법인세액 — hint: 「서식 08·09는 이월결손금 때문에 0으로 적혀 있을 수 있어 자동 계산하지 않습니다」 |
| J-12 | §4.7 | 추출 오류 / 원본 오기 |
| F-1 | `CurrencyInput`(주식수) | 숫자 |
| F-2a·F-2b·F-4·F-5·F-9 | `inline` | 해당 / 해당 안 함 (F-2b는 평가기준일 2000.1.1.~2019.12.31.만 · F-4는 소득세법 §94①4호다목 기준 참고 비율 caption · F-5는 제3호 06 3개년 참고 · F-9 해당이면 종목 생성 불가) |
| F-2c | `stack` | §53⑧ 2~8호 각 호 / 없음 (2호면 보조 입력) |
| F-6 | `stack` | 가 청산·사업계속 곤란 / 나 휴업·폐업 / 라 부동산등 80% / 마 주식등 80% / 바 잔여 존속기한 3년 이내 / 해당 없음 — 라·마 참고 비율 caption |
| F-7 | `DateInput` | 사업개시일(추출값을 초기값으로 — 처음 재화·용역 공급일, 적격분할 신설법인은 분할 전 동일 사업부분 개시일) |
| F-8 | `CurrencyInput` | 1주당 액면가액(못 읽었을 때만) |
| F-3 | `inline` | 중소 / 중견 / 일반 — 직전 3개 사업연도 매출액 평균 참고 caption(중견 5천억원 미만 요건) |

- **미선택 초기값(자동 선택 없음)**. 확인 버튼은 모든 J·F(및 C) 질문에 답이 있어야 활성. 상단 「답하지 않은 질문 {n}건」 카운터 + 첫 미답 질문으로 이동 버튼(`scrollIntoView`).
- 「모름」 선택지는 두지 않는다(D-11). 패널 머리에 「사실을 확인할 수 없는 질문이 있으면 종목을 만들 수 없습니다 — 확인 후 다시 진행하세요」를 둔다.
- 금액 칸은 `CurrencyInput`(소수 없음), placeholder에 숫자 예시 금지 — 형식 설명은 `FieldCard hint`.
- J-1·J-2 답은 확인 후 **행 속성(PR-0b·0c)에 저장**되어 편집창에서 다시 보인다. J-3~J-11 답은 확정 사실이라 입력값 자체가 답을 담는다(D-11로 Q-UI-1 소멸).

### 4.7 교차검증 불일치 패널 (J-12 · 계획서 §3.4)
`<ToneCard tone="rose" title="검산이 맞지 않는 칸 {n}건">` — 불일치 1건당:
```
별지 제15호(2023) 손금산입 — 행 합 ≠ 합계 행
 행 합 xxx원 [199쪽 p.k 행…]   합계 행 xxx원 [쪽]      차이 +1,xxx,xxx원
 후보 행: 퇴직급여충당부채 「원문 숫자 문구」 [해당 쪽 열기]
 (●) 원본 오기 — 사용할 값 선택 → ( ) 행 합 값  ( ) 합계 행 값
 ( ) 추출 오류 — 원본을 보고 직접 입력 → [CurrencyInput]
```
- 값을 고쳐 넣지 않는다 — 사용자가 고른 값만 반영(계획서 §3.4). 숫자는 `text-right font-mono tabular-nums`.
- 「[해당 쪽 열기]」 = `URL.createObjectURL(file) + "#page=N"` 새 탭 링크. 브라우저별 `#page` 지원은 **「확인 필요」**(Playwright로 확인 불가 — 수동). 객체 URL은 Dialog 닫힘·언마운트 때 `revokeObjectURL`.
- J-12는 둘 중 하나를 골라야 한다. 고르지 않으면 `[확인하고 종목 만들기]`가 비활성이고 「검산 불일치를 해결해야 종목을 만들 수 있습니다」를 표시한다(D-11 · 계획서 §8 2회차 R-4).

### 4.8 출처 배지 · 확인 → 종목 생성
- 확인 단계의 「채울 칸 미리보기」: 섹션(법인 기본정보 / 1~3년전 사업연도 가산·차감 / 순자산 ①~⑱ / 평가차액 행 / ③ 행)별 `<details>`로 접되, **질문·불일치가 걸린 섹션은 열어** 둔다. 줄 = 칸 라벨 · 값(`text-right font-mono tabular-nums whitespace-nowrap`) · 출처 배지 · 대조 상태.
- 출처 배지: `<span className={TONE.slate.badge + " rounded px-1.5 py-0.5 text-caption"}>199쪽 코드 06</span>` (파일이 둘 이상이면 「파일명 p.199 코드 06」 — 쪽·코드 필드는 「(엔진 문서 이름 계약 따름) 출처」). 질문 답에서 온 값은 「질문 J-2 답」 배지.
- 대조 상태(1주택 `OneHouseAiVerifyBadge` 패턴): 「원문 일치」(emerald) / 「원문과 다름」(rose) / 「스캔 쪽 — 검산으로만 확인」(slate). 「원문과 다름」은 숨기지 않는다.
- **확인 → 생성**: `[이 내용으로 비상장주식 추가]` → 「(엔진 문서 이름 계약 따름) 병합 함수」가 `createDefaultUnlistedStockV2()` 위에 값을 얹어(추출 안 된 **금액** 칸은 J-17~J-19 등 질문의 답으로 채운다 — 답 없이 기본값 0으로 생성하지 않는다. 자동 안분·자동 채움 없음 · 정정 — 5회차) 새 `EstateItem`(`category:"unlisted_stock"`, `unlistedValuationMode:"formal"`, `id: newStockId()`)을 만든다. Tool이 `setFormData({ stockItems: [...stockItems, newItem] })` 후 Dialog를 닫고 `setEditingItemId(newItem.id)`로 편집 Dialog를 연다. 도구 `valuationDate`가 비어 있으면 문서의 평가기준일로 채우고, 다르면 amber 안내(V2 `evaluationDate` 문서값이 이 종목에서 우선 — 상장주식 영향 없음).
- 두 Dialog(업로드 → 편집) 전환의 포커스·중첩 동작은 **「확인 필요」** — 업로드 Dialog를 먼저 닫고 다음 틱에 편집 Dialog를 연다(E2E로 실측).
- 생성 후 화면: 목록 위 `<ToneCard tone="sky" title="PDF에서 채운 값 N칸 · 확인 필요 M건">`(접힘, `print:hidden`, `data-testid="unlisted-pdf-provenance"`)에 배지 목록을 보관한다. 이 상태는 Tool의 로컬 상태이며 **새로고침하면 사라진다**(값은 store에 남음).

### 4.9 취소·오류·부분 문서

| 상황 | 화면 | 보존 |
|---|---|---|
| 분석 중 중단 | 「중단했습니다」 + 파일 단계 복귀 | 파일 목록 유지, 결과 폐기 |
| 확인 단계에서 닫기 | `ConfirmDialog` 「추출 결과를 버리고 닫을까요?」 | 확인 시 폐기 |
| 형식·크기·중복 | 업로드 단계 rose `role="alert"` | 문제 파일만 제외 |
| 403 게이트 | 「이 서버에서는 PDF 분석을 쓸 수 없습니다」(런처가 안 보이는 상태와 불일치할 때만) | — |
| 429 | 「요청이 많습니다. 잠시 후 다시 시도하세요」 | 파일 유지 |
| 네트워크·서버·모델 오류 | 단계별 실패 표시 + rose 알림 + `[다시 분석]` | 파일 유지, 끝난 문서 결과는 **폐기**(부분 결과로 종목을 만들지 않음) |
| 문서 1건 추출 실패 | 그 문서 ✕ + 「전체 다시 분석」만 제공(문서 단위 재시도는 계획서에 없음 — Q-UI-3) | — |
| 일부 문서만 올림 | §4.5 누락 처리 | 계속 시 빠진 금액은 질문으로 받음 · 평가기준일 재무상태표가 없으면 계속 불가(D-12) (정정 — 5회차: ⑧이 금액 칸을 막지 않는다) |
| 쪽 분류 「기타」 | 목록에 「사용하지 않음」 | — |
| 모든 문서 실패·0건 분류 | 종목 생성 버튼 없음 | — |

---

## 5. 14지점 중 ⑤⑥⑦⑧ (UI 소관) — PR-0b · PR-0c · PR-4

| 지점 | PR-0b (§55① 후단 하한) | PR-0c (③ 행) | PR-4 |
|---|---|---|---|
| ①②③ | UI는 엔진 타입을 읽음. `makeNewRow` 기본 = 속성 미입력(OFF — Q-6 결정 대기) · 이력 복원은 `netAssetValueRaw`를 **통째 복사**(`lookup.ts:320`·`:533` 확인 — 행 속성 보존) | `EMPTY_NET_ASSET`에 배열 미입력 · 이력 복원 통째 복사라 행 배열 보존(확인됨) | 신규 폼 필드 없음(Dialog 상태기계는 로컬 `useReducer`) · store `stockItems`에 새 item 1건 |
| ④ API 변환 | V2 입력 통과 경로 확인(계획서 §3.6) | 〃 | 신규 클라이언트 호출 함수 `lib/calc/…-api.ts`(직접 fetch 금지) = (엔진 문서 이름 계약 따름) |
| ⑤ 위젯 | §2 `ValuationDeltaTable` 자산 행 칩+라디오+적용액 | §3 `NetAssetCalculationTable` ③ 행 모드 + `ReserveRowsInput` | §4 런처·Dialog 5단계·질문·불일치·확인 · `StockValuationForm` controlled 선택 prop |
| ⑥ 사이드바 | 도구는 사이드바 없음(F-2). 마법사 사이드바 selector 경로 **실측 확인 필요** | 〃 | 해당 없음 |
| ⑦ 결과 | Page4 적용액·각주·PDF · 도구 고지(엔진 `warnings`) | Page2 ③ 참조·부속 명세 · PDF(766줄 기회주의 분리) | 확인 단계 미리보기 + provenance 카드(결과 화면 산식은 기존 부표3 그대로 — 엔진 무변경) |
| ⑧ validate | 마커 ON·평가액<장부·사유 미선택 → 차단. **두 곳**: `validateUnlistedStockV2` + `buildStockValuationResult`(F-10) | 행 과목 비어 있음·반영 여부 미선택·행 수 초과 → 차단. 같은 두 곳 | 확인 단계 가드(질문 미답) · 생성된 종목의 ⑧은 기존 필수 칸 문구 |
| ⑫ Zod(참고) | `evaluationDeltaRowSchema` 속성 선언(미선언 시 침묵 strip, F-14) | `netAssetValueRaw` 행 배열 선언 + `accountName.min(1)`(⑧ 짝) | 해당 없음 |

**⑧ 문구 초안** (엔진 문서가 확정하면 조정 — UI가 먼저 보여 줘야 하는 것들):
- PR-0b: 「비상장주식 "{종목}" — 평가차액 자산 "{과목}"은 평가액이 장부가액보다 작아 정당한 사유 여부(있음·없음)를 선택해야 합니다.」 / 「… 평가차액 자산 "{과목}"의 §55① 장부가액(취득가액 − 감가상각누계)을 입력해야 합니다.」
- PR-0c: 「비상장주식 "{종목}" — 유보금액 행 "{과목}"의 처리(㉠·㉡·㉢·포함)를 선택해야 합니다.」 / 「… 유보금액 행의 과목을 입력해야 합니다.」 / 「… 유보금액 행은 최대 {n}개까지 입력할 수 있습니다.」
- 3중 패턴: UI display fallback 없음(미선택=차단)이라 API·validate 모두 「미선택=차단」으로 동일해야 한다.

---

## 6. 컴포넌트 규칙 준수 (`components/calc/CLAUDE.md`)

| 규칙 | 적용 |
|---|---|
| ToneCard·`tones.ts` | 안내·섹션·오류는 전부 `<ToneCard tone …>`(인라인 톤 하드코딩 금지). 배지·칩 `TONE[t].badge/chip`. 도메인 신호등 없음 |
| 라벨 타이포 | `text-xs`(hint·배지·서브제목)·`text-caption`·`text-micro`만. `text-[Npx]` 없음(기존 `EstimatedProfit` 설계서의 `text-[10px]`는 따르지 않는다) |
| 토글·라디오 | 칩·행 모드·반영 여부·J 질문 전부 `ToggleCard`/`RadioCardGroup`. native checkbox/radio 신규 없음(파일 입력은 type=file) · 미선택 옵션도 톤 배경 유지 |
| 다크 짝 | 새 클래스는 `text-amber-700 dark:text-amber-300` · `bg-amber-50/60 dark:bg-amber-950/40` · `border-amber-200 dark:border-amber-800`(rose·violet·sky 동일). 라이트 옅은 글자(`text-*-400~600`) 금지 → 700부터, 회색은 `text-muted-foreground`. 별지 replica 표는 gray 유지 |
| 모달 런처 | PDF 런처 = `Button variant="modalLauncher" size="sm"`. 행 추가·삭제·「다시 분석」·「분석 중단」은 런처가 아니라 일반 버튼(제외 목록) |
| 금액 칸 | `CurrencyInput`(+`parseAmount`)·`allowNegative`(△유보)·`hideUnit`, 표시 금액 `text-right font-mono tabular-nums whitespace-nowrap` |
| placeholder | 숫자 예시 없음. 형식 설명은 `FieldCard hint`. 기존 `placeholder="상증법"`·`"0"` 같은 줄은 건드리지 않되 새 칸에는 쓰지 않는다 |
| useEffect 미러링 | 없음 — ③ 모드·선택 상태는 파생/핸들러, 컨트롤러는 시작 핸들러, provenance는 렌더 파생. `useEffect`는 언마운트 abort·객체 URL 해제 cleanup에만 |
| 포커스 시 전체 선택 | `SelectOnFocusProvider`가 `app/layout.tsx`에 전역 적용(확인함) — 개별 `onFocus` 추가 안 함 |
| 결과 산식 | 한국어 풀어쓰기(「행 합계 − 빼는 행(㉠·㉡·㉢) = ③ 산입액」). 변수 약어·`floor()` 노출 없음 |
| 법령 | 조문 상수 문자열 리터럴 금지 → 새 조문 인용은 엔진 문서의 `legal-codes` 상수를 쓰고 `manifest/additions-*.ts` 등록은 엔진 소관 |
| Date | 클라이언트에서 `new Date(x)` 직접 호출 금지 — 병합 함수가 `lib/api/date-coerce.ts`(`toDate`/`toOptionalDate`)·UTC 달력으로 변환 |
| 800줄 | `ValuationDeltaTable` ≈630 · `NetAssetCalculationTable` ≈475 · Dialog 파일군 각 ≤300 · `UnlistedStockV2Card` 497+소량 · 별지 PDF 766 → 고치면 분리 |
| 접근성 | Dialog `DialogTitle`·`DialogDescription` 필수, 오류 `role="alert"`, 진행 목록 `aria-live="polite"` |

---

## 7. 검증 계획

### 7.1 E2E (`e2e/unlisted-stock-pdf-import.spec.ts` 신규 — 파일명만 확정)
- **저장소는 공개 — 교재 PDF·교재 원문 문구 커밋 금지**(계획서 §3.9). 합성 PDF만: `@react-pdf/renderer`(의존성 확인함)로 가상 법인(예: 「가상물산」)·임의 금액의 서식 모양 PDF를 `test.beforeAll`에서 `test.info().outputPath()`에 생성(바이너리 커밋 없음). 스캔 경로는 같은 쪽을 이미지로 래스터라이즈해 **텍스트 층 없는 PDF**로 만든다(D-2).
- **LLM 응답은 `page.route`로 NDJSON fixture를 `fulfill`** — 실호출 금지(e2e/CLAUDE.md §5). route 경로·이벤트 모양 = (엔진 문서 이름 계약 따름). 오류(500·429)·중단(abort) fixture도 둔다.
- **서버 게이트는 `page.route`로 못 연다**(e2e/CLAUDE.md §5-1 — 서버 렌더 게이트). `playwright.config.ts` `webServer.env`에 opt-in 변수=1과 더미 `ANTHROPIC_API_KEY`를 추가해야 한다(워크트리 `.env.local` 없음 선례). 이미 떠 있는 dev 서버를 재사용하면 env가 안 들어가므로 런처 부재 시 원인 안내 메시지로 실패시킨다. 게이트 OFF 렌더는 vitest 서버 컴포넌트 테스트(P-5)로 확인.
- 셀렉터: `data-testid`(§4.2·4.3 표기) 우선, 질문 라디오는 `getByRole("radio", { name })`(설명 합쳐짐 주의 — §2) · 질문별 `data-testid="unlisted-pdf-question-J-n"`로 스코프 · 날짜는 `fillDateAndVerify(scope)`.
- **hydration 대기(§6)**: 첫 단언 전 `waitForFunction`으로 런처/도구 루트 요소의 `__react` 키 확인. 토글·라디오 클릭 뒤 `aria-checked`/`toBeChecked` 결과를 단언하고 넘어간다(재클릭 재시도 금지). Dialog 재오픈 직후 `fill`은 초점 가로채기(메모리) — `toBeFocused` 대기.
- 시나리오: E-1 런처 노출→업로드 Dialog에 D-9 문구 · E-2 비PDF·중복·초과 거부 · E-3 정상(텍스트+스캔 혼합) 진행→분류 요약→J 답→확인→새 종목+편집 Dialog 열림+값 일치 · E-4 누락 문서 「없는 채로 계속」 · E-5 질문 미답·J-12 미선택 → 확인 비활성 · E-6 중단(abort)·500·429 · E-7 PR-0b: 마커 ON·평가액<장부·사유별 적용액/차이/고지 · E-8 PR-0c: 행 모드 ON/OFF 폐기 확인·③ 산입액·△ 입력 · E-9 새로고침 후 편집창이 행 속성·답 그대로(U-08 유형) · E-10 별지 제2·4쪽 표시(인쇄는 「전체 선택」 먼저).
- vitest(컴포넌트 `.test.tsx`): 질문 미답 시 버튼 비활성, `ConfirmDialog` 문구, ⑧ 두 곳 동일 술어(F-10) anchor.

### 7.2 수동 브라우저 확인 체크리스트 (미수행 시 보고서에 「미수행」 명시)
1. 개발 서버 opt-in ON/OFF에서 런처 표시·숨김, Network 탭에서 POST 1회·NDJSON 스트리밍 청크 도착. 2. 실제 스캔 PDF(비공개 로컬 파일)로 분류·J 질문·배지 확인(저장소 밖 평가셋 — 계획서 §3.9). 3. 분석 중 중단·ESC·바깥 클릭·페이지 이동. 4. 업로드→편집 Dialog 전환 포커스. 5. `[해당 쪽 열기]` `#page=N` 브라우저별(Chrome·Safari). 6. PR-0b·0c 행 모드 ON/OFF·폐기 Dialog·이력 복원·새로고침. 7. 별지 제2·4쪽 화면·인쇄 미리보기(쪽 넘침)·PDF 다운로드. 8. 다크 모드 전 화면(적용액 박스·칩·rose 알림 대비). 9. Network request body에 신규 속성(마커·사유·행 배열)이 실려 가는지(⑬⑭ 침묵 strip 확인). 10. 모바일 폭에서 행 grid 가로 스크롤·Dialog 높이.

---

## 8. 엔진 의존 목록 — 이름 확정표 (통합 검토 2026-12-17)

| # | UI가 필요로 하는 것 | 엔진 이름(엔진 문서 §1) |
|---|---|---|
| E-1 | §60③·§66 평가 자산 표시 | `EvaluationDeltaRow.bookFloor?: BookFloorSpec` — 있으면 ON |
| E-2 | §55① 장부가액 · 정당한 사유 2값 | `BookFloorSpec.statutoryBookAmount?: number` · `BookFloorJustification` = `"justified" \| "not_justified"` · 미입력·미선택 = ⑧ 차단 |
| E-3 | 행별 적용액·하한 적용 여부 | `resolveEvaluationDelta().assetRows: EvaluationDeltaResultRow[]`(`bookFloorApplied`·`enteredEvaluationAmount`) |
| E-4 | 자산 행 한도 | 기존 `MAX_ASSET_ROWS` 유지 |
| E-5 | ③ 행 배열 | `netAssetValueRaw.corpTaxReservedRows?: CorpTaxReservedRow[]`(`rowId`·`accountName`·`endingBalance`·`treatment?: CorpTaxReservedTreatment` — ㉠/㉡/㉢/포함 4값) |
| E-6 | ③ 행 도출 결과 | `resolveCorpTaxReserved(raw)` → `{ amount; source; rows[].counted }` · 미리보기는 `withResolvedCorpTaxReserved` |
| E-7 | ③ 행 최대 수 | `CORP_TAX_RESERVED_ROWS_MAX = 50` |
| E-8 | 별지 부속 명세·각주 라벨 | `besshi-form-constants.ts`에 UI가 추가(소유 = UI) |
| E-9 | 「모름」 확인 필요 문구 | **없음** — D-11로 폐기 |
| E-10 | 게이트 | `isUnlistedStockAiEnabled()` · 환경변수 `UNLISTED_STOCK_AI_DEV="1"` · prop `pdfAiEnabled`(본문 `pdfImportEnabled` → `pdfAiEnabled`로 읽는다) |
| E-11 | route·이벤트·오류 | `UNLISTED_AI_ROUTE` · `UnlistedAiStreamEvent`(`stage`·`usage`·`result`·`error`) · `UnlistedAiErrorCode` |
| E-12 | 크기 상한 | `UNLISTED_AI_LIMITS`(값은 V-2) |
| E-13 | 분류 결과·점검 | `UnlistedAiExtractResult.documents` · `CrossCheckFinding.kind`(`duplicate_document`·`missing_fiscal_year`·`identity_mismatch`·`basis_date_mismatch`) — 본문 C-1~C-4와 대응 |
| E-14 | 질문 | `UnlistedAiQuestion`(코드 `J-1~J-12`·`F-1~F-5`) · 문구 소유 = 엔진 `questions.ts` |
| E-15 | 검산 불일치·J-12 | `CrossCheckFinding` · J-12는 `buildFragment().blocked`로 확인 단계 차단 |
| E-16 | 출처·대조 상태 | `UnlistedAiSourceBadge`(`textCheck: match \| mismatch \| scan_unverified`) · `fieldSources` |
| E-17 | 병합 | `buildUnlistedItemFromAi(result, answers, base)`(`lib/calc/unlisted-stock-ai-apply.ts`) · 답 반영 미리보기 `buildFragment(bundle, answers)` |
| E-18 | usage 합산 | `UnlistedAiUsage`(엔진 `sumUsage`) |
| E-19 | 클라이언트 호출 함수 | 엔진 문서에 없음 → PR-4에서 `lib/calc/unlisted-stock-ai-api.ts`(NDJSON 읽기)로 신설 |
| E-20 | ⑧ 술어 | `validateBookFloorRows` · `validateCorpTaxReservedRows` — `inheritance-validate-unlisted.ts` + `stock-valuation-tool.ts` 두 곳 |

## 9. 계획서와의 모순·누락 · 미결 (확인 필요)

| # | 계획서 위치 | 내용 | 이 문서의 처리 |
|---|---|---|---|
| C-1 | §3.1 vs `StockValuationForm` 내부 상태 (F-3) | 「편집 Dialog를 연다」는 런처가 Dialog 밖(Tool)에 있는데, 열림 상태는 Form 내부 `useState`라 외부에서 못 연다. 계획서에 없는 변경 | `StockValuationForm`에 controlled 선택 prop 추가(§4.1) — 계획서 §3.1 갱신 필요 |
| C-2 | §3.5 J-12 「그 칸 비움 → ⑧ 차단」 | 금액 칸이 `number`(빈 값=0)라 기존 ⑧은 0과 비움을 구별하지 못해 **차단되지 않고 조용히 0으로 계산**된다(F-10·F-14: 필수 칸 검사는 존재 여부만) | 확인 단계에서 차단(§4.7). 근본 해법(미확정 칸 표시)은 엔진 필드 추가라 Q-UI-2 |
| C-3 | D-7 「수동 입력 경로에도 같은 규칙」 vs §3.6 「미입력 행은 지금과 같게」 | 수동 사용자는 마커를 켜야만 하한이 걸린다 — 기본 OFF면 법이 요구하는 하한이 **수동 경로에서는 기본 적용 안 됨**(AI 경로는 마커 ON으로 생성) | 기본 OFF(회귀 0, P-9)로 설계. 기본값 정책은 사용자 결정 Q-UI-4 |
| C-4 | §3.5 J-3 「(선택 사항) 미선택 = 본칙 보충적」 vs D-3 「기본값 쓰지 않음」 | 선택 사항이면 미답이 기본값이 된다 | J-3도 필수 응답으로 두고 「모름」이 같은 결과(§4.6) — 확인 요청 |
| C-5 | §3.7 「모름이면 결과 화면에 확인 필요를 고지」 vs D-8 취지(저장값에 근거가 남게) | J-1·J-2는 행 속성으로 남아 엔진이 고지하지만, J-3~J-11의 「모름」은 입력값에 흔적이 없어(0·없음과 동일) 새로고침·이력 복원 뒤 고지할 근거가 없다 | v1은 §4.8 로컬 provenance 카드(새로고침 시 소실). Q-UI-1 |
| C-6 | §3.6 PR-0c ⑥·§3.6 PR-0b ⑥ 「해당 여부 착수 시 확인」 | 도구 사이드바 없음(확인함) · 마법사 사이드바는 엔진 합계 경유로 보이나 selector 실측 전 | §5 「실측 확인 필요」 |
| C-7 | §6 PR 순서 vs PR-0c 이월 | ③ 행 모드 OFF 이월(총액에 반영 여부 판단이 접힘)은 평가차액 표 선례와 같지만 행 속성(답)이 소실된다 | §3.3 확인 Dialog가 소실을 명시. 이월 대신 「총액 칸을 비움」 선택안은 Q-UI-5 |

**사용자·엔진 합의 대기**: Q-UI-1(J-3~J-11 「모름」 흔적 보존 방식: 로컬 카드 vs 엔진 메모 필드) · Q-UI-2(J-12 미확정 칸 표시 필드) · Q-UI-3(문서 단위 재시도 route) · Q-UI-4(PR-0b 마커 기본값) · Q-UI-5(③ 행 폐기 시 이월 방식).

### 9.1 통합 검토 처리 결과 (계획서 §8 2회차)
- C-1 → 계획서 §3.1에 controlled 선택 prop 반영. C-2(Q-UI-2) → **확인 단계 차단으로 확정**(엔진 필드 추가 안 함). C-4 → J-3 필수 응답 확정. C-6 → 엔진 문서 §6.2 ⑥(사이드바는 엔진 결과 합 `sumEstateItemsValuation`) — 신규 항목 없음.
- Q-UI-3(문서 단위 재시도) → v1 범위 밖(계획서 §7). Q-UI-5(③ 행 폐기 이월) → 평가차액 표 선례(총액 이월 + 확인 Dialog 고지)로 확정.
- **사용자 결정 대기**: Q-UI-4 → 계획서 **Q-6**, Q-UI-1 → 계획서 **Q-7**.
- **D-11(2026-12-17)**: 「모름」 선택지 삭제 — C-4(J-3 필수)·C-5·Q-UI-1은 소멸. 모든 질문은 확정 답만, 미답이면 종목을 만들지 않는다.
- **4회차 법령 확인(2026-12-17, 계획 §8)**: §2 §55① 장부가액 칸·2004.1.1. 노출 게이트 · §3 처리 4값(㉠/㉡/㉢/포함, 근거 문구 확정) · §4.6 J-2(a)·J-4 가산세·J-13~J-15 반영.
- **5회차 평가서 작성요령 대조(2026-12-17, 계획 §8)**: 누락 처리 문구 정정(D-12·D-14 차단) · J-4 ⑭·⑰ · J-5 caption · J-9 ⑳ 2칸 · J-3b·J-16~J-24 · F-2a~c·F-6~F-9 위젯.
- **D-15(2026-12-17)**: J-4 ⑬ 선택지 문구 확정. ⑬에 금액이 있으면 확인 화면(§4.6)에 `buildFragment().notices`의 법령 문언 차이 고지를 그대로 보인다(UI가 문구를 만들지 않는다).
- **D-16(2026-12-17, 계획 6회차)**: J-24 개인사업 기간 연도별 순손익액 칸·전환 연도 합계 칸·「확인 필요」 고지 · 상속개시일·증여일 연혁 게이트(2015.2.3. 질문 · 2020.2.11. 금액 칸).
