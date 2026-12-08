/**
 * @vitest-environment jsdom
 *
 * RO2612 A1 남은 위험 — 결과 **화면** 카드의 맨 위(총) 금액이 정본 `resolveHeadlineTax`(lib/calc/result-headline-tax.ts)와
 * 같은 라벨·값인가. 결과 PDF·이력 카드·이력 드로어는 정본을 쓰는데, 화면 카드는 같은 식을 인라인으로 다시 짜고 있었다
 * (상속 과세 요약 「총 납부세액 (…)」 라벨 조립 · 양도 정정 카드 히어로 라벨·값 분기).
 *
 * 실측 결과 값·라벨이 모두 같았다(결함 아님) → 화면 카드도 정본을 쓰도록 교체만 했다. 이 anchor는 그 동치를 고정한다
 * — 한쪽만 바뀌면 화면과 PDF·이력이 다시 갈린다.
 *
 * 취득세 화면은 엔진 필드(`totalTaxAfterReduction`)를 그대로 읽어 인라인 재계산이 없다(정본도 같은 필드) — 대상 아님.
 * 증여 화면은 C2(PR #4114) 머지 대기로 제외.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { resolveHeadlineTax } from "@/lib/calc/result-headline-tax";
import { InheritanceTaxSummaryCard } from "@/components/calc/results/inheritance/InheritanceTaxSummaryCard";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { inheritanceForm9TotalPayable } from "@/lib/calc/filing-form-9-data";
import { AmendmentResultCard } from "@/components/calc/results/transfer/AmendmentResultCard";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { ShareholderInfo } from "@/lib/tax-engine/types/inheritance-gift.types";
import { EXAMPLE_INPUT } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

afterEach(cleanup);

const won = (v: number) => v.toLocaleString();

/** 과세 요약 카드의 「총 납부세액 …」 행 [라벨, 금액] */
function summaryTotalRow(container: HTMLElement): [string, string] | undefined {
  const label = Array.from(container.querySelectorAll("span")).find((s) => s.textContent?.startsWith("총 납부세액"));
  return label ? [label.textContent!, label.nextElementSibling?.textContent ?? ""] : undefined;
}

