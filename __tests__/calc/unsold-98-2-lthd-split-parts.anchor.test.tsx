/**
 * anchor — 조특법 §98의2①1호 장기보유특별공제 × 토지·건물 취득일이 다른 주택: 파트마다 자기 보유연수의 공제율 (2026-12-25 사용자 결정 Q-1 A · Q-2).
 * 계획서: docs/00-pm/unsold-98-2-lthd-split-parts.plan.md
 *
 * | # | 주장 |
 * |---|---|
 * | SP2-1 | 일반 주택 격자: 파트 공제액 = 독립 산식 max(일반, §98의2) · 합 = 총액 |
 * | SP2-2 | 총세액 고정값(수정 전 → 후) |
 * | SP2-3 | 건물 보유가 길어져도 세액이 늘지 않는다 · 3년 경계 · 2020/2021 연혁 경계 |
 * | SP2-4 | 바뀌지 않는 것: 같은 날 취득 세액 · 1세대1주택 토지 나중 취득 · 특례 미선택 |
 * | SP2-5 | 배율 초과 부수토지는 표1 |
 * | SP2-6 | 겸용 단독 = 함께 양도 파트 카드(원 단위) |
 * | SP2-7 | 화면 경로: 산식·신고서 열 합·코드·명세서·감면 카드·고지 |
 * | SP2-8 | 다건 합산 명세서 자산 행 |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/transfer-tax" }));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { buildMixedUsePartCards } from "@/app/api/calc/transfer/mixed-use-part-cards";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { buildLthFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { deriveColumns } from "@/components/calc/results/transfer/FilingFormTableColumns";
import { LTHD_FILING_CODE, partUnsold982Codes, resolveLthdFilingCode } from "@/components/calc/results/transfer/filing-form-codes";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { mixedUseToFilingResult } from "@/components/calc/results/mixed-use/MixedUseResultCardAdapter";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { calcMixedUseTransferTaxIdN as calcMixed, withIdentityHousingBuildingStd } from "../tax-engine/_helpers/mixed-use-identity-std";
import { mixedUseCase14 } from "../tax-engine/_helpers/mixed-use-fixture";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { houseRow, redevAptForm, runCalc } from "./_helpers/redev-one-house-route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
const rates = makeMockRates();
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates()); });

const R982 = { type: "unsold_98_2", contractDate982: D("2009-06-01"), isResident982: true, isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
const LAND_NOTICE = "표1 자리에 §98의2 공제율을 놓은 것";
const EXCESS_NOTICE = "배율을 넘는 토지에는 소득세법 §95② 표1 공제율";

interface Case { one?: boolean; land: string; bld: string; res?: number; t?: string; over?: Any }
/** 양도 20억(토지 15억·건물 5억) · 취득 토지 3억·건물 2억 */
const run = (c: Case, special = true): Any =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: 2_000_000_000, transferDate: D(c.t ?? "2026-06-01"), acquisitionPrice: 0,
      isOneHousehold: c.one === true, householdHousingCount: c.one ? 1 : 2, residencePeriodMonths: (c.res ?? 0) * 12, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
      isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: 300_000_000, buildingAcquisitionPrice: 200_000_000,
      landStandardPriceAtTransfer: 600_000_000, buildingStandardPriceAtTransfer: 200_000_000, acquisitionDate: D(c.bld), landAcquisitionDate: D(c.land),
      reductions: special ? [R982] : [], ...c.over,
    } as never),
    rates,
  );
const pct = (g: number, n: number) => Number((BigInt(g) * BigInt(n)) / 100n);
const jan = (years: number) => `${2026 - years}-01-01`; // 2026-06-01 양도 → 보유 years년

