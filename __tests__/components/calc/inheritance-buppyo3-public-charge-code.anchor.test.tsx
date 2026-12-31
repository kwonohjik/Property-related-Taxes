/**
 * 별지 제9호서식 부표 3 「나. 공과금」 ⑧ 공과금종류코드 — 뒤쪽 작성방법 3번의 코드를 적는다.
 * 국세 01 · 지방세 02 · 공공요금 03 · 과태료/범칙금 04 · 회비 05 · 기타 06
 * 입력 칸(채무·공과 편집) → ⑫ Zod → 부표 3 데이터 → 화면·PDF. 명칭으로 코드를 추정하지 않는다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

import { Buppyo3FormTable } from "@/components/calc/inheritance/deduction-besshi/Buppyo3FormTable";
import { DebtItemEditor } from "@/components/calc/inheritance/DebtItemEditor";
import { DeductionBesshiPages } from "@/lib/pdf/InheritanceDeductionBesshiPdf";
import { buildBuppyo3Data, type Buppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { debtItemSchema } from "@/lib/validators/property-valuation-input";
import type { DebtItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const tax = (patch: Partial<DebtItem> = {}): DebtItem => ({
  id: "d1", category: "tax", name: "재산세", amount: 25_000_000, ...patch,
});

const RESULT = {
  appliedLawDate: "2026-06-01",
  funeralDeduction: 5_000_000,
  deductionDetail: { chosenMethod: "lump_sum" },
} as unknown as InheritanceTaxResult;

const DATA: Buppyo3Data = {
  debtRows: [], debtTotal: 0,
  utilityRows: [{ code: "02", amount: 25_000_000 }, { amount: 1_000_000 }],
  utilityTotal: 26_000_000,
  funeralRows: [], funeralTotal: 0,
  combinedDebtUtilityRow: false, selectedMethod: "lump_sum",
  deduction: {
    basic: null, child: null, minor: null, elderly: null, disabled: null, lumpSum: 0,
    familyBusiness: 0, farming: 0, spouse: 0, financial: 0, disaster: 0,
    cohabit: 0, ceiling: null, total: 0,
  },
};

function collectText(node: ReactNode, acc: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return acc;
  if (typeof node === "string" || typeof node === "number") { acc.push(String(node)); return acc; }
  if (Array.isArray(node)) { node.forEach((n) => collectText(n, acc)); return acc; }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") return collectText((el.type as (p: unknown) => ReactNode)(el.props), acc);
    collectText(el.props.children, acc);
  }
  return acc;
}

describe("⑫ Zod — publicChargeCode", () => {
  const base = { id: "d1", category: "tax", name: "재산세", amount: 1 };
  it("서식의 6개 코드는 벗기지 않는다", () => {
    for (const code of ["01", "02", "03", "04", "05", "06"]) {
      expect(debtItemSchema.parse({ ...base, publicChargeCode: code }).publicChargeCode).toBe(code);
    }
  });
  it("그 밖의 값은 거절", () => {
    expect(debtItemSchema.safeParse({ ...base, publicChargeCode: "07" }).success).toBe(false);
  });
});

describe("부표3 데이터 — ⑧은 고른 코드만", () => {
  it("고른 코드를 싣고, 고르지 않으면 비운다(명칭·추정으로 채우지 않는다)", () => {
    const d = buildBuppyo3Data(RESULT, [tax({ publicChargeCode: "02" }), tax({ id: "d2", name: "국세" })]);
    expect(d.utilityRows).toEqual([
      { code: "02", amount: 25_000_000 },
      { code: undefined, amount: 25_000_000 },
    ]);
  });
});

describe("부표3 ⑧ 칸 — 화면·PDF", () => {
  it("화면", () => {
    render(<Buppyo3FormTable data={DATA} />);
    expect(screen.getByTestId("bp3-나-row-0-code").textContent).toBe("02");
    expect(screen.getByTestId("bp3-나-row-1-code").textContent).toBe("");
  });
  it("PDF", () => {
    const text = collectText(<DeductionBesshiPages bp3={DATA} b5={null} b1={null} b2={null} b6_2={null} />);
    const at = text.indexOf("⑪ 금액");
    expect(text.slice(at + 1, at + 3)).toEqual(["02", " "]);
  });
});

describe("⑤ 채무·공과 편집 — 공과금 종류 선택", () => {
  const select = () => screen.queryByTestId("debt-public-charge-code") as HTMLSelectElement | null;

  it("공과금 항목에만 있고, 값은 서식 코드", () => {
    render(<DebtItemEditor item={tax()} heirs={[]} onUpdate={() => {}} />);
    expect([...select()!.options].map((o) => o.value)).toEqual(["", "01", "02", "03", "04", "05", "06"]);
    expect(select()!.value).toBe("");
  });

  it("고르면 코드를, 되돌리면 undefined를 올린다", () => {
    const onUpdate = vi.fn();
    const { rerender } = render(<DebtItemEditor item={tax()} heirs={[]} onUpdate={onUpdate} />);
    fireEvent.change(select()!, { target: { value: "04" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ publicChargeCode: "04" });
    rerender(<DebtItemEditor item={tax({ publicChargeCode: "04" })} heirs={[]} onUpdate={onUpdate} />);
    fireEvent.change(select()!, { target: { value: "" } });
    expect(onUpdate).toHaveBeenLastCalledWith({ publicChargeCode: undefined });
  });

  it("채무·장례비 항목에는 없다", () => {
    for (const category of ["financial", "personal", "funeral"] as const) {
      render(<DebtItemEditor item={tax({ category })} heirs={[]} onUpdate={() => {}} />);
      expect(select()).toBeNull();
      cleanup();
    }
  });
});
