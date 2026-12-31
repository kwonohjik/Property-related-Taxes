/**
 * 취득세 과세표준 결정 모듈
 *
 * 지방세법 §10 ~ §10의6 (2023 과세표준 개편)
 * - §10    취득 당시가액 총칙 (사실상취득가격 원칙)
 * - §10의2 무상취득의 경우 과세표준 (상속=시가표준액·증여=시가인정액, ⑥ 부담부증여 채무부담액→§10의3)
 * - §10의3 유상승계취득의 경우 과세표준 (사실상취득가격, ② 특수관계인 부당행위계산)
 * - §10의4 원시취득의 경우 과세표준
 * - §10의5 무상·유상승계·원시취득 과세표준 특례 (차량·기계장비 등)
 * - §10의6 취득으로 보는 경우의 과세표준 (간주취득: 지목변경·개수·과점주주)
 *
 * 주의: 지방세법상 취득세 과세표준 절사 규정 없음 — 원 단위로 계산
 */

import { ACQUISITION, ACQUISITION_CONST, ACQUISITION_NON_REALTY } from "./legal-codes";
import { isInstallmentTwoYearsOrMore } from "./acquisition-installment-util";
import { calcStandardPrice, shouldUseStandardPrice, standardPriceSourceName } from "./acquisition-standard-price";
import { HOUSE_LAND_CONVERSION_NOTICE, houseLandBasis, isRelatedPartyLowPrice, priceGap, priceGapText } from "./acquisition-low-price";
import { isRealtyProperty } from "./acquisition-non-realty-rate";
import { isVehicleOrMachinery, vehicleGratuitousTaxBase, vehicleOnerousTaxBase } from "./acquisition-vehicle-tax-base";
import type {
  AcquisitionTaxInput,
  TaxBaseResult,
} from "./types/acquisition.types";

// 연부취득이 유효한 취득 원인 목록 (유상취득만 해당 — §6 제20호)
const ONEROUS_CAUSES = ["purchase", "exchange", "auction", "in_kind_investment"] as const;
type OnerousCause = typeof ONEROUS_CAUSES[number];

function isOnerousCause(cause: string): cause is OnerousCause {
  return (ONEROUS_CAUSES as readonly string[]).includes(cause);
}

// ============================================================
// 과세표준 결정 메인 함수
// ============================================================

/**
 * 취득세 과세표준 결정 (지방세법 §10~§10의6)
 *
 * 결정 우선순위:
 * 1. 부담부증여 → 유상/무상 분리 계산 (연부취득보다 우선)
 * 2. 연부취득 → 회차별 지급액 합산 (유상취득만 해당, 2년 이상 요건)
 * 3. 원시취득 → 공사비 또는 시가표준액
 * 4. 간주취득 → 별도 과세표준 전달
 * 5. 특수관계인 거래 → 시가인정액 vs 신고가 비교
 * 6. 무상취득 → 시가인정액 또는 시가표준액
 * 7. 일반 유상취득 → 사실상취득가격
 */