describe("상속 과세 요약 「총 납부세액」 = 정본 헤드라인", () => {
  const DEATH = "2026-06-01";
  const GAP = { id: "gap", relation: "child", name: "갑", birthDate: "1970-01-01", isHeir: true } as Heir;
  const items = [
    { id: "e1", category: "real_estate_land", name: "토지", marketValue: 3_000_000_000, heirAllocations: [{ heirId: "gap", amount: 3_000_000_000 }] },
    { id: "e2", category: "other", name: "국가지정문화유산", marketValue: 1_000_000_000, culturalHeritageType: "designated", heirAllocations: [{ heirId: "gap", amount: 1_000_000_000 }] },
  ] as EstateItem[];
  const input = (over: Partial<InheritanceTaxInput>) => ({
    decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs: [GAP], deductionInput: { heirs: [GAP], deathDate: DEATH }, creditInput: { isFiledOnTime: true }, ...over,
  }) as InheritanceTaxInput;

  it.each([
    ["무신고(종합사례)", () => calcInheritanceTax({ ...EXAMPLE_INPUT, filingPenalty: { filingStatus: "none", statutoryDeadline: "2023-09-30" } } as never)],
    ["징수유예 + 과소신고", () => calcInheritanceTax(input({ filingPenalty: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 0 } } as Partial<InheritanceTaxInput>))],
  ])("%s: 라벨·금액이 정본과 같다", (_name, make) => {
    const h = make();
    const head = resolveHeadlineTax("inheritance", h as never);
    expect(head?.kind).toBe("amount");
    if (head?.kind !== "amount") return;
    const { container } = render(<InheritanceTaxSummaryCard result={h} />);
    expect(summaryTotalRow(container)).toEqual([head.label, won(head.amount)]);
  });

  it("징수유예만(면제분·가산세 없음): 총 납부세액 행을 따로 그리지 않는다 — 바로 위 「납부할세액」이 ㊶", () => {
    const h = calcInheritanceTax(input({}));
    expect(h.culturalHeritageDeferredTax ?? 0, "전제: 징수유예").toBeGreaterThan(0);
    const { container } = render(<InheritanceTaxSummaryCard result={h} />);
    expect(summaryTotalRow(container)).toBeUndefined();
    const payable = Array.from(container.querySelectorAll("span")).find((s) => s.textContent === "납부할세액 (징수유예 차감)");
    expect(payable?.nextElementSibling?.textContent).toBe(won(inheritanceForm9TotalPayable(h)));
    expect(buildInheritanceSummaryRows(h).some((x) => x.label.startsWith("총 납부세액"))).toBe(false);
  });

  // 면제분 납부세액(㊱)만 있고 가산세가 없으면 ㊶ = 결정세액 + ㊱ ≠ 결정세액이다. 종전 카드·PDF 계산 내역은 가산세가 있을 때만
  // 총 납부세액 행을 그려, 요약이 결정세액(여기서는 0)에서 끝나고 PDF 맨 위·이력 금액(㊶)과 달랐다.
  it("면제분 납부세액(㊱)만(가산세 없음): 카드·PDF 계산 내역에 정본 라벨·㊶ 금액 행이 있다", () => {
    const SH: ShareholderInfo[] = [
      { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.4 },
      { id: "eul", relation: "lineal_descendant_of_heir", name: "을", shareRatio: 0.3 },
    ];
    const CORP = { id: "daehan", relation: "corporate", name: "법인daehan", isHeir: false, isForProfit: true, shareholders: SH } as Heir;
    const heirs = [GAP, CORP];
    const h = calcInheritanceTax(input({
      estateItems: [{ id: "c1", category: "real_estate_land", name: "토지", marketValue: 500_000_000, heirAllocations: [{ heirId: "daehan", amount: 500_000_000 }] }] as EstateItem[],
      heirs,
      deductionInput: { heirs, deathDate: DEATH, legateeAmountNonHeir: 500_000_000 },
    }));
    expect(h.finalTax, "전제: 결정세액 0(영리법인 면제)").toBe(0);
    expect((h.underreportPenalty ?? 0) + (h.latePaymentPenalty ?? 0), "전제: 가산세 없음").toBe(0);
    const total = inheritanceForm9TotalPayable(h);
    expect(total, "전제: ㊶ = ㊱ 15,600,000 + 11,700,000").toBe(27_300_000);
    const head = resolveHeadlineTax("inheritance", h as never);
    expect(head).toMatchObject({ kind: "amount", amount: total, label: "총 납부세액 (결정세액 + 면제분 납부세액 · 별지9호 ㊶)" });
    if (head?.kind !== "amount") return;
    const { container } = render(<InheritanceTaxSummaryCard result={h} />);
    expect(summaryTotalRow(container)).toEqual([head.label, won(total)]);
    const pdfTotal = buildInheritanceSummaryRows(h).filter((x) => x.label.startsWith("총 납부세액"));
    expect(pdfTotal.map((x) => [x.label, x.amount])).toEqual([[head.label, total]]);
  });
});

describe("양도 정정 카드 히어로 = 정본 헤드라인", () => {
  const rates = makeMockRates();
  const am = (o: Record<string, unknown>) => ({ applyUnderReportingPenalty: false, underReportingReason: "normal", underReductionMode: "auto_48_2", applyLatePaymentPenalty: false, ...o });
  const inp = baseTransferInput({ householdHousingCount: 2, isOneHousehold: false, transferPrice: 900_000_000, acquisitionPrice: 500_000_000 });

  it.each([
    ["수정신고", { originalDeterminedTax: 80_000_000 }],
    ["경정청구", { originalDeterminedTax: 160_000_000, correctionKind: "refund_claim", claimReasonType: "ordinary" }],
  ])("%s: 히어로 라벨·금액이 정본과 같다", (_name, a) => {
    const r = calculateTransferTax({ ...inp, amendment: am(a) } as never, rates);
    const head = resolveHeadlineTax("transfer", r as never);
    expect(head?.kind === "amount" && head.amendment).toBeTruthy();
    if (head?.kind !== "amount") return;
    const { getByTestId } = render(<AmendmentResultCard detail={r.amendmentDetail!} fullTotalTax={r.totalTax} />);
    const card = getByTestId("amendment-result");
    const [labelEl, valueEl] = [card.children[0], card.children[1]];
    expect([labelEl.textContent, valueEl.textContent]).toEqual([head.label, won(head.amount)]);
  });
});
