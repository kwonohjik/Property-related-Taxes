/**
 * 양도세 부담부증여 — 인수채무가 증여가액 이상이면 앞 증여를 쓰지 않는다.
 *
 * 채무액 부분은 양도(소득세법 §88 1호 후단)라 이번에 증여받은 재산이 없고, 엔진은 증여세를 계산하지 않는다
 * (`buildBurdenedGiftGiftTax` — 무상이전분 0 이하). 그런데 입력 검사는 쓰이지 않는 사전증여 행의 산출세액·과세표준·
 * 납부세액공제를 요구해 계산을 막았다(사용자 결정 2026-12-25·12-26 — 채무 = 증여가액이면 앞 증여를 살펴보지 않는다).
 * ④(단건·다건 요청 본문)와 ⑧이 같은 사본을 써서 행을 싣지도 검사하지도 않는다. 폼에 입력한 값은 그대로 남는다.
 *
 * 판정은 엔진이 증여세를 1회 계산하는 단위와 같다: 단건 = 자산(공유 지분이면 지분분) · 지분 분할 취득 = 물건 전체 ·
 * 함께 부담부증여 = 증여계약 전체(채무가 계약 단위로 재배분된다 — 소득세법 시행령 §159).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import { burdenedGiftPreDeemedBasis } from "@/lib/tax-engine/burdened-gift-valuation";
import { computeDebtRatio } from "@/lib/tax-engine/burdened-gift-valuation";
import { buildBurdenedGiftInfo } from "./transfer-tax-api-burdened-gift";
import { buildCompanionBurdenedGiftWholeInfo } from "./transfer-tax-api-burdened-gift";
import { getOwnershipRatio, isFullFractionalBundle } from "./transfer-tax-api-helpers";

type BgForm = Pick<TransferFormData, "assets" | "assetSplitMode" | "transferDate">;

const isBurdenedGift = (a: AssetForm) => a.transferType === "burdened_gift" || a.acquisitionCause === "burdened_gift";

export function bgDebtCoversGift(form: BgForm): boolean {
  const { assets, transferDate } = form;
  // 지분 분할 취득의 둘째 이후 카드에는 양도 형태 칸이 없다(기본값 「일반 양도」로 남는다) — 첫 카드가 정한다.
  const isAxisB = isFullFractionalBundle(assets, form.assetSplitMode);
  if (assets.length === 0 || !(isAxisB ? assets.slice(0, 1) : assets).every(isBurdenedGift)) return false;
  const contractBundle = assets.length > 1 && !isAxisB;
  const info = (
    contractBundle
      ? buildCompanionBurdenedGiftWholeInfo(assets.map((a) => buildBurdenedGiftInfo(a)), assets.map((a) => getOwnershipRatio(a)))
      : buildBurdenedGiftInfo(assets[0])
  ) as unknown as BurdenedGiftInfo;
  const ratio = assets.length === 1 ? getOwnershipRatio(assets[0]) : 1;
  const { giftValue } = burdenedGiftPreDeemedBasis(info, ratio < 1 ? ratio : undefined, transferDate);
  return giftValue > 0 && computeDebtRatio(info, giftValue).assumedDebtAmount >= giftValue;
}

/** 쓰이지 않는 사전증여 행을 뺀 폼 사본 — 뺄 것이 없으면 같은 객체 */
export function withoutUnusedBgPriorGifts(form: TransferFormData): TransferFormData {
  if (!form.assets?.some((a) => (a.bgPriorGifts?.length ?? 0) > 0) || !bgDebtCoversGift(form)) return form;
  return { ...form, assets: form.assets.map((a) => (a.bgPriorGifts?.length ? { ...a, bgPriorGifts: [] } : a)) };
}
