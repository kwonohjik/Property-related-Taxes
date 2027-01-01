/**
 * `INVALID_INPUT` 400은 같은 문장을 `message`와 `fieldErrors[path]`에 함께 싣는다
 * (`lib/api/tax-error-response.ts`). 화면에 두 번, 그것도 라벨 없는 와이어 경로를 붙여 내지 않는다.
 */
import { describe, expect, it } from "vitest";
import { formatFieldErrors } from "@/lib/calc/transfer-tax-error-format";
import { REDEV_LAND_SETTLEMENT_MESSAGE } from "@/lib/calc/redev-settlement-window";

describe("formatFieldErrors — 대표 문구와 같은 필드 문구", () => {
  it("다시 붙이지 않는다 — 와이어 경로도 나오지 않는다", () => {
    const out = formatFieldErrors(
      { "redevelopment.settlementSaleDate": [REDEV_LAND_SETTLEMENT_MESSAGE] },
      REDEV_LAND_SETTLEMENT_MESSAGE,
    );
    expect(out).toBe(REDEV_LAND_SETTLEMENT_MESSAGE);
  });

  it("대표 문구와 다른 필드 문구는 그대로 붙인다", () => {
    const out = formatFieldErrors(
      { transferDate: ["Required"], transferPrice: ["입력값이 올바르지 않습니다"] },
      "입력값이 올바르지 않습니다",
    );
    expect(out).toBe("입력값이 올바르지 않습니다\n• 양도일자: 필수 입력입니다");
  });
});
