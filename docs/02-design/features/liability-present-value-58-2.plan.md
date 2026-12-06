# G-4 입회금·보증금 등 장기 채무의 현재가치 할인 평가 — 계획서

> 상태: **Plan — 사용자 결정 완료(2026-12-06), Do 대기** · 작성 2026-12-06
> 선행: PR #3990 채권 쪽(n 올림·시기 임계·입회금 5년 간주) — `lib/tax-engine/property-valuation-receivable.ts`
> 근거 조사: 엔진 시니어·UI 시니어 병렬 초안(2026-12-06) + KoreanLaw 원문 직접 조회
> 관련 메모리: `project_receivable_textbook_era_n_ceil`

## 1. 법령 근거 (원문 확인 완료)

| 항목 | 내용 | 확인 |
|---|---|---|
| 상증령 §58② 현행 | 「대부금ㆍ외상매출금 및 받을 어음등의 채권가액과 **입회금ㆍ보증금 등의 채무가액**은 … 부령으로 정하는 바에 따라 평가한 가액」 | ✅ 현행본 |
| 2010.2.18. 전 | 2009.12.14. 시행본 §58②은 채권가액만 있음 | ✅ efYd=20100101 |
| 적용례 | 대통령령 제22042호(2010.2.18.) 부칙 제2조 「이 영 시행 후 최초로 이루어지는 상속이나 증여부터 적용」 | ✅ 부칙 원문 |
| 평가 방법 | 상증칙 §18의2② — 1호: 원본 회수기간 5년 초과 등 → 각 연도 금액(원본+이자상당액)을 적정할인율로 현가할인 합계, 후단: 시설물이용권 입회금·보증금으로 회수기간 미정 → 5년 / 2호: 그 외 → 원본 + 평가기준일까지 미수이자상당액 | ✅ 현행본. 문언은 「채권」이나 영 §58② 본문 위임(「…평가한 가액」이란)으로 채무에도 적용 |
| 적정할인율 | 2002.11.8.~2011.7.25. 6.5% · 2011.7.26.~ 8% (`RECEIVABLE_DISCOUNT_RATE_HISTORY`) | ⚠️ 과거 율은 고시 원문 미수록(기존 한계) |

### 1-1. 심판례 — 적용 경로가 「비상장주식 순자산」으로 확인됨

| 결정 | 사실 | 결론 |
|---|---|---|
| 국심 2007서5122 (2008.6.16.) | 콘도회원권 입회금·보증금 채무 현가할인 처분 | 취소 — 채권 규정을 부채에 준용할 규정 없음 |
| 조심2009서3941 (2009.12.28.) | 2006.4.20. 증여, 골프장 법인 비상장주식 **순자산가액 계산 시** 회원 입회금 예수보증금 420.65억 → 현가 307.02억으로 평가한 처분 | 경정 — 채권 평가 규정이므로 입회보증금 채무에 적용 부당 |

- 두 결정 모두 2010.2.18. 개정 **전** 사안이다. 개정으로 영 §58②에 채무가액이 들어가 그 이후 상속·증여분은 적용된다.
- 실제 쟁점이 된 맥락은 **비상장주식 순자산가액의 부채(골프장·콘도 입회금 예수금)**이다. 교재 예규(서사-1315: 비상장 순자산 계산 시 시설물이용권 입회금 5년 간주)도 같은 맥락이다.
- **상속 채무공제(§14·영 §10)에 §58② 평가를 적용한 해석례·심판례는 찾지 못했다**(조세심판·국세청 회신 검색 2026-12-06). 영 §10(채무 입증)에는 평가 문언이 없다.

## 2. 범위 — 경로 3개 (코드 추적 결과)

