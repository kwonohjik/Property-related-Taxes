/**
 * §45의3 일감몰아주기 — 별지 제10호의3서식 재현용 echo 빌더.
 * 계획서: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md 부록 A §B-0·§G 단계 1.
 *
 * 순수 복사다 — 계산 결과를 바꾸지 않고, 계산에 쓴 입력을 서식 칸에 맞춰 결과에 싣는다.
 */
import type { RelatedCorpInput } from "./types";
import type { RcFormEcho } from "./related-corp-form-types";
import type { FracBig } from "./related-corp-ownership-graph";
import { reduceBig } from "./related-corp-ownership-graph";

export function buildRcFormEcho(input: RelatedCorpInput, relatedSales: number): RcFormEcho {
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
    },
  };
}

/**
 * BigInt 분수 → 정확한 `{numer, denom}`(number). 약분 후에도 안전정수를 넘으면 `undefined` —
 * `toNumberFrac`처럼 근사값으로 내리지 않는다(서식 칸이 «정확 분수»를 주장하므로 모르면 비운다).
 */
export function exactNumberFrac(f: FracBig): { numer: number; denom: number } | undefined {
  const r = reduceBig(f.numer, f.denom);
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  return r.numer <= max && r.denom <= max ? { numer: Number(r.numer), denom: Number(r.denom) } : undefined;
}
