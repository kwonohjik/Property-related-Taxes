/**
 * anchor: 지방소득세 가산세 고지는 **그 결과의 가정 목록**을 그린다 — 엔진이 조건부로 더한 문장(국세 금액의 10%로 본 항목 등)이
 * 단건 · 함께 양도 · 다건 · 겸용 · 수정신고 화면과 PDF에 한 번씩 나온다. 가정 목록이 없는 옛 이력은 정적 목록을 그린다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { cleanup, render } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));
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
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { withIdentityStdInBody } from "../tax-engine/_helpers/mixed-use-identity-std";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세와 지방의 세율이 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));

afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const M = 1_000_000;
const GANGNAM = "1168010600";
const NATIONAL_10 = "입력한 당초 신고세액·기납부세액·미납세액의 지방소득세분은 그 금액의 10%로 보았습니다. 확인 필요.";
const SAME_DAY = "지방소득세를 국세와 같은 날 신고·납부한 것으로 보고 계산했습니다.";
const EXEMPTED = "국세 신고불성실가산세를 정당한 사유로 면제한 선택에 맞춰 지방소득세 과소신고가산세도 부과하지 않았습니다";
const count = (text: string, s: string) => text.split(s).length - 1;

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
/** 조정대상지역 3주택 세대 · 2028-03-10 양도 — 국세 +15%p · 지방 +30%p로 갈린다 */
const form = (over: object, relief: string[] = ["yes"]): TransferFormData =>
  ({
    ...createDefaultTransferFormData(),
    transferDate: "2028-03-10", bundledSaleMode: "actual", householdNoPresaleRightsConfirmed: true, isOneHousehold: true, householdHousingCount: "3", isRegulatedArea: true,
    houses: ["h1", "h2"].map((id) => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2015-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM })),
    contractTotalPrice: String(1200 * M * relief.length), ...(relief.length > 1 ? { assetSplitMode: "companion" } : {}),
    ...over,
    assets: relief.map((surchargeReliefHouse, i) => ({
      ...makeDefaultAsset(i + 1), noResidenceDeclared: true, assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-05-01", fixedAcquisitionPrice: "400000000", actualSalePrice: "1200000000",
      addressJibun: `서울특별시 강남구 역삼동 ${i + 1}`, regionCode: GANGNAM, residenceInputMode: "direct", residencePeriodMonthsAsset: "0", surchargeReliefHouse,
    })),
  }) as unknown as TransferFormData;
/** 과소신고 — 당초 신고세액 2억의 지방소득세분을 모른다 */
const UNDER = { enablePenalty: true, filingType: "under", penaltyReason: "normal", originalFiledTax: "200000000", paymentDeadline: "2028-05-31", actualPaymentDate: "2028-12-15" };
/** 정상신고 · 전액 미납 — 10%로 근사한 항목이 없다 */
const LATE = { ...UNDER, filingType: "correct", originalFiledTax: "0" };

const screenText = (el: ReactElement) => {
  render(el);
  const text = document.body.textContent ?? "";
  cleanup();
  return text;
};
function pdfTree(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) pdfTree(c, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<{ children?: unknown }>;
  return typeof el.type === "function" ? pdfTree((el.type as (p: unknown) => unknown)(el.props), out) : pdfTree(el.props.children, out);
}
const pdfText = (taxType: string, resultData: J) => pdfTree(ResultPdfDocument({ taxType, taxTypeLabel: "양도소득세", createdAt: "2028-12-15", resultData } as J)).join(" ");

const singleResult = async (f: TransferFormData) => (await post(SINGLE, buildTransferTaxRequestBody(f))).result;
const singleView = (result: J, f: TransferFormData) => screenText(<TransferTaxResultView result={result} formData={f} onReset={() => {}} onBack={() => {}} />);
const multiResult = (forms: TransferFormData[], over: object = {}) =>
  post(MULTI, {
    taxYear: 2028, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER",
    properties: forms.map((f, i) => ({ ...(buildPropertyPayload(f, "amendment" in over) as J), propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번` })), ...over,
  });
const multiView = (result: J, forms: TransferFormData[]) =>
  screenText(
    <MultiTransferTaxResultView
      result={result} taxYear={2028}
      properties={forms.map((f, i) => ({ propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번`, form: f, completionPercent: 100 })) as J}
    />,
  );
const mixedResult = async (delayed: object) =>
  (await post(SINGLE, withIdentityStdInBody({
    transferPrice: 5_000 * M, transferDate: "2027-03-01", acquisitionPrice: 300 * M, acquisitionDate: "2009-03-01", expenses: 0,
    useEstimatedAcquisition: false, householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: false, isUnregistered: false,
    isNonBusinessLand: false, isOneHousehold: false, annualBasicDeductionUsed: 0, residencePeriodMonths: 0, noResidenceDeclared: true, propertyType: "mixed-use-house", reductions: [], surchargeReliefHouse: "yes",
    mixedUse: {
      isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
      landAcquisitionDate: "2009-03-01", buildingAcquisitionDate: "2009-03-01",
      transferStandardPrice: { housingPrice: 300 * M, commercialBuildingPrice: 100 * M, landPricePerSqm: 2 * M },
      acquisitionStandardPrice: { housingPrice: 150 * M, commercialBuildingPrice: 50 * M, landPricePerSqm: M },
      residencePeriodYears: 0, zoneType: "general_residential",
    },
    delayedPaymentDetails: { paymentDeadline: "2027-05-31", actualPaymentDate: "2027-12-15", ...delayed },
  }))).result;

