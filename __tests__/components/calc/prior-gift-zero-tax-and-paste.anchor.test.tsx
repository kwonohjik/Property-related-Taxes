/**
 * 상속 모드 사전증여 세액 칸 — 직접 넣은 0원 · 증여재산가액을 한 번에 바꾼 때의 과세표준 (2026-12-29)
 *
 * [Z] §54 재해손실공제로 증여세가 0원인 회차: 세액 칸에 0을 넣으면 「직접 넣은 값」(manual)이다. 종전에는 0을 자동값(auto)으로
 *     표시해, 다른 사전증여 행을 고치면 §54를 모르는 자동값으로 돌아갔다. 빈칸(지움)은 자동 복귀(칸을 벗어나거나 닫을 때).
 *     §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」 — 그 회차 값이 0이면 0이다.
 * [P] 붙여넣기처럼 가액이 한 번에 바뀌어도, 한 글자씩 칠 때와 같은 세액이어야 한다. 종전에는 고치기 전 과세표준(이력 행)이
 *     이번 계산의 §53 공제 상한으로 섞였다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

vi.mock("@/lib/storage/calculation-repository", () => ({ calculationRepository: { list: vi.fn(async () => []) } }));

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const EOK = 100_000_000;
const MAN = 10_000;
const DEATH = "2026-06-01";

const CHILD = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01", residentNumber: "9001011000000" } as unknown as Heir;
const SPOUSE = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1960-01-01", residentNumber: "6001012000000" } as unknown as Heir;
const HEIRS = [SPOUSE, CHILD];

function Harness({ initial, onChange }: { initial: PriorGift[]; onChange: (g: PriorGift[]) => void }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return (
    <PriorGiftInput gifts={gifts} onChange={(g) => { onChange(g); setGifts(g); }} mode="inheritance" heirs={HEIRS} currentDeathDate={DEATH} />
  );
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as PriorGift[];
async function open(i = 0): Promise<HTMLElement> {
  fireEvent.click(screen.getByTestId(`prior-gift-table-row-${i}`));
  return (await screen.findByTestId("prior-gift-edit-dialog")) as HTMLElement;
}
async function close(dialog: HTMLElement) {
  fireEvent.keyDown(dialog, { key: "Escape" });
  await new Promise((r) => setTimeout(r, 30));
  expect(screen.queryByTestId("prior-gift-edit-dialog")).toBeNull();
}
const amountField = (d: HTMLElement) => within(d).getByLabelText(/증여재산가액/) as HTMLInputElement;
const taxField = (d: HTMLElement) => within(d).getByLabelText(/^기납부 증여세 \(자동/) as HTMLInputElement;
const autoNote = (d: HTMLElement) => /🧮 자동계산/.test(d.textContent ?? "");
/** 붙여넣기 — 한 번의 change */
const paste = (el: HTMLInputElement, v: number) => fireEvent.change(el, { target: { value: v.toLocaleString("ko-KR") } });
/** 타이핑 — 앞자리부터 한 글자씩 */
const type = (el: HTMLInputElement, v: number) => {
  const s = String(v);
  for (let i = 1; i <= s.length; i++) fireEvent.change(el, { target: { value: s.slice(0, i) } });
};

const iRow = (p: Partial<PriorGift>) =>
  ({ giftDate: "2020-06-01", isHeir: true, doneeId: "h1", beneficiaryType: "heir", doneeRelation: "lineal_descendant", priorGiftTaxBaseInputMode: "auto", ...p }) as PriorGift;

/** §54 재해손실 회차 — 2억 증여, 과세표준 직접 입력 0 */
const lossRow = iRow({ giftAmount: 2 * EOK, giftTaxBase: 0, priorGiftTaxBaseInputMode: "manual", giftTaxPaid: 20_000_000, priorGiftTaxSource: "auto" });
const laterRow = iRow({ giftDate: "2022-06-01", giftAmount: 1 * EOK, giftTaxPaid: 10_000_000, priorGiftTaxSource: "auto" });

