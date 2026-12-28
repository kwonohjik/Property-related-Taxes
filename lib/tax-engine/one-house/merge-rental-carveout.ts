/**
 * §155④⑤ 합가 × §155⑳ 장기임대 — 임대주택이 **합가 상대 쪽**에 있을 때 양도자 쪽 주택 (`docs/00-pm/parental-merge-rental-155-20.plan.md`)
 *
 * 기준-2024-법규재산-0061(법규과-2152, 2026.8.20.): 1주택 자녀가 장기임대주택 1개와 2년 이상 거주한 거주주택을 보유한 60세 이상 부친을
 * 동거봉양하려 합가하고 합가일부터 10년 이내 **자녀 소유 주택**을 양도하면 「제155조제20항제1호의 거주요건을 적용받지 않는 것」.
 * ⇒ ⑳ 경로에서 거주만 끄지 않는다. ⑳ A는 표2를 무조건 적용하고 §154① 조정 거주를 보지 않아 강남·거주 0이 비과세로 뒤집힌다.
 *    임대 행만 주택 수에서 빼고 §155④⑤ 의제(E-3.5)로 보낸다 — §154①·12억 안분·표2·중과 배제가 그 경로를 따른다.
 *
 * 경계(원문 확인): 양쪽 각자 거주주택+임대 불가(서면-2024-법규재산-2203) · 임대 5호+1주택 불가(사전-2024-법규재산-0598) ·
 * 시어머니 쪽 9채 불가(서울행정법원 2020구단76589) ⇒ 임대 1채만 연다(사용자 결정 2026-11-01 Q-1 (a)).
 * 혼인(⑤)은 정면 회신이 없지만 ④와 같은 문형이고 상속증여세과-21이 일반론을 밝혀 함께 열고 고지한다(Q-2 (b)).
 * ⑳ 생애 한 차례·임대 말소 후 기한은 보지 않는다 — 거주주택 특례가 아니라 합가 의제로 서는 경로다(사용자 결정 2026-11-01).
 *
 * 🔑 ⑳2호 임대 호별 요건만 빌린다(`failReasons`). 거주 사유(`residenceFailReasons`)는 보지 않는다.
 * 🔑 상대 쪽 주택의 2년 거주는 0061의 사실이라 3-state 문항으로 받는다 — 미선택은 불성립(Q-5 (a)).
 */
import { TRANSFER } from "../legal-codes/transfer";
import { CLAUSE_13_SURCHARGE_EXCLUSION_EFFECTIVE_DATE, MULTI_HOUSE, TRANSFER_RENTAL_HOUSING } from "../legal-codes";
import type { OneHouseSpecialRulesData } from "../schemas/rate-table.schema";
import { resolveExemptionHouseCountExclusions } from "../transfer-tax-house-exclusion-step";
import { resolveHceGeneralHouseAcquisitionDate } from "./hce-general-house-acquisition-date";
import { judgeRentalHousingEligibility } from "../transfer-tax-rental-housing-judge";
import {
  describeOneHouseHoldingRequirement,
  describeOneHouseResidenceRequirement,
  meetsOneHouseHoldingResidence,
} from "../transfer-tax-exemption-requirements";
import type { TransferTaxInput } from "../types/transfer.types";
import { acquiredOnForMerge, classifyMergeHouse } from "./merge-composition";
import { resolveMergeDeeming } from "./merge-deeming";
import { translateRedevAptForHousingJudgment } from "./redev-apt-judgment-input";

export const MERGE_RENTAL_CARVEOUT_RULING = "기준-2024-법규재산-0061";
/** 판정 메뉴 확인 사항 id */
export const MERGE_RENTAL_CARVEOUT_NOTICE_ID = "155-20-merge-rental-carveout";
/** 입력이 없어 이 경로를 열지 못했는데 결론을 가르는 경우(`mergeRentalCarveoutMissingNotice`) — 판정 메뉴 확인 사항 id(2026-11 리뷰 D-10). */
export const MERGE_RENTAL_CARVEOUT_MISSING_ID = "155-20-merge-rental-carveout-missing";

type RosterRow = { id: string; acquisitionDate: Date; isLongTermRental: boolean; mergeOrigin?: "seller_side" | "counterpart_side" };

/**
 * 합가 전 구성이 「양도자 쪽 = 양도 주택뿐 · 상대 쪽 = 그 밖의 1주택 + 임대 1채」인가 — 엔진·⑧이 같은 술어를 쓴다.
 * 임대가 명부 밖이면(판정 메뉴) `unitOrigin`으로 본다.
 */
