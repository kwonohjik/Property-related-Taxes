/**
 * 상속세 §74 지정문화유산 등에 대한 징수유예 — 순수 함수 서브엔진.
 *
 * 법령: 상증법 §74① (대상 4개호) · 상증령 §76① (징수유예액 계산).
 * 산정 방식 = **평균 비례 방식**(조세심판원 940708·예규 재산46014-339·재삼46014-1158):
 *   징수유예세액 = 기본 몫 + Σ 세대생략 할증 중 문화유산 몫
 *   - 기본 몫 = 상속세산출세액(§26) × [ §74①각호 재산가액 / 상속재산 ]
 *   - 분모 「상속재산」 = **상속세 과세가액 상당액**(taxableEstateValue — §15 추정 포함, 비과세·불산입 제외,
 *     §14 차감 후, §13 가산증여 포함). 국세청 서일46014-10683(2003.5.28.) 「…같은법시행령 제76조…의 규정을 적용할 때,
 *     상속재산은 상속세 과세가액 상당액을 말하는 것입니다.」 · 서면인터넷방문상담4팀-1746(2004.10.28.) 「이 경우
 *     상속재산은 상속세과세가액 상당액을 말하는 것입니다.」(질의: 추정·간주·비과세·불산입 재산 포함 여부).
 *     §76① 문언은 2004 시행본과 현행이 표현만 다르다(분모 구조 같음).
 *   - 할증 몫: 서면4팀-1746 「…제27조의 규정에 의하여 할증과세된 상속세액 중 문화재자료 등에 대하여 할증과세된
 *     상속세액 상당액은 …징수유예되는 상속세액에 포함되는 것입니다.」 산식은 해석례에 없어 설계 선택(확인 필요):
 *     그 상속인 §27 할증액 × 그 상속인이 받은 문화유산 가액 / 그 상속인 §27 분자 (calculateProration — 할증액 상한).
 *     옛 전역 세대생략 입력(prorationActive=false)은 누가 문화유산을 받았는지 알 수 없어 할증 몫 0 + 확인 필요 고지
 *     (자동 안분 fallback 금지).
 *   - 분자는 문화유산 평가액 그대로다. 관련 채무를 빼는지는 해석례가 없다 — 분자가 분모를 넘어 비율 상한 1.0에 걸리고
 *     §14 공과금·채무가 있으면 결과에 확인 필요를 고지한다(사용자 결정 2026-12-09). 공과금·채무가 0이면 분자에서 뺄 채무가
 *     없어 순액·총액 어느 쪽이든 비율이 1.0이므로 고지하지 않는다(장례비·비과세 때문에 상한에 걸린 경우).
 *   - 차액 방식(문화재 포함/제외 산출세액 차감)은 명시적으로 배척 → 비례 곱셈만.
 *   - finalTax(결정세액)에서는 빼지 않는다 — 별지9호 ㉗ 표시 + ㊲(납부세액)에서만 차감.
 *     단 §69①1호에 따라 신고세액공제 기준에서는 뺀다(calcInheritanceTaxCredits culturalHeritageDeferredTax).
 *   - 2022.12.31. 이전 상속개시분의 3호·4호 항목은 구 §12 2호 비과세라 분자에서 빼고
 *     (inheritance-legacy-cultural-nontaxable.ts) 분모(과세가액)에서도 이미 빠져 있다.
 *
 * 과세가액에서 뺀 출연(§16①·§17①)과 겹치는 금액 중 입력만으로 확정되는 하한은 분자(할증 몫 포함)에서 빼고, 나머지
 * 가능성은 알리기만 한다(사용자 결정 — inheritance-cultural-deferral-contribution.ts).
 *
 * 영리법인이 받은 문화유산은 분자에서 뺀다(사용자 결정 2026-12-26 — 별지9호 리뷰 Q-10). 영리법인은 상속세 납부의무가 없고
 * (§3의2①) 그 몫의 상속세는 면제되므로 유예할 그 법인의 상속세가 없다. 배부표의 징수유예 몫에서도 뺀다.
 *
 * 사후관리(§74② 유상양도 즉시징수)·담보 입력(§74④⑤)은 본 PR 범위 외(안내 warning만).
 */

