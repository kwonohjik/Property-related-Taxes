/**
 * anchor: 상속·증여 신고불성실가산세의 시기 구분 (별지9호 리뷰 N-37 · N-38 (가)(나)(라))
 *
 * · N-37 — §47의3④1호 다목의 부정행위 단서는 법률 제19189호가 넣었고 부칙 §6이 2023.1.1. 이후 상속개시·증여분부터로 정한다.
 * · (가) — 역외거래 60%는 법률 제12848호가 넣었고 부칙 §10④가 2015.7.1. 이후 상속·증여분부터로 정한다. 그 전은 40%.
 * · (나) — 2015.6.30. 이전 무신고의 기준은 산출세액(§27·§57 가산 포함)이다. 빼는 것은 기납부세액(국기령 §27①4호 = §28·§58 증여세액공제)뿐.
 * · (라) — 2015.6.30. 이전 과소신고는 산출세액 × 과소신고분 과세표준 ÷ 과세표준 (§47의3①1호·⑤1호, 2014.1.1. 시행본).
 *
 * 기대값: 상속세 과세표준 1,495,000,000 → 산출세액 438,000,000 (자녀 1명 · 현금 20억).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceGiftFilingPenalty } from "@/lib/tax-engine/inheritance-gift-penalty";
import type { InheritanceGiftPenaltyInput } from "@/lib/tax-engine/inheritance-gift-penalty";
import type { GiftTaxInput, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const CHILD = { id: "c1", relation: "child", name: "자녀", birthDate: "1960-01-01" } as const;

function inh(args: {
  deathDate: string;
  cash?: number;
  penalty: InheritanceGiftPenaltyInput;
  reportedTaxBase?: number;
  shortTerm?: boolean;
  priorGift?: boolean;
  isFiledOnTime?: boolean;
}): InheritanceTaxInput {
  const priorGifts = args.priorGift
    ? [{ giftDate: "2010-03-10", doneeId: "c1", isHeir: true, giftAmount: 1_000_000_000, giftTaxPaid: 231_000_000 }]
    : [];
  return {
    decedentType: "resident",
    deathDate: args.deathDate,
    estateItems: [{ id: "e1", category: "cash", name: "현금", marketValue: args.cash ?? 2_000_000_000 }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    heirs: [CHILD],
    preGiftsWithin10Years: priorGifts,
    deductionInput: { heirs: [CHILD], preferredMethod: "lump_sum" },
    creditInput: {
      isFiledOnTime: args.isFiledOnTime ?? args.penalty.filingStatus === "on_time",
      priorGifts,
      ...(args.reportedTaxBase !== undefined ? { reportedTaxBase: args.reportedTaxBase } : {}),
      ...(args.shortTerm
        ? { shortTermReinheritYears: 1, shortTermReinheritTaxPaid: 150_000_000 }
        : {}),
    },
    filingPenalty: args.penalty,
  } as unknown as InheritanceTaxInput;
}

const NONE: InheritanceGiftPenaltyInput = { filingStatus: "none" };
const under = (originalFiledTax: number, extra: Partial<InheritanceGiftPenaltyInput> = {}): InheritanceGiftPenaltyInput => ({
  filingStatus: "on_time",
  isUnderReported: true,
  originalFiledTax,
  ...extra,
});

describe("N-37 다목의 부정행위 단서 — 2023.1.1. 이후 상속개시·증여분부터", () => {
  const pen = under(100_000_000, { underReportExclusion: "supplementary_valuation", penaltyReason: "fraudulent" });

  it("2022-12-31 개시 — 다목 적용제외가 부정행위여도 성립한다", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2022-12-31", penalty: pen, reportedTaxBase: 500_000_000 }));
    expect(r.filingPenaltyDetail!.filingPenalty).toBe(0);
    expect(r.filingPenaltyDetail!.exclusionApplied).toBe("supplementary_valuation");
  });

  it("2023-01-01 개시 — 단서에 걸려 40%", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2023-01-01", penalty: pen, reportedTaxBase: 500_000_000 }));
    expect(r.filingPenaltyDetail!.exclusionOverriddenByFraud).toBe("supplementary_valuation");
    expect(r.filingPenaltyDetail!.filingPenalty).toBeGreaterThan(0);
  });

  it("증여일 2022-06-15 — 증여세도 단서를 적용하지 않는다", () => {
    const r = calcGiftTax(gift("2022-06-15", under(0, { underReportExclusion: "supplementary_valuation", penaltyReason: "fraudulent" })));
    expect(r.filingPenaltyDetail!.exclusionApplied).toBe("supplementary_valuation");
  });
});

/** 직계비속 현금 10억 증여 (성년) */
function gift(giftDate: string, penalty: InheritanceGiftPenaltyInput, reportedTaxBase?: number): GiftTaxInput {
  return {
    giftDate,
    donorRelation: "lineal_descendant",
    donor: "mother",
    giftItems: [{ id: "g1", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
    priorGiftsWithin10Years: [],
    isGenerationSkip: false,
    isMinorDonee: false,
    deductionInput: { donorRelation: "lineal_descendant" },
    creditInput: {
      isFiledOnTime: penalty.filingStatus === "on_time",
      ...(reportedTaxBase !== undefined ? { reportedTaxBase } : {}),
    },
    filingPenalty: penalty,
  } as unknown as GiftTaxInput;
}

describe("N-38(가) 역외거래 60% — 2015.7.1. 이후 상속·증여분부터", () => {
  const pen: InheritanceGiftPenaltyInput = { filingStatus: "none", penaltyReason: "offshore_fraud" };

  it("2015-06-30 개시 — 40%", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2015-06-30", penalty: pen }));
    expect(r.filingPenaltyDetail!.penaltyRate).toBe(0.4);
    expect(r.underreportPenalty).toBe(175_200_000);
  });

  it("2015-07-01 개시 — 60%", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2015-07-01", penalty: pen }));
    expect(r.filingPenaltyDetail!.penaltyRate).toBe(0.6);
    expect(r.underreportPenalty).toBe(262_800_000);
  });

  it("증여일 2014-05-10 — 40%", () => {
    const r = calcGiftTax(gift("2014-05-10", pen));
    expect(r.filingPenaltyDetail!.penaltyRate).toBe(0.4);
  });
});

