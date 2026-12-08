/**
 * RO2612 A1 — 결과 맨 위 금액(헤드라인) 축 단일화: 결과 PDF·이력 카드·이력 드로어가 결과 화면과 같은 값을 띄운다.
 * 정본: `lib/calc/result-headline-tax.ts`. 각 케이스는 실제 엔진 결과(저장 왕복 근사 JSON)로 잰다.
 *
 * pdf-core-02 / pdf-core-03 / pdf-transfer-01·02·06 / history-restore-01·02·03·04·05·07·08·09
 */
import { describe, it, expect } from "vitest";
import type { ReactElement } from "react";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { extractResultSummaryItems } from "@/components/history/HistoryDetailDrawer";
import { extractTotalTax } from "@/lib/calc/result-headline-tax";
import { historyHeadlineLabel } from "@/lib/calc/result-headline-tax";
import { extractStockValuationTotal } from "@/lib/calc/result-headline-tax";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { calculateStockTransferTaxAggregate } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { buildInheritanceSummaryRows } from "@/lib/pdf/inheritance-summary-rows";
import { EXAMPLE_INPUT } from "../tax-engine/inheritance/fixtures/comprehensive-case-pdf.fixture";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

type L = Record<string, unknown>;
function collect(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) collect(c, out); return out; }
  const el = node as ReactElement<{ children?: unknown }> & { type?: unknown };
  if (typeof el.type === "function") {
    try { collect((el.type as (p: unknown) => unknown)(el.props), out); } catch { /* 렌더 불가 노드 */ }
    return out;
  }
  collect((el.props ?? {}).children, out);
  return out;
}
/** IndexedDB 저장 왕복 근사 */
const rt = (o: unknown) => JSON.parse(JSON.stringify(o)) as L;
const pdf = (taxType: string, r: unknown, selectedSectionIds?: string[]) =>
  collect(ResultPdfDocument({ taxType, taxTypeLabel: "BADGE", createdAt: "2026-12-08", resultData: rt(r), inputData: {}, selectedSectionIds }));
/** 맨 위 카드 = 「세금 계산 결과서」 배지 뒤 첫 두 문자열(라벨·금액) */
const hero = (t: string[]) => { const i = t.indexOf("BADGE"); return t.slice(i + 1, i + 3); };
/** 맨 위 카드 보조 줄 — 라벨·금액 바로 뒤 n개 */
const heroSub = (t: string[], count: number) => { const i = t.indexOf("BADGE"); return t.slice(i + 3, i + 3 + count); };
const after = (t: string[], label: string) => { const i = t.indexOf(label); return i < 0 ? undefined : t[i + 1]; };
const won = (v: number) => v.toLocaleString();

const rates = makeMockRates();
const am = (o: L) => ({ applyUnderReportingPenalty: false, underReportingReason: "normal", underReductionMode: "auto_48_2", applyLatePaymentPenalty: false, ...o });
const land = (id: string, over: L) => ({ ...baseTransferInput({ isOneHousehold: false, householdHousingCount: 0, propertyType: "land", ...over }), propertyId: id, propertyLabel: id });

const giftNone = () => calcGiftTax({
  giftDate: "2025-02-01", donorRelation: "lineal_ascendant_adult", donor: "father",
  giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 500_000_000 }], priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: false },
  filingPenalty: { filingStatus: "none", statutoryDeadline: "2025-05-31" },
} as never);

