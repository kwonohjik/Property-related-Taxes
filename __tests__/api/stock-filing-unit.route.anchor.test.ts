/**
 * Q-12 · ST-55 — 폼 → ⑧ → ④⑬ → ⑫⑩⑭(route) → 엔진.
 *
 * 국내 D : 비상장 대주주 차익 2억 → 과세표준 197,500,000 × 20% = 39,500,000
 * 국외 F : 차익 50,000,000 → 47,500,000 × 20% = 9,500,000
 * D+D 합산 : 397,500,000 → 3억 × 20% + 97,500,000 × 25% = 84,375,000
 * 납부지연 : 10,000,000 × 122일 × 10만분의 22 = 268,400
 */
import { describe, it, expect } from "vitest";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps, validateFilingItems } from "@/lib/calc/stock-transfer-tax-validate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import { domForm, foreignForm, postStock } from "../calc/_helpers/stock-late-filing-forms";

const UNPAID = { unpaidTax: "10000000", paymentDeadline: "2027-05-31", actualPaymentDate: "2027-09-30" };
const under = (o: Partial<StockTransferFormData> = {}) =>
  domForm({ filingViolation: "under_report", filingDate: "2027-05-31", ...o });
const fgnUnder = (o: Partial<StockTransferFormData> = {}) =>
  foreignForm({ filingViolation: "under_report", filingDate: "2027-05-31", ...o });
const manualFiling = (v: string) => ({ filingPenaltyManual: true, filingPenaltyManualAmount: v });
const manualLate = (v: string) => ({ latePaymentPenaltyManual: true, latePaymentPenaltyManualAmount: v });

const single = (body: unknown) => postStock(body);
const aggregate = (bodies: unknown[]) => postStock({ items: bodies, deductionMode: "aggregate" });
const errorsOf = (f: StockTransferFormData) =>
  validateAllSteps(f).filter((e) => e.severity === "error").map((e) => e.field);
const issuesOf = (json: { issues?: { path: (string | number)[] }[] }) =>
  (json.issues ?? []).map((i) => i.path.join("."));

describe("④ 전송 게이트", () => {
  it.each([
    ["국내", under],
    ["국외", fgnUnder],
  ])("%s — 0은 보내고, 켜고 비우면 null(⑫가 400), 토글 OFF는 보내지 않는다", async (_l, form) => {
    const zero = buildStockTransferApiBody(form({ ...manualFiling("0"), ...manualLate("0") }));
    expect([zero.manualFilingPenalty, zero.manualLatePaymentPenalty]).toEqual([0, 0]);
    const blank = buildStockTransferApiBody(form({ ...manualFiling(""), ...manualLate("") }));
    expect([blank.manualFilingPenalty, blank.manualLatePaymentPenalty]).toEqual([null, null]);
    for (const o of [manualFiling(""), manualLate(" ")]) {
      const { status, json } = await postStock(buildStockTransferApiBody(form(o)));
      expect(status).toBe(400);
      expect(JSON.stringify(json)).toContain("직접 입력 금액을 적으세요");
    }
    const off = buildStockTransferApiBody(
      form({ filingPenaltyManualAmount: "5", latePaymentPenaltyManualAmount: "5" }),
    );
    expect(off).not.toHaveProperty("manualFilingPenalty");
    expect(off).not.toHaveProperty("manualLatePaymentPenalty");
    const none = buildStockTransferApiBody(form({ filingViolation: "none", ...manualFiling("5") }));
    expect(none).not.toHaveProperty("manualFilingPenalty");
  });
});

describe("⑧ 켜고 비움 차단 · 기한 완화", () => {
  it.each([
    ["국내", under],
    ["국외", fgnUnder],
  ])("%s", (_l, form) => {
    expect(errorsOf(form(manualFiling("")))).toEqual(["filingPenaltyManualAmount"]);
    expect(errorsOf(form(manualLate(" ")))).toEqual(["latePaymentPenaltyManualAmount"]);
    const noDeadline = { unpaidTax: "10000000", paymentDeadline: "" };
    expect(errorsOf(form(noDeadline))).toEqual(["paymentDeadline"]);
    expect(errorsOf(form({ ...noDeadline, ...manualLate("0") }))).toEqual([]);
    // 「해당 없음」이면 남은 신고불성실 토글은 막지 않는다
    expect(errorsOf(form({ filingViolation: "none", ...manualFiling("") }))).toEqual([]);
  });

  it("다종목 ⑧도 종목을 지목해 막는다", () => {
    const errors = validateFilingItems([under(manualFiling("")), under(manualFiling(""))]);
    expect(errors.map((e) => e.field)).toContain("filingPenaltyManualAmount");
  });
});

