/**
 * 다주택 중과 판정 메뉴 — 판정 단계 · 행별 「이 주택을 양도한다면」 · 민감도 (계획서 §4.3·§4.5 · P3b).
 *
 * 양도 예정 주택(headline)은 계산기와 같은 정밀 판정(`runMultiHouseSurchargeStep`)이다. 그 밖의 주택 행은 **같은 양도일에
 * 그 주택을 대신 양도한다면**을 간이 판정한다(F-6). 간이 판정은 명부 행만으로 알 수 있는 사실만 쓴다 — 양도 행위에 묶인 사실
 * (11호 공고 전 계약·12의2 나·다목·감면 배제 주입)과 그 주택을 팔 때의 §154①·§155 사실은 비운다(모름 = 불성립). 그래서 간이
 * 결과가 중과일 때만 결론을 바꿀 수 있는 사실을 민감도(S1~S3)로 알린다(D6 「필요할 때만 확인 필요」).
 */
import { acquiredOnForMerge } from "./one-house/merge-composition";
import { format } from "./utc-date";
import { parseISO } from "./utc-date";
import { deadlineEnd } from "./civil-period";
import { isWithinDeadline } from "./civil-period";
import { isCapitalAreaByRegionCode } from "@/lib/geo/rural-house-location";
import { isRegulatedByBjdCode } from "./data/regulated-areas";
import { resolveMergeExemptionYears } from "./data/merge-exemption-era";
import { isOldSurchargeClauseEra } from "./data/surcharge-old-clauses-era";
import { qualifiesOldClause8TemporaryTwoHouse } from "./data/surcharge-old-clauses-era";
import { resolveMergeComposition } from "./one-house/merge-composition";
import { isHeirInheritedHouse } from "./transfer-inheritance-exclusion";
import { resolveInheritedHouseExclusion } from "./transfer-inheritance-exclusion";
import { determineMultiHouseSurcharge } from "./multi-house-surcharge";
import { civilMonthsDeadline } from "./multi-house-surcharge-exclusion";
import { isLowPriceSmallHouseUndecidable } from "./multi-house-surcharge-exclusion";
import { LOW_PRICE_SMALL_HOUSE_CAP } from "./multi-house-surcharge-exclusion";
import { transitionExemptionMonths } from "./multi-house-surcharge-exclusion";
import { withTaxIncentiveHouseNotices } from "./surcharge-tax-incentive-house-link";
import { assembleSurchargeHouseSet, linkSurchargeHousesForSelling } from "./transfer-tax-judgment-steps";
import { runMultiHouseSurchargeStep } from "./transfer-tax-judgment-steps";
import { differs } from "./multi-house-surcharge-spouse-notice";
import { readMarriageNewAcquisition } from "./spouse-holding-at-transfer";
import { readSpouseHolding } from "./spouse-holding-at-transfer";
import { spouseSideOriginOf } from "./spouse-holding-at-transfer";
import { has3ho5ho, isSurchargedStage, S8_MESSAGE, without3ho5ho } from "./surcharge-non-resident";
import { SURCHARGE_TRANSITION } from "./legal-codes";
import { surchargeTransitionClause } from "./legal-codes";
import { INHERITED_GENERAL_HOUSE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE } from "./legal-codes";
import { RENTAL_RESIDENCE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE } from "./legal-codes";
import { isWithinSurchargeSuspensionWindow } from "./legal-codes";
import { meetsSurchargeSuspensionHolding } from "./tax-utils";
import { resolveSurchargeHoldingStart } from "./multi-house-surcharge-holding-start";
import { MULTI_HOUSE } from "./legal-codes";
import { districtOnlyUnansweredCheck } from "./multi-house-surcharge-narrative-steps";
import { buildNarrativeSteps, SELLING_RIGHT_ROW_ID, type SurchargeNarrative } from "./multi-house-surcharge-narrative-steps";
import type { SurchargeNarrativeFacts } from "./multi-house-surcharge-narrative-steps";
import type { ParsedRates } from "./transfer-tax-helpers";
import type { SurchargeExclusionByReduction } from "./transfer-reductions/income-deduction-router";
import type { TransferTaxInput } from "./types/transfer.types";
import type { HouseInfo, MultiHouseSurchargeInput, MultiHouseSurchargeResult, PresaleRight } from "./types/multi-house-surcharge.types";

/**
 * 판정이 끝난 단계 — `determineMultiHouseSurcharge`의 반환 경로(Step 3·4·4.5·5·6·7)를 결과 신호로 가린다.
 * 설명문은 이 단계까지 서술하고 멈춘다(교재의 판정 순서).
 */
export type DecisionStage =
  | "one_house_or_less" // Step 3 — 중과 주택 수 1 이하
  | "not_regulated" // Step 4 — 양도일 현재 조정대상지역 아님
  | "self_low_price" // Step 4.5 — 양도 주택 자체가 지방 저가주택(1호)
  | "only_one_remaining" // Step 5 — 3주택 이상 10호 「유일한 일반주택」
  | "excluded" // Step 6 — 그 밖의 배제 사유
  | "suspended" // Step 7 — 중과 대상이나 한시 유예
  | "surcharged"; // Step 7 — 중과

