/**
 * @vitest-environment jsdom
 *
 * 증여세 사전증여 행의 조특법 §71 칸 — 과세부분 ㉯ 「0」(전액 감면 회차)과 빈칸(전액 합산)을 구분한다.
 * 결과 「사전증여 합산 내역」은 전액 감면 행을 「10년 경과」로 적지 않는다.
 */
import { useState } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { GiftRowTaxBaseBlock } from "@/components/calc/prior-gift/GiftRowGiftAmounts";
import { GiftPriorGiftAggregationCard } from "@/components/calc/results/GiftPriorGiftAggregationCard";
import { makeEmptyGift } from "@/components/calc/prior-gift/meta";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const base: PriorGift = {
  ...makeEmptyGift(),
  donor: "father",
  giftDate: "2021-05-10",
  giftAmount: 400_000_000,
  farmlandReductionApplied: true,
  farmlandReductionAmount: 60_000_000,
};

function Harness({ onSet }: { onSet: (patch: Partial<PriorGift>) => void }) {
  const [gift, setGift] = useState<PriorGift>(base);
  return (
    <GiftRowTaxBaseBlock
      gift={gift}
      set={(patch) => {
        onSet(patch);
        setGift((g) => ({ ...g, ...patch }));
      }}
      onBaseTouched={() => {}}
      needsRoundPriorTaxCredit={false}
      needsRoundGiftTaxableValue={false}
    />
  );
}

describe("과세부분 농지가액 ㉯ 칸", () => {
  it("「0」을 입력하면 0으로 저장되고 다시 그려도 남는다 · 비우면 미입력", () => {
    const onSet = vi.fn();
    render(<Harness onSet={onSet} />);
    const field = screen.getByLabelText(/과세부분 농지가액 ㉯/) as HTMLInputElement;
    fireEvent.change(field, { target: { value: "0" } });
    expect(onSet).toHaveBeenLastCalledWith({ farmlandTaxablePortion: 0 });
    expect(field.value).toBe("0");
    fireEvent.change(field, { target: { value: "" } });
    expect(onSet).toHaveBeenLastCalledWith({ farmlandTaxablePortion: undefined });
  });
});

describe("그 회차 전에 이미 쓴 증여재산공제 칸", () => {
  it("감면 농지 행에서만 보이고 「0」과 빈칸을 구분한다 · 감면 표시를 끄면 함께 비운다", () => {
    const onSet = vi.fn();
    render(<Harness onSet={onSet} />);
    const field = screen.getByTestId("gift-prior-round-other-used-deduction") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "0" } });
    expect(onSet).toHaveBeenLastCalledWith({ roundOtherUsedDeduction: 0 });
    expect(field.value).toBe("0");
    fireEvent.change(field, { target: { value: "50000000" } });
    expect(onSet).toHaveBeenLastCalledWith({ roundOtherUsedDeduction: 50_000_000 });
    fireEvent.click(screen.getByText("이 회차 §71 농지 감면 적용"));
    expect(onSet.mock.lastCall![0]).toMatchObject({ farmlandReductionApplied: undefined, roundOtherUsedDeduction: undefined });
    expect(screen.queryByTestId("gift-prior-round-other-used-deduction")).toBeNull();
  });
});

describe("사전증여 목록 — 같은 날 나눠 적은 것으로 보이는 과세표준 안내", () => {
  const sameDay = (giftTaxBase: number): PriorGift[] =>
    [0, 1].map(() => ({
      ...makeEmptyGift(), donor: "father", giftDate: "2024-03-01", giftAmount: 200_000_000, giftTaxBase, computedTax: 25_000_000, roundMarriageBirthDeduction: 0,
    }));
  const show = (giftTaxBase: number) =>
    render(<PriorGiftInput mode="gift" gifts={sameDay(giftTaxBase)} onChange={() => {}} currentGiftDate="2025-06-01" currentDonor="father" />);

  it("합계보다 작으면 안내 · 합계면 안내 없음", () => {
    show(175_000_000);
    expect(screen.getByTestId("gift-prior-same-date-base-notice").textContent).toContain("그 날 합계를 적었는지");
    cleanup();
    show(350_000_000);
    expect(screen.queryByTestId("gift-prior-same-date-base-notice")).toBeNull();
  });
});

describe("결과 「사전증여 합산 내역」", () => {
  it("전액 감면 행(㉯ 0)은 §71 사유로 제외 표시", () => {
    render(
      <GiftPriorGiftAggregationCard
        giftDate="2023-05-10"
        mainDonor="father"
        priorGifts={[{ ...base, farmlandTaxablePortion: 0 }]}
      />,
    );
    expect(screen.getByTestId("gift-result-prior-excluded-0").textContent).toBe("§71 전액 감면 농지 · 합산 제외");
  });
});
