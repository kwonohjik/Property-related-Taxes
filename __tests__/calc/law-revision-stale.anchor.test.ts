/**
 * 이력 재계산 안내(2026.12.22. 공포 개정세법) — `needsLawRevisionRecalc`
 *
 * 결과는 손으로 지어내지 않고 **실제 엔진 결과의 JSON 왕복**(이력에 저장되는 모양)을 쓴다. 엔진 결과에는 계산 기준 표지가 없다
 * (표지는 route가 응답 `data`에 싣는다) — 그래서 그대로 두면 「표지 없는 옛 결과」다.
 */
import { describe, expect, it } from "vitest";
import { needsLawRevisionRecalc } from "@/lib/calc/law-revision-stale";
import { LAW_REVISION_STALE_NOTICE } from "@/lib/calc/law-revision-stale";
import { CURRENT_LAW_REVISION_LEVEL } from "@/lib/tax-engine/data/amendment-2027-notice";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import type { CalculationRecord } from "@/lib/storage/types";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import type { AggregateTransferInput } from "@/lib/tax-engine/types/transfer-aggregate.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { calcMixedUseTransferTaxIdN } from "../tax-engine/_helpers/mixed-use-identity-std";
import { mixedUseCase14 } from "../tax-engine/_helpers/mixed-use-fixture";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";

type Over = Partial<TransferTaxInput>;
const D = (s: string) => new Date(s);
const stored = <T,>(v: T) => JSON.parse(JSON.stringify(v)) as Record<string, unknown>;
const rec = (inputData: object, resultData: object, taxType = "transfer") =>
  ({ id: "r", taxType, inputData, resultData }) as unknown as CalculationRecord;

/** 1세대2주택 10억/5억 — `isRegulatedArea`가 중과 여부를 가른다 */
const twoHouses = (date: string, o: Over = {}): Over => ({
  transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, transferDate: D(date), acquisitionDate: D("2014-01-01"),
  residencePeriodMonths: 0, isOneHousehold: true, householdHousingCount: 2, isRegulatedArea: true, ...o,
});
/** 1세대1주택 11억 — 전액 비과세 */
const exemptHouse = (date: string): Over => ({
  transferPrice: 1_100_000_000, acquisitionPrice: 500_000_000, transferDate: D(date), acquisitionDate: D("2014-01-01"),
  residencePeriodMonths: 120, isOneHousehold: true, householdHousingCount: 1, isRegulatedArea: false,
});

const singleResult = (o: Over) => {
  const input = baseTransferInput(o);
  return calculateTransferTax(input, loadFallbackTransferRates(input.transferDate));
};
const single = (date: string, o: Over, extra: object = {}) =>
  rec({ transferDate: date }, { ...stored({ mode: "single", result: singleResult(o) }), ...extra });

const aggregate = (assets: Over[]) =>
  calculateTransferTaxAggregate(
    {
      taxYear: assets[0].transferDate!.getUTCFullYear(),
      properties: assets.map((o, i) => ({ ...baseTransferInput(o), propertyId: `p${i}`, propertyLabel: `양도 ${i + 1}번` })),
      annualBasicDeductionUsed: 0, basicDeductionAllocation: "FIRST", priorReductionUsage: [],
    } as unknown as AggregateTransferInput,
    loadFallbackTransferRates(assets[0].transferDate!),
  );
const multi = (assets: Over[], extra: object = {}) =>
  rec(
    {
      __multiTransfer: true,
      properties: assets.map((o, i) => ({ propertyId: `p${i}`, form: { transferDate: o.transferDate!.toISOString().slice(0, 10) } })),
    },
    { ...stored(aggregate(assets)), ...extra },
  );
const bundled = (date: string, assets: Over[]) =>
  rec({ transferDate: date, assets: [{}, {}] }, stored({ mode: "bundled", aggregated: aggregate(assets) }));