describe("상속·증여 — 가산세가 있으면 결정세액 + 가산세 (pdf-core-02 · history-restore-02)", () => {
  it("증여 무신고: PDF 헤드라인·표, 이력 카드·드로어가 totalPayableWithPenalty", () => {
    const g = giftNone();
    expect(g.totalPayableWithPenalty, "전제: 가산세가 붙는다").toBeGreaterThan(g.finalTax);
    const t = pdf("gift", g);
    expect(hero(t)).toEqual(["총 납부세액 (결정세액 + 가산세)", won(g.totalPayableWithPenalty!)]);
    expect(t).toContain(`가산세 ${won(g.totalPayableWithPenalty! - g.finalTax)}`);
    // 증여 계산표에도 가산세·총 납부세액 행(tax-summary만 골라도)
    const ts = pdf("gift", g, ["tax-summary"]);
    expect(after(ts, "총 납부세액 (결정세액 + 가산세)")).toBeDefined();
    expect(ts.filter((x) => x === won(g.totalPayableWithPenalty!)).length).toBeGreaterThanOrEqual(2);
    expect(extractTotalTax(rt(g))).toBe(won(g.totalPayableWithPenalty!));
    const items = extractResultSummaryItems(rt(g), "gift");
    expect(items.find((i) => i.label === "결정세액")?.value).toBe(won(g.finalTax));
    expect(items.find((i) => i.label === "총 납부세액 (결정세액 + 가산세)")?.value).toBe(won(g.totalPayableWithPenalty!));
  });

  it("증여 기한 내(가산세 없음) 대조군: 결정세액 그대로", () => {
    const g0 = calcGiftTax({
      giftDate: "2025-02-01", donorRelation: "lineal_ascendant_adult", donor: "father",
      giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 500_000_000 }], priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: true },
    } as never);
    expect(g0.totalPayableWithPenalty).toBeUndefined();
    expect(hero(pdf("gift", g0))).toEqual(["총 납부세액", won(g0.finalTax)]);
    expect(extractTotalTax(rt(g0))).toBe(won(g0.finalTax));
  });

  it("상속 무신고: PDF 헤드라인 = 표 마지막 행 「총 납부세액 (결정세액 + 가산세)」 · 이력도 같은 값", () => {
    const h = calcInheritanceTax({ ...EXAMPLE_INPUT, filingPenalty: { filingStatus: "none", statutoryDeadline: "2023-09-30" } } as never);
    expect(h.totalPayableWithPenalty).toBeGreaterThan(h.finalTax);
    const t = pdf("inheritance", h);
    expect(hero(t)).toEqual(["총 납부세액 (결정세액 + 가산세)", won(h.totalPayableWithPenalty!)]);
    expect(t.filter((x) => x === "총 납부세액")).toEqual([]); // 결정세액 값으로 찍히던 두 번째 「총 납부세액」이 없다
    expect(extractTotalTax(rt(h))).toBe(won(h.totalPayableWithPenalty!));
  });
});

describe("취득세 — 감면 후 최종 납부세액 (history-restore-01·07)", () => {
  it("생애최초 감면: 이력 카드·드로어·요약이 totalTaxAfterReduction, 요약 라벨은 양도세 라벨이 아니다", () => {
    const a = calcAcquisitionTax({ propertyType: "housing", acquiredBy: "individual", houseCountAfter: 1, acquisitionCause: "purchase", reportedPrice: 250_000_000, balancePaymentDate: "2024-03-01", isFirstHome: true, areaSqm: 84 } as never);
    expect(a.reductionAmount, "전제: 감면 적용").toBeGreaterThan(0);
    expect(a.totalTaxAfterReduction).toBeLessThan(a.totalTax);
    expect(extractTotalTax(rt(a))).toBe(won(a.totalTaxAfterReduction));
    const items = extractResultSummaryItems(rt(a), "acquisition");
    expect(items.find((i) => i.label === "양도소득 과세표준")).toBeUndefined();
    expect(items.find((i) => i.label === "과세표준")?.value).toBe(won(a.taxBase));
    expect(items.find((i) => i.label === "취득세 본세")?.value).toBe(won(a.acquisitionTax));
    expect(items.find((i) => i.label === "최종 납부세액")?.value).toBe(won(a.totalTaxAfterReduction));
    expect(items.find((i) => i.label === "납부세액")).toBeUndefined();
  });
});

