/**
 * 「함께 양도」에 같은 날 양도하는 주택이 2채 이상 묶였을 때의 차단 (소득세법 시행령 §154⑨ · 결정 #40 하위 1 가).
 *
 * 함께 양도는 명부를 **주 자산에만** 두고 컴패니언은 주 자산의 세대 주택 수를 그대로 받는다
 * (`bundled-split-helpers.ts`). 같은 날 판 주택끼리의 양도 순서(§154⑨)를 넣을 길이 없어, 명부에 상대 주택을 넣으면 둘 다 과세,
 * 비우면 둘 다 비과세(어느 순서로도 나오지 않는 값)로 계산된다. 그래서 **순서가 결론을 가를 수 있을 때**(1세대 비과세가 가능한
 * 세대이거나 묶인 주택 중 하나라도 조정대상지역 — SR1225-79 · Q-40)만 막고 주택별 계산으로 안내한다. 한 계약 총액을 자동으로 나눠 주던 편의는 사라진다.
 *
 * 같은 물건을 지분으로 나눠 넣은 묶음(`isFullFractionalBundle`)은 주택 한 채라 대상이 아니다.
 */
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";
import { isFullFractionalBundle } from "@/lib/calc/transfer-tax-api-asset-basics";
import { getOwnershipRatio } from "@/lib/calc/transfer-tax-api-asset-basics";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { sameDayOrderMayDecide } from "@/lib/calc/same-day-transfer-order";
import { calcEffectiveIsRegulatedAtTransfer, type RegulatedFlagsForm } from "@/lib/calc/effective-regulated-at-acquisition";
import { companionRegulatedFlags } from "@/lib/calc/effective-regulated-at-acquisition";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

/** 같은 주택의 지분 카드 + 다른 자산 — 지분 분할(전 자산이 같은 물건의 지분)이 아니라 카드마다 주택 한 채로 센다. ⑧·⑫ 공용 문구. */
export const SAME_HOUSE_SHARES_WITH_OTHER_ASSET_MESSAGE =
  "같은 주택을 지분으로 나눠 입력한 자산이 다른 자산과 함께 묶여 있습니다. 지분 분할 계산은 모든 자산이 같은 물건의 지분일 때만 할 수 있고, " +
  "지금 묶음에서는 지분마다 주택 한 채로 세게 됩니다. 이 조합의 계산은 아직 지원하지 않습니다(연간 합산도 주택의 지분 분할은 받지 않습니다). " +
  "다른 자산을 빼면 주택 지분은 계산할 수 있지만, 따로 계산한 세액을 더한 값에는 기본공제·세율의 합산이 반영되지 않습니다 — 확인 필요.";

/** 같은 소재지의 지분 주택 카드가 둘 이상(지분 합 100% 이하)인가. 소재지가 없으면 판정하지 않는다. */
function hasSameAddressShares(housing: { asset: AssetForm }[]): boolean {
  const sums = new Map<string, { count: number; ratio: number }>();
  for (const { asset } of housing) {
    const ratio = getOwnershipRatio(asset);
    const street = (asset.addressJibun || asset.addressRoad || "").trim();
    if (ratio >= 1 || !street) continue;
    const key = [street, asset.addressDetail, asset.addressDong, asset.addressHo, asset.buildingName].map((v) => (v ?? "").trim()).join("|");
    const prev = sums.get(key) ?? { count: 0, ratio: 0 };
    sums.set(key, { count: prev.count + 1, ratio: prev.ratio + ratio });
  }
  return [...sums.values()].some((v) => v.count >= 2 && v.ratio <= 1 + 1e-9);
}

/** 차단 사유 + 사유를 붙일 자산 인덱스(첫 번째 컴패니언 주택). 해당 없으면 null. */
export function sameDayHousingBundleIssue(
  form: Pick<TransferFormData, "assets" | "isOneHousehold" | "assetSplitMode" | "regionCode"> & RegulatedFlagsForm,
): { message: string; assetIndex: number } | null {
  const assets = form.assets ?? [];
  if (assets.length < 2 || isFullFractionalBundle(assets, form.assetSplitMode)) return null;
  const housing = assets
    .map((asset, index) => ({ asset, index }))
    .filter(({ asset }) => isOneHouseExemptionAsset(asset.assetKind));
  if (housing.length < 2) return null;
  // 조정대상지역은 ④와 같은 실효값 — 저장 토글만 보면 Step4를 건너뛴 주소 문자열 입력에서 차단이 빠진다.
  // SR1225-79(Q-40) — 묶인 주택 중 **하나라도** 조정대상지역이면 막는다. 첫 자산만 보면 비조정 주 자산 + 조정 컴패니언이 통과했다.
  //   컴패니언은 ④가 싣는 값(`companionRegulatedFlags` — 자기 소재지·양도일)을 읽는다. 소재지가 없어 판정하지 못하면 ④도 싣지 않는다(주 자산 값).
  const anyRegulated =
    calcEffectiveIsRegulatedAtTransfer(form) ||
    housing.some(({ asset, index }) => index > 0 && companionRegulatedFlags(asset, form.transferDate ?? "").isRegulatedArea === true);
  if (!sameDayOrderMayDecide({ isOneHousehold: form.isOneHousehold, isRegulatedArea: anyRegulated })) return null;
  // 같은 주택의 지분이면 「주택 N채」·다건 안내가 맞지 않는다 — 다건은 주택 지분 분할을 받지 않는다.
  if (hasSameAddressShares(housing)) return { assetIndex: housing[1].index, message: SAME_HOUSE_SHARES_WITH_OTHER_ASSET_MESSAGE };

  // 다건(연간 합산)이 받는 자산이면 「다건의 별도 양도 건」으로, 막는 자산(재개발 아파트·겸용주택·부담부증여·이월과세 등)이 섞이면 주택별 단건 + 칩으로 보낸다.
  const multiCan = (asset: AssetForm) =>
    validateMultiSupportedMode({ ...(form as TransferFormData), assets: [asset] }) === null;
  const allMultiCan = housing.every(({ asset }) => multiCan(asset));
  const how = allMultiCan
    ? "연간 합산(다건) 계산에서 주택마다 별도 양도 건으로 입력하고, 각 건의 「다른 보유 주택 목록」에 같은 날 양도하는 다른 주택을 넣어 양도 순서를 고르세요."
    : "주택마다 단건으로 계산하되, 각 건의 「다른 보유 주택 목록」에 같은 날 양도하는 다른 주택을 넣어 양도 순서를 고르세요(연간 합산은 별도로 합니다).";
  return {
    assetIndex: housing[1].index,
    message:
      `같은 날 양도하는 주택이 ${housing.length}채 함께양도로 묶여 있습니다. 2개 이상의 주택을 같은 날 양도하면 거주자가 선택하는 순서대로 양도한 것으로 보는데` +
      `(${TRANSFER.SAME_DAY_TRANSFER_ORDER}), 함께양도에서는 그 순서를 입력할 수 없어 비과세·중과 판정이 어긋납니다. ${how}`,
  };
}
