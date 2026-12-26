/**
 * 시가표준액 미입력 안내는 물건에 맞춘다 — 주택공시가격·개별공시지가(「지방세법」 §4①)는 주택·토지의 값이다.
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const calc = (o: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({
    propertyType: "vessel", nonRealtyKind: "vessel_other", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 600_000_000, balancePaymentDate: "2026-07-01", ...o,
  }).warnings.filter((w) => w.startsWith("시가표준액 미입력") || w.startsWith("시가표준액이 0원"));

const NO_PUBLIC_PRICE: [AcquisitionTaxInput["propertyType"], AcquisitionTaxInput["nonRealtyKind"]][] = [
  ["vessel", "vessel_other"], ["aircraft", "aircraft_general"], ["membership", undefined],
  ["mining_right", undefined], ["fishing_right", undefined], ["standing_tree", undefined], ["building", undefined],
];

describe("주택·토지가 아닌 물건 — 공시가격을 말하지 않는다", () => {
  it.each(NO_PUBLIC_PRICE)("%s 매매", (propertyType, nonRealtyKind) => {
    expect(calc({ propertyType, nonRealtyKind })).toEqual(["시가표준액 미입력 — 0으로 처리됩니다. 시가표준액을 입력하세요."]);
  });
  it("상속 — 0원 안내까지", () => {
    expect(calc({ acquisitionCause: "inheritance", reportedPrice: 0 })).toEqual([
      "시가표준액 미입력 — 0으로 처리됩니다. 시가표준액을 입력하세요.",
      "시가표준액이 0원입니다. 시가표준액을 확인하세요.",
    ]);
  });
});

it.each(["housing", "land", "land_farmland"] as const)("%s 는 종전 문구", (propertyType) => {
  expect(calc({ propertyType, nonRealtyKind: undefined, acquisitionCause: "inheritance", reportedPrice: 0 })).toEqual([
    "시가표준액 미입력 — 0으로 처리됩니다. 주택공시가격 또는 개별공시지가를 입력하세요.",
    "시가표준액이 0원입니다. 주택공시가격 또는 개별공시지가를 확인하세요.",
  ]);
});
