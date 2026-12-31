/**
 * 별지 제6호의2서식 동거주택상속공제신고서 — 「선택 항목 PDF」·섹션 PDF 버튼에 싣는다.
 * 서식: 상증칙 [별지 제6호의2서식] <개정 2020. 3. 13.> · 화면과 같은 빌더(`buildBesshi6_2Data`)를 쓴다.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Page } from "@react-pdf/renderer";
import { afterEach, describe, expect, it, vi } from "vitest";

// 섹션 PDF 버튼은 PDFDownloadLink(dynamic)를 쓴다 — 넘긴 document를 잡아 내용을 본다
const links: { document: ReactNode }[] = [];
vi.mock("next/dynamic", () => ({
  default: () => (props: { document: ReactNode }) => {
    links.push(props);
    return null;
  },
}));

import { Besshi6_2FormTable } from "@/components/calc/inheritance/deduction-besshi/Besshi6_2FormTable";
import { DeductionBesshiPdfButtons } from "@/components/calc/inheritance/deduction-besshi/DeductionBesshiPdfButtons";
import { buildBesshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import { InheritanceSelectedBesshiPages } from "@/lib/pdf/inheritance-besshi-pages";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => {
  cleanup();
  links.length = 0;
});

const E = 100_000_000;
const TITLE = "동거주택상속공제신고서";
const DEATH = "2026-06-01";
const NAME = "망인";

const son: Heir = {
  id: "a", relation: "child", name: "아들", birthDate: "1980-01-01", residentNumber: "800101-1111111",
  isCohabitant: true, cohabitStartDate: "2000-01-01",
};
const eul: Heir = { id: "b", relation: "child", name: "을", birthDate: "1982-01-01" };

const house = (amounts: [Heir, number][], over: Partial<EstateItem> = {}): EstateItem => ({
  id: "h", category: "real_estate_apartment", name: "주택", marketValue: 7 * E, isCohabitantHouse: true,
  cohabitHouseRightType: "house", heirAllocations: amounts.map(([h, amount]) => ({ heirId: h.id, amount })), ...over,
});
const split: [Heir, number][] = [[son, 3 * E], [eul, 4 * E]];

function run(
  opts: {
    heirs?: Heir[]; items?: EstateItem[]; deathDate?: string; decedentType?: "resident" | "non_resident";
    direct?: number; cohabit?: boolean;
  } = {},
) {
  const heirs = opts.heirs ?? [son, eul];
  const deathDate = opts.deathDate ?? DEATH;
  const items = opts.items ?? [house(split)];
  const result = calcInheritanceTax({
    decedentType: opts.decedentType ?? "resident", deathDate, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    estateItems: items, preGiftsWithin10Years: [], heirs,
    deductionInput: {
      heirs, deathDate,
      cohabitHouseStdPrice: opts.cohabit === false ? undefined : items[0].marketValue,
      cohabitDirectAmount: opts.direct,
    },
    creditInput: { isFiledOnTime: true },
  } as InheritanceTaxInput);
  const inputData = { heirs, estateItems: items, deathDate, decedentName: NAME };
  return { result, heirs, items, deathDate, inputData, data: buildBesshi6_2Data(result, heirs, NAME, undefined, deathDate) };
}

const pages = (r: ReturnType<typeof run>, ids: string[] = ["deduction-besshi"]) => (
  <InheritanceSelectedBesshiPages
    resultData={r.result as unknown as Record<string, unknown>}
    inputData={r.inputData as unknown as Record<string, unknown>}
    selectedSectionIds={ids}
  />
);

function walk(node: ReactNode, visit: (el: ReactElement<{ children?: ReactNode }>) => void, acc: string[]): void {
  if (node == null || typeof node === "boolean") return;
  if (typeof node === "string" || typeof node === "number") { acc.push(String(node)); return; }
  if (Array.isArray(node)) { node.forEach((n) => walk(n, visit, acc)); return; }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    visit(el);
    if (typeof el.type === "function") return walk((el.type as (p: unknown) => ReactNode)(el.props), visit, acc);
    walk(el.props.children, visit, acc);
  }
}
const texts = (node: ReactNode) => { const acc: string[] = []; walk(node, () => {}, acc); return acc; };
const pageCount = (node: ReactNode) => { let n = 0; walk(node, (el) => { if (el.type === Page) n++; }, []); return n; };
const padRows = (node: ReactNode) => {
  let n = 0;
  walk(node, (el) => { if (typeof el.key === "string" && el.key.startsWith("b62-pad")) n++; }, []);
  return n;
};
const fmt = (n: number) => n.toLocaleString("ko-KR");

describe("별지 6호의2 — 선택 항목 PDF", () => {
  it("T1 「상속공제 명세」를 고르면 서식이 실리고 ⑤ 분수 지분과 ②·⑩·⑪·⑫가 빌더 값이다", () => {
    const r = run();
    const d = r.data!;
    const t = texts(pages(r));
    expect(t).toContain(TITLE);
    expect(t).toContain("3/7");
    expect(t).toContain(NAME);
    expect(t).toContain("800101-1111111");
    for (const v of [d.evaluatedValue!, d.deductionBase!, d.cap, d.deductionAmount!]) expect(t).toContain(fmt(v));
  });

  it("T2 동거주택 공제가 0이면 서식이 없고 쪽 수가 늘지 않는다(미적용·비거주자)", () => {
    const withForm = run();
    const without = run({ cohabit: false });
    expect(without.data).toBeNull();
    expect(texts(pages(without))).not.toContain(TITLE);
    expect(pageCount(pages(withForm))).toBe(pageCount(pages(without)) + 1);
    const nonResident = run({ decedentType: "non_resident" });
    expect(texts(pages(nonResident))).not.toContain(TITLE);
  });

  it("T3 「상속공제 명세」를 고르지 않으면 서식이 없다", () => {
    expect(texts(pages(run(), ["filing-form-9"]))).not.toContain(TITLE);
  });

  it("T4 화면 서식의 금액·성명·기간이 PDF에도 그대로 있다", () => {
    const r = run();
    const pdf = texts(pages(r));
    render(<Besshi6_2FormTable data={r.data!} />);
    for (const id of ["eval-value", "deduction-base", "cap", "deduction-amount", "period", "decedent-name"]) {
      const value = screen.getByTestId(`cohabit-besshi-${id}`).textContent!;
      expect(value, id).not.toBe("");
      expect(pdf, id).toContain(value);
    }
    const total = screen.getByTestId("cohabit-besshi-row-9").querySelectorAll("td")[1].textContent!;
    expect(total).toBe("3/7");
    expect(pdf).toContain(total);
  });

  it("T5 직접 입력은 ②·⑩이 비고 주석이 실리며 ⑤·⑨가 100%다", () => {
    const r = run({ heirs: [son], items: [house([[son, 7 * E]])], direct: 3 * E });
    expect(r.data!.evaluatedValue).toBeUndefined();
    const t = texts(pages(r));
    expect(t).toContain("②·⑩ — 공제액을 직접 입력해 평가가액을 알 수 없습니다. 직접 적으세요.");
    expect(t.filter((s) => s === "100%").length).toBeGreaterThanOrEqual(2);
    expect(t).toContain(fmt(3 * E));
  });

  it("T6 2018년 상속은 ⑩ 항목명에 공제율 80%, ⑪ 5억", () => {
    const r = run({ deathDate: "2018-06-01" });
    const t = texts(pages(r));
    expect(t.some((s) => s.startsWith("⑩") && s.includes("× 공제율 80%"))).toBe(true);
    expect(t).toContain(fmt(5 * E));
  });

  it("T7 상속인 행은 4행까지 빈 줄로 채우고, 5명이면 빈 줄이 없다", () => {
    expect(padRows(pages(run()))).toBe(2);
    const five: Heir[] = [son, eul, ...["c", "d", "e"].map((id) => ({ ...eul, id, name: id }))];
    const r = run({ heirs: five, items: [house(five.map((h) => [h, 1 * E] as [Heir, number]), { marketValue: 5 * E })] });
    expect(r.data!.heirRows).toHaveLength(5);
    expect(padRows(pages(r))).toBe(0);
  });
});

describe("별지 6호의2 — 섹션 PDF 버튼", () => {
  const base = () => {
    const r = run();
    return { r, bp3: buildBuppyo3Data(r.result, []) };
  };

  it("T8 섹션 버튼의 PDF에도 6호의2가 실리고 라벨에 적힌다", () => {
    const { r, bp3 } = base();
    render(<DeductionBesshiPdfButtons bp3={bp3} b5={null} b1={null} b2={null} b6_2={r.data} />);
    const link = links.at(-1)! as unknown as { document: ReactNode; children: (p: object) => ReactNode };
    expect(texts(link.document)).toContain(TITLE);
    expect(link.children({ loading: false, error: null, url: "blob:x" })).toBe("📄 별지(부표3·5호·1호·6호의2) PDF");
  });

  it("T9 서식이 없으면 라벨에 적지 않는다", () => {
    const { bp3 } = base();
    render(<DeductionBesshiPdfButtons bp3={bp3} b5={null} b1={null} b2={null} b6_2={null} />);
    const link = links.at(-1)! as unknown as { children: (p: object) => ReactNode };
    expect(link.children({ loading: false, error: null, url: "blob:x" })).toBe("📄 별지(부표3·5호·1호) PDF");
  });
});

describe("별지 6호의2 앞쪽 하단 — 제출서류·행정정보 공동이용 동의서·신청인 서명", () => {
  const WANTED = [
    "1. 피상속인과 동거주택 상속인이 10년 이상 함께 동거한 사실을 알 수 있는 서류",
    "1. 건물 등기사항증명서",
    "2. 주민등록표등본",
    "수수료 없음",
    "행정정보 공동이용 동의서",
    "「전자정부법」 제36조제1항",
    "담당 공무원 확인사항 제2호",
    "신청인 (서명 또는 인)",
    "동의하지 아니하는 경우에는 신청인이 직접 관련 서류를 제출하여야 합니다.",
  ];

  it("T10 화면과 PDF에 모두 있다", () => {
    const r = run();
    const pdf = texts(pages(r)).join("|");
    render(<Besshi6_2FormTable data={r.data!} />);
    const onScreen = screen.getByTestId("b6-2-foot").textContent ?? "";
    for (const s of WANTED) {
      expect(onScreen, s).toContain(s);
      expect(pdf, s).toContain(s);
    }
  });
});
