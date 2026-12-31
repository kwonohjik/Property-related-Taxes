/**
 * @vitest-environment jsdom
 *
 * anchor — §104⑤ 합산 화면
 * · T27-17: 두 계산 밖에서 이미 쓴 기본공제를 어떻게 봤는지 알리고, 통산·배분에서 다시 빼지 않는다.
 * · T27-42: 개정 전 기준으로 저장한 부동산 이력에 「개정 전 기준 계산」 배지와 다시 저장 안내를 붙인다.
 *
 * 이력은 두 계산기 route를 실제로 태워 만들고, 화면에서 누른다.
 */
import React from "react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import type { CalculationRecord } from "@/lib/storage/types";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const store = vi.hoisted(() => ({ records: [] as unknown[] }));
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: () => Promise.resolve(store.records) },
}));

import Cross1045Client from "@/app/calc/cross-104-5/Cross1045Client";
import { records, stubCrossRoutes } from "../calc/_helpers/cross-104-5-outside-basic-deduction";

beforeEach(stubCrossRoutes);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const titled = (r: CalculationRecord, id: string, title: string): CalculationRecord => ({ ...r, id, title });
/** 개정 반영 전에 저장한 이력 — 계산 기준 표지가 없다 */
const unstamped = (r: CalculationRecord): CalculationRecord => {
  const resultData = { ...(r.resultData as Record<string, unknown>) };
  delete resultData.lawRevisionLevel;
  return { ...r, resultData };
};

async function open(used: { re: number; oa: number }) {
  const made = await records(2027, used.re, used.oa, { loss: true, house: false }, false);
  store.records = [
    titled(unstamped(made.realEstateRecord), "re-old", "부동산 옛 이력"),
    titled(made.realEstateRecord, "re-new", "부동산 새 이력"),
    titled(made.otherAssetRecord, "oa", "기타자산 이력"),
  ];
  render(<Cross1045Client />);
  await screen.findByText(/부동산 옛 이력/);
}
const pick = (title: RegExp) => fireEvent.click(screen.getByRole("radio", { name: title }));
const text = () => document.body.textContent ?? "";
const deductionInput = () => screen.getByRole("textbox", { name: /두 계산 밖에서 이미 쓴 기본공제/ }) as HTMLInputElement;
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("T27-42 개정 전 기준으로 저장한 부동산 이력", () => {
  it("옛 이력에만 배지와 「양도소득세 계산기에서 불러와 다시 저장」 안내가 붙는다", async () => {
    await open({ re: 0, oa: 0 });
    const badges = screen.getAllByTestId("cross-law-revision-stale");
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toContain("개정 전 기준 계산");
    expect(badges[0].textContent).toContain("양도소득세 계산기");
    expect(badges[0].textContent).toContain("새로 생긴 질문에 답");
    expect(badges[0].textContent).toContain("다시 저장");
    expect(badges[0].closest("[data-testid='cross-candidate']")?.textContent).toContain("부동산 옛 이력");
  });
});

describe("T27-17 두 계산 밖에서 이미 쓴 기본공제", () => {
  it("보고서 시료 — 밖에서 250만원을 다 쓴 것으로 안내하고, 통산 계산이 다시 빼지 않는다", async () => {
    await open({ re: 13_500_000, oa: 2_500_000 });
    pick(/부동산 옛 이력/);
    pick(/기타자산 이력/);
    expect(deductionInput().value).toBe("2,500,000");
    fireEvent.click(screen.getByRole("button", { name: "차손 통산하여 계산" }));
    await screen.findByText("기본공제를 다시 배분했습니다");
    expect(text()).toContain("어느 쪽에도 일반 기본공제를 더 빼지 않았습니다");
    // 9천만 × 35% − 1,544만 (수정 전 15,240,000)
    expect(text()).toContain("16,060,000");
    expect(text()).not.toContain("15,240,000");
  });

  it("두 칸 값이 서로 맞지 않으면 채우지 않고, 입력하기 전에는 배분 계산을 막는다", async () => {
    await open({ re: 1_000_000, oa: 0 });
    pick(/부동산 새 이력/);
    pick(/기타자산 이력/);
    const note = screen.getByTestId("cross-outside-deduction");
    expect(deductionInput().value).toBe("");
    expect(note.textContent).toContain("저장값만으로는 정할 수 없습니다");
    expect(button("차손 통산하여 계산").disabled).toBe(true);
    // 추측한 금액으로 «중복»을 말하지 않는다
    expect(screen.queryByText("양도소득 기본공제가 중복 적용되어 있습니다")).toBeNull();
    // 영문 필드명은 화면에 없다
    expect(text()).not.toMatch(/annualBasicDeductionUsed|realEstateGroupBasicDeductionUsed/);

    fireEvent.change(deductionInput(), { target: { value: "3000000" } });
    expect(screen.getByTestId("cross-outside-deduction").textContent).toContain("2,500,000원을 넘을 수 없습니다");
    expect(button("차손 통산하여 계산").disabled).toBe(true);

    fireEvent.change(deductionInput(), { target: { value: "1000000" } });
    expect(button("배분 조정하여 계산").disabled).toBe(false);
    fireEvent.click(button("배분 조정하여 계산"));
    // 계산 중에는 금액을 바꿀 수 없다
    expect(deductionInput().disabled).toBe(true);
    await screen.findByText("기본공제를 다시 배분했습니다");
    expect(text()).toContain("기본공제 1,500,000원(두 계산 밖에서 쓴 금액을 뺀 나머지)");

    // 금액을 고치면 앞의 배분 결과는 지운다
    fireEvent.change(deductionInput(), { target: { value: "2000000" } });
    expect(screen.queryByText("기본공제를 다시 배분했습니다")).toBeNull();
  });

  it("두 칸에 같은 금액을 적었으면 그 금액을 뺀 나머지만 남는다 — 두 공제와 합쳐 초과를 알린다", async () => {
    await open({ re: 2_000_000, oa: 2_000_000 });
    pick(/부동산 새 이력/);
    pick(/기타자산 이력/);
    // 부동산 0(토지 차손) + 기타자산 50만 + 밖 200만 = 250만 → 초과 없음
    expect(deductionInput().value).toBe("2,000,000");
    expect(screen.queryByText("양도소득 기본공제가 중복 적용되어 있습니다")).toBeNull();
  });

  it("기사용을 적지 않았으면 안내가 없다", async () => {
    await open({ re: 0, oa: 0 });
    pick(/부동산 새 이력/);
    pick(/기타자산 이력/);
    expect(screen.queryByTestId("cross-outside-deduction")).toBeNull();
  });
});