// ── 독립 공제율(2021.1.1. 이후 양도) ──
const t1 = (y: number) => (y < 3 ? 0 : Math.min(y * 2, 30));
const hold = (y: number) => (y < 3 ? 0 : Math.min(y * 4, 40));
const t2 = (y: number, r: number) => (y < 3 ? 0 : hold(y) + (r < 2 ? 0 : Math.min(r * 4, 40)));
/** 1세대1주택 표2 대상 토지의 일반 공제율 — 주택보다 먼저면 통칙 95-0…1, 아니면 토지 보유 + 토지 보유기간 중 거주(직접 입력은 보유로 상한) */
const landGeneral = (l: number, b: number, r: number) => (l > b ? Math.max(t1(l), t2(b, r)) : t2(l, Math.min(r, l)));

describe("SP2-1 일반 주택 격자 — 파트마다 max(일반 공제율, 자기 보유연수의 §98의2 공제율)", () => {
  const YEARS = [2, 3, 5, 6, 7, 8, 10, 16];
  it("2주택(표2 비대상): 토지·건물 각자의 보유연수", () => {
    for (const l of YEARS) for (const b of YEARS) {
      const r = run({ land: jan(l), bld: jan(b) });
      const s = r.splitDetail;
      const label = `토지 ${l}년 건물 ${b}년`;
      expect([s.land.longTermDeduction, s.building.longTermDeduction], label).toEqual([pct(1_200_000_000, hold(l)), pct(300_000_000, hold(b))]);
      expect(r.longTermHoldingDeduction, label).toBe(s.land.longTermDeduction + s.building.longTermDeduction);
      expect(r.unsold982Detail.lthd982Echo.outcome, label).toBe("table2_holding");
    }
  });
  it("1세대1주택 거주 2년·5년: 건물은 표2 그대로, 토지만 큰 쪽", () => {
    for (const res of [2, 5]) for (const l of YEARS) for (const b of YEARS) {
      if (res > b || (l < b && l < 3)) continue; // 거주는 건물 보유기간 안 · 나중 취득 토지의 비과세 제외(G-3)는 과세차익이 달라 SP2-4가 본다
      const r = run({ one: true, res, land: jan(l), bld: jan(b) });
      const s = r.splitDetail;
      const label = `거주 ${res} 토지 ${l}년 건물 ${b}년`;
      const land = Math.max(landGeneral(l, b, res), hold(l));
      expect([s.land.longTermDeduction, s.building.longTermDeduction], label).toEqual([pct(s.land.taxableGainAfterProration, land), pct(s.building.taxableGainAfterProration, t2(b, res))]);
      expect(r.longTermHoldingDeduction, label).toBe(s.land.longTermDeduction + s.building.longTermDeduction);
      const replaced = hold(l) > landGeneral(l, b, res);
      expect(r.unsold982Detail.lthd982Echo.outcome, label).toBe(r.longTermHoldingDeduction === 0 ? "table2_holding" : replaced ? "land_table2_holding" : "one_house_table2_kept");
      expect((r.warnings ?? []).filter((w: string) => w.includes(LAND_NOTICE)), label).toHaveLength(replaced ? 1 : 0);
      if (replaced) expect(s.land.appurtenantLthd, label).toBeUndefined(); // 분리 카드가 「표1·표2 중 큰 30%를 토지분에 적용」을 적지 않는다
    }
  });
});