describe("양도 단건 수정신고·경정청구 — AmendmentResultCard 축 (pdf-transfer-01)", () => {
  const inp = baseTransferInput({ householdHousingCount: 2, isOneHousehold: false, transferPrice: 900_000_000, acquisitionPrice: 500_000_000 });

  it("수정신고: 맨 위 = 추가 납부세액, 경정 후 전체 세액은 참고 줄 · 이력 라벨도 같은 축", () => {
    const r = calculateTransferTax({ ...inp, amendment: am({ originalDeterminedTax: 80_000_000 }) } as never, rates);
    const d = r.amendmentDetail!;
    expect(d.totalPayable).not.toBe(r.totalTax);
    const t = pdf("transfer", r);
    expect(hero(t)).toEqual(["수정신고 추가 납부세액", won(d.totalPayable)]);
    expect(t).toContain(`당초 결정세액 ${won(80_000_000)}`);
    expect(t).toContain(`참고 · 수정 후 전체 세액 ${won(r.totalTax)}`);
    const stored = rt({ mode: "single", result: r });
    expect(extractTotalTax(stored)).toBe(won(d.totalPayable));
    expect(historyHeadlineLabel(stored)).toBe("수정신고 추가 납부세액");
  });

  it("경정청구: 맨 위 = 환급 청구세액", () => {
    const r = calculateTransferTax({ ...inp, amendment: am({ originalDeterminedTax: 160_000_000, correctionKind: "refund_claim", claimReasonType: "ordinary" }) } as never, rates);
    const d = r.amendmentDetail!;
    expect(d.refundTax).toBeGreaterThan(0);
    expect(hero(pdf("transfer", r))).toEqual(["환급 청구세액", won(d.refundTax!)]);
    const stored = rt({ mode: "single", result: r });
    expect(extractTotalTax(stored)).toBe(won(d.refundTax!));
    expect(historyHeadlineLabel(stored)).toBe("환급 청구세액");
  });

  it("정정 없는 단건 대조군: 총 납부세액 = totalTax · 이력 라벨 「납부세액」", () => {
    const r = calculateTransferTax(inp as never, rates);
    expect(hero(pdf("transfer", r))).toEqual(["총 납부세액", won(r.totalTax)]);
    expect(historyHeadlineLabel(rt({ mode: "single", result: r }))).toBe("납부세액");
  });
});

describe("양도 다건 — 경정청구·§111③ 기납부 정산·가산세 2종 (pdf-transfer-01·02·06 · history-restore-05)", () => {
  it("다건 경정청구: PDF 맨 위 = 환급 청구세액", () => {
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0,
      amendment: am({ originalDeterminedTax: 150_000_000, correctionKind: "refund_claim", claimReasonType: "ordinary" }),
      properties: [land("A", { transferPrice: 600_000_000, acquisitionPrice: 300_000_000, acquisitionDate: new Date("2014-01-01"), transferDate: new Date("2024-05-01") })],
    } as never, rates);
    const refund = agg.amendmentDetail!.refundTax!;
    expect(refund).toBeGreaterThan(0);
    expect(hero(pdf("transfer_multi", agg))).toEqual(["환급 청구세액", won(refund)]);
    expect(extractTotalTax(rt(agg))).toBe(won(refund));
  });

  it("예정신고 기납부: PDF 맨 위·표 마지막 「납부할 세액」 = 화면 식, 표에 기납부·차감 행 · 이력도 같은 값", () => {
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, priorPaidTax: 20_000_000, priorPaidLocalTax: 2_000_000,
      properties: [
        land("A", { transferPrice: 450_000_000, acquisitionPrice: 250_000_000, acquisitionDate: new Date("2014-01-01"), transferDate: new Date("2024-02-01") }),
        land("B", { transferPrice: 350_000_000, acquisitionPrice: 200_000_000, acquisitionDate: new Date("2014-01-01"), transferDate: new Date("2024-10-01") }),
      ],
    } as never, rates);
    // 화면 MultiTransferTaxSummaryCard 식을 손으로 재현(정본 함수를 쓰지 않고)
    const screen = agg.settlementTotalDue + (agg.ruralSurtax ?? 0) + (agg.ruralSurtaxDelayedPenalty ?? 0) + (agg.localIncomePenalty ?? 0);
    expect(screen).toBeLessThan(agg.totalTax);
    const t = pdf("transfer_multi", agg);
    expect(hero(t)).toEqual(["납부할 세액", won(screen)]);
    expect(after(t, "기납부세액")).toBe("- ");
    expect(after(t, "이번에 납부할 세액")).toBe(won(agg.settlementAdditionalPayable));
    expect(after(t, "이번에 납부할 지방소득세")).toBe(won(agg.settlementLocalPayable));
    expect(t.filter((x) => x === "납부할 세액").length).toBe(2); // 맨 위 + 표 마지막
    // 보조 줄 — 정산 전 「결정세액·지방소득세」가 아니라 헤드라인이 어떻게 나왔는지(세액 합계 − 기납부)
    expect(heroSub(t, 2)).toEqual([
      `세액 합계 (기납부 차감 전) ${won(agg.totalTax)}`,
      `기납부세액 (국세·지방소득세) 차감 ${won(22_000_000)}`,
    ]);
    expect(agg.totalTax - 22_000_000).toBe(screen);
    expect(t).not.toContain(`지방소득세 ${won(agg.localIncomeTax)}`);
    expect(extractTotalTax(rt(agg))).toBe(won(screen));
    const items = extractResultSummaryItems(rt(agg), "transfer");
    expect(items.find((i) => i.label === "납부할 세액")?.value).toBe(won(screen));
    expect(items.find((i) => i.label === "납부세액")).toBeUndefined();
  });

  it("기납부 없음 대조군: 납부할 세액 = totalTax(정산 항등)", () => {
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0,
      properties: [land("A", { transferPrice: 450_000_000, acquisitionPrice: 250_000_000, acquisitionDate: new Date("2014-01-01"), transferDate: new Date("2024-02-01") })],
    } as never, rates);
    const t = pdf("transfer_multi", agg);
    expect(hero(t)).toEqual(["납부할 세액", won(agg.totalTax)]);
    expect(t).not.toContain("기납부세액");
  });

  it("지방소득세 가산세: 합산 표에 행이 있어 맨 위 금액과 맞는다", () => {
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: [{
      ...land("A", { transferPrice: 500_000_000, acquisitionPrice: 300_000_000, acquisitionDate: new Date("2018-06-01"), transferDate: new Date("2024-06-01") }),
      filingPenaltyDetails: { determinedTax: 100_000_000, reductionAmount: 0, priorPaidTax: 0, originalFiledTax: 0, excessRefundAmount: 0, interestSurcharge: 0, filingType: "none", penaltyReason: "normal" },
    }] } as never, rates);
    expect(agg.localIncomePenalty, "전제: 지방소득세 가산세").toBeGreaterThan(0);
    const t = pdf("transfer_multi", agg, ["form-table"]);
    expect(after(t, "지방소득세 가산세 (지방세기본법 §53~§55)")).toBe(won(agg.localIncomePenalty!));
    expect(hero(t)).toEqual(["납부할 세액", won(agg.totalTax)]);
  });
});

