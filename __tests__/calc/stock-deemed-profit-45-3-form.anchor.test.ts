/**
 * §163⑩1호 증여의제이익 가산 — 폼 측 ④⑤⑧ 단일 소스(`lib/calc/stock-deemed-profit-45-3-form.ts`) anchor.
 * 카드가 숨은 뒤 남은 값(stale)은 보내지도 검사하지도 않는다.
 */
import { describe, it, expect } from "vitest";
import { createInitialStockFormData } from "@/lib/stores/calc-wizard-stock-form";
import { buildStockTransferApiBody } from "@/lib/calc/stock-transfer-tax-api";
import { validateStep2Domestic } from "@/lib/calc/stock-transfer-tax-validate-step2";
import { normalizeStockFormData } from "@/lib/stores/calc-wizard-stock-normalize";
import {
  isDeemedProfit453CardVisible,
  previewDeemedProfit453Addition,
} from "@/lib/calc/stock-deemed-profit-45-3-form";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form-types";

function form(o: Partial<StockTransferFormData> = {}): StockTransferFormData {
  return {
    ...createInitialStockFormData(),
    marketType: "unlisted",
    shareCount: "100000",
    acquisitionMode: "actual",
    acquisitionActualInputMode: "total",
    acquisitionTotalPrice: "1000000000",
    deemedProfit453On: true,
    deemedProfit453: "300000000",
    deemedProfit453HeldShares: "200000",
    ...o,
  };
}

const dpErrors = (f: StockTransferFormData) => validateStep2Domestic(f).filter((e) => e.field.startsWith("deemedProfit453"));

describe("④ 전송 · ⑤ 노출 · ⑧ 검증", () => {
  it("[DPF-1] 켜져 있으면 두 키를 정수로 싣고 미리보기 150,000,000", () => {
    const f = form();
    const body = buildStockTransferApiBody(f);
    expect(body.deemedProfit453).toBe(300_000_000);
    expect(body.deemedProfit453HeldShares).toBe(200_000);
    expect(previewDeemedProfit453Addition(f)).toBe(150_000_000);
    expect(dpErrors(f)).toEqual([]);
  });

  it("[DPF-2] 꺼져 있으면 값이 남아 있어도 싣지 않고 검사하지 않는다", () => {
    const f = form({ deemedProfit453On: false, deemedProfit453HeldShares: "1" });
    const body = buildStockTransferApiBody(f);
    expect(body).not.toHaveProperty("deemedProfit453");
    expect(body).not.toHaveProperty("deemedProfit453HeldShares");
    expect(dpErrors(f)).toEqual([]);
  });

  it("[DPF-3] 환산 모드로 바꾸면 카드가 숨고 남은 값은 inert", () => {
    const f = form({ acquisitionMode: "estimated" });
    expect(isDeemedProfit453CardVisible(f)).toBe(false);
    expect(buildStockTransferApiBody(f)).not.toHaveProperty("deemedProfit453");
    expect(dpErrors(f)).toEqual([]);
  });

  it("[DPF-4] 상속 취득이면 카드가 숨는다", () => {
    expect(isDeemedProfit453CardVisible(form({ acquisitionCause: "inheritance" }))).toBe(false);
  });

  it("[DPF-5] ⑧ — 양도 주식수 > 보유 주식수 · 미입력은 엔진과 같은 문구로 막는다", () => {
    expect(dpErrors(form({ deemedProfit453HeldShares: "99999" }))[0]?.message).toMatch(/보유 주식수보다 많습니다/);
    expect(dpErrors(form({ deemedProfit453: "" }))[0]?.message).toMatch(/증여의제이익을 입력하세요/);
    expect(previewDeemedProfit453Addition(form({ deemedProfit453HeldShares: "99999" }))).toBeNull();
  });

  it("[DPF-6] ③ 구 이력(키 없음)은 꺼진 상태로 복원된다", () => {
    const legacy = { ...createInitialStockFormData() } as Record<string, unknown>;
    delete legacy.deemedProfit453On;
    delete legacy.deemedProfit453;
    delete legacy.deemedProfit453HeldShares;
    const n = normalizeStockFormData(legacy);
    expect(n.deemedProfit453On).toBe(false);
    expect(n.deemedProfit453).toBe("");
    expect(n.deemedProfit453HeldShares).toBe("");
  });

  it("[DPF-7] 의제취득일(1986.1.1.) 전 매수면 카드가 숨는다", () => {
    expect(isDeemedProfit453CardVisible(form({ acquisitionDate: "1980-05-01" }))).toBe(false);
    expect(isDeemedProfit453CardVisible(form({ acquisitionDate: "2021-07-01" }))).toBe(true);
  });
});
