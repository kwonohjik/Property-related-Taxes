/**
 * STEP 4.05 — §98의2 특칙 장특 재할당 + STEP 4 장특 step 생성 + OH-31 표2 연혁 미지원 고지.
 *
 * `transfer-tax.ts` 800줄 정책 분리 — 순서(특칙 재할당 → step push → 고지)와 로직은 그대로 옮겼다.
 * `calcLongTermHoldingDeduction`의 결과(공제액·율)를 받아 §98의2 특칙으로 덮어쓸 수 있는 값을 돌려준다.
 */
import { excludesExcessLandLthd } from "./data/nbl-surcharge-rate-history";
import { clearSplitRental97 } from "./transfer-tax-lthd-rental97-split";
import { applyRate, calculateHoldingPeriod } from "./tax-utils";
import { resolveLTHDStartDate } from "./transfer-tax-lthd-start";
import { applySplitUnsold982, exceedsRate, planSplitUnsold982 } from "./transfer-tax-lthd-982-split";
import type { SplitUnsold982Plan } from "./transfer-tax-lthd-982-split";
import { UNSOLD982_EXCESS_LAND_NOTICE, landUnsold982NoticeText } from "./transfer-reductions/unsold-hybrid-p4";
import { resolveTable2SubjectResidenceMonths } from "./one-house/residence-months";
import { meetsTable2ResidenceRequirement } from "./transfer-tax-exemption";
import { isLthdTable2SubjectAsset, resolveLthdTable2OneHouseAxis } from "./lthd-table2-subject";
import { LTHD_TABLE2_UNSUPPORTED_NOTICE, resolveLthdTable2Era, table2HoldingRateAt } from "./data/lthd-table2-era";
import { giftTable2PriorResidenceNotice } from "./one-house/gift-table2-notice";
import { resolveRateResidenceMonths, spouseResidenceBlankTextOf, withSpouseResidenceIfLived } from "./one-house/spouse-carryover-residence";
import { calcLongTermHoldingDeduction } from "./transfer-tax-lthd";
import { landPartPriorResidenceNotice } from "./transfer-split-land-residence-notice";
import { landHoldingResidenceCapNotice } from "./transfer-land-holding-residence-notice";
import { appurtenantLandLthdNoticeText } from "./appurtenant-land-lthd-rate";
import { pushLongTermHoldingSteps } from "./transfer-tax-lthd-steps";
import { lthd2028EraOf, type LthdTableId } from "./data/lthd-2028-era";
import { LTHD_LAND_ONLY_SAME_HOUSEHOLD_NOTICE, resolveLthdAssetClass } from "./lthd-asset-class";
import { landOnlyBuildingOwnerOtherHousehold } from "./land-only-owner-household";
import { cardRateResidenceYears } from "./lthd-card-residence";
import type { LthdExclusionReason } from "./legal-codes/transfer";
import { isLthdExclusionClause4Era } from "./legal-codes/transfer-lthd-exclusion";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import type { CalculationStep, TransferTaxInput } from "./types/transfer.types";
import type { NblPartLthdDetail, UsageConversionDetail } from "./types/transfer-result.types";
import type { FbLthdSliceDetail } from "./types/fb-lthd.types";
import type { SplitGainResult, SplitPartResult } from "./types/transfer-split-gain.types";
import type { Rental97Result } from "./transfer-reductions/types";
import type { Unsold982LthdEcho } from "./transfer-reductions/unsold-hybrid-p4";

