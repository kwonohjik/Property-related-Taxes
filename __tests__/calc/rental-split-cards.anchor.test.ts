/**
 * 상증령 §50⑧1호 — 같은 필지의 토지·건물을 다른 카드로 입력했을 때 임대료 환산 안내 (2026-12-06 리뷰)
 *
 * 1. 전제 실측: 엔진은 카드마다 환산가액과 그 카드 기준시가를 비교한다 — 나누지 않으면 평가액이 커진다.
 *    이 전제가 바뀌면(엔진이 §50⑧ 안분을 직접 하게 되면) 화면 안내도 다시 봐야 한다.
 * 2. `rentalSplitPeerCards` 판정 — 소재지(PNU → 지번)가 같은 토지↔건물이고 그 묶음에 월 임대료가 있을 때만.
 */
import { describe, it, expect } from "vitest";
import { evaluateAllEstateItems } from "@/lib/tax-engine/property-valuation";
import { rentalSplitPeerCards } from "@/lib/calc/rental-split-cards";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const PNU = "1168010100100010000";
const land = (extra: Partial<EstateItem> = {}): EstateItem => ({
  id: "L",
  category: "real_estate_land",
  name: "상가 토지",
  standardPrice: 300_000_000,
  estateAddress: { pnu: PNU, jibun: "서울특별시 강남구 역삼동 1" },
  ...extra,
});
const building = (extra: Partial<EstateItem> = {}): EstateItem => ({
  id: "B",
  category: "real_estate_building",
  name: "상가 건물",
  standardPrice: 100_000_000,
  estateAddress: { pnu: PNU, jibun: "서울특별시 강남구 역삼동 1" },
  ...extra,
});
/** 월 300만 · 보증금 2억 → 환산가액 = 3,600만 ÷ 12% + 2억 = 5억 */
const RENT = { monthlyRent: 3_000_000, leaseDeposit: 200_000_000 };
const total = (items: EstateItem[]) =>
  evaluateAllEstateItems(items, "2024-06-01").reduce((s, r) => s + r.valuatedAmount, 0);

describe("전제 — 엔진은 §50⑧ 안분을 하지 않는다 (카드별 비교)", () => {
  it("한 카드(건물 + 부수토지)면 환산가액 5억", () => {
    expect(total([building({ appurtenantLandStandardPrice: 300_000_000, ...RENT })])).toBe(500_000_000);
  });
  it("두 카드에 기준시가 비율(3:1)로 나눠 넣으면 5억", () => {
    expect(
      total([
        land({ monthlyRent: 2_250_000, leaseDeposit: 150_000_000 }),
        building({ monthlyRent: 750_000, leaseDeposit: 50_000_000 }),
      ]),
    ).toBe(500_000_000);
  });
  it("나누지 않으면 커진다 — 건물에만 8억 · 토지에만 6억 · 양쪽 전액 10억", () => {
    expect(total([land(), building(RENT)])).toBe(800_000_000);
    expect(total([land(RENT), building()])).toBe(600_000_000);
    expect(total([land(RENT), building(RENT)])).toBe(1_000_000_000);
  });
});

describe("rentalSplitPeerCards — 안내 대상 판정", () => {
  it("같은 PNU 토지·건물, 건물에만 임대료 → 양쪽 카드 모두 상대를 돌려준다", () => {
    const items = [land(), building(RENT)];
    expect(rentalSplitPeerCards(items, 0).map((i) => i.id)).toEqual(["B"]);
    expect(rentalSplitPeerCards(items, 1).map((i) => i.id)).toEqual(["L"]);
  });

  it("임대료 카드가 시가로 평가되면 엔진이 환산하지 않으므로 안내하지 않는다", () => {
    expect(rentalSplitPeerCards([land(), building({ ...RENT, marketValue: 900_000_000 })], 0)).toEqual([]);
  });

  it("임대료가 어느 카드에도 없으면 안내하지 않는다", () => {
    expect(rentalSplitPeerCards([land({ leaseDeposit: 100_000_000 }), building()], 0)).toEqual([]);
  });

  it("PNU가 다르면 다른 부동산 — 안내하지 않는다", () => {
    const other = building({ ...RENT, estateAddress: { pnu: "1168010100100020000", jibun: "서울특별시 강남구 역삼동 1" } });
    expect(rentalSplitPeerCards([land(), other], 0)).toEqual([]);
  });

  it("PNU가 없으면 지번으로 비교한다 (공백 정규화)", () => {
    const l = land({ estateAddress: { jibun: "서울특별시  강남구 역삼동 1 " } });
    const b = building({ ...RENT, estateAddress: { jibun: "서울특별시 강남구 역삼동 1" } });
    expect(rentalSplitPeerCards([l, b], 0).map((i) => i.id)).toEqual(["B"]);
  });

  it("소재지를 검색하지 않은 카드는 판정하지 않는다", () => {
    expect(rentalSplitPeerCards([land({ estateAddress: undefined }), building({ ...RENT, estateAddress: undefined })], 0)).toEqual([]);
  });

  it("같은 종류끼리(토지·토지)와 아파트는 대상이 아니다", () => {
    const land2 = land({ id: "L2", ...RENT });
    expect(rentalSplitPeerCards([land(), land2], 0)).toEqual([]);
    const apt: EstateItem = { ...building(RENT), id: "A", category: "real_estate_apartment" };
    expect(rentalSplitPeerCards([land(), apt], 0)).toEqual([]);
    expect(rentalSplitPeerCards([land(), apt], 1)).toEqual([]);
  });
});
