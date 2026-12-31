/**
 * 1세대1주택 판정 — **비과세 요건 순차 검토** echo (2026-09-29)
 *
 * 계획서 `docs/00-pm/one-house-judgment-temp-two-house-review.plan.md` §5-3.
 *
 * 판정 결과 화면이 결론(배지)만 보여 주고 **어느 요건에서 떨어졌는지**는 보여 주지 않았다.
 * 이 모듈은 법정 검토 순서대로 요건 행을 만든다.
 *
 * ## 🔑 판정을 다시 하지 않는다
 *
 * 각 행의 `status`는 `checkExemptionCore`가 쓰는 **정본 술어의 반환값을 옮긴 것**이다
 * (`evaluateTemporaryTwoHouseTiming` · `describeOneHouseHoldingRequirement` ·
 * `describeOneHouseResidenceRequirement` · `resolveHighValueHouseThreshold`). 요건을 여기서
 * 다시 쓰면 「과세」 배지 아래에 「전 요건 충족」이 그려지는 dual truth가 된다 —
 * 행렬 드리프트 가드(`one-house-requirement-review.anchor.test.ts`)가 동치를 고정한다.
 *
 * ## 🔑 싣는 경우는 세 가지뿐이다
 *
 *   `155-1-temporary-two-house` — §155① 일시적 2주택(E-3)으로 판정된 경우
 *   `154-1-one-house`           — 1주택 단독 양도(E-4·E-1·E-2)로 판정된 경우
 *   `155-4-5-merge`             — §155④⑤ 합가(E-3.5)로 판정됐거나, 합가를 선언했는데 성립하지 않은
 *                                 경우(2026-09-29 — `docs/00-pm/one-house-judgment-merge-house-link.plan.md`)
 *
 * 다른 특례(상속·농어촌·대체주택 등)로 결론이 났거나 §89② 배제면 싣지 않는다. 그 요건은
 * 이 행들과 다르고, 「적용된 특례」·「선언했으나 적용되지 않은 특례」 카드가 따로 말한다.
 */
import { sellingAcquiredOnForMerge } from "./merge-composition";
import { doneeHouseholdBlocksDeeming } from "./donee-household";
import { NEW_HOUSE_ORIGIN_LABEL, temporaryTwoHouseOrderReason } from "./new-house-origin";
import { deadlineEndFrom, deadlineEndNote, isAfterPeriod, isOnOrBeforeDay, isWithinDeadline } from "../civil-period";
import { resolveMergeExemptionYears } from "../data/merge-exemption-era";
import {
  isOneYearHoldRequiredForTemporaryTwoHouse,
  TT_3Y_AND_ONE_YEAR_HOLD_TRANSFER_START,
} from "../data/temporary-two-house-deadline-era";
import { TRANSFER } from "../legal-codes";
import type { OneHouseSpecialRulesData } from "../schemas/rate-table.schema";
import type { Article89Clause2Result } from "../transfer-tax-89-2-exclusion";
import {
  PARENTAL_CARE_AGE_CONFIRM_NOTICE,
  parentalCareAgeUnmetReason,
  parentalCareAgeVerdict,
} from "./parental-care-age";
import {
  describeOneHouseHoldingRequirement,
  describeOneHouseResidenceRequirement,
  DISPOSAL_DELAY_REASON_LABEL,
  evaluateTemporaryTwoHouseTiming,
  doubleMergeHouseCountHolds,
  doubleMergeOrderOf,
  inheritedBothPoolsExcluded,
  mergeAxisHouses,
  mergeDeemingHouseCountHolds,
  qualifiesLongTermMortgageResidenceExemption,
  resolveTwoHouseMergeAxis,
  specialHouseTemporaryTwoHouseOverlapCountHolds,
  type OneHouseResidenceBasis,
} from "../transfer-tax-exemption-requirements";
import { twoHouseSpecialCountHolds } from "../transfer-tax-exemption-holding";
import { meetsTemporaryTwoHouseHoldingOnDeadline } from "./pending";
import { residenceAtDeadlineNote, residenceAtDeadlineUnconfirmed } from "./deadline-holding";
import { baseRequirementPhrase } from "./base-requirement-phrase";
import {
  formatHighValueThresholdLabel,
  resolveHighValueHouseThreshold,
  resolveHighValuePriceCheck,
} from "./threshold";
import {
  MARRIAGE_BOTH_SIDES_MULTI_HOUSE_BASIS,
  marriageRentalSidesOf,
  resolveDoubleMergeComposition,
  resolveMergeComposition,
} from "./merge-composition";
import type {
  OneHouseAppliedException,
  OneHouseJudgeInput,
  OneHouseRequirementCheck,
  OneHouseRequirementReview,
  OneHouseRequirementStatus,
} from "./types";

type OneHouseRule = OneHouseSpecialRulesData["one_house_exemption"];

/** §155④⑤ 합가로 결론이 났음을 뜻하는 적용 특례 id(중첩이면 §155①과 함께 붙는다). */
const MERGE_EXCEPTION_IDS = ["155-5-marriage-merge", "155-4-parental-care-merge"];

/** 1주택 경로(E-1·E-2)가 비과세일 때 붙일 수 있는 적용 특례 — 요건을 **완화**한 것만이다. */
const ONE_HOUSE_RELAXATION_PREFIXES = ["154-1-proviso:", "155-2-1-", "155-3-1-"];

