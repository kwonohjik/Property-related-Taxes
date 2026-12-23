/**
 * 주거환경개선·재개발 취득세 감면(지특법 §74④⑤) 화면 입력 — ④ 변환 · ⑧ 검증 · ③ 복원 · 술어 격자
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §4·§7·§8 · 종전 경로 D-13~D-20)
 */
import { describe, it, expect } from "vitest";
import {
  INITIAL_FORM, validateStep, isUrbanRedevReductionVisible, type FormState,
} from "@/components/calc/acquisition/shared";
import { buildAcquisitionTaxBody } from "@/lib/calc/acquisition-tax-api";
import { urbanRedevFieldFlags } from "@/lib/calc/acquisition-urban-redev-fields";
import { normalizeAcquisitionForm } from "@/components/calc/acquisition/normalize";
import { acquisitionTaxInputSchema } from "@/lib/validators/acquisition-input";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { URBAN_REDEV_CAUSES } from "@/lib/tax-engine/acquisition-urban-redev-common";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

/** 2025-06-10 주택 매매 5억 · 59㎡ · 1주택 — 기본은 주거환경개선 소유자(스스로 개량) */
function house(p: Partial<FormState> = {}): FormState {
  return {
    ...INITIAL_FORM,
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: "500000000", balancePaymentDate: "2025-06-10", areaSqm: "59", natHousingKind: "collective", houseCountAfter: "1",
    isUrbanRedevReduction: true, urbanRedevProject: "housing_improvement", urbanRedevClause: "owner",
    urbanRedevPlanApprovalDate: "2021-03-01", urbanRedevOwnerStatus: "owner", urbanRedevImproveMethod: "self_improve",
    minTaxSameOwnerPriorTax: "0",
    ...p,
  };
}
/** 현행 ⑤3호 — 사업시행인가 2021-03-01 · 관리처분 2023-05-01 */
const rdOwner = (p: Partial<FormState> = {}) => house({
  urbanRedevProject: "redevelopment", urbanRedevImproveMethod: "", urbanRedevMgmtPlanDate: "2023-05-01", urbanRedevHousehold: "one_house",
  minTaxSameOwnerPriorTax: "", ...p,
});
/** ⓑ — 재개발 원조합원 · 관리처분 2022-12-30 · 취득 2024-06-10 */
const legacyB = (p: Partial<FormState> = {}) => rdOwner({
  balancePaymentDate: "2024-06-10", urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevIsSuccessor: "no",
  urbanRedevLiquidationAmount: "100,000,000", minTaxSameOwnerPriorTax: "0", ...p,
});
/** ⓐ — 사업시행인가 2019-12-31 · 대상 유형 해당 */
const legacyA = (p: Partial<FormState> = {}) => rdOwner({
  urbanRedevPlanApprovalDate: "2019-12-31", urbanRedevOldScopeType: "yes", urbanRedevIsSuccessor: "no",
  minTaxSameOwnerPriorTax: "0", ...p,
});

const urbanKeys = (b: Record<string, unknown>) => Object.keys(b).filter((k) => k.startsWith("urbanRedev") || k === "isUrbanRedevReduction");
const engineOf = (f: FormState) => {
  const parsed = acquisitionTaxInputSchema.safeParse(buildAcquisitionTaxBody(f));
  expect(parsed.success).toBe(true);
  return calcAcquisitionTax(parsed.success ? (parsed.data as unknown as AcquisitionTaxInput) : ({} as AcquisitionTaxInput));
};

describe("술어 격자 — isUrbanRedevReductionVisible (엔진 URBAN_REDEV_CAUSES 재사용)", () => {
  const grid: [string, string, boolean][] = [
    ["housing", "purchase", true], ["housing", "new_construction", true], ["land", "purchase", true],
    ["land_farmland", "new_construction", true], ["building", "purchase", true],
    ["housing", "gift", false], ["housing", "inheritance", false], ["housing", "auction", false], ["housing", "exchange", false],
    ["vehicle", "purchase", false], ["vessel", "purchase", false],
  ];
  it.each(grid)("%s + %s → %s", (propertyType, acquisitionCause, expected) => {
    expect(isUrbanRedevReductionVisible({ propertyType, acquisitionCause })).toBe(expected);
  });
  it("엔진 원인 목록과 같다(재정의 금지)", () => {
    expect([...URBAN_REDEV_CAUSES].sort()).toEqual(["new_construction", "purchase"]);
  });
});

