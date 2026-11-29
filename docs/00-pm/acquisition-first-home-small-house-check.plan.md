# 취득세 — 생애최초 소형주택 300만원 한도 요건 대조 계획서

> 상태: 구현 · Q-1 (가) 면적 필수 (사용자 2026-11-29) · 결정 (가) 「토글 2개 분리 — 가~다목은 면적·가액 대조 · 라목(인구감소지역)은 2026.1.1. 이후만」 (사용자 2026-11-29) · PR 1개(엔진·⑫ 커밋 + 화면·⑧ 커밋)
> 기준 커밋: `a7585772a` (master)
> 선행: `docs/00-pm/acquisition-first-home-era.plan.md` (구간 단일 소스 `acquisition-first-home-era.ts`) · 메모리 `project_acq_first_home_small_house_check`

## 1. 결함

소형주택 토글 `isSmallHouseFirstHome`이 켜지면 엔진은 감면 한도를 300만원으로 올린다. 이때 엔진이 이미 받는 면적·가액·수도권 값과 대조하지 않는다.

- 엔진 `judgeFirstHomeEligibility`(`lib/tax-engine/acquisition-first-home-era.ts:149`)는 `args.isSmallHouseFirstHome && smallInForce ? 300만 : 200만`이다
- ⑧ `lib/calc/acquisition-tax-validate.ts`와 ⑫ `lib/validators/acquisition-input.ts:404`에 대조 규칙이 없다
- 화면 `components/calc/acquisition/Step5.tsx:107-121`은 토글 하나다. 설명에 가~다목과 라목이 같이 적혀 있다

### 1.1 법령 (KoreanLaw MCP 본문 실독 2026-11-29)

| 근거 | 내용 | 조회 |
|---|---|---|
| 지특법 §36의3①1호 (현행 2026.1.1.~) | 「다음 각 목의 어느 하나에 해당하는 주택」 300만원 · 가. 「전용면적이 60제곱미터 이하이고 취득당시가액이 3억원(수도권은 6억원으로 한다) 이하인 공동주택(아파트는 제외한다)」 · 나. 같은 면적·가액의 「도시형 생활주택」 · 다. 같은 가액의 다가구주택(「전용면적이 60제곱미터 이하인 호수 부분으로 한정한다」) · **라. 「인구감소지역에 소재하는 주택」** | MST 286607 jo=제36조의3 |
| 같은 조 (2025.1.1. 시행본) | 가~다목만 있다(**라목 없음**) | MST 268023 (efYd 20250601) |
| 같은 조 ①2호 | 「제1호 외의 주택」 200만원 | 같음 |
| 법률 제21309호 부칙 제5조① | 라목 적용 시점 — 상수 `FIRST_HOME_DEPOP_FROM "2026-01-01"`(`legal-codes/acquisition.ts:481`) | 선행 계획서 |

### 1.2 실측 (probe 2026-11-29 · 생애최초 1주택 매매 · 토글 켬 vs 끔)

| 시료 | 법상 1호 | 지금 (켬) | 목표 |
|---|---|---|---|
| S1 2025-06-01 비수도권 2.5억 100㎡ | ❌ 60㎡ 초과 | 300만 · 700,000 | ⑧·⑫ 차단 · 엔진 직접 호출은 200만 + 고지 → 1,450,000 |
| S2 2025-06-01 비수도권 2.5억 59㎡ | ✅ 가~다 | 300만 · 0 | 불변 |
| S3 2025-06-01 비수도권 5억 59㎡ | ❌ 3억 초과 | 300만 · 2,500,000 | 차단 · 엔진 200만 → 3,500,000 |
| S4 2025-06-01 수도권 5억 59㎡ | ✅ 6억 이하 | 300만 · 2,500,000 | 불변 |
| S5 2025-06-01 수도권 7억 59㎡ | ❌ 6억 초과 | 300만 · 9,859,000 | 차단 · 엔진 200만 → 10,859,000 |
| S6 2026-03-01 비수도권 5억 100㎡ | 라목이면 ✅ | 300만 · 3,800,000 | 라목 토글이면 불변 · 가~다 토글이면 차단 |

