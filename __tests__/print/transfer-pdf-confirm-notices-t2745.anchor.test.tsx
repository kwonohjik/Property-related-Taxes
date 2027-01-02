/**
 * anchor — 양도세 결과 PDF 「확인이 필요한 사항」 = 결과 화면 카드 전부 (T27-45 · Q-12 (가))
 *
 * 종전: PDF는 `lawChangeNotices`만 실어, 화면 카드의 엔진 고지(`warnings`·일반건물 초과분)가 빠졌다.
 * 시료는 폼 → ④ 본문 → 실제 route 응답 → 결과뷰 「선택 항목 PDF」가 넘긴 값이다(세율은 fallback).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { renderToBuffer } from "@react-pdf/renderer";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));
const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<object>()),
  downloadSelectedPdf: downloadMock,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE } from "@/lib/tax-engine/transfer-buyer-paid-tax-display";
import { SURCHARGE_RELIEF_RATE_SPLIT_NOTICE } from "@/lib/tax-engine/transfer-surcharge-relief";
import { NBL_BUILDING_SITE_EXCESS_UNJUDGED_NOTICE } from "@/lib/tax-engine/nbl-confirm-notices";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세와 지방의 세율이 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = await res.json();
  expect(res.status, JSON.stringify(json).slice(0, 900)).toBe(200);
  return (json as J).data;
}

const GANGNAM = "1168010600";
const houseRow = (id: string, o: J = {}) => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2016-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM, ...o });
const HOUSE = { assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-07-01", fixedAcquisitionPrice: "700000000", actualSalePrice: "1500000000", addressJibun: "서울특별시 강남구 역삼동 11", regionCode: GANGNAM, residenceInputMode: "direct", residencePeriodMonthsAsset: "0" };
const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2003-04-01", fixedAcquisitionPrice: "300000000", actualSalePrice: "1100000000", acquisitionArea: "200", transferArea: "200", addressJibun: "제주시 9-9", regionCode: "5011010100" };
const EXPROPRIATION = { type: "public_expropriation", expropriationCash: "1100000000", expropriationBond: "0", expropriationBondHoldingYears: "none", expropriationApprovalDate: "2020-01-01" };
const GB = {
  assetKind: "general_building", addressJibun: "서울 강남구 테스트동 1-1", acquisitionCause: "purchase", acquisitionDate: "2005-03-01", landAcquisitionDate: "1999-05-24",
  hasSeperateLandAcquisitionDate: true, gbBuildingAcquisitionCause: "purchase", gbLandArea: "1000", gbBuildingArea: "180.96", gbBuildingFootprintArea: "90.48", gbZoneType: "commercial",
  gbTransferLandPricePerSqm: "1083000", gbTransferBuildingValue: "20629440", gbAcqLandPricePerSqm: "150000", gbAcqBuildingValue: "28144700",
  landAcqMode: "actual", buildingAcqMode: "actual", landAcquisitionPrice: "300000000", buildingAcquisitionPrice: "400000000", actualSalePrice: "2000000000",
  ownershipNumerator: "100", ownershipDenominator: "100",
};
const threeHouses = { householdHousingCount: "3", isRegulatedArea: true, houses: [houseRow("h1"), houseRow("h2", { acquisitionDate: "2018-09-01" })] };
const twoHouses = { householdHousingCount: "2", isRegulatedArea: true, houses: [houseRow("h1")] };

function form(assets: J[], over: J = {}): J {
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-06-01", bundledSaleMode: "actual", isOneHousehold: true, householdNoPresaleRightsConfirmed: true,
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)), ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  };
}

async function renderSingle(f: J) {
  const d = await post(SINGLE, buildTransferTaxRequestBody(f));
  if (d.mode === "single") return render(<TransferTaxResultView result={d.result} onReset={vi.fn()} onBack={vi.fn()} formData={f} />).container;
  expect(d.mode).toBe("bundled");
  return render(<BundledAllocationCard aggregated={d.aggregated} apportionment={d.apportionment} formData={f} />).container;
}

async function renderMulti(forms: J[]) {
  const properties = forms.map((f, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}`, form: f }));
  const d = await post(MULTI, {
    taxYear: Number(forms[0].transferDate.slice(0, 4)), annualBasicDeductionUsed: 0,
    properties: properties.map((p) => ({ ...(buildPropertyPayload(p.form) as J), propertyId: p.propertyId, propertyLabel: p.propertyLabel })),
  });
  return render(<MultiTransferTaxResultView result={d} properties={properties as J} taxYear={2027} />).container;
}

/** react-pdf 트리의 글자를 모은다(`amendment-2027-result-notices.anchor.test.tsx`와 같은 방식) */
function pdfTexts(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    for (const c of node) pdfTexts(c, out);
    return out;
  }
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return pdfTexts((el.type as (p: unknown) => unknown)(el.props), out);
  return pdfTexts(el.props?.children, out);
}

