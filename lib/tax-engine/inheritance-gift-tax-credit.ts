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

import { TAX_CREDIT } from "./legal-codes";
import { INH } from "./legal-codes";
import { isWithin13Cutoff } from "./inheritance-gift-common";
import { startupTaxCreditCitation } from "./special-treatment-citation";
import type {
  CalculationStep,
  InheritanceTaxCreditInput,
  PriorGift,
  TaxCreditResult,
} from "./types/inheritance-gift.types";
import { calcLimitedShortTermReinheritCredit } from "./credits/short-term-reinheritance";
import { calcInheritanceFilingCredit } from "./credits/inheritance-filing-credit";
import { filedPortionOfGifts } from "./credits/inheritance-filing-credit";
import {
  calcForeignTaxCredit,
} from "./credits/foreign-tax-credit";
import { foreignCreditClampReason } from "./credits/foreign-tax-credit";
import {
  calcHeirLimitedGiftCredits,
  type HeirGiftCreditBasis,
} from "./inheritance-gift-credit-heir-limit";
import { isGiftCreditExcludedByEstateThreshold } from "./inheritance-gift-credit-proviso";
import { filterCreditableGifts } from "./inheritance-gift-credit-proviso";
import { isGiftCreditValueRatioEra } from "./inheritance-gift-credit-value-ratio";
import { valueRatioLimit } from "./inheritance-gift-credit-value-ratio";
import { safeMultiplyThenDivide } from "./tax-utils";
import { priorGiftDoneeKey } from "./inheritance-prior-gift-donee-key";

// ============================================================
// 증여세액공제 (§28) — 10년 이내 증여재산 합산 시 중복 세부담 방지
// ============================================================

/**
 * 증여세액공제 계산 (§28 ①)
 * 사전증여 시 납부한 증여세를 상속세에서 공제.
 *
 * 한도: (가산된 증여재산 과세표준 / 상속세 과세표준) × 산출세액  [§28 ② 안분]
 * → 상증법 §28 ②: 분모는 "상속세 과세표준", 분자는 "가산된 증여재산에 대한 과세표준"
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
 * @param taxBase 상속세 과세표준 (§28 ② 안분 분모, 법령 준수)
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

  // §28 ② 안분 한도: (가산된 증여재산에 대한 과세표준 / 상속세 과세표준) × 산출세액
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
        : `${TAX_CREDIT.GIFT_TAX_CREDIT} ② 안분 한도 (산출세액(세대생략 할증 제외)에 상속세 과세표준 중 증여세 과세표준이 차지하는 비율을 곱한 금액)`,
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
  /** 상속세 과세가액 (§28 ② 안분 한도 fallback용) */
  taxableEstateValue: number;
  /**
   * 상속세 과세표준 (§28 ② 안분 한도 분모 — 법령 §28 기준).
   * 제공 시 과세표준을 분모로 사용. 미제공 시 taxableEstateValue(과세가액) fallback.
   */
  taxBase?: number;
  /**
   * 상속개시일 (ISO date) — §28 ① 증여세액공제에서
   * §13 합산 기간(상속인 10년, 비상속인 5년) 외 사전증여를 제외하기 위해 필요
   */
  deathDate?: string;
  /**
   * 영리법인 면제세액 (§3의2①). §69①2호 "산출세액에서 공제·감면되는 금액"에 해당 →
   * 신고세액공제 기준세액에서 차감. 배부 발동 시(Path A)는 inheritance-tax.ts STEP 13.5가
   * 배부표 합으로 덮어쓰므로 본 값은 배부 미발동(Path B) fallback 정합용.
   * 기본 0 (영리법인 사전증여 없음).
   */
  corporateExemptionAmount?: number;
  /**
   * corporateExemptionAmount 중 영리법인 사전증여분 §28 증여세액공제 — 특례·§29·§30 상한에서 먼저 뺀다. 기본 0.
   * §29·§30 상한에서는 나머지 면제분(유증 면제·사전증여분 공제 초과액)도 뺀다(Q-8).
   */
  corporatePriorGiftCredit?: number;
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

