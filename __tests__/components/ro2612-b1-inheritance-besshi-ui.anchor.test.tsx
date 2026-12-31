/**
 * RO2612 B1 — 상속 별지(별지9호·부표2·부표3·별지1호·별지5호) 화면·PDF 표시 anchor.
 *
 * - view-inheritance-02: 결과 화면 별지9호 ㊹ = 분납 카드 2차 분납액(빈칸이면 최대 분납액) — 화면·PDF 같은 값.
 * - view-inheritance-14(잔여): 비거주자 채무 카드 합계 = 엔진 공제(§14② — 공과금만), 배제분 따로 표기.
 * - pdf-besshi-inheritance-10: 별지9호 PDF에 화면과 같은 식별정보 전체(⑪ 주소·⑫ 상속원인·⑦⑩ 체크·세무대리인·확인 문구).
 * - pdf-besshi-inheritance-13: 「수기 작성」 안내가 채워지는 칸(성명·주민번호·납부방법 금액)을 가리키지 않는다.
 * - pdf-besshi-inheritance-04: 부표2 PDF 계 ⑲~㉔ = 화면과 같은 금액.
 * - pdf-besshi-inheritance-01: 부표3 「채무·공과금」 한 행일 때 공과금 수기 구분 안내(화면·PDF).
 * - r2-print-layout-08: 부표3 PDF 「라. 상속공제」는 한 덩어리(wrap={false}), 넘어간 쪽에 서식명·「(계속)」 반복.
 * - pdf-besshi-inheritance-14: 별지5호 명세 10행, 별지1호 기준총급여액·기준고용인원·가업상속인 주소 행.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { generateResultPdf } from "@/lib/pdf/generate-result-pdf";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { DebtAllocationResultCard } from "@/components/calc/results/DebtAllocationResultCard";
import { Besshi1FormTable } from "@/components/calc/inheritance/deduction-besshi/Besshi1FormTable";
import { B5 } from "@/components/calc/inheritance/deduction-besshi/deduction-besshi-constants";
import { FilingForm9PdfPage } from "@/lib/pdf/InheritanceFilingForm9PdfDocument";
import { Buppyo2Pages } from "@/lib/pdf/InheritanceBuppyo2PdfDocument";
import { DeductionBesshiPages } from "@/lib/pdf/InheritanceDeductionBesshiPdf";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildBuppyo2Data } from "@/lib/calc/besshi-buppyo-2-data";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import type { Besshi1Data } from "@/lib/calc/deduction-besshi-data";
import type {
  DebtItem,
  EstateItem,
  Heir,
  InheritanceTaxInput,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => {
  cleanup();
  vi.mocked(generateResultPdf).mockClear();
});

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
/** 함수 컴포넌트를 펼친 엘리먼트 목록(호스트 엘리먼트만) */
function collectElements(node: ReactNode, acc: ReactElement<Record<string, unknown>>[] = []) {
  if (node == null || typeof node === "boolean" || typeof node !== "object") return acc;
  if (Array.isArray(node)) { node.forEach((n) => collectElements(n, acc)); return acc; }
  if (isValidElement(node)) {
    const el = node as ReactElement<Record<string, unknown> & { children?: ReactNode }>;
    if (typeof el.type === "function") return collectElements((el.type as (p: unknown) => ReactNode)(el.props), acc);
    acc.push(el);
    collectElements(el.props.children, acc);
  }
  return acc;
}

const DEATH = "2026-05-03";
const HEIRS = [
  { id: "sp", relation: "spouse", name: "배우자", birthDate: "1965-01-01" },
  { id: "c1", relation: "child", name: "자녀1", birthDate: "1990-01-01" },
] as Heir[];
const ESTATE = [
  {
    id: "land", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000,
    heirAllocations: [{ heirId: "sp", amount: 1_800_000_000 }, { heirId: "c1", amount: 1_200_000_000 }],
  },
] as EstateItem[];

