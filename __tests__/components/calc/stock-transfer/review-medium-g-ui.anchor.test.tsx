/**
 * 주식 리뷰 묶음 G 화면 — ST-16·17·18·19·20
 *
 * 설계: docs/02-design/features/stock-review-medium-G.design.md §2~§5
 *
 * 손계산(G19-1): 300,000,000 × 10,000 ÷ 20,000 = 150,000,000 · 개산공제 10,000주 × 10,000 × 1% = 1,000,000
 *  → (300,000,000 − 151,000,000 − 2,500,000) × 20% = 29,300,000
 */

import "fake-indexeddb/auto";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { Step1 } from "@/app/calc/stock-transfer-tax/steps/Step1";
import { Step2 } from "@/app/calc/stock-transfer-tax/steps/Step2";
import { KiwoomAutoFetchButton } from "@/components/calc/stock-transfer/KiwoomAutoFetchButton";
import { KiwoomPostListingAutoFetchButton } from "@/components/calc/stock-transfer/KiwoomPostListingAutoFetchButton";
import { Pre1MonthClosingPriceTable } from "@/components/calc/stock-transfer/Pre1MonthClosingPriceTable";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { PRE1_MONTH_AVG_MISMATCH_MESSAGE } from "@/lib/calc/stock-pre1-month-window";
import { POST_LISTING_YEAR_END_MISSING_MESSAGE } from "@/lib/calc/stock-pre1-month-window";
import { stockChangeResetPatch } from "@/lib/calc/stock-security-change";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

type Form = StockTransferFormData;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to); t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

const baseForm = (o: Partial<Form> = {}): Form => ({
  ...createInitialStockFormData(),
  securityName: "가나",
  securityCode: "111111",
  marketType: "kosdaq",
  selfShareRatio: "3",
  selfMarketCap: "6000000000",
  isMajorShareholder: true,
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2020-01-02",
  transferDate: "2026-06-10",
  shareCount: "10000",
  totalIssuedShares: "1000000",
  transferTotalPrice: "300000000",
  acquisitionMode: "estimated",
  acquisitionStdMode: "monthly_avg",
  acquisitionDatePriceAvg1Month: "10000",
  filingDate: "2026-08-31",
  ...o,
});

const errorFields = (f: Form) =>
  validateAllSteps(f)
    .filter((e) => e.severity === "error")
    .map((e) => e.field);

/** 실제 store처럼 patch를 누적하는 화면 */
function mount(Screen: typeof Step1 | typeof Step2 | typeof Pre1MonthClosingPriceTable, initial: Form) {
  const ref: { form: Form; set: (f: Form) => void } = { form: initial, set: () => {} };
  function Harness() {
    const [form, setForm] = React.useState(initial);
    React.useEffect(() => {
      ref.form = form;
      ref.set = setForm;
    }, [form]);
    return <Screen form={form} onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))} />;
  }
  render(<Harness />);
  return ref;
}

function cell(iso: string): HTMLInputElement | null {
  const label = Array.from(document.querySelectorAll("[data-slot-idx] > span")).find((s) => s.textContent?.includes(iso));
  return label!.parentElement!.querySelector("input");
}
const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });
const pick = (name: string, value: string) =>
  fireEvent.click(document.querySelector(`input[name="${name}"][value="${value}"]`)!);

