/**
 * U-57 — 주식 부담부증여 ④ 예정신고 기한(body.filingDate)
 *
 * 소득세법 §105①3호: 「제1호 및 제2호에도 불구하고 … 부담부증여의 채무액에 해당하는 부분으로서 양도로 보는 경우에는
 * 그 양도일이 속하는 달의 말일부터 3개월」. 종전 ④는 2호(주식 — 반기 말일부터 2개월)로 파생했다.
 * 3호는 법률 제14389호(2017.1.1. 시행) 신설 — 부칙 §15에 따라 그 전 부담부증여는 종전 2호(분기 말일부터 2개월).
 *
 * 엔진은 filingDate를 읽지 않는다 — 세액 불변을 같은 body에 기한만 바꿔 확인한다.
 */
import { describe, it, expect } from "vitest";
import { buildGiftStockBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { addStockRefines, stockTransferInputSchema } from "@/lib/api/stock-transfer-tax-schema";
import { buildEngineInput } from "@/lib/api/stock-transfer-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { coerceDates } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormState } from "@/components/calc/gift-tax-form-shared";

const DATE_FIELDS = ["transferDate", "acquisitionDate", "filingDate", "priorYearEndDate", "listingDate"];

const ITEM = {
  id: "s1",
  name: "삼성전자",
  category: "listed_stock",
  marketValue: 1_500_000_000,
  listedStockShares: 1_000_000,
  assumedDebtForGift: 500_000_000,
  burdenedGiftStockTransferTax: {
    marketType: "kospi",
    acquisitionDate: "2005-03-02",
    acquisitionMode: "actual",
    actualAcquisitionPrice: 500_000_000,
  },
} as unknown as EstateItem;

const due = (giftDate: string) =>
  buildGiftStockBurdenedTransferBody(ITEM, { giftDate } as unknown as FormState).filingDate;

function engineOf(body: Record<string, unknown>) {
  const parsed = addStockRefines(stockTransferInputSchema).safeParse(body);
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.path.join(".")).join(", "));
  return calculateStockTransferTax(buildEngineInput(coerceDates(parsed.data as Record<string, unknown>, DATE_FIELDS)));
}

describe("U-57: §105①3호 — 달의 말일부터 3개월 (2017.1.1. 이후 부담부증여)", () => {
  it.each([
    ["2025-01-15", "2025-04-30"], // 옛 2025-08-31
    ["2025-06-30", "2025-09-30"], // 옛 2025-08-31
    ["2025-07-01", "2025-10-31"], // 옛 2026-02-28
    ["2025-12-15", "2026-03-31"], // 옛 2026-02-28
    ["2023-11-30", "2024-02-29"], // 윤년 2월
    ["2017-01-01", "2017-04-30"], // 3호 시행일 당일
  ])("증여일 %s → %s", (giftDate, expected) => {
    expect(due(giftDate)).toBe(expected);
  });
});

describe("U-57: 2017.1.1. 전 부담부증여 — 부칙 §15 종전 §105①2호(분기 말일부터 2개월)", () => {
  it.each([
    ["2016-12-31", "2017-02-28"],
    ["2016-02-10", "2016-05-31"],
    ["2016-04-01", "2016-08-31"],
    ["2016-09-30", "2016-11-30"],
  ])("증여일 %s → %s", (giftDate, expected) => {
    expect(due(giftDate)).toBe(expected);
  });
});

describe("U-57: 기한값은 세액에 쓰이지 않는다", () => {
  it("같은 body에 기한만 바꿔도 결정세액·지방소득세·경고 동일", () => {
    const body = buildGiftStockBurdenedTransferBody(ITEM, { giftDate: "2025-01-15" } as unknown as FormState);
    const a = engineOf(body);
    const b = engineOf({ ...body, filingDate: "2025-08-31" });
    expect(a.determinedTax).toBeGreaterThan(0);
    expect(a.determinedTax).toBe(b.determinedTax);
    expect(a.finalTax).toBe(b.finalTax);
    expect(a.localIncomeTax).toBe(b.localIncomeTax);
    expect(a.warnings).toEqual(b.warnings);
  });
});
