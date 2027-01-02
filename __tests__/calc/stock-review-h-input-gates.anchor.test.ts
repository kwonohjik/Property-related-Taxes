/**
 * 주식 양도세 리뷰 H 묶음 — 입력 검사(⑧·⑫) (설계서 docs/02-design/features/stock-review-medium-H.design.md)
 *
 * ST-26 증여자 환산의 분자(Q-8) · ST-27 보조 취득일의 순서 · ST-29·31 숨은 칸 · 이월과세 비교 단위 상한 10건
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateFilingItems } from "@/lib/calc/stock-transfer-tax-validate";
import { validateStep1, validateStep2 } from "@/lib/calc/stock-transfer-tax-validate";
import { stockTransferAggregateInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import type { AcquisitionLotForm, TransferLotForm } from "@/lib/stores/calc-wizard-stock-types";

type F = Partial<StockTransferFormData>;

/** 코스피 대주주 · 비중소 · 1,000주 · 취득 2021-03-02 @100,000 · 양도 2026-04-20 @180,000 */
const form = (o: F = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "가나",
  marketType: "kospi",
  isMajorShareholder: true,
  selfShareRatio: "10",
  selfMarketCap: "10000000000",
  totalIssuedShares: "1000000",
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2021-03-02",
  transferDate: "2026-04-20",
  shareCount: "1000",
  transferPriceMode: "actual",
  transferActualInputMode: "per_share",
  perShareTransferPrice: "180000",
  acquisitionMode: "actual",
  acquisitionActualInputMode: "per_share",
  perShareAcquisitionPrice: "100000",
  expenseMode: "actual",
  actualExpenses: "0",
  filingType: "preliminary",
  filingDate: "2026-08-31",
  ...o,
});

const buy = (o: Partial<AcquisitionLotForm> = {}): AcquisitionLotForm =>
  ({ id: "a1", acquisitionDate: "2021-03-02", shareCount: "1000", perShareAcquisitionPrice: "100000", acquisitionCause: "purchase", ...o }) as AcquisitionLotForm;
const sell = (o: Partial<TransferLotForm> = {}): TransferLotForm =>
  ({ id: "t1", transferDate: "2026-04-20", shareCount: "1000", perShareTransferPrice: "180000", ...o }) as TransferLotForm;

const LOTS: F = { acquisitionActualInputMode: "lots" };

const fe = (f: StockTransferFormData) => [...validateStep1(f), ...validateStep2(f)].filter((e) => e.severity === "error");
const fields = (f: StockTransferFormData) => fe(f).map((e) => e.field);

async function post(body: unknown) {
  const req = new Request("http://localhost/api/calc/stock-transfer", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify(body),
  });
  const res = await POST(req as never);
  return { status: res.status, json: await res.json() };
}
const api = (f: StockTransferFormData) => post(buildStockTransferApiBody(f));
const messages = (r: { json: { issues?: { message: string }[] } }) => (r.json.issues ?? []).map((i) => i.message);

async function expectTax(f: StockTransferFormData, tax: number) {
  expect(fe(f)).toEqual([]);
  const r = await api(f);
  expect(r.status, JSON.stringify(r.json).slice(0, 300)).toBe(200);
  expect(r.json.result.finalTax).toBe(tax);
}
/** ⑧·⑫가 같은 문구로 막는다 */
async function expectBlocked(f: StockTransferFormData, field: string, message: string) {
  expect(fe(f).filter((e) => e.field === field).map((e) => e.message)).toContain(message);
  const r = await api(f);
  expect(r.status).toBe(400);
  expect(messages(r)).toContain(message);
}

describe("ST-26 — 환산 방식이면 증여자 취득 당시 기준시가가 있어야 한다 (Q-8)", () => {
  const MSG = "증여자 취득 당시 기준시가(1주당)를 입력하세요 — 증여자 기준 환산의 분자입니다 (소득세법 §97의2①1호 · 시행령 §176의2②1호)";
  /** 코스닥 대주주 · 10,000주 · 증여 2025-08-04 평가 80,000 · 양도 100,000 · 양도 기준시가 50,000 */
  const donor = (o: F = {}) =>
    form({
      marketType: "kosdaq",
      acquisitionCause: "carryover_gift",
      acquisitionDate: "2025-08-04",
      donorAcquisitionDate: "2015-03-01",
      donorRelation: "spouse",
      donorAcquisitionMethod: "estimated",
      shareCount: "10000",
      perShareTransferPrice: "100000",
      perShareAcquisitionPrice: "80000",
      transferDatePriceAvg1Month: "50000",
      ...o,
    });

  it.each([["빈칸", ""], ["0", "0"]])("%s → ⑧ 오류 · ⑫ 400", async (_l, v) => {
    await expectBlocked(donor({ donorAcquisitionStdPrice: v }), "donorAcquisitionStdPrice", MSG);
  });
  it("39,000이면 계산된다 — 증여자 환산 78,000원이 평가액보다 낮지만 단기 30%인 미적용 쪽이 커서 59,250,000", async () => {
    await expectTax(donor({ donorAcquisitionStdPrice: "39000" }), 59_250_000);
  });
  it("실지거래가액·매매사례 방식의 빈 기준시가는 막지 않는다", () => {
    expect(fields(donor({ donorAcquisitionMethod: "actual", donorAcquisitionPrice: "20000" }))).toEqual([]);
    const sale = validateStep1(donor({ marketType: "unlisted", donorAcquisitionMethod: "sale_case", donorAcquisitionMarketSamplePrice: "20000" }));
    expect(sale.filter((e) => e.field === "donorAcquisitionStdPrice").map((e) => e.severity)).toEqual(["warning"]);
  });
});

