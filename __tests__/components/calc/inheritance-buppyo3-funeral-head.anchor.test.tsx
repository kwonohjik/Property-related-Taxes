/**
 * 별지 제9호서식 부표 3 「다. 장례비용」 머리 (2020.3.13. 개정) — 화면·PDF
 * 「지급처」 {⑬ 주민등록번호(사업자등록번호), ⑭ 성명(상호)} · ⑮ 지급내역 · ⑯ 금액
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

import { Buppyo3FormTable } from "@/components/calc/inheritance/deduction-besshi/Buppyo3FormTable";
import { DeductionBesshiPages } from "@/lib/pdf/InheritanceDeductionBesshiPdf";
import type { Buppyo3Data } from "@/lib/calc/deduction-besshi-data";

afterEach(cleanup);

const DATA: Buppyo3Data = {
  debtRows: [],
  debtTotal: 0,
  utilityRows: [],
  utilityTotal: 0,
  funeralRows: [],
  funeralTotal: 0,
  combinedDebtUtilityRow: false,
  selectedMethod: "lump_sum",
  deduction: {
    basic: null, child: null, minor: null, elderly: null, disabled: null, lumpSum: 0,
    familyBusiness: 0, farming: 0, spouse: 0, financial: 0, disaster: 0,
    cohabit: 0, ceiling: null, total: 0,
  },
};

/** react-pdf 엘리먼트 트리의 문자열 조각(함수 컴포넌트는 직접 실행해 펼친다). */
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

describe("부표3 다. 장례비용 — 지급처 묶음 머리와 ⑬ 칸 이름", () => {
  it("화면 — 「지급처」가 ⑬·⑭를 묶고 ⑮·⑯은 두 행", () => {
    render(<Buppyo3FormTable data={DATA} />);
    const th = (name: string) =>
      screen.getAllByRole("columnheader").find((h) => h.textContent === name) as HTMLTableCellElement;
    const group = th("지급처");
    expect(group?.colSpan).toBe(2);
    const payeeRow = [...group.closest("thead")!.rows[1].cells].map((c) => c.textContent);
    expect(payeeRow).toEqual(["⑬ 주민등록번호(사업자등록번호)", "⑭ 성명(상호)"]);
    expect(th("⑮ 지급내역").rowSpan).toBe(2);
    expect(th("⑯ 금액").rowSpan).toBe(2);
  });

  it("PDF — 같은 머리", () => {
    const text = collectText(<DeductionBesshiPages bp3={DATA} b5={null} b1={null} b2={null} b6_2={null} />);
    const at = text.indexOf("지급처");
    expect(at).toBeGreaterThan(-1);
    expect(text.slice(at, at + 5)).toEqual([
      "지급처", "⑬ 주민등록번호\n(사업자등록번호)", "⑭ 성명(상호)", "⑮ 지급내역", "⑯ 금액",
    ]);
  });
});
