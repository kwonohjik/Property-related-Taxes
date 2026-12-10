/**
 * RO2612 서식 대조 — 증여 별지 제10호서식 부표1(화면·PDF) ⑤·⑥ · 조특법 §71 감면 카테고리 가드 · 가업승계 비율분 PDF 각주.
 *
 * 사용자 결정(2026-12-08):
 *  (A) ⑥ 단가 = 할증 전 종가평균 유지 — 단, 입력값(listedStockAvgPrice)이 아니라 엔진이 실제로 쓴
 *      종가평균(일별 그룹 입력이 있으면 그 평균, 평가조서 ⑨) echo. 할증·증자 신주 배당차액으로
 *      ⑤ × ⑥ ≠ ⑦인 행이 있으면 부표1 아래 각주.
 *  (B) ⑤·⑥은 상장주식일 때만 주식 수량·단가 — 카테고리를 바꾼 뒤 남은 값은 싣지 않는다.
 *  (C) §71 감면 플래그는 토지(real_estate_land)에만 — 카테고리 변경 시 지우고, 엔진·① 코드도 토지만 본다.
 *      세액이 바뀌는 수정(잔존 플래그가 건물·현금·주식에 감면을 계산하던 결함).
 *  (D) 가업승계 사업무관자산 비율분 — PDF 부표1에도 한 줄 각주(비율분이 있을 때만).
 */
import { describe, it, expect, afterEach } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { render, screen, within, cleanup } from "@testing-library/react";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import { GiftValuationFormPdfPage } from "@/lib/pdf/GiftValuationFormPdfDocument";
import { GiftSelectedBesshiPages } from "@/lib/pdf/gift-besshi-pages";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { buppyo1PropertyClassCode } from "@/lib/calc/gift-valuation-besshi";
import { pickPreservedFields } from "@/lib/calc/category-change-policy";
import { computeLossFields } from "@/lib/calc/category-change-policy";
import { EMPTY_LISTED_STOCK_MONTH_GROUPS } from "@/lib/tax-engine/types/listed-stock-valuation.types";
import type { EstateItem, GiftTaxInput, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

function collectText(node: ReactNode): string {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") {
      try {
        return collectText((el.type as (p: unknown) => ReactNode)(el.props));
      } catch {
        return collectText(el.props.children);
      }
    }
    return collectText(el.props.children);
  }
  return "";
}

const base = (giftItems: EstateItem[], giftDate = "2025-06-01", creditInput: GiftTaxInput["creditInput"] = { isFiledOnTime: false } as never): GiftTaxInput =>
  ({
    giftDate, donorRelation: "lineal_ascendant_adult", donor: "father",
    giftItems, priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult" },
    creditInput,
  }) as unknown as GiftTaxInput;

const tableProps = (r: GiftTaxResult, items: EstateItem[]) => ({
  valuationResults: r.valuationResults,
  estateItems: items,
  grossGiftValue: r.grossGiftValue,
  exemptAmount: r.exemptAmount,
  aggregatedGiftValue: r.aggregatedGiftValue,
  besshi10Rows: r.besshi10Rows,
  specialStreamItemIds: r.specialStreamItemIds,
  familyBusinessNonBusinessPortion: r.familyBusinessNonBusinessPortion,
});

function renderRow(r: GiftTaxResult, items: EstateItem[]) {
  const props = tableProps(r, items);
  render(<GiftTaxValuationFormTable {...props} />);
  const pdfText = collectText(<GiftValuationFormPdfPage {...props} />);
  const row = screen.getByTestId("row-data-1");
  return {
    qty: within(row).getByTestId("col-shares").textContent?.trim(),
    unit: within(row).getByTestId("col-unit-price").textContent?.trim(),
    amount: within(row).getByTestId("col-amount").textContent?.trim(),
    pdfText,
  };
}

const UNIT_NOTE = "buppyo1-unit-price-note";
const stock = (over: Partial<EstateItem>) =>
  ({ id: "s", category: "listed_stock", name: "상장주", listedStockShares: 7, listedStockAvgPrice: 33_333, ...over }) as EstateItem;

