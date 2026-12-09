/**
 * §29 외국납부세액공제 한도(상증령 §21①)·§30③ 단기재상속공제 상한 — 세대생략 할증(§27) 제외 기준 anchor
 * (RO2612 확인 필요 3 · 사용자 결정 A 2026-12-09)
 *
 * 법령(KoreanLaw MCP 현행 실독):
 *   - 상증법 §26: 「…계산한 금액(이하 "상속세산출세액"이라 한다)」 — 정의어에 §27 할증이 없다.
 *   - 상증령 §21① 계산식: 「상속세산출세액 × 외국…과세표준 / 법 제25조제1항에 따른 상속세의 과세표준」 — §26 정의어 그대로.
 *   - 상증법 §30③: 「제1항에 따라 공제되는 세액은 상속세 산출세액에서 제28조에 따라 공제되는 증여세액 및 제29조에 따라
 *     공제되는 외국 납부세액을 차감한 금액을 한도로 한다.」 — 할증을 넣을 때 쓰는 §69① 괄호가 없다.
 *   - 2003~2019 개시분(§30③ 한도 조항 없음): §30① 정의어 + 서일46014-10996 — 같은 상한(사용자 결정 A, 전 시기).
 *
 * 공통 입력: 2026-01-01 개시 · 거주자 · 자녀 c 아파트 60억 + 손자 g(수유자·세대생략) 현금 40억 · 기한 내 신고.
 *   과세가액 9,995,000,000(장례비 최소 500만원) · 과세표준 9,495,000,000(일괄공제 5억)
 *   산출세액(§26) = 9,495,000,000 × 50% − 460,000,000 = 4,287,500,000
 *   할증(§27) = 4,287,500,000 × 4,000,000,000 × 30% ÷ 9,995,000,000 = 514,757,378 (원 미만 절사)
 *
 * 기대값은 python 정수 산술로 따로 계산했다(엔진 값 복사 아님).
 *   §29 한도 = 4,287,500,000 × 3,000,000,000 ÷ 9,495,000,000 = 1,354,660,347 (수정 전: 할증 포함 1,517,300,909)
 *
 * §69 신고세액공제는 inheritance-summary-reconcile.ts가 배부표 상속인별 round-half-up 합으로 바꾼다(PDF 책 1867 —
 *   inheritance-allocation.ts bigIntRoundDiv). 2015 개시(10%) 할증 514,757,378만 남는 경우 g 1명 기준
 *   514,757,378 × 10% = 51,475,737.8 → 반올림 51,475,738 → 결정세액 463,281,640. 요약 단일 floor(51,475,737)와 1원 차이는
 *   이 반올림 설계에서 나온 것이고 이번 수정과 무관하다(A6에서 Σ 상속인별 반올림과 같음을 단언).
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcInheritanceTaxCredits } from "@/lib/tax-engine/inheritance-gift-tax-credit";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import type { EstateItem, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const C = { id: "c", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true } as Heir;
const G = {
  id: "g",
  relation: "legatee",
  name: "손자",
  birthDate: "1995-01-01",
  isHeir: false,
  isGenerationSkipBeneficiary: true,
} as unknown as Heir;
const HEIRS = [C, G];

const SKIP_ITEMS = [
  { id: "a", category: "real_estate_apartment", name: "아파트", marketValue: 6_000_000_000, heirAllocations: [{ heirId: "c", amount: 6_000_000_000 }] },
  { id: "b", category: "cash", name: "현금", marketValue: 4_000_000_000, heirAllocations: [{ heirId: "g", amount: 4_000_000_000 }] },
] as EstateItem[];
const NOSKIP_ITEMS = [
  { id: "a", category: "real_estate_apartment", name: "아파트", marketValue: 6_000_000_000, heirAllocations: [{ heirId: "c", amount: 6_000_000_000 }] },
  { id: "b", category: "cash", name: "현금", marketValue: 4_000_000_000, heirAllocations: [{ heirId: "c", amount: 4_000_000_000 }] },
] as EstateItem[];

function run(items: EstateItem[], credit: Record<string, unknown>, deathDate = "2026-01-01") {
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: items,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs: HEIRS,
    deductionInput: { heirs: HEIRS },
    creditInput: { priorGifts: [], isFiledOnTime: true, ...credit },
  } as InheritanceTaxInput);
}

const FOREIGN_HIT = { foreignTaxPaid: 3_000_000_000, foreignInheritanceTaxBase: 3_000_000_000 };
const shortTerm = (priorTax: number, priorDeathDate = "2025-06-01") => ({
  shortTermReinheritPriorDeathDate: priorDeathDate,
  shortTermReinheritTaxPaid: priorTax,
  shortTermReinheritPriorEstateValue: 10_000_000_000,
  shortTermReinheritAssets: [{ name: "재산", priorValue: 10_000_000_000 }],
});

const COMPUTED = 4_287_500_000;
const SURCHARGE = 514_757_378;
const FOREIGN_LIMIT = 1_354_660_347;

type R = ReturnType<typeof run>;
const perHeir = (r: R) => r.heirAllocationResult!.perHeir;
const sumFinal = (r: R) =>
  Object.values(perHeir(r)).filter((h) => h.isTaxPayer !== false).reduce((s, h) => s + h.finalTax, 0);
const sumFiling = (r: R) => Object.values(perHeir(r)).reduce((s, h) => s + h.filingCredit, 0);
const allocWarnings = (r: R) => (r.warnings ?? []).filter((w: string) => /배부|Σ|합계/.test(w));

function expectReconciled(r: R) {
  expect(sumFinal(r)).toBe(r.finalTax);
  expect(allocWarnings(r)).toEqual([]);
}

describe("§29 한도 — 상속세산출세액(§26, 세대생략 할증 제외) 기준", () => {
  it("A1 세대생략 + 한도 걸림(외국세 30억·국외 과표 30억) → 공제 1,354,660,347 · 결정세액 3,344,169,120", () => {
    const r = run(SKIP_ITEMS, FOREIGN_HIT);
    expect(r.computedTax).toBe(COMPUTED);
    expect(r.generationSkipSurcharge).toBe(SURCHARGE);
    expect(r.creditDetail!.foreignTaxCredit).toBe(FOREIGN_LIMIT);
    expect(r.creditDetail!.foreignCreditDetail!.computedTax).toBe(COMPUTED);
    expect(r.creditDetail!.foreignCreditDetail!.creditLimit).toBe(FOREIGN_LIMIT);
    // (4,802,257,378 − 1,354,660,347) = 3,447,597,031 · §69 상속인별 3% 반올림 합 103,427,911
    expect(r.creditDetail!.filingCredit).toBe(sumFiling(r));
    expect(r.creditDetail!.filingCredit).toBe(103_427_911);
    expect(r.finalTax).toBe(3_344_169_120);
    expect(perHeir(r).c.finalTax).toBe(1_706_343_422);
    expect(perHeir(r).g.finalTax).toBe(1_637_825_698);
    expectReconciled(r);
  });

  it("A2 세대생략 + 한도 안 걸림(외국세 1억) → 공제·결정세액 그대로, 한도 표시만 §26 기준", () => {
    const r = run(SKIP_ITEMS, { foreignTaxPaid: 100_000_000, foreignInheritanceTaxBase: 3_000_000_000 });
    expect(r.creditDetail!.foreignTaxCredit).toBe(100_000_000);
    expect(r.creditDetail!.foreignCreditDetail!.creditLimit).toBe(FOREIGN_LIMIT);
    expect(r.finalTax).toBe(4_561_189_657);
    expectReconciled(r);
  });
});

describe("§30③ 상한 — 상속세 산출세액(§26) − 증여세액공제 − 외국납부세액공제", () => {
  it("A3 세대생략 + 상한 걸림(2026 개시, 전의 산출 100억·1년 이내 100%) → §30 4,287,500,000 · 결정세액 = 할증 − 3%", () => {
    const r = run(SKIP_ITEMS, shortTerm(10_000_000_000));
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(COMPUTED);
    expect(r.creditDetail!.shortTermReinheritDetail!.limit).toBe(COMPUTED);
    expect(r.creditDetail!.shortTermReinheritDetail!.computedTax).toBe(COMPUTED);
    // 514,757,378 × 3% = 15,442,721.34 → 15,442,721
    expect(r.creditDetail!.filingCredit).toBe(15_442_721);
    expect(r.finalTax).toBe(499_314_657);
    expect(perHeir(r).c.finalTax).toBe(0);
    expect(perHeir(r).g.finalTax).toBe(499_314_657);
    expectReconciled(r);
  });

  it("A3' 상한 안 걸림(전의 산출 5억) → 공제 5억 · 결정세액 그대로", () => {
    const r = run(SKIP_ITEMS, shortTerm(500_000_000));
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(500_000_000);
    // §69 총액 원 미만 반올림(RO2612 별건 1) — 종전 상속인별 반올림 합보다 1원 적게 공제(4,173,189,656 → 657)
    expect(r.finalTax).toBe(4_173_189_657);
    expectReconciled(r);
  });

  it("A4 §29 한도 + §30 상한 동시 → §30 = 4,287,500,000 − 1,354,660,347 = 2,932,839,653 · echo limit 같음", () => {
    const r = run(SKIP_ITEMS, { ...FOREIGN_HIT, ...shortTerm(10_000_000_000) });
    expect(r.creditDetail!.foreignTaxCredit).toBe(FOREIGN_LIMIT);
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(2_932_839_653);
    expect(r.creditDetail!.shortTermReinheritDetail!.limit).toBe(2_932_839_653);
    expect(r.finalTax).toBe(499_314_657);
    expectReconciled(r);
  });

  it("A4' 별지 제9호서식 ㉜·㉝ = 엔진 §29·§30 공제액", () => {
    const r = run(SKIP_ITEMS, { ...FOREIGN_HIT, ...shortTerm(10_000_000_000) });
    const v = buildFilingForm9Data(r, HEIRS, "2026-01-01").values!;
    expect(v["㉜"]).toBe(FOREIGN_LIMIT);
    expect(v["㉝"]).toBe(2_932_839_653);
  });

  it("A6 2015 개시(구 §30③ 차감 구간) — 같은 상한 · 결정세액 = 할증 − 상속인별 10% 반올림(51,475,738)", () => {
    const r = run(SKIP_ITEMS, shortTerm(10_000_000_000, "2014-06-01"), "2015-01-01");
    expect(r.computedTax).toBe(COMPUTED);
    expect(r.generationSkipSurcharge).toBe(SURCHARGE);
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(COMPUTED);
    expect(r.creditDetail!.shortTermReinheritDetail!.limit).toBe(COMPUTED);
    expect(r.creditDetail!.shortTermReinheritDetail!.pre2020Deduction).toBeDefined();
    // 1원 차이 원인: g 1명 기준세액 514,757,378 × 10% = 51,475,737.8 → 상속인별 round-half-up(배부표) 51,475,738
    expect(perHeir(r).g.preFilingCreditTax).toBe(SURCHARGE);
    expect(perHeir(r).g.filingCredit).toBe(51_475_738);
    expect(r.creditDetail!.filingCredit).toBe(sumFiling(r));
    expect(r.finalTax).toBe(463_281_640);
    expectReconciled(r);
  });

  it.each([
    ["2019-12-31", true],
    ["2020-01-01", false],
  ])("A6' 경계 %s 개시 — 상한 같음 · 구 §30③ 차감 표시 %s", (deathDate, pre2020) => {
    const r = run(SKIP_ITEMS, shortTerm(10_000_000_000, "2019-06-01"), deathDate);
    expect(r.computedTax).toBe(COMPUTED);
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(COMPUTED);
    expect(r.creditDetail!.shortTermReinheritDetail!.limit).toBe(COMPUTED);
    expect(Boolean(r.creditDetail!.shortTermReinheritDetail!.pre2020Deduction)).toBe(pre2020);
    expect(r.finalTax).toBe(499_314_657); // 2019·2020 모두 3%
    expectReconciled(r);
  });

  // §30③ 한도 조항은 2020.1.1. 이후 개시분에만 있다 — 2003~2019 개시분은 같은 상한이지만 조문 배지를 붙이지 않는다.
  //   A6·A6'은 §30① 보조 한도(산출세액)에서 이미 상한과 같아져 한도 step이 생기지 않으므로 §29 공제를 더해 상한을 낮춘다.
  it.each([
    ["2015-01-01", "2014-06-01", true, 463_281_640],
    ["2019-12-31", "2019-06-01", true, 499_314_657],
    ["2020-01-01", "2019-06-01", false, 499_314_657],
  ])("A7 %s 개시 §29 + §30 상한 — 상한 2,932,839,653 · 2019 이전=배지 없음(서일46014-10996)", (deathDate, priorDeath, pre2020, finalTax) => {
    const r = run(SKIP_ITEMS, { ...FOREIGN_HIT, ...shortTerm(10_000_000_000, priorDeath) }, deathDate);
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(2_932_839_653);
    expect(r.finalTax).toBe(finalTax);
    const step = r.creditDetail!.breakdown.find((s) => /한도 적용 — 산출세액\(세대생략 할증 제외\) − 증여세액공제/.test(s.label));
    expect(step).toBeDefined();
    expect(step!.amount).toBe(2_932_839_653);
    if (pre2020) {
      expect(r.creditDetail!.appliedLaws).not.toContain("상증법 §30③");
      expect(r.appliedLaws).not.toContain("상증법 §30③");
      expect(step!.lawRef).toBeUndefined();
      expect(step!.label).not.toContain("§30③");
      expect(step!.note).toContain("서일46014-10996");
    } else {
      expect(r.creditDetail!.appliedLaws).toContain("상증법 §30③");
      expect(r.appliedLaws).toContain("상증법 §30③");
      expect(step!.lawRef).toBe("상증법 §30③");
      expect(step!.label).toContain("상증법 §30③ 한도");
      expect(step!.note).not.toContain("서일46014-10996");
    }
    expectReconciled(r);
  });
});

describe("대조군 — 세대생략 없음(할증 0) 경로 불변", () => {
  it("A5 §29 한도 걸림 → 1,354,660,347 · 결정세액 2,844,854,463", () => {
    const r = run(NOSKIP_ITEMS, FOREIGN_HIT);
    expect(r.generationSkipSurcharge).toBe(0);
    expect(r.creditDetail!.foreignTaxCredit).toBe(FOREIGN_LIMIT);
    expect(r.finalTax).toBe(2_844_854_463);
    expectReconciled(r);
  });

  it("A5' §30 상한 걸림 → 4,287,500,000 · 결정세액 0", () => {
    const r = run(NOSKIP_ITEMS, shortTerm(10_000_000_000));
    expect(r.creditDetail!.shortTermReinheritCredit).toBe(COMPUTED);
    expect(r.creditDetail!.shortTermReinheritDetail!.limit).toBe(COMPUTED);
    expect(r.finalTax).toBe(0);
    expectReconciled(r);
  });
});

describe("상한 단위 — calcInheritanceTaxCredits", () => {
  const BASE = {
    computedTax: 1_000_000_000,
    generationSkipSurcharge: 300_000_000,
    taxableEstateValue: 3_000_000_000,
    taxBase: 2_500_000_000,
    deathDate: "2026-01-01",
  };
  const ST = { shortTermReinheritYears: 1, shortTermReinheritTaxPaid: 2_000_000_000 };

  it("U1 조특 특례 + §30 동시 → §30 = 1,000,000,000 − 특례 200,000,000 = 800,000,000", () => {
    const r = calcInheritanceTaxCredits({
      ...BASE,
      creditInput: {
        isFiledOnTime: true,
        priorGifts: [
          { giftDate: "2020-01-01", isHeir: true, giftAmount: 1_000_000_000, giftTaxPaid: 200_000_000, specialTreatmentType: "startup" },
        ],
        ...ST,
      },
    });
    expect(r.specialTreatmentCredit).toBe(200_000_000);
    expect(r.shortTermReinheritCredit).toBe(800_000_000);
    expect(r.shortTermReinheritDetail!.limit).toBe(800_000_000);
    // 할증 300,000,000은 §30으로 줄지 않는다 — §69 기준 = 1,300,000,000 − 200,000,000 − 800,000,000
    expect(r.filingCreditBase).toBe(300_000_000);
  });

  it("U2 §28 후단 공제가 §26 산출세액을 넘음 → §30 상한 0 · 0원이어도 사유 echo(limit 0)를 남긴다", () => {
    const r = calcInheritanceTaxCredits({
      ...BASE,
      creditInput: {
        isFiledOnTime: true,
        priorGifts: [
          { giftDate: "2020-01-01", isHeir: true, doneeId: "g", giftAmount: 1_000, giftTaxBase: 1_000, giftTaxPaid: 1_100_000_000 },
        ],
        ...ST,
      },
      heirGiftCreditBasis: new Map([["g", { distributableTax: 1_300_000_000, computedTaxShareDenominator: 1_000, surcharge: 0, taxBaseShare: 1_000 }]]),
    });
    expect(r.giftTaxCredit).toBe(1_100_000_000);
    expect(r.shortTermReinheritCredit).toBe(0);
    expect(r.shortTermReinheritDetail).toBeDefined();
    expect(r.shortTermReinheritDetail!.limit).toBe(0);
    expect(r.shortTermReinheritDetail!.creditAmount).toBe(2_000_000_000);
  });
});
