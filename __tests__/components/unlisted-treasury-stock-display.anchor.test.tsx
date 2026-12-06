/**
 * 자기주식 보유 비상장주식 — 결과 카드 ⑥ 설명·별지 4호 부표3 제1쪽 표시 anchor
 *
 * 교재 사례(평가기준일 2020.1.20.): 순자산 1,800,000,000 · 발행 30,000주 · 자기주식 6,000주.
 *   ① 일시보유 71,739 · ② 소각 72,000(④ 75,000) · ③ 일시보유·손익 0 → 57,142(재계산 순자산 71,428의 80%)
 *
 * 금액은 treasury-stock.test.ts가 고정한다. 여기서는 «화면·별지의 숫자로 검산이 되는가»만 본다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { PerShareValuationResultCard } from "@/components/calc/inheritance/unlisted-stock-v2/PerShareValuationResultCard";
import { Page1CoverSection } from "@/components/calc/inheritance/unlisted-stock-v2/besshi/Page1CoverSection";
import {
  buildTreasuryFormNotes,
  resolveIssuedSharesDisplay,
} from "@/components/calc/inheritance/unlisted-stock-v2/besshi/besshi-treasury-notes";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { UnlistedStockBesshiPages } from "@/lib/pdf/UnlistedStockBesshiPdfDocument";
import { Page } from "@react-pdf/renderer";
import { isValidElement } from "react";
import type { ReactElement } from "react";
import type { ReactNode } from "react";

afterEach(cleanup);

type Opts = {
  purpose?: "temporary_holding" | "cancellation";
  perShareIncome?: number;
  reason?: UnlistedStockValuationInput["netAssetOnlyReason"];
  date?: string;
};

function input(o: Opts): UnlistedStockValuationInput {
  const effective = o.purpose === "cancellation" ? 24_000 : 30_000;
  const income = (o.perShareIncome ?? 7_000) * effective;
  const date = o.date ?? "2020-01-20";
  const year = Number(date.slice(0, 4));
  const fy = (n: number) => ({
    fiscalYearLabel: String(year - n),
    fiscalYearEndDate: new Date(`${year - n}-12-31`),
    taxableIncome: income,
  });
  return {
    corpName: "㈜하늘",
    businessStartDate: new Date("2010-01-01"),
    evaluationDate: new Date(date),
    faceValuePerShare: 10_000,
    totalShares: 30_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    netAssetOnlyReason: o.reason,
    fiscalYears: [fy(1), fy(2), fy(3)],
    capitalChanges: [],
    netAssetValueRaw: {
      bsTotalAssets: 2_000_000_000,
      assetValuationDelta: 0,
      corpTaxReservedAmount: 0,
      paidInCapitalIncrease: 0,
      otherEarnedRights: 0,
      prepaidExpenses: 0,
      preGiftRetainedEarnings: 0,
      bsTotalLiabilities: 200_000_000,
      corporateTaxPayable: 0,
      farmingSurtax: 0,
      localIncomeTax: 0,
      dividendPayable: 0,
      retirementProvision: 0,
      otherProvision: 0,
      reserveExcluded: 0,
      allowanceExcluded: 0,
      deferredTaxAdjustment: 0,
    },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "large",
    treasuryStock: o.purpose ? { shares: 6_000, purpose: o.purpose } : undefined,
  };
}

const TEMP = { purpose: "temporary_holding" } as const;

function cardText(o: Opts): string {
  const { container } = render(<PerShareValuationResultCard input={input(o)} />);
  return container.textContent ?? "";
}

describe("엔진 echo — ④에 넣은 자기주식 1주당 재평가액·순자산 단독 근거", () => {
  it("④ = (③ + 자기주식수 × 재평가액) ÷ 발행주식총수 (원 미만 버림)", () => {
    for (const [o, expected] of [
      [TEMP, 71_739],
      [{ ...TEMP, perShareIncome: 0 }, 26_086],
      [{ ...TEMP, reason: "liquidation" as const }, 75_000],
    ] as const) {
      const r = evaluateUnlistedStockV2(input(o));
      const v = r.treasuryStockApplied!.revaluationPerShare!;
      expect(v).toBe(expected);
      expect(Math.floor((r.netAssetTotal + 6_000 * v) / 30_000)).toBe(r.netAssetPerShare);
    }
  });

  it("일시보유 + §54④ 사유 → netAssetOnlyBasis를 채운다", () => {
    expect(evaluateUnlistedStockV2(input({ ...TEMP, reason: "liquidation" })).netAssetOnlyBasis).toBe("unconditional");
    expect(evaluateUnlistedStockV2(input({ ...TEMP, reason: "real_estate_80" })).netAssetOnlyBasis).toBe("pre_proviso");
    expect(
      evaluateUnlistedStockV2(input({ ...TEMP, reason: "real_estate_80", date: "2026-06-01", perShareIncome: 0 }))
        .netAssetOnlyBasis,
    ).toBe("proviso_triggered");
    expect(
      evaluateUnlistedStockV2(input({ ...TEMP, reason: "real_estate_80", date: "2026-06-01", perShareIncome: 20_000 }))
        .netAssetOnlyBasis,
    ).toBeUndefined();
  });
});

describe("결과 카드 ⑥ 설명", () => {
  it("일시보유 80% 재계산 — «㉠·㉡ 중 큰 금액»이 아니라 재계산 산식을 보인다", () => {
    const t = cardText({ ...TEMP, perShareIncome: 0 });
    expect(t).not.toContain("⑥-㉠과 ⑥-㉡ 중 큰 금액");
    expect(t).toContain("재계산한 순자산가치 71,428원의 80%");
  });

  it("일시보유 가중평균(재계산 없음) — 종전 설명 유지", () => {
    expect(cardText(TEMP)).toContain("⑥-㉠과 ⑥-㉡ 중 큰 금액 — 가중평균 우선");
  });

  it("일시보유 + 순자산 단독 사유 — §54④ 설명", () => {
    const t = cardText({ ...TEMP, reason: "liquidation" });
    expect(t).not.toContain("⑥-㉠과 ⑥-㉡ 중 큰 금액");
    expect(t).toContain("§54④ — 1주당 순자산가치(④)로 평가");
  });
});

describe("별지 4호 부표3 제1쪽", () => {
  it("소각·감자 — ① 24,000주, ③ ÷ ① = ④", () => {
    const i = input({ purpose: "cancellation" });
    const r = evaluateUnlistedStockV2(i);
    expect(resolveIssuedSharesDisplay(i, r)).toBe(24_000);
    expect(Math.floor(r.netAssetTotal / 24_000)).toBe(r.netAssetPerShare);
    render(<Page1CoverSection input={i} result={r} />);
    expect(screen.getByTestId("p1-①").textContent).toContain("24,000주");
    expect(screen.getByTestId("p1-treasury-notes").textContent).toContain(
      "① 발행주식총수 24,000주 = 발행주식총수 30,000주 − 소각·감자 목적 자기주식 6,000주",
    );
  });

  it("일시보유 — ① 30,000주 유지 + ④ 산식 각주", () => {
    const i = input(TEMP);
    const r = evaluateUnlistedStockV2(i);
    expect(resolveIssuedSharesDisplay(i, r)).toBe(30_000);
    expect(buildTreasuryFormNotes(i, r)).toEqual([
      "④ 74,347원 = (③ 1,800,000,000원 + 일시보유 자기주식 6,000주 × 1주당 재평가액 71,739원)을 ① 30,000주로 나눈 값 (원 미만 버림)",
    ]);
  });

  it("일시보유 80% 재계산 — ④·⑥ 각주 2줄", () => {
    const i = input({ ...TEMP, perShareIncome: 0 });
    const r = evaluateUnlistedStockV2(i);
    expect(buildTreasuryFormNotes(i, r)).toEqual([
      "④ 65,217원 = (③ 1,800,000,000원 + 일시보유 자기주식 6,000주 × 1주당 재평가액 26,086원)을 ① 30,000주로 나눈 값 (원 미만 버림)",
      "⑥ 57,142원 = 재계산한 순자산가치 71,428원의 80% — 재계산한 순자산가치는 ③ 1,800,000,000원을 (① 30,000주 − 자기주식 6,000주 × 80%)로 나눈 값, 원 미만 버림 (재재산-616)",
    ]);
  });

  it("자기주식 없음 — 각주 없음, ① 그대로", () => {
    const i = input({});
    const r = evaluateUnlistedStockV2(i);
    expect(buildTreasuryFormNotes(i, r)).toEqual([]);
    render(<Page1CoverSection input={i} result={r} />);
    expect(screen.queryByTestId("p1-treasury-notes")).toBeNull();
    expect(screen.getByTestId("p1-①").textContent).toContain("30,000주");
  });
});

/** PDF 트리 제1쪽 — 문자열과 행 value를 모은다 (함수 컴포넌트는 직접 실행해 펼친다) */
function pdfPage1Text(i: UnlistedStockValuationInput): string {
  let page = 0;
  let out = "";
  const walk = (node: ReactNode) => {
    if (node == null || typeof node === "boolean") return;
    if (typeof node === "string" || typeof node === "number") {
      if (page === 1) out += String(node);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (!isValidElement(node)) return;
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (el.type === Page) page++;
    if (typeof el.type === "function") {
      walk((el.type as (p: unknown) => ReactNode)(el.props));
      return;
    }
    walk(el.props.children);
  };
  walk(UnlistedStockBesshiPages({ input: i }));
  return out;
}

describe("PDF 별지 제1쪽 — 화면 별지와 같은 ①·각주", () => {
  it("소각·감자 — ① 24,000주 + 각주", () => {
    const t = pdfPage1Text(input({ purpose: "cancellation" }));
    expect(t).toContain("① 발행주식총수24,000주");
    expect(t).toContain("※ ① 발행주식총수 24,000주 = 발행주식총수 30,000주 − 소각·감자 목적 자기주식 6,000주");
  });

  it("일시보유 80% 재계산 — 각주 2줄이 화면과 같은 문구", () => {
    const i = input({ ...TEMP, perShareIncome: 0 });
    const t = pdfPage1Text(i);
    expect(t).toContain("① 발행주식총수30,000주");
    for (const note of buildTreasuryFormNotes(i, evaluateUnlistedStockV2(i))) expect(t).toContain(`※ ${note}`);
  });

  it("자기주식 없음 — 각주 없음", () => {
    expect(pdfPage1Text(input({}))).not.toContain("※ ④");
  });
});
