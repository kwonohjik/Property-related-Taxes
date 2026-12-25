/**
 * 차량·기계장비의 과세표준 — 「지방세법」 §10의5①② · 영 §18의3.
 *
 * - 무상취득: 시가표준액(시가인정액을 쓰지 않는다 — §10의2의 특례)
 * - 유상승계취득: 사실상취득가격. 신고가액이 시가표준액보다 적으면 시가표준액
 * - 영 §18의3① 각 호(재해·국가 등·수입·판결·법인장부·경매 공매)이면 시가표준액보다 적어도 사실상취득가격.
 *   다만 법인장부로 증명되는 「중고」는 시가표준액보다 낮으면 시가표준액이다(② 단서) — 그래서 선택지는 새 차량·새 기계장비만 둔다.
 *   각 호와 ② 단서는 2023.1.1. 이후 취득분부터 적용된다(2023.6.30. 개정 부칙 제2조).
 * - 2022.12.31. 이전: 신고가액이 시가표준액보다 적으면 시가표준액, 국가 등·수입·판결·법인장부·공매는 사실상취득가격으로 결과가 같다.
 *   재해로 값이 떨어진 중고는 법인장부로 증명되는 경우에만 인정했다(구 영 §18③2호).
 *
 * 특수관계인 부당행위계산(영 §18의2)은 「부동산을 취득한 경우」라 차량·기계장비에는 적용하지 않는다.
 */
import { ACQUISITION, ACQUISITION_NON_REALTY as L } from "./legal-codes";
import type { AcquisitionTaxInput, TaxBaseResult } from "./types/acquisition.types";

export const VEHICLE_PRICE_EXCEPTIONS = ["disaster", "government", "import", "judgment", "corporate_ledger_new"] as const;
export type VehiclePriceException = (typeof VEHICLE_PRICE_EXCEPTIONS)[number];

export const VEHICLE_PRICE_EXCEPTION_LABEL: Record<VehiclePriceException, string> = {
  disaster: "천재지변·화재·교통사고 등으로 중고의 가액이 시가표준액보다 낮다고 시장·군수·구청장이 인정",
  government: "국가·지방자치단체·지방자치단체조합에게서 취득",
  import: "수입으로 취득",
  judgment: "민사·행정소송의 확정 판결로 취득가격이 증명됨 (화해·포기·인낙·자백간주 제외)",
  corporate_ledger_new: "법인장부로 취득가격이 증명되는 새 차량·새 기계장비",
};

const REGIME_FROM = "2023-01-01";
const NO_ROUNDING = "원 단위 — 취득세 과세표준 절사 규정 없음";
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export function isVehicleOrMachinery(propertyType: string): boolean {
  return propertyType === "vehicle" || propertyType === "machinery";
}

export function isVehiclePriceException(v: unknown): v is VehiclePriceException {
  return typeof v === "string" && (VEHICLE_PRICE_EXCEPTIONS as readonly string[]).includes(v);
}

const isPre2023 = (date: string | undefined) => date !== undefined && date.slice(0, 10) < REGIME_FROM;

type VehicleInput = Pick<AcquisitionTaxInput, "acquisitionCause"> & Partial<Pick<AcquisitionTaxInput, "acquiredBy" | "vehiclePriceException">>;

/** 시가표준액보다 적어도 사실상취득가격으로 하는 사유. 없으면 undefined */
function exceptionText(input: VehicleInput, date: string | undefined): string | undefined {
  if (input.acquisitionCause === "auction") return "경매·공매로 취득";
  const e = input.vehiclePriceException;
  if (!e || (e === "disaster" && isPre2023(date) && input.acquiredBy !== "corporation")) return undefined;
  return VEHICLE_PRICE_EXCEPTION_LABEL[e];
}

