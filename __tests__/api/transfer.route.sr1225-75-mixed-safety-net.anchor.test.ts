/**
 * SR1225-75 · 76 · 77 — 겸용주택 다주택 중과의 안전망. 고치기 전에도 맞던 값을 고정한다(세액 변경 없음).
 *
 * 75: 단기세율(「소득세법」 제104조①2호)이 이긴 겸용의 지방소득세. 「지방세법」 제103조의3⑩ 후단의 비교(누진 + 중과 ↔ 단기)를 빼면 78,006,684원이 된다.
 * 76: 완화 주택 「모름」일 때 본세와 병기(완화 적용 시 값)의 지방소득세.
 * 77: 명부 없이 주택 수만 보낸 API 요청에서 증여자 세대 사실이 겸용에도 닿는다(위기 취득 특례 · 화면 경로로는 만들 수 없다).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { LAND, MIX, count, mkForm, run } from "./_helpers/sr1225-mixed-forms";
import { card } from "./_helpers/sr1225-card-only-forms";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

describe("SR1225-75 보유 1년 이상 2년 미만 — 주택 단기세율이 중과보다 크다", () => {
  it.each([
    ["2024-12-10", "2026-06-10", ""],
    ["2025-12-10", "2027-06-10", "yes"], // 완화 주택이어도 단기세율은 그대로다
  ])("%s 취득 · %s 양도", async (acquisitionDate, transferDate, surchargeReliefHouse) => {
    const r = await run(mkForm({ assets: [MIX({ acquisitionDate, surchargeReliefHouse })], transferDate }));
    expect(r.tax).toBe(796_278_952);
    expect(r.localTax).toBe(79_627_895);
  });
});

describe("SR1225-76 완화 주택 「모름」", () => {
  it("본세는 완화 없이, 병기는 완화를 적용한 결정세액·지방소득세·합계", async () => {
    const r = await run(mkForm({ assets: [MIX({ surchargeReliefHouse: "unknown" })] }));
    expect(r.tax).toBe(705_060_744);
    expect(r.localTax).toBe(70_506_074);
    expect(r.result.surchargeReliefReference).toMatchObject({ determinedTax: 557_101_530, localIncomeTax: 70_506_074, totalTax: 627_607_604 });
  });
});

describe("SR1225-77 명부 없는 요청 — 2010-06-15 증여 취득", () => {
  it.each([
    ["same", 632_871_637],
    ["separate", 490_684_180],
  ])("증여자와 %s 세대", async (household, want) => {
    const f = mkForm({ assets: [MIX({ acquisitionCause: "gift", acquisitionDate: "2010-06-15", giftSameHousehold: "no" })] });
    const r = await run(f, (b) => {
      delete b.houses;
      delete b.sellingHouseId;
      b.householdHousingCount = 2;
      b.giftDonorHouseholdAtGift = household;
    });
    expect(r.tax).toBe(want);
  });
});

/** 장기임대주택 카드만 적고 명부가 빈 세대 — 전송 단계가 양도 주택 행을 만들어 겸용 판정이 명부 세대와 같게 돈다 */
describe("SR1225-22 카드만 적은 세대 — 겸용 기준시가 판정", () => {
  const SMALL = { mixedTransferHousingPrice: "50000000", mixedTransferCommercialBuildingPrice: "10000000", mixedTransferLandPricePerSqm: "100000" };
  it.each([
    ["단건", []],
    ["함께 양도", [LAND()]],
  ])("%s", async (_label, more) => {
    const r = await run(mkForm({ assets: [MIX({ ...SMALL, ...card(1) }), ...more], houses: [], form: { sellingHouseExclusion: { redevelopmentZoneAnswer: "no" } } }));
    expect(r.body.houses).toHaveLength(1); // 양도 주택 행만 있다
    expect(r.tax).toBe(445_935_000); // 건물 전체 7,600만원 — 2주택 소형주택(1억원) 배제
    expect(count(r.warnings, "건물 전체(주택분 + 상가분) 기준시가로 판정")).toBe(1);
  });
});
