"use client";

/**
 * GiftTaxResultViewHelpers — GiftTaxResultView 분리 헬퍼 컴포넌트 (800줄 정책)
 *
 * Row, LawBadge, InstallmentGuide — GiftTaxResultView.tsx에서 추출.
 */

import { CURRENT_SURCHARGE_RATE } from "@/lib/tax-engine/data/installment-surcharge-rates";
import { calcInstallmentPayment } from "@/lib/tax-engine/credits/installment-payment";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { ReactNode } from "react";

export function Row({
  label,
  value,
  sub = false,
  highlight = false,
  deduction = false,
}: {
  label: ReactNode;
  value: string;
  sub?: boolean;
  highlight?: boolean;
  deduction?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between px-4 py-2.5 ${
        highlight ? "bg-muted/50 font-semibold" : ""
      } ${sub ? "pl-7" : ""}`}
    >
      <span className={sub ? "text-xs text-muted-foreground" : "text-sm"}>{label}</span>
      <span className={`font-mono text-sm ${deduction ? "text-blue-700 dark:text-blue-400" : ""}`}>
        {value}
      </span>
    </div>
  );
}

export function LawBadge({ law }: { law: string }) {
  return (
    <span className="inline-block text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300 mr-1 mb-1">
      {law}
    </span>
  );
}

export function InstallmentGuide({
  finalTax,
  specialTreatmentSuccession = false,
}: {
  finalTax: number;
  /** 조특법 §30의6 가업승계 특례 증여 — §71②2호가 최대 15년 (M-3) */
  specialTreatmentSuccession?: boolean;
}) {
  const result = calcInstallmentPayment({
    finalTax,
    giftSpecialTreatment: specialTreatmentSuccession,
  });
  if (!result.eligible) return null;
  const maxYearsLabel = specialTreatmentSuccession ? 15 : 5;

  return (
    <div className="border border-amber-200 dark:border-amber-700 rounded-xl overflow-hidden">
      <div className="bg-amber-50 dark:bg-amber-900/20 px-4 py-3">
        <h4 className="text-sm font-semibold text-amber-800 dark:text-amber-200">
          연부연납 안내 (상증법 §71)
        </h4>
        <div className="flex flex-wrap gap-1 mt-1">
          <LawArticleModal legalBasis="상증법 §71" label="§71 연부연납" />
          <LawArticleModal legalBasis="상증법 §70" label="§70 분납" />
        </div>
        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">
          결정세액 2천만원 초과 시 최대 {maxYearsLabel}년 분할납부 가능
          {specialTreatmentSuccession && " (가업승계 특례 §30의6·§71②2호가)"}
        </p>
      </div>
      <div className="p-3 text-xs space-y-1.5 text-gray-600 dark:text-gray-300">
        <div className="flex justify-between">
          <span>허가 즉시 납부</span>
          <span className="font-medium">{formatKRW(result.initialPayment)}</span>
        </div>
        <div className="flex justify-between">
          <span>연간 납부 원금 ({result.appliedYears}회)</span>
          <span className="font-medium">{formatKRW(result.annualPrincipal)}</span>
        </div>
        <p className="text-amber-700 dark:text-amber-400 mt-1">
          {/* 가산율은 고시로 바뀐다 — 정본 테이블 상수를 쓴다(하드코딩 금지, IG-072).
              종전 「연 1.8%」는 2020-03-13~2021-03-15 구간 값이라 현행(3.1%)의 약 절반이었고,
              같은 사안을 안내하는 상속세 결과 화면과 서로 다른 가산율을 말하고 있었다. */}
          ※ 이자 상당액(연 {(CURRENT_SURCHARGE_RATE * 100).toFixed(1)}% 기준) 별도 납부 — 세무사 확인 권장
        </p>
        <div className="mt-2 pt-2 border-t border-amber-200 dark:border-amber-700 space-y-1">
          <p className="font-medium text-gray-700 dark:text-gray-200">납세담보 제공 (상증법 §71 ②)</p>
          <div className="flex justify-between">
            <span>현금·예금·보증보험</span>
            <span className="font-medium">세액의 110%</span>
          </div>
          <div className="flex justify-between">
            <span>기타 재산 (부동산·유가증권 등)</span>
            <span className="font-medium">세액의 120%</span>
          </div>
          <p className="text-amber-700 dark:text-amber-400">
            ※ 연부연납 허가 신청 시 납세담보를 함께 제공해야 함
          </p>
        </div>
      </div>
    </div>
  );
}

/** §55① 호별 제목·과세표준 문구 */
const AGG_EXCL_CLASS_TEXT = {
  general: { title: "", base: "§55①3호 과세표준 = 증여재산가액 − 3천만원" },
  nominee_trust: { title: "§45의2 명의신탁", base: "§55①1호 과세표준 = 명의신탁재산의 금액(3천만원 공제 없음)" },
  deemed_profit: { title: "§45의3·§45의4", base: "§55①2호 과세표준 = 증여의제이익(3천만원 공제 없음)" },
} as const;

/**
 * 합산배제증여재산 별도 스트림 카드 — §47① 개별 건별 과세 (A1.5).
 * 별지 서식은 일반 증여재산 기준이므로 합산배제분을 분리 표시한다. 문구는 §55① 호(`classes`)를 따른다.
 * `classes`가 없는 저장 이력은 호를 단정하지 않는다.
 */
export function AggregationExcludedCard({
  detail,
}: {
  detail: {
    finalTax: number;
    breakdown: { label: string; amount: number; note?: string; lawRef?: string }[];
    preAmendmentNominee?: boolean;
    classes?: (keyof typeof AGG_EXCL_CLASS_TEXT)[];
  };
}) {
  const classes = detail.classes ?? [];
  const titleSuffix = classes.length === 1 ? AGG_EXCL_CLASS_TEXT[classes[0]].title : "";
  const baseText = classes.length
    ? classes.map((c) => AGG_EXCL_CLASS_TEXT[c].base).join(" · ")
    : "§55① 호별 과세표준(아래 내역)";
  return (
    <div
      className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 dark:bg-emerald-950/40"
      data-testid="aggregation-excluded-card"
    >
      <div data-testid="aggregation-excluded-heading">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-emerald-800 dark:text-emerald-200">
            {detail.preAmendmentNominee
              ? "명의신탁 증여의제 (2019.1.1. 전) — 증여재산공제 없음"
              : `합산배제증여재산${titleSuffix ? ` (${titleSuffix})` : ""} — 개별 건별 과세`}
          </span>
          <LawArticleModal legalBasis="상증법 §47" label={detail.preAmendmentNominee ? "§47②" : "§47①"} />
        </div>
        <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
          {detail.preAmendmentNominee
            ? "§55①1호 과세표준 = 명의신탁재산의 금액 · 합산배제가 아니며 §47② 합산 대상 사전증여가 없는 경우의 계산"
            : `§47① 10년 합산 제외 · §53 증여재산공제 미적용 · ${baseText}`}
        </p>
      </div>
      <p
        className="mt-2 text-right font-mono text-2xl font-bold tabular-nums whitespace-nowrap text-emerald-900 dark:text-emerald-200"
        data-testid="aggregation-excluded-final-tax"
      >
        {formatKRW(detail.finalTax)}
      </p>
      <table className="mt-3 w-full text-sm">
        <tbody>
          {detail.breakdown.map((step, i) => (
            <tr key={i} className="border-t border-emerald-100">
              <td className="py-1.5 pr-2 text-muted-foreground">
                {step.label}
                {step.note ? (
                  <span className="ml-1 text-xs text-emerald-700 dark:text-emerald-400">({step.note})</span>
                ) : null}
              </td>
              <td className="py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                {formatKRW(step.amount)}
              </td>
              <td className="py-1.5 pl-2">
                {step.lawRef ? <LawArticleModal legalBasis={step.lawRef} /> : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