describe("ST-16 — 표가 저장 구간을 쓴다", () => {
  const dates = days("2015-11-30", "2015-12-30");
  const closings = dates.map((d) => {
    const dow = new Date(d).getUTCDay();
    if (dow === 0 || dow === 6 || d === "2015-12-25") return "";
    return /-12-(29|30)$/.test(d) ? "21000" : "10000";
  });

  it("G16-2 첫 칸을 고쳤다 되돌리면 평균 11,000 그대로", () => {
    const ref = mount(
      Pre1MonthClosingPriceTable,
      baseForm({
        transferDate: "2015-12-31",
        transferPriceDates: dates,
        transferPriceClosing: closings,
        transferDatePriceAvg1Month: "11000",
      }),
    );
    type(cell("2015-11-30")!, "99999");
    expect(ref.form.transferDatePriceAvg1Month).not.toBe("11000");
    type(cell("2015-11-30")!, "10000");
    expect(ref.form.transferDatePriceAvg1Month).toBe("11000");
    expect(ref.form.transferPriceDates).toEqual(dates);
  });

  it("연말은 쉰 날만 잠긴다 — 2015-12-31은 잠기고 12-29·30은 열린다", () => {
    mount(Pre1MonthClosingPriceTable, baseForm({ transferDate: "2016-01-04" }));
    expect(cell("2015-12-31")).toBeNull();
    expect(cell("2015-12-30")).not.toBeNull();
    expect(cell("2015-12-29")).not.toBeNull();
  });

  it.each([
    ["1989-12-28", true],
    ["1990-12-26", false],
    ["1989-06-15", false],
  ])("연말 휴장일을 모르는 해의 안내 — 기준일 %s: %s", (transferDate, shown) => {
    mount(Pre1MonthClosingPriceTable, baseForm({ transferDate }));
    expect(screen.queryByTestId("pre1-month-year-end-unknown-transfer") !== null).toBe(shown);
  });
});

describe("ST-19 — 일자별로 돌아오면 표 평균이 전송된다", () => {
  it("G19-1 양도일 쪽: 일자별 20,000 → 직접 25,000 → 일자별 · 세액 29,300,000", async () => {
    const ref = mount(Step2, baseForm());
    pick("transferStdInputMode", "daily");
    type(cell("2026-06-10")!, "20000");
    pick("transferStdInputMode", "direct");
    type(screen.getByPlaceholderText("양도일 이전 1개월 종가평균 (1주당)"), "25000");
    expect(ref.form.transferDatePriceAvg1Month).toBe("25000");
    pick("transferStdInputMode", "daily");
    expect(ref.form).toMatchObject({ transferStdInputMode: "daily", transferDatePriceAvg1Month: "20000" });
    expect(errorFields(ref.form)).toEqual([]);
    expect(screen.getByTestId("pre1-month-replaced-avg-transfer").textContent).toContain("25,000원");

    const res = await POST(
      new Request("http://localhost/api/calc/stock-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(buildStockTransferApiBody(ref.form)),
      }) as never,
    );
    const { result } = await res.json();
    expect([result.acquisitionPrice, result.finalTax]).toEqual([150_000_000, 29_300_000]);
  });

  it("G19-2 취득일 쪽", () => {
    const ref = mount(Step2, baseForm({ transferDatePriceAvg1Month: "20000", acquisitionDate: "2020-02-10" }));
    pick("acquisitionStdInputMode", "daily");
    type(cell("2020-02-10")!, "8000");
    pick("acquisitionStdInputMode", "direct");
    type(screen.getByPlaceholderText("취득일 이전 1개월 종가평균 (1주당)"), "9000");
    pick("acquisitionStdInputMode", "daily");
    expect(ref.form.acquisitionDatePriceAvg1Month).toBe("8000");
    expect(screen.getByTestId("pre1-month-replaced-avg-acquisition").textContent).toContain("9,000원");
  });

  it("G19-3 종가 없이 눌러 보고 돌아오면 직접 입력한 값이 남는다", () => {
    const ref = mount(Step2, baseForm({ transferDatePriceAvg1Month: "25000" }));
    pick("transferStdInputMode", "daily");
    expect(errorFields(ref.form)).toContain("transferPriceClosing");
    pick("transferStdInputMode", "direct");
    expect(ref.form.transferDatePriceAvg1Month).toBe("25000");
    expect(errorFields(ref.form)).toEqual([]);
  });

  it("G19-5 저장 자료의 평균이 표와 다르면 표가 알리고 버튼으로 풀린다", () => {
    const dates = days("2026-05-10", "2026-06-10");
    const ref = mount(
      Step2,
      baseForm({
        transferStdInputMode: "daily",
        transferPriceDates: dates,
        transferPriceClosing: dates.map((d) => (d === "2026-06-10" ? "20000" : "")),
        transferDatePriceAvg1Month: "25000",
      }),
    );
    expect(errorFields(ref.form)).toEqual(["transferPriceClosing"]);
    expect(screen.getByTestId("pre1-month-stale-transfer").textContent).toContain(PRE1_MONTH_AVG_MISMATCH_MESSAGE);
    fireEvent.click(screen.getByRole("button", { name: "현재 구간으로 평균 다시 계산" }));
    expect(ref.form.transferDatePriceAvg1Month).toBe("20000");
    expect(screen.queryByTestId("pre1-month-stale-transfer")).toBeNull();
    expect(errorFields(ref.form)).toEqual([]);
  });
});

