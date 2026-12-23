/**
 * anchor — 축 B(같은 물건 지분 분할) 결과의 「양도가액」 표는 **지분 배분**이다(계획서 `docs/00-pm/mokdong-share-followups.plan.md` §2 · Q-2 a).
 *
 * 축 B는 양도가액을 「총양도가 × 지분율」로 정한다. 종전 표는 일괄양도와 같은 「양도가액 안분 · 기준시가 · 비율 · 안분 양도가액」에
 * 영 §166⑥(토지·건물 가액 구분이 불분명할 때 안분) 배지를 달아, 기준시가 열이 0원으로 찍혔다(교재 목동 사례 2026-12-22 실측).
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | AB-1 | 목동 아파트 60% 상속(2008) + 40% 매매(2024) · 17억 | 제목 「양도가액 지분 배분」 · 열 「지분율·양도가액」 · 기준시가 열·§166⑥ 배지 없음 · 1,020,000,000 / 680,000,000 |
 * | AB-2 | 짝 — 다른 물건 함께 양도(주택 + 나대지 · 구분 기재) | 종전 표 그대로(「양도가액 안분」·기준시가 열) |
 * | AB-4 | 짝 — 지분 안에서 토지·건물을 기준시가로 다시 나눈 축 B(행 수 > 지분 수 · 일반건물 지분) | 종전 표 그대로 |
 * | AB-3 | 목동 고지 | 비과세 지분별 판정 = 사전-2022-법규재산-1097 · 「확인 필요」는 매매 지분 공제율 기산 (§3.1 Q-3 a) |
 * | HS-1 | 목동 상세명세서 | 필요경비 소제목 「자산별 자본적지출·양도비 합계」 · 취득가액 소제목 「실지거래가액(상속·증여는 평가액)」 (§3.2) |
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { runCalc } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});
afterEach(() => {
  cleanup();
});

const MOK = { addressJibun: "서울특별시 양천구 목동 903", regionCode: "1147010100", assetKind: "housing", isApartment: true, actualSalePrice: "1700000000" };

/** 교재 목동 사례 — 금액은 100% 기준 입력(화면 안내와 같다). */
function mokdongForm(): TransferFormData {
  const f = createDefaultTransferFormData();
  return {
    ...f,
    transferDate: "2026-02-16",
    filingDate: "2026-04-30",
    contractTotalPrice: "1700000000",
    totalTransferExpense: "14000000",
    assetSplitMode: "fractional",
    bundledSaleMode: "actual",
    isOneHousehold: true,
    householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    houses: [],
    assets: [
      {
        ...makeDefaultAsset(1), ...MOK, assetId: "s1", acquisitionCause: "inheritance", acquisitionDate: "2008-05-05", inheritanceStartDate: "2008-05-05",
        decedentAcquisitionDate: "2000-01-01", publishedValueAtInheritance: "808000000", inheritanceValuationMethod: "supplementary", capitalExpenditure: "20000000",
        ownershipNumerator: "60", ownershipDenominator: "100", residencePeriods: [{ moveInDate: "2008-05-05", moveOutDate: "2026-02-16" }],
      },
      {
        ...makeDefaultAsset(2), ...MOK, assetId: "s2", isPrimaryForHouseholdFlags: false, acquisitionCause: "purchase", acquisitionDate: "2024-11-11",
        fixedAcquisitionPrice: "1528000000", ownershipNumerator: "40", ownershipDenominator: "100",
        residencePeriods: [{ moveInDate: "2024-11-11", moveOutDate: "2026-02-16" }],
      },
    ],
  } as unknown as TransferFormData;
}

async function renderCard(f: TransferFormData) {
  const r = await runCalc(f);
  expect(r.issues).toEqual([]);
  expect(r.status, JSON.stringify(r.json).slice(0, 400)).toBe(200);
  const c = render(
    <BundledAllocationCard apportionment={r.json.data.apportionment} aggregated={r.json.data.aggregated} formData={f} ownershipMap={new Map()} onBack={() => {}} onReset={() => {}} />,
  ).container;
  const heads = [...c.querySelectorAll("h3")].map((h) => h.textContent ?? "");
  const table = [...c.querySelectorAll("table")].find((t) => (t.closest("div")?.querySelector("h3")?.textContent ?? "").startsWith("양도가액"))!;
  return { r, heads, table };
}

