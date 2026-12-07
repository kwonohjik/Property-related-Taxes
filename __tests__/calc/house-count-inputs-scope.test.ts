/**
 * anchor — `houseCountInputsVisible`·`houseRosterRendered`의 무조건절
 * (F1 확장, PR-B 2026-10-05 재개발APT · PR-C 2026-10-05 입주권).
 *
 * 재개발APT·입주권에서 「1/2/3+」 스칼라 버튼을 없애면(Step4.tsx `usesHouseCountRoster` 분기),
 * 이 두 술어가 `"housing"` 하나만 무조건 열면 **명부를 열 화면 자체가 없어진다**
 * (닭-달걀 — `house-count-inputs-scope.ts` 주석 참조). housing과 같이 넓혔는지 직접 고정한다.
 */
import { describe, it, expect } from "vitest";
import {
  houseCountInputsVisible,
  houseRosterRendered,
  sellingHouseExclusionVisible,
  sellingHouseTwoHouseExclusionVisible,
  sellingHouseLongTermRentalVisible,
} from "@/lib/calc/house-count-inputs-scope";
import { sellingHouseTaxIncentiveRentalVisible } from "@/lib/calc/tax-incentive-rental-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

function form(over: Partial<TransferFormData> = {}): TransferFormData {
  return {
    houses: [],
    specialHouseExclusions: [],
    presaleRights: [],
    householdHousingCount: "1",
    ...over,
  } as unknown as TransferFormData;
}

describe("houseCountInputsVisible — F1 무조건절", () => {
  it("[HCIV-1] housing · 0행 · 스칼라 1 → 열린다", () => {
    expect(houseCountInputsVisible(form(), "housing")).toBe(true);
  });

  it("[HCIV-2] 🔴 PR-B — redevelopment_apt · 0행 · 스칼라 1 → housing과 같이 열린다", () => {
    expect(houseCountInputsVisible(form(), "redevelopment_apt")).toBe(true);
  });

  it("[HCIV-3] 🔴 PR-C — right_to_move_in · 0행 · 스칼라 1 → housing과 같이 열린다", () => {
    expect(houseCountInputsVisible(form(), "right_to_move_in")).toBe(true);
  });

  it("[HCIV-4] 분양권(F1 범위 밖) · 0행 · 스칼라 1 → 닫혀 있다(회귀 가드)", () => {
    expect(houseCountInputsVisible(form(), "presale_right")).toBe(false);
  });
});

describe("houseRosterRendered — F1 무조건절", () => {
  it("[HRR-1] housing · 0행 · 스칼라 1 → 열린다", () => {
    expect(houseRosterRendered(form(), "housing")).toBe(true);
  });

  it("[HRR-2] 🔴 PR-B — redevelopment_apt · 0행 · 스칼라 1 → housing과 같이 열린다", () => {
    expect(houseRosterRendered(form(), "redevelopment_apt")).toBe(true);
  });

  it("[HRR-3] 🔴 PR-C — right_to_move_in · 0행 · 스칼라 1 → housing과 같이 열린다", () => {
    expect(houseRosterRendered(form(), "right_to_move_in")).toBe(true);
  });

  it("[HRR-4] 분양권(F1 범위 밖) · 0행 · 스칼라 1 → 닫혀 있다(회귀 가드)", () => {
    expect(houseRosterRendered(form(), "presale_right")).toBe(false);
  });
});

// MHS2612-N1 — 양도 주택 자체 배제 섹션 게이트 4종은 「주택 + 양도일 현재 보유 권리 수」 ≥ 2로 연다(영 §167의11①2호·§167의4③2호).
describe("MHS2612-N1 — 양도 주택 자체 배제 섹션 게이트 4종", () => {
  const gates: Array<[string, (f: TransferFormData) => boolean]> = [
    ["sellingHouseExclusionVisible", sellingHouseExclusionVisible],
    ["sellingHouseTwoHouseExclusionVisible", sellingHouseTwoHouseExclusionVisible],
    ["sellingHouseLongTermRentalVisible", sellingHouseLongTermRentalVisible],
    ["sellingHouseTaxIncentiveRentalVisible", sellingHouseTaxIncentiveRentalVisible],
  ];
  const asset = (assetKind: string) => [{ assetKind }] as unknown as TransferFormData["assets"];
  const right = (acquisitionDate?: string) => ({ id: "r1", type: "presale_right", acquisitionDate, region: "capital" });
  const f = (over: Record<string, unknown>) =>
    form({ transferDate: "2026-07-01", assets: asset("housing"), ...over } as Partial<TransferFormData>);

  it.each(gates)("[N1-1] %s · 주택 1 + 분양권 1(양도일 현재 보유) → 열린다", (_n, gate) => {
    expect(gate(f({ presaleRights: [right("2022-01-01")] }))).toBe(true);
  });
  it.each(gates)("[N1-2] %s · 권리 0 → 닫힌다 · 취득일 없는 행·양도일 당일 취득 행은 세지 않는다", (_n, gate) => {
    expect(gate(f({}))).toBe(false);
    expect(gate(f({ presaleRights: [right(undefined)] }))).toBe(false);
    expect(gate(f({ presaleRights: [right("2026-07-01")] }))).toBe(false);
  });
  it.each(gates)("[N1-3] %s · 양도 대상이 권리(분양권)면 권리를 더하지 않는다(D-2)", (_n, gate) => {
    expect(gate(f({ assets: asset("presale_right"), presaleRights: [right("2022-01-01")] }))).toBe(false);
  });
  it.each(gates)("[N1-4] %s · 주택 2 → 종전대로 열린다", (_n, gate) => {
    expect(gate(f({ householdHousingCount: "2" }))).toBe(true);
  });
});
