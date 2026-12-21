/**
 * 영리법인 사전증여 증여세액공제 (상증법 §28) + 부표 5 ⑪ 산식 모듈
 *
 * 사전증여 영리법인은 §3의2② 면제 대상이 아니다(§3의2②는 「특별연고자 또는 수유자가 영리법인인 경우」).
 * §13①2호로 가산한 영리법인 증여재산은 §28에 따라 「증여 당시 증여세 산출세액 상당액」(개인 증여세율로
 * 계산 — 법인세액 아님)을 상속세 산출세액에서 공제한다 — 상속증여세과-544(2013.9.3.)·재산세과-7(2011.1.5.)·
 * 서면4팀-662(2005.4.29.). 계획서: docs/00-pm/inheritance-corporate-prior-gift-section28.plan.md
 *
 * 공제 산식 (§28② 전단):
 *   한도 = floor(상속세 산출세액 × 영리법인 증여 과세표준 / 상속세 과세표준)
 *   공제 = Min(영리법인 증여세 산출세액 상당액, 한도)
 *   §28① 단서(과세가액 5억 이하 배제 · 제척기간 만료 회차는 공제할 산출세액 상당액에서만 제외 — 한도 분자에는 남는다)는
 *   호출부(computeCorporateExemptionStep)에서 적용.
 *
 * @example PDF 종합사례 (책 1866 ⑩)
 *   영리법인 증여세 산출세액 상당액 = 150,000,000
 *   한도 = floor(1,627,500,000 × 700,000,000 / 4,175,000,000) = 272,874,251
 *   공제 = Min(150,000,000, 272,874,251) = 150,000,000
 *
 * buildPerCorporateDetail(부표 5 ⑥·⑪)은 유증 영리법인 §3의2② 경로(mergeCorporateBequestExemption)가 쓴다.
 *
 * Pure Engine — DB 호출 없음, 순수 함수.
 */

import { TAX_CREDIT } from "./legal-codes";
import { safeMultiplyThenDivide } from "./tax-utils";
import { applyRatio } from "./tax-utils";
import type {
  CorporateExemptionResult,
  CalculationStep,
  PerCorporateExemptionDetail,
  ShareholderPaymentDetail,
  ShareholderInfo,
} from "./types/inheritance-gift.types";

// ────────────────────────────────────────────────────
// PR 2 (2026-05-22) — 영리법인 별 분배 입력 타입
// ────────────────────────────────────────────────────

export interface PerCorporateInput {
  /** Heir.id */
  corporateId: string;
  /** 영리법인이 받았거나 받을 재산가액 (사전증여 또는 유증) */
  inheritedAmount: number;
  /** 영리법인 과세표준 (안분 분자 — corporateGiftTaxBase 와 동일 의미) */
  taxBase: number;
  /** 영리법인 증여세 산출세액 상당액 */
  computedTax: number;
  /** 상속인·직계비속 주주 명세 (없으면 빈 배열) */
  shareholders: ShareholderInfo[];
}

// ────────────────────────────────────────────────────
// 입력 타입
// ────────────────────────────────────────────────────

export interface CorporateExemptionInput {
  /** 영리법인이 납부할 증여세 산출세액 (§3의2② 면제 한도용) */
  corporateGiftComputedTax: number;
  /** 영리법인 사전증여 과세표준 (한도 산식 분자) */
  corporateGiftTaxBase: number;
  /** 상속세 산출세액 (§26 누진 + §27 할증 포함 여부는 호출 측 결정 — PDF는 할증 미포함) */
  totalComputedTax: number;
  /** 상속세 과세표준 (한도 산식 분모) */
  totalTaxBase: number;
}

// ────────────────────────────────────────────────────
// 영리법인 면제세액 계산
// ────────────────────────────────────────────────────

/**
 * §3의2 ② 영리법인 면제세액 계산.
 *
 * 한도가 영리법인 증여세 산출세액보다 큰 경우 → 면제세액 = 증여세 산출세액 전액
 * 한도가 영리법인 증여세 산출세액보다 작은 경우 → 면제세액 = 한도
 * 영리법인 증여세 산출세액·과세표준 등이 0이면 면제 0.
 */
