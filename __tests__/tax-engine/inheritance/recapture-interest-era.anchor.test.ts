/**
 * 추징 이자상당액의 적용 시기 — 법률 제14388호 부칙 §4(2017.1.1. 이후 개시하는 과세기간·사업연도).
 * 기준은 상속개시일이 아니라 사유 발생일이다.
 */
import { describe, it, expect } from "vitest";
import {
  FARMING_INTEREST_DECREE_CONFIRM,
  NO_RECAPTURE_INTEREST_NOTE,
  RECAPTURE_INTEREST_FISCAL_YEAR_CONFIRM,
  recaptureInterestApplies,
  recaptureInterestConfirmations,
} from "@/lib/tax-engine/data/recapture-interest-era";
import { calcFarmingPostMgmt } from "@/lib/tax-engine/deductions/farming-post-mgmt";
import { calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { buildBesshi6FromFamilyBusiness, buildBesshi6FromFarming } from "@/lib/calc/besshi-buppyo-6-data";
import type { FarmingPostMgmtInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { FamilyBusinessPostMgmtInput } from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";

const originalReturn = { taxableEstateValue: 5_000_000_000, rawTotalDeduction: 2_000_000_000, deductionTotal: 2_000_000_000, deductionLimit: 5_000_000_000, appraisalFee: 0 };

const farming = (deathDate: string, violationDate: string, filingDeadline: string): FarmingPostMgmtInput => ({
  violation: "farming_ceased",
  inheritanceStartDate: deathDate,
  violationDate,
  filingDeadline,
  interestRate: 0.031,
  originalReturn,
});

const family = (deathDate: string, violationDate: string, filingDeadline: string): FamilyBusinessPostMgmtInput => ({
  deathDate,
  filingDeadline,
  appliedDeduction: 1_000_000_000,
  annualInterestRate: 0.031,
  originalReturn,
  pre2023AssessmentStatus: "none",
  ofzExemptionActive: false,
  violations: [{ type: "business_cessation", date: violationDate, cessationSubType: "ceo_not_serving" }],
});

describe("적용 경계", () => {
  it("2016.12.31.은 없고 2017.1.1.부터 있다", () => {
    expect(recaptureInterestApplies("2016-12-31")).toBe(false);
    expect(recaptureInterestApplies("2017-01-01")).toBe(true);
  });

  it("「확인 필요」 — 2017년 사유(사업연도), 2018.2.13. 전 영농 상속(계산 시행령)", () => {
    expect(recaptureInterestConfirmations("2016-12-31", "2016-01-20")).toEqual([]);
    expect(recaptureInterestConfirmations("2017-12-31")).toEqual([RECAPTURE_INTEREST_FISCAL_YEAR_CONFIRM]);
    expect(recaptureInterestConfirmations("2018-01-01")).toEqual([]);
    expect(recaptureInterestConfirmations("2019-06-01", "2018-02-12")).toEqual([FARMING_INTEREST_DECREE_CONFIRM]);
    expect(recaptureInterestConfirmations("2019-06-01", "2018-02-13")).toEqual([]);
  });
});

describe("영농 추징", () => {
  it("2016년 사유 — 추징세액은 그대로, 이자 0 · 부표 6 일수·율 없음", () => {
    const input = farming("2016-01-20", "2016-12-01", "2016-07-31");
    const r = calcFarmingPostMgmt(1_000_000_000, input);
    expect(r.recaptureAmount).toBeGreaterThan(0);
    expect(r.interestAmount).toBe(0);
    expect(r.totalRecapture).toBe(r.recaptureAmount);
    expect(r.interestNotApplicable).toBe(true);
    expect(r.confirmationNeeded).toBeUndefined();
    expect(r.breakdown.find((s) => s.label === "이자상당액")?.note).toBe(NO_RECAPTURE_INTEREST_NOTE);
    const [form] = buildBesshi6FromFarming(r, input, 1_000_000_000);
    expect(form.noInterest).toBe(true);
    expect(form.notes).toContain(NO_RECAPTURE_INTEREST_NOTE);
  });

  it("같은 2016년 상속이라도 2017년 이후 사유면 신고기한 다음 날부터 이자를 센다", () => {
    const r = calcFarmingPostMgmt(1_000_000_000, farming("2016-01-20", "2017-03-01", "2016-07-31"));
    expect(r.interestDays).toBe(213);
    expect(r.interestAmount).toBeGreaterThan(0);
    expect(r.confirmationNeeded).toEqual([RECAPTURE_INTEREST_FISCAL_YEAR_CONFIRM, FARMING_INTEREST_DECREE_CONFIRM]);
  });
});

describe("가업 추징", () => {
  it("2016년 사유 — 이자 0, 안내와 부표 6", () => {
    const r = calcFamilyBusinessPostMgmt(family("2016-01-20", "2016-12-01", "2016-07-31"));
    const [d] = r.perViolationDetail;
    expect(d.recapture).toBeGreaterThan(0);
    expect(d.interest).toBe(0);
    expect(r.totalInterest).toBe(0);
    expect(d.interestNotApplicable).toBe(true);
    expect(d.note).toContain(NO_RECAPTURE_INTEREST_NOTE);
    const [form] = buildBesshi6FromFamilyBusiness(r, { deathDate: "2016-01-20", appliedDeduction: 1_000_000_000, annualInterestRate: 0.031 });
    expect(form.noInterest).toBe(true);
    expect(form.payable).toBe(d.recapture);
  });

  it("2017년 사유는 이자 + 사업연도 「확인 필요」, 영농 시행령 문구는 붙지 않는다", () => {
    const r = calcFamilyBusinessPostMgmt(family("2016-01-20", "2017-03-01", "2016-07-31"));
    expect(r.totalInterest).toBeGreaterThan(0);
    expect(r.confirmationNeeded).toContain(RECAPTURE_INTEREST_FISCAL_YEAR_CONFIRM);
    expect(r.confirmationNeeded).not.toContain(FARMING_INTEREST_DECREE_CONFIRM);
  });

  it("이자 없는 결과의 「확인 필요」는 이자를 계산했다고 말하지 않는다", () => {
    const input: FamilyBusinessPostMgmtInput = {
      ...family("2014-01-20", "2015-03-01", "2014-07-31"),
      totalBusinessAssetValue: 1_000_000_000,
      violations: [
        { type: "asset_disposal", date: "2015-03-01", disposedAssetValue: 200_000_000 },
        { type: "asset_disposal", date: "2016-03-01", disposedAssetValue: 300_000_000 },
      ],
    };
    const r = calcFamilyBusinessPostMgmt(input);
    expect(r.totalRecapture).toBeGreaterThan(0);
    expect(r.confirmationNeeded?.join(" ")).toContain("할증·세액공제의 변동은 반영하지 않았습니다");
    expect(r.confirmationNeeded?.join(" ")).not.toContain("계산했습니다. 당초 신고에");
    expect(r.confirmationNeeded?.join(" ")).not.toContain("40%에 도달한 처분일까지로");
  });
});
