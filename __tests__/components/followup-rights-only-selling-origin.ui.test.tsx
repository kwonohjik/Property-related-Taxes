/**
 * @vitest-environment jsdom
 *
 * 다주택 중과 리뷰 후속 — 권리만 있는 세대(다른 주택 0채 · 조합원입주권)의 ⑤ 화면에 양도 주택 취득 경위 질문이 뜬다.
 * 계산 · 본문 · ⑧ 짝은 `__tests__/api/transfer.route.followup-rights-only-selling-origin.anchor.test.ts`.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { Step4 } from "@/app/calc/transfer-tax/steps/Step4";
import { mkForm } from "../api/_helpers/sr1225-card-only-forms";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));
afterEach(cleanup);

const RIGHT = { id: "r1", type: "redevelopment_right", acquisitionDate: "2022-03-15", region: "capital", memberOrigin: "successor" };
const form = (rights: Record<string, unknown>[]) =>
  mkForm({
    transferDate: "2026-06-01",
    form: { presaleRights: rights, householdNoPresaleRightsConfirmed: rights.length === 0 },
    asset: { acquisitionDate: "2011-06-01" },
  });

describe("권리만 있는 세대 — Step4 취득 경위 질문", () => {
  it("조합원입주권이 있으면 뜬다", () => {
    render(<Step4 form={form([RIGHT])} onChange={() => {}} />);
    expect(screen.getByTestId("selling-house-origin-original_member_non_house")).not.toBeNull();
  });
  it("대조 — 주택 · 권리가 모두 없으면 뜨지 않는다", () => {
    render(<Step4 form={form([])} onChange={() => {}} />);
    expect(screen.queryByTestId("selling-house-origin-original_member_non_house")).toBeNull();
  });
});
