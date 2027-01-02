/**
 * 연간 합산 명부 대조(`multi-roster-parity.ts`) — 재개발·재건축 완공 APT와 조합원입주권이 **어느 날 무엇이었는가**.
 *
 * 종전 주택 → (관리처분계획 인가) → 조합원입주권 → (준공) → 신축 주택으로 바뀌므로, 다른 건의 양도일에 따라 「다른 보유 주택 목록」에 있어야 하기도
 * 「분양권·입주권」 목록에 있어야 하기도 한다. 목록에 적는 취득일도 경위마다 다르다(`PresaleRightsSection` — 원조합원은 기존주택 취득일,
 * 상가·토지 원조합원은 인가일, 승계조합원은 승계취득일 · 완공 뒤 승계조합원 주택은 준공일). 어느 날짜로 적었든 같은 자산으로 본다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";

type RedevAsset = Pick<AssetForm, "assetKind" | "acquisitionDate" | "redevApprovalDate" | "redevCompletionDate" | "redevIsSuccessorMember" | "redevOriginalAssetType" | "isSuccessorRightToMoveIn">;

const isRedevAsset = (a: RedevAsset) => a.assetKind === "redevelopment_apt" || a.assetKind === "right_to_move_in";
const isSuccessor = (a: RedevAsset) => (a.assetKind === "right_to_move_in" ? a.isSuccessorRightToMoveIn === true : a.redevIsSuccessorMember === "yes");

/** 다른 건의 목록에 적힐 수 있는 취득일 — 자산 취득일 밖의 후보(인가일·준공일). 재개발 자산이 아니면 비어 있다. */
export function redevRowDates(a: RedevAsset): string[] {
  if (!isRedevAsset(a)) return [];
  return [a.redevApprovalDate, a.redevCompletionDate].filter((d): d is string => !!d);
}

/**
 * 그날(다른 건의 양도일) 이 자산의 상태. 취득일은 지났다고 전제한다.
 * - `none`: 토지·상가를 출자하기 전이라 주택도 입주권도 아니다
 * - `unknown`: 인가는 지났는데 준공일이 없어 입주권인지 주택인지 모른다(완공 APT만)
 */
export function redevStateAt(a: RedevAsset, date: string): "house" | "right" | "none" | "unknown" {
  if (!isSuccessor(a) && a.redevApprovalDate && date < a.redevApprovalDate) return (a.redevOriginalAssetType || "housing") === "housing" ? "house" : "none";
  if (a.assetKind === "right_to_move_in") return "right";
  if (!a.redevCompletionDate) return "unknown";
  return date < a.redevCompletionDate ? "right" : "house";
}
