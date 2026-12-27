/**
 * 판정 메뉴 — 매매특약에 따른 잔금 전 주택 → 주택 외 용도 용도변경 사실의 ⑤(칸)·④(본문)·⑧(검증) 공용 게이트 (집행기준 89-154-3).
 *
 * 엔진: `lib/tax-engine/one-house/usage-changed-before-balance.ts` · 연혁 `data/usage-changed-before-balance-era.ts`.
 * 형제 축 `one-house-demolished.ts`(잔금 전 멸실)와 같은 구조다.
 */
import { toDate } from "@/lib/api/date-coerce";
import { isUsageChangedBalanceDateContract } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { isUsageChangedContractDateRuleContract } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { USAGE_CHANGED_BALANCE_DATE_RULE_START } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import { judgmentSaleIsHousing, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import type { JudgmentMenu } from "./judgment-menu-flags";

type Form = Pick<
  OneHouseJudgmentFormData,
  | "usageChangedBeforeBalance"
  | "usageChangedBeforeBalanceContractDate"
  | "demolishedBeforeBalance"
  | "transferDate"
  | "assets"
>;

/** 칸이 열리는가 — 양도 대상이 주택일 때만. ⑤·④·⑧이 같은 술어를 쓴다. */
export function judgmentUsageChangedVisible(form: Pick<OneHouseJudgmentFormData, "assets">): boolean {
  return judgmentSaleIsHousing(form);
}

/** 선언이 유효한가 — 칸이 열려 있고 토글이 켜졌을 때. 숨은 뒤 남은 stale 값은 보내지 않는다. */
export function judgmentUsageChangedDeclared(form: Form): boolean {
  return judgmentUsageChangedVisible(form) && form.usageChangedBeforeBalance === true;
}

export function buildUsageChangedPayload(form: Form) {
  return judgmentUsageChangedDeclared(form) && form.usageChangedBeforeBalanceContractDate
    ? { usageChangedBeforeBalance: { contractDate: form.usageChangedBeforeBalanceContractDate } }
    : {};
}

/**
 * 매매계약일이 양도일 현황 판정 구간인가 — ⑧ 경고·⑤ 시뮬레이션이 읽는다.
 * 1세대1주택: 2022-10-21 ~ 2025-02-27. SR1225-08 (결정 Q-6) — 다주택 중과 판정 메뉴: 2022-10-21 이후 전부(엔진 `isUsageChangedNonHouseSaleForSurcharge`와 같은 선).
 */
export function judgmentUsageChangedStatusRuleApplies(form: Form, menu: JudgmentMenu = "one_house"): boolean {
  if (!judgmentUsageChangedDeclared(form) || !form.usageChangedBeforeBalanceContractDate) return false;
  const contract = toDate(form.usageChangedBeforeBalanceContractDate, "usageChangedBeforeBalanceContractDate");
  return menu === "surcharge" ? contract.getTime() >= USAGE_CHANGED_BALANCE_DATE_RULE_START.getTime() : isUsageChangedBalanceDateContract(contract);
}

/**
 * SR1225-08 — 2025.2.28. 이후 계약: 1세대1주택 비과세와 장기보유특별공제 표2는 매매계약일 현황(주택)으로, 다주택 중과는 양도일 현황으로 판정한다.
 * 다주택 중과 판정 결과(route)와 ⑧ 안내가 쓴다.
 */
export const USAGE_CHANGED_SURCHARGE_NO_RULING_NOTICE =
  `2025.2.28. 이후 계약은 1세대 1주택 비과세(${TRANSFER.ONE_HOUSE_REQUIREMENT}① 괄호)와 장기보유특별공제 표2(${TRANSFER.LONG_TERM_DEDUCTION_TABLE2_DECREE})를 매매계약일 현황으로 판정하지만, ` +
  `다주택 중과(${MULTI_HOUSE.SURCHARGE_RATE})에는 그런 규정이 없어 양도일(잔금청산일) 현황으로 판정했습니다(기획재정부 재산세제과-1322). 정면으로 정한 해석례를 찾지 못했습니다 — 확인이 필요합니다.`;

const CALCULATOR_TWO_STANDARDS_HINT =
  "양도세 계산기 한 번으로는 두 기준을 함께 계산할 수 없습니다 — 1세대 1주택 비과세와 장기보유특별공제 표2는 매매계약일 현황으로, 다주택 중과는 양도일 현황으로 판정합니다. 확인이 필요합니다";

type Issue = { field: string; message: string; severity: "error" | "warning" };

const CALCULATOR_INPUT_HINT = "계산기에서는 양도 대상을 「상업용건물·오피스텔」로 입력해 세액을 확인하세요";

/**
 * ⑧ — 토글을 켜면 매매계약일이 필수이고 양도일(잔금청산일)보다 뒤일 수 없다. 멸실 특약과 함께 켤 수 없다.
 * 양도일 기준 구간 계약이면 계산기 인계 경고를 더한다(판정 메뉴 전용 사실 — 계산기는 주택으로 다시 판정한다).
 */
export function usageChangedFieldIssues(form: Form, menu: JudgmentMenu = "one_house"): Issue[] {
  if (!judgmentUsageChangedDeclared(form)) return [];
  if (form.demolishedBeforeBalance === true) {
    return [{
      field: "usageChangedBeforeBalance",
      severity: "error",
      message: "잔금 전 멸실 특약과 용도변경 특약은 함께 선택할 수 없습니다 — 잔금청산일 현재 건물이 없으면 멸실, 주택 외 용도의 건물이 있으면 용도변경 하나만 고르세요.",
    }];
  }
  const date = form.usageChangedBeforeBalanceContractDate;
  if (!date) {
    return [{
      field: "usageChangedBeforeBalanceContractDate",
      severity: "error",
      message: "매매계약일을 입력하세요 — 계약 체결 시기(2022.10.21. 전 · 2022.10.21.~2025.2.27. · 2025.2.28. 이후)에 따라 양도물건 판정 기준일이 달라집니다.",
    }];
  }
  if (form.transferDate && date > form.transferDate) {
    return [{
      field: "usageChangedBeforeBalanceContractDate",
      severity: "error",
      message: "매매계약일이 양도일(잔금청산일)보다 뒤입니다.",
    }];
  }
  if (!judgmentUsageChangedStatusRuleApplies(form, menu)) return [];
  if (menu === "surcharge") {
    // SR1225-08 — 2025.2.28. 이후 계약은 계산기에 「상업용건물·오피스텔」로 넣으면 비과세 · 표2가 빠지고 주택으로 넣으면 중과가 붙는다
    const contractDateRule = isUsageChangedContractDateRuleContract(toDate(date, "usageChangedBeforeBalanceContractDate"));
    return [{
      field: "usageChangedBeforeBalance",
      severity: "warning",
      message: contractDateRule
        ? `잔금 전 용도변경 특약(2022.10.21. 이후 계약)이면 이 판정은 양도 대상을 주택이 아닌 건물로 보아 다주택 중과를 판정하지 않습니다. ${CALCULATOR_TWO_STANDARDS_HINT}.`
        : `잔금 전 용도변경 특약(2022.10.21. 이후 계약)이면 이 판정은 양도 대상을 주택이 아닌 건물로 보아 다주택 중과를 판정하지 않습니다 — 양도세 계산기로 넘기면 주택으로 다시 판정되니, ${CALCULATOR_INPUT_HINT}.`,
    }];
  }
  return [{
    field: "usageChangedBeforeBalance",
    severity: "warning",
    message: `잔금 전 용도변경 특약은 이 판정에만 반영됩니다 — 양도세 계산기로 넘기면 양도 대상이 주택으로 다시 판정되니, ${CALCULATOR_INPUT_HINT}.`,
  }];
}
