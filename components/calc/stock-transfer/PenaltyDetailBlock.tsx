"use client";

/**
 * 가산세 상세 입력 — 두 블록으로 갈라져 있다
 *
 * · `PenaltyDetailBlock`        — §47조의2①(무신고)·§47조의3①(과소신고) **기준금액 차감 항목** (신고 위반 게이트 **안**)
 * · `LatePaymentPenaltyBlock`   — §47조의4 **납부지연 3필드**   (게이트 **밖**)
 *
 * ## 왜 이 칸들이 필요한가 (국세기본법)
 *
 * · **§47조의3①**(무신고는 §47조의2① «무신고납부세액») — 가산세 base 는 「과소신고한 **납부세액**」이다. 산출세액 전액이 아니라
 *   **당초 신고한 납부세액·기납부세액·이자상당가산액을 뺀** 금액이다. 이 칸이 없던 동안에는
 *   전액에 세율을 곱해 **납세자에게 불리**했다.
 * · **§47조의4①1호** — 납부지연가산세 = 미납세액 × 경과일수 × 1일 10만분의 22
 *   (국기령 §27조의4①). 경과일수는 **법정납부기한 다음 날**부터 센다.
 *   이쪽은 §47조의2·§47조의3을 **요건으로 하지 않아** 게이트를 함께 쓰면 안 된다.
 *
 * 계산 엔진은 부동산 양도세와 **같은 모듈**을 쓴다(`lib/tax-engine/transfer-tax-penalty.ts`) —
 * 가산세는 국세기본법 규정이라 세목을 가리지 않는다.
 */

import { useState } from "react";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import { LATE_PAYMENT_DATE_HINT, latePaymentPeriodNotice } from "@/lib/tax-engine/late-payment-period";
import { stockFormPreliminaryDeadline } from "@/lib/calc/stock-form-deadline";
import { displayDueDate } from "@/lib/calc/inheritance-gift-filing-deadline";

