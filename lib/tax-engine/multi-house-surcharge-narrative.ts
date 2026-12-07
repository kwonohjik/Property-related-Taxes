/**
 * 다주택 중과 판정 메뉴 — 판정 단계 · 행별 「이 주택을 양도한다면」 · 민감도 (계획서 §4.3·§4.5 · P3b).
 *
 * 양도 예정 주택(headline)은 계산기와 같은 정밀 판정(`runMultiHouseSurchargeStep`)이다. 그 밖의 주택 행은 **같은 양도일에
 * 그 주택을 대신 양도한다면**을 간이 판정한다(F-6). 간이 판정은 명부 행만으로 알 수 있는 사실만 쓴다 — 양도 행위에 묶인 사실
 * (11호 공고 전 계약·12의2 나·다목·감면 배제 주입)과 그 주택을 팔 때의 §154①·§155 사실은 비운다(모름 = 불성립). 그래서 간이
 * 결과가 중과일 때만 결론을 바꿀 수 있는 사실을 민감도(S1~S3)로 알린다(D6 「필요할 때만 확인 필요」).
 */
import { format } from "./utc-date";
import { determineMultiHouseSurcharge } from "./multi-house-surcharge";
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
import { isWithinSurchargeSuspensionWindow } from "./legal-codes";
import { meetsSurchargeSuspensionHolding } from "./tax-utils";
import { resolveSurchargeHoldingStart } from "./multi-house-surcharge-holding-start";
import { MULTI_HOUSE } from "./legal-codes";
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
  id: "S1" | "S2" | "S3" | "S4" | "S7" | "S8" | "S9";
  message: string;
}

export interface SurchargeRowJudgment {
  houseId: string;
  /** 양도 예정 주택은 정밀(headline), 그 밖의 주택 행은 간이 */
  basis: "headline" | "simplified";
  result: MultiHouseSurchargeResult;
  stage: DecisionStage;
  sensitivity: SurchargeSensitivity[];
  /** 소재지 법정동코드가 없어 조정대상지역을 지정으로 보았다(모름 = 불리) — 「주소 미입력 · 확인 필요」 */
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
): { result: MultiHouseSurchargeResult; input: MultiHouseSurchargeInput; regionCodeMissing: boolean } | undefined {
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
  return { result, input, regionCodeMissing };
}

const S1_MESSAGE =
  "이 주택을 팔 때의 보유·거주 사실(일시적 2주택 등 소득세법 시행령 §155 특례)에 따라 중과가 배제될 수 있습니다 — 양도 예정 주택으로 바꿔 판정하세요";
const S2_MESSAGE =
  "수도권 밖 부득이한 사유 주택(소득세법 시행령 §155⑧ · §167의10①4호)에 해당하면 중과가 배제될 수 있습니다 — 양도 예정 주택으로 바꿔 판정하세요";
/** MHS2612-MS-09 — 구 §167의11①6·7호 합가 전 보유 구성(「모름」이라 중과가 된 행) */
const s7Message = (clause: string) =>
  `합가(혼인·동거봉양) 전 이 주택을 소유하던 사람이 「주택 1채만 갖고 있었다」(합가 전 보유 구성)에 해당하면 중과가 배제될 수 있습니다(${clause}) — 양도 예정 주택으로 바꿔 판정하세요`;
/** MHS2612-MS-36 S4 — Q-1 확정문(문구 변경 금지) */
const S4_MESSAGE = "배우자 소유 주택이라 파는 사람 기준으로 주택 수가 달라집니다 — 이 주택으로 바꿔 판정해 확인하세요";
/** MHS2612-MS-36 V18(사용자 결정 (나)) — 혼인 질문이 숨은 폼에서 숨기기 전 남은 응답으로 배우자 몫을 뺀 행 */
const S9_MESSAGE =
  "양도 주택이 조정대상지역이 아니거나 한시배제 기간(양도 2022.5.10.~2026.5.9.·보유 2년 이상)이라 배우자 보유 여부 질문이 나오지 않았습니다 — 숨기기 전 남은 응답으로 배우자 보유 주택 수를 뺀 판정입니다. 이 주택으로 바꿔 판정해 확인하세요";
