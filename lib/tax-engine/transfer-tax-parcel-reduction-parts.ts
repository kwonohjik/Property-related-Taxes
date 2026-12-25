/**
 * 다필지 — 조특법 §77(수용) · §77의2(대토보상) · §77의3(개발제한구역) 감면의 **취득 시기 요건을 필지마다** 판정한다(사용자 결정 2026-12-25).
 *
 * 세 조문은 「… 이전에 취득한 **토지등**」을 양도한 소득만 감면한다. 종전에는 가장 이른 필지 취득일 하나로 자산 전체를 판정해 늦게 취득한
 * 필지까지 감면했다. 판정이 갈리면 필지를 하나씩 파트로 두고(`buildParcelRateParts`) 요건을 채운 필지의 소득만 감면한다. 갈리지 않으면
 * 종전 자산 단위 계산 그대로다.
 *
 * §77·§77의2는 「사업인정고시일부터 소급하여 2년 이전 취득」 하나라 대상 · 제외 둘로 갈린다. §77의3은 1호(지정일 이전 취득 40%)와
 * 2호(20년 이전 취득 25%)가 있어 필지마다 감면율까지 갈린다.
 *
 * ⚠️ 확인 필요 — 한 자산으로 신고한 여러 필지에 이 요건을 필지별로 적용한다고 정면으로 답한 해석례는 찾지 못했다.
 */
import { TRANSFER } from "./legal-codes";
import { PUBLIC_EXPROPRIATION_SUNSET } from "./public-expropriation-reduction";
import { expropriationAcqCutoff } from "./public-expropriation-reduction";
import { expropriationPartNames } from "./public-expropriation-reduction";
import { inheritedAcquisitionDate } from "./public-expropriation-reduction";
import { partClauseBasisOf } from "./public-expropriation-reduction";
import type { ParcelExpropriationParts, PartClauseBasis, PublicExpropriationParts, ReductionAcquisitionDates } from "./public-expropriation-reduction";
import { REPLACEMENT_LAND_SUNSET } from "./replacement-land-reduction";
import { gbDesignatedLandGateReason, gbRateByAcquisitionDate } from "./gb-designated-land-reduction";
import type { GbParcelSlices } from "./gb-designated-land-reduction";
import { markedReductionType } from "./transfer-reduction-choice";
import { reductionPartWiseOf } from "./reduction-part-wise";
import type { ReductionPartWiseSource } from "./reduction-part-wise";
import { splitPartKeyOf } from "./transfer-tax-split-part-key";
import type { ParcelRatePart } from "./transfer-tax-parcel-rate-parts";
import type { ParcelResult } from "./multi-parcel-transfer";
import type { SplitPartRateResult } from "./transfer-tax-split-rate";
import type { TransferReduction, TransferTaxInput } from "./types/transfer.types";

export type JudgedReduction = Extract<TransferReduction, { type: "public_expropriation" | "replacement_land_comp" | "gb_designated_land" }>;
export type ParcelReductionType = JudgedReduction["type"];

export const isJudgedReduction = (r: TransferReduction): r is JudgedReduction =>
  r.type === "public_expropriation" || r.type === "replacement_land_comp" || r.type === "gb_designated_land";

/**
 * 필지 취득일 → 감면 순위. 0 = 감면 없음, 클수록 감면율이 높다(§77의3은 감면율 그대로, 나머지는 1).
 * 취득일과 무관하게 감면이 성립하지 않는 자산(미등기 §129② · 일몰 후 · 보상액 없음 · 거주 요건 미충족 등)이면 `undefined` — 필지를 가를 이유가 없다.
 */
export function tierByAcquisitionDate(
  r: JudgedReduction,
  input: TransferTaxInput,
): ((acquired: ReductionAcquisitionDates) => number) | undefined {
  if (input.isUnregistered) return undefined;
  switch (r.type) {
    case "public_expropriation": {
      if (r.cashCompensation + r.bondCompensation <= 0 || input.transferDate > PUBLIC_EXPROPRIATION_SUNSET) return undefined;
      const cutoff = expropriationAcqCutoff(input.transferDate, r.businessApprovalDate);
      return ({ section77 }) => (section77 <= cutoff ? 1 : 0);
    }
    case "replacement_land_comp": {
      if (r.replacementLandComp <= 0 || !r.businessApprovalDate || input.transferDate > REPLACEMENT_LAND_SUNSET) return undefined;
      if ((r.transferCause ?? input.transferCause) !== "public_expropriation") return undefined;
      const cutoff = expropriationAcqCutoff(input.transferDate, r.businessApprovalDate);
      return ({ own }) => (own <= cutoff ? 1 : 0);
    }
    case "gb_designated_land":
      if (gbDesignatedLandGateReason({ ...r, transferDate: input.transferDate })) return undefined;
      return ({ inherited }) => gbRateByAcquisitionDate({ ...r, acquisitionDate: inherited }).rate;
  }
}