describe("N-38(나) 2015.6.30. 이전 무신고 — 산출세액 기준", () => {
  it("2014년 개시 · 무신고 · 단기재상속공제 — 산출세액 438,000,000 × 20%", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2014-05-10", penalty: NONE, shortTerm: true }));
    expect(r.finalTax).toBe(288_000_000);
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(438_000_000);
    expect(r.underreportPenalty).toBe(87_600_000);
    expect(r.warnings.some((w) => w.includes("산출세액"))).toBe(true);
  });

  it("2015-07-01 개시 — 종전대로 결정세액 기준", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2015-07-01", penalty: NONE, shortTerm: true }));
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(r.finalTax);
  });

  it("2014년 개시 · 사전증여 — 일반 무신고는 증여세액공제(기납부세액)를 빼고, 부정 무신고는 빼지 않는다", () => {
    const normal = calcInheritanceTax(inh({ deathDate: "2014-05-10", penalty: NONE, priorGift: true }));
    expect(normal.filingPenaltyDetail!.penaltyBase).toBe(838_000_000 - 231_000_000);
    const fraud = calcInheritanceTax(
      inh({ deathDate: "2014-05-10", penalty: { filingStatus: "none", penaltyReason: "fraudulent" }, priorGift: true }),
    );
    // §47의2⑤(2012.1.1. 시행본)는 「제1항을 적용할 때」에만 기납부세액을 뺀다
    expect(fraud.filingPenaltyDetail!.penaltyBase).toBe(838_000_000);
  });
});

