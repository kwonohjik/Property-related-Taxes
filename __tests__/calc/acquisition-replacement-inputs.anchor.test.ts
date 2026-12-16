/**
 * 토지수용 등 대체취득 취득세 감면(지특법 §73) 화면 입력 — ④ 변환 · ⑧ 검증 · ③ 복원 · 술어 격자
 * (계획: docs/00-pm/acquisition-replacement-73.plan.md §4·§7·§8)
 */
import { describe, it, expect } from "vitest";
import {
  INITIAL_FORM, validateStep, isReplacementReductionVisible, type FormState,
} from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { replacementFieldFlags } from "@/lib/calc/acquisition-replacement-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { REPLACEMENT_CAUSES } from "@/lib/tax-engine/acquisition-replacement-reduction";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 계획 §8 #1 — 2025-06 주택 매매 5억, 보상금 3억(수령 2025-01-10 · 사업인정고시 2024-12-01 · 계약 2025-05-20) */
function house(p: Partial<FormState> = {}): FormState {
  return {
    ...INITIAL_FORM,
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: "500000000", balancePaymentDate: "2025-06-10", areaSqm: "100", houseCountAfter: "1",
    isReplacementReduction: true, replacementPath: "replacement",
    replacementStartKind: "project_notice", replacementStartDate: "2024-12-01",
    replacementCompensationTotal: "300,000,000", replacementCompensationUsed: "0",
    replacementBasisKind: "last_payment", replacementBasisDate: "2025-01-10",
    replacementContractDate: "2025-05-20", replacementRegion: "same_sido", replacementAbsentee: "no",
    ...p,
  };
}

const replacementKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => k.startsWith("replacement") || k === "isReplacementReduction");

describe("술어 격자 — isReplacementReductionVisible (엔진 REPLACEMENT_CAUSES 재사용)", () => {
  const grid: [string, string, boolean][] = [
    ["housing", "purchase", true], ["housing", "new_construction", true], ["housing", "auction", true], ["housing", "exchange", true],
    ["land", "purchase", true], ["land_farmland", "purchase", true], ["building", "new_construction", true],
    ["housing", "gift", false], ["housing", "burdened_gift", false], ["housing", "inheritance", false],
    ["land", "inheritance", false], ["vehicle", "purchase", false], ["vessel", "purchase", false],
  ];
  it.each(grid)("%s + %s → %s", (propertyType, acquisitionCause, expected) => {
    expect(isReplacementReductionVisible({ propertyType, acquisitionCause })).toBe(expected);
  });
  it("엔진 원인 목록과 같다(재정의 금지)", () => {
    expect([...REPLACEMENT_CAUSES].sort()).toEqual(["auction", "exchange", "new_construction", "purchase"]);
  });
});

describe("칸 플래그 — ⑤·④·⑧ 공용", () => {
  it("대체취득 + 매매 주택 — 분양 선택지 · 2018 이전 질문 없음", () => {
    const f = replacementFieldFlags(house());
    expect(f).toMatchObject({ visible: true, replacement: true, presaleChoice: true, presale: false, askPriceProven: false, designatedAsk: false, selfFarmer: false });
  });
  it("환매권이면 대체취득 칸 전부 꺼진다", () => {
    const f = replacementFieldFlags(house({ replacementPath: "repurchase" }));
    expect(f).toMatchObject({ visible: true, repurchase: true, replacement: false, designatedAsk: false, askPriceProven: false });
  });
  it("신축 — 건축허가일 라벨 · 분양 선택지 없음", () => {
    const f = replacementFieldFlags(house({ acquisitionCause: "new_construction", usageApprovalDate: "2025-06-10" }));
    expect(f).toMatchObject({ newConstruction: true, presaleChoice: false });
  });
  it("지정지역 질문 — 연접 시·도·그 밖만", () => {
    expect(replacementFieldFlags(house({ replacementRegion: "adjacent_sigungu" })).designatedAsk).toBe(false);
    expect(replacementFieldFlags(house({ replacementRegion: "adjacent_sido" })).designatedAsk).toBe(true);
    expect(replacementFieldFlags(house({ replacementRegion: "other" })).designatedAsk).toBe(true);
  });
  it("자경농민 — 농지만", () => {
    expect(replacementFieldFlags(house({ propertyType: "land_farmland" })).selfFarmer).toBe(true);
    expect(replacementFieldFlags(house({ propertyType: "land" })).selfFarmer).toBe(false);
  });
  it("2018.12.31. 이전 취득 — 입증 질문 · 비입증이면 시가표준액 칸", () => {
    const old = house({ balancePaymentDate: "2018-06-10", replacementBasisDate: "2018-01-10", replacementContractDate: "2018-05-20" });
    expect(replacementFieldFlags(old).askPriceProven).toBe(true);
    expect(replacementFieldFlags(old).askStandardValues).toBe(false);
    expect(replacementFieldFlags({ ...old, replacementPriceProven: "no" }).askStandardValues).toBe(true);
    expect(replacementFieldFlags({ ...old, replacementPriceProven: "yes" }).askStandardValues).toBe(false);
    // 경계: 2019.1.1.은 새 체계
    expect(replacementFieldFlags({ ...old, balancePaymentDate: "2019-01-01" }).askPriceProven).toBe(false);
    expect(replacementFieldFlags({ ...old, balancePaymentDate: "2018-12-31" }).askPriceProven).toBe(true);
  });
});

