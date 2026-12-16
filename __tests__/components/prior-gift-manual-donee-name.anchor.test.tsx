/**
 * 수증자 미선택 행 「수증자 이름」 칸 — 화면 ⑤ (사용자 결정 2026-12-16)
 *
 * - 수동 경로 블록(GiftRowManualDoneeBlock) 맨 위에 이름 칸. 수동 행 2개 이상이면 필수 표시(*).
 * - 이름을 치면 같은 onChange에서 이 행 자동 기납부를 같은 이름 앞 회차와 합산해 다시 계산한다(1억×2 성년 → 15,000,000).
 * - 상속인 카드와 같은 이름이면 amber 안내(자동으로 고르지 않는다). 수증자를 고르면 이름을 비운다. 특례 행에는 이름 칸이 없다.
 * - 사전증여 단계 오류(collectStepErrors 3) — 이름 누락.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { MANUAL_NAME_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

afterEach(cleanup);

const SPOUSE: Heir = { id: "s", name: "김배우", relation: "spouse", birthDate: "1955-01-01" };
const row = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2023-03-01",
  giftAmount: 100_000_000,
  giftTaxPaid: 5_000_000,
  isHeir: false,
  beneficiaryType: "legatee",
  doneeRelation: "lineal_descendant",
  doneeWasMinorAtGift: false,
  priorGiftTaxSource: "auto",
  ...over,
});

function renderRow(list: PriorGift[], index: number, heirs: Heir[] = [SPOUSE]) {
  const onUpdate = vi.fn();
  render(
    <GiftRowEditor gift={list[index]} index={index} showIsHeir showGiftPhaseA={false} onUpdate={onUpdate} onRemove={vi.fn()} heirs={heirs} siblings={list} />,
  );
  return onUpdate;
}
const nameInput = () => screen.getByTestId("gift-manual-donee-name-input") as HTMLInputElement;

describe("수증자 이름 칸", () => {
  it("수동 행 1개 — (선택), 2개 — * 필수 표시", () => {
    renderRow([row()], 0);
    expect(screen.getByText("수증자 이름 (선택)")).toBeTruthy();
    cleanup();
    renderRow([row(), row({ giftDate: "2024-03-01" })], 1);
    expect(screen.getByText("수증자 이름 *")).toBeTruthy();
  });

  it("같은 이름을 치면 앞 회차와 합산해 자동 기납부 15,000,000(종전 단건 5,000,000)", () => {
    const list = [row({ manualDoneeName: "손자A" }), row({ giftDate: "2024-03-01" })];
    const onUpdate = renderRow(list, 1);
    fireEvent.change(nameInput(), { target: { value: "손자A" } });
    const updated = onUpdate.mock.calls.at(-1)![0] as PriorGift;
    expect(updated.manualDoneeName).toBe("손자A");
    expect(updated.giftTaxPaid).toBe(15_000_000);
  });

  it("같은 이름 행 수 캡션", () => {
    renderRow([row({ manualDoneeName: "손자A" }), row({ giftDate: "2024-03-01", manualDoneeName: "손자A" })], 1);
    expect(screen.getByTestId("gift-manual-donee-name-count").textContent).toContain("같은 이름 행 2건");
  });

  it("상속인 카드와 같은 이름이면 안내(공백 무시)", () => {
    renderRow([row({ manualDoneeName: "김 배우" })], 0);
    expect(screen.getByTestId("gift-manual-donee-name-heir-match").textContent).toContain("김배우");
  });

  it("미성년 안내 — 수동 행 1개는 합산 기간 단서, 2개 이상은 단서 없이", () => {
    renderRow([row({ doneeWasMinorAtGift: undefined })], 0);
    expect(screen.getByTestId("prior-gift-minor-at-gift-radio").textContent).toContain("(상속세 합산 기간 밖 증여는 제외)");
    cleanup();
    renderRow([row({ doneeWasMinorAtGift: undefined }), row({ giftDate: "2024-03-01" })], 0);
    const t = screen.getByTestId("prior-gift-minor-at-gift-radio").textContent ?? "";
    expect(t).toContain("고르기 전에는 계산할 수 없습니다.");
    expect(t).not.toContain("합산 기간 밖");
  });

  it("특례 행에는 이름 칸이 없다", () => {
    renderRow([row({ specialTreatmentType: "startup" })], 0);
    expect(screen.queryByTestId("gift-manual-donee-name-input")).toBeNull();
  });

  it("수증자를 고르면 이름을 비운다", () => {
    const onUpdate = renderRow([row({ manualDoneeName: "손자A" })], 0, [SPOUSE]);
    fireEvent.change(screen.getByTestId("gift-donee-select"), { target: { value: "s" } });
    const updated = onUpdate.mock.calls.at(-1)![0] as PriorGift;
    expect(updated.doneeId).toBe("s");
    expect(updated.manualDoneeName).toBeUndefined();
  });
});

describe("사전증여 단계 오류 — 이름 누락", () => {
  const form = (gifts: PriorGift[]): FormState => ({ ...INITIAL_FORM, deathDate: "2026-05-21", heirs: [SPOUSE], priorGifts: gifts });
  it("수동 행 2개 중 이름 없는 행마다", () => {
    const errs = collectStepErrors(3, form([row(), row({ giftDate: "2024-03-01", manualDoneeName: "손자A" })]));
    expect(errs).toContain(`사전증여 1: ${MANUAL_NAME_MISSING_MESSAGE}`);
    expect(errs.join("\n")).not.toContain(`사전증여 2: ${MANUAL_NAME_MISSING_MESSAGE}`);
  });
});
