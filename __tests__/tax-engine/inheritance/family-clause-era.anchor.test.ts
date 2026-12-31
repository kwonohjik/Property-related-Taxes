/**
 * 가업 사후관리 신고·양도세 상당액 공제 조항 — 상속개시일 시행본 번호.
 * 본문 확인: 상증법 MST 177183(2016)·199741(2018)·213011(2020)·224835(2021) §18.
 */
import { describe, it, expect } from "vitest";
import {
  familyBusinessReportArticle,
  inheritanceDeductionArticles,
} from "@/lib/tax-engine/data/inheritance-deduction-article";

describe("가업 조항 번호", () => {
  it.each([
    ["2017-12-31", "2018-01-01", "구 상증법 §18⑧", "구 상증법 §18⑧"],
    ["2017-12-31", "2017-12-31", undefined, "구 상증법 §18⑧"],
    ["2018-01-01", "2019-05-01", "구 상증법 §18⑧", "구 상증법 §18⑩"],
    ["2019-12-31", "2021-05-01", "구 상증법 §18⑧", "구 상증법 §18⑩"],
    ["2020-01-01", "2021-05-01", "구 상증법 §18⑩", "구 상증법 §18⑪"],
    ["2022-12-31", "2024-05-01", "구 상증법 §18⑩", "구 상증법 §18⑪"],
    ["2023-01-01", "2024-05-01", "상증법 §18의2⑨", "상증법 §18의2⑩"],
  ])("상속 %s · 사유 %s", (death, violation, report, credit) => {
    expect(familyBusinessReportArticle(death, violation)).toBe(report);
    expect(inheritanceDeductionArticles(death).familyCgtCredit).toBe(credit);
  });

  it("상속개시일이 비면 현행", () => {
    expect(familyBusinessReportArticle(undefined, undefined)).toBe("상증법 §18의2⑨");
    expect(inheritanceDeductionArticles("").familyCgtCredit).toBe("상증법 §18의2⑩");
  });
});
