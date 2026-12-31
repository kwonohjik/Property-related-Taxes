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
import { HeirAllocationInput } from "@/components/calc/inheritance/HeirAllocationInput";
import { presumedGrandchildHint } from "@/lib/calc/inheritance-required-inputs";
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
    expect(screen.getByTestId("presumed-non-heir-allocation-notice").textContent).toContain("영리법인");
    fireEvent.click(screen.getByRole("button", { name: "상속인 아닌 배분 해제" }));
    // 영리법인 몫만 지우면 남은 「아들 100만원」이 가산액 전부를 받는다 — 법정상속분으로 되돌린다
    expect(set).toHaveBeenCalledWith({ presumedItems: [{ ...items[0], heirAllocations: undefined }] });
  });

  it("영리법인 배분이 없던 항목의 협의분할은 그대로 둔다", () => {
    const set = vi.fn();
    const kept = { ...item([{ heirId: "a", amount: 620_000_000 }]), id: "p2" };
    const items = [item([{ heirId: "c", amount: 620_000_000 }]), kept];
    render(<Step1 form={formOf({ heirs: HEIRS, presumedItems: items })} set={set} />);
    fireEvent.click(screen.getByRole("button", { name: "상속인 아닌 배분 해제" }));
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
    expect(screen.queryByTestId("presumed-non-heir-allocation-notice")).toBeNull();
  });
});

describe("[Q-19] 추정상속재산의 수유자·비영리법인 배분", () => {
  const HEIRS: Heir[] = [
    { id: "a", relation: "child", name: "아들", birthDate: "1975-03-03", gender: "male" },
    { id: "l", relation: "legatee", name: "수유", birthDate: "1975-03-03", gender: "male" },
    { id: "n", relation: "corporate", name: "재단", isForProfit: false },
  ];
  const item = (heirAllocations?: PresumedInheritanceItem["heirAllocations"]): PresumedInheritanceItem => ({
    id: "p1",
    category: "deposit",
    amountWithin1Y: 775_000_000,
    amountWithin2Y: 0,
    verifiedUseAmount: 0,
    ...(heirAllocations ? { heirAllocations } : {}),
  });

  it("남은 배분이 있으면 안내·해제 버튼이 뜨고 단계 진행을 막는다", () => {
    const set = vi.fn();
    const items = [item([{ heirId: "l", amount: 620_000_000 }])];
    const form = formOf({ heirs: HEIRS, presumedItems: items });
    render(<Step1 form={form} set={set} />);
    expect(screen.getByTestId("presumed-non-heir-allocation-notice").textContent).toContain("수유자");
    fireEvent.click(screen.getByRole("button", { name: "상속인 아닌 배분 해제" }));
    expect(set).toHaveBeenCalledWith({ presumedItems: [{ ...items[0], heirAllocations: undefined }] });
    expect(collectStepErrors(1, form).filter((e) => e.includes("(수유자)에게는 배분할 수 없습니다"))).toHaveLength(1);
  });

  it("배분 칸 — 추정상속재산은 상속인만 고를 수 있고, 다른 재산은 수유자·비영리법인도 고를 수 있다", () => {
    const { rerender } = render(<HeirAllocationInput expectedTotal={100} heirs={HEIRS} onChange={vi.fn()} heirsOnly />);
    const chips = () => screen.getByTestId("heir-allocation-rows").textContent;
    expect(chips()).toContain("아들");
    expect(chips()).not.toContain("수유");
    expect(chips()).not.toContain("재단");
    expect(screen.getByTestId("heir-allocation-excluded-l").textContent).toContain("상속인이 아니어서");
    rerender(<HeirAllocationInput expectedTotal={100} heirs={HEIRS} onChange={vi.fn()} />);
    expect(chips()).toContain("수유");
    expect(chips()).toContain("재단");
  });

  it("남아 있는 배분은 금액과 함께 보이고 눌러서 지운다", () => {
    const onChange = vi.fn();
    render(
      <HeirAllocationInput allocations={[{ heirId: "l", amount: 100 }]} expectedTotal={100} heirs={HEIRS} onChange={onChange} heirsOnly />,
    );
    const stray = screen.getByTestId("heir-allocation-stray-l");
    expect(stray.textContent).toContain("상속인이 아니어서 배분할 수 없습니다");
    fireEvent.click(stray.querySelector("button")!);
    expect(onChange).toHaveBeenCalledWith(undefined);
  });
});

