/**
 * 증여 모드 사전증여 행 「그 회차 납부세액공제」 칸(⑤) — 겹쳐 쌓이지 않는 합산(재산세과-602)의 합산 회차 행에서만 연다.
 * 노출 조건은 ⑧·⑫와 같은 엔진 술어(`aggregatePriorGiftsForGift(...).nestedChainRoundDates`)다. 친 값은 행 roundPriorTaxCredit로 간다.
 * 사실관계: 법규과-2208(2003·2011·2016·2018 → 2025-12-11 5차) — 2011 ⑦에 2018 합산기간 밖 2003분.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: vi.fn(async () => []) },
}));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const K = 1_000;
const row = (giftDate: string, giftAmount: number, giftTaxBase: number, computedTax: number): PriorGift => ({
  giftDate,
  giftAmount,
  donor: "father",
  giftTaxBase,
  computedTax,
  giftTaxPaid: 0,
  isHeir: true,
});
const ROWS_2208: PriorGift[] = [
  row("2003-12-26", 112_094 * K, 82_094 * K, 8_209_400),
  row("2011-06-30", 15_230 * K, 97_324 * K, 9_732_400),
  row("2016-12-23", 57_340 * K, 22_570 * K, 2_257_000),
  row("2018-11-02", 58_509 * K, 81_079 * K, 8_107_900),
];

function Harness({ initial, onChange }: { initial: PriorGift[]; onChange: (g: PriorGift[]) => void }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return (
    <PriorGiftInput
      gifts={gifts}
      onChange={(g) => {
        onChange(g);
        setGifts(g);
      }}
      mode="gift"
      currentGiftDate="2025-12-11"
      currentDonor="father"
    />
  );
}

async function open(i: number): Promise<HTMLElement> {
  fireEvent.click(screen.getByTestId(`prior-gift-table-row-${i}`));
  return (await screen.findByTestId("prior-gift-edit-dialog")) as HTMLElement;
}

describe("「그 회차 납부세액공제」 칸 노출", () => {
  it("합산 회차(2016) 행에서 열리고 친 값이 roundPriorTaxCredit로 간다", async () => {
    const onChange = vi.fn();
    render(<Harness initial={ROWS_2208} onChange={onChange} />);
    const dialog = await open(2);
    const input = within(dialog).getByTestId("gift-prior-round-tax-credit");
    fireEvent.change(input.querySelector("input") ?? input, { target: { value: "1,523,000" } });
    const last = onChange.mock.calls.at(-1)![0] as PriorGift[];
    expect(last[2].roundPriorTaxCredit).toBe(1_523_000);
    expect(last[3].roundPriorTaxCredit).toBeUndefined();
  });

  it("합산 회차가 아닌 행(2003 · 탈락 2011)에는 없다", async () => {
    render(<Harness initial={ROWS_2208} onChange={vi.fn()} />);
    expect(within(await open(0)).queryByTestId("gift-prior-round-tax-credit")).toBeNull();
    fireEvent.keyDown(screen.getByTestId("prior-gift-edit-dialog"), { key: "Escape" });
    await new Promise((r) => setTimeout(r, 30));
    expect(within(await open(1)).queryByTestId("gift-prior-round-tax-credit")).toBeNull();
  });

  it("겹친 합산이 아니면(2011 ⑤ = 그 회차 가액, 2003 행 없음) 합산 회차 행에도 없다", async () => {
    const rows = ROWS_2208.slice(1).map((g) => (g.giftDate === "2011-06-30" ? { ...g, giftTaxBase: 15_230 * K } : g));
    render(<Harness initial={rows} onChange={vi.fn()} />);
    expect(within(await open(1)).queryByTestId("gift-prior-round-tax-credit")).toBeNull();
  });
});

describe("「그 회차 증여세 과세가액」 칸 노출 — 탈락 회차 역산 공제 < 그 회차 한도", () => {
  const M = 1_000_000;
  // 이번 2025-12-11 · 2014-03-01 1억 ⑤ 9,500만(역산 공제 500만 < 5천만) · 2018-03-01 1억 ⑤ 1.5억 → 2014가 탈락 회차
  const rows: PriorGift[] = [row("2014-03-01", 100 * M, 95 * M, 9_500_000), row("2018-03-01", 100 * M, 150 * M, 20 * M)];

  it("탈락 회차(2014) 행에서 열리고 친 값이 roundGiftTaxableValue로 간다 · 직전 회차(2018) 행에는 없다", async () => {
    const onChange = vi.fn();
    render(<Harness initial={rows} onChange={onChange} />);
    const dialog = await open(0);
    const field = within(dialog).getByTestId("gift-prior-round-taxable-value");
    fireEvent.change(field.querySelector("input") ?? field, { target: { value: "145,000,000" } });
    expect((onChange.mock.calls.at(-1)![0] as PriorGift[])[0].roundGiftTaxableValue).toBe(145 * M);
    fireEvent.keyDown(screen.getByTestId("prior-gift-edit-dialog"), { key: "Escape" });
    await new Promise((r) => setTimeout(r, 30));
    expect(within(await open(1)).queryByTestId("gift-prior-round-taxable-value")).toBeNull();
  });

  it("역산 공제가 한도 이상(2014 ⑤ 5천만)이면 없다", async () => {
    const ok = rows.map((g) => (g.giftDate === "2014-03-01" ? { ...g, giftTaxBase: 50 * M } : g));
    render(<Harness initial={ok} onChange={vi.fn()} />);
    expect(within(await open(0)).queryByTestId("gift-prior-round-taxable-value")).toBeNull();
  });
});