「지금」은 엔진 실측이고, 「목표」 금액은 토글을 끈 실측값이다. Pre-Do anchor로 확정한다.

## 2. 설계

### 2.1 판정 단일 소스 — `acquisition-first-home-era.ts`

- **E-1** 상수 — `ACQUISITION_CONST.FIRST_HOME_SMALL_AREA_SQM 60` · `FIRST_HOME_SMALL_PRICE_LIMIT 300_000_000` · `FIRST_HOME_SMALL_PRICE_LIMIT_METRO 600_000_000` · 인용 `ACQUISITION.FIRST_HOME_SMALL_HOUSE "지방세특례제한법 §36의3①1호 가목"`(가~다 대표) · `FIRST_HOME_DEPOP_HOUSE "지방세특례제한법 §36의3①1호 라목"` · manifest 키워드(V-4)
- **E-2** 순수 술어 `smallHouseRequirementIssue({ areaSqm, acquisitionValue, isMetropolitanRegion })`
  - 반환값은 위반 사유 `"area_missing" | "area_over" | "metro_missing" | "price_over" | undefined`
  - ⑧·⑫·엔진이 같이 쓴다(3중 패턴)
  - `metro_missing`은 가액이 3억 초과 6억 이하인데 수도권 여부를 모르는 경우다. 선례는 ⑫ 저가주택 규칙(`acquisition-input.ts:542` 「조문에 소재지 추정 규정이 없어 미입력을 한쪽으로 읽을 근거가 없다」)이다
- **E-3** `judgeFirstHomeEligibility` 300만 한도 조건
  - 다음 둘 중 하나면 300만이다
    - 가~다 토글 + `smallInForce` + 술어 위반 없음
    - 라목 토글(신규 `isDepopulationAreaFirstHome`) + `regime === "small_300_depop"`
  - 그 밖은 200만 + 고지
  - 가~다 위반 → 「소형주택(가~다목) 요건 불충족 — {사유} — 200만원 한도로 계산」
  - 라목을 2026.1.1. 전에 켬 → 「인구감소지역 주택(라목)은 2026.1.1. 이후 취득분부터 — 200만원」
  - 엔진은 `acquisitionValue = taxBase`(취득당시가액)로 판정한다. ⑧·⑫는 `reportedPrice`로 판정한다(V-1)
- **E-4** 결과 라벨(`acquisition-tax.ts` 감면 후보 `label`)
  - 「생애최초 감면 (소형주택 300만 한도)」 / 「생애최초 감면 (인구감소지역 300만 한도)」
  - 둘 다 충족하면 가~다 라벨이다(한도 같음)

### 2.2 14개 동기화 지점 (신규 입력 `isDepopulationAreaFirstHome?: boolean`)

| # | 위치 | 내용 |
|---|---|---|
| ① | `components/calc/acquisition/shared.ts:246` FormState | `isDepopulationAreaFirstHome: boolean` |
| ② | `shared.ts:477` INITIAL_FORM | `false` |
| ③ | `normalize.ts:138` | legacy boolean 복원. 기존 저장분의 `isSmallHouseFirstHome`은 그대로 둔다(라목 의도를 추정하지 않는다 — 모순이면 ⑧이 막고 안내) |
| ④ | `lib/calc/acquisition-tax-api.ts:495` | `if (form.isDepopulationAreaFirstHome) body.isDepopulationAreaFirstHome = true` |
| ⑤ | `Step5.tsx:107` | 토글 2개로 나눈다 |
| ⑥ | 사이드바 | 감면 표시 없음 — grep 확인 후 해당 없음 |
| ⑦ | 결과 | E-4 라벨 |
| ⑧ | `acquisition-tax-validate.ts` (생애최초 단계) | E-2 위반이면 차단. 메시지에 「인구감소지역 주택이면 그 토글을 켜세요」(2026.1.1. 이후 취득일만) |
| ⑨⑩ | enum 없음 | 해당 없음 |
| ⑪ | 날짜 fallback | 해당 없음 |
| ⑫ | `acquisition-input.ts:404` | `isDepopulationAreaFirstHome: z.boolean().optional()` + superRefine에 E-2(가~다 토글일 때) · `_zodEngineSyncGuards` 자동 검사 |
| ⑬ | body spread | ④가 담당 |
| ⑭ | route | 스키마 통과 값 그대로 — grep 확인 |
| 엔진 | `types/acquisition.types.ts:340` · `acquisition-surcharge/index.ts:158·591·612` · `acquisition-tax.ts:387` | 신규 필드 전달 · `areaSqm` 전달 |

