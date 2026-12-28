/**
 * 1세대1주택 판정 — **조건부·기한**(`pending[]`)과 **판정 보류**(`undetermined[]`) 수집 (P4-1).
 *
 * 계획서 `docs/00-pm/one-house-exemption-automation.plan.md` G-3 ·
 * 엔진 설계 `one-house-exemption-automation.engine.design.md` 「6. pending[] 생성」.
 *
 * ## 왜 별도 파일인가
 *
 * `checkExemptionCore`에는 반환 지점이 **22개**고 그중 12개가 과세다. 기한을 각 지점에
 * 끼워 넣으면 그 12곳을 전부 고쳐야 하고, 「어느 요건이 마지막으로 남았는가」는 분기 안에서
 * 알 수 없다(분기를 빠져나간 뒤에야 확정된다). ⇒ 판정이 끝난 뒤 **한 층에서** 모은다.
 *
 * ## 🔑 pending의 계약 — 지키지 않으면 틀린 약속이 된다
 *
 * 「이 날짜까지 ~하면 비과세」는 **기한이 남은 그 요건 하나만 미충족일 때만** 참이다.
 * 보유기간도 못 채운 세대에게 「기한 내 양도하면 비과세」라고 하면 **거짓말**이다.
 * ⇒ 각 축마다 「그 요건을 충족시켰다면 실제로 비과세였는가」를 **같은 술어로** 확인한다.
 *
 * ## 🔑 재계산하지 않는다
 *
 * 날짜는 전부 기존 술어가 이미 만든 값이거나(`judgeTemporaryTwoHouseTiming.deadline`),
 * 기존 정본 기산일에 술어와 같은 기간 함수(`civil-period.ts`·`calculateHoldingPeriod`)를 적용한 것이다
 * (`resolveExemptionHoldingStartDate` 등). 기산일 규칙을 여기서 다시 쓰지 않는다 —
 * 두 벌이 되면 §154⑤ 용도변경·§154⑧3호 상속 통산이 한쪽에만 반영된다.
 */
import { inheritedPresaleRightHouseholdNotices } from "../presale-right-definition-date";
import { addDays, addYears } from "../utc-date";
import { doubleMergeOrderOf, REVERSE_DOUBLE_MERGE_NOTICE } from "./merge-deeming";
import { INHERITED_SPECIAL_OVERLAP_NOTICE, INHERITED_SPECIAL_OVERLAP_UNVERIFIED_ID } from "./overlap-notice";

export { INHERITED_SPECIAL_OVERLAP_UNVERIFIED_ID };
import { resolveOneHouseMinHoldingYears } from "../data/one-house-holding-residence-era";
import { deadlineEndFrom, deadlineFields, isWithinDeadline } from "../civil-period";
import { TRANSFER } from "../legal-codes";
import { calculateHoldingPeriod } from "../tax-utils";
import { resolveMergeExemptionYears, type MergeExemptionKind } from "../data/merge-exemption-era";
import { resolve1562Clause3Years } from "../data/article-156-2-completion-era";
import type { OneHouseSpecialRulesData } from "../schemas/rate-table.schema";
import type { Article89Clause2Result } from "../transfer-tax-89-2-exclusion";
import { designatedDistrictUndeclared, type DistrictDeclarationRelevance } from "./designated-district-undeclared";
import {
  evaluateTemporaryTwoHouseTiming,
  meetsOneHouseHoldingResidence,
  meetsOneHouseResidenceRequirement,
  matchMergeApartFromWindow,
  matchDoubleMergeApartFromWindow,
  mergeDeemingHouseCountHolds,
  qualifiesLongTermMortgageResidenceExemption,
  qualifiesRuralHouseApartFromDeadline,
  qualifiesUnavoidableOutsideCapital,
  resolveExemptionHoldingStartDate,
  RURAL_RETURN_TO_FARM_TRANSFER_YEARS,
  ruralReturnToFarmDeadlineApplies,
  ruralTemporaryTwoHouseOverlapApartFromDeadline,
  specialHouseTemporaryTwoHouseOverlapCountHolds,
  twoHouseSpecialCountHolds,
  UNAVOIDABLE_OUTSIDE_CAPITAL_YEARS,
  unavoidableResolvedDeadlineApplies,
} from "../transfer-tax-exemption-requirements";
import { collectEraUndetermined, type EraNoticeRelevance } from "./era-undetermined";
import {
  formatHighValueThresholdLabel,
  resolveHighValueHouseThreshold,
  resolveHighValuePriceCheck,
} from "./threshold";
import { resolveFinalOneHouseRestart } from "./final-house-restart";
import { meetsHoldingResidenceOnDeadline, withResidenceAtDeadlineNote } from "./deadline-holding";
import type {
  OneHouseAppliedException,
  OneHouseJudgeInput,
  OneHousePendingCondition,
  OneHouseUndetermined,
  OneHouseUnmetException,
} from "./types";

type OneHouseRule = OneHouseSpecialRulesData["one_house_exemption"];

/**
 * §155① 종전주택의 **§154① 보유 2년** 충족 여부 — E-3와 `collectPendingConditions`의 **단일 소스**.
 *
 * 🔴 E-3(`transfer-tax-exemption.ts`)가 쓰던 인라인 2줄을 그대로 옮긴 것이다. 기한 수집기가
 *    같은 판정을 따로 쓰면 §154⑤(용도변경)·§154⑧3호(동일세대 상속 통산) 기산일 보정이
 *    한쪽에만 반영돼 「비과세인데 기한 안내가 안 뜨는」 모순이 난다.
 *
 * ⚠️ `provisoRelaxesHolding`은 `meetsOneHouseHoldingResidence`의 `proviso === "both"`와 **다르다** —
 *    §155① 준용 화이트리스트(`TEMP_TWO_HOUSE_PROVISO_REASONS`)로 좁혀진 값이라 호출부가 주입한다.
 */
