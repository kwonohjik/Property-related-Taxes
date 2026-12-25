// @vitest-environment jsdom
/**
 * anchor(배선): 「양도일 현재 비거주자: 예」 — 세액은 거주자 기준 그대로 두고 그 사실을 알린다(「소득세법」 §121② 단서 · 시행령 §180의2①). 폼 → ④ → route → 엔진 → 화면 · PDF.
 *
 * 비거주자는 장기보유특별공제 표2를 적용받지 못하고, 해외이주 등으로 출국해 출국일부터 2년 안에 양도하는 경우가 아니면 1세대1주택 비과세도 적용받지 못한다.
 * 계산기는 두 규정을 배제하지 않으므로 결과 · PDF · 질문 카드가 같은 문장으로 알린다. 결과마다 한 번씩만 나온다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => "/calc/transfer-tax" }));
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
  ...(await orig<typeof import("@/components/calc/results/transfer/TransferTaxResultViewHelpers")>()),
  downloadSelectedPdf: downloadMock,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { BundledAllocationCard } from "@/components/calc/results/BundledAllocationCard";
import { MultiTransferTaxResultView } from "@/components/calc/results/MultiTransferTaxResultView";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { amendment2027FormNotices } from "@/lib/calc/amendment-2027-form-notices";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { SIMULATION_NON_RESIDENT_TEXT } from "@/lib/calc/surcharge-simulation-input";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { NON_RESIDENT_EXCLUSION_TEXT, NON_RESIDENT_RESIDENT_BASIS_TEXT } from "@/lib/tax-engine/data/non-resident-exclusion-era";
import { amendment2027Notices } from "@/lib/tax-engine/data/amendment-2027-notice";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { withIdentityHousingBuildingStdOnForm } from "../tax-engine/_helpers/mixed-use-identity-std-form";

afterEach(() => {
  cleanup();
  downloadMock.mockReset();
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const YES = { relatedBuyer: "no", nonResident: "yes" };
const NO = { relatedBuyer: "no", nonResident: "no" };

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const HOUSE = { assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2012-03-10", fixedAcquisitionPrice: "900000000", actualSalePrice: "2500000000", addressJibun: "제주시 1-1", regionCode: "5011010100", residenceInputMode: "direct", residencePeriodMonthsAsset: "144" };
const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "100000000", actualSalePrice: "200000000", acquisitionArea: "100", transferArea: "100", addressJibun: "제주시 9-9", regionCode: "5011010100" };
const REDEV = {
  assetKind: "redevelopment_apt", redevSubject: "apt", acquisitionDate: "2008-04-20", fixedAcquisitionPrice: "500000000", redevActualAcquisitionPrice: "500000000", actualSalePrice: "1900000000", redevApprovalDate: "2016-05-10",
  redevApprovalLawBasis: "urban_renovation_art_74", redevOriginalAssetType: "housing", redevRightsValue: "800000000", redevSettlementDirection: "pay", redevSettlementAmount: "150000000", redevIsSuccessorMember: "no", redevCompletionDate: "2020-08-01",
  redevPriorHouseResidenceMonths: "80", redevNewHouseResidenceMonths: "50",
};
const MIXED = {
  isMixedUseHouse: true, acquisitionDate: "2012-06-01", fixedAcquisitionPrice: "800000000", residencePeriodMonthsAsset: "150", residentialFloorArea: "70", nonResidentialFloorArea: "30", buildingFootprintArea: "50",
  mixedUseTotalLandArea: "100", mixedZoneType: "general_residential", mixedIsMetropolitanArea: true, mixedTransferHousingPrice: "300000000", mixedTransferCommercialBuildingPrice: "100000000", mixedTransferLandPricePerSqm: "2000000",
  mixedAcqHousingPrice: "150000000", mixedAcqCommercialBuildingPrice: "50000000", mixedAcqLandPricePerSqm: "1000000", actualSalePrice: "2600000000",
};
function form(assets: J[], over: J = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-09-15", contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)), isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...a })),
  } as unknown as TransferFormData;
}
const house = (longResidenceFacts: J, o: J = {}) => ({ ...HOUSE, ...o, longResidenceFacts });
const single = (f: TransferFormData) => {
  expect([0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f).map((i) => `${s}:${i.message}`))).toEqual([]);
  return post(SINGLE, buildTransferTaxRequestBody(f));
};
const multiBody = (f: TransferFormData) => ({ taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(f), propertyId: "p1", propertyLabel: "p1" }] });
const resultOf = (d: J) => d.result ?? d.aggregated ?? d;
const noticeOf = (r: J) => (r.lawChangeNotices ?? []).filter((n: J) => n.id === "non_resident");
const ids = (r: J): string[] => (r.lawChangeNotices ?? []).map((n: J) => n.id);
const count = (text: string, part: string) => text.split(part).length - 1;
const view = (d: J, f: TransferFormData) => {
  const el =
    d.mode === "single" ? <TransferTaxResultView result={d.result} onReset={vi.fn()} onBack={vi.fn()} formData={f} />
    : d.mode === "mixed-use" ? <MixedUseResultCard breakdown={d.result} formData={f} />
    : <BundledAllocationCard aggregated={d.aggregated} apportionment={d.apportionment} formData={f} transferBurdenedGiftBreakdown={d.transferBurdenedGiftBreakdown} />;
  return render(el).container.textContent ?? "";
};

/** react-pdf 트리의 글자(`amendment-2027-result-notices.anchor.test.tsx`와 같은 방식) */
function pdfTexts(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") return out.push(String(node)), out;
  if (Array.isArray(node)) return node.forEach((c) => pdfTexts(c, out)), out;
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return pdfTexts((el.type as (p: unknown) => unknown)(el.props), out);
  return pdfTexts(el.props?.children, out);
}
function pdfText(): string {
  fireEvent.click(screen.getByRole("button", { name: "전체 선택" }));
  fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
  const [a, sections] = downloadMock.mock.calls.at(-1) as [J, string[]];
  return pdfTexts(ResultPdfDocument({ taxType: a.taxType, taxTypeLabel: a.taxTypeLabel, createdAt: "2026-12-25", resultData: a.resultData, inputData: a.inputData, selectedSectionIds: sections })).join("\n");
}

