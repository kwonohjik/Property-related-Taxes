/**
 * 신탁수익권 §61 — ⑧ 만기일·기대여명 필수 + 시기 게이트 anchor.
 * KoreanLaw 본문(2026-12-06):
 *  - 상증칙 §19의2 2016.12.27. 시행본: ① 수익률 미확정 원본×10/100, ② §62 이자율 35/1000 — §61 계산식 이자율 규정 없음.
 *    2017.3.10. 시행본 ① §61 이자율 30/1000 신설. 부칙 <제605호> 제2조: 시행 이후 상속개시·증여분부터.
 *  - 상증령 §61① 단서(일시금)는 2019.2.12. 개정 — 부칙 <제29533호> 제10조: 시행 이후 상속개시·증여분을 평가하는 경우부터.
 */
import { describe, it, expect } from "vitest";
import { evaluateTrustBenefit } from "@/lib/tax-engine/property-valuation";
import { injectTrustBenefitRemainingYears } from "@/lib/calc/estate-item-valuation";
import { trustScheduleIssue } from "@/lib/calc/estate-item-trust-validate";
import { trustDateIssue } from "@/lib/calc/estate-item-trust-validate";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

function trust(over: Partial<EstateItem>): EstateItem {
  return {
    id: "t1",
    category: "trust_benefit",
    name: "신탁수익권",
    trustAssets: [{ kind: "simple", value: 800_000_000 }],
    trustBeneficiaryType: "diff_income",
    ...over,
  } as EstateItem;
}

describe("⑧·⑫ 수익 일정 필수 — 같은 술어", () => {
  it("S-1 유기·만기일 없음 → trustIncomeMaturityDate", () => {
    expect(trustScheduleIssue(trust({ trustFirstIncomeDate: "2026-01-03" }))?.field).toBe("trustIncomeMaturityDate");
  });
  it("S-2 종신·성별/나이 없음 → trustBeneficiaryAge", () => {
    expect(trustScheduleIssue(trust({ trustAnnuityType: "lifetime" }))?.field).toBe("trustBeneficiaryAge");
  });
  it("S-3 잔존연수 직접입력이 있으면 묻지 않는다", () => {
    expect(trustScheduleIssue(trust({ trustRemainingYearsOverride: 3 }))).toBeUndefined();
  });
  it("S-4 ⑫ 자산 스키마도 같은 path로 막는다", () => {
    const r = estateItemSchema.safeParse(trust({ trustFirstIncomeDate: "2026-01-03" }));
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path.join("."))).toContain("trustIncomeMaturityDate");
  });
});

describe("평가기준일 2017.3.10. 전 — 수익권 할인 이자율 규정 없음 → 차단", () => {
  const item = trust({ trustFirstIncomeDate: "2017-12-31", trustIncomeMaturityDate: "2019-12-31" });
  it("E-1 2017.3.9. 수익권 → 차단", () => {
    expect(trustDateIssue(item, "2017-03-09")?.message).toMatch(/2017\.3\.10\./);
  });
  it("E-2 2017.3.10. → 통과", () => {
    expect(trustDateIssue({ ...item, trustFirstIncomeDate: "2017-03-10" } as EstateItem, "2017-03-10")).toBeUndefined();
  });
  it("E-3 원본권도 수익권 현가를 빼므로 차단", () => {
    expect(trustDateIssue({ ...item, trustBeneficiaryType: "diff_principal" } as EstateItem, "2016-06-01")).toBeDefined();
  });
  it("E-4 동일수익자(§61①1호 신탁재산 가액)는 막지 않는다", () => {
    expect(trustDateIssue(trust({ trustBeneficiaryType: "same" }), "2016-06-01")).toBeUndefined();
  });
});

describe("§61① 단서(일시금) — 2019.2.12. 이후 상속개시·증여분부터", () => {
  const same = trust({ trustBeneficiaryType: "same", trustSurrenderValue: 900_000_000 });
  it("U-1 평가기준일 2019.2.11. → 일시금 미적용, 신탁재산 가액 800,000,000 + 안내", () => {
    const r = evaluateTrustBenefit(injectTrustBenefitRemainingYears(same, "2019-02-11"));
    expect(r.valuatedAmount).toBe(800_000_000);
    expect(r.warnings.join()).toMatch(/2019\.2\.12\./);
  });
  it("U-2 평가기준일 2019.2.12. → 일시금 900,000,000", () => {
    const r = evaluateTrustBenefit(injectTrustBenefitRemainingYears(same, "2019-02-12"));
    expect(r.valuatedAmount).toBe(900_000_000);
  });
  it("U-3 평가기준일 미주입(엔진 직접 호출) → 현행대로 단서 적용", () => {
    expect(evaluateTrustBenefit(same).valuatedAmount).toBe(900_000_000);
  });
});
