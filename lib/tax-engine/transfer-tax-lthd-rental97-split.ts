/**
 * 장기보유특별공제 L-2' — **토지·건물 분리 자산**의 조특법 §97의3(특례 공제율)·§97의4(추가 공제율) 적용 leaf.
 *
 * 종전에는 `calcLongTermHoldingDeduction`의 split 분기가 L-2' 평가보다 먼저 return해, 토지·건물 취득일이 다른 주택은
 * 요건을 갖춰도 특례가 고지 없이 빠졌다(실측: 장특 90,000,000 = 특례 없음과 같은 값).
 *
 * ## 근거
 * - 대상: 주택과 부수토지의 소유자가 **다르면 주택부분만** 특례 대상이다 — 기획재정부 조세정책과-2527(2023.12.27.) ·
 *   서면-2022-법규재산-1310. ⇒ 두 파트를 모두 본인이 소유하면 둘 다, 건물만 소유하면 건물만, 토지만 소유하면 적용하지 않는다.
 *   §97의4에는 정면 해석례가 없어 같은 기준을 쓴다(§97 장기임대주택 — 서면4팀-3421(2006.10.11.)도 토지 소유자 배제).
 * - 산식: 「임대기간 중에 발생한 양도차익 × 특례율 + 그 외 나머지 양도차익 × **자산의 보유기간별 공제율**」 —
 *   사전-2021-법령해석재산-1392 · 사전-2026-법규재산-0439. ⇒ 나머지 양도차익은 토지·건물 각자의 보유연수로 정한 공제율이다.
 * - 임대기간 분 비율(조특령 §97의3⑤ (B−C)÷(D−E))은 **주택(부수토지 포함)의 기준시가** 하나로 낸다. 취득일이 다르면 E는 토지는 토지
 *   취득일, 건물은 건물 취득일 기준시가의 합계로 입력받는다 — 이 합산 방식을 정한 규정·해석례는 찾지 못했다(카드가 「확인 필요」 고지).
 *
 * 배율 초과 부수토지(비사업용 토지) 파트는 주택에 부수되는 토지가 아니므로 특례 대상에서 뺀다 — 호출자가 표1로 따로 공제한다.
 */
import { lthdOfSamePieceParts } from "./lthd-same-piece";
import { RENTAL_97_LAND_OWNER_DIFFERS } from "./legal-codes/transfer-rental-housing";
import { evaluateRental97Lthd } from "./transfer-reductions/rental-97-router";
import { applyRentalGainShare } from "./transfer-reductions/rental-97-shared-helpers";
import type { Rental97IneligibleReason, Rental97Result, Rental97SplitPartEcho } from "./transfer-reductions/types";
import { deriveSplitLthdEcho } from "./transfer-tax-split-display";
import { applyFairMarketRatio } from "./tax-utils";
import { shouldApplyRental973Special, table2ProvisoExcludedReason } from "./transfer-tax-lthd-rental97";
import type { SplitGainResult, SplitPartResult } from "./types/transfer-split-gain.types";
import type { TransferTaxInput } from "./types/transfer.types";

export interface SplitRental97PartInput {
  /** 과세대상 양도차익(음수 가능) */
  taxableGain: number;
  /** 그 파트의 §95② 공제율 */
  rate: number;
}

export interface SplitRental97Outcome {
  detail: Rental97Result | undefined;
  /** 특례·추가율을 실제로 적용했을 때만 — 없으면 호출자의 일반 공제액 그대로다 */
  applied?: Record<"land" | "building", { deduction: number; rental97: NonNullable<SplitPartResult["rental97Lthd"]> | undefined }>;
}

function ineligible(d: Rental97Result, reason: Rental97IneligibleReason): Rental97Result {
  return { id: d.id, isEligible: false, ineligibleReasons: [reason], legalBasis: d.legalBasis, effectCategory: d.effectCategory };
}

