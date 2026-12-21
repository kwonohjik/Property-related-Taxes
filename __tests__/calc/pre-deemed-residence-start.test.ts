// 의제취득일(1985.1.1.) 전 취득 주택 — 실제 입주일 입력 허용 + 1985.1.1. 전 거주는 잘라 센다 (계획서 pre-deemed-residence-start.plan.md 안 B)
//
// 발단: 교재 「강남구 양코아파트 A동」(1983.6.15. 취득·입주) — 입주일 1983-06-15가 「취득 전 임차 거주」로 막혔다.
// 근거: 소득세법 부칙(법률 제4803호) 제8조 → 법 §95④·영 §154⑤(보유기간은 취득일부터) → 영 §154① 괄호·§159의4(보유기간 중 거주기간).
import { describe, it, expect } from "vitest";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import {
  clampResidenceToHousingPeriod,
  preDeemedResidenceStart,
  residenceIntervalMonths,
} from "@/lib/stores/calc-wizard-asset-residence";
import { withTestAddress } from "@/__tests__/fixtures/transfer-test-address";

const TRANSFER = "2026-02-19";

/** 1983-06-15 매수 → 화면이 취득일 칸을 1985-01-01로 바꾸고 실제 취득일을 보존한 상태 */
function preDeemedForm(periods: { moveInDate: string; moveOutDate: string }[]) {
  const form = withTestAddress(createDefaultTransferFormData());
  form.transferDate = TRANSFER;
  form.contractTotalPrice = "2800000000";
  form.isOneHousehold = true;
  form.householdHousingCount = "1";
  const a = form.assets[0];
  a.assetKind = "housing";
  a.acquisitionCause = "purchase";
  a.acquisitionDate = "1985-01-01";
  a.preDeemedOriginalAcquisitionDate = "1983-06-15";
  a.useEstimatedAcquisition = true;
  a.standardPriceAtAcq = "57000000";
  a.standardPriceAtTransfer = "1334000000";
  a.actualSalePrice = "2800000000";
  a.residenceInputMode = "interval";
  a.residencePeriods = periods;
  return form;
}

const residenceMessages = (form: ReturnType<typeof preDeemedForm>) =>
  collectStepIssues(1, form).map((i) => i.message).filter((m) => m.includes("거주 구간") || m.includes("거주기간:"));

describe("preDeemedResidenceStart — 의제취득일 자산 판별", () => {
  it("칸 1985-01-01 + 실제 취득일 1983 → 1985-01-01", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "1983-06-15" })).toBe("1985-01-01");
  });
  it("실제로 1985-01-01에 매수(보존 날짜 없음) → 해당 없음", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "" })).toBeUndefined();
  });
  it("취득일을 다시 바꿔 칸이 1985-01-01이 아니면 보존 날짜가 남아 있어도 해당 없음", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "2015-07-21", preDeemedOriginalAcquisitionDate: "1983-06-15" })).toBeUndefined();
  });
});

describe("clampResidenceToHousingPeriod — 1985.1.1. 전 거주는 잘라 센다", () => {
  const base = { residenceInputMode: "interval" as const, residencePeriodMonthsAsset: "", acquisitionDate: "1985-01-01", preDeemedOriginalAcquisitionDate: "1983-06-15" };

  it("1983-06-15~2026-02-19 → 1985-01-01부터 493개월 · 뺀 19개월", () => {
    const r = clampResidenceToHousingPeriod({ ...base, residencePeriods: [{ moveInDate: "1983-06-15", moveOutDate: TRANSFER }] }, TRANSFER, "", undefined);
    expect(residenceIntervalMonths("1983-06-15", TRANSFER)).toBe(512);
    expect(r).toEqual({ months: 493, trimmed: 19 });
  });

  it("1983~1984 전출 구간은 0개월 · 뒤 구간만 산입", () => {
    const r = clampResidenceToHousingPeriod(
      { ...base, residencePeriods: [{ moveInDate: "1983-06-15", moveOutDate: "1984-12-31" }, { moveInDate: "2020-01-01", moveOutDate: "2021-12-31" }] },
      TRANSFER, "", undefined,
    );
    expect(r.months).toBe(24);
  });

  it("용도변경 기준일이 더 늦으면 그날부터(두 기준일 중 늦은 날)", () => {
    const r = clampResidenceToHousingPeriod({ ...base, residencePeriods: [{ moveInDate: "1983-06-15", moveOutDate: TRANSFER }] }, TRANSFER, "", "2000-01-01");
    expect(r.months).toBe(residenceIntervalMonths("2000-01-01", TRANSFER));
  });

  it("회귀 0 — 일반 자산(2015 취득)은 자르지 않는다", () => {
    const r = clampResidenceToHousingPeriod(
      { residenceInputMode: "interval", residencePeriodMonthsAsset: "", acquisitionDate: "2015-07-21", preDeemedOriginalAcquisitionDate: "", residencePeriods: [{ moveInDate: "2015-07-21", moveOutDate: TRANSFER }] },
      TRANSFER, "", undefined,
    );
    expect(r).toEqual({ months: residenceIntervalMonths("2015-07-21", TRANSFER), trimmed: 0 });
  });
});

