/**
 * Anchor — 상속공제 「확인 필요」 1번 묶음
 *
 * 1) §20①2호 2016년 상속의 연수: 2월 29일생은 평년 3월 1일에 19세가 된다(민법 §160③).
 * 2) 「신고기한」 요건(§23① 재난 · §54 준용 · 상증령 §15③2호 임원 취임)은 국세기본법 §5①로
 *    토·일·공휴일이면 다음날까지다.
 * 3) 상증령 §15① 업종 요건은 2017.2.7. 상속분부터 별표 업종(그 전 시행본에는 별표가 없다).
 *
 * KoreanLaw MCP 원문: 상증령 MST 171442(2015.6.4) · 180919(2016.2.5) · 191562(2017.2.7) §15.
 */
import { describe, expect, it } from "vitest";

import { casualtyLossIssues } from "@/lib/calc/casualty-loss-input-issues";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";
import { calcCasualtyLossDeduction } from "@/lib/tax-engine/deductions/casualty-loss-deduction";
import {
  calcInheritanceFilingDeadline,
  resolveFamilyBusinessRequirements,
} from "@/lib/tax-engine/deductions/family-business-autoderive";
import { familyBusinessIndustryText } from "@/lib/tax-engine/deductions/family-business-industry-era";
import {
  giftDisasterLossDeadlineIso,
  isGiftDisasterDateInRange,
} from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import { calcMinorDeduction } from "@/lib/tax-engine/deductions/personal-deduction-calc";
import type { FamilyBusinessInheritanceInput, Heir, InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

const child = (birthDate: string): Heir => ({ id: "c", relation: "child", name: "자녀", birthDate });
const minor = (birthDate: string, deathDate: string) => calcMinorDeduction([child(birthDate)], deathDate).totalDeduction;

describe("§20①2호 — 2016년 상속의 2월 29일생", () => {
  it("2016-03-01 상속: 19세가 되는 2023-03-01까지 정확히 7년", () => {
    expect(minor("2004-02-29", "2016-03-01")).toBe(70_000_000);
  });
  it("2016-02-29 상속: 7년 2일 → 끝수 버려 7년", () => {
    expect(minor("2004-02-29", "2016-02-29")).toBe(70_000_000);
  });
  it("2016-03-02 상속: 7년에 하루 모자라 6년", () => {
    expect(minor("2004-02-29", "2016-03-02")).toBe(60_000_000);
  });
  it("평년생은 그대로 — 생일 당일 8년, 다음 날 7년, 1년 미만은 1년", () => {
    expect(minor("2005-05-10", "2016-05-10")).toBe(80_000_000);
    expect(minor("2005-05-10", "2016-05-11")).toBe(70_000_000);
    expect(minor("1997-05-10", "2016-05-09")).toBe(10_000_000);
  });
});

const LOSS = {
  items: [{ estateItemId: "m", lossValue: 500_000_000 }],
  disasterType: "fire" as const,
  disasterDate: "2026-03-03",
};

describe("§23 — 신고기한 말일이 토요일이면 다음 영업일까지의 재난", () => {
  // 2025-08-15 개시 → 2026-02-28(토) → 3.1.(일·삼일절) → 3.2.(대체공휴일) → 3.3.(화)
  it("2026-03-03 재난은 공제, 03-04는 0", () => {
    expect(calcCasualtyLossDeduction({ ...LOSS }, "2025-08-15").deduction).toBe(500_000_000);
    expect(calcCasualtyLossDeduction({ ...LOSS, disasterDate: "2026-03-04" }, "2025-08-15").deduction).toBe(0);
  });
  it("⑧⑫ 검사도 같은 기한", () => {
    const ctx = {
      decedentType: "resident",
      deathDate: "2025-08-15",
      estateItems: [{ id: "m", category: "real_estate_building", name: "건물", marketValue: 800_000_000 }],
    } as unknown as InheritanceTaxInput;
    expect(casualtyLossIssues({ ...LOSS }, ctx)).toEqual([]);
    expect(casualtyLossIssues({ ...LOSS, disasterDate: "2026-03-04" }, ctx).map((i) => i.message)).toEqual([
      "§23 요건: 신고기한(2026-03-03) 이내 발생한 재난이어야 합니다.",
    ]);
  });
});

describe("§54 — 증여 신고기한도 같은 연장", () => {
  it("2025-05-10 증여: 2025-08-31(일) → 09-01", () => {
    expect(giftDisasterLossDeadlineIso("2025-05-10")).toBe("2025-09-01");
    expect(isGiftDisasterDateInRange("2025-05-10", "2025-09-01")).toBe(true);
    expect(isGiftDisasterDateInRange("2025-05-10", "2025-09-02")).toBe(false);
  });
  it("평일 말일은 그대로", () => {
    expect(giftDisasterLossDeadlineIso("2025-03-10")).toBe("2025-06-30");
  });
  it("잘못된 날짜는 빈 값", () => {
    expect(giftDisasterLossDeadlineIso("")).toBe("");
  });
});

const FB = (over: Partial<FamilyBusinessInheritanceInput>) =>
  ({ businessType: "individual", operatingYears: 30, enterpriseSize: "sme", ...over }) as FamilyBusinessInheritanceInput;

describe("상증령 §15③2호 — 임원 취임 기한", () => {
  // 2026-04-20 개시 → 2026-10-31(토) → 11-02(월)
  const resolve = (over: Partial<FamilyBusinessInheritanceInput>) =>
    resolveFamilyBusinessRequirements(FB(over), "1980-01-01", "2026-04-20");

  it("11-02 취임은 충족, 11-03은 미충족", () => {
    expect(resolve({ heirOfficerAppointDate: "2026-11-02" }).resolvedInput.heirOfficerByFilingDeadline).toBe(true);
    expect(resolve({ heirOfficerAppointDate: "2026-11-03" }).resolvedInput.heirOfficerByFilingDeadline).toBe(false);
    expect(resolve({}).filingDeadline).toBe("2026-11-02");
  });
  it("대표이사 2년은 연장된 신고기한부터", () => {
    expect(resolve({ heirCEOAppointDate: "2028-11-02" }).resolvedInput.heirCEOWithinTwoYears).toBe(true);
    expect(resolve({ heirCEOAppointDate: "2028-11-03" }).resolvedInput.heirCEOWithinTwoYears).toBe(false);
  });
  it("사후관리 이자 기산에 쓰는 기한도 연장 후다", () => {
    expect(calcInheritanceFilingDeadline("2026-04-20")).toBe("2026-11-02");
    expect(calcInheritanceFilingDeadline("2026-04-20", 9)).toBe("2027-02-01");
  });
});

describe("상증령 §15① — 업종 요건의 시기별 문구", () => {
  it.each(["2017-02-07", "2024-05-01", undefined])("%s — 별표 업종", (d) => {
    expect(familyBusinessIndustryText(d).title).toBe("별표 업종 해당 (상증령 §15①1·②1)");
    expect(familyBusinessReasonLabel("industry_not_eligible", { deathDate: d })).toBe(
      "별표 업종 외 사업 (상증령 §15①1호·②1호)",
    );
  });
  it("2016-01-01 ~ 02-04 — 영농상속 적용 사업만 제외", () => {
    for (const d of ["2016-01-01", "2016-02-04"]) {
      const t = familyBusinessIndustryText(d);
      expect(t.title).toBe("당시 중소기업 업종 해당 (상증령 §15①)");
      expect(t.description).toContain("영농상속공제를 적용받는 사업");
      expect(t.description).not.toContain("축산업");
    }
  });
  it("2016-02-05 ~ 2017-02-06 — 작물재배·축산·어업 제외", () => {
    for (const d of ["2016-02-05", "2017-02-06"]) {
      expect(familyBusinessIndustryText(d).description).toContain("작물재배업·축산업·어업이 주된 사업이면 제외");
    }
  });
  it("판정 시점은 직전 과세연도 말, 사유 라벨도 당시 문구", () => {
    expect(familyBusinessIndustryText("2016-06-01").description).toContain("직전 과세연도 말 현재");
    expect(familyBusinessReasonLabel("industry_not_eligible", { deathDate: "2016-06-01" })).toBe(
      "당시 업종 요건 외 사업 (상증령 §15①)",
    );
  });
  it("2017.2.7. 전 문구 어디에도 「별표」가 없다", () => {
    const t = familyBusinessIndustryText("2016-06-01");
    for (const s of [t.title, t.description ?? "", t.reasonLabel, t.stepText, t.besshiNote]) {
      expect(s).not.toContain("별표");
      expect(s).not.toContain("②1");
    }
  });
});