describe("종부세 — 종합 납부 합계와 재산세(참고) 보조 줄 (pdf-core-03)", () => {
  it("개인 2주택: 헤드라인 라벨 「종합 납부 합계」, 재산세(참고 · 별도 고지) 금액이 PDF에 있다", () => {
    const r = calculateComprehensiveTax({ assessmentYear: 2024, isOneHouseOwner: false, properties: [
      { propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none" },
      { propertyId: "p2", assessedValue: 800_000_000, exclusionType: "none" },
    ] } as never);
    expect(r.totalPropertyTax, "전제: 재산세 합산").toBeGreaterThan(0);
    const t = pdf("comprehensive_property", r);
    expect(hero(t)).toEqual(["종합 납부 합계", won(r.grandTotal)]);
    expect(t).toContain(`재산세 (참고 · 별도 고지) ${won(r.totalPropertyTax)}`);
    expect(t).toContain(`주택분 총납부세액 ${won(r.totalHousingTax)}`);
  });
});

describe("이력 드로어 — 카드와 같은 정본 (history-restore-03·08·09)", () => {
  it("겸용주택: 드로어가 쓰는 extractTotalTax도 값이 나온다(사본 제거)", () => {
    expect(extractTotalTax({ mode: "mixed-use", result: { total: { totalPayable: 241_893_287 } } })).toBe(won(241_893_287));
  });

  it("양도 단건 요약에 장기보유특별공제 행(longTermHoldingDeduction)", () => {
    const r = calculateTransferTax(baseTransferInput({ householdHousingCount: 2, isOneHousehold: false, transferPrice: 900_000_000, acquisitionPrice: 500_000_000 }) as never, rates);
    expect(r.longTermHoldingDeduction, "전제: 장특공 있음").toBeGreaterThan(0);
    const items = extractResultSummaryItems(rt({ mode: "single", result: r }), "transfer");
    expect(items.find((i) => i.label === "장기보유특별공제")?.value).toBe(won(r.longTermHoldingDeduction));
  });

  it("주식 평가: 평가액 leaf가 카드·드로어 공용", () => {
    expect(extractStockValuationTotal({ totalValuationAmount: 123_456_789 })).toBe(won(123_456_789));
  });
});

describe("종부세 보조 줄 — 주택분은 주택분 과세 대상일 때만 (pdf-core-03 후속)", () => {
  it("토지만(주택분 과세 대상 아님): 「주택분 총납부세액」 줄이 없다", () => {
    const r = calculateComprehensiveTax({ assessmentYear: 2024, isOneHouseOwner: false, properties: [],
      landAggregate: { landList: [{ id: "l1", officialLandPrice: 3_000_000_000, propertyTaxBase: 0, propertyTaxAmount: 0 }] },
    } as never);
    expect(r.isSubjectToHousingTax).toBe(false);
    const t = pdf("comprehensive_property", r);
    expect(t.some((x) => x.startsWith("주택분 총납부세액 "))).toBe(false); // 보조 줄(「라벨 금액」 한 문자열)
  });

  it("토지만(별도합산 과세): 재산세(참고) 보조 줄에 토지분 재산세(②ⓐ)가 들어간다 (X-comp-total)", () => {
    const r = calculateComprehensiveTax({ assessmentYear: 2022, isOneHouseOwner: false, properties: [],
      landSeparate: [{ landId: "x", publicPrice: 51_000_000_000, propertyTaxBase: 35_700_000_000, propertyTaxAmount: 140_400_000 }],
    } as never);
    expect(r.separateLandTax!.isSubjectToTax, "전제: 별도합산 과세").toBe(true);
    const t = pdf("comprehensive_property", r);
    expect(t).toContain(`재산세 (참고 · 별도 고지) ${won(140_400_000)}`);
    expect(hero(t)).toEqual(["종합 납부 합계", won(r.separateLandTax!.totalTax + 140_400_000)]);
  });
});

describe("양도 일괄(bundled) 수정신고·경정청구 — 어댑터 경유 PDF도 같은 축 (pdf-transfer-01 일괄)", () => {
  const props = [land("A", { transferPrice: 600_000_000, acquisitionPrice: 300_000_000, acquisitionDate: new Date("2014-01-01"), transferDate: new Date("2024-05-01") })];

  it("일괄 경정청구: aggregateToFilingResult → PDF 맨 위 = 환급 청구세액", () => {
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: props,
      amendment: am({ originalDeterminedTax: 150_000_000, correctionKind: "refund_claim", claimReasonType: "ordinary" }),
    } as never, rates);
    const refund = agg.amendmentDetail!.refundTax!;
    expect(refund).toBeGreaterThan(0);
    expect(hero(pdf("transfer", aggregateToFilingResult(agg)))).toEqual(["환급 청구세액", won(refund)]);
  });

  it("일괄 수정신고: PDF 맨 위 = 수정신고 추가 납부세액 · 참고 줄은 전체 세액", () => {
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: props,
      amendment: am({ originalDeterminedTax: 10_000_000 }),
    } as never, rates);
    const d = agg.amendmentDetail!;
    expect(d.totalPayable).not.toBe(agg.totalTax);
    const t = pdf("transfer", aggregateToFilingResult(agg));
    expect(hero(t)).toEqual(["수정신고 추가 납부세액", won(d.totalPayable)]);
    expect(t).toContain(`참고 · 수정 후 전체 세액 ${won(agg.totalTax)}`);
  });

  it("부담부증여 결과면 참고 줄을 「(양도세분)」으로 한정한다 — 화면 AmendmentResultCard totalScopeNote와 같은 문구", () => {
    const agg = calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: props,
      amendment: am({ originalDeterminedTax: 10_000_000 }),
    } as never, rates);
    const withBg = { ...aggregateToFilingResult(agg), transferBurdenedGiftBreakdown: { cards: [] } };
    expect(pdf("transfer", withBg)).toContain(`참고 · 수정 후 전체 세액 (양도세분) ${won(agg.totalTax)}`);
  });
});

