/**
 * MHS2612-MS-41 (P-06-c) — 주택 + 조합원입주권·분양권 세대의 중과 배제 근거 조문.
 *
 * 권리 수를 무시하고 주택만 세대 조문(§167의10·§167의3①10호)으로 고정되던 근거를, (산입 권리 수, 유효 수)로 고른다.
 * 결론(type·surchargeApplicable)은 불변이고 근거 문자열만 바뀐다 — 모든 행에서 둘을 함께 단언한다.
 * 이 파일은 엔진 단독 anchor라 세액(금액)은 보지 않는다 — 세액 경로는 결론 필드(surchargeApplicable)와 같은 결과 객체에서 나오므로 그 불변으로 갈음한다.
 *
 * | 행 | 주장 |
 * |---|---|
 * | A1/A1c | 1+1 9호 → §167의11①9호 · 2주택은 §167의10①9호 불변 |
 * | A2·P5 | 1+1 양도 주택 자기 배제(어린이집·상속 5년) → §167의11①2호 |
 * | A3·A4·R1 | 1+1 소송·부득이·§155⑧ → §167의11①8·4·5호 |
 * | W1·W2·W4 | 1+1 미입력·「모름」 경고 근거 |
 * | B1·W3 | 2+1 유일한 일반주택 문장(D-9) · 의무기간 충족 전 경고 §167의4④ 준용 |
 * | B2·P6 | 2+1 양도 주택 자기 배제 → §167의3①N호·§167의4③2호 · 3주택(B2c)은 불변 |
 * | V3~V3d | 양도 주택이 공동상속 소수지분인 1+1 — 다른 주택 사유와 무관하게 새 사유(co_inherited_minor_share_house) 하나로 배제(MHS2612-COINH) |
 * | V3e·V3f | 회귀 — 2주택 다른 주택 경로·1+1 양도 주택 자신 경로는 종전 그대로 · 확인 필요 없음 |
 * | V3g | 엔진 직접 호출 — sellingHouseId가 houses에 없는 1+1 · 다른 주택 부득이 기준시가 미입력 → 미입력 경고가 2주택 조문 유추 근거 + 확인 필요(`otherAnalogy` · 삭제하지 않은 갈래) |
 * | L | leaf 단위 표(D-6 두 형식) |
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";
import * as leaf from "@/lib/tax-engine/surcharge-exclusion-basis";
import { CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE } from "@/lib/tax-engine/legal-codes";
import { DUTY_PERIOD_PENDING_WARNING } from "@/lib/tax-engine/multi-house-surcharge-exclusion";
const { surchargeExclusionBasis } = leaf;
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const GANGNAM = "11680";
const SEOCHO = "11650";
const D = "소득세법 시행령 ";
const LABEL_RIGHT = "주택과 조합원입주권·분양권 각 1개 세대 중과배제";

const presale = (id = "p1") => ({
  id,
  type: "presale_right" as const,
  acquisitionDate: new Date("2022-03-01"),
  region: "capital" as const,
  regionCriteria: "REGION" as const,
  rightValue: 500_000_000,
});
const selling = (over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouse("sell", { regionCode: GANGNAM, acquisitionDate: new Date("2015-01-01"), officialPrice: 400_000_000, ...over });
const other = (over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouse("h2", { regionCode: SEOCHO, acquisitionDate: new Date("2016-01-01"), officialPrice: 500_000_000, ...over });
const dc = { isDayCareCenter: true, dayCareOperationYears: 6, dayCareInUse: true };

const run = (houses: HouseInfo[], over: Parameters<typeof makeInput>[1] = {}, td = "2026-08-01") =>
  determineMultiHouseSurcharge(
    makeInput(houses, { sellingHouseId: "sell", transferDate: new Date(td), ...over }),
    defaultRules,
    mockRegulatedHistory,
    suspensionNone,
    true,
  );
const types = (r: { exclusionReasons: { type: string }[] }) => r.exclusionReasons.map((e) => e.type);
const detail = (r: { exclusionReasons: { detail: string }[] }) => r.exclusionReasons[0]?.detail ?? "";
const oneRight = { presaleRights: [presale()] };

describe("MS-41 엔진 — 주택·권리 각 1개(1+1) 세대", () => {
  it("[A1] 9호 — 문구·조문이 주택·권리 세대로 · 결론 불변", () => {
    const r = run([selling({ officialPrice: 90_000_000 })], oneRight);
    expect(r.effectiveHouseCount).toBe(2);
    expect(types(r)).toEqual(["low_price_two_house"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`${LABEL_RIGHT} (${D}§167의11①9호)`);
    expect(detail(r)).not.toContain("§167의10");
  });
  it("[A1c] 2주택 9호는 불변", () => {
    const r = run([selling({ officialPrice: 90_000_000 }), other()]);
    expect(types(r)).toEqual(["low_price_two_house"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`2주택 중과배제 (${D}§167의10①9호)`);
  });
  it("[A2] 양도 주택 어린이집 6년 사용 중 → §167의11①2호", () => {
    const r = run([selling(dc)], oneRight);
    expect(types(r)).toEqual(["daycare_center_5years"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`(${D}§167의11①2호)`);
    expect(detail(r)).not.toContain("§167의10");
  });
  it("[P5] 양도 주택 상속 5년 → §167의11①2호", () => {
    const r = run([selling({ isInherited: true, inheritedDate: new Date("2024-01-01") })], oneRight);
    expect(types(r)).toEqual(["inherited_house_5years"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`(${D}§167의11①2호)`);
  });
  it("[A3] 양도 주택 소송 진행 중 → §167의11①8호", () => {
    const r = run([selling({ isLitigationHousing: true, litigationPending: true })], oneRight);
    expect(types(r)).toEqual(["litigation_housing_two_house"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`${LABEL_RIGHT} (${D}§167의11①8호)`);
  });
  it("[A4] 양도 주택 부득이 사유 취득 → §167의11①4호", () => {
    const r = run(
      [selling({ isUnavoidableReason: true, unavoidableResidenceYears: 2, acquisitionOfficialPrice: 200_000_000, unavoidableReasonUnresolved: true })],
      oneRight,
    );
    expect(types(r)).toEqual(["unavoidable_reason_two_house"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`${LABEL_RIGHT} (${D}§167의11①4호)`);
  });
  it("[R1] §155⑧ 세대 선언 → §167의11①5호·§155⑧ · 2주택(R1c)은 불변", () => {
    const r = run([selling({ isUnavoidableOutsideCapital: true })], { ...oneRight, unavoidableOutsideCapitalHouse: true });
    expect(types(r)).toEqual(["unavoidable_outside_capital"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`${LABEL_RIGHT} (${D}§167의11①5호·§155⑧)`);
    const c = run([selling({ isUnavoidableOutsideCapital: true }), other()], { unavoidableOutsideCapitalHouse: true });
    expect(types(c)).toEqual(["unavoidable_outside_capital"]);
    expect(c.surchargeApplicable).toBe(false);
    expect(detail(c)).toContain(`2주택 중과배제 (${D}§167의10①4호·§155⑧)`);
  });
  it("[W1·W1c] 9호 기준시가 미입력 경고 — 1+1은 §167의11①9호, 2주택은 불변 · 중과", () => {
    const a = run([selling({ officialPrice: 0 })], oneRight);
    expect(a.surchargeApplicable).toBe(true);
    expect(a.warnings.find((x) => x.includes("1억원 이하 중과배제"))).toContain(`(${D}§167의11①9호)`);
    const c = run([selling({ officialPrice: 0 }), other()]);
    expect(c.surchargeApplicable).toBe(true);
    expect(c.warnings.find((x) => x.includes("1억원 이하 중과배제"))).toContain(`(${D}§167의10①9호)`);
  });
  it("[W2] 3호 취득 당시 기준시가 미입력 경고 — 1+1은 §167의11①4호 · 2주택은 불변", () => {
    const u = { isUnavoidableReason: true, unavoidableResidenceYears: 2, unavoidableReasonUnresolved: true };
    const r = run([selling(u)], oneRight);
    expect(r.surchargeApplicable).toBe(true);
    expect(r.warnings.find((x) => x.includes("취득 당시 기준시가"))).toContain(`(${D}§167의11①4호)`);
    const c = run([selling(u), other()]);
    expect(c.surchargeApplicable).toBe(true);
    expect(c.warnings.find((x) => x.includes("취득 당시 기준시가"))).toContain(`(${D}§167의10①3호)`);
  });
  it("[W4] 9호 정비구역 「모름」 경고 — 값 불변(leaf를 거쳐도 같다)", () => {
    const r = run([selling({ officialPrice: 90_000_000, redevelopmentZoneUnknown: true })], oneRight);
    expect(r.surchargeApplicable).toBe(true);
    expect(r.warnings.find((x) => x.includes("정비구역·사업시행구역"))).toContain(`${MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_SMALL_HOUSE} 단서`);
    const c = run([selling({ officialPrice: 90_000_000, redevelopmentZoneUnknown: true }), other()]);
    expect(c.surchargeApplicable).toBe(true);
    expect(c.warnings.find((x) => x.includes("정비구역·사업시행구역"))).toContain(`${MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE} 단서`);
  });
});

describe("MS-41 엔진 — 주택 2 + 권리 1(합 3) 세대", () => {
  it("[B1] 다른 주택 어린이집 → 유일한 일반주택 문장(D-9) · §167의4③4호 · houseNotes 불변", () => {
    const r = run([selling(), other(dc)], oneRight);
    expect(r.effectiveHouseCount).toBe(3);
    expect(types(r)).toEqual(["only_one_remaining"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toBe(
      `양도 주택 외 다른 주택(1채)이 모두 §167의4③1호(②에 따라 산입하지 않는 주택)·2호(§167의3①2호~8호의2 주택)에 해당해, ` +
        `그 주택을 제외하면 1개의 주택만 소유 — 유일한 일반주택 (${D}§167의4③4호)`,
    );
    expect(r.onlyOneRemainingDetail?.otherHousesExcluded[0].reason).toContain("⑨ 어린이집");
  });
  it("[P2c] 3주택 다른 주택 어린이집은 불변", () => {
    const r = run([selling(), other(dc), makeHouse("h3", { regionCode: SEOCHO, ...dc })]);
    expect(types(r)).toEqual(["only_one_remaining"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`유일한 일반주택 (${D}§167의3①10호)`);
  });
  it("[W3·W3c] 다른 주택이 의무기간 충족 전 임대주택(④ 의제) — 권리 세대는 §167의4④ 준용 · 3주택은 불변", () => {
    const rental = {
      isLongTermRental: true,
      rentalType: "E" as const,
      isRegisteredRental: true,
      rentalRegistrationDate: new Date("2019-01-01"),
      businessRegistrationDate: new Date("2019-01-01"),
      rentalStartOfficialPrice: 500_000_000,
      rentIncreaseUnder5Pct: true,
      rentalPeriodYears: 3,
    };
    const r = run([selling(), other(rental)], oneRight, "2024-06-01");
    expect(types(r)).toEqual(["only_one_remaining"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(r.warnings.find((x) => x.includes("의무임대기간"))).toContain(`(${D}§167의3④·§167의4④ 준용)`);
    const c = run([selling(), other(rental), makeHouse("h3", { regionCode: SEOCHO, ...rental })], {}, "2024-06-01");
    expect(c.surchargeApplicable).toBe(false);
    const wc = c.warnings.find((x) => x.includes("의무임대기간"))!;
    expect(wc).toContain(`(${D}§167의3④)`);
    expect(wc).not.toContain("§167의4④");
  });
  it("[B2] 양도 주택 어린이집 → §167의3①8호의2·§167의4③2호 · [B2c] 3주택은 불변", () => {
    const r = run([selling(dc), other()], oneRight);
    expect(r.effectiveHouseCount).toBe(3);
    expect(types(r)).toEqual(["daycare_center_5years"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`(${MULTI_HOUSE.DAYCARE_8_2_BASIS}·§167의4③2호)`);
    const c = run([selling(dc), other(), makeHouse("h3", { regionCode: SEOCHO })]);
    expect(c.surchargeApplicable).toBe(false);
    expect(detail(c)).toContain(`(${MULTI_HOUSE.DAYCARE_8_2_BASIS})`);
    expect(detail(c)).not.toContain("§167의4③2호");
  });
  it("[P6] 양도 주택 상속 5년 → §167의3①7호·§167의4③2호", () => {
    const r = run([selling({ isInherited: true, inheritedDate: new Date("2024-01-01") }), other()], oneRight);
    expect(types(r)).toEqual(["inherited_house_5years"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(detail(r)).toContain(`(${MULTI_HOUSE.INHERITED_5Y_EXCLUSION_BASIS}·§167의4③2호)`);
  });
});

// MHS2612-P06-V3 → MHS2612-COINH — 양도 주택이 공동상속 소수지분이면 양도 주택 자체가 영 §167의3②2호로 중과 비적용이라
//   (Step 4.6) 다른 주택이 소송·부득이·10호·의무기간 전 임대여도 **새 사유 하나**로 끝난다. 종전 P-06-V3 (가)의 「다른 주택 경로
//   유추 표기 + 확인 필요」 중 배제 경로 분기는 이 시료로는 닿지 않아 삭제했다. 오케스트레이터의 부득이 미입력 경고 유추(`otherAnalogy`)는
//   sellingHouseId가 houses에 없는 엔진 직접 호출에서 닿아 남겼다 — [V3g](계획서 coinh-minority-selling.plan.md §16).
describe("MS-41 V3 — 양도 주택이 공동상속 소수지분인 1+1 — 다른 주택 사유와 무관하게 새 사유 하나 (MHS2612-COINH)", () => {
  const sellCo = () => selling({ isInherited: true, inheritedDate: new Date("2010-01-01"), isCoInherited: true, isLargestCoInheritedShareholder: false });
  const rental = {
    isLongTermRental: true,
    rentalType: "E" as const,
    isRegisteredRental: true,
    rentalRegistrationDate: new Date("2019-01-01"),
    businessRegistrationDate: new Date("2019-01-01"),
    rentalStartOfficialPrice: 500_000_000,
    rentIncreaseUnder5Pct: true,
    rentalPeriodYears: 3,
  };
  // 유추 문구(2주택 조문 유추·확인 필요)는 양도 주택이 houses에 있는 시료에서는 나오지 않는다(계획서 coinh-minority-selling.plan.md §16 · 예외 [V3g])
  const analogyWarnings = (r: { warnings: string[] }) => r.warnings.filter((w) => w.includes("유추"));
  const only = (r: { exclusionReasons: { type: string; detail: string }[]; surchargeApplicable: boolean; warnings: string[] }) => {
    expect(types(r)).toEqual(["co_inherited_minor_share_house"]);
    expect(r.surchargeApplicable).toBe(false);
    expect(analogyWarnings(r)).toHaveLength(0);
    expect(detail(r)).not.toContain("유추");
    expect(r.warnings.some((w) => w.includes("의무임대기간") || w.includes("취득 당시 기준시가"))).toBe(false);
    expect(r.warnings).toEqual([CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE]);
  };
  it("[V3] 다른 주택 소송 진행 중 — 새 사유 하나 · 유추 문구 없음", () => {
    only(run([sellCo(), other({ isLitigationHousing: true, litigationPending: true })], oneRight));
  });
  it("[V3b] 다른 주택 부득이 사유 — 새 사유 하나", () => {
    only(
      run(
        [sellCo(), other({ isUnavoidableReason: true, unavoidableResidenceYears: 2, acquisitionOfficialPrice: 200_000_000, unavoidableReasonUnresolved: true })],
        oneRight,
      ),
    );
  });
  it("[V3c] 다른 주택 의무기간 충족 전 임대(10호) — 새 사유 하나 · 의무기간 경고 없음", () => {
    only(run([sellCo(), other(rental)], oneRight, "2024-06-01"));
  });
  it("[V3d] 다른 주택 부득이 사유 기준시가 미입력 — 종전 중과(applicable true)에서 배제로 · 미입력 경고도 사라진다", () => {
    const u = { isUnavoidableReason: true, unavoidableResidenceYears: 2, unavoidableReasonUnresolved: true };
    only(run([sellCo(), other(u)], oneRight));
  });
  // 회귀 — 2주택(권리 0)의 다른 주택 경로와 1+1 양도 주택 자신의 경로는 바뀌지 않는다(확인 필요도 싣지 않는다).
  it("[V3e] 2주택 다른 주택 소송·부득이·10호·미입력 경고 — 종전 문구·근거 그대로 · 확인 필요 없음", () => {
    const lit = run([selling(), other({ isLitigationHousing: true, litigationPending: true })]);
    expect(types(lit)).toEqual(["litigation_housing_two_house"]);
    expect(lit.surchargeApplicable).toBe(false);
    expect(detail(lit)).toBe(`소송 진행 중인 주택 — 해당 주택 보유 · 2주택 중과배제 (${D}§167의10①7호·${D}§167의10①10호)`);
    expect(analogyWarnings(lit)).toHaveLength(0);
    const una = run([selling(), other({ isUnavoidableReason: true, unavoidableResidenceYears: 2, acquisitionOfficialPrice: 200_000_000, unavoidableReasonUnresolved: true })]);
    expect(types(una)).toEqual(["unavoidable_reason_two_house"]);
    expect(detail(una)).toContain(`해당 주택 보유 · 2주택 중과배제 (${D}§167의10①3호·${D}§167의10①10호)`);
    expect(analogyWarnings(una)).toHaveLength(0);
    const gen = run([selling(), other(rental)], {}, "2024-06-01");
    expect(types(gen)).toEqual(["only_general_two_house"]);
    expect(gen.surchargeApplicable).toBe(false);
    expect(detail(gen)).toMatch(new RegExp(`그 주택을 제외하고 1주택만 소유 \\(${D}§167의10①10호\\)$`));
    expect(gen.warnings.find((x) => x.includes("의무임대기간"))).toBe(DUTY_PERIOD_PENDING_WARNING);
    expect(analogyWarnings(gen)).toHaveLength(0);
    const und = run([selling(), other({ isUnavoidableReason: true, unavoidableResidenceYears: 2, unavoidableReasonUnresolved: true })]);
    expect(und.surchargeApplicable).toBe(true);
    expect(und.warnings.find((x) => x.includes("취득 당시 기준시가"))).toContain(`(${D}§167의10①3호)`);
    expect(analogyWarnings(und)).toHaveLength(0);
  });
  it("[V3f] 1+1 양도 주택 자신의 소송·부득이 — §167의11①8·4호 그대로 · 확인 필요 없음", () => {
    const lit = run([selling({ isLitigationHousing: true, litigationPending: true })], oneRight);
    expect(detail(lit)).toContain(`${LABEL_RIGHT} (${D}§167의11①8호)`);
    expect(detail(lit)).not.toContain("유추");
    expect(analogyWarnings(lit)).toHaveLength(0);
    const una = run(
      [selling({ isUnavoidableReason: true, unavoidableResidenceYears: 2, acquisitionOfficialPrice: 200_000_000, unavoidableReasonUnresolved: true })],
      oneRight,
    );
    expect(detail(una)).toContain(`${LABEL_RIGHT} (${D}§167의11①4호)`);
    expect(analogyWarnings(una)).toHaveLength(0);
  });
  it("[V3g] sellingHouseId가 houses에 없는 1+1 · 다른 주택 부득이 기준시가 미입력 — 유추 근거 경고 + 확인 필요 1건(엔진 직접 호출 전용)", () => {
    // route로는 닿지 않는다(독해) — Zod ⑫ `refineHouseExclusionInputs`(transfer-tax-schema-required-refines.ts:93-97)가 부득이 행 기준시가 미입력을 막는다.
    const und = run([other({ isUnavoidableReason: true, unavoidableResidenceYears: 2, unavoidableReasonUnresolved: true })], {
      ...oneRight,
      sellingHouseId: "rightX",
    });
    expect(und.effectiveHouseCount).toBe(2);
    expect(und.surchargeApplicable).toBe(true);
    expect(und.exclusionReasons).toEqual([]);
    expect(und.warnings).toEqual([
      `부득이한 사유로 취득한 주택의 **취득 당시 기준시가**가 입력되지 않아 3억원 이하 중과배제` +
        `(${D}§167의10①3호·${D}§167의10①10호 유추 — ${D}§167의11①에 대응 호 없음) 해당 여부를 판정하지 못했습니다`,
      leaf.HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE,
    ]);
  });
});

describe("MS-41 leaf 단위", () => {
  const hh = (countedRightCount: number, effectiveHouseCount: number) => ({ countedRightCount, effectiveHouseCount });
  it("twoRegimeBasis 4종 × 권리 {0, 1}", () => {
    expect(leaf.twoRegimeBasis("unavoidable", hh(0, 2))).toBe(`${D}§167의10①3호`);
    expect(leaf.twoRegimeBasis("unavoidable", hh(1, 2))).toBe(`${D}§167의11①4호`);
    expect(leaf.twoRegimeBasis("outside_capital", hh(0, 2))).toBe(`${D}§167의10①4호·§155⑧`);
    expect(leaf.twoRegimeBasis("outside_capital", hh(1, 2))).toBe(`${D}§167의11①5호·§155⑧`);
    expect(leaf.twoRegimeBasis("litigation", hh(0, 2))).toBe(`${D}§167의10①7호`);
    expect(leaf.twoRegimeBasis("litigation", hh(1, 2))).toBe(`${D}§167의11①8호`);
    expect(leaf.twoRegimeBasis("small_house", hh(0, 2))).toBe(`${D}§167의10①9호`);
    expect(leaf.twoRegimeBasis("small_house", hh(1, 2))).toBe(`${D}§167의11①9호`);
  });
  it("selfExclusionBasis 4분면", () => {
    const t = MULTI_HOUSE.INHERITED_5Y_EXCLUSION_BASIS;
    expect(leaf.selfExclusionBasis(t, hh(0, 3))).toBe(t);
    expect(leaf.selfExclusionBasis(t, hh(0, 2))).toBe(`${D}§167의10①2호`);
    expect(leaf.selfExclusionBasis(t, hh(1, 2))).toBe(`${D}§167의11①2호`);
    expect(leaf.selfExclusionBasis(t, hh(1, 3))).toBe(`${t}·§167의4③2호`);
  });
  it("D-6 두 형식 — 감면주택은 정의·준용, 어린이집 자기 배제는 준용 단독", () => {
    expect(surchargeExclusionBasis("x", hh(1, 2))).toBe(`${D}§167의3①5호·§167의11①2호`);
    expect(leaf.selfExclusionBasis(MULTI_HOUSE.DAYCARE_8_2_BASIS, hh(1, 2))).toBe(`${D}§167의11①2호`);
  });
  it("soleGeneralHouseBasis · twoRegimeLabel 2분면", () => {
    expect(leaf.soleGeneralHouseBasis(hh(0, 3))).toBe(`${D}§167의3①10호`);
    expect(leaf.soleGeneralHouseBasis(hh(1, 3))).toBe(`${D}§167의4③4호`);
    expect(leaf.twoRegimeLabel(hh(0, 2))).toBe("2주택 중과배제");
    // hh(2, 2)는 의도한 값이 아니라 현재 값을 고정한다 — 산입 주택 0 + 권리 2 세대도 「각 1개 세대」 라벨이 붙는다(결론 축은 V3와 같은 미결 영역).
    expect(leaf.twoRegimeLabel(hh(2, 2))).toBe(LABEL_RIGHT);
  });
});
