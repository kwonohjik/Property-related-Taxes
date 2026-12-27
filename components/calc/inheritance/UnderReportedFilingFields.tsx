"use client";

/**
 * 과소신고 입력 — 신고세액공제의 신고분(상증법 §69 · 상증령 §65의2)과 과소신고가산세(국세기본법 §47의3).
 * Step4Deductions에서 분리(800줄 정책, 2026-12-25). 정기신고일 때만 보인다.
 *
 * 입력 순서 = 엔진 순서: 신고한 과세표준 → 신고 때 빠뜨린 사전증여(세액공제) → 당초 신고세액 → 적용제외 사유(가산세).
 */
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { FILING_CREDIT_RULING } from "@/lib/tax-engine/legal-codes";
import { AMENDMENT_48_2 } from "@/lib/tax-engine/legal-codes/common";
import { AMENDMENT_NOTIFIED_DECREE_29 } from "@/lib/tax-engine/legal-codes/common";
import { PENALTY } from "@/lib/tax-engine/legal-codes/common";
import { reportedFilingLawRef } from "@/lib/tax-engine/credits/inheritance-filing-credit";
import { donorSummaryLabel } from "@/components/calc/prior-gift/meta";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FormSet, FormState } from "./shared";

function giftTitle(gift: PriorGift, form: FormState): string {
  const heir = form.heirs.find((h) => h.id === gift.doneeId);
  const donee = heir
    ? donorSummaryLabel(heir) + (heir.name?.trim() ? ` (${heir.name.trim()})` : "")
    : gift.manualDoneeName?.trim() || "수증자 이름 없음";
  return `${donee} · ${gift.giftDate} · ${gift.giftAmount.toLocaleString("ko-KR")}원`;
}

