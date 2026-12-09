/**
 * @vitest-environment jsdom
 *
 * ⑤ 조특법 §30의5·§30의6 신설 전 증여일 + 특례 — 입력 화면 amber 안내 한 줄(값은 그대로 둔다).
 * 문구는 ⑧·⑫와 같은 헬퍼(`lib/calc/special-treatment-era-rule.ts`). 차단은 ⑧·⑫가 한다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { specialTreatmentEraMessage } from "@/lib/calc/special-treatment-era-rule";
import { checkedRadioValue } from "../_helpers/radio-values";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};

const checklist = (giftDate: string, specialTreatment: FormState["specialTreatment"]) =>
  render(<GiftCreditChecklist form={{ ...INITIAL_FORM, giftDate, specialTreatment } as FormState} set={noop} />);

const row = (giftDate: string, specialTreatmentType?: PriorGift["specialTreatmentType"], gift = true) =>
  render(
    <GiftRowEditor
      gift={{ giftDate, isHeir: !gift, giftAmount: 100_000_000, giftTaxPaid: 0, specialTreatmentType }}
      index={0}
      hideHeader
      showIsHeir={!gift}
      showGiftPhaseA={gift}
      showSpecialType={!gift}
      onUpdate={noop}
      onRemove={noop}
    />,
  );

describe("금번 증여 — GiftCreditChecklist", () => {
  it("2005-12-31 창업자금 특례: 안내 한 줄 · 선택값 유지", () => {
    const { container } = checklist("2005-12-31", "startup");
    expect(screen.getByTestId("gift-special-before-enactment").textContent).toContain(
      specialTreatmentEraMessage("startup", "2005-12-31")!,
    );
    expect(checkedRadioValue(container, "giftSpecialTreatment")).toBe("startup");
  });
  it("2006-01-01 창업자금 · 2007-12-31 해당 없음: 안내 없음", () => {
    checklist("2006-01-01", "startup");
    expect(screen.queryByTestId("gift-special-before-enactment")).toBeNull();
    cleanup();
    checklist("2007-12-31", "");
    expect(screen.queryByTestId("gift-special-before-enactment")).toBeNull();
  });
});

describe("사전증여 행 — GiftRowEditor (증여·상속 모드)", () => {
  it.each([true, false])("증여 모드=%s: 2007-12-31 가업승계는 안내, 2008-01-01 은 없음", (gift) => {
    row("2007-12-31", "family_business", gift);
    expect(screen.getByTestId("prior-gift-special-before-enactment").textContent).toContain(
      specialTreatmentEraMessage("family_business", "2007-12-31")!,
    );
    cleanup();
    row("2008-01-01", "family_business", gift);
    expect(screen.queryByTestId("prior-gift-special-before-enactment")).toBeNull();
  });
  it("특례 없음이면 신설 전 날짜라도 안내하지 않는다", () => {
    row("2000-06-01", undefined);
    expect(screen.queryByTestId("prior-gift-special-before-enactment")).toBeNull();
  });
});
