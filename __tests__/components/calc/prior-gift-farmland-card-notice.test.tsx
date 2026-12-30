/**
 * 사전증여 이력 불러오기 카드 — 조특법 §71 감면 농지 회차 안내 (2026-12-30)
 *
 * 카드의 「⑤·⑦을 감면분 뺀 값으로 고치세요」를 따라도 계산되지 않는 조합(혼인·출산 공제 회차, 사망 증여자·지난 감면 농지가
 * 합산된 회차)은 카드에서 먼저 알린다. ⑧·⑫ 차단 문구와 같은 조합이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { withGiftSimultaneousResults } from "@/lib/calc/gift-simultaneous-total";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
beforeEach(() => listMock.mockReset());

const EOK = 100_000_000;
const farm = { id: "farm", category: "real_estate_land", name: "농지", marketValue: 10 * EOK, isFarmlandGiftReduction: true } as unknown as EstateItem;

function rec(id: string, extra: Partial<FormState>): CalculationRecord {
  const form = {
    ...INITIAL_FORM, giftDate: "2024-05-10", donor: "father", donorRelation: "lineal_ascendant_adult", giftItems: [farm], ...extra,
  } as FormState;
  const result = calcGiftTax(buildGiftTaxInput(form));
  return {
    id, userId: "local", taxType: "gift", title: id,
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(withGiftSimultaneousResults(result, undefined, undefined))),
    taxLawVersion: "", linkedCalculationId: null, clientId: null,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as CalculationRecord;
}

async function farmlandNotice(record: CalculationRecord): Promise<string> {
  listMock.mockResolvedValue([record]);
  render(
    <PriorGiftHistoryModal
      open onOpenChange={() => {}} currentGiftDate="2025-05-10" currentDonor="father" currentClientId={null}
      excludeCalculationIds={[]} onSelect={() => {}} mode="gift"
    />,
  );
  return (await screen.findByTestId("prior-gift-candidate-farmland")).textContent ?? "";
}

describe("감면 농지 회차 카드 안내", () => {
  it("일부 감면 — ⑤·⑦을 고치라고 안내한다", async () => {
    const text = await farmlandNotice(rec("P", {}));
    expect(text).toContain("⑤·⑦을 감면분 뺀 값으로 고치세요");
    expect(text).not.toContain("계산을 지원하지 않습니다");
  });

  it("일부 감면 + 혼인 공제 — 고치라고 하지 않고 지원하지 않는다고 알린다", async () => {
    const text = await farmlandNotice(rec("W", { marriageExemption: "100000000" }));
    expect(text).toContain("혼인·출산 공제 때문에 계산을 지원하지 않습니다(확인 필요)");
    expect(text).not.toContain("고치세요");
  });

  it("앞 증여를 합산한 일부 감면 회차 — 사망·지난 감면 농지 조합은 지원하지 않는다고 덧붙인다", async () => {
    const prior = {
      giftDate: "2023-01-10", donor: "father" as const, isHeir: true, giftAmount: 1 * EOK, giftTaxBase: 50_000_000, computedTax: 5_000_000,
      giftTaxPaid: 0, roundMarriageBirthDeduction: 0,
    };
    const text = await farmlandNotice(rec("I", { priorGifts: [prior], priorUsedDeduction: "0" }));
    expect(text).toContain("⑤·⑦을 감면분 뺀 값으로 고치세요");
    expect(text).toContain("이번 증여일 전에 사망했거나");
  });
});
