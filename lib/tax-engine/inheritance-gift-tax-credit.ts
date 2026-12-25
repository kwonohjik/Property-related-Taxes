/**
 * 상속세·증여세 세액공제 통합 (상증법 §28~§30·§59·§69)
 *
 * 적용 순서 (반드시 이 순서를 지킬 것):
 *   1. 증여세액공제   (§28)    — 상속세만
 *   2. 외국납부세액공제(§29/§59)
 *   3. 단기재상속공제 (§30)    — 상속세만
 *   4. 신고세액공제   (§69 3%) — (산출세액 - 1~3 공제액) × 3%
 *   5. 조특법 특례   (§30의5·§30의6) — 대체 세율 절감액
 *
 * 결정세액 = max(0, 산출세액 + 세대생략할증 - totalCredit)
 */

import { TAX_CREDIT, GIFT as GIFT_LAW } from "./legal-codes";
import { resolveExcessDividendIncomeTaxCredit } from "./excess-dividend-gift-tax-credit";
import type { EstateItem } from "./types/inheritance-gift.types";
import { isWithin13Cutoff } from "./inheritance-gift-common";
import { startupTaxCreditCitation } from "./special-treatment-citation";
import { startupNoFilingCreditCitation } from "./special-treatment-citation";
import { familyBusinessAppliesStartupCitation } from "./special-treatment-citation";
import type {
  CalculationStep,
  InheritanceTaxCreditInput,
  GiftTaxCreditInput,
  PriorGift,
  TaxCreditResult,
} from "./types/inheritance-gift.types";
import { calcLimitedShortTermReinheritCredit } from "./credits/short-term-reinheritance";
import { calcInheritanceFilingCredit } from "./credits/inheritance-filing-credit";
import { filedPortionOfGifts } from "./credits/inheritance-filing-credit";
import {
  calcForeignTaxCredit,
} from "./credits/foreign-tax-credit";
import {
  calcFilingCredit,
} from "./credits/filing-credit";
import {
  calcSpecialTaxTreatment,
} from "./credits/special-tax-treatment";
import {
  calcHeirLimitedGiftCredits,
  type HeirGiftCreditBasis,
} from "./inheritance-gift-credit-heir-limit";
import { isGiftCreditExcludedByEstateThreshold } from "./inheritance-gift-credit-proviso";
import { filterCreditableGifts } from "./inheritance-gift-credit-proviso";
import { isGiftCreditValueRatioEra } from "./inheritance-gift-credit-value-ratio";
import { valueRatioLimit } from "./inheritance-gift-credit-value-ratio";
import { giftPriorTaxCreditLimit } from "./inheritance-gift-credit-value-ratio";
import { safeMultiplyThenDivide } from "./tax-utils";
import { priorGiftDoneeKey } from "./inheritance-prior-gift-donee-key";

// ============================================================
// 증여세액공제 (§28) — 10년 이내 증여재산 합산 시 중복 세부담 방지
// ============================================================

/**
 * 증여세액공제 계산 (§28 ①)
 * 사전증여 시 납부한 증여세를 상속세에서 공제.
 *
 * 한도: (가산된 증여재산 과세표준 / 상속세 과세표준) × 산출세액  [§28 ① 안분]
 * → 상증법 §28 ①: 분모는 "상속세 과세표준", 분자는 "가산된 증여재산에 대한 과세표준"
 * → taxBase(과세표준) 미제공 시 taxableEstateValue(과세가액)로 fallback
 * → 2001.1.1. 전 상속개시분은 구 §28② 재산가액 비율: 산출세액 × 가산 증여재산가액 ÷ 상속세 과세가액
 *   (후단 상속인별은 heirLimitBasis.valueRatio — inheritance-gift-credit-value-ratio.ts)
 *
 * §28 ① 단서 — 과세가액 5억 이하 전면 배제:
 * "다만, … 상속세 과세가액이 5억원 이하인 경우에는 그러하지 아니하다"
 * → taxableEstateValue ≤ TAX_CREDIT.GIFT_TAX_CREDIT_EXCLUSION_THRESHOLD(5억)이면 공제 0.
 *   2016.1.1. 전 상속개시분은 이 단서가 없다(inheritance-gift-credit-proviso.ts — 배부 엔진과 같은 판정).
 *
 * §28 ① 단서 전단 — 증여세 부과제척기간 만료(국기법 §26의2④⑤) 배제:
 * PriorGift.giftTaxTimeBarred=true인 사전증여는 증여세 부과 불가 → 공제 합계에서만 제외.
 * §28② 한도 분자(「가산한 증여재산의 과세표준」)에는 그대로 둔다 — §13 가산은 유지되고 단서는 ① 공제에만 걸린다
 * (집행기준 28-0-2 ②도 「공제되지 않는다」, 28-20의4-1 분자에 제외 서술 없음). 증여세 §58②와 같은 읽기.
 *
 * @param priorGifts §13 기간 필터 적용 후 사전증여 내역
 * @param computedTax §26 상속세산출세액(§27 세대생략 할증 제외) — §28② 전단 한도 기준
 * @param taxBase 상속세 과세표준 (§28 ① 안분 분모, 법령 준수)
 * @param taxableEstateValue 상속세 과세가액 (taxBase 미제공 시 fallback용 + §28① 단서 임계 비교)
 * @param heirLimitBasis §28② 후단 — 상속인·수유자별 (⑪ + §27 할증)·과세표준 상당액(배부 엔진 산출). 주면 그 수증자의 증여는
 *   상속인별 한도 합으로, 나머지(상속인·수유자 외 수증자)만 전단 한도로 공제한다. 없으면 전부 전단(배부 전 1차 계산).
 * @param deathDate 상속개시일 — §28① 단서 후단(5억) 연혁 판정. 미전달 = 현행 규정
 */
