/**
 * §45의3 별지 제10호의3서식 **부표5**·echo(`relatedCorpForm`)·진입점 anchor.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` 부록 A §A-6·§B-0·§B-7·§D-1·§D-2 · §2 Q-5.
 * 기대값은 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1]·[2](현행 칸 번호).
 *
 * `schedule5`는 출자관계마다 1행(PR-1 호환)이고, 시트 병합(부표4 행·⑮⑯ 값이 같은 관계는 한 장)은 `sheets` — related-corp-besshi-schedule4.anchor.test.ts.
 * PR-2 변경(2건, 사유는 각 단언 주석): ① 초과 0 간접 관계의 ㉑·㉓·㊳은 «0.00%»·«0»이 아니라 공란 ② 모델에 `sheets` 필드 추가.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { deriveRcBesshi, rcBesshiSchedule5 } from "@/lib/calc/gift-deemed-rc-besshi";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import { bookCase1, bookCase2Write, mlPartnersA, multiLevel } from "./_fixtures/related-corp-per-relation-cases";

const M = 1_000_000;
const sheetsOf = (input: RelatedCorpInput, idx = 0) => {
  const res = calcRelatedCorpGift(input);
  return { res, model: deriveRcBesshi(res, idx) };
};

describe("echo — 수혜법인 입력 echo(`relatedCorpForm.shared`)", () => {
  it("사례 2: 총매출·특수관계법인 매출·③⑦⑥·배당가능이익·사업연도 종료일·법인구분", () => {
    const { res } = sheetsOf(bookCase2Write());
    // 부표1·2·3용 `controller`·`ownership`은 related-corp-besshi-schedule123.anchor.test.ts가 고정한다 — 여기서는 PR-1 입력 echo만
    const { controller: _controller, ownership: _ownership, ...inputEcho } = res.relatedCorpForm!.shared;
    expect(inputEcho).toEqual({
      enterpriseSize: "large",
      totalSales: 600_000 * M,
      relatedSales: 380_000 * M, // 군산 100,000 + 남원 70,000 + 전주 30,000 + 순천 180,000
      preTaxAdjOperatingIncome: 25_600 * M,
      taxableIncome: 24_000 * M,
      corporateTaxNet: 4_360 * M,
      distributableProfit: 14_500 * M,
      fiscalYearEndDate: "2025-12-31",
    });
  });

  it("사례 1: 배당가능이익 미입력이면 필드 없음(0으로 채우지 않는다)", () => {
    const { res } = sheetsOf(bookCase1());
    expect(res.relatedCorpForm?.shared.distributableProfit).toBeUndefined();
    expect(res.relatedCorpForm?.shared.relatedSales).toBe(15_000 * M);
  });

  it("applied가 아니면 echo 없음 — era 차단(2017 사업연도) · 과세요건 미충족(특수관계 매출 0)", () => {
    expect(calcRelatedCorpGift({ ...bookCase1(), fiscalYearEndDate: "2017-12-31" }).relatedCorpForm).toBeUndefined();
    const noRelated = { ...bookCase1(), salesPartners: bookCase1().salesPartners.map((p) => ({ ...p, isRelated: false })) };
    const res = calcRelatedCorpGift(noRelated);
    expect(res.applied).toBe(false);
    expect(res.relatedCorpForm).toBeUndefined();
  });

  it("echo는 JSON 직렬화 가능한 plain 값만(BigInt·Map 없음)", () => {
    const { res } = sheetsOf(bookCase2Write());
    expect(() => JSON.stringify(res)).not.toThrow();
  });
});

describe("부표5 — 사례 2 (출자관계 3건 = 3행)", () => {
  const { model } = sheetsOf(bookCase2Write());
  const [d, gs, nw] = model.schedule5;

  it("3행: 직접 · 군산 경유 · 남원 경유 / ㊴는 마지막 행에만", () => {
    expect(model.schedule5.map((x) => [x.kind, x.viaCorpNames])).toEqual([["direct", []], ["indirect", ["군산"]], ["indirect", ["남원"]]]);
    expect(d.subtotal).toBeUndefined();
    expect(gs.subtotal).toBeUndefined();
    expect(nw.subtotal).toBe(3_652_485_176);
  });

  it("가·나(수혜법인 공통) — ③ 25,600M · ⑥ 4,360M · ⑦ 24,000M · ⑩ 600,000M · ⑪ 380,000M · ⑫ 0", () => {
    for (const row of model.schedule5) {
      expect(row.operatingIncomeAdjusted).toBe(25_600 * M);
      expect(row.corporateTaxNet).toBe(4_360 * M);
      expect(row.taxableIncome).toBe(24_000 * M);
      expect(row.totalSales).toBe(600_000 * M);
      expect(row.relatedSales).toBe(380_000 * M);
      expect(row.excludedSales).toBe(0);
      expect(row.shareholderName).toBe("김납세");
    }
  });

  it("[1] 직접: ⑧ 79.33 · ⑨ 16,850,400,000 · ⑬ 124,000M · ⑭ 53.78 · ⑮ 48.78 · ⑰ 35 · ⑳ 35 · ㉒ 2,876,958,000 · ㊲ 2,593,513,863", () => {
    expect(d.taxableSalesRatio.pct2).toBe("79.33");
    expect(d.profit).toBe(16_850_400_000);
    expect(d.taxableExcludedSales).toBe(124_000 * M);
    expect(d.tradeRatio.pct2).toBe("53.78");
    expect(d.tradeOver.pct2).toBe("48.78");
    expect(d.directRaw?.pct2).toBe("35.00");
    expect(d.overDirect?.pct2).toBe("35.00");
    expect(d.indirectRaw).toBeUndefined();
    expect(d.gainDirect).toBe(2_876_958_000);
    expect(d.gainIndirect).toBeUndefined();
    expect(d.netDirect).toBe(2_593_513_863);
  });

  it("[1] 마 ㉕㉖㉗㉘ — 500,000,000 · 14,500,000,000 · 35% · 283,444,137 (⑮1호는 직접 관계 행에만)", () => {
    expect(d.dividend1).toEqual({ income: 500 * M, distributable: 14_500 * M, directRatio: { pct2: "35.00", frac: { numer: 7, denom: 20 } }, deduction: 283_444_137 });
    expect(d.dividend2).toBeUndefined();
    expect(gs.dividend1).toBeUndefined();
  });

  it("[2] 군산 경유: ⑧ 69.33 · ⑨ 14,726,400,000 · ⑭ 47.12 · ⑮ 42.12 · ⑱ 12 · ㉑ 12 · ㉓ 744,249,600 · ㊳ 664,650,713", () => {
    expect(gs.taxableSalesRatio.pct2).toBe("69.33");
    expect(gs.profit).toBe(14_726_400_000);
    expect(gs.tradeRatio.pct2).toBe("47.12");
    expect(gs.tradeOver.pct2).toBe("42.12");
    expect(gs.indirectRaw?.pct2).toBe("12.00");
    expect(gs.overIndirect?.pct2).toBe("12.00");
    expect(gs.directRaw).toBeUndefined();
    expect(gs.gainIndirect).toBe(744_249_600);
    expect(gs.netIndirect).toBe(664_650_713);
  });

  it("[2] 마 ㉚㉛㉜㉝㉞㉟ — 400,000,000 · 5,000,000,000 · 14,500,000,000 · 30% · 40% · 79,598,887 (⑮2호는 hop 첫 간접 행에만)", () => {
    expect(gs.dividend2).toEqual({
      income: 400 * M,
      corpDistributable: 5_000 * M,
      beneficiaryDistributable: 14_500 * M,
      holding: { pct2: "30.00", frac: { numer: 3, denom: 10 } },
      ownerRatio: { pct2: "40.00", frac: { numer: 2, denom: 5 } },
      deduction: 79_598_887,
    });
    expect(gs.dividend1).toBeUndefined();
    expect(nw.dividend2).toBeUndefined();
  });

  it("[3] 남원 경유: ⑧ 71.17 · ⑨ 15,115,800,000 · ⑭ 48.48 · ⑮ 43.48 · ⑱ 6 · ㉑ 6 · ㉓ ㊳ 394,320,600", () => {
    expect(nw.taxableSalesRatio.pct2).toBe("71.17");
    expect(nw.profit).toBe(15_115_800_000);
    expect(nw.tradeRatio.pct2).toBe("48.48");
    expect(nw.tradeOver.pct2).toBe("43.48");
    expect(nw.indirectRaw?.pct2).toBe("6.00");
    expect(nw.overIndirect?.pct2).toBe("6.00");
    expect(nw.gainIndirect).toBe(394_320_600);
    expect(nw.netIndirect).toBe(394_320_600);
  });

  it("행별 ㊲㊳ 합 = ㊴ = 본표 ㉒ 계 (자기일관)", () => {
    const sum = model.schedule5.reduce((a, x) => a + (x.netDirect ?? 0) + (x.netIndirect ?? 0), 0);
    expect(sum).toBe(nw.subtotal);
    expect(sum).toBe(model.main!.total);
  });
});

describe("부표5 — 사례 1 (중소 ㈜서울, 김일감: 직접 + 강남 경유 간접 7%(초과 0))", () => {
  const { model } = sheetsOf(bookCase1(), 0);
  const [d, ind] = model.schedule5;

  it("③ 2,500M · ⑥ 340M · ⑦ 1,800M · ⑧ 60.00 · ⑨ 1,296,000,000 · ⑩ 20,000M · ⑪ 15,000M · ⑬ 8,000M · ⑭ 58.33 · ⑮ 8.33", () => {
    expect(d.operatingIncomeAdjusted).toBe(2_500 * M);
    expect(d.corporateTaxNet).toBe(340 * M);
    expect(d.taxableIncome).toBe(1_800 * M);
    expect(d.taxableSalesRatio.pct2).toBe("60.00");
    expect(d.profit).toBe(1_296_000_000);
    expect(d.totalSales).toBe(20_000 * M);
    expect(d.relatedSales).toBe(15_000 * M);
    expect(d.taxableExcludedSales).toBe(8_000 * M);
    expect(d.tradeRatio.pct2).toBe("58.33");
    expect(d.tradeOver.pct2).toBe("8.33");
  });

  it("다 ⑰ 30 · ⑱ 7 · ⑳ 27 · ㉑ 공란 — 간접 관계는 초과분 0이라도 ⑱ 보유비율은 행으로 낸다", () => {
    expect(d.directRaw?.pct2).toBe("30.00");
    expect(d.overDirect?.pct2).toBe("27.00");
    expect(ind.indirectRaw?.pct2).toBe("7.00");
    // PR-2 변경: PR-1은 «0.00»이었으나 책자 사례 1 부표5(963~1008행)는 ㉑을 공란으로 적는다 — 병합 시트(직접+강남 경유)에서 «0.00%»가 보이면 책자와 다르다
    expect(ind.overIndirect).toBeUndefined();
    expect(ind.gainIndirect).toBeUndefined(); // ㉓ 공란 (PR-1: 0)
    expect(ind.netIndirect).toBeUndefined(); // ㊳ 공란 (PR-1: 0)
  });

  it("㉒ ㊲ 29,160,000 · ㊴ 29,160,000(마지막 행) · 마 배당 칸 없음(배당 입력 없음)", () => {
    expect(d.gainDirect).toBe(29_160_000);
    expect(d.netDirect).toBe(29_160_000);
    expect(ind.subtotal).toBe(29_160_000);
    expect(model.schedule5.some((x) => x.dividend1 || x.dividend2)).toBe(false);
  });
});

describe("진입점 — 옛 저장 결과·JSON 왕복·범위 밖", () => {
  it("JSON 왕복 후에도 같은 모델(본표·부표5 전 칸)", () => {
    const { res, model } = sheetsOf(bookCase2Write());
    const round = JSON.parse(JSON.stringify(res)) as typeof res;
    expect(deriveRcBesshi(round, 0)).toEqual(model);
    expect(model.available).toBe(true);
    expect(model.fiscalYearEnd).toBe("2025-12-31");
    expect(model.enterpriseSize).toBe("large");
  });

  it("옛 저장 결과(relatedCorpForm 없음)·recipientBreakdown 없음·인덱스 범위 밖 — throw 없이 available:false", () => {
    const { res } = sheetsOf(bookCase2Write());
    const legacy = { ...res, relatedCorpForm: undefined };
    // PR-2 변경: 모델에 `sheets` 필드가 추가돼 «없음»도 빈 배열을 싣는다(UI가 undefined 분기를 두지 않게)
    const none = { available: false, schedule5: [], sheets: [] };
    expect(deriveRcBesshi(legacy, 0)).toEqual(none);
    expect(deriveRcBesshi({}, 0)).toEqual(none);
    expect(deriveRcBesshi(res, 9)).toEqual(none);
    // relations 없는 더 옛 결과
    const noRelations = { ...res, recipientBreakdown: res.recipientBreakdown!.map(({ relations: _r, ...rest }) => rest) };
    expect(deriveRcBesshi(noRelations, 0).available).toBe(false);
    expect(rcBesshiSchedule5(res.relatedCorpForm!, noRelations.recipientBreakdown[0])).toEqual([]);
  });
});

describe("배당공제 구성값 echo — 입력이 없으면 붙지 않고(자동 채움 없음), 있으면 계산에 쓴 값", () => {
  it("배당소득 입력 제거 → dividend 필드 없음 · 공제 0", () => {
    const input = bookCase2Write();
    input.shareholders = input.shareholders.map(({ dividendFromBeneficiary: _d, ...s }) => s);
    input.intermediaryCorps = input.intermediaryCorps.map((n) => ({ ...n, owners: n.owners.map(({ dividendIncome: _i, ...o }) => o) }));
    const { res } = sheetsOf(input);
    const rels = res.recipientBreakdown![0].relations!;
    expect(rels.every((x) => x.dividend === undefined && x.dividendDeduction === 0)).toBe(true);
  });

  it("다층 ㉝ — 계산에 쓴 «경로합»을 싣는다(입력 지분 10%가 아니라 A의 직접 10% + B 경유 50%×60% = 40%)", () => {
    const input = multiLevel(mlPartnersA());
    input.distributableProfit = 10_000 * M;
    input.intermediaryCorps[0] = { ...input.intermediaryCorps[0], distributableProfit: 4_000 * M, owners: [{ individualId: "k", ratio: { numer: 50, denom: 100 }, dividendIncome: 100 * M }] };
    const { res } = sheetsOf(input);
    const rel = res.recipientBreakdown![0].relations!.find((x) => x.dividend?.clause2);
    expect(rel).toBeDefined();
    expect(input.intermediaryCorps[0].stakeInBeneficiary).toEqual({ numer: 10, denom: 100 }); // 입력만 보면 10%
    expect(rel!.dividend!.clause2).toMatchObject({ income: 100 * M, corpDistributable: 4_000 * M, beneficiaryDistributable: 10_000 * M, holdingInBeneficiary: { numer: 2, denom: 5 } });
    // 부표5 ㉝ 표기 40.00%
    expect(deriveRcBesshi(res, 0).schedule5.find((x) => x.dividend2)?.dividend2?.holding?.pct2).toBe("40.00");
  });
});

describe("증여세 연계 — 이관 항목 하나(deemed_profit)로 calcGiftTax (Q-5)", () => {
  const taxOf = (value: number) => {
    const form = {
      ...INITIAL_FORM,
      giftDate: "2025-12-31",
      donor: "father" as const,
      giftItems: [
        { id: "rc", category: "cash" as const, name: "일감몰아주기", marketValue: value, isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit" as const },
      ],
    };
    return calcGiftTax(buildGiftTaxInput(form));
  };

  it("사례 1: 증여의제이익 66,960,000 중 김일감 29,160,000 → 산출 2,916,000 · 신고세액공제 87,480 · 납부 2,828,520 (책자 일치)", () => {
    const t = taxOf(29_160_000);
    expect(t.aggregationExcludedDetail?.computedTax).toBe(2_916_000);
    expect(t.aggregationExcludedDetail?.finalTax).toBe(2_828_520);
  });

  it("사례 2: 산출 1,366,242,588 · 공제 40,987,277 · 납부 1,325,255,311 — 책자는 …310(책자 자신의 ㉖−㉗ 산술도 …311이라 책자 쪽 1원 오기. 엔진 유지·1원 tolerance 쓰지 않음)", () => {
    const t = taxOf(3_652_485_176);
    expect(t.aggregationExcludedDetail?.computedTax).toBe(1_366_242_588);
    expect(t.aggregationExcludedDetail?.totalCredit).toBe(40_987_277);
    expect(1_366_242_588 - 40_987_277).toBe(1_325_255_311); // 책자 ㉖ − ㉗ 산술
    expect(t.aggregationExcludedDetail?.finalTax).toBe(1_325_255_311);
  });
});
