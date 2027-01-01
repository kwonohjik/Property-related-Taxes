/**
 * 상속세 사전증여 — 「기납부 증여세」 칸을 지우면 자동값으로 돌아온다(빈칸 = 자동, PR #4987 결정).
 * 종전에는 지운 행이 auto 표지 + 0원으로 남아 증여세액공제 0으로 계산됐다(다른 행을 고쳐야 다시 채워짐).
 *
 * 손계산(성년 자녀): 5억 → 과세표준 4.5억 → 80,000,000. 뒤 2023년 1억 → 합산 5.5억 → 105,000,000 − 80,000,000 = 25,000,000.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";
import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { priorGiftTaxSourceBeforeDoneeClear } from "@/lib/calc/prior-gift-auto-tax";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const CHILD = { id: "h1", relation: "child", name: "자녀", birthDate: "1990-01-01" } as unknown as Heir;
const row = (giftDate: string, giftAmount: number, giftTaxPaid: number, extra: Partial<PriorGift> = {}) =>
  ({
    giftDate, giftAmount, giftTaxPaid, doneeId: "h1", beneficiaryType: "heir", isHeir: true,
    doneeRelation: "lineal_descendant", priorGiftTaxSource: "auto", ...extra,
  }) as PriorGift;
const paid = (gifts: PriorGift[]) => normalizeInheritancePriorGifts(gifts, [CHILD]).map((g) => g.giftTaxPaid);

describe("계산·결과에 쓰는 정제본", () => {
  it("지운 칸(auto · 0)은 자동값", () => expect(paid([row("2021-01-01", 500_000_000, 0)])).toEqual([80_000_000]));

  it("직접 넣은 0원은 그대로", () =>
    expect(paid([row("2021-01-01", 500_000_000, 0, { priorGiftTaxSource: "manual" })])).toEqual([0]));

  it("표지 없는 0원(이력·옛 저장분)은 그대로", () =>
    expect(paid([row("2021-01-01", 500_000_000, 0, { priorGiftTaxSource: undefined })])).toEqual([0]));

  it("앞 회차를 지운 채 계산된 뒤 회차 자동값도 함께 맞춘다", () =>
    expect(paid([row("2021-01-01", 500_000_000, 0), row("2023-01-01", 100_000_000, 105_000_000)])).toEqual([80_000_000, 25_000_000]));

  it("합산 대상이 아닌 행(수증자 미선택·이름 없음)도 단건 자동값", () =>
    expect(paid([row("2021-01-01", 500_000_000, 0, { doneeId: undefined, isHeir: false, beneficiaryType: "legatee" })])).toEqual([80_000_000]));

  it("직접 입력이 필요한 특례 행은 0 그대로(⑧이 입력을 요구한다)", () =>
    expect(paid([row("2021-01-01", 3_000_000_000, 0, { doneeId: undefined, specialTreatmentType: "startup" })])).toEqual([0]));
});

describe("지운 칸이 아니면 저장값을 바꾸지 않는다", () => {
  /** 공제 이하라 원래 0원인 자동 행(다른 수증자) */
  const zero = row("2022-01-01", 30_000_000, 0, { doneeId: "h2" });

  it("표지 없는 0원 행", () =>
    expect(paid([row("2021-01-01", 500_000_000, 0, { priorGiftTaxSource: undefined }), zero])).toEqual([0, 0]));

  it("다른 행의 저장된 자동값", () =>
    expect(paid([row("2021-01-01", 500_000_000, 80_000_000), row("2023-01-01", 100_000_000, 10_000_000), zero])).toEqual([
      80_000_000, 10_000_000, 0,
    ]));

  it("지운 칸이 있어도 다른 수증자의 값은 그대로", () =>
    expect(paid([row("2021-01-01", 500_000_000, 0), row("2023-01-01", 500_000_000, 7, { doneeId: "h2" })])).toEqual([80_000_000, 7]));

  it("수증자를 비울 때 표지 없는 0원에는 자동 표지를 붙이지 않는다", () =>
    expect(priorGiftTaxSourceBeforeDoneeClear([row("2021-01-01", 500_000_000, 0, { priorGiftTaxSource: undefined })], 0, [CHILD])).toEqual({}));
});

