/**
 * 상속세 신고서 본체 리뷰 docs/review/inheritance-filing-form-2026-12 — 화면·PDF
 *
 * - N-63: 납부방법 ㊷~㊺의 「납부ㆍ신청 일자」 열(빈칸).
 * - N-64: 별지 제9호서식 <개정 2026. 3. 20.> 원문의 기재란·문구(KoreanLaw get_annexes 2026-12-26 대조).
 * - N-65: ② 외국인 여권번호 입력칸(작성방법 1).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { FilingForm9CoverSection } from "@/components/calc/inheritance/filing-form-9/FilingForm9CoverSection";
import { FilingForm9PdfPage } from "@/lib/pdf/InheritanceFilingForm9PdfDocument";
import { HeirEditor } from "@/components/calc/HeirEditor";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2026-03-10";
const SON: Heir = { id: "son", relation: "child", name: "장남", residentNumber: "800101-1000000", isHeir: true };

const input = (heirs: Heir[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [
      { id: "land", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000 } as EstateItem,
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  }) as InheritanceTaxInput;

const result = calcInheritanceTax(input([SON]));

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
const pdfTexts = (heirs: Heir[] = [SON]) =>
  collectText(<FilingForm9PdfPage data={buildFilingForm9Data(result, heirs, DEATH)} />);
const pdfText = (heirs?: Heir[]) => pdfTexts(heirs).join("|");

const renderSheet = (heirs: Heir[] = [SON]) => {
  render(<FilingForm9CoverSection result={result} heirs={heirs} deathDate={DEATH} />);
  return screen.getByTestId("ff9-cover-section");
};

describe("N-63 — 납부방법의 「납부ㆍ신청 일자」 열", () => {
  it("화면: 머리글에 일자 열이 있고 ㊷~㊺ 각 행에 빈칸이 있다 · 금액은 마지막 칸", () => {
    const sheet = renderSheet();
    const header = within(sheet).getByText("납부방법").closest("tr")!;
    expect([...header.querySelectorAll("td")].map((c) => c.textContent)).toEqual(["납부방법", "납부ㆍ신청 일자", ""]);
    for (const num of ["㊷", "㊸", "㊹", "㊺"]) {
      const cells = [...screen.getByTestId(`ff9-${num}`).querySelectorAll("td")];
      expect(cells).toHaveLength(4);
      expect(cells[2].textContent).toBe("");
    }
    expect(screen.getByTestId("ff9-㊺").querySelector("td:last-child")?.textContent).toMatch(/^[\d,]+$/);
  });

  it("화면: 같은 표의 다른 행은 구분 칸이 일자 열까지 덮어 열이 어긋나지 않는다", () => {
    const sheet = renderSheet();
    const table = screen.getByTestId("ff9-㊶").closest("table")!;
    for (const tr of table.querySelectorAll("tr")) {
      const span = [...tr.querySelectorAll("td,th")].reduce((s, c) => s + ((c as HTMLTableCellElement).colSpan || 1), 0);
      expect(span).toBe(4);
    }
    // 왼쪽 표에는 일자 열이 없다
    expect(within(sheet).getByTestId("ff9-⑱").querySelectorAll("td")).toHaveLength(3);
  });

  it("PDF", () => {
    expect(pdfText()).toContain("납부ㆍ신청 일자");
  });
});

describe("N-64 — 서식 원문의 기재란·문구", () => {
  it("화면", () => {
    const sheet = renderSheet();
    expect(screen.getByTestId("ff9-control-no").textContent).toBe("관리번호-");
    expect(screen.getByTestId("ff9-⑤").textContent).toBe("피상속인의 (자)");
    expect(screen.getByTestId("ff9-⑥").textContent).toBe("(자택)(휴대전화)");
    expect(screen.getByTestId("ff9-⑰").textContent).toBe("(사무실)(휴대전화)");
    expect(sheet.textContent).toContain("신고인 제출서류");
    expect(sheet.textContent).not.toContain("신청(신고)인");
    expect(sheet.textContent).toContain("수수료 없음");
    expect(sheet.textContent).toContain("신고인 (서명 또는 인)");
    expect(sheet.textContent).not.toContain("신청인");
  });

  it("PDF", () => {
    const texts = pdfTexts();
    const t = texts.join("|");
    for (const s of [
      "관리번호|",
      "피상속인의 (자)",
      "(자택)",
      "(휴대전화)",
      "(사무실)",
      "신고인 제출서류",
      "수수료 없음",
    ])
      expect(t).toContain(s);
    expect(t).not.toContain("신청(신고)인");
    // 서명란(확인 문구 아래)과 동의서 아래 — 두 곳
    expect(texts.filter((s) => s.includes("신고인 (서명 또는 인)"))).toHaveLength(2);
  });

  it("신고인이 없으면 ⑤는 빈 틀", () => {
    renderSheet([{ id: "cp", relation: "corporate", name: "주식회사", isForProfit: true, isHeir: false }]);
    expect(screen.getByTestId("ff9-⑤").textContent).toBe("피상속인의 (   )");
  });
});

describe("N-65 — ② 여권번호 입력칸", () => {
  const renderEditor = (residentNumber: string) =>
    render(
      <HeirEditor
        heir={{ ...SON, residentNumber }}
        index={0}
        allHeirs={[{ ...SON, residentNumber }]}
        deathDate={DEATH}
        onUpdate={() => {}}
        onRemove={() => {}}
      />,
    );

  it("영문을 칠 수 있는 칸이고 여권번호를 적는 자리임을 알린다", () => {
    renderEditor("");
    const field = screen.getByPlaceholderText("앞 6자리-뒤 7자리");
    expect(field.getAttribute("inputmode")).not.toBe("numeric");
    expect(screen.getByText(/외국인등록번호가 없는 외국인은 여권번호/)).toBeTruthy();
  });

  it("여권번호를 넣으면 생년월일 직접 입력을 안내한다", () => {
    renderEditor("M01011134");
    expect(screen.getByText(/여권번호에서는 생년월일·성별을 알 수 없습니다/)).toBeTruthy();
  });
});
