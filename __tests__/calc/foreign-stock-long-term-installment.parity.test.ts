/**
 * 국외주식 장기할부 판정 — ⑧↔⑫ 패리티 · route · ⑬⑭ 계약금 표시 왕복 (계획서 §3.7 A-3-4 · M-4)
 *
 * 판정(소칙 §78③)은 ⑧(`validateStep2Foreign`)·⑫(Zod)·화면이 같은 함수(`foreignInstallmentJudgment`)로 한다.
 *   장기할부: 양도일 환율 필수 · 행별 환율 불요(숨김 칸의 stale 값을 막지 않는다)
 *   아님:     행별 환율 필수 · 양도일 환율 불요
 * L-4는 계약금 표시가 ④⑬ body → ⑫ → ⑭ route map → 엔진까지 가는지 본다 — ⑭가 `isDownPayment`를 빠뜨리면
 * 엔진 anchor는 통과하고 이 테스트만 빨개진다(M-4).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi
    .fn()
    .mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { foreignStockInputSchema } from "@/lib/api/stock-transfer-foreign-schema";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import { FOREIGN_LONG_TERM_TRANSFER_RATE_REQUIRED } from "@/lib/calc/foreign-stock-fx-limits";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/stock-transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: res.status, json: await res.json() };
}

type Row = StockTransferFormData["fsTransferInstallmentReceipts"][number];
const row = (receiptDate: string, amountForeign: string, exchangeRate = "", isDownPayment = false): Row => ({
  receiptDate,
  amountForeign,
  exchangeRate,
  isDownPayment,
});

/** 양도일 2025-09-30 · 1,000주 · 취득 100 USD @1,000 */
function form(rows: Row[], o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    securityName: "Example Corp",
    marketType: "foreign_stock",
    yearsResidentInKorea: "7",
    isListedForeignCorp: true,
    fgCountryCode: "US",
    acquisitionDate: "2021-01-05",
    transferDate: "2025-09-30",
    shareCount: "1000",
    transferCurrencyCode: "USD",
    transferExchangeRate: "1350",
    fsTransferReceiptMode: "installments",
    fsTransferInstallmentReceipts: rows,
    perShareAcquisitionPriceForeign: "100",
    acquisitionCurrencyCode: "USD",
    acquisitionExchangeRate: "1000",
    ...o,
  };
}

/** 장기할부: 3회 · 최종 2026-12-30(양도일 + 1년 3개월) */
const LONG = [row("2025-09-30", "50000"), row("2026-06-30", "50000"), row("2026-12-30", "50000")];

const zodIssues = (f: StockTransferFormData) => {
  const p = foreignStockInputSchema.safeParse(buildStockTransferApiBody(f));
  return p.success ? [] : p.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
};
const uiErrors = (f: StockTransferFormData) => validateAllSteps(f).filter((e) => e.severity === "error");

