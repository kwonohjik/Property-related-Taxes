/**
 * 민간임대사업자 취득세 감면 — 취득일 연혁 게이트 anchor (계획서 §8 #11·#12·#15·#18~#22·#25)
 * 단일 소스: lib/tax-engine/acquisition-private-rental-era.ts
 */
import { describe, it, expect } from "vitest";
import { rentalBuy } from "../_helpers/private-rental";
import { resolveRentalRegime } from "../../../lib/tax-engine/acquisition-private-rental-era";

describe("resolveRentalRegime — 경계 당일은 새 체계", () => {
  it("조문 이동 2025-01-01", () => {
    expect(resolveRentalRegime("2024-12-31").provision).toBe("sec31");
    expect(resolveRentalRegime("2025-01-01").provision).toBe("sec31_3");
  });
  it("등록 기한 2012-01-01 (30일 → 60일)", () => {
    expect(resolveRentalRegime("2011-12-31").registrationDays).toBe(30);
    expect(resolveRentalRegime("2012-01-01").registrationDays).toBe(60);
  });
  it("판정 범위 2011-01-01 ~ 2027-12-31", () => {
    expect(resolveRentalRegime("2010-12-31").outOfRange).toBe("before_2011");
    expect(resolveRentalRegime("2011-01-01").outOfRange).toBeUndefined();
    expect(resolveRentalRegime("2027-12-31").outOfRange).toBeUndefined();
    expect(resolveRentalRegime("2028-01-01").outOfRange).toBe("sunset");
  });
  it("장기임대 경감률 2016-01-01 (25% → 50%)", () => {
    expect(resolveRentalRegime("2015-12-31").longTermRate).toBe(0.25);
    expect(resolveRentalRegime("2016-01-01").longTermRate).toBe(0.5);
  });
});

describe("장기임대 경감률 (60㎡ 초과 85㎡ 이하 · 20호)", () => {
  const long = { areaSqm: 70, rentalLongTerm20Units: true, rentalInHousingTradeReportArea: false } as const;
  it("#11 2015-06 V=3억 → 25% = 750,000", () => {
    // 2015.7.24. 전이라 주택거래신고지역 아님을 입력 · 3억 한도는 2020.8.12.부터라 해당 없음
    const r = rentalBuy(300_000_000, "2015-06-10", long);
    expect(r.acquisitionTax).toBe(3_000_000);
    expect(r.reductionAmount).toBe(750_000);
    expect(r.localEducationTaxReduction).toBe(75_000);
  });
  it("#12 2018-06 V=5억 → 50% = 2,500,000 (한도 없음 — 2020.8.12. 전)", () => {
    const r = rentalBuy(500_000_000, "2018-06-10", { ...long, isMetropolitanRegion: true });
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.reductionAmount).toBe(2_500_000);
  });
});

describe("대상 구분 시행일", () => {
  const office = { propertyType: "building", areaSqm: 50, rentalUnitKind: "officetel", rentalInHousingTradeReportArea: false } as const;
  it("#15 오피스텔 2012-03 → 0 (추가 전: 2012.4.27.)", () => {
    expect(rentalBuy(200_000_000, "2012-03-10", office).reductionAmount).toBe(0);
  });
  it("#15 오피스텔 2012-06 → 면제 전액 8,000,000 (§177의2는 2018.1.1.부터라 아직 없음)", () => {
    const r = rentalBuy(200_000_000, "2012-06-10", office);
    expect(r.reductionAmount).toBe(8_000_000);
    expect(r.privateRentalDetail?.minTaxApplied).toBe(false);
  });
  it("#16 임대형기숙사 2024-06 → 0 (2025.1.1. 신설)", () => {
    const r = rentalBuy(200_000_000, "2024-06-10", { propertyType: "building", rentalUnitKind: "dormitory", areaSqm: undefined });
    expect(r.reductionAmount).toBe(0);
  });
});

