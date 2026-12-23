/**
 * 서민주택 면제(지특법 §33②) 화면 입력 — 술어 · ④ 변환 · ⑧ 검증 · ③ 복원 · ⑫ 통과 격자
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §4·§7·§8 · Q-5·Q-6)
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM, validateStep, type FormState } from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { seominFieldFlags } from "@/lib/calc/acquisition-seomin-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** S-1 — 2026-06-01 주택 매매 9천만 · 35㎡ · 1주택 · 1가구 1주택 · 상시거주 목적 */
const seomin = (p: Partial<FormState> = {}): FormState => ({
  ...INITIAL_FORM,
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: "90000000", balancePaymentDate: "2026-06-01", areaSqm: "35", natHousingKind: "collective", houseCountAfter: "1",
  isSeominHouseReduction: true, seominHousehold: "one_house", seominResideIntent: true,
  ...p,
});
const seominKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => k.startsWith("seomin") || k === "isSeominHouseReduction");
const parse = (f: FormState) => {
  const body = buildAcquisitionTaxBody(f);
  const parsed = acquisitionTaxInputSchema.safeParse(body);
  expect(parsed.success).toBe(true);
  return { body, data: (parsed.success ? parsed.data : {}) as Record<string, unknown> };
};
const engineOf = (f: FormState) => calcAcquisitionTax(parse(f).data as unknown as AcquisitionTaxInput);

describe("술어 격자 — 카드 노출 (원인 × 취득일 × 취득자 × 물건)", () => {
  const grid: [string, Partial<FormState>, boolean][] = [
    ["매매", {}, true],
    ["교환", { acquisitionCause: "exchange" }, true],
    ["공매·경매", { acquisitionCause: "auction" }, true],
    ["S-6 2018 증여(허용)", { acquisitionCause: "gift", contractDate: "2018-06-01" }, true],
    ["S-7 2019 증여(제외)", { acquisitionCause: "gift", contractDate: "2019-06-01" }, false],
    ["2018 기부(증여 — 허용)", { acquisitionCause: "donation", contractDate: "2018-06-01" }, true],
    ["2019 기부(증여 — 제외)", { acquisitionCause: "donation", contractDate: "2019-06-01" }, false],
    ["2018-12-31 증여 / 2019-01-01 증여 경계", { acquisitionCause: "gift", contractDate: "2018-12-31" }, true],
    ["상속", { acquisitionCause: "inheritance", balancePaymentDate: "" }, false],
    ["농지 상속", { acquisitionCause: "inheritance_farmland" }, false],
    ["신축(원시)", { acquisitionCause: "new_construction", usageApprovalDate: "2026-06-01" }, false],
    ["부담부증여(Q-6 카드 없음)", { acquisitionCause: "burdened_gift", contractDate: "2026-06-01" }, false],
    ["법인", { acquiredBy: "corporation" }, false],
    ["토지", { propertyType: "land" }, false],
  ];
  it.each(grid)("%s → 카드 %s", (_n, p, expected) => {
    expect(seominFieldFlags(seomin(p)).visible).toBe(expected);
  });
  it("2019-01-01 증여는 제외 경계", () => {
    expect(seominFieldFlags(seomin({ acquisitionCause: "gift", contractDate: "2019-01-01" })).visible).toBe(false);
  });
  it("부담부증여(개인·주택)는 카드 없이 확인 필요 고지만", () => {
    const f = seominFieldFlags(seomin({ acquisitionCause: "burdened_gift", contractDate: "2026-06-01" }));
    expect(f).toMatchObject({ visible: false, burdenedGiftNotice: true, on: false });
    expect(seominFieldFlags(seomin({ acquiredBy: "corporation", acquisitionCause: "burdened_gift", contractDate: "2026-06-01" })).burdenedGiftNotice).toBe(false);
  });
  it("칸 — 1가구 라디오 · 60일 매각일 · 상시거주 목적(2019.1.1.~)", () => {
    expect(seominFieldFlags(seomin())).toMatchObject({ on: true, household: true, priorSaleDate: false, resideIntent: true });
    expect(seominFieldFlags(seomin({ seominHousehold: "sell_prior_within_60d" })).priorSaleDate).toBe(true);
    expect(seominFieldFlags(seomin({ acquisitionCause: "gift", contractDate: "2018-06-01" })).resideIntent).toBe(false);
  });
  it("일몰 — 2027-12-31 칸 열림 · 2028-01-01 범위 밖(칸 없음)", () => {
    expect(seominFieldFlags(seomin({ balancePaymentDate: "2027-12-31" })).on).toBe(true);
    expect(seominFieldFlags(seomin({ balancePaymentDate: "2028-01-01" }))).toMatchObject({ on: false, outOfRange: true, household: false });
  });
});

