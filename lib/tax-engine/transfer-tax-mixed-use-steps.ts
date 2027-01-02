/**
 * 겸용주택 — **표시용 step·계산경로 메타 빌더**.
 *
 * `transfer-tax-mixed-use.ts`가 800줄 정책을 넘겨(821줄, 2026-08-07 W-8) 분리했다.
 * **로직 무변경 이전**이며, 오케스트레이터가 전부 재수출해 기존 import 경로를 유지한다
 * (메모리 `feedback_800line_split_export_preservation`).
 */

import { excludesExcessLandLthd, nblSurchargeText } from "./data/nbl-surcharge-rate-history";
import {
  inheritedCapexUsesReportedRatio,
  mixedPartLthdRateText,
  mixedPartLthdRates,
  mixedUsageChangeLthdRateText,
  mixedUsageChangeLthdSplit,
} from "./transfer-tax-mixed-use-inheritance";
import { MIXED_USE, TRANSFER } from "./legal-codes/transfer";
// §159의4 표2 거주 하한 — 사유 문구가 게이트와 **같은 상수**를 본다(2를 손으로 적으면 갈린다).
import { TABLE2_MIN_RESIDENCE_YEARS } from "./transfer-tax-exemption";
import type {
  MixedUseAssetInput,
  MixedUseGainBreakdown,
  MixedUseApportionment,
  MixedUseStep,
  MixedUseCalculationRoute,
} from "./types/transfer-mixed-use.types";
import type {
  buildHousingPart,
  buildCommercialPart,
  buildNonBusinessPart,
  calcExcessLandRatio,
} from "./transfer-tax-mixed-use-helpers";
import type { computeDerivedAreas } from "./transfer-tax-mixed-use-helpers";
import type { buildTotalTax } from "./transfer-tax-mixed-use-totals";


// ──────────────────────────────────────────
// 계산 경로 메타 빌더
// ──────────────────────────────────────────