function run(over: Partial<InheritanceTaxInput> = {}): InheritanceTaxResult {
  const raw = calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: ESTATE, funeralExpense: 0, funeralIncludesBongan: false,
    debts: 0, exemptions: [], preGiftsWithin10Years: [], heirs: HEIRS,
    deductionInput: { heirs: HEIRS, spouseActualAmount: 1_800_000_000, netFinancialAssets: 0, cohabitHouseStdPrice: 0, farmingAssetValue: 0, familyBusinessValue: 0 },
    creditInput: { priorGifts: [], isFiledOnTime: true },
    ...over,
  } as unknown as InheritanceTaxInput);
  return JSON.parse(JSON.stringify(raw)) as InheritanceTaxResult;
}

describe("view-inheritance-02 — 별지9호 ㊹ 분납액 = 분납 카드 값", () => {
  it("희망액 빈칸 → 화면 ㊹ = 카드 2차 분납액(최대 분납액), PDF inputData도 같은 값", async () => {
    const result = run();
    render(
      <InheritanceTaxResultView
        result={result} onReset={() => {}} onBack={() => {}} heirs={HEIRS} estateItems={ESTATE} deathDate={DEATH}
        splitPaymentEnabled splitPaymentAmount=""
      />,
    );
    const second = screen.getByTestId("split-payment-second").textContent;
    const row = screen.getByTestId("ff9-㊹");
    expect(second).toMatch(/[1-9]/);
    expect(row.textContent).toContain(second!);
    fireEvent.click(screen.getByLabelText("별지 제9호서식 (앞쪽)"));
    fireEvent.click(screen.getByRole("button", { name: /선택 항목 PDF/ }));
    await waitFor(() => expect(generateResultPdf).toHaveBeenCalledTimes(1));
    const args = vi.mocked(generateResultPdf).mock.calls[0][0];
    expect((args.inputData?.splitPaymentFilingAmount as number).toLocaleString("ko-KR")).toBe(second);
  });
});

describe("view-inheritance-14 — 비거주자 채무 카드 합계 = 엔진 공제", () => {
  it("은행대출 2억·장례식장 700만·재산세 1천만 → 공제 합계 1천만(엔진 장례·채무 차감과 같다), 배제 2.07억 표기", () => {
    const items: DebtItem[] = [
      { id: "d1", category: "financial", name: "은행대출", amount: 200_000_000, heirAllocations: [{ heirId: "c1", amount: 200_000_000 }] },
      { id: "d2", category: "funeral", name: "장례식장", amount: 7_000_000, heirAllocations: [{ heirId: "c1", amount: 7_000_000 }] },
      { id: "d3", category: "tax", name: "재산세", amount: 10_000_000, heirAllocations: [{ heirId: "c1", amount: 10_000_000 }] },
    ];
    const r = run({ decedentType: "non_resident", debtItems: items });
    render(
      <DebtAllocationResultCard
        debtItems={items} heirAllocationResult={r.heirAllocationResult!} heirs={HEIRS}
        collateralDebtDetail={r.collateralDebtDetail} decedentType={r.decedentType}
      />,
    );
    expect(screen.getByTestId("debt-card-total-after-limit").textContent).toBe(r.deductedBeforeAggregation.toLocaleString("ko-KR"));
    expect(screen.getByTestId("debt-card-nonresident-excluded").textContent).toBe("207,000,000");
  });
});

describe("pdf-besshi-inheritance-10·13 — 별지9호 PDF 식별정보·안내", () => {
  const r = run();
  const data = buildFilingForm9Data(r, HEIRS, DEATH, "홍길동", "500101-1234567", 30_000_000, undefined, {
    road: "서울특별시 종로구 세종대로 1", detail: "101호", jibun: "",
  } as never);
  const text = collectText(<FilingForm9PdfPage data={data} />).join("|");

  it("⑪ 주소·⑫ 상속원인(사망 체크)·⑦⑩ 체크칸·세무대리인 ⑭~⑰·확인 문구·서명란", () => {
    expect(text).toContain("서울특별시 종로구 세종대로 1 101호");
    expect(text).toContain("⑪ 주소");
    expect(text).toContain("[V] 사망");
    expect(text).toContain("⑦ 외국에 주소를 둔 상속인이 있는지 여부");
    expect(text).toContain("[V] 거주자 [ ] 비거주자"); // ⑩ = 받은 거주 구분(2026-12-26)
    expect(text).toContain("⑭ 성명");
    expect(text).toContain("⑰ 전화번호");
    expect(text).toContain("신고인이 알고 있는 사실을 그대로 적었음을 확인합니다");
    expect(text).toContain("세무대리인 (서명 또는 인)");
  });

  it("수기 안내는 채워지는 성명·주민등록번호·납부방법 금액을 「자동 산출되지 않음」이라 하지 않는다", () => {
    expect(text).toContain("30,000,000");
    expect(text).not.toContain("자동 산출되지 않습니다");
  });
});

