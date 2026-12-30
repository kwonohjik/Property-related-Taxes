/**
 * @vitest-environment jsdom
 *
 * 증여세 사전증여 행의 조특법 §71 칸 — 과세부분 ㉯ 「0」(전액 감면 회차)과 빈칸(전액 합산)을 구분한다.
 * 결과 「사전증여 합산 내역」은 전액 감면 행을 「10년 경과」로 적지 않는다.
 */
import { useState } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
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