export function meetsTemporaryTwoHousePrevHolding(
  input: OneHouseJudgeInput,
  rule: Pick<OneHouseRule, "minHoldingYears">,
  provisoRelaxesHolding: boolean,
): boolean {
  if (provisoRelaxesHolding) return true;
  const prevHolding = calculateHoldingPeriod(
    resolveExemptionHoldingStartDate(input),
    input.transferDate,
  );
  // M2 — 2012-06-29 전 양도분은 보유 3년
  return prevHolding.years >= resolveOneHouseMinHoldingYears(input.transferDate, rule.minHoldingYears);
}

/**
 * §155① 처분기한 **말일에 양도했다면** 종전주택이 §154① 보유·거주를 채우는가 — 위 두 술어(E-3와 같은 게이트)를 양도일만 바꿔 부른다.
 * ⑦3호·⑧ 축의 `meetsHoldingResidenceOnDeadline`(S07-4)과 같은 확인이다 — 기한 안내(`pending`)와 안내하지 않는 사유(`unmet-exceptions.ts`)가 같이 쓴다.
 * (2026-11-12 리뷰 J-4 — 2012-06-29 전 양도분의 보유 3년·⑯ 1년 면제 + 조정 단축 기한에서 기한 말일에는 보유를 못 채웠다.)
 */
export function meetsTemporaryTwoHouseHoldingOnDeadline(
  input: OneHouseJudgeInput,
  rule: OneHouseRule,
  provisoRelaxesHolding: boolean,
  deadlineEnd: Date,
): boolean {
  return (
    meetsTemporaryTwoHousePrevHolding({ ...input, transferDate: deadlineEnd }, rule, provisoRelaxesHolding) &&
    meetsHoldingResidenceOnDeadline(input, rule, deadlineEnd)
  );
}

/**
 * §154① **보유요건만** 미충족인가 — 거주요건은 충족한 상태인가.
 *
 * 🔑 `meetsHolding`을 다시 구현하지 않는다. `meetsOneHouseHoldingResidence`가
 *    `meetsHolding && (면제 || 거주충족)`이므로, **거주가 참이면 그 함수값이 곧 `meetsHolding`**이다.
 *    두 기존 export의 논리곱에서 정확히 역산된다(중복 구현 0).
 */
function holdingIsTheOnlyUnmetRequirement(input: OneHouseJudgeInput, rule: OneHouseRule): boolean {
  const residenceExempt = qualifiesLongTermMortgageResidenceExemption(input);
  const residenceOk = residenceExempt || meetsOneHouseResidenceRequirement(input, rule);
  if (!residenceOk) return false;
  return !meetsOneHouseHoldingResidence(input, rule, residenceExempt);
}

/**
 * §154① 보유요건 충족 예정일 — `calculateHoldingPeriod`(§95④ 초일 산입)로 최소 보유연수가 되는
 * **가장 이른 양도일**. N년은 기산일 응당일의 전날 만료(민법 §160②)라 기본값은 그 전날이고,
 * 응당일이 없는 달(2/29 기산)은 §160③ 월말이 만료일이라 판정 함수로 하루를 보정한다.
 */
function holdingDeadline(input: OneHouseJudgeInput, rule: OneHouseRule): Date {
  const start = resolveExemptionHoldingStartDate(input);
  const years = resolveOneHouseMinHoldingYears(input.transferDate, rule.minHoldingYears);
  const candidate = addDays(addYears(start, years), -1);
  return calculateHoldingPeriod(start, candidate).years >= years
    ? candidate
    : addDays(candidate, 1);
}

/**
 * 조건부·기한 수집 — **과세로 판정된 경우에만** 부른다.
 *
 * @param article89Clause2 §89② 판정. `"excluded"`면 그 축이 유일한 장애물인지 따로 본다.
 * @param coreWouldPass §89②을 **무시했을 때** 본체 판정이 비과세·부분과세였는가.
 *   §89② 배제는 본체 판정보다 먼저 단락하므로, 「그것만 아니었다면」을 알려면 이 값이 필요하다.
 */