function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** 이중 합가 구성 행 라벨 — 계산기 고지(`requirement-review-notice.ts`)가 머리말을 고를 때도 본다. */
export const DOUBLE_MERGE_COMPOSITION_LABEL = "혼인·동거봉양 두 합가를 거쳐 합가 전 각자 1주택을 보유하다가 1세대 3주택이 됨(이중 합가)";

/**
 * 기한 행의 「이 날까지 양도하면 충족」 안내 — 판정 메뉴(양도 예정)용이다. 계산기 고지는 이 문장을 뺀다
 * (`REACHABLE_DEADLINE_NOTE_PATTERN` — 계산기에는 판정 기준일이 없어 이미 지난 기한을 제안하게 된다).
 */
function reachableDeadlineNote(deadline: Date): string {
  return `${fmt(deadline)}까지 양도하면 이 요건을 충족합니다.`;
}
// D-05 — 뒤에 붙는 말일 현재 거주 조건(`residenceAtDeadlineNote`)도 같은 날짜를 가리키므로 함께 걷어 낸다.
export const REACHABLE_DEADLINE_NOTE_PATTERN =
  /\s*\d{4}-\d{2}-\d{2}까지 양도하면 이 요건을 충족합니다\.(?: 이 날짜에 양도할 때 [^]*?\(확인 필요\)\.)?/;

/**
 * 「이 날까지 양도」 기한이 **판정 기준일에 아직 이룰 수 있는가** — 기한 당일까지 양도할 수 있다.
 * pending 필터(`checkExemption`)와 요건 행 안내가 **같은 술어**를 쓴다.
 */
export function isDeadlineStillReachable(deadline: Date, judgmentBaseDate: Date): boolean {
  return isOnOrBeforeDay(judgmentBaseDate, deadline);
}

export function buildRequirementReview(
  input: OneHouseJudgeInput,
  oneHouseRules: OneHouseSpecialRulesData,
  verdict: { isExempt: boolean; isPartialExempt: boolean; appliedExceptions: OneHouseAppliedException[] },
  article89Clause2: Article89Clause2Result,
  judgmentBaseDate?: Date,
): OneHouseRequirementReview | undefined {
  // 판정 본체의 선행 게이트 — 판정 대상이 아닌 자산에는 요건 검토가 없다.
  if (input.isUnregistered || input.oneHouseUnitRole === "appurtenant_land") return undefined;
  if (!input.isOneHousehold || input.propertyType !== "housing") return undefined;
  // §89② 배제는 본체 판정과 무관하게 결론을 뒤집는다 — 행이 전부 충족이어도 과세라 싣지 않는다.
  if (article89Clause2.status === "excluded") return undefined;

  const settled = verdict.isExempt || verdict.isPartialExempt;
  const ids = verdict.appliedExceptions.map((e) => e.id);
  const rule = oneHouseRules.one_house_exemption;
  const twoHouseRule = oneHouseRules.temporary_two_house;
  const mergeDeclared = !!(input.marriageMerge?.marriageDate ?? input.parentalCareMerge?.mergeDate);

  // 합가로 결론이 났으면(중첩 3주택 포함) 그 요건이 근거다 — §155① 행보다 먼저 본다.
  if (settled && ids.some((id) => MERGE_EXCEPTION_IDS.includes(id))) {
    return { scheme: "155-4-5-merge", items: mergeItems(input, rule, twoHouseRule, judgmentBaseDate) };
  }

  // E-3와 같은 주택 수 게이트 — ⑦ 농어촌주택이 겹친 3주택(D3)도 §155① 행으로 검토한다(S07-5).
  //   원시 `=== 2`가 아니라 E-3·pending과 같은 `twoHouseSpecialCountHolds`다 — 상속주택 두 풀 제외(세 특례)면
  //   §155①이 성립하지 않는데 행이 전부 충족으로 나왔다(2026-11-12 리뷰 J-2).
  if (
    (twoHouseSpecialCountHolds(input) || specialHouseTemporaryTwoHouseOverlapCountHolds(input)) &&
    input.temporaryTwoHouse &&
    twoHouseRule
  ) {
    // 다른 §155 특례로 비과세가 됐으면 이 행들은 결론의 근거가 아니다.
    if (settled && !ids.includes("155-1-temporary-two-house")) return undefined;
    return {
      scheme: "155-1-temporary-two-house",
      items: temporaryTwoHouseItems(input, rule, twoHouseRule, judgmentBaseDate),
    };
  }

  // 합가를 선언했는데 결론이 나지 않았다 — 어느 요건에서 떨어졌는지 보여 준다.
  //   (§155①도 함께 성립 가능한 2주택은 위 분기가 먼저 잡는다 — 그쪽이 법이 가리키는 다음 경로다.)
  //   명부 없는 화면의 2주택 + 두 합가일은 축을 고르지 않는다(D-83) — 검토표 대신 확인 필요 고지(`NO_ROSTER_TWO_MERGE_DATES_NOTICE`)가 말한다.
  const axisResolvable = input.householdHousingCount === 3 || resolveTwoHouseMergeAxis(input) !== undefined;
  //   부담부증여 수증자가 같은 세대(또는 모름)면 합가 요건이 원인이 아니다 — 결과 고지(`doneeHouseholdNotices`)가 말한다.
  if (!settled && mergeDeclared && !doneeHouseholdBlocksDeeming(input.doneeHousehold) && axisResolvable && (input.householdHousingCount === 2 || input.householdHousingCount === 3)) {
    return { scheme: "155-4-5-merge", items: mergeItems(input, rule, twoHouseRule, judgmentBaseDate) };
  }

  if (input.householdHousingCount === 1) {
    if (settled && !ids.every((id) => ONE_HOUSE_RELAXATION_PREFIXES.some((p) => id.startsWith(p)))) {
      return undefined;
    }
    return { scheme: "154-1-one-house", items: oneHouseItems(input, rule) };
  }

  return undefined;
}

