/**
 * anchor — 겸용주택 × 다주택 중과(§104⑦)의 화면 고지 두 건 (계획서 `docs/02-design/features/mixed-use-commercial-land-nbl-and-surcharge.plan.md` §5-4 · PR-M2)
 *
 * 세액은 바꾸지 않는다 — 표시만 더한다. 세액은 `mixed-use-nbl-unit-surcharge.anchor.test.ts`(PR-M0 손계산)가 고정한다.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | G2-1 | 1동 1000㎡ · 2주택 중과 · §104⑤ 1호 채택 | 산식에 «중과를 적용한 2호와 비교했으나 1호 채택»이 있다(2주택·3주택이 같은 세액인 이유) |
 * | G2-2 | 같은 사실 · 중과 없음 | 중과 문구 없음(비사업용토지 문구만) |
 * | G2-3 | 2호 채택(1구 1000㎡) | 1호 채택 문구가 없다(채택 분기 짝) |
 * | G4-1 | 1구 · 중과 | 1구 고지에 «중과는 주택 부분에만 · 상가 한도 이내 토지분은 중과 없음 · 확인 필요» |
 * | G4-2 | 1구 · 중과 없음 | 1구 고지는 그대로, 중과 문구 없음 |
 * | G4-3 | 1구 · 중과 유예일 | 중과 문구 없음(적용 안 됨) |
 * | G4-4 | 1동 · 중과 | 1구 고지 자체가 없다(경로 짝) |
 */
import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { calcMixedUseTransferTaxIdN as calc } from "../tax-engine/_helpers/mixed-use-identity-std";
import { makeMockRatesWithHouseEngine, makeHouseInfo } from "../tax-engine/_helpers/mock-rates";
import { MixedUseTotalTaxSection } from "@/components/calc/results/mixed-use/MixedUseTotalTaxSection";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

afterEach(cleanup);

const D = (s: string) => new Date(s);
const AFTER = D("2026-06-01");
const rates = makeMockRatesWithHouseEngine();

function ratesWithSuspension() {
  const m = makeMockRatesWithHouseEngine();
  const rec = m.get("transfer:surcharge:_default") as unknown as Record<string, unknown>;
  m.set("transfer:surcharge:_default", {
    ...rec,
    specialRules: { surcharge_suspended: true, suspended_types: ["multi_house_2", "multi_house_3plus"], suspended_until: "2026-05-09" },
  } as never);
  return m;
}

const multiHouse = (extra: number) =>
  ({
    houses: [makeHouseInfo("selling", { acquisitionDate: D("2021-06-01") }), ...Array.from({ length: extra }, (_, i) => makeHouseInfo(`h${i + 2}`, { acquisitionDate: D("2015-03-01") }))],
    sellingHouseId: "selling",
    presaleRights: [],
    isOneHousehold: true,
    isRegulatedArea: true,
  }) as NonNullable<MixedUseAssetInput["multiHouse"]>;

const asset = (over: Partial<MixedUseAssetInput>): MixedUseAssetInput => ({
  isMixedUseHouse: true, residentialFloorArea: 150, nonResidentialFloorArea: 100, buildingFootprintArea: 100, totalLandArea: 1000,
  landAcquisitionDate: D("2021-06-01"), buildingAcquisitionDate: D("2021-06-01"),
  transferStandardPrice: { housingPrice: 500_000_000, commercialBuildingPrice: 100_000_000, landPricePerSqm: 1_000_000 },
  acquisitionStandardPrice: { housingPrice: 350_000_000, commercialBuildingPrice: 80_000_000, landPricePerSqm: 750_000 },
  residencePeriodYears: 3, isMetropolitanArea: true, zoneType: "residential", isOneHouseExempt: false, ...over,
});
const run = (over: Partial<MixedUseAssetInput>, td = AFTER, r = rates) => calc(1_000_000_000, td, asset(over), r);

/** 총 세액 섹션이 그리는 글자 — 산식 행은 펼친 상태여야 보인다. */
const totalText = (r: ReturnType<typeof run>) =>
  render(<MixedUseTotalTaxSection breakdown={r as never} open onToggle={() => {}} />).container.textContent ?? "";

const NOTICE_HEAD = "다주택 중과(「소득세법」 제104조 제7항)는 주택 부분";
const CLAUSE1_SURCHARGE = "주택분에 다주택 중과(§104⑦, 누진세율 + 20%p)를 적용";
const CLAUSE1_ADOPTED = "합산 누진(1호)이 더 커서 1호가 채택되었습니다";
const gu = (w: string[]) => w.filter((x) => x.includes("1구의 건물이고"));

describe("G-2 — 1호 채택 칸의 산식에 중과 비교가 보인다", () => {
  it("G2-1 1동 1000㎡ · 2주택 · 3주택 모두 1호 채택 — 중과를 적용한 2호와 비교했으나 1호가 채택됐다고 적는다", () => {
    for (const extra of [1, 2]) {
      const r = run({ buildingUnit: "dong", multiHouse: multiHouse(extra) });
      expect(r.total.rateBasis).toBe("progressive");
      expect(r.total.surchargeAddon).toBeCloseTo(extra === 1 ? 0.2 : 0.3, 10);
      const t = totalText(r);
      expect(t).toContain(extra === 1 ? CLAUSE1_SURCHARGE : CLAUSE1_SURCHARGE.replace("20%p", "30%p"));
      expect(t).toContain(CLAUSE1_ADOPTED);
    }
  });

  it("G2-2 같은 사실에 중과가 없으면 중과 문구가 없다", () => {
    const r = run({ buildingUnit: "dong" });
    expect(r.total.surchargeAddon).toBeUndefined();
    const t = totalText(r);
    expect(t).not.toContain("다주택 중과(§104⑦");
  });

  it("G2-3 2호가 채택되는 칸(1구 1000㎡)은 1호 채택 문구가 없다", () => {
    const r = run({ buildingUnit: "gu", multiHouse: multiHouse(1) });
    expect(r.total.rateBasis).toBe("clause2");
    expect(totalText(r)).not.toContain(CLAUSE1_ADOPTED);
  });
});

describe("G-4 — 1구 고지에 중과 범위를 한 줄 더한다", () => {
  it("G4-1 1구 · 중과 — 주택 부분에만 적용 · 상가 한도 이내 토지분은 중과 없음 · 확인 필요", () => {
    const [n] = gu(run({ buildingUnit: "gu", multiHouse: multiHouse(1) }).warnings);
    expect(n).toContain(NOTICE_HEAD);
    expect(n).toContain("기준면적 이내 부분은 중과 없이 계산");
    expect(n).toContain("(확인 필요)");
  });

  it("G4-2 1구 · 중과 없음 — 1구 고지는 그대로, 중과 문구 없음", () => {
    const w = gu(run({ buildingUnit: "gu" }).warnings);
    expect(w).toHaveLength(1);
    expect(w[0]).not.toContain("다주택 중과");
  });

  it("G4-3 1구 · 중과 유예일(2026-05-09) — 적용이 없으니 문구도 없다", () => {
    const w = gu(run({ buildingUnit: "gu", multiHouse: multiHouse(1) }, D("2026-05-09"), ratesWithSuspension()).warnings);
    expect(w).toHaveLength(1);
    expect(w[0]).not.toContain("다주택 중과");
  });

  it("G4-4 1동 · 중과 — 1구 고지 자체가 없다", () => {
    expect(gu(run({ buildingUnit: "dong", multiHouse: multiHouse(1) }).warnings)).toHaveLength(0);
  });
});