export function calcGiftTaxCredit(
  priorGifts: PriorGift[],
  computedTax: number,
  taxBase: number,
  taxableEstateValue?: number,
  heirLimitBasis?: ReadonlyMap<string, HeirGiftCreditBasis>,
  deathDate?: string,
): { creditAmount: number; breakdown: CalculationStep[] } {
  // §28 ① 단서: 상속세 과세가액 ≤ 5억이면 증여세액공제 전면 배제 (2016.1.1. 이후 개시분)
  // taxableEstateValue 미제공(undefined) 시 단서 미적용(보수적 처리 — 과대공제 방향)
  if (taxableEstateValue !== undefined && isGiftCreditExcludedByEstateThreshold(taxableEstateValue, deathDate)) {
    return {
      creditAmount: 0,
      breakdown: [
        {
          label:
            `증여세액공제 배제 — 상속세 과세가액(${taxableEstateValue.toLocaleString("ko-KR")}) ≤ 5억원 (${TAX_CREDIT.GIFT_TAX_CREDIT} ① 단서)`,
          amount: 0,
          lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
          note:
            "상증법 §28① 단서: 과세가액 5억원 이하이면 증여세액공제 적용하지 아니함",
        },
      ],
    };
  }

  // §28① 단서 전단 — 증여세 부과제척기간 만료(국기법 §26의2④⑤)로 증여세를 부과할 수 없는
  //   사전증여는 그 증여세를 공제 합계에서 뺀다. §28② 한도 분자에는 그 과세표준을 남긴다(「가산한 증여재산」 —
  //   §13 가산은 상속 제척기간이라 유지). 만료 행은 증여세 0으로 바꿔 한도 계산(수증자별·상속인별·비상속인 재귀)에 넘긴다.
  const timeBarredCount = priorGifts.length - filterCreditableGifts(priorGifts).length;
  const limitGifts = priorGifts.map((g) =>
    g.giftTaxTimeBarred === true ? { ...g, giftTaxPaid: 0, giftTaxTimeBarred: undefined } : g,
  );

  const totalGiftTaxPaid = limitGifts.reduce(
    (sum, g) => sum + g.giftTaxPaid,
    0,
  );

  const timeBarredBreakdown: CalculationStep[] =
    timeBarredCount > 0
      ? [
          {
            label: `증여세액공제 제외 — 증여세 부과제척기간 만료 사전증여 ${timeBarredCount}건 (${TAX_CREDIT.GIFT_TAX_CREDIT} ① 단서 전단)`,
            amount: 0,
            lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
            note: "국기법 §26의2④⑤ 기간 만료로 증여세 부과 불가 → 그 증여세는 공제하지 않음 (§13 상속재산 가산과 §28② 한도 분자는 유지)",
          },
        ]
      : [];

  if (totalGiftTaxPaid <= 0) {
    return {
      creditAmount: 0,
      breakdown: [
        ...timeBarredBreakdown,
        {
          label: "증여세액공제 — 사전 납부 증여세 없음",
          amount: 0,
          lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
        },
      ],
    };
  }

  // §28② 후단 — 상속인·수유자가 받은 증여는 상속인별 한도의 합(inheritance-gift-credit-heir-limit.ts)
  const isHeirGift = (g: PriorGift) => Boolean(g.doneeId && heirLimitBasis?.has(g.doneeId));
  //   공제할 증여세가 있는 상속인 증여가 있을 때만 이 경로 — 만료 증여만 있는 상속인은 한도만 있고 공제 0이라 종전 경로와 금액이 같다
  if (heirLimitBasis && limitGifts.some((g) => isHeirGift(g) && g.giftTaxPaid > 0)) {
    const heirCredits = calcHeirLimitedGiftCredits(limitGifts.filter(isHeirGift), heirLimitBasis);
    const others = calcGiftTaxCredit(
      limitGifts.filter((g) => !isHeirGift(g)),
      computedTax,
      taxBase,
      taxableEstateValue,
      undefined,
      deathDate,
    );
    const heirTotal = heirCredits.reduce((s, h) => s + h.credit, 0);
    const heirCount = heirCredits.filter((h) => h.giftTax > 0).length;
    return {
      creditAmount: heirTotal + others.creditAmount,
      breakdown: [
        ...timeBarredBreakdown,
        {
          label: `상속인·수유자 수증분 — 상속인별 한도(${TAX_CREDIT.GIFT_TAX_CREDIT} ② 후단) 적용 증여세액공제 합계`,
          amount: heirTotal,
          lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
          note: isGiftCreditValueRatioEra(deathDate)
            ? `상속인 ${heirCount}명 각자 증여세 산출세액과 상속인별 한도(2001.1.1. 전 상속개시분 ${TAX_CREDIT.GIFT_TAX_CREDIT_PRE2001} — 산출세액 × (그 상속인 가산 증여재산가액) ÷ (상속재산 + 상속인·수유자 가산 증여재산가액) + 세대생략 할증 몫, 각자가 납부할 상속세액이 상한, 분모 구성 확인 필요) 중 작은 금액 — 상속인별 금액은 상속인별 배부표 ⑫`
            : `상속인 ${heirCount}명 각자 증여세 산출세액과 상속인별 한도((산출세액 배부 + 세대생략 할증) × 과세표준 상당액 중 증여 과세표준 비율) 중 작은 금액 — 상속인별 금액은 상속인별 배부표 ⑫`,
        },
        ...(others.creditAmount > 0 ? others.breakdown : []),
      ],
    };
  }

  // §28 ① 안분 한도: (가산된 증여재산에 대한 과세표준 / 상속세 과세표준) × 산출세액
  // 분자: giftTaxBase(증여세 과세표준) 우선, 미제공 시 giftAmount(gross가액) fallback. 제척만료분도 포함(증여세만 0).
  // 분모: 과세표준(taxBase) 우선, 미제공 시 과세가액(taxableEstateValue) fallback
  // 2001.1.1. 전 상속개시분 — 구 §28② 전단 재산가액 비율: 산출세액 × 가산 증여재산가액 ÷ 상속세 과세가액
  //   (과세가액에 §13 가산 증여가 이미 들어 있다 — inheritance-gift-credit-value-ratio.ts)
  // 수증자별(사용자 결정 2026-12-17 「전부 수증자별」): 수증자(doneeId · 수동 행 이름 키 · 그 밖은 회차)마다 Min(증여세, 한도)을 내어
  //   더한다 — 상속인별 배부(비납부 카드·수동 비상속인 행)·영리법인 공제(distributePerCorporate, P-5)와 같은 단위.
  //   종전 합산 Min은 비상속인이 2명 이상이고 한 명이 자기 한도를 넘으면 다른 사람의 남는 한도까지 써서 배부표와 어긋났다
  //   (실측 9,712,151 경고). 전단 문언에 「각자」가 없어 합산으로 읽을 여지가 있다 — 이를 다룬 해석례·집행기준은 찾지 못했다(확인 필요).
  const valueRatio = isGiftCreditValueRatioEra(deathDate) && taxableEstateValue !== undefined;
  const denominator = valueRatio ? taxableEstateValue : taxBase > 0 ? taxBase : (taxableEstateValue ?? 0);
  const limitOf = (base: number) =>
    valueRatio
      ? valueRatioLimit(computedTax, base, denominator)
      : denominator > 0
        // 곱이 2^53을 넘으면 double 곱이 반올림돼 나누어떨어지는 입력에서 1원 과소 → BigInt 경로(2026-12-14)
        ? safeMultiplyThenDivide(base, computedTax, denominator)
        : computedTax;
  const byDonee = new Map<string, { tax: number; base: number }>();
  // 상속인별 한도 기준이 있는데 여기 온 상속인 증여는 만료분(증여세 0)뿐이다 — 후단 대상이라 전단 수증자별 한도·표시에 넣지 않는다
  limitGifts.forEach((g, i) => {
    if (isHeirGift(g)) return;
    const key = priorGiftDoneeKey(g) ?? `__row_${i}__`;
    const prev = byDonee.get(key) ?? { tax: 0, base: 0 };
    byDonee.set(key, {
      tax: prev.tax + g.giftTaxPaid,
      base: prev.base + (valueRatio ? g.giftAmount : (g.giftTaxBase ?? g.giftAmount)),
    });
  });
  let totalGiftTaxBase = 0;
  let ratioLimit = 0;
  let creditAmount = 0;
  for (const d of byDonee.values()) {
    const lim = limitOf(d.base);
    totalGiftTaxBase += d.base;
    ratioLimit += lim;
    creditAmount += Math.min(d.tax, lim);
  }

  const breakdown: CalculationStep[] = [
    ...timeBarredBreakdown,
    {
      label: "10년 이내 사전 납부 증여세 합계",
      amount: totalGiftTaxPaid,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
    },
  ];

  if (ratioLimit < computedTax) {
    const [num, den] = valueRatio ? ["사전증여재산가액", "상속세 과세가액"] : ["사전증여 과세표준", "상속세 과세표준"];
    breakdown.push({
      label: valueRatio
        ? `${TAX_CREDIT.GIFT_TAX_CREDIT_PRE2001} 한도 (산출세액(세대생략 할증 제외)에 상속세 과세가액 중 가산한 증여재산가액이 차지하는 비율을 곱한 금액 — 2001.1.1. 전 상속개시분, 분모 구성 확인 필요)`
        : `${TAX_CREDIT.GIFT_TAX_CREDIT} ① 안분 한도 (산출세액(세대생략 할증 제외)에 상속세 과세표준 중 증여세 과세표준이 차지하는 비율을 곱한 금액)`,
      amount: ratioLimit,
      ...(valueRatio ? { lawRef: TAX_CREDIT.GIFT_TAX_CREDIT_PRE2001 } : {}),
      note:
        byDonee.size > 1
          ? `수증자 ${byDonee.size}명 각자의 한도 합 — ${num} 합계 ${totalGiftTaxBase.toLocaleString("ko-KR")} / ${den} ${denominator.toLocaleString("ko-KR")} (수증자별로 계산 — 비상속인 합산 여부 확인 필요)`
          : `${num} ${totalGiftTaxBase.toLocaleString("ko-KR")} / ${den} ${denominator.toLocaleString("ko-KR")}`,
    });
  }

  if (totalGiftTaxPaid > creditAmount) {
    breakdown.push({
      label: byDonee.size > 1 ? "안분 한도 적용 후 증여세액공제 (수증자별 증여세와 한도 중 작은 금액의 합)" : "안분 한도 적용 후 증여세액공제",
      amount: creditAmount,
      note: `초과 ${(totalGiftTaxPaid - creditAmount).toLocaleString("ko-KR")} 불공제`,
    });
  }

  return { creditAmount, breakdown };
}

