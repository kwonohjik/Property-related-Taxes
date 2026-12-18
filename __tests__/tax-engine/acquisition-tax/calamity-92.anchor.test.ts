/**
 * 천재지변 등 피해 취득세 면제(지특법 §92①⑤) anchor — 계획 acquisition-veteran-calamity-29-92.plan.md §8 C-1~C-13
 * Pre-Do anchor(C-2·C-5·C-7·C-3 경계)는 구현 전에 먼저 작성해 실패를 확인했다. 기대값은 계획서 probe·손계산.
 */
import { describe, it, expect } from "vitest";
import { buy, build, inherit, cal, base4, after3, type Res } from "../_helpers/veteran-calamity";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";

const reasons = (r: Res) => (r.calamityDetail?.ineligibleReasons ?? []).join(" / ");
const total0 = (r: Res) => r.totalTaxAfterReduction;

describe("C-1 건물 신축 2억(2.8%) · 멸실 2025-03-01 · 연면적 100 → 100", () => {
  const r = build(200_000_000, cal());
  it("baseline 5,600,000 / 400,000 / 320,000 = 6,320,000", () => expect(base4(r)).toEqual([5_600_000, 400_000, 320_000, 6_320_000]));
  it("0 / 0 / 0 — 감면분 농특세 비과세(영 §4④)", () => {
    expect(r.reductionType).toBe("calamity");
    expect(r.reductionAmount).toBe(5_600_000);
    expect(total0(r)).toBe(0);
    expect(r.ruralSpecialTaxOnReduction ?? 0).toBe(0);
    expect(r.legalBasis.join()).toContain("농어촌특별세법 시행령 §4④");
    expect(r.legalBasis.join()).toContain("지방세특례제한법 §92①");
  });
});

describe("C-2 신축 2억 · 연면적 100 → 120 — 초과분 33,333,333 [Pre-Do]", () => {
  const r = build(200_000_000, cal({ calamityNewFloorArea: 120 }));
  it("933,333 / 66,666 / 53,333 = 1,053,332", () => {
    expect(r.calamityDetail).toMatchObject({ excess: 33_333_333, excessTax: 933_333, path: "building" });
    expect(after3(r)).toEqual([933_333, 66_666, 53_333]);
    expect(total0(r)).toBe(1_053_332);
    expect(r.calamityDetail?.formula).toContain("33,333,333원");
  });
});

describe("C-3 2년 경계 (멸실 2024-06-10 · 신축)", () => {
  const at = (d: string) => build(200_000_000, cal({ calamityLossDate: "2024-06-10", usageApprovalDate: d }));
  it("취득 2026-06-10 면제 / 2026-06-11 불성립 6,320,000 [Pre-Do]", () => {
    expect(total0(at("2026-06-10"))).toBe(0);
    const r = at("2026-06-11");
    expect(total0(r)).toBe(6_320_000);
    expect(reasons(r)).toContain("기한(2026-06-10");
  });
  it("멸실일 전 취득 불성립", () => expect(reasons(build(200_000_000, cal({ calamityLossDate: "2026-06-02" })))).toContain("멸실일 또는 파손일(2026-06-02) 전"));
  it("윤일 멸실 2024-02-29 → 2026-02-28", () => {
    expect(total0(build(200_000_000, cal({ calamityLossDate: "2024-02-29", usageApprovalDate: "2026-02-28" })))).toBe(0);
    expect(reasons(build(200_000_000, cal({ calamityLossDate: "2024-02-29", usageApprovalDate: "2026-03-01" })))).toContain("기한(2026-02-28");
  });
});

describe("C-4 건물 매매 2억 · 건축물분 2억 · 100 → 120", () => {
  const r = buy("building", 200_000_000, cal({ calamityNewFloorArea: 120, calamityBuildingValue: 200_000_000 }));
  it("baseline 8,000,000 / 400,000 / 800,000 = 9,200,000", () => expect(base4(r)).toEqual([8_000_000, 400_000, 800_000, 9_200_000]));
  it("1,333,333 / 66,666 / 133,333 = 1,533,332", () => {
    expect(after3(r)).toEqual([1_333_333, 66_666, 133_333]);
    expect(total0(r)).toBe(1_533_332);
  });
});

