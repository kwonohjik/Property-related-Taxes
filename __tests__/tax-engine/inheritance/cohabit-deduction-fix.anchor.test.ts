/**
 * 동거주택 상속공제 수정 anchor — 결정세액까지 (N-12·N-13·N-46·N-49·N-52·N-53·N-54·N-119·N-121·N-124 · 6장 1번)
 * 계획서: docs/00-pm/inheritance-cohabit-deduction-fix.plan.md
 */
import { describe, expect, it } from "vitest";

import { buildBesshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import { deriveCohabitHouseStdPrice } from "@/lib/calc/inheritance-deduction-suggest";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceDeductionInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const E = 100_000_000;
const son = (over: Partial<Heir> = {}): Heir => ({
  id: "아들", relation: "child", name: "아들", birthDate: "1980-01-01", gender: "male", isCohabitant: true, cohabitStartDate: "2000-01-01", ...over,
});
const house = (value: number, to: Record<string, number>, over: Partial<EstateItem> = {}): EstateItem => ({
  id: "주택", category: "real_estate_apartment", name: "주택", marketValue: value, isCohabitantHouse: true, cohabitHouseRightType: "house",
  heirAllocations: Object.entries(to).map(([heirId, amount]) => ({ heirId, amount })), ...over,
});
const cash = (value: number): EstateItem => ({ id: "현금", category: "cash", name: "현금", marketValue: value });

function input(deathDate: string, heirs: Heir[], items: EstateItem[], di: Partial<InheritanceDeductionInput> = {}): InheritanceTaxInput {
  const h = items.find((i) => i.isCohabitantHouse);
  return {
    decedentType: "resident", deathDate, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs,
    deductionInput: { heirs, cohabitHouseStdPrice: h?.marketValue, cohabitHouseRightType: h?.cohabitHouseRightType, ...di },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput;
}
const run = (...args: Parameters<typeof input>) => calcInheritanceTax(input(...args));
const pair = (r: ReturnType<typeof run>) => [r.deductionDetail.cohabitationDeduction, r.finalTax];
/** 공통 시료 — 주택 6억(아들) + 현금 30억 */
const six = (heir: Heir, death = "2026-06-01") => run(death, [heir], [house(6 * E, { 아들: 6 * E }), cash(30 * E)]);

describe("동거 기간 → 결정세액", () => {
  it("대조: 요건 충족 6억 · 812,860,000 / 미충족 0 · 1,054,875,000", () => {
    expect(pair(six(son()))).toEqual([6 * E, 812_860_000]);
    expect(pair(six(son({ cohabitStartDate: "2017-01-01" })))).toEqual([0, 1_054_875_000]);
  });

  it("N-12 총 10년 중 징집 365일 → 실제 9년이라 0", () => {
    const r = six(son({ cohabitStartDate: "2016-06-01", cohabitReasons: [{ type: "conscription", startDate: "2018-03-01", endDate: "2019-03-01" }] }));
    expect(pair(r)).toEqual([0, 1_054_875_000]);
  });

  it("N-13 국외 대학원 5년 → 단절이라 0, 다시 센 날을 알린다", () => {
    const r = six(son({ cohabitStartDate: "2014-06-01", cohabitReasons: [{ type: "overseas_grad", startDate: "2018-01-01", endDate: "2023-01-01" }] }));
    expect(pair(r)).toEqual([0, 1_054_875_000]);
    expect(r.warnings.join()).toContain("2023-01-01부터 다시 세었습니다");
    expect(r.warnings.join()).toContain("동거연수 3년 5개월(아들)");
  });

  it("N-49 1992-01-01생 · 2021-06-01 상속 — 만 20세(당시 민법)부터 9년 5개월이라 0, 확인 필요를 알린다", () => {
    const r = six(son({ birthDate: "1992-01-01", cohabitStartDate: "1995-01-01" }), "2021-06-01");
    expect(pair(r)).toEqual([0, 1_054_875_000]);
    expect(r.warnings.join()).toContain("만 19세로 세면 10년이 됩니다");
  });

  it("소집은 징집과 같게 계산하고 확인 필요를 알린다 (사용자 결정)", () => {
    const at = (type: "conscription" | "mobilization") =>
      six(son({ cohabitStartDate: "2013-06-01", cohabitReasons: [{ type, startDate: "2016-01-01", endDate: "2017-10-01" }] }));
    expect(pair(at("mobilization"))).toEqual(pair(at("conscription")));
    expect(pair(at("mobilization"))[0]).toBe(6 * E);
    expect(at("mobilization").warnings.join()).toContain("소집으로 떨어져 산 기간을 징집과 같게");
    expect(at("conscription").warnings.join()).not.toContain("소집");
  });
});

describe("대습상속인이 된 며느리 — 2022년 전 상속 (법률 제18591호 부칙 제3조 · 사용자 결정)", () => {
  const inLaw = (over: Partial<Heir> = {}): Heir => ({
    id: "며느리", relation: "other", name: "며느리", birthDate: "1975-01-01", isHeir: false, substituteGroupId: "g",
    substituteForRelation: "child", substituteRole: "spouse", isCohabitant: true, cohabitStartDate: "2000-01-01", ...over,
  });
  const second: Heir = { id: "차남", relation: "child", name: "차남", birthDate: "1982-01-01" };
  const at = (death: string, heir: Heir) => pair(run(death, [heir, second], [house(6 * E, { 며느리: 6 * E }), cash(30 * E)]))[0];

  it("2022.1.1. 이후 결정·경정이면 적용, 답하지 않으면 0", () => {
    expect(at("2021-08-01", inLaw({ cohabitAssessedFrom2022: true }))).toBe(6 * E);
    expect(at("2021-08-01", inLaw())).toBe(0);
    expect(at("2022-01-01", inLaw())).toBe(6 * E);
  });
  it("API가 답을 버리지 않는다 (⑫)", () => {
    const parsed = inheritanceTaxInputSchema.parse(
      input("2021-08-01", [inLaw({ cohabitAssessedFrom2022: true }), second], [house(6 * E, { 며느리: 6 * E }), cash(30 * E)]),
    );
    expect(parsed.deductionInput.heirs[0].cohabitAssessedFrom2022).toBe(true);
  });
  it("사망한 형제자매의 배우자는 답해도 대상이 아니다", () => {
    const h = inLaw({ cohabitAssessedFrom2022: true, substituteForRelation: "sibling" });
    expect(pair(run("2021-08-01", [h], [house(6 * E, { 며느리: 6 * E }), cash(30 * E)]))[0]).toBe(0);
  });
});

describe("배율 초과 토지 — 평가액과 같은 기준으로 뺀다 (N-46)", () => {
  const land = { ancillaryLandArea: 600, buildingFootprintArea: 100, ancillaryLandRegion: "metro_residential_commercial_industrial" as const, ancillaryLandStdPrice: 3 * E };
  const at = (value: number, di: Partial<InheritanceDeductionInput>) => run("2026-06-01", [son()], [house(value, { 아들: value }), cash(30 * E)], di);

  it("시가 8억 · 토지 기준시가 3억 · 건물 1억 · 초과 300/600 → 토지 몫 6억의 절반 3억을 뺀다", () => {
    const r = at(8 * E, { ...land, ancillaryBuildingStdPrice: 1 * E });
    expect(r.deductionDetail.cohabitDeductionDetail?.ancillaryLandLimitReduction).toBe(3 * E);
    expect(pair(r)).toEqual([5 * E, 929_260_000]);
    expect(r.warnings.join()).toContain("토지·건물 기준시가 비율로 나눈 토지 몫");
  });
  it("한 카드 5억(건물 2억·토지 3억) → 350,000,000 · 871,060,000 (N-47의 맞는 입력)", () => {
    expect(pair(at(5 * E, { ...land, ancillaryBuildingStdPrice: 2 * E }))).toEqual([350_000_000, 871_060_000]);
  });
  it("기준시가 0은 빈칸으로 본다 — 초과분이 조용히 사라지지 않는다", () => {
    for (const zero of [{ ancillaryLandStdPrice: 0, ancillaryBuildingStdPrice: 0 }, { ancillaryLandStdPrice: 0, ancillaryBuildingStdPrice: E }]) {
      const i = input("2026-06-01", [son()], [house(8 * E, { 아들: 8 * E }), cash(30 * E)], { ...land, ...zero });
      expect(validateInheritanceTaxInput(i)).toContain("다섯 항목을 모두");
      expect(inheritanceTaxInputSchema.safeParse(i).success).toBe(false);
    }
  });
  it("공제액이 0이면 초과 토지·자산 종류 고지를 내지 않는다", () => {
    const di = { ...land, ancillaryBuildingStdPrice: 1 * E };
    const items = [house(8 * E, { 아들: 8 * E }, { cohabitHouseRightType: undefined }), cash(30 * E)];
    const short = run("2026-06-01", [son({ cohabitStartDate: "2020-01-01" })], items, di);
    expect(short.deductionDetail.cohabitationDeduction).toBe(0);
    expect(short.warnings.join()).not.toMatch(/배율 초과 토지|자산 종류/);
    const abroad = calcInheritanceTax({
      ...input("2026-06-01", [son()], items, { ...di, decedentType: "non_resident" }), decedentType: "non_resident",
    } as InheritanceTaxInput);
    expect(abroad.warnings.join()).not.toMatch(/동거주택/);
  });
  it("건물 기준시가가 비면 ⑧·⑫가 막는다 — 조용히 나누지 않는다", () => {
    const i = input("2026-06-01", [son()], [house(8 * E, { 아들: 8 * E }), cash(30 * E)], land);
    expect(validateInheritanceTaxInput(i)).toContain("다섯 항목을 모두");
    expect(inheritanceTaxInputSchema.safeParse(i).error?.issues.map((x) => x.path.join("."))).toContain("deductionInput.ancillaryBuildingStdPrice");
  });
});

describe("요양의 질병 요건 — 답이 없으면 계산하지 않는다", () => {
  const heir = (over: Partial<Heir> = {}) =>
    son({ cohabitReasons: [{ type: "medical", startDate: "2018-01-01", endDate: "2018-09-01" }], ...over });
  const of = (h: Heir) => input("2026-06-01", [h], [house(6 * E, { 아들: 6 * E }), cash(30 * E)]);

  it("⑧·⑫가 같은 문구로 막고, 답하면 통과한다", () => {
    expect(validateInheritanceTaxInput(of(heir()))).toContain("1년 이상 치료·요양이 필요한 질병인가");
    expect(inheritanceTaxInputSchema.safeParse(of(heir())).error?.issues.map((x) => x.message).join()).toContain("1년 이상 치료·요양이 필요한 질병인가");
    const answered = of(heir({ cohabitReasons: [{ type: "medical", startDate: "2018-01-01", endDate: "2018-09-01", needsOverOneYearTreatment: true }] }));
    expect(validateInheritanceTaxInput(answered)).toBeNull();
    expect(inheritanceTaxInputSchema.parse(answered).deductionInput.heirs[0].cohabitReasons?.[0].needsOverOneYearTreatment).toBe(true);
  });
  it("날짜가 하나라도 비면 ⑧이 날짜를 넣으라고 알린다", () => {
    const blank = of(heir({ cohabitReasons: [{ type: "conscription", startDate: "", endDate: "2018-09-01" }] }));
    expect(validateInheritanceTaxInput(blank)).toContain("시작일과 종료일을 모두 입력하세요");
  });
  it("동거 선언을 끈 사람에게 남은 사유로는 막지 않는다", () => {
    const i = input("2026-06-01", [heir({ isCohabitant: undefined })], [cash(30 * E)]);
    expect(validateInheritanceTaxInput(i)).toBeNull();
  });
});

describe("종류를 바꾼 카드에 남은 동거주택 지정 (N-52)", () => {
  it("토지에 남은 지정은 자동 도출도 공제도 하지 않는다", () => {
    const stale = house(8 * E, { 아들: 8 * E }, { category: "real_estate_land" });
    expect(deriveCohabitHouseStdPrice([stale], [son()], "2026-06-01").isApplicable).toBe(false);
    const r = run("2026-06-01", [son()], [stale, cash(15 * E)], { cohabitHouseStdPrice: undefined });
    expect(r.deductionDetail.cohabitationDeduction).toBe(0);
    expect(r.warnings.join()).toContain("「주택」에 동거주택 지정이 남아 있지만 주택 카드가 아니라 세지 않았습니다");
  });
});

describe("2017년 전 상속은 담보채무를 빼지 않는다", () => {
  it("자동 제안에도 차감이라고 적지 않는다", () => {
    const at = (death: string) => deriveCohabitHouseStdPrice([house(6 * E, { 아들: 6 * E }, { mortgageAmount: 2 * E })], [son()], death);
    expect(at("2016-12-31").securedDebt).toBe(0);
    expect(at("2016-12-31").breakdown.join()).not.toContain("담보채무");
    expect(at("2017-01-01").securedDebt).toBe(2 * E);
    expect(at("2017-01-01").breakdown.join()).toContain("담보채무(저당) 차감: 200,000,000원");
  });
});

describe("고지와 별지 제6호의2", () => {
  it("자산 종류를 고르지 않으면 결과 경고에 남는다 — 고르면 없다 (N-53)", () => {
    const at = (over: Partial<EstateItem>) => run("2026-06-10", [son()], [house(8 * E, { 아들: 8 * E }, over), cash(15 * E)]).warnings.join();
    expect(at({ cohabitHouseRightType: undefined })).toContain("동거주택 자산 종류(일반주택·입주권·분양권)를 고르지 않아");
    expect(at({})).not.toContain("자산 종류");
    const direct = run("2026-06-10", [son()], [house(8 * E, { 아들: 8 * E }, { cohabitHouseRightType: undefined }), cash(15 * E)], { cohabitDirectAmount: 5 * E });
    expect(direct.deductionDetail.cohabitationDeduction).toBe(5 * E);
    expect(direct.warnings.join()).toContain("동거주택 자산 종류");
    expect(at({ cohabitHouseRightType: "sale_right" })).toContain("분양권이라 동거주택 상속공제를 적용하지 않았습니다");
    expect(at({ cohabitHouseRightType: "one_plus_one_right" })).toContain("1+1 조합원입주권이라 동거주택 상속공제를 적용하지 않았습니다");
  });

  it("⑩에 들어간 공제율과 ②에서 뺀 초과 토지를 항목 주석으로 적는다", () => {
    const notes = (death: string, di: Partial<InheritanceDeductionInput> = {}) =>
      buildBesshi6_2Data(run(death, [son()], [house(8 * E, { 아들: 8 * E }), cash(30 * E)], di), [son()])!.notes;
    expect(notes("2018-06-01")).toEqual(["⑩ — ② × ⑨에 상속개시일 당시 공제율 80%를 곱한 금액입니다."]);
    expect(notes("2026-06-01")).toEqual([]);
    const over = { ancillaryLandArea: 600, buildingFootprintArea: 100, ancillaryLandRegion: "metro_residential_commercial_industrial" as const, ancillaryLandStdPrice: 3 * E, ancillaryBuildingStdPrice: E };
    expect(notes("2026-06-01", over)).toEqual(["② — 배율 한도를 넘는 부수토지 300,000,000원을 뺀 금액입니다."]);
  });

  it("지분 1/3은 분수로 적어 ② × ⑨ = ⑩ · 동거기간은 년·개월 (N-119)", () => {
    const heirs = [son({ cohabitStartDate: "2000-03-01" }), son({ id: "을", name: "을", isCohabitant: undefined }), son({ id: "병", name: "병", isCohabitant: undefined })];
    const r = run("2026-06-01", heirs, [house(9 * E, { 아들: 3 * E, 을: 3 * E, 병: 3 * E }), cash(10 * E)]);
    const d = buildBesshi6_2Data(r, heirs)!;
    expect(d.heirRows.map((x) => [x.cohabitShareLabel, x.qualifiedShareLabel])).toEqual([["1/3", "1/3"], ["1/3", "0"], ["1/3", "0"]]);
    expect(d.totalQualifiedShareLabel).toBe("1/3");
    expect([d.evaluatedValue, d.deductionBase]).toEqual([9 * E, 3 * E]);
    expect(d.cohabitPeriod).toBe("26년 3개월");
  });

  it("공제액이 0이면 만들지 않는다 — 신청하지 않은 사건 · 비거주자 (N-121)", () => {
    const heirs = [son({ isCohabitant: undefined })];
    expect(buildBesshi6_2Data(run("2026-06-01", heirs, [cash(30 * E)]), heirs)).toBeNull();
    const nonResident = calcInheritanceTax({
      ...input("2026-06-01", [son()], [house(5 * E, { 아들: 5 * E })]),
      decedentType: "non_resident",
      deductionInput: { heirs: [son()], cohabitHouseStdPrice: 5 * E, decedentType: "non_resident" },
    } as InheritanceTaxInput);
    expect(nonResident.deductionDetail.cohabitationDeduction).toBe(0);
    expect(buildBesshi6_2Data(nonResident, [son()])).toBeNull();
  });

  it("직접 입력은 표지를 달고 ②·⑩을 비운다 (N-54)", () => {
    const r = run("2018-06-01", [son()], [cash(30 * E)], { cohabitDirectAmount: 3 * E });
    expect(r.deductionDetail.cohabitDeductionDetail).toMatchObject({ isDirectInput: true, cappedDeduction: 3 * E });
    const d = buildBesshi6_2Data(r, [son()])!;
    expect([d.evaluatedValue, d.deductionBase, d.deductionAmount]).toEqual([undefined, undefined, 3 * E]);
    expect(d.notes.join()).toContain("직접 적으세요");
    // 두 명이 선언하면 지분을 모른다 — 한쪽만 0으로 적지 않는다
    const two = [son(), son({ id: "을", name: "을", cohabitStartDate: "2015-01-01" })];
    const rows = buildBesshi6_2Data(run("2018-06-01", two, [cash(30 * E)], { cohabitDirectAmount: 3 * E }), two)!.heirRows;
    expect(rows.map((x) => [x.name, x.qualifiedShare])).toEqual([["아들", undefined], ["을", undefined]]);
  });
});