// ============================================================
// 상속세 세액공제 통합 (§28~§30·§69)
// ============================================================

export interface InheritanceTaxCreditParams {
  creditInput: InheritanceTaxCreditInput;
  /** 산출세액 (세대생략 할증 포함 前) */
  computedTax: number;
  /** 세대생략 할증액 */
  generationSkipSurcharge: number;
  /** @deprecated 도달 불가 — 미사용. §29 한도는 creditInput.foreignInheritanceTaxBase + taxBase로 계산. */
  foreignPropertyRatio?: number;
  /** 상속세 과세가액 (§28 ① 안분 한도 fallback용) */
  taxableEstateValue: number;
  /**
   * 상속세 과세표준 (§28 ① 안분 한도 분모 — 법령 §28 기준).
   * 제공 시 과세표준을 분모로 사용. 미제공 시 taxableEstateValue(과세가액) fallback.
   */
  taxBase?: number;
  /**
   * 상속개시일 (ISO date) — §28 ① 증여세액공제에서
   * §13 합산 기간(상속인 10년, 비상속인 5년) 외 사전증여를 제외하기 위해 필요
   */
  deathDate?: string;
  /**
   * 영리법인 면제세액 (§3의2②). §69①2호 "산출세액에서 공제·감면되는 금액"에 해당 →
   * 신고세액공제 기준세액에서 차감. 배부 발동 시(Path A)는 inheritance-tax.ts STEP 13.5가
   * 배부표 합으로 덮어쓰므로 본 값은 배부 미발동(Path B) fallback 정합용.
   * 기본 0 (영리법인 사전증여 없음).
   */
  corporateExemptionAmount?: number;
  /**
   * §74 징수유예액 — §69①1호 「제74조에 따라 징수를 유예받은 금액」을 신고세액공제 기준에서 차감.
   * 결정세액(finalTax)에서는 빼지 않는다(별지9호 ㊲에서만 뺀다). 기본 0.
   * 증여세 §69②1호(§75 박물관자료 징수유예)는 증여세 엔진에 §75 경로가 없어 범위 밖 — §75를 구현할 때 같이 넣는다.
   */
  culturalHeritageDeferredTax?: number;
  /**
   * §28② 후단 상속인별 한도 기준값(상속인별 배부 산출 — heirGiftCreditBasisFrom). 배부 후 재계산에서만 준다.
   * 미전달 시 전단(전체 합산) 한도 — 배부 전 1차 계산·배부 미발동(Path B).
   */
  heirGiftCreditBasis?: ReadonlyMap<string, HeirGiftCreditBasis>;
  /**
   * 과소신고 — 신고기한 내 신고한 과세표준과, 영리법인 공제·면제 중 신고분. 있으면 §69를 신고분에만 준다(상증령 §65의2).
   * 정기신고 + 과소신고일 때만 호출부(inheritance-tax.ts)가 넘긴다.
   */
  reportedFiling?: { taxBase: number; corporateExemptionAmount: number };
  /** 피상속인 거주 구분 — §29는 「거주자의 사망으로 상속세를 부과하는 경우」만. 미전달 = 거주자 */
  decedentType?: "resident" | "non_resident";
}

