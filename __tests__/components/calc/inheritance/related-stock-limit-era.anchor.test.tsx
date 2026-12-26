/**
 * N-28 — 공익법인 주식 한도 유형 선택지가 상속개시일·신고기한으로 갈린다 (상증법 §16②, 법률 제17654호 부칙 §3·§5).
 * 상속개시일 배선(ExemptionChecklist · computeInheritanceSummary)도 여기서 지킨다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { RelatedStockLimitInput } from "@/components/calc/exemption/RelatedStockLimitInput";
import { ExemptionChecklist } from "@/components/calc/exemption/ExemptionChecklist";
import { computeInheritanceSummary } from "@/lib/stores/inheritance-summary";
import { INITIAL_FORM, type FormState } from "@/components/calc/inheritance/shared";
import type { ExemptionCheckedItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const item = (over: Partial<ExemptionCheckedItem> = {}): ExemptionCheckedItem => ({
  ruleId: "inh_public_interest",
  claimedAmount: 1_000_000_000,
  publicInterestType: "general",
  relatedStockDonatedShares: 10_000,
  relatedStockTotalShares: 100_000,
  relatedStockValuePerShare: 100_000,
  ...over,
});
const values = () => screen.queryAllByRole("radio").map((r) => (r as HTMLInputElement).value);

afterEach(cleanup);

describe("공익법인 유형 선택지의 시기", () => {
  it("2005 상속 — 종전 5%만, 저장돼 있던 일반(10%)은 5%로 미리보고 알린다", () => {
    render(<RelatedStockLimitInput item={item()} onPatch={() => {}} opening={{ deathDate: "2005-06-01" }} />);
    expect(values()).toEqual(["legacy_general"]);
    expect(screen.getByTestId("pi-excess-preview").textContent).toContain("5,000주");
    expect(screen.getByTestId("pi-era-notice").textContent).toContain("5%");
  });

  it("2021 상속 — 유형보다 사업연도를 먼저 묻는다", () => {
    render(<RelatedStockLimitInput item={item()} onPatch={() => {}} opening={{ deathDate: "2021-06-01" }} />);
    expect(values()).toEqual(["before_2021", "from_2021"]);
    expect(screen.getByTestId("pi-era-notice").textContent).toContain("사업연도");
  });

  it("2026 상속 — 현행 4개, 안내 없음", () => {
    render(<RelatedStockLimitInput item={item()} onPatch={() => {}} opening={{ deathDate: "2026-06-01" }} />);
    expect(values()).toEqual(["general", "charity_no_voting", "mutual_investment_restricted", "art48_11_unmet"]);
    expect(screen.queryByTestId("pi-era-notice")).toBeNull();
  });

  it("2019 상속에서 토글을 켜면 종전 5% 유형으로 시작한다", () => {
    const onPatch = vi.fn();
    render(<RelatedStockLimitInput item={item({ publicInterestType: undefined })} onPatch={onPatch} opening={{ deathDate: "2019-06-01" }} />);
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(onPatch).toHaveBeenCalledWith({ publicInterestType: "legacy_general" });
  });
});

describe("상속개시일 배선", () => {
  it("ExemptionChecklist → 주식 한도 입력: 2005 상속은 종전 5%, 비거주자 2020년 5월은 사업연도부터", () => {
    const { rerender } = render(
      <ExemptionChecklist category="inheritance" value={[item()]} onChange={() => {}} opening={{ deathDate: "2005-06-01" }} />,
    );
    expect(values()).toEqual(["legacy_general"]);
    rerender(
      <ExemptionChecklist
        category="inheritance"
        value={[item()]}
        onChange={() => {}}
        opening={{ deathDate: "2020-05-01", decedentType: "non_resident" }}
      />,
    );
    expect(values()).toEqual(["before_2021", "from_2021"]);
  });

  it("computeInheritanceSummary — 사이드바 과세가액이 상속개시일·거주 구분의 비율을 쓴다", () => {
    const form = (over: Partial<FormState>): FormState => ({
      ...INITIAL_FORM,
      deathDate: "2026-06-10",
      estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 6_000_000_000 }],
      exemptionItems: [item()],
      ...over,
    });
    const taxable = (over: Partial<FormState>) => computeInheritanceSummary(form(over), null).taxableEstateValue;
    const fromNewYear = [item({ relatedStockBusinessYear: "from_2021" })];
    // 10% 출연: 현행 10%면 10억 전액 불산입, 종전 5%면 5억만 — 과세가액이 5억 크다
    expect(taxable({ deathDate: "2005-06-01" }) - taxable({})).toBe(500_000_000);
    expect(taxable({ deathDate: "2020-05-01" }) - taxable({})).toBe(500_000_000);
    const d = "2020-05-01";
    // 비거주자는 장례비(최소 500만원)를 빼지 않아(§14②) 그만큼 크다 — 한도 비율은 거주자 현행과 같다
    expect(taxable({ deathDate: d, decedentType: "non_resident", exemptionItems: fromNewYear })).toBe(taxable({}) + 5_000_000);
    expect(taxable({ deathDate: d, foreignAddressHeir: "all", exemptionItems: fromNewYear })).toBe(taxable({}));
  });
});