import { calculateProration } from "./tax-utils";
import { EXEMPTION, INH } from "./legal-codes";
import { isLegacyNonTaxableCulturalHeritage } from "./inheritance-legacy-cultural-nontaxable";
import { calcCulturalContributionOverlap } from "./inheritance-cultural-deferral-contribution";
import { isForProfitCorporate } from "./inheritance-gift-common";
import type { ExemptionCheckedItem, ExemptionItemResult } from "./types/inheritance-exemption.types";
import type {
  CalculationStep,
  CulturalHeritageDeferralDetail,
  EstateItem,
  Heir,
  InheritanceGenerationSkipDetail,
  InheritanceTaxResult,
  PresumedInheritanceItem,
} from "./types/inheritance-gift.types";

type HeritageType = NonNullable<EstateItem["culturalHeritageType"]>;

/** §74⑤ 담보 면제 가능 호 (3호 국가지정·4호 천연기념물) */
const COLLATERAL_EXEMPTIBLE: ReadonlySet<HeritageType> = new Set<HeritageType>([
  "designated",
  "natural_monument",
]);

/** 분자 > 분모(비율 상한 1.0) 고지 — 사용자 결정 2026-12-09 문구 */
export const CULTURAL_DEFERRAL_RATIO_CAP_NOTICE =
  "문화유산 등 재산가액이 상속세 과세가액보다 커서 비율을 100%로 계산했습니다. 분자(문화유산 가액)에서 관련 채무를 빼는지 해석례 없음 — 확인 필요";
/** 옛 전역 세대생략 입력 — 할증 몫 귀속 불가 고지 */
export const CULTURAL_DEFERRAL_LEGACY_SURCHARGE_NOTICE =
  "세대생략 상속인이 받은 문화유산의 할증 몫은 반영하지 못했습니다 — 확인 필요(상속인별 세대생략 표시로 다시 입력)";

/** 과세가액에서 뺀 출연 재산과 확정되지 않는 겹침이 남을 수 있음 */
export const CULTURAL_DEFERRAL_CONTRIBUTION_OVERLAP_NOTICE = `과세가액에서 뺀 출연 재산에 문화유산 등이 더 들어 있으면 그 몫은 유예할 상속세액이 없습니다. 입력으로 확정되지 않는 금액은 빼지 않았으니 확인하세요(${EXEMPTION.INH_PUBLIC_CONTRIBUTION}·${INH.CULTURAL_HERITAGE_DEFERRAL}①).`;

/** 확정 겹침 금액을 뺐다는 설명 — 별지9호 ㉗ 「신고서 항목 주석」 */
export function culturalContributionDeductionNote(amount: number): string {
  return `과세가액에서 뺀 출연 재산과 겹치는 문화유산 등 ${amount.toLocaleString("ko-KR")}원은 징수유예 대상에서 뺐습니다(${EXEMPTION.INH_PUBLIC_CONTRIBUTION}·${EXEMPTION.PUBLIC_TRUST}·${INH.CULTURAL_HERITAGE_DEFERRAL}①).`;
}

/** 영리법인이 받은 문화유산을 뺐다는 설명 — 징수유예 카드·PDF·별지9호 ㉗ 「신고서 항목 주석」 */
export function culturalCorporateExclusionNote(amount: number): string {
  return `영리법인이 받은 문화유산 등 ${amount.toLocaleString("ko-KR")}원은 징수유예 대상에서 뺐습니다 — 영리법인은 상속세 납부의무가 없습니다(${INH.TAXPAYER_SHARE}·${INH.CULTURAL_HERITAGE_DEFERRAL}①).`;
}

