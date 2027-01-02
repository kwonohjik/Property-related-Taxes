/**
 * 겸용주택 × 조특법 §98의2(지방 미분양주택) — **주택부분(부수토지 포함)**의 장기보유특별공제·세율 특칙 (사용자 결정 2026-12-25).
 *
 * 종전에는 단독 양도에서만 반영하지 않고 고지했다. 함께 양도하면 주택 파트 카드가 일반 엔진 STEP 4.05(`transfer-tax-lthd-982-step.ts`)를 타서
 * 이미 적용됐으므로 같은 물건의 공제액이 갈렸다(실측 주택분 장특 313,072,764 ↔ 417,430,353).
 *
 * ## 근거
 * - §98의2①은 「지방 미분양**주택**을 양도함으로써 발생하는 소득」이 대상이고 겸용 건물을 빼는 규정이 없다. 1호 = 양도차익 × 소득세법 §95② 표2
 *   보유기간별 공제율, 2호 = 같은 법 §104①1호 세율(단기세율 배제).
 * - 겸용주택의 미분양주택 특례는 주택부분(부수토지 포함)에만 적용한다 — 재산세과-1174(§98의3). §98의2를 겸용주택에 적용한 해석례는 찾지 못했다
 *   → 결과 경고가 「확인 필요」를 적는다.
 * - ①은 §95② 「각 표 외의 부분 **본문**」만 배제하므로 단서(1세대1주택 표2 보유+거주) 대상이면 그 공제율을 유지한다. 토지를 주택보다 먼저 취득해
 *   토지분 공제율이 §98의2 공제율보다 작으면 토지만 바꾼다(일반 경로와 같다 — `transfer-tax-lthd-982-split.ts`).
 *
 * ## 계산
 * 토지·건물 파트마다 자기 보유연수의 공제율을 곱하고 각각 절사한다 — 함께 양도 파트 카드(카드마다 일반 엔진)와 원 단위로 같다.
 * §97의3·§97의4와의 병용은 조특법 §127⑦로 ⑤·⑧·⑫가 막는다.
 */
import { excludesExcessLandLthd } from "./data/nbl-surcharge-rate-history";
import { resolveMixedNblRate } from "./transfer-tax-mixed-use-nbl-rate";
import { table2HoldingRateAt } from "./data/lthd-table2-era";
import { applyRate } from "./tax-utils";
import { resolveIncomeDeduction } from "./transfer-reductions/income-deduction-router";
import { stripAcquisitionCauseGatedReductions } from "./transfer-reductions/unsold-98-acquisition-cause";
import type { UnsoldHybridResult } from "./transfer-reductions/unsold-hybrid";
import { UNSOLD982_EXCESS_LAND_NOTICE, landUnsold982NoticeText, withUnsold982LthdEcho } from "./transfer-reductions/unsold-hybrid-p4";
import { exceedsRate, unsold982PartEcho } from "./transfer-tax-lthd-982-split";
import { calcLongTermRate } from "./transfer-tax-mixed-use-inheritance";
import { withPartLthd } from "./transfer-tax-mixed-use-rental97";
import type { MixedPartLthdEcho, MixedUseAssetInput, MixedUseHousingPart } from "./types/transfer-mixed-use.types";

export interface MixedUnsold982Outcome {
  housingPart: MixedUseHousingPart;
  /** 결과 카드·신고서 코드용 상세 — 선택하지 않았거나 과세 차익이 없거나 미등기면 undefined */
  detail?: UnsoldHybridResult;
  /** 적용 범위 고지 또는 취득 원인 때문에 적용하지 않은 사유 */
  notices: string[];
}

const HOUSING_ONLY_NOTICE =
  "조특법 §98의2 특례(장기보유특별공제 표2 보유기간별 공제율 · 기본세율)는 겸용주택의 주택부분과 그 부수토지에만 적용하고 상가부분과 배율 초과 토지에는 " +
  "적용하지 않았습니다 — 다른 미분양주택 특례의 회신(재산세과-1174)과 같은 방식입니다. 이 조문을 겸용주택에 적용한 해석례는 찾지 못해 확인이 필요합니다.";