export function applyRental97ToSplit(args: {
  input: TransferTaxInput;
  selfOwns: SplitGainResult["selfOwns"];
  land: SplitRental97PartInput;
  building: SplitRental97PartInput;
  /** 호출자가 계산한 일반 공제액(배율 초과분 제외) */
  generalDeduction: number;
  useTable2: boolean;
}): SplitRental97Outcome {
  const { input, selfOwns, useTable2 } = args;
  const evaluated = evaluateRental97Lthd(input.reductions, {
    transferDate: input.transferDate,
    acquisitionDate: input.acquisitionDate,
    contractDate: input.assetContractDate,
    stdPriceAtAcquisition: input.standardPriceAtAcquisition,
    stdPriceAtTransfer: input.standardPriceAtTransfer,
    // 토지도 본인 소유일 때만 토지 취득일이 안분에 관여한다.
    landAcquisitionDate: selfOwns === "both" ? input.landAcquisitionDate : undefined,
  });
  if (!evaluated?.isEligible) return { detail: evaluated };

  if (selfOwns === "land_only") {
    return {
      detail: ineligible(evaluated, {
        code: "LAND_OWNER_DIFFERS",
        message:
          "주택(건물)과 부수토지의 소유자가 다르면 주택부분만 특례 대상이라, 토지만 소유한 경우에는 적용하지 않습니다" +
          (evaluated.id === "rental_97_4" ? " (§97의3 해석례와 같은 기준 — §97의4에는 정면 해석례가 없어 확인이 필요합니다)." : "."),
        legalBasis: RENTAL_97_LAND_OWNER_DIFFERS,
      }),
    };
  }

  const gains = { land: Math.max(args.land.taxableGain, 0), building: Math.max(args.building.taxableGain, 0) };
  const totalGain = gains.land + gains.building;
  const keys = selfOwns === "both" ? (["land", "building"] as const) : (["building"] as const);
  const rateOf = { land: args.land.rate, building: args.building.rate };

  if (evaluated.effectCategory === "long_term_holding_special" && evaluated.overrideRate !== undefined) {
    if (selfOwns === "building_only" && evaluated.rentalGainRatio < 1) {
      return {
        detail: ineligible(evaluated, {
          code: "BUILDING_ONLY_PRORATION_UNSETTLED",
          message:
            "건물만 소유한 주택은 임대기간 분 양도차익 안분에 건물분 기준시가가 필요한데 이 계산은 주택+부속토지 합계만 받습니다. " +
            "합계로 대신 안분하지 않고 특례를 적용하지 않은 금액으로 계산했습니다 — 확인이 필요합니다.",
          legalBasis: "조특령 §97의3⑤",
        }),
      };
    }
    const override = evaluated.overrideRate;
    // 임대기간 분 = 주택 전체에서 한 번 절사하고 건물이 잔액을 받는다 — 두 파트의 일반 공제율이 같으면 분리하지 않은 계산과 같은 값이다.
    const rentalTotal = applyRentalGainShare(totalGain, evaluated);
    const landRental = Math.min(applyRentalGainShare(gains.land, evaluated), rentalTotal);
    const rental = { land: landRental, building: rentalTotal - landRental };
    const nonRental = { land: gains.land - rental.land, building: gains.building - rental.building };
    const [landSpecial, buildingSpecial] = lthdOfSamePieceParts([
      { taxableGain: rental.land, rate: override },
      { taxableGain: rental.building, rate: override },
    ]);
    const [landRest, buildingRest] = lthdOfSamePieceParts([
      { taxableGain: nonRental.land, rate: args.land.rate },
      { taxableGain: nonRental.building, rate: args.building.rate },
    ]);
    const deduction = { land: landSpecial + landRest, building: buildingSpecial + buildingRest };
    const withSpecial = deduction.land + deduction.building;
    // 신청은 주택 단위다(조특법 §97의3③) — 두 파트 합계로 비교한다.
    const specialApplied = shouldApplyRental973Special(withSpecial, args.generalDeduction);
    const splitParts: Rental97SplitPartEcho[] = keys.map((part) => ({
      part,
      gain: gains[part],
      rentalGain: rental[part],
      nonRentalGain: nonRental[part],
      baseRate: rateOf[part],
      deduction: deduction[part],
      remainder: deduction[part] - applyFairMarketRatio(rental[part], override) - applyFairMarketRatio(nonRental[part], rateOf[part]),
    }));
    const detail: Rental97Result = {
      ...evaluated,
      gainApplied: totalGain,
      rentalGainApplied: rentalTotal,
      nonRentalGainApplied: totalGain - rentalTotal,
      specialApplied,
      deductionWithSpecial: withSpecial,
      deductionWithoutSpecial: args.generalDeduction,
      deductionApplied: specialApplied ? withSpecial : args.generalDeduction,
      splitParts,
    };
    if (!specialApplied) return { detail };
    const partEcho = (part: "land" | "building", rest: number) => ({
      deduction: deduction[part],
      rental97: {
        kind: "special" as const,
        rate: override,
        rentalGain: rental[part],
        nonRentalGain: nonRental[part],
        nonRentalDeduction: rest,
      },
    });
    return { detail, applied: { land: partEcho("land", landRest), building: partEcho("building", buildingRest) } };
  }

  if (evaluated.effectCategory === "long_term_holding_additional" && evaluated.additionalRate !== undefined) {
    if (useTable2) return { detail: ineligible(evaluated, table2ProvisoExcludedReason()) };
    // §97의4① — 「보유기간별 공제율에 추가공제율을 더한 공제율」. 기본 공제율이 0(보유 3년 미만)인 파트에는 가산하지 않는다.
    const combined = {
      land: args.land.rate > 0 ? args.land.rate + evaluated.additionalRate : 0,
      building: args.building.rate > 0 ? args.building.rate + evaluated.additionalRate : 0,
    };
    const [land, building] = lthdOfSamePieceParts([
      { taxableGain: gains.land, rate: combined.land },
      { taxableGain: gains.building, rate: combined.building },
    ]);
    const deduction = { land, building };
    const partEcho = (part: "land" | "building") => ({
      deduction: deduction[part],
      rental97: rateOf[part] > 0 ? { kind: "additional" as const, rate: evaluated.additionalRate! } : undefined,
    });
    return {
      detail: {
        ...evaluated,
        gainApplied: totalGain,
        deductionApplied: land + building,
        splitParts: keys.map((part) => ({
          part,
          gain: gains[part],
          baseRate: rateOf[part],
          deduction: deduction[part],
          remainder: deduction[part] - applyFairMarketRatio(gains[part], combined[part]),
        })),
      },
      applied: { land: partEcho("land"), building: partEcho("building") },
    };
  }
  return { detail: evaluated };
}