/**
 * 상속세 세액공제 전체 계산 (적용 순서 강제)
 *
 * 순서: 증여세액공제 → 외국납부 → 단기재상속 → 신고세액공제
 */
export function calcInheritanceTaxCredits(
  params: InheritanceTaxCreditParams,
): TaxCreditResult {
  const {
    creditInput,
    computedTax,
    generationSkipSurcharge,
    taxableEstateValue,
    taxBase,
    deathDate,
    corporateExemptionAmount = 0,
    culturalHeritageDeferredTax = 0,
    heirGiftCreditBasis,
    decedentType,
    reportedFiling,
  } = params;

  const totalComputedTax = computedTax + generationSkipSurcharge;

  const allBreakdown: CalculationStep[] = [
    {
      label: "산출세액 (할증 포함)",
      amount: totalComputedTax,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
    },
  ];
  const appliedLaws: Set<string> = new Set();

  // 1. 증여세액공제 (§28) + 조특법 §30의5⑩ 특례 직접 공제
  // §28①: "제13조에 따라 상속재산에 가산한 증여재산에 대한 증여세액" — §13 기준이 단일 진실.
  // isWithin13Cutoff(inheritance-gift-common.ts)를 재사용하여 §13 합산 집합 == §28 eligible 집합
  // 보장. 일(日) 단위 비교: boundary = subYears(deathDate, limitYears), 경계일 포함.
  //
  // 조특법 §30의5⑩·§30의6⑤: 창업자금·가업승계 특례 prior는 §28② 안분 한도 배제 → 직접 전액 공제.
  // 적용 순서: 일반 §28① 공제(normalPriorGifts) 선행 → 특례 §30의5⑩ 공제(specialPriorGifts) 후행.
  const allPriorGifts = creditInput.priorGifts ?? [];
  const eligiblePriorGifts = deathDate
    ? allPriorGifts.filter((gift) => isWithin13Cutoff(gift, deathDate))
    : allPriorGifts;

  // 일반 prior: §28① 안분 한도 적용. 영리법인 행은 STEP 10(computeCorporateExemptionStep — 법인별 Min, P-5)이 따로 공제하므로
  //   뺀다 — 넣으면 그 과세표준이 비상속인 한도 분자에 한 번 더 쓰여 공제가 과다했다(2026-12-17 실측: 영리법인 7억(증여세 2.5억)
  //   + 며느리 1억(6천만) → 공제 합 299,928,443 > 합산 한도 270,776,386). 영리법인 행의 giftTaxPaid는 0이다(prior-gift-corporate-rule).
  const normalPriorGifts = eligiblePriorGifts.filter(
    (g) => g.specialTreatmentType === undefined && g.beneficiaryType !== "corporate",
  );
  // 특례 prior: §30의5⑩ 직접 공제 대상 (창업자금·가업승계)
  const specialPriorGifts = eligiblePriorGifts.filter(
    (g) => g.specialTreatmentType !== undefined,
  );

  const { creditAmount: giftTaxCredit, breakdown: giftBreakdown } =
    calcGiftTaxCredit(
      normalPriorGifts,
      // §28② 전단 「상속세산출세액」= §26 정의어(§27 할증 제외 — §69①은 할증을 괄호로 따로 넣는다, 교재 1866). 대법원
      //   2016두54275(공제 대상 증여세액에 §57 할증 포함)는 대습상속 한정 목적론 예외라 이 한도에 미치지 않는다. 후단은 heirGiftCreditBasis.
      computedTax,
      taxBase ?? 0,          // §28 ① 분모: 과세표준 우선
      taxableEstateValue,    // 과세표준 0이면 과세가액 fallback
      heirGiftCreditBasis,   // §28② 후단 상속인별 한도 (배부 후 재계산)
      deathDate,             // §28① 단서 후단 연혁(2016.1.1. 이후 개시분)
    );
  allBreakdown.push(...giftBreakdown);
  appliedLaws.add(TAX_CREDIT.GIFT_TAX_CREDIT);

  // 조특법 §30의5⑩ 직접 공제: specialTreatmentType prior의 giftTaxPaid 합계
  // 한도: max(0, 산출세액 − 일반 §28 공제분) — 초과환급 불가
  // §30의5⑩(§30의6⑤ 준용)은 §28②만 배제 → §28① 단서(제척기간 만료·과세가액 5억 이하)는 특례에도 적용
  const specialExcluded = isGiftCreditExcludedByEstateThreshold(taxableEstateValue, deathDate);
  const specialTaxPaidTotal = specialExcluded ? 0 : filterCreditableGifts(specialPriorGifts).reduce(
    (s, g) => s + (g.giftTaxPaid ?? 0),
    0,
  );
  const specialTreatmentCredit = Math.min(
    specialTaxPaidTotal,
    Math.max(0, totalComputedTax - giftTaxCredit),
  );
  const specialBarredCount = specialPriorGifts.length - filterCreditableGifts(specialPriorGifts).length;
  // 상속개시일 시행본의 항 번호 — 2022.12.31.까지 ⑨, 2023.1.1.부터 ⑩
  const specialCreditRef = startupTaxCreditCitation(deathDate);
  if (specialPriorGifts.length > 0 && (specialExcluded || specialBarredCount > 0)) {
    allBreakdown.push({
      label: `${specialCreditRef} 특례 증여세액 공제 제외 — ${specialExcluded ? "상속세 과세가액 5억원 이하" : `증여세 부과제척기간 만료 ${specialBarredCount}건`} (${TAX_CREDIT.GIFT_TAX_CREDIT} ① 단서)`,
      amount: 0,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
    });
  }
  if (specialTreatmentCredit > 0) {
    allBreakdown.push({
      label: `${specialCreditRef} 특례 증여세액 직접 공제`,
      amount: specialTreatmentCredit,
      lawRef: specialCreditRef,
    });
    appliedLaws.add(specialCreditRef);
  }

  let remainingTax = totalComputedTax - giftTaxCredit - specialTreatmentCredit;

  // 2. 외국납부세액공제 (§29 / 상증령 §21①)
  // 한도 = 상속세산출세액(§26 정의어 — §27 할증 제외, §69①만 괄호로 할증을 넣는다) × (국외 과세표준 ÷ 전체 과세표준).
  // 실제 공제는 §28 차감 후 잔액(remainingTax)을 초과하지 않도록 클램핑 (§30 패턴).
  // 비거주자의 상속에는 §29가 없다. ⑧·⑫가 입력을 막고(foreignTaxResidencyIssue), 여기서도 0으로 둔다.
  const foreignResult = calcForeignTaxCredit({
    foreignTaxPaid: decedentType === "non_resident" ? 0 : creditInput.foreignTaxPaid ?? 0,
    computedTax,
    foreignInheritanceTaxBase: creditInput.foreignInheritanceTaxBase,
    overallTaxBase: taxBase ?? 0,
    mode: "inheritance",
  });
  const foreignTaxCredit = Math.min(foreignResult.creditAmount, remainingTax);
  allBreakdown.push(...foreignResult.breakdown);
  if (foreignTaxCredit > 0) appliedLaws.add(TAX_CREDIT.INH_FOREIGN);

  // §29 산식 표시용 echo — 잔액 클램핑 후 최종 공제액으로 조립 (P1·P3)
  const foreignCreditDetail = foreignResult.detail
    ? { ...foreignResult.detail, creditAmount: foreignTaxCredit }
    : undefined;

  remainingTax -= foreignTaxCredit;

  // 3. 단기재상속세액공제 (§30) — 상한 = max(0, §26 산출세액 − §28·특례 − §29)(§30③, 할증 제외 · 2003~2019 개시분도 같음).
  //   remainingTax(할증 포함 잔액)도 넘지 않는다. band·재산별 계산·사유 echo는 calcLimitedShortTermReinheritCredit.
  const shortTerm = calcLimitedShortTermReinheritCredit({
    creditInput,
    deathDate,
    computedTax,
    giftTaxCredit: giftTaxCredit + specialTreatmentCredit,
    foreignTaxCredit,
    remainingTax,
  });
  const shortTermReinheritCredit = shortTerm.credit;
  const shortTermReinheritDetail = shortTerm.detail;
  allBreakdown.push(...shortTerm.breakdown);
  for (const law of shortTerm.appliedLaws) appliedLaws.add(law);
  remainingTax -= shortTermReinheritCredit;

  // 4. 신고세액공제 (§69) — 기준세액·과소신고의 신고분은 credits/inheritance-filing-credit.ts
  const filing = calcInheritanceFilingCredit({
    isFiledOnTime: creditInput.isFiledOnTime,
    deathDate,
    totalComputedTax,
    remainingTax,
    corporateExemptionAmount,
    culturalHeritageDeferredTax,
    ...(reportedFiling
      ? {
          reported: {
            reportedTaxBase: reportedFiling.taxBase,
            taxBase: taxBase ?? 0,
            giftTaxCredit: calcGiftTaxCredit(
              filedPortionOfGifts(normalPriorGifts), computedTax, taxBase ?? 0, taxableEstateValue, heirGiftCreditBasis, deathDate,
            ).creditAmount,
            specialTreatmentCredit: Math.min(
              specialTreatmentCredit,
              filterCreditableGifts(filedPortionOfGifts(specialPriorGifts)).reduce((s, g) => s + (g.giftTaxPaid ?? 0), 0),
            ),
            corporateExemptionAmount: reportedFiling.corporateExemptionAmount,
            otherCredits: foreignTaxCredit + shortTermReinheritCredit,
          },
        }
      : {}),
  });
  const filingCredit = filing.filingCredit;
  allBreakdown.push(...filing.breakdown);
  if (filingCredit > 0) appliedLaws.add(TAX_CREDIT.FILING_CREDIT);

  const totalCredit =
    giftTaxCredit + specialTreatmentCredit + foreignTaxCredit + shortTermReinheritCredit + filingCredit;

  allBreakdown.push({
    label: "세액공제 합계",
    amount: totalCredit,
  });

  return {
    giftTaxCredit,
    foreignTaxCredit,
    shortTermReinheritCredit,
    filingCredit,
    specialTreatmentCredit,
    ...(specialTaxPaidTotal > specialTreatmentCredit
      ? { specialTreatmentNonRefundable: specialTaxPaidTotal - specialTreatmentCredit }
      : {}),
    totalCredit,
    breakdown: allBreakdown,
    appliedLaws: Array.from(appliedLaws),
    // §69 산식 노출용 echo (UI TaxCreditBreakdownCard 산출근거 펼침) — PR1
    // §28·§29·§30 + 영리법인 면제(§3의2②) 차감 후·§69 적용 전 값(calcFilingCredit의
    // taxBeforeFilingCredit와 동일). 증여세 경로와 달리 단기재상속공제(§30)까지 반영됨.
    filingCreditBase: filing.filingCreditBase,
    // §69①1호로 기준에서 뺀 §74 징수유예액 echo (산식 표시용 — 옛 이력은 없음)
    ...(filing.culturalDeferral > 0 ? { filingCreditCulturalDeferral: filing.culturalDeferral } : {}),
    ...(filing.reportedDetail ? { filingCreditReported: filing.reportedDetail } : {}),
    filingCreditRate: filing.appliedRate,
    totalComputedTaxWithSurcharge: totalComputedTax,
    // 🔴 G-07: 결과 화면 「가산세 미포함」 고지 게이트 (표시 전용 echo)
    isFiledOnTime: creditInput.isFiledOnTime,
    foreignCreditDetail,
    // §30 재산별 표 echo (결과뷰 TaxCreditBreakdownCard)
    shortTermReinheritDetail,
  };
}