/** 징수유예 카드·PDF 고지를 그릴 결과인가 — 유예세액이 있거나 출연 겹침·영리법인 몫을 뺐다(유예 0 포함) */
export function hasCulturalDeferralContent(
  result: Pick<InheritanceTaxResult, "culturalHeritageDeferredTax" | "culturalHeritageDeferralDetail">,
): boolean {
  return (
    (result.culturalHeritageDeferredTax ?? 0) > 0 ||
    (result.culturalHeritageDeferralDetail?.contributionDeductedValue ?? 0) > 0 ||
    (result.culturalHeritageDeferralDetail?.corporateExcludedValue ?? 0) > 0
  );
}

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
  /** §26 산출세액 (§27 할증 전) — 기본 몫의 기준 */
  computedTax: number;
  /** §76① 분모 = 상속세 과세가액 상당액 (inheritance-tax-estate-steps taxableEstateValue) */
  taxableEstateValue: number;
  /** §14 공과금·채무(장례비 제외 — estate-steps nonFuneralDebts). 0이면 상한 고지를 내지 않는다. 미전달 시 고지(채무 미상) */
  debtDeduction?: number;
  /** 상속개시일 — 2023.1.1. 전이면 3호·4호 항목은 구 §12 2호 비과세라 징수유예 대상에서 뺀다. 미전달 시 게이트 없음 */
  deathDate?: string;
  /** 상속인 — 문화유산 수령액(협의분할, 미입력은 법정상속분)을 §27 분자와 같은 헬퍼로 집계 */
  heirs?: Heir[];
  /** §27 할증 결과 — prorationActive=true(상속인별)일 때만 할증 몫을 더한다 */
  generationSkipDetail?: InheritanceGenerationSkipDetail | null;
  /** 비과세·과세가액 불산입 입력과 평가 결과 — 출연 재산과의 겹침 */
  exemptionItems?: ExemptionCheckedItem[];
  exemptionResults?: ExemptionItemResult[];
  /** §15 추정상속재산과 가산액 — 「문화유산 아닌 재산」에 넣는다 */
  presumedItems?: PresumedInheritanceItem[];
  presumedAddedById?: Map<string, number>;
}

export interface CulturalHeritageDeferralResult {
  deferredTax: number;
  detail: CulturalHeritageDeferralDetail | null;
  breakdown: CalculationStep[];
  lawApplied: boolean;
  /** 상속인별로 분자에서 뺀 금액(출연 겹침 · 영리법인 몫) — 배부표의 징수유예 몫에서도 뺀다 */
  deductedByHeir?: Map<string, number>;
}

/**
 * §74 징수유예세액 산정 (상증령 §76① 비례 방식 + 서면4팀-1746 할증 몫).
 */
