/**
 * @vitest-environment jsdom
 *
 * 부담부증여·초과배당 사전증여 행의 남은 칸(2026-12-22 「전부」) — 표시 조건과 입력이 폼 행에 쓰이는지.
 *   BG: 세대생략 → 「당시 세대생략 할증세액」 · 직계존속 → 「이 회차 증여자가 이번 증여 전 사망」 · 항상 「부과제척기간 만료」 · 배우자 포함 안내
 *   ED: 직계존속 → 사망 토글 · 항상 만료 토글 · 필수 행만 「그 회차 혼인·출산 공제액」
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { BurdenedGiftPriorGiftsBlock } from "@/components/calc/transfer/BurdenedGiftPriorGiftsBlock";
import { ExcessDividendPriorGiftRows } from "@/components/calc/deemed-gift/ExcessDividendPriorGiftRows";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { EdPriorGiftRow } from "@/components/calc/deemed-gift/deemed-form-rows";

afterEach(cleanup);

const bgRow = { giftDate: "2020-03-01", giftAmount: "100000000", giftTaxPaid: "0", computedTax: "5000000", giftTaxBase: "50000000" };
const bgAsset = (over: Partial<AssetForm> = {}) =>
  ({ ...makeDefaultAsset(1), bgDonorRelation: "lineal_ascendant_adult", bgPriorGifts: [bgRow], ...over }) as AssetForm;
const q = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`);

describe("BurdenedGiftPriorGiftsBlock — 남은 칸", () => {
  it("직계존속·세대생략 아님: 사망·만료 토글은 보이고 할증세액 칸은 없다 · 배우자 포함 안내", () => {
    const { container } = render(<BurdenedGiftPriorGiftsBlock asset={bgAsset()} onChange={vi.fn()} transferDate="2024-06-01" />);
    expect(q(container, "bg-prior-deceased-toggle-0")).not.toBeNull();
    expect(q(container, "bg-prior-time-barred-toggle-0")).not.toBeNull();
    expect(q(container, "bg-prior-surcharge-0")).toBeNull();
    expect(container.textContent).toContain("그 배우자(부·모, 조부·조모)에게서 받은 증여도 넣으세요");
  });

  it("세대생략이면 할증세액 칸 · 배우자 관계면 사망 토글 없음", () => {
    expect(q(render(<BurdenedGiftPriorGiftsBlock asset={bgAsset({ bgIsGenerationSkip: true })} onChange={vi.fn()} transferDate="2024-06-01" />).container, "bg-prior-surcharge-0")).not.toBeNull();
    cleanup();
    expect(q(render(<BurdenedGiftPriorGiftsBlock asset={bgAsset({ bgDonorRelation: "spouse" })} onChange={vi.fn()} transferDate="2024-06-01" />).container, "bg-prior-deceased-toggle-0")).toBeNull();
  });

  it("사망 토글을 켜면 행에 donorDeceasedDate: \"\"(켬·미입력) · 만료 토글은 true", () => {
    const onChange = vi.fn();
    const { container } = render(<BurdenedGiftPriorGiftsBlock asset={bgAsset()} onChange={onChange} transferDate="2024-06-01" />);
    fireEvent.click(q(container, "bg-prior-deceased-toggle-0")!.querySelector("[role=\"switch\"]")!);
    expect(onChange.mock.calls.at(-1)?.[0].bgPriorGifts[0].donorDeceasedDate).toBe("");
    fireEvent.click(q(container, "bg-prior-time-barred-toggle-0")!.querySelector("[role=\"switch\"]")!);
    expect(onChange.mock.calls.at(-1)?.[0].bgPriorGifts[0].giftTaxTimeBarred).toBe(true);
  });

  it("「이번 증여자와 다른 사람의 증여」를 켜면 증여일·가액만 남는다 · 배우자 관계면 토글이 없다", () => {
    const onChange = vi.fn();
    const { container } = render(<BurdenedGiftPriorGiftsBlock asset={bgAsset()} onChange={onChange} transferDate="2024-06-01" />);
    expect(container.textContent).toContain("조부모가 한 증여면 켜세요");
    fireEvent.click(q(container, "bg-prior-other-donor-toggle-0")!.querySelector("[role=\"switch\"]")!);
    expect(onChange.mock.calls.at(-1)?.[0].bgPriorGifts[0].fromOtherDonor).toBe(true);
    cleanup();

    const on = (over: Partial<AssetForm> = {}) =>
      render(<BurdenedGiftPriorGiftsBlock asset={bgAsset({ bgPriorGifts: [{ ...bgRow, fromOtherDonor: true }], ...over })} onChange={vi.fn()} transferDate="2024-06-01" />).container;
    const fields = (c: HTMLElement) => [...c.querySelectorAll("[data-field]")].map((e) => e.getAttribute("data-field"));
    const shown = on();
    expect(fields(shown)).toEqual(["bgPriorGifts.0.giftDate", "bgPriorGifts.0.giftAmount"]);
    expect([q(shown, "bg-prior-deceased-toggle-0"), q(shown, "bg-prior-time-barred-toggle-0")]).toEqual([null, null]);
    cleanup();
    const spouse = on({ bgDonorRelation: "spouse" });
    expect(q(spouse, "bg-prior-other-donor-toggle-0")).toBeNull();
    expect(fields(spouse)).toContain("bgPriorGifts.0.computedTax");
  });
});

const edRow: EdPriorGiftRow = { id: "a", giftDate: "2024-05-01", giftAmount: "200000000", giftTaxBase: "50000000", computedTax: "5000000", surcharge: "" };
const renderEd = (over: Partial<Parameters<typeof ExcessDividendPriorGiftRows>[0]> = {}) =>
  render(
    <ExcessDividendPriorGiftRows
      rows={[edRow]}
      onChange={vi.fn()}
      needsSurcharge={false}
      dividendDate="2025-06-30"
      r6Dates={{ roundCreditDates: [], taxableValueDates: [] }}
      ascendant
      marriageBirthRequired={() => true}
      {...over}
    />,
  );

describe("ExcessDividendPriorGiftRows — 남은 칸", () => {
  it("필수 행 혼인·출산 칸 · 직계존속 사망 토글 · 만료 토글", () => {
    const { container } = renderEd();
    expect(q(container, "ed-prior-round-marriage-birth-0")).not.toBeNull();
    expect(q(container, "ed-prior-deceased-toggle-0")).not.toBeNull();
    expect(q(container, "ed-prior-time-barred-toggle-0")).not.toBeNull();
  });

  it("필수 아니면 혼인·출산 칸 없음 · 직계존속 아니면 사망 토글 없음", () => {
    const { container } = renderEd({ ascendant: false, marriageBirthRequired: () => false });
    expect(q(container, "ed-prior-round-marriage-birth-0")).toBeNull();
    expect(q(container, "ed-prior-deceased-toggle-0")).toBeNull();
    expect(q(container, "ed-prior-time-barred-toggle-0")).not.toBeNull();
  });
});