describe("N-38(라) 2015.6.30. 이전 과소신고 — 산출세액 × 과소신고분 과세표준 ÷ 과세표준", () => {
  it("신고 7억 → 결정 20억 (누진구간 걸침)", () => {
    const r = calcInheritanceTax(
      inh({ deathDate: "2014-05-10", penalty: under(26_100_000), reportedTaxBase: 195_000_000 }),
    );
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(380_869_565);
    expect(r.underreportPenalty).toBe(38_086_956);
  });

  it("신고 10억 → 결정 20억 · 2010년 증여 10억 — 비율 계산 뒤 증여세액공제를 뺀다", () => {
    const r = calcInheritanceTax(
      inh({ deathDate: "2014-05-10", penalty: under(100_000_000), reportedTaxBase: 1_495_000_000, priorGift: true }),
    );
    expect(r.computedTax).toBe(838_000_000);
    expect(r.underreportPenalty).toBe(10_487_174);
  });

  it("전액 부정행위 — 비율 금액 × 40% (기납부세액은 나목에서만 뺀다)", () => {
    const r = calcInheritanceTax(
      inh({
        deathDate: "2014-05-10",
        penalty: under(100_000_000, { penaltyReason: "fraudulent" }),
        reportedTaxBase: 1_495_000_000,
        priorGift: true,
      }),
    );
    // 838,000,000 × 1,000,000,000 / 2,495,000,000 = 335,871,743
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(335_871_743);
    expect(r.underreportPenalty).toBe(134_348_697);
  });

  it("2015-07-01 개시 — 종전대로 결정세액 − 당초 신고세액", () => {
    const r = calcInheritanceTax(
      inh({ deathDate: "2015-07-01", penalty: under(26_100_000), reportedTaxBase: 195_000_000 }),
    );
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(r.finalTax - 26_100_000);
  });

  it("증여일 2014-05-10 — 증여세도 비율 방식", () => {
    // 과세표준 970,000,000(직계비속 공제 3천만원 → 2014년 5천만원: 950,000,000) · 신고 450,000,000
    const r = calcGiftTax(gift("2014-05-10", under(0), 450_000_000));
    const expectedBase = Math.floor((r.computedTax * (r.taxBase - 450_000_000)) / r.taxBase);
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(expectedBase);
    expect(r.filingPenaltyDetail!.filingPenalty).toBe(Math.floor(expectedBase / 10));
  });

  it("신고한 과세표준이 없으면(직접 호출) 현행 기준으로 두고 확인 필요를 알린다", () => {
    const r = calcInheritanceGiftFilingPenalty(400_000_000, under(100_000_000), { baseDate: "2014-05-10" });
    expect(r.penaltyBase).toBe(300_000_000);
    expect(r.eraNotices?.[0]).toMatch(/확인 필요/);
  });
});

describe("N-38 시기 경계 — 2007~2011년 상속의 증여세액공제 차감(국기법 §47의2⑧)", () => {
  const taxes = { computedTax: 838_000_000, surcharge: 0, priorGiftTaxCredit: 231_000_000, taxBase: 2_495_000_000 };

  it("2010년 개시 과소신고 — (산출세액 − 증여세액공제) × 비율", () => {
    const r = calcInheritanceGiftFilingPenalty(500_000_000, under(100_000_000), {
      baseDate: "2010-05-10",
      taxes: { ...taxes, reportedTaxBase: 1_495_000_000 },
    });
    // (838,000,000 − 231,000,000) × 1,000,000,000 / 2,495,000,000 = 243,286,573
    expect(r.penaltyBase).toBe(243_286_573);
    expect(r.filingPenalty).toBe(24_328_657);
  });

  it("2006년 개시 무신고 — 구 상증법 §78①은 산출세액 기준(증여세액공제를 빼지 않는다)", () => {
    const r = calcInheritanceGiftFilingPenalty(500_000_000, NONE, { baseDate: "2006-05-10", taxes });
    expect(r.penaltyBase).toBe(838_000_000);
  });

  it("2014년 개시 · 징수유예 — 기준에서 빼고 확인 필요를 알린다", () => {
    const r = calcInheritanceGiftFilingPenalty(500_000_000, NONE, {
      baseDate: "2014-05-10",
      taxes: { ...taxes, priorGiftTaxCredit: 0, culturalDeferredTax: 38_000_000 },
    });
    expect(r.penaltyBase).toBe(800_000_000);
    expect(r.eraNotices?.join(" ")).toMatch(/징수유예세액 38,000,000원/);
  });

  it("추가로 납부할 세액이 없으면 가산세도 없다", () => {
    const r = calcInheritanceGiftFilingPenalty(0, NONE, { baseDate: "2014-05-10", taxes });
    expect(r.filingPenalty).toBe(0);
  });
});

const OLD_DIFFERS = /세율이 지금과 다릅니다/;
const TAXES = { computedTax: 838_000_000, surcharge: 0, priorGiftTaxCredit: 231_000_000, taxBase: 2_495_000_000 };
const UNDER_TAXES = { ...TAXES, reportedTaxBase: 1_495_000_000 };
const fraudNone: InheritanceGiftPenaltyInput = { filingStatus: "none", penaltyReason: "fraudulent" };

