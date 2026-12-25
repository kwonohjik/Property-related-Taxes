"use client";

/**
 * CorporateExemptionSection — 영리법인 관련 산출세액 차감 단일 섹션
 * (사전증여 §28 증여세액공제 + 유증 §3의2② 면제 산출 요약 + 별지 제9호서식 부표 5 명세서)
 *
 * 사전증여 영리법인은 §3의2② 면제가 아니라 §28 증여세액공제다(상속증여세과-544 — 계획서
 * inheritance-corporate-prior-gift-section28.plan.md). 부표 5·⑪은 유증 영리법인만(엔진 perCorporateBreakdown).
 *
 * docs/00-pm/inheritance-corporate-exemption-section-merge.plan.md
 * 분리돼 있던 ①"영리법인 사전증여 면제" 인라인 카드 + ②"부표 5" 표를 단일 섹션으로 통합.
 *   - 면제 산출 요약(breakdown 3행 + 차감): 상시 노출(토글 바깥).
 *   - 부표 5 명세서(가./나. 표): perCorporateBreakdown 있을 때만 + 펼침 토글.
 *
 * 근거 양식 (KoreanLaw MCP 검증 2026-05-21):
 *   - 상속세 및 증여세법 시행규칙 별지 제9호서식 부표 5
 *   - 가. 상속세 면제대상 영리법인:
 *       ① 법인명 / ② 사업자등록번호 / ③ 사업장 소재지
 *       ④ 받았거나 받을 상속 재산가액 / ⑤ 면제세액 / ⑥ ④×10%
 *   - 나. 상속세 납부 대상자:
 *       ⑦ 구분 (상속인·상속인의 배우자·상속인의 직계비속·직계비속의 배우자)
 *       ⑧ 성명 / ⑨ 주민등록번호 / ⑩ 지분율
 *       ⑪ 면제분 납부세액 = (⑤ − ⑥) × ⑩
 *
 * 데이터 소스:
 *   - 가. 표 = result.corporateExemption.perCorporateBreakdown[i]
 *   - 나. 표 = perCorporateBreakdown[i].shareholderPayments + heirs[].shareholders
 *
 * 인쇄 패턴: print-only-css-toggle ([[print-only-css-toggle]]).
 */

