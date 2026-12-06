/**
 * MHS2612-MS-14 · MS-13 · MS-40 · MS-55 — 혼인 배우자 차감 게이트 (P-02-a) 엔진 anchor.
 *
 * 법령: 「소득세법 시행령」 §167의3⑨(혼인한 날 현재 1세대3주택 이상 · 단서 「새로운 주택」) ·
 * §167의4⑤(혼인한 날 현재 주택·조합원입주권·분양권 수의 합 3 이상 · 단서 「새로운 주택, 조합원입주권 또는 분양권」).
 * 2021.1.1. 전 취득 분양권은 §167의4⑤의 「분양권」이 아니다(부칙 2021.2.17. 제10조①).
 *
 * 공통 시료: 혼인 2019-06-01 · 양도 2021-03-02 · 양도 주택 self(2015). 양도 주택에는 `mergeOrigin`을 넣지 않는다
 * (④가 양도 행에 싣지 않는다 — 양도 주택은 늘 양도자 쪽).
 * 시료 ID는 계획서 P-02 §5.1(G-n)과 같다.
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type {
  HouseInfo,
  MultiHouseSurchargeInput,
  PresaleRight,
} from "@/lib/tax-engine/multi-house-surcharge";
import { marriageSubtractionGate } from "@/lib/tax-engine/multi-house-surcharge-marriage-subtraction";
import { marriageSubtractionStatusSentences } from "@/lib/tax-engine/multi-house-surcharge-marriage-subtraction";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const REGULATED = { regionCode: "11680" };
const M = new Date("2019-06-01");
const T = new Date("2021-03-02");
const BASIS_9 = MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS;
const BASIS_5 = MULTI_HOUSE.MARRIAGE_SUBTRACT_RIGHT_BASIS;
const FOLLOW = "응답을 따릅니다";

const run = (input: MultiHouseSurchargeInput) =>
  determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);

const d = (s: string) => new Date(s);
const self = () => makeHouse("self", { ...REGULATED, acquisitionDate: d("2015-03-01") });
const spouse = (id: string, acq: string, over: Partial<HouseInfo> = {}) =>
  makeHouse(id, { acquisitionDate: d(acq), mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", ...over });
const right = (id: string, acq: string, over: Partial<PresaleRight> = {}): PresaleRight => ({
  id,
  type: "redevelopment_right",
  acquisitionDate: d(acq),
  region: "capital",
  ...over,
});
const sample = (
  houses: HouseInfo[],
  over: Partial<MultiHouseSurchargeInput> = {},
): MultiHouseSurchargeInput =>
  makeInput(houses, { sellingHouseId: "self", transferDate: T, marriageMerge: { marriageDate: M, newAcquisitionSinceMarriage: "no" /* MHS2612-MS-15 */ }, ...over });

const subtracted = (r: ReturnType<typeof run>) =>
  r.excludedHouses.filter((e) => e.reason === "spouse_marriage_subtraction");
const hasFollow = (r: ReturnType<typeof run>) => r.warnings.some((w) => w.includes(FOLLOW));

/** G-0 — 주택 3, 혼인 전 취득 전부, 권리 없음 */
const g0 = (): MultiHouseSurchargeInput =>
  sample([self(), makeHouse("a2", { acquisitionDate: d("2012-01-01"), mergeOrigin: "seller_side" }), spouse("b", "2013-01-01")]);