/** §155① — ① 1년 → ② 처분기한 → (②′ 전입) → ③ 보유 → ④ 거주 → 고가. */
function temporaryTwoHouseItems(
  input: OneHouseJudgeInput,
  rule: OneHouseRule,
  twoHouseRule: NonNullable<OneHouseSpecialRulesData["temporary_two_house"]>,
  judgmentBaseDate: Date | undefined,
): OneHouseRequirementCheck[] {
  const tth = input.temporaryTwoHouse!;
  const { provisoRelaxesHolding, oneYearWaived, timing, era, origin } = evaluateTemporaryTwoHouseTiming(input, twoHouseRule);
  const basis155 = `${TRANSFER.TEMPORARY_TWO_HOUSE}①`;
  const items: OneHouseRequirementCheck[] = [];

  // 신규 주택이 권리(분양권·조합원입주권)로 취득한 주택이면 취득 경위가 첫 관문이다(결정 #43). 일반 취득·경위 미수집은 행을 싣지 않는다.
  const originKind = tth.newHouseOrigin?.kind;
  if (originKind && originKind !== "general" && originKind !== "not_collected") {
    items.push({
      id: "new-house-origin",
      label: "신규주택의 취득 경위가 일시적 2주택 요건에 맞음",
      status: origin.blocked ? "unmet" : "met",
      facts: [
        { label: "경위", value: originKind === "unknown" ? "모름·미입력" : NEW_HOUSE_ORIGIN_LABEL[originKind] },
        ...(tth.newHouseOrigin?.rightAcquisitionDate
          ? [{ label: "권리 취득일(기존주택 연장은 기존주택 취득일)", value: fmt(tth.newHouseOrigin.rightAcquisitionDate) }]
          : []),
        { label: "종전주택 취득일", value: fmt(tth.previousAcquisitionDate) },
      ],
      ...(origin.blocked || origin.confirmNotes.length > 0
        ? { note: [...origin.reasons, ...origin.unconfirmed, ...origin.confirmNotes].join(" ") }
        : {}),
      legalBasis: basis155,
    });
  }

  // ① 「종전의 주택을 취득한 날부터 1년 이상이 지난 후 신규 주택을 취득」
  const oneYearNatural = isAfterPeriod(tth.previousAcquisitionDate, 1, tth.newAcquisitionDate);
  // 선후가 맞지 않으면 1년 요건 면제·연혁과 무관하게 불성립이다(`timing.acquiredInOrder` — D-1). 두 갈래 모두 같은 사유를 단다.
  const orderNote = timing.acquiredInOrder ? undefined : temporaryTwoHouseOrderReason(tth.previousAcquisitionDate, tth.newAcquisitionDate);
  if (orderNote && !isOneYearHoldRequiredForTemporaryTwoHouse(input.transferDate)) {
    items.push({
      id: "one-year",
      label: "종전주택을 먼저 취득한 뒤 신규주택 취득",
      status: "unmet",
      facts: [
        { label: "종전주택 취득일", value: fmt(tth.previousAcquisitionDate) },
        { label: "신규주택 취득일", value: fmt(tth.newAcquisitionDate) },
      ],
      note: orderNote,
      legalBasis: basis155,
    });
  } else if (!isOneYearHoldRequiredForTemporaryTwoHouse(input.transferDate)) {
    /**
     * 2012.6.29. 전 양도분 §155①에는 이 요건이 없다(대통령령 제23887호가 도입 — 2012.2.2. 시행본 원문 확인).
     * `timing.oneYearMet`가 참인 것은 그 때문이지 §155⑯ 지방이전·§154① 단서 면제가 아니다 — 사유를 가리지 않고
     * 「요건 없음」으로 싣는다(종전에는 ⑯ 지방이전 면제로 표시했다).
     */
    items.push({
      id: "one-year",
      label: "종전주택 취득일부터 1년 이상 지난 뒤 신규주택 취득",
      status: "not_required",
      facts: [
        { label: "종전주택 취득일", value: fmt(tth.previousAcquisitionDate) },
        { label: "신규주택 취득일", value: fmt(tth.newAcquisitionDate) },
      ],
      note: `${fmt(TT_3Y_AND_ONE_YEAR_HOLD_TRANSFER_START)} 전 양도분에는 이 요건이 없었습니다(대통령령 제23887호로 도입).`,
      legalBasis: basis155,
    });
  } else {
    items.push({
      id: "one-year",
      label: "종전주택 취득일부터 1년 이상 지난 뒤 신규주택 취득",
      status: oneYearNatural ? "met" : timing.oneYearMet ? "waived" : "unmet",
      facts: [
        { label: "종전주택 취득일", value: fmt(tth.previousAcquisitionDate) },
        { label: "1년 경과일", value: fmt(timing.oneYearThreshold) },
        { label: "신규주택 취득일", value: fmt(tth.newAcquisitionDate) },
      ],
      ...(orderNote
        ? { note: orderNote }
        : !oneYearNatural && timing.oneYearMet
        ? {
            note: oneYearWaived
              ? "§154① 단서 사유에 해당해 1년 요건을 적용하지 않습니다."
              : "§155⑯ 법인·공공기관 지방이전에 해당해 1년 요건을 적용하지 않습니다.",
          }
        : {}),
      legalBasis: oneYearNatural || oneYearWaived || !timing.oneYearMet ? basis155 : `${TRANSFER.TEMPORARY_TWO_HOUSE}⑯`,
    });
  }

  // ② 「신규 주택을 취득한 날부터 3년 이내에 종전의 주택을 양도」(⑱ 사유 포함)
  const withinDeadline = isOnOrBeforeDay(input.transferDate, timing.deadline);
  const deadlineStatus: OneHouseRequirementStatus = timing.threeYearMet
    ? withinDeadline
      ? "met"
      : "waived"
    : "unmet";
  const deadlineNotes: string[] = [];
  if (deadlineStatus === "waived" && tth.disposalDelayReason) {
    deadlineNotes.push(
      `§155⑱ 사유(${DISPOSAL_DELAY_REASON_LABEL[tth.disposalDelayReason]})에 해당해 기한 요건을 충족한 것으로 봅니다.`,
    );
  }
  if (deadlineStatus === "unmet") {
    deadlineNotes.push(
      judgmentBaseDate && !isDeadlineStillReachable(timing.deadline, judgmentBaseDate)
        ? `처분기한이 판정 기준일(${fmt(judgmentBaseDate)}) 전에 지나 양도일을 조정해도 충족할 수 없습니다.`
        : // 양도일 현재는 §154① 보유·거주를 채우지만 기한 말일에는 못 채우면 「이 날까지 양도하면」은 이룰 수 없는 약속이다(리뷰 J-4 —
          //   `pending`의 `155-1-disposal-deadline`과 같은 술어 · ⑦3호·⑧ 축의 `deadlineHoldingUnmetReason`과 같은 문장 구조).
          //   양도일 현재도 못 채웠으면 보유·거주 행이 이미 미충족을 말한다 — 여기서 겹쳐 말하지 않는다.
          meetsTemporaryTwoHouseHoldingOnDeadline(input, rule, provisoRelaxesHolding, input.transferDate) &&
          !meetsTemporaryTwoHouseHoldingOnDeadline(input, rule, provisoRelaxesHolding, timing.deadline)
          ? `처분기한(${fmt(timing.deadline)})에 양도했더라도 그 날에는 종전주택이 ${baseRequirementPhrase({ ...input, transferDate: timing.deadline }, rule)} ` +
            "요건을 충족하지 못해, 기한 안에 양도하는 것으로는 이 특례가 성립하지 않습니다."
          : reachableDeadlineNote(timing.deadline) +
            // D-05 — 말일 현재 거주가 하한으로 확인되지 않으면 pending과 같은 조건을 붙인다.
            (residenceAtDeadlineUnconfirmed(input, rule, timing.deadline) ? ` ${residenceAtDeadlineNote(input, rule, timing.deadline)}` : ""),
    );
  }
  if (timing.deadlineNote) deadlineNotes.push(timing.deadlineNote);
  items.push({
    id: "disposal-deadline",
    label: era.deadlineDate
      ? "신규주택 취득일부터 기존 임차인의 임대차계약 종료일까지(최대 2년) 종전주택 양도"
      : `신규주택 취득일부터 ${era.years}년 이내 종전주택 양도`,
    status: deadlineStatus,
    facts: [
      { label: "신규주택 취득일", value: fmt(tth.newAcquisitionDate) },
      { label: "처분기한", value: fmt(timing.deadline) },
      { label: "양도(예정)일", value: fmt(input.transferDate) },
    ],
    ...(deadlineNotes.length > 0 ? { note: deadlineNotes.join(" ") } : {}),
    legalBasis: deadlineStatus === "waived" ? `${TRANSFER.TEMPORARY_TWO_HOUSE}⑱` : basis155,
  });

  // ②′ 2019-12-17 체제 — 1년 내 세대 전원 이사·전입신고(연혁 leaf가 해당할 때만 값이 있다)
  if (timing.moveInMet !== undefined) {
    items.push({
      id: "move-in",
      label: "신규주택 취득일부터 1년 이내 세대 전원 이사·전입신고(조정대상지역 신규주택 취득분)",
      status: timing.moveInMet ? "met" : "unmet",
      facts: [],
      // 전입일 미입력 — 「모름」 불성립 + 확인 필요(#30). 합가 전 구성 「모름」 행과 같은 방식이다.
      ...(era.moveInRequirementPending
        ? {
            note:
              "세대 전원 전입일이 입력되지 않아 충족하지 않은 것으로 판정했습니다 — 확인 필요: 신규주택 취득일부터 1년 이내에 " +
              "세대 전원이 이사·전입신고를 마쳤다면 전입일을 입력하세요.",
          }
        : {}),
      legalBasis: basis155,
    });
  }

  // ③ 종전주택 보유 — §155①이 「제154조제1항을 적용」하므로 그대로 요구된다.
  //    E-3의 보유 게이트는 `meetsTemporaryTwoHousePrevHolding`(화이트리스트 단서만 면제)다.
  const holding = describeOneHouseHoldingRequirement(input, rule);
  items.push(
    holdingItem(
      holding,
      rule,
      holding.met ? "met" : provisoRelaxesHolding ? "waived" : "unmet",
      "종전주택",
    ),
  );

  // ④ 종전주택 거주 — E-3는 §155의2 면제 인자를 넘기지 않는다(1주택 경로 한정).
  items.push(residenceItem(describeOneHouseResidenceRequirement(input, rule), false, "종전주택"));

  items.push(highValueItem(input));
  return items;
}

