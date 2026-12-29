/**
 * 주택보다 **나중에** 취득한 부수토지의 거주요건 — 판정 leaf.
 *
 * 토지 취득 당시 조정대상지역이면 그 토지분에도 거주 2년이 필요하고, 거주는 **토지 보유기간 중** 것만 센다.
 * 근거: 기획재정부 재산세제과-1539(국유지 불하 · 사전-2021-법규재산-1309가 적용) · 재산22601-1802 · 부동산거래관리과-288. 일반 매매·상속·증여는 유추다(결과에 확인 필요 고지).
 * 설계: `docs/00-pm/later-land-residence-requirement.plan.md` §2(R1~R12) · §9(동일세대 증여·상속).
 *
 * 분리취득 주택(`transfer-tax-appurtenant-land.ts`) · 부수토지 카드(F-13) · 겸용(`transfer-tax-mixed-use-exemption.ts`)이 이 파일 하나를 쓴다.
 * 수용 단서의 토지 기한 2함수는 순환 import를 피하려 여기 둔다(`transfer-tax-appurtenant-land.ts`가 재export).
 */
import { isRegulatedByBjdCode } from "./data/regulated-areas";
import { expropriationNoticeDateRequirementApplies } from "./data/one-house-154-1-proviso-era";
import { ONE_HOUSE_RESIDENCE } from "./legal-codes/transfer-one-house";
import { TRANSFER } from "./legal-codes";
import type { RebuildLandTerms } from "./one-house/self-rebuild-aggregation";
import { resolveExemptionProviso, type ResidenceReqInput } from "./transfer-tax-exemption-holding";
import { twoHouseSpecialCountHolds } from "./transfer-tax-exemption-special-houses";
import { qualifiesLongTermMortgageResidenceExemption, qualifiesWinWinRental } from "./transfer-tax-exemption-residence-waivers";
import { resolveExemptionHouseCountExclusions } from "./transfer-tax-house-exclusion-step";
import { resolveHceGeneralHouseAcquisitionDate } from "./one-house/hce-general-house-acquisition-date";
import { meetsReplacementHouse } from "./one-house/replacement-house";
import { landHoldingMonthsOf } from "./transfer-land-holding-residence";
import { giftHouseholdConsolidationStart, giftHouseholdPriorResidenceMonths, maxPriorResidenceMonthsBetween } from "./one-house/gift-household-basis";
import { format } from "./utc-date";
import type { TransferTaxInput } from "./types/transfer.types";

/** 나중 취득 부수토지가 1세대1주택 비과세에서 빠진 원인 — 둘 다 걸리면 `holding`(보유요건)이 우선한다. */
export type LaterLandExclusionCause = "holding" | "residence";

/**
 * 동일세대 상속 토지의 거주요건 — **결정이 바뀌면 이 값 하나만 바꾼다.**
 * `exempt`: 요건을 걸지 않는다(+ 확인 필요) · `rejudge_from_decedent`: 증여처럼 피상속인 취득일로 다시 판정한다.
 * `as`로 둔다 — 타입 주석만 달면 TS가 리터럴로 좁혀 다른 갈래 비교가 TS2367이 된다.
 */
const SAME_HOUSEHOLD_INHERITANCE_RULE = "exempt" as "exempt" | "rejudge_from_decedent";

/** 나중 취득 토지를 증여·상속으로 받았고 상대방이 **동일세대**로 확인된 경우에만 싣는다(없으면 토지 취득일 그대로 판정). */
export interface LandSameHousehold {
  /** 질문한 원인 — `acquisitionCause`를 읽지 않는다(이월과세 A/B 시나리오가 원인을 바꾼다) */
  cause: "gift" | "inheritance";
  /** 증여자·피상속인이 그 토지를 취득한 날 — **거주요건 판정에만** 쓴다(보유요건·장특·세율 기산은 그대로) */
  basisDate: Date;
  /** [기준일, 양도일]의 거주 겹침 개월 — 구간 입력일 때만 */
  residenceMonths?: number;
  /** 법정동코드가 없을 때만 읽는 기준일의 조정대상지역 여부 — 둘 다 없으면 지정 중으로 본다 */
  wasRegulatedAtBasisDate?: boolean;
}

