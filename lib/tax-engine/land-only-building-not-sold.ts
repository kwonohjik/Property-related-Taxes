/**
 * SR1225-140(Q-15) — 「토지만 양도」 주택에서 **건물을 이번 계약으로 함께 양도하지 않은** 경우(`landOnlyBuildingSoldTogether === false`).
 *
 * 「소득세법 시행규칙」 §72② 본문: 「영 제154조제1항을 적용할 때 주택에 부수되는 토지를 분할하여 양도 … 하는 경우에 그 양도하는 부분의 토지는
 * 법 제89조제1항제3호가목에 따른 1세대1주택에 부수되는 토지로 보지 아니하며」. 부수토지 전부를 건물 없이 양도한 경우를 직접 답한 것은
 * 서면-2016-부동산-5151(2016.10.17.)이고, 그 회신은 한 사람이 주택과 토지를 모두 가진 사안이다 — 건물을 같은 세대의 다른 사람이 가진 경우는 유추다.
 * ⇒ 1세대1주택 비과세와 장기보유특별공제 표2를 적용하지 않는다(거두는 자리는 다른 세대와 같다 — `applyLandOnlyHouseholdRule` · `isLthdTable2SubjectAsset`).
 *   다주택 중과 축은 그대로다(Q-15 · 서면5팀-3201).
 *
 * 후단(수용 예외): 「주택 및 그 부수토지의 일부가 … 협의매수ㆍ수용 … 되는 경우의 해당 주택(그 부수토지를 포함한다)과 그 양도일 또는 수용일부터
 * N년 이내에 양도하는 잔존토지 및 잔존주택(그 부수토지를 포함한다)은 그러하지 아니하다」 — 두 경우를 함께 받는다:
 *   · 이번 양도 자체가 협의매수 · 수용(수용일 = 양도일)
 *   · 수용일부터 N년 안에 양도하는 잔존토지(N = `land-split-sale-remnant-era.ts`)
 * 입력은 새로 만들지 않고 §154① 단서 「수용」 선언(`oneHouseExemptionProviso` — 수용일 · 사업인정 고시일)을 쓴다. 영 §154①2호 가목의
 * 「사업인정 고시일 전에 취득」 요건은 §155① 후단 선례(`one-house/expropriation-remnant-155-1.ts`)와 같은 술어로 본다. 수용일 모름 = 예외 불성립.
 */
import { isWithinDeadline } from "./civil-period";
import { expropriationNoticeDateRequirementApplies } from "./data/one-house-154-1-proviso-era";
import { resolveLandSplitSaleRemnantYears } from "./data/land-split-sale-remnant-era";
import type { TransferTaxInput } from "./types/transfer.types";
import { LAND_SPLIT_SALE_RULE } from "./legal-codes/transfer-one-house";
import { TRANSFER } from "./legal-codes";

const dayIndex = (d: Date) => Math.floor(d.getTime() / 86_400_000);

// 날짜는 선택 — 자산 축만 넘기는 호출(`isLthdTable2SubjectAsset` 단위 테스트 등)은 수용 예외를 보지 않는다(엔진 입력에는 늘 있다).
type NotSoldInput = Pick<TransferTaxInput, "propertyType" | "selfOwns" | "landOnlyBuildingSoldTogether" | "oneHouseExemptionProviso"> &
  Partial<Pick<TransferTaxInput, "acquisitionDate" | "transferDate">>;

/** 「토지만 양도」 주택에서 건물을 함께 양도하지 않았다고 답했는가(미응답 = 종전 동작 — ⑧·⑫가 막는다). */
export function landOnlyBuildingNotSold(input: Pick<TransferTaxInput, "propertyType" | "selfOwns" | "landOnlyBuildingSoldTogether">): boolean {
  return input.propertyType === "housing" && input.selfOwns === "land_only" && input.landOnlyBuildingSoldTogether === false;
}

/** §72② 후단 — 협의매수 · 수용되는 그 토지 또는 수용일부터 N년 안의 잔존토지인가. */
export function landSplitSaleExpropriationException(input: Omit<NotSoldInput, "propertyType" | "selfOwns" | "landOnlyBuildingSoldTogether">): boolean {
  const p = input.oneHouseExemptionProviso;
  const { acquisitionDate, transferDate } = input;
  if (p?.reason !== "expropriation" || !p.expropriationDate || !acquisitionDate || !transferDate) return false;
  if (expropriationNoticeDateRequirementApplies({ acquisitionDate, transferDate }) && !(p.businessApprovalDate && acquisitionDate < p.businessApprovalDate)) return false;
  const exp = dayIndex(p.expropriationDate);
  const transfer = dayIndex(transferDate);
  if (exp === transfer) return true;
  return exp < transfer && isWithinDeadline(p.expropriationDate, resolveLandSplitSaleRemnantYears(transferDate), transferDate);
}

/** 1세대1주택에 부수되는 토지로 보지 않는가 — 건물을 함께 양도하지 않았고 수용 예외도 서지 않는다. */
export function landOnlyNotSoldExcluded(input: NotSoldInput): boolean {
  return landOnlyBuildingNotSold(input) && !landSplitSaleExpropriationException(input);
}

export const LAND_ONLY_BUILDING_NOT_SOLD_NOTICE =
  "건물을 이번 계약으로 함께 양도하지 않고 주택의 부수토지만 양도해, 이 토지에는 1세대1주택 비과세와 장기보유특별공제 표2(장기임대주택 거주주택 특례 포함)를 적용하지 않았습니다" +
  `(${LAND_SPLIT_SALE_RULE.MAIN} · 서면-2016-부동산-5151). ` +
  "그 회신은 한 사람이 주택과 토지를 모두 가진 사안이라, 건물 소유자가 같은 세대의 다른 사람이면 확인이 필요합니다.";

export const LAND_ONLY_BUILDING_NOT_SOLD_EXPROPRIATION_NOTICE =
  "건물을 함께 양도하지 않은 주택의 부수토지이지만, 협의매수 · 수용되는 토지이거나 수용일부터 기한 안에 양도하는 잔존토지라 1세대1주택에 부수되는 토지로 보아 " +
  `판정했습니다(${LAND_SPLIT_SALE_RULE.MAIN} 후단 — 2013.2.23. 전 양도는 3년, 그 뒤는 5년 · ${LAND_SPLIT_SALE_RULE.REMNANT_5Y_ADDENDA}).`;

/**
 * 계약 총액을 모두 토지 양도가액으로 본 사실 — 「아니오」면 판정 · 세대 · 수용 예외와 무관하게 세액에 닿는다(`transfer-tax-split-sale-price.ts`).
 * 비과세 · 표2를 닫은 사유(위 두 고지)와 나눠 「아니오」마다 한 번 싣는다(D3-W2).
 */
export const LAND_ONLY_BUILDING_NOT_SOLD_PRICE_NOTICE =
  "건물을 이번 계약으로 함께 양도하지 않아 계약 총액은 모두 토지 양도가액으로 보았습니다 — 토지와 건물의 양도가액 구분 · 안분은 " +
  `토지와 건물 등을 함께 양도한 경우에 하는 것이라(${TRANSFER.SPLIT_DECLARED_VALUE}) 건물 기준시가로 나누지 않았습니다.`;
