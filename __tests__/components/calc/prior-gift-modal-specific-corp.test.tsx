/**
 * 사전증여 이력 카드 — 특정법인 증여의제(상증법 §45의5) 이력의 안내 (사용자 결정 2026-12-26)
 *   · 산출세액 ⑦ = 한도 적용 전 금액(증여: §58 · 상속: §28 확인 필요)
 *   · 상속 모드: 나머지 이익은 영리법인 사전증여로 직접 입력(재산세제과-490)
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const ITEM = {
  id: "x", category: "other", name: "특정법인 거래이익", marketValue: 1_449_000_000,
  deemedGiftTaxCap: { limitAmount: 189_000_000, basis: { deemedGiftValue: 1_449_000_000, giftDeduction: 50_000_000 }, directGift: { value: 1_800_000_000, corpTaxShare: 351_000_000 } },
};
const record = vi.hoisted(() => ({ current: [] as unknown[] }));
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: vi.fn(async () => record.current) },
}));

import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

function open(mode: "gift" | "inheritance", item: object = ITEM, hasCorporateHeir = true) {
  const input = {
    giftDate: "2026-03-02", donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [item], priorGiftsWithin10Years: [],
    isGenerationSkip: false, isMinorDonee: false, deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: true },
  } as unknown as GiftTaxInput;
  record.current = [{
    id: "h1", userId: "u", taxType: "gift", title: "이력", clientId: null, taxLawVersion: "2026-03-02", linkedCalculationId: null,
    inputData: { ...input, priorGifts: [] }, resultData: { success: true, result: calcGiftTax(input) },
    createdAt: "2026-03-02T00:00:00.000Z", updatedAt: "2026-03-02T00:00:00.000Z",
  }];
  render(
    <PriorGiftHistoryModal open onOpenChange={vi.fn()} currentGiftDate="2026-12-01" currentDonor="father" currentClientId={null}
      excludeCalculationIds={[]} onSelect={vi.fn()} onManualAdd={vi.fn()} mode={mode} enableCorporateOption={mode === "inheritance" && hasCorporateHeir} />,
  );
  return screen.findByTestId("prior-gift-candidate-h1");
}

describe("특정법인 증여의제 이력 카드", () => {
  it("상속 모드 — 한도 전 산출세액을 옮긴다고 적고 확인 필요와 나머지 이익 입력을 알린다", async () => {
    const card = await open("inheritance");
    expect(screen.getByTestId("prior-gift-candidate-round-tax").textContent).toContain("399,600,000");
    expect(screen.getByTestId("prior-gift-candidate-before-corp-limit").textContent).toMatch(/증여세액공제\(§28\).*확인 필요/);
    expect(screen.getByTestId("prior-gift-candidate-corp-remainder").textContent).toMatch(/재산세제과-490.*1단계에서 그 법인을 추가한 뒤 「직접 입력하기」.*「영리법인」 버튼은/);
    expect(card.textContent).not.toContain("기납부세액공제에 쓰는");
  });

  it("「영리법인」 버튼이 없는 화면에서는 그 버튼을 말하지 않는다", async () => {
    await open("inheritance", ITEM, false);
    expect(screen.queryByText(/🏢 영리법인/)).toBeNull();
    expect(screen.getByTestId("prior-gift-candidate-corp-remainder").textContent).not.toContain("「영리법인」 버튼");
  });

  it("증여 모드 — 기납부세액공제 안내만 보이고 상속세 안내는 없다", async () => {
    await open("gift");
    expect(screen.getByTestId("prior-gift-candidate-before-corp-limit").textContent).toContain("기납부세액공제에 쓰는 산출세액");
    expect(screen.queryByTestId("prior-gift-candidate-corp-remainder")).toBeNull();
  });

  it("특정법인 이력이 아니면 두 안내 모두 없다", async () => {
    await open("inheritance", { id: "c", category: "cash", name: "현금", marketValue: 1_449_000_000 });
    expect(screen.queryByTestId("prior-gift-candidate-before-corp-limit")).toBeNull();
    expect(screen.queryByTestId("prior-gift-candidate-corp-remainder")).toBeNull();
  });
});