export function calcCulturalHeritageDeferral(
  params: CulturalHeritageDeferralParams,
): CulturalHeritageDeferralResult {
  const {
    estateItems,
    valuatedAmountById,
    computedTax,
    taxableEstateValue,
    debtDeduction,
    deathDate,
    heirs,
    generationSkipDetail,
    exemptionItems,
    exemptionResults,
    presumedItems,
    presumedAddedById,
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

  // §76① 분자 = §74①각호 재산 평가액 합 (호 무관 합산) − 과세가액에서 뺀 출연 재산과의 확정 겹침
  const overlap = calcCulturalContributionOverlap({
    estateItems,
    culturalItems,
    valuatedAmountById,
    deathDate,
    exemptionItems,
    exemptionResults,
    heirs,
    presumedItems,
    presumedAddedById,
  });
  const grossValue = items.reduce((sum, it) => sum + it.valuatedAmount, 0);
  // 영리법인이 받은 몫(출연 겹침을 뺀 뒤)
  const deductedByHeir = new Map(overlap.deductedByHeir);
  let corporateExcluded = 0;
  for (const h of heirs ?? []) {
    if (!isForProfitCorporate(h)) continue;
    const already = deductedByHeir.get(h.id) ?? 0;
    const value = Math.min(
      Math.max(0, (overlap.culturalByHeir.get(h.id) ?? 0) - already),
      grossValue - overlap.deducted - corporateExcluded,
    );
    if (value <= 0) continue;
    corporateExcluded += value;
    deductedByHeir.set(h.id, already + value);
  }
  const qualifyingAssetValue = grossValue - overlap.deducted - corporateExcluded;

  // 기본 몫 = 산출세액 × (분자 / 과세가액). calculateProration = div0 방어 + 비율 1.0 상한 + floor + BigInt.
  const baseDeferredTax = calculateProration(computedTax, qualifyingAssetValue, taxableEstateValue);
  const ratioCapped = taxableEstateValue > 0 && qualifyingAssetValue > taxableEstateValue;

  // 할증 몫 — 상속인별 §27 경로만. 그 상속인 할증 × 그 상속인 문화유산 수령액 / 그 상속인 §27 분자
  const surchargeShares: NonNullable<CulturalHeritageDeferralDetail["surchargeShares"]> = [];
  const notices: string[] = [];
  if (generationSkipDetail?.prorationActive === true && heirs && heirs.length > 0) {
    for (const row of generationSkipDetail.rows) {
      // 출연 겹침 반영 — 본인 확정분을 빼고, 남은 분자를 넘지 않게
      const culturalValue = Math.min(
        (overlap.culturalByHeir.get(row.heirId) ?? 0) - (overlap.deductedByHeir.get(row.heirId) ?? 0),
        qualifyingAssetValue,
      );
      if (row.surcharge <= 0 || culturalValue <= 0) continue;
      const share = calculateProration(row.surcharge, culturalValue, row.numerator);
      if (share <= 0) continue;
      surchargeShares.push({
        heirId: row.heirId,
        heirName: row.heirName,
        culturalValue,
        numerator: row.numerator,
        surcharge: row.surcharge,
        share,
      });
    }
  } else if (generationSkipDetail?.prorationActive === false && generationSkipDetail.total > 0) {
    notices.push(CULTURAL_DEFERRAL_LEGACY_SURCHARGE_NOTICE);
  }
  const surchargeShareTotal = surchargeShares.reduce((s, r) => s + r.share, 0);
  const deferredTax = baseDeferredTax + surchargeShareTotal;
  const hasDebt = debtDeduction === undefined || debtDeduction > 0;
  if (ratioCapped && hasDebt && deferredTax > 0) notices.push(CULTURAL_DEFERRAL_RATIO_CAP_NOTICE);
  if (deferredTax > 0 && overlap.mayRemain) {
    notices.push(CULTURAL_DEFERRAL_CONTRIBUTION_OVERLAP_NOTICE);
  }

  const deferralRatio = taxableEstateValue > 0 ? qualifyingAssetValue / taxableEstateValue : 0;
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
    ...(overlap.deducted > 0 ? { contributionDeductedValue: overlap.deducted } : {}),
    ...(corporateExcluded > 0 ? { corporateExcludedValue: corporateExcluded } : {}),
    denominatorTaxableValue: taxableEstateValue,
    baseDeferredTax,
    ...(surchargeShares.length > 0 ? { surchargeShares } : {}),
    ...(notices.length > 0 ? { notices } : {}),
    deferralRatio,
    computedTaxBase: computedTax,
    items,
    hasCollateralExemption,
    warnings,
  };

  const fmt = (n: number) => n.toLocaleString("ko-KR");
  const surchargeNote = surchargeShares
    .map(
      (r) =>
        `${r.heirName ?? r.heirId} 할증 ${fmt(r.surcharge)} × (문화유산 ${fmt(r.culturalValue)}을 할증 대상 재산(맡은 공과금·장례비·채무를 뺀 금액) ${fmt(r.numerator)}으로 나눈 비율` +
        `${r.culturalValue > r.numerator ? " — 비율은 1로 봅니다" : ""}) = ${fmt(r.share)}`,
    )
    .join("; ");
  const applied = deferredTax > 0 || overlap.deducted > 0 || corporateExcluded > 0;
  const excludedParts = [
    overlap.deducted > 0 ? `과세가액에서 뺀 출연 재산과 겹치는 ${fmt(overlap.deducted)}` : "",
    corporateExcluded > 0 ? `영리법인이 받은 ${fmt(corporateExcluded)}` : "",
  ].filter(Boolean);
  const numeratorNote =
    excludedParts.length > 0
      ? `(문화유산 ${fmt(grossValue)} − ${excludedParts.join(" − ")})`
      : `문화유산 ${fmt(qualifyingAssetValue)}`;
  const breakdown: CalculationStep[] =
    applied
      ? [
          {
            label: "문화유산 등 징수유예세액 (§74)",
            amount: deferredTax > 0 ? -deferredTax : 0,
            lawRef: INH.CULTURAL_HERITAGE_DEFERRAL_CALC,
            note:
              `산출세액 ${fmt(computedTax)} × (${numeratorNote}을 상속세 과세가액 ${fmt(taxableEstateValue)}으로 나눈 비율) = ${fmt(baseDeferredTax)}` +
              (surchargeNote ? `; 세대생략 할증 중 문화유산 몫(${INH.GENERATION_SKIP}): ${surchargeNote}` : ""),
          },
        ]
      : [];

  return { deferredTax, detail, breakdown, lawApplied: applied, deductedByHeir };
}