// ============================================================
// 증여세 세액공제 통합 (§59·§69 + 조특법 특례)
// ============================================================

export interface GiftTaxCreditParams {
  creditInput: GiftTaxCreditInput;
  /** 산출세액 (세대생략 할증 포함 前) */
  computedTax: number;
  /** 세대생략 할증액 */
  generationSkipSurcharge: number;
  /** 증여일 — §69 연도별 신고세액공제율 결정. required(GiftTaxInput.giftDate도 required) —
   *  optional일 때 2-스트림·합산배제 스트림 호출부가 침묵 누락해 3% 고정되던 버그 방지 (H-21·H-22). */
  giftDate: string;
  /** @deprecated 도달 불가 — 미사용 (gift §59 한도 미적용). */
  foreignPropertyRatio?: number;
  /** 증여재산가액 (특례 절감액 계산용) */
  giftAmount?: number;
  /**
   * @deprecated Phase A — `priorGiftComputedTax` + `priorGiftAddedTaxBase` + `aggregatedTaxBase` 사용 권장.
   * Legacy: 산출세액 한도 단순 차감. §58 안분 한도식 미적용.
   */
  priorGiftTaxPaid?: number;
  // ===== Phase A: §58 안분 한도식 적용 =====
  /**
   * 가장 최근 합산 회차의 산출세액 ⑦ (= 사례 1·2 PDF 표의 ⑧/⑭).
   * priorAggregation.totalComputedTax 값을 그대로 전달.
   */
  priorGiftComputedTax?: number;
  /**
   * 가장 최근 합산 회차의 합산과세표준 ⑤_prior (§58 한도 분자).
   * priorAggregation.priorAddedTaxBase 값을 그대로 전달.
   */
  priorGiftAddedTaxBase?: number;
  /**
   * 금번 합산과세표준 ⑤ (§58 한도 분모).
   * Phase A: priorGiftComputedTax > 0 일 때만 한도 산식 적용.
   */
  aggregatedTaxBase?: number;
  /**
   * 2001.1.1. 전 증여분의 구 §58② 재산가액 비율 한도용 — 가산한 증여재산가액 합계·10년 합산 증여가액 ③.
   * 둘 다 주고 증여일이 2001.1.1. 전이면 한도 = 산출세액 × 가산 증여재산가액 ÷ 합산 증여가액(giftPriorTaxCreditLimit).
   */
  priorGiftAddedValue?: number;
  aggregatedGiftValue?: number;
  /**
   * 조특법 §71 농지 감면세액 (gift-farmland-reduction-71).
   * §69 신고세액공제 기준(remainingTax)에서 §58·외국납부와 함께 차감 (G-5).
   * 미입력/0 = 농지 감면 없음(기존 동작 불변).
   */
  farmlandReductionAmount?: number;
  /**
   * 구 §41의2② 초과배당 소득세 상당액(이관 항목) — §58·§59 차감 후 잔액 한도로 공제하고 §69 기준에서도 뺀다
   * (§69②2호 「산출세액에서 공제되거나 감면되는 금액」). ③ 판정은 §58 차감 후 세액으로 한다.
   */
  excessDividend?: { items: EstateItem[]; giftDate: string };
}

