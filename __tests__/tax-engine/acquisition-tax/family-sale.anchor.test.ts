/**
 * 배우자·직계존비속 매매의 증여 간주 (「지방세법」 §7⑪) — 취득일별 전체 증여·분리·전체 유상.
 *
 * 근거: §7⑪4호·단서 · 영 §11의3 · 영 §18의2 · 조세심판원 2022지0753(2023.4.11.) · 2018지1266 · 2024지1090 · 2025방1605.
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { familySaleInputIssue, resolveFamilySale } from "@/lib/tax-engine/acquisition-family-sale";
import { priceGap } from "@/lib/tax-engine/acquisition-low-price";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const HOUSE: AcquisitionTaxInput = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", houseCountAfter: 1, isRegulatedArea: false,
  areaSqm: 84, natHousingKind: "collective", standardValue: 700_000_000, marketValue: 1_000_000_000, reportedPrice: 1_000_000_000,
  balancePaymentDate: "2026-07-01", saleSellerRelation: "lineal_ascendant",
};
const calc = (o: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...HOUSE, ...o });
const has = (r: { warnings: string[] }, t: string) => r.warnings.some((w) => w.includes(t));

describe("적용 범위", () => {
  it("매도인 관계 미선택이면 종전 매매 계산 그대로", () => {
    const r = calc({ saleSellerRelation: undefined });
    expect([r.familySaleOutcome, r.acquisitionTax, r.totalTax]).toEqual([undefined, 30_000_000, 33_000_000]);
    expect(has(r, "§7⑪")).toBe(false);
  });
  it("매매가 아니거나 개인이 아니면 관계 값을 읽지 않는다", () => {
    expect(calc({ acquisitionCause: "exchange" }).familySaleOutcome).toBeUndefined();
    expect(calc({ acquiredBy: "corporation" }).familySaleOutcome).toBeUndefined();
  });
  it("세율특례·연부와는 함께 계산하지 않고 알린다", () => {
    const r = calc({ specialRateType: "divorce_division" });
    expect(r.familySaleOutcome).toBeUndefined();
    expect(has(r, "일반 매매로 계산했습니다")).toBe(true);
    const base = { ...HOUSE, hasInstallments: false, hasMarketBasis: true };
    expect(familySaleInputIssue(base)).toBeNull();
    expect(familySaleInputIssue({ ...base, hasInstallments: true })?.path).toBe("saleSellerRelation");
    expect(familySaleInputIssue({ ...base, saleProvenPayment: 1_000_000_001 })?.path).toBe("saleProvenPayment");
    expect(familySaleInputIssue({ ...base, hasMarketBasis: false })?.path).toBe("standardValue");
    expect(familySaleInputIssue({ ...base, hasMarketBasis: false, saleSellerRelation: undefined })).toBeNull();
  });
});

describe("2026.1.1. 이후 취득 — 전체 유상 또는 전체 증여", () => {
  it("증명 금액이 없으면 전체 증여 3.5%", () => {
    const r = calc({});
    expect([r.familySaleOutcome, r.taxBase, r.acquisitionTax, r.totalTax]).toEqual(["gift", 1_000_000_000, 35_000_000, 38_000_000]);
    expect(r.acquisitionCause).toBe("purchase");
  });
  it("전액 증명되면 전체 유상 3%", () => {
    const r = calc({ saleProvenPayment: 1_000_000_000 });
    expect([r.familySaleOutcome, r.acquisitionTax, r.totalTax]).toEqual(["onerous", 30_000_000, 33_000_000]);
  });
  it("차액 5% 이상 30% 미만 — 유상이되 과세표준은 시가인정액(§10의3②), 특수관계인 선택이 없어도 같다", () => {
    const r = calc({ reportedPrice: 900_000_000, saleProvenPayment: 900_000_000 });
    expect([r.familySaleOutcome, r.taxBase, r.acquisitionTax]).toEqual(["onerous", 1_000_000_000, 30_000_000]);
  });
  it("차액 30% 경계 — 30%면 증여, 1원 모자라면 유상", () => {
    const m = { marketValue: 900_000_000 };
    expect(calc({ ...m, reportedPrice: 630_000_000, saleProvenPayment: 630_000_000 }).familySaleOutcome).toBe("gift");
    expect(calc({ ...m, reportedPrice: 630_000_001, saleProvenPayment: 630_000_001 }).familySaleOutcome).toBe("onerous");
  });
  it("차액 3억원 경계 — 30% 미만이어도 3억원이면 증여", () => {
    const m = { marketValue: 2_000_000_000 };
    expect(calc({ ...m, reportedPrice: 1_700_000_000, saleProvenPayment: 1_700_000_000 }).familySaleOutcome).toBe("gift");
    expect(calc({ ...m, reportedPrice: 1_700_000_001, saleProvenPayment: 1_700_000_001 }).familySaleOutcome).toBe("onerous");
  });
  it("일부만 증명되면 증명된 금액을 대가로 보고 확인 필요를 알린다", () => {
    const whole = calc({ saleProvenPayment: 800_000_000 });
    expect([whole.familySaleOutcome, whole.taxBase]).toEqual(["onerous", 1_000_000_000]);
    expect(has(whole, "일부(800,000,000원)만 증명")).toBe(true);
    const gift = calc({ saleProvenPayment: 700_000_000 });
    expect(gift.familySaleOutcome).toBe("gift");
    expect(has(gift, "일부(700,000,000원)만 증명")).toBe(true);
  });
  it("시가인정액이 없으면 거래금액과 시가표준액 중 큰 금액을 시가로 본다", () => {
    const r = calc({ marketValue: undefined, reportedPrice: 690_000_000, saleProvenPayment: 690_000_000 });
    expect([r.familySaleOutcome, r.taxBase]).toEqual(["onerous", 690_000_000]);
    const partial = calc({ marketValue: undefined, saleProvenPayment: 600_000_000 });
    expect([partial.familySaleOutcome, partial.taxBase]).toEqual(["gift", 1_000_000_000]);
    expect(has(partial, "시가인정액이 입력되지 않아")).toBe(true);
  });
  it("토지도 같은 기준 — 유상 4%, 증여 3.5%", () => {
    const land = { propertyType: "land" as const, areaSqm: undefined, natHousingKind: undefined };
    expect(calc({ ...land, saleProvenPayment: 1_000_000_000 }).acquisitionTax).toBe(40_000_000);
    expect(calc(land).acquisitionTax).toBe(35_000_000);
  });
});

describe("증여로 보면 무상취득 중과(§13의2②)도 따른다", () => {
  const reg = { isRegulatedArea: true };
  it("조정대상지역 시가표준액 3억원 이상 12%", () => {
    expect(calc(reg).acquisitionTax).toBe(120_000_000);
  });
  it("매도인이 1세대 1주택자면 제외(영 §28의6②)", () => {
    expect(calc({ ...reg, giftorIs1HHHolder: true }).acquisitionTax).toBe(35_000_000);
  });
  it("유상으로 인정되면 1주택은 3%", () => {
    expect(calc({ ...reg, saleProvenPayment: 1_000_000_000 }).acquisitionTax).toBe(30_000_000);
  });
  it("조정대상지역 지정 전 매매계약 보호(§13의2④)는 증여로 보는 매매에도 적용하고 확인 필요를 알린다", () => {
    const r = calc({ ...reg, contractDateBeforeRegulation: true, hasContractDepositProof: true, saleContractDate: "2025-01-02", regulationDesignationDate: "2025-10-16" });
    expect(r.acquisitionTax).toBe(35_000_000);
    expect(has(r, "지정고시일 이전 매매계약")).toBe(true);
  });
});

describe("2025.12.31. 이전 취득 — 증명된 금액만 유상", () => {
  it("2024년 거래금액 기준 분리(조세심판원 2024지1090)", () => {
    const r = calc({ balancePaymentDate: "2024-03-01", saleProvenPayment: 400_000_000 });
    expect(r.familySaleOutcome).toBe("split");
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousTaxBase: 400_000_000, onerousTax: 12_000_000, gratuitousTaxBase: 600_000_000, gratuitousTax: 21_000_000 });
    expect(r.totalTax).toBe(36_000_000);
    expect(r.warnings.join()).not.toContain("부담부증여:");
  });
  it("시행일 경계 — 2025.12.31.은 분리, 2026.1.1.은 전체", () => {
    const p = { saleProvenPayment: 800_000_000 };
    expect(calc({ ...p, balancePaymentDate: "2025-12-31" }).familySaleOutcome).toBe("split");
    expect(calc({ ...p, balancePaymentDate: "2026-01-01" }).familySaleOutcome).toBe("onerous");
  });
  it("2023~2025년 저가 거래 — 전액 증명돼도 시가인정액과의 차액은 증여 + 확인 필요", () => {
    const r = calc({ balancePaymentDate: "2024-03-01", reportedPrice: 690_000_000, saleProvenPayment: 690_000_000 });
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousTaxBase: 690_000_000, gratuitousTaxBase: 310_000_000 });
    expect(has(r, "그 차액까지 유상취득으로 볼 수 있는지")).toBe(true);
  });
  it("2021년 1/2 지분 — 시가표준액 중 매매대금을 넘는 부분만 증여(2022지0753), 유상분 세율은 전체 주택 가액", () => {
    const r = calc({ balancePaymentDate: "2021-11-03", marketValue: undefined, standardValue: 400_000_000, reportedPrice: 311_000_000, saleProvenPayment: 311_000_000, acquisitionOwnershipShare: 0.5 });
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousTaxBase: 311_000_000, gratuitousTaxBase: 89_000_000 });
    // 전체 주택 8억원 → (8억 × 2/3억 − 3)% = 2.33%(소수 다섯째 자리 반올림)
    expect(r.burdenedGiftBreakdown!.onerousRate).toBeCloseTo(0.0233, 6);
  });
  it("2022년까지는 시가인정액을 과세표준으로 쓰지 않는다", () => {
    const r = calc({ balancePaymentDate: "2022-06-01", reportedPrice: 800_000_000 });
    expect([r.familySaleOutcome, r.taxBase]).toEqual(["gift", 800_000_000]);
  });
  it("전액 증명 + 시가 이상 거래면 전체 유상", () => {
    const r = calc({ balancePaymentDate: "2024-03-01", saleProvenPayment: 1_000_000_000 });
    expect([r.familySaleOutcome, r.totalTax]).toEqual(["onerous", 33_000_000]);
  });
  it("조정대상지역 2주택 — 유상분 8%, 증여분 12%", () => {
    const r = calc({ balancePaymentDate: "2024-03-01", saleProvenPayment: 400_000_000, isRegulatedArea: true, houseCountAfter: 2 });
    expect(r.acquisitionTax).toBe(32_000_000 + 72_000_000);
    expect(r.surchargeReason).toContain("배우자·직계존비속 매매");
  });
  it("2020.7.10. 이전 매매계약(부칙 제6조)이면 두 부분 모두 §13의2 미적용", () => {
    const r = calc({
      balancePaymentDate: "2020-12-01", marketValue: undefined, saleProvenPayment: 400_000_000, isRegulatedArea: true, houseCountAfter: 2,
      saleContractDate: "2020-07-01", hasContractDepositProof: true, ownedHouseAtSaleContract: true,
    });
    expect(r.burdenedGiftBreakdown).toMatchObject({ onerousSurcharged: false, gratuitousSurcharged: false });
  });
});

describe("생애최초 감면(지방세특례제한법 §36의3①)", () => {
  const first = { isFirstHome: true, reportedPrice: 1_000_000_000 };
  it("전체 유상이면 감면, 유상·증여가 섞이거나 전체 증여면 제외(2025방1605)", () => {
    expect(calc({ ...first, saleProvenPayment: 1_000_000_000 }).reductionAmount).toBe(2_000_000);
    expect(calc({ ...first, balancePaymentDate: "2024-03-01", saleProvenPayment: 400_000_000 }).reductionAmount).toBe(0);
    expect(calc(first).reductionAmount).toBe(0);
  });
});

describe("지분 환산 — 2026.6.1. 이후 취득은 전체 지분 기준 차액으로 3억원을 본다(영 §11의3 괄호 · §18의2 준용)", () => {
  // 1/2 지분 시가 8억원, 대가 6.4억원 → 차액 1.6억원(20%), 전체 지분 환산 3.2억원
  const share = { acquisitionOwnershipShare: 0.5, marketValue: 800_000_000, reportedPrice: 640_000_000, saleProvenPayment: 640_000_000 };
  it("§7⑪4호 단서", () => {
    expect(calc({ ...share, balancePaymentDate: "2026-05-31" }).familySaleOutcome).toBe("onerous");
    const r = calc({ ...share, balancePaymentDate: "2026-06-01" });
    expect(r.familySaleOutcome).toBe("gift");
    expect(has(r, "전체 지분으로 환산한 차액 320,000,000원")).toBe(true);
  });
  it("부당행위계산(§18의2) — 형제 등 다른 특수관계인도 같다", () => {
    // 1/2 지분 시가 40억원, 대가 38.4억원 → 차액 1.6억원(4%), 전체 지분 환산 3.2억원
    const rel = { saleSellerRelation: undefined, isRelatedParty: true, acquisitionOwnershipShare: 0.5, marketValue: 4_000_000_000, reportedPrice: 3_840_000_000 };
    expect(calc({ ...rel, balancePaymentDate: "2026-05-31" }).taxBase).toBe(3_840_000_000);
    expect(calc({ ...rel, balancePaymentDate: "2026-06-01" }).taxBase).toBe(4_000_000_000);
    expect(calc({ ...rel, acquisitionOwnershipShare: undefined, balancePaymentDate: "2026-06-01" }).taxBase).toBe(3_840_000_000);
  });
  it("지분율 소수 오차로 경계가 어긋나지 않는다", () => {
    expect(priceGap(190_000_000, 100_000_000, 0.3, "2026-06-01").comparedGap).toBe(300_000_000);
    expect(priceGap(189_999_999, 100_000_000, 0.3, "2026-06-01").comparedGap).toBeLessThan(300_000_000);
  });
});

describe("농어촌특별세 서민주택이 아닌 부분 — 분리 매매도 유상분 몫을 따로 받는다", () => {
  const base = { natHousingKind: "single_family" as const, natHousingLandOverRatio: true, natHousingNonScaleTaxBase: 300_000_000 };
  it("분리면 유상분 몫 필수, 전체 증여면 한 칸", () => {
    const split = { ...base, balancePaymentDate: "2024-03-01", saleProvenPayment: 400_000_000 };
    expect(() => calc(split)).toThrow(/유상분 몫/);
    // (2%) × 3억원 × 10%
    expect(calc({ ...split, natHousingNonScaleOnerousTaxBase: 100_000_000 }).ruralSpecialTax).toBe(600_000);
    expect(calc(base).ruralSpecialTax).toBe(600_000);
  });
});

it("취득일을 넘기지 않으면 잔금일·등기일 중 빠른 날로 판정한다", () => {
  const p = { ...HOUSE, saleProvenPayment: 800_000_000, balancePaymentDate: "2026-01-10", registrationDate: "2025-12-20" };
  expect(resolveFamilySale(p)?.outcome).toBe("split");
});
