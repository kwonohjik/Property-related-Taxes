/**
 * 영리법인 유증 — 주주 지분상당액(부표 5 ⑪ · 별지9호 ㊱)의 상속개시일 구분.
 *
 * 법령(KoreanLaw MCP 2026-12-25 실독):
 *   - 구 상증법 §3① 단서(2013.8.29. 시행본): 영리법인의 상속세를 면제할 뿐 주주 납부의무 없음.
 *   - 구 §3① 단서(2014.1.1. 시행본, 법률 제12168호 부칙 §2): 주주 중 「상속인과 그 직계비속」이 지분상당액 납부.
 *   - §3의2②(법률 제21219호 부칙 §2 — 2026.1.1. 이후 상속개시분): 상속인의 배우자 · 직계비속의 배우자 추가.
 *   - 계산식(구 상증령 §2의2② → 상증령 §3②): (⑤ 면제세액 − ④ 재산가액 × 10%) × 지분율.
 *
 * 손계산(시료): 토지 2,000,000,000 전부 유증 − 장례비 최소 5,000,000 = 과세표준 1,995,000,000(유증액이 과세가액보다 커 §24 한도 0 → 공제 0)
 *   산출 1,995,000,000 × 40% − 160,000,000 = 638,000,000 = ⑤ · ⑥ 200,000,000 · ⑤ − ⑥ = 438,000,000
 *   ⑪ 갑 30% 131,400,000 · 갑의 배우자 25% 109,500,000 · 직계비속 10% 43,800,000 · 직계비속의 배우자 4% 17,520,000
 *   4종 합 302,220,000 · 상속인과 직계비속 합 175,200,000
 * 엔진을 직접 불러 4종 주주를 모두 넣는다 — 화면·⑫를 거치지 않은 입력에서도 엔진이 납부의무자만 고르는지 본다.
 */
import { describe, it, expect } from "vitest";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import {
  corporateExemptionArticleLabel,
  corporateExemptionLawRef,
  corporateShareholderEra,
} from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { inheritanceForm9TotalPayable } from "@/lib/calc/filing-form-9-data";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
import { EXEMPTION, INH } from "@/lib/tax-engine/legal-codes";
import type {
  Heir,
  InheritanceTaxInput,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const ALL: ShareholderInfo[] = [
  { id: "gap", relation: "heir", heirRef: "gap", name: "갑", shareRatio: 0.3 },
  { id: "sp", relation: "heir_spouse", name: "갑배우자", shareRatio: 0.25 },
  { id: "ld", relation: "lineal_descendant_of_heir", name: "손자", shareRatio: 0.1 },
  { id: "ls", relation: "spouse_of_lineal_descendant", name: "손부", shareRatio: 0.04 },
];

function run(
  deathDate: string,
  over: Partial<InheritanceTaxInput> = {},
  shareholders: ShareholderInfo[] = ALL,
) {
  const heirs: Heir[] = [
    { id: "gap", relation: "child", name: "갑", birthDate: "1968-05-05", isHeir: true },
    { id: "corp", relation: "corporate", name: "(주)대한", isHeir: false, isForProfit: true, shareholders },
  ];
  return calcInheritanceTax({
    decedentType: "resident",
    deathDate,
    estateItems: [
      {
        id: "e1",
        category: "real_estate_land",
        name: "토지",
        marketValue: 2_000_000_000,
        heirAllocations: [{ heirId: "corp", amount: 2_000_000_000 }],
      },
    ],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate, legateeAmountNonHeir: 2_000_000_000 },
    creditInput: { isFiledOnTime: true },
    ...over,
  });
}
type Result = ReturnType<typeof run>;
const payments = (r: Result) =>
  Object.fromEntries(
    r.corporateExemption!.perCorporateBreakdown![0].shareholderPayments.map((p) => [p.shareholderId, p.paymentAmount]),
  );
const gapNotice = (r: Result) => (r.warnings ?? []).filter((w) => w.startsWith("면제분 납부세액 중 "));

describe("⑪ — 상속개시일에 납부의무가 있는 관계만", () => {
  it.each(["2026-01-01", "2026-06-01"])("%s: 4종 모두 → ㊱ 302,220,000", (d) => {
    const r = run(d);
    expect(payments(r)).toEqual({ gap: 131_400_000, sp: 109_500_000, ld: 43_800_000, ls: 17_520_000 });
    expect(bequestCorporateExemptedPayable(r)).toBe(302_220_000);
  });
  it.each(["2014-01-01", "2015-12-31", "2016-01-01", "2025-12-31"])(
    "%s: 상속인과 그 직계비속만 → ㊱ 175,200,000",
    (d) => {
      const r = run(d);
      expect(payments(r)).toEqual({ gap: 131_400_000, ld: 43_800_000 });
      expect(bequestCorporateExemptedPayable(r)).toBe(175_200_000);
    },
  );
  it.each(["1999-03-10", "2013-12-31"])("%s: 면제만 있고 주주 납부의무 없음 → ㊱ 0", (d) => {
    const r = run(d);
    expect(payments(r)).toEqual({});
    expect(bequestCorporateExemptedPayable(r)).toBe(0);
  });
  it.each(["1999-03-10", "2013-12-31", "2014-01-01", "2016-01-01", "2025-12-31", "2026-01-01"])(
    "%s: 면제 ⑤ 638,000,000 · 결정세액 0은 시기와 무관",
    (d) => {
      const r = run(d);
      expect(r.corporateExemption!.perCorporateBreakdown![0].exemptionAmount).toBe(638_000_000);
      expect(r.finalTax).toBe(0);
    },
  );
});