describe("칸 플래그 — ⑤·④·⑧ 공용 (엔진 era 경로를 그대로 따른다)", () => {
  it("현행 ④3호 — 지위·개량 방법·합산분 · 경로 current", () => {
    const f = urbanRedevFieldFlags(house());
    expect(f).toMatchObject({ routeKnown: true, ownerStatus: true, improveMethod: true, areaForMethod4: false, minTaxPrior: true, oldScopeType: false, successor: false });
    expect(f.regime.route).toBe("current");
    expect(urbanRedevFieldFlags(house({ urbanRedevImproveMethod: "method_4" })).areaForMethod4).toBe(true);
  });
  it("현행 ⑤3호 — 관리처분 인가일 · 세대 주택 · 합산분 없음", () => {
    const f = urbanRedevFieldFlags(rdOwner());
    expect(f).toMatchObject({ mgmtDate: true, household: true, minTaxPrior: false, improveMethod: false, successor: false, showArea: true });
  });
  it("인가일이 없으면 경로 미정 — 하위 칸은 숨는다 · 체비지·보류지(④2호)는 인가일 게이트 없음", () => {
    const f = urbanRedevFieldFlags(house({ urbanRedevPlanApprovalDate: "" }));
    expect(f).toMatchObject({ planDate: true, routeKnown: false, ownerStatus: false, improveMethod: false, minTaxPrior: false });
    const reserved = urbanRedevFieldFlags(house({ urbanRedevClause: "developer_reserved", urbanRedevPlanApprovalDate: "" }));
    expect(reserved).toMatchObject({ planDate: false, routeKnown: true, ownerStatus: false });
  });
  it("재개발 소유자 취득 2023.1.1. 전은 관리처분 인가일을 묻지 않는다(경계 당일은 묻는다)", () => {
    expect(urbanRedevFieldFlags(rdOwner({ balancePaymentDate: "2022-12-31" })).mgmtDate).toBe(false);
    expect(urbanRedevFieldFlags(rdOwner({ balancePaymentDate: "2023-01-01" })).mgmtDate).toBe(true);
  });
  it("종전 ⓑ — 승계 여부 · 청산금 · 과세분 경감 세대 · 합산분(2022.1.1. 이후)", () => {
    const f = urbanRedevFieldFlags(legacyB());
    expect(f.regime.route).toBe("legacy_bc");
    expect(f).toMatchObject({ successor: true, liquidation: true, successorPriorBase: false, reliefHousehold: true, minTaxPrior: true, oldScopeType: false, household: false });
    expect(urbanRedevFieldFlags(legacyB({ urbanRedevIsSuccessor: "yes" })).successorPriorBase).toBe(true);
    // 청산금 0이고 승계가 아니면 과세분이 없어 세대·면적을 묻지 않는다
    expect(urbanRedevFieldFlags(legacyB({ urbanRedevLiquidationAmount: "0" })).reliefHousehold).toBe(false);
    expect(urbanRedevFieldFlags(legacyB({ urbanRedevLiquidationAmount: "0", urbanRedevIsSuccessor: "yes" })).reliefHousehold).toBe(true);
    // 2022.1.1. 전 취득은 합산분을 묻지 않는다
    expect(urbanRedevFieldFlags(legacyB({ balancePaymentDate: "2021-12-31" })).minTaxPrior).toBe(false);
  });
  it("종전 ⓐ — 대상 유형 · 조건이 맞으면 청산금 상당 부동산까지 전부 면제(청산금 칸 없음)", () => {
    const f = urbanRedevFieldFlags(legacyA());
    expect(f.regime.route).toBe("legacy_a");
    expect(f).toMatchObject({ oldScopeType: true, shortcut4: true, liquidation: false, reliefHousehold: false });
    // 85㎡ 초과면 4호 면제가 아니라 면제분·과세분 계산 — 청산금 칸이 열린다
    expect(urbanRedevFieldFlags(legacyA({ areaSqm: "90" }))).toMatchObject({ shortcut4: false, liquidation: true });
    expect(urbanRedevFieldFlags(legacyA({ urbanRedevOldScopeType: "no" }))).toMatchObject({ shortcut4: false, liquidation: true });
  });
  it("범위 밖 취득일은 칸을 열지 않는다", () => {
    expect(urbanRedevFieldFlags(house({ balancePaymentDate: "2019-12-31" })).planDate).toBe(false);
    expect(urbanRedevFieldFlags(house({ balancePaymentDate: "2029-01-01" })).planDate).toBe(false);
  });
});

