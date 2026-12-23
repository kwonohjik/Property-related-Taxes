/**
 * AR-02 (취득세 감면 코드 리뷰 2026-12 · R1-01·R1-05 · Q-2·Q-5) — 공유지분 취득의 감면 가액 요건은 주택 전체 가액.
 * 조세심판원 2025지2487(2026.5.28.) 「취득당시가액은 각 공유지분의 가액이 아니라 주택 전체의 가액을 기준으로 판단」(§36의3 사건).
 * §36의5 12억 · §31의3② 3억(수도권 6억)도 같은 문언이라 같은 기준 + 「확인 필요」 고지(유추).
 * 전체 가액 = 지분 가액 ÷ 지분율. 감면액·과세표준은 지분 가액 그대로.
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import { rentalBuy } from "../_helpers/private-rental";
import { replBuy } from "../_helpers/replacement";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";

const calc = (x: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({
    propertyType: "housing",
    acquisitionCause: "purchase",
    acquiredBy: "individual",
    reportedPrice: 500_000_000,
    balancePaymentDate: "2026-03-01",
    houseCountAfter: 1,
    isRegulatedArea: false,
    areaSqm: 100,
    ...x,
  } as AcquisitionTaxInput);
const birth = { isBirthChildcare: true, childBirthDate: "2026-01-10", birthOneHomeHousehold: true };
const notice = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("조세심판원 2025지2487") && w.includes("주택 전체 가액"));

describe("생애최초 §36의3 — 전체 가액으로 가액 요건", () => {
  it("20억 주택 1/2(지분가 10억) → 12억 초과 불성립 (종전 1,000,000 감면)", () => {
    const r = calc({ reportedPrice: 1_000_000_000, acquisitionOwnershipShare: 0.5, isFirstHome: true });
    expect(r.reductionType).not.toBe("first_home");
    expect(r.reductionAmount ?? 0).toBe(0);
    expect(notice(r)[0]).toContain("주택 전체 가액 2,000,000,000원");
    expect(notice(r)[0]).not.toContain("확인 필요 —"); // 직접 결정 — 유추 고지 없음
  });

  it("대조군 — 10억 주택 1/2(지분가 5억) → 12억 이하 성립 · 한도 200만 × 1/2", () => {
    const r = calc({ reportedPrice: 500_000_000, acquisitionOwnershipShare: 0.5, isFirstHome: true });
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(1_000_000);
  });

  it("소형 — 비수도권 5억 주택 1/2(지분가 2.5억)·59㎡ → 3억 초과라 일반 200만 × 1/2 = 1,000,000 (종전 1,500,000)", () => {
    const r = calc({ reportedPrice: 250_000_000, acquisitionOwnershipShare: 0.5, isFirstHome: true, isSmallHouseFirstHome: true, areaSqm: 59, isMetropolitanRegion: false });
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(1_000_000);
  });

  it("종전 ①(2021) 비수도권 5억 주택 1/2(지분가 2.5억) → 3억 초과 불성립 (종전 1,250,000)", () => {
    const r = calc({ reportedPrice: 250_000_000, acquisitionOwnershipShare: 0.5, isFirstHome: true, firstHomeIncomeWithin70M: true, balancePaymentDate: "2021-06-01", isMetropolitanRegion: false });
    expect(r.reductionAmount ?? 0).toBe(0);
  });

  it("종전 ①(2021) 2.8억 주택 1/2(지분가 1.4억) → 1.5억 초과라 50% = 700,000 (종전 전액 1,400,000)", () => {
    const r = calc({ reportedPrice: 140_000_000, acquisitionOwnershipShare: 0.5, isFirstHome: true, firstHomeIncomeWithin70M: true, balancePaymentDate: "2021-06-01", isMetropolitanRegion: false });
    expect(r.acquisitionTax).toBe(1_400_000);
    expect(r.reductionType).toBe("first_home");
    expect(r.reductionAmount).toBe(700_000);
  });
});

describe("출산·양육 §36의5 — 전체 가액 + 유추 확인 필요 (Q-5)", () => {
  it("20억 주택 1/2(지분가 10억) → 12억 초과 불성립 (종전 5,000,000)", () => {
    const r = calc({ reportedPrice: 1_000_000_000, acquisitionOwnershipShare: 0.5, ...birth });
    expect(r.reductionType).not.toBe("birth_childcare");
    expect(r.reductionAmount ?? 0).toBe(0);
    expect(notice(r).some((w) => w.startsWith("출산·양육 감면") && w.includes("직접 결정이 없어 확인 필요"))).toBe(true);
  });

  it("대조군 — 10억 주택 1/2(지분가 5억) → 성립 · 고지는 성립에도 실린다", () => {
    const r = calc({ reportedPrice: 500_000_000, acquisitionOwnershipShare: 0.5, ...birth });
    expect(r.reductionType).toBe("birth_childcare");
    expect(notice(r).some((w) => w.startsWith("출산·양육 감면"))).toBe(true);
  });
});

describe("민간임대 §31의3② — 전체 가액 + 유추 확인 필요 (Q-2)", () => {
  it("비수도권 5억 공동주택 1/2(지분가 2.5억) 55㎡ → 3억 초과 제외 (종전 2,125,000)", () => {
    const r = rentalBuy(250_000_000, "2026-03-01", { acquisitionOwnershipShare: 0.5 });
    expect(r.privateRentalDetail?.isEligible).toBe(false);
    expect(r.reductionType).not.toBe("private_rental");
    expect(r.privateRentalDetail?.ineligibleReasons.join(" ")).toContain("500,000,000원 — 주택 전체");
    expect(notice(r).some((w) => w.startsWith("민간임대사업자 감면") && w.includes("확인 필요"))).toBe(true);
  });

  it("대조군 — 단독 2.5억은 성립", () => {
    expect(rentalBuy(250_000_000, "2026-03-01").privateRentalDetail?.isEligible).toBe(true);
  });
});

describe("⑧·⑫ 소형주택 대조도 전체 가액 (3중 패턴)", () => {
  const form: FormState = {
    ...INITIAL_FORM,
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: "250000000", balancePaymentDate: "2025-06-01", areaSqm: "59", natHousingKind: "collective", houseCountAfter: "1",
    isMetropolitanRegion: false, isFirstHome: true, isSmallHouseFirstHome: true, acquisitionOwnershipShare: "0.5",
  };
  it("⑧ 비수도권 5억 주택 1/2 → 3억 초과로 5단계 차단 · 단독 2.5억은 통과", () => {
    expect(validateStep(5, form)).toMatch(/3억/);
    expect(validateStep(5, { ...form, acquisitionOwnershipShare: "1" })).toBeNull();
  });
  it("⑫ 같은 입력 → 400 · 단독은 통과", () => {
    const base = {
      propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
      reportedPrice: 250_000_000, balancePaymentDate: "2025-06-01", areaSqm: 59, houseCountAfter: 1,
      isMetropolitanRegion: false, isFirstHome: true, isSmallHouseFirstHome: true,
    };
    expect(acquisitionTaxInputSchema.safeParse({ ...base, acquisitionOwnershipShare: 0.5 }).success).toBe(false);
    expect(acquisitionTaxInputSchema.safeParse(base).success).toBe(true);
  });
});

describe("X-04 (후속 리뷰 2026-12-22) — §73 뒤 순차 적용한 생애최초의 6호 재적용도 전체 가액으로 구간 판정", () => {
  // 2021-06-01 · 지분 1/2 1.4억(전체 2.8억 → 종전 ① 1.5억 초과 50% 구간) · 100㎡ · 보상금 0.4억
  // 본세: §73 면제 400,000 → 남은 1,000,000 × 50% = 500,000(전체 가액 구간). 6호: 남은 과세표준 2,000,000 × 50% → 6호 100,000 감면
  // 종전은 지분 가액 1.4억(1.5억 이하 면제 구간)으로 판정해 남은 6호 200,000 전액을 감면했다
  it("6호 감면 200,000 → 100,000 · 감면 뒤 합계 650,000 → 750,000", () => {
    const r = replBuy(140_000_000, 40_000_000, "2021-06-01", {
      acquisitionOwnershipShare: 0.5, isFirstHome: true, firstHomeIncomeWithin70M: true, isMetropolitanRegion: false,
      replacementStartDate: "2020-01-01", replacementBasisDate: "2020-12-01", replacementContractDate: "2021-05-01",
    });
    expect(r.replacementDetail?.amount).toBe(400_000);
    expect(r.stackedReduction?.type).toBe("first_home");
    expect(r.stackedReduction?.amount).toBe(500_000);
    expect(r.stackedReduction?.ruralSpecialTaxReduction).toBe(100_000);
    expect(r.totalTaxAfterReduction).toBe(750_000);
  });
});
