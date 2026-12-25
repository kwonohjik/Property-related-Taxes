/**
 * SR1225-22 — 겸용 파트 카드가 물려받는 중과 판정 명부의 양도 행을 겸용 서브엔진이 쓴 값과 맞춘다.
 *
 * 카드의 명부는 세대 명부 그대로인데, 겸용 화면에는 «양도 당시 기준시가» 칸이 없어 양도 행 값이 0(= 미입력)이다. 단건 겸용은 서브엔진이 자기
 * 기준시가(집행기준 104-167의10-6 — 주택 연면적이 더 크면 건물 전체)로 덮어 소형주택(영 §167의10①9호)·지방 저가주택(영 §167의3①1호)을 판정한다.
 * 여기서는 다시 계산하지 않고 서브엔진 echo(`surchargeSellingStd`)를 싣는다. 상가·비사업용 카드는 세대 축이 없어 명부를 읽지 않는다.
 */
import { withMixedSellingStdPrice } from "@/lib/tax-engine/mixed-use-surcharge-std-price";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";

/** `stdByAssetId` — 겸용 자산 id → 서브엔진이 쓴 기준시가. 겸용 파트 카드(`mu-…#자산id`)가 아니면 그대로 돌려준다. */
export function withMixedCardSellingStd(item: TransferTaxItemInput, stdByAssetId: Readonly<Record<string, number>>): TransferTaxItemInput {
  const [part, assetId] = item.propertyId.split("#");
  const price = part.startsWith("mu-") && assetId !== undefined ? stdByAssetId[assetId] : undefined;
  if (price === undefined || !item.houses || !item.sellingHouseId) return item;
  return { ...item, houses: withMixedSellingStdPrice(item.houses, item.sellingHouseId, price) };
}
