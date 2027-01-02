/**
 * anchor — 국외전출세를 납부한 주식의 취득가액 (소득세법 §118의17⑤ · 법률 제22151호 부칙 §15: 2027.1.1. 이후 재입국분)
 *
 * 폼 → ④ 본문 → ⑫ Zod → ⑭ → 엔진 → ⑦ 카드. 시료: 비상장 소액주주(20%) 1,000주 · 취득 1억 · 출국 당시 1주 500,000원(5억) · 양도 7억.
 *   적용:   7억 − 5억 − 250만 = 197,500,000 × 20% = 39,500,000 (계획서 satellite-9 손계산)
 *   미적용: 7억 − 1억 − 250만 = 597,500,000 × 20% = 119,500,000
 */
import "fake-indexeddb/auto";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { previewExitTaxReentry } from "@/lib/calc/stock-exit-tax-reentry-form";
import { ExitTaxReentryCard } from "@/components/calc/stock-transfer/ExitTaxReentryCard";
import { StockExitTaxReentryResultCard } from "@/components/calc/results/StockExitTaxReentryResultCard";

afterEach(cleanup);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

// 5년 초과 10년 이내 재입국은 유학 여부가 필수다(§118의16② 「이하 이 절에서 같다」) — 기본 시료는 「유학 아님」. 기대 금액은 그대로다.
const REENTRY = { departureDate: "2021-06-01", reentryDate: "2027-01-01", departurePricePerShare: 500_000, studyAbroad: false };
const stock = (over: Record<string, unknown> = {}) => ({
  marketType: "unlisted", isMajorShareholder: false, selfShareRatio: 0.001, selfMarketCap: 1e8, isLargestShareholderGroup: false,
  combinedShareRatio: 0, combinedMarketCap: 0, priorYearEndDate: "2026-12-31", isQualifyingBlockShareholder: false,
  isHeavyRealEstateForRate: false, isHeavyRealEstateForValuation: false, isSmallMediumEnterprise: false, isMidsizeEnterprise: false,
  isListedSmallShareholder: false, isVentureCompany: false, isKOTCTrading: false, acquisitionDate: "2015-01-01", transferDate: "2027-06-01",
  shareCount: 1000, totalIssuedShares: 1_000_000, acquisitionCause: "purchase", transferPriceMode: "actual", transferActualInputMode: "total",
  transferTotalPrice: 700_000_000, acquisitionMode: "actual", perShareAcquisitionPrice: 100_000, acquiredBeforeListing: false,
  tradingHaltAtTransfer: false, bookLost: false, expenseMode: "actual", filingType: "preliminary", filingDate: "2027-08-31",
  isElectronicFiling: false, filingViolation: "none", isFraudulent: false, isInternationalTransaction: false, realEstateGroupBasicDeductionUsed: 0,
  exitTaxReentry: REENTRY,
  ...over,
});
async function post(body: unknown): Promise<{ status: number; json: J }> {
  const res = await POST(new NextRequest("http://localhost/api/calc/stock-transfer", {
    method: "POST", headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body),
  }));
  return { status: res.status, json: await res.json() };
}
async function calc(over: Record<string, unknown> = {}): Promise<J> {
  const { status, json } = await post(stock(over));
  expect(status, JSON.stringify(json).slice(0, 400)).toBe(200);
  return json.result;
}
const ids = (r: J): string[] => (r.lawChangeNotices ?? []).map((n: J) => n.id);

