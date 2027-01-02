/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 리뷰 I 묶음 — 화면 (설계서 docs/02-design/features/stock-review-medium-I.design.md §4~§8)
 *
 * ST-48 신고서 22-1·22-2·23·23-1·24행 · ST-50 로트 카드 「세율 구분」 · ST-49 3단계 증권거래세 · ST-52 문구 · ST-42 배정 표시
 * 결과 값은 화면과 같은 경로(④ → route)로 만들고, 기대값은 설계서의 손계산이다.
 */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { Step3 } from "@/app/calc/stock-transfer-tax/steps/Step3";
import { LotMatchingDetailCard } from "@/components/calc/results/LotMatchingDetailCard";
import { StockAggregateSummaryCard } from "@/components/calc/results/StockAggregateSummaryCard";
import { StockTransferTaxResultView } from "@/components/calc/results/StockTransferTaxResultView";
import { buildRows, deriveColumns, type RowDef } from "@/components/calc/stock-transfer/StockFilingFormTableHelpers";
import { lotRateGroupLabels, rateLabel } from "@/components/calc/stock-transfer/StockFilingFormLabels";
import { stockFilingAnnotationLines } from "@/components/calc/stock-transfer/stock-filing-annotations";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep1, validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import type { StockTransferAggregateResult } from "@/lib/tax-engine/stock-transfer/stock-transfer-aggregate";
import type { StockTransferResult } from "@/lib/tax-engine/stock-transfer/types/stock-transfer.types";
import { majorForm, post } from "../../../tax-engine/stock-transfer/carryover-route-fixture";

type F = Partial<StockTransferFormData>;

beforeEach(() => act(() => useStockTransferStore.getState().reset()));
afterEach(cleanup);

const buy = (id: string, acquisitionDate: string, shares: number, price: number): AcquisitionLotForm => ({
  ...createEmptyAcquisitionLot(),
  id,
  acquisitionDate,
  shareCount: String(shares),
  perShareAcquisitionPrice: String(price),
});
const split = (acquisitionLots: AcquisitionLotForm[], sales: [string, number, number][], o: F = {}) =>
  majorForm({
    marketType: "kospi",
    lotsMode: "split",
    costAllocationMethod: "fifo",
    acquisitionLots,
    transferLots: sales.map(([transferDate, n, p], i) => ({
      id: `t${i + 1}`,
      transferDate,
      shareCount: String(n),
      perShareTransferPrice: String(p),
    })),
    ...o,
  });
const calc = (f: StockTransferFormData): Promise<StockTransferResult> => post(buildStockTransferApiBody(f));
const errorsOf = (list: { severity: string; message: string }[]) => list.filter((e) => e.severity === "error").map((e) => e.message);
const text = () => document.body.textContent ?? "";

const SALE = "2026-04-20";
const MIXED = split([buy("l", "2020-01-02", 5_000, 9_000), buy("s", "2026-01-02", 5_000, 10_000)], [[SALE, 10_000, 30_000]]);
const MIXED_25 = split([buy("l", "2020-01-02", 10_000, 10_000), buy("s", "2026-01-02", 2_000, 10_000)], [[SALE, 12_000, 60_000]]);
/** 장기 차손 종목 */
const loss = (amount: number) =>
  majorForm({
    marketType: "kospi",
    acquisitionDate: "2020-01-02",
    transferDate: SALE,
    shareCount: "1000",
    perShareAcquisitionPrice: String(amount / 1_000 + 10_000),
    perShareTransferPrice: "10000",
  });

const table = (result: StockTransferResult, aggregated?: StockTransferAggregateResult) => {
  const meta = aggregated && { items: aggregated.items, aggregated };
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const rows = buildRows(result, deriveColumns(result, meta).columns, meta);
  expect(warn).not.toHaveBeenCalled(); // 행 수 가드
  warn.mockRestore();
  return rows;
};
const row = (rows: RowDef[], prefix: string) => rows.find((x) => x.label.startsWith(prefix));
const rowsText = (rows: RowDef[]) => JSON.stringify(rows);

