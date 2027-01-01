/**
 * @vitest-environment jsdom
 *
 * ⑤ 조특법 §30의5⑭·§30의6⑦ 중복 적용 배제 안내 (RO2612 별건 1 단계 2)
 *   - 본 증여 특례 선택 아래 amber 안내 — 다른 유형 특례 기록이 있으면 엔진과 같은 판정(막지 않고 일반 증여세로 계산)
 *   - 동시증여 추가 건(중첩 체크리스트)은 모든 건 합집합(specialExclusionPriors)으로 판정
 *   - 상속세 사전증여 수증자 미선택(「상속인에게 증여」 꺼짐) 특례 행 — 중복 배제도 검사할 수 없다는 한계 안내
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { GiftRowSpecialNotices } from "@/components/calc/prior-gift/GiftRowSpecialNotices";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { specialPriorNoDoneeExclusionNote } from "@/lib/calc/special-treatment-exclusion-rule";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};
const fbRow: PriorGift = {
  giftDate: "2020-05-02",
  isHeir: false,
  giftAmount: 2_000_000_000,
  giftTaxPaid: 0,
  donor: "father",
  specialTreatmentType: "family_business",
  priorSpecialTaxPaid: 100_000_000,
};
const form = (priorGifts: PriorGift[]): FormState =>
  ({ ...INITIAL_FORM, giftDate: "2025-01-15", donor: "father", specialTreatment: "startup", priorGifts }) as FormState;

describe("GiftCreditChecklist — 본 증여 특례 중복 적용 배제 안내", () => {
  it("사전증여 목록에 가업승계 특례 행 + 본 증여 창업자금 → 안내(§30의6⑦ · 일반 증여세로 계산)", () => {
    render(<GiftCreditChecklist form={form([fbRow])} set={noop} />);
    const p = screen.getByTestId("gift-special-exclusion");
    expect(p.textContent).toContain("이미 다른 특례를 받은 수증자 — 이 특례는 적용되지 않아 일반 증여세로 계산합니다");
    expect(p.textContent).toContain("조특법 §30의6⑦");
  });

  it("같은 유형 행·행 없음·특례 미선택이면 안내 없음", () => {
    render(<GiftCreditChecklist form={form([{ ...fbRow, specialTreatmentType: "startup" }])} set={noop} />);
    expect(screen.queryByTestId("gift-special-exclusion")).toBeNull();
    cleanup();
    render(<GiftCreditChecklist form={form([])} set={noop} />);
    expect(screen.queryByTestId("gift-special-exclusion")).toBeNull();
    cleanup();
    render(<GiftCreditChecklist form={{ ...form([fbRow]), specialTreatment: "" }} set={noop} />);
    expect(screen.queryByTestId("gift-special-exclusion")).toBeNull();
  });

  it("동시증여 추가 건 — 자기 목록이 비어도 합집합(specialExclusionPriors)에 다른 유형 행이 있으면 안내", () => {
    render(
      <GiftCreditChecklist
        form={form([])}
        set={noop}
        hideSimultaneous
        specialExclusionPriors={[{ giftDate: "2020-05-02", specialTreatmentType: "family_business" }]}
      />,
    );
    expect(screen.getByTestId("gift-special-exclusion").textContent).toContain("조특법 §30의6⑦");
  });
});

describe("GiftRowSpecialNotices — 수증자 미선택 특례 행의 중복 배제 한계 안내", () => {
  const props = { showSpecialType: true, specialDirectTaxReason: null } as const;
  it("상속세 「상속인에게 증여」 꺼진 특례 행 → 안내", () => {
    render(<GiftRowSpecialNotices gift={{ ...fbRow, beneficiaryType: "legatee" }} heirs={[]} showGiftPhaseA={false} {...props} />);
    expect(screen.getByTestId("prior-gift-special-no-donee-exclusion").textContent).toContain(specialPriorNoDoneeExclusionNote("2025-01-15"));
  });
  it("수증자를 고른 행·증여세 행은 안내 없음", () => {
    render(<GiftRowSpecialNotices gift={{ ...fbRow, isHeir: true, doneeId: "a" }} heirs={[]} showGiftPhaseA={false} {...props} />);
    expect(screen.queryByTestId("prior-gift-special-no-donee-exclusion")).toBeNull();
    cleanup();
    render(<GiftRowSpecialNotices gift={fbRow} showGiftPhaseA {...props} />);
    expect(screen.queryByTestId("prior-gift-special-no-donee-exclusion")).toBeNull();
  });
});
