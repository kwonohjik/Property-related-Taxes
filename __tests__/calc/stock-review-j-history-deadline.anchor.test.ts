/**
 * 주식 양도세 리뷰 J — 국외주식 기납부 · §94② 주식의 예정신고 기간 · 비과세 기신고 (ST-58 · 59 · 61)
 * 설계서 docs/02-design/features/stock-review-medium-J.design.md §1·§2·§4
 */
import { describe, it, expect } from "vitest";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { stockDeadlineFactsOf } from "@/lib/api/stock-late-filing-refine";
import { buildStockAggregateSession } from "@/lib/calc/stock-aggregate-entry";
import { stockFormPreliminaryDeadline } from "@/lib/calc/stock-form-deadline";
import { judgePrelimMultiPeriod } from "@/lib/calc/stock-prelim-multi-period";
import { aggregatePriorStockTransfers, filterPriorStockTransferCandidates } from "@/lib/calc/stock-prior-transfer-lookup";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep1, validateStep3 } from "@/lib/calc/stock-transfer-tax-validate";
import { pickStockLateFiling } from "@/lib/tax-engine/stock-transfer/stock-late-filing";
import type { CalculationRecord } from "@/lib/storage/types";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { majorForm, post } from "../tax-engine/stock-transfer/carryover-route-fixture";

type F = Partial<StockTransferFormData>;
const rec = (id: string, inputData: F, resultData: Record<string, unknown>): CalculationRecord =>
  ({
    id, userId: "local-user", taxType: "stock_transfer", title: id, inputData: { securityName: id, ...inputData }, resultData,
    taxLawVersion: "2026", linkedCalculationId: null, clientId: null, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  }) as unknown as CalculationRecord;
const prefill = (...records: CalculationRecord[]) => {
  const { formData } = buildStockAggregateSession(records);
  return [formData.preliminaryPaidTax, formData.preliminaryPaidLocalTax];
};

describe("ST-58 국외주식은 예정신고가 없어 기납부세액이 없다 (소득세법 §105① 괄호 · 지방세법 §103의5①)", () => {
  const domestic = (id: string, transferDate: string, filingDate: string) =>
    rec(id, { marketType: "unlisted", transferDate, filingDate }, { calculatedTax: 39_500_000, localIncomeTax: 3_950_000 });
  const foreign = (id: string, filingDate: string) =>
    rec(id, { marketType: "foreign_stock", transferDate: "2026-04-10", filingDate }, { incomeTax: 9_500_000, localIncomeTax: 950_000 });

  it("국내 + 국외 2종목 — 국내 예정신고분만", () => {
    expect(prefill(domestic("a", "2026-03-10", "2026-08-31"), foreign("f", "2027-05-10"), foreign("g", "2027-05-20")))
      .toEqual(["39500000", "3950000"]);
  });
  it("국내(신고일 빈칸) + 국외(먼저 신고) — 0 / 0", () => {
    expect(prefill(domestic("a", "2026-08-20", ""), foreign("f", "2026-08-01"))).toEqual(["0", "0"]);
  });
  it("국내 2건 + 국외 1건 — 국외 신고일이 목록에 남아 국내 두 건이 모두 기납부다", () => {
    expect(prefill(domestic("a", "2026-03-10", "2026-08-31"), domestic("b", "2026-09-10", "2027-02-28"), foreign("f", "2027-05-10")))
      .toEqual(["79000000", "7900000"]);
  });
  it.each([
    ["비었으면", "", ["0", "0"]],
    ["더 이르면", "2026-05-01", ["0", "0"]],
    ["같으면", "2026-08-31", ["0", "0"]],
    ["가장 늦으면", "2027-05-10", ["39500000", "3950000"]],
  ])("3단계 안내 문구의 규칙 — 국외 신고일이 %s", (_, filingDate, expected) => {
    expect(prefill(domestic("a", "2026-03-10", "2026-08-31"), foreign("f", filingDate))).toEqual(expected);
  });
  it("국외만 2건 — 0 / 0", () => {
    expect(prefill(foreign("f", "2027-05-10"), foreign("g", "2027-05-20"))).toEqual(["0", "0"]);
  });
});