| 경로 | 현재 입력 | 근거 | 권고 |
|---|---|---|---|
| **U. 비상장 V2 순자산 부채 평가차액 행** | `EvaluationDeltaRow{category:"liability", evaluationAmount(수기), bookAmount}` (`lib/tax-engine/property-valuation/evaluation-delta.ts:24`) | 심판례·예규 맥락 일치 | **PR-1** |
| D. 상속 채무 `DebtItem` | `amount` 단일 금액 (`inheritance-gift-estate.types.ts:967~999`) → `inheritance-tax-estate-steps.ts:83~97` | 해석례 미확보 (V-2) | Q-1 결정 후 |
| D'. 담보 임대보증금 `leaseDeposit` | `deriveCollateralDebts` 자동 파생 (`inheritance-collateral-debt.ts:55~60`) | 일반 임대보증금은 대개 5년 이내, 5년 간주는 시설물이용권만 | 제외 (안내만) |
| G. 증여 인수채무 `assumedDebtForGift` | 자산별 금액 (`types:812`) → `gift-tax.ts:140~149` **+ 양도세 양도가액**(`gift-burdened-transfer-api.ts:121~122`) | §47① 「인수한 금액」에 §58② 적용 근거 미확인, 양도세 쪽 동시 변경 | 제외 |

- 독립 주식평가 도구(`/tools/stock-valuation`)는 같은 `UnlistedStockV2Card`를 써 경로 U에 포함된다(서버 비경유 — ⑧·화면만).
- 양도세 주식 추정 순자산표(`components/calc/stock-transfer/EstimatedUnlistedNetAssetStatement.tsx`)는 평가차액이 단일 행이라 별개 — 제외(V-8).

## 3. 설계 (경로 U, 권고안 = 엔진 도출)

### 3-1. 엔진
- 신규 순수 모듈 `lib/tax-engine/property-valuation-payable.ts`.
  - 재사용: `receivablePV`(BigInt round-half-up)·`receivableYearIndex`(n 올림)·`resolveReceivableDiscountRate`.
  - 스케줄 루프·5년 간주 분기는 채권과 공유 헬퍼로 추출(같은 루프 복제 금지).
  - 시기 상수 `PAYABLE_DISCOUNT_START = "2010-02-18"` — 이 날 전 평가기준일은 `TaxCalculationError`(채권 2001 게이트와 같은 방식).
  - 2010.2.18. 이후는 임계가 항상 5년(3년 구간·5년 간주 시작일 2004.1.1.은 도달 안 함).
- `EvaluationDeltaRow`(liability 행 전용) 선택 필드:
  - `valuationMethod?: "manual" | "pv_schedule" | "deemed_5y"` — 미입력 = `manual`(기존 저장값 호환).
  - `payableSchedule?: { repayDate: string; amount: number }[]` — 상환금액 = 원본 + 이자상당액(채권과 같은 규약).
  - `payablePrincipal?: number` — 5년 간주용 원본.
  - `payableDiscountRateOverride?: { numer: number; denom: number }`.
- 도출 지점은 **`resolveEvaluationDelta` 한 곳**: `pv_schedule`·`deemed_5y` 행은 `evaluationAmount` 입력을 무시하고 도출값을 쓴다. 이를 위해 평가기준일 인자를 받는다. 호출처: `unlisted-orchestrator.ts:265~277`, `resolveBesshiEvaluationDelta`, `withResolvedEvaluationDelta`.
- 부호(코드 판독 `evaluation-delta.ts:104~108`): 부채 행 차액 = 평가액 − 장부, `evaluationDelta = 자산 − 부채` → 부채 평가액이 장부보다 작으면 순자산이 늘어난다.
- 법령 상수: `VALUATION.PAYABLE_DISCOUNT`(영 §58② · 칙 §18의2②1호·§18의3) 신설, manifest에 「입회금ㆍ보증금 등의 채무가액」 키워드 등록 후 `npm run verify:legal`.

