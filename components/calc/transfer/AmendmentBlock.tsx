import { useRef } from "react";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { RURAL_SURTAX_FILING_7_1 } from "@/lib/tax-engine/legal-codes";
import { REFUND_GAIN_RATE_ANNUAL } from "@/lib/tax-engine/legal-codes";
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { LATE_PAYMENT_PERIOD_HINT, latePaymentPeriodNotice } from "@/lib/tax-engine/late-payment-period";
import { parseAmount } from "@/lib/calc/number-parse";
import { resolveAmendmentReductionRate, resolveClaimDeadline } from "@/lib/tax-engine/transfer-tax-amendment";

/**
 * 수정신고(경정) 입력 블록 — Step 6에서 amendmentMode 시 노출.
 * 당초 결정세액 자동 차감 + 신고불성실(§48② 자동감면)·납부지연 선택.
 */
export function AmendmentBlock({
  form,
  onChange,
}: {
  form: TransferFormData;
  onChange: (d: Partial<TransferFormData>) => void;
}) {
  // 당초 지방소득세가 소득세의 10%로 채워져 있었으면 결정세액을 고칠 때 함께 고친다 — 남겨 두면 옛 금액으로 지방소득세를 정정한다.
  const tenPercentOf = (v: string) => String(applyRate(parseAmount(v), 0.1));
  // 결정세액 칸을 비웠다가 다시 쓰는 동안에도 연동이 이어지게 기억한다. 지방소득세 칸을 직접 고치면 끊는다.
  const localFollows = useRef(false);
  const changeOriginalTax = (v: string) => {
    if (form.originalLocalDeterminedTax && String(parseAmount(form.originalLocalDeterminedTax)) === tenPercentOf(form.originalDeterminedTax))
      localFollows.current = true;
    onChange({ originalDeterminedTax: v, ...(localFollows.current ? { originalLocalDeterminedTax: v.trim() ? tenPercentOf(v) : "" } : {}) });
  };
  const changeOriginalLocalTax = (v: string) => {
    localFollows.current = false;
    onChange({ originalLocalDeterminedTax: v });
  };
  // ── 경정청구(세액 감소·환급) 분기 — 국세기본법 §45의2 ──
  if (form.correctionKind === "refund_claim") {
    // 청구기한 프리뷰 — 엔진 단일진실 resolveClaimDeadline (display only, store 미러링 아님)
    const deadline = resolveClaimDeadline(
      form.claimReasonType,
      form.statutoryFilingDeadline ? new Date(form.statutoryFilingDeadline) : undefined,
      form.posteriorEventDate ? new Date(form.posteriorEventDate) : undefined,
    );
    const fmtUTC = (d: Date) =>
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(
        d.getUTCDate(),
      ).padStart(2, "0")}`;
    const claimDeadlineStr = deadline ? fmtUTC(deadline) : null;
    const exceeded = !!(deadline && form.amendedFilingDate && new Date(form.amendedFilingDate) > deadline);
    // 환급가산금 기산일 = 당초 납부일 다음날 (form-only 안내, 엔진 미전송)
    let refundBasisStr: string | null = null;
    if (form.originalPaymentDate) {
      const p = new Date(form.originalPaymentDate);
      p.setUTCDate(p.getUTCDate() + 1);
      refundBasisStr = fmtUTC(p);
    }

    return (
      <section className="rounded-xl border border-sky-200 bg-sky-50/30 p-4 dark:border-sky-900/50 dark:bg-sky-950/20">
        <SectionHeader
          title="⑤ 경정청구"
          description="당초 결정세액에서 경정 결정세액을 차감해 환급세액을 계산합니다 (국세기본법 §45의2)"
        />
        <div className="space-y-4">
          <CurrencyInput
            label="당초 결정세액"
            value={form.originalDeterminedTax}
            onChange={changeOriginalTax}
            data-field="originalDeterminedTax"
            hint="당초 신고·납부한 양도소득세 본세 (이력에서 자동 입력)"
          />
          <CurrencyInput
            label="당초 지방소득세"
            value={form.originalLocalDeterminedTax ?? ""}
            onChange={changeOriginalLocalTax}
            data-field="originalLocalDeterminedTax"
            hint="당초 신고·납부한 개인지방소득세(가산세 제외, 이력에서 자동 입력). 비워 두면 모르는 것으로 보고, 지방소득세가 소득세의 10%와 다르거나 다를 수 있는 양도에서는 참고값만 보여 드립니다"
          />
          <CurrencyInput
            label="당초 농어촌특별세"
            value={form.originalRuralSurtax ?? ""}
            onChange={(v) => onChange({ originalRuralSurtax: v })}
            data-field="originalRuralSurtax"
            hint={`당초 신고·납부한 농어촌특별세 (이력에서 자동 입력) — 양도소득세 금액과 별도로 환급·추가 납부를 계산하며(${RURAL_SURTAX_FILING_7_1}), 양도소득세와 서로 상계하지 않습니다`}
          />

          <div className="space-y-1.5">
            <label className="block text-sm font-medium">경정청구 사유 유형</label>
            <RadioCardGroup
              name="correctionClaimReason"
              tone="sky"
              value={form.claimReasonType}
              onChange={(v) =>
                onChange({ claimReasonType: v as TransferFormData["claimReasonType"] })
              }
              options={[
                {
                  value: "ordinary",
                  label: "일반",
                  description: "법정신고기한 후 5년 이내 (국세기본법 §45의2①)",
                },
                {
                  value: "posterior",
                  label: "후발적 사유",
                  description: "판결·수용재결 등 안 날부터 3개월 (국세기본법 §45의2②)",
                },
              ]}
            />
          </div>

          {form.claimReasonType === "ordinary" && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium">법정신고기한</label>
              <DateInput
                value={form.statutoryFilingDeadline}
                onChange={(v) => onChange({ statutoryFilingDeadline: v })}
                data-field="statutoryFilingDeadline"
              />
              <p className="text-xs text-muted-foreground">
                확정신고기한 = 양도 다음 해 5월 31일 (소득세법 §110①). 여기서 5년 이내가 청구기한.
              </p>
            </div>
          )}
          {form.claimReasonType === "posterior" && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium">후발적 사유를 안 날</label>
              <DateInput
                value={form.posteriorEventDate}
                onChange={(v) => onChange({ posteriorEventDate: v })}
                data-field="posteriorEventDate"
              />
              <p className="text-xs text-muted-foreground">
                판결·수용재결 확정 등 후발적 사유를 안 날부터 3개월 이내 (국세기본법 §45의2②).
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-sm font-medium">경정청구일</label>
            <DateInput
              value={form.amendedFilingDate}
              onChange={(v) => onChange({ amendedFilingDate: v })}
              data-field="amendedFilingDate"
            />
            <p className="text-xs text-muted-foreground">
              경정청구서 제출(예정)일 — 기본 오늘. 청구기한 도과 판정에 사용.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium">
              당초 납부일 <span className="text-muted-foreground">(선택)</span>
            </label>
            <DateInput
              value={form.originalPaymentDate}
              onChange={(v) => onChange({ originalPaymentDate: v })}
            />
            {refundBasisStr && (
              <p className="text-xs text-muted-foreground">
                환급가산금 기산일 = {refundBasisStr} (납부일 다음날)
              </p>
            )}
          </div>

          {claimDeadlineStr && (
            <div
              className={`rounded-lg border p-3 text-sm ${
                exceeded
                  ? "border-rose-300 bg-rose-50/60 text-rose-800 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                  : "border-sky-200 bg-sky-100/50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/30 dark:text-sky-300"
              }`}
            >
              {exceeded
                ? `⚠️ 청구기한 ${claimDeadlineStr} 경과 — 경정청구가 제한될 수 있습니다(개별 확인).`
                : `청구기한 ${claimDeadlineStr} — 청구 가능.`}
            </div>
          )}

          <p className="text-xs leading-relaxed text-muted-foreground">
            ⓘ 환급금에는 국세환급가산금(납부일 다음날부터 지급결정일까지, 연 {(REFUND_GAIN_RATE_ANNUAL * 100).toFixed(1)}%)이 가산되며,
            세무서가 산정·지급합니다.
          </p>
        </div>
      </section>
    );
  }

  // 감면율 프리뷰 — 엔진 헬퍼 단일진실 (display only, store 미러링 아님)
  const previewRate =
    form.underReductionMode === "auto_48_2" && form.statutoryFilingDeadline && form.amendedFilingDate
      ? resolveAmendmentReductionRate(
          new Date(form.statutoryFilingDeadline),
          new Date(form.amendedFilingDate),
          form.priorAssessmentNotified,
        )
      : null;

  return (
    <section className="rounded-xl border border-rose-200 bg-rose-50/30 p-4 dark:border-rose-900/50 dark:bg-rose-950/20">
      <SectionHeader
        title="⑤ 수정신고"
        description="당초 결정세액을 차감해 추가 납부세액을 계산합니다 (국세기본법 §45)"
      />
      <div className="space-y-4">
        <CurrencyInput
          label="당초 결정세액"
          value={form.originalDeterminedTax}
          onChange={changeOriginalTax}
          data-field="originalDeterminedTax"
          hint="당초 신고·납부한 양도소득세 본세 (이력에서 자동 입력)"
        />
        <CurrencyInput
          label="당초 지방소득세"
          value={form.originalLocalDeterminedTax ?? ""}
          onChange={changeOriginalLocalTax}
          data-field="originalLocalDeterminedTax"
          hint="당초 신고·납부한 개인지방소득세(가산세 제외, 이력에서 자동 입력). 비워 두면 모르는 것으로 보고, 지방소득세가 소득세의 10%와 다르거나 다를 수 있는 양도에서는 참고값만 보여 드립니다"
        />
        <CurrencyInput
          label="당초 농어촌특별세"
          value={form.originalRuralSurtax ?? ""}
          onChange={(v) => onChange({ originalRuralSurtax: v })}
          data-field="originalRuralSurtax"
          hint={`당초 신고·납부한 농어촌특별세 (이력에서 자동 입력) — 양도소득세 금액과 별도로 추가 납부·환급을 계산하며(${RURAL_SURTAX_FILING_7_1}), 양도소득세와 서로 상계하지 않습니다`}
        />
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">법정신고기한</label>
          <DateInput
            value={form.statutoryFilingDeadline}
            onChange={(v) => onChange({ statutoryFilingDeadline: v })}
            data-field="statutoryFilingDeadline"
          />
          <p className="text-xs text-muted-foreground">
            확정신고기한 = 양도 다음 해 5월 31일 (소득세법 §110①). 자동 도출·수정 가능.
          </p>
        </div>

        {/* 신고불성실가산세 */}
        <ToggleCard
          checked={form.applyUnderReportingPenalty}
          onCheckedChange={(v) => onChange({ applyUnderReportingPenalty: v })}
          title="신고불성실가산세 적용"
          description="판결·재결 확정 증액보상금은 통상 정당한 사유 면제(국세기본법 §48①2호) — 해당 시 OFF"
          tone="rose"
        >
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium">부정행위 여부</label>
              <RadioCardGroup
                name="amendmentUnderReason"
                tone="rose"
                value={form.underReportingReason}
                onChange={(v) =>
                  onChange({ underReportingReason: v as TransferFormData["underReportingReason"] })
                }
                options={[
                  { value: "normal", label: "일반", description: "10%" },
                  { value: "fraudulent", label: "부정행위", description: "40%" },
                  { value: "offshore_fraud", label: "역외거래 부정행위", description: "60%" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium">감면 방식</label>
              <RadioCardGroup
                name="amendmentReductionMode"
                tone="emerald"
                value={form.underReductionMode}
                onChange={(v) =>
                  onChange({ underReductionMode: v as TransferFormData["underReductionMode"] })
                }
                options={[
                  {
                    value: "exempt",
                    label: "정당한 사유 면제 (국세기본법 §48①2호)",
                    description: "증액보상금 등 — 가산세 0",
                  },
                  {
                    value: "auto_48_2",
                    label: "국세기본법 §48② 자진수정 감면",
                    description: "경과기간별 10~90% 감면",
                  },
                ]}
              />
            </div>
            {form.underReductionMode === "auto_48_2" && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/20">
                <div className="space-y-1.5">
                  <label className="block text-sm font-medium">수정신고일</label>
                  <DateInput
                    value={form.amendedFilingDate}
                    onChange={(v) => onChange({ amendedFilingDate: v })}
                    data-field="amendedFilingDate"
                  />
                </div>
                {previewRate !== null && (
                  <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                    {/* 🔴 0%의 사유는 두 가지다 (2026-09-07 UI 리뷰 L4).
                        `resolveAmendmentReductionRate`는 `notified === true`면 경과기간을
                        보지도 않고 0을 낸다. 아래 토글을 켠 상태에서 「2년 초과 경과」라고
                        말하면, 법정신고기한 다음 날 신고한 사용자가 날짜를 잘못 넣은 줄 알고
                        수정신고일만 계속 바꾸게 된다. */}
                    {previewRate > 0
                      ? `법정신고기한 경과 → 신고불성실가산세 ${(previewRate * 100).toFixed(0)}% 감면`
                      : form.priorAssessmentNotified
                        ? "경정 예고 후 수정신고 → 국세기본법 §48② 감면 배제 (0%)"
                        : "2년 초과 경과 → 감면 없음 (0%)"}
                  </p>
                )}
                <ToggleCard
                  checked={form.priorAssessmentNotified}
                  onCheckedChange={(v) => onChange({ priorAssessmentNotified: v })}
                  title="세무서 경정 예고 후 수정신고"
                  description="경정을 미리 알고 신고한 경우 국세기본법 §48② 감면 배제"
                  tone="rose"
                />
              </div>
            )}
          </div>
        </ToggleCard>

        {/* 납부지연가산세 */}
        <ToggleCard
          checked={form.applyLatePaymentPenalty}
          onCheckedChange={(v) => onChange({ applyLatePaymentPenalty: v })}
          title="납부지연가산세 적용"
          description="추가 납부세액 × 산정일수(법정납부기한 다음 날부터) × 일 0.022% (국세기본법 §47의4①1호) — 같은 법 §48② 감면 대상 아님"
          tone="rose"
        >
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">수정신고 납부(예정)일</label>
            <DateInput
              value={form.amendedPaymentDate}
              onChange={(v) => onChange({ amendedPaymentDate: v })}
              data-field="amendedPaymentDate"
            />
            <p className="text-xs text-muted-foreground">
              {LATE_PAYMENT_PERIOD_HINT}
            </p>
            {latePaymentPeriodNotice(form.statutoryFilingDeadline, form.amendedPaymentDate) && (
              <p className="text-xs font-medium text-destructive">
                {latePaymentPeriodNotice(form.statutoryFilingDeadline, form.amendedPaymentDate)}
              </p>
            )}
          </div>
        </ToggleCard>
      </div>
    </section>
  );
}
