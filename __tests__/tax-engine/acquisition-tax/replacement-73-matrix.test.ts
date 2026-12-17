/**
 * 토지수용 대체취득 감면(지특법 §73) 케이스 매트릭스 — 계획서 §8 #2·#4~#7·#9~#11·#13~#19 + 필수 미입력 불성립
 * (#1·#3·#8·#12는 replacement-73-pre-anchor.test.ts)
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const D = "2025-06-10";
const reasons = (r: ReturnType<typeof replBuy>) => (r.replacementDetail?.ineligibleReasons ?? []).join(" | ");
const parts = (r: ReturnType<typeof replBuy>) => [r.acquisitionTax, r.ruralSpecialTax, r.localEducationTax];

describe("#2 보상금 ≥ 가액 → 초과액 0 → 전액 면제", () => {
  it("5억 · 보상금 5억", () => {
    const r = replBuy(500_000_000, 500_000_000, D);
    expect(r.replacementDetail?.excess).toBe(0);
    expect(r.reductionAmount).toBe(5_000_000);
    expect(r.localEducationTaxReduction).toBe(500_000);
    expect(r.ruralSpecialTaxReduction).toBe(1_000_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
  it("보상금이 가액보다 커도 초과액은 0 (음수 아님)", () => {
    const r = replBuy(500_000_000, 900_000_000, D);
    expect(r.replacementDetail?.excess).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
});

describe("#4 2018.12.31. 이전 비입증 — 새 시가표준액 − 종전 수용 당시 시가표준액 (영 §34①2호 2011.1.1. 시행본)", () => {
  const base = {
    acquisitionCause: "new_construction", constructionCost: 400_000_000, usageApprovalDate: "2016-05-10", balancePaymentDate: undefined,
    standardValue: 300_000_000, replacementPriceProven: false, replacementOldStandardValue: 250_000_000,
    replacementStartDate: "2015-01-01", replacementBasisDate: "2015-09-01", replacementContractDate: "2015-06-01",
  } as Partial<AcquisitionTaxInput>;
  it("초과액 5천만 × 2.8%", () => {
    const r = replBuy(0, 0, "2016-05-10", base);
    expect(parts(r)).toEqual([11_200_000, 800_000, 640_000]);
    expect(r.replacementDetail?.excessMethod).toBe("standard_value_diff");
    expect(r.replacementDetail?.excess).toBe(50_000_000);
    expect(r.reductionAmount).toBe(9_800_000);
    expect(r.localEducationTaxReduction).toBe(560_000);
    expect(r.ruralSpecialTaxReduction).toBe(700_000);
    expect(r.totalTaxAfterReduction).toBe(1_580_000);
  });
  it("입증 취득이면 취득가격 − 보상금(2019 이후와 같은 산식)", () => {
    const r = replBuy(0, 350_000_000, "2016-05-10", { ...base, replacementPriceProven: true, replacementOldStandardValue: undefined });
    expect(r.replacementDetail?.excessMethod).toBe("price_minus_compensation");
    expect(r.replacementDetail?.excess).toBe(50_000_000);
  });
  it("비입증인데 종전 시가표준액·새 시가표준액·입증 여부가 비면 불성립 + 입력 사유", () => {
    expect(reasons(replBuy(0, 0, "2016-05-10", { ...base, replacementOldStandardValue: undefined }))).toContain("종전 부동산의 시가표준액을 입력");
    expect(reasons(replBuy(0, 0, "2016-05-10", { ...base, standardValue: undefined }))).toContain("새로 취득한 부동산의 시가표준액을 입력");
    const noProof = replBuy(0, 0, "2016-05-10", { ...base, replacementPriceProven: undefined });
    expect(reasons(noProof)).toContain("입증 취득");
    expect(noProof.reductionAmount).toBe(0);
  });
  it("2019.1.1. 이후 취득은 입증 여부를 묻지 않는다(시가표준액 차이 경로 없음)", () => {
    const r = replBuy(500_000_000, 300_000_000, D, { replacementPriceProven: false, replacementOldStandardValue: 1 });
    expect(r.replacementDetail?.excessMethod).toBe("price_minus_compensation");
    expect(r.reductionAmount).toBe(3_000_000);
  });
});

describe("#5·#19 토지 4% · 공매·경매·교환", () => {
  const land = { propertyType: "land", replacementStartDate: "2019-01-01", replacementBasisDate: "2019-06-10", replacementContractDate: "2019-12-01" } as Partial<AcquisitionTaxInput>;
  it("#5 2020-03 토지 매매 4억 · 보상금 3.5억", () => {
    const r = replBuy(400_000_000, 350_000_000, "2020-03-10", land);
    expect(parts(r)).toEqual([16_000_000, 800_000, 1_600_000]);
    expect(r.reductionAmount).toBe(14_000_000);
    expect(r.localEducationTaxReduction).toBe(1_400_000);
    expect(r.ruralSpecialTaxReduction).toBe(700_000);
    expect(r.totalTaxAfterReduction).toBe(2_300_000);
  });
  it("#19 공매·경매(auction)·교환(exchange) — 같은 감면 + 경매·교환 확인 필요 고지", () => {
    for (const cause of ["auction", "exchange"] as const) {
      const r = replBuy(400_000_000, 350_000_000, "2020-03-10", { ...land, acquisitionCause: cause });
      expect(r.reductionAmount).toBe(14_000_000);
      expect(r.totalTaxAfterReduction).toBe(2_300_000);
      expect(r.replacementDetail?.warnings.join(" ")).toContain("직접 해석례를 찾지 못했습니다");
    }
  });
});

describe("#6·#7·#11 농지 2년 · 지역 2호", () => {
  const farm = {
    propertyType: "land_farmland", replacementIsSelfFarmer: true, replacementStartDate: "2022-06-01",
    replacementBasisDate: "2023-01-10", replacementContractDate: "2024-01-01",
  } as Partial<AcquisitionTaxInput>;
  it("#6 자경농민 — 수령 2023-01-10 → 취득 2024-12-10 (2년 기한 2025-01-10)", () => {
    const r = replBuy(100_000_000, 60_000_000, "2024-12-10", farm);
    expect(parts(r)).toEqual([3_000_000, 200_000, 200_000]);
    expect(r.replacementDetail?.deadline).toBe("2025-01-10");
    expect(r.reductionAmount).toBe(1_800_000);
    expect(r.localEducationTaxReduction).toBe(120_000);
    expect(r.ruralSpecialTaxReduction).toBe(120_000);
    expect(r.totalTaxAfterReduction).toBe(1_360_000);
  });
  it("#7 자경농민 아님 → 1년 기한(2024-01-10) 초과 → 불성립", () => {
    const r = replBuy(100_000_000, 60_000_000, "2024-12-10", { ...farm, replacementIsSelfFarmer: false });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(3_400_000);
    expect(reasons(r)).toContain("2024-01-10");
  });
  it("#11 농지 2호 — 그 밖의 지역 + 지정지역 아님 → #6과 같다 · 지정지역이면 불성립", () => {
    const ok = replBuy(100_000_000, 60_000_000, "2024-12-10", { ...farm, replacementRegion: "other", replacementInDesignatedArea: false });
    expect(ok.totalTaxAfterReduction).toBe(1_360_000);
    const bad = replBuy(100_000_000, 60_000_000, "2024-12-10", { ...farm, replacementRegion: "other", replacementInDesignatedArea: true });
    expect(bad.reductionAmount).toBe(0);
  });
});

describe("#9·#10 시기·부재부동산·사치성·지역(1호)", () => {
  it("#9 대체 계약일 < 사업인정고시일 → 불성립(조심2023지4713)", () => {
    const r = replBuy(500_000_000, 300_000_000, D, { replacementContractDate: "2023-12-31" });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(6_500_000);
    expect(reasons(r)).toContain("사업인정고시일");
  });
  it("#9b 계약일 = 사업인정고시일 당일은 대상", () => {
    expect(replBuy(500_000_000, 300_000_000, D, { replacementContractDate: "2024-01-01" }).reductionAmount).toBe(3_000_000);
  });
  it("#10 부재부동산 yes → 0", () => {
    const r = replBuy(500_000_000, 300_000_000, D, { replacementAbsentee: "yes" });
    expect(r.reductionAmount).toBe(0);
    expect(r.totalTaxAfterReduction).toBe(6_500_000);
    expect(reasons(r)).toContain("부재부동산");
  });
  it("#10 사치성 → 0", () => {
    const r = replBuy(500_000_000, 300_000_000, D, { isLuxuryProperty: true, luxuryType: "luxury_housing" });
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("사치성");
  });
  it("#10 1호 「그 밖」 / 연접 시·도 + 지정지역 → 0 · 연접 시·도 + 지정지역 아님은 대상", () => {
    expect(replBuy(500_000_000, 300_000_000, D, { replacementRegion: "other", replacementInDesignatedArea: false }).reductionAmount).toBe(0);
    expect(replBuy(500_000_000, 300_000_000, D, { replacementRegion: "adjacent_sido", replacementInDesignatedArea: true }).reductionAmount).toBe(0);
    expect(replBuy(500_000_000, 300_000_000, D, { replacementRegion: "adjacent_sido", replacementInDesignatedArea: false }).reductionAmount).toBe(3_000_000);
    expect(replBuy(500_000_000, 300_000_000, D, { replacementRegion: "adjacent_sigungu" }).reductionAmount).toBe(3_000_000);
  });
});

describe("#13 §73③ 환매권 행사 매수 — 전액 면제 · 요건 미적용", () => {
  it("2025-06 토지 4억", () => {
    const r = replBuy(400_000_000, 0, D, {
      propertyType: "land", replacementPath: "repurchase",
      replacementStartKind: undefined, replacementStartDate: undefined, replacementCompensationTotal: undefined, replacementCompensationUsed: undefined,
      replacementBasisKind: undefined, replacementBasisDate: undefined, replacementContractDate: undefined, replacementRegion: undefined, replacementAbsentee: undefined,
    });
    expect(parts(r)).toEqual([16_000_000, 800_000, 1_600_000]);
    expect(r.reductionAmount).toBe(16_000_000);
    expect(r.localEducationTaxReduction).toBe(1_600_000);
    expect(r.ruralSpecialTaxReduction).toBe(800_000);
    expect(r.totalTaxAfterReduction).toBe(0);
    expect(r.legalBasis.join(" ")).toContain("농어촌특별세법 시행령 §4④");
  });
});

describe("#14 이미 충당한 보상금 차감 (D-4)", () => {
  it("보상금 3억 · 충당 2억 → 사용 가능 1억 → 초과액 4억", () => {
    const r = replBuy(500_000_000, 300_000_000, D, { replacementCompensationUsed: 200_000_000 });
    expect(r.replacementDetail?.usableCompensation).toBe(100_000_000);
    expect(r.replacementDetail?.excess).toBe(400_000_000);
    expect(r.reductionAmount).toBe(1_000_000);
    expect(r.localEducationTaxReduction).toBe(100_000);
    expect(r.ruralSpecialTaxReduction).toBe(200_000);
    expect(r.totalTaxAfterReduction).toBe(5_200_000);
  });
  it("충당이 보상금 합계를 넘으면 불성립", () => {
    expect(reasons(replBuy(500_000_000, 300_000_000, D, { replacementCompensationUsed: 300_000_001 }))).toContain("넘습니다");
  });
});

describe("#15 민법 §160③ 말일 — 2024-02-29 수령", () => {
  const feb = { replacementBasisDate: "2024-02-29", replacementContractDate: "2025-02-01" } as Partial<AcquisitionTaxInput>;
  it("취득 2025-02-28 감면 / 2025-03-01 불성립", () => {
    const ok = replBuy(500_000_000, 300_000_000, "2025-02-28", feb);
    expect(ok.replacementDetail?.deadline).toBe("2025-02-28");
    expect(ok.reductionAmount).toBe(3_000_000);
    expect(replBuy(500_000_000, 300_000_000, "2025-03-01", feb).reductionAmount).toBe(0);
  });
  it("수령 전 취득도 기간 안이면 감면(조심2022지0522)", () => {
    expect(replBuy(500_000_000, 300_000_000, "2024-05-01", { replacementBasisDate: "2024-06-10", replacementContractDate: "2024-03-01" }).reductionAmount).toBe(3_000_000);
  });
  it("건축 중 주택 분양은 분양계약일이 기한 판정일", () => {
    const presale = { replacementIsPresale: true, replacementPresaleDate: "2025-06-10" } as Partial<AcquisitionTaxInput>;
    expect(replBuy(500_000_000, 300_000_000, "2026-08-01", presale).reductionAmount).toBe(3_000_000);
    expect(reasons(replBuy(500_000_000, 300_000_000, "2026-08-01", { ...presale, replacementPresaleDate: undefined }))).toContain("분양계약일");
  });
});

describe("#16 2011.1.1. 전 취득", () => {
  it("2010-12-31 → 0 + 고지", () => {
    const r = replBuy(500_000_000, 300_000_000, "2010-12-31");
    expect(r.reductionAmount).toBe(0);
    expect(reasons(r)).toContain("2011.1.1. 전");
  });
  it("2011-01-01 당일은 판정 대상(입증 여부를 묻는다)", () => {
    expect(reasons(replBuy(500_000_000, 300_000_000, "2011-01-01"))).not.toContain("2011.1.1. 전");
  });
});

describe("#17 §180 단서 — §73은 다른 감면과 함께 적용(순차 · 상세는 replacement-73-stack.test.ts)", () => {
  it("3억 생애최초 + 대체취득 — §73 먼저, 남은 초과액 세액에 생애최초 (큰 1건이 아니다)", () => {
    // 본세 3,000,000 · 보상금 1억 → 초과액 2억 × 1% = 2,000,000 → §73 1,000,000 + 남은 2,000,000(≤200만) 생애최초 면제
    const a = replBuy(300_000_000, 100_000_000, D, { isFirstHome: true });
    expect(a.replacementDetail?.amount).toBe(1_000_000);
    expect(a.stackedReduction).toMatchObject({ type: "first_home", amount: 2_000_000, remainingTax: 2_000_000 });
    expect(a.reductionAmount).toBe(3_000_000);
    expect(a.reductionType).toBe("replacement");
    // 보상금 2.9억 → 초과액 1천만 → 남은 100,000 → §73 2,900,000 + 생애최초 100,000(남은 세액까지)
    const b = replBuy(300_000_000, 290_000_000, D, { isFirstHome: true });
    expect(b.replacementDetail?.amount).toBe(2_900_000);
    expect(b.stackedReduction?.amount).toBe(100_000);
    expect(b.reductionAmount).toBe(3_000_000);
  });
  it("토글 꺼짐 → 후보·detail 없음", () => {
    const r = replBuy(500_000_000, 300_000_000, D, { isReplacementReduction: false });
    expect(r.replacementDetail).toBeUndefined();
    expect(r.reductionAmount).toBe(0);
  });
});

describe("#18 취득 원인 — 증여·상속 등은 불성립(카드 미노출은 화면 몫 · 엔진 방어)", () => {
  it("증여·상속·부담부증여", () => {
    for (const cause of ["gift", "inheritance", "burdened_gift"] as const) {
      const r = replBuy(500_000_000, 300_000_000, D, { acquisitionCause: cause, standardValue: 500_000_000 });
      expect(r.reductionType).not.toBe("replacement");
      expect(reasons(r)).toContain("취득 원인");
    }
  });
});

describe("필수 미입력은 0·false로 메꾸지 않고 불성립 + 입력 사유", () => {
  const cases: [string, Partial<AcquisitionTaxInput>, string][] = [
    ["경로", { replacementPath: undefined }, "선택"],
    ["시기 종류", { replacementStartKind: undefined }, "시기 종류"],
    ["사업인정고시일", { replacementStartDate: undefined }, "사업인정고시일"],
    ["보상금 합계", { replacementCompensationTotal: undefined }, "보상금 합계"],
    ["이미 충당(빈칸≠0)", { replacementCompensationUsed: undefined }, "충당한 보상금"],
    ["기산일 종류", { replacementBasisKind: undefined }, "마지막으로 받은 날의 종류"],
    ["기산일", { replacementBasisDate: undefined }, "마지막으로 받은 날"],
    ["계약일", { replacementContractDate: undefined }, "계약일"],
    ["지역", { replacementRegion: undefined }, "지역"],
    ["지정지역 여부", { replacementRegion: "other", replacementInDesignatedArea: undefined, propertyType: "land_farmland" }, "지정지역"],
    ["부재부동산", { replacementAbsentee: undefined }, "부재부동산"],
  ];
  for (const [name, x, text] of cases) {
    it(name, () => {
      const r = replBuy(500_000_000, 300_000_000, D, x);
      expect(r.reductionAmount).toBe(0);
      expect(r.replacementDetail?.isEligible).toBe(false);
      expect(reasons(r)).toContain(text);
    });
  }
});

describe("D-14 동액이면 나중 후보(§73)가 이긴다 · 부가세 감면분 농특세 0", () => {
  it("감면분 농특세는 비과세 — ruralSpecialTaxOnReduction 없음", () => {
    const r = replBuy(500_000_000, 300_000_000, D);
    expect(r.ruralSpecialTaxOnReduction).toBeUndefined();
    expect(r.legalBasis).toContain("농어촌특별세법 시행령 §4⑦5호");
    expect(r.legalBasis).toContain("지방세특례제한법 §177의2①2호");
  });
});

describe("Date 문자열 입력도 그대로 판정(⑭ Zod 통과 후 문자열)", () => {
  it("calcAcquisitionTax가 문자열 날짜로 동작한다", () => {
    const r = calcAcquisitionTax({
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 500_000_000,
      balancePaymentDate: D, houseCountAfter: 1, isRegulatedArea: false, areaSqm: 100, isReplacementReduction: true,
      replacementPath: "replacement", replacementStartKind: "negotiated_contract", replacementStartDate: "2024-01-01",
      replacementCompensationTotal: 300_000_000, replacementCompensationUsed: 0, replacementBasisKind: "last_payment",
      replacementBasisDate: "2024-06-10", replacementContractDate: "2025-05-01", replacementRegion: "same_sido", replacementAbsentee: "no",
    } as AcquisitionTaxInput);
    expect(r.reductionType).toBe("replacement");
  });
});
