# 비상장주식 PDF 자동 평가 — 질문 표시 후속 수정 계획

> 상태: **계획**(2026-12-18) · 다른 후속 수정과 한 PR로 묶는다(사용자 지시) · 검증 깊이 L2(사례 K 세액 불변 — BF-1 1주당 301,746)
> 상위 계획: [unlisted-stock-pdf-auto-valuation.plan.md](unlisted-stock-pdf-auto-valuation.plan.md) · [unlisted-stock-pdf-net-asset-automation.plan.md](unlisted-stock-pdf-net-asset-automation.plan.md)

## 1. J-22 자본금 변동 — 읽은 기록을 표로 보인다

### 1.1 현상 (2026-12-18 사용자 보고)

질문 카드에 「자본금 변동 기록(1건) — 문서 내용이 맞습니까?」와 근거 조문만 보이고, **무엇을 읽었는지(일자·종류·주식수·1주당 금액)가 없다** — 무엇을 확인하라는 질문인지 알 수 없다.

- 상위 계획 질문표(`unlisted-stock-pdf-auto-valuation.plan.md:245`)는 J-22 답을 「있음(**자본금 변동표 행 확인**: 종류 4값·1주당 납입/지급액)」으로 정했다 — 구현(PR-3b)이 행 표시를 빠뜨렸다. 계획 누락이 아니라 구현 누락이다.
- 코드: 제목·근거는 `lib/calc/unlisted-stock-ai-questions.ts:103-104`, 답 칸은 라디오 2개뿐(`components/calc/tools/unlisted-pdf/UnlistedPdfAnswerField.tsx:178-182`). 질문 항목에는 건수 문자열(`note`)만 실린다(`lib/unlisted-stock-ai/map-net-asset.ts:175`).
- 사례 K 읽은 값(실호출 3회 모두 같음 · 정답 파일과 일치): 2024-03-27 · 유상증자 · 10,000주 · 1주당 10,000원 · 1쪽.

### 1.2 함께 고칠 결함 후보 — 답이 화면 시점의 옛 목록을 저장한다

- 「문서 내용이 맞음」을 누르면 답에 `ctx.capitalChanges`를 그대로 저장한다(`UnlistedPdfAnswerField.tsx:180`).
- `ctx`는 **J-12 답을 반영하기 전** 원본 묶음으로 만든다(`UnlistedPdfImportDialog.tsx:62-70` — `mapNetAsset(result.bundle)`). 반면 질문·조각은 J-12 답으로 고친 묶음으로 다시 매핑한다(`lib/unlisted-stock-ai/build-fragment.ts:47-59` `patchBundle`).
- 매핑은 인쇄 문자열과 금액이 어긋난 변동 행을 J-12로 보내고 목록에서 뺀다(`map-net-asset.ts:163-167` · `checked` `:68-72`).
- ⇒ 코드 경로상: 주식수·1주당 금액 인쇄가 어긋난 행이 있으면, J-12에 답해도 J-22 답(옛 목록)에는 그 행이 없고, 조각은 답의 목록으로 덮어써(`build-fragment.ts:191`) **그 증자·감자가 조용히 빠진다**. 또 `note`는 빼고 남은 건수(`page1.capitalChanges.length`)인데 질문 조건은 원래 건수(`corp.data.capitalChanges.length`)라, 1건이 전부 빠지면 「(0건)」 질문이 뜬다.
- **V-1(확인 필요)**: 위는 코드 읽기로 추적한 것이다 — probe로 재현하지 않았다. 사례 K는 인쇄가 맞아 닿지 않는다. 구현 첫 단계에서 anchor(JD-3)로 재현한 뒤 고친다. 재현되지 않으면 1.3 ②를 빼고 표시만 고친다.

### 1.3 설계

① **질문 항목이 행을 싣는다** — `PendingItem`에 `capitalRows?: (DraftCapitalChange & { page: number })[]`를 더하고, `map-net-asset.ts`가 J-22를 만들 때 `page1.capitalChanges`와 각 행의 쪽(`shares.page`)을 넣는다. `note`(건수)는 `capitalRows.length`에서 만든다.

② **답은 「맞음/변동 없음」만 저장한다** — J-22 답 타입을 `{ code: "J-22"; changes: DraftCapitalChange[] }` → `{ code: "J-22"; confirmed: boolean }`으로 바꾼다. `build-fragment.ts`는 `confirmed`이면 **그 시점 질문 항목의 `capitalRows`**(J-12 반영 후 매핑)를, 아니면 빈 목록을 쓴다. 이로써 1.2가 닫히고 `AnswerContext.capitalChanges`와 대화상자 `ctx`의 그 줄은 쓰임이 없어져 지운다.
   - 답 검증(`answer-validate.ts:47-48`): `typeof a.confirmed === "boolean"`.
   - 원래 건수 중 J-12로 빠진 행이 있으면 J-22 카드에 「N건 중 M건은 인쇄 숫자 확인(J-12)에 답하면 표에 나옵니다」를 보인다 — J-12가 미답이면 어차피 종목을 만들지 않는다(D-11).

