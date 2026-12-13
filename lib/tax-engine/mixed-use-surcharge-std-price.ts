/**
 * 겸용주택 — 다주택 중과 «양도 당시 기준시가»(영 §167의10①9호 1억 · §167의3①1호 지방 3억)의 범위.
 *
 * 두 호는 「해당 주택 … 기준시가」만 말하고 겸용주택 규정이 없다. 정본은 §154③(주택 범위)과 집행기준 104-167의10-6:
 * 「주택의 면적이 상가 면적보다 큰 경우」 소형주택 판정은 **건물 전체(주택 + 상가)의 기준시가**로 한다(사례: 89 + 45 = 134백만 → 소형주택 아님).
 * 그 밖(주택 연면적 ≤ 주택 외 연면적)은 §154③ 단서로 주택 외 부분이 주택이 아니므로 **주택분 기준시가**다.
 *
 * 분기 술어는 겸용 §89①3호 고가주택 판정 가액(`mixedHighValueJudgmentPrice`)과 같다 — `residentialFloorArea > nonResidentialFloorArea`.
 * 양도시 기준시가 4부분 정의(`mixedTransferStd4`)를 그대로 쓴다: 주택분 = 개별주택가격(부수토지 포함),
 * 상가분 = 개별공시지가 × 상가부수토지 면적 + 상가건물 기준시가.
 *
 * 순수 함수. 값이 없으면(개별주택가격 ≤ 0) `undefined` — 호출부가 종전 값을 그대로 둔다(미입력은 「산입 + 경고」로 남는다 · 자동 보정 금지).
 */
import { multiplyByArea } from "./area-utils";
import { MIXED_USE } from "./legal-codes/transfer-mixed-use";
import type { MixedUseAssetInput, MixedUseDerivedAreas } from "./types/transfer-mixed-use.types";

export interface MixedSellingStdPrice {
  /** 9호·1호가 보는 기준시가(원) */
  price: number;
  /** 건물 전체(주택분 + 상가분)인가 — §154③ 본문. false면 주택분만(§154③ 단서) */
  wholeBuilding: boolean;
  /** 주택분만의 값 — 안내 문구가 «주택분만 보면 소형주택이나 …»를 가를 때 쓴다 */
  housingOnly: number;
}

export function mixedSellingStdPrice(
  asset: Pick<MixedUseAssetInput, "residentialFloorArea" | "nonResidentialFloorArea" | "transferStandardPrice">,
  derived: Pick<MixedUseDerivedAreas, "commercialLandArea">,
): MixedSellingStdPrice | undefined {
  const std = asset.transferStandardPrice;
  if (!(std.housingPrice > 0)) return undefined;
  const wholeBuilding = asset.residentialFloorArea > asset.nonResidentialFloorArea;
  const commercial = multiplyByArea(std.landPricePerSqm, derived.commercialLandArea) + std.commercialBuildingPrice;
  return {
    price: wholeBuilding ? std.housingPrice + commercial : std.housingPrice,
    wholeBuilding,
    housingOnly: std.housingPrice,
  };
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 배제 사유 상세에 붙이는 근거 — 어느 범위의 기준시가로 판정했는지 */
export function mixedSellingStdBasisNote(s: MixedSellingStdPrice): string {
  return s.wholeBuilding
    ? `겸용주택 — 주택 연면적이 주택 외 부분보다 커 건물 전체(주택분 + 상가분) 기준시가로 판정 (${MIXED_USE.SURCHARGE_STD_PRICE_WHOLE})`
    : `겸용주택 — 주택 연면적이 주택 외 부분 이하라 주택분 기준시가로 판정 (${MIXED_USE.HOUSE_RANGE_154_3} 단서)`;
}

/** 주택분만 보면 상한 이하이나 건물 전체는 초과해 배제하지 않았을 때의 고지 — 집행기준 사례와 같은 모양 */
export function mixedSellingStdWholeExceedsNotice(s: MixedSellingStdPrice, cap: number): string | undefined {
  if (!s.wholeBuilding || !(s.housingOnly <= cap && s.price > cap)) return undefined;
  return (
    `겸용주택이라 주택분 기준시가(${won(s.housingOnly)})만 보면 ${won(cap)} 이하이나, 주택 연면적이 주택 외 부분보다 커 ` +
    `건물 전체(주택분 + 상가분) 기준시가 ${won(s.price)}로 판정하므로 소형주택 중과배제를 적용하지 않았습니다 (${MIXED_USE.SURCHARGE_STD_PRICE_WHOLE})`
  );
}
