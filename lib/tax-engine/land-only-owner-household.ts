/**
 * V-3′ — 토지만 본인(`selfOwns === "land_only"`)인 주택에서 건물(주택) 소유자가 **양도일 현재 다른 세대**인 경우.
 *
 * 그 토지는 이 세대가 보유한 1주택에 딸린 토지가 아니다(「소득세법 시행령」 §154① 「1세대가 양도일 현재 국내에 1주택을 보유」).
 * 국세청 서면인터넷방문상담4팀-311(2006.02.17.): 「주택과 그 부수토지를 각각 다른 세대가 소유하다가 양도하는 경우 당해 토지는
 * … 1세대 1주택 부속토지로 보지 아니하는 것」 · 재일46014-1793(1996.07.30.): 「주택의 소유자와 세대를 달리하는 지분소유자의
 * 주택 부수토지에 대하여는 소유자별로 양도소득세가 과세」(둘 다 서면4팀-2512 본문 유사사례) · 조심 2008중3554(2009.04.28. 기각):
 * 「주택과 부수토지의 소유자가 상이하며 동일세대원이 아닌 경우 주택소유자가 아닌 다른 세대원이 양도한 부수토지는 과세됨」.
 *
 * ⇒ 1세대1주택 비과세(고가주택 12억 안분 포함)와 장기보유특별공제 표2(§95② 단서 — 「1세대 1주택(이에 딸린 토지를 포함한다)」)를
 *   적용하지 않는다. §155⑳ 거주주택 특례(「1세대가」 보유한 거주주택)도 건너뛴다(`transfer-tax.ts` STEP 2.5).
 *   미응답은 ⑧·⑫가 막는다(계획서 `carryover-phd-owner-split-residuals.plan.md` Q-2 a — 예·아니오 2택).
 *
 * 같은 세대면 1세대1주택으로 보되(재산46014-610 — 「동일세대원이 주택과 그 부수토지를 각각 소유하고 있는 경우에도 1세대가 1주택을
 * 소유하고 있는 것으로 보아」), 같은 회신은 「세대합가 이전기간」을 주택부수토지로서의 보유에서 뺀다. 나중에 취득한 토지의 보유요건은
 * G-3(`isLaterAcquiredLandExemptExcluded`)가 판정하고, 합가일은 입력받지 않아 고지만 단다(계획서 `land-only-later-land-holding.plan.md` Q-3 a).
 */
import { appurtenantCardHoldingStart } from "./appurtenant-card-holding-start";
import { revokeOneHouseExemption } from "./one-house/revoke-exemption";
import type { OneHouseJudgment } from "./one-house/types";
import { calculateHoldingPeriod } from "./tax-utils";
import type { TransferTaxInput } from "./types/transfer.types";
import { landOnlyBuildingNotSold, landOnlyNotSoldExcluded, LAND_ONLY_BUILDING_NOT_SOLD_EXPROPRIATION_NOTICE, LAND_ONLY_BUILDING_NOT_SOLD_NOTICE } from "./land-only-building-not-sold";
import { LAND_ONLY_BUILDING_NOT_SOLD_PRICE_NOTICE } from "./land-only-building-not-sold";
import { isLthdTable2SubjectAsset, resolveLthdTable2OneHouseAxis } from "./lthd-table2-subject";
import { meetsTable2ResidenceRequirement } from "./transfer-tax-exemption-residence-waivers";
import { resolveTable2SubjectResidenceMonths } from "./one-house/residence-months";
import { resolveAppurtenantLandLthdRate } from "./appurtenant-land-lthd-rate";

export const LAND_ONLY_OTHER_HOUSEHOLD_NOTICE =
  "토지만 본인 소유이고 건물(주택) 소유자가 양도일 현재 본인과 다른 세대라, 이 토지에는 1세대1주택 비과세와 " +
  "장기보유특별공제 표2(장기임대주택 거주주택 특례 포함)를 적용하지 않았습니다(「소득세법 시행령」 §154① · 조심 2008중3554).";