export function mergeRentalRosterHolds(
  others: readonly RosterRow[],
  mergeDate: Date,
  unitOrigin: string | undefined,
): { holds: boolean; rentalRowId?: string } {
  const rentals = others.filter((h) => h.isLongTermRental);
  const rest = others.filter((h) => !h.isLongTermRental);
  if (rest.length !== 1 || rentals.length > 1) return { holds: false };
  if (classifyMergeHouse(acquiredOnForMerge(rest[0]), mergeDate, rest[0].mergeOrigin) !== "counterpart_side") return { holds: false };
  if (rentals.length === 1) {
    return classifyMergeHouse(acquiredOnForMerge(rentals[0]), mergeDate, rentals[0].mergeOrigin) === "counterpart_side"
      ? { holds: true, rentalRowId: rentals[0].id }
      : { holds: false };
  }
  return { holds: unitOrigin === "counterpart_side" };
}

/** 합가 축 하나 — 이중 합가는 이 경로가 아니다. */
function singleMergeDate(input: TransferTaxInput): Date | undefined {
  const m = input.marriageMerge?.marriageDate;
  const p = input.parentalCareMerge?.mergeDate;
  return m && p ? undefined : (m ?? p);
}

function rosterOf(input: TransferTaxInput, mergeDate: Date) {
  const others = (input.houses ?? []).filter((h) => h.id !== input.sellingHouseId) as unknown as RosterRow[];
  return mergeRentalRosterHolds(others, mergeDate, input.rentalHousingException?.rentalUnits?.[0]?.mergeOrigin);
}

function deemsWithoutRental(input: TransferTaxInput, rentalRowId: string | undefined): boolean {
  return (
    resolveMergeDeeming({
      ...input,
      householdHousingCount: 2,
      knownHouseExclusionCount: rentalRowId ? 1 : 0,
      knownHouseExclusionHouseIds: rentalRowId ? [rentalRowId] : [],
    }) !== undefined
  );
}

/** 임대 행을 빼면 §155④⑤가 서는 양도인가 — 임대 요건·상대 쪽 거주 문항은 빼고 본다. */
function structureHolds(raw: TransferTaxInput): { rentalRowId?: string } | undefined {
  // 완공APT도 §154①의 주택이다(판정 번역). 청산금 수령 단독신고는 신축주택을 양도하지 않고 ⑳도 받지 않는다(`judgeRedevAptOneHouseExemption`).
  if (raw.redevelopment?.settlementDirection === "receive" && raw.redevelopment.receiveOnlyMode === true) return undefined;
  const input = translateRedevAptForHousingJudgment(raw);
  if (input.propertyType !== "housing" || !input.isOneHousehold || input.isUnregistered || !input.sellingHouseId) return undefined;
  const mergeDate = singleMergeDate(input);
  if (!mergeDate) return undefined;
  const roster = rosterOf(input, mergeDate);
  if (!roster.holds) return undefined;
  if (input.householdHousingCount !== (roster.rentalRowId ? 3 : 2)) return undefined;
  // 주택 수 제외는 번역 전 원본을 본다(`redev-apt-judgment-input.ts`). 일반주택 취득일은 STEP 0.9와 같은 값 — 원본 취득일로 보면
  //   동일세대 상속·증여 세대 통산에서 §99의4 순서가 STEP 0.9와 갈려 이 가드와 판정이 다른 집합을 봤다(2026-11 리뷰 D-72).
  const ex = resolveExemptionHouseCountExclusions(raw, resolveHceGeneralHouseAcquisitionDate(raw));
  // 3중첩 불허(서면-2022-법규재산-4283). 조특법 §99의4·§98의9 「소유주택으로 보지 아니한다」 제외(`hceApplied`)는 §155 특례가 아니라
  //   중첩 수에 들지 않는다 — ⑳ 세대 구성 규칙(`transfer-tax-rental-residence-composition.ts` · 3686·0198)과 같다(사용자 결정 Q-22 (b)).
  //   상속주택 제외·보유 감면주택 선언(인구감소지역 포함)은 그대로 막는다(Q-22 — 따로 확인).
  // 재고주택(`isInventoryHouse`)은 일부러 보지 않는다 — 위 `householdHousingCount` 가드가 원시 주택 수(재고 포함)로 세어 재고가 있는 세대는 이미 구조 불성립이다
  //   (보수적 유지 · 재고×합가 상대 임대 카브아웃은 열지 않는다 — 확인 필요).
  if (ex.specialHouseExclusionDetail.excludedCount + ex.inheritedExclusion.excludedCount > 0) return undefined;
  return deemsWithoutRental(input, roster.rentalRowId) ? { rentalRowId: roster.rentalRowId } : undefined;
}

