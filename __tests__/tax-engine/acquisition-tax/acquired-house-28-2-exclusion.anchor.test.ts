/**
 * 취득세 갭 G3·G5 (2026-12-16)
 *
 * G3. 시행령 §28의2(주택 유상거래 취득 중과세의 예외)는 「법 제13조의2제1항을 적용할 때」 열거된 주택을 중과세
 *     대상으로 보지 않는다. 엔진은 취득 주택 자체의 예외를 1호(저가)·17호(미분양)만 봤다 — 공공지원민간임대
 *     공급용(5호)·가정어린이집(6호)·멸실 목적(8호)·금융기관 채권변제(10호)·사원임대(12호) 등을 사는 법인도 12%였다.
 *     호마다 신설 개정령 적용례가 달라 그 전 취득에는 적용하지 않는다(DRF 버전 대조 — legal-codes 표).
 * G5. 보유 주택 수 제외(§28의4⑥1호)는 §28의2 1·3·4·5·6·8·9·11·12·17·18호만 인용한다 — 10호(채권변제)는
 *     2020.8.12. 시행본 §28의4⑤부터 없다. 엔진은 보유 주택의 `isCreditorAcquisition`을 근거 없이 뺐다.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { getExclusionReasonsForHouse } from "@/lib/tax-engine/house-count/exclusions";
import { ACQUISITION_28_2 } from "@/lib/tax-engine/legal-codes";
import { assessAcquiredHouseExclusion } from "@/lib/tax-engine/acquisition-surcharge/acquired-house-exclusion";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import type { OwnedHouseInfo } from "@/lib/tax-engine/house-count/types";

// 비조정 · 수도권 외 · 전용 59㎡(농특세 비과세) 법인 1주택
const BASE: Partial<AcquisitionTaxInput> = {
  propertyType: "housing",
  acquiredBy: "corporation",
  houseCountAfter: 1,
  isRegulatedArea: false,
  areaSqm: 59,
  isMetropolitanRegion: false,
  giftRelation: "other",
};
const purchase = (date: string, value = 500_000_000): Partial<AcquisitionTaxInput> => ({
  acquisitionCause: "purchase",
  reportedPrice: value,
  standardValue: value,
  wholeHouseStandardValue: value,
  contractDate: date,
  balancePaymentDate: date,
});
const calc = (x: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...BASE, ...x } as AcquisitionTaxInput);
const hasEx = (r: ReturnType<typeof calc>, ho: string) =>
  (r.surchargeDetail?.surchargeExceptions ?? []).some((e) => e.includes(`§28의2 ${ho})`));

describe("G3. 취득 주택 자체의 §28의2 예외", () => {
  it("법인 5억 매매 + 5호(공공지원민간임대 공급용) → 12% 대신 1% · 5,000,000 (종전 60,000,000)", () => {
    const r = calc({ ...purchase("2026-11-01"), acquiredHouseExclusion: "5" });
    expect(r.appliedRate).toBe(0.01);
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.localEducationTax).toBe(500_000); // 5억 × 1% × 50% × 20%
    expect(hasEx(r, "5호")).toBe(true);
    expect(r.warnings.some((w) => w.includes("5호) 사후 요건") && w.includes("2년"))).toBe(true);
  });

  it("형제: 같은 법인 매매에 호를 고르지 않으면 12% · 60,000,000", () => {
    const r = calc(purchase("2026-11-01"));
    expect(r.appliedRate).toBe(0.12);
    expect(r.acquisitionTax).toBe(60_000_000);
  });

  it("개인 조정 3주택 8억 + 6호(가정어린이집) → 12% 대신 6~9억 보간 2.33% · 18,640,000", () => {
    const multi = { ...purchase("2026-11-01", 800_000_000), acquiredBy: "individual" as const, houseCountAfter: 3, isRegulatedArea: true };
    expect(calc(multi).acquisitionTax).toBe(96_000_000);
    const r = calc({ ...multi, acquiredHouseExclusion: "6" });
    expect(r.appliedRate).toBeCloseTo(0.0233, 10);
    expect(r.acquisitionTax).toBe(18_640_000);
    expect(r.warnings.some((w) => w.includes("국공립어린이집"))).toBe(true);
  });

  it("대도시 법인(§13②) + 9호 → 1호 저가주택과 같은 경로로 기본세율 1% (형제: 호 없으면 12%)", () => {
    const metro = { ...purchase("2026-11-01"), isMetropolitanRegion: true, isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true };
    expect(calc(metro).acquisitionTax).toBe(60_000_000);
    expect(calc({ ...metro, acquiredHouseExclusion: "9" }).acquisitionTax).toBe(5_000_000);
  });

  it("사치성(§13⑤)은 그대로 — 조정 3주택 고급주택 10억 + 8호 나목 → §13의2③ 20% 대신 §13⑤ 3% + 8%p = 11%", () => {
    const lux = {
      ...purchase("2026-11-01", 1_000_000_000), acquiredBy: "individual" as const, houseCountAfter: 3, isRegulatedArea: true,
      isLuxuryProperty: true, luxuryType: "luxury_housing" as const,
    };
    expect(calc(lux).acquisitionTax).toBe(200_000_000);
    const r = calc({ ...lux, acquiredHouseExclusion: "8_na_1to4" });
    expect(r.appliedRate).toBeCloseTo(0.11, 10);
    expect(r.acquisitionTax).toBe(110_000_000);
    expect(hasEx(r, "8호 나목")).toBe(true);
  });

  it("부담부증여 10억·채무 4억 법인 + 10호 → 유상분 12% 대신 3% · 4억×3% + 6억×3.5% = 33,000,000 (종전 69,000,000)", () => {
    const bg = {
      acquisitionCause: "burdened_gift" as const, reportedPrice: 0, standardValue: 1_000_000_000, marketValue: 1_000_000_000,
      wholeHouseStandardValue: 1_000_000_000, encumbrance: 400_000_000, contractDate: "2026-11-01",
    };
    expect(calc(bg).acquisitionTax).toBe(69_000_000);
    expect(calc({ ...bg, acquiredHouseExclusion: "10" }).acquisitionTax).toBe(33_000_000);
  });

  it("증여에는 영향 없음 — §13의2①만의 예외라고 알린다", () => {
    const r = calc({
      acquisitionCause: "gift", reportedPrice: 0, standardValue: 500_000_000, marketValue: 500_000_000,
      wholeHouseStandardValue: 500_000_000, contractDate: "2026-11-01", acquiredHouseExclusion: "5",
    });
    expect(r.acquisitionTax).toBe(17_500_000);
    expect(r.warnings.some((w) => w.includes("5호)") && w.includes("영향이 없습니다"))).toBe(true);
  });
});

describe("G3. 호별 시행 시점 (신설 개정령 적용례)", () => {
  it("13의2(적격분할)는 대통령령 제35177호 — 2024.12.31. 취득 12% / 2025.1.1. 취득 1%", () => {
    const before = calc({ ...purchase("2024-12-31"), acquiredHouseExclusion: "13_2" });
    expect(before.acquisitionTax).toBe(60_000_000);
    expect(before.warnings.some((w) => w.includes(ACQUISITION_28_2.ADDENDA_35177))).toBe(true);
    expect(calc({ ...purchase("2025-01-01"), acquiredHouseExclusion: "13_2" }).acquisitionTax).toBe(5_000_000);
  });

  it("8호 나목6)(주택신축판매업)은 대통령령 제31646호 — 2021.4.26. 취득 12% / 2021.4.27. 취득 1%", () => {
    expect(calc({ ...purchase("2021-04-26"), acquiredHouseExclusion: "8_na_6" }).acquisitionTax).toBe(60_000_000);
    expect(calc({ ...purchase("2021-04-27"), acquiredHouseExclusion: "8_na_6" }).acquisitionTax).toBe(5_000_000);
  });

  it("16호(기업구조조정 리츠)는 2027.12.31.까지 · 수도권 외만", () => {
    expect(calc({ ...purchase("2027-11-01"), acquiredHouseExclusion: "16" }).acquisitionTax).toBe(5_000_000);
    expect(calc({ ...purchase("2028-01-05"), acquiredHouseExclusion: "16" }).acquisitionTax).toBe(60_000_000);
    expect(calc({ ...purchase("2026-11-01"), isMetropolitanRegion: true, acquiredHouseExclusion: "16" }).acquisitionTax).toBe(60_000_000);
  });

  it("12호 수도권 외 85㎡는 대통령령 제36364호 — 전용 70㎡: 2026.5.31. 12% / 2026.6.1. 1% / 수도권은 60㎡ 그대로 12%", () => {
    const x = { areaSqm: 70, acquiredHouseExclusion: "12" as const };
    expect(calc({ ...purchase("2026-05-31"), ...x }).acquisitionTax).toBe(60_000_000);
    expect(calc({ ...purchase("2026-06-01"), ...x }).acquisitionTax).toBe(5_000_000);
    expect(calc({ ...purchase("2026-06-01"), ...x, isMetropolitanRegion: true }).acquisitionTax).toBe(60_000_000);
  });
});

describe("G3. 입력으로 확인하는 요건", () => {
  it("7호는 전체 주택 시가표준액 5억원 이하 — 6억이면 적용 안 함, 4억이면 적용", () => {
    expect(calc({ ...purchase("2026-11-01", 600_000_000), acquiredHouseExclusion: "7" }).acquisitionTax).toBe(72_000_000);
    expect(calc({ ...purchase("2026-11-01", 400_000_000), acquiredHouseExclusion: "7" }).acquisitionTax).toBe(4_000_000);
  });

  it("13의3은 §15①3호 합병 세율특례가 선택돼야 한다", () => {
    const r = calc({ ...purchase("2026-11-01"), acquiredHouseExclusion: "13_3" });
    expect(r.acquisitionTax).toBe(60_000_000);
    expect(r.warnings.some((w) => w.includes("법인 합병"))).toBe(true);
  });
});

describe("④ API 변환 · ⑫ Zod", () => {
  const form = (x: Partial<FormState>): FormState => ({ ...INITIAL_FORM, propertyType: "housing", ...x } as FormState);

  it("유상거래면 보내고, 증여면 보내지 않는다(화면 칸도 같은 술어로 숨는다)", () => {
    expect(buildAcquisitionTaxBody(form({ acquisitionCause: "purchase", acquiredHouseExclusion: "5" })).acquiredHouseExclusion).toBe("5");
    expect(buildAcquisitionTaxBody(form({ acquisitionCause: "burdened_gift", acquiredHouseExclusion: "10" })).acquiredHouseExclusion).toBe("10");
    expect(buildAcquisitionTaxBody(form({ acquisitionCause: "gift", acquiredHouseExclusion: "5" })).acquiredHouseExclusion).toBeUndefined();
  });

  it("Zod는 목록에 있는 호만 받는다", () => {
    const base = { propertyType: "housing", acquisitionCause: "purchase", reportedPrice: 1, acquiredBy: "corporation" };
    expect(acquisitionTaxInputSchema.safeParse({ ...base, acquiredHouseExclusion: "13_3" }).success).toBe(true);
    expect(acquisitionTaxInputSchema.safeParse({ ...base, acquiredHouseExclusion: "17" }).success).toBe(false);
  });
});

describe("G5. 보유 주택 수 제외에 §28의2 10호 없음", () => {
  const house = (x: Record<string, unknown>): OwnedHouseInfo =>
    ({ id: "h1", standardValue: 300_000_000, type: "apartment", acquisitionDate: "2020-01-01", isMetropolitan: true, ...x }) as OwnedHouseInfo;

  it("금융기관이 채권변제로 취득한 보유 주택도 주택 수에 센다 (종전 creditor_acquisition 제외)", () => {
    expect(getExclusionReasonsForHouse(house({ isCreditorAcquisition: true }), "2026-11-01", "2026-11-01")).toEqual([]);
  });

  it("형제: ⑥1호나목의 노인복지주택(3호)은 그대로 뺀다", () => {
    const r = getExclusionReasonsForHouse(house({ isElderHousing: true }), "2026-11-01", "2026-11-01");
    expect(r.map((e) => e.reason)).toEqual(["elder_housing"]);
  });
});

describe("8호 단서 사후 요건 — 취득일별 (제34080호 부칙 제5조 · 제35177호 부칙 제2조①)", () => {
  const clawback = (code: "8_na_1to4" | "8_na_5" | "8_na_6", d: string) =>
    assessAcquiredHouseExclusion({ code, acquisitionCause: "purchase", acquisitionDate: d }).warnings.join(" ");

  it("나목1)~4) 2023.12.31. 취득 → 3년 멸실만 / 2024.1.1. 취득 → 7년 신축 추가", () => {
    expect(clawback("8_na_1to4", "2023-12-31")).toContain("3년이 지날 때까지 해당 주택을 멸실시키지 않음");
    expect(clawback("8_na_1to4", "2023-12-31")).not.toContain("7년");
    expect(clawback("8_na_1to4", "2024-01-01")).toContain("7년이 지날 때까지 주택을 신축하지 않음");
  });

  it("나목5) 2023.12.31. 취득 → 2년 멸실만 / 2024.1.1. 취득 → 6년 신축 추가", () => {
    expect(clawback("8_na_5", "2023-12-31")).toContain("2년이 지날 때까지 해당 주택을 멸실시키지 않음");
    expect(clawback("8_na_5", "2023-12-31")).not.toContain("6년");
    expect(clawback("8_na_5", "2024-01-01")).toContain("6년이 지날 때까지 주택을 신축하지 않음");
  });

  it("형제: 나목6) 2021.4.27. 취득도 현행 단서(7년 판매 — 제37060호 부칙 §5①1호)", () => {
    expect(clawback("8_na_6", "2021-04-27")).toContain("7년이 지날 때까지 신축 주택을 판매하지 않음");
  });
});
