/**
 * 평가차액 행 계정과목별 계산 입력 스키마 — 여기 선언하지 않은 칸은 z.object가 조용히 지운다.
 * `satisfies`가 `AccountCalc`에 칸을 더하고 이 스키마를 빠뜨리면 타입 오류로 알린다. 필수 여부·문구는 `accountCalcIssue`가 맡는다.
 */
import { z } from "zod";
import { ACCOUNT_CALC_KINDS, type AccountCalc } from "@/lib/tax-engine/property-valuation/account-valuation";

const amount = z.number().int().nonnegative().optional();
const decimal = z.number().nonnegative().optional();

export const accountCalcSchema = z.object({
  kind: z.enum(ACCOUNT_CALC_KINDS),
  principal: amount,
  accruedInterest: amount,
  withholdingTax: amount,
  uncollectible: amount,
  schedule: z.array(z.object({ recoverDate: z.string(), amount: z.number().int().nonnegative() })).max(100).optional(),
  termUndetermined: z.boolean().optional(),
  contentChanged: z.boolean().optional(),
  jibun: z.string().optional(),
  area: decimal,
  unitPrice: amount,
  standardValue: amount,
  useLocalStandard: z.boolean().optional(),
  localStandardValue: amount,
  replacementCost: amount,
  depreciation: amount,
  saleAmount: amount,
  progressPct: decimal,
  acquisitionCost: amount,
  futureIncomeValue: amount,
  foreignAmount: decimal,
  exchangeRate: decimal,
  recognizedPrior: amount,
  recognizedCurrent: amount,
  rentalValue: amount,
  securedAmount: amount,
} satisfies Record<keyof AccountCalc, z.ZodTypeAny>);
