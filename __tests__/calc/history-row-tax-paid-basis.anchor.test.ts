/**
 * 증여세 이력 불러오기 — 사전증여 행 「기납부 증여세」 = 그 회차 증여세산출세액 (RO2612 별건 1, 2026-12-10)
 *
 * 상증법 §28①: 「제13조에 따라 상속재산에 가산한 증여재산에 대한 증여세액(증여 당시의 그 증여재산에 대한 증여세산출세액을
 * 말한다)은 상속세산출세액에서 공제한다.」 §58① 괄호도 같은 문언. §56 정의(과세표준 × 세율)에 §57 할증·§69 신고세액공제가
 * 없다 — 상속증여세과-633(2013.12.30.) 「같은 법 제57조에 따른 증여세 할증과세액은 증여세액 공제가 적용되지 않는 것」.
 *
 * Pre-Do(수정 전 origin/master 7317dc8be 실측 — 이력 값 = finalTax·일반 행 ordinaryStreamTax):
 *   H1 4,750,000 → 상속 1,777,767,500 · H0/H1b(10% 시기) 4,500,000 · H2 33,950,000 → 1,797,943,500 ·
 *   T 3회차 [19,400,000 / 14,550,000 / 4,500,000] → 1,842,078,500 · HM 일반 행 19,000,000 → 3,024,945,000 ·
 *   HS 25,220,000 → 1,806,411,600 · 합산배제 HX는 후보에 들어가 3억·26,190,000 → 1,853,970,700 ·
 *   부·모 혼합 F(모 2018 1억 → 부 2021 2억) 33,950,000 → 1,797,943,500. 조부모·echo 누락은 구분 없이 finalTax.
 *
 * 이력은 운영 경로로 만든다 — 폼 → ④ buildGiftTaxInput → calcGiftTax → resultData(JSON) (GiftTaxForm 자동 저장 모양).
 * 상속: 개시 2025-06-01 · 현금 50억 · 자녀 1명(사전증여 없으면 1,733,875,000).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { normalizeInheritancePriorGifts } from "@/lib/calc/prior-gift-auto-tax";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { PriorGiftCandidate } from "@/lib/calc/prior-gift-lookup";
import { AGGREGATION_EXCLUDED_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import { MIXED_PARENT_ROUNDS_HISTORY_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import { ROUND_TAX_ECHO_MISSING_MESSAGE } from "@/lib/calc/prior-gift-round-tax";
import type { CalculationRecord } from "@/lib/storage/types";
import { aggregatePriorGiftsForGift } from "@/lib/tax-engine/gift-prior-aggregation";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const DEATH = "2025-06-01";

const cash = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id, category: "cash", name: id, marketValue: v, ...extra }) as EstateItem;
const fbStock = (id: string, v: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id,
    category: "unlisted_stock",
    name: id,
    marketValue: v,
    unlistedStockData: { totalShares: 10_000, ownedShares: 10_000, netAssetValue: v },
    corporateTotalAssets: v,
    ...extra,
  }) as EstateItem;

const results = new Map<string, GiftTaxResult>();
function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
  results.set(id, result);
  return {
    id,
    taxType: "gift",
    clientId: null,
    inputData: JSON.parse(JSON.stringify(form)),
    resultData: JSON.parse(JSON.stringify(result)),
    createdAt: "2026-01-01T00:00:00Z",
    title: id,
  } as unknown as CalculationRecord;
}
const gifted = (donor: FormState["donor"], date: string, v: number, extra: Partial<FormState> = {}): FormState =>
  ({ ...INITIAL_FORM, giftDate: date, donor, giftItems: [cash("c" + date, v)], ...extra }) as FormState;
const father = (date: string, v: number, extra: Partial<FormState> = {}) => gifted("father", date, v, extra);

/** 증여 모드 후보 → 사전증여 행 (앞 회차 이력을 불러와 다음 회차 이력을 만들 때) */
const importForGift = (records: CalculationRecord[], date: string): PriorGift[] =>
  filterPriorGiftCandidates(records, date, null, []).candidates.flatMap((c) => candidateToPriorGifts(c));

