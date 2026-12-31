/**
 * Anchor — C그룹 별지 서식 dual-truth (M-11·M-12·M-13)
 *
 * pdf_table_row_one_to_one_mapping: 서식 각 칸 = 엔진 단일진실. 자기산식이 성립해야 한다.
 *
 * - M-11 별지10호: 조특법 §71 영농자녀 농지 감면세액이 finalTax에서만 차감(㊿)되고 어느 행에도
 *     없어 ㊶(세액공제 합계) 산식과 ㊿가 어긋남 → ㊺·㊶에 farmlandReduction 합산.
 * - M-12/M-13 별지6호의2: ⑩ 공제대상액이 §23의2 시기별 공제율(2016~ 80%·2009~ 40%) 미반영이라
 *     rate<1 상속에서 ⑫=min(⑩,⑪) 자체모순 → ⑩ = rawDeduction(base×rate)로 정합.
 */
import { describe, it, expect } from "vitest";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildBesshi6_2Data } from "@/lib/calc/cohabit-besshi-data";
import type {
  GiftTaxInput,
  InheritanceTaxInput,
  InheritanceTaxResult,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";

// ─────────────────────────────────────────────────────────────
// M-11 별지10호 §71 농지 감면세액 행 반영
// ─────────────────────────────────────────────────────────────
const farmlandB: GiftTaxInput = {
  giftDate: "2021-04-19",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: [
    { id: "B", category: "real_estate_land", name: "농지B", marketValue: 813_066_000, isFarmlandGiftReduction: true },
  ],
  priorGiftsWithin10Years: [
    { giftDate: "2015-01-19", giftAmount: 50_000_000, donor: "father", giftTaxPaid: 0, giftTaxBase: 0, computedTax: 0, isHeir: false },
    { giftDate: "2019-05-03", giftAmount: 153_754_000, donor: "father", giftTaxPaid: 0, giftTaxBase: 153_754_000, computedTax: 20_750_800, isHeir: false, farmlandReductionApplied: true, farmlandReductionAmount: 20_750_800 },
  ],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
} as GiftTaxInput;

describe("M-11 별지10호 §71 농지 감면세액 행 정합", () => {
  const r = calcGiftTax(farmlandB);
  const rows = r.besshi10Rows ?? [];
  const amt = (n: string) => rows.find((x) => x.number === n)?.amount ?? 0;

  it("[M11] ㊺ 그 밖의 공제·감면 = specialTreatment + §71 감면(79,249,200), ㊶ = totalTaxCredit + 감면", () => {
    const farmland = r.farmlandReductionDetail?.reductionAmount ?? 0;
    expect(farmland).toBe(79_249_200);
    expect(amt("㊺")).toBe((r.creditDetail.specialTreatmentCredit ?? 0) + farmland); // 79,249,200
    expect(amt("㊶")).toBe(r.totalTaxCredit + farmland); // 103,901,380
  });

  it("[M11] ㊿ 자진납부세액 = finalTax = ㊳ − ㊶ (농지감면 반영 후 자기정합)", () => {
    expect(amt("㊿")).toBe(r.finalTax); // 126,144,620
    expect(amt("㊳") - amt("㊶")).toBe(r.finalTax);
  });
});

// ─────────────────────────────────────────────────────────────
// M-12/M-13 별지6호의2 ⑩ 시기별 공제율 반영
// ─────────────────────────────────────────────────────────────
function makeResult(rate: number, cap: number, base: number): InheritanceTaxResult {
  const rawDeduction = Math.floor(base * rate);
  const cappedDeduction = Math.min(rawDeduction, cap);
  return {
    deductionDetail: {
      cohabitDeductionDetail: {
        housingValue: base,
        securedDebt: 0,
        base,
        rate,
        rawDeduction,
        cap,
        cappedDeduction,
      },
    },
  } as unknown as InheritanceTaxResult;
}

const cohabitHeir: Heir = { id: "c1", relation: "child", name: "동거자녀", isCohabitant: true };

describe("M-12/M-13 별지6호의2 ⑩ 공제대상액 시기별율 반영", () => {
  it("[M12/13-PRE2020] 2016~2019 상속(80%·5억): 평가 4억 → ⑩ = 320,000,000(=base×0.8), ⑫ = min(⑩,⑪)", () => {
    const result = makeResult(0.8, 500_000_000, 400_000_000);
    const data = buildBesshi6_2Data(result, [cohabitHeir], "피상속인", undefined, "2018-05-01")!;
    // ⑩ 공제대상액 = rawDeduction(base×0.8) = 320,000,000 (종전 base×지분=400,000,000)
    expect(data.deductionBase).toBe(320_000_000);
    // ⑫ 공제액 = cappedDeduction, 그리고 ⑫ = min(⑩, ⑪) 자기정합
    expect(data.deductionAmount).toBe(320_000_000);
    expect(Math.min(data.deductionBase!, data.cap!)).toBe(data.deductionAmount);
  });

  it("[M12/13-2020] 2020+ 상속(100%·6억): 평가 4억 → ⑩ = 400,000,000 (rate 1.0, 기존 동작 불변)", () => {
    const result = makeResult(1.0, 600_000_000, 400_000_000);
    const data = buildBesshi6_2Data(result, [cohabitHeir], "피상속인", undefined, "2024-05-01")!;
    expect(data.deductionBase).toBe(400_000_000);
    expect(data.deductionAmount).toBe(400_000_000);
    expect(Math.min(data.deductionBase!, data.cap!)).toBe(data.deductionAmount);
  });
});

// ─────────────────────────────────────────────────────────────
// 별지6호의2 ⑤⑥⑧⑨⑩ — 엔진 상속인별 판정(heirJudgments)·동거주택 분배액에서 (실제 엔진 결과)
//   위 M-12/M-13 두 건은 heirJudgments 없는 옛 저장 결과 경로로 남긴다.
// ─────────────────────────────────────────────────────────────
describe("별지6호의2 상속인별 지분 — 공제요건을 충족하는 상속인의 지분 상당액", () => {
  const A: Heir = { id: "sa", relation: "child", name: "아들A", birthDate: "1980-01-01", isCohabitant: true, cohabitStartDate: "2010-01-01" };
  const B: Heir = { id: "sb", relation: "child", name: "아들B", birthDate: "1980-01-01", isCohabitant: true, cohabitStartDate: "2018-01-01" };
  const heirs = [B, A];
  const result = calcInheritanceTax({
    decedentType: "resident",
    deathDate: "2024-03-01",
    estateItems: [
      {
        id: "h",
        category: "real_estate_apartment",
        name: "동거주택",
        marketValue: 500_000_000,
        isCohabitantHouse: true,
        heirAllocations: [
          { heirId: "sa", amount: 250_000_000 },
          { heirId: "sb", amount: 250_000_000 },
        ],
      },
    ],
    heirs,
    preGiftsWithin10Years: [],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    debtItems: [],
    deductionInput: { heirs, cohabitHouseStdPrice: 500_000_000 },
    creditInput: { priorGifts: [], isFiledOnTime: true },
  } as InheritanceTaxInput);
  const data = buildBesshi6_2Data(result, heirs, "피상속인", undefined, "2024-03-01")!;

  it("⑤⑥⑧ 상속인별 행 = 분배 행 순서, 10년 미달 아들B 요건충족 지분 0", () => {
    expect(data.heirRows.map((r) => [r.name, r.cohabitShare, r.meetsCohabitYears, r.qualifiedShare])).toEqual([
      ["아들A", 0.5, true, 0.5],
      ["아들B", 0.5, false, 0],
    ]);
  });
  it("⑨ = 0.5 · ② = 5억 · ⑩ = 2.5억 · ⑫ = min(⑩, ⑪)", () => {
    expect(data.totalQualifiedShare).toBe(0.5);
    expect(data.evaluatedValue).toBe(500_000_000);
    expect(data.deductionBase).toBe(250_000_000);
    expect(data.deductionAmount).toBe(Math.min(data.deductionBase!, data.cap));
  });
  it("① 요건 충족 상속인 1명의 동거기간 · 신청인 = 첫 번째 요건 충족 상속인", () => {
    expect(data.cohabitPeriod).toBe("14년 2개월"); // 작성방법 1 예시 「10년 5개월」
    expect(data.applicantName).toBe("아들A");
  });
});

// ─────────────────────────────────────────────────────────────
// 별지6호의2 ⑥⑧ — 요건 미충족 상속인 표시 (2026-12-18 독립 검토)
//   BV-1 관계 비대상(배우자)은 동거기간과 무관하게 ⑥ 「아니오」
//   BV-2 직접 입력 모드 10년 미달(공제 0) — 미충족 상속인의 ⑧ 요건충족 지분은 0(종전 1로 찍힘)
// ─────────────────────────────────────────────────────────────
describe("별지6호의2 ⑥⑧ — 요건 미충족 상속인", () => {
  const base = (heirs: Heir[], estateItems: InheritanceTaxInput["estateItems"], di: object) =>
    calcInheritanceTax({
      decedentType: "resident",
      deathDate: "2024-03-01",
      estateItems,
      heirs,
      preGiftsWithin10Years: [],
      funeralExpense: 0,
      funeralIncludesBongan: false,
      debts: 0,
      debtItems: [],
      deductionInput: { heirs, ...di },
      creditInput: { priorGifts: [], isFiledOnTime: true },
    } as InheritanceTaxInput);

  it("BV-1 배우자(동거 선언 3년) 4억 + 장남(24년) 4억 → 배우자 ⑥ 아니오 · ⑧ 0", () => {
    const sp: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1955-01-01", isCohabitant: true, cohabitStartDate: "2021-01-01" };
    const s1: Heir = { id: "s1", relation: "child", name: "장남", birthDate: "1980-01-01", isCohabitant: true, cohabitStartDate: "2000-01-01" };
    const heirs = [sp, s1];
    const r = base(
      heirs,
      [
        {
          id: "h",
          category: "real_estate_apartment",
          name: "동거주택",
          marketValue: 800_000_000,
          isCohabitantHouse: true,
          heirAllocations: [
            { heirId: "sp", amount: 400_000_000 },
            { heirId: "s1", amount: 400_000_000 },
          ],
        },
      ],
      { cohabitHouseStdPrice: 800_000_000 },
    );
    const data = buildBesshi6_2Data(r, heirs, "피상속인", undefined, "2024-03-01")!;
    expect(data.heirRows.map((x) => [x.name, x.meetsCohabitYears, x.qualifiedShare])).toEqual([
      ["배우자", false, 0],
      ["장남", true, 0.5],
    ]);
  });

  // 종전에는 공제 0인 신고서를 만들어 ⑧ 0 · ⑩ 공란을 고정했다. 공제를 받으려는 신고인이 내는 서식이라 만들지 않는다(N-121)
  it("BV-2 직접 입력 3억 · 아들(6년) 단독 선언 → 공제 0이라 신고서를 만들지 않는다", () => {
    const s1: Heir = { id: "s1", relation: "child", name: "아들", birthDate: "1980-01-01", isCohabitant: true, cohabitStartDate: "2018-01-01" };
    const sp: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1955-01-01" };
    const heirs = [sp, s1];
    const r = base(
      heirs,
      [{ id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
      { cohabitDirectAmount: 300_000_000 },
    );
    expect(r.deductionDetail?.cohabitDeductionDetail?.exclusionReason).toBe("under_ten_years");
    expect(buildBesshi6_2Data(r, heirs, "피상속인", undefined, "2024-03-01")).toBeNull();
  });

  it("BV-3 직접 입력 3억 · 관계 비대상 수유자만 동거 선언(세대생략 해제 뒤 남은 선언) → 공제 3억 · 그 수유자 행 없음", () => {
    const lg: Heir = { id: "lg", relation: "legatee", name: "수유자", isCohabitant: true };
    const sp: Heir = { id: "sp", relation: "spouse", name: "배우자", birthDate: "1955-01-01" };
    const heirs = [sp, lg];
    const r = base(
      heirs,
      [{ id: "c", category: "cash", name: "현금", marketValue: 1_000_000_000 }],
      { cohabitDirectAmount: 300_000_000 },
    );
    expect(r.deductionDetail?.cohabitationDeduction).toBe(300_000_000);
    const data = buildBesshi6_2Data(r, heirs, "피상속인", undefined, "2024-03-01")!;
    expect(data.heirRows.some((x) => x.name === "수유자")).toBe(false);
    expect(data.deductionAmount).toBe(300_000_000);
    // 직접 입력은 평가액을 모른다 — ②와 ⑩에 공제액을 옮겨 적지 않는다(N-54)
    expect([data.evaluatedValue, data.deductionBase]).toEqual([undefined, undefined]);
  });
});