/**
 * §155④⑤ 합가 — ① 합가 전 구성 → ② 양도 주택 합가 전 취득 → ③ 먼저 양도 → ④ N년 이내 → 보유 → 거주 → 고가.
 *
 * 각 행은 `matchMergeApartFromWindow`·`matchMergeWindow`(requirements.ts)의 탈락 지점과 1:1이다.
 * 합가 의제가 성립하면 E-3.5가 `meetsOneHouseHoldingResidence`(§155의2 면제 없이)로 보유·거주를 본다.
 */
function mergeItems(
  input: OneHouseJudgeInput,
  rule: OneHouseRule,
  twoHouseRule: OneHouseSpecialRulesData["temporary_two_house"],
  judgmentBaseDate: Date | undefined,
): OneHouseRequirementCheck[] {
  /**
   * 🔑 검토표는 **정본이 고른 합가**를 그대로 읽는다(X4-3 · S04-3). 합가일이 둘 다 있으면 혼인만 보지 않는다:
   *   - 이중 합가 3주택(D4 — §155①과 겹친 3주택이 아닐 때): 먼저 합친 날·그 합가의 연수(`doubleMergeOrderOf` ·
   *     `resolveDoubleMergeComposition` — `resolveDoubleMergeDeeming`과 같은 조각).
   *   - 그 밖(2주택): `resolveTwoHouseMergeAxis`가 명부 소유 쪽으로 고른 합가.
   */
  const count = input.householdHousingCount;
  const countHoldsSingle = mergeDeemingHouseCountHolds(input, twoHouseRule);
  const doubleOrder = count === 3 && !countHoldsSingle ? doubleMergeOrderOf(input) : undefined;
  const axis = doubleOrder ? undefined : resolveTwoHouseMergeAxis(input)!;
  const isMarriage = doubleOrder ? doubleOrder.first === "marriage" : axis!.kind === "marriage";
  const mergeDate = doubleOrder?.firstDate ?? axis!.mergeDate;
  const event = isMarriage ? "혼인" : "합가";
  const basis = isMarriage ? TRANSFER.MARRIAGE_MERGE_EXEMPT : TRANSFER.PARENTAL_CARE_MERGE_EXEMPT;
  const items: OneHouseRequirementCheck[] = [];

  // ① 「1주택을 보유하는 자가 1주택을 보유하는 자와 … 합침으로써 1세대가 2주택」(이중 합가는 3주택)
  const countHolds = doubleOrder ? doubleMergeHouseCountHolds(input) : countHoldsSingle;
  const composition = doubleOrder
    ? resolveDoubleMergeComposition({
        householdHousingCount: count,
        houses: input.houses,
        sellingHouseId: input.sellingHouseId,
        firstMergeDate: doubleOrder.firstDate,
        secondMergeDate: doubleOrder.secondDate,
        knownHouseExclusionCount: input.knownHouseExclusionCount,
        knownHouseExclusionHouseIds: input.knownHouseExclusionHouseIds,
        noRosterInputPath: input.noMergeRosterInputPath,
      })
    : resolveMergeComposition({
        householdHousingCount: count,
        houses: mergeAxisHouses(input.houses, axis!),
        sellingHouseId: input.sellingHouseId,
        mergeDate,
        knownHouseExclusionCount: input.knownHouseExclusionCount,
        knownHouseExclusionHouseIds: input.knownHouseExclusionHouseIds,
        noRosterInputPath: input.noMergeRosterInputPath,
        marriageRentals: marriageRentalSidesOf(input, isMarriage),
      });
  const compositionUnknownFacts = composition.status === "fails" &&
    (composition.reason === "roster_missing" ||
      composition.reason === "origin_missing" ||
      composition.reason === "rental_origin_missing");
  const compositionFacts =
    composition.status === "fails" && !compositionUnknownFacts
      ? [
          { label: `${event} 전 양도자 쪽`, value: `${composition.sellerSide}채` },
          { label: `${event} 전 상대 쪽`, value: `${composition.counterpartSide}채` },
          { label: `${event} 후 취득`, value: `${composition.afterMergeDates.length}채` },
        ]
      : [];
  items.push({
    id: "merge-composition",
    label: doubleOrder
      ? DOUBLE_MERGE_COMPOSITION_LABEL
      : `${event} 전 각자 1주택을 보유하다가 ${isMarriage ? "혼인으로" : "합가로"} 1세대 2주택이 됨`,
    status: !countHolds || composition.status === "fails" ? "unmet" : composition.status === "holds" ? "met" : "unchecked",
    facts: [{ label: "세대 주택 수", value: `${count}채` }, ...compositionFacts],
    ...(!countHolds
      ? {
          note:
            count === 3
              ? "3주택은 일시적 2주택 특례(§155①)와 겹친 경우에만 인정됩니다 — 그 기간 요건을 충족하지 않습니다."
              : count === 2 && inheritedBothPoolsExcluded(input)
                ? "상속주택 2채(단독상속 §155② · 공동상속 소수지분 §155③)를 주택 수에서 뺀 뒤에도 2주택입니다 — 세 특례가 겹친 경우를 인정한 해석이 확인되지 않아 적용하지 않습니다(확인 필요)."
                : `합가 특례는 2주택(일시적 2주택과 겹친 경우 3주택)까지만 적용됩니다.`,
        }
      : composition.status === "fails"
        ? {
            note:
              composition.reason === "acquired_after_merge"
                ? `다른 주택을 ${event}일 이후에 취득했습니다 — ${isMarriage ? "혼인으로" : "합가로"} 2주택이 된 것이 아닙니다.`
                : composition.reason === "seller_side_only"
                  ? `${event} 전 양도자 쪽이 이미 ${composition.sellerSide}주택이었고 상대 쪽은 무주택이었습니다.`
                  // roster_missing·origin_missing — 「모름」 불성립 + 확인 필요(계획서 §3-1).
                  : composition.reason === "roster_missing"
                    ? `보유 주택 목록에 세대 보유 주택을 모두 입력하지 않아 불성립으로 판정했습니다 — 확인 필요: 명부에 모두 입력하면 이 요건까지 판정합니다.`
                    : composition.reason === "origin_missing"
                      ? `보유 주택 목록에서 ${event} 전 보유자를 고르지 않아 불성립으로 판정했습니다 — 확인 필요: 보유 주택 목록에서 각 주택의 ${event} 전 보유자를 고르면 이 요건까지 판정합니다.`
                      : composition.reason === "both_sides_multi_house"
                        ? `장기임대주택까지 세면 ${event} 전 양도자 쪽 ${composition.sellerSide}주택 · 배우자 쪽 ${composition.counterpartSide}주택 — 각각 2주택 이상인 사람끼리의 혼인은 혼인합가 특례 대상이 아닙니다(${MARRIAGE_BOTH_SIDES_MULTI_HOUSE_BASIS}).`
                        : composition.reason === "rental_origin_missing"
                          ? `장기임대주택의 ${event} 전 보유자를 고르지 않아 불성립으로 판정했습니다 — 확인 필요: ${composition.confirmNotice}`
                      : `${event} 전 보유 구성이 「각자 1주택」(일시적 2주택과 겹친 경우 한쪽 2주택)에 맞지 않습니다.`,
          }
        : composition.status === "unknown"
          ? {
              note:
                composition.reason === "no_roster_input_path"
                  ? "이 화면은 세대 보유 주택 명부 입력이 없어 합가 전 구성을 판정하지 않습니다."
                  : "제외된 주택이 있어 명부 행만으로는 이 요건을 특정할 수 없습니다.",
            }
          : {}),
    legalBasis: basis,
  });

  // ② 양도 주택이 합가 전(당일 포함) 보유분
  items.push({
    id: "merge-selling-before",
    label: `양도 주택을 ${event}일 이전(당일 포함)에 취득`,
    status: sellingAcquiredOnForMerge(input).getTime() <= mergeDate.getTime() ? "met" : "unmet",
    facts: [
      { label: "양도 주택 취득일", value: fmt(sellingAcquiredOnForMerge(input)) },
      { label: `${event}일`, value: fmt(mergeDate) },
    ],
    legalBasis: basis,
  });

  // ③ 「먼저 양도하는 주택」 — 사용자 선언
  items.push({
    id: "merge-first-transfer",
    label: `${event} 후 세대에서 먼저 양도하는 주택`,
    status: input.isFirstTransferredInMerge === true ? "met" : "unmet",
    facts: [],
    legalBasis: basis,
  });

  // ③′ 동거봉양 — 「60세 이상의 직계존속을 동거봉양하기 위하여」(합가일 현재 만 나이 · 결정 #9). 혼인 합가에는 이 요건이 없다.
  if (doubleOrder || !isMarriage) {
    const ageVerdict = parentalCareAgeVerdict(input.parentalCareMerge?.parentAge, "155_4", input.transferDate);
    items.push({
      id: "merge-parent-age",
      label: "합가일 현재 직계존속(배우자의 직계존속 포함) 중 만 60세 이상 또는 요양급여 받는 60세 미만",
      status: ageVerdict === "met" ? "met" : "unmet", // 모름도 불성립으로 판정했다(note가 확인 필요를 말한다)
      facts: [
        {
          label: "직계존속 연령",
          value:
            input.parentalCareMerge?.parentAge === "over_60"
              ? "합가일 현재 만 60세 이상"
              : input.parentalCareMerge?.parentAge === "care_benefit"
                ? "요양급여 받는 60세 미만"
                : input.parentalCareMerge?.parentAge === "none"
                  ? "해당 없음"
                  : "선택하지 않음",
        },
      ],
      ...(ageVerdict === "unknown"
        ? { note: `불성립으로 판정했습니다 — 확인 필요: ${PARENTAL_CARE_AGE_CONFIRM_NOTICE}` }
        : ageVerdict === "unmet"
          ? { note: parentalCareAgeUnmetReason(input.parentalCareMerge?.parentAge) } // MHS2612-MS-11
          : {}),
      legalBasis: TRANSFER.PARENTAL_CARE_MERGE_EXEMPT,
    });
  }

  // ④ 「합친 날(혼인한 날)부터 N년 이내」 — N은 양도일 연혁(OH-29)
  const years = resolveMergeExemptionYears(isMarriage ? "marriage" : "parental_care", input.transferDate);
  const deadlineInfo = deadlineEndFrom(mergeDate, years);
  const deadline = deadlineInfo.end;
  // 기한 말일이 토요일·공휴일이라 늘었거나 공휴일 표가 덮지 못하는 해면 §155① 기한 줄과 같은 한 줄 단서를 단다(#32 — 이 줄만 없었다).
  const deadlineNote = deadlineEndNote(deadlineInfo);
  // 이중 합가는 **나중에 합친 날** 이후의 양도여야 3주택이 된 뒤의 양도다(`matchDoubleMergeApartFromWindow`).
  const afterMergeDate = doubleOrder?.secondDate ?? mergeDate;
  const afterMerge = input.transferDate.getTime() >= afterMergeDate.getTime();
  const within = afterMerge && isWithinDeadline(mergeDate, years, input.transferDate);
  const windowNote = [
    !afterMerge
      ? doubleOrder
        ? `나중에 합친 날(${fmt(afterMergeDate)}) 전의 양도입니다 — 두 합가로 3주택이 되기 전입니다.`
        : `${event}일 전의 양도입니다 — ${isMarriage ? "혼인으로" : "합가로"} 2주택이 되기 전입니다.`
      : !within
        ? judgmentBaseDate && !isDeadlineStillReachable(deadline, judgmentBaseDate)
          ? `기한이 판정 기준일(${fmt(judgmentBaseDate)}) 전에 지나 양도일을 조정해도 충족할 수 없습니다.`
          : reachableDeadlineNote(deadline)
        : undefined,
    deadlineNote,
  ]
    .filter(Boolean)
    .join(" ");
  items.push({
    id: "merge-window",
    label: `${event}일부터 ${years}년 이내 양도`,
    status: within ? "met" : "unmet",
    facts: [
      { label: `${event}일`, value: fmt(mergeDate) },
      { label: "기한", value: fmt(deadline) },
      { label: "양도(예정)일", value: fmt(input.transferDate) },
    ],
    ...(windowNote ? { note: windowNote } : {}),
    legalBasis: basis,
  });

  const holding = describeOneHouseHoldingRequirement(input, rule);
  items.push(holdingItem(holding, rule, holding.met ? "met" : holding.provisoWaives ? "waived" : "unmet", "양도주택"));
  items.push(residenceItem(describeOneHouseResidenceRequirement(input, rule), false, "양도주택"));
  items.push(highValueItem(input));
  return items;
}