/**
 * 5A — 나중에 취득한 부수토지도 「소득세법 시행령」 제154조 제1항 단서 제2호 가목(수용)이 덮는가.
 *
 * 단서는 1~3호에 해당하면 「그 보유기간 및 거주기간의 제한을 받지 않」는다고 하고, 가목의 대상은
 * 「주택 및 그 부수토지(사업인정 고시일 전에 취득한 주택 및 그 부수토지에 한한다)」다. 가목이 성립하고 토지도 고시일 **전**(당일은 「전」이 아니다)에
 * 취득했으면 토지분에 보유·거주요건을 걸지 않는다. 고시일 이후 취득한 토지는 괄호 밖이다. 괄호가 없는 연혁 구간(2006.2.9. 전 양도·부칙 제30조① 경과)은
 * 주택 쪽 판정과 같은 leaf(`expropriationNoticeDateRequirementApplies`)가 정한다.
 * 나중에 취득한 부수토지에 이 단서를 적용한 정면 해석례는 확인하지 못했다(2026-10-11 사용자 결정 — 문언대로 + 확인 필요 고지).
 *
 * 반환: `undefined` 단서 불성립 · `null` 괄호 없는 연혁(취득일 무관) · `Date` 이 날(사업인정 고시일) 전에 취득한 토지만.
 * F-13 부수토지 카드는 짝 주택의 이 값을 `appurtenantHouseVerdict.expropriationLandCutoff`로 받는다.
 */
export function expropriationProvisoLandCutoff(input: ResidenceReqInput): Date | null | undefined {
  const p = input.oneHouseExemptionProviso;
  if (p?.reason !== "expropriation" || resolveExemptionProviso(input) !== "both") return undefined;
  if (!expropriationNoticeDateRequirementApplies(input)) return null;
  return p.businessApprovalDate;
}

/** `expropriationProvisoLandCutoff`의 값으로 그 토지가 단서 안에 드는가 — 고시일 **전**(당일 제외) 취득분만. */
export function landCoveredByExpropriationProviso(landAcquisitionDate: Date, cutoff: Date | null | undefined): boolean {
  return cutoff === null || (cutoff !== undefined && landAcquisitionDate < cutoff);
}

export type HouseLandWaiverInput = ResidenceReqInput &
  Pick<TransferTaxInput, "longTermMortgageHouse" | "isFirstTransferredInMerge"> &
  // 겸용 엔진의 판정 입력에는 주택 수·장기저당·대체주택 칸이 없다 — 그 두 항은 그 입력에서 늘 불성립이다.
  Partial<Pick<TransferTaxInput, "householdHousingCount" | "replacementHouse" | "houses" | "presaleRights" | "sellingHouseId" | "knownHouseExclusionHouseIds">>;

/**
 * 장기저당담보주택(§155의2) 거주 면제는 주택 경로가 주는 곳에서만 토지에 미친다 — ① 1주택 세대(`checkExemption` E-4) ② 동거봉양 합가 2주택에서
 * 먼저 양도(`deemed-verdict.ts` §155의2②). 일시적 2주택 등 다른 의제 경로에는 면제가 없다(§155의2①의 「1주택」).
 * 주택 수는 주택 경로와 같은 «주택 수 제외» 후의 값이다(`resolveExemptionHouseCountExclusions`).
 */
