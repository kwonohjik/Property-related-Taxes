/**
 * 2026.12.22. 공포 개정세법 「개정 미반영」 고지 — 결과 화면·PDF 배선 (계획서 transfer-2027-amendment §6.1 PR-1)
 *
 * 발동 조건·세액 불변은 `amendment-2027-notice.anchor.test.ts`가 본다. 여기서는 엔진이 실은 `lawChangeNotices`가
 * 화면마다 **정확히 한 번** 나오고, 각 화면의 「선택 항목 PDF」가 넘긴 값으로 만든 PDF에도 한 번 나오는지 본다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));

import { preloadTaxRates } from "@/lib/db/tax-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { amendment2027Lines } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { Amendment2027Notice } from "@/lib/tax-engine/data/amendment-2027-notice";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { BurdenedTransferTaxResultCard } from "@/components/calc/results/BurdenedTransferTaxResultCard";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { gift } from "../api/_gift-burdened-pr7-harness";

const D = (s: string) => new Date(s);
const RATES = makeMockRates();
const MARK = "[개정 미반영]";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});
afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});

const count = (text: string, part: string) => text.split(part).length - 1;

/** 고지가 전부 한 번씩, 그 밖의 고지는 없다 */
function expectOnce(text: string, notices: readonly Amendment2027Notice[] | undefined, ids: string[]) {
  expect((notices ?? []).map((n) => n.id)).toEqual(ids);
  for (const line of amendment2027Lines(notices)) expect(count(text, line), line.slice(0, 40)).toBe(1);
  // 완화(§104⑧)는 반영했고 대상 여부만 남아 머리표가 다르다
  expect(count(text, MARK) + (text.match(/\[확인 필요\] [^\[]*?(?:보유기간 등을 고려하여|지정지역에 있는 비사업용 토지)/g) ?? []).length).toBe(ids.length);
}

/** react-pdf 트리의 글자를 모은다(`transfer-filing-form-penalty-g01.test.tsx`와 같은 방식) */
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

interface PdfArgs { taxType: string; taxTypeLabel: string; resultData: Record<string, unknown>; inputData?: Record<string, unknown> }

/** 화면에서 「전체 선택 → 선택 항목 PDF」를 누르고, 화면이 넘긴 값으로 PDF 글자를 만든다 */
function pdfTextFromView(selectedSectionIds?: string[]): string {
  fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  expect(downloadMock).toHaveBeenCalledTimes(1);
  const [args, sections] = downloadMock.mock.calls[0] as [PdfArgs, string[]];
  return pdfTexts(
    ResultPdfDocument({
      taxType: args.taxType, taxTypeLabel: args.taxTypeLabel, createdAt: "2026-12-23",
      resultData: args.resultData, inputData: args.inputData, selectedSectionIds: selectedSectionIds ?? sections,
    }),
  ).join("\n");
}

const house = (transferDate: string) =>
  baseTransferInput({
    transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, transferDate: D(transferDate), acquisitionDate: D("2014-01-01"),
    residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 2, isRegulatedArea: true,
  });
const landInput = (transferDate: string) =>
  baseTransferInput({
    propertyType: "land", isNonBusinessLand: true, transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, transferDate: D(transferDate), acquisitionDate: D("2014-01-01"),
    residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 0, isRegulatedArea: false,
  });
const aggregate = (transferDate: string) =>
  calculateTransferTaxAggregate(
    {
      taxYear: D(transferDate).getUTCFullYear(), annualBasicDeductionUsed: 0,
      properties: [
        { ...house(transferDate), propertyId: "primary", propertyLabel: "자산 1" },
        { ...landInput(transferDate), propertyId: "asset-2", propertyLabel: "자산 2" },
      ],
    } as unknown as AggregateTransferInput,
    RATES,
  );
const SURCHARGE_AND_LAND = ["surcharge_relief", "purchased_rental_apartment", "nbl_designated_area"];

describe("단건 — TransferTaxResultView", () => {
  it("2027년 중과 주택: 화면·PDF에 한 번씩", () => {
    const r = calculateTransferTax(house("2027-06-01"), RATES);
    const { container } = render(<TransferTaxResultView result={r} onReset={vi.fn()} onBack={vi.fn()} />);
    expectOnce(container.textContent ?? "", r.lawChangeNotices, ["surcharge_relief", "purchased_rental_apartment"]);
    expectOnce(pdfTextFromView(), r.lawChangeNotices, ["surcharge_relief", "purchased_rental_apartment"]);
  });
  it("PDF 고지는 「계산 내역」을 고르지 않아도 실린다", () => {
    const r = calculateTransferTax(house("2027-06-01"), RATES);
    render(<TransferTaxResultView result={r} onReset={vi.fn()} onBack={vi.fn()} />);
    expectOnce(pdfTextFromView(["building-std-report"]), r.lawChangeNotices, ["surcharge_relief", "purchased_rental_apartment"]);
  });
  it("2025년 양도: 화면·PDF 모두 없다", () => {
    const r = calculateTransferTax(house("2025-06-01"), RATES);
    const { container } = render(<TransferTaxResultView result={r} onReset={vi.fn()} onBack={vi.fn()} />);
    expect(container.textContent).not.toContain(MARK);
    expect(pdfTextFromView()).not.toContain(MARK);
  });
});

describe("다건 — MultiTransferTaxResultView", () => {
  const view = (transferDate: string) => {
    const agg = aggregate(transferDate);
    const properties = agg.properties.map((p) => ({ propertyId: p.propertyId, propertyLabel: p.propertyLabel })) as unknown as PropertyItem[];
    const { container } = render(<MultiTransferTaxResultView result={agg} properties={properties} taxYear={D(transferDate).getUTCFullYear()} />);
    return { agg, text: container.textContent ?? "" };
  };
  it("2028년: 화면·PDF에 한 번씩", () => {
    const { agg, text } = view("2028-06-01");
    expectOnce(text, agg.lawChangeNotices, SURCHARGE_AND_LAND);
    expectOnce(pdfTextFromView(), agg.lawChangeNotices, SURCHARGE_AND_LAND);
  });
  it("2025년: 화면·PDF 모두 없다", () => {
    expect(view("2025-06-01").text).not.toContain(MARK);
    expect(pdfTextFromView()).not.toContain(MARK);
  });
});

describe("일괄 — BundledAllocationCard", () => {
  const view = (transferDate: string) => {
    const agg = aggregate(transferDate);
    const apportionment = { apportioned: [], totalStandardAtTransfer: 0, residualAbsorbedBy: null, legalBasis: "소득세법 시행령 §166⑥", warnings: [] };
    const formData = { assets: [{ assetId: "primary", assetKind: "housing" }, { assetId: "asset-2", assetKind: "land" }] } as unknown as TransferFormData;
    const { container } = render(<BundledAllocationCard aggregated={agg} apportionment={apportionment as never} formData={formData} />);
    return { agg, text: container.textContent ?? "" };
  };
  it("2028년: 화면·PDF에 한 번씩 — 단건 형태로 바꾸는 어댑터가 고지를 버리지 않는다", () => {
    const { agg, text } = view("2028-06-01");
    expectOnce(text, agg.lawChangeNotices, SURCHARGE_AND_LAND);
    expectOnce(pdfTextFromView(), agg.lawChangeNotices, SURCHARGE_AND_LAND);
  });
  it("2025년: 화면·PDF 모두 없다", () => {
    expect(view("2025-06-01").text).not.toContain(MARK);
    expect(pdfTextFromView()).not.toContain(MARK);
  });
});

describe("겸용 — MixedUseResultCard", () => {
  const ACQ = D("2010-03-15");
  const asset = {
    isMixedUseHouse: true, commercialBuildingBaseArea: 99_999, residentialFloorArea: 100, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 200,
    landAcquisitionDate: ACQ, buildingAcquisitionDate: ACQ,
    transferStandardPrice: { housingPrice: 600e6, commercialBuildingPrice: 100e6, landPricePerSqm: 5_000_000, housingBuildingPrice: 100e6 },
    acquisitionStandardPrice: { housingPrice: 300e6, commercialBuildingPrice: 50e6, landPricePerSqm: 2_500_000, housingBuildingPrice: 50e6 },
    residencePeriodYears: 0, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: false, acquisitionCause: "purchase",
  } as unknown as MixedUseAssetInput;
  const calc = (transferDate: string) => calcMixedUseTransferTax(1_500_000_000, D(transferDate), asset, RATES as never);
  it("2028년: 화면에 한 번", () => {
    const b = calc("2028-06-01");
    const { container } = render(<MixedUseResultCard breakdown={b} />);
    expectOnce(container.textContent ?? "", b.lawChangeNotices, ["business_succession", "long_residence_deduction"]);
  });
  it("2025년: 없다", () => {
    expect(render(<MixedUseResultCard breakdown={calc("2025-06-01")} />).container.textContent).not.toContain(MARK);
  });
  it("겸용 결과에는 PDF 버튼이 없다 — 「선택 항목 인쇄」만 있어 화면 카드가 출력물에 나온다", () => {
    render(<MixedUseResultCard breakdown={calc("2028-06-01")} />);
    expect(screen.queryByRole("button", { name: /선택 항목 PDF/ })).toBeNull();
    expect(screen.getByTestId("print-selected-button")).toBeTruthy();
  });
});

describe("부담부증여", () => {
  const burdened = (giftDate: string) =>
    gift(giftDate, { acquisitionDate: D("2015-01-01"), householdHousingCount: 2, isOneHousehold: false }) as Promise<unknown> as Promise<TransferTaxResult>;

  it("증여세 마법사의 양도세 카드 — 2028년 한 번, 2025년 없음", async () => {
    const r = await burdened("2028-06-01");
    const { container } = render(<BurdenedTransferTaxResultCard transferTaxResults={[r]} />);
    expectOnce(container.textContent ?? "", r.lawChangeNotices, ["long_residence_deduction"]);
    cleanup();
    const old = await burdened("2025-06-01");
    expect(render(<BurdenedTransferTaxResultCard transferTaxResults={[old]} />).container.textContent).not.toContain(MARK);
  });
  it("양도세 단건 화면 — §159 명세 카드가 뜨는 결과도 화면·PDF에 정확히 한 번", async () => {
    const r = await burdened("2028-06-01");
    expect(r.transferBurdenedGiftBreakdown).toBeDefined();
    const { container } = render(<TransferTaxResultView result={r} onReset={vi.fn()} onBack={vi.fn()} />);
    expectOnce(container.textContent ?? "", r.lawChangeNotices, ["long_residence_deduction"]);
    expectOnce(pdfTextFromView(), r.lawChangeNotices, ["long_residence_deduction"]);
  });
});
