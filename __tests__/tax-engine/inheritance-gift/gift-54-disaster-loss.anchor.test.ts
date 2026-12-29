/**
 * 증여세 §54 재해손실공제 엔진 anchor (2026-12-19).
 *
 * 근거: 상증법 §54(§23 준용 — 「제67조」→「제68조」) · 상증령 §47(§20 준용) · §55①4호
 * 「과세가액에서 §53·§53의2 및 §54에 따른 금액을 뺀 금액」· 별지 제10호 ㉛ / 제10호의2 ㉓(㉕ = ㉑ − ㉒ − ㉓ − ㉔).
 * 사용자 결정(2026-12-19): 입력=재산별 `EstateItem.giftDisasterLoss`(override 없음) · D2 특례 자산 값이 일반으로 넘치면 일반분이 전부 뺌 +
 * 확인 필요 · D3 공제 = max(0, 손실 − 보전 가능액) + 확인 필요 · D4 합산배제·이관 법정산식 자산 제외(엔진 무시 + 경고).
 * 순서: 일반 = 과세가액 − §53·§53의2 → §54 → 감정평가수수료 → 과세최저한. 과세가액·§53 소진·§57 기준·특례 한도는 불변.
 *
 * 공통 사실: 증여 2025-03-10 · 부 → 성년 자녀(공제 5천만) · 기한 내 신고(§69 3%) · 신고기한 2025-06-30.
 *   기준선 건물 3억: 과세표준 2.5억 × 20% − 1천만 = 40,000,000 − 3% 1,200,000 = 38,800,000.
 *
 * | # | 주장 |
 * |---|---|
 * | DL-1  | 건물 3억 · 손실 4천만 · 보전 1천만(순액 3천만) · 재난 2025-04-20 → ㉛ 30,000,000 · 과세표준 2.2억 · 결정세액 32,980,000 |
 * | DL-2  | 신고기한 경계: 2025-06-30 공제 / 07-01 · 증여 전일 · 재난일 없음 → 공제 0 + 경고(38,800,000) / 증여 당일 공제 |
 * | DL-3  | 보전 = 손실(전액 보전) → 공제 0 · 보전 확인 필요 안내만 · 신고서 제출 안내 없음 |
 * | DL-4  | 과세가액 − §53 잔액을 넘는 손실은 잘림(건물 1억 · 손실 8천만 → ㉛ 5천만 · 결정세액 0 · 기준선 4,850,000) + 경고 |
 * | DL-5  | 과세최저한: 건물 8천만 · 순액 29,600,000 → 과세표준 40만 < 50만 → 0 / 29,500,000 → 정확히 50만 → 과세 48,500 |
 * | DL-6  | 재산별 상한 = 평가액 − 인수 채무: 건물 1억 + 현금 2억, 손실 1.5억 → 1억으로 제한(결정세액 19,400,000) · 채무 4천만 → 6천만 |
 * | DL-7  | 순서: 감정평가수수료보다 먼저 — 감정가 토지 3억 · 1호 300만 · 손실 3천만 → 2.17억 → 32,398,000 · 행 순서 |
 * | DL-8  | 순서(용량): §54를 뺀 뒤 잔액만큼만 2·3호가 일반에 흡수 → 나머지 3,499,999는 합산배제 스트림 |
 * | DL-9  | 특례(창업자금)만 · 손실 1억 → 특례 과세표준 9억 → 90,000,000 · ㉓ 1억 · 일반 ㉛ 0 |
 * | DL-10 | 일반 건물 + 특례: 손실이 일반 자산이면 일반분만 줄고(132,980,000) 특례 자산이면 특례분만 줄어든다(128,800,000) |
 * | DL-11 | D2 spill: 창업자금 60억(한도 초과 10억 일반) · 손실 1억 → 일반분이 전부 뺌(639,150,000) + 확인 필요 안내 |
 * | DL-12 | 합산배제·이관 법정산식 자산의 손실 입력은 무시 + 경고 (결과 = 손실 없는 입력) |
 * | DL-13 | 2009.1.1. 전 증여: 「증여받은 날부터 3월」 신고기한(2008-12-15 → 2009-03-15(일) → §5① 03-16)이 경계 |
 * | DL-14 | 2003.12.31. 이전 증여: 계산 + 수증자 거주자 한정(구 §54) 안내 · 2004.1.1.부터 안내 없음 |
 * | DL-15 | 동시증여: 손실은 그 건 과세표준만 줄이고 다른 건·§53 안분은 불변 · 동일인 병합 경로가 재산별 손실을 운반 |
 * | DL-16 | 별지 제10호 ㉛ 행·㉞ 행이 값을 읽고, 구 12행 서식 ⑤ 산식에 「− 재해손실공제」 |
 * | DL-17 | 사전증여 합산 시 §54는 합산 과세가액 − §53 잔액에서 빠진다(과세가액 불변) |
 */