/**
 * 증여세 세액공제 전체 계산 (적용 순서 강제)
 *
 * 순서: 외국납부 → 신고세액공제 → (조특법 특례 절감액)
 * 단, 조특법 특례 선택 시 computedTax 자체가 특례세액이므로 filingCredit은 특례세액 기준
 */
export function calcGiftTaxCredits(params: GiftTaxCreditParams): TaxCreditResult {
  const {
    creditInput,
    computedTax,
    generationSkipSurcharge,
    giftDate,
    giftAmount = 0,
    priorGiftTaxPaid = 0,
    priorGiftComputedTax = 0,
    priorGiftAddedTaxBase = 0,
    aggregatedTaxBase = 0,
    priorGiftAddedValue,
    aggregatedGiftValue,
    farmlandReductionAmount = 0,
    excessDividend,
  } = params;

  const totalComputedTax = computedTax + generationSkipSurcharge;

  const allBreakdown: CalculationStep[] = [
    {
      label: "증여세 산출세액 (할증 포함)",
      amount: totalComputedTax,
      lawRef: GIFT_LAW.TAX_RATE,
    },
  ];
  const appliedLaws: Set<string> = new Set();

  // 0. §58 ① 기납부세액공제 — Phase A 안분 한도식 우선 적용
  //    한도 = floor(⑦(할증 전) × ⑤_prior / ⑤)  [PDF 사례 1·2 ⑨/⑮]
  //    공제액 = Min(가장 최근 합산 회차 ⑦, 한도)  [⑩/⑯]
  let priorPaidCredit = 0;
  const usePhaseAFormula =
    priorGiftComputedTax > 0 && aggregatedTaxBase > 0 && priorGiftAddedTaxBase > 0;

  if (usePhaseAFormula) {
    // 2001.1.1. 전 증여분은 구 §58② 재산가액 비율(inheritance-gift-credit-value-ratio.ts)
    const { limit: limit58, valueRatio } = giftPriorTaxCreditLimit({
      giftDate,
      computedTax,
      priorAddedTaxBase: priorGiftAddedTaxBase,
      aggregatedTaxBase,
      priorAddedValue: priorGiftAddedValue,
      aggregatedValue: aggregatedGiftValue,
    });
    priorPaidCredit = Math.min(priorGiftComputedTax, limit58);
    const [num58, den58] = valueRatio ? [priorGiftAddedValue ?? 0, aggregatedGiftValue ?? 0] : [priorGiftAddedTaxBase, aggregatedTaxBase];
    allBreakdown.push({
      label: valueRatio
        ? `${GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_PRE2001} 한도 — ⑦ × (가산한 증여재산가액) / (합산 증여재산가액) (2001.1.1. 전 증여분, 분모 구성 확인 필요)`
        : `§58 ① 한도 — ⑦ × ⑤_prior / ⑤`,
      amount: limit58,
      lawRef: valueRatio ? GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_PRE2001 : GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_FORMULA,
      note: `${computedTax.toLocaleString("ko-KR")} × ${num58.toLocaleString("ko-KR")} / ${den58.toLocaleString("ko-KR")}`,
    });
    allBreakdown.push({
      label: `§58 ① 공제액 — 가산 산출세액과 한도 중 작은 금액`,
      amount: -priorPaidCredit,
      lawRef: GIFT_LAW.PRIOR_TAX_CREDIT,
      note: `가산 산출세액 ${priorGiftComputedTax.toLocaleString("ko-KR")}, 한도 ${limit58.toLocaleString("ko-KR")}`,
    });
    appliedLaws.add(GIFT_LAW.PRIOR_TAX_CREDIT);
    appliedLaws.add(valueRatio ? GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_PRE2001 : GIFT_LAW.PRIOR_TAX_CREDIT_LIMIT_FORMULA);
  } else if (priorGiftTaxPaid > 0) {
    // Legacy: priorGiftTaxPaid 매개변수 (deprecated, 단순 산출세액 한도)
    priorPaidCredit = Math.min(priorGiftTaxPaid, totalComputedTax);
    allBreakdown.push({
      label: `기납부세액공제 (${GIFT_LAW.PRIOR_TAX_CREDIT} ①) — 종전 단순 차감`,
      amount: -priorPaidCredit,
      lawRef: GIFT_LAW.PRIOR_TAX_CREDIT,
      note: `과거 납부액 ${priorGiftTaxPaid.toLocaleString("ko-KR")}, 산출세액 한도 적용`,
    });
    appliedLaws.add(GIFT_LAW.PRIOR_TAX_CREDIT);
  }

  // 1. 외국납부세액공제 (§59) — 상증령 §48→§21① 점유비 한도 (H-32).
  //    foreignGiftTaxBase(국외 증여재산 과세표준) 입력 시 한도 = 산출세액 × (국외분 ÷ 전체 과세표준),
  //    미입력 시 overallTaxBase undefined → 산출세액 전액 한도(하위호환·validate가 입력 요구).
  //    한도 기준 = 증여세산출세액(할증 前) — §59 「증여세산출세액에서 공제」·§57 「산출세액에 가산」(§58 ①과 같은 기준).
  //    집행기준 59-0-1. 할증 포함(totalComputedTax)을 넣으면 세대생략 증여에서 한도가 부풀려진다.
  //    분자는 해당 외국의 법령에 따른 증여세 과세표준(상증령 §21① 괄호) — 국내 §53·§54를 다시 빼지 않는다.
  const foreignResult = calcForeignTaxCredit({
    foreignTaxPaid: creditInput.foreignTaxPaid ?? 0,
    computedTax,
    foreignInheritanceTaxBase: creditInput.foreignGiftTaxBase,
    overallTaxBase:
      creditInput.foreignGiftTaxBase !== undefined ? aggregatedTaxBase : undefined,
    mode: "gift",
  });
  //    실제 공제는 공제 순서(별지 제10호 ㊷ 기납부 → ㊸ 외국납부)상 남은 세액 = 산출세액(할증 포함) − §58 공제를 넘지 않는다
  //    (상속 calcInheritanceTaxCredits의 remainingTax 클램핑과 같은 패턴). 국외 과세표준이 국내 과세표준보다 크면
  //    (§53 공제는 국내 분모만 줄인다) 한도가 산출세액을 넘을 수 있다 — 그대로 두면 ㊸가 ㊳보다 크게 찍힌다.
  const foreignRemainingTax = Math.max(0, totalComputedTax - priorPaidCredit);
  const foreignTaxCredit = Math.min(foreignResult.creditAmount, foreignRemainingTax);
  allBreakdown.push(...foreignResult.breakdown);
  if (foreignTaxCredit < foreignResult.creditAmount) {
    allBreakdown.push({
      label: priorPaidCredit > 0
        ? "외국납부세액공제 — 기납부세액공제 뒤 남은 산출세액까지만 공제"
        : "외국납부세액공제 — 산출세액까지만 공제",
      amount: foreignTaxCredit,
      lawRef: TAX_CREDIT.GIFT_FOREIGN,
      note: `한도 계산액 ${foreignResult.creditAmount.toLocaleString("ko-KR")}, 남은 산출세액 ${foreignRemainingTax.toLocaleString("ko-KR")}`,
    });
  }
  if (foreignTaxCredit > 0) appliedLaws.add(TAX_CREDIT.GIFT_FOREIGN);

  // §58 ① 기납부세액과 외국납부세액을 먼저 차감한 후 신고세액공제(3%) 기준 산정.
  // 신고세액공제는 "기납부 및 외국납부 공제 후 남은 세액"의 3%이므로
  // priorPaidCredit를 반드시 remainingTax에서 차감해야 함.
  let remainingTax = Math.max(0, totalComputedTax - priorPaidCredit - foreignTaxCredit);

  // 1.2 구 §41의2② 초과배당 소득세 상당액 공제
  const dividend = excessDividend
    ? resolveExcessDividendIncomeTaxCredit({ ...excessDividend, giftTaxAmount: Math.max(0, totalComputedTax - priorPaidCredit), generationSkipSurcharge })
    : { amount: 0, warning: undefined };
  const dividendIncomeTaxCredit = Math.min(dividend.amount, remainingTax);
  if (dividendIncomeTaxCredit > 0) {
    remainingTax -= dividendIncomeTaxCredit;
    allBreakdown.push({
      label: "초과배당 소득세 상당액 공제",
      amount: -dividendIncomeTaxCredit,
      lawRef: GIFT_LAW.EXCESS_DIVIDEND_OLD_INCOME_TAX_CREDIT,
    });
    appliedLaws.add(GIFT_LAW.EXCESS_DIVIDEND_OLD_INCOME_TAX_CREDIT);
  }

  // 1.5 조특법 §71 농지 감면세액 — §69 기준에서 차감 (G-5). 산식·산출세액 영향 없음(§69 base만 축소).
  if (farmlandReductionAmount > 0) {
    remainingTax = Math.max(0, remainingTax - farmlandReductionAmount);
    allBreakdown.push({
      label: "조특법 §71 농지 감면세액 (§69 신고세액공제 기준 차감)",
      amount: -farmlandReductionAmount,
      lawRef: GIFT_LAW.FARMLAND_REDUCTION,
    });
    appliedLaws.add(GIFT_LAW.FARMLAND_REDUCTION);
  }

  // 2. 조특법 특례 절감액 계산 (선택 시)
  let specialTreatmentCredit = 0;
  if (creditInput.specialTreatment && giftAmount > 0) {
    const specialResult = calcSpecialTaxTreatment({
      type: creditInput.specialTreatment,
      giftAmount,
      normalComputedTax: totalComputedTax,
      startupInvestmentCompleted: creditInput.startupInvestmentCompleted,
      startupNewHiresAtLeast10: creditInput.startupNewHiresAtLeast10,
    });
    specialTreatmentCredit = specialResult.creditAmount;
    allBreakdown.push(...specialResult.breakdown);
    if (specialTreatmentCredit > 0) {
      appliedLaws.add(
        creditInput.specialTreatment === "startup"
          ? TAX_CREDIT.STARTUP_FUND
          : TAX_CREDIT.FAMILY_BUSINESS,
      );
    }
    // 특례 선택 시 remainingTax도 특례 절감 반영
    remainingTax = Math.max(0, remainingTax - specialTreatmentCredit);
  }

  // D5: §30의5 신고세액공제 배제(증여일 시행본 — 2022.12.31.까지 ⑩·2023.1.1.부터 ⑪) — 특례 적용 시 §69 배제.
  // 가업승계는 §30의6 준용 항(증여일 시행본 ③·④·⑤)으로 같은 배제. 항 번호: special-treatment-citation.ts
  // 미적격(투자미완료·10년미만) 폴백 시 specialTreatmentCredit=0 → §69 정상 적용
  const isSpecialTreatmentApplied = specialTreatmentCredit > 0;

  // 3. 신고세액공제 (§69) — 남은 금액의 3% (D5: 특례 적격 시 배제)
  const filingResult = calcFilingCredit({
    isFiledOnTime: creditInput.isFiledOnTime && !isSpecialTreatmentApplied,
    taxBeforeFilingCredit: Math.max(0, remainingTax),
    referenceDate: giftDate,
  });
  const filingCredit = filingResult.creditAmount;
  allBreakdown.push(...filingResult.breakdown);
  // D5: 특례 적격 + 기한 내 신고 시 배제 사유 echo
  if (isSpecialTreatmentApplied && creditInput.isFiledOnTime) {
    const noFilingRef = startupNoFilingCreditCitation(giftDate);
    const viaFamilyBusiness = creditInput.specialTreatment === "family_business"
      ? ` (가업승계는 ${familyBusinessAppliesStartupCitation(giftDate)} 준용)`
      : "";
    allBreakdown.push({
      label: noFilingRef + " 적용 — 신고세액공제 배제",
      amount: 0,
      lawRef: noFilingRef,
      note: `${noFilingRef}${viaFamilyBusiness}: 과세특례를 적용받는 증여에는 ${TAX_CREDIT.FILING_CREDIT} 신고세액공제를 적용하지 아니함`,
    });
  }
  if (filingCredit > 0) appliedLaws.add(TAX_CREDIT.FILING_CREDIT);

  const totalCredit =
    priorPaidCredit + foreignTaxCredit + dividendIncomeTaxCredit + specialTreatmentCredit + filingCredit;

  allBreakdown.push({
    label: "세액공제 합계",
    amount: totalCredit,
  });

  return {
    giftTaxCredit: priorPaidCredit, // §58 기납부세액공제 (상속세 §28과 유사)
    foreignTaxCredit,
    shortTermReinheritCredit: 0, // 증여세: 단기재상속 없음
    filingCredit,
    specialTreatmentCredit,
    ...(dividendIncomeTaxCredit > 0 ? { excessDividendIncomeTaxCredit: dividendIncomeTaxCredit } : {}),
    ...(dividend.warning ? { excessDividendWarning: dividend.warning } : {}),
    totalCredit,
    breakdown: allBreakdown,
    appliedLaws: Array.from(appliedLaws),
    // §69 산식 노출용 echo (UI TaxCreditBreakdownCard 산출근거 펼침)
    filingCreditBase: Math.max(0, remainingTax),
    filingCreditRate: filingResult.appliedRate,
    totalComputedTaxWithSurcharge: totalComputedTax,
    // 🔴 G-07: 결과 화면 「가산세 미포함」 고지 게이트 (표시 전용 echo)
    isFiledOnTime: creditInput.isFiledOnTime,
  };
}
