import { describe, it, expect } from "vitest";
import { calcAcquisitionFundPresumption } from "@/lib/tax-engine/gift-deemed/acquisition-fund-presumption";
import type { AcquisitionFundExclusionCheck } from "@/lib/tax-engine/gift-deemed/types";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";

const E = 100_000_000;
const calc = (value: number, proven: number, check?: Partial<AcquisitionFundExclusionCheck>, subType: "acquisition" | "debt_repayment" = "acquisition") =>
  calcAcquisitionFundPresumption({
    subType,
    acquisitionValue: value,
    provenAmount: proven,
    exclusionCheck: check && {
      acquisitionDate: new Date(Date.UTC(2025, 2, 15)),
      ageBand: "age40plus",
      assetClass: "house",
      priorHouseAmount: 0,
      priorOtherAmount: 0,
      priorDebtAmount: 0,
      ...check,
    },
  });

describe("§45 교재 「자금출처 증여추정 사례」 (상증령 §34① 단서)", () => {
  it.each([
    [8 * E, 7.5 * E, 1.6 * E, 0],
    [9 * E, 7 * E, 1.8 * E, 2 * E],
    [15 * E, 14 * E, 2 * E, 0],
    [19 * E, 16 * E, 2 * E, 3 * E],
  ])("취득 %i · 입증 %i → 기준 %i · 증여추정 %i", (value, proven, threshold, expected) => {
    const r = calc(value, proven);
    expect(r.thresholdEcho?.threshold).toBe(threshold);
    expect(r.deemedGiftValue).toBe(expected);
  });
});

describe("§45 증여추정 배제기준 (사무처리규정 §42①)", () => {
  it("40세 이상 주택 2억 · 입증 0 · 10년 내 다른 건 없음 → 배제", () => {
    const r = calc(2 * E, 0, {});
    expect(r.fundExclusion?.status).toBe("excluded");
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("배제기준");
  });

  it.each([
    ["under30", "house", 0.5 * E],
    ["under30", "other", 0.5 * E],
    ["age30to39", "house", 1.5 * E],
    ["age30to39", "other", 0.5 * E],
    ["age40plus", "house", 3 * E],
    ["age40plus", "other", 1 * E],
  ] as const)("%s %s — 기준 금액과 같으면 미달이 아니고, 1원 적으면 미달", (ageBand, assetClass, limit) => {
    expect(calc(limit, 0, { ageBand, assetClass }).fundExclusion?.status).toBe("not_excluded");
    expect(calc(limit - 1, 0, { ageBand, assetClass }).fundExclusion?.status).toBe("excluded");
  });

  it("채무상환 기준은 전 연령 5천만원", () => {
    expect(calc(0.5 * E, 0, {}, "debt_repayment").fundExclusion?.status).toBe("not_excluded");
    expect(calc(0.5 * E - 1, 0, {}, "debt_repayment").fundExclusion?.status).toBe("excluded");
  });

  it("10년 합계에는 이번 건이 더해진다 — 직전 2억 + 이번 1억 = 주택 3억", () => {
    const r = calc(1 * E, 0, { priorHouseAmount: 2 * E });
    expect(r.fundExclusion?.rows?.find((x) => x.category === "house")?.amount).toBe(3 * E);
    expect(r.fundExclusion?.status).toBe("not_excluded");
  });

  it("각 항목이 미달해도 총액한도(40세 이상 4억) 이상이면 배제하지 않는다", () => {
    const r = calc(2.9 * E, 0, { priorOtherAmount: 0.9 * E, priorDebtAmount: 0.4 * E });
    expect(r.fundExclusion?.rows?.filter((x) => !x.below).map((x) => x.category)).toEqual(["total"]);
    expect(r.deemedGiftValue).toBe(2.9 * E);
  });

  it("2020.7.20. 전 취득분은 적용하지 않는다", () => {
    const before = calc(2 * E, 0, { acquisitionDate: new Date(Date.UTC(2020, 6, 19)) });
    expect(before.fundExclusion?.status).toBe("before_criteria");
    expect(before.deemedGiftValue).toBe(2 * E);
    expect(calc(2 * E, 0, { acquisitionDate: new Date(Date.UTC(2020, 6, 20)) }).deemedGiftValue).toBe(0);
  });

  it("입력이 없으면 판정하지 않고 종전대로 추정한다", () => {
    const r = calc(2 * E, 0);
    expect(r.fundExclusion?.status).toBe("not_judged");
    expect(r.deemedGiftValue).toBe(2 * E);
  });
});

describe("§45 배제기준 — 폼 → 검증 → 변환 → Zod → 엔진", () => {
  const form: DeemedFormState = {
    ...INITIAL_DEEMED,
    type: "acquisition_fund_presumption",
    giftDate: "2025-03-15",
    afAcquisitionValue: "200000000",
    afAgeBand: "age40plus",
    afAssetClass: "house",
    afPriorHouse: "0",
    afPriorOther: "0",
    afPriorDebt: "0",
  };

  it("JSON 왕복 후 Zod를 지나 엔진이 배제한다", () => {
    expect(validateDeemedInput(form)).toBeNull();
    const body = JSON.parse(JSON.stringify(buildDeemedGiftInput(form)));
    const parsed = deemedGiftInputSchema.parse(body);
    if (parsed.type !== "acquisition_fund_presumption") throw new Error("type");
    expect(calcAcquisitionFundPresumption(parsed).fundExclusion?.status).toBe("excluded");
  });

  it("연령을 고르면 직전 10년 합계 공란·재산 구분 미선택을 막는다", () => {
    expect(validateDeemedInput({ ...form, afPriorOther: "" })).toContain("없으면 0");
    expect(validateDeemedInput({ ...form, afAssetClass: "" })).toContain("구분");
    const body = JSON.parse(JSON.stringify(buildDeemedGiftInput({ ...form, afAssetClass: "" })));
    expect(deemedGiftInputSchema.safeParse(body).success).toBe(false);
  });

  it("연령 미선택이면 exclusionCheck를 보내지 않는다", () => {
    expect(buildDeemedGiftInput({ ...form, afAgeBand: "" })).not.toHaveProperty("exclusionCheck");
  });
});