describe("엔진 — 요건", () => {
  it("적용 — 취득가액 5억 · 산출세액 39,500,000", async () => {
    const r = await calc();
    expect(r.acquisitionPrice).toBe(500_000_000);
    expect(r.calculatedTax).toBe(39_500_000);
    expect(r.exitTaxReentryDetail).toEqual({
      applied: true, departurePricePerShare: 500_000, shareCount: 1000, departureTransferPrice: 500_000_000, actualTransferPrice: 700_000_000,
    });
    expect(r.appliedRules).toContain("§118의17⑤취득가액");
  });
  it("양도비는 그대로 뺀다 — 바뀌는 것은 취득가액뿐", async () => {
    const r = await calc({ actualExpenses: 10_000_000 });
    expect(r.transferIncome).toBe(190_000_000);
  });
  it("실제 양도가액이 같으면 적용(차익 0), 1원 낮으면 미적용", async () => {
    expect((await calc({ transferTotalPrice: 500_000_000 })).transferIncome).toBe(0);
    const lower = await calc({ transferTotalPrice: 499_999_999 });
    expect(lower.exitTaxReentryDetail).toMatchObject({ applied: false, reason: "price_lower" });
    expect(lower.acquisitionPrice).toBe(100_000_000);
  });
  it.each([
    ["출국일부터 5년이 되는 날 입국", { departureDate: "2022-03-01", reentryDate: "2027-03-01" }, "within_5_years"],
    ["2026-12-31 입국", { reentryDate: "2026-12-31" }, "before_2027"],
  ])("%s → 미적용 · 119,500,000", async (_n, over, reason) => {
    const r = await calc({ exitTaxReentry: { ...REENTRY, ...over } });
    expect(r.exitTaxReentryDetail).toMatchObject({ applied: false, reason });
    expect(r.calculatedTax).toBe(119_500_000);
  });
  it("5년이 되는 날의 다음 날 입국 → 적용", async () => {
    const r = await calc({ exitTaxReentry: { ...REENTRY, departureDate: "2022-03-01", reentryDate: "2027-03-02" } });
    expect(r.exitTaxReentryDetail.applied).toBe(true);
  });
  it("환산취득가 입력이어도 적용되면 실지거래가액 취급 — 개산공제가 남지 않는다", async () => {
    const r = await calc({
      marketType: "kospi", isMajorShareholder: true, acquisitionMode: "estimated", perShareAcquisitionPrice: undefined,
      transferDatePriceAvg1Month: 700_000, acquisitionDatePriceAvg1Month: 100_000,
    });
    expect([r.acquisitionPrice, r.transferIncome, r.acquisitionMode]).toEqual([500_000_000, 200_000_000, "actual"]);
    expect(r.estimatedDeduction).toBeUndefined();
  });
  it("의제취득일(1986.1.1.) 전 매수 — 물가상승분 비교를 다시 하지 않는다", async () => {
    const r = await calc({ acquisitionDate: "1980-01-01" });
    expect(r.acquisitionPrice).toBe(500_000_000);
    expect(r.preDeemedAcquisitionDetail).toBeUndefined();
  });
  it("증여의제이익 가산과 겹쳐도 취득가액은 출국 당시 양도가액 그대로", async () => {
    const r = await calc({ deemedProfit453: 100_000_000, deemedProfit453HeldShares: 1000 });
    expect(r.acquisitionPrice).toBe(500_000_000);
    expect(r.deemedProfit453Addition).toBeUndefined();
  });
  it("다종목 — 그 종목에만 적용된다", async () => {
    const { json } = await post({ items: [stock(), stock({ exitTaxReentry: undefined })], deductionMode: "aggregate" });
    expect(json.result.items.map((i: J) => i.acquisitionPrice)).toEqual([500_000_000, 100_000_000]);
  });
});

describe("엔진 — 범위 밖·모순 입력은 막는다", () => {
  it.each([
    ["재입국일 > 양도일", { exitTaxReentry: { ...REENTRY, reentryDate: "2027-06-02" } }, /양도일보다 뒤/],
    ["2018년 전 출국", { exitTaxReentry: { ...REENTRY, departureDate: "2017-12-31" } }, /2018\.1\.1\. 이후 출국분/],
    ["출국 뒤 취득", { acquisitionDate: "2021-06-02" }, /출국일 뒤에 취득한 주식/],
    ["이월과세", { acquisitionCause: "carryover_gift", donorAcquisitionDate: "2010-01-01", donorRelation: "spouse", donorAcquisitionPrice: 50_000 }, /이월과세/],
  ])("%s", async (_n, over, re) => {
    const { status, json } = await post(stock(over));
    expect(status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(json)).toMatch(re);
  });
});

describe("고지 — 입력하면 「확인 필요」가 사라지고 결과가 직접 말한다", () => {
  it("입력 없음 → 고지 있음 · 입력 있음 → 없음(미적용이어도)", async () => {
    expect(ids(await calc({ exitTaxReentry: undefined }))).toContain("exit_tax_reentry");
    expect(ids(await calc())).not.toContain("exit_tax_reentry");
    const lower = await calc({ transferTotalPrice: 400_000_000 });
    expect(ids(lower)).not.toContain("exit_tax_reentry");
    expect(lower.warnings.join()).toContain("400,000,000원이 출국 당시 양도가액 500,000,000원보다 낮아");
  });
});