describe("단건", () => {
  it("표지 없는 2027년 양도 → true, 지금보다 낮은 표지(0·1·2) → true, 지금 표지 → false", () => {
    const o = twoHouses("2027-01-01", { isRegulatedArea: false });
    expect(needsLawRevisionRecalc(single("2027-01-01", o))).toBe(true);
    // 표지 1 = 고지만 하던 때(PR-1) — 감면 기한 연장(PR-2) 전, 2 = §133 이력 합산(FX-2) 전 결과라 다시 계산해야 한다
    for (const lv of [0, 1, 2]) expect(needsLawRevisionRecalc(single("2027-01-01", o, { lawRevisionLevel: lv })), String(lv)).toBe(true);
    expect(needsLawRevisionRecalc(single("2027-01-01", o, { lawRevisionLevel: CURRENT_LAW_REVISION_LEVEL }))).toBe(false);
  });
  it("2025년 양도 → false", () => {
    expect(needsLawRevisionRecalc(single("2025-06-01", twoHouses("2025-06-01")))).toBe(false);
  });
  // 표지 26 = §167의2 기한 연장(법률 제22178호) — 25로 저장한 2027년 결과는 지방소득세가 달라질 수 있다
  it("표지 25로 저장한 2027-01-01 양도 → true", () => {
    const o = twoHouses("2027-01-01", { isRegulatedArea: false });
    expect(needsLawRevisionRecalc(single("2027-01-01", o, { lawRevisionLevel: 25 }))).toBe(true);
  });
  // 표지 27 = 지방세법 §103의3⑪ 지방 중과 완화 — 26으로 저장한 완화 대상 결과는 지방소득세가 예전 중과세액이다
  it("표지 26으로 저장한 2027년 양도 · 2026.5.10. 이후 중과 양도 → true", () => {
    const o = twoHouses("2027-01-01", { isRegulatedArea: false });
    expect(needsLawRevisionRecalc(single("2027-01-01", o, { lawRevisionLevel: 26 }))).toBe(true);
    expect(needsLawRevisionRecalc(single("2026-11-30", twoHouses("2026-11-30"), { lawRevisionLevel: 26 }))).toBe(true);
  });
  // 표지 16 = 나중에 취득한 부수토지의 거주요건(#4905) 등 15 뒤의 세액 변경 — 15로 저장한 결과도 다시 계산해야 한다(T27-49)
  it("표지 15로 저장한 2027년 양도 → true", () => {
    const o = twoHouses("2027-01-01", { isRegulatedArea: false });
    expect(needsLawRevisionRecalc(single("2027-01-01", o, { lawRevisionLevel: 15 }))).toBe(true);
  });
  it("2026-11-30 — 중과 → true, 비중과 → false · 유예 중인 2026-05-09 → false", () => {
    expect(needsLawRevisionRecalc(single("2026-11-30", twoHouses("2026-11-30")))).toBe(true);
    expect(needsLawRevisionRecalc(single("2026-11-30", twoHouses("2026-11-30", { isRegulatedArea: false })))).toBe(false);
    expect(needsLawRevisionRecalc(single("2026-05-09", twoHouses("2026-05-09")))).toBe(false);
  });
  it("위기취득(부칙 제9270호 §14①)으로 중과 세율이 배제된 주택 → false", () => {
    const o = twoHouses("2026-11-30", { acquisitionDate: D("2010-06-01") });
    expect(singleResult(o).rateSurchargeStatutoryExcluded).toBe(true);
    expect(needsLawRevisionRecalc(single("2026-11-30", o))).toBe(false);
  });
  it("공공매입임대 토지 감면을 «계산하지 않는다»고 고지한 2026년 토지 결과 → true (PR-7에서 계산한다)", () => {
    const o = twoHouses("2026-11-30", { isRegulatedArea: false });
    const old = (extra: object) => rec({ transferDate: "2026-11-30" }, { ...stored({ mode: "single", result: { ...singleResult(o), lawChangeNotices: [{ id: "public_rental_land" }] } }), ...extra });
    expect(needsLawRevisionRecalc(old({ lawRevisionLevel: 6 }))).toBe(true);
    expect(needsLawRevisionRecalc(old({ lawRevisionLevel: CURRENT_LAW_REVISION_LEVEL }))).toBe(false);
  });
  it("전액 비과세 → false", () => {
    const o = exemptHouse("2027-06-01");
    expect(singleResult(o).isExempt).toBe(true);
    expect(needsLawRevisionRecalc(single("2027-06-01", o))).toBe(false);
  });
});

