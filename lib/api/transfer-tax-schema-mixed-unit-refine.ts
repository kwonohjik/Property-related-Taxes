/**
 * ⑫ 겸용주택 「건물의 구분(1동/1구)」 미선택 — Zod superRefine (「지방세법」 §106②).
 *
 * 판정은 **엔진 leaf 하나**(`isMixedBuildingUnitSelectionRequired`)다 — ⑧(`transfer-tax-validate-mixed-area.ts`)·엔진 가드와 같은 함수라 «⑧ 통과 ↔ ⑫ 400» 모순이 없다.
 * `transfer-tax-schema-mixed-metro-refine.ts`(수도권 여부)와 같은 모양이다 — 단건 + 함께 양도하는 겸용(`companionAssets[i]`).
 */
import { z } from "zod";
import {
  isMixedBuildingUnitSelectionRequired,
  MIXED_BUILDING_UNIT_REQUIRED_MESSAGE,
  MIXED_UNIT_GU_EXTENSION_DETAIL,
  mixedUnitGuHasWholeExcess,
} from "@/lib/tax-engine/mixed-use-building-unit-required";
import type { MixedMetroSource } from "@/lib/tax-engine/mixed-use-metro-required";
import { toOptionalDate } from "@/lib/api/date-coerce";

export function refineMixedBuildingUnitSelected(
  data: { propertyType?: string; transferDate: string; mixedUse?: unknown; companionAssets?: ReadonlyArray<unknown> },
  ctx: z.RefinementCtx,
): void {
  const transferDate = toOptionalDate(data.transferDate);
  const required = (m: unknown) => !!m && isMixedBuildingUnitSelectionRequired(m as MixedMetroSource, transferDate);
  // 1구 + 증축 — 엔진 가드(`assertUnitGuWithoutExtension`)와 같은 조건: 1구이고 전체 토지 기준 초과가 있을 때만.
  const extensionConflict = (m: unknown) => {
    const a = m as (MixedMetroSource & { houseExtension?: unknown }) | undefined;
    return !!a && a.buildingUnit === "gu" && !!a.houseExtension && mixedUnitGuHasWholeExcess(a, transferDate);
  };
  const check = (m: unknown, path: (string | number)[]) => {
    if (required(m)) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: MIXED_BUILDING_UNIT_REQUIRED_MESSAGE });
    else if (extensionConflict(m)) ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: `겸용주택: ${MIXED_UNIT_GU_EXTENSION_DETAIL}` });
  };
  if (data.propertyType === "mixed-use-house") check(data.mixedUse, ["mixedUse", "buildingUnit"]);
  (data.companionAssets ?? []).forEach((raw, i) => {
    const c = raw as { assetKind?: string; mixedUse?: unknown };
    if (c.assetKind === "mixed_use_house") check(c.mixedUse, ["companionAssets", i, "mixedUse", "buildingUnit"]);
  });
}
