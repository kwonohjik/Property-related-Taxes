/**
 * 재고주택(`isInventoryHouse`) — 1세대1주택 비과세 주택 수에서만 제외, 중과 주택 수 불변 (집행기준 89-154-5 · 소령 §167의3②3호).
 *
 * | # | 층 | 주장 |
 * |---|---|---|
 * | U-* | leaf `resolveInventoryHouseExclusion` | 개수 무제한 · 양도 행·이미 빠진 행 건너뜀 · 비1세대·입주권 양도 미적용 · `withoutInventoryHouseFlags` |
 * | E-* | 엔진 `calculateTransferTax` | 표지 off(현행) 결과를 먼저 고정하고 on에서 바뀌는 것만 단언. 매트릭스 #1·#3·#4·#5·#6·#8 |
 * | R1-* | 중과 불변 | 중과 쪽 `knownHouseExclusionHouseIds`는 재고 id를 뺀 목록 — 누수하면 15호 ⑥ 의제가 사라진다(뮤테이션 실측). SR1225-45 의제 재판정만 재고 id를 쓴다 |
 * | C-* | §155⑳ 세대 구성 | 비과세는 재고를 「그 밖의 주택」에서 빼고, 중과 쪽(`withoutInventoryHouseFlags`)은 센다 |
 * | M-* | 겸용 경로 | 같은 판정 |
 * | J-* | 판정 메뉴 route | `houseCount.countedForExemption`·`excluded` 명세 |
 * | Z-* | 계산기 route | ⑫ Zod가 표지를 지우지 않고 엔진까지 도달(침묵 stripping 가드) |
 *
 * ⚠️ 세액은 `makeMockRatesWithHouseEngine()` — 정본 세액이 아니다.
 * 매트릭스 #2(12억 초과 + 조정대상지역): 법령상 기대값을 정하지 못해(확인 필요) 값을 고정하지 않는다 — 중과 유형 불변만 단언한다.
 */
