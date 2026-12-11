/**
 * 증여세 이력 불러오기 — 합산기간 안의 앞 회차 이력도 「각각」 불러온다 (RO2612 별건 2, 2026-12-10)
 *
 * 상증법 §47②: 「해당 증여일 전 10년 이내에 동일인(…)으로부터 받은 증여재산가액을 합친 금액이 1천만원 이상인 경우에는
 * 그 가액을 증여세 과세가액에 가산한다.」 §58①: 「…가산한 증여재산의 가액(둘 이상의 증여가 있을 때에는 그 가액을 합친 금액을
 * 말한다)에 대하여 납부하였거나 납부할 증여세액(…)은 증여세산출세액에서 공제한다.」 §13①: 피상속인이 상속인에게 10년·
 * 상속인이 아닌 자에게 5년 이내에 증여한 재산가액을 더한다.
 *
 * 엔진(gift-prior-aggregation.ts)은 회차마다 그 회차 증여재산가액(giftAmount)을 더하고(totalAmount), §58 ⑤·⑦은 가장 최근
 * 회차(matched[0]) 값만 쓴다 — 「회차마다 한 행」 입력 모델(docs/00-pm/gift-3round-prior-chain-marginal.plan.md §1·§2).
 * 그래서 앞 회차 이력을 함께 불러와도 가액·공제가 두 번 들어가지 않는다. 종전 모달 안내 「가장 최근 합산 회차 1건만
 * 선택하는 것을 권장」을 따르면 앞 회차 가액만 빠진다(2회차 A: 사전증여를 아예 안 넣은 것과 같은 38,800,000).
 *
 * 이 파일의 결정세액은 엔진·변환을 바꾸지 않는 회귀 가드다(문구 결함은 컴포넌트 테스트가 잡는다).
 * 상속 수치는 별건 1(기납부 증여세 = 그 회차 증여세산출세액) 반영 뒤 값이다 — 조사 당시(origin/master c96d4e323) A 503,721,000·
 * B 503,963,500은 기납부가 finalTax(신고세액공제 차감 뒤)였던 값.
 *
 * 창 경계(사용자 결정 2-2): 앞 회차 이력이 이번 합산기간 밖이면 모달 목록에 없다(exceed_10y). 그 회차가 직전 회차 합산에
 * 들어갔으면 엔진 R-6(droppedSubPrior — 직전 ⑦에서 탈락 회차 ⑦을 뺀다)이 그 행을 priorGifts에서 찾으므로 직접 입력해야 한다.
 * 후보 메타 droppedSubPriorDates는 엔진 술어 collectDroppedSubPriors를 그대로 쓴다(탈락 회차 전부 — 별건 1 단계 2, 2026-12-11). R-6 산식의 해석 근거(재재산-610) 원문은
 * KoreanLaw MCP에서 찾지 못했다 — 엔진의 기존 결정 전제(확인 필요).
 *
 * Pre-Do(수정 전 d0ab93916 실측): droppedSubPriorDate 미구현 — E 후보에 메타 없음(undefined).
 * Pre-Do(수정 전 2f714195f 실측, [AR-W2]): 메타가 가장 최근 1건(droppedSubPriorDate 단수)뿐 — 탈락 2건 이력에 2013-03-01만.
 * 상속: 개시 2025-06-01(E는 2024-06-01) · 현금 20억 · 자녀 1명(사전증여 없으면 424,860,000).
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";

const EOK = 100_000_000;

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

/** 이력 = 운영 경로(폼 → ④ → 엔진 → JSON) */
function rec(id: string, form: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(form));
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
const resultOf = (r: CalculationRecord) => r.resultData as unknown as GiftTaxResult;
const gen = (date: string, v: number, priorGifts: PriorGift[] = [], donor: FormState["donor"] = "father"): FormState =>
  ({ ...INITIAL_FORM, giftDate: date, donor, giftItems: [cash(`g${date}`, v)], priorGifts }) as FormState;