function Harness({ initial, onChange }: { initial: PriorGift[]; onChange: (g: PriorGift[]) => void }) {
  const [gifts, setGifts] = useState<PriorGift[]>(initial);
  return (
    <PriorGiftInput
      gifts={gifts}
      onChange={(g) => { onChange(g); setGifts(g); }}
      mode="inheritance"
      heirs={[CHILD]}
      currentDeathDate="2025-03-01"
    />
  );
}

describe("입력 칸", () => {
  async function open(initial: PriorGift[], index = 0) {
    let latest = initial;
    render(<Harness initial={initial} onChange={(g) => { latest = g; }} />);
    fireEvent.click(screen.getByTestId(`prior-gift-table-row-${index}`));
    const dialog = await screen.findByTestId("prior-gift-edit-dialog");
    // 특례 행은 세액 칸이 둘이다(특례 카드 · 아래 공용 칸) — 첫 칸을 조작한다
    const fields = within(dialog).getAllByLabelText(/^(기납부 증여세|⑩a)/) as HTMLInputElement[];
    return { field: fields[0], fields, latest: () => latest };
  }

  it("지우고 칸을 벗어나면 자동값이 다시 채워지고, 뒤 회차도 맞는다", async () => {
    const { field, latest } = await open([row("2021-01-01", 500_000_000, 80_000_000), row("2023-01-01", 100_000_000, 25_000_000)]);
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "" } });
    expect(field.value).toBe("");
    fireEvent.blur(field);
    expect(field.value).toBe("80,000,000");
    expect(latest().map((g) => g.giftTaxPaid)).toEqual([80_000_000, 25_000_000]);
  });

  it("지운 채 저장돼 있던 행은 열었을 때 칸과 합산 요약에 자동값이 보인다", async () => {
    const { field, latest } = await open([row("2021-01-01", 500_000_000, 0)]);
    expect(field.value).toBe("80,000,000");
    expect(screen.getAllByText("80,000,000").length).toBeGreaterThan(0);
    expect(latest()[0].giftTaxPaid).toBe(0); // 열기만 해서는 저장값을 바꾸지 않는다
  });

  it("직접 넣은 0원은 벗어나도 0", async () => {
    const { field, latest } = await open([row("2021-01-01", 500_000_000, 80_000_000)]);
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "0" } });
    fireEvent.blur(field);
    expect(field.value).toBe("0");
    expect(latest()[0]).toMatchObject({ giftTaxPaid: 0, priorGiftTaxSource: "manual" });
  });

  it("창업자금 특례 행도 지우면 특례 자동값으로 돌아온다", async () => {
    const special = row("2021-01-01", 3_000_000_000, 250_000_000, { specialTreatmentType: "startup" });
    const { field, fields, latest } = await open([special]);
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
    // 30억 − 5억 = 25억 × 10% = 250,000,000
    expect(latest()[0].giftTaxPaid).toBe(250_000_000);
    expect(fields.map((f) => f.value)).toEqual(fields.map(() => "250,000,000"));
  });

  it("영리법인 ⑩a도 벗어나면 자동값이 보인다", async () => {
    const corp = row("2021-01-01", 500_000_000, 0, { beneficiaryType: "corporate", isHeir: false, corporateGiftComputedTax: 90_000_000 });
    const { field } = await open([corp]);
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "" } });
    expect(field.value).toBe("");
    fireEvent.blur(field);
    // 5억(공제 없음) → 1억 10% + 4억 20% = 90,000,000
    expect(field.value).toBe("90,000,000");
  });
});
