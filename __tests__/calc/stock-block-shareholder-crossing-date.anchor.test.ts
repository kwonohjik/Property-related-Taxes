/**
 * 과점주주(법 §94①4 다목) 분할 양도의 양도시기 — 누적 양도가 50% 이상이 된 날 (영 §162①10호)
 * 설계서 docs/02-design/features/stock-review-followup-M.design.md §C
 *
 * 공통 시료: 발행 100,000주 · 취득 10,000원 · 양도 20,000원 · 필요경비 0 · 비상장 · 비중소 대주주
 */
import { describe, it, expect } from "vitest";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { effectiveTransferDate } from "@/lib/calc/stock-effective-transfer-date";
import { asksBlockShareholderCrossingDate } from "@/lib/calc/stock-effective-transfer-date";
import { isBlockShareholderCrossingDateMissing } from "@/lib/calc/stock-effective-transfer-date";
import { buildOtherAssetCandidates, extractTaxYear } from "@/lib/calc/cross-104-5-history";
import { buildStockAggregateSession, selectStockAggregateCandidates } from "@/lib/calc/stock-aggregate-entry";
import { recalcOtherAsset } from "@/lib/calc/cross-104-5-recalc";
import { stockFbLotSaleEra } from "@/lib/calc/stock-family-business-lots";
import { stockFormPreliminaryDeadline } from "@/lib/calc/stock-form-deadline";
import {
  aggregatePriorStockTransfers,
  computeCumulativeTransferRatioPercent,
  filterPriorStockTransferCandidates,
} from "@/lib/calc/stock-prior-transfer-lookup";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep1, validateStep3 } from "@/lib/calc/stock-transfer-tax-validate";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { deadlineFactsBySale } from "@/lib/tax-engine/stock-transfer/stock-transfer-finalize";
import { blockShareholderSplitNotices } from "@/lib/tax-engine/stock-transfer/block-shareholder-split-notices";
import type { CalculationRecord } from "@/lib/storage/types";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { majorForm, post } from "../tax-engine/stock-transfer/carryover-route-fixture";

type F = Partial<StockTransferFormData>;
type Sale = [date: string, shares: number];

const sales = (...list: Sale[]): StockTransferFormData["transferLots"] =>
  list.map(([transferDate, shares], i) => ({
    id: `t${i}`, transferDate, shareCount: String(shares), perShareTransferPrice: "20000",
  }));

const block = (list: Sale[], crossing: string, o: F = {}) =>
  majorForm({
    lotsMode: "split",
    costAllocationMethod: "fifo",
    acquisitionLots: [
      { id: "a", acquisitionDate: "2018-01-02", acquisitionCause: "purchase", shareCount: "60000", perShareAcquisitionPrice: "10000" },
    ],
    transferLots: sales(...list),
    isQualifyingBlockShareholder: true,
    blockShareholderRealEstateRatio: "60",
    blockShareholderOwnershipRatio: "60",
    cumulativeTransferRatio: "55",
    aggregationFirstTransferDate: list[0][0],
    blockShareholderCrossingDate: crossing,
    filingType: "final",
    filingDate: "2027-05-31",
    ...o,
  } as F);

const fe8 = (f: StockTransferFormData) => [...validateStep1(f), ...validateStep3(f)].filter((e) => e.severity === "error");
const fe12 = (f: StockTransferFormData) => {
  const r = addStockRefines(stockTransferInputSchema).safeParse(JSON.parse(JSON.stringify(buildStockTransferApiBody(f))));
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
const calc = (f: StockTransferFormData) => post(buildStockTransferApiBody(f));
const notices = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("§162①10호"));

const TC1: Sale[] = [["2026-01-15", 30_000], ["2026-03-20", 25_000]];
const TC3: Sale[] = [["2026-11-10", 30_000], ["2027-02-10", 25_000]];