describe("토지 (① 가목) — 2022.1.1. 이후 취득", () => {
  const land = (date: string, regDate: string, permit: string) =>
    rentalBuy(200_000_000, date, {
      propertyType: "land", rentalUnitKind: "other_multi_unit", rentalPermitDate: permit, rentalRegistrationDate: regDate, rentalFirstFromBuilder: undefined,
    });
  it("#18 2025-06 취득 · 허가 후 60일 이내 등록 → 감면 (토지 4% = 8,000,000 → 85% 6,800,000 · 면적은 건축할 전용면적 기준 V-5 고지)", () => {
    const r = land("2025-06-10", "2025-08-01", "2025-07-01");
    expect(r.acquisitionTax).toBe(8_000_000);
    expect(r.reductionAmount).toBe(6_800_000);
    // V-5 — §31의3①1호 가목 「…을 건축하기 위하여 토지를 취득하는 경우」 문언 근거
    expect(r.warnings.join(" ")).toContain("§31의3①1호 가목");
    expect(r.warnings.join(" ")).not.toContain("§31①은 토지의 감면율을 따로 정하지 않아");
  });
  it("2023-06 취득(§31①) 토지 → 감면 + §31①은 토지 감면율 규정 없음 확인 필요 고지", () => {
    const r = land("2023-06-10", "2023-08-01", "2023-07-01");
    expect(r.reductionAmount).toBe(6_800_000);
    expect(r.warnings.join(" ")).toContain("§31①은 토지의 감면율을 따로 정하지 않아 확인 필요");
    expect(r.warnings.join(" ")).toContain("2024지2062");
  });
  it("#18 2021-12-31 취득 → 2022.1.1. 전 토지 → 0 + 확인 필요", () => {
    const r = land("2021-12-31", "2022-01-20", "2022-01-10");
    expect(r.reductionAmount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("확인 필요");
  });
  it("토지 등록 기한 — 허가일 +60일 경계 안(통과) · 61일(불성립)", () => {
    // 허가 2025-07-01 + 60일 = 2025-08-30
    expect(land("2025-06-10", "2025-08-30", "2025-07-01").reductionAmount).toBe(6_800_000);
    expect(land("2025-06-10", "2025-08-31", "2025-07-01").reductionAmount).toBe(0);
  });
  it("토지 등록 기한 — 토지 취득일 +1년 6개월 경계", () => {
    // 취득 2025-06-10 + 18개월 = 2026-12-10 · 허가 2026-12-01 +60일은 그 뒤라 18개월이 먼저 걸린다
    expect(land("2025-06-10", "2026-12-10", "2026-12-01").reductionAmount).toBe(6_800_000);
    expect(land("2025-06-10", "2026-12-11", "2026-12-01").reductionAmount).toBe(0);
  });
  it("허가일 미입력 → 불성립 + 사유", () => {
    const r = rentalBuy(200_000_000, "2025-06-10", { propertyType: "land", rentalUnitKind: "other_multi_unit", rentalPermitDate: undefined });
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("사업계획승인");
  });
});

describe("등록 유형 제외 (2022.1.1. 이후 취득)", () => {
  it("#19 ② 아파트 장기일반 · 등록 신청 2020-08-01 · 2023-03 취득 → 0 (2020.7.11. 이후 신청 아파트 매입임대)", () => {
    const r = rentalBuy(200_000_000, "2023-03-10", { rentalRegistrationType: "long_general", rentalUnitKind: "apartment", rentalRegistrationApplyDate: "2020-08-01" });
    expect(r.reductionAmount).toBe(0);
  });
  it("#19 같은 조건 공공지원 → 감면 2,000,000", () => {
    const r = rentalBuy(200_000_000, "2023-03-10", { rentalRegistrationType: "public_support", rentalUnitKind: "apartment", rentalRegistrationApplyDate: "2020-08-01" });
    expect(r.reductionAmount).toBe(2_000_000);
  });
  it("#19′ 장기일반 아파트 · 신청 2020-07-10 → 제외 아님 (2020.7.11. 전)", () => {
    const r = rentalBuy(200_000_000, "2023-03-10", { rentalRegistrationType: "long_general", rentalUnitKind: "apartment", rentalRegistrationApplyDate: "2020-07-10" });
    expect(r.reductionAmount).toBe(2_000_000);
  });
  it("#19″ 장기일반 아파트 · 신청일 미입력 → 불성립 + 사유", () => {
    const r = rentalBuy(200_000_000, "2023-03-10", { rentalRegistrationType: "long_general", rentalUnitKind: "apartment" });
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("신청일");
  });
  it("#20 단기 등록 2021-06 → 감면 · 2022-06 → 0 · 단기 변경 신고도 2022년 이후 제외", () => {
    expect(rentalBuy(200_000_000, "2021-06-10", { rentalRegistrationType: "short_term", rentalInHousingTradeReportArea: false }).reductionAmount).toBe(2_000_000);
    expect(rentalBuy(200_000_000, "2022-06-10", { rentalRegistrationType: "short_term" }).reductionAmount).toBe(0);
    expect(rentalBuy(200_000_000, "2022-06-10", { rentalRegistrationType: "short_converted" }).reductionAmount).toBe(0);
  });
});

describe("등록 기한 · 주택거래신고지역 · 일몰", () => {
  const reg45 = (date: string, reg: string) => rentalBuy(200_000_000, date, { rentalRegistrationDate: reg, rentalInHousingTradeReportArea: false });
  it("#21 2011-06 취득 · 등록 45일 뒤 → 0 (30일 초과)", () => {
    expect(reg45("2011-06-10", "2011-07-25").reductionAmount).toBe(0);
  });
  it("#21 2012-06 취득 · 같은 45일 → 감면 (60일 이내)", () => {
    expect(reg45("2012-06-10", "2012-07-25").reductionAmount).toBe(2_000_000);
  });
  it("등록 기한 경계 — 60일째 통과 · 61일째 불성립 (2025-06-10 + 60일 = 2025-08-09)", () => {
    expect(reg45("2025-06-10", "2025-08-09").reductionAmount).toBe(2_000_000);
    expect(reg45("2025-06-10", "2025-08-10").reductionAmount).toBe(0);
  });
  it("#22 ② 2014-06 주택거래신고지역 → 0", () => {
    expect(rentalBuy(200_000_000, "2014-06-10", { rentalInHousingTradeReportArea: true }).reductionAmount).toBe(0);
  });
  it("2015-07-24 취득은 주택거래신고지역 제외 적용 안 함", () => {
    expect(rentalBuy(200_000_000, "2015-07-24", { rentalInHousingTradeReportArea: true }).reductionAmount).toBe(2_000_000);
  });
  it("2011-01-01 전 취득 → 0 + 확인 필요 고지", () => {
    const r = rentalBuy(200_000_000, "2010-12-31", { rentalInHousingTradeReportArea: false });
    expect(r.reductionAmount).toBe(0);
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("확인 필요");
  });
  it("#25 2027-12-31 취득은 감면 · 2028-01-01 취득은 일몰 → 0", () => {
    expect(rentalBuy(200_000_000, "2027-12-31").reductionAmount).toBe(2_000_000);
    expect(rentalBuy(200_000_000, "2028-01-01").reductionAmount).toBe(0);
  });
});

describe("농특세 비과세 시점 (농특세령 §4⑦5호 — §31의3 추가 영 제35360호 부칙 제2조③: 2025.1.1. 감면분부터)", () => {
  it("2025-01-15 취득 · 국민주택규모 이하 주택(55㎡) → 감면분 농특세 0", () => {
    const r = rentalBuy(150_000_000, "2025-01-15");
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
  });
  it("2025-01-15 취득 · 오피스텔(주택 아님) → 부칙 소급으로 감면분 농특세 비과세 · 근거 §4⑦5호", () => {
    // 영 제35360호(2025.2.28.) 부칙 제2조③ — 법률 제20632호 시행(2025.1.1.) 이후 감면분부터 적용 → 2025.1.1.~2.27. 공백 없음
    const r = rentalBuy(200_000_000, "2025-01-15", { propertyType: "building", areaSqm: 50, rentalUnitKind: "officetel" });
    expect(r.reductionAmount).toBe(6_800_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.legalBasis).toContain("농어촌특별세법 시행령 §4⑦5호");
    expect(r.warnings.join(" ")).not.toContain("감면분 농어촌특별세 부과");
  });
  it("2025-02-28 취득 · 오피스텔 → 감면분 농특세 비과세", () => {
    const r = rentalBuy(200_000_000, "2025-02-28", { propertyType: "building", areaSqm: 50, rentalUnitKind: "officetel" });
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
  });
  it("2024-06-15 취득(§31②) · 오피스텔 → 감면분 농특세 비과세", () => {
    const r = rentalBuy(200_000_000, "2024-06-15", { propertyType: "building", areaSqm: 50, rentalUnitKind: "officetel" });
    expect(r.reductionAmount).toBeGreaterThan(0);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
  });
});