/** 화면에서 「전체 선택 → 선택 항목 PDF」를 누르고, 화면이 넘긴 값을 돌려준다 */
function pdfArgsFromView(selectedSectionIds?: string[]): J {
  fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  const [args, sections] = downloadMock.mock.calls.at(-1) as [J, string[]];
  return { ...args, createdAt: "2026-12-26", selectedSectionIds: selectedSectionIds ?? sections };
}
const pdfText = (args: J) => pdfTexts(ResultPdfDocument(args)).join("\n");

const TITLE = "확인이 필요한 사항";
const count = (text: string, part: string) => text.split(part).length - 1;
/** 화면 「확인이 필요한 사항」 카드의 문장 */
const screenLines = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("p"))
    .filter((p) => p.textContent === TITLE)
    .flatMap((p) => Array.from(p.parentElement!.querySelectorAll("li")).map((li) => li.textContent ?? ""));

/** 화면 카드의 문장이 PDF에 한 번씩, 제목도 한 번 */
function expectParity(container: HTMLElement, args: J = pdfArgsFromView()): string[] {
  const lines = screenLines(container);
  const text = pdfText(args);
  expect(lines.length).toBeGreaterThan(0);
  expect(new Set(lines).size).toBe(lines.length);
  expect(lines.filter((l) => count(text, l) !== 1).map((l) => `${count(text, l)}회 ${l.slice(0, 60)}`)).toEqual([]);
  expect(count(text, TITLE)).toBe(1);
  return lines;
}

const buyerPaid2028 = () =>
  form([{ ...HOUSE, buyerPaysTransferTax: true, buyerPaidTaxScope: "income_only", surchargeReliefHouse: "unknown", noResidenceDeclared: true }], { ...twoHouses, transferDate: "2028-04-10" });

describe("단건", () => {
  it("매수자 부담 + 완화 모름(2028) — 병기 세액의 양도가액 안내가 PDF에 실린다", async () => {
    const c = await renderSingle(buyerPaid2028());
    const lines = expectParity(c);
    expect(lines).toContain(BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE);
  });

  it("「계산 내역」을 고르지 않아도 전부 실린다", async () => {
    const c = await renderSingle(buyerPaid2028());
    const lines = expectParity(c, pdfArgsFromView(["building-std-report"]));
    expect(lines).toContain(BUYER_PAID_TAX_RELIEF_REFERENCE_NOTE);
  });

  it("PDF가 실제로 렌더된다", async () => {
    await renderSingle(buyerPaid2028());
    const buf = await renderToBuffer(<ResultPdfDocument {...pdfArgsFromView()} />);
    expect(buf.length).toBeGreaterThan(1000);
  });

  it("고지가 없으면 PDF에 빈 절이 없다", async () => {
    const c = await renderSingle(form([HOUSE], { transferDate: "2025-06-01", householdHousingCount: "0", isOneHousehold: false }));
    expect(screenLines(c)).toEqual([]);
    expect(pdfText(pdfArgsFromView())).not.toContain(TITLE);
  });
});

