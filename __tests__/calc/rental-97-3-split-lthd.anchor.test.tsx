/**
 * anchor — 토지·건물 취득일이 다른 주택의 조특법 §97의3·§97의4 (2026-12-25 · 사용자 결정 「법령확인 후 구현해」).
 *
 * 결함: 장특 split 분기가 임대 특례 평가보다 먼저 return해 특례가 고지 없이 빠졌다(장특 90,000,000 = 특례 없음과 같은 값).
 *
 * 근거: 조특령 §97의3⑤ · 사전-2021-법령해석재산-1392(임대기간 분 × 특례율 + 나머지 × 자산의 보유기간별 공제율) ·
 *       기획재정부 조세정책과-2527(소유자가 다르면 주택부분만).
 *
 * 공통 사실: 토지 2003-01-01 1억 취득 · 건물 2012-01-01 1억 취득 · 양도 2024-06-01(토지 4억 · 건물 1.5억)
 *   → 토지 차익 300,000,000(21년 → 30%) · 건물 차익 50,000,000(12년 → 24%).
 * | # | 사안 | 공제액 손계산 |
 * |---|---|---|
 * | SP-1 | 임대분 비율 1/2 | (150,000,000+25,000,000)×70% + 150,000,000×30% + 25,000,000×24% = 173,500,000 |
 * | SP-2 | 특례 없음(대조) | 300,000,000×30% + 50,000,000×24% = 102,000,000 |
 * | SP-3 | 건물 취득일부터 임대(기준시가 없음) | 비율 1로 보지 않는다 → ⑧ 차단 · 엔진 불적용 사유 |
 * | SP-4 | §97의4 10%p | 300,000,000×40% + 50,000,000×34% = 137,000,000 |
 * | SP-5 | 토지만 소유 / 건물만 소유 | 적용 안 함 + 사유 / 건물만 적용 |
 * | SP-6 | 두 파트 공제율이 같음 | 분리하지 않은 계산과 원 단위 동일 |
 * | SP-11 | §98의2와 병용 | 큰 공제액(비분리 경로와 같은 규칙) |
 * | SP-7 | 일반 공제(표2 80%)가 더 큼 | 특례 미적용(신청 선택) |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { Rental97DetailCard } from "@/components/calc/results/transfer/Rental97DetailCard";
import { buildLthFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { splitPartLthdRateText } from "@/lib/tax-engine/transfer-tax-split-display";
import { resolveLthdFilingKind } from "@/components/calc/results/transfer/filing-form-codes";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { houseRow, redevAptForm, runCalc } from "./_helpers/redev-one-house-route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
const rates = makeMockRates();
beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

const R973 = {
  type: "rental_97_3", registrationDate: D("2013-01-01"), rentalStartDate: D("2013-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2013-01-01"),
  isNationalHousingScale: true, officialPriceAtStart: 300_000_000, region: "capital", rentalContinuesToTransfer: true,
  stdPriceAtAcquisition: 200_000_000, stdPriceAtTransfer: 400_000_000,
};
const R974 = {
  type: "rental_97_4", registrationDate: D("2013-01-01"), rentalStartDate: D("2013-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2013-01-01"),
  rental974Category: "purchase_a", officialPriceAtStart: 300_000_000, region: "capital",
};
const SPLIT = {
  propertyType: "housing", transferDate: D("2024-06-01"), transferPrice: 550_000_000, acquisitionPrice: 200_000_000, expenses: 0,
  acquisitionDate: D("2012-01-01"), landAcquisitionDate: D("2003-01-01"), isSeparateAcquisition: true, saleSplitMode: "actual",
  landTransferPrice: 400_000_000, buildingTransferPrice: 150_000_000, landAcquisitionPrice: 100_000_000, buildingAcquisitionPrice: 100_000_000,
  landAcqMode: "actual", buildingAcqMode: "actual", landStandardPriceAtTransfer: 290_000_000, buildingStandardPriceAtTransfer: 110_000_000, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0,
};
const run = (over: Any = {}, reductions: Any[] = []) => calculateTransferTax(baseTransferInput({ ...SPLIT, ...over, reductions } as never), rates) as Any;
const lthStep = (r: Any) => r.steps.find((s: Any) => s.label === "장기보유특별공제");
/** 산식 문자열을 그대로 계산해 공제액이 나오는지 — 표시 율이 값을 만들지 못하는 결함(혼합율)을 막는다 */
const evalPart = (text: string) => {
  const m = text.match(/\((임대기간 분[^)]*)\) = ([\d,]+)/)!;
  const n = (v: string) => Number(v.replace(/,/g, ""));
  const sum = [...m[1].matchAll(/([\d,]+) × (\d+)%/g)].reduce((s, x) => s + Math.floor((n(x[1]) * Number(x[2])) / 100), 0);
  return { sum: sum + n(m[1].match(/절사 잔액 ([\d,]+)/)?.[1] ?? "0"), stated: n(m[2]) };
};

