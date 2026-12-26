/**
 * 다주택 중과 상세 카드 — 표시 anchor.
 * - SR1225-114 맨 아래 「양도일 기준 조정대상지역」 줄의 근거는 소득세법 §104 ⑦(각 호의 「조정대상지역에 있는 주택」)이다.
 *   §104 ②는 보유기간 기산 규정이라 근거가 아니다.
 * - SR1225-113 「산정 제외 주택」에 내부 행 id(house_타임스탬프)를 내보내지 않는다. 양도 주택은 「양도 주택」,
 *   명부에 있으면 「보유 주택 N (YYYY-MM-DD 취득)」(count-exclusion-house-ref.ts와 같은 표기),
 *   장기임대주택 카드 호(명부에 없음 · id가 「임대주택 N호」)는 「장기임대주택 카드 임대주택 N호」, 그 밖은 「보유 주택」.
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

const excluded = (houseId: string) => ({ houseId, reason: "low_price_local_300" as const, detail: "d" });
const ROSTER = [
  { id: "house_1766612345678", acquisitionDate: "2016-01-01" },
  { id: "h2", acquisitionDate: "2018-05-02" },
];

describe("SR1225-113 산정 제외 주택 이름 — 내부 id를 내보내지 않는다", () => {
  it("SR113-1 명부에 있는 행 → 「보유 주택 N (취득일 취득)」, id 없음", () => {
    const { container } = render(
      <MultiHouseSurchargeDetailCard detail={{ ...base, excludedHouses: [excluded("h2"), excluded("house_1766612345678")] }} houses={ROSTER} />,
    );
    const text = container.textContent ?? "";
    expect(text).toContain("보유 주택 2 (2018-05-02 취득)");
    expect(text).toContain("보유 주택 1 (2016-01-01 취득)");
    expect(text).not.toContain("h2 ");
    expect(text).not.toContain("house_1766612345678");
    expect(text).not.toMatch(/주택 h2/);
  });
  it("SR113-2 명부 없음 → 「보유 주택」 · 양도 주택 → 「양도 주택」", () => {
    const { container } = render(
      <MultiHouseSurchargeDetailCard detail={{ ...base, excludedHouses: [excluded("house_1766612345678"), excluded("selling")] }} />,
    );
    const text = container.textContent ?? "";
    expect(text).not.toContain("house_1766612345678");
    expect(text).not.toContain("selling");
    expect(text).not.toContain("주택 양도 주택");
    const names = Array.from(container.querySelectorAll("[data-testid=surcharge-excluded-house-name]")).map((e) => e.textContent?.trim());
    expect(names).toEqual(["보유 주택", "양도 주택"]);
  });
  it("SR113-3 장기임대주택 카드 호 → 「장기임대주택 카드 임대주택 1호」", () => {
    const { container } = render(
      <MultiHouseSurchargeDetailCard
        detail={{ ...base, excludedHouses: [excluded("임대주택 1호")], cardRentalHouseIds: ["임대주택 1호"] }}
        houses={ROSTER}
      />,
    );
    const names = Array.from(container.querySelectorAll("[data-testid=surcharge-excluded-house-name]")).map((e) => e.textContent?.trim());
    expect(names).toEqual(["장기임대주택 카드 임대주택 1호"]);
  });
});
