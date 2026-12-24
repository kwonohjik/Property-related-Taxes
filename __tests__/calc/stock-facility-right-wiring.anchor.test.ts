/**
 * 회원권(시설물이용권) 배선 — 폼 → ④ → JSON → ⑫ → ⑭ → 엔진, 그리고 ⑧↔⑫ 일치.
 * 계획서: docs/00-pm/stock-facility-membership.plan.md §4.3·§5
 */
import { describe, it, expect } from "vitest";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep1, validateStep2, validateStep3 } from "@/lib/calc/stock-transfer-tax-validate";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { coerceDates } from "@/lib/api/date-coerce";
import { STOCK_DATE_FIELDS } from "@/lib/api/stock-transfer-date-fields";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { isClause9Applicable } from "@/lib/calc/stock-other-asset-scope";
import { isStockFbCardVisible } from "@/lib/calc/stock-family-business";

type F = Partial<StockTransferFormData>;

const base: F = {
  marketType: "other_asset",
  otherAssetKind: "facility_right",
  securityName: "서울CC(일반회원)",
  acquisitionDate: "2012-09-17",
  transferDate: "2026-02-16",
  acquisitionCause: "purchase",
  transferTotalPrice: "520,000,000",
  acquisitionMode: "estimated",
  facilityStdPriceAtAcquisition: "270,000,000",
  facilityStdPriceAtTransfer: "390,000,000",
  filingDate: "2026-04-30",
};
const actual: F = { acquisitionMode: "actual", acquisitionTotalPrice: "300,000,000" };
const gift: F = { ...actual, acquisitionCause: "gift", acquisitionDate: "2020-05-01", donorRelation: "other" };
const carry: F = {
  ...actual,
  acquisitionCause: "gift",
  acquisitionDate: "2024-05-01",
  donorRelation: "lineal",
  donorAcquisitionDate: "2012-09-17",
  donorAcquisitionMethod: "actual",
  donorAcquisitionPrice: "200,000,000",
};
const form = (o: F = {}): StockTransferFormData => ({ ...createInitialStockFormData(), ...base, ...o });

const schema = addStockRefines(stockTransferInputSchema);
const wire = (f: StockTransferFormData) => JSON.parse(JSON.stringify(buildStockTransferApiBody(f))) as Record<string, unknown>;
const parse = (f: StockTransferFormData) => schema.safeParse(wire(f));
function run(f: StockTransferFormData) {
  const p = parse(f);
  if (!p.success) throw new Error(JSON.stringify(p.error.issues));
  return calculateStockTransferTax(buildEngineInput(coerceDates(p.data as Record<string, unknown>, [...STOCK_DATE_FIELDS])));
}
const stepErrors = (f: StockTransferFormData) =>
  [...validateStep1(f), ...validateStep2(f), ...validateStep3(f)].filter((e) => e.severity === "error");