### 3-2. 화면
- `ValuationDeltaTable.tsx`(506줄) 부채 행: 평가액 칸 **직전**에 방식 `RadioCardGroup`(직접 입력 / 장기 현가할인 / 시설물이용권 5년 간주). 현가 방식이면 평가액 칸은 읽기 전용(도출값 표시, `useMemo` — store 미러링 금지).
- 입력은 `<Button variant="modalLauncher" size="xs">` → 신규 `PayablePvDialog.tsx`(행이 5열 compact grid라 인라인 스케줄 불가).
- 스케줄·할인율 안내·5년 간주 입력 조각을 `EstateBodyReceivable.tsx`에서 `components/calc/shared/PvScheduleFields.tsx`로 추출해 공유. testid 접두는 prop(기존 `receivable-*` 유지 — `e2e/receivable-valuation.spec.ts` 보호). **구현 PR 첫 커밋으로 분리하고 해당 E2E를 먼저 돌린다.**
- tone: 채권 형제와 통일 — 현가 모드 amber, 5년 간주 sky, 시기 차단 안내 rose `ToneCard`.
- 2010.2.18. 전 평가기준일: 두 현가 옵션 `disabled` + `disabledReason`. 이미 저장된 사양이면 rose 안내.
- `ValuationDeltaTable.tsx:116~124` 자체 reduce → 엔진 `resolveEvaluationDelta` 호출로 교체(dual-truth 제거, V-9).

### 3-3. 검증 (⑧↔⑫ 같은 leaf)
- 신규 `lib/calc/payable-pv-validate.ts` — `payablePvIssue(row, valuationDateISO)` → `{field, message} | null`, ⑧ 메시지 래퍼 동시 export(`estate-item-receivable-validate.ts`와 같은 형태).
- 차단: 2010.2.18. 전 · 스케줄 0행 · 상환일/금액 누락 · 5년 간주 원본 누락 · 평가기준일 미입력.
- ⑧: `inheritance-validate-unlisted.ts:375` 행 루프(증여는 `gift-tax-form-validate-items.ts:47`이 같은 leaf). ⑫: `unlisted-stock-valuation-v2.schema.ts:112`(필드 선언 — 누락 시 조용히 strip) + `:362` 최상위 `superRefine`(평가기준일 접근).

### 3-4. 결과·별지
- 별지 4쪽 5.평가차액은 이미 「평가액 / 장부」 열 구조(`Page4ValuationDeltaTable.tsx:44~50`) — 양식 변경 없이 도출값이 흐른다. PDF(`UnlistedStockBesshiPdfDocument.tsx` 745줄)는 값만 바뀌므로 손대지 않는다.
- 산출근거 카드 신설 `unlisted-stock-v2/PayablePvBreakdownCard.tsx`(순자산 표 아래). 한국어 풀어쓰기:
  - 「상환금액 ÷ (1 + 적정할인율 8%)^(평가기준일부터 상환일이 속하는 연수)를 상환 연도별로 더한 합계 = 상증법 평가액」
  - 「평가차액 = 상증법 평가액 − 장부가액」, 5년 간주 행은 「회수기간이 정해지지 않은 시설물이용권 입회금·보증금이므로 상환기간을 5년으로 봅니다」.

## 4. 케이스 매트릭스