/**
 * 성립하면 ⑳ 선언을 걷고 표식을 단 입력을 돌려준다 — 이후 STEP 2.5·불성립 되돌림·회수가 돌지 않고 E-3.5가 판정한다.
 * 계산기 진입과 판정 메뉴 파이프라인이 함께 부른다. 불성립이면 입력 그대로(동일 참조).
 */
export function withMergeRentalCarveout(input: TransferTaxInput): TransferTaxInput {
  const rhe = input.rentalHousingException;
  if (rhe?.applyException !== true || rhe.scenario !== "A" || rhe.rentalUnits.length !== 1) return input;
  if (rhe.counterpartHouseResidedTwoYears !== true) return input;
  const structure = structureHolds(input);
  if (!structure) return input;
  const eligibility = judgeRentalHousingEligibility(translateRedevAptForHousingJudgment(input));
  if (!eligibility || eligibility.failReasons.length > 0) return input;
  // MHS2612-MS-19 — 임대가 명부 밖이면 카드를 걷으면서 그 호를 표식에 남긴다(중과 주택 집합이 카드 행으로 더한다 · 게이트상 1호뿐).
  return {
    ...input,
    rentalHousingException: undefined,
    mergeRentalCarveout: structure.rentalRowId ? structure : { ...structure, cardUnits: rhe.rentalUnits },
  };
}

/** 합가 의제(§155④⑤)로 비과세했는가 — 적용 특례 id(`155-4-*` · `155-5-*`)로 본다. */
const MERGE_EXCEPTION_ID = /^155-[45]-/;

/**
 * 적용 고지 — 무엇을 빼고 무엇에 기댔는지.
 *
 * `appliedExceptionIds`(판정 결과의 적용 특례)를 주면 실제 근거에 맞춘다: 조특법 §99의4·§98의9 등으로 다른 주택도 빠져 남은 주택이
 * 양도 주택뿐이면 합가 의제 없이 1세대1주택으로 판정된다 — 그때 「§155④를 적용했습니다」라고 쓰면 근거 「1세대1주택 비과세」와
 * 어긋난다(2026-11 리뷰 D-72). 주지 않으면(판정 전 — 겸용 경로) 합가 의제 문형이다.
 */
export function mergeRentalCarveoutNotice(
  input: Pick<TransferTaxInput, "marriageMerge">,
  appliedExceptionIds?: readonly string[],
): string {
  const base = input.marriageMerge ? TRANSFER.MARRIAGE_MERGE_EXEMPT : TRANSFER.PARENTAL_CARE_MERGE_EXEMPT;
  const viaMerge = appliedExceptionIds === undefined || appliedExceptionIds.some((id) => MERGE_EXCEPTION_ID.test(id));
  const what = viaMerge
    ? `주택 수에서 빼고 ${base}를 적용했습니다`
    : `주택 수에서 뺐고, 다른 주택도 주택 수에서 빠져 남은 주택이 양도 주택뿐이라 ${base}의 합가 의제 없이 1세대1주택으로 판정했습니다`;
  const head =
    `합가 상대 쪽 장기임대주택 1채를 ${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20}에 따라 ${what} — ` +
    `상대 쪽 주택은 2년 이상 거주한 거주주택이라는 입력을 전제로, 양도 주택에는 같은 항 1호의 거주 2년을 적용하지 않습니다(${MERGE_RENTAL_CARVEOUT_RULING}). ` +
    "「소득세법 시행령」 §154① 보유·거주 요건은 그대로 봅니다.";
  return input.marriageMerge
    ? `${head} 혼인 합가에서 임대주택이 없는 쪽 주택을 먼저 양도한 정면 회신은 확인하지 못해 동거봉양 회신과 문형이 같다고 보았습니다 — 확인 필요.`
    : head;
}

/**
 * 불성립 고지 — 이 경로로 판정했는데(⑳ 선언을 걷었다) §154① 보유·거주가 모자라 비과세가 아닐 때만 낸다.
 * ⑳ 선언을 걷었으므로 「장기임대주택 거주주택 비과세 특례 — 적용 불가」 단계가 남지 않는다 — 그 자리를 이 고지가 채운다
 * (`rhe-e1-notice-and-card-verdict-mismatch.plan.md` A · Q-A1 (a)). §154①이 충족인데도 비과세가 아니면 사유를 단정할 수 없어 내지 않는다.
 */
