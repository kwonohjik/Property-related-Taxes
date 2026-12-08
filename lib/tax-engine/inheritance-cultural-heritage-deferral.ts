/**
 * 상속세 §74 지정문화유산 등에 대한 징수유예 — 순수 함수 서브엔진.
 *
 * 법령: 상증법 §74① (대상 4개호) · 상증령 §76① (징수유예액 계산).
 * 산정 방식 = **평균 비례 방식**(조세심판원 940708·예규 재산46014-339·재삼46014-1158):
 *   징수유예세액 = 상속세산출세액 × [ §74①각호 재산가액 ÷ 상속재산(§13 가산증여 포함) ]
 *   - 분모는 §13 사전증여 포함, §15 추정상속재산 제외(시행령 §76① 문언).
 *   - 차액 방식(문화재 포함/제외 산출세액 차감)은 명시적으로 배척 → 비례 곱셈만.
 *   - finalTax(결정세액)에서는 빼지 않는다 — 별지9호 ㉗ 표시 + ㊲(납부세액)에서만 차감.
 *     단 §69①1호에 따라 신고세액공제 기준에서는 뺀다(calcInheritanceTaxCredits culturalHeritageDeferredTax).
 *   - 2022.12.31. 이전 상속개시분의 3호·4호 항목은 구 §12 2호 비과세라 여기서 빼고
 *     (inheritance-legacy-cultural-nontaxable.ts) 분모(상속재산)에는 그대로 둔다 — 다른 비과세 재산과 같은 처리다.
 *     분모에 비과세·과세가액 불산입 재산을 넣을지는 §76① 분모 해석례(서일46014-10683 — 과세가액 상당액) 별건과
 *     함께 정한다(확인 필요). 같은 상속에 1호·2호 징수유예 자산이 함께 있으면 그 결정에 따라 징수유예액이 달라진다.
 *
 * 사후관리(§74② 유상양도 즉시징수)·담보 입력(§74④⑤)은 본 PR 범위 외(안내 warning만).
 */

import { calculateProration } from "./tax-utils";
import { INH } from "./legal-codes";
import { isLegacyNonTaxableCulturalHeritage } from "./inheritance-legacy-cultural-nontaxable";
import type {
  CalculationStep,
  CulturalHeritageDeferralDetail,
  EstateItem,
} from "./types/inheritance-gift.types";

type HeritageType = NonNullable<EstateItem["culturalHeritageType"]>;

/** §74⑤ 담보 면제 가능 호 (3호 국가지정·4호 천연기념물) */
const COLLATERAL_EXEMPTIBLE: ReadonlySet<HeritageType> = new Set<HeritageType>([
  "designated",
  "natural_monument",
]);

/**
 * 징수유예 차감 후 납부할세액 — 0 하한 (별지9호 ㊶ b41 정합).
 * 징수유예(§76① 산출세액 기준)가 결정세액(finalTax, 세액공제 반영) 초과 시 음수 방지.
 * §69 기준에서는 징수유예를 빼므로 신고세액공제 때문에 넘치지는 않지만, §28 등 다른 공제가 크면
 * deferred > finalTax가 될 수 있다.
 */
export function netTaxAfterCulturalDeferral(
  finalTax: number,
  deferredTax: number | undefined | null,
): number {
  return Math.max(0, finalTax - (deferredTax ?? 0));
}

export interface CulturalHeritageDeferralParams {
  estateItems: EstateItem[];
  /** 자산 평가액 Map (키 = estateItemId = EstateItem.id) */
  valuatedAmountById: Map<string, number>;
  /** §26 산출세액 (§27 할증 전) */
  computedTax: number;
  /** 비과세·§14 차감 전 평가액 합 */
  grossEstateValue: number;
  /** §13 사전증여 합 */
  priorGiftAggregated: number;
  /** 상속개시일 — 2023.1.1. 전이면 3호·4호 항목은 구 §12 2호 비과세라 징수유예 대상에서 뺀다. 미전달 시 게이트 없음 */
  deathDate?: string;
}

export interface CulturalHeritageDeferralResult {
  deferredTax: number;
  detail: CulturalHeritageDeferralDetail | null;
  breakdown: CalculationStep[];
  lawApplied: boolean;
}

/**
 * §74 징수유예세액 산정 (상증령 §76① 비례 방식).
 */
export function calcCulturalHeritageDeferral(
  params: CulturalHeritageDeferralParams,
): CulturalHeritageDeferralResult {
  const {
    estateItems,
    valuatedAmountById,
    computedTax,
    grossEstateValue,
    priorGiftAggregated,
    deathDate,
  } = params;

  const culturalItems = estateItems.filter(
    (i) => i.culturalHeritageType != null && !isLegacyNonTaxableCulturalHeritage(i, deathDate),
  );
  if (culturalItems.length === 0) {
    return { deferredTax: 0, detail: null, breakdown: [], lawApplied: false };
  }

  const items = culturalItems.map((item) => {
    const heritageType = item.culturalHeritageType as HeritageType;
    return {
      estateItemId: item.id,
      itemName: item.name,
      heritageType,
      valuatedAmount: valuatedAmountById.get(item.id) ?? 0,
      collateralExemptible: COLLATERAL_EXEMPTIBLE.has(heritageType),
    };
  });

  // §76① 분자 = §74①각호 재산 평가액 합 (호 무관 합산)
  const qualifyingAssetValue = items.reduce((sum, it) => sum + it.valuatedAmount, 0);
  // §76① 분모 = 상속재산 + §13 가산증여 (§15 추정상속재산 제외)
  const totalEstateWithPriorGifts = grossEstateValue + priorGiftAggregated;

  // 산출세액 × (분자 ÷ 분모). calculateProration = div0 방어 + 비율 1.0 상한(100% 정확) + floor + BigInt.
  const deferredTax = calculateProration(
    computedTax,
    qualifyingAssetValue,
    totalEstateWithPriorGifts,
  );

  const deferralRatio =
    totalEstateWithPriorGifts > 0
      ? qualifyingAssetValue / totalEstateWithPriorGifts
      : 0;
  const hasCollateralExemption =
    items.length > 0 && items.every((it) => it.collateralExemptible);

  const warnings: string[] = [];
  if (deferredTax > 0) {
    warnings.push(
      "징수유예 재산을 유상양도하거나 인출하는 경우 즉시 징수됩니다 (상증법 §74②).",
    );
    if (!hasCollateralExemption) {
      warnings.push(
        "유예할 상속세액에 상당하는 담보를 제공해야 합니다 (상증법 §74④).",
      );
    }
  }

  const detail: CulturalHeritageDeferralDetail = {
    qualifyingAssetValue,
    totalEstateWithPriorGifts,
    deferralRatio,
    computedTaxBase: computedTax,
    items,
    hasCollateralExemption,
    warnings,
  };

  const breakdown: CalculationStep[] =
    deferredTax > 0
      ? [
          {
            label: "문화유산 등 징수유예세액 (§74)",
            amount: -deferredTax,
            lawRef: INH.CULTURAL_HERITAGE_DEFERRAL_CALC,
            note: `산출세액 ${computedTax.toLocaleString("ko-KR")} × (${qualifyingAssetValue.toLocaleString("ko-KR")} ÷ ${totalEstateWithPriorGifts.toLocaleString("ko-KR")})`,
          },
        ]
      : [];

  return { deferredTax, detail, breakdown, lawApplied: deferredTax > 0 };
}
