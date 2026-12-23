/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 — 조문만 있는 경고 제거 2차 (가산세·전자신고 · 영 §168② · 자본조정 · 의제취득일 전 매수 건)
 *
 *   CW-6  정상 입력이면 조문만 있는 경고가 없다 · 세액은 수정 전 실측값 그대로
 *   CW-7  경고에서 뺀 근거는 화면의 카드·행에 남아 있다
 *   CW-8  설명 문장인 경고는 남는다
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import type { StockTransferInput } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { base } from "../../../tax-engine/stock-transfer/pre-deemed-lots-fixture";

afterEach(cleanup);

type Over = Partial<StockTransferInput>;
const D = (s: string) => new Date(s);
const run = (o: Over) => calculateStockTransferTax(base(o));
/** 상장 대주주 단건 — 의제취득일과 무관한 2015년 취득 */
const plain = (o: Over = {}): Over => ({ acquisitionDate: D("2015-06-01"), ...o });

const FRAUD: Over = plain({ filingViolation: "under_report", isFraudulent: true });
const LATE: Over = plain({ unpaidTax: 10_000_000, paymentDeadline: D("2026-02-28"), actualPaymentDate: D("2026-03-30") });
const E_FILING: Over = plain({ isElectronicFiling: true });
const PRIOR_MAJOR: Over = plain({
  marketType: "unlisted", shareCount: 70_000, totalIssuedShares: 100_000, perShareTransferPrice: 30_000,
  isQualifyingBlockShareholder: true, blockShareholderRealEstateRatio: 0.65, blockShareholderOwnershipRatio: 0.7,
  cumulativeTransferRatio: 0.7, aggregationFirstTransferDate: D("2025-06-20"), priorMajorShareholderTax: 10_000_000,
});
const BONUS: Over = plain({ capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: D("2020-06-01"), ratio: 0.5 }] });
const REDUCTION: Over = plain({ capitalAdjustments: [{ type: "reduction_proportional", eventDate: D("2020-06-01"), ratio: 0.5 }] });
const LOT_REDUCTION: Over = plain({
  costAllocationMethod: "fifo", shareCount: 500,
  acquisitionLots: [{ id: "a", acquisitionDate: D("2015-06-01"), shareCount: 1000, perShareAcquisitionPrice: 10_000, acquisitionCause: "purchase" }],
  transferLots: [{ id: "t", transferDate: D("2025-12-01"), shareCount: 500, perShareTransferPrice: 200_000 }],
  capitalAdjustments: [{ type: "reduction_proportional", eventDate: D("2020-06-01"), ratio: 0.5 }],
});
const LOT_SALE_CASE: Over = {
  marketType: "unlisted", costAllocationMethod: "fifo", preDeemedLotClause1: "sale_case",
  acquisitionMarketSamplePrice: 60_000, acquisitionMarketSampleDate: D("1985-12-20"),
  acquisitionYearNetIncomePerShare: 100_000, acquisitionYearNetAssetPerShare: 100_000,
  acquisitionLots: [{ id: "a1", acquisitionDate: D("1980-06-01"), shareCount: 1000, perShareAcquisitionPrice: 10_000, acquisitionCause: "purchase" }],
  transferLots: [{ id: "t1", transferDate: D("2025-12-01"), shareCount: 1000, perShareTransferPrice: 200_000 }],
};
const LOT_SALE_CASE_REVERSED: Over = { ...LOT_SALE_CASE, isHeavyRealEstateForValuation: true, acquisitionYearNetIncomePerShare: 10 };

/** 문장이 아니라 근거 조문만 있는 줄 */
const CITATION_ONLY =
  /^(소득세법|국세기본법|조특법|양도소득세 집행기준|형식감자)[^.다]*$|^(부동산과다보유가중치반전|80%하한)/;