export function mergeRentalCarveoutUnmetNotice(
  input: Pick<TransferTaxInput, "marriageMerge" | "mergeRentalCarveout">,
  judgeInput: TransferTaxInput,
  rule: OneHouseSpecialRulesData["one_house_exemption"],
): string | undefined {
  if (!input.mergeRentalCarveout) return undefined;
  const holding = describeOneHouseHoldingRequirement(judgeInput, rule);
  const residence = describeOneHouseResidenceRequirement(judgeInput, rule);
  const parts: string[] = [];
  // 재기산 미답(`restartUnanswered`)은 여기 오지 않는다 — 0061 문항은 양도 주택의 ⑳ 카드에 있어 `applyException`이 켜져 있고,
  // 그런 세대는 순수 1주택이 아니라 「판정 보류」(`final-house-restart.ts` `isPlainSingleHouseHousehold`)다(2026-11-03 probe:
  // 2022.3.2. 양도 · 이력 미답 · 보유 2년 8개월 → 비과세).
  if (!holding.provisoWaives && !holding.met) parts.push(`보유 ${holding.requiredYears}년(현재 ${holding.years}년 ${holding.months}개월)`);
  if (residence.basis === "unmet") parts.push(`거주 ${residence.requiredYears}년(현재 ${residence.residenceMonths}개월)`);
  if (parts.length === 0) return undefined;
  const base = input.marriageMerge ? TRANSFER.MARRIAGE_MERGE_EXEMPT : TRANSFER.PARENTAL_CARE_MERGE_EXEMPT;
  return (
    `합가 상대 쪽 장기임대주택 1채를 ${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20}에 따라 주택 수에서 빼고 ${base}로 판정했지만, ` +
    `양도 주택이 「소득세법 시행령」 §154① ${parts.join(" · ")} 요건을 충족하지 못해 비과세되지 않습니다 ` +
    `(양도 주택에 같은 항 1호의 거주 2년은 적용하지 않았습니다 — ${MERGE_RENTAL_CARVEOUT_RULING}).`
  );
}

/**
 * 중과 고지 — 이 경로에서 중과세율이 걸렸을 때만 낸다. 임대를 빼는 것은 비과세 판정 주택 수뿐이고, 중과 주택 수는 영 §167의3① 본문대로 따로 센다
 * (수에서 빼는 것은 1호·12호뿐 — 서울행정법원 2020구단76589). 양도 주택이 §154① 요건을 못 갖추면 배제 호(§167의3①13호 · §167의10①15호)도 받지 못한다.
 */
export function mergeRentalCarveoutSurchargeNotice(
  input: Pick<TransferTaxInput, "marriageMerge" | "transferDate">,
  surchargeHouseCount: number,
  meetsOneHouseRequirements: boolean,
): string {
  const head =
    `합가 특례(${MERGE_RENTAL_CARVEOUT_RULING})에서 장기임대주택 1채를 뺀 것은 비과세 판정의 주택 수입니다. ` +
    `중과 판정의 주택 수는 따로 세어 ${surchargeHouseCount}주택으로 보고 중과세율을 적용했습니다`;
  const clause =
    surchargeHouseCount < 3
      ? input.marriageMerge ? MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS : MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS
      : input.transferDate >= CLAUSE_13_SURCHARGE_EXCLUSION_EFFECTIVE_DATE ? MULTI_HOUSE.MERGE_3HOUSE_OVERLAP_BASIS : undefined;
  return !meetsOneHouseRequirements && clause
    ? `${head} — 양도 주택이 「소득세법 시행령」 §154① 요건을 충족하지 못해 ${clause}의 중과 배제를 받지 못합니다.`
    : `${head}.`;
}

/**
 * 미적용 고지 — 사실 입력만 있으면 이 경로로 결론이 바뀔 때만 낸다(Q-3 (a)).
 * ⑳을 선언하지 않았으면 임대 요건을 볼 입력이 없고, 선언했어도 상대 쪽 거주 문항이 「예」가 아니면 성립하지 않는다.
 */
export function mergeRentalCarveoutMissingNotice(
  input: TransferTaxInput,
  rule: OneHouseSpecialRulesData["one_house_exemption"],
): string | undefined {
  if (input.mergeRentalCarveout) return undefined;
  const rhe = input.rentalHousingException;
  if (rhe?.applyException && (rhe.scenario !== "A" || rhe.counterpartHouseResidedTwoYears !== undefined)) return undefined;
  if (!structureHolds(input) || !meetsOneHouseHoldingResidence(translateRedevAptForHousingJudgment(input), rule)) return undefined;
  const ask = rhe?.applyException
    ? "상대 쪽 주택에 2년 이상 거주했는지 답하세요"
    : `장기임대주택 특례(${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20})를 선언해 임대 요건을 입력하세요`;
  return `합가 상대 쪽 장기임대주택 1채가 요건을 갖추면 주택 수에서 빼고 합가 특례를 적용할 수 있습니다(${MERGE_RENTAL_CARVEOUT_RULING}) — ${ask}. 입력이 없어 판정하지 않았습니다.`;
}
