/**
 * 별지9호 리뷰 N-23 · N-20(영리법인 경로) — 입력 화면
 *
 * N-23: 비거주자의 상속세는 국내에 있는 상속재산에만 부과하고(상증법 §3 2호), 사전증여도 국내에 있는 재산을 증여한
 *       경우에만 가산한다(§13②). 2단계·4단계의 안내 문장이 거주자와 같으면 국외 재산이 그대로 과세가액에 들어간다.
 * N-20: 영리법인에 배분한 추정상속재산(옛 이력)은 배분 칸에 영리법인이 없어 지울 수 없었다 — 해제 버튼을 둔다.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Step1, Step3 } from "@/components/calc/inheritance/steps";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { Heir, PresumedInheritanceItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const formOf = (over: Partial<FormState> = {}): FormState => ({ ...INITIAL_FORM, deathDate: "2026-06-10", ...over });

describe("[N-23] 비거주자 안내 문구", () => {
  it("2단계 — 거주자는 「모두」, 비거주자는 「국내에 있는 상속재산만」", () => {
    const { container, rerender } = render(<Step1 form={formOf()} set={vi.fn()} />);
    expect(container.textContent).toContain("상속재산을 모두 입력하세요.");
    expect(container.textContent).not.toContain("국내에 있는");
    rerender(<Step1 form={formOf({ decedentType: "non_resident" })} set={vi.fn()} />);
    expect(container.textContent).toContain("국내에 있는 상속재산만 입력하세요(상증법 §3 2호).");
    expect(container.textContent).not.toContain("상속재산을 모두 입력하세요.");
  });

  it("4단계 — 비거주자는 「국내에 있는 재산을 증여한 내역만」(§13②)", () => {
    const { container, rerender } = render(<Step3 form={formOf()} set={vi.fn()} />);
    expect(container.textContent).toContain("최근 10년 / 비상속인 5년 이내 증여 내역을 입력하세요");
    expect(container.textContent).not.toContain("국내에 있는 재산");
    rerender(<Step3 form={formOf({ decedentType: "non_resident" })} set={vi.fn()} />);
    expect(container.textContent).toContain(
      "최근 10년 / 비상속인 5년 이내에 국내에 있는 재산을 증여한 내역만 입력하세요 (상증법 §13②)",
    );
  });
});

describe("[N-20] 추정상속재산의 영리법인 배분 해제", () => {
  const HEIRS: Heir[] = [
    { id: "a", relation: "child", name: "아들", birthDate: "1975-03-03", gender: "male" },
    { id: "c", relation: "corporate", name: "법인" },
  ];
  const item = (heirAllocations?: PresumedInheritanceItem["heirAllocations"]): PresumedInheritanceItem => ({
    id: "p1",
    category: "deposit",
    amountWithin1Y: 775_000_000,
    amountWithin2Y: 0,
    verifiedUseAmount: 0,
    ...(heirAllocations ? { heirAllocations } : {}),
  });

  it("남은 영리법인 배분이 있으면 안내와 해제 버튼 — 누르면 그 항목의 배분을 통째로 비운다", () => {
    const set = vi.fn();
    const items = [item([{ heirId: "a", amount: 1_000_000 }, { heirId: "c", amount: 619_000_000 }])];
    render(<Step1 form={formOf({ heirs: HEIRS, presumedItems: items })} set={set} />);
    expect(screen.getByTestId("presumed-corporate-allocation-notice").textContent).toContain("영리법인");
    fireEvent.click(screen.getByRole("button", { name: "영리법인 배분 해제" }));
    // 영리법인 몫만 지우면 남은 「아들 100만원」이 가산액 전부를 받는다 — 법정상속분으로 되돌린다
    expect(set).toHaveBeenCalledWith({ presumedItems: [{ ...items[0], heirAllocations: undefined }] });
  });

  it("영리법인 배분이 없던 항목의 협의분할은 그대로 둔다", () => {
    const set = vi.fn();
    const kept = { ...item([{ heirId: "a", amount: 620_000_000 }]), id: "p2" };
    const items = [item([{ heirId: "c", amount: 620_000_000 }]), kept];
    render(<Step1 form={formOf({ heirs: HEIRS, presumedItems: items })} set={set} />);
    fireEvent.click(screen.getByRole("button", { name: "영리법인 배분 해제" }));
    expect(set.mock.calls[0][0].presumedItems[0].heirAllocations).toBeUndefined();
    expect(set.mock.calls[0][0].presumedItems[1]).toBe(kept);
  });

  it("2단계에서 넘어가기 전에도 같은 술어·문구로 막는다", () => {
    const blocked = formOf({ heirs: HEIRS, presumedItems: [item([{ heirId: "c", amount: 620_000_000 }])] });
    expect(collectStepErrors(1, blocked).filter((e) => e.includes("(영리법인)에게는 배분할 수 없습니다"))).toHaveLength(1);
    const released = formOf({ heirs: HEIRS, presumedItems: [item()] });
    expect(collectStepErrors(1, released).filter((e) => e.includes("영리법인"))).toEqual([]);
  });

  it("영리법인 배분이 없으면 안내를 띄우지 않는다", () => {
    render(<Step1 form={formOf({ heirs: HEIRS, presumedItems: [item()] })} set={vi.fn()} />);
    expect(screen.queryByTestId("presumed-corporate-allocation-notice")).toBeNull();
  });
});
