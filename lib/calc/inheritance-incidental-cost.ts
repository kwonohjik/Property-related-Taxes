/**
 * 상속·증여 취득의 「취득세 등 부대비용」 칸 — ⑤ 노출 · ④ 전송이 함께 쓰는 단일 술어.
 *
 * 소득세법 시행령 §163①1호 → §89①3호: 상속·증여 자산의 취득원가 = 취득 당시 시가(§163⑨ 평가액) + 취득세ㆍ등록면허세 기타 부대비용.
 * 더하는 곳은 경로마다 다르다(계획서 `docs/00-pm/inheritance-incidental-closed-paths.plan.md` §3):
 *   - 자산 단위 §163⑨(`inheritedAcquisition.incidentalCost`) — 엔진 `withIncidentalCost`(1차 · mokdong-share-followups.plan.md §7)
 *     · 재개발 의제취득일 전 상속은 `resolveInheritedRedevelopmentAcqPrice`가 같은 값을 쓴다(C-1)
 *     · 소유자 분리는 총액 안분에서 빼고 소유 파트에 전액(C-4 · Q-1 a)
 *   - D2 건물 상속·증여 + 토지 매매 — 건물 파트(`buildingIncidentalCost` · C-2)
 *   - 부담부증여 K-4 — `burdenedGiftInfo.incidentalCost`(STEP 0.45로 가는 자산은 위 자산 단위 경로 · C-3)
 * 닫는 경로(칸 대신 안내):
 *   - D-2 토지 다필지 — 계산이 필지 취득가액 칸만 읽는다 → 그 칸에 합쳐 입력하라고 안내(Q-2 a)
 *   - D-3 가업상속공제 §97의2④ — 상속인 부대비용의 자리가 문언에 없다(V-3 · Q-3 a)
 *   - 부담부증여 × 조합원입주권·재개발·분양권 · 소유자 분리 · 일반건물 — 범위 밖
 * 일반건물은 자산 단위 칸 대신 **파트별 칸 2개**(3차 C-1 · `gbInheritanceIncidentalPartState` — 계획서 inheritance-incidental-remaining-closed.plan.md).
 * 겸용주택은 **주택분·상가분 칸 2개**(3차 C-2 · Q-2 b · `mixedInheritanceIncidentalShown`) — 평가액 칸과 같은 축이고 자동 안분하지 않는다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { parseAmount } from "@/lib/calc/number-parse";
import { applyRatio } from "./transfer-tax-api-helpers";
import { isSec163_9Cause } from "./transfer-163-9-base-date";
import { isMultiParcelLand } from "./multi-parcel-sec163-9";
import { effectiveSelfOwns } from "./self-owns-scope";
import { sendsFamilyBusinessInheritance } from "./transfer-fb-gate";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

type IncidentalAsset = Pick<
  AssetForm,
  | "acquisitionCause"
  | "transferType"
  | "assetKind"
  | "isMixedUseHouse"
  | "selfOwns"
  | "parcelMode"
  | "parcels"
  | "familyBusinessInheritance"
  | "inheritanceIncidentalCost"
> &
  Parameters<typeof effectiveSelfOwns>[0] &
  Parameters<typeof sendsFamilyBusinessInheritance>[0];

/** 칸을 닫은 이유 — 닫힌 경로에서 ⑤가 안내를 고르는 데 쓴다. null = 칸을 연다. */
export type IncidentalCostClosedReason = "multi_parcel" | "family_business" | "part_cards" | "burdened_gift";

