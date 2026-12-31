/**
 * 별지 제2호서식 영농상속공제신고서 — 화면·PDF 표시 anchor
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

import { Besshi2FormTable } from "@/components/calc/inheritance/deduction-besshi/Besshi2FormTable";
import { Besshi2Page } from "@/lib/pdf/Besshi2FarmingPage";
import type { Besshi2Data } from "@/lib/calc/besshi-2-farming-data";

afterEach(cleanup);

const EMPTY: Besshi2Data = {
  personalRows: [],
  personalTotal: null,
  corporateRows: [],
  corporateTotal: null,
  corporate: null,
  corporateTarget: null,
  target: 1_000_000_000,
  limit: 3_000_000_000,
  deduction: 1_000_000_000,
  notes: [],
};

const FULL: Besshi2Data = {
  decedentName: "피상속",
  decedentResidentNumber: "450101-1234567",
  heirName: "일",
  heirResidentNumber: "750101-1111111",
  personalRows: [{ code: "① 농지", location: "여주시 1-1", quantity: "1,000㎡", amount: 500_000_000 }],
  personalTotal: 500_000_000,
  corporateRows: [{ name: "영농법인", bizNo: "123-45-67890", shares: 1_000, perShare: 600_000, amount: 600_000_000 }],
  corporateTotal: 600_000_000,
  corporate: {
    totalAssets: 2_000_000_000,
    lines: { land: 500_000_000, rented: 0, loans: 0, excessCash: 0, financial: 233_200_000 },
    nonBusinessTotal: 733_200_000,
    businessAssets: 1_266_800_000,
    ratio: "63.34%",
  },
  corporateTarget: 380_040_000,
  target: 880_040_000,
  limit: 3_000_000_000,
  deduction: 880_040_000,
  notes: ["주석 한 줄"],
};

const text = (id: string) => screen.getByTestId(id).textContent?.trim();

/** react-pdf 엘리먼트 트리의 문자열 조각(함수 컴포넌트는 직접 실행해 펼친다) */
function collectText(node: ReactNode, acc: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return acc;
  if (typeof node === "string" || typeof node === "number") {
    acc.push(String(node));
    return acc;
  }
  if (Array.isArray(node)) {
    node.forEach((n) => collectText(n, acc));
    return acc;
  }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") return collectText((el.type as (p: unknown) => ReactNode)(el.props), acc);
    collectText(el.props.children, acc);
  }
  return acc;
}

describe("별지 2호 화면", () => {
  it("행·합계·공제액 칸", () => {
    render(<Besshi2FormTable data={FULL} />);
    expect(screen.getByTestId("b2-root").textContent).toContain("영농상속공제신고서");
    expect(text("b2-가1-row-0-code")).toBe("① 농지");
    expect(text("b2-가1-row-0-location")).toBe("여주시 1-1");
    expect(text("b2-가1-row-0-quantity")).toBe("1,000㎡");
    expect(text("b2-가1-row-0-unit")).toBe("");
    expect(text("b2-가1-row-0-amount")).toBe("500,000,000");
    expect(text("b2-가2-row-0-name")).toBe("영농법인");
    expect(text("b2-가2-row-0-bizno")).toBe("123-45-67890");
    expect(text("b2-가2-row-0-shares")).toBe("1,000");
    expect(text("b2-가2-row-0-pershare")).toBe("600,000");
    expect(text("b2-가2-row-0-amount")).toBe("600,000,000");
    expect(["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩"].map((n) => text(`b2-${n}`))).toEqual([
      "500,000,000",
      "600,000,000",
      "600,000,000",
      "2,000,000,000",
      "733,200,000",
      "1,266,800,000",
      "63.34%",
      "880,040,000",
      "3,000,000,000",
      "880,040,000",
    ]);
    expect(["㉮", "㉯", "㉰", "㉱", "㉲"].map((n) => text(`b2-${n}`))).toEqual([
      "500,000,000",
      "0",
      "0",
      "0",
      "233,200,000",
    ]);
    expect(text("b2-corp-target")).toBe("380,040,000");
    // 서식 밖 주석은 표에 넣지 않는다
    expect(screen.getByTestId("b2-root").textContent).not.toContain("주석 한 줄");
  });

  it("빈 표 — 가-1·가-2는 3행 고정, 칸은 빈칸, ⑨는 숫자", () => {
    render(<Besshi2FormTable data={EMPTY} />);
    expect(screen.getAllByTestId(/^b2-가1-empty-/)).toHaveLength(3);
    expect(screen.getAllByTestId(/^b2-가2-empty-/)).toHaveLength(3);
    for (const n of ["①", "②", "③", "④", "⑤", "⑥", "⑦", "㉮", "㉲", "corp-target"]) expect(text(`b2-${n}`)).toBe("");
    expect(text("b2-⑧")).toBe("1,000,000,000");
    expect(text("b2-⑨")).toBe("3,000,000,000");
    expect(text("b2-⑩")).toBe("1,000,000,000");
  });

  it("데이터 1행이면 3행 + 합계, 4건이면 늘어난다", () => {
    const bodyRows = () => within(screen.getByTestId("b2-가1-table")).getAllByRole("row").length - 1; // 머리행 제외
    const { rerender } = render(<Besshi2FormTable data={FULL} />);
    expect(bodyRows()).toBe(4);
    const row = FULL.personalRows[0];
    rerender(<Besshi2FormTable data={{ ...FULL, personalRows: [row, row, row, row] }} />);
    expect(bodyRows()).toBe(5);
    expect(screen.queryAllByTestId(/^b2-가1-empty-/)).toHaveLength(0);
  });
});

describe("별지 2호 앞쪽 하단 — 제출 문구·서명란·제출서류", () => {
  const WANTED = [
    "제18조의3제2항 및 같은 법 시행령 제16조제11항",
    "신고인 (서명 또는 인)",
    "세무서장 귀하",
    "9. 그 밖에 영농상속사실을 증명할 수 있는 서류",
    "담당공무원",
  ];
  it("화면과 PDF에 모두 있다", () => {
    render(<Besshi2FormTable data={FULL} />);
    const screenText = screen.getByTestId("b2-foot").textContent ?? "";
    const pdfText = collectText(<Besshi2Page d={FULL} />).join("|");
    for (const s of WANTED) {
      expect(screenText).toContain(s);
      expect(pdfText).toContain(s);
    }
  });
});

describe("별지 2호 PDF", () => {
  it("화면과 같은 금액·제목·주석", () => {
    const joined = collectText(<Besshi2Page d={FULL} />).join("|");
    for (const s of ["영농상속공제신고서", "[별지 제2호서식]", "63.34%", "380,040,000", "880,040,000", "3,000,000,000", "주석 한 줄", "① 농지", "영농법인"]) {
      expect(joined).toContain(s);
    }
  });
});