describe("Q-14 2006.12.31. 이전 — 당시 세율이 다른 조건은 기준 금액을 바꾸지 않고 안내만", () => {
  it("2006-05-10 부정 무신고 · 단기재상속 — 수정 전 금액 115,200,000 유지", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2006-05-10", penalty: fraudNone, shortTerm: true }));
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(r.finalTax);
    expect(r.underreportPenalty).toBe(115_200_000);
    expect(r.filingPenaltyDetail!.eraBasis).toBeUndefined();
    expect(r.warnings.some((w) => OLD_DIFFERS.test(w))).toBe(true);
  });

  it("2006-12-31 부정 과소신고 — 현행 기준 금액 유지", () => {
    const r = calcInheritanceGiftFilingPenalty(500_000_000, under(100_000_000, { penaltyReason: "fraudulent" }), {
      baseDate: "2006-12-31",
      taxes: UNDER_TAXES,
    });
    expect(r.penaltyBase).toBe(400_000_000);
    expect(r.eraNotices?.join(" ")).toMatch(OLD_DIFFERS);
  });

  it("2007-01-01 부정 무신고 — 국세기본법 방식(산출세액 기준)", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2007-01-01", penalty: fraudNone, shortTerm: true }));
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(438_000_000);
    expect(r.warnings.some((w) => OLD_DIFFERS.test(w))).toBe(false);
  });

  it("2006-12-31 / 2007-01-01 일반 과소신고 — 증여세액공제 차감 여부가 갈린다", () => {
    const at = (baseDate: string) =>
      calcInheritanceGiftFilingPenalty(500_000_000, under(100_000_000), { baseDate, taxes: UNDER_TAXES });
    // 838,000,000 × 1,000,000,000 / 2,495,000,000
    expect(at("2006-12-31").penaltyBase).toBe(335_871_743);
    expect(at("2006-12-31").eraBasis!.ruleRef).toBe("구 상증법 §78①");
    expect(at("2007-01-01").penaltyBase).toBe(243_286_573);
  });

  it("상속 신고기한 2003.12.31. 이전 과소신고(당시 20%) — 2003-06-30은 안내만, 2003-07-01은 당시 기준", () => {
    const at = (baseDate: string) =>
      calcInheritanceGiftFilingPenalty(500_000_000, under(100_000_000), { baseDate, taxes: UNDER_TAXES });
    expect(at("2003-06-30").penaltyBase).toBe(400_000_000);
    expect(at("2003-06-30").eraNotices?.join(" ")).toMatch(OLD_DIFFERS);
    expect(at("2003-07-01").penaltyBase).toBe(335_871_743);
  });

  it("증여 신고기한은 3개월 — 2003-09-30은 안내만, 2003-10-01은 당시 기준", () => {
    const at = (baseDate: string) =>
      calcInheritanceGiftFilingPenalty(500_000_000, under(100_000_000), { baseDate, taxKind: "gift", taxes: UNDER_TAXES });
    expect(at("2003-09-30").penaltyBase).toBe(400_000_000);
    expect(at("2003-10-01").penaltyBase).toBe(335_871_743);
  });

  it("2002년 일반 무신고(당시 20%) — 산출세액 기준 유지", () => {
    const r = calcInheritanceGiftFilingPenalty(500_000_000, NONE, { baseDate: "2002-05-10", taxes: TAXES });
    expect(r.penaltyBase).toBe(838_000_000);
  });

  it("2003년 상반기 무신고 · 사전증여 — 가산 누락분 10%가 있어 안내만", () => {
    const r = calcInheritanceGiftFilingPenalty(500_000_000, NONE, { baseDate: "2003-05-10", taxes: TAXES });
    expect(r.penaltyBase).toBe(500_000_000);
    expect(r.eraNotices?.join(" ")).toMatch(OLD_DIFFERS);
  });
});

describe("N-38 시기 경계 — 2012.1.1. · 기한후신고 2011.1.1.", () => {
  it("부정 무신고 — 2011-12-31은 증여세액공제를 빼고, 2012-01-01은 빼지 않는다", () => {
    const at = (baseDate: string) => calcInheritanceGiftFilingPenalty(500_000_000, fraudNone, { baseDate, taxes: TAXES });
    expect(at("2011-12-31").penaltyBase).toBe(607_000_000);
    expect(at("2012-01-01").penaltyBase).toBe(838_000_000);
  });

  it("일반 과소신고 — 차감 순서가 2012-01-01부터 비율 뒤로 바뀐다", () => {
    const at = (baseDate: string) =>
      calcInheritanceGiftFilingPenalty(500_000_000, under(100_000_000), { baseDate, taxes: UNDER_TAXES });
    expect(at("2011-12-31").penaltyBase).toBe(243_286_573);
    expect(at("2012-01-01").penaltyBase).toBe(335_871_743 - 231_000_000);
  });

  it("기한후신고일 2010-12-31은 증여세액공제를 빼지 않고, 2011-01-01은 뺀다", () => {
    const at = (actualFilingDate: string) =>
      calcInheritanceGiftFilingPenalty(
        500_000_000,
        { filingStatus: "late", statutoryDeadline: "2010-11-30", actualFilingDate },
        { baseDate: "2010-05-10", taxes: TAXES },
      );
    expect(at("2010-12-31").penaltyBase).toBe(838_000_000);
    expect(at("2011-01-01").penaltyBase).toBe(607_000_000);
  });
});

