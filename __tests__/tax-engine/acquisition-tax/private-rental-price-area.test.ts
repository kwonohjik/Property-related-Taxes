/**
 * 민간임대사업자 취득세 감면 — 가액 한도(3억/6억)·전용면적·대상 구분 anchor (계획서 §8 #4~#10·#13·#14·#16·#24)
 *
 * 법률 제17474호(2020.8.12. 시행) §31② — 「지방세법」 취득 당시의 가액 3억원(수도권 6억원) 초과 제외, ② 분양 경로만.
 * 3억 정확히는 「초과」가 아니라 감면 대상. 감면율: 60㎡ 이하 면제(→ §177의2 85%) · 60㎡ 초과 85㎡ 이하 + 20호 이상 50%.
 * 지방교육세 = 취득세 감면율 연동 · 감면분 농특세 비과세(비과세 후 6호 재산정은 #14).
 */
import { describe, it, expect } from "vitest";
import { rentalBuy } from "../_helpers/private-rental";

const D = "2025-06-10";

describe("가액 한도 — 3억(비수도권) · 6억(수도권)", () => {
  it("#4 V=3억 → 3억 정확히는 대상 · 취득세 3,000,000 → 85% 2,550,000", () => {
    const r = rentalBuy(300_000_000, D);
    expect(r.acquisitionTax).toBe(3_000_000);
    expect(r.reductionAmount).toBe(2_550_000);
    expect(r.localEducationTaxReduction).toBe(255_000);
  });

  it("#5 V=300,001,000 → 3억 초과 제외 → 0 + 사유", () => {
    const r = rentalBuy(300_001_000, D);
    expect(r.reductionAmount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("3억원");
  });

  it("#6 수도권 V=5억 → 6억 한도 안 → 취득세 5,000,000 → 85% 4,250,000", () => {
    const r = rentalBuy(500_000_000, D, { isMetropolitanRegion: true });
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.reductionAmount).toBe(4_250_000);
  });

  it("#7 수도권 V=600,001,000 → 6억 초과 제외 → 0", () => {
    const r = rentalBuy(600_001_000, D, { isMetropolitanRegion: true });
    expect(r.reductionAmount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("6억원");
  });

  it("#8 V=4억 · 수도권 여부 미입력 → 감면 불성립 + 수도권 입력 사유 (차단은 ⑧ 몫)", () => {
    const r = rentalBuy(400_000_000, D, { isMetropolitanRegion: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("수도권");
  });

  it("#8′ V=3억 이하면 수도권 미입력이어도 한도 판정 불필요 → 감면", () => {
    const r = rentalBuy(250_000_000, D, { isMetropolitanRegion: undefined });
    expect(r.reductionAmount).toBeGreaterThan(0);
  });

  it("#13 V=3.5억 · 2020-08-11 취득 → 한도 신설 전 → 85% 2,975,000 (지방교육세 350,000×85% = 297,500)", () => {
    const r = rentalBuy(350_000_000, "2020-08-11", { rentalInHousingTradeReportArea: false });
    expect(r.acquisitionTax).toBe(3_500_000);
    expect(r.reductionAmount).toBe(2_975_000);
    expect(r.localEducationTaxReduction).toBe(297_500);
  });

  it("#13 V=3.5억 · 2020-08-12 취득 → 3억 초과 제외 → 감면 0", () => {
    const r = rentalBuy(350_000_000, "2020-08-12", { rentalInHousingTradeReportArea: false });
    expect(r.reductionAmount).toBe(0);
    expect(r.reductionType).toBeUndefined();
  });

  it("건축(①) 경로는 가액 한도 없음 — #17과 같은 취지: 건축 경로 4억도 감면", () => {
    const r = rentalBuy(400_000_000, D, { acquisitionCause: "new_construction", constructionCost: 400_000_000, usageApprovalDate: D, isMetropolitanRegion: undefined });
    expect(r.privateRentalDetail?.path).toBe("build");
    expect(r.privateRentalDetail?.isEligible).toBe(true);
  });
});

describe("전용면적 · 장기임대 20호", () => {
  it("#9 70㎡ 20호 이상 · V=3억 → 50% 경감 1,500,000 (§177의2 대상 아님 — 면제가 아니다) · 지방교육세 150,000", () => {
    const r = rentalBuy(300_000_000, D, { areaSqm: 70, rentalLongTerm20Units: true });
    expect(r.reductionAmount).toBe(1_500_000);
    expect(r.privateRentalDetail?.tier).toBe("half");
    expect(r.privateRentalDetail?.minTaxApplied).toBe(false);
    expect(r.localEducationTaxReduction).toBe(150_000);
    // V-6 — 「추가로 취득한 결과로 20호 이상을 보유하게 되었을 때에는 그 20호부터 초과분까지를 포함」
    expect(r.warnings.join(" ")).toContain("20호째부터 초과분까지만 경감 대상");
  });

  it("#10 70㎡ 20호 미만 → 0", () => {
    const r = rentalBuy(300_000_000, D, { areaSqm: 70, rentalLongTerm20Units: false });
    expect(r.reductionAmount).toBe(0);
  });

  it("60㎡ 정확히는 면제 · 60.01㎡는 20호 요건 필요", () => {
    expect(rentalBuy(150_000_000, D, { areaSqm: 60 }).reductionAmount).toBe(1_500_000);
    expect(rentalBuy(150_000_000, D, { areaSqm: 60.01, rentalLongTerm20Units: false }).reductionAmount).toBe(0);
  });

  it("85㎡ 정확히는 50% · 85.01㎡는 제외", () => {
    expect(rentalBuy(150_000_000, D, { areaSqm: 85, rentalLongTerm20Units: true }).reductionAmount).toBe(750_000);
    expect(rentalBuy(150_000_000, D, { areaSqm: 85.01, rentalLongTerm20Units: true }).reductionAmount).toBe(0);
  });

  it("전용면적 미입력 → 감면 불성립 + 사유", () => {
    const r = rentalBuy(150_000_000, D, { areaSqm: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("전용면적");
  });
});

describe("오피스텔 · 임대형기숙사 · 농특세 6호 재산정", () => {
  it("#14 오피스텔 50㎡ (건축물 4%) · V=2억 → 취득세 8,000,000 → 85% 6,800,000", () => {
    const r = rentalBuy(200_000_000, D, { propertyType: "building", areaSqm: 50, rentalUnitKind: "officetel" });
    expect(r.acquisitionTax).toBe(8_000_000);
    expect(r.reductionAmount).toBe(6_800_000);
    // 지방교육세 800,000 × 85% = 680,000
    expect(r.localEducationTaxReduction).toBe(680_000);
    // 농특세(6호): 과세표준 R = 8,000,000 − 4,000,000(2% 기준) = 4,000,000 → 400,000
    //   감면 후 R′ = 4,000,000 − 85% = 600,000 → 60,000 → 재산정 감면 340,000
    expect(r.ruralSpecialTax).toBe(400_000);
    expect(r.ruralSpecialTaxReduction).toBe(340_000);
    // 납부 = 1,200,000 + 120,000 + 60,000
    expect(r.totalTaxAfterReduction).toBe(1_380_000);
  });

  it("오피스텔 신축(건축 경로)은 대상 아님 — 최초 분양·유상거래만", () => {
    const r = rentalBuy(200_000_000, D, { propertyType: "building", acquisitionCause: "new_construction", constructionCost: 200_000_000, usageApprovalDate: D, rentalUnitKind: "officetel" });
    expect(r.privateRentalDetail?.isEligible).toBe(false);
  });

  it("#16 임대형기숙사 2025-06 V=2억 → 면적 무관 면제 → 85% 6,800,000", () => {
    const r = rentalBuy(200_000_000, D, { propertyType: "building", rentalUnitKind: "dormitory", areaSqm: undefined });
    expect(r.reductionAmount).toBe(6_800_000);
  });
});

describe("§180 중복배제 — 후보 max (#24)", () => {
  it("#24 생애최초와 동시 → 큰 감면 1건만 (합산 아님)", () => {
    const r = rentalBuy(500_000_000, D, { isMetropolitanRegion: true, isFirstHome: true, isMetropolitan: true });
    expect(r.reductionType).toBe("private_rental");
    // 민간임대 85% = 4,250,000 > 생애최초 한도 200만원 — 합산(6,250,000)이 아니라 max
    expect(r.reductionAmount).toBe(4_250_000);
  });
});