describe("폼 → 엔진", () => {
  it("W-1 기준 사례: 환산 → 합계 42,772,400", () => {
    const r = run(form());
    expect(r.acquisitionPrice).toBe(360_000_000);
    expect(r.expenses).toBe(2_700_000);
    expect(r.taxBase).toBe(154_800_000);
    expect(r.finalTax).toBe(38_884_000);
    expect(r.localIncomeTax).toBe(3_888_400);
    expect(r.taxCategory).toBe("other_asset_facility_right");
  });

  it("W-2 저장된 폼을 다시 열어도 같다 (normalize)", () => {
    const restored = normalizeStockFormData(JSON.parse(JSON.stringify(form())));
    expect(run(restored).finalTax).toBe(38_884_000);
  });

  it("W-3 매매사례·감정: 가액과 개산공제 1%", () => {
    for (const facilityEstimateBasis of ["sale_case", "appraisal"] as const) {
      const r = run(form({ acquisitionMode: "sale_case", facilityEstimateBasis, acquisitionMarketSamplePrice: "350,000,000", acquisitionMarketSampleDate: "2012-09-01" }));
      expect(r.acquisitionPrice).toBe(350_000_000);
      expect(r.expenses).toBe(2_700_000);
    }
  });

  it("W-4 상속·증여는 남아 있는 환산 선택을 무시하고 평가액으로 계산한다", () => {
    const r = run(form({ ...gift, acquisitionMode: "estimated", acquisitionTotalPrice: "310,000,000" }));
    expect(r.acquisitionPrice).toBe(310_000_000);
    expect(r.carryoverDetail).toBeUndefined();
  });

  it("W-5 배우자·직계존비속 증여 + 기간 안 양도 → 이월과세로 보내고 비교한다", () => {
    const f = form(carry);
    expect(wire(f).acquisitionCause).toBe("carryover_gift");
    const r = run(f);
    expect(r.carryoverDetail?.outcome).toBe("applied");
    expect(r.acquisitionPrice).toBe(200_000_000);
  });

  it("W-6 이월과세 기간 — 2022.12.31. 증여는 5년, 2023.1.1. 증여는 10년", () => {
    const at = (g: string, t: string) => wire(form({ ...carry, acquisitionDate: g, transferDate: t })).acquisitionCause;
    expect(at("2020-05-01", "2025-05-01")).toBe("carryover_gift");
    expect(at("2020-05-01", "2025-05-02")).toBe("gift");
    expect(at("2023-01-01", "2033-01-01")).toBe("carryover_gift");
    expect(at("2023-01-01", "2033-01-02")).toBe("gift");
  });

  it("W-7 증여자 환산: 분모는 양도 당시 시가표준액", () => {
    const r = run(form({ ...carry, donorAcquisitionMethod: "estimated", donorAcquisitionStdPrice: "195,000,000" }));
    expect(r.carryoverDetail?.outcome).toBe("applied");
    expect(r.acquisitionPrice).toBe(260_000_000);
  });

  it("W-8 주식에서 넘어온 잔존값은 전송하지 않는다 (C16)", () => {
    const dirty = form({
      isMajorShareholder: true,
      isQualifyingBlockShareholder: true,
      isHeavyRealEstateForRate: true,
      nblRatioOfCorpAssets: "60",
      crossClause8TaxBase: "300,000,000",
      shareCount: "1000",
      totalIssuedShares: "10000",
      perShareAcquisitionPrice: "5000",
    });
    expect(wire(dirty)).toEqual(wire(form()));
    expect(isClause9Applicable(dirty)).toBe(false);
    expect(isStockFbCardVisible({ ...dirty, acquisitionCause: "inheritance" })).toBe(false);
  });

  it("W-10 상속 — 상속개시일 평가액으로 계산한다", () => {
    const r = run(form({ ...actual, acquisitionCause: "inheritance", acquisitionTotalPrice: "400,000,000" }));
    // 520M − 400M − 2.5M = 117.5M → × 35% − 15,440,000
    expect(r.finalTax).toBe(25_685_000);
  });

  it("W-11 2009.2.4. 전 취득 — 산정해 입력한 취득 당시 기준시가로 환산한다 (C12)", () => {
    const r = run(form({ acquisitionDate: "2005-03-02", facilityStdPriceAtAcquisition: "195,000,000" }));
    expect(r.acquisitionPrice).toBe(260_000_000);
    expect(r.expenses).toBe(1_950_000);
  });

  it("W-12 이월과세 — 증여자 자본적지출을 필요경비에 더한다 (§97의2①2호)", () => {
    const r = run(form({ ...carry, donorCapitalExpenditure: "10,000,000" }));
    expect(r.acquisitionPrice).toBe(200_000_000);
    expect(r.expenses).toBe(10_000_000);
  });

  it("W-9 회원권이 아닌 기타자산은 종류를 보내지 않는다", () => {
    expect("otherAssetKind" in wire(form({ otherAssetKind: "" }))).toBe(false);
  });
});