/** 증여 모드 모달이 실제로 넘기는 행 — 고른 이력 id 순서대로 */
function giftRows(records: CalculationRecord[], date: string, ids: string[]): PriorGift[] {
  const { candidates } = filterPriorGiftCandidates(records, date, null, [], "father");
  return ids.flatMap((id) => {
    const c = candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`후보 없음 ${id} @${date}`);
    return candidateToPriorGifts(c);
  });
}
const giftFinal = (f: FormState) => calcGiftTax(buildGiftTaxInput(f)).finalTax;

const A: Heir = { id: "a", name: "자녀A", relation: "child", residentNumber: "8001011234567" } as Heir;
const mkInh = (death: string, gifts: PriorGift[]): InheritanceTaxInput =>
  ({
    decedentType: "resident",
    deathDate: death,
    estateItems: [cash("c", 20 * EOK)],
    heirs: [A],
    preGiftsWithin10Years: gifts,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    deductionInput: { heirs: [A], deathDate: death },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  }) as unknown as InheritanceTaxInput;
function inhRows(records: CalculationRecord[], death: string, ids: string[]): PriorGift[] {
  const { candidates } = filterInheritancePriorGiftCandidates(records, death, []);
  return ids.flatMap((id) => {
    const c = candidates.find((x) => x.calculationId === id);
    if (!c) throw new Error(`상속 후보 없음 ${id} @${death}`);
    return candidateToPriorGifts(c, { forInheritance: true }).map((g) => ({ ...g, doneeId: "a", beneficiaryType: "heir" as const }));
  });
}
function inhFinal(death: string, rows: PriorGift[]): number {
  const input = mkInh(death, rows);
  expect(validateInheritanceTaxInput(input)).toBeNull();
  expect(inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input))).success).toBe(true);
  return (calcInheritanceTax(input) as unknown as { finalTax: number }).finalTax;
}

// ── 이력 연쇄 (앞 회차 이력을 모달로 불러와 다음 회차를 계산·저장) ──
// A: R1 2018-03-01 부 1억 · R2 2021-03-01 부 2억(R1 합산)
const A1 = rec("R1", gen("2018-03-01", 1 * EOK));
const A2 = rec("R2", gen("2021-03-01", 2 * EOK, giftRows([A1], "2021-03-01", ["R1"])));
const recsA = [A1, A2];
// B: R1 2016 · R2 2019(R1) · R3 2022(R1·R2) 각 부 1억
const B1 = rec("R1", gen("2016-01-01", 1 * EOK));
const B2 = rec("R2", gen("2019-01-01", 1 * EOK, giftRows([B1], "2019-01-01", ["R1"])));
const B3 = rec("R3", gen("2022-01-01", 1 * EOK, giftRows([B1, B2], "2022-01-01", ["R2", "R1"])));
const recsB = [B1, B2, B3];
// C: R1 2018-06-01 부 가업주식 30억(특례)+현금 2억 · R2 2021-06-01 가업주식 10억+현금 1억(R1 특례·일반 행)
const fb = (date: string, fbv: number, cv: number, priorGifts: PriorGift[] = []): FormState =>
  ({
    ...INITIAL_FORM,
    giftDate: date,
    donor: "father",
    specialTreatment: "family_business",
    familyBusinessYears: "30",
    specialTreatmentDoneeAge: "35",
    specialTreatmentDonorAge: "65",
    giftItems: [fbStock(`s${date}`, fbv, { isSpecialTreatmentAsset: true }), cash(`c${date}`, cv, { isSpecialTreatmentAsset: false })],
    priorGifts,
  }) as FormState;