export function decisionStageOf(r: MultiHouseSurchargeResult): DecisionStage {
  if (r.surchargeType !== "none") return r.isSurchargeSuspended ? "suspended" : "surcharged";
  const types = new Set(r.exclusionReasons.map((e) => e.type));
  if (types.has("low_price_local_house")) return "self_low_price";
  if (types.has("only_one_remaining")) return "only_one_remaining";
  if (r.exclusionReasons.length > 0) return "excluded";
  if (r.effectiveHouseCount <= 1) return "one_house_or_less";
  return "not_regulated";
}

/** 민감도 — 간이 판정이 중과일 때 결론을 바꿀 수 있는, 명부 행에 없는 사실 */
export interface SurchargeSensitivity {
  id: "S1" | "S2" | "S3" | "S4" | "S5" | "S6" | "S7" | "S8" | "S9";
  message: string;
}

export interface SurchargeRowJudgment {
  houseId: string;
  /** 양도 예정 주택은 정밀(headline), 그 밖의 주택 행은 간이 */
  basis: "headline" | "simplified";
  result: MultiHouseSurchargeResult;
  stage: DecisionStage;
  sensitivity: SurchargeSensitivity[];
  /**
   * 소재지 법정동코드가 없다 — MHS2612-MS-47.
   * 간이 행: 코드가 없으면 조정대상지역으로 본다(모름 = 불리 — 「주소 미입력 · 확인 필요」).
   * 양도 예정 주택(headline): 입력한 조정대상지역 여부로 판정한다 — 화면 ④는 `regulated === null`과 `result.isRegulatedAtTransfer`를 읽는다
   * (토글 「아니오」에서도 이 값은 true라서 이 필드로 지정 여부를 읽으면 안 된다).
   */
  regionCodeMissing: boolean;
}

/**
 * 양도 행위에 묶인 사실 — 그 주택을 「이번에 판다」는 사실이라 그 주택이 다른 주택이 되면 지운다(V-2 · F-10).
 * `HouseInfo`에는 11호 공고 전 매매계약 둘뿐이다(④ `buildHousesPayload`의 양도 주택 전용 칸 전수 대조 2026-10-22).
 * 12의2 나·다목(`gracePeriod`)·§155 의제·감면 배제 주입은 `HouseInfo` 밖의 입력이라 간이 판정이 아예 넘기지 않는다.
 */
function withoutSaleActFacts(h: HouseInfo): HouseInfo {
  if (h.contractDate === undefined && h.saleDepositReceived === undefined) return h;
  return { ...h, contractDate: undefined, saleDepositReceived: undefined };
}

/**
 * 행 k 간이 판정의 주택 집합 — headline과 **같은 집합**(§155⑳ 불성립 임대 호·명부 없는 구성 행 — F-5 · MH-P10)에서
 * 양도 행위 사실을 지우고, 양도 주택을 k로 바꿔 5호 연결을 다시 한다.
 */
export function rowJudgmentHouses(
  workingInput: TransferTaxInput,
  parsedRates: ParsedRates,
  houseId: string,
  generalHouseAcquisitionDate?: Date,
): HouseInfo[] | undefined {
  const set = assembleSurchargeHouseSet(workingInput, parsedRates, generalHouseAcquisitionDate);
  if (!set) return undefined;
  return linkSurchargeHousesForSelling(set.rawHouses.map(withoutSaleActFacts), workingInput, houseId);
}

/** 행 k를 양도 주택으로 본 간이 판정(민감도 없이). 집합이나 주택 수 규칙이 없으면 undefined. */
export function judgeSurchargeRowSimplified(
  workingInput: TransferTaxInput,
  parsedRates: ParsedRates,
  houseId: string,
  generalHouseAcquisitionDate?: Date,
): { result: MultiHouseSurchargeResult; input: MultiHouseSurchargeInput; regionCodeMissing: boolean; householdHousingCount: number | undefined } | undefined {
  const houses = rowJudgmentHouses(workingInput, parsedRates, houseId, generalHouseAcquisitionDate);
  const rules = parsedRates.houseCountExclusionRules;
  if (!houses || !rules) return undefined;
  const row = houses.find((h) => h.id === houseId);
  if (!row) return undefined;
  const input: MultiHouseSurchargeInput = {
    houses,
    sellingHouseId: houseId,
    transferDate: workingInput.transferDate,
    isOneHousehold: workingInput.isOneHousehold,
    marriageMerge: workingInput.marriageMerge,
    parentalCareMerge: workingInput.parentalCareMerge,
    presaleRights: workingInput.presaleRights ?? [],
    // MHS2612-MS-09 — `mergedHouseholdFirstHouse`는 일부러 넘기지 않는다: 「합가 전 최초양도주택을 소유하던 사람」의 보유 구성이라 양도 주택
    //   한 채에 묶인 사실이다(D6 전환 때 지워진다) — 다른 주택 행의 판정에 넣으면 다른 사람에 관한 선언이 이 행의 결론을 정한다.
    //   간이 판정 행은 「모름」(구 6·7호 불성립)이고, 선언하면 결론이 바뀔 행은 민감도 S7이 알린다(`surchargeRowSensitivity`). anchor RW-2가 지킨다.
  };
  // 원시 플래그(`isRegulatedArea`)는 원래 양도 주택의 소재지다 — 이 행에 쓰지 않는다. 코드가 없으면 지정으로 본다(모름 = 불리).
  const regionCodeMissing = !row.regionCode;
  const judge = (hs: HouseInfo[], over: Partial<MultiHouseSurchargeInput> = {}) =>
    determineMultiHouseSurcharge(
      { ...input, ...over, houses: hs },
      rules,
      parsedRates.regulatedAreaHistory ?? null,
      parsedRates.surchargeSpecialRules,
      true,
    );
  const result = withTaxIncentiveHouseNotices(
    judge(houses),
    houses,
    workingInput.specialHouseExclusions,
    workingInput.transferDate,
    houseId,
    (hs) => judge(hs),
  );
  // 내부 echo — 구 8호 거르기(MHS2612-MS-29)가 「실제 소유 2채」를 읽는다. `judgeSurchargeRows`가 행 객체를 새로 만들어 응답에는 새지 않는다.
  return { result, input, regionCodeMissing, householdHousingCount: workingInput.householdHousingCount };
}