describe("C-5 주택 59㎡ 매매 3억 · 건축물분 1억 · 연면적 같음 — 토지분 2억 과세 (Q-2) [Pre-Do]", () => {
  const r = buy("housing", 300_000_000, cal({ areaSqm: 59, calamityBuildingValue: 100_000_000 }));
  it("baseline 3,000,000 / 0 / 300,000 = 3,300,000", () => expect(base4(r)).toEqual([3_000_000, 0, 300_000, 3_300_000]));
  it("2,000,000 / 0 / 200,000 = 2,200,000", () => {
    expect(r.calamityDetail).toMatchObject({ excess: 200_000_000, excessTax: 2_000_000 });
    expect(after3(r)).toEqual([2_000_000, 0, 200_000]);
    expect(total0(r)).toBe(2_200_000);
    expect(r.warnings.join()).toContain("토지(부속토지 포함)는 「건축물」이 아니라");
  });
  it("건축물분 미입력은 불성립(토지분 조용한 면제 금지)", () => {
    const x = buy("housing", 300_000_000, cal({ areaSqm: 59 }));
    expect(reasons(x)).toContain("건축물분");
    expect(total0(x)).toBe(3_300_000);
  });
  it("건축물분 > 과세표준 불성립", () => expect(reasons(buy("housing", 300_000_000, cal({ areaSqm: 59, calamityBuildingValue: 300_000_001 })))).toContain("이하여야"));
  it("건축물분 = 과세표준 · 연면적 같음 → 전액 면제", () => expect(total0(buy("housing", 300_000_000, cal({ areaSqm: 59, calamityBuildingValue: 300_000_000 })))).toBe(0));
});

describe("C-6 연면적 감소 120 → 100 — 초과 0 전액 면제", () => {
  const r = build(200_000_000, cal({ calamityOldFloorArea: 120, calamityNewFloorArea: 100 }));
  it("0", () => {
    expect(r.calamityDetail?.excess).toBe(0);
    expect(total0(r)).toBe(0);
  });
});

describe("C-7 주택 59㎡ 상속 3억 · 자녀 · 확인 ON (⑤) [Pre-Do]", () => {
  const r = inherit("housing", 300_000_000, { areaSqm: 59, isCalamityReduction: true, calamityBereavedRelation: "child", calamityDeathConfirmed: true });
  it("baseline 8,400,000 / 0 / 480,000 = 8,880,000", () => expect(base4(r)).toEqual([8_400_000, 0, 480_000, 8_880_000]));
  it("0 / 0 / 0", () => {
    expect(r.calamityDetail?.path).toBe("bereaved");
    expect(r.reductionAmount).toBe(8_400_000);
    expect(r.localEducationTaxReduction).toBe(480_000);
    expect(total0(r)).toBe(0);
    expect(r.legalBasis.join()).toContain("지방세특례제한법 §92⑤");
    expect(r.warnings.join()).toContain("부칙 제19862호 제8조");
  });
});

describe("C-8 토지 상속 2억 · 배우자", () => {
  const r = inherit("land", 200_000_000, { isCalamityReduction: true, calamityBereavedRelation: "spouse", calamityDeathConfirmed: true });
  it("5,600,000 / 400,000 / 320,000 → 0", () => {
    expect(base4(r)).toEqual([5_600_000, 400_000, 320_000, 6_320_000]);
    expect(r.reductionAmount).toBe(5_600_000);
    expect(r.ruralSpecialTaxReduction).toBe(400_000);
    expect(total0(r)).toBe(0);
  });
});

describe("C-9 ⑤ 불성립 — 관계 그 밖 · 2023-12-31 상속 · 확인 OFF · 미입력", () => {
  const p = { areaSqm: 59, isCalamityReduction: true, calamityBereavedRelation: "child", calamityDeathConfirmed: true } as const;
  it("관계 other 불성립 8,880,000", () => {
    const r = inherit("housing", 300_000_000, { ...p, calamityBereavedRelation: "other" });
    expect(total0(r)).toBe(8_880_000);
    expect(reasons(r)).toContain("그 밖의 상속인");
  });
  it("2023-12-31 불성립 / 2024-01-01 성립", () => {
    const r = inherit("housing", 300_000_000, { ...p, balancePaymentDate: "2023-12-31" });
    expect(reasons(r)).toContain("2024.1.1. 이후");
    expect(r.reductionAmount).toBe(0);
    expect(total0(inherit("housing", 300_000_000, { ...p, balancePaymentDate: "2024-01-01" }))).toBe(0);
  });
  it("확인 OFF·관계 미선택 불성립", () => {
    expect(reasons(inherit("housing", 300_000_000, { ...p, calamityDeathConfirmed: false }))).toContain("확인해야");
    expect(reasons(inherit("housing", 300_000_000, { ...p, calamityBereavedRelation: undefined }))).toContain("관계");
  });
  it("법인 상속 불성립", () => expect(reasons(inherit("housing", 300_000_000, { ...p, acquiredBy: "corporation" }))).toContain("부모·배우자·자녀"));
  it("농지 상속(inheritance_farmland)도 ⑤ 성립", () => {
    const r = inherit("land_farmland", 100_000_000, { isCalamityReduction: true, calamityBereavedRelation: "parent", calamityDeathConfirmed: true, acquisitionCause: "inheritance_farmland" });
    expect(r.calamityDetail?.isEligible).toBe(true);
  });
});

