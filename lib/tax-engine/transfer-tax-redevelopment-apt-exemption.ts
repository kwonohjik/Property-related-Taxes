/**
 * §166 재개발 분기 — **완공 신축주택(subject="apt") §89①3호가목 비과세 판정** (STEP 0.65 전처리).
 *
 * `transfer-tax.ts`에서 분리했다(800줄 정책 — 2026-09-26 OH-19·OH-48 수정으로 넘칠 지점).
 * 동작은 종전 IIFE와 같고, 바뀐 것은 아래 두 곳뿐이다(각 주석의 🔴).
 *
 * 🔴 **§89①3호가목 비과세 판정 — 2026-08-25 추가 (E3-01).**
 *
 * 재개발 분기는 STEP 1(`checkExemption`)보다 **먼저** return하므로 비과세 판정을 통째로
 * 건너뛰고 있었다. 그런데 `calculateRedevelopmentTax`는 §95③ **12억 초과 안분만** 구현해
 * 두어, 1세대1주택 요건을 갖춘 완공 신축주택이 양도가액 **12억 이하**면 전액 과세되고
 * 12억을 1원 넘기면 안분으로 세액이 0에 수렴하는 **불연속**이 생겼다
 * (실측: 12억 98,241,000원 → 12억+1원 0원).
 *
 * ⚠️ **subject="apt"(완공 신축주택) 전용이다.** 조합원입주권(subject="right") 양도의
 *    비과세는 §89①**4호**이고 그 경로는 `applyOneRightExemption`이 이미 담당한다 —
 *    여기서 §89①3호를 함께 태우면 근거가 다른 두 규정이 겹친다.
 *
 * 주택수 제외 스텝을 함께 태우는 이유: §99의4·§98의9·감면주택 제외가 반영된
 * `exemptionJudgeInput`이라야 일반 주택 경로와 **같은 판정**이 나온다. steps에도 그대로
 * 쌓여 근거가 보인다(일반 경로와 동일한 additive 동작).
 */
import { runHouseCountExclusionStep } from "./transfer-tax-house-exclusion-step";
import { redevLandAptResidenceNotices } from "./transfer-tax-redevelopment-land-apt-notices";
import { redevSuccessorGiftNotices } from "./transfer-tax-redevelopment-successor-gift-notices";
import { judgeOneHouseExemptionFromInput } from "./one-house/judge";
import { prepareRedevAptRentalResidence } from "./transfer-tax-redevelopment-apt-rental-residence";
import { resolveRightSaleSpecialExclusion } from "./one-house/right-sale-special-act-exclusion";
import { rightSalePopDeclineUnconfirmedNotice } from "./one-house/right-sale-special-act-exclusion";
import { withoutDecreePending } from "./transfer-reductions/unsold-hybrid-p5";
import { presaleRightStartDate, type ParsedRates } from "./transfer-tax-helpers";
import {
  resolveRedevAptOneHouseTable2Axis,
  translateRedevAptForHousingJudgment,
} from "./one-house/redev-apt-judgment-input";
import type { CalculationStep, TransferTaxInput, TransferTaxResult } from "./types/transfer.types";

export type RedevHouseCountExclusion = Pick<
  TransferTaxResult,
  "new994Detail" | "unsold989Detail" | "houseCountExclusionDetails" | "specialHouseExclusionDetail"
>;