describe("ST-48 — 신고서의 혼합 세율 종목", () => {
  it("단건 — 22-1 × 30% + 22-2 × 20% = 25행 50,250,000", async () => {
    const r = await calc(MIXED);
    const rows = table(r);
    expect(row(rows, "22-1.")!.values.total).toBe(97_500_000);
    expect(row(rows, "22-2.")!.values.total).toBe(105_000_000);
    expect(row(rows, "23. ")!.values.total).toBe("단기 30% · 장기 20%");
    expect(row(rows, "24. ")!.values.total).toBe(0);
    expect(row(rows, "25. ")!.values.total).toBe(50_250_000);
    // 굵은 구분선은 나뉜 과세표준 아래에 한 번만
    expect([row(rows, "22. ")!.separatorAfter, row(rows, "22-2.")!.separatorAfter]).toEqual([false, true]);
    const notes = stockFilingAnnotationLines(r).join("\n");
    expect(notes).toContain("23. 적용 세율 — 단기 30% · 장기 20% (§104①11 가목1) 단기 · 가목2) 장기)");
    expect(notes).toContain("세율구분 코드 1-70");
    expect(notes).toContain("세율구분 코드 1-63");
  });

  it("장기분이 3억원을 넘으면 24행은 장기분 누진공제 15,000,000", async () => {
    const rows = table(await calc(MIXED_25));
    expect(row(rows, "22-2.")!.values.total).toBe(500_000_000);
    expect(row(rows, "23. ")!.values.total).toBe("단기 30% · 장기 25%");
    expect(row(rows, "24. ")!.values.total).toBe(15_000_000);
    expect(row(rows, "25. ")!.values.total).toBe(139_250_000);
  });

  it("2017년 양도 — 장기분은 20% 단일세율이고 코드를 적지 않는다", async () => {
    const r = await calc(split([buy("l", "2015-01-02", 1_000, 10_000), buy("s", "2016-06-02", 1_000, 10_000)], [["2017-02-20", 2_000, 60_000]]));
    const rows = table(r);
    expect(row(rows, "23. ")!.values.total).toBe("단기 30% · 장기 20%");
    expect(row(rows, "23. ")!.labelNote).toContain("20% 단일세율");
    expect(row(rows, "22-2.")!.labelNote).toBe("1년 이상 보유분");
    expect(lotRateGroupLabels(r)).toEqual({ short: "30%", long: "20%" });
  });

  const aggregate = async (...forms: StockTransferFormData[]): Promise<StockTransferAggregateResult> =>
    post({ items: forms.map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });

  it("다종목 — 혼합 종목 열에만 나눠 적고 23-1행은 두 그룹을 적는다 (42,250,000)", async () => {
    const r = await aggregate(MIXED, loss(40_000_000));
    const rows = table(r.items[1], r);
    expect(row(rows, "22-1.")!.values).toEqual({ total: null, stock0: 97_500_000, stock1: null });
    expect(row(rows, "22-2.")!.values).toEqual({ total: null, stock0: 65_000_000, stock1: null });
    expect(row(rows, "23. ")!.values).toMatchObject({ stock0: "단기 30% · 장기 20%", stock1: "-" });
    expect(row(rows, "23-1.")!.values.stock0).toBe("단기분 30% 그룹 · 장기분 20~25% 그룹");
    expect(row(rows, "25. ")!.values.stock0).toBe(42_250_000);
  });

  it("다종목 — 통산으로 장기분이 사라지면 30% 한 세율로 적는다 (15,750,000)", async () => {
    const r = await aggregate(MIXED, loss(150_000_000));
    const rows = table(r.items[0], r);
    expect(row(rows, "22-1.")).toBeUndefined();
    expect(row(rows, "23. ")!.values.stock0).toBe("30%");
    expect(row(rows, "25. ")!.values.stock0).toBe(15_750_000);
  });

  it("과세표준이 0이면 세율은 「-」이고 §55를 적지 않는다", async () => {
    const r = await calc(loss(40_000_000));
    const rows = table(r);
    expect(r.taxBase).toBe(0);
    expect(row(rows, "23. ")!.values.total).toBe("-");
    expect(row(rows, "23. ")!.labelNote).toBeUndefined();
    expect(rateLabel(r)).not.toContain("§55");
  });
});

