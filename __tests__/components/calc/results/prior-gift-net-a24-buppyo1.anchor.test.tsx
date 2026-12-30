/**
 * 증여 별지 제10호서식 부표 1 본문 A24(증여재산가산) ⑦ — 불러온 부담부증여 이력 행은 인수 채무를 뺀 금액 (RO2612 남은 별건 2, 2026-12-11)
 *
 * 현행 시행규칙 별지 제10호서식 부표 1(개정 2026.3.20.) 작성방법 6: 「"⑦ 평가가액"란: "① 재산구분코드"가 증여재산가산(A24, A25,
 * A26)인 경우에는 해당 증여재산에 담보된 채무로서 수증자가 인수한 금액(임대보증금, 금융회사 채무 등)을 뺀 금액을 적습니다.」
 * (그 문구가 들어간 개정 시기 확인 필요). 화면·PDF 모두 행 giftAmount를 그대로 찍으므로 이력 불러오기 행 가액(순액)을 따라간다.
 * Pre-Do(수정 전 origin/master 262689473): A24 ⑦ 200,000,000(총액).
 */
import { afterEach, describe, expect, it } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { GiftTaxValuationFormTable } from "@/components/calc/results/GiftTaxValuationFormTable";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { GiftValuationFormPdfPage } from "@/lib/pdf/GiftValuationFormPdfDocument";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const EOK = 100_000_000;

/** PDF 트리 — DataRow(cells)를 문자열로 모은다(ro2612-b2-gift-buppyo1.anchor.test.tsx와 같은 방식) */
function pdfRows(node: ReactNode, out: string[] = []): string[] {
  if (node == null || typeof node === "boolean" || typeof node === "string" || typeof node === "number") return out;
  if (Array.isArray(node)) {
    node.forEach((n) => pdfRows(n, out));
    return out;
  }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode; cells?: string[] }>;
    if (typeof el.type === "function") {
      if (el.type.name === "DataRow") {
        out.push((el.props.cells ?? []).join("|"));
        return out;
      }
      return pdfRows((el.type as (p: unknown) => ReactNode)(el.props), out);
    }
    pdfRows(el.props.children, out);
  }
  return out;
}

const form = (date: string, items: EstateItem[], priors: PriorGift[] = []): FormState =>
  ({ ...INITIAL_FORM, giftDate: date, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: items, priorGifts: priors }) as FormState;
const apt = { id: "apt", category: "real_estate_apartment", name: "아파트", marketValue: 2 * EOK, standardPrice: 2 * EOK, assumedDebtForGift: 1 * EOK } as unknown as EstateItem;
const cash = { id: "c", category: "cash", name: "현금", marketValue: 2 * EOK } as EstateItem;

const bForm = form("2016-01-01", [apt]);
const B = {
  id: "B",
  taxType: "gift",
  clientId: null,
  inputData: JSON.parse(JSON.stringify(bForm)),
  resultData: JSON.parse(JSON.stringify(calcGiftTax(buildGiftTaxInput(bForm)))),
  createdAt: "2026-01-01T00:00:00Z",
  title: "B",
} as unknown as CalculationRecord;
const rows = candidateToPriorGifts(filterPriorGiftCandidates([B], "2020-01-01", null, [], "father").candidates[0]);
const r: GiftTaxResult = calcGiftTax(buildGiftTaxInput(form("2020-01-01", [cash], rows)));
const props = {
  valuationResults: r.valuationResults,
  estateItems: [cash],
  grossGiftValue: r.grossGiftValue,
  exemptAmount: r.exemptAmount,
  aggregatedGiftValue: r.aggregatedGiftValue,
  debtAssumed: r.debtAssumed,
  besshi10Rows: r.besshi10Rows,
  specialStreamItemIds: r.specialStreamItemIds,
  priorGifts: rows,
  giftDate: "2020-01-01",
  currentDonor: "father" as const,
};