export function UnderReportedFilingFields({ form, set }: { form: FormState; set: FormSet }) {
  const setFiledBase = (index: number, filedGiftTaxBase: number | undefined) =>
    set({ priorGifts: form.priorGifts.map((g, i) => (i === index ? { ...g, filedGiftTaxBase } : g)) });
  // 상속세에 가산되지 않는 증여(§13 기간 밖)는 증여세액공제가 없어 묻지 않는다
  const gifts = form.priorGifts
    .map((gift, index) => ({ gift, index }))
    .filter(({ gift }) => gift.giftDate && (!form.deathDate || isWithin13Cutoff(gift, form.deathDate)));

  return (
    <ToggleCard
      tone="rose"
      title="과소신고 (국세기본법 §47의3)"
      description="신고는 했으나 과세표준이나 세액을 적게 신고한 경우 — 신고세액공제는 신고한 과세표준만큼만 받고(상증법 §69), 과소신고납부세액의 10%가 가산세로 붙습니다"
      checked={form.isUnderReported}
      onCheckedChange={(v) =>
        set({
          isUnderReported: v,
          ...(!v
            ? {
                reportedTaxBase: "",
                originalFiledTax: "",
                underReportExclusion: "" as const,
                underReportExclusionAmount: "",
                amendedFilingDate: "",
                amendmentNotified: false,
                fraudulentPortion: "",
                corporateAdjustmentByFraud: false,
              }
            : {}),
        })
      }
    >
      <div className="space-y-2">
        <CurrencyInput
          label="신고한 과세표준"
          value={form.reportedTaxBase}
          onChange={(v) => set({ reportedTaxBase: v })}
          data-testid="reported-tax-base"
          hint={`신고기한 안에 낸 상속세 신고서의 과세표준에서, 재산을 높게 평가했거나 채무·공제를 빠뜨려 많이 신고한 금액을 뺀 금액. 인정받지 못한 채무나 한도를 넘긴 공제는 빼지 않습니다. 신고기한이 지나 수정신고한 금액은 넣지 않습니다 (${reportedFilingLawRef(form.deathDate)} · ${FILING_CREDIT_RULING.OVER_REPORTED})`}
        />
        {gifts.length > 0 && (
          <FieldCard
            label="신고 때 빠뜨린 사전증여"
            hint={`상속세 신고서에 넣지 않은 사전증여를 켜세요. 신고세액공제를 계산할 때 그 증여의 증여세액공제는 빼지 않습니다 (${FILING_CREDIT_RULING.OMITTED_GIFT})`}
          >
            <div className="space-y-2">
              {gifts.map(({ gift, index }) => (
                <ToggleCard
                  key={index}
                  tone="rose"
                  size="sm"
                  title={giftTitle(gift, form)}
                  description="신고 때 빠뜨림"
                  checked={gift.filedGiftTaxBase !== undefined}
                  onCheckedChange={(v) => setFiledBase(index, v ? 0 : undefined)}
                  data-testid={`unfiled-gift-${index}`}
                >
                  <CurrencyInput
                    label="상속세 신고에 넣은 증여세 과세표준"
                    value={gift.filedGiftTaxBase ? String(gift.filedGiftTaxBase) : ""}
                    onChange={(v) => setFiledBase(index, parseAmount(v))}
                    hint="이 증여의 일부만 상속세 신고서에 넣었을 때만 적습니다. 전부 빠뜨렸으면 비워 두세요"
                  />
                </ToggleCard>
              ))}
            </div>
          </FieldCard>
        )}
        <CurrencyInput
          label="당초 신고세액"
          value={form.originalFiledTax}
          onChange={(v) => set({ originalFiledTax: v })}
          hint={
            form.deathDate && form.deathDate < "2015-07-01"
              ? "최초 신고한 납부세액. 2015.6.30. 이전 상속의 가산세 기준은 과소신고 과세표준의 비율로 구하고, 계산하지 못하는 조건은 결과에 확인 필요로 알립니다"
              : "최초 신고한 납부세액(문화유산 등 징수유예세액을 뺀 금액) — 「과소신고한 납부세액」은 결정세액에서 징수유예세액(상증법 §70①1호)을 빼고 영리법인 면제분 납부세액(별지9호 ㊱)을 더한 뒤 이 금액을 뺀 값입니다 (국세기본법 §47의3①)"
          }
        />
        <FieldCard
          label="적용제외 사유 (국세기본법 §47의3④1호)"
          hint="상속·증여에만 있는 제외 사유입니다. 그 사유로 과소신고한 부분에는 과소신고가산세를 적용하지 않습니다."
        >
          <select
            value={form.underReportExclusion}
            onChange={(e) =>
              set({
                underReportExclusion: e.target
                  .value as FormState["underReportExclusion"],
                ...(e.target.value ? {} : { underReportExclusionAmount: "" }),
              })
            }
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">해당 없음</option>
            <option value="ownership_dispute">
              가. 소유권 소송 등으로 상속재산이 확정되지 않았던 경우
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
        {form.underReportExclusion && (
          <CurrencyInput
            label="적용제외 사유에 해당하는 과소신고 납부세액"
            value={form.underReportExclusionAmount}
            onChange={(v) => set({ underReportExclusionAmount: v })}
            data-testid="under-report-exclusion-amount"
            hint={`과소신고한 납부세액 가운데 위 사유로 생긴 세액. 비워 두면 전부로 봅니다. 나누는 계산 방법은 법령에 없어 확인 필요입니다 (${PENALTY.UNDER_FILING}④)`}
          />
        )}
        <FieldCard
          label="수정신고일"
          field="amendedFilingDate"
          hint={`수정신고서를 낸 날. 법정신고기한이 지난 후 2년 안이면 과소신고가산세를 90~10% 감면합니다(2019.12.31. 이전 수정신고는 50·20·10%). 납부지연가산세는 감면하지 않습니다 (${AMENDMENT_48_2})`}
        >
          <DateInput value={form.amendedFilingDate} onChange={(v) => set({ amendedFilingDate: v })} />
        </FieldCard>
        <ToggleCard
          tone="rose"
          variant="chip"
          title="경정할 것을 미리 알고 수정신고"
          description={`세무조사에 착수한 것을 알았거나 과세자료 해명 통지를 받은 뒤 냈으면 감면하지 않습니다 (${AMENDMENT_48_2} · ${AMENDMENT_NOTIFIED_DECREE_29})`}
          checked={form.amendmentNotified}
          onCheckedChange={(v) => set({ amendmentNotified: v })}
        />
      </div>
    </ToggleCard>
  );
}
