/**
 * anchor — MHS2612-MS-38 (P-11-b E-1): 양도 주택 **자체**가 1호(지방 기준시가 3억 이하)일 때 설명문 ②③ 근거.
 *
 * 근거는 세대 구성(다른 주택·산입 권리 수)과 양도일(2024-02-29. §167의4②·§167의11② 「각 호」 재편)로 고른다.
 * 고른 값은 headline `lowPriceSelfBasis` 한 곳에서 나와 ②③ basis와 엔진 detail 괄호가 같다(단일 소스). 결론·세액은 바뀌지 않는다.
 */
import { describe, it, expect } from "vitest";
import { buildSurchargeNarrative } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const POSEUNG = "4122025621"; // 평택시 포승읍 — 가액기준
const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const GWACHEON = "4129010100";
const PREFIX = "소득세법 시행령 ";
const house = (id: string, regionCode: string | undefined, over: Record<string, unknown> = {}) => ({
  id, acquisitionDate: new Date("2015-01-01"), officialPrice: 500_000_000, region: "capital", regionCode,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, ...over,
});
const right = (id: string) => ({ id, type: "presale_right", acquisitionDate: new Date("2021-03-01"), region: "capital", regionCriteria: "REGION" });
const sellingPoseung = () => house("selling", POSEUNG, { region: "non_capital", regionCriteria: "VALUE", officialPrice: 200_000_000 });
const sellingNoCode = () => house("selling", undefined, { region: "non_capital", officialPrice: 200_000_000 });

function run(houses: object[], date: string, rights: object[] = []) {
  const transferDate = new Date(date);
  const i: TransferTaxInput = baseTransferInput({
    transferDate, acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: houses.length, residencePeriodMonths: 0,
    houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling", presaleRights: rights as never,
  } as Partial<TransferTaxInput>);
  const rates = parseRatesFromMap(loadFallbackTransferRates(transferDate));
  const hce = resolveHceGeneralHouseAcquisitionDate(i);
  const headline = runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, hce)!;
  const n = buildSurchargeNarrative(i, rates, headline, hce, { surchargeExclusionByReduction: { excluded: false } as never })!;
  return { headline, n };
}
const basisOf = (n: ReturnType<typeof run>["n"], id: string) => n.steps.find((s) => s.id === id)!.basis;
const L = (s: string) => `${PREFIX}${s}`;

