"use client";

/**
 * 물납 입력 섹션 (상속세 마법사 Step4 끝, 상증법 §73)
 *
 * 결정세액 미영향 납부방법 투영. 결과 화면에서 calcPaymentInKindAssessment로
 * 요건 충족·허용한도·충당순서를 계산·표시한다. 연부연납과 병행 가능(독립 토글).
 * 자동 집계(부동산·주식·금융)는 평가액(result)이 필요하므로 결과 카드에서 표시.
 * 설계: docs/02-design/features/inheritance-payment-in-kind.ui.design.md §2
 */

import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import {
  acceptanceStockShares,
  resolveAcceptanceEra,
} from "@/lib/tax-engine/credits/payment-in-kind-acceptance";
import { resolveActiveUnlistedValuation } from "@/lib/calc/unlisted-valuation-mode";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import type { FormState, FormSet } from "./shared";
import { PaymentInKindCapitalChangeFields } from "./PaymentInKindCapitalChangeFields";

/** 하락 사유 토글 설명 — 신청일 시기별 3호 문언 */
function declineReasonDescription(applicationDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(applicationDate)) {
    return "물납 신청일을 넣으면 그 시기의 하락 사유가 표시됩니다.";
  }
  switch (resolveAcceptanceEra(applicationDate)) {
    case "pre2003":
      return "2002. 12. 31. 이전 신청분은 하락해도 평가기준일 가액으로 수납합니다(하락 재평가 규정 시행 전).";
    case "rate50":
      return "2020. 2. 10. 이전 신청분 — 발행 법인이 주요 재산을 처분하는 등 상속인의 부실 경영으로 하락한 경우. 부실 경영 여부와 관계없이 주요 재산 처분·사업부 양도·폐지로 판단하고, 자산·업종 변동 없이 시세만 떨어진 경우는 해당하지 않습니다(국세청 서일46014-10196).";
    case "rate30":
      return `2020. 2. 11. 이후 신청분 — 정당한 사유 없이 발행 회사의 합병·분할, 주요 재산 처분, 배당금 증가(직전 사업연도 대비) 등으로 하락한 경우. 시세만 떨어진 경우는 해당하지 않으며, 사유가 생기면 물납허가 전에 수납가액 재평가를 신청해야 합니다(${TAX_CREDIT.PAYMENT_IN_KIND_REVALUATION_REQUEST}).`;
  }
}

/** 유가증권 수납가액 (상증령 §75①1호·3호) — 물납 토글 안의 하위 토글 */
function SecuritiesAcceptanceFields({ form, set }: { form: FormState; set: FormSet }) {
  const options = [...form.estateItems, ...form.stockItems]
    .map((item) => ({ item, shares: acceptanceStockShares(resolveActiveUnlistedValuation(item)) }))
    .filter((o) => o.shares > 0)
    .map(({ item, shares }) => ({
      value: item.id,
      label: `${item.name || "이름 없는 주식"} (${shares.toLocaleString("ko-KR")}주)`,
    }));
  return (
    <ToggleCard
      lawLinks="상증법 시행령"
      tone="sky"
      size="sm"
      title="유가증권 수납가액 계산 (상증령 §75①1호·3호)"
      description="상속개시 후 증자·감자가 있었거나 물납허가통지서 발송일 전일까지 주가가 크게 떨어진 경우의 수납가액과 물납할 주식 수를 결과 화면에 표시합니다."
      checked={form.paymentInKindSecEnabled}
      onCheckedChange={(v) => set({ paymentInKindSecEnabled: v })}
      data-testid="pik-sec-toggle"
    >
      <div className="space-y-3 pt-1">
        <FieldCard
          label="물납 신청 종목"
          hint="물납에 충당할 수 있는 주식(비상장주식, 최초 상장 후 처분이 제한된 상장주식) 중 주식 수를 입력한 재산만 고를 수 있습니다."
        >
          {options.length > 0 ? (
            <RadioCardGroup
              name="paymentInKindSecItemId"
              tone="sky"
              options={options}
              value={form.paymentInKindSecItemId}
              onChange={(v) => set({ paymentInKindSecItemId: v })}
            />
          ) : (
            <p className="text-caption text-gray-600 dark:text-gray-400" data-testid="pik-sec-no-stock">
              고를 수 있는 주식이 없습니다 — 상속재산에 비상장주식(소유 주식 수)이나 처분이 제한된 상장주식(주식 수)을 먼저 입력하세요. 그 밖의 상장주식의 수납가액은 계산하지 않으니 이 계산을 끄세요.
            </p>
          )}
        </FieldCard>
        <PaymentInKindCapitalChangeFields form={form} set={set} />
        <FieldCard
          label="물납허가통지서 발송일 전일 1주당 평가액"
          hint="발송일 전일 현재 상속세를 결정할 때와 같은 방법(시가 또는 보충적 평가)으로 평가한 1주당 가액(원)."
        >
          <CurrencyInput
            label="물납허가통지서 발송일 전일 1주당 평가액"
            hideLabel
            value={form.paymentInKindSecNoticeUnitValue}
            onChange={(v) => set({ paymentInKindSecNoticeUnitValue: v })}
          />
        </FieldCard>
        <ToggleCard
          tone="sky"
          size="sm"
          title="하락 사유에 해당"
          description={declineReasonDescription(form.paymentInKindApplicationDate)}
          checked={form.paymentInKindSecDeclineReason}
          onCheckedChange={(v) => set({ paymentInKindSecDeclineReason: v })}
          data-testid="pik-sec-decline-reason"
        />
        <FieldCard
          label="물납 신청 주식 외 상속받은 다른 재산 가액"
          hint="물납 신청 주식을 뺀 상속재산(부동산·예금 등) 가액. 발송일 전일 평가액이 물납신청세액에 모자랄 때 이 금액을 더해도 모자라면 그 부족분만 가산합니다(§75①3호 후단). 다른 재산이 없으면 0을 입력하세요."
        >
          <CurrencyInput
            label="물납 신청 주식 외 상속받은 다른 재산 가액"
            hideLabel
            value={form.paymentInKindSecOtherEstateValue}
            onChange={(v) => set({ paymentInKindSecOtherEstateValue: v })}
          />
        </FieldCard>
      </div>
    </ToggleCard>
  );
}