/**
 * MHS2612-MS-31 (O-29) — 위기 취득(2009.3.16.~2012.12.31.) 행은 세율 가산이 이미 법정 배제라 「중과가 배제될 수 있다」가 아니라
 * 「장기보유특별공제 배제가 풀릴 수 있다」는 뜻이다(결론 카드 amber와 같은 사실).
 */
const exclusionTail = (crisis: boolean) => (crisis ? "장기보유특별공제 배제가 풀릴 수 있습니다" : "중과가 배제될 수 있습니다");
const s1Message = (crisis: boolean) =>
  `이 주택을 팔 때의 보유·거주 사실(일시적 2주택 등 소득세법 시행령 §155 특례)에 따라 ${exclusionTail(crisis)} — 양도 예정 주택으로 바꿔 판정하세요`;
const s2Message = (crisis: boolean) =>
  `수도권 밖 부득이한 사유 주택(소득세법 시행령 §155⑧ · §167의10①4호)에 해당하면 ${exclusionTail(crisis)} — 양도 예정 주택으로 바꿔 판정하세요`;
/** MHS2612-MS-29 — 구 호 시기(2023.2.28. 전 양도) 2주택 행의 S1. 항목은 기존 법령 상수로 만든다(조문 번호 새로 쓰지 않음). */
type OldClauseTag = "temp8" | "temp8_past3" | "marriage6" | "parental5" | "inherited13" | "rental14";
const OLD_CLAUSE_TAG_TEXT: Record<OldClauseTag, string> = {
  temp8: `일시적 2주택 종전 주택 — ${MULTI_HOUSE.TEMP_TWO_HOUSE_2HOUSE_BASIS_OLD}`,
  temp8_past3:
    `일시적 2주택 종전 주택 — ${MULTI_HOUSE.TEMP_TWO_HOUSE_2HOUSE_BASIS_OLD} · 다른 주택을 취득한 날부터 3년(공공기관·법인 지방 이전 세대는 5년)이 지났으면 ` +
    "매각 의뢰·경매 등 연장 사유가 있을 때만",
  marriage6: `혼인 합가(${MULTI_HOUSE.MARRIAGE_MERGE_2HOUSE_BASIS_OLD})`,
  parental5: `동거봉양 합가(${MULTI_HOUSE.PARENTAL_CARE_MERGE_2HOUSE_BASIS_OLD})`,
  inherited13: `상속주택과 일반주택(${MULTI_HOUSE.INHERITED_GENERAL_HOUSE_2HOUSE_BASIS_OLD})`,
  rental14: `장기임대주택과 거주주택(${MULTI_HOUSE.RENTAL_RESIDENCE_2HOUSE_BASIS_OLD})`,
};
const s1OldMessage = (tags: OldClauseTag[], crisis: boolean) =>
  `이 주택을 팔 때의 사실에 따라 ${exclusionTail(crisis)}(2023.2.28. 전 양도 — ${tags.map((t) => OLD_CLAUSE_TAG_TEXT[t]).join(" · ")}) — 양도 예정 주택으로 바꿔 판정하세요`;
/** MHS2612-MS-09 — 구 §167의11①6·7호 합가 전 보유 구성(「모름」이라 중과가 된 행) */
const s7Message = (clause: string, crisis: boolean) =>
  `합가(혼인·동거봉양) 전 이 주택을 소유하던 사람이 「주택 1채만 갖고 있었다」(합가 전 보유 구성)에 해당하면 ${exclusionTail(crisis)}(${clause}) — 양도 예정 주택으로 바꿔 판정하세요`;
/** MHS2612-MS-36 S4 — Q-1 확정문(문구 변경 금지) */
const S4_MESSAGE = "배우자 소유 주택이라 파는 사람 기준으로 주택 수가 달라집니다 — 이 주택으로 바꿔 판정해 확인하세요";
/** MHS2612-MS-36 V18(사용자 결정 (나)) — 혼인 질문이 숨은 폼에서 숨기기 전 남은 응답으로 배우자 몫을 뺀 행 */
const S9_MESSAGE =
  "양도 주택이 조정대상지역이 아니거나 한시 유예로 중과가 배제되어 배우자 보유 여부 질문이 나오지 않았습니다 — 숨기기 전 남은 응답으로 배우자 보유 주택 수를 뺀 판정입니다. 이 주택으로 바꿔 판정해 확인하세요";
