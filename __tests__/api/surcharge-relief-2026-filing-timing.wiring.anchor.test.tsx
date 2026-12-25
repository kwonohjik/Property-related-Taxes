/**
 * anchor: 2026년 양도분의 신고 시기 답 하나를 두 규정이 함께 읽는다 — 중과 가산율 완화(소득세법 법률 제22151호 부칙 §14②)와
 * 공공매입임대주택 건설용 토지 감면(조특법 §97의10 · 법률 제22152호 부칙 §59②)
 *
 *  ① 완화 가정(병기 세액)은 신고 시기를 «예»로 놓으므로 토지 감면도 그 답으로 계산한다. 규정을 고른 적이 없으면 종전 규정(10%)이라고 밝힌다.
 *  ② 연간 합산에서 자산마다 답이 다르면 알린다 — 주택과 토지, 토지끼리도.
 *
 * 손계산 — 3주택 9억/4억 + 토지 8억/2억(2013-01-10 취득 · 장특 26%). 기본공제는 감면이 없는 주택에서 뺀다.
 *   주택 497,500,000 × 50% − 25,940,000 = 222,810,000(원칙 70% 322,310,000) · 토지 444,000,000 × 40% − 25,940,000 = 151,660,000
 *   15%: 감면 22,749,000 · 결정 351,721,000 · 지방 (322,310,000 + 151,660,000 − 22,749,000) ÷ 10 = 45,122,100 · 농특 4,549,800 → 401,392,900
 *   10%: 감면 15,166,000 · 결정 359,304,000 · 지방 45,880,400 · 농특 3,033,200 → 408,217,600
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { useState } from "react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
vi.mock("@/lib/storage/use-auto-save-calculation", () => ({ useAutoSaveCalculation: () => ({ savedId: null }) }));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step5 } from "@/app/calc/transfer-tax/steps/Step5";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { assumeSurchargeRelief } from "@/lib/tax-engine/transfer-surcharge-relief";
import { sameDayBuildingDonorDate } from "./_helpers/gb-bg-building-donor-date";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";

afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const M = 1_000_000;
const GANGNAM = "1168010600";
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const house = (sale: number, acq: number, relief: string) => ({
  assetKind: "housing", acquisitionDate: "2014-05-01", fixedAcquisitionPrice: String(acq), actualSalePrice: String(sale), residencePeriodMonthsAsset: "0", surchargeReliefHouse: relief,
});
const prl = (rule: string, o: object = {}) => ({ reductions: [{ type: "public_rental_land", prlQualified: "yes", prlRule: rule, ...o }] });
const land = (rule: string, o: object = {}) => ({
  assetKind: "land", landNature: "standalone", acquisitionDate: "2013-01-10", fixedAcquisitionPrice: String(200 * M), actualSalePrice: String(800 * M),
  acquisitionArea: "100", transferArea: "100", addressJibun: "제주시 9-9", regionCode: "5011010100", ...prl(rule, o),
});
/** 일반건물 10억/2억 — 토지 · 건물 반반 */
const GB = {
  assetKind: "general_building", gbBuildingAcquisitionCause: "purchase", acquisitionDate: "2009-03-01", addressJibun: "제주시 1-2", regionCode: "5011010100",
  useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", fixedAcquisitionPrice: "200000000", actualSalePrice: "1000000000",
  gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000",
  gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000", gbZoneType: "general_residential",
};
const MIXED = {
  isMixedUseHouse: true, acquisitionDate: "2015-06-01", residentialFloorArea: "60", nonResidentialFloorArea: "40", buildingFootprintArea: "50", mixedUseTotalLandArea: "100",
  mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "300000000", mixedTransferCommercialBuildingPrice: "100000000",
  mixedTransferLandPricePerSqm: "2000000", mixedAcqHousingPrice: "150000000", mixedAcqCommercialBuildingPrice: "50000000", mixedAcqLandPricePerSqm: "1000000",
};
function form(over: object, assets: J[]): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    bundledSaleMode: "actual", householdNoPresaleRightsConfirmed: true, isOneHousehold: false, householdHousingCount: "0",
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)),
    ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}),
    ...over,
    assets: assets.map((a, i) => ({
      ...makeDefaultAsset(i + 1), acquisitionCause: "purchase", residenceInputMode: "direct", addressJibun: `서울특별시 강남구 역삼동 ${i + 1}`, regionCode: GANGNAM, ...a,
    })),
  } as unknown as TransferFormData;
}
const HH3 = {
  isOneHousehold: true, householdHousingCount: "3", isRegulatedArea: true,
  houses: ["h1", "h2"].map((id) => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2015-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM })),
};
const bundled = async (filedFrom2027: string, assets: J[], over: object = {}) =>
  (await post(SINGLE, buildTransferTaxRequestBody(form({ transferDate: "2026-10-20", ...HH3, filedFrom2027, ...over }, assets)))).aggregated;