export function determineTaxBase(input: AcquisitionTaxInput, acquisitionDate?: string): TaxBaseResult {
  const warnings: string[] = [];

  // ── 부담부증여 (§10의2⑥ 채무부담액→§10의3 유상승계 / 잔액→§10의2 무상) — 연부취득보다 우선 처리 ──
  if (input.acquisitionCause === "burdened_gift" && input.encumbrance && input.encumbrance > 0) {
    return calcBurdenedGiftTaxBase(input, warnings);
  }

  // ── 연부취득 (§10 단서 연부금액, 회차별 사실상 지급액) ──
  if (input.installments && input.installments.length > 0) {
    // 비유상취득에 installments 입력된 경우 → 무시하고 일반 흐름으로 진행
    if (!isOnerousCause(input.acquisitionCause)) {
      warnings.push(
        `연부취득 입력이 있으나 취득 원인(${input.acquisitionCause})은 연부취득 대상이 아닙니다. 일반 과세표준으로 처리합니다.`
      );
      // installments 무시 — 아래 일반 흐름으로 계속 (return 없이 fall-through)
    } else {
      // 유상취득 연부취득 처리
      return calcInstallmentTaxBase(input, warnings, acquisitionDate);
    }
  }

  // ── 간주취득 (별도 과세표준 전달 필요) ──
  const isDeemedAcquisition = [
    "deemed_major_shareholder",
    "deemed_land_category",
    "deemed_renovation",
  ].includes(input.acquisitionCause);

  if (isDeemedAcquisition) {
    // 간주취득 과세표준은 acquisition-deemed.ts에서 계산된 값을 reportedPrice로 전달.
    // [R3-17] 과세표준 근거는 §10의6(취득으로 보는 경우의 과세표준)이다.
    //   §7④⑤는 '취득으로 본다'는 납세의무 근거일 뿐 과세표준 근거가 아니다.
    return {
      method: "deemed_difference",
      taxBase: input.reportedPrice,
      rawTaxBase: input.reportedPrice,
      warnings: ["간주취득: 전후 시가표준액 차액을 과세표준으로 사용합니다."],
      legalBasis: ACQUISITION.DEEMED_TAX_BASE,
    };
  }

  // ── 원시취득 (신축·증축·개축·매립) ──
  const isOriginalAcquisition = [
    "new_construction",
    "extension",
    "reconstruction",
    "reclamation",
  ].includes(input.acquisitionCause);

  if (isOriginalAcquisition) {
    return calcOriginalAcquisitionTaxBase(input, warnings);
  }

  // ── 시가표준액 결정 ──
  const standardPriceResult = calcStandardPrice(
    input.propertyType,
    input.standardValue,
    input.standardPriceInput
  );
  const standardValue = standardPriceResult.standardValue;
  const isVehicle = isVehicleOrMachinery(input.propertyType); // 차량·기계장비(§10의5①)는 자체 고지를 낸다
  const otherAmountDecides = isOnerousCause(input.acquisitionCause)
    ? input.reportedPrice > 0
    : ["gift", "donation"].includes(input.acquisitionCause) && (input.marketValue ?? 0) > 0;
  if (!isVehicle) warnings.push(...standardPriceWarnings(input, standardPriceResult.warnings, otherAmountDecides));

  // ── 특수관계인 거래 (§10의3② 부당행위계산 — 유상승계취득 전용) ──
  // R3-04: §10의3② 부당행위계산은 "유상승계취득"에만 적용된다. 상속·증여 등
  // 무상취득은 이 분기 대상이 아니므로, isRelatedParty를 유상취득으로 한정하지
  // 않으면 상속+특수관계인 조합이 시가인정액 과세로 오라우팅되어 §10의2②1호
  // (상속 = 시가표준액 강제)를 우회한다(과대과세). 무상취득은 아래 isGratuitous
  // 분기(calcGratuitousTaxBase)로 fall-through시켜 시가표준액/시가인정액 규칙을 유지.
  if (isRelatedPartyRealty(input) && isOnerousCause(input.acquisitionCause)) {
    return calcRelatedPartyTaxBase(input, standardValue, warnings, acquisitionDate);
  }

  // ── 무상취득 (상속·증여·기부) ──
  const isGratuitous = [
    "inheritance",
    "inheritance_farmland",
    "gift",
    "donation",
  ].includes(input.acquisitionCause);

  if (isGratuitous) {
    if (isVehicle) return withWarnings(vehicleGratuitousTaxBase(standardValue, acquisitionDate), warnings);
    return calcGratuitousTaxBase(input, standardValue, warnings);
  }

  // ── 일반 유상취득 (매매·공매경매·교환·현물출자) ──
  return calcOnerousTaxBase(input, standardValue, warnings, acquisitionDate);
}

/**
 * 시가표준액 미입력 안내 — 주택이 아니면 과세표준이 다른 금액(거래금액·시가인정액)으로 정해질 때 내지 않는다.
 * 주택은 시가표준액이 중과·중과 배제 판정(§13의2)에도 쓰이므로 늘 낸다.
 */
function standardPriceWarnings(input: AcquisitionTaxInput, warnings: string[], otherAmountDecides: boolean): string[] {
  return input.propertyType === "housing" || !otherAmountDecides ? warnings : [];
}