describe("양도시기 = 누적 양도가 50% 이상이 된 날", () => {
  it("TC1 확정신고 — 양도일·기한이 50% 도달일을 따른다", async () => {
    const f = block(TC1, "2026-03-20");
    expect(fe8(f)).toEqual([]);
    expect(buildStockTransferApiBody(f).transferDate).toBe("2026-03-20");
    expect(stockFormPreliminaryDeadline(f)).toEqual({ clause: "105-1-1", deadline: "2026-05-31" });
    const r = await calc(f);
    expect(r.calculatedTax).toBe(194_010_000); // 547,500,000 × 42% − 35,940,000
    expect(notices(r)).toHaveLength(1);
    expect(notices(r)[0]).toContain("2026-03-20");
  });

  it("TC2 예정신고 — 50% 전 매도가 다른 달이어도 한 신고다", async () => {
    const f = block(TC1, "2026-03-20", { filingType: "preliminary", filingDate: "2026-05-31" });
    expect(fe8(f)).toEqual([]);
    expect((await calc(f)).calculatedTax).toBe(194_010_000);
  });

  it("TC3 해를 넘겨 50%가 되면 그 해의 양도다", async () => {
    const f = block(TC3, "2027-02-10", { filingType: "preliminary", filingDate: "2027-04-30" });
    expect(fe8(f)).toEqual([]);
    expect(stockFormPreliminaryDeadline(f)?.deadline).toBe("2027-04-30");
    expect((await calc(f)).calculatedTax).toBe(194_010_000);
  });

  describe("세율표도 50% 도달일의 해로 고른다", () => {
    // 과세표준 = 주식수 × 10,000원 − 2,500,000
    it.each([
      ["2022-11-10 매도 → 2023-02-10 도달 (누진공제 19,940,000)", "2022-11-10", 20_000, "2023-02-10", {}, 55_110_000],
      ["같은 시료의 비사업용 토지 과다보유 (9호 +10%p)", "2022-11-10", 20_000, "2023-02-10", { nblRatioOfCorpAssets: "60" }, 74_860_000],
      ["2020-11-10 매도 → 2021-02-10 도달 (45% 구간)", "2020-11-10", 250_000, "2021-02-10", { totalIssuedShares: "1000000" }, 1_058_475_000],
    ] as const)("%s", async (_, sale, shares, crossing, o, tax) => {
      const f = block([[sale, shares]], crossing, {
        filingDate: `${Number(crossing.slice(0, 4)) + 1}-05-31`,
        acquisitionLots: [{ id: "a", acquisitionDate: "2018-01-02", acquisitionCause: "purchase", shareCount: String(shares), perShareAcquisitionPrice: "10000" }],
        ...o,
      } as F);
      expect(fe8(f)).toEqual([]);
      const r = await calc(f);
      expect(r.calculatedTax).toBe(tax);
      // 같은 주식을 도달일에 팔았다고 적은 계산과 같다
      const same = await calc({ ...f, transferLots: sales([crossing, shares]), aggregationFirstTransferDate: crossing });
      expect(same.calculatedTax).toBe(tax);
    });
  });

  it("TC4 앞 회차에 대주주로서 낸 세액은 한 번 뺀다 (영 §168②)", async () => {
    const f = block(TC3, "2027-02-10", { priorMajorShareholderTax: "59500000" });
    expect((await calc(f)).calculatedTax).toBe(134_510_000);
  });

  it("TC10 다른 과점주주가 나중에 50%를 채운 경우 — 기한은 도달일의 달", async () => {
    const f = block([["2026-01-15", 30_000]], "2026-04-10", { filingType: "preliminary", filingDate: "2026-06-30" });
    expect(fe8(f)).toEqual([]);
    expect(fe12(f)).toEqual([]);
    expect(stockFormPreliminaryDeadline(f)?.deadline).toBe("2026-06-30");
    expect(notices(await calc(f))[0]).toContain("2026-04-10");
  });

  it("기한 후 신고 감면의 기한도 50% 도달일로 잰다 · 그 뒤 매도는 각자의 날", () => {
    const d = (s: string) => new Date(s);
    const facts = { isQualifyingBlockShareholder: true, transferDate: d("2026-03-20") } as never as Parameters<typeof deadlineFactsBySale>[0];
    const lots = ["2026-01-15", "2026-03-20", "2026-06-20"].map((s) => ({ transferDate: d(s) }));
    const dates = (o: object) => deadlineFactsBySale({ ...facts, transferLots: lots, ...o }).map((x) => x.transferDate.toISOString().slice(0, 10));
    expect(dates({})).toEqual(["2026-03-20", "2026-03-20", "2026-06-20"]);
    expect(dates({ isQualifyingBlockShareholder: false })).toEqual(["2026-01-15", "2026-03-20", "2026-06-20"]);
  });
});