describe("[Z] 직접 넣은 0원은 자동값으로 덮지 않는다", () => {
  it("0 입력 → manual · 칸에 0이 보이고 자동계산 안내 없음 · 다른 행 가액을 고쳐도 0 유지", async () => {
    const on = vi.fn();
    render(<Harness initial={[lossRow, laterRow]} onChange={on} />);
    let d = await open(0);
    fireEvent.focus(taxField(d));
    fireEvent.change(taxField(d), { target: { value: "0" } });
    fireEvent.blur(taxField(d));
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "manual" });
    expect(taxField(d).value).toBe("0");
    expect(autoNote(d)).toBe(false);
    await close(d);
    d = await open(1);
    paste(amountField(d), 1.5 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "manual" });
  });

  it("다시 열어도 0 표시 · 가액·증여일을 고쳐도 0 유지", async () => {
    const on = vi.fn();
    render(<Harness initial={[{ ...lossRow, giftTaxPaid: 0, priorGiftTaxSource: "manual" }]} onChange={on} />);
    const d = await open(0);
    expect(taxField(d).value).toBe("0");
    paste(amountField(d), 3 * EOK);
    expect(last(on)[0].giftTaxPaid).toBe(0);
    fireEvent.change(within(d).getByLabelText("연도"), { target: { value: "2019" } });
    expect(last(on)[0]).toMatchObject({ giftDate: "2019-06-01", giftTaxPaid: 0, priorGiftTaxSource: "manual" });
  });

  it("빈칸(지움)은 auto — 닫으면 자동값이 채워지고, 가액을 고치면 따라간다", async () => {
    const on = vi.fn();
    render(<Harness initial={[iRow({ giftAmount: 2 * EOK, giftTaxPaid: 35_000_000, priorGiftTaxSource: "manual" })]} onChange={on} />);
    let d = await open(0);
    fireEvent.change(taxField(d), { target: { value: "" } });
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "auto" });
    await close(d);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 20_000_000, priorGiftTaxSource: "auto" });
    d = await open(0);
    expect(taxField(d).value).toBe("20,000,000");
    paste(amountField(d), 2.1 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 22_000_000, priorGiftTaxSource: "auto" });
  });

  it("특례(창업자금) 행에 0 → manual · 칸에 0 · 다시 열어 20억으로 고쳐도 0", async () => {
    const on = vi.fn();
    const base = iRow({ giftAmount: 6 * EOK, specialTreatmentType: "startup" });
    render(<Harness initial={[{ ...base, giftTaxPaid: autoComputePriorGiftTaxInList([base], 0), priorGiftTaxSource: "auto" }]} onChange={on} />);
    let d = await open(0);
    const special = () => within(d).getByLabelText(/§30의5⑩ — 자동/) as HTMLInputElement;
    fireEvent.focus(special());
    fireEvent.change(special(), { target: { value: "0" } });
    fireEvent.blur(special());
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "manual" });
    expect(special().value).toBe("0");
    await close(d);
    d = await open(0);
    paste(amountField(d), 20 * EOK);
    expect(last(on)[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "manual" });
  });
});

describe("[Z-corp] 영리법인 ⑩a에 넣은 0은 종전대로 auto(0원 복원)", () => {
  it("0 → 표지 auto", async () => {
    const corp = { id: "corp-1", relation: "corporate", name: "법인", isForProfit: true } as unknown as Heir;
    const row = { giftDate: "2020-06-01", isHeir: false, doneeId: "corp-1", beneficiaryType: "corporate", giftAmount: 3 * EOK, giftTaxPaid: 0, corporateGiftComputedTax: 33_000_000, priorGiftTaxSource: "manual" } as PriorGift;
    const on = vi.fn();
    render(<PriorGiftInput gifts={[row]} onChange={on} mode="inheritance" heirs={[...HEIRS, corp]} currentDeathDate={DEATH} />);
    const d = await open(0);
    fireEvent.change(within(d).getByLabelText(/⑩a 상속인외 증여세 산출세액/), { target: { value: "0" } });
    expect(last(on)[0]).toMatchObject({ corporateGiftComputedTax: 0, priorGiftTaxSource: "auto" });
  });
});