/** 1,000주@100,000 취득 → `dates`마다 500주@300,000 양도. 라목(부동산과다보유)은 §94②로 기타자산이 된다 */
const split = (dates: string[], o: F = {}) =>
  majorForm({
    securityName: "라목", lotsMode: "split", isHeavyRealEstateForRate: true,
    acquisitionLots: [{ id: "a", acquisitionDate: "2020-01-02", acquisitionCause: "purchase", shareCount: "1000", perShareAcquisitionPrice: "100000" }],
    transferLots: dates.map((transferDate, i) => ({ id: `t${i}`, transferDate, shareCount: "500", perShareTransferPrice: "300000" })),
    filingType: "preliminary", filingDate: "2026-04-30", ...o,
  } as F);
const BLOCK: F = {
  isHeavyRealEstateForRate: false, isQualifyingBlockShareholder: true,
  blockShareholderRealEstateRatio: "60", blockShareholderOwnershipRatio: "60", cumulativeTransferRatio: "60",
  aggregationFirstTransferDate: "2026-02-20",
};

describe("ST-59 §94② 주식의 예정신고 기간은 달 단위다 (소득세법 §105①1호)", () => {
  const GATE = "예정신고는 신고기간마다";
  const fe8 = (f: StockTransferFormData) =>
    [...validateStep1(f), ...validateStep3(f)].filter((e) => e.message.startsWith(GATE)).map((e) => [e.field, e.message]);
  const fe12 = (f: StockTransferFormData) => {
    const r = addStockRefines(stockTransferInputSchema).safeParse(buildStockTransferApiBody(f));
    return r.success ? [] : r.error.issues.filter((i) => i.message.startsWith(GATE)).map((i) => [i.path.join("."), i.message]);
  };
  const DATES = ["2026-02-20", "2026-05-15"];

  it.each([
    ["라목", split(DATES)],
    ["다목 요건 충족", split(DATES, BLOCK)],
  ])("%s — 2월·5월을 한 예정신고에 담으면 ⑧·⑫가 함께 막는다", (_, f) => {
    expect(fe8(f)).toHaveLength(1);
    expect(fe8(f)[0][0]).toBe("filingType");
    expect(fe8(f)[0][1]).toContain("(2026년 2월·2026년 5월)");
    expect(fe8(f)[0][1]).toContain("소득세법 §105①1호");
    expect(fe12(f)).toEqual(fe8(f));
  });

  it.each([
    ["같은 달", split(["2026-02-05", "2026-02-20"])],
    ["확정신고", split(DATES, { filingType: "final" })],
    ["다목 칸을 켰지만 부동산 비율 40% — 일반 주식이라 반기 단위", split(DATES, { ...BLOCK, blockShareholderRealEstateRatio: "40" })],
    ["일반 비상장 같은 반기", split(DATES, { isHeavyRealEstateForRate: false })],
  ])("%s — 막지 않는다", (_, f) => {
    expect([fe8(f), fe12(f)]).toEqual([[], []]);
  });

  it("일반 비상장이 반기를 넘으면 2호로 막는다", () => {
    const f = split(["2026-02-20", "2026-08-15"], { isHeavyRealEstateForRate: false });
    expect(fe8(f)[0][1]).toContain("§105①2호");
    expect(fe12(f)).toEqual(fe8(f));
  });

  it("확정신고 세액은 그대로 — 산출 55,110,000", async () => {
    const r = await post(buildStockTransferApiBody(split(DATES, { filingType: "final" })));
    expect(r.calculatedTax).toBe(55_110_000);
  });

  it("여러 신고기간 안내 — 라목은 달, 일반 주식은 반기로 센다", () => {
    const facts = (transferDate: string, o: F) => {
      const f = majorForm({ acquisitionDate: "2020-01-02", transferDate, ...o });
      return { transferDate, clause: stockFormPreliminaryDeadline(f)?.clause };
    };
    const plain = facts("2026-09-10", {});
    const heavy = (d: string) => facts(d, { isHeavyRealEstateForRate: true });
    expect(judgePrelimMultiPeriod("preliminary", [heavy("2026-03-10"), plain])?.periods)
      .toEqual(["2026년 3월(기타자산)", "2026년 하반기(주식)"]);
    expect(judgePrelimMultiPeriod("preliminary", [heavy("2026-02-20"), heavy("2026-07-15")])?.periods)
      .toEqual(["2026년 2월", "2026년 7월"]);
    expect(judgePrelimMultiPeriod("preliminary", [heavy("2026-02-05"), heavy("2026-02-20")])).toBeUndefined();
    expect(judgePrelimMultiPeriod("preliminary", [facts("2026-03-10", {}), plain])?.periods).toHaveLength(2);
  });

  it("이력 합산 — 신고일이 빈 라목 이력은 달 기준 기한으로 읽는다", () => {
    const paid = { calculatedTax: 10_000_000, localIncomeTax: 1_000_000 };
    const later = (transferDate: string) => rec("비상장", { marketType: "unlisted", transferDate, filingDate: "" }, { calculatedTax: 1, localIncomeTax: 1 });
    // 2026-04-30 < 2027-02-28
    expect(prefill(rec("라목", split(DATES, { filingDate: "" }), paid), later("2026-09-01"))).toEqual(["10000000", "1000000"]);
    // 2026-04-30 < 2026-08-31 — 반기 기준이면 같은 신고서로 묶여 0이 된다
    const single = majorForm({ acquisitionDate: "2020-01-02", transferDate: "2026-02-20", isHeavyRealEstateForRate: true, filingDate: "" });
    expect(prefill(rec("라목", single, paid), later("2026-05-20"))).toEqual(["10000000", "1000000"]);
  });

  it("분할 게이트 · 3단계 기한 · 감면 기한이 같은 호를 쓴다", () => {
    const f = split(DATES);
    expect(stockFormPreliminaryDeadline(f)).toEqual({ clause: "105-1-1", deadline: "2026-04-30" });
    const late = pickStockLateFiling(
      { filingViolation: "non_report", filingDate: new Date("2026-06-10") },
      [stockDeadlineFactsOf(buildStockTransferApiBody(f))!],
    );
    expect(late.lateFiling?.statutoryDeadline).toEqual(new Date("2026-04-30"));
    expect(fe8(f)[0][1]).toContain("§105①1호");
  });
});