describe("요건과 필수 입력", () => {
  // 합산기간 최초 양도 2023-02-01 — 2026-01-15에서는 3년 안, 50% 도달일 2026-03-20에서는 3년 밖
  const TC5 = (o: F = {}) =>
    block([["2026-01-15", 30_000], ["2026-03-20", 15_000]], "2026-03-20", { aggregationFirstTransferDate: "2023-02-01", ...o });
  const MSG = "이 날 기준으로 다목 요건이 성립하지 않습니다";

  it("TC5 도달일 기준 3년을 넘으면 ⑧·⑫가 막는다", () => {
    expect(fe8(TC5()).map((e) => [e.field, e.message.includes(MSG)])).toEqual([["blockShareholderCrossingDate", true]]);
    expect(fe12(TC5()).filter((m) => m.includes(MSG))).toHaveLength(1);
  });
  it("TC5-1 라목이 함께 켜져 있어도 막는다 — 50% 도달일은 다목의 양도시기다", () => {
    expect(fe12(TC5({ isHeavyRealEstateForRate: true })).filter((m) => m.includes(MSG))).toHaveLength(1);
  });
  it("TC5-2 다목을 끄면 대주주 세율로 계산한다", async () => {
    const f = TC5({ isQualifyingBlockShareholder: false });
    expect(fe8(f)).toEqual([]);
    expect(buildStockTransferApiBody(f).transferDate).toBe("2026-01-15");
    expect((await calc(f)).calculatedTax).toBe(96_875_000); // 3억 × 20% + 1억4,750만 × 25%
  });
  it("TC6 도달일이 비면 그 칸을 가리켜 막는다 — 연도를 나누라는 안내는 내지 않는다", () => {
    expect(fe8(block(TC1, "")).map((e) => e.field)).toEqual(["blockShareholderCrossingDate"]);
    expect(validateStep1(block(TC3, "")).map((e) => e.field)).toEqual(["blockShareholderCrossingDate"]);
  });
  it("단일 모드는 새 칸을 묻지 않고, 남아 있는 값도 읽지 않는다", () => {
    const f = block(TC1, "2026-03-20", { lotsMode: "single", transferDate: "2026-05-01" });
    expect(effectiveTransferDate(f)).toBe("2026-05-01");
    expect(validateStep1({ ...f, blockShareholderCrossingDate: "" }).some((e) => e.field === "blockShareholderCrossingDate")).toBe(false);
  });
  it("TC11 다목이 아닌 분할 — 남아 있는 도달일을 읽지 않는다", () => {
    expect(effectiveTransferDate(block(TC1, "2026-03-20", { isQualifyingBlockShareholder: false }))).toBe("2026-01-15");
  });
});