/** MHS2612-MS-32 · O-28 — 근거 호는 세대 구성별(`surchargeTransitionClause`: 2주택 §167의10①12의2 · 3주택 이상 §167의3①12의2 등) */
const s3Message = (months: number, last: string, clause: string, crisis: boolean) =>
  `${SURCHARGE_TRANSITION.DEADLINE}까지 매매계약(토지거래허가 대상이면 허가 신청)을 하고 계약일부터 ${months}개월 안(늦어도 ${last})에 양도하면 ` +
  `한시 유예(${clause} 나·다목)로 ${exclusionTail(crisis)} — 양도 예정 주택으로 바꿔 판정하세요`;
/** MHS2612-MS-34 — 9호 기준시가 미입력(상한은 엔진의 `LOW_PRICE_SMALL_HOUSE_CAP`와 같은 값) */
const s5Message = (crisis: boolean) =>
  `양도 당시 기준시가가 입력되지 않았습니다 — ${LOW_PRICE_SMALL_HOUSE_CAP / 100_000_000}억원 이하이면 ${exclusionTail(crisis)}` +
  `(${MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE} · 정비구역·사업시행구역 소재 주택은 제외) — 보유 주택의 기준시가를 입력해 다시 판정하세요`;

/**
 * MHS2612-MS-36 S4 — 행 k가 배우자 보유(「예」)라 간이 판정(양도자 = 본인)이 ⑨ 차감을 반영하지 못한다. 배우자를 양도자로 본 반사실
 * (k 외 행: 현재 「예」 → 「아니오」를 먼저, 그다음 원래 양도 주택·`seller_side` 행 → 「예」)과 결론이 갈리면 true.
 * 산입 권리가 있는 세대와 동거봉양이 혼인보다 먼저인 이중 합가는 권리·합가 전 보유자 칸이 없어 어느 쪽으로도 확정하지 못하므로 내지 않는다(V7).
 * 새 취득 응답이 미응답·모름이면 양쪽 모두 「아니오」로 두고 관점 차이만 비교한다(새 칸의 모름은 결합 고지가 맡는다).
 */
function spouseViewDiffers(
  simplified: NonNullable<ReturnType<typeof judgeSurchargeRowSimplified>>,
  parsedRates: ParsedRates,
  originalSellingId: string | undefined,
): boolean {
  const { result, input } = simplified;
  const marriage = input.marriageMerge;
  if (!marriage) return false;
  const row = input.houses.find((h) => h.id === input.sellingHouseId);
  if (!row || readSpouseHolding(row) !== "yes") return false;
  if (result.marriageSubtractionStatus?.path === "house_and_right") return false;
  if (spouseSideOriginOf(marriage.marriageDate, input.parentalCareMerge?.mergeDate) === "second_merge_side") return false;
  const answer = readMarriageNewAcquisition(marriage.newAcquisitionSinceMarriage);
  const fixed = answer === "yes" || answer === "no" ? marriage : { ...marriage, newAcquisitionSinceMarriage: "no" as const };
  const run = (over: Partial<MultiHouseSurchargeInput>) =>
    determineMultiHouseSurcharge(
      { ...input, ...over },
      parsedRates.houseCountExclusionRules!,
      parsedRates.regulatedAreaHistory ?? null,
      parsedRates.surchargeSpecialRules,
      true,
    );
  const counterfactual = input.houses.map((h): HouseInfo => {
    if (h.id === input.sellingHouseId) return h;
    if (readSpouseHolding(h) === "yes") return { ...h, spouseHeldAtTransfer: "no", isSpouseOwned: false };
    if (h.id === originalSellingId || h.mergeOrigin === "seller_side") return { ...h, spouseHeldAtTransfer: "yes" };
    return h;
  });
  return differs(run({ marriageMerge: fixed }), run({ marriageMerge: fixed, houses: counterfactual }));
}

/**
 * MHS2612-MS-36 V18 — 혼인 질문이 숨은 폼(`answersHidden`: 양도 예정 주택이 비조정이거나 한시 유예)에서 행이 남은 응답으로 배우자 몫을 뺐고(창 열림 · 차감 1건 이상),
 * 그 응답을 지운(미응답) 반사실과 결론이 갈리면 true. 결론은 바꾸지 않는다.
 */
function hiddenAnswerSubtractionDiffers(
  simplified: NonNullable<ReturnType<typeof judgeSurchargeRowSimplified>>,
  parsedRates: ParsedRates,
): boolean {
  const { result, input } = simplified;
  const status = result.marriageSubtractionStatus;
  if (!input.marriageMerge || status?.state !== "open" || status.subtractedHouseIds.length + status.subtractedRightIds.length === 0) return false;
  const cleared = { spouseHeldAtTransfer: undefined, isSpouseOwned: undefined };
  const cf = determineMultiHouseSurcharge(
    {
      ...input,
      houses: input.houses.map((h) => (readSpouseHolding(h) === undefined ? h : { ...h, ...cleared })),
      presaleRights: input.presaleRights.map((r) => (readSpouseHolding(r) === undefined ? r : { ...r, ...cleared })),
    },
    parsedRates.houseCountExclusionRules!,
    parsedRates.regulatedAreaHistory ?? null,
    parsedRates.surchargeSpecialRules,
    true,
  );
  return differs(result, cf);
}

