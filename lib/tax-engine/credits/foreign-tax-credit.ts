/**
 * 외국납부세액공제
 *
 * 상속세 §29 / 상증령 §21①: 국외 상속재산에 대한 외국 상속세액 공제
 * 증여세 §59: 국외재산에 대한 외국 증여세액 공제
 *
 * 공제 = Min( ① , ② )   [상증령 §21①]
 *   ① 한도 = 상속세 산출세액 × ( 외국 법령에 따라 상속세가 부과된 상속재산의 과세표준
 *                              ÷ 상증법 §25① 상속세 과세표준 )
 *   ② = 외국 법령에 따라 부과된 상속세액
 *
 * ※ "산출세액"은 §26 정의어 「상속세산출세액」 — §27 세대생략 할증 제외(§69①만 괄호로 할증을 넣는다 —
 *   §28② 전단과 같은 논리), §28 증여세액공제 등 세액공제 차감 前. 잔액 클램핑은
 *   호출부(calcInheritanceTaxCredits)에서 §30 패턴으로 적용.
 * ※ 1997.11.10 개정으로 재산가액 점유비 → 과세표준 점유비.
 * ※ gift(§59 — 상증령 §48이 §21①을 준용): 호출부(calcGiftTaxCredits)가 국외 증여재산 과세표준을 받았으면
 *   overallTaxBase(증여세 과세표준)를 넘겨 같은 점유비 한도를 쓰고, 받지 않았으면 undefined라 한도 = 산출세액 전액
 *   (하위호환 — 화면은 validate가 입력을 요구). 잔액 클램핑은 호출부에서 §58 공제 뒤 남은 세액으로 한다.
 * ※ 분자는 「해당 외국의 법령에 따른」 과세표준(§21① 괄호) — 국내 공제(§18~§24, 증여는 §53·§54)를 뺀 값이 아니다.
 */

import { TAX_CREDIT } from "../legal-codes";
import { safeMultiplyThenDivide } from "../tax-utils";
import type { CalculationStep } from "../types/inheritance-gift.types";

// ============================================================
// 시기 구분 — 과세표준 비율 방식 시행일
// ============================================================

/**
 * 상증령 §21① 과세표준 비율 방식 시행일(증여세 §48 준용도 같은 날).
 * 대통령령 제15509호(1997.11.10.) 부칙 ②: 「이 영 시행후 최초로 상속이 개시되거나 증여하는 분부터 적용」.
 * 그 전 시행본(1997.9.30. 시행본에서 확인)은 상속재산(§13 가산 증여재산 포함) 중 외국에서 상속세가
 * 부과된 재산의 비율로 계산한다. 엔진은 그 방식을 구현하지 않고 화면 안내만 한다(사용자 결정 2026-12-07).
 */
export const FOREIGN_CREDIT_TAX_BASE_RATIO_FROM = "1997-11-10";

/** 기준일(상속개시일, YYYY-MM-DD)이 과세표준 비율 방식 시행일 전이면 true. 빈 값은 false. */
export function isBeforeForeignCreditTaxBaseRatio(date: string | undefined): boolean {
  return !!date && date < FOREIGN_CREDIT_TAX_BASE_RATIO_FROM;
}

/**
 * 1997.11.10. 전 상속개시분 화면 안내.
 * 증여세(§48 준용)는 증여세 화면이 2000.1.1. 전 증여일을 계산 전에 막으므로 안내할 자리가 없다.
 */
export const FOREIGN_CREDIT_PRE_TAX_BASE_RATIO_NOTICE =
  "1997.11.10. 전에 상속이 개시된 분은 외국납부세액공제를 과세표준 비율이 아니라 " +
  "상속재산가액 중 외국에서 상속세가 부과된 재산가액의 비율로 계산합니다(1997.11.10. 개정 전 상증령 §21①). " +
  "이 계산기는 개정 후 방식(과세표준 비율)으로만 계산하므로 공제액이 다를 수 있습니다 — 확인 필요.";

/** 상속세 외국납부세액공제를 적용한 결과의 안내 — 재산별 국외 여부를 입력받지 않는다(사용자 결정 2027-01-01) */
export const INH_FOREIGN_CREDIT_NOT_CROSS_CHECKED_NOTICE =
  "외국납부세액공제는 입력한 국외 과세표준과 외국세액으로 계산했습니다. 상속재산 중 국외 재산이 있는지는 대조하지 않았습니다.";