describe("축 B 결과 — 양도가액 지분 배분 표", () => {
  it("AB-1 목동 60/40 → 「양도가액 지분 배분」 · 지분율·양도가액 열 · 기준시가 열·§166⑥ 배지 없음", async () => {
    const { r, heads, table } = await renderCard(mokdongForm());
    expect(r.json.data.aggregated.determinedTax).toBe(39_702_352);
    expect(heads).toContain("양도가액 지분 배분");
    expect(heads).not.toContain("양도가액 안분");
    const th = [...table.querySelectorAll("th")].map((e) => e.textContent);
    expect(th).toEqual(["구분", "지분율", "양도가액"]);
    const text = table.textContent ?? "";
    expect(text).toContain("1,020,000,000");
    expect(text).toContain("680,000,000");
    expect(text).toContain("60.00%");
    expect(table.closest("div")?.textContent ?? "").not.toContain("§166");
  });

  it("AB-3 늦은 지분 고지 — 비과세 지분별 판정은 1097 인용 · 「확인 필요」는 매매 지분 공제율 기산에만 (Q-3 a)", async () => {
    const { r } = await renderCard(mokdongForm());
    const w = (r.json.data.aggregated.warnings as string[]).find((x) => x.includes("지분마다 그 지분의 취득시기로 판정"));
    expect(w).toContain("사전-2022-법규재산-1097");
    expect(w).toContain("매매로 추가 취득한 지분의 공제율 기산을 정면으로 다룬 해석은 확인하지 못했습니다 — 확인 필요");
    expect(w).not.toContain("매매로 추가 취득한 지분을 정면으로 다룬 해석은");
  });

  it("HS-1 다건 상세명세서 집계 소제목 — 필요경비에 자본적지출 포함(자본적지출 12,000,000 + 양도비 14,000,000)", async () => {
    const { container } = await renderCard(mokdongForm()).then(async () => ({ container: document.body }));
    const text = container.textContent ?? "";
    expect(text).toContain("자산별 자본적지출·양도비 합계");
    expect(text).not.toContain("자산별 양도비 합계 (중개수수료");
    expect(text).toContain("자산별 실지거래가액 합계 (상속·증여 자산은 평가액");
  });
});

describe("범위 가드 — 지분 안에서 다시 안분하는 축 B(일반건물 토지·건물)는 종전 표", () => {
  it("AB-4 안분 행이 지분 수보다 많으면 「양도가액 안분」 · 기준시가 열 유지", async () => {
    const f = mokdongForm();
    const r = await runCalc(f);
    const base = r.json.data.apportionment;
    const row = (id: string, std: number, price: number, ratio: number) => ({ ...base.apportioned[0], assetId: id, standardPriceAtTransfer: std, allocatedSalePrice: price, displayRatio: ratio });
    const apportionment = {
      ...base,
      apportioned: [row("land#0", 600_000_000, 612_000_000, 0.6), row("building#0", 400_000_000, 408_000_000, 0.4), row("land#1", 600_000_000, 408_000_000, 0.6), row("building#1", 400_000_000, 272_000_000, 0.4)],
      totalStandardAtTransfer: 2_000_000_000,
    };
    const c = render(
      <BundledAllocationCard apportionment={apportionment} aggregated={r.json.data.aggregated} formData={f} ownershipMap={new Map()} onBack={() => {}} onReset={() => {}} />,
    ).container;
    const heads = [...c.querySelectorAll("h3")].map((h) => h.textContent ?? "");
    expect(heads).toContain("양도가액 안분");
    expect(heads).not.toContain("양도가액 지분 배분");
  });
});