describe("문장", () => {
  it("표2 · 비과세 · 예외 · 거주자 기준 · 확인 필요를 모두 적고, 세부담 비교 안내와 한 문장을 나눠 쓴다", () => {
    for (const part of ["장기보유특별공제 표2(1세대1주택)를 적용받지 못합니다", "해외이주나 1년 이상 국외거주", "출국일부터 2년 안에 양도하는 경우", "1세대1주택 비과세도 적용받지 못합니다", "소득세법 §121 ②", "소득세법 시행령 §180의2"])
      expect(NON_RESIDENT_EXCLUSION_TEXT).toContain(part);
    expect(NON_RESIDENT_RESIDENT_BASIS_TEXT.startsWith(NON_RESIDENT_EXCLUSION_TEXT)).toBe(true);
    expect(NON_RESIDENT_RESIDENT_BASIS_TEXT.slice(NON_RESIDENT_EXCLUSION_TEXT.length)).toBe("이 세액은 거주자 기준으로 계산한 금액이므로 비거주자 세액은 따로 확인이 필요합니다.");
    // 세부담 비교 안내 문구는 그대로다
    expect(SIMULATION_NON_RESIDENT_TEXT).toBe(
      "양도일 현재 비거주자는 장기보유특별공제 표2(1세대1주택)를 적용받지 못합니다(소득세법 §121 ② 단서). " +
        "해외이주나 1년 이상 국외거주(취학·근무)로 세대전원이 출국해 출국일 현재 1주택을 출국일부터 2년 안에 양도하는 경우(소득세법 시행령 §180의2)에 해당하지 않으면 1세대1주택 비과세도 적용받지 못합니다. " +
        "이 화면은 거주자 기준으로 계산하므로 세액을 비교하지 않습니다 — 양도세 계산기도 비거주자 기준으로는 계산하지 않으니 세액은 따로 확인하세요.",
    );
  });
});

