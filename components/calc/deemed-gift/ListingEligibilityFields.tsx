"use client";

/**
 * §41의3·§41의5 요건 판정 입력 — 상장일·합병등기일, 상장 시장(S1), 관계·취득 경로(S2 `ListingRelationFields`), 정산기준일 사유.
 * 취득일은 모달 상단 공통 「증여·취득일」(`giftDate`)을 쓴다(D-5).
 * 정산기준일은 입력받지 않고 `deriveSettlementDate`로 보여 준다(D-4 — 엔진·검증·이관과 같은 함수).
 */
import { useMemo } from "react";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import { deriveSettlementDate } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { fiveYearDeadline } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { listingGainDateError } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { DeemedFormState } from "./shared";
import { ListingRelationFields } from "./ListingRelationFields";

interface Props {
  form: DeemedFormState;
  set: (patch: Partial<DeemedFormState>) => void;
}

/** 입력이 다 맞을 때만 정산기준일을 낸다 — 틀린 날짜로 키움 조회·힌트가 나가지 않게 */
export function listingSettlementDateFromForm(form: DeemedFormState): string | undefined {
  if (!form.lgEventDate || !form.lgSettlementKind) return undefined;
  const ev =
    form.lgSettlementKind === "three_months"
      ? undefined
      : { kind: form.lgSettlementKind, date: form.lgSettlementDate };
  if (form.giftDate && listingGainDateError(form.giftDate, form.lgEventDate, form.lgEventType, ev)) return undefined;
  if (!isRealIsoDate(form.lgEventDate) || (ev && !isRealIsoDate(ev.date))) return undefined;
  return deriveSettlementDate(form.lgEventDate, ev);
}

export function ListingEligibilityFields({ form, set }: Props) {
  const isMerger = form.lgEventType === "merger";
  const eventLabel = isMerger ? "합병등기일" : "상장일";
  const settlementDate = useMemo(() => listingSettlementDateFromForm(form), [form]);
  const fiveYearEnd = form.giftDate && isRealIsoDate(form.giftDate) ? fiveYearDeadline(form.giftDate) : undefined;

  return (
    <div
      className="space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/40 p-2 dark:bg-emerald-950/40"
      data-testid="lg-eligibility"
    >
      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        요건 판정 — {isMerger ? "5년 이내 특수관계 상장법인과 합병 (§41의5①)" : "5년 이내 유가증권·코스닥시장 상장 (§41의3①)"}
      </p>

      <div>
        <label className="mb-1 block text-sm font-medium">{eventLabel}</label>
        <DateInput value={form.lgEventDate} onChange={(v) => set({ lgEventDate: v })} data-testid="lg-event-date" />
        <p className="mt-1 text-xs text-muted-foreground">
          {isMerger
            ? "합병등기를 한 날 (§41의5② — 「상장일」을 「합병등기일」로 봄)"
            : "증권시장에서 최초로 매매거래를 시작한 날 (§41의3⑤). 코넥스에서 이전상장했으면 이전상장한 시장의 첫 매매거래일"}
          {fiveYearEnd && ` · 증여·취득일부터 5년이 되는 날 ${fiveYearEnd}`}
        </p>
      </div>

      {!isMerger && (
        <div>
          <p className="mb-1 text-sm font-medium">상장한 시장</p>
          <RadioCardGroup
            name="lg-market"
            tone="emerald"
            layout="inline"
            value={form.lgListedMarket}
            onChange={(v) => set({ lgListedMarket: v })}
            options={[
              { value: "kospi", label: "유가증권시장", testId: "lg-market-kospi" },
              { value: "kosdaq", label: "코스닥시장", testId: "lg-market-kosdaq" },
              { value: "konex", label: "코넥스시장", testId: "lg-market-konex" },
            ]}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            코넥스시장은 {GIFT.LISTING_GAIN_MARKET}의 증권시장이 아닙니다(2017.2.7. 전 상장분도 같음 — 조심2019중0344). 코넥스 뒤
            유가증권·코스닥시장으로 이전상장했다면 이전상장한 시장을 고르세요.
          </p>
        </div>
      )}

      <ListingRelationFields form={form} set={set} />

      <div>
        <p className="mb-1 text-sm font-medium">
          {eventLabel}부터 3개월 안에 주식 보유자가 사망하거나 그 주식을 증여·양도했나요? (§41의3③)
        </p>
        <RadioCardGroup
          name="lg-settlement-kind"
          tone="emerald"
          layout="inline"
          value={form.lgSettlementKind}
          onChange={(v) => set({ lgSettlementKind: v })}
          options={[
            { value: "three_months", label: "없음", testId: "lg-settlement-none" },
            { value: "death", label: "사망", testId: "lg-settlement-death" },
            { value: "gift", label: "증여", testId: "lg-settlement-gift" },
            { value: "transfer", label: "양도", testId: "lg-settlement-transfer" },
          ]}
        />
        {form.lgSettlementKind !== "" && form.lgSettlementKind !== "three_months" && (
          <div className="mt-2">
            <label className="mb-1 block text-sm font-medium">
              {form.lgSettlementKind === "death" ? "사망일" : form.lgSettlementKind === "gift" ? "증여일" : "양도일"}
            </label>
            <DateInput
              value={form.lgSettlementDate}
              onChange={(v) => set({ lgSettlementDate: v })}
              data-testid="lg-settlement-event-date"
            />
          </div>
        )}
      </div>

      <p className="text-xs font-medium text-emerald-800 dark:text-emerald-200" data-testid="lg-settlement-date-echo">
        정산기준일: {settlementDate ?? "날짜를 모두 입력하면 표시됩니다"}
        {settlementDate &&
          (form.lgSettlementKind === "three_months" ? ` (${eventLabel}부터 3개월이 되는 날)` : " (보유자 사유일)")}
      </p>
    </div>
  );
}
