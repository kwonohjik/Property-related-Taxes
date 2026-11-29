# 취득세 — 생애최초 감면 뒤 농어촌특별세 §5①6호 과세표준 계획서

> 상태: 구현 · 결정 Q-6 (가) 「2% 치환 산출세액에 §36의3①을 다시 적용」 (사용자 2026-11-29) · PR 1개(엔진·화면 커밋 2개 — §4.1 리뷰 지적)
> 기준 커밋: `5a90c3a1a` (master)
> 선행: `docs/00-pm/acquisition-reduction-surtax.plan.md` §4 V-6 (#3769 엔진 · #3770 화면)

## 1. 결함

엔진은 농특세법 §5①6호 농특세(「표준세율을 2%로 적용한 취득세액」 × 10%)를 **생애최초 감면 전** 금액으로 계산한다.

- `lib/tax-engine/acquisition-tax-rate.ts` `calcRuralSpecialTax` — `ruralBase = 과세표준 × (2% + 중과분)` → `× 10%`. 감면을 모른다
- `lib/tax-engine/acquisition-tax.ts:602` `ruralSpecialTax`는 그 값 그대로 · `:679` `totalTaxAfterReduction`에서 빼지 않는다
- 자경농지(§6①)는 **해당 없음** — `:602`가 요건 충족이면 6호 농특세를 0으로 둔다(§4 10호 「§6①의 적용대상이 되는 농지 및 임야에 대한 취득세」 비과세)
- 국민주택 규모 이하 주택도 **해당 없음** — 6호 비과세(§4 11호 · 영 §4⑤)

⇒ 영향은 **생애최초 감면 + 국민주택 규모 초과(또는 면적 미입력) 주택**뿐이다.

### 1.1 근거 (KoreanLaw MCP 본문 실독 2026-11-29)

| 근거 | 내용 | 조회 |
|---|---|---|
| 농어촌특별세법 §5①6호 | 과세표준 「「지방세법」 제11조 및 제12조의 표준세율을 100분의 2로 적용하여 「지방세법」, 「지방세특례제한법」 및 「조세특례제한법」에 따라 산출한 취득세액」 · 세율 100분의 10 | MST 285905 jo=제5조 |
| 조심 2020지3406 (2021.6.3., 취소) | 서민주택 50% 경감 사건 — 처분청은 「취득세 감면분」은 §4 9호로 비과세하고 「취득세 감면에서 제외되어 과세되는 취득세에 대하여 농특세법 제5조제1항 제6호를 적용하여 부과」. 도지사 의견·심판원 판단도 같은 틀(감면분 ↔ 과세분)로 나눠 봄. 쟁점은 §4 11호 비과세 여부(6호 과세표준 자체는 쟁점 아님) | tax_tribunal ID 80920 |
| 지방세법 시행규칙 별지 제3호서식 (2024.12.31. 개정) | 신고세액 표에 「농어촌특별세 부과분」 행이 ①산출세액 · **②감면세액** · ③기납부세액 칸을 가진다(지방교육세 행과 같은 구조) · 작성방법 12 「「농어촌특별세법」 제3조 및 제5조에 따라 산출한 세액」 | get_annexes 서식 |
| 지특법 §36의3① (현행) | 「산출세액이 200만원(1호 소형주택 300만원) 이하인 경우에는 취득세를 면제하고, … 초과하는 경우에는 산출세액에서 200만원(300만원)을 공제」 | 선행 계획서 §1.1 |
| 지특법 §36의3① (2022.6.20. 이전 취득) | 1호 취득가액 1억5천만원 이하 면제 · 2호 100분의 50 경감 | 선행 계획서 §1.1 |

### 1.2 결정 Q-6 (가) — 산정 방식

6호 과세표준 = **2% 치환 산출세액에 그 취득에 적용된 §36의3① 규칙을 다시 적용한 금액**.

| 구간 (`FirstHomeRegime`) | 2% 치환 산출세액 `R` | 6호 과세표준 |
|---|---|---|
| `pre_19232` 취득가액 1.5억 이하 | 과세표준 × 2% | 0 (면제 — 취득가액 기준이라 `R`과 무관) |
| `pre_19232` 1.5억 초과 | 같음 | `R − floor(R × 50%)` |
| `cap_200` · `small_300` · `small_300_depop` | 같음 | `R ≤ 한도` → 0 · `R > 한도` → `R − 한도` |

- 결과: 실제 취득세가 면제(산출세액 ≤ 한도)여도 `R`이 한도를 넘으면 6호 농특세가 남는다(예 P4). 문언대로의 귀결 — 결정 (가)로 확정
- 구현: `calcFirstHomeReductionAmount`(`acquisition-first-home-era.ts:159`)에 `acquisitionTax: R`을 넣어 다시 부른다 — §36의3① 규칙 단일 소스
- 6호 농특세(감면 후) = `floor(6호 과세표준 × 10%)` · 6호 감면액 = 감면 전 6호 − 감면 후 6호

## 2. 실측 (probe 2026-11-29 · 개인 1주택 매매 · 수도권 · 비조정 · `__tests__` 임시 probe, 커밋 안 함)

「지금」은 엔진 실측, 「목표」는 §1.2 손계산 — Pre-Do anchor로 확정한다.

| 시료 | 본세 / 감면 | 6호 지금 → 목표 | 감면 후 합계 지금 → 목표 |
|---|---|---|---|
| P1 2021-03-01 3.5억 100㎡ 소득 충족 (50%) | 3,500,000 / 1,750,000 | 700,000 → 350,000 | 2,975,000 → **2,625,000** |
| P2 2021-03-01 1.5억 100㎡ (면제) | 1,500,000 / 1,500,000 | 300,000 → 0 | 600,000 → 300,000 |
| P3 2024-06-01 1억 100㎡ (면제 · `R` 200만 = 한도) | 1,000,000 / 1,000,000 | 200,000 → 0 | 400,000 → 200,000 |
| P4 2024-06-01 1.5억 100㎡ (면제 · `R` 300만 > 한도) | 1,500,000 / 1,500,000 | 300,000 → 100,000 | 600,000 → 400,000 |
| P5 2024-06-01 2억 100㎡ (면제) | 2,000,000 / 2,000,000 | 400,000 → 200,000 | 800,000 → 600,000 |
| P6 2024-06-01 5억 100㎡ (200만 공제) | 5,000,000 / 2,000,000 | 1,000,000 → 800,000 | 4,900,000 → **4,700,000** |
| P7 2024-06-01 7억 100㎡ (6~9억 구간 · 공제) | 11,690,000 / 2,000,000 | 1,400,000 → 1,200,000 | 12,659,000 → 12,459,000 |
| P8 2024-06-01 12억 100㎡ (공제) | 36,000,000 / 2,000,000 | 2,400,000 → 2,200,000 | 40,400,000 → 40,200,000 |
| P9 2024-06-01 5억 면적 미입력 | 5,000,000 / 2,000,000 | 1,000,000 → 800,000 | 4,900,000 → 4,700,000 |
| P10 2024-06-01 5억 59㎡ | 5,000,000 / 2,000,000 | 0 → 0 | 3,500,000 (불변) |
| P11 2025-06-01 소형주택 토글 2.5억 100㎡ (300만 한도) | 2,500,000 / 2,500,000 | 500,000 → 200,000 | 1,000,000 → 700,000 |
| P12 2024-06-01 5억 100㎡ 생애최초 아님 | 5,000,000 / 0 | 1,000,000 (불변) | 6,500,000 (불변) |

- 한도 구간에서 `R > 한도`면 6호 감면액은 항상 `한도 × 10%`(200,000 · 300,000)다 — P4~P9·P11

## 3. 설계

### PR-1 엔진 (E-1~E-5)

- **E-1** 2% 치환 산출세액 단일 소스 — `calcRuralSpecialTax`의 `ruralBase` 계산을 `calcRuralSpecialTaxBase(input)`로 추출(같은 파일 · 비과세 판정 전 순수 계산). `calcRuralSpecialTax`는 그 함수를 부른다(값 불변)
- **E-2** 6호 감면 — `computeReductionSurtax`(`acquisition-reduction-surtax.ts`)에 입력 `ruralSpecialTax`(감면 전 6호) · `ruralSpecialTaxBase`(`R`) · 생애최초 구간 정보(`regime`·`acquisitionValue`·`maxReductionAmount`)를 받아 결과 `ruralSpecialTaxReduction`(6호 감면액)을 낸다
  - `reductionType !== "first_home"` 또는 `ruralSpecialTax === 0`이면 0 (자경농지 · 국민주택 규모 이하 · §4 10호의4 특례 비과세는 이미 0)
  - 감면 후 6호 = `applyRate(R − calcFirstHomeReductionAmount({ regime, acquisitionTax: R, acquisitionValue, maxReductionAmount }).amount, 10%)` · 감면액 = `ruralSpecialTax − 감면 후 6호`
- **E-3** `acquisition-tax.ts` — `totalTaxAfterReduction = max(0, totalTax − 취득세 감면 − 교육세 감면 − 6호 감면 + 감면분 농특세)` · 결과 `ruralSpecialTaxReduction?: number`(`|| undefined` — 기존 echo 관례) · `ruralSpecialTax`는 **감면 전 산출세액 유지**(신고서 ①칸과 같은 의미 · `localEducationTax`/`localEducationTaxReduction` 짝과 같은 구조)
- **E-4** 계산 과정(`acquisition-tax-steps.ts`) — 「농어촌특별세 부과분 감면」 단계 + 최종 산식에 항 추가(한국어 풀어쓰기 · 「2%로 계산한 취득세 R에 생애최초 규칙 적용」)
- **E-5** 법령 상수·manifest — `ACQUISITION.RURAL_BASE_AFTER_REDUCTION "농어촌특별세법 §5①6호"` · `SURTAX.BASE_AND_RATE`(`manifest/additions-common.ts:147`)에 6호 문언 키워드 추가(V-3) · `npm run verify:legal`
- anchor `__tests__/tax-engine/acquisition-tax/rural-6ho-after-reduction.anchor.test.ts` — §2 P1~P12 · 수정 전 실패 확인
- 기존 단언 반전(전부 「6호를 감면 전으로 두는 기존 동작」 전제 — 메모리 `feedback_shared_assertion_reversal_erases_sibling_net`: 반전 전 형제 단언 grep)
  - `reduction-surtax.anchor.test.ts` B(2,975,000)·F(4,900,000) — 주석이 이미 「V-6 전제」 명시
  - `acquisition-tax.test.ts:399` 「3억 주택 생애최초」 · `phase4-additional-tax.anchor.test.ts:149` `#E8` — `totalTax − 2,000,000 + 400,000` (면적 미입력)
  - `acquisition-step-formula-inline.anchor.test.ts` AC2 (100㎡ 생애최초 최종 산식)
  - 그 밖은 Pre-Do에서 `test:acquisition` 실패 목록으로 확정
- 커밋 전 `acquisition-cost-review`

### PR-2 화면·출력 (U-1~U-3)

- **U-1** 결과 `AcquisitionTaxResultView.tsx` 감면 분해에 「농어촌특별세 부과분 감면 (-)」 행(0원 행 미표시 · #3770 분해 행과 같은 자리)
- **U-2** `AcquisitionSurchargeDetailCard.tsx`·`lib/pdf/ResultPdfDocument.tsx` 같은 행
- **U-3** 화면 anchor `acquisition-reduction-surtax-ui.anchor.test.tsx` 2,975,000 → 2,625,000 · Playwright `[감면부가세]`(`e2e/acquisition-browser-findings.spec.ts:301`) 2,975,000 → 2,625,000 + 새 행 확인

## 4. 미검증 (Pre-Do에서 실측)

- **V-1** 생애최초가 부담부증여(`burdenedAdditional`)·간주취득 묶음(`deemedBucketAdditional`) 경로와 함께 나올 수 있는지 — 그 경로는 `calcTaxWithAdditional`을 거치지 않아 `R`을 따로 구해야 한다. 함께 나올 수 없으면(유상 매매 전용) 해당 없음으로 닫는다. probe로 확인
- **V-2** 중과(>3%)면 생애최초가 빠진다(선행 계획서 §5) — `R`에 중과분이 섞이는 경로가 없는지 anchor로 고정
- **V-3** manifest 키워드 — 6호 표가 칸 줄바꿈으로 나뉘어 저장되므로 verbatim 문구 중 verify:legal이 실제로 맞추는 조각을 실측해 고른다
- **V-4** (범위 밖 관찰) P11 — 소형주택 토글이 100㎡ 입력과 함께 받아들여진다. 지특법 §36의3①1호 소형주택 면적 요건 본문 확인 필요(이번 PR은 바꾸지 않음)

### 4.1 Pre-Do·PR-1 결과 (2026-11-29)

- ~~V-1~~ 해당 없음 — 생애최초는 `calcFirstHomeReduction`(`acquisition-surcharge/index.ts:588`)이 주택 매매·경매·교환만 받는다. 부담부증여·간주취득 묶음 경로와 함께 나오지 않는다(그 경로는 `ruralSpecialTaxBase`가 없어 6호 감면 0)
- ~~V-2~~ `R`은 `calcRuralSpecialTax`와 같은 `calcRuralSpecialTaxBase` — 중과분 포함 여부는 기존 6호 계산을 그대로 따른다(별도 분기 없음)
- ~~V-3~~ manifest 키워드 「「조세특례제한법」에 따라 산출한 취득세액」(6호 셋째 줄) — `verify:legal` 571 통과 · 키워드를 일부러 틀리면 `SURTAX.BASE_AND_RATE` 실패(뮤테이션 확인)
- anchor `rural-6ho-after-reduction.anchor.test.ts` 13건(수정 전 10건 실패 · 해당 없음 3건 통과) — §2 목표값 전부 일치
- 기존 단언 반전 5곳: `reduction-surtax.anchor.test.ts` B(2,625,000)·F(4,700,000) · `acquisition-tax.test.ts` 「3억 주택 생애최초」·`#E8`(6호 감면 200,000) · 화면 anchor 합계(2,625,000) · E2E `[감면부가세]`(2,625,000 — 엔진 값이라 PR-1에서 같이 바꿈) · `AC2`는 불변
- `test:acquisition` 1,843 · typecheck 0
- `acquisition-cost-review` — BLOCK 0 · NIT 2건 반영(계산 과정 문구 조사 · manifest 주석) · 「PR-1만 머지하면 화면 분해 행 합 ≠ 최종 납부세액」 지적 → **PR-1·PR-2를 한 PR(커밋 2개)로 묶음**

### 4.2 화면 결과 (2026-11-29)

- 결과 화면·상세 카드(`ACQUISITION.RURAL_BASE_AFTER_REDUCTION` 상수)·PDF에 「농어촌특별세 부과분 감면 (-)」 행(0원 미표시)
- 화면 anchor 3건(컴포넌트 변경 전 2건 실패) · components+calc+취득세 23,786 · Playwright `[감면부가세]`·`[36의3]` 통과(응답 `ruralSpecialTaxReduction` 350,000 · 합계 2,625,000 · 새 행 표시)
- `ui-engine-sync-checker`는 돌리지 않았다 — 입력 필드 추가 없음(결과 echo 1개) · 소비처 grep은 `acquisition-cost-review` 6번 항목으로 대신(사이드바·저장소·Zod 소비처 없음 · 간주취득 카드는 생애최초 불가)
- ~~남은 관찰: pre_19232 수도권 외(3억) · `small_300_depop` 구간 6호 anchor 없음~~ → anchor E1~E5 추가(2026-11-29 · 뮤테이션 확인: pre_19232 재적용 끄면 E1·E2 실패, depop 소형 한도 끄면 E4 실패)

## 5. 범위 밖

- 자경농지·§15① 특례 — 6호 농특세가 이미 0
- 2인 공동취득(§36의3②) 지분별 감면 — 엔진 미지원(선행 계획서 V-5)
- 지방교육세 정액 공제 — 선행 결정 (가)로 감면 없음 유지(§151①1호 다목은 「감면율」 문언 · 6호와 문언이 다르다)

## 6. 사용자 결정

| # | 질문 | 선택지 | 상태 |
|---|---|---|---|
| Q-6 | 생애최초 정액 공제(한도 초과) 때 6호 과세표준 | (가) 2% 치환 산출세액에 §36의3① 재적용 / (나) 실제 감면 비율로 축소 / (다) 감면 전 유지 | ✅ (가) 2026-11-29 |

## 7. 순서

1. Pre-Do: V-1 probe → anchor P1~P12 작성 → 수정 전 실패 확인
2. PR-1 엔진 → `acquisition-cost-review` → `verify:legal` → push(load 게이트) → CI 전건 SUCCESS + head 일치 → 머지
3. PR-2 화면·PDF → `ui-engine-sync-checker` → Playwright → 머지
