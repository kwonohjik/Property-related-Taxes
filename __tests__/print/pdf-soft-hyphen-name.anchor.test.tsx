/**
 * 이름이 소프트 하이픈(U+00AD)만이어도 결과 PDF가 만들어진다 (2027-01-01 사양 19).
 *
 * 결함: react-pdf는 이 글자에 글꼴을 고르지 않아, 그 글자만인 Text에서 「Cannot read properties of null (reading 'unitsPerEm')」로 실패했다.
 * trim으로 지워지지 않는 글자라 계산은 통과한다. 저장값은 바꾸지 않고 PDF에 넘길 때만 뺀다.
 */
import { it, expect, beforeAll, describe, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { render } from "@testing-library/react";
import { renderToBuffer } from "@react-pdf/renderer";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { stripSoftHyphens } from "@/lib/pdf/besshi-pdf-format";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import type { InheritanceTaxResultViewProps } from "@/components/calc/results/InheritanceTaxResultView.types";
import { BesshiForm4Buppyo3PrintView } from "@/components/calc/inheritance/unlisted-stock-v2/BesshiForm4Buppyo3PrintView";
import { UnlistedStockBesshiPdfDownloadButton } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockBesshiPdfDownloadButton";
import { UnlistedStockBesshiPdfDocument } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { ListedStockBesshiPdfDownloadButton } from "@/components/calc/inheritance/listed-stock/ListedStockBesshiPdfDownloadButton";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { createDefaultUnlistedStockV2 } from "@/components/calc/inheritance/unlisted-stock-v2/UnlistedStockV2Card";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";

// 서식마다 있는 PDF 버튼(next/dynamic)이 받는 값을 모은다
const buttonProps = vi.hoisted(() => [] as object[]);
vi.mock("next/dynamic", () => ({
  default: () => (p: object) => {
    buttonProps.push(p);
    return null;
  },
}));

beforeAll(registerLocalTestFonts);

const SHY = "\u00ad\u00ad";
const IDS = ["tax-summary", "heir-allocation-summary", "filing-form-9", "besshi-buppyo-1", "besshi-buppyo-2", "besshi-buppyo-5"];

function pdfProps({ heir = "H", asset = "A", decedent = "D" }) {
  const heirs = [
    { id: "a", relation: "child", name: heir, birthDate: "1975-01-01" },
    { id: "z", relation: "corporate", name: heir, isHeir: false, isForProfit: true },
  ];
  const estateItems = [{
    id: "t", category: "real_estate_land", name: asset, marketValue: 30e8,
    heirAllocations: [{ heirId: "a", amount: 20e8 }, { heirId: "z", amount: 10e8 }],
  }];
  const result = calcInheritanceTax({
    decedentType: "resident", deathDate: "2026-05-01", estateItems, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs, deductionInput: { heirs }, creditInput: { priorGifts: [], isFiledOnTime: true },
  } as unknown as InheritanceTaxInput);
  return {
    taxType: "inheritance", taxTypeLabel: "t", createdAt: "x", selectedSectionIds: IDS,
    resultData: result as unknown as Record<string, unknown>,
    inputData: { heirs, estateItems, deathDate: "2026-05-01", decedentName: decedent, decedentResidentNumber: "" },
  };
}

it.each([
  ["상속인", { heir: SHY }],
  ["재산", { asset: SHY }],
  ["피상속인", { decedent: SHY }],
])("%s 이름이 소프트 하이픈만 — PDF가 만들어지고 입력은 그대로다", async (_who, names) => {
  const props = pdfProps(names);
  const before = JSON.stringify(props.inputData);
  const buf = await renderToBuffer(<ResultPdfDocument {...props} />);
  expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
  expect(JSON.stringify(props.inputData)).toBe(before);
}, 30_000);

it("결과 화면의 서식별 PDF 버튼이 받는 값에도 그 글자가 없다", () => {
  const { resultData, inputData } = pdfProps({ heir: SHY, asset: SHY, decedent: SHY });
  render(
    <InheritanceTaxResultView
      {...({ ...inputData, result: resultData, onReset: () => {}, onBack: () => {} } as unknown as InheritanceTaxResultViewProps)}
    />,
  );
  expect(buttonProps.length).toBeGreaterThanOrEqual(4); // 별지9호·부표1·부표2·부표5
  expect(buttonProps.filter((p) => JSON.stringify(p).includes("\u00ad")).length).toBe(0); // 값이 커서 개수만 견준다
});

describe("비상장주식 평가서의 개별 PDF 버튼 (입력 화면 카드 · 증여세 결과 화면)", () => {
  const stock = (corpName: string): UnlistedStockValuationInput => ({
    ...createDefaultUnlistedStockV2(), corpName, evaluationDate: new Date("2026-05-01"), totalShares: 10_000, ownedShares: 5_000,
  });
  /** 평가서가 개별 PDF 버튼(next/dynamic)에 넘긴 값 */
  const buttonInput = (corpName: string) => {
    buttonProps.length = 0;
    render(<BesshiForm4Buppyo3PrintView input={stock(corpName)} taxKind="gift" />);
    expect(buttonProps).toHaveLength(1);
    return (buttonProps[0] as { input: UnlistedStockValuationInput }).input;
  };
  it("법인명이 소프트 하이픈만이면 빈칸처럼 버튼이 비활성이 된다", () => {
    const input = buttonInput(SHY);
    cleanup();
    const { getByTestId } = render(<UnlistedStockBesshiPdfDownloadButton input={input} taxKind="gift" />);
    expect(getByTestId("unlisted-stock-pdf-download-button-disabled")).toBeTruthy();
  });
  it("법인명에 섞인 그 글자는 빼고 PDF에 넘긴다", async () => {
    const input = buttonInput("A\u00adB");
    expect(input.corpName).toBe("AB");
    const buf = await renderToBuffer(<UnlistedStockBesshiPdfDocument input={input} taxKind="gift" />);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
  }, 30_000);
  it("입력값은 바꾸지 않는다", () => {
    const input = stock(SHY);
    render(<BesshiForm4Buppyo3PrintView input={input} taxKind="inheritance" />);
    expect(input.corpName).toBe(SHY);
  });
});

describe("상장주식 평가조서의 개별 PDF 버튼 (재산 입력 화면)", () => {
  const stock = (name: string) =>
    ({ id: "s", category: "listed_stock", name, companyName: name, listedStockAvgPrice: 1_000, listedStockShares: 10, marketValue: 10_000 }) as EstateItem;
  const link = (item: EstateItem) => {
    buttonProps.length = 0;
    render(<ListedStockBesshiPdfDownloadButton item={item} valuationDate="2026-05-01" />);
    expect(buttonProps).toHaveLength(1);
    return buttonProps[0] as { document: Parameters<typeof renderToBuffer>[0]; fileName: string };
  };
  it.each([
    ["그 글자만", SHY, "상장주식평가조서_상장주식_20260501.pdf"],
    ["섞인 이름", "A\u00adB", "상장주식평가조서_AB_20260501.pdf"],
  ])("종목명이 소프트 하이픈(%s)이어도 PDF가 만들어지고 입력은 그대로다", async (_n, name, fileName) => {
    const item = stock(name);
    const p = link(item);
    const buf = await renderToBuffer(p.document);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(p.fileName).toBe(fileName);
    expect(item.name).toBe(name);
  }, 30_000);
});

describe("stripSoftHyphens", () => {
  it("깊은 곳의 글자만 빼고, 없으면 같은 객체를 돌려준다", () => {
    const clean = { a: [1, NaN, null, undefined, { b: "갑" }], d: new Date(0) };
    expect(stripSoftHyphens(clean)).toBe(clean);
    const dirty = { ...clean, n: [{ name: "갑\u00ad을" }] };
    const out = stripSoftHyphens(dirty);
    expect(out).toEqual({ ...clean, n: [{ name: "갑을" }] });
    expect(out.a).toBe(clean.a);
    expect(out.d).toBe(clean.d);
    expect(dirty.n[0].name).toBe("갑\u00ad을");
  });
});
