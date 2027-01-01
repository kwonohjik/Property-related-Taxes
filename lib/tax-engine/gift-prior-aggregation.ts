/**
 * 증여세 사전증여 합산 헬퍼 (상증법 §47 ② 동일인 그룹화)
 *
 * Phase A — donor 식별자 도입 + §58 안분 한도 + §57 한도 산식 분자 산정.
 *
 * 그룹 매핑:
 *   A: father, mother           — 부모 (§47 ② 동일인)
 *   B: grandparent              — 조부모 (§47 ② 동일인, §57 세대생략 대상)
 *   C: spouse
 *   D: lineal_descendant
 *   E: sibling
 *   F: other_relative
 *   G: other
 *
 * Pure function. DB 호출 없음. UI display 책임 없음.
 */

import { isBefore, parseISO, subYears } from "./utc-date";
import { GIFT } from "./legal-codes";
import { safeMultiplyThenDivide } from "./tax-utils";
import type { GiftDonorRelation, PriorGift, CalculationStep } from "./types/inheritance-gift.types";
import {
  aggregatedRoundRows,
  farmlandAggregationExclusionLawRef,
  farmlandRoundCreditBasis,
  farmlandBaseIsExcluded,
  farmlandRoundValue,
  getDonorGroup,
  isAggregationDonor,
  isFarmlandRoundOn,
  isReducedFarmlandRow,
  isSameDonorGroup,
  isWithinSec47Window,
  priorAggregatedValue,
  roundAggregatedEarlierConfirmed,
  roundEnteredEarlierMeetsThreshold,
  roundNetTaxesFor602,
  roundRowsOn,
  roundTaxableValueProblem,
  sameDateDeceasedPriors,
} from "./gift-prior-round-rules";
import type { RoundNetTax } from "./gift-prior-round-rules";
import { droppedShareWarning } from "./gift-prior-deceased-share";
import { livingShareOf } from "./gift-prior-deceased-share";
import { netTaxesWithLivingShare } from "./gift-prior-deceased-share";
import { roundSumShareWarning } from "./gift-prior-deceased-share";
import type { LivingShare } from "./gift-prior-deceased-share";
import { collectDroppedSubPriors } from "./gift-prior-dropout-rounds";
import { droppedSubPriorCandidates } from "./gift-prior-dropout-rounds";
import { findDroppedSubPrior } from "./gift-prior-dropout-rounds";
import { dropoutPremiseBroken } from "./gift-prior-dropout-rounds";
import { droppedRoundAggregatedSum } from "./gift-prior-dropout-rounds";
import { droppedRoundChainKind } from "./gift-prior-dropout-rounds";
import { collectDeceasedDroppedPriors } from "./gift-prior-dropout-rounds";
import { deceasedDroppedCandidates } from "./gift-prior-dropout-rounds";
import { priorSurchargeCredit } from "./gift-prior-deceased-surcharge";
import { separateRoundsBefore, sumNetTaxes } from "./gift-prior-separate-rounds";
import type { PriorAggregationResult, DropoutNeedsDirectInput, PriorSurcharge } from "./types/gift-prior-aggregation.types";

// 회차 규칙 — gift-prior-round-rules.ts로 분리(파일 크기 정책)
export {
  getDonorGroup,
  isSameDonorGroup,
  canBeDifferentPerson,
  isAnsweredDifferentDonor,
  isAggregationDonor,
  needsSameDonorAnswer,
  farmlandAggregationExclusionLawRef,
  farmlandInheritanceExclusionLawRef,
  priorAggregatedValue,
  TEN_YEAR_PERIOD_FROM,
  isWithinSec47Window,
  roundRowsOn,
} from "./gift-prior-round-rules";

// 탈락 회차 함수 — gift-prior-dropout-rounds.ts로 분리(파일 크기 정책)
export {
  collectDroppedSubPriors,
  findDroppedSubPrior,
  droppedRoundAggregatedRows,
  droppedRoundAggregatedSum,
} from "./gift-prior-dropout-rounds";

// 합산 결과 타입 — types/gift-prior-aggregation.types.ts (파일 크기 정책, 2026-12-22)
export type { PriorAggregationResult, DropoutNeedsDirectInput } from "./types/gift-prior-aggregation.types";

// ============================================================
// 합산 함수
// ============================================================

/**
 * 동일인 §47 ② 합산 + §58·§57 한도 산식용 데이터 추출.
 *
 * @param priorGifts 사용자가 입력한 사전증여 전체
 * @param giftDate 금번 증여일 (10년 경과 필터링 기준)
 * @param currentDonor 금번 증여자 (그룹 일치 필터링 기준)
 */
