/**
 * 조특법 §30의5(창업자금)·§30의6(가업승계) 증여세 과세특례 — 증여일 기준 연혁표 anchor (RO2612 별건 4-2)
 *
 * 법령 (2026-12-09 KoreanLaw MCP 각 시행본·부칙 원문 실독):
 *   §30의5① 창업자금 — 공제 5억·세율 10%는 전 구간 같다.
 *     2006.1.1.(법률 제7839호, MST 72568)~2015.12.31.: 과세가액 30억 한도(고용 분기 없음)
 *     2016.1.1.(제13560호, MST 177204 — 부칙 §2④ 일반 적용례)~2022.12.31.: 30억(10명 이상 신규 고용 50억)
 *     2023.1.1.(제19199호, MST 247473 — 부칙 §34① 그 전 증여는 종전)~: 50억(100억)
 *   §30의6① 가업승계
 *     2008.1.1.(제8827호, MST 82345)~2013.12.31.: 주식등 30억 한도·5억 공제·단일 10%
 *     2014.1.1.(제12173호, MST 149368 — 부칙 §2④)~2014.12.31.: 「가업자산상당액」 30억 한도·5억·10%
 *     2015.1.1.(제12853호, MST 165311 — 부칙 §2④)~2022.12.31.: 100억 한도·5억·과세표준 30억 초과분 20%
 *     2023.1.1.(제19199호 — 부칙 §35① 그 전 증여는 종전): 영위기간 300/400/600억·10억·60억 초과분 20%
 *     2024.1.1.(제19936호, MST 257993 — 부칙 §38① 그 전 증여의 세율은 종전): 120억 초과분 20%
 *
 * 수치: 증여세 누진(1억 10% / 5억 20% / 10억 30% / 30억 40% / 초과 50%) · 직계존속→성년 공제(2013년까지 3천만,
 *   2014년부터 5천만) · §69 신고세액공제(2016년까지 10%, 2019년부터 3%) 손계산.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { detectGiftPenaltyStreamKeys } from "@/lib/tax-engine/gift-penalty-streams";
import type { GiftTaxInput, EstateItem, GiftTaxCreditInput } from "@/lib/tax-engine/types/inheritance-gift.types";

function run(giftDate: string, item: EstateItem, credit: GiftTaxCreditInput) {
  return calcGiftTax({
    giftDate,
    donorRelation: "lineal_ascendant_adult",
    donor: "father",
    giftItems: [item],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: credit,
  } as GiftTaxInput);
}

/** 가업 주식 — 법인 총자산 = 주식가액(사업무관자산 없음 → 가업자산상당액 = 평가액) */
const fbStock = (value: number, extra: Partial<EstateItem> = {}): EstateItem =>
  ({ id: "s", category: "unlisted_stock", name: "가업주식", marketValue: value, corporateTotalAssets: value, ...extra }) as EstateItem;
const cash = (value: number): EstateItem => ({ id: "c", category: "cash", name: "현금", marketValue: value }) as EstateItem;

const FB = (years: number): GiftTaxCreditInput => ({ isFiledOnTime: true, specialTreatment: "family_business", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, familyBusinessYears: years });
const STARTUP = (hires: boolean): GiftTaxCreditInput => ({
  isFiledOnTime: true,
  specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65,
  startupInvestmentCompleted: true,
  startupNewHiresAtLeast10: hires,
});

