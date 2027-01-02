/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 리뷰 J 묶음 — 화면 (설계서 docs/02-design/features/stock-review-medium-J.design.md §1·§4~§8)
 *
 * ST-62 신고서 24-4행·합산 카드 · ST-63 28행과 공제 행 · ST-58·61·64·65 문구 · 보유기간 배지
 * 결과 값은 화면과 같은 경로(④ → route)로 만들고, 기대값은 설계서의 손계산이다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Step3 } from "@/app/calc/stock-transfer-tax/steps/Step3";
import { StockAggregateSummaryCard } from "@/components/calc/results/StockAggregateSummaryCard";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { BlockShareholderPriorTransferModal } from "@/components/calc/stock-transfer/BlockShareholderPriorTransferModal";
import { StockHistoryAggregateModal } from "@/components/calc/stock-transfer/StockHistoryAggregateModal";
import { buildRows, deriveColumns, type RowDef } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import type { CalculationRecord } from "@/lib/storage/types";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot } from "@/lib/stores/calc-wizard-stock-types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { majorForm, post } from "../../../tax-engine/stock-transfer/carryover-route-fixture";

const store = vi.hoisted(() => ({ records: [] as unknown[] }));
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { count: async () => 0, list: async () => store.records },
}));
vi.mock("@/lib/storage/use-user-profile", () => ({ useUserProfile: () => ({ profile: null }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

afterEach(cleanup);

type F = Partial<StockTransferFormData>;
const text = () => document.body.textContent ?? "";

/** 1,000주 × (300,000 − 100,000) = 차익 2억 */
const stock = (o: F = {}) =>
  majorForm({
    acquisitionDate: "2020-01-02", transferDate: "2026-06-15", shareCount: "1000",
    perShareAcquisitionPrice: "100000", perShareTransferPrice: "300000", filingType: "final", filingDate: "2027-05-20", ...o,
  });
const heavy = (o: F = {}) => stock({ isHeavyRealEstateForRate: true, ...o });
const aggregate = (...forms: StockTransferFormData[]): Promise<StockTransferAggregateResult> =>
  post({ items: forms.map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });

const table = (agg: StockTransferAggregateResult) => {
  const meta = { items: agg.items, aggregated: agg };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const rows = buildRows(agg.items[0], deriveColumns(agg.items[0], meta).columns, meta);
  expect(warn).not.toHaveBeenCalled(); // 행 수 가드
  warn.mockRestore();
  return rows;
};
const row = (rows: RowDef[], prefix: string) => rows.find((r) => r.label.trim().startsWith(prefix));
const total = (rows: RowDef[], prefix: string) => Number(row(rows, prefix)?.values.total ?? 0);
const items = (r: RowDef) => Object.entries(r.values).filter(([k]) => k !== "total").map(([, v]) => v);
const itemSum = (rows: RowDef[], prefix: string) => items(row(rows, prefix)!).reduce<number>((s, v) => s + Number(v ?? 0), 0);
const showCard = (agg: StockTransferAggregateResult) => render(<StockAggregateSummaryCard aggregate={agg} names={[]} />);
const CARD = "기타자산 합산 산출세액 (소득세법 §104⑤)";

describe("ST-62 기타자산 2종목 이상 — 합계와 종목 합의 차이", () => {
  it("라목 2종목 — 24-4행은 합계 열에만 21,890,000, 카드가 산식을 적는다", async () => {
    const agg = await aggregate(heavy(), heavy());
    const rows = table(agg);
    const adj = row(rows, "24-4.")!;
    expect([adj.values.total, items(adj)]).toEqual([21_890_000, [null, null]]);
    expect([itemSum(rows, "25."), total(rows, "25."), total(rows, "31.")]).toEqual([111_170_000, 133_060_000, 146_366_000]);
    expect(rows.indexOf(adj)).toBe(rows.indexOf(row(rows, "25.")!) - 1);

    showCard(agg);
    expect(text()).toContain(CARD);
    expect(text()).toContain("1호 — 과세표준 합계 397,500,000원 × 기본세율 = 133,060,000원");
    expect(text()).toContain("적용 금액(1호와 2호가 같음) 133,060,000원 − 종목별 산출세액의 합 111,170,000원 = 차이 21,890,000원");
  });

  it("비사업용 토지 과다보유 법인 주식이 섞이면 1호가 더 크다 — 조정 1,890,000", async () => {
    const agg = await aggregate(heavy({ transferDate: "2026-03-15" }), heavy({ nblRatioOfCorpAssets: "60" }));
    const rows = table(agg);
    expect(items(row(rows, "25.")!)).toEqual([55_110_000, 76_060_000]);
    expect([total(rows, "24-4."), total(rows, "25.")]).toEqual([1_890_000, 133_060_000]);
    showCard(agg);
    expect(text()).toContain("적용 금액(1호) 133,060,000원 − 종목별 산출세액의 합 131,170,000원 = 차이 1,890,000원");
  });

  it.each([
    ["라목 1 + 비상장 1", [heavy(), stock()]],
    ["차손 통산으로 한 종목의 과세표준이 0", [heavy(), heavy({ perShareTransferPrice: "50000" })]],
  ])("%s — 행도 카드도 없다", async (_, forms) => {
    const agg = await aggregate(...forms);
    expect(row(table(agg), "24-4.")).toBeUndefined();
    showCard(agg);
    expect(text()).not.toContain(CARD);
  });

  it("영 §168② 차감이 있으면 24-1 합계가 이미 §104⑤ 금액이라 24-4는 없고, 카드는 차감 전 금액으로 적는다", async () => {
    const block: F = {
      isQualifyingBlockShareholder: true, blockShareholderRealEstateRatio: "60", blockShareholderOwnershipRatio: "60",
      cumulativeTransferRatio: "60", aggregationFirstTransferDate: "2026-06-15", priorMajorShareholderTax: "10000000",
    };
    const agg = await aggregate(stock(block), heavy());
    const rows = table(agg);
    expect(agg.totalClause168_2Deducted).toBe(10_000_000);
    expect(row(rows, "24-4.")).toBeUndefined();
    expect([total(rows, "24-1."), total(rows, "24-2."), total(rows, "25.")]).toEqual([133_060_000, -10_000_000, 123_060_000]);
    expect(row(rows, "24-1.")!.labelNote).toContain("§104⑤로 합산한 금액");
    showCard(agg);
    expect(text()).toContain("133,060,000원 − 종목별 산출세액의 합 111,170,000원 = 차이 21,890,000원");
    expect(text()).toContain("10,000,000원을 빼기 전 금액");
  });

  it("대주주 2종목 + 라목 2종목 — 24-3과 24-4를 더하면 25행 합계다", async () => {
    const rows = table(await aggregate(stock(), stock(), heavy(), heavy()));
    expect(total(rows, "24-3.")).toBeGreaterThan(0);
    expect(total(rows, "24-4.")).toBe(21_890_000);
    expect(itemSum(rows, "25.") + total(rows, "24-3.") + total(rows, "24-4.")).toBe(total(rows, "25."));
  });
});

describe("§104⑤ 합산 안내와 링크 — 종목 순서와 무관", () => {
  const LINK = "§104⑤ 합산 계산하기";
  const show = (agg: StockTransferAggregateResult) =>
    render(<StockTransferTaxResultView result={agg.items.at(-1)!} shareCount={1_000} aggregate={{ items: agg.items, aggregated: agg }} />);

  it.each([
    ["비상장 → 라목", [stock(), heavy()], 1],
    ["라목 → 비상장", [heavy(), stock()], 1],
    ["비상장 → 비상장", [stock(), stock()], 0],
  ])("%s", async (_, forms, count) => {
    show(await aggregate(...forms));
    expect(screen.queryAllByText(LINK)).toHaveLength(count);
  });
  it.each([["앞", 0], ["뒤", 1]])("부동산 8호 과세표준을 적은 비사업용 토지 과다보유 법인 주식이 %s에 있어도 링크가 있다", async (_, at) => {
    const nbl = heavy({ nblRatioOfCorpAssets: "60", crossClause8TaxBase: "300000000" });
    const agg = await aggregate(...(at === 0 ? [nbl, stock()] : [stock(), nbl]));
    expect(agg.items[at].cross1045Adjustment).toBeDefined();
    show(agg);
    expect(screen.queryAllByText(LINK)).toHaveLength(1);
  });
  it("기타자산이 비과세뿐이면 없다", async () => {
    const agg = await aggregate(heavy(), stock());
    show({ ...agg, items: [{ ...agg.items[0], isExempt: true }, agg.items[1]] });
    expect(screen.queryByText(LINK)).toBeNull();
  });
});

describe("신고서 행 수 가드", () => {
  it("소멸한 차손(18-2행)이 있어도 경고가 없다", async () => {
    const rows = table(await aggregate(stock(), stock({ perShareAcquisitionPrice: "600000" }))); // +2억 · −3억
    expect(row(rows, "18-2.")?.values.total).toBe(100_000_000);
  });
});

describe("ST-63 전자신고 세액공제 — 신고 단위 1회", () => {
  const minor: F = {
    isMajorShareholder: false, selfShareRatio: "1", selfMarketCap: "100000000",
    isElectronicFiling: true, filingType: "preliminary", filingDate: "2026-08-31",
  };
  it("28행은 합계 열에만 −20,000, 종목 29행은 산출세액 그대로, 카드에 공제 행이 있다", async () => {
    const agg = await aggregate(stock(minor), stock(minor));
    const rows = table(agg);
    expect([total(rows, "28."), items(row(rows, "28.")!)]).toEqual([-20_000, [null, null]]);
    expect(items(row(rows, "29.")!)).toEqual(items(row(rows, "25.")!));
    expect(row(rows, "28.")!.labelNote).toContain("신고 단위 1회");
    showCard(agg);
    expect(screen.getByTestId("stock-aggregate-electronic-credit").textContent).toContain("−20,000원");
  });
  it("공제가 없으면 카드 행도 없다", async () => {
    showCard(await aggregate(stock(), stock()));
    expect(screen.queryByTestId("stock-aggregate-electronic-credit")).toBeNull();
  });
});

describe("문구", () => {
  it("ST-65 — 증권거래세 카드가 없는 화면을 가리키지 않는다", async () => {
    showCard(await aggregate(stock(), stock()));
    expect(text()).toContain("증권거래세 합계 (정보성)");
    expect(text()).not.toContain("종목 결과 화면");
  });

  const step3 = (saved: F) => render(<Step3 form={stock()} savedItems={[stock(saved)]} onChange={() => {}} />);
  it("ST-64 · 58 — 자동값은 예정신고 산출세액이고, 국외주식이 섞였을 때만 제외 안내가 붙는다", () => {
    step3({});
    expect(text()).toContain("신고분의 예정신고 산출세액이 자동으로 채워집니다");
    expect(text()).not.toContain("국외주식은 예정신고 대상이 아니어서");
    cleanup();
    step3({ marketType: "foreign_stock" });
    expect(text()).toContain("국외주식은 예정신고 대상이 아니어서(소득세법 §105①) 금액은 넣지 않고 이력의 신고일만 비교합니다");
    expect(text()).toContain("국외주식의 신고일이 가장 늦으면 국내 예정신고분이 모두 들어갑니다");
    expect(text()).toContain("신고일이 가장 늦은 신고분을 이번 신고로 보고 제외한 나머지 신고분의");
    expect(text()).not.toContain("마지막 예정신고서");
  });

  it("ST-59 — 기타자산과 주식을 한 예정신고로 합산하면 신고기간이 따로라고 알린다", () => {
    render(
      <Step3 form={stock({ filingType: "preliminary" })} onChange={() => {}}
        savedItems={[heavy({ filingType: "preliminary", transferDate: "2026-06-10" })]} />,
    );
    const notice = screen.getByTestId("stock-prelim-multi-period-notice").textContent;
    expect(notice).toContain("2026년 6월(기타자산) · 2026년 상반기(주식)");
    expect(notice).toContain("기타자산은 양도한 달마다, 주식은 반기(2017년 이전 양도는 분기)마다");
  });

  it("ST-64 — 이력 합산 모달도 같은 말을 쓴다", async () => {
    const base = {
      id: "b", userId: "u", taxType: "stock_transfer", title: "b", clientId: null, inputData: stock(), resultData: {},
      taxLawVersion: "2026", createdAt: "2026-06-15T00:00:00.000Z", updatedAt: "2026-06-15T00:00:00.000Z",
    } as unknown as CalculationRecord;
    render(<StockHistoryAggregateModal open onOpenChange={() => {}} base={base} />);
    await screen.findByText(/나머지 신고분의 예정신고 산출세액이/);
  });

  it("ST-61 — 비과세 회차에만 기납부세액 0 사유를 적는다", async () => {
    const prior = (id: string, isExempt: boolean) => ({
      id, userId: "local", taxType: "stock_transfer", title: id, clientId: null,
      inputData: { securityName: "(주)과점", securityCode: "", transferDate: "2024-03-04", shareCount: "2000" },
      resultData: { transferPrice: 400_000_000, acquisitionPrice: 80_000_000, expenses: 0, shareCount: 2000, calculatedTax: 99_500_000, appliedSection94: "①3가2)", isExempt },
      taxLawVersion: "2024-03-04", linkedCalculationId: null, createdAt: "2024-03-04T00:00:00.000Z", updatedAt: "2024-03-04T00:00:00.000Z",
    });
    store.records = [prior("exempt", true), prior("taxed", false)];
    render(
      <BlockShareholderPriorTransferModal open onOpenChange={() => {}} transferDate="2026-02-26" securityName="(주)과점"
        activeClientId={null} selectedIds={["exempt"]} onConfirm={() => {}} />,
    );
    expect((await screen.findByTestId("prior-transfer-exempt-note-exempt")).textContent).toContain("기납부세액을 0으로 합산합니다");
    expect(screen.queryByTestId("prior-transfer-exempt-note-taxed")).toBeNull();
    store.records = [];
  });
});

describe("보유기간 배지 — 옛 저장 결과", () => {
  const lot = (id: string, acquisitionDate: string) => ({
    ...createEmptyAcquisitionLot(), id, acquisitionDate, shareCount: "1000", perShareAcquisitionPrice: "100000",
  });
  const calc = (...dates: string[]): Promise<StockTransferResult> =>
    post(buildStockTransferApiBody(stock({
      lotsMode: "split", acquisitionLots: dates.map((d, i) => lot(`a${i}`, d)),
      transferLots: [{ id: "t", transferDate: "2026-06-15", shareCount: String(dates.length * 1000), perShareTransferPrice: "300000" }],
    })));
  const old = async (...dates: string[]) => {
    const { lotHoldingMix: _mix, ...rest } = await calc(...dates);
    return rest as StockTransferResult;
  };
  const show = (result: StockTransferResult) => render(<StockTransferTaxResultView result={result} shareCount={2_000} />);

  it("혼합 표시값이 없어도 매칭 행으로 배지와 문구가 나온다", async () => {
    show(await old("2020-01-02", "2026-01-05"));
    expect(screen.getByText("단기·장기 혼합")).toBeTruthy();
    expect(text()).toContain("보유기간 (가장 오래 보유한 매수 건)");
  });
  it("보유일수가 매칭 행과 다르면 배지만 나온다", async () => {
    show({ ...(await old("2020-01-02", "2026-01-05")), holdingPeriodDays: 1 });
    expect(screen.getByText("단기·장기 혼합")).toBeTruthy();
    expect(text()).not.toContain("가장 오래 보유한 매수 건");
  });
  it.each([["단기만", ["2026-01-05", "2026-01-06"]], ["장기만", ["2020-01-02", "2020-01-03"]]])("%s — 둘 다 없다", async (_, dates) => {
    show(await old(...dates));
    expect(screen.queryByText("단기·장기 혼합")).toBeNull();
    expect(text()).not.toContain("가장 오래 보유한 매수 건");
  });
});
