/**
 * anchor: 수정신고 · 경정청구의 지방소득세 — 중과 가산율 완화(소득세법 §104⑧)는 소득세에만 있어 국세 차액의 10%와 어긋난다
 *
 *  ① 당초 지방소득세를 비웠고 당초 신고가 완화 가산율이었을 수 있으면 10%는 참고값이다 — 금액 · 가산세 · 산출근거 · PDF에 확인 필요를 단다.
 *  ② 국세와 지방의 방향이 갈리면(국세 환급 · 지방 증가, 국세 추가 납부 · 지방 감소) 지방 쪽 방향대로 보인다.
 *
 * 손계산 — 3주택 · 2028-03-10 양도 · 취득가 4억(기본공제 250만원, 완화 +15%p · 원칙 +30%p, 지방은 언제나 +30%p):
 *   12억: 797,500,000 × 57% − 35,940,000 = 418,635,000 / × 72% − 35,940,000 = 538,260,000 · 지방 53,826,000
 *   13억: 897,500,000 × 57% − 35,940,000 = 475,635,000 · 지방(72%) 61,026,000
 *   11억: 697,500,000 × 72% − 35,940,000 = 466,260,000 · 지방 46,626,000
 *    9억: 497,500,000 × 70% − 25,940,000 = 322,310,000 · 지방 32,231,000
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
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { AmendmentResultCard } from "@/components/calc/results/transfer/AmendmentResultCard";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { extractOriginalDeterminedTax, extractOriginalLocalDeterminedTax } from "@/lib/calc/transfer-amendment-entry";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { buildPenaltyAmendmentPayload } from "@/lib/calc/transfer-tax-api-body-blocks";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { computeAmendment } from "@/lib/tax-engine/transfer-tax-amendment";
import type { AmendmentDetail, AmendmentInput } from "@/lib/tax-engine/types/transfer-amendment.types";
import { withIdentityStdInBody } from "../tax-engine/_helpers/mixed-use-identity-std";

// 지방 완화(§103의3⑪)를 끈 전제 — 국세와 지방의 세율이 갈리는 경로의 안전망(helper 머리 주석)
vi.mock("@/lib/tax-engine/data/local-surcharge-rate-history", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withoutLocalRelief(await orig()));
vi.mock("@/lib/tax-engine/transfer-amendment-2027", async (orig) =>
  (await import("@/__tests__/tax-engine/_helpers/national-only-relief")).withWholePeriodAmendmentScope(await orig()));

afterEach(cleanup);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const M = 1_000_000;
const GANGNAM = "1168010600";
const JEJU = "5011010100";
async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<J> {
  const res = await handler(new NextRequest("http://localhost/api", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  const json = (await res.json()) as J;
  expect(res.status, JSON.stringify(json).slice(0, 500)).toBe(200);
  return json.data;
}
const house = (sale: number, relief: string, o: object = {}) => ({
  assetKind: "housing", acquisitionDate: "2014-05-01", fixedAcquisitionPrice: String(400 * M), actualSalePrice: String(sale), residencePeriodMonthsAsset: "0", noResidenceDeclared: true, surchargeReliefHouse: relief, ...o,
});
const land = (sale: number, acq: number) => ({
  assetKind: "land", landNature: "standalone", acquisitionDate: "2014-05-01", fixedAcquisitionPrice: String(acq), actualSalePrice: String(sale),
  acquisitionArea: "100", transferArea: "100", addressJibun: "제주시 9-9", regionCode: JEJU,
});
function form(over: object, assets: J[]): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate: "2028-03-10", bundledSaleMode: "actual", householdNoPresaleRightsConfirmed: true, isOneHousehold: true, householdHousingCount: "3", isRegulatedArea: true,
    houses: ["h1", "h2"].map((id) => ({ ...createHouseEntry(id), acquisitionOrigin: "general", acquisitionDate: "2015-03-01", officialPrice: "900000000", region: "capital", regionCode: GANGNAM })),
    contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice), 0)), ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}),
    ...over,
    assets: assets.map((a, i) => ({
      ...makeDefaultAsset(i + 1), noResidenceDeclared: true, acquisitionCause: "purchase", residenceInputMode: "direct", addressJibun: `서울특별시 강남구 역삼동 ${i + 1}`, regionCode: GANGNAM, ...a,
    })),
  } as unknown as TransferFormData;
}
const single = async (f: TransferFormData) => (await post(SINGLE, buildTransferTaxRequestBody(f))).result;
const record = (result: J): J => ({ taxType: "transfer", resultData: { result } });
/** 화면의 정정 칸 — 이력에서 자동으로 채운 값. `local`로 당초 지방소득세 칸을 바꾼다 */
const correction = (original: J, kind: "amend" | "refund_claim", local?: string) => ({
  amendmentMode: true, correctionKind: kind, claimReasonType: "ordinary",
  originalDeterminedTax: String(extractOriginalDeterminedTax(record(original))),
  originalLocalDeterminedTax: local ?? String(extractOriginalLocalDeterminedTax(record(original))),
  statutoryFilingDeadline: "2029-05-31", amendedFilingDate: "2029-12-20", amendedPaymentDate: "2029-12-20",
  applyUnderReportingPenalty: kind === "amend", applyLatePaymentPenalty: kind === "amend", underReductionMode: "auto_48_2", underReportingReason: "normal",
});
const cardText = (detail: AmendmentDetail) => {
  const { container } = render(<AmendmentResultCard detail={detail} fullTotalTax={0} />);
  const text = container.textContent ?? "";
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
const pdfText = (taxType: string, resultData: J) => pdfTree(ResultPdfDocument({ taxType, taxTypeLabel: "양도소득세", createdAt: "2029-12-20", resultData } as J)).join(" ");
const RELIEF_CAUSE = "당초 신고에서 지방소득세만 다주택 중과 가산율 완화(지방세법 §103의3 ⑪)를 적용해 신고했다면";
const SPLIT_CAUSE = "이 양도는 지방소득세가 소득세의 10%와 다른데";
/** 참고값 표시 — 산출근거 · 결과 카드 · (가산세를 켰으면) 지방 가산세 */
function expectUnknown(d: AmendmentDetail, cause = RELIEF_CAUSE) {
  expect(d.steps.some((s) => s.formula?.includes(cause) && s.formula.includes("확정할 수 없다"))).toBe(true);
  expect(d.localIncomeTaxNote).toContain(cause);
  expect(cardText(d)).toContain(d.localIncomeTaxNote!);
  if (d.localIncomePenalty) expect(d.localIncomePenalty.assumptions.some((a) => a.includes(cause) && a.includes("확인 필요"))).toBe(true);
}
function expectSettled(d: AmendmentDetail) {
  expect(d.steps.some((s) => s.formula?.includes("확정할 수 없다"))).toBe(false);
  expect(d.localIncomeTaxNote).toBeUndefined();
  if (d.localIncomePenalty) expect(d.localIncomePenalty.assumptions.some((a) => a.includes("당초 지방소득세를 입력하지 않아"))).toBe(false);
}

describe("당초 지방소득세를 모르고 당초 신고가 완화였을 수 있는 정정", () => {
  const relieved = () => single(form({}, [house(1200 * M, "yes")]));

  it("완화로 신고한 12억을 «아님»으로 수정신고 — 칸을 비우면 11,962,500은 참고값이고, 채우면 지방소득세 추가분은 0이다", async () => {
    const y = await relieved();
    expect([y.determinedTax, y.localIncomeTax]).toEqual([418_635_000, 53_826_000]);
    const blank = (await single(form(correction(y, "amend", ""), [house(1200 * M, "no")]))).amendmentDetail;
    expect([blank.additionalTax, blank.additionalLocalIncomeTax, blank.localIncomePenalty.total]).toEqual([119_625_000, 11_962_500, 971_833]);
    expectUnknown(blank);
    const known = (await single(form(correction(y, "amend"), [house(1200 * M, "no")]))).amendmentDetail;
    expect([known.additionalLocalIncomeTax, known.localIncomePenalty]).toEqual([0, undefined]);
    expectSettled(known);
  });
  it("경정청구 — 9억으로 감액하면 9,632,500은 참고값이고, 채우면 21,595,000이다", async () => {
    const y = await relieved();
    const blank = (await single(form(correction(y, "refund_claim", ""), [house(900 * M, "no")]))).amendmentDetail;
    expect([blank.refundTax, blank.refundLocalIncomeTax]).toEqual([96_325_000, 9_632_500]);
    expectUnknown(blank);
    const known = (await single(form(correction(y, "refund_claim"), [house(900 * M, "no")]))).amendmentDetail;
    expect(known.refundLocalIncomeTax).toBe(21_595_000);
    expectSettled(known);
  });
  it("정정으로 중과 자체가 풀려도 같다 — 비조정지역 255,330,000: 16,330,500은 참고값, 채우면 28,293,000", async () => {
    const y = await relieved();
    const lifted = (local?: string) =>
      single(form({ ...correction(y, "refund_claim", local), isRegulatedArea: false }, [house(1200 * M, "", { addressJibun: "제주시 1-1", regionCode: JEJU })]));
    const blank = await lifted("");
    expect([blank.determinedTax, blank.localIncomeTaxDetail]).toEqual([255_330_000, undefined]); // 2028년 양도 표1 13년 13%(PR-11)
    expect(blank.amendmentDetail.refundLocalIncomeTax).toBe(16_330_500);
    expectUnknown(blank.amendmentDetail);
    const known = (await lifted()).amendmentDetail;
    expect(known.refundLocalIncomeTax).toBe(28_293_000);
    expectSettled(known);
  });
  it("정정 결과가 비과세 · 양도차손이어도 같다 — 전액 환급 418,635,000의 10%는 참고값, 채우면 53,826,000", async () => {
    const y = await relieved();
    const ONE = { householdHousingCount: "1", houses: [], householdNoOtherHousesConfirmed: true };
    const cases: [string, (local?: string) => TransferFormData][] = [
      ["비과세", (local) => form({ ...correction(y, "refund_claim", local), ...ONE }, [house(1200 * M, "", { residencePeriodMonthsAsset: "60" })])],
      ["양도차손", (local) => form(correction(y, "refund_claim", local), [house(350 * M, "no")])],
    ];
    for (const [name, f] of cases) {
      const blank = await single(f(""));
      expect(blank.determinedTax, name).toBe(0);
      expect([blank.amendmentDetail.refundTax, blank.amendmentDetail.refundLocalIncomeTax], name).toEqual([418_635_000, 41_863_500]);
      expectUnknown(blank.amendmentDetail);
      const known = (await single(f())).amendmentDetail;
      expect(known.refundLocalIncomeTax, name).toBe(53_826_000);
      expectSettled(known);
    }
  });
  it("정정 뒤 지방소득세가 이미 갈린 양도는 그 사실대로 적는다", async () => {
    const no = await single(form({}, [house(1200 * M, "no")]));
    const blank = (await single(form(correction(no, "refund_claim", ""), [house(1200 * M, "yes")]))).amendmentDetail;
    expect([blank.refundTax, blank.refundLocalIncomeTax]).toEqual([119_625_000, 11_962_500]);
    expectUnknown(blank, SPLIT_CAUSE);
  });
  it("2026.5.10. 이후 양도분(부칙 §14②)도 완화였을 수 있다", async () => {
    const f = form({ transferDate: "2026-10-20", ...correction({ determinedTax: 300 * M }, "amend", "") }, [house(1200 * M, "no")]);
    expectUnknown((await single(f)).amendmentDetail);
  });
  it("2026년 양도 — 완화로 잘못 신고한 것을 신고 시기 「아니오」로 고쳐도 참고값이다: 15,950,000, 채우면 지방소득세 추가분은 0이다", async () => {
    // 797,500,000 × 52% − 35,940,000 = 378,760,000 → × 72% − 35,940,000 = 538,260,000. 지방소득세는 양쪽 모두 53,826,000
    const original = await single(form({ transferDate: "2026-10-20", filedFrom2027: "yes" }, [house(1200 * M, "yes")]));
    expect([original.determinedTax, original.localIncomeTax]).toEqual([378_760_000, 53_826_000]);
    const FILED = { statutoryFilingDeadline: "2027-05-31", amendedFilingDate: "2027-12-20", amendedPaymentDate: "2027-12-20" };
    const fix = (filedFrom2027: string, local?: string, relief = "yes") =>
      form({ transferDate: "2026-10-20", filedFrom2027, ...correction(original, "amend", local), ...FILED }, [house(1200 * M, relief)]);
    for (const [filed, relief] of [["no", "yes"], ["no", "no"], ["no", ""], ["", "no"], ["unknown", "no"]]) {
      expect([0, 1, 2, 3].flatMap((s) => collectStepIssues(s, fix(filed, "", relief)))).toEqual([]);
      const d: AmendmentDetail = (await single(fix(filed, "", relief))).amendmentDetail;
      expect([d.amendedDeterminedTax, d.additionalTax, d.additionalLocalIncomeTax], `${filed}/${relief}`).toEqual([538_260_000, 159_500_000, 15_950_000]);
      // 과소신고 10%의 50% 797,500 + 140일 491,260
      expect(d.localIncomePenalty?.total).toBe(1_288_760);
      expectUnknown(d);
    }
    const known: AmendmentDetail = (await single(fix("no"))).amendmentDetail;
    expect([known.additionalLocalIncomeTax, known.localIncomePenalty]).toEqual([0, undefined]);
    expectSettled(known);
  });
});

describe("신고 단위 정정 — 경로마다", () => {
  const amendmentOf = (f: TransferFormData) => (buildPenaltyAmendmentPayload(f) as J).amendment;
  it("함께 양도 · 다건 — 주택이 하나라도 있으면 단건과 같다", async () => {
    const LAND = land(300 * M, 200 * M);
    const y = (await post(SINGLE, buildTransferTaxRequestBody(form({}, [house(1200 * M, "yes"), LAND])))).aggregated;
    const blankForm = form(correction(y, "amend", ""), [house(1200 * M, "no"), LAND]);
    const { aggregated } = await post(SINGLE, buildTransferTaxRequestBody(blankForm));
    expect([aggregated.amendmentDetail.additionalTax, aggregated.amendmentDetail.additionalLocalIncomeTax]).toEqual([119_625_000, 11_962_500]);
    expectUnknown(aggregated.amendmentDetail);
    expect(pdfText("transfer", aggregateToFilingResult(aggregated))).toContain(aggregated.amendmentDetail.localIncomeTaxNote);
    const multiOf = (relief: string, over: object = {}) =>
      post(MULTI, {
        taxYear: 2028, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER", ...over,
        properties: [form({}, [house(1200 * M, relief)]), form({ transferDate: "2028-07-10" }, [LAND])].map((f, i) => ({ ...(buildPropertyPayload(f, "amendment" in over) as J), propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번` })),
      });
    const multiYes = await multiOf("yes");
    expect([multiYes.determinedTax, multiYes.localIncomeTax]).toEqual([430_155_000, 54_978_000]);
    const multi = await multiOf("no", { amendment: amendmentOf(form(correction(multiYes, "amend", ""), [house(1200 * M, "no")])) });
    expect([multi.amendmentDetail.additionalLocalIncomeTax, multi.amendmentDetail.localIncomePenalty.total]).toEqual([11_962_500, 971_833]);
    expectUnknown(multi.amendmentDetail);
    expect(pdfText("transfer_multi", multi)).toContain(multi.amendmentDetail.localIncomeTaxNote);
  });
  const mixed = async (transferDate: string, amendment: object, filedFrom2027?: string) =>
    (await post(SINGLE, withIdentityStdInBody({
      transferPrice: 5_000 * M, transferDate, acquisitionPrice: 300 * M, acquisitionDate: "2009-03-01", expenses: 0,
      useEstimatedAcquisition: false, householdHousingCount: 2, isRegulatedArea: true, wasRegulatedAtAcquisition: false, isUnregistered: false,
      isNonBusinessLand: false, isOneHousehold: false, annualBasicDeductionUsed: 0, residencePeriodMonths: 0, noResidenceDeclared: true, propertyType: "mixed-use-house", reductions: [], surchargeReliefHouse: "no", filedFrom2027,
      mixedUse: {
        isMixedUseHouse: true, residentialFloorArea: 60, nonResidentialFloorArea: 40, buildingFootprintArea: 50, totalLandArea: 100,
        landAcquisitionDate: "2009-03-01", buildingAcquisitionDate: "2009-03-01",
        transferStandardPrice: { housingPrice: 300 * M, commercialBuildingPrice: 100 * M, landPricePerSqm: 2 * M },
        acquisitionStandardPrice: { housingPrice: 150 * M, commercialBuildingPrice: 50 * M, landPricePerSqm: M },
        residencePeriodYears: 0, zoneType: "general_residential",
      },
      amendment,
    }))).result.amendmentDetail as AmendmentDetail;
  const AMEND = { originalDeterminedTax: 100 * M, applyUnderReportingPenalty: true, underReportingReason: "normal", underReductionMode: "auto_48_2", statutoryFilingDeadline: "2030-05-31", amendedFilingDate: "2030-12-20", applyLatePaymentPenalty: true, amendedPaymentDate: "2030-12-20" };
  it("겸용", async () => {
    expectUnknown(await mixed("2027-03-01", AMEND));
    expectSettled(await mixed("2029-03-01", AMEND));
    // 2026년 양도 — 신고 시기를 「아니오」로 고쳐도 당초 신고는 완화였을 수 있다
    expectUnknown(await mixed("2026-10-20", AMEND));
    expectUnknown(await mixed("2026-10-20", AMEND, "no"));
  });
  it("2026년 양도 — 함께 양도 · 다건도 신고 시기의 답과 상관없이 참고값이다", async () => {
    const LAND = land(300 * M, 200 * M);
    const at = async (filedFrom2027: string) => {
      const over = { transferDate: "2026-10-20", filedFrom2027 };
      const f = form({ ...over, ...correction({ determinedTax: 300 * M }, "amend", "") }, [house(1200 * M, "no"), LAND]);
      const multi = await post(MULTI, {
        taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER", amendment: amendmentOf(f),
        properties: [form(over, [house(1200 * M, "no")]), form(over, [LAND])].map((x, i) => ({ ...(buildPropertyPayload(x, true) as J), propertyId: `p${i + 1}`, propertyLabel: `양도 ${i + 1}번` })),
      });
      return [(await post(SINGLE, buildTransferTaxRequestBody(f))).aggregated.amendmentDetail, multi.amendmentDetail] as AmendmentDetail[];
    };
    for (const filed of ["no", ""]) for (const d of await at(filed)) expectUnknown(d);
  });
  it("완화 기간 밖의 주택과 주택이 없는 신고는 종전대로 국세 차액의 10%다", async () => {
    const at = async (transferDate: string, assets: J[], over: object = {}) =>
      (await single(form({ transferDate, ...correction({ determinedTax: 50 * M }, "amend", ""), ...over }, assets))).amendmentDetail as AmendmentDetail;
    // 2026.5.9.까지는 중과 유예, 2029년부터는 완화가 없다
    for (const d of [await at("2026-05-09", [house(1200 * M, "")]), await at("2029-01-01", [house(1200 * M, "")]), await at("2028-03-10", [land(1200 * M, 400 * M)])]) {
      expect(d.additionalLocalIncomeTax).toBe(Math.floor(d.additionalTax / 10));
      expect(d.additionalLocalIncomeTax).toBeGreaterThan(0);
      expect(d.steps.some((s) => s.label.includes("추가 지방소득세 ("))).toBe(false);
      expectSettled(d);
    }
  });
});

describe("국세와 지방의 방향이 갈리는 정정", () => {
  const plain = (sale: number, relief: string, over: object = {}) => single(form(over, [house(sale, relief)]));
  it("경정청구 — 국세 환급 62,625,000 · 지방 추가 7,200,000", async () => {
    const no = await plain(1200 * M, "no");
    const f = form(correction(no, "refund_claim"), [house(1300 * M, "yes")]);
    expect([0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f))).toEqual([]);
    const r = await single(f);
    const d: AmendmentDetail = r.amendmentDetail;
    expect([d.originalDeterminedTax, d.amendedDeterminedTax, d.refundTax]).toEqual([538_260_000, 475_635_000, 62_625_000]);
    expect([d.refundLocalIncomeTax, d.additionalLocalIncomeTax]).toEqual([0, 7_200_000]);
    expect(d.totalPayable, "국세로 낼 금액은 없다").toBe(0);
    const step = d.steps.find((s) => s.label.includes("추가 지방소득세"))!;
    expect([step.amount, step.formula]).toEqual([7_200_000, "경정 지방소득세 61,026,000 − 당초 지방소득세 53,826,000 (지방세법 세율 직접 적용)"]);
    expect(d.steps.some((s) => s.label.includes("지방소득세 환급"))).toBe(false);
    const card = cardText(d);
    expect(card).toContain("참고 · 추가 지방소득세 (지자체 별도 신고)7,200,000");
    expect(card).toContain("국세 경정청구와 별도로 지방자치단체에 신고·납부합니다");
    expect(card).not.toContain("지방소득세 환급");
    const pdf = pdfText("transfer", r);
    expect(pdf).toMatch(/참고 · 추가 지방소득세 \(지자체 별도 신고\)\s*7,200,000/);
    expect(pdf).toContain(d.localIncomeTaxNote);
  });
  it("수정신고 — 국세 추가 47,625,000 · 지방 환급 7,200,000", async () => {
    const yes = await plain(1200 * M, "yes");
    const r = await single(form(correction(yes, "amend"), [house(1100 * M, "no")]));
    const d: AmendmentDetail = r.amendmentDetail;
    expect([d.additionalTax, d.additionalLocalIncomeTax, d.refundLocalIncomeTax]).toEqual([47_625_000, 0, 7_200_000]);
    expect(d.localIncomePenalty).toBeUndefined();
    const step = d.steps.find((s) => s.label.includes("지방소득세 환급"))!;
    expect([step.amount, step.formula]).toEqual([7_200_000, "당초 지방소득세 53,826,000 − 수정 지방소득세 46,626,000 (지방세법 세율 직접 적용)"]);
    const card = cardText(d);
    expect(card).toContain("참고 · 지방소득세 환급 (지자체 별도 경정청구)7,200,000");
    expect(card).not.toContain("참고 · 추가 지방소득세");
    const pdf = pdfText("transfer", r);
    expect(pdf).toMatch(/참고 · 지방소득세 환급 \(지자체 별도 경정청구\)\s*7,200,000/);
    expect(pdf).toContain(d.localIncomeTaxNote);
  });
  it("함께 양도 · 다건도 같은 카드 값을 쓴다", async () => {
    const LAND = land(300 * M, 200 * M);
    const no = (await post(SINGLE, buildTransferTaxRequestBody(form({}, [house(1200 * M, "no"), LAND])))).aggregated;
    const { aggregated } = await post(SINGLE, buildTransferTaxRequestBody(form(correction(no, "refund_claim"), [house(1300 * M, "yes"), LAND])));
    expect([aggregated.amendmentDetail.refundTax, aggregated.amendmentDetail.additionalLocalIncomeTax]).toEqual([62_625_000, 7_200_000]);
    const f = form(correction(await plain(1200 * M, "no"), "refund_claim"), [house(1300 * M, "yes")]);
    const multi = await post(MULTI, {
      taxYear: 2028, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER", amendment: (buildPenaltyAmendmentPayload(f) as J).amendment,
      properties: [{ ...(buildPropertyPayload(form({}, [house(1300 * M, "yes")]), true) as J), propertyId: "p1", propertyLabel: "양도 1번" }],
    });
    expect([multi.amendmentDetail.refundTax, multi.amendmentDetail.additionalLocalIncomeTax]).toEqual([62_625_000, 7_200_000]);
    expect(pdfText("transfer_multi", multi)).toMatch(/참고 · 추가 지방소득세 \(지자체 별도 신고\)\s*7,200,000/);
  });
  it("방향이 같으면 종전 줄 그대로다", async () => {
    const yes = await plain(1200 * M, "yes");
    const refund: AmendmentDetail = (await single(form(correction(yes, "refund_claim"), [house(900 * M, "no")]))).amendmentDetail;
    expect([refund.refundLocalIncomeTax, refund.additionalLocalIncomeTax]).toEqual([21_595_000, 0]);
    expect(cardText(refund)).toContain("참고 · 지방소득세 환급 (지자체 별도 경정청구)21,595,000");
    const amend: AmendmentDetail = (await single(form(correction(yes, "amend"), [house(1300 * M, "no")]))).amendmentDetail;
    expect([amend.additionalLocalIncomeTax, "refundLocalIncomeTax" in amend]).toEqual([7_200_000, false]);
    expect(cardText(amend)).toContain("참고 · 추가 지방소득세 (지자체 별도 신고)7,200,000");
  });
  it("정정 종류를 반대로 골랐으면 국세도 다른 정정 대상이라고 알린다", async () => {
    const yes = await plain(1200 * M, "yes");
    // 경정청구를 골랐는데 13억 «아님» — 국세 610,260,000(+191,625,000), 지방 61,026,000(+7,200,000)
    const up = await single(form(correction(yes, "refund_claim"), [house(1300 * M, "no")]));
    const u: AmendmentDetail = up.amendmentDetail;
    expect([u.amendedDeterminedTax, u.refundTax, u.additionalLocalIncomeTax]).toEqual([610_260_000, 0, 7_200_000]);
    expect(u.localIncomeTaxNote).toContain("국세도 당초보다 많아 경정청구가 아니라 수정신고 대상입니다(국세기본법 §45)");
    // 수정신고를 골랐는데 9억 «아님» — 국세 322,310,000(−96,325,000), 지방 32,231,000(−21,595,000)
    const down = await single(form(correction(yes, "amend"), [house(900 * M, "no")]));
    const d: AmendmentDetail = down.amendmentDetail;
    expect([d.amendedDeterminedTax, d.additionalTax, d.refundLocalIncomeTax]).toEqual([322_310_000, 0, 21_595_000]);
    expect(d.localIncomeTaxNote).toContain("국세도 당초보다 적어 수정신고가 아니라 경정청구 대상입니다(국세기본법 §45의2)");
    for (const r of [up, down]) {
      const note = r.amendmentDetail.localIncomeTaxNote;
      expect(note).not.toContain("별도로 지방자치단체에");
      expect(cardText(r.amendmentDetail)).toContain(note);
      expect(pdfText("transfer", r)).toContain(note);
    }
  });
  it("국세가 당초와 같으면 지방소득세만 정정한다고 적는다", () => {
    const at = (correctionKind: "amend" | "refund_claim", originalLocalDeterminedTax: number) =>
      computeAmendment({
        originalDeterminedTax: 30 * M, originalLocalDeterminedTax, correctionKind, claimReasonType: "ordinary",
        applyUnderReportingPenalty: false, underReportingReason: "normal", underReductionMode: "exempt", applyLatePaymentPenalty: false,
      } as AmendmentInput, 30 * M, 0, 5 * M);
    // 정정한 지방소득세 3,500,000
    const [up, down] = [at("refund_claim", 3 * M), at("amend", 4 * M)];
    expect([up.additionalLocalIncomeTax, down.refundLocalIncomeTax]).toEqual([500_000, 500_000]);
    expect(up.localIncomeTaxNote).toContain("국세는 당초와 같아 지방소득세만 지방자치단체에 신고·납부합니다");
    expect(down.localIncomeTaxNote).toContain("국세는 당초와 같아 지방소득세만 지방자치단체에 경정청구합니다");
  });
  it("국세 정정 방향이 틀렸고 지방이 10%로 따라가면 지방 추가분을 만들지 않는다", () => {
    const a = { originalDeterminedTax: 30 * M, correctionKind: "refund_claim", claimReasonType: "ordinary", applyUnderReportingPenalty: false, underReportingReason: "normal", underReductionMode: "exempt", applyLatePaymentPenalty: false } as AmendmentInput;
    const d = computeAmendment(a, 50 * M);
    expect([d.refundTax, d.refundLocalIncomeTax, d.additionalLocalIncomeTax, d.localIncomeTaxNote]).toEqual([0, 0, 0, undefined]);
  });
});