/**
 * MHS2612-MS-29 — 2023.2.28. 전 양도분 「주택 2 · 산입 권리 0」 행의 S1 후보. 명부로 불성립이 **확정**된 호는 거르고(정밀 경로와 같은 leaf),
 * 사실이 비어 있는 「모름」은 거르지 않는다(S1 자체가 확인 필요다). 남은 후보마다 반사실로 재판정해 결론이 바뀌는 호의 태그만 돌려준다.
 */
function oldClauseS1Tags(
  simplified: NonNullable<ReturnType<typeof judgeSurchargeRowSimplified>>,
  stillSurcharged: (over: Partial<MultiHouseSurchargeInput>) => boolean,
): OldClauseTag[] {
  const { input, householdHousingCount } = simplified;
  const td = input.transferDate;
  const row = input.houses.find((h) => h.id === input.sellingHouseId);
  if (!row) return [];
  const others = input.houses.filter((h) => h.id !== row.id);
  const tags: OldClauseTag[] = [];
  const flips = (over: Partial<MultiHouseSurchargeInput>) => !stillSurcharged(over);

  // 구 8호 — 1세대 · 실제 2채 · 종전 주택(행 k)이 먼저 취득. 「3년 지남」도 연장 사유(⑱ 등)가 있으면 서므로 꼬리로 알린다(O-24).
  const other = others.length === 1 ? others[0] : undefined;
  if (other && householdHousingCount === 2 && row.acquisitionDate < other.acquisitionDate && flips({ oldClause8TemporaryTwoHouse: true })) {
    const within3 = qualifiesOldClause8TemporaryTwoHouse({
      isOneHousehold: true,
      householdHousingCount,
      transferDate: td,
      temporaryTwoHouse: { previousAcquisitionDate: row.acquisitionDate, newAcquisitionDate: other.acquisitionDate },
    });
    tags.push(within3 ? "temp8" : "temp8_past3");
  }

  // 구 5·6호 — 합가일 이후 양도 · 행 k는 합가일까지 취득 · N년 이내 · 합가 전 구성이 확정 불성립이 아닐 것(`origin_missing`은 모름이라 남긴다).
  const merge = (kind: "marriage" | "parental_care", mergeDate: Date | undefined, deemed: "marriage_merge" | "parental_care_merge") => {
    if (!mergeDate || td < mergeDate || acquiredOnForMerge(row) > mergeDate) return;
    if (!isWithinDeadline(mergeDate, resolveMergeExemptionYears(kind, td), td)) return;
    const comp = resolveMergeComposition({ householdHousingCount: 2, houses: input.houses, sellingHouseId: row.id, mergeDate, knownHouseExclusionHouseIds: [] });
    if (comp.status === "fails" && !comp.confirmNotice) return;
    if (flips({ deemedOneHouseBy155: deemed })) tags.push(kind === "marriage" ? "marriage6" : "parental5");
  };
  merge("marriage", input.marriageMerge?.marriageDate, "marriage_merge");
  merge("parental_care", input.parentalCareMerge?.mergeDate, "parental_care_merge");

  // 구 13호 — 시행일(2021.2.17.) 이후 · 행 k는 일반주택 · 다른 주택에 상속주택 · §155② 풀 판정(상속개시 뒤 취득·동일세대는 확정 불성립).
  if (td >= INHERITED_GENERAL_HOUSE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE && !isHeirInheritedHouse(row) && others.some((h) => isHeirInheritedHouse(h))) {
    const ex = resolveInheritedHouseExclusion(input.houses, row.id, undefined, { acquisitionDate: row.acquisitionDate, transferDate: td });
    const onlyUnknown = ex.householdUnconfirmedCount > 0 || ex.inheritedDateUnknownCount > 0;
    if ((ex.excludedCount > 0 || onlyUnknown) && flips({ deemedOneHouseBy155: "inherited_general_house", sellingHouseMeetsOneHouseRequirements: true })) tags.push("inherited13");
  }

  // 구 14호 — 시행일(2021.2.17.) 이후 · 다른 한 채가 장기임대 선언 행(2호를 통과했으면 행 k는 이미 10호로 비중과다).
  if (td >= RENTAL_RESIDENCE_SURCHARGE_EXCLUSION_EFFECTIVE_DATE && other?.isLongTermRental === true) {
    if (flips({ deemedOneHouseBy155: "long_term_rental_residence", sellingHouseMeetsOneHouseRequirements: true })) tags.push("rental14");
  }
  return tags;
}

/**
 * 간이 판정이 중과일 때만 반사실 재판정으로 결론이 바뀌는 사실을 고른다(저장소 관례 — `spouseHoldingNotices`).
 * S3은 재판정이 아니라 조건이다 — 계약·허가 사실은 그 주택을 팔 때의 사실이라 명부에 없다.
 * S4(MHS2612-MS-36)는 예외다 — 간이 결과가 비중과여도 배우자 관점 반사실로 결론이 갈리면 낸다(Q-1 · 0-11).
 * 게이트(MHS2612-MS-31)는 `decisionStageOf === "surcharged"`다 — 위기 취득 행(`surchargeApplicable=false` · 세율 가산 법정 배제 · 장특 배제는 남음)도 계산한다.
 * push 순서: S4 → S8 → S9 → (게이트) S1 → S2 → S3 → S5 → S6 → S7 (표는 배열 순서대로 그린다).
 */