function longTermMortgageWaiverReachesHouse(input: HouseLandWaiverInput): boolean {
  if (!qualifiesLongTermMortgageResidenceExemption(input)) return false;
  const full = input as TransferTaxInput;
  const { exclusionTotal, inheritedExclusion } = resolveExemptionHouseCountExclusions(full, resolveHceGeneralHouseAcquisitionDate(full));
  const count = Math.max((input.householdHousingCount ?? 0) - exclusionTotal, 0);
  return (
    count === 1 ||
    (input.longTermMortgageHouse?.parentalCareMerge === true &&
      twoHouseSpecialCountHolds({ householdHousingCount: count, inheritedHouseExclusionCount: inheritedExclusion.excludedCount }) &&
      input.isFirstTransferredInMerge === true)
  );
}

/**
 * 주택의 거주 면제가 나중 취득 토지에도 미치는가 — **수용(2호 가목) 제외**(토지 취득일을 봐야 해서 따로 견준다).
 * R6 단서 1호·2호 나·다목·3호(보유·거주 면제) · R8 상생임대 · R10 삭제 전 4호·장기저당(§155의2) · 대체주택(영 §156의2⑤ 「보유기간 및 거주기간의
 * 제한을 받지 않는다」)은 덮는다. R9 5호(계약금 지급일 무주택)는 덮지 않는다.
 */
export function houseWaivesLandResidenceExceptExpropriation(input: HouseLandWaiverInput): boolean {
  const proviso = resolveExemptionProviso(input);
  const reason = input.oneHouseExemptionProviso?.reason;
  return (
    (proviso === "both" && reason !== "expropriation") ||
    (proviso === "residence_only" && reason === "rental_registration_4ho") ||
    qualifiesWinWinRental(input) ||
    longTermMortgageWaiverReachesHouse(input) ||
    meetsReplacementHouse(input)
  );
}

/** R6~R10 — 위 면제에 수용(사업인정 고시일 전 취득 토지만 — R7)을 더한 것. */
export function houseWaivesLandResidence(input: HouseLandWaiverInput, landDate: Date): boolean {
  return (
    houseWaivesLandResidenceExceptExpropriation(input) ||
    landCoveredByExpropriationProviso(landDate, expropriationProvisoLandCutoff(input))
  );
}

export interface LaterLandResidenceFacts {
  /** 토지(카드) 취득일 — 조정대상지역·토지 보유 개월의 기준 */
  landAcquisitionDate: Date;
  /** 이월과세 시나리오의 실제 취득일 — 2017.8.3 경과규정이 본다. 없으면 `landAcquisitionDate` */
  landActualAcquisitionDate?: Date;
  /** 거주요건의 토지 취득일(`landResidenceAcquisitionDate`) — 선후·조정대상지역·보유 개월. 없으면 `landAcquisitionDate` */
  residenceAcquisitionDate?: Date;
  houseAcquisitionDate: Date;
  /** 주택의 거주요건 판정 기준일(`resolveResidenceJudgmentDate`) — 용도변경·세대 통산 */
  houseJudgmentDate: Date;
  transferDate: Date;
  regionCode?: string;
  regionInDesignatedDistrict?: boolean;
  /** 법정동코드가 없을 때만 쓰는 토지 취득일 기준 조정대상지역 여부 — 둘 다 없으면 걸지 않는다 */
  landWasRegulatedAtAcquisition?: boolean;
  /** 거주 개월(본인) */
  residencePeriodMonths: number;
  /** 토지 보유기간 중 거주 개월(구간 입력) — 없으면 `min(거주 개월, 토지 보유 개월)`(직접 입력) */
  landHoldingResidenceMonths?: number;
  /** 주택의 면제가 토지에도 미친다(`houseWaivesLandResidence`) */
  waived: boolean;
  /** 동일세대 증여·상속 — `LandSameHousehold` */
  sameHousehold?: LandSameHousehold;
  /** 주택의 증여 전 같은 세대 거주 — `residencePeriodMonths`·겹침 개월(증여일부터)에는 없다 */
  priorHousehold?: PriorHouseholdResidence;
}

/** 주택을 증여받기 전 같은 세대로 거주한 개월(통산 성립분)과 그 기간 — 개월만 받아 거주 시점은 알 수 없다. */
export interface PriorHouseholdResidence {
  months: number;
  /** 세대가 주택 보유를 시작한 날 */
  from: Date;
  /** 증여일 */
  to: Date;
}

