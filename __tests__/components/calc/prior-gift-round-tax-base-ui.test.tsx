/**
 * 상속 모드 사전증여 「그 회차 과세표준」 화면 (RO2612 별건 3 단계 2 — 사용자 결정 3-2·메인 판단, 2026-12-10)
 *
 * 1. 모달 상속 카드 — 「사전증여 과세표준으로 옮기는 금액(그 회차분) n원」 한 줄(항상). 값은 onSelect 행 giftTaxBase와 같다.
 *    카드의 「합산과세표준 ⑤」와 다를 수 있다(앞 회차 몫을 뺀 값). 증여 모드는 없다(§58② 분자는 합산 ⑤).
 * 2. GiftTaxBaseModeBlock — 이력 행은 priorGiftTaxBaseInputMode가 비어 있다. 종전엔 「자동 도출」로 보이는데 숨은 giftTaxBase가
 *    엔진에 갔고, ⑧·⑫ 「과세표준 > 증여재산가액」 차단 문구가 화면에 없는 값을 가리켰다. 이제 giftTaxBase가 있으면 「직접 입력」으로
 *    보여 값을 드러내고(표시 fallback — store 쓰기 없음), 「자동 도출」을 누르면 지운다. 직접 입력 hint 교체.
 *
 * Pre-Do(수정 전 eb264cfec 실측): 모달 줄 없음 · 모드 미설정 + giftTaxBase 행이 「자동 도출」 선택·입력란 없음 · hint 「증여세 신고서 과세표준 ⑤ 값.」
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";

const listMock = vi.fn();
vi.mock("@/lib/storage/calculation-repository", () => ({
  calculationRepository: { list: (...a: unknown[]) => listMock(...a) },
}));

import { PriorGiftHistoryModal } from "@/components/calc/gift/PriorGiftHistoryModal";
import { GiftTaxBaseModeBlock } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import { TAX_BASE_HINT } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import { checkedRadioValue } from "../_helpers/radio-values";
import type { CalculationRecord } from "@/lib/storage/types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
beforeEach(() => listMock.mockReset());

const EOK = 100_000_000;
const LINE = "사전증여 과세표준으로 옮기는 금액(그 회차분)";

function rec(id: string, input: Record<string, unknown>, result: Record<string, unknown>): CalculationRecord {
  return {
    id, userId: "local", taxType: "gift", title: id,
    inputData: { donor: "father", donorRelation: "lineal_ascendant_adult", priorGifts: [], ...input },
    resultData: { exemptAmount: 0, ...result }, taxLawVersion: "", linkedCalculationId: null, clientId: null,
    createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  } as unknown as CalculationRecord;
}
function renderModal(mode: "gift" | "inheritance", date: string) {
  const onSelect = vi.fn();
  render(
    <PriorGiftHistoryModal
      open onOpenChange={() => {}} currentGiftDate={date} currentDonor="father" currentClientId={null}
      excludeCalculationIds={[]} onSelect={onSelect} mode={mode}
    />,
  );
  return onSelect;
}
const card = async (id: string) => (await screen.findByTestId(`prior-gift-candidate-${id}`)) as HTMLElement;
const line = (c: HTMLElement) => within(c).queryByTestId("prior-gift-candidate-round-tax-base");

// 부 2020 2억 — 그 이력 입력에 부 2016 1억(⑤ 5천만) 합산 → 합산 ⑤ 2.5억, 그 회차분 2억(= 2.5억 − 5천만)
const fatherRow = { giftDate: "2016-06-01", isHeir: true, donor: "father", giftAmount: 1 * EOK, giftTaxBase: 0.5 * EOK, computedTax: 5_000_000, giftTaxPaid: 5_000_000 };
const hF2 = rec(
  "hF2",
  { giftDate: "2020-06-01", priorGifts: [fatherRow] },
  { grossGiftValue: 2 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 33_950_000, creditDetail: { giftTaxCredit: 5_000_000 } },
);
const hG = rec("hG", { giftDate: "2020-06-01" }, { grossGiftValue: 3 * EOK, taxBase: 2.5 * EOK, computedTax: 40_000_000, finalTax: 38_800_000 });
const hB = rec(
  "hB",
  { giftDate: "2018-06-01", specialTreatment: "family_business" },
  {
    grossGiftValue: 2 * EOK, taxBase: 1.5 * EOK, computedTax: 20_000_000, finalTax: 269_000_000,
    specialTreatmentEligible: true, specialStreamEligibleValue: 30 * EOK, specialStreamTax: 250_000_000, ordinaryStreamTax: 19_000_000,
  },
);
const hA = rec(
  "hA",
  { giftDate: "2018-06-01", specialTreatment: "startup" },
  {
    grossGiftValue: 0, taxBase: 0, computedTax: 0, finalTax: 50_000_000,
    specialTreatmentEligible: true, specialStreamEligibleValue: 10 * EOK, specialStreamTax: 50_000_000, ordinaryStreamTax: 0,
  },
);

describe("[RTB-UI-M] 모달 상속 카드 — 「사전증여 과세표준으로 옮기는 금액(그 회차분)」", () => {
  it("2회차 이력: 카드 합산 ⑤ 250,000,000 · 줄 200,000,000 = 고른 행 giftTaxBase · 증여 모드엔 줄 없음", async () => {
    listMock.mockResolvedValue([hF2]);
    const onSelect = renderModal("inheritance", "2026-06-01");
    const c = await card("hF2");
    expect(c.textContent).toContain("250,000,000");
    expect(line(c)!.textContent).toBe(`${LINE} 200,000,000원`);
    fireEvent.click(within(c).getByText("📋 이 회차 선택"));
    expect((onSelect.mock.calls[0][0] as PriorGift[]).map((g) => g.giftTaxBase)).toEqual([200_000_000]);
    cleanup();
    renderModal("gift", "2022-06-01");
    expect(line(await card("hF2"))).toBeNull();
  });

  it("단건 이력: 합산 ⑤와 같아도 줄을 보인다(항상) · 혼합 특례 이력은 「일반 행 」 · 특례만 있는 이력은 줄 없음", async () => {
    listMock.mockResolvedValue([hG, hB, hA]);
    renderModal("inheritance", "2026-06-01");
    expect(line(await card("hG"))!.textContent).toBe(`${LINE} 250,000,000원`);
    expect(line(await card("hB"))!.textContent).toBe(`일반 행 ${LINE} 150,000,000원`);
    expect(line(await card("hA"))).toBeNull();
  });
});

describe("[RTB-UI-B] GiftTaxBaseModeBlock — 이력 행(모드 미설정 + giftTaxBase)", () => {
  const base = { giftDate: "2020-06-01", isHeir: true, giftAmount: 3 * EOK, giftTaxPaid: 0, doneeId: "a" } as PriorGift;
  const mount = (gift: PriorGift) => {
    const set = vi.fn();
    render(<GiftTaxBaseModeBlock gift={gift} set={set} groupName="g" />);
    return set;
  };
  const checked = () => checkedRadioValue(document.body, "g");

  it("giftTaxBase 있음 → 「직접 입력」 선택·값 노출 · 새 hint · 「자동 도출」을 누르면 giftTaxBase를 지운다", () => {
    const set = mount({ ...base, giftTaxBase: 450_000_000 });
    expect(checked()).toBe("manual");
    expect((screen.getByLabelText("증여 과세표준") as HTMLInputElement).value).toBe("450,000,000");
    expect(document.body.textContent).toContain(TAX_BASE_HINT);
    expect(document.body.textContent).not.toContain("증여세 신고서 과세표준 ⑤ 값");
    fireEvent.click(screen.getByText("자동 도출 (§53 관계공제)"));
    expect(set).toHaveBeenCalledWith({ priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined });
  });

  it("값을 고치면 모드를 「직접 입력」으로 확정한다(비워도 칸이 사라지지 않게)", () => {
    const set = mount({ ...base, giftTaxBase: 450_000_000 });
    fireEvent.change(screen.getByLabelText("증여 과세표준"), { target: { value: "" } });
    expect(set).toHaveBeenLastCalledWith({ priorGiftTaxBaseInputMode: "manual", giftTaxBase: undefined });
  });

  it("giftTaxBase 없음 → 「자동 도출」(종전) · 명시 auto/manual 플래그는 그대로 따른다", () => {
    mount(base);
    expect(checked()).toBe("auto");
    expect(screen.queryByLabelText("증여 과세표준")).toBeNull();
    cleanup();
    mount({ ...base, priorGiftTaxBaseInputMode: "manual" });
    expect(checked()).toBe("manual");
  });
});
