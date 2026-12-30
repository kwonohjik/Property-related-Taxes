/**
 * 1세대1주택 비과세 판단 — **평가기** (소득세법 §89①3호·시행령 §154)
 *
 * transfer-tax-helpers.ts H-2 블록을 800줄 정책 준수를 위해 분리한 것이 이 파일이고,
 * 그 뒤 858줄로 다시 넘겨 **요건 술어부**를 `transfer-tax-exemption-requirements.ts`로
 * 한 번 더 갈랐다(CB-08). 여기 남은 것은 `checkExemption`·`checkExemptionCore`다.
 *
 * 하위 호환: 술어부를 전부 재수출하므로 이 모듈을 import하던 곳은 **무변경**이다.
 * `transfer-tax-helpers.ts`도 checkExemption·meetsOneHouseHoldingResidence·
 * resolveExemptionProviso 를 계속 재수출한다.
 *
 *   E-1: 전액 비과세 (양도가 12억 이하) / E-2: 고가주택 부분과세
 */

import { appurtenantCardExclusionCause } from "./transfer-tax-appurtenant-land";
import { resolveArticle89Clause2 } from "./transfer-tax-89-2-exclusion";
import { article89Clause2PostManagementNotice } from "./transfer-tax-89-2-consequences";
import { article89ExceptionApplied } from "./transfer-tax-89-2-consequences";
import { meetsReplacementHouse, replacementNonHouseOriginUndetermined } from "./one-house/replacement-house";
import { replacementSmallProjectUndetermined } from "./one-house/replacement-house";
import { replacementHouseOverlapException, replacementSpecialHouseUndetermined } from "./one-house/replacement-house";
import { replacementInheritedBothPoolsUndetermined, replacementInventoryHouseUndetermined } from "./one-house/replacement-house";
import { buildEraNoticeRelevance } from "./one-house/era-notice-relevance";
import { returnToFarmPostManagementNotice } from "./one-house/rural-return-to-farm-facts";
import { resolveHighValueHouseThreshold } from "./one-house/threshold";
import { RENTAL_4HO_REASON, rental4hoLegalBasis } from "./one-house/rental-registration-4ho";
import { TRANSFER, shortArticle } from "./legal-codes";
import type {
  OneHouseAppliedException,
  OneHouseCoreVerdict,
  OneHouseJudgeInput,
  OneHouseJudgment,
  OneHousePendingCondition,
} from "./one-house/types";
import {
  collectPendingConditions,
  collectUndetermined,
  inheritedPresaleRightSeparateHouseholdUndetermined,
  reverseDoubleMergeUndetermined,
  inheritedSpecialOverlapUndetermined,
  mergePredecessorUndetermined,
  collectUnmetExceptions,
  meetsTemporaryTwoHousePrevHolding,
  undeclaredThreeYearExceptionUndetermined,
  article89ConfirmNotesUndetermined,
  article89ReadingNotesUndetermined,
  article89ExclusionUnmet,
  undeclaredMergeCompositionUndetermined,
} from "./one-house/pending";
import { unregisteredUnmet } from "./one-house/unmet-exceptions";
import { describeFinalOneHouseRestart } from "./one-house/final-house-restart";
import { checkDeemedOneHouseVerdict } from "./one-house/deemed-verdict";
import { provisoLegalBasis } from "./one-house/decisive-proviso";
import { deriveLegalBasis } from "./one-house/legal-basis";
import { collectLapsedDeadlineUnmet } from "./one-house/unmet-deadline-reasons";
import { buildRequirementReview, isDeadlineStillReachable } from "./one-house/requirement-review";
import type { OneHouseSpecialRulesData } from "./schemas/rate-table.schema";
import {
  describePublicInstitutionRelocationEffects,
  relocationContextOf,
  relocationEffectsLabel,
} from "./transfer-tax-temporary-two-house-timing";

import {
  DISPOSAL_DELAY_REASON_LABEL,
  evaluateTemporaryTwoHouseTiming,
  meetsOneHouseHoldingResidence,
  PROVISO_LABEL,
  resolveExemptionProviso,
  ruralTemporaryTwoHouseOverlapCountHolds,
  heritageTemporaryTwoHouseOverlapCountHolds,
  twoHouseSpecialCountHolds,
  qualifiesLongTermMortgageResidenceExemption,
  qualifiesWinWinRental,
  RURAL_HOUSE_LABEL,
} from "./transfer-tax-exemption-requirements";
import { meetsTable2ResidenceRequirement } from "./transfer-tax-exemption-residence-waivers";
import { resolveTable2SubjectBaseResidenceMonths } from "./one-house/residence-months";

// ── 요건 술어부 재수출 (분리 전 import 경로 보존 — CB-08) ──
export * from "./transfer-tax-exemption-requirements";

/**
 * 1세대1주택 비과세 판정 — §89①3호·§155 각 특례의 **단일 진입점**.
 *
 * §89②(주택 + 조합원입주권·분양권 보유 세대) 판정을 먼저 태우고, 그 결과를 모든 반환에 echo한다.
 * 배제가 **확정**된 경우에만 §89①3호를 끄고, 판정 불가면 종전 동작을 유지한다 —
 * 상위(`transfer-tax.ts`)가 그 사실을 경고로 노출한다.
 *
 * @param presaleRightStartDate §88 10호 「분양권」 정의 시행일 — DB
 *   `houseCountExclusionRules.presaleRightStartDate`. §89② 판정에서 **분양권 축의 취득일
 *   게이트**로 쓴다. 미제공 시 분양권은 판정하지 않는다(기산일을 모르는 채 불리하게 적용하지
 *   않는다 — §104⑦ 주택 수와 같은 값을 공유한다).
 */