const multiBody = (forms: TransferFormData[]) => ({
  taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
  properties: forms.map((f, i) => ({ ...(buildPropertyPayload(f) as J), propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번` })),
});
const multi = (forms: TransferFormData[]) => post(MULTI, multiBody(forms));
const H = (relief: string, filedFrom2027: string, over: object = {}) => form({ transferDate: "2026-09-16", ...HH3, filedFrom2027, ...over }, [house(900 * M, 400 * M, relief)]);
const L = (rule: string, filedFrom2027: string, over: object = {}, o: object = {}) => form({ transferDate: "2026-10-20", filedFrom2027, ...over }, [land(rule, o)]);
const reliefText = (r: J): string => r.lawChangeNotices?.find((n: J) => n.id === "surcharge_relief")?.text ?? "";
const PRIOR_NOTE = "종전 규정(10%)으로 계산했습니다";

describe("완화 가정의 토지 감면 — 신고 시기를 «예»로 놓은 계산", () => {
  it("함께 양도 — 개정규정(15%)을 골라 두었으면 병기도 15%다: 401,392,900", async () => {
    const yes = await bundled("yes", [house(900 * M, 400 * M, "yes"), land("amended")]);
    expect([yes.determinedTax, yes.localIncomeTax, yes.totalTax]).toEqual([351_721_000, 45_122_100, 401_392_900]);
    for (const [relief, filed] of [["yes", ""], ["yes", "unknown"], ["", ""]] as const) {
      const r = await bundled(filed, [house(900 * M, 400 * M, relief), land("amended")]);
      expect([r.determinedTax, r.totalTax, r.reductionAmount], "본 세액은 그대로다").toEqual([458_804_000, 507_717_600, 15_166_000]);
      expect(r.surchargeReliefReference).toEqual({ determinedTax: 351_721_000, localIncomeTax: 45_122_100, totalTax: 401_392_900 });
      expect(reliefText(r)).toContain("총 납부세액 401,392,900원입니다.");
      expect(reliefText(r)).not.toContain(PRIOR_NOTE);
    }
  });
  it("규정을 고른 적이 없으면 408,217,600이고 종전 규정으로 계산했다고 밝힌다 — 종전 규정을 직접 골랐으면 밝힐 것이 없다", async () => {
    const none = await bundled("", [house(900 * M, 400 * M, "yes"), land("")]);
    expect(none.surchargeReliefReference.totalTax).toBe(408_217_600);
    expect(reliefText(none)).toContain(`조특법 §97의10) 감면은 ${PRIOR_NOTE}`);
    expect(reliefText(none)).toContain("부칙 제59조 ②");
    const prior = await bundled("", [house(900 * M, 400 * M, "yes"), land("prior")]);
    expect(prior.surchargeReliefReference.totalTax).toBe(408_217_600);
    expect(reliefText(prior)).not.toContain(PRIOR_NOTE);
  });
  it("다건 — 주택 신고 답이 비어 있어도 토지 감면을 함께 바꾼다. 토지에 「아니오」라고 답했으면 그대로 둔다", async () => {
    const at = async (filedHouse: string, filedLand: string) => (await multi([H("yes", filedHouse), L("amended", filedLand)])).surchargeReliefReference?.totalTax;
    expect(await at("", "")).toBe(401_392_900);
    expect(await at("", "yes")).toBe(401_392_900);
    expect(await at("", "no")).toBe(408_217_600);
    expect(reliefText(await multi([H("yes", ""), L("amended", "no")]))).not.toContain(PRIOR_NOTE);
  });
  it("다건 + 가산세 — 예정신고 세액도 개정규정으로 다시 구한다(모두 「예」로 답한 총액과 같다)", async () => {
    const PEN = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2026-12-31", actualPaymentDate: "2027-05-20" };
    const at = (filed: string) => multi([H("yes", filed), L("amended", filed, PEN)]);
    const [yes, blank] = [await at("yes"), await at("")];
    expect(yes.penaltyTax).toBeGreaterThan(0);
    expect(blank.surchargeReliefReference.totalTax).toBe(yes.totalTax);
  });
  it("다건 — 일반건물 단건 · 지분(축 B)의 토지 감면도 같다", async () => {
    const half = { ownershipNumerator: "50", ownershipDenominator: "100" };
    const single = (filed: string) => form({ transferDate: "2026-12-01", filedFrom2027: filed }, [{ ...GB, ...prl("amended") }]);
    const shares = (filed: string) =>
      form({ transferDate: "2026-12-01", filedFrom2027: filed, assetSplitMode: "fractional", contractTotalPrice: "1000000000" }, [
        { ...GB, ...half, ...prl("amended") },
        { ...GB, ...half, assetKind: "housing", ...prl("amended") },
      ]);
    for (const gb of [single, shares]) {
      const [yes, blank, no] = [await multi([H("yes", "yes"), gb("yes")]), await multi([H("yes", ""), gb("")]), await multi([H("yes", ""), gb("no")])];
      expect(yes.reductionAmount).toBeGreaterThan(blank.reductionAmount);
      expect(blank.surchargeReliefReference.totalTax).toBe(yes.totalTax);
      const land10 = await multi([H("yes", "yes"), gb("no")]);
      expect(no.surchargeReliefReference.totalTax).toBe(land10.totalTax);
      expect(land10.totalTax).not.toBe(yes.totalTax);
    }
  });
  /**
   * 일반건물 부담부증여 × 이월과세(시가 10억 · 채무 3억 · 당초 증여자 2019-01-01 토지 · 건물 각 500만 취득)는 이월과세 적용(A) 카드가 이긴다.
   *   건물 전체 (3억 − 300만) × (1 − 14%) = 255,420,000 → 77,119,600, 토지 절반의 15% = 5,783,970 · 주택(10억/5억) 완화 222,810,000 · 원칙 322,310,000
   *   결정 294,145,630 · 지방 39,364,563 · 농특 1,156,794 → 334,666,987
   */
  it("다건 — 일반건물 부담부증여의 이월과세 적용 카드도 개정규정으로 다시 구한다: 가산세가 없으면 334,666,987, 있으면 416,401,972", async () => {
    const BG = {
      ...GB, ...prl("amended"), acquisitionCause: "carryover_gift", gbBuildingAcquisitionCause: "carryover_gift", acquisitionDate: "2023-06-01", fixedAcquisitionPrice: "", actualSalePrice: "",
      transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgDonorRelation: "lineal_descendant", bgMarketValueAtTransfer: "1,000,000,000", bgMortgageDebtAmount: "300,000,000",
      bgAcquisitionMethod: "actual", bgActualAcquisitionLand: "100,000,000", bgActualAcquisitionBuilding: "100,000,000", bgCoDonorActualAcquisitionLand: "5,000,000", bgCoDonorActualAcquisitionBuilding: "5,000,000",
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: "2023-06-01", donorAcquisitionDate: "2019-01-01", donorAcquisitionPrice: "10000000", useEstimatedAcquisition: false,
        giftTaxAmount: "0", donorCapitalExpenditure: "0", giftDateValuation: "600000000", donorRelation: "spouse", donorSameHousehold: "no",
      },
    };
    const gift = (filed: string, over: object = {}) => {
      const f = form({ transferDate: "2026-11-20", contractTotalPrice: "", householdNoOtherHousesConfirmed: true, filedFrom2027: filed, ...over }, [BG]);
      return { ...f, assets: f.assets.map(sameDayBuildingDonorDate) };
    };
    const home = (filed: string, over: object = {}) => form({ transferDate: "2026-09-16", ...HH3, filedFrom2027: filed, ...over }, [{ ...house(1000 * M, 500 * M, "yes"), acquisitionDate: "2014-01-01" }]);
    // 무신고 20% + 납부지연(국세 211일 · 지방 153일) — 주택 예정신고 세액 222,810,000, 일반건물 77,119,600 − 5,783,970
    const PEN = { enablePenalty: true, filingType: "none", penaltyReason: "normal", paymentDeadline: "2027-02-28", actualPaymentDate: "2027-09-30" };
    for (const [onHouse, onBuilding, total] of [[{}, {}, 334_666_987], [PEN, PEN, 416_401_972], [PEN, {}, 397_102_922], [{}, PEN, 353_966_037]] as const) {
      const yes = await multi([home("yes", onHouse), gift("yes", onBuilding)]);
      const blank = await multi([home("", onHouse), gift("", onBuilding)]);
      expect([yes.determinedTax, yes.reductionAmount, yes.totalTax]).toEqual([294_145_630, 5_783_970, total]);
      expect([blank.surchargeReliefReference.determinedTax, blank.surchargeReliefReference.totalTax]).toEqual([294_145_630, total]);
    }
  });
  it("겸용주택 + 토지 함께 양도 — 겸용 파트 카드와 토지가 한 신고로 다시 계산된다", async () => {
    const at = async (filed: string) => (await post(SINGLE, buildTransferTaxRequestBody(withIdentityHousingBuildingStdOnForm(
      form({ transferDate: "2026-10-20", ...HH3, filedFrom2027: filed }, [{ ...house(3000 * M, 800 * M, "yes"), ...MIXED }, land("amended")]),
    )))).aggregated;
    const [yes, blank, no] = [await at("yes"), await at(""), await at("no")];
    expect(yes.reductionAmount).toBeGreaterThan(blank.reductionAmount);
    expect(blank.surchargeReliefReference.totalTax).toBe(yes.totalTax);
    expect(no.surchargeReliefReference).toBeUndefined();
  });
  it("겸용주택 자신에는 이 감면이 없다 — ⑫가 막는다", async () => {
    const f = withIdentityHousingBuildingStdOnForm(form({ transferDate: "2026-10-20", ...HH3, filedFrom2027: "yes" }, [{ ...house(3000 * M, 800 * M, "yes"), ...MIXED, ...prl("amended") }]));
    const res = await SINGLE(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildTransferTaxRequestBody(f)) }));
    expect(res.status).toBe(400);
  });
  it("화면 — 「예」 → 개정규정 15% → 「모릅니다」로 되돌려도 고른 규정이 병기에 남는다", async () => {
    const start = form({ transferDate: "2026-10-20", ...HH3, filedFrom2027: "" }, [house(900 * M, 400 * M, "yes"), land("")]);
    const patches: Partial<TransferFormData>[] = [];
    const Host = () => {
      const [f, setF] = useState(start);
      return <Step5 form={f} onChange={(p) => { patches.push(p); setF((x) => ({ ...x, ...p })); }} />;
    };
    const r = render(<Host />);
    const filed = () => within(r.getByTestId("filed-from-2027-land-1"));
    fireEvent.click(filed().getByText("예"));
    fireEvent.click(within(r.getByTestId("prl-rule-1")).getByText("개정규정 15%"));
    fireEvent.click(filed().getByText("모릅니다"));
    const cur: TransferFormData = Object.assign({}, start, ...patches);
    expect([cur.filedFrom2027, (cur.assets[1].reductions[0] as J).prlRule]).toEqual(["unknown", "amended"]);
    expect((await post(SINGLE, buildTransferTaxRequestBody(cur))).aggregated.surchargeReliefReference.totalTax).toBe(401_392_900);
  });
  it("다른 감면 행과 「아니오」 행은 건드리지 않는다", () => {
    const base = { transferDate: new Date("2026-10-20"), surchargeReliefHouse: undefined, filedFrom2027: undefined };
    const row = (filedFrom2027?: string) => ({ type: "public_rental_land", buyerQualified: "yes", applyAmended: true, filedFrom2027 });
    const farming = { type: "self_farming", farmingYears: 10 };
    const out = assumeSurchargeRelief({ ...base, reductions: [farming, row(), row("unknown"), row("no")] } as J) as J;
    expect(out.reductions.map((r: J) => r.filedFrom2027)).toEqual([undefined, "yes", "yes", "no"]);
    expect(out.reductions[0]).toBe(farming);
  });
});

describe("신고 시기 답이 자산마다 다르다는 고지", () => {
  const differ = (r: J): string[] => r.warnings.filter((w: string) => w.includes("답이 자산마다 다릅니다"));
  it("주택 「아니오」 · 토지 「예」 — 고지가 나오고 세액은 답한 대로다: 500,892,900", async () => {
    const forms = [H("yes", "no"), L("amended", "yes")];
    const r = await multi(forms);
    expect(r.totalTax).toBe(500_892_900);
    expect(differ(r)).toHaveLength(1);
    expect(differ(r)[0]).toContain("양도 1번 「아니오」, 양도 2번 「예」");
    expect(differ(r)[0]).toContain("가산율·감면율");
    expect(differ(r)[0]).toContain("소득세법 법률 제22151호 부칙 제14조 ②");
    expect(differ(r)[0]).toContain("조특법 법률 제22152호 부칙 제59조 ②");
    const { container } = render(
      <MultiTransferTaxResultView {...({ result: r, properties: forms.map((f, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번`, form: f, completionPercent: 100 })), taxYear: 2026 } as J)} />,
    );
    expect(container.textContent).toContain("답이 자산마다 다릅니다");
  });
  it("토지끼리 달라도 나온다", async () => {
    const r = await multi([L("amended", "yes"), L("amended", "no", { transferDate: "2026-11-20" })]);
    expect(differ(r)).toHaveLength(1);
    // 규정을 고르지 않은 토지도 신고 시기에 따라 개정규정을 고를 수 있다
    expect(differ(await multi([L("amended", "yes"), L("", "", { transferDate: "2026-11-20" })]))).toHaveLength(1);
  });
  it("신고 시기가 세액을 바꾸지 않는 자산은 견주지 않는다", async () => {
    // 답이 같다
    expect(differ(await multi([H("yes", "yes"), L("amended", "yes")]))).toEqual([]);
    // 주택이 완화 대상이 아니다 · 토지가 종전 규정이다 · 요건을 모른다
    expect(differ(await multi([H("no", "no"), L("amended", "yes")]))).toEqual([]);
    expect(differ(await multi([H("yes", "yes"), L("prior", "no")]))).toEqual([]);
    expect(differ(await multi([H("yes", "yes"), L("amended", "no", {}, { prlQualified: "unknown" })]))).toEqual([]);
    // 2026.8.13. 전에 양도한 토지에는 선택이 없다
    expect(differ(await multi([H("yes", "yes"), L("amended", "no", { transferDate: "2026-08-12" })]))).toEqual([]);
  });
});
