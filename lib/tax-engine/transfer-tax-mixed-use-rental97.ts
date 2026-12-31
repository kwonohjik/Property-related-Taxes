/**
 * 겸용주택 × 조특법 §97의3(임대기간 분 특례 공제율)·§97의4(추가 공제율) — **주택부분(부수토지 포함)의 장기보유특별공제** (사용자 결정 2026-12-25).
 *
 * 종전에는 단독 양도에서만 반영하지 않고 고지했다. 함께 양도하면 주택 파트 카드가 일반 엔진을 타서 이미 적용됐으므로 같은 물건의 세액이 갈렸다
 * (실측 주택분 장특 145,116,278 ↔ 349,767,441).
 *
 * ## 근거
 * - §97의3①은 등록한 임대**주택**의 양도를 대상으로 하고 겸용 건물을 빼는 규정이 없다. 요건을 갖춘 부분에만 적용한 회신이 있다 —
 *   서면-2020-부동산-0826(다가구 호별 등록 → 요건을 충족한 임대가구) · 기획재정부 조세정책과-2527(주택과 부수토지 소유자가 다르면 주택부분).
 * - 겸용주택에 조특법 주택 특례를 적용할 때는 주택부분(부수토지 포함)에만 적용한다 — 재산세과-1174(§98의3 · 주택 면적이 상가보다 큰 경우의
 *   질의) · 법령해석과-103(§99의2). 상가부분과 배율 초과 토지(비사업용)는 대상이 아니다.
 * - 조특령 §97②(→ 소득령 §122④ — 주택이 더 크면 전체를 주택으로)은 §97① 단서 건설임대주택 전용이고 §97의3·§97의4에는 준용이 없다.
 * - 겸용주택 × §97의3을 직접 다룬 해석례는 찾지 못했다 → 결과 카드가 「확인 필요」를 적는다(`mixedUseHousingOnly`).
 *
 * ## 계산
 * 겸용 엔진은 주택 토지·건물의 공제액을 **각각 절사**해 더한다. 특례도 파트마다 일반 경로(`applyRental97Lthd`)와 같은 식으로 절사한다 —
 * 함께 양도 파트 카드(`mixed-use-part-cards.ts` — 카드마다 일반 경로)와 원 단위로 같다. 임대기간 분 비율과 §97의3 채택(신청은 주택 단위 — 같은 조 ③)은 두 파트가 함께 쓴다.
 */
import { RENTAL_97_LTHD_IDS, evaluateRental97Lthd } from "./transfer-reductions/rental-97-router";
import { applyRentalGainShare } from "./transfer-reductions/rental-97-shared-helpers";
import type { Rental97Result } from "./transfer-reductions/types";
import { applyFairMarketRatio } from "./tax-utils";
import { shouldApplyRental973Special, table2ProvisoExcludedReason } from "./transfer-tax-lthd-rental97";
import { splitLthdEchoWithRental97 } from "./transfer-tax-lthd-rental97-split";
import { isLthdExclusionClause4Era } from "./legal-codes/transfer-lthd-exclusion";
import { TRANSFER_AMENDMENT_2027 } from "./legal-codes/transfer-amendment-2027";
import type { MixedPartLthdEcho, MixedUseAssetInput, MixedUseHousingPart } from "./types/transfer-mixed-use.types";

const PARTS = ["land", "building"] as const;

export interface MixedRental97Outcome {
  housingPart: MixedUseHousingPart;
  /** 결과 카드·신고서 코드용 상세 — 판정하지 않았으면(미선택·공제 배제·거주주택 특례·과세 차익 없음) undefined */
  detail?: Rental97Result;
  /** 선택했는데 판정하지 않은 사유 */
  notice?: string;
}