| # | 평가기준일 | 상환기간 | 방식 | 기대 | 근거 |
|---|---|---|---|---|---|
| 1 | ~2010.2.17. | 무관 | 현가 | ⑧·⑫·엔진 차단, 화면 옵션 비활성 | 부칙 제2조 · 조심2009서3941 · 국심 2007서5122 |
| 2 | 2010.2.18.~2011.7.25. | 5년 초과 확정 | 스케줄 | Σ ÷ 1.065ⁿ | 칙 §18의2②1호, 6.5% |
| 3 | 2011.7.25. / 7.26. | 미정 | 5년 간주 | 6.5% / 8% 경계 | 시대표 `from:2011-07-26` |
| 4 | 2011.7.26.~ | 5년 초과 확정 | 스케줄 | Σ ÷ 1.08ⁿ | 칙 §18의3 |
| 5 | 2010.2.18.~ | 미정, 시설물이용권 | 5년 간주 | 평가기준일 + 5년 1회 상환으로 할인 | 칙 1호 후단 |
| 6 | 2010.2.18.~ | 미정, 시설물이용권 아님 | — | 5년 간주 불가 → 직접 입력 | 후단은 시설물이용권 한정 |
| 7 | 2010.2.18.~ | 5년 이내 | 직접 입력 | 원본 + 미지급이자 직접 입력(기존 `manual`) | 칙 2호 |
| 8 | 2010.2.18.~ | 분할 상환 | 스케줄 | 회차별 현가 합산 | 칙 1호 |
| 9 | 2010.2.18. 당일 | 미정 | 5년 간주 | 허용 | 「시행 후 최초로 이루어지는 상속이나 증여」 — 시행일 당일 포함으로 해석(V-3) |

## 5. Anchor (기대값 = 분수 정확 계산 후 round-half-up, 두 번 독립 검산)

| ID | 입력 | 기대 |
|---|---|---|
| AN-1 | 2022-12-20, 8%, 입회금 1억, 5년 간주 | 68,058,320 (채권 RC-d1과 같은 값 — 헬퍼 공유 증명) |
| AN-2 | 2010-06-01, 6.5%, 입회금 2억, 5년 간주 | 145,976,167 |
| AN-3 | 입회금 1억, 5년 간주, 2011-07-25 vs 2011-07-26 | 72,988,084 vs 68,058,320 |
| AN-4 | 2022-12-20, 보증금 3억, 상환 2031-12-20 (n=9) | 150,074,690 |
| AN-5 | 같은 조건, 상환 2031-12-21 (n=10, 올림 경계) | 138,958,046 |
| AN-6 | 3억 분할: 1억 n=6 + 2억 n=8 (8%) | 63,016,963 + 108,053,777 = 171,070,740 |
| AN-7 | 장부 입회금 10억, 5년 간주, 8% | 평가액 680,583,197 · 부채 차액 −319,416,803 → 순자산 +319,416,803 |
| AN-8 | 2010-02-17 현가 | 차단 / 2010-02-18 허용 |

- 현행 엔진: 평가액을 수기로 넣지 않으면 장부가 = 평가액(차액 0). Pre-Do에서 AN-1·AN-7을 먼저 실패 확인 후 구현.

## 6. 14 동기화 지점 (경로 U)

| # | 위치 | 변경 |
|---|---|---|
| ①② | `EvaluationDeltaRow` · `ValuationDeltaTable.tsx:72~83` `makeNewRow` | 필드 추가, 기본 `manual` |
| ③ | `components/calc/inheritance/normalize-restored-form-dates.ts:7` | 중첩 스케줄 날짜 복원 대상인지 확인(V-5) |
| ④⑬ | `lib/calc/inheritance-api.ts:70` · `gift-api.ts:61` | 항목 통째 전달 — 변경 없음, Network body로 확인 |
| ⑤ | `ValuationDeltaTable.tsx:357~441` + `PayablePvDialog.tsx` | 방식 라디오·런처·읽기 전용 평가액 |
| ⑥ | 비상장 평가액을 읽는 사이드바 경로 | 엔진값이면 자동, 아니면 같은 헬퍼(V-5) |
| ⑦ | `PayablePvBreakdownCard.tsx` · 별지 4쪽 · PDF | 근거 카드 신설, 별지는 값만 |
| ⑧ | `inheritance-validate-unlisted.ts:375` | leaf 호출 |
| ⑨⑩⑪ | 양도세 전용 | 해당 없음 |
| ⑫ | `unlisted-stock-valuation-v2.schema.ts:112`·`:362` | 필드 선언 + leaf 호출 |
| ⑭ | `app/api/calc/inheritance/route.ts:77` | Zod 통과분 그대로 — 변경 없음 |
| 이력 | `lib/calc/unlisted-stock-valuation-lookup.ts:530` | 이력 복사 시 신규 필드 보존 확인 |

