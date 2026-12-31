/**
 * ⑤⑧④ 다주택 중과 판정 메뉴 ⑤ 세부담 시뮬레이션 입력 — 지원 범위 술어 · 입력 검증 · 본문(계획서 §4.7 · D8 · P8).
 *
 * 입력(취득가액·필요경비 합계)은 판정 **사실**이 아니라 store의 중과 슬롯(`simulationInput`)에 둔다 — 공유 폼(`formData`)에 두면
 * 칸을 고칠 때마다 두 판정 메뉴의 결과가 함께 무효화되고, 계산기 넘기기가 계산기의 필요경비 칸 구조(자본적지출·양도비 분리)와 엇갈린다.
 */
import { parseAmount } from "./number-parse";
import { judgmentDemolishedStatusRuleApplies } from "./one-house-demolished";
import { judgmentUsageChangedStatusRuleApplies } from "./one-house-usage-changed";
import { judgmentSimulationOwnershipRatio } from "./judgment-ownership-share";
import { DEEMED_ACQUISITION_DATE } from "./transfer-163-9-base-date";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes/transfer-redevelopment";
import { NON_RESIDENT_EXCLUSION_TEXT } from "@/lib/tax-engine/data/non-resident-exclusion-era";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

export interface SurchargeSimulationInputForm {
  acquisitionPrice: string;
  /** 필요경비 합계(자본적지출액 + 양도비) — 비우면 0 */
  expenses: string;
}

export function createInitialSurchargeSimulationInput(): SurchargeSimulationInputForm {
  return { acquisitionPrice: "", expenses: "" };
}

/** MHS2612-MS-37 — 주택 전환 고지에 쓰는 ⑤ 입력 이름 */
export const SIMULATION_INPUT_SWAP_LABEL = "세부담 시뮬레이션 취득가액·필요경비";

/** MHS2612-MS-37 — 취득가액이나 필요경비가 공백 아닌 문자열로 들어 있는가(전환이 비울 입력이 있는가) */
export function hasSimulationInput(input: SurchargeSimulationInputForm): boolean {
  return input.acquisitionPrice.trim() !== "" || input.expenses.trim() !== "";
}

/** 상속·증여 취득 — ⑤가 이 술어와 route 응답(`not_purchase_housing` — 본문에 보이는 원인만 다시 확인한다)에 같은 문장을 쓴다 */
export const SIMULATION_NOT_PURCHASE_HOUSING_TEXT =
  "상속·증여로 취득한 주택은 취득가액과 보유기간을 정하는 방식이 달라 이 화면에서 계산하지 않습니다 — 양도세 계산기에서 확인하세요.";

/** MHS2612-MS-17 — 비거주자: 계산기 엔진은 거주자 기준으로 계산하므로 이 화면도 세액을 비교하지 않는다. 배제 범위는 `NON_RESIDENT_EXCLUSION_TEXT`(엔진 data)가 정본이다. */
export const SIMULATION_NON_RESIDENT_TEXT =
  NON_RESIDENT_EXCLUSION_TEXT +
  "이 화면은 거주자 기준으로 계산하므로 세액을 비교하지 않습니다 — 양도세 계산기도 비거주자 기준으로는 계산하지 않으니 세액은 따로 확인하세요.";

/** MHS2612-MS-17 — 잔금 전 멸실 특약(2022.12.20. 이후 계약)은 양도 대상을 토지로 본다. */
export const SIMULATION_DEMOLISHED_TEXT =
  "잔금 전 멸실 특약(2022.12.20. 이후 계약)은 양도 대상을 토지로 보아 주택 세액을 비교하지 않습니다 — 양도세 계산기에서 양도 대상을 「단순토지」로 입력해 확인하세요(비사업용 토지 여부는 확인 필요).";

/** 잔금 전 용도변경 특약(2022.10.21. 이후 계약)은 다주택 중과 판정에서 양도일 현재 주택이 아닌 건물의 양도로 본다(재산세제과-1322 · SR1225-08 — 계약 시기별 계산기 안내). */
export const SIMULATION_USAGE_CHANGED_TEXT =
  "잔금 전 용도변경 특약(2022.10.21. 이후 계약)은 양도 대상을 주택이 아닌 건물로 보아 주택 세액을 비교하지 않습니다 — 2022.10.21.~2025.2.27. 계약은 양도세 계산기에서 양도 대상을 「상업용건물·오피스텔」로 입력해 확인하세요. " +
  "2025.2.28. 이후 계약은 1세대 1주택 비과세와 장기보유특별공제 표2를 매매계약일 현황(주택)으로, 다주택 중과를 양도일 현황으로 판정해 계산기 한 번으로는 두 기준을 함께 계산할 수 없습니다(확인 필요).";

