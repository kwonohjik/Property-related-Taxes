/**
 * 가업상속공제 사후관리 — 리뷰 N-103·105·106·108~111·142·144·145 anchor.
 *
 * 법령: 상증법 §18의2⑤⑧ · 상증령 §15⑧⑨⑩⑯⑲⑳㉕ · 법률 제19195호 부칙 §7 · 제16846호 부칙 §4 ·
 *       대통령령 제34267호 부칙 §2 (korean-law MCP 본문 확인 2026-12-28)
 */
import { describe, expect, it } from "vitest";

import { calcFamilyBusinessPostMgmt } from "@/lib/tax-engine/credits/family-business-postmgmt-orchestrator";
import { familyBusinessPostMgmtInputError } from "@/lib/tax-engine/credits/family-business-postmgmt-input";
import {
  isEmploymentDropViolation,
  isSalaryDropViolation,
} from "@/lib/tax-engine/credits/family-business-employment";
import type {
  FamilyBusinessPostMgmtInput,
  FamilyBusinessPostMgmtResult,
  ViolationEvent,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const 억 = 100_000_000;

/** F0 — 공제 100억 · 당초 과세표준 50억(최고구간) · 사망 2024-03-10 · 가업용자산 100억 */
function f0(violations: ViolationEvent[], over: Partial<FamilyBusinessPostMgmtInput> = {}): FamilyBusinessPostMgmtInput {
  return {
    appliedDeduction: 100 * 억,
    originalReturn: { taxableEstateValue: 50 * 억, rawTotalDeduction: 0, deductionLimit: 50 * 억, appraisalFee: 0 },
    deathDate: "2024-03-10",
    filingDeadline: "2024-09-30",
    ofzExemptionActive: false,
    totalBusinessAssetValue: 100 * 억,
    violations,
    annualInterestRate: 0.031,
    ...over,
  };
}
const calc = (v: ViolationEvent[], over?: Partial<FamilyBusinessPostMgmtInput>) => calcFamilyBusinessPostMgmt(f0(v, over));
const pairs = (r: FamilyBusinessPostMgmtResult) => r.perViolationDetail.map((d) => [d.recapture, d.interest]);
const sale = (date: string, value: number): ViolationEvent => ({ date, type: "asset_disposal", disposedAssetValue: value });
const ceased = (date: string, sub: ViolationEvent["cessationSubType"] = "business_pause"): ViolationEvent => ({
  date,
  type: "business_cessation",
  cessationSubType: sub,
});
const fraud = (actDate: string, date: string): ViolationEvent => ({ date, type: "fraud_conviction", actDate });
/** 입력 오류 함수와 엔진 throw가 같은 문구를 낸다 */
function expectBlocked(input: FamilyBusinessPostMgmtInput, message: string) {
  expect(familyBusinessPostMgmtInputError(input)).toContain(message);
  expect(() => calcFamilyBusinessPostMgmt(input)).toThrow(message);
}

describe("N-103 — 재차 처분: 분모 고정 · 분자는 이번 처분분", () => {
  it("103-1 40억 두 번", () => {
    const r = calc([sale("2025-06-01", 40 * 억), sale("2026-06-01", 40 * 억)]);
    expect(pairs(r)).toEqual([[2_000_000_000, 41_446_575], [2_000_000_000, 103_446_575]]);
  });

  it("103-2 종전 부과 40억 + 이번 10억 → 증분만", () => {
    const r = calc([sale("2026-06-01", 10 * 억)], { priorAssessedDisposalValue: 40 * 억 });
    expect(pairs(r)).toEqual([[500_000_000, 25_861_643]]);
    expect(r.totalAddback).toBe(1_000_000_000);
    expect(r.priorAssessedAddback).toBe(4_000_000_000);
    expect(r.recalculation?.estateValueAfter).toBe(100 * 억);
  });
});

describe("N-105 — 누계 40% 문턱", () => {
  it("105-1 30억 → 추징 없음", () => {
    const r = calc([sale("2026-06-01", 30 * 억)]);
    expect(pairs(r)).toEqual([[0, 0]]);
    expect(r.perViolationDetail[0].exemptionReason).toBe("below_disposal_threshold");
    expect(r.disposalSummary).toEqual({ total: 100 * 억, priorAssessed: 0, counted: 30 * 억, thresholdReached: false });
    expect(r.recalculation).toBeUndefined();
  });

  it("105-2 경계 3,999,999,999 / 4,000,000,000", () => {
    expect(calc([sale("2026-06-01", 3_999_999_999)]).totalRecapture).toBe(0);
    expect(pairs(calc([sale("2026-06-01", 4_000_000_000)]))).toEqual([[2_000_000_000, 103_446_575]]);
  });

  it("105-3 20억 + 20억 → 도달 처분에 합산", () => {
    const r = calc([sale("2025-06-01", 20 * 억), sale("2026-06-01", 20 * 억)]);
    expect(pairs(r)).toEqual([[0, 0], [2_000_000_000, 103_446_575]]);
    expect(r.perViolationDetail[0].exemptionReason).toBe("merged_into_threshold_disposal");
    expect(r.confirmationNeeded?.join(" ")).toContain("40%에 도달한 처분일");
  });

  it("105-4 40억 뒤 10억 → 크기와 관계없이 증분", () => {
    const r = calc([sale("2025-06-01", 40 * 억), sale("2026-06-01", 10 * 억)]);
    expect(pairs(r)).toEqual([[2_000_000_000, 41_446_575], [500_000_000, 25_861_643]]);
  });

  it("105-5 정당사유(수용·대체취득) 30억은 누계에서 빠진다", () => {
    const r = calc([sale("2025-06-01", 30 * 억), sale("2026-06-01", 30 * 억)], {
      justifiableReasons: [{ violationRef: 0, reasonCode: "expropriation", provisoMet: true }],
    });
    expect(r.totalRecapture).toBe(0);
  });
});

describe("N-106 — 날짜순 처리, 정당사유·반환은 입력 순서", () => {
  it("휴·폐업(2025) 뒤 처분(2028) — 두 입력 순서", () => {
    const a = calc([ceased("2025-06-01"), sale("2028-06-01", 60 * 억)]);
    expect(pairs(a)).toEqual([[5_000_000_000, 103_616_438], [0, 0]]);
    const b = calc([sale("2028-06-01", 60 * 억), ceased("2025-06-01")]);
    expect(pairs(b)).toEqual([[0, 0], [5_000_000_000, 103_616_438]]);
    expect(b.perViolationDetail.map((d) => d.event.type)).toEqual(["asset_disposal", "business_cessation"]);
  });

  it("처분(2025) 뒤 휴·폐업(2028) — 두 입력 순서", () => {
    const a = calc([sale("2025-06-01", 60 * 억), ceased("2028-06-01")]);
    expect(pairs(a)).toEqual([[3_000_000_000, 62_169_863], [2_000_000_000, 227_616_438]]);
    const b = calc([ceased("2028-06-01"), sale("2025-06-01", 60 * 억)]);
    expect(pairs(b)).toEqual([[2_000_000_000, 227_616_438], [3_000_000_000, 62_169_863]]);
  });
});

describe("N-108 — 2023.1.1. 전 상속(법률 제19195호 부칙 §7)", () => {
  const old = { deathDate: "2021-03-10", filingDeadline: "2021-09-30" } as const;

  it("부과 이력 없음 — 40% 이상 / 미만 + 확인 필요", () => {
    const a = calc([sale("2022-05-01", 50 * 억)], { ...old, pre2023AssessmentStatus: "none" });
    expect(pairs(a)).toEqual([[2_500_000_000, 45_226_027]]);
    expect(a.confirmationNeeded?.join(" ")).toContain("법률 제19195호 부칙 제7조②");
    const b = calc([sale("2022-05-01", 30 * 억)], { ...old, pre2023AssessmentStatus: "none" });
    expect(b.totalRecapture).toBe(0);
    expect(b.confirmationNeeded?.length).toBeGreaterThan(0);
  });

  it("처분 사유로만 부과 — 증분 + 확인 필요", () => {
    const r = calc([sale("2024-05-01", 10 * 억)], {
      ...old,
      pre2023AssessmentStatus: "asset_disposal_only",
      priorAssessedDisposalValue: 30 * 억,
    });
    expect(pairs(r)).toEqual([[500_000_000, 40_087_671]]);
    expect(r.confirmationNeeded?.join(" ")).toContain("종전 부과 뒤의 추가 처분");
  });

  it("그 밖의 사유 · 미선택 · 처분 사유인데 가액 없음 → 차단", () => {
    expectBlocked(f0([sale("2022-05-01", 50 * 억)], { ...old, pre2023AssessmentStatus: "other" }), "법률 제19195호 부칙 제7조②의 대상이 아니어서");
    expectBlocked(f0([sale("2022-05-01", 50 * 억)], old), "2023.1.1. 전 부과 이력을 선택하세요.");
    expectBlocked(f0([sale("2024-05-01", 10 * 억)], { ...old, pre2023AssessmentStatus: "asset_disposal_only" }), "종전에 부과받은 처분 자산의 가액을 입력하세요.");
  });

  it("2016 상속 · 지분감소 2022 → 5년 경과 + 확인 필요", () => {
    const r = calc([{ date: "2022-04-01", type: "share_decrease" }], {
      deathDate: "2016-03-01",
      filingDeadline: "2016-09-30",
      pre2023AssessmentStatus: "none",
    });
    expect(r.perViolationDetail[0].exemptionReason).toBe("outside_five_year_period");
    expect(r.confirmationNeeded?.length).toBeGreaterThan(0);
  });

  it("고용 미달 — 2023 전 상속은 차단(부칙 §7③), 이후 상속은 계산 · ③ 판정만이면 확인 필요", () => {
    expectBlocked(f0([{ date: "2024-05-01", type: "employment_drop" }], { ...old, pre2023AssessmentStatus: "none" }), "부칙 제7조③");
    expect(calc([{ date: "2024-05-01", type: "employment_drop" }]).totalRecapture).toBe(5_000_000_000);
    const r = calc([ceased("2024-05-01")], {
      ...old,
      pre2023AssessmentStatus: "none",
      employmentTracking: {
        fiveYearData: [{ monthEnd: "avg", regularEmployees: 10 }],
        priorTwoYearData: [{ monthEnd: "avg", regularEmployees: 10 }],
        fiveYearTotalSalary: 1,
        priorTwoYearTotalSalary: 1,
      },
    });
    expect(r.confirmationNeeded?.join(" ")).toContain("부칙 제7조③");
  });
});

describe("N-109 — 처분 가액 입력 오류(0원 처리 금지)", () => {
  it("전체 가액 없음 · 처분 가액 0 · 합계 초과", () => {
    expectBlocked(f0([sale("2026-06-01", 30 * 억)], { totalBusinessAssetValue: undefined }), "상속개시일 현재 가업용자산 가액을 입력하세요.");
    expectBlocked(f0([sale("2026-06-01", 0)]), "처분한 자산의 상속개시일 현재 가액을 입력하세요.");
    expectBlocked(f0([sale("2026-06-01", 70 * 억), sale("2026-07-01", 40 * 억)]), "넘을 수 없습니다.");
    expectBlocked(f0([sale("2026-06-01", 70 * 억)], { priorAssessedDisposalValue: 40 * 억 }), "넘을 수 없습니다.");
  });

  it("당초 공제적용한도액 0원이면 가액을 요구하지 않는다", () => {
    const r = calc([sale("2026-06-01", 0)], {
      totalBusinessAssetValue: undefined,
      originalReturn: { taxableEstateValue: 50 * 억, rawTotalDeduction: 0, deductionLimit: 0, appraisalFee: 0 },
    });
    expect(r.noDeductionBenefit).toBe(true);
    expect(r.totalRecapture).toBe(0);
  });
});

describe("N-110 — 기회발전특구는 2024.2.29. 이후 상속부터", () => {
  const rep = [ceased("2026-06-01", "ceo_not_serving")];

  it("2024-02-28 상속 → 미적용 / 2024-02-29 → 면제", () => {
    const before = calc(rep, { ofzExemptionActive: true, deathDate: "2024-02-28", filingDeadline: "2024-08-31" });
    expect(pairs(before)).toEqual([[5_000_000_000, 271_356_164]]);
    expect(calc(rep, { ofzExemptionActive: true, deathDate: "2024-02-29" }).totalRecapture).toBe(0);
  });

  it("업종 변경은 별표 업종 확인이 있어야 면제", () => {
    const change: ViolationEvent = ceased("2026-06-01", "industry_change");
    expect(pairs(calc([change], { ofzExemptionActive: true }))).toEqual([[5_000_000_000, 258_616_438]]);
    expect(calc([{ ...change, ofzListedIndustryConfirmed: true }], { ofzExemptionActive: true }).totalRecapture).toBe(0);
  });
});

describe("N-111 — 정당한 사유의 단서", () => {
  it("3호바 균등 감자", () => {
    const v: ViolationEvent[] = [{ date: "2026-06-01", type: "share_decrease" }];
    const off = calc(v, { justifiableReasons: [{ violationRef: 0, reasonCode: "uniform_capital_decrease" }] });
    expect(pairs(off)).toEqual([[5_000_000_000, 258_616_438]]);
    expect(off.perViolationDetail[0].note).toBe("정당한 사유의 단서 요건 미확인 — 추징");
    const on = calc(v, { justifiableReasons: [{ violationRef: 0, reasonCode: "uniform_capital_decrease", provisoMet: true }] });
    expect(on.totalRecapture).toBe(0);
  });

  it("1호가 수용 — 대체 취득 확인", () => {
    const v = [sale("2026-06-01", 50 * 억)];
    expect(pairs(calc(v, { justifiableReasons: [{ violationRef: 0, reasonCode: "expropriation" }] }))).toEqual([
      [2_500_000_000, 129_308_219],
    ]);
    expect(calc(v, { justifiableReasons: [{ violationRef: 0, reasonCode: "expropriation", provisoMet: true }] }).totalRecapture).toBe(0);
  });
});

describe("N-142 — 조세포탈·회계부정 형 확정 (§18의2⑧2호)", () => {
  it("공제액 전액 + 이자(신고기한 다음날~확정일)", () => {
    expect(pairs(calc([fraud("2024-05-01", "2026-06-01")]))).toEqual([[5_000_000_000, 258_616_438]]);
  });

  it("5년 지난 형 확정도 추징 · 특구·정당사유와 무관", () => {
    const r = calc([fraud("2024-05-01", "2031-06-01")], {
      ofzExemptionActive: true,
      justifiableReasons: [{ violationRef: 0, reasonCode: "heir_death", provisoMet: true }],
    });
    expect(r.totalRecapture).toBe(5_000_000_000);
  });

  it("앞 처분 산입분을 뺀 나머지만", () => {
    const r = calc([sale("2025-06-01", 50 * 억), fraud("2024-05-01", "2027-06-01")]);
    expect(pairs(r)).toEqual([[2_500_000_000, 51_808_219], [2_500_000_000, 206_808_219]]);
    expect(r.perViolationDetail[1].note).toContain("앞 사건의 산입액을 뺀 나머지");
  });

  it("2020~2022 상속 · 2020 이후 행위 → 현행 §18의2⑧로 계산 (법률 제19195호 부칙 §7②)", () => {
    const r = calc([fraud("2020-06-01", "2024-06-01")], {
      deathDate: "2021-03-10",
      filingDeadline: "2021-09-30",
      pre2023AssessmentStatus: "none",
    });
    expect(pairs(r)).toEqual([[5_000_000_000, 414_041_095]]);
    expect(r.confirmationNeeded?.join(" ")).not.toContain("§18⑨");
    expect(r.perViolationDetail[0].note).toBeUndefined();
  });

  it("2020~2022 상속 · 5년 초과 7년 안의 행위 → 0 + 행에 부칙 근거 (종전 7년을 묻지 않는다)", () => {
    const r = calc([fraud("2027-03-11", "2028-06-01")], {
      deathDate: "2021-03-10",
      filingDeadline: "2021-09-30",
      pre2023AssessmentStatus: "none",
    });
    expect(r.perViolationDetail[0].exemptionReason).toBe("fraud_act_outside_window");
    expect(r.totalRecapture).toBe(0);
    expect(r.confirmationNeeded?.join(" ") ?? "").not.toContain("§18⑨");
    expect(r.perViolationDetail[0].note).toContain("부칙 제7조②");
  });

  it("부칙 근거는 5년과 7년의 결과가 갈리는 행에만 — 경계", () => {
    const pre2023 = (actDate: string) =>
      calc([fraud(actDate, "2029-06-01")], {
        deathDate: "2021-03-10",
        filingDeadline: "2021-09-30",
        pre2023AssessmentStatus: "none",
      }).perViolationDetail[0].note;
    expect(pre2023("2026-03-10")).toBeUndefined(); // 5년 당일 — 추징
    expect(pre2023("2026-03-11")).toContain("부칙 제7조②");
    expect(pre2023("2028-03-10")).toContain("부칙 제7조②"); // 7년 당일
    expect(pre2023("2028-03-11")).toBeUndefined(); // 종전 7년으로도 밖
    // 2023.1.1. 이후 상속에는 종전 규정 이야기가 없다
    expect(calc([fraud("2029-03-11", "2030-06-01")]).perViolationDetail[0].note).toBeUndefined();
  });

  it("행위 기간 경계 — 상속개시일+5년 당일 포함, 다음날 제외", () => {
    expect(calc([fraud("2029-03-10", "2030-06-01")]).totalRecapture).toBe(5_000_000_000);
    const out = calc([fraud("2029-03-11", "2030-06-01")]);
    expect(out.totalRecapture).toBe(0);
    expect(out.perViolationDetail[0].exemptionReason).toBe("fraud_act_outside_window");
  });

  it("2020 이후 상속 · 2020 전 행위 → 0원(적용 대상 아님) — 법률 제16846호 부칙 §4 · 사전-2025-법규재산-0440", () => {
    const after = calc([fraud("2019-12-31", "2026-06-01")]);
    expect(after.totalRecapture).toBe(0);
    expect(after.perViolationDetail[0].exemptionReason).toBe("fraud_act_before_2020");
    const old = calc([fraud("2019-12-31", "2024-06-01")], {
      deathDate: "2021-03-10",
      filingDeadline: "2021-09-30",
      pre2023AssessmentStatus: "none",
    });
    expect(old.totalRecapture).toBe(0);
    expect(old.perViolationDetail[0].exemptionReason).toBe("fraud_act_before_2020");
    expect(calc([fraud("2020-01-01", "2026-06-01"), ]).totalRecapture).toBeGreaterThan(0);
  });

  it("달력에 없는 날짜(입력 중 …-00)는 throw 없이 차단", () => {
    for (const over of [{ deathDate: "2024-00-15" }, { deathDate: "2024-03-00" }, { filingDeadline: "2024-09-00" }]) {
      expectBlocked(f0([fraud("2024-05-01", "2026-06-01")], over), "달력에 없는 날짜");
    }
    expectBlocked(f0([ceased("2026-06-00")]), "달력에 없는 날짜");
    expectBlocked(f0([fraud("2024-05-00", "2026-06-01")]), "달력에 없는 날짜");
  });

  it("당초 한도액 0원이면 시기 차단 사건도 0원 + 안내", () => {
    const base = f0([fraud("2019-06-01", "2024-06-01")], { deathDate: "2019-05-01", filingDeadline: "2019-11-30" });
    const zero = { ...base, originalReturn: { ...base.originalReturn, deductionLimit: 0 } };
    expect(familyBusinessPostMgmtInputError(zero)).toBeUndefined();
    const r = calcFamilyBusinessPostMgmt(zero);
    expect(r.totalRecapture).toBe(0);
    expect(r.noDeductionBenefit).toBe(true);
  });

  it("당초 한도액 0원이면 처분 비율 판정·누계 표시 없이 0원 + 안내", () => {
    const base = f0([{ date: "2026-06-01", type: "asset_disposal" }], { totalBusinessAssetValue: 1_000_000_000 });
    const r = calcFamilyBusinessPostMgmt({ ...base, originalReturn: { ...base.originalReturn, deductionLimit: 0 } });
    expect(r.totalRecapture).toBe(0);
    expect(r.noDeductionBenefit).toBe(true);
    expect(r.disposalSummary).toBeUndefined();
    expect(r.perViolationDetail[0].exemptionReason).toBeUndefined();
  });

  it("2016~2019 상속 · 행위일 미입력 → 차단", () => {
    expectBlocked(
      f0([fraud("2020-06-01", "2024-06-01")], { deathDate: "2019-05-01", filingDeadline: "2019-11-30", pre2023AssessmentStatus: "none" }),
      "2020.1.1. 전 상속의 조세포탈·회계부정 추징",
    );
    expectBlocked(f0([{ date: "2026-06-01", type: "fraud_conviction" }]), "조세포탈·회계부정 행위일을 입력하세요.");
  });
});

describe("N-144 — 날짜 앞뒤", () => {
  it("위반일·신고기한·형 확정일", () => {
    expectBlocked(f0([ceased("2024-03-09")]), "위반일은 상속개시일보다 앞설 수 없습니다.");
    expect(familyBusinessPostMgmtInputError(f0([ceased("2024-03-10")]))).toBeUndefined();
    expectBlocked(f0([ceased("2026-06-01")], { filingDeadline: "2024-03-09" }), "신고기한은 상속개시일보다 앞설 수 없습니다.");
    expectBlocked(f0([fraud("2025-05-02", "2025-05-01")]), "형 확정일은 행위일보다 앞설 수 없습니다.");
  });
});

describe("N-145 — 90% 경계(부동소수점)", () => {
  it("정확히 90%는 미달이 아니다", () => {
    expect(isEmploymentDropViolation(9.27, 10.3)).toBe(false);
    expect(isEmploymentDropViolation(9.26, 10.3)).toBe(true);
    expect(isEmploymentDropViolation(9, 10)).toBe(false);
    expect(isSalaryDropViolation(9_270_000, 10_300_000)).toBe(false);
    expect(isSalaryDropViolation(9_269_999, 10_300_000)).toBe(true);
  });
});