describe("신고불성실가산세 — ㊱을 따라 준다 (무신고 20%)", () => {
  const none = { filingPenalty: { filingStatus: "none" as const } };
  // 302,220,000 × 20% = 60,444,000 · 175,200,000 × 20% = 35,040,000
  it.each([
    ["2026-06-01", 60_444_000, 362_664_000],
    ["2022-03-10", 35_040_000, 210_240_000],
    ["2013-12-31", 0, 0],
  ])("%s: 가산세 %i · ㊶ %i", (d, penalty, total) => {
    const r = run(d, none);
    expect(r.underreportPenalty).toBe(penalty);
    expect(inheritanceForm9TotalPayable(r)).toBe(total);
    expect((r.warnings ?? []).some((w) => w.startsWith("신고불성실가산세"))).toBe(penalty > 0);
  });
});

describe("법률과 시행령 적용일이 어긋나는 기간의 확인 필요 고지", () => {
  it.each(["2014-01-01", "2014-02-20"])("%s: 상속인·직계비속 몫 전부 175,200,000원", (d) => {
    const [w, ...rest] = gapNotice(run(d));
    expect(rest).toEqual([]);
    expect(w).toContain("면제분 납부세액 중 175,200,000원은 확인 필요입니다");
    expect(w).toContain(`${EXEMPTION.CORPORATE_SHAREHOLDER_ADDENDA_2014}에 따라 2014.1.1.부터`);
    expect(w).toContain(`${EXEMPTION.CORPORATE_SHARE_FORMULA_LEGACY}의 개정규정은 2014.2.21. 이후`);
  });
  // 배우자 2종만: 109,500,000 + 17,520,000 = 127,020,000
  it.each(["2026-01-01", "2026-02-26"])("%s: 배우자 2종 몫 127,020,000원만", (d) => {
    const [w, ...rest] = gapNotice(run(d));
    expect(rest).toEqual([]);
    expect(w).toContain("면제분 납부세액 중 127,020,000원은 확인 필요입니다");
    expect(w).toContain(`${EXEMPTION.CORPORATE_SHAREHOLDER_ADDENDA_2026}에 따라 2026.1.1.부터`);
    expect(w).toContain(`${EXEMPTION.CORPORATE_SHARE_FORMULA}의 개정규정은 2026.2.27. 이후`);
  });
  it.each(["2013-12-31", "2014-02-21", "2025-12-31", "2026-02-27"])("%s: 고지 없음", (d) => {
    expect(gapNotice(run(d))).toEqual([]);
  });
  it("2026-01-15에 배우자 주주가 없으면 고지도 없다", () => {
    const r = run("2026-01-15", {}, [ALL[0], ALL[2]]);
    expect(bequestCorporateExemptedPayable(r)).toBe(175_200_000);
    expect(gapNotice(r)).toEqual([]);
  });
});

describe("시기 표 — 경계일과 근거 표기", () => {
  const FOUR = ["heir", "heir_spouse", "lineal_descendant_of_heir", "spouse_of_lineal_descendant"];
  const TWO = ["heir", "lineal_descendant_of_heir"];
  it.each([
    ["2013-12-31", []],
    ["2014-01-01", TWO],
    ["2025-12-31", TWO],
    ["2026-01-01", FOUR],
    [undefined, FOUR],
    ["", FOUR],
  ])("%s 납부의무자", (d, payers) => {
    expect([...corporateShareholderEra(d).payers].sort()).toEqual([...payers].sort());
  });
  it("짧은 표기: 2015-12-31 「구 §3① 단서」 · 2016-01-01 「§3의2②」", () => {
    expect(corporateExemptionArticleLabel("2015-12-31")).toBe("구 §3① 단서");
    expect(corporateExemptionArticleLabel("2016-01-01")).toBe("§3의2②");
    expect(corporateExemptionArticleLabel()).toBe("§3의2②");
  });
  it("시행령 조문: 2016-02-04까지 구 상증령 §2의2 · 2016-02-05부터 상증령 §3 · 2013-12-31 이전은 없음", () => {
    const decrees = (d: string) => [corporateShareholderEra(d).ratioDecree, corporateShareholderEra(d).formulaDecree];
    expect(decrees("2016-02-04")).toEqual(["구 상증령 §2의2①", "구 상증령 §2의2②"]);
    expect(decrees("2016-02-05")).toEqual(["상증령 §3①", "상증령 §3②"]);
    expect(decrees("2013-12-31")).toEqual([undefined, undefined]);
  });
  it("계산 단계 근거·적용 법령: 2016.1.1. 이후는 종전대로 상증법 §3의2, 그 전만 구 §3① 단서", () => {
    const lawRefs = (r: Result) => [
      ...new Set(r.corporateExemption!.breakdown.filter((s) => s.label.startsWith("영리법인")).map((s) => s.lawRef)),
    ];
    const after = run("2016-01-01");
    expect(corporateExemptionLawRef("2016-01-01")).toBe(INH.TAXPAYER);
    expect(lawRefs(after)).toEqual([INH.TAXPAYER]);
    expect(after.appliedLaws).toContain(INH.TAXPAYER);
    expect(after.appliedLaws).not.toContain(EXEMPTION.CORPORATE_BEQUEST_LEGACY);
    const before = run("2015-12-31");
    expect(lawRefs(before)).toEqual([EXEMPTION.CORPORATE_BEQUEST_LEGACY]);
    expect(before.appliedLaws).toContain(EXEMPTION.CORPORATE_BEQUEST_LEGACY);
    expect(before.appliedLaws).not.toContain(INH.TAXPAYER);
  });
});