③ **카드에 표를 보인다** — `UnlistedPdfAnswerField`의 J-22 칸 라디오 위에 표:

| 일자 | 종류 | 주식수 | 1주당 금액 | 쪽 |
|---|---|---|---|---|
| 2024-03-27 | 유상증자 | 10,000주 | 10,000원(납입액) | 1 |

- 종류 라벨: `paid_in` 유상증자 · `free_issue` 무상증자 · `capital_reduction` 유상감자 · `free_reduction` 무상감자. 1주당 금액 뒤 괄호는 유상증자 「납입액」 · 유상감자 「지급액」 · 무상이면 칸에 「—」.
- 금액 칸은 고정폭·우측정렬(skill `amount-column-align`). 날짜 표시 형식은 구현 때 이 대화상자의 다른 날짜 표시를 grep해 맞춘다(확인 필요).
- testid: 행 `unlisted-pdf-answer-J-22-row-{i}`.

④ **문구** — 제목 「자본금 변동 기록 N건을 PDF에서 읽었습니다 — 아래 표가 문서와 맞습니까?」 · 근거 줄 「상증령 §56③ 단서·⑤ — 맞으면 사업연도별 순손익(라)과 환산주식수(바)에 반영합니다」. 선택지 「문서 내용이 맞음」 · 「변동 없음(문서 기록이 잘못 읽힘)」.

### 1.4 결정 대기

| ID | 질문 | (a) | (b) | 추천 |
|---|---|---|---|---|
| Q-1 | AI가 행을 잘못 읽었을 때(인쇄 문자열과 금액은 맞지만 원문과 다를 때) 고칠 길 | 표시만 — 지금처럼 「맞음/변동 없음」 둘뿐. 잘못 읽힌 기록은 바른 답이 없다(「변동 없음」도 틀린 답) | 「값을 고침」 셋째 선택지 — 행마다 일자·주식수·1주당 금액 칸(F-8 「값을 고침」과 같은 꼴). +약 40분 · 답 타입에 `overrides` | (b) — (a)면 잘못 읽힌 경우 틀린 평가 외에 고를 답이 없다(D-11 「모름」 없음과 같은 이유) |

### 1.5 테스트 계획 · 안전망

| ID | 파일 | 단언 |
|---|---|---|
| JD-1 | `__tests__/lib/unlisted-stock-ai/map-net-asset.test.ts` | 사례 K 픽스처 → J-22 `capitalRows` = [2024-03-27 · paid_in · 10,000 · 10,000 · 1쪽] · `note` 「1건」 |
| JD-2 | `__tests__/components/unlisted-pdf-import-dialog.test.tsx` | J-22 카드에 `row-0`이 있고 「2024-03-27」·「유상증자」·「10,000」이 보인다 · 「문서 내용이 맞음」 → 답함 |
| JD-3 | `__tests__/lib/unlisted-stock-ai/build-fragment-case-k.anchor.test.ts` | 변동 행 주식수 인쇄 어긋남 → J-12 · J-12 답 + J-22 맞음 → 조각 `capitalChanges`에 그 행이 있다(1.2 재현 → 수정 후 통과) |
| 기존 | 같은 앵커 BF-1 | 사례 K 1주당 301,746 불변(세액 불변 단언) |

mutation(구현 후): P-1 표 렌더 제거 → JD-2만 실패 · P-2 `build-fragment`가 `capitalRows` 대신 옛 목록을 쓰게 되돌림 → JD-3만 실패 · P-3 `note`를 원래 건수로 되돌림 → JD-1 실패.

손볼 파일(예상 7): `pending.ts` · `answers.ts` · `answer-validate.ts` · `map-net-asset.ts` · `build-fragment.ts` · `unlisted-stock-ai-questions.ts` · `UnlistedPdfAnswerField.tsx`(+ 대화상자 `ctx` 한 줄) · 테스트 3. 시간: Q-1 (a) 약 45분 · (b) 약 1시간 30분.

### 1.6 범위 밖

- 대화상자 `ctx.realEstate`도 J-12 반영 전 묶음에서 만든다(`UnlistedPdfImportDialog.tsx:67`) — 같은 꼴의 시점 차이 가능성. 이번에 고치지 않고 적어 둔다(확인 필요).
