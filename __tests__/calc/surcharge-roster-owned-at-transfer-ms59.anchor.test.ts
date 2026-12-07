/**
 * anchor — MHS2612-MS-59: 양도일(같은 날 포함) 이후 취득 행과 §154⑨ 「먼저 양도」 행은 ④·⑫가 보지 않으므로 중과 ⑧도 묻지 않는다.
 * 메뉴 #1~#5, 계산기 형제 #6·#7(`transfer-tax-validate-step1.ts`).
 */
import { describe, it, expect } from "vitest";
import { validateSurchargeStepByIndex } from "@/lib/calc/multi-house-surcharge-validate";
import { collectStep1Issues } from "@/lib/calc/transfer-tax-validate-step1";
import { createInitialOneHouseJudgmentForm, type OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";
import { makeHouse } from "./one-house-rulings/harness";

const ASAN = "4420010100";
const rentalNoApply = { isLongTermRental: true, isRegisteredRental: true } as const;
const menu = (houses: HouseEntry[]): OneHouseJudgmentFormData => {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate: "2021-06-01",
    contractTotalPrice: "500000000",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: ASAN, standardPriceAtTransfer: "200000000" }],
    houses,
  } as OneHouseJudgmentFormData;
};
const rowErrs = (houses: HouseEntry[]) =>
  validateSurchargeStepByIndex(menu(houses), 2).filter((e) => e.severity === "error" && e.field.startsWith("houses."));
const base = (over: Partial<HouseEntry>) => makeHouse("h1", { regionCode: ASAN, officialPrice: "", ...over });

describe("MHS2612-MS-59 판정 메뉴 — 양도일 현재 보유 행만", () => {
  it("[1] 양도일 뒤(2021-07-01) 취득 · 기준시가 비움 → 0건", () => {
    expect(rowErrs([base({ acquisitionDate: "2021-07-01" })])).toEqual([]);
  });
  it("[2] 같은 날(2021-06-01) 취득 → 0건", () => {
    expect(rowErrs([base({ acquisitionDate: "2021-06-01" })])).toEqual([]);
  });
  it("[3] §154⑨ 먼저 양도 행 → 0건", () => {
    expect(rowErrs([base({ acquisitionDate: "2010-01-01", soldSameDay: true, sameDayTransferOrder: "first" })])).toEqual([]);
  });
  it("[4] 양도일 뒤 취득 + 장기임대 신청일 비움 → 0건", () => {
    expect(rowErrs([base({ acquisitionDate: "2021-07-01", officialPrice: "100000000", ...rentalNoApply })])).toEqual([]);
  });
  it("[5] 양도일 전(2012) 취득 · 기준시가 비움 → 오류 유지(회귀 가드 · 라벨은 원래 순번)", () => {
    const errs = rowErrs([base({ acquisitionDate: "2021-07-01" }), base({ acquisitionDate: "2012-01-01" })]);
    expect(errs.map((e) => e.field)).toEqual(["houses.1.officialPrice"]);
    expect(errs[0].message).toMatch(/^보유 주택 2:/);
  });
});

describe("MHS2612-MS-59 계산기 형제 — 중과 축 호출만 보유 행 거름 뒤", () => {
  const calc = (h: HouseEntry) => {
    const f = createDefaultTransferFormData();
    f.assets[0] = { ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01" };
    return collectStep1Issues({ ...f, transferDate: "2021-06-01", filingDate: "2021-08-31", householdHousingCount: "3", houses: [h] }).map((i) => i.message);
  };
  it("[6] 양도일 뒤 취득 · 기준시가 입력 · 신청일 비움 → 신청일 오류 없음", () => {
    const msgs = calc(base({ acquisitionDate: "2021-07-01", officialPrice: "100000000", ...rentalNoApply }));
    expect(msgs.some((m) => m.includes("임대사업자 등록 신청일"))).toBe(false);
  });
  it("[7] 같은 행 기준시가 비움 → 기준시가 필수는 유지(이번에 안 바꿈)", () => {
    const msgs = calc(base({ acquisitionDate: "2021-07-01", ...rentalNoApply }));
    expect(msgs.some((m) => m.includes("기준시가(공시가격)를 입력하세요"))).toBe(true);
  });
  it("[6b] 양도일 전 취득 행은 신청일 오류 유지(회귀 가드)", () => {
    const msgs = calc(base({ acquisitionDate: "2021-05-01", officialPrice: "100000000", ...rentalNoApply }));
    expect(msgs.some((m) => m.includes("임대사업자 등록 신청일"))).toBe(true);
  });
});