import { useState } from "react";
import type {
  Heir,
  PerCorporateExemptionDetail,
  CorporateExemptionResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import {
  SHAREHOLDER_RELATION_LABEL,
  corporateExemptionArticleLabel,
  corporateShareholderEra,
} from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import { ExpandToggleButton } from "./shared/ExpandToggleButton";

interface Props {
  /** 영리법인 차감 결과 — 산출 요약(breakdown·amount = 사전증여 §28 + 유증 §3의2②) + 부표5(perCorporateBreakdown, 유증분) */
  corporateExemption: CorporateExemptionResult;
  /** Heir[] — corporate Heir의 법인명·사업자번호·사업장·주주 매핑 조회 */
  heirs?: Heir[];
  /** 상속개시일 — 근거 조문 표기·주주 납부의무의 시기 구분(없으면 현행) */
  deathDate?: string;
}

export function CorporateExemptionSection({
  corporateExemption,
  heirs,
  deathDate,
}: Props) {
  // 인쇄 토글 — early return 이전에 hook 호출 (react-hooks/rules-of-hooks).
  const [open, setOpen] = useState(false); // 부표5 전용
  const [summaryOpen, setSummaryOpen] = useState(false); // 면제 산출 요약 — 기본 접힘

  // 면제세액 0이면 섹션 미표시 (요약·부표5 모두 무의미).
  if (!corporateExemption || corporateExemption.amount <= 0) {
    return null;
  }

  // 사전증여분 §28 공제 / 유증분 §3의2② 면제 구분 (amount = 둘의 합)
  const priorGiftCredit = corporateExemption.priorGiftCreditAmount ?? 0;
  const hasBequest = corporateExemption.amount - priorGiftCredit > 0;
  const era = corporateShareholderEra(deathDate);
  const art = corporateExemptionArticleLabel(deathDate);
  const lawBadge = hasBequest ? (priorGiftCredit > 0 ? `§28·${art}` : art) : "§28";
  const title = hasBequest
    ? priorGiftCredit > 0
      ? `영리법인 사전증여 공제(§28) · 유증 면제(${art})`
      : `영리법인 상속세 면제 (${art})`
    : "영리법인 사전증여 증여세액공제 (§28)";
  const subtitle = hasBequest
    ? [
        era.ratioDecree,
        era.formulaDecree,
        "상속세 및 증여세법 시행규칙 별지 제9호서식 부표 5",
        priorGiftCredit > 0 && "사전증여분 상속증여세과-544",
      ]
        .filter(Boolean)
        .join(" · ")
    : `상속증여세과-544 · 재산세과-7 — 사전증여 영리법인은 ${art} 면제 대상이 아님(특별연고자·수유자만)`;

  // 부표5 데이터 — 유증 영리법인만(작성방법 2: ④ = 분여·유증 재산가액).
  const perCorporateBreakdown = corporateExemption.perCorporateBreakdown ?? [];
  const hasFilingForm = perCorporateBreakdown.length > 0;

  const heirById = new Map((heirs ?? []).map((h) => [h.id, h]));

  // 합계 행 계산
  const totalInherited = perCorporateBreakdown.reduce(
    (s, d) => s + d.inheritedAmount,
    0,
  );
  const totalExemption = perCorporateBreakdown.reduce(
    (s, d) => s + d.exemptionAmount,
    0,
  );
  const totalTenPercent = perCorporateBreakdown.reduce(
    (s, d) => s + d.tenPercentBaseline,
    0,
  );
  // Q-1: 면제분 납부세액(⑪) 합 — 결정세액에 넣지 않고 주주(상속인·직계비속)가 따로 납부
  const totalShareholderPayment = perCorporateBreakdown.reduce(
    (s, d) => s + d.shareholderPayments.reduce((t, p) => t + p.paymentAmount, 0),
    0,
  );

  return (
    <div className="rounded-lg border border-violet-200 dark:border-violet-800 bg-white dark:bg-gray-900 overflow-hidden">
      {/* 단일 헤더 */}
      <div className="px-4 py-3 bg-violet-50 dark:bg-violet-900/20 border-b border-violet-200 dark:border-violet-800 flex items-center gap-2 justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-micro bg-violet-200 text-violet-800 rounded px-2 py-0.5">
            {lawBadge}
          </span>
          <div>
            <p className="text-sm font-semibold text-violet-800 dark:text-violet-200">
              {title}
            </p>
            <p className="text-caption text-violet-700 dark:text-violet-300 mt-0.5">
              {subtitle}
            </p>
          </div>
        </div>
        <ExpandToggleButton open={summaryOpen} onClick={() => setSummaryOpen((v) => !v)} tone="violet" />
      </div>

      {/* 면제 산출 요약 (기본 접힘 — 인쇄 시 자동 펼침) */}
      <div
        className={`px-4 py-3 space-y-2 bg-violet-50/40 dark:bg-violet-900/10 border-b border-violet-200 dark:border-violet-800 ${summaryOpen ? "block" : "hidden print:block"}`}
      >
        {corporateExemption.breakdown.map((step, i) => (
          <div
            key={i}
            className="flex justify-between text-xs text-gray-700 dark:text-gray-300"
          >
            <span>{step.label}</span>
            <span className="font-mono tabular-nums">{formatKRW(step.amount)}</span>
          </div>
        ))}
        <div className="flex justify-between text-sm font-bold text-violet-800 dark:text-violet-200 border-t border-violet-200 dark:border-violet-700 pt-2">
          <span>상속세 산출세액에서 차감</span>
          <span>− {formatKRW(corporateExemption.amount)}</span>
        </div>
        {totalShareholderPayment > 0 && (
          <div
            data-testid="corp-exemption-shareholder-payment-total"
            className="flex justify-between text-sm font-semibold text-violet-800 dark:text-violet-200"
          >
            <span>면제분 납부세액 합계 (주주인 상속인·직계비속 부담 — 결정세액과 별도 납부)</span>
            <span className="font-mono tabular-nums">{formatKRW(totalShareholderPayment)}</span>
          </div>
        )}
      </div>

      {/* 부표 5 명세서 (펼침 — perCorporateBreakdown 있을 때만) */}
      {hasFilingForm && (
        <>
          <div className="px-4 py-2 bg-violet-50/60 dark:bg-violet-900/15 border-b border-violet-200 dark:border-violet-800 flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
              🏢 부표 5 — 영리법인 상속세 면제 및 납부 명세서
            </p>
            <ExpandToggleButton open={open} onClick={() => setOpen((p) => !p)} tone="violet" />
          </div>

          <div className={open ? "block" : "hidden print:block"}>
            <div className="print:bg-white print:text-black">
          {/* 가. 상속세 면제대상 영리법인 */}
          <div className="px-4 py-2 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700">
            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              가. 상속세 면제대상 영리법인
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="px-3 py-2 text-left font-medium">① 법인명</th>
                  <th className="px-3 py-2 text-left font-medium">
                    ② 사업자등록번호
                  </th>
                  <th className="px-3 py-2 text-left font-medium">
                    ③ 사업장 소재지
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    ④ 재산가액
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    ⑤ 면제세액
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    ⑥ ④ × 10%
                  </th>
                </tr>
              </thead>
              <tbody>
                {perCorporateBreakdown.map((detail) => {
                  const heir = heirById.get(detail.corporateId);
                  return (
                    <tr
                      key={detail.corporateId}
                      className="border-b border-gray-100 dark:border-gray-800 bg-violet-50/20 dark:bg-violet-900/10"
                    >
                      <td className="px-3 py-2">{heir?.name ?? "—"}</td>
                      <td className="px-3 py-2 font-mono text-micro">
                        {heir?.businessRegistrationNumber ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-micro">
                        {heir?.businessAddress ?? "—"}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {formatKRW(detail.inheritedAmount)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {formatKRW(detail.exemptionAmount)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums">
                        {formatKRW(detail.tenPercentBaseline)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              {perCorporateBreakdown.length > 1 && (
                <tfoot className="bg-gray-50 dark:bg-gray-800 border-t-2 border-gray-300 dark:border-gray-600 font-semibold">
                  <tr>
                    <td className="px-3 py-2" colSpan={3}>
                      합계
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatKRW(totalInherited)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatKRW(totalExemption)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatKRW(totalTenPercent)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          {/* 나. 상속세 납부 대상자 */}
          <div className="px-4 py-2 bg-gray-50 dark:bg-gray-800 border-b border-t border-gray-200 dark:border-gray-700">
            <p className="text-xs font-semibold text-gray-700 dark:text-gray-300">
              나. 상속세 납부 대상자
            </p>
            <p className="text-micro text-gray-600 dark:text-gray-400 mt-0.5">
              ⑪ 면제분 납부세액 = (⑤ 면제세액 − ⑥ ④×10%) × ⑩ 지분율
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="px-3 py-2 text-left font-medium">법인명</th>
                  <th className="px-3 py-2 text-left font-medium">⑦ 구분</th>
                  <th className="px-3 py-2 text-left font-medium">⑧ 성명</th>
                  <th className="px-3 py-2 text-left font-medium">
                    ⑨ 주민등록번호
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    ⑩ 지분율
                  </th>
                  <th className="px-3 py-2 text-right font-medium">
                    ⑪ 면제분 납부세액
                  </th>
                </tr>
              </thead>
              <tbody>
                {renderShareholderRows(perCorporateBreakdown, heirById, era.payers.length === 0)}
              </tbody>
            </table>
          </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================
// 나. 표 행 렌더링 — 영리법인별 주주 행 + 빈 케이스 처리
// ============================================================

function renderShareholderRows(
  perCorporateBreakdown: PerCorporateExemptionDetail[],
  heirById: Map<string, Heir>,
  noShareholderDuty: boolean,
) {
  const rows: React.ReactElement[] = [];

  perCorporateBreakdown.forEach((detail) => {
    const heir = heirById.get(detail.corporateId);
    const corporateName = heir?.name ?? "—";
    const shareholders = heir?.shareholders ?? [];

    if (detail.shareholderPayments.length === 0) {
      rows.push(
        <tr
          key={`${detail.corporateId}-empty`}
          className="border-b border-gray-100 dark:border-gray-800 text-gray-600 dark:text-gray-400"
        >
          <td className="px-3 py-2">{corporateName}</td>
          <td className="px-3 py-2 text-micro" colSpan={5}>
            {noShareholderDuty
              ? "2013.12.31. 이전 상속개시 — 주주 납부의무 없음"
              : "상속인·직계비속 주주 미입력 — ⑪ 환원 없음"}
          </td>
        </tr>,
      );
      return;
    }

    detail.shareholderPayments.forEach((payment) => {
      const sh = shareholders.find((s) => s.id === payment.shareholderId);
      // ⑦ 결과 live-derive: heirRef 연결된 상속인 이름 수정 시 자동 반영
      const linkedHeir = sh?.heirRef ? heirById.get(sh.heirRef) : undefined;
      const displayName = linkedHeir?.name?.trim() || sh?.name || "—";
      const displayRrn = linkedHeir?.residentNumber ?? sh?.residentNumber;

      rows.push(
        <tr
          key={`${detail.corporateId}-${payment.shareholderId}`}
          className="border-b border-gray-100 dark:border-gray-800"
        >
          <td className="px-3 py-2">{corporateName}</td>
          <td className="px-3 py-2 text-micro">
            {sh ? SHAREHOLDER_RELATION_LABEL[sh.relation] : "—"}
          </td>
          <td className="px-3 py-2">{displayName}</td>
          <td className="px-3 py-2 font-mono text-micro">
            {displayRrn ?? "—"}
          </td>
          <td className="px-3 py-2 text-right font-mono tabular-nums">
            {(payment.shareRatio * 100).toFixed(2)}%
          </td>
          <td className="px-3 py-2 text-right font-mono tabular-nums">
            {formatKRW(payment.paymentAmount)}
          </td>
        </tr>,
      );
    });
  });

  return rows;
}