export function buildCalculationRoute(
  asset: MixedUseAssetInput,
  housingPart: ReturnType<typeof buildHousingPart>,
  excessResult: ReturnType<typeof calcExcessLandRatio>,
  commercialPart: ReturnType<typeof buildCommercialPart>,
  // 표2 게이트에 실제로 쓴 통산 거주 연수 — 재계산 없이 주입받아 표시-계산 drift 차단.
  table2ResidenceYears: number,
  /** §154① 보유요건까지 반영한 최종 비과세 적용 여부 — 오케스트레이터 1회 판정값. */
  isOneHouseExempt: boolean,
): MixedUseCalculationRoute {
  const acqHousing = asset.acquisitionStandardPrice.housingPrice;
  const housingAcqPriceSource =
    asset.usePreHousingDisclosure
      ? housingPart.phdResult?.acquisitionHousingPriceDirect
        ? ("direct_input" as const) // §164⑧ 준용 가액 직접 입력(2005.4.30. 전 상속·증여)
        : ("phd_auto" as const)
      : acqHousing && acqHousing > 0
        ? ("direct_input" as const)
        : ("missing" as const);

  // 취득가액 산정 경로 — 상속·증여(§163⑨)·매매실가(§100²)·환산(§176의2) 분기.
  // 매매실가(useActualAcquisition)는 PHD 미적용(실가 모드는 위 엔진에서 PHD 조합 throw)이라 단일 값.
  const acquisitionConversionRoute = asset.useActualAcquisition
    ? ("section97_actual" as const)
    : asset.useAppraisalSalesAcquisition
    ? ("section176_2_appraisal_sales" as const)
    : asset.acquisitionByInheritance
      ? asset.usePreHousingDisclosure
        ? ("inheritance_phd_max" as const)
        : ("inheritance_direct" as const)
      : asset.acquisitionByGift
        ? asset.usePreHousingDisclosure
          ? ("gift_phd_max" as const)
          : ("gift_direct" as const)
        : asset.usePreHousingDisclosure
          ? ("phd_corrected" as const)
          : ("section97_direct" as const);

  /**
   * 표2 게이트는 통산 거주(§154⑧3호) — 사유 서술도 게이트 값으로(통산 케이스에서 "실거주 0년 ≥2년" 모순 방지).
   *
   * 🔴 **상생임대는 연수로 설명할 수 없다** (P5-c). §155의3①이 거주기간 제한 자체를 면제하므로
   *    거주 0년에도 표2가 열린다 — 그때 「거주(통산) 0년 ≥ 2년」이라고 적으면 화면이 **거짓말**을
   *    한다. 표가 열렸는데 연수가 모자란 경우의 사유는 그 면제뿐이다(게이트의 OR 두 항 중
   *    연수 항이 거짓이므로). 게이트를 여기서 **다시 판정하지 않고** 결과에서 사유만 읽는다.
   */
  const table2ByWinWinRental =
    housingPart.longTermDeductionTable === 2 && table2ResidenceYears < TABLE2_MIN_RESIDENCE_YEARS;
  const housingDeductionTableReason =
    housingPart.longTermDeductionTable === 2
      ? table2ByWinWinRental
        ? `상생임대주택 — 거주기간 제한 면제(${TRANSFER.WIN_WIN_RENTAL_EXEMPT}) → 표2 (보유×4% + 거주×4%, 최대 80%)`
        : `거주(통산) ${table2ResidenceYears}년 ≥ 2년 → 표2 (보유×4% + 거주×4%, 최대 80%)`
      : `거주(통산) ${table2ResidenceYears}년 < 2년 → 표1 (보유×2%, 최대 30%)`;

  const zoneLabel = asset.zoneType ?? "residential";
  // 미선택(undefined)은 배율이 수도권 여부와 무관할 때만 도달한다(`assertMixedMetroSelected`) — 수도권이라고 적지 않는다.
  const metroLabel = asset.isMetropolitanArea === undefined ? "수도권 여부 무관" : asset.isMetropolitanArea ? "수도권" : "수도권 외";
  const landMultiplierReason = `${metroLabel} ${zoneLabel} → ${excessResult.multiplier}배 (시행령 §168의12)`;

  // 🚨 Critical: 다주택자·§154① 보유요건 미충족(isOneHouseExempt === false)
  //    → non_one_house_full_taxation. 판정은 오케스트레이터가 1회 수행해 주입받는다
  //    (재도출 시 표시-계산 drift — memory `feedback_engine_result_display_drift`).
  const highValueRule = !isOneHouseExempt
    ? ("non_one_house_full_taxation" as const)
    : housingPart.isExempt
      ? ("below_threshold_exempt" as const)
      : ("above_threshold_prorated" as const);

  // 보유 중 일부 용도변경 사유 (사전 정의 템플릿)
  const partialUsageChangeReason = asset.partialUsageChange
    ? buildPartialUsageChangeReason(
        asset.partialUsageChange.direction,
        commercialPart.acqStandardSource,
        (asset.partialUsageChange.acqResidentialArea ?? 0) > 0, // SR1225-136(D2-V15)
      )
    : undefined;

  return {
    housingAcqPriceSource,
    acquisitionConversionRoute,
    housingDeductionTableReason,
    landMultiplierReason,
    highValueRule,
    partialUsageChangeReason,
  };
}

/**
 * 보유 중 일부 용도변경 사유 — 산출 근거 안내 템플릿.
 *
 * - house_to_commercial: 취득시 전체 주택 → 양도시 일부 상가화. 사용자가 취득시 상가건물 기준시가 +
 *   개별공시지가를 직접 입력해야 함 (자동 안분 fallback 폐지, 2026-05-01).
 * - commercial_to_house: 취득시 전체 상가 → 양도시 일부 주택화 (미러). 취득 때 이미 주택 부분이 있던 건물(`acqHadHousing`)은
 *   주택 일부 · 상가 → 상가 일부 주택화다(SR1225-136 D2-V15 — 「전체 상가」라고 적지 않는다).
 */
