/**
 * V-2 anchor (계획: docs/00-pm/acquisition-residual-values.plan.md PR-2)
 *
 * 취득 원인을 바꾸면 화면에서 숨은 날짜·거래금액이 ④ 계산 요청에 남아, 엔진이 다른 원인의 칸으로
 * 빈 칸을 대신 채웠다(증여 `contractDate ?? balancePaymentDate` 등). ④는 원인 묶음별로 화면에
 * 보이는 칸만 보낸다 → 숨은 값이 있는 폼과 없는 폼의 응답이 같아야 한다.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";

function run(f: FormState) {
  const p = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
  if (!p.success) throw new Error(JSON.stringify(p.error.flatten().fieldErrors));
  const r = calcAcquisitionTax(p.data as never);
  return { totalTax: r.totalTax, acquisitionDate: r.acquisitionDate, filingDeadline: r.filingDeadline };
}

const H: FormState = {
  ...INITIAL_FORM, propertyType: "housing", acquiredBy: "individual",
  isRegulatedArea: true, isMetropolitanRegion: true, areaSqm: "84",
  standardValue: "400000000", wholeHouseStandardValue: "400000000",
};
const purchaseLeft = { reportedPrice: "500000000", balancePaymentDate: "2020-07-01", registrationDate: "2020-07-10" };

describe("V-2 원인 전환 뒤 숨은 값 — 응답이 깨끗한 폼과 같다", () => {
  it("매매 → 증여, 증여계약일 비움: 숨은 잔금일이 취득일이 되지 않는다", () => {
    const clean: FormState = { ...H, acquisitionCause: "gift", marketValue: "500000000", contractDate: "" };
    const stale = run({ ...clean, ...purchaseLeft });
    expect(stale).toEqual(run(clean));
    expect(stale.acquisitionDate).not.toBe("2020-07-01");
  });

  it("증여(계약일 2019) → 상속, 상속개시일 비움: 숨은 증여계약일이 상속개시일이 되지 않는다", () => {
    const clean: FormState = { ...H, acquisitionCause: "inheritance" };
    expect(run({ ...clean, contractDate: "2019-01-01", marketValue: "500000000" })).toEqual(run(clean));
  });

  it("매매 → 과점주주, 도달일 비움", () => {
    const clean: FormState = {
      ...H, acquisitionCause: "deemed_major_shareholder", propertyType: "building",
      deemedMajorCorporateAssetValue: "1000000000", deemedMajorPrevShareRatio: "0", deemedMajorNewShareRatio: "60",
    };
    expect(run({ ...clean, ...purchaseLeft })).toEqual(run(clean));
  });

  it("증여(계약일) → 지목변경, 날짜 비움", () => {
    const clean: FormState = {
      ...H, acquisitionCause: "deemed_land_category", propertyType: "land",
      deemedLandPrevStandardValue: "100000000", deemedLandNewStandardValue: "300000000",
      deemedLandPrevCategory: "전", deemedLandNewCategory: "대",
    };
    expect(run({ ...clean, contractDate: "2019-01-01" })).toEqual(run(clean));
  });

  it("매매(잔금 2024-06-01) → 부담부증여, 계약일 비움 · 비수도권 1.5억 3주택 → 4,900,000 (종전 12,200,000)", () => {
    const clean: FormState = {
      ...INITIAL_FORM, propertyType: "housing", acquiredBy: "individual",
      isRegulatedArea: false, isMetropolitanRegion: false, areaSqm: "84",
      standardValue: "150000000", wholeHouseStandardValue: "150000000", houseCountAfter: "3",
      acquisitionCause: "burdened_gift", marketValue: "200000000", encumbrance: "100000000",
    };
    const stale = run({ ...clean, reportedPrice: "200000000", balancePaymentDate: "2024-06-01" });
    expect(stale).toEqual(run(clean));
    expect(stale.totalTax).toBe(4_900_000);
  });

  it("매매 → 신축: 숨은 잔금일·등기일·거래금액을 보내지 않는다", () => {
    const body = buildAcquisitionTaxBody({
      ...H, ...purchaseLeft, acquisitionCause: "new_construction",
      constructionCost: "300000000", usageApprovalDate: "2026-10-01",
    });
    expect(body.balancePaymentDate).toBeUndefined();
    expect(body.registrationDate).toBeUndefined();
    expect(body.reportedPrice).toBe(0);
    expect(body.usageApprovalDate).toBe("2026-10-01");
  });

  it("증여 → 매매: 숨은 증여계약일·사용승인일을 보내지 않고 화면 칸은 그대로 보낸다", () => {
    const body = buildAcquisitionTaxBody({
      ...H, acquisitionCause: "purchase", reportedPrice: "500000000",
      balancePaymentDate: "2026-10-10", registrationDate: "2026-10-01",
      contractDate: "2019-01-01", usageApprovalDate: "2019-02-01", actualUsageDate: "2019-01-20",
    });
    expect(body.contractDate).toBeUndefined();
    expect(body.usageApprovalDate).toBeUndefined();
    expect(body.actualUsageDate).toBeUndefined();
    expect(body.balancePaymentDate).toBe("2026-10-10");
    expect(body.registrationDate).toBe("2026-10-01");
    expect(body.reportedPrice).toBe(500_000_000);
  });
});

describe("V-4 · Q-2 과세표준을 정할 값이 하나도 없으면 ⑧이 막는다", () => {
  const MSG = /과세표준을 정할 값이 없습니다/;
  const base: FormState = { ...INITIAL_FORM, propertyType: "housing", acquiredBy: "individual", standardValue: "", contractDate: "2026-11-01" };

  it("증여·기부: 시가인정액·시가표준액 모두 비움 → 막힘 / 하나만 → 통과", () => {
    expect(validateStep(1, { ...base, acquisitionCause: "gift" })).toMatch(MSG);
    expect(validateStep(1, { ...base, acquisitionCause: "donation" })).toMatch(MSG);
    expect(validateStep(1, { ...base, acquisitionCause: "gift", marketValue: "300000000" })).toBeNull();
    expect(validateStep(1, { ...base, acquisitionCause: "gift", standardValue: "300000000" })).toBeNull();
  });

  it("부담부증여: 모두 비움 → 막힘 (숨은 거래금액은 세지 않는다)", () => {
    const bg: FormState = { ...base, acquisitionCause: "burdened_gift", encumbrance: "100000000", reportedPrice: "500000000" };
    expect(validateStep(1, bg)).toMatch(MSG);
    expect(validateStep(1, { ...bg, marketValue: "500000000" })).toBeNull();
  });

  it("상속: 시가표준액 비움 → 막힘 (시가인정액이 있어도 상속은 시가표준액)", () => {
    const inh: FormState = { ...base, acquisitionCause: "inheritance", balancePaymentDate: "2026-11-01", marketValue: "500000000" };
    expect(validateStep(1, inh)).toMatch(MSG);
    expect(validateStep(1, { ...inh, standardValue: "400000000" })).toBeNull();
  });

  it("원시취득: 공사비·시가표준액 모두 비움 → 막힘 / 공사비 → 통과", () => {
    const nc: FormState = { ...base, acquisitionCause: "new_construction", usageApprovalDate: "2026-11-01" };
    expect(validateStep(1, nc)).toMatch(MSG);
    expect(validateStep(1, { ...nc, constructionCost: "300000000" })).toBeNull();
  });

  it("매매는 이 규칙 대상이 아니다(거래금액은 0단계에서 따로 막는다)", () => {
    expect(validateStep(1, { ...base, acquisitionCause: "purchase", reportedPrice: "500000000" })).toBeNull();
  });
});