/** 상속·증여가 아니면 `undefined`(칸도 안내도 없음) · 열면 `null` · 닫으면 그 이유. */
export function inheritanceIncidentalCostClosedReason(asset: IncidentalAsset): IncidentalCostClosedReason | null | undefined {
  if (!isSec163_9Cause(asset.acquisitionCause)) return undefined;
  // 부담부증여 × 일반건물 — 부담부증여 분기는 파트 슬롯을 읽지 않는다(3차 V-2) · 증여자 부대비용은 범위 밖.
  if (asset.transferType === "burdened_gift" && (asset.assetKind === "general_building" || asset.isMixedUseHouse)) return "burdened_gift";
  if (asset.assetKind === "general_building" || asset.isMixedUseHouse) return "part_cards";
  if (asset.transferType === "burdened_gift") {
    const owns = effectiveSelfOwns(asset);
    const rights = asset.assetKind === "right_to_move_in" || asset.assetKind === "redevelopment_apt" || asset.assetKind === "presale_right";
    if (rights || (owns && owns !== "both")) return "burdened_gift";
  }
  if (isMultiParcelLand(asset)) return "multi_parcel";
  if (asset.familyBusinessInheritance !== undefined && sendsFamilyBusinessInheritance(asset)) return "family_business";
  return null;
}

/** ⑤ 칸 노출 = ④ 전송 */
export function inheritanceIncidentalCostShown(asset: IncidentalAsset): boolean {
  return inheritanceIncidentalCostClosedReason(asset) === null;
}

/** ④ — 칸이 열린 경로에서만, 지분 자산은 100% 기준 입력에 지분율을 곱해(① 평가액과 같은 규칙) 싣는다. 0·빈칸이면 키 없음. */
export function inheritanceIncidentalCostPayload(
  asset: IncidentalAsset,
  ratio: number,
  fractional: boolean,
): { incidentalCost?: number } {
  if (!inheritanceIncidentalCostShown(asset)) return {};
  const raw = parseAmount(asset.inheritanceIncidentalCost);
  if (!(raw > 0)) return {};
  return { incidentalCost: fractional ? applyRatio(raw, ratio) : raw };
}

/** 닫힌 경로의 안내 문구(⑤) — 칸을 왜 띄우지 않는지만 말한다. */
export function inheritanceIncidentalCostClosedNote(reason: IncidentalCostClosedReason): string {
  // 다필지 — 계산이 필지별 취득가액 칸만 읽는다(V-4 실측) · 칸 대신 그 칸에 합쳐 넣으라고 안내(Q-2 a).
  if (reason === "multi_parcel")
    return `여러 필지로 나눠 계산하는 토지는 필지마다 「취득가액」 칸에 상속개시일(증여일) 평가액과 그 필지분 취득세 등 부대비용(${TRANSFER.INHERITED_INCIDENTAL_COST})을 합쳐 입력하세요. 1990.8.30. 전에 받은 필지는 필지 카드에서 평가액·영 §164④ 가액·부대비용을 따로 입력합니다(${TRANSFER.INHERITED_AFTER_DEEMED_LAND_MAX} · 가업상속공제 자산 제외).`;
  // 가업상속 — §97의2④ 산식에 상속인 부대비용 항목이 없고 더하는 자리(1호·2호·합계 밖)를 정한 해석도 없다(3차 Q-3 a · V-8). 칸을 열지 않는 이유를 산식으로 말한다.
  if (reason === "family_business")
    return `가업상속공제를 받은 자산의 취득가액은 「피상속인의 취득가액 × 가업상속공제적용률 + 상속개시일 현재 해당 자산가액 × (1 − 가업상속공제적용률)」로 정해집니다 — ${TRANSFER.CARRYOVER_FAMILY_BUSINESS}. 이 산식에는 상속인이 낸 취득세 등 부대비용(${TRANSFER.INHERITED_INCIDENTAL_COST})을 더하는 항목이 없어 계산에 넣지 않습니다.`;
  const why: Record<Exclude<IncidentalCostClosedReason, "multi_parcel" | "family_business">, string> = {
    part_cards: "토지·건물(주택·상가) 파트별로 취득가액을 입력하는 자산은",
    burdened_gift: "부담부증여하는 조합원입주권·재개발 자산·일반건물·겸용주택과 토지·건물 중 한쪽만 소유한 자산은",
  };
  return `${why[reason]} 상속·증여 취득의 취득세 등 부대비용(${TRANSFER.INHERITED_INCIDENTAL_COST}) 칸을 아직 지원하지 않습니다.`;
}

