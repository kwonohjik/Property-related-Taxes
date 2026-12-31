/**
 * 배우자·직계존비속 매매의 증여 간주 (「지방세법」 §7⑪) — 사용자 결정 2026-12-25.
 *
 * 원칙은 증여(§7⑪ 본문)이고, 대가를 지급한 사실이 증명되면(§7⑪4호 각 목) 유상취득이다. 증명된 금액은 사용자가 입력하고
 * (사실인정이라 계산기가 추정하지 않는다) 비우면 전체 증여다. 취득일에 따라 계산이 갈린다.
 *
 * - 2026.1.1. 이후 취득: 「그 취득한 부동산등 전체를 유상으로」 — 단 증명된 대가와 시가의 차액이 3억원 이상이거나 시가의 30% 이상이면
 *   전체 증여(§7⑪4호 단서 · 영 §11의3). 유상이면 특수관계인 거래라 부동산은 부당행위계산(§10의3② · 영 §18의2 — 3억원·5%)을 그대로 본다.
 * - 2025.12.31. 이전 취득: 증명된 금액만 유상, 나머지는 증여(조세심판원 2022지0753 · 2018지1266 · 2024지1090).
 *   전체 과세표준은 2022년까지 신고가액과 시가표준액 중 큰 금액, 2023년부터 거래금액(부동산이 부당행위계산에 해당하면 시가인정액).
 *
 * 연부취득·세율특례(§15①)와는 함께 계산하지 않는다 — 화면·API는 같은 술어로 막고, 엔진은 일반 매매로 계산하고 알린다.
 */
import { ACQUISITION, ACQUISITION_FAMILY_SALE as L, ACQUISITION_FAMILY_SALE_CONST as C } from "./legal-codes";
import { HOUSE_LAND_CONVERSION_NOTICE, houseLandBasis, isRelatedPartyLowPrice, priceGap, priceGapText } from "./acquisition-low-price";
import { isVehicleOrMachinery, vehicleGratuitousTaxBase, vehicleOnerousTaxBase } from "./acquisition-vehicle-tax-base";
import { calcStandardPrice } from "./acquisition-standard-price";
import { isRealtyProperty } from "./acquisition-non-realty-rate";
import { determineAcquisitionTiming } from "./acquisition-timing";
import { assessPreRegulationContract } from "./acquisition-surcharge/exclusion";
import type { AcquisitionTaxInput, TaxBaseResult } from "./types/acquisition.types";

