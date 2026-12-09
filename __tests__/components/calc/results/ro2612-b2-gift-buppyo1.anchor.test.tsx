/**
 * RO2612 B2 — 증여 별지 제10호서식 부표1(증여재산 및 평가명세서) 계 영역·코드·용지 표기 (화면·PDF).
 *
 * 근거: 「상속세 및 증여세법 시행규칙」 별지 제10호서식 부표1 <개정 2026. 3. 20.>(KoreanLaw get_annexes 001000)
 *   - 작성방법 1: ① 재산구분코드 A11 증여재산 / A14 증여재산(영농농지) / A24 증여재산가산(거주자) …
 *   - 별지 제10호서식 작성방법 5: 「⑰ 증여재산가액」 = 부표1 「⑨ 증여재산가액」 + 조특법 §30의5·§30의6 한도 초과분
 *     (별지 제10호의2서식 부표) — 부표1에는 기본세율 적용(일반) 증여재산만 적는다.
 *   - 용지: 210mm×297mm[백상지 80g/㎡]
 *
 *   02: 합산배제증여재산이 함께 있으면 ⑨에 합산배제 가액이 섞이고 ⑭가 0으로 무너졌다 → ⑨ = 본문 당기 행 합, ⑭ = 별지10호 ㉓.
 *   04: 조특법 특례 2-스트림이면 특례 자산이 A11 본문 행으로 찍혔다 → 특례 스트림 자산은 본문에서 뺀다(엔진 echo).
 *   06: ⑮에 별지10호 ㉔(채무 차감·대납 가산 후)를 찍어 ⑨−⑩−⑪−⑫−⑬+⑭와 맞지 않았다 → 서식 계 영역 산식으로 계산.
 *   11: 조특법 §71 영농자녀 감면 농지도 ①이 A11 → A14.
 *   12: 용지 표기 297mm×210mm → 210mm×297mm.
 */
import { describe, it, expect, afterEach } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { render, screen, within, cleanup } from "@testing-library/react";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import { GiftValuationFormPdfPage } from "@/lib/pdf/GiftValuationFormPdfDocument";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type {
  EstateItem,
  FilingFormRow,
  GiftTaxInput,
  GiftTaxResult,
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const amt = (rows: FilingFormRow[], n: string) => rows.find((x) => x.number === n)?.amount;

/** PDF 트리 — SumRow(label=amount)·DataRow(cells) 를 문자열로 모은다 */
function pdfTexts(node: ReactNode, out: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") {
    out.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((n) => pdfTexts(n, out));
    return out;
  }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode; label?: string; amount?: number; cells?: string[] }>;
    if (typeof el.type === "function") {
      const name = el.type.name;
      if (name === "SumRow") {
        out.push(`${el.props.label}=${el.props.amount}`);
        return out;
      }
      if (name === "DataRow") {
        out.push(`ROW[${(el.props.cells ?? []).join("|")}]`);
        return out;
      }
      return pdfTexts((el.type as (p: unknown) => ReactNode)(el.props), out);
    }
    pdfTexts(el.props.children, out);
  }
  return out;
}

function propsFrom(r: GiftTaxResult, items: EstateItem[], priorGifts: PriorGift[], giftDate: string) {
  return {
    valuationResults: r.valuationResults,
    estateItems: items,
    grossGiftValue: r.grossGiftValue,
    exemptAmount: r.exemptAmount,
    aggregatedGiftValue: r.aggregatedGiftValue,
    debtAssumed: r.debtAssumed,
    donorPaidTax: r.donorPaidTaxGrossUp?.donorPaidTax,
    publicInterestExclusion: r.publicInterestExclusion,
    publicTrustExclusion: r.publicTrustExclusion,
    disabledTrustExclusion: r.disabledTrustExclusion,
    besshi10Rows: r.besshi10Rows,
    specialStreamItemIds: r.specialStreamItemIds,
    priorGifts,
    giftDate,
    currentDonor: "father" as const,
  };
}

