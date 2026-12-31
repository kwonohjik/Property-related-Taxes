/**
 * 겸용주택 — 다주택 중과 «양도 당시 기준시가»(영 §167의10①9호 1억 · §167의3①1호 지방 3억)의 범위.
 *
 * 두 호는 「해당 주택 … 기준시가」만 말하고 겸용주택 규정이 없다. 정본은 §154③(주택 범위)과 집행기준 104-167의10-6:
 * 「주택의 면적이 상가 면적보다 큰 경우」 소형주택 판정은 **건물 전체(주택 + 상가)의 기준시가**로 한다(사례: 89 + 45 = 134백만 → 소형주택 아님).
 * 그 밖(주택 연면적 ≤ 주택 외 연면적)은 §154③ 단서로 주택 외 부분이 주택이 아니므로 **주택분 기준시가**다.
 *
 * 분기 술어는 `residentialFloorArea > nonResidentialFloorArea`다(영 §154③ 본문과 같은 비교). 고가주택 판정 가액(`mixedHighValueJudgmentPrice`)은 여기에
 * 「1세대1주택 비과세가 적용될 때만」을 더하므로 같지 않다(SR1225-03).
 * 양도시 기준시가 4부분 정의(`mixedTransferStd4`)를 그대로 쓴다: 주택분 = 개별주택가격(부수토지 포함),
 * 상가분 = 개별공시지가 × 상가부수토지 면적 + 상가건물 기준시가.
 *
 * 순수 함수. 값이 없으면(개별주택가격 ≤ 0) `undefined` — 호출부가 종전 값을 그대로 둔다(미입력은 「산입 + 경고」로 남는다 · 자동 보정 금지).
 */
import { multiplyByArea } from "./area-utils";
import { MULTI_HOUSE } from "./legal-codes/transfer-house";
import { MIXED_USE } from "./legal-codes/transfer-mixed-use";
import type { HouseInfo } from "./types/multi-house-surcharge.types";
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

/**
 * SR1225-22 — 명부 양도 행의 «양도 당시 기준시가»를 겸용 값으로 덮는다. 겸용 화면에는 이 칸이 없어 명부에는 0(= 미입력)이 실린다.
 * 단건 판정(`transfer-tax-mixed-use-surcharge-judge.ts`)과 함께 양도 파트 카드(`app/api/calc/transfer/mixed-use-roster-facts.ts`)가 같이 쓴다.
 *
 * 9호 단서(정비구역·사업시행구역 소재는 배제 제외) — 화면 질문(「보유 상황」 탭 · `sellingRedevZoneFactInScope`)이 1억 이하 구간에서 열려 ④가 답을 싣는다.
 * 답이 없는 행(범위 밖·옛 이력·직접 호출)은 미답이다. 엔진은 미답을 「정비구역 아님」으로 읽으므로 그대로 두면 모른 채 배제한다
 * → 「모름 = 혜택 불성립 + 확인 필요」로 막는다. 답이 있는 행(예·아니오·모름)은 건드리지 않는다.
 */
export function withMixedSellingStdPrice(houses: HouseInfo[], sellingHouseId: string, price: number): HouseInfo[] {
  return houses.map((h) =>
    h.id === sellingHouseId
      ? { ...h, transferOfficialPrice: price, ...(h.isRedevelopmentZone === undefined ? { redevelopmentZoneUnknown: true as const } : {}) }
      : h,
  );
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 집행기준 104-167의10-6은 소형주택(영 §167의10①9호)에 답한다. 지방 저가주택(영 §167의3①1호)에 쓰는 것은 유추다(SR1225-73 · 결정 Q-38). */
const LOCAL_LOW_PRICE_ANALOGY = `소형주택 판정 기준(${MIXED_USE.SURCHARGE_STD_PRICE_WHOLE})을 유추했습니다 — 확인 필요`;

/** 어느 호의 기준시가인가 — `small` = 2주택 소형주택 1억원(9호) · `local` = 지방 저가주택 3억원(1호) */
export type MixedStdPriceItem = "small" | "local";

/** 배제 사유 상세에 붙이는 근거 — 어느 범위의 기준시가로 판정했는지 */
export function mixedSellingStdBasisNote(s: MixedSellingStdPrice, item: MixedStdPriceItem): string {
  return s.wholeBuilding
    ? `겸용주택 — 주택 연면적이 주택 외 부분보다 커 건물 전체(주택분 + 상가분) 기준시가로 판정 ` +
        (item === "local" ? `— ${LOCAL_LOW_PRICE_ANALOGY}` : `(${MIXED_USE.SURCHARGE_STD_PRICE_WHOLE})`)
    : `겸용주택 — 주택 연면적이 주택 외 부분 이하라 주택분 기준시가로 판정 (${MIXED_USE.HOUSE_RANGE_154_3} 단서)`;
}

/** 주택분만 보면 상한 이하이나 건물 전체는 초과해 배제하지 않았을 때의 고지 — 집행기준 사례와 같은 모양 */
export function mixedSellingStdWholeExceedsNotice(s: MixedSellingStdPrice, cap: number, item: MixedStdPriceItem): string | undefined {
  if (!s.wholeBuilding || !(s.housingOnly <= cap && s.price > cap)) return undefined;
  return (
    `겸용주택이라 주택분 기준시가(${won(s.housingOnly)})만 보면 ${won(cap)} 이하이나, 주택 연면적이 주택 외 부분보다 커 ` +
    `건물 전체(주택분 + 상가분) 기준시가 ${won(s.price)}으로 판정하므로 ` +
    (item === "local"
      ? // SR1225-133 — 1호는 수도권 읍·면에도 붙는다. 「지방」이라고 적지 않는다
        `가액기준 지역 · 양도 당시 기준시가 3억원 이하 주택 중과배제를 적용하지 않았습니다 (${MULTI_HOUSE.LOW_PRICE_LOCAL_BASIS}) — ${LOCAL_LOW_PRICE_ANALOGY}`
      : `소형주택 중과배제를 적용하지 않았습니다 (${MIXED_USE.SURCHARGE_STD_PRICE_WHOLE})`)
  );
}