export function applyMixedRental97(args: {
  asset: MixedUseAssetInput;
  transferDate: Date;
  housingPart: MixedUseHousingPart;
  /** §95② 괄호 배제 — 미등기 · §104⑦ 다주택 중과 주택 */
  lthdExcluded: boolean;
  /** 영 §155⑳ 거주주택으로 비과세를 판정했는가 — 그 자산은 «거주주택»이다 */
  isRentalResidence: boolean;
}): MixedRental97Outcome {
  const { asset, transferDate, housingPart, lthdExcluded, isRentalResidence } = args;
  const selected = (asset.reductions ?? []).filter((r) => RENTAL_97_LTHD_IDS.has(r.type));
  const partLthd = housingPart.partLthd;
  if (selected.length === 0 || !partLthd) return { housingPart };
  if (isRentalResidence) {
    return {
      housingPart,
      notice:
        "선택한 장기보유특별공제 특례(조세특례제한법 §97의3①·§97의4①)는 이 계산에 반영되지 않았습니다. 양도하는 겸용주택의 주택부분을 «거주주택»(소득세법 시행령 §155⑳)으로 " +
        "보았고 §97의3·§97의4는 «임대주택»에 붙는 특례이므로 선택 자체를 재확인하시기 바랍니다.",
    };
  }
  if (lthdExcluded) {
    return {
      housingPart,
      notice:
        `선택한 장기보유특별공제 특례(조세특례제한법 §97의3①·§97의4①)는 이 계산에 반영되지 않았습니다 — 주택부분이 장기보유특별공제를 배제하는 자산입니다(${isLthdExclusionClause4Era(transferDate) ? TRANSFER_AMENDMENT_2027.LTHD_EXCLUSION : "소득세법 §95② 괄호"}).`,
    };
  }
  const gains = { land: Math.max(partLthd.land.taxableGain, 0), building: Math.max(partLthd.building.taxableGain, 0) };
  const totalGain = gains.land + gains.building;
  if (totalGain <= 0) return { housingPart };

  // 기준시가는 감면 카드 값(주택부분 + 부수토지)만 쓴다 — 자산 기준시가 폴백이 없다(⑧이 요구한다).
  const evaluated = evaluateRental97Lthd(asset.reductions, {
    transferDate,
    acquisitionDate: asset.buildingAcquisitionDate,
    landAcquisitionDate: asset.landAcquisitionDate,
    contractDate: asset.assetContractDate,
  });
  if (!evaluated?.isEligible) return { housingPart, detail: evaluated };

  const useTable2 = housingPart.longTermDeductionTable === 2;

  if (evaluated.effectCategory === "long_term_holding_special" && evaluated.overrideRate !== undefined) {
    const override = evaluated.overrideRate;
    const parts = PARTS.map((part) => {
      const baseRate = partLthd[part].longTermRate;
      const rentalGain = applyRentalGainShare(gains[part], evaluated);
      const nonRentalGain = gains[part] - rentalGain;
      const nonRentalDeduction = applyFairMarketRatio(nonRentalGain, baseRate);
      const deduction = applyFairMarketRatio(rentalGain, override) + nonRentalDeduction;
      return { part, gain: gains[part], baseRate, rentalGain, nonRentalGain, nonRentalDeduction, deduction };
    });
    const sum = (pick: (p: (typeof parts)[number]) => number) => parts.reduce((s, p) => s + pick(p), 0);
    const deductionWithSpecial = sum((p) => p.deduction);
    const deductionWithoutSpecial = housingPart.longTermDeductionAmount;
    const specialApplied = shouldApplyRental973Special(deductionWithSpecial, deductionWithoutSpecial);
    const detail: Rental97Result = {
      ...evaluated,
      mixedUseHousingOnly: true,
      gainApplied: totalGain,
      rentalGainApplied: sum((p) => p.rentalGain),
      nonRentalGainApplied: sum((p) => p.nonRentalGain),
      specialApplied,
      deductionWithSpecial,
      deductionWithoutSpecial,
      deductionApplied: specialApplied ? deductionWithSpecial : deductionWithoutSpecial,
      splitParts: parts.map(({ nonRentalDeduction: _rest, ...p }) => ({ ...p, remainder: 0 })), // 파트마다 절사해 잔액이 없다
    };
    if (!specialApplied) return { housingPart, detail };
    const [land, building] = parts.map((p) =>
      partEcho(partLthd[p.part], p.deduction, { kind: "special", rate: override, rentalGain: p.rentalGain, nonRentalGain: p.nonRentalGain, nonRentalDeduction: p.nonRentalDeduction }),
    );
    return { housingPart: withPartLthd(housingPart, land, building), detail };
  }

  if (evaluated.effectCategory === "long_term_holding_additional" && evaluated.additionalRate !== undefined) {
    // §97의4① 단서 — 표2 대상이면 가산하지 않는다(일반 경로와 같은 사유)
    if (useTable2) {
      return {
        housingPart,
        detail: { id: evaluated.id, isEligible: false, ineligibleReasons: [table2ProvisoExcludedReason()], legalBasis: evaluated.legalBasis, effectCategory: evaluated.effectCategory },
      };
    }
    const rate = evaluated.additionalRate;
    // 기본 공제율이 0(보유 3년 미만)인 파트에는 가산하지 않는다
    const parts = PARTS.map((part) => {
      const baseRate = partLthd[part].longTermRate;
      return { part, gain: gains[part], baseRate, deduction: baseRate > 0 ? applyFairMarketRatio(gains[part], baseRate + rate) : 0 };
    });
    const [land, building] = parts.map((p) => partEcho(partLthd[p.part], p.deduction, p.baseRate > 0 ? { kind: "additional", rate } : undefined));
    return {
      housingPart: withPartLthd(housingPart, land, building),
      detail: { ...evaluated, mixedUseHousingOnly: true, gainApplied: totalGain, deductionApplied: land.longTermDeduction + building.longTermDeduction, splitParts: parts.map((p) => ({ ...p, remainder: 0 })) },
    };
  }
  return { housingPart, detail: evaluated };
}

/** 특례를 적용한 파트 echo — 보유분·거주분은 일반 분리취득과 같은 규약(임대기간 분 공제는 보유분)이다. */
function partEcho(p: MixedPartLthdEcho, deduction: number, rental97Lthd: MixedPartLthdEcho["rental97Lthd"]): MixedPartLthdEcho {
  const split = splitLthdEchoWithRental97({ baseRate: p.longTermRate, holdingOnlyRate: p.holdingDeductionRate, deduction, rental97: rental97Lthd });
  return {
    ...p,
    longTermDeduction: deduction,
    holdingDeductionAmount: split.holdingDeductionAmount!,
    residenceDeductionAmount: split.residenceDeductionAmount!,
    ...(rental97Lthd ? { rental97Lthd } : {}),
  };
}

/** 바뀐 파트 공제액으로 주택분 합계·소득금액·고가주택 echo를 맞춘다. */
export function withPartLthd(h: MixedUseHousingPart, land: MixedPartLthdEcho, building: MixedPartLthdEcho): MixedUseHousingPart {
  const longTermDeductionAmount = land.longTermDeduction + building.longTermDeduction;
  return {
    ...h,
    longTermDeductionAmount,
    incomeAmount: h.proratedTaxableGain - longTermDeductionAmount,
    holdingDeductionAmount: land.holdingDeductionAmount + building.holdingDeductionAmount,
    residenceDeductionAmount: land.residenceDeductionAmount + building.residenceDeductionAmount,
    partLthd: { land, building },
    ...(h.highValueExcessRuling
      ? { highValueExcessRuling: { ...h.highValueExcessRuling, landLongTermDeduction: land.longTermDeduction, buildingLongTermDeduction: building.longTermDeduction } }
      : {}),
  };
}
