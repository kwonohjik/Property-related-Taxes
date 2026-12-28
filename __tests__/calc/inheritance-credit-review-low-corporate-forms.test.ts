/**
 * 상속세 세액공제 리뷰(2026-12) low — N-54 특례 증여세 비환급 고지 금액 · N-61 영리법인 주주 성명·지분율 합 검사.
 */
import { describe, expect, it } from "vitest";
import { buildAllocationNotices } from "@/lib/calc/heir-allocation-notices";
import { buildSummaryTable } from "@/lib/calc/heir-allocation-summary";
import { corporateShareholderInputIssue } from "@/lib/calc/corporate-shareholder-input-issue";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { collectStepErrors, labelForInheritancePath } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { heirSchema } from "@/lib/validators/property-valuation-input";
import type { Heir, InheritanceTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const DEATH = "2026-05-21";
const W: Heir = { id: "w", relation: "spouse", name: "처", birthDate: "1950-01-01" };
const A: Heir = { id: "a", relation: "child", name: "장남", birthDate: "1975-01-01" };
const B: Heir = { id: "b", relation: "child", name: "차남", birthDate: "1977-01-01" };

function input(heirs: Heir[], to: string, cash: number, gifts: PriorGift[]): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems: [{ id: "c", category: "cash", name: "현금", marketValue: cash, heirAllocations: [{ heirId: to, amount: cash }] }],
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: gifts,
    heirs,
    deductionInput: { heirs },
    creditInput: { priorGifts: gifts, isFiledOnTime: true },
  } as InheritanceTaxInput;
}