/** 1주택 단독 — 1세대 1주택 → 보유 → 거주 → 고가. */
function oneHouseItems(input: OneHouseJudgeInput, rule: OneHouseRule): OneHouseRequirementCheck[] {
  const holding = describeOneHouseHoldingRequirement(input, rule);
  return [
    {
      id: "one-house",
      label: "1세대가 양도일 현재 국내에 1주택 보유",
      status: "met",
      facts: [{ label: "판정에 세는 주택", value: "1채" }],
      legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
    },
    holdingItem(holding, rule, holding.met ? "met" : holding.provisoWaives ? "waived" : "unmet", ""),
    // E-4는 §155의2① 장기저당담보주택 거주기간 면제를 여기서 주입한다.
    residenceItem(
      describeOneHouseResidenceRequirement(input, rule),
      qualifiesLongTermMortgageResidenceExemption(input),
      "",
    ),
    highValueItem(input),
  ];
}

function holdingItem(
  holding: ReturnType<typeof describeOneHouseHoldingRequirement>,
  rule: OneHouseRule,
  status: OneHouseRequirementStatus,
  subject: string,
): OneHouseRequirementCheck {
  return {
    id: "holding",
    label: `${subject ? `${subject} ` : ""}보유기간 ${holding.requiredYears}년 이상`,
    status,
    facts: [
      holding.selfRebuildFrom
        ? { label: "헐기 전 주택 취득일", value: fmt(holding.selfRebuildFrom) }
        : { label: "보유 기산일", value: fmt(holding.startDate) },
      { label: holding.selfRebuildFrom ? "보유기간(공사기간 제외)" : "보유기간", value: `${holding.years}년 ${holding.months}개월` },
    ],
    ...(status === "waived" ? { note: "§154① 단서 사유에 해당해 보유기간 요건을 적용하지 않습니다." } : {}),
    ...(holding.restartUnanswered && status === "unmet"
      ? {
          note:
            "§154⑤ 단서(2021.1.1.~2022.5.9. 양도) 처분 이력이 입력되지 않아 재기산된 것으로 보고 충족하지 않은 것으로 판정했습니다 — " +
            "다른 주택을 처분한 적이 없다면 「없음」을 선택하세요(확인 필요).",
        }
      : {}),
    legalBasis: TRANSFER.ONE_HOUSE_REQUIREMENT,
  };
}