describe("ST-17 — 상장일을 바꾸면 옛 종가·평균을 비운다", () => {
  const dates = days("2021-03-02", "2021-04-02");
  const listed = (o: Partial<Form> = {}) =>
    baseForm({
      transferDatePriceAvg1Month: "20000",
      acquisitionStdMode: "post_listing",
      unlistedDetailMode: "simple",
      listingStdInputMode: "daily",
      listingDate: "2021-03-02",
      listingPriceDates: dates,
      listingPriceClosing: dates.map((d) => ([0, 6].includes(new Date(d).getUTCDay()) ? "" : "20000")),
      ...o,
    });
  const listingDateCard = () =>
    within(screen.getByText("상장일", { selector: "label *" }).closest("[data-slot='field-card']") as HTMLElement);

  it("G17-1 월 06 · 일 01 타이핑", () => {
    const ref = mount(Step2, listed());
    type(listingDateCard().getByLabelText("월"), "06");
    type(listingDateCard().getByLabelText("일"), "01");
    expect(ref.form.listingDate).toBe("2021-06-01");
    expect(ref.form.listingPriceDates[0]).toBe("2021-06-01");
    expect(ref.form.listingPriceClosing).toEqual([]);
    expect(cell("2021-06-01")!.value).toBe("");
    expect(errorFields(ref.form)).toContain("listingPriceClosing");
  });

  it("G17-2 일만 02 → 04여도 비운다", () => {
    const ref = mount(Step2, listed());
    type(listingDateCard().getByLabelText("일"), "04");
    expect([ref.form.listingDate, ref.form.listingPriceClosing]).toEqual(["2021-03-04", []]);
  });

  it("G17-3 직접 입력한 평균도 비운다", () => {
    const ref = mount(Step2, listed({ listingStdInputMode: "direct", listingDatePriceAvg1Month: "14166" }));
    type(listingDateCard().getByLabelText("일"), "04");
    expect(ref.form.listingDatePriceAvg1Month).toBe("");
    expect(errorFields(ref.form)).toContain("listingDatePriceAvg1Month");
  });

  it("G17-4 같은 날짜가 다시 들어오면 그대로 둔다", () => {
    const initial = listed();
    const ref = mount(Step2, initial);
    type(listingDateCard().getByLabelText("일"), "02");
    expect(ref.form.listingPriceClosing).toEqual(initial.listingPriceClosing);
  });
});

