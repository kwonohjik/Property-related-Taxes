/**
 * 청산금 동시신고 차단(서버 400)을 이동 가능한 검증 이슈로 바꾼다.
 * 이월과세 × 토지 출자는 계산해 봐야 중과를 알 수 있어 ⑧이 아니라 route가 막는다(`assertLandSettlementNotSurcharged`) —
 * 고치는 곳은 그 자산의 「청산금분을 빼고 신축주택분만 계산」 토글이다.
 */
import { TransferCalcError } from "./transfer-tax-api-post";
import { REDEV_LAND_SETTLEMENT_MESSAGE, REDEV_SETTLEMENT_WINDOW_MESSAGE } from "./redev-settlement-window";
import type { ValidationIssue } from "./transfer-tax-validate";

const PATH = /^(?:companionAssets\.(\d+)\.)?redevelopment\.settlementSaleDate$/;
const MESSAGES = [REDEV_LAND_SETTLEMENT_MESSAGE, REDEV_SETTLEMENT_WINDOW_MESSAGE];

export function redevSettlementServerIssues(e: unknown): ValidationIssue[] {
  if (!(e instanceof TransferCalcError)) return [];
  return Object.entries(e.fieldErrors).flatMap(([path, msgs]) => {
    const match = PATH.exec(path);
    if (!match) return [];
    // ④가 `companionAssets`를 `assets.slice(1)` 순서 그대로 만든다
    const assetIndex = match[1] === undefined ? 0 : Number(match[1]) + 1;
    return msgs.filter((m) => MESSAGES.includes(m)).map((message) => ({ step: 0, assetIndex, field: "redevSettlementSeparate" as const, message }));
  });
}