export function applyMixedUnsold982(args: {
  asset: MixedUseAssetInput;
  transferDate: Date;
  transferPrice: number;
  housingPart: MixedUseHousingPart;
  isUnregistered: boolean;
}): MixedUnsold982Outcome {
  const { asset, transferDate, transferPrice, housingPart, isUnregistered } = args;
  const none: MixedUnsold982Outcome = { housingPart, notices: [] };
  const selected = (asset.reductions ?? []).filter((r) => r.type === "unsold_98_2");
  const partLthd = housingPart.partLthd;
  // 미등기는 조특법 §129②로 적용하지 않는다 — 고지는 `computeMixedUsePostTax`가 모든 감면에 한 번에 한다.
  if (selected.length === 0 || !partLthd || isUnregistered) return none;
  const gated = stripAcquisitionCauseGatedReductions(selected, asset.acquisitionCause, asset.inheritedPresaleCompletedByHeir);
  if (!gated.reductions?.length) return { housingPart, notices: gated.notices };
  // 취득일 = 건물 취득일 — 겸용 감면 판정(중과 배제 선판정·주택분 차감)과 같은 인자
  const detail = resolveIncomeDeduction(gated.reductions, {
    transferDate, transferPrice, transferIncome: 0,
    acquisitionDate: asset.buildingAcquisitionDate,
    assetContractDate: asset.assetContractDate,
    acquisitionCause: asset.acquisitionCause,
  }).unsold982Detail;
  // 배율 초과분(비사업용 토지 파트)은 표1이다 — §98의2 공제율과 다를 때만 확인을 안내한다(일반 주택 `transfer-tax-lthd-982-step.ts`와 같은 문구).
  const landYears = partLthd.land.holdingYears ?? 0;
  const excessNotices =
    detail?.isEligible && housingPart.nonBusinessTransferredGain > 0 && !excludesExcessLandLthd(transferDate, resolveMixedNblRate(asset, transferDate).deemedBusiness) && exceedsRate(table2HoldingRateAt(transferDate, landYears), calcLongTermRate(landYears, 0, false, false, transferDate, "non_house"))
      ? [UNSOLD982_EXCESS_LAND_NOTICE]
      : [];
  if (Math.max(partLthd.land.taxableGain, 0) + Math.max(partLthd.building.taxableGain, 0) <= 0) return { housingPart, notices: excessNotices };
  if (!detail?.isEligible) return { housingPart, detail, notices: [] };

  const rateOf = (p: MixedPartLthdEcho) => table2HoldingRateAt(transferDate, p.holdingYears ?? 0);
  const echoOf = (p: MixedPartLthdEcho): MixedPartLthdEcho => {
    const rate = rateOf(p);
    const deduction = applyRate(Math.max(p.taxableGain, 0), rate);
    return {
      ...p, longTermRate: rate, longTermDeduction: deduction, holdingDeductionRate: rate, residenceDeductionRate: 0,
      holdingDeductionAmount: deduction, residenceDeductionAmount: 0, unsold982Lthd: unsold982PartEcho(transferDate),
    };
  };
  const land = echoOf(partLthd.land);
  const building = echoOf(partLthd.building);
  const holding = {
    holdingRatePct: Math.round(building.longTermRate * 100),
    holdingDeduction: land.longTermDeduction + building.longTermDeduction,
    ...(land.longTermRate !== building.longTermRate ? { landHoldingRatePct: Math.round(land.longTermRate * 100) } : {}),
  };

  if (housingPart.longTermDeductionTable === 2 && housingPart.longTermDeductionAmount > 0) {
    const ap = housingPart.appurtenantLthd;
    if (partLthd.land.taxableGain <= 0 || !exceedsRate(land.longTermRate, partLthd.land.longTermRate) || !ap) {
      return {
        housingPart,
        detail: withUnsold982LthdEcho(detail, { outcome: "one_house_table2_kept", ...holding, appliedDeduction: housingPart.longTermDeductionAmount }),
        notices: excessNotices, // 공제액이 바뀌지 않아 적용 범위 고지를 붙이지 않는다(§155⑳ 카드의 「미반영」 고지와 부딪친다). 유지 사유는 감면 카드가 적는다.
      };
    }
    // 토지를 주택보다 먼저 취득 — 토지만 §98의2 공제율이 더 크다(기본통칙 95-0…1의 표1 자리). 건물은 1세대1주택 표2 그대로다. 일반 주택 분리취득과 같은 규칙.
    const next = withPartLthd(housingPart, land, partLthd.building);
    delete next.appurtenantLthd; // 통칙 후보는 토지 공제율에 쓰이지 않았다
    if (next.landHoldingResidenceRateUsed !== undefined) next.landHoldingResidenceRateUsed = false;
    return {
      housingPart: next,
      detail: withUnsold982LthdEcho(detail, { outcome: "land_table2_holding", ...holding, appliedDeduction: next.longTermDeductionAmount, buildingDeduction: partLthd.building.longTermDeduction }),
      notices: [
        HOUSING_ONLY_NOTICE,
        ...excessNotices,
        landUnsold982NoticeText({ landHoldingYears: land.holdingYears ?? 0, houseHoldingYears: ap.houseHoldingYears, table2Rate: ap.table2Rate, rate982: land.longTermRate, source: ap.basis.source }),
      ],
    };
  }
  return {
    housingPart: {
      ...withPartLthd(housingPart, land, building),
      longTermDeductionRate: building.longTermRate,
      holdingDeductionRate: building.longTermRate,
      residenceDeductionRate: 0,
      lthd982Applied: true,
    },
    detail: withUnsold982LthdEcho(detail, {
      outcome: "table2_holding", ...holding, appliedDeduction: holding.holdingDeduction,
    }),
    notices: [HOUSING_ONLY_NOTICE, ...excessNotices],
  };
}
