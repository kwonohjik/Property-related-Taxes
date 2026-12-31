/**
 * 사전증여 행의 평가기준코드 — 증여 부표 1 ⑧ · 상속 부표 2 ⑯ (2026-12-30)
 *
 * 코드 01~08 표(별지 제10호서식 부표 1 작성방법 7 · 별지 제9호서식 부표 2 작성방법 10)의 06은 「현금 등 가액」, 08은
 * 「기준시가 등 보충적 평가」다. 국세청 작성사례의 현금 가산 행은 06. 가산 행만 따로 정한 작성방법은 없다.
 * Pre-Do(수정 전 origin/master 5f4969142): 사전증여 행은 현금·아파트 시가 모두 08 고정.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { GiftRowBesshiSection } from "@/components/calc/prior-gift/GiftRowBesshiSection";
import { dropStaleValuationMethodCode } from "@/components/calc/prior-gift/meta";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import { priorGiftValuationMethodCode } from "@/lib/calc/gift-valuation-besshi";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { candidateToPriorGifts, filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  EXAMPLE_ESTATE_ITEMS,
  EXAMPLE_HEIRS,
  EXAMPLE_INPUT,
  EXAMPLE_PRIOR_GIFTS,
} from "../../../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const EOK = 100_000_000;
const form = (date: string, items: EstateItem[], priors: PriorGift[] = []): FormState =>
  ({ ...INITIAL_FORM, giftDate: date, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items, priorGifts: priors }) as FormState;
const cash = { id: "c", category: "cash", name: "현금", marketValue: 2 * EOK } as EstateItem;
const aptMarket = { id: "a", category: "real_estate_apartment", name: "아파트", marketValue: 3 * EOK } as EstateItem;
const landStandard = { id: "l", category: "real_estate_land", name: "토지", standardPrice: 3 * EOK } as EstateItem;

function historyRow(items: EstateItem[], extra: Partial<FormState> = {}): PriorGift {
  const past = { ...form("2016-01-01", items), ...extra } as FormState;
  const record = {
    id: "H", taxType: "gift", clientId: null, createdAt: "2026-01-01T00:00:00Z", title: "H",
    inputData: JSON.parse(JSON.stringify(past)),
    resultData: JSON.parse(JSON.stringify(calcGiftTax(buildGiftTaxInput(past)))),
  } as unknown as CalculationRecord;
  const rows = candidateToPriorGifts(filterPriorGiftCandidates([record], "2020-01-01", null, [], "father").candidates[0]);
  return rows.find((r) => !r.specialTreatmentType)!;
}

describe("사전증여 행 평가기준코드", () => {
  it("이력에서 불러온 행은 당초 증여의 코드 — 현금 06 · 시가 01 · 기준시가 08", () => {
    expect([[cash], [aptMarket], [landStandard]].map((items) => priorGiftValuationMethodCode(historyRow(items)))).toEqual(["06", "01", "08"]);
  });

  it("재산마다 코드가 다른 이력은 08 — 첫 재산이 현금이어도", () => {
    expect([[aptMarket, landStandard], [cash, aptMarket]].map((items) => priorGiftValuationMethodCode(historyRow(items)))).toEqual(["08", "08"]);
  });

  it("특례 이력의 일반 행은 일반 재산의 코드 — 행 종류가 특례 현금이어도 06이 아니다", () => {
    const row = historyRow(
      [{ ...cash, marketValue: 10 * EOK, isSpecialTreatmentAsset: true } as EstateItem, { ...aptMarket, isSpecialTreatmentAsset: false } as EstateItem],
      { specialTreatment: "startup", specialTreatmentDoneeAge: "30", specialTreatmentDonorAge: "65", startupInvestmentCompleted: true } as Partial<FormState>,
    );
    expect([row.propertyCategory, priorGiftValuationMethodCode(row)]).toEqual(["cash", "01"]);
  });

  it("직접 입력 행 — 현금 06 · 그 밖은 08(평가방법 칸이 없다)", () => {
    expect(priorGiftValuationMethodCode({ propertyCategory: "cash" })).toBe("06");
    expect(priorGiftValuationMethodCode({ propertyCategory: "real_estate_apartment" })).toBe("08");
    expect(priorGiftValuationMethodCode({})).toBe("08");
  });

  it("부표 1 화면: 불러온 시가 아파트 행 ⑧ = 01", () => {
    const rows = [historyRow([aptMarket])];
    const res = calcGiftTax(buildGiftTaxInput(form("2020-01-01", [cash], rows)));
    render(
      <GiftTaxValuationFormTable
        valuationResults={res.valuationResults}
        estateItems={[cash]}
        grossGiftValue={res.grossGiftValue}
        exemptAmount={res.exemptAmount}
        aggregatedGiftValue={res.aggregatedGiftValue}
        besshi10Rows={res.besshi10Rows}
        priorGifts={rows}
        giftDate="2020-01-01"
        currentDonor="father"
      />,
    );
    expect(within(screen.getByTestId("row-data-2")).getByTestId("col-valuation-method").textContent).toBe("01");
  });

  it("상속 부표 2의 사전증여 행 ⑯도 같은 값", () => {
    const priors = EXAMPLE_PRIOR_GIFTS.map((g) => ({ ...g, propertyCategory: undefined, valuationMethodCode: "02" }));
    const data = buildBuppyo2Data(calcInheritanceTax(EXAMPLE_INPUT), EXAMPLE_HEIRS, EXAMPLE_ESTATE_ITEMS, priors);
    const codes = data.flatMap((d) => d.itemRows.filter((r) => r.kindCode.startsWith("A2")).map((r) => r.valuationMethodCode));
    expect(codes.length).toBeGreaterThan(0);
    expect(new Set(codes)).toEqual(new Set(["02"]));
  });

  it("입력 화면에서 고른 코드는 「직접 고름」 표시와 함께 담는다 — 「선택」으로 되돌리면 둘 다 지운다", () => {
    const patches: Partial<PriorGift>[] = [];
    const row: PriorGift = { giftDate: "2021-01-01", giftAmount: 3 * EOK, isHeir: false, giftTaxPaid: 0, valuationMethodCode: "08" };
    render(<GiftRowBesshiSection gift={row} set={(p) => patches.push(p)} index={0} />);
    const select = screen.getByTestId("prior-gift-valuation-method");
    fireEvent.change(select, { target: { value: "02" } });
    fireEvent.change(select, { target: { value: "" } });
    expect(patches).toEqual([
      { valuationMethodCode: "02", valuationMethodCodeByUser: true },
      { valuationMethodCode: undefined, valuationMethodCodeByUser: undefined },
    ]);
  });

  it("가액·증여일을 고치면 옮긴 코드만 버린다 · 자산 종류를 바꾸면 고른 코드도 버린다", () => {
    const base: PriorGift = { giftDate: "2021-01-01", giftAmount: 3 * EOK, isHeir: false, giftTaxPaid: 0, propertyCategory: "real_estate_apartment", valuationMethodCode: "02" };
    const byUser: PriorGift = { ...base, valuationMethodCodeByUser: true };
    const code = (prev: PriorGift, patch: Partial<PriorGift>) => dropStaleValuationMethodCode(prev, { ...prev, ...patch }).valuationMethodCode;
    expect([code(base, { giftAmount: EOK }), code(base, { giftDate: "2022-01-01" }), code(base, { propertyName: "x" })]).toEqual([undefined, undefined, "02"]);
    expect([code(byUser, { giftAmount: EOK }), code(byUser, { giftDate: "2022-01-01" }), code(byUser, { propertyCategory: "cash" })]).toEqual(["02", "02", undefined]);
  });
});