describe("§30의6 가업승계 — 증여일 구간별 공제·한도·세율", () => {
  it("2020-06-01 가업 20억 — (20억 − 5억) × 10% = 150,000,000 (현행 10억 공제면 100,000,000 — 50,000,000 과소)", () => {
    const r = run("2020-06-01", fbStock(2_000_000_000), FB(15));
    expect(r.specialStreamTax).toBe(150_000_000);
    expect(r.ordinaryStreamTax ?? 0).toBe(0);
    expect(r.finalTax).toBe(150_000_000);
  });

  it("2023-06-01 가업 100억(영위 30년) — 과세표준 90억: 60억 × 10% + 30억 × 20% = 1,200,000,000 (법률 제19936호 부칙 §38①)", () => {
    const r = run("2023-06-01", fbStock(10_000_000_000), FB(30));
    expect(r.specialStreamTax).toBe(1_200_000_000);
    expect(r.finalTax).toBe(1_200_000_000);
  });

  it("2024-06-01 같은 입력 — 90억 × 10% = 900,000,000 (2024 이후 불변)", () => {
    const r = run("2024-06-01", fbStock(10_000_000_000), FB(30));
    expect(r.specialStreamTax).toBe(900_000_000);
    expect(r.finalTax).toBe(900_000_000);
  });

  it("2012-06-01 가업 50억 — 한도 30억: 특례 (30억 − 5억) × 10% = 250,000,000 + 초과 20억 일반 565,200,000", () => {
    // 일반: 20억 − 3천만 = 19.7억 → 1천만 + 8천만 + 1.5억 + 9.7억 × 40% = 628,000,000 − §69 10% 62,800,000
    const r = run("2012-06-01", fbStock(5_000_000_000, { corporateTotalAssets: undefined }), FB(15));
    expect(r.specialStreamTax).toBe(250_000_000);
    expect(r.ordinaryStreamTax).toBe(565_200_000);
    expect(r.finalTax).toBe(815_200_000);
    // 2014.1.1. 전에는 가업자산상당액 개념이 없다 — 총자산 미입력 경고도 내지 않는다
    expect(r.warnings.some((w) => w.includes("법인 총자산 미입력"))).toBe(false);
  });

  it("경계 2014-01-01 — 가업자산상당액은 이날 증여분부터(2013-12-31은 주식 평가액 전체가 특례)", () => {
    // 주식 20억 · 법인 총자산 100억 · 사업무관 토지 50억 → 2014-01-01 가업자산상당액 10억
    const item = fbStock(2_000_000_000, { corporateTotalAssets: 10_000_000_000, corporateNonBusinessAssets: { nonBusinessLand: 5_000_000_000 } });
    const before = run("2013-12-31", item, FB(15));
    expect(before.specialStreamTax).toBe(150_000_000); // (20억 − 5억) × 10%
    expect(before.ordinaryStreamTax ?? 0).toBe(0);
    expect(before.familyBusinessAssetEquivalent).toBeUndefined();
    const after = run("2014-01-01", item, FB(15));
    expect(after.specialStreamTax).toBe(50_000_000); // (10억 − 5억) × 10%
    // 사업무관자산 비율분 10억 − 5천만 = 9.5억 → 225,000,000 − §69 10% 22,500,000
    expect(after.ordinaryStreamTax).toBe(202_500_000);
    expect(after.finalTax).toBe(252_500_000);
  });

  it("경계 2015-01-01 — 한도 30억 → 100억 · 30억 초과분 20%", () => {
    // 2014-12-31: 특례 2.5억 + 초과 20억 일반(20억 − 5천만 = 19.5억 → 620,000,000 − 10% 62,000,000 = 558,000,000)
    const before = run("2014-12-31", fbStock(5_000_000_000), FB(15));
    expect(before.specialStreamTax).toBe(250_000_000);
    expect(before.ordinaryStreamTax).toBe(558_000_000);
    expect(before.finalTax).toBe(808_000_000);
    // 2015-01-01: 과세표준 45억 → 30억 × 10% + 15억 × 20% = 600,000,000
    const after = run("2015-01-01", fbStock(5_000_000_000), FB(15));
    expect(after.specialStreamTax).toBe(600_000_000);
    expect(after.finalTax).toBe(600_000_000);
  });

  it("경계 2023-01-01 — 공제 5억 → 10억", () => {
    expect(run("2022-12-31", fbStock(2_000_000_000), FB(15)).finalTax).toBe(150_000_000);
    expect(run("2023-01-01", fbStock(2_000_000_000), FB(15)).finalTax).toBe(100_000_000);
  });

  it("경계 2024-01-01 — 20% 문턱 60억 → 120억", () => {
    expect(run("2023-12-31", fbStock(10_000_000_000), FB(30)).finalTax).toBe(1_200_000_000);
    expect(run("2024-01-01", fbStock(10_000_000_000), FB(30)).finalTax).toBe(900_000_000);
  });
});

