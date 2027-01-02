/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 리뷰 L 묶음 — 결과 단계에서 입력이 바뀌면 다시 계산한다 (설계서 stock-review-medium-L.design.md §13)
 *
 * 종목코드 조회 응답이 계산보다 먼저·나중에 오는 순서와 계산 오류를 실제 화면·실제 route·실제 이력 저장으로 본다.
 */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextRequest } from "next/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/stock-transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));

import { POST } from "@/app/api/calc/stock-transfer/route";
import StockTransferTaxCalculator from "@/app/calc/stock-transfer-tax/StockTransferTaxCalculator";
import { db } from "@/lib/storage/db";
import { createInitialStockFormData, useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";

const S = () => useStockTransferStore.getState();
const text = () => document.body.textContent ?? "";

/** 양도 500,000,000 · 취득 200,000,000 · 경비 3,000,000 → 산출세액 58,900,000 */
const kospi = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "가전자",
  securityCode: "005930",
  marketType: "kospi",
  isMajorShareholder: true,
  selfShareRatio: "2",
  selfMarketCap: "6000000000",
  priorYearEndDate: "2025-12-31",
  acquisitionDate: "2020-03-10",
  transferDate: "2026-05-20",
  shareCount: "10000",
  totalIssuedShares: "500000",
  transferActualInputMode: "total",
  transferTotalPrice: "500000000",
  acquisitionActualInputMode: "total",
  acquisitionTotalPrice: "200000000",
  actualExpenses: "3000000",
  filingDate: "2026-08-31",
  ...o,
});

/** 밖에서 푸는 대기 */
const latch = () => {
  let open!: () => void;
  const wait = new Promise<void>((r) => { open = r; });
  return { wait, open };
};

let calls: unknown[] = [];
let calcGates: Promise<void>[] = [];
let failures: number[] = [];
let lookup = latch();
let lookupName = "가전자";
let ip = 0;

