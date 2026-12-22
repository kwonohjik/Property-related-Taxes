/**
 * 상속·증여 취득의 「취득세 등 부대비용」 칸 — ⑤ 노출 · ④ 전송이 함께 쓰는 단일 술어.
 *
 * 소득세법 시행령 §163①1호 → §89①3호: 상속·증여 자산의 취득원가 = 취득 당시 시가(§163⑨ 평가액) + 취득세ㆍ등록면허세 기타 부대비용.
 * 엔진은 `inheritedAcquisition.incidentalCost`를 §163⑨ 산정 결과(실가 경로)에 더한다(`inheritance-acquisition-price.ts`).
 *
 * 칸을 여는 경로 = 그 엔진 결과가 자산의 취득가액이 되는 경로다. V-1 실측(2026-12-22 — 계획서 `docs/00-pm/mokdong-share-followups.plan.md` §7)
 * 에서 더한 값이 그대로 반영되지 않은 경로는 닫는다(1차 범위 — 사용자 결정 「정상 경로만」):
 *   - D-1 토지·건물 소유자 분리(본인 소유 파트만) — 자산 전체 가액을 파트 비율로 나눠 부대비용도 깎인다
 *   - D-2 토지 다필지 — 필지별 계산이 자산 단위 의제 결과를 쓰지 않는다
 *   - D-3 가업상속공제 §97의2④ — 의제 취득가액이 덮는다
 *   - D-4 재개발 아파트·원조합원 입주권의 의제취득일 전 상속·증여 — §166 분기가 ①②③ 비교 내역으로 종전자산 가액을 다시 정한다
 *   - D-5 일반건물·겸용주택·건물 상속+토지 매매(D2) — 파트 칸이 취득가액을 정한다(자산 단위 의제를 쓰지 않음)
 *   - 부담부증여 — §159가 취득가액을 채무비율로 정한다
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { parseAmount } from "@/lib/calc/number-parse";
import { applyRatio } from "./transfer-tax-api-helpers";
import { DEEMED_ACQUISITION_DATE, deriveSec163_9BaseDate, isSec163_9Cause } from "./transfer-163-9-base-date";
import { effectiveBuildingCauseMix } from "./transfer-land-part-cause";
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
  | "isSuccessorRightToMoveIn"
  | "acquisitionDate"
  | "inheritanceStartDate"
  | "inheritanceIncidentalCost"
> &
  Parameters<typeof effectiveBuildingCauseMix>[0] &
  Parameters<typeof sendsFamilyBusinessInheritance>[0];

/** 칸을 닫은 이유 — 닫힌 경로에서 ⑤가 안내를 고르는 데 쓴다. null = 칸을 연다. */
export type IncidentalCostClosedReason =
  | "owner_split"
  | "multi_parcel"
  | "family_business"
  | "redev_pre_deemed"
  | "part_cards"
  | "burdened_gift";

/** 상속·증여가 아니면 `undefined`(칸도 안내도 없음) · 열면 `null` · 닫으면 그 이유. */
export function inheritanceIncidentalCostClosedReason(asset: IncidentalAsset): IncidentalCostClosedReason | null | undefined {
  if (!isSec163_9Cause(asset.acquisitionCause)) return undefined;
  if (asset.transferType === "burdened_gift") return "burdened_gift";
  if (asset.assetKind === "general_building" || asset.isMixedUseHouse || effectiveBuildingCauseMix(asset)) return "part_cards";
  const owns = effectiveSelfOwns(asset);
  if (owns && owns !== "both") return "owner_split";
  if (asset.parcelMode && asset.assetKind === "land" && (asset.parcels?.length ?? 0) > 0) return "multi_parcel";
  if (asset.familyBusinessInheritance !== undefined && sendsFamilyBusinessInheritance(asset)) return "family_business";
  const originalMemberRedev =
    asset.assetKind === "redevelopment_apt" || (asset.assetKind === "right_to_move_in" && !asset.isSuccessorRightToMoveIn);
  const baseDate = deriveSec163_9BaseDate(asset);
  if (originalMemberRedev && baseDate && baseDate < DEEMED_ACQUISITION_DATE) return "redev_pre_deemed";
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
  const why: Record<IncidentalCostClosedReason, string> = {
    owner_split: "토지·건물 중 한쪽만 소유한 자산은",
    multi_parcel: "여러 필지로 나눠 계산하는 토지는",
    family_business: "가업상속공제 의제 취득가액을 쓰는 자산은",
    redev_pre_deemed: "의제취득일(1985.1.1.) 전에 상속·증여받은 재개발·재건축 종전자산은",
    part_cards: "토지·건물(주택·상가) 파트별로 취득가액을 입력하는 자산은",
    burdened_gift: "부담부증여는 취득가액을 채무비율로 정하므로",
  };
  return `${why[reason]} 상속·증여 취득의 취득세 등 부대비용(${TRANSFER.INHERITED_INCIDENTAL_COST}) 칸을 아직 지원하지 않습니다.`;
}
