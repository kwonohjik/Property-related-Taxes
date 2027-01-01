/**
 * §154⑧1호 통산 근거 줄 — 계산기 결과·인쇄의 「전체 계산 과정」에 싣는다.
 * 통산이 실제로 보유 기산일이 된 1세대1주택 비과세(전액·일부)에서만 낸다. 세액은 바꾸지 않는다.
 */
import { TRANSFER } from "../legal-codes";
import { describeOneHouseHoldingRequirement } from "../transfer-tax-exemption-holding";
import { resolveExemptionRequirementResidenceMonths } from "./residence-months";
import { selfRebuildAggregation } from "./self-rebuild-aggregation";
import type { CalculationStep } from "../types/transfer.types";

type Input = Parameters<typeof describeOneHouseHoldingRequirement>[0] & Parameters<typeof resolveExemptionRequirementResidenceMonths>[0];
type Rule = Parameters<typeof describeOneHouseHoldingRequirement>[1];

/** 결과 화면이 계산 단계 중에서 이 줄을 찾는 이름 — 다건 「건별 상세」는 단계를 골라 싣는다. */
export const SELF_REBUILD_BASIS_LABEL = "1세대1주택 보유·거주기간 — 헐린 주택 통산";

export function selfRebuildBasisStep(input: Input, rule: Rule): CalculationStep | undefined {
  const rebuild = selfRebuildAggregation(input);
  if (!rebuild) return undefined;
  const holding = describeOneHouseHoldingRequirement(input, rule);
  // 재기산 등으로 기산일이 더 늦으면 통산이 보유기간을 정하지 않는다
  if (holding.startDate.getTime() !== rebuild.holdingStart.getTime()) return undefined;
  const construction = input.selfRebuiltHouse!.originalMember ? "공사기간 포함" : "공사기간 제외";
  // 용도변경 주택은 거주를 통산하지 않는다(`resolveExemptionResidenceMonths`)
  const rebuiltMonths = input.nonHousingToHousingConversion ? 0 : rebuild.residenceMonths;
  const residence = rebuiltMonths > 0 ? ` · 거주기간 ${resolveExemptionRequirementResidenceMonths(input)}개월(헐린 주택 거주 ${rebuiltMonths}개월 포함)` : "";
  return {
    label: SELF_REBUILD_BASIS_LABEL,
    formula:
      `헐기 전 주택 취득일 ${rebuild.previousAcquisitionDate.toISOString().slice(0, 10)}부터 헐린 주택과 다시 지은 주택의 기간을 합산했습니다 — ` +
      `보유기간 ${holding.years}년 ${holding.months}개월(${construction})${residence}. 장기보유특별공제와 세율의 취득일은 바뀌지 않습니다.`,
    amount: 0,
    legalBasis: `${TRANSFER.ONE_HOUSE_REQUIREMENT}⑧1호`,
  };
}