import { describe, expect, it } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import {
  GIFT_DISASTER_LOSS_COMPENSATED_NOTICE,
  GIFT_DISASTER_LOSS_FILING_NOTICE,
  GIFT_DISASTER_LOSS_PRE_2004_NOTICE,
  GIFT_DISASTER_LOSS_SPILL_NOTICE,
  giftDisasterLossApplicable,
  giftDisasterLossDeadlineIso,
  isGiftDisasterDateInRange,
} from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import type { AppraisalFeeInput, GiftTaxInput, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const GIFT_DATE = "2025-03-10";
const OK_DATE = "2025-04-20";

const gift = (
  items: unknown[],
  opts: { giftDate?: string; fee?: AppraisalFeeInput; creditInput?: unknown; priors?: unknown[] } = {},
): GiftTaxResult =>
  calcGiftTax({
    giftDate: opts.giftDate ?? GIFT_DATE, donorRelation: "lineal_descendant", donor: "father",
    giftItems: items, priorGiftsWithin10Years: opts.priors ?? [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" }, creditInput: opts.creditInput ?? { isFiledOnTime: true },
    ...(opts.fee ? { appraisalFee: opts.fee } : {}),
  } as unknown as GiftTaxInput);

const loss = (lossValue: number, extra: Record<string, unknown> = {}) => ({
  giftDisasterLoss: { lossValue, disasterDate: OK_DATE, ...extra },
});
const bld = (value: number, extra: Record<string, unknown> = {}) => ({
  id: "b", category: "real_estate_building", name: "건물", marketValue: value, ...extra,
});
const count = (ws: string[], w: string) => ws.filter((x) => x === w).length;
const row = (r: GiftTaxResult, n: string) => r.besshi10Rows?.find((x) => x.number === n);

describe("DL 증여세 §54 재해손실공제 — 일반 스트림", () => {
  it("DL-0 기준선: 건물 3억 손실 없음 → 38,800,000 · ㉛ 0", () => {
    const r = gift([bld(300_000_000)]);
    expect(r.taxBase).toBe(250_000_000);
    expect(r.finalTax).toBe(38_800_000);
    expect(r.disasterLossDeduction).toBe(0);
    expect(r.disasterLossDetail).toBeUndefined();
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_FILING_NOTICE);
  });

  it("DL-1 손실 4천만 · 보전 1천만 → 순액 3천만 · 과세표준 2.2억 · 32,980,000 (과세가액·§53 불변)", () => {
    const r = gift([bld(300_000_000, loss(40_000_000, { compensatedValue: 10_000_000, disasterType: "fire" }))]);
    expect(r.disasterLossDeduction).toBe(30_000_000);
    expect(r.aggregatedGiftValue).toBe(300_000_000);
    expect(r.totalDeduction).toBe(50_000_000);
    expect(r.taxBase).toBe(220_000_000);
    expect(r.computedTax).toBe(34_000_000);
    expect(r.finalTax).toBe(32_980_000);
    expect(r.breakdown.some((b) => b.label === "재해손실공제 ㉛" && b.amount === -30_000_000 && b.lawRef === "상증법 §54")).toBe(true);
    expect(r.disasterLossDetail).toEqual([
      {
        id: "b", name: "건물", lossValue: 40_000_000, compensatedValue: 10_000_000, cappedLossValue: 40_000_000,
        netDeduction: 30_000_000, isWithinFilingDeadline: true, disasterType: "fire", disasterDate: OK_DATE, stream: "ordinary",
      },
    ]);
    expect(count(r.warnings, GIFT_DISASTER_LOSS_FILING_NOTICE)).toBe(1);
    expect(count(r.warnings, GIFT_DISASTER_LOSS_COMPENSATED_NOTICE)).toBe(1); // D3 — 보전 확인 필요
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_PRE_2004_NOTICE);
  });

  it("DL-2 신고기한 경계 (§68① 3개월 말일 2025-06-30)", () => {
    expect(giftDisasterLossDeadlineIso(GIFT_DATE)).toBe("2025-06-30");
    const at = (d: string | undefined) => gift([bld(300_000_000, { giftDisasterLoss: { lossValue: 40_000_000, compensatedValue: 10_000_000, ...(d ? { disasterDate: d } : {}) } })]);
    for (const d of ["2025-06-30", GIFT_DATE]) {
      expect(at(d).finalTax, d).toBe(32_980_000);
      expect(at(d).disasterLossDeduction, d).toBe(30_000_000);
    }
    for (const d of ["2025-07-01", "2025-03-09"]) {
      const r = at(d);
      expect(r.disasterLossDeduction, d).toBe(0);
      expect(r.finalTax, d).toBe(38_800_000);
      expect(r.warnings.some((w) => w.includes("신고기한(2025-06-30) 사이가 아니라 공제하지 않았습니다")), d).toBe(true);
      expect(r.disasterLossDetail?.[0].isWithinFilingDeadline, d).toBe(false);
      expect(r.warnings, d).not.toContain(GIFT_DISASTER_LOSS_FILING_NOTICE);
    }
    const none = at(undefined);
    expect(none.finalTax).toBe(38_800_000); // 상속처럼 「기한 내 가정」으로 넘기지 않는다
    expect(none.warnings.some((w) => w.includes("재난 발생일이 없어 공제하지 않았습니다"))).toBe(true);
  });

  it("DL-3 전액 보전(보전 = 손실) → 공제 0 · 확인 필요 안내만", () => {
    const r = gift([bld(300_000_000, loss(40_000_000, { compensatedValue: 40_000_000 }))]);
    expect(r.disasterLossDeduction).toBe(0);
    expect(r.finalTax).toBe(38_800_000);
    expect(count(r.warnings, GIFT_DISASTER_LOSS_COMPENSATED_NOTICE)).toBe(1);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_FILING_NOTICE);
    // 방어: 보전 > 손실도 max(0, …) = 0 (⑧·⑫가 막는 입력)
    expect(gift([bld(300_000_000, loss(40_000_000, { compensatedValue: 50_000_000 }))]).disasterLossDeduction).toBe(0);
  });

  it("DL-4 과세가액 − §53 잔액을 넘는 손실은 잘린다: 건물 1억 · 손실 8천만 → ㉛ 5천만 · 결정세액 0", () => {
    expect(gift([bld(100_000_000)]).finalTax).toBe(4_850_000); // 기준선
    const r = gift([bld(100_000_000, loss(80_000_000))]);
    expect(r.disasterLossDeduction).toBe(50_000_000);
    expect(r.taxBase).toBe(0);
    expect(r.finalTax).toBe(0);
    expect(r.warnings.some((w) => w.includes("잔액(50,000,000원)을 넘어 50,000,000원만 공제"))).toBe(true);
    expect(r.disasterLossDetail?.[0].netDeduction).toBe(80_000_000); // 재산별 내역은 자르기 전 값, 스트림 합계가 정본
  });

  it("DL-5 과세최저한(2004.1.1.~ 50만원): 순액 29,600,000 → 40만 → 0 / 29,500,000 → 정확히 50만 → 48,500", () => {
    expect(gift([bld(80_000_000)]).finalTax).toBe(2_910_000); // 기준선 30M × 10% − 3%
    const a = gift([bld(80_000_000, loss(29_600_000))]);
    expect(a.disasterLossDeduction).toBe(29_600_000);
    expect(a.taxBase).toBe(0);
    expect(a.finalTax).toBe(0);
    const b = gift([bld(80_000_000, loss(29_500_000))]);
    expect(b.taxBase).toBe(500_000);
    expect(b.computedTax).toBe(50_000);
    expect(b.finalTax).toBe(48_500);
  });

  it("DL-6 재산별 상한 = 평가액 − 인수 채무 (다른 재산·사전증여 가액을 못 먹는다)", () => {
    const cash = { id: "c", category: "cash", name: "현금", marketValue: 200_000_000 };
    // 손실 1.5억이 건물 1억을 넘음 → 1억. 과세표준 3억 − 5천만 − 1억 = 1.5억 → 1.5억 × 20% − 1천만 = 20,000,000 − 3% = 19,400,000
    const r = gift([bld(100_000_000, loss(150_000_000)), cash]);
    expect(r.disasterLossDeduction).toBe(100_000_000);
    expect(r.taxBase).toBe(150_000_000);
    expect(r.finalTax).toBe(19_400_000);
    expect(r.disasterLossDetail?.[0].cappedLossValue).toBe(100_000_000);
    expect(r.warnings.some((w) => w.includes("그 재산 평가액에서 인수 채무를 뺀 100,000,000원을 넘어 100,000,000원으로 제한"))).toBe(true);
    // 인수 채무 4천만 → 상한 6천만, 과세가액 = 1억 − 4천만 + 2억 = 2.6억 → 2.6억 − 5천만 − 6천만 = 1.5억 → 같은 세액
    const debt = gift([bld(100_000_000, { ...loss(80_000_000), assumedDebtForGift: 40_000_000 }), cash]);
    expect(debt.disasterLossDeduction).toBe(60_000_000);
    expect(debt.taxBase).toBe(150_000_000);
    expect(debt.finalTax).toBe(19_400_000);
  });

  it("DL-7 순서: 감정평가수수료보다 먼저 뺀다 — 감정가 토지 3억 · 1호 300만 · 손실 3천만", () => {
    const land = { id: "l", category: "real_estate_land", name: "토지", valuationMethod: "appraisal", appraisedValue: 300_000_000 };
    // 3억 − 5천만 − 3천만 − 300만 = 2.17억 → 2.17억 × 20% − 1천만 = 33,400,000 − 3% 1,002,000
    const r = gift([{ ...land, ...loss(30_000_000) }], { fee: { realEstateAppraisalFee: 3_000_000 } });
    expect(r.appraisalFeeDeduction).toBe(3_000_000);
    expect(r.taxBase).toBe(217_000_000);
    expect(r.finalTax).toBe(32_398_000);
    const labels = r.breakdown.map((b) => b.label);
    const lossAt = labels.indexOf("재해손실공제 ㉛");
    const deductionAt = labels.findIndex((l) => l.startsWith("증여재산공제"));
    expect(deductionAt).toBeGreaterThanOrEqual(0);
    expect(lossAt).toBeGreaterThan(deductionAt); // §53 → §54
    expect(labels.indexOf("재해손실공제 ㉛")).toBeLessThan(labels.indexOf("감정평가수수료 공제"));
  });

  it("DL-8 순서(용량): 일반 6천만(공제 후 1천만) + 명의신탁 3억 · 2호 800만 · 손실 500만 → 일반은 §54 뒤 잔액 500만에서 4,500,001만 흡수", () => {
    const ord = { id: "n", category: "other", name: "일반", marketValue: 60_000_000, ...loss(5_000_000) };
    const nom = { id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" };
    const fee = { unlistedStockAppraisalFees: [8_000_000] };
    // 손실 없이는 9,500,001까지 흡수 가능 → 800만 전부 일반 (넘김 0)
    const base = gift([{ ...ord, giftDisasterLoss: undefined }, nom], { fee });
    expect(base.appraisalFeeDeduction).toBe(8_000_000);
    const r = gift([ord, nom], { fee });
    expect(r.disasterLossDeduction).toBe(5_000_000);
    expect(r.appraisalFeeDeduction).toBe(4_500_001); // 잔액 5,000,000 − 최저한 500,000 + 1
    expect(r.taxBase - (r.aggregationExcludedDetail?.taxBase ?? 0)).toBe(0); // 일반분: 6천만 − 5천만 − 500만 − 4,500,001 = 499,999 < 50만
    // 명의신탁: (3억 − 3,499,999) × 20% = 59,300,000(절사) − 1천만 = 49,300,000 − 3% 1,479,000
    expect(r.aggregationExcludedDetail?.finalTax).toBe(47_821_000);
    expect(r.finalTax).toBe(47_821_000);
  });

  it("DL-12 합산배제·이관 법정산식 자산의 손실 입력은 무시 + 경고 (결과 = 손실 없는 입력)", () => {
    const ord = { id: "n", category: "other", name: "일반", marketValue: 300_000_000 };
    const nom = { id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust" };
    const baseExcl = gift([ord, nom]);
    const withExcl = gift([ord, { ...nom, ...loss(50_000_000) }]);
    expect(withExcl.finalTax).toBe(baseExcl.finalTax);
    expect(withExcl.disasterLossDeduction).toBe(0);
    expect(withExcl.disasterLossDetail).toBeUndefined();
    expect(withExcl.warnings.some((w) => w.includes("합산배제증여재산·이관한 증여의제이익 자산에는 재해손실공제(상증법 §54)를 적용하지 않아") && w.includes("명의신탁"))).toBe(true);
    // 이관 법정산식 자산
    const stat = { id: "s", category: "other", name: "이관 이익", marketValue: 300_000_000, isStatutoryFormulaValue: true };
    const withStat = gift([{ ...stat, ...loss(50_000_000) }]);
    expect(withStat.finalTax).toBe(gift([stat]).finalTax);
    expect(withStat.disasterLossDeduction).toBe(0);
    expect(withStat.warnings.some((w) => w.includes("이관한 증여의제이익 자산"))).toBe(true);
    // 판정 술어(엔진·④·⑧·⑫·UI 공용)
    expect(giftDisasterLossApplicable({})).toBe(true);
    expect(giftDisasterLossApplicable({ isAggregationExcludedGift: true })).toBe(false);
    expect(giftDisasterLossApplicable({ isStatutoryFormulaValue: true })).toBe(false);
  });

  it("DL-13 2009.1.1. 전 증여는 「증여받은 날부터 3월」: 2008-12-15 → 2009-03-15(일)→03-16 / 2009.1.1. 이후는 말일부터 3개월", () => {
    expect(giftDisasterLossDeadlineIso("2008-12-15")).toBe("2009-03-16");
    expect(giftDisasterLossDeadlineIso("2009-01-01")).toBe("2009-04-30");
    expect(giftDisasterLossDeadlineIso("2025-02-10")).toBe("2025-06-02"); // 05-31(토)
    expect(isGiftDisasterDateInRange("2008-12-15", "2009-03-16")).toBe(true);
    expect(isGiftDisasterDateInRange("2008-12-15", "2009-03-17")).toBe(false);
    expect(isGiftDisasterDateInRange("2009-01-01", "2009-04-30")).toBe(true);
    expect(isGiftDisasterDateInRange("2009-01-01", "2009-05-01")).toBe(false);
    expect(isGiftDisasterDateInRange("", "2009-01-01")).toBe(false);
    expect(isGiftDisasterDateInRange("2009-01-01", undefined)).toBe(false);
    const at = (giftDate: string, d: string) =>
      gift([bld(100_000_000, { giftDisasterLoss: { lossValue: 10_000_000, disasterDate: d } })], { giftDate }).disasterLossDeduction;
    expect(at("2008-12-15", "2009-03-16")).toBe(10_000_000);
    expect(at("2008-12-15", "2009-03-17")).toBe(0);
    expect(at("2009-01-01", "2009-04-30")).toBe(10_000_000);
    expect(at("2009-01-01", "2009-05-01")).toBe(0);
  });

  it("DL-14 2003.12.31. 이전 증여: 계산 + 수증자 거주자 한정 안내 · 2004.1.1.부터 안내 없음", () => {
    const at = (giftDate: string, d: string) =>
      gift([bld(100_000_000, { giftDisasterLoss: { lossValue: 10_000_000, disasterDate: d } })], { giftDate });
    const old = at("2003-12-31", "2004-01-15");
    expect(old.disasterLossDeduction).toBe(10_000_000);
    expect(count(old.warnings, GIFT_DISASTER_LOSS_PRE_2004_NOTICE)).toBe(1);
    const next = at("2004-01-01", "2004-01-15");
    expect(next.disasterLossDeduction).toBe(10_000_000);
    expect(next.warnings).not.toContain(GIFT_DISASTER_LOSS_PRE_2004_NOTICE);
  });

  it("DL-16 별지 제10호 ㉛·㉞ 행과 구 12행 서식 ⑤ 산식", () => {
    const r = gift([bld(300_000_000, loss(40_000_000, { compensatedValue: 10_000_000 }))]);
    expect(row(r, "㉛")?.amount).toBe(30_000_000);
    expect(row(r, "㉞")?.amount).toBe(220_000_000);
    const five = r.filingFormRows.find((x) => x.number === "⑤");
    expect(five?.formula).toBe("① − ② + ③ − ④ − 재해손실공제");
    expect(five?.amount).toBe(220_000_000);
    expect(gift([bld(300_000_000)]).filingFormRows.find((x) => x.number === "⑤")?.formula).toBe("① − ② + ③ − ④");
  });

  it("DL-17 사전증여 합산(10년 내 같은 아버지 1억): §54는 합산 과세가액 4억 − §53 5천만 잔액에서 빠지고 §58 한도는 분모(합산 과세표준)가 줄어 커진다", () => {
    const prior = {
      giftDate: "2022-01-10", giftAmount: 100_000_000, donor: "father", sameDonorAsCurrent: true,
      giftTaxBase: 50_000_000, computedTax: 5_000_000, priorTaxPaid: 5_000_000,
    };
    const base = gift([bld(300_000_000)], { priors: [prior] });
    expect(base.aggregatedGiftValue).toBe(400_000_000);
    expect(base.taxBase).toBe(350_000_000);
    expect(base.finalTax).toBe(53_350_000);
    const r = gift([bld(300_000_000, loss(30_000_000))], { priors: [prior] });
    expect(r.aggregatedGiftValue).toBe(400_000_000); // 과세가액 불변
    expect(r.totalDeduction).toBe(50_000_000); // §53 소진 불변
    expect(r.disasterLossDeduction).toBe(30_000_000);
    expect(r.taxBase).toBe(320_000_000);
    expect(r.computedTax).toBe(54_000_000);
    // §58 한도 = 산출세액 × (직전 과세표준 5천만 ÷ 합산 과세표준 3.2억) = 8,437,500 ≥ 기납부 5,000,000 → 5,000,000 공제
    expect(r.priorGiftCreditDetail?.creditLimit).toBe(8_437_500);
    expect(r.priorGiftCreditDetail?.priorPaidCredit).toBe(5_000_000);
    // 신고세액공제 (54,000,000 − 5,000,000) × 3% = 1,470,000 → 결정세액 54,000,000 − 6,470,000
    expect(r.finalTax).toBe(47_530_000);
  });
});

describe("DL 증여세 §54 재해손실공제 — 2-스트림(조특법 특례)", () => {
  const STARTUP = { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 };
  // 창업자금은 토지·건물·주식 제외 — 「기타」 재산(현물 설비)
  const FUND = (value: number, extra: Record<string, unknown> = {}) =>
    ({ id: "fund", category: "other", name: "창업자금 현물", marketValue: value, isSpecialTreatmentAsset: true, ...extra });
  const ORD = (extra: Record<string, unknown> = {}) =>
    ({ id: "ord", category: "real_estate_building", name: "일반 건물", marketValue: 300_000_000, isSpecialTreatmentAsset: false, ...extra });

  it("DL-9 특례만: 15억 · 손실 1억 → 특례 과세표준 (15억 − 5억 − 1억) × 10% = 90,000,000 · ㉓ 1억 · 일반 ㉛ 0", () => {
    expect(gift([FUND(1_500_000_000)], { creditInput: STARTUP }).finalTax).toBe(100_000_000);
    const r = gift([FUND(1_500_000_000, loss(100_000_000))], { creditInput: STARTUP });
    expect(r.specialTreatmentEligible).toBe(true);
    expect(r.finalTax).toBe(90_000_000);
    expect(r.specialStreamDisasterLoss).toBe(100_000_000);
    expect(r.disasterLossDeduction).toBe(0);
    expect(r.breakdown.some((b) => b.label === "특례분 재해손실공제 ㉓" && b.amount === -100_000_000 && b.lawRef === "상증법 §54")).toBe(true);
    expect(r.disasterLossDetail?.[0].stream).toBe("special");
    expect(count(r.warnings, GIFT_DISASTER_LOSS_FILING_NOTICE)).toBe(1);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_SPILL_NOTICE);
  });

  it("DL-9b 특례분은 수수료(㉔)보다 앞(㉓): 15억 · 손실 1억 · 2호 800만 → (15억 − 5억 − 1억 − 800만) × 10% = 89,200,000", () => {
    const r = gift([FUND(1_500_000_000, loss(100_000_000))], { creditInput: STARTUP, fee: { unlistedStockAppraisalFees: [8_000_000] } });
    expect(r.specialStreamAppraisalFee).toBe(8_000_000);
    expect(r.specialStreamDisasterLoss).toBe(100_000_000);
    expect(r.finalTax).toBe(89_200_000);
    const labels = r.breakdown.map((b) => b.label);
    expect(labels.indexOf("특례분 재해손실공제 ㉓")).toBeLessThan(labels.indexOf("특례분 비상장주식 등 신용평가 수수료 (2호)"));
    expect(labels).toContain("특례분 비상장주식 등 신용평가 수수료 (2호)");
  });

  it("DL-9c 특례분 손실은 (한도 안 과세가액 − 5억) 잔액을 넘지 못한다: 5.5억 · 손실 3억 → 5천만만 공제 → 과세표준 0", () => {
    const r = gift([FUND(550_000_000, loss(300_000_000))], { creditInput: STARTUP });
    expect(r.specialStreamDisasterLoss).toBe(50_000_000);
    expect(r.finalTax).toBe(0);
    // 일반 스트림과 같이 잘리면 경고한다(capGiftDisasterLossToBalance)
    const capWarn = r.warnings.find((w) => w.startsWith("특례분 재해손실공제"));
    expect(capWarn).toContain("50,000,000원만 공제");
    // 특례분은 §53을 쓰지 않는다 — 잔액 설명은 특례 공제 기준
    expect(capWarn).toContain("특례 공제");
    expect(capWarn).not.toContain("증여재산공제");
  });

  it("DL-10 일반 건물 + 특례: 손실이 일반 자산 → 일반분만 줄고 / 특례 자산 → 특례분만 줄어든다", () => {
    const FUND15 = FUND(1_500_000_000);
    expect(gift([ORD(), FUND15], { creditInput: STARTUP }).finalTax).toBe(138_800_000); // 기준선 38,800,000 + 100,000,000
    const onOrd = gift([ORD(loss(30_000_000)), FUND15], { creditInput: STARTUP });
    expect(onOrd.disasterLossDeduction).toBe(30_000_000);
    expect(onOrd.specialStreamDisasterLoss).toBeUndefined();
    expect(onOrd.finalTax).toBe(132_980_000); // 일반 32,980,000 + 특례 100,000,000
    const onFund = gift([ORD(), FUND(1_500_000_000, loss(100_000_000))], { creditInput: STARTUP });
    expect(onFund.disasterLossDeduction).toBe(0);
    expect(onFund.specialStreamDisasterLoss).toBe(100_000_000);
    expect(onFund.finalTax).toBe(128_800_000); // 일반 38,800,000 + 특례 90,000,000
    expect(onFund.warnings).not.toContain(GIFT_DISASTER_LOSS_SPILL_NOTICE);
  });

  it("DL-11 D2 spill: 창업자금 60억(한도 50억 초과 10억이 일반) · 손실 1억 → 일반분이 전부 뺌 + 확인 필요", () => {
    const base = gift([FUND(6_000_000_000)], { creditInput: STARTUP });
    expect(base.finalTax).toBe(668_250_000); // 특례 450,000,000 + 일반 218,250,000
    const r = gift([FUND(6_000_000_000, loss(100_000_000))], { creditInput: STARTUP });
    expect(r.specialStreamDisasterLoss).toBeUndefined();
    expect(r.disasterLossDeduction).toBe(100_000_000);
    // 일반: 10억 − 5천만 − 1억 = 8.5억 × 30% − 6천만 = 195,000,000 − 3% 5,850,000 = 189,150,000 · 특례 (50억 − 5억) × 10% = 450,000,000
    expect(r.finalTax).toBe(639_150_000);
    expect(count(r.warnings, GIFT_DISASTER_LOSS_SPILL_NOTICE)).toBe(1);
    expect(r.disasterLossDetail?.[0].stream).toBe("ordinary");
  });

  it("DL-11b 특례 미적격(연령 미달) 폴백: 자산 전부 일반 → 일반분이 뺌 · spill 안내 없음(넘치는 게 아니라 전부 일반)", () => {
    const young = { ...STARTUP, specialTreatmentDoneeAge: 10 };
    const r = gift([FUND(300_000_000, loss(30_000_000))], { creditInput: young });
    expect(r.specialTreatmentEligible).toBe(false);
    expect(r.specialStreamDisasterLoss).toBeUndefined();
    expect(r.disasterLossDeduction).toBe(30_000_000);
    expect(r.warnings).not.toContain(GIFT_DISASTER_LOSS_SPILL_NOTICE);
  });

  it("DL-12b 2-스트림에서도 합산배제 자산 손실 입력은 무시 + 경고", () => {
    const nom = { id: "t", category: "other", name: "명의신탁", marketValue: 300_000_000, isAggregationExcludedGift: true, aggregationExcludedClass: "nominee_trust", isSpecialTreatmentAsset: false, ...loss(50_000_000) };
    const r = gift([FUND(1_500_000_000), nom], { creditInput: STARTUP });
    expect(r.specialStreamDisasterLoss).toBeUndefined();
    expect(r.disasterLossDeduction).toBe(0);
    expect(r.warnings.some((w) => w.includes("합산배제증여재산·이관한 증여의제이익 자산에는 재해손실공제"))).toBe(true);
  });
});

