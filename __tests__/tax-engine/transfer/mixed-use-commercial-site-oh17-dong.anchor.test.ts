/**
 * anchor — OH-17(비과세 · 12억 이하 · 주거 > 비주거) · **1동**의 상가 부수토지 기준면적 판정 (PR-A3 · 계획서 `docs/02-design/features/mixed-use-commercial-land-nbl-and-surcharge.plan.md` §4-3 · Q-C)
 *
 * 두 한도가 한 상가 토지분에 겹친다:
 *  ① 비과세 한도 = 건물 정착면적 × 주택 배율(소득세법 §89①3호) — 넘는 몫 E는 과세(PR-C: 상가 토지로 일반 과세)
 *  ② 사업용 기준면적 = 상가 몫 바닥면적 × §101② 배율(「지방세법 시행령」 §101①2호·②) — 넘는 몫 S는 비사업용(+10%p)
 * Q-C ⓐ(사용자 결정 2026-12-17): 비과세 몫을 기준면적 안쪽에 먼저 둔다 → 비사업용 = min(E, S) · 나머지 E − min(E, S)는 일반 과세.
 * 근거 조문·해석례 없음 → 고지에 «확인 필요».
 *
 * ── 시료 ── PR-C anchor(`mixed-use-nbl-oh17-dong.anchor.test.ts`)와 같은 시료 · 용도지역 일반주거(§101② 4배 · 주택 배율 3배) · 2021-06-01 취득 → 2024-06-01 양도(장특 6%).
 *   상가 토지분 = 토지 × 100/250 · 비과세 한도의 상가 몫 = 300㎡ × 100/250 = 120㎡ · 상가 몫 바닥면적 = F × 0.4 · 기준면적 = 0.4F × 4.
 *   · 1000㎡: 상가 토지 400㎡ · E 비율 0.7(280/400) · 상가 토지 양도차익 L = 91,000,000 · E 몫 = 63,699,999(PR-C 고정값)
 *   · 2000㎡: 상가 토지 800㎡ · E 비율 0.85(680/800) · L = 124,857,144 · E 몫 = 106,128,572(PR-C 고정값)
 *   · 주택 토지분이 비사업용으로 보내는 몫(PR-C · 이 PR이 바꾸지 않는 값): 1000㎡ 97,650,000 · 2000㎡ 82,146,430 — 아래 oracle이 PR-C 세액을 원 단위로 재현해 검증한다.
 * 세액 기대값은 파일 안 독립 oracle(`handTax` — §104⑤ 1호/2호 · 기본공제 «가장 작은 순서»)이 파트 소득금액에서 다시 계산한다(계획서 §4-5 표와 원 단위 일치).
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calc, withIdentityHousingBuildingStd } from "../_helpers/mixed-use-identity-std";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { TransferTaxItemInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import { makeMockRates } from "../_helpers/mock-rates";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const rates = makeMockRates();
const TD = new Date("2024-06-01");
const PRICE = 1_000_000_000;
const asset = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
  landAcquisitionDate: new Date("2021-06-01"), buildingAcquisitionDate: new Date("2021-06-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
  acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "general_residential", isOneHouseExempt: true, buildingUnit: "dong", ...over,
});
const run = (over: Partial<MixedUseAssetInput>) => calc(PRICE, TD, asset(over), rates);
const cut = (n: number) => n - Math.floor(n * 0.06); // 장특 6%(보유 3년 · 원 미만 절사)

// ─── 독립 oracle (§104⑤ 1호/2호) ──────────────────────────────────────────────
const BRACKETS: [number, number, number][] = [
  [14e6, 0.06, 0], [50e6, 0.15, 1_260_000], [88e6, 0.24, 5_760_000], [150e6, 0.35, 15_440_000],
  [300e6, 0.38, 19_940_000], [500e6, 0.4, 25_940_000], [1000e6, 0.42, 35_940_000], [Infinity, 0.45, 65_940_000],
];
const prog = (x: number) => {
  if (x <= 0) return 0;
  const [, rate, ded] = BRACKETS.find(([lim]) => x <= lim)!;
  return Math.floor(x * rate - ded);
};
type Part = { income: number; addon: number };
function handTax(parts: Part[]): number {
  const total = parts.reduce((s, p) => s + p.income, 0);
  const clause1 = prog(total - 2_500_000);
  const plain = parts.filter((p) => p.addon === 0).reduce((s, p) => s + p.income, 0);
  const groups: Part[] = [...(plain > 0 ? [{ income: plain, addon: 0 }] : []), ...parts.filter((p) => p.addon > 0 && p.income > 0)];
  const perms = (xs: Part[]): Part[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => perms([...xs.slice(0, i), ...xs.slice(i + 1)]).map((r) => [x, ...r])));
  const clause2 = Math.min(
    ...perms(groups).map((order) => {
      let remaining = 2_500_000;
      let sum = 0;
      for (const g of order) {
        const used = Math.min(remaining, g.income);
        remaining -= used;
        sum += prog(g.income - used) + Math.floor((g.income - used) * g.addon);
      }
      return sum;
    }),
  );
  return Math.max(clause1, clause2);
}

/** [토지, L, E 몫, E 비율, 주택 토지분 비사업용 몫, PR-C 세액(판정 전)] */
const SITES = {
  1000: { L: 91_000_000, E: 63_699_999, rE: 0.7, hpNbl: 97_650_000, prc: 36_769_150 },
  2000: { L: 124_857_144, E: 106_128_572, rE: 0.85, hpNbl: 82_146_430, prc: 46_361_831 },
} as const;
/** 기대 세액 — 상가 토지분 비사업용 몫 n(=floor(L × min(rE, rS)))을 넣어 oracle로 구한다. 일반 과세 잔여 = E − n. */
const expectedTax = (land: 1000 | 2000, n: number) => {
  const s = SITES[land];
  return handTax([
    { income: cut(s.E - n), addon: 0 },
    { income: cut(s.hpNbl + n), addon: 0.1 },
  ]);
};