const RESIDENCE_STATUS: Record<OneHouseResidenceBasis, OneHouseRequirementStatus> = {
  proviso: "waived",
  win_win_rental: "waived",
  not_regulated: "not_required",
  pre_policy: "not_required",
  right_conversion_not_regulated: "not_required",
  not_capital_newtown: "not_required",
  met: "met",
  unmet: "unmet",
};

const RESIDENCE_NOTE: Partial<Record<OneHouseResidenceBasis, string>> = {
  proviso: "§154① 단서 사유에 해당해 거주요건을 적용하지 않습니다.",
  win_win_rental: "상생임대주택(§155의3)으로 거주기간의 제한을 받지 않습니다.",
  not_regulated: "취득 당시 조정대상지역이 아니어서 거주요건이 없습니다.",
  pre_policy: "조정대상지역 거주요건 도입(2017.8.3.) 전에 취득해 거주요건이 적용되지 않습니다.",
  right_conversion_not_regulated:
    "토지만 출자한 입주권이 전환된 날(관리처분계획 인가일) 조정대상지역이 아니어서 사용승인일에 조정대상지역이어도 거주요건이 적용되지 않습니다(서면-2022-법규재산-4321 · 서면-2021-부동산-0965).",
  not_capital_newtown:
    "2011.6.2. 이전 양도분의 거주요건은 서울·과천·5개 신도시(분당·일산·평촌·산본·중동) 주택에만 있었습니다 — 그 밖의 지역이라 거주요건이 없습니다.",
};