describe("DL 동시증여·병합", () => {
  const input = (donor: string, items: unknown[], extra: Record<string, unknown> = {}): GiftTaxInput =>
    ({
      giftDate: GIFT_DATE, donorRelation: "lineal_descendant", donor, giftItems: items,
      priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true }, ...extra,
    }) as unknown as GiftTaxInput;
  const A = (extra: Record<string, unknown> = {}) => bld(300_000_000, extra);
  const B = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 };

  it("DL-15a 동시증여(부·모 따로, 같은 호 §53 안분): 손실은 건 A 과세표준만 줄이고 건 B·§53 안분 공제는 불변", () => {
    // 부(그룹 A)와 조부모(그룹 B)는 같은 호(직계존속)라 §53 한도를 나누지만 동일인 병합 대상은 아니다 — 조부모 건은 §57 할증이 붙는다
    const bInput = input("grandparent", [B]);
    const without = calcSimultaneousGifts([input("father", [A()]), bInput]);
    const withLoss = calcSimultaneousGifts([input("father", [A(loss(30_000_000))]), bInput]);
    expect(withLoss).toHaveLength(2);
    // §53 한도 5천만을 과세가액 비율 3:1로 안분 → A 3,750만 · B 1,250만 (손실이 분모를 바꾸지 않는다)
    expect(without[0].totalDeduction).toBe(37_500_000);
    expect(withLoss[0].totalDeduction).toBe(37_500_000);
    expect(withLoss[1].totalDeduction).toBe(without[1].totalDeduction);
    expect(withLoss[0].aggregatedGiftValue).toBe(without[0].aggregatedGiftValue);
    // A: 3억 − 3,750만 = 2.625억 × 20% − 1천만 = 42,500,000 − 3% 1,275,000 = 41,225,000
    expect(without[0].finalTax).toBe(41_225_000);
    // A + 손실: 2.325억 × 20% − 1천만 = 36,500,000 − 3% 1,095,000 = 35,405,000
    expect(withLoss[0].disasterLossDeduction).toBe(30_000_000);
    expect(withLoss[0].taxBase).toBe(232_500_000);
    expect(withLoss[0].finalTax).toBe(35_405_000);
    // B는 같다(조부모 건: 8,750만 × 10% = 8,750,000 + §57 30% 할증)
    expect(withLoss[1].taxBase).toBe(87_500_000);
    expect(withLoss[1].computedTax).toBe(8_750_000);
    expect(withLoss[1].finalTax).toBe(without[1].finalTax);
    expect(withLoss[1].disasterLossDeduction).toBe(0);
  });

  it("DL-15b 동일인 병합 경로(같은 아버지 두 건)가 재산별 손실을 그대로 운반", () => {
    const merged = calcSimultaneousGifts([input("father", [A(loss(40_000_000, { compensatedValue: 10_000_000 }))]), input("father", [B])]);
    expect(merged).toHaveLength(1);
    expect(merged[0].warnings.some((w) => w.includes("자동 합산됨"))).toBe(true);
    // 3억 + 1억 = 4억 − 5천만 − 3천만 = 3.2억 × 30%? (5억 이하 20%) → 3.2억 × 20% − 1천만 = 54,000,000 − 3% 1,620,000 = 52,380,000
    expect(merged[0].disasterLossDeduction).toBe(30_000_000);
    expect(merged[0].taxBase).toBe(320_000_000);
    expect(merged[0].finalTax).toBe(52_380_000);
    expect(merged[0].disasterLossDetail?.map((d) => d.id)).toEqual(["b"]);
  });
});
