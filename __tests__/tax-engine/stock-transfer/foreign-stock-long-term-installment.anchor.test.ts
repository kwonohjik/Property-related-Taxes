/**
 * 국외주식 분할 수령 — 장기할부조건 판정 후 영 §178의5② / ① (사용자 결정 Q-3, 2026-11-28 · 계획서 §3.7)
 *
 * 법문(KoreanLaw MCP 2026-11-29 실독 — 시행령 MST 290841 · 시행규칙 MST 286379):
 *   영 §178의5② «제162조제1항제3호의 규정에 의한 장기할부조건의 경우에는 동호의 규정에 의한 양도일 및 취득일을
 *               양도가액 또는 취득가액을 수령하거나 지출한 날로 본다»
 *   소칙 §78③ 1호 «계약금을 제외한 해당 자산의 양도대금을 2회이상으로 분할하여 수입할 것»
 *             2호 «… 빠른 날의 다음날부터 최종 할부금의 지급기일까지의 기간이 1년 이상인 것»
 *
 * A-3-1 요건 충족(3회 · 최종 지급 양도일 + 1년 3개월) → 150,000 × 양도일 1,350 = 202,500,000 · 산출 20,800,000
 *       (종전 수령일별 195,000,000 · 19,300,000 — 인용 조문과 결과가 반대였다)
 * A-3-2 비충족(최종 지급 양도일 + 11개월) → 수령일별 195,000,000 유지
 * A-3-3 경계: 다음날부터 정확히 1년(만료일 당일) 충족 · 하루 전 불충족 · 계약금+잔금 2회(제외 후 1회 → 불충족) ·
 *       3회 중 1회 계약금(제외 후 2회 → 충족) · 계약금 날짜는 «최종 할부금»이 아니다 · 2/28 양도 만료일(민법 §160)
 * A-3-4 장기할부인데 양도일 환율이 없으면 «환율 미입력 불가» · 외화 합계는 정확 십진 합
 */
import { describe, it, expect } from "vitest";
import { calculateForeignStockTax } from "@/lib/tax-engine/stock-transfer/foreign-stock";
import { judgeLongTermInstallment } from "@/lib/tax-engine/stock-transfer/foreign-stock-installment";
import { sumForeignExactOrNull } from "@/lib/tax-engine/fx-krw";
import type { ForeignStockInput, InstallmentReceipt } from "@/lib/tax-engine/stock-transfer/types/foreign-stock.types";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const BASE: ForeignStockInput = {
  marketType: "foreign_stock",
  yearsResidentInKorea: 7,
  isListedForeignCorp: true,
  stockName: "Example Corp",
  countryCode: "US",
  shareCount: 1_000,
  transferDate: d("2025-09-30"),
  transferPriceMode: "per_share",
  transferCurrencyCode: "USD",
  transferExchangeRate: 1_350,
  transferReceiptMode: "installments",
  acquisitionDate: d("2022-03-15"),
  acquisitionMode: "actual",
  perShareAcquisitionPriceForeign: 80,
  acquisitionCurrencyCode: "USD",
  acquisitionExchangeRate: 1_200, // 96,000,000
  capitalExpenditureForeign: 0,
  transferCostForeign: 0,
  hasForeignTax: false,
  foreignTaxMethod: "credit",
  isElectronicFiling: false,
};

const rows = (...r: [string, number, number?, boolean?][]): InstallmentReceipt[] =>
  r.map(([date, amountForeign, exchangeRate, isDownPayment]) => ({
    receiptDate: d(date),
    amountForeign,
    exchangeRate,
    isDownPayment,
  }));

const run = (receipts: InstallmentReceipt[], o: Partial<ForeignStockInput> = {}) =>
  calculateForeignStockTax({ ...BASE, transferInstallmentReceipts: receipts, ...o });

describe("A-3-1 장기할부조건 충족 → 양도일 환율 1회 (영 §178의5②)", () => {
  const r = run(rows(["2025-09-30", 50_000, 1_350], ["2026-06-30", 50_000, 1_300], ["2026-12-30", 50_000, 1_250]));
  it("양도가액 = 150,000 × 1,350 = 202,500,000", () => {
    expect(r.transferPriceKrw).toBe(202_500_000);
  });
  it("과세표준 104,000,000 · 산출세액 20,800,000 · 지방소득세 2,080,000", () => {
    expect(r.taxBase).toBe(104_000_000);
    expect(r.incomeTax).toBe(20_800_000);
    expect(r.localIncomeTax).toBe(2_080_000);
  });
  it("판정 echo — 3회 · 최종 지급기일 2026-12-30 · 1년 만료일 2026-09-30 · 합계·적용 환율", () => {
    const t = r.transferReceiptDetail!;
    expect(t.longTermInstallment).toMatchObject({ isLongTerm: true, installmentCount: 3, countMet: true, periodMet: true });
    expect(t.longTermInstallment?.finalDueDate?.toISOString().slice(0, 10)).toBe("2026-12-30");
    expect(t.longTermInstallment?.oneYearPeriodEnd.toISOString().slice(0, 10)).toBe("2026-09-30");
    expect(t.totalForeign).toBe(150_000);
    expect(t.appliedExchangeRate).toBe(1_350);
    expect(t.receipts.every((x) => x.amountKrw === undefined)).toBe(true);
  });
  it("행별 환율이 없어도 계산된다 (장기할부면 쓰지 않는다)", () => {
    const r2 = run(rows(["2025-09-30", 50_000], ["2026-06-30", 50_000], ["2026-12-30", 50_000]));
    expect(r2.transferPriceKrw).toBe(202_500_000);
  });
});

