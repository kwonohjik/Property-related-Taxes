/** 2028.1.1. 이후 양도의 1주택 안내 · 겸용 산식 문구는 §95② 새 표를 적는다(종전 「4% + 4%」가 남지 않는다). */
import { describe, it, expect } from "vitest";
import { oneHouseLthdGuide } from "@/app/calc/transfer-tax/steps/step4-sections/one-house-lthd-guide";
import { lthdTableRuleText } from "@/lib/tax-engine/lthd-rate";

describe("lthdTableRuleText", () => {
  it("표별 문구", () => {
    expect(lthdTableRuleText("2028", "t1")).toBe("보유연수×1%(최대 15%)·거주연수×2%(최대 30%) 중 높은 율");
    expect(lthdTableRuleText("2028", "t2")).toBe("보유연수×2%(최대 20%) + 거주연수×6%(최대 60%)");
    expect(lthdTableRuleText("2029", "t2")).toBe("거주연수×8%(최대 80%)");
  });
  it("1주택 안내 — 2027년까지는 종전 문장", () => {
    expect(oneHouseLthdGuide("2027-12-31")).toContain("보유 4%/년 + 거주 4%/년");
    expect(oneHouseLthdGuide("2028-01-01")).toContain("보유연수×2%(최대 20%) + 거주연수×6%(최대 60%)");
  });
});
