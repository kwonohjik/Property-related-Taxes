/**
 * 장기거주 1세대1주택 양도소득 기본공제(「소득세법」 §103① 단서 · ④ · ⑤, 법률 제22151호 — 2027.1.1. 이후 양도) — 순수 leaf.
 *
 * 2층 구조다. ① 연 250만원은 종전대로 §103② 순서로 뺀다. ② 초과분(최대 2,250만원)은 **그 주택의 양도소득금액에서만** 뺀다.
 * 한도를 2,500만원으로 올리기만 하면 먼저 양도한 토지 · 상가 · 비사업용 토지에서 초과분이 빠져 틀린다.
 *
 * 시행령이 없어 요건을 모두 **확인한 경우에만** 초과분을 뺀다(계획서 Q-4). 확인하지 못했거나 계산 방법이 정해지지 않은 경우(타인과 공동소유 ·
 * 분할 양도 · 1주택으로 보는 특례)는 250만원으로 계산하고 사유를 고지한다. 한도는 DB 세율이 아니라 여기 상수다 —
 * `basicDeductionRules.annualLimit`는 국외 부동산(§118의7)도 읽는다.
 */
import { HOUSE_COUNT_EXCLUSION_RULES } from "./data/transfer-rate-seed";
import { landOnlyBuildingOwnerOtherHousehold } from "./land-only-owner-household";
import { presaleRightCountReason } from "./multi-house-surcharge-count";
import { isLandContributedNewBuild, resolveAptResidenceMonths } from "./redevelopment-lthd";
import { safeMultiplyThenDivide } from "./tax-utils";
import type { PresaleRight } from "./types/multi-house-surcharge.types";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { TransferTaxInput } from "./types/transfer.types";

/** 시행일(부칙 §1 · §13) */
export const LONG_RESIDENCE_DEDUCTION_FROM = new Date("2027-01-01");
/** 종전 기본공제 — 초과분과 나누는 기준 */
export const GENERAL_BASIC_DEDUCTION = 2_500_000;
/** 장기거주주택의 연간 기본공제 한도(250만원 포함) */
export const LONG_RESIDENCE_BASIC_DEDUCTION = 25_000_000;
const LONG_RESIDENCE_EXCESS = LONG_RESIDENCE_BASIC_DEDUCTION - GENERAL_BASIC_DEDUCTION;
export const LONG_RESIDENCE_MIN_MONTHS = 120;
export const LONG_RESIDENCE_MAX_PRICE = 3_000_000_000;

export type LongResidenceAnswer = "yes" | "no" | "unknown";

/** 사용자가 답하는 사실 — 비우면 모름이다. */
export interface LongResidenceFacts {
  /** 양수인이 특수관계인인가(§103① 단서 괄호) */
  relatedBuyer?: LongResidenceAnswer;
  /** 양도일 현재 비거주자인가(§121②) */
  nonResident?: LongResidenceAnswer;
  /** 지분 양도 · 토지와 건물의 소유자가 다른 주택에서 나머지를 모두 배우자가 소유하는가(§103④) */
  coOwnerSpouse?: LongResidenceAnswer;
}

/** 초과분을 적용하지 않은 사유 */
export type LongResidenceReason =
  | "settlement_part"
  | "whole_price"
  | "burdened_gift"
  | "related_buyer"
  | "related_buyer_unknown"
  | "non_resident"
  | "non_resident_unknown"
  | "co_owner"
  | "co_owner_unknown"
  | "deemed_one_house"
  | "residence_period"
  | "house_exempt"
  | "later_land";

export interface LongResidenceVerdict {
  applied: boolean;
  reasons: LongResidenceReason[];
}

/** 결과에 싣는 판정 */
export interface LongResidenceOutcome extends LongResidenceVerdict {
  /** 250만원을 넘겨 뺀 금액 — 있을 때만 */
  amount?: number;
  /** 비과세 보유요건을 채우지 못한 부수토지의 소득이 남았는데 거기서는 빼지 않았다 — 고지 문장용 */
  excludedLand?: true;
  /** 초과분을 뺀 신고에서, 본인 거주만으로는 10년이 되지 않아 빼지 않은 같은 주택의 다른 지분(자산 이름) — 고지 문장용 */
  shortResidenceShares?: string[];
}