describe("MHS2612-MS-14 혼인일 현재 게이트", () => {
  it("[G-0] 단순 — b 차감 · count 2 · multi_house_2 · status open(house_only) · detail ⑨", () => {
    const r = run(g0());
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("multi_house_2");
    expect(subtracted(r)).toHaveLength(1);
    expect(subtracted(r)[0].detail).toContain(BASIS_9);
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "open", path: "house_only", subtractedHouseIds: ["b"] });
  });

  it("[G-1] 혼인이 먼저인 이중 합가 — 혼인일 현재 2 → 차감 없음 · count 3 · multi_house_3plus", () => {
    const r = run(
      sample(
        [self(), spouse("b", "2013-01-01"), makeHouse("p", { acquisitionDate: d("2010-01-01"), mergeOrigin: "second_merge_side" })],
        { parentalCareMerge: { mergeDate: d("2020-06-01") } },
      ),
    );
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(subtracted(r)).toHaveLength(0);
    expect(r.marriageSubtractionStatus).toMatchObject({
      state: "closed",
      reasons: ["marriage_date_count_under_3"],
      marriageDateCount: 2,
      marriageFirstDoubleMerge: true,
    });
    expect(hasFollow(r)).toBe(false);
  });

  it("[G-2] 동거봉양이 먼저인 이중 합가 — 혼인일 현재 3(출처 무관) → b 차감 · count 2", () => {
    const r = run(
      sample(
        [
          self(),
          spouse("b", "2013-01-01", { mergeOrigin: "second_merge_side" }),
          makeHouse("p", { acquisitionDate: d("2010-01-01"), mergeOrigin: "counterpart_side" }),
        ],
        { parentalCareMerge: { mergeDate: d("2019-01-01") } },
      ),
    );
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("multi_house_2");
    expect(r.marriageSubtractionStatus?.state).toBe("open");
  });

  it("[G-3] 단일 혼인 합가 — 혼인 전 행의 mergeOrigin이 비어도 포함(출처는 혼인이 먼저인 이중 합가에서만)", () => {
    const r = run(sample([self(), makeHouse("a2", { acquisitionDate: d("2012-01-01") }), spouse("b", "2013-01-01")]));
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.marriageSubtractionStatus?.state).toBe("open");
  });

  it("[G-4] 혼인이 먼저인 이중 합가 + 행 출처 빈 값 → origin_unknown · 차감 없음 · 반사실(포함)이면 결론이 갈려 N2 고지", () => {
    const r = run(
      sample([self(), spouse("b", "2013-01-01"), makeHouse("p", { acquisitionDate: d("2010-01-01") })], {
        parentalCareMerge: { mergeDate: d("2020-06-01") },
      }),
    );
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["origin_unknown"], originUnknownIds: ["p"] });
    expect(r.warnings.some((w) => w.includes("혼인 전 보유자를 고르지 않은 주택"))).toBe(true);
  });

  it("[G-5] 경계 — 혼인 당일 취득은 혼인일 현재에 포함 / 하루 뒤 취득은 단서 행", () => {
    const sameDay = run(sample([self(), makeHouse("a2", { acquisitionDate: d("2019-06-01") }), spouse("b", "2013-01-01")]));
    expect(sameDay.effectiveHouseCount).toBe(2);
    expect(sameDay.marriageSubtractionStatus?.state).toBe("open");
    const nextDay = run(sample([self(), makeHouse("a2", { acquisitionDate: d("2019-06-02") }), spouse("b", "2013-01-01")]));
    expect(nextDay.effectiveHouseCount).toBe(3);
    expect(nextDay.marriageSubtractionStatus).toMatchObject({
      state: "closed",
      reasons: ["marriage_date_count_under_3", "new_acquisition_in_roster"],
    });
  });

  it("[G-20] 혼인 먼저 이중 합가 + 배우자 혼인 전 입주권 — 권리는 출처 모름 → 차감 없음 · count 4 · 3주택 이상", () => {
    const r = run(
      sample(
        [self(), spouse("b", "2013-01-01"), makeHouse("p", { acquisitionDate: d("2010-01-01"), mergeOrigin: "second_merge_side" })],
        {
          parentalCareMerge: { mergeDate: d("2020-06-01") },
          presaleRights: [right("r", "2018-01-01", { spouseHeldAtTransfer: "yes" })],
        },
      ),
    );
    expect(r.effectiveHouseCount).toBe(4);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.excludedPresaleRights ?? []).toHaveLength(0);
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", path: "house_and_right", reasons: ["origin_unknown"] });
  });

  it("[G-20′] 반사실 includeUnknownOrigin — ⑤ 차감 뒤 2 < 3인데 ⑨ 닫힘 · 주택만 3 → 3호 축으로 되돌림", () => {
    const r = run(
      sample(
        [self(), spouse("b", "2013-01-01"), makeHouse("p", { acquisitionDate: d("2010-01-01"), mergeOrigin: "second_merge_side" })],
        {
          parentalCareMerge: { mergeDate: d("2020-06-01") },
          presaleRights: [right("r", "2018-01-01", { spouseHeldAtTransfer: "yes" })],
          counterfactual: { includeUnknownOrigin: true },
        },
      ),
    );
    expect(r.effectiveHouseCount).toBe(4);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({
      state: "closed",
      path: "house_only",
      reasons: ["marriage_date_count_under_3"],
      houseAxisGoverned: { houseCount: 3, combinedAfterSubtraction: 2 },
    });
  });

  it("[G-21] 혼인 먼저 이중 합가 + 합가한 부모가 가져온 혼인 전 입주권 — 출처 모름 → count 3 · 3주택 이상 · N2 권리 고지", () => {
    const r = run(
      sample([self(), spouse("b", "2013-01-01")], {
        parentalCareMerge: { mergeDate: d("2020-06-01") },
        presaleRights: [right("rp", "2018-01-01", { spouseHeldAtTransfer: "no" })],
      }),
    );
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["origin_unknown"], originUnknownIds: ["rp"] });
    expect(r.warnings.some((w) => w.includes("혼인 전에 취득한 조합원입주권·분양권"))).toBe(true);
  });
});

