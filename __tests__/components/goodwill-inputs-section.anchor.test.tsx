/**
 * PR-0d anchor — 영업권 보완 입력 화면(GoodwillInputsSection) · 영업권 표(GoodwillCalculationTable) 표시.
 *
 * - 「아」 칸은 늘 보인다 · 빈칸 = undefined(0으로 바꾸지 않는다)
 * - 단서 토글은 2호(사업개시 3년 미만 등) + 상속개시일·증여일 2015.2.3. 이후일 때만 보인다
 * - 단서 ON + 2020.2.11. 이후 → 연도별 칸(법인 금액 / 직접 입력) · 2020.2.11. 전 → 차단 안내
 * - 단서 OFF → 개인 기간 칸도 지운다
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { GoodwillInputsSection } from "@/components/calc/inheritance/unlisted-stock-v2/GoodwillInputsSection";
import { GoodwillCalculationTable } from "@/components/calc/inheritance/unlisted-stock-v2/GoodwillCalculationTable";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { UnlistedGoodwillInputs, UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { goodwillBase } from "../tax-engine/_helpers/unlisted-goodwill-pr0d.fixture";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";

afterEach(cleanup);

const LT3Y = { businessStartDate: "2023-03-01", evaluationDate: "2025-06-30" } as const;
const OLD = { businessStartDate: "2010-01-01", evaluationDate: "2025-06-30" } as const;

function renderSection(input: UnlistedStockValuationInput) {
  const onChange = vi.fn();
  const view = render(<GoodwillInputsSection input={input} onChange={onChange} />);
  return { onChange, container: view.container };
}
const provisoSwitch = () => within(screen.getByTestId("goodwill-proviso-toggle")).getByRole("switch");

describe("GoodwillInputsSection (PR-0d)", () => {
  it("[UI-GW-1] 3년 이상 법인 → 「아」 칸만 · 단서 토글 없음 · 입력하면 purchasedIntangibleNet 정수 · 지우면 undefined", () => {
    const { onChange } = renderSection(goodwillBase(OLD));
    expect(screen.queryByTestId("goodwill-proviso-toggle")).toBeNull();
    const cell = screen.getByTestId("goodwill-intangible-input");
    fireEvent.change(cell, { target: { value: "84,309,007" } });
    expect(onChange).toHaveBeenLastCalledWith({ purchasedIntangibleNet: 84_309_007 });
    cleanup();
    const second = renderSection(goodwillBase({ ...OLD, goodwillInputs: { purchasedIntangibleNet: 5 } }));
    fireEvent.change(screen.getByTestId("goodwill-intangible-input"), { target: { value: "" } });
    expect(second.onChange).toHaveBeenLastCalledWith({ purchasedIntangibleNet: undefined });
  });

  it("[UI-GW-2] 2호 + 2025 → 단서 토글 OFF로 보인다 · 켜면 section55_3_2Proviso true", () => {
    const { onChange } = renderSection(goodwillBase(LT3Y));
    expect(provisoSwitch()).toHaveAttribute("aria-checked", "false");
    fireEvent.click(provisoSwitch());
    expect(onChange).toHaveBeenLastCalledWith({ section55_3_2Proviso: true });
  });

  it("[UI-GW-3] 2015-02-02 증여 → 단서 토글 없음(단서 신설 전)", () => {
    renderSection(goodwillBase({ businessStartDate: "2013-03-01", evaluationDate: "2015-02-02" }));
    expect(screen.queryByTestId("goodwill-proviso-toggle")).toBeNull();
  });

  it("[UI-GW-4] 단서 ON + 2025 → 연도 칸 3개(값 corporate·personal) · 직접 입력 고르면 빈 칸({}) · 오류 안내", () => {
    const input = goodwillBase({ ...LT3Y, goodwillInputs: { section55_3_2Proviso: true } });
    const { onChange, container } = renderSection(input);
    expect(screen.getByTestId("goodwill-personal-slots")).toBeTruthy();
    expect(radioValues(container, "goodwill-slot-kind-2")).toEqual(["corporate", "personal"]);
    expect(checkedRadioValue(container, "goodwill-slot-kind-2")).toBe("corporate");
    fireEvent.click(screen.getByTestId("goodwill-slot-2-personal"));
    const next = onChange.mock.calls.at(-1)![0] as UnlistedGoodwillInputs;
    expect(next.personalPeriodSlots).toEqual([null, null, {}]);
    cleanup();
    renderSection({ ...input, goodwillInputs: next });
    expect(screen.getByTestId("goodwill-inputs-error").textContent).toContain("3년전 개인사업 기간 순손익액");
  });

  it("[UI-GW-5] 직접 입력 칸에 금액(음수 허용) → amount · 단서 OFF → 칸도 지운다", () => {
    const input = goodwillBase({
      ...LT3Y,
      goodwillInputs: { section55_3_2Proviso: true, personalPeriodSlots: [null, null, {}] },
    });
    const { onChange } = renderSection(input);
    fireEvent.change(screen.getByTestId("goodwill-personal-amount-2"), { target: { value: "-1,200" } });
    expect((onChange.mock.calls.at(-1)![0] as UnlistedGoodwillInputs).personalPeriodSlots).toEqual([null, null, { amount: -1_200 }]);
    fireEvent.click(provisoSwitch());
    expect(onChange).toHaveBeenLastCalledWith({ section55_3_2Proviso: undefined, personalPeriodSlots: undefined });
  });

  it("[UI-GW-6] 단서 ON + 2020-02-10 증여 → 연도 칸 대신 차단 안내", () => {
    renderSection(
      goodwillBase({ businessStartDate: "2018-03-01", evaluationDate: "2020-02-10", goodwillInputs: { section55_3_2Proviso: true } }),
    );
    expect(screen.queryByTestId("goodwill-personal-slots")).toBeNull();
    expect(screen.getByTestId("goodwill-proviso-pre2020").textContent).toContain("2020.2.11. 전");
  });
});

describe("GoodwillCalculationTable — 단서·개인 기간 표시 (PR-0d)", () => {
  it("[UI-GW-7] 단서 적용 → 배제 박스 대신 표 · 「단서」 한 줄 · 가 hint에 3년전 직접 입력 · 자 322,216,873", () => {
    const r = evaluateUnlistedStockV2(
      goodwillBase({
        ...LT3Y,
        goodwillInputs: { section55_3_2Proviso: true, personalPeriodSlots: [null, null, { amount: 120_000_000 }] },
      }),
    );
    const { container } = render(<GoodwillCalculationTable goodwill={r.goodwillCalculation} />);
    expect(screen.getByTestId("goodwill-proviso-applied")).toBeTruthy();
    expect(container.textContent).toContain("개인사업 기간 포함(§59② 괄호 — 3년전 직접 입력)");
    expect(container.textContent).toContain("322,216,873원");
    expect(container.textContent).not.toContain("영업권 자동 배제");
  });
});