/** 연간 기사용액의 상한 — 2027년부터 장기거주주택에 쓴 금액이 있으면 250만원을 넘는다. */
export const maxAnnualBasicDeductionUsed = (transferYear: number): number =>
  transferYear >= 2027 ? LONG_RESIDENCE_BASIC_DEDUCTION : GENERAL_BASIC_DEDUCTION;

type JudgeInput = Pick<
  TransferTaxInput,
  | "transferDate" | "propertyType" | "transferPrice" | "totalPropertyTransferPrice" | "isUnregistered" | "isOneHousehold" | "householdHousingCount"
  | "houses" | "sellingHouseId" | "presaleRights" | "undatedRightCount" | "residencePeriodMonths" | "ownershipRatio" | "soleSplitAcquisition" | "transferType"
  | "acquisitionCause" | "longResidenceFacts" | "longResidenceCard" | "transferorNonResidentAtTransfer"
  | "redevelopment" | "decedentSameHouseholdBeforeInheritance" | "decedentCohabitationResidenceMonths" | "giftHouseholdBasis"
  | "rentalHousingException" | "selfOwns" | "buildingOwnerSameHousehold"
> & {
  /** 본인 몫의 양도가액이 `transferPrice`와 다를 때만 — 소유자가 다른 주택(`ownSalePriceOf`), 부수토지를 따로 입력한 물건(토지 카드를 합친 가액) */
  ownSalePrice?: number;
};

const PRESALE_RIGHT_COUNTED_FROM = new Date(HOUSE_COUNT_EXCLUSION_RULES.presaleRightStartDate);
/**
 * 주택 수에 들어가는 권리인가 — 조합원입주권 전부와 2021.1.1. 이후 취득한 분양권(§89② · §104⑦과 같은 날짜 술어).
 * 지방 3억원 이하 권리를 빼는 것은 중과 주택 수(영 §167의4② · §167의11②)에만 있는 규정이라 여기서는 센다.
 */
export const isHouseCountedRight = (r: PresaleRight): boolean => presaleRightCountReason(r, PRESALE_RIGHT_COUNTED_FROM) !== "presale_before_start";

/** 폼의 임대주택 행도 그대로 받게 §155⑳ 선언은 읽는 칸만 적는다. */
export type SoleHouseFacts = Pick<JudgeInput, "selfOwns" | "buildingOwnerSameHousehold"> & {
  rentalHousingException?: { applyException: boolean; rentalUnits?: readonly unknown[] };
};
export type ActualOneHouseFacts = Pick<JudgeInput, "isOneHousehold" | "householdHousingCount" | "houses" | "sellingHouseId" | "presaleRights" | "undatedRightCount"> & SoleHouseFacts;

/**
 * 주택 수가 1로 입력돼 있어도 이 세대의 1주택이 아닌가. 화면의 고지 · 질문 범위도 이 함수를 쓴다.
 * - 영 §155⑳: 임대주택은 따로 입력해 주택 수에 들어 있지 않다. 특례가 서면 1주택으로 «보는» 세대이고, 서지 않으면 2주택이다.
 * - 건물이 다른 세대 소유인 토지: 이 세대의 1주택에 딸린 토지가 아니다(영 §154①).
 */
export const isNotSoleHouse = (i: SoleHouseFacts): boolean =>
  (i.rentalHousingException?.applyException === true && (i.rentalHousingException.rentalUnits?.length ?? 0) > 0) || landOnlyBuildingOwnerOtherHousehold(i);

/** 주택 수를 줄이거나 1주택으로 «보는» 규정 없이 실제로 1세대 1주택인가(주택 수에 들어가는 권리도 없어야 한다) */
export const isActualOneHouse = (i: ActualOneHouseFacts): boolean =>
  i.isOneHousehold === true &&
  i.householdHousingCount === 1 &&
  !(i.presaleRights ?? []).some(isHouseCountedRight) &&
  !((i.undatedRightCount ?? 0) > 0) && // SR1225-36 — 개수만 받은 권리도 주택 수에 들어간다
  (i.houses ?? []).filter((h) => h.id !== i.sellingHouseId).length === 0 &&
  !isNotSoleHouse(i);