const C1 = rec("R1", fb("2018-06-01", 30 * EOK, 2 * EOK));
const C2 = rec("R2", fb("2021-06-01", 10 * EOK, 1 * EOK, giftRows([C1], "2021-06-01", ["R1"])));
const recsC = [C1, C2];
// E 창 경계: R1 2013-03-01 부 1억 · R2 2020-01-01 부 2억(R1 합산) — 현재 2024-06-01 기준 R1은 10년 밖
const E1 = rec("R1", gen("2013-03-01", 1 * EOK));
const E2 = rec("R2", gen("2020-01-01", 2 * EOK, giftRows([E1], "2020-01-01", ["R1"])));
const recsE = [E1, E2];

describe("[AR-G] 증여 — 앞 회차 이력 전부 불러오기 = 직접 입력 기준값(이중 합산 없음)", () => {
  it("이력 연쇄가 운영 경로대로 만들어졌다(R2 ⑤ 250,000,000·⑦ 40,000,000)", () => {
    expect(resultOf(A2).taxBase).toBe(250_000_000);
    expect(resultOf(A2).computedTax).toBe(40_000_000);
    expect(resultOf(B3).computedTax).toBe(40_000_000);
    expect(resultOf(C2).computedTax).toBe(40_000_000);
  });

  it("A 2회차 — 전부 63,050,000 = 회차별 직접 입력 · 가장 최근 1건만 38,800,000 = 사전증여 없음", () => {
    const cur = "2024-06-01";
    expect(giftFinal(gen(cur, 3 * EOK, giftRows(recsA, cur, ["R2", "R1"])))).toBe(63_050_000);
    // 직접 입력 기준값 — 과세표준 5.5억 → 산출 105,000,000 − §58 40,000,000 − 신고세액공제 1,950,000
    const d2 = resultOf(A2);
    const d1 = resultOf(A1);
    const manual: PriorGift[] = [
      { giftDate: "2021-03-01", isHeir: true, giftAmount: 2 * EOK, giftTaxPaid: d2.finalTax, giftTaxBase: d2.taxBase, computedTax: d2.computedTax, donor: "father", doneeRelation: "lineal_ascendant_adult" },
      { giftDate: "2018-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: d1.finalTax, giftTaxBase: d1.taxBase, computedTax: d1.computedTax, donor: "father", doneeRelation: "lineal_ascendant_adult" },
    ];
    expect(giftFinal(gen(cur, 3 * EOK, manual))).toBe(63_050_000);
    expect(giftFinal(gen(cur, 3 * EOK, giftRows(recsA, cur, ["R2"])))).toBe(38_800_000);
    expect(giftFinal(gen(cur, 3 * EOK))).toBe(38_800_000);
  });

  it("B 3회차 — 전부 63,050,000 · 가장 최근 1건만 19,400,000(43,650,000 과소)", () => {
    const cur = "2025-06-01";
    expect(giftFinal(gen(cur, 3 * EOK, giftRows(recsB, cur, ["R3", "R2", "R1"])))).toBe(63_050_000);
    expect(giftFinal(gen(cur, 3 * EOK, giftRows(recsB, cur, ["R3"])))).toBe(19_400_000);
  });

  it("C 혼합 특례 — 전부 63,050,000 · 가장 최근 1건만 19,400,000", () => {
    const cur = "2024-06-01";
    expect(giftFinal(gen(cur, 3 * EOK, giftRows(recsC, cur, ["R2", "R1"])))).toBe(63_050_000);
    expect(giftFinal(gen(cur, 3 * EOK, giftRows(recsC, cur, ["R2"])))).toBe(19_400_000);
  });
});

describe("[AR-I] 상속 — 피상속인이 증여한 앞 회차 이력 전부 불러오기", () => {
  const death = "2025-06-01";
  it("A 전부 502,460,000 · 가장 최근 1건만 468,510,000", () => {
    expect(inhFinal(death, inhRows(recsA, death, ["R2", "R1"]))).toBe(502_460_000);
    expect(inhFinal(death, inhRows(recsA, death, ["R2"]))).toBe(468_510_000);
  });
  it("B 전부 502,460,000(기납부 20,000,000+15,000,000+5,000,000 = A와 같은 40,000,000) · 가장 최근 1건만 444,260,000", () => {
    const all = inhRows(recsB, death, ["R3", "R2", "R1"]);
    expect(all.map((g) => g.giftTaxPaid)).toEqual([20_000_000, 15_000_000, 5_000_000]);
    expect(inhFinal(death, all)).toBe(502_460_000);
    expect(inhFinal(death, inhRows(recsB, death, ["R3"]))).toBe(444_260_000);
  });
  it("C 혼합 특례 전부 1,937,575,000 · 가장 최근 1건만 686,760,000(앞 회차 특례 30억 누락)", () => {
    expect(inhFinal(death, inhRows(recsC, death, ["R2", "R1"]))).toBe(1_937_575_000);
    expect(inhFinal(death, inhRows(recsC, death, ["R2"]))).toBe(686_760_000);
  });
});

describe("[AR-W] 창 경계 — 앞 회차가 이번 합산기간 밖이면 카드 메타(droppedSubPriorDates)로 알린다", () => {
  const cur = "2024-06-01";

  it("E — R1은 목록에 없고(exceed_10y) R2 후보에 droppedSubPriorDates [2013-03-01]", () => {
    const { candidates, warnings } = filterPriorGiftCandidates(recsE, cur, null, [], "father");
    expect(candidates.map((c) => c.calculationId)).toEqual(["R2"]);
    expect(warnings.map((w) => `${w.calculationId}:${w.reason}`)).toEqual(["R1:exceed_10y"]);
    expect(candidates[0].droppedSubPriorDates).toEqual(["2013-03-01"]);
  });

  it("E — 안내대로 R1을 직접 입력하면 R-6이 걸려 45,590,000 · ⑧·⑫ 통과 (모달 R2만 38,800,000)", () => {
    const r2only = giftRows(recsE, cur, ["R2"]);
    expect(giftFinal(gen(cur, 3 * EOK, r2only))).toBe(38_800_000);
    const d1 = resultOf(E1);
    const r1manual: PriorGift = {
      giftDate: "2013-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: d1.finalTax,
      computedTax: d1.computedTax, giftTaxBase: d1.taxBase, donor: "father", doneeRelation: "lineal_ascendant_adult",
    };
    const form = gen(cur, 3 * EOK, [...r2only, r1manual]);
    const r = calcGiftTax(buildGiftTaxInput(form));
    // ⑭ = 40,000,000 − 7,000,000 = 33,000,000 · ⑤_prior 200,000,000(R2 공제 5천만원을 탈락 R1이 다 받아 R2 가액 그대로) ·
    // 한도 80,000,000 × 2억/4.5억 = 35,555,555 → 공제 33,000,000 → (80,000,000 − 33,000,000) × 97%.
    // 기대값 교체(2026-12-11): 종전 ⑤_prior 안분 180,000,000 · 한도 32,000,000 · 46,560,000 — 421·366·교재와 다름 —
    // 법규과-2208(2026.8.25.) 을설로 대체(사용자 결정 2026-12-11).
    expect(r.priorGiftCreditDetail?.priorComputedTax).toBe(33_000_000);
    expect(r.priorGiftCreditDetail?.priorAddedTaxBase).toBe(200_000_000);
    expect(r.finalTax).toBe(45_590_000);
    for (let s = 0; s <= 5; s++) expect(validateStep(s, form)).toBeNull();
    expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(form)))).success).toBe(true);
  });

  it("비해당 — 앞 회차가 합산기간 안(A·B)이면 메타 없음", () => {
    for (const c of filterPriorGiftCandidates(recsA, "2024-06-01", null, [], "father").candidates) {
      expect(c.droppedSubPriorDates).toBeUndefined();
    }
    for (const c of filterPriorGiftCandidates(recsB, "2025-06-01", null, [], "father").candidates) {
      expect(c.droppedSubPriorDates).toBeUndefined();
    }
  });

  it("비해당 — 이번 증여자가 다른 그룹(배우자)이면 엔진도 R-6을 걸지 않으므로 메타 없음", () => {
    const { candidates } = filterPriorGiftCandidates(recsE, cur, null, [], "spouse");
    expect(candidates.find((c) => c.calculationId === "R2")?.droppedSubPriorDates).toBeUndefined();
  });

  // 리뷰 반영(2026-12-10): 후보 이력 증여자가 이번 증여자와 다른 그룹이면 그 이력 행은 이번 §47② 합산(matched)에 들지 않아
  // 엔진 R-6(mostRecent = matched[0])과 무관하다 — 그 이력 안에 이번 증여자 그룹 행이 있어도 메타를 달지 않는다.
  // Pre-Do(수정 전 08fb70cb8): 배우자 이력 S에 droppedSubPriorDate 2013-03-01이 붙었다.
  it("비해당 — 다른 그룹 이력(배우자 S) 안에 이번 증여자 그룹(부) 행이 있어도 메타 없음", () => {
    const fatherRow: PriorGift = {
      giftDate: "2013-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 5_000_000,
      computedTax: 5_000_000, giftTaxBase: 50_000_000, donor: "father",
    };
    const S = rec("S", gen("2020-01-01", 2 * EOK, [fatherRow], "spouse"));
    const { candidates } = filterPriorGiftCandidates([S], cur, null, [], "father");
    expect(candidates.map((c) => [c.calculationId, c.droppedSubPriorDates])).toEqual([["S", undefined]]);
  });

  // 뮤테이션 가드(리뷰 반영): 일반 행을 만들지 않는 이력(특례만)에는 창 경계 메타를 달지 않는다 — makesGeneralRow 게이트.
  // 같은 픽스처가 round-tax의 「일반 행 없으면 echo 누락 규칙 미적용」도 지킨다(안쪽 일반 앞 회차가 있고 creditDetail이 없어도
  // result_missing으로 빼지 않고 후보 유지 — 메인 판단 「echo 누락 제외 규칙은 좁게」).
  it("비해당 — 특례만 있는 이력(일반 행 없음) 안의 일반 앞 회차가 이번 합산기간 밖이어도 메타 없음", () => {
    const S2 = {
      ...rec("SP", gen("2020-01-01", 1 * EOK)),
      inputData: {
        ...INITIAL_FORM, giftDate: "2020-01-01", donor: "father", specialTreatment: "startup",
        priorGifts: [{ giftDate: "2013-03-01", isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: 5_000_000, donor: "father" }],
      },
      resultData: {
        grossGiftValue: 0, exemptAmount: 0, taxBase: 0, computedTax: 0, finalTax: 50_000_000,
        specialTreatmentEligible: true, specialStreamEligibleValue: 10 * EOK, specialStreamTax: 50_000_000, ordinaryStreamTax: 0,
      },
    } as unknown as CalculationRecord;
    const { candidates } = filterPriorGiftCandidates([S2], cur, null, [], "father");
    expect(candidates.map((c) => [c.calculationId, c.droppedSubPriorDates])).toEqual([["SP", undefined]]);
  });

  it("상속 모드 빌더는 메타를 비운다(상속엔 R-6 개념 없음 — R1은 10년 밖이라 빠지는 것이 맞다)", () => {
    const { candidates, warnings } = filterInheritancePriorGiftCandidates(recsE, cur, []);
    expect(candidates.map((c) => c.calculationId)).toEqual(["R2"]);
    expect(warnings.map((w) => `${w.calculationId}:${w.reason}`)).toEqual(["R1:exceed_10y"]);
    expect(candidates[0].droppedSubPriorDates).toBeUndefined();
    expect(inhFinal(cur, inhRows(recsE, cur, ["R2"]))).toBe(470_450_000);
  });
});

