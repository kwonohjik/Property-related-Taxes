/**
 * 양도세 계산기 부담부증여 — 「받는 사람이 증여자와 같은 세대인가」의 노출 게이트·조립 (⑤·④ 공용).
 *
 * 문구는 증여세 화면과 같다(`gift-burdened-donee-household.ts`). 판정·근거는 엔진 `one-house/donee-household.ts`.
 * ⑧은 `transfer-bg-donee-household-validate.ts` — ④(`buildBurdenedGiftInfo`)가 이 파일을 읽으므로 폼 도출 모듈을 끌어오면 순환 import가 된다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";

type DoneeFields = Pick<AssetForm, "transferType" | "assetKind" | "bgDonorRelation" | "bgDoneeSameHousehold">;

/** 1세대1주택 비과세를 판정하는 자산(주택 · 완공 아파트)의 부담부증여인가 */
export function bgDoneeHouseholdAsked(asset: DoneeFields): boolean {
  return asset.transferType === "burdened_gift" && isOneHouseExemptionAsset(asset.assetKind);
}

/** ④ — 배우자는 관계로 엔진이 정하므로 싣지 않는다. */
export function bgDoneeSameHouseholdPayload(asset: DoneeFields): { doneeSameHousehold?: boolean } {
  if (!bgDoneeHouseholdAsked(asset) || asset.bgDonorRelation === "spouse" || !asset.bgDoneeSameHousehold) return {};
  return { doneeSameHousehold: asset.bgDoneeSameHousehold === "yes" };
}
