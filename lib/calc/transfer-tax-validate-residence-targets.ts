/**
 * ⑧ PR-12 — 세대 기준 자산(첫 주택) 밖의 거주 확인 대상(함께 양도 주택)의 거주 입력 검증. 세대 기준 자산은 `transfer-tax-validate-step1.ts`가 본다.
 */
import { collectResidenceIntervalErrors, directResidenceMonthsOverflowError } from "./residence-interval-validate";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { redevSplitResidenceSupersedesStep4, redevAptHoldingStartDate } from "./redev-field-scope";
import { preDeemedResidenceStart } from "@/lib/stores/calc-wizard-asset-residence";
import { residenceMonthsOfCard } from "./lthd-residence-scope";
import { fieldError } from "./transfer-tax-validate-field";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { ValidationIssue } from "./transfer-tax-validate";

/** 검증할 거주 구간 — 「거주한 적 없음」이면 화면이 숨기는 빈 구간은 보지 않는다(입력된 구간은 그대로 본다). */
export function residencePeriodsToCheck(a: Pick<TransferFormData["assets"][number], "residencePeriods" | "noResidenceDeclared">) {
  const periods = a.residencePeriods ?? [];
  return a.noResidenceDeclared ? periods.filter((p) => p.moveInDate || p.moveOutDate) : periods;
}

export function collectOtherResidenceTargetIssues(
  form: TransferFormData,
  targets: number[],
  undeclared: number[],
  primaryIndex: number,
  step: number,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  for (const i of targets) {
    if (i === primaryIndex || undeclared.includes(i)) continue;
    const a = form.assets[i];
    if (redevSplitResidenceSupersedesStep4(a)) continue;
    const start = redevAptHoldingStartDate({ ...a, acquisitionDate: primaryAcquisitionDateOf(a) ?? "" });
    if (!start) continue;
    const startDate = start === preDeemedResidenceStart(a) ? a.preDeemedOriginalAcquisitionDate || start : start;
    const messages =
      a.residenceInputMode === "interval"
        ? collectResidenceIntervalErrors({ periods: residencePeriodsToCheck(a), acquisitionDate: startDate, transferDate: form.transferDate })
        : [
            directResidenceMonthsOverflowError({
              months: residenceMonthsOfCard(form, i),
              acquisitionDate: start,
              transferDate: form.transferDate,
              field: "residencePeriodMonthsAsset",
            }),
          ].filter((m): m is string => !!m);
    for (const message of messages) issues.push({ step, message: fieldError("residencePeriodMonthsAsset", `자산 ${i + 1}: ${message}`), assetIndex: i });
  }
  return issues;
}
