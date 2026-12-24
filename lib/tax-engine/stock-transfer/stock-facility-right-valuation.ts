/**
 * 시설물이용권(회원권) 취득가액 — 환산취득가액과 추계(매매사례·감정)가액.
 *
 * 기준시가 = 지방세 시가표준액(영 §165⑧3호). 회원권은 1건 단위 총액으로 다룬다(주식수 1).
 * 개산공제 1%(영 §163⑥4호)는 `resolveAcquisitionBasis`의 합류 지점이 `estimatedBase`로 계산한다.
 */
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import type { StockTransferInput, StockTransferResult } from "./types/stock-transfer.types";

export interface FacilityRightBasis {
  acquisitionPrice: number;
  /** 취득 당시 기준시가 — 개산공제 1%의 기준 */
  estimatedBase: number;
  valuationDetail: NonNullable<StockTransferResult["valuationDetail"]>;
}

/** 환산취득가액 = 양도가액 × 취득 당시 시가표준액 ÷ 양도 당시 시가표준액 (영 §176의2②1호) */
export function facilityEstimatedBasis(input: StockTransferInput, transferPrice: number): FacilityRightBasis {
  const atAcquisition = input.facilityStdPriceAtAcquisition ?? 0;
  const atTransfer = input.facilityStdPriceAtTransfer ?? 0;
  if (atAcquisition <= 0 || atTransfer <= 0) {
    throw new Error("회원권 환산에는 취득 당시와 양도 당시 시가표준액이 모두 필요합니다");
  }
  const acquisitionPrice = safeMultiplyThenDivide(transferPrice, atAcquisition, atTransfer);
  return {
    acquisitionPrice,
    estimatedBase: atAcquisition,
    valuationDetail: {
      method: "facility_standard_value",
      netAssetFloorApplied: false,
      finalPerShareValue: acquisitionPrice,
      conversionAcqStdPerShare: atAcquisition,
      conversionTransferStd: atTransfer,
    },
  };
}

/** 매매사례가액·감정가액 (영 §176의2③1호·2호) */
export function facilitySampleBasis(input: StockTransferInput): FacilityRightBasis {
  const sample = input.acquisitionMarketSamplePrice ?? 0;
  const atAcquisition = input.facilityStdPriceAtAcquisition ?? 0;
  if (sample <= 0 || atAcquisition <= 0) {
    throw new Error("회원권 매매사례가액·감정가액 계산에는 그 가액과 취득 당시 시가표준액이 필요합니다");
  }
  return {
    acquisitionPrice: sample,
    estimatedBase: atAcquisition,
    valuationDetail: {
      method: "actual_acquisition",
      netAssetFloorApplied: false,
      finalPerShareValue: sample,
      acquisitionStdPriceTotal: atAcquisition,
    },
  };
}