/** 판정이 갈리면 필지 순서대로의 순위, 아니면 `undefined`. */
function tiersIfSplit(r: JudgedReduction, input: TransferTaxInput, parcels: readonly ParcelResult[]): number[] | undefined {
  const tierOf = tierByAcquisitionDate(r, input);
  const tiers =
    tierOf &&
    parcels.map(({ effectiveAcquisitionDate: own }) => {
      // 이월과세는 다필지에서 받지 않아(⑧·⑫) §77⑨의 증여자 취득일이 없다.
      const inherited = inheritedAcquisitionDate(input.acquisitionCause, own, input.decedentAcquisitionDate, input.nonHeirBequest)!;
      return tierOf({ own, inherited, section77: inherited });
    });
  return tiers && new Set(tiers).size > 1 ? tiers : undefined;
}

/**
 * 필지를 가르는 감면 — 겹친 감면(§127⑦) 중 진입부가 고른 것(`markedReductionType`)이 있으면 그것만 본다. 다른 감면을 고른 계산에서 필지를 가르면
 * 적용하지 않는 감면의 순서로 기본공제를 배분하게 된다.
 */
export function splittingParcelReduction(
  input: TransferTaxInput,
  parcels: readonly ParcelResult[],
): { type: ParcelReductionType; tiers: number[]; basisTexts: string[] } | undefined {
  const marked = markedReductionType(input.reductions ?? []);
  for (const r of input.reductions ?? []) {
    if (!isJudgedReduction(r) || (marked !== undefined && r.type !== marked)) continue;
    const tiers = tiersIfSplit(r, input, parcels);
    if (tiers) return { type: r.type, tiers, basisTexts: tiers.map((t) => basisText(r, t)) };
  }
  return undefined;
}

/** 필지 카드의 감면 판정 문구. */
function basisText(r: JudgedReduction, tier: number): string {
  if (r.type === "gb_designated_land") {
    const trigger = r.branch === "released" ? "사업인정고시일" : "매수청구·협의매수일";
    const verdict =
      tier === 0.4 ? "감면율 40% — 개발제한구역 지정일 이전 취득"
      : tier === 0.25 ? `감면율 25% — ${trigger}부터 20년 이전 취득`
      : `감면 제외 — 개발제한구역 지정일 이전 취득도, ${trigger}부터 20년 이전 취득도 아님`;
    return `개발제한구역 매수 토지 감면(${TRANSFER.REDUCTION_GB_DESIGNATED_LAND}): ${verdict}`;
  }
  const name = r.type === "public_expropriation" ? `수용 감면(${TRANSFER.REDUCTION_PUBLIC_EXPROPRIATION})` : `대토보상 감면(${TRANSFER.REDUCTION_REPLACEMENT_LAND})`;
  return `${name}: ${tier > 0 ? "감면대상 — 사업인정고시일부터 소급 2년 이전 취득" : "감면 제외 — 사업인정고시일부터 소급 2년 이전 취득이 아님"}`;
}

/** 감면 유형별 필지 · 토지·건물 입력 — 판정이 갈린 유형만 있다(토지·건물의 §77은 판정 전 5B 입력). */
export interface Excluded992Parts {
  eligibleIncome: number;
  /** 초과분 파트 전부가 빠질 때만 — 파트(토지·건물)로 귀속할 수 있다 */
  parcels?: ParcelExpropriationParts["parcels"];
}

export interface ReductionPartsByType {
  byType: {
    public_expropriation?: ParcelExpropriationParts | PublicExpropriationParts;
    replacement_land_comp?: ParcelExpropriationParts;
    gb_designated_land?: GbParcelSlices;
    /** 조특법 §99의2 감면대상기존주택 — 배율 초과 토지를 뺀 감면 대상(5년 이내 세액감면) */
    unsold_99_2?: Excluded992Parts;
  };
}

/**
 * 감면 산식이 쓸 필지별 입력. 소득은 세액 계산이 차손을 통산한 뒤의 파트 값이다. 감면 필지가 둘 이상의 호에 걸치면 그 호들의 산출세액·과세표준을
 * 싣는다 — 감면이 없는 필지만 속한 호(단기세율 등)는 빠진다.
 *
 * 필지를 가른 감면이 아니라 파트가 필지 하나씩이 아닌 유형은 §127⑦로 적용되지 않는 후보다 — 카드에 보일 값만 필지 소득으로 만든다(호별 산정 없음).
 */