export interface Lthd982StepArgs {
  steps: CalculationStep[];
  warnings: string[];
  taxableGain: number;
  /** 표2 대상 판정 입력(유효 주택수 반영) — 계산 축과 같은 입력이다. */
  exemptionJudgeInput: TransferTaxInput;
  effectiveInput: TransferTaxInput;
  /** `surchargeExclusionByReduction.appliedId` — "unsold_98_2"일 때만 특칙을 건다. */
  surchargeExclusionAppliedId: string | undefined;
  deemedOneHouseBy155: boolean;
  /** 12억 초과 고가주택 부분과세인가(`exemptionResult.isPartialExempt`) — 증여 전 동일세대 거주 표2 확인 필요 고지의 게이트(결정 #38-8). */
  isHighValuePartial: boolean;
  holdingPeriod: { years: number; months: number };
  longTermHoldingDeduction: number;
  longTermHoldingRate: number;
  lthdExclusionReason: LthdExclusionReason | undefined;
  usageConversionDetail?: UsageConversionDetail;
  fbLthdFormula?: string;
  /** §95④ 후단 부분별 장특 echo — 있으면 장특 step 산식·보유분/거주분 sub-step을 부분별 공제액으로 쓴다. */
  fbLthdDetail?: FbLthdSliceDetail;
  appurtenantTable1Applied?: boolean;
  /** 겸용 파트 카드 주택 부수토지에 통칙 95-0…1을 적용해 공제율이 달라진 경우의 고지 입력(`calcLongTermHoldingDeduction` echo) */
  appurtenantLthdNotice?: Parameters<typeof appurtenantLandLthdNoticeText>[0];
  /** 함께 양도 부수토지 카드(L-1b)를 주택보다 나중에 취득해 직접 입력 거주를 카드 보유 개월로 상한했고 그 상한이 공제율을 바꾼 경우의 고지 입력(`calcLongTermHoldingDeduction` echo) */
  landHoldingResidenceCap?: SplitPartResult["holdingResidenceCap"];
  splitDetail?: SplitGainResult;
  /** §97의3·§97의4 echo — 장특 step 산식에서 혼합·가산 공제율을 풀어 쓴다(표시 전용, `transfer-tax-lthd-steps.ts`). */
  rental97LthdDetail?: Rental97Result;
  /** 부분 비사업용 자산의 파트별 장특 echo(NBL2611-V5-G1) — 장특 step 산식 문구를 파트로 푼다. */
  nblPartLthd?: NblPartLthdDetail;
}

export interface Lthd982StepResult {
  longTermHoldingDeduction: number;
  longTermHoldingRate: number;
  /** §98의2 특칙 장특 결과 echo — 적격일 때만(STEP 4.6·결과 카드 표시용, 세액 불변). */
  lthd982Echo?: Unsold982LthdEcho;
  /** §97의3 echo — §98의2가 장특을 대체했으면 엔진 공제액과 맞춘 사본(결과 카드가 엔진 값과 어긋나지 않게). */
  rental97LthdDetail?: Rental97Result;
  /** 적용한 공제표(`pushLongTermHoldingSteps` 반환) — 공제가 없으면 undefined. */
  lthdAppliedTable?: "table1" | "table2";
  /** 2028.1.1. 이후 양도에 적용한 표(§95②·③) */
  lthdTable?: LthdTableId;
}

/** 배우자 이월과세 — 「증여 전 동일세대 거주기간」이 미답이고, 세대 보유 시작일부터 전부 거주했다고 가정하면 장기보유특별공제가 커지는가(확인 필요 고지의 게이트). */
function spouseResidenceMayIncreaseLthd(taxableGain: number, input: TransferTaxInput, splitDetail: SplitGainResult | undefined, deemedOneHouseBy155: boolean): boolean {
  const lived = withSpouseResidenceIfLived(input);
  if (!lived) return false;
  const deductionOf = (i: TransferTaxInput) =>
    calcLongTermHoldingDeduction(
      taxableGain, i, false, false,
      // 계산이 파트 객체를 고쳐 쓴다 — 사본을 넘긴다.
      splitDetail && { ...splitDetail, land: { ...splitDetail.land }, building: { ...splitDetail.building }, ...(splitDetail.nonBusinessLandPart ? { nonBusinessLandPart: { ...splitDetail.nonBusinessLandPart } } : {}) },
      deemedOneHouseBy155,
    ).deduction;
  return deductionOf(lived) > deductionOf(input);
}