## 7. 구현 순서 (PR-1)

```
0. PvScheduleFields 추출(채권 화면 리팩터)        → verify: e2e/receivable-valuation.spec.ts 4/4
1. 법령 상수·manifest + property-valuation-payable.ts → verify: AN-1~AN-6, verify:legal
2. resolveEvaluationDelta 평가기준일 인자·도출       → verify: AN-7, 기존 비상장 회귀 0
3. ① 타입 · ⑫ 스키마 · ⑧ leaf                    → verify: AN-8, ⑧↔⑫ 격자
4. ⑤ 화면(라디오·모달) · ⑦ 근거 카드 · ValuationDeltaTable 합계 엔진화
5. E2E G4-E1~E4                                   → verify: 독립 도구·상속 마법사, request body 신규 키
```

E2E:
- G4-E1 독립 도구 — 부채 행 스케줄 → 평가액 읽기 전용 표시·합계 갱신.
- G4-E2 5년 간주 1억 → 68,058,320.
- G4-E3 평가기준일 2009-12-31 → 옵션 비활성, 저장 후 날짜를 되돌리면 ⑧ 차단.
- G4-E4 상속 마법사 → `/api/calc/inheritance` body의 `evaluationDeltaRows[]` 신규 키·응답 200.

파일 크기: `ValuationDeltaTable.tsx` 506 → 약 560, 스키마 526 → 약 570, validate 451 → 약 480. 모두 ≤700. 신규 파일 5개 각 200줄 안팎.

## 8. 사용자 결정 (2026-12-06 확정 — 재제안 금지)

| Q | 질문 | 결정 |
|---|---|---|
| Q-1 | 범위 | **비상장 순자산 부채(경로 U)만.** 상속 채무공제(D)는 해석례 확보 후 별건 |
| Q-2 | 2010.2.18. 전 평가분 | **차단**(화면 옵션 비활성 + ⑧·⑫·엔진) |
| Q-3 | n 산정 | **채권과 같이 「평가기준일부터 상환일이 속하는 연수」 올림** — `receivableYearIndex` 공유 |
| Q-4 | 현가 방식 행의 평가액 | **읽기 전용**(엔진 도출, 평가기준일 변경 시 자동 재계산) |
| Q-5 | 입력 수단 | **모달**(`PayablePvDialog`) |

## 9. 미확인 (V)

- V-1 상증칙 §18의2② 문언 「채권」의 채무 적용 — 영 §58② 본문 위임으로 읽음. 2010.2.18. 이후 해석례·심판례로 재확인 권장.
- V-2 상속 채무공제(§14)·부담부증여 인수채무(§47①)에 §58② 평가 적용 여부 — 해석례 미확보.
- V-3 부칙 「시행 후 최초로 이루어지는 상속이나 증여」에 2010.2.18. 당일 포함 여부 — 포함으로 잠정, AN-8 경계 테스트.
- V-4 적정할인율 과거 구간 고시 원문(기존 한계, `gift-deemed-rates.ts:41~46`).
- V-5 ③ 중첩 날짜 복원, ⑥ 사이드바 비상장 평가액 출처.
- V-6 증여에서 V2 `evaluationDate` 미입력 시 증여일 fallback이 ⑧·⑫에 같게 적용되는지.
- V-7 `unlisted-orchestrator`를 양도세 주식 경로가 공유하는지 — 공유 시 시기 게이트·심판례 적용 범위 재확인.
- V-8 양도세 주식 추정 순자산표 평가차액 — 이번 제외.
- V-9 `ValuationDeltaTable.tsx:116~124` 자체 합계 dual-truth — 이번에 엔진 호출로 정리.