describe("MHS2612-MS-13 ⑨ 단서 날짜 — 2021 전 분양권(불산입)은 단서가 아니다", () => {
  const pre2021 = () => right("pre", "2020-03-01", { type: "presale_right" });

  it("[G-6] 주택 경로 + 혼인 뒤 2021 전 분양권 → 창 열림 · b 차감 · count 2", () => {
    const r = run(sample(g0().houses, { presaleRights: [pre2021()] }));
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("multi_house_2");
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "open", path: "house_only" });
  });

  it("[G-7] 혼인 뒤 산입 분양권(2021-02-01) → ⑤ 단서 → count 4 · 3주택 이상", () => {
    const r = run(sample(g0().houses, { presaleRights: [right("post", "2021-02-01", { type: "presale_right" })] }));
    expect(r.effectiveHouseCount).toBe(4);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", path: "house_and_right", reasons: ["new_acquisition_in_roster"] });
    expect(r.marriageSubtractionStatus).toMatchObject({ provisoRows: [{ id: "post", kind: "right", acquisitionDate: "2021-02-01" }] });
  });

  const c0 = () => [self(), spouse("B", "2013-01-01"), spouse("C", "2014-01-01")];

  it("[G-8] C0 — 주택 3, 배우자 2 → count 1 · none", () => {
    const r = run(sample(c0()));
    expect(r.effectiveHouseCount).toBe(1);
    expect(r.surchargeType).toBe("none");
  });

  it("[G-9] C0 + 혼인 뒤 산입 분양권 → count 4 · 3주택 이상(4호 축)", () => {
    const r = run(sample(c0(), { presaleRights: [right("post", "2021-02-01", { type: "presale_right" })] }));
    expect(r.effectiveHouseCount).toBe(4);
    expect(r.surchargeType).toBe("multi_house_3plus");
  });

  it("[G-10] C0 + 혼인 뒤 2021 전 분양권 → count 1 · none (C0과 같다)", () => {
    const r = run(sample(c0(), { presaleRights: [pre2021()] }));
    expect(r.effectiveHouseCount).toBe(1);
    expect(r.surchargeType).toBe("none");
  });

  it("[G-18] 산입 권리 경로 + 혼인 뒤 2021 전 분양권(presale_before_start) → ⑤ 단서에서 빠져 창 열림 · count 2", () => {
    const r = run(
      sample(c0(), { presaleRights: [right("rr", "2018-01-01", { spouseHeldAtTransfer: "no" }), pre2021()] }),
    );
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("multi_house_2"); // MHS2612-MS-09 — 합가 전 보유 구성 미입력(composition 게이트)과 배우자 차감 가드가 각각 따로 구 7호 배제를 막는다(종전 "none"은 구 7호 선배제). 가드 단독은 route 09-10·09-10b가 잡는다
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "open", path: "house_and_right" });
  });

  it("[G-19] 산입 권리 경로 + 혼인 뒤 지방 저가 권리(low_value_local) → ⑤ 단서에 남아 창 닫힘 · count 4 · 3주택 이상", () => {
    const r = run(
      sample(c0(), {
        presaleRights: [
          right("rr", "2018-01-01", { spouseHeldAtTransfer: "no" }),
          right("low", "2021-02-01", { region: "non_capital", regionCriteria: "VALUE", rightValue: 200_000_000 }),
        ],
      }),
    );
    expect(r.effectiveHouseCount).toBe(4);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_in_roster"] });
  });
});

