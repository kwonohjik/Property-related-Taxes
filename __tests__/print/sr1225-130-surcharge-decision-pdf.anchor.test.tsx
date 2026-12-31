/**
 * SR1225-130 — 결과 PDF 「계산 상세 주석」에 다주택 중과 판정 근거 한 줄(중과 · 한시 유예 · 배제 · 위기 취득 세율 배제).
 *
 * 화면에서 「전체 선택 → 선택 항목 PDF」를 누르고, 그 버튼이 넘긴 값으로 PDF 글자를 만든다(`amendment-2027-result-notices.anchor.test.tsx`와 같은 방식).
 * 단건은 폼 → ④ → route 결과를 쓴다. 다건 · 함께 양도는 자산 라벨을 붙인다. 판정은 하지 않는다 — 결과 값만 옮긴다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/calc/transfer-tax",
}));
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));
const downloadMock = vi.hoisted(() => vi.fn());
vi.mock("@/components/calc/results/transfer/TransferTaxResultViewHelpers", async (orig) => ({
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { surchargeDecisionPdfLines } from "@/lib/pdf/surcharge-decision-pdf-lines";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { otherHouse, regionForm, type Obj } from "../api/_helpers/sr1225-region-form";
import { APT, LAND, receiveOnly, redevForm } from "../calc/_helpers/sr1225-redev-route";

afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});

const GANGNAM = "1168010100";
const HEAD = "다주택 중과 판정 — ";
/** PDF 주석 칸은 줄 머리에 「※ 」를 붙인다(`PdfNoteSection`) */
const N = "※ ";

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
function pdfLinesFromView(): string[] {
  fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  expect(downloadMock).toHaveBeenCalledTimes(1);
  const [args, sections] = downloadMock.mock.calls[0] as [PdfArgs, string[]];
  return pdfTexts(
    ResultPdfDocument({
      taxType: args.taxType, taxTypeLabel: args.taxTypeLabel, createdAt: "2026-12-26",
      resultData: args.resultData, inputData: args.inputData, selectedSectionIds: sections,
    }),
  ).filter((t) => t.includes(HEAD));
}