export function judgeRedevAptOneHouseExemption(
  redevInput: TransferTaxInput,
  steps: CalculationStep[],
  hceGeneralHouseAcquisitionDate: Date | undefined,
  parsedRates: ParsedRates,
  /** 결과 경고 — 토지 출자 원조합원 거주요건 고지(#12)를 싣는다. 미전달이면 고지 없음. */
  warnings?: string[],
): {
  exemptionResult: ReturnType<typeof judgeOneHouseExemptionFromInput> | undefined;
  /** STEP 0.9+0.95 산출물 — `calculateRedevelopmentTax`로 넘긴다 (D4-08). */
  houseCountExclusion: RedevHouseCountExclusion | undefined;
  /**
   * 완공APT **표2·§154① 축** 「1주택」(실제 1주택 ∨ §155 의제 — `resolveRedevAptOneHouseTable2Axis`) — G3-2.
   * 단독신고(`receiveOnlyMode`)에서도 채운다(청산금분 양도일 기준 판정). subject≠"apt"면 undefined.
   */
  oneHouseTable2Axis: boolean | undefined;
  /** 판정이 실제로 본 입력(번역본) — 공용 판정 안내(`oneHouseJudgmentWarnings`)가 같은 술어를 보게 한다. `exemptionResult`와 함께만 채운다. */
  judgeInput?: TransferTaxInput;
} {
  const redev = redevInput.redevelopment;
  if (redev?.subject !== "apt") {
    // 입주권 양도(subject="right")는 §89①4호 판정을 Step A.7이 한다 — 여기서는 그 판정이 「다른 주택」에서 뺀 보유 감면주택
    // (§98·§98의2·§98의5·§99)과 명부 도출 §71의2①(결정 #42)의 명세만 결과 카드에 싣는다(결정 #2). §99의4·§98의9는 입주권 양도에서
    // 효과가 없어 싣지 않는다. §71의2 후보가 모름으로 불성립해 가·나목 결론을 가르면 판정 메뉴와 같은 확인 필요 문장을 경고로 낸다.
    const rightSaleExclusion = redev?.subject === "right" ? withoutDecreePending(resolveRightSaleSpecialExclusion(redevInput)) : undefined;
    const popNotice = redev?.subject === "right" ? rightSalePopDeclineUnconfirmedNotice(redevInput) : undefined;
    if (popNotice) warnings?.push(popNotice);
    return {
      exemptionResult: undefined,
      houseCountExclusion: rightSaleExclusion && rightSaleExclusion.entries.length > 0
        ? { specialHouseExclusionDetail: rightSaleExclusion }
        : undefined,
      oneHouseTable2Axis: undefined,
    };
  }
  /**
   * ⚠️ **청산금 「수령」 단독신고(사례 46 · `receiveOnlyMode`)만 제외한다.**
   *
   * 단독신고의 양도 대상은 신축주택이 아니라 **종전 부동산 일부(청산금 상당분)**이고, 그 비과세는
   * 신축주택 판정이 아니라 **청산금분 양도일(소유권이전 고시일 다음날) 현재 1세대1주택 + 종전주택을
   * 조합에 제공한 때까지의 보유 요건**으로 내린다(부동산거래관리과-380 · 사전-2022-법규재산-1282).
   * 보유 요건은 `exemptionEligibleAtApproval` 자기선언이 담고, 전용 규칙 `applySettlementExemption`
   * (Step A.6)이 판정한다. 여기서 신축주택 보유기간으로 판정을 겹치면 근거가 다른 두 규정이 충돌한다
   * (실측: 사례 46 — 「보유 요건 미충족」 선언인데 신축주택 기준으로는 충족이라 전액 비과세가 되어
   * 안내와 계산이 어긋났다).
   *
   * 🔴 **종전에는 청산금 수령 「동시신고」(사례 47)까지 함께 제외했다** (2026-09-26 · OH-19).
   *    게이트가 `settlementDirection !== "receive"`라 `receiveOnlyMode`를 보지 않았다. 동시신고의
   *    양도 대상에는 **신축주택**(인가전 분·인가후 기존건물분)이 들어 있고, 그 부분은 일반 신축주택과
   *    같이 양도일 현재 §89①3호가목·시행령 §154① 요건으로 판정해야 한다. 판정을 건너뛰자
   *    12억 이하는 신축주택분이 전액 과세되고(실측 10억 54,351,000 · 12억 71,071,000), 12억 초과는
   *    요건 확인 없이 §95③ 안분이 걸렸다(§95③의 대상은 「제89조제1항제3호에 따라 비과세대상에서
   *    제외되는 고가주택」뿐이다). 청산금분은 여전히 `applySettlementExemption`이 청산금분 양도일
   *    축으로 판정한다(L-12) — `applyAptOneHouseExemption`·신축주택 12억 안분이 수령 방향에서는
   *    청산금 분기를 건드리지 않는다.
   */
  const isReceiveOnly = redev.settlementDirection === "receive" && redev.receiveOnlyMode === true;
  /**
   * 🔴 **단독신고도 「표2·§154① 축」은 판정한다** (G3-2 · 2026-10-11).
   *
   * 위 이유로 신축주택 비과세 판정 **결과**는 단독신고에서 쓰지 않는다(`exemptionResult: undefined`).
   * 그러나 청산금분 비과세(Step A.6)가 보는 「청산금분 양도일 현재 1세대1주택」은 §155 의제를 포함한다 —
   * 부동산거래관리과-631(2012.11.20): 청산금을 교부받기 전에 다른 주택을 취득해 「소득세법 시행령」 제155조제1항
   * 일시적 2주택이 된 경우 교부받은 청산금은 같은 영 제154조제1항을 적용받을 수 있다. 단독신고는 ④가 양도일을
   * 청산금분 양도일로 맞추므로 이 입력(`transferDate`·`temporaryTwoHouse`)이 곧 그 날의 사실이다.
   * 그래서 판정 **부산물**(의제 여부 · 주택 수 제외 후 주택 수)만 꺼내고, 단독신고의 steps는 종전대로 남기지 않는다
   * (양도 대상이 신축주택이 아니라 그 산출물이 근거가 되지 않는다). 주택 수 제외 상세는 청산금분 판정의 근거라 싣는다(NH-59).
   */
  const scratchSteps: CalculationStep[] = [];
  const {
    exemptionJudgeInput,
    new994Detail,
    unsold989Detail,
    houseCountExclusionDetails,
    specialHouseExclusionDetail,
  } = runHouseCountExclusionStep(redevInput, isReceiveOnly ? scratchSteps : steps, hceGeneralHouseAcquisitionDate);
  // 🔴 종전에는 `exemptionJudgeInput`만 꺼내고 나머지 셋을 버렸다 — 결과에 실리지 않아
  //   §99의4⑥ 3년 미보유 **추징 경고**(`clawbackWarning`)·농어촌주택 보유기간·
  //   §98의9 `dualExclusionWarning`이 통째로 사라졌다(코드리뷰 D4-08).
  //   적격 미달(isEligible=false)이면 step조차 push되지 않아 근거가 아예 안 남는다.
  //   실측: 같은 사실관계에서 §99의4가 세액을 111,228,857 → 0으로 바꾸는데 카드가 없다.
  const houseCountExclusion: RedevHouseCountExclusion = {
    new994Detail,
    unsold989Detail,
    houseCountExclusionDetails,
    specialHouseExclusionDetail:
      specialHouseExclusionDetail.entries.length > 0 ? specialHouseExclusionDetail : undefined,
  };
  /**
   * `checkExemption`의 유일한 자산 게이트는 `propertyType !== "housing"`이다.
   * 재개발로 **완공된 신축주택**은 소득세법 §94①1호 「건물」이자 §89①3호가목의 「주택」이므로
   * 그 게이트를 통과해야 한다. `redevelopment_apt`는 이 저장소가 §166 분기 라우팅을 위해
   * 쓰는 **내부 자산종류 태그**이지 법령상 자산 구분이 아니다.
   * ⇒ 판정 경계에서만 `housing`으로 번역한다(게이트 자체를 넓히면 §166 데이터가 없는
   *   다른 경로까지 함께 바뀌므로 이 배치의 범위를 넘는다).
   *
   * 🔑 번역(`propertyType`·승계조합원 준공일 기산·거주월수 단일 소스 — OH-48·OH-50)은
   *    `translateRedevAptForHousingJudgment` leaf에 있다(G8-4). 중과 STEP 0.5 ①②도 같은 leaf를 쓴다 —
   *    비과세와 중과 배제가 **같은 입력**을 봐야 한다. 승계조합원의 취득시기가 준공일인 근거는 leaf 주석.
   */
  const translatedForRental = translateRedevAptForHousingJudgment(exemptionJudgeInput);
  // §155⑳ 장기임대주택 거주주택 특례 — 요건이 서면 임대주택을 뺀 주택 수로 판정 · 서지 않으면 되돌린 주택 수로 판정하고 세대 구성 불성립만 거둔다.
  //   청산금 수령 단독신고는 판정 결과를 쓰지 않으므로 적용하지 않는다(Q-3 (a) — 별건).
  const rental = isReceiveOnly
    ? undefined
    : prepareRedevAptRentalResidence(translatedForRental, parsedRates, hceGeneralHouseAcquisitionDate);
  const translatedJudgeInput = rental?.judgeInput ?? translatedForRental;
  const coreResult = judgeOneHouseExemptionFromInput(
    translatedJudgeInput,
    parsedRates.oneHouseSpecialRules,
    presaleRightStartDate(parsedRates),
  );
  const exemptionResult = rental ? rental.finalize(coreResult) : coreResult;
  if (rental) {
    steps.push(...rental.steps);
    warnings?.push(...rental.warnings);
  }
  const oneHouseTable2Axis = resolveRedevAptOneHouseTable2Axis({
    isOneHousehold: exemptionJudgeInput.isOneHousehold,
    // §155⑳이 서면 「1주택으로 보는」 주택이다(영 §159의4) — 판정이 실제로 본 주택 수.
    judgeHousingCount: translatedJudgeInput.householdHousingCount,
    deemedOneHouseBy155: exemptionResult.deemedOneHouseBy155,
  });
  // #12 — 토지 출자 원조합원 완공APT의 거주요건 판정 고지(결론을 가를 때만). 단독신고는 신축주택을 양도하지 않아 아래에서 제외한다.
  if (warnings && !isReceiveOnly) {
    warnings.push(
      ...redevLandAptResidenceNotices(
        exemptionJudgeInput,
        translatedJudgeInput,
        parsedRates.oneHouseSpecialRules.one_house_exemption,
        // 고지는 그 사실을 다른 독법으로 읽어 판정 전체를 다시 돌려도 결론이 같으면 내지 않는다(#32-4).
        (judgeInput) => {
          const r = judgeOneHouseExemptionFromInput(judgeInput, parsedRates.oneHouseSpecialRules, presaleRightStartDate(parsedRates));
          return `${r.isExempt}|${r.isPartialExempt}`;
        },
        // 통산 고지(N3)는 번역부터 다시 한다 — 위 본체와 같이 §155⑳ 준비 → 판정 → 되돌림을 모두 거친다(D-73).
        (preRental) => {
          const rr = prepareRedevAptRentalResidence(preRental, parsedRates, hceGeneralHouseAcquisitionDate);
          const j = judgeOneHouseExemptionFromInput(rr.judgeInput, parsedRates.oneHouseSpecialRules, presaleRightStartDate(parsedRates));
          const r = rr.finalize(j);
          return `${r.isExempt}|${r.isPartialExempt}`;
        },
      ),
    );
  }
  // 증여 승계의 종전주택 거주 통산(사전-2020-법령해석재산-0691) 고지 — 통산 적용(비과세 쪽 정면 해석 없음) · 미확인.
  if (warnings && !isReceiveOnly) warnings.push(...redevSuccessorGiftNotices(exemptionJudgeInput));
  // NH-59 — 단독신고도 주택 수 제외(§99의4·§98의9 등)는 청산금분 비과세의 「1세대1주택」 판정(위 `oneHouseTable2Axis`)을 바꾼다.
  //   그 근거(상세·§99의4⑥ 사후관리 추징 경고)는 결과에 싣는다. 계산 단계(steps)는 종전대로 남기지 않는다.
  if (isReceiveOnly) return { exemptionResult: undefined, houseCountExclusion, oneHouseTable2Axis };
  return { exemptionResult, houseCountExclusion, oneHouseTable2Axis, judgeInput: translatedJudgeInput };
}