describe("SP2-2 총세액 — 수정 전 → 후", () => {
  it.each([
    ["2주택 토지 16년·건물 2년 (전 공제 0 · 668,728,500)", { land: jan(16), bld: jan(2) }, 480_000_000, 431_128_500],
    ["2주택 토지 16년·건물 7년 (전 460,828,500)", { land: jan(16), bld: jan(7) }, 564_000_000, 391_743_000],
    ["2주택 토지 5년·건물 16년 (전 공제 6억 · 375,111,000)", { land: jan(5), bld: jan(16) }, 360_000_000, 490_528_500],
    ["2주택 토지 2년·건물 16년 (전 공제 6억 · 375,111,000)", { land: jan(2), bld: jan(16) }, 120_000_000, 609_328_500],
    ["1주택 거주 2년 · 토지 16년·건물 2년 (전 171,006,000)", { one: true, res: 2, land: jan(16), bld: jan(2) }, 192_000_000, 149_886_000],
    ["1주택 거주 2년 · 토지 16년·건물 5년 (전 156,222,000)", { one: true, res: 2, land: jan(16), bld: jan(5) }, 225_600_000, 135_102_000],
    ["1주택 거주 2년 · 토지 16년·건물 6년 (전 149,886,000)", { one: true, res: 2, land: jan(16), bld: jan(6) }, 230_400_000, 132_990_000],
    ["1주택 거주 1년(표2 비대상) · 토지 16년·건물 2년 (전 236,511,000)", { one: true, res: 1, land: jan(16), bld: jan(2) }, 192_000_000, 149_886_000],
  ] as [string, Case, number, number][])("%s", (_n, c, lthd, tax) => {
    const r = run(c);
    expect([r.longTermHoldingDeduction, r.totalTax]).toEqual([lthd, tax]);
  });
});

describe("SP2-3 경계", () => {
  it("1주택 거주 2년 · 토지 16년 — 건물 보유가 길어져도 세액이 늘지 않는다", () => {
    const taxes = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12].map((b) => run({ one: true, res: 2, land: jan(16), bld: jan(b) }).totalTax);
    for (let i = 1; i < taxes.length; i++) expect(taxes[i], `${i}`).toBeLessThanOrEqual(taxes[i - 1]);
  });
  it("특례를 고르면 고르지 않았을 때보다 공제가 작지 않다", () => {
    for (const one of [true, false]) for (const l of [2, 5, 9, 16]) for (const b of [2, 5, 9, 16]) {
      const c = { one, res: one ? 2 : 0, land: jan(l), bld: jan(b) };
      expect(run(c).longTermHoldingDeduction, JSON.stringify(c)).toBeGreaterThanOrEqual(run(c, false).longTermHoldingDeduction);
    }
  });
  it("건물 보유 3년 직전 0% · 도달 12% (토지 40%는 그대로)", () => {
    const under = run({ land: jan(16), bld: "2023-06-03" }).splitDetail;
    const exact = run({ land: jan(16), bld: "2023-06-01" }).splitDetail;
    expect([under.building.longTermDeduction, exact.building.longTermDeduction]).toEqual([0, 36_000_000]);
    expect([under.land.longTermDeduction, exact.land.longTermDeduction]).toEqual([480_000_000, 480_000_000]);
  });
  it("양도일 2020-12-31(연 8%) / 2021-01-01(연 4%) — 토지 9년·건물 5년", () => {
    const a = run({ land: "2011-06-01", bld: "2015-06-01", t: "2020-12-31" });
    const b = run({ land: "2011-06-01", bld: "2015-06-01", t: "2021-01-01" });
    expect([a.splitDetail.land.longTermDeduction, a.splitDetail.building.longTermDeduction]).toEqual([pct(1_200_000_000, 72), pct(300_000_000, 40)]);
    expect([b.splitDetail.land.longTermDeduction, b.splitDetail.building.longTermDeduction]).toEqual([pct(1_200_000_000, 36), pct(300_000_000, 20)]);
    const f = (r: Any) => r.steps.find((s: Any) => s.label === "장기보유특별공제").formula;
    expect(f(a)).toContain("표2 보유 9년×8% = 72%, 80% 한도");
    expect(f(b)).toContain("표2 보유 9년×4% = 36%, 40% 한도");
  });
  it("2020년 이전 1세대1주택(거주분 열 없음) — 토지 12년·건물 3년: 토지 80%·건물 24% · 보유분 전액", () => {
    const r = run({ one: true, res: 2, land: "2003-01-01", bld: "2012-01-01", t: "2015-06-01" });
    const s = r.splitDetail;
    expect([s.land.longTermDeduction, s.building.longTermDeduction]).toEqual([pct(s.land.taxableGainAfterProration, 80), pct(s.building.taxableGainAfterProration, 24)]);
    const sub = r.steps.filter((x: Any) => x.sub && x.label.includes("기간분 장특"));
    expect(sub.map((x: Any) => x.amount)).toEqual([r.longTermHoldingDeduction, 0]);
    expect(sub[0].formula).toContain("표2 보유 3년×8% = 24%");
    expect((r.warnings as string[]).find((w) => w.includes(LAND_NOTICE))).toContain("재산세과-4375");
  });
});