describe("조회하는 동안 입력이 바뀌면 늦은 응답을 쓰지 않는다", () => {
  const pending = () => {
    let respond: (v: unknown) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise((r) => { respond = r; })));
    return (slotDates: string[]) =>
      act(async () =>
        respond({
          ok: true,
          status: 200,
          json: async () => ({
            slotDates, closingPrices: slotDates.map(() => 20_000), weekendLabels: slotDates.map(() => ""),
            average: 20_000, tradingDays: slotDates.length, sum: 20_000 * slotDates.length, tradingHalt: false,
          }),
        }),
      );
  };
  const fetchButton = () => screen.getByRole("button", { name: /양도일 키움 자동조회|조회 중/ });

  it("G-L1 상장일을 바꾼 뒤 온 옛 상장일의 종가", async () => {
    const respond = pending();
    const ref = mount(
      Step2,
      baseForm({
        transferDatePriceAvg1Month: "20000", acquisitionStdMode: "post_listing", unlistedDetailMode: "simple",
        listingStdInputMode: "daily", listingDate: "2021-03-02",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "🔍 키움 자동조회" }));
    act(() => ref.set({ ...ref.form, listingDate: "2021-06-02" }));
    await respond(days("2021-03-02", "2021-04-02"));
    expect([ref.form.listingPriceClosing, ref.form.listingDatePriceAvg1Month]).toEqual([[], ""]);
  });

  it("G-L2 종목을 바꾼 뒤 온 옛 종목의 평균 — 알리고 버린다", async () => {
    const respond = pending();
    const onFill = vi.fn();
    const props = { transferDate: "2026-06-10", marketType: "kosdaq" as const, tradingHalt: false, onFill };
    const { rerender } = render(<KiwoomAutoFetchButton securityCode="111111" {...props} />);
    fireEvent.click(fetchButton());
    rerender(<KiwoomAutoFetchButton securityCode="222222" {...props} />);
    await respond(["2026-06-10"]);
    expect(onFill).not.toHaveBeenCalled();
    expect(screen.getByText(/결과를 쓰지 않았습니다/)).toBeTruthy();
  });

  it("G-L3 화면을 떠난 뒤 온 응답", async () => {
    const respond = pending();
    const onFill = vi.fn();
    render(
      <KiwoomAutoFetchButton securityCode="111111" transferDate="2026-06-10" marketType="kosdaq" tradingHalt={false} onFill={onFill} />,
    );
    fireEvent.click(fetchButton());
    cleanup();
    await respond(["2026-06-10"]);
    expect(onFill).not.toHaveBeenCalled();
  });

  it("G-L4 입력이 그대로면 채운다 (짝)", async () => {
    const respond = pending();
    const ref = mount(Step2, baseForm());
    fireEvent.click(fetchButton());
    await respond(["2026-06-09", "2026-06-10"]);
    expect(ref.form.transferDatePriceAvg1Month).toBe("20000");
  });
});

describe("상장 후 1개월 — 저장 종가에 12-29·30이 빠졌으면 알린다", () => {
  const dates = days("2021-12-10", "2022-01-10");
  const form = (o: Partial<Form>, skip = /-12-(29|30)$/) =>
    baseForm({
      transferDatePriceAvg1Month: "20000", acquisitionStdMode: "post_listing", unlistedDetailMode: "simple",
      listingStdInputMode: "daily", listingDate: "2021-12-10", listingPriceDates: dates,
      listingPriceClosing: dates.map((d) => ([0, 6].includes(new Date(d).getUTCDay()) || skip.test(d) ? "" : "20000")),
      listingDatePriceAvg1Month: "20000",
      ...o,
    });
  const warned = (f: Form) => validateAllSteps(f).filter((e) => e.message === POST_LISTING_YEAR_END_MISSING_MESSAGE);

  it.each([
    ["daily", "listingPriceClosing"],
    ["direct", "listingDatePriceAvg1Month"],
  ] as const)("%s 입력은 경고만 한다", (listingStdInputMode, field) => {
    expect(warned(form({ listingStdInputMode }))).toMatchObject([{ field, severity: "warning" }]);
  });
  it("두 날이 채워졌거나 종가가 없으면 알리지 않는다", () => {
    expect(warned(form({}, /^$/))).toEqual([]);
    expect(warned(form({ listingPriceClosing: [] }))).toEqual([]);
  });
});