export function surchargeRowSensitivity(
  simplified: NonNullable<ReturnType<typeof judgeSurchargeRowSimplified>>,
  parsedRates: ParsedRates,
  opts: { nonResident?: boolean; originalSellingId?: string; answersHidden?: boolean } = {},
): SurchargeSensitivity[] {
  const { result, input } = simplified;
  const rules = parsedRates.houseCountExclusionRules!;
  const out: SurchargeSensitivity[] = [];
  // MHS2612-MS-36 S4 — 가드 **앞**(비중과 행 포함). 결론은 바꾸지 않는다(Q-1).
  if (spouseViewDiffers(simplified, parsedRates, opts.originalSellingId)) out.push({ id: "S4", message: S4_MESSAGE });
  // MHS2612-MS-25 S8 — 양도일 현재 비거주자 · 비중과 행(가드 **앞**): 3호·5호에 기대는 행 결론이 거주자 요건으로 갈릴 수 있다. 결론은 바꾸지 않는다(Q-1과 같은 방식).
  //   모든 행의 3호·5호 표지를 끈 반사실이 중과 대상일 때만 단다(행 k 자신과 원래 양도 주택 포함).
  if (opts.nonResident && !isSurchargedStage(result) && input.houses.some(has3ho5ho)) {
    const cf = determineMultiHouseSurcharge(
      { ...input, houses: input.houses.map(without3ho5ho) },
      rules,
      parsedRates.regulatedAreaHistory ?? null,
      parsedRates.surchargeSpecialRules,
      true,
    );
    if (isSurchargedStage(cf)) out.push({ id: "S8", message: S8_MESSAGE });
  }
  if (opts.answersHidden && hiddenAnswerSubtractionDiffers(simplified, parsedRates)) out.push({ id: "S9", message: S9_MESSAGE });
  if (decisionStageOf(result) !== "surcharged") return out;
  const crisis = !result.surchargeApplicable; // 위기 취득 행 — 세율 가산은 법정 배제, 장기보유특별공제 배제만 남는다(O-29)
  const rerunResult = (over: Partial<MultiHouseSurchargeInput>) =>
    determineMultiHouseSurcharge(
      { ...input, ...over },
      rules,
      parsedRates.regulatedAreaHistory ?? null,
      parsedRates.surchargeSpecialRules,
      true,
    );
  // 게이트를 지난 행이라 「여전히 surcharged인가」가 곧 결론이 바뀌는가다
  const stillSurcharged = (over: Partial<MultiHouseSurchargeInput>) => decisionStageOf(rerunResult(over)) === "surcharged";
  const row = input.houses.find((h) => h.id === input.sellingHouseId);
  const td = input.transferDate;
  // MHS2612-MS-29/43 (Q-4) — 「1세대 아님」이면 §155 의제(15호·13호)와 구 호 후보가 닫힌 채로 선택한 결론이다 — S1을 내지 않는다. 가드는 두 갈래를 감싸는 하나다.
  if (input.isOneHousehold) {
    const oldTwo = isOldSurchargeClauseEra(td) && result.effectiveHouseCount === 2 && (result.countedRightCount ?? 0) === 0;
    if (oldTwo) {
      const tags = oldClauseS1Tags(simplified, stillSurcharged);
      if (tags.length > 0) out.push({ id: "S1", message: s1OldMessage(tags, crisis) });
    } else if (!stillSurcharged({ deemedOneHouseBy155: "temporary_two_house", sellingHouseMeetsOneHouseRequirements: true })) {
      out.push({ id: "S1", message: s1Message(crisis) });
    }
  }
  // MHS2612-MS-33 · MHS2612-MS-73 S2 소재지 게이트 — 「§155⑧에 따른 수도권 밖에 소재하는 주택」은 주택이어야 하므로 효과 주택이 모두 수도권이면 어느 호로도 서지 않는다.
  //   한 채라도 수도권 밖이거나 코드가 없으면(모름) 돌린다. 코드 없는 §155⑳ 카드 임대 호는 `isCapitalArea`로 판정한다.
  const effective = input.houses.filter((h) => !result.excludedHouses.some((e) => e.houseId === h.id));
  const allCapital = effective.length >= 1 && effective.every((h) => (h.isCapitalArea ?? isCapitalAreaByRegionCode(h.regionCode)) === true);
  if (!allCapital && !stillSurcharged({ unavoidableOutsideCapitalHouse: true })) out.push({ id: "S2", message: s2Message(crisis) });
  // MHS2612-MS-32 · MHS2612-MS-73 S3 — 지역별 마지막 양도일(`deadlineEnd(civilMonthsDeadline(2026-05-09, 개월))` — 엔진 `checkGracePeriodExemption`과 같은 leaf)과 보유 2년.
  //   months가 null이면 `civilMonthsDeadline`이 날짜를 그대로 돌려줘 마지막 날이 2026-05-11로 늘어나므로 **마지막 날 비교보다 먼저** 걸러야 한다.
  const months = transitionExemptionMonths(row?.regionCode);
  if (row && months !== null && format(td, "yyyy-MM-dd") > SURCHARGE_TRANSITION.DEADLINE) {
    const last = format(deadlineEnd(civilMonthsDeadline(parseISO(SURCHARGE_TRANSITION.DEADLINE), months)).end, "yyyy-MM-dd");
    const start = resolveSurchargeHoldingStart(row);
    // 모름 보정 — 원조합원 기존건물 취득일 괄호(12의2 본문)는 자가 재건축이면 밖이다. 명부만으로 못 가르므로 그 날로 2년을 채우면 확인 필요를 남긴다.
    const holdsTwoYears =
      meetsSurchargeSuspensionHolding(start.date, td) ||
      (start.kind === "acquisition" && !!row.predecessorHouseAcquisitionDate && meetsSurchargeSuspensionHolding(row.predecessorHouseAcquisitionDate, td));
    if (format(td, "yyyy-MM-dd") <= last && holdsTwoYears) {
      out.push({ id: "S3", message: s3Message(months, last, surchargeTransitionClause(result.effectiveHouseCount, result.countedRightCount ?? 0), crisis) });
    }
  }
  // MHS2612-MS-34 S5 — 양도 당시 기준시가 미입력(9호 판정 불가). 2주택·산입 권리 0만(9호는 2주택 조문 — 주택+권리 세대의 호는 P-06 몫).
  if (
    row &&
    result.effectiveHouseCount === 2 &&
    (result.countedRightCount ?? 0) === 0 &&
    isLowPriceSmallHouseUndecidable(row) &&
    !stillSurcharged({ houses: input.houses.map((h) => (h.id === row.id ? { ...h, transferOfficialPrice: LOW_PRICE_SMALL_HOUSE_CAP } : h)) })
  ) {
    out.push({ id: "S5", message: s5Message(crisis) });
  }
  // MHS2612-MS-35 S6 — 지구 한정 동 행이 지구 안인지 답하지 않았다(코드로는 지정으로 본다). 지구 밖이면 결론이 바뀔 때만.
  if (row?.regionCode && row.inDesignatedDistrict === undefined) {
    const district = isRegulatedByBjdCode(row.regionCode, format(td, "yyyy-MM-dd")).districtOnly?.district;
    if (district && !stillSurcharged({ houses: input.houses.map((h) => (h.id === row.id ? { ...h, inDesignatedDistrict: false } : h)) })) {
      out.push({ id: "S6", message: districtOnlyUnansweredCheck(district) });
    }
  }
  // MHS2612-MS-09 S7 — 합가 전 보유 구성이 「주택 1채만」이면 구 6·7호로 배제되는 행(가드 뒤 · 중과 행에만). 차감 가드·시기·N년 기한은 엔진이 본다.
  const s7 = rerunResult({ mergedHouseholdFirstHouse: { kind: "house_only" } });
  if (decisionStageOf(s7) !== "surcharged") {
    const t = s7.exclusionReasons.find((e) => e.type === "marriage_merge" || e.type === "parental_care_merge")?.type;
    if (t)
      out.push({
        id: "S7",
        message: s7Message(
          t === "marriage_merge" ? MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD : MULTI_HOUSE.HOUSE_RIGHT_PARENTAL_CARE_MERGE_BASIS_OLD,
          crisis,
        ),
      });
  }
  return out;
}

