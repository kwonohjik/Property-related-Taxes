/**
 * 조정대상지역 주택 증여 중과(「지방세법」 §13의2②)는 시가표준액 3억원 이상인지로 갈린다 —
 * 비워 두면 0원(3억 미만)으로 판정돼 12%가 3.5%로 계산됐다. 판정이 갈리는 입력은 ⑧·⑫가 막는다.
 *
 * 격자: 「필요하다」는 판정은 시가표준액을 비웠을 때와 3억원을 넣었을 때의 세액이 다른 것과 정확히 같아야 한다.
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { giftSurchargeStandardValueIssue } from "@/lib/tax-engine/acquisition-gift-std-value";
import { giftSurchargeWholeValueIssue } from "@/lib/tax-engine/acquisition-gift-std-value";
import { houseLandForGiftOnly } from "@/lib/tax-engine/acquisition-gift-std-value";
import { houseLandOnlyIssue } from "@/lib/tax-engine/acquisition-low-price";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const MESSAGE = /조정대상지역 주택의 증여 중과/;
const WHOLE = /지분만 증여받으면/;
const HOUSE_LAND = /부속토지만 증여받으면/;

const gift = (o: Partial<AcquisitionTaxInput> = {}): AcquisitionTaxInput => ({
  propertyType: "housing", acquisitionCause: "gift", acquiredBy: "individual", reportedPrice: 0,
  marketValue: 1_000_000_000, contractDate: "2026-07-01", areaSqm: 84, houseCountAfter: 1,
  isRegulatedArea: true, ...o,
});

describe("세액 — 시가표준액이 판정을 가른다", () => {
  it("비움 3.5% 38,000,000원 · 7억 12% 124,000,000원", () => {
    expect(calcAcquisitionTax(gift()).totalTax).toBe(38_000_000);
    expect(calcAcquisitionTax(gift({ standardValue: 700_000_000 })).totalTax).toBe(124_000_000);
  });
});

describe("판정식 = 「빈 칸과 3억원의 세액이 다르다」", () => {
  const CAUSES: [string, Partial<AcquisitionTaxInput>][] = [
    ["증여", {}],
    ["기부", { acquisitionCause: "donation" }],
    ["부담부증여(타인)", { acquisitionCause: "burdened_gift", encumbrance: 200_000_000, giftorRelation: "other" }],
    ["부담부증여(직계)", { acquisitionCause: "burdened_gift", encumbrance: 200_000_000, giftorRelation: "lineal_ascendant" }],
    ["가족 매매 · 지급 증명 없음", { acquisitionCause: "purchase", reportedPrice: 500_000_000, balancePaymentDate: "2026-07-01", saleSellerRelation: "lineal_ascendant" }],
    ["가족 매매 · 일부 증명(2025)", { acquisitionCause: "purchase", reportedPrice: 500_000_000, balancePaymentDate: "2025-07-01", saleSellerRelation: "lineal_ascendant", saleProvenPayment: 200_000_000 }],
    ["가족 매매 · 전액 증명", { acquisitionCause: "purchase", reportedPrice: 900_000_000, balancePaymentDate: "2026-07-01", saleSellerRelation: "lineal_ascendant", saleProvenPayment: 900_000_000 }],
    ["매매", { acquisitionCause: "purchase", reportedPrice: 500_000_000, balancePaymentDate: "2026-07-01" }],
  ];
  const VARIANTS: [string, Partial<AcquisitionTaxInput>][] = [
    ["기본", {}],
    ["비조정", { isRegulatedArea: false }],
    ["1세대1주택 증여자", { giftorIs1HHHolder: true }],
    ["1세대1주택 배우자", { giftorIs1HHHolder: true, giftorRelation: "spouse" }],
    ["이혼 재산분할", { specialRateType: "divorce_division" }],
    ["공유물분할", { specialRateType: "co_ownership_split" }],
    ["2020.8.12. 전", { contractDate: "2020-07-01", balancePaymentDate: "2020-07-01" }],
    ["고급주택", { isLuxuryProperty: true, luxuryType: "luxury_housing" }],
    ["비주택", { propertyType: "land" }],
  ];
  const grid = CAUSES.flatMap(([c, co]) => VARIANTS.map(([v, vo]) => [`${c} · ${v}`, { ...co, ...vo }] as const));

  it("격자는 양쪽을 모두 담는다", () => {
    const needed = grid.filter(([, o]) => giftSurchargeStandardValueIssue(gift(o)) !== null).length;
    expect(needed).toBeGreaterThan(10);
    expect(grid.length - needed).toBeGreaterThan(10);
  });

  it.each(grid)("%s", (_, o) => {
    const input = gift(o);
    const differs = calcAcquisitionTax(input).totalTax !== calcAcquisitionTax({ ...input, standardValue: 300_000_000 }).totalTax;
    expect(giftSurchargeStandardValueIssue(input) !== null).toBe(differs);
  });

  /** 지분 50% · 지분분 시가표준액 2억 — 전체 주택 값이 판정을 가르는 것과 정확히 같아야 한다 */
  const share = (o: Partial<AcquisitionTaxInput>) => gift({ acquisitionOwnershipShare: 0.5, standardValue: 200_000_000, ...o });

  it("지분 격자도 양쪽을 모두 담는다", () => {
    const needed = grid.filter(([, o]) => giftSurchargeWholeValueIssue(share(o)) !== null).length;
    expect(needed).toBeGreaterThan(10);
    expect(grid.length - needed).toBeGreaterThan(10);
  });

  it.each(grid)("지분 · %s", (_, o) => {
    const input = share(o);
    const differs = calcAcquisitionTax(input).totalTax !== calcAcquisitionTax({ ...input, wholeHouseStandardValue: 300_000_000 }).totalTax;
    expect(giftSurchargeWholeValueIssue(input) !== null).toBe(differs);
  });

  /** 부속토지만 · 부속토지 시가표준액 2억 — 지분과 같은 규칙 */
  const landOnly = (o: Partial<AcquisitionTaxInput>) => gift({ isHouseLandOnly: true, standardValue: 200_000_000, ...o });

  it.each(grid)("부속토지 · %s", (_, o) => {
    const input = landOnly(o);
    const differs = calcAcquisitionTax(input).totalTax !== calcAcquisitionTax({ ...input, wholeHouseStandardValue: 300_000_000 }).totalTax;
    if (houseLandForGiftOnly(input)) {
      expect(giftSurchargeWholeValueIssue(input) !== null).toBe(differs);
      return;
    }
    // 유상분은 세율 구간도 전체 주택 값으로 환산한다 — 빈 칸은 언제나 막는다
    expect(houseLandOnlyIssue(input)).not.toBeNull();
  });

  it.each([
    ["지분분이 3억 이상", { acquisitionOwnershipShare: 0.5, standardValue: 300_000_000 }],
    ["전체 주택 시가표준액 입력", { acquisitionOwnershipShare: 0.5, standardValue: 200_000_000, wholeHouseStandardValue: 400_000_000 }],
    ["지분 아님", { standardValue: 200_000_000 }],
  ] as [string, Partial<AcquisitionTaxInput>][])("전체 값 — %s이면 요구하지 않는다", (_, o) => {
    expect(giftSurchargeWholeValueIssue(gift(o))).toBeNull();
  });

  it.each([
    ["시가표준액 입력", { standardValue: 200_000_000 }],
    ["전체 주택 시가표준액만 입력", { wholeHouseStandardValue: 700_000_000 }],
  ] as [string, Partial<AcquisitionTaxInput>][])("%s — 요구하지 않는다", (_, o) => {
    expect(giftSurchargeStandardValueIssue(gift(o))).toBeNull();
  });
});