describe("다건·일괄 — 자산 행으로 판정한다", () => {
  it("2027년 다건 → true, 지금 표지 → false, 2025년 → false", () => {
    const at = (d: string) => [twoHouses(d, { isRegulatedArea: false }), twoHouses(d, { isRegulatedArea: false })];
    expect(needsLawRevisionRecalc(multi(at("2027-06-01")))).toBe(true);
    expect(needsLawRevisionRecalc(multi(at("2027-06-01"), { lawRevisionLevel: CURRENT_LAW_REVISION_LEVEL }))).toBe(false);
    expect(needsLawRevisionRecalc(multi(at("2025-06-01")))).toBe(false);
  });
  it("2026년 다건 — 중과된 자산의 양도일로 본다(다른 자산의 양도일과 섞지 않는다)", () => {
    const plain = (d: string) => twoHouses(d, { isRegulatedArea: false });
    expect(needsLawRevisionRecalc(multi([plain("2026-03-01"), twoHouses("2026-11-30")]))).toBe(true);
    // 3월 양도는 유예 중이라 중과가 아니다 — 11월 비중과 자산과 합쳐도 대상이 아니다
    expect(needsLawRevisionRecalc(multi([twoHouses("2026-03-01"), plain("2026-11-30")]))).toBe(false);
  });
  it("짝짓기 — 중과 행의 자산이 2026-05-10 전 양도면 다른 자산이 11월이어도 false", () => {
    const r = multi([twoHouses("2026-11-30"), twoHouses("2026-11-30", { isRegulatedArea: false })]);
    expect(needsLawRevisionRecalc(r)).toBe(true);
    (r.inputData as { properties: { form: { transferDate: string } }[] }).properties[0].form.transferDate = "2026-05-09";
    expect(needsLawRevisionRecalc(r)).toBe(false);
  });
  it("보유 2년 미만인데 중과가 이긴 자산 — 세율군은 short_term이지만 적용 호로 잡는다", () => {
    const o = twoHouses("2026-11-30", {
      acquisitionDate: D("2025-04-01"), householdHousingCount: 3, transferPrice: 5_000_000_000, acquisitionPrice: 1_000_000_000,
    });
    const row = aggregate([o]).properties[0];
    expect([row.rateGroup, row.rateClause]).toEqual(["short_term", "104-7-3"]);
    expect(needsLawRevisionRecalc(multi([o]))).toBe(true);
  });
  it("일괄 — 신고서 양도일 하나로 본다", () => {
    expect(needsLawRevisionRecalc(bundled("2026-11-30", [twoHouses("2026-11-30"), twoHouses("2026-11-30")]))).toBe(true);
    const plain = twoHouses("2026-11-30", { isRegulatedArea: false });
    expect(needsLawRevisionRecalc(bundled("2026-11-30", [plain, plain]))).toBe(false);
  });
  it("전 자산 비과세 → false, 하나라도 과세 → true", () => {
    const d = "2027-06-01";
    expect(needsLawRevisionRecalc(multi([exemptHouse(d), exemptHouse(d)]))).toBe(false);
    expect(needsLawRevisionRecalc(multi([exemptHouse(d), twoHouses(d, { isRegulatedArea: false })]))).toBe(true);
  });
});

describe("겸용", () => {
  const mixed = (date: string, householdHousingCount: number) => {
    const result = calcMixedUseTransferTaxIdN(
      3_000_000_000, D(date),
      { ...mixedUseCase14(), isOneHouseExempt: false, surchargeFallback: { isRegulatedArea: true, householdHousingCount } },
      loadFallbackTransferRates(D(date)),
    );
    return rec({ transferDate: date }, stored({ mode: "mixed-use", result }));
  };
  it("2027년 → true · 2026-11-30은 중과일 때만 true", () => {
    expect(needsLawRevisionRecalc(mixed("2027-06-01", 1))).toBe(true);
    expect(needsLawRevisionRecalc(mixed("2026-11-30", 2))).toBe(true);
    expect(needsLawRevisionRecalc(mixed("2026-11-30", 1))).toBe(false);
  });
});

describe("대상이 아닌 이력·판정할 값이 없는 이력 → false", () => {
  it("국외 부동산 · 다른 세목 · 임시저장 · 빈 양도일·잘못된 날짜", () => {
    const result = stored({ mode: "single", result: singleResult(twoHouses("2027-06-01")) });
    expect(needsLawRevisionRecalc(rec({ transferDate: "2027-06-01" }, result))).toBe(true); // 아래 음성들의 짝
    expect(needsLawRevisionRecalc(rec({ transferDate: "2027-06-01" }, { mode: "foreign", result: {} }))).toBe(false);
    expect(needsLawRevisionRecalc(rec({ transferDate: "2027-06-01" }, result, "stock_transfer"))).toBe(false);
    expect(needsLawRevisionRecalc(rec({ transferDate: "2027-06-01" }, {}))).toBe(false);
    expect(needsLawRevisionRecalc(rec({ transferDate: "2027-06-01" }, { mode: "single" }))).toBe(false);
    for (const transferDate of ["", "2027-02-30", undefined]) {
      expect(needsLawRevisionRecalc(rec({ transferDate }, result))).toBe(false);
    }
  });
  it("문구에 유리·불리·절감 표현이 없다", () => expect(LAW_REVISION_STALE_NOTICE).not.toMatch(/유리|불리|절감|절세/));
});
