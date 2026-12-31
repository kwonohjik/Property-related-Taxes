/**
 * 상속세 세대생략 할증 묶음 E — 화면·PDF (N-33 안내 · N-35 단계 차단 · N-68 PDF 고지 · N-69 문구)
 */
import { describe, it, expect, afterEach } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { HeirEditor } from "@/components/calc/HeirEditor";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const KID = { id: "k", relation: "child", name: "딸", birthDate: "1970-05-05" } as Heir;
const KID_GAVE_UP = { ...KID, isHeir: false } as Heir;
const GRAND = { id: "g", relation: "legatee", name: "손녀", birthDate: "2012-07-07", isGenerationSkipBeneficiary: true } as Heir;
const editor = (heir: Heir, all: Heir[]) => {
  render(<HeirEditor heir={heir} index={0} deathDate="2025-09-10" allHeirs={all} onUpdate={() => {}} onRemove={() => {}} />);
  const text = document.body.textContent ?? "";
  const notice = screen.queryByTestId("heir-status-notice-0")?.textContent ?? null;
  cleanup();
  return { text, notice };
};

describe("N-69 — 40%는 받은 상속재산 20억원이 기준", () => {
  it("생년월일이 있을 때와 없을 때 모두 「과세표준 20억」이라고 하지 않는다", () => {
    for (const heir of [GRAND, { ...GRAND, birthDate: undefined }]) {
      const { text } = editor(heir, [KID, heir]);
      expect(text).toContain("받은 상속재산이 20억원을 넘으면 40% 할증");
      expect(text).not.toContain("과세표준 20억");
    }
  });
});

describe("N-33 — 상속을 포기한 자녀 대신 받은 손자녀 안내", () => {
  const second = { ...KID, id: "x", name: "손자를 자녀로" } as Heir;
  it("포기한 자녀 카드(남은 자녀 없음)와 남은 「자녀」 카드에 안내 · 포기가 없으면 없음", () => {
    expect(editor(KID_GAVE_UP, [KID_GAVE_UP]).notice).toContain("손자녀를 수유자로 넣고 「세대생략 할증 대상」을 켜세요");
    expect(editor(second, [KID_GAVE_UP, second]).notice).toContain("「관계 변경」에서 수유자로 바꾸고");
    expect(editor(second, [KID, second]).notice).toBeNull();
    // 이미 세대생략 손자녀를 넣었거나, 대습상속인이 남아 손자녀가 상속인이 될 수 없으면 안내하지 않는다
    const SUB = { id: "s", relation: "other", name: "외손자", birthDate: "1999-01-01", substituteGroupId: "x", substituteForRelation: "child", substituteRole: "descendant" } as Heir;
    expect(editor(KID_GAVE_UP, [KID_GAVE_UP, GRAND]).notice).toBeNull();
    expect(editor(KID_GAVE_UP, [KID_GAVE_UP, SUB]).notice).toBeNull();
    expect(editor(second, [KID_GAVE_UP, second, SUB]).notice).toBeNull();
  });
  it("세대생략 표시를 끈 손자녀만 있고 재산을 나누지 않으면 차단 문구가 켜는 법을 알린다", () => {
    const form = {
      ...INITIAL_FORM, deathDate: "2025-10-01", heirs: [KID_GAVE_UP, { ...GRAND, isGenerationSkipBeneficiary: undefined }],
      estateItems: [{ id: "e", category: "cash", name: "예금", marketValue: 1_000_000_000 }],
    } as FormState;
    expect(collectStepErrors(1, form).join("\n")).toContain("손자녀(수유자) 카드에서 「세대생략 할증 대상」을 켜세요");
    const noRenounce = { ...form, heirs: [{ ...GRAND, isGenerationSkipBeneficiary: undefined }] } as FormState;
    const other = collectStepErrors(1, noRenounce).join("\n");
    expect(other).toContain("법정상속분으로 나눌 수 없습니다");
    expect(other).not.toContain("세대생략 할증 대상");
  });
});

describe("N-35 — 상속인 없이 나누지 않은 추정상속재산은 상속재산 단계에서 막는다", () => {
  const presumedItems = [{ id: "p", category: "deposit", amountWithin1Y: 800_000_000, amountWithin2Y: 0, verifiedUseAmount: 0 }];
  const form = (heirs: Heir[]) => ({ ...INITIAL_FORM, deathDate: "2025-11-10", heirs, presumedItems }) as FormState;
  it("손자녀만 있으면 막고, 자녀(포기 포함)를 넣으면 풀린다", () => {
    expect(collectStepErrors(1, form([GRAND])).join("\n")).toContain("손자녀의 부모(피상속인의 자녀)를 1단계에 넣고");
    for (const kid of [KID, KID_GAVE_UP])
      expect(collectStepErrors(1, form([kid, GRAND])).join("\n")).not.toContain("추정상속재산은 상속인이");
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

describe("N-68 — 할증 고지는 PDF에도 실린다", () => {
  const heirs = [KID, GRAND];
  const gifts = [{ giftDate: "2022-08-01", giftAmount: 200_000_000, giftTaxPaid: 20_000_000, doneeId: "g", isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant" }];
  const result = calcInheritanceTax({
    decedentType: "resident", deathDate: "2025-10-01", heirs, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: [{ id: "e", category: "cash", name: "현금", marketValue: 900_000_000, heirAllocations: [{ heirId: "k", amount: 400_000_000 }, { heirId: "g", amount: 500_000_000 }] }],
    debtItems: [{ id: "d", category: "financial", name: "은행대출", amount: 100_000_000, heirAllocations: [{ heirId: "g", amount: 100_000_000 }] }],
    preGiftsWithin10Years: gifts, deductionInput: { heirs }, creditInput: { isFiledOnTime: true, priorGifts: gifts },
  } as unknown as InheritanceTaxInput);
  it.each([["전체", undefined], ["상속공제만 고름", ["deduction-breakdown"]]])("%s 출력 — 사전증여(1447)·맡은 채무 고지", (_l, selectedSectionIds) => {
    const text = pdfText(ResultPdfDocument({
      taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "2026-12-25",
      resultData: JSON.parse(JSON.stringify(result)), inputData: { heirs }, selectedSectionIds,
    }));
    expect(text).toContain("서면4팀-1447");
    expect(text).toContain("맡은 공과금·장례비·채무 100,000,000원");
  });
});