export function collectPendingConditions(
  input: OneHouseJudgeInput,
  oneHouseRules: OneHouseSpecialRulesData,
  article89Clause2: Article89Clause2Result,
  coreWouldPass: boolean,
): OneHousePendingCondition[] {
  const { one_house_exemption: rule, temporary_two_house: twoHouseRule } = oneHouseRules;
  const pending: OneHousePendingCondition[] = [];
  /**
   * 기한을 지키면 얻는 결론 — 고가주택이면 **전액 비과세가 아니다**(계획서 Q-3, 2026-09-29).
   * 기준금액은 판정과 같은 단일 소스(양도일 연혁). 종전 문구 「…양도해야 비과세」는 24억 양도에도
   * 전액 비과세를 약속했다.
   */
  const threshold = resolveHighValueHouseThreshold(input.transferDate);
  const exempt =
    resolveHighValuePriceCheck(input) > threshold
      ? `부분 비과세(양도가액 중 ${formatHighValueThresholdLabel(threshold)}원 초과분은 과세)`
      : "비과세";

  /**
   * 🔴 판정 본체(`checkExemptionCore`)의 **선행 게이트 3개를 그대로 복제**한다 — 하나라도 빠지면
   *    판정 대상이 아닌 자산에 기한 안내가 붙는다.
   *
   * 실측(P4-1 뮤테이션 M13이 드러냈다): 이 게이트가 없을 때
   * `isOneHousehold: false`(1세대 비해당 **선언**)와 `propertyType: "land"`에도
   * 「§155① 종전주택 처분기한」이 떴다. 둘 다 본체는 `:188`에서 즉시 과세로 반환하는 자리다.
   *
   * ⚠️ 부수토지 카드(`oneHouseUnitRole === "appurtenant_land"`)도 제외한다 — 그 카드의 판정은
   *    **짝 주택을 따르는** 것이라 이 카드 자체의 기한이라는 개념이 없다.
   */
  if (input.isUnregistered) return pending; // §91① — 기한으로 치유되지 않는다
  if (input.oneHouseUnitRole === "appurtenant_land") return pending;
  if (!input.isOneHousehold || input.propertyType !== "housing") return pending;

  /**
   * §89② 축 — 「주택 + 권리」 세대가 **권리 취득일부터 3년**을 넘겨 배제된 경우.
   *
   * 그 3년이 유일한 장애물일 때만 낸다(`coreWouldPass`). 보유 2년도 못 채운 세대에게
   * 「3년 내 양도했으면 비과세」라고 하면 안 된다.
   */
  if (article89Clause2.status === "excluded" && article89Clause2.deadline && coreWouldPass) {
    pending.push({
      id: "156-2-3-right-three-year",
      kind: "transfer_by",
      // N은 양도일 연혁(1·2·3년) — 판정(`timingFrom`)이 쓰는 leaf와 같은 값이다(X2-4).
      description: `주택과 조합원입주권·분양권을 함께 보유한 세대는 권리 취득일부터 ${resolve1562Clause3Years(input.transferDate)}년 이내에 종전주택을 양도해야 ${exempt}`,
      deadline: article89Clause2.deadline,
      ...(article89Clause2.deadlineNote ? { deadlineNote: article89Clause2.deadlineNote } : {}),
      legalBasis: TRANSFER.RIGHT_HOLDING_EXCLUSION,
    });
    // §89② 배제가 확정된 이상 아래 §154①·§155 축의 기한을 함께 내면 「무엇을 하면 되는지」가
    // 흐려진다 — 배제를 먼저 풀어야 한다. 한 축만 낸다.
    return pending;
  }
  if (article89Clause2.status === "excluded") return pending;

  /**
   * §155① 일시적 2주택 — **종전주택 처분기한**.
   *
   * 요건 A(1년)는 이미 지난 사실(신규주택을 언제 샀는가)이라 **치유할 수 없다** ⇒ pending 대상 아님.
   * 요건 B(처분기한)만 미충족이고 §154① 보유·거주가 충족일 때 기한을 낸다.
   */
  // E-3(`checkExemptionCore`)와 같은 주택 수 게이트 — ⑦ 농어촌주택이 겹친 3주택(D3)도 같은 분기다(S07-5).
  if (
    (twoHouseSpecialCountHolds(input) || specialHouseTemporaryTwoHouseOverlapCountHolds(input)) &&
    input.temporaryTwoHouse &&
    twoHouseRule
  ) {
    const { provisoRelaxesHolding, timing, origin } = evaluateTemporaryTwoHouseTiming(input, twoHouseRule);
    /**
     * 📌 `!timing.threeYearMet`는 **현재 도달 불가능한 방어 조건**이다(뮤테이션 M13 SURVIVED).
     *    나머지 네 조건이 모두 참이면 E-3가 비과세를 내고, 그러면 `checkExemption`의 `settled`
     *    단락이 이 함수를 아예 부르지 않는다. 위 게이트 3개를 닫기 전에는 1세대 비해당·토지·
     *    부수토지 경로로 도달했는데(그것이 M13의 진짜 값어치였다) 이제 그 길이 막혔다.
     *    형제 조건과 모양을 맞추고 의도를 드러내기 위해 남긴다 — 지워도 현재 동작은 같다.
     */
    if (
      !timing.threeYearMet &&
      timing.oneYearMet &&
      // §155①2호 가목(전입) 미충족이면 기한 내 양도로도 치유되지 않는다 — 기한을 약속하지 않는다.
      timing.moveInMet !== false &&
      // 신규 주택 취득 경위로 §155①이 막혔으면(순차 사례·권리 취득일 모름 — 결정 #43) 기한 내 양도로도 치유되지 않는다.
      //   `origin.blocked`는 `timing.overall`만 거짓으로 바꾸고 `oneYearMet`·`threeYearMet`은 그대로 둔다(2026-11-12 리뷰 J-1).
      !origin.blocked &&
      meetsTemporaryTwoHousePrevHolding(input, rule, provisoRelaxesHolding) &&
      meetsOneHouseHoldingResidence(input, rule) &&
      // 기한 말일에 양도했더라도 §154① 보유·거주를 채워야 이룰 수 있는 약속이다 — ⑦3호·⑧ 축과 같은 확인(S07-4 · 리뷰 J-4).
      //   사유는 `unmet-exceptions.ts`(`collectTemporaryTwoHouseUnmet`)가 말한다.
      meetsTemporaryTwoHouseHoldingOnDeadline(input, rule, provisoRelaxesHolding, timing.deadline)
    ) {
      pending.push({
        id: "155-1-disposal-deadline",
        kind: "transfer_by",
        description: `신규주택 취득일부터 이 날짜까지 종전주택을 양도해야 ${exempt}`,
        // D-05 — 말일 현재 거주가 하한으로 확인되지 않으면 조건을 붙인다.
        ...withResidenceAtDeadlineNote(
          { deadline: timing.deadline, ...(timing.deadlineNote ? { deadlineNote: timing.deadlineNote } : {}) },
          input,
          rule,
        ),
        /**
         * 🔴 **`shortArticle`을 쓰지 않는다.** 이 필드는 `exemptReason` 문장 속 인라인 인용이
         *    아니라 화면이 `LawArticleModal legalBasis=`로 넘기는 **구조화 인용**이다.
         *    법령명이 없으면 `parseLawRef`가 「본법↔시행령 오인 위험」으로 `null`을 반환하고
         *    (`law-url.ts:59-61`), 배지를 눌러도 **「조문 정보를 파싱할 수 없습니다」**만 뜬다.
         *    실제 서버 응답으로 재현했다(2026-09-20). 항(①)은 남겨야 본문 하이라이트가 걸린다.
         */
        legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}①`,
      });
    }
  }

  /**
   * §155④⑤ 혼인·동거봉양 합가 — 합가일부터 **N년** 이내 「먼저 양도하는 주택」
   * (N = 양도일 연혁 — `resolveMergeExemptionYears`, OH-29).
   *
   * `resolveMergeDeeming`은 기한을 넘기면 `undefined`를 돌려줄 뿐 날짜를 남기지 않는다
   * (`matchMergeWindow`의 `isWithinDeadline(mergeDate, years, …)` — 민법 §161 연장 포함).
   * 같은 기간 함수·같은 연수로 기한(만료일 — 초일불산입)을 복원한다.
   */
  const mergeAxes: Array<{
    id: string;
    kind: MergeExemptionKind;
    mergeDate?: Date;
    label: string;
    basis: string;
  }> = [
    {
      id: "155-5-marriage-merge",
      kind: "marriage",
      mergeDate: input.marriageMerge?.marriageDate,
      label: "혼인한 날",
      basis: TRANSFER.MARRIAGE_MERGE_EXEMPT,
    },
    {
      id: "155-4-parental-care-merge",
      kind: "parental_care",
      mergeDate: input.parentalCareMerge?.mergeDate,
      label: "합친 날",
      basis: TRANSFER.PARENTAL_CARE_MERGE_EXEMPT,
    },
  ];
  /**
   * 🔴 **기한 외 요건을 같은 술어로 확인한다**(OH-23). 종전에는 합가일·「먼저 양도」·기한·§154①만
   *    봐서, 4주택 세대나 혼인 **후** 취득한 주택에도 「기한 내 양도하면 비과세」를 약속했다.
   *    `matchMergeApartFromWindow`(먼저 양도·합가 전 취득·축 선택) + `mergeDeemingHouseCountHolds`
   *    (2주택 · §155① 중첩 3주택)는 `resolveMergeDeeming`·`resolveMergeOverlapDeeming`과 같은 조건이다.
   */
  // 이중 합가(D4) 3주택은 `resolveDoubleMergeDeeming`과 같은 술어(`matchDoubleMergeApartFromWindow`) — 기한은 **먼저 합친 날**
  // 기준이다(X4-3 — 종전에는 이 게이트에서 D4가 빠져 합가 축 기한이 안내되지 않았다).
  const mergeApart =
    (mergeDeemingHouseCountHolds(input, twoHouseRule) ? matchMergeApartFromWindow(input) : undefined) ??
    matchDoubleMergeApartFromWindow(input);
  for (const axis of mergeAxes) {
    if (!axis.mergeDate) continue;
    // 엔진이 실제로 판정하는 축만 — 두 합가일이 다 있으면 정본이 명부 소유 쪽으로 고른 축(`resolveTwoHouseMergeAxis` · D-03).
    if (mergeApart?.kind !== axis.kind) continue;
    const years = resolveMergeExemptionYears(axis.kind, input.transferDate);
    const dl = deadlineEndFrom(axis.mergeDate, years);
    // 기한 내인데 과세면 원인이 다른 곳이다
    if (isWithinDeadline(axis.mergeDate, years, input.transferDate)) continue;
    if (!meetsOneHouseHoldingResidence(input, rule)) continue;
    // 기한 말일에 양도했더라도 §154① 보유·거주를 채워야 이룰 수 있는 약속이다 — ⑦3호·⑧·§155① 축과 같은 확인(2026-11 리뷰 D-05 · 종전에는 이 축만 없었다).
    if (!meetsHoldingResidenceOnDeadline(input, rule, dl.end)) continue;
    pending.push({
      id: axis.id,
      kind: "transfer_by",
      description: `${axis.label}부터 이 날짜까지 두 주택 중 먼저 양도하는 주택을 양도해야 ${exempt}`,
      ...withResidenceAtDeadlineNote(deadlineFields(dl), input, rule),
      legalBasis: axis.basis,
    });
  }

  /**
   * §155⑧ 수도권 밖 부득이한 사유 주택 — **해소일부터 3년** 이내 일반주택 양도.
   *
   * 해소일이 없으면(「양도일 현재 미해소」 선택) 기한이 기산되지 않아 기한을 내지 않는다. 해소일도 선택도 없는 「모름」은 ⑧·⑫가
   * 막고, 엔진은 직접 호출 방어로 불성립이다(#31). 2012.2.2. 전 해소분은 기한이 없어 기한 안내도 없다.
   */
  const unavoidable = input.unavoidableOutsideCapitalHouse;
  if (unavoidable?.resolvedDate && unavoidableResolvedDeadlineApplies(unavoidable.resolvedDate)) {
    const dl = deadlineEndFrom(unavoidable.resolvedDate, UNAVOIDABLE_OUTSIDE_CAPITAL_YEARS);
    if (
      !isWithinDeadline(unavoidable.resolvedDate, UNAVOIDABLE_OUTSIDE_CAPITAL_YEARS, input.transferDate) &&
      // 정본 반사실 — 말일에 양도했다면 ⑧이 서는가(2주택 게이트·이미 주택 수에서 빠진 행 대조를 정본이 본다 · 2026-11 리뷰 D-19).
      //   종전에는 주택 수 게이트만 봐서 이미 빠진 부득이 행에도 「이 날까지 양도하면 비과세」를 약속했다.
      qualifiesUnavoidableOutsideCapital({ ...input, transferDate: dl.end }) &&
      meetsOneHouseHoldingResidence(input, rule) &&
      // 기한일에 양도해도 §154① 보유 2년이 모자라면 이룰 수 없는 약속이다(S07-4) — 사유는 `collectUnavoidableUnmet`이 말한다.
      meetsHoldingResidenceOnDeadline(input, rule, dl.end)
    ) {
      pending.push({
        id: "155-8-unavoidable-resolved",
        kind: "transfer_by",
        description: `부득이한 사유가 해소된 날부터 이 날짜까지 일반주택을 양도해야 ${exempt}`,
        ...withResidenceAtDeadlineNote(deadlineFields(dl), input, rule),
        legalBasis: TRANSFER.UNAVOIDABLE_OUTSIDE_CAPITAL,
      });
    }
  }

  /**
   * §155⑦3호 귀농주택 — 귀농주택 **취득일부터 5년** 이내 일반주택 양도.
   *
   * 1호(상속 농어촌주택)·2호(이농주택)에는 이 기한이 없다 — 3호에만 붙는다.
   */
  const rural = input.ruralHouse;
  // 🔴 ⑦ 소재 · ⑩2·3·5호도 같은 술어로 본다(OH-23) — 기한만 남은 세대에게만 기한을 안내한다.
  if (
    rural?.kind === "return_to_farm" &&
    rural.acquisitionDate &&
    ruralReturnToFarmDeadlineApplies(rural.acquisitionDate) && // D15 — 2016-02-17 전 취득분엔 기한이 없다
    qualifiesRuralHouseApartFromDeadline(input)
  ) {
    const dl = deadlineEndFrom(rural.acquisitionDate, RURAL_RETURN_TO_FARM_TRANSFER_YEARS);
    if (
      !isWithinDeadline(rural.acquisitionDate, RURAL_RETURN_TO_FARM_TRANSFER_YEARS, input.transferDate) &&
      meetsOneHouseHoldingResidence(input, rule) &&
      // 위 ⑧과 같다(S07-4) — 사유는 `collectRuralUnmet`이 말한다.
      meetsHoldingResidenceOnDeadline(input, rule, dl.end)
    ) {
      pending.push({
        id: "155-7-3ho-return-to-farm",
        kind: "transfer_by",
        description: `귀농주택 취득일부터 이 날짜까지 일반주택을 양도해야 ${exempt}`,
        ...withResidenceAtDeadlineNote(deadlineFields(dl), input, rule),
        // 위와 같은 이유로 법령명을 남긴다 — `§155⑦3호`만으로는 파싱되지 않는다.
        legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}⑦3호`,
      });
    }
  }
  /**
   * D3(⑦ + §155① 3주택)이 **귀농주택 기한으로만** 떨어진 경우(2026-11 리뷰 D-07) — 위 2주택 갈래와 같은 기한이지만, 겹친 §155①의
   * 1년·전입·취득 경위·종전주택 보유도 기한으로 치유되지 않으므로 함께 확인하고, 귀농 기한과 §155① 처분기한 중 **더 이른 하나만** 약속한다.
   * (귀농 기한이 지나지 않았으면 D3가 성립해 §155① 갈래(`155-1-disposal-deadline`)가 처분기한을 낸다.)
   */
  if (
    rural?.kind === "return_to_farm" &&
    rural.acquisitionDate &&
    ruralReturnToFarmDeadlineApplies(rural.acquisitionDate) &&
    !isWithinDeadline(rural.acquisitionDate, RURAL_RETURN_TO_FARM_TRANSFER_YEARS, input.transferDate) &&
    ruralTemporaryTwoHouseOverlapApartFromDeadline(input) &&
    input.temporaryTwoHouse &&
    twoHouseRule
  ) {
    const { provisoRelaxesHolding, timing, origin } = evaluateTemporaryTwoHouseTiming(input, twoHouseRule);
    const ruralDl = deadlineEndFrom(rural.acquisitionDate, RURAL_RETURN_TO_FARM_TRANSFER_YEARS);
    const ruralFirst = ruralDl.end.getTime() <= timing.deadline.getTime();
    const promise = ruralFirst ? ruralDl.end : timing.deadline;
    if (
      timing.oneYearMet &&
      timing.moveInMet !== false &&
      !origin.blocked &&
      meetsTemporaryTwoHousePrevHolding(input, rule, provisoRelaxesHolding) &&
      meetsOneHouseHoldingResidence(input, rule) &&
      // 말일 보유 미달이면 이룰 수 없는 약속이다(S07-4) — 사유는 `collectRuralUnmet`이 말한다.
      meetsTemporaryTwoHouseHoldingOnDeadline(input, rule, provisoRelaxesHolding, promise)
    ) {
      pending.push(
        ruralFirst
          ? {
              id: "155-7-3ho-return-to-farm",
              kind: "transfer_by",
              description: `귀농주택 취득일부터 이 날짜까지 일반주택을 양도해야 ${exempt}`,
              ...withResidenceAtDeadlineNote(deadlineFields(ruralDl), input, rule),
              legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}⑦3호`,
            }
          : {
              id: "155-1-disposal-deadline",
              kind: "transfer_by",
              description: `신규주택 취득일부터 이 날짜까지 종전주택을 양도해야 ${exempt}`,
              ...withResidenceAtDeadlineNote(
                { deadline: timing.deadline, ...(timing.deadlineNote ? { deadlineNote: timing.deadlineNote } : {}) },
                input,
                rule,
              ),
              legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}①`,
            },
      );
    }
  }

  /**
   * §154① **보유 2년** — 아직 못 채웠지만 기다리면 채워진다.
   *
   * 🔑 거주요건은 충족인데 보유만 모자란 경우에만 낸다. 둘 다 모자라면 「이 날까지 보유하면
   *    비과세」가 거짓이 된다(거주 개시일 입력이 없어 거주 충족 예정일은 낼 수 없다 —
   *    `collectUndetermined` 참조).
   */
  /*
   * 🔴 OH-22 — §154⑤ 단서 재기산으로 모자란 보유기간에는 내지 않는다. 재기산일 + 2년은 언제나 2023-01-01
   *    이후인데 그때 양도하면 단서가 삭제돼(제32654호 부칙 제2조) 재기산 자체가 없다 — 「이 날까지 보유」가
   *    틀린 날짜가 된다(단서 없는 기산으로는 더 이른 날에도 충족될 수 있다).
   */
  if (
    input.householdHousingCount === 1 &&
    resolveFinalOneHouseRestart(input).status !== "restart" &&
    // 결정 #36 — 이력 미답으로 보유가 불성립한 순수 1주택은 「이 날까지 보유」가 틀린 날짜다(재기산 가정). 「없음」을 고르면 된다.
    resolveFinalOneHouseRestart(input).status !== "unanswered_plain" &&
    holdingIsTheOnlyUnmetRequirement(input, rule)
  ) {
    pending.push({
      id: "154-1-holding-years",
      kind: "transfer_after",
      description: `보유기간 요건 — 이 날짜까지 보유한 뒤 양도해야 ${exempt}`,
      deadline: holdingDeadline(input, rule),
      legalBasis: TRANSFER.ONE_HOUSE_REQUIREMENT,
    });
  }

  return pending;
}