describe("합산하는 날짜의 정합 (영 §158② 소급 3년)", () => {
  const BUY = (shares: string): F => ({
    acquisitionLots: [{ id: "a", acquisitionDate: "2018-01-02", acquisitionCause: "purchase", shareCount: shares, perShareAcquisitionPrice: "10000" }] as F["acquisitionLots"],
  });
  const LAST: Sale = ["2026-03-20", 50_000];
  const at8 = (f: StockTransferFormData) => fe8(f).map((e) => e.field);
  /** ⑧·⑫가 같은 문구로 막고 route도 세액을 내지 않는다 */
  const blockedAt = async (f: StockTransferFormData, field: string) => {
    expect(at8(f)).toEqual([field]);
    expect(fe12(f)).toEqual(fe8(f).map((e) => e.message));
    await expect(calc(f)).rejects.toThrow("route 400");
  };

  it("D1 3년보다 앞선 매도 건은 최초 양도일을 늦게 적어도 막는다", async () => {
    await blockedAt(block([["2022-01-15", 30_000], LAST], "2026-03-20", { ...BUY("80000"), cumulativeTransferRatio: "50", aggregationFirstTransferDate: "2026-03-20" }), "transferLots[0].transferDate");
    await blockedAt(block([["2022-01-15", 30_000], ["2026-03-20", 25_000]], "2026-03-20", { aggregationFirstTransferDate: "2026-03-20" }), "transferLots[0].transferDate");
  });
  it("D2 최초 양도일을 2022년으로 적어도 같은 매도 건을 가리킨다 · 매도 건 순서와 무관", async () => {
    await blockedAt(block([["2022-01-15", 30_000], LAST], "2026-03-20", BUY("80000")), "transferLots[0].transferDate");
    await blockedAt(block([LAST, ["2022-01-15", 30_000]], "2026-03-20", { ...BUY("80000"), isHeavyRealEstateForRate: true }), "transferLots[1].transferDate");
  });
  it("D3 그 매도 건을 빼면 2026년 몫만 계산한다", async () => {
    const f = block([LAST], "2026-03-20", { ...BUY("80000"), cumulativeTransferRatio: "50" });
    expect(fe8(f)).toEqual([]);
    expect((await calc(f)).calculatedTax).toBe(173_060_000); // 497,500,000 × 40% − 25,940,000
  });
  it("D4 정확히 3년 전 매도는 합산하고 하루 앞서면 막는다", async () => {
    expect(fe8(block([["2023-03-20", 30_000], LAST], "2026-03-20", BUY("80000")))).toEqual([]);
    expect(fe12(block([["2023-03-20", 30_000], LAST], "2026-03-20", BUY("80000")))).toEqual([]);
    await blockedAt(block([["2023-03-19", 30_000], LAST], "2026-03-20", BUY("80000")), "transferLots[0].transferDate");
  });
  it("D5 최초 양도일이 실제 매도일보다 늦으면 그 칸을 가리켜 막는다 — 분할·단일·일자별 다건", async () => {
    const late: F = { aggregationFirstTransferDate: "2026-03-20" };
    await blockedAt(block(TC1, "2026-03-20", late), "aggregationFirstTransferDate");
    const single: F = { ...late, lotsMode: "single", transferDate: "2026-03-10", acquisitionDate: "2018-01-02", shareCount: "30000", perShareAcquisitionPrice: "10000", perShareTransferPrice: "20000", transferLots: [] };
    await blockedAt(block(TC1, "", single), "aggregationFirstTransferDate");
    await blockedAt(block(TC1, "", { ...single, acquisitionActualInputMode: "lots" }), "aggregationFirstTransferDate");
  });
  it("D6 도달일이 합산기간 최초 양도일보다 앞서면 도달일 칸을 가리켜 막는다", () => {
    expect(at8(block(TC1, "2025-12-01"))).toEqual(["blockShareholderCrossingDate"]);
    expect(at8(block(TC1, "2026-01-15"))).toEqual([]); // 첫 매도에서 바로 50%가 된 경우
  });
  it("D7 다목을 끄면 남은 날짜를 보지 않는다", () => {
    expect(at8(block(TC1, "2025-12-01", { isQualifyingBlockShareholder: false, aggregationFirstTransferDate: "2026-03-20" }))).toEqual([]);
  });
});

describe("다목 칸이 화면에 보일 때만 50% 도달일을 묻는다", () => {
  it.each(["kospi", "kosdaq", "konex", "unlisted"] as const)("기타자산에서 %s로 바꿔도 다목 카드가 보인다 — 도달일을 적었으면 막히지 않는다", (marketType) => {
    const f = { ...block(TC1, "2026-03-20", { marketType: "other_asset" }), marketType };
    expect(asksBlockShareholderCrossingDate(f)).toBe(true);
    expect(fe8(f)).toEqual([]);
    expect(effectiveTransferDate(f)).toBe("2026-03-20");
  });
  it.each([
    ["국외주식", { marketType: "foreign_stock" }],
    ["국외전출세", { marketType: "exit_tax" }],
    ["회원권", { marketType: "other_asset", otherAssetKind: "facility_right" }],
  ] as [string, F][])("%s — 남은 다목 입력을 읽지 않는다", (_n, o) => {
    expect(isBlockShareholderCrossingDateMissing(block(TC1, "", o))).toBe(false);
    expect(effectiveTransferDate(block(TC1, "2026-03-20", o))).toBe("2026-01-15");
    expect(at(block(TC1, "", o))).not.toContain("blockShareholderCrossingDate");
  });
  const at = (f: StockTransferFormData) => validateStep1(f).map((e) => e.field);
});