describe("[NAV-A24] 부표 1 A24 ⑦ = 앞 회차 과세가액(인수 채무 차감) — 화면·PDF", () => {
  it("화면: A24 행 ⑦ 100,000,000 · ⑭ 100,000,000(수정 전 200,000,000)", () => {
    render(<GiftTaxValuationFormTable {...props} />);
    const body = within(screen.getByTestId("table-data-tbody"));
    const classes = body.queryAllByTestId("col-property-class").map((c) => c.textContent?.trim());
    const amounts = body.queryAllByTestId("col-amount").map((c) => c.textContent?.trim());
    expect(amounts[classes.indexOf("A24")]).toBe("100,000,000");
    expect(screen.getByTestId("row-14-add").textContent?.trim()).toBe("100,000,000");
  });

  it("PDF: A24 행 ⑦ 100,000,000 — 화면과 같다", () => {
    const a24 = pdfRows(<GiftValuationFormPdfPage {...props} />).filter((c) => c.startsWith("A24|"));
    expect(a24).toHaveLength(1);
    expect(a24[0].split("|")[8]).toBe("100,000,000");
  });
});

/**
 * §71 감면 농지 사전증여 — A24 ⑦은 §47② 합산 금액(과세부분)이고, 증여 당시 가액과 감면분은 표 밖 주석에 남긴다
 * (작성방법에 지시 없음 · 사용자 결정 2026-12-30). Pre-Do: A24 ⑦ 1,000,000,000 · ⑭ 487,179,488.
 */
describe("[FARM-A24] 감면 농지 사전증여 — 본문 A24 ⑦ = 합산 금액 · 표 밖 주석", () => {
  const farm: PriorGift = {
    giftDate: "2024-03-01", donor: "father", isHeir: true, giftAmount: 10 * EOK, giftTaxBase: 850_000_000, computedTax: 195_000_000, giftTaxPaid: 0,
    farmlandReductionApplied: true, farmlandReductionAmount: EOK, farmlandTaxablePortion: 487_179_488,
  };
  const now = { ...form("2025-05-10", [{ ...cash, marketValue: EOK }], [farm]), priorUsedMarriageBirthDeduction: "100000000" } as FormState;
  const res = calcGiftTax(buildGiftTaxInput(now));
  const farmProps = {
    valuationResults: res.valuationResults,
    estateItems: now.giftItems,
    grossGiftValue: res.grossGiftValue,
    exemptAmount: res.exemptAmount,
    aggregatedGiftValue: res.aggregatedGiftValue,
    besshi10Rows: res.besshi10Rows,
    priorGifts: [farm],
    giftDate: "2025-05-10",
    currentDonor: "father" as const,
  };
  const note = "가액 1,000,000,000원에서 감면분 512,820,512원을 뺀 합산 금액 487,179,488원";

  it("화면: A24 ⑦ 487,179,488 · ⑮ 587,179,488(행 합과 같다) · 주석", () => {
    render(<GiftTaxValuationFormTable {...farmProps} />);
    expect(within(screen.getByTestId("row-data-2")).getByTestId("col-amount").textContent).toBe("487,179,488");
    expect(screen.getByTestId("row-14-add").textContent).toBe("487,179,488");
    expect(screen.getByTestId("row-15-sum").textContent).toBe("587,179,488");
    expect(screen.getByTestId("buppyo1-prior-exclusion-note").textContent).toContain(note);
    expect(screen.getByTestId("buppyo1-prior-exclusion-note").textContent).toContain("조특법 §71 ⑦");
  });

  it("PDF: 같은 ⑦과 각주", () => {
    const page = <GiftValuationFormPdfPage {...farmProps} />;
    const a24 = pdfRows(page).filter((x) => x.startsWith("A24|"));
    expect(a24[0].split("|")[8]).toBe("487,179,488");
    expect(JSON.stringify(GiftValuationFormPdfPage(farmProps), (k, v) => (k === "_owner" ? undefined : v))).toContain("512,820,512");
  });

  it("감면이 없는 행은 주석이 없다", () => {
    render(<GiftTaxValuationFormTable {...props} />);
    expect(screen.queryByTestId("buppyo1-prior-exclusion-note")).toBeNull();
  });
});