describe("CW-6: 조문만 있는 경고가 없다 · 세액 불변", () => {
  it.each<[string, Over, number, number]>([
    ["과소신고 부정 가산세", FRAUD, 37_500_000, 52_500_000],
    ["납부지연 가산세", LATE, 37_500_000, 37_557_200],
    ["전자신고 세액공제", E_FILING, 37_500_000, 37_480_000],
    ["영 §168② 기납부 차감", PRIOR_MAJOR, 552_935_000, 552_935_000],
    ["무상증자", BONUS, 37_500_000, 37_500_000],
    ["무상감자", REDUCTION, 37_500_000, 37_500_000],
    ["무상감자 — 매수 건별", LOT_REDUCTION, 17_500_000, 17_500_000],
    ["의제취득일 전 매수 건 ① 매매사례", LOT_SALE_CASE, 27_300_000, 27_300_000],
    ["의제취득일 전 매수 건 ① 매매사례 · 반전 · 80% 하한", LOT_SALE_CASE_REVERSED, 27_340_000, 27_340_000],
  ])("%s", (_n, over, calculated, final) => {
    const r = run(over);
    expect([r.calculatedTax, r.finalTax]).toEqual([calculated, final]);
    expect(r.warnings.filter((w) => CITATION_ONLY.test(w))).toEqual([]);
  });
});

describe("CW-7: 근거는 화면에 남아 있다", () => {
  const text = (over: Over, props: Partial<React.ComponentProps<typeof StockTransferTaxResultView>> = {}) =>
    render(<StockTransferTaxResultView result={run(over)} shareCount={1_000} {...props} />).container.textContent ?? "";

  it("가산세 — 상세 카드", () => {
    expect(text(FRAUD, { filingViolation: "under_report", isFraudulent: true })).toContain("국세기본법 §47조의3 ①1호 가목");
    cleanup();
    expect(text(LATE)).toContain("납부지연 가산세 (국세기본법 §47조의4)");
  });
  it("전자신고 세액공제", () => expect(text(E_FILING)).toContain("전자신고 세액공제 (조특법 §104의8)"));
  it("영 §168② 차감 행", () => expect(text(PRIOR_MAJOR)).toContain("△ 대주주로서 납부한 세액 (영 §168②)"));
  it("무상증자 — 제목의 근거 · 무상감자 설명은 없다", () => {
    const t = text(BONUS);
    expect(t).toContain("법§17② 단서 + 시행령 §27②");
    expect(t).not.toContain("97-163-10");
  });
  it("무상감자 — 집행기준 97-163-10 설명", () =>
    expect(text(REDUCTION)).toContain("남은 주식의 취득가액입니다 (양도소득세 집행기준 97-163-10)"));
  it("무상감자 매수 건별 — 전용 카드의 근거", () => expect(text(LOT_REDUCTION)).toContain("집행기준 97-163-10"));

  it.each([["단건", REDUCTION], ["매수 건별", LOT_REDUCTION]])("비과세(소액주주 장내) 화면에도 자본조정 카드가 있다 — %s", (_n, over) => {
    const exempt: Over = { ...over, isMajorShareholder: false, selfShareRatio: 0.0001, combinedShareRatio: 0, isListedSmallShareholder: true };
    expect(run(exempt).isExempt).toBe(true);
    expect(text(exempt)).toContain("집행기준 97-163-10");
  });

  it("의제취득일 전 매수 건 — 개산공제 기준의 반전·80% 하한", () => {
    text(LOT_SALE_CASE_REVERSED);
    const lines = screen.getAllByTestId("pre-deemed-lots-std-basis").map((e) => e.textContent);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("순손익가치와 순자산가치를 2 대 3으로 가중평균");
    expect(lines[1]).toContain("80% 하한 적용 (의제취득일 현재)");
  });
  it("의제취득일 전 매수 건 — 보통 가중평균이면 줄이 없다", () => {
    text(LOT_SALE_CASE);
    expect(screen.queryAllByTestId("pre-deemed-lots-std-basis")).toEqual([]);
  });
});

describe("CW-8: 설명 문장인 경고는 남는다", () => {
  it("이익잉여금 무상증자 — 의제배당 안내", () => {
    const w = run(plain({ capitalAdjustments: [{ type: "bonus_retained_earnings", eventDate: D("2020-06-01"), ratio: 0.5 }] })).warnings;
    expect(w.some((x) => x.includes("의제배당"))).toBe(true);
  });
  it("전자신고 공제 대상이 아니면 그 사실을 알린다", () => {
    expect(run(plain({ isElectronicFiling: true, filingType: "final" })).warnings.length).toBeGreaterThan(0);
  });
});
