/** 회원권(시설물이용권) refine (14지점 ⑫) — ⑧과 같은 leaf `facilityRightIssues`가 판정한다. */
import { z } from "zod";
import { facilityRightIssues } from "@/lib/calc/stock-facility-right-issues";

export function refineFacilityRight(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  for (const i of facilityRightIssues(data)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: [i.field], message: i.message });
  }
}