describe("ST-50 — 로트 카드의 「세율 구분」 열", () => {
  const draw = (r: StockTransferResult) => {
    render(<LotMatchingDetailCard detail={r.lotMatchingDetail!} rateGroups={lotRateGroupLabels(r)} mixedRateDetail={r.mixedRateDetail} />);
    return screen.getAllByTestId("lot-detail-row-rate-group").map((td) => td.textContent);
  };
  const long = (gain: number, lots: number) =>
    split(Array.from({ length: lots }, (_, i) => buy(`l${i}`, "2020-01-02", 1_000, 10_000)), [[SALE, 1_000 * lots, gain / 1_000 + 10_000]]);

  it("중소기업 대주주 — 20~25% (종전 10.0%)", async () => {
    expect(draw(await calc({ ...long(50_000_000, 1), isSmallMediumEnterprise: true }))).toEqual(["20~25%"]);
  });
  it("차익 301,000,000 한 건 — 20~25% (종전 25.0%, 실제 20%)", async () => {
    const r = await calc(long(301_000_000, 1));
    expect(r.appliedRate).toBe(0.2);
    expect(draw(r)).toEqual(["20~25%"]);
  });
  it("차익 250,000,000 두 건 — 20~25% (종전 20.0%, 실제 25%)", async () => {
    const r = await calc(long(250_000_000, 2));
    expect(r.appliedRate).toBe(0.25);
    expect(draw(r)).toEqual(["20~25%", "20~25%"]);
  });
  it("기타자산 — 기본세율(누진) (종전 20.0%)", async () => {
    const r = await calc({ ...long(900_000_000, 1), marketType: "other_asset", isHeavyRealEstateForRate: true });
    expect(r.appliedRate).toBe(0.42);
    expect(draw(r)).toEqual(["기본세율(누진)"]);
  });
  it("비대주주 — 결과의 적용세율, 과세표준이 0이면 「-」", async () => {
    const minor: F = { marketType: "unlisted", isMajorShareholder: false, selfShareRatio: "0.1", selfMarketCap: "1000000" };
    expect(draw(await calc({ ...long(50_000_000, 1), ...minor }))).toEqual(["20%"]);
    cleanup();
    expect(draw(await calc({ ...long(-5_000_000, 1), ...minor }))).toEqual(["-"]);
  });

  it("혼합 — 행마다 20~25% · 30%, 산식 두 줄", async () => {
    expect(draw(await calc(MIXED))).toEqual(["20~25%", "30%"]);
    const lines = [...screen.getByTestId("lot-detail-mixed-rate").querySelectorAll("p")].map((p) => p.textContent);
    expect(lines).toEqual([
      "단기분 과세표준 97,500,000 × 30% = 29,250,000",
      "장기분 과세표준 105,000,000 × 20% = 21,000,000",
    ]);
    expect(text()).toContain("세율 구분별 과세표준 합계에 한 번 적용합니다");
    expect(text()).not.toContain("매수분별 세율 적용 후 합산");
  });
  it("혼합 · 장기 25% — 누진공제까지 적는다", async () => {
    draw(await calc(MIXED_25));
    expect(text()).toContain("장기분 과세표준 500,000,000 × 25% − 누진공제 15,000,000 = 110,000,000");
  });

  it("결과 화면에 연결돼 있다", async () => {
    render(<StockTransferTaxResultView result={await calc(MIXED)} shareCount={10_000} />);
    expect(screen.getAllByTestId("lot-detail-row-rate-group").map((td) => td.textContent)).toEqual(["20~25%", "30%"]);
    expect(screen.getByTestId("lot-detail-mixed-rate")).toBeTruthy();
    expect(text()).not.toContain("0.0%");
  });
});

