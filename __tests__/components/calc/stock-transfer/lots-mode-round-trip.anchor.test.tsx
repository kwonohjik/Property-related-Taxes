/**
 * @vitest-environment jsdom
 *
 * anchor — 단일 ↔ 분할 전환에서 화면에 없던 옛 값이나 주식수 기준이 다른 값이 계산에 들어가지 않는다 (ST-25·ST-46 후속)
 *
 * 전환 → ⑧ → ④ → route 순서로 확인한다. 손계산(비중소 대주주, 장기 20%, 기본공제 250만)
 *   양도 단가   : 1,000주 × 250,000 − 1억 − 250만 = 1.475억 → 29,500,000
 *   일부 매도   : 500주 × 100,000 − 증여자 500만 − 자본적지출 100만 − 증여세 3,000만×3,500만/7,000만 − 250만 = 2,650만 → 5,300,000
 *   자본조정    : 2,000주 × 60,000 − 1억 − 250만 = 1,750만 → 3,500,000
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { majorForm, post } from "@/__tests__/tax-engine/stock-transfer/carryover-route-fixture";

afterEach(cleanup);

/** 화면에서 모드를 바꾼 뒤의 폼 */
function switchTo(mode: "single" | "split", form: StockTransferFormData): StockTransferFormData {
  const onChange = vi.fn();
  render(<Step1 form={form} onChange={onChange} />);
  fireEvent.click(document.querySelector(`input[name="lotsMode"][value="${mode}"]`)!);
  if (mode === "single") fireEvent.click(screen.getByRole("button", { name: "삭제하고 단일 모드로" }));
  cleanup();
  return { ...form, ...(onChange.mock.calls.at(-1)![0] as Partial<StockTransferFormData>) };
}
const errors = (f: StockTransferFormData) => validateAllSteps(f).filter((e) => e.severity === "error").map((e) => e.field);
const tax = async (f: StockTransferFormData) => {
  expect(errors(f)).toEqual([]);
  return (await post(buildStockTransferApiBody(f))).calculatedTax;
};
const lot = (o: Partial<AcquisitionLotForm>): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(),
  id: "a",
  acquisitionDate: "2023-01-10",
  shareCount: "1000",
  perShareAcquisitionPrice: "100000",
  ...o,
});
const BONUS = [{ type: "bonus_capital_reserve" as const, eventDate: "2026-04-15", ratio: "1.0", notes: "" }];

describe("양도 단가", () => {
  const single = majorForm({
    acquisitionDate: "2023-01-10",
    transferDate: "2026-06-01",
    shareCount: "1000",
    acquisitionActualInputMode: "per_share",
    perShareAcquisitionPrice: "100000",
    transferActualInputMode: "total",
    transferTotalPrice: "180000000",
    perShareTransferPrice: "150000", // 「합계 직접 입력」이라 화면에 없는 옛 값
  });

  it("단일 합계 → 분할: 옛 단가를 옮기지 않고 ⑧이 입력을 요구한다", async () => {
    expect(await tax(single)).toBe(15_500_000);
    const split = switchTo("split", single);
    expect(split.transferLots[0].perShareTransferPrice).toBe("");
    expect(errors(split)).toContain("transferLots[0].perShareTransferPrice");
  });

  it("분할에서 고친 단가가 단일로 돌아와도 쓰인다", async () => {
    const split = switchTo("split", single);
    const edited = { ...split, transferLots: [{ ...split.transferLots[0], perShareTransferPrice: "250000" }] };
    expect(await tax(edited)).toBe(29_500_000);
    expect(await tax(switchTo("single", edited))).toBe(29_500_000);
  });
});

it("증여받은 1,000주 중 500주만 판 분할 → 단일: 자산가액·자본적지출이 매도 몫이 된다", async () => {
  const split = majorForm({
    lotsMode: "split",
    transferredAssetValue: "70000000", // 분할 전에 적은 옛 값
    acquisitionLots: [
      lot({
        acquisitionDate: "2026-01-05",
        perShareAcquisitionPrice: "70000",
        acquisitionCause: "carryover_gift",
        donorAcquisitionDate: "2015-01-01",
        donorRelation: "spouse",
        donorAcquisitionPrice: "10000",
        donorCapitalExpenditure: "2000000",
        donorGiftTaxAmount: "30000000",
        donorGiftTaxableValue: "70000000",
      }),
    ],
    transferLots: [{ id: "t", transferDate: "2026-06-01", shareCount: "500", perShareTransferPrice: "100000" }],
  });
  expect(await tax(split)).toBe(5_300_000);
  const single = switchTo("single", split);
  expect(single).toMatchObject({ transferredAssetValue: "35000000", donorCapitalExpenditure: "1000000" });
  expect(await tax(single)).toBe(5_300_000);
});

describe("자본조정이 있으면 주식수 기준이 다른 1주당 금액을 옮기지 않는다", () => {
  it("분할(매수 당시 기준) → 단일(증자 뒤 기준)", async () => {
    const split = majorForm({
      lotsMode: "split",
      acquisitionLots: [lot({})],
      transferLots: [{ id: "t", transferDate: "2026-06-01", shareCount: "2000", perShareTransferPrice: "60000" }],
      capitalAdjustments: BONUS,
    });
    expect(await tax(split)).toBe(3_500_000);
    const single = switchTo("single", split);
    expect(single.perShareAcquisitionPrice).toBe("");
    expect(errors(single)).toEqual(["perShareAcquisitionPrice"]);
    expect(await tax({ ...single, perShareAcquisitionPrice: "50000" })).toBe(3_500_000);
  });

  it("단일 → 분할", async () => {
    const single = majorForm({
      acquisitionDate: "2023-01-10",
      transferDate: "2026-06-01",
      shareCount: "2000",
      perShareAcquisitionPrice: "50000",
      perShareTransferPrice: "60000",
      capitalAdjustments: BONUS,
    });
    expect(await tax(single)).toBe(3_500_000);
    const split = switchTo("split", single);
    expect(split.acquisitionLots[0]).toMatchObject({ shareCount: "", perShareAcquisitionPrice: "" });
    expect(errors(split)).toEqual(
      expect.arrayContaining(["acquisitionLots[0].shareCount", "acquisitionLots[0].perShareAcquisitionPrice"]),
    );
    expect(await tax({ ...split, acquisitionLots: [lot({})] })).toBe(3_500_000);
  });

  it("발생일이 빈 행은 계산에 쓰이지 않으므로 값을 그대로 옮긴다", () => {
    const split = switchTo(
      "split",
      majorForm({ acquisitionDate: "2023-01-10", transferDate: "2026-06-01", shareCount: "2000", perShareAcquisitionPrice: "50000", capitalAdjustments: [{ ...BONUS[0], eventDate: "" }] }),
    );
    expect(split.acquisitionLots[0]).toMatchObject({ shareCount: "2000", perShareAcquisitionPrice: "50000" });
  });
});