const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8001011234567" } as Heir;
const withDonee = (g: PriorGift): PriorGift => ({ ...g, doneeId: "a", beneficiaryType: "heir", isHeir: true });
function inheritance(gifts: PriorGift[]): { finalTax: number; v8: string | null } {
  const priors = normalizeInheritancePriorGifts(gifts);
  const input = {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [cash("estate", 50 * EOK)],
    heirs: [A],
    preGiftsWithin10Years: priors,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [A], deathDate: DEATH },
    creditInput: { priorGifts: priors, isFiledOnTime: true },
  } as unknown as InheritanceTaxInput;
  return { finalTax: calcInheritanceTax(input).finalTax, v8: validateInheritanceTaxInput(input) };
}
const inhCandidates = (records: CalculationRecord[]) => filterInheritancePriorGiftCandidates(records, DEATH, []);
const inhRows = (c: PriorGiftCandidate) => candidateToPriorGifts(c, { forInheritance: true });

// ── 이력 ──
const H1 = rec("H1", father("2018-03-01", 1 * EOK));
const H0 = rec("H0", father("2015-07-01", 1 * EOK)); // 2016 전 신고세액공제 10%
const H1b = rec("H1b", father("2016-07-01", 1 * EOK)); // 2016 10% 시기
const H2 = rec("H2", father("2021-03-01", 2 * EOK, { priorGifts: importForGift([H1], "2021-03-01") }));
const HS = rec("HS", gifted("grandparent", "2022-03-01", 2 * EOK));
const fHM = {
  ...INITIAL_FORM,
  giftDate: "2018-06-01",
  donor: "father",
  specialTreatment: "family_business",
  familyBusinessYears: "30",
  specialTreatmentDoneeAge: "35",
  specialTreatmentDonorAge: "65",
  giftItems: [fbStock("s", 30 * EOK, { isSpecialTreatmentAsset: true }), cash("c2", 2 * EOK, { isSpecialTreatmentAsset: false })],
} as FormState;
const HM = rec("HM", fHM);

describe("[HTP-E] 이력 echo — 그 회차 증여세산출세액 = ⑦ − §58 공제", () => {
  it("H1 2018 1억: ⑦ 5,000,000 · finalTax 4,750,000(신고세액공제 5%) → 후보 roundComputedTax 5,000,000", () => {
    expect([results.get("H1")!.computedTax, results.get("H1")!.finalTax]).toEqual([5_000_000, 4_750_000]);
    const c = filterPriorGiftCandidates([H1], "2024-06-01", null, []).candidates[0];
    expect([c.finalTax, c.roundComputedTax]).toEqual([4_750_000, 5_000_000]);
  });

  it("H2 2021 2억(H1 합산): ⑦ 40,000,000 · §58 5,000,000 · finalTax 33,950,000 → 35,000,000", () => {
    const r = results.get("H2")!;
    expect([r.computedTax, r.creditDetail.giftTaxCredit, r.finalTax]).toEqual([40_000_000, 5_000_000, 33_950_000]);
    expect(filterPriorGiftCandidates([H2], "2024-06-01", null, []).candidates[0].roundComputedTax).toBe(35_000_000);
  });
});