export function aggregatePriorGiftsForGift(
  priorGifts: PriorGift[],
  giftDate: string,
  currentDonor: GiftDonorRelation,
): PriorAggregationResult {
  // 날짜 비교 전부 parseISO(local 자정)로 통일 — new Date(UTC 자정)와 혼용 시
  // 사망 당일 경계가 타임존(KST)에서 오작동. CLAUDE.md "new Date 직접 호출 금지" 정책 부합.
  const current = parseISO(giftDate);
  // §47②: "해당 증여일 전 10년 이내에 동일인으로부터 받은 증여재산가액"
  // boundary = subYears(증여일, 10). 경계일 당일 포함, 전일 제외 (민법 §160②).
  // 수정: differenceInYears(만 연수 절사 버그) → isBefore(일 단위, 경계일 전일 제외).
  const boundary47 = subYears(current, 10);
  const matched: PriorGift[] = [];
  const otherGroupPriorGifts: PriorGift[] = [];
  const deceasedExcludedPriorGifts: PriorGift[] = [];
  const fiveYearExpired: PriorGift[] = [];
  const fullyReducedFarmlandPriorGifts: PriorGift[] = [];
  const warnings: string[] = [];

  for (const gift of priorGifts) {
    // §30의5⑪·§30의6⑤: 조특법 특례 prior (specialTreatmentType 설정)는
    // §47② 일반 합산에서 제외 — 특례 스트림에서 기간무관 별도 합산됨.
    if (gift.specialTreatmentType !== undefined) {
      warnings.push(
        `사전증여 ${gift.giftDate} — 조특법 특례(${gift.specialTreatmentType}) 적용 prior → §47② 일반 합산 제외, 특례 스트림에서 기간무관 합산됨 (§30의5⑪)`,
      );
      continue;
    }

    // 사전증여일이 boundary보다 이전이면 도과(10년 초과) → 제외
    if (isBefore(parseISO(gift.giftDate), boundary47)) continue;

    if (!gift.donor) {
      warnings.push(
        `사전증여 ${gift.giftDate} — 증여자 미입력으로 §47 합산 제외`,
      );
      continue;
    }

    // 10년 안이어도 1999.1.1. 전 증여분은 종전 5년 — 합산·§53 후단 echo 모두에서 뺀다
    const expiredByAddendum = !isWithinSec47Window(gift.giftDate, current);

    if (!isAggregationDonor(gift, currentDonor)) {
      warnings.push(
        isSameDonorGroup(gift.donor, currentDonor)
          ? `사전증여 ${gift.giftDate} (증여자=${gift.donor}) — 이번 증여자와 다른 사람 → §47② 합산 제외, 별개 신고 대상`
          : `사전증여 ${gift.giftDate} (증여자=${gift.donor})는 현 증여자(${currentDonor})와 다른 동일인 그룹 — §47 합산 제외, 별개 신고 대상`,
      );
      if (!expiredByAddendum) otherGroupPriorGifts.push(gift);
      continue;
    }

    if (expiredByAddendum) {
      warnings.push(
        `사전증여 ${gift.giftDate} — 1999.1.1. 전 증여분은 종전 합산기간 5년이 지나 §47② 합산과 §53 공제 한도에서 제외 (${GIFT.AGGREGATION_PERIOD_BEFORE_1999})`,
      );
      fiveYearExpired.push(gift);
      continue;
    }

    // 조특법 §71 전액 감면 농지(과세부분 ㉯ 0) — 합산하는 증여재산가액이 없다. 0원 행으로 합산에 남기면 그 회차 ⑤·⑦이
    //   직전 회차 값(§58)이 된다. 이번 증여가 감면 농지면 호출 전에 `priorRowsForCurrentRound`가 ㉯를 뗀다.
    if (gift.farmlandReductionApplied === true && gift.farmlandTaxablePortion === 0) {
      warnings.push(
        `사전증여 ${gift.giftDate} — 전액 감면 농지 → §47② 합산 제외 (${farmlandAggregationExclusionLawRef(giftDate)})`,
      );
      fullyReducedFarmlandPriorGifts.push(gift);
      continue;
    }

    // 증여자 사망 합산제외 (재산-58·재삼46014-1228): 금번 증여일 전에 그 회차 증여자가
    // 사망하면 사망자 생전 증여재산은 §47② 합산 제외 (동일그룹이라도 사망분만 선별).
    // 사망일 ≥ 금번 증여일(증여 후 사망)은 무효 → 합산 유지.
    if (
      gift.donorDeceasedDate &&
      isBefore(parseISO(gift.donorDeceasedDate), current)
    ) {
      warnings.push(
        `사전증여 ${gift.giftDate} (증여자=${gift.donor}) — 증여자가 금번 증여일 전 사망(${gift.donorDeceasedDate}) → §47② 합산 제외 (재산-58·재삼46014-1228)`,
      );
      deceasedExcludedPriorGifts.push(gift);
      continue;
    }

    matched.push(gift);
  }

  // giftDate 내림차순: 첫 번째가 가장 최근
  matched.sort((a, b) => b.giftDate.localeCompare(a.giftDate));

  // §47② 임계: 「해당 증여일 전」 동일인 10년 이내 증여재산가액 합계가 1천만원 미만이면 가산하지 않음.
  // 임계 미달 시 앞선 날 행을 빼 totalAmount·§58 기납부세액공제(totalComputedTax·priorAddedTaxBase)·
  // §57 세대생략 한도 연계값을 일괄 무력화 (부분 잔존 시 §58에서 미가산분 세액이 공제되는 모순 방지).
  // 같은 날 증여는 같은 과세가액(§47①)이라 임계에 넣지 않고 남긴다.
  const earlierMatched = matched.filter((p) => p.giftDate !== giftDate);
  const rawAggregatedTotal = earlierMatched.reduce(
    (s, p) => s + priorAggregatedValue(p),
    0,
  );
  let belowThresholdExcludedAmount = 0;
  if (rawAggregatedTotal < GIFT.AGGREGATION_THRESHOLD) {
    if (earlierMatched.length > 0) {
      warnings.push(
        `동일인 10년 이내 사전증여 합계 ${rawAggregatedTotal.toLocaleString("ko-KR")}원 < 1천만원 → §47② 미달로 합산 제외 (기납부세액공제·세대생략 한도 연계값 무력화). 그 회차에서 받은 증여재산공제는 §53 후단 10년 한도에 들어가므로 「10년 내 기사용 공제」로 입력해야 합니다.`,
      );
      belowThresholdExcludedAmount = rawAggregatedTotal;
      const sameDay = matched.filter((p) => p.giftDate === giftDate);
      matched.length = 0;
      matched.push(...sameDay);
    }
  }

  const totalAmount = matched.reduce((s, p) => s + priorAggregatedValue(p), 0);
  const totalTaxPaid = matched.reduce((s, p) => s + p.giftTaxPaid, 0);
  const totalComputedTax = matched[0]?.computedTax ?? 0;
  const priorAddedTaxBase = matched[0]?.giftTaxBase ?? 0;

  // §58① 단서 — 가장 최근 합산 회차가 부과제척기간 만료로 부과되지 아니한 회차면 공제 ⑦은 만료 안 된 가장 최근 회차의 ⑦
  //   (같은 증여일 행끼리 만료 표시가 다르면 ⑧·⑫ `giftPriorTimeBarredIssue`가 막는다)
  let timeBarredCreditComputedTax: number | undefined;
  let timeBarredLatestRoundDate: string | undefined;
  let timeBarredSubstituteNeedsMarginal: boolean | undefined;
  if (matched[0]?.giftTaxTimeBarred === true) {
    timeBarredLatestRoundDate = matched[0].giftDate;
    const substitute = matched.find((p) => p.giftTaxTimeBarred !== true);
    timeBarredCreditComputedTax = substitute?.computedTax ?? 0;
    // 대신 쓰는 회차의 ⑦에 이번 합산에 들지 않은 회차(합산기간 밖 drop-out·사망 증여자)가 들어 있으면 그 몫을 뺄 근거가 없다 —
    //   ⑧·⑫ `giftPriorTimeBarredIssue`가 막는다(자동 안분 금지). 판정은 만료 회차가 아니라 대신 쓰는 회차 기준이다.
    timeBarredSubstituteNeedsMarginal =
      substitute !== undefined &&
      (collectDroppedSubPriors(priorGifts, substitute.giftDate, giftDate, currentDonor).length > 0 ||
        collectDeceasedDroppedPriors(priorGifts, substitute.giftDate, giftDate, currentDonor).length > 0 ||
        sameDateDeceasedPriors(priorGifts, substitute.giftDate, giftDate, currentDonor).length > 0);
    warnings.push(
      `사전증여 ${matched[0].giftDate} — 증여세 부과제척기간 만료로 부과되지 아니한 회차라 그 세액은 납부세액공제에서 뺍니다. ` +
        `§47② 합산은 그대로 합니다 (${GIFT.PRIOR_TAX_CREDIT_PROVISO})`,
    );
  }

  // R-6: 재차증여 체인 drop-out 감지 (대법원 97누13146 · 재산세과-421)
  //   직전회차(matched[0])가 그 자신의 사전증여를 합산했고, 그 사전증여가 금번 합산기간에서
  //   탈락한 경우 → matched[0].computedTax는 그 사전증여분을 포함 → 가산재산 산출세액 ⑭은 순증분으로 축소.
  let priorRoundHadDropout = false;
  let droppedSubPrior: PriorGift | undefined;
  let dropoutNeedsDirectInput: DropoutNeedsDirectInput | undefined;
  let marginalPriorComputedTax = totalComputedTax;
  const mostRecent = matched[0];
  if (mostRecent) {
    droppedSubPrior = findDroppedSubPrior(priorGifts, mostRecent.giftDate, giftDate, currentDonor);
    if (droppedSubPrior) {
      priorRoundHadDropout = true;
      dropoutNeedsDirectInput = dropoutPremiseBroken(
        priorGifts,
        droppedSubPrior,
        mostRecent.giftDate,
        giftDate,
        currentDonor,
      );
      marginalPriorComputedTax = Math.max(
        0,
        (mostRecent.computedTax ?? 0) - (droppedSubPrior.computedTax ?? 0),
      );
    }
  }

  // 증여자 사망 합산제외 — 곱셈 안분 marginal (서일46014-11750)
  //   사망으로 §47② 합산에서 빠진 prior가 직전회차(matched[0])에 함께 합산됐던 경우,
  //   ⑧ = 직전회차 ⑦ × 그 회차에 합산된 생존(모)분 가액 전부 / 그 회차에 합산된 부·모 가액 전부.
  //   「모의 증여재산에 상당하는 세액」(서일46014-11750) — 가장 최근 날짜로 한정하지 않는다. R-6 뺄셈과 별개(STEP 6.5 배타).
  //   C4a 가드: 직전회차 본인이 사망자면 matched에서 제외돼 mostRecent 부재 → 분기 미진입.
  let priorRoundHadDeceasedExclusion = false;
  let deceasedMarginalComputedTax = totalComputedTax;
  let deceasedSurvivingPriorAmount = 0;
  let deceasedAggregationDenominator = 0;
  if (mostRecent) {
    const roundShare = deceasedRoundShare(priorGifts, mostRecent.giftDate, giftDate, currentDonor, droppedSubPrior !== undefined);
    if (roundShare) {
      priorRoundHadDeceasedExclusion = true;
      const { survivors, droppedSurvivors } = roundShare;
      deceasedSurvivingPriorAmount = roundShare.living;
      deceasedAggregationDenominator = roundShare.total;
      // 가장 최근 회차가 만료면 그 ⑦을 공제하지 않아 안분도 쓰지 않는다
      const prorationUsed = mostRecent.giftTaxTimeBarred !== true;
      if (prorationUsed && (droppedSurvivors.length > 0 || survivors.some((g) => g.giftDate !== mostRecent.giftDate))) {
        warnings.push(
          `증여자 사망 합산제외 — 가장 최근 회차(${mostRecent.giftDate}) 산출세액을 그 회차에 합산된 증여재산가액 비율로 나눠 ` +
            "생존 증여자의 증여 전부에 해당하는 금액을 공제 대상으로 했습니다(서일46014-11750). 생존 증여자의 앞 증여가 " +
            "2건 이상이거나 합산기간이 지난 증여가 섞인 사안을 직접 다룬 해석은 찾지 못했습니다 — 확인 필요.",
        );
      }
      if (prorationUsed && roundRowsOn(priorGifts, mostRecent.giftDate, giftDate, currentDonor).some(isReducedFarmlandRow)) {
        warnings.push(
          `사전증여 ${mostRecent.giftDate} 감면 농지 회차 — 감면분을 뺀 과세표준·산출세액으로 입력한 값을 사망한 증여자의 증여까지 합산된 ` +
            "가액 비율(감면 농지는 농지가액 전액)로 나눴습니다(서일46014-11750의 비율). 감면 농지와 사망한 증여자의 증여가 함께 합산된 " +
            "사안을 직접 다룬 해석은 찾지 못했습니다 — 확인 필요.",
        );
      }
      deceasedMarginalComputedTax =
        deceasedAggregationDenominator > 0
          ? safeMultiplyThenDivide(
              mostRecent.computedTax ?? 0,
              deceasedSurvivingPriorAmount,
              deceasedAggregationDenominator,
            )
          : (mostRecent.computedTax ?? 0);
    }
  }

  // 겹쳐 쌓이지 않는 합산(R-6 nested) — 뺄셈 대신 재산세과-602 Σ(합산 회차 ⑦ − 그 회차 납부세액공제). 사망 안분 분기가 우선.
  //   「그 회차 납부세액공제」가 맞게 다 들어오지 않으면 종전 뺄셈 값을 두고 ⑧·⑫가 막는다(round_credit — 추정 금지).
  //   탈락 회차 ⑤에 든 더 이른 증여가 입력되지 않아 가릴 수 없으면 그 행 입력을 요구한다(earlier_rows — 계산 미지원 farmland_partial이 우선).
  /** 앞 회차 ⑦을 사망 증여자분 비율로 나눈 증여일 · 그중 나눌 근거가 없는(감면 농지) 증여일 */
  const deceasedShareDates: string[] = [];
  const deceasedShareFarmlandDates: string[] = [];
  let droppedRoundShare: LivingShare | undefined;
  let nestedChainRoundDates: string[] | undefined;
  let nestedChainRoundNetTaxes: RoundNetTax[] | undefined;
  const chainKind =
    mostRecent && droppedSubPrior && !priorRoundHadDeceasedExclusion
      ? droppedRoundChainKind(priorGifts, droppedSubPrior, mostRecent.giftDate, giftDate, currentDonor)
      : undefined;
  // 가장 최근 회차가 만료면 그 ⑦에서 뺀·더한 값은 공제에 쓰지 않는다 — 비율 때문에 막거나 안내하지 않는다
  const roundValueCredited = mostRecent?.giftTaxTimeBarred !== true;
  if (chainKind === "nested") {
    const rounds602 = matched.filter((g) => g.giftTaxTimeBarred !== true);
    nestedChainRoundDates = [...new Set(rounds602.map((g) => g.giftDate))].sort();
    const shared = netTaxesWithLivingShare(roundNetTaxesFor602(rounds602), rounds602, (d) =>
      sameDateDeceasedPriors(priorGifts, d, giftDate, currentDonor),
    );
    nestedChainRoundNetTaxes = shared.netTaxes;
    if (roundValueCredited && shared.sharedDates.length > 0) {
      deceasedShareDates.push(...shared.sharedDates);
      deceasedShareFarmlandDates.push(...shared.farmlandDates);
      warnings.push(roundSumShareWarning(shared.sharedDates));
    }
    if (nestedChainRoundNetTaxes) {
      marginalPriorComputedTax = sumNetTaxes(nestedChainRoundNetTaxes);
      dropoutNeedsDirectInput = undefined;
    } else {
      dropoutNeedsDirectInput = "round_credit";
    }
  } else if (chainKind === "missing_rows" && dropoutNeedsDirectInput === undefined) {
    dropoutNeedsDirectInput = "earlier_rows";
  }

  // 뺄셈 — 직전 회차 전에 사망한 증여자의 증여는 직전 ⑦에 없다(재산-58). 그 증여자 행만 있는 날은 빼지 않고(후보에서 제외),
  //   생존 증여자와 함께 있으면 생존분만 뺀다
  const omittedDates =
    mostRecent && !priorRoundHadDeceasedExclusion
      ? droppedSubPriorCandidates(priorGifts, mostRecent.giftDate, giftDate, currentDonor, true).map((g) => g.giftDate)
      : [];
  /** 탈락 회차 ⑤에 들어 있지만 가장 최근 회차가 합산하지 않은 가액 — 「직전 ⑤ − 탈락 ⑤」를 읽는 곳(명의신탁 판정·상속세 불러오기)이 뺀다 */
  let droppedRoundNotInLatest: PriorAggregationResult["droppedRoundNotInLatest"];
  if (mostRecent && droppedSubPrior && !priorRoundHadDeceasedExclusion) {
    const date = droppedSubPrior.giftDate;
    const roundRows = aggregatedRoundRows(priorGifts, date, giftDate, currentDonor);
    const gone = (g: PriorGift) => g.donorDeceasedDate !== undefined && g.donorDeceasedDate < mostRecent.giftDate;
    const latestDate = parseISO(mostRecent.giftDate);
    const sum = (rows: readonly PriorGift[]) => rows.reduce((s, g) => s + priorAggregatedValue(g), 0);
    const deceased = sum(roundRows.filter(gone));
    const outsideWindow = sum(roundRows.filter((g) => !gone(g) && !isWithinSec47Window(g.giftDate, latestDate)));
    if (deceased + outsideWindow > 0) droppedRoundNotInLatest = { deceased, outsideWindow };

    const computedTax = droppedSubPrior.computedTax ?? 0;
    // 겹쳐 쌓이지 않는 합산은 뺄셈이 아니라 회차별 합(위 602 분기)이다
    droppedRoundShare =
      chainKind === "nested" ? undefined : livingShareOf(roundRows.filter((g) => !gone(g)), roundRows.filter(gone), computedTax);
    if (droppedRoundShare) {
      marginalPriorComputedTax = Math.max(0, (mostRecent.computedTax ?? 0) - droppedRoundShare.netTax);
      if (roundValueCredited && computedTax > 0) {
        deceasedShareDates.push(date);
        if (roundRows.some(isReducedFarmlandRow)) deceasedShareFarmlandDates.push(date);
        warnings.push(droppedShareWarning(date, computedTax, droppedRoundShare));
      }
    }
  }

  // 뒤 회차가 §47② 1천만원 미달로 합산하지 않은 앞 회차 — 그 세액은 뒤 회차 ⑦에 없다(gift-prior-separate-rounds.ts)
  //   ① 가산 회차: 가장 최근 회차가 합산하지 않았으면 더한다. 탈락·사망 보정은 가장 최근 회차가 합산했을 때만 있으므로 겹치지 않는다.
  //   ② 탈락 회차: 가장 최근 탈락 회차가 더 이른 탈락 회차를 합산하지 않았으면 그 몫도 직전 ⑦에서 뺀다(602 경로는 회차별 합이라 해당 없음).
  //      그 회차 전에 사망한 증여자의 행은 직전 ⑦에 든 적이 없어 뺄 몫이 없다(재산-58).
  //      만료된 더 이른 탈락 회차의 세액은 뒤 회차에서 공제된 적이 없어(§58① 단서) 뒤 회차 순세액에 남아 있다 — 빼지 않는다(재산세과-602).
  //   ③ 공제(§58① 단서): 만료된 회차의 세액은 공제에서만 뺀다 — 만료 안 된 행만으로 다시 본다(가장 최근 회차가 만료면 대신 쓰는 회차
  //      기준). 입력 요구도 이쪽만 — 가산재산 산출세액(§71 ㉠)·§58② 분자만 바뀌는 만료 회차 값은 요구하지 않는다(값이 있으면 쓴다).
  const separateBefore = (latest: PriorGift, rows: readonly PriorGift[]) =>
    separateRoundsBefore(priorGifts, latest.giftDate, rows, giftDate, currentDonor);
  const liveRows = matched.filter((g) => g.giftTaxTimeBarred !== true);
  const substitute = mostRecent?.giftTaxTimeBarred === true ? liveRows[0] : undefined;
  const creditLatest = mostRecent?.giftTaxTimeBarred === true ? substitute : mostRecent;
  const credited = creditLatest ? separateBefore(creditLatest, liveRows) : undefined;
  const creditedNet = sumNetTaxes(credited?.netTaxes);
  const added = mostRecent ? separateBefore(mostRecent, matched) : undefined;
  const addedNet = added?.netTaxes ? sumNetTaxes(added.netTaxes) : creditedNet;
  const dropped =
    mostRecent && droppedSubPrior && !priorRoundHadDeceasedExclusion && chainKind !== "nested"
      ? separateBefore(
          droppedSubPrior,
          collectDroppedSubPriors(priorGifts, mostRecent.giftDate, giftDate, currentDonor).filter((g) => g.giftTaxTimeBarred !== true),
        )
      : undefined;
  const droppedNet = sumNetTaxes(dropped?.netTaxes);
  marginalPriorComputedTax = Math.max(0, marginalPriorComputedTax + addedNet - droppedNet);
  // 사망 안분(서일46014-11750)은 가장 최근 회차 ⑦만 나눈다 — 그 회차가 합산하지 않은 앞 회차 세액은 따로 더한다
  const latestRoundTax = priorRoundHadDeceasedExclusion ? deceasedMarginalComputedTax : totalComputedTax;
  if (priorRoundHadDeceasedExclusion) deceasedMarginalComputedTax += addedNet;
  // 대신 쓰는 회차가 §71 감면 농지 회차여도 그 ⑦에서 감면분을 뺀다(가장 최근 회차와 같은 규칙 — `farmlandRoundBasis`)
  const substituteFarmlandBasis =
    substitute && !timeBarredSubstituteNeedsMarginal
      ? farmlandRoundCreditBasis(priorGifts, substitute.giftDate, giftDate, currentDonor)
      : undefined;
  if (substitute && timeBarredCreditComputedTax !== undefined) {
    timeBarredCreditComputedTax = (substituteFarmlandBasis?.computedTax ?? timeBarredCreditComputedTax) + creditedNet;
  } else if (mostRecent && creditLatest === mostRecent && creditedNet !== addedNet) {
    timeBarredCreditComputedTax = latestRoundTax + creditedNet;
  }
  const hasSeparate = [added, dropped, credited].some((x) => x && (x.taxBase > 0 || x.creditDates.length > 0));
  const separateRounds = hasSeparate
    ? {
        added: { netTax: addedNet, taxBase: added?.taxBase ?? 0 },
        dropped: { netTax: droppedNet, taxBase: dropped?.taxBase ?? 0 },
        ...(creditLatest && credited?.netTaxes?.length
          ? {
              creditRounds: [
                ...credited.netTaxes,
                { giftDate: creditLatest.giftDate, computedTax: creditLatest.computedTax ?? 0, priorTaxCredit: 0 },
              ],
            }
          : {}),
      }
    : undefined;
  const sharedDates = [...new Set([added, dropped, credited].flatMap((x) => x?.netTaxes ?? []).filter((r) => r.share).map((r) => r.giftDate))];
  if (sharedDates.length > 0) {
    warnings.push(
      `사전증여 ${sharedDates.sort().join(" · ")} — §47② 1천만원 미만이라 따로 과세된 앞 회차에 이번 증여일 전에 사망한 증여자의 같은 날 ` +
        "증여가 있어, 그 회차의 (산출세액 − 납부세액공제)를 가액 비율로 나눠 생존 증여자분만 계산에 넣었습니다(서일46014-11750의 비율). " +
        "따로 과세된 회차를 직접 다룬 해석은 찾지 못했습니다 — 확인 필요.",
    );
  }
  deceasedShareFarmlandDates.push(...[added, dropped, credited].flatMap((x) => x?.deceasedFarmlandDates ?? []));
  const requiredSeparate = [credited, dropped];
  const separateRoundCreditDates = [...new Set(requiredSeparate.flatMap((x) => x?.creditDates ?? []))].sort();
  const separateRoundCreditMissing = requiredSeparate.some((x) => x !== undefined && x.netTaxes === undefined);
  const separateFarmlandValueDates = [...new Set(requiredSeparate.flatMap((x) => x?.farmlandValueDates ?? []))].sort();
  const separateFarmlandDates = [...new Set(requiredSeparate.flatMap((x) => x?.farmlandDates ?? []))].sort();
  if (separateFarmlandDates.length > 0) {
    warnings.push(
      `사전증여 ${separateFarmlandDates.join(" · ")} 감면 농지 회차 — §47② 1천만원 미만이라 뒤 회차가 합산하지 않은 과세부분의 증여세액을, ` +
        "감면받은 가액을 뺀 과세표준에 세율을 적용해 납부세액공제에 넣었습니다(그 회차 증여재산공제는 과세부분에서 뺀 것으로 봄). " +
        "그 과세부분의 세액을 정한 직접 해석은 찾지 못했습니다 — 확인 필요.",
    );
  }

  // §58② drop-out 가산 과세표준 — 가산 행에 적용된 공제를 뺀다(서일46014-10913 전단 · 법규과-2208 을설). 사망 안분 분기는 resolveEffectivePriorAggregation.
  //   직전 회차 공제(역산) 가운데 가산 행 몫 = 탈락 행 가액을 넘는 부분(상증령 §46①1호 순차 공제)과, 탈락 회차 당시 공제보다
  //   늘어난 부분(한도 인상 등 — 상속증여세과-774·775 사실관계) 중 큰 금액.
  //   0이면 「적용되지 아니한 경우」(10913 후단 · 교재 재재산-610) — 금번 공제 안분은 resolveMarginalPriorAggregation.
  let dropoutPriorAddedTaxBase: number | undefined;
  let dropoutPriorRoundDeduction: number | undefined;
  let dropoutUnappliedDeductionCap: number | undefined;
  if (mostRecent && droppedSubPrior && !priorRoundHadDeceasedExclusion) {
    const droppedSum = collectDroppedSubPriors(priorGifts, mostRecent.giftDate, giftDate, currentDonor).reduce(
      (s, p) => s + priorAggregatedValue(p),
      0,
    );
    dropoutPriorRoundDeduction = droppedSum + totalAmount - (mostRecent.giftTaxBase ?? 0);
    // 탈락 회차 당시 공제 — 그 회차가 합산하지 않은 더 이른 회차의 과세표준은 ⑤에 없으므로 함께 뺀다
    const droppedRoundDeduction =
      droppedSubPrior.giftTaxBase === undefined
        ? droppedSum
        : droppedRoundAggregatedSum(priorGifts, droppedSubPrior, giftDate, currentDonor) -
          droppedSubPrior.giftTaxBase -
          (separateRounds?.dropped.taxBase ?? 0);
    const appliedToAdded = Math.max(0, dropoutPriorRoundDeduction - Math.min(droppedSum, Math.max(0, droppedRoundDeduction)));
    dropoutPriorAddedTaxBase = totalAmount - appliedToAdded;
    if (appliedToAdded === 0) dropoutUnappliedDeductionCap = Math.max(0, dropoutPriorRoundDeduction);
  }

  // 종전에 납부한 할증과세액(상증령 §46의3②) — 사망 증여자분을 산출세액과 같은 비율로 뺀다. 그 회차 전 증여가 뺀 금액은 같은 함수로 구한다.
  //   가장 최근 회차가 만료면 산출세액과 같이 대신 쓰는 회차(`creditLatest`)가 기준이고, 만료 회차의 비율은 쓰지 않는다
  //   (만료 안 된 회차가 대신 쓰이는데 사망분이 있으면 ⑧·⑫가 막는다 — 앞 회차가 뺀 할증을 구할 때는 그 회차 비율로 나눈다)
  const surchargeShare = creditLatest && deceasedRoundShare(priorGifts, creditLatest.giftDate, giftDate, currentDonor, substitute === undefined && droppedSubPrior !== undefined);
  const surcharge: PriorSurcharge = priorSurchargeCredit({
    priorGifts,
    matched,
    giftDate,
    donor: currentDonor,
    latest: creditLatest && {
      giftDate: creditLatest.giftDate,
      aggregatedEarlier: roundAggregatedEarlierConfirmed(priorGifts, creditLatest.giftDate, giftDate, currentDonor),
      ...(surchargeShare ? { living: surchargeShare.living, total: surchargeShare.total } : {}),
    },
    hasDropout: droppedSubPrior !== undefined && creditLatest === mostRecent,
    surchargePaidBefore: (rows, date) => {
      const before = aggregatePriorGiftsForGift(rows, date, currentDonor);
      return {
        all: before.totalAdditionalSurcharge,
        paid: before.paidAdditionalSurcharge ?? before.totalAdditionalSurcharge,
        aggregated: before.matchedPriorGifts.length > 0,
        readDates: before.surchargeReadDates ?? before.matchedPriorGifts.map((g) => g.giftDate),
      };
    },
  });
  const nonParentLinealAmount =
    getDonorGroup(currentDonor) === "B" ? totalAmount : 0;
  const nonParentLinealPre2016Amount =
    getDonorGroup(currentDonor) === "B"
      ? matched
          .filter((p) => p.giftDate < "2016-01-01")
          .reduce((s, p) => s + priorAggregatedValue(p), 0)
      : 0;

  const breakdown: CalculationStep[] = matched.map((p) => ({
    label:
      p.farmlandReductionApplied && p.farmlandTaxablePortion != null
        ? `§47 합산 (${p.giftDate}, 증여자=${p.donor}, ${farmlandAggregationExclusionLawRef(giftDate)} 농지 과세부분 ㉯)`
        : `§47 합산 (${p.giftDate}, 증여자=${p.donor})`,
    amount: priorAggregatedValue(p),
    lawRef: GIFT.AGGREGATION_SAME_PERSON,
  }));

  // 그 회차 §47② 임계를 입력 행만으로 정할 수 없고 그 판정이 세액에 닿을 때(탈락 후보 ⑦ > 0 · 사망 안분 후보 · 합산하지 않았을 수 있는
  //   앞 회차) — ⑧·⑫·칸 노출. 가장 최근 회차와 만료 회차 대신 쓰는 회차가 같은 규칙이다.
  const thresholdUndecidable = (round: PriorGift) =>
    !roundEnteredEarlierMeetsThreshold(priorGifts, round.giftDate, giftDate, currentDonor) &&
    !roundRowsOn(priorGifts, round.giftDate, giftDate, currentDonor).some(isReducedFarmlandRow) &&
    (droppedSubPriorCandidates(priorGifts, round.giftDate, giftDate, currentDonor).some((g) => (g.computedTax ?? 0) > 0) ||
      deceasedDroppedCandidates(priorGifts, round.giftDate, giftDate, currentDonor).length > 0);
  const roundThresholdValueDate =
    mostRecent && ((creditLatest === mostRecent && credited?.undecided) || thresholdUndecidable(mostRecent)) ? mostRecent.giftDate : undefined;
  const extraThresholdValueDates = [
    ...(substitute && (credited?.undecided || thresholdUndecidable(substitute)) ? [substitute.giftDate] : []),
    ...(droppedSubPrior && dropped?.undecided ? [droppedSubPrior.giftDate] : []),
  ];
  const undecidedRoundDates = [...(roundThresholdValueDate ? [roundThresholdValueDate] : []), ...extraThresholdValueDates].filter(
    (date) => roundTaxableValueProblem(priorGifts, date, giftDate, currentDonor) !== undefined,
  );

  // 가장 최근 회차가 §71 감면 농지 회차면 §58에 쓰는 ⑤·⑦에서 감면분을 뺀다. 탈락·사망·만료·따로 합산 회차가 겹치면
  //   빼는 순서를 정할 근거가 없어 입력값 그대로 둔다(⑧·⑫가 판정)
  const farmlandRoundBasis =
    mostRecent && !priorRoundHadDropout && !priorRoundHadDeceasedExclusion && mostRecent.giftTaxTimeBarred !== true && !separateRounds
      ? farmlandRoundCreditBasis(priorGifts, mostRecent.giftDate, giftDate, currentDonor)
      : undefined;
  for (const basis of [farmlandRoundBasis, substituteFarmlandBasis]) {
    if (!basis) continue;
    warnings.push(
      `사전증여 ${basis.giftDate} 감면 농지 회차 — 감면받은 가액 ${basis.excludedValue.toLocaleString("ko-KR")}원을 ` +
        `뺀 과세표준 ${basis.giftTaxBase.toLocaleString("ko-KR")}원·산출세액 ${basis.computedTax.toLocaleString("ko-KR")}원으로 ` +
        `납부세액공제를 계산했습니다(그 회차 증여재산공제는 과세부분에서 뺀 것으로 봄 — 직접 해석은 찾지 못함, 확인 필요)`,
    );
    if (farmlandRoundValue(priorGifts, basis.giftDate, giftDate, currentDonor)?.assumedIncludesReduced) {
      warnings.push(
        `사전증여 ${basis.giftDate} 감면 농지 회차 — 입력한 과세표준 ⑤를 감면분이 든 값으로 보고 계산했습니다. 그 회차 전 10년 안에 ` +
          "조부모 등 다른 직계존속의 증여가 있었으면(이번 증여일 전 10년이 지난 증여 포함) 그 증여를 행으로 넣거나, 그 증여에서 공제받은 금액을 " +
          "감면 농지 행의 「그 회차 전에 이미 쓴 증여재산공제」에 입력하세요 — 확인 필요.",
      );
    }
  }
  // 합산기간이 지난 앞 회차가 섞이면 감면분을 자동으로 빼지 않는다 — 감면분이 든 값으로 확인되면 ⑧·⑫가 막고(`mixedFarmlandRoundTaxBaseIssue`),
  //   어느 쪽인지 확인되지 않으면 알린다. 섞이지 않아도 ⑤가 어느 쪽과도 맞지 않으면(감정평가수수료가 빠진 신고서 값 등) 알린다
  const unverifiedFarmlandBase = () => {
    const value = farmlandRoundValue(priorGifts, mostRecent.giftDate, giftDate, currentDonor);
    if (priorRoundHadDropout) return value?.state !== "excluded";
    // 만료 회차는 감면분을 뺀 ⑤·⑦을 구하지 않아(위 안내 없음) 감면분이 든 값으로 본 경우도 여기서 알린다
    if (mostRecent.giftTaxTimeBarred === true && value?.assumedIncludesReduced) return true;
    return value?.state === "unmatched" && !farmlandBaseIsExcluded(priorGifts, mostRecent.giftDate, giftDate, currentDonor);
  };
  if (
    mostRecent &&
    (mostRecent.computedTax ?? 0) > 0 &&
    roundRowsOn(priorGifts, mostRecent.giftDate, giftDate, currentDonor).some(isReducedFarmlandRow) &&
    unverifiedFarmlandBase()
  ) {
    warnings.push(
      `사전증여 ${mostRecent.giftDate} 감면 농지 회차 — 입력한 과세표준 ⑤·산출세액 ⑦이 감면분을 뺀 값인지 확인되지 않았습니다. ` +
        "그 회차 전 10년 안에 조부모 등 다른 직계존속의 증여가 있었으면 감면 농지 행의 「그 회차 전에 이미 쓴 증여재산공제」를 입력하세요" +
        (mostRecent.giftTaxTimeBarred === true
          ? "(만료 회차라 그 세액은 공제하지 않고, 그때 공제받지 못한 금액을 정하는 데만 씁니다)"
          : ". 신고서 값을 그대로 옮겼으면 감면받은 가액을 뺀 ⑤와 그 산출세액 ⑦로 고치세요(조특법 §71)") +
        " — 확인 필요.",
    );
  }

  return {
    matchedPriorGifts: matched,
    ...(farmlandRoundBasis ? { farmlandRoundBasis } : {}),
    ...(roundThresholdValueDate ? { roundThresholdValueDate } : {}),
    ...(extraThresholdValueDates.length > 0 ? { extraThresholdValueDates } : {}),
    ...(undecidedRoundDates.length > 0 ? { undecidedRoundDates } : {}),
    ...(separateRounds ? { separateRounds } : {}),
    ...(deceasedShareDates.length > 0 ? { deceasedShareRoundDates: [...new Set(deceasedShareDates)].sort() } : {}),
    ...(deceasedShareFarmlandDates.length > 0 ? { deceasedShareFarmlandDates: [...new Set(deceasedShareFarmlandDates)].sort() } : {}),
    ...(omittedDates.length > 0 ? { deceasedOmittedRoundDates: [...new Set(omittedDates)].sort() } : {}),
    ...(droppedRoundShare ? { droppedRoundShare } : {}),
    ...(droppedRoundNotInLatest ? { droppedRoundNotInLatest } : {}),
    ...(separateRoundCreditDates.length > 0 ? { separateRoundCreditDates } : {}),
    ...(separateRoundCreditMissing ? { separateRoundCreditMissing } : {}),
    ...(separateFarmlandValueDates.length > 0 ? { separateFarmlandValueDates } : {}),
    totalAmount,
    totalTaxPaid,
    totalComputedTax: farmlandRoundBasis?.computedTax ?? totalComputedTax,
    ...(timeBarredCreditComputedTax !== undefined
      ? {
          timeBarredCreditComputedTax,
          ...(timeBarredLatestRoundDate !== undefined ? { timeBarredLatestRoundDate, timeBarredSubstituteNeedsMarginal } : {}),
        }
      : {}),
    paidAdditionalSurcharge: surcharge.paid,
    ...(surcharge.readDates ? { surchargeReadDates: surcharge.readDates } : {}),
    ...(surcharge.deceasedExcluded ? { surchargeDeceasedExcluded: true } : {}),
    ...(surcharge.share ? { surchargeShare: surcharge.share } : {}),
    priorRoundHadDropout,
    droppedSubPrior,
    ...(dropoutNeedsDirectInput !== undefined && !priorRoundHadDeceasedExclusion ? { dropoutNeedsDirectInput } : {}),
    ...(nestedChainRoundDates ? { nestedChainRoundDates } : {}),
    ...(nestedChainRoundNetTaxes ? { nestedChainRoundNetTaxes } : {}),
    dropoutPriorAddedTaxBase,
    dropoutPriorRoundDeduction,
    ...(dropoutUnappliedDeductionCap !== undefined ? { dropoutUnappliedDeductionCap } : {}),
    marginalPriorComputedTax: farmlandRoundBasis?.computedTax ?? marginalPriorComputedTax,
    priorRoundHadDeceasedExclusion,
    deceasedMarginalComputedTax,
    deceasedSurvivingPriorAmount,
    deceasedAggregationDenominator,
    priorAddedTaxBase: farmlandRoundBasis?.giftTaxBase ?? priorAddedTaxBase,
    totalAdditionalSurcharge: surcharge.all,
    nonParentLinealAmount,
    nonParentLinealPre2016Amount,
    belowThresholdExcludedAmount,
    otherGroupPriorGifts,
    deceasedExcludedPriorGifts,
    fiveYearExpired,
    fullyReducedFarmlandPriorGifts,
    breakdown,
    warnings,
  };
}