describe("④ 변환", () => {
  it("S-1 — 3칸 + 토글 + 1단계 면적이 body에 실린다", () => {
    expect(buildAcquisitionTaxBody(seomin())).toMatchObject({ isSeominHouseReduction: true, seominHousehold: "one_house", seominResideIntent: true, areaSqm: 35 });
  });
  it("매각일은 60일 매각 선택일 때만 실린다 · 다른 선택으로 바꾸면 남은 값은 안 간다", () => {
    expect(buildAcquisitionTaxBody(seomin({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-15" }))).toMatchObject({ seominPriorSaleDate: "2026-07-15" });
    expect(buildAcquisitionTaxBody(seomin({ seominHousehold: "one_house", seominPriorSaleDate: "2026-07-15" }))).not.toHaveProperty("seominPriorSaleDate");
  });
  it("2019 전 증여 — 상시거주 목적은 안 간다", () => {
    const b = buildAcquisitionTaxBody(seomin({ acquisitionCause: "gift", contractDate: "2018-06-01", seominResideIntent: true }));
    expect(b).toMatchObject({ isSeominHouseReduction: true });
    expect(b).not.toHaveProperty("seominResideIntent");
  });
  it("토글 OFF · 증여(2019~) 전환 · 법인 · 부담부증여 · 토지 → body 키 없음", () => {
    expect(seominKeys(buildAcquisitionTaxBody(seomin({ isSeominHouseReduction: false })))).toEqual([]);
    expect(seominKeys(buildAcquisitionTaxBody(seomin({ acquisitionCause: "gift", contractDate: "2026-06-01" })))).toEqual([]);
    expect(seominKeys(buildAcquisitionTaxBody(seomin({ acquiredBy: "corporation" })))).toEqual([]);
    expect(seominKeys(buildAcquisitionTaxBody(seomin({ acquisitionCause: "burdened_gift", contractDate: "2026-06-01" })))).toEqual([]);
    expect(seominKeys(buildAcquisitionTaxBody(seomin({ propertyType: "land" })))).toEqual([]);
  });
  it("body가 Zod(⑫)를 strip 없이 통과한다", () => {
    for (const f of [seomin(), seomin({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-15" })]) {
      const { body, data } = parse(f);
      for (const k of Object.keys(body)) expect(data, k).toHaveProperty(k);
    }
  });
});

describe("엔진 결과 — 화면 body로 계산", () => {
  it("S-1 — 취득세 900,000 전액 면제 · 교육세 면제 · 합계 0", () => {
    const r = engineOf(seomin());
    expect(r.acquisitionTax).toBe(900_000);
    expect(r.reductionType).toBe("seomin_house");
    expect(r.reductionAmount).toBe(900_000);
    expect(r.totalTaxAfterReduction).toBe(0);
  });
  it("S-2 40.01㎡ 불성립 · S-3 1억 불성립 · S-5 상시거주 목적 OFF 불성립 (Q-5 엔진 사유)", () => {
    expect(engineOf(seomin({ areaSqm: "40.01" })).seominHouseDetail?.isEligible).toBe(false);
    expect(engineOf(seomin({ reportedPrice: "100000000" })).seominHouseDetail?.isEligible).toBe(false);
    expect(engineOf(seomin({ seominResideIntent: false })).seominHouseDetail?.isEligible).toBe(false);
  });
  it("S-4 60일 매각 — +60일 성립 · +61일 불성립", () => {
    const sell = (d: string) => seomin({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: d });
    expect(engineOf(sell("2026-07-31")).seominHouseDetail?.isEligible).toBe(true);
    expect(engineOf(sell("2026-08-01")).seominHouseDetail?.isEligible).toBe(false);
  });
});

describe("⑧ 검증 — 엔진 「(확인 필요)」 필수값 1:1 (Q-5: 범위 밖 면적·가액은 막지 않는다)", () => {
  it("채운 폼은 통과", () => {
    expect(validateStep(5, seomin())).toBeNull();
    expect(validateStep(5, seomin({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-15" }))).toBeNull();
  });
  const blocks: [string, FormState, RegExp][] = [
    ["1가구 1주택 미선택", seomin({ seominHousehold: "" }), /1가구 1주택 여부/],
    ["60일 매각일", seomin({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "" }), /종전 주택 매각일/],
    ["S-11 1단계 면적", seomin({ areaSqm: "" }), /전용면적/],
  ];
  it.each(blocks)("%s 미입력 차단", (_n, f, re) => {
    expect(validateStep(5, f)).toMatch(re);
  });
  it("범위 밖 면적·가액·상시거주 OFF·`other`·매각일 범위 밖은 막지 않는다 — 결과 화면이 사유를 보여준다", () => {
    for (const p of [{ areaSqm: "60" }, { reportedPrice: "300000000" }, { seominResideIntent: false }, { seominHousehold: "other" as const },
      { seominHousehold: "sell_prior_within_60d" as const, seominPriorSaleDate: "2026-12-31" }]) {
      expect(validateStep(5, seomin(p)), JSON.stringify(p)).toBeNull();
    }
  });
  it("토글 OFF·카드 숨김(증여 2019~ · 법인 · 부담부증여 · 일몰)은 막지 않는다", () => {
    expect(validateStep(5, seomin({ isSeominHouseReduction: false, seominHousehold: "" }))).toBeNull();
    expect(validateStep(5, seomin({ acquisitionCause: "gift", contractDate: "2026-06-01", seominHousehold: "" }))).toBeNull();
    expect(validateStep(5, seomin({ acquiredBy: "corporation", seominHousehold: "" }))).toBeNull();
    expect(validateStep(5, seomin({ acquisitionCause: "burdened_gift", contractDate: "2026-06-01", seominHousehold: "" }))).toBeNull();
    expect(validateStep(5, seomin({ balancePaymentDate: "2028-01-01", seominHousehold: "" }))).toBeNull();
  });
  it("⑧ 통과 body는 엔진이 입력 누락 사유로 불성립 처리하지 않는다 — 격자", () => {
    const grids: FormState[] = [
      seomin(), seomin({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-15" }),
      seomin({ acquisitionCause: "gift", contractDate: "2018-06-01", reportedPrice: "" }), seomin({ seominHousehold: "other" }), seomin({ areaSqm: "60" }),
    ];
    for (const f of grids) {
      expect(validateStep(5, f)).toBeNull();
      const reasons = engineOf(f).seominHouseDetail?.ineligibleReasons ?? [];
      expect(reasons.filter((x) => /입력되지 않|선택되지 않|\(확인 필요\)/.test(x)), JSON.stringify([f.seominHousehold, f.acquisitionCause])).toEqual([]);
    }
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본 기본값", () => {
  it("저장된 칸이 그대로 복원된다", () => {
    const n = normalizeAcquisitionForm({ ...seomin({ seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-15" }) } as unknown as Record<string, unknown>);
    expect(n).toMatchObject({ isSeominHouseReduction: true, seominHousehold: "sell_prior_within_60d", seominPriorSaleDate: "2026-07-15", seominResideIntent: true });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값", () => {
    expect(normalizeAcquisitionForm({ propertyType: "housing" })).toMatchObject({
      isSeominHouseReduction: false, seominHousehold: "", seominPriorSaleDate: "", seominResideIntent: false,
    });
  });
});