describe("④ 변환", () => {
  it("현행 ④3호 — 필드가 body에 실린다(합산분 0 포함 · 날짜는 인가일)", () => {
    const b = buildAcquisitionTaxBody(house());
    expect(b).toMatchObject({
      isUrbanRedevReduction: true, urbanRedevProject: "housing_improvement", urbanRedevClause: "owner",
      urbanRedevPlanApprovalDate: "2021-03-01", urbanRedevOwnerStatus: "owner", urbanRedevImproveMethod: "self_improve",
      minTaxSameOwnerPriorTax: 0, areaSqm: 59,
    });
    expect(urbanKeys(b)).not.toContain("urbanRedevMgmtPlanDate");
    expect(urbanKeys(b)).not.toContain("urbanRedevHousehold");
  });
  it("토글 OFF → 감면 칸이 하나도 실리지 않는다(남은 값 포함)", () => {
    expect(urbanKeys(buildAcquisitionTaxBody(house({ isUrbanRedevReduction: false })))).toEqual([]);
  });
  it("증여로 바꾼 뒤 남은 값은 실리지 않는다(숨은 값 미전송)", () => {
    expect(urbanKeys(buildAcquisitionTaxBody(house({ acquisitionCause: "gift", contractDate: "2025-06-10" })))).toEqual([]);
  });
  it("현행 ⑤3호 — 관리처분 인가일·세대 · 개량 방법 칸은 안 간다", () => {
    const b = buildAcquisitionTaxBody(rdOwner({ urbanRedevImproveMethod: "method_4" }));
    expect(b).toMatchObject({ urbanRedevProject: "redevelopment", urbanRedevMgmtPlanDate: "2023-05-01", urbanRedevHousehold: "one_house" });
    expect(b).not.toHaveProperty("urbanRedevImproveMethod");
    expect(b).not.toHaveProperty("minTaxSameOwnerPriorTax");
  });
  it("종전 ⓑ — 승계 boolean · 청산금 숫자 · 빈칸 \"\"은 미전송 · \"0\"은 0 전송", () => {
    const b = buildAcquisitionTaxBody(legacyB());
    expect(b).toMatchObject({ urbanRedevIsSuccessor: false, urbanRedevLiquidationAmount: 100_000_000, urbanRedevHousehold: "one_house", minTaxSameOwnerPriorTax: 0 });
    expect(b).not.toHaveProperty("urbanRedevSuccessorPriorBase");
    expect(buildAcquisitionTaxBody(legacyB({ urbanRedevLiquidationAmount: "" }))).not.toHaveProperty("urbanRedevLiquidationAmount");
    expect(buildAcquisitionTaxBody(legacyB({ urbanRedevLiquidationAmount: "0" })).urbanRedevLiquidationAmount).toBe(0);
    const succ = buildAcquisitionTaxBody(legacyB({ urbanRedevIsSuccessor: "yes", urbanRedevSuccessorPriorBase: "350,000,000" }));
    expect(succ).toMatchObject({ urbanRedevIsSuccessor: true, urbanRedevSuccessorPriorBase: 350_000_000 });
  });
  it("승계로 바꿨다가 아니오로 되돌리면 승계 당시 과표는 실리지 않는다", () => {
    expect(buildAcquisitionTaxBody(legacyB({ urbanRedevSuccessorPriorBase: "350,000,000" }))).not.toHaveProperty("urbanRedevSuccessorPriorBase");
  });
  it("종전 ⓐ 조건 충족 — 청산금·승계 당시 과표·세대는 안 가고 대상 유형만 간다", () => {
    const b = buildAcquisitionTaxBody(legacyA({ urbanRedevLiquidationAmount: "1,000", urbanRedevHousehold: "one_house" }));
    expect(b).toMatchObject({ urbanRedevOldScopeType: true, urbanRedevIsSuccessor: false });
    expect(b).not.toHaveProperty("urbanRedevLiquidationAmount");
    expect(b).not.toHaveProperty("urbanRedevHousehold");
  });
  it("민간임대 카드가 합산분을 이미 실었으면 덮지 않는다(같은 칸)", () => {
    const b = buildAcquisitionTaxBody(house({ minTaxSameOwnerPriorTax: "5,000,000" }));
    expect(b.minTaxSameOwnerPriorTax).toBe(5_000_000);
  });
  it("body가 Zod를 통과하고 엔진이 감면 4,250,000(5억 매매 1% 5,000,000의 85%)을 낸다", () => {
    const r = engineOf(house());
    expect(r.acquisitionTax).toBe(5_000_000);
    expect(r.reductionType).toBe("urban_redev");
    expect(r.reductionAmount).toBe(4_250_000);
    expect(r.urbanRedevDetail?.minTaxApplied).toBe(true);
    expect(r.urbanRedevDetail?.route).toBe("current");
  });
  it("현행 ⑤3호 59㎡ — 75% = 3,750,000", () => {
    const r = engineOf(rdOwner());
    expect(r.reductionType).toBe("urban_redev");
    expect(r.reductionAmount).toBe(3_750_000);
  });
  it("종전 ⓑ 청산금 1억 — 과세분 1,000,000 · 면제분 4,000,000×85% + 과세분 75% 경감 = 4,150,000", () => {
    const r = engineOf(legacyB());
    const d = r.urbanRedevDetail!;
    expect(d.route).toBe("legacy_bc");
    expect([d.taxablePart, d.taxablePartTax, d.exemptTax]).toEqual([100_000_000, 1_000_000, 4_000_000]);
    expect(r.reductionAmount).toBe(3_400_000 + 750_000);
  });
});

