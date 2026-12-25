/**
 * 다주택 중과 상세 카드 — 표시 anchor.
 * - SR1225-114 맨 아래 「양도일 기준 조정대상지역」 줄의 근거는 소득세법 §104 ⑦(각 호의 「조정대상지역에 있는 주택」)이다.
 *   §104 ②는 보유기간 기산 규정이라 근거가 아니다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";

afterEach(() => cleanup());

const base = {
  effectiveHouseCount: 3,
  rawHouseCount: 3,
  excludedHouses: [],
  exclusionReasons: [],
  isRegulatedAtTransfer: true,
  warnings: [],
};

describe("SR1225-114 조정대상지역 줄의 근거", () => {
  it("SR114-1 카드 렌더 — §104 ⑦, §104 ② 없음", () => {
    const { container } = render(<MultiHouseSurchargeDetailCard detail={base} />);
    const text = container.textContent ?? "";
    expect(text).toContain(`양도일 기준 조정대상지역: 해당 — ${MULTI_HOUSE.SURCHARGE_RATE}`);
    expect(MULTI_HOUSE.SURCHARGE_RATE).toBe("소득세법 §104 ⑦");
    expect(text).not.toContain("§104 ②");
  });
});
