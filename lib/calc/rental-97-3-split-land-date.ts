/**
 * §97의3 임대기간 분 안분(조특령 §97의3⑤)에 관여하는 **토지 취득일** — ⑤ 안내와 ⑧ 필수 판정의 단일 소스.
 *
 * 토지·건물을 모두 본인이 소유하고 취득일이 실제로 다른 주택에서만 값이 있다. 엔진은 같은 조건을
 * `selfOwns === "both"` + 두 취득일 비교로 판정한다(`transfer-tax-lthd-rental97-split.ts` · `rental-97-router.ts`).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { bgHouseSplitMode } from "./bg-house-split";
import { effectiveSelfOwns } from "./self-owns-scope";
import { isSeparateAcquisition } from "./transfer-tax-split-acq-mode";

export function rental973SplitLandDate(asset: AssetForm): string | undefined {
  // 부담부증여 주택은 분리 여부를 정하는 술어가 따로 있다(④가 그 파트 값을 싣고 엔진이 날짜로 분리한다). 이월과세 부담부증여는 취득일 축이 증여자라 묻지 않는다.
  if (asset.transferType === "burdened_gift") return bgHouseSplitMode(asset) === "own" ? asset.landAcquisitionDate : undefined;
  if (effectiveSelfOwns(asset) !== "both" || !isSeparateAcquisition(asset)) return undefined;
  return asset.landAcquisitionDate;
}