describe("⑧ 거주 구간 검증 — 실제 취득일 기준", () => {
  it("실제 입주일 1983-06-15(= 실제 취득일) → 통과 (종전: 「취득 전 임차 거주」 차단)", () => {
    expect(residenceMessages(preDeemedForm([{ moveInDate: "1983-06-15", moveOutDate: TRANSFER }]))).toEqual([]);
  });

  it("실제 취득일 전 입주(1983-01-01) → 실제 취득일로 차단", () => {
    const msgs = residenceMessages(preDeemedForm([{ moveInDate: "1983-01-01", moveOutDate: TRANSFER }]));
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain("입주일이 취득일(1983-06-15)보다 빠릅니다");
  });

  it("회귀 0 — 실제로 1985-01-01 매수(보존 날짜 없음)에 1984 입주 → 종전 문구로 차단", () => {
    const form = preDeemedForm([{ moveInDate: "1984-06-01", moveOutDate: TRANSFER }]);
    form.assets[0].preDeemedOriginalAcquisitionDate = "";
    const msgs = residenceMessages(form);
    expect(msgs[0]).toContain("입주일이 취득일(1985-01-01)보다 빠릅니다");
    expect(msgs[0]).toContain("취득 전 임차 거주");
  });

  it("개월 직접 입력 512 → 의제취득일 문구(「임차」 아님)", () => {
    const form = preDeemedForm([]);
    form.assets[0].residenceInputMode = "direct";
    form.assets[0].residencePeriodMonthsAsset = "512";
    const msgs = residenceMessages(form);
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain("의제취득일(1985-01-01)부터 양도일까지의 493개월을 넘습니다");
    expect(msgs[0]).not.toContain("임차");
  });
});

describe("④ 엔진에 싣는 거주 개월", () => {
  it("실제 입주일 1983-06-15 → residencePeriodMonths 493(1985.1.1.부터)", () => {
    const body = buildTransferTaxRequestBody(preDeemedForm([{ moveInDate: "1983-06-15", moveOutDate: TRANSFER }]));
    expect(body.residencePeriodMonths).toBe(493);
  });
});

describe("⑫ 개월 상한 — ⑧과 같은 문구", () => {
  it("의제취득일 매수 body · 512개월 → 의제취득일 문구", async () => {
    const { residenceMonthsOverflowIssue } = await import("@/lib/api/transfer-tax-schema-household-refines");
    const msg = residenceMonthsOverflowIssue({
      propertyType: "housing", isOneHousehold: true, acquisitionDate: "1985-01-01", transferDate: TRANSFER,
      residencePeriodMonths: 512, preDeemedPurchase: { originalAcquisitionDate: "1983-06-15" },
    });
    expect(msg).toContain("의제취득일(1985-01-01)부터 양도일까지의 493개월을 넘습니다");
  });
  it("회귀 0 — preDeemedPurchase 없으면 종전 문구", async () => {
    const { residenceMonthsOverflowIssue } = await import("@/lib/api/transfer-tax-schema-household-refines");
    const msg = residenceMonthsOverflowIssue({ propertyType: "housing", isOneHousehold: true, acquisitionDate: "1985-01-01", transferDate: TRANSFER, residencePeriodMonths: 512 });
    expect(msg).toContain("취득 전 임차 거주");
  });
});