describe("이력에 저장된 옛 결과 — 새 echo가 없어도 깨지지 않는다 (설계서 §8)", () => {
  it.each([["장기 20%", MIXED], ["장기 25%", MIXED_25]] as const)("%s 시료", async (_, form) => {
    const { mixedRateDetail: _m, ...old } = await calc(form);
    const { lotHoldingMix: _h, lotHoldingSplitsRate: _s, ...older } = old;
    for (const r of [old, older] as StockTransferResult[]) {
      const rows = table(r);
      expect(row(rows, "22-1.")).toBeUndefined();
      expect(row(rows, "23. ")!.values.total).toBe("단기 30% · 장기 20~25%");
      expect(row(rows, "24. ")!.values.total).toBeNull();
      expect(row(rows, "05. ")!.values.total).toBe("75개월 (최장)");
      expect(row(rows, "06. ")!.values.total).toBe("일부 해당 (단기·장기 혼합)");
      expect(rowsText(rows)).not.toMatch(/0\.0%|undefined|NaN/);
      render(<LotMatchingDetailCard detail={r.lotMatchingDetail!} rateGroups={lotRateGroupLabels(r)} mixedRateDetail={r.mixedRateDetail} />);
      expect(screen.getAllByTestId("lot-detail-row-rate-group").map((td) => td.textContent)).toEqual(["20~25%", "30%"]);
      expect(screen.queryByTestId("lot-detail-mixed-rate")).toBeNull();
      expect(text()).not.toMatch(/0\.0%|undefined|NaN/);
      cleanup();
    }
  });
  const strip = (r: StockTransferResult): StockTransferResult => ({ ...r, mixedRateDetail: undefined, lotHoldingMix: undefined, lotHoldingSplitsRate: undefined });
  it("다종목 — 신고서 05·06·23·23-1행과 합산 카드가 같은 판정을 쓴다", async () => {
    const agg: StockTransferAggregateResult = await post({ items: [MIXED, loss(40_000_000)].map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });
    for (const r of [agg, { ...agg, items: agg.items.map(strip) }]) {
      const rows = table(r.items[1], r);
      expect(row(rows, "05. ")!.values).toMatchObject({ stock0: "75개월 (최장)", stock1: "75개월" });
      expect(row(rows, "06. ")!.values).toMatchObject({ stock0: "일부 해당", stock1: "해당없음" });
      expect(row(rows, "23. ")!.values.stock0).toMatch(/^단기 30% · 장기 20/);
      expect(row(rows, "23-1.")!.values.stock0).toBe("단기분 30% 그룹 · 장기분 20~25% 그룹");
      render(<StockAggregateSummaryCard aggregate={r} names={["가", "나"]} />);
      const rate = (name: string) => within(screen.getByText(name).closest("tr")!).getAllByRole("cell")[4].textContent;
      expect([rate("가"), rate("나")]).toEqual(["혼합", "0%"]);
      cleanup();
    }
  });
  it("통산으로 30%만 남은 옛 결과는 30% 한 세율로 적는다", async () => {
    const agg: StockTransferAggregateResult = await post({ items: [MIXED, loss(150_000_000)].map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });
    for (const r of [agg, { ...agg, items: agg.items.map(strip) }]) {
      const rows = table(r.items[1], r);
      expect(row(rows, "06. ")!.values.stock0).toBe("일부 해당");
      expect(row(rows, "23. ")!.values.stock0).toBe("30%");
      expect(row(rows, "23-1.")!.values.stock0).toBe("30% 그룹 (비중소 대주주 1년 미만)");
    }
  });
  it("중소기업 대주주는 매수 건이 섞여도 세율이 하나다 — 옛 결과도 같다", async () => {
    const r = await calc({ ...MIXED, isSmallMediumEnterprise: true });
    for (const x of [r, strip(r)]) {
      const rows = table(x);
      expect(row(rows, "05. ")!.values.total).toBe("75개월 (최장)");
      expect(row(rows, "06. ")!.values.total).toBe("해당없음");
      expect(row(rows, "23. ")!.values.total).toBe("20%");
    }
  });
  it("저장된 보유기간이 가장 오래 보유한 매수 건의 것이 아니면 「최장」이라고 적지 않는다", async () => {
    const r = { ...strip(await calc(MIXED)), holdingPeriodMonths: 3, holdingPeriodDays: 108 };
    expect(row(table(r), "05. ")!.values.total).toBe("3개월");
  });
  it("보유 구분 echo도 없고 단기 행에 이익이 없으면 단기 행은 「-」", async () => {
    const r = await calc(split([buy("l", "2020-01-02", 1_000, 9_000), buy("s", "2026-01-02", 1_000, 40_000)], [[SALE, 2_000, 30_000]]));
    expect(lotRateGroupLabels({ ...r, lotHoldingSplitsRate: undefined })).toEqual({ short: "-", long: "20~25%" });
  });
});