describe("N-54 — 비환급 고지 금액은 요약 기준", () => {
  const special = (type: "startup" | "family_business", tax: number): PriorGift =>
    ({ giftDate: "2020-01-01", isHeir: true, doneeId: "a", beneficiaryType: "heir", giftAmount: 1_500_000_000, giftTaxPaid: tax, specialTreatmentType: type }) as PriorGift;
  const general: PriorGift = { giftDate: "2022-01-01", isHeir: true, doneeId: "b", beneficiaryType: "heir", giftAmount: 300_000_000, giftTaxPaid: 40_000_000 } as PriorGift;

  const run = (to: string, gifts: PriorGift[]) => {
    const heirs = [W, A, B];
    const r = calcInheritanceTax(input(heirs, to, 100_000_000, gifts));
    const notices = buildAllocationNotices(buildSummaryTable(r, heirs), r.finalTax);
    return {
      r,
      keys: notices.map((n) => n.key),
      text: notices.find((n) => n.key === "special-credit-non-refundable-note")?.text,
    };
  };

  it("현금을 처가 받아도 비환급분을 표에서 먼저 떼어 표 밖 금액으로 고지한다", () => {
    const { r, text, keys } = run("w", [special("startup", 200_000_000), general]);
    expect(r.creditDetail!.specialTreatmentNonRefundable).toBe(31_500_000);
    expect(r.heirAllocationResult!.specialCreditNonRefundable).toBe(31_500_000);
    expect(text).toContain("중 31,500,000원은 공제할 상속세 산출세액이 남지 않아");
    expect(text).toContain("환급하지 아니한다");
    expect(text).toContain("합계에 들어가지 않습니다");
    expect(keys).not.toContain("unallocated-remainder-note");
  });

  it("현금을 장남이 받으면 같은 금액 · 전액이 표 밖", () => {
    const { r, text } = run("a", [special("startup", 200_000_000), general]);
    expect(r.heirAllocationResult!.specialCreditNonRefundable).toBe(31_500_000);
    expect(text).toContain("중 31,500,000원은");
    expect(text).toContain("이 금액은 ⑬~⑮ 합계에 들어가지 않습니다.");
  });

  it.each(["startup", "family_business"] as const)("배부 echo가 요약보다 적으면(%s) 요약 금액으로 고지 — 받은 사람과 무관", (type) => {
    const amounts = ["w", "a", "b"].map((to) => {
      const { r, text } = run(to, [special(type, 400_000_000)]);
      const nr = r.creditDetail!.specialTreatmentNonRefundable!;
      expect(nr).toBeGreaterThan(0);
      expect(text).toContain(`중 ${nr.toLocaleString("ko-KR")}원은 공제할 상속세 산출세액이 남지 않아`);
      return nr;
    });
    expect(new Set(amounts).size).toBe(1);
  });

  it("수증자를 고르지 않은 특례 행은 표에 없다 — 「표에 들어 있다」고 하지 않는다(다른 상속인 특례 행과 섞여도)", () => {
    const unassigned = {
      giftDate: "2020-01-01", isHeir: false, beneficiaryType: "legatee", doneeRelation: "lineal_descendant",
      giftAmount: 1_500_000_000, giftTaxPaid: 400_000_000, specialTreatmentType: "startup",
    } as PriorGift;
    const heirs = [A, B];
    for (const gifts of [[unassigned], [unassigned, special("startup", 900_000_000)]]) {
      for (const to of ["a", "b"]) {
        const r = calcInheritanceTax(input(heirs, to, 100_000_000, gifts));
        const data = buildSummaryTable(r, heirs);
        const nr = r.creditDetail!.specialTreatmentNonRefundable!;
        expect(nr).toBeGreaterThan(0);
        // 표의 특례 공제 합 − 요약 공제액이 「표에 들어 있는 비환급액」의 상한
        const inTable = Object.values(r.heirAllocationResult!.perHeir).reduce(
          (s, p) => s + (p.priorGiftSpecialCredit ?? 0) + (p.priorGiftOverflowShare ?? 0), 0,
        );
        expect(data.specialCreditNonRefundableInRows).toBeLessThanOrEqual(Math.max(0, inTable - r.creditDetail!.specialTreatmentCredit!));
        const text = buildAllocationNotices(data, r.finalTax).find((n) => n.key === "special-credit-non-refundable-note")!.text;
        expect(text).toContain(`중 ${nr.toLocaleString("ko-KR")}원은 공제할 상속세 산출세액이 남지 않아`);
        expect(text).toContain("이 금액은 ⑬~⑮ 합계에 들어가지 않습니다.");
      }
    }
  });

  it("요약 비환급액이 없는 결과(옛 이력 포함)는 고지하지 않는다", () => {
    const heirs = [W, A, B];
    const r = calcInheritanceTax(input(heirs, "w", 100_000_000, [special("startup", 200_000_000), general]));
    const old = { ...r, creditDetail: { ...r.creditDetail!, specialTreatmentNonRefundable: undefined } };
    const keys = buildAllocationNotices(buildSummaryTable(old, heirs), old.finalTax).map((n) => n.key);
    expect(keys).not.toContain("special-credit-non-refundable-note");
  });
});

