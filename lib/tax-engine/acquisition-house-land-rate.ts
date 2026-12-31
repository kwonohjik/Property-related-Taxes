/**
 * 주택의 부속토지만 유상취득 — 세율 구간의 전체 주택 환산과 건물 소유자 예외(§11④).
 *
 * 부속토지만 취득해도 §11①8호 주택이라, 구간은 지분 취득과 같은 §11①8호 후단 산식
 * (취득가액 × 전체 주택 시가표준액 ÷ 취득분 시가표준액)으로 본다(조세심판원 조심 2018지1975).
 * 부속토지의 지분만 취득해도 취득분 시가표준액에 지분이 이미 들어 있어 이 환산 하나만 한다.
 */
import { ACQUISITION } from "./legal-codes";
import { ACQUISITION_HOUSE_LAND as L } from "./legal-codes/acquisition-house-land";
import { houseLandBasis } from "./acquisition-low-price";
import { isHousingShareBasisInForce } from "./acquisition-housing-rate-era";
import { safeMultiplyThenDivide } from "./tax-utils";
import type { AcquisitionTaxInput } from "./types/acquisition.types";

export interface HouseLandRate {
  /** §11④ — §11①8호를 적용하지 않는다 */
  buildingOwner: boolean;
  /** 세율 구간 판정에 쓰는 전체 주택 가액. 환산하지 않으면 undefined */
  rateBasis?: number;
  warnings: string[];
  legalBasis: string[];
}

/** §11①8호 유상거래 — 부담부증여는 채무분이 유상이다 */
const ONEROUS = ["purchase", "exchange", "auction", "in_kind_investment", "burdened_gift"];

export function isHouseLandBuildingOwnerInForce(acquisitionDate: string | undefined): boolean {
  return acquisitionDate === undefined || acquisitionDate.slice(0, 10) >= L.BUILDING_OWNER_FROM;
}

export function resolveHouseLandRate(
  input: Pick<AcquisitionTaxInput, "propertyType" | "isHouseLandOnly" | "isHouseLandBuildingOwner" | "standardValue" | "wholeHouseStandardValue">,
  args: { acquisitionCause: string; acquisitionDate: string | undefined; taxBase: number },
): HouseLandRate | undefined {
  if (input.propertyType !== "housing" || !input.isHouseLandOnly || !ONEROUS.includes(args.acquisitionCause)) return undefined;
  const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

  if (input.isHouseLandBuildingOwner && isHouseLandBuildingOwnerInForce(args.acquisitionDate)) {
    return {
      buildingOwner: true,
      warnings: [
        `신축·증축한 주택의 건물 소유자(배우자·직계존비속 포함)가 그 부속토지를 취득 — ${L.BUILDING_OWNER_EXCLUSION}에 따라 주택 유상거래 세율(§11①8호)을 적용하지 않고 4%(§11①7호나목)를 적용합니다. ` +
          `다주택·법인 중과에 해당하면 부속토지만 취득해도 주택 취득으로 보는 괄호(${ACQUISITION.MULTI_HOUSE_SURCHARGE})에 따라 중과세율을 적용합니다 — 이 경우를 직접 답한 해석례를 찾지 못해 확인 필요입니다.`,
      ],
      legalBasis: [L.BUILDING_OWNER_EXCLUSION],
    };
  }

  const basis = isHousingShareBasisInForce(args.acquisitionDate) ? houseLandBasis(input) : undefined;
  if (!basis) return undefined;
  const rateBasis = safeMultiplyThenDivide(args.taxBase, basis.whole, basis.part);
  return {
    buildingOwner: false,
    rateBasis,
    warnings: [
      `주택의 부속토지만 취득 — 주택 세율 구간은 취득가액 ${won(args.taxBase)}에 전체 주택 시가표준액 ${won(basis.whole)} ÷ 부속토지 시가표준액 ${won(basis.part)}을 곱한 ${won(rateBasis)}(전체 주택 기준)으로 판정했습니다(${ACQUISITION.HOUSING_SHARE_RATE_BASIS} 산식 · 조세심판원 조심 2018지1975). ` +
        `건물과 부속토지를 함께 취득해 전체 가액이 정해지는 경우에는 이 환산을 하지 않습니다.`,
    ],
    legalBasis: [ACQUISITION.HOUSING_SHARE_RATE_BASIS],
  };
}