export function priorHouseholdResidenceOf(b: TransferTaxInput["giftHouseholdBasis"]): PriorHouseholdResidence | undefined {
  const months = giftHouseholdPriorResidenceMonths(b);
  return months > 0 ? { months, from: giftHouseholdConsolidationStart(b)!, to: b!.giftDate } : undefined;
}

/**
 * `met_by_direct_months` — 직접 입력 개월은 거주 시점을 알 수 없어 확인 필요 고지가 붙는다(R12).
 * `household_relieved` 동일세대라 기준일로 다시 판정해 거뒀다 · `household_exempt` 동일세대 상속이라 요건을 걸지 않았다.
 */
export type LaterLandResidenceStatus = "not_applicable" | "unmet" | "met" | "met_by_direct_months" | "household_relieved" | "household_exempt";

export interface LaterLandResidenceResult {
  status: LaterLandResidenceStatus;
  /** 판정에 쓴 토지 보유기간 중 거주 개월 — 제외 사유 문장이 읽는다 */
  months: number;
  /** `unmet`이 증여자·피상속인 취득일부터 다시 센 결론이면 그 원인 */
  rejudgedFrom?: LandSameHousehold["cause"];
  /** 시점 모르는 증여 전 같은 세대 거주를 토지 보유 중의 것이라고 봐야 충족한다(R12와 같은 방식 · 확인 필요 고지) */
  reliesOnUndatedPrior?: true;
}

type ResidenceMonthsFacts = Pick<
  LaterLandResidenceFacts,
  "landAcquisitionDate" | "residenceAcquisitionDate" | "transferDate" | "residencePeriodMonths" | "landHoldingResidenceMonths" | "priorHousehold"
>;

/** 본인 거주(구간 입력은 겹침, 직접 입력은 보유 개월 상한) · 증여 전 거주 중 토지 보유 중일 수 있는 몫 · 그중 어느 시점이든 보유 중인 몫. */
function residenceMonthParts(f: ResidenceMonthsFacts): { own: number; possible: number; certain: number; holding: number } {
  const acquired = f.residenceAcquisitionDate ?? f.landAcquisitionDate;
  const holding = landHoldingMonthsOf(acquired, f.transferDate);
  const own = f.landHoldingResidenceMonths ?? Math.min(f.residencePeriodMonths, holding);
  const prior = f.priorHousehold;
  if (!prior) return { own, possible: 0, certain: 0, holding };
  const start = acquired.getTime() > prior.from.getTime() ? acquired : prior.from;
  const possible = start.getTime() < prior.to.getTime() ? Math.min(prior.months, maxPriorResidenceMonthsBetween(start, prior.to)) : 0;
  const certain = Math.max(prior.months - maxPriorResidenceMonthsBetween(prior.from, start), 0);
  return { own, possible, certain: Math.min(certain, possible), holding };
}

/** 토지 보유기간 중 거주 개월. */
export function laterLandResidenceMonths(f: ResidenceMonthsFacts): number {
  const { own, possible, holding } = residenceMonthParts(f);
  return Math.min(own + possible, holding);
}

/**
 * 거주요건의 토지 취득일 — 주택 쪽 규칙(`transfer-tax-split-carryover.ts`: 「A면 보유는 증여자 취득일, 판정일은 증여일」)을 따른다.
 * 이월과세를 적용한 시나리오는 계산상 취득일이 증여자 취득일이지만, 별도 세대(또는 세대 미답 — 부수토지 카드는 세대를 묻지 않는다)면
 * 취득시기는 증여를 받은 날이다(사전-2023-법규재산-0444). 증여자와 계속 같은 세대로 확인되면 시나리오 취득일 그대로(undefined).
 */
