/**
 * SR1225-115 — 중과 한시 유예(나·다목) 토글만 켠 상태에서 ⑧이 화면에 없는 「매매계약일」 칸을 요구했다.
 *
 * 매매계약일 칸은 「토지거래허가 대상 여부」를 고른 뒤에야 나온다(`GracePeriodSection`). 그래서 허가 대상 여부가 없으면 그 오류만 내고,
 * 계약일·신청일 검사는 답한 뒤에 한다. 계산기 ⑧(`collectStepIssues`)과 판정 메뉴 ⑧이 같은 leaf(`collectGracePeriodIssues`)를 쓴다.
 */
import { describe, it, expect } from "vitest";
import { collectGracePeriodIssues } from "@/lib/calc/transfer-tax-validate-surcharge-axis";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { graceForm } from "../api/_helpers/sr1225-grace-form";

const OFF = { contractDate: "", isLandPermitTarget: undefined, permitApplicationDate: undefined, permitGranted: false, depositReceiptConfirmed: false };
const form = (gp: Record<string, unknown>) => graceForm({ transferDate: "2026-08-10", gracePeriod: gp });
const stepFields = (gp: Record<string, unknown>) =>
  [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, form(gp)).map((i) => i.field)).filter((f) => String(f).startsWith("gracePeriod"));

describe("SR1225-115 한시 유예 ⑧ — 허가 대상 여부를 먼저 묻는다", () => {
  it.each([
    ["토글만 켬", OFF],
    ["계약일 칸 자체가 없음", { contractDate: "" }],
  ])("SR115-1 %s → 허가 대상 여부 오류만", (_n, gp) => {
    expect(collectGracePeriodIssues(form(gp))).toEqual([
      { field: "gracePeriod.isLandPermitTarget", message: "중과 한시 유예: 토지거래허가 대상 여부를 고르세요." },
    ]);
    expect(stepFields(gp)).toEqual(["gracePeriod.isLandPermitTarget"]);
  });

  it("SR115-2 허가 대상 아님 · 계약일 없음 → 계약일 오류", () => {
    expect(collectGracePeriodIssues(form({ ...OFF, isLandPermitTarget: false })).map((i) => i.field)).toEqual(["gracePeriod.contractDate"]);
  });

  it("SR115-2 짝 허가 대상 · 계약일 · 신청일 없음 → 두 칸 모두", () => {
    expect(collectGracePeriodIssues(form({ ...OFF, isLandPermitTarget: true })).map((i) => i.field)).toEqual([
      "gracePeriod.contractDate",
      "gracePeriod.permitApplicationDate",
    ]);
  });
});