describe("MHS2612-MS-38 SL — 양도 주택 자체 저가(1호) ②③ 근거를 세대 구성·시기로 고른다", () => {
  const selfLow = (h: ReturnType<typeof run>, expected: string) => {
    expect(h.n.stage).toBe("self_low_price");
    expect(h.headline.surchargeType).toBe("none");
    expect(basisOf(h.n, "criteria")).toEqual([expected]);
    expect(basisOf(h.n, "count")).toEqual([expected]);
    expect(h.headline.lowPriceSelfBasis).toBe(expected);
    expect(h.headline.exclusionReasons[0].detail.endsWith(`(${expected})`)).toBe(true);
  };
  it("[SL-1] 다른 주택 2 · 2021-06-01 → §167의10①1호", () => {
    selfLow(run([sellingPoseung(), house("h2", GANGNAM), house("h3", GWACHEON)], "2021-06-01"), L("§167의10①1호"));
  });
  it("[SL-2] 다른 주택 3 · 2021-06-01 → §167의3①1호(③도)", () => {
    selfLow(run([sellingPoseung(), house("h2", GANGNAM), house("h3", GWACHEON), house("h4", SEOCHO)], "2021-06-01"), L("§167의3①1호"));
  });
  it("[SL-3] 주택 1 + 입주권 1 · 2021-06-01 → §167의11①3호·②", () => {
    selfLow(run([sellingPoseung(), house("h2", GANGNAM)], "2021-06-01", [right("r1")]), L("§167의11①3호·②"));
  });
  it("[SL-4] 주택 2 + 입주권 1 · 2021-06-01 → §167의4③1호·②", () => {
    selfLow(run([sellingPoseung(), house("h2", GANGNAM), house("h3", GWACHEON)], "2021-06-01", [right("r1")]), L("§167의4③1호·②"));
  });
  const threePlus = (date: string) => run([sellingNoCode(), house("h2", GANGNAM), house("h3", SEOCHO)], date, [right("r1")]);
  const oneEach = (date: string) => run([sellingNoCode(), house("h2", GANGNAM)], date, [right("r1")]);
  it("[SL-5] 합 3+ · 2024-02-28 → §167의4③1호·②", () => selfLow(threePlus("2024-02-28"), L("§167의4③1호·②")));
  it("[SL-6] 합 3+ · 2024-02-29 → §167의4③1호·②1호(경계)", () => selfLow(threePlus("2024-02-29"), L("§167의4③1호·②1호")));
  it("[SL-7] 각 1 · 2024-02-28 → §167의11①3호·②", () => selfLow(oneEach("2024-02-28"), L("§167의11①3호·②")));
  it("[SL-8] 각 1 · 2024-02-29 → §167의11①3호·②1호 (O-33)", () => selfLow(oneEach("2024-02-29"), L("§167의11①3호·②1호")));
  it("[SL-9] 회귀 — 강남 양도·서초 보유 2021(중과) → lowPriceSelfBasis 없음", () => {
    const h = run([house("selling", GANGNAM), house("h2", SEOCHO)], "2021-06-01");
    expect(h.n.stage).toBe("surcharged");
    expect(h.headline.lowPriceSelfBasis).toBeUndefined();
  });
  it("[SL-10] 비조정(Step 4) · 포승 + 강남·과천 · 2025-06-01 → ②③ §167의10①1호 · 단계 불변", () => {
    const h = run([sellingPoseung(), house("h2", GANGNAM), house("h3", GWACHEON)], "2025-06-01");
    expect(h.n.stage).toBe("not_regulated");
    expect(h.headline.exclusionReasons).toEqual([]);
    expect(h.headline.lowPriceSelfBasis).toBe(L("§167의10①1호"));
    expect(basisOf(h.n, "criteria")).toEqual([L("§167의10①1호")]);
    expect(basisOf(h.n, "count")).toEqual([L("§167의10①1호")]);
  });
  // SL-10b 시료 변경 사유(MHS2612-MS-38): 계획 시료(포승+강남+권리, 2025-06-01)는 유효 주택 수가 2라 각 1 갈래(§167의11)다.
  // 합 3 갈래(§167의4)를 비조정 Step 4에서 보이려고 서초 1채를 더했다. 계획 시료는 아래 SL-10c로 따로 고정한다.
  it("[SL-10b] 비조정 · 포승 + 강남 + 입주권 · 2025-06-01 → 합 3 · §167의4③1호·②1호", () => {
    const h = run([sellingPoseung(), house("h2", GANGNAM), house("h3", SEOCHO)], "2025-06-01", [right("r1")]);
    expect(h.n.stage).toBe("not_regulated");
    expect(h.headline.lowPriceSelfBasis).toBe(L("§167의4③1호·②1호"));
    expect(basisOf(h.n, "criteria")).toEqual([L("§167의4③1호·②1호")]);
  });
  it("[SL-10c] 계획 시료 — 비조정 · 포승 + 강남 + 입주권 · 2025-06-01 → 각 1 · §167의11①3호·②1호(O-33 비조정 도달)", () => {
    const h = run([sellingPoseung(), house("h2", GANGNAM)], "2025-06-01", [right("r1")]);
    expect(h.n.stage).toBe("not_regulated");
    expect(h.headline.lowPriceSelfBasis).toBe(L("§167의11①3호·②1호"));
    expect(basisOf(h.n, "criteria")).toEqual([L("§167의11①3호·②1호")]);
  });
  it("[SL-11] 회귀 — Step 3(1주택 이하): 포승 + 강남 1 · 2021-06-01 → 근거 그대로(§167의3①1호 / §167의3)", () => {
    const h = run([sellingPoseung(), house("h2", GANGNAM)], "2021-06-01");
    expect(h.n.stage).toBe("one_house_or_less");
    expect(h.headline.lowPriceSelfBasis).toBeUndefined();
    expect(basisOf(h.n, "criteria")).toEqual([L("§167의3①1호")]);
    expect(basisOf(h.n, "count")).toEqual([L("§167의3")]);
  });
});