/** 부당행위계산을 보는 특수관계인 거래 — 영 §18의2는 「부동산을 취득한 경우」만 정한다(§6 2호: 토지·건축물) */
function isRelatedPartyRealty(input: AcquisitionTaxInput): boolean {
  return input.isRelatedParty === true && isRealtyProperty(input.propertyType);
}

function withWarnings(r: TaxBaseResult, warnings: string[]): TaxBaseResult {
  return { ...r, warnings: [...warnings, ...r.warnings] };
}

// ============================================================
// 연부취득 과세표준 (§10 단서 연부금액, 회차별)
// ============================================================

function calcInstallmentTaxBase(
  input: AcquisitionTaxInput,
  warnings: string[],
  acquisitionDate?: string
): TaxBaseResult {
  const installments = input.installments!;

  // 빈 배열 방어 (length > 0 보장되지만 명시적으로 처리)
  if (installments.length === 0) {
    // 빈 배열이면 일반 유상취득으로 처리
    const standardPriceResult = calcStandardPrice(
      input.propertyType,
      input.standardValue,
      input.standardPriceInput
    );
    warnings.push("연부취득 목록이 비어 있습니다. 일반 유상취득으로 처리합니다.");
    return calcOnerousTaxBase(input, standardPriceResult.standardValue, warnings, acquisitionDate);
  }

  // 단일 회차: §6 제20호 요건(2년 이상 분할 지급) 미충족 → 일반 매매 처리
  if (installments.length === 1) {
    warnings.push(
      `연부취득 회차가 1개입니다. ${ACQUISITION.INSTALLMENT_DEFINITION}상 연부취득은 2회 이상 분할 지급이어야 합니다. 일반 매매 과세표준으로 처리합니다.`
    );
    const totalAmount = installments[0].amount;
    const standardPriceResult = calcStandardPrice(
      input.propertyType,
      input.standardValue,
      input.standardPriceInput
    );
    return calcOnerousTaxBase(
      { ...input, installments: undefined, reportedPrice: totalAmount },
      standardPriceResult.standardValue,
      warnings,
      acquisitionDate
    );
  }

  // §6 제20호: 연부취득은 2년 이상 분할 지급이어야 함
  if (!isInstallmentTwoYearsOrMore(installments, input.installmentContractDate ?? input.saleContractDate)) {
    warnings.push(
      `연부취득 기간이 2년 미만입니다 (계약일 또는 첫 회차부터 마지막 회차까지). ` +
      `${ACQUISITION.INSTALLMENT_DEFINITION}상 연부취득은 2년 이상 분할 지급이어야 합니다. ` +
      `일반 매매 과세표준으로 처리합니다.`
    );
    // 2년 미만 → 합산액을 reportedPrice로 보정해 일반 흐름
    const totalAmount = installments.reduce((s, p) => s + p.amount, 0);
    const standardPriceResult = calcStandardPrice(
      input.propertyType,
      input.standardValue,
      input.standardPriceInput
    );
    return calcOnerousTaxBase(
      { ...input, installments: undefined, reportedPrice: totalAmount },
      standardPriceResult.standardValue,
      warnings,
      acquisitionDate
    );
  }

  // 정상 연부취득: 합산 금액을 과세표준으로 사용
  const totalInstallment = installments.reduce((sum, p) => sum + p.amount, 0);

  // 특수관계인 + 연부취득: 시가표준액 70% 미달 경고 (§10의2)
  if (isRelatedPartyRealty(input)) {
    const stdValue = input.standardValue ?? 0;
    if (stdValue > 0 && totalInstallment < Math.floor(stdValue * ACQUISITION_CONST.RELATED_PARTY_MIN_RATIO)) {
      warnings.push(
        `특수관계인 간 연부취득으로, 합산금액(${totalInstallment.toLocaleString("ko-KR")}이 ` +
        `시가표준액의 70%(${Math.floor(stdValue * ACQUISITION_CONST.RELATED_PARTY_MIN_RATIO).toLocaleString("ko-KR")}에 미달합니다. ` +
        `과세관청이 시가인정액으로 과세표준을 경정할 수 있습니다 (§10의3②).`
      );
    }
  }

  // 시가표준액보다 낮은 합산금액 경고 (특수관계인 아닌 경우도)
  const stdValue = input.standardValue ?? 0;
  if (!isRelatedPartyRealty(input) && stdValue > 0 && totalInstallment < stdValue) {
    warnings.push(
      `연부취득 합산금액(${totalInstallment.toLocaleString("ko-KR")}이 ` +
      `시가표준액(${stdValue.toLocaleString("ko-KR")}보다 낮습니다.` +
      (isVehicleOrMachinery(input.propertyType)
        ? ` 차량·기계장비는 신고가액이 시가표준액보다 적으면 시가표준액이 과세표준입니다(${ACQUISITION_NON_REALTY.VEHICLE_TAX_BASE}) — 연부금액에는 반영하지 않았으므로 확인 필요입니다.`
        : "")
    );
  }

  warnings.push(
    `연부취득(일괄 신고 기준): ${installments.length}회차 합산 ` +
    `${totalInstallment.toLocaleString("ko-KR")}원을 과세표준으로 사용합니다. ` +
    `각 회차마다 지급일로부터 60일 이내 별도 신고·납부 의무가 있습니다 (${ACQUISITION.INSTALLMENT}, ${ACQUISITION.INSTALLMENT_TIMING}).`
  );

  return {
    method: "installment",
    taxBase: totalInstallment,
    rawTaxBase: totalInstallment,
    warnings,
    legalBasis: ACQUISITION.INSTALLMENT,
  };
}