/**
 * 그 회차 ⑦에 이번 증여일 전에 사망한 증여자의 증여가 들어 있을 때 생존분 비율(서일46014-11750) — 없으면 undefined.
 * 그 회차 ⑦에 든 금액: 그 회차 증여일 행은 가액 그대로(감면 농지는 농지가액 전액 — 전액 감면 행도 넣는다), 더 이른 행은 일반 증여
 * 회차면 §71 과세부분 ㉯(농지 회차면 전액).
 * @param hasDropout 탈락 뺄셈이 있는 회차 — 같은 날 사망분은 안분에 넣지 않는다(겹치는 조합은 ⑧·⑫ `giftPriorSameDateIssue`가 막는다)
 */
function deceasedRoundShare(
  priorGifts: readonly PriorGift[],
  roundDate: string,
  giftDate: string,
  currentDonor: GiftDonorRelation,
  hasDropout: boolean,
): { survivors: PriorGift[]; droppedSurvivors: PriorGift[]; living: number; total: number } | undefined {
  const roundRows = aggregatedRoundRows(priorGifts, roundDate, giftDate, currentDonor);
  const deceased = [
    ...collectDeceasedDroppedPriors(priorGifts, roundDate, giftDate, currentDonor),
    ...(hasDropout ? [] : sameDateDeceasedPriors(priorGifts, roundDate, giftDate, currentDonor)),
  ].filter((g) => roundRows.includes(g));
  if (deceased.length === 0) return undefined;
  const farmlandRound = isFarmlandRoundOn(priorGifts, roundDate, giftDate, currentDonor);
  const sum = (rows: readonly PriorGift[]) =>
    rows.reduce(
      (s, g) => s + (g.giftDate === roundDate || farmlandRound ? g.giftAmount : (g.pastRoundTaxablePortion ?? priorAggregatedValue(g))),
      0,
    );
  const current = parseISO(giftDate);
  const survivors = roundRows.filter(
    (g) => isWithinSec47Window(g.giftDate, current) && !(g.donorDeceasedDate && g.donorDeceasedDate < giftDate),
  );
  // 합산기간이 지나 이번에 가산하지 않는 생존분도 그 ⑦에는 있다 — 분모에만 넣는다
  const droppedSurvivors = collectDroppedSubPriors(priorGifts, roundDate, giftDate, currentDonor).filter((g) => !deceased.includes(g));
  const living = sum(survivors);
  return { survivors, droppedSurvivors, living, total: living + sum(deceased) + sum(droppedSurvivors) };
}

// 가산재산 산출세액·과표 보정(사망 안분 / R-6 drop-out / §58① 단서) — gift-prior-effective.ts로 분리(파일 크기 정책)
export { resolveEffectivePriorAggregation, resolveMarginalPriorAggregation, priorGiftCreditEcho } from "./gift-prior-effective";

// ============================================================
// 도출 헬퍼 — wasGenerationSkip 자동 도출 (PriorGift.wasGenerationSkip 미입력 시)
// ============================================================

export function resolveWasGenerationSkip(
  donor: GiftDonorRelation | undefined,
  explicit: boolean | undefined,
): boolean {
  if (explicit !== undefined) return explicit;
  return donor === "grandparent";
}