describe("⑧ ↔ ⑫", () => {
  const cases: Array<[string, F, string | null]> = [
    ["기준 사례", {}, null],
    ["실지거래가액", actual, null],
    ["주주회원권 실지거래가액", { ...actual, otherAssetKind: "facility_right_share" }, null],
    ["상속", { ...actual, acquisitionCause: "inheritance" }, null],
    ["증여(그 밖의 관계)", gift, null],
    ["이월과세", carry, null],
    ["경계 — 1985.1.1. 취득", { acquisitionDate: "1985-01-01" }, null],
    ["경계 — 2009.2.4. 양도", { acquisitionDate: "2005-01-01", transferDate: "2009-02-04", filingDate: "2009-04-30" }, null],
    ["경계 — 2017.7.1. 이월과세 양도", { ...carry, acquisitionDate: "2015-01-01", transferDate: "2017-07-01", filingDate: "2017-09-30" }, null],
    ["경계 — 2024.1.1. 양도 + 증여자 자본적지출", { ...carry, acquisitionDate: "2021-01-01", transferDate: "2024-01-01", filingDate: "2024-03-31", donorCapitalExpenditure: "1,000" }, null],
    ["취득 당시 시가표준액 없음", { facilityStdPriceAtAcquisition: "" }, "facilityStdPriceAtAcquisition"],
    ["양도 당시 시가표준액 없음", { facilityStdPriceAtTransfer: "0" }, "facilityStdPriceAtTransfer"],
    ["양도가액 없음", { transferTotalPrice: "" }, "transferTotalPrice"],
    ["실가인데 취득가액 없음", { acquisitionMode: "actual", acquisitionTotalPrice: "" }, "acquisitionTotalPrice"],
    ["매매사례가액 없음", { acquisitionMode: "sale_case" }, "acquisitionMarketSamplePrice"],
    ["매매사례인데 시가표준액 없음", { acquisitionMode: "sale_case", acquisitionMarketSamplePrice: "1", facilityStdPriceAtAcquisition: "" }, "facilityStdPriceAtAcquisition"],
    ["증여 관계 없음", { ...gift, donorRelation: "" }, "donorRelation"],
    ["취득일이 양도일보다 늦음", { acquisitionDate: "2026-02-17" }, "acquisitionDate"],
    ["1985년 전 취득", { acquisitionDate: "1984-12-31" }, "acquisitionDate"],
    ["2009.2.4. 전 양도", { acquisitionDate: "2005-01-01", transferDate: "2009-02-03" }, "transferDate"],
    ["증여자 취득일 없음", { ...carry, donorAcquisitionDate: "" }, "donorAcquisitionDate"],
    ["증여자 1985년 전 취득", { ...carry, donorAcquisitionDate: "1984-12-31" }, "donorAcquisitionDate"],
    ["증여자 취득일이 증여일보다 늦음", { ...carry, donorAcquisitionDate: "2024-05-02" }, "donorAcquisitionDate"],
    ["증여자 취득가액 없음", { ...carry, donorAcquisitionPrice: "" }, "donorAcquisitionPrice"],
    ["증여자 환산 분모 없음", { ...carry, donorAcquisitionMethod: "estimated", donorAcquisitionStdPrice: "1", facilityStdPriceAtTransfer: "" }, "facilityStdPriceAtTransfer"],
    ["2017.7.1. 전 이월과세 양도", { ...carry, acquisitionDate: "2015-01-01", transferDate: "2017-06-30" }, "transferDate"],
    ["2024년 전 양도 + 증여자 자본적지출", { ...carry, acquisitionDate: "2021-01-01", transferDate: "2023-12-31", donorCapitalExpenditure: "1,000" }, "donorCapitalExpenditure"],
    ["증여세만 있고 과세가액 없음", { ...carry, giftTaxAmount: "10,000,000" }, "giftTaxableValue"],
    ["미납세액 + 납부기한 없음", { unpaidTax: "1,000" }, "paymentDeadline"],
  ];

  it.each(cases)("%s", (_name, patch, field) => {
    const f = form(patch);
    const fe = stepErrors(f);
    const zod = parse(f);
    if (field === null) {
      expect(fe).toEqual([]);
      expect(zod.success ? [] : zod.error.issues).toEqual([]);
      return;
    }
    expect(fe.map((e) => e.field)).toContain(field);
    expect(zod.success).toBe(false);
    expect(zod.success ? [] : zod.error.issues.map((i) => i.path.join("."))).toContain(field);
  });

  it("회원권 명칭이 없으면 1단계에서 회원권 문구로 막는다", () => {
    expect(validateStep1(form({ securityName: "" }))[0]?.message).toBe("회원권 명칭을 입력하세요");
  });

  it("직접 호출 — 화면을 거치지 않은 이월과세 대상 증여·추계 상속·주주회원권 추계를 막는다", () => {
    const post = (f: F, patch: Record<string, unknown>) => {
      const p = schema.safeParse({ ...wire(form(f)), ...patch });
      return p.success ? [] : p.error.issues.map((i) => i.path.join("."));
    };
    expect(post(carry, { acquisitionCause: "gift" })).toContain("acquisitionCause");
    expect(post({}, { acquisitionCause: "inheritance" })).toContain("acquisitionMode");
    expect(post({}, { otherAssetKind: "facility_right_share" })).toContain("acquisitionMode");
    expect(post({}, { shareCount: 2 })).toContain("shareCount");
  });
});