describe("지분 증여 — 3억은 전체 주택 기준(영 §28의6①)", () => {
  it("지분분 2억만 3.5% 11,400,000원 · 전체 4억 12% 37,200,000원", () => {
    const input = gift({ marketValue: 300_000_000, acquisitionOwnershipShare: 0.5, standardValue: 200_000_000 });
    expect(calcAcquisitionTax(input).totalTax).toBe(11_400_000);
    expect(calcAcquisitionTax({ ...input, wholeHouseStandardValue: 400_000_000 }).totalTax).toBe(37_200_000);
  });
});

describe("부속토지만 증여 — 3억은 전체 주택 기준(영 §28의6①)", () => {
  it("부속토지 2억만 3.5% 11,400,000원 · 전체 4억 12% 37,200,000원", () => {
    const input = gift({ marketValue: 300_000_000, isHouseLandOnly: true, standardValue: 200_000_000 });
    expect(calcAcquisitionTax(input).totalTax).toBe(11_400_000);
    expect(calcAcquisitionTax({ ...input, wholeHouseStandardValue: 400_000_000 }).totalTax).toBe(37_200_000);
  });
});

describe("⑧⑫ — 비우면 막는다", () => {
  const form = (p: Partial<FormState> = {}): FormState => ({
    ...INITIAL_FORM,
    propertyType: "housing", acquisitionCause: "gift", acquiredBy: "individual",
    marketValue: "1000000000", contractDate: "2026-07-01", areaSqm: "84", natHousingKind: "collective",
    houseCountAfter: "1", isRegulatedArea: true, giftorRelation: "other", ...p,
  });

  it("1단계·4단계에서 막고, 3억 판정이 필요 없는 3단계까지는 막지 않는다", () => {
    expect(validateStep(1, form())).toMatch(MESSAGE);
    expect(validateStep(4, form())).toMatch(MESSAGE);
    expect(validateStep(3, form())).toBeNull();
  });
  it("시가표준액을 넣거나 4단계에서 재산분할을 고르면 통과", () => {
    expect(validateStep(1, form({ standardValue: "700000000" }))).toBeNull();
    expect(validateStep(4, form({ specialRateType: "divorce_division" }))).toBeNull();
  });
  const shared = (p: Partial<FormState> = {}) => form({ acquisitionOwnershipShare: "0.5", standardValue: "200000000", ...p });

  it("지분 — 지분 칸이 있는 6단계에서 막고, 그 앞 단계는 막지 않는다", () => {
    for (const s of [1, 2, 3, 4]) expect(validateStep(s, shared())).toBeNull();
    expect(validateStep(5, shared())).toMatch(WHOLE);
    expect(validateStep(5, shared({ wholeHouseStandardValue: "400000000" }))).toBeNull();
  });
  it("지분 — ⑫는 전체 주택 칸을 가리킨다(시가표준액이 비어도 안내는 하나)", () => {
    for (const p of [{}, { standardValue: "" }]) {
      const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(shared(p)));
      expect(parsed.error?.issues.map((i) => [i.path.join("."), i.message])).toEqual([["wholeHouseStandardValue", expect.stringMatching(WHOLE)]]);
    }
  });

  const landForm = (p: Partial<FormState> = {}) => form({ isHouseLandOnly: true, standardValue: "200000000", ...p });
  const issues = (f: FormState) => {
    const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
    return parsed.success ? [] : parsed.error.issues.map((i) => [i.path.join("."), i.message]);
  };

  it("부속토지 — ④가 선택을 보내고, 1·4단계와 ⑫가 전체 주택 값을 요구한다", () => {
    expect(buildAcquisitionTaxBody(landForm()).isHouseLandOnly).toBe(true);
    for (const s of [1, 4]) expect(validateStep(s, landForm())).toMatch(HOUSE_LAND);
    expect(validateStep(3, landForm())).toBeNull();
    for (const p of [{}, { standardValue: "" }]) {
      expect(issues(landForm(p))).toEqual([["wholeHouseStandardValue", expect.stringMatching(HOUSE_LAND)]]);
    }
    const filled = landForm({ wholeHouseStandardValue: "400000000" });
    for (const s of [1, 4, 5]) expect(validateStep(s, filled)).toBeNull();
    expect(issues(filled)).toEqual([]);
  });

  it("부속토지 — 전체 값이 부속토지 값보다 작으면 막는다", () => {
    const f = landForm({ standardValue: "400000000", wholeHouseStandardValue: "200000000" });
    expect(validateStep(1, f)).toMatch(/보다 작습니다/);
    expect(issues(f)).toEqual([["wholeHouseStandardValue", expect.stringMatching(/보다 작습니다/)]]);
  });

  it("부속토지 — 판정이 갈리지 않으면 저가 거래 환산 입력을 요구하지 않는다", () => {
    const familySale = { acquisitionCause: "purchase", saleSellerRelation: "lineal_ascendant", reportedPrice: "900000000", balancePaymentDate: "2026-05-01", contractDate: "" };
    for (const p of [{ isRegulatedArea: false }, { ...familySale, isRegulatedArea: false }]) {
      expect(buildAcquisitionTaxBody(landForm(p)).isHouseLandOnly).toBe(true);
      expect(validateStep(1, landForm(p))).toBeNull();
      expect(issues(landForm(p))).toEqual([]);
    }
    // 2026.6.1. 전 가족 매매(증명 없음 = 증여)도 3억 판정에는 전체 주택 값이 필요하다
    expect(validateStep(4, landForm({ ...familySale, reportedPrice: "500000000" }))).toMatch(HOUSE_LAND);
  });

  it("⑫ — 직접 API도 400", () => {
    const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(form()));
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((i) => [i.path.join("."), i.message])).toEqual([["standardValue", expect.stringMatching(MESSAGE)]]);
    expect(acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(form({ standardValue: "700000000" }))).success).toBe(true);
  });
});
