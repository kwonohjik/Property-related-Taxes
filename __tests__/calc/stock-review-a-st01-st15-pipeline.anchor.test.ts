/**
 * 주식 리뷰 ST-01 · ST-15 — 폼 → ③ → ⑧ → ④ → ⑫·⑭(route) → 엔진, 그리고 저장된 옛 자료의 뜻.
 *
 * 손계산
 *  ST-01: 비상장 K-OTC 중소, 양도 500,000,000 − 취득 97,500,000 = 402,500,000 − 250만 = 400,000,000
 *         → 30%라 세율 판정도 대주주 → 3억 × 20% + 1억 × 25% = 85,000,000. §157③ 대주주(30% ≥ 4%)라 과세.
 *         §157③ 미달(합산 3% · 시총 10억 < 50억)이면 비과세 0.
 *  ST-15: 코스닥 대주주, 양도 300,000,000 · 분모 = (20,000×3 + 20,000×2)/5 = 20,000 · 분자 = 10,000
 *         → 환산 150,000,000 · 개산공제 10,000×10,000×1% = 1,000,000 → (149,000,000 − 250만) × 20% = 29,300,000
 *         양·취 모두(옛 뜻): 취득 2,000 → 30,000,000 · 개산 200,000 → (269,800,000 − 250만) × 20% = 53,460,000
 */

import { describe, it, expect } from "vitest";
import { POST } from "@/app/api/calc/stock-transfer/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";

interface RouteJson {
  result: { finalTax: number; isExempt: boolean; acquisitionPrice: number };
}

async function postRoute(payload: unknown) {
  const req = new Request("http://localhost/api/calc/stock-transfer", {
    method: "POST",
    headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
    body: JSON.stringify(payload),
  });
  const res = await POST(req as never);
  return { status: res.status, json: (await res.json()) as RouteJson };
}

const kotcForm = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "예제KOTC",
  marketType: "unlisted",
  isSmallMediumEnterprise: true,
  isKOTCTrading: true,
  selfShareRatio: "30",
  selfMarketCap: "1000000000",
  combinedShareRatio: "30",
  combinedMarketCap: "1000000000",
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2019-03-15",
  transferDate: "2026-05-20",
  shareCount: "20000",
  totalIssuedShares: "1000000",
  transferTotalPrice: "500000000",
  acquisitionTotalPrice: "97500000",
  filingDate: "2026-08-31",
  ...o,
});

const haltForm = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "예제코스닥",
  marketType: "kosdaq",
  selfShareRatio: "3",
  selfMarketCap: "6000000000",
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2020-01-02",
  transferDate: "2026-06-01",
  shareCount: "10000",
  totalIssuedShares: "1000000",
  transferTotalPrice: "300000000",
  acquisitionMode: "estimated",
  acquisitionStdMode: "halt_transfer_only",
  acquisitionDatePriceAvg1Month: "10000",
  transferYearNetIncomePerShare: "20000",
  transferYearNetAssetPerShare: "20000",
  filingDate: "2026-08-31",
  ...o,
});

const messages = (f: StockTransferFormData) =>
  validateAllSteps(f)
    .filter((e) => e.severity === "error")
    .map((e) => `${e.field}: ${e.message}`);

describe("ST-01 — K-OTC 과세 제외는 지분율·시가총액으로 (옛 「소액주주」 값은 읽지 않는다)", () => {
  it("합산 30% → 과세 85,000,000 · ④ 본문에 옛 키 없음", async () => {
    const form = kotcForm();
    expect(messages(form)).toEqual([]);
    const body = buildStockTransferApiBody(form);
    expect(body).not.toHaveProperty("isListedSmallShareholder");
    const { status, json } = await postRoute(body);
    expect(status).toBe(200);
    expect(json.result.finalTax).toBe(85_000_000);
    expect(json.result.isExempt).toBe(false);
  });

  it("옛 저장 세션의 「소액주주 ON」 — ③이 키를 버리고 결과가 같다(과세)", async () => {
    const stored = { ...kotcForm(), isListedSmallShareholder: true } as unknown as Partial<StockTransferFormData>;
    const form = normalizeStockFormData(stored);
    expect(form).not.toHaveProperty("isListedSmallShareholder");
    const { json } = await postRoute(buildStockTransferApiBody(form));
    expect(json.result.finalTax).toBe(85_000_000);
  });

  it("직접 API가 옛 키를 보내도 400이 아니고 결과가 같다", async () => {
    const body = { ...buildStockTransferApiBody(kotcForm()), isListedSmallShareholder: true };
    const { status, json } = await postRoute(body);
    expect(status).toBe(200);
    expect(json.result.finalTax).toBe(85_000_000);
  });

  it("합산 3% · 시총 10억(§157③ 미달) → 비과세", async () => {
    const form = kotcForm({ selfShareRatio: "3", combinedShareRatio: "3" });
    const { json } = await postRoute(buildStockTransferApiBody(form));
    expect(json.result.isExempt).toBe(true);
    expect(json.result.finalTax).toBe(0);
  });

  it("⑧ 최대주주가 아니어도 합산 지분율·시가총액이 비면 차단 · 0은 통과", () => {
    const blank = messages(kotcForm({ combinedShareRatio: "", combinedMarketCap: "" }));
    expect(blank.some((m) => m.startsWith("combinedShareRatio:") && m.includes("§157③"))).toBe(true);
    expect(blank.some((m) => m.startsWith("combinedMarketCap:") && m.includes("§157③"))).toBe(true);
    expect(messages(kotcForm({ combinedShareRatio: "0", combinedMarketCap: "0" }))).toEqual([]);
  });

  it("⑧ 주식수 입력 방식이면 합산 보유 주식수를 요구한다", () => {
    const m = messages(kotcForm({ combinedShareRatioMode: "shares", combinedOwnedShares: "" }));
    expect(m.some((x) => x.startsWith("combinedOwnedShares:"))).toBe(true);
  });

  it("K-OTC가 아니어도 비상장은 합산 칸을 요구하되, 문구는 §157③이 아니라 합산 판정이다 (ST-03)", () => {
    const m = messages(kotcForm({ isKOTCTrading: false, combinedShareRatio: "", combinedMarketCap: "" }));
    expect(m.map((x) => x.split(":")[0])).toEqual(["combinedShareRatio", "combinedMarketCap"]);
    expect(m.every((x) => x.includes("합산해 판정") && !x.includes("§157③"))).toBe(true);
  });
});