export function buildParcelReductionParts(
  input: TransferTaxInput,
  parcels: readonly ParcelResult[],
  rateParts: readonly ParcelRatePart[] | undefined,
  partTax: SplitPartRateResult | undefined,
): ReductionPartsByType | undefined {
  const exact = partTax && rateParts?.some((p) => p.reductionTier !== undefined) ? { rateParts, parts: partTax } : undefined;
  const byType: ReductionPartsByType["byType"] = {};
  for (const r of input.reductions ?? []) {
    const tiers = isJudgedReduction(r) ? tiersIfSplit(r, input, parcels) : undefined;
    if (!tiers) continue;
    const nameOf = (tier: number) => {
      const nos = tiers.flatMap((t, i) => (t === tier ? [i + 1] : []));
      return nos.length > 0 ? `필지 ${nos.join("·")}` : "";
    };
    const slices = [...new Set(tiers)]
      .filter((t) => t > 0)
      .sort((a, b) => a - b)
      .map((tier) => {
        if (!exact) {
          const income = parcels.reduce((s, p, i) => s + (tiers[i] === tier ? p.transferIncome : 0), 0);
          return { tier, name: nameOf(tier), income: Math.max(0, income), keys: [], clauseBasis: undefined as PartClauseBasis | undefined };
        }
        const isOwn = (i: number) => tiers[exact.rateParts[i].parcelNos[0] - 1] === tier;
        return {
          tier,
          name: nameOf(tier),
          income: exact.parts.parts.reduce((s, p, i) => s + (isOwn(i) ? p.income : 0), 0),
          keys: exact.rateParts.filter((_, i) => isOwn(i)).map(splitPartKeyOf),
          clauseBasis: partClauseBasisOf(exact.parts, isOwn, input.transferDate, true),
        };
      });
    const excludedName = nameOf(0);
    if (r.type === "gb_designated_land") {
      byType.gb_designated_land = { slices: slices.map(({ tier, ...s }) => ({ ...s, rate: tier as 0.25 | 0.4 })), excludedName };
    } else if (isJudgedReduction(r)) {
      const [{ income, keys, name, clauseBasis }] = slices;
      byType[r.type] = { parcels: { eligibleIncome: income, eligibleKeys: keys, eligibleName: name, excludedName, ...(clauseBasis ? { clauseBasis } : {}) } };
    }
  }
  return Object.keys(byType).length > 0 ? { byType } : undefined;
}

/** 필지별 · 토지·건물별로 판정했다는 고지 — 적용한 감면(감면세액이 0이면 후보 전부)만 적는다. */
export function parcelReductionNotices(result: ReductionPartWiseSource, appliedType: string | undefined): string[] {
  return (["public_expropriation", "replacement_land_comp", "gb_designated_land"] as const).flatMap((type) => {
    const pw = appliedType === undefined || appliedType === type ? reductionPartWiseOf(type, result) : undefined;
    if (!pw?.parcels) return [];
    const { eligible, excluded } = expropriationPartNames(pw);
    const split = pw.eligiblePart === "split";
    const [lead, by, unit] = split ? ["토지와 건물의 취득일이 달라", "토지·건물별로", "쪽"] : ["필지마다 취득일이 달라", "필지별로", "필지"];
    const unconfirmed = split ? " 토지·건물을 따로 취득한 자산에 이 요건을 나눠 적용한 정면 해석례는 확인하지 못했습니다 — 확인 필요" : "";
    const noIncome = pw.eligibleIncome === 0 ? ` ${eligible}의 양도소득금액이 0 이하(양도차손)여서 감면소득금액이 없습니다.` : "";
    if (pw.parcels.tiers) {
      const rates = pw.parcels.tiers.map((t) => `${t.name}은(는) ${Math.round(t.rate * 100)}%`).join(", ");
      return [
        `${lead} 「조세특례제한법」 제77조의3의 취득 시기 요건(개발제한구역 지정일 이전 40% · 20년 이전 25%)을 ${by} 판정했습니다 — ${rates}` +
          `${excluded ? `, ${excluded}은(는) 감면하지 않았습니다` : "로 감면했습니다"}(기본공제는 「소득세법」 제103조 제2항에 따라 감면이 없거나 감면율이 낮은 ${unit}에서 먼저 공제).${noIncome}${unconfirmed}`,
      ];
    }
    return [
      `${lead} 「조세특례제한법」 ${type === "public_expropriation" ? "제77조" : "제77조의2"} 제1항의 「사업인정고시일부터 소급하여 2년 이전에 취득한 토지등」 요건을 ${by} 판정했습니다 — ` +
        `요건을 충족한 ${eligible}의 양도소득금액만 감면대상으로 하고, ${excluded}은(는) 감면하지 않았습니다` +
        `(기본공제는 「소득세법」 제103조 제2항에 따라 감면이 없는 ${unit}에서 먼저 공제).${noIncome}${unconfirmed}`,
    ];
  });
}
