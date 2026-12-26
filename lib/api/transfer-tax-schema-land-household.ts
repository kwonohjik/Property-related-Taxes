/**
 * ⑫·⑭ 나중 취득 부수토지를 증여·상속으로 받은 **동일세대** 사실(`landSameHousehold`) — 단건·다건·함께 양도 공용.
 *
 * 「동일세대」로 확인된 경우에만 온다(없으면 엔진은 토지 취득일 그대로 판정). 거주요건 판정에만 쓴다 — `lib/tax-engine/later-land-residence.ts`.
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §9.
 */
import { z } from "zod";
import { toDate } from "./date-coerce";
import type { LandSameHousehold } from "@/lib/tax-engine/later-land-residence";

export const landSameHouseholdShape = {
  landSameHousehold: z
    .object({
      /** 질문한 원인 — 토지 취득원인과 같아야 한다(refine) */
      cause: z.enum(["gift", "inheritance"]),
      /** 증여자·피상속인이 그 토지를 취득한 날 */
      basisDate: z.string().date(),
      /** [기준일, 양도일]의 거주 겹침 개월 — 구간 입력일 때만 */
      residenceMonths: z.number().int().nonnegative().optional(),
      /** 법정동코드가 없을 때만 읽는 기준일의 조정대상지역 여부 */
      wasRegulatedAtBasisDate: z.boolean().optional(),
    })
    .optional(),
} as const;

type Wire = z.infer<typeof landSameHouseholdShape.landSameHousehold>;

/**
 * 원인과 날짜의 모순을 막는다. 토지 취득원인 = `landAcquisitionCause`(분리취득 주택) ?? `acquisitionCause`(부수토지 카드),
 * 토지 취득일 = `landAcquisitionDate` ?? 카드의 증여 등기접수일 ?? `acquisitionDate`.
 */
export function refineLandSameHousehold(
  d: {
    landSameHousehold?: Wire;
    landAcquisitionCause?: string;
    acquisitionCause?: string;
    landAcquisitionDate?: string;
    acquisitionDate?: string;
    carryoverTaxation?: unknown;
  },
  ctx: z.RefinementCtx,
  prefix: (string | number)[] = [],
) {
  const household = d.landSameHousehold;
  if (!household) return;
  const issue = (message: string) => ctx.addIssue({ code: "custom", path: [...prefix, "landSameHousehold"], message });
  const landCause = d.landAcquisitionCause ?? d.acquisitionCause;
  const causeMatches = household.cause === "inheritance" ? landCause === "inheritance" : landCause === "gift" || landCause === "carryover_gift";
  if (!causeMatches) issue(`토지를 ${household.cause === "gift" ? "증여" : "상속"}받은 경우에만 그 세대 사실(landSameHousehold)을 보낼 수 있습니다`);
  const landDate = d.landAcquisitionDate ?? (d.carryoverTaxation as { giftRegistryDate?: string } | undefined)?.giftRegistryDate ?? d.acquisitionDate;
  if (landDate && household.basisDate >= landDate)
    issue(`토지 ${household.cause === "gift" ? "증여자 취득일은 증여일" : "피상속인 취득일은 상속개시일"}보다 이전이어야 합니다`);
}

/** ⑭ 와이어 → 엔진(Date 변환) */
export function toEngineLandSameHousehold(w: Wire): LandSameHousehold | undefined {
  return w ? { ...w, basisDate: toDate(w.basisDate, "landSameHousehold.basisDate") } : undefined;
}
