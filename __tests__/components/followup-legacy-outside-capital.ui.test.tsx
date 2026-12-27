/**
 * @vitest-environment jsdom
 *
 * 다주택 중과 리뷰 후속 — 옛 세대 단위 §155⑧ 값의 ⑤: 해소일이 없으면 삭제 버튼이 있는 안내가 뜬다(⑧이 막는 값을 화면에서 없앨 수 있다).
 * 본문 · ⑧ · ⑫ 짝은 `__tests__/api/transfer.route.followup-legacy-outside-capital.anchor.test.ts`.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { mkForm, row } from "../api/_helpers/sr1225-card-only-forms";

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
