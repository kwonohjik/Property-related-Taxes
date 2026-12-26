/**
 * SR1225-51 (결정 Q-29) — 겸용주택도 토지 · 건물 취득일 중 하나만 위기 취득 기간(2009.3.16.~2012.12.31.) 안이면 확인 필요를 단다.
 * 주택분 판정일은 지금처럼 건물 취득일이다(세액 불변). 명부 없는 fallback(2주택 · 조정대상지역)으로 중과 대상인 시료.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calcMixedUseTransferTax } from "../_helpers/mixed-use-identity-std";
import { makeMockRatesWithHouseEngine } from "../_helpers/mock-rates";
import { mixedUseCase14 } from "../_helpers/mixed-use-fixture";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const SPLIT = "토지와 건물의 취득일 중 하나만 위기 취득 기간(2009.3.16.~2012.12.31.)에 있습니다";

function run(over: Partial<MixedUseAssetInput> = {}) {
  return calcMixedUseTransferTax(
    3_000_000_000,
    D("2026-06-01"),
    { ...mixedUseCase14(), isOneHouseExempt: false, surchargeFallback: { isRegulatedArea: true, householdHousingCount: 2 }, ...over },
    makeMockRatesWithHouseEngine(),
  );
}
const has = (r: ReturnType<typeof run>) => (r.warnings ?? []).filter((w: string) => w.includes(SPLIT)).length;

describe("SR1225-51 겸용 — 토지 · 건물 취득일 중 하나만 기간 안", () => {
  it("F2-51-4: 건물 2010-06-01(기간 안) · 토지 2005-01-01 → 고지 1", () => {
    const r = run({ buildingAcquisitionDate: D("2010-06-01"), landAcquisitionDate: D("2005-01-01") });
    expect(has(r)).toBe(1);
  });
  it("F2-51-4 대조: 토지 · 건물 같은 날(2010-06-01) → 고지 없음", () => {
    expect(has(run({ buildingAcquisitionDate: D("2010-06-01"), landAcquisitionDate: D("2010-06-01") }))).toBe(0);
  });
  it("F2-51-4 대조: 둘 다 기간 밖(2005 · 2014) → 고지 없음", () => {
    expect(has(run({ buildingAcquisitionDate: D("2014-06-01"), landAcquisitionDate: D("2005-01-01") }))).toBe(0);
  });
});