type ResidenceInput = Pick<JudgeInput, "propertyType" | "residencePeriodMonths" | "redevelopment">;

/**
 * 본인의 거주 개월. 재개발 · 재건축 신축주택은 거주를 종전주택 · 신축주택으로 나눠 받으므로 비과세 · 표2 판정과 같은 함수로 읽는다
 * (그때 단일 칸 `residencePeriodMonths`는 화면에 없고 옛 값이 남아 있을 수 있다). 질문 범위(`long-residence-scope.ts`)도 이 함수를 쓴다.
 */
export function longResidenceMonthsOf(i: ResidenceInput): number {
  const redev = i.propertyType === "redevelopment_apt" ? i.redevelopment : undefined;
  if (!redev) return i.residencePeriodMonths ?? 0;
  return resolveAptResidenceMonths({
    isSuccessorMember: redev.isSuccessorMember === true || isLandContributedNewBuild(redev),
    priorHouseResidenceMonths: redev.priorHouseResidenceMonths,
    newHouseResidenceMonths: redev.newHouseResidenceMonths,
    residencePeriodMonths: i.residencePeriodMonths,
  });
}

/** 상속 · 증여 전에 같은 세대로 거주한 개월 — 비과세 판정은 더하지만 「보유기간 중 10년 이상 거주」에도 더하는지는 정해지지 않았다. */
const carriedResidenceMonths = (i: JudgeInput): number =>
  (i.decedentSameHouseholdBeforeInheritance === true ? (i.decedentCohabitationResidenceMonths ?? 0) : 0) +
  (i.giftHouseholdBasis?.continuousSameHousehold === true ? (i.giftHouseholdBasis.priorHouseholdResidenceMonths ?? 0) : 0) +
  (i.redevelopment?.successorGiftSameHousehold === true ? (i.redevelopment.priorHouseResidenceMonths ?? 0) : 0);

/** 토지 · 건물 중 한쪽만 본인 소유인가 — `transferPrice`는 물건 전체 양도가액이다. */
const isOwnerSplit = (i: Pick<JudgeInput, "selfOwns">): boolean => (i.selfOwns ?? "both") !== "both";

/** 소유자가 다른 주택에서 본인이 소유한 쪽의 양도가액 — 엔진이 나눈 값을 읽는다. 그 밖에는 `undefined`(`transferPrice`가 본인 몫이다). */
export const ownSalePriceOf = (selfOwns: TransferTaxInput["selfOwns"], split: SplitGainResult | undefined): number | undefined =>
  selfOwns === "land_only" ? split?.land.transferPrice : selfOwns === "building_only" ? split?.building.transferPrice : undefined;

/** 시행일 · 주택 · 거주 10년 · 가액 — 1세대1주택 여부는 보지 않는다. */
export function meetsLongResidenceBasics(i: JudgeInput, months = longResidenceMonthsOf(i)): boolean {
  return (
    i.transferDate >= LONG_RESIDENCE_DEDUCTION_FROM &&
    (i.propertyType === "housing" || i.propertyType === "redevelopment_apt" || i.propertyType === "mixed-use-house") &&
    i.isUnregistered !== true &&
    i.longResidenceCard?.unjudged !== true &&
    months >= LONG_RESIDENCE_MIN_MONTHS &&
    // 자기 몫이 30억원을 넘으면 어느 기준으로도 넘는다. 전체 가액만 넘는 경우는 아래 사유로 남긴다.
    (i.ownSalePrice ?? i.transferPrice) <= LONG_RESIDENCE_MAX_PRICE
  );
}

/**
 * 장기거주주택 판정 — 대상이 될 수 없으면 `undefined`(고지도 없다). 될 수 있으면 적용 여부와 미적용 사유다.
 * 1주택으로 «보는» 특례는 엔진의 비과세 판정이 있어야 알 수 있어 결과 단계(`transfer-amendment-2027.ts`)가 덧붙인다.
 */