import { inventoryDeemedSurchargeNotice } from "@/lib/tax-engine/one-house/overlap-notice";
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { vi } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { resolveExemptionHouseCountExclusions } from "@/lib/tax-engine/transfer-tax-house-exclusion-step";
import { surchargeSlotInput } from "@/lib/tax-engine/transfer-tax-surcharge-house-set";
import { resolveRentalResidenceComposition } from "@/lib/tax-engine/transfer-tax-rental-residence-composition";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import {
  resolveInventoryHouseExclusion,
  withoutInventoryHouseFlags,
} from "@/lib/tax-engine/transfer-inventory-house-exclusion";
import { INVENTORY_HOUSE } from "@/lib/tax-engine/legal-codes";
import { parseLawRef } from "@/lib/utils/law-url";
import { calcMixedUseTransferTaxIdN as calcMixedUseTransferTax } from "../_helpers/mixed-use-identity-std";
import { mixedUseCase14 } from "../_helpers/mixed-use-fixture";
import { baseTransferInput, makeHouseInfo, makeMockRates, makeMockRatesWithHouseEngine } from "../_helpers/mock-rates";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as JUDGMENT } from "@/app/api/calc/one-house-exemption/route";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { buildCaseForm, type RulingCase } from "../../calc/one-house-rulings/harness";
import type { TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

const D = (s: string) => new Date(s);
const GANGNAM = "1168010100";
const NOWON = "1135010500";
const rates = makeMockRatesWithHouseEngine();

type House = NonNullable<TransferTaxInput["houses"]>[number];
const row = (id: string, o: Partial<House> = {}): House =>
  makeHouseInfo(id, { regionCode: GANGNAM, acquisitionDate: D("2020-01-01"), ...o });

/** 양도 주택(`selling`, 2015 취득) + 다른 보유 주택들. 기본: 조정대상지역 · 양도 10억 · 보유·거주 충족. */
function mk(over: Partial<TransferTaxInput>, others: House[], sellAcq = "2015-01-01"): TransferTaxInput {
  const houses = [makeHouseInfo("selling", { regionCode: GANGNAM, acquisitionDate: D(sellAcq) }), ...others];
  return baseTransferInput({
    transferPrice: 1_000_000_000,
    acquisitionPrice: 500_000_000,
    acquisitionDate: D(sellAcq),
    transferDate: D("2026-12-01"),
    residencePeriodMonths: 120,
    isRegulatedArea: true,
    isOneHousehold: true,
    householdHousingCount: houses.length,
    sellingHouseId: "selling",
    houses,
    ...over,
  });
}

describe("U leaf — resolveInventoryHouseExclusion", () => {
  const base = (houses: House[], o: Partial<TransferTaxInput> = {}) =>
    ({ isOneHousehold: true, propertyType: "housing", sellingHouseId: "selling", houses, ...o }) as Parameters<typeof resolveInventoryHouseExclusion>[0];
  const sell = row("selling");

  it("U-1 표지한 행마다 뺀다 — 개수 한도 없음", () => {
    const r = resolveInventoryHouseExclusion(base([sell, row("a", { isInventoryHouse: true }), row("b", { isInventoryHouse: true }), row("c")]), new Set());
    expect(r.excludedHouses).toEqual([{ houseId: "a" }, { houseId: "b" }]);
    expect(r.excludedCount).toBe(2);
  });

  it("U-2 양도 행은 표지가 있어도 건너뛴다 · sellingHouseId 미지정이면 첫 행이 양도 행", () => {
    expect(resolveInventoryHouseExclusion(base([row("selling", { isInventoryHouse: true }), row("a")]), new Set()).excludedCount).toBe(0);
    const noId = resolveInventoryHouseExclusion(base([row("first", { isInventoryHouse: true }), row("a", { isInventoryHouse: true })], { sellingHouseId: undefined }), new Set());
    expect(noId.excludedHouses).toEqual([{ houseId: "a" }]);
  });

  it("U-3 이미 다른 제외로 빠진 행은 건너뛴다 — 한 주택은 한 번만", () => {
    const r = resolveInventoryHouseExclusion(base([sell, row("a", { isInventoryHouse: true }), row("b", { isInventoryHouse: true })]), new Set(["a"]));
    expect(r.excludedHouses).toEqual([{ houseId: "b" }]);
  });

  it("U-4 1세대가 아니면 · 조합원입주권 양도면 적용하지 않는다", () => {
    const h = [sell, row("a", { isInventoryHouse: true })];
    expect(resolveInventoryHouseExclusion(base(h, { isOneHousehold: false }), new Set()).excludedCount).toBe(0);
    expect(resolveInventoryHouseExclusion(base(h, { propertyType: "right_to_move_in" }), new Set()).excludedCount).toBe(0);
  });

  it("U-5 표지 없는 입력·명부 없음은 빈 결과", () => {
    expect(resolveInventoryHouseExclusion(base([sell, row("a")]), new Set()).excludedCount).toBe(0);
    expect(resolveInventoryHouseExclusion(base([]), new Set()).excludedCount).toBe(0);
  });

  it("U-6 withoutInventoryHouseFlags — 표지가 없으면 같은 참조, 있으면 표지만 벗긴다", () => {
    const plain = { houses: [sell, row("a")] };
    expect(withoutInventoryHouseFlags(plain)).toBe(plain);
    const flagged = { houses: [sell, row("a", { isInventoryHouse: true })] };
    const stripped = withoutInventoryHouseFlags(flagged);
    expect(stripped.houses?.map((h) => h.isInventoryHouse)).toEqual([undefined, undefined]);
    expect(flagged.houses[1].isInventoryHouse).toBe(true); // 원본 불변
  });
});

describe("E 엔진 — 표지 off(현행)와 on 대조", () => {
  it("E-1 (#1) 양도 주택 + 재고 1: off=2주택 중과 과세 · on=1세대1주택 비과세, step에 「중과 주택수 불변」", () => {
    const off = calculateTransferTax(mk({}, [row("h1")]), rates);
    expect(off.isExempt).toBe(false);
    expect(off.totalTax).toBe(299_816_000);
    expect(off.multiHouseSurchargeEvaluation?.surchargeType).toBe("multi_house_2");
    const on = calculateTransferTax(mk({}, [row("h1", { isInventoryHouse: true })]), rates);
    expect(on.isExempt).toBe(true);
    expect(on.totalTax).toBe(0);
    const step = on.steps.find((s) => s.label === "재고주택 주택수 제외");
    expect(step?.formula).toContain("주택수 2 → 1");
    expect(step?.formula).toContain("비과세 판정 한정 — 중과 주택수 불변");
    expect(step?.legalBasis).toBe(INVENTORY_HOUSE.EXEMPTION_BASIS);
    expect(off.steps.some((s) => s.label === "재고주택 주택수 제외")).toBe(false);
  });

  it("E-2 (#3·#12) 비과세 요건 미달(보유 6개월)이면 on/off 세액·중과 유형이 같다 — 중과 주택 수 불변", () => {
    const over = { acquisitionDate: D("2026-06-01"), residencePeriodMonths: 6 };
    const off = calculateTransferTax(mk(over, [row("h1")], "2026-06-01"), rates);
    const on = calculateTransferTax(mk(over, [row("h1", { isInventoryHouse: true })], "2026-06-01"), rates);
    expect(off.isExempt).toBe(false);
    expect(on.isExempt).toBe(false);
    expect(on.totalTax).toBe(off.totalTax);
    expect(on.multiHouseSurchargeEvaluation?.surchargeType).toBe("multi_house_2");
    expect(on.multiHouseSurchargeEvaluation).toEqual(off.multiHouseSurchargeEvaluation);
  });

  it("E-3 (#2) 12억 초과 + 조정대상지역 — 법령상 기대값 미확정(확인 필요): 중과 유형만 on/off 불변 단언", () => {
    const off = calculateTransferTax(mk({ transferPrice: 2_000_000_000 }, [row("h1")]), rates);
    const on = calculateTransferTax(mk({ transferPrice: 2_000_000_000 }, [row("h1", { isInventoryHouse: true })]), rates);
    expect(on.multiHouseSurchargeEvaluation?.surchargeType).toBe(off.multiHouseSurchargeEvaluation?.surchargeType);
    expect(on.isPartialExempt).toBe(true); // 주택 수 제외로 1세대1주택 고가주택 안분
  });

  it("E-4 (#4) 일시적 2주택 신규 주택 + 재고: off=3주택 과세 · on=재고 제외 후 2주택 §155① 비과세", () => {
    const tmp = { temporaryTwoHouse: { previousAcquisitionDate: D("2015-01-01"), newAcquisitionDate: D("2025-06-01") } };
    const newHouse = row("h1", { acquisitionDate: D("2025-06-01") });
    const off = calculateTransferTax(mk(tmp, [newHouse, row("h2")]), rates);
    expect(off.isExempt).toBe(false);
    expect(off.totalTax).toBe(354_541_000);
    const on = calculateTransferTax(mk(tmp, [newHouse, row("h2", { isInventoryHouse: true })]), rates);
    expect(on.isExempt).toBe(true);
    expect(on.totalTax).toBe(0);
  });

  it("E-5 (#5) 재고가 양도 주택보다 나중 취득·3년 초과: off=과세 · on=신규 주택으로 읽지 않고 단순 1주택 비과세", () => {
    const later = { acquisitionDate: D("2022-01-01") };
    const off = calculateTransferTax(mk({}, [row("h1", later)]), rates);
    expect(off.isExempt).toBe(false);
    expect(off.totalTax).toBe(299_816_000);
    const on = calculateTransferTax(mk({}, [row("h1", { ...later, isInventoryHouse: true })]), rates);
    expect(on.isExempt).toBe(true);
    expect(on.totalTax).toBe(0);
  });

  it("E-6 (#6) 같은 행이 상속주택(§155②)이면서 재고여도 한 번만 뺀다", () => {
    const inherited = { isInherited: true, inheritedDate: D("2018-01-01"), acquisitionDate: D("2018-01-01"), decedentSameHouseholdAtInheritance: false };
    const input = mk({}, [row("h1", { ...inherited, isInventoryHouse: true })], "2010-01-01");
    const ex = resolveExemptionHouseCountExclusions(input, input.acquisitionDate);
    expect(ex.inheritedExclusion.excludedCount).toBe(1);
    expect(ex.inventoryExclusion.excludedCount).toBe(0);
    expect(ex.exclusionTotal).toBe(1);
  });

  it("E-7 (#8) 재고 2채: off=3주택+ 중과 · on=둘 다 제외되어 비과세", () => {
    const off = calculateTransferTax(mk({}, [row("h1"), row("h2")]), rates);
    expect(off.isExempt).toBe(false);
    expect(off.totalTax).toBe(354_541_000);
    expect(off.multiHouseSurchargeEvaluation?.surchargeType).toBe("multi_house_3plus");
    const on = calculateTransferTax(mk({}, [row("h1", { isInventoryHouse: true }), row("h2", { isInventoryHouse: true })]), rates);
    expect(on.isExempt).toBe(true);
    expect(on.totalTax).toBe(0);
  });

  it("E-8 입주권 양도에는 적용하지 않는다(엔진 게이트 · 확인 필요) · 비1세대에도 적용하지 않는다", () => {
    const rightInput = mk({ propertyType: "right_to_move_in" }, [row("h1", { isInventoryHouse: true })]);
    expect(resolveExemptionHouseCountExclusions(rightInput, rightInput.acquisitionDate).inventoryExclusion.excludedCount).toBe(0);
    const notOne = mk({ isOneHousehold: false }, [row("h1", { isInventoryHouse: true })]);
    expect(resolveExemptionHouseCountExclusions(notOne, notOne.acquisitionDate).inventoryExclusion.excludedCount).toBe(0);
  });
});

describe("R1 중과 불변 — 중과 쪽 제외 id 목록에서 재고 행이 빠진다", () => {
  const inherited = { isInherited: true, inheritedDate: D("2018-01-01"), acquisitionDate: D("2018-01-01"), decedentSameHouseholdAtInheritance: false };

  it("R1-1 비과세 쪽은 재고 id를 포함하고 중과 쪽(ExInventory)은 뺀다", () => {
    const input = mk({}, [row("h1", inherited), row("h2", { isInventoryHouse: true })], "2010-01-01");
    const ex = resolveExemptionHouseCountExclusions(input, input.acquisitionDate);
    expect(ex.knownHouseExclusionHouseIds).toEqual(["h1", "h2"]);
    expect(ex.knownHouseExclusionHouseIdsExInventory).toEqual(["h1"]);
    expect(ex.exclusionTotal).toBe(2);
    expect(ex.specialActExcludedCount).toBe(0); // 조특법 제외·상속 풀에는 들지 않는다
  });

  it("R1-2 surchargeSlotInput(영 §167의10①4호 슬롯)이 받는 제외 id에 재고 행이 없다", () => {
    const input = mk({}, [row("h1", inherited), row("h2", { isInventoryHouse: true })], "2010-01-01");
    const slot = surchargeSlotInput(input, input.acquisitionDate);
    expect(slot.householdHousingCount).toBe(2); // 상속 제외만 반영 — 재고는 중과 주택 수에 산입
    expect(slot.knownHouseExclusionHouseIds).toEqual(["h1"]);
  });

  it("R1-3 15호 ⑥ 문화유산 의제(중과 배제)가 표지 on/off에서 같다 — 재고 id가 새면 「이미 빠진 행」으로 읽혀 의제가 사라진다", () => {
    const run = (inv: boolean) =>
      calculateTransferTax(
        mk(
          { transferPrice: 2_000_000_000, culturalHeritageHouse: true, culturalHeritageHouseId: "h2" },
          [row("h1", inherited), row("h2", { isInventoryHouse: inv })],
          "2010-01-01",
        ),
        rates,
      );
    const off = run(false);
    const on = run(true);
    expect(off.multiHouseSurchargeEvaluation?.exclusionReasons.map((e) => e.type)).toEqual(["cultural_heritage_house"]);
    expect(on.multiHouseSurchargeEvaluation?.exclusionReasons.map((e) => e.type)).toEqual(["cultural_heritage_house"]);
    expect(on.totalTax).toBe(off.totalTax);
    expect(off.totalTax).toBe(28_253_500);
  });

  it("R1-4 소스 가드 — 중과 집합(`transfer-tax-surcharge-house-set.ts`)은 재고 id가 든 목록을 의제 재판정(SR1225-45 `withInventory`)에서만 읽고, 중과·비과세 공유 ⑳ helper는 그 밖에는 표지를 벗긴 입력을 받는다", () => {
    const set = readFileSync("lib/tax-engine/transfer-tax-surcharge-house-set.ts", "utf8");
    // SR1225-45 — 재고 id가 든 목록은 두 번째 판정의 한 줄에서만 읽는다
    expect(set.match(/ex\.knownHouseExclusionHouseIds(?!ExInventory)/g)).toHaveLength(1);
    expect(set).toMatch(/withInventory \? ex\.knownHouseExclusionHouseIds : ex\.knownHouseExclusionHouseIdsExInventory/);
    expect(set.match(/ex\.knownHouseExclusionHouseIdsExInventory/g)).toHaveLength(2);
    expect(set.match(/withoutInventoryHouseFlags\(/g)).toHaveLength(3);
    expect(set).toMatch(/inventoryExcluded \? workingInput : withoutInventoryHouseFlags\(workingInput\)/);
    expect(readFileSync("lib/tax-engine/transfer-tax-rental-housing-judge.ts", "utf8")).toMatch(/effectiveInput: inventoryExcluded \? workingInput : withoutInventoryHouseFlags\(workingInput\)/);
    expect(readFileSync("lib/tax-engine/transfer-tax-mixed-use-rental-residence.ts", "utf8")).toMatch(/withoutInventoryHouseFlags\(\{ \.\.\.asset\.rentalResidenceInput/);
  });
});

describe("C §155⑳ 세대 구성 — 비과세는 재고를 「그 밖의 주택」에서 빼고 중과 쪽은 센다", () => {
  const parsed = parseRatesFromMap(makeMockRates());
  const SELLING = makeHouseInfo("selling", { acquisitionDate: D("2015-01-01") });
  const RENTAL = makeHouseInfo("rental", { acquisitionDate: D("2016-01-01"), isLongTermRental: true, isApartment: false });
  const input = (inv?: boolean): TransferTaxInput =>
    baseTransferInput({
      propertyType: "housing",
      acquisitionDate: D("2015-01-01"),
      transferDate: D("2026-09-18"),
      isOneHousehold: true,
      householdHousingCount: 3,
      houses: [SELLING, RENTAL, makeHouseInfo("other", { acquisitionDate: D("2012-01-01"), ...(inv ? { isInventoryHouse: true } : {}) })],
      sellingHouseId: "selling",
    });

  it("C-1 대조 — 표지 없는 다른 일반주택이 있으면 exceeded", () => {
    expect(resolveRentalResidenceComposition(input(false), parsed)).toMatchObject({ status: "exceeded", otherHouseCount: 1 });
  });
  it("C-2 재고 표지 행은 그 밖의 주택이 아니다 → met(sole)", () => {
    expect(resolveRentalResidenceComposition(input(true), parsed)).toEqual({ status: "met", via: "sole" });
  });
  it("C-3 중과 쪽 호출(표지를 벗긴 입력)은 재고를 그 밖의 주택으로 센다 → exceeded (종전과 같다)", () => {
    expect(resolveRentalResidenceComposition(withoutInventoryHouseFlags(input(true)), parsed)).toMatchObject({ status: "exceeded", otherHouseCount: 1 });
  });
});

describe("M 겸용 경로", () => {
  const run = (inv: boolean) =>
    calcMixedUseTransferTax(
      1_000_000_000,
      D("2026-06-01"),
      {
        ...mixedUseCase14(),
        isOneHouseExempt: false,
        isOneHousehold: true,
        householdHousingCountForExclusion: 2,
        multiHouse: {
          houses: [makeHouseInfo("selling", { acquisitionDate: D("1997-09-12"), regionCode: NOWON }), makeHouseInfo("p", { acquisitionDate: D("2024-03-01"), regionCode: NOWON, ...(inv ? { isInventoryHouse: true } : {}) })],
          sellingHouseId: "selling",
          presaleRights: [],
          isOneHousehold: true,
          isRegulatedArea: false,
        },
      } as MixedUseAssetInput,
      makeMockRates(),
    );
  it("M-1 재고 1채를 뺀 1주택 — 주택분 12억 이하 비과세 (대조: 표지 없으면 종전 다주택 전액 과세)", () => {
    const off = run(false);
    const on = run(true);
    expect(off.calculationRoute.highValueRule).toBe("non_one_house_full_taxation");
    expect(on.calculationRoute.highValueRule).toBe("below_threshold_exempt");
    expect(on.total.taxBase).toBeLessThan(off.total.taxBase);
  });
});

describe("M2 겸용 경로 × 재고 × 신규주택(§155① 일시적 2주택) — 일반 경로와 같은 결론", () => {
  const mixed = (newAcq: string, inv: boolean) =>
    calcMixedUseTransferTax(
      1_000_000_000,
      D("2026-06-01"),
      {
        ...mixedUseCase14(),
        isOneHouseExempt: false,
        isOneHousehold: true,
        householdHousingCountForExclusion: 3,
        temporaryTwoHouse: { previousAcquisitionDate: D("1997-09-12"), newAcquisitionDate: D(newAcq) },
        multiHouse: {
          houses: [
            makeHouseInfo("selling", { acquisitionDate: D("1997-09-12"), regionCode: NOWON }),
            makeHouseInfo("n", { acquisitionDate: D(newAcq), regionCode: NOWON }),
            makeHouseInfo("inv", { acquisitionDate: D("2020-01-01"), regionCode: NOWON, ...(inv ? { isInventoryHouse: true } : {}) }),
          ],
          sellingHouseId: "selling",
          presaleRights: [],
          isOneHousehold: true,
          isRegulatedArea: true,
        },
      } as MixedUseAssetInput,
      rates,
    );
  const plain = (newAcq: string, inv: boolean) =>
    calculateTransferTax(
      baseTransferInput({
        transferPrice: 1_000_000_000,
        acquisitionPrice: 300_000_000,
        acquisitionDate: D("1997-09-12"),
        transferDate: D("2026-06-01"),
        residencePeriodMonths: 240,
        isRegulatedArea: false,
        isOneHousehold: true,
        householdHousingCount: 3,
        sellingHouseId: "selling",
        houses: [
          makeHouseInfo("selling", { acquisitionDate: D("1997-09-12"), regionCode: NOWON }),
          makeHouseInfo("n", { acquisitionDate: D(newAcq), regionCode: NOWON }),
          makeHouseInfo("inv", { acquisitionDate: D("2020-01-01"), regionCode: NOWON, ...(inv ? { isInventoryHouse: true } : {}) }),
        ],
        temporaryTwoHouse: { previousAcquisitionDate: D("1997-09-12"), newAcquisitionDate: D(newAcq) },
      }),
      rates,
    );

  it("M2-1 신규 주택 3년 내 처분(2025-06-01 취득): 일반 경로 on=비과세 · 겸용 on=비과세 (off는 둘 다 과세)", () => {
    expect(plain("2025-06-01", false).isExempt).toBe(false);
    expect(plain("2025-06-01", true).isExempt).toBe(true);
    expect(mixed("2025-06-01", false).calculationRoute.highValueRule).toBe("non_one_house_full_taxation");
    expect(mixed("2025-06-01", true).calculationRoute.highValueRule).toBe("below_threshold_exempt");
  });

  it("M2-2 신규 주택 3년 초과(2022-01-01 취득): 일반·겸용 모두 on/off 같은 과세 — 재고만으로 §155① 요건이 면제되지 않는다", () => {
    expect(plain("2022-01-01", true).isExempt).toBe(false);
    expect(mixed("2022-01-01", true).calculationRoute.highValueRule).toBe("non_one_house_full_taxation");
    expect(mixed("2022-01-01", true).total.taxBase).toBe(mixed("2022-01-01", false).total.taxBase);
  });

  it("M2-3 SR1225-45 — 재고를 뺀 §155① 의제가 겸용 중과 판정(15호 ① 요소)에도 이어진다 · 주택 수는 재고를 그대로 센다 · 확인 필요 고지", () => {
    const off = mixed("2025-06-01", false).multiHouseSurcharge;
    const on = mixed("2025-06-01", true).multiHouseSurcharge;
    expect(off?.surchargeType).toBe("multi_house_3plus");
    expect(off?.surchargeApplicable).toBe(true);
    expect(on?.surchargeType).toBe("none");
    expect(on?.surchargeApplicable).toBe(false);
    expect(on?.exclusionReasons.map((e) => e.type)).toEqual(["temporary_two_house"]);
    expect(on?.effectiveHouseCount).toBe(off?.effectiveHouseCount);
    expect(on?.warnings).toContain(inventoryDeemedSurchargeNotice(undefined));
    expect(off?.warnings ?? []).not.toContain(inventoryDeemedSurchargeNotice(undefined));
    // 3년을 넘긴 신규 주택은 재고를 빼도 §155①이 서지 않는다 — 중과 그대로
    expect(mixed("2022-01-01", true).multiHouseSurcharge?.surchargeType).toBe("multi_house_3plus");
  });
});

describe("D 화면 근거 표기 — 집행기준 번호를 화면 문자열에 싣지 않는다 (사용자 결정 D-1)", () => {
  it("D-1 EXEMPTION_BASIS는 「소득세법 §19 재고주택」이고 법령 팝업 파서는 소득세법 §19로 읽는다", () => {
    expect(INVENTORY_HOUSE.EXEMPTION_BASIS).toBe("소득세법 §19 재고주택");
    expect(INVENTORY_HOUSE.EXEMPTION_BASIS).not.toContain("집행기준");
    expect(parseLawRef(INVENTORY_HOUSE.EXEMPTION_BASIS)).toMatchObject({ lawName: "소득세법", articleNum: "19" });
  });
  it("D-2 step 라벨·산식·근거에 집행기준 번호가 없다", () => {
    const on = calculateTransferTax(mk({}, [row("h1", { isInventoryHouse: true })]), rates);
    const step = on.steps.find((s) => s.label === "재고주택 주택수 제외")!;
    for (const t of [step.label, step.formula, step.legalBasis]) expect(t).not.toMatch(/집행기준|89-154/);
    expect(step.legalBasis).toBe("소득세법 §19 재고주택");
  });
});

describe("J 판정 메뉴 route — 주택 수 산정 명세", () => {
  const judge = async (inventory: boolean) => {
    const c: RulingCase = {
      id: "inv",
      docNo: "-",
      docDate: "-",
      basis: "current",
      today: "2026-11-02",
      summary: "재고주택",
      bucket: "match",
      form: {
        isOneHousehold: true,
        transferDate: "2026-11-01",
        contractTotalPrice: "800000000",
        asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: NOWON, residencePeriodMonthsAsset: "60" },
        houses: [{ id: "p", region: "capital", regionCode: NOWON, acquisitionDate: "2020-01-01", officialPrice: "300000000", acquisitionOrigin: "general" }],
      },
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-02T03:00:00Z"));
    try {
      const body = buildOneHouseExemptionApiBody(buildCaseForm(c)) as { houses: Array<Record<string, unknown>> };
      // ④(클라이언트 변환)는 UI 단계가 연다 — 여기서는 ⑫ Zod 이후를 보기 위해 본문에 직접 싣는다.
      if (inventory) for (const h of body.houses) if (h.id === "p") h.isInventoryHouse = true;
      const res = await JUDGMENT(
        new NextRequest("http://localhost/api/calc/one-house-exemption", {
          method: "POST",
          headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
          body: JSON.stringify(body),
        }),
      );
      return { status: res.status, json: await res.json() };
    } finally {
      vi.useRealTimers();
    }
  };

  it("J-1 off: 2채 중 2채 센다 · on: 명세 total 2 / countedForExemption 1 + 제외 항목(재고주택) · 비과세", async () => {
    const off = await judge(false);
    expect(off.status).toBe(200);
    expect(off.json.data.houseCount).toMatchObject({ total: 2, countedForExemption: 2, excluded: [] });
    expect(off.json.data.judgment.isExempt).toBe(false);
    const on = await judge(true);
    expect(on.status).toBe(200);
    expect(on.json.data.houseCount.total).toBe(2);
    expect(on.json.data.houseCount.countedForExemption).toBe(1);
    expect(on.json.data.houseCount.excluded).toEqual([
      expect.objectContaining({ houseId: "p", houseNo: 1, legalBasis: INVENTORY_HOUSE.EXEMPTION_BASIS }),
    ]);
    expect(on.json.data.judgment.isExempt).toBe(true);
  });
});

describe("Z 계산기 route — ⑫ Zod 침묵 stripping 가드", () => {
  const calc = async (inventory: boolean) => {
    const f = createDefaultTransferFormData();
    f.transferDate = "2026-12-01";
    f.isOneHousehold = true;
    f.contractTotalPrice = "1000000000";
    f.householdNoPresaleRightsConfirmed = true;
    f.householdNoOtherHousesConfirmed = true;
    f.residencePeriodMonths = "120";
    Object.assign(f.assets[0], {
      assetKind: "housing",
      acquisitionCause: "purchase",
      acquisitionDate: "2015-03-15",
      actualSalePrice: "1000000000",
      fixedAcquisitionPrice: "500000000",
      addressJibun: "x",
      regionCode: GANGNAM,
      residenceInputMode: "direct",
      residencePeriods: [],
      residencePeriodMonthsAsset: "120",
    });
    f.houses = [
      {
        id: "p",
        region: "capital",
        regionCode: GANGNAM,
        acquisitionDate: "2020-01-01",
        officialPrice: "400000000",
        isInherited: false,
        isLongTermRental: false,
        isApartment: false,
        isOfficetel: false,
        isUnsoldHousing: false,
        acquisitionOrigin: "general",
      } as never,
    ];
    let body: Record<string, unknown> = {};
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (_u: unknown, init?: RequestInit) => {
      body = JSON.parse(String(init?.body));
      return { ok: true, json: async () => ({ data: { mode: "single", result: {} } }) } as unknown as Response;
    }) as never;
    try {
      await callTransferTaxAPI(f);
    } catch {
      /* 본문만 본다 */
    } finally {
      globalThis.fetch = realFetch;
    }
    // ④⑬(클라이언트 변환)는 UI 단계가 연다 — 본문의 houses 배열이 route로 그대로 전달되는지(⑬ spread)는 아래 본문 단언으로 본다.
    const houses = (body as { houses: Array<Record<string, unknown>> }).houses;
    if (inventory) for (const h of houses) if (h.id === "p") h.isInventoryHouse = true;
    const res = await SINGLE(
      new NextRequest("http://localhost/api/calc/transfer", {
        method: "POST",
        headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
        body: JSON.stringify(body),
      }),
    );
    const json = (await res.json()) as { data: { result: { isExempt: boolean; totalTax: number; steps: { label: string }[] } } };
    return { houses, status: res.status, r: json.data.result };
  };

  it("Z-1 houses 배열이 body에 그대로 실린다(⑬) · 표지 on이면 Zod를 지나 엔진 step에 도달 · off는 종전 과세", async () => {
    const off = await calc(false);
    expect(off.status).toBe(200);
    expect(off.houses.map((h) => h.id)).toContain("p");
    expect(off.r.isExempt).toBe(false);
    expect(off.r.steps.some((s) => s.label === "재고주택 주택수 제외")).toBe(false);
    const on = await calc(true);
    expect(on.status).toBe(200);
    expect(on.r.steps.some((s) => s.label === "재고주택 주택수 제외")).toBe(true);
    expect(on.r.isExempt).toBe(true);
    expect(on.r.totalTax).toBe(0);
  });
});