describe("N-61 — 영리법인 주주 성명·지분율 합", () => {
  type Sh = NonNullable<Heir["shareholders"]>[number];
  const sh = (over: Partial<Sh> = {}): Sh => ({ id: "s1", relation: "heir_spouse", name: "주주갑", shareRatio: 0.5, ...over });
  const corp = (shareholders: Sh[] | undefined, over: Partial<Heir> = {}): Heir =>
    ({ id: "corp", relation: "corporate", name: "(주)갑", shareholders, ...over }) as Heir;

  const CASES: [string, Heir][] = [
    ["주주 없음", corp(undefined)],
    ["주주 0명", corp([])],
    ["정상", corp([sh()])],
    ["지분율 0", corp([sh({ shareRatio: 0 })])],
    ["성명 빈칸", corp([sh({ name: "" })])],
    ["성명 공백만", corp([sh({ name: " " })])],
    ["상속인 연결 · 성명 있음", corp([sh({ relation: "heir", heirRef: "a", name: "장남" })])],
    ["상속인 연결 · 저장 성명 빈칸", corp([sh({ relation: "heir", heirRef: "a", name: "" })])],
    ["연결 끊긴 상속인 · 성명 있음", corp([sh({ relation: "heir", heirRef: "zz", name: "장남" })])],
    ["합 정확히 100%", corp([sh({ shareRatio: 0.7 }), sh({ id: "s2", shareRatio: 0.3 })])],
    ["합 100% · 부동소수 오차", corp(Array.from({ length: 10 }, (_, i) => sh({ id: `s${i}`, shareRatio: 0.1 })))],
    ["합 허용 오차 안", corp([sh({ shareRatio: 0.5 }), sh({ id: "s2", shareRatio: 0.5 + 5e-10 })])],
    ["합 허용 오차 밖", corp([sh({ shareRatio: 0.5 }), sh({ id: "s2", shareRatio: 0.5 + 2e-9 })])],
    ["합 100.01%", corp([sh({ shareRatio: 0.5 }), sh({ id: "s2", shareRatio: 0.5001 })])],
    ["합 160%", corp([sh({ shareRatio: 0.8 }), sh({ id: "s2", shareRatio: 0.8 })])],
    ["비영리로 바꾼 법인 · 합 160%", corp([sh({ shareRatio: 0.8 }), sh({ id: "s2", shareRatio: 0.8 })], { isForProfit: false })],
    ["비영리로 바꾼 법인 · 정상", corp([sh()], { isForProfit: false })],
  ];

  it.each(CASES)("⑧ ↔ 1단계 ↔ ⑫ 같은 판정 — %s", (_, c) => {
    const accepted = heirSchema.safeParse(c).success;
    const heirs = [A, c];
    const fe = validateInheritanceTaxInput(input(heirs, "a", 3_000_000_000, []));
    const step = collectStepErrors(0, { ...INITIAL_FORM, deathDate: DEATH, heirs });
    expect(corporateShareholderInputIssue(heirs) === null).toBe(accepted);
    expect(fe === null, String(fe)).toBe(accepted);
    expect(step).toEqual(accepted ? [] : [fe]);
  });

  it("문구 — 법인·몇 번째 주주·고칠 칸을 한국어로", () => {
    expect(corporateShareholderInputIssue([A, corp([sh(), sh({ id: "s2", name: "" })])])).toBe(
      "「(주)갑」의 2번째 주주(상속인의 배우자) 성명을 입력하세요.",
    );
    expect(corporateShareholderInputIssue([corp([sh({ relation: "heir", heirRef: "a", name: "" })])])).toContain("삭제하고 다시 추가하세요");
    expect(corporateShareholderInputIssue([corp([sh({ shareRatio: 0.8 }), sh({ id: "s2", shareRatio: 0.8 })])])).toContain(
      "주주 지분율 합이 100%를 넘습니다",
    );
    expect(corporateShareholderInputIssue([corp([sh({ name: "" })], { isForProfit: false })])).toContain("「영리법인 여부」를 켜서");
  });

  it("서버 오류 경로의 주주 필드 이름 — 자산 「자산 명칭」은 그대로", () => {
    expect(labelForInheritancePath(["heirs", "1", "shareholders", "0", "name"])).toBe("상속인 › 2번 › 주주 명세 › 1번 › 주주 성명");
    expect(labelForInheritancePath(["heirs", "1", "shareholders", "0", "shareRatio"])).toBe("상속인 › 2번 › 주주 명세 › 1번 › 지분율");
    // 단기재상속 추가 1차 상속 — 배열 0번이 화면의 ②다(N-25)
    expect(labelForInheritancePath(["creditInput", "shortTermReinheritExtraPriors", "0", "assets", "0", "priorValue"])).toContain(
      "1차 상속 ② › 재상속분 재산 › 1번 › 가액",
    );
    expect(labelForInheritancePath(["heirs", "1", "shareholders"])).toBe("상속인 › 2번 › 주주 명세");
    expect(labelForInheritancePath(["estateItems", "0", "name"])).toBe("상속재산 › 1번 › 자산 명칭");
    expect(labelForInheritancePath(["heirs", "0", "relation"])).toBe("상속인 › 1번 › 관계");
  });
});
