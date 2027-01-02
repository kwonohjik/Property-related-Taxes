/**
 * @vitest-environment jsdom
 *
 * 주식 양도세 리뷰 L 묶음 — 화면 흐름 (설계서 docs/02-design/features/stock-review-medium-L.design.md §1~§4·§6~§8·§10)
 *
 * ST-76 시장을 바꿨다 되돌리기 · ST-77 늦게 온 응답 · ST-78 모두 확정한 상태 · ST-79 확정 종목 + 국외전출세
 * ST-81 머리글 · ST-82 비과세 가상 세액 문구 · ST-83 오류 문구 · ST-85 양도시기 안내
 *
 * 실제 route를 부른다. `gate`로 응답만 늦춘다.
 */
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";

const saved = vi.hoisted(() => [] as { inputData: Record<string, unknown>; resultData: Record<string, unknown> | null }[]);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/calc/stock-transfer-tax",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", () => ({
  useAutoSaveCalculation: (a: (typeof saved)[number]) => {
    if (a.resultData) saved.push(a);
    return { saved: false, error: null };
  },
}));

import { POST } from "@/app/api/calc/stock-transfer/route";
import StockTransferTaxCalculator from "@/app/calc/stock-transfer-tax/StockTransferTaxCalculator";
import { Step4 } from "@/app/calc/stock-transfer-tax/steps/Step4";
import { OtherAssetBlock } from "@/components/calc/stock-transfer/OtherAssetBlock";
import { createInitialStockFormData, useStockTransferStore } from "@/lib/stores/calc-wizard-stock-store";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { exitForm } from "../../../_helpers/exit-tax-2027-form";

const S = () => useStockTransferStore.getState();