/** 분리취득 — 파트별 §98의2 공제율 echo(건물 기준 + 토지가 다르면 토지 율). */
function splitHoldingColumn(plan: SplitUnsold982Plan): Pick<Unsold982LthdEcho, "holdingRatePct" | "landHoldingRatePct" | "holdingDeduction" | "excessLandDeduction" | "lossPart"> {
  const pctOf = (r: number) => Math.round(r * 100);
  const main = plan.parts[plan.parts.length - 1]; // 건물(토지만 소유하면 토지)
  const land = plan.parts.find((p) => p.key === "land");
  return {
    holdingRatePct: pctOf(main.rate982),
    ...(land && land.rate982 !== main.rate982 ? { landHoldingRatePct: pctOf(land.rate982) } : {}),
    holdingDeduction: plan.total,
    ...(plan.excessLandDeduction !== undefined ? { excessLandDeduction: plan.excessLandDeduction } : {}),
    ...(plan.lossPart ? { lossPart: true as const } : {}),
  };
}

/** 1세대1주택 토지에 §98의2 공제율을 쓴 사실 — 통칙 후보(echo)를 지우기 **전에** 읽는다. */
function landReplacedNotice(a: Lthd982StepArgs, split: SplitUnsold982Plan | undefined, ownYears: number, wholeRate: number): string | undefined {
  const ap = split ? a.splitDetail?.land.appurtenantLthd : a.appurtenantLthdNotice;
  if (!ap) return undefined;
  return landUnsold982NoticeText({
    landHoldingYears: split ? a.splitDetail!.land.holdingYears : ownYears,
    houseHoldingYears: ap.houseHoldingYears,
    table2Rate: ap.table2Rate,
    rate982: split ? split.parts.find((p) => p.key === "land")!.rate982 : wholeRate,
    source: ap.basis.source,
  });
}