⑤ 화면:

- 가~다 토글 제목은 「소형주택 (60㎡·3억 이하 — 가~다목)」이다. 설명은 가~다만 쓴다(현행 2025 문구 재사용)
- 라목 토글 「인구감소지역 주택 (라목)」은 `regime === "small_300_depop"`일 때만 켤 수 있다. 다른 취득일에 켜 둔 값은 끌 수 있게 열어 둔다(기존 소형 토글과 같은 패턴 `Step5.tsx:119`)

## 3. 사용자 결정 대기

| # | 질문 | 선택지 | 추천 |
|---|---|---|---|
| Q-1 | 가~다 토글을 켰는데 전용면적이 비어 있을 때 | (가) ⑧·⑫에서 면적 필수로 막는다 / (나) 막지 않고 엔진이 200만 + 「확인 필요」 | ✅ (가) 2026-11-29 |

## 4. 미검증 (Pre-Do에서 실측)

- **V-1** 취득당시가액은 ⑧·⑫가 `reportedPrice`, 엔진이 `taxBase`로 본다. 유상 매매에서 `taxBase < reportedPrice`가 되는 경로가 있는지 실측한다. 있으면 ⑧이 엔진이 받아들일 값을 막는다. 없으면 「⑧ 통과 → 엔진 강등」만 남는다(특수관계 저가 → 시가인정액 상향 · 엔진 고지)
- **V-2** 다가구(다목)는 「60㎡ 이하인 호수 부분으로 한정」이다. Step1 면적 칸(`Step1.tsx:81`)이 다가구에서 가구당 면적을 뜻하는지 확인한다(농특세 영 §4⑤는 가구당 기준). 호수별 면적이 섞인 다가구는 범위 밖
- **V-3** 「인구감소지역」 정의 조문(지특법 정의 조항 또는 「인구감소지역 지원 특별법」 §2)을 본문으로 확인한다 → 화면 설명·인용
- **V-4** manifest 키워드 verbatim — 「전용면적이 60제곱미터 이하이고 취득당시가액이 3억원(수도권은 6억원으로 한다) 이하인」 · 「인구감소지역에 소재하는 주택」 · 뮤테이션 확인
- **V-5** 생애최초 토글이 있는 ⑧ step 번호(Step5 = validate step 몇)

### 4.1 Pre-Do·구현 결과 (2026-11-29)

