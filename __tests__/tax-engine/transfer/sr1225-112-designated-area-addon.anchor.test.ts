/**
 * SR1225-112 — 2017.8.3.~2018.3.31. 양도 1세대 3주택 이상 주택(주택 + 조합원입주권 합 3 이상 포함)에 구 소득세법 §104④ 1·2호의
 * 지정지역 가산(기본세율 + 10%p)을 계산하지 않는다는 고지(결정 Q-46 — 세액 불변). 경로별로 닿는지 엔진을 직접 불러 확인한다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calcMixedUseTransferTax } from "@/lib/tax-engine/transfer-tax-mixed-use";
import { DESIGNATED_AREA_ADDON_2009_UNSUPPORTED_NOTICE } from "@/lib/tax-engine/transfer-tax-rate-era-notice";
import { DESIGNATED_AREA_ADDON_UNSUPPORTED_NOTICE } from "@/lib/tax-engine/transfer-tax-rate-era-notice";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";
import { mixedUseCase14 } from "../_helpers/mixed-use-fixture";
import { D, mk as redevMk, rates as redevRates } from "../../calc/_helpers/redev-surcharge-engine";

const rates = makeMockRates();
const has = (r: { warnings?: string[] }) => (r.warnings ?? []).filter((w) => w === DESIGNATED_AREA_ADDON_UNSUPPORTED_NOTICE).length;
const right = (id: string, type: "redevelopment_right" | "presale_right") => ({ id, type, acquisitionDate: D("2015-01-01"), region: "capital" });

const general = (over: Partial<TransferTaxInput> = {}) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferDate: D("2017-12-31"), acquisitionDate: D("2010-01-01"),
      transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, isOneHousehold: true, householdHousingCount: 3, ...over,
    } as Partial<TransferTaxInput>),
    rates,
  );

describe("SR1225-112 지정지역 가산 미반영 고지 — 경로", () => {
  it("SR112-2 주택 2 + 조합원입주권 1 → 1건 · 주택 2 + 분양권 1 → 0건", () => {
    expect(has(general({ householdHousingCount: 2, presaleRights: [right("r1", "redevelopment_right")] as never }))).toBe(1);
    expect(has(general({ householdHousingCount: 2, presaleRights: [right("r1", "presale_right")] as never }))).toBe(0);
  });

  it("SR112-3 재개발 완공 아파트 · 3주택 · 2017-12-31 → 1건 (2018-04-01 → 0건)", () => {
    const cell = { acq: "2000-01-01", approval: "2010-01-01", completion: "2014-06-01" };
    expect(has(calculateTransferTax(redevMk("house", { ...cell, transfer: "2017-12-31" }), redevRates))).toBe(1);
    expect(has(calculateTransferTax(redevMk("house", { ...cell, transfer: "2018-04-01" }), redevRates))).toBe(0);
  });

  it("SR112-3 겸용 분리계산은 2022.1.1. 전 양도를 받지 않는다 — 이 구간은 단일 자산(일반 경로)으로 계산하므로 겸용 경로에는 고지를 두지 않는다", () => {
    const r = calcMixedUseTransferTax(1_000_000_000, D("2017-12-31"), mixedUseCase14(), rates);
    expect(r.warnings.join(" ")).toContain("2022.1.1 이전 양도분은 겸용주택 분리계산 범위 외입니다");
    expect(has(r)).toBe(0);
  });

  it("SR112-3 §155⑳ 거주주택 특례 조기 반환 · 3주택 — 고가주택 과세분이 있으면 1건 · 전액 비과세면 0건 · 2018-04-01 → 0건", () => {
    const unit = {
      businessRegistrationDate: D("2011-06-01"), rentalRegistrationDate: D("2011-06-01"), rentalCategory: "long_general" as const,
      rentalAcquisitionType: "purchase" as const, isApartment: false, region: "non-metro" as const, isExcluded918Rule: false,
      standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 60, rentalAutoTermination: false, requirementsConfirmed: true,
    };
    const rhe = (transferPrice: number, td: string) =>
      general({
        transferPrice, transferDate: D(td), acquisitionDate: D("2008-06-01"), residencePeriodMonths: 60,
        rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [unit, unit] },
      });
    const taxed = rhe(1_500_000_000, "2017-12-31");
    expect([taxed.rentalHousingExceptionDetail?.applied, taxed.isExempt, taxed.calculatedTax]).toEqual([true, false, 22_885_000]);
    expect(has(taxed)).toBe(1);
    const exempt = rhe(800_000_000, "2017-12-31");
    expect([exempt.rentalHousingExceptionDetail?.applied, exempt.isExempt]).toEqual([true, true]);
    expect(has(exempt)).toBe(0);
    expect(has(rhe(1_500_000_000, "2018-04-01"))).toBe(0);
  });

  it("양도차손 결과에는 내지 않는다(주택 3 · 2017-12-31)", () => {
    expect(general({ transferPrice: 400_000_000 }).transferGain).toBeLessThan(0);
    expect(has(general({ transferPrice: 400_000_000 }))).toBe(0);
  });
});

/** 구 §104④ 1·2호는 2012.12.31.까지 양도분에도 있었다(법률 제9672호 — 2009.3.16. 이후 양도분부터). 이 구간도 계산하지 않고 알린다. */
describe("지정지역 가산 미반영 고지 — 2009.3.16.~2012.12.31.", () => {
  const old = (r: { warnings?: string[] }) => (r.warnings ?? []).filter((w) => w === DESIGNATED_AREA_ADDON_2009_UNSUPPORTED_NOTICE).length;
  const at = (transferDate: string, householdHousingCount = 3) =>
    general({ transferDate: D(transferDate), acquisitionDate: D("2003-01-01"), householdHousingCount });

  it("경계 — 2009.3.16. · 2012.12.31. 1건 / 2009.3.15. · 2013.1.1. 0건 · 2주택 0건", () => {
    expect([old(at("2009-03-16")), old(at("2012-12-31"))]).toEqual([1, 1]);
    expect([old(at("2009-03-15")), old(at("2013-01-01")), old(at("2011-06-01", 2))]).toEqual([0, 0, 0]);
    expect(has(at("2011-06-01"))).toBe(0);
  });
});
