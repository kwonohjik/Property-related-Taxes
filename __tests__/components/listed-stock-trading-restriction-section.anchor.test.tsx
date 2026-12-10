/**
 * @vitest-environment jsdom
 *
 * anchor: 상장주식 매매거래정지·관리종목 선언 카드 (상증령 §52의2③ · 상증규 §16의3②)
 *
 * 토글 OFF = 해당 없음(기본), ON이면 구분 2택(기본값 없음). 선택지는 `value`를 본다(__tests__/components/CLAUDE.md).
 * OFF로 돌릴 때 구분 잔존을 같은 patch로 지운다(useEffect 미러링 금지).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen, fireEvent } from "@testing-library/react";
import { ListedStockTradingRestrictionSection } from "@/components/calc/inheritance/listed-stock/ListedStockTradingRestrictionSection";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { radioValues, checkedRadioValue } from "./_helpers/radio-values";

afterEach(cleanup);

const item = (extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "ls1", category: "listed_stock", name: "상장전자", ...extra }) as EstateItem;

const NAME = "ls-trading-restriction-ls1";

describe("§52의2③ 선언 카드", () => {
  it("OFF(기본)면 구분 라디오가 없다", () => {
    const { container } = render(<ListedStockTradingRestrictionSection item={item()} set={() => {}} />);
    expect(screen.getByTestId("ls-trading-restriction-toggle")).toBeTruthy();
    expect(radioValues(container, NAME)).toEqual([]);
  });

  it("ON이면 구분 2택이 값 축으로 열리고 기본 선택이 없다", () => {
    const { container } = render(
      <ListedStockTradingRestrictionSection item={item({ listedStockTradingRestriction: true })} set={() => {}} />,
    );
    expect(radioValues(container, NAME)).toEqual(["exchange_standard", "normal_trading_exception"]);
    expect(checkedRadioValue(container, NAME)).toBeFalsy();
  });

  it("저장된 구분이 선택 상태로 복원된다", () => {
    const { container } = render(
      <ListedStockTradingRestrictionSection
        item={item({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "normal_trading_exception" })}
        set={() => {}}
      />,
    );
    expect(checkedRadioValue(container, NAME)).toBe("normal_trading_exception");
  });

  it("구분을 고르면 값이 patch로 나간다", () => {
    const set = vi.fn();
    render(<ListedStockTradingRestrictionSection item={item({ listedStockTradingRestriction: true })} set={set} />);
    fireEvent.click(screen.getByTestId("ls-trading-restriction-exchange"));
    expect(set).toHaveBeenLastCalledWith({ listedStockTradingRestrictionKind: "exchange_standard" });
  });

  it("토글을 켜면 토글만 true — 구분은 건드리지 않는다(기본값 없음)", () => {
    const set = vi.fn();
    render(<ListedStockTradingRestrictionSection item={item()} set={set} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(set).toHaveBeenLastCalledWith({ listedStockTradingRestriction: true });
  });

  it("토글을 끄면 구분 잔존을 같은 patch로 지운다", () => {
    const set = vi.fn();
    render(
      <ListedStockTradingRestrictionSection
        item={item({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "exchange_standard" })}
        set={set}
      />,
    );
    fireEvent.click(screen.getByRole("switch"));
    expect(set).toHaveBeenLastCalledWith({
      listedStockTradingRestriction: undefined,
      listedStockTradingRestrictionKind: undefined,
    });
  });
});