describe("N-38 일부 부정행위 과소신고 — 당시 규정으로 계산하지 못한다(자동 안분 없음)", () => {
  it("2014년 개시 · 부정행위분 1억 — 현행 기준 금액 + 그 사유 안내", () => {
    const r = calcInheritanceGiftFilingPenalty(
      500_000_000,
      under(100_000_000, { penaltyReason: "fraudulent", fraudulentPortion: 100_000_000 }),
      { baseDate: "2014-05-10", taxes: UNDER_TAXES },
    );
    expect(r.penaltyBase).toBe(400_000_000);
    expect(r.filingPenalty).toBe(70_000_000);
    expect(r.eraBasis).toBeUndefined();
    const notice = r.eraNotices!.join(" ");
    expect(notice).toContain("부정행위분을 따로 넣은 경우 당시 규정으로 계산하지 못");
    expect(r.eraNotices!.every((n) => n.length <= 150)).toBe(true);
  });
});

describe("당시 규정 기준이면 근거·산식을 결과에 싣는다", () => {
  it("2014년 무신고 — 구 국세기본법 §47의2", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2014-05-10", penalty: NONE, shortTerm: true }));
    const d = r.filingPenaltyDetail!;
    expect(d.ruleRef).toBe("구 국세기본법 §47의2 · 2014.12.23. 개정 부칙 §10④");
    expect(d.eraBasis).toEqual({ ruleRef: d.ruleRef, formula: "산출세액(할증 포함) 438,000,000" });
  });

  it("2015-07-01 — 현행 근거, eraBasis 없음", () => {
    const r = calcInheritanceTax(inh({ deathDate: "2015-07-01", penalty: NONE }));
    expect(r.filingPenaltyDetail!.ruleRef).toBe("국세기본법 §47의2");
    expect(r.filingPenaltyDetail!.eraBasis).toBeUndefined();
  });
});

/** 자녀 1 + 영리법인 — 현금 30억 가운데 27억을 법인이 받는다 (§3의2① 단서 면제) */
function withCorporate(deathDate: string, penalty: InheritanceGiftPenaltyInput, reportedTaxBase?: number): InheritanceTaxInput {
  const corp = { id: "corp", relation: "corporate", name: "법인", isHeir: false, isForProfit: true } as const;
  const heirs = [CHILD, corp];
  const base = inh({ deathDate, penalty, reportedTaxBase });
  return {
    ...base,
    heirs,
    estateItems: [
      {
        id: "e1",
        category: "cash",
        name: "현금",
        marketValue: 3_000_000_000,
        heirAllocations: [
          { heirId: "c1", amount: 300_000_000 },
          { heirId: "corp", amount: 2_700_000_000 },
        ],
      },
    ],
    deductionInput: { heirs, deathDate, preferredMethod: "lump_sum", legateeAmountNonHeir: 2_700_000_000 },
  } as unknown as InheritanceTaxInput;
}

describe("2015.6.30. 이전 + 영리법인 유증 — 면제세액을 당시 기준에 넣지 않는다(근거 미확인)", () => {
  const notice = (r: ReturnType<typeof calcInheritanceTax>) => r.warnings.find((w) => w.includes("영리법인 면제세액"));

  it("2014년 개시 · 무신고 — 현행 기준 금액 + 확인 필요", () => {
    const r = calcInheritanceTax(withCorporate("2014-05-01", NONE));
    expect(r.corporateExemption!.amount).toBeGreaterThan(0);
    expect(r.computedTax).toBe(920_000_000);
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(r.finalTax);
    expect(r.filingPenaltyDetail!.eraBasis).toBeUndefined();
    expect(notice(r)).toContain("확인 필요");
    expect(notice(r)!.length).toBeLessThanOrEqual(150);
  });

  it("2014년 개시 · 과소신고 — 같은 처리", () => {
    const r = calcInheritanceTax(withCorporate("2014-05-01", under(10_000_000), 100_000_000));
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(r.finalTax - 10_000_000);
    expect(r.filingPenaltyDetail!.eraBasis).toBeUndefined();
    expect(notice(r)).toContain("확인 필요");
  });

  it("2016년 개시 — 현행 규정이라 그 고지가 없다", () => {
    const r = calcInheritanceTax(withCorporate("2016-05-01", NONE));
    expect(r.filingPenaltyDetail!.penaltyBase).toBe(r.finalTax);
    expect(notice(r)).toBeUndefined();
  });
});