describe("[HTP-I] 상속 모드 — 기납부 증여세·상속세 결정세액", () => {
  it.each([
    ["H1 2018 신고세액공제율 5/100", 4_750_000, H1],
    ["H0 2015 신고세액공제율 10/100", 4_500_000, H0],
    ["H1b 2016 신고세액공제율 10/100", 4_500_000, H1b],
  ] as const)("%s · 1억: 기납부 %d(결정세액) → 5,000,000 · 1,777,525,000", (_n, finalTax, record) => {
    expect(results.get(record.id)!.finalTax).toBe(finalTax);
    const rows = inhRows(inhCandidates([record]).candidates[0]).map(withDonee);
    expect(rows.map((g) => g.giftTaxPaid)).toEqual([5_000_000]);
    expect(inheritance(rows)).toEqual({ finalTax: 1_777_525_000, v8: null });
    // 수증자를 고르기 전(배지 유지)에도 같은 값이 엔진에 간다
    expect(inheritance(inhRows(inhCandidates([record]).candidates[0])).finalTax).toBe(1_777_525_000);
  });

  it("H2만 불러오기(앞 회차가 목록에 없음): 기납부 35,000,000(서면4팀-916 방식) · 1,796,925,000 (수정 전 33,950,000 → 1,797,943,500)", () => {
    const rows = inhRows(inhCandidates([H2]).candidates[0]).map(withDonee);
    expect(rows.map((g) => g.giftTaxPaid)).toEqual([35_000_000]);
    expect(inheritance(rows)).toEqual({ finalTax: 1_796_925_000, v8: null });
  });

  it("3회차 T1~T3 모두 불러오기: [20,000,000 / 15,000,000 / 5,000,000] = 목록 자동값 · 1,840,575,000", () => {
    const T1 = rec("T1", father("2016-01-01", 1 * EOK));
    const T2 = rec("T2", father("2019-01-01", 1 * EOK, { priorGifts: importForGift([T1], "2019-01-01") }));
    const T3 = rec("T3", father("2022-01-01", 1 * EOK, { priorGifts: importForGift([T1, T2], "2022-01-01") }));
    const rows = inhCandidates([T1, T2, T3]).candidates.flatMap(inhRows).map(withDonee);
    expect(rows.map((g) => [g.giftDate, g.giftTaxPaid])).toEqual([
      ["2022-01-01", 20_000_000],
      ["2019-01-01", 15_000_000],
      ["2016-01-01", 5_000_000],
    ]);
    expect(rows.map((_, i) => autoComputePriorGiftTaxInList(rows, i))).toEqual([20_000_000, 15_000_000, 5_000_000]);
    expect(inheritance(rows)).toEqual({ finalTax: 1_840_575_000, v8: null });
  });

  it("혼합 특례 HM: 특례 행 250,000,000 유지 · 일반 행 19,000,000(일반 스트림 결정세액) → 20,000,000(일반 스트림 ⑦) · 3,023,975,000", () => {
    const r = results.get("HM")!;
    expect([r.computedTax, r.ordinaryStreamTax, r.specialStreamTax]).toEqual([20_000_000, 19_000_000, 250_000_000]);
    const rows = inhRows(inhCandidates([HM]).candidates[0]).map(withDonee);
    expect(rows.map((g) => [g.giftAmount, g.giftTaxPaid, g.specialTreatmentType])).toEqual([
      [30 * EOK, 250_000_000, "family_business"],
      [2 * EOK, 20_000_000, undefined],
    ]);
    expect(inheritance(rows)).toEqual({ finalTax: 3_023_975_000, v8: null });
  });

  it("세대생략 HS(조부 → 손자녀, 상속인 아님): 25,220,000(할증·신고공제 포함) → 20,000,000(할증 제외 — 상속증여세과-633) · 1,811,475,000", () => {
    const r = results.get("HS")!;
    expect([r.computedTax, r.generationSkipSurcharge, r.finalTax]).toEqual([20_000_000, 6_000_000, 25_220_000]);
    const c = inhCandidates([HS]).candidates[0];
    expect(c.grandparentMixNotice).toBeUndefined(); // 합산된 앞 회차 없음
    const rows = inhRows(c).map((g) => ({ ...g, isHeir: false }));
    expect(rows.map((g) => g.giftTaxPaid)).toEqual([20_000_000]);
    expect(inheritance(rows).finalTax).toBe(1_811_475_000);
  });
});

