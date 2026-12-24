/**
 * anchor: 장애인이 증여받은 재산의 과세가액 불산입 한도 — 2027.1.1. 이후 증여분부터 10억원 (상증법 §52의2③ · 법률 제22150호 부칙 제7조)
 *
 * 부칙 제7조: 「이 법 시행 이후 증여받거나 타익신탁을 설정하는 경우부터 적용한다. 이 경우 이 법 시행 전에 증여받은 재산가액과 설정된 타익신탁 원본의 가액을
 * 합산하여 그 한도를 계산한다.」 — 한도에서 빼는 것은 불산입액이 아니라 증여받은 재산가액이다.
 *
 * 현금 12억 · 타인 증여(증여재산공제 없음) · 합산할 과거 증여 없음:
 *   2026-12-31: 12억 − 5억 = 7억 × 30% − 6,000만 = 150,000,000
 *   2027-01-01: 12억 − 10억 = 2억 × 20% − 1,000만 = 30,000,000
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ExemptionChecklist } from "@/components/calc/exemption/ExemptionChecklist";
import { evaluateExemptions } from "@/lib/tax-engine/exemption-evaluator";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const E = 100_000_000;
const trust = (claimedAmount: number, priorDisabledTrustUsed = 0) => [{ ruleId: "gift_disabled_trust", claimedAmount, priorDisabledTrustUsed }];
const gift = (giftDate: string, exemptions: unknown[], extra: Partial<GiftTaxInput> = {}) =>
  calcGiftTax({
    giftDate, donorRelation: "none", donor: "other", giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 12 * E }],
    priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
    deductionInput: { donorRelation: "none" }, creditInput: { isFiledOnTime: false }, exemptions, ...extra,
  } as unknown as GiftTaxInput);
const exemptAt = (giftDate: string, claimed: number, prior: number) => evaluateExemptions(trust(claimed, prior), 100 * E, "gift", giftDate).itemResults[0];

describe("한도 — 증여일로 가른다", () => {
  it("2026-12-31 증여는 5억, 2027-01-01 증여는 10억", () => {
    const [a, b] = [gift("2026-12-31", trust(12 * E)), gift("2027-01-01", trust(12 * E))];
    expect([a.exemptAmount, a.computedTax]).toEqual([5 * E, 150_000_000]);
    expect([b.exemptAmount, b.computedTax]).toEqual([10 * E, 30_000_000]);
    expect(a.warnings).toContain("장애인 신탁 한도(5억) 초과 700,000,000원은 일반 증여세 과세");
    expect(b.warnings).toContain("장애인 신탁 한도(10억) 초과 200,000,000원은 일반 증여세 과세");
  });

  it.each([
    // [그동안 증여받은 재산가액, 2027년 인정액] — 신규 6억
    [0, 6 * E],
    [3 * E, 6 * E],
    [5 * E, 5 * E],
    [7 * E, 3 * E], // 시행 전 7억(2억은 과세됐다)도 7억을 합산한다
    [10 * E, 0],
    [12 * E, 0],
  ])("시행 전 증여받은 재산가액 %i을 합산한다", (prior, expected) => {
    expect(exemptAt("2027-06-01", 6 * E, prior).exemptAmount).toBe(expected);
    expect(exemptAt("2026-06-01", 6 * E, prior).exemptAmount).toBe(Math.max(0, 5 * E - prior));
  });

  it("증여일을 넘기지 않으면 종전 한도다", () => {
    expect(evaluateExemptions(trust(6 * E), 100 * E, "gift").itemResults[0].exemptAmount).toBe(5 * E);
  });

  it("과세특례와 함께 계산하는 경로도 같다", () => {
    const r = (d: string) =>
      gift(d, trust(8 * E), {
        donorRelation: "lineal_descendant", donor: "father", deductionInput: { donorRelation: "lineal_descendant" },
        giftItems: [
          { id: "cash", category: "cash", name: "현금", marketValue: 12 * E, isSpecialTreatmentAsset: false },
          { id: "fund", category: "cash", name: "창업자금", marketValue: 5 * E, isSpecialTreatmentAsset: true },
        ],
        creditInput: { isFiledOnTime: false, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 },
      } as unknown as Partial<GiftTaxInput>).exemptAmount;
    expect([r("2026-12-31"), r("2027-01-01")]).toEqual([5 * E, 8 * E]);
  });
});

describe("입력 화면", () => {
  const show = (giftDate?: string) => render(<ExemptionChecklist category="gift" giftDate={giftDate} value={trust(0)} onChange={() => {}} />);
  it.each([["2026-12-31", "(최대 500,000,000)"], ["2027-01-01", "(최대 1,000,000,000)"], [undefined, "(최대 500,000,000)"]])("증여일 %s — %s", (d, label) => {
    show(d);
    expect(screen.getByText(label)).toBeTruthy();
  });
  it("그동안 증여받은 재산가액 전체를 묻는다", () => {
    show("2027-01-01");
    expect(screen.getByText(/그동안 증여받아 신탁한 재산가액 합계/)).toBeTruthy();
    expect(screen.getByText(/한도를 넘어 과세된 금액.*타익신탁.*원본도 넣습니다/)).toBeTruthy();
  });
});