describe("[Q-19] 추정상속재산 배분 칸의 안내 — 수유자에게도 배분할 수 없으므로 「수유자로 바꾸세요」를 말하지 않는다", () => {
  const SON: Heir = { id: "a", relation: "child", name: "아들", birthDate: "1975-03-03", gender: "male" };
  const DIL: Heir = { id: "d", relation: "other", name: "며느리", birthDate: "1977-03-03", gender: "female", isHeir: false };
  const CONVERT = "유증·사인증여 등을 받은 사람이면";

  it("며느리(기타) — 배분 대상에서 뺀 안내와 남은 배분 안내 모두 상속인 안내만", () => {
    const { rerender } = render(<HeirAllocationInput expectedTotal={100} heirs={[SON, DIL]} onChange={vi.fn()} heirsOnly />);
    const excluded = screen.getByTestId("heir-allocation-excluded-d").textContent!;
    expect(excluded).toContain("상속인이 아니어서 배분 대상에서 뺐습니다");
    expect(excluded).toContain("「대습상속인」을 켜세요");
    expect(excluded).not.toContain(CONVERT);
    rerender(<HeirAllocationInput allocations={[{ heirId: "d", amount: 100 }]} expectedTotal={100} heirs={[SON, DIL]} onChange={vi.fn()} heirsOnly />);
    const stray = screen.getByTestId("heir-allocation-stray-d").textContent!;
    expect(stray).toContain("상속인이 아니어서 배분할 수 없습니다");
    expect(stray).not.toContain(CONVERT);
  });

  it("다른 재산의 배분 칸은 수유자 안내를 그대로 둔다", () => {
    render(<HeirAllocationInput expectedTotal={100} heirs={[SON, DIL]} onChange={vi.fn()} />);
    expect(screen.getByTestId("heir-allocation-excluded-d").textContent).toContain(CONVERT);
  });

  it("자녀가 모두 포기했으면 「기타」 손자녀를 상속인으로 만드는 길(수유자 + 세대생략)은 남긴다", () => {
    render(<HeirAllocationInput expectedTotal={100} heirs={[{ ...SON, isHeir: false }, DIL]} onChange={vi.fn()} heirsOnly />);
    const text = screen.getByTestId("heir-allocation-excluded-d").textContent!;
    expect(text).toContain("자녀가 모두 상속을 포기해 손자녀가 상속인이면");
    expect(text).not.toContain(CONVERT);
  });
});

describe("[Q-19] 손자녀의 「세대생략 할증 대상」 힌트 — 켜면 상속인이 되는 경우에만", () => {
  const SPOUSE: Heir = { id: "s", relation: "spouse", name: "처", birthDate: "1960-03-03", gender: "female" };
  const GAVE: Heir = { id: "a", relation: "child", name: "아들", birthDate: "1975-03-03", gender: "male", isHeir: false };
  const G: Heir = { id: "g", relation: "legatee", name: "손자", birthDate: "2000-03-03", gender: "male" };
  const HINT = "「세대생략 할증 대상」을 켜세요";

  it("배우자가 상속하면 켜도 상속인이 되지 않으니 힌트가 없다(대법원 2020그42)", () => {
    expect(presumedGrandchildHint(G, [SPOUSE, GAVE, G])).toBe("");
  });

  it("배우자가 없거나 배우자도 포기했으면 힌트", () => {
    expect(presumedGrandchildHint(G, [GAVE, G])).toContain(HINT);
    expect(presumedGrandchildHint(G, [{ ...SPOUSE, isHeir: false }, GAVE, G])).toContain(HINT);
  });

  it("다른 자녀가 상속하면 힌트가 없다", () => {
    expect(presumedGrandchildHint(G, [{ ...GAVE, id: "b", isHeir: true }, GAVE, G])).toBe("");
  });
});