describe("C-12 건물 매매 · 2018-06 · 원인 문구 era (계산은 같다)", () => {
  it("2018-06 / 2026-06 같은 구조 — 멸실 2017-12-01 → 취득 2018-06-01 면제", () => {
    const r = buy("building", 200_000_000, cal({ calamityLossDate: "2017-12-01", calamityBuildingValue: 200_000_000, balancePaymentDate: "2018-06-01" }));
    expect(total0(r)).toBe(0);
    expect(r.warnings.join()).toContain("천재지변·소실·도괴(倒壞)·그 밖의 불가항력");
    const n = buy("building", 200_000_000, cal({ calamityBuildingValue: 200_000_000 }));
    expect(n.warnings.join()).not.toContain("소실");
  });
});

describe("C-13 범위 밖 — 토지만·증여·부담부증여·간주취득·선박 등", () => {
  it("토지 매매는 건축물이 아니다", () => expect(reasons(buy("land", 100_000_000, cal({ calamityBuildingValue: 0 })))).toContain("건축물이 대상"));
  it("증여 불성립", () => expect(reasons(buy("housing", 300_000_000, cal({ areaSqm: 59, acquisitionCause: "gift", calamityBuildingValue: 1 })))).toContain("취득 원인이"));
  it("고지에 선박·자동차·기계장비·개수 범위 밖", () => {
    const r = build(200_000_000, cal());
    expect(r.warnings.join()).toContain("선박·자동차·기계장비·항공기");
  });
  it("토글 OFF면 detail 없음", () => expect(build(200_000_000).calamityDetail).toBeUndefined());
});

describe("미입력은 불성립 + 입력 필요 사유 (자동 안분 금지)", () => {
  it("멸실일 없음", () => expect(reasons(build(200_000_000, cal({ calamityLossDate: undefined })))).toContain("멸실일 또는 파손일을 입력"));
  it("연면적 없음", () => {
    expect(reasons(build(200_000_000, cal({ calamityOldFloorArea: undefined })))).toContain("종전 건축물 연면적");
    expect(reasons(build(200_000_000, cal({ calamityNewFloorArea: undefined })))).toContain("새로 취득한 건축물 연면적");
  });
});

describe("C-11 §92 면제 뒤 남은 초과분 세액에 다른 감면 1건 (§180 단서 순차)", () => {
  // 주택 59㎡ 3억 · 건축물분 1억 · 연면적 같음 → §92 1,000,000 · 남은 2,000,000(토지분) → 생애최초 한도 200만 이하 전액
  const r = buy("housing", 300_000_000, cal({ areaSqm: 59, calamityBuildingValue: 100_000_000, isFirstHome: true }));
  it("1차 §92 1,000,000 + 생애최초 2,000,000", () => {
    expect(r.reductionType).toBe("calamity");
    expect(r.calamityDetail?.amount).toBe(1_000_000);
    expect(r.stackedReduction).toMatchObject({ type: "first_home", amount: 2_000_000, remainingTax: 2_000_000 });
    expect(r.reductionAmount).toBe(3_000_000);
    expect(total0(r)).toBe(0);
    expect(r.warnings.join()).toContain("천재지변 피해(§92) 면제와 다른 감면을 함께 적용");
    expect(r.steps.map((s) => s.label)).toContain("천재지변 피해 감면");
  });
});

describe("Zod ⑫ — 새 필드 통과·거부", () => {
  const body = {
    propertyType: "building", acquisitionCause: "new_construction", acquiredBy: "individual", reportedPrice: 0, constructionCost: 200_000_000,
    balancePaymentDate: "2026-06-01",
    isCalamityReduction: true, calamityLossDate: "2025-03-01", calamityOldFloorArea: 100, calamityNewFloorArea: 120, calamityBuildingValue: 1,
    calamityBereavedRelation: "child", calamityDeathConfirmed: true,
  };
  it("통과 — 값이 strip되지 않는다", () => {
    const p = acquisitionTaxInputSchema.parse(body);
    expect(p).toMatchObject({ calamityLossDate: "2025-03-01", calamityNewFloorArea: 120, calamityBereavedRelation: "child", calamityDeathConfirmed: true });
  });
  it("거부", () => {
    expect(acquisitionTaxInputSchema.safeParse({ ...body, calamityBereavedRelation: "uncle" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, calamityNewFloorArea: -1 }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, calamityDeathConfirmed: "yes" }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse({ ...body, calamityLossDate: "2025/03/01" }).success).toBe(false);
  });
});