// ============================================================
// 유상승계취득 과세표준 (§10의3)
// ============================================================

function calcOnerousTaxBase(
  input: AcquisitionTaxInput,
  standardValue: number,
  warnings: string[],
  acquisitionDate?: string
): TaxBaseResult {
  // 차량·기계장비(§10의5①2호) — 신고가액이 시가표준액보다 적으면 시가표준액
  if (isVehicleOrMachinery(input.propertyType)) {
    return withWarnings(vehicleOnerousTaxBase(input, standardValue, acquisitionDate), warnings);
  }
  // 실거래가가 시가표준액보다 낮으면 경고 (과세관청이 시가표준액으로 경정 가능)
  if (input.reportedPrice < standardValue && standardValue > 0) {
    warnings.push(
      `신고가액(${input.reportedPrice.toLocaleString("ko-KR")}이 시가표준액(${standardValue.toLocaleString("ko-KR")} 미만입니다. 과세관청이 시가표준액으로 경정할 수 있습니다.`
    );
  }

  // 신고가가 없으면 시가표준액 사용
  const rawTaxBase = input.reportedPrice > 0 ? input.reportedPrice : standardValue;

  return {
    method: input.reportedPrice > 0 ? "actual_price" : "standard_value",
    taxBase: rawTaxBase,
    rawTaxBase,
    warnings,
    legalBasis: ACQUISITION.ONEROUS_TAX_BASE,
  };
}

// ============================================================
// 무상취득 과세표준 (§10의2)
// ============================================================

function calcGratuitousTaxBase(
  input: AcquisitionTaxInput,
  standardValue: number,
  warnings: string[]
): TaxBaseResult {
  const { useStandardPrice, reason } = shouldUseStandardPrice(
    input.acquisitionCause,
    input.reportedPrice,
    input.marketValue,
    standardValue
  );

  if (!useStandardPrice && input.marketValue && input.marketValue > 0) {
    // 시가인정액(매매사례가액·감정가) 사용 — 지방세법 §10의2(무상취득 과세표준)
    warnings.push(`무상취득 — 시가인정액(${input.marketValue.toLocaleString("ko-KR")}) 적용`);
    return {
      method: "recognized_market",
      taxBase: input.marketValue,
      rawTaxBase: input.marketValue,
      warnings,
      legalBasis: ACQUISITION.GRATUITOUS_TAX_BASE, // §10의2 무상취득
    };
  }

  // 시가표준액 사용
  if (standardValue <= 0) {
    warnings.push(`시가표준액이 0원입니다. ${standardPriceSourceName(input.propertyType)} 확인하세요.`);
  }

  const rawTaxBase = standardValue > 0 ? standardValue : 0;

  warnings.push(reason);

  return {
    method: "standard_value",
    taxBase: rawTaxBase,
    rawTaxBase,
    warnings,
    legalBasis: ACQUISITION.GRATUITOUS_TAX_BASE,
  };
}