describe("ST-18 — 종목이 바뀌면 그 종목에 딸린 값을 비운다", () => {
  const filled = (o: Partial<Form> = {}) =>
    baseForm({
      transferDatePriceAvg1Month: "25000",
      transferPriceDates: ["2026-06-10"],
      transferPriceClosing: ["25000"],
      selfOwnedShares: "5000",
      listingDate: "2021-03-02",
      ...o,
    });
  const code = () => screen.getByPlaceholderText("6자리 숫자");
  const blanked = (f: Form) => {
    const expected = stockChangeResetPatch(f);
    return Object.fromEntries(Object.keys(expected).map((k) => [k, f[k as keyof Form]]));
  };
  const searchResponse = {
    ok: true,
    status: 200,
    json: async () => ({ stockName: "다라", marketTypeStore: "kosdaq", tradingHalt: false }),
  };
  const match = (stockCode: string, stockName: string) => ({
    stockCode, stockName, marketCode: "10", marketName: "코스닥", marketTypeStore: "kosdaq", tradingHalt: false, adminIssue: false,
  });
  async function chooseFromList(m: ReturnType<typeof match>) {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ matches: [m] }) })));
    type(screen.getByPlaceholderText("종목명을 입력하세요"), `${m.stockName} `);
    fireEvent.mouseDown(await screen.findByText(m.stockCode, undefined, { timeout: 2000 }));
  }

  it("G18-1 목록에서 다른 종목을 고르면 비우고 안내한다 · ⑧ 오류", async () => {
    const ref = mount(Step1, filled());
    expect(errorFields(ref.form)).toEqual([]);
    await chooseFromList(match("222222", "다라"));
    expect(ref.form).toMatchObject({ securityCode: "222222", securityName: "다라", marketType: "kosdaq" });
    expect(blanked(ref.form)).toEqual(stockChangeResetPatch(ref.form));
    expect(screen.getByTestId("stock-change-reset-notice")).toBeTruthy();
    expect(errorFields(ref.form)).toEqual(
      expect.arrayContaining(["totalIssuedShares", "transferDatePriceAvg1Month", "acquisitionDatePriceAvg1Month"]),
    );
  });

  it("G18-2·3 코드 칸: 입력 중에는 두고, 나가면 조회가 실패해도 비운다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: "missing_env" }) })));
    const ref = mount(Step1, filled());
    fireEvent.focus(code());
    type(code(), "222222");
    expect(ref.form.transferDatePriceAvg1Month).toBe("25000");
    fireEvent.blur(code());
    expect(blanked(ref.form)).toEqual(stockChangeResetPatch(ref.form));
    await screen.findByText(/자격증명/);
    expect(blanked(ref.form)).toEqual(stockChangeResetPatch(ref.form));
  });

  it("G18-4 조회 응답이 늦게 와도 옛 시가총액으로 대주주가 되살아나지 않는다", async () => {
    let respond: (v: unknown) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise((r) => { respond = r; })));
    const ref = mount(Step1, filled());
    fireEvent.focus(code());
    type(code(), "222222");
    fireEvent.blur(code());
    expect(ref.form.isMajorShareholder).toBe(false);
    await act(async () => respond(searchResponse));
    await waitFor(() => expect(ref.form.securityName).toBe("다라"));
    expect(ref.form.isMajorShareholder).toBe(false);
  });

  it("G18-10 조회가 실패해도 옛 종목의 거래정지 상태가 남지 않는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: "missing_env" }) })));
    const ref = mount(Step1, filled({ kiwoomTradingHalt: true }));
    fireEvent.focus(code());
    type(code(), "222222");
    fireEvent.blur(code());
    await screen.findByText(/자격증명/);
    expect(ref.form.kiwoomTradingHalt).toBe(false);
  });

  it("G18-5 판정 기준일이 비어 자동 판정을 못 해도 대주주가 풀린다", async () => {
    const ref = mount(Step1, filled({ priorYearEndDate: "" }));
    await chooseFromList(match("222222", "다라"));
    expect(ref.form.isMajorShareholder).toBe(false);
  });

  it("G18-6 같은 종목 재선택 · 이름만 수정 · 칸만 지나감은 그대로", async () => {
    const initial = filled();
    const ref = mount(Step1, initial);
    await chooseFromList(match("111111", "가나"));
    vi.stubGlobal("fetch", vi.fn(async () => searchResponse));
    fireEvent.focus(code());
    fireEvent.blur(code());
    await waitFor(() => expect(ref.form.securityName).toBe("다라"));
    type(screen.getByPlaceholderText("종목명을 입력하세요"), "가나우");
    expect(ref.form).toMatchObject(stripMeta(initial));
    expect(screen.queryByTestId("stock-change-reset-notice")).toBeNull();
  });

  it("G18-7 코드가 비어 있다가 고른 종목이면 먼저 적은 평균을 남긴다", async () => {
    const ref = mount(Step1, filled({ securityCode: "" }));
    await chooseFromList(match("222222", "다라"));
    expect(ref.form.transferDatePriceAvg1Month).toBe("25000");
  });

  it("G18-9 화면 그대로 다른 종목 편집으로 바뀐 뒤 코드 칸만 지나가면 그 종목의 값이 남는다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => searchResponse));
    const ref = mount(Step1, filled());
    fireEvent.focus(code());
    fireEvent.blur(code());
    const other = filled({ securityCode: "333333", transferDatePriceAvg1Month: "7000" });
    act(() => ref.set(other));
    fireEvent.focus(code());
    await act(async () => void fireEvent.blur(code()));
    expect(ref.form).toMatchObject({ securityCode: "333333", transferDatePriceAvg1Month: "7000", selfMarketCap: "6000000000" });
  });

  /** 종목명·조회 시각·시장은 조회가 쓰는 값이라 비교에서 뺀다 */
  function stripMeta(f: Form) {
    const { securityName: _n, securityMetaFetchedAt: _t, ...rest } = f;
    return rest;
  }
});

