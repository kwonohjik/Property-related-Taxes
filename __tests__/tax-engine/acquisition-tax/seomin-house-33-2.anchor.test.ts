/**
 * 서민주택 취득세 면제(지특법 §33②·영 §15②③) anchor — 계획 acquisition-agri-seomin-6-33.plan.md §8 S-1~S-11
 * Pre-Do anchor(S-1)는 구현 전에 먼저 작성해 실패를 확인한 뒤 구현했다. 기대값은 계획서 손계산 — 개인·비조정.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const house = (x: Partial<AcquisitionTaxInput> = {}) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 90_000_000,
    balancePaymentDate: "2026-06-01",
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 35,
    isSeominHouseReduction: true,
    seominHousehold: "one_house",
    seominResideIntent: true,
    ...x,
  } as AcquisitionTaxInput);
const reasons = (r: ReturnType<typeof calcAcquisitionTax>) => (r.seominHouseDetail?.ineligibleReasons ?? []).join(" / ");
const notes = (r: ReturnType<typeof calcAcquisitionTax>) => r.warnings.join(" / ");
const base4 = (r: ReturnType<typeof calcAcquisitionTax>) => [r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax, r.totalTax];

afterEach(() => vi.useRealTimers());

describe("S-1 주택 35㎡ 9천만 · one_house · 상시거주 목적 (Pre-Do)", () => {
  const r = house();
  it("baseline 900,000 / 0 / 90,000 = 990,000", () => expect(base4(r)).toEqual([900_000, 0, 90_000, 990_000]));
  it("면제 900,000 · 교육세 감면 90,000 · 감면분 농특세 0(농특세령 §4⑦5호) → 0", () => {
    expect(r.reductionType).toBe("seomin_house");
    expect(r.reductionAmount).toBe(900_000);
    expect(r.localEducationTaxReduction).toBe(90_000);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.ruralSpecialTaxReduction ?? 0).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(0);
    expect(r.legalBasis.join()).toContain("농어촌특별세법 시행령 §4⑦5호");
    expect(r.seominHouseDetail?.formula).toContain("최소납부 85% 적용 제외");
  });
});

describe("S-2·S-3 면적·가액 경계 (영 §15② — 40㎡ 이하 · 1억원 미만) — Q-5: 범위 밖은 엔진 불성립 + 사유", () => {
  it("S-2 40㎡ 면제 / 40.01㎡ 0 · 990,000", () => {
    expect(house({ areaSqm: 40 }).totalTaxAfterReduction).toBe(0);
    const r = house({ areaSqm: 40.01 });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(990_000);
    expect(reasons(r)).toContain("서민주택 면적 초과");
  });
  it("S-3 99,999,999 면제(999,999) / 100,000,000 0 · 1,100,000", () => {
    const ok = house({ reportedPrice: 99_999_999 });
    expect(ok.acquisitionTax).toBe(999_999);
    expect(ok.reductionAmount).toBe(999_999);
    expect(ok.totalTaxAfterReduction).toBe(0);
    const over = house({ reportedPrice: 100_000_000 });
    expect(over.reductionAmount).toBe(0);
    expect(over.acquisitionTax).toBe(1_000_000);
    expect(over.totalTaxAfterReduction).toBe(1_100_000);
    expect(reasons(over)).toContain("서민주택 가액 초과");
  });
});

describe("S-4 60일 이내 종전 주택 매각 (취득 2026-06-01)", () => {
  it("매각일 취득+60일(2026-07-31) 면제 / +61일 0", () => {
    expect(house({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-31" }).totalTaxAfterReduction).toBe(0);
    const r = house({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-08-01" });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(990_000);
    expect(reasons(r)).toContain("60일(2026-07-31) 이내가 아닙니다");
  });
  it("취득일 당일 매각 면제 · 취득 전 매각·미입력·달력 밖 날짜는 불성립", () => {
    expect(house({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-06-01" }).reductionAmount).toBe(900_000);
    expect(house({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-05-31" }).reductionAmount).toBe(0);
    expect(reasons(house({ seominHousehold: "sell_prior_within_60d" }))).toContain("종전 주택 매각일이 입력되지 않았습니다");
    expect(reasons(house({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-02-30" }))).toContain("달력에 없는 날짜");
  });
  it("매각일이 오늘 이후면 예정 — 확인 필요 고지 (엔진 today UTC)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-06-10T00:00:00Z"));
    const r = house({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-01" });
    expect(r.reductionAmount).toBe(900_000);
    expect(notes(r)).toContain("매각 예정일 기준으로 계산");
    vi.setSystemTime(new Date("2026-07-02T00:00:00Z"));
    expect(notes(house({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-01" }))).not.toContain("매각 예정일");
  });
});

describe("S-5 1가구 1주택·상시거주 목적 미충족", () => {
  it("other → 0 · 990,000", () => {
    const r = house({ seominHousehold: "other" });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(990_000);
    expect(reasons(r)).toContain("1가구 1주택에 해당하지 않습니다");
  });
  it("상시거주 목적 OFF(2019~) → 0 · 미선택 라디오도 0", () => {
    const r = house({ seominResideIntent: false });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(990_000);
    expect(reasons(house({ seominHousehold: undefined }))).toContain("(확인 필요) 1가구 1주택 여부");
  });
  it("houseCountAfter 2 + one_house → 어긋남 경고(판정에는 쓰지 않음)", () => {
    const r = house({ houseCountAfter: 2 });
    expect(r.seominHouseDetail?.isEligible).toBe(true);
    expect(notes(r)).toContain("1가구 1주택」 선택과 어긋납니다");
  });
});

describe("S-6·S-7 증여 — 2019.1.1. 전은 허용, 이후 제외 (D-13)", () => {
  const gift = (d: string, x: Partial<AcquisitionTaxInput> = {}) =>
    house({ acquisitionCause: "gift", reportedPrice: undefined, standardValue: 80_000_000, balancePaymentDate: d, contractDate: d, ...x } as Partial<AcquisitionTaxInput>);
  it("S-6 2018-06 증여 35㎡ 8천만(3.5%) · 상시거주 목적 없이도 → 전액 면제 0", () => {
    const r = gift("2018-06-01", { seominResideIntent: undefined });
    expect(base4(r)).toEqual([2_800_000, 0, 240_000, 3_040_000]);
    expect(r.reductionAmount).toBe(2_800_000);
    expect(r.totalTaxAfterReduction).toBe(0);
    expect(notes(r)).toContain("2019.1.1. 전 증여 취득");
  });
  it("S-7 2019-06 증여 → 0", () => {
    const r = gift("2019-06-01");
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("증여(기부 포함)로 인한 취득을 제외");
  });
  it("기부(donation)도 증여 — 2018 허용 / 2019 제외", () => {
    expect(gift("2018-06-01", { acquisitionCause: "donation", seominResideIntent: undefined }).totalTaxAfterReduction).toBe(0);
    const r = gift("2019-06-01", { acquisitionCause: "donation" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("증여(기부 포함)로 인한 취득을 제외");
  });
  it("2018-12-31 증여 허용 / 2019-01-01 증여 제외 (경계)", () => {
    expect(gift("2018-12-31", { seominResideIntent: undefined }).reductionAmount).toBeGreaterThan(0);
    expect(gift("2019-01-01").reductionAmount).toBe(0);
  });
});

describe("S-8 상속·원시취득·법인·부담부증여·주택 외", () => {
  it("상속 · 신축 → 불성립", () => {
    const inh = house({ acquisitionCause: "inheritance", reportedPrice: undefined, standardValue: 90_000_000 });
    expect(inh.reductionAmount).toBe(0);
    expect(reasons(inh)).toContain("상속으로 인한 취득을 제외");
    const nc = house({ acquisitionCause: "new_construction" });
    expect(nc.seominHouseDetail?.isEligible).toBe(false);
    expect(reasons(nc)).toContain("원시취득");
  });
  it("법인 → 불성립 · 토지 → 불성립", () => {
    expect(house({ acquiredBy: "corporation" }).seominHouseDetail?.isEligible).toBe(false);
    expect(reasons(house({ propertyType: "land" }))).toContain("물건 유형 「주택」");
  });
  it("Q-6 부담부증여 → 불성립 + 확인 필요 고지", () => {
    const r = house({ acquisitionCause: "burdened_gift", reportedPrice: undefined, standardValue: 90_000_000, burdenedDebt: 10_000_000 } as Partial<AcquisitionTaxInput>);
    expect(r.seominHouseDetail?.isEligible).toBe(false);
    expect(reasons(r)).toContain("부담부증여");
    expect(reasons(r)).toContain("확인 필요");
  });
});

describe("S-9 생애최초 동시 성립 — Q-4: 기존 감면(생애최초) 표시 + 신규 성립 고지", () => {
  it("같은 금액 900,000 · 생애최초 표시 · 합계 0 · 서민주택 성립 고지", () => {
    const r = house({ isFirstHome: true, isMetropolitanRegion: false });
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(900_000);
    expect(r.totalTaxAfterReduction).toBe(0);
    // 리뷰 AR-08 — 진 감면 상세는 「적용 안 됨」(요건 충족 사실은 사유에 남긴다)
    expect(r.seominHouseDetail?.isEligible).toBe(false);
    expect(r.seominHouseDetail?.ineligibleReasons.join(" ")).toContain("요건은 충족하지만");
    expect(notes(r)).toContain("서민주택 감면도 요건을 충족해 감면세액이 생애최초 감면과 같습니다");
  });
});

describe("S-10 일몰 — 2027.12.31.", () => {
  it("2027-12-31 면제 / 2028-01-01 0", () => {
    expect(house({ balancePaymentDate: "2027-12-31" }).totalTaxAfterReduction).toBe(0);
    const r = house({ balancePaymentDate: "2028-01-01" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("감면 기한 경과");
  });
});

describe("S-11 면적 미입력", () => {
  it("1단계 면적 미입력 → 0 + (확인 필요) (⑧ 차단은 PR-B)", () => {
    const r = house({ areaSqm: undefined });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("(확인 필요) 전용면적");
  });
});
