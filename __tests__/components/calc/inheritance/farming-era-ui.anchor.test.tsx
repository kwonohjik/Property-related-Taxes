/**
 * 영농상속공제 시기 게이트 — 입력 화면 (N-92 조세포탈 칸 · N-94 염전 · N-95 전부 상속 미리보기)
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { FarmingCategorySection } from "@/components/calc/inheritance/FarmingCategorySection";
import { FarmingEligibilitySection } from "@/components/calc/inheritance/FarmingEligibilitySection";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(() => cleanup());

const E = 100_000_000;
const farming: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: true,
  decedentResidenceMet: true,
  heirIsAdult: true,
  heirTwoYearFarming: true,
  heirResidenceMet: true,
};
const HEIRS: Heir[] = [
  { id: "a", relation: "child", name: "갑", birthDate: "1980-01-01" },
  { id: "b", relation: "child", name: "을", birthDate: "1982-01-01" },
];
const land = (over: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "f", category: "real_estate_land", name: "농지", farmingCategory: "farmland", marketValue: 10 * E, ...over }) as EstateItem;

function eligibility(deathDate: string, over: Partial<FarmingInheritanceInput> = {}, items: EstateItem[] = []) {
  return render(
    <FarmingEligibilitySection
      farming={{ ...farming, ...over }}
      estateItems={items}
      heirs={HEIRS}
      deathDate={deathDate}
      onChange={() => {}}
    />,
  );
}

const FRAUD_TITLE = "조세포탈·회계부정 형 확정 (§18의3⑥)";

describe("N-92 조세포탈 칸", () => {
  it("2022-12-31에는 칸이 없고 남은 값도 미리보기에 반영하지 않는다", () => {
    const { container } = eligibility("2022-12-31", { hasTaxFraudConviction: true });
    expect(screen.queryByText(FRAUD_TITLE)).toBeNull();
    expect(container.textContent).not.toContain("§18의3⑥");
    expect(container.textContent).toContain("배제 사유 (§16⑭)");
    expect(container.textContent).toContain("모든 요건 충족");
  });

  it("법인은 2023 전에 §16② 단서만 적는다", () => {
    const { container } = eligibility("2022-12-31", { type: "corporate" });
    expect(container.textContent).toContain("배제 사유 (§16② 단서)");
  });

  it.each(["2023-01-01", ""])("상속개시일 %s 에는 칸이 있다", (deathDate) => {
    eligibility(deathDate);
    expect(screen.queryByText(FRAUD_TITLE)).not.toBeNull();
  });
});

describe("N-95 전부 상속 미리보기", () => {
  const split = [land({ heirAllocations: [{ heirId: "a", amount: 5 * E }, { heirId: "b", amount: 5 * E }] })];
  const INFO = "2016.2.5. 전 상속은 영농상속재산 전부";

  it("2016-02-04는 미충족 사유와 요건 안내가 있다", () => {
    const { container } = eligibility("2016-02-04", { qualifiedHeirIds: ["a"] }, split);
    expect(container.textContent).toContain("자격 미충족");
    expect(container.textContent).toContain("구 상증령 §16①");
    expect(container.textContent).toContain(INFO);
  });

  it("2016-02-05는 없다", () => {
    const { container } = eligibility("2016-02-05", { qualifiedHeirIds: ["a"] }, split);
    expect(container.textContent).not.toContain("구 상증령 §16①");
    expect(container.textContent).not.toContain(INFO);
    expect(container.textContent).toContain("모든 요건 충족");
  });

  it("법인 — 후계자가 있으면 확인 필요 안내만 낸다", () => {
    const stock = land({
      id: "s", category: "listed_stock", farmingCategory: "corporate_stock",
      heirAllocations: [{ heirId: "a", amount: 5 * E }, { heirId: "b", amount: 5 * E }],
    });
    const { container } = eligibility(
      "2016-02-04",
      { type: "corporate", decedentCorporateMet: true, heirCorporateOfficer: true, isDesignatedSuccessor: true, qualifiedHeirIds: ["a", "b"] },
      [stock],
    );
    expect(container.textContent).toContain("모든 요건 충족");
    expect(container.textContent).toContain("확인 필요");
    expect(container.textContent).toContain("상속인 1명");
  });
});

describe("N-94 염전", () => {
  const card = (deathDate: string, over: Partial<EstateItem> = {}) =>
    render(<FarmingCategorySection item={land({ farmingCategory: "salt_field", ...over })} onUpdate={() => {}} deathDate={deathDate} />);
  const saltRadio = () => (screen.getAllByRole("radio") as HTMLInputElement[]).find((r) => r.value === "salt_field")!;
  const BADGE = "2020.2.11. 전 상속 — 염전은 영농상속재산가액에서 제외";

  it.each([{}, { farmingUseStartDate: "2010-01-01" }])("2020-02-10 저장값 %o — 제외 배지만 낸다", (over) => {
    const { container } = card("2020-02-10", over);
    expect(saltRadio().disabled).toBe(true);
    expect(saltRadio().checked).toBe(true);
    expect(container.textContent).toContain(BADGE);
    expect(container.textContent).not.toContain("2년 요건 충족");
    expect(screen.queryByText(/수동 설정/)).toBeNull();
    expect(container.textContent).not.toContain("§16⑤사목 영농상속재산이지만");
  });

  it("2020-02-11은 고를 수 있다", () => {
    const { container } = card("2020-02-11", { farmingUseStartDate: "2010-01-01" });
    expect(saltRadio().disabled).toBe(false);
    expect(container.textContent).not.toContain(BADGE);
    expect(container.textContent).toContain("2년 요건 충족");
    expect(container.textContent).toContain("§16⑤사목 영농상속재산이지만");
  });
});
