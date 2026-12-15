/**
 * 2020.8.12. 전 취득 — §13의2 미적용 anchor (계획: docs/00-pm/acquisition-pre-17473-era.plan.md PR-1)
 *
 * §13의2(①유상 다주택·법인 · ②무상 · ③사치성 중복)는 법률 제17473호(2020.8.12. 시행) 신설이고
 * 같은 법 부칙 제2조 「이 법 시행 이후 납세의무가 성립하는 분부터 적용」 — 취득세 납세의무 성립 =
 * 취득하는 때(지방세기본법 §34①1호) = §20 취득일. 종전에는 원인 무관하게 §13의2를 적용했고
 * 「2020.8.12. 전」 경고는 매매에서만 나왔다.
 *
 * 기대값은 같은 입력에서 중과가 걸리지 않는 경로(비조정·1주택·부칙 제6조 경로)를 실측한 값이다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const calc = (x: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquiredBy: "individual",
    isRegulatedArea: true,
    ...x,
  } as AcquisitionTaxInput);

const gift = (d: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calc({ acquisitionCause: "gift", marketValue: 500_000_000, standardValue: 500_000_000, contractDate: d, houseCountAfter: 2, ...x });
const onerous = (cause: string, d: string, n: number, x: Partial<AcquisitionTaxInput> = {}) =>
  calc({ acquisitionCause: cause as AcquisitionTaxInput["acquisitionCause"], reportedPrice: 500_000_000, balancePaymentDate: d, houseCountAfter: n, ...x });
const METRO_CORP = { acquiredBy: "corporation", isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true } as const;

const allNotes = (r: ReturnType<typeof calc>) => [...r.warnings, ...(r.surchargeDetail?.surchargeExceptions ?? [])].join(" ");

describe("증여·기부 — 2020.8.12. 전이면 §13의2② 12% 대신 §11①2호 3.5%", () => {
  it.each(["2019-06-01", "2020-03-01", "2020-08-11"])("증여 %s → 3.5% 20,000,000", (d) => {
    const r = gift(d);
    expect(r.isSurcharged).toBe(false);
    expect(r.appliedRate).toBe(0.035);
    expect(r.totalTax).toBe(20_000_000);
  });

  it("시행일 당일 2020-08-12 증여 → 현행 12% 67,000,000 (경계)", () => {
    const r = gift("2020-08-12");
    expect(r.appliedRate).toBe(0.12);
    expect(r.totalTax).toBe(67_000_000);
  });

  it("기부 2019-06-01 → 3.5% 20,000,000", () => {
    const r = gift("2019-06-01", { acquisitionCause: "donation" });
    expect(r.appliedRate).toBe(0.035);
    expect(r.totalTax).toBe(20_000_000);
  });

  it("증여에도 「2020.8.12. 전」 고지 + 부칙 제2조 근거가 붙고, 「현행 규정으로 계산」 문구는 없다", () => {
    const r = gift("2020-03-01");
    const notes = allNotes(r);
    expect(notes).toContain("2020.8.12. 전");
    expect(notes).not.toContain("현행 규정으로 계산");
    expect(r.legalBasis).toContain("지방세법 법률 제17473호 부칙 제2조");
  });

  it("고급주택 증여 2020-03-01 → §13의2③ 없이 §13⑤만 11.5% 64,000,000", () => {
    const r = gift("2020-03-01", { isLuxuryProperty: true, luxuryType: "luxury_housing" });
    expect(r.appliedRate).toBe(0.115);
    expect(r.totalTax).toBe(64_000_000);
  });
});

describe("유상취득 — 2020.8.12. 전이면 §13의2① 대신 종전 규정", () => {
  it("매매 4주택 2020-03-01 → 종전 §11④2호 4% 23,000,000", () => {
    const r = onerous("purchase", "2020-03-01", 4);
    expect(r.appliedRate).toBe(0.04);
    expect(r.totalTax).toBe(23_000_000);
  });

  it("매매 4주택 2019-06-01 → 4주택 규정 시행(2020.1.1.) 전 → §11①8호 1% 6,500,000", () => {
    const r = onerous("purchase", "2019-06-01", 4);
    expect(r.appliedRate).toBe(0.01);
    expect(r.totalTax).toBe(6_500_000);
  });

  it("교환 4주택 2020-03-01 → 4% 23,000,000", () => {
    const r = onerous("exchange", "2020-03-01", 4);
    expect(r.appliedRate).toBe(0.04);
    expect(r.totalTax).toBe(23_000_000);
  });

  it.each(["auction", "in_kind_investment"])("%s 3주택 2020-03-01 → 1% 6,500,000", (cause) => {
    const r = onerous(cause, "2020-03-01", 3);
    expect(r.isSurcharged).toBe(false);
    expect(r.appliedRate).toBe(0.01);
    expect(r.totalTax).toBe(6_500_000);
  });

  it("교환에도 「2020.8.12. 전」 고지", () => {
    expect(allNotes(onerous("exchange", "2020-03-01", 4))).toContain("2020.8.12. 전");
  });
});

describe("부담부증여 — 유상분·무상분 모두 §13의2 미적용", () => {
  it("3주택 채무 2억 2020-03-01 → 유상 1% · 무상 3.5% · 14,600,000", () => {
    const r = calc({
      acquisitionCause: "burdened_gift",
      marketValue: 500_000_000,
      standardValue: 500_000_000,
      encumbrance: 200_000_000,
      giftorRelation: "other",
      contractDate: "2020-03-01",
      houseCountAfter: 3,
    });
    expect(r.burdenedGiftBreakdown?.onerousRate).toBe(0.01);
    expect(r.burdenedGiftBreakdown?.gratuitousRate).toBe(0.035);
    expect(r.burdenedGiftBreakdown?.onerousSurcharged).toBe(false);
    expect(r.burdenedGiftBreakdown?.gratuitousSurcharged).toBe(false);
    expect(r.isSurcharged).toBe(false);
    expect(r.totalTax).toBe(14_600_000);
  });
});

describe("부담부증여 유상분 — 종전 §11④2호 4주택 4%는 2020.1.1.~8.11. 취득분만", () => {
  const bg = (d: string) =>
    calc({
      acquisitionCause: "burdened_gift",
      marketValue: 500_000_000,
      standardValue: 500_000_000,
      encumbrance: 200_000_000,
      giftorRelation: "other",
      contractDate: d,
      houseCountAfter: 4,
    });
  it("4주택 2020-03-01 → 유상 4% · 무상 3.5%", () => {
    const r = bg("2020-03-01");
    expect(r.burdenedGiftBreakdown?.onerousRate).toBe(0.04);
    expect(r.burdenedGiftBreakdown?.gratuitousRate).toBe(0.035);
  });
  it("4주택 2019-06-01 → 유상 1% · 무상 3.5%", () => {
    const r = bg("2019-06-01");
    expect(r.burdenedGiftBreakdown?.onerousRate).toBe(0.01);
    expect(r.burdenedGiftBreakdown?.gratuitousRate).toBe(0.035);
  });
});

describe("법인 — 2020.8.12. 전이면 §13의2①1호 12% 대신 종전 §13②", () => {
  it("대도시 법인 매매 2020-03-01 → 표준세율 + 4% = 5% 29,500,000 (세율은 부칙 제6조 경로와 같고 교육세만 가목)", () => {
    const r = onerous("purchase", "2020-03-01", 1, METRO_CORP);
    expect(r.appliedRate).toBe(0.05);
    // 지방교육세: §151①1가 단서(법인 §11①8호 주택 → 나목)는 법률 제17473호가 넣었고 같은 법 부칙 제2조로
    //   2020.8.12. 이후 납세의무 성립분부터다 → 그 전 취득은 가목 = 본문(5억 × 1% × 50% × 20% = 500,000) × 300%.
    //   부칙 제6조 경로(2020.8.12. 이후 취득)는 그 단서가 시행 중이라 나목 2,000,000(transitional-17473-e6).
    expect(r.localEducationTax).toBe(1_500_000);
    expect(r.totalTax).toBe(29_500_000);
  });

  it("비대도시 법인 매매 2020-03-01 → 1% 6,500,000", () => {
    const r = onerous("purchase", "2020-03-01", 1, { acquiredBy: "corporation" });
    expect(r.appliedRate).toBe(0.01);
    expect(r.totalTax).toBe(6_500_000);
  });

  it("대도시 법인 증여 2020-03-01 → 종전 §13② 본문 3.5% × 3 − 4% = 6.5% (본세 32,500,000)", () => {
    const r = gift("2020-03-01", METRO_CORP);
    expect(r.appliedRate).toBe(0.065);
    expect(r.acquisitionTax).toBe(32_500_000);
    // 지방교육세 §151①1가(§11①8호 주택 아님): (3.5% − 2%) × 20% × 300% = 4,500,000
    expect(r.localEducationTax).toBe(4_500_000);
    // 농특세는 §13② 비주택과 같은 엔진 경로(R3-02 「2% + 중과분」)
    expect(r.totalTax).toBe(39_500_000);
  });
});

describe("경계일 — 4주택 4%는 2020.1.1.부터, §13의2는 2020.8.12.부터", () => {
  it.each([
    ["2019-12-31", 0.01, 6_500_000],
    ["2020-01-01", 0.04, 23_000_000],
    ["2020-08-11", 0.04, 23_000_000],
    ["2020-08-12", 0.12, 67_000_000],
  ] as const)("매매 4주택 %s → %s", (d, rate, total) => {
    const r = onerous("purchase", d, 4);
    expect(r.appliedRate).toBe(rate);
    expect(r.totalTax).toBe(total);
  });
});

describe("대도시 법인 부담부증여 2020-03-01 — 종전 §13② 부분별(리뷰 FAIL 회귀)", () => {
  it("유상분 1% + 4% = 5% · 무상분 3.5% × 3 − 4% = 6.5% · 합계 35,700,000", () => {
    const r = calc({
      ...METRO_CORP,
      acquisitionCause: "burdened_gift",
      marketValue: 500_000_000,
      standardValue: 500_000_000,
      encumbrance: 200_000_000,
      giftorRelation: "other",
      contractDate: "2020-03-01",
    });
    const b = r.burdenedGiftBreakdown;
    expect(b?.onerousRate).toBe(0.05);
    expect(b?.gratuitousRate).toBe(0.065);
    expect(r.acquisitionTax).toBe(29_500_000); // 2억 × 5% + 3억 × 6.5%
    // 교육세: 유상 가목 2억 × 1% × 50% × 20% × 300% = 600,000(2020.8.12. 전 취득 — §151①1가 단서 시행 전)
    //   · 무상 가목 (3.5% − 2%) × 20% × 300% × 3억 = 2,700,000
    expect(r.localEducationTax).toBe(3_300_000);
    expect(r.totalTax).toBe(35_500_000);
    expect(r.isSurcharged).toBe(true);
    expect(r.surchargeReason).toContain("대도시 법인 중과(종전 §13②)");
    expect(r.surchargeReason).not.toContain("0%");
  });
});

describe("§13의2 대상이 아닌 원인은 그대로", () => {
  it("상속 2019 3주택 → 2.8% 15,800,000 (2021과 같다)", () => {
    const a = calc({ acquisitionCause: "inheritance", standardValue: 500_000_000, balancePaymentDate: "2019-06-01", houseCountAfter: 3 });
    const b = calc({ acquisitionCause: "inheritance", standardValue: 500_000_000, balancePaymentDate: "2021-06-01", houseCountAfter: 3 });
    expect(a.totalTax).toBe(15_800_000);
    expect(b.totalTax).toBe(15_800_000);
  });

  it("신축 2019 → 2.8% 15,800,000", () => {
    const r = calc({ acquisitionCause: "new_construction", constructionCost: 500_000_000, usageApprovalDate: "2019-06-01", houseCountAfter: 3 });
    expect(r.totalTax).toBe(15_800_000);
  });
});

describe("결과 echo — pre17473Regime", () => {
  it("시행 전 취득 → before_enforcement · 부칙 제6조 → addenda_6 · 현행 → undefined", () => {
    expect(gift("2020-03-01").pre17473Regime).toBe("before_enforcement");
    expect(
      onerous("purchase", "2020-09-01", 4, { saleContractDate: "2020-07-01", hasContractDepositProof: true, ownedHouseAtSaleContract: true }).pre17473Regime
    ).toBe("addenda_6");
    expect(gift("2021-03-01").pre17473Regime).toBeUndefined();
  });
});
