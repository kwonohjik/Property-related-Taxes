/**
 * 이월과세 수용 배제(소득세법 §97의2②1호)의 사실 — ④ 전송과 ⑤ 판정 표시가 같은 값을 읽는다.
 *
 * - 양도원인이 「공익수용·협의매수」일 때만 사실이 있다. 아니면 `undefined`이고, 엔진은 저장된 옛 선택값도 읽지 않는다.
 * - 고시일은 §77 감면이 쓰는 값과 같다(감면 행의 고시일 → 자산의 고시일 — ④ `toEngineReductions`). 두 규정이 서로 다른 날짜로 판정하지 않게 한다.
 * - 축 B 지분 카드는 ② 양도정보가 숨어 있어 양도원인은 첫 카드 값으로 병합되고(`mergePrimaryBasic`), 고시일은 호출부가 첫 카드 값을 넘긴다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export interface CarryoverExpropriationWire {
  noticeDate?: string;
}

export function carryoverExpropriationFact(
  asset: Pick<AssetForm, "transferCause" | "expropriationNoticeDate" | "reductions">,
  /** 축 B 지분 카드 — 첫 카드의 고시일(`axisBShareNoticeDate`). 빈 문자열도 «첫 카드가 비었다»는 뜻으로 그대로 쓴다. */
  shareNoticeDate?: string,
): CarryoverExpropriationWire | undefined {
  if (asset.transferCause !== "public_expropriation") return undefined;
  const row = asset.reductions?.find((r) => r.type === "public_expropriation");
  const noticeDate = row?.expropriationApprovalDate || (shareNoticeDate ?? asset.expropriationNoticeDate);
  return noticeDate ? { noticeDate: noticeDate.slice(0, 10) } : {};
}