describe("⑫⑭ route 통과", () => {
  it("국내 단건 D6 — 신고 직접 1,234,567 + 납부지연 자동", async () => {
    const f = under({ ...UNPAID, ...manualFiling("1234567") });
    const { status, json } = await single(buildStockTransferApiBody(f));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.underReportPenalty).toBe(1_234_560);
    expect(json.result.latePaymentPenalty).toBe(268_400);
    expect(json.result.finalTax).toBe(41_002_960);
    expect(json.result.manualPenalty.filing.autoAmount).toBe(3_950_000);
  });

  it("D8 — 미납세액만 있고 기한 없이 납부지연 직접 입력 → 200", async () => {
    const f = domForm({ filingViolation: "none", unpaidTax: "10000000", ...manualLate("500000") });
    const { status, json } = await single(buildStockTransferApiBody(f));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.latePaymentPenalty).toBe(500_000);
    expect(json.result.finalTax).toBe(40_000_000);
  });

  it("국외 단건 — 과소 + 직접 1,000,000 + 납부지연 직접 500,000 → 11,000,000", async () => {
    const f = fgnUnder({ ...manualFiling("1000000"), ...manualLate("500000") });
    const { status, json } = await single(buildStockTransferApiBody(f));
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.finalTax).toBe(11_000_000);
    expect(json.result.manualPenalty.filing.autoAmount).toBe(950_000);
  });

  it("다종목(국내+국외) — 직접 금액이 신고에 한 번만 더해진다", async () => {
    const shared = { ...manualFiling("1000000"), ...manualLate("300000") };
    const bodies = [under(shared), fgnUnder(shared)].map((f) => buildStockTransferApiBody(f));
    const { status, json } = await aggregate(bodies);
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.totalUnderReportPenalty).toBe(1_000_000);
    expect(json.result.totalLatePaymentPenalty).toBe(300_000);
    // 국내 197,500,000 × 20% = 39,500,000 + 국외 50,000,000 × 20% = 10,000,000(기본공제는 먼저 양도한 국내분)
    expect(json.result.totalDeterminedTax).toBe(49_500_000);
    expect(json.result.totalFinalTax).toBe(50_800_000);
    expect(json.result.manualPenalty.filing.autoAmount).toBe(4_950_000);
  });

  it("M8 직접 API [none + 납부지연, 과소] → 93,080,900", async () => {
    const bodies = [domForm({ filingViolation: "none", filingDate: "2027-05-31", ...UNPAID }), under()].map(
      (f) => buildStockTransferApiBody(f),
    );
    const { status, json } = await aggregate(bodies);
    expect(status, JSON.stringify(json).slice(0, 300)).toBe(200);
    expect(json.result.totalFinalTax).toBe(93_080_900);
  });
});

describe("⑩⑫ 400", () => {
  it.each([
    ["국내", () => domForm({ filingViolation: "none" })],
    ["국외", () => foreignForm({ filingViolation: "none" })],
  ])("D14 %s — 위반 none + manualFilingPenalty", async (_l, form) => {
    const { status, json } = await single({ ...buildStockTransferApiBody(form()), manualFilingPenalty: 1 });
    expect(status).toBe(400);
    expect(issuesOf(json)).toContain("manualFilingPenalty");
  });

  it.each([
    ["M9 당초 신고세액", { originalFiledTax: 50_000_000 }, { originalFiledTax: 60_000_000 }, "originalFiledTax"],
    [
      "M10 미납세액",
      { unpaidTax: 10_000_000, paymentDeadline: "2027-05-31" },
      { unpaidTax: 20_000_000, paymentDeadline: "2027-05-31" },
      "unpaidTax",
    ],
    ["M11 직접 입력", { manualFilingPenalty: 1_000_000 }, { manualFilingPenalty: 2_000_000 }, "manualFilingPenalty"],
    ["직접 0 대 생략", {}, { manualFilingPenalty: 0 }, "manualFilingPenalty"],
  ])("%s 상충", async (_l, a, b, field) => {
    const base = buildStockTransferApiBody(under());
    const { status, json } = await aggregate([
      { ...base, ...a },
      { ...base, ...b },
    ]);
    expect(status).toBe(400);
    expect(issuesOf(json)).toContain(`items.1.${field}`);
  });

  it("음수는 거부한다", async () => {
    const { status } = await single({ ...buildStockTransferApiBody(under()), manualLatePaymentPenalty: -1 });
    expect(status).toBe(400);
  });
});

describe("③ normalize — 옛 자료", () => {
  it("새 칸이 없으면 자동 계산, 빈 금액은 빈값 그대로", () => {
    const n = normalizeStockFormData({ marketType: "unlisted" });
    expect(n).toMatchObject({
      filingPenaltyManual: false,
      filingPenaltyManualAmount: "",
      latePaymentPenaltyManual: false,
      latePaymentPenaltyManualAmount: "",
    });
    expect(normalizeStockFormData({ latePaymentPenaltyManualAmount: "0" }).latePaymentPenaltyManualAmount).toBe("0");
  });
});