// ── 폼 ──
const form = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  marketType: "unlisted", shareCount: "1000", acquisitionDate: "2015-01-01", transferDate: "2027-06-01",
  transferTotalPrice: "700,000,000", acquisitionTotalPrice: "100,000,000",
  exitTaxReentryOn: true, exitTaxReentryDepartureDate: "2021-06-01", exitTaxReentryEntryDate: "2027-01-01", exitTaxReentryPricePerShare: "500,000",
  exitTaxReentryStudyAbroad: "no",
  ...o,
});
const errs = (f: StockTransferFormData) => validateStep2Domestic(f).filter((e) => e.field.startsWith("exitTaxReentry"));

describe("폼 ③④⑤⑥⑧", () => {
  it("④ 객체 하나로 싣고 미리보기가 엔진과 같은 판정이다", () => {
    expect(buildStockTransferApiBody(form()).exitTaxReentry).toEqual(REENTRY);
    expect(previewExitTaxReentry(form())).toMatchObject({ applied: true, departureTransferPrice: 500_000_000 });
    expect(errs(form())).toEqual([]);
  });
  it("꺼졌거나 2026년 양도·국외주식이면 싣지도 검사하지도 않는다(stale inert)", () => {
    for (const f of [form({ exitTaxReentryOn: false }), form({ transferDate: "2026-12-31" }), form({ marketType: "foreign_stock" })]) {
      expect(previewExitTaxReentry(f)).toBeNull();
      expect(errs(f)).toEqual([]);
    }
    expect(buildStockTransferApiBody(form({ exitTaxReentryOn: false }))).not.toHaveProperty("exitTaxReentry");
    expect(buildStockTransferApiBody(form({ transferDate: "2026-12-31" }))).not.toHaveProperty("exitTaxReentry");
  });
  it("⑧ 빈 칸·분할 모드를 막는다 — 분할은 조용히 빠지지 않는다", () => {
    expect(errs(form({ exitTaxReentryDepartureDate: "" }))[0].field).toBe("exitTaxReentryDepartureDate");
    expect(errs(form({ exitTaxReentryPricePerShare: "" }))[0].field).toBe("exitTaxReentryPricePerShare");
    expect(errs(form({ lotsMode: "split" }))[0].message).toMatch(/분할 양도 입력에서는 지원하지 않습니다/);
    expect(errs(form({ acquisitionActualInputMode: "lots" }))[0].field).toBe("exitTaxReentryOn");
  });
  it("③ 구 이력에 키가 없으면 꺼짐", () => {
    const legacy = { ...form() } as Record<string, unknown>;
    for (const k of Object.keys(legacy)) if (k.startsWith("exitTaxReentry")) delete legacy[k];
    expect(normalizeStockFormData(legacy as never)).toMatchObject({ exitTaxReentryOn: false, exitTaxReentryPricePerShare: "" });
  });
  it("⑤ 카드 — 2027년 전 양도에는 없고, 이후에는 미리보기 문장이 뜬다", () => {
    const { container, unmount } = render(<ExitTaxReentryCard form={form({ transferDate: "2026-12-31" })} onChange={vi.fn()} />);
    expect(container.textContent).toBe("");
    unmount();
    render(<ExitTaxReentryCard form={form()} onChange={vi.fn()} />);
    expect(screen.getByTestId("et-reentry-preview").textContent).toContain("출국 당시 양도가액 500,000,000원으로 계산했습니다");
  });
  it("⑦ 결과 카드 — 적용/미적용", async () => {
    render(<StockExitTaxReentryResultCard result={await calc()} />);
    expect(screen.getByTestId("et-reentry-result-card").textContent).toContain("출국 당시 양도가액 500,000,000 = 출국 당시 1주당 양도가액 500,000 × 양도 주식수 1,000");
  });
});