const CAPITAL_NEWTOWN_FACT: Record<
  NonNullable<ReturnType<typeof describeOneHouseResidenceRequirement>["capitalNewTown"]>,
  string
> = {
  in: "서울·과천",
  maybe: "신도시가 있는 시·구 — 신도시 지구 안인지 확인 필요",
  out: "그 밖의 지역",
  unknown: "주소 미입력 — 확인 필요",
};

function residenceItem(
  residence: ReturnType<typeof describeOneHouseResidenceRequirement>,
  longTermMortgageExempt: boolean,
  subject: string,
): OneHouseRequirementCheck {
  // §155의2① — 거주요건만 면제한다. 이미 충족·요건 없음이면 그 사실이 더 정확하다.
  const mortgageWaives = longTermMortgageExempt && residence.basis === "unmet";
  const status = mortgageWaives ? "waived" : RESIDENCE_STATUS[residence.basis];
  const note = mortgageWaives
    ? "장기저당담보주택(§155의2)으로 거주기간의 제한을 받지 않습니다."
    : RESIDENCE_NOTE[residence.basis];
  // M2 — 2011.6.2. 이전 양도분은 조정대상지역이 아니라 서울·과천·5개 신도시 소재가 요건을 정한다.
  const era = residence.capitalNewTown;
  return {
    id: "residence",
    label: era
      ? `${subject ? `${subject} ` : ""}보유기간 중 거주 ${residence.requiredYears}년 이상(서울·과천·5개 신도시 — 2011.6.2. 이전 양도)`
      : `${subject ? `${subject} ` : ""}거주기간 ${residence.requiredYears}년 이상(취득 당시 조정대상지역인 경우)`,
    status,
    facts: [
      era
        ? { label: "소재지", value: CAPITAL_NEWTOWN_FACT[era] }
        : { label: "취득 당시 조정대상지역", value: residence.wasRegulated ? "해당" : "비해당" },
      { label: "거주기간", value: `${residence.residenceMonths}개월` },
    ],
    ...(note ? { note } : {}),
    legalBasis: TRANSFER.ONE_HOUSE_REQUIREMENT,
  };
}

