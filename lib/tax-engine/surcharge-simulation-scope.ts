/**
 * 다주택 중과 판정 메뉴 ⑤ 세부담 시뮬레이션이 계산하지 않는 구성 — 서버 계산(`surcharge-simulation.ts`)과 ④ 단기 보유 줄(`shortTermRateNote`)이
 * 같은 함수를 쓴다(SR1225-62 — 계산하지 않는 ⑤를 가리키지 않는다).
 *
 * 사유 순서는 화면 술어(`lib/calc/surcharge-simulation-input.ts` `surchargeSimulationUnsupportedReason`)와 같다:
 * 주택 아님 → 상속·증여 → 비거주자 → 멸실 → 용도변경 → 의제취득일 전.
 */
import { isDemolishedLandSale } from "./data/demolished-before-balance-era";
import { isUsageChangedNonHouseSaleForSurcharge } from "./data/usage-changed-before-balance-era";
import { DEEMED_ACQUISITION_DATE } from "./types/inheritance-acquisition.types";
import type { TransferTaxInput } from "./types/transfer.types";

export type SurchargeSimulationUnsupported =
  | "not_purchase_housing"
  | "non_resident"
  | "demolished_before_balance"
  | "usage_changed_before_balance"
  | "pre_deemed_purchase";

export function surchargeSimulationUnsupported(input: TransferTaxInput): SurchargeSimulationUnsupported | null {
  if (input.propertyType !== "housing" || (input.acquisitionCause ?? "purchase") !== "purchase") return "not_purchase_housing";
  // MHS2612-MS-17 — 판정 메뉴 전용 사실. 계산기 엔진은 두 사실을 읽지 않아 거주자 1세대1주택 비과세·장특 표2로 계산하므로 세액이 과소다.
  if (input.transferorNonResidentAtTransfer === true) return "non_resident";
  if (isDemolishedLandSale(input)) return "demolished_before_balance";
  if (isUsageChangedNonHouseSaleForSurcharge(input)) return "usage_changed_before_balance"; // SR1225-08 — 중과 판정 메뉴 전용 술어(2022.10.21. 이후 계약 전부)
  // SR1225-11 — 취득가액 한 칸으로는 영 §176조의2④(의제취득일 현재 가액과 비교)를 계산하지 못한다.
  if (input.acquisitionDate.getTime() < DEEMED_ACQUISITION_DATE.getTime()) return "pre_deemed_purchase";
  return null;
}