export function calcCorporateExemption(
  input: CorporateExemptionInput,
  opts: { perCorporateInputs?: PerCorporateInput[] } = {},
): CorporateExemptionResult {
  const {
    corporateGiftComputedTax,
    corporateGiftTaxBase,
    totalComputedTax,
    totalTaxBase,
  } = input;

  // 0 또는 음수 방어
  if (
    corporateGiftComputedTax <= 0 ||
    corporateGiftTaxBase <= 0 ||
    totalTaxBase <= 0
  ) {
    return {
      amount: 0,
      limit: 0,
      breakdown: [
        {
          label: "영리법인 사전증여 증여세액공제 — 미적용 (영리법인 사전증여 없음 또는 과세표준 0)",
          amount: 0,
          lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
        },
      ],
    };
  }

  // 한도(집계) = floor(산출세액 × 영리법인 과세표준 / 상속세 과세표준)
  //   곱이 2^53을 넘으면 double 곱이 반올림돼 1원 과소 → BigInt 경로(2026-12-14)
  const limit = safeMultiplyThenDivide(totalComputedTax, corporateGiftTaxBase, totalTaxBase);

  // 영리법인 별 명세가 있으면 법인별 독립 면제(⑤_i = Min(법인 증여세, 법인별 한도))의
  //   합계를 집계 면제세액으로 사용한다 (P-5). 법인별 한도는 §3의2② 지분상당액의
  //   "상속세 상당액"과 동일하게 상속세 산출세액을 법인별 과세표준으로 안분한 값이다.
  //   ⚠ 이전 모델(집계 amount = Min(Σ증여세, 집계한도)을 taxBase 비율로 배분 + 잔액흡수)은
  //   한 법인의 면제를 다른 법인의 증여세 여력으로 정당화하여 저세율 법인에 ⑤를 과다배분
  //   → 주주 ⑪ 과세 불리·집계 과다면제(상속세 과소)를 유발했다. 집행기준 28-0-2 ① Min[증여 당시 산출세액, 한도]의
  //   Min(한도, 산출세액) 캡을 단일법인 경로와 동일하게 법인별로 적용한다.
  let perCorporateBreakdown: PerCorporateExemptionDetail[] | undefined;
  let amount: number;
  if (opts.perCorporateInputs && opts.perCorporateInputs.length > 0) {
    perCorporateBreakdown = distributePerCorporate(
      opts.perCorporateInputs,
      totalComputedTax,
      totalTaxBase,
    );
    amount = perCorporateBreakdown.reduce((s, d) => s + d.exemptionAmount, 0);
  } else {
    // 법인별 명세 없음(doneeId 미매핑 등) — 집계 한도 캡만 적용 (best-effort).
    amount = Math.min(corporateGiftComputedTax, limit);
  }

  const breakdown: CalculationStep[] = [
    {
      label: "영리법인 사전증여 — 증여 당시 증여세 산출세액 상당액",
      amount: corporateGiftComputedTax,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
    },
    {
      label: "공제 한도(§28② 전단) — 산출세액 × (영리법인 증여 과세표준) ÷ (상속세 과세표준)",
      amount: limit,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
      note: `${totalComputedTax.toLocaleString("ko-KR")} × ${corporateGiftTaxBase.toLocaleString("ko-KR")} ÷ ${totalTaxBase.toLocaleString("ko-KR")}`,
    },
    {
      label: "영리법인 사전증여 증여세액공제 — 증여세 산출세액 상당액과 한도 중 작은 금액",
      amount,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
    },
  ];

  return { amount, limit, breakdown, perCorporateBreakdown };
}

// ────────────────────────────────────────────────────
// PR 2 — 다수 영리법인 안분 + 주주별 책임 환원
// ────────────────────────────────────────────────────