export function buildPartialUsageChangeReason(
  direction: "house_to_commercial" | "commercial_to_house",
  _acqStandardSource: "user_input",
  acqHadHousing = false,
): string {
  if (direction === "house_to_commercial") {
    return (
      "양도시점에는 겸용주택이나 취득시점에는 전체 주택이었으므로 시행령 §166⑥에 따라, " +
      "사용자가 입력한 취득시 상가건물 기준시가와 개별공시지가(상가)로 취득시 상가부분 기준시가를 직접 산정"
    );
  }
  // commercial_to_house — 미러 (현재는 단일 메시지)
  return (
    (acqHadHousing
      ? "취득시점에도 겸용주택(주택 일부 · 상가)이었고 그 뒤 상가 일부를 주택으로 바꿨으므로 시행령 §166⑥에 따라 " // SR1225-136(D2-V15)
      : "양도시점에는 겸용주택이나 취득시점에는 전체 상가였으므로 시행령 §166⑥에 따라 ") +
    "환산취득가 산정 시 취득시 상가 기준시가(건물+토지)를 양도시 면적비율로 안분 — 직접 사례 제한적, 보수 검토 필요"
  );
}

// ──────────────────────────────────────────
// 경고 수집
// ──────────────────────────────────────────

export function collectWarnings(asset: MixedUseAssetInput): string[] {
  const warnings: string[] = [];
  if (inheritedCapexUsesReportedRatio(asset) && (asset.capitalExpenditure ?? 0) > 0) {
    warnings.push(
      `취득시 개별주택가격이 없어 공통 자본적지출을 주택분·상가분 ${asset.acquisitionByGift ? "증여" : "상속"} 신고가액 비율로 나누었습니다 — ` +
        "「소득세법」 제100조 제2항 후문(「해당 자산의 가액에 비례하여」)의 가액을 신고가액으로 본 것으로, " +
        "이를 정면으로 다룬 해석례는 확인되지 않았습니다(확인 필요). 취득시 개별주택가격을 입력하면 기준시가 비율로 나눕니다.",
    );
  }
  // 수도권 여부 미입력: 배율이 갈리면 엔진이 계산 전에 막는다(`assertMixedMetroSelected` · NBL2611-V4-HS06) — 갈리지 않으면 값이 같아 고지할 것이 없다.
  return warnings;
}

// ──────────────────────────────────────────
// 거부 결과 빌더
// ──────────────────────────────────────────

export function buildRejectionResult(warning: string): MixedUseGainBreakdown {
  const zero = {
    housingStandardPrice: 0,
    commercialStandardPrice: 0,
    housingRatio: 0,
    housingTransferPrice: 0,
    commercialTransferPrice: 0,
  } satisfies MixedUseApportionment;
  return {
    splitMode: "pre-2022-rejected",
    apportionment: zero,
    housingPart: {
      estimatedAcquisitionPrice: 0,
      transferGain: 0,
      landTransferGain: 0,
      buildingTransferGain: 0,
      landTransferPrice: 0,
      landAcqPrice: 0,
      landAppraisalDed: 0,
      buildingTransferPrice: 0,
      buildingAcqPrice: 0,
      buildingAppraisalDed: 0,
      isExempt: false,
      proratedTaxableGain: 0,
      longTermDeductionTable: 1,
      longTermDeductionRate: 0,
      longTermDeductionAmount: 0,
      incomeAmount: 0,
      nonBusinessTransferRatio: 0,
      nonBusinessTransferredGain: 0,
    },
    commercialPart: {
      estimatedAcquisitionPrice: 0,
      transferGain: 0,
      landTransferGain: 0,
      buildingTransferGain: 0,
      landTransferPrice: 0,
      landAcqPrice: 0,
      landAppraisalDed: 0,
      buildingTransferPrice: 0,
      buildingAcqPrice: 0,
      buildingAppraisalDed: 0,
      longTermDeductionRate: 0,
      longTermDeductionAmount: 0,
      incomeAmount: 0,
      acqStandardSource: "user_input",
      acqStandardTotal: 0,
      acqStandardLand: 0,
      acqStandardBuilding: 0,
    },
    nonBusinessLandPart: null,
    total: {
      aggregateIncome: 0,
      basicDeduction: 0,
      taxBase: 0,
      taxByBasicRate: 0,
      appliedRate: 0,
      progressiveDeduction: 0,
      nonBusinessSurcharge: 0,
      transferTax: 0,
      reductionAmount: 0,
      determinedTax: 0,
      penaltyTax: 0,
      ruralSurtax: 0,
      localTax: 0,
      totalPayable: 0,
    },
    steps: [],
    calculationRoute: {
      housingAcqPriceSource: "missing",
      acquisitionConversionRoute: "section97_direct",
      housingDeductionTableReason: "계산 미진행",
      landMultiplierReason: "계산 미진행",
      highValueRule: "below_threshold_exempt",
    },
    warnings: [warning],
  };
}

