/**
 * @vitest-environment jsdom
 *
 * G-4 채무 현가할인(상증령 §58②) — 표시·검증 동기화 anchor
 *   AN-9  별지 4쪽 화면·PDF 제4쪽 부채 행 평가액 칸 = 엔진 도출값 680,583,197 (수기 0원 아님)
 *   AN-10 ⑫ parse round-trip — 신규 키 보존(strip 0)
 *   ⑧↔⑫ 격자 — 같은 입력이면 같은 차단·통과
 * 계획서: docs/02-design/features/liability-present-value-58-2.plan.md §5·§10
 */
import { describe, it, expect, afterEach } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { render, screen, cleanup, within } from "@testing-library/react";
import { UnlistedStockBesshiPdfDocument } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { Page4ValuationDeltaTable } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page4ValuationDeltaTable";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";

afterEach(cleanup);

function collectText(node: ReactNode): string {
  if (node == null || node === false || node === true) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(collectText).join(" ");
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") {
      try {
        return collectText((el.type as (p: unknown) => ReactNode)(el.props));
      } catch {
        return collectText(el.props.children);
      }
    }
    return collectText(el.props.children);
  }
  return "";
}

const DEEMED_ROW: EvaluationDeltaRow = {
  rowId: "l1",
  category: "liability",
  accountName: "회원입회금",
  evaluationAmount: 0,
  bookAmount: 1_000_000_000,
  valuationMethod: "deemed_5y",
  payablePrincipal: 1_000_000_000,
};

function makeInput(evaluationDate: string, rows: EvaluationDeltaRow[]): UnlistedStockValuationInput {
  return {
    corpName: "㈜골프장",
    businessStartDate: new Date("2000-01-01"),
    evaluationDate: new Date(evaluationDate),
    faceValuePerShare: 5_000,
    totalShares: 100_000,
    ownedShares: 100_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2021", fiscalYearEndDate: new Date("2021-12-31"), taxableIncome: 0 },
      { fiscalYearLabel: "2020", fiscalYearEndDate: new Date("2020-12-31"), taxableIncome: 0 },
      { fiscalYearLabel: "2019", fiscalYearEndDate: new Date("2019-12-31"), taxableIncome: 0 },
    ],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 3_000_000_000, assetValuationDelta: 0,
      corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
      prepaidExpenses: 0, preGiftRetainedEarnings: 0,
      bsTotalLiabilities: 1_000_000_000, corporateTaxPayable: 0,
      farmingSurtax: 0, localIncomeTax: 0, dividendPayable: 0,
      retirementProvision: 0, otherProvision: 0,
      reserveExcluded: 0, allowanceExcluded: 0, deferredTaxAdjustment: 0,
      evaluationDeltaRows: rows,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
  };
}

describe("AN-9 별지 4쪽 — 부채 행 평가액 칸은 엔진 도출값", () => {
  const input = makeInput("2022-12-20", [DEEMED_ROW]);

  it("화면 Page4ValuationDeltaTable: 평가액 680,583,197 · ② △319,416,803", () => {
    render(<Page4ValuationDeltaTable raw={input.netAssetValueRaw} evaluationDate={input.evaluationDate} />);
    const row = screen.getByText("회원입회금").closest("tr")!;
    expect(within(row).getByText("680,583,197")).toBeTruthy();
    expect(document.body.textContent).toContain("319,416,803");
  });

  it("PDF 제4쪽: 680,583,197 표시", () => {
    const text = collectText(UnlistedStockBesshiPdfDocument({ input }));
    expect(text).toContain("680,583,197");
    expect(text).toContain("319,416,803");
  });
});

const item = (input: UnlistedStockValuationInput): EstateItem =>
  ({
    id: "u", category: "unlisted_stock", name: "골프장", unlistedValuationMode: "formal",
    unlistedStockValuationV2: input,
  }) as unknown as EstateItem;

describe("AN-10 ⑫ round-trip — 신규 키 보존", () => {
  it("valuationMethod·payableSchedule·payablePrincipal이 parse 뒤에도 남는다", () => {
    const sched: EvaluationDeltaRow = {
      ...DEEMED_ROW,
      rowId: "l2",
      valuationMethod: "pv_schedule",
      payablePrincipal: undefined,
      payableSchedule: [{ repayDate: "2031-12-20", amount: 300_000_000 }],
    };
    const r = unlistedStockValuationV2Schema.safeParse(makeInput("2022-12-20", [DEEMED_ROW, sched]));
    expect(r.success).toBe(true);
    const rows = r.success ? r.data.netAssetValueRaw.evaluationDeltaRows! : [];
    expect(rows[0].valuationMethod).toBe("deemed_5y");
    expect(rows[0].payablePrincipal).toBe(1_000_000_000);
    expect(rows[1].payableSchedule).toEqual([{ repayDate: "2031-12-20", amount: 300_000_000 }]);
  });
});

describe("⑧↔⑫ 격자 — 같은 leaf·같은 판정", () => {
  const cases: { name: string; date: string; row: EvaluationDeltaRow; blocked: boolean; text?: RegExp }[] = [
    { name: "5년 간주 2022", date: "2022-12-20", row: DEEMED_ROW, blocked: false },
    { name: "시행일 당일 2010-02-18", date: "2010-02-18", row: DEEMED_ROW, blocked: false },
    { name: "시행 전 2010-02-17", date: "2010-02-17", row: DEEMED_ROW, blocked: true, text: /2010\.2\.17\. 이전/ },
    { name: "5년 간주 원본 0", date: "2022-12-20", row: { ...DEEMED_ROW, payablePrincipal: 0 }, blocked: true, text: /원본 가액/ },
    {
      name: "스케줄 0행",
      date: "2022-12-20",
      row: { ...DEEMED_ROW, valuationMethod: "pv_schedule", payableSchedule: [] },
      blocked: true,
      text: /상환금액을 1건/,
    },
    {
      name: "상환일 누락",
      date: "2022-12-20",
      row: { ...DEEMED_ROW, valuationMethod: "pv_schedule", payableSchedule: [{ repayDate: "", amount: 1 }] },
      blocked: true,
      text: /상환일과 상환금액/,
    },
    { name: "직접 입력(manual)", date: "2009-12-31", row: { ...DEEMED_ROW, valuationMethod: "manual" }, blocked: false },
  ];
  for (const c of cases) {
    it(`${c.name} → ${c.blocked ? "차단" : "통과"} (⑧·⑫ 같음)`, () => {
      const input = makeInput(c.date, [c.row]);
      const fe8 = validateUnlistedStockV2(item(input));
      const z12 = unlistedStockValuationV2Schema.safeParse(input);
      const z12Msgs = z12.success ? [] : z12.error.issues.map((i) => i.message);
      const z12Payable = z12Msgs.filter((m) => /현재가치|상환|원본 가액|2010\.2\.17/.test(m));
      if (c.blocked) {
        expect(fe8).toMatch(c.text!);
        expect(z12Payable.some((m) => c.text!.test(m))).toBe(true);
      } else {
        expect(fe8 ?? "").not.toMatch(/현재가치|상환|원본 가액|2010\.2\.17/);
        expect(z12Payable).toEqual([]);
      }
    });
  }
});
