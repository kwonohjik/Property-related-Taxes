/**
 * §166 재개발·재건축 — **Step A~A.8**: 3분할 산출 · §89① 12억 안분 · 비과세 게이트 · §95② 배제.
 *
 * `transfer-tax-redevelopment.ts`의 `calculateRedevelopmentTax`(828줄 단일 함수)에서
 * 분리했다(800줄 정책). **입력 3개·출력 5개**로 이음매가 좁아, 호출부가 구조분해로 받으면
 * 하류 참조가 하나도 바뀌지 않는다 — 무동작 리팩터임을 그 형태가 보장한다.
 *
 * ⚠️ `steps`는 **호출부 배열을 그대로 받아 push**한다(반환하지 않는다) — 종전 순서를 지키기 위함이다.
 */
import { runRedevelopment } from "./redevelopment";
import type { SuccessorEstimateInput } from "./redevelopment-successor";
import type { SuccessorBurdenedGiftEstimateInput } from "./redevelopment-successor";
import { resolveConversionDenominatorAtTransfer } from "./transfer-tax-expropriation-valuation";
import {
  resolveHighValueHouseThreshold,
  formatHighValueThresholdLabel,
  resolveHighValuePriceCheck,
} from "./one-house/threshold";
import { resolveSurchargeApplication, noRosterSurchargeFallbackNotice } from "./transfer-tax-surcharge-predicate";
import { SURCHARGE_HOUSEHOLD_LABEL } from "./transfer-tax-surcharge-predicate";
import { CRISIS_SUCCESSOR_RIGHT_ORIGIN_NOTICE, crisisOriginNotice } from "./multi-house-surcharge-crisis-origin";
import { isMultiHouseLthdExclusionEra } from "./data/lthd-multi-house-exclusion-era";
import {
  applyLthdExclusion,
  applyHighValueAllocation,
  applySettlementExemption,
  applyOneRightExemption,
  applyAptOneHouseExemption,
  applyRental97LthdSpecial,
  oneRightHighValueBase,
  naDisposalDelayEraNotice,
} from "./transfer-tax-redevelopment-transforms";
import { evaluateRental97Lthd } from "./transfer-reductions/rental-97-router";
import { shouldApplyRental973Special } from "./transfer-tax-lthd-rental97";
import {
  resolveOneHouseAtSettlementSale,
  settlementHighValueThreshold,
  SETTLEMENT_ONE_HOUSE_UNDETERMINED_WARNING,
  aptSettlementExclusion,
} from "./transfer-tax-redevelopment-settlement";
import { redevUsesTable2 } from "./redevelopment-lthd";
import { LTHD_TABLE2_UNSUPPORTED_NOTICE, resolveLthdTable2Era } from "./data/lthd-table2-era";
import { oneRightInputAfterSpecialActExclusionOf } from "./one-house/right-sale-special-act-exclusion";
import { settlementRightsValueBase, oneRightSharedOwnershipNotice } from "./transfer-tax-redevelopment-shared-ownership";
import { oneRightLandContributionNotices } from "./transfer-tax-redevelopment-land-right";
import {
  resolveOneRightHighValueThreshold,
  oneRightHighValueEraNotice,
} from "./data/one-right-high-value-era";
import { oneRightRequirementEraNotices } from "./data/one-right-requirement-era";
import type { MultiHouseSurchargeResult } from "./types/multi-house-surcharge.types";
import { REDEVELOPMENT, TRANSFER } from "./legal-codes";
import { isLthdExclusionClause4Era } from "./legal-codes/transfer-lthd-exclusion";
import { lthdExclusionLabel } from "./legal-codes/transfer-lthd-exclusion";
import { lthdExclusionBasis } from "./legal-codes/transfer-lthd-exclusion";
import type {
  TransferTaxInput,
  RedevelopmentResult,
  CalculationStep,
} from "./types/transfer.types";
import type { TransferBurdenedGiftBreakdown } from "./types/transfer-burdened-gift.types";
import { redevEnteredExpense } from "./transfer-tax-aggregate-display-echo";
import { burdenedGiftPerAssetTotals } from "./burdened-gift-totals";
import type { ParsedRates } from "./transfer-tax-helpers";