describe("ST-15 — 「양도일만」 거래정지 전송과 옛 자료", () => {
  it("폼 → 29,300,000 · ④가 두 플래그를 싣는다", async () => {
    const form = haltForm();
    expect(messages(form)).toEqual([]);
    const body = buildStockTransferApiBody(form);
    expect(body.tradingHaltAtTransfer).toBe(true);
    expect(body.tradingHaltTransferOnly).toBe(true);
    const { status, json } = await postRoute(body);
    expect(status).toBe(200);
    expect(json.result.acquisitionPrice).toBe(150_000_000);
    expect(json.result.finalTax).toBe(29_300_000);
  });

  it("③ 새 값과 옛 `halt_transfer`는 그대로 남는다 · 옛 불리언 세션은 양·취 모두(halt_transfer)", () => {
    expect(normalizeStockFormData(haltForm()).acquisitionStdMode).toBe("halt_transfer_only");
    expect(normalizeStockFormData(haltForm({ acquisitionStdMode: "halt_transfer" })).acquisitionStdMode).toBe("halt_transfer");
    const old = { ...haltForm(), acquisitionStdMode: undefined, tradingHaltAtTransfer: true };
    expect(normalizeStockFormData(old as unknown as Partial<StockTransferFormData>).acquisitionStdMode).toBe("halt_transfer");
  });

  it("옛 `halt_transfer` 폼은 종전대로 양·취 모두 — 53,460,000 · 새 키 미전송", async () => {
    const form = haltForm({
      acquisitionStdMode: "halt_transfer",
      acquisitionYearNetIncomePerShare: "2000",
      acquisitionYearNetAssetPerShare: "2000",
    });
    expect(messages(form)).toEqual([]);
    const body = buildStockTransferApiBody(form);
    expect(body).not.toHaveProperty("tradingHaltTransferOnly");
    const { json } = await postRoute(body);
    expect(json.result.finalTax).toBe(53_460_000);
  });

  it("직접 API {tradingHaltAtTransfer:true} 만 = 종전대로 양·취 모두", async () => {
    const body = {
      ...buildStockTransferApiBody(
        haltForm({
          acquisitionStdMode: "halt_transfer",
          acquisitionYearNetIncomePerShare: "2000",
          acquisitionYearNetAssetPerShare: "2000",
        }),
      ),
    };
    expect(body).not.toHaveProperty("tradingHaltTransferOnly");
    const { json } = await postRoute(body);
    expect(json.result.finalTax).toBe(53_460_000);
  });

  it("취득일 종가평균이 비면 ⑧ 오류 · ⑫ 400", async () => {
    const form = haltForm({ acquisitionDatePriceAvg1Month: "" });
    expect(messages(form).some((m) => m.startsWith("acquisitionDatePriceAvg1Month:"))).toBe(true);
    const { status } = await postRoute(buildStockTransferApiBody(form));
    expect(status).toBe(400);
  });

  it("양도 당시 순손익·순자산이 비면 ⑧ 오류 · ⑫ 400 (취득 당시 값은 요구하지 않는다)", async () => {
    const form = haltForm({ transferYearNetIncomePerShare: "", transferYearNetAssetPerShare: "" });
    const m = messages(form);
    expect(m.some((x) => x.startsWith("transferYearNetIncomePerShare:"))).toBe(true);
    expect(m.some((x) => x.startsWith("acquisitionYear"))).toBe(false);
    const { status } = await postRoute(buildStockTransferApiBody(form));
    expect(status).toBe(400);
  });

  it("양도 당시 평가액이 0 이하면 ⑧ 오류 · ⑫ 400 (분모 0 — ⑧ 통과↔서버 차단 모순 금지)", async () => {
    const form = haltForm({ transferYearNetIncomePerShare: "0", transferYearNetAssetPerShare: "0" });
    expect(messages(form).some((m) => m.startsWith("transferYearNetAssetPerShare:"))).toBe(true);
    const { status } = await postRoute(buildStockTransferApiBody(form));
    expect(status).toBe(400);
  });

  it("⑫ 조합 규칙 — TransferOnly만 · 취득일 정지와 동시 · 비상장은 400", async () => {
    const base = buildStockTransferApiBody(haltForm());
    expect((await postRoute({ ...base, tradingHaltAtTransfer: false })).status).toBe(400);
    expect((await postRoute({ ...base, tradingHaltAtAcquisition: true })).status).toBe(400);
    expect((await postRoute({ ...base, marketType: "unlisted" })).status).toBe(400);
  });

  it("코스피에 남은 선택값 — ⑧ 오류 · ④는 두 플래그를 싣지 않는다", () => {
    const form = haltForm({ marketType: "kospi" });
    expect(messages(form).length).toBeGreaterThan(0);
    const body = buildStockTransferApiBody(form);
    expect(body.tradingHaltAtTransfer).toBe(false);
    expect(body).not.toHaveProperty("tradingHaltTransferOnly");
  });
});