describe("④ 변환", () => {
  it("대체취득 — 필드가 body에 실린다(금액은 숫자 · 분양 false 포함)", () => {
    const b = buildAcquisitionTaxBody(house());
    expect(b).toMatchObject({
      isReplacementReduction: true, replacementPath: "replacement", replacementStartKind: "project_notice",
      replacementStartDate: "2024-12-01", replacementCompensationTotal: 300_000_000, replacementCompensationUsed: 0,
      replacementBasisKind: "last_payment", replacementBasisDate: "2025-01-10", replacementContractDate: "2025-05-20",
      replacementIsPresale: false, replacementRegion: "same_sido", replacementAbsentee: "no",
    });
    expect(b).not.toHaveProperty("replacementInDesignatedArea");
    expect(b).not.toHaveProperty("replacementIsSelfFarmer");
    expect(b).not.toHaveProperty("replacementPriceProven");
  });
  it("빈칸 \"\" → 미전송, \"0\" → 0 전송 (빈칸≠0)", () => {
    const blank = buildAcquisitionTaxBody(house({ replacementCompensationUsed: "" }));
    expect(blank).not.toHaveProperty("replacementCompensationUsed");
    const zero = buildAcquisitionTaxBody(house({ replacementCompensationUsed: "0" }));
    expect(zero.replacementCompensationUsed).toBe(0);
    expect(buildAcquisitionTaxBody(house({ replacementCompensationTotal: "" }))).not.toHaveProperty("replacementCompensationTotal");
  });
  it("토글 OFF → 대체취득 칸이 하나도 실리지 않는다(남은 값 포함)", () => {
    expect(replacementKeys(buildAcquisitionTaxBody(house({ isReplacementReduction: false })))).toEqual([]);
  });
  it("증여로 바꾼 뒤 남은 값은 실리지 않는다(숨은 값 미전송)", () => {
    const b = buildAcquisitionTaxBody(house({ acquisitionCause: "gift", contractDate: "2025-06-10" }));
    expect(replacementKeys(b)).toEqual([]);
  });
  it("환매권 — 경로만 싣고 대체취득 칸은 싣지 않는다", () => {
    const b = buildAcquisitionTaxBody(house({ replacementPath: "repurchase" }));
    expect(replacementKeys(b).sort()).toEqual(["isReplacementReduction", "replacementPath"]);
  });
  it("지정지역·자경농민·분양·2018 이전 칸은 보일 때만 실린다", () => {
    const far = buildAcquisitionTaxBody(house({ propertyType: "land_farmland", replacementRegion: "other", replacementInDesignatedArea: "no", replacementIsSelfFarmer: true }));
    expect(far).toMatchObject({ replacementInDesignatedArea: false, replacementIsSelfFarmer: true, replacementRegion: "other" });
    // 연접 시·군·구로 바꾸면 남은 지정지역 값은 안 간다
    expect(buildAcquisitionTaxBody(house({ replacementRegion: "adjacent_sigungu", replacementInDesignatedArea: "yes" }))).not.toHaveProperty("replacementInDesignatedArea");
    const presale = buildAcquisitionTaxBody(house({ replacementIsPresale: true, replacementPresaleDate: "2025-04-01" }));
    expect(presale).toMatchObject({ replacementIsPresale: true, replacementPresaleDate: "2025-04-01" });
    const old = buildAcquisitionTaxBody(house({
      balancePaymentDate: "2018-06-10", replacementBasisDate: "2018-01-10", replacementContractDate: "2018-05-20",
      replacementPriceProven: "no", replacementOldStandardValue: "250,000,000", standardValue: "300,000,000",
    }));
    expect(old).toMatchObject({ replacementPriceProven: false, replacementOldStandardValue: 250_000_000, standardValue: 300_000_000 });
    // 2019 이후 취득이면 남은 입증 값은 안 간다
    expect(buildAcquisitionTaxBody(house({ replacementPriceProven: "no", replacementOldStandardValue: "1" }))).not.toHaveProperty("replacementPriceProven");
  });
  it("body가 Zod를 통과하고 엔진이 감면 3,000,000(§8 #1)을 낸다", () => {
    const body = buildAcquisitionTaxBody(house());
    const parsed = acquisitionTaxInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    const r = calcAcquisitionTax(parsed.success ? (parsed.data as unknown as AcquisitionTaxInput) : ({} as AcquisitionTaxInput));
    expect(r.reductionType).toBe("replacement");
    expect(r.reductionAmount).toBe(3_000_000);
    expect(r.replacementDetail?.isEligible).toBe(true);
  });
  it("보상금 ≥ 가액이면 전액 면제(§8 #2)", () => {
    const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(house({ replacementCompensationTotal: "500000000" })));
    const r = calcAcquisitionTax(parsed.success ? (parsed.data as unknown as AcquisitionTaxInput) : ({} as AcquisitionTaxInput));
    expect(r.reductionAmount).toBe(5_000_000);
  });
});