describe("50%를 넘긴 뒤의 추가 양도 — 확인 필요", () => {
  const MORE: Sale[] = [...TC1, ["2026-06-20", 5_000]];

  it("TC7 예정신고는 달이 달라 막는다(50% 전 매도는 3월로 센다)", () => {
    const f = block(MORE, "2026-03-20", { filingType: "preliminary", filingDate: "2026-05-31" });
    expect(fe8(f).map((e) => e.message)).toEqual([expect.stringContaining("(2026년 3월·2026년 6월)")]);
    expect(fe12(f)).toEqual(fe8(f).map((e) => e.message));
  });
  it("TC8 확정신고는 계산하고 양도시기 확인 필요를 알린다", async () => {
    const f = block(MORE, "2026-03-20");
    expect(fe8(f)).toEqual([]);
    const r = await calc(f);
    expect(r.calculatedTax).toBe(215_010_000); // 597,500,000 × 42% − 35,940,000
    expect(notices(r).some((w) => w.includes("50%를 넘긴 뒤 판 주식") && w.includes("확인 필요"))).toBe(true);
  });
  it("TC9 도달 뒤에 처음 판 경우 — 본인의 매도일을 쓴다", () => {
    expect(effectiveTransferDate(block([["2026-03-20", 30_000]], "2026-01-10"))).toBe("2026-03-20");
  });
});

describe("고지", () => {
  it("다목과 라목에 함께 해당하면 양도시기 적용을 확인 필요로 알린다", async () => {
    const r = await calc(block(TC1, "2026-03-20", { isHeavyRealEstateForRate: true }));
    expect(notices(r).some((w) => w.includes("라목"))).toBe(true);
  });
  it("증권거래세율이 매도일과 다르면 알린다 (2025년과 2026년 사이 세율이 같으면 알리지 않는다)", async () => {
    const stx = async (list: Sale[], crossing: string) =>
      notices(await calc(block(list, crossing, { marketType: "kospi" }))).filter((w) => w.includes("증권거래세"));
    expect(await stx(TC3, "2027-02-10")).toEqual([]);
    expect(await stx([["2025-11-10", 30_000], ["2026-02-10", 25_000]], "2026-02-10")).toHaveLength(1);
  });
  it("매도 건별 양도 당시 기준시가로 환산하면 그 기준일을 확인 필요로 알린다", () => {
    const input = (std?: number) =>
      ({
        marketType: "unlisted", isKOTCTrading: false, transferDate: new Date("2026-03-20"),
        transferLots: [{ transferDate: new Date("2026-01-15"), transferStdPricePerShare: std }],
      }) as never;
    const has = (std?: number) => blockShareholderSplitNotices(input(std)).some((w) => w.includes("양도 당시 기준시가"));
    expect([has(15_000), has()]).toEqual([true, false]);
  });
  it("다목이 아닌 분할에는 고지가 없다", async () => {
    expect(notices(await calc(block([["2026-02-05", 30_000], ["2026-02-20", 15_000]], "", { isQualifyingBlockShareholder: false })))).toEqual([]);
  });
});

describe("가업상속 lot — 매도일과 50% 도달일이 2026-02-27을 사이에 두면 적용률을 정하지 않고 막는다", () => {
  it("straddle", () => {
    expect(stockFbLotSaleEra(block([["2026-01-15", 30_000]], "2026-04-10")).straddle).toBe(true);
    expect(stockFbLotSaleEra(block([["2026-01-15", 30_000]], "2026-01-15")).straddle).toBe(false);
  });
});