/**
 * 표 ⑤ — 양도 예정 주택(headline)과 명부 주택 행마다 「같은 양도일에 이 주택을 양도한다면」.
 * 명부 밖 구성 행(§155⑳ 카드 임대 호 등)은 표의 행이 아니라 판정 집합에만 들어간다. 권리 행은 호출부가 자산 게이트로 따로 둔다.
 * 입주권을 양도하는 세대(`rightSaleRowInput`)는 양도 예정 주택이 없어 headline 없이 모든 행이 간이 판정이다.
 */
export function judgeSurchargeRows(
  workingInput: TransferTaxInput,
  parsedRates: ParsedRates,
  headline: MultiHouseSurchargeResult | undefined,
  generalHouseAcquisitionDate?: Date,
): SurchargeRowJudgment[] {
  const sellingId = workingInput.sellingHouseId;
  const rows: SurchargeRowJudgment[] = [];
  // MHS2612-MS-36 V18 — 혼인 질문이 숨는 조건을 화면 술어(`marriageWindowQuestionApplies`)와 같은 사실로 읽는다: 양도 예정 주택이 비조정이거나,
  //   가목 창(양도일) + 보유 2년(`resolveSurchargeHoldingStart` · 엔진·화면 같은 leaf). 나·다목 유예·headline 결론(배제·유예)은 질문을 숨기지 않는다.
  const sellingRow = headline
    ? rowJudgmentHouses(workingInput, parsedRates, sellingId ?? "", generalHouseAcquisitionDate)?.find((h) => h.id === sellingId)
    : undefined;
  const answersHidden =
    !!headline &&
    (!headline.isRegulatedAtTransfer ||
      (!!sellingRow &&
        isWithinSurchargeSuspensionWindow(format(workingInput.transferDate, "yyyy-MM-dd")) &&
        meetsSurchargeSuspensionHolding(resolveSurchargeHoldingStart(sellingRow).date, workingInput.transferDate)));
  for (const h of workingInput.houses ?? []) {
    if (h.id === sellingId && headline) {
      rows.push({ houseId: h.id, basis: "headline", result: headline, stage: decisionStageOf(headline), sensitivity: [], regionCodeMissing: !h.regionCode });
      continue;
    }
    const simplified = judgeSurchargeRowSimplified(workingInput, parsedRates, h.id, generalHouseAcquisitionDate);
    if (!simplified) continue;
    rows.push({
      houseId: h.id,
      basis: "simplified",
      result: simplified.result,
      stage: decisionStageOf(simplified.result),
      sensitivity: surchargeRowSensitivity(simplified, parsedRates, { nonResident: workingInput.transferorNonResidentAtTransfer === true, originalSellingId: sellingId, answersHidden }),
      regionCodeMissing: simplified.regionCodeMissing,
    });
  }
  return rows;
}

