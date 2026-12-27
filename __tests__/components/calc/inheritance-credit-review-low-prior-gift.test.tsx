/**
 * 상속세 세액공제 리뷰(2026-12-25) low 묶음 — 사전증여 화면
 * (엔진·변환·문구 = `__tests__/calc/inheritance-credit-review-low-prior-gift.test.ts`)
 *
 *   N-56  상속 모드 과세표준 「직접 입력」 칸이 0을 지우지 않는다
 *   N-72  재산 종류가 섞인 이력 카드에 자산 종류 확인 안내
 *   N-73  같은 날 증여 이력 제외 문구가 이력 조회 창에 보인다
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import { useState } from "react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { GiftTaxBaseModeBlock } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import type { CalculationRecord } from "@/lib/storage/types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
afterEach(cleanup);
beforeEach(() => listMock.mockReset());

describe("N-56 — 과세표준 「직접 입력」 칸", () => {
  function Harness({ initial, spy }: { initial: PriorGift; spy: (g: PriorGift) => void }) {
    const [gift, setGift] = useState(initial);
    spy(gift);
    return <GiftTaxBaseModeBlock gift={gift} set={(p) => setGift((g) => ({ ...g, ...p }))} groupName="g" />;
  }
  const base = { giftDate: "2020-06-01", isHeir: true, giftAmount: EOK, giftTaxPaid: 0, priorGiftTaxBaseInputMode: "manual" } as PriorGift;
  const input = () => screen.getByLabelText("증여 과세표준") as HTMLInputElement;

  it("0을 넣으면 0으로 남고 칸에도 보인다 · 지우면 미입력 · 양수는 종전과 같다", () => {
    const spy = vi.fn();
    render(<Harness initial={base} spy={spy} />);
    const type = (value: string) => {
      fireEvent.focus(input());
      fireEvent.change(input(), { target: { value } });
      fireEvent.blur(input());
      return (spy.mock.lastCall as [PriorGift])[0].giftTaxBase;
    };
    expect(type("0")).toBe(0);
    expect(input().value).toBe("0");
    expect(type("")).toBeUndefined();
    expect(input().value).toBe("");
    expect(type("50000000")).toBe(50_000_000);
    expect(input().value).toBe("50,000,000");
  });

  it("0이 저장된 행을 다시 열면 0이 보인다 · 모드가 없는 이력 행도 같다", () => {
    render(<Harness initial={{ ...base, giftTaxBase: 0 }} spy={() => {}} />);
    expect(input().value).toBe("0");
    cleanup();
    render(<Harness initial={{ ...base, priorGiftTaxBaseInputMode: undefined, giftTaxBase: 0 }} spy={() => {}} />);
    expect(input().value).toBe("0");
  });
});

describe("이력 조회 창", () => {
  const DEATH = "2025-06-01";
  const rec = (id: string, giftDate: string, categories: string[]): CalculationRecord =>
    ({
      id, taxType: "gift", clientId: null, title: id, createdAt: "2026-01-01T00:00:00Z",
      inputData: { donor: "father", donorRelation: "lineal_ascendant_adult", giftDate, priorGifts: [], giftItems: categories.map((category) => ({ category, name: category })) },
      resultData: { grossGiftValue: EOK, exemptAmount: 0, taxBase: 0.5 * EOK, computedTax: 5_000_000, finalTax: 4_850_000 },
    }) as unknown as CalculationRecord;
  const EXCLUDE: string[] = [];
  const modal = (mode: "gift" | "inheritance") => (
    <PriorGiftHistoryModal
      open onOpenChange={() => {}} currentGiftDate={DEATH} currentDonor="father" currentClientId={null}
      excludeCalculationIds={EXCLUDE} onSelect={() => {}} mode={mode}
    />
  );
  const NOTICE = "prior-gift-candidate-mixed-property";

  it("N-73 같은 날 이력 — 제외 목록을 펼치면 직접 입력 안내가 보이고, 안내가 가리키는 버튼이 있다", async () => {
    listMock.mockResolvedValue([rec("SAME", DEATH, ["cash"])]);
    render(modal("inheritance"));
    fireEvent.click(await screen.findByText(/제외된 이력 1건/));
    expect(screen.getByText(/상속개시일과 같은 날 증여 \(2025-06-01\) — 사망 전에 한 증여이면 「직접 입력하기」로 넣으세요/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("증여일이 상속개시일 이후");
    expect(screen.getByRole("button", { name: /직접 입력하기/ })).toBeTruthy();
  });

  it("N-72 재산 종류가 섞인 이력만 확인 안내 · 증여 모드에는 없다", async () => {
    listMock.mockResolvedValue([rec("MIX", "2021-03-01", ["real_estate_land", "cash"]), rec("ONE", "2020-03-01", ["cash"])]);
    render(modal("inheritance"));
    const mix = await screen.findByTestId("prior-gift-candidate-MIX");
    expect(within(mix).getByTestId(NOTICE).textContent).toContain("「자산 종류」·「자산 명칭」은 첫 재산의 것으로 채웁니다");
    expect(within(screen.getByTestId("prior-gift-candidate-ONE")).queryByTestId(NOTICE)).toBeNull();
    cleanup();
    render(modal("gift"));
    await screen.findByTestId("prior-gift-candidate-MIX");
    expect(screen.queryByTestId(NOTICE)).toBeNull();
  });
});