/** §29·§30 한도에서 영리법인 면제를 빼서 공제가 줄었을 때의 안내 (Q-8, 사용자 결정 2026-12-29) */
export const CORPORATE_EXEMPTION_CREDIT_LIMIT_NOTICE =
  "영리법인 면제세액을 외국납부·단기재상속세액공제의 한도에서 뺐습니다" +
  "(한도 = 산출세액(세대생략 할증 제외) − 증여세액공제 − 영리법인 공제·면제. 단기재상속은 여기서 외국납부세액공제도 뺍니다). " +
  "법령 문언은 이 한도에서 영리법인 면제를 뺀다고 말하지 않고, 면제와 세액공제의 순서를 직접 정한 규정·해석례는 찾지 못해 확인 필요입니다.";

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
    corporatePriorGiftCredit = 0,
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
      lawRef: generationSkipSurcharge > 0 ? `${INH.TAX_RATE} · ${INH.GENERATION_SKIP}` : INH.TAX_RATE,
    },
  ];
  const appliedLaws: Set<string> = new Set();

  // 1. 증여세액공제 (§28) + 조특법 §30의5⑩ 특례 직접 공제
  // §28①: "제13조에 따라 상속재산에 가산한 증여재산에 대한 증여세액" — §13 기준이 단일 진실.
  // isWithin13Cutoff(inheritance-gift-common.ts)를 재사용하여 §13 합산 집합 == §28 eligible 집합
  // 보장. 일(日) 단위 비교: boundary = subYears(deathDate, limitYears), 경계일 포함.
  //
  // 조특법 §30의5⑩·§30의6⑤: 창업자금·가업승계 특례 prior는 §28② 안분 한도 배제 → 남은 산출세액까지 직접 공제.
  // 적용 순서: 일반 §28① 공제(normalPriorGifts) 선행 → 특례 §30의5⑩ 공제(specialPriorGifts) 후행.
  const allPriorGifts = creditInput.priorGifts ?? [];
  const eligiblePriorGifts = deathDate
    ? allPriorGifts.filter((gift) => isWithin13Cutoff(gift, deathDate))
    : allPriorGifts;

  // 일반 prior: §28② 안분 한도 적용. 영리법인 행은 STEP 10(computeCorporateExemptionStep — 법인별 Min, P-5)이 따로 공제하므로
  //   뺀다 — 넣으면 그 과세표준이 비상속인 한도 분자에 한 번 더 쓰여 공제가 과다했다(2026-12-17 실측: 영리법인 7억(증여세 2.5억)
  //   + 며느리 1억(6천만) → 공제 합 299,928,443 > 합산 한도 270,776,386). 영리법인 행의 giftTaxPaid는 0이다(prior-gift-corporate-rule).
  const normalPriorGifts = eligiblePriorGifts.filter(
    (g) => g.specialTreatmentType === undefined && g.beneficiaryType !== "corporate",
  );
  // 특례 prior: §30의5⑩ 직접 공제 대상 (창업자금·가업승계)
  const specialPriorGifts = eligiblePriorGifts.filter(
    (g) => g.specialTreatmentType !== undefined,
  );

  const { creditAmount: giftCreditBeforeTaxCap, breakdown: giftBreakdown } =
    calcGiftTaxCredit(
      normalPriorGifts,
      // §28② 전단 「상속세산출세액」= §26 정의어(§27 할증 제외 — §69①은 할증을 괄호로 따로 넣는다, 교재 1866). 대법원
      //   2016두54275(공제 대상 증여세액에 §57 할증 포함)는 대습상속 한정 목적론 예외라 이 한도에 미치지 않는다. 후단은 heirGiftCreditBasis.
      computedTax,
      taxBase ?? 0,          // §28 ② 분모: 과세표준 우선
      taxableEstateValue,    // 과세표준 0이면 과세가액 fallback
      heirGiftCreditBasis,   // §28② 후단 상속인별 한도 (배부 후 재계산)
      deathDate,             // §28① 단서 후단 연혁(2016.1.1. 이후 개시분)
    );
  allBreakdown.push(...giftBreakdown);
  // §28① 「상속세산출세액에서 공제한다」 — 산출세액(할증 포함)을 넘는 금액은 공제하지 않는다. 감정평가수수료 등으로
  //   증여 과세표준이 상속세 과세표준보다 크면 비율 한도가 산출세액을 넘고, 넘친 만큼이 뒤 공제를 음수로 만들었다.
  const giftTaxCredit = Math.min(giftCreditBeforeTaxCap, totalComputedTax);
  if (giftTaxCredit > 0) appliedLaws.add(TAX_CREDIT.GIFT_TAX_CREDIT);
  if (giftTaxCredit < giftCreditBeforeTaxCap) {
    allBreakdown.push({
      label: `${TAX_CREDIT.GIFT_TAX_CREDIT} ① 증여세액공제는 산출세액까지만`,
      amount: giftTaxCredit,
      lawRef: TAX_CREDIT.GIFT_TAX_CREDIT,
    });
  }

  // 조특법 §30의5⑩ 직접 공제: specialTreatmentType prior의 giftTaxPaid 합계
  // 한도: max(0, 산출세액(세대생략 할증 제외) − 일반 §28 공제분 − 영리법인 사전증여분 §28 공제) — 초과환급 불가.
  //   서일46014-10996: §28~§30 공제 합계가 상속세 산출세액을 넘으면 넘는 부분은 없는 것으로 한다. 이 회신은 할증이 산출세액에 드는지는
  //   말하지 않는다. 할증 제외는 §26 정의어 「상속세산출세액」과 할증을 괄호로 따로 넣는 §69①의 대비에 따른 해석이다
  //   (§30③과 같은 기준으로 통일 — 사용자 결정 2026-12-28 Q-2). 할증·특례 증여세를 직접 다룬 해석례는 찾지 못했다(확인 필요).
  const taxCreditCap = Math.max(0, computedTax - giftTaxCredit - corporatePriorGiftCredit);
  // §29·§30은 영리법인 면제분(유증 면제·사전증여분 공제 초과액)도 뺀 나머지까지 (사용자 결정 2026-12-29 Q-8).
  //   §29·§30③ 문언은 영리법인 면제를 말하지 않고, 면제와 공제의 순서를 직접 정한 규정·해석례는 찾지 못했다(확인 필요).
  const corporateExemptedTax = Math.max(0, corporateExemptionAmount - corporatePriorGiftCredit);
  // §30의5⑩(§30의6⑤ 준용)은 §28②만 배제 → §28① 단서(제척기간 만료·과세가액 5억 이하)는 특례에도 적용
  const specialExcluded = isGiftCreditExcludedByEstateThreshold(taxableEstateValue, deathDate);
  const specialTaxPaidTotal = specialExcluded ? 0 : filterCreditableGifts(specialPriorGifts).reduce(
    (s, g) => s + (g.giftTaxPaid ?? 0),
    0,
  );
  const specialTreatmentCredit = Math.min(specialTaxPaidTotal, taxCreditCap);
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
  // 실제 공제는 §28(영리법인분 포함)·특례·영리법인 면제(Q-8)를 뺀 산출세액(할증 제외)까지 — 할증에서는 빼지 않는다(§30과 같은 기준).
  // 비거주자의 상속에는 §29가 없다. ⑧·⑫가 입력을 막고(foreignTaxResidencyIssue), 여기서도 0으로 둔다.
  const foreignResult = calcForeignTaxCredit({
    foreignTaxPaid: decedentType === "non_resident" ? 0 : creditInput.foreignTaxPaid ?? 0,
    computedTax,
    foreignInheritanceTaxBase: creditInput.foreignInheritanceTaxBase,
    overallTaxBase: taxBase ?? 0,
    mode: "inheritance",
  });
  const foreignCapBeforeExemption = taxCreditCap - specialTreatmentCredit;
  const foreignCap = Math.max(0, foreignCapBeforeExemption - corporateExemptedTax);
  const foreignTaxCredit = Math.min(foreignResult.creditAmount, foreignCap);
  allBreakdown.push(...foreignResult.breakdown);
  if (foreignTaxCredit < foreignResult.creditAmount) {
    allBreakdown.push({
      label: `외국납부세액공제 — ${foreignCreditClampReason({
        giftTaxCredit,
        specialTreatmentCredit,
        corporatePriorGiftCredit,
        corporateExemptedTax,
        surcharge: generationSkipSurcharge > 0 ? "excluded" : "none",
      })}`,
      amount: foreignTaxCredit,
      lawRef: TAX_CREDIT.INH_FOREIGN,
      note: `한도와 외국세액 중 작은 금액 ${foreignResult.creditAmount.toLocaleString("ko-KR")}, 남은 산출세액 ${foreignCap.toLocaleString("ko-KR")}`,
    });
  }
  if (foreignTaxCredit > 0) appliedLaws.add(TAX_CREDIT.INH_FOREIGN);

  // §29 산식 표시용 echo — 잔액 클램핑 후 최종 공제액으로 조립 (P1·P3)
  const foreignCreditDetail = foreignResult.detail
    ? { ...foreignResult.detail, creditAmount: foreignTaxCredit }
    : undefined;

  remainingTax -= foreignTaxCredit;

  // 3. 단기재상속세액공제 (§30) — 상한 = max(0, §26 산출세액 − §28·특례 − §29)(§30③, 할증 제외 · 2003~2019 개시분도 같음).
  //   영리법인 사전증여분도 §28 공제라 상한에서 빼고, 영리법인 면제분도 뺀다(Q-8). remainingTax(할증 포함 잔액)도 넘지 않는다. band·재산별 계산·사유 echo는 calcLimitedShortTermReinheritCredit.
  const shortTerm = calcLimitedShortTermReinheritCredit({
    creditInput,
    deathDate,
    computedTax,
    giftTaxCredit: giftTaxCredit + specialTreatmentCredit,
    foreignTaxCredit,
    remainingTax,
    corporatePriorGiftCredit,
    corporateExemptedTax,
  });
  const shortTermReinheritCredit = shortTerm.credit;
  const shortTermReinheritDetail = shortTerm.detail;
  allBreakdown.push(...shortTerm.breakdown);
  for (const law of shortTerm.appliedLaws) appliedLaws.add(law);
  remainingTax -= shortTermReinheritCredit;
  const creditCutByCap = foreignResult.creditAmount - foreignTaxCredit + shortTerm.cutByCap;
  // 면제를 빼지 않았다면 더 공제했을 때만 — 결과 안내·§29 사유에 쓴다
  const cutByExemption =
    foreignTaxCredit < Math.min(foreignResult.creditAmount, foreignCapBeforeExemption) || shortTerm.cutByExemption;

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
    taxCreditCap,
    ...(creditCutByCap > 0 ? { creditCutByCap } : {}),
    ...(cutByExemption ? { creditLimitCorporateExemption: corporateExemptedTax } : {}),
    totalCredit,
    breakdown: allBreakdown,
    appliedLaws: Array.from(appliedLaws),
    // §69 산식 노출용 echo (UI TaxCreditBreakdownCard 산출근거 펼침) — PR1
    // §28·§29·§30 + 영리법인 면제(§3의2①) 차감 후·§69 적용 전 값(calcFilingCredit의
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

// 증여세 세액공제 통합 — gift-tax-credits.ts로 분리(파일 크기 정책, 2026-12-25). 기존 import 경로 보존
export { calcGiftTaxCredits } from "./gift-tax-credits";
export type { GiftTaxCreditParams } from "./gift-tax-credits";
