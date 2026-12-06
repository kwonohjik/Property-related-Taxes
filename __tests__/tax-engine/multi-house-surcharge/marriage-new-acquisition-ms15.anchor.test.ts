/**
 * MHS2612-MS-15 — 「혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 있나」 응답 + 같은 날 먼저 양도 행 단서 날짜 (P-02-b) 엔진 anchor.
 *
 * 법령: 「소득세법 시행령」 §167의3⑨ 단서 「새로운 주택을 취득한 경우」 · §167의4⑤ 단서 「새로운 주택, 조합원입주권 또는 분양권을 취득한 경우」.
 * 「예」는 단서라 차감하지 않고, 「모름」·미제공은 「모름 = 혜택 불성립」이라 차감하지 않고 결론을 가를 때만 확인 필요를 알린다.
 * 시료 ID는 계획서 P-02 §5.2(N-n)·§5.1(G-0′·G-16′)과 같다. 공통: 혼인 2019-06-01 · 양도 2021-03-02 · 양도 주택 self(2015).
 */
import { describe, it, expect } from "vitest";
import { determineMultiHouseSurcharge } from "@/lib/tax-engine/multi-house-surcharge";
import type { HouseInfo, MultiHouseSurchargeInput } from "@/lib/tax-engine/multi-house-surcharge";
import { marriageSubtractionStatusSentences } from "@/lib/tax-engine/multi-house-surcharge-marriage-subtraction";
import { readMarriageNewAcquisition } from "@/lib/tax-engine/spouse-holding-at-transfer";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer-house";
import { defaultRules, mockRegulatedHistory, suspensionNone, makeHouse, makeInput } from "../_helpers/multi-house-mock";

const REGULATED = { regionCode: "11680" };
const M = new Date("2019-06-01");
const T = new Date("2021-03-02");
const BASIS_9 = MULTI_HOUSE.MARRIAGE_SUBTRACT_3HOUSE_BASIS;
const FOLLOW = "응답을 따릅니다";

const run = (input: MultiHouseSurchargeInput) =>
  determineMultiHouseSurcharge(input, defaultRules, mockRegulatedHistory, suspensionNone, true);
const d = (s: string) => new Date(s);
const self = () => makeHouse("self", { ...REGULATED, acquisitionDate: d("2015-03-01") });
const spouse = (id: string, acq: string, over: Partial<HouseInfo> = {}) =>
  makeHouse(id, { acquisitionDate: d(acq), mergeOrigin: "counterpart_side", spouseHeldAtTransfer: "yes", ...over });
type MM = NonNullable<MultiHouseSurchargeInput["marriageMerge"]>;
/** G-0 — 주택 3(self · a2 · b), 혼인 전 취득 전부. b는 배우자 보유 「예」 */
const g0 = (marriage: Partial<MM> = {}, bOver: Partial<HouseInfo> = {}): MultiHouseSurchargeInput =>
  makeInput(
    [self(), makeHouse("a2", { acquisitionDate: d("2012-01-01"), mergeOrigin: "seller_side" }), spouse("b", "2013-01-01", bOver)],
    { sellingHouseId: "self", transferDate: T, marriageMerge: { marriageDate: M, ...marriage } },
  );
const sentences = (r: ReturnType<typeof run>) => (r.marriageSubtractionStatus ? marriageSubtractionStatusSentences(r.marriageSubtractionStatus) : []);