describe("SP2-4 바뀌지 않는 것", () => {
  it("같은 날 취득 — 세액은 종전과 같고(375,111,000) 파트 공제액 합이 총액과 같아졌다", () => {
    const r = run({ land: jan(16), bld: jan(16) });
    expect([r.longTermHoldingDeduction, r.totalTax, r.longTermHoldingRate]).toEqual([600_000_000, 375_111_000, 0.4]);
    expect([r.splitDetail.land.longTermDeduction, r.splitDetail.building.longTermDeduction]).toEqual([480_000_000, 120_000_000]);
  });
  it("1세대1주택 · 토지를 나중에 취득(5년·2년) — 특례 미선택과 같은 공제·세액", () => {
    for (const l of [2, 5]) {
      const c = { one: true, res: 3, land: jan(l), bld: jan(16) };
      const [a, b] = [run(c), run(c, false)];
      expect([a.longTermHoldingDeduction, a.splitDetail.land.longTermDeduction]).toEqual([b.longTermHoldingDeduction, b.splitDetail.land.longTermDeduction]);
      expect(a.unsold982Detail.lthd982Echo.outcome).toBe("one_house_table2_kept");
    }
  });
  it("소유자 분리 — 소유한 파트만 자기 보유연수", () => {
    const l = run({ land: jan(16), bld: jan(2), over: { selfOwns: "land_only" } });
    expect([l.longTermHoldingDeduction, l.splitDetail.land.longTermDeduction, l.splitDetail.building.unsold982Lthd]).toEqual([480_000_000, 480_000_000, undefined]);
    const b = run({ land: jan(2), bld: jan(16), over: { selfOwns: "building_only" } });
    expect([b.longTermHoldingDeduction, b.splitDetail.building.longTermDeduction, b.splitDetail.land.unsold982Lthd]).toEqual([120_000_000, 120_000_000, undefined]);
  });
});

describe("SP2-5 배율 초과 부수토지 — 표1 유지", () => {
  const excess = { buildingFootprintArea: 55, acquisitionArea: 1000, appurtenantLandZone: "non_urban" };
  it("2주택 16년: 이내 토지·건물 40% · 초과분 30% (전 전체 40% 600,000,000 · 375,111,000)", () => {
    const r = run({ land: jan(16), bld: jan(16), over: excess });
    const s = r.splitDetail;
    expect([s.land.longTermDeduction, s.building.longTermDeduction, s.nonBusinessLandPart.longTermDeduction]).toEqual([pct(660_000_000, 40), 120_000_000, pct(540_000_000, 30)]);
    expect([r.longTermHoldingDeduction, r.totalTax]).toEqual([546_000_000, 400_059_000]);
    expect(r.warnings.filter((w: string) => w.includes(EXCESS_NOTICE))).toHaveLength(1);
    expect(r.unsold982Detail.formulaSteps[0].formula).toContain("384,000,000원 + 배율 초과 부수토지분 표1 162,000,000원 = 장기보유특별공제 546,000,000원");
  });
  it("1세대1주택 표2 유지 — 값은 그대로 · 초과분이 표1인 사실은 안내한다", () => {
    const c = { one: true, res: 3, land: jan(16), bld: jan(16), over: excess };
    expect(run(c).longTermHoldingDeduction).toBe(run(c, false).longTermHoldingDeduction);
    expect(run(c).warnings.filter((w: string) => w.includes(EXCESS_NOTICE))).toHaveLength(1);
    expect((run(c, false).warnings ?? []).some((w: string) => w.includes(EXCESS_NOTICE))).toBe(false);
  });
  it("1세대1주택 토지 16년·건물 5년 — 이내 토지 과세차익이 0이면 공제가 그대로라 「토지에 §98의2」로 표시하지 않는다", () => {
    const c = { one: true, res: 2, land: jan(16), bld: jan(5), over: excess };
    const [a, b] = [run(c), run(c, false)];
    expect(a.splitDetail.land.taxableGainAfterProration).toBe(0);
    expect([a.longTermHoldingDeduction, a.totalTax]).toEqual([b.longTermHoldingDeduction, b.totalTax]);
    expect(a.unsold982Detail.lthd982Echo.outcome).toBe("one_house_table2_kept");
    expect(a.warnings.some((w: string) => w.includes(LAND_NOTICE))).toBe(false);
    expect(a.warnings.filter((w: string) => w.includes(EXCESS_NOTICE))).toHaveLength(1);
  });
  it("신고서 코드 — 토지 열에 표1 초과분이 섞이면 비우고 건물 열에만 06", () => {
    const r = run({ land: jan(16), bld: jan(16), over: excess });
    expect(partUnsold982Codes(r)).toEqual({ land: undefined, building: LTHD_FILING_CODE.unsold_98_2 });
    expect(resolveLthdFilingCode(r, true)).toBeUndefined();
    const f = redevAptForm({ kind: "housing" });
    const code = buildRows(r, deriveColumns(r).mode, f, f.assets[0]).find((x) => x.label.includes("장기보유특별공제 코드"))!.values as Any;
    expect([code.land ?? null, code.building, code.total ?? null]).toEqual([null, LTHD_FILING_CODE.unsold_98_2, null]);
  });
});

