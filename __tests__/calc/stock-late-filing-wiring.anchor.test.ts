/**
 * 주식 리뷰 ST-57 · N-15 — 폼 → ⑧ → ④⑬ → ⑫·⑭(route) → 엔진.
 *
 * 국세기본법 §48②2호·3호라목 감면과 «법정신고기한 이내 무신고» 차단.
 * 시료와 산출세액 손계산은 `_helpers/stock-late-filing-forms.ts`.
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps, validateFilingItems } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { domForm, foreignForm, postStock } from "./_helpers/stock-late-filing-forms";

const single = (f: StockTransferFormData) => postStock(buildStockTransferApiBody(f));
const aggregate = (forms: StockTransferFormData[]) =>
  postStock({ items: forms.map(buildStockTransferApiBody), deductionMode: "aggregate" });
const errorsOf = (f: StockTransferFormData, saved: StockTransferFormData[] = []) =>
  validateAllSteps(f, saved).filter((e) => e.severity === "error");
const issuesOf = (json: { issues?: { path: (string | number)[]; message: string }[] }) =>
  (json.issues ?? []).map((i) => i.path.join("."));

describe("ST-57 — 국내 단건 route", () => {
  it("57-a 예정기한(2026-08-31) 뒤·확정기한 전 → 50% 3,950,000", async () => {
    const f = domForm();
    expect(errorsOf(f)).toEqual([]);
    expect(buildStockTransferApiBody(f)).not.toHaveProperty("lateFilingNotified");
    const { status, json } = await single(f);
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.calculatedTax).toBe(39_500_000);
    expect(json.result.underReportPenalty).toBe(3_950_000);
    expect(json.result.grossFilingPenalty).toBe(7_900_000);
    expect(json.result.lateFilingReductionAmount).toBe(3_950_000);
    expect(json.result.lateFilingReductionRate).toBe(0.5);
    expect(json.result.finalTax).toBe(43_450_000);
    expect(json.result.localIncomeTax).toBe(3_950_000);
  });

  it("57-d 미리 알고 신고 → 감면 없음 7,900,000", async () => {
    const f = domForm({ filingDate: "2026-09-10", lateFilingNotified: true });
    expect(buildStockTransferApiBody(f).lateFilingNotified).toBe(true);
    const { json } = await single(f);
    expect(json.result.underReportPenalty).toBe(7_900_000);
    expect(json.result.finalTax).toBe(47_400_000);
    expect(json.result).not.toHaveProperty("lateFilingReductionRate");
  });

  it("무신고가 아니면 켜 둔 토글을 싣지 않는다", () => {
    const f = domForm({ filingViolation: "under_report", lateFilingNotified: true });
    expect(buildStockTransferApiBody(f)).not.toHaveProperty("lateFilingNotified");
  });
});

describe("ST-57 — 국외 단건 route (신고일 전송)", () => {
  it("57-o 확정기한(2027-05-31) 뒤 1주일 → 75% 475,000", async () => {
    const f = foreignForm();
    expect(errorsOf(f)).toEqual([]);
    expect(buildStockTransferApiBody(f).filingDate).toBe("2027-06-05");
    const { status, json } = await single(f);
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.incomeTax).toBe(9_500_000);
    expect(json.result.underReportPenalty).toBe(475_000);
    expect(json.result.grossFilingPenalty).toBe(1_900_000);
    expect(json.result.finalTax).toBe(9_975_000);
  });

  it("미리 알고 신고 → 1,900,000", async () => {
    const { json } = await single(foreignForm({ lateFilingNotified: true }));
    expect(json.result.underReportPenalty).toBe(1_900_000);
    expect(json.result.finalTax).toBe(11_400_000);
  });

  it("신고일 없는 무신고는 ⑧·⑫가 막고, 빈 신고일을 오늘로 채우지 않는다", async () => {
    const f = foreignForm({ filingDate: "" });
    expect(buildStockTransferApiBody(f)).not.toHaveProperty("filingDate");
    expect(errorsOf(f).map((e) => e.field)).toEqual(["filingDate"]);
    const { status, json } = await single(f);
    expect(status).toBe(400);
    expect(issuesOf(json)).toContain("filingDate");
  });
});

describe("ST-57 — 다종목 route", () => {
  // H1 2026-02-20 · H2 2026-07-10 → 84,375,000
  const pair = (o: Partial<StockTransferFormData> = {}) => [
    domForm({ filingDate: "2027-05-31", ...o }),
    domForm({ securityName: "을비상장", transferDate: "2026-07-10", filingDate: "2027-05-31", ...o }),
  ];

  it("57-s 둘 다 50% → 8,437,500", async () => {
    const { status, json } = await aggregate(pair());
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.totalUnderReportPenalty).toBe(8_437_500);
    expect(json.result.grossFilingPenalty).toBe(16_875_000);
    expect(json.result.totalFinalTax).toBe(92_812_500);
  });

  it("미리 알고 신고 → 16,875,000", async () => {
    const { json } = await aggregate(pair({ lateFilingNotified: true }));
    expect(json.result.totalUnderReportPenalty).toBe(16_875_000);
    expect(json.result.totalFinalTax).toBe(101_250_000);
  });

  it("57-v items 1개(57-a) → 3,950,000", async () => {
    const { json } = await aggregate([domForm()]);
    expect(json.result.totalUnderReportPenalty).toBe(3_950_000);
    expect(json.result.totalFinalTax).toBe(43_450_000);
  });
});

describe("N-15 — 법정신고기한 이내 무신고는 ⑧과 ⑫가 같이 막는다", () => {
  const cases: Array<[string, StockTransferFormData, string]> = [
    ["57-h 예정기한 당일 2026-08-31", domForm({ filingDate: "2026-08-31" }), "2026-08-31"],
    [
      "57-j §105①2호 주식 2026-05-04",
      domForm({ filingDate: "2026-05-04" }),
      "2026-08-31",
    ],
    [
      "57-l 2026.7. 양도 — 2.28.(일)·3.1.(공휴일)이라 2027-03-02까지",
      domForm({ transferDate: "2026-07-10", filingDate: "2027-03-02" }),
      "2027-03-02",
    ],
    ["57-q 국외 2027-05-31", foreignForm({ filingDate: "2027-05-31" }), "2027-05-31"],
  ];
  it.each(cases)("%s", async (_name, f, until) => {
    const errors = errorsOf(f);
    expect(errors.map((e) => e.field)).toEqual(["filingViolation"]);
    expect(errors[0].message).toContain(until);
    expect(errors[0].message).toContain("「해당 없음 (정상 신고)」 또는 「과소신고」");
    const { status, json } = await single(f);
    expect(status).toBe(400);
    expect(issuesOf(json)).toContain("filingViolation");
    expect(json.issues[0].message).toBe(errors[0].message);
  });

  it("57-i 라목(§94②)은 §105①1호 — 2026-05-04는 기한(04-30) 뒤라 막지 않는다", async () => {
    const f = domForm({ isHeavyRealEstateForRate: true, filingDate: "2026-05-04" });
    expect(errorsOf(f).filter((e) => e.field === "filingViolation")).toEqual([]);
    const { status, json } = await single(f);
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.calculatedTax).toBe(55_110_000);
    expect(json.result.underReportPenalty).toBe(5_511_000);
    expect(json.result.finalTax).toBe(60_621_000);
  });

  it("다종목 — 한 종목이라도 기한이 지났으면 막지 않는다 (57-u: 2027-01-01)", async () => {
    const past = domForm({ filingDate: "2027-01-01" });
    const pending = domForm({ securityName: "을", transferDate: "2026-07-10", filingDate: "2027-01-01" });
    expect(errorsOf(pending, [past])).toEqual([]);
    expect(validateFilingItems([past, pending])).toEqual([]);
    const { status, json } = await aggregate([past, pending]);
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.totalUnderReportPenalty).toBe(8_437_500);
    expect(json.result.totalFinalTax).toBe(92_812_500);
    expect(json.result.lateFilingNotice).toContain("확인 필요");
  });

  it("다종목 — 모든 종목의 기한 이내면 한 번만 막는다", async () => {
    const a = domForm({ filingDate: "2026-08-01" });
    const b = domForm({ securityName: "을", transferDate: "2026-07-10", filingDate: "2026-08-01" });
    const errors = validateFilingItems([a, b]);
    expect(errors.map((e) => e.field)).toEqual(["filingViolation"]);
    const { status, json } = await aggregate([a, b]);
    expect(status).toBe(400);
    expect(issuesOf(json)).toEqual(["items.0.filingViolation"]);
    expect(json.issues[0].message).toBe(errors[0].message);
  });
});

describe("③ normalize — 옛 저장 자료에는 새 칸이 없다", () => {
  it("false 로 읽고 켠 값은 보존한다", () => {
    expect(normalizeStockFormData({}).lateFilingNotified).toBe(false);
    expect(normalizeStockFormData({ lateFilingNotified: true }).lateFilingNotified).toBe(true);
  });
});