beforeEach(async () => {
  calls = [];
  calcGates = [];
  failures = [];
  lookup = latch();
  lookupName = "가전자";
  await db.calculations.clear();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (String(url).includes("/api/kiwoom/search")) {
      await lookup.wait;
      return Response.json({ stockName: lookupName, marketTypeStore: "kospi", tradingHalt: false });
    }
    if (!String(url).includes("/api/calc/stock-transfer")) return new Response("{}", { status: 404 });
    const nth = calls.push(JSON.parse(init!.body as string));
    const res = await POST(
      new NextRequest("http://localhost/api/calc/stock-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": `10.78.0.${ip++}` },
        body: init!.body as string,
      }),
    );
    const body = await res.text();
    await calcGates[nth - 1];
    if (failures.includes(nth)) throw new TypeError("Failed to fetch");
    return new Response(body, { status: res.status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(() => {
  cleanup();
  act(() => S().reset());
  vi.unstubAllGlobals();
});

const wait = (ms = 60) => act(async () => void (await new Promise((r) => setTimeout(r, ms))));
async function until(ok: () => boolean) {
  for (let i = 0; i < 100 && !ok(); i++) await wait(20);
  expect(ok()).toBe(true);
}
const records = () => db.calculations.toArray();
/** 저장이 끝날 때까지 기다린다 — 다음 시험의 이력에 섞이지 않게 */
async function untilSaved() {
  for (let i = 0; i < 100 && (await records()).length === 0; i++) await wait(20);
  expect(await records()).toHaveLength(1);
}

/** 1단계 종목코드 칸을 들렀다 나온 뒤 사이드바의 「결과」를 누른다 — 조회는 `lookup.open()`까지 기다린다 */
async function lookupThenResult(savedItems: StockTransferFormData[] = []) {
  act(() => useStockTransferStore.setState({ formData: kospi(), savedItems, currentStep: 0, result: null, aggregateResult: null, error: null }));
  render(<StockTransferTaxCalculator />);
  const code = screen.getByPlaceholderText("6자리 숫자");
  act(() => { fireEvent.focus(code); fireEvent.blur(code); });
  const nav = screen.getByRole("navigation", { name: "진행 단계" });
  await act(async () => void fireEvent.click(within(nav).getByRole("button", { name: /결과/ })));
  expect(S().currentStep).toBe(3);
  await until(() => calls.length === 1);
}

describe("결과 단계에서 종목코드 조회 응답이 늦게 온다", () => {
  it("계산 중에 오면 옛 응답을 버리고 새 입력으로 한 번 더 계산한다 — 이력은 1건", async () => {
    const calc = latch();
    calcGates = [calc.wait];
    lookupName = "나전자";
    await lookupThenResult();
    lookup.open();
    await until(() => S().formData.securityName === "나전자");
    calc.open();
    await until(() => S().result !== null && !S().isLoading);
    await wait(200);
    expect([calls.length, S().result!.calculatedTax, S().error]).toEqual([2, 58_900_000, null]);
    expect(text()).not.toContain("계산을 시작합니다");
    const saved = await records();
    expect(saved.map((r) => [r.inputData.securityName, r.resultData.calculatedTax])).toEqual([["나전자", 58_900_000]]);
  });

  it("계산이 끝난 뒤에 와도 새 입력으로 다시 계산한다 — 이력은 같은 1건을 고쳐 쓴다", async () => {
    await lookupThenResult();
    await until(() => S().result !== null);
    await wait(200);
    expect(S().formData.securityMetaFetchedAt).toBeFalsy();
    lookup.open();
    await until(() => calls.length === 2 && S().result !== null && !S().isLoading);
    await wait(200);
    expect([calls.length, S().result!.calculatedTax]).toEqual([2, 58_900_000]);
    const saved = await records();
    expect(saved).toHaveLength(1);
    expect(saved[0].inputData.securityMetaFetchedAt).toBe(S().formData.securityMetaFetchedAt);
  });

  it("다종목도 같다", async () => {
    const calc = latch();
    calcGates = [calc.wait];
    await lookupThenResult([kospi({ securityName: "다전자", securityCode: "000660" })]);
    lookup.open();
    await until(() => !!S().formData.securityMetaFetchedAt);
    calc.open();
    await until(() => S().aggregateResult !== null && !S().isLoading);
    await wait(200);
    expect([calls.length, S().aggregateResult!.items.length, (await records()).length]).toEqual([2, 2, 1]);
  });

  it("버린 응답이 오류여도 새 입력으로 계산하고 옛 오류를 띄우지 않는다", async () => {
    const calc = latch();
    calcGates = [calc.wait];
    failures = [1];
    await lookupThenResult();
    lookup.open();
    await until(() => !!S().formData.securityMetaFetchedAt);
    calc.open();
    await until(() => S().result !== null && !S().isLoading);
    expect([calls.length, S().error]).toEqual([2, null]);
    await untilSaved();
  });
});

describe("저절로 되풀이하지 않는다", () => {
  it("지금 입력의 계산이 오류로 끝나면 멈춘다 — 조회 응답이 나중에 와도 「다시 계산」을 기다린다", async () => {
    failures = [1];
    await lookupThenResult();
    await until(() => S().error !== null);
    lookup.open();
    await until(() => !!S().formData.securityMetaFetchedAt);
    await wait(300);
    expect([calls.length, S().result, (await records()).length]).toEqual([1, null, 0]);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "다시 계산" })));
    await until(() => S().result !== null);
    expect([calls.length, S().error]).toEqual([2, null]);
    await untilSaved();
  });

  it("다시 계산한 것도 오류면 거기서 멈춘다", async () => {
    const calc = latch();
    calcGates = [calc.wait];
    failures = [1, 2, 3, 4];
    await lookupThenResult();
    lookup.open();
    await until(() => !!S().formData.securityMetaFetchedAt);
    calc.open();
    await until(() => S().error !== null && !S().isLoading);
    await wait(300);
    expect(calls).toHaveLength(2);
  });

  it("오류가 난 결과 단계에서 「결과」를 다시 눌러도 오류와 「다시 계산」이 남는다", async () => {
    failures = [1];
    await lookupThenResult();
    await until(() => S().error !== null && !S().isLoading);
    const before = S().error;
    const nav = screen.getByRole("navigation", { name: "진행 단계" });
    await act(async () => void fireEvent.click(within(nav).getByRole("button", { name: /결과/ })));
    await wait(200);
    expect([S().error, calls.length]).toEqual([before, 1]);
    expect(text()).not.toContain("계산을 시작합니다");
    expect(screen.getByRole("button", { name: "다시 계산" })).toBeTruthy();
  });

  it("입력이 그대로면 한 번만 계산한다", async () => {
    await lookupThenResult();
    await until(() => S().result !== null);
    await wait(300);
    expect([calls.length, (await records()).length]).toEqual([1, 1]);
  });

  it("결과 단계를 떠나 있으면 다시 계산하지 않는다", async () => {
    const calc = latch();
    calcGates = [calc.wait];
    await lookupThenResult();
    act(() => S().setStep(2));
    lookup.open();
    await until(() => !!S().formData.securityMetaFetchedAt);
    calc.open();
    await until(() => !S().isLoading);
    await wait(200);
    expect([calls.length, S().result, (await records()).length]).toEqual([1, null, 0]);
  });
});