/** 「§156의2⑤」 — `exemptReason` 라벨은 공백 없는 축약을 쓴다(동치 비교용 `§156의2 ⑤`와 다르다). */
const REPLACEMENT_HOUSE_SHORT = shortArticle(TRANSFER.REPLACEMENT_HOUSE_156_2_5).replace(" ", "");
/**
 * 판정 문맥 옵션 — 자산·세대의 **사실이 아니다**(그래서 `OneHouseJudgeInput`에 두지 않는다).
 *
 * @property judgmentBaseDate 판정 기준일(조회일, 한국 날짜의 UTC 자정). 주면 「이 날까지 양도」 기한 중
 *   이미 지난 것을 pending에서 뺀다 — 이룰 수 없는 조건이다(2026-09-29 제보). 엔진은 「오늘」을 스스로
 *   읽지 않는다(순수 함수). 계산기 경로는 넘기지 않으므로 종전 동작 그대로다.
 */
export type CheckExemptionOptions = { judgmentBaseDate?: Date };

export function checkExemption(
  input: OneHouseJudgeInput,
  oneHouseRules: OneHouseSpecialRulesData,
  presaleRightStartDate?: Date,
  options?: CheckExemptionOptions,
): OneHouseJudgment {
  const judgmentBaseDate = options?.judgmentBaseDate;
  const article89Clause2 = resolveArticle89Clause2(input, presaleRightStartDate);

  /**
   * 🔑 §89② 배제가 확정이어도 **본체 판정을 계산한다**(P4-1).
   *
   * 종전에는 배제면 여기서 단락했다. 그러면 「§89②만 아니었다면 비과세였는가」를 알 수 없고,
   * 판정 메뉴가 「권리 취득일부터 3년 내에 양도했어야 한다」를 **말해도 되는지** 판단할 수 없다
   * (보유 2년도 못 채운 세대에게 그 안내를 하면 틀린 약속이다 — `pending.ts` 계약 주석).
   *
   * ⚠️ **세액은 불변**이다 — 배제면 반환하는 판정은 종전과 똑같이 `{false, false}`이고
   *    `deemedOneHouseBy155`·`exemptReason`도 새지 않는다(아래 `verdict` 삼항). 순수 함수를
   *    한 번 더 부르는 것뿐이다.
   */
  const core = checkExemptionCore(input, oneHouseRules);
  const excluded = article89Clause2.status === "excluded";
  const coreWouldPass = core.isExempt || core.isPartialExempt;
  const verdict: OneHouseCoreVerdict = excluded
    ? { isExempt: false, isPartialExempt: false }
    : core;

  const settled = verdict.isExempt || verdict.isPartialExempt;
  /**
   * 반사실 판정의 결론 키 — 이 함수가 돌려줄 `isExempt|isPartialExempt`와 같다(위 `verdict` 삼항: §89② 배제면 false|false, 아니면 본체).
   * 고지 게이트는 이 키만 비교하므로 판정 전체를 다시 부르지 않는다(D-01 — 미선언 축마다 재귀해 계승급 비용이었다).
   */
  const verdictKey = (i: OneHouseJudgeInput): string => {
    if (resolveArticle89Clause2(i, presaleRightStartDate).status === "excluded") return "false|false";
    const c = checkExemptionCore(i, oneHouseRules);
    return `${c.isExempt}|${c.isPartialExempt}`;
  };
  const appliedExceptions = verdict.appliedExceptions ?? [];
  // 이미 비과세·부분과세면 「무엇을 더 하면」이 없다 — pending은 과세를 뒤집는 조건만 담는다.
  const allPending = settled ? [] : collectPendingConditions(input, oneHouseRules, article89Clause2, coreWouldPass);
  // 「이 날까지 양도」인데 그 날이 판정 기준일 전에 지났으면 이룰 수 없다 — 안내하지 않는다.
  //   「이 날 이후 양도」(보유 2년 충족일)는 기준일이 지나면 오히려 충족되므로 남긴다.
  const isLapsed = (p: OneHousePendingCondition) =>
    !!judgmentBaseDate && p.kind === "transfer_by" && !isDeadlineStillReachable(p.deadline, judgmentBaseDate);
  const pending = allPending.filter((p) => !isLapsed(p));

  // 요건 검토표 — 아래 「기한 경과 사유」가 검토표와 같은 말을 되풀이하지 않도록 먼저 만든다.
  const requirementReview = buildRequirementReview(
    input,
    oneHouseRules,
    { isExempt: verdict.isExempt, isPartialExempt: verdict.isPartialExempt, appliedExceptions },
    article89Clause2,
    judgmentBaseDate,
  );

  /**
   * 「선언했는데 왜 적용 안 됐나」 — **`coreWouldPass`로 막는다**(`settled`가 아니다).
   *
   * §89② 배제면 `settled === false`지만 본체 판정은 통과했다. 그 경우 합가 특례는 실제로
   * **성립했고** 다른 조문이 결론을 뒤집은 것이므로, 「합가가 적용되지 않았다」는 안내는
   * 거짓이 된다. 본체가 통과한 경우는 사유를 내지 않는다.
   *
   * 기준일 필터가 뺀 「기한 경과」는 **별개**다 — 과세가 맞고 사유는 남겨야 한다(S07-3). §89② 배제처럼
   * 본체가 통과해도(기한이 그 배제의 유일한 장애물) 사유를 낸다.
   */
  const unmetExceptions = settled
    ? []
    : [
        ...unregisteredUnmet(input),
        ...(coreWouldPass ? [] : collectUnmetExceptions(input, oneHouseRules)),
        ...article89ExclusionUnmet(article89Clause2, coreWouldPass),
        ...collectLapsedDeadlineUnmet(allPending.filter(isLapsed), judgmentBaseDate, requirementReview?.scheme),
      ];

  // §156의2⑬·§156의3⑩ 사후관리(추징) — 계산기 경고와 같은 leaf·같은 문장(G5-7). 자기선언으로 비과세를 받았을 때만 있다.
  const postManagementNotice = article89Clause2PostManagementNotice(article89Clause2, settled, input.transferDate);
  // §89② 예외로 받은 비과세의 표시 줄 — 「적용된 특례」 카드와 「근거 조문」이 같이 읽는다.
  const article89Applied = article89ExceptionApplied(article89Clause2, settled, appliedExceptions.map((e) => e.legalBasis));
  // §155⑫ 귀농주택 사후관리(추징) — 계산기 경고와 같은 문장(`returnToFarmPostManagementNotice`). 귀농 특례로 비과세를 받았을 때만 있다.
  const ruralNotice =
    settled && appliedExceptions.some((e) => e.id === "155-7-rural:return_to_farm")
      ? returnToFarmPostManagementNotice(input.ruralHouse)
      : undefined;
  const postNotices = [postManagementNotice, ruralNotice].filter((n): n is string => !!n);

  return {
    ...verdict,
    article89Clause2,
    // §89② 배제일 때만 — 계산기 미선언·확인 필요 고지가 「결론을 가를 때만」 나가도록 본체 판정 결과를 올린다(G5-8).
    ...(excluded ? { coreWouldPass } : {}),
    ...(postNotices.length > 0 ? { postManagementNotices: postNotices } : {}),
    ...(article89Applied ? { article89ExceptionApplied: article89Applied } : {}),
    appliedExceptions,
    pending,
    undetermined: [
      ...collectUndetermined(input, oneHouseRules, article89Clause2, settled, {
        // 양도 주택 「지정 지구 안인가」 미선언 고지는 그 선언이 비과세 결론을 가를 때만 낸다(S02-7). 선언을 채운 두 판정의
        // 결론 키만 비교한다 — 판정 전체(`checkExemption`)를 다시 부르면 남은 미선언 축마다 재귀해 계승급 비용이 된다(D-01).
        selling: () =>
          verdictKey({ ...input, regionInDesignatedDistrict: true }) !==
          verdictKey({ ...input, regionInDesignatedDistrict: false }),
        // 입주권 행(기존주택 원조합원 §155① 처분기한)의 지구 선언도 같은 규약이다(#32-4) — 그 행만 지구 안·밖으로 바꿔 다시 판정한다.
        right: (rowIndex: number) => {
          const keyIf = (inDesignatedDistrict: boolean) =>
            verdictKey({
              ...input,
              presaleRights: (input.presaleRights ?? []).map((r, i) => (i === rowIndex ? { ...r, inDesignatedDistrict } : r)),
            });
          return keyIf(true) !== keyIf(false);
        },
        // 일시적 2주택 명부 행(합가 D8 짝의 종전 주택 · 신규 주택)의 지구 선언도 같은 규약이다 — 그 행만 지구 안·밖으로 바꿔 다시 판정한다.
        previousHouse: () => {
          const keyIf = (previousHouseInDesignatedDistrict: boolean) =>
            verdictKey({ ...input, temporaryTwoHouse: input.temporaryTwoHouse && { ...input.temporaryTwoHouse, previousHouseInDesignatedDistrict } });
          return keyIf(true) !== keyIf(false);
        },
        newHouse: () => {
          const keyIf = (newHouseInDesignatedDistrict: boolean) =>
            verdictKey({ ...input, temporaryTwoHouse: input.temporaryTwoHouse && { ...input.temporaryTwoHouse, newHouseInDesignatedDistrict } });
          return keyIf(true) !== keyIf(false);
        },
      }, buildEraNoticeRelevance({
        input,
        oneHouseRules,
        article89Excluded: article89Clause2.status === "excluded",
        settled,
        verdict,
        verdictKey,
        core: (i) => checkExemptionCore(i, oneHouseRules),
      })),
      ...undeclaredThreeYearExceptionUndetermined(article89Clause2, coreWouldPass, input.transferDate),
      ...undeclaredMergeCompositionUndetermined(article89Clause2, coreWouldPass),
      ...article89ConfirmNotesUndetermined(article89Clause2, coreWouldPass),
      ...article89ReadingNotesUndetermined(article89Clause2, settled),
      ...inheritedPresaleRightSeparateHouseholdUndetermined(input, article89Clause2, coreWouldPass, presaleRightStartDate),
      ...reverseDoubleMergeUndetermined(input, appliedExceptions, settled),
      ...inheritedSpecialOverlapUndetermined(input, appliedExceptions, settled),
      ...mergePredecessorUndetermined(input, appliedExceptions, settled),
      ...replacementNonHouseOriginUndetermined(input, appliedExceptions, settled),
      ...replacementSmallProjectUndetermined(input, appliedExceptions, settled),
      ...replacementSpecialHouseUndetermined(input, appliedExceptions, settled),
      ...replacementInheritedBothPoolsUndetermined(input, settled, (i) => verdictKey(i) !== "false|false"),
      ...replacementInventoryHouseUndetermined(input, settled, (i) => verdictKey(i) !== "false|false"),
    ],
    unmetExceptions,
    // OH-22 — §154⑤ 단서 재기산 판정 echo(구간 안 1주택 · 이력 입력 시). 결과 카드·계산기 안내가 같은 문장을 쓴다.
    ...finalOneHouseRestartEchoOf(input),
    ...requirementReviewEchoOf(requirementReview),
    // §89② 예외로 받은 비과세는 본체 특례 카드(`appliedExceptions`)만으로는 그 조문이 빠진다 — 그 조문을 싣는다(G5-7 · ④·§156의3③에서 전체로 넓힘).
    legalBasis: [
      ...new Set([
        ...deriveLegalBasis(appliedExceptions, pending),
        ...(article89Applied?.legalBasis ?? []),
      ]),
    ],
  };
}

