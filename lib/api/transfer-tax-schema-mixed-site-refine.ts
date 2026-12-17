/**
 * ⑫ 겸용주택 상가 부수토지 판정의 필수 입력 — Zod superRefine (「지방세법 시행령」 §101①2호·②).
 *
 * 판정은 **엔진 leaf**(`mixed-use-commercial-site-required.ts`)다 — ⑧(`transfer-tax-validate-mixed-area.ts`)·엔진 가드와 같은 함수라 «⑧ 통과 ↔ ⑫ 400» 모순이 없다.
 * `transfer-tax-schema-mixed-unit-refine.ts`(건물의 구분)와 같은 모양이다 — 단건 + 함께 양도하는 겸용(`companionAssets[i]`).
 */
import { z } from "zod";
import {
  isMixedCommercialBaseAreaRequired,
  isMixedCommercialStdPriceRequired,
  isMixedCommercialZoneRequired,
  MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE,
  MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE,
  MIXED_COMMERCIAL_ZONE_REQUIRED_MESSAGE,
  type MixedCommercialSiteSource,
} from "@/lib/tax-engine/mixed-use-commercial-site-required";

export function refineMixedCommercialSiteInputs(
  data: { propertyType?: string; mixedUse?: unknown; companionAssets?: ReadonlyArray<unknown> },
  ctx: z.RefinementCtx,
): void {
  const check = (m: unknown, path: (string | number)[]) => {
    if (!m) return;
    const a = m as MixedCommercialSiteSource;
    if (isMixedCommercialBaseAreaRequired(a)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...path, "commercialBuildingBaseArea"], message: MIXED_COMMERCIAL_BASE_REQUIRED_MESSAGE });
    else if (isMixedCommercialStdPriceRequired(a)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...path, "commercialBuildingLocalStdPrice"], message: MIXED_COMMERCIAL_STD_REQUIRED_MESSAGE });
    else if (isMixedCommercialZoneRequired(a)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [...path, "zoneType"], message: MIXED_COMMERCIAL_ZONE_REQUIRED_MESSAGE });
  };
  if (data.propertyType === "mixed-use-house") check(data.mixedUse, ["mixedUse"]);
  (data.companionAssets ?? []).forEach((raw, i) => {
    const c = raw as { assetKind?: string; mixedUse?: unknown };
    if (c.assetKind === "mixed_use_house") check(c.mixedUse, ["companionAssets", i, "mixedUse"]);
  });
}