describe("장기할부 판정 ⑧↔⑫ 패리티 · route", () => {
  it("L-1 장기할부 · 행별 환율 없음 · 양도일 환율 1,350 → ⑫·⑧ 통과 · 200 · 150,000 × 1,350", async () => {
    const f = form(LONG);
    expect(zodIssues(f)).toEqual([]);
    expect(uiErrors(f)).toEqual([]);
    const res = await post(buildStockTransferApiBody(f));
    expect(res.status, JSON.stringify(res.json).slice(0, 300)).toBe(200);
    expect(res.json.result.transferPriceKrw).toBe(202_500_000);
    expect(res.json.result.transferReceiptDetail.longTermInstallment.isLongTerm).toBe(true);
  });

  it("L-2 장기할부인데 양도일 환율 없음 → ⑫·⑧ 같은 칸·같은 메시지 · 400", async () => {
    const f = form(LONG, { transferExchangeRate: "" });
    const z = zodIssues(f).find((i) => i.path === "transferExchangeRate");
    expect(z?.message).toBe(FOREIGN_LONG_TERM_TRANSFER_RATE_REQUIRED);
    expect(uiErrors(f).find((e) => e.field === "transferExchangeRate")?.message).toBe(z?.message);
    expect((await post(buildStockTransferApiBody(f))).status).toBe(400);
  });

  it("L-3 장기할부 아님(최종 + 11개월) · 2번째 행 환율 없음 → ⑫·⑧ 같은 행·같은 메시지 · 400 · 양도일 환율은 묻지 않는다", async () => {
    const f = form([row("2025-09-30", "50000", "1350"), row("2026-08-30", "50000")], { transferExchangeRate: "" });
    const z = zodIssues(f);
    const zRow = z.find((i) => i.path === "transferInstallmentReceipts.1.exchangeRate");
    expect(zRow).toBeDefined();
    expect(z.some((i) => i.path === "transferExchangeRate")).toBe(false);
    const ui = uiErrors(f);
    expect(ui.find((e) => e.field === "fsTransferInstallmentReceipts[1].exchangeRate")?.message).toBe(zRow?.message);
    expect(ui.some((e) => e.field === "transferExchangeRate")).toBe(false);
    expect((await post(buildStockTransferApiBody(f))).status).toBe(400);
  });

  it("L-4 계약금 + 잔금(최종 + 1년 3개월) → 계약금 제외 1회 → 장기할부 아님 → 수령일별 — ⑬ body·⑭ route가 계약금 표시를 나른다", async () => {
    const f = form([row("2025-09-01", "30000", "1300", true), row("2026-12-30", "120000", "1250")]);
    const body = buildStockTransferApiBody(f) as { transferInstallmentReceipts: Array<Record<string, unknown>> };
    expect(body.transferInstallmentReceipts[0].isDownPayment).toBe(true);
    expect("isDownPayment" in body.transferInstallmentReceipts[1]).toBe(false);
    expect(uiErrors(f)).toEqual([]);
    const res = await post(body);
    expect(res.status, JSON.stringify(res.json).slice(0, 300)).toBe(200);
    // 수령일별: 30,000 × 1,300 + 120,000 × 1,250 = 39,000,000 + 150,000,000 (계약금 표시가 빠지면 장기할부 → 150,000 × 1,350)
    expect(res.json.result.transferPriceKrw).toBe(189_000_000);
    const lt = res.json.result.transferReceiptDetail.longTermInstallment;
    expect(lt).toMatchObject({ isLongTerm: false, installmentCount: 1, countMet: false, periodMet: true });
  });

  it("L-5 장기할부면 숨긴 행별 환율 칸의 stale 값(소수 5자리)을 막지 않는다 — ⑫·⑧ 모두", () => {
    const f = form([row("2025-09-30", "50000", "1350.12345"), LONG[1], LONG[2]]);
    expect(zodIssues(f).filter((i) => i.message.includes("§178의5"))).toEqual([]);
    expect(uiErrors(f)).toEqual([]);
  });

  it("L-6 장기할부 수령액 합계가 외화 상한(1e11)을 넘으면 ⑫·⑧ 모두 합계 칸에서 막고 route는 500이 아니라 400", async () => {
    const big = [row("2025-09-30", "60000000000"), row("2026-12-30", "60000000000")];
    const f = form(big, { transferExchangeRate: "1" });
    const z = zodIssues(f).find((i) => i.path === "transferInstallmentReceipts" && i.message.includes("수령액 합계"));
    expect(z).toBeDefined();
    expect(uiErrors(f).find((e) => e.field === "fsTransferInstallmentReceipts")?.message).toBe(z?.message);
    expect((await post(buildStockTransferApiBody(f))).status).toBe(400);
  });

  it("L-7 판정 불가(행 날짜 비어 있음)는 «아님»과 같게 행별 환율을 요구한다 — ⑫·⑧", () => {
    const f = form([row("", "50000"), row("2026-12-30", "50000")]);
    expect(uiErrors(f).some((e) => e.field === "fsTransferInstallmentReceipts[0].exchangeRate")).toBe(true);
    expect(uiErrors(f).some((e) => e.field === "fsTransferInstallmentReceipts[0].receiptDate")).toBe(true);
  });
});

describe("③ normalize — 계약금 표시 복원", () => {
  it("저장 폼의 isDownPayment: true는 보존 · 이 필드 전 저장 폼(키 없음)은 false", () => {
    const f = normalizeStockFormData({
      ...createInitialStockFormData(),
      fsTransferReceiptMode: "installments",
      fsTransferInstallmentReceipts: [
        { receiptDate: "2025-09-01", amountForeign: "1", exchangeRate: "1", isDownPayment: true },
        { receiptDate: "2026-12-30", amountForeign: "1", exchangeRate: "1" },
      ],
    });
    expect(f.fsTransferInstallmentReceipts.map((x) => x.isDownPayment)).toEqual([true, false]);
  });
});
