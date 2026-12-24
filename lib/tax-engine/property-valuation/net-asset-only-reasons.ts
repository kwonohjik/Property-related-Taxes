/**
 * 상증령 §54④ 순자산가치 단독 평가 사유 — 여러 개 선택 (docs/00-pm/unlisted-net-asset-adjustments.plan.md §5.3).
 *
 * - 사유는 서로 배타가 아니다: 3호와 6호에 모두 해당하면 6호로 조건 없이 순자산가치(§54④)이고 3호로 영업권을 합산하지 않는다(§55③1호).
 * - `netAssetOnlyReasons`(배열)가 정본, `netAssetOnlyReason`(단일)은 저장분·이력·PDF 자동 입력용 호환 필드다.
 *   읽기는 `netAssetOnlyReasonsOf`로만, 쓰기는 `netAssetOnlyReasonsPatch`로만 한다(두 필드를 함께 써야 옛 값이 되살아나지 않는다).
 */

import type { UnlistedNetAssetOnlyReason } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { isSection54_4_2ByBusinessStart } from "./section-54-4-2-business-period";
import { resolveSection54_4_2ByBusinessStart } from "./section-54-4-2-business-period";

export interface NetAssetOnlyReasonSource {
  netAssetOnlyReasons?: readonly UnlistedNetAssetOnlyReason[];
  netAssetOnlyReason?: UnlistedNetAssetOnlyReason;
}

/** 조문 호 순서(1·2·3·5·6호) — 결과가 고른 순서에 따라 달라지지 않게 정렬한다 */
const HO_ORDER: readonly UnlistedNetAssetOnlyReason[] = [
  "liquidation",
  "lt3y",
  "real_estate_80",
  "stock_holding_80",
  "remaining_3y",
];

/** 고른 사유 — 배열이 있으면 배열, 없으면 옛 단일 값 */
export function netAssetOnlyReasonsOf(source: NetAssetOnlyReasonSource): UnlistedNetAssetOnlyReason[] {
  const picked = source.netAssetOnlyReasons ?? (source.netAssetOnlyReason ? [source.netAssetOnlyReason] : []);
  return HO_ORDER.filter((r) => picked.includes(r));
}

/** 「순자산가치만 평가」를 켰는가 — 빈 배열은 켰지만 아직 고르지 않은 상태다 */
export function isNetAssetOnlySelected(source: NetAssetOnlyReasonSource): boolean {
  return source.netAssetOnlyReasons !== undefined || source.netAssetOnlyReason !== undefined;
}

/** 쓰기 — undefined면 끈다 */
export function netAssetOnlyReasonsPatch(next: UnlistedNetAssetOnlyReason[] | undefined): {
  netAssetOnlyReasons: UnlistedNetAssetOnlyReason[] | undefined;
  netAssetOnlyReason: undefined;
} {
  return { netAssetOnlyReasons: next, netAssetOnlyReason: undefined };
}

/** 1·2·6호 — 조건 없이 순자산가치 */
export function isUnconditionalNetAssetOnlyReason(reason: UnlistedNetAssetOnlyReason): boolean {
  return reason === "liquidation" || reason === "lt3y" || reason === "remaining_3y";
}

export const NET_ASSET_ONLY_REASON_REQUIRED_MESSAGE =
  "「순자산가치만 평가」의 사유(상증령 §54④)를 하나 이상 고르세요. 해당하는 사유가 없으면 「순자산가치만 평가」를 끄세요.";

/**
 * ⑧·⑫·평가 도구 공용 — 켰는데 사유를 고르지 않았으면 문구, 아니면 null.
 * 사업개시일로 2호가 성립하면 계산이 정해져 있으므로 막지 않는다.
 */
export function netAssetOnlyReasonsIssue(
  source: NetAssetOnlyReasonSource & { businessStartDate?: unknown },
  evaluationDate: unknown,
): string | null {
  if (!isNetAssetOnlySelected(source) || netAssetOnlyReasonsOf(source).length > 0) return null;
  const autoLt3y = isSection54_4_2ByBusinessStart(
    resolveSection54_4_2ByBusinessStart(source.businessStartDate, evaluationDate),
  );
  return autoLt3y ? null : NET_ASSET_ONLY_REASON_REQUIRED_MESSAGE;
}

/** ⑧ 메시지 */
export function validateNetAssetOnlyReasons(
  source: (NetAssetOnlyReasonSource & { businessStartDate?: unknown }) | undefined,
  evaluationDate: unknown,
  itemName: string,
): string | null {
  const issue = source ? netAssetOnlyReasonsIssue(source, evaluationDate) : null;
  return issue ? `비상장주식 "${itemName}" — ${issue}` : null;
}