// ─── 탈락 회차가 여럿 — 메타는 전부 (별건 1 단계 2, 2026-12-11) ───
// §58② 가산 과세표준(법규과-2208 을설 · 사용자 결정 K1)은 직전 회차 공제를 「직전 회차 합산기간 입력 가액 합(탈락 행 전부 + 가산 행)
// − 직전 ⑤」로 역산한다. 탈락 행을 하나라도 빠뜨리면 공제가 음수가 되어 ⑧·⑫가 막는다(gift-required-inputs
// giftDropoutPriorDeductionIssue). 그래서 카드 안내는 가장 최근 1건이 아니라 탈락 회차 전부를 알린다.
// 부 W0 2012-01-01 1억 · W1 2013-03-01 1억(W0 합산, ⑤ 1.7억) · W3 2020-01-01 2억(W0·W1 합산, ⑤ 3.5억) · 이번 2024-06-01 3억.
describe("[AR-W2] 창 경계 — 탈락 회차가 둘이면 카드 메타에 둘 다", () => {
  const cur = "2024-06-01";
  const W0 = rec("W0", gen("2012-01-01", 1 * EOK));
  const W1 = rec("W1", gen("2013-03-01", 1 * EOK, giftRows([W0], "2013-03-01", ["W0"])));
  const W3 = rec("W3", gen("2020-01-01", 2 * EOK, giftRows([W0, W1], "2020-01-01", ["W1", "W0"])));
  const recsW = [W0, W1, W3];
  const manual = (r: CalculationRecord, giftDate: string): PriorGift => {
    const d = resultOf(r);
    return {
      giftDate, isHeir: true, giftAmount: 1 * EOK, giftTaxPaid: d.finalTax,
      computedTax: d.computedTax, giftTaxBase: d.taxBase, donor: "father", doneeRelation: "lineal_ascendant_adult",
    };
  };

  it("W3 후보 메타 = [2012-01-01, 2013-03-01] (수정 전 2013-03-01 1건만) — 모달 목록엔 W3만", () => {
    expect(resultOf(W1).taxBase).toBe(170_000_000); // 2013년 성년 직계존속 공제 3천만원
    expect(resultOf(W3).taxBase).toBe(350_000_000);
    const { candidates, warnings } = filterPriorGiftCandidates(recsW, cur, null, [], "father");
    expect(candidates.map((c) => c.calculationId)).toEqual(["W3"]);
    expect(warnings.map((w) => `${w.calculationId}:${w.reason}`).sort()).toEqual(["W0:exceed_10y", "W1:exceed_10y"]);
    expect(candidates[0].droppedSubPriorDates).toEqual(["2012-01-01", "2013-03-01"]);
  });

  it("가장 최근 탈락 1건(W1)만 직접 입력하면 직전 회차 공제 음수로 ⑧·⑫ 차단 · 둘 다 입력하면 통과", () => {
    const w3 = giftRows(recsW, cur, ["W3"]);
    const onlyW1 = gen(cur, 3 * EOK, [...w3, manual(W1, "2013-03-01")]);
    expect(validateStep(2, onlyW1)).toContain("그 ⑤에 포함된 더 이전 증여");
    expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(onlyW1)))).success).toBe(false);

    const both = gen(cur, 3 * EOK, [...w3, manual(W1, "2013-03-01"), manual(W0, "2012-01-01")]);
    for (let s = 0; s <= 5; s++) expect(validateStep(s, both)).toBeNull();
    expect(giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(both)))).success).toBe(true);
    // 직전 회차 공제 = (1억 + 1억 + 2억) − 3.5억 = 5천만원 → 탈락 행이 다 받아 W3 가액 그대로 ⑤_prior 2억
    expect(calcGiftTax(buildGiftTaxInput(both)).priorGiftCreditDetail?.priorAddedTaxBase).toBe(200_000_000);
  });
});
