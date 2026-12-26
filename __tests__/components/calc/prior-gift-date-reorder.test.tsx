/**
 * 상속세 사전증여 — 증여일의 월만 고쳐 회차 순서가 뒤집힐 때 (세액공제 리뷰 N-31, 2026-12-26)
 *
 * 고친 행을 먼저 계산하면서 다른 행의 옛 자동값(고친 행을 앞 회차로 합산한 세액)을 뺐다. 목록 갱신은 고친 행을 다시 계산하지 않아
 * 「자동계산」 표지가 붙은 낡은 값이 남았다(연도를 다시 치면 맞는 값). 상증법 §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」.
 * 달력에 없는 증여일(N-29)은 칸 아래에서도 알린다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { list: vi.fn() } }));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const C1 = { id: "k1", relation: "child", name: "장남", birthDate: "1980-01-01" } as unknown as Heir;
const row = (giftDate: string, giftAmount: number, giftTaxPaid: number): PriorGift => ({
  giftDate, giftAmount, giftTaxPaid, isHeir: true, doneeId: "k1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxSource: "auto",
});

let cur: PriorGift[] = [];
function Rig({ initial, death = "2026-03-01" }: { initial: PriorGift[]; death?: string }) {
  const [gifts, setGifts] = useState(initial);
  return (
    <PriorGiftInput
      gifts={gifts}
      onChange={(g) => {
        cur = g;
        setGifts(g);
      }}
      mode="inheritance"
      heirs={[C1]}
      currentDeathDate={death}
      currentGiftDate={death}
    />
  );
}
async function open(i: number) {
  fireEvent.click(screen.getByTestId(`prior-gift-table-row-${i}`));
  return screen.findByTestId("prior-gift-edit-dialog");
}
function type(dialog: HTMLElement, label: string, value: string) {
  const el = within(dialog).getAllByLabelText(label)[0];
  for (let k = 1; k <= value.length; k++) fireEvent.change(el, { target: { value: value.slice(0, k) } });
}
const taxes = () => cur.map((g) => g.giftTaxPaid);
const initial = () => [row("2017-02-10", 4e8, 60_000_000), row("2017-08-20", 1e8, 20_000_000)];

describe("증여일 월 수정 — 회차 순서가 뒤집힘", () => {
  it("🔴 앞 회차의 월을 2 → 11: 75,000,000 · 5,000,000 (종전 71,111,112)", async () => {
    render(<Rig initial={initial()} />);
    type(await open(0), "월", "11");
    expect(cur.map((g) => g.giftDate)).toEqual(["2017-11-10", "2017-08-20"]);
    expect(taxes()).toEqual([75_000_000, 5_000_000]);
  });

  it("뒤 회차의 월을 8 → 1: 75,000,000 · 5,000,000", async () => {
    render(<Rig initial={initial()} />);
    type(await open(1), "월", "1");
    expect(taxes()).toEqual([75_000_000, 5_000_000]);
  });

  it("뒤집었다 되돌리면 처음 값이다", async () => {
    render(<Rig initial={initial()} />);
    const dialog = await open(0);
    type(dialog, "월", "11");
    type(dialog, "월", "2");
    expect(taxes()).toEqual([60_000_000, 20_000_000]);
  });

  it("순서가 그대로면 값도 그대로다 (일 10 → 25)", async () => {
    render(<Rig initial={initial()} />);
    type(await open(0), "일", "25");
    expect(taxes()).toEqual([60_000_000, 20_000_000]);
  });

  it("달력에 없는 날짜는 칸 아래에 알린다 (월 0 → 2017-00-10)", async () => {
    render(<Rig initial={initial()} />);
    const dialog = await open(0);
    type(dialog, "월", "0");
    expect(within(dialog).getByTestId("gift-prior-date-after-notice").textContent).toContain("달력에 없는 날짜");
  });

  it.each(["2025-00-06", "2025-13-06", "2025-02-30"])("상속개시일이 달력에 없는 날짜(%s)여도 화면이 죽지 않는다", (death) => {
    render(<Rig initial={initial()} death={death} />);
    expect(screen.getByTestId("prior-gift-table-row-0")).toBeTruthy();
  });
});