export function runRedevelopmentGainSteps(
  input: TransferTaxInput,
  parsedRates: ParsedRates,
  steps: CalculationStep[],
  /** 실제 보유 주택 수 1 — §95⑤·12억 판정 축. */
  isOneHouseSingle: boolean,
  /**
   * 표2·§154① 축 「1주택」 = 실제 1주택 ∨ §155 의제 (G3-2) — LTHD 표2 · §97의4① 단서 · 청산금 수령분 비과세.
   * 「소득세법 시행령」 §159의4 괄호가 의제 1주택을 포함한다. 일반 경로 F10과 같은 분리.
   */
  isOneHouseForTable2: boolean,
  lthdSpecialNotice: string | undefined,
  multiHouseSurchargeResult: MultiHouseSurchargeResult | undefined,
  /** §89①3호가목 비과세 판정 결과 — `opts.exemptionResult`(subject="apt" 전용). 마스킹에만 쓴다. */
  exemptionResult: { isExempt: boolean; isPartialExempt: boolean; exemptReason?: string } | undefined,
  /**
   * 부담부증여 §159 명세 — 이 분기가 메인 파이프라인을 조기 이탈하므로 상류에서 받아야 한다.
   *
   *   · 채무비율 B/C 원값(`debtFraction`) → §166 β 스케일 (`redevelopment-burdened-gift.ts`)
   *   · 12억 비교·안분 분모 → `input.burdenedGiftDenominator`(= 증여가액 C)
   *
   * 미제공이면 종전과 동일하게 동작한다(일반 양도 · additive).
   */
  burdenedGift?: TransferBurdenedGiftBreakdown,
) {
  // ─ Step A: redevelopment orchestrator 호출 ─
  const redevRaw: RedevelopmentResult = runRedevelopment({
    redevelopment: input.redevelopment!,
    acquisitionDate: input.acquisitionDate,
    transferDate: input.transferDate,
    transferPrice: input.transferPrice,
    actualAcquisitionPrice: input.useEstimatedAcquisition ? undefined : input.acquisitionPrice,
    useEstimatedAcquisition: input.useEstimatedAcquisition ?? false,
    isOneHouseSingle: isOneHouseForTable2,
    residencePeriodMonths: input.residencePeriodMonths,
    priorHouseResidenceMonths: input.redevelopment!.priorHouseResidenceMonths,
    newHouseResidenceMonths: input.redevelopment!.newHouseResidenceMonths,
    carriedResidenceMonths: input.carryoverRateResidence?.building,
    isSuccessorRightToMoveIn: input.isSuccessorRightToMoveIn,
    ...(burdenedGift ? successorBurdenedGiftEstimateOf(input, burdenedGift) : successorEstimateOf(input)),
    ownershipRatio: input.ownershipRatio,
    isUnregistered: input.isUnregistered,
    debtFraction: burdenedGift
      ? { debt: burdenedGift.assumedDebtAmount, valuation: burdenedGift.giftValuation.max }
      : undefined,
    // 기준시가 모드(§159①1호 괄호) — 인가 전 분 필요경비는 개산공제다. base = §159 안분 취득가액(= 취득시 기준시가 × 채무비율).
    ...(burdenedGift?.acquisitionMethodUsed === "standard_price"
      ? { burdenedGiftStdLumpBase: burdenedGiftPerAssetTotals(burdenedGift).acquisitionPrice }
      : {}),
    // 이월과세 A의 증여세 상당액(§97의2①3호) — 채무비율 안분 후·한도 전 값을 인가 전 분 필요경비에 얹는다(한도는 split이 적용). §159 STEP 5.7의 슬롯 한도는
    // 이 분기를 모르므로(인가 전 분 취득가액이 토지 슬롯에 있고 양도가액은 건물 슬롯에 몰려 있다) `applied`가 아니라 안분 값(`apportioned`)을 받는다.
    ...(burdenedGift?.carryoverGiftTax !== undefined
      ? { carryoverGiftTaxExpense: burdenedGift.carryoverGiftTax.apportioned }
      : input.carryoverGiftTaxExpense !== undefined
      ? { carryoverGiftTaxExpense: input.carryoverGiftTaxExpense } // 비부담부증여 이월과세 A — 증여세 상당액 그대로(안분이 없다)
      : {}),
  });

  // 부담부증여 승계조합원이 개산공제를 썼으면 차감되지 않은 지출을 입력값(채무비율 곱하기 전)으로 고지한다.
  const successor = redevRaw.successorMemberDetail;
  if (successor?.burdenedGiftExpense?.swap?.chosen === "estimated") successor.notDeductedExpense = redevEnteredExpense(input);

  /**
   * ─ Step A.45: §89①3호가목 **전액 비과세** (완공 신축주택 전용) — 2026-08-25 신설 (E3-01) ─
   *
   * 판정은 `transfer-tax.ts` STEP 0.65가 일반 주택 경로와 **같은 `checkExemption`**으로 내려
   * `opts.exemptionResult`로 넘긴다. 여기서는 그 결과를 마스킹에만 쓴다(판정 이중화 금지).
   * subject="right"(조합원입주권)는 §89①**4호**이고 Step A.7 `applyOneRightExemption`이 담당하므로
   * 호출부가 undefined를 넘긴다 — 이 블록은 no-op이 된다.
   */
  const aptExemption =
    input.redevelopment!.subject === "apt" ? exemptionResult : undefined;
  const redevAfterExemption = applyAptOneHouseExemption(
    redevRaw,
    input.redevelopment!,
    aptExemption?.isExempt === true,
  );
  if (redevAfterExemption.aptOneHouseExemptionApplied) {
    // 기준금액은 **양도일** 시점 값이다(G-5 · OH-63) — 9억 시기 양도에 「≤ 12억」을 적으면 산식이
    // 자기 값을 만들지 못한다. 수령 방향은 청산금분을 Step A.6이 따로 판정한다(OH-19).
    const exemptThresholdLabel = formatHighValueThresholdLabel(
      resolveHighValueHouseThreshold(input.transferDate),
    );
    const exemptScope =
      input.redevelopment!.settlementDirection === "receive"
        ? "신축주택분(인가전 분·인가후 기존건물분) 비과세 — 청산금 수령분은 청산금분 양도일 기준으로 별도 판정"
        : "전액 비과세";
    steps.push({
      label: "1세대1주택 비과세",
      formula:
        `§89①3호 가목 — ${aptExemption?.exemptReason ?? "1세대1주택 요건 충족"} + ` +
        `양도가액 ${input.transferPrice.toLocaleString("ko-KR")} ≤ ${exemptThresholdLabel} → ${exemptScope}`,
      amount: 0,
      legalBasis: REDEVELOPMENT.GAIN_BASE,
    });
  }

  // ─ Step A.5: STEP 3 (12억 안분) — §95③·시행령 §160 ─
  // 1세대1주택 + 양도가액 > 12억 시: 분기별 양도차익·LTHD 를 taxableRatio 비례 축소.
  // 그 외: redevRaw.total 그대로 사용 (사례 44 회귀 0).
  //
  // 🔴 **트리거가 `isOneHouseSingle`(세대 주택수 1)에서 `checkExemption` 판정으로 바뀌었다**
  //    (2026-08-25 — E3-01). 종전에는 §154① 보유·거주 요건도, §91① 미등기 배제도 보지 않고
  //    「세대 주택수 1」만으로 안분을 걸었다. 그러면 12억 **이하**에서는 비과세가 없는데
  //    12억 **초과**에서는 요건 무검증 안분이 걸리는 모순이 생긴다.
  //
  // 🔴 **subject="right"는 이 경로를 아예 타지 않는다** (2026-08-25 — E3-03).
  //    조합원입주권의 12억 안분은 §89①4호 **각 목 외의 부분 단서**이고, 그 요건 판정과 안분은
  //    Step A.7 `applyOneRightExemption`이 전담한다. 종전에는 여기서 `isOneHouseSingle`
  //    (= 세대 주택수 1)만으로 **apt용 안분**이 걸려, §89①4호 요건을 하나도 충족하지 못한
  //    세대에도 과세대상 양도차익이 1/5 수준으로 깎였다
  //    (실측: 15억·주택1채 → 479,638,500 → 70,485,800 · Δ 409,152,700 과소).
  /**
   * 🔴 **12억 비교·안분 분모는 부담부증여에서 「양도가액」이 아니다** (2026-09-08 · D-2).
   *
   * 부담부증여에서 `input.transferPrice`는 §159가 안분한 **채무액 B**다. 그 값으로 12억을
   * 재면 문턱이 `1/r`배로 올라가 **고가주택 판정 자체가 빠진다** — 24억 물건을 채무 6억으로
   * 부담부증여하면 6억 ≤ 12억이라 안분이 걸리지 않는다.
   *
   * 일반 경로(`transfer-tax-exemption.ts` 7곳)는 이미 `burdenedGiftDenominator`(= 증여가액 C,
   * 국세청 해석례 5건 기반 해석 B)를 같은 우선순위로 쓴다. 재개발 경로만 배선이 없었다.
   *
   * ⚠️ **비교와 안분이 반드시 같은 값이어야 한다** — 다르면 「12억을 넘는다」고 판정해 놓고
   *    다른 분모로 나누는 모순이 된다. 그래서 한 상수로 뽑아 두 곳에 함께 쓴다.
   *
   * 🔴 **지분 모드의 분모는 물건 전체 가액이다** (G3-1 · 「소득세법 시행령」 제156조제1항·제160조제1항).
   *
   * 종전에는 부담부증여가 아니면 `input.transferPrice`(= 지분 양도가액)를 썼다. 그런데 고가 **판정**
   * (`aptExemption.isPartialExempt` ← `checkExemption`)은 `burdenedGiftDenominator ??
   * totalPropertyTransferPrice ?? transferPrice`로 물건 전체를 본다 — 한 계산 안에서 판정 분모와
   * 안분 분모가 달라, 20억 물건의 50% 지분이면 (10억 − 12억) / 10억 = **−0.2**로 안분되어 세액이
   * 0이 됐다(30억이면 (15억 − 12억) / 15억 = 0.2로 과소).
   *
   * 같은 영 제156조제1항은 일부가 타인 소유인 경우 고가주택 판정을 타인 소유부분을 포함한 물건 전체
   * 가액으로 하고, 제160조제1항 후단은 12억에 양도 부분의 비율을 곱해 안분하게 한다 — 50% 지분이면
   * (10억 − 6억) ÷ 10억 = (20억 − 12억) ÷ 20억 = 0.4다.
   *
   * 판정과 **같은 leaf**(`resolveHighValuePriceCheck`)를 쓴다 — 인라인으로 다시 쓰면 분모가 또 갈린다.
   * 청산금 수령분(`settlement.ts` `settlementRightsValueBase`)·입주권(`transforms.ts` `oneRightHighValueBase`)의 지분 모드
   * 12억 기준도 같은 물건 전체 기준이다(#11 · 2026-10-11 사용자 결정 A) — 각자의 leaf가 정한다.
   */
  const highValueBase = resolveHighValuePriceCheck(input);
  // G-5: 기준금액은 **양도일** 시점 값이다(6억/9억/12억). 판정과 안분이 같은 값을 봐야 한다 —
  //      `aptExemption` 경로는 메인 판정(`checkExemptionCore`)이 이미 시점 함수를 쓰므로,
  //      안분(`applyHighValueAllocation`)도 같은 양도일로 풀지 않으면 과거 양도분에서
  //      `taxableRatio`가 음수가 된다.
  const highValueThreshold = resolveHighValueHouseThreshold(input.transferDate);
  /**
   * 🔴 **완공APT 청산금 수령 방향은 청산금분을 여기서 안분하지 않는다** (L-12, 2026-09-28).
   * 청산금분은 종전주택 일부의 양도로 권리가격·청산금분 양도일 기준으로 Step A.6이 따로 판정한다
   * (서면-2016-법령해석재산-2705 질의2). 단독신고(`receiveOnlyMode`)는 신축주택분이 없어
   * 이 단계 자체가 대상이 아니다 — 종전에는 청산금 수령액(= 단독신고의 양도가액)으로 12억을 쟀다.
   */
  const settlementJudgedSeparately =
    input.redevelopment!.subject === "apt" && input.redevelopment!.settlementDirection === "receive";
  const isHighValue = aptExemption
    ? aptExemption.isPartialExempt === true
    : input.redevelopment!.subject !== "right" &&
      input.redevelopment!.receiveOnlyMode !== true &&
      isOneHouseSingle &&
      highValueBase > highValueThreshold;
  const allocated: RedevelopmentResult = isHighValue
    ? applyHighValueAllocation(
        redevAfterExemption,
        highValueBase,
        input.redevelopment!,
        input.transferDate,
        settlementJudgedSeparately,
        input.residencePeriodMonths,
      )
    : redevAfterExemption;

  if (isHighValue && allocated.highValueAllocation) {
    const ha = allocated.highValueAllocation;
    steps.push({
      label: `1세대1주택 ${formatHighValueThresholdLabel(highValueThreshold)} 초과 과세대상 양도차익 안분`,
      formula: (() => {
        // 분모가 둘 이상이면 어느 값인지 적는다 — 산식이 자기 값을 만들어야 한다(부담부증여 > 지분 > 단독).
        const baseLabel =
          input.burdenedGiftDenominator !== undefined
            ? "증여가액"
            : highValueBase === input.transferPrice
              ? "양도가액"
              : "물건 전체 양도가액";
        // 수령 방향은 신축주택분만 안분한다(청산금분은 Step A.6) — 산식이 자기 값을 만들도록 같은 합을 적는다.
        const gainLabel = settlementJudgedSeparately
          ? `신축주택분 양도차익 ${(redevRaw.preApproval.gain + redevRaw.postApprovalExistingHouse.gain).toLocaleString("ko-KR")}`
          : `전체 양도차익 ${redevRaw.total.gain.toLocaleString("ko-KR")}`;
        return `${gainLabel} × (${baseLabel} ${highValueBase.toLocaleString("ko-KR")} - ${formatHighValueThresholdLabel(highValueThreshold)}) / (${baseLabel} ${highValueBase.toLocaleString("ko-KR")}) = ${ha.taxableGain.toLocaleString("ko-KR")} (비과세분 ${ha.nontaxableGain.toLocaleString("ko-KR")})`;
      })(),
      amount: ha.taxableGain,
      legalBasis: REDEVELOPMENT.REDEV_HIGH_VALUE_ALLOCATION,
    });
  }

  // ─ Step A.6: 완공APT 청산금 수령분 1세대1주택 비과세·고가 안분 (L-12) ─
  // 판정: 청산금분 양도일(소유권이전 고시일 다음날) 현재 1세대1주택 + 조합 제공 시까지 보유 요건
  //       (부동산거래관리과-380 · 사전-2022-법규재산-1282). 고가 여부는 권리가격, 고가면 §160① 안분
  //       (서면-2016-법령해석재산-2705 질의2). 단독신고·동시신고 모두 대상.
  const redev: RedevelopmentResult = applySettlementExemption(
    allocated,
    input.redevelopment!,
    input,
    isOneHouseForTable2,
  );
  const settlementThresholdLabel = formatHighValueThresholdLabel(settlementHighValueThreshold(input));
  // 공유지분이면 비교·안분 권리가격은 물건 전체다(#11) — 산식이 자기 값을 만들도록 어느 값인지 적는다.
  const settlementRightsLabel =
    input.redevelopment!.rightsValueWhole !== undefined && input.redevelopment!.rightsValueWhole > 0
      ? "물건 전체 권리가액"
      : "권리가액";
  const settlementSaleDateLabel = (input.redevelopment!.settlementSaleDate ?? input.transferDate)
    .toISOString()
    .slice(0, 10);

  if (redev.settlementExemptionApplied) {
    const exemptedGain = redev.exemptedGain ?? 0;
    const exemptedLthd = redev.exemptedLthd ?? 0;
    steps.push({
      label: "청산금 수령분 1세대1주택 비과세 차감",
      formula:
        `양도차익 ${exemptedGain.toLocaleString("ko-KR")} + 장기보유특별공제 ${exemptedLthd.toLocaleString("ko-KR")} 합산 제외 ` +
        `(청산금분 양도일 ${settlementSaleDateLabel} 현재 1세대1주택 + 종전주택 보유 요건 충족 · ` +
        `${settlementRightsLabel} ${settlementRightsValueBase(input.redevelopment!).toLocaleString("ko-KR")} ≤ ${settlementThresholdLabel} — ` +
        `${REDEVELOPMENT.REDEV_SETTLEMENT_ONE_HOUSE_RULING} · ${REDEVELOPMENT.REDEV_SETTLEMENT_SALE_DATE_RULING})`,
      amount: -(exemptedGain - exemptedLthd),
      legalBasis: REDEVELOPMENT.ONE_HOUSE_REQUIREMENT,
    });
  }
  if (redev.settlementHighValueAllocation) {
    const sh = redev.settlementHighValueAllocation;
    steps.push({
      label: `청산금 수령분 ${settlementThresholdLabel} 초과 과세대상 양도차익 안분`,
      formula:
        `청산금분 양도차익 ${sh.gainBeforeAllocation.toLocaleString("ko-KR")} ` +
        `× (${settlementRightsLabel} ${sh.rightsValue.toLocaleString("ko-KR")} - ${settlementThresholdLabel}) / (${settlementRightsLabel} ${sh.rightsValue.toLocaleString("ko-KR")}) ` +
        `= ${sh.taxableGain.toLocaleString("ko-KR")} ` +
        `(비과세분 ${sh.nontaxableGain.toLocaleString("ko-KR")}) — 청산금분 양도일 ${settlementSaleDateLabel} 현재 1세대1주택 · ` +
        `${REDEVELOPMENT.REDEV_SETTLEMENT_HIGH_VALUE_RULING}`,
      amount: sh.taxableGain,
      legalBasis: REDEVELOPMENT.REDEV_HIGH_VALUE_ALLOCATION,
    });
  }
  // 판정 불가(청산금분 양도일 ≠ 양도일 + 그 날 1주택 여부 미입력) — 비과세 미적용을 알린다.
  const settlementWarning =
    settlementJudgedSeparately &&
    aptSettlementExclusion(input.redevelopment!, input.transferDate) === undefined &&
    input.redevelopment!.exemptionEligibleAtApproval === true &&
    resolveOneHouseAtSettlementSale(input, isOneHouseForTable2) === undefined
      ? SETTLEMENT_ONE_HOUSE_UNDETERMINED_WARNING
      : undefined;

  // ─ Step A.7: 사례 36 §89①4호 가목 1세대1입주권 비과세 게이트 ─
  // 트리거: subject="right" + exemptionEligibleAtApproval=true + householdHousingCount=0
  //         + householdRightCount=1 + isOneHousehold=true
  // - 12억 이하: 전액 비과세 (3분기 gain/lthd 모두 0 → 산출세액 0)
  // - 12억 초과: §89①4호 각 목 외의 부분 단서 안분 (taxableRatio 적용 후 비과세분 마스킹)
  // subject="right" 가드 — 사례 44~48 (apt) 경로 영향 0 (회귀 안전)
  //
  // 🔑 조특법상 소유주택으로 보지 않는 보유 감면주택(§98·§98의2·§98의5·§99)은 가·나목의 「다른 주택」에서 뺀다 — 판정 메뉴 route와
  //    같은 함수다(결정 #2). 빼는 것은 **이 판정에 넘기는 복사본**뿐이라 `isOneHouseSingle`(표2·12억 축)은 원본 주택 수를 그대로 본다.
  const redevAfterRightRaw: RedevelopmentResult = applyOneRightExemption(
    redev,
    input.redevelopment!,
    input.redevelopment!.subject === "right" ? oneRightInputAfterSpecialActExclusionOf(input) : input,
  );

  // ─ Step A.8: §95② 장기보유특별공제 배제 ─
  //
  // 「소득세법」 §95② — 「"장기보유 특별공제액"이란 제94조제1항제1호에 따른 자산(**제104조제3항에
  // 따른 미등기양도자산**과 **같은 조 제7항 각 호에 따른 자산은 제외한다**)으로서 …」
  // 재개발 신축주택(완공 APT)은 §94①1호 자산(건물)이라 이 괄호가 그대로 걸린다.
  //
  // ⚠️ **일반 경로의 배제(`transfer-tax-lthd.ts` L-0·L-1)를 타지 않는다** — 재개발은 LTHD를
  //    `runRedevelopment`가 **분기별로** 산정해 넘기므로 배제가 자동으로 따라오지 않는다.
  //    그래서 여기서 직접 건다.
  //
  // 🔴 **괄호는 둘을 배제하는데 종전에는 하나만 걸었다** (2026-08-25 — E2-04).
  //    트리거가 `isSurchargeApplied`(§104⑦) 하나뿐이라 **미등기양도자산(§104③)에도 LTHD가
  //    그대로 차감**됐다. 미등기를 켜면 세율(70%)·기본공제(0)는 정상으로 바뀌므로 화면상
  //    「반영됐다」처럼 보여 결함이 드러나지 않았다(실측 산출세액 112,840,000원 과소).
  //    일반 경로는 L-0에서 `isUnregistered`를 가장 먼저 보고 `exclusionReason: "unregistered"`를
  //    반환한다 — **사유 우선순위도 그쪽에 맞춘다**(미등기가 중과보다 앞).
  //
  // 🔑 **분기 3개와 합계를 함께 0으로** 만든다. 합계만 0으로 두면 결과 화면이
  //    「공제 0인데 분기엔 값이 있다」로 어긋난다(memory `feedback_engine_result_display_drift`).
  const surchargeApplication = resolveSurchargeApplication(
    input,
    multiHouseSurchargeResult,
    parsedRates.surchargeSpecialRules,
  );
  // 명부 없이 원시 플래그로 중과를 건 경우의 「확인 필요」 고지 — 일반 경로와 같은 leaf. 전액 비과세면 세액이 0이라 싣지 않는다.
  const surchargeFallbackNotice = exemptionResult?.isExempt
    ? undefined
    : noRosterSurchargeFallbackNotice({
        houses: input.houses,
        rosterOnPrimaryAsset: input.rosterOnPrimaryAsset, // SR1225-79
        householdHousingCount: input.householdHousingCount,
        presaleRights: input.presaleRights,
        multiHouseSurchargeResult,
        isSurchargeApplied: surchargeApplication.isSurchargeApplied,
      });
  // SR1225-38 — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9·10) 확인 필요. 명부 있는 경로는 `redevCalcSurchargeNotices`가 판정 경고로 싣는다(여기서는 fallback만 — 일반 경로와 같은 조건).
  const surchargeCrisisOriginNotice =
    !multiHouseSurchargeResult && !exemptionResult?.isExempt && surchargeApplication.crisisOriginBar && surchargeApplication.isRateSurchargeApplied
      ? crisisOriginNotice(surchargeApplication.crisisOriginBar)
      : !multiHouseSurchargeResult && !exemptionResult?.isExempt && surchargeApplication.crisisSuccessorRightOrigin
        ? CRISIS_SUCCESSOR_RIGHT_ORIGIN_NOTICE // SR1225-55 — 결정 Q-32
        : undefined;
  const lthdExcludedByUnregistered = input.isUnregistered === true;
  // §95② 괄호가 다주택을 담던 시기에만 — 일반 경로 L-1과 같은 leaf(E-14n · 2018.4.1. 전 양도분은 배제 없음).
  const lthdExcludedBySurcharge =
    surchargeApplication.isSurchargeApplied && isMultiHouseLthdExclusionEra(input.transferDate);
  const lthdExclusionReason: "unregistered" | "multi_house_surcharge" | undefined =
    lthdExcludedByUnregistered
      ? "unregistered"
      : lthdExcludedBySurcharge
        ? "multi_house_surcharge"
        : undefined;
  const redevAfterLthdExclusion: RedevelopmentResult = lthdExclusionReason
    ? applyLthdExclusion(redevAfterRightRaw)
    : redevAfterRightRaw;

  /**
   * ─ Step A.8b: 조특법 §97의3①·§97의4① **장기보유특별공제 특례** ─
   *
   * 두 조문은 감면세액이 아니라 **LTHD 공제율 자체**를 바꾼다. 종전에는 이 분기가
   * `calcLongTermHoldingDeduction`(정상 경로의 특례 반영 지점)을 부르지 않아 선택해도
   * 계산에 반영되지 않았다(CB-02·D5-05는 고지만 했다).
   *
   * 결합 규칙이 따로 필요하지 않다는 근거는 `applyRental97LthdSpecial` 헤더에 적었다 —
   * §97의3은 임대분에 **고정 70%**라 보유기간이 개입하지 않고, §97의4는 **가산**이라
   * 분기별 합과 전체 적용이 같은 값이다.
   *
   * ⚠️ LTHD가 배제된 경우(미등기 §95② 괄호·다주택 중과)에는 적용하지 않는다 — 배제를
   *   특례가 되살리면 §95②의 배제 문언이 무력화된다.
   */
  let rental97Special = lthdExclusionReason
    ? undefined
    : evaluateRental97Lthd(input.reductions, {
        transferDate: input.transferDate,
        acquisitionDate: input.acquisitionDate,
        // PR-B — 대통령령 제29241호 부칙 §2②2호(2018.9.13. 이전 매매계약·계약금) 판정 축. 세액감면 경로(`calcReductions`)와 같은 자산 매매계약일.
        contractDate: input.assetContractDate,
        stdPriceAtAcquisition: input.standardPriceAtAcquisition,
        // G-7 Q-6 a — 조합원입주권의 안분 D는 관리처분계획 인가일 기준시가(§97의3 카드 칸)다. 자산의 양도일 기준시가로 폴백하지 않는다
        //   (⑧·⑫가 카드 칸을 요구한다 — `rental973RightToMoveInBlockReason`).
        stdPriceAtTransfer: input.redevelopment?.subject === "right" ? undefined : input.standardPriceAtTransfer,
      });
  // §97의4① 단서 — LTHD 표2와 같은 leaf(분리 거주 입력·인가일 요건 강등·승계 분기) (E-4).
  const table2ActiveForRedev = redevUsesTable2({
    redevelopment: input.redevelopment!,
    isOneHouseSingle: isOneHouseForTable2,
    residencePeriodMonths: input.residencePeriodMonths,
    carriedResidenceMonths: input.carryoverRateResidence?.building,
    isSuccessorRightToMoveIn: input.isSuccessorRightToMoveIn,
    transferDate: input.transferDate,
  });
  let redevAfterRight: RedevelopmentResult = redevAfterLthdExclusion;
  if (
    rental97Special?.isEligible &&
    rental97Special.effectCategory === "long_term_holding_special" &&
    rental97Special.overrideRate !== undefined
  ) {
    // §97의3 — 임대분 70% 대체. 단, 일반 공제액(3분기 합계)이 더 크면 적용하지 않는다(PR-B #1 —
    //   조특법 §97의3③ 신청 선택. 신청은 주택 단위라 분기별이 아니라 **합계**로 비교한다).
    const overrideRate = rental97Special.overrideRate;
    const withSpecial = applyRental97LthdSpecial(redevAfterLthdExclusion, {
      overrideRate,
      rentalGainRatio: rental97Special.rentalGainRatio,
      rentalGainFraction: rental97Special.rentalGainFraction,
    }, input.redevelopment!.subject);
    const deductionWithSpecial = withSpecial.total.lthd;
    const deductionWithoutSpecial = redevAfterLthdExclusion.total.lthd;
    const specialApplied = shouldApplyRental973Special(deductionWithSpecial, deductionWithoutSpecial);
    rental97Special = {
      ...rental97Special,
      specialApplied,
      deductionWithSpecial,
      deductionWithoutSpecial,
      deductionApplied: specialApplied ? deductionWithSpecial : deductionWithoutSpecial,
    };
    if (specialApplied) {
      redevAfterRight = withSpecial;
      steps.push({
        label: "장기보유특별공제 특례 — 장기일반민간임대주택 (조특법 §97의3①)",
        stepKey: "lthd_rental_97_3",
        formula:
          `임대기간분 양도차익 × ${Math.round(overrideRate * 100)}% + 비임대분 × 분기별 공제율. 임대분 비율 ` +
          `${(rental97Special.rentalGainRatio * 100).toFixed(2)}% (조특령 §97의3⑤) · ` +
          (input.redevelopment!.subject === "right"
            ? `조합원입주권은 관리처분계획 인가 전 양도차익에만 적용 (소득세법 §95② 괄호). `
            : `인가전·인가후 기존건물·청산금 3분기에 각각 적용 (소득세법 시행령 §166⑤). `) +
          `공제액 ${deductionWithoutSpecial.toLocaleString("ko-KR")} → ` +
          `${deductionWithSpecial.toLocaleString("ko-KR")}`,
        amount: redevAfterRight.total.lthd,
        legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      });
    } else {
      steps.push({
        label: "장기보유특별공제 특례 — 미적용 (조특법 §97의3③)",
        stepKey: "lthd_rental_skipped",
        formula:
          `일반 장기보유특별공제액 ${deductionWithoutSpecial.toLocaleString("ko-KR")}이 ` +
          `특례 적용 공제액 ${deductionWithSpecial.toLocaleString("ko-KR")}보다 커서 특례를 적용하지 않은 것으로 계산했습니다.`,
        amount: redevAfterRight.total.lthd,
        legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      });
    }
  } else if (
    rental97Special?.isEligible &&
    rental97Special.effectCategory === "long_term_holding_additional" &&
    rental97Special.additionalRate !== undefined
  ) {
    if (table2ActiveForRedev) {
      // §97의4① **단서** — 표2(§95② 단서) 대상이면 가산하지 않는다.
      const notice =
        "1세대1주택 장기보유특별공제 표2(소득세법 §95② 단서) 적용 대상이므로 " +
        "§97의4 추가공제율을 가산하지 않습니다 (조특법 §97의4① 단서).";
      steps.push({
        label: "장기보유특별공제 특례 — 미가산 (조특법 §97의4① 단서)",
        stepKey: "lthd_rental_skipped",
        formula: notice,
        amount: 0,
        legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      });
      lthdSpecialNotice = notice;
    } else {
      redevAfterRight = applyRental97LthdSpecial(redevAfterLthdExclusion, {
        additionalRate: rental97Special.additionalRate,
        rentalGainRatio: 1,
      }, input.redevelopment!.subject);
      steps.push({
        label: "장기보유특별공제 특례 — 장기임대주택 추가공제율 (조특법 §97의4①)",
        stepKey: "lthd_rental_97_4",
        formula:
          `분기별 §95② 공제율 + 추가율 ${(rental97Special.additionalRate * 100).toFixed(0)}%p. ` +
          `보유 3년 미만으로 기본 공제율이 0인 분기는 가산하지 않는다. ` +
          `공제액 ${redevAfterLthdExclusion.total.lthd.toLocaleString("ko-KR")} → ` +
          `${redevAfterRight.total.lthd.toLocaleString("ko-KR")}`,
        amount: redevAfterRight.total.lthd,
        legalBasis: TRANSFER.LONG_TERM_DEDUCTION,
      });
    }
  }

  // SR1225-63 — 2028.1.1. 이후 양도의 배제 근거는 §95④ 각 호다(그 전은 §95② 괄호 원문).
  const clause4 = isLthdExclusionClause4Era(input.transferDate);
  const exclusionBasis = (lthdExclusionReason && lthdExclusionBasis(lthdExclusionReason, input.transferDate)) || TRANSFER.LONG_TERM_DEDUCTION;
  if (lthdExclusionReason === "unregistered") {
    steps.push({
      label: "장기보유특별공제 배제 (미등기양도자산)",
      stepKey: "lthd_excluded",
      formula:
        (clause4
          ? `${lthdExclusionLabel("unregistered", input.transferDate)}. `
          : `§95② 괄호 — 「제104조제3항에 따른 미등기양도자산 … 은 제외한다」. `) +
        `배제 전 공제액 ${redevAfterRightRaw.total.lthd.toLocaleString("ko-KR")}`,
      amount: 0,
      legalBasis: exclusionBasis,
    });
  } else if (lthdExclusionReason === "multi_house_surcharge") {
    steps.push({
      label: "장기보유특별공제 배제 (다주택 중과)",
      stepKey: "lthd_excluded",
      formula:
        // SR1225-95 — 내부 값(`multi_house_3plus`)을 적지 않고, 괄호는 원문 그대로 적는다
        (clause4
          ? `${lthdExclusionLabel("multi_house_surcharge", input.transferDate)}. `
          : `§95② 괄호 — 「(제104조제3항에 따른 미등기양도자산과 같은 조 제7항 각 호에 따른 자산은 제외한다)」. `) +
        `중과 유형 ${SURCHARGE_HOUSEHOLD_LABEL[surchargeApplication.surchargeTypeKey]} · 배제 전 공제액 ${redevAfterRightRaw.total.lthd.toLocaleString("ko-KR")}`,
      amount: 0,
      legalBasis: exclusionBasis,
    });
  }

  // E-3 — 기준금액은 양도일 연혁(`applyOneRightExemption`과 같은 leaf). 문구가 「12억」 리터럴이면
  //        9억 시기 양도에서 산식이 자기 값을 만들지 못한다.
  const oneRightThresholdLabel = formatHighValueThresholdLabel(
    resolveOneRightHighValueThreshold(input.transferDate),
  );
  // 비교·안분 분모 — 공유지분이면 물건 전체 양도가액이다(#11). 산식이 자기 값을 만들도록 어느 값인지 적는다.
  const oneRightBase = oneRightHighValueBase(input);
  const oneRightBaseLabel =
    input.burdenedGiftDenominator !== undefined && input.burdenedGiftDenominator > 0
      ? "증여가액"
      : oneRightBase === input.transferPrice
        ? "양도가액"
        : "물건 전체 양도가액";
  if (redevAfterRight.oneRightExemptionApplied) {
    steps.push({
      label: "1세대1입주권 비과세",
      formula: `§89①4호 가목 — 양도일 현재 입주권 1개 + 다른 주택 없음 + 인가일 기준 종전주택 비과세 요건 충족 + ${oneRightBaseLabel} ${oneRightBase.toLocaleString("ko-KR")} ≤ ${oneRightThresholdLabel} → 전액 비과세`,
      amount: 0,
      legalBasis: REDEVELOPMENT.GAIN_BASE,
    });
  }

  if (redevAfterRight.oneRightHighValueApplied && redevAfterRight.highValueAllocation) {
    const ha = redevAfterRight.highValueAllocation;
    steps.push({
      label: `1세대1입주권 ${oneRightThresholdLabel} 초과 과세대상 양도차익 안분`,
      formula: `§89①4호 각 목 외의 부분 단서 + §95③ — 전체 양도차익 ${redev.total.gain.toLocaleString("ko-KR")} × (${oneRightBaseLabel} ${oneRightBase.toLocaleString("ko-KR")} - ${oneRightThresholdLabel}) / ${oneRightBaseLabel} ${oneRightBase.toLocaleString("ko-KR")} = ${ha.taxableGain.toLocaleString("ko-KR")} (비과세분 ${ha.nontaxableGain.toLocaleString("ko-KR")})`,
      amount: ha.taxableGain,
      legalBasis: REDEVELOPMENT.REDEV_HIGH_VALUE_ALLOCATION,
    });
  }
  // 기준금액 연혁 미지원·확인 필요 구간 — 비과세 판정에 기준금액을 실제로 쓴 경우에만 알린다.
  const oneRightThresholdNotice =
    redevAfterRight.oneRightExemptionApplied || redevAfterRight.oneRightHighValueApplied
      ? oneRightHighValueEraNotice(input.transferDate)
      : undefined;
  // #11 — 공유지분 입주권(공유에만): 물건 전체 기준은 영 §156①·§160① 유추라 확인 필요 고지를 결과 경고로 싣는다.
  const oneRightSharedNotice = oneRightSharedOwnershipNotice(input, redevAfterRight.oneRightHighValueApplied);
  // E-3 후속 — 요건 연혁 고지(판정 메뉴 `buildOneRightVerdict`와 같은 함수). 입주권 양도에만.
  const redevInfo = input.redevelopment;
  const oneRightRequirementNotices =
    redevInfo?.subject === "right"
      ? [
          ...oneRightRequirementEraNotices({
            transferDate: input.transferDate,
            rightApprovalDate: redevInfo.approvalDate,
            householdRightCount: input.householdRightCount,
            eligibleAtApprovalDeclared: redevInfo.exemptionEligibleAtApproval === true,
          }),
          // #13 — 토지만 출자한 입주권: 세대원 건물 소유 선언이 결론을 가르는 경우의 고지.
          ...oneRightLandContributionNotices(input, redevAfterRight),
          // D-06 · Q-2 (b) — 2016.3.16. 전 양도분 나목 ⑱ 사유(판정 메뉴 `buildOneRightVerdict`와 같은 leaf).
          ...(naDisposalDelayEraNotice(redevInfo, input) ? [naDisposalDelayEraNotice(redevInfo, input)!] : []),
        ]
      : [];
  // 2009-01-01 전 양도분은 표2 연혁을 지원하지 않아 현행 식으로 계산했다 — 일반 경로(`transfer-tax-lthd-982-step.ts`)와 같은 고지.
  const lthdTable2UnsupportedNotice =
    table2ActiveForRedev &&
    redevAfterRight.total.lthd > 0 &&
    resolveLthdTable2Era(input.transferDate) === "unsupported"
      ? LTHD_TABLE2_UNSUPPORTED_NOTICE
      : undefined;
  return { allocated, isHighValue, lthdExclusionReason, redevAfterRight, rental97Special, settlementWarning, oneRightThresholdNotice, oneRightRequirementNotices, oneRightSharedNotice, surchargeFallbackNotice, surchargeCrisisOriginNotice, rateSurchargeStatutoryExcluded: surchargeApplication.rateSurchargeStatutoryExcluded, lthdTable2UnsupportedNotice, surchargeApplication };
}