describe("결과 — 세액은 그대로, 고지 한 번(화면 · PDF)", () => {
  it.each([
    ["단건 주택", [house(YES)], [house(NO)], 42_342_000],
    ["재개발 신축주택", [{ ...HOUSE, ...REDEV, longResidenceFacts: YES }], [{ ...HOUSE, ...REDEV, longResidenceFacts: NO }], 20_563_947],
    ["함께 양도(주택 + 토지)", [house(YES), LAND], [house(NO), LAND], 71_222_000],
    ["함께 양도(토지 + 주택)", [LAND, house(YES)], [LAND, house(NO)], 71_222_000],
  ] as [string, J[], J[], number][])("%s", async (_n, yes, no, tax) => {
    const f = form(yes);
    const d = await single(f);
    const r = resultOf(d);
    expect(r.determinedTax).toBe(tax);
    expect(noticeOf(r)).toEqual([{ id: "non_resident", tag: "확인 필요", label: "양도일 현재 비거주자", text: NON_RESIDENT_RESIDENT_BASIS_TEXT, legalBasis: "소득세법 §121 ②" }]);
    expect(count(view(d, f), NON_RESIDENT_RESIDENT_BASIS_TEXT)).toBe(1);
    expect(count(pdfText(), NON_RESIDENT_RESIDENT_BASIS_TEXT)).toBe(1);
    // 거주자이거나 답하지 않으면 없다
    for (const facts of [no, no.map((a) => ({ ...a, longResidenceFacts: undefined }))]) expect(noticeOf(resultOf(await single(form(facts))))).toEqual([]);
  }, 60_000);
  // 겸용 결과 카드에는 PDF 내보내기가 없다 — 화면(인쇄)만 본다
  it("겸용주택 — 주택분이 과세되면 175,903,646, 주택분이 비과세여도 고지한다", async () => {
    const mixed = (price: string, facts: J) => withIdentityHousingBuildingStdOnForm(form([{ ...HOUSE, ...MIXED, actualSalePrice: price, longResidenceFacts: facts }]));
    for (const price of ["2600000000", "1300000000"]) {
      const f = mixed(price, YES);
      const d = await single(f);
      if (price === "2600000000") expect(d.result.total.transferTax).toBe(175_903_646);
      else expect(d.result.housingPart.proratedTaxableGain).toBe(0);
      expect(noticeOf(d.result)).toHaveLength(1);
      expect(count(view(d, f), NON_RESIDENT_RESIDENT_BASIS_TEXT)).toBe(1);
      cleanup();
      expect(noticeOf((await single(mixed(price, NO))).result)).toEqual([]);
    }
    // 토지와 함께 양도하면 겸용 카드가 여럿으로 펼쳐진다
    const f = withIdentityHousingBuildingStdOnForm(form([{ ...HOUSE, ...MIXED, longResidenceFacts: YES }, LAND]));
    const d = await single(f);
    expect(noticeOf(d.aggregated)).toHaveLength(1);
    expect(count(view(d, f), NON_RESIDENT_RESIDENT_BASIS_TEXT)).toBe(1);
  }, 60_000);
  it("다건 · 지분 분할 — 42,342,000, 고지 한 번", async () => {
    const f = form([house(YES)]);
    const m = await post(MULTI, multiBody(f));
    expect([m.determinedTax, noticeOf(m).length]).toEqual([42_342_000, 1]);
    const { container } = render(<MultiTransferTaxResultView result={m} properties={[{ propertyId: "p1", propertyLabel: "p1", completionPercent: 100, form: f }] as never} taxYear={2027} />);
    expect(count(container.textContent ?? "", NON_RESIDENT_RESIDENT_BASIS_TEXT)).toBe(1);
    expect(count(pdfText(), NON_RESIDENT_RESIDENT_BASIS_TEXT)).toBe(1);
    const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
    const shares = form([house(YES, half), house(undefined, half)], { assetSplitMode: "fractional", contractTotalPrice: "2500000000" });
    expect(noticeOf(resultOf(await single(shares)))).toHaveLength(1);
  });
  it("전액 비과세로 나와도 알린다 — 매수자 부담을 켜 물었지만 합산액이 12억원 이하", async () => {
    const f = form([house(YES, { actualSalePrice: "1100000000", buyerPaysTransferTax: true, buyerPaidTaxScope: "income_only" })]);
    const r = resultOf(await single(f));
    expect([r.isExempt, noticeOf(r).length]).toEqual([true, 1]);
    // 물을 수 없던 답(12억원 이하 · 매수자 부담 없음)은 전송하지 않는다
    expect(noticeOf(resultOf(await single(form([house(YES, { actualSalePrice: "1100000000" })]))))).toEqual([]);
  });
  it("미등기 양도는 비과세 · 표2가 없는 70% 세율이라 싣지 않는다", async () => {
    const r = (await post(SINGLE, { ...(buildTransferTaxRequestBody(form([house(YES)])) as J), isUnregistered: true, longResidenceFacts: YES })).result;
    expect([r.isUnregistered ?? true, noticeOf(r)]).toEqual([true, []]);
  });
  it("판정 메뉴의 비거주자 사실로 계산해도 같은 고지 한 번 — 계산기 route는 종전대로 그 입력을 받지 않는다", async () => {
    const input = baseTransferInput({ transferPrice: 2_500_000_000, acquisitionPrice: 900_000_000, transferDate: new Date("2027-09-15"), acquisitionDate: new Date("2012-03-10"), residencePeriodMonths: 144, isOneHousehold: true, householdHousingCount: 1 });
    for (const facts of [{ transferorNonResidentAtTransfer: true }, { transferorNonResidentAtTransfer: true, longResidenceFacts: YES as J }])
      expect(noticeOf(calculateTransferTax({ ...input, ...facts }, makeMockRates()))).toHaveLength(1);
    // 배제 단서는 2010.1.1. 시행본부터 있다. 토지에는 비과세 · 표2가 없다
    const facts = { assetClass: "housing", isFullyExempt: true, isOneHouse: false, isMultiHouseSurchargeApplied: false, isNonBusinessLand: false, isUnregistered: false, nonResident: true } as const;
    const shown = (o: object) => amendment2027Notices({ ...facts, transferDate: new Date("2010-01-01"), ...o }).map((n) => n.id);
    expect([shown({}), shown({ transferDate: new Date("2009-12-31") }), shown({ assetClass: "land" }), shown({ isUnregistered: true })]).toEqual([["non_resident"], [], [], []]);
    const res = await SINGLE(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(buildTransferTaxRequestBody(form([house(NO)])) as J), transferorNonResidentAtTransfer: true }) }));
    expect(res.status).toBe(400);
  });
});