/** 중과가 원래 걸렸을 조합에만 단다(`transfer-tax.ts` — 다른 세대 조건을 뺀 반사실 판정). */
export const LAND_ONLY_OTHER_HOUSEHOLD_SURCHARGE_NOTICE =
  "토지만 본인 소유이고 건물(주택) 소유자가 양도일 현재 본인과 다른 세대라, 주택 수는 건물 소유자를 기준으로 보아 이 토지에는 " +
  "다주택 중과세율과 그에 따른 장기보유특별공제 배제를 적용하지 않았습니다(재산세과-3172 · 서면인터넷방문상담5팀-695).";

/** 다른 세대 토지의 단기세율(2년 미만 보유)이 주택이 아닌 일반 토지 기준으로 판정됐을 때 단다 — `landOnlyOtherHouseholdRateNotice`. */
export const LAND_ONLY_OTHER_HOUSEHOLD_RATE_NOTICE =
  "토지만 본인 소유이고 건물(주택) 소유자가 양도일 현재 본인과 다른 세대라, 이 토지의 단기 양도세율(보유 2년 미만)은 「주택, 조합원입주권」이 아닌 " +
  "일반 토지 기준으로 판정했습니다(서면법규과-944 · 「소득세법 시행령」 §167의5). 이 회신은 2014.1.1. 시행 세율 사건이고, 현행 세율표에 옮긴 적용은 " +
  "같은 문언 구조에 따른 해석이라 확인이 필요합니다.";

/**
 * 합쳤다가 분가한 뒤 **다시 합친** 경우의 합가일 안내 — 입력 칸은 «세대를 합친 날» 하나뿐이고 분가·재합가를 다룬 해석례는 찾지 못했다(계획서 `land-only-o11-o13-o14-o16-o17-measure.plan.md` O-13 · Q-2 a).
 * 재산46014-610은 «세대합가 **이전기간**» 제외만 답했으므로 문언에 가장 가까운 «양도일 현재까지 계속 같은 세대였던 기간의 시작일»(마지막 합가일)을 안내하되, 분가 기간 통산은 확인 필요로 병기한다.
 * 합가일 입력 칸(`AssetOwnershipSplitSection`)과 계산 고지 2종(주 카드 · 부수토지 카드)이 이 한 문장을 읽는다.
 */
export const LAND_ONLY_REPEATED_MERGE_NOTE =
  "합쳤다가 분가한 뒤 다시 합친 경우에는 양도일 현재까지 계속 같은 세대였던 기간의 시작일(마지막 합가일)을 합가일로 입력해야 하며, " +
  "분가했던 기간까지 통산하는지는 해석을 찾지 못해 확인이 필요합니다(재산46014-610은 «세대합가 이전기간» 제외만 답했습니다).";

/**
 * 합가일 — 토지만 본인 × 같은 세대 × 「합가함」으로 답하고 날짜를 넣은 경우만. 그 밖에는 `undefined`(처음부터 같은 세대로 본다).
 * 계획서 `land-only-household-merge-date.plan.md`.
 */
export function landOnlyHouseholdMergeDate(
  input: Pick<TransferTaxInput, "selfOwns" | "buildingOwnerSameHousehold" | "buildingOwnerHouseholdMerged" | "buildingOwnerHouseholdMergeDate">,
): Date | undefined {
  return input.selfOwns === "land_only" && input.buildingOwnerSameHousehold !== false && input.buildingOwnerHouseholdMerged === true
    ? input.buildingOwnerHouseholdMergeDate
    : undefined;
}

/** 합가일이 주어진 날짜보다 늦으면 합가일, 아니면 그 날짜 — 「주택부수토지로서 보유」 시작일의 `max`. */
export function laterOfMergeDate(date: Date, mergeDate: Date | undefined): Date {
  return mergeDate !== undefined && mergeDate.getTime() > date.getTime() ? mergeDate : date;
}

/**
 * 장특 표2 후보 연수 = 「주택 부수토지로서의 보유기간」 — 합가일이 주택 취득일보다 늦으면 합가일부터의 연수, 아니면 주택 보유연수(`defaultYears`).
 */
export function landOnlyAppurtenantHouseYears(input: TransferTaxInput, defaultYears: number): number {
  const merge = landOnlyHouseholdMergeDate(input);
  if (merge === undefined || merge.getTime() <= input.acquisitionDate.getTime()) return defaultYears;
  return calculateHoldingPeriod(merge, input.transferDate).years;
}

