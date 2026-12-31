/**
 * ⑫ 필지 스키마 — 단건·주 자산(`transfer-tax-schema-base-shape.ts`)과 컴패니언(`transfer-tax-schema-companion.ts`) 공용 leaf.
 *
 * `transfer-tax-schema-sub.ts`에 두면 컴패니언 스키마가 되부르는 순환 import가 되어 모듈 초기화 때 `undefined`가 된다(실측 — 모든 요청이 예외).
 */
import { z } from "zod";

export const parcelSchema = z.object({
  id: z.string().min(1),
  acquisitionDate: z.string().date(),
  acquisitionMethod: z.enum(["actual", "estimated"]),
  acquisitionPrice: z.number().int().nonnegative().optional(),
  acquisitionArea: z.number().positive(),
  transferArea: z.number().positive(),
  standardPricePerSqmAtAcq: z.number().nonnegative().optional(),
  standardPricePerSqmAtTransfer: z.number().nonnegative().optional(),
  expenses: z.number().int().nonnegative().optional(),
  // ⑫ 필지별 자본적지출(§97①2호)·양도비(§97①3호) — §97② 단서 비교와 실가 필요경비. 종전에 없어 ④가 보낸 값이 침묵 strip됐다
  //   (엔진은 legacy `expenses`만 남아 0으로 계산 · 2026-12-23 실측 — 계획서 docs/00-pm/parcel-expense-strip.plan.md).
  capitalExpenditure: z.number().int().nonnegative().optional(),
  transferExpense: z.number().int().nonnegative().optional(),
  useDayAfterReplotting: z.boolean().optional(),
  replottingConfirmDate: z.string().date().optional(),
  // 환지 감환지/증환지 (소득세법 시행령 §162①9호 단서)
  entitlementArea: z.number().positive().optional(),
  allocatedArea: z.number().positive().optional(),
  priorLandArea: z.number().positive().optional(),
  // 공익수용 §164⑨ 1호 — 필지별 min[] 특례. 엔진이 게이트(수용·환산·2009.02.04) 판정.
  compensationPerSqm: z.number().int().nonnegative().optional(),
  compensationBasisStdPrice: z.number().int().nonnegative().optional(),
  // 소득세법 시행령 §163⑨ 단서 1호(필지별) — 1990.8.30. 전 상속·증여 실가 필지. 엔진이 자산 원인·날짜로 최종 게이트.
  inheritedSec164Value: z.number().int().nonnegative().optional(),
  inheritedIncidentalCost: z.number().int().nonnegative().optional(),
}).superRefine((p, ctx) => {
  if (p.acquisitionMethod === "estimated") {
    if (!p.standardPricePerSqmAtAcq || p.standardPricePerSqmAtAcq <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "환산취득가 방식: 취득시 ㎡당 기준시가 필수", path: ["standardPricePerSqmAtAcq"] });
    }
    if (!p.standardPricePerSqmAtTransfer || p.standardPricePerSqmAtTransfer <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "환산취득가 방식: 양도시 ㎡당 기준시가 필수", path: ["standardPricePerSqmAtTransfer"] });
    }
  } else {
    if (p.acquisitionPrice === undefined || p.acquisitionPrice <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "실가 방식: 취득가액 필수", path: ["acquisitionPrice"] });
    }
  }
  if (p.useDayAfterReplotting && !p.replottingConfirmDate) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "환지처분 공고일 입력 필요", path: ["replottingConfirmDate"] });
  }
  // 감환지(권리면적 > 교부면적)의 남은 토지는 환지 전 취득일 — 익일 의제는 늘거나 준 면적에만(§162①9호 단서)
  if (p.useDayAfterReplotting && (p.entitlementArea ?? 0) > (p.allocatedArea ?? Infinity)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["useDayAfterReplotting"],
      message: "감환지 필지의 취득일은 환지 전 토지의 취득일입니다(「소득세법 시행령」 제162조제1항제9호)",
    });
  }
  // 환지 면적 3필드 일관성 검증 — 일부만 제공되면 오류
  const ex = [p.entitlementArea, p.allocatedArea, p.priorLandArea];
  const providedCount = ex.filter((v) => v !== undefined).length;
  if (providedCount > 0 && providedCount < 3) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["entitlementArea"],
      message: "환지 면적은 권리·교부·종전 3필드 모두 입력하거나 모두 비워야 합니다",
    });
  }
});