/**
 * 증여세 외국납부세액공제를 일반분 계산에서만 뺐다는 안내(사용자 결정 2026-12-19).
 * 조특법 특례분(2-스트림)·합산배제분(§55①1~3호)이 따로 계산될 때, 외국 재산이 그쪽에 속하면 공제를 어느 계산에서
 * 뺄지 법령·해석례에서 기준을 찾지 못했다. 계산은 일반분에서 하고(분모 = 일반분 과세표준) 이 안내만 붙인다.
 */
export const GIFT_FOREIGN_CREDIT_ORDINARY_ONLY_NOTICE =
  `외국납부세액공제(${TAX_CREDIT.GIFT_FOREIGN})는 일반 증여분 계산에서만 뺐습니다. ` +
  "외국 재산이 창업자금·가업승계 과세특례분이나 합산배제 증여재산이면 이 공제를 어느 계산에서 뺄지 " +
  "법령·해석례에서 기준을 찾지 못했습니다. 일반 증여분 세액이 없거나 적으면 공제되지 않거나 줄어듭니다 — 확인 필요.";

/**
 * 상속세 외국납부세액공제가 남은 산출세액 때문에 줄어든 사유 — 계산 단계(PDF)와 결과 카드가 같이 쓴다.
 * 남은 산출세액에는 세대생략 할증을 넣지 않는다(2026-12-28~). 그 전에 저장된 이력은 할증까지 공제했으므로 「할증 포함」으로 적는다.
 */
export function foreignCreditClampReason(p: {
  giftTaxCredit: number;
  specialTreatmentCredit: number;
  /** 영리법인 사전증여분 §28 공제 — 결정세액에서 따로 빼는 값이라 giftTaxCredit에 없다 */
  corporatePriorGiftCredit?: number;
  /** 영리법인 면제분(유증 면제·사전증여분 공제 초과액) — 상속세 §29 한도에서 뺀다 */
  corporateExemptedTax?: number;
  surcharge: "none" | "excluded" | "included";
}): string {
  const tax =
    p.surcharge === "none" ? "산출세액" : `산출세액(세대생략 할증 ${p.surcharge === "excluded" ? "제외" : "포함"})`;
  const prior = [
    p.giftTaxCredit > 0 ? "증여세액공제" : "",
    (p.corporatePriorGiftCredit ?? 0) > 0 ? "영리법인 사전증여의 증여세액공제" : "",
    p.specialTreatmentCredit > 0 ? "조특법 특례 증여세 공제" : "",
    (p.corporateExemptedTax ?? 0) > 0 ? "영리법인 면제" : "",
  ].filter(Boolean);
  return prior.length > 0 ? `${prior.join("·")} 뒤 남은 ${tax}까지만 공제` : `${tax}까지만 공제`;
}

// ============================================================
// 외국납부세액공제 계산
// ============================================================

export interface ForeignTaxCreditInput {
  /** 외국에서 부과된 상속·증여세액 (= 한도 비교 대상 ②) */
  foreignTaxPaid: number;
  /** 상속세산출세액(§26, 세대생략 할증 제외) — §28 차감 前 원본. 한도① 계산 기준. gift(§59)는 호출부 값 그대로. */
  computedTax: number;
  /** 국외 상속·증여재산 과세표준 (§21① 한도식 분자 — 해당 외국 법령에 따른 과세표준). 미입력/0 → 한도 0 → 공제 0. */
  foreignInheritanceTaxBase?: number;
  /**
   * 전체 과세표준 (분모). 상속은 calcInheritanceTaxCredits이 §25① taxBase를, 증여는 calcGiftTaxCredits이
   * 국외 증여재산 과세표준을 받았을 때 증여세 과세표준을 넣는다 → §21① 점유비 한도.
   * undefined(증여에서 국외 과세표준 미입력) → 한도 = computedTax 전액(하위호환).
   */
  overallTaxBase?: number;
  /** @deprecated 도달 불가 dead code — 미사용. (구 한도 분기) */
  foreignPropertyRatio?: number;
  /** 'inheritance' = §29, 'gift' = §59 */
  mode: "inheritance" | "gift";
}