describe("MHS2612-MS-15 새 취득 응답 (N-n)", () => {
  it("[N-1] 「예」 → 차감 없음 · multi_house_3plus · declared_new_acquisition · answerDecides · ⑨ 문장(분양권·입주권 확인 필요 꼬리)", () => {
    const r = run(g0({ newAcquisitionSinceMarriage: "yes" }));
    expect(r.effectiveHouseCount).toBe(3);
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({
      state: "closed",
      reasons: ["declared_new_acquisition"],
      answerDecides: true,
    });
    const s = sentences(r).join("\n");
    expect(s).toContain("새로 취득한 주택·분양권·입주권이 있다고 답해 배우자 보유 주택 수를 빼지 않았습니다");
    expect(s).toContain(BASIS_9);
    expect(s).toContain("분양권·입주권뿐이면 결과가 달라질 수 있습니다(확인 필요)");
    expect(r.warnings.some((w) => w.includes(FOLLOW))).toBe(false);
  });

  it("[N-2] 「아니오」 → b 차감 · multi_house_2 · 고지 없음", () => {
    const r = run(g0({ newAcquisitionSinceMarriage: "no" }));
    expect(r.effectiveHouseCount).toBe(2);
    expect(r.surchargeType).toBe("multi_house_2");
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "open", subtractedHouseIds: ["b"] });
    expect(r.warnings.some((w) => w.includes("확인되지 않아"))).toBe(false);
  });

  it("[N-3] 「모름」 → 차감 없음 · new_acquisition_unanswered · answer unknown · N1 문구 1건(「단서에 따라」 없음)", () => {
    const r = run(g0({ newAcquisitionSinceMarriage: "unknown" }));
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({
      state: "closed",
      reasons: ["new_acquisition_unanswered"],
      answer: "unknown",
      answerDecides: true,
    });
    const n1 = r.warnings.filter((w) => w.includes("새로 취득한 주택·분양권·입주권이 있는지 확인되지 않아(미응답 또는 모름)"));
    expect(n1).toHaveLength(1);
    expect(n1[0]).not.toContain("단서에 따라");
    expect(n1[0]).toContain("(확인 필요)");
  });

  it("[N-4] 미제공 → N-3과 같다(answer 키 없음)", () => {
    const r = run(g0());
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_unanswered"], answerDecides: true });
    expect(r.marriageSubtractionStatus).not.toHaveProperty("answer");
    expect(r.warnings.filter((w) => w.includes("새로 취득한 주택·분양권·입주권이 있는지 확인되지 않아"))).toHaveLength(1);
  });

  it("[N-5] 「예」 + 명부 단서도 닫힘(혼인 뒤 취득 주택) → 사유에 응답 사유 없음(구조 사유 우선)", () => {
    const input = makeInput(
      [self(), spouse("b", "2013-01-01"), makeHouse("n", { acquisitionDate: d("2020-01-01"), mergeOrigin: "seller_side" })],
      { sellingHouseId: "self", transferDate: T, marriageMerge: { marriageDate: M, newAcquisitionSinceMarriage: "yes" } },
    );
    const r = run(input);
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed" });
    const reasons = (r.marriageSubtractionStatus as { reasons: string[] }).reasons;
    expect(reasons).toContain("new_acquisition_in_roster");
    expect(reasons).not.toContain("declared_new_acquisition");
  });

  it("[N-6 모름×모름] 새 칸 미제공 + b 응답도 미응답 → 결합 문구 1건(두 사실 나열) · A·N1 단독 문구 없음", () => {
    const r = run(g0({}, { spouseHeldAtTransfer: undefined }));
    expect(r.surchargeType).toBe("multi_house_3plus");
    const combined = r.warnings.filter((w) => w.includes("다음 사실이 확인되지 않아(미응답 또는 모름)"));
    expect(combined).toHaveLength(1);
    expect(combined[0]).toContain("혼인 뒤 새로 취득한 주택·분양권·입주권이 있는지");
    expect(combined[0]).toContain("배우자 쪽 주택·권리를 양도일 현재도 배우자 쪽이 보유하는지");
    expect(r.warnings.filter((w) => w.includes("확인되지 않은 것(미응답 또는 모름)"))).toHaveLength(0);
    expect(r.warnings.filter((w) => w.includes("새로 취득한 주택·분양권·입주권이 있는지 확인되지 않아"))).toHaveLength(0);
  });

  it("[N-7 G-16′] 미제공 + b 「아니오」 → new_acquisition_unanswered · answerDecides false · 사유 문장·N1 없음 · 「응답을 따릅니다」 없음", () => {
    const r = run(g0({}, { spouseHeldAtTransfer: "no" }));
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_unanswered"], answerDecides: false });
    expect(sentences(r)).toEqual([]);
    expect(r.warnings.some((w) => w.includes("새로 취득한 주택·분양권·입주권이 있는지 확인되지 않아"))).toBe(false);
    expect(r.warnings.some((w) => w.includes(FOLLOW))).toBe(false);
  });

  it("[G-0′] 미응답 짝 — 차감 없음 · new_acquisition_unanswered · 결합 고지(b 응답 「예」이므로 N1 단독 문구)", () => {
    const r = run(g0());
    expect(r.excludedHouses.filter((e) => e.reason === "spouse_marriage_subtraction")).toHaveLength(0);
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_unanswered"] });
    expect(r.warnings.filter((w) => w.includes("새로 취득한 주택·분양권·입주권이 있는지 확인되지 않아(미응답 또는 모름)"))).toHaveLength(1);
  });

  it("[N-8] 「예」인데 결론을 가르지 않으면(차감할 「예」 행 없음) answerDecides false · 응답 기반 문장 없음", () => {
    const r = run(g0({ newAcquisitionSinceMarriage: "yes" }, { spouseHeldAtTransfer: "no" }));
    expect(r.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["declared_new_acquisition"], answerDecides: false });
    expect(sentences(r)).toEqual([]);
  });

  it("[N-9 leaf] readMarriageNewAcquisition — enum 밖은 undefined(깨진 값 = 미응답)", () => {
    expect(readMarriageNewAcquisition("yes")).toBe("yes");
    expect(readMarriageNewAcquisition("no")).toBe("no");
    expect(readMarriageNewAcquisition("unknown")).toBe("unknown");
    for (const v of ["", "maybe", undefined, null, 1, true]) expect(readMarriageNewAcquisition(v)).toBeUndefined();
  });
});

