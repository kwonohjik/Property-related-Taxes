/**
 * 상속인별 상속세부담액 집계 표의 타입 — heir-allocation-summary.ts에서 분리(File Size Policy, 2027-01-01).
 */

import type { UnratedTaxEcho } from "@/lib/tax-engine/types/inheritance-allocation-result.types";

export type SummaryGroupId =
  | "asset"
  | "value"
  | "deduction"
  | "taxBase"
  | "computedTax"
  | "credit10"
  | "allocation"
  | "credit12"
  | "final";

export interface SummaryTableRow {
  rowId: string;
  groupId: SummaryGroupId;
  rowNo?: string;
  label: string;
  total: number | null;
  perHeir: Record<string, number | null>;
  isBoldFinal?: boolean;
  isHeaderGroup?: boolean;
  /** 그룹 헤더 행(⑥ 과세표준 등) — 값 칸 공란, 라벨만 표시 (이미지4 rowSpan 그룹 칼럼 복원) */
  isGroupHeader?: boolean;
  /** 그룹 헤더에 종속된 세부행(㉠직접배부 등) — 라벨 들여쓰기 */
  isGroupChild?: boolean;
}

export interface SummaryTableData {
  heirOrder: string[];
  rows: SummaryTableRow[];
  hasCorporate: boolean;
  hasGenerationSkip: boolean;
  usedLegalShareFallback: boolean;
  /**
   * 상속인별로 배부하지 못한 세액공제 합 — §29 외국납부 + §30 단기재상속.
   *  - 안분 echo가 있는 결과(2026-12-08 이후): 납세의무자 ⑬을 모두 0으로 만들어도 남은 금액(보통 0).
   *  - 안분 echo가 없는 옛 이력: §29 + §30 전액(⑬에서 빼지 않았다 — ⑬~⑮ 합계가 결정세액과 다르다).
   */
  unallocatedCreditTotal: number;
  /** §29·§30을 상속인별 납부비율(상증령 §3①)로 안분해 ⑬에서 뺀 금액 합. 안분 없으면 0 */
  otherCreditAllocatedTotal: number;
  /** 안분 몫이 ⑬을 넘거나 ⑬이 이미 0 이하라 나머지 납세의무자에게 다시 안분한 금액 합. 없으면 0 */
  otherCreditRedistributed: number;
  /** 비율대로 나누고 남아 과세표준상당액이 0원인 납세의무자의 ⑬(세대생략 할증)에서 뺀 금액 합. 없으면 0 */
  otherCreditZeroShare: number;
  /** 특례 ⑫c가 수증 상속인 세액(⑪ + 할증)을 넘어 다른 납세의무자에게 배부한 금액 합(조특법 §30의5⑩·§30의6⑤). 없으면 0 */
  priorGiftOverflowTotal: number;
  /** 위 금액 중 수증자를 고르지 않아 표에 없는 특례 증여세 공제. 없으면 0 */
  unlistedSpecialCredit: number;
  /** ⑪ 합계가 배부할 산출세액보다 커서 ⑮ 합계를 결정세액에 맞추려고 ⑬에서 뺀 금액 합. 없으면 0 */
  overDistributedTotal: number;
  /** 특례 증여세 중 남은 상속세보다 많아 공제하지 않는 금액(조특법 §30의5 「환급하지 아니한다」 · 요약 계산 echo). 없거나 옛 이력은 0 */
  specialCreditNonRefundable: number;
  /**
   * 위 금액 중 상속인별 표에서는 특례 증여세 공제(⑫c·초과분 재배부)로 빠져 있는 금액 — 간접배부가 음수인 상속인이 있어 다른 상속인의
   * ⑪이 산출세액보다 커질 때 생긴다. 이만큼 ⑬ 합계가 요약보다 적다. 없으면 0
   */
  specialCreditNonRefundableInRows: number;
  /**
   * 위 금액의 기준이 법문 「상속세 산출세액보다 많은 경우 그 차액」과 달라지는 경우의 설명 — 고지에 확인 필요를 붙인다. 같으면 null.
   */
  specialCreditBasis: string | null;
  /** 비환급이 있는데 세대생략 할증은 결정세액에 남는 결과 — 고지에 할증에서 빼지 않는다고 적는다(옛 이력은 할증까지 뺐다) */
  specialCreditKeepsSurcharge: boolean;
  /** 상속개시일(YYYY-MM-DD) — 고지의 조특법 항 번호 연혁 선택용 */
  deathDate: string;
  /** §29·§30 안분 echo(otherCreditTotal)가 있는 새 결과인지 — 옛 이력은 false(종전 고지 유지) */
  hasOtherCreditEcho: boolean;
  /**
   * 상증령 §3①1호 가목(과세표준 − 가산 증여재산 과세표준)이 음수일 때 그 값 — 이때 상속재산을 받은 상속인의
   * 간접배부·⑪이 음수가 된다. 해당 없으면 null. 배분 계산은 바꾸지 않고 고지만 낸다(음수 처리 규정 없음, 확인 필요).
   */
  negativeIndirectNumerator: number | null;
  /** 위 음수를 특례 증여가 없어 0 처리한 사람과 넘는 금액(표 열 순서 · echo clampedTaxBaseShareByHeir). 없으면 빈 배열 */
  clampedTaxBaseShares: { label: string; amount: number }[];
  /** 나목 ≤ 0 · 가목 음수 — 직접배부 과세표준을 비율로 줄였는지(echo directSharesScaled) */
  directSharesScaled: boolean;
  /** 특례 증여와 일반 증여가 섞여 가목 음수를 문언대로 계산했는지 */
  negativeIndirectMixedSpecial: boolean;
  /** 0 처리를 하면 결정세액이 늘어나 문언 계산을 그대로 했는지(echo negativeShareKeptLiteral) */
  negativeShareKeptLiteral: boolean;
  /** 상증령 §3①1호 나목 ≤ 0 · 가목 ≠ 0일 때 나목 값(간접배부 분모 없음 — 고지만, 2026-12-09 결정 · 나목 > 0 고지와 분리). 아니면 null */
  nonPositiveIndirectBase: number | null;
  /**
   * 상증령 §3①2호 분모(과세표준 − 상속인·수유자 아닌 자의 증여 과세표준) ≤ 0인데 배부할 산출세액 > 0일 때 그 산출세액.
   * ⑪이 전부 0이라 Σ⑮ < 결정세액(계산 불변 — 고지만). 아니면(옛 이력 포함) null
   */
  unallocatableComputedTax: number | null;
  /** 위 비율이 0 이하라 받은 순재산 비율로 배부한 산출세액과 사람별 몫(표 열 순서). 없으면 null */
  unratedTax: (UnratedTaxEcho & { shares: { label: string; amount: number }[] }) | null;
  /** ⑬ 합계가 음수가 되지 않게 조정한 금액 — ⑫c에서 뺀 합 · 음수 ⑬을 올린 합 */
  negativeTaxBalance: { creditTrimmed: number; restored: number };
  /** 상증법 §69①1호 — 상속인별 ⑭ 기준에서 뺀 §74 징수유예 몫 합. 없으면 0 */
  culturalDeferralTotal: number;
  /** 과소신고 — ⑭ 「신고분 비율」 = 신고분 기준 ÷ 결정 전체 기준 (고지용). 비율이 1이거나 과소신고가 아니거나 옛 이력이면 null */
  filingCreditReportedPortion: { base: number; total: number } | null;
  /** 징수유예 몫 중 수령 상속인 ⑬을 넘거나 비납세자가 받아 다른 납세의무자에게 다시 배부한 금액. 없으면 0 */
  culturalDeferralRedistributed: number;
  /** 납세의무자 ⑬을 모두 써도 배부하지 못한 징수유예 몫. 없으면 0 */
  culturalDeferralUnallocated: number;
  /** 공과금·채무 합산 입력을 법정상속분으로 배분한 총액(㉡ 「공과금·채무 합산 입력」 행). 없으면(옛 이력 포함) 0 */
  aggregateDebtTotal: number;
  /** 법정상속인이 없어 받은 재산의 비율로 나눈 채무·공과금·장례비 합. 없으면 0 */
  debtsByReceivedTotal: number;
  /**
   * 상속세 과세표준 0원이라 ⑥ 상속인별 칸을 0으로 둔 가산 증여재산 과세표준 합(엔진 echo priorGiftTaxBase + 수증자 미선택
   * 비상속인 증여) — 고지용. 과세표준이 양수이거나 그런 증여가 없으면 null
   */
  zeroTaxBaseGiftTaxBase: number | null;
  /**
   * 채무 등 분담이 받은 재산(사전증여 제외)을 넘어 상증령 §3①1호 다목을 0으로 본 사람과 넘는 금액(엔진 echo
   * negativeNetShareByHeir, 표 열 순서) — 고지용. 없거나 옛 이력이면 빈 배열
   */
  negativeNetShares: { label: string; amount: number }[];
  /** 위 넘는 금액을 나머지 사람에게 나눠 간접배부했는지 — 가목이 0원이면(과세표준 0원 등) 나눌 금액이 없어 false */
  negativeNetShareDistributed: boolean;
  /** 나눠 받은 사람 중 영리법인이 있는지 — 유증 몫(다목)이 양수인 영리법인. 넘는 쪽이거나 사전증여만 받은 영리법인은 아니다 */
  negativeNetShareToCorporate: boolean;
}