type GbIncidentalAsset = Pick<
  AssetForm,
  | "assetKind"
  | "transferType"
  | "acquisitionCause"
  | "gbBuildingAcquisitionCause"
  | "hasSeperateLandAcquisitionDate"
  | "familyBusinessInheritance"
  | "gbLandInheritanceIncidentalCost"
  | "gbBuildingInheritanceIncidentalCost"
> &
  Parameters<typeof sendsFamilyBusinessInheritance>[0];

/**
 * 일반건물 파트별 부대비용 칸 상태(3차 C-1 · Q-1 a) — ⑤ 노출 · ④ 전송이 함께 쓴다.
 *   - "open": 그 파트가 상속, 또는 토지·건물 분리 입력의 증여 — §163⑨ 파트 취득가액(④ 파트 슬롯)에 더한다.
 *   - "bundled_gift": 분리 OFF 증여 — 증여 신고가액이 자산 단위 한 칸이라 더할 파트 슬롯이 없다(안내만).
 *   - null: 칸·안내 없음(매매·신축·이월과세 파트 · 부담부증여 · 가업상속공제 의제).
 */
export type GbIncidentalPartState = "open" | "bundled_gift" | null;

export function gbInheritanceIncidentalPartState(asset: GbIncidentalAsset, part: "land" | "building"): GbIncidentalPartState {
  // 부담부증여 — 신규 `transferType`과 레거시 `acquisitionCause`(④ `isBurdenedGiftGb`와 같은 두 축). 그 분기는 파트 슬롯을 읽지 않는다(3차 V-2).
  if (asset.assetKind !== "general_building" || asset.transferType === "burdened_gift" || asset.acquisitionCause === "burdened_gift") return null;
  if (asset.familyBusinessInheritance !== undefined && sendsFamilyBusinessInheritance(asset)) return null;
  const cause = part === "land" ? asset.acquisitionCause : asset.gbBuildingAcquisitionCause;
  if (cause === "inheritance") return "open";
  if (cause === "gift") return asset.hasSeperateLandAcquisitionDate ? "open" : "bundled_gift";
  return null;
}

/** ④ — 칸이 열린 파트의 입력값(100% 기준 · 지분 축소는 `applyShareScale`). 0·빈칸·닫힘이면 0. */
export function gbInheritanceIncidentalCostOf(asset: GbIncidentalAsset, part: "land" | "building"): number {
  if (gbInheritanceIncidentalPartState(asset, part) !== "open") return 0;
  const raw = parseAmount(part === "land" ? asset.gbLandInheritanceIncidentalCost : asset.gbBuildingInheritanceIncidentalCost);
  return raw > 0 ? raw : 0;
}

type MixedIncidentalAsset = Pick<
  AssetForm,
  "isMixedUseHouse" | "acquisitionCause" | "transferType" | "mixedHousingInheritanceIncidentalCost" | "mixedCommercialInheritanceIncidentalCost"
>;

/**
 * 겸용주택 주택분·상가분 부대비용 칸(3차 C-2 · Q-2 b) — ⑤ 노출 · ④ 전송이 함께 쓴다. 상속·증여 원인이면 연다.
 * 부담부증여(신규 `transferType`·레거시 `acquisitionCause`)는 닫는다 — 증여자 부대비용은 범위 밖(자산 사유 `burdened_gift`).
 */
export function mixedInheritanceIncidentalShown(asset: MixedIncidentalAsset): boolean {
  return (
    asset.isMixedUseHouse === true &&
    (asset.acquisitionCause === "inheritance" || asset.acquisitionCause === "gift") &&
    asset.transferType !== "burdened_gift"
  );
}

/** ④ — 칸이 열렸을 때의 입력값(100% 기준 · 지분율은 ④ `share()`가 곱한다). 0·빈칸·닫힘이면 0. */
export function mixedInheritanceIncidentalCostOf(asset: MixedIncidentalAsset, part: "housing" | "commercial"): number {
  if (!mixedInheritanceIncidentalShown(asset)) return 0;
  const raw = parseAmount(part === "housing" ? asset.mixedHousingInheritanceIncidentalCost : asset.mixedCommercialInheritanceIncidentalCost);
  return raw > 0 ? raw : 0;
}