// ──────────────────────────────────────────
// 결과 카드용 Step 빌더
// ──────────────────────────────────────────

export function buildApportionmentStep(a: MixedUseApportionment): MixedUseStep {
  return {
    id: "step-2-apportionment",
    title: "양도가액 안분",
    legalBasis: MIXED_USE.APPORTIONMENT,
    values: [
      { label: "양도시 개별주택공시가격", value: a.housingStandardPrice },
      { label: "양도시 상가부분 기준시가 합계", value: a.commercialStandardPrice },
      { label: "주택비율", value: `${(a.housingRatio * 100).toFixed(2)}%` },
      { label: "주택 양도가액", value: a.housingTransferPrice, isResult: true },
      { label: "상가 양도가액", value: a.commercialTransferPrice, isResult: true },
    ],
  };
}

/** 계산 단계 장특 라벨의 정수 % — 「장기보유공제 (표2, 56%)」. */
const stepPct = (r: number) => `${(r * 100).toFixed(0)}%`;

export function buildHousingStep(
  h: ReturnType<typeof buildHousingPart>,
  _a: MixedUseApportionment,
): MixedUseStep {
  // 토지·건물 공제율이 다르면 대표 율(건물 기준) 하나 대신 파트별 표·율을 적는다(상세명세서·결과 카드와 같은 판정).
  const rates = mixedPartLthdRates(h);
  // SR1225-136(D2-V12) — 바꾼 부분(표1)이 있으면 당초 주택분과 따로 적는다(결과 화면 · 상세명세서와 같은 판정)
  const usageChange = mixedUsageChangeLthdSplit(h);
  return {
    id: "step-5-housing",
    title: "주택부분",
    legalBasis: MIXED_USE.HIGH_VALUE_HOUSE,
    values: [
      { label: "주택 환산취득가액", value: h.estimatedAcquisitionPrice },
      { label: "주택 양도차익", value: h.transferGain },
      { label: "12억 초과 비과세 적용 후 과세대상 양도차익", value: h.proratedTaxableGain },
      {
        label: usageChange
          ? `장기보유공제 (${mixedUsageChangeLthdRateText(h, usageChange, stepPct)})`
          : rates
          ? `장기보유공제 (${mixedPartLthdRateText(rates, stepPct)})`
          : `장기보유공제 (표${h.longTermDeductionTable}, ${stepPct(h.longTermDeductionRate)})`,
        value: h.longTermDeductionAmount,
      },
      { label: "주택부분 양도소득금액", value: h.incomeAmount, isResult: true },
    ],
  };
}

