/**
 * 별지 제5호서식 「2. 금융재산 및 금융채무 명세」 — 「종류」에는 종류, 「상호」에는 이름.
 * 사용자 결정: 금융재산 「상호」 = 자산 명칭(주식은 회사명 우선), 금융채무 「상호」 = 채권자 성명(상호).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

import { Besshi5FormTable } from "@/components/calc/inheritance/deduction-besshi/Besshi5FormTable";
import { ListedStockSecurityInfoSection } from "@/components/calc/inheritance/listed-stock/ListedStockSecurityInfoSection";
import { DeductionBesshiPages } from "@/lib/pdf/InheritanceDeductionBesshiPdf";
import { buildBesshi5Data } from "@/lib/calc/deduction-besshi-data";
import { buildBuppyo3Data } from "@/lib/calc/deduction-besshi-data";
import type { DebtItem, EstateItem, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const RESULT = {
  deductionDetail: {
    financialDeduction: 200_000_000,
    financialDeductionDetail: {
      rows: [], netFinancial: 1_000_000_000, cappedDeduction: 200_000_000,
      bracket: "tier3", rate: 0.2, rawDeduction: 0, cap: 200_000_000,
    },
  },
} as unknown as InheritanceTaxResult;

const asset = (patch: Record<string, unknown>) =>
  ({ id: String(patch.name ?? patch.category), category: "financial", name: "", marketValue: 100, ...patch }) as unknown as EstateItem;

const d = (s: string) => new Date(s);
const V2 = {
  corpName: "정 주식회사", businessStartDate: d("2000-01-01"), evaluationDate: d("2025-06-30"),
  faceValuePerShare: 5_000, totalShares: 10_000, ownedShares: 5_000, isRealEstateHeavy: false,
  fiscalYears: ["2024", "2023", "2022"].map((y) => ({ fiscalYearLabel: y, fiscalYearEndDate: d(`${y}-12-31`), taxableIncome: 300_000_000 })),
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 1_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
    otherEarnedRights: 0, prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0,
    farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0,
    reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
  },
  isContinuousLossLastThreeYears: false, capitalizationRate: 0.1, isMaxShareholder: false, companySize: "medium",
};

const build = (assets: EstateItem[], debts: DebtItem[] = []) => buildBesshi5Data(RESULT, assets, debts)!;
const cells = (rows: { kindLabel: string; institution?: string }[]) => rows.map((r) => [r.kindLabel, r.institution]);

describe("별지5 데이터 — 종류는 구분, 상호는 이름", () => {
  it("예금·집합투자증권·주식·보험금·금전신탁", () => {
    expect(
      cells(
        build([
          asset({ name: "가나은행 정기예금" }),
          asset({ name: "다라운용 펀드", financialKind: "collective_investment", fundBasePrice: 1000, fundUnits: 10, fundPriceUnitShares: 1 }),
          asset({ name: "삼성전자", category: "listed_stock", listedStockAvgPrice: 10, listedStockShares: 10 }),
          asset({ name: "병 보유분", category: "listed_stock", companyName: "병 주식회사", listedStockAvgPrice: 10, listedStockShares: 10 }),
          asset({ name: "□□생명 종신보험", deemedCategory: "insurance" }),
          asset({ name: "마바신탁", deemedCategory: "trust", trustType: "cash_trust" }),
          asset({ name: "", id: "noname" }),
        ]).assetRows,
      ),
    ).toEqual([
      ["예금·적금 등", "가나은행 정기예금"],
      ["집합투자증권", "다라운용 펀드"],
      ["상장주식", "삼성전자"],
      ["상장주식", "병 주식회사"],
      ["보험금", "□□생명 종신보험"],
      ["금전신탁", "마바신탁"],
      ["예금·적금 등", undefined],
    ]);
  });

  it("정식평가 비상장 — 법인명(corpName)이 간편평가에 남은 자산명보다 우선", () => {
    const formal = asset({
      name: "옛 이름", category: "unlisted_stock", unlistedValuationMode: "formal",
      unlistedStockValuationV2: V2,
      isFinancialAssetForDeduction: true,
    });
    expect(build([formal]).assetRows.map((r) => r.institution)).toEqual(["정 주식회사"]);
  });

  it("금융채무 — 「금융채무」 + 채권자", () => {
    const debts: DebtItem[] = [
      { id: "d1", category: "financial", name: " 가나은행 ", amount: 100 },
      { id: "d2", category: "financial", name: "", amount: 50 },
    ];
    expect(cells(build([asset({ name: "예금" })], debts).debtRows)).toEqual([
      ["금융채무", "가나은행"],
      ["금융채무", undefined],
    ]);
  });
});

const DATA = build(
  [asset({ name: "가나은행 정기예금" })],
  [{ id: "d1", category: "financial", name: "다라저축은행", amount: 50 }],
);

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

describe("별지5 화면·PDF — 「상호」 칸", () => {
  it("화면", () => {
    render(<Besshi5FormTable data={DATA} />);
    const names = screen.getAllByTestId(/-row-0-name$/).map((td) => td.textContent);
    expect(names).toEqual(["가나은행 정기예금", "다라저축은행"]);
  });
  it("PDF — 종류 · 계좌번호(빈칸) · 상호", () => {
    const bp3 = {
      ...buildBuppyo3Data(RESULT, []),
      deduction: {
        basic: null, child: null, minor: null, elderly: null, disabled: null, lumpSum: 0,
        familyBusiness: 0, farming: 0, spouse: 0, financial: 0, disaster: 0,
        cohabit: 0, ceiling: null, total: 0,
      },
    };
    const text = collectText(<DeductionBesshiPages bp3={bp3} b5={DATA} b1={null} b2={null} b6_2={null} />);
    for (const [kind, name] of [["예금·적금 등", "가나은행 정기예금"], ["금융채무", "다라저축은행"]]) {
      const at = text.indexOf(name);
      expect(at).toBeGreaterThan(-1);
      expect(text.slice(at - 2, at + 1)).toEqual([kind, " ", name]);
    }
  });
});

describe("상장주식 종목을 바꾸면 이전 법인명이 남지 않는다", () => {
  afterEach(() => vi.unstubAllGlobals());

  const setup = (patch: Record<string, unknown>) => {
    const item = asset({ category: "listed_stock", ...patch });
    const onUpdate = vi.fn();
    render(<ListedStockSecurityInfoSection item={item} onUpdate={onUpdate} />);
    return { onUpdate, input: screen.getByTestId("ls-security-info-name-input") };
  };
  const type = (patch: Record<string, unknown>, value: string) => {
    const { onUpdate, input } = setup(patch);
    fireEvent.change(input, { target: { value } });
    return onUpdate.mock.calls.at(-1)![0];
  };
  const pick = async (patch: Record<string, unknown>) => {
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ matches: [{ stockCode: "222222", stockName: "B종목", marketName: "거래소" }] }),
    })));
    const { onUpdate, input } = setup(patch);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: `${String(patch.name)} ` } });
    fireEvent.mouseDown(await screen.findByRole("option", { name: /B종목/ }));
    return onUpdate.mock.calls.at(-1)![0];
  };

  it("종목명 글자를 고쳐도 법인명은 그대로 — 입력 도중 법인명과 같아져도 덮어쓰지 않는다", () => {
    expect(type({ name: "삼성전자", companyName: "삼성전자", listedStockCode: "111111" }, "삼성전자 우")).toEqual({ name: "삼성전자 우" });
  });

  it("같은 종목을 다시 고르면 법인명을 남긴다", async () => {
    expect(await pick({ name: "B", companyName: "비 주식회사", listedStockCode: "222222" })).toEqual({
      name: "B종목", listedStockCode: "222222",
    });
  });

  it("다른 종목을 고르면 이전 법인명을 지운다", async () => {
    expect(await pick({ name: "A종목", companyName: "에이 주식회사", listedStockCode: "111111" })).toEqual({
      name: "B종목", listedStockCode: "222222", companyName: undefined,
    });
  });

  it("종목코드가 없던 상태에서 고르면 먼저 적은 법인명을 남긴다", async () => {
    expect(await pick({ name: "B", companyName: "비 주식회사" })).toEqual({ name: "B종목", listedStockCode: "222222" });
  });
});