/**
 * 조합원입주권을 양도하는 세대의 행 판정 입력(`multi-house-surcharge-menu-residuals.plan.md` §2 · V-5).
 *
 * 판정 본문은 양도 입주권 자리에도 「selling」 주택 행을 싣는다(④ `buildHousesPayload` — 1주택 판정이 세대 명부를 받는 자리).
 * 「다른 주택을 대신 양도한다면」에서는 그 입주권이 **보유 권리**이므로 그 행을 빼고 권리 행으로 더한다.
 * - 소재지·지정 지구는 그 행 값을 그대로 쓴다 — 가액기준 지역이면 영 §167의4②1호·§167의11②1호(종전 주택의 가격 3억 이하 불산입)를 가른다.
 * - 가액은 「도시 및 주거환경정비법」 §74①5호 종전 주택의 가격이다. 없으면 산입한다(모름 = 혜택 불성립 — 보유 권리 행과 같은 규칙).
 */
export function rightSaleRowInput(engineInput: TransferTaxInput, rightValue: number | undefined): TransferTaxInput {
  const sellingId = engineInput.sellingHouseId;
  const sellingRow = (engineInput.houses ?? []).find((h) => h.id === sellingId);
  const right: PresaleRight = {
    id: SELLING_RIGHT_ROW_ID,
    type: "redevelopment_right",
    acquisitionDate: engineInput.acquisitionDate,
    region: sellingRow?.region ?? "capital",
    ...(sellingRow?.regionCode ? { regionCode: sellingRow.regionCode, inDesignatedDistrict: sellingRow.inDesignatedDistrict } : {}),
    ...(rightValue !== undefined ? { rightValue } : {}),
  };
  return {
    ...engineInput,
    houses: (engineInput.houses ?? []).filter((h) => h.id !== sellingId),
    sellingHouseId: undefined,
    presaleRights: [...(engineInput.presaleRights ?? []), right],
  };
}

/**
 * 양도 예정 주택(headline) 상세 설명문 — §4.5. 양도 주택 행은 STEP 0.5 집합에서 찾는다(행 판정과 같은 집합 — F-5).
 * 집합이 없으면(명부·의제 사실 없음) 판정기준 단계 없이 결과 신호만으로 쓴다. 주택 수 규칙이 없으면 undefined.
 */
export function buildSurchargeNarrative(
  workingInput: TransferTaxInput,
  parsedRates: ParsedRates,
  headline: MultiHouseSurchargeResult,
  generalHouseAcquisitionDate: Date | undefined,
  /** 설명문 사실 묶음(S-14) — 뒤 PR은 필드만 더한다. `surchargeExclusionByReduction`은 headline을 만든 감면 선판정이다(MS-43 반사실이 같은 값을 쓴다). */
  facts: SurchargeNarrativeFacts & { surchargeExclusionByReduction: SurchargeExclusionByReduction },
): SurchargeNarrative | undefined {
  const rules = parsedRates.houseCountExclusionRules;
  if (!rules) return undefined;
  const set = assembleSurchargeHouseSet(workingInput, parsedRates, generalHouseAcquisitionDate);
  // STEP 0.5와 같은 양도 주택 식별(`sellingHouseId ?? rawHouses[0].id`)
  const sellingId = workingInput.sellingHouseId ?? set?.rawHouses[0]?.id;
  const selling = set?.rawHouses.find((h) => h.id === sellingId);
  const stage = decisionStageOf(headline);
  // MHS2612-MS-43 (Q-4) — 「1세대 아님」이 결론을 가를 때만 설명한다: 같은 입력을 1세대로 다시 판정(반사실)해 중과가 아니게 되면 그 배제 사유를 적는다.
  //   반사실과 headline은 `isOneHousehold` 하나만 다르다. 반사실은 설명문에만 쓰고 headline·행·세율에는 넣지 않는다.
  const counterfactual =
    !workingInput.isOneHousehold && stage === "surcharged"
      ? runMultiHouseSurchargeStep({ ...workingInput, isOneHousehold: true }, parsedRates, [], facts.surchargeExclusionByReduction, generalHouseAcquisitionDate)
      : undefined;
  return buildNarrativeSteps(headline, stage, selling, workingInput.transferDate, rules, {
    carryoverCounterfactualStage: facts.carryoverCounterfactualStage, // MHS2612-MS-02
    rateFacts: facts.rateFacts, // MHS2612-MS-28
    graceContractDate: workingInput.gracePeriod?.contractDate, // MHS2612-MS-54
    oneHouseholdCounterfactual: counterfactual?.surchargeType === "none" ? counterfactual : undefined,
  });
}