export function buildCommercialStep(
  c: ReturnType<typeof buildCommercialPart>,
  _a: MixedUseApportionment,
): MixedUseStep {
  // 취득시 상가부분 기준시가는 항상 사용자 직접 입력 (자동 안분 fallback 폐지)
  const acqStdLabel = "취득시 상가부분 기준시가 합계";
  // 토지·건물 보유연수가 달라 공제율이 다르면 대표 율(긴 보유연수 기준) 하나 대신 파트별로 적는다.
  const rates = mixedPartLthdRates(c);

  return {
    id: "step-7-commercial",
    title: "상가부분",
    legalBasis: MIXED_USE.APPORTIONMENT,
    values: [
      { label: acqStdLabel, value: c.acqStandardTotal },
      { label: "상가 환산취득가액", value: c.estimatedAcquisitionPrice },
      { label: "상가 양도차익", value: c.transferGain },
      {
        label: rates
          ? `장기보유공제 (${mixedPartLthdRateText(rates, stepPct)})`
          : `장기보유공제 (표1, ${stepPct(c.longTermDeductionRate)})`,
        value: c.longTermDeductionAmount,
      },
      { label: "상가부분 양도소득금액", value: c.incomeAmount, isResult: true },
    ],
  };
}

export function buildNonBusinessStep(
  nb: NonNullable<ReturnType<typeof buildNonBusinessPart>>,
  excess: ReturnType<typeof calcExcessLandRatio>,
  derived: ReturnType<typeof computeDerivedAreas>,
  transferDate: Date,
): MixedUseStep {
  // V10-BX09 — OH-17(§154③ 본문)은 한도가 「전체 토지 × 건물 전체 정착면적」이라 주택 부수토지·주택 정착면적을 적으면 값이 어긋난다.
  const basis = nb.excessBasis?.wholeBuildingDeemedHouse || nb.excessBasis?.basis === "unit_gu_106_2"
    ? { landLabel: "전체 토지 면적", footprintLabel: "건물 전체 정착면적", land: nb.excessBasis.landArea, footprint: nb.excessBasis.footprintArea }
    : { landLabel: "주택부수토지 면적", footprintLabel: "주택 정착면적", land: derived.residentialLandArea, footprint: derived.residentialFootprintArea };
  return {
    id: "step-6-non-business-land",
    title: "비사업용토지 부분 (주택부수토지 배율초과)",
    legalBasis: MIXED_USE.LAND_RATIO,
    values: [
      ...(nb.excessArea > 0
        ? [
            { label: basis.landLabel, value: `${basis.land.toFixed(2)} ㎡` },
            { label: `적용 배율 (${excess.multiplier}배) × ${basis.footprintLabel}`, value: `${(basis.footprint * excess.multiplier).toFixed(2)} ㎡` },
            { label: "배율초과 면적", value: `${nb.excessArea.toFixed(2)} ㎡` },
          ]
        : []),
      // 상가 부수토지(건축물 부속토지) — 「지방세법 시행령」 §101①2호: 건축물 바닥면적 × 용도지역별 적용배율을 넘는 몫
      ...(nb.commercialSite
        ? nb.commercialSite.unapprovedBuilding
          ? [
              { label: "상가 부수토지 면적", value: `${nb.commercialSite.landArea.toFixed(2)} ㎡` },
              { label: "허가·사용승인 미이행 건축물 — 상가 부수토지 전부를 비사업용 토지로 봄", value: `${nb.commercialSite.excessArea.toFixed(2)} ㎡` },
            ]
          : [
              { label: "상가 몫 건축물 바닥면적 (건물 전체 바닥면적을 연면적 비율로 안분)", value: `${nb.commercialSite.allocatedBaseArea.toFixed(2)} ㎡` },
              // 「지방세법 시행령」 §101①2호 나목 — 상가 건물 시가표준액을 입력했을 때만(상가 부분끼리 비교 · 확인 필요)
              ...(nb.commercialSite.stdPriceTest
                ? [
                    {
                      label: `상가 건물 시가표준액 ${nb.commercialSite.stdPriceTest.buildingStdPrice.toLocaleString("ko-KR")}원 · 상가 부수토지 시가표준액(양도시 개별공시지가 × 면적) ${nb.commercialSite.stdPriceTest.landStdPrice.toLocaleString("ko-KR")}원의 100분의 2와 비교 (상가 부분끼리 비교 — 확인 필요)`,
                      value: nb.commercialSite.stdPriceTest.below ? "미달" : "미달 아님",
                    },
                  ]
                : []),
              {
                label: nb.commercialSite.stdPriceTest?.below
                  ? "시가표준액 100분의 2 미달 — 배율 없이 상가 몫 바닥면적까지 = 인정 기준면적"
                  : `적용 배율 (${nb.commercialSite.multiplier}배) × 상가 몫 바닥면적 = 인정 기준면적`,
                value: `${nb.commercialSite.allowedLandArea.toFixed(2)} ㎡`,
              },
              { label: `상가 부수토지 면적 ${nb.commercialSite.landArea.toFixed(2)} ㎡ 중 기준면적 초과`, value: `${nb.commercialSite.excessArea.toFixed(2)} ㎡` },
            ]
        : []),
      // OH-17 · 1동(PR-A3) — 비과세 한도 초과분과 기준면적 초과분 중 작은 쪽만 비사업용(계획서 Q-C ⓐ · 확인 필요)
      ...(nb.commercialSite?.oh17Dong
        ? [
            {
              label: `상가 부수토지 중 비과세 한도 초과 비율 ${pctText(nb.commercialSite.oh17Dong.limitExcessRatio)} · 기준면적 초과 비율 ${pctText(nb.commercialSite.nonBusinessRatio)} 중 작은 쪽을 비사업용으로 봄 (확인 필요)`,
              value: pctText(nb.commercialSite.oh17Dong.appliedRatio),
            },
          ]
        : []),
      { label: "비사업용 양도차익", value: nb.transferGain },
      {
        label: excludesExcessLandLthd(transferDate, nb.deemedBusiness) ? "장기보유공제 (배제 — §95④3호)" : `장기보유공제 (표1, ${(nb.longTermDeductionRate * 100).toFixed(0)}%)`,
        value: nb.longTermDeductionAmount,
      },
      {
        label: nb.additionalRate > 0
          ? `비사업용토지 양도소득금액 (+${Math.round(nb.additionalRate * 100)}%p 가산)`
          : nb.deemedBusiness
            ? "비사업용토지 양도소득금액 (비사업용 토지로 보지 않아 가산 없음)" // NBL2611-C5 — 수용 의제·유예
            : "비사업용토지 양도소득금액 (위기취득 — 가산 없음)",
        value: nb.incomeAmount,
        isResult: true,
      },
    ],
  };
}