/**
 * 파트 공제액의 보유분·거주분 분해(표시 전용) — §97의3 특례 공제율은 「§95②에도 불구하고」 적용하는 단일 율이라 거주기간별 공제율이
 * 아니다. 임대기간 분 공제는 보유분에 넣고 거주분은 그 밖의 양도차익 몫만이다(비분리 경로 `transfer-tax-lthd-steps.ts`와 같은 규약 — 가정).
 */
export function splitLthdEchoWithRental97(args: {
  baseRate: number;
  holdingOnlyRate: number;
  deduction: number;
  rental97: SplitPartResult["rental97Lthd"];
}): ReturnType<typeof deriveSplitLthdEcho> {
  const { baseRate, holdingOnlyRate, deduction, rental97 } = args;
  if (rental97?.kind !== "special") return deriveSplitLthdEcho({ totalRate: baseRate, holdingOnlyRate, deduction });
  const rest = deriveSplitLthdEcho({ totalRate: baseRate, holdingOnlyRate, deduction: rental97.nonRentalDeduction });
  return { ...rest, holdingDeductionAmount: deduction - rest.residenceDeductionAmount! };
}

/**
 * §98의2 특칙이 장특 총액을 대체했으면 파트에 실어 둔 임대 특례를 걷어 낸다 — 남겨 두면 분리 카드·신고서가 적용하지 않은 특례율을 적는다.
 * 파트 값은 특례를 고르지 않았을 때와 같은 일반 공제액·분해로 돌아간다(`longTermRate`는 처음부터 일반 공제율이다).
 */
export function clearSplitRental97(splitDetail: SplitGainResult | undefined): void {
  if (!splitDetail || (!splitDetail.land.rental97Lthd && !splitDetail.building.rental97Lthd)) return;
  const parts = [splitDetail.land, splitDetail.building];
  const general = lthdOfSamePieceParts(
    parts.map((p, i) => ({
      taxableGain: splitDetail.selfOwns === (i === 0 ? "building_only" : "land_only") ? 0 : (p.taxableGainAfterProration ?? p.gain),
      rate: p.longTermRate,
    })),
  );
  parts.forEach((p, i) => {
    delete p.rental97Lthd;
    p.longTermDeduction = general[i];
    if (p.holdingDeductionRate !== undefined) {
      Object.assign(p, deriveSplitLthdEcho({ totalRate: p.longTermRate, holdingOnlyRate: p.holdingDeductionRate, deduction: general[i] }));
    }
  });
}