describe("국세 금액의 10%로 본 항목이 있으면 화면과 PDF가 밝힌다", () => {
  it("단건", async () => {
    const f = form(UNDER);
    const r = await singleResult(f);
    // 지방 신고 가산세 기준 = (국세 결정세액 418,635,000 − 당초 2억) × 10%
    expect(r.localIncomePenalty.filing.base).toBe(21_863_500);
    for (const text of [singleView(r, f), pdfText("transfer", r)]) expect(count(text, NATIONAL_10)).toBe(1);
  });
  it("함께 양도 — 신고 단위", async () => {
    const f = form(UNDER, ["yes", "yes"]);
    const { aggregated, apportionment } = await post(SINGLE, buildTransferTaxRequestBody(f));
    const text = screenText(<BundledAllocationCard {...({ apportionment, aggregated, formData: f, onReset: () => {}, onBack: () => {} } as J)} />);
    for (const t of [text, pdfText("transfer", aggregateToFilingResult(aggregated))]) expect(count(t, NATIONAL_10)).toBe(1);
  });
  it("다건 — 자산 둘이 같은 문장을 실어도 한 번만 나온다", async () => {
    const forms = [form(UNDER), form({ ...UNDER, transferDate: "2028-06-10" })];
    const r = await multiResult(forms);
    expect(r.properties.map((p: J) => p.localIncomePenalty.assumptions.some((a: string) => a.includes(NATIONAL_10)))).toEqual([true, true]);
    const text = multiView(r, forms);
    expect([count(text, NATIONAL_10), count(text, SAME_DAY)]).toEqual([1, 1]);
    expect(count(pdfText("transfer_multi", r), NATIONAL_10)).toBe(1);
  });
  it("다건 — 한 자산에만 있는 문장도 나온다", async () => {
    const forms = [form(LATE), form({ ...UNDER, transferDate: "2028-06-10" })];
    const r = await multiResult(forms);
    expect(count(multiView(r, forms), NATIONAL_10)).toBe(1);
    expect(count(pdfText("transfer_multi", r), NATIONAL_10)).toBe(1);
  });
  it("겸용", async () => {
    const text = screenText(<MixedUseResultCard {...({ breakdown: await mixedResult({ unpaidTax: 100 * M, unpaidTaxMode: "manual" }) } as J)} />);
    expect(count(text, NATIONAL_10)).toBe(1);
  });
});

describe("수정신고 — 추가 지방소득세 가산세의 조건부 문장", () => {
  const amendment = {
    originalDeterminedTax: 300 * M, originalLocalDeterminedTax: 40 * M, correctionKind: "amend", applyUnderReportingPenalty: true, underReportingReason: "normal",
    underReductionMode: "exempt", statutoryFilingDeadline: "2029-05-31", amendedFilingDate: "2029-12-20", applyLatePaymentPenalty: true, amendedPaymentDate: "2029-12-20",
  };
  it("단건 · 다건 화면과 PDF", async () => {
    const f = form({});
    const one = (await post(SINGLE, { ...(buildTransferTaxRequestBody(f) as J), amendment })).result;
    for (const text of [singleView(one, f), pdfText("transfer", one)]) expect(count(text, EXEMPTED)).toBe(1);
    const many = await multiResult([f], { amendment });
    for (const text of [multiView(many, [f]), pdfText("transfer_multi", many)]) expect(count(text, EXEMPTED)).toBe(1);
  });
});

describe("바뀌지 않는 것", () => {
  it("10%로 본 항목이 없으면 그 문장이 없고, 공통 가정은 화면에만 나온다", async () => {
    const f = form(LATE);
    const r = await singleResult(f);
    const [screenOut, pdf] = [singleView(r, f), pdfText("transfer", r)];
    expect([count(screenOut, NATIONAL_10), count(pdf, NATIONAL_10)]).toEqual([0, 0]);
    expect([count(screenOut, SAME_DAY), count(pdf, SAME_DAY)]).toEqual([1, 0]);
  });
  it("일부를 냈어도 지방 납부기한 전에 나머지를 내 지방 납부지연가산세가 0원이면 그 문장이 없다", async () => {
    // 국세 기한 2028-05-31 · 지방 기한 2028-07-31
    const paidOn = (actualPaymentDate: string) => form({ ...LATE, unpaidTax: "100000000", unpaidTaxMode: "manual", actualPaymentDate });
    for (const [date, days, times] of [["2028-07-31", 0, 0], ["2028-08-01", 1, 1]] as const) {
      const f = paidOn(date);
      const r = await singleResult(f);
      expect([r.localIncomePenalty.delayed.days, r.localIncomePenalty.total]).toEqual([days, days * 2_200]); // 1천만원 × 10만분의 22
      expect([count(singleView(r, f), NATIONAL_10), count(pdfText("transfer", r), NATIONAL_10)], date).toEqual([times, times]);
    }
  });
  it("가정 목록이 없는 옛 이력은 공통 가정을 그린다", async () => {
    const f = form(UNDER);
    const r = await singleResult(f);
    const { assumptions: _dropped, ...localIncomePenalty } = r.localIncomePenalty;
    const old = { ...r, localIncomePenalty };
    expect(count(singleView(old, f), SAME_DAY)).toBe(1);
    expect(() => pdfText("transfer", old)).not.toThrow();
  });
});