/**
 * §89② 3년 경과 예외 **미선언 → 배제**(모름=불리)의 확인 필요 고지 — 본체 판정은 통과했는데 이 배제 때문에만 과세로
 * 갈렸을 때만 낸다(결론을 가를 때만). 판정 결과의 「판정하지 않은 부분」에 실린다(M2 소재지 고지와 같은 자리).
 */
export function undeclaredThreeYearExceptionUndetermined(
  article89Clause2: Article89Clause2Result,
  coreWouldPass: boolean,
  transferDate: Date,
): OneHouseUndetermined[] {
  const articles = article89Clause2.status === "excluded" ? article89Clause2.undeclaredArticles : undefined;
  if (!coreWouldPass || !articles?.length) return [];
  return [
    {
      id: "89-2-three-year-exception-undeclared",
      reason:
        `권리 취득일부터 ${resolve1562Clause3Years(transferDate)}년이 지나 양도했고 그 예외(${articles.join(" · ")}) 해당 여부를 선언하지 않아 예외 없이 과세로 ` +
        "판정했습니다(확인 필요) — 해당하면 「3년 경과 예외」에서 선언하세요.",
    },
  ];
}

/**
 * §89② 합가(혼인) 전 보유 구성(§156의2⑧⑨) **미선택 → 불성립**(모름=불리)의 확인 필요 고지(결정 #7) — 본체 판정은 통과했는데 이 배제
 * 때문에만 과세로 갈렸을 때만 낸다(결론을 가를 때만). 문구는 중립이다 — 어느 선택지를 고르라고 유도하지 않는다.
 */