const sumCell = (tid: string) => screen.getByTestId(tid).textContent?.trim();
const pdfSum = (texts: string[], prefix: string) => texts.find((t) => t.startsWith(prefix))?.split("=")[1];
const bodyAmounts = () =>
  within(screen.getByTestId("table-data-tbody"))
    .queryAllByTestId("col-amount")
    .map((c) => c.textContent?.trim());
const bodyClasses = () =>
  within(screen.getByTestId("table-data-tbody"))
    .queryAllByTestId("col-property-class")
    .map((c) => c.textContent?.trim());

const prior = (amount: number) =>
  ({ giftDate: "2022-01-01", isHeir: false, giftAmount: amount, giftTaxPaid: 0, donor: "father" }) as PriorGift;

describe("[pdf-besshi-gift-stock-02] 합산배제증여재산 병존 — ⑨는 일반분, ⑭는 별지10호 ㉓", () => {
  const items = [
    { id: "normal", category: "other", name: "일반", marketValue: 500_000_000 },
    { id: "aggexcl", category: "other", name: "합산배제", marketValue: 650_000_000, isAggregationExcludedGift: true },
  ] as EstateItem[];
  const priors = [prior(200_000_000)];
  const r = calcGiftTax({
    giftDate: "2025-01-01", donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: priors, isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: false },
  } as unknown as GiftTaxInput);

  it("전제: 엔진 grossGiftValue는 합산배제 포함 combined, 별지10호 ⑰·㉓는 일반분", () => {
    expect(r.grossGiftValue).toBe(1_150_000_000);
    expect(amt(r.besshi10Rows, "⑰")).toBe(500_000_000);
    expect(amt(r.besshi10Rows, "㉓")).toBe(200_000_000);
  });

  it("화면 — ⑨ 500,000,000 · ⑭ 200,000,000 · ⑮ 700,000,000", () => {
    render(<GiftTaxValuationFormTable {...propsFrom(r, items, priors, "2025-01-01")} />);
    expect(sumCell("row-9-gross")).toBe("500,000,000");
    expect(sumCell("row-14-add")).toBe("200,000,000");
    expect(sumCell("row-15-sum")).toBe("700,000,000");
  });

  it("PDF — 화면과 같다", () => {
    const t = pdfTexts(<GiftValuationFormPdfPage {...propsFrom(r, items, priors, "2025-01-01")} />);
    expect(pdfSum(t, "⑨")).toBe("500000000");
    expect(pdfSum(t, "⑭")).toBe("200000000");
    expect(pdfSum(t, "⑮")).toBe("700000000");
  });
});

describe("[pdf-besshi-gift-stock-04] 조특법 특례 2-스트림 — 특례 자산은 부표1 본문에서 뺀다", () => {
  const items = [
    { id: "s", category: "financial", name: "창업자금", marketValue: 3_000_000_000, isSpecialTreatmentAsset: true },
    { id: "l", category: "financial", name: "일반 금융", marketValue: 500_000_000, isSpecialTreatmentAsset: false },
  ] as EstateItem[];
  const priors = [prior(100_000_000)];
  const r = calcGiftTax({
    giftDate: "2025-01-15", donorRelation: "lineal_ascendant_adult", donor: "father",
    giftItems: items, priorGiftsWithin10Years: priors, isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, startupInvestmentCompleted: true },
  } as unknown as GiftTaxInput);

  it("엔진 echo — 특례 스트림 자산 id", () => {
    expect(r.specialStreamItemIds).toEqual(["s"]);
    expect(amt(r.besshi10Rows, "⑰")).toBe(500_000_000);
  });

  it("화면 — 본문 A11은 일반 자산 1행 + A24 1행, ⑨ = 본문 합", () => {
    render(<GiftTaxValuationFormTable {...propsFrom(r, items, priors, "2025-01-15")} />);
    expect(bodyAmounts()).toEqual(["500,000,000", "100,000,000"]);
    expect(sumCell("row-9-gross")).toBe("500,000,000");
    expect(sumCell("row-14-add")).toBe("100,000,000");
  });

  it("PDF — 특례 자산 행이 없다", () => {
    const t = pdfTexts(<GiftValuationFormPdfPage {...propsFrom(r, items, priors, "2025-01-15")} />);
    expect(t.filter((x) => x.startsWith("ROW[A")).map((x) => x.split("|")[8])).toEqual(["500,000,000", "100,000,000"]);
  });
});