/** 판정 서브트리의 선행 게이트(1세대 주택 · 등기 · 부수토지 카드 아님)를 지난 경우에만 echo를 싣는다. */
function finalOneHouseRestartEchoOf(input: OneHouseJudgeInput): Pick<OneHouseJudgment, "finalOneHouseRestart"> {
  if (input.propertyType !== "housing" || !input.isOneHousehold || input.isUnregistered) return {};
  if (input.oneHouseUnitRole === "appurtenant_land") return {};
  const echo = describeFinalOneHouseRestart(input);
  return echo ? { finalOneHouseRestart: echo } : {};
}

/** 요건 검토는 실릴 때만 키를 둔다 — 구 응답과 같은 모양(키 부재)을 유지한다. */
function requirementReviewEchoOf(
  review: OneHouseJudgment["requirementReview"],
): Pick<OneHouseJudgment, "requirementReview"> {
  return review ? { requirementReview: review } : {};
}

function checkExemptionCore(
  input: OneHouseJudgeInput,
  oneHouseRules: OneHouseSpecialRulesData,
): OneHouseCoreVerdict {
  const { one_house_exemption: rule, temporary_two_house: twoHouseRule } = oneHouseRules;

  /**
   * 고가주택 기준금액 — **양도일** 기준 시점 함수 (G-5).
   *
   * 종전에는 세율 seed의 `one_house_exemption.maxExemptPrice`(12억 단일값)를 읽었다.
   * 그 값은 시점을 표현하지 못해 2021-12-07·2008-10-06 양도를 **전액 비과세**로 만들었다.
   * 당시 다건 route는 과세기간 말일로 세율 행을 골라(E-14n에서 자산별 양도일로 정정) 규칙 행으로는
   * 자산별 양도일을 표현할 수 없었다 — 그래서 기준금액의 단일 소스를 규칙 행에서 이 함수로 옮겼다.
   *
   * ⚠️ 이 값을 쓰는 **판정**과, 그 판정을 소비하는 **안분**은 반드시 같은 값을 봐야 한다.
   *    (`calcOneHouseProration` · `transfer-tax-lthd` 분리 안분 · 겸용 · 재개발 안분)
   */
  const highValueThreshold = resolveHighValueHouseThreshold(input.transferDate);

  /**
   * §91① — 미등기양도자산에는 **비과세** 규정을 적용하지 아니한다.
   *
   * 「제104조제3항에서 규정하는 미등기양도자산에 대하여는 이 법 또는 이 법 외의 법률 중
   *  양도소득에 대한 소득세의 비과세에 관한 규정을 적용하지 아니한다.」
   *
   * 이 함수가 §89①3호(1세대1주택)·§155 각 특례를 **전부** 판정하는 단일 진입점이므로
   * 여기서 한 번 막으면 전액 비과세·12억 초과 부분 비과세가 함께 배제된다.
   *
   * ⚠️ **이 항(①)이 배제하는 것은 「비과세」뿐이다** — §91②는 감면 배제 사유가 아니라 매매계약서 거래가액을
   *    실지거래가액과 다르게 적은 경우 **비과세(1호)·감면(2호) 세액에서 일정 금액을 빼는** 별개 조항이다
   *    (2011.7.1. 시행, 그 뒤 최초 매매계약분부터 — 법률 제10408호 부칙 제1조 단서·제9조). 이 엔진은 ②의 차감을
   *    **계산하지 않는다**(계약서 거래가액 입력 칸 없음 · 1호 산식 해석례 미확보) — 결과뷰가 범위 밖 고지만 띄운다
   *    (`lib/calc/false-contract-price-notice.ts`, 결정 #48 A). 미등기양도자산의 **감면** 배제는 **조세특례제한법 §129②**가 따로
   *    정한다(「…미등기양도자산에 대해서는 양도소득세의 비과세 및 감면에 관한 규정을 적용하지
   *    아니한다」). 그 게이트는 감면 진입점에 있다 — `unregisteredReductionNotice`
   *    (`transfer-tax-reductions-calc.ts`) 참조(D15, 2026-09-18). 이 함수는 비과세만 맡는다.
   *
   * 겸용주택 경로는 자체 게이트를 이미 갖고 있다(`transfer-tax-mixed-use.ts:135-139`) —
   * 이중 적용돼도 결과는 같다(양쪽 다 배제).
   */
  if (input.isUnregistered) {
    return { isExempt: false, isPartialExempt: false };
  }

  /**
   * F-13 — 일괄양도에서 따로 입력된 **주택부수토지(배율 이내) 카드**는 짝 주택의 판정을 따른다.
   *
   * 「소득세법」 §89①3호: 비과세 대상은 「각 목의 주택」과 「주택부수토지」이고, 12억 판정은 「주택 및 이에 딸린
   * 토지의 양도 당시 실지거래가액의 합계액」이다. 합산 엔진이 주택 카드를 먼저 계산해 그 판정(합계액 기준)을
   * `appurtenantHouseVerdict`로 주입한다. 이 카드의 12억 안분 분모도 합계액(`totalPropertyTransferPrice`)이다.
   * 다만 주택보다 **나중에** 취득해 부수토지로서 2년을 못 채웠으면 비과세가 아니다(단일 입력 G-3과 같은 함수).
   */
  if (input.oneHouseUnitRole === "appurtenant_land") {
    const v = input.appurtenantHouseVerdict;
    if (!v || !(v.isExempt || v.isPartialExempt)) return { isExempt: false, isPartialExempt: false };
    // 5A — 짝 주택이 수용 단서(영 §154① 단서 2호 가목)로 비과세됐고 이 토지도 사업인정 고시일 전 취득이면 보유요건을 걸지 않는다.
    //    거주 사유는 그 토지의 비과세만 거둔다 — 표2 「1주택」 축은 짝 주택을 따른다(§155⑳ 거주주택은 임대 호를 세면 2주택이라 이 축이 없으면 표1이 됐다).
    const cardCause = appurtenantCardExclusionCause(input);
    if (cardCause) return { isExempt: false, isPartialExempt: false, ...(cardCause === "residence" && v.oneHouseForTable2 === true ? { deemedOneHouseBy155: true } : {}) };
    return {
      isExempt: v.isExempt,
      isPartialExempt: v.isPartialExempt,
      exemptReason: v.isExempt ? "주택부수토지 — 1세대1주택 비과세" : "주택부수토지 — 1세대1주택 고가주택",
      // 짝 주택이 **어떤 특례로** 비과세가 됐는지는 `appurtenantHouseVerdict`에 담겨 오지 않는다
      // (isExempt·isPartialExempt·houseAcquisitionDate뿐). 여기서는 부수토지 근거만 낸다.
      // 다만 **표2 「1주택」 축**은 담겨 온다(`oneHouseForTable2` — 실제 1주택 ∨ §155·조특법·§155②③ 제외 반영 후 1주택):
      // 「소득세법 시행령」 §159의4 괄호·§95② 단서(「이에 딸린 토지를 포함한다」)에 따라 부수토지도 짝 주택과 같은 축이다.
      // 이 카드의 원시 주택 수는 주 자산 주택 수 복제본이라 의제·제외를 반영하지 못한다(S08-5).
      ...(v.oneHouseForTable2 === true ? { deemedOneHouseBy155: true } : {}),
      appliedExceptions: [
        {
          id: "89-1-3-appurtenant-land",
          label: "주택부수토지 — 짝 주택의 판정을 따름",
          legalBasis: TRANSFER.ONE_HOUSE_EXEMPT,
        },
      ],
    };
  }

  if (!input.isOneHousehold || input.propertyType !== "housing") {
    return { isExempt: false, isPartialExempt: false };
  }

  // E-5: §156의2⑤ 대체주택 특례 — 재개발·재건축 시행기간 중 거주 목적 대체주택.
  // 신축주택+대체주택 2주택이나 대체주택 양도를 1세대1주택으로 의제(§154① 보유·거주 요건 면제).
  // 요건 미충족 시 fall through(일반 과세). 사후관리(§156의2⑬) 추징 경고는 `transfer-tax.ts`가
  // `article89Clause2.exception`을 보고 낸다(2026-08-26 배선 — 종전에는 이 주석만 있고 경고가 없었다).
  // 요건(취득·거주·양도 시기·신축주택 거주 선언·대체주택 취득 당시 세대 구성)은 `one-house/replacement-house.ts`
  //   단일 소스 — §89② 배제의 예외(`resolveArticle89Clause2`)와 같은 술어다.
  if (input.replacementHouse) {
    if (meetsReplacementHouse(input)) {
      const priceCheck =
        input.burdenedGiftDenominator ??
        input.totalPropertyTransferPrice ??
        input.transferPrice;
      const exceptions: OneHouseAppliedException[] = [
        {
          id: "156-2-5-replacement-house",
          label: "재개발·재건축 대체주택 특례",
          legalBasis: TRANSFER.REPLACEMENT_HOUSE_156_2_5,
        },
      ];
      // 농어촌주택·국가유산주택을 함께 보유한 세대(재산세제과-1470 · §156의2⑩⑪) — 겹친 특례도 근거로 싣는다.
      const overlap = replacementHouseOverlapException(input);
      if (overlap) exceptions.push(overlap);
      const overlapLabel =
        overlap === undefined
          ? ""
          : input.ruralHouse && overlap.id.startsWith("155-7-rural:")
            ? ` · §155⑦${RURAL_HOUSE_LABEL[input.ruralHouse.kind]} 농어촌주택 제외`
            : ` · ${shortArticle(TRANSFER.CULTURAL_HERITAGE_HOUSE)} 문화유산 주택 제외`;
      // 「소득세법 시행령」 §159의4 괄호 「제156조의2 … 에 따라 1세대 1주택으로 보는 주택을 포함」 — §156의2⑤ 대체주택은
      // 「1세대1주택으로 보아 제154조제1항을 적용」하는 주택이라 표2 대상 「1주택」에 든다. 신축주택 완성 후(⑤3호 3년 이내)
      // 세대 2주택으로 양도해도 이 echo로 장특 표2 게이트(`isOneHouseForTable2`)가 열린다(S08-4). 거주 2년 요건은 별개로 남는다.
      // ⚠️ 중과 배제 축(영 §167의10① — `MultiHouseSurchargeInput.deemedOneHouseBy155`)과는 다른 축이다 — 거기로 넘기지 않는다.
      if (priceCheck <= highValueThreshold) {
        return {
          isExempt: true,
          isPartialExempt: false,
          exemptReason: `대체주택 특례 비과세 (${REPLACEMENT_HOUSE_SHORT}${overlapLabel})`,
          deemedOneHouseBy155: true,
          appliedExceptions: exceptions,
        };
      }
      return {
        isExempt: false,
        isPartialExempt: true,
        exemptReason: `대체주택 특례 고가주택 (${REPLACEMENT_HOUSE_SHORT}${overlapLabel})`,
        deemedOneHouseBy155: true,
        appliedExceptions: exceptions,
      };
    }
  }

  // E-3: 일시적 2주택 — ⑦ 농어촌주택·⑥ 문화유산 주택이 겹친 3주택도 같은 분기로 본다(D3 · D-02 상속증여세과-212).
  const ruralOverlap = ruralTemporaryTwoHouseOverlapCountHolds(input);
  const heritageOverlap = heritageTemporaryTwoHouseOverlapCountHolds(input);
  if ((twoHouseSpecialCountHolds(input) || ruralOverlap || heritageOverlap) && input.temporaryTwoHouse && twoHouseRule) {
    const provisoReason = input.oneHouseExemptionProviso?.reason;
    const { provisoRelaxesHolding, timing, era } = evaluateTemporaryTwoHouseTiming(input, twoHouseRule);

    /**
     * §154① 보유 2년 사전게이트 — 2026-08-13 F09로 **두 가지**를 고쳤다.
     *
     * (a) **기산일**을 `resolveExemptionHoldingStartDate` 정본으로 바꾼다. 종전에는
     *     `previousAcquisitionDate`로 raw 보유기간을 계산해, §154⑤(용도변경 주거용 사용일)·
     *     §154⑧3호(동일세대 상속 통산 backdate)를 반영한 정본이 「충족」이라 본 자산을
     *     12줄 뒤 정본 판정(`meetsOneHouseHoldingResidence`)보다 **먼저 거부**했다
     *     (실측: 동일세대 상속 통산 기산 2012-01-01인데 raw 1년 2개월로 차단 → 328,350,000).
     *
     * (b) **`return`이 아니라 조건 분기**로 바꾼다. 종전에는 일시적 2주택 토글이 켜져 있기만
     *     하면 아래 E-3.7(§155⑧)·E-3.8(§155⑦)·E-3.5(§155④⑤)가 **아예 평가되지 않았다**
     *     (실측: 농어촌·부득이·합가 단독이면 0원인데 토글 동시 ON이면 328,350,000).
     *
     * ⚠️ `!provisoRelaxesHolding` 화이트리스트 조건은 **유지**한다. `meetsOneHouseHoldingResidence`는
     *    proviso === "both"면 화이트리스트와 무관하게 보유요건을 면제하는데, 나·다목(해외이주·
     *    국외거주)을 §155① 준용에서 뺀 것은 `TEMP_TWO_HOUSE_PROVISO_REASONS`의 명시적 설계다.
     *    이 조건을 함께 없애면 다자산 경로(정규화 없음)에서 과다 비과세가 난다.
     */
    // 🔑 P4-1 — 인라인이던 이 2줄을 `one-house/pending.ts`의 `meetsTemporaryTwoHousePrevHolding`
    //    으로 추출했다. 기한 수집기가 「처분기한만 미충족인가」를 판정할 때 **같은 술어**를 써야
    //    §154⑤·§154⑧3호 기산일 보정이 한쪽에만 반영되는 일이 없다. 동작은 불변이다.
    const meetsPrevHolding = meetsTemporaryTwoHousePrevHolding(input, rule, provisoRelaxesHolding);

    // 2026-07-29 정정(#591 감사 R7 — **세액 변경**): 종전에는 타이밍(요건 A·B)만 보고
    //   비과세를 줬다. §155①은 "…국내에 1주택을 소유한 것으로 **보아 제154조제1항을 적용**한다"이므로
    //   종전주택 자체가 **§154①의 보유 2년 + (취득 당시 조정대상지역이면) 거주 2년**을 충족해야 한다.
    //   검증이 없어 거주 0년인 조정지역 취득 종전주택도 비과세됐다(비과세 과다 → 세액 과소).
    //   `meetsOneHouseHoldingResidence`가 §154① 단서(보유·거주 면제 사유)까지 함께 처리하므로
    //   `provisoRelaxesHolding` 케이스는 종전대로 통과한다.
    //   바로 아래 E-3.5(합가 §155④⑤)는 이미 "§154① 보유·거주"를 요건으로 명시하고 있어
    //   같은 조 구조에서 E-3만 빠져 있던 내부 불일치였다.
    if (meetsPrevHolding && timing.overall && meetsOneHouseHoldingResidence(input, rule)) {
      // 적용된 특례 근거를 결과에 남긴다 — 어느 조항으로 요건이 완화됐는지 납세자가 확인할 수 있어야 한다.
      // 🔑 P4-1 — 같은 근거를 **구조화**해서도 낸다(`appliedExceptions`). 문자열 쪽은 그대로 둔다:
      //    `transfer-tax.ts:346·355`가 `exemptReason`을 부분문자열로 읽어 경고를 만들기 때문이다.
      const basisParts: string[] = [];
      const exceptions: OneHouseAppliedException[] = [
        {
          id: "155-1-temporary-two-house",
          label: "일시적 2주택",
          legalBasis: TRANSFER.TEMPORARY_TWO_HOUSE,
        },
      ];
      // D3 — 중첩이면 두 조문이 함께 근거다(합가 중첩 E-3.5와 같은 규약: 행을 나눈다).
      if (ruralOverlap) {
        basisParts.push(`§155⑦${RURAL_HOUSE_LABEL[input.ruralHouse!.kind]} 농어촌주택 제외`);
        exceptions.push({
          id: `155-7-rural:${input.ruralHouse!.kind}`,
          label: `농어촌주택 (${RURAL_HOUSE_LABEL[input.ruralHouse!.kind]})`,
          legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}⑦`,
        });
      }
      if (heritageOverlap) {
        basisParts.push(`${shortArticle(TRANSFER.CULTURAL_HERITAGE_HOUSE)} 문화유산 주택 제외`);
        exceptions.push({
          id: "155-6-1ho-cultural-heritage",
          label: "문화유산 주택",
          legalBasis: TRANSFER.CULTURAL_HERITAGE_HOUSE,
        });
      }
      // F-2 — 5호(공고 전 계약)·삭제 전 4호는 1년 요건이 아니라 거주요건만 면제한다. 실제로 성립했을 때만 근거로 남긴다(E-4와 같은 축).
      const provisoWaivesResidenceOnly = !provisoRelaxesHolding && resolveExemptionProviso(input) === "residence_only";
      if (provisoRelaxesHolding || provisoWaivesResidenceOnly) {
        basisParts.push(`§154① 단서 ${PROVISO_LABEL[provisoReason!]}`);
        exceptions.push({
          id: `154-1-proviso:${provisoReason!}`,
          label: `§154① 단서 ${PROVISO_LABEL[provisoReason!]}`,
          legalBasis: provisoLegalBasis(provisoReason!, input.transferDate),
        });
      }
      // ⑯ 근거 표시는 **실제로 바꾼 것**만 — 5년이 기한을 바꿨는지·1년 요건 면제가 걸렸는지를 나누고, 둘 다 아니면 표시하지 않는다(#29).
      const relocationLabel = relocationEffectsLabel(
        describePublicInstitutionRelocationEffects(input.temporaryTwoHouse, relocationContextOf(input), era, provisoRelaxesHolding),
      );
      if (relocationLabel) {
        basisParts.push(`§155⑯ ${relocationLabel}`);
        exceptions.push({
          id: "155-16-public-institution-relocation",
          label: `§155⑯ ${relocationLabel}`,
          legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}⑯`,
        });
      }
      // S15-14 — 선언만이 아니라 **실제로 적용된** ⑱만 근거로 남긴다(방법 미확인·없던 호는 적용 근거가 아니다).
      if (input.temporaryTwoHouse.disposalDelayReason && timing.delay.applied) {
        const delayLabel = DISPOSAL_DELAY_REASON_LABEL[input.temporaryTwoHouse.disposalDelayReason];
        basisParts.push(`§155⑱ ${delayLabel}`);
        exceptions.push({
          id: `155-18-disposal-delay:${input.temporaryTwoHouse.disposalDelayReason}`,
          label: `§155⑱ ${delayLabel}`,
          legalBasis: `${TRANSFER.TEMPORARY_TWO_HOUSE}⑱`,
        });
      }
      const provisoLabel = basisParts.length > 0 ? ` (${basisParts.join(" · ")})` : "";
      // §155①은 "1세대1주택으로 보아 §154①을 적용" — 고가주택 배제(§89①3괄호)·12억 초과분
      // 안분(§95③·§160)도 동일 적용. E-1/E-3.5/E-5와 같은 priceCheck 패턴.
      const priceCheck =
        input.burdenedGiftDenominator ?? input.totalPropertyTransferPrice ?? input.transferPrice;
      if (priceCheck <= highValueThreshold) {
        return { isExempt: true, isPartialExempt: false, exemptReason: `일시적 2주택 비과세${provisoLabel}`, deemedOneHouseBy155: true, appliedExceptions: exceptions };
      }
      return { isExempt: false, isPartialExempt: true, exemptReason: `일시적 2주택 고가주택${provisoLabel}`, deemedOneHouseBy155: true, appliedExceptions: exceptions };
    }
  }

  // E-3.7·E-3.6·E-3.8·E-3.5·E-3.9 — §155⑥⑦⑧·④⑤·§155의2② 의제 (`one-house/deemed-verdict.ts`)
  const deemedVerdict = checkDeemedOneHouseVerdict(input, oneHouseRules, highValueThreshold);
  if (deemedVerdict) return deemedVerdict;

  if (input.householdHousingCount !== 1) {
    return { isExempt: false, isPartialExempt: false };
  }

  // E-4: §154① 보유·거주 요건 (2017.8.3 이전 경과규정 포함) — meetsOneHouseHoldingResidence로 단일화
  //   §155의2① 장기저당담보주택(1주택 세대)은 **거주기간 제한 면제**를 여기서 주입한다.
  //   보유 2년은 면제되지 않는다 — 면제 대상이 거주기간뿐이라 `meetsHolding`은 그대로 판정된다.
  if (!meetsOneHouseHoldingResidence(input, rule, qualifiesLongTermMortgageResidenceExemption(input))) {
    return { isExempt: false, isPartialExempt: false };
  }

  // E-1: 전액 비과세 (양도가 12억 이하)
  // 우선순위:
  //   1) burdenedGiftDenominator (부담부증여 — D-0-2 해석 B: 분모 = giftValuation C)
  //   2) totalPropertyTransferPrice (지분 모드 — 총 물건가)
  //   3) transferPrice (단독 모드 fallback)
  const exemptionPriceCheck =
    input.burdenedGiftDenominator ?? input.totalPropertyTransferPrice ?? input.transferPrice;
  // §154① 단서 각호 적용 시 비과세 사유에 호 라벨 부가 (result detail·PDF·step formula 자동 노출)
  // 🔑 원시 선택값이 아니라 **요건 판정 결과**로 가드한다(OH-60) — 3호 거주 1년 미만·나·다목
  //    출국 2년 초과·가목 수용일 미입력처럼 단서가 성립하지 않았는데 본칙만으로 비과세가 된 경우,
  //    「§154① 단서 N호」를 적용 근거로 적으면 근거가 틀린다. E-3의 `provisoRelaxesHolding`과 같은 축.
  //   2026-11 리뷰 D-20 — 성립했어도 **결론을 바꾼 것만** 근거로 적는다(형제 경로 §155 의제 D-3 · 겸용 MP-3와 같다): 단서를 뺀 정본이 거짓일 때만.
  const longTermMortgageExempt = qualifiesLongTermMortgageResidenceExemption(input);
  const provisoReason =
    resolveExemptionProviso(input) !== null &&
    !meetsOneHouseHoldingResidence({ ...input, oneHouseExemptionProviso: undefined }, rule, longTermMortgageExempt)
      ? input.oneHouseExemptionProviso?.reason
      : undefined;
  // 삭제된 4호는 근거(종전 4호 + 부칙<제30395호> 제38조①/②)를 결과 문구에 함께 싣는다(OH-38).
  const provisoBasis =
    provisoReason === RENTAL_4HO_REASON ? ` — ${rental4hoLegalBasis(input.transferDate)}` : "";
  const provisoLabel = provisoReason ? ` (§154① 단서 ${PROVISO_LABEL[provisoReason]}${provisoBasis})` : "";
  /**
   * 본칙 1주택은 「특례」가 아니므로 기본 행을 만들지 않는다 — 판정 배지가 이미 말한다.
   * 요건을 **완화한 것이 있을 때만** 행이 선다(§154① 단서 · §155의2① · §155의3①).
   */
  const exceptions: OneHouseAppliedException[] = [];
  if (provisoReason) {
    exceptions.push({
      id: `154-1-proviso:${provisoReason}`,
      label: `§154① 단서 ${PROVISO_LABEL[provisoReason]}`,
      legalBasis: provisoLegalBasis(provisoReason, input.transferDate),
    });
  }
  // D-20 — 장기저당 면제 없이도 §154①을 충족하면(거주 2년 이상 등) 결론에 쓰이지 않았다.
  if (longTermMortgageExempt && !meetsOneHouseHoldingResidence(input, rule, false)) {
    exceptions.push({
      id: "155-2-1-long-term-mortgage-residence",
      label: "장기저당담보주택 거주기간 제한 면제",
      legalBasis: TRANSFER.LONG_TERM_MORTGAGE_EXEMPT,
    });
  }
  // D-20 · 결정 Q-6 — 상생임대는 §154① 거주(비과세 결론) 또는 고가주택의 §159의4 표2 거주 제한(장특) 중 실제로 가른 쪽만 적는다
  //   (§155의3①은 두 거주 제한을 모두 면제한다 — 표2만 가른 경우는 라벨로 구분).
  if (qualifiesWinWinRental(input)) {
    const withoutWinWin = { ...input, winWinRentalHouse: undefined };
    if (!meetsOneHouseHoldingResidence(withoutWinWin, rule, longTermMortgageExempt)) {
      exceptions.push({
        id: "155-3-1-win-win-rental",
        label: "상생임대주택 거주기간 제한 면제",
        legalBasis: TRANSFER.WIN_WIN_RENTAL_EXEMPT,
      });
    } else if (
      exemptionPriceCheck > highValueThreshold &&
      !meetsTable2ResidenceRequirement(withoutWinWin, Math.floor(resolveTable2SubjectBaseResidenceMonths(input) / 12))
    ) {
      exceptions.push({
        id: "155-3-1-win-win-rental-table2",
        label: "상생임대주택 — 장기보유특별공제 표2 거주 제한 면제",
        legalBasis: `${TRANSFER.WIN_WIN_RENTAL_EXEMPT} · ${TRANSFER.LONG_TERM_DEDUCTION_TABLE2_DECREE}`,
      });
    }
  }
  if (exemptionPriceCheck <= highValueThreshold) {
    return { isExempt: true, isPartialExempt: false, exemptReason: `1세대1주택 비과세${provisoLabel}`, appliedExceptions: exceptions };
  }

  // E-2: 부분과세 (양도가 12억 초과)
  return { isExempt: false, isPartialExempt: true, exemptReason: `1세대1주택 고가주택${provisoLabel}`, appliedExceptions: exceptions };
}