describe("pdf-besshi-inheritance-04 — 부표2 PDF 계 ⑲~㉔", () => {
  it("화면과 같은 상속인별 인정액이 찍힌다(공란 아님)", () => {
    const r = run();
    const data = buildBuppyo2Data(r, HEIRS, ESTATE, [], [], DEATH);
    data[0].sectionTotal.nonTaxableFarmland = 123_456_789;
    data[0].sectionTotal.exclusionPublicCorp = 98_765_432;
    const text = collectText(<Buppyo2Pages data={data} />);
    expect(text).toContain("123,456,789");
    expect(text).toContain("98,765,432");
    expect(text.join("|")).not.toContain("비과세·과세가액불산입 세부는 인쇄 후 수기 작성");
  });
});

describe("pdf-besshi-inheritance-01 · r2-print-layout-08 — 부표3 PDF", () => {
  const legacy = { funeralExpense: 8_000_000, funeralIncludesBongan: false, debts: 300_000_000 };
  const r = run(legacy);
  const bp3 = buildBuppyo3Data(r, undefined, legacy);
  const tree = <DeductionBesshiPages bp3={bp3} b5={null} b1={null} b2={null} b6_2={null} />;

  it("「채무·공과금」 한 행 + 공과금 수기 구분 안내", () => {
    const text = collectText(tree).join("|");
    expect(text).toContain("채무·공과금");
    expect(text).toContain("300,000,000");
    expect(text).toContain("「나. 공과금」으로 나누어 수기 작성");
  });

  it("「라. 상속공제」 블록은 wrap={false} 한 덩어리, 넘어간 쪽에 서식명·「(계속)」 fixed 반복", () => {
    const els = collectElements(tree);
    const block = els.find(
      (e) => e.props.wrap === false && collectText(e.props.children as ReactNode).includes("라. 상속공제"),
    );
    expect(block).toBeDefined();
    expect(collectText(block!.props.children as ReactNode).join("|")).toContain("상속공제금액합계");
    const header = els.find((e) => e.props.fixed === true && typeof e.props.render === "function");
    expect(header).toBeDefined();
    const renderFn = header!.props.render as (p: { pageNumber: number; subPageNumber: number }) => string;
    expect(renderFn({ pageNumber: 5, subPageNumber: 1 })).toBe("");
    expect(renderFn({ pageNumber: 6, subPageNumber: 2 })).toContain("(계속)");
    expect(renderFn({ pageNumber: 6, subPageNumber: 2 })).toContain("채무·공과금·장례비용 및 상속공제명세서");
  });
});

describe("pdf-besshi-inheritance-14 — 별지5호·별지1호 행 구성", () => {
  it("별지5호 가-1·가-2 명세 10행(서식 원문)", () => {
    expect(B5.rows).toBe(10);
  });

  it("별지1호 가. 기준총급여액·기준고용인원, 라. 가업상속인 주소 행(값 있으면 채움)", () => {
    const d = {
      operatingYears: 25, assetRows: [], declaredAmount: 1, baseSalary: 1_200_000_000, baseHeadcount: 35,
      heirAddress: "서울특별시 중구 세종대로 110",
    } as unknown as Besshi1Data;
    render(<Besshi1FormTable data={d} />);
    const root = screen.getByTestId("b1-root");
    expect(within(root).getByTestId("b1-가-기준총급여액").textContent).toBe("1,200,000,000");
    expect(within(root).getByTestId("b1-가-기준고용인원").textContent).toBe("35명");
    expect(within(root).getByTestId("b1-라-주소").textContent).toBe("서울특별시 중구 세종대로 110");
    const pdfText = collectText(<DeductionBesshiPages bp3={buildBuppyo3Data(run(), [])} b5={null} b1={d} b2={null} b6_2={null} />);
    expect(pdfText).toContain("기준총급여액");
    expect(pdfText).toContain("기준고용인원");
    expect(pdfText).toContain("서울특별시 중구 세종대로 110");
  });
});
