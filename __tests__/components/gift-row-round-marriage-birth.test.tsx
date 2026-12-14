/**
 * @vitest-environment jsdom
 *
 * 증여세 사전증여 행 「그 회차 혼인·출산 공제액」(별지 제10호서식 부표 3 ⑨) — 칸 표시 조건·0/공란 구분·값 정리·⑤ 자동 채움 연동.
 * 설계: 앞 회차 §53의2 재차감 (design-53-2-reapply) ⑤ 단계.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { GiftRowEditor } from "@/components/calc/prior-gift/GiftRowEditor";
import { makeEmptyGift } from "@/components/calc/prior-gift/meta";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const noop = () => {};
const TESTID = "gift-prior-round-marriage-birth";
const BLOCK = "gift-prior-round-marriage-birth-block";

afterEach(cleanup);

const base = (extra: Partial<PriorGift> = {}): PriorGift => ({
  ...makeEmptyGift(),
  donor: "father",
  giftDate: "2024-03-01",
  giftAmount: 250_000_000,
  ...extra,
});

function renderGift(
  gift: PriorGift,
  onUpdate: (g: PriorGift) => void = noop,
  props: { nomineeAggregation?: boolean; currentDonor?: "father" | "mother"; currentGiftDate?: string } = {},
) {
  return render(
    <GiftRowEditor
      gift={gift}
      index={0}
      hideHeader
      showIsHeir={false}
      showGiftPhaseA
      onUpdate={onUpdate}
      onRemove={noop}
      {...props}
    />,
  );
}

describe("그 회차 혼인·출산 공제액 칸 — 표시 조건", () => {
  it.each([
    ["부 · 2024-03-01", { donor: "father", giftDate: "2024-03-01" }, true],
    ["모 · 2025-06-01", { donor: "mother", giftDate: "2025-06-01" }, true],
    ["조부모 · 2024-01-01(시행일 당일)", { donor: "grandparent", giftDate: "2024-01-01" }, true],
    ["부 · 2023-12-31(시행 전)", { donor: "father", giftDate: "2023-12-31" }, false],
    ["배우자 · 2025-06-01(직계존속 아님)", { donor: "spouse", giftDate: "2025-06-01" }, false],
    ["기타친족 · 2025-06-01", { donor: "other_relative", giftDate: "2025-06-01" }, false],
    ["증여자 미선택", { donor: undefined, giftDate: "2025-06-01" }, false],
    ["증여일 미입력", { donor: "father", giftDate: "" }, false],
    ["특례(창업) 행", { donor: "father", giftDate: "2025-06-01", specialTreatmentType: "startup" }, false],
  ] as const)("%s → 칸 %s", (_label, extra, visible) => {
    renderGift(base(extra as Partial<PriorGift>));
    expect(screen.queryAllByTestId(BLOCK).length).toBe(visible ? 1 : 0);
    expect(screen.queryAllByTestId(TESTID).length).toBe(visible ? 1 : 0);
  });

  it("명의신탁 일반 스트림(이번 증여)이면 숨긴다", () => {
    renderGift(base(), noop, { nomineeAggregation: true });
    expect(screen.queryAllByTestId(BLOCK).length).toBe(0);
  });

  it("상속세 모드(showGiftPhaseA=false)에는 없다", () => {
    render(
      <GiftRowEditor gift={base()} index={0} hideHeader showIsHeir showGiftPhaseA={false} onUpdate={noop} onRemove={noop} />,
    );
    expect(screen.queryAllByTestId(BLOCK).length).toBe(0);
  });

  it("§71 감면농지 회차에 값이 있으면 사유를 보인다", () => {
    renderGift(base({ farmlandReductionApplied: true, roundMarriageBirthDeduction: 10_000_000 }));
    expect(screen.getByTestId("gift-prior-round-marriage-birth-issue").textContent).toContain("확인 필요");
  });
});

describe("그 회차 혼인·출산 공제액 칸 — 필수 안내", () => {
  it("이번 증여에 합산되는 회차면 「입력해야」 안내 + 필수 표시", () => {
    renderGift(base(), noop, { currentDonor: "father", currentGiftDate: "2025-06-01" });
    const block = screen.getByTestId(BLOCK);
    expect(block.textContent).toContain("이번 증여에 합산되는 회차라 입력해야 합니다");
  });

  it("합산 대상이 아니면(10년 밖) 선택 입력 안내", () => {
    renderGift(base({ giftDate: "2024-03-01" }), noop, { currentDonor: "father", currentGiftDate: "2034-03-02" });
    expect(screen.getByTestId(BLOCK).textContent).toContain("이번 증여에 합산되지 않아도");
  });
});

describe("그 회차 혼인·출산 공제액 칸 — 0과 공란 구분(3-state)", () => {
  it("undefined는 빈 칸, 0은 「0」을 보인다", () => {
    const { unmount } = renderGift(base({ roundMarriageBirthDeduction: undefined }));
    expect((screen.getByTestId(TESTID) as HTMLInputElement).value).toBe("");
    unmount();
    renderGift(base({ roundMarriageBirthDeduction: 0 }));
    expect((screen.getByTestId(TESTID) as HTMLInputElement).value).toBe("0");
  });

  it("「0」을 입력하면 0으로 저장하고, 지우면 undefined로 돌린다", () => {
    const onUpdate = vi.fn();
    renderGift(base(), onUpdate);
    const input = screen.getByTestId(TESTID);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "0" } });
    expect((onUpdate.mock.calls.at(-1)![0] as PriorGift).roundMarriageBirthDeduction).toBe(0);
    cleanup();

    const onUpdate2 = vi.fn();
    renderGift(base({ roundMarriageBirthDeduction: 50_000_000 }), onUpdate2);
    const input2 = screen.getByTestId(TESTID);
    fireEvent.focus(input2);
    fireEvent.change(input2, { target: { value: "" } });
    expect((onUpdate2.mock.calls.at(-1)![0] as PriorGift).roundMarriageBirthDeduction).toBeUndefined();
  });
});

describe("그 회차 혼인·출산 공제액 — 값 정리(같은 onChange, useEffect 아님)", () => {
  it("증여자를 배우자로 바꾸면 값을 비운다", () => {
    const onUpdate = vi.fn();
    renderGift(base({ roundMarriageBirthDeduction: 100_000_000 }), onUpdate);
    fireEvent.change(screen.getByTestId("gift-prior-donor-select"), { target: { value: "spouse" } });
    const last = onUpdate.mock.calls.at(-1)![0] as PriorGift;
    expect(last.donor).toBe("spouse");
    expect(last.roundMarriageBirthDeduction).toBeUndefined();
  });

  it("증여자를 모로 바꾸면(여전히 직계존속) 값을 유지한다", () => {
    const onUpdate = vi.fn();
    renderGift(base({ roundMarriageBirthDeduction: 100_000_000 }), onUpdate);
    fireEvent.change(screen.getByTestId("gift-prior-donor-select"), { target: { value: "mother" } });
    expect((onUpdate.mock.calls.at(-1)![0] as PriorGift).roundMarriageBirthDeduction).toBe(100_000_000);
  });
});

describe("그 회차 혼인·출산 공제액 — ⑤·⑦ 자동 채움 연동", () => {
  it("자동 채움 상태에서 칸 1억을 입력하면 ⑤ = 가액 − §53 5천만 − 1억, ⑦도 다시 계산한다", () => {
    const onUpdate = vi.fn();
    renderGift(
      base({ giftTaxBase: 200_000_000, computedTax: 30_000_000, baseTaxPrefilled: true, roundMarriageBirthDeduction: undefined }),
      onUpdate,
    );
    const input = screen.getByTestId(TESTID);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "100000000" } });
    const last = onUpdate.mock.calls.at(-1)![0] as PriorGift;
    expect(last.roundMarriageBirthDeduction).toBe(100_000_000);
    expect(last.giftTaxBase).toBe(100_000_000);
    expect(last.computedTax).toBe(10_000_000);
  });

  it("신고서 값을 직접 입력한 행(자동 채움 표지 없음)은 칸을 바꿔도 ⑤·⑦을 덮지 않는다", () => {
    const onUpdate = vi.fn();
    renderGift(base({ giftTaxBase: 77_000_000, computedTax: 7_000_000 }), onUpdate);
    const input = screen.getByTestId(TESTID);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "100000000" } });
    const last = onUpdate.mock.calls.at(-1)![0] as PriorGift;
    expect(last.giftTaxBase).toBe(77_000_000);
    expect(last.computedTax).toBe(7_000_000);
  });
});