describe("ST-20 — 거래정지 잠금은 코스닥·코넥스 양도일 쪽만", () => {
  const response = (o: object) => ({
    ok: true,
    status: 200,
    json: async () => ({
      slotDates: ["2026-06-09", "2026-06-10"], closingPrices: [10_000, 10_000], weekendLabels: ["", ""],
      average: 10_000, tradingDays: 2, sum: 20_000, tradingHalt: true, currentTradingHalt: true, ...o,
    }),
  });
  const button = () => screen.getByRole("button", { name: /키움 자동조회/ }) as HTMLButtonElement;

  it.each([
    ["kospi", false],
    ["kosdaq", true],
    ["konex", true],
  ] as const)("G20-4 %s 거래정지 종목의 양도일 버튼 잠김: %s", (marketType, locked) => {
    render(
      <KiwoomAutoFetchButton securityCode="111111" transferDate="2026-06-10" marketType={marketType} tradingHalt onFill={() => {}} />,
    );
    expect(button().disabled).toBe(locked);
  });

  it("G20-6 코스피 — 보충 평가로 보내지 않고 종가평균을 쓴다고 알린다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ stockSpecificGapAtAnchor: true })));
    render(
      <KiwoomAutoFetchButton securityCode="111111" transferDate="2026-06-10" marketType="kospi" tradingHalt onFill={() => {}} />,
    );
    fireEvent.click(button());
    await screen.findAllByText(/유가증권시장 상장주식은 거래정지 중이어도/);
    expect(document.body.textContent).not.toContain("보충 평가 토글을 사용하세요");
  });

  it("G20-5 상장 후 1개월 — 현재 상태를 안내만 하고 양도일 쪽 값을 쓰지 않는다", async () => {
    const onFill = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => response({ slotDates: ["2021-03-02", "2021-03-03"] })));
    render(
      <KiwoomPostListingAutoFetchButton securityCode="111111" listingDate="2021-03-02" marketType="kosdaq" onFill={onFill} />,
    );
    fireEvent.click(button());
    await screen.findByText(/위 평균은 상장일 이후 1개월의 종가라 그대로 쓸 수 있습니다/);
    expect(onFill).toHaveBeenCalledTimes(1);
    expect(onFill.mock.calls[0][0]).toMatchObject({ listingDatePriceAvg1Month: "10000" });
    expect(onFill.mock.calls[0][0]).not.toHaveProperty("kiwoomTradingHalt");
  });
});