// ============================================================
// (A) ⑥ 단가 = 엔진이 쓴 종가평균(할증 전) echo
// ============================================================
describe("(A) ⑥ 단가 — 엔진 종가평균 echo · 할증 행 각주", () => {
  it("대기업 최대주주 20% 할증: ⑥ 33,333(할증 전) · ⑦ 279,993 · 각주 표시(화면·PDF)", () => {
    const items = [stock({ isMaxShareholder: true, companySize: "large" })];
    const r = calcGiftTax(base(items));
    expect(r.valuationResults[0].valuatedAmount).toBe(279_993);
    expect(r.valuationResults[0].listedStockClosingAvg).toBe(33_333);
    const c = renderRow(r, items);
    expect(c.qty).toBe("7");
    expect(c.unit).toBe("33,333");
    expect(c.amount).toBe("279,993");
    const note = screen.getByTestId(UNIT_NOTE);
    expect(note.textContent).toContain("할증 전 1주당 종가평균");
    expect(note.textContent).toContain("상증법 §63 ③");
    expect(c.pdfText).toContain("할증 전 1주당 종가평균");
  });

  it("일별 그룹 입력이 있으면 ⑥ = 그룹 평균 40,000(엔진이 쓴 값) — 손으로 고친 입력값 33,333이 아니다", () => {
    const groups = { ...EMPTY_LISTED_STOCK_MONTH_GROUPS, tradingDays: 10, closingSum: 400_000, beforeSubtotal: 400_000, closingAverage: 40_000 };
    const items = [stock({ listedStockDailyGroupsInput: groups })];
    const r = calcGiftTax(base(items));
    expect(r.valuationResults[0].valuatedAmount).toBe(280_000);
    const c = renderRow(r, items);
    expect(c.unit).toBe("40,000");
    expect(c.pdfText).toContain("40,000");
    expect(c.pdfText).not.toContain("33,333");
    // 할증·배당차액 없음 → ⑤ × ⑥ = ⑦ → 각주 없음
    expect(screen.queryByTestId(UNIT_NOTE)).toBeNull();
    expect(c.pdfText).not.toContain("할증 전 1주당 종가평균");
  });

  it("증자 신주 배당차액(할증 없음): ⑥ = 종가평균 33,333 · ⑦ ≠ ⑤ × ⑥ → 각주", () => {
    const items = [stock({
      isCapitalIncreaseUnlistedShare: true,
      faceValuePerShare: 5_000,
      priorDividendRate: 0.05,
      dividendFiscalYearStartDate: "2022-01-01",
      dividendBaseDate: "2022-07-01", // ⑫ 250 · ⑭ 181 · ⑮ 123
    })];
    const r = calcGiftTax(base(items));
    const c = renderRow(r, items);
    expect(c.unit).toBe("33,333");
    expect(Number(c.amount?.replace(/,/g, ""))).not.toBe(7 * 33_333);
    expect(screen.getByTestId(UNIT_NOTE).textContent).toContain("상증법 §63 ② 3호");
  });

  it("시가 명시(§60) 상장주식은 엔진이 종가평균을 쓰지 않았으므로 ⑥ 공란", () => {
    const items = [stock({ marketValue: 300_000 })];
    const r = calcGiftTax(base(items));
    expect(r.valuationResults[0].listedStockClosingAvg).toBeUndefined();
    const c = renderRow(r, items);
    expect(c.qty).toBe("7");
    expect(c.unit).toBe("");
  });
});

// ============================================================
// (B) ⑤·⑥ 카테고리 가드 — 상장주식에서 바꾼 뒤 남은 값
// ============================================================
describe("(B) ⑤·⑥ — 상장주식이 아니면 주식 수량·단가를 싣지 않는다", () => {
  it("토지 행에 남은 listedStockShares 7 · listedStockAvgPrice 33,333 → ⑤·⑥ 공란(화면·PDF)", () => {
    const items = [{ id: "s", category: "real_estate_land", name: "토지", marketValue: 500_000_000, listedStockShares: 7, listedStockAvgPrice: 33_333 } as EstateItem];
    const r = calcGiftTax(base(items));
    const c = renderRow(r, items);
    expect(c.qty).toBe("");
    expect(c.unit).toBe("");
    expect(c.pdfText).not.toContain("33,333");
  });

  it("긍정 짝: 같은 토지에 면적이 있으면 ⑤ = 면적", () => {
    const items = [{ id: "s", category: "real_estate_land", name: "토지", marketValue: 500_000_000, areaSqm: 120.5, listedStockShares: 7 } as EstateItem];
    const r = calcGiftTax(base(items));
    expect(renderRow(r, items).qty).toBe("120.5");
  });
});

