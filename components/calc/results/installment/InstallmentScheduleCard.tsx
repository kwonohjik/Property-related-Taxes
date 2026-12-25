"use client";

/**
 * 연부연납 일정표 결과 카드 (상속세·증여세, 상증법 §71·§72)
 *
 * 요약 카드(허가총세액·가산금 합계·총 납부세액) + 회차별 상세 표(일자·원금·가산금·합계).
 * 결정세액에 영향을 주지 않는 투영 — 폼 입력(여부·기간·가업·미래율)을 받아
 * 순수 엔진 calcInstallmentSchedule 호출(단일 진실, dual-truth 회피).
 *
 * 설계: docs/02-design/features/inheritance-installment-payment.design.md §5.2 · §11(증여세)
 */

import { useState } from "react";
import {
  format,
  isRealIsoDate,
  localTodayAsUtc,
  parseISO,
} from "@/lib/tax-engine/utc-date";
import { filingDeadlineFrom } from "@/lib/calc/inheritance-gift-filing-deadline";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import {
  calcInstallmentSchedule,
  familyBusinessInstallmentEraBlock,
  giftMaxYears,
  inheritanceGeneralMaxYears,
  isInstallmentEligible,
  CURRENT_SURCHARGE_RATE,
  type InstallmentScheduleInput,
  type SurchargeElections,
} from "@/lib/tax-engine/credits/installment-payment";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { inheritancePayableBaseTax } from "@/lib/calc/inheritance-split-payment";
import { inheritanceDeferralPayableNotice } from "@/lib/calc/inheritance-split-payment";
import { inheritanceInstallmentCardShown } from "@/lib/calc/inheritance-split-payment";
import { inheritanceInstallmentPaymentInKindNotice } from "@/lib/calc/inheritance-split-payment";
import { inheritancePayableBaseLabel } from "@/lib/calc/inheritance-split-payment";
import { resolveInheritanceInstallmentFb } from "@/lib/calc/inheritance-installment-family-business";
import type { InstallmentFbSelection } from "@/lib/calc/inheritance-installment-family-business";
import { displayDueDate } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceNineMonthReason } from "@/lib/calc/inheritance-gift-filing-deadline";
import { inheritanceFilingMonths } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { extendedFilingDeadline } from "@/lib/calc/filing-deadline";

interface CommonProps {
  enabled: boolean;
  /** 희망 연부연납 기간(년, 문자열) */
  years: string;
  /** 미래 회차 가산율(연 %, 문자열) */
  futureRate: string;
  /** 가산율 적용 방법 부칙 선택권 (상증령 §69 부칙) */
  surchargeElections?: SurchargeElections;
  /** 연부연납 허가일(ISO, 빈 값이면 신고기한으로 본다) */
  permitDate?: string;
}

interface InheritanceProps extends CommonProps {
  taxKind?: "inheritance";
  result: InheritanceTaxResult;
  /** 상속개시일(ISO) — 신고기한 산정 (§67① 말일+6개월) */
  deathDate?: string;
  /** 거주자/비거주자 — 비거주자는 신고기한 9개월 (§67④). 외국 주소 상속인은 result.foreignAddressHeir */
  decedentType?: "resident" | "non_resident";
  /** 가업상속재산분 선택 — 「가업상속재산 포함」을 끄면 undefined */
  familyBusiness?: InstallmentFbSelection;
  /** 물납 신청액(별지9호 ㊸) — 연부연납 대상에서 뺀다 */
  paymentInKindAmount?: number;
}

interface GiftProps extends CommonProps {
  taxKind: "gift";
  /** 증여세 결정세액 (연부연납 대상) */
  finalTax: number;
  /** 증여일(ISO) — 상증령 §69 「신청일 현재」 문언 시기 구분 */
  giftDate?: string;
  /** 신고기한(ISO) — 결과 화면이 §68①(단서 포함)으로 정한 값 */
  filingDeadline?: string;
  /** 조특법 §30의6 가업승계 과세특례 적용 (§71②2호가 15년) */
  giftSpecialTreatment: boolean;
  /** 특례분과 함께 일반 과세분 세액도 있는가 (기간이 갈려 일정표를 만들지 않는다) */
  giftHasOrdinaryPortion: boolean;
}