describe("ST-61 비과세로 끝난 기신고에는 납부하였거나 납부할 세액이 없다 (소득세법 시행령 §168②)", () => {
  const prior = (id: string, transferDate: string, o: Record<string, unknown>) =>
    rec(id, { securityName: "㈜현조경", transferDate, shareCount: "300" }, { transferPrice: 600_000_000, acquisitionPrice: 100_000_000, expenses: 0, calculatedTax: 99_500_000, ...o });
  const pick = (...records: CalculationRecord[]) =>
    filterPriorStockTransferCandidates(records, { transferDate: new Date("2026-03-10"), securityName: "㈜현조경", clientId: null }).candidates;

  it("기납부세액만 0이고 양도가액·취득가액·주식수는 합산한다", () => {
    const cs = pick(prior("e", "2025-05-01", { isExempt: true }));
    expect(cs[0].isExempt).toBe(true);
    expect(aggregatePriorStockTransfers(cs)).toMatchObject({
      priorMajorShareholderTax: 0, priorTransferPrice: 600_000_000, priorAcquisitionPrice: 100_000_000, priorShareCount: 300,
    });
  });
  it("과세 이력과 함께 고르면 과세 이력의 세액만", () => {
    const cs = pick(prior("e", "2025-05-01", { isExempt: true }), prior("t", "2025-06-01", { calculatedTax: 20_000_000 }));
    expect(cs.map((c) => c.isExempt)).toEqual([true, false]);
    expect(aggregatePriorStockTransfers(cs).priorMajorShareholderTax).toBe(20_000_000);
  });
});
