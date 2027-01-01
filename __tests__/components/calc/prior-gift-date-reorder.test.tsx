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
import { PRIOR_GIFT_DATE_REQUIRED_MESSAGE, priorGiftDateIssue } from "@/lib/calc/prior-gift-date-rule";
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

describe("이력 행의 증여일 수정 — 세액·과세표준을 다시 계산한다 (N-40, 사용자 결정 2026-12-28)", () => {
  const typed = () => row("2021-08-20", 1e8, 5_000_000);
  // 신고 세액 4천만(자동값 6천만과 다름) — 어떤 방법으로 고쳐도 자동값이 되는지 보려는 시료
  const hist = (tax = 40_000_000): PriorGift => ({
    ...row("2021-02-05", 4e8, tax), priorGiftTaxSource: undefined, giftTaxBase: 3.5e8, sourceCalculationId: "h1",
  });
  const view = () => cur.map((g) => [g.giftDate, g.giftTaxPaid, g.giftTaxBase, g.priorGiftTaxBaseInputMode, g.priorGiftTaxSource]);
  const run = async (edit: (d: HTMLElement) => void, initialRows = [typed(), hist()]) => {
    render(<Rig initial={initialRows} death="2024-03-01" />);
    edit(await open(1));
    return view()[1];
  };

  it.each([
    ["월 2 → 11", "월", "11", "2021-11-05"],
    ["연도 2022를 한 글자씩", "연도", "2022", "2022-02-05"],
  ])("🔴 %s → 합산 75,000,000 · 과세표준 자동 · auto", async (_n, label, value, date) => {
    expect(await run((d) => type(d, label, value))).toEqual([date, 75_000_000, undefined, "auto", "auto"]);
    expect(cur[1].sourceCalculationId).toBeUndefined();
    expect(cur[0].giftTaxPaid).toBe(5_000_000);
  });

  it("순서가 그대로여도 자동값이다 (일 5 → 25) — 증여가액을 고칠 때와 같다", async () => {
    expect(await run((d) => type(d, "일", "25"))).toEqual(["2021-02-25", 60_000_000, undefined, "auto", "auto"]);
  });

  it("이름 등을 고쳐 링크가 먼저 지워진 이력 행도 같다", async () => {
    const unlinked = { ...hist(), sourceCalculationId: undefined };
    expect(await run((d) => type(d, "월", "11"), [typed(), unlinked])).toEqual(["2021-11-05", 75_000_000, undefined, "auto", "auto"]);
  });

  it("🔴 날짜를 한 번에 친 값(월 9)과 두 번에 친 값(09)이 같다 — 옛 과세표준(공제 0)을 공제 상한으로 쓰지 않는다", async () => {
    const noDeduction = { ...hist(), giftTaxBase: 4e8 };
    const once = await run((d) => fireEvent.change(within(d).getByLabelText("월"), { target: { value: "9" } }), [typed(), noDeduction]);
    cleanup();
    const twice = await run((d) => type(d, "월", "09"), [typed(), noDeduction]);
    expect(once).toEqual(twice);
    expect(once[1]).toBe(75_000_000);
  });

  it("과세표준 「자동 도출」을 먼저 눌러 이력 표시가 지워져도 다시 계산한다", async () => {
    expect(
      await run((d) => {
        fireEvent.click(within(d).getByLabelText(/자동 도출/));
        type(d, "월", "11");
      }),
    ).toEqual(["2021-11-05", 75_000_000, undefined, "auto", "auto"]);
  });

  it("창업자금 특례 이력 행(과세표준 없음)은 자산 명칭을 먼저 고쳐도 다시 계산한다", async () => {
    const special: PriorGift = { ...row("2021-02-05", 1e9, 30_000_000), priorGiftTaxSource: undefined, specialTreatmentType: "startup", sourceCalculationId: "h2" };
    const got = await run(
      (d) => {
        const name = [...d.querySelectorAll("input")].find((el) => /명칭/.test(el.getAttribute("aria-label") ?? el.closest("div")?.textContent ?? ""))!;
        fireEvent.change(name, { target: { value: "현금" } });
        type(d, "월", "11");
      },
      [typed(), special],
    );
    expect(got.slice(0, 2)).toEqual(["2021-11-05", 50_000_000]);
    expect(got[4]).toBe("auto");
  });

  it("직접 고친 세액은 지키고 과세표준만 맞춘다", async () => {
    const manual: PriorGift = { ...hist(55_000_000), priorGiftTaxSource: "manual", sourceCalculationId: undefined };
    expect(await run((d) => type(d, "월", "11"), [typed(), manual])).toEqual(["2021-11-05", 55_000_000, undefined, "auto", "manual"]);
  });
});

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

  it("저장된 달력에 없는 날짜는 칸 아래에 알린다 (2017-00-10)", async () => {
    const [first, ...rest] = initial();
    render(<Rig initial={[{ ...first, giftDate: "2017-00-10" }, ...rest]} />);
    const dialog = await open(0);
    expect(within(dialog).getByTestId("gift-prior-date-after-notice").textContent).toContain("달력에 없는 날짜");
  });

  it("월에 0만 치면 증여일이 비고 ⑧이 입력을 요구한다 (ST-22)", async () => {
    render(<Rig initial={initial()} />);
    type(await open(0), "월", "0");
    expect(priorGiftDateIssue(cur[0].giftDate, "2026-03-01", "inheritance")).toBe(PRIOR_GIFT_DATE_REQUIRED_MESSAGE);
  });

  it.each(["2025-00-06", "2025-13-06", "2025-02-30"])("상속개시일이 달력에 없는 날짜(%s)여도 화면이 죽지 않는다", (death) => {
    render(<Rig initial={initial()} death={death} />);
    expect(screen.getByTestId("prior-gift-table-row-0")).toBeTruthy();
  });
});