describe("⑧ 검증 — 엔진 「…입력 필요」 필수값 1:1", () => {
  it("다 채우면 통과", () => {
    for (const f of [house(), rdOwner(), legacyB(), legacyA()]) expect(validateStep(5, f)).toBeNull();
  });
  it("토글 OFF·카드 미노출(증여)이면 막지 않는다", () => {
    expect(validateStep(5, house({ isUrbanRedevReduction: false, urbanRedevProject: "" }))).toBeNull();
    expect(validateStep(5, house({ acquisitionCause: "gift", contractDate: "2025-06-10", urbanRedevProject: "" }))).toBeNull();
  });
  const blocks: [string, FormState, RegExp][] = [
    ["사업 구분", house({ urbanRedevProject: "" }), /사업 구분/],
    ["호", house({ urbanRedevClause: "" }), /감면 근거 호/],
    ["사업시행계획 인가일", house({ urbanRedevPlanApprovalDate: "" }), /사업시행계획 인가일/],
    ["관리처분계획 인가일(재개발 · 2023.1.1. 이후)", rdOwner({ urbanRedevMgmtPlanDate: "" }), /관리처분계획 인가일/],
    ["고시일 지위", house({ urbanRedevOwnerStatus: "" }), /고시일 현재 지위/],
    ["개량 방법", house({ urbanRedevImproveMethod: "" }), /개량 방법/],
    ["사업 시행 방법 면적", house({ urbanRedevImproveMethod: "method_4", areaSqm: "" }), /전용면적/],
    ["⑤3호 세대 주택", rdOwner({ urbanRedevHousehold: "" }), /세대의 주택 보유/],
    ["⑤3호 면적", rdOwner({ areaSqm: "" }), /전용면적/],
    ["④3호 §177의2 합산분", house({ minTaxSameOwnerPriorTax: "" }), /§177의2/],
    ["ⓑ 승계 여부", legacyB({ urbanRedevIsSuccessor: "" }), /승계취득 여부/],
    ["ⓑ 청산금", legacyB({ urbanRedevLiquidationAmount: "" }), /청산금 부담액/],
    ["ⓑ 승계 당시 과표", legacyB({ urbanRedevIsSuccessor: "yes", urbanRedevSuccessorPriorBase: "" }), /승계취득 당시/],
    ["ⓑ 과세분 경감 세대", legacyB({ urbanRedevHousehold: "" }), /세대의 주택 보유/],
    ["ⓑ 과세분 경감 면적", legacyB({ areaSqm: "" }), /전용면적/],
    ["ⓑ 합산분", legacyB({ minTaxSameOwnerPriorTax: "" }), /§177의2/],
    ["ⓐ 대상 유형(소유자)", legacyA({ urbanRedevOldScopeType: "" }), /대상 유형/],
    ["ⓐ 대상 유형(시행자)", legacyA({ urbanRedevClause: "developer_site", urbanRedevOldScopeType: "" }), /대상 유형/],
    ["ⓐ 합산분", legacyA({ minTaxSameOwnerPriorTax: "" }), /§177의2/],
    ["ⓐ 승계 여부", legacyA({ urbanRedevIsSuccessor: "" }), /승계취득 여부/],
    ["재개발 체비지·보류지(종전 ①) 합산분", legacyA({ urbanRedevClause: "developer_reserved", minTaxSameOwnerPriorTax: "" }), /§177의2/],
  ];
  it.each(blocks)("%s 미입력 차단", (_n, f, re) => {
    expect(validateStep(5, f)).toMatch(re);
  });
  it("§73 대체취득과 §74를 함께 켠 2022.12.31. 이전 취득은 차단", () => {
    const both = (p: Partial<FormState>) => house({ balancePaymentDate: "2022-06-10", isReplacementReduction: true, replacementPath: "repurchase", ...p });
    expect(validateStep(5, both({}))).toMatch(/대체취득\(§73\)과 함께/);
    // 관리처분 인가 2023.1.1. 전 재개발 소유자는 2023 이후 취득이어도 종전 단서
    expect(validateStep(5, rdOwner({ urbanRedevMgmtPlanDate: "2022-12-30", isReplacementReduction: true, replacementPath: "repurchase", minTaxSameOwnerPriorTax: "0", urbanRedevIsSuccessor: "no", urbanRedevLiquidationAmount: "0" })))
      .toMatch(/대체취득\(§73\)과 함께/);
  });
  it("§73을 같이 켜도 2023.1.1. 이후 현행 경로는 막지 않는다(경쟁 — 엔진이 큰 것 하나)", () => {
    expect(validateStep(5, house({ isReplacementReduction: true, replacementPath: "repurchase" }))).toBeNull();
    expect(validateStep(5, house({ balancePaymentDate: "2023-01-01", isReplacementReduction: true, replacementPath: "repurchase" }))).toBeNull();
  });
  it("§73 카드가 숨은 원인이면 막지 않는다 · 토글 OFF면 막지 않는다", () => {
    expect(validateStep(5, house({ balancePaymentDate: "2022-06-10", isReplacementReduction: false }))).toBeNull();
  });
  it("「해당 없음」·85㎡ 초과처럼 사용자가 고른 값은 막지 않는다 — 결과 화면이 사유를 보여준다", () => {
    expect(validateStep(5, house({ urbanRedevOwnerStatus: "none" }))).toBeNull();
    expect(validateStep(5, house({ urbanRedevImproveMethod: "method_4", areaSqm: "90" }))).toBeNull();
    expect(validateStep(5, rdOwner({ urbanRedevHousehold: "other" }))).toBeNull();
  });
  it("취득일이 범위 밖(2020.1.1. 전·2028.12.31. 후)이면 엔진이 입력 검사 전에 불성립 처리 — 막지 않는다", () => {
    expect(validateStep(5, house({ balancePaymentDate: "2019-12-31", urbanRedevProject: "" }))).toBeNull();
    expect(validateStep(5, house({ balancePaymentDate: "2029-01-01", urbanRedevPlanApprovalDate: "" }))).toBeNull();
  });
  it("⑧이 통과한 body는 엔진이 「입력 필요」로 불성립 처리하지 않는다 — 격자", () => {
    const grids: FormState[] = [
      house(), house({ urbanRedevImproveMethod: "method_4", areaSqm: "84" }), house({ urbanRedevClause: "developer_site", urbanRedevPlanApprovalDate: "2021-03-01" }),
      house({ urbanRedevClause: "developer_reserved", urbanRedevPlanApprovalDate: "" }),
      rdOwner(), rdOwner({ urbanRedevHousehold: "temp_two", areaSqm: "80" }), rdOwner({ urbanRedevClause: "developer_site" }),
      rdOwner({ urbanRedevClause: "developer_plan_house" }),
      legacyB(), legacyB({ urbanRedevIsSuccessor: "yes", urbanRedevSuccessorPriorBase: "350,000,000" }),
      legacyB({ urbanRedevLiquidationAmount: "0" }), legacyB({ balancePaymentDate: "2021-12-31", minTaxSameOwnerPriorTax: "" }),
      legacyA(), legacyA({ areaSqm: "90", urbanRedevLiquidationAmount: "10,000,000" }),
      legacyA({ urbanRedevClause: "developer_reserved" }), legacyA({ urbanRedevClause: "developer_site" }),
      legacyA({ urbanRedevProject: "housing_improvement", urbanRedevImproveMethod: "self_improve" }),
    ];
    for (const f of grids) {
      expect(validateStep(5, f), JSON.stringify(f.urbanRedevClause + f.urbanRedevPlanApprovalDate)).toBeNull();
      const d = engineOf(f).urbanRedevDetail;
      expect((d?.ineligibleReasons ?? []).filter((x) => /입력|선택해야/.test(x))).toEqual([]);
    }
  });
});

