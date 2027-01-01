/**
 * anchor ST-25 — 1단계 값을 첫 매수 행으로 옮긴다 (`seedAcquisitionLotFromSingle`)
 *
 * 설계: docs/02-design/features/stock-review-high-B.ui.design.md §3.3-2
 * 손계산
 *   이월과세(V9): (1.8억 − 4,000만 − 600만 − 800만 − 250만) × 20% = 24,700,000
 *   상속: (1.8억 − 1.2억 − 250만) × 20% = 11,500,000
 */
import { describe, it, expect } from "vitest";
import { seedAcquisitionLotFromSingle } from "@/lib/calc/stock-lot-seed-from-single";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { majorForm, post } from "../tax-engine/stock-transfer/carryover-route-fixture";

const V9: Partial<StockTransferFormData> = {
  marketType: "kosdaq",
  acquisitionDate: "2025-08-04",
  transferDate: "2026-04-20",
  shareCount: "2000",
  perShareTransferPrice: "90000",
  perShareAcquisitionPrice: "60000",
  acquisitionCause: "carryover_gift",
  donorAcquisitionDate: "2015-01-01",
  donorRelation: "spouse",
  donorAcquisitionPrice: "20000",
  donorCapitalExpenditure: "6000000",
  giftTaxAmount: "8000000",
  transferredAssetValue: "120000000",
  giftTaxableValue: "120000000",
};

/** 화면에서 「일자별 다건」을 처음 고른 것과 같은 폼 */
const toLots = (f: StockTransferFormData): StockTransferFormData => ({
  ...f,
  acquisitionActualInputMode: "lots",
  acquisitionLots: [seedAcquisitionLotFromSingle(f)],
});

const tax = async (f: StockTransferFormData) => {
  expect(validateAllSteps(f).filter((e) => e.severity === "error")).toEqual([]);
  return (await post(buildStockTransferApiBody(f))).calculatedTax;
};

describe("ST-25 첫 매수 행 이관", () => {
  it("필드 대응 — 증여세 두 칸은 키 이름이 바뀌고 「양도한 해당 자산가액」은 옮기지 않는다", () => {
    const lot = seedAcquisitionLotFromSingle(majorForm({ ...V9, donorDeceased: true }));
    expect(lot).toMatchObject({
      acquisitionDate: "2025-08-04",
      shareCount: "2000",
      perShareAcquisitionPrice: "60000",
      acquisitionCause: "carryover_gift",
      donorAcquisitionDate: "2015-01-01",
      donorRelation: "spouse",
      donorDeceased: true,
      donorAcquisitionPrice: "20000",
      donorCapitalExpenditure: "6000000",
      donorGiftTaxAmount: "8000000",
      donorGiftTaxableValue: "120000000",
    });
    expect(lot).not.toHaveProperty("transferredAssetValue");
    expect(lot.id).toBeTruthy();
  });

  it.each(["estimated", "sale_case"] as const)("증여자 산정 방식 %s — 증여자 단가는 옮기지 않는다", (method) => {
    const lot = seedAcquisitionLotFromSingle(majorForm({ ...V9, donorAcquisitionMethod: method }));
    expect(lot.donorAcquisitionPrice).toBeUndefined();
    expect(lot.donorCapitalExpenditure).toBe("6000000");
  });

  it("가업상속 7칸·피상속인 취득일을 옮긴다", () => {
    const lot = seedAcquisitionLotFromSingle(
      majorForm({
        acquisitionCause: "inheritance",
        decedentAcquisitionDate: "2014-06-02",
        familyBusinessInheritance: true,
        fbDecedentPerSharePrice: "5000",
        fbDecedentCapitalExpenditure: "1000",
        fbDeductionAmount: "2000",
        fbBusinessEstateValue: "3000",
        fbCorpTotalAssets: "4000",
        fbCorpNonBusinessAssets: "500",
      }),
    );
    expect(lot).toMatchObject({
      decedentAcquisitionDate: "2014-06-02",
      familyBusinessInheritance: true,
      fbDecedentPerSharePrice: "5000",
      fbDecedentCapitalExpenditure: "1000",
      fbDeductionAmount: "2000",
      fbBusinessEstateValue: "3000",
      fbCorpTotalAssets: "4000",
      fbCorpNonBusinessAssets: "500",
    });
  });

  it("이월과세 — 옮긴 다건 = 단건 24,700,000", async () => {
    expect(await tax(majorForm(V9))).toBe(24_700_000);
    expect(await tax(toLots(majorForm(V9)))).toBe(24_700_000);
  });

  it("상속 — 옮긴 다건 = 단건 11,500,000 (피상속인 취득일 기산)", async () => {
    const inherited = majorForm({
      ...V9,
      acquisitionCause: "inheritance",
      decedentAcquisitionDate: "2014-06-02",
    });
    expect(await tax(inherited)).toBe(11_500_000);
    expect(await tax(toLots(inherited))).toBe(11_500_000);
  });
});