describe("ST-27 — 보조 취득일은 이번 취득일보다 늦을 수 없다 (소득세법 §104②)", () => {
  const INH = "피상속인 취득일은 상속개시일보다 늦을 수 없습니다 (소득세법 §104②1호)";
  const GIFT = "증여자 취득일은 증여받은 날보다 늦을 수 없습니다 (소득세법 §104②2호)";
  const MERGER = "종전 주식 취득일은 합병·분할로 취득한 날보다 늦을 수 없습니다 (소득세법 §104②3호)";
  const inherited = (d: string, o: F = {}) => form({ acquisitionCause: "inheritance", decedentAcquisitionDate: d, ...o });
  const gift: F = { acquisitionCause: "carryover_gift", acquisitionDate: "2025-08-04", donorRelation: "spouse", donorAcquisitionPrice: "20000" };

  it.each(["2012-11-05", "2021-03-02"])("상속 · 피상속인 %s(같은 날 허용) → 15,500,000", async (d) => {
    await expectTax(inherited(d), 15_500_000);
  });
  it.each(["2021-03-03", "2025-11-05", "2026-11-05"])("상속 · 피상속인 %s → 오류 (종전 단기 30% 23,250,000)", async (d) => {
    await expectBlocked(inherited(d), "decedentAcquisitionDate", INH);
  });
  it("합병 · 종전 주식 2025-11-05 → 오류", async () => {
    await expectBlocked(form({ acquisitionCause: "merger_split", preMergerAcquisitionDate: "2025-11-05" }), "preMergerAcquisitionDate", MERGER);
  });
  it("이월과세 증여 2025-08-04 · 증여자 2025-12-05 → 오류, 같은 날은 통과", async () => {
    await expectBlocked(form({ ...gift, donorAcquisitionDate: "2025-12-05" }), "donorAcquisitionDate", GIFT);
    expect(fields(form({ ...gift, donorAcquisitionDate: "2025-08-04" }))).toEqual([]);
  });

  describe.each([
    ["일자별 다건", (l: AcquisitionLotForm) => form({ ...LOTS, acquisitionLots: [buy(), l], shareCount: "2000" })],
    ["분할", (l: AcquisitionLotForm) => form({ lotsMode: "split", acquisitionLots: [buy(), l], transferLots: [sell({ shareCount: "2000" })] })],
  ] as const)("%s의 매수 건", (_l, build) => {
    it.each([
      ["상속", { acquisitionCause: "inheritance", decedentAcquisitionDate: "2025-11-05" }, "decedentAcquisitionDate", INH],
      ["합병", { acquisitionCause: "merger_split", preMergerAcquisitionDate: "2025-11-05" }, "preMergerAcquisitionDate", MERGER],
      ["이월과세", { acquisitionCause: "carryover_gift", acquisitionDate: "2025-08-04", donorAcquisitionDate: "2025-12-05", donorAcquisitionPrice: "20000", donorRelation: "spouse" }, "donorAcquisitionDate", GIFT],
    ] as const)("%s", async (_c, o, key, msg) => {
      await expectBlocked(build(buy({ id: "a2", ...(o as Partial<AcquisitionLotForm>) })), `acquisitionLots[1].${key}`, `매수 lot #2: ${msg}`);
    });
  });

  it("분할에서 숨은 단건 칸의 늦은 날짜는 보지 않는다", async () => {
    await expectTax(inherited("2026-11-05", { lotsMode: "split", acquisitionLots: [buy()], transferLots: [sell()] }), 15_500_000);
  });
});

