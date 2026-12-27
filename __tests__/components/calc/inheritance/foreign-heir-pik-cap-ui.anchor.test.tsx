/**
 * 외국 주소 상속인 토글(N-06)·비상장주식 물납 한도(N-08) — 화면과 PDF
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { CasualtyLossSection } from "@/components/calc/inheritance/CasualtyLossSection";
import { FamilyBusinessEligibilitySection } from "@/components/calc/inheritance/FamilyBusinessEligibilitySection";
import { Step0 } from "@/components/calc/inheritance/steps";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { FbHeirRequirementsSection } from "@/components/calc/inheritance/family-business/FbHeirRequirementsSection";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const E = 100_000_000;
const D = "2026-02-20";
const KID = { id: "k", relation: "child", name: "딸", birthDate: "1970-05-05" } as Heir;
const item = (id: string, category: string, v: number, x: object = {}) =>
  ({ id, category, name: id, marketValue: v, heirAllocations: [{ heirId: "k", amount: v }], ...x }) as EstateItem;
const STOCK = item("비상장", "unlisted_stock", 30 * E, { unlistedStockData: { ownedShares: 30_000 } });
const ITEMS = [STOCK, item("토지", "real_estate_land", 3 * E), item("대여금", "receivable", 20 * E, { receivablePrincipal: 20 * E })];
const run = (over: object = {}, items: EstateItem[] = ITEMS) =>
  calcInheritanceTax({
    decedentType: "resident", deathDate: D, heirs: [KID], estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], deductionInput: { heirs: [KID], deathDate: D }, creditInput: { isFiledOnTime: true }, ...over,
  } as unknown as InheritanceTaxInput);
const view = (over: object = {}, props: object = {}, items = ITEMS) => {
  render(<InheritanceTaxResultView result={run(over, items)} onReset={() => {}} onBack={() => {}} heirs={[KID]} estateItems={items} deathDate={D} decedentType="resident" {...props} />);
  return document.body.textContent ?? "";
};

describe("1단계 — 외국에 주소를 둔 상속인 토글", () => {
  const show = (form: Partial<FormState>) => {
    const set = vi.fn();
    render(<Step0 form={{ ...INITIAL_FORM, ...form } as FormState} set={set} setHeirs={() => {}} />);
    return { set, toggle: screen.getByTestId("foreign-address-heir-toggle") };
  };
  it("꺼진 채로 보이고, 켜면 폼에 기록한다", () => {
    const { set, toggle } = show({ deathDate: D, heirs: [KID] });
    expect(toggle.textContent).toContain("외국에 주소를 둔 상속인이 있음");
    expect(toggle.textContent).toContain("한 명이라도 외국에 주소를 두었으면");
    fireEvent.click(toggle.querySelector("[role=switch]")!);
    expect(set).toHaveBeenCalledWith({ foreignAddressHeir: "some" });
  });
  it("「한 명이라도」로 켠 뒤 상속개시일이 2024.3.15. 전이 되면 꺼진 채 「전원」을 다시 묻는다", () => {
    const { set, toggle } = show({ deathDate: "2024-03-10", heirs: [KID], foreignAddressHeir: "some" });
    expect(toggle.getAttribute("data-checked")).toBeNull();
    fireEvent.click(toggle.querySelector("[role=switch]")!);
    expect(set).toHaveBeenCalledWith({ foreignAddressHeir: "all" });
  });
  it("2024.3.15. 전 상속개시는 「전원」으로 묻는다", () => {
    const { toggle } = show({ deathDate: "2024-03-14", heirs: [KID] });
    expect(toggle.textContent).toContain("상속인 전원이 외국에 주소를 둠");
  });
});

describe("기한을 쓰는 화면", () => {
  it("분납 신설 전 판정도 9개월로 — 2000-05-20 개시", () => {
    const form = { ...INITIAL_FORM, deathDate: "2000-05-20", heirs: [KID], splitPaymentEnabled: true } as FormState;
    const msg = "2001. 1. 1. 전 신고기한분";
    expect(collectStepErrors(4, form).join("\n")).toContain(msg); // 2000-11-20
    expect(collectStepErrors(4, { ...form, foreignAddressHeir: "all" }).join("\n")).not.toContain(msg); // 2001-02-20
  });
  it("재해손실공제 안내는 상속개시일에 맞는 요건을 적는다", () => {
    const text = (deathDate: string) => {
      render(<CasualtyLossSection form={{ ...INITIAL_FORM, deathDate, casualtyLossEnabled: true } as FormState} set={() => {}} />);
      const t = document.body.textContent ?? "";
      cleanup();
      return t;
    };
    expect(text("2024-03-15")).toContain("외국에 주소를 둔 상속인이 있으면 9개월");
    expect(text("2024-03-14")).toContain("상속인 전원이 외국에 주소를 두면 9개월");
    expect(text("2024-03-14")).not.toContain("상속인이 있으면 9개월");
  });
  it("분납 카드·배우자 분할기한도 결과의 9개월을 쓴다", () => {
    const on = view({ foreignAddressHeir: true }, { splitPaymentEnabled: true });
    expect(on).toContain("2027-01-31");
    expect(on).not.toContain("2026-10-31");
  });
  it("가업상속 요건 판정도 9개월 — 8개월째 취임", () => {
    const fb = { businessType: "corporate", operatingYears: 15, heirId: "k", heirOfficerAppointDate: "2026-10-20" } as never;
    const text = (foreignAddressHeir: boolean) => {
      render(<FamilyBusinessEligibilitySection familyBusiness={fb} onChange={() => {}} deathDate={D} heirs={[KID]} foreignAddressHeir={foreignAddressHeir} />);
      const t = document.body.textContent ?? "";
      cleanup();
      return t;
    };
    expect(text(true)).toContain("신고기한 2026-11-30");
    expect(text(false)).toContain("신고기한 2026-08-31");
    expect(text(false)).toContain("신고기한 내 임원 미취임");
    expect(text(true)).not.toContain("신고기한 내 임원 미취임");
  });
  it("가업상속인 임원 취임 기한", () => {
    const fb = { heirOfficerAppointDate: "2026-10-20" } as never;
    render(<FbHeirRequirementsSection familyBusiness={fb} heirBirthDate="1970-05-05" deathDate={D} filingMonths={9} onChange={() => {}} />);
    expect(document.body.textContent).toContain("2026-11-30");
  });
  it("결과 화면 — 분납·연부연납·물납·배우자 분할기한이 같은 9개월", () => {
    const off = view({}, { paymentInKindEnabled: true, installmentEnabled: true, installmentYears: "5", installmentFutureRate: "3.1" });
    expect(off).not.toContain("외국에 주소를 둔 상속인이 있어 9개월");
    expect(off).toContain("상속개시월 말일 + 6개월");
    cleanup();
    const on = view({ foreignAddressHeir: true }, { paymentInKindEnabled: true, installmentEnabled: true, installmentYears: "5", installmentFutureRate: "3.1" });
    expect(on).toContain("신고기한은 외국에 주소를 둔 상속인이 있어 9개월(상증법 §67④)로 산정했습니다");
    expect(on).toContain("상속개시월 말일 + 9개월");
    expect(on).toContain("2026-11-30");
    expect(on).not.toContain("2026-08-31");
    expect(screen.getByTestId("ff9-⑦").textContent).toContain("[V] 있음");
  });
});

describe("물납 카드 — 비상장주식 한도", () => {
  it("③을 보이고 허용한도를 낮춘다", () => {
    view({}, { paymentInKindEnabled: true });
    expect(screen.getByTestId("payment-in-kind-unlisted-limit").textContent).toContain("300,000,000");
    expect(screen.getByTestId("payment-in-kind-allowed-limit").textContent).toContain("300,000,000");
    expect(document.body.textContent).toContain("비상장주식 한도 = 납부세액 1,879,375,000 − (과세가액 5,295,000,000 − 비상장주식 3,000,000,000), 0보다 작으면 0");
  });
  it("비상장주식이 없으면 ③도 별도한도 줄도 없다", () => {
    const text = view({}, { paymentInKindEnabled: true }, [item("토지", "real_estate_land", 30 * E)]);
    expect(screen.queryByTestId("payment-in-kind-unlisted-limit")).toBeNull();
    expect(text).not.toContain("비상장주식 한도");
  });
  it("허용한도가 0원이면 「신청 가능」이라고 하지 않는다", () => {
    const text = view({}, { paymentInKindEnabled: true }, [STOCK, ITEMS[2]]);
    expect(text).toContain("요건은 갖췄지만 물납할 수 있는 금액이 없음");
    expect(text).not.toContain("물납 신청 가능");
  });
  it("신고기한이 2018.4.1. 전이면 카드도 한도를 적용하지 않는다", () => {
    const d = "2017-08-10";
    view({ deathDate: d, deductionInput: { heirs: [KID], deathDate: d } }, { paymentInKindEnabled: true, deathDate: d });
    expect(screen.queryByTestId("payment-in-kind-unlisted-limit")).toBeNull();
  });
  it("신고서 항목 주석과 PDF에 한도 고지를 싣는다", async () => {
    view({}, { paymentInKindEnabled: true });
    expect(screen.getByTestId("ff9-cover-section").parentElement!.textContent).toContain("물납 허용한도를 300,000,000원으로 낮췄습니다");
    fireEvent.click(screen.getByRole("button", { name: /전체 선택/ }));
    fireEvent.click(screen.getByRole("button", { name: /PDF/ }));
    await waitFor(() => expect(generateResultPdf).toHaveBeenCalled());
    const { inputData } = vi.mocked(generateResultPdf).mock.calls.at(-1)![0] as { inputData: Record<string, unknown> };
    expect(inputData.paymentInKindFilingAmount).toBe(3 * E);
    expect(String(inputData.paymentInKindNote)).toContain("상증령 §73④");
  });
  it("수납가액 블록 — 고른 비상장주식으로는 §73④ 한도(0원)까지만", () => {
    view({}, {
      paymentInKindEnabled: true,
      paymentInKindSecurities: {
        enabled: true, itemId: "비상장", applicationDate: "2026-08-31", noticeUnitValue: "100000", declineReasonApplies: false,
        otherEstateValue: "0", capitalChanges: [], currentShares: "",
      },
    });
    const block = screen.getByTestId("pik-sec-block").textContent ?? "";
    expect(block).toContain("희망 물납액 미입력 → 허용한도)300,000,000");
    expect(block).toContain("그중 비상장주식으로 낼 수 있는 금액 (상증령 §73④)0");
    expect(block).toContain("(1주 미만 버림)0주");
  });
});

function pdfText(node: unknown): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(pdfText).join("\n");
  if (!isValidElement(node)) return "";
  const el = node as ReactElement<{ children?: unknown }>;
  return typeof el.type === "function" ? pdfText((el.type as (p: unknown) => unknown)(el.props)) : pdfText(el.props.children);
}

describe("PDF 별지 제9호", () => {
  it("⑦ 「있음」·9개월 기한·㊸ 주석", () => {
    const text = pdfText(ResultPdfDocument({
      taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "2026-12-25",
      resultData: JSON.parse(JSON.stringify(run({ foreignAddressHeir: true }))),
      inputData: { heirs: [KID], deathDate: D, paymentInKindFilingAmount: 3 * E, paymentInKindNote: "비상장주식 한도 주석" },
      selectedSectionIds: ["filing-form-9"],
    }));
    expect(text).toContain("[V] 있음");
    expect(text).toContain("신고기한 2026-11-30 — 외국에 주소를 둔 상속인이 있어 9개월(상증법 §67④)");
    expect(text).toContain("비상장주식 한도 주석");
  });
});