/** §29 한도 산식 표시용 echo (inheritance 점유비 한도 적용 시만) */
export interface ForeignTaxCreditDetail {
  computedTax: number;
  foreignTaxPaid: number;
  foreignInheritanceTaxBase: number;
  overallTaxBase: number;
  creditLimit: number;
  creditAmount: number;
}

export interface ForeignTaxCreditResult {
  creditAmount: number;
  breakdown: CalculationStep[];
  detail?: ForeignTaxCreditDetail;
}

/**
 * 외국납부세액공제 계산 (§29 / §59)
 *
 * @param input 외국납부세액공제 입력
 */
export function calcForeignTaxCredit(
  input: ForeignTaxCreditInput,
): ForeignTaxCreditResult {
  const {
    foreignTaxPaid,
    computedTax,
    foreignInheritanceTaxBase,
    overallTaxBase,
    mode,
  } = input;

  const lawRef =
    mode === "inheritance" ? TAX_CREDIT.INH_FOREIGN : TAX_CREDIT.GIFT_FOREIGN;
  const limitLawRef =
    mode === "inheritance" ? TAX_CREDIT.INH_FOREIGN_LIMIT : TAX_CREDIT.GIFT_FOREIGN;

  if (!foreignTaxPaid || foreignTaxPaid <= 0) {
    return {
      creditAmount: 0,
      breakdown: [
        { label: "외국납부세액공제 — 해당 없음", amount: 0, lawRef },
      ],
    };
  }

  const breakdown: CalculationStep[] = [
    { label: "외국에서 납부한 상속·증여세액", amount: foreignTaxPaid, lawRef },
  ];

  // 한도 계산 — overallTaxBase 분기 (gift 회귀 방지)
  let creditLimit: number;
  let usesProportion: boolean;

  if (overallTaxBase === undefined) {
    // 증여에서 국외 증여재산 과세표준 미입력 — 점유비 한도 미적용, 산출세액 전액 한도 (하위호환)
    creditLimit = computedTax;
    usesProportion = false;
    breakdown.push({
      label: "공제 한도 (산출세액 전액 — 국외재산 과세표준 미적용)",
      amount: creditLimit,
      lawRef: limitLawRef,
    });
  } else {
    // 상속 §29·증여 §59(상증령 §48 준용) — 상증령 §21① 과세표준 점유비 한도
    // 산출세액 × (국외 재산 과세표준 ÷ 전체 과세표준)
    // safeMultiplyThenDivide: 분모 0 → 0, 분자×산출세액 overflow → BigInt floor.
    const numerator = foreignInheritanceTaxBase ?? 0;
    creditLimit = safeMultiplyThenDivide(computedTax, numerator, overallTaxBase);
    usesProportion = true;
    breakdown.push({
      label:
        mode === "gift"
          ? "공제 한도 — 증여세산출세액(세대생략 할증 제외)에 증여세 과세표준 중 국외 증여재산 과세표준이 차지하는 비율을 곱한 금액"
          : "공제 한도 — 상속세산출세액(세대생략 할증 제외)에 상속세 과세표준 중 국외 상속재산 과세표준이 차지하는 비율을 곱한 금액",
      amount: creditLimit,
      lawRef: limitLawRef,
      note: `${computedTax.toLocaleString("ko-KR")} × (${numerator.toLocaleString("ko-KR")} ÷ ${overallTaxBase.toLocaleString("ko-KR")})`,
    });
  }

  const creditAmount = Math.min(foreignTaxPaid, creditLimit);

  if (foreignTaxPaid > creditLimit) {
    breakdown.push({
      label: "공제 한도 적용 후 외국납부세액공제",
      amount: creditAmount,
      note: `한도 초과액 ${(foreignTaxPaid - creditLimit).toLocaleString("ko-KR")}은(는) 공제 불가`,
    });
  }

  const detail: ForeignTaxCreditDetail | undefined = usesProportion
    ? {
        computedTax,
        foreignTaxPaid,
        foreignInheritanceTaxBase: foreignInheritanceTaxBase ?? 0,
        overallTaxBase: overallTaxBase ?? 0,
        creditLimit,
        creditAmount,
      }
    : undefined;

  return { creditAmount, breakdown, detail };
}
