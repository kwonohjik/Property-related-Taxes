/**
 * anchor: 취득세 추징·요건 안내 (B-9) — 세액 불변
 *
 * 법령(KoreanLaw MCP, 2027-01-01 시행본):
 *  - 지특법 §177②(법률 제22178호, 부칙 §15: 시행 이후 취득분) — 취득 후 5년 이내 골프장·고급주택·고급오락장·고급선박이 되면 감면분 추징
 *  - 지방세법 §15①3호 단서(제22177호, 부칙 §7) — 법인세법 §44② 합병(§44③ 제외)은 합병등기일부터 3년 이내 §44의3③ 사유 시 특례 배제
 *  - 지특법 §31의3②(제22178호, 부칙 §4)·영 §13의2① — 건축주가 임대주택에 대해 체결한 임대차의 임차인 입주는 「입주한 사실」에서 제외
 *  - 지특령 §3①3호·⑨ — 농식품부 고시 금액(고시 제2026-89호, 2026.11.13. 시행: 4,700만원)
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const farm = (balancePaymentDate: string, x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "land_farmland", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 200_000_000,
    balancePaymentDate, isRegulatedArea: false, isSelfCultivatedFarmer: true, farmlandOutsideUrbanArea: true,
    nonFarmIncomeBelowLimit: true, existingFarmlandArea: 0, farmingYears: 5, farmlandArea: 3000, farmlandLocationDistance: 10, ...x,
  } as AcquisitionTaxInput);
const text = (r: ReturnType<typeof calcAcquisitionTax>) =>
  [...r.warnings, ...(r.selfCultivationReductionDetail?.warnings ?? [])].join(" / ");
const count177 = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.filter((w) => w.includes("§177②")).length;

describe("A9-1 §177② 감면분 추징 안내", () => {
  it("2026-12-31 없음 / 2027-01-01 한 번, 세액은 같다", () => {
    const before = farm("2026-12-31");
    const after = farm("2027-01-01");
    expect([before.reductionAmount, after.reductionAmount]).toEqual([3_000_000, 3_000_000]);
    expect(after.totalTax).toBe(before.totalTax);
    expect([count177(before), count177(after)]).toEqual([0, 1]);
  });
  it("감면이 없으면 안내하지 않는다", () => {
    expect(count177(farm("2027-01-01", { isSelfCultivatedFarmer: false }))).toBe(0);
  });
});

describe("A9-2 §15①3호 합병 특례의 3년 사후 사유 안내", () => {
  const merge = (balancePaymentDate: string, specialRateType?: "corp_merger") =>
    calcAcquisitionTax({
      propertyType: "building", acquisitionCause: "purchase", acquiredBy: "corporation", reportedPrice: 1_000_000_000,
      balancePaymentDate, specialRateType,
    } as AcquisitionTaxInput);
  it.each(["2026-12-31", "2027-01-01", "2027-03-02"])("%s — 본세 20,000,000 + 3년 안내", (date) => {
    const r = merge(date, "corp_merger");
    expect(r.acquisitionTax).toBe(20_000_000);
    const w = r.warnings.join(" / ");
    expect(w).toContain("합병등기일부터 3년 이내");
    expect(w).toContain("§44③");
  });
  it("특례를 고르지 않으면 안내하지 않는다", () => {
    expect(merge("2027-03-02").warnings.join()).not.toContain("합병등기일부터 3년 이내");
  });
});

describe("A9-3 농업 외 소득 기준 금액", () => {
  it("2026-11-12 는 3,700만원 / 11-13~12-31 은 확인 필요 / 2027-01-01 은 4,700만원", () => {
    expect(text(farm("2026-11-12"))).not.toContain("4,700만원");
    const gap = text(farm("2026-12-31"));
    expect(gap).toContain("2026.11.13. 삭제");
    expect(gap).toContain("4,700만원");
    expect(gap).toContain("확인 필요");
    const now = text(farm("2027-01-01"));
    expect(now).toContain("4,700만원");
    expect(now).toContain("제2026-89호");
    expect(now).not.toContain("3,700만원");
    expect(farm("2027-01-01").reductionAmount).toBe(3_000_000);
  });
});

describe("§31의3② 임차인 입주 예외", () => {
  const rental = (balancePaymentDate: string) =>
    calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 200_000_000, areaSqm: 59,
      balancePaymentDate, isPrivateRentalReduction: true, rentalFirstFromBuilder: false,
      rentalRegistrationDate: balancePaymentDate, rentalRegistrationType: "long_general", rentalUnitKind: "apartment",
    } as AcquisitionTaxInput);
  const said = (r: ReturnType<typeof calcAcquisitionTax>) => JSON.stringify(r);
  it("2026-12-31 예외 문구 없음 / 2027-01-01 있음", () => {
    expect(said(rental("2026-12-31"))).toContain("입주한 사실이 없는");
    expect(said(rental("2026-12-31"))).not.toContain("임차인이 입주한 사실은 제외");
    expect(said(rental("2027-01-01"))).toContain("임차인이 입주한 사실은 제외");
  });
});

describe("§92의4 성실신고확인 세액공제 예고(부칙 제22178호 §14) — 계산 미반영", () => {
  const hit = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.filter((w) => w.includes("§92의4")).length;
  it("2027-06-30 없음 / 2027-07-01 한 번", () => {
    expect([hit(farm("2027-06-30")), hit(farm("2027-07-01"))]).toEqual([0, 1]);
    expect(farm("2027-07-01").totalTax).toBe(farm("2027-06-30").totalTax);
  });
});