describe("oracle 검증 — 판정 전(PR-C) 세액을 재현한다", () => {
  it.each([1000, 2000] as const)("%i㎡ · 상가 몫 비사업용 0 → PR-C 세액", (land) => {
    expect(expectedTax(land, 0)).toBe(SITES[land].prc);
  });
});

describe("OH-17 · 1동 — 비사업용 = min(비과세 한도 초과, 기준면적 초과) (Q-C ⓐ)", () => {
  // [토지, F, 기준면적 초과 비율 rS, 적용 비율 min(rE, rS), 비사업용 몫 floor(L × min), 계획서 §4-5 세액]
  it.each([
    [1000, 100, 0.6, 0.6, 54_600_000, 48_349_990],
    [1000, 200, 0.2, 0.2, 18_200_000, null],
    [2000, 100, 0.8, 0.8, 99_885_715, 61_345_000],
  ] as const)("%i㎡ · F=%i → 기준 초과 %f < 한도 초과 → 겹치는 몫 %f만 비사업용(%i) · 나머지는 일반 과세", (land, f, rS, applied, n, planTax) => {
    const s = SITES[land];
    expect(Math.floor(s.L * applied)).toBe(n); // 손계산
    const r = run({ totalLandArea: land, commercialBuildingBaseArea: f });
    const site = r.nonBusinessLandPart?.commercialSite;
    expect(site?.nonBusinessRatio).toBe(rS);
    expect(site?.oh17Dong).toEqual({ limitExcessRatio: s.rE, appliedRatio: applied });
    expect(site?.carvedGain).toBe(n);
    // 상가 파트: 한도 초과 몫 중 남은 몫만 일반 과세
    expect(r.commercialPart.limitExcessTaxableLandGain).toBe(s.E - n);
    expect(r.commercialPart.incomeAmount).toBe(cut(s.E - n));
    // 비사업용 파트 = 주택 토지분 몫 + 상가 몫
    expect(r.nonBusinessLandPart?.transferGain).toBe(s.hpNbl + n);
    const tax = expectedTax(land, n);
    expect(r.total.transferTax).toBe(tax);
    if (planTax !== null) expect(tax).toBe(planTax); // 계획서 §4-5 독립 손계산 표와 같은 값
  });

  it.each([
    [1000, 50, 0.8, 51_686_050],
    [2000, 50, 0.9, 63_809_680],
  ] as const)("%i㎡ · F=%i → 기준 초과 %f ≥ 한도 초과 → 한도 초과 몫 전부 비사업용 · 일반 과세 잔여 없음(echo 없음) · 1구와 같은 세액", (land, f, rS, planTax) => {
    const s = SITES[land];
    const r = run({ totalLandArea: land, commercialBuildingBaseArea: f });
    expect(r.nonBusinessLandPart?.commercialSite?.oh17Dong).toEqual({ limitExcessRatio: s.rE, appliedRatio: s.rE });
    expect(r.nonBusinessLandPart?.commercialSite?.carvedGain).toBe(s.E);
    expect(r.nonBusinessLandPart?.commercialSite?.nonBusinessRatio).toBe(rS);
    expect(r.commercialPart.limitExcessTaxableLandGain).toBeUndefined();
    expect(r.commercialPart.incomeAmount).toBe(0);
    expect(r.total.transferTax).toBe(expectedTax(land, s.E));
    expect(r.total.transferTax).toBe(planTax);
    expect(r.total.transferTax).toBe(run({ totalLandArea: land, buildingUnit: "gu" }).total.transferTax);
  });

  it("허가·사용승인 미이행 — 기준면적이 없어 기준 초과 비율 1 → 한도 초과 몫 전부 비사업용(비과세 몫은 그대로 비과세)", () => {
    const r = run({ commercialUnapprovedBuilding: true });
    expect(r.nonBusinessLandPart?.commercialSite).toMatchObject({ unapprovedBuilding: true, nonBusinessRatio: 1, oh17Dong: { limitExcessRatio: 0.7, appliedRatio: 0.7 }, carvedGain: 63_699_999 });
    expect(r.total.transferTax).toBe(expectedTax(1000, 63_699_999));
    expect(r.commercialPart.buildingIncomeAmount).toBe(0); // 건물분은 여전히 비과세
  });

  it("기준면적 안이면(F=300 → 0.4 × 300 × 4 = 480㎡ ≥ 400㎡) 옮기는 몫이 없다 — PR-C 세액 그대로 · echo 없음 · 판정 고지", () => {
    const r = run({ commercialBuildingBaseArea: 300 });
    expect(r.total.transferTax).toBe(SITES[1000].prc);
    expect(r.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(r.commercialPart.limitExcessTaxableLandGain).toBe(SITES[1000].E);
    expect(r.warnings.some((w) => /이내라 사업용으로 보았습니다/.test(w))).toBe(true);
    expect(r.warnings.some((w) => /기준면적을 판정하지 않습니다/.test(w))).toBe(false);
  });

  it("고지 — 겹침 배분 근거 없음을 «확인 필요»로 밝히고, OH-17 고지는 상가 몫을 «따로 판정»으로 적는다", () => {
    const r = run({ commercialBuildingBaseArea: 100 });
    const site = r.warnings.find((w) => /비과세 한도\(건물 정착면적 × 배율/.test(w));
    expect(site).toBeDefined();
    expect(site).toMatch(/70%/);
    expect(site).toMatch(/60%/);
    expect(site).toMatch(/두 초과분 중 작은 쪽/);
    expect(site).toMatch(/규정·해석례는 확인하지 못했습니다\(확인 필요\)/);
    const oh17 = r.warnings.find((w) => /§154③ 본문/.test(w) && /1동의 건물이면/.test(w));
    expect(oh17).toMatch(/기준면적\(건축물 바닥면적 × 배율, 「지방세법 시행령」 §101①2호\)으로 따로 판정/);
    expect(oh17).not.toMatch(/비사업용 토지가 아니라 상가 토지로 일반 과세했습니다/);
  });

  it("OH-17 · 1구는 판정하지 않는다 — 입력이 있어도 종전(한도 초과 전부 비사업용)", () => {
    const withInput = run({ buildingUnit: "gu", commercialBuildingBaseArea: 100 });
    expect(withInput.nonBusinessLandPart?.commercialSite).toBeUndefined();
    expect(withInput.total.transferTax).toBe(run({ buildingUnit: "gu", commercialBuildingBaseArea: 300 }).total.transferTax);
  });
});

// ─── 함께 양도 파트 카드 — 단건과 같은 결론 ───
function companion(): TransferTaxItemInput {
  return {
    propertyId: "c1", propertyLabel: "자산 2", propertyType: "housing", transferPrice: PRICE, acquisitionPrice: 0, expenses: 0,
    transferDate: TD, acquisitionDate: new Date("2021-06-01"), isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 36,
    isRegulatedArea: false, wasRegulatedAtAcquisition: false, isUnregistered: false, useEstimatedAcquisition: false, isNonBusinessLand: false, reductions: [],
  } as TransferTaxItemInput;
}
const gainOf = (c: TransferTaxItemInput) => c.transferPrice - c.acquisitionPrice - c.expenses;

describe("함께 양도 파트 카드 — OH-17 · 1동 + 기준면적 판정", () => {
  it.each([
    [1000, 100],
    [1000, 200],
    [2000, 100],
    [1000, 50],
    [2000, 50],
    [1000, 300],
  ] as const)("%i㎡ · F=%i — 비사업용 카드 = 엔진 비사업용 파트 · 한도 초과 카드 = 일반 과세 잔여 · 카드 합 과세표준 = 단건(±1)", (land, f) => {
    const a = asset({ totalLandArea: land, commercialBuildingBaseArea: f });
    const single = calc(PRICE, TD, a, rates);
    const cards = buildMixedUsePartCards(companion(), withIdentityHousingBuildingStd(a), PRICE, TD, rates, "c1", "자산 2");
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, properties: cards, annualBasicDeductionUsed: 0 }, rates);
    const nblCard = cards.find((c) => c.propertyId.startsWith("mu-nbl#"))!;
    expect(gainOf(nblCard)).toBe(single.nonBusinessLandPart!.transferGain);
    expect(nblCard.isNonBusinessLand).toBe(true);
    const ex = cards.find((c) => c.propertyId.startsWith("mu-comm-land-excess#"));
    const rest = single.commercialPart.limitExcessTaxableLandGain;
    if (rest === undefined) expect(ex).toBeUndefined();
    else {
      expect(gainOf(ex!)).toBe(rest);
      expect(ex!.isNonBusinessLand).toBe(false);
    }
    expect(Math.abs(agg.taxBase - single.total.taxBase)).toBeLessThanOrEqual(1);
  });
});