// ============================================================
// 특수관계인 거래 과세표준 (§10의3②)
// ============================================================

function calcRelatedPartyTaxBase(
  input: AcquisitionTaxInput,
  standardValue: number,
  warnings: string[],
  acquisitionDate?: string
): TaxBaseResult {
  // 시가 기준 (시가인정액 또는 시가표준액)
  const marketBase = input.marketValue && input.marketValue > 0 ? input.marketValue : standardValue;

  if (marketBase <= 0) {
    warnings.push("특수관계인 거래 — 시가 산정 불가. 신고가액을 과세표준으로 사용합니다.");
    return {
      method: "actual_price",
      taxBase: input.reportedPrice,
      rawTaxBase: input.reportedPrice,
      warnings,
      legalBasis: ACQUISITION.RELATED_PARTY,
    };
  }

  // 부당행위계산(시행령 §18의2): 시가인정액보다 낮은 가격으로 취득했고
  //   차액이 3억원 이상이거나 시가인정액의 100분의 5 이상인 경우에만 시가인정액으로 과세한다.
  // [R3-07] 시가 이상 신고(과다신고)는 조세감소가 아니므로 §10의3① 사실상취득가격 그대로.
  // 지분 취득(2026.6.1. 이후)은 전체 지분 기준 차액으로 3억원을 본다(영 §11의3 괄호 — 「이하 제18조의2에서 같다」).
  // 주택의 부속토지만 취득했으면 같은 괄호에 따라 전체 주택 기준 차액으로 본다.
  const houseLand = houseLandBasis(input);
  const g = priceGap(marketBase, input.reportedPrice, input.acquisitionOwnershipShare, acquisitionDate, houseLand);
  if (g.houseLandConverted) warnings.push(HOUSE_LAND_CONVERSION_NOTICE);
  const gap = g.gap;
  const isUnfairLowPrice = isRelatedPartyLowPrice(marketBase, input.reportedPrice, input.acquisitionOwnershipShare, acquisitionDate, houseLand);

  if (!isUnfairLowPrice) {
    warnings.push(
      gap > 0
        ? `특수관계인 거래 — 시가(${marketBase.toLocaleString("ko-KR")})와 신고가(${input.reportedPrice.toLocaleString("ko-KR")})의 ${priceGapText(g)}이 3억원 미만이고 시가의 5% 미만이라 부당행위계산 대상이 아닙니다. 신고가를 과세표준으로 사용합니다.`
        : `특수관계인 거래 — 신고가(${input.reportedPrice.toLocaleString("ko-KR")})가 시가(${marketBase.toLocaleString("ko-KR")}) 이상이라 §10의3① 사실상취득가격을 과세표준으로 사용합니다.`
    );
    return {
      method: "actual_price",
      taxBase: input.reportedPrice,
      rawTaxBase: input.reportedPrice,
      warnings,
      legalBasis: ACQUISITION.RELATED_PARTY,
    };
  }

  // 저가취득 → 시가인정액 사용 (§10의3② 부당행위계산 · 시행령 §18의2)
  warnings.push(
    `특수관계인 거래 — 시가(${marketBase.toLocaleString("ko-KR")})와 신고가(${input.reportedPrice.toLocaleString("ko-KR")})의 ${priceGapText(g)}이 3억원 이상이거나 시가의 5% 이상이라 부당행위계산 대상입니다(저가취득). 시가인정액(${marketBase.toLocaleString("ko-KR")})을 과세표준으로 사용합니다.`
  );
  return {
    method: "recognized_market",
    taxBase: marketBase,
    rawTaxBase: marketBase,
    warnings,
    legalBasis: ACQUISITION.RELATED_PARTY_LOW_PRICE_TYPE,
  };
}