describe("검증 지적 — 통산으로 한 세율만 남은 종목의 화면", () => {
  it.each([150_000_000, 890_000_000])("차손 %i — 「나눠 계산했습니다」가 없다", async (amount) => {
    const agg: StockTransferAggregateResult = await post({ items: [loss(amount), MIXED].map((f) => buildStockTransferApiBody(f)), deductionMode: "aggregate" });
    render(<StockTransferTaxResultView result={agg.items[1]} aggregate={{ items: agg.items, aggregated: agg }} shareCount={10_000} />);
    expect(text()).not.toContain("나눠 계산했습니다");
  });
});

describe("검증 지적 — 한 증여 건이 1년 안팎의 매도에 걸친 이월과세 카드", () => {
  const gift = { ...buy("g", "2025-02-10", 200, 60_000), acquisitionCause: "carryover_gift", donorAcquisitionDate: "2015-03-02", donorAcquisitionPrice: "20000", donorRelation: "spouse" } as AcquisitionLotForm;
  const minor: F = { marketType: "unlisted", isMajorShareholder: false, selfShareRatio: "0.1", selfMarketCap: "1000000" };
  const show = async (second: string) => {
    const r = await calc(split([gift], [["2026-01-10", 100, 180_000], [second, 100, 180_000]], minor));
    render(<StockTransferTaxResultView result={r} shareCount={200} />);
    return r;
  };
  it("카드와 상단 안내가 1년이 지난 매도분의 기준을 한 줄 적는다", async () => {
    const r = await show("2026-04-20");
    const line = "증여받은 날부터 1년이 지나 판 주식(매수 건 #1 100주)에는 이월과세를 적용하지 않고, 취득가액 계산에는 증여받은 날의 평가액을, 보유기간 계산에는 증여받은 날을 썼습니다.";
    expect(screen.getByTestId("carryover-after-one-year").textContent).toBe(line);
    expect(r.warnings.filter((w) => w.includes(line))).toHaveLength(1);
    expect(text().split(line)).toHaveLength(3); // 상단 안내 + 카드
  });
  it("모두 1년 안이면 적지 않는다", async () => {
    await show("2026-02-10");
    expect(screen.queryByTestId("carryover-after-one-year")).toBeNull();
    expect(text()).not.toContain("1년이 지나 판 주식");
  });
});

describe("ST-49 — 분할의 증권거래세 참고 금액", () => {
  const stale = (o: F) => split([buy("a", "2020-01-02", 2_000, 10_000)], [[SALE, 2_000, 30_000]], o);
  const card = (f: StockTransferFormData) => {
    render(<Step3 form={f} onChange={() => {}} />);
    return screen.queryByText("증권거래세 참고 (정보용)")?.parentElement?.textContent ?? "";
  };

  it.each([
    ["옛 총액 300,000,000이 남음", { transferActualInputMode: "total", transferTotalPrice: "300000000" }],
    ["총액이 비어 있음", { transferActualInputMode: "total", transferTotalPrice: "" }],
  ] as [string, F][])("%s — 매도 건 합계 60,000,000 → 120,000, 결과와 같다", async (_, o) => {
    const shown = card(stale(o));
    expect(shown).toContain("양도가액 60,000,000");
    expect(shown).toContain("합계 120,000");
    expect(shown).not.toContain("600,000");
    const r = await calc(stale(o));
    expect(r.securitiesTransactionTax!.totalTax).toBe(120_000);
  });
  it("교환 금액이 남아 있어도 매도 건 합계를 쓴다", () => {
    expect(card(stale({ transferPriceMode: "exchange", exchangePropertyValue: "180000000" }))).toContain("양도가액 60,000,000");
  });
  it("매도 단가가 비면 카드를 내지 않는다", () => {
    expect(card(split([buy("a", "2020-01-02", 2_000, 10_000)], [[SALE, 2_000, 0]], { transferTotalPrice: "300000000" }))).toBe("");
  });
  it.each([
    ["합계", { transferActualInputMode: "total", transferTotalPrice: "300000000" }, "300,000,000"],
    ["1주당", { transferActualInputMode: "per_share", perShareTransferPrice: "50000", shareCount: "1000" }, "50,000,000"],
    ["교환", { transferPriceMode: "exchange", exchangePropertyValue: "100000000", exchangeCash: "80000000" }, "180,000,000"],
  ] as [string, F, string][])("단건 %s 입력은 종전과 같다", (_, o, price) => {
    expect(card(majorForm({ marketType: "kospi", acquisitionDate: "2020-01-02", transferDate: SALE, ...o }))).toContain(`양도가액 ${price}`);
  });
});