describe("[HTP-G] 증여 모드 — 기납부 칸은 표시만, 결정세액 불변", () => {
  it("현재 2024-06-01 부 3억 + H2 불러오기: 행 기납부 35,000,000(표시) · 결정세액 38,800,000 = 종전 finalTax 값일 때와 같다", () => {
    const rows = importForGift([H2], "2024-06-01");
    expect(rows.map((g) => [g.giftTaxPaid, g.computedTax])).toEqual([[35_000_000, 40_000_000]]);
    const now = calcGiftTax(buildGiftTaxInput(father("2024-06-01", 3 * EOK, { priorGifts: rows })));
    const legacy = calcGiftTax(
      buildGiftTaxInput(father("2024-06-01", 3 * EOK, { priorGifts: rows.map((g) => ({ ...g, giftTaxPaid: 33_950_000 })) })),
    );
    expect([now.finalTax, legacy.finalTax]).toEqual([38_800_000, 38_800_000]);
  });
});

describe("[HTP-X] 합산배제 증여재산이 섞인 이력 — 증여·상속 모두 후보에서 빼고 사유 (사용자 결정 1-2)", () => {
  it("일반 경로 HX(부 현금 2억 + 합산배제 1억): ⑦ 27,000,000에 합산배제 7,000,000 포함 → 제외", () => {
    const form = father("2021-03-01", 2 * EOK);
    form.giftItems = [cash("n", 2 * EOK), cash("x", 1 * EOK, { isAggregationExcludedGift: true } as Partial<EstateItem>)];
    const HX = rec("HX", form);
    expect([results.get("HX")!.computedTax, results.get("HX")!.aggregationExcludedDetail?.computedTax]).toEqual([27_000_000, 7_000_000]);
    for (const { candidates, warnings } of [filterPriorGiftCandidates([HX], "2024-06-01", null, []), inhCandidates([HX])]) {
      expect(candidates).toEqual([]);
      expect(warnings).toEqual([
        { calculationId: "HX", reason: "aggregation_excluded", message: `HX: ${AGGREGATION_EXCLUDED_HISTORY_MESSAGE}` },
      ]);
    }
  });

  it("2-스트림 + 합산배제(HM + 합산배제 1억): computedTax는 일반 스트림 ⑦만(20,000,000) — 합산배제분을 또 빼지 않고 이력째 제외", () => {
    const form = { ...fHM, giftItems: [...fHM.giftItems, cash("x", 1 * EOK, { isAggregationExcludedGift: true } as Partial<EstateItem>)] };
    const HMX = rec("HMX", form);
    const r = results.get("HMX")!;
    expect(r.computedTax).toBe(results.get("HM")!.computedTax); // 일반 스트림 ⑦ — 합산배제 미포함
    expect(r.aggregationExcludedDetail?.computedTax).toBeGreaterThan(0);
    for (const { candidates, warnings } of [filterPriorGiftCandidates([HMX], "2022-06-01", null, []), inhCandidates([HMX])]) {
      expect(candidates).toEqual([]);
      expect(warnings.map((w) => w.reason)).toEqual(["aggregation_excluded"]);
    }
  });
});