describe("상속 §74 징수유예 + 과소신고 — PDF·이력 헤드라인 = 별지9호 ㊶ (pdf-core-02 부수 시나리오)", () => {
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

  it("징수유예 + 과소신고가산세: PDF 맨 위 = ㊶ = 과세 요약 마지막 행 · 이력 카드·드로어도 같은 값", () => {
    const h = calcInheritanceTax(input({ filingPenalty: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 0 } } as Partial<InheritanceTaxInput>));
    const deferred = h.culturalHeritageDeferredTax ?? 0;
    expect(deferred, "전제: 징수유예").toBeGreaterThan(0);
    expect(h.underreportPenalty ?? 0, "전제: 과소신고가산세").toBeGreaterThan(0);
    const b41 = buildFilingForm9Data(h, [GAP], DEATH).values?.["㊶"] as number;
    expect(b41).not.toBe(h.totalPayableWithPenalty); // 종전 헤드라인(결정세액 + 가산세)과 다른 값이어야 시나리오가 성립
    const summaryTotal = buildInheritanceSummaryRows(h).filter((x) => x.label.startsWith("총 납부세액")).at(-1);
    expect(summaryTotal?.amount).toBe(b41);
    const t = pdf("inheritance", h);
    expect(hero(t)).toEqual([summaryTotal!.label, won(b41)]);
    expect(heroSub(t, 3)).toEqual([
      `결정세액 ${won(h.finalTax)}`,
      `징수유예 차감 ${won(Math.min(deferred, h.finalTax))}`,
      `가산세 ${won((h.underreportPenalty ?? 0) + (h.latePaymentPenalty ?? 0))}`,
    ]);
    expect(extractTotalTax(rt(h))).toBe(won(b41));
    const items2 = extractResultSummaryItems(rt(h), "inheritance");
    expect(items2.find((i) => i.label === summaryTotal!.label)?.value).toBe(won(b41));
  });

  it("징수유예만(가산세 없음): 맨 위 = 결정세액 − 징수유예(㊶)", () => {
    const h = calcInheritanceTax(input({}));
    expect(h.culturalHeritageDeferredTax ?? 0).toBeGreaterThan(0);
    expect(h.totalPayableWithPenalty).toBeUndefined();
    const b41 = buildFilingForm9Data(h, [GAP], DEATH).values?.["㊶"] as number;
    expect(b41).toBeLessThan(h.finalTax);
    expect(hero(pdf("inheritance", h))[1]).toBe(won(b41));
    expect(extractTotalTax(rt(h))).toBe(won(b41));
  });
});

