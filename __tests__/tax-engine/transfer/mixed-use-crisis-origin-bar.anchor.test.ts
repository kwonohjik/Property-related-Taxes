/**
 * anchor: 겸용주택 명부 없는 fallback × 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10) — 단건 fallback과 같은 술어 입력을 싣는다.
 *
 * 종전에는 `mixedSurchargeFallbackFacts`가 경위 사실(취득 원인·동일세대 상속·증여 세대)을 싣지 않아, 같은 세대원 증여·상속 겸용주택이 창(2009.3.16.~2012.12.31.) 안이면
 * 단건은 중과인데 겸용만 특례(기본세율)가 남았다(실측: 같은 세대 증여 겸용 tax 822,114,825 = 일반 취득과 같음 · 창 밖 1,040,219,269).
 * 부정형 단언에는 긍정 짝을 둔다 — 같은 입력에서 경위 칸만 바꿔 대조한다.
 */
import { describe, it, expect } from "vitest";
import { calcMixedUseTransferTaxIdN as calcMixedUseTransferTax } from "../_helpers/mixed-use-identity-std";
import { makeMockRatesWithHouseEngine } from "../_helpers/mock-rates";
import { mixedUseCase14 } from "../_helpers/mixed-use-fixture";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const PRICE = 3_000_000_000;
const BASIS = { giftDate: D("2010-06-01"), donorAcquisitionDate: D("2000-01-01"), householdHoldingStartDate: D("2001-01-01") };

function run(over: Partial<MixedUseAssetInput> = {}) {
  return calcMixedUseTransferTax(
    PRICE,
    D("2026-06-01"),
    {
      ...mixedUseCase14(),
      isOneHouseExempt: false,
      buildingAcquisitionDate: D("2010-06-01"),
      surchargeFallback: { isRegulatedArea: true, householdHousingCount: 2 },
      ...over,
    },
    makeMockRatesWithHouseEngine(),
  );
}
const notices = (r: ReturnType<typeof run>) => (r.warnings ?? []).filter((w: string) => w.includes("집행기준 104-0-10"));
const BASE = run();

describe("겸용 fallback — 같은 세대원 증여·상속(창 안)이면 특례 세율을 적용하지 않는다", () => {
  it("[M-0] 대조군: 일반 취득(창 안)은 특례 — 창 밖(2013-06-01)보다 세액이 낮다", () => {
    expect(notices(BASE)).toEqual([]);
    expect(BASE.total.transferTax).toBeLessThan(run({ buildingAcquisitionDate: D("2013-06-01") }).total.transferTax);
  });

  it("[M-1] 증여 + 계속 같은 세대 → 중과(세액 증가) · 안내 1건(조심 3건 · 예규 1227)", () => {
    const r = run({ acquisitionCause: "gift", giftHouseholdBasis: { ...BASIS, continuousSameHousehold: true } });
    expect(r.total.transferTax).toBeGreaterThan(BASE.total.transferTax);
    expect(notices(r)).toHaveLength(1);
    expect(notices(r)[0]).toContain("조심 2025서0110");
    expect(notices(r)[0]).toContain("조세법령운용과-1227");
  });

  it("[M-2] 증여 + 당시 같은 세대 후 분리(same) → 중과 · separate는 특례 유지(짝) · unknown은 모름 고지", () => {
    const sep = { acquisitionCause: "gift" as const, giftHouseholdBasis: { ...BASIS, continuousSameHousehold: false } };
    expect(run({ ...sep, giftDonorHouseholdAtGift: "same" }).total.transferTax).toBeGreaterThan(BASE.total.transferTax);
    const separate = run({ ...sep, giftDonorHouseholdAtGift: "separate" });
    expect(separate.total.transferTax).toBe(BASE.total.transferTax);
    expect(notices(separate)).toEqual([]);
    const unknown = run({ ...sep, giftDonorHouseholdAtGift: "unknown" });
    expect(unknown.total.transferTax).toBeGreaterThan(BASE.total.transferTax);
    expect(notices(unknown)[0]).toContain("(모름)");
  });

  it("[M-3] 동일세대 상속(sameHouseholdInheritance 확인) → 중과 · 별도세대 상속(칸 없음)은 특례 유지(짝)", () => {
    const same = run({ acquisitionCause: "inheritance", sameHouseholdInheritance: { holdingStartDate: D("2001-01-01") } });
    expect(same.total.transferTax).toBeGreaterThan(BASE.total.transferTax);
    expect(notices(same)).toHaveLength(1);
    const separate = run({ acquisitionCause: "inheritance" });
    expect(separate.total.transferTax).toBe(BASE.total.transferTax);
    expect(notices(separate)).toEqual([]);
  });

  it("[M-4] 창 밖(2013-06-01)은 경위 사실이 있어도 안내가 없다(특례 자체가 없다)", () => {
    const r = run({ buildingAcquisitionDate: D("2013-06-01"), acquisitionCause: "gift", giftHouseholdBasis: { ...BASIS, continuousSameHousehold: true } });
    expect(notices(r)).toEqual([]);
    expect(r.total.transferTax).toBe(run({ buildingAcquisitionDate: D("2013-06-01") }).total.transferTax);
  });
});