export function applyLthd982AndPushSteps(a: Lthd982StepArgs): Lthd982StepResult {
  const { exemptionJudgeInput, taxableGain, deemedOneHouseBy155, holdingPeriod } = a;
  let { longTermHoldingDeduction, longTermHoldingRate } = a;
  const table2ResidenceYearsForStep = Math.floor(resolveTable2SubjectResidenceMonths(exemptionJudgeInput) / 12);
  // STEP 4.05: §98의2 특칙 — 장특 = 양도차익 × §95② 표2 보유기간별 공제율 강제 (법 ①1호, P4).
  // 적격 선판정은 STEP 0.45 (중과 배제 5호 열거 — 동일 신호). 1세대1주택 표2(보유+거주)는
  // ①의 "각 표 외의 부분 본문 불구" 범위 밖이라 유지한다. 예외: 토지를 주택보다 먼저 취득했으면 토지분 일반 공제율이 토지 자신의 보유연수로 정한
  // 표2 보유분보다 작을 수 있다(기본통칙 95-0…1) — 그 토지는 큰 쪽인 §98의2 공제율을 쓴다(`transfer-tax-lthd-982-split.ts` 머리 주석).
  let lthd982Applied = false;
  let lthd982Echo: Unsold982LthdEcho | undefined;
  let rental97LthdDetail = a.rental97LthdDetail;
  let displayHoldingPeriod = holdingPeriod;
  if (a.surchargeExclusionAppliedId === "unsold_98_2") {
    const transferDate = exemptionJudgeInput.transferDate;
    // 표2 대상 축은 위 STEP 4와 **같은 술어**를 쓴다 — 여기만 실제 주택수를 보면 §155 의제
    // 자산에서 「STEP 4는 표2인데 §98의2 특칙은 표2가 아니라고 본다」는 세 번째 진실이 생긴다.
    const isOneHouseSpecial982 =
      resolveLthdTable2OneHouseAxis(exemptionJudgeInput, deemedOneHouseBy155) &&
      isLthdTable2SubjectAsset(exemptionJudgeInput) &&
      meetsTable2ResidenceRequirement(exemptionJudgeInput, table2ResidenceYearsForStep) &&
      longTermHoldingDeduction > 0;
    // 겸용 파트 카드의 주택 부수토지 — 통칙으로 공제율이 달라졌으면 `holdingPeriod`가 주택 보유기간일 수 있어 토지 자신의 보유기간을 다시 센다.
    const cardLand = a.appurtenantLthdNotice;
    const ownHoldingPeriod = cardLand ? calculateHoldingPeriod(resolveLTHDStartDate(exemptionJudgeInput), transferDate) : holdingPeriod;
    const split = a.splitDetail && taxableGain > 0 ? planSplitUnsold982(a.splitDetail, transferDate, isOneHouseSpecial982) : undefined;
    // 배율 초과분은 어느 결과(1세대1주택 표2 유지 포함)에서도 표1이다 — §98의2 공제율이 더 클 때만 확인을 안내한다(2028.1.1. 이후 비사업용 토지는 공제 배제라 안내하지 않는다).
    const excessLand = a.splitDetail?.nonBusinessLandPart;
    if (excessLand && !excludesExcessLandLthd(transferDate, excessLand.deemedBusiness) && taxableGain > 0 && (excessLand.taxableGainAfterProration ?? excessLand.gain) > 0 && exceedsRate(table2HoldingRateAt(transferDate, excessLand.holdingYears), excessLand.longTermRate))
      a.warnings.push(UNSOLD982_EXCESS_LAND_NOTICE);
    // 표2 보유기간별 공제율 — 양도일 시행본 기준(US-02: ~2020.12.31. 연 8%·80%, 2021.1.1.~ 보유 열 연 4%·40%).
    const wholeRate = table2HoldingRateAt(transferDate, ownHoldingPeriod.years);
    const deduction982 = split ? split.total : applyRate(taxableGain, wholeRate);
    const holdingColumn = split ? splitHoldingColumn(split) : { holdingRatePct: Math.round(wholeRate * 100), holdingDeduction: deduction982 };
    const replacesOneHouse = split ? split.parts.some((p) => p.special) : cardLand !== undefined && deduction982 > longTermHoldingDeduction;
    if (isOneHouseSpecial982 && !replacesOneHouse) {
      lthd982Echo = { outcome: "one_house_table2_kept", ...holdingColumn, appliedDeduction: longTermHoldingDeduction };
    } else {
      // US-16 / Q-2 (a) — §97의3 특례를 적용한 장특(임대분 70% 혼합)과 §98의2 표2 중 큰 쪽 하나를 쓴다.
      // 두 조문의 우선순위 규정이 없고 §97의3③은 신청 형식이다(`transfer-tax-lthd-rental97.ts` Q-1 (a)와 같은 논리).
      const r97 = a.rental97LthdDetail;
      const rental97Applied = (r97 as { specialApplied?: boolean } | undefined)?.specialApplied === true && !a.usageConversionDetail && !a.fbLthdFormula;
      if (rental97Applied && longTermHoldingDeduction > deduction982) {
        lthd982Echo = { outcome: "rental97_kept", ...holdingColumn, appliedDeduction: longTermHoldingDeduction, rental97Deduction: longTermHoldingDeduction };
        a.warnings.push(
          `조특법 §97의3 특례 장기보유특별공제 ${longTermHoldingDeduction.toLocaleString("ko-KR")}원과 §98의2 표2 보유기간별 공제율 장기보유특별공제 ` +
            `${deduction982.toLocaleString("ko-KR")}원 중 큰 금액인 §97의3 특례 공제액을 적용했습니다. 두 조문의 적용 순서를 정한 규정은 확인되지 않아 확인 필요합니다.`,
        );
      } else {
        const rental97Before = rental97Applied ? longTermHoldingDeduction : undefined;
        const landNotice = isOneHouseSpecial982 ? landReplacedNotice(a, split, ownHoldingPeriod.years, wholeRate) : undefined;
        longTermHoldingDeduction = deduction982;
        lthd982Applied = true;
        if (split) {
          clearSplitRental97(a.splitDetail);
          applySplitUnsold982(a.splitDetail!, split, transferDate);
          // 파트 공제율이 하나일 때만 단일 율이다(혼합이면 0 — STEP 4 분리취득과 같은 규약).
          const rates = new Set(split.parts.map((p) => p.rate));
          longTermHoldingRate = rates.size === 1 && split.excessLandDeduction === undefined ? split.parts[0].rate : 0;
        } else {
          longTermHoldingRate = wholeRate;
          displayHoldingPeriod = ownHoldingPeriod;
        }
        const keptBuilding = split?.parts.find((p) => !p.special);
        lthd982Echo = {
          outcome: keptBuilding ? "land_table2_holding" : "table2_holding", ...holdingColumn, appliedDeduction: deduction982, rental97Deduction: rental97Before,
          ...(keptBuilding ? { buildingDeduction: keptBuilding.deduction } : {}),
        };
        if (landNotice) a.warnings.push(landNotice);
        if (r97?.isEligible && !a.usageConversionDetail && !a.fbLthdFormula) {
          // 결과 카드가 엔진이 공제하지 않은 §97의3 공제액을 「적용」으로 그리지 않게 사본을 맞춘다.
          rental97LthdDetail = { ...r97, ...(r97.effectCategory === "long_term_holding_special" ? { specialApplied: false } : {}), replacedBy982Deduction: deduction982 } as unknown as Rental97Result;
        }
        if (rental97Before !== undefined) {
          a.warnings.push(
            `조특법 §98의2 표2 보유기간별 공제율 장기보유특별공제 ${deduction982.toLocaleString("ko-KR")}원과 §97의3 특례 장기보유특별공제 ` +
              `${rental97Before.toLocaleString("ko-KR")}원 중 큰 금액인 §98의2 공제액을 적용했습니다. 두 조문의 적용 순서를 정한 규정은 확인되지 않아 확인 필요합니다.`,
          );
        }
      }
    }
  }
  // 표시 축도 계산 축과 **같은 술어**를 쓴다 — §155의3 면제를 계산에만 반영하고 문구가 표1이면
  // 「공제율은 표2인데 문구는 표1」 드리프트가 난다.
  // 자산 축(순수 토지·건물·배율 초과·판정 불가 카드는 표1 — S08-6)도 같은 술어다.
  const meetsTable2Residence =
    isLthdTable2SubjectAsset(exemptionJudgeInput) &&
    meetsTable2ResidenceRequirement(exemptionJudgeInput, table2ResidenceYearsForStep);
  // Q-8 — 건물이 타인 소유인 토지에 같은 세대라 거주기간 표를 적용한 2028.1.1. 이후 양도(2029~는 거주 0이면 공제가 0이라 공제액과 무관하게 알린다).
  if (
    lthd2028EraOf(exemptionJudgeInput.transferDate) &&
    exemptionJudgeInput.selfOwns === "land_only" &&
    !landOnlyBuildingOwnerOtherHousehold(exemptionJudgeInput) &&
    a.lthdExclusionReason === undefined &&
    taxableGain > 0
  ) a.warnings.push(LTHD_LAND_ONLY_SAME_HOUSEHOLD_NOTICE);
  const { table: lthdAppliedTable, tableId: lthdTable } = pushLongTermHoldingSteps({
    assetClass: resolveLthdAssetClass(exemptionJudgeInput),
    steps: a.steps,
    taxableGain,
    holdingPeriod: displayHoldingPeriod,
    longTermHoldingRate,
    longTermHoldingDeduction,
    // 부수토지 카드는 그 카드 보유기간 중 거주 — 공제율이 쓴 값(`lthd-card-residence.ts`). 산식·하위 단계·거주 기간분이 이 값을 읽는다.
    residenceYearsForStep: cardRateResidenceYears(exemptionJudgeInput) ?? Math.floor(resolveRateResidenceMonths(a.effectiveInput) / 12),
    table2ResidenceYearsForStep,
    meetsTable2Residence,
    isOneHousehold: exemptionJudgeInput.isOneHousehold,
    // 표시 축도 계산 축과 맞춘다 — §159의4 의제 1세대1주택은 표2를 적용받으므로 산식 문구도
    // 표2(보유 4% + 거주 4%)여야 한다. 어긋나면 「공제율 64%인데 문구는 표1」 drift가 난다.
    householdHousingCount: deemedOneHouseBy155 ? 1 : exemptionJudgeInput.householdHousingCount,
    lthd982Applied,
    lthdExclusionReason: a.lthdExclusionReason,
    // §95⑤ 적용 시 보유분을 표1+표2로 나눠 표시한다 — 없으면 종전 표2 문구 그대로.
    usageConversionDetail: a.usageConversionDetail,
    // §95④ 후단(가업상속) 적용 시 공제율 분해 문구로 대체한다.
    fbLthdFormula: a.fbLthdFormula,
    fbLthdDetail: a.fbLthdDetail,
    appurtenantTable1Applied: a.appurtenantTable1Applied,
    transferDate: exemptionJudgeInput.transferDate,
    splitDetail: a.splitDetail,
    rental97LthdDetail,
    nblPartLthd: a.nblPartLthd,
  });
  // 기본통칙 95-0…1 — 토지가 주택보다 먼저 취득돼 토지분 공제율이 「표1·표2 중 큰 공제율」로 정해졌고 그 값이 토지 자신의
  // 보유연수로 표2를 적용한 값과 달라졌을 때만 고지한다(사실만 — 세액은 파트별 공제액이 정본). §98의2 특칙이 총액을 덮어쓴 경우는 제외.
  const landAppurtenant = a.splitDetail?.land.appurtenantLthd;
  if (landAppurtenant?.changedFromOwnYears && !lthd982Applied) {
    a.warnings.push(
      appurtenantLandLthdNoticeText({
        landHoldingYears: a.splitDetail!.land.holdingYears,
        houseHoldingYears: landAppurtenant.houseHoldingYears,
        table1Rate: landAppurtenant.table1Rate,
        table2Rate: landAppurtenant.table2Rate,
        table1Applied: landAppurtenant.table1Applied,
        basis: landAppurtenant.basis,
      }),
    );
  }
  if (a.appurtenantLthdNotice && !lthd982Applied) a.warnings.push(appurtenantLandLthdNoticeText(a.appurtenantLthdNotice));
  // SR1225-27(Q-13 (a)) — 중과 배제(주택분)와 함께 배율 초과 토지분에는 표1을 적용한 사실 + 정면 해석 없음.
  const excessUnderSurcharge = a.lthdExclusionReason === "multi_house_surcharge" ? a.splitDetail?.nonBusinessLandPart : undefined;
  if (excessUnderSurcharge && ((excessUnderSurcharge.longTermDeduction ?? 0) > 0 || excludesExcessLandLthd(exemptionJudgeInput.transferDate, excessUnderSurcharge.deemedBusiness)))
    a.warnings.push(surchargeExcessLandLthdNotice(excessUnderSurcharge.longTermDeduction ?? 0, exemptionJudgeInput.transferDate));
  // 4289 — 건물 증여 전 동일세대 거주 개월을 토지 파트 표2 거주기간 공제율에 더했다(§98의2 특칙이 공제액을 덮어쓴 경우는 제외 — 토지 파트 공제율이 쓰이지 않는다).
  //   토지에만 특칙을 적용한 1세대1주택은 그 개월이 표2 대상 판정(건물분)에 여전히 쓰일 수 있다 — echo `eligibility`가 가른다.
  const landPriorNotice = lthd982Applied && lthd982Echo?.outcome !== "land_table2_holding" ? undefined : landPartPriorResidenceNotice(exemptionJudgeInput, a.splitDetail);
  if (landPriorNotice) a.warnings.push(landPriorNotice);
  // 역방향 — 토지를 건물보다 나중에 취득해 직접 입력 거주를 토지 보유 개월로 상한했고 그 상한이 공제율을 바꿨다(구간 입력이면 echo가 없다).
  const landCapNotice = lthd982Applied ? undefined : landHoldingResidenceCapNotice(a.splitDetail?.land.holdingResidenceCap ?? a.landHoldingResidenceCap);
  if (landCapNotice) a.warnings.push(landCapNotice);
  // OH-31 — 2009-01-01 전 양도분의 표2 연혁은 미지원이다(현행 식으로 계산) — 숨기지 않는다.
  if (longTermHoldingDeduction > 0 && resolveLthdTable2Era(exemptionJudgeInput.transferDate) === "unsupported" && resolveLthdTable2OneHouseAxis(exemptionJudgeInput, deemedOneHouseBy155) && isLthdTable2SubjectAsset(exemptionJudgeInput)) a.warnings.push(LTHD_TABLE2_UNSUPPORTED_NOTICE);

  const spouseMayIncrease =
    taxableGain > 0 && !lthd982Applied && a.lthdExclusionReason === undefined && spouseResidenceMayIncreaseLthd(taxableGain, exemptionJudgeInput, a.splitDetail, deemedOneHouseBy155);
  // 결정 #38-8 — 증여 전 동일세대 거주를 표2 대상 판정에 통산하면 결론이 갈릴 때만 확인 필요(세액은 통산하지 않은 값 — 별건 #38-9 결정 대기).
  const giftTable2Notice = giftTable2PriorResidenceNotice({
    input: exemptionJudgeInput,
    deemedOneHouseBy155,
    isHighValuePartial: a.isHighValuePartial,
    lthdApplies: taxableGain > 0 && holdingPeriod.years >= 3 && a.lthdExclusionReason === undefined && !a.usageConversionDetail && (!a.splitDetail || spouseMayIncrease),
  });
  if (giftTable2Notice) a.warnings.push(giftTable2Notice);
  // 배우자 이월과세 — 미답인 개월을 채우면 공제가 커질 수 있다. 거주 2년 미만이라 표1인 경우는 위 고지가 같은 사실을 말하므로 되풀이하지 않는다.
  if (spouseMayIncrease && (meetsTable2Residence || !giftTable2Notice))
    a.warnings.push(spouseResidenceBlankTextOf(exemptionJudgeInput));

  return { longTermHoldingDeduction, longTermHoldingRate, lthd982Echo, rental97LthdDetail, lthdAppliedTable, ...(lthdTable ? { lthdTable } : {}) };
}

