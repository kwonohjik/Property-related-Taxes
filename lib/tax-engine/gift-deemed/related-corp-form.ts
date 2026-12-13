/**
 * §45의3 일감몰아주기 — 별지 제10호의3서식 재현용 echo 빌더.
 * 계획서: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md 부록 A §B-0·§G 단계 1.
 *
 * 순수 복사다 — 계산 결과를 바꾸지 않고, 계산에 쓴 입력을 서식 칸에 맞춰 결과에 싣는다.
 */
import type { RelatedCorpInput } from "./types";
import type { RcFormEcho } from "./related-corp-form-types";
import type { RcFormScheduleCtx } from "./related-corp-form-schedules";
import { buildRcController, buildRcOwnership } from "./related-corp-form-schedules";

export { exactNumberFrac } from "./related-corp-form-schedules";

export function buildRcFormEcho(input: RelatedCorpInput, relatedSales: number, schedules: RcFormScheduleCtx): RcFormEcho {
  const ownership = buildRcOwnership(schedules);
  return {
    shared: {
      enterpriseSize: input.enterpriseSize,
      totalSales: input.totalSales,
      relatedSales,
      preTaxAdjOperatingIncome: input.preTaxAdjOperatingIncome,
      taxableIncome: input.taxableIncome,
      corporateTaxNet: input.corporateTaxNet,
      ...(input.distributableProfit !== undefined ? { distributableProfit: input.distributableProfit } : {}),
      ...(input.fiscalYearEndDate ? { fiscalYearEndDate: input.fiscalYearEndDate } : {}),
      controller: buildRcController(schedules),
      ...(ownership ? { ownership } : {}),
    },
  };
}