export function PaymentInKindInputSection({
  form,
  set,
}: {
  form: FormState;
  set: FormSet;
}) {
  return (
    <ToggleCard
      lawLinks="상증법"
      tone="sky"
      title="물납 신청 (상증법 §73)"
      description="부동산·유가증권이 상속재산의 1/2 초과 + 납부세액 2천만원 초과 + 납부세액이 금융재산 초과 시 신청 가능(2016. 1. 1. 전 신청분은 요건이 다릅니다). 결과 화면에 요건 충족·허용한도·충당순서가 표시됩니다."
      checked={form.paymentInKindEnabled}
      onCheckedChange={(v) => set({ paymentInKindEnabled: v })}
    >
      <div className="space-y-3 pt-1">
        <FieldCard
          label="물납 신청일"
          hint="요건·한도와 수납가액의 하락 기준을 신청일의 규정으로 정합니다. 비워두면 신고기한(기한 후 신고면 그 신고일)에 신청한 것으로 보고, 무신고면 현행 규정으로 계산합니다."
        >
          <DateInput
            value={form.paymentInKindApplicationDate}
            onChange={(v) => set({ paymentInKindApplicationDate: v })}
            data-testid="pik-application-date"
          />
        </FieldCard>
        <FieldCard
          label="처음부터 부적당한 재산"
          hint="상속개시 때부터 저당권 등이 설정되었거나 공유인 부동산, 폐업·결손 법인의 유가증권처럼 관리·처분이 부적당한 재산의 가액(상증령 §71). 절반 판정과 물납 한도에서 모두 뺍니다. 물납 재산에 들지 않는 비상장주식은 적지 않습니다."
        >
          <CurrencyInput
            label="처음부터 부적당한 재산"
            hideLabel
            value={form.paymentInKindIneligibleAmount}
            onChange={(v) => set({ paymentInKindIneligibleAmount: v })}
          />
        </FieldCard>
        <FieldCard
          label="상속 뒤에 부적당해진 재산"
          hint="상속개시 뒤 물납 신청 전까지 정당한 사유 없이 팔거나 증여하는 등으로 부적당해진 재산의 가액(상증령 §73③). 물납 한도에서만 빼고 절반 판정에서는 빼지 않습니다. 비워두면 0."
        >
          <CurrencyInput
            label="상속 뒤에 부적당해진 재산"
            hideLabel
            value={form.paymentInKindLaterIneligibleAmount}
            onChange={(v) => set({ paymentInKindLaterIneligibleAmount: v })}
          />
        </FieldCard>
        <FieldCard
          label="희망 물납액"
          hint="비워두면 결과 화면에서 허용한도로 안내합니다. 별지 제9호서식 물납란 = 희망액과 허용한도 중 작은 금액."
        >
          <CurrencyInput
            label="희망 물납액"
            hideLabel
            value={form.paymentInKindRequestedAmount}
            onChange={(v) => set({ paymentInKindRequestedAmount: v })}
          />
        </FieldCard>
        <SecuritiesAcceptanceFields form={form} set={set} />
      </div>
    </ToggleCard>
  );
}
