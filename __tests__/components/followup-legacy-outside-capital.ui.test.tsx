/**
 * @vitest-environment jsdom
 *
 * 다주택 중과 리뷰 후속 — 옛 세대 단위 §155⑧ 값의 ⑤: 해소일이 없으면 삭제 버튼이 있는 안내가 뜬다(⑧이 막는 값을 화면에서 없앨 수 있다).
 * 본문 · ⑧ · ⑫ 짝은 `__tests__/api/transfer.route.followup-legacy-outside-capital.anchor.test.ts`.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { mkForm, row, blockedFields } from "../api/_helpers/sr1225-card-only-forms";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const form = (resolvedDate: string) =>
  mkForm({
    houses: [row("h1")],
    form: { unavoidableOutsideCapitalSpecial: true, unavoidableOutsideCapitalReason: "work", unavoidableOutsideCapitalResolvedDate: resolvedDate },
  });

describe("옛 §155⑧ 선언 안내", () => {
  it("해소일이 없으면 삭제 버튼이 있고, 누르면 세대 단위 값을 지운다", () => {
    const onChange = vi.fn();
    render(<Step4 form={form("")} onChange={onChange} />);
    fireEvent.click(screen.getByTestId("legacy-outside-capital-remove"));
    expect(onChange).toHaveBeenLastCalledWith({ unavoidableOutsideCapitalSpecial: false, unavoidableOutsideCapitalResolvedDate: "" });
  });
  it("대조 — 해소일이 있으면 안내가 없다", () => {
    render(<Step4 form={form("2025-01-01")} onChange={() => {}} />);
    expect(screen.queryByTestId("legacy-outside-capital-remove")).toBeNull();
  });
});

describe("미지정 특례 사실 카드 — 계산에 대한 설명", () => {
  const text = () => screen.getByTestId("one-house-legacy-unassigned").textContent;
  it("해소일이 없으면 저장 당시 값으로 계산한다고 적지 않는다", () => {
    render(<Step4 form={form("")} onChange={() => {}} />);
    expect(text()).not.toContain("저장 당시와 같은 값으로");
    expect(text()).toContain("정리해야 계산됩니다");
  });
  it("대조 — 해소일이 있으면 저장 당시 값으로 계산한다", () => {
    render(<Step4 form={form("2025-01-01")} onChange={() => {}} />);
    expect(text()).toContain("저장 당시와 같은 값으로");
  });
});

/** 분양권 양도는 세대 주택 수 1채에서 보유 주택 목록이 닫힌다 — ⑧이 가리키는 삭제 안내는 그때도 있어야 한다. */
describe("분양권 양도 — 세대 주택 수 1채의 옛 §155⑧ 선언", () => {
  const presaleForm = (resolvedDate: string) =>
    mkForm({
      asset: { assetKind: "presale_right" },
      form: { unavoidableOutsideCapitalSpecial: true, unavoidableOutsideCapitalReason: "work", unavoidableOutsideCapitalResolvedDate: resolvedDate },
    });
  it("⑧이 막는 상태에서 삭제 버튼이 있다", () => {
    const f = presaleForm("");
    expect(f.householdHousingCount).toBe("1");
    expect(blockedFields(f)).toContain("unavoidableOutsideCapitalSpecial");
    render(<Step4 form={f} onChange={() => {}} />);
    expect(screen.getByTestId("legacy-outside-capital-remove")).not.toBeNull();
  });
  it("대조 — 해소일이 있으면 ⑧도 안내도 없다", () => {
    const f = presaleForm("2025-01-01");
    expect(blockedFields(f)).not.toContain("unavoidableOutsideCapitalSpecial");
    render(<Step4 form={f} onChange={() => {}} />);
    expect(screen.queryByTestId("legacy-outside-capital-remove")).toBeNull();
  });
});
