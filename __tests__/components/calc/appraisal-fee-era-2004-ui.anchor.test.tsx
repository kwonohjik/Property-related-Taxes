/**
 * 감정평가수수료 칩·입력 블록 — 2004.1.1. 전 증여·상속개시분 화면 배선 (2026-12-19)
 *
 * 술어(`visibleCreditItems`·`isAppraisalFeeChipVisible`) 자체는
 * `__tests__/tax-engine/inheritance-gift/appraisal-fee-era-2004.anchor.test.ts` AF-ERA-5가 본다.
 * 여기서는 그 술어를 부르는 화면 세 곳이 실제로 칩·입력 블록을 가리는지 렌더로 본다.
 *  - 증여 칩 목록(GiftCreditChecklist `items`)·입력 블록 가드(`items.some(...) && active(...)`)
 *  - 상속 칩 목록(Step4DeductionChecklist 그룹 B 필터)·입력 블록(Step4Deductions `manualActive.appraisalFee`)
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GiftCreditChecklist } from "@/components/calc/gift/GiftCreditChecklist";
import { INITIAL_FORM as GIFT_INITIAL } from "@/components/calc/gift-tax-form-shared";
import type { FormState as GiftForm } from "@/components/calc/gift-tax-form-shared";
import { Step4 } from "@/components/calc/inheritance/Step4Deductions";
import { INITIAL_FORM as INH_INITIAL } from "@/components/calc/inheritance/shared";
import type { FormState as InhForm } from "@/components/calc/inheritance/shared";
import type { Step4Autos } from "@/components/calc/inheritance/steps";

afterEach(cleanup);

/** AppraisalFeeSection 1호 칸 라벨 — 입력 블록이 그려졌는지의 표지 */
const BLOCK_LABEL = "감정평가법인 수수료";
const GIFT_CHIP = "감정평가수수료 (§55①)";
const INH_CHIP = "감정평가수수료 §25";

const blockShown = () => screen.queryAllByText(BLOCK_LABEL).length > 0;

describe("증여 GiftCreditChecklist — 감정평가수수료 칩·입력 블록", () => {
  const giftForm = (o: Partial<GiftForm>): GiftForm => ({ ...GIFT_INITIAL, ...o });

  it("2003-06-01 · 수수료 빈 값 → 칩·입력 블록 없음", () => {
    render(<GiftCreditChecklist form={giftForm({ giftDate: "2003-06-01" })} set={vi.fn()} />);
    expect(screen.queryByText(GIFT_CHIP)).toBeNull();
    expect(blockShown()).toBe(false);
  });

  it("2003-06-01 · 수수료 값 있음 → 칩·입력 블록 노출(지울 수 있게)", () => {
    render(
      <GiftCreditChecklist
        form={giftForm({ giftDate: "2003-06-01", appraisalRealEstateFee: "3,000,000" })}
        set={vi.fn()}
      />,
    );
    expect(screen.getByText(GIFT_CHIP)).toBeTruthy();
    expect(blockShown()).toBe(true);
  });

  it("2004-01-01 · 수수료 빈 값 → 칩 노출", () => {
    render(<GiftCreditChecklist form={giftForm({ giftDate: "2004-01-01" })} set={vi.fn()} />);
    expect(screen.getByText(GIFT_CHIP)).toBeTruthy();
  });

  it("2004-01-01에 칩을 펼친 뒤 증여일을 2003-12-31로 바꾸면 → 칩·입력 블록 사라짐(펼침 상태가 남아도)", () => {
    const set = vi.fn();
    const { rerender } = render(<GiftCreditChecklist form={giftForm({ giftDate: "2004-01-01" })} set={set} />);
    fireEvent.click(screen.getByText(GIFT_CHIP));
    expect(blockShown()).toBe(true);
    rerender(<GiftCreditChecklist form={giftForm({ giftDate: "2003-12-31" })} set={set} />);
    expect(screen.queryByText(GIFT_CHIP)).toBeNull();
    expect(blockShown()).toBe(false);
  });
});

describe("상속 Step4 — 감정평가수수료 칩·입력 블록", () => {
  const SUGGEST = { value: 0, reason: "", breakdown: [], isApplicable: false };
  const AUTOS: Step4Autos = {
    spouse: SUGGEST,
    netFin: SUGGEST,
    cohabit: { ...SUGGEST, securedDebt: 0 },
    farming: SUGGEST,
    legatee: SUGGEST,
  };
  /** 칩을 켜 둔 상태(override) · 수수료 빈 값 — 날짜만 바꿔 본다 */
  const renderStep4 = (o: Partial<InhForm>) =>
    render(
      <Step4
        form={{
          ...INH_INITIAL,
          deductionChecklistOverrides: { ...INH_INITIAL.deductionChecklistOverrides, appraisalFee: true },
          ...o,
        } as InhForm}
        set={vi.fn()}
        autos={AUTOS}
      />,
    );

  it("상속개시일 2003-12-31 · 칩 켬 · 수수료 빈 값 → 칩·입력 블록 없음", () => {
    renderStep4({ deathDate: "2003-12-31" });
    expect(screen.queryByText(INH_CHIP)).toBeNull();
    expect(blockShown()).toBe(false);
  });

  it("상속개시일 2003-12-31 · 수수료 값 있음 → 칩·입력 블록 노출(지울 수 있게)", () => {
    renderStep4({ deathDate: "2003-12-31", appraisalUnlistedFee: "8,000,000" });
    expect(screen.getByText(INH_CHIP)).toBeTruthy();
    expect(blockShown()).toBe(true);
  });

  it("상속개시일 2004-01-01 · 칩 켬 · 수수료 빈 값 → 칩·입력 블록 노출", () => {
    renderStep4({ deathDate: "2004-01-01" });
    expect(screen.getByText(INH_CHIP)).toBeTruthy();
    expect(blockShown()).toBe(true);
  });
});