export function undeclaredMergeCompositionUndetermined(
  article89Clause2: Article89Clause2Result,
  coreWouldPass: boolean,
): OneHouseUndetermined[] {
  const articles = article89Clause2.status === "excluded" ? article89Clause2.undeclaredMergeArticles : undefined;
  if (!coreWouldPass || !articles?.length) return [];
  return [
    {
      id: "89-2-merged-household-composition-undeclared",
      reason:
        `합가(혼인) 전 보유 구성을 선택하지 않아 그 예외(${articles.join(" · ")})를 적용하지 않고 「소득세법」 §89② 배제를 적용해 ` +
        "과세로 판정했습니다(확인 필요) — 합가 전 최초양도주택을 소유하던 사람이 실제로 무엇을 갖고 있었는지 「합가 전 보유 구성」에서 사실대로 선택하면 판정합니다.",
    },
  ];
}

/**
 * §89② 배제가 **모르는 사실 때문에** 특례를 적용하지 않은 것(`confirmNotes` — 원조합원·승계취득 미입력 등)의 확인 필요 고지.
 * 위 3년 경과 예외 고지와 같이 본체 판정이 통과했을 때만 낸다(결론을 가를 때만).
 */
/**
 * §89② 예외를 적용했지만 그 결론이 해석 공백 위의 한 독법에 기대는 경우의 확인 필요 고지(`readingNotes` — D-42 공동상속 소수지분).
 * 생산자는 반대 독법이면 §89② 상태가 갈릴 때만 채운다. 그래도 본체가 과세면(미등기 등) 어느 독법이어도 결론이 같다 — 비과세가 섰을 때만
 * 낸다(2026-11 리뷰 I-26 표 확장이 찾음 · `89-2-open`과 같은 규약 — 사용자 결정 2026-11-23).
 */