/**
 * SR1225-27 — 다주택 중과 주택의 배율 초과 토지분 공제 고지(Q-13 (a)). 배제 근거는 장특 step 산식(`lthdExclusionLabel`)과 같은 양도일 분기다 —
 * 2028.1.1. 이후 양도는 근거가 개정 §95④2호로 옮겨 가고, 같은 항이 비사업용 토지의 공제도 배제한다(계산 미반영 — 종전 표1로 계산).
 */
export function surchargeExcessLandLthdNotice(deduction: number, transferDate?: Date | string): string {
  const clause4 = isLthdExclusionClause4Era(transferDate);
  return (
    (clause4
      ? `다주택 중과 대상 주택이라 주택과 배율 이내 부수토지에는 장기거주 소득공제를 적용하지 않았습니다(${TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_SURCHARGE} — §104⑦ 각 호 자산). `
      : "다주택 중과 대상 주택이라 주택과 배율 이내 부수토지에는 장기보유특별공제를 적용하지 않았습니다(소득세법 §95② 괄호 — §104⑦ 각 호 자산). ") +
    (clause4 && deduction === 0
      ? `배율 초과 토지분은 비사업용 토지(§104의3①5호)로 보아 비사업용 토지 세율(§104①8호)을 적용하고 장기보유 소득공제를 적용하지 않았습니다(${TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION_NBL}). `
      : clause4
        ? `배율 초과 토지분은 비사업용 토지로 보지 않는 토지라 장기보유 소득공제를 적용했습니다(공제 ${deduction.toLocaleString("ko-KR")}원). `
        : `배율 초과 토지분은 비사업용 토지(§104의3①5호)로 보아 비사업용 토지 세율(§104①8호)과 장기보유특별공제 표1을 적용했습니다(공제 ${deduction.toLocaleString("ko-KR")}원). `) +
    "중과 주택의 배율 초과 토지분을 정면으로 다룬 해석은 확인하지 못해 확인 필요합니다."
  );
}
