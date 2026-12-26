/**
 * 시가표준액 미입력 안내는 물건에 맞춘다 — 주택공시가격·개별공시지가(「지방세법」 §4①)는 주택·토지의 값이다.
 * 주택이 아니면 과세표준이 거래금액·시가인정액으로 정해질 때 안내하지 않는다(화면의 「선택 · 없으면 신고가액으로 과세」).
 * 주택은 시가표준액이 중과 판정(§13의2)에도 쓰이므로 늘 안내한다.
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

const MISSING = "시가표준액 미입력 — 0으로 처리됩니다. 시가표준액을 입력하세요.";

describe("주택·토지가 아닌 물건 — 공시가격을 말하지 않는다", () => {
  it.each(NO_PUBLIC_PRICE)("%s 매매 — 거래금액으로 과세하므로 안내 없음", (propertyType, nonRealtyKind) => {
    expect(calc({ propertyType, nonRealtyKind })).toEqual([]);
  });
  it.each(["land", "land_farmland"] as const)("%s 매매 — 안내 없음", (propertyType) => {
    expect(calc({ propertyType, nonRealtyKind: undefined })).toEqual([]);
  });
  it.each([
    ["교환", { acquisitionCause: "exchange" }],
    ["증여 · 시가인정액", { acquisitionCause: "gift", marketValue: 500_000_000 }],
    ["부담부증여 · 시가인정액", { acquisitionCause: "burdened_gift", marketValue: 500_000_000, encumbrance: 100_000_000 }],
  ] as [string, Partial<AcquisitionTaxInput>][])("%s — 안내 없음", (_, o) => {
    expect(calc(o)).toEqual([]);
  });
  it.each([
    ["증여 · 시가인정액 없음", { acquisitionCause: "gift", reportedPrice: 0 }],
    ["신축 · 공사비 없음", { acquisitionCause: "new_construction", reportedPrice: 0 }],
    ["부담부증여 · 시가인정액 없음", { acquisitionCause: "burdened_gift", encumbrance: 100_000_000 }],
  ] as [string, Partial<AcquisitionTaxInput>][])("%s — 시가표준액으로 과세하므로 안내", (_, o) => {
    expect(calc(o)).toContain(MISSING);
  });
  it("상속 — 0원 안내까지", () => {
    expect(calc({ acquisitionCause: "inheritance", reportedPrice: 0 })).toEqual([
      "시가표준액 미입력 — 0으로 처리됩니다. 시가표준액을 입력하세요.",
      "시가표준액이 0원입니다. 시가표준액을 확인하세요.",
    ]);
  });
});

it("주택 매매 — 중과 판정에 쓰이므로 안내", () => {
  expect(calc({ propertyType: "housing", nonRealtyKind: undefined })).toEqual([
    "시가표준액 미입력 — 0으로 처리됩니다. 주택공시가격 또는 개별공시지가를 입력하세요.",
  ]);
});

it.each(["housing", "land", "land_farmland"] as const)("%s 는 종전 문구", (propertyType) => {
  expect(calc({ propertyType, nonRealtyKind: undefined, acquisitionCause: "inheritance", reportedPrice: 0 })).toEqual([
    "시가표준액 미입력 — 0으로 처리됩니다. 주택공시가격 또는 개별공시지가를 입력하세요.",
    "시가표준액이 0원입니다. 주택공시가격 또는 개별공시지가를 확인하세요.",
  ]);
});