describe("다건", () => {
  const house = (o: J, over: J = {}) => form([{ ...HOUSE, ...o }], { ...threeHouses, ...over });
  const second = { addressJibun: "서울특별시 강남구 역삼동 12", fixedAcquisitionPrice: "900000000" };

  it("일부만 완화 대상 — 가산율별로 따로 계산", async () => {
    const c = await renderMulti([
      house({ surchargeReliefHouse: "no" }, { transferDate: "2027-02-10" }),
      house({ ...second, surchargeReliefHouse: "yes" }, { transferDate: "2027-09-10" }),
    ]);
    expect(expectParity(c)).toContain(SURCHARGE_RELIEF_RATE_SPLIT_NOTICE);
  });

  it("2027년 신고 여부 답이 자산마다 다름", async () => {
    const c = await renderMulti([
      house({ surchargeReliefHouse: "yes" }, { transferDate: "2026-06-10", filedFrom2027: "no" }),
      house({ ...second, surchargeReliefHouse: "yes" }, { transferDate: "2026-11-10", filedFrom2027: "yes" }),
    ]);
    expect(expectParity(c).some((l) => l.includes("답이 자산마다 다릅니다"))).toBe(true);
  });

  it("지방소득세 세율이 갈리면서 감면이 있음", async () => {
    const c = await renderMulti([
      house({ surchargeReliefHouse: "yes" }, { transferDate: "2027-02-10" }),
      form([{ ...LAND, reductions: [EXPROPRIATION] }], { ...threeHouses, transferDate: "2027-09-10" }),
    ]);
    expect(expectParity(c).some((l) => l.includes("감면세액의 10%를 뺀 것으로"))).toBe(true);
  });
});

describe("함께 양도 · 일반건물", () => {
  it("함께 양도(주택 + 수용 토지) — 자산 라벨이 붙은 고지", async () => {
    const c = await renderSingle(form([HOUSE, { ...LAND, reductions: [EXPROPRIATION] }], { householdHousingCount: "1" }));
    expectParity(c);
  });

  it("일반건물 배율 초과분 — 화면이 상세에서 모으는 고지까지", async () => {
    const c = await renderSingle(form([GB], { transferDate: "2025-06-30", householdHousingCount: "0", isOneHousehold: false }));
    expect(expectParity(c)).toContain(NBL_BUILDING_SITE_EXCESS_UNJUDGED_NOTICE);
  });

  it("다건 PDF — 일반건물 상세에만 있는 고지도 싣는다(화면 다건 카드와 같은 모음)", () => {
    const text = pdfText({
      taxType: "transfer_multi", taxTypeLabel: "양도소득세 (다건)", createdAt: "2026-12-26",
      resultData: { properties: [], lossOffsetTable: [], warnings: [], generalBuildingDetailsByAsset: { a: { nonBusinessRatio: 0.2 }, b: { nonBusinessRatio: 0.3 } } },
    });
    expect(count(text, NBL_BUILDING_SITE_EXCESS_UNJUDGED_NOTICE)).toBe(1);
  });
});

describe("다른 PDF 줄과 겹치지 않는다", () => {
  it("일반건물 증여자 신축 가산세 — 라벨만 다른 같은 문장을 두 번 찍지 않는다", () => {
    const notice = "증여자가 신축·증축한 건물에 소득세법 §114조의2 환산취득가액 가산세를 적용했습니다.";
    const text = pdfText({
      taxType: "transfer", taxTypeLabel: "양도소득세", createdAt: "2026-12-26",
      resultData: { warnings: [notice] },
      inputData: { filingNoteLines: [`[건물(3001)] ${notice}`, "[건물(3001)] 다른 주석"] },
    });
    expect(count(text, notice)).toBe(1);
    expect(text).toContain("※ [건물(3001)] 다른 주석");
  });

  const sale = (o: J) => form([{ ...LAND, actualSalePrice: "500000000", ...o }], { transferDate: "2026-06-01", householdHousingCount: "0", isOneHousehold: false });

  it("가격 조정 「모름」 — 확인 필요 사유가 문서에 한 번만", async () => {
    const c = await renderSingle(sale({ rpSaleCounterparty: "unrelated", rpSaleMarketValue: "100000000", rpSaleJustifiableReason: "unknown" }));
    const lines = expectParity(c);
    const reason = lines.find((l) => l.startsWith("[양도측] "))!.replace("[양도측] ", "");
    const text = pdfText(pdfArgsFromView());
    expect(count(text, reason)).toBe(1);
    // 「계산 상세 주석」에는 거래대가를 그대로 썼다는 사실이 남는다
    expect(text).toContain("양도가액 조정: 양도가액은 거래대가 500,000,000 그대로입니다.");
  });

  it("가격 조정 미적용(법인 처분 모름) — 화면 문장이 한 번씩", async () => {
    const c = await renderSingle(sale({ actualSalePrice: "500000000", rpSaleCounterparty: "related_corp", rpSaleMarketValue: "300000000", rpSaleCorpDisposition: "unknown", rpSaleGiftTaxed: "yes", rpSaleGiftAmount: "100000000" }));
    expectParity(c);
  });
});
