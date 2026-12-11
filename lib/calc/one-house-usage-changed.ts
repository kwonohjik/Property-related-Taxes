/**
 * 판정 메뉴 — 매매특약에 따른 잔금 전 주택 → 주택 외 용도 용도변경 사실의 ⑤(칸)·④(본문)·⑧(검증) 공용 게이트 (집행기준 89-154-3).
 *
 * 엔진: `lib/tax-engine/one-house/usage-changed-before-balance.ts` · 연혁 `data/usage-changed-before-balance-era.ts`.
 * 형제 축 `one-house-demolished.ts`(잔금 전 멸실)와 같은 구조다.
 */
import { toDate } from "@/lib/api/date-coerce";
import { isUsageChangedBalanceDateContract } from "@/lib/tax-engine/data/usage-changed-before-balance-era";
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

/** 매매계약일이 양도일 현황 판정 구간인가(2022-10-21 ~ 2025-02-27) — ⑧ 경고·⑤ 시뮬레이션이 읽는다. */
export function judgmentUsageChangedStatusRuleApplies(form: Form): boolean {
  return (
    judgmentUsageChangedDeclared(form) &&
    !!form.usageChangedBeforeBalanceContractDate &&
    isUsageChangedBalanceDateContract(toDate(form.usageChangedBeforeBalanceContractDate, "usageChangedBeforeBalanceContractDate"))
  );
}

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
  if (!judgmentUsageChangedStatusRuleApplies(form)) return [];
  if (menu === "surcharge") {
    return [{
      field: "usageChangedBeforeBalance",
      severity: "warning",
      message: `잔금 전 용도변경 특약(2022.10.21.~2025.2.27. 계약)이면 이 판정은 양도 대상을 주택이 아닌 건물로 보아 다주택 중과를 판정하지 않습니다 — 양도세 계산기로 넘기면 주택으로 다시 판정되니, ${CALCULATOR_INPUT_HINT}.`,
    }];
  }
  return [{
    field: "usageChangedBeforeBalance",
    severity: "warning",
    message: `잔금 전 용도변경 특약은 이 판정에만 반영됩니다 — 양도세 계산기로 넘기면 양도 대상이 주택으로 다시 판정되니, ${CALCULATOR_INPUT_HINT}.`,
  }];
}
