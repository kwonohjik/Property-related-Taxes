/**
 * §15① 세율특례 × 사치성(§13⑤·§13⑦) — 사용자 결정 2026-12-24.
 *
 * D1 §13⑤·§13⑦의 기준 세율은 언제나 §11·§12 표준세율(§15① 특례·단서 세율이 아니다).
 *    §15① 세율과 §16⑤ 「그중 높은 세율」로 가린다 → 대도시 아님 12%, 대도시 §13⑦ 16%.
 *    (종전: 특례 세율 + 8%p = 10%, 대도시는 단서 6%에 §13⑦ ×3이 한 번 더 걸려 22%.)
 * D2 공유물분할은 운영 예규 법13-5 2호로 §13②만 배제(#4747 유지) — 사치성은 D1을 따라 §13⑤ 단독.
 * D3 공유물·합유물 분할의 표준세율은 §11①5호·6호 1천분의 23 — 특례 0.3%, §13⑤ 기준 2.3% → 10.3%.
 *
 * 부가세: 지방교육세 §151①1 본문(표준세율 − 2%) · 가목(§13⑦ 본문액 × 300%), 농특세 §5①6호(2% + 중과분) ·
 * §4 10호의4(§15①1~3호 — 환매·상속·합병) 비과세는 사치성 세율이 최종이어도 그대로(종전·§13의2① 경합과 같음 — 확인 필요 고지).
 * §13의2③(사치성 + 법인·다주택 중과)은 D1 대상이 아니다 — 세율·농특세·고지 모두 종전 그대로.
 *
 * 법인 골프장(건물) 10억 · 취득 2026-06-10.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { computeAcquisitionSummary } from "@/components/calc/acquisition/AcquisitionSidebar";

const base = {
  propertyType: "building", acquisitionCause: "purchase", acquiredBy: "corporation",
  reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10",
} as AcquisitionTaxInput;
const golf = { isLuxuryProperty: true, luxuryType: "golf_course" } as const;
const metro = { isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true } as const;
const run = (p: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...base, ...p });
const NOTICE = /세율특례\(§15①\)와 .* 중과가 함께 해당합니다/;

describe("D1 — 사치성 + §15① 각 호(대도시 아님) → §13⑤ 표준세율 4% + 8%p = 12%", () => {
  it.each([
    ["corp_merger", 0, 124_000_000],
    ["redemption", 0, 124_000_000],
    ["building_relocation", 10_000_000, 134_000_000],
    ["timber", 10_000_000, 134_000_000],
  ] as const)(
    "%s → 12% · 본세 120,000,000 · 교육세 4,000,000 · 농특세 %i(1~3호 §4 10호의4 비과세 · 4~7호 (2% + 8%p) × 10%) · 합계 %i",
    (sp, rural, total) => {
      const r = run({ ...golf, specialRateType: sp });
      expect(r.appliedRate).toBeCloseTo(0.12, 10);
      expect(r.acquisitionTax).toBe(120_000_000);
      expect(r.localEducationTax).toBe(4_000_000);
      expect(r.ruralSpecialTax).toBe(rural);
      expect(r.totalTax).toBe(total);
      expect(r.warnings.join("\n")).toMatch(NOTICE);
      // 대도시 아닌 단독 특례도 세율특례 카드 문구에 실제 적용 세율을 덧붙인다(카드 「적용 세율 2%」와 결과 12% 어긋남 방지)
      expect(r.specialRateDetail?.message).toMatch(/= 2% — 다른 중과 세율\(12%\)이 더 높아 그 세율을 적용했습니다/);
    },
  );
  it("재산분할은 매매 입력도 무상취득 표준세율 3.5%(2026-12-25 결정) → 3.5% + 8%p = 11.5% · 115,000,000 / 3,000,000 / 10,000,000 = 128,000,000", () => {
    const r = run({ ...golf, specialRateType: "divorce_division" });
    expect(r.appliedRate).toBeCloseTo(0.115, 10);
    expect(r.acquisitionTax).toBe(115_000_000);
    expect(r.localEducationTax).toBe(3_000_000);
    expect(r.ruralSpecialTax).toBe(10_000_000);
    expect(r.totalTax).toBe(128_000_000);
    expect(r.warnings.join("\n")).toMatch(NOTICE);
  });
  it("특례 없는 골프장 매매 12% 134,000,000 불변", () => {
    const r = run({ ...golf });
    expect(r.appliedRate).toBeCloseTo(0.12, 10);
    expect(r.totalTax).toBe(134_000_000);
    expect(r.warnings.join("\n")).not.toMatch(NOTICE);
  });
});

describe("D1 — 대도시 법인 + 사치성 + §15① 각 호 → §13⑦ 표준세율 4% × 3 + 4%p = 16% (종전 22% 이중 ×3 결함)", () => {
  it.each([
    ["corp_merger", 0, 172_000_000],
    ["redemption", 0, 172_000_000],
    ["building_relocation", 14_000_000, 186_000_000],
    ["timber", 14_000_000, 186_000_000],
  ] as const)(
    "%s → 16% · 본세 160,000,000 · 교육세 12,000,000(가목) · 농특세 %i · 합계 %i",
    (sp, rural, total) => {
      const r = run({ ...golf, ...metro, specialRateType: sp });
      expect(r.appliedRate).toBeCloseTo(0.16, 10);
      expect(r.acquisitionTax).toBe(160_000_000);
      expect(r.localEducationTax).toBe(12_000_000);
      expect(r.ruralSpecialTax).toBe(rural);
      expect(r.totalTax).toBe(total);
      expect(r.warnings.join("\n")).toMatch(NOTICE);
    },
  );
  it("재산분할은 표준세율 3.5%(2026-12-25 결정) → 3.5% × 3 + 4%p = 14.5% · 145,000,000 / 9,000,000(가목) / (2% + 11%p) × 10% = 13,000,000 · 167,000,000", () => {
    const r = run({ ...golf, ...metro, specialRateType: "divorce_division" });
    expect(r.appliedRate).toBeCloseTo(0.145, 10);
    expect(r.acquisitionTax).toBe(145_000_000);
    expect(r.localEducationTax).toBe(9_000_000);
    expect(r.ruralSpecialTax).toBe(13_000_000);
    expect(r.totalTax).toBe(167_000_000);
  });
  it("특례 없는 대도시 골프장 매매 16% 186,000,000 불변 — 특례를 받아도 이보다 높아지지 않는다", () => {
    const plain = run({ ...golf, ...metro });
    const special = run({ ...golf, ...metro, specialRateType: "building_relocation" });
    expect(plain.totalTax).toBe(186_000_000);
    expect(special.totalTax).toBe(plain.totalTax);
  });
});

describe("고지 — 기준 세율·§16⑤·확인 필요, 1~3호만 농특세 비과세 유지 문구", () => {
  it("합병 + 사치성 → 기준 4% · §15① 2% · 높은 세율 12% · 농특세 비과세 유지(확인 필요) 고지", () => {
    const w = run({ ...golf, specialRateType: "corp_merger" }).warnings.join("\n");
    expect(w).toContain("§11·§12 표준세율(4%)을 기준으로 하고");
    expect(w).toContain("§15① 세율(2%)과 비교해 지방세법 §16⑤에 따라 높은 세율 12%를 적용했습니다");
    expect(w).toContain("두 해석 모두 §13⑤·§16⑤와의 관계는 밝히지 않아 확인 필요");
    expect(w).toContain("비과세(「농어촌특별세법」 §4 10호의4)를 그대로 적용했습니다 — 사치성 중과 세율로 정한 취득세에도 이 비과세가 미치는지는 확인 필요");
    expect(w).not.toContain("특례 세율에 §13⑤ 중과분을 더하는 방식");
  });
  it("건축물 이전(4~7호) → 농특세 비과세 문구 없음(원래 과세)", () => {
    const w = run({ ...golf, specialRateType: "building_relocation" }).warnings.join("\n");
    expect(w).toMatch(NOTICE);
    expect(w).not.toContain("농어촌특별세는 §15①1호~3호");
  });
  it("대도시 → §13⑦ 문구 · 6%(단서)와 비교해 16%", () => {
    const w = run({ ...golf, ...metro, specialRateType: "corp_merger" }).warnings.join("\n");
    expect(w).toContain("§13⑦(대도시 법인과 사치성 동시)");
    expect(w).toContain("§15① 세율(6%)과 비교해");
    expect(w).toContain("높은 세율 16%를 적용했습니다");
  });
});

describe("D3 — 공유물·합유물 분할 표준세율 §11①5호·6호 2.3% (특례 0.3%)", () => {
  it("법인 건물 공유물분할(사치성 아님) → 0.3% · 본세 3,000,000 · 교육세 600,000((2.3%−2%)×20%) · 농특세 2,000,000((2%+0)×10%) · 5,600,000", () => {
    const r = run({ specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.acquisitionTax).toBe(3_000_000);
    expect(r.localEducationTax).toBe(600_000);
    expect(r.ruralSpecialTax).toBe(2_000_000);
    expect(r.totalTax).toBe(5_600_000);
    expect(r.specialRateDetail?.basicRate).toBeCloseTo(0.023, 10);
    expect(r.steps.map((s) => s.formula).join("\n")).toContain("§15 세율특례 0.3%");
  });
  it("대도시 법인 + 공유물분할(사치성 아님) → 예규 법13-5 2호로 §13② 비해당 · 0.3% 불변(#4747) · 5,600,000", () => {
    const r = run({ ...metro, specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.totalTax).toBe(5_600_000);
    expect(r.isSurcharged).toBe(false);
    expect(r.warnings.join("\n")).toMatch(/법13-5/);
  });
  it("법인 골프장 + 공유물분할 → §13⑤ 2.3% + 8%p = 10.3% · 본세 103,000,000 · 교육세 600,000 · 농특세 10,000,000 · 113,600,000", () => {
    const r = run({ ...golf, specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.103, 10);
    expect(r.acquisitionTax).toBe(103_000_000);
    expect(r.localEducationTax).toBe(600_000);
    expect(r.ruralSpecialTax).toBe(10_000_000);
    expect(r.totalTax).toBe(113_600_000);
    expect(r.warnings.join("\n")).toContain("§11·§12 표준세율(2.3%)을 기준으로 하고");
  });
  it("대도시 법인 + 골프장 + 공유물분할 → §13② 비해당(예규) · §13⑦ 불성립 · §13⑤ 10.3% 동일 · 「특례 세율에 중과분을 더하는 방식」 문구 제거", () => {
    const r = run({ ...golf, ...metro, specialRateType: "co_ownership_split" });
    expect(r.appliedRate).toBeCloseTo(0.103, 10);
    expect(r.totalTax).toBe(113_600_000);
    const w = r.warnings.join("\n");
    expect(w).toMatch(/법13-5/);
    expect(w).toMatch(/§13⑦\(§13②와 §13⑤ 동시\)은 적용하지 않았습니다/);
    expect(w).not.toContain("특례 세율에 §13⑤ 중과분을 더하는 방식");
  });
  it("개인 토지 공유물분할 10억 → 0.3% · 5,600,000", () => {
    const r = calcAcquisitionTax({
      propertyType: "land", acquisitionCause: "purchase", acquiredBy: "individual",
      reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10", specialRateType: "co_ownership_split",
    } as AcquisitionTaxInput);
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.totalTax).toBe(5_600_000);
  });
  it("개인 주택 공유물분할 10억 → §11①8호(유상거래 주택) 아님 · 0.3% · 교육세 600,000(본세×50% 산식 아님) · 5,600,000", () => {
    const r = calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
      reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10", houseCountAfter: 1, specialRateType: "co_ownership_split",
    } as AcquisitionTaxInput);
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.acquisitionTax).toBe(3_000_000);
    expect(r.localEducationTax).toBe(600_000);
    expect(r.totalTax).toBe(5_600_000);
  });
  it("합병·건축물 이전의 표준세율은 그대로 — 법인 건물 합병 2% · 건축물 이전 2%", () => {
    expect(run({ specialRateType: "corp_merger" }).appliedRate).toBeCloseTo(0.02, 10);
    expect(run({ specialRateType: "building_relocation" }).appliedRate).toBeCloseTo(0.02, 10);
  });
});

describe("개인 고급주택 + §15① (재산분할 등) — §13⑤ 기준은 표준세율", () => {
  const house = {
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 2_000_000_000, balancePaymentDate: "2026-06-10", houseCountAfter: 1,
    isLuxuryProperty: true, luxuryType: "luxury_house",
  } as unknown as AcquisitionTaxInput;
  it("고급주택 매매 20억 → 3% + 8%p = 11% · 220,000,000 불변", () => {
    const r = calcAcquisitionTax(house);
    expect(r.appliedRate).toBeCloseTo(0.11, 10);
    expect(r.acquisitionTax).toBe(220_000_000);
  });
  it("고급주택 + 재산분할 → 무상취득 3.5% + 8%p = 11.5% · 230,000,000 / 교육세 6,000,000 / 농특세 20,000,000 = 256,000,000 (2026-12-25 결정)", () => {
    const r = calcAcquisitionTax({ ...house, specialRateType: "divorce_division" });
    expect(r.appliedRate).toBeCloseTo(0.115, 10);
    expect(r.acquisitionTax).toBe(230_000_000);
    expect(r.localEducationTax).toBe(6_000_000);
    expect(r.ruralSpecialTax).toBe(20_000_000);
    expect(r.totalTax).toBe(256_000_000);
    expect(r.warnings.join("\n")).toMatch(NOTICE);
  });
  it.each(["2026-06-10", "2015-06-10"])("고급주택 + 환매(§11①8호 주택 × 50% = 1.5%) %s → 11% · 220,000,000 / 6,000,000 / 농특세 0(1호 비과세) = 226,000,000 (종전 9.5%)", (d) => {
    const r = calcAcquisitionTax({ ...house, balancePaymentDate: d, specialRateType: "redemption" });
    expect(r.appliedRate).toBeCloseTo(0.11, 10);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTax).toBe(226_000_000);
  });
  it("상속 고급주택 + 상속 1가구 1주택 특례 → 영 §29① 고급주택 제외로 특례 불성립 · 2.8% + 8%p = 10.8% 불변", () => {
    const r = calcAcquisitionTax({
      ...house, acquisitionCause: "inheritance", reportedPrice: undefined, standardValue: 2_000_000_000, wholeHouseStandardValue: 2_000_000_000,
      isOneHouseHousehold: true, specialRateType: "inheritance_one_house",
    } as unknown as AcquisitionTaxInput);
    expect(r.appliedRate).toBeCloseTo(0.108, 10);
    const w = r.warnings.join("\n");
    expect(w).toMatch(/고급주택은 상속 1가구 1주택 세율특례/);
    expect(w).not.toMatch(NOTICE);
  });
});

describe("§13의2③(사치성 + 법인 주택 중과)은 D1 대상 아님 — 세율·농특세 비과세·고지 종전 그대로", () => {
  const corpLux = {
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "corporation",
    reportedPrice: 2_000_000_000, balancePaymentDate: "2026-06-10",
    isLuxuryProperty: true, luxuryType: "luxury_house",
  } as unknown as AcquisitionTaxInput;
  it.each(["redemption", "corp_merger"] as const)("법인 고급주택 20억 + %s → 12% + 8%p = 20% · 400,000,000 / 8,000,000 / 0 = 408,000,000 · D1 고지 없음", (sp) => {
    const r = calcAcquisitionTax({ ...corpLux, specialRateType: sp });
    expect(r.appliedRate).toBeCloseTo(0.20, 10);
    expect(r.acquisitionTax).toBe(400_000_000);
    expect(r.localEducationTax).toBe(8_000_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTax).toBe(408_000_000);
    const w = r.warnings.join("\n");
    expect(w).not.toMatch(NOTICE);
    expect(w).toMatch(/§13의2③/);
  });
  it("2020.8.12. 전(2019) 대도시 법인 고급주택 20억 + 환매 → §13⑦ 단서 표준 3% + 12%p = 15% · 300,000,000 / 18,000,000 / 0 = 318,000,000 (종전 16.5% = 단서 4.5% + 12%p)", () => {
    const r = calcAcquisitionTax({ ...corpLux, ...metro, balancePaymentDate: "2019-06-10", specialRateType: "redemption" });
    expect(r.appliedRate).toBeCloseTo(0.15, 10);
    expect(r.acquisitionTax).toBe(300_000_000);
    expect(r.localEducationTax).toBe(18_000_000);
    expect(r.ruralSpecialTax).toBe(0);
    expect(r.totalTax).toBe(318_000_000);
    expect(r.warnings.join("\n")).toMatch(NOTICE);
  });
});

describe("D2·D3 — 법인 주택 공유물분할: §11①5호라 §13② 괄호(8호 주택)로 빠지지 않고 예규로 §13② 비해당 → 특례는 본문 0.3%(단서 0.9% 아님)", () => {
  const corpHouse = {
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "corporation",
    reportedPrice: 1_000_000_000, balancePaymentDate: "2026-06-10", specialRateType: "co_ownership_split",
  } as unknown as AcquisitionTaxInput;
  it.each([["과밀억제 + 5년", metro], ["§13② 직접 표시", { isCorpMetroSurcharge: true }]] as const)("%s → 특례 상세 2.3% → 0.3% · 법13-5 고지 · §13의2① 미적용이라 최종 세율도 0.3%", (_, extra) => {
    const r = calcAcquisitionTax({ ...corpHouse, ...extra });
    expect(r.specialRateDetail?.message).not.toMatch(/§13②\(대도시 법인\) 동시 적용/);
    expect(r.specialRateDetail?.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.warnings.join("\n")).toMatch(/법13-5/);
    expect(r.appliedRate).toBeCloseTo(0.003, 10);
    expect(r.totalTax).toBe(5_600_000);
  });
});

describe("⑥ 사이드바 예상 세율 — 공유물분할은 매매 표준세율(4%·주택 1~3%)이 아니라 §11①5호 2.3%(결과 화면 특례 전 세율과 같게)", () => {
  const form: FormState = { ...INITIAL_FORM, propertyType: "building", acquisitionCause: "purchase", acquiredBy: "corporation", reportedPrice: "1,000,000,000", specialRateType: "co_ownership_split" };
  it("건물 → 2.3% (공유물분할 표준세율) · 특례 없으면 4%", () => {
    expect(computeAcquisitionSummary(form).estimatedBaseRate).toBe("2.3% (공유물분할 표준세율)");
    expect(computeAcquisitionSummary({ ...form, specialRateType: "" }).estimatedBaseRate).toBe("4%");
  });
  it("개인 1주택·조정 3주택 주택 모두 2.3%(§13의2① 미적용)", () => {
    const house: FormState = { ...form, propertyType: "housing", acquiredBy: "individual", houseCountAfter: "1" };
    expect(computeAcquisitionSummary(house).estimatedBaseRate).toBe("2.3% (공유물분할 표준세율)");
    expect(computeAcquisitionSummary({ ...house, houseCountAfter: "3", isRegulatedArea: true }).estimatedBaseRate).toBe("2.3% (공유물분할 표준세율)");
  });
});
