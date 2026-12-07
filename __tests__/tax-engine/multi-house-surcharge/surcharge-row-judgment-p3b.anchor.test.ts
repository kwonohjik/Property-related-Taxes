/**
 * anchor — 다주택 중과 판정 메뉴 P3b: 판정 단계 · 행별 간이 판정 · 민감도 (계획서 §4.3·§4.5 · MH-P3·P5·P7·P10).
 */
import { describe, it, expect } from "vitest";
import {
  decisionStageOf,
  judgeSurchargeRowSimplified,
  judgeSurchargeRows,
  rowJudgmentHouses,
  surchargeRowSensitivity,
} from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import { assembleSurchargeHouseSet, runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import type { MultiHouseSurchargeResult } from "@/lib/tax-engine/types/multi-house-surcharge.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

// 중과 한시 유예(2022.5.10~2026.5.9)가 끝난 뒤
const TD = new Date("2026-09-18");
const rates = parseRatesFromMap(loadFallbackTransferRates(TD));
const house = (id: string, regionCode: string | undefined, over: Record<string, unknown> = {}) => ({
  id, acquisitionDate: new Date("2015-01-01"), officialPrice: 500_000_000, region: "capital", regionCode,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, ...over,
});
const GANGNAM = "1168010100"; // 강남 — 12의2 나·다목 4개월 지역
const SEOCHO = "1165010100"; // 서초 — 4개월 지역
const GANGNEUNG = "5115010100"; // 강릉 — 비조정
function input(houses: object[], over: Partial<TransferTaxInput> = {}): TransferTaxInput {
  return baseTransferInput({
    transferDate: TD, acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: houses.length, residencePeriodMonths: 0,
    houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling", ...over,
  } as Partial<TransferTaxInput>);
}
const headlineOf = (i: TransferTaxInput) =>
  runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;

describe("MH-P7 decisionStageOf — 반환 경로별", () => {
  const base: MultiHouseSurchargeResult = {
    effectiveHouseCount: 2, rawHouseCount: 2, excludedHouses: [], isRegulatedAtTransfer: true,
    surchargeApplicable: false, surchargeType: "none", isSurchargeSuspended: false, exclusionReasons: [], warnings: [],
  };
  it("[DS-1] 신호 분류 7갈래", () => {
    expect(decisionStageOf({ ...base, effectiveHouseCount: 1 })).toBe("one_house_or_less");
    expect(decisionStageOf({ ...base, isRegulatedAtTransfer: false })).toBe("not_regulated");
    expect(decisionStageOf({ ...base, exclusionReasons: [{ type: "low_price_local_house", detail: "" }] })).toBe("self_low_price");
    expect(decisionStageOf({ ...base, effectiveHouseCount: 3, exclusionReasons: [{ type: "only_one_remaining", detail: "" }] })).toBe("only_one_remaining");
    expect(decisionStageOf({ ...base, exclusionReasons: [{ type: "cultural_heritage", detail: "" }] })).toBe("excluded");
    expect(decisionStageOf({ ...base, surchargeType: "multi_house_2", isSurchargeSuspended: true })).toBe("suspended");
    expect(decisionStageOf({ ...base, surchargeType: "multi_house_2", surchargeApplicable: true })).toBe("surcharged");
  });
  it("[DS-2] 엔진 실행 — 1주택 · 비조정 · 중과 · 배제", () => {
    expect(decisionStageOf(headlineOf(input([house("selling", GANGNAM)])))).toBe("one_house_or_less");
    expect(decisionStageOf(headlineOf(input([house("selling", GANGNEUNG), house("h2", GANGNAM)])))).toBe("not_regulated");
    expect(decisionStageOf(headlineOf(input([house("selling", GANGNAM), house("h2", SEOCHO)])))).toBe("surcharged");
    expect(decisionStageOf(headlineOf(input([house("selling", GANGNAM, { isCulturalHeritage: true }), house("h2", SEOCHO)])))).toBe("excluded");
  });
});

describe("MH-P3·P10 행 간이 판정의 집합과 정밀 판정 일치", () => {
  it("[RJ-1] 양도 행위 사실이 없는 폼 — 양도 주택을 간이 판정하면 headline과 같다", () => {
    const i = input([house("selling", GANGNAM), house("h2", SEOCHO), house("h3", GANGNEUNG)]);
    const h = headlineOf(i);
    const s = judgeSurchargeRowSimplified(i, rates, "selling")!.result;
    expect(s.surchargeType).toBe(h.surchargeType);
    expect(s.effectiveHouseCount).toBe(h.effectiveHouseCount);
    expect(s.exclusionReasons.map((e) => e.type)).toEqual(h.exclusionReasons.map((e) => e.type));
  });
  it("[RJ-2] 행 판정 집합 = STEP 0.5 집합(id 순서까지) · 원래 양도 주택의 11호 계약 사실은 지운다", () => {
    const i = input([
      house("selling", GANGNAM, { contractDate: new Date("2017-01-01"), saleDepositReceived: true }),
      house("h2", SEOCHO),
    ]);
    const hs = rowJudgmentHouses(i, rates, "h2")!;
    expect(hs.map((h) => h.id)).toEqual(assembleSurchargeHouseSet(i, rates)!.rawHouses.map((h) => h.id));
    const sold = hs.find((h) => h.id === "selling")!;
    expect(sold.contractDate).toBeUndefined();
    expect(sold.saleDepositReceived).toBeUndefined();
  });
});

describe("MH-P10 명부와 판정 집합이 갈리는 경우 — §155⑳ 불성립 임대 호(카드)", () => {
  // 가목 2019 등록 · 요건 미확인 → §155⑳ 불성립 → STEP 0.5가 카드 임대 호를 명부에 더한다(`cardRentalSurchargeHouses`).
  const UNIT = {
    businessRegistrationDate: new Date("2019-03-01"), rentalRegistrationDate: new Date("2019-03-01"),
    rentalCategory: "long_general", rentalAcquisitionType: "purchase", isApartment: false, region: "seoul-metro",
    isExcluded918Rule: false, standardPriceAtRentalStart: 250_000_000, hasMinimum2Units: false, rentalMonths: 90,
    rentalAutoTermination: false, requirementsConfirmed: false,
  };
  it("[RJ-3] 행 판정 집합에 카드 임대 호가 들어간다(원 명부가 아니라 STEP 0.5 집합)", () => {
    const i = input([house("selling", GANGNAM), house("h2", SEOCHO)], {
      residencePeriodMonths: 48,
      rentalHousingException: { applyException: true, scenario: "A", rentalUnits: [UNIT] } as unknown as TransferTaxInput["rentalHousingException"],
    });
    const setIds = assembleSurchargeHouseSet(i, rates)!.rawHouses.map((h) => h.id);
    expect(setIds.length).toBeGreaterThan(2); // 구별력 — 카드 행이 실제로 더해졌다
    expect(rowJudgmentHouses(i, rates, "h2")!.map((h) => h.id)).toEqual(setIds);
  });
});

describe("MH-P5 민감도 — 간이 결과가 중과일 때만", () => {
  // MHS2612-MS-73 — SN-1은 나·다목 4개월 마지막 날(2026-09-09) 안의 양도일로 옮긴다. 모듈 TD(2026-09-18)는 마지막 날 뒤라 S3가 성립할 수 없다(MS-32).
  //   모듈 상수 TD·rates는 다른 케이스가 쓰므로 그대로 둔다.
  const TD_S3 = new Date("2026-09-01");
  const rates_S3 = parseRatesFromMap(loadFallbackTransferRates(TD_S3));
  it("[SN-1] 2주택 강남(양도)+서초 · 2026-09-01 — 서초 행은 중과 · S1(§155 의제)·S3(나·다목 4개월 · 늦어도 2026-09-09)이 결론을 바꿀 수 있다 (S2는 서울+서울이라 없다)", () => {
    const i = input([house("selling", GANGNAM), house("h2", SEOCHO)], { transferDate: TD_S3 });
    const headline = runMultiHouseSurchargeStep(i, rates_S3, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
    const rows = judgeSurchargeRows(i, rates_S3, headline);
    const seocho = rows.find((r) => r.houseId === "h2")!;
    expect(seocho.basis).toBe("simplified");
    expect(seocho.stage).toBe("surcharged");
    expect(seocho.sensitivity.map((s) => s.id)).toEqual(["S1", "S3"]);
    expect(seocho.sensitivity.find((s) => s.id === "S3")!.message).toContain("4개월");
    expect(seocho.sensitivity.find((s) => s.id === "S3")!.message).toContain("2026-09-09");
    expect(rows.find((r) => r.houseId === "selling")!.basis).toBe("headline");
  });
  it("[SN-2] 간이 결과가 중과가 아니면 민감도 없음(비조정 행)", () => {
    const i = input([house("selling", GANGNAM), house("h2", GANGNEUNG)]);
    const row = judgeSurchargeRows(i, rates, headlineOf(i)).find((r) => r.houseId === "h2")!;
    expect(row.stage).toBe("not_regulated");
    expect(row.sensitivity).toEqual([]);
  });
  it("[SN-3] 소재지 코드 없는 행 — 조정대상지역으로 본다(모름 = 불리) · regionCodeMissing", () => {
    const i = input([house("selling", GANGNEUNG), house("h2", undefined)], { isRegulatedArea: false });
    const row = judgeSurchargeRows(i, rates, headlineOf(i)).find((r) => r.houseId === "h2")!;
    expect(row.regionCodeMissing).toBe(true);
    expect(row.result.isRegulatedAtTransfer).toBe(true);
  });
  // MHS2612-MS-43 (Q-4) — S1(§155 의제로 배제될 수 있음)은 1세대일 때만. 「1세대 아님」은 그 특례가 닫힌 채로 선택한 결론이다. S2·S3는 1세대와 무관하다.
  //   MHS2612-MS-33·32 재기준(P-10-a · 검토 S01) — 모듈 TD 2026-09-18 + 강남·서초는 S2(수도권 게이트)·S3(마지막 날 2026-09-09)가 성립할 수 없어, S2·S3가 살아 있는 시료로 옮겼다.
  const sens = (houses: object[], over: Partial<TransferTaxInput>, rowId: string) => {
    const i = input(houses, { transferDate: TD_S3, ...over });
    const headline = runMultiHouseSurchargeStep(i, rates_S3, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
    return judgeSurchargeRows(i, rates_S3, headline).find((r) => r.houseId === rowId)!.sensitivity.map((s) => s.id);
  };
  it("[SN-4] 양도 강릉 + 행 서초 2015 · 2026-09-01 — 1세대 ON은 S1·S2·S3 / OFF는 S1만 없다(S2·S3 유지)", () => {
    const two = [house("selling", GANGNEUNG), house("h2", SEOCHO)];
    expect(sens(two, { isOneHousehold: true, isRegulatedArea: false }, "h2")).toEqual(["S1", "S2", "S3"]);
    expect(sens(two, { isOneHousehold: false, isRegulatedArea: false }, "h2")).toEqual(["S2", "S3"]);
  });
  it("[SN-5] 3주택 강남+서초+서초 · 2026-09-01 — 두 행 ON은 S1·S3 / OFF는 S3 (S1만 없다)", () => {
    const three = [house("selling", GANGNAM), house("h2", SEOCHO), house("h3", SEOCHO)];
    for (const id of ["h2", "h3"]) {
      expect(sens(three, { isOneHousehold: true }, id)).toEqual(["S1", "S3"]);
      expect(sens(three, { isOneHousehold: false }, id)).toEqual(["S3"]);
    }
  });
  it("[SN-6] 2023.2.28. 전 양도(2021-06-01) 2주택 강남+해운대 — 구 호 후보가 없어 ON·OFF 모두 S2만 (S1 없음)", () => {
    const two = [house("selling", GANGNAM), house("h2", "2635010100")];
    const d = { transferDate: new Date("2021-06-01") };
    // 이 파일의 rates_S3는 2026 값이라 양도일이 다른 시료는 따로 잰다
    const rates21 = parseRatesFromMap(loadFallbackTransferRates(d.transferDate));
    for (const on of [true, false]) {
      const i = input(two, { ...d, isOneHousehold: on });
      const headline = runMultiHouseSurchargeStep(i, rates21, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
      expect(judgeSurchargeRows(i, rates21, headline).find((r) => r.houseId === "h2")!.sensitivity.map((s) => s.id)).toEqual(["S2"]);
    }
  });
});

/**
 * MHS2612-MS-09 S7 — 구 §167의11①6·7호 합가 전 보유 구성. 표 ⑤ 행별 간이 판정은 선언을 넘기지 않아(일부러) 행은 「모름」으로 중과가 되고,
 * 선언하면 결론이 바뀔 때만 S7이 붙는다. 시료: 양도 주택(전주 저가 · 1호 불산입) + 강남 주택 `gn` 2015 + 강남 입주권 2015 · 혼인 2019-06-01 · 양도 2021-06-01.
 */
describe("MHS2612-MS-09 S7 — 합가 전 보유 구성 모름 행 민감도", () => {
  const TD7 = new Date("2021-06-01");
  const rates7 = parseRatesFromMap(loadFallbackTransferRates(TD7));
  const right = { id: "rt", type: "redevelopment_right" as const, memberOrigin: "successor" as const, acquisitionDate: new Date("2015-01-01"), region: "capital" as const, regionCode: GANGNAM };
  const i7 = (over: Partial<TransferTaxInput> = {}) =>
    input([house("selling", "4511110100", { region: "non_capital", officialPrice: 200_000_000 }), house("gn", GANGNAM)], {
      transferDate: TD7,
      householdHousingCount: 2,
      presaleRights: [right],
      marriageMerge: { marriageDate: new Date("2019-06-01") },
      isFirstTransferredInMerge: true,
      ...over,
    });
  const row = (i: TransferTaxInput) => judgeSurchargeRows(i, rates7, undefined).find((r) => r.houseId === "gn")!;

  it("[S7-1] gn 행 — 간이 판정 중과(모름 = 불성립) · S7 1건 · 문구에 구 7호 근거 상수", () => {
    const r = row(i7());
    expect(r.basis).toBe("simplified");
    expect(r.stage).toBe("surcharged");
    const s7 = r.sensitivity.filter((s) => s.id === "S7");
    expect(s7).toHaveLength(1);
    expect(s7[0].message).toContain(MULTI_HOUSE.HOUSE_RIGHT_MARRIAGE_MERGE_BASIS_OLD);
    expect(s7[0].message).toContain("「주택 1채만 갖고 있었다」");
  });
  it("[S7-2] RW-2 배선 가드 — 간이 판정 입력에 합가 전 보유 구성 선언이 넘어가지 않는다(양도 주택 한 채에 묶인 사실)", () => {
    const withDecl = i7({ mergedHouseholdFirstHouse: { kind: "house_only" } });
    const simplified = judgeSurchargeRowSimplified(withDecl, rates7, "gn")!;
    expect("mergedHouseholdFirstHouse" in simplified.input).toBe(false);
    expect(simplified.result.surchargeApplicable).toBe(true);
    expect(row(withDecl).sensitivity.map((s) => s.id)).toContain("S7");
  });
  it("[S7-3] 구 호 시기 밖(2023-03-01) — S7 없음", () => {
    const late = new Date("2023-03-01");
    const lateRates = parseRatesFromMap(loadFallbackTransferRates(late));
    const i = i7({ transferDate: late });
    const r = judgeSurchargeRows(i, lateRates, undefined).find((x) => x.houseId === "gn")!;
    expect(r.sensitivity.map((s) => s.id)).not.toContain("S7");
  });
  it("[S7-4] 비중과 행은 민감도 평가 자체가 없다(가드 `:144` 뒤)", () => {
    const simplified = judgeSurchargeRowSimplified(i7({ marriageMerge: undefined }), rates7, "gn")!;
    // 합가 없음 → 구 7호 반사실로도 배제가 서지 않으므로 S7이 없다
    expect(surchargeRowSensitivity(simplified, rates7).map((s) => s.id)).not.toContain("S7");
  });
});

/**
 * MHS2612-MS-36 S4 — 배우자 보유 명부 행의 표 ⑤ 간이 판정은 양도자가 본인이라 ⑨ 차감을 반영하지 못한다. 배우자를 양도자로 본 반사실로
 * 결론이 갈리면 결론은 그대로 두고 확인 필요(S4)를 단다(Q-1 확정문 · 비중과 행 포함 — 0-11).
 * 시료(vB-C32-01 S-A): 본인 selling + h1(seller_side) · 배우자 h2(counterpart · 「예」) · 혼인 2020-01-01 · 양도 2021-06-01.
 */
describe("MHS2612-MS-36 S4 — 배우자를 양도자로 본 반사실", () => {
  const TD4 = new Date("2021-06-01");
  const rates4 = parseRatesFromMap(loadFallbackTransferRates(TD4));
  const S4_MESSAGE = "배우자 소유 주택이라 파는 사람 기준으로 주택 수가 달라집니다 — 이 주택으로 바꿔 판정해 확인하세요";
  const yes = { spouseHeldAtTransfer: "yes", isSpouseOwned: true };
  const i4 = (houses: object[], over: Partial<TransferTaxInput> = {}) =>
    input(houses, {
      transferDate: TD4, householdHousingCount: houses.length,
      marriageMerge: { marriageDate: new Date("2020-01-01"), newAcquisitionSinceMarriage: "no" },
      ...over,
    });
  const base = (extra: object[] = [], over: Partial<TransferTaxInput> = {}) =>
    i4([
      house("selling", GANGNAM), house("h1", SEOCHO, { mergeOrigin: "seller_side" }),
      house("h2", GANGNAM, { mergeOrigin: "counterpart_side", ...yes }), ...extra,
    ], over);
  const rowOf = (i: TransferTaxInput, id: string) => judgeSurchargeRows(i, rates4, undefined).find((r) => r.houseId === id)!;
  const ids = (i: TransferTaxInput, id: string) => rowOf(i, id).sensitivity.map((s) => s.id);

  it("[S4-1] 본인 1 + seller_side 1 + 배우자 보유 행 — h2 행: 결론 중과 그대로 · S4 문구 = Q-1 확정문", () => {
    const r = rowOf(base(), "h2");
    expect(r.result.surchargeType).toBe("multi_house_3plus");
    expect(r.result.effectiveHouseCount).toBe(3);
    const s4 = r.sensitivity.filter((s) => s.id === "S4");
    expect(s4).toHaveLength(1);
    expect(s4[0].message).toBe(S4_MESSAGE);
    expect(ids(base(), "h2")).toEqual(["S4", "S1"]); // 형제 민감도 S1 보존(S4가 S1을 지우지 않는다)
  });
  it("[S4-4b] 한시 유예 행(surchargeApplicable=false)에도 S4 — S4는 가드 앞에서 평가한다(0-11)", () => {
    const d = new Date("2023-06-01");
    const r = parseRatesFromMap(loadFallbackTransferRates(d));
    const i = base([], { transferDate: d });
    const row = judgeSurchargeRows(i, r, undefined).find((x) => x.houseId === "h2")!;
    expect(row.stage).toBe("suspended");
    expect(row.result.surchargeApplicable).toBe(false);
    expect(row.sensitivity.map((x) => x.id)).toContain("S4");
  });
  it("[S4-2] 본인 2 + 배우자 2 — 배우자 쪽 두 행 모두 S4", () => {
    const i = i4([
      house("selling", GANGNAM), house("h1", SEOCHO, { mergeOrigin: "seller_side" }),
      house("h2", GANGNAM, { mergeOrigin: "counterpart_side", ...yes }), house("h3", SEOCHO, { mergeOrigin: "counterpart_side", ...yes }),
    ]);
    expect(rowOf(i, "h2").result.surchargeType).toBe("multi_house_3plus");
    expect(ids(i, "h2")).toContain("S4");
    expect(ids(i, "h3")).toContain("S4");
  });
  it("[S4-3] 혼인 5년 경과 양도(2025-06-02) — 두 관점 모두 창이 닫혀 S4 없음", () => {
    const d = new Date("2025-06-02");
    const r5 = parseRatesFromMap(loadFallbackTransferRates(d));
    const r = judgeSurchargeRows(base([], { transferDate: d }), r5, undefined).find((x) => x.houseId === "h2")!;
    expect(r.sensitivity.map((s) => s.id)).not.toContain("S4");
  });
  it("[S4-4] 비중과 행 — 반사실로 결론이 갈리지 않으면 S4 없음 · 비중과→중과 시료는 격자 실측에서 찾지 못했다(V6)", () => {
    // 격자(양도 주택 지역 2 × 행 3개(지역·합가 전 보유자·응답·취득일 각 2) + 4행째 선택)를 훑어 비중과 행에 S4가 붙는 시료 0건 — 반사실은 양도 주택 쪽을 더 빼므로
    // 비중과 행의 결론을 중과로 뒤집지 못한다. S4는 가드 앞에서 평가하므로(0-11) 시료가 생기면 바로 붙는다.
    const i = i4([
      house("selling", GANGNAM), house("h1", GANGNEUNG, { mergeOrigin: "seller_side" }),
      house("h2", GANGNEUNG, { mergeOrigin: "counterpart_side", ...yes }),
    ]);
    const r = rowOf(i, "h2");
    expect(r.result.surchargeApplicable).toBe(false); // 구별력 — 비중과 행이다
    expect(r.sensitivity.map((s) => s.id)).not.toContain("S4");
  });
  it("[S4-5] headline 결론·세액 입력은 S4 때문에 바뀌지 않는다 — 행 result는 S4 전후 같다", () => {
    const i = base();
    const r = rowOf(i, "h2");
    const simplified = judgeSurchargeRowSimplified(i, rates4, "h2")!;
    expect(r.result.surchargeType).toBe(simplified.result.surchargeType);
    expect(r.result.effectiveHouseCount).toBe(simplified.result.effectiveHouseCount);
  });
  it("[S4-6] 우선순위 — h1이 seller_side + 「예」면 규칙 1(「예」→「아니오」)만 적용된다(규칙 2가 먼저면 h1이 「예」로 남아 S4가 붙는 뮤턴트를 죽인다)", () => {
    const i = i4([
      house("selling", GANGNAM), house("h1", SEOCHO, { mergeOrigin: "seller_side", ...yes }),
      house("h2", GANGNAM, { mergeOrigin: "counterpart_side", ...yes }),
    ]);
    // 간이: h1 「예」 차감 → 2주택 · 반사실: h1 「아니오」 · selling 「예」 → 2주택 — 결론이 같아 S4 없음
    const r = rowOf(i, "h2");
    expect(r.result.effectiveHouseCount).toBe(2);
    expect(r.result.surchargeType).toBe("multi_house_2");
    expect(r.sensitivity.map((s) => s.id)).not.toContain("S4");
  });
  it("[S4-7] 산입 권리가 있는 세대에는 S4를 내지 않는다(0-10 (2))", () => {
    const right = { id: "rt", type: "redevelopment_right" as const, memberOrigin: "successor" as const, acquisitionDate: new Date("2018-01-01"), region: "capital" as const, regionCode: GANGNAM, ...yes, mergeOrigin: "counterpart_side" as const };
    const i = base([], { presaleRights: [right] as never });
    expect(ids(i, "h2")).not.toContain("S4");
  });
  it("[S4-8] 동거봉양이 혼인보다 먼저인 이중 합가에는 S4를 내지 않는다(0-10 (3))", () => {
    const i = i4([
      house("selling", GANGNAM), house("h1", SEOCHO, { mergeOrigin: "counterpart_side" }),
      house("h2", GANGNAM, { mergeOrigin: "second_merge_side", ...yes }),
    ], { parentalCareMerge: { mergeDate: new Date("2019-06-01") } as never });
    expect(ids(i, "h2")).not.toContain("S4");
  });
  it("[S4-9] 새 취득 응답 미응답 — 양쪽 모두 「아니오」로 두고 비교하므로 S4가 나온다", () => {
    const i = base([], { marriageMerge: { marriageDate: new Date("2020-01-01") } });
    expect(ids(i, "h2")).toContain("S4");
  });
  it("[S4-V18] 응답이 없는 폼은 S4 없음 · 배우자 행이 아닌 행(응답 「아니오」)도 없음", () => {
    const i = i4([house("selling", GANGNAM), house("h1", SEOCHO, { mergeOrigin: "seller_side" }), house("h2", GANGNAM, { mergeOrigin: "counterpart_side" })]);
    expect(ids(i, "h2")).not.toContain("S4");
    expect(ids(i, "h1")).not.toContain("S4");
  });

  // V18(사용자 결정 (나)) — 혼인 질문이 숨은 폼(양도 주택 비조정)에서 숨기기 전 남은 응답으로 배우자 몫을 뺀 표 ⑤ 행: 결론 유지 + 확인 필요(S9)
  describe("V18 숨은 응답 차감 행", () => {
    const hidden = (spouseAnswer: object) =>
      i4([
        house("selling", GANGNEUNG), house("h1", GANGNAM, { mergeOrigin: "seller_side" }),
        house("h2", GANGNAM, { mergeOrigin: "counterpart_side", ...spouseAnswer }),
      ], { isRegulatedArea: false });
    const rowsOf = (i: TransferTaxInput) =>
      judgeSurchargeRows(i, rates4, runMultiHouseSurchargeStep(i, rates4, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!);
    it("[V18-1] 숨은 응답 있음 — h1 행: 결론 중과 유지(count 2) · S9 확인 필요", () => {
      const rows = rowsOf(hidden(yes));
      expect(rows.find((r) => r.houseId === "selling")!.stage).toBe("not_regulated");
      const h1 = rows.find((r) => r.houseId === "h1")!;
      expect(h1.result.effectiveHouseCount).toBe(2);
      expect(h1.result.surchargeType).toBe("multi_house_2");
      const s9 = h1.sensitivity.filter((s) => s.id === "S9");
      expect(s9).toHaveLength(1);
      expect(s9[0].message).toContain("이 주택으로 바꿔 판정해 확인하세요");
    });
    it("[V18-2] 숨은 응답 없음 — 차감 없음(count 3) · S9 없음", () => {
      const h1 = rowsOf(hidden({})).find((r) => r.houseId === "h1")!;
      expect(h1.result.effectiveHouseCount).toBe(3);
      expect(h1.sensitivity.map((s) => s.id)).not.toContain("S9");
    });
    it("[V18-3] 질문이 열린 폼(양도 주택 조정) — S9 없음(S4가 맡는다)", () => {
      const i = base();
      const rows = judgeSurchargeRows(i, rates4, runMultiHouseSurchargeStep(i, rates4, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!);
      expect(rows.flatMap((r) => r.sensitivity.map((s) => s.id))).not.toContain("S9");
    });

    // MHS2612-MS-36 V18 — 「질문이 숨었다」는 화면 술어(`marriageWindowQuestionApplies`)와 같은 사실: 비조정 · 가목 창(2022.5.10.~2026.5.9.) 안 + 보유 2년.
    //   나·다목(gracePeriod) 유예는 질문을 숨기지 않고, 가목 창 안이면 headline이 배제·유예 어느 쪽이어도 숨는다.
    const headlineRows = (i: TransferTaxInput, r = rates4) =>
      judgeSurchargeRows(i, r, runMultiHouseSurchargeStep(i, r, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!);
    const s9Of = (rows: ReturnType<typeof judgeSurchargeRows>, id: string) => rows.find((r) => r.houseId === id)!.sensitivity.map((s) => s.id);
    const spouseForm = (selling: object, over: Partial<TransferTaxInput>) =>
      input(
        [selling, house("h1", SEOCHO, { mergeOrigin: "seller_side" }), house("h2", GANGNAM, { mergeOrigin: "counterpart_side", ...yes })],
        { householdHousingCount: 3, marriageMerge: { marriageDate: new Date("2020-01-01"), newAcquisitionSinceMarriage: "no" }, ...over },
      );
    it("[V18-4] 나·다목 유예(headline 유예 · 질문은 화면에 나옴) — S9 없음", () => {
      const d = new Date("2026-07-01");
      const r = parseRatesFromMap(loadFallbackTransferRates(d));
      const i = spouseForm(house("selling", GANGNAM), {
        transferDate: d, marriageMerge: { marriageDate: new Date("2022-01-01"), newAcquisitionSinceMarriage: "no" },
        gracePeriod: { contractDate: new Date("2026-05-01"), isLandPermitTarget: false, depositReceiptConfirmed: true } as never,
      });
      const headline = runMultiHouseSurchargeStep(i, r, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
      expect(headline.isSurchargeSuspended).toBe(true); // 구별력 — 나·다목 유예다
      expect(headline.surchargeSuspensionBasis).toBe("da");
      expect(s9Of(headlineRows(i, r), "h1")).not.toContain("S9");
    });
    it("[V18-5] 가목 창 안 + 보유 2년 + headline 배제(문화재 · 비유예) — 질문이 숨으므로 S9", () => {
      const d = new Date("2023-06-01");
      const r = parseRatesFromMap(loadFallbackTransferRates(d));
      const i = spouseForm(house("selling", GANGNAM, { isCulturalHeritage: true }), { transferDate: d });
      const headline = runMultiHouseSurchargeStep(i, r, [], { excluded: false } as never, resolveHceGeneralHouseAcquisitionDate(i))!;
      expect(headline.isSurchargeSuspended).toBe(false); // 구별력 — headline 결과만 보면 숨김을 놓친다
      expect(s9Of(headlineRows(i, r), "h1")).toContain("S9");
    });
    it("[V18-6] 가목 창 안 + 보유 2년 + headline 유예 — S9 · 같은 창이라도 보유 2년 미만이면 질문이 열려 S9 없음", () => {
      const d = new Date("2023-06-01");
      const r = parseRatesFromMap(loadFallbackTransferRates(d));
      const marriageMerge = { marriageDate: new Date("2022-01-01"), newAcquisitionSinceMarriage: "no" } as const;
      const long = spouseForm(house("selling", GANGNAM), { transferDate: d, marriageMerge });
      expect(s9Of(headlineRows(long, r), "h1")).toContain("S9");
      const short = spouseForm(house("selling", GANGNAM, { acquisitionDate: new Date("2021-12-01") }), { transferDate: d, marriageMerge });
      const shortRows = headlineRows(short, r);
      expect(shortRows.find((x) => x.houseId === "h1")!.result.marriageSubtractionStatus?.state).toBe("open"); // 구별력 — 혼인 창은 열려 있다
      expect(s9Of(shortRows, "h1")).not.toContain("S9");
    });
    it("[V18-7] S9는 결론이 갈릴 때만 — 숨은 응답을 빼도 결론이 같은 행(4주택 → 3주택, 같은 3주택 이상 중과)에는 없다", () => {
      const i = hidden(yes);
      i.houses!.push(house("h3", GANGNAM) as never, house("h4", SEOCHO) as never);
      i.householdHousingCount = 5;
      const h1 = headlineRows(i).find((x) => x.houseId === "h1")!;
      const status = h1.result.marriageSubtractionStatus;
      expect(status?.state === "open" && status.subtractedHouseIds.length).toBeGreaterThan(0); // 구별력 — 차감이 있었다
      expect(h1.result.surchargeType).toBe("multi_house_3plus"); // 차감 뒤에도 같은 결론
      expect(h1.sensitivity.map((x) => x.id)).not.toContain("S9");
    });
  });
});