export function PenaltyDetailBlock({
  form,
  onChange,
}: {
  form: StockTransferFormData;
  onChange: (d: Partial<StockTransferFormData>) => void;
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  return (
    <div className="space-y-3">
      {/*
        V-16 — 이 블록은 신고 위반을 선언하면 **무신고·과소신고 모두**에서 뜬다. 머리글이 §47조의3①·«과소신고납부세액등»으로 고정돼 있어
        무신고 사용자에게 틀린 조문·용어를 보였다. 무신고의 기준은 국세기본법 §47조의2①의 «그 신고로 납부하여야 할 세액(가산세와 가산하여
        납부하는 이자 상당 가산액은 제외) = 무신고납부세액»이다. 계산은 같다(엔진이 두 경우 같은 base 산식을 쓴다 — V-15).
      */}
      {form.filingViolation === "non_report" ? (
        <SectionHeader
          title="가산세 기준금액 (무신고납부세액)"
          description="국세기본법 §47조의2① — 산출세액 전액이 아니라 «그 신고로 납부하여야 할 세액»(가산세·이자상당가산액 제외)이 기준이며, 여기서 뺀 금액에 세율을 곱합니다"
        />
      ) : (
        <SectionHeader
          title="가산세 기준금액 (과소신고납부세액등)"
          description="국세기본법 §47조의3① — 산출세액 전액이 아니라 여기서 뺀 금액에 세율을 곱합니다"
        />
      )}

      {/*
        당초 신고세액은 **과소신고에만** 있는 개념이다 — 무신고는 애초에 신고한 세액이 없다.
        무신고로 바꿀 때 값을 지우는 것은 Step3 의 onChange 가 한다(stale 값이 base 를 줄여
        가산세를 과소산정하는 것을 막는다).
      */}
      {form.filingViolation === "under_report" && (
        <CurrencyInput
          label="당초 신고세액"
          value={form.originalFiledTax}
          onChange={(v) => onChange({ originalFiledTax: v })}
          hint="최초 신고서에 적어 낸 납부세액"
        />
      )}

      <CurrencyInput
        label="기납부세액"
        value={form.priorPaidTax}
        onChange={(v) => onChange({ priorPaidTax: v })}
        hint="예정신고 시 이미 납부한 세액"
      />
      {/*
        V-13 — 이 칸은 §111③ 확정신고 정산의 «기납부 양도소득세»와 **다른 입력 축**이다(`stock-transfer-tax-schema.ts`
        의 `preliminaryPaidTax` 주석 참조). 정산 칸에만 넣고 여기를 비우면 정산은 기납부를 반영하는데 가산세 기준금액은
        결정세액 전액이 된다. 계산·전송은 건드리지 않고 관계만 알린다(계획서 stock-penalty-base-unit-v13.plan.md Q-1 a).
      */}
      <p data-testid="stock-penalty-prior-paid-hint" className="text-caption text-muted-foreground">
        가산세 기준금액은 «그 신고로 납부할 세액»입니다(국세기본법 §47조의2①·§47조의3①). 확정신고라면 확정신고
        정산(§111③)의 «기납부 양도소득세»에 넣은 값과 같은 금액을, 예정신고를 이미 신고한 양도소득금액과 합산하여
        내는 경우(소득세법 §107②)에는 이미 신고한 예정신고 산출세액을 넣으세요. 이 칸은 정산 칸과 이어져 있지
        않으며, 비워 두면 기준금액은 결정세액 전액입니다.
      </p>

      {/*
        §47조의3①1호는 「**가목 + 나목을 합한** 금액」이다 —
          가. **부정행위로 인한** 과소신고납부세액등 × 40%(역외 60%)
          나. (과소신고납부세액등 − 부정행위분) × 10%
        전액이 부정행위분이 아니면 나머지는 10%다. 비워 두면 **전액을 부정행위분**으로 본다.

        ⚠️ 무신고(§47조의2①)에는 이 분해가 없다 — 「비율을 곱한 금액」이라 각 목이 없다.
           그래서 과소신고일 때만 묻는다.
      */}
      {form.filingViolation === "under_report" && form.isFraudulent && (
        <CurrencyInput
          label="부정행위로 인한 과소신고분"
          value={form.fraudulentPortion}
          onChange={(v) => onChange({ fraudulentPortion: v })}
          hint="비워 두면 과소신고분 전액을 부정행위로 봅니다. 일부만 부정행위라면 그 금액을 입력하세요 — 나머지는 10%가 적용됩니다 (국세기본법 §47조의3①1호 나목)."
        />
      )}

      <div>
        <button
          type="button"
          onClick={() => setShowAdvanced((p) => !p)}
          aria-expanded={showAdvanced}
          className={expandToggleClass("slate")}
        >
          {expandToggleLabel(showAdvanced)} · 고급 설정 (이자상당가산액)
        </button>
        {showAdvanced && (
          <div className="mt-2">
            <CurrencyInput
              label="이자상당가산액"
              value={form.interestSurcharge}
              onChange={(v) => onChange({ interestSurcharge: v })}
              hint="세법에 따라 가산하여 납부하는 이자상당액 — 가산세 기준금액에서 제외 (국세기본법 §47조의2①·§47조의3①)"
            />
          </div>
        )}
      </div>

      {/* 감면 배제 선언 — 계산 순서(기준금액 → 세율 → 감면)대로 기준금액 칸 다음. 감면율은 입력받지 않는다 */}
      {form.filingViolation === "non_report" && (
        <>
          <ToggleCard
            checked={form.lateFilingNotified}
            onCheckedChange={(v) => onChange({ lateFilingNotified: v })}
            title="결정할 것을 미리 알고 신고"
            description="과세표준과 세액을 결정할 것을 미리 알고 기한 후 신고를 했으면 켜세요. 국세기본법 §48②2호·3호라목의 감면을 적용하지 않습니다."
            tone="rose"
          />
          <p className="text-caption text-muted-foreground">
            {form.marketType === "foreign_stock"
              ? "감면율은 신고일과 확정신고기한으로 정합니다."
              : "감면율은 신고일, 예정신고기한, 확정신고기한으로 정합니다."}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * 납부지연가산세 입력 — **신고 위반 게이트 밖**에 둔다.
 *
 * 🔑 국세기본법 §47조의4①1호는 「법정납부기한까지 납부하지 아니하거나 적게 납부한 경우」로
 *    §47조의2(무신고)·§47조의3(과소신고)을 **요건으로 하지 않는다**. 기한 내에 정확히
 *    신고하고 납부만 늦은 사안이 가장 흔한데, 종전에는 이 세 칸이 신고 위반 게이트 안에만
 *    있어 **입력할 방법이 아예 없었다**. 반대로 축을 되돌리면 화면에서 칸은 사라지는데
 *    ④는 게이트 없이 전송하고 엔진도 `filingViolation`을 읽지 않으므로 **세액만 남아**
 *    정정할 화면이 없었다.
 *
 * 부동산 정본도 같은 배치다 — `app/calc/transfer-tax/steps/Step6.tsx`가 이 블록을
 * 신고 위반 분기 **밖 형제**로 둔다.
 */
/**
 * 「법정납부기한」 hint — 🔴 G-25.
 *
 * 종전 문구는 주식에도 「양도일이 속한 **달**의 말일부터 2개월」을 제시했는데, 그것은
 * 「소득세법」 §105①**1호**(부동산·기타자산)의 기한이다. 주식(§94①3호 가·나목)은
 * §105①**2호**로 「반기의 말일부터 2개월」이고, 국외주식(같은 항 3호다목)은 §105① 본문
 * 괄호로 **예정신고 대상에서 제외**된다. 같은 화면 §4 섹션은 처음부터 옳게 표시하고 있었으므로
 * 사용자는 한 화면에서 서로 다른 두 기한을 보고 있었다.
 *
 * ⇒ **규칙을 다시 서술하지 않고 §4의 기한 상자·감면 판정과 같은 leaf로 날짜를 그대로 보여 준다**
 *   (`stockFormPreliminaryDeadline`). 문구를 두 벌로 적으면 드리프트가 다시 생기고, 같은 화면에
 *   같은 조문 설명이 두 번 나오기만 한다.
 */
function paymentDeadlineHint(form: StockTransferFormData): string {
  const suffix = "④ 신고 유형에서 고른 신고의 기한을 입력하세요";
  const preliminary = stockFormPreliminaryDeadline(form)?.deadline;
  if (preliminary) return `예정신고 기한 ${displayDueDate(preliminary)} · 확정신고 기한은 다음 해 5월 31일 — ${suffix}`;
  return `확정신고 기한은 다음 해 5월 31일 — ${suffix}`;
}

export function LatePaymentPenaltyBlock({
  form,
  onChange,
}: {
  form: StockTransferFormData;
  onChange: (d: Partial<StockTransferFormData>) => void;
}) {
  return (
    <div className="space-y-3">
      <SectionHeader
        title="납부지연가산세"
        description="국세기본법 §47조의4①1호 · 국기령 §27조의4① 1일 10만분의 22 — 신고 위반과 무관하게 적용됩니다"
      />

      <CurrencyInput
        label="미납·과소납부세액"
        value={form.unpaidTax}
        onChange={(v) => onChange({ unpaidTax: v })}
        hint="납부하지 않았거나 모자라게 납부한 세액. 0이면 납부지연가산세를 계산하지 않습니다"
      />

      <FieldCard
        label="법정납부기한"
        hint={paymentDeadlineHint(form)}
      >
        <DateInput
          value={form.paymentDeadline}
          onChange={(v) => onChange({ paymentDeadline: v })}
        />
      </FieldCard>

      <FieldCard
        label="실제 납부일"
        hint={LATE_PAYMENT_DATE_HINT}
        warning={latePaymentPeriodNotice(form.paymentDeadline, form.actualPaymentDate)}
      >
        <DateInput
          value={form.actualPaymentDate}
          onChange={(v) => onChange({ actualPaymentDate: v })}
        />
      </FieldCard>
    </div>
  );
}