async function route(f: TransferFormData): Promise<TransferTaxResult> {
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f)));
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  return json.data.result as TransferTaxResult;
}
const gangnam = (o: Obj = {}): Obj => ({ regionCode: GANGNAM, addressJibun: "서울특별시 강남구 신사동 1", acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000", ...o });
async function singlePdf(f: TransferFormData) {
  const r = await route(f);
  render(<TransferTaxResultView result={r} formData={f} onReset={vi.fn()} onBack={vi.fn()} />);
  return { r, lines: pdfLinesFromView() };
}

describe("SR1225-130 단건 — 「선택 항목 PDF」의 계산 상세 주석", () => {
  it("SR130-1 강남 3주택 중과(2026-09-18) — 3주택 이상 중과(기본세율+30%p) · 장기보유특별공제 배제", async () => {
    const { r, lines } = await singlePdf(regionForm({ asset: gangnam(), houses: [otherHouse("h2"), otherHouse("h3")], transferDate: "2026-09-18" }));
    expect(r.totalTax).toBe(354_541_000);
    expect(lines).toEqual([`${N}${HEAD}3주택 이상 중과(기본세율+30%p) · 장기보유특별공제 배제`]);
  });
  it.each([
    ["2026-02-26", "한시 유예(소득세법 시행령 §167의3①12의2)"],
    ["2026-02-27", "한시 유예(소득세법 시행령 §167의3①12의2 가목)"],
  ])("SR130-2 3주택 한시 유예 %s — 가목은 2026-02-27 이후 양도에만", async (td, tail) => {
    const { r, lines } = await singlePdf(regionForm({ asset: gangnam(), houses: [otherHouse("h2"), otherHouse("h3")], transferDate: td }));
    expect(r.isSurchargeSuspended).toBe(true);
    expect(lines).toEqual([`${N}${HEAD}3주택 이상 중과 — ${tail}`]);
  });
  it("SR130-3 2주택 · 양도 주택 기준시가 9천만원 — 배제: 사유 라벨 — 엔진 detail", async () => {
    const { r, lines } = await singlePdf(regionForm({ asset: gangnam({ standardPriceAtTransfer: "90000000" }), houses: [otherHouse("h2")], transferDate: "2026-09-18" }));
    const x = r.multiHouseSurchargeEvaluation!.exclusionReasons;
    expect(x.map((e) => e.type)).toEqual(["low_price_two_house"]);
    expect(lines).toEqual([`${N}${HEAD}배제: 2주택 기준시가 1억 이하 소형 — ${x[0].detail}`]);
  });
  it("SR130-4 2010년 취득 3주택(위기 취득) — 세율 가산 없음 · 장기보유특별공제 배제", async () => {
    const { r, lines } = await singlePdf(regionForm({ asset: gangnam({ acquisitionDate: "2010-06-01" }), houses: [otherHouse("h2"), otherHouse("h3")], transferDate: "2026-09-18" }));
    expect(r.multiHouseSurchargeEvaluation?.rateSurchargeStatutoryExcluded).toBe(true);
    expect(lines).toEqual([
      `${N}${HEAD}세율 가산 없음(소득세법 부칙(2008.12.26.) 제14조①(2010.12.27. 개정) · 기획재정부 재산세제과-1422 (2023.12.26.)) · 장기보유특별공제 배제`,
    ]);
  });
  it("SR130-5 전액 비과세 · 판정 없음 → 싣지 않는다", async () => {
    const r = await route(regionForm({ asset: gangnam(), houses: [otherHouse("h2"), otherHouse("h3")], transferDate: "2026-09-18" }));
    expect(surchargeDecisionPdfLines({ ...r, isExempt: true }, "2026-09-18")).toEqual([]);
    expect(surchargeDecisionPdfLines({ ...r, multiHouseSurchargeEvaluation: undefined }, "2026-09-18")).toEqual([]);
  });
});

/**
 * 검증 지적 B3-V1 — 권리를 양도하면 이 자산에 걸 중과도 유예도 없다(SR1225-37). 원본 echo(`multiHouseSurchargeEvaluation`)는 다건 재계산용으로 남으므로
 * 줄은 엔진의 `surchargeJudgmentShown`(화면 판정 카드와 같은 술어)으로 거른다.
 * 고치기 전 관측: 원조합원 입주권 · 분양권 2026-03-04 「… — 3주택 이상 중과 — 한시 유예(…12의2 가목)」 · 2026-07-04 「… — 3주택 이상 중과」,
 * 토지만 출자한 원조합원의 청산금 단독신고도 같은 두 줄.
 */
describe("SR1225-130 권리 양도 · 토지 출자 청산금 단독신고 — 줄을 싣지 않는다", () => {
  const MEMBER_RIGHT: Obj = { ...APT, assetKind: "right_to_move_in", redevSubject: "right" };
  const PRESALE: Obj = { assetKind: "presale_right", acquisitionDate: "2022-01-01" };
  it.each([
    ["원조합원 입주권", "2026-03-04", MEMBER_RIGHT, 332_610_000],
    ["원조합원 입주권", "2026-07-04", MEMBER_RIGHT, 332_610_000],
    ["분양권", "2026-03-04", PRESALE, 658_500_000],
    ["분양권", "2026-07-04", PRESALE, 658_500_000],
    ["토지 출자 청산금 단독신고", "2026-03-04", { ...LAND, ...receiveOnly("2026-03-04") }, 12_306_666],
    ["토지 출자 청산금 단독신고", "2026-07-04", { ...LAND, ...receiveOnly("2026-07-04") }, 12_306_666],
  ] as [string, string, Obj, number][])("SR130-7 %s · 양도 %s — 세액 그대로 · 줄 없음", async (_n, td, asset, tax) => {
    const { r, lines } = await singlePdf(redevForm(td, asset, 2) as TransferFormData);
    expect(r.calculatedTax).toBe(tax);
    // 다건 재계산이 읽는 판정은 그대로 남는다
    expect(r.multiHouseSurchargeEvaluation?.surchargeType).toBe("multi_house_3plus");
    expect(r.surchargeJudgmentShown).toBeUndefined();
    expect(lines).toEqual([]);
  }, 30_000);
  it.each([
    ["2026-03-04", `${HEAD}3주택 이상 중과 — 한시 유예(소득세법 시행령 §167의3①12의2 가목)`, 259_950_000],
    ["2026-07-04", `${HEAD}3주택 이상 중과(기본세율+30%p) · 장기보유특별공제 배제`, 682_260_000],
  ])("SR130-7 (대조) 재개발 완공 주택 · 양도 %s — 표시용 상세가 없어도 줄을 싣는다", async (td, line, tax) => {
    const { r, lines } = await singlePdf(redevForm(td, { ...APT, redevCompletionDate: "2020-06-01" }, 2) as TransferFormData);
    expect(r.calculatedTax).toBe(tax);
    expect(r.multiHouseSurchargeDetail).toBeUndefined();
    expect(lines).toEqual([`${N}${line}`]);
  }, 30_000);
});

describe("SR1225-130 다건 · 함께 양도 — 자산 라벨이 붙은 줄", () => {
  const TD = new Date("2026-09-18");
  const rates = loadFallbackTransferRates(TD);
  const house = (id: string, price: number) => ({
    id, acquisitionDate: new Date("2014-01-01"), officialPrice: price, region: "capital", regionCode: GANGNAM,
    isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false,
  });
  const sellingInput = (sellingHouseId: string) =>
    baseTransferInput({
      transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, transferDate: TD, acquisitionDate: new Date("2014-01-01"),
      residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 3, isRegulatedArea: true,
      houses: [house("selling", 500_000_000), house("h2", 500_000_000), house("h3", 500_000_000)], sellingHouseId,
    } as never);
  const aggregate = () =>
    calculateTransferTaxAggregate(
      {
        taxYear: 2026, annualBasicDeductionUsed: 0,
        properties: [{ ...sellingInput("selling"), propertyId: "primary", propertyLabel: "자산 1" }],
      } as unknown as AggregateTransferInput,
      rates,
    );
  const LINE = `${N}[자산 1] ${HEAD}3주택 이상 중과(기본세율+30%p) · 장기보유특별공제 배제`;

  it("SR130-6 다건 — MultiTransferTaxResultView", () => {
    const agg = aggregate();
    expect(agg.properties[0].multiHouseSurchargeEvaluation?.surchargeType).toBe("multi_house_3plus");
    const properties = agg.properties.map((p) => ({ propertyId: p.propertyId, propertyLabel: p.propertyLabel })) as unknown as PropertyItem[];
    render(<MultiTransferTaxResultView result={agg} properties={properties} taxYear={2026} />);
    expect(pdfLinesFromView()).toEqual([LINE]);
  });
  it("SR130-6 함께 양도 — BundledAllocationCard", () => {
    const agg = aggregate();
    const apportionment = { apportioned: [], totalStandardAtTransfer: 0, residualAbsorbedBy: null, legalBasis: "소득세법 시행령 §166⑥", warnings: [] };
    const formData = { transferDate: "2026-09-18", assets: [{ assetId: "primary", assetKind: "housing" }] } as unknown as TransferFormData;
    render(<BundledAllocationCard aggregated={agg} apportionment={apportionment as never} formData={formData} />);
    expect(pdfLinesFromView()).toEqual([LINE]);
  });
});

/**
 * 검증 지적 B3-V7 — 연간 합산 · 함께 양도에서 차손 통산으로 과세표준이 줄어 재계산(`assetTaxOf`) 승자가 단기세율이면,
 * 판정 줄도 단건 1패스 가산율(중과세율이 이김)이 아니라 재계산 승자를 따른다(단건에서 단기세율이 이기면 가산율을 빼는 것과 같은 모양).
 * 고치기 전 관측: 「2주택 중과(기본세율+20%p) · 장기보유특별공제 배제」 — 같은 PDF의 자산 문구는 「… 커서 단기세율 적용」.
 */
describe("SR1225-130 연간 합산 · 함께 양도 — 재계산 승자를 따르는 판정 줄", () => {
  const TD = new Date("2026-09-18");
  const rates = loadFallbackTransferRates(TD);
  const house = (id: string, acquisitionDate: string) => ({
    id, acquisitionDate: new Date(acquisitionDate), officialPrice: 500_000_000, region: "capital", regionCode: GANGNAM,
    isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false,
  });
  const selling = baseTransferInput({
    transferPrice: 2_000_000_000, acquisitionPrice: 500_000_000, transferDate: TD, acquisitionDate: new Date("2025-06-01"),
    residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: true,
    houses: [house("selling", "2025-06-01"), house("h2", "2014-01-01")], sellingHouseId: "selling",
  } as never);
  const lossLand = baseTransferInput({
    propertyType: "land", transferPrice: 100_000_000, acquisitionPrice: 1_500_000_000, transferDate: TD, acquisitionDate: new Date("2014-01-01"),
    residencePeriodMonths: 0, householdHousingCount: 2,
  });
  const aggregate = (props: ReturnType<typeof baseTransferInput>[]) =>
    calculateTransferTaxAggregate(
      {
        taxYear: 2026, annualBasicDeductionUsed: 0,
        properties: props.map((p, i) => ({ ...p, propertyId: i === 0 ? "primary" : `p${i + 1}`, propertyLabel: `자산 ${i + 1}` })),
      } as unknown as AggregateTransferInput,
      rates,
    );

  it("SR130-8 강남 2주택 2025-06-01 5억 → 20억 + 토지 차손 −14억 — 「2주택 중과 · 장기보유특별공제 배제」(가산율 없음)", () => {
    const agg = aggregate([selling, lossLand]);
    expect(agg.groupTaxes.filter((g) => g.groupTaxBase > 0).map((g) => [g.group, g.groupTaxBase, g.appliedRate, g.groupCalculatedTax])).toEqual([
      ["short_term", 97_500_000, 0.6, 58_500_000],
    ]);
    const p = agg.properties[0];
    expect(p.shortTermNote).toBe(
      "보유기간 2년 미만 특례세율 적용 — 중과세율(기본세율+20%p)로 계산한 세액보다 커서 단기세율 적용(소득세법 §104 ⑦ 후단)",
    );
    expect(surchargeDecisionPdfLines(p, "2026-09-18")).toEqual([`${HEAD}2주택 중과 · 장기보유특별공제 배제`]);
    const properties = agg.properties.map((x) => ({ propertyId: x.propertyId, propertyLabel: x.propertyLabel })) as unknown as PropertyItem[];
    render(<MultiTransferTaxResultView result={agg} properties={properties} taxYear={2026} />);
    expect(pdfLinesFromView()).toContain(`${N}[자산 1] ${HEAD}2주택 중과 · 장기보유특별공제 배제`);
  });
  it("SR130-8 함께 양도 — BundledAllocationCard도 같은 줄", () => {
    const agg = aggregate([selling, lossLand]);
    const apportionment = { apportioned: [], totalStandardAtTransfer: 0, residualAbsorbedBy: null, legalBasis: "소득세법 시행령 §166⑥", warnings: [] };
    const formData = { transferDate: "2026-09-18", assets: [{ assetId: "primary", assetKind: "housing" }, { assetId: "p2", assetKind: "land" }] } as unknown as TransferFormData;
    render(<BundledAllocationCard aggregated={agg} apportionment={apportionment as never} formData={formData} />);
    expect(pdfLinesFromView()).toContain(`${N}[자산 1] ${HEAD}2주택 중과 · 장기보유특별공제 배제`);
  });
  it("SR130-8 (대조) 차손 자산 없이 — 중과세율이 이겨 가산율을 그대로 적는다", () => {
    const p = aggregate([selling]).properties[0];
    expect(surchargeDecisionPdfLines(p, "2026-09-18")).toEqual([`${HEAD}2주택 중과(기본세율+20%p) · 장기보유특별공제 배제`]);
  });
});
