/**
 * MHS2612-COINH — 양도 주택 자체가 공동상속주택 소수지분이면 법 §104⑦ 세율을 적용하지 않는다(영 §167의3②2호 ·
 * 기획재정부 재산세제과-1188). 계획서 `docs/00-pm/multi-house-surcharge-menu-review-fixes/coinh-minority-selling.plan.md` §7.1.
 *
 * | 행 | 주장 |
 * |---|---|
 * | E1~E4 | 체계 4종(2주택·3주택+·1+1·합 3+) 모두 배제 · 근거만 다르다 |
 * | E5·E11·E12 | 대조군(최대지분·수유자·공동상속 아님)은 중과 유지 |
 * | E6·E7 | 한시 유예 창 안·밖 모두 새 사유 |
 * | E8·E10·E18 | 비조정·유효 1은 바뀌지 않는다(reasons []) |
 * | E9 | 상속 5년 이내 소수지분도 새 사유 |
 * | E13 | 2009.3.16.~2012.12.31. 취득 — type none이 되어 부칙 제14조① 세율 배제 표시가 사라진다 |
 * | E15 | 상속개시일 뒤 매입 지분 고정 확인 필요 1건 |
 * | E16 | 값 없음=소수지분(기존 계약) · 「모름」 표지=산입·중과 + 확인 필요 1건 |
 * | E17 | 다른 주택 0 · 권리 2 — 형제 규약대로 §167의11③(V-12) |
 * | E1′ | detail은 장기보유특별공제를 단정하지 않는다(보유 3년 미만이면 공제 0원) — 「중과에 따른 … 배제 없음」 |
 * | E14 | 양도 주택이 1호(지방 저가)에도 해당 — Step 4.5 `low_price_local_house`가 먼저 |
 * | T5 | 표 ⑤ 행별 간이 판정 — 소수지분 명부 행은 「배제」(새 사유) · headline은 중과 그대로 |
 * | MU | 겸용주택 양도 — 같은 오케스트레이터라 양도 겸용주택이 소수지분이면 함께 배제 |
 * | L1 | leaf `determineSurchargeExclusion` 직접 호출 — 유추 detail 전문(소송·부득이·10호)·NOTICE 고정 · 오케스트레이터 쪽은 상수만 |
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo } from "@/lib/tax-engine/multi-house-surcharge";
import { determineSurchargeExclusion } from "@/lib/tax-engine/multi-house-surcharge-exclusion";
import { DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH } from "@/lib/tax-engine/multi-house-surcharge-exclusion";
import { HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE } from "@/lib/tax-engine/surcharge-exclusion-basis";
import { CO_INHERITED_SELF } from "@/lib/tax-engine/legal-codes";
import { CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE } from "@/lib/tax-engine/legal-codes";
import { CO_INHERITED_SHARE_STATUS_UNCONFIRMED_NOTICE } from "@/lib/tax-engine/legal-codes";
import { judgeSurchargeRowSimplified } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";
import { makeMockRatesWithHouseEngine } from "../_helpers/mock-rates";
import { makeHouseInfo } from "../_helpers/mock-rates";
import { calcMixedUseTransferTaxIdN as calcMixedUseTransferTax } from "../_helpers/mixed-use-identity-std";
import { mixedUseCase14 } from "../_helpers/mixed-use-fixture";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import { defaultRules, mockRegulatedHistory, suspensionActive, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const GANGNAM = "11680";
const SEOCHO = "11650";
const NEW_TYPE = "co_inherited_minor_share_house";

const presale = (id = "p1") => ({
  id,
  type: "presale_right" as const,
  acquisitionDate: new Date("2022-03-01"),
  region: "capital" as const,
  regionCriteria: "REGION" as const,
  rightValue: 500_000_000,
});
const sellMinor = (over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouse("sell", {
    regionCode: GANGNAM,
    acquisitionDate: new Date("2015-01-01"),
    officialPrice: 400_000_000,
    isInherited: true,
    inheritedDate: new Date("2010-01-01"),
    isCoInherited: true,
    isLargestCoInheritedShareholder: false,
    ...over,
  });
const other = (id: string, over: Partial<HouseInfo> = {}): HouseInfo =>
  makeHouse(id, { regionCode: SEOCHO, acquisitionDate: new Date("2018-01-01"), officialPrice: 500_000_000, ...over });

const run = (
  houses: HouseInfo[],
  over: Parameters<typeof makeInput>[1] = {},
  td = "2026-08-01",
  suspension = suspensionNone,
) =>
  determineMultiHouseSurcharge(
    makeInput(houses, { sellingHouseId: "sell", transferDate: new Date(td), ...over }),
    defaultRules,
    mockRegulatedHistory,
    suspension,
    true,
  );
const types = (r: { exclusionReasons: { type: string }[] }) => r.exclusionReasons.map((e) => e.type);
const detail = (r: { exclusionReasons: { detail: string }[] }) => r.exclusionReasons[0]?.detail ?? "";
const oneRight = { presaleRights: [presale()] };
const twoRights = { presaleRights: [presale("p1"), presale("p2")] };

describe("MHS2612-COINH — 양도 주택 자체가 공동상속 소수지분", () => {
  it("[E1] A+B+C 2주택 — 배제 · §167의10② 준용", () => {
    const r = run([sellMinor(), other("b"), other("c")]);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeApplicable).toBe(false);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.TWO_HOUSE_BASIS);
    expect(detail(r)).toContain("재산세제과-1188");
  });
  it("[E2] A+B+C+D 3주택 이상 — 배제 · §167의3②2호 직접", () => {
    const r = run([sellMinor(), other("b"), other("c"), other("d")]);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.THREE_HOUSE_BASIS);
    expect(detail(r)).not.toContain("§167의10");
  });
  it("[E3] A+B+분양권1(1+1) — 배제 · §167의11③ 준용", () => {
    const r = run([sellMinor(), other("b")], oneRight);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.HOUSE_RIGHT_ONE_EACH_BASIS);
  });
  it("[E4] A+B+분양권2(합 3) — 배제 · §167의4④ 준용", () => {
    const r = run([sellMinor(), other("b")], twoRights);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.HOUSE_RIGHT_3PLUS_BASIS);
  });
  it("[E5] 대조군 — 최대지분(소유자로 보는 상속인)은 산입·중과 유지", () => {
    const big = { isLargestCoInheritedShareholder: true };
    expect(run([sellMinor(big), other("b")]).surchargeType).toBe("multi_house_2");
    expect(run([sellMinor(big), other("b"), other("c")]).surchargeType).toBe("multi_house_3plus");
    expect(types(run([sellMinor(big), other("b"), other("c")]))).not.toContain(NEW_TYPE);
  });
  it("[E6] 한시 유예 창 안 — 새 사유가 유예보다 앞 · isSurchargeSuspended false", () => {
    const r = run([sellMinor(), other("b"), other("c")], {}, "2024-06-01", suspensionActive);
    expect(r.surchargeType).toBe("none");
    expect(r.isSurchargeSuspended).toBe(false);
    expect(types(r)).toEqual([NEW_TYPE]);
  });
  it("[E7] 유예 창 밖 — E1과 같다", () => {
    const r = run([sellMinor(), other("b"), other("c")], {}, "2026-08-01", suspensionActive);
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(r.surchargeType).toBe("none");
  });
  it("[E8] 비조정(강릉) — reasons [] 그대로", () => {
    const r = run([sellMinor({ regionCode: "51150" }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("none");
    expect(r.exclusionReasons).toEqual([]);
  });
  it("[E9] 상속 5년 이내 소수지분 — 결론 같고 사유는 새 타입", () => {
    const r = run([sellMinor({ inheritedDate: new Date("2024-01-01") }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
  });
  it("[E10] A+B(유효 1) — reasons [] 그대로", () => {
    const r = run([sellMinor(), other("b")]);
    expect(r.effectiveHouseCount).toBe(1);
    expect(r.exclusionReasons).toEqual([]);
  });
  it("[E11] 수유자 + 소수지분 — 중과 유지 + 기존 확인 필요", () => {
    const r = run([sellMinor({ nonHeirBequest: true }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(types(r)).not.toContain(NEW_TYPE);
    expect(r.warnings.filter((w) => w.includes("유증·사인증여"))).toHaveLength(1);
  });
  it("[E12] 공동상속 아님 / 상속 아님+공동상속 — 중과 유지", () => {
    const a = run([sellMinor({ isCoInherited: false }), other("b"), other("c")]);
    expect(a.surchargeType).toBe("multi_house_3plus");
    const b = run([sellMinor({ isInherited: false }), other("b"), other("c")]);
    expect(b.surchargeType).toBe("multi_house_3plus");
    expect(types(a)).not.toContain(NEW_TYPE);
    expect(types(b)).not.toContain(NEW_TYPE);
  });
  it("[E13] 2010 취득 상속(부칙 제14조① 창) A+B+C — type none · 세율 배제 표시 없음", () => {
    const r = run([sellMinor({ acquisitionDate: new Date("2010-06-01") }), other("b"), other("c")]);
    expect(r.surchargeType).toBe("none");
    expect(r.surchargeApplicable).toBe(false);
    expect(r.rateSurchargeStatutoryExcluded).toBeUndefined();
  });
  it("[E15] 매입 지분 고정 확인 필요 — 정확히 1건", () => {
    const r = run([sellMinor(), other("b"), other("c")]);
    expect(r.warnings.filter((w) => w === CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE)).toHaveLength(1);
  });
  it("[E16a] isLargest 값 없음(API 직접 호출 기존 계약) — 소수지분으로 본다", () => {
    const r = run([sellMinor({ isLargestCoInheritedShareholder: undefined }), other("b"), other("c")]);
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(r.surchargeType).toBe("none");
  });
  it("[E16b] 「모름」 표지 — 산입·중과 + 확인 필요 1건 · 새 사유 없음", () => {
    const r = run([
      sellMinor({ isLargestCoInheritedShareholder: undefined, coInheritedShareStatusUnconfirmed: true }),
      other("b"),
      other("c"),
    ]);
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(types(r)).not.toContain(NEW_TYPE);
    expect(r.warnings.filter((w) => w === CO_INHERITED_SHARE_STATUS_UNCONFIRMED_NOTICE)).toHaveLength(1);
    expect(r.warnings).not.toContain(CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE);
  });
  it("[E16c] 모름 표지가 있어도 지위를 답했으면(isLargest 명시) 그 답이 우선", () => {
    const r = run([sellMinor({ coInheritedShareStatusUnconfirmed: true }), other("b"), other("c")]);
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(r.warnings).not.toContain(CO_INHERITED_SHARE_STATUS_UNCONFIRMED_NOTICE);
  });
  it("[E17] A+분양권2(다른 주택 0) — 배제 · 근거는 형제 규약(§167의11③)", () => {
    const r = run([sellMinor()], twoRights);
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual([NEW_TYPE]);
    expect(detail(r)).toContain(CO_INHERITED_SELF.HOUSE_RIGHT_ONE_EACH_BASIS);
  });
  it("[E1′] detail은 장기보유특별공제 적용을 단정하지 않는다 — 공제액은 보유기간이 정한다", () => {
    const r = run([sellMinor(), other("b"), other("c")]);
    expect(detail(r)).toContain("법 §104⑦ 세율 비적용 · 중과에 따른 장기보유특별공제 배제 없음");
    expect(detail(r)).not.toContain("장기보유특별공제 적용");
  });
  it("[E14] 양도 주택이 1호(지방 저가)에도 해당 — Step 4.5 low_price_local_house가 먼저 · 새 사유 없음", () => {
    // 1호는 수도권·광역시 밖이라 조정대상지역과 겹치는 시료가 드물다 — regionCode 없이 legacy `non_capital` + isRegulatedFallback true.
    const r = run([sellMinor({ regionCode: undefined, region: "non_capital", officialPrice: 90_000_000 }), other("b"), other("c")]);
    expect(r.isRegulatedAtTransfer).toBe(true);
    expect(r.surchargeType).toBe("none");
    expect(types(r)).toEqual(["low_price_local_house"]);
    expect(r.warnings).not.toContain(CO_INHERITED_SELF_PURCHASED_SHARE_NOTICE);
  });
  it("[E18] A+분양권1(유효 1) — reasons [] 그대로", () => {
    const r = run([sellMinor()], oneRight);
    expect(r.effectiveHouseCount).toBe(1);
    expect(r.exclusionReasons).toEqual([]);
  });
});

describe("MHS2612-COINH T5 — 표 ⑤ 행별 간이 판정의 소수지분 명부 행", () => {
  const TD = new Date("2026-09-18");
  const rates = parseRatesFromMap(loadFallbackTransferRates(TD));
  const house = (id: string, regionCode: string, over: Record<string, unknown> = {}) => ({
    id, acquisitionDate: new Date("2015-01-01"), officialPrice: 500_000_000, region: "capital", regionCode,
    isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, ...over,
  });
  const minorRow = { isInherited: true, inheritedDate: new Date("2010-01-01"), isCoInherited: true, isLargestCoInheritedShareholder: false };
  const input = (h2: Record<string, unknown>) =>
    baseTransferInput({
      transferDate: TD, acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
      householdHousingCount: 3, residencePeriodMonths: 0, sellingHouseId: "selling",
      houses: [house("selling", "1168010100"), house("h2", "1165010100", h2), house("h3", "1165010100")] as TransferTaxInput["houses"],
    } as Partial<TransferTaxInput>);
  it("[T5] 소수지분 명부 행 h2 — 행 판정은 배제(새 사유) · h3 행·headline은 중과(유효 2)", () => {
    const i = input(minorRow);
    const h2 = judgeSurchargeRowSimplified(i, rates, "h2")!.result;
    expect(h2.surchargeType).toBe("none");
    expect(types(h2)).toEqual([NEW_TYPE]);
    const h3 = judgeSurchargeRowSimplified(i, rates, "h3")!.result;
    expect(h3.surchargeType).toBe("multi_house_2");
    const head = runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
    expect(head.surchargeType).toBe("multi_house_2");
    expect(head.effectiveHouseCount).toBe(2);
  });
  it("[T5c] 대조군 — 같은 행이 최대지분이면 행 판정도 중과(3주택 이상)", () => {
    const h2 = judgeSurchargeRowSimplified(input({ ...minorRow, isLargestCoInheritedShareholder: true }), rates, "h2")!.result;
    expect(h2.surchargeType).toBe("multi_house_3plus");
    expect(types(h2)).not.toContain(NEW_TYPE);
  });
});

describe("MHS2612-COINH MU — 겸용주택 양도(같은 오케스트레이터)", () => {
  const AFTER = new Date("2026-06-01");
  const mh = (sellingOver: Record<string, unknown>) =>
    ({
      houses: [
        makeHouseInfo("selling", sellingOver),
        makeHouseInfo("h2", { acquisitionDate: new Date("2015-03-01") }),
        makeHouseInfo("h3", { acquisitionDate: new Date("2015-03-01") }),
      ],
      sellingHouseId: "selling",
      presaleRights: [],
      isOneHousehold: true,
      isRegulatedArea: true,
    }) as NonNullable<MixedUseAssetInput["multiHouse"]>;
  const runMixed = (sellingOver: Record<string, unknown>) =>
    calcMixedUseTransferTax(
      3_000_000_000,
      AFTER,
      { ...mixedUseCase14(), isOneHouseExempt: false, multiHouse: mh(sellingOver) },
      makeMockRatesWithHouseEngine(),
    );
  it("[MU] 양도 겸용주택이 소수지분 — 판정이 생기고(R-9) 새 사유로 배제 · 대조군(공동상속 아님)은 3주택 이상 중과", () => {
    const minor = runMixed({ isInherited: true, inheritedDate: new Date("2010-01-01"), isCoInherited: true, isLargestCoInheritedShareholder: false });
    expect(minor.multiHouseSurcharge).toBeDefined();
    expect(minor.multiHouseSurcharge!.surchargeType).toBe("none");
    expect(minor.multiHouseSurcharge!.exclusionReasons.map((e) => e.type)).toEqual([NEW_TYPE]);
    const plain = runMixed({});
    expect(plain.multiHouseSurcharge!.surchargeType).toBe("multi_house_3plus");
    expect(minor.total.transferTax).toBeLessThan(plain.total.transferTax);
  });
});

describe("MHS2612-COINH L1 — leaf 직접 호출 (P-06-V3 유추 분기 고정)", () => {
  // 종전 ms41 V3·V3b·V3c(base af05ed554)가 오케스트레이터로 단언하던 detail 전문을 leaf 직접 호출로 옮겼다 —
  //   Step 4.6 뒤로 오케스트레이터는 이 갈래에 닿지 않는다(O-6: 삭제하지 않음). basis·label 뮤테이션을 이 블록이 잡는다.
  const D = "소득세법 시행령 ";
  const TAIL = `유추 — ${D}§167의11①에 대응 호 없음`;
  const LABEL = "주택과 조합원입주권·분양권 각 1개 세대 — 2주택 중과배제 유추";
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
  const leaf = (b: HouseInfo, td = "2026-08-01") => {
    const input = makeInput([sellMinor(), b], { sellingHouseId: "sell", transferDate: new Date(td), presaleRights: [presale()] });
    return determineSurchargeExclusion(input, 2, suspensionNone, null, new Set(["sell"]), false, 1, [presale()]);
  };
  const noticeCount = (r: { warnings?: string[] }) => (r.warnings ?? []).filter((w) => w === HOUSE_RIGHT_OTHER_HOUSE_ANALOGY_NOTICE).length;
  it("[L1] 다른 주택 소송 진행 중 — detail 전문(§167의10①7호·10호 유추) · NOTICE 1건", () => {
    const r = leaf(other("b", { isLitigationHousing: true, litigationPending: true }));
    expect(r.isExcluded).toBe(true);
    expect(r.exclusionReasons.map((e) => e.type)).toEqual(["litigation_housing_two_house"]);
    expect(r.exclusionReasons[0].detail).toBe(
      `소송 진행 중인 주택 — 해당 주택 보유 · ${LABEL} (${D}§167의10①7호·${D}§167의10①10호 ${TAIL})`,
    );
    expect(noticeCount(r)).toBe(1);
  });
  it("[L1b] 다른 주택 부득이 사유 — detail(§167의10①3호·10호 유추) · NOTICE 1건", () => {
    const r = leaf(
      other("b", { isUnavoidableReason: true, unavoidableResidenceYears: 2, acquisitionOfficialPrice: 200_000_000, unavoidableReasonUnresolved: true }),
    );
    expect(r.exclusionReasons.map((e) => e.type)).toEqual(["unavoidable_reason_two_house"]);
    expect(r.exclusionReasons[0].detail).toContain(`해당 주택 보유 · ${LABEL} (${D}§167의10①3호·${D}§167의10①10호 ${TAIL})`);
    expect(noticeCount(r)).toBe(1);
  });
  it("[L1c] 다른 주택 의무기간 충족 전 임대(10호 only_general) — detail(§167의10①10호 유추) · NOTICE 1건", () => {
    const r = leaf(other("b", rental), "2024-06-01");
    expect(r.exclusionReasons.map((e) => e.type)).toEqual(["only_general_two_house"]);
    expect(r.exclusionReasons[0].detail).toContain(`그 주택을 제외하고 1주택만 소유 · ${LABEL} (${D}§167의10①10호 ${TAIL})`);
    expect(noticeCount(r)).toBe(1);
  });
  it("[L1d] 오케스트레이터 쪽(의무기간 경고 선택·otherAnalogy)은 닿지 않는다 — 상수 문자열만 고정(알려진 한계)", () => {
    expect(DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH).toContain(`(${D}§167의3④ · ${D}§167의10①10호 ${TAIL})`);
    expect(DUTY_PERIOD_PENDING_WARNING_HOUSE_RIGHT_ONE_EACH).not.toContain("§167의4④");
  });
});