describe("ST-29 — 매매사례 방식은 화면에 있는 사례가액만 쓴다", () => {
  const sample = (o: F = {}) =>
    form({
      marketType: "unlisted",
      isMajorShareholder: false,
      selfShareRatio: "1",
      selfMarketCap: "100000000",
      combinedShareRatio: "1",
      combinedMarketCap: "100000000",
      shareCount: "20000",
      perShareTransferPrice: "50000",
      acquisitionMode: "sale_case",
      expenseMode: "estimated",
      perShareAcquisitionPrice: "40000",
      acquisitionYearNetIncomePerShare: "8000",
      acquisitionYearNetAssetPerShare: "8000",
      ...o,
    });
  it("사례가액이 비면 숨은 1주당 취득가액이 있어도 오류 · body에도 싣지 않는다 (종전 39,180,000)", async () => {
    const f = sample({ acquisitionMarketSamplePrice: "" });
    expect(buildStockTransferApiBody(f)).not.toHaveProperty("perShareAcquisitionPrice");
    await expectBlocked(f, "acquisitionMarketSamplePrice", "취득 매매사례 1주당 가액을 입력하세요 (소득세법 시행령 §176의2③1호)");
  });
  it("사례가액 40,000 → 39,180,000", async () => {
    await expectTax(sample({ acquisitionMarketSamplePrice: "40000", perShareAcquisitionPrice: "1" }), 39_180_000);
  });
});

describe("ST-31 — 매수 건 시계열 검사는 그 칸이 화면에 있을 때만 한다", () => {
  const stale = { shareCount: "20000", acquisitionLots: [buy({ shareCount: "8000" })] };
  it("1주당 입력으로 바꾸면 남은 매수 건 8,000주를 보지 않는다 → 384,375,000", async () => {
    await expectTax(form(stale), 384_375_000);
  });
  it.each([["합계 입력", { acquisitionActualInputMode: "total", acquisitionTotalPrice: "2000000000" }], ["환산", { acquisitionMode: "estimated" }]] as const)("%s도 같다", (_l, o) => {
    expect(fields(form({ ...stale, ...(o as F) }))).not.toContain("shareCount");
  });
  it("일자별 다건으로 되돌리면 주식수 오류가 다시 나온다", () => {
    expect(fields(form({ ...stale, ...LOTS }))).toContain("shareCount");
  });
  it("분할 모드의 매수 부족은 그대로 막는다", () => {
    expect(fields(form({ lotsMode: "split", acquisitionLots: [buy({ shareCount: "8000" })], transferLots: [sell({ shareCount: "20000" })] }))).toContain("transferLots[0].shareCount");
  });
  it("일자별 다건은 분할에서 남은 매도 행이 아니라 1단계 양도일로 검사한다", async () => {
    const leftover = [sell({ transferDate: "2020-01-02" })];
    await expectTax(form({ ...LOTS, acquisitionLots: [buy()], transferLots: leftover }), 15_500_000);
    expect(fields(form({ ...LOTS, acquisitionLots: [buy({ acquisitionDate: "2026-05-01" })], transferLots: leftover }))).toContain("transferDate");
  });
});

describe("이월과세 비교 단위 상한 10건 — 계산 전에 ⑧·⑫가 막는다", () => {
  const MSG = "이월과세를 비교할 증여 건이 11건입니다. 10건까지만 계산할 수 있습니다.";
  const giftLots = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      buy({ id: `g${i}`, shareCount: "100", acquisitionCause: "carryover_gift", acquisitionDate: "2025-08-04", donorAcquisitionDate: "2015-03-01", donorAcquisitionPrice: "20000", donorRelation: "spouse" }),
    );
  const withGifts = (n: number) => form({ ...LOTS, shareCount: String(n * 100), acquisitionLots: giftLots(n) });

  it("한 종목 11건 → 오류, 10건 → 통과", async () => {
    await expectBlocked(withGifts(11), "acquisitionLots", MSG);
    expect(fe(withGifts(10))).toEqual([]);
    expect((await api(withGifts(10))).status).toBe(200);
  });
  it("증여 후 1년이 지난 건은 세지 않는다", () => {
    const lots = giftLots(11);
    lots[0] = { ...lots[0], acquisitionDate: "2025-02-03" };
    expect(fe(form({ ...LOTS, shareCount: "1100", acquisitionLots: lots }))).toEqual([]);
  });
  it("신고 전체에서 센다 — 6건 + 5건 → 오류, 5건 + 5건 → 통과", async () => {
    expect(validateFilingItems([withGifts(6), withGifts(5)]).map((e) => e.message)).toContain(MSG);
    expect(validateFilingItems([withGifts(5), withGifts(5)])).toEqual([]);
    const items = (a: number, b: number) => ({ items: [withGifts(a), withGifts(b)].map(buildStockTransferApiBody) });
    const r = await post(items(6, 5));
    expect(r.status).toBe(400);
    expect(messages(r)).toContain(MSG);
    expect(stockTransferAggregateInputSchema.safeParse(items(5, 5)).success).toBe(true);
  });
});
