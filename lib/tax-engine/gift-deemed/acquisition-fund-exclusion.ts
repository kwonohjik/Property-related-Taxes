/**
 * §45 증여추정 배제기준 — 「상속세 및 증여세 사무처리규정」§42① (법 §45③ · 상증령 §34②).
 *
 * 10년 이내 주택·기타재산 취득가액과 채무상환금액이 **각각** 기준에 미달하고, 합계도 총액한도에
 * 미달해야 배제한다. 합계에는 이번 취득(상환) 금액을 포함한다.
 */
import type { AcquisitionFundPresumptionInput } from "./types";

type AgeBand = "under30" | "age30to39" | "age40plus";
type Category = "house" | "other" | "debt" | "total";

/** 사무처리규정 §42① 【증여추정배제기준】(훈령 제2760호) — 12칸을 2026-12-03 법제처 원문 화면과 대조했다 */
const LIMITS: Record<AgeBand, Record<Category, number>> = {
  under30: { house: 50_000_000, other: 50_000_000, debt: 50_000_000, total: 100_000_000 },
  age30to39: { house: 150_000_000, other: 50_000_000, debt: 50_000_000, total: 200_000_000 },
  age40plus: { house: 300_000_000, other: 100_000_000, debt: 50_000_000, total: 400_000_000 },
};

/** 훈령 제2382호 시행일 — 그 전 취득·상환분의 기준표는 확인하지 못해 적용하지 않는다 */
const CRITERIA_EFFECTIVE = Date.UTC(2020, 6, 20);

const LABELS: Record<Category, string> = {
  house: "주택 취득가액",
  other: "기타재산 취득가액",
  debt: "채무상환금액",
  total: "총액한도 (합계)",
};

export interface FundExclusionRow {
  category: Category;
  label: string;
  amount: number; // 10년 합계 (이번 건 포함)
  limit: number;
  below: boolean;
}

export interface FundExclusionJudgment {
  /** not_judged=입력 없음 · before_criteria=2020.7.20. 전 · excluded=배제 · not_excluded=기준 이상 */
  status: "not_judged" | "before_criteria" | "excluded" | "not_excluded";
  rows?: FundExclusionRow[];
}

export function judgeFundExclusion(input: AcquisitionFundPresumptionInput): FundExclusionJudgment {
  const check = input.exclusionCheck;
  if (!check) return { status: "not_judged" };
  const current = input.subType === "debt_repayment" ? "debt" : check.assetClass;
  if (!current) return { status: "not_judged" };
  if (check.acquisitionDate.getTime() < CRITERIA_EFFECTIVE) return { status: "before_criteria" };

  const sums = {
    house: check.priorHouseAmount,
    other: check.priorOtherAmount,
    debt: check.priorDebtAmount,
  };
  sums[current] += input.acquisitionValue;
  const amounts: Record<Category, number> = { ...sums, total: sums.house + sums.other + sums.debt };

  const rows = (Object.keys(LABELS) as Category[]).map((category) => {
    const amount = amounts[category];
    const limit = LIMITS[check.ageBand][category];
    return { category, label: LABELS[category], amount, limit, below: amount < limit };
  });
  return { status: rows.every((r) => r.below) ? "excluded" : "not_excluded", rows };
}