const s3Message = (months: number) =>
  `${SURCHARGE_TRANSITION.DEADLINE}까지 매매계약(토지거래허가 대상이면 허가 신청)을 하고 계약일부터 ${months}개월 안에 양도하면 ` +
  `한시 유예(소득세법 시행령 §167의3①12의2 나·다목)로 중과가 배제될 수 있습니다 — 양도 예정 주택으로 바꿔 판정하세요`;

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
 * 간이 판정이 중과일 때만 반사실 재판정으로 결론이 바뀌는 사실을 고른다(저장소 관례 — `spouseHoldingNotices`).
 * S3은 재판정이 아니라 조건이다 — 계약·허가 사실은 그 주택을 팔 때의 사실이라 명부에 없다.
 * S4(MHS2612-MS-36)는 예외다 — 간이 결과가 비중과여도 배우자 관점 반사실로 결론이 갈리면 낸다(Q-1 · 0-11).
 */
export function surchargeRowSensitivity(
  simplified: NonNullable<ReturnType<typeof judgeSurchargeRowSimplified>>,
  parsedRates: ParsedRates,
  opts: { nonResident?: boolean; originalSellingId?: string; answersHidden?: boolean } = {},
): SurchargeSensitivity[] {
  const { result, input } = simplified;
  const rules = parsedRates.houseCountExclusionRules!;
  const out: SurchargeSensitivity[] = [];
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
  // MHS2612-MS-36 S4 — 가드 **앞**(비중과 행 포함). 결론은 바꾸지 않는다(Q-1).
  if (spouseViewDiffers(simplified, parsedRates, opts.originalSellingId)) out.push({ id: "S4", message: S4_MESSAGE });
  if (opts.answersHidden && hiddenAnswerSubtractionDiffers(simplified, parsedRates)) out.push({ id: "S9", message: S9_MESSAGE });
  if (!result.surchargeApplicable) return out;
  const rerunResult = (over: Partial<MultiHouseSurchargeInput>) =>
    determineMultiHouseSurcharge(
      { ...input, ...over },
      rules,
      parsedRates.regulatedAreaHistory ?? null,
      parsedRates.surchargeSpecialRules,
      true,
    );
  const rerun = (over: Partial<MultiHouseSurchargeInput>) => rerunResult(over).surchargeApplicable;
  // MHS2612-MS-43 (Q-4) — 「1세대 아님」이면 §155 의제(15호·13호)가 닫힌 채로 선택한 결론이다 — S1(그 특례로 배제될 수 있음)을 내지 않는다.
  if (input.isOneHousehold && !rerun({ deemedOneHouseBy155: "temporary_two_house", sellingHouseMeetsOneHouseRequirements: true }))
    out.push({ id: "S1", message: S1_MESSAGE });
  if (!rerun({ unavoidableOutsideCapitalHouse: true })) out.push({ id: "S2", message: S2_MESSAGE });
  const row = input.houses.find((h) => h.id === input.sellingHouseId);
  const months = transitionExemptionMonths(row?.regionCode);
  if (format(input.transferDate, "yyyy-MM-dd") > SURCHARGE_TRANSITION.DEADLINE && months !== null)
    out.push({ id: "S3", message: s3Message(months) });
  // MHS2612-MS-09 S7 — 합가 전 보유 구성이 「주택 1채만」이면 구 6·7호로 배제되는 행(가드 뒤 · 중과 행에만). 차감 가드·시기·N년 기한은 엔진이 본다.
  const s7 = rerunResult({ mergedHouseholdFirstHouse: { kind: "house_only" } });
  if (!s7.surchargeApplicable) {
    const t = s7.exclusionReasons.find((e) => e.type === "marriage_merge" || e.type === "parental_care_merge")?.type;
    if (t)
      out.push({
        id: "S7",
        message: s7Message(
          t === "marriage_merge" ? MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD : MULTI_HOUSE.HOUSE_RIGHT_PARENTAL_CARE_MERGE_BASIS_OLD,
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
    oneHouseholdCounterfactual: counterfactual?.surchargeType === "none" ? counterfactual : undefined,
  });
}