export function article89ReadingNotesUndetermined(article89Clause2: Article89Clause2Result, settled: boolean): OneHouseUndetermined[] {
  if (!settled || article89Clause2.status !== "exception_met") return [];
  return (article89Clause2.readingNotes ?? []).map((reason, i) => ({ id: `89-2-reading:${i}`, reason }));
}

export function article89ConfirmNotesUndetermined(
  article89Clause2: Article89Clause2Result,
  coreWouldPass: boolean,
): OneHouseUndetermined[] {
  if (!coreWouldPass || article89Clause2.status !== "excluded") return [];
  return (article89Clause2.confirmNotes ?? []).map((reason, i) => ({ id: `89-2-confirm:${i}`, reason }));
}

/**
 * §89② 배제를 **날짜로 확정된 사실**(상속개시 뒤 취득 등) 때문에 상속 예외를 적용하지 않은 사유 — 불성립 사유 카드(결정 #8).
 * 종전에 뜨던 조문 지목 카드(판정 보류)가 사라지므로 이유를 한 줄 남긴다. 본체 판정이 통과했는데 이 배제 때문에 과세로 갈린
 * 경우에만 낸다(`checkExemption`이 `unmetExceptions`에 합친다 — 본체가 불통과면 `collectUnmetExceptions`가 말한다).
 */
