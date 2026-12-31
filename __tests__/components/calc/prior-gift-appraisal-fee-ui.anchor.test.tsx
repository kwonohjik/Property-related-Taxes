/**
 * 사전증여 「감정평가수수료 공제액」 — 상속 모드 「과세표준 직접 입력」 일반 행에만 칸을 연다. 결과 요약표는 공제와 구분한다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { useState } from "react";

import { PriorGiftInput } from "@/components/calc/PriorGiftInput";
import { GiftTaxBaseModeBlock } from "@/components/calc/prior-gift/GiftTaxBaseModeBlock";
import { PriorGiftSummaryTable } from "@/components/calc/results/source-summary/PriorGiftSummaryTable";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const E = 100_000_000;
const TESTID = "prior-gift-appraisal-fee";
const base: PriorGift = {
  giftDate: "2024-01-01",
  isHeir: true,
  giftAmount: 6 * E,
  giftTaxPaid: 103_500_000,
  giftTaxBase: 545_000_000,
  doneeId: "c1",
  beneficiaryType: "heir",
  doneeRelation: "lineal_descendant",
};

const block = (over: Partial<PriorGift>) =>
  render(<GiftTaxBaseModeBlock gift={{ ...base, ...over }} set={() => {}} groupName="g" />);

describe("[T10] 칸 노출 조건", () => {
  it("직접 입력 일반 행(모드 미설정 + 과세표준 포함)에는 있다", () => {
    block({ priorGiftTaxBaseInputMode: "manual" });
    expect(screen.getByTestId(TESTID)).toBeTruthy();
    cleanup();
    block({});
    expect(screen.getByTestId(TESTID)).toBeTruthy();
  });

  it("자동 도출·특례 행에는 없다 · 자동 안내문은 직접 입력을 권한다", () => {
    const { container } = block({ priorGiftTaxBaseInputMode: "auto", giftTaxBase: undefined });
    expect(screen.queryByTestId(TESTID)).toBeNull();
    expect(container.textContent).toContain("감정평가수수료를 공제받았으면 직접 입력을 선택하세요");
    cleanup();
    block({ specialTreatmentType: "startup" });
    expect(screen.queryByTestId(TESTID)).toBeNull();
  });

  it("영리법인 행·증여세 모드에는 없다", () => {
    const heirs = [{ id: "c1", name: "자녀", relation: "child" }] as Heir[];
    render(
      <PriorGiftInput
        gifts={[{ ...base, beneficiaryType: "corporate", isHeir: false, doneeRelation: undefined }]}
        onChange={() => {}}
        heirs={heirs}
      />,
    );
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByTestId(TESTID)).toBeNull();
    cleanup();
    render(<PriorGiftInput gifts={[{ ...base, donor: "father" }]} onChange={() => {}} mode="gift" />);
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByTestId(TESTID)).toBeNull();
  });

  it("값을 넣고 지워도 이력 링크가 남는다", () => {
    let latest: PriorGift[] = [{ ...base, sourceCalculationId: "A" }];
    function Harness() {
      const [gifts, setGifts] = useState(latest);
      return (
        <PriorGiftInput
          gifts={gifts}
          onChange={(v) => {
            latest = v;
            setGifts(v);
          }}
          heirs={[{ id: "c1", name: "자녀", relation: "child" }] as Heir[]}
        />
      );
    }
    render(<Harness />);
    fireEvent.click(screen.getByTestId("prior-gift-table-row-0"));
    const input = screen.getByTestId(TESTID) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "5000000" } });
    expect(latest[0].giftAppraisalFee).toBe(5_000_000);
    expect(latest[0].sourceCalculationId).toBe("A");
    fireEvent.change(screen.getByTestId(TESTID), { target: { value: "" } });
    expect(latest[0].giftAppraisalFee).toBeUndefined();
  });
});

describe("[T11] 사전증여 요약표", () => {
  it("공제 50,000,000 · 과세표준 545,000,000 · 비고 감정평가수수료 5,000,000", () => {
    render(<PriorGiftSummaryTable priorGifts={[{ ...base, giftAppraisalFee: 5_000_000 }]} />);
    const text = screen.getByTestId("prior-gift-summary-table").textContent!;
    expect(text).toContain("50,000,000");
    expect(text).not.toContain("55,000,000");
    expect(text).toContain("545,000,000");
    expect(text).toContain("감정평가수수료 5,000,000");
  });

  it("자동 도출 행에 남은 값은 표시하지 않는다", () => {
    render(<PriorGiftSummaryTable priorGifts={[{ ...base, giftTaxBase: undefined, giftAppraisalFee: 5_000_000 }]} />);
    expect(screen.getByTestId("prior-gift-summary-table").textContent).not.toContain("감정평가수수료");
  });
});

describe("[T12] 직전 회차 수수료", () => {
  const PRIOR = "prior-gift-prior-appraisal-fee";

  it("직접 입력 일반 행에 칸이 있고, 과세표준을 고쳐도 지우지 않는다", () => {
    const patches: Partial<PriorGift>[] = [];
    render(
      <GiftTaxBaseModeBlock
        gift={{ ...base, giftPriorAppraisalFee: 5_000_000 }}
        set={(p) => patches.push(p)}
        groupName="g"
      />,
    );
    expect((screen.getByTestId(PRIOR) as HTMLInputElement).value).toBe("5,000,000");
    fireEvent.change(screen.getByLabelText("증여 과세표준"), { target: { value: "500000000" } });
    expect(patches.at(-1)).toMatchObject({ giftTaxBase: 500_000_000 });
    expect(patches.at(-1)).not.toHaveProperty("giftPriorAppraisalFee");
    fireEvent.change(screen.getByTestId(PRIOR), { target: { value: "3000000" } });
    expect(patches.at(-1)).toEqual({ giftPriorAppraisalFee: 3_000_000 });
  });

  it("탈락 회차분(음수)은 칸 대신 안내를 보이고, 과세표준을 고치면 함께 지운다", () => {
    const patches: Partial<PriorGift>[] = [];
    render(
      <GiftTaxBaseModeBlock
        gift={{ ...base, giftPriorAppraisalFee: -5_000_000 }}
        set={(p) => patches.push(p)}
        groupName="g"
      />,
    );
    expect(screen.queryByTestId(PRIOR)).toBeNull();
    expect(screen.getByTestId("prior-gift-dropped-appraisal-fee").textContent).toContain("5,000,000원");
    fireEvent.change(screen.getByLabelText("증여 과세표준"), { target: { value: "500000000" } });
    expect(patches.at(-1)).toHaveProperty("giftPriorAppraisalFee", undefined);
  });

  it("요약표는 순 수수료가 음수면 직전분으로 적는다", () => {
    render(<PriorGiftSummaryTable priorGifts={[{ ...base, giftPriorAppraisalFee: 5_000_000 }]} />);
    const text = screen.getByTestId("prior-gift-summary-table").textContent!;
    expect(text).toContain("60,000,000");
    expect(text).toContain("직전 회차 감정평가수수료 5,000,000");
  });
});
