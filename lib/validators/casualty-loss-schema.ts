/**
 * 상속 재해손실공제(§23) 입력 스키마 — 손실은 별지 제6호서식 3.처럼 재산마다 받는다.
 * 재산 존재·중복·평가액 상한·재난 발생일은 루트 refine(`casualtyLossIssues`)이 ⑧과 같은 술어로 본다.
 */
import { z } from "zod";

export const casualtyLossSchema = z.object({
  items: z.array(
    z.object({
      estateItemId: z.string(),
      lossValue: z.number().int().nonnegative(),
      compensatedValue: z.number().int().nonnegative().optional(),
    }),
  ),
  disasterType: z.enum(["fire", "collapse", "explosion", "environmental", "natural", "other"]).optional(),
  disasterDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식")
    .optional(),
  isWithinFilingDeadline: z.boolean().optional(),
});
