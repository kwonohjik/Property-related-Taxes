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
import { isLandContributedNewBuild, resolveAptResidenceMonths } from "./redevelopment-lthd";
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
  /** 지분 양도에서 나머지 지분을 배우자가 소유하는가(§103④) */
  coOwnerSpouse?: LongResidenceAnswer;
}

/** 초과분을 적용하지 않은 사유 */
export type LongResidenceReason =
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
  | "house_exempt";

export interface LongResidenceVerdict {
  applied: boolean;
  reasons: LongResidenceReason[];
}

/** 연간 기사용액의 상한 — 2027년부터 장기거주주택에 쓴 금액이 있으면 250만원을 넘는다. */
export const maxAnnualBasicDeductionUsed = (transferYear: number): number =>
  transferYear >= 2027 ? LONG_RESIDENCE_BASIC_DEDUCTION : GENERAL_BASIC_DEDUCTION;

type JudgeInput = Pick<
  TransferTaxInput,
  | "transferDate" | "propertyType" | "transferPrice" | "totalPropertyTransferPrice" | "isUnregistered" | "isOneHousehold" | "householdHousingCount"
  | "houses" | "sellingHouseId" | "presaleRights" | "residencePeriodMonths" | "ownershipRatio" | "soleSplitAcquisition" | "transferType"
  | "acquisitionCause" | "longResidenceFacts" | "longResidenceCard" | "transferorNonResidentAtTransfer"
  | "redevelopment" | "decedentSameHouseholdBeforeInheritance" | "decedentCohabitationResidenceMonths" | "giftHouseholdBasis"
>;

/** 주택 수를 줄이거나 1주택으로 «보는» 규정 없이 실제로 1세대 1주택인가(권리도 없어야 한다) */
export const isActualOneHouse = (i: Pick<JudgeInput, "isOneHousehold" | "householdHousingCount" | "houses" | "sellingHouseId" | "presaleRights">): boolean =>
  i.isOneHousehold === true &&
  i.householdHousingCount === 1 &&
  (i.presaleRights?.length ?? 0) === 0 &&
  (i.houses ?? []).filter((h) => h.id !== i.sellingHouseId).length === 0;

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

/** 시행일 · 주택 · 거주 10년 · 가액 — 1세대1주택 여부는 보지 않는다. */
export function meetsLongResidenceBasics(i: JudgeInput, months = longResidenceMonthsOf(i)): boolean {
  return (
    i.transferDate >= LONG_RESIDENCE_DEDUCTION_FROM &&
    (i.propertyType === "housing" || i.propertyType === "redevelopment_apt" || i.propertyType === "mixed-use-house") &&
    i.isUnregistered !== true &&
    months >= LONG_RESIDENCE_MIN_MONTHS &&
    // 자기 몫이 30억원을 넘으면 어느 기준으로도 넘는다. 전체 가액만 넘는 경우는 아래 사유로 남긴다.
    i.transferPrice <= LONG_RESIDENCE_MAX_PRICE
  );
}

/**
 * 장기거주주택 판정 — 대상이 될 수 없으면 `undefined`(고지도 없다). 될 수 있으면 적용 여부와 미적용 사유다.
 * 1주택으로 «보는» 특례는 엔진의 비과세 판정이 있어야 알 수 있어 결과 단계(`transfer-amendment-2027.ts`)가 덧붙인다.
 */
export function judgeLongResidence(i: JudgeInput): LongResidenceVerdict | undefined {
  // 판정 메뉴가 넘긴 비거주자 사실 — 대상이 아니라는 답이 이미 있다.
  if (i.transferorNonResidentAtTransfer === true || !isActualOneHouse(i)) return undefined;
  if (!meetsLongResidenceBasics(i)) {
    const withCarried = longResidenceMonthsOf(i) + carriedResidenceMonths(i);
    return meetsLongResidenceBasics(i, withCarried) ? { applied: false, reasons: ["residence_period"] } : undefined;
  }
  const facts = i.longResidenceFacts ?? {};
  const reasons: LongResidenceReason[] = [];
  if (Math.max(i.totalPropertyTransferPrice ?? 0, i.longResidenceCard?.wholePrice ?? 0, i.transferPrice) > LONG_RESIDENCE_MAX_PRICE) reasons.push("whole_price");
  if (i.transferType === "burdened_gift" || i.acquisitionCause === "burdened_gift" || i.longResidenceCard?.burdenedGift) reasons.push("burdened_gift");
  // 답과 무관하게 250만원인 경우 — 묻지 않은 요건을 «확인하지 못했다»고 적지 않는다.
  if (reasons.length > 0) return { applied: false, reasons };
  if (facts.relatedBuyer !== "no") reasons.push(facts.relatedBuyer === "yes" ? "related_buyer" : "related_buyer_unknown");
  if (facts.nonResident !== "no") reasons.push(facts.nonResident === "yes" ? "non_resident" : "non_resident_unknown");
  if (i.ownershipRatio !== undefined && i.ownershipRatio < 1 && i.soleSplitAcquisition !== true && facts.coOwnerSpouse !== "yes")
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

/** 초과분을 주택 파트에 먼저 넣은 뒤(세율 높은 파트부터) 나머지 공제를 배분하기 위한 1단계 — 다 넣지 못한 금액은 돌려준다. */
export function allocateExcessToHousing(
  parts: readonly { income: number; rate: number; housing: boolean }[],
  excess: number,
): { amounts: number[]; left: number } {
  const amounts = parts.map(() => 0);
  let left = excess;
  const order = parts.map((_, i) => i).filter((i) => parts[i].housing).sort((a, b) => parts[b].rate - parts[a].rate || parts[b].income - parts[a].income);
  for (const i of order) {
    amounts[i] = Math.min(left, Math.max(0, parts[i].income));
    left -= amounts[i];
  }
  return { amounts, left };
}

/** 「기본공제」 단계 산식 — 초과분이 없으면 종전 문구 그대로다. */
export function basicDeductionFormula(annualLimit: number, used: number, general: number, excess: number): string {
  const won = (n: number) => n.toLocaleString("ko-KR");
  if (excess <= 0) return `연 한도 ${won(annualLimit)} - 기사용 ${won(used)}`;
  return `일반분 ${won(general)} + 장기거주주택 ${won(excess)} (연 ${won(LONG_RESIDENCE_BASIC_DEDUCTION)} 한도${used > 0 ? ` - 기사용 ${won(used)}` : ""} · 초과분은 그 주택의 양도소득금액에서만)`;
}