describe("⑧ 검증 — 엔진 「…입력 필요」 필수값 1:1", () => {
  it("다 채우면 통과", () => expect(validateStep(5, house())).toBeNull());
  it("토글 OFF·카드 미노출(증여)이면 막지 않는다", () => {
    expect(validateStep(5, house({ isReplacementReduction: false, replacementPath: "" }))).toBeNull();
    expect(validateStep(5, house({ acquisitionCause: "gift", contractDate: "2025-06-10", replacementPath: "" }))).toBeNull();
  });
  const blocks: [string, Partial<FormState>, RegExp][] = [
    ["경로", { replacementPath: "" }, /대체취득인지 환매권/],
    ["시기 종류", { replacementStartKind: "" }, /시기 종류/],
    ["사업인정고시일", { replacementStartDate: "" }, /사업인정고시일/],
    ["보상금 합계", { replacementCompensationTotal: "" }, /보상금 합계/],
    ["충당 보상금(빈칸≠0)", { replacementCompensationUsed: "" }, /충당한 보상금/],
    ["기산일 날짜", { replacementBasisDate: "" }, /마지막으로 받은 날/],
    ["계약일", { replacementContractDate: "" }, /대체 부동산 계약일/],
    ["지역", { replacementRegion: "" }, /지역을 선택/],
    ["부재부동산", { replacementAbsentee: "" }, /부재부동산/],
  ];
  it.each(blocks)("%s 미입력 차단", (_n, p, re) => {
    expect(validateStep(5, house(p))).toMatch(re);
  });
  it("충당 보상금 0은 통과(빈칸과 구분)", () => expect(validateStep(5, house({ replacementCompensationUsed: "0" }))).toBeNull());
  it("충당 보상금 > 보상금 합계는 입력 모순으로 차단 · 같으면 통과", () => {
    expect(validateStep(5, house({ replacementCompensationTotal: "100000000", replacementCompensationUsed: "200000000" }))).toMatch(/보상금 합계를 넘습니다/);
    expect(validateStep(5, house({ replacementCompensationTotal: "100000000", replacementCompensationUsed: "100000000" }))).toBeNull();
  });
  it("협의매수 계약일 라벨 · 신축 건축허가일 라벨", () => {
    expect(validateStep(5, house({ replacementStartKind: "negotiated_contract", replacementStartDate: "" }))).toMatch(/협의매수 계약일/);
    expect(validateStep(5, house({ acquisitionCause: "new_construction", usageApprovalDate: "2025-06-10", replacementContractDate: "" }))).toMatch(/건축허가일/);
  });
  it("분양이면 분양계약일 · 지정지역 · 2018 이전 칸을 요구한다", () => {
    expect(validateStep(5, house({ replacementIsPresale: true }))).toMatch(/분양계약일/);
    expect(validateStep(5, house({ replacementIsPresale: true, replacementPresaleDate: "2025-04-01" }))).toBeNull();
    expect(validateStep(5, house({ replacementRegion: "adjacent_sido" }))).toMatch(/지정지역/);
    expect(validateStep(5, house({ replacementRegion: "adjacent_sido", replacementInDesignatedArea: "no" }))).toBeNull();
    const old = house({ balancePaymentDate: "2018-06-10", replacementBasisDate: "2018-01-10", replacementContractDate: "2018-05-20" });
    expect(validateStep(5, old)).toMatch(/입증 취득/);
    expect(validateStep(5, { ...old, replacementPriceProven: "yes" })).toBeNull();
    expect(validateStep(5, { ...old, replacementPriceProven: "no" })).toMatch(/종전 부동산의 시가표준액/);
    expect(validateStep(5, { ...old, replacementPriceProven: "no", replacementOldStandardValue: "250000000" })).toMatch(/1단계 물건 상세/);
    expect(validateStep(5, { ...old, replacementPriceProven: "no", replacementOldStandardValue: "250000000", standardValue: "300000000" })).toBeNull();
  });
  it("환매권은 대체취득 요건을 묻지 않는다", () => {
    expect(validateStep(5, house({ replacementPath: "repurchase", replacementStartDate: "", replacementAbsentee: "" }))).toBeNull();
  });
  it("2011.1.1. 전 취득은 엔진이 입력 검사 전에 불성립 처리 — 막지 않는다", () => {
    expect(validateStep(5, house({ balancePaymentDate: "2010-12-31", replacementAbsentee: "" }))).toBeNull();
  });
  it("⑧이 통과한 body는 엔진이 「입력 필요」로 불성립 처리하지 않는다 — 격자", () => {
    const grids: Partial<FormState>[] = [
      {}, { replacementIsPresale: true, replacementPresaleDate: "2025-04-01" },
      { replacementRegion: "other", replacementInDesignatedArea: "no" },
      { propertyType: "land_farmland", replacementIsSelfFarmer: true },
      { balancePaymentDate: "2018-06-10", replacementBasisDate: "2018-01-10", replacementContractDate: "2018-05-20", replacementPriceProven: "yes" },
      { balancePaymentDate: "2018-06-10", replacementBasisDate: "2018-01-10", replacementContractDate: "2018-05-20", replacementPriceProven: "no", replacementOldStandardValue: "250000000", standardValue: "300000000" },
    ];
    for (const g of grids) {
      const f = house(g);
      expect(validateStep(5, f)).toBeNull();
      const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
      expect(parsed.success).toBe(true);
      const r = calcAcquisitionTax(parsed.success ? (parsed.data as unknown as AcquisitionTaxInput) : ({} as AcquisitionTaxInput));
      expect((r.replacementDetail?.ineligibleReasons ?? []).filter((x) => /입력|선택해야/.test(x))).toEqual([]);
    }
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본 기본값", () => {
  it("저장된 칸이 그대로 복원된다", () => {
    const saved = house({ replacementInDesignatedArea: "no", replacementPriceProven: "yes", replacementOldStandardValue: "1,000", replacementIsPresale: true, replacementIsSelfFarmer: true });
    const n = normalizeAcquisitionForm({ ...saved } as unknown as Record<string, unknown>);
    expect(n).toMatchObject({
      isReplacementReduction: true, replacementPath: "replacement", replacementStartKind: "project_notice", replacementStartDate: "2024-12-01",
      replacementCompensationTotal: "300,000,000", replacementCompensationUsed: "0", replacementBasisKind: "last_payment",
      replacementBasisDate: "2025-01-10", replacementContractDate: "2025-05-20", replacementIsPresale: true,
      replacementRegion: "same_sido", replacementInDesignatedArea: "no", replacementIsSelfFarmer: true,
      replacementAbsentee: "no", replacementPriceProven: "yes", replacementOldStandardValue: "1,000",
    });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값(기산일 종류는 실값 last_payment)", () => {
    const n = normalizeAcquisitionForm({ propertyType: "housing" });
    expect(n).toMatchObject({
      isReplacementReduction: false, replacementPath: "", replacementStartKind: "", replacementCompensationTotal: "",
      replacementCompensationUsed: "", replacementBasisKind: "last_payment", replacementRegion: "", replacementAbsentee: "",
    });
  });
});