describe("수도권 밖 이주 감면 고지 — 비거주자는 1세대1주택 규정에서 빠진다", () => {
  const capital = (facts: J, o: J = {}) => form([house(facts, { addressJibun: "수원시 1-1", regionCode: "4111110100", ...o })]);
  it("결과 · 입력 화면이 함께 뺀다", async () => {
    for (const [facts, shown] of [[YES, false], [NO, true], [undefined, true]] as const) {
      const f = capital(facts);
      expect(ids(resultOf(await single(f))).includes("capital_area_relocation"), JSON.stringify(facts)).toBe(shown);
      const { container } = render(<Step4 form={f} onChange={() => {}} />);
      expect(container.querySelector('[data-testid="amendment-2027-capital_area_relocation"]') !== null).toBe(shown);
      cleanup();
    }
  });
  it("질문이 닫힌 뒤 남은 「예」는 전송하지 않는다 — 입력 화면도 결과처럼 고지를 남긴다", async () => {
    // 답한 뒤 거주기간을 70개월로 고치거나 가액을 32억원으로 바꾸면 질문이 닫힌다
    for (const [o, asked] of [[{}, true], [{ residencePeriodMonthsAsset: "70" }, false], [{ actualSalePrice: "3200000000" }, false]] as const) {
      const f = capital(YES, o);
      const { container } = render(<Step4 form={f} onChange={() => {}} />);
      expect(container.querySelector('[data-testid="long-residence-nonResident"]') !== null).toBe(asked);
      const onForm = container.querySelector('[data-testid="amendment-2027-capital_area_relocation"]') !== null;
      cleanup();
      expect([onForm, ids(resultOf(await single(f))).includes("capital_area_relocation")], JSON.stringify(o)).toEqual([!asked, !asked]);
    }
  });
  it("지분 분할 — 첫 카드의 답이 물건 전체의 답이라 둘째 지분의 고지도 뺀다", async () => {
    const half = { ownershipNumerator: "1", ownershipDenominator: "2", addressJibun: "수원시 1-1", regionCode: "4111110100" };
    for (const [facts, shown] of [[YES, false], [NO, true]] as const) {
      const f = form([house(facts, half), house(undefined, half)], { assetSplitMode: "fractional", contractTotalPrice: "2500000000" });
      expect([amendment2027FormNotices(f).some((n) => n.id === "capital_area_relocation"), ids(resultOf(await single(f))).includes("capital_area_relocation")]).toEqual([shown, shown]);
    }
  });
  it("겸용주택도 같다", async () => {
    const f = (facts: J) => withIdentityHousingBuildingStdOnForm(form([{ ...HOUSE, ...MIXED, addressJibun: "수원시 1-1", regionCode: "4111110100", longResidenceFacts: facts }]));
    expect(ids((await single(f(YES))).result)).not.toContain("capital_area_relocation");
    expect(ids((await single(f(NO))).result)).toContain("capital_area_relocation");
  });
});

describe("Step4 질문 카드", () => {
  it("「예」를 골랐을 때만 안내가 뜬다 — 질문은 그대로 남는다", () => {
    for (const [answer, shown] of [["yes", true], ["no", false], ["unknown", false], [undefined, false]] as const) {
      const { container } = render(<Step4 form={form([house({ relatedBuyer: "no", ...(answer ? { nonResident: answer } : {}) })])} onChange={() => {}} />);
      const note = container.querySelector('[data-testid="long-residence-non-resident-note"]');
      expect(note?.textContent ?? null, String(answer)).toBe(shown ? NON_RESIDENT_RESIDENT_BASIS_TEXT : null);
      expect(container.querySelector('[data-testid="long-residence-nonResident"]')).not.toBeNull();
      cleanup();
    }
  });
  it("답을 바꾸면 폼에 저장된다", () => {
    const onChange = vi.fn();
    const { container } = render(<Step4 form={form([house(YES)])} onChange={onChange} />);
    fireEvent.click(within(container.querySelector<HTMLElement>('[data-testid="long-residence-nonResident"]')!).getByLabelText("아니오"));
    expect(onChange.mock.calls.at(-1)![0].assets[0].longResidenceFacts).toEqual(NO);
  });
});