describe("SP2-9 차손이 난 파트 — 특례 미선택과 같이 차익이 난 파트에만 공제율을 곱한다", () => {
  it.each([
    ["건물 차손 2억 (전 순차익 10억 × 40% = 400,000,000 · 236,511,000)", { buildingAcquisitionPrice: 700_000_000 }, 480_000_000, 199_551_000, 360_000_000],
    ["토지 차손 2억 (전 순차익 1억 × 40% = 40,000,000 · 8,844,000)", { landAcquisitionPrice: 1_700_000_000 }, 120_000_000, 0, 90_000_000],
  ] as [string, Any, number, number, number][])("%s", (_n, over, lthd, tax, unselected) => {
    const c = { land: jan(16), bld: jan(16), over };
    const r = run(c);
    expect([r.longTermHoldingDeduction, r.totalTax]).toEqual([lthd, tax]);
    expect(run(c, false).longTermHoldingDeduction).toBe(unselected);
    expect(r.unsold982Detail.formulaSteps[0].formula).toContain("양도차익(차손이 난 토지·건물 제외) ×");
  });
});

describe("SP2-6 겸용주택 — 단독 양도 = 함께 양도 파트 카드", () => {
  const PRICE = 4_000_000_001;
  const TD = D("2026-06-01");
  const mixed = (res: number, l: number, b: number) => {
    const a = withIdentityHousingBuildingStd({ ...mixedUseCase14(), landAcquisitionDate: D(jan(l)), buildingAcquisitionDate: D(jan(b)), residencePeriodYears: res, isOneHouseExempt: true, reductions: [R982] } as unknown as MixedUseAssetInput);
    const base = {
      ...baseTransferInput({
        propertyType: "housing", transferPrice: PRICE, transferDate: TD, acquisitionPrice: 0, expenses: 0, acquisitionDate: a.buildingAcquisitionDate, reductions: a.reductions,
        isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: res * 12, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
      } as never), propertyId: "x", propertyLabel: "겸용",
    } as Any;
    const cards = Object.fromEntries(buildMixedUsePartCards(base, a, PRICE, TD, rates, "x", "겸용").map((c) => [c.propertyId.split("#")[0], calculateTransferTax(c as never, rates) as Any]));
    return { single: calcMixed(PRICE, TD, a, rates) as Any, cards };
  };
  it("1세대1주택 격자 — 토지 큰 쪽 · 건물 표2 유지", () => {
    for (const [res, l, b] of [[2, 16, 2], [2, 16, 3], [2, 16, 5], [2, 16, 6], [2, 16, 7], [2, 16, 8], [5, 16, 5], [2, 10, 2], [2, 4, 3], [3, 16, 16]]) {
      const { single, cards } = mixed(res, l, b);
      const p = single.housingPart.partLthd;
      const label = `거주 ${res} 토지 ${l} 건물 ${b}`;
      const land = Math.max(landGeneral(l, b, res), hold(l));
      expect([p.land.longTermDeduction, p.building.longTermDeduction], label).toEqual([pct(p.land.taxableGain, land), pct(p.building.taxableGain, t2(b, res))]);
      expect([cards["mu-house-land"].longTermHoldingDeduction, cards["mu-house-bld"].longTermHoldingDeduction], label).toEqual([p.land.longTermDeduction, p.building.longTermDeduction]);
      const replaced = hold(l) > landGeneral(l, b, res);
      expect(single.total.reductionDetails.unsold982Detail.lthd982Echo.outcome, label).toBe(replaced ? "land_table2_holding" : "one_house_table2_kept");
      for (const list of [single.warnings, cards["mu-house-land"].warnings ?? []]) {
        expect(list.filter((w: string) => w.includes(LAND_NOTICE)), label).toHaveLength(replaced ? 1 : 0);
        if (replaced) expect(list.some((w: string) => w.includes("를 토지분에 적용했습니다")), label).toBe(false); // 통칙 고지와 함께 나오지 않는다
      }
      const lt = single.housingPart;
      expect(lt.holdingDeductionAmount + lt.residenceDeductionAmount, label).toBe(lt.longTermDeductionAmount);
      expect(lt.incomeAmount, label).toBe(lt.proratedTaxableGain - lt.longTermDeductionAmount);
    }
  });
  it("토지 16년·건물 2년: 토지 37,836,337(30%) → 50,448,450(40%) · 카드 산식은 토지 보유연수를 적는다", () => {
    const { single, cards } = mixed(2, 16, 2);
    expect(single.housingPart.partLthd.land.longTermDeduction).toBe(50_448_450);
    // 건물 6년이면 통칙은 표2(건물 6년)가 이겨 카드 보유기간 표시가 건물 연수였다
    const f = mixed(2, 16, 6).cards["mu-house-land"].steps.find((s: Any) => s.label === "장기보유특별공제");
    expect(f.formula).toContain("표2 보유 16년×4% = 40%");
    expect(mixed(2, 16, 6).cards["mu-house-land"].steps.some((s: Any) => String(s.label).includes("거주 기간분 장특"))).toBe(false);
    expect(cards["mu-house-land"].unsold982Detail.lthd982Echo.holdingRatePct).toBe(40);
  });
  it("결과 화면·신고서 코드·명세서 — 토지 06 · 건물 01", () => {
    const { single } = mixed(2, 16, 5);
    const text = render(<MixedUseResultCard breakdown={single} />).container.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("토지 표2 보유기간별 40.00% · 건물 표2 28.00%");
    expect(text).toContain("(토지분 조특법 §98의2①1호 특례)");
    const f = redevAptForm({ kind: "housing" });
    const res = mixedUseToFilingResult(single);
    const code = buildRows(res, deriveColumns(res).mode, f, f.assets[0]).find((x) => x.label.includes("장기보유특별공제 코드"))!.values as Any;
    expect([code.housingLand, code.housingBuilding, code.total ?? null]).toEqual([LTHD_FILING_CODE.unsold_98_2, LTHD_FILING_CODE.one_house_table2, null]);
    const item = buildStatementItems(res, f, f.assets[0], undefined, undefined).get("ltHousingPart")!;
    expect(item.formula).toContain("표2 [보유기간별 16년 40%]");
    expect(item.formula).toContain("표2 [보유 5년 20% + 거주 2년 8%]");
    expect(item.legalBasis).toContain("§98의2①");
  });
});

