/**
 * 별지 5호 「상호」·평가조서 ① 법인명 — 자동조회는 종목명만 채우고, companyName은 사용자가 적은 값만 갖는다.
 * 결함(2027-01-01): 자동조회가 종목명을 companyName에 복사해, 종목명을 고치면 옛 이름이 남고 직접 적은 법인명이 덮였다.
 */
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { ListedStockSecurityInfoSection } from "@/components/calc/inheritance/listed-stock/ListedStockSecurityInfoSection";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation/listed-stock";
import { generateListedStockBesshiPdfFilename } from "@/lib/pdf/ListedStockBesshiPdfDocument";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const stock = (extra: Partial<EstateItem> = {}): EstateItem => ({
  id: "s", category: "listed_stock", name: "테스트사", listedStockCode: "005930", listedStockShares: 10,
  listedStockAvgPrice: 1000, ...extra,
});

describe("종목코드를 직접 바꾸면 법인명을 지운다", () => {
  /** 코드 칸에 차례로 친 뒤의 법인명 */
  const typed = (values: string[]) => {
    const initial = stock({ companyName: "에이" });
    let latest = initial;
    function Harness() {
      const [item, setItem] = useState(initial);
      const update = (p: Partial<EstateItem>) => {
        latest = { ...latest, ...p };
        setItem(latest);
      };
      return <ListedStockSecurityInfoSection item={item} onUpdate={update} />;
    }
    const { getByTestId } = render(<Harness />);
    for (const value of values) fireEvent.change(getByTestId("ls-security-info-code"), { target: { value } });
    return latest.companyName;
  };

  it("다른 6자리 코드가 완성되면 지운다", () => {
    expect(typed(["00593", "0059", "00066", "000660"])).toBeUndefined();
  });

  it("같은 코드를 다시 치면 남는다", () => {
    expect(typed(["00593", "005930"])).toBe("에이");
    cleanup();
    expect(typed(["0", "00", "005", "0059", "00593", "005930"])).toBe("에이");
  });
});

describe("법인명이 비면 종목명이 출력된다", () => {
  const cover = (item: EstateItem) =>
    evaluateListedStock(item, { valuationDate: "2026-02-10" } as never).besshiData?.page1.companyName;

  it("갑지 ① — 적은 법인명이 우선", () => {
    expect(cover(stock())).toBe("테스트사");
    expect(cover(stock({ companyName: "정식법인" }))).toBe("정식법인");
  });

  it("PDF 파일명 — 법인명 → 종목명 → 코드", () => {
    expect(generateListedStockBesshiPdfFilename(stock())).toContain("테스트사");
    expect(generateListedStockBesshiPdfFilename(stock({ companyName: "정식법인" }))).toContain("정식법인");
    expect(generateListedStockBesshiPdfFilename(stock({ name: "" }))).toContain("005930");
  });
});