describe("③ 복원 — 저장 문자열 보존 · 옛 저장본 기본값", () => {
  it("저장된 칸이 그대로 복원된다", () => {
    const saved = legacyB({ urbanRedevOldScopeType: "yes", urbanRedevSuccessorPriorBase: "1,000", urbanRedevImproveMethod: "method_4" });
    const n = normalizeAcquisitionForm({ ...saved } as unknown as Record<string, unknown>);
    expect(n).toMatchObject({
      isUrbanRedevReduction: true, urbanRedevProject: "redevelopment", urbanRedevClause: "owner", urbanRedevPlanApprovalDate: "2021-03-01",
      urbanRedevMgmtPlanDate: "2022-12-30", urbanRedevOwnerStatus: "owner", urbanRedevImproveMethod: "method_4", urbanRedevHousehold: "one_house",
      urbanRedevLiquidationAmount: "100,000,000", urbanRedevIsSuccessor: "no", urbanRedevSuccessorPriorBase: "1,000", urbanRedevOldScopeType: "yes",
    });
  });
  it("옛 저장본에는 새 칸이 없다 → 기본값(미선택 \"\" · 토글 OFF)", () => {
    const n = normalizeAcquisitionForm({ propertyType: "housing" });
    expect(n).toMatchObject({
      isUrbanRedevReduction: false, urbanRedevProject: "", urbanRedevClause: "", urbanRedevPlanApprovalDate: "", urbanRedevMgmtPlanDate: "",
      urbanRedevOwnerStatus: "", urbanRedevImproveMethod: "", urbanRedevHousehold: "", urbanRedevLiquidationAmount: "",
      urbanRedevIsSuccessor: "", urbanRedevSuccessorPriorBase: "", urbanRedevOldScopeType: "",
    });
  });
});