describe("이력", () => {
  const rec = (inputData: F, resultData: object): CalculationRecord =>
    ({
      id: "r1", userId: "local-user", taxType: "stock_transfer", title: "앞 회차", inputData, resultData,
      taxLawVersion: "2026", linkedCalculationId: null, clientId: null, createdAt: "2026-02-01T00:00:00.000Z", updatedAt: "2026-02-01T00:00:00.000Z",
    }) as unknown as CalculationRecord;

  it("TC12 분할로 계산한 앞 회차를 불러온다 — 날짜는 첫 매도일, 주식수는 매도 건의 합", () => {
    const form = block([["2026-01-20", 10_000], ["2026-01-15", 20_000]], "2026-02-20");
    const { candidates } = filterPriorStockTransferCandidates(
      [rec(form, { shareCount: 1, ownTransferPrice: 600_000_000, ownAcquisitionPrice: 300_000_000, ownExpenses: 0, calculatedTax: 59_500_000, appliedSection94: "①3" })],
      { transferDate: new Date("2026-03-20"), securityName: "테스트종목", clientId: null },
    );
    expect(candidates).toMatchObject([{ transferDate: "2026-01-15", shareCount: 30_000, transferPrice: 600_000_000 }]);
    const agg = aggregatePriorStockTransfers(candidates);
    expect(agg.aggregationFirstTransferDate).toBe("2026-01-15");
    expect(computeCumulativeTransferRatioPercent(agg.priorShareCount, 25_000, 100_000)).toBeCloseTo(55, 6);
  });

  it("TC13 새 칸이 없는 옛 분할 이력 — 읽을 수 있고, 다시 계산할 때는 새 칸을 묻는다", async () => {
    const { blockShareholderCrossingDate: _gone, ...old } = block(TC1, "");
    const restored = normalizeStockFormData(old);
    expect(restored.blockShareholderCrossingDate).toBe("");
    expect(effectiveTransferDate(restored)).toBe("2026-01-15");
    expect(fe8(restored).map((e) => e.field)).toEqual(["blockShareholderCrossingDate"]);
    await expect(recalcOtherAsset(rec(old, {}))).rejects.toThrow("누적 양도가 50% 이상이 된 날");
  });

  describe("과세연도와 순서는 50% 도달일을 따른다", () => {
    const OA = { basicDeductionGroup: "real_estate_and_other_asset" };
    const named = (id: string, name: string, input: F) => ({ ...rec({ ...input, securityName: name }, OA), id });
    const split = (list: Sale[], crossing: string) => named("split", "분할", block(list, crossing));

    it.each([
      ["다른 과점주주가 다음 해에 50%를 채움", [["2026-11-10", 30_000]]],
      ["매도 건을 늦은 날짜부터 적음", [["2027-02-10", 25_000], ["2026-11-10", 30_000]]],
    ] as [string, Sale[]][])("%s → 2027년", (_n, list) => {
      const r = split(list, "2027-02-10");
      expect(extractTaxYear(r)).toBe(2027);
      expect(buildOtherAssetCandidates([r])[0].taxYear).toBe(2027);
      const multi = rec({ __multiStock: true, items: [r.inputData] } as never, { items: [OA] });
      expect(extractTaxYear(multi)).toBe(2027);
      const y = (id: string, transferDate: string) => named(id, id, majorForm({ transferDate }));
      const why = Object.fromEntries(
        selectStockAggregateCandidates([r, y("y26", "2026-12-01"), y("y27", "2027-03-01")], r).map((c) => [c.record.id, c.disabledReason]),
      );
      expect(why).toEqual({ split: null, y26: "2026년 (과세연도 불일치)", y27: null });
    });
    it("합산 순서(§103②)도 엔진에 보내는 양도일과 같은 날로 정한다", () => {
      const s = buildStockAggregateSession([split([["2026-01-15", 30_000]], "2026-04-10"), named("b", "단건", majorForm({ transferDate: "2026-03-01" }))]);
      expect([...s.savedItems, s.formData].map((f) => f.securityName)).toEqual(["단건", "분할"]);
    });
    it("50% 도달일 칸이 없는 옛 분할 이력은 첫 매도일의 해다", () => {
      expect(extractTaxYear(split(TC1, ""))).toBe(2026);
      expect(extractTaxYear(rec({}, {}))).toBeNull();
    });
  });
});