// ============================================================
// 원시취득 과세표준 (§10의4)
// ============================================================

function calcOriginalAcquisitionTaxBase(
  input: AcquisitionTaxInput,
  warnings: string[]
): TaxBaseResult {
  if (input.constructionCost && input.constructionCost > 0) {
    warnings.push("원시취득: 사실상 취득가액(공사비 + 부대비용)을 과세표준으로 사용합니다.");
    return {
      method: "construction_cost",
      taxBase: input.constructionCost,
      rawTaxBase: input.constructionCost,
      warnings,
      legalBasis: ACQUISITION.ORIGINAL_TAX_BASE,
    };
  }

  // 공사비 불명 → 시가표준액
  const standardPriceResult = calcStandardPrice(
    input.propertyType,
    input.standardValue,
    input.standardPriceInput
  );
  warnings.push(...standardPriceResult.warnings);
  warnings.push("원시취득 — 공사비 미입력. 시가표준액(완공 후 건물 기준시가)을 과세표준으로 사용합니다.");

  return {
    method: "standard_value",
    taxBase: standardPriceResult.standardValue,
    rawTaxBase: standardPriceResult.standardValue,
    warnings,
    legalBasis: ACQUISITION.ORIGINAL_TAX_BASE,
  };
}

// ============================================================
// 부담부증여 과세표준 (§10의2⑥)
// ============================================================

function calcBurdenedGiftTaxBase(
  input: AcquisitionTaxInput,
  warnings: string[]
): TaxBaseResult {
  const encumbrance = input.encumbrance ?? 0;

  // 전체 취득가액 결정
  const standardPriceResult = calcStandardPrice(
    input.propertyType,
    input.standardValue,
    input.standardPriceInput
  );
  // 차량·기계장비의 무상취득은 시가인정액이 아니라 시가표준액(§10의5①1호)
  const isVehicle = isVehicleOrMachinery(input.propertyType);
  if (!isVehicle) warnings.push(...standardPriceWarnings(input, standardPriceResult.warnings, (input.marketValue ?? 0) > 0));
  else warnings.push(...vehicleGratuitousTaxBase(standardPriceResult.standardValue, input.contractDate).warnings);

  const totalValue = isVehicle
    ? standardPriceResult.standardValue
    : input.marketValue && input.marketValue > 0
      ? input.marketValue
      : standardPriceResult.standardValue > 0
      ? standardPriceResult.standardValue
      : input.reportedPrice;

  if (totalValue <= 0) {
    warnings.push("부담부증여 — 전체 취득가액 산정 불가. 신고가액을 사용합니다.");
  }

  // 유상 취득 부분 (채무액) — 매매세율 적용
  const onerousTaxBase = Math.min(encumbrance, totalValue);
  // 무상 취득 부분 (초과분) — 증여세율 적용
  const gratuitousTaxBase = Math.max(0, totalValue - encumbrance);

  // 채무액이 취득가액 초과: 과세 실무상 채무액을 취득가액으로 간주 (경고 표시)
  if (encumbrance > totalValue && totalValue > 0) {
    warnings.push(
      `채무액(${encumbrance.toLocaleString("ko-KR")}이 취득가액(${totalValue.toLocaleString("ko-KR")}을 초과합니다. 부담부증여 유상 부분을 취득가액 전액으로 처리합니다.${isVehicle ? " 차량·기계장비에서 채무액이 시가표준액보다 큰 경우를 직접 정한 규정을 찾지 못해 확인 필요입니다." : ""}`
    );
  }

  warnings.push(
    `부담부증여: 유상 부분(채무 ${encumbrance.toLocaleString("ko-KR")}) → 매매세율 / 무상 부분(${Math.max(0, totalValue - encumbrance).toLocaleString("ko-KR")}) → 증여세율`
  );

  return {
    method: "split_onerous",
    taxBase: onerousTaxBase + gratuitousTaxBase, // 합산 (세율 적용은 별도)
    rawTaxBase: totalValue,
    breakdown: {
      onerousTaxBase,
      gratuitousTaxBase,
    },
    warnings,
    legalBasis: ACQUISITION.BURDENED_GIFT,
  };
}
