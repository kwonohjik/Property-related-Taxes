# 단기재상속세액공제 — 1차 상속 여러 건 (세액공제 리뷰 N-25)

- 결정: 2026-12-29 사용자 (가) — 1차 상속을 여러 건 입력할 수 있게 한다.
- 근거: 상증령 §22 「재상속된 각각의 상속재산별로 구분하여 계산한다」, 사전-2025-법규재산-0416(2025.6.25.) — 모가 딸과 남편에게서 각각 상속받고 사망한 사안(원문 확인 2026-12-29).

## 1. 범위

피상속인이 10년 안에 **서로 다른 상속**에서 받은 재산이 다시 상속되는 경우. 재상속의 연쇄(2차→3차)가 아니다.

1차 상속마다 §30②를 따로 적용해 더하고, §30③ 한도는 합계에 한 번 적용한다.

| 1차 | 상속개시일 | 전의 산출세액 | 공제율(2024-09-10 상속) | 공제 |
|---|---|---|---|---|
| ① | 2020-11-02 | 60,000,000 | 70% | 42,000,000 |
| ② | 2024-01-15 | 200,000,000 | 100% | 200,000,000 |
| 합 | | | | 242,000,000 |

## 2. 데이터 (추가만 — 기존 필드·저장 이력 그대로)

기존 `shortTermReinherit*` 필드가 첫 번째 1차 상속이다. 두 번째부터 배열에 둔다.

```ts
interface ShortTermReinheritPrior {
  priorDeathDate?: string;
  taxPaid?: number;              // 전의 상속세 산출세액
  priorEstateValue?: number;     // 비우면 그 상속은 전부 재상속
  priorTaxEquivalent?: number;   // 2003~2019 개시분(구 §30③)
  assets?: { name?: string; priorValue: number }[];
}
// InheritanceTaxCreditInput.shortTermReinheritExtraPriors?: ShortTermReinheritPrior[]
```

폼: `shortTermReinheritExtraPriors: { priorDeathDate; taxPaid; priorEstateValue; priorTaxEquivalent; assets: {name; value}[] }[]` (문자열), 초기값 `[]`.

## 3. 엔진

- `calcLimitedShortTermReinheritCredit`: 첫 건(평면 필드) + 추가 건을 각각 `calcShortTermReinheritCredit`로 계산해 더하고, 한도는 합계에 한 번.
- 추가 건에는 옛 필드(경과 연수·단일 분자)가 없다.
- 결과 echo: 1건이면 종전 모양 그대로. 추가 건이 있으면 `detail.priors[]`(첫 건 포함, 건별 band·rate·전의 세액·분모·재산표·차감·소계)를 더한다. 최상위 `creditAmount`는 합계, 나머지 최상위 필드는 첫 건.
- 전부 재상속 안내는 어느 한 건이라도 분모가 없고 공제율이 0보다 크면 내고, 건수가 둘 이상이면 해당 순번을 적는다.
- 건별 계산에는 산출세액 절삭을 걸지 않는다(한도는 합계에 한 번). `cutByCap = min(합계, 산출세액) − 공제`.
- 첫 건이 10년 초과여도 결과는 `priors` 기준으로 그린다.
- breakdown: 추가 건이 있으면 라벨 앞에 「1차 상속 ①(날짜)」을 붙인다. 1건이면 그대로.

## 4. 검증 (⑧·⑫ 같은 술어)

- 지금의 한 건 검사를 건별 함수로 만들어 첫 건과 추가 건에 똑같이 적용한다. 추가 건의 오류 경로는 `shortTermReinheritExtraPriors.{i}.…`, 문구 앞에 「1차 상속 ②」.
- 추가 건이 있으면 첫 건에도 삭제 버튼이 있다(다음 건이 평면 필드로 올라온다).
- 추가 건이 있으면 모든 건(첫 건 포함)에 상속개시일과 전의 산출세액(> 0)이 있어야 한다. 아무것도 안 적은 추가 건은 「입력하거나 삭제」.
- 1건뿐일 때의 검사·문구는 바뀌지 않는다.

## 5. 동기화 지점

| 지점 | 위치 |
|---|---|
| ①②③ 폼 타입·초기값 | `components/calc/inheritance/shared.ts` |
| ④ 변환 | `components/calc/InheritanceTaxForm.tsx` → `lib/calc/short-term-reinherit-input.ts` |
| ⑤ 입력 | `ShortTermReinheritSection.tsx` — 한 건 입력 묶음을 컴포넌트로 만들어 반복, 「+ 1차 상속 추가」 |
| ⑥ 요약 | `InheritanceReviewSummary.tsx` · 체크리스트 `inheritance-deduction-checklist.ts` · `Step4Deductions.tsx` 값 유무 판정 |
| ⑦ 결과 | `TaxCreditBreakdownCard.tsx` → §30 산식을 별도 파일로 분리(≥750줄), 건별 표 + 합계·한도 |
| ⑧ | `lib/calc/short-term-reinherit-input.ts` |
| ⑨⑩⑫ | `inheritance-gift-settlement-schemas.ts` |
| ⑬⑭ | creditInput 통과 — 코드 확인 |

별지 제9호 ㉝·상속인별 배부·신고세액공제는 합계 금액만 읽어 바뀌지 않는다.

## 6. 하지 않는 것

- 1차 상속 사이의 재산 중복 검사(서로 다른 상속이라 겹치지 않는다).
- 기존 이력의 변환(배열이 없으면 한 건).