describe("[HTP-P] 부·모 혼합 합산 이력 (사용자 결정 1-3 — 재산세과-1658·재산세과-81)", () => {
  const M = rec("M", gifted("mother", "2018-03-01", 1 * EOK));
  const F = rec("F", father("2021-03-01", 2 * EOK, { priorGifts: importForGift([M], "2021-03-01") }));

  it("모 2018 1억 → 부 2021 2억(모 행 합산): 상속(부 사망) 기납부 = ⑦ 40,000,000 × 2억/3억 = 26,666,666(원 미만 절사)", () => {
    const r = results.get("F")!;
    expect([r.computedTax, r.creditDetail.giftTaxCredit]).toEqual([40_000_000, 5_000_000]);
    const c = inhCandidates([F]).candidates[0];
    expect(c.roundComputedTax).toBe(26_666_666);
    expect(c.parentMixApportioned).toBe(true); // 모달 카드 안내 플래그
    const rows = inhRows(c).map(withDonee);
    expect(rows.map((g) => g.giftTaxPaid)).toEqual([26_666_666]);
    expect(inheritance(rows)).toEqual({ finalTax: 1_805_008_334, v8: null });
    // 증여 모드는 기납부 칸이 엔진에 쓰이지 않아 기본 산식(표시만): 40,000,000 − 5,000,000
    expect(filterPriorGiftCandidates([F], "2024-06-01", null, []).candidates[0].roundComputedTax).toBe(35_000_000);
  });

  it("같은 증여자 앞 회차 + 다른 부모 앞 회차가 함께 합산된 이력: 상속 모드는 제외 + 사유, 증여 모드는 기본 산식", () => {
    const F1 = rec("F1", father("2016-03-01", 1 * EOK));
    const F3 = rec("F3", father("2021-03-01", 1 * EOK, { priorGifts: importForGift([F1, M], "2021-03-01") }));
    expect(results.get("F3")!.creditDetail.giftTaxCredit).toBeGreaterThan(0);
    const { candidates, warnings } = inhCandidates([F3]);
    expect(candidates).toEqual([]);
    expect(warnings).toEqual([
      { calculationId: "F3", reason: "mixed_parent_rounds", message: `F3: ${MIXED_PARENT_ROUNDS_HISTORY_MESSAGE}` },
    ]);
    const g = filterPriorGiftCandidates([F3], "2024-06-01", null, []).candidates[0];
    expect(g.roundComputedTax).toBe(results.get("F3")!.computedTax - results.get("F3")!.creditDetail.giftTaxCredit);
  });

  it("다른 부모 앞 회차가 둘(다층): 상속 모드 제외", () => {
    const M0 = rec("M0", gifted("mother", "2016-03-01", 1 * EOK));
    const M2 = rec("M2", gifted("mother", "2018-03-01", 1 * EOK, { priorGifts: importForGift([M0], "2018-03-01") }));
    const F4 = rec("F4", father("2021-03-01", 1 * EOK, { priorGifts: importForGift([M0, M2], "2021-03-01") }));
    expect(inhCandidates([F4]).warnings.map((w) => w.reason)).toEqual(["mixed_parent_rounds"]);
  });

  // 뮤테이션 가드(리뷰 반영): 다른 부모 앞 회차 1건만 합산됐어도 그 회차가 다시 앞 회차를 합산했고 그 앞 회차가 이번 합산기간
  // 밖이면(엔진 R-6 drop-out) 다층 — 제외. 부 2009 → 모 2018(부 2009 합산) → 부 2021(모 2018 + 부 2009 직접 입력).
  it("다른 부모 앞 회차가 다시 앞 회차를 합산(R-6 drop-out 다층): 상속 모드 제외", () => {
    const F09 = rec("F09", father("2009-03-01", 1 * EOK));
    const M18 = rec("M18", gifted("mother", "2018-03-01", 1 * EOK, { priorGifts: importForGift([F09], "2018-03-01") }));
    const f09row = importForGift([F09], "2018-03-01");
    const F21 = rec("F21", father("2021-03-01", 2 * EOK, { priorGifts: [...importForGift([M18], "2021-03-01"), ...f09row] }));
    const f21priors = (F21.inputData as unknown as FormState).priorGifts as PriorGift[];
    expect(aggregatePriorGiftsForGift(f21priors, "2021-03-01", "father").priorRoundHadDropout).toBe(true);
    expect(inhCandidates([F21]).warnings).toEqual([
      { calculationId: "F21", reason: "mixed_parent_rounds", message: `F21: ${MIXED_PARENT_ROUNDS_HISTORY_MESSAGE}` },
    ]);
  });

  /**
   * 리뷰 반영(2026-12-10) — 뒤 회차 합산(재산세과-1658 사실관계). 1658은 부(1차) → 모(2차) → 부(3차) 3건을 합산 신고한 뒤 모가
   * 사망한 사안이고 갑설은 「합산과세한 3건의 증여세산출세액을 부와 모의 각각의 증여세 과세가액의 비율로 안분」이다 — 피상속인
   * 증여보다 뒤의 다른 부모 회차 합산 ⑦을 기준으로 쓴다. 이 파일 산식(결정 1-3)은 그 이력 자신의 합산(앞 회차)까지만 보므로
   * 값은 그대로 두고 카드 안내 플래그(laterParentMixNotice)만 단다 — 안내·제외 중 어느 쪽인지는 사용자 결정 대기(확인 필요).
   * 실측(개시 2025-06-01): 아래 (a) 모 M2 후보 10,000,000(20,000,000 × 1/2) — 갑설이면 40,000,000 × 1억/3억 = 13,333,333.
   * (b) 모 M 후보 5,000,000 — 갑설 유추면 40,000,000 × 1억/3억 = 13,333,333. Pre-Do(수정 전 08fb70cb8): 플래그 없음.
   */
  it("뒤 회차 합산 (a) 1658 사실관계 부 2016 → 모 2018(부 합산) → 부 2020(둘 다 합산): 모·부 1차 후보에 안내 플래그 · 부 3차 제외", () => {
    const P1 = rec("P1", father("2016-03-01", 1 * EOK));
    const P2 = rec("P2", gifted("mother", "2018-03-01", 1 * EOK, { priorGifts: importForGift([P1], "2018-03-01") }));
    const P3 = rec("P3", father("2020-03-01", 1 * EOK, { priorGifts: importForGift([P1, P2], "2020-03-01") }));
    expect(["P1", "P2", "P3"].map((id) => results.get(id)!.computedTax)).toEqual([5_000_000, 20_000_000, 40_000_000]);
    const { candidates, warnings } = inhCandidates([P1, P2, P3]);
    expect(candidates.map((c) => [c.calculationId, c.roundComputedTax, c.parentMixApportioned, c.laterParentMixNotice])).toEqual([
      ["P2", 10_000_000, true, true], // 값은 결정 1-3 그대로(그 이력 ⑦ 안분) — 안내만
      ["P1", 5_000_000, undefined, true],
    ]);
    expect(warnings.map((w) => `${w.calculationId}:${w.reason}`)).toEqual(["P3:mixed_parent_rounds"]);
    // 증여 모드는 기납부 칸이 엔진에 쓰이지 않아 플래그를 달지 않는다
    for (const c of filterPriorGiftCandidates([P1, P2, P3], "2021-06-01", null, []).candidates) {
      expect(c.laterParentMixNotice).toBeUndefined();
    }
  });

  it("뒤 회차 합산 (b) 모 2018 → 부 2021(모 합산): 모 후보에 안내 플래그 · 부 후보(그 자신이 뒤 회차)엔 없음", () => {
    const { candidates } = inhCandidates([M, F]);
    expect(candidates.map((c) => [c.calculationId, c.roundComputedTax, c.laterParentMixNotice])).toEqual([
      ["F", 26_666_666, undefined],
      ["M", 5_000_000, true],
    ]);
    // 같은 증여자 연쇄(H1 → H2)·뒤 회차 이력이 목록에 없을 때는 플래그 없음
    expect(inhCandidates([H1, H2]).candidates.map((c) => c.laterParentMixNotice)).toEqual([undefined, undefined]);
    expect(inhCandidates([M]).candidates[0].laterParentMixNotice).toBeUndefined();
  });

  it("같은 증여자 앞 회차만(H2): 비율 계산 없이 기본 산식 35,000,000", () => {
    expect(inhCandidates([H2]).candidates[0].roundComputedTax).toBe(35_000_000);
    expect(inhCandidates([H2]).candidates[0].parentMixApportioned).toBeUndefined();
  });
});

