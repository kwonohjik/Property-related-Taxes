/**
 * §13⑦ 「사치성 + 대도시 법인 중복 중과」 카드 — 보이는 경우에만 ④가 `isCorpMetroSurcharge`를 싣는다.
 *
 * 카드가 숨은 상태(2023.3.14. 이후 별장 · 사치성 끔)에서 남은 토글 값이 엔진 `effectiveCorpMetro`를 거쳐
 * §15① 단서(표준세율 × 3)를 켜 세액이 달라졌다(법인 건물 10억 공유물분할 0.3% → 6%). 카드 표시 술어(⑤)와
 * ④ 전송 술어가 같은 `isLuxuryReductionExcluded`를 쓰는지 폼 → ④ → Zod(⑫) → 엔진 전 경로로 고정한다.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 법인 건물 매매 10억 */
function corp(p: Partial<FormState> = {}): FormState {
  return {
    ...INITIAL_FORM,
    propertyType: "building", acquisitionCause: "purchase", acquiredBy: "corporation",
    reportedPrice: "1000000000", balancePaymentDate: "2026-06-10",
    isLuxuryProperty: true, luxuryType: "villa", isCorpMetroSurcharge: true,
    ...p,
  };
}

function run(f: FormState) {
  const body = buildAcquisitionTaxBody(f) as Record<string, unknown>;
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  expect(parsed.success, JSON.stringify(parsed.success ? "" : parsed.error.issues)).toBe(true);
  const r = calcAcquisitionTax(parsed.success ? (parsed.data as unknown as AcquisitionTaxInput) : ({} as AcquisitionTaxInput));
  return { body, r };
}

const SPLIT = { specialRateType: "co_ownership_split" } as const;

describe("§13⑦ 카드 숨김 — 별장 2023.3.14. 이후 · 사치성 끔 · ④가 필드를 싣지 않는다", () => {
  it("(a) 별장 2026 + 켬 + 공유물분할 → 필드 없음 · 0.3% · 5,600,000", () => {
    const { body, r } = run(corp({ ...SPLIT }));
    expect(body.isCorpMetroSurcharge).toBeUndefined();
    expect(r.totalTax).toBe(5_600_000);
  });
  it("(b) 별장 2026 + 켬 + 건축물 이전 → 26,000,000", () => {
    const { body, r } = run(corp({ specialRateType: "building_relocation" }));
    expect(body.isCorpMetroSurcharge).toBeUndefined();
    expect(r.totalTax).toBe(26_000_000);
  });
  it("(c) 사치성 끔 + 남은 토글 + 공유물분할 → 5,600,000", () => {
    const { body, r } = run(corp({ ...SPLIT, isLuxuryProperty: false, luxuryType: "" }));
    expect(body.isCorpMetroSurcharge).toBeUndefined();
    expect(r.totalTax).toBe(5_600_000);
  });
  it("(d) 별장 2023-03-14 켬 → 필드 제거 · 46,000,000", () => {
    const { body, r } = run(corp({ balancePaymentDate: "2023-03-14" }));
    expect(body.isCorpMetroSurcharge).toBeUndefined();
    expect(r.totalTax).toBe(46_000_000);
  });
});

describe("§13⑦ 카드 표시 — 필드 유지", () => {
  it("(e) 별장 2023-03-13 켬 → 유지 · 16% · 186,000,000", () => {
    const { body, r } = run(corp({ balancePaymentDate: "2023-03-13" }));
    expect(body.isCorpMetroSurcharge).toBe(true);
    expect(r.totalTax).toBe(186_000_000);
  });
  it("(f) 등기 2023-03-10 · 잔금 2023-03-20 켬 → 유지 · 16% (④ 날짜 = 엔진 §20 날짜)", () => {
    const { body, r } = run(corp({ balancePaymentDate: "2023-03-20", registrationDate: "2023-03-10" }));
    expect(body.isCorpMetroSurcharge).toBe(true);
    expect(r.totalTax).toBe(186_000_000);
  });
  it("(g) 골프장 2026 켬 → 16% · 186,000,000", () => {
    const { body, r } = run(corp({ luxuryType: "golf_course" }));
    expect(body.isCorpMetroSurcharge).toBe(true);
    expect(r.totalTax).toBe(186_000_000);
  });
  it("(h) 유형 미선택 켬 → 유지 (모름 = 유지)", () => {
    const { body, r } = run(corp({ luxuryType: "" }));
    expect(body.isCorpMetroSurcharge).toBe(true);
    expect(r.totalTax).toBe(186_000_000);
  });
  it("(i) 진짜 §13②(과밀억제 + 5년) 별장 2026 + 공유물분할 → 5,600,000 (운영 예규 법13-5 2호로 §13② 비해당 · 별장은 2023.3.14. 이후 사치성 아님 · 공유물분할 표준세율 §11①5호 2.3% − 2% = 0.3% — 종전 98,000,000은 §13② 본문 8%)", () => {
    const { r } = run(corp({ ...SPLIT, isMetropolitanCongestion: true, isWithin5YearsOfEstablishment: true }));
    expect(r.totalTax).toBe(5_600_000);
  });
  it("(j) 부담부증여 별장 2023-03-01(계약일) 켬 → 유지 · 174,600,000", () => {
    const { body, r } = run(corp({
      acquisitionCause: "burdened_gift", reportedPrice: "", standardValue: "1000000000", contractDate: "2023-03-01", balancePaymentDate: "",
      encumbrance: "400000000",
    } as Partial<FormState>));
    expect(body.isCorpMetroSurcharge).toBe(true);
    expect(r.totalTax).toBe(174_600_000);
  });
});
