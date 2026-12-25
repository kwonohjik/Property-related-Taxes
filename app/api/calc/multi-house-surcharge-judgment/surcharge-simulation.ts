/**
 * 세부담 시뮬레이션(D3c · D8) — 순수 함수(계획서 `multi-house-surcharge-judgment-menu.plan.md` §4.7 · P8).
 *
 * 실제 엔진(`calculateTransferTax`)을 두 번 부른다(T4 — 근사 산식은 MHS2612-MS-79로 제거):
 * - A = 판정과 같은 엔진 입력 + 취득가액·필요경비
 * - B = A 입력 + `forceNoMultiHouseSurcharge: true` — 중과가 애초에 없는 세대 구성의 세액(T3 · 술어 최상단 게이트)
 *
 * 지원 범위(D8)는 매매로 취득한 주택을 실지거래가액으로 계산하는 경우다. 취득 원인은 화면이 막는다(`surchargeSimulationUnsupportedReason`) —
 * 판정 본문은 상속·증여 사실이 다 갖춰졌을 때만 원인을 실으므로, 여기서는 본문에 보이는 원인과 자산 종류만 다시 확인한다.
 * 연간 기본공제는 이 양도에 처음 쓰는 것으로 본다(판정 본문 `annualBasicDeductionUsed: 0`).
 */
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { isDemolishedLandSale } from "@/lib/tax-engine/data/demolished-before-balance-era";
import { isUsageChangedNonHouseSale } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { DEEMED_ACQUISITION_DATE } from "@/lib/tax-engine/types/inheritance-acquisition.types";
import type { TaxRatesMap } from "@/lib/db/tax-rates";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer-result.types";
import { mergeAmendment2027Notices } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";

export interface SurchargeSimulationInput {
  acquisitionPrice: number;
  /** 필요경비 합계(자본적지출액 + 양도비) */
  expenses: number;
  /** MHS2612-MS-26 — 공동명의 본인 지분율(0 초과 1 미만). 금액 3종은 100% 기준이고 여기서 곱한다. */
  ownershipRatio?: number;
}

/** 한쪽(A 또는 B)의 세액 — 엔진 결과 그대로 옮긴다(화면은 다시 계산하지 않는다) */
export interface SurchargeSimulationSide {
  /** 전액 비과세(§89①3호) — 세액 0 */
  isExempt: boolean;
  transferGain: number;
  longTermHoldingDeduction: number;
  longTermHoldingRate: number;
  basicDeduction: number;
  taxBase: number;
  /** 적용 세율(가산 포함) */
  appliedRate: number;
  /** 가산 세율 — 더하지 않았으면 null */
  surchargeRate: number | null;
  calculatedTax: number;
  reductionAmount: number;
  localIncomeTax: number;
  totalTax: number;
}

export type SurchargeSimulation =
  | {
      status: "computed";
      withSurcharge: SurchargeSimulationSide;
      withoutSurcharge: SurchargeSimulationSide;
      /** A − B (총 납부세액) */
      difference: number;
      /** A·B 계산에 닿는 개정 미반영 고지 — 엔진이 두 결과에 실은 것을 합친다. 없으면 키가 없다(세액 불변). */
      lawChangeNotices?: Amendment2027Notice[];
    }
  | { status: "unsupported"; reason: "not_purchase_housing" | "non_resident" | "demolished_before_balance" | "usage_changed_before_balance" | "pre_deemed_purchase" };

function sideOf(r: TransferTaxResult): SurchargeSimulationSide {
  return {
    isExempt: r.isExempt,
    transferGain: r.transferGain,
    longTermHoldingDeduction: r.longTermHoldingDeduction,
    longTermHoldingRate: r.longTermHoldingRate,
    basicDeduction: r.basicDeduction,
    taxBase: r.taxBase,
    appliedRate: r.appliedRate,
    surchargeRate: r.surchargeRate ? r.surchargeRate : null,
    calculatedTax: r.calculatedTax,
    reductionAmount: r.reductionAmount,
    localIncomeTax: r.localIncomeTax,
    totalTax: r.totalTax,
  };
}

export function runSurchargeSimulation(
  engineInput: TransferTaxInput,
  rates: TaxRatesMap,
  sim: SurchargeSimulationInput,
): SurchargeSimulation {
  if (engineInput.propertyType !== "housing" || (engineInput.acquisitionCause ?? "purchase") !== "purchase") {
    return { status: "unsupported", reason: "not_purchase_housing" };
  }
  // MHS2612-MS-17 — 판정 메뉴 전용 사실. 계산기 엔진은 두 사실을 읽지 않아 거주자 1세대1주택 비과세·장특 표2로 계산하므로 세액이 과소다.
  //   사유 순서는 화면 술어(`surchargeSimulationUnsupportedReason`)와 같다: 주택 아님 → 상속·증여 → 비거주자 → 멸실 → 용도변경 → 의제취득일 전.
  if (engineInput.transferorNonResidentAtTransfer === true) return { status: "unsupported", reason: "non_resident" };
  if (isDemolishedLandSale(engineInput)) return { status: "unsupported", reason: "demolished_before_balance" };
  if (isUsageChangedNonHouseSale(engineInput)) return { status: "unsupported", reason: "usage_changed_before_balance" };
  // SR1225-11 — 취득가액 한 칸으로는 영 §176조의2④(의제취득일 현재 가액과 비교)를 계산하지 못한다.
  if (engineInput.acquisitionDate.getTime() < DEEMED_ACQUISITION_DATE.getTime()) return { status: "unsupported", reason: "pre_deemed_purchase" };
  // MHS2612-MS-26 — 계산기 ④(`transfer-tax-api.ts`)와 같다: 양도가액·취득가액·필요경비 × 지분율, 12억 안분 분모는 주택 전체 가액.
  const r = sim.ownershipRatio;
  const input: TransferTaxInput =
    r === undefined
      ? { ...engineInput, acquisitionPrice: sim.acquisitionPrice, expenses: sim.expenses, useEstimatedAcquisition: false }
      : {
          ...engineInput,
          transferPrice: applyRatio(engineInput.transferPrice, r),
          totalPropertyTransferPrice: engineInput.transferPrice,
          // 계산기 ④ `ownershipRatio: ownershipRatioForDeduction`(transfer-tax-api.ts)의 거울 — 개산공제 등 엔진 내부 지분 분기용(MHS2612-MS-26)
          ownershipRatio: r,
          acquisitionPrice: applyRatio(sim.acquisitionPrice, r),
          expenses: applyRatio(sim.expenses, r),
          useEstimatedAcquisition: false,
        };
  const a = calculateTransferTax(input, rates);
  const b = calculateTransferTax({ ...input, forceNoMultiHouseSurcharge: true }, rates);
  const lawChangeNotices = mergeAmendment2027Notices([a.lawChangeNotices, b.lawChangeNotices]);
  return {
    status: "computed",
    withSurcharge: sideOf(a),
    withoutSurcharge: sideOf(b),
    difference: a.totalTax - b.totalTax,
    ...(lawChangeNotices ? { lawChangeNotices } : {}),
  };
}