export function article89ExclusionUnmet(
  article89Clause2: Article89Clause2Result,
  coreWouldPass: boolean,
): OneHouseUnmetException[] {
  if (!coreWouldPass || article89Clause2.status !== "excluded" || !article89Clause2.exclusionReasons?.length) return [];
  return [
    {
      // 일반 배제(D-47·D-21)는 새 id·라벨, 상속 축은 종전 id·라벨을 그대로 둔다(소비처가 id로 고정한 단언 보존).
      id: article89Clause2.exclusionLabel ? "89-2-exclusion-unmet" : "89-2-inherited-general-house-unheld",
      label: article89Clause2.exclusionLabel ?? "상속받은 권리·주택을 이용한 §89② 예외",
      legalBasis: article89Clause2.exclusionBasis ?? TRANSFER.RIGHT_ONE_HOUSE_SPECIAL,
      reasons: article89Clause2.exclusionReasons,
    },
  ];
}

/** 별도세대(또는 세대를 모름·미답으로 답한) 상속 분양권(피상속인 취득일 2021.1.1. 전) 확인 필요 — 계산기 경고와 같은 id(`transfer-tax.ts`). */
export const INHERITED_PRESALE_RIGHT_SEPARATE_HOUSEHOLD_ID = "89-2-inherited-presale-right-separate-household-unverified";

/**
 * 별도세대에서 상속받은 분양권을 상속개시일로 §89②에 넣어 그 배제 때문에만 과세로 갈렸을 때 확인 필요를 낸다
 * (결론을 가를 때만 — `presale-right-definition-date.ts` · 사용자 결정 2026-10-09).
 */
export function inheritedPresaleRightSeparateHouseholdUndetermined(
  input: OneHouseJudgeInput,
  article89Clause2: Article89Clause2Result,
  coreWouldPass: boolean,
  presaleRightStartDate: Date | undefined,
): OneHouseUndetermined[] {
  if (!coreWouldPass || article89Clause2.status !== "excluded" || presaleRightStartDate === undefined) return [];
  const start = presaleRightStartDate;
  const notices = inheritedPresaleRightHouseholdNotices(input.presaleRights ?? [], start);
  if (notices.length === 0) return [];
  return [{ id: INHERITED_PRESALE_RIGHT_SEPARATE_HOUSEHOLD_ID, reason: notices.join(" ") }];
}

/** D4 역순 이중 합가 확인 필요 — 계산기 경고와 같은 id(`transfer-tax.ts`). */
export const MERGE_PREDECESSOR_UNVERIFIED_ID = "merge-predecessor-date-unverified";
export const MERGE_PREDECESSOR_NOTICE =
  "§155④⑤ 합가 특례 — 확인 필요: 합가 뒤에 완공된 다른 주택을 헐기 전(기존) 주택 취득일 기준으로 「합가 전 보유」로 보았습니다. " +
  "양도하는 주택이 재건축된 사안의 해석(서면-2017-법령해석재산-647)은 있으나, 상대 쪽 주택이 재건축된 경우를 정면으로 다룬 해석은 확인되지 않았습니다.";

/** N-04 (결정 2026-12-26) — 합가 특례가 선 근거에 「양도 주택 아닌 재건축 행의 헐기 전 취득일」이 쓰였으면 확인 필요. */
export function mergePredecessorUndetermined(
  input: OneHouseJudgeInput,
  appliedExceptions: readonly OneHouseAppliedException[],
  settled: boolean,
): OneHouseUndetermined[] {
  if (!settled || !appliedExceptions.some((e) => e.id === "155-5-marriage-merge" || e.id === "155-4-parental-care-merge")) return [];
  const dates = [input.marriageMerge?.marriageDate, input.parentalCareMerge?.mergeDate].filter((d): d is Date => !!d);
  const sellingId = input.sellingHouseId ?? input.houses?.[0]?.id;
  const relies = (input.houses ?? []).some(
    (h) => h.id !== sellingId && dates.some((d) => h.predecessorHouseAcquisitionDate !== undefined && h.predecessorHouseAcquisitionDate <= d && h.acquisitionDate > d),
  );
  return relies ? [{ id: MERGE_PREDECESSOR_UNVERIFIED_ID, reason: MERGE_PREDECESSOR_NOTICE }] : [];
}

export const REVERSE_DOUBLE_MERGE_UNVERIFIED_ID = "155-4-5-double-merge-reverse-unverified";

/**
 * D4 역순(동거봉양 합가 → 혼인)으로 비과세·부분과세가 섰을 때 확인 필요를 낸다(`REVERSE_DOUBLE_MERGE_NOTICE`).
 * 혼인·동거봉양 두 행이 함께 적용 특례에 있는 것은 D4뿐이다(`checkExemptionCore` E-3.5).
 */
export function reverseDoubleMergeUndetermined(
  input: OneHouseJudgeInput,
  appliedExceptions: readonly OneHouseAppliedException[],
  settled: boolean,
): OneHouseUndetermined[] {
  if (!settled || doubleMergeOrderOf(input)?.first !== "parental_care") return [];
  const ids = new Set(appliedExceptions.map((e) => e.id));
  if (!ids.has("155-4-parental-care-merge") || !ids.has("155-5-marriage-merge")) return [];
  return [{ id: REVERSE_DOUBLE_MERGE_UNVERIFIED_ID, reason: REVERSE_DOUBLE_MERGE_NOTICE }];
}

/**
 * §155②③ 상속주택 제외 뒤 §155⑥·⑦·⑧ 특례로 비과세·부분과세가 섰을 때 2중첩 확인 필요를 낸다(#16).
 * 적용 특례 근거(`appliedExceptions`) 중 ⑥(`155-6-`)·⑦(`155-7-rural:`)·⑧(`155-8-`)이 있고 상속 제외가 걸렸을 때만이다.
 * ⑦은 일시적 2주택과의 3주택 중첩(D3)도 같은 id를 쓰지만 그 갈래는 상속 제외가 겹치면 성립하지 않는다.
 */
