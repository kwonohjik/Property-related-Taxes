# 비상장주식 PDF 자동 평가 — 질문 표시 후속 수정 계획

> 상태: **계획 · 결정 완료**(2026-12-18 — Q-1 (b) · Q-2 (b)) · 다른 후속 수정과 한 PR로 묶는다(사용자 지시) · 검증 깊이 L2(사례 K 세액 불변 — BF-1 1주당 301,746)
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

② **답은 선택과 고친 값만 저장한다** — J-22 답 타입을 `{ code: "J-22"; changes: DraftCapitalChange[] }` → `{ code: "J-22"; mode: "doc" | "fix" | "none"; overrides?: Record<number, { changeDate?: string; sharesIssued?: number; pricePerShare?: number }> }`으로 바꾼다(Q-1 (b)). `build-fragment.ts`는 `doc`이면 **그 시점 질문 항목의 `capitalRows`**(J-12 반영 후 매핑)를, `fix`이면 그 행들에 `overrides`(행 번호 → 고친 칸)를 덮은 것을, `none`이면 빈 목록을 쓴다. 종류(`changeType`)는 고치지 않는다(V-3). 이로써 1.2가 닫히고 `AnswerContext.capitalChanges`와 대화상자 `ctx`의 그 줄은 쓰임이 없어져 지운다.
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

### 1.4 결정 (2026-12-18 사용자)

| ID | 질문 | (a) | (b) | 추천 |
|---|---|---|---|---|
| Q-1 | AI가 행을 잘못 읽었을 때(인쇄 문자열과 금액은 맞지만 원문과 다를 때) 고칠 길 | 표시만 — 지금처럼 「맞음/변동 없음」 둘뿐. 잘못 읽힌 기록은 바른 답이 없다(「변동 없음」도 틀린 답) | 「값을 고침」 셋째 선택지 — 행마다 일자·주식수·1주당 금액 칸(F-8 「값을 고침」과 같은 꼴). +약 40분 · 답 타입에 `overrides` | (b) — (a)면 잘못 읽힌 경우 틀린 평가 외에 고를 답이 없다(D-11 「모름」 없음과 같은 이유) · **결정: (b)** |

### 1.5 테스트 계획 · 안전망

| ID | 파일 | 단언 |
|---|---|---|
| JD-1 | `__tests__/lib/unlisted-stock-ai/map-net-asset.test.ts` | 사례 K 픽스처 → J-22 `capitalRows` = [2024-03-27 · paid_in · 10,000 · 10,000 · 1쪽] · `note` 「1건」 |
| JD-2 | `__tests__/components/unlisted-pdf-import-dialog.test.tsx` | J-22 카드에 `row-0`이 있고 「2024-03-27」·「유상증자」·「10,000」이 보인다 · 「문서 내용이 맞음」 → 답함 |
| JD-3 | `__tests__/lib/unlisted-stock-ai/build-fragment-case-k.anchor.test.ts` | 변동 행 주식수 인쇄 어긋남 → J-12 · J-12 답 + J-22 맞음 → 조각 `capitalChanges`에 그 행이 있다(1.2 재현 → 수정 후 통과) |
| 기존 | 같은 앵커 BF-1 | 사례 K 1주당 301,746 불변(세액 불변 단언) |

- 답 검증: `doc`·`none`은 그대로 유효 · `fix`는 고친 날짜가 ISO 날짜이고 주식수가 양의 정수, 1주당 금액이 0 이상 정수일 때만.
- **V-3(확인 필요)**: 종류(유상·무상·증자·감자)를 잘못 읽은 경우 — 셋째 선택지로도 못 고친다. 사례 K 3회 모두 종류가 맞았다. 실제로 나오면 종류 칸을 더한다.

| JD-4 | 대화상자 테스트 | 「값을 고침」 → 행 0 주식수 12,000으로 고침 → 조각 `capitalChanges[0].sharesIssued` 12,000 · 일자·1주당 금액은 문서 값 |

mutation(구현 후): P-1 표 렌더 제거 → JD-2만 실패 · P-2 `build-fragment`가 `capitalRows` 대신 옛 목록을 쓰게 되돌림 → JD-3만 실패 · P-3 `note`를 원래 건수로 되돌림 → JD-1 실패 · P-9 `fix`에서 `overrides`를 무시 → JD-4 실패.

손볼 파일(예상 7): `pending.ts` · `answers.ts` · `answer-validate.ts` · `map-net-asset.ts` · `build-fragment.ts` · `unlisted-stock-ai-questions.ts` · `UnlistedPdfAnswerField.tsx`(+ 대화상자 `ctx` 한 줄) · 테스트 3. 시간: 약 1시간 30분(Q-1 (b)).