export function judgeLongResidence(i: JudgeInput): LongResidenceVerdict | undefined {
  // 판정 메뉴가 넘긴 비거주자 사실 — 대상이 아니라는 답이 이미 있다.
  if (i.transferorNonResidentAtTransfer === true || !isActualOneHouse(i)) return undefined;
  const ownResidence = meetsLongResidenceBasics(i);
  if (!ownResidence && !meetsLongResidenceBasics(i, longResidenceMonthsOf(i) + carriedResidenceMonths(i))) return undefined;
  // 청산금 수령분만 신고하면 종전 주택의 분할 양도다(§103④) — 요건에 답해도 나눌 방법이 없다.
  if (i.propertyType === "redevelopment_apt" && i.redevelopment?.receiveOnlyMode === true) return { applied: false, reasons: ["settlement_part"] };
  if (!ownResidence) return { applied: false, reasons: ["residence_period"] };
  const facts = i.longResidenceFacts ?? {};
  const reasons: LongResidenceReason[] = [];
  if (Math.max(i.totalPropertyTransferPrice ?? 0, i.longResidenceCard?.wholePrice ?? 0, i.transferPrice) > LONG_RESIDENCE_MAX_PRICE) reasons.push("whole_price");
  if (i.transferType === "burdened_gift" || i.acquisitionCause === "burdened_gift" || i.longResidenceCard?.burdenedGift) reasons.push("burdened_gift");
  // 답과 무관하게 250만원인 경우 — 묻지 않은 요건을 «확인하지 못했다»고 적지 않는다.
  if (reasons.length > 0) return { applied: false, reasons };
  if (facts.relatedBuyer !== "no") reasons.push(facts.relatedBuyer === "yes" ? "related_buyer" : "related_buyer_unknown");
  if (facts.nonResident !== "no") reasons.push(facts.nonResident === "yes" ? "non_resident" : "non_resident_unknown");
  const sharedOwnership = i.ownershipRatio !== undefined && i.ownershipRatio < 1 && i.soleSplitAcquisition !== true;
  if ((sharedOwnership || isOwnerSplit(i)) && facts.coOwnerSpouse !== "yes")
    reasons.push(facts.coOwnerSpouse === "no" ? "co_owner" : "co_owner_unknown");
  return { applied: reasons.length === 0, reasons };
}

/**
 * 초과분(원) — 연 한도의 나머지와 «일반 공제 뒤 남은 주택 소득» 중 작은 금액.
 * @param general 이 자산이 받은 일반 기본공제. 주택이 아닌 부분이 있으면 그쪽에서 먼저 빠진 것으로 본다.
 * @param used 같은 해 이미 쓴 기본공제 합계. 250만원까지는 일반분이고 넘는 금액이 초과분이다(§103② 순서로 일반분이 먼저 찬다).
 */
export function longResidenceExcess(a: { housingIncome: number; nonHousingIncome: number; general: number; used: number }): number {
  const remaining = LONG_RESIDENCE_EXCESS - Math.max(0, a.used - GENERAL_BASIC_DEDUCTION);
  const housingLeft = Math.max(0, a.housingIncome) - Math.max(0, a.general - Math.max(0, a.nonHousingIncome));
  return Math.max(0, Math.min(remaining, housingLeft));
}

/**
 * 초과분을 주택 파트에 먼저 넣은 뒤(세율 높은 파트부터) 나머지 공제를 배분하기 위한 1단계 — 다 넣지 못한 금액은 돌려준다.
 * `housing`은 파트 소득 중 «그 주택의 소득»인 금액이다(비사업용 토지 · 비과세 보유요건을 채우지 못한 토지는 0).
 */
export function allocateExcessToHousing(
  parts: readonly { housing: number; rate: number }[],
  excess: number,
): { amounts: number[]; left: number } {
  const amounts = parts.map(() => 0);
  let left = excess;
  const order = parts.map((_, i) => i).filter((i) => parts[i].housing > 0).sort((a, b) => parts[b].rate - parts[a].rate || parts[b].housing - parts[a].housing);
  for (const i of order) {
    amounts[i] = Math.min(left, parts[i].housing);
    left -= amounts[i];
  }
  return { amounts, left };
}