describe("MHS2612-MS-40 차감 근거 — 결론을 정한 축을 따른다", () => {
  it("[G-11] C0 + 혼인 전 본인 입주권 → 차감 detail §167의4⑤", () => {
    const r = run(
      sample([self(), spouse("B", "2013-01-01"), spouse("C", "2014-01-01")], {
        presaleRights: [right("rr", "2018-01-01", { spouseHeldAtTransfer: "no" })],
      }),
    );
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("multi_house_2"); // MHS2612-MS-09 — 합가 전 보유 구성 미입력(composition 게이트)과 배우자 차감 가드가 각각 따로 구 7호 배제를 막는다(종전 "none"은 구 7호 선배제). 가드 단독은 route 09-10·09-10b가 잡는다
    expect(subtracted(r)).toHaveLength(2);
    for (const e of subtracted(r)) {
      expect(e.detail).toContain(BASIS_5);
      expect(e.detail).not.toContain(BASIS_9);
    }
  });

  it("[G-12] 주택 2 + 입주권 1 → 같은 결론 · detail §167의4⑤", () => {
    const r = run(
      sample([self(), spouse("b", "2013-01-01")], { presaleRights: [right("rr", "2018-01-01", { spouseHeldAtTransfer: "no" })] }),
    );
    expect(r.effectiveHouseCount).toBe(2);
    expect(subtracted(r)).toHaveLength(1);
    expect(subtracted(r)[0].detail).toContain(BASIS_5);
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "open", path: "house_and_right" });
  });
});

describe("MHS2612-MS-55 닫힘 사유와 고정 문구", () => {
  it("[G-13] 단서 닫힘 + 혼인일 현재 2 → 사유 2건 · 「응답을 따릅니다」 없음", () => {
    const r = run(sample([self(), spouse("b", "2013-01-01"), makeHouse("n", { acquisitionDate: d("2020-01-01") })]));
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.marriageSubtractionStatus).toMatchObject({
      state: "closed",
      reasons: ["marriage_date_count_under_3", "new_acquisition_in_roster"],
    });
    expect(hasFollow(r)).toBe(false);
  });

  it("[G-14] 5년 경과 → five_years_elapsed · 문구 없음", () => {
    const r = run({ ...g0(), transferDate: d("2025-06-02") });
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["five_years_elapsed"] });
    expect(hasFollow(r)).toBe(false);
  });

  it("[G-15] 혼인 없음 · 동거봉양만 3주택 → 13호 문장만 · status 없음", () => {
    const r = run(
      makeInput(
        [self(), makeHouse("a2", { acquisitionDate: d("2012-01-01") }), makeHouse("p", { acquisitionDate: d("2010-01-01"), mergeOrigin: "counterpart_side" })],
        { sellingHouseId: "self", transferDate: T, parentalCareMerge: { mergeDate: d("2019-01-01") } },
      ),
    );
    expect(r.marriageSubtractionStatus).toBeUndefined();
    expect(r.warnings.some((w) => w.includes("3주택 이상 세대의 혼인·동거봉양 합가 특례"))).toBe(true);
    expect(hasFollow(r)).toBe(false);
    expect(r.warnings.some((w) => w.includes("혼인 5년 안 양도"))).toBe(false);
  });

  it("[G-16] 창 열림인데 배우자 행이 「아니오」 → count 3 · status open · 문구 유지", () => {
    const r = run(sample([self(), makeHouse("a2", { acquisitionDate: d("2012-01-01") }), spouse("b", "2013-01-01", { spouseHeldAtTransfer: "no" })]));
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "open", subtractedHouseIds: [] });
    expect(hasFollow(r)).toBe(true);
  });

  it("[G-17] 양도일 수 < 3 → status 없음(3주택 전용 — 현행 유지)", () => {
    const r = run(sample([self(), spouse("b", "2013-01-01")]));
    expect(r.marriageSubtractionStatus).toBeUndefined();
  });
});