const MIXED_PART_LABEL = {
  housing: "주택분",
  housing_land: "주택 토지",
  housing_building: "주택 건물",
  housing_usage_change: "주택(상가에서 바꾼 부분)", // SR1225-136(결정 14)
  housing_usage_change_land: "주택 토지(상가에서 바꾼 부분)",
  housing_usage_change_building: "주택 건물(상가에서 바꾼 부분)",
  commercial_land: "상가 부수토지",
  commercial_building: "상가 건물",
  non_business_land: "배율 초과 토지(비사업용)",
} as const;

export function buildTotalStep(t: ReturnType<typeof buildTotalTax>, transferDate: Date): MixedUseStep {
  return {
    id: "step-9-total",
    title: "합산 세액",
    legalBasis: "소득세법 §92~§107",
    values: [
      // 파트 차손 통산(「소득세법 시행령」 §167의2① — 1호 같은 세율 → 2호 다른 세율 안분). 합산 양도소득금액은 통산 후 합이다.
      ...(t.partLossOffset ?? []).map((r) => ({
        label:
          `양도차손 통산 — ${MIXED_PART_LABEL[r.from]} 차손을 ${MIXED_PART_LABEL[r.to]}에서 공제` +
          ` (영 §167의2① ${r.scope === "same_group" ? "1호 같은 세율" : "2호 다른 세율 안분"})`,
        value: r.amount,
      })),
      { label: "합산 양도소득금액", value: t.aggregateIncome },
      {
        label: t.basicDeductionPriorUsed ? `기본공제 (같은 해 기사용 ${t.basicDeductionPriorUsed.toLocaleString("ko-KR")} 차감 후)` : "기본공제",
        value: t.basicDeduction,
      },
      { label: "과세표준", value: t.taxBase },
      { label: "산출세액 (기본세율)", value: t.taxByBasicRate },
      // P6 — 비사토가 §104⑤2호 파트로 계산되면 이 값은 0이다(총액에 별도 가산하지 않음).
      // 배율초과가 있는데 「가산세 0원」이 뜨면 중과 누락으로 오해되므로 감춘다.
      // 결과 카드(`MixedUseResultCard`)의 `> 0` 조건부 렌더와 같은 규칙이다.
      ...(t.nonBusinessSurcharge > 0
        ? [{ label: `비사업용토지 ${nblSurchargeText(transferDate)} 가산세`, value: t.nonBusinessSurcharge }]
        : []),
      { label: "양도소득세", value: t.transferTax },
      /**
       * 감면·농특세·가산세 (F17-B) — **0이면 감춘다**. 사용자가 고르지 않은 항목에
       * 「0원」 줄이 뜨면 노이즈이고, 고른 경우에는 근거가 반드시 보여야 한다.
       */
      ...(t.reductionAmount > 0
        ? [
            {
              label: `감면세액${t.reductionType ? ` — ${t.reductionType}` : ""}`,
              value: t.reductionAmount,
            },
            { label: "결정세액", value: t.determinedTax },
          ]
        : []),
      { label: t.localIncomeTaxDetail ? "지방소득세 (지방세법 세율 직접 적용)" : "지방소득세 (10%)", value: t.localTax },
      ...(t.penaltyTax > 0
        ? [{ label: "가산세 (신고불성실·납부지연)", value: t.penaltyTax }]
        : []),
      ...(t.ruralSurtax > 0
        ? [{ label: "농어촌특별세 (감면세액 × 20%)", value: t.ruralSurtax }]
        : []),
      // NH-38 — 농특세 미납분 납부지연가산세(소득세분 가산세와 별도 줄)
      ...(t.ruralSurtaxDelayedPenalty
        ? [{ label: "농어촌특별세 납부지연가산세", value: t.ruralSurtaxDelayedPenalty.penalty }]
        : []),
      // US-29 — 지방소득세 가산세(지방세기본법 §53~§55)
      ...(t.localIncomePenalty && t.localIncomePenalty.total > 0
        ? [{ label: "지방소득세 가산세 (지방세기본법 §53~§55)", value: t.localIncomePenalty.total }]
        : []),
      { label: "총 납부세액", value: t.totalPayable, isResult: true },
    ],
  };
}

