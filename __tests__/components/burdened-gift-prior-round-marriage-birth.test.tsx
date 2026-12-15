/**
 * @vitest-environment jsdom
 *
 * 부담부증여 사전증여 행 — 「그 회차 혼인·출산 공제액」 칸(부표 3 ⑨) 표시 조건.
 * 표시·필수는 `bgRoundMarriageBirthRequired`(엔진 게이트와 같은 술어)가 정한다. 쓰이지 않는 행은 값이 남았을 때만 보여 지울 수 있게 한다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import { BurdenedGiftPriorGiftsBlock } from "@/components/calc/transfer/BurdenedGiftPriorGiftsBlock";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

afterEach(cleanup);

const SEL = '[data-field="bgPriorGifts.0.roundMarriageBirthDeduction"]';
const row = (over: Record<string, string> = {}) => ({
  giftDate: "2024-03-01",
  giftAmount: "150000000",
  giftTaxPaid: "0",
  computedTax: "1000000",
  giftTaxBase: "10000000",
  ...over,
});
const asset = (rows: ReturnType<typeof row>[], rel: AssetForm["bgDonorRelation"] = "lineal_ascendant_adult") =>
  ({ ...makeDefaultAsset(1), bgDonorRelation: rel, bgPriorGifts: rows }) as AssetForm;
const renderBlock = (a: AssetForm, transferDate: string | undefined = "2025-06-01", onChange = vi.fn()) =>
  render(<BurdenedGiftPriorGiftsBlock asset={a} onChange={onChange} transferDate={transferDate} />);

describe("BurdenedGiftPriorGiftsBlock — 혼인·출산 공제액 칸", () => {
  it("필수 행(이번 증여 2025 · 직계존속 · 2024 회차)은 칸이 보이고 비워 둘 수 없다고 말한다", () => {
    const { container } = renderBlock(asset([row()]));
    expect(container.querySelector(SEL)).not.toBeNull();
    expect(container.textContent).toContain("비워 둘 수 없습니다");
    expect(container.textContent).toContain("없으면 0을 입력하세요");
  });

  it("2023 회차 · 배우자 관계 · 이번 증여 2023 · 양도일 미입력이면 칸이 없다", () => {
    expect(renderBlock(asset([row({ giftDate: "2023-03-01" })])).container.querySelector(SEL)).toBeNull();
    cleanup();
    expect(renderBlock(asset([row()], "spouse")).container.querySelector(SEL)).toBeNull();
    cleanup();
    expect(renderBlock(asset([row({ giftDate: "2022-03-01" })]), "2023-06-01").container.querySelector(SEL)).toBeNull();
    cleanup();
    expect(renderBlock(asset([row()]), "").container.querySelector(SEL)).toBeNull();
  });

  it("쓰이지 않는 행에 값이 남아 있으면 칸이 보여 지울 수 있다 (0은 보이지 않는다)", () => {
    const stale = renderBlock(asset([row({ giftDate: "2023-03-01", roundMarriageBirthDeduction: "5000000" })]));
    expect(stale.container.querySelector(SEL)).not.toBeNull();
    expect(stale.container.textContent).toContain("값을 지워 주세요");
    cleanup();
    expect(renderBlock(asset([row({ giftDate: "2023-03-01", roundMarriageBirthDeduction: "0" })])).container.querySelector(SEL)).toBeNull();
  });

  it("0 입력은 '0' 문자열로 행에 저장된다(공란으로 되돌리지 않는다)", () => {
    const onChange = vi.fn();
    const { container } = renderBlock(asset([row()]), "2025-06-01", onChange);
    const input = container.querySelector(`${SEL} input`) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "0" } });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0][0].bgPriorGifts[0].roundMarriageBirthDeduction).toBe("0");
  });
});
