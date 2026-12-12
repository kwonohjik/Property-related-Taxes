/**
 * 매수 lot 축 — 분할 취득원가(소득세법 시행령 §163①5호) 치환 (`prepareSplitLots` 맨 앞 · 비과세 분기 공용)
 *
 * `acquisitionCause === "merger_split"` lot에 `splitAcquisition`이 있고 **취득가액이 실가 모드**이면 입력 6필드로 산출한
 * 1주당 값으로 `perShareAcquisitionPrice`를 대체한다. 다른 원인 lot이나 실가 아닌 모드에 남은 값은 무시한다
 * (inert — 단건 게이트 `activeSplitAcquisition`과 같은 규약, 판정은 leaf `activeLotSplitAcquisition` 하나).
 * lot의 `shareCount`는 분할로 교부받은 주식수 **이하**여야 한다 — 일부 양도 후 잔량 lot은 허용하고, 교부분보다 많으면 막는다
 * (자동 보정 없음). 1주당 값은 lot 주식수와 무관하게 교부 전체 기준이다.
 */
import { TaxCalculationError, TaxErrorCode } from "../tax-errors";
import {
  activeLotSplitAcquisition,
  buildSplitAcquisitionDetail,
  splitLotSharesExceedDelivered,
  splitLotSharesExceedMessage,
} from "./stock-split-acquisition";
import type { AcquisitionLot, StockTransferInput } from "./types/stock-transfer.types";
import type { SplitAcquisitionDetail } from "./types/stock-split-acquisition.types";

export function resolveSplitAcquisitionLots(
  lots: readonly AcquisitionLot[],
  acquisitionMode: StockTransferInput["acquisitionMode"] | undefined,
): {
  lots: AcquisitionLot[];
  details: SplitAcquisitionDetail[];
} {
  const details: SplitAcquisitionDetail[] = [];
  const out = lots.map((lot, index) => {
    const split = activeLotSplitAcquisition(lot, acquisitionMode);
    if (!split) return lot;
    const detail = buildSplitAcquisitionDetail(split, lot.id);
    if (splitLotSharesExceedDelivered(lot.shareCount, split.deliveredShares)) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        `분할 취득 lot(${lot.id}): ${splitLotSharesExceedMessage(lot.shareCount, split.deliveredShares)}`,
      );
    }
    details.push({ ...detail, lotIndex: index });
    return { ...lot, perShareAcquisitionPrice: detail.perShareCost };
  });
  return { lots: out, details };
}