describe("[HTP-B] 조부모 이력 — 합산된 앞 회차가 있으면 카드 안내 플래그(상속 모드만)", () => {
  it("조부 2018 1억 → 조부 2022 2억(합산): 상속 grandparentMixNotice true · 증여 모드 없음", () => {
    const G1 = rec("G1", gifted("grandparent", "2018-03-01", 1 * EOK));
    const G2 = rec("G2", gifted("grandparent", "2022-03-01", 2 * EOK, { priorGifts: importForGift([G1], "2022-03-01") }));
    const r = results.get("G2")!;
    const c = inhCandidates([G2]).candidates.find((x) => x.calculationId === "G2")!;
    expect(c.grandparentMixNotice).toBe(true);
    expect(c.roundComputedTax).toBe(r.computedTax - r.creditDetail.giftTaxCredit);
    expect(filterPriorGiftCandidates([G2], "2024-06-01", null, []).candidates[0].grandparentMixNotice).toBeUndefined();
  });
});

describe("[HTP-M] echo 누락 — 좁은 제외 규칙 (메인 판단)", () => {
  const dropCredit = (r: CalculationRecord): CalculationRecord => {
    const resultData = JSON.parse(JSON.stringify(r.resultData)) as Record<string, unknown>;
    delete resultData.creditDetail;
    return { ...r, resultData } as CalculationRecord;
  };

  it("합산된 앞 회차가 있는데 §58 공제 echo 없음 → 증여·상속 모두 result_missing 제외", () => {
    for (const { candidates, warnings } of [
      filterPriorGiftCandidates([dropCredit(H2)], "2024-06-01", null, []),
      inhCandidates([dropCredit(H2)]),
    ]) {
      expect(candidates).toEqual([]);
      expect(warnings).toEqual([{ calculationId: "H2", reason: "result_missing", message: `H2: ${ROUND_TAX_ECHO_MISSING_MESSAGE}` }]);
    }
  });

  it("앞 회차 없는 이력은 echo가 없어도 ⑦ 그대로(§58 공제 0)", () => {
    expect(filterPriorGiftCandidates([dropCredit(H1)], "2024-06-01", null, []).candidates[0].roundComputedTax).toBe(5_000_000);
  });
});