/**
 * 영리법인별 ⑤ 면제세액 + 주주별 ⑪ 면제분 납부세액 계산.
 *
 * 근거 번호(2026-12-12 집행기준 원문 대조, RO2612 별건 R 후속): 종전에 이 주석·문서가 「집행기준 28-0-1」을 인용했으나 그 항목은
 *   세액공제 개요 표라 영리법인·한도 서술이 없다. 실제 근거는 13-0-5 ②(5년 내 영리법인 증여 가산 + 증여세 산출세액 상당액 공제) ·
 *   28-0-2 ①(Min[증여 당시 산출세액, 공제 한도액]) · 28-20의4-1 ①(수증자가 상속인·수유자가 아닐 때 한도 = 상속세 산출세액 ×
 *   사전증여 증여세 과세표준 ÷ 상속세 과세표준)이다. 집행기준에 서술이 없는 것(확인 필요): 법인별 독립 Min·여러 법인 합산, 영리법인
 *   「과세표준」을 가액 전체로 보는 것(영리법인은 증여세 비과세라 과세표준이 따로 없다). 계산은 바뀌지 않았다.
 *
 * ⑤ 법인별 면제세액 (§3의2② + 집행기준 13-0-5 ②·28-0-2 ①·28-20의4-1 ①, 법인별 독립 적용):
 *   ⑤_i = Min(법인 증여세 산출세액, 법인별 한도)
 *   법인별 한도 = floor(상속세 산출세액 × 법인별 과세표준 / 상속세 과세표준)
 *   ⇒ 각 법인의 면제는 그 법인 자기 증여세 산출세액을 초과할 수 없다(단일법인 경로와 동일).
 *
 * 주주별 ⑪ (작성방법 6, KoreanLaw MCP 검증):
 *   ⑪ = (⑤ − ⑥) × 지분율  where ⑥ = ④ × 10%
 *   음수 가드 — (⑤ − ⑥) < 0이면 0
 */
function distributePerCorporate(
  inputs: PerCorporateInput[],
  totalComputedTax: number,
  totalTaxBase: number,
): PerCorporateExemptionDetail[] {
  if (totalTaxBase <= 0) return [];

  return inputs.map((inp) => {
    // 법인별 한도 = 상속세 산출세액을 법인 과세표준으로 안분(§3의2② "상속세 상당액").
    const perCorporateLimit = safeMultiplyThenDivide(totalComputedTax, inp.taxBase, totalTaxBase);
    const exemptionAmount = Math.min(inp.computedTax, perCorporateLimit);
    return buildPerCorporateDetail(
      inp.corporateId,
      inp.inheritedAmount,
      exemptionAmount,
      inp.shareholders,
    );
  });
}

/**
 * 부표 5 한 장(영리법인 1곳) — ⑥ = ④ × 10%, ⑪ = (⑤ − ⑥) × ⑩ (상증령 §3②, 부표 5 작성방법 6).
 *   음수 가드 — (⑤ − ⑥) < 0이면 0. 사전증여 경로·유증 경로(corporate-exemption-step) 공용 단일 소스.
 */
export function buildPerCorporateDetail(
  corporateId: string,
  inheritedAmount: number,
  exemptionAmount: number,
  shareholders: ShareholderInfo[],
): PerCorporateExemptionDetail {
  const tenPercentBaseline = Math.floor(inheritedAmount * 0.1);
  const residualForShareholders = Math.max(0, exemptionAmount - tenPercentBaseline);
  const shareholderPayments: ShareholderPaymentDetail[] = shareholders.map((sh) => ({
    shareholderId: sh.id,
    shareRatio: sh.shareRatio,
    // 지분율은 화면 parseFloat(%)/100 double — 직접 곱하면 90,000 × 0.35 = 31,499.99…로 1원 과소 → 십진 분수 복원(2026-12-14)
    paymentAmount: applyRatio(residualForShareholders, sh.shareRatio),
  }));
  return {
    corporateId,
    inheritedAmount,
    exemptionAmount,
    tenPercentBaseline,
    shareholderPayments,
  };
}

/**
 * 별지 9호 ㊱ 면제분 납부세액(합계액) = Σ 부표 5 ⑪ — **유증분 면제가 있는 영리법인만**
 * (서식 작성방법: 「유증 등」 재산가액·면제세액 기준. 사전증여 전용 영리법인은 §28 공제라 제외 — 계획서 §10).
 * 신고서 ㊱·㊲·㊶, 결과 카드, **신고불성실가산세 기준 금액**(`inheritance-tax.ts` STEP 12.6)이 같은 값을 쓰도록 단일 소스로 둔다.
 */
export function bequestExemptedPayableTotal(
  corporateExemption: Pick<CorporateExemptionResult, "perCorporateBreakdown"> | undefined,
  perHeir: Record<string, { corporateBequestExemption?: number } | undefined> | undefined,
): number {
  return (corporateExemption?.perCorporateBreakdown ?? [])
    .filter((d) => (perHeir?.[d.corporateId]?.corporateBequestExemption ?? 0) > 0)
    .reduce((s, d) => s + d.shareholderPayments.reduce((t, x) => t + x.paymentAmount, 0), 0);
}