export function inheritedSpecialOverlapUndetermined(
  input: Pick<OneHouseJudgeInput, "inheritedHouseExclusionCount">,
  appliedExceptions: readonly OneHouseAppliedException[],
  settled: boolean,
): OneHouseUndetermined[] {
  if (!settled || (input.inheritedHouseExclusionCount ?? 0) <= 0) return [];
  const rests = appliedExceptions.some(
    (e) => e.id.startsWith("155-6-") || e.id.startsWith("155-7-rural:") || e.id.startsWith("155-8-"),
  );
  return rests ? [{ id: INHERITED_SPECIAL_OVERLAP_UNVERIFIED_ID, reason: INHERITED_SPECIAL_OVERLAP_NOTICE }] : [];
}

/**
 * 판정 보류 수집 — 「요건 미충족」이 아니라 **「자료가 없어 판정하지 않았다」**.
 *
 * 둘을 섞지 않는 것이 이 저장소의 확립된 철학이다(§89② 3갈래). 미입력을 미해당으로 읽으면
 * 법 근거 없이 납세자에게 불리해진다(`feedback_no_unfavorable_application_without_legal_basis`).
 */
export function collectUndetermined(
  input: OneHouseJudgeInput,
  oneHouseRules: OneHouseSpecialRulesData,
  article89Clause2: Article89Clause2Result,
  settled: boolean,
  /** 양도 주택 지구 선언이 비과세 결론을 가르는가 — `checkExemption`이 선언 true/false로 두 번 판정해 채운다. */
  districtRelevance?: DistrictDeclarationRelevance,
  /** 미입력·미확인 사실이 결론을 가르는가 — 거주 고지(S07-10)·사업인정 고시일 고지(S02-2). `checkExemption`이 반사실 판정으로 채운다. */
  eraNoticeRelevance?: EraNoticeRelevance,
): OneHouseUndetermined[] {
  const undetermined: OneHouseUndetermined[] = [];

  // §89② — 입력 경로가 없는 예외 항. 기존 `openArticles: string[]`를 구조화 형태로 옮긴다.
  // 판정 보류는 §89② 배제를 적용하지 않고 본체 판정을 그대로 두는 상태라, 그 조문의 성립 여부가 결론을 가르는 것은 본체가 비과세로 선
  // 사안(배제하면 과세)뿐이다. 본체가 과세면(보유 미달 · 3주택 등) 확인해도 결론이 같다 — 원조합원 갈래(#32-4)만 걸던 게이트를
  // 모든 항으로 넓혔다(2026-11 리뷰 I-26 · 사용자 결정 2026-11-23).
  for (const article of settled ? (article89Clause2.openArticles ?? []) : []) {
    undetermined.push({
      id: `89-2-open:${article}`,
      reason: `${article}에 해당하는지를 판정하지 않았습니다 — 해당 조문을 직접 확인하세요.`,
    });
  }

  // 「동 안 일부 지구만 조정대상지역」 동인데 지구 안·밖을 고르지 않음 — 지구 안으로 판정(모름=불리) + 확인 필요.
  undetermined.push(...designatedDistrictUndeclared(input, districtRelevance));

  /**
   * §154① 거주요건 — 「언제까지 거주하면 충족」을 **구조적으로 낼 수 없다**.
   *
   * 직접 입력은 개월 수뿐이라 **거주 개시일이 없어** 역산할 수 없다. 구간 입력(`residenceIntervals`)은 날짜가 있어도 앞으로의
   * 거주를 모르므로 조건부 날짜를 내지 않는다(Q-13). 그래서 사유 문구만 입력 형태로 가른다(N-13).
   * ⇒ 기한을 지어내지 않고(`pending`에 넣지 않고), **거주요건이 실제로 미충족이라 과세로
   *   갈린 경우에만** 「이 축은 날짜를 못 냈다」고 밝힌다.
   *
   * 🔑 비과세·부분과세(`settled`)면 낼 이유가 없다 — 이미 충족했거나 면제됐다.
   * 🔑 `qualifiesLongTermMortgageResidenceExemption`은 §155의2 경로 한정 면제라
   *    공통 술어(`meetsOneHouseResidenceRequirement`)에 들어 있지 않다 — 따로 본다.
   */
  const residenceExempt = qualifiesLongTermMortgageResidenceExemption(input);
  if (
    !settled &&
    input.propertyType === "housing" &&
    input.isOneHousehold === true &&
    !input.isUnregistered &&
    !residenceExempt &&
    !meetsOneHouseResidenceRequirement(input, oneHouseRules.one_house_exemption) &&
    // S07-10 — 거주요건이 결론을 가를 때만. 3주택·처분기한 경과처럼 거주와 무관하게 과세가 정해졌으면 내지 않는다.
    (eraNoticeRelevance?.residenceDecides() ?? true)
  ) {
    undetermined.push({
      id: "154-1-residence-deadline-unavailable",
      reason: `거주기간 요건을 충족하게 되는 날짜는 계산하지 않았습니다 — ${
        input.residenceIntervals?.length
          ? "앞으로 언제까지 거주할지는 입력에 없기 때문입니다."
          : "거주 개시일이 아니라 거주 개월 수를 입력받기 때문입니다."
      }`,
    });
  }

  // 입력 경로가 없는 연혁 분기(OH-22 · OH-38 · OH-01 2019-12-17 체제) — `era-undetermined.ts`.
  undetermined.push(...collectEraUndetermined(input, oneHouseRules, settled, eraNoticeRelevance, article89Clause2));

  return undetermined;
}

// 「선언했으나 적용되지 않은 특례」 수집은 `unmet-exceptions.ts`로 옮겼다(800줄 정책) — import 경로 보존용 재수출.
export { collectUnmetExceptions } from "./unmet-exceptions";