/** 코스피 대주주 — 양도 500,000,000 · 취득 200,000,000 · 경비 3,000,000 → 과세표준 294,500,000 × 20% = 58,900,000 */
const kospi = (o: Partial<StockTransferFormData> = {}): StockTransferFormData => ({
  ...createInitialStockFormData(),
  securityName: "가전자",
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

let calls: Record<string, unknown>[] = [];
let gate: Promise<void> | null = null;
let failure: "net" | "html" | null = null;
let fixedIp: string | null = null;
let n = 0;

beforeEach(() => {
  calls = [];
  gate = null;
  failure = null;
  fixedIp = null;
  saved.length = 0;
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (!String(url).includes("/api/calc/stock-transfer")) return new Response("{}", { status: 404 });
    calls.push(JSON.parse(init!.body as string));
    const failing = failure;
    const wait = gate;
    const res = await POST(
      new NextRequest("http://localhost/api/calc/stock-transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": fixedIp ?? `10.77.${n >> 8}.${n++ & 255}` },
        body: init!.body as string,
      }),
    );
    const text = await res.text();
    if (wait) await wait;
    if (failing === "net") throw new TypeError("Failed to fetch");
    if (failing === "html") return new Response("<html>500</html>", { status: 500 });
    return new Response(text, { status: res.status, headers: { "Content-Type": "application/json" } });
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
const text = () => document.body.textContent ?? "";
const button = (name: RegExp) => screen.getAllByRole("button", { name })[0];
const click = async (el: Element) => {
  act(() => void fireEvent.click(el));
  await wait(10);
};
const byId = (id: string) => document.querySelector(`[data-testid="${id}"]`);
const removeButtons = () => document.querySelectorAll('[data-testid^="stock-item-remove"]').length;
const editButtons = () => document.querySelectorAll('[data-testid^="stock-item-edit"]').length;
const alertText = () => [...document.querySelectorAll('[role="alert"]')].map((e) => e.textContent).join("\n");
function open(formData: StockTransferFormData, currentStep: number, savedItems: StockTransferFormData[] = []) {
  render(<StockTransferTaxCalculator />);
  act(() => useStockTransferStore.setState({ formData, savedItems, currentStep, result: null, aggregateResult: null, error: null }));
}
function holdResponse() {
  let release!: () => void;
  gate = new Promise((r) => { release = r; });
  return () => { gate = null; release(); };
}
const pickMarket = (label: RegExp) => click(screen.getAllByRole("radio", { name: label })[0]);

describe("ST-76 시장을 바꿨다 되돌리기", () => {
  it("M-6 대주주 입력은 남고 대주주 여부를 다시 정한다", async () => {
    open(kospi({ selfShareRatio: "30" }), 0);
    await pickMarket(/기타자산/);
    expect(S().formData.marketType).toBe("other_asset");
    expect(text()).not.toContain("대주주 판정 (시행령 §157)");
    await pickMarket(/코스피/);
    expect(text()).toContain("대주주 판정 (시행령 §157)");
    expect([S().formData.selfShareRatio, S().formData.isMajorShareholder]).toEqual(["30", true]);
  });
});

describe("§13 다목을 끈 뒤 남은 비율", () => {
  it.each([["소급 3년 누적 양도비율"], ["법인 자산총액 중 부동산등 비율"], ["과점주주 소유비율 (본인 + 기타주주)"], ["자산총액 중 비사업용토지 가액 비율"]])(
    "%s 130이 남아도 코스피로 바꾸면 계산된다",
    async (label) => {
      open(kospi({ marketType: "other_asset" }), 0);
      const daMok = () => screen.getByRole("switch", { name: /§94①4 다목/ });
      await click(daMok());
      const input = screen.getByText(label).closest('[data-slot="field-card"], .rounded-lg')!.querySelector("input")!;
      act(() => void fireEvent.change(input, { target: { value: "130" } }));
      await click(button(/^다음/));
      expect(S().currentStep).toBe(0);
      expect(alertText()).toMatch(/100%를 초과할 수 없습니다|입력하세요/);

      await click(daMok());
      await pickMarket(/코스피/);
      await click(button(/^다음/));
      await click(button(/^다음/));
      await click(button(/^결과 보기/));
      await until(() => S().result !== null || S().error !== null);
      expect([S().error, S().result?.calculatedTax]).toEqual([null, 58_900_000]);
    },
  );
});

describe("ST-77 늦게 온 응답", () => {
  /** 경비 3,000,000으로 요청을 보내고 3단계로 돌아온다 */
  async function requestThenBack() {
    open(kospi(), 2);
    const release = holdResponse();
    await click(button(/^결과 보기/));
    await until(() => calls.length === 1);
    await click(button(/^이전/));
    expect(S().currentStep).toBe(2);
    return release;
  }
  const edit = () => act(() => S().updateFormData({ actualExpenses: "40000000" }));

  it("R-1·R-2 입력을 고친 뒤 온 응답은 버리고, 결과 보기에서 새로 계산한다", async () => {
    const release = await requestThenBack();
    edit();
    release();
    await until(() => !S().isLoading);
    expect(S().result).toBeNull();
    expect(saved).toEqual([]);

    await click(button(/^결과 보기/));
    await until(() => S().result !== null);
    expect(calls).toHaveLength(2);
    expect([S().result!.taxBase, S().result!.calculatedTax]).toEqual([257_500_000, 51_500_000]);
    expect(text()).toContain("56,650,000");
    await wait();
    expect([saved.at(-1)!.inputData.actualExpenses, saved.at(-1)!.resultData!.calculatedTax]).toEqual(["40000000", 51_500_000]);
  });

  it("R-3 결과 화면에 먼저 들어와 있어도 멈추지 않고 새 입력으로 계산한다", async () => {
    const release = await requestThenBack();
    edit();
    await click(button(/^결과 보기/));
    expect(text()).toContain("계산 중...");
    release();
    await until(() => S().result !== null);
    expect(calls).toHaveLength(2);
    expect(S().result!.calculatedTax).toBe(51_500_000);
    expect(text()).not.toContain("계산을 시작합니다");
  });

  it("R-4 계산 중 초기화하면 빈 폼 위에 결과가 들어오지 않는다", async () => {
    const release = await requestThenBack();
    act(() => S().reset());
    release();
    await wait(150);
    expect([S().result, S().error, S().isLoading]).toEqual([null, null, false]);
  });

  it("R-5 고친 입력 화면에 옛 오류를 띄우지 않는다", async () => {
    failure = "net";
    const release = await requestThenBack();
    edit();
    release();
    await until(() => !S().isLoading);
    expect(S().error).toBeNull();
  });

  it("R-6 다종목 — 확정 종목을 지운 뒤 온 응답도 버린다", async () => {
    open(kospi(), 2, [kospi({ securityName: "나전자" })]);
    const release = holdResponse();
    await click(button(/^결과 보기/));
    await until(() => calls.length === 1);
    act(() => S().removeSavedItem(0));
    act(() => S().setStep(2));
    release();
    await until(() => !S().isLoading);
    expect([S().result, S().aggregateResult]).toEqual([null, null]);
  });

  it("R-7 입력을 바꾸지 않았으면 그대로 쓴다", async () => {
    const release = await requestThenBack();
    release();
    await until(() => S().result !== null);
    expect(S().result!.calculatedTax).toBe(58_900_000);
    await click(button(/^결과 보기/));
    await wait();
    expect(calls).toHaveLength(1);
  });
});

const ALL_COMMITTED = "더 넣을 종목이 없으면 위 목록에서 마지막 종목의 「편집」을 누른 뒤";

describe("ST-78 모두 확정한 상태", () => {
  it("B-5·B-7 안내를 따라 편집하면 빈 종목 없이 계산된다", async () => {
    open(kospi(), 2);
    await click(byId("stock-item-add")!);
    expect(S().currentStep).toBe(0);
    expect(text()).toContain(ALL_COMMITTED);

    await click(byId("stock-item-edit-0")!);
    expect(S().savedItems).toEqual([]);
    expect(text()).not.toContain(ALL_COMMITTED);
    await click(button(/^다음/));
    await click(button(/^다음/));
    await click(button(/^결과 보기/));
    await until(() => S().result !== null);
    expect(calls).toHaveLength(1);
    expect(calls[0]).not.toHaveProperty("items");
    expect(S().result!.calculatedTax).toBe(58_900_000);
  });

  it("B-5 종목명을 적기 시작하면 안내가 사라지고, B-6 마지막 종목을 지워도 사라진다", async () => {
    open(kospi(), 2);
    await click(byId("stock-item-add")!);
    act(() => S().updateFormData({ securityName: "나" }));
    expect(text()).not.toContain(ALL_COMMITTED);
    act(() => S().updateFormData({ securityName: "" }));
    expect(text()).toContain(ALL_COMMITTED);
    await click(byId("stock-item-remove-0")!);
    expect(text()).not.toContain(ALL_COMMITTED);
    expect(S().formData.filingDate).toBe("2026-08-31");
  });
});

describe("§13 빈 편집기에서 시장만 눌러 본다", () => {
  it.each([/코스닥/, /코넥스/, /비상장/, /기타자산/, /회원권/, /해외주식/, /국외전출세/])("%s를 눌렀다가 코스피로 되돌린 뒤 편집", async (market) => {
    open(kospi(), 2);
    await click(byId("stock-item-add")!);
    await pickMarket(market);
    if (market.source !== "국외전출세") expect(text()).toContain(ALL_COMMITTED);
    await pickMarket(/코스피/);
    expect(text()).toContain(ALL_COMMITTED);
    await click(byId("stock-item-edit-0")!);
    expect([S().savedItems, S().formData.securityName]).toEqual([[], "가전자"]);
  });

  it("회원권을 고른 채 편집해도 빈 종목이 남지 않는다", async () => {
    open(kospi(), 2);
    await click(byId("stock-item-add")!);
    await pickMarket(/회원권/);
    await click(byId("stock-item-edit-0")!);
    expect([S().savedItems, S().formData.marketType]).toEqual([[], "kospi"]);
  });
});

const EXIT_CONFLICT = "확정한 종목을 삭제하거나 국외전출세를 따로 계산하세요";

describe("ST-79 확정 종목 + 국외전출세", () => {
  it("X-1~X-3 1단계에서 이유와 함께 막고, 목록에서 지우면 계산된다", async () => {
    open(exitForm(), 0, [kospi()]);
    expect(text()).toContain(EXIT_CONFLICT);
    expect(text()).toContain("양도 종목 (1건)");
    expect(text()).not.toContain("번째 종목입니다");
    expect([removeButtons(), editButtons(), byId("stock-item-add")]).toEqual([1, 0, null]);

    await click(button(/^다음/));
    expect(S().currentStep).toBe(0);
    expect(alertText()).toContain(EXIT_CONFLICT);
    expect(calls).toEqual([]);

    expect(alertText()).toContain("소득세법 §118의10④·⑤");
    await click(byId("stock-item-remove-0")!);
    expect(alertText()).not.toContain(EXIT_CONFLICT);
    expect(removeButtons()).toBe(0);
    expect(text()).not.toContain("양도 종목 (");
    expect([S().formData.etDepartureDate, S().formData.etHoldings.length]).toEqual(["2027-01-01", 1]);
    await click(button(/^다음/));
    await click(button(/^다음/));
    await click(button(/^결과 보기/));
    await until(() => S().result !== null);
    expect((S().result as unknown as { incomeTax: number }).incomeTax).toBe(183_500_000);
  });

  it("X-4 시장을 되돌리면 편집 버튼이 돌아오고 문구가 사라진다", async () => {
    open(exitForm(), 0, [kospi()]);
    await pickMarket(/코스피/);
    expect([removeButtons(), editButtons()]).toEqual([1, 1]);
    expect(text()).not.toContain(EXIT_CONFLICT);
  });

  it("X-5 확정 종목이 없으면 목록 카드가 없다", () => {
    open(exitForm(), 0);
    expect(text()).not.toContain("양도 종목 (");
  });
});

describe("ST-81 머리글", () => {
  it("조문만 적고 시행일을 적지 않는다", () => {
    open(createInitialStockFormData(), 0);
    const line = screen.getByRole("heading", { level: 1 }).parentElement!.parentElement!;
    expect(line.textContent).toBe("주식 양도소득세소득세법 §94①3·4");
  });
});

describe("ST-82 비과세 가상 세액 문구", () => {
  const exempt = (o: Partial<StockTransferFormData> = {}) =>
    kospi({ isMajorShareholder: false, selfShareRatio: "0.1", selfMarketCap: "1000000", actualExpenses: "0", ...o });

  it("E-5 분할 양도도 가상 산출세액을 적고 대주주를 같은 금액으로 묶지 않는다", async () => {
    open(
      exempt({
        lotsMode: "split",
        costAllocationMethod: "fifo",
        acquisitionLots: [{ id: "a", acquisitionDate: "2020-03-10", acquisitionCause: "purchase", shareCount: "10000", perShareAcquisitionPrice: "20000" }],
        transferLots: [
          { id: "t1", transferDate: "2026-05-20", shareCount: "4000", perShareTransferPrice: "50000" },
          { id: "t2", transferDate: "2026-05-21", shareCount: "6000", perShareTransferPrice: "50000" },
        ],
      }),
      3,
    );
    await until(() => S().result !== null);
    expect(text()).toContain("증권시장 밖에서 양도한 비대주주라면 산출세액 59,500,000이 부과됩니다.");
    expect(text()).not.toContain("대주주 양도분");
  });

  it("과세표준이 0이면 그 문장을 적지 않는다", async () => {
    open(exempt({ acquisitionTotalPrice: "500000000" }), 3);
    await until(() => S().result !== null);
    expect(text()).toContain("최종 납부세액 0");
    expect(text()).not.toContain("증권시장 밖에서 양도한 비대주주라면");
  });
});

describe("ST-83 오류 문구", () => {
  const NET = "서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 계산하세요.";

  it("F-1 통신 실패 · F-4 다종목도 같은 문구", async () => {
    failure = "net";
    open(kospi(), 3);
    await until(() => S().error !== null);
    expect(S().error).toBe(NET);
    cleanup();
    open(kospi(), 3, [kospi({ securityName: "나전자" })]);
    await until(() => S().error !== null);
    expect(S().error).toBe(NET);
  });

  it("F-2 JSON이 아닌 응답은 상태 코드를 적는다", async () => {
    failure = "html";
    open(kospi(), 3);
    await until(() => S().error !== null);
    expect(S().error).toBe("서버 응답을 읽지 못했습니다(오류 번호 500). 잠시 후 다시 계산하세요.");
  });

  it("F-3 분당 요청 수를 넘기면 한국어로 알린다", async () => {
    fixedIp = "10.83.0.1";
    const post = () => fetch("/api/calc/stock-transfer", { method: "POST", body: "{}" });
    for (let i = 0; i < 30; i++) expect((await post()).status).not.toBe(429);
    const res = await post();
    expect(res.status).toBe(429);
    expect((await res.json()).error).toBe("요청이 너무 많습니다. 잠시 후 다시 시도하세요.");
  });

  it("F-5 종목별 오류를 줄로 나눈다", () => {
    render(<Step4 result={null} form={kospi()} error={"1번째 종목: 가\n2번째 종목: 나"} isLoading={false} onCalculate={() => {}} />);
    const p = screen.getByText(/1번째 종목: 가/);
    expect(p.className).toContain("whitespace-pre-line");
    expect(p.textContent).toContain("\n");
  });
});

describe("ST-85 나누어 양도할 때의 양도시기", () => {
  const TIMING = "양도일에는 누적 양도가 50% 이상이 된 날을 적습니다"; // 단일 모드. 분할은 도달일 칸이 말한다
  const block = (o: Partial<StockTransferFormData>) => {
    const form = { ...createInitialStockFormData(), ...o };
    render(<OtherAssetBlock form={form} onChange={() => {}} />);
  };

  it.each(["other_asset", "unlisted"] as const)("T-1·T-2 %s + 다목 — 안내와 조문 보기", (marketType) => {
    block({ marketType, isQualifyingBlockShareholder: true });
    expect(text()).toContain(TIMING);
    expect(text()).toContain("영§162①10");
  });

  it("T-3 라목만이면 안내하지 않는다", () => {
    block({ marketType: "other_asset", isHeavyRealEstateForRate: true });
    expect(text()).not.toContain(TIMING);
  });
});
