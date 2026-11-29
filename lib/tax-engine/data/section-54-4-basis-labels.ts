/**
 * section-54-4-basis-labels — 간편평가 §54④ 사유의 호·평가 결과 문구 단일 출처 (U-27).
 *
 * 상증령 §54④ 사유가 있으면 엔진(calcUnlistedStockPerShareValue)은 §54① 단서 80% 하한을 쓰지 않는다.
 * 입력 미리보기(`UnlistedStockSimpleFields`)와 결과뷰 평가조서(`UnlistedStockSimpleValuationSection`)가
 * 80% 하한 행 대신 이 문구를 적는다.
 */

import type { UnlistedAssetValueOnlyReason } from "@/lib/tax-engine/types/inheritance-gift.types";

/** §54④ 사유 → 호. Record로 enum 누락을 컴파일러가 catch. */
export const SECTION_54_4_HO: Record<UnlistedAssetValueOnlyReason, string> = {
  liquidation: "1호",
  lt3y: "2호",
  real_estate_80: "3호",
  stock_80: "5호",
  remaining_3y: "6호",
};

/** 「§54④ N호 — …」 — 최종값이 1주당 순자산가치면 순자산가치 평가, 아니면 3·5호 단서로 가중평균 평가 */
export function section54_4BasisText(
  reason: UnlistedAssetValueOnlyReason,
  perShareFinalValue: number,
  perShareAssetValue: number,
): string {
  return `§54④ ${SECTION_54_4_HO[reason]} — ${
    perShareFinalValue === perShareAssetValue
      ? "1주당 순자산가치로 평가"
      : "가중평균 ≥ 1주당 순자산가치 — 가중평균으로 평가 (단서)"
  }`;
}
