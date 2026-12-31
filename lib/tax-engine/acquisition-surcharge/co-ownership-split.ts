/**
 * 공유물·합유물 분할(§15①4호, 당초 지분 이내) 주택은 §13의2(주택 중과) 대상이 아니다 — 사용자 결정 2026-12-24.
 *
 * §13의2①은 「제11조제1항제8호에 따른 주택」을 「유상거래를 원인으로」, ②는 「제11조제1항제2호에 따른 무상취득」을 원인으로
 * 취득하는 경우의 세율이다. 분할의 표준세율은 §11①5호·6호라 어느 쪽도 아니고, ①·②가 없으면 ③(사치성 가산)도 없다.
 * 바로 답한 해석례는 찾지 못해 확인 필요로 고지한다. 당초 지분 초과분은 부동산세제과-3646이 §11①8호 또는 §13의2 세율 대상으로 본다.
 */
import { ACQUISITION } from "../legal-codes";
import { assessGiftSurcharge, assessMultiHouseSurcharge } from "./multi-house";
import { isOnerousHousingCause } from "./transitional-17473";

/** 공유물분할 주택 — §13의2①·② 원인(유상 4원인·증여·기부)으로 입력된 경우만. 부담부증여 분리 계산은 §15① 특례를 적용하지 않는다 */
export function isCoOwnershipSplitHousing(isHousing: boolean, specialRateType: string | undefined, cause: string): boolean {
  return isHousing && specialRateType === "co_ownership_split" &&
    (isOnerousHousingCause(cause) || cause === "gift" || cause === "donation");
}

/** 분할이 아니었다면 §13의2①·②에 해당했을 때만 고지를 돌려준다 */
export function coOwnershipSplitSurchargeNotice(p: {
  cause: string;
  multiHouse: Omit<Parameters<typeof assessMultiHouseSurcharge>[0], "isOnerousAcquisition">;
  gift: Parameters<typeof assessGiftSurcharge>[0];
}): string | undefined {
  const onerous = isOnerousHousingCause(p.cause);
  const wouldBe = onerous
    ? assessMultiHouseSurcharge({ ...p.multiHouse, isOnerousAcquisition: true })
    : assessGiftSurcharge(p.gift);
  if (!wouldBe.isSurcharged) return undefined;
  const provision = onerous ? ACQUISITION.MULTI_HOUSE_SURCHARGE : ACQUISITION.GIFT_SURCHARGE;
  return `당초 지분 이내 공유물·합유물 분할이라 ${provision} 주택 중과를 적용하지 않았습니다 — ` +
    `분할 취득의 표준세율은 ${ACQUISITION.RATE_CO_OWNERSHIP_SPLIT}(1천분의 23)이고, §13의2는 §11①8호 유상거래 주택(①)과 §11①2호 무상취득(②)에 적용되는 세율입니다. ` +
    `이 점에 직접 답한 해석례는 없어 확인 필요입니다. 당초 지분을 초과하는 부분은 ${ACQUISITION.RULING_SPLIT_EXCESS_HOUSING}에 따라 ` +
    `§13의2 중과 대상이 될 수 있으므로 이 계산에 넣지 말고 따로 계산해야 합니다.`;
}