export function landResidenceAcquisitionDate(
  input: Pick<TransferTaxInput, "actualAcquisitionDates" | "giftHouseholdBasis">,
): Date | undefined {
  return giftHouseholdConsolidationStart(input.giftHouseholdBasis) ? undefined : input.actualAcquisitionDates?.land;
}

const REQUIRED_MONTHS = ONE_HOUSE_RESIDENCE.regulatedAreaMinResidenceYears * 12;

function isLandRegulatedOn(f: LaterLandResidenceFacts, date: Date): boolean {
  return f.regionCode
    ? isRegulatedByBjdCode(f.regionCode, format(date, "yyyy-MM-dd"), f.regionInDesignatedDistrict).isRegulated
    : f.landWasRegulatedAtAcquisition === true;
}

/** 토지 취득일 하나를 기준으로 한 판정 — 동일세대 사실은 보지 않는다(`evaluateLaterLandResidence`가 덧씌운다). */
function statusAtAcquisition(f: LaterLandResidenceFacts): LaterLandResidenceStatus {
  const acquired = f.residenceAcquisitionDate ?? f.landAcquisitionDate;
  // 같은 날·먼저 취득한 토지는 주택의 판정을 따른다(R15·R16).
  if (acquired.getTime() <= Math.max(f.houseAcquisitionDate.getTime(), f.houseJudgmentDate.getTime())) return "not_applicable";
  if (format(f.landActualAcquisitionDate ?? f.landAcquisitionDate, "yyyy-MM-dd") < ONE_HOUSE_RESIDENCE.prePolicyDate) return "not_applicable";
  if (!isLandRegulatedOn(f, acquired) || f.waived) return "not_applicable";
  if (laterLandResidenceMonths(f) < REQUIRED_MONTHS) return "unmet";
  return f.landHoldingResidenceMonths === undefined ? "met_by_direct_months" : "met";
}

/** 충족 처리가 시점 모르는 증여 전 거주에 기댔는가 — 확실한 개월만으로는 2년이 안 된다. */
function undatedPriorFlag(f: LaterLandResidenceFacts, status: LaterLandResidenceStatus): { reliesOnUndatedPrior?: true } {
  if (status !== "met" && status !== "met_by_direct_months") return {};
  const { own, certain } = residenceMonthParts(f);
  return own + certain < REQUIRED_MONTHS ? { reliesOnUndatedPrior: true } : {};
}

/**
 * 거주요건 판정. 동일세대 증여는 **증여일 기준과 증여자 취득일 기준이 둘 다** 미달일 때만 과세다(주택 쪽 결정 #38 「둘 다 지정 중일 때만」과 같은 방향) —
 * 다시 판정하는 것은 `unmet`일 때뿐이라 완화만 한다. 동일세대 상속은 `SAME_HOUSEHOLD_INHERITANCE_RULE`이 정한다.
 */
export function evaluateLaterLandResidence(f: LaterLandResidenceFacts): LaterLandResidenceResult {
  const own = statusAtAcquisition(f);
  const months = laterLandResidenceMonths(f);
  const household = f.sameHousehold;
  if (!household) return { status: own, months, ...undatedPriorFlag(f, own) };
  if (household.cause === "inheritance" && SAME_HOUSEHOLD_INHERITANCE_RULE === "exempt") {
    // 직접 입력 고지(「거주 2년이 필요합니다」)도 요건이 없는 사안에는 맞지 않아 함께 바꾼다.
    return { status: own === "unmet" || own === "met_by_direct_months" ? "household_exempt" : own, months };
  }
  if (own !== "unmet") return { status: own, months, ...undatedPriorFlag(f, own) };
  // 「둘 다」 — 이월과세를 적용한 시나리오는 위 판정이 증여자 취득일을 읽었을 수 있어 증여일(상속개시일)의 지정 여부를 따로 본다.
  if (!isLandRegulatedOn(f, f.landActualAcquisitionDate ?? f.landAcquisitionDate)) return { status: "household_relieved", months };
  const again: LaterLandResidenceFacts = {
    ...f,
    landAcquisitionDate: household.basisDate,
    landActualAcquisitionDate: undefined,
    residenceAcquisitionDate: undefined,
    // 코드도 값도 없어 기준일의 지정 여부를 모르면 거두지 않는다(모름 = 완화 불성립). 코드가 있으면 코드 판정이 우선한다.
    landWasRegulatedAtAcquisition: household.wasRegulatedAtBasisDate ?? true,
    landHoldingResidenceMonths: household.residenceMonths,
  };
  const rejudged = statusAtAcquisition(again);
  return rejudged === "unmet"
    ? { status: "unmet", months: laterLandResidenceMonths(again), rejudgedFrom: household.cause }
    : { status: "household_relieved", months, ...undatedPriorFlag(again, rejudged) };
}