/** 유상승계취득 — 사실상취득가격, 신고가액이 시가표준액보다 적으면 시가표준액(예외 사유가 있으면 사실상취득가격) */
export function vehicleOnerousTaxBase(input: VehicleInput & { reportedPrice: number }, standardValue: number, date?: string): TaxBaseResult {
  const price = input.reportedPrice;
  const legalBasis = isPre2023(date) ? ACQUISITION.TAX_BASE : L.VEHICLE_TAX_BASE;
  const result = (r: Pick<TaxBaseResult, "method" | "taxBase" | "formulaNote"> & Partial<TaxBaseResult>): TaxBaseResult => ({
    rawTaxBase: r.taxBase, legalBasis, warnings: [], ...r,
  });
  const exchange = input.acquisitionCause === "exchange"
    ? [`교환으로 취득한 물건은 과세표준을 따로 정합니다(${L.SPECIAL_ONEROUS_TAX_BASE}) — 이 계산은 신고가액과 시가표준액만 견주었으므로 확인 필요입니다.`]
    : [];

  if (standardValue <= 0) {
    return result({
      method: "actual_price", taxBase: price, formulaNote: `신고가액 (${NO_ROUNDING})`,
      warnings: [...exchange, ...(exceptionText(input, date) ? [] : [
        `시가표준액이 입력되지 않아 신고가액 ${won(price)}으로 계산했습니다 — 차량·기계장비는 신고가액이 시가표준액보다 적으면 시가표준액이 과세표준이므로(${legalBasis}) 확인 필요입니다.`,
      ])],
    });
  }
  if (price <= 0) {
    return result({ method: "standard_value", taxBase: standardValue, formulaNote: `시가표준액 — 신고가액 없음 (${NO_ROUNDING})`, warnings: exchange });
  }
  if (price >= standardValue) {
    return result({ method: "actual_price", taxBase: price, formulaNote: `신고가액 (${NO_ROUNDING})`, warnings: exchange });
  }
  const why = exceptionText(input, date);
  if (why) {
    return result({
      method: "actual_price", taxBase: price, formulaNote: `사실상취득가격 (${NO_ROUNDING})`,
      legalBasis: isPre2023(date) ? ACQUISITION.TAX_BASE : L.VEHICLE_PRICE_EXCEPTION,
      warnings: [...exchange, `신고가액 ${won(price)}이 시가표준액 ${won(standardValue)}보다 적지만 「${why}」에 해당하여 사실상취득가격을 과세표준으로 했습니다${isPre2023(date) ? "" : `(${L.VEHICLE_PRICE_EXCEPTION})`}.`],
    });
  }
  return result({
    method: "standard_value", taxBase: standardValue,
    formulaNote: `시가표준액 — 신고가액 ${won(price)}이 시가표준액보다 적음 (${NO_ROUNDING})`,
    warnings: [
      ...exchange,
      `신고가액 ${won(price)}이 시가표준액 ${won(standardValue)}보다 적어 시가표준액을 과세표준으로 했습니다(${legalBasis}).`,
      ...(input.vehiclePriceException === "disaster"
        ? ["2022.12.31. 이전 취득은 재해 등으로 값이 떨어진 중고라도 법인장부로 취득가격이 증명되는 경우에만 사실상취득가격을 인정했습니다."]
        : []),
    ],
  });
}

/** 무상취득 — 시가표준액 */
export function vehicleGratuitousTaxBase(standardValue: number, date?: string): TaxBaseResult {
  const pre = isPre2023(date);
  const legalBasis = pre ? ACQUISITION.TAX_BASE : L.VEHICLE_TAX_BASE;
  const value = Math.max(0, standardValue);
  return {
    method: "standard_value", taxBase: value, rawTaxBase: value, legalBasis,
    formulaNote: `시가표준액 (${NO_ROUNDING})`,
    warnings: value === 0
      ? ["시가표준액이 입력되지 않아 과세표준이 0원입니다 — 차량·기계장비의 시가표준액을 입력하세요."]
      : [
          pre
            ? "차량·기계장비의 무상취득 — 시가표준액을 과세표준으로 했습니다. 2022.12.31. 이전 취득은 신고한 가액이 시가표준액보다 크면 그 가액이 과세표준이므로 확인 필요입니다."
            : `차량·기계장비의 무상취득은 시가인정액이 아니라 시가표준액이 과세표준입니다(${legalBasis}).`,
        ],
  };
}

/** 무상취득(증여·기부·부담부증여)은 시가표준액 없이 과세표준을 정할 수 없다 — ⑧⑫ 공용 술어. 상속은 물건과 관계없이 이미 막는다 */
export function vehicleTaxBaseIssue(p: { propertyType: string; acquisitionCause: string; standardValue?: number }): string | null {
  if (!isVehicleOrMachinery(p.propertyType) || !["gift", "donation", "burdened_gift"].includes(p.acquisitionCause)) return null;
  return (p.standardValue ?? 0) > 0 ? null : "차량·기계장비의 무상취득은 시가표준액으로 과세합니다 — 시가표준액을 입력하세요.";
}