describe("MHS2612-MS-15 (b) 같은 날 먼저 양도한 혼인 뒤 취득 주택 — 단서 날짜 (0-13)", () => {
  const withSameDay = (dates: string[], extra: Partial<MM> = {}) =>
    g0({ newAcquisitionSinceMarriage: "no", sameDayPriorAcquisitionDates: dates.map(d), ...extra });

  it("[SD-1] 응답 「아니오」여도 혼인 뒤 취득일이면 new_acquisition_in_roster(출처 same_day_prior_transfer) · 차감 없음 · multi_house_3plus", () => {
    const r = run(withSameDay(["2020-12-01"]));
    expect(r.surchargeType).toBe("multi_house_3plus");
    expect(r.marriageSubtractionStatus).toMatchObject({
      state: "closed",
      reasons: ["new_acquisition_in_roster"],
      provisoRows: [{ kind: "house", acquisitionDate: "2020-12-01", source: "same_day_prior_transfer" }],
    });
    expect(sentences(r).join("\n")).toContain("취득일 2020-12-01 · 같은 날 먼저 양도");
  });

  it("[SD-2] 경계 — 혼인 당일·혼인 전·양도일 당일 취득일은 단서에 넣지 않는다 → 창 열림 · b 차감", () => {
    for (const day of ["2019-06-01", "2019-05-31", "2021-03-02"]) {
      const r = run(withSameDay([day]));
      expect(r.marriageSubtractionStatus, day).toMatchObject({ state: "open" });
      expect(r.effectiveHouseCount, day).toBe(2);
    }
    const next = run(withSameDay(["2019-06-02"]));
    expect(next.marriageSubtractionStatus).toMatchObject({ state: "closed", reasons: ["new_acquisition_in_roster"] });
  });
});