export const laterLandResidenceStatus = (f: LaterLandResidenceFacts): LaterLandResidenceStatus => evaluateLaterLandResidence(f).status;

const REBUILD_LAND_AGGREGATION = `${TRANSFER.ONE_HOUSE_REQUIREMENT}⑧1호`;

/**
 * 헐고 다시 지은 주택 — 헐기 전 주택을 산 뒤, 사용승인일까지 산 부수토지의 고지. 그 밖의 토지·통산하지 않는 주택은 `null`.
 *  - 보유요건으로 뺐으면: 통산 대상이 아니라 토지 취득일부터 셌다는 설명(멸실 전에 산 토지에서 공사기간 제외가 결론을 갈랐으면 「확인 필요」)
 *  - 빼지 않았는데 거주요건을 헐기 전 날짜 기준으로 보면 빠지면: 「확인 필요」(세액 불변 — 거주요건 자체가 유추다)
 */
export function rebuildLaterLandNotice(a: {
  rebuild: RebuildLandTerms | undefined;
  landDate: Date;
  completionDate: Date;
  cause: LaterLandExclusionCause | null;
  facts: LaterLandResidenceFacts | null;
  /** `rebuildConstructionDecidesLandHolding` */
  constructionDecides: boolean;
}): string | null {
  const { rebuild, landDate, completionDate, cause, facts, constructionDecides } = a;
  if (!rebuild || landDate <= rebuild.houseStart || landDate > completionDate) return null;
  if (cause === "holding") {
    return (
      `헐고 다시 지은 주택의 통산(${REBUILD_LAND_AGGREGATION})은 멸실된 주택과 재건축한 주택의 기간이므로, 헐기 전 주택을 산 뒤에 취득한 부수토지는 ` +
      "그 토지를 취득한 날부터 보유기간을 계산해 보유요건 미만인 토지분을 1세대1주택 비과세에서 제외했습니다" +
      (rebuild.construction ? "(멸실일부터 사용승인일 전까지의 공사기간은 넣지 않았습니다)." : ".") +
      (constructionDecides
        ? " 멸실 전에 산 이 토지는 공사기간을 빼지 않으면 보유요건을 채워 결론이 달라집니다. 이 경우를 직접 다룬 해석은 확인하지 못했습니다 — 확인 필요."
        : "")
    );
  }
  if (cause !== null || !facts) return null;
  const fromPredecessor = { ...facts, houseAcquisitionDate: rebuild.houseStart, houseJudgmentDate: rebuild.houseStart };
  if (laterLandResidenceStatus(fromPredecessor) !== "unmet") return null;
  return (
    "헐기 전 주택을 산 뒤에 조정대상지역에서 취득한 부수토지는 주택의 판정(거주요건)을 따른 것으로 보아 1세대1주택 비과세에서 빼지 않았습니다. " +
    `${REBUILD_LAND_AGGREGATION}의 통산 대상이 아닌 나중 취득 토지로 보면 그 토지 보유기간 중 2년 거주가 필요해 결론이 달라집니다. ` +
    "이 경우를 직접 다룬 해석은 확인하지 못했습니다 — 확인 필요."
  );
}

