/**
 * 수증자를 고르지 않은 사전증여 행 — 화면 ⑤·단계 오류 (사용자 결정 2026-12-16)
 *
 * - 직계비속 행: 「증여 당시 수증자 나이」 라디오(미성년/성년, 기본값 없음). 고르면 같은 onChange에서 자동 기납부 재계산.
 * - 수증자를 골랐는데 생년월일이 없는 상속인 행은 종전 토글 그대로(⑧이 생년월일을 요구한다).
 * - 관계 select: 「직계존속 (미성년자 기준)」은 상속세 관점에서 「직계존속 (성인)」과 같은 결과라 숨긴다(옛 저장값이면 보인다).
 * - 사전증여 단계 오류(collectStepErrors 3): 관계·미성년 미선택이면 ⑧과 같은 문구.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import { MANUAL_MINOR_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { MANUAL_RELATION_MISSING_MESSAGE } from "@/lib/calc/prior-gift-manual-row-rule";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-prior-gift.types";

afterEach(cleanup);

const SPOUSE: Heir = { id: "s", name: "배우자", relation: "spouse", birthDate: "1955-01-01" };
const manual = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2023-03-01",
  giftAmount: 100_000_000,
  giftTaxPaid: 10_000_000,
  isHeir: false,
  beneficiaryType: "legatee",
  doneeRelation: "lineal_descendant",
  priorGiftTaxSource: "auto",
  ...over,
});

function renderEditor(gift: PriorGift, heirs: Heir[] = [SPOUSE]) {
  const onUpdate = vi.fn();
  const utils = render(
    // 상속세 모드 화면(PriorGiftInput)은 siblings로 목록을 넘긴다 — 자동 기납부가 행별 미성년 판정을 쓰는 경로
    <GiftRowEditor gift={gift} index={0} showIsHeir showGiftPhaseA={false} onUpdate={onUpdate} onRemove={vi.fn()} heirs={heirs} siblings={[gift]} />,
  );
  return { ...utils, onUpdate };
}

describe("수동 경로 직계비속 행 — 증여 당시 수증자 나이", () => {
  it("라디오 값 = 미성년·성년, 기본 선택 없음", () => {
    const { container } = renderEditor(manual());
    expect(radioValues(container, "doneeWasMinorAtGift-")).toEqual(["minor", "adult"]);
    expect(checkedRadioValue(container, "doneeWasMinorAtGift-")).toBeUndefined();
  });

  it.each([
    ["minor", true, 8_000_000],
    ["adult", false, 5_000_000],
  ] as const)("%s 선택 → doneeWasMinorAtGift %s · 자동 기납부 %d", (value, flag, tax) => {
    const { container, onUpdate } = renderEditor(manual());
    fireEvent.click(container.querySelector(`input[name^="doneeWasMinorAtGift-"][value="${value}"]`)!);
    const updated = onUpdate.mock.calls.at(-1)![0] as PriorGift;
    expect(updated.doneeWasMinorAtGift).toBe(flag);
    expect(updated.giftTaxPaid).toBe(tax);
  });

  it("수증자를 고른 행(생년월일 없는 상속인)은 종전 토글", () => {
    const child: Heir = { id: "c", name: "자녀", relation: "child" };
    const { container } = renderEditor(manual({ doneeId: "c", isHeir: true, beneficiaryType: "heir" }), [SPOUSE, child]);
    expect(radioValues(container, "doneeWasMinorAtGift-")).toEqual([]);
    expect(screen.getByText("증여 당시 미성년이었음")).toBeTruthy();
  });
});

describe("수동 경로 관계 select — 「직계존속 (미성년자 기준)」", () => {
  const optionValues = (container: HTMLElement) =>
    Array.from(container.querySelectorAll("select option")).map((o) => (o as HTMLOptionElement).value);
  it("숨김", () => {
    const { container } = renderEditor(manual({ doneeRelation: undefined }));
    expect(optionValues(container)).not.toContain("lineal_ascendant_minor");
    expect(optionValues(container)).toContain("lineal_ascendant_adult");
  });
  it("옛 저장값이면 보인다", () => {
    const { container } = renderEditor(manual({ doneeRelation: "lineal_ascendant_minor" }));
    expect(optionValues(container)).toContain("lineal_ascendant_minor");
  });
});

describe("사전증여 단계 오류(collectStepErrors 3) — ⑧과 같은 문구", () => {
  const form = (gifts: PriorGift[]): FormState => ({ ...INITIAL_FORM, deathDate: "2026-05-21", heirs: [SPOUSE], priorGifts: gifts });
  it("관계 미선택", () => {
    expect(collectStepErrors(3, form([manual({ doneeRelation: undefined })]))).toContain(`사전증여 1: ${MANUAL_RELATION_MISSING_MESSAGE}`);
  });
  it("미성년 미선택", () => {
    expect(collectStepErrors(3, form([manual()]))).toContain(`사전증여 1: ${MANUAL_MINOR_MISSING_MESSAGE}`);
  });
  it("여러 행이면 전부 한 번에(단계 오류는 두더지잡기 없이)", () => {
    const errs = collectStepErrors(3, form([manual({ doneeRelation: undefined }), manual()]));
    expect(errs).toContain(`사전증여 1: ${MANUAL_RELATION_MISSING_MESSAGE}`);
    expect(errs).toContain(`사전증여 2: ${MANUAL_MINOR_MISSING_MESSAGE}`);
  });
  it("답하면 없음", () => {
    const errs = collectStepErrors(3, form([manual({ doneeWasMinorAtGift: false })])).join("\n");
    expect(errs).not.toContain(MANUAL_MINOR_MISSING_MESSAGE);
    expect(errs).not.toContain(MANUAL_RELATION_MISSING_MESSAGE);
  });
});