/**
 * 부수토지 카드 — 「주택부수토지로서」 보유개월. 시작일은 `max(카드 취득일, 짝 주택 취득일, 합가일)`(`appurtenantCardHoldingStart` — 재산46014-610 · §95④).
 * 짝 주택 취득일보다 늦지 않으면 `defaultMonths`(주택 취득일부터) 그대로다. 표2 보유연수·세율 기산이 같은 값을 쓴다(주 카드의 `landOnlyAppurtenantHouseYears`·`landOnlyRateInput`과 같은 규칙).
 */
export function appurtenantCardHouseHoldingMonths(
  v: TransferTaxInput["appurtenantHouseVerdict"],
  transferDate: Date,
  defaultMonths: number,
  cardAcquisitionDate?: Date,
): number {
  if (!v) return defaultMonths;
  const start = appurtenantCardHoldingStart(v, cardAcquisitionDate);
  if (start.getTime() <= v.houseAcquisitionDate.getTime()) return defaultMonths;
  const h = calculateHoldingPeriod(start, transferDate);
  return h.years * 12 + h.months;
}

/**
 * 부수토지 카드 표2의 「주택부수토지로서」 보유개월 — 짝 주택이 배우자 이월과세를 적용했으면 주택 보유를 그 배우자의 취득일부터 센다(법 §95④ 단서 · 사전-2022-법규재산-0523).
 * 그 밖에는 위 함수와 같다. 세율 기산은 위 함수를 그대로 쓴다.
 */
export function appurtenantCardTable2HoldingMonths(...args: Parameters<typeof appurtenantCardHouseHoldingMonths>): number {
  const [v, transferDate, , cardAcquisitionDate] = args;
  const donorDate = v?.houseSpouseGift?.donorAcquisitionDate;
  if (!v || !donorDate) return appurtenantCardHouseHoldingMonths(...args);
  const h = calculateHoldingPeriod(donorDate, transferDate);
  return appurtenantCardHouseHoldingMonths({ ...v, houseAcquisitionDate: donorDate }, transferDate, h.years * 12 + h.months, cardAcquisitionDate);
}

export function landOnlyBuildingOwnerOtherHousehold(
  input: Pick<TransferTaxInput, "selfOwns" | "buildingOwnerSameHousehold">,
): boolean {
  return input.selfOwns === "land_only" && input.buildingOwnerSameHousehold === false;
}

/**
 * STEP 1 — 토지만 본인 주택의 건물 소유자 세대에 따른 판정 보정.
 *
 * - 다른 세대: 판정이 비과세·부분 비과세를 냈으면 거두고 고지를 단다 — 과세 판정은 그대로(표2는 `isLthdTable2SubjectAsset`이 따로 끈다).
 *   §155⑳ 특례를 선언했으면 판정이 과세여도 고지한다 — 그 특례 단계를 건너뛰는 이유를 말한다(리뷰 게이트 F-1).
 * - 건물을 함께 양도하지 않음(SR1225-140): 다른 세대와 같은 자리에서 거두고 사유를 고지한다(`noticeKind: "not_sold"`) · 수용 예외는 거두지 않고 그 사실만 알린다.
 *   판정이 과세(§89② 배제 등)여도 「예」였다면 표2가 섰을 입력(`table2WouldApplyIfSold`)이면 「아니오」가 표2를 닫아 세액이 바뀌므로 같은 사유를 고지한다
 *   (`noticeKind: "not_sold_table2"` — 판정 메뉴는 거둔 비과세가 없어 카드로 싣지 않는다 · D3-X1). 「예」여도 표2가 서지 않으면(다른 주택 있음 · 거주 2년 미만 ·
 *   보유 3년 미만 등 — D3-Z1) 또는 통칙 95-0…1 비교에서 표1이 이기면(D3-Z3) 닫을 것이 없어 싣지 않는다.
 *   계약 총액을 모두 토지 양도가액으로 본 사실(`priceNotice`)은 판정 · 세대 · 수용 예외와 무관하게 세액을 바꾸므로 「아니오」마다 따로 한 번 싣는다(D3-W2).
 * - 같은 세대: 판정은 그대로 둔다. 합가 여부(처음부터 같은 세대 · 합가함 + 합가일)는 Zod(⑫ `landOnlyHouseholdMergeIssue`)가 필수로 받아
 *   보유·거주 기산에 이미 반영된다 — 종전 「합가일 확인 필요」 고지는 그 답이 없을 때만 떴는데 route로는 닿지 않아 지웠다(2026-11-23 I-26 표 확장 실측 · 사용자 지시).
 *
 * `noticeKind`는 판정 메뉴가 「적용되지 않은 특례」 카드의 라벨 · 근거를 고르는 데 쓴다(`one-house/land-only-verdict.ts` — D3-W1).
 */