describe("동기화 검사 수정 — ⑧ 누락·과잉·85㎡ 경계·취득일 비었을 때", () => {
  /** §73 대체취득(경로 replacement) 입력을 엔진이 성립으로 읽는 값으로 채운다 — 취득 2023-06-10 */
  const withRepl = (p: Partial<FormState> = {}) => legacyA({
    balancePaymentDate: "2023-06-10", areaSqm: "90", urbanRedevLiquidationAmount: "100,000,000",
    isReplacementReduction: true, replacementPath: "replacement", replacementStartKind: "project_notice", replacementStartDate: "2022-12-01",
    replacementCompensationTotal: "300,000,000", replacementCompensationUsed: "0", replacementBasisKind: "last_payment",
    replacementBasisDate: "2023-01-10", replacementContractDate: "2023-05-20", replacementRegion: "same_sido", replacementAbsentee: "no",
    ...p,
  });
  it("1. §73 대체취득 + 종전 ① 소유자 과세분 존재(2023 이후 취득·관리처분 2023 이후) — 엔진이 나눔 계산 미지원으로 불성립 → ⑧ 차단", () => {
    const f = withRepl();
    expect(urbanRedevFieldFlags(f).regime.stackWithOthers).toBe(false);
    expect((engineOf(f).urbanRedevDetail?.ineligibleReasons ?? []).join(" ")).toContain("나눔 계산을 지원하지 않습니다");
    expect(validateStep(5, f)).toMatch(/나눔 계산을 지원하지 않습니다/);
  });
  it("1. 과세분이 없거나(청산금 0·원조합원) 환매권이면 막지 않는다", () => {
    expect(validateStep(5, withRepl({ urbanRedevLiquidationAmount: "0" }))).toBeNull();
    expect(validateStep(5, withRepl({ replacementPath: "repurchase" }))).toBeNull();
    expect(validateStep(5, withRepl({ isReplacementReduction: false }))).toBeNull();
  });
  it("2. 승계 「예」·청산금 0·승계 당시 과표 ≥ 취득가액이면 과세분 0 — 세대·면적을 열지 않는다", () => {
    const base = legacyB({ urbanRedevIsSuccessor: "yes", urbanRedevLiquidationAmount: "0", urbanRedevHousehold: "" });
    expect(urbanRedevFieldFlags({ ...base, urbanRedevSuccessorPriorBase: "500,000,000" }).reliefHousehold).toBe(false);
    expect(urbanRedevFieldFlags({ ...base, urbanRedevSuccessorPriorBase: "600,000,000" }).reliefHousehold).toBe(false);
    expect(validateStep(5, { ...base, urbanRedevSuccessorPriorBase: "500,000,000" })).toBeNull();
    const d = engineOf({ ...base, urbanRedevSuccessorPriorBase: "500,000,000" }).urbanRedevDetail;
    expect(d?.isEligible).toBe(true);
    expect(d?.taxablePartTax ?? 0).toBe(0);
    // 과표가 취득가액보다 작으면(초과액 > 0) 연다
    expect(urbanRedevFieldFlags({ ...base, urbanRedevSuccessorPriorBase: "350,000,000" }).reliefHousehold).toBe(true);
    expect(validateStep(5, { ...base, urbanRedevSuccessorPriorBase: "350,000,000" })).toMatch(/세대의 주택 보유/);
  });
  it("3. 85㎡ 경계 — 엔진은 round2 뒤 비교: 85.004는 85.00이라 4호 면제 경로, 85.005는 85.01이라 아니다", () => {
    expect(urbanRedevFieldFlags(legacyA({ areaSqm: "85.004" })).shortcut4).toBe(true);
    expect(urbanRedevFieldFlags(legacyA({ areaSqm: "85.005" })).shortcut4).toBe(false);
    expect(urbanRedevFieldFlags(legacyA({ areaSqm: "85" })).shortcut4).toBe(true);
    expect(urbanRedevFieldFlags(legacyA({ areaSqm: "85.01" })).shortcut4).toBe(false);
  });
  it("4. 취득일 칸이 비면 화면도 엔진과 같은 기준(UTC 날짜 — acquisition-timing today())", () => {
    const f = urbanRedevFieldFlags(house({ balancePaymentDate: "", registrationDate: "" }));
    expect(f.acquisitionDate).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe("종전 ⑤3호 세대·면적 칸 개방 — 과세표준은 엔진이 정한 값 기준(거래금액이 곧 과세표준일 때만 화면이 안다)", () => {
  /** 승계취득 · 청산금 0 · 승계 당시 과세표준 3.5억 — 취득 과세표준이 3.5억을 넘으면 초과액 > 0 → 과세분 경감 세대·면적 필요 */
  const succ = (p: Partial<FormState> = {}) => legacyB({
    urbanRedevIsSuccessor: "yes", urbanRedevLiquidationAmount: "0", urbanRedevSuccessorPriorBase: "350,000,000",
    urbanRedevHousehold: "", areaSqm: "", ...p,
  });
  const inputNeeded = (f: FormState) => (engineOf(f).urbanRedevDetail?.ineligibleReasons ?? []).filter((x) => /입력|선택해야/.test(x));
  it("특수관계 저가 매매 — 거래금액 3억(≤3.5억)이어도 엔진 과세표준은 시가인정액 6억 → 칸을 열고 ⑧이 막는다", () => {
    const f = succ({ reportedPrice: "300,000,000", isRelatedParty: true, marketValue: "600,000,000", standardValue: "400,000,000" });
    expect(engineOf(f).taxBase).toBe(600_000_000);
    expect(urbanRedevFieldFlags(f).reliefHousehold).toBe(true);
    expect(validateStep(5, f)).toMatch(/세대의 주택 보유/);
    const filled = { ...f, urbanRedevHousehold: "one_house" as const, areaSqm: "59" };
    expect(validateStep(5, filled)).toBeNull();
    expect(inputNeeded(filled)).toEqual([]);
  });
  it("신축 — 거래금액 칸이 없다(0). 공사비 5억이 과세표준이면 초과액 > 0 → 연다", () => {
    const f = succ({ acquisitionCause: "new_construction", reportedPrice: "", constructionCost: "500,000,000", usageApprovalDate: "2024-06-10", balancePaymentDate: "" });
    expect(engineOf(f).taxBase).toBe(500_000_000);
    expect(urbanRedevFieldFlags(f).reliefHousehold).toBe(true);
    expect(validateStep(5, f)).toMatch(/세대의 주택 보유/);
  });
  it("신축 — 공사비 미입력이면 과세표준은 시가표준액(화면이 모른다) → 연다", () => {
    const f = succ({ acquisitionCause: "new_construction", reportedPrice: "", constructionCost: "", usageApprovalDate: "2024-06-10", balancePaymentDate: "", standardValue: "600,000,000" });
    expect(urbanRedevFieldFlags(f).reliefHousehold).toBe(true);
  });
  it("거래금액이 곧 과세표준인 일반 매매는 초과액 ≤ 0이면 닫는다(기존 동작 유지)", () => {
    const f = succ({ reportedPrice: "350,000,000" });
    expect(engineOf(f).taxBase).toBe(350_000_000);
    expect(urbanRedevFieldFlags(f).reliefHousehold).toBe(false);
    expect(validateStep(5, f)).toBeNull();
    expect(inputNeeded(f)).toEqual([]);
  });
  it("연부취득 — 회차 합산이 과세표준 → 합산 기준으로 닫고 연다", () => {
    const pay = (a: string, d: string) => ({ id: d, paymentDate: d, amount: a, label: "" });
    const inst = (a: string, b: string) => succ({ isInstallmentAcquisition: true, installments: [pay(a, "2022-01-10"), pay(b, "2024-06-10")], reportedPrice: "" });
    const closed = inst("100,000,000", "200,000,000");
    expect(engineOf(closed).taxBase).toBe(300_000_000);
    expect(urbanRedevFieldFlags(closed).reliefHousehold).toBe(false);
    expect(inputNeeded(closed)).toEqual([]);
    const open = inst("200,000,000", "300,000,000");
    expect(urbanRedevFieldFlags(open).reliefHousehold).toBe(true);
  });
  it("격자 — ⑧ 통과 body는 엔진이 입력 필요로 불성립 처리하지 않는다", () => {
    const grid = [
      succ({ reportedPrice: "300,000,000", isRelatedParty: true, marketValue: "600,000,000", urbanRedevHousehold: "one_house", areaSqm: "59" }),
      succ({ reportedPrice: "300,000,000", isRelatedParty: true, marketValue: "310,000,000" }),
      succ({ reportedPrice: "0", standardValue: "600,000,000", urbanRedevHousehold: "one_house", areaSqm: "59" }),
      succ({ reportedPrice: "350,000,000" }), succ({ reportedPrice: "400,000,000", urbanRedevHousehold: "one_house", areaSqm: "59" }),
    ];
    for (const f of grid) {
      if (validateStep(5, f) === null) expect(inputNeeded(f)).toEqual([]);
    }
  });
});