describe("[pdf-besshi-gift-stock-06] 부담부증여 — ⑮ = max(0, ⑨−⑩−⑪−⑫−⑬) + ⑭", () => {
  const items = [
    { id: "land", category: "other", name: "토지", marketValue: 500_000_000, assumedDebtForGift: 200_000_000 },
  ] as EstateItem[];
  const priors = [prior(100_000_000)];
  const r = calcGiftTax({
    giftDate: "2025-01-01", donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: priors, isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: false },
  } as unknown as GiftTaxInput);

  it("전제: 별지10호 ㉒ 채무 2억 · ㉓ 1억 · ㉔ 4억", () => {
    expect(amt(r.besshi10Rows, "㉒")).toBe(200_000_000);
    expect(amt(r.besshi10Rows, "㉓")).toBe(100_000_000);
    expect(amt(r.besshi10Rows, "㉔")).toBe(400_000_000);
  });

  it("화면·PDF ⑮ = 500,000,000 + 100,000,000 = 600,000,000", () => {
    render(<GiftTaxValuationFormTable {...propsFrom(r, items, priors, "2025-01-01")} />);
    expect(sumCell("row-15-sum")).toBe("600,000,000");
    const t = pdfTexts(<GiftValuationFormPdfPage {...propsFrom(r, items, priors, "2025-01-01")} />);
    expect(pdfSum(t, "⑮")).toBe("600000000");
  });
});

describe("[pdf-besshi-gift-stock-11] 영농자녀 감면 농지(§71) — ① A14", () => {
  const items = [
    { id: "farm", category: "real_estate_land", name: "농지", marketValue: 300_000_000, isFarmlandGiftReduction: true },
    { id: "cash", category: "cash", name: "현금", marketValue: 10_000_000 },
  ] as EstateItem[];
  const vrs = [
    { estateItemId: "farm", method: "market_value", valuatedAmount: 300_000_000, breakdown: [], warnings: [] },
    { estateItemId: "cash", method: "market_value", valuatedAmount: 10_000_000, breakdown: [], warnings: [] },
  ] as GiftTaxResult["valuationResults"];
  const props = { valuationResults: vrs, estateItems: items, grossGiftValue: 310_000_000, exemptAmount: 0, aggregatedGiftValue: 310_000_000 };

  it("화면 — 농지 A14 · 현금 A11", () => {
    render(<GiftTaxValuationFormTable {...props} />);
    expect(bodyClasses()).toEqual(["A14", "A11"]);
  });

  it("PDF — 농지 A14 · 현금 A11", () => {
    const t = pdfTexts(<GiftValuationFormPdfPage {...props} />);
    expect(t.filter((x) => x.startsWith("ROW[A")).map((x) => x.slice(4, 7))).toEqual(["A14", "A11"]);
  });
});

describe("[pdf-besshi-gift-stock-12] 용지 표기 = 원문 210mm×297mm[백상지 80g/㎡]", () => {
  const props = { valuationResults: [], estateItems: [], grossGiftValue: 0, exemptAmount: 0, aggregatedGiftValue: 0 };
  it("화면", () => {
    const { container } = render(<GiftTaxValuationFormTable {...props} />);
    expect(container.textContent).toContain("210mm×297mm[백상지 80g/㎡]");
    expect(container.textContent).not.toContain("297mm×210mm");
  });
  it("PDF", () => {
    const t = pdfTexts(<GiftValuationFormPdfPage {...props} />).join(" ");
    expect(t).toContain("210mm×297mm[백상지 80g/㎡]");
    expect(t).not.toContain("297mm×210mm");
  });
});
