/**
 * ⑫ 다필지(`parcels`) 규칙 — 단건·주 자산(`refinePropertyRequiredInputs`)과 함께 양도 자산(`transfer-tax-schema.ts` 컴패니언 루프)이 같이 쓴다.
 * 엔진 다필지 분기(`transfer-tax-multi-parcel-branch.ts`)는 `parcels` 유무만 본다 — 지원하지 않는 조합은 여기서 거부해야 조용히 틀리지 않는다.
 */
import { z } from "zod";
import { PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-carryover-scope";
import { isParcelCarryoverRequest } from "@/lib/calc/parcel-carryover-scope";
import { PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-burdened-gift-scope";
import { isParcelBurdenedGiftRequest } from "@/lib/calc/parcel-burdened-gift-scope";
import { isParcelFamilyBusinessRequest } from "@/lib/calc/parcel-family-business-scope";
import { PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE } from "@/lib/calc/parcel-family-business-scope";
import { PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE } from "@/lib/calc/companion-parcels";
import { reverseAppurtenantWireHouse } from "./reverse-appurtenant-wire";

type Path = (string | number)[];

/** 다필지(여러 필지) 계산은 토지만 지원한다 — ④·⑤와 같은 범위. */
export const PARCELS_LAND_ONLY_MESSAGE = "여러 필지로 나눠 계산하는 기능은 토지만 지원합니다 — 토지가 아닌 자산에는 필지 목록(parcels)을 보내지 마세요.";

interface ParcelRefineInput {
  parcels?: ReadonlyArray<{ acquisitionMethod?: string }>;
  propertyType?: string;
  acquisitionCause?: string;
  transferType?: string;
  burdenedGiftInfo?: unknown;
  familyBusinessInheritance?: unknown;
}

/**
 * - 비토지: 주택 요청에 `parcels`가 붙으면 토지·건물 분리 계산과 파트 이월과세가 통째로 빠졌다(실측 mock 172,260,000 → 341,010,000).
 *   계획서 `docs/00-pm/parcel-non-land-api-reject.plan.md` Q-1 a.
 * - 이월과세: 다필지 분기가 §97의2를 읽지 않는다(계획서 `docs/00-pm/parcel-carryover-gift.plan.md` Q-1 a).
 * - 부담부증여: 필지 취득가액에 §159①1호 채무비율이 빠진다(근거·실측은 `parcel-burdened-gift-scope.ts`).
 * - 가업상속공제: 다필지 분기가 §97의2④ 의제 취득가액을 읽지 않는다(근거·실측은 `parcel-family-business-scope.ts`).
 */
export function refineParcels(data: ParcelRefineInput, ctx: z.RefinementCtx, path: Path = []): void {
  if ((data.parcels?.length ?? 0) === 0) return;
  const issue = (key: string, message: string) => ctx.addIssue({ code: "custom", path: [...path, key], message });
  if (isParcelCarryoverRequest(data)) issue("acquisitionCause", PARCEL_CARRYOVER_UNSUPPORTED_MESSAGE);
  if (isParcelBurdenedGiftRequest(data)) issue("transferType", PARCEL_BURDENED_GIFT_UNSUPPORTED_MESSAGE);
  if (isParcelFamilyBusinessRequest(data)) issue("familyBusinessInheritance", PARCEL_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE);
  if (data.propertyType !== "land") issue("parcels", PARCELS_LAND_ONLY_MESSAGE);
}

/**
 * 상속·증여 다필지 — 필지 방식은 실가(평가액)뿐이다. ④는 `parcelEffectiveMethod`로 실가를 싣는다 — API 직접 호출 방어.
 * 「소득세법」 §97①1호 단서: 나목(환산취득가액)은 가목을 확인할 수 없을 때만 · 「소득세법 시행령」 §163⑨: 상속·증여 평가액 = 실지거래가액.
 * 부담부증여 양도(§159)는 `refineParcels`가 따로 거부한다.
 */
export function refineParcelMethodForInheritedOrGifted(data: ParcelRefineInput, ctx: z.RefinementCtx, path: Path = []): void {
  if ((data.acquisitionCause !== "inheritance" && data.acquisitionCause !== "gift") || data.transferType === "burdened_gift") return;
  (data.parcels ?? []).forEach((p, i) => {
    if (p.acquisitionMethod !== "estimated") return;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...path, "parcels", i, "acquisitionMethod"],
      message:
        "상속·증여받은 토지의 필지는 상속개시일(증여일) 현재 평가액으로 계산합니다(소득세법 시행령 §163⑨) — 환산취득가액은 쓸 수 없습니다 (소득세법 §97①1호 단서)",
    });
  });
}

/** ⑧ `hasHousingInBundle`(`transfer-tax-validate-asset.ts`)의 와이어 짝 — 겸용주택은 ④가 따로 접어 보내는 종류명까지 센다. */
// SR1225-28 — 재개발 완공 아파트도 주택(⑧ `hasHousingInBundle`과 같은 범위)
const HOUSING_KINDS: ReadonlySet<string> = new Set(["housing", "mixed-use-house", "mixed_use_house", "redevelopment_apt", "right_to_move_in", "presale_right"]);

type BundleParcelCompanion = ParcelRefineInput & { assetKind?: string; landNature?: string; acquisitionDate?: unknown; buildingFootprintArea?: number };

/** 함께 양도 묶음 — 컴패니언마다 위 두 규칙 + 주택부수토지 × 다필지 거부(⑧과 같은 문구). */
export function refineBundleParcels(
  data: ParcelRefineInput & { landNature?: string; buildingFootprintArea?: number },
  companions: readonly BundleParcelCompanion[],
  ctx: z.RefinementCtx,
): void {
  companions.forEach((c, i) => {
    if (!c.parcels?.length) return;
    const path: Path = ["companionAssets", i];
    refineParcels({ ...c, propertyType: c.assetKind }, ctx, path);
    refineParcelMethodForInheritedOrGifted(c, ctx, path);
    const housingInBundle = HOUSING_KINDS.has(data.propertyType ?? "") || companions.some((o, j) => j !== i && HOUSING_KINDS.has(o.assetKind ?? ""));
    if (c.landNature === "appurtenant_to_housing" && housingInBundle)
      ctx.addIssue({ code: "custom", path: [...path, "landNature"], message: PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE });
  });
  // 역방향(첫 자산이 주택부수토지) — route가 단위를 만들어 첫 자산을 이내·초과로 나눌 때만. 화면은 ⑧이 이 구성을 이미 막는다.
  if (data.parcels?.length && reverseAppurtenantWireHouse(data, companions, data.buildingFootprintArea))
    ctx.addIssue({ code: "custom", path: ["landNature"], message: PARCEL_APPURTENANT_UNSUPPORTED_MESSAGE });
}