/** 법 §89①3호 각 목 외의 부분 — 기준금액(양도일 연혁) 초과분은 과세. */
function highValueItem(input: OneHouseJudgeInput): OneHouseRequirementCheck {
  const threshold = resolveHighValueHouseThreshold(input.transferDate);
  const price = resolveHighValuePriceCheck(input);
  const label = formatHighValueThresholdLabel(threshold);
  const over = price > threshold;
  return {
    id: "high-value",
    // 🔴 제목은 **판정 결과를 따라간다**. 종전 「양도가액 12억원 이하(고가주택이 아님)」는 요건 문장인데
    //    괄호가 결론형이라, 24억 사례에서 「초과분 과세」 배지 옆에 「고가주택이 아님」이 그려졌다(2026-09-29 제보).
    label: over
      ? `고가주택(양도가액 ${label}원 초과) — ${label}원 초과분 과세`
      : `양도가액 ${label}원 이하 — 고가주택 아님`,
    status: over ? "partial" : "met",
    facts: [
      // D-48 — 판정 가액은 주택 전체(공동명의면 타인 몫 포함 — §156①)라 「양도가액」이 본인 몫으로 읽히지 않게 이름을 붙인다.
      { label: "고가주택 판정 가액(주택 전체)", value: price.toLocaleString("ko-KR") },
      { label: "고가주택 기준금액", value: label },
    ],
    ...(over ? { note: `고가주택이므로 양도차익 중 ${label}원 초과분에 해당하는 부분은 과세됩니다.` } : {}),
    legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
  };
}
