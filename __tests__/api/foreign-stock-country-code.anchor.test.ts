/** 국외주식 발행국가 — 화면 선택지의 값은 「기타」(OTHER)까지 모두 ⑫를 통과해야 한다 */
import { describe, expect, it } from "vitest";
import { COUNTRY_OPTIONS } from "@/components/calc/foreign/foreign-options";
import { foreignStockInputSchema } from "@/lib/api/stock-transfer-foreign-schema";

describe("국외주식 countryCode", () => {
  it.each(COUNTRY_OPTIONS.map((o) => o.value).filter(Boolean))("선택지 %s 통과", (value) => {
    expect(foreignStockInputSchema.shape.countryCode.safeParse(value).success).toBe(true);
  });
  it("빈 값은 거부", () => {
    expect(foreignStockInputSchema.shape.countryCode.safeParse("").success).toBe(false);
  });
});
