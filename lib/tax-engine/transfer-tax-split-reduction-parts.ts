/**
 * 토지·건물을 따로 취득한 자산 — 조특법 §77 · §77의2 · §77의3 감면의 취득 시기 요건을 **토지와 건물 각각의 취득일**로 판정한다.
 *
 * §77은 2026-10-11 사용자 결정(5B — `buildPublicExpropriationParts`)이고, 대토보상(§77의2) · 개발제한구역(§77의3)은 2026-12-25 사용자 결정이다.
 * 종전에는 두 감면이 건물 취득일 하나로 자산 전체를 판정해, 늦게 취득한 토지까지 감면하거나 먼저 취득한 토지의 감면이 통째로 빠졌다.
 * §77의3은 감면율(40% · 25%)까지 파트마다 갈린다. 판정이 갈리지 않으면 종전 자산 단위 계산 그대로다. 다필지는 `transfer-tax-parcel-reduction-parts.ts`가 맡는다.
 */
import { buildPublicExpropriationParts } from "./public-expropriation-reduction";
import { partClauseBasisOf } from "./public-expropriation-reduction";
import { reductionAcquisitionDatesOf } from "./public-expropriation-reduction";
import { withAdoptedAcquisitionDates } from "./public-expropriation-reduction";
import type { ReductionAcquisitionDates } from "./public-expropriation-reduction";
import { isJudgedReduction, tierByAcquisitionDate } from "./transfer-tax-parcel-reduction-parts";
import type { JudgedReduction, ReductionPartsByType } from "./transfer-tax-parcel-reduction-parts";
import type { Excluded992Parts } from "./transfer-tax-parcel-reduction-parts";
import { excluded992LandIncome, isExistingHouse992 } from "./transfer-reductions/excess-land-scope";
import { evaluateHybridFromReduction } from "./transfer-reductions/unsold-hybrid";
import { markedReductionType } from "./transfer-reduction-choice";
import type { SplitPartKey } from "./transfer-tax-split-part-key";
import type { SplitPartRateResult } from "./transfer-tax-split-rate";
import type { SplitGainResult } from "./types/transfer-split-gain.types";
import type { TransferTaxInput } from "./types/transfer.types";

interface SplitUnit {
  name: "토지분" | "건물분";
  keys: SplitPartKey[];
  income: number;
  dates: ReductionAcquisitionDates;
}

/** 토지 · 건물 — 둘 다 본인 소유인 별개취득 자산만(§77 5B와 같은 게이트 · 배율 초과 부수토지는 토지다). */
function splitUnitsOf(input: TransferTaxInput, splitDetail: SplitGainResult | undefined): [land: SplitUnit, building: SplitUnit] | undefined {
  const parts = buildPublicExpropriationParts(input, splitDetail);
  if (!parts) return undefined;
  return [
    { name: "토지분", keys: ["land", "non_business_land"], income: parts.land.income, dates: reductionAcquisitionDatesOf(input, "land") },
    { name: "건물분", keys: ["building"], income: parts.building.income, dates: reductionAcquisitionDatesOf(input) },
  ];
}

/** 토지 · 건물의 감면 순위 — 같으면 `undefined`. */
function tiersIfSplit(r: JudgedReduction, input: TransferTaxInput, units: readonly SplitUnit[]): number[] | undefined {
  const tierOf = tierByAcquisitionDate(r, input);
  const tiers = tierOf && units.map((u) => tierOf(u.dates));
  return tiers && tiers[0] !== tiers[1] ? tiers : undefined;
}

/**
 * 토지 · 건물의 감면 순위(0 = 감면 없음, 클수록 감면율이 높다) — 갈리는 자산에만 있다.
 *
 * 「소득세법」 §103② — 「감면소득금액이 있는 경우에는 그 감면소득금액 외의 양도소득금액에서 먼저 공제」한다. 파트 내부 기본공제 배분
 * (`evaluateSplitPartTax`)이 순위가 낮은 파트부터 주게 하는 데 쓴다. 세액 계산(STEP 7)이 감면 계산보다 앞서므로 입력만으로 판정한다 —
 * 단건·다건이 같은 술어를 쓴다(단건은 `adoptedSplitReductionTiers`로 채택한 이월과세 시나리오의 취득일을 얹는다 — 다건은 파트별 기본공제를 신고 단위로 다시 나눠 이 순위에 기대지 않는다). 겹친 감면(§127⑦) 중 고른 것이 있으면 그것만 본다.
 */
export function splitReductionTiers(input: TransferTaxInput, splitDetail: SplitGainResult | undefined): { land: number; building: number; nonBusiness?: number } | undefined {
  const marked = markedReductionType(input.reductions ?? []);
  // 조특법 §99의2 감면대상기존주택 5년 이내 — 배율 초과 토지에는 감면이 없다
  if ((marked === undefined || marked === "unsold_99_2") && within5Years992ExcludedOf(input, splitDetail)?.whole) return { land: 1, building: 1, nonBusiness: 0 };
  const units = splitUnitsOf(input, splitDetail);
  if (!units) return undefined;
  for (const r of input.reductions ?? []) {
    if (!isJudgedReduction(r) || (marked !== undefined && r.type !== marked)) continue;
    const tiers = tiersIfSplit(r, input, units);
    if (tiers) return { land: tiers[0], building: tiers[1] };
  }
  return undefined;
}

