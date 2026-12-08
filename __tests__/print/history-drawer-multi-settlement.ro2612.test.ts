/**
 * RO2612 A1 minor — 이력 드로어 요약의 다건(연간 합산) §111③ 예정신고 기납부세액 정산 행.
 *
 * 종전 드로어 게이트는 `settlementTotalDue`가 number면(= 다건이면 **항상**) 「세액 합계 (기납부 차감 전)」을 띄웠다.
 *  - 기납부세액이 없는 이력에도 「기납부 차감 전」이 붙어 차감이 있었던 것처럼 보였고,
 *  - 기납부세액이 있는 이력에는 정작 기납부 차감·환급 행이 없어 두 금액이 맞지 않았다.
 * 결과 PDF 헤드라인 보조 줄은 「기납부세액이 있을 때만 · 세액 합계 → 기납부 차감 → 환급」으로 그린다.
 * 정본 `multiTransferSettlementBreakdown`(lib/calc/result-headline-tax.ts) 한 곳을 PDF·드로어가 함께 쓴다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { extractResultSummaryItems } from "@/components/history/HistoryDetailDrawer";
import { extractTotalTax } from "@/lib/calc/result-headline-tax";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

type L = Record<string, unknown>;
const rt = (o: unknown) => JSON.parse(JSON.stringify(o)) as L;
const won = (v: number) => v.toLocaleString();
const rates = makeMockRates();
const land = (id: string, over: L) => ({ ...baseTransferInput({ isOneHousehold: false, householdHousingCount: 0, propertyType: "land", ...over }), propertyId: id, propertyLabel: id });
const props = [
  land("A", { transferPrice: 450_000_000, acquisitionPrice: 250_000_000, acquisitionDate: new Date("2014-01-01"), transferDate: new Date("2024-02-01") }),
  land("B", { transferPrice: 350_000_000, acquisitionPrice: 200_000_000, acquisitionDate: new Date("2014-01-01"), transferDate: new Date("2024-10-01") }),
];
const agg = (o: L = {}) => calculateTransferTaxAggregate({ taxYear: 2024, annualBasicDeductionUsed: 0, properties: props, ...o } as never, rates);
const val = (items: { label: string; value: string }[], label: string) => items.find((i) => i.label === label)?.value;

describe("이력 드로어 — 다건 §111③ 정산 행 게이트 (RO2612 A1 minor)", () => {
  it("기납부 없음: 「기납부 차감 전」 행이 없고 납부세액 = 세액 합계 = 헤드라인", () => {
    const a = agg();
    expect(a.priorPaidTax + a.priorPaidLocalTax, "전제: 기납부 없음").toBe(0);
    const items = extractResultSummaryItems(rt(a), "transfer");
    expect(val(items, "세액 합계 (기납부 차감 전)")).toBeUndefined();
    expect(val(items, "납부세액")).toBe(won(a.totalTax));
    expect(val(items, "납부세액")).toBe(extractTotalTax(rt(a)));
  });

  it("기납부 있음: 세액 합계 − 기납부 차감 = 납부할 세액 (드로어 행만으로 맞는다)", () => {
    const a = agg({ priorPaidTax: 20_000_000, priorPaidLocalTax: 2_000_000 });
    const items = extractResultSummaryItems(rt(a), "transfer");
    expect(val(items, "세액 합계 (기납부 차감 전)")).toBe(won(a.totalTax));
    expect(val(items, "기납부세액 (국세·지방소득세) 차감")).toBe(won(22_000_000));
    expect(val(items, "환급세액 (별도 환급)")).toBeUndefined();
    expect(val(items, "납부할 세액")).toBe(won(a.totalTax - 22_000_000));
    expect(val(items, "납부할 세액")).toBe(extractTotalTax(rt(a)));
  });

  it("기납부가 세액을 넘음(환급): 세액 합계 − 기납부 차감 + 환급 = 납부할 세액", () => {
    const a = agg({ priorPaidTax: 900_000_000, priorPaidLocalTax: 90_000_000 });
    const refund = a.settlementRefund + a.settlementLocalRefund;
    expect(refund, "전제: 환급 발생").toBeGreaterThan(0);
    const items = extractResultSummaryItems(rt(a), "transfer");
    expect(val(items, "기납부세액 (국세·지방소득세) 차감")).toBe(won(990_000_000));
    expect(val(items, "환급세액 (별도 환급)")).toBe(won(refund));
    expect(val(items, "납부할 세액")).toBe(won(a.totalTax - 990_000_000 + refund));
    expect(val(items, "납부할 세액")).toBe(extractTotalTax(rt(a)));
  });
});