/** SR1225-11 — 의제취득일(1985.1.1.) 전 매수: ⑤에는 취득가액 한 칸뿐이라 의제취득일 현재 가액과 비교하지 못한다. */
export const SIMULATION_PRE_DEEMED_TEXT =
  `1985.1.1. 전에 산 주택은 취득가액을 1985.1.1. 현재 가액으로 따로 정합니다(${TRANSFER.PRE_DEEMED_PURCHASE_MAX}). 이 화면은 그 계산을 하지 않으니 양도세 계산기에서 확인하세요.`;

/**
 * MHS2612-MS-27 — ⑤ 입력 카드의 고정 안내(O-23 안 A: 판정 폼에 원조합원 표식 칸을 두지 않는다).
 * 「계산하지 않는다」는 사실이 아니다 — 이 경로는 실제로 계산한다(status computed). 청산금 납부·수령 여부는 판정 폼이 모르므로 조건문으로 쓴다.
 * §166②는 「기존건물과 그 부수토지를 제공하고」 취득한 신축주택이라 「종전 주택을 낸 원조합원」 문장에만 조문을 단다(토지만 출자·승계조합원에게 붙이면 귀속 오류).
 */
export const SIMULATION_REDEV_MEMBER_NOTICE =
  `재개발·재건축 조합원으로 받은 신축주택이면 이 화면의 결과가 맞지 않을 수 있습니다 — 종전 주택을 조합에 낸 원조합원이 청산금을 내거나 받았으면 관리처분계획 인가 전후로 양도차익과 장기보유특별공제 보유기간을 나눠 계산합니다(${REDEVELOPMENT.APT_PAY}·${REDEVELOPMENT.APT_RECEIVE}·${REDEVELOPMENT.LTHD_PERIOD}). 양도세 계산기의 재개발 입력으로 확인하세요.`;

/** MHS2612-MS-28 — 미등기 양도 ⑤ 안내: 엔진 T-1이 중과 분기 전에 70%로 끝내 A와 B가 같다 */
export const SIMULATION_UNREGISTERED_NOTICE =
  `미등기 양도라 70% 단일세율(${TRANSFER.UNREGISTERED_SURCHARGE})·기본공제 없음(${TRANSFER.BASIC_DEDUCTION_UNREGISTERED_EXCLUSION})으로 계산해 A와 B가 같게 나옵니다.`;

/**
 * D8 — 매매로 취득한 주택만 계산한다. 상속·증여 취득은 취득가액 산정(§163⑨ 평가액 등)과 보유기간 기산이 달라 이 화면의 두 칸으로 계산하면
 * 틀린 세액이 나온다. 조합원입주권 양도는 판정 범위 밖이다(§104⑦은 주택 양도).
 */
export function surchargeSimulationUnsupportedReason(form: OneHouseJudgmentFormData): string | null {
  const primary = form.assets?.[0];
  if (!primary || primary.assetKind !== "housing") {
    return "조합원입주권 양도는 다주택 중과 대상이 아니라 비교할 세액이 없습니다.";
  }
  if (primary.acquisitionCause !== "purchase") {
    return SIMULATION_NOT_PURCHASE_HOUSING_TEXT;
  }
  // MHS2612-MS-17 — 서버(`surcharge-simulation.ts`)와 같은 순서: 주택 아님 → 상속·증여 → 비거주자 → 멸실 → 용도변경 → 의제취득일 전(SR1225-11)
  if (form.transferorNonResident === true) return SIMULATION_NON_RESIDENT_TEXT;
  if (judgmentDemolishedStatusRuleApplies(form)) return SIMULATION_DEMOLISHED_TEXT;
  if (judgmentUsageChangedStatusRuleApplies(form, "surcharge")) return SIMULATION_USAGE_CHANGED_TEXT; // SR1225-08 — 중과 메뉴 술어
  if (primary.acquisitionDate && primary.acquisitionDate < DEEMED_ACQUISITION_DATE) return SIMULATION_PRE_DEEMED_TEXT;
  return null;
}

/** ⑧ — 취득가액은 필수(0 불가). 필요경비는 비우면 0 */
export function surchargeSimulationInputError(input: SurchargeSimulationInputForm): string | null {
  return parseAmount(input.acquisitionPrice) > 0 ? null : "취득가액(실지거래가액)을 입력하세요.";
}

/**
 * ④ 본문의 `simulation` 블록.
 * MHS2612-MS-26 — 공동명의면 `ownershipRatio`를 더한다. 금액은 100% 기준 그대로 보낸다(계산기 규약 — route가 지분율을 곱한다).
 */
export function toSurchargeSimulationPayload(
  input: SurchargeSimulationInputForm,
  form: OneHouseJudgmentFormData,
): { acquisitionPrice: number; expenses: number; ownershipRatio?: number } {
  const ownershipRatio = judgmentSimulationOwnershipRatio(form.assets?.[0]);
  return {
    acquisitionPrice: parseAmount(input.acquisitionPrice),
    expenses: parseAmount(input.expenses),
    ...(ownershipRatio !== undefined ? { ownershipRatio } : {}),
  };
}
