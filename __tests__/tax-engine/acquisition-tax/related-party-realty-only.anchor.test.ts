/**
 * 특수관계인 부당행위계산(「지방세법」 §10의3② · 영 §18의2)은 「부동산을 취득한 경우」만 — 토지·건축물(§6 2호) 밖의 물건은 적용하지 않는다.
 */
import { describe, expect, it } from "vitest";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import type { AcquisitionTaxInput } from "@/lib/tax-engine/types/acquisition.types";

const PURCHASE: AcquisitionTaxInput = {
  propertyType: "vessel", nonRealtyKind: "vessel_registered", acquisitionCause: "purchase", acquiredBy: "individual",
  marketValue: 1_000_000_000, standardValue: 700_000_000, reportedPrice: 600_000_000, balancePaymentDate: "2026-07-01",
};
const calc = (o: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...PURCHASE, ...o });
const has = (r: { warnings: string[] }, t: string) => r.warnings.some((w) => w.includes(t));

const NON_REALTY: [AcquisitionTaxInput["propertyType"], AcquisitionTaxInput["nonRealtyKind"]][] = [
  ["vessel", "vessel_registered"], ["aircraft", "aircraft_general"], ["membership", undefined],
  ["mining_right", undefined], ["fishing_right", undefined], ["standing_tree", undefined],
];

describe("부동산이 아닌 물건", () => {
  it.each(NON_REALTY)("%s — 특수관계인 저가 거래여도 거래금액이 과세표준", (propertyType, nonRealtyKind) => {
    const r = calc({ propertyType, nonRealtyKind, isRelatedParty: true });
    expect(r.taxBase).toBe(600_000_000);
    expect(has(r, "특수관계인")).toBe(false);
  });
  it("연부취득 — 특수관계인 경정 안내를 내지 않고 시가표준액 안내는 남긴다", () => {
    const r = calc({
      isRelatedParty: true,
      installments: [{ paymentDate: "2026-07-01", amount: 200_000_000 }, { paymentDate: "2028-08-01", amount: 200_000_000 }],
    });
    expect(r.taxBase).toBe(400_000_000);
    expect(has(r, "특수관계인")).toBe(false);
    expect(has(r, "시가표준액(700,000,000")).toBe(true);
  });
});

describe("배우자·직계존비속 매매(§7⑪)는 부동산등 전체에 적용 — 부당행위계산만 빠진다", () => {
  const family = { saleSellerRelation: "lineal_ascendant" as const, reportedPrice: 900_000_000 };
  it("2026년 — 전액 증명, 차액 10%면 전체 유상이고 과세표준은 거래금액", () => {
    const r = calc({ ...family, saleProvenPayment: 900_000_000 });
    expect([r.familySaleOutcome, r.taxBase]).toEqual(["onerous", 900_000_000]);
    expect(has(r, "부당행위계산")).toBe(false);
  });
  it("2026년 — 차액 30% 이상이면 전체 증여는 그대로", () => {
    expect(calc({ ...family, reportedPrice: 600_000_000, saleProvenPayment: 600_000_000 }).familySaleOutcome).toBe("gift");
  });
  it("2024년 — 분리 과세표준은 거래금액, 시가 안내 없음", () => {
    const r = calc({ ...family, balancePaymentDate: "2024-03-01", saleProvenPayment: 400_000_000 });
    expect([r.familySaleOutcome, r.taxBase]).toEqual(["split", 900_000_000]);
    expect(has(r, "부당행위계산")).toBe(false);
    const noMarket = calc({ ...family, marketValue: undefined, balancePaymentDate: "2024-03-01", saleProvenPayment: 400_000_000 });
    expect(has(noMarket, "시가인정액이 입력되지 않아")).toBe(false);
  });
});

it("부동산(비주거용 건물)은 그대로 시가인정액", () => {
  const r = calc({ propertyType: "building", nonRealtyKind: undefined, isRelatedParty: true });
  expect(r.taxBase).toBe(1_000_000_000);
});