/** 단건 — 채택한 이월과세 시나리오의 취득일로 구한 순위. */
export const adoptedSplitReductionTiers = (input: TransferTaxInput, effectiveInput: TransferTaxInput, splitDetail: SplitGainResult | undefined): ReturnType<typeof splitReductionTiers> =>
  splitReductionTiers(withAdoptedAcquisitionDates(input, effectiveInput), splitDetail);

/** 조특법 §99의2 감면대상기존주택의 **취득 후 5년 이내 세액감면**에서 뺄 배율 초과 토지 소득 — 요건을 갖춘 경우에만. */
function within5Years992ExcludedOf(input: TransferTaxInput, splitDetail: SplitGainResult | undefined): ReturnType<typeof excluded992LandIncome> {
  const excluded = excluded992LandIncome(input.reductions, splitDetail);
  const row = input.reductions?.find(isExistingHouse992);
  if (!excluded || !row) return undefined;
  const r = evaluateHybridFromReduction(row as Parameters<typeof evaluateHybridFromReduction>[0], { transferDate: input.transferDate, acquisitionDate: input.actualAcquisitionDates?.building ?? input.acquisitionDate, assetContractDate: input.assetContractDate, transferIncome: 0 });
  return r?.isEligible && r.effectCategory === "tax_amount" ? excluded : undefined;
}

function excluded992PartsOf(input: TransferTaxInput, splitDetail: SplitGainResult | undefined, partTax: SplitPartRateResult | undefined): Excluded992Parts | undefined {
  const excluded = within5Years992ExcludedOf(input, splitDetail);
  if (!excluded || !splitDetail?.nonBusinessLandPart) return undefined;
  const netOf = (p: { gain: number; taxableGainAfterProration?: number; longTermDeduction: number }) => (p.taxableGainAfterProration ?? p.gain) - p.longTermDeduction;
  const selfOwns = splitDetail.selfOwns ?? "both";
  const total =
    (selfOwns === "building_only" ? 0 : netOf(splitDetail.land)) + (selfOwns === "land_only" ? 0 : netOf(splitDetail.building)) + netOf(splitDetail.nonBusinessLandPart);
  const eligibleIncome = Math.max(0, total - excluded.income);
  if (!excluded.whole) return { eligibleIncome };
  const keys: SplitPartKey[] = ["land", "building"];
  const clauseBasis = partClauseBasisOf(partTax, (i) => keys.includes(partTax!.parts[i].kind), input.transferDate, true);
  return {
    eligibleIncome,
    parcels: { unit: "split", eligibleIncome, eligibleKeys: keys, eligibleName: "주택과 배율 이내 토지", excludedName: "배율 초과 토지", ...(clauseBasis ? { clauseBasis } : {}) },
  };
}

/** 감면 산식이 쓸 토지 · 건물별 입력. §77은 종전 5B 입력 그대로다(판정은 `calculatePublicExpropriationReduction`이 한다). */
export function buildSplitReductionParts(
  input: TransferTaxInput,
  splitDetail: SplitGainResult | undefined,
  partTax: SplitPartRateResult | undefined,
): ReductionPartsByType | undefined {
  const only992 = excluded992PartsOf(input, splitDetail, partTax);
  const units = splitUnitsOf(input, splitDetail);
  if (!units) return only992 && { byType: { unsold_99_2: only992 } };
  const byType: ReductionPartsByType["byType"] = { ...(only992 ? { unsold_99_2: only992 } : {}), public_expropriation: buildPublicExpropriationParts(input, splitDetail, partTax) };
  for (const r of input.reductions ?? []) {
    if (!isJudgedReduction(r) || r.type === "public_expropriation") continue;
    const tiers = tiersIfSplit(r, input, units);
    if (!tiers) continue;
    const excludedName = units.find((_, i) => tiers[i] === 0)?.name ?? "";
    const slices = units
      .map((u, i) => ({ ...u, tier: tiers[i] }))
      .filter((u) => u.tier > 0)
      .sort((a, b) => a.tier - b.tier)
      .map(({ name, keys, income, tier }) => ({
        name, keys, income, tier,
        clauseBasis: partClauseBasisOf(partTax, (i) => keys.includes(partTax!.parts[i].kind), input.transferDate, true),
      }));
    if (r.type === "gb_designated_land") {
      byType.gb_designated_land = { unit: "split", slices: slices.map(({ tier, ...s }) => ({ ...s, rate: tier as 0.25 | 0.4 })), excludedName };
    } else {
      const [{ income, keys, name, clauseBasis }] = slices;
      byType.replacement_land_comp = { parcels: { unit: "split", eligibleIncome: income, eligibleKeys: keys, eligibleName: name, excludedName, ...(clauseBasis ? { clauseBasis } : {}) } };
    }
  }
  return { byType };
}