describe("ST-52 — 이동평균법 안내", () => {
  it("분할 화면에 「총평균법」이 없고 미리보기는 참고용이라고 적는다", () => {
    render(<Step1 form={split([buy("a", "2022-01-03", 1_000, 10_000), buy("b", "2026-03-02", 1_000, 30_000)], [[SALE, 1_000, 50_000]], { costAllocationMethod: "moving_avg" })} onChange={() => {}} />);
    expect(text()).not.toContain("총평균법");
    expect(text()).toContain("매도 시점까지의 취득분으로 평균단가를 다시 계산합니다 (이동평균법)");
    expect(screen.getByText(/참고용 평균단가/).textContent).toContain("정확한 값은 계산 결과 참조");
  });
});

describe("⑧이 막으면 고칠 칸이 그 단계 화면에 있다", () => {
  const lots = [buy("a", "2021-03-02", 1_000, 10_000), buy("b", "2026-05-15", 1_000, 10_000)];
  const match = (transferLotId: string, acquisitionLotId: string, shareCount: string) => ({ transferLotId, acquisitionLotId, shareCount });
  const lotsOnly = (o: F) =>
    majorForm({
      marketType: "kospi", acquisitionActualInputMode: "lots", acquisitionDate: "2021-03-02", transferDate: SALE,
      shareCount: "1000", perShareTransferPrice: "50000", acquisitionLots: lots, ...o,
    });
  const bonus = (eventDate: string) => [{ type: "bonus_capital_reserve" as const, eventDate, ratio: "0.5", notes: "" }];

  it("분할 — 매도일 뒤 매수 건 배정: 1단계 배정 칸에 번호와 날짜가 보인다", () => {
    const f = split(lots, [[SALE, 1_000, 50_000]], {
      costAllocationMethod: "specific",
      specificMatchings: [match("t1", "a", "500"), match("t1", "b", "500")],
    });
    expect(errorsOf(validateStep1(f))).toEqual(["개별법: 매수 #2(2026-05-15 취득)는 매도 #1의 매도일(2026-04-20) 뒤에 취득해 그 매도에 배정할 수 없습니다"]);
    render(<Step1 form={f} onChange={() => {}} />);
    expect(screen.getAllByText("매도 #1 · 2026-04-20")).toHaveLength(2);
    expect(screen.getByText("매수 #2 · 2026-05-15")).toBeTruthy();
  });
  it("분할 — 목록에 없는 매수 건: 배정 행이 다시 고르라고 적고 내부 식별자를 보이지 않는다", () => {
    const f = split([lots[0]], [[SALE, 1_000, 50_000]], { costAllocationMethod: "specific", specificMatchings: [match("t1", "내부-id", "1000")] });
    expect(errorsOf(validateStep1(f))).toContain("개별법: 배정한 매수 건이 목록에 없습니다. 매수 건을 다시 선택하세요");
    render(<Step1 form={f} onChange={() => {}} />);
    expect(screen.getByText("목록에 없음 — 다시 선택")).toBeTruthy();
    expect(text()).not.toContain("내부-id");
  });
  it("분할 — 증자 뒤 보유 수량 초과: 1단계에 매도 주식수·자본조정 칸이 있다", () => {
    const f = split([lots[0]], [[SALE, 2_000, 50_000]], { capitalAdjustments: bonus("2023-01-02") });
    expect(errorsOf(validateStep1(f)).join()).toContain("시점 보유 1500주");
    render(<Step1 form={f} onChange={() => {}} />);
    expect(text()).toContain("매도 > 그 시점 보유 수량");
    expect(screen.getByTestId("capital-adjustment-0-ratio")).toBeTruthy();
  });
  it("일자별 다건 — 매도일 뒤 매수 건 배정: 2단계 매수 건마다 배정 칸이 있다", () => {
    const f = lotsOnly({ costAllocationMethod: "specific", specificMatchings: [match("x", "a", "500"), match("x", "b", "500")] });
    expect(errorsOf(validateStep1(f))).toEqual([]);
    expect(errorsOf(validateStep2(f))).toEqual(["개별법: 매수 #2(2026-05-15 취득)는 매도일(2026-04-20) 뒤에 취득해 그 매도에 배정할 수 없습니다"]);
    render(<Step2 form={f} onChange={() => {}} />);
    expect(screen.getAllByText("이 양도에 배정 수량")).toHaveLength(2);
    expect(screen.getByText("매수 #2")).toBeTruthy();
  });
  it("일자별 다건 — 가장 이른 매수일 이전 증자: 2단계에 발생일 칸이 있다", () => {
    const f = lotsOnly({ acquisitionLots: [lots[0]], capitalAdjustments: bonus("2021-03-02") });
    expect(errorsOf(validateStep2(f)).join()).toContain("발생일이 가장 이른 매수일 이전입니다");
    render(<Step2 form={f} onChange={() => {}} />);
    expect(screen.getByTestId("capital-adjustment-0-ratio")).toBeTruthy();
    expect(text()).toContain("자본조정 #1");
  });
  it("분할 — 자본조정 빈 행: 1단계와 2단계 모두 비율 칸이 있다", () => {
    const f = split([lots[0]], [[SALE, 1_000, 50_000]], { capitalAdjustments: [{ type: "bonus_capital_reserve", eventDate: "", ratio: "", notes: "" }] });
    for (const [validate, Step] of [[validateStep1, Step1], [validateStep2, Step2]] as const) {
      expect(errorsOf(validate(f))).toEqual(["자본조정 #1: 비율은 0보다 커야 합니다", "자본조정 #1: 발생일을 입력하세요"]);
      render(<Step form={f} onChange={() => {}} />);
      expect(screen.getByTestId("capital-adjustment-0-ratio")).toBeTruthy();
      cleanup();
    }
  });

  /** 화면 조작이 폼을 바꾸는 시험용 틀 */
  function drive(initial: StockTransferFormData) {
    const ref = { current: initial };
    function Host() {
      const [form, setForm] = useState(initial);
      return (
        <Step1
          form={form}
          onChange={(patch) => {
            ref.current = { ...ref.current, ...patch };
            setForm(ref.current);
          }}
        />
      );
    }
    render(<Host />);
    return ref;
  }
  it("일자별 다건 → 1주당 단가 → 분할: 옛 배정을 비운다", () => {
    const form = drive(
      lotsOnly({ acquisitionActualInputMode: "per_share", perShareAcquisitionPrice: "10000", costAllocationMethod: "specific", specificMatchings: [match("__synth_single_transfer__", "a", "1000")] }),
    );
    fireEvent.click(screen.getByRole("radio", { name: /분할 양도/ }));
    expect(form.current.lotsMode).toBe("split");
    expect(form.current.specificMatchings).toEqual([]);
    expect(text()).not.toContain("목록에 없음");
  });
  it("일자별 다건 → 분할: 배정은 첫 매도 건의 것으로 옮긴다(종전과 같다)", () => {
    const form = drive(lotsOnly({ costAllocationMethod: "specific", specificMatchings: [match("__synth_single_transfer__", "a", "1000")] }));
    fireEvent.click(screen.getByRole("radio", { name: /분할 양도/ }));
    expect(form.current.specificMatchings).toEqual([match(form.current.transferLots[0].id, "a", "1000")]);
  });
  it("이미 저장된 폼 — 없는 매도 건을 가리키는 배정 행이 보이고 지우면 막힘이 풀린다", () => {
    const form = drive(
      split([lots[0]], [[SALE, 1_000, 50_000]], {
        costAllocationMethod: "specific",
        specificMatchings: [match("__synth_single_transfer__", "old", "1000"), match("t1", "a", "1000")],
      }),
    );
    expect(errorsOf(validateStep1(form.current))).toEqual(["개별법: 배정한 매도 건이 목록에 없습니다. 매도 건을 다시 선택하거나 그 배정 행을 지우세요"]);
    const stale = screen.getAllByText("목록에 없음 — 다시 선택");
    expect(stale).toHaveLength(2); // 매도 칸 · 매수 칸
    expect(text()).not.toContain("__synth");
    const rowBox = stale[0].closest(".border-fuchsia-300")!;
    fireEvent.click(within(rowBox as HTMLElement).getAllByRole("button").at(-1)!);
    expect(form.current.specificMatchings).toEqual([match("t1", "a", "1000")]);
    expect(errorsOf(validateStep1(form.current))).toEqual([]);
  });
});
