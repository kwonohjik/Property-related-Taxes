// 판정 메뉴 — 의제취득일(1985.1.1.) 전 매수 주택 (계획서 pre-deemed-judgment-menu.plan.md 안 A)
//
// 판정 메뉴 취득일 칸은 실제 날짜(1983-06-15) 그대로다. 거주 개월은 계산기와 같은 클램프 leaf로 1985.1.1.부터 세고,
// 「계산기로 넘기기」에서 계산기 표현(칸 1985-01-01 + 실제 날짜 보존)으로 바꾼다.
import { describe, it, expect } from "vitest";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { validateAllSteps } from "@/lib/calc/one-house-exemption-validate";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { isPreDeemedPurchaseAsset } from "@/lib/calc/transfer-pre-deemed-purchase-form";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import { residenceIntervalMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { withTestAddress } from "@/__tests__/fixtures/transfer-test-address";

const TRANSFER = "2026-02-19";
type JudgmentForm = ReturnType<typeof createInitialOneHouseJudgmentForm>;

function judgmentForm(acquisitionDate: string, cause: "purchase" | "inheritance" = "purchase"): JudgmentForm {
  const f = withTestAddress(createInitialOneHouseJudgmentForm() as never) as JudgmentForm;
  f.transferDate = TRANSFER;
  f.contractTotalPrice = "2800000000";
  f.isOneHousehold = true;
  const a = f.assets[0];
  a.assetKind = "housing";
  a.acquisitionCause = cause;
  a.acquisitionDate = acquisitionDate;
  a.residenceInputMode = "interval";
  a.residencePeriods = [{ moveInDate: acquisitionDate, moveOutDate: TRANSFER }];
  a.actualSalePrice = "2800000000";
  return f;
}

/** 판정 → 계산기 넘기기 후 계산기 폼(환산 입력만 보탠다) */
function handedOff(f: JudgmentForm) {
  const c = { ...withTestAddress(createDefaultTransferFormData()), ...toTransferFormPatch(f) } as ReturnType<typeof createDefaultTransferFormData>;
  c.assets[0].useEstimatedAcquisition = true;
  c.assets[0].standardPriceAtAcq = "57000000";
  c.assets[0].standardPriceAtTransfer = "1334000000";
  return c;
}

const residenceErrors = (msgs: string[]) => msgs.filter((m) => m.includes("거주 구간") || m.includes("거주기간"));

describe("술어 — 판정 메뉴 모양(칸 = 실제 날짜)", () => {
  it("매매 1983-06-15 → 1985-01-01", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1983-06-15", acquisitionCause: "purchase" })).toBe("1985-01-01");
  });
  it("원인 미지정 → 매매로 본다", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1983-06-15" })).toBe("1985-01-01");
  });
  it("상속 1983 → 1985-01-01 (계획서 pre-deemed-inherit-gift-residence Q-1 A — 종전 범위 밖)", () => {
    expect(preDeemedResidenceStart({ acquisitionDate: "1983-06-15", acquisitionCause: "inheritance" })).toBe("1985-01-01");
  });
});

describe("판정 메뉴 ④·⑧", () => {
  it("셀 1 — 매매 1983-06-15 · 거주 1983-06-15~ → body 493(종전 512) · ⑧ 거주 오류 0", () => {
    const f = judgmentForm("1983-06-15");
    expect(residenceErrors(validateAllSteps(f).map((e) => e.message))).toEqual([]);
    const b = buildOneHouseExemptionApiBody(f) as Record<string, unknown>;
    expect(b.residencePeriodMonths).toBe(493);
    expect(b.acquisitionDate).toBe("1983-06-15"); // 판정 엔진 장특 기산은 엔진이 1985로 올린다(`lthdDeemedFloor`) — 입력은 그대로
  });
  it("셀 2 — 상속 1983 → 493 (종전 512 · 계획서 pre-deemed-inherit-gift-residence Q-1 A) · 칸은 원값", () => {
    const b = buildOneHouseExemptionApiBody(judgmentForm("1983-06-15", "inheritance")) as Record<string, unknown>;
    expect(b.residencePeriodMonths).toBe(493);
    expect(b.acquisitionDate).toBe("1983-06-15");
  });
  it("셀 3 — 매매 2015-07-21 → 자르지 않는다", () => {
    const b = buildOneHouseExemptionApiBody(judgmentForm("2015-07-21")) as Record<string, unknown>;
    expect(b.residencePeriodMonths).toBe(residenceIntervalMonths("2015-07-21", TRANSFER));
  });
});

describe("판정 → 계산기 넘기기", () => {
  it("셀 4 — 칸 1985-01-01 + 보존 1983-06-15 · 카드 대상 · body 493 · preDeemedPurchase 있음 · ⑧ 0건", () => {
    const c = handedOff(judgmentForm("1983-06-15"));
    expect(c.assets[0].acquisitionDate).toBe("1985-01-01");
    expect(c.assets[0].preDeemedOriginalAcquisitionDate).toBe("1983-06-15");
    expect(isPreDeemedPurchaseAsset(c.assets[0])).toBe(true);
    for (const s of [0, 1, 2, 3]) expect(collectStepIssues(s, c).map((i) => i.message)).toEqual([]);
    const body = buildTransferTaxRequestBody(c);
    expect(body.residencePeriodMonths).toBe(493);
    expect(body.preDeemedPurchase).toEqual({ originalAcquisitionDate: "1983-06-15" });
  });
  it("셀 5 — 1985 이후 취득은 자산 그대로", () => {
    const f = judgmentForm("2015-07-21");
    const c = handedOff(f);
    expect(c.assets[0].acquisitionDate).toBe("2015-07-21");
    expect(c.assets[0].preDeemedOriginalAcquisitionDate).toBe(f.assets[0].preDeemedOriginalAcquisitionDate);
  });
  it("셀 5b — 상속 1983은 넘기기에서도 바꾸지 않는다", () => {
    expect(handedOff(judgmentForm("1983-06-15", "inheritance")).assets[0].acquisitionDate).toBe("1983-06-15");
  });
});

describe("계산기 — 칸이 실제 날짜인 옛 저장값", () => {
  it("셀 6 — 매매 칸 1983-06-15 · 입주 1983-06-15 → ⑧ 통과 · body 493", () => {
    const c = withTestAddress(createDefaultTransferFormData());
    c.transferDate = TRANSFER;
    c.contractTotalPrice = "2800000000";
    c.isOneHousehold = true;
    c.householdHousingCount = "1";
    const a = c.assets[0];
    Object.assign(a, {
      assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "1983-06-15", useEstimatedAcquisition: true,
      standardPriceAtAcq: "57000000", standardPriceAtTransfer: "1334000000", actualSalePrice: "2800000000",
      residenceInputMode: "interval", residencePeriods: [{ moveInDate: "1983-06-15", moveOutDate: TRANSFER }],
    });
    expect(residenceErrors(collectStepIssues(1, c).map((i) => i.message))).toEqual([]);
    expect(buildTransferTaxRequestBody(c).residencePeriodMonths).toBe(493);
  });
});