/**
 * 승계조합원 완공 APT 취득가액 추계 입력(계획서 `redev-successor-apt-estimate.plan.md` Q-1 a) — **매매** 승계만. 상속·증여는 평가액·신고가액(§163⑨)이고
 * 부담부증여는 §159가 취득가액을 정한다(호출부가 뺀다). 판정 순서는 일반 경로 `calcTransferGain`과 같다(환산 > 감정 > 매매사례).
 * 환산 분모는 일반 경로와 같은 leaf(`resolveConversionDenominatorAtTransfer` — §164⑧·⑨ 반영)다.
 */
/**
 * 승계조합원 완공 APT × 부담부증여 × 환산(K-5)·기준시가 — §159 명세의 취득가액·개산공제를 **단서 택일 전 값**으로 넘긴다(Q-52 a).
 * 택일은 승계 분기가 인가 후 필요경비(β 축소)로 다시 한다 — §159 명세의 택일은 재개발 전용 칸(인가 후 필요경비)을 모른다.
 * 종전에는 이 입력이 없어 개산공제가 0원이었고, 입력한 실제 필요경비를 환산 취득가액과 함께 뺐다.
 */
function successorBurdenedGiftEstimateOf(
  input: TransferTaxInput,
  bg: TransferBurdenedGiftBreakdown,
): { successorBurdenedGiftEstimate?: SuccessorBurdenedGiftEstimateInput } {
  if (input.redevelopment?.isSuccessorMember !== true) return {};
  const method = bg.acquisitionMethodUsed;
  if (method !== "converted" && method !== "standard_price") return {};
  const totals = burdenedGiftPerAssetTotals(bg);
  const before = bg.convertedAcquisitionBeforeSwap;
  const value = before ? before.land + before.building : totals.acquisitionPrice;
  const deduction = bg.necessaryExpenseSwap?.chosen === "direct" ? bg.necessaryExpenseSwap.estimatedSide - value : totals.estimatedDeduction;
  return { successorBurdenedGiftEstimate: { method, value, deduction } };
}

function successorEstimateOf(input: TransferTaxInput): { successorEstimate?: SuccessorEstimateInput } {
  if (input.redevelopment?.isSuccessorMember !== true || input.acquisitionCause !== "purchase") return {};
  const std = input.standardPriceAtAcquisition ?? 0;
  if (input.useEstimatedAcquisition)
    return { successorEstimate: { method: "converted", standardPriceAtAcquisition: std, conversionDenominator: resolveConversionDenominatorAtTransfer(input).denominator } };
  if (input.acquisitionMethod === "appraisal")
    return { successorEstimate: { method: "appraisal", value: input.appraisalValue ?? input.acquisitionPrice, standardPriceAtAcquisition: std } };
  if (input.acquisitionMethod === "salesCase")
    return { successorEstimate: { method: "salesCase", value: input.similarSalesValue ?? input.acquisitionPrice, standardPriceAtAcquisition: std } };
  return {};
}
