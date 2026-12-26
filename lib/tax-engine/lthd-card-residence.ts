/**
 * 부수토지 **카드**의 거주기간별 공제율이 쓰는 거주 — 그 카드(토지) 보유기간 중 거주.
 * 공제율 계산(`transfer-tax-lthd.ts`)과 STEP 4 산식(`transfer-tax-lthd-982-step.ts`)이 같은 값을 읽는다.
 * 산식이 주택의 거주 연수를 읽으면 「거주 3년×4%」가 적힌 채 공제율에는 0년이 쓰인다.
 */
import { calculateHoldingPeriod } from "./tax-utils";
import { resolveLandHoldingResidence, type LandHoldingResidence } from "./transfer-land-holding-residence";
import type { TransferTaxInput } from "./types/transfer.types";

/** 함께 양도 부수토지 카드(L-1b)인가 */
type AppurtenantCardFacts = Pick<TransferTaxInput, "propertyType" | "landNature" | "primaryContextForCompanionRate">;
const isAppurtenantLandCard = (i: AppurtenantCardFacts): boolean =>
  i.propertyType === "land" && i.landNature === "appurtenant_to_housing" && !!i.primaryContextForCompanionRate;

/** L-1b 카드의 본인 거주 개월 — 구간 입력은 ④가 실은 겹침 개월, 직접 입력은 카드 보유 개월로 상한. */
export const appurtenantCardResidenceMonths = (
  input: Pick<TransferTaxInput, "landHoldingResidenceMonths" | "residencePeriodMonths">,
  cardHoldingMonths: number,
): number => input.landHoldingResidenceMonths ?? Math.min(input.residencePeriodMonths, cardHoldingMonths);

/** 겸용주택 파트 카드(주택 부수토지) — 토지를 건물보다 나중에 취득했으면 걸린다. 그 밖의 카드·자산은 `undefined`. */
export function mixedPartCardLandResidence(input: TransferTaxInput): LandHoldingResidence | undefined {
  const house = input.appurtenantHouseAcquisitionDate;
  return house && input.propertyType === "housing"
    ? resolveLandHoldingResidence({ ...input, acquisitionDate: house, landAcquisitionDate: input.acquisitionDate }, "both")
    : undefined;
}

/** 카드의 거주분 공제율 산정 연수 — 카드가 아니거나 주택과 같은 거주를 쓰면 `undefined`. */
export function cardRateResidenceYears(input: TransferTaxInput): number | undefined {
  if (isAppurtenantLandCard(input)) {
    const holding = calculateHoldingPeriod(input.acquisitionDate, input.transferDate);
    const months = appurtenantCardResidenceMonths(input, holding.years * 12 + holding.months);
    return Math.floor((months + (input.carryoverRateResidence?.land ?? 0)) / 12);
  }
  const part = mixedPartCardLandResidence(input);
  return part?.applies ? Math.floor(part.months / 12) : undefined;
}
