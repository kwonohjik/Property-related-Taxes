/**
 * §63②3호 신주 — 배당차액 자동 산출 박스 (시행규칙 §18②)
 * 값은 엔진 함수 결과 그대로 — 화면이 재계산하지 않는다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { ListedStockCapitalIncreaseDividendBox } from "@/components/calc/inheritance/listed-stock/ListedStockCapitalIncreaseDividendBox";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const ITEM = {
  id: "ls-1",
  category: "listed_stock",
  name: "증자 신주",
  isCapitalIncreaseUnlistedShare: true,
  faceValuePerShare: 5_000,
  priorDividendRate: 0.05,
  dividendFiscalYearStartDate: "2022-01-01",
  dividendBaseDate: "2022-07-01",
} as EstateItem;

afterEach(() => cleanup());

describe("ListedStockCapitalIncreaseDividendBox", () => {
  it("입력이 갖춰지면 ⑫ 250원 · ⑭ 181일 · ⑮ 123원", () => {
    render(<ListedStockCapitalIncreaseDividendBox item={ITEM} />);
    expect(screen.getByTestId("ls-capinc-prior-dividend").textContent).toBe("250원");
    expect(screen.getByTestId("ls-capinc-days").textContent).toBe("181일");
    expect(screen.getByTestId("ls-capinc-dividend-diff").textContent).toBe("123원");
  });

  it("사업연도개시일이 없으면 값을 만들지 않고 모자란 입력을 안내한다", () => {
    render(<ListedStockCapitalIncreaseDividendBox item={{ ...ITEM, dividendFiscalYearStartDate: undefined }} />);
    expect(screen.getByTestId("ls-capinc-dividend-pending").textContent).toContain("사업연도개시일");
    expect(screen.queryByTestId("ls-capinc-dividend-diff")).toBeNull();
  });

  it("단서 ON이면 배당차액 제외 안내 (사업연도개시일 없어도)", () => {
    render(
      <ListedStockCapitalIncreaseDividendBox
        item={{ ...ITEM, dividendFiscalYearStartDate: undefined, dividendBaseDateSameAsListed: true }}
      />,
    );
    expect(screen.getByTestId("ls-capinc-dividend-diff").textContent).toContain("차감하지 않습니다");
    expect(screen.queryByTestId("ls-capinc-dividend-pending")).toBeNull();
  });
});