describe("토지·건물 분리 × §97의3·§97의4 — 엔진", () => {
  it("SP-1 임대기간 분은 특례율, 나머지는 토지·건물 각자의 보유기간별 공제율", () => {
    const r = run({}, [R973]);
    expect(r.splitDetail.land.gain).toBe(300_000_000);
    expect(r.splitDetail.building.gain).toBe(50_000_000);
    expect(r.splitDetail.land.longTermDeduction).toBe(150_000_000);
    expect(r.splitDetail.building.longTermDeduction).toBe(23_500_000);
    expect(r.longTermHoldingDeduction).toBe(173_500_000);
    expect(r.rental97LthdDetail).toMatchObject({ isEligible: true, specialApplied: true, deductionWithoutSpecial: 102_000_000, splitProrationAssumed: true });
    expect(resolveLthdFilingKind(r, true)).toBe("rental_97_3");
    const f = lthStep(r).formula as string;
    expect(f).toContain("토지분 (임대기간 분 양도차익 150,000,000 × 70% + 그 밖의 양도차익 150,000,000 × 30%) = 150,000,000");
    expect(f).toContain("건물분 (임대기간 분 양도차익 25,000,000 × 70% + 그 밖의 양도차익 25,000,000 × 24%) = 23,500,000");
    expect(f).toContain("조특법 §97의3 특례 — 그 밖의 양도차익의 일반 공제율: 보유 21년×2% = 30%");
  });

  it("SP-2 대조 — 특례가 없으면 종전 값·종전 문구", () => {
    const r = run();
    expect(r.longTermHoldingDeduction).toBe(102_000_000);
    expect(r.rental97LthdDetail).toBeUndefined();
    expect(r.splitDetail.land.rental97Lthd).toBeUndefined();
    expect(lthStep(r).formula).not.toContain("임대기간 분");
  });

  it("SP-3 신축 즉시 임대 — 건물 취득일만 보고 비율 1로 처리하지 않는다", () => {
    const start = D("2012-01-01");
    const same = { ...R973, registrationDate: start, rentalStartDate: start, taxRegistrationDate: start };
    // 기준시가가 없으면 불적용(자산 카드의 한 시점 값으로 대신하지 않는다)
    const missing = run({ standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 400_000_000 }, [{ ...same, stdPriceAtAcquisition: undefined }]);
    expect(missing.longTermHoldingDeduction).toBe(102_000_000);
    expect(missing.rental97LthdDetail.ineligibleReasons[0].code).toBe("MISSING_PRORATION_PRICES");
    expect(missing.rental97LthdDetail.ineligibleReasons[0].message).toContain("각 취득일 기준시가의 합계");
    expect(run({}, [same]).longTermHoldingDeduction).toBe(173_500_000);
    // 건물보다 토지를 나중에 취득했고 그 사이에 임대를 개시했다 → 정할 수 없음
    const between = run({ landAcquisitionDate: D("2013-06-01") }, [R973]);
    expect(between.rental97LthdDetail.ineligibleReasons[0].code).toBe("RENTAL_START_BETWEEN_PART_ACQUISITIONS");
    // 두 취득일보다 먼저 개시했으면 전부 임대기간이다
    const all = run({ landAcquisitionDate: D("2011-06-01"), acquisitionDate: D("2013-01-01") }, [{ ...R973, rentalStartDate: D("2011-01-01"), registrationDate: D("2011-01-01"), taxRegistrationDate: D("2011-01-01") }]);
    expect(all.rental97LthdDetail.rentalGainRatio).toBe(1);
    expect(all.longTermHoldingDeduction).toBe(245_000_000);
  });

  it("SP-4 §97의4 — 파트마다 보유기간별 공제율 + 추가공제율", () => {
    const r = run({}, [R974]);
    expect(r.rental97LthdDetail).toMatchObject({ isEligible: true, additionalRate: 0.1 });
    expect(r.splitDetail.land.longTermDeduction).toBe(120_000_000);
    expect(r.splitDetail.building.longTermDeduction).toBe(17_000_000);
    expect(r.longTermHoldingDeduction).toBe(137_000_000);
    expect(lthStep(r).formula).toContain("토지분 300,000,000 × 40% = 120,000,000 (보유 21년×2% = 30%, 30% 한도 + 조특법 §97의4 추가공제율 10%)");
    expect(splitPartLthdRateText(r.splitDetail.building)).toBe("34%");
    // 보유 3년 미만 파트는 기본 공제율이 0이라 가산하지 않는다(토지 2022-01-01 취득)
    const young = run({ landAcquisitionDate: D("2022-01-01") }, [R974]);
    expect([young.splitDetail.land.longTermDeduction, young.splitDetail.building.longTermDeduction]).toEqual([0, 17_000_000]);
    // §97의4① 단서 — 표2 대상이면 가산하지 않는다
    const t2 = run({ isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 36, transferPrice: 1_650_000_000, landTransferPrice: 1_200_000_000, buildingTransferPrice: 450_000_000 }, [R974]);
    expect(t2.rental97LthdDetail.ineligibleReasons[0].code).toBe("TABLE2_PROVISO_EXCLUDED");
  });

  it("SP-5 소유자가 다르면 주택부분만 — 토지만 소유하면 사유를 싣고 적용하지 않는다", () => {
    const start = D("2012-01-01");
    const full = { ...R973, registrationDate: start, rentalStartDate: start, taxRegistrationDate: start };
    const landOnly = run({ selfOwns: "land_only" }, [full]);
    expect(landOnly.longTermHoldingDeduction).toBe(90_000_000);
    expect(landOnly.rental97LthdDetail.ineligibleReasons[0].code).toBe("LAND_OWNER_DIFFERS");
    expect(run({ selfOwns: "land_only" }, [R974]).longTermHoldingDeduction).toBe(90_000_000);
    const bldgOnly = run({ selfOwns: "building_only" }, [full]);
    expect(bldgOnly.longTermHoldingDeduction).toBe(35_000_000); // 50,000,000 × 70%
    expect(bldgOnly.rental97LthdDetail.splitParts).toHaveLength(1);
    const unsettled = run({ selfOwns: "building_only" }, [R973]);
    expect(unsettled.longTermHoldingDeduction).toBe(12_000_000);
    expect(unsettled.rental97LthdDetail.ineligibleReasons[0].code).toBe("BUILDING_ONLY_PRORATION_UNSETTLED");
  });

  it("SP-6 두 파트의 공제율이 같으면 분리하지 않은 계산과 원 단위까지 같다 · 산식이 공제액을 만든다", () => {
    for (const [lt, bt, d] of [[400_000_333, 150_000_111, 400_000_000], [387_654_321, 171_234_567, 433_333_333], [250_000_001, 250_000_002, 377_777_777]]) {
      const red = { ...R973, stdPriceAtTransfer: d };
      const over = { acquisitionDate: D("2004-01-01"), transferPrice: lt + bt, landTransferPrice: lt, buildingTransferPrice: bt };
      const split = run(over, [red]);
      const whole = run({ ...over, landAcquisitionDate: undefined, isSeparateAcquisition: undefined, landTransferPrice: undefined, buildingTransferPrice: undefined, landAcquisitionPrice: undefined, buildingAcquisitionPrice: undefined, landAcqMode: undefined, buildingAcqMode: undefined, saleSplitMode: undefined }, [red]);
      expect(whole.splitDetail).toBeUndefined();
      expect(split.longTermHoldingDeduction).toBe(whole.longTermHoldingDeduction);
      for (const part of lthStep(split).formula.split(" + 건물분 ")) {
        const e = evalPart(part);
        expect(e.sum).toBe(e.stated);
      }
    }
  });

  it("SP-7 표2 공제가 더 크면 특례를 쓰지 않는다 · 적용되면 거주분은 그 밖의 양도차익 몫만", () => {
    const high = { isOneHousehold: true, householdHousingCount: 1, transferPrice: 1_650_000_000, landTransferPrice: 1_200_000_000, buildingTransferPrice: 450_000_000 };
    const kept = run({ ...high, residencePeriodMonths: 132 }, [R973]);
    const plain = run({ ...high, residencePeriodMonths: 132 });
    expect(kept.longTermHoldingDeduction).toBe(plain.longTermHoldingDeduction);
    expect(kept.rental97LthdDetail.specialApplied).toBe(false);
    expect(kept.splitDetail.land.rental97Lthd).toBeUndefined();

    const used = run({ ...high, residencePeriodMonths: 36 }, [R973]);
    expect(used.rental97LthdDetail.specialApplied).toBe(true);
    const subs = used.steps.filter((s: Any) => s.sub && /기간분 장특/.test(s.label));
    expect(subs).toHaveLength(2);
    expect(subs[0].amount + subs[1].amount).toBe(used.longTermHoldingDeduction);
    for (const p of [used.splitDetail.land, used.splitDetail.building]) {
      expect(p.residenceDeductionAmount).toBe(Math.floor((p.rental97Lthd.nonRentalDeduction * Math.round(p.residenceDeductionRate * 100)) / Math.round(p.longTermRate * 100)));
      expect(p.holdingDeductionAmount + p.residenceDeductionAmount).toBe(p.longTermDeduction);
    }
  });

  it("SP-11 §98의2와 함께면 분리 자산도 큰 공제액을 쓰고 그 사실을 싣는다", () => {
    const R982 = { type: "unsold_98_2", isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
    const over = { landAcquisitionDate: D("2009-01-15"), acquisitionDate: D("2009-06-15") };
    const only982 = run(over, [R982]);
    expect(only982.longTermHoldingDeduction).toBe(140_000_000); // 350,000,000 × 40%
    const kept = run(over, [R982, R973]);
    expect(kept.longTermHoldingDeduction).toBe(174_500_000); // 175,000,000 × 70% + 토지 150,000,000 × 30%(15년) + 건물 25,000,000 × 28%(14년)
    expect(kept.warnings.join()).toContain("큰 금액인 §97의3 특례 공제액을 적용했습니다");
    const low = run(over, [R982, { ...R973, officialPriceAtStart: 390_000_000 }]); // 비율 1/20 → 17,500,000 × 70% + 285,000,000 × 30% + 47,500,000 × 28% = 111,050,000
    expect(low.longTermHoldingDeduction).toBe(140_000_000);
    expect(low.rental97LthdDetail.replacedBy982Deduction).toBe(140_000_000);
    expect(low.rental97LthdDetail.specialApplied).toBe(false);
    // 대체됐으면 파트는 특례를 고르지 않았을 때와 같다(분리 카드가 「임대분 70%」를 적지 않는다)
    for (const reds of [[R982, { ...R973, officialPriceAtStart: 390_000_000 }], [R982, R974]]) {
      const replaced = run(over, reds);
      expect(replaced.longTermHoldingDeduction).toBe(140_000_000);
      for (const k of ["land", "building"] as const) {
        const [a, b] = [replaced.splitDetail[k], only982.splitDetail[k]];
        expect(a.rental97Lthd).toBeUndefined();
        for (const f of ["longTermRate", "longTermDeduction", "holdingDeductionAmount", "residenceDeductionAmount"]) expect(a[f]).toBe(b[f]);
      }
    }
  });
});

describe("토지·건물 분리 × §97의3 — 화면 경로·표시", () => {
  const form = (red: Record<string, unknown> = {}): TransferFormData =>
    redevAptForm({
      kind: "housing", price: "550000000", count: "2", houses: [houseRow("h2", "2015-01-01")],
      assetOver: {
        acquisitionDate: "2012-01-01", landAcquisitionDate: "2003-01-01", hasSeperateLandAcquisitionDate: true, saleSplitMode: "actual",
        landTransferPrice: "400000000", buildingTransferPrice: "150000000", landStandardPriceAtTransfer: "290000000", buildingStandardPriceAtTransfer: "110000000",
        standardPricePerSqmAtTransfer: "2900000", acquisitionArea: "100", transferArea: "100", landAcqMode: "actual", buildingAcqMode: "actual",
        landAcquisitionPrice: "100000000", buildingAcquisitionPrice: "100000000", fixedAcquisitionPrice: "200000000", residencePeriods: [],
        reductions: [{
          ...getReductionDefault("rental_97_3"), rentalStartDate: "2013-01-01", registrationDate: "2013-01-01", isTaxRegistered: true, taxRegistrationDate: "2013-01-01",
          rentIncreaseViolationMode: "none", rentalContinuesToTransfer: true, hasVacancyOverGrace: false, officialPriceAtStart: "300,000,000", isNationalHousingScale: true,
          stdPriceAtAcquisition: "200,000,000", stdPriceAtTransfer: "400,000,000", ...red,
        }],
      },
    });

  it("SP-8 폼 → ⑧ → ④ → ⑫ → route → 엔진", async () => {
    const r = await runCalc(form());
    expect(r.issues.filter((i) => /97의3/.test(i.message))).toEqual([]);
    expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
    expect(r.result.longTermHoldingDeduction).toBe(173_500_000);
  });

  it("SP-9 ⑧ — 토지가 먼저면 건물 취득일부터 임대해도 취득 당시 기준시가 합계를 요구한다(자산 카드 값으로 대신하지 않는다)", async () => {
    const dates = { rentalStartDate: "2012-01-01", registrationDate: "2012-01-01", taxRegistrationDate: "2012-01-01" };
    const f = form({ ...dates, stdPriceAtAcquisition: "" });
    const withAssetStd = { ...f, assets: f.assets.map((a) => ({ ...a, standardPriceAtAcq: "200000000" })) } as TransferFormData;
    const r = await runCalc(withAssetStd);
    expect(r.issues.map((i) => i.message).join()).toMatch(/토지는 토지 취득일, 건물은 건물 취득일 기준시가의 합계/);
    // 부담부증여도 취득일이 다르면 엔진이 분리한다 — ⑧이 같은 값을 요구한다
    const bg = { ...withAssetStd, assets: withAssetStd.assets.map((a) => ({ ...a, transferType: "burdened_gift" })) } as TransferFormData;
    expect((await runCalc(bg)).issues.map((i) => i.message).join()).toMatch(/토지는 토지 취득일, 건물은 건물 취득일 기준시가의 합계/);
    const same = { ...f, assets: f.assets.map((a) => ({ ...a, landAcquisitionDate: "2012-01-01" })) } as TransferFormData;
    expect((await runCalc(same)).issues.map((i) => i.message).join()).not.toMatch(/기준시가의 합계입니다/);
  });

  it("SP-10 결과 카드·다건 명세서 — 파트별 산식과 확인 필요 고지", () => {
    const r = run({}, [R973]);
    render(<Rental97DetailCard detail={r.rental97LthdDetail} calculatedTax={r.calculatedTax} />);
    const box = screen.getByTestId("rental97-split-parts").textContent!;
    expect(box).toContain("토지 150,000,000 × 70% + 150,000,000 × 30% = 150,000,000");
    expect(box).toContain("건물 25,000,000 × 70% + 25,000,000 × 24% = 23,500,000");
    expect(screen.getByTestId("rental97-split-proration-assumed").textContent).toContain("확인이 필요합니다");
    // 절사 잔액을 받은 파트는 카드도 그 1원을 밝힌다
    const odd = run({ transferPrice: 550_000_444, landTransferPrice: 400_000_333, buildingTransferPrice: 150_000_111 }, [{ ...R973, stdPriceAtTransfer: 433_333_333 }]);
    render(<Rental97DetailCard detail={odd.rental97LthdDetail} calculatedTax={0} />);
    expect(screen.getAllByTestId("rental97-split-parts")[1].textContent).toContain("28,571,492 × 70% + 21,428,619 × 24% + 절사 잔액 1 = 25,142,913");
    const row = buildLthFormula({ ...r, transferGain: r.transferGain, propertyId: "p" } as never);
    expect(row).toContain("건물분 (임대기간 분 양도차익 25,000,000 × 70% + 그 밖의 양도차익 25,000,000 × 24%) = 23,500,000 → 합계 173,500,000");
    expect(splitPartLthdRateText(r.splitDetail.land)).toBe("임대분 70% · 그 밖 30%");
  });
});