// ============================================================
// (C) §71 영농 감면 — 토지에만
// ============================================================
describe("(C) §71 감면 플래그 — 토지에만 (세액 변경)", () => {
  const land = { id: "f", category: "real_estate_land", name: "농지", marketValue: 1_000_000_000, isFarmlandGiftReduction: true } as EstateItem;

  it("토지 + 플래그 → 감면 유지 · ① A14", () => {
    const r = calcGiftTax(base([land]));
    const plain = calcGiftTax(base([{ ...land, isFarmlandGiftReduction: undefined }]));
    expect(r.farmlandReductionDetail?.reductionAmount ?? 0).toBeGreaterThan(0);
    expect(r.finalTax).toBeLessThan(plain.finalTax);
    expect(buppyo1PropertyClassCode(land)).toBe("A14");
  });

  for (const cat of ["real_estate_building", "cash", "listed_stock"] as const) {
    it(`${cat} + 남은 플래그 → 감면 0 · 결정세액 = 플래그 없는 경우 · ① A11`, () => {
      const item = {
        ...land,
        category: cat,
        ...(cat === "listed_stock" ? { marketValue: undefined, listedStockShares: 30_000, listedStockAvgPrice: 33_333 } : {}),
      } as EstateItem;
      const r = calcGiftTax(base([item]));
      const plain = calcGiftTax(base([{ ...item, isFarmlandGiftReduction: undefined }]));
      expect(r.farmlandReductionDetail ?? null).toBeNull();
      expect(r.finalTax).toBe(plain.finalTax);
      expect(buppyo1PropertyClassCode(item)).toBe("A11");
    });
  }

  it("카테고리 변경: 토지 → 건물·아파트(같은 그룹)·현금·기타(다른 그룹) 모두 플래그를 지운다", () => {
    for (const newCategory of ["real_estate_building", "real_estate_apartment", "cash", "other"] as const) {
      const preserved = pickPreservedFields({ item: land, newCategory });
      expect({ ...land, ...preserved }.isFarmlandGiftReduction).toBeUndefined();
    }
    // 다른 그룹 변경은 손실 목록에 뜬다
    expect(computeLossFields(land, pickPreservedFields({ item: land, newCategory: "cash" }))).toContain("isFarmlandGiftReduction");
  });

  it("손실 목록: 토글을 끈 토지(false)는 「감면 삭제」로 띄우지 않는다 — 꺼져 있던 신청이므로", () => {
    const off = { ...land, isFarmlandGiftReduction: false } as EstateItem;
    expect(computeLossFields(off, pickPreservedFields({ item: off, newCategory: "cash" }))).not.toContain("isFarmlandGiftReduction");
  });

  it("대조군: 건물(잔존 플래그) → 토지는 플래그를 보존한다(토지에서는 토글이 보여 사용자가 끌 수 있음)", () => {
    const building = { ...land, category: "real_estate_building" } as EstateItem;
    expect({ ...building, ...pickPreservedFields({ item: building, newCategory: "real_estate_land" }) }.isFarmlandGiftReduction).toBe(true);
  });

  it("대조군: 플래그 없는 건물 → 토지는 플래그를 만들지 않는다", () => {
    const building = { ...land, category: "real_estate_building", isFarmlandGiftReduction: undefined } as EstateItem;
    expect({ ...building, ...pickPreservedFields({ item: building, newCategory: "real_estate_land" }) }.isFarmlandGiftReduction).toBeUndefined();
  });
});

// ============================================================
// (D) 가업승계 사업무관자산 비율분 — PDF 부표1 각주
// ============================================================
describe("(D) PDF 부표1 — 가업승계 비율분 각주", () => {
  const FB = { isFiledOnTime: true, specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: 15 } as never;
  const fbStock = (over: Partial<EstateItem>) =>
    ({ id: "s", category: "unlisted_stock", name: "가업주식", marketValue: 5_000_000_000, ...over }) as EstateItem;
  const items = [fbStock({ corporateTotalAssets: 10_000_000_000, corporateNonBusinessAssets: { nonBusinessLand: 2_000_000_000 } })];
  const r = calcGiftTax(base(items, "2025-01-15", FB));

  it("통합 PDF 부표1에 비율분 10억 각주(부표 2 ⑬ → 별지 제10호서식 ⑰)", () => {
    expect(r.familyBusinessNonBusinessPortion).toBe(1_000_000_000);
    const text = collectText(
      <GiftSelectedBesshiPages
        resultData={r as unknown as Record<string, unknown>}
        inputData={{ giftItems: items, giftDate: "2025-01-15", donor: "father" }}
        selectedSectionIds={["valuation-form"]}
      />,
    );
    expect(text).toContain("1,000,000,000");
    expect(text).toContain("원은 이 부표 1에 적지 않습니다");
    expect(text).toContain("부표 2 ⑬");
    expect(text).toContain("⑰");
  });

  it("대조군: 비율분이 없으면 PDF 각주가 없다", () => {
    const items0 = [fbStock({ corporateTotalAssets: 10_000_000_000 })];
    const r0 = calcGiftTax(base(items0, "2025-01-15", FB));
    const text = collectText(<GiftValuationFormPdfPage {...tableProps(r0, items0)} />);
    expect(text).not.toContain("부표 1에 적지 않습니다");
  });
});