### 1.6 범위 밖

- 대화상자 `ctx.realEstate`도 J-12 반영 전 묶음에서 만든다(`UnlistedPdfImportDialog.tsx:67`) — 같은 꼴의 시점 차이 가능성. 이번에 고치지 않고 적어 둔다(확인 필요).

## 2. J-12 검산 불일치 — 어느 사업연도·몇 쪽 서식인지 보인다

### 2.1 현상 (2026-12-18 사용자 보고)

제15호가 3개(사업연도마다) 있는데 J-12 카드 제목이 「검산이 맞지 않습니다 — 제15호 손금산입·익금불산입 행 합 = 합계 — 적힌 값 … · 계산 값 …」뿐이라 **어느 연도 서식인지 모른다** — 원본을 찾아 확인할 수 없다.

사례 K(실호출 3회차 추출 결과로 확인):

| 서식 | 쪽 | 적힌 손금산입 합계 | 행 합 |
|---|---|---|---|
| 2024 사업연도 제15호 | 5 | 1,020,765,846 | 1,021,765,846 |
| 2023 사업연도 제15호 | 7 | 794,463,282 | 963,003,282 |
| 2022 사업연도 제15호 | 9 | 1,400,232,992 | 1,400,232,992(일치 — 질문 없음) |

### 2.2 원인 (코드 확인)

- 연도 표시 도우미 `year(p)`가 이미 있다(`lib/calc/unlisted-stock-ai-questions.ts:12` — `p.fiscalYearEnd`가 있으면 「2024 사업연도 」). J-4·J-13·J-14·missing_amount는 쓰지만 **J-12 제목(`:83-84`)은 쓰지 않는다**.
- 검산에서 나온 J-12(`lib/unlisted-stock-ai/post-questions.ts:45` 평가차이 자료 · `:51-54` 제15호 행 합 · `:63-66` 제3호 등식)는 **`fiscalYearEnd`를 싣지 않는다** — 문서에는 있다(`docKey` `form15:2024-12-31:0` · `data.fiscalYearEnd` · `pages`).
- 매핑에서 나온 J-12(인쇄 문자열 ≠ 금액)는 제6쪽 쪽이 `fiscalYearEnd`를 싣지만(`map-fiscal-years.ts:55`) 제목이 안 써서 역시 안 보인다. 순자산 쪽(`map-net-asset.ts:70`)은 평가기준일 문서라 연도가 없다 — 쪽만 보이면 된다.

### 2.3 설계

① `PendingItem`에 `pages?: number[]`를 더한다. 검산 J-12 3곳과 매핑 J-12 2곳(`map-fiscal-years.ts:55` · `map-net-asset.ts:70`)이 그 문서의 `fiscalYearEnd`(제3호·제15호만)와 `pages`를 싣는다.

② J-12 제목 = `${year(p)}${서식 이름}(${쪽}쪽) 검산이 맞지 않습니다 — …`. 예: 「2023 사업연도 제15호(7쪽) 검산이 맞지 않습니다 — 손금산입·익금불산입 행 합 = 합계 — 적힌 값 794,463,282 · 계산 값 963,003,282」. 쪽 표기는 `cross-check.ts:208` `pagesLabel`(이어진 쪽 「4~8」)을 공용으로 꺼내 쓴다.

③ 참고 줄의 내부 경로를 숨긴다 — 지금 「참고 — rows[14].amount 국세환급금이자: 500,000」처럼 금액 경로가 그대로 보인다. `related` 항목에 `path?: string`을 더해 경로는 거기 두고 화면 라벨은 「국세환급금이자(15번째 행)」로 한다. 「값을 고침」은 지금 라벨을 잘라 경로를 얻는다(`UnlistedPdfAnswerField.tsx:170`) → `r.path`를 읽게 바꾼다. 제3호(`codes.21`)·평가차이 자료 참고 줄도 같은 방식.

### 2.4 테스트 계획 · 안전망