describe("A-3-2 비충족(최종 지급 + 11개월) → 수령일별 (영 §178의5①)", () => {
  const r = run(rows(["2025-09-30", 50_000, 1_350], ["2026-03-30", 50_000, 1_300], ["2026-08-30", 50_000, 1_250]));
  it("양도가액 = 67,500,000 + 65,000,000 + 62,500,000 = 195,000,000 · 산출 19,300,000", () => {
    expect(r.transferPriceKrw).toBe(195_000_000);
    expect(r.incomeTax).toBe(19_300_000);
  });
  it("판정 echo — 기간 미충족", () => {
    expect(r.transferReceiptDetail?.longTermInstallment).toMatchObject({ isLongTerm: false, countMet: true, periodMet: false });
    expect(r.transferReceiptDetail?.receipts.map((x) => x.amountKrw)).toEqual([67_500_000, 65_000_000, 62_500_000]);
  });
});

describe("A-3-3 경계 (judgeLongTermInstallment)", () => {
  const j = (transfer: string, rs: [string, boolean?][]) =>
    judgeLongTermInstallment({ transferDate: d(transfer), receipts: rs.map(([x, dp]) => ({ receiptDate: d(x), isDownPayment: dp })) });

  it("다음날부터 정확히 1년 — 최종 지급기일 = 만료일(2026-09-30) → 충족", () => {
    expect(j("2025-09-30", [["2026-01-15"], ["2026-09-30"]]).isLongTerm).toBe(true);
  });
  it("하루 전(2026-09-29) → 불충족", () => {
    expect(j("2025-09-30", [["2026-01-15"], ["2026-09-29"]]).isLongTerm).toBe(false);
  });
  it("계약금 + 잔금 2회 → 계약금 제외 1회 → 불충족(1호)", () => {
    const r = j("2025-09-30", [["2025-09-01", true], ["2026-12-30"]]);
    expect(r).toMatchObject({ isLongTerm: false, installmentCount: 1, countMet: false, periodMet: true });
  });
  it("3회 중 1회 계약금 → 제외 후 2회 → 충족", () => {
    expect(j("2025-09-30", [["2025-09-01", true], ["2026-03-30"], ["2026-12-30"]])).toMatchObject({ isLongTerm: true, installmentCount: 2 });
  });
  it("계약금 날짜는 «최종 할부금»이 아니다 — 계약금이 가장 늦어도 기간은 할부금으로 본다", () => {
    const r = j("2025-09-30", [["2026-12-30", true], ["2026-01-30"], ["2026-03-30"]]);
    expect(r.finalDueDate?.toISOString().slice(0, 10)).toBe("2026-03-30");
    expect(r.isLongTerm).toBe(false);
  });
  it("2/28 양도 — 기산 3/1 · 1년 만료일은 이듬해 2월 말일(민법 §160③, 윤년 2028-02-29)", () => {
    expect(j("2027-02-28", [["2027-06-01"], ["2028-02-29"]]).oneYearPeriodEnd.toISOString().slice(0, 10)).toBe("2028-02-29");
    expect(j("2027-02-28", [["2027-06-01"], ["2028-02-28"]]).isLongTerm).toBe(false);
    expect(j("2027-02-28", [["2027-06-01"], ["2028-02-29"]]).isLongTerm).toBe(true);
  });
  it("모든 행이 계약금이면 최종 지급기일 없음 → 불충족", () => {
    expect(j("2025-09-30", [["2026-12-30", true]])).toMatchObject({ isLongTerm: false, finalDueDate: undefined, periodMet: false });
  });
});

describe("A-3-4 환율·합계", () => {
  it("장기할부인데 양도일 환율이 없으면 «환율 미입력 불가»", () => {
    expect(() =>
      run(rows(["2025-09-30", 50_000], ["2026-06-30", 50_000], ["2026-12-30", 50_000]), { transferExchangeRate: undefined }),
    ).toThrow(/transferPrice\.exchangeRate: 0보다 커야 합니다/);
  });
  it("비장기할부인데 행 환율이 없으면 그 행에서 «환율 미입력 불가»", () => {
    expect(() => run(rows(["2025-09-30", 50_000, 1_350], ["2026-03-30", 50_000]))).toThrow(
      /transferInstallmentReceipts\[1\]\.exchangeRate/,
    );
  });
  it("외화 합계는 정확 십진 합 — 0.1 + 0.2 = 0.3 · 100000.1234 + 0.0001 = 100000.1235", () => {
    expect(sumForeignExactOrNull([0.1, 0.2])).toBe(0.3);
    expect(sumForeignExactOrNull([100_000.1234, 0.0001])).toBe(100_000.1235);
    expect(sumForeignExactOrNull([0.12345])).toBeNull();
    expect(sumForeignExactOrNull([-1])).toBeNull();
  });
  it("장기할부 합계 소수: (0.1 + 0.2) × 1,300.1 = floor(390.03) = 390", () => {
    const r = run(rows(["2025-09-30", 0.1], ["2026-12-30", 0.2]), { transferExchangeRate: 1_300.1 });
    expect(r.transferPriceKrw).toBe(390);
  });
});