describe("[HTP-L] §58② 한도가 걸린 이력 — 해석 계열 차이(확인 필요)", () => {
  /**
   * 앞 회차 행의 산출세액을 직접 입력해 한도(⑦ × ⑤_prior ÷ ⑤)가 앞 회차 ⑦보다 작아진 이력.
   * 이 파일 기대값은 현행 산식(재산세과-602 「납부세액공제를 한 후의 세액」 — 실제 적용 공제)이다. 법규재산2014-254·재산세과-421·449
   * 「직전 증여당시 산출세액을 공제한 후」 계열이면 20,000,000 − 15,000,000 = 5,000,000 — 해석 계열 차이, 확인 필요.
   */
  it("2021 부 1억 + 앞 회차 2016 1억(⑤ 50,000,000 · ⑦ 직접 입력 15,000,000): 공제 6,666,666(한도) → 13,333,334", () => {
    const prior: PriorGift = {
      giftDate: "2016-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 15_000_000,
      giftTaxBase: 50_000_000, computedTax: 15_000_000, donor: "father",
    };
    const HL = rec("HL", father("2021-03-01", 1 * EOK, { priorGifts: [prior] }));
    const r = results.get("HL")!;
    expect([r.computedTax, r.creditDetail.giftTaxCredit]).toEqual([20_000_000, 6_666_666]);
    expect(inhCandidates([HL]).candidates[0].roundComputedTax).toBe(13_333_334);
  });
});
