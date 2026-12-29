/**
 * 동거주택의 상속주택가액은 상속재산 평가액이다 — 임대차가 있으면 §61⑤ 임대료환산가액과 비교한 큰 금액.
 */
import { describe, expect, it } from "vitest";
import { deriveCohabitHouseStdPrice } from "@/lib/calc/inheritance-deduction-suggest";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const house = {
  id: "h",
  category: "real_estate_apartment",
  name: "임대 중인 아파트",
  standardPrice: 500_000_000,
  leaseDeposit: 300_000_000,
  monthlyRent: 3_000_000,
  isCohabitantHouse: true,
} as EstateItem;

describe("동거주택 — 임대 중인 주택의 가액", () => {
  it("환산가액 3,600만/12% + 보증금 3억 = 6억", () => {
    expect(deriveCohabitHouseStdPrice([house], [] as Heir[], "2026-06-01").value).toBe(600_000_000);
  });

  it("임대차가 없으면 기준시가 그대로", () => {
    const plain = { ...house, leaseDeposit: 0, monthlyRent: 0 };
    expect(deriveCohabitHouseStdPrice([plain], [] as Heir[], "2026-06-01").value).toBe(500_000_000);
  });
});
