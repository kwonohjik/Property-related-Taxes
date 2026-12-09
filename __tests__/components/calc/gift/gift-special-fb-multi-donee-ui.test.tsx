/**
 * @vitest-environment jsdom
 *
 * ⑤ 조특법 §30의6② 가업승계 수증자 2인 이상 안내 (RO2612 별건 2)
 *   - 증여세 계산기 본 증여 가업승계 특례 + 증여일 2020.1.1. 이후 → 조특령 §27의6②2호 사전증여 행 안내(사용자 결정 2-2 — 안내만)
 *   - 상속세 사전증여 2020.1.1. 이후 가업승계 행 + 2020.1.1. 전 다른 수증자 가업승계 특례 행 → 포함 여부 확인 필요 안내(결정 2-1)
 *   - 상속세 토글 꺼진 2020.1.1. 이후 가업승계 행 → 「누적 검사를 할 수 없다」 대신 1인 의제 누적 안내
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NON_HEIR_FB_MULTI_DONEE_LIMIT_NOTE } from "@/lib/calc/special-treatment-era-rule";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);
const noop = () => {};
const EOK = 100_000_000;

describe("GiftCreditChecklist — 가업승계 특례 2020.1.1. 이후 증여 안내", () => {
  const form = (specialTreatment: FormState["specialTreatment"], giftDate: string): FormState =>
    ({ ...INITIAL_FORM, giftDate, donor: "father", specialTreatment }) as FormState;

  it("가업승계 + 2020-01-01 → 안내(같은 가업 · 조특령 §27의6②2호 · 1호 확인 필요)", () => {
    render(<GiftCreditChecklist form={form("family_business", "2020-01-01")} set={noop} />);
    const p = screen.getByTestId("gift-special-fb-multi-donee");
    expect(p.textContent).toContain("앞서 다른 자녀가 같은 가업의 주식을 가업승계 특례로 받았으면 조특령 §27의6②2호에 따라");
    expect(p.textContent).toContain("같은 항 1호)는 이 계산기가 계산하지 않습니다 — 확인 필요.");
  });

  it("가업승계 2019-12-31·창업자금·특례 없음 → 안내 없음", () => {
    render(<GiftCreditChecklist form={form("family_business", "2019-12-31")} set={noop} />);
    expect(screen.queryByTestId("gift-special-fb-multi-donee")).toBeNull();
    cleanup();
    render(<GiftCreditChecklist form={form("startup", "2021-06-01")} set={noop} />);
    expect(screen.queryByTestId("gift-special-fb-multi-donee")).toBeNull();
    cleanup();
    render(<GiftCreditChecklist form={form("", "2021-06-01")} set={noop} />);
    expect(screen.queryByTestId("gift-special-fb-multi-donee")).toBeNull();
  });
});

describe("GiftRowEditor(상속세) — 2020.1.1. 이후 가업승계 행 안내", () => {
  const fb = (giftDate: string, over: Partial<PriorGift> = {}): PriorGift => ({
    giftDate,
    isHeir: true,
    beneficiaryType: "heir",
    doneeId: "a",
    doneeRelation: "lineal_descendant",
    giftAmount: 50 * EOK,
    giftTaxPaid: 4 * EOK,
    specialTreatmentType: "family_business",
    ...over,
  });
  function renderRow(siblings: PriorGift[], index: number) {
    render(
      <GiftRowEditor
        gift={siblings[index]}
        index={index}
        hideHeader
        showIsHeir
        showGiftPhaseA={false}
        showSpecialType
        siblings={siblings}
        heirs={[]}
        onUpdate={noop}
        onRemove={noop}
      />,
    );
  }

  it("2020 전 다른 수증자 가업 특례 행이 있으면 2020 이후 행에 포함 여부 확인 필요 안내", () => {
    const siblings = [fb("2019-06-01"), fb("2021-06-01", { doneeId: "b" })];
    renderRow(siblings, 1);
    expect(screen.getByTestId("prior-gift-special-fb-pre2020-other-donee").textContent).toContain(
      FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE,
    );
    cleanup();
    renderRow(siblings, 0);
    expect(screen.queryByTestId("prior-gift-special-fb-pre2020-other-donee")).toBeNull();
  });

  it("같은 수증자의 2020 전 행이면 안내 없음", () => {
    renderRow([fb("2019-06-01"), fb("2021-06-01")], 1);
    expect(screen.queryByTestId("prior-gift-special-fb-pre2020-other-donee")).toBeNull();
  });

  it("토글 꺼진 2020 이후 가업 행 → 1인 의제 누적 안내", () => {
    renderRow([fb("2021-06-01", { doneeId: undefined, isHeir: false, beneficiaryType: "legatee" })], 0);
    expect(screen.getByTestId("prior-gift-special-non-heir-limit").textContent).toContain(
      SPECIAL_PRIOR_NON_HEIR_FB_MULTI_DONEE_LIMIT_NOTE,
    );
  });
});