/** 보유 중 일부 용도변경 메타 (결과 카드 표시용) — 오케스트레이터에서 로직 무변경 이전(800줄 정책, 2026-10-16). */
export function buildPartialUsageChangeMeta(
  asset: MixedUseAssetInput,
  phdScopeBranch: "case_a_whole_building" | "case_b_housing_only" | undefined,
): MixedUseGainBreakdown["partialUsageChange"] {
  return asset.partialUsageChange
    ? {
        direction: asset.partialUsageChange.direction,
        acqResidentialArea:
          asset.partialUsageChange.acqResidentialArea
          ?? (asset.partialUsageChange.direction === "house_to_commercial"
              ? asset.residentialFloorArea + asset.nonResidentialFloorArea
              : 0),
        acqCommercialArea:
          asset.partialUsageChange.acqCommercialArea
          ?? (asset.partialUsageChange.direction === "house_to_commercial"
              ? 0
              : asset.residentialFloorArea + asset.nonResidentialFloorArea),
        isAreaCustomized:
          asset.partialUsageChange.acqResidentialArea !== undefined
          || asset.partialUsageChange.acqCommercialArea !== undefined,
        // PHD §164⑦ 환산 분기 — calcHousingEstimatedAcq 가 산출
        phdScopeBranch,
      }
    : undefined;
}

/** 비율 표시(소수 둘째 자리까지, 끝 0 생략) — 상가 부수토지 겹침 행 전용. */
function pctText(r: number): string {
  return `${Number((r * 100).toFixed(2))}%`;
}