describe("범위 가드 — 다른 물건 함께 양도는 종전 표", () => {
  /** 주택 + 나대지 함께 양도(구분 기재) */
  function companionForm(): TransferFormData {
    const f = mokdongForm();
    const house = { ...f.assets[1], assetId: "h1", ownershipNumerator: "100", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000", residencePeriods: [] };
    const land = {
      ...makeDefaultAsset(2), assetId: "land2", assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2015-01-01",
      fixedAcquisitionPrice: "100000000", actualSalePrice: "300000000", addressJibun: "경상북도 구미시 송정동 9", landArea: "300", landNature: "standalone",
    };
    return {
      ...f, contractTotalPrice: "1300000000", totalTransferExpense: "", assetSplitMode: "companion", isOneHousehold: false,
      householdHousingCount: "1", assets: [{ ...house, isPrimaryForHouseholdFlags: true }, land],
    } as unknown as TransferFormData;
  }

  it("AB-2 주택 + 나대지(구분 기재) → 「양도가액 안분」 · 기준시가 열 유지", async () => {
    const { heads, table } = await renderCard(companionForm());
    expect(heads).toContain("양도가액 안분");
    const th = [...table.querySelectorAll("th")].map((e) => e.textContent);
    expect(th).toEqual(["구분", "기준시가", "비율", "안분 양도가액"]);
  });

  it("AB-5 전부 구분 기재(실가) — 합계 행 기준시가 = 행 기준시가 합(엔진 안분 분모 `totalStandardAtTransfer` 0을 그대로 찍지 않는다)", async () => {
    const f = companionForm();
    const r = await runCalc(f);
    expect(r.status).toBe(200);
    const base = r.json.data.apportionment;
    const row = (i: number, std: number, price: number, ratio: number) => ({ ...base.apportioned[i], standardPriceAtTransfer: std, allocatedSalePrice: price, displayRatio: ratio, saleMode: "actual" });
    // ⑳ B 묶음 브라우저 실측 재현 — 주택 600,000 · 부수토지 400,000 · 구분 기재라 분모 0
    const apportionment = { ...base, apportioned: [row(0, 600_000, 600_000_000, 0.6), row(1, 400_000, 400_000_000, 0.4)], totalStandardAtTransfer: 0 };
    const c = render(
      <BundledAllocationCard apportionment={apportionment} aggregated={r.json.data.aggregated} formData={f} ownershipMap={new Map()} onBack={() => {}} onReset={() => {}} />,
    ).container;
    const table = [...c.querySelectorAll("table")].find((t) => (t.closest("div")?.querySelector("h3")?.textContent ?? "") === "양도가액 안분")!;
    const foot = [...table.querySelectorAll("tfoot td")].map((e) => e.textContent);
    expect(foot[0]).toBe("합계");
    expect(foot[1]).toBe("1,000,000");
  });

  it("AB-6 이월과세 × 인수 채무(증여분·매입분 — 한 물건을 채무 비율로 나눈 조각, §88 1호 후단) → 기준시가 열 없음(두 행에 물건 전체 기준시가가 실려 합계가 2배로 읽혔다)", async () => {
    const f = companionForm();
    const r = await runCalc(f);
    const base = r.json.data.apportionment;
    const row = (i: number, price: number, ratio: number) => ({ ...base.apportioned[i], standardPriceAtTransfer: 500_000_000, allocatedSalePrice: price, displayRatio: ratio, saleMode: "actual" });
    // `carryover-debt-route.ts` buildApportionment와 같은 모양 — 두 행 모두 같은 물건 전체 기준시가 · 분모 0
    const apportionment = { ...base, apportioned: [row(0, 900_000_000, 0.6), row(1, 600_000_000, 0.4)], totalStandardAtTransfer: 0, legalBasis: TRANSFER.CARRYOVER_DEBT_PURCHASED_PART };
    const c = render(
      <BundledAllocationCard apportionment={apportionment} aggregated={r.json.data.aggregated} formData={f} ownershipMap={new Map()} onBack={() => {}} onReset={() => {}} />,
    ).container;
    const table = [...c.querySelectorAll("table")].find((t) => (t.closest("div")?.querySelector("h3")?.textContent ?? "") === "양도가액 안분")!;
    expect([...table.querySelectorAll("th")].map((e) => e.textContent)).toEqual(["구분", "비율", "안분 양도가액"]);
    expect([...table.querySelectorAll("tbody tr")].map((tr) => tr.querySelectorAll("td").length)).toEqual([3, 3]);
    expect(table.textContent).not.toContain("1,000,000,000");
    expect([...table.querySelectorAll("tfoot td")].map((e) => e.textContent)).toEqual(["합계", "100%", "1,500,000,000"]);
  });
});