export type LandOnlyHouseholdNoticeKind = "other_household" | "not_sold" | "not_sold_table2" | "not_sold_expropriation";

/**
 * 「예」(건물을 함께 양도)였다면 표2가 섰는가 — 표2 정본 술어(자산 축 · 1주택 축 · 거주 2년 요건)를 「예」 입력으로 그대로 부르고,
 * 보유 3년 진입요건은 공제율 정본(`calcLongTermRate`)에 「주택 부수토지로서의 보유기간」(`landOnlyRateInput`의 기산일 — 토지 · 주택 · 합가일 중 늦은 날)을 넣어 본다.
 * 표2가 서도 「예」의 토지분 공제율은 통칙 95-0…1 leaf(`resolveAppurtenantLandLthdRate` — 토지 전체 보유기간의 표1과 큰 공제율)라, 표1이 이기면(동률 포함)
 * 「아니오」의 표1(토지 자신의 보유연수 — `calcSplitGain`)과 공제율이 같아 닫는 것이 없다(D3-Z3).
 */
function table2WouldApplyIfSold(input: TransferTaxInput, deemedOneHouseBy155: boolean | undefined): boolean {
  const sold = { ...input, landOnlyBuildingSoldTogether: true };
  const residenceYears = Math.floor(resolveTable2SubjectResidenceMonths(sold) / 12);
  if (!isLthdTable2SubjectAsset(sold) || !resolveLthdTable2OneHouseAxis(sold, deemedOneHouseBy155) || !meetsTable2ResidenceRequirement(sold, residenceYears)) return false;
  const years = calculateHoldingPeriod(landOnlyRateInput(sold).acquisitionDate, sold.transferDate).years;
  const appurtenant = resolveAppurtenantLandLthdRate({
    landHoldingYears: calculateHoldingPeriod(sold.landAcquisitionDate ?? sold.acquisitionDate, sold.transferDate).years,
    houseHoldingYears: years,
    residenceYears,
    useTable2: true,
    transferDate: sold.transferDate,
  });
  return !appurtenant.table1Applied; // 표2 > 표1 ≥ 0 — 표2가 3년 진입요건에 걸려 0이면 여기서 false다
}

export function applyLandOnlyHouseholdRule(
  judgment: OneHouseJudgment,
  input: TransferTaxInput,
): { judgment: OneHouseJudgment; notice?: string; noticeKind?: LandOnlyHouseholdNoticeKind; priceNotice?: string } {
  if (input.selfOwns !== "land_only") return { judgment };
  const priceNotice = landOnlyBuildingNotSold(input) ? LAND_ONLY_BUILDING_NOT_SOLD_PRICE_NOTICE : undefined;
  const settled = judgment.isExempt || judgment.isPartialExempt;
  if (!settled && input.rentalHousingException?.applyException !== true) {
    // D3-X1 — 과세 판정이어도 「예」였다면 표2가 섰을 입력이면 「아니오」가 표2를 닫는다(`isLthdTable2SubjectAsset`) — 닫은 사유를 말한다(D3-Z1).
    if (landOnlyNotSoldExcluded(input) && table2WouldApplyIfSold(input, judgment.deemedOneHouseBy155))
      return { judgment, notice: LAND_ONLY_BUILDING_NOT_SOLD_NOTICE, noticeKind: "not_sold_table2", priceNotice };
    return { judgment, priceNotice };
  }
  const revoked = settled ? revokeOneHouseExemption(judgment) : judgment;
  if (landOnlyBuildingOwnerOtherHousehold(input)) return { judgment: revoked, notice: LAND_ONLY_OTHER_HOUSEHOLD_NOTICE, noticeKind: "other_household", priceNotice };
  // SR1225-140 — 건물을 함께 양도하지 않은 부수토지(시행규칙 §72② 본문). 거두는 자리는 다른 세대와 같다 · 수용 예외(후단)는 거두지 않고 그 사실만 알린다.
  if (landOnlyNotSoldExcluded(input)) return { judgment: revoked, notice: LAND_ONLY_BUILDING_NOT_SOLD_NOTICE, noticeKind: "not_sold", priceNotice };
  if (settled && priceNotice) return { judgment, notice: LAND_ONLY_BUILDING_NOT_SOLD_EXPROPRIATION_NOTICE, noticeKind: "not_sold_expropriation", priceNotice };
  return { judgment, priceNotice };
}