describe("유학이면 5년이 아니라 10년 (§118의16② · 영 §178의12②)", () => {
  const { studyAbroad: _no, ...UNANSWERED } = REENTRY;
  const at = (departureDate: string, reentryDate: string, transferDate: string, studyAbroad?: boolean) => ({
    transferDate, priorYearEndDate: `${Number(transferDate.slice(0, 4)) - 1}-12-31`, filingDate: `${transferDate.slice(0, 4)}-08-31`,
    exitTaxReentry: { ...UNANSWERED, departureDate, reentryDate, ...(studyAbroad === undefined ? {} : { studyAbroad }) },
  });
  it("TB2: 유학 · 5년 초과 10년 이내 → 미적용 119,500,000", async () => {
    const r = await calc({ exitTaxReentry: { ...REENTRY, studyAbroad: true } });
    expect(r.exitTaxReentryDetail).toMatchObject({ applied: false, reason: "within_10_years_study" });
    expect(r.calculatedTax).toBe(119_500_000);
    expect(r.warnings.join()).toContain("유학으로 출국해 10년 이내에 다시 입국했으므로");
    render(<StockExitTaxReentryResultCard result={r} />);
    expect(screen.getByTestId("et-reentry-result-card").textContent).toContain("유학으로 출국해 10년 이내에");
  });
  it("TB3: 답이 없으면 API도 ⑧도 막는다 — 5년으로 채우지 않는다", async () => {
    const { status, json } = await post(stock({ exitTaxReentry: UNANSWERED }));
    expect(status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(json)).toContain("유학으로 출국했는지 선택하세요");
    const f = form({ exitTaxReentryStudyAbroad: "" });
    expect(errs(f)).toMatchObject([{ field: "exitTaxReentryStudyAbroad", severity: "error" }]);
    expect(buildStockTransferApiBody(f).exitTaxReentry).not.toHaveProperty("studyAbroad");
    expect(previewExitTaxReentry(f)).toBeNull();
  });
  it("TB4·TB5: 10년이 되는 날까지는 미적용, 그 다음 날부터는 묻지 않고 적용", async () => {
    const day = await calc(at("2018-03-02", "2028-03-02", "2028-06-01", true));
    expect([day.exitTaxReentryDetail.reason, day.calculatedTax]).toEqual(["within_10_years_study", 119_500_000]);
    const next = await calc(at("2018-03-02", "2028-03-03", "2028-06-01"));
    expect([next.exitTaxReentryDetail.applied, next.calculatedTax]).toEqual([true, 39_500_000]);
  });
  it("TB6·TB7: 5년 이내 · 2027년 전 재입국은 묻지 않는다", async () => {
    expect((await calc(at("2023-06-01", "2027-03-01", "2027-06-01"))).exitTaxReentryDetail.reason).toBe("within_5_years");
    expect((await calc(at("2018-03-02", "2026-12-31", "2027-06-01"))).exitTaxReentryDetail.reason).toBe("before_2027");
  });
  it("묻는 구간에서만 칸이 보이고, 구간 밖에 남은 답은 보내지 않는다", () => {
    const onChange = vi.fn();
    render(<ExitTaxReentryCard form={form({ exitTaxReentryStudyAbroad: "" })} onChange={onChange} />);
    fireEvent.click(screen.getByTestId("et-reentry-study-yes").querySelector("input") ?? screen.getByTestId("et-reentry-study-yes"));
    expect(onChange).toHaveBeenCalledWith({ exitTaxReentryStudyAbroad: "yes" });
    cleanup();
    const outside = form({ exitTaxReentryDepartureDate: "2023-06-01", exitTaxReentryStudyAbroad: "yes" });
    render(<ExitTaxReentryCard form={outside} onChange={vi.fn()} />);
    expect(screen.queryByTestId("et-reentry-study-yes")).toBeNull();
    expect(buildStockTransferApiBody(outside).exitTaxReentry).not.toHaveProperty("studyAbroad");
    expect(buildStockTransferApiBody(form({ exitTaxReentryStudyAbroad: "yes" })).exitTaxReentry).toMatchObject({ studyAbroad: true });
  });
  it("TB8: 칸이 없는 옛 이력은 미입력으로 읽힌다", () => {
    const legacy = { ...form() } as Record<string, unknown>;
    delete legacy.exitTaxReentryStudyAbroad;
    expect(normalizeStockFormData(legacy as never).exitTaxReentryStudyAbroad).toBe("");
    expect(normalizeStockFormData(form({ exitTaxReentryStudyAbroad: "yes" })).exitTaxReentryStudyAbroad).toBe("yes");
  });
});