export type InstallmentScheduleCardProps = InheritanceProps | GiftProps;

const cardWrap =
  "border border-amber-200 dark:border-amber-700 rounded-xl overflow-hidden";
const amountCell = "text-right font-mono tabular-nums whitespace-nowrap";

const filingAddressOf = (p: InheritanceProps) => ({
  decedentType: p.decedentType,
  foreignAddressHeir: p.result.foreignAddressHeir,
});

const permitDateOf = (iso: string | undefined) => (iso && isRealIsoDate(iso) ? parseISO(iso) : undefined);

/** 세목별 엔진 입력 (상속: 상속개시일·말일+6/9개월·가업분 / 증여: 증여일·주어진 신고기한·§30의6) */
function scheduleBase(props: InstallmentScheduleCardProps): {
  /** §71① 2천만원 초과를 재는 납부세액 (물납 신청액을 빼기 전) */
  payable: number;
  /** 납부세액의 뜻 — 「결정세액」 또는 상속 징수유예 차감 시 「납부세액(결정세액 − 문화유산 징수유예)」 */
  baseLabel: string;
  /** 연부연납 대상의 뜻 — 물납 신청액을 뺐으면 그 식 */
  targetLabel: string;
  /** 일정표를 만들지 않는 사유 (가업상속재산분) */
  blockedReason?: string;
  /** 일정표 주석에 더할 고지 */
  notices: string[];
  /** 상속 §74 징수유예를 기준에서 뺐을 때 고지 1줄 */
  deferralNotice?: string;
  maxYearsLabel: string;
  stepLabel: string;
  input: Omit<InstallmentScheduleInput, "requestedYears" | "futureSurchargeRate" | "surchargeElections" | "permitDate" | "today">;
} {
  if (props.taxKind === "gift") {
    // 신고기한 미확정(증여일 미입력)이면 오늘 기준 §68① — 상속 카드와 같은 대체
    const eventDate = props.giftDate && isRealIsoDate(props.giftDate) ? parseISO(props.giftDate) : localTodayAsUtc();
    const filingDeadline =
      props.filingDeadline && isRealIsoDate(props.filingDeadline)
        ? parseISO(props.filingDeadline)
        : filingDeadlineFrom(eventDate, 3);
    const max = giftMaxYears(filingDeadline, props.giftSpecialTreatment, props.enabled ? permitDateOf(props.permitDate) : undefined);
    return {
      payable: props.finalTax,
      baseLabel: "결정세액",
      targetLabel: "결정세액",
      notices: [],
      maxYearsLabel: props.giftSpecialTreatment && max === 15 ? "가업승계 과세특례 15년" : `${max}년`,
      stepLabel: "4단계(공제·세액공제)",
      input: {
        taxKind: "gift",
        finalTax: props.finalTax,
        eventDate,
        filingDeadline,
        giftSpecialTreatment: props.giftSpecialTreatment,
        giftHasOrdinaryPortion: props.giftHasOrdinaryPortion,
      },
    };
  }
  const { result } = props;
  // 상속개시일 — §71② 기간 상한 시기 구분(2022.1.1.). 미입력이면 오늘(신고기한 산정과 같은 기준)
  const eventDate = props.deathDate ? parseISO(props.deathDate) : localTodayAsUtc();
  const generalMaxYears = inheritanceGeneralMaxYears(eventDate);
  // 신고기한 = 상속개시일이 속하는 달의 말일부터 6개월 / 9개월(비거주자·외국 주소 상속인, §67④) — 2009.1.1. 전 개시는 상속개시일부터(`filingDeadlineFrom`)
  const filingMonths = inheritanceFilingMonths(filingAddressOf(props));
  const fb = resolveInheritanceInstallmentFb(props.familyBusiness, result, eventDate);
  const useFb = fb.kind === "applied";
  // 연부연납 대상 = 결정세액 − §74 징수유예(상증법 §70①1호 — 분납·물납과 같은 헬퍼). §71① 「납부세액」 정의는 확인 필요(고지)
  const payable = inheritancePayableBaseTax(result);
  const hasDeferral = (result.culturalHeritageDeferredTax ?? 0) > 0;
  const baseLabel = hasDeferral ? "납부세액(결정세액 − 문화유산 징수유예)" : "결정세액";
  const paymentInKind = props.paymentInKindAmount ?? 0;
  const inKindOpts = { paymentInKindRequested: paymentInKind };
  const notices = [
    ...(paymentInKind > 0 ? [inheritanceInstallmentPaymentInKindNotice(paymentInKind)] : []),
    ...(fb.kind !== "blocked" && fb.notice ? [fb.notice] : []),
  ];
  return {
    payable,
    baseLabel,
    targetLabel: paymentInKind > 0 ? (inheritancePayableBaseLabel(result, inKindOpts) ?? baseLabel) : baseLabel,
    blockedReason: fb.kind === "blocked" ? fb.reason : undefined,
    notices,
    deferralNotice: hasDeferral ? inheritanceDeferralPayableNotice("installment", { familyBusiness: useFb }) : undefined,
    maxYearsLabel: `일반 ${generalMaxYears}년${familyBusinessInstallmentEraBlock(eventDate) ? "" : " / 가업상속 20년"}`,
    stepLabel: "5단계(공제·세액공제) 하단",
    input: {
      finalTax: inheritancePayableBaseTax(result, inKindOpts),
      payableTax: payable,
      eventDate,
      filingDeadline: filingDeadlineFrom(eventDate, filingMonths),
      familyBusiness: fb.kind === "applied" ? fb.input : undefined,
    },
  };
}