const HOUSEHOLD_PARTY = { gift: "증여자", inheritance: "피상속인" } as const;

/** 다시 판정해도 과세일 때 거주를 어느 날부터 셌는지(사유 문장·고지 공용). */
export const householdBasisLabel = (cause: LandSameHousehold["cause"]): string => `${HOUSEHOLD_PARTY[cause]} 취득일부터`;

/** 동일세대라 토지분 거주요건을 거둔 결과의 고지. */
export function laterLandHouseholdNotice(status: "household_relieved" | "household_exempt", cause: LandSameHousehold["cause"]): string {
  if (status === "household_exempt") {
    return (
      "주택보다 나중에 조정대상지역에서 상속받은 부수토지는 상속개시 당시 동일세대라는 입력에 따라 토지 보유기간 중 2년 거주요건을 적용하지 않았습니다. " +
      "「소득세법 시행령」 제154조 제8항 제3호의 통산은 문언이 「상속받은 주택」이라 토지만 상속받은 경우를 직접 다룬 해석례는 확인하지 못했습니다 — 확인 필요"
    );
  }
  const [act, party] = cause === "gift" ? ["증여", "증여자와 계속"] : ["상속", "피상속인과"];
  return (
    `주택보다 나중에 조정대상지역에서 ${act}받은 부수토지는 ${party} 같은 세대라는 입력에 따라 ${HOUSEHOLD_PARTY[cause]}가 그 토지를 취득한 날부터 ` +
    `거주요건을 다시 판정해 비과세에서 제외하지 않았습니다. 토지만 ${act}받은 경우를 직접 다룬 해석례는 확인하지 못했습니다 — 확인 필요`
  );
}

/** 거주 사유 제외의 근거 수준 — 국유지 불하 회신을 일반 매매·상속·증여에 적용한 것은 유추다. */
export const LATER_LAND_RESIDENCE_ANALOGY_NOTICE =
  "주택보다 나중에 조정대상지역에서 취득한 부수토지에는 그 토지 보유기간 중 2년 거주가 필요하다고 보아 1세대1주택 비과세에서 제외했습니다 — " +
  "국유지 불하 회신(기획재정부 재산세제과-1539)을 일반 매매·상속·증여 취득에도 적용한 유추입니다. 확인 필요";

/** 거주 사유 고지 — 동일세대라 증여자·피상속인 취득일부터 다시 센 결론이면 그 사실을 덧붙인다. */
export const laterLandResidenceAnalogyNotice = (rejudgedFrom?: LandSameHousehold["cause"]): string =>
  rejudgedFrom
    ? `${LATER_LAND_RESIDENCE_ANALOGY_NOTICE}. 같은 세대라는 입력에 따라 거주기간은 ${HOUSEHOLD_PARTY[rejudgedFrom]}가 그 토지를 취득한 날부터 셌습니다`
    : LATER_LAND_RESIDENCE_ANALOGY_NOTICE;

/** 직접 입력 개월로 토지분 거주요건을 충족 처리했을 때(R12). */
export const LATER_LAND_DIRECT_MONTHS_NOTICE =
  "주택보다 나중에 조정대상지역에서 취득한 부수토지는 그 토지 보유기간 중 2년 거주가 필요합니다. 거주기간을 개월 수로 입력해 거주 시점을 알 수 없으므로 " +
  "입력한 거주기간이 토지 보유기간 중의 것이라고 보고 비과세를 적용했습니다 — 거주 구간(입주일·퇴거일) 입력을 권장합니다. 확인 필요";

/** 시점 모르는 증여 전 같은 세대 거주로 토지분 거주요건을 충족 처리했을 때(R12와 같은 방식). */
export const LATER_LAND_UNDATED_PRIOR_NOTICE =
  "토지분 거주요건에 센 증여 전 같은 세대 거주 개월은 거주 시점을 알 수 없어 토지 보유기간 중의 것이라고 보았습니다(증여일까지의 토지 보유 개월 한도) — 확인 필요";