const FORM_982 = { ...getReductionDefault("unsold_98_2"), contractDate982: "2009-06-01", isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" };
const form = (one: boolean, land: string, bld: string, res: [string, string][]) =>
  redevAptForm({
    kind: "housing", price: "2000000000", count: one ? "1" : "2",
    houses: one ? [] : [houseRow("b", "2005-03-01", { region: "non_capital", regionCode: "4682025021", officialPrice: "100000000", isApartment: false, acquisitionOrigin: "general" } as never)],
    assetOver: {
      acquisitionDate: bld, landAcquisitionDate: land, hasSeperateLandAcquisitionDate: true, landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "200000000",
      saleSplitMode: "actual", landTransferPrice: "1500000000", buildingTransferPrice: "500000000", landStandardPriceAtTransfer: "1500000000", buildingStandardPriceAtTransfer: "500000000", regionCode: "4682025021",
      residencePeriods: res.map(([moveInDate, moveOutDate]) => ({ moveInDate, moveOutDate })), residenceInputMode: "interval", reductions: [FORM_982],
    },
    formOver: { transferDate: "2026-06-01", filingDate: "2026-08-31", isOneHousehold: true, householdNoOtherHousesConfirmed: one, householdNoPresaleRightsConfirmed: true, residencePeriodMonths: "0" } as never,
  });
async function screen(...a: Parameters<typeof form>) {
  const f = form(...a);
  const r = await runCalc(f);
  expect(r.issues).toEqual([]);
  expect(r.status).toBe(200);
  const x = r.result;
  const row = (label: string) => buildRows(x, deriveColumns(x).mode, f, f.assets[0]).find((q) => q.label.includes(label))?.values as Any;
  return { x, row, items: buildStatementItems(x, f, f.assets[0], undefined, undefined), step: x.steps.find((s: Any) => s.label === "장기보유특별공제") };
}

describe("SP2-7 화면 경로", () => {
  it("2주택 토지 5년·건물 16년 — 신고서 열 합 = 합계 · 산식 · 코드 06 · 명세서", async () => {
    const { x, row, items, step } = await screen(false, "2021-01-01", "2010-01-01", []);
    expect(x.totalTax).toBe(490_528_500);
    expect(row("장기보유특별공제")).toMatchObject({ land: 240_000_000, building: 120_000_000, total: 360_000_000 });
    expect(row("장기보유특별공제 코드").total).toBe(LTHD_FILING_CODE.unsold_98_2);
    expect(step.formula).toBe(
      "토지분 1,200,000,000 × 20% = 240,000,000 (조특법 §98의2①1호 — 표2 보유 5년×4% = 20%, 40% 한도) + 건물분 300,000,000 × 40% = 120,000,000 (조특법 §98의2①1호 — 표2 보유 16년×4% = 40%, 40% 한도)",
    );
    expect(items.get("ltHoldingPart")).toMatchObject({ value: 360_000_000 });
    expect(items.get("ltHoldingPart")!.formula).toContain("토지 20%·건물 40%만 적용");
    expect(items.get("ltHoldingPart")!.note).toContain("토지 20%·건물 40%");
    expect(items.get("ltResidencePart")!.value).toBe(0);
    expect(x.unsold982Detail.formulaSteps[0].formula).toContain("토지 20%·건물 40%");
  });
  it("1세대1주택 토지 16년·건물 5년·거주 2년 — 토지 06·건물 01 · 보유분·거주분 · 고지", async () => {
    const { x, row, items, step } = await screen(true, "2010-01-01", "2021-01-01", [["2021-01-01", "2023-03-01"]]);
    expect(x.totalTax).toBe(135_102_000);
    expect(row("장기보유특별공제")).toMatchObject({ land: 192_000_000, building: 33_600_000, total: 225_600_000 });
    const code = row("장기보유특별공제 코드");
    expect([code.land, code.building, code.total ?? null]).toEqual([LTHD_FILING_CODE.unsold_98_2, LTHD_FILING_CODE.one_house_table2, null]);
    expect(step.formula).toContain("토지분 480,000,000 × 40% = 192,000,000 (조특법 §98의2①1호 — 표2 보유 16년×4% = 40%, 40% 한도)");
    expect(step.formula).toContain("건물분 120,000,000 × 28% = 33,600,000 (보유 5년×4%=20% + 거주 2년×4%=8%)");
    expect([items.get("ltHoldingPart")!.value, items.get("ltResidencePart")!.value]).toEqual([216_000_000, 9_600_000]);
    expect(items.get("ltHoldingPart")!.note).toContain("토지분 조특법 §98의2① 특칙");
    expect(items.get("ltHoldingPart")!.legalBasis).toContain("§98의2①");
    expect(x.warnings.filter((w: string) => w.includes(LAND_NOTICE))).toHaveLength(1);
    expect(x.warnings.some((w: string) => w.includes("를 토지분에 적용했습니다"))).toBe(false);
    expect(x.unsold982Detail.formulaSteps[0].formula).toContain("토지분은 표2 보유기간별 공제율 40%");
    expect(x.unsold982Detail.formulaSteps[0].formula).toContain("건물분은 1세대1주택 표2(보유+거주 합산) 공제율을 적용했습니다");
  });
  it("1세대1주택 건물 2년 — 건물 코드 03(보유기간 미충족)", async () => {
    const { x, items, row } = await screen(true, "2010-01-01", "2024-01-01", [["2024-01-01", "2026-06-01"]]);
    // 건물 공제가 0이면 「건물분 표2 적용」이라고 쓰지 않는다
    expect(x.unsold982Detail.formulaSteps[0].formula).toContain("건물분은 공제액이 없습니다");
    expect(items.get("ltHoldingPart")!.note).toContain("건물분 공제 없음");
    const code = row("장기보유특별공제 코드");
    expect([code.land, code.building]).toEqual([LTHD_FILING_CODE.unsold_98_2, LTHD_FILING_CODE.excluded]);
  });
});

describe("SP2-8 다건 합산", () => {
  it("자산 행은 혼합율이 아니라 파트 산식 · 공제액은 단건과 같다", () => {
    const item = (c: Case, id: string) => ({
      ...baseTransferInput({
        propertyType: "housing", transferPrice: 2_000_000_000, transferDate: D("2026-06-01"), acquisitionPrice: 0, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0,
        isRegulatedArea: false, wasRegulatedAtAcquisition: false, isSeparateAcquisition: true, landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: 300_000_000, buildingAcquisitionPrice: 200_000_000,
        landStandardPriceAtTransfer: 600_000_000, buildingStandardPriceAtTransfer: 200_000_000, acquisitionDate: D(c.bld), landAcquisitionDate: D(c.land), reductions: [R982],
      } as never), propertyId: id, propertyLabel: id,
    });
    const land = { ...baseTransferInput({ propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 400_000_000, acquisitionDate: D("2015-01-01"), transferDate: D("2026-06-01"), isOneHousehold: false, householdHousingCount: 0 } as never), propertyId: "L", propertyLabel: "L" };
    const agg = calculateTransferTaxAggregate({ taxYear: 2026, properties: [item({ land: jan(5), bld: jan(16) }, "H"), land], annualBasicDeductionUsed: 0 } as never, rates) as Any;
    const h = agg.properties.find((p: Any) => p.propertyId === "H");
    expect(h.longTermHoldingDeduction).toBe(360_000_000);
    expect(buildLthFormula(h)).toBe("토지분 1,200,000,000 × 20% = 240,000,000 + 건물분 300,000,000 × 40% = 120,000,000 → 합계 360,000,000");
    // 토지 차손 1억을 통산한 뒤의 소득금액 — 파트 소득 합이 자산 소득과 어긋나지 않는다
    expect(h.incomeAfterOffset).toBe(1_500_000_000 - 360_000_000 - 100_000_000);
  });
});