export type SaleSellerRelation = NonNullable<AcquisitionTaxInput["saleSellerRelation"]>;
export const SALE_SELLER_RELATIONS: readonly SaleSellerRelation[] = ["spouse", "lineal_ascendant", "lineal_descendant"];
export function isSaleSellerRelation(v: unknown): v is SaleSellerRelation {
  return typeof v === "string" && (SALE_SELLER_RELATIONS as readonly string[]).includes(v);
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 전체 증여 / 유상·증여 분리 / 전체 유상 */
export type FamilySaleOutcome = "gift" | "split" | "onerous";

type ApplyInput = { acquisitionCause: string; acquiredBy?: string; saleSellerRelation?: string };

/** 매도인 관계 질문이 필요한가 — 개인이 매매로 취득 */
export function familySaleQuestionApplies(p: Omit<ApplyInput, "saleSellerRelation">): boolean {
  return p.acquisitionCause === "purchase" && p.acquiredBy === "individual";
}

/** 배우자·직계존비속에게서 매매로 취득했는가 */
export function isFamilySale(p: ApplyInput): boolean {
  return familySaleQuestionApplies(p) && isSaleSellerRelation(p.saleSellerRelation);
}

/** 함께 계산하지 않는 입력이면 이유, 아니면 null — ⑧⑫와 엔진 방어가 같이 쓰는 단일 술어 */
export function familySaleIssue(p: ApplyInput & { specialRateType?: string; hasInstallments: boolean }): string | null {
  if (!isFamilySale(p)) return null;
  if (p.hasInstallments) {
    return `배우자·직계존비속에게서 연부로 취득한 경우의 증여 간주(${L.DEEMED_GIFT})는 회차별 증명 금액을 따로 판정해야 해 이 계산기로 계산할 수 없습니다 — 매도인 관계 또는 연부취득 선택을 확인하세요.`;
  }
  if (p.specialRateType) {
    return `세율특례(${ACQUISITION.SPECIAL_RATE})와 배우자·직계존비속 매매의 증여 간주(${L.DEEMED_GIFT})는 함께 계산하지 않습니다 — 세율특례를 해제하거나, 재산분할·공유물분할 등 매매가 아닌 취득이면 매도인 관계를 「해당 없음」으로 고르세요.`;
  }
  return null;
}

/** 매도인 관계를 고른 매매의 입력 누락·모순 — ⑧⑫가 같이 쓴다. 시가 기준이 없으면 저가 거래 여부를 판정할 수 없다 */
export function familySaleInputIssue(
  p: ApplyInput & { specialRateType?: string; hasInstallments: boolean; reportedPrice: number; saleProvenPayment?: number; hasMarketBasis: boolean; propertyType?: string; hasStandardBasis?: boolean },
): { path: "saleSellerRelation" | "saleProvenPayment" | "standardValue"; message: string } | null {
  if (!isFamilySale(p)) return null;
  const issue = familySaleIssue(p);
  if (issue) return { path: "saleSellerRelation", message: issue };
  if ((p.saleProvenPayment ?? 0) > p.reportedPrice) {
    return { path: "saleProvenPayment", message: `지급이 증명되는 금액(${won(p.saleProvenPayment ?? 0)})이 취득가액(${won(p.reportedPrice)})보다 큽니다 — 두 금액을 확인하세요.` };
  }
  if (p.propertyType !== undefined && isVehicleOrMachinery(p.propertyType) && !p.hasStandardBasis) {
    return { path: "standardValue", message: `차량·기계장비를 배우자·직계존비속에게서 매매로 취득하면 증여로 보는 부분을 시가표준액으로 과세합니다(${L.DEEMED_GIFT}) — 시가표준액을 입력하세요.` };
  }
  if (!p.hasMarketBasis) {
    return { path: "standardValue", message: `배우자·직계존비속에게서 매매로 취득하면 시가와 대가의 차액을 판정해야 합니다(${L.DEEMED_GIFT}) — 시가인정액 또는 시가표준액을 입력하세요.` };
  }
  return null;
}

type ResolveInput = Pick<AcquisitionTaxInput, "acquisitionCause" | "acquiredBy" | "propertyType" | "reportedPrice"> &
  Partial<
    Pick<
      AcquisitionTaxInput,
      | "saleSellerRelation" | "saleProvenPayment" | "marketValue" | "standardValue" | "standardPriceInput" | "specialRateType"
      | "installments" | "acquisitionOwnershipShare" | "balancePaymentDate" | "registrationDate"
      | "vehiclePriceException" | "isHouseLandOnly" | "isHouseLandBuildingOwner" | "wholeHouseStandardValue"
    >
  >;

export interface FamilySaleResolution {
  outcome: FamilySaleOutcome;
  /** gift·split과 2025년까지의 onerous는 여기서 과세표준을 확정한다. 2026년부터의 onerous는 부당행위계산 경로(`determineTaxBase`)가 정한다 */
  taxBase?: TaxBaseResult;
  warnings: string[];
  legalBasis: string[];
}

/** 매매로 취득한 날(§20 — 잔금일·등기일 중 빠른 날) */
function saleDate(input: ResolveInput): string {
  return determineAcquisitionTiming({
    acquisitionCause: "purchase",
    balancePaymentDate: input.balancePaymentDate || undefined,
    registrationDate: input.registrationDate || undefined,
  }).acquisitionDate;
}

function base(method: TaxBaseResult["method"], taxBase: number, legalBasis: string, note: string, breakdown?: TaxBaseResult["breakdown"]): TaxBaseResult {
  return { method, taxBase, rawTaxBase: taxBase, legalBasis, warnings: [], formulaNote: note, ...(breakdown ? { breakdown } : {}) };
}

/** 배우자·직계존비속 매매의 처리. 해당 없거나 함께 계산하지 않는 입력이면 undefined */
export function resolveFamilySale(input: ResolveInput, acquisitionDate: string = saleDate(input)): FamilySaleResolution | undefined {
  if (!isFamilySale(input) || familySaleIssue({ ...input, hasInstallments: (input.installments?.length ?? 0) > 0 })) return undefined;
  const date = acquisitionDate.slice(0, 10);
  const price = Math.max(0, Math.floor(input.reportedPrice || 0));
  const proven = Math.min(price, Math.max(0, Math.floor(input.saleProvenPayment ?? 0)));
  const standard = calcStandardPrice(input.propertyType, input.standardValue, input.standardPriceInput).standardValue;
  const market = input.marketValue && input.marketValue > 0 ? Math.floor(input.marketValue) : undefined;
  const priceOrStandard = Math.max(price, standard);
  // 시가 — 시가인정액, 없으면 거래금액(영 §14①1호)과 시가표준액 중 큰 금액. 2022년까지는 시가인정액 제도가 없다
  const isPre2023 = date < C.MARKET_VALUE_REGIME_FROM;
  const value = isPre2023 ? priceOrStandard : market ?? priceOrStandard;
  // 차량·기계장비는 증여로 보면 시가표준액(§10의5①1호) — 시가인정액은 저가 거래 판정에만 쓴다
  const vehicleStandard = !isPre2023 && isVehicleOrMachinery(input.propertyType) ? standard : undefined;
  const r: FamilySaleResolution =
    proven === 0
      ? giftOutcome(value, isPre2023, market, `대가를 지급한 사실이 증명되는 금액이 입력되지 않아 전체를 증여로 계산했습니다`, vehicleStandard)
      : date >= C.WHOLE_RECOGNITION_FROM
        ? from2026(input, date, price, proven, value, market, vehicleStandard)
        : isVehicleOrMachinery(input.propertyType)
          ? vehicleUntil2025(input, date, price, proven, standard)
          : until2025(input, isPre2023, price, proven, value);

  // 2025년까지의 부동산 아닌 물건 분리 계산은 전체가 거래금액이라 시가를 쓰지 않는다
  const marketUnused = r.outcome === "split" && !isRealtyProperty(input.propertyType);
  if (!marketUnused && (r.outcome !== "onerous" || date >= C.WHOLE_RECOGNITION_FROM)) {
    if (!isPre2023 && market === undefined && (vehicleStandard === undefined || (date >= C.WHOLE_RECOGNITION_FROM && proven > 0))) {
      r.warnings.push(
        `시가인정액이 입력되지 않아 거래금액(${L.MARKET_VALUE_SALE})과 시가표준액 중 큰 금액 ${won(value)}을 시가로 보았습니다 — 매매사례가액·감정가액이 있으면 결과가 달라질 수 있어 확인 필요입니다.`,
      );
    }
  }
  if (r.outcome !== "onerous") {
    r.warnings.push(
      `취득일은 매매의 잔금일·등기일 중 빠른 날, 신고기한은 취득일부터 60일로 표시했습니다. 증여로 보는 부분은 무상취득이라 취득시기가 계약일(${L.TIMING_GRATUITOUS}), 신고기한이 취득일이 속하는 달의 말일부터 3개월(${L.FILING})일 수 있습니다 — 직접 답한 해석례를 찾지 못해 확인 필요입니다.`,
    );
    r.warnings.push(
      r.outcome === "split"
        ? `감면 — 유상과 증여가 섞인 취득은 부담부증여와 같이 보아, 유상거래를 요건으로 하는 감면(생애최초 등)에서 전체를 제외했습니다(생애최초는 조세심판원 2025방1605).`
        : `감면 — 증여로 보는 취득은 유상거래를 요건으로 하는 감면(생애최초 등)에서 제외했습니다.`,
    );
  }
  return { ...r, warnings: r.warnings, legalBasis: [L.DEEMED_GIFT, ...r.legalBasis] };
}

function giftOutcome(value: number, isPre2023: boolean, market: number | undefined, why: string, vehicleStandard?: number): FamilySaleResolution {
  return {
    outcome: "gift",
    taxBase: vehicleStandard !== undefined ? vehicleGratuitousTaxBase(vehicleStandard) : base(
      !isPre2023 && market !== undefined ? "recognized_market" : "standard_value",
      value,
      ACQUISITION.GRATUITOUS_TAX_BASE,
      !isPre2023 && market !== undefined ? "시가인정액 (원 단위 — 취득세 과세표준 절사 규정 없음)" : "거래금액과 시가표준액 중 큰 금액 (원 단위 — 취득세 과세표준 절사 규정 없음)",
    ),
    warnings: [`배우자·직계존비속의 부동산등을 매매로 취득하면 증여로 봅니다(${L.DEEMED_GIFT}) — ${why}.`],
    legalBasis: [],
  };
}

function until2025(input: ResolveInput, isPre2023: boolean, price: number, proven: number, value: number): FamilySaleResolution {
  // 부당행위계산(영 §18의2)은 부동산만
  const isLow = !isPre2023 && isRealtyProperty(input.propertyType) && isRelatedPartyLowPrice(value, price);
  const total = isPre2023 || isLow ? value : price;
  const totalNote = isPre2023 ? "거래금액과 시가표준액 중 큰 금액" : isLow ? "시가인정액" : "거래금액";
  if (proven >= total) {
    return {
      outcome: "onerous",
      taxBase: base("actual_price", price, ACQUISITION.ONEROUS_TAX_BASE, "사실상취득가격 (원 단위 — 취득세 과세표준 절사 규정 없음)"),
      warnings: [
        `배우자·직계존비속에게서 매매로 취득했지만 거래금액 ${won(price)} 전액의 지급이 증명된다고 입력하여 전체를 유상취득으로 계산했습니다(${L.PAYMENT_PROOF}). 인정 여부는 과세권이 있는 지방자치단체가 판단하므로 확인 필요입니다.`,
      ],
      legalBasis: [L.PAYMENT_PROOF],
    };
  }
  const gratuitous = total - proven;
  const warnings = [
    `배우자·직계존비속 매매 — 2025.12.31. 이전 취득은 지급이 증명된 ${won(proven)}만 유상취득으로, 나머지 ${won(gratuitous)}은 증여로 나누어 계산했습니다(${L.DEEMED_GIFT} 본문·4호, 조세심판원 2024지1090·2022지0753). 인정 여부는 과세권이 있는 지방자치단체가 판단하므로 확인 필요입니다.`,
  ];
  if (isLow) {
    warnings.push(
      `거래금액이 시가 ${won(value)}보다 낮아 부당행위계산(${ACQUISITION.RELATED_PARTY_LOW_PRICE_TYPE})에 해당하므로 전체 과세표준을 시가로 하고 증명된 금액을 넘는 부분을 증여로 보았습니다. 2023~2025년 저가 거래에서 그 차액까지 유상취득으로 볼 수 있는지 직접 답한 해석례를 찾지 못해 확인 필요입니다.`,
    );
  }
  return {
    outcome: "split",
    taxBase: base("split_onerous", total, L.DEEMED_GIFT, `${totalNote} = 지급이 증명된 금액 ${won(proven)} + 증여로 보는 금액 ${won(gratuitous)}`, {
      onerousTaxBase: proven,
      gratuitousTaxBase: gratuitous,
    }),
    warnings,
    legalBasis: [L.PAYMENT_PROOF, ...(isLow ? [ACQUISITION.RELATED_PARTY_LOW_PRICE_TYPE] : [])],
  };
}

/** 2025년까지의 차량·기계장비 — 전체 과세표준은 유상취득 규칙(신고가액이 시가표준액보다 적으면 시가표준액)이고, 대금 전액이 증명되면 전체 유상 */
function vehicleUntil2025(input: ResolveInput, date: string, price: number, proven: number, standard: number): FamilySaleResolution {
  const whole = vehicleOnerousTaxBase(input, standard, date);
  if (proven >= price) {
    return {
      outcome: "onerous",
      taxBase: whole,
      warnings: [
        `배우자·직계존비속에게서 매매로 취득했지만 거래금액 ${won(price)} 전액의 지급이 증명된다고 입력하여 전체를 유상취득으로 계산했습니다(${L.PAYMENT_PROOF}). 인정 여부는 과세권이 있는 지방자치단체가 판단하므로 확인 필요입니다.`,
      ],
      legalBasis: [L.PAYMENT_PROOF],
    };
  }
  const gratuitous = whole.taxBase - proven;
  return {
    outcome: "split",
    taxBase: {
      ...whole,
      method: "split_onerous",
      legalBasis: L.DEEMED_GIFT,
      formulaNote: `전체 과세표준 ${won(whole.taxBase)} = 지급이 증명된 금액 ${won(proven)} + 증여로 보는 금액 ${won(gratuitous)}`,
      breakdown: { onerousTaxBase: proven, gratuitousTaxBase: gratuitous },
    },
    warnings: [
      `배우자·직계존비속 매매 — 2025.12.31. 이전 취득은 지급이 증명된 ${won(proven)}만 유상취득으로, 나머지 ${won(gratuitous)}은 증여로 나누어 계산했습니다(${L.DEEMED_GIFT} 본문·4호, 조세심판원 2024지1090·2022지0753). 인정 여부는 과세권이 있는 지방자치단체가 판단하므로 확인 필요입니다.`,
    ],
    legalBasis: [L.PAYMENT_PROOF, whole.legalBasis],
  };
}

function from2026(
  input: ResolveInput, date: string, price: number, proven: number, value: number, market: number | undefined, vehicleStandard?: number,
): FamilySaleResolution {
  const g = priceGap(value, proven, input.acquisitionOwnershipShare, date, houseLandBasis(input));
  const low = g.gap > 0 && (g.comparedGap >= C.LOW_PRICE_GAP || g.gap * C.LOW_PRICE_RATIO_DENOMINATOR >= value * C.LOW_PRICE_RATIO_NUMERATOR);
  const partial = proven < price
    ? [
        `거래금액 ${won(price)} 중 일부(${won(proven)})만 증명되는 경우 — 증명된 금액을 대가로 보고 저가 여부를 판정했습니다(${L.PAYMENT_PROOF} 단서의 문언). 이 계산에 직접 답한 해석례를 찾지 못해 확인 필요입니다.`,
      ]
    : [];
  if (g.houseLandConverted) partial.push(HOUSE_LAND_CONVERSION_NOTICE);
  if (low) {
    const gift = giftOutcome(
      value, false, market,
      `증명된 대가 ${won(proven)}과 시가 ${won(value)}의 ${priceGapText(g)}이 3억원 이상이거나 시가의 30% 이상이라 유상취득으로 인정되지 않아(${L.PAYMENT_PROOF} 단서 · ${L.LOW_PRICE_TYPE}) 전체를 증여로 계산했습니다`,
      vehicleStandard,
    );
    return { ...gift, warnings: [...gift.warnings, ...partial], legalBasis: [L.PAYMENT_PROOF, L.LOW_PRICE_TYPE] };
  }
  return {
    outcome: "onerous",
    warnings: [
      `배우자·직계존비속에게서 매매로 취득했지만 대가 ${won(proven)}의 지급이 증명된다고 입력하여 전체를 유상취득으로 계산했습니다(${L.PAYMENT_PROOF}${
        g.gap > 0 ? ` — 시가 ${won(value)}과의 ${priceGapText(g)}이 3억원 미만이고 시가의 30% 미만` : ""
      }). 인정 여부는 과세권이 있는 지방자치단체가 판단하므로 확인 필요입니다.`,
      ...partial,
    ],
    legalBasis: [L.PAYMENT_PROOF, L.LOW_PRICE_TYPE],
  };
}

/** 유상·증여로 나누어 계산하는 매매인가 — 농특세 서민주택 판정·화면이 같이 쓴다 */
export function isFamilySaleSplit(input: ResolveInput, acquisitionDate?: string): boolean {
  return resolveFamilySale(input, acquisitionDate)?.outcome === "split";
}

/**
 * 증여로 보는 부분의 세율 단계가 읽는 입력 — 증여자 = 매도인. 증명된 부분이 유상으로 남도록 부담부증여 배제 판정은 끈다.
 * 조정대상지역 지정 전 매매계약 보호(§13의2④)는 「제1항부터 제3항까지를 적용할 때 … 매매계약을 체결한 경우」라 §13의2②에도 걸린다.
 */
export function familySaleGiftorInput(input: AcquisitionTaxInput, outcome: FamilySaleOutcome): { input: AcquisitionTaxInput; warnings: string[] } {
  const next: AcquisitionTaxInput = { ...input, giftorRelation: input.saleSellerRelation, giftRelation: "spouse_or_lineal", giftDebtRepaymentProven: true };
  if (outcome === "onerous") return { input: next, warnings: [] };
  const protectedContract = assessPreRegulationContract({ ...input, acquisitionCause: "purchase" });
  if (input.propertyType !== "housing" || !input.isRegulatedArea || !protectedContract.isProtected) return { input: next, warnings: [] };
  return {
    input: { ...next, isRegulatedArea: false, contractDateBeforeRegulation: undefined },
    warnings: [
      ...protectedContract.warnings,
      `조정대상지역 지정고시일 이전 매매계약 — 증여로 보는 부분도 비조정대상지역 취득으로 계산했습니다(${ACQUISITION.PRE_REGULATION_CONTRACT}은 무상취득 중과에도 적용하는 문언). 증여로 간주된 매매에 직접 답한 해석례를 찾지 못해 확인 필요입니다.`,
    ],
  };
}

export interface AppliedFamilySale {
  outcome?: FamilySaleOutcome;
  input: AcquisitionTaxInput;
  effectiveInput: AcquisitionTaxInput;
  taxBase?: TaxBaseResult;
  warnings: string[];
  legalBasis: string[];
}

/** 오케스트레이터 연결 — 취득일이 정해진 뒤 이후 단계가 읽을 취득원인·증여자·과세표준을 바꾼다. 해당 없으면 undefined */
export function applyFamilySale(input: AcquisitionTaxInput, effectiveInput: AcquisitionTaxInput, acquisitionDate: string): AppliedFamilySale | undefined {
  const issue = familySaleIssue({ ...input, hasInstallments: (input.installments?.length ?? 0) > 0 });
  if (issue) {
    return { input, effectiveInput, warnings: [`${issue} 증여 간주를 반영하지 않고 일반 매매로 계산했습니다(확인 필요).`], legalBasis: [L.DEEMED_GIFT] };
  }
  const r = resolveFamilySale(input, acquisitionDate);
  if (!r) return undefined;
  const giftor = familySaleGiftorInput(input, r.outcome);
  const change: Partial<AcquisitionTaxInput> =
    r.outcome === "gift" ? { acquisitionCause: "gift" } : r.outcome === "split" ? { acquisitionCause: "burdened_gift" } : { isRelatedParty: true };
  return {
    outcome: r.outcome,
    input: giftor.input,
    effectiveInput: { ...effectiveInput, ...change },
    taxBase: r.taxBase,
    warnings: [...r.warnings, ...giftor.warnings],
    legalBasis: r.legalBasis,
  };
}

/** 분리 계산 결과의 이름 — 부담부증여와 같은 분리 엔진을 쓰지만 유상분이 채무 인수가 아니다 */
export const FAMILY_SALE_SPLIT_LABEL = "배우자·직계존비속 매매";