- ~~V-1~~ 매매 경로 4종 probe — 과세표준 ≥ 신고가액(특수관계 저가만 시가인정액으로 올라감). ⑧이 엔진이 받아들일 값을 막는 경로 없음. 저가 매입은 ⑧ 통과 → 엔진이 과세표준으로 대조해 200만 + 고지(anchor)
- ~~V-2~~ Step1 면적 칸은 「전용면적 (㎡)」 하나(`Step1.tsx:77`) — 다가구는 범위 밖 그대로(호수 혼재 다가구 전체 취득은 60㎡ 초과로 막힌다 · 리뷰 확인 필요 항목)
- ~~V-3~~ 지특법 §2①5의2호 「인구감소지역」 = 「지방자치분권 및 균형성장에 관한 특별법」 §2 12호 (MST 286607 jo=제2조)
- ~~V-4~~ manifest `ACQUISITION.FIRST_HOME_SMALL_TIER`(`additions-local.ts`) 키워드 2개 — `verify:legal` 572 통과 · 키워드 뮤테이션 실패 확인
- ~~V-5~~ 생애최초 토글은 `step === 5`(「감면 확인」) — 계산 직전 거쳐온 단계 전부 재검증(`AcquisitionTaxForm.tsx` `firstInvalidStep`)
- 판정 단일 소스 `smallHouseRequirementIssue`·`smallHouseIssueMessage`(`acquisition-first-home-era.ts`) — ⑧·⑫·엔진 공용 · 결과 `firstHomeReduction.smallTierBasis` echo → 라벨
- `acquisition-cost-review` FAIL 2건 반영 — ⑧이 숨은 거래금액(비유상)·연부 회차 합산을 ④와 다르게 읽었다 → `lib/calc/acquisition-form-price.ts` `formReportedPrice`(④·⑧ 공용 · 연부 회차 `formInstallmentPayments`) · 대칭 anchor 3건(옛 ⑧로 되돌리면 3건 실패) · MINOR 「가~다 불충족 + 라목 충족」 고지 문구 정정 · 수도권 칸 위치 안내(Step5 설명·⑧ 메시지)
- anchor `first-home-small-house.anchor.test.ts` 23건(수정 전 15건 실패) · 화면 anchor 3건(Step5 변경 전 실패) · Playwright `[소형주택]`(2025 100㎡ ⑧ 차단)·`[인구감소지역]`(2026 라목 3,800,000) · 취득세 E2E 13건
- 픽스처 조정 3곳(§5 표대로): P11 반전(1,450,000) · E4 라목 토글 · #E10 59㎡·수도권 보강
- typecheck 0 · 취득세+components+calc+lib 28,210 통과
- 리뷰 확인 필요(이번 범위 밖): 수도권 범위(수도권정비계획법 시행령) 본문 미조회 · 면적 소수 자릿수 제한

## 5. 기존 단언 (반전·픽스처 보강 후보 — Pre-Do `test:acquisition`으로 확정)

| 파일 | 지금 | 처리 |
|---|---|---|
| `rural-6ho-after-reduction.anchor.test.ts:91` P11 2025 소형 2.5억 **100㎡** | 300만 | 2025엔 라목이 없어 100㎡는 소형이 아니다 → 「강등 200만」으로 반전. 300만 + 6호 경로는 2026 라목 E4로 옮긴다 |
| 같은 파일 `:123` E4 2026 소형 2.5억 100㎡ | 300만 | 라목 토글로 바꾼다(값 불변) |
| `phase4-additional-tax.anchor.test.ts:164·182` #E9·#E10 (2026, 면적 없음, 4억 비수도권) | 300만 | 픽스처에 59㎡·수도권 보강(소형 300만 경로 보존) — 반전 아님 |
| `first-home-era.anchor.test.ts:89·95·96·136` (59㎡ · 수도권 · 3억) | — | 요건 충족이라 불변 예상 — 실측 확인 |
| `acquisition-first-home-era-ui.anchor.test.tsx:84` | — | 토글 라벨·disabled 단언 갱신 |

## 6. 범위 밖

- 가목 「아파트는 제외」 — 주택 종류 칸이 없다. 토글 설명으로만 안내(현행)
- 다가구 호수별 면적 혼재 — 호수 부분만 감면(다목 괄호). 엔진은 주택 1건 단위
- 2인 공동취득 총 감면액(§36의3②) — 엔진 미지원(선행 계획서)

## 7. 순서

1. Pre-Do: V-1·V-2·V-3·V-5 확인 → anchor(S1~S6 + 라목 경계 2025-12-31/2026-01-01 + Q-1) 작성 → 수정 전 실패 확인
2. 커밋 1 엔진·⑫ → `acquisition-cost-review`
3. 커밋 2 화면·⑧ → `ui-engine-sync-checker` → Playwright(2025 100㎡ 차단 · 2026 라목 300만)
4. push(load 게이트) → CI 전건 SUCCESS + head 일치 → 머지