describe("§30의5 창업자금 — 증여일 구간별 한도·고용 분기", () => {
  it("2020-06-01 창업 40억 · 고용 10명 미만 — 한도 30억: 특례 250,000,000 + 초과 10억 일반 218,250,000", () => {
    // 일반: 10억 − 5천만 = 9.5억 → 225,000,000 − §69 3% 6,750,000
    const r = run("2020-06-01", cash(4_000_000_000), STARTUP(false));
    expect(r.specialStreamTax).toBe(250_000_000);
    expect(r.ordinaryStreamTax).toBe(218_250_000);
    expect(r.finalTax).toBe(468_250_000);
  });

  it("2020-06-01 창업 40억 · 고용 10명 이상 — 한도 50억: (40억 − 5억) × 10% = 350,000,000", () => {
    const r = run("2020-06-01", cash(4_000_000_000), STARTUP(true));
    expect(r.specialStreamTax).toBe(350_000_000);
    expect(r.finalTax).toBe(350_000_000);
  });

  it("2010-06-01 창업 40억 — 한도 30억(고용 분기 없음: 10명 이상을 골라도 같다)", () => {
    // 일반: 10억 − 3천만 = 9.7억 → 231,000,000 − §69 10% 23,100,000 = 207,900,000
    for (const hires of [false, true]) {
      const r = run("2010-06-01", cash(4_000_000_000), STARTUP(hires));
      expect(r.specialStreamTax).toBe(250_000_000);
      expect(r.ordinaryStreamTax).toBe(207_900_000);
      expect(r.finalTax).toBe(457_900_000);
    }
  });

  it("경계 2016-01-01 — 고용 10명 이상 50억 한도는 이날 증여분부터", () => {
    // 2015-12-31: 한도 30억 → 특례 2.5억 + 일반 10억(9.5억 → 225,000,000 − 10% 22,500,000)
    const before = run("2015-12-31", cash(4_000_000_000), STARTUP(true));
    expect(before.specialStreamTax).toBe(250_000_000);
    expect(before.ordinaryStreamTax).toBe(202_500_000);
    expect(run("2016-01-01", cash(4_000_000_000), STARTUP(true)).finalTax).toBe(350_000_000);
  });

  it("경계 2023-01-01 — 한도 30억 → 50억(고용 10명 미만)", () => {
    expect(run("2022-12-31", cash(4_000_000_000), STARTUP(false)).finalTax).toBe(468_250_000);
    expect(run("2023-01-01", cash(4_000_000_000), STARTUP(false)).finalTax).toBe(350_000_000);
  });

  it("2024-06-01 이후 불변 — 40억 · 10명 미만 350,000,000 / 60억 · 10명 미만 한도 50억", () => {
    expect(run("2024-06-01", cash(4_000_000_000), STARTUP(false)).finalTax).toBe(350_000_000);
    expect(run("2024-06-01", cash(6_000_000_000), STARTUP(false)).specialStreamTax).toBe(450_000_000);
  });
});

/**
 * 가산세·분납 서식 판정(⑧·⑩ — gift-penalty-stream-gate)이 읽는 스트림 구성도 증여일 구간 한도를 따른다
 * (gift-special-stream-spill → calcSpecialTreatmentStream에 증여일을 넘긴다). 날짜를 빼거나 다른 날짜를 넘기면
 * 2012 가업 50억(한도 30억 초과)이 특례 하나로 판정돼 엔진(일반 스트림 세액 > 0)과 어긋난다. (RO2612 별건 4-2 리뷰)
 */
describe("가산세 서식 판정 — 특례·일반 스트림 병존도 증여일 구간 한도", () => {
  const keysOf = (giftDate: string, item: EstateItem, credit: GiftTaxCreditInput) =>
    detectGiftPenaltyStreamKeys({ giftDate, giftItems: [item], specialTreatment: credit.specialTreatment, creditInput: credit, donor: "father" });

  it("2012-06-01 가업 50억 → [ordinary, special] (엔진 일반 스트림 세액 > 0) · 2024-06-01 같은 입력 → [special]", () => {
    const item = fbStock(5_000_000_000);
    expect(keysOf("2012-06-01", item, FB(15))).toEqual(["ordinary", "special"]);
    expect(run("2012-06-01", item, FB(15)).ordinaryStreamTax ?? 0).toBeGreaterThan(0);
    expect(keysOf("2024-06-01", item, FB(15))).toEqual(["special"]);
    expect(run("2024-06-01", item, FB(15)).ordinaryStreamTax ?? 0).toBe(0);
  });

  it("2010-06-01 창업 40억 → [ordinary, special] · 2024-06-01 → [special]", () => {
    expect(keysOf("2010-06-01", cash(4_000_000_000), STARTUP(false))).toEqual(["ordinary", "special"]);
    expect(keysOf("2024-06-01", cash(4_000_000_000), STARTUP(false))).toEqual(["special"]);
  });
});