/**
 * 이 세대의 1세대1주택에 부수되는 토지로 보지 않는 토지만 양도인가 — 건물 소유자가 다른 세대(V-3′)이거나 건물을 함께 양도하지 않았다(SR1225-140 · 수용 예외 제외).
 * 표2 자산 축(`isLthdTable2SubjectAsset`)과 §155⑳ 특례 건너뛰기(`transfer-tax.ts`)가 쓴다. 다주택 중과 · 세율 기산 · 장기거주 축은 다른 세대만 본다(`landOnlyBuildingOwnerOtherHousehold`).
 */
export function landOnlyNotOneHouseLand(input: Pick<TransferTaxInput, "buildingOwnerSameHousehold"> & Parameters<typeof landOnlyNotSoldExcluded>[0]): boolean {
  return landOnlyBuildingOwnerOtherHousehold(input) || landOnlyNotSoldExcluded(input);
}

/**
 * 토지만 본인 — 세율 판정 입력의 취득일을 토지 취득일로 바꾼다(STEP 7 `transfer-tax.ts`와 같은 치환).
 * §155⑳ 특례의 G-3 세율 판정이 쓴다 — 특례 on/off가 같은 사실에서 같은 세율이어야 한다(계획서 `land-only-later-land-holding.plan.md` Q-1 a).
 */
export function landOnlyRateInput(input: TransferTaxInput): TransferTaxInput {
  if (input.selfOwns !== "land_only" || !input.landAcquisitionDate) return input;
  // 다른 세대 — 그 토지는 이 세대 주택의 부수토지가 아니라 일반 토지다(서면법규과-944 · 영 §167의5): 토지 취득일 · 비주택 세율.
  if (landOnlyBuildingOwnerOtherHousehold(input)) return { ...input, acquisitionDate: input.landAcquisitionDate, nonHousingForRate: true };
  // 비주택(상가·토지 등)은 주택부수토지가 아니라 토지 취득일 그대로다.
  if (input.propertyType !== "housing") return { ...input, acquisitionDate: input.landAcquisitionDate };
  // 같은 세대 — 주택부수토지로서의 보유기간 = `max(토지, 주택)`(소유자 같음과 같은 규칙 · `resolveAppurtenantLandRateBasisDate`).
  const start = laterOfMergeDate(input.landAcquisitionDate, landOnlyHouseholdMergeDate(input));
  return start.getTime() > input.acquisitionDate.getTime() ? { ...input, acquisitionDate: start } : input;
}

/** 다른 세대 토지만 본인 주택의 토지 보유가 2년 미만이면 일반 토지 단기세율 고지(그 밖에는 세율 종류가 값에 닿지 않아 말하지 않는다). */
export function landOnlyOtherHouseholdRateNotice(input: TransferTaxInput): string | undefined {
  if (!landOnlyBuildingOwnerOtherHousehold(input) || input.propertyType !== "housing" || !input.landAcquisitionDate) return undefined;
  return calculateHoldingPeriod(input.landAcquisitionDate, input.transferDate).years < 2 ? LAND_ONLY_OTHER_HOUSEHOLD_RATE_NOTICE : undefined;
}

/**
 * 합가일을 반영했다는 고지 — 합가일이 토지·주택 취득일보다 늦어 계산이 달라졌을 때만(그 밖에는 값에 닿지 않아 말하지 않는다).
 * 세율 기산에 합가일을 반영한 것은 정면 해석이 없는 유추다(계획서 Q-2 a) — 확인 필요를 병기한다.
 */