export function InstallmentScheduleCard(props: InstallmentScheduleCardProps) {
  const { enabled, years, futureRate, surchargeElections, permitDate } = props;
  const nineMonthReason =
    props.taxKind === "gift" ? undefined : inheritanceNineMonthReason(props.deathDate, filingAddressOf(props));
  // 기본 접힘 — 다른 섹션(상장주식 평가조서 등)과 통일. 인쇄 시 CSS 자동 펼침.
  const [open, setOpen] = useState(false);

  const base = scheduleBase(props);
  const finalTax = base.payable;

  // 상속: 그릴지 여부는 결과뷰 인쇄 선택 등록(installment-guide)과 같은 술어로 정한다(RO2612 별건 4 — drift 방지)
  if (props.taxKind !== "gift" && !inheritanceInstallmentCardShown(props.result, enabled)) return null;

  // 부적격(2천만원 이하)이면 표시 안 함 — 단 상속 연부연납을 켰는데 §74 징수유예를 뺀 납부세액 때문에 대상이 아니면
  // 사유를 알린다(분납 카드도 연부연납 ON이면 숨겨져 아무 카드도 안 보이는 것을 막는다). 증여는 deferralNotice가 없다
  if (!isInstallmentEligible(finalTax)) {
    if (!base.deferralNotice) return null;
    return (
      <ToneCard tone="amber" title="연부연납 (상증법 §71)">
        <p className="text-xs" data-testid="installment-deferral-ineligible">
          {base.baseLabel} {formatKRW(finalTax)}이 2천만원 이하라 연부연납 대상이 아닙니다. 연부연납 신청을 끄면 분납
          (상증법 §70②) 안내를 볼 수 있습니다.
        </p>
        <p className="mt-1 text-caption">※ {base.deferralNotice}</p>
      </ToneCard>
    );
  }

  // ── 미신청: 적격 안내 요약만 ──────────────────────────────────────
  if (!enabled) {
    return (
      <div className={cardWrap} data-testid="installment-schedule-guide">
        <div className="bg-amber-50 dark:bg-amber-900/20 px-4 py-3">
          <h4 className="text-sm font-medium text-amber-800 dark:text-amber-200">
            연부연납 안내 (상증법 §71)
          </h4>
          <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-400">
            {base.baseLabel} 2천만원 초과 — 분할납부 신청 가능 ({base.maxYearsLabel})
          </p>
        </div>
        <div className="p-3 text-xs text-gray-600 dark:text-gray-300">
          {base.stepLabel}에서 <b>연부연납 신청</b>을 켜면 회차별 납부
          일정표(일자·원금·가산금·합계)가 여기에 표시됩니다.
          {base.deferralNotice && (
            <p className="mt-1 text-caption" data-testid="installment-deferral-notice">※ {base.deferralNotice}</p>
          )}
        </div>
      </div>
    );
  }

  // ── 신청: 일정표 계산 ─────────────────────────────────────────────
  const reqYears = parseInt(years, 10) || 5;
  // 0도 입력값이다(0%로 계산) — 빈칸·숫자 아님만 현행 가산율로 대신한다
  const parsedRate = parseFloat(futureRate);
  const futureRatePercent = Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : CURRENT_SURCHARGE_RATE * 100;

  const schedule = calcInstallmentSchedule({
    ...base.input,
    permitDate: permitDateOf(permitDate),
    requestedYears: reqYears,
    futureSurchargeRate: futureRatePercent / 100,
    surchargeElections,
    today: new Date(),
  });
  const useFb = base.input.familyBusiness !== undefined;

  // 일정표를 만들지 않는 경우(2023.1.1. 전 상속개시 가업상속재산분 · 증여 특례분+일반분 혼합 · 2010.4.1. 전 신청분 ·
  // 회분 1천만원 요건을 채울 기간이 없는 경우 등) — 사유만 안내
  const unsupportedReason = base.blockedReason ?? schedule.unsupportedReason;
  if (unsupportedReason) {
    return (
      <ToneCard tone="amber" title="연부연납 일정표 (상증법 §71·§72)">
        <p className="text-xs" data-testid="installment-schedule-unsupported">
          {unsupportedReason}
        </p>
        {/* 사유에 적힌 대상 금액이 어떻게 나왔는지 — 가업분 때문에 막은 경우는 금액을 적지 않는다 */}
        {!base.blockedReason &&
          [base.deferralNotice, ...base.notices].map(
            (n) => n && <p key={n} className="mt-1 text-caption">※ {n}</p>,
          )}
      </ToneCard>
    );
  }

  const immediate = schedule.rows
    .filter((r) => r.installmentNo === 0)
    .reduce((s, r) => s + r.principal, 0);

  // 0회 납부기한 = 신고기한 — 토요일·일요일·공휴일이면 국세기본법 §5①로 늘어난 날(㊺ 주석과 같은 표시)
  const filingIso = format(base.input.filingDeadline, "yyyy-MM-dd");
  const filingExtended = extendedFilingDeadline(filingIso) !== filingIso;

  const segLabel = (seg: "general" | "family_business") =>
    seg === "family_business" ? "가업" : "일반";

  return (
    <section
      className="border border-border rounded-xl overflow-hidden"
      data-testid="installment-schedule-card"
    >
      {/* 헤더 — 다른 섹션(상장주식 평가조서 등)과 통일된 접힘/펼침 */}
      <div className="px-4 py-3 bg-muted/30 flex items-center justify-between gap-2">
        <h4 className="text-sm font-medium">
          연부연납 일정표 (상증법 §71·§72)
        </h4>
        <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
      </div>

      <div className={open ? "block" : "hidden print:block"}>
      {/* 부제 */}
      <p className="px-4 pt-3 text-xs text-muted-foreground">
        신고기한 즉납 1회 + 매년 분할납부 — 가산율 적용 방법은 아래 ※ 참고
        {schedule.autoShortened && (
          <span className="ml-1 rounded bg-amber-200 px-1.5 py-0.5 font-medium text-amber-800 dark:bg-amber-800/40 dark:text-amber-200">
            §71② 단서로 {useFb ? "일반분 " : ""}{schedule.appliedYears}년 적용(희망 {reqYears}년)
          </span>
        )}
      </p>

      {/* 요약 */}
      <div className="space-y-1.5 border-b border-border p-3 text-xs text-gray-700 dark:text-gray-200">
        <div className="flex justify-between">
          <span>연부연납 대상 ({base.targetLabel})</span>
          <span className={amountCell} data-testid="installment-target-amount">{formatKRW(schedule.totalPrincipal)}</span>
        </div>
        <div className="flex justify-between">
          <span>허가 즉시 납부 (신고기한)</span>
          <span className={amountCell}>{formatKRW(immediate)}</span>
        </div>
        <div className="flex justify-between">
          <span>연부연납 허가 총세액</span>
          <span className={amountCell}>{formatKRW(schedule.deferredTotal)}</span>
        </div>
        <div className="flex justify-between">
          <span>가산금 합계</span>
          <span className={amountCell}>{formatKRW(schedule.totalSurcharge)}</span>
        </div>
        <div className="flex justify-between font-semibold text-amber-800 dark:text-amber-200">
          <span>총 납부세액</span>
          <span className={amountCell}>{formatKRW(schedule.grandTotal)}</span>
        </div>
      </div>

      {/* 회차별 상세 표 */}
      <div className="overflow-x-auto p-3">
        <table className="w-full text-xs" data-testid="installment-schedule-table">
          <thead>
            <tr className="border-b border-gray-300 text-gray-600 dark:border-gray-600 dark:text-gray-400">
              <th className="py-1.5 px-2 text-center">회차</th>
              <th className="py-1.5 px-2 text-left">납부일자</th>
              {useFb && <th className="py-1.5 px-2 text-center">구분</th>}
              <th className="py-1.5 px-2 text-right">납부원금</th>
              <th className="py-1.5 px-2 text-right">가산금</th>
              <th className="py-1.5 px-2 text-right">합계세액</th>
            </tr>
          </thead>
          <tbody>
            {schedule.rows.map((row, i) => (
              <tr
                key={`${row.installmentNo}-${row.segment}-${i}`}
                className="border-b border-gray-100 dark:border-gray-800"
              >
                <td className="py-1.5 px-2 text-center tabular-nums">
                  {row.installmentNo}
                  {row.installmentNo === 0 && (
                    <span className="ml-1 text-micro text-amber-700 dark:text-amber-400">즉납</span>
                  )}
                </td>
                <td className="py-1.5 px-2 text-left tabular-nums">
                  {row.installmentNo === 0 ? extendedFilingDeadline(filingIso) : format(row.dueDate, "yyyy-MM-dd")}
                </td>
                {useFb && (
                  <td className="py-1.5 px-2 text-center text-micro text-gray-600 dark:text-gray-400">
                    {segLabel(row.segment)}
                  </td>
                )}
                <td className={`py-1.5 px-2 ${amountCell}`}>
                  {formatKRW(row.principal)}
                </td>
                <td className={`py-1.5 px-2 ${amountCell}`}>
                  {formatKRW(row.surcharge)}
                </td>
                <td className={`py-1.5 px-2 ${amountCell} font-medium`}>
                  {formatKRW(row.total)}
                </td>
              </tr>
            ))}
            {/* 합계행 */}
            <tr className="border-t-2 border-gray-300 font-semibold dark:border-gray-600">
              <td className="py-1.5 px-2 text-center" colSpan={useFb ? 3 : 2}>
                합계
              </td>
              <td className={`py-1.5 px-2 ${amountCell}`}>
                {formatKRW(schedule.totalPrincipal)}
              </td>
              <td className={`py-1.5 px-2 ${amountCell}`}>
                {formatKRW(schedule.totalSurcharge)}
              </td>
              <td className={`py-1.5 px-2 ${amountCell}`}>
                {formatKRW(schedule.grandTotal)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* 주석 */}
      <div className="space-y-1 border-t border-border p-3 text-caption text-muted-foreground">
        {base.deferralNotice && <p data-testid="installment-deferral-notice">※ {base.deferralNotice}</p>}
        {nineMonthReason && <p>※ 신고기한은 {nineMonthReason}로 산정했습니다.</p>}
        {base.notices.map((n) => (
          <p key={n}>※ {n}</p>
        ))}
        {filingExtended && (
          <p>
            ※ 신고기한 {displayDueDate(filingIso)}. 1회차 가산금은 연장 전 신고기한의 다음 날부터 셌습니다 — 연장된
            날의 다음 날부터 세는지는 확인이 필요합니다(상증법 §72 1호).
          </p>
        )}
        {schedule.notes.map((n, i) => (
          <p key={i}>※ {n}</p>
        ))}
        <p>
          ※ 가산율은 국기령 §43의3② 이자율(고시 연혁)이며, 미래 회차는 입력 가산율 연{" "}
          {futureRatePercent}%를 가정합니다. 실제 세액은 관할 세무서·세무사 확인을 권장합니다.
        </p>
      </div>
      </div>
    </section>
  );
}
