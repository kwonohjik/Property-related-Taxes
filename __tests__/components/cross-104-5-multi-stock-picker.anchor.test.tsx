/**
 * @vitest-environment jsdom
 *
 * ST-60 — §104⑤ 합산 화면에서 다종목 주식 이력의 기타자산 종목을 골라 합산한다
 * 설계서 docs/02-design/features/stock-review-medium-J.design.md §3.4·§3.7
 * 이력은 두 계산기 route를 실제로 태워 만들고, 화면에서 누른다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { majorForm } from "../tax-engine/stock-transfer/carryover-route-fixture";
import { callStockTransferTaxAggregateAPI } from "@/lib/calc/stock-transfer-tax-api";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { rec, reInput, runRe, stubCrossRoutes } from "../calc/_helpers/cross-104-5-outside-basic-deduction";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
const store = vi.hoisted(() => ({ records: [] as unknown[] }));
vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { list: async () => store.records } }));

import Cross1045Client from "@/app/calc/cross-104-5/Cross1045Client";

const calls: { url: string; body: Record<string, unknown> }[] = [];
beforeEach(() => {
  calls.length = 0;
  stubCrossRoutes();
  const route = globalThis.fetch as unknown as (u: string, i?: RequestInit) => Promise<Response>;
  vi.stubGlobal("fetch", (u: string, i?: RequestInit) => {
    calls.push({ url: u, body: JSON.parse(String(i?.body)) });
    return route(u, i);
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const stock = (securityName: string, o: Partial<StockTransferFormData> = {}) =>
  majorForm({
    securityName, acquisitionDate: "2020-01-02", transferDate: "2026-06-15", shareCount: "1000",
    perShareAcquisitionPrice: "100000", perShareTransferPrice: "300000", filingType: "final", filingDate: "2027-05-20", ...o,
  });
const heavy = (name: string, o: Partial<StockTransferFormData> = {}) => stock(name, { isHeavyRealEstateForRate: true, ...o });
const multi = async (id: string, ...items: StockTransferFormData[]) =>
  rec(id, "stock_transfer", { __multiStock: true, items }, await callStockTransferTaxAggregateAPI(items));
const landRecord = async (loss: boolean) => {
  const shape = { loss, house: false };
  const { form, properties } = reInput(2026, 0, shape);
  return rec("부동산 이력", "transfer", { __multiTransfer: true, ...form, properties }, await runRe(2026, 0, shape));
};

async function open(...records: unknown[]) {
  store.records = records;
  calls.length = 0;
  render(<Cross1045Client />);
  await screen.findByText(/부동산 이력/);
}
const card = (title: string) =>
  screen.getAllByTestId("cross-candidate").find((c) => c.textContent?.startsWith(title)) as HTMLElement;
const inCard = (title: string) => within(card(title));
const recalc = (title: string) => fireEvent.click(inCard(title).getByRole("button", { name: "다시 계산" }));
const pick = (title: string) => fireEvent.click(inCard(title).getByRole("radio"));
const text = () => document.body.textContent ?? "";
const runButton = () => screen.getByRole("button", { name: "합산 계산" }) as HTMLButtonElement;

describe("다종목 이력의 종목 고르기", () => {
  it("기타자산 종목만 모두 켜진 채 나오고, 고른 종목만 보내 합산까지 간다", async () => {
    await open(await landRecord(false), await multi("다종목", stock("비상장C"), heavy("라목A"), heavy("라목B")));
    expect(inCard("다종목").getAllByRole("switch").map((s) => [s.getAttribute("aria-label"), s.getAttribute("aria-checked")]))
      .toEqual([["라목A", "true"], ["라목B", "true"]]);
    expect(card("다종목").className).not.toContain("opacity-60");

    recalc("다종목");
    await inCard("다종목").findByText("다시 계산함");
    expect((calls[0].body.items as unknown[]).length).toBe(2);
    pick("부동산 이력");
    pick("다종목");
    fireEvent.click(runButton());
    await screen.findByText("§104⑤ 합산 산출세액");
    const input = calls.at(-1)!.body;
    expect(JSON.stringify(input)).toContain("397500000");
  });

  it("종목을 바꾸면 다시 계산·선택·합산 결과를 버리고, 한 종목은 단건으로 보낸다", async () => {
    await open(await landRecord(false), await multi("다종목", heavy("라목A"), heavy("라목B")));
    recalc("다종목");
    await inCard("다종목").findByText("다시 계산함");
    pick("부동산 이력");
    pick("다종목");
    fireEvent.click(runButton());
    await screen.findByText("§104⑤ 합산 산출세액");

    fireEvent.click(inCard("다종목").getByRole("switch", { name: /라목B/ }));
    expect(screen.queryByText("§104⑤ 합산 산출세액")).toBeNull();
    expect(inCard("다종목").queryByText("다시 계산함")).toBeNull();
    expect((inCard("다종목").getByRole("radio") as HTMLInputElement).checked).toBe(false);
    expect(runButton().disabled).toBe(true);

    recalc("다종목");
    await inCard("다종목").findByText("다시 계산함");
    expect(calls.at(-1)!.body.items).toBeUndefined();
  });

  it("모두 끄면 「다시 계산」 대신 할 일을 적고, 다시 켜면 돌아온다", async () => {
    await open(await landRecord(false), await multi("다종목", heavy("라목A"), stock("비상장C")));
    const toggle = () => fireEvent.click(inCard("다종목").getByRole("switch", { name: /라목A/ }));
    toggle();
    expect(card("다종목").textContent).toContain("기타자산 종목을 하나 이상 고르세요.");
    expect(inCard("다종목").queryByRole("button", { name: "다시 계산" })).toBeNull();
    toggle();
    expect(inCard("다종목").getByRole("button", { name: "다시 계산" })).toBeTruthy();
  });

  it("이력 두 건을 다시 계산한 뒤 앞의 것을 골라도 합산할 수 있다", async () => {
    await open(await landRecord(false), await multi("다종목1", heavy("라목A"), heavy("라목B")), await multi("다종목2", heavy("라목D"), stock("비상장C")));
    for (const t of ["다종목1", "다종목2"]) {
      recalc(t);
      await inCard(t).findByText("다시 계산함");
    }
    pick("부동산 이력");
    pick("다종목1");
    expect(runButton().disabled).toBe(false);
  });

  it("다시 계산이 막히면 사유와 고치는 방법이 카드에 나온다", async () => {
    const broken = heavy("라목A", { transferDate: "" });
    await open(await landRecord(false), {
      ...(await multi("다종목", heavy("라목A"), heavy("라목B"))),
      inputData: { __multiStock: true, items: [heavy("라목B"), broken] },
    });
    recalc("다종목");
    await waitFor(() => expect(card("다종목").textContent).toContain("「이 조건으로 재계산」"));
    expect(inCard("다종목").getByRole("button", { name: "다시 계산" })).toBeTruthy();
  });
});

describe("「두 계산 밖에서 이미 쓴 기본공제」 — 고른 종목이 달라지면 버린다", () => {
  const used = (v: string) => ({ realEstateGroupBasicDeductionUsed: v });
  const input = () => screen.getByTestId("cross-outside-deduction-input") as HTMLInputElement;
  const typed = (v: string) => fireEvent.change(input(), { target: { value: v } });
  const choose = async (title: string) => {
    recalc(title);
    await inCard(title).findByText("다시 계산함");
    pick(title);
  };
  const toggle = (title: string, name: RegExp) => fireEvent.click(inCard(title).getByRole("switch", { name }));

  it("종목을 끄면 적어 둔 값이 사라져 다시 묻고, 새로 적은 값만 계산에 들어간다", async () => {
    await open(await landRecord(false), await multi("다종목", heavy("라목A", used("0")), heavy("라목B", used("1000000"))));
    pick("부동산 이력");
    await choose("다종목");
    typed("1500000");
    toggle("다종목", /라목B/);
    await choose("다종목");
    expect(input().value).toBe("");
    expect(text()).toContain("기타자산 1,000,000원");

    typed("1000000");
    calls.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "배분 조정하여 계산" }));
    await screen.findByText("기본공제를 다시 배분했습니다");
    const sent = calls.filter((c) => c.url.endsWith("/stock-transfer")).map((c) => c.body.realEstateGroupBasicDeductionUsed);
    expect(sent).toEqual([1_000_000, 2_500_000, 1_000_000]); // 통산 측정(저장값) · 부동산에 전액 · 기타자산에 전액
    expect(text()).toContain("기본공제 1,500,000원");
  });

  it("다른 이력을 고른 동안 종목을 바꿔도 되살아나지 않는다", async () => {
    await open(
      await landRecord(false),
      await multi("다종목1", heavy("라목A", used("1000000")), heavy("라목B", used("1000000"))),
      await multi("다종목2", heavy("라목D"), heavy("라목E")),
    );
    pick("부동산 이력");
    await choose("다종목1");
    typed("1500000");
    await choose("다종목2");
    toggle("다종목1", /라목B/);
    await choose("다종목1");
    expect(input().value).toBe("");
  });

  it("종목을 바꾸지 않은 이력에 적은 값은 남는다", async () => {
    await open(
      await landRecord(false),
      await multi("다종목1", heavy("라목A", used("1000000")), heavy("라목B", used("1000000"))),
      await multi("다종목2", heavy("라목D"), heavy("라목E")),
    );
    pick("부동산 이력");
    await choose("다종목1");
    typed("1500000");
    toggle("다종목2", /라목E/);
    expect(input().value.replace(/,/g, "")).toBe("1500000");
  });

  it("중복 안내는 계산 결과만 말한다 — 세액이 작은 쪽", async () => {
    await open(await landRecord(false), await multi("다종목", heavy("라목A"), heavy("라목B")));
    pick("부동산 이력");
    await choose("다종목");
    const notice = screen.getByText("양도소득 기본공제가 중복 적용되어 있습니다").closest("section, div")!.parentElement!.textContent!;
    expect(text()).toContain("두 경우를 각각 계산해 산출세액이 작은 쪽");
    expect(notice).not.toMatch(/유리|불리|절감/);
  });
});

describe("부동산 차손과의 통산", () => {
  it("종목마다 통산 내역이 이름과 함께 나오고 산출세액은 25,685,000", async () => {
    await open(
      await landRecord(true),
      await multi("다종목", heavy("이익종목", { transferDate: "2026-03-15" }), heavy("손실종목", { perShareTransferPrice: "50000" })),
    );
    recalc("다종목");
    await inCard("다종목").findByText("다시 계산함");
    pick("부동산 이력");
    pick("다종목");
    fireEvent.click(screen.getByTestId("cross-loss-offset-run"));
    const table = await screen.findByTestId("cross-loss-offset-table");
    expect(table.textContent).toContain("기타자산 · 이익종목");
    expect(table.textContent).not.toContain("기타자산 · 기타자산");
    expect(text()).toContain("25,685,000");
  });
});