export function landOnlyMergeDateAppliedNotice(input: TransferTaxInput): string | undefined {
  const merge = landOnlyHouseholdMergeDate(input);
  if (merge === undefined || !input.landAcquisitionDate) return undefined;
  if (merge.getTime() <= Math.max(input.landAcquisitionDate.getTime(), input.acquisitionDate.getTime())) return undefined;
  return (
    `토지만 본인 소유이고 건물(주택) 소유자와 같은 세대라, 입력하신 세대 합가일(${merge.toISOString().slice(0, 10)})부터를 이 토지의 주택부수토지 보유기간으로 보아 ` +
    "1세대1주택 비과세 보유요건·장기보유특별공제 표2 보유연수·단기세율 보유기간을 판정했습니다(재산46014-610 · 부동산거래관리과-515). " +
    "단기세율 보유기간에 합가일을 반영한 것은 정면 해석이 없는 유추라 확인이 필요합니다. " +
    LAND_ONLY_REPEATED_MERGE_NOTE
  );
}

/**
 * 거주기간을 합가일 이후만 통산했다는 고지 — 합가일이 주택 취득일보다 늦고 거주기간이 입력돼 계산에 쓰였을 때만(그 밖에는 값에 닿지 않아 말하지 않는다).
 * 같은 규칙을 1세대1주택 비과세 거주요건은 서면인터넷방문상담4팀-331(2006.2.17.)·-3794(2006.11.17.), §155⑳1호 거주요건은 기준-2025-법규재산-0040이 정면으로 답했다.
 * 정면 해석이 없는 것은 장기보유특별공제 표2 거주분뿐이라 «확인이 필요합니다»는 거기에만 건다(계획서 `land-only-merge-residence-self-required.plan.md` Q-2 a — #2691 서술 정정).
 * 2006년 두 해석은 구 시행령 시기라 요건의 문턱이 아니라 기간 계산 방식에 한해 인용한다(부동산거래관리과-764·-515도 같은 취지).
 * 토지 소유자가 법 §88 6호의 사유(취학·질병의 요양·근무상 또는 사업상의 형편)로 일시 퇴거한 기간은 «나머지 세대원이 거주하면 세대전원이 거주한 것»이라는 법리(재산세과-3173·-835 · §155⑳ 서면-2019-부동산-2077)가 있으나
 * 토지·건물 소유자가 다른 경우의 직접 해석은 없어 사실판단·직접 해석 미확인을 함께 고지한다. 표2 거주분은 조심 2024서2733 1건뿐이라 확인 필요를 유지한다(계획서 `land-only-merge-residence-temporary-absence.plan.md` O-15 Q-1~4 a).
 */
export function landOnlyMergeResidenceNotice(input: TransferTaxInput): string | undefined {
  const merge = landOnlyHouseholdMergeDate(input);
  if (merge === undefined || merge.getTime() <= input.acquisitionDate.getTime() || !(input.residencePeriodMonths > 0)) return undefined;
  return (
    `토지만 본인 소유이고 건물(주택) 소유자와 같은 세대라, 거주기간은 입력하신 세대 합가일(${merge.toISOString().slice(0, 10)}) 이후 동일세대원으로서 주택 소유자와 함께 거주한 기간만 통산하는 것으로 보았습니다` +
    "(1세대1주택 비과세 거주요건: 서면인터넷방문상담4팀-331(2006.2.17.)·-3794(2006.11.17.), 부동산거래관리과-764(2010.6.3.)·-515(2012.9.27.) — 구 시행령 시기의 기간 계산 방식 해석 · 「소득세법 시행령」 §155⑳1호 거주요건: 기준-2025-법규재산-0040). " +
    "입력하신 거주기간에 본인이 취학·질병의 요양·근무상 또는 사업상의 형편으로 일시 퇴거한 기간(소유자가 거주)이 들어 있다면, 세대원 일부가 일시 퇴거해도 나머지 세대원이 거주하면 세대전원이 거주한 것으로 보는 해석(재산세과-3173(2008.10.7.)·-835(2009.11.25.), §155⑳은 서면-2019-부동산-2077(2020.1.22.))에 따른 것이며 일시 퇴거 해당 여부는 사실판단입니다. 토지·건물 소유자가 다른 경우를 직접 다룬 해석은 확인하지 못했습니다. " +
    "장기보유특별공제 표2 거주분에 같은 규칙을 적용한 것은 정면 해석이 없는 유추로 확인이 필요합니다(일시 퇴거 기간은 조심 2024서2733이 장기보유특별공제 거주기간에 포함했으나 국세청 해석은 없습니다)."
  );
}