describe("marriageSubtractionGate leaf", () => {
  const base = {
    marriageDate: M,
    transferDate: T,
    sellingHouseId: "self",
    houses: [{ id: "self", acquisitionDate: d("2015-03-01") }, { id: "b", acquisitionDate: d("2013-01-01") }, { id: "c", acquisitionDate: d("2012-01-01") }],
    rights: [],
  };
  it("[SH-3 이전] 5년 경계 ±1일 · 혼인 전 양도", () => {
    const w = (t: string) => marriageSubtractionGate({ ...base, marriageDate: d("2022-06-01"), transferDate: d(t) }).within5y;
    expect(w("2027-06-01")).toBe(true);
    expect(w("2027-06-02")).toBe(false);
    expect(w("2022-05-31")).toBe(false);
  });
  it("산입 권리가 하나라도 있으면 house_and_right, 없으면 house_only", () => {
    expect(marriageSubtractionGate(base).path).toBe("house_only");
    const withRight = marriageSubtractionGate({ ...base, rights: [{ id: "r", acquisitionDate: d("2018-01-01"), countReason: "counted" }] });
    expect(withRight.path).toBe("house_and_right");
    expect(withRight.house.marriageDateCount).toBe(3);
    expect(withRight.combined?.marriageDateCount).toBe(4);
  });
  it("양도 주택은 mergeOrigin과 관계없이 양도자 쪽으로 센다(혼인 먼저 이중 합가)", () => {
    const g = marriageSubtractionGate({
      ...base,
      parentalCareMergeDate: d("2020-06-01"),
      houses: [
        { id: "self", acquisitionDate: d("2015-03-01") },
        { id: "b", acquisitionDate: d("2013-01-01"), mergeOrigin: "counterpart_side" },
        { id: "c", acquisitionDate: d("2012-01-01"), mergeOrigin: "counterpart_side" },
      ],
    });
    expect(g.house.marriageDateCount).toBe(3);
    expect(g.house.originUnknownIds).toEqual([]);
    expect(g.house.open).toBe(true);
  });
});

