/**
 * N-07 — 배분 화면: 상속인·수유자가 아닌 사람은 새로 고를 수 없고, 저장값에 남은 배분은 보여 주고 지울 수 있다.
 * 자산(HeirAllocationToggleSection)·채무 목록 배지·비과세(ExemptionChecklist)가 같은 판정을 쓴다.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { HeirAllocationInput } from "@/components/calc/inheritance/HeirAllocationInput";
import { hasDistributableHeir } from "@/components/calc/inheritance/HeirAllocationInput";
import { HeirAllocationToggleSection } from "@/components/calc/inheritance/HeirAllocationToggleSection";
import { resolveDebtBadges } from "@/components/calc/inheritance/DebtItemTableView";
import { ExemptionChecklist } from "@/components/calc/exemption/ExemptionChecklist";
import type { DebtItem, EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const SON: Heir = { id: "h-son", relation: "child", name: "아들" };
const DAUGHTER: Heir = { id: "h-dau", relation: "child", name: "딸" };
const SON_IN_LAW: Heir = { id: "h-sil", relation: "other", name: "사위", isHeir: false };
const BROTHER: Heir = { id: "h-bro", relation: "sibling", name: "형" };
const LEGATEE: Heir = { id: "h-leg", relation: "legatee", name: "지인" };
const CORP: Heir = { id: "h-corp", relation: "corporate", name: "○○주식회사" };

const chips = () => within(screen.getByTestId("heir-allocation-rows")).queryAllByRole("button").map((b) => b.textContent);

describe("[N-07] HeirAllocationInput 후보", () => {
  it("사위(기타)와 후순위 형은 후보에서 빠지고 이유가 나온다", () => {
    render(
      <HeirAllocationInput allocations={[]} expectedTotal={100} heirs={[SON, SON_IN_LAW, BROTHER, LEGATEE]} onChange={vi.fn()} />,
    );
    expect(chips()).toEqual(["+ 자녀 (아들)", "+ 수유자 (지인)"]);
    const reason = screen.getByTestId("heir-allocation-excluded-h-sil").textContent;
    expect(reason).toContain("기타 (사위): 상속인·수유자가 아니어서 배분 대상에서 뺐습니다.");
    expect(reason).toContain("1단계 「상속인 편집」의 「관계 변경」에서 수유자로 바꾸세요.");
    // 선순위가 상속을 포기하면 상속인이 되는 형에게는 그 방법도 적는다(사위에게는 없다)
    const RENOUNCED = "선순위 상속인이 모두 상속을 포기해 상속인이 됐으면 1단계 「상속인 편집」에서 선순위 상속인의 「상속포기」를 켜세요.";
    expect(screen.getByTestId("heir-allocation-excluded-h-bro").textContent).toContain(RENOUNCED);
    expect(reason).not.toContain(RENOUNCED);
    expect(screen.queryByTestId("heir-allocation-excluded-h-leg")).toBeNull();
  });

  it("자녀가 상속을 포기하면 형이 후보에 들어온다 — 배우자가 남아 있으면 들어오지 않는다", () => {
    const WIFE: Heir = { id: "h-wife", relation: "spouse", name: "처" };
    const gaveUp = { ...SON, isHeir: false };
    const { rerender } = render(<HeirAllocationInput allocations={[]} expectedTotal={100} heirs={[gaveUp, BROTHER]} onChange={vi.fn()} />);
    expect(chips()).toEqual(["+ 자녀 (아들)", "+ 형제자매 (형)"]);
    expect(screen.queryByTestId("heir-allocation-excluded-h-bro")).toBeNull();
    rerender(<HeirAllocationInput allocations={[]} expectedTotal={100} heirs={[WIFE, gaveUp, BROTHER]} onChange={vi.fn()} />);
    expect(chips()).toEqual(["+ 배우자 (처)", "+ 자녀 (아들)"]);
    expect(screen.getByTestId("heir-allocation-excluded-h-bro").textContent).toContain("배우자가 상속하면 후순위는 상속인이 되지 않습니다");
  });

  it("자녀가 없으면 형은 상속인이라 후보에 남고 이유 문구도 없다", () => {
    render(<HeirAllocationInput allocations={[]} expectedTotal={100} heirs={[BROTHER]} onChange={vi.fn()} />);
    expect(chips()).toEqual(["+ 형제자매 (형)"]);
    expect(screen.queryByTestId("heir-allocation-excluded-h-bro")).toBeNull();
  });

  it("영리법인 후보 여부는 종전과 같다(상속재산만)", () => {
    const { rerender } = render(
      <HeirAllocationInput allocations={[]} expectedTotal={100} heirs={[SON, SON_IN_LAW, CORP]} onChange={vi.fn()} />,
    );
    expect(chips()).toEqual(["+ 자녀 (아들)"]);
    rerender(
      <HeirAllocationInput allocations={[]} expectedTotal={100} heirs={[SON, SON_IN_LAW, CORP]} onChange={vi.fn()} includeForProfitCorporate />,
    );
    expect(chips()).toEqual(["+ 자녀 (아들)", "+ 법인 (○○주식회사)"]);
  });

  it("「단독 상속 자동 입력」은 사위와 후순위 형을 세지 않는다 — 자녀 1명에게 전액", () => {
    const onChange = vi.fn();
    render(<HeirAllocationInput allocations={[]} expectedTotal={500} heirs={[SON, SON_IN_LAW, BROTHER]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: "단독 상속 자동 입력" }));
    expect(onChange).toHaveBeenCalledWith([{ heirId: "h-son", amount: 500 }]);
  });

  it("사위만 있으면 배분할 수 없다고 하고 이유를 적는다", () => {
    render(<HeirAllocationInput allocations={[]} expectedTotal={500} heirs={[SON_IN_LAW]} onChange={vi.fn()} />);
    expect(screen.getByText(/1명 이상 입력되어야/)).toBeTruthy();
    expect(screen.getByTestId("heir-allocation-excluded-h-sil")).toBeTruthy();
    expect(hasDistributableHeir([SON_IN_LAW])).toBe(false);
    expect(hasDistributableHeir([SON_IN_LAW, SON])).toBe(true);
  });
});

describe("[N-07] 저장값에 남은 배분", () => {
  const allocations = [
    { heirId: "h-son", amount: 1_800 },
    { heirId: "h-sil", amount: 600 },
  ];

  it("금액과 함께 보이고, 누르면 사위 몫만 지워진다", () => {
    const onChange = vi.fn();
    render(<HeirAllocationInput allocations={allocations} expectedTotal={2_400} heirs={[SON, DAUGHTER, SON_IN_LAW]} onChange={onChange} />);
    const stray = screen.getByTestId("heir-allocation-stray-h-sil");
    expect(stray.textContent).toContain("기타 (사위) · 600");
    expect(stray.textContent).toContain("상속인·수유자가 아니어서 배분할 수 없습니다");
    expect(screen.queryByTestId("heir-allocation-excluded-h-sil")).toBeNull();
    fireEvent.click(within(stray).getByRole("button"));
    expect(onChange).toHaveBeenCalledWith([{ heirId: "h-son", amount: 1_800 }]);
  });

  it("지운 뒤 딸을 고르면 남은 금액이 들어간다", () => {
    const onChange = vi.fn();
    render(<HeirAllocationInput allocations={[allocations[0]]} expectedTotal={2_400} heirs={[SON, DAUGHTER, SON_IN_LAW]} onChange={onChange} />);
    fireEvent.click(screen.getByRole("button", { name: /딸/ }));
    expect(onChange).toHaveBeenCalledWith([allocations[0], { heirId: "h-dau", amount: 600 }]);
  });

  it("자산 카드 — 배분할 수 있는 사람이 없어도 저장값이 있으면 토글이 열려 있어 지울 수 있다", () => {
    const item = { id: "e1", category: "cash", name: "예금", marketValue: 600, heirAllocations: [allocations[1]] } as EstateItem;
    const onChange = vi.fn();
    const { rerender } = render(
      <HeirAllocationToggleSection item={item} heirs={[SON_IN_LAW]} effectiveValuation={600} onChange={onChange} />,
    );
    fireEvent.click(within(screen.getByTestId("heir-allocation-stray-h-sil")).getByRole("button"));
    expect(onChange).toHaveBeenCalledWith({ heirAllocations: undefined });
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledTimes(2);
    // 저장값이 없으면 종전처럼 켤 수 없다
    rerender(<HeirAllocationToggleSection item={{ ...item, heirAllocations: undefined }} heirs={[SON_IN_LAW]} effectiveValuation={600} onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("비과세 카드 — 배분할 수 있는 사람이 없어도 저장값이 있으면 지울 수 있다", () => {
    const onChange = vi.fn();
    const row = { ruleId: "inh_disaster_relief", claimedAmount: 600, heirAllocations: [allocations[1]] };
    render(<ExemptionChecklist category="inheritance" value={[row]} onChange={onChange} heirs={[SON_IN_LAW]} />);
    fireEvent.click(within(screen.getByTestId("heir-allocation-stray-h-sil")).getByRole("button"));
    expect(onChange).toHaveBeenCalledWith([{ ...row, heirAllocations: undefined }]);
  });

  it("채무 목록 배지 — 합계가 맞아도 사위에게 배분했으면 ✓가 아니다", () => {
    const debt = (heirId: string): DebtItem => ({ id: "d1", category: "personal", name: "차용금", amount: 600, heirAllocations: [{ heirId, amount: 600 }] });
    const heirs = [SON, SON_IN_LAW];
    expect(resolveDebtBadges(debt("h-sil"), heirs)[0]).toEqual({ key: "allocation", label: "기타 (사위) △", tone: "amber" });
    expect(resolveDebtBadges(debt("h-son"), heirs)[0]).toEqual({ key: "allocation", label: "자녀 (아들) ✓", tone: "emerald" });
    // 후순위 형도 같다 — 아들이 상속을 포기하면 ✓
    expect(resolveDebtBadges(debt("h-bro"), [...heirs, BROTHER])[0]).toEqual({ key: "allocation", label: "형제자매 (형) △", tone: "amber" });
    expect(resolveDebtBadges(debt("h-bro"), [{ ...SON, isHeir: false }, BROTHER])[0]).toEqual({ key: "allocation", label: "형제자매 (형) ✓", tone: "emerald" });
  });
});