describe("주식 이력 「납부세액」 = 결과 화면 총 납부세액(지방소득세 포함) (history-restore-04 · 사용자 결정)", () => {
  const base = (o: Partial<StockTransferInput> = {}): StockTransferInput => ({
    marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0, selfMarketCap: 0, isLargestShareholderGroup: false,
    combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: new Date("2023-12-31"), isQualifyingBlockShareholder: false,
    isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
    isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: new Date("2021-01-01"),
    transferDate: new Date("2024-06-01"), shareCount: 100, totalIssuedShares: 1_000_000, acquisitionCause: "purchase",
    transferPriceMode: "actual", perShareTransferPrice: 500_000, acquisitionMode: "actual", perShareAcquisitionPrice: 100_000,
    acquiredBeforeListing: false, tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", actualExpenses: 0,
    filingType: "preliminary", filingDate: new Date("2024-08-31"), isElectronicFiling: false, filingViolation: "none",
    isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0, ...o,
  } as StockTransferInput);

  it("단건: finalTax + localIncomeTax (화면 「총 납부세액 (양도세 + 지방세)」)", () => {
    const r = calculateStockTransferTax(base());
    expect(r.localIncomeTax, "전제: 지방소득세 있음").toBeGreaterThan(0);
    expect(extractTotalTax(rt(r))).toBe(won(r.finalTax + r.localIncomeTax));
  });

  it("단건 무신고(가산세는 finalTax에 포함): 화면 총액과 같다", () => {
    const r = calculateStockTransferTax(base({ filingViolation: "non_report" }));
    expect(r.underReportPenalty ?? 0, "전제: 가산세").toBeGreaterThan(0);
    expect(extractTotalTax(rt(r))).toBe(won(r.finalTax + r.localIncomeTax));
  });

  it("다종목: totalFinalTax + totalLocalIncomeTax (화면 「합계」) · 실제 모양은 settlement 중첩", () => {
    const agg = calculateStockTransferTaxAggregate([base({ transferDate: new Date("2024-02-01") }), base({ transferDate: new Date("2024-09-01"), filingDate: new Date("2024-11-30") })], "aggregate");
    expect(agg.totalLocalIncomeTax).toBeGreaterThan(0);
    const stored = rt(agg);
    expect(stored.settlementTotalDue, "실제 모양: 최상위 settlementTotalDue 없음").toBeUndefined();
    expect(extractTotalTax(stored)).toBe(won(agg.totalFinalTax + agg.totalLocalIncomeTax));
  });
});
