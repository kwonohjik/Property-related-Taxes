/**
 * 재개발 완공APT × 다주택 중과(명부 있음) 엔진 harness — P-03-c (MHS2612-MS-20).
 * 계산기 경로(`calculateTransferTax` — STEP 0.5 · fallback)를 mock 세율로 직접 부른다. 한시 유예 mock은 `suspended_until: 2026-05-09`다.
 */
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { makeMockRatesWithHouseEngine, makeHouseInfo, baseTransferInput } from "../../tax-engine/_helpers/mock-rates";
import type { RedevelopmentInfo } from "@/lib/tax-engine/types/transfer-redevelopment.types";

export const D = (s: string) => new Date(s);
export const rates = makeMockRatesWithHouseEngine();
{
  const k = "transfer:surcharge:_default" as never;
  const e = rates.get(k) as unknown as Record<string, unknown>;
  rates.set(k, { ...e, specialRules: { surcharge_suspended: true, suspended_types: ["multi_house_2", "multi_house_3plus"], suspended_until: "2026-05-09" } } as never);
}

export type Kind = "succ" | "land" | "house";
export interface Cell {
  acq: string;
  completion?: string;
  transfer: string;
  approval?: string;
  hh?: boolean;
  roster?: boolean;
  bldg?: string;
}
export function mk(kind: Kind, p: Cell): TransferTaxInput {
  const redev = {
    subject: "apt",
    approvalLawBasis: "urban_renovation_art_74",
    approvalDate: D(p.approval ?? "2017-06-01"),
    rightsValue: 900_000_000,
    settlementDirection: "pay",
    settlementAmount: 100_000_000,
    preApprovalExpenses: 0,
    postApprovalExpenses: 0,
    originalAssetType: kind === "land" ? "land" : "housing",
    ...(p.completion ? { completionDate: D(p.completion) } : {}),
    ...(kind === "succ" ? { isSuccessorMember: true } : {}),
    ...(p.bldg ? { householdBuilding: { acquisitionDate: D(p.bldg) } } : {}),
  } as RedevelopmentInfo;
  const sell = makeHouseInfo("sell", { acquisitionDate: D(p.acq) });
  return baseTransferInput({
    propertyType: "redevelopment_apt",
    transferPrice: 1_500_000_000,
    transferDate: D(p.transfer),
    acquisitionDate: D(p.acq),
    acquisitionPrice: 400_000_000,
    expenses: 0,
    useEstimatedAcquisition: false,
    isOneHousehold: p.hh ?? true,
    householdHousingCount: 3,
    isRegulatedArea: true,
    wasRegulatedAtAcquisition: true,
    residencePeriodMonths: 0,
    redevelopment: redev,
    ...(p.roster === false
      ? {}
      : {
          sellingHouseId: "sell",
          houses: [sell, makeHouseInfo("a", { acquisitionDate: D("2003-01-01") }), makeHouseInfo("b", { acquisitionDate: D("2004-01-01") })],
        }),
  });
}
export const run = (kind: Kind, p: Cell) => {
  const r = calculateTransferTax(mk(kind, p), rates);
  const m = r.multiHouseSurchargeEvaluation;
  return { r, m, rate: r.appliedRate, lthd: r.longTermHoldingDeduction, w: r.warnings ?? [] };
};
