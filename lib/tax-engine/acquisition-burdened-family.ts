/**
 * 배우자·직계존비속 부담부증여 — 인수한 채무 부분의 유상 인정 (「지방세법」 §7⑫ 단서 → §7⑪).
 *
 * 원칙은 전체 증여(§7⑪ 본문)이고, 취득자가 §7⑪4호 각 목으로 증명하면 채무 부분만 유상취득이다.
 * - 기준(대법원 2025.10.16. 선고 2024두67238): 취득 시점에 수증자 본인의 소득·재산이 인수한 채무를 갚기에 충분할 것.
 *   증여받는 부동산 자체(장래 받을 임대보증금·담보대출 포함)는 셈하지 않는다.
 * - 저가거래 단서(§7⑪4호 단서)는 채무 상당액에 적용하지 않는다(행정안전부 회신 2026.5.26.).
 * - 2018.1.1. 전 취득도 법제처 16-0212가 같은 기준(§7⑪ 우선 적용)으로 본다 → 시기로 계산을 가르지 않고 고지만 한다.
 *
 * 증명 여부는 사실인정이라 계산기가 추정하지 않는다 — 사용자가 고르고, 고르지 않으면 전체 증여다.
 */
import { ACQUISITION, ACQUISITION_BURDENED_FAMILY, BURDENED_GIFT_FAMILY_PROVISO_FROM } from "./legal-codes";
import { isBurdenedGiftExcluded, resolveBurdenedGiftRelation } from "./acquisition-surcharge/corp-house";
import { burdenedGiftWholeSpecialRate } from "./acquisition-burdened-special-rate";

interface FamilyInput {
  acquisitionCause: string;
  giftRelation?: "spouse_or_lineal" | "other";
  giftorRelation?: string;
  giftDebtRepaymentProven?: boolean;
}

/** 배우자·직계존비속 부담부증여인가(증명 여부와 무관) */
function isFamilyBurdenedGift(p: FamilyInput): boolean {
  return p.acquisitionCause === "burdened_gift" && resolveBurdenedGiftRelation(p) === "spouse_or_lineal";
}

/** 채무 부분까지 전체를 증여로 보는가 — 엔진·서민주택 판정·화면이 같이 쓰는 단일 술어 */
export function isFamilyBurdenedGiftWhole(p: FamilyInput): boolean {
  return p.acquisitionCause === "burdened_gift" && isBurdenedGiftExcluded(resolveBurdenedGiftRelation(p), p.giftDebtRepaymentProven);
}

/** 채무 상환능력 증명 질문이 필요한가 — 배우자·직계존비속 부담부증여(전체를 한 세율로 보는 재산분할·벌채용 입목 제외) */
export function burdenedGiftDebtProofApplies(p: FamilyInput & { propertyType: string; specialRateType?: string }): boolean {
  return isFamilyBurdenedGift(p) && burdenedGiftWholeSpecialRate(p) === undefined;
}

const PROOF_STANDARD =
  "취득 시점에 취득자 본인의 소득이나 재산이 인수한 채무를 갚기에 충분해야 하고, 증여받는 부동산 자체와 그 부동산으로 앞으로 받을 임대보증금은 셈하지 않습니다(대법원 2024두67238)";

export interface FamilyBurdenedGift {
  /** true면 전체를 증여로 계산, false면 채무 부분은 유상·나머지는 무상 */
  whole: boolean;
  warnings: string[];
  legalBasis: string[];
}

/** 배우자·직계존비속 부담부증여의 처리와 고지. 해당 없으면 undefined */
export function resolveFamilyBurdenedGift(p: FamilyInput, contractDate?: string): FamilyBurdenedGift | undefined {
  if (!isFamilyBurdenedGift(p)) return undefined;
  const whole = isFamilyBurdenedGiftWhole(p);
  const warnings = whole
    ? [
        `배우자·직계존비속 간 부담부증여는 채무액 인수 부분도 증여로 간주되어 전체 무상 처리됩니다 (${ACQUISITION.BURDENED_GIFT_FAMILY} → §7⑪). ` +
          `채무를 갚을 능력이 증명되면 채무 부분은 유상취득입니다(${ACQUISITION_BURDENED_FAMILY.PAYMENT_PROOF}) — ${PROOF_STANDARD}. 해당하는지 확인 필요입니다.`,
      ]
    : [
        `배우자·직계존비속 간 부담부증여이지만 채무 상환능력이 증명된다고 선택하여, 채무 부분은 유상취득·나머지는 무상취득으로 계산했습니다 (${ACQUISITION.BURDENED_GIFT_FAMILY} → ${ACQUISITION_BURDENED_FAMILY.PAYMENT_PROOF}). ` +
          `${PROOF_STANDARD}. 인정 여부는 과세권이 있는 지방자치단체가 사실관계를 보고 판단하므로 확인 필요입니다.`,
      ];
  if (contractDate && contractDate.slice(0, 10) < BURDENED_GIFT_FAMILY_PROVISO_FROM) {
    warnings.push(
      `${ACQUISITION.BURDENED_GIFT_FAMILY}는 2018.1.1. 이후 취득부터 적용됩니다. 그 전 취득은 법제처 해석(16-0212)에 따라 같은 기준으로 계산했으며, 취득 당시 법령으로 확인 필요입니다.`,
    );
  }
  return {
    whole,
    warnings,
    legalBasis: whole ? [ACQUISITION.BURDENED_GIFT_FAMILY] : [ACQUISITION.BURDENED_GIFT_FAMILY, ACQUISITION_BURDENED_FAMILY.PAYMENT_PROOF],
  };
}
