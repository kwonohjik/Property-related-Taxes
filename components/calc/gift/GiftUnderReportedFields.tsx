"use client";

/**
 * 증여세 과소신고 입력 — 신고세액공제의 신고분(상증법 §69② · 상증령 §65의2)과 과소신고가산세(국세기본법 §47의3).
 * GiftCreditChecklist에서 분리(2026-12-25). 정기신고일 때만 보인다.
 *
 * 입력 순서 = 엔진 순서: 신고한 과세표준 → 신고서에 합산하지 않은 앞 증여(세액공제) → 당초 신고세액 → 적용제외 사유(가산세).
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { DONOR_LABELS } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { aggregatedPriorGifts } from "@/lib/calc/gift-reported-filing";
import { isOnlyAggregationExcluded } from "@/lib/calc/gift-prior-not-used";
import { isOmittedFromGiftReturn, isPartlyOmittedPriors } from "@/lib/tax-engine/credits/gift-filing-credit";
import { reportedFilingLawRef } from "@/lib/tax-engine/credits/inheritance-filing-credit";
import { excludedClassesReportedIssue } from "@/lib/tax-engine/gift-aggregation-excluded-stream";
import { FILING_CREDIT_RULING } from "@/lib/tax-engine/legal-codes";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";

export function GiftUnderReportedFields({ form, set }: { form: FormState; set: (patch: Partial<FormState>) => void }) {
  const items = [...form.giftItems, ...form.stockItems];
  // 합산배제분은 앞 증여와 합산하지 않아 앞 증여를 묻지 않고, §55① 호가 둘 이상이면 신고별로 나눠야 한다.
  // 특례 신고는 요건 미충족이면 일반분이 되므로 칸을 둔다
  const onlyExcluded = isOnlyAggregationExcluded(items, form.giftDate);
  const classIssue = onlyExcluded ? excludedClassesReportedIssue(items) : null;
  const matched = onlyExcluded ? [] : aggregatedPriorGifts(form.priorGifts, form.giftDate, form.donor, form.giftItems);
  const setOmitted = (gift: FormState["priorGifts"][number], omitted: boolean) =>
    set({ priorGifts: form.priorGifts.map((g) => (g === gift ? { ...g, filedGiftTaxBase: omitted ? 0 : undefined } : g)) });

  return (
    <ToggleCard
      tone="rose"
      title="과소신고 (국세기본법 §47의3)"
      description={`신고는 했으나 과세표준이나 세액을 적게 신고한 경우 — 신고세액공제는 신고한 과세표준만큼만 받고(${TAX_CREDIT.FILING_CREDIT}), 과소신고납부세액의 10%가 가산세로 붙습니다`}
      checked={form.isUnderReported}
      onCheckedChange={(v) =>
        set({
          isUnderReported: v,
          ...(!v
            ? {
                reportedTaxBase: "",
                reportedPriorTaxCredit: "",
                originalFiledTax: "",
                underReportExclusion: "" as const,
                fraudulentPortion: "",
                corporateAdjustmentByFraud: false,
              }
            : {}),
        })
      }
    >
      <div className="space-y-2">
        {classIssue ? (
          <p className="text-xs text-muted-foreground" data-testid="gift-reported-class-issue">
            {classIssue}
          </p>
        ) : (
          <>
            <CurrencyInput
              label="신고한 과세표준"
              value={form.reportedTaxBase ?? ""}
              onChange={(v) => set({ reportedTaxBase: v })}
              data-testid="gift-reported-tax-base"
              hint={`신고기한 안에 낸 증여세 신고서${onlyExcluded ? "" : "(별지 제10호 ㉞)"}의 과세표준에서, 재산을 높게 평가했거나 채무·공제를 빠뜨려 많이 신고한 금액을 뺀 금액. 신고기한이 지나 수정신고한 금액은 넣지 않습니다 (${reportedFilingLawRef(form.giftDate)} · ${FILING_CREDIT_RULING.OVER_REPORTED})`}
            />
            {form.specialTreatment !== "" && (
              <p className="text-xs text-muted-foreground" data-testid="gift-reported-special-hint">
                창업자금·가업승계 특례로 신청한 금액은 신고한 과세표준에 넣지 않습니다 ({FILING_CREDIT_RULING.RATIO_NOT_FOLLOWED}). 전부
                특례로 신청했다가 일반 증여세로 바뀌었으면 0원을 넣고, 특례를 그대로 적용받는 신고면 비워 둡니다.
              </p>
            )}
            {matched.length > 0 && (
              <FieldCard
                label="신고서에 합산하지 않은 앞 증여"
                hint="이번 증여세 신고서에 더하지 않은 앞 증여를 켜세요. 신고세액공제를 계산할 때 그 증여의 기납부세액공제와 할증과세액은 빼지 않습니다. 앞 증여를 그때 따로 신고했어도 이번 신고서에 더하지 않았으면 켭니다"
              >
                <div className="space-y-2">
                  {matched.map((gift) => {
                    const index = form.priorGifts.indexOf(gift);
                    return (
                      <ToggleCard
                        key={index}
                        tone="rose"
                        size="sm"
                        title={`${gift.donor ? DONOR_LABELS[gift.donor] : "증여자"} · ${gift.giftDate} · ${gift.giftAmount.toLocaleString("ko-KR")}원`}
                        description="신고서에 합산하지 않음"
                        checked={isOmittedFromGiftReturn(gift)}
                        onCheckedChange={(v) => setOmitted(gift, v)}
                        data-testid={`gift-omitted-prior-${index}`}
                      />
                    );
                  })}
                  {isPartlyOmittedPriors(matched) && (
                    <CurrencyInput
                      label="신고서에서 뺀 기납부세액"
                      value={form.reportedPriorTaxCredit ?? ""}
                      onChange={(v) => set({ reportedPriorTaxCredit: v })}
                      data-testid="gift-reported-prior-credit"
                      hint={`신고서(별지 제10호 ㊷)의 기납부세액. 앞 증여 가운데 일부만 합산하면 그 몫의 세액을 나눌 수 없어 직접 넣습니다 (${GIFT.PRIOR_TAX_CREDIT})`}
                    />
                  )}
                </div>
              </FieldCard>
            )}
          </>
        )}
        <CurrencyInput
          label="당초 신고세액"
          value={form.originalFiledTax}
          onChange={(v) => set({ originalFiledTax: v })}
          hint={
            form.giftDate && form.giftDate < "2015-07-01"
              ? "최초 신고한 납부세액. 2015.6.30. 이전 증여의 가산세 기준은 과소신고 과세표준의 비율로 구하고, 계산하지 못하는 조건은 결과에 확인 필요로 알립니다"
              : "최초 신고한 납부세액 — 「과소신고한 납부세액」은 결정세액에서 이 금액을 뺀 값입니다 (국세기본법 §47의3①)"
          }
        />
        <FieldCard
          label="적용제외 사유 (국세기본법 §47의3④1호)"
          hint="상속·증여에만 있는 제외 사유입니다. 해당하면 과소신고가산세를 적용하지 않습니다."
        >
          <select
            value={form.underReportExclusion}
            onChange={(e) =>
              set({
                underReportExclusion: e.target
                  .value as FormState["underReportExclusion"],
              })
            }
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">해당 없음</option>
            <option value="ownership_dispute">
              가. 소유권 소송 등으로 증여재산이 확정되지 않았던 경우
            </option>
            <option value="deduction_error">
              나. 상증법 §18~§24·§53·§53의2·§54 공제 적용 착오
            </option>
            <option value="supplementary_valuation">
              다. 상증법 §60②③·§66 보충적 평가액으로 과세표준 결정
            </option>
            <option value="corporate_adjustment">
              라. 법인세 경정에 따른 §45의3~§45의5 증여의제이익 변경
            </option>
          </select>
        </FieldCard>
      </div>
    </ToggleCard>
  );
}