// MHS2612-MS-40 · MS-55 · MS-14 보완 — 근거·대상 분기, 닫힘 사유 문장, 같은 날 규약.
describe("P-02-a 보완 — 고정 근거 · 사유 문장 · 같은 날 규약", () => {
  const doubleMerge = (care: string, p: Partial<HouseInfo> = {}) =>
    sample(
      [self(), spouse("b", "2013-01-01"), makeHouse("p", { acquisitionDate: d("2010-01-01"), mergeOrigin: "second_merge_side", ...p })],
      { parentalCareMerge: { mergeDate: d(care) } },
    );

  it("[MS-14 같은 날] 동거봉양 합가일 = 혼인일 → 혼인이 먼저 — second_merge_side 행은 혼인일 현재에서 빠진다 (leaf `>=`)", () => {
    const r = run(doubleMerge("2019-06-01"));
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["marriage_date_count_under_3"], marriageDateCount: 2, marriageFirstDoubleMerge: true });
    // 하루 전이면 동거봉양이 먼저다 — 출처와 무관하게 혼인일 현재 3
    expect(run(doubleMerge("2019-05-31")).marriageSubtractionStatus).toMatchObject({ state: "open" });
  });

  it("[MS-40 B 고지] ⑤ 경로에서 양도자 쪽 행을 「예」로 답해 차감하면 고지 근거는 §167의4⑤ (⑨ 아님)", () => {
    const r = run(
      sample([self(), makeHouse("a2", { acquisitionDate: d("2012-01-01"), mergeOrigin: "seller_side", spouseHeldAtTransfer: "yes" })], {
        presaleRights: [right("rr", "2018-01-01", { spouseHeldAtTransfer: "no" })],
      }),
    );
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "open", path: "house_and_right", subtractedHouseIds: ["a2"] });
    const notice = r.warnings.find((w) => w.includes("해석례를 확인하지 못했습니다"));
    expect(notice).toBeDefined();
    expect(notice).toContain(`${BASIS_5}에 따라 주택 수에서 뺐습니다`);
    expect(notice).not.toContain(BASIS_9);
  });

  it("[MS-55 대상 표기] 열린 창 문구 — ⑤ 경로는 「주택·조합원입주권·분양권 수」, ⑨ 경로는 「주택 수」", () => {
    const five = run(
      sample([self(), spouse("b", "2013-01-01", { spouseHeldAtTransfer: "no" }), makeHouse("a2", { acquisitionDate: d("2012-01-01") })], {
        presaleRights: [right("rr", "2018-01-01", { spouseHeldAtTransfer: "no" })],
      }),
    );
    expect(five.marriageSubtractionStatus).toMatchObject({ state: "open", path: "house_and_right" });
    expect(five.warnings.some((w) => w.includes(`배우자 보유 주택·조합원입주권·분양권 수 차감(${BASIS_5})`))).toBe(true);
    const nine = run(sample([self(), makeHouse("a2", { acquisitionDate: d("2012-01-01") }), spouse("b", "2013-01-01", { spouseHeldAtTransfer: "no" })]));
    expect(nine.warnings.some((w) => w.includes(`배우자 보유 주택 수 차감(${BASIS_9})`))).toBe(true);
  });

  it("[G-13] 설명문 사유 문장 2건 — 혼인일 현재 2 · 혼인 뒤 취득(⑨ 단서)", () => {
    const r = run(sample([self(), spouse("b", "2013-01-01"), makeHouse("n", { acquisitionDate: d("2020-01-01") })]));
    expect(marriageSubtractionStatusSentences(r.marriageSubtractionStatus!)).toEqual([
      `혼인한 날 현재 1세대 주택 수가 2이라 ${BASIS_9}를 적용하지 않았습니다.`,
      `혼인 뒤 주택(취득일 2020-01-01)을 새로 취득해 ${BASIS_9} 단서에 따라 배우자 보유 주택 수를 빼지 않았습니다.`,
    ]);
  });

  it("[G-1 꼬리] 처분 주택 확인 필요 · [합가 전 취득] 동거봉양 합가 전 가족 취득 확인 필요", () => {
    const g1 = marriageSubtractionStatusSentences(run(doubleMerge("2020-06-01")).marriageSubtractionStatus!);
    expect(g1.join(" ")).toContain("목록에 없어 세지 못했습니다");
    expect(g1.join(" ")).toContain("(확인 필요)");
    const pre = run(doubleMerge("2020-06-01", { acquisitionDate: d("2020-01-01") }));
    expect(marriageSubtractionStatusSentences(pre.marriageSubtractionStatus!).join(" ")).toContain("동거봉양 합가 전 가족이 취득한");
  });

  it("[A+N2 결합] 배우자 쪽 응답 미응답 + 혼인 전 보유자 미입력 → 한 문장으로 결합(확인 필요)", () => {
    const r = run(
      sample([self(), spouse("b", "2013-01-01", { spouseHeldAtTransfer: undefined }), makeHouse("p", { acquisitionDate: d("2010-01-01") })], {
        parentalCareMerge: { mergeDate: d("2020-06-01") },
      }),
    );
    expect(r.marriageSubtractionStatus).toMatchObject({ reasons: ["origin_unknown"] });
    const combined = r.warnings.filter((w) => w.startsWith("다음 사실이 확인되지 않아"));
    expect(combined).toHaveLength(1);
    expect(combined[0]).toContain("양도일 현재도 배우자 쪽이 보유하는지");
    expect(combined[0]).toContain("혼인 전 보유자");
    expect(combined[0]).toContain("(확인 필요)");
  });

  it("[G-20′ 문장] 3호 축 보충 사유 — 「3이라」", () => {
    const r = run(
      sample(
        [self(), spouse("b", "2013-01-01"), makeHouse("p", { acquisitionDate: d("2010-01-01"), mergeOrigin: "second_merge_side" })],
        {
          parentalCareMerge: { mergeDate: d("2020-06-01") },
          presaleRights: [right("r", "2018-01-01", { spouseHeldAtTransfer: "yes" })],
          counterfactual: { includeUnknownOrigin: true },
        },
      ),
    );
    expect(marriageSubtractionStatusSentences(r.marriageSubtractionStatus!).join(" ")).toContain("주택 수만 센 수가 3이라 1세대 3주택 이상으로 판정했습니다");
  });
});