/**
 * 파트 배분의 상한 — 주택 파트가 받는 공제(일반분 + 초과분) 합은 «그 주택의 양도소득금액» `houseCap`을 넘지 않는다(§103① 단서).
 * 건물 차손이 다른 세율 파트에도 통산되면 통산 뒤 주택 파트 소득이 `houseCap`보다 커질 수 있다. 넘는 몫은 **일반분**만 덜어
 * 주택이 아닌 소득이 남은 파트로 옮긴다 — 배분 합계는 그대로다. `priority`는 배분 순서(앞이 먼저 받는다 — 덜 때는 뒤부터).
 */
export function capHouseShare(
  allocated: readonly number[],
  parts: readonly { income: number; housing: number; excess: number }[],
  priority: readonly number[],
  houseCap: number,
): number[] {
  const out = [...allocated];
  const otherOf = (i: number) => parts[i].income - parts[i].housing;
  let over = out.reduce((s, v, i) => s + Math.max(0, v - otherOf(i)), 0) - houseCap;
  if (over <= 0) return out;
  let moved = 0;
  for (const i of [...priority].reverse()) {
    const t = Math.max(0, Math.min(over, out[i] - otherOf(i), out[i] - parts[i].excess));
    out[i] -= t;
    over -= t;
    moved += t;
  }
  for (const i of priority) {
    const t = Math.min(moved, Math.max(0, otherOf(i) - out[i]));
    out[i] += t;
    moved -= t;
  }
  // 옮길 자리가 모자라면 손대지 않는다 — 배분 합이 기본공제와 달라지면 파트 계산이 통째로 후퇴한다.
  return over > 0 || moved > 0 ? [...allocated] : out;
}

/**
 * 토지분 과세 양도차익 중 비과세에서 떼어 낸 몫(`excludedGain`)의 양도소득금액 — 공제율이 토지분 전체에 같아 공제액을 과세 양도차익 비율로 나눈다.
 */
export function excludedGainIncome(taxableGain: number, deduction: number, excludedGain: number): number {
  if (excludedGain <= 0 || taxableGain <= 0) return excludedGain;
  return excludedGain - safeMultiplyThenDivide(deduction, Math.min(excludedGain, taxableGain), taxableGain);
}

/** 통산 · 소득금액 차감으로 `total`이 `income`이 됐을 때 그중 `part`의 몫 */
export function scaledPart(part: number, total: number, income: number): number {
  if (income <= 0 || part <= 0 || total <= 0) return 0;
  const p = Math.min(part, total);
  return income === total ? p : safeMultiplyThenDivide(income, p, total);
}

/**
 * 초과분을 정한 뒤의 판정 — 비과세 보유요건을 채우지 못한 부수토지의 소득이 일반 공제를 빼고도 남았는데 거기서는 빼지 않았다는 사실을 싣는다.
 * 그 밖에 뺄 주택 소득이 없었으면 미적용 사유다. 연 한도를 이미 다 썼으면 그 토지와 무관하다.
 */
export function longResidenceOutcome(
  v: LongResidenceVerdict,
  a: { amount: number; excludedLandIncome: number; general: number; used: number },
): LongResidenceOutcome {
  if (!v.applied) return v;
  const excludedLand = a.excludedLandIncome > a.general && a.used < LONG_RESIDENCE_BASIC_DEDUCTION;
  if (a.amount <= 0) return excludedLand ? { applied: false, reasons: ["later_land"] } : v;
  return { ...v, amount: a.amount, ...(excludedLand ? { excludedLand: true as const } : {}) };
}

/** 「기본공제」 단계 산식 — 초과분이 없으면 종전 문구 그대로다. */
export function basicDeductionFormula(annualLimit: number, used: number, general: number, excess: number): string {
  const won = (n: number) => n.toLocaleString("ko-KR");
  if (excess <= 0) return `연 한도 ${won(annualLimit)} - 기사용 ${won(used)}`;
  return `일반분 ${won(general)} + 장기거주주택 ${won(excess)} (연 ${won(LONG_RESIDENCE_BASIC_DEDUCTION)} 한도${used > 0 ? ` - 기사용 ${won(used)}` : ""} · 초과분은 그 주택의 양도소득금액에서만)`;
}