| ID | 파일 | 단언 |
|---|---|---|
| JY-1 | `__tests__/lib/unlisted-stock-ai/post-questions.test.ts`(또는 사례 K 앵커) | 사례 K → 제15호 J-12 2건의 `fiscalYearEnd` = 2024-12-31 · 2023-12-31, `pages` = [5] · [7] |
| JY-2 | `__tests__/components/unlisted-pdf-import-dialog.test.tsx` | 제15호 J-12 카드 제목에 「2023 사업연도 제15호(7쪽)」 · 참고 줄에 「rows[」가 없다 |
| JY-3 | 같은 대화상자 테스트 | J-12 「값을 고침」으로 고친 값이 그 행 금액에 들어간다(경로를 `r.path`로 읽어도 동작 — 기존 동작 고정) |

mutation: P-4 J-12 제목에서 `year(p)` 제거 → JY-2 실패 · P-5 post-questions에서 `fiscalYearEnd` 제거 → JY-1 실패 · P-6 「값을 고침」 경로를 라벨 자르기로 되돌림 → JY-3 실패.

- **V-2(확인 필요)**: J-12 말고 연도별 질문(J-9·J-10·J-15 하단 묶음 등) 중 제목에 연도가 안 보이는 것이 더 있는지 — 구현 때 사례 K 화면 전수로 확인하고 있으면 같은 방식으로 고친다.

손볼 파일(예상): `pending.ts` · `post-questions.ts` · `map-fiscal-years.ts` · `map-net-asset.ts` · `cross-check.ts`(`pagesLabel` export) · `unlisted-stock-ai-questions.ts` · `UnlistedPdfAnswerField.tsx` · 테스트 2. 시간: 약 40분. 세액 불변(표시·경로 키만) — BF-1 불변으로 확인.

## 3. 「이 내용으로 비상장주식 추가」가 꺼진 이유를 버튼 옆에 보인다

### 3.1 현상 (2026-12-18 사용자 보고)

J-20(피상속인 사망 퇴직수당금 등 ⑮)이 해당 없어 금액을 비워 두었더니 추가 버튼이 꺼졌다. 화면 아래에서는 **왜 꺼졌는지 알 수 없다**.

### 3.2 원인 (코드 확인)

- 버튼은 `disabled={!fragment?.input}`(`components/calc/tools/unlisted-pdf/UnlistedPdfImportDialog.tsx:187`). `input`이 `null`인 경우는 **답하지 않은 질문이 있거나 차단 사유가 있을 때뿐**이다(`lib/unlisted-stock-ai/build-fragment.ts:222` — 그 뒤 `:272`는 항상 `input`을 돌려준다).
- J-20은 금액 칸 하나(기본 `Amount` 칸)이고 「없으면 0」이라고만 적혀 있다(`lib/calc/unlisted-stock-ai-questions.ts:99-100`). 빈 칸은 답이 아니다(D-11 — 기본값으로 채우지 않는다) → 답하지 않은 질문 1건 → `input` null.
- 남은 질문 수는 질문 표 **맨 위** 한 줄에만 있다(`UnlistedPdfQuestionTable.tsx:94-96`). 답하지 않은 카드는 테두리만 붉다. 질문이 30건 넘게 이어져 맨 아래 버튼에서는 보이지 않는다.

### 3.3 설계

① **버튼 왼쪽에 이유 한 줄**: 업로드 단계가 이미 쓰는 자리·모양(`UnlistedPdfImportDialog.tsx:168-170` `mr-auto text-caption` · testid `unlisted-pdf-basics-issues`)을 검토 단계에도 둔다. testid `unlisted-pdf-add-reason`.
   - 차단 사유가 있으면: 첫 차단 사유 문장(질문 표 대신 요약 카드에 이미 보이는 그 문장).
   - 답하지 않은 질문이 있으면: 「답하지 않은 질문 N건 — 첫째: J-20 피상속인 사망으로 지급이 확정된 퇴직수당금…」 + 「그 질문으로 이동」 버튼(그 카드로 스크롤하고 첫 입력 칸에 초점). 카드 testid는 이미 있다(`unlisted-pdf-q-${id}`).
   - 버튼이 켜지면 이 줄은 없다.

② **「없으면 0」 금액 질문에 「없음」 선택지 (Q-2)** — 아래 결정에 따른다.

### 3.4 결정 (2026-12-18 사용자)

| ID | 질문 | (a) | (b) | 추천 |
|---|---|---|---|---|
| Q-2 | 「없으면 0」 금액 질문(J-20 등)을 어떻게 답하게 하나 | 지금대로 금액 칸만 — 없으면 0을 직접 친다. 이유 줄(3.3 ①)이 「J-20 미답」을 알려 준다 | J-16처럼 먼저 「있음 / 없음」을 고르고, 있음이면 금액 칸 — 없음 = 0으로 답함. 기본값 채움이 아니라 사용자가 고른 답이라 D-11과 맞는다 | (b) — 「해당 없음」을 0 입력으로 표현해야 한다는 것을 사용자가 알기 어렵다(이번 보고가 그 경우) · **결정: (b)** |

대상(구현 때 `UnlistedPdfAnswerField.tsx`의 기본 `Amount` 칸으로 떨어지는 질문 중 「없으면 0」·「해당하지 않으면 0」 문구가 있는 것 — 질문 문구 파일 `:72`·`:94`·`:100`·`:102`·`:106` = J-6·J-17·J-20·J-21·J-23 후보. J-11·J-18은 전용 칸이라 따로 확인 — **확인 필요**). 답 타입은 그대로 `{ amount }` — 「없음」이 `amount: 0`을 넣는다. 「있음」인데 금액이 비면 미답.

### 3.5 테스트 계획 · 안전망

| ID | 파일 | 단언 |
|---|---|---|
| AR-1 | `__tests__/components/unlisted-pdf-import-dialog.test.tsx` | 사례 K 상속 · J-20만 비움 → 버튼 꺼짐 · `unlisted-pdf-add-reason`에 「답하지 않은 질문 1건」·「J-20」 |
| AR-2 | 같은 파일 | 「그 질문으로 이동」 → J-20 카드 안 입력 칸에 초점 |
| AR-3 | 같은 파일 | 전부 답함 → 버튼 켜짐 · 이유 줄 없음 |
| AR-4 | 같은 파일 | J-20 「없음」 → 답함 · 조각 `otherProvision` 0 |

mutation: P-7 이유 줄 렌더 제거 → AR-1 실패 · P-8 「없음」이 `amount`를 넣지 않게 → AR-4 실패.

시간: 약 1시간(Q-2 (b)). 세액 불변.

## 4. 묶음 합계

1~3절 한 PR · 예상 약 3시간 10분(구현 + 앵커 + mutation + 브라우저 확인). 다른 후속 수정이 더 오면 4절 앞에 절로 더한다.

## 5. 구현 결과 (2026-12-18)

- **V-1 재현 ✅**(probe): 주식수 인쇄가 어긋난 변동 행 → J-22 「(0건)」 질문 · 대화상자 `ctx` 목록 0건 → 「문서 내용이 맞음」이 빈 목록을 저장 → 증자가 빠진다. 고친 뒤 앵커 JD-3b가 엔진 입력까지 지킨다(유상증자 행이 돌아오면 J-21이 새로 생겨 답을 쌓아 한 번 더 답한다 — 화면과 같다).
- **설계 정정**: 2.3 ①의 「J-12를 만드는 5곳이 쪽·연도를 싣는다」 대신 `build-fragment.ts` `collect`의 한 곳(`locate`)에서 J-12에 그 문서의 `pages`와(제3호·제15호면) `fiscalYearEnd`를 붙인다 — 같은 결과, 손볼 곳 1. 제목 꼴은 「검산이 맞지 않습니다(2023 사업연도 · 7쪽) — 제15호 …」(서식 이름은 원래 문구에 이미 있다).
- **Q-2 대상 확정**: 기본 금액 칸으로 떨어지는 「없으면 0」 질문 J-6·J-17·J-20·J-21·J-23. J-11·J-18은 전용 칸이라 이번에 바꾸지 않았다(사례 K는 둘 다 금액이 있다). 자동 판정 J-17을 「바꾸기」로 열면 금액 ≠ 0이라 「있음」으로 보인다.
- **테스트**: `__tests__/lib/unlisted-stock-ai/question-display-fixes.test.ts`(JD-1·JD-3·JD-4·JY-1~1c) · `__tests__/components/unlisted-pdf-question-display-fixes.test.tsx`(JD-2·JY-3·AR-1~4) · 앵커 JD-3b·JD-4b · 대화상자 UP-4. 사례 K BF-1 1주당 301,746 불변.
- **mutation P-1~P-9**: 전부 의도한 테스트가 잡았다(P-6은 처음에 살아남아 JY-3을 더했다 · P-2는 「옛 목록 사용」 그대로 되돌린 꼴).
- **브라우저**(개발 서버 · 추출 API는 실호출 3회차 결과로 모의 — API 비용 없음): J-22 표·「값을 고침」 칸 · J-12 제목 4건(2024·5쪽 / 2023·7쪽 / 2쪽 / 2022·8쪽) · J-20 있음/없음 · 버튼 옆 「답하지 않은 질문 32건 — 첫째: J-4 …」 · 「그 질문으로 이동」 → 그 카드에 초점.
- **V-2 ✅**(probe — 실호출 3회차 결과 · 상속 · 답 없음 → 질문 34건 제목 전수): 한 연도 서식 행을 묻는 질문(J-4 5 · J-13 2 · J-12 제3호·제15호 3)은 모두 「20XX 사업연도」가 붙는다. J-9·J-10·J-15는 한 질문 안에서 연도별 칸을 받는다. 나머지는 평가기준일 문서(순자산·제1쪽) 질문이라 연도가 없다.
- **V-3**: 남김(종류 오독은 「값을 고침」으로 못 고친다).