describe("[N] 앞 증여의 §54 손실분은 합산에서 다시 빼지 않는다는 안내 (확인 필요 — 계산은 그대로)", () => {
  it.each([
    [undefined, true],
    ["startup", false],
  ] as const)("특례 %s → 안내 %s", async (specialTreatmentType, shown) => {
    render(<Harness initial={[iRow({ giftAmount: 6 * EOK, giftTaxPaid: 0, specialTreatmentType })]} onChange={vi.fn()} />);
    const note = within(await open(0)).getByTestId("prior-gift-tax-manual-note");
    expect(/재해손실공제\(상증법 §54\)가 있었으면/.test(note.textContent ?? "")).toBe(shown);
  });
});

/** 앞 회차 2016 2,000만원(§53 한도 2,000만원 사용) + 이력에서 불러온 모양의 2020 3억(과세표준 2.5억, 모드 없음) */
const prior2016 = iRow({ giftDate: "2016-06-01", giftAmount: 2000 * MAN, giftTaxPaid: 0, priorGiftTaxSource: "auto" });
const historyLike = iRow({ giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, priorGiftTaxBaseInputMode: undefined, giftTaxPaid: 44_000_000 });

describe("[P] 가액을 한 번에 바꿔도 한 글자씩 칠 때와 같다", () => {
  async function run(input: (el: HTMLInputElement, v: number) => void, amount: number) {
    const on = vi.fn();
    render(<Harness initial={[prior2016, historyLike]} onChange={on} />);
    const d = await open(1);
    input(amountField(d), amount);
    const row = last(on)[1];
    cleanup();
    return row;
  }

  it.each([2.6 * EOK, 2 * EOK])("이력 모양 행 3억 → %d: 붙여넣기 = 타이핑 = 과세표준을 비운 목록의 자동값", async (amount) => {
    const typed = await run(type, amount);
    const pasted = await run(paste, amount);
    console.log("[P]", amount, { typed: typed.giftTaxPaid, pasted: pasted.giftTaxPaid });
    const expected = autoComputePriorGiftTaxInList(
      [prior2016, { ...historyLike, giftAmount: amount, giftTaxBase: undefined, priorGiftTaxBaseInputMode: "auto" }],
      1,
    );
    expect(typed.giftTaxPaid).toBe(expected);
    expect(pasted.giftTaxPaid).toBe(expected);
    expect(pasted.giftTaxBase).toBeUndefined();
  });

  it("같은 금액을 콤마째 붙여넣으면 수정이 아니다 — 이력 행의 세액·과세표준·링크가 그대로", async () => {
    const on = vi.fn();
    render(<Harness initial={[prior2016, { ...historyLike, giftTaxPaid: 38_000_000, sourceCalculationId: "calc-1" }]} onChange={on} />);
    const d = await open(1);
    fireEvent.focus(amountField(d));
    fireEvent.change(amountField(d), { target: { value: "300,000,000" } });
    expect(on).not.toHaveBeenCalled();
  });

  it("수동 행 — 관계를 바꾸면 비운 과세표준을 기준으로 다시 계산한다", async () => {
    const manual = (p: Partial<PriorGift>) => iRow({ doneeId: undefined, isHeir: false, beneficiaryType: "legatee", manualDoneeName: "김", ...p });
    const a = manual({ giftDate: "2016-06-01", giftAmount: 2000 * MAN, giftTaxPaid: 0, priorGiftTaxSource: "auto" });
    const b = manual({ giftAmount: 3 * EOK, giftTaxBase: 2.5 * EOK, priorGiftTaxBaseInputMode: undefined, giftTaxPaid: 44_000_000 });
    const on = vi.fn();
    render(<Harness initial={[a, b]} onChange={on} />);
    const d = await open(1);
    const select = within(d).getByDisplayValue(/직계비속/) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "spouse" } });
    const expected = autoComputePriorGiftTaxInList(
      [a, { ...b, doneeRelation: "spouse", giftTaxBase: undefined, priorGiftTaxBaseInputMode: "auto" }],
      1,
    );
    expect(last(on)[1]).toMatchObject({ doneeRelation: "spouse", giftTaxPaid: expected, giftTaxBase: undefined });
  });
});
