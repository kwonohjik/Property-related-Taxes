"use client";

/**
 * InheritanceFilingFormTable — 상속세 사전증여재산 명세 표 (Phase 3 골격)
 *
 * 근거 양식 (KoreanLaw MCP 검증 2026-05-21):
 *   - 별지 제9호서식 = 상속세과세표준신고 및 자진납부계산서
 *   - 부표 1 (상속세과세가액계산명세서) — "가산하는 증여재산가액" §13 합계 표시
 *   - 부표 5 (영리법인 상속세 면제 및 납부 명세서) — §3의2② 면제 전용 양식
 *     ① 법인명 / ② 사업자등록번호 / ③ 사업장 소재지 / ④ 유증 등 재산가액
 *     ⑤ 면제세액 / ⑥ ④×10% / ⑦~⑪ 상속세 납부 대상자
 *
 * 본 컴포넌트는 부표 1·부표 5 보조 명세표 — 행별 사전증여 가독성 우선 구조.
 * 정확한 컬럼 번호 (재산종류코드 01~14, 재산구분코드 A11~A24) 매핑은
 * GIFT_PRIOR_CATEGORY_LABELS 와 부표 1 양식의 일부 차이(토지I/II, 유가증권 분류)
 * 정합화는 후속 마이크로 PR.
 *
 * 책임:
 *   - 사전증여 행별 명세 (증여일·수증자·관계·재산종류·가액·산출세액·기납부)
 *   - 영리법인 행 시각 분기 (🏢 배지 + §13①2호·§3의2② 비고)
 *   - 합계 행 (priorGiftAggregated)
 *   - §3의2② 면제 별도 행은 InheritanceTaxResultView 의 corporateExemption 카드에서 표시 (중복 차단)
 *
 * Out-of-Scope (후속 PR):
 *   - 부표 5 영리법인 면제 명세 별도 컴포넌트 (① 법인명·② 사업자번호·⑩ 지분율 등)
 *   - 부표 1 양식과 동일한 재산종류코드 정합화 (토지I/II 분리 등)
 *
 * Phase 3 후속 적용 완료:
 *   - PR-A: 5년 도과 cutoff 행 참고 표시 (excludedGifts 섹션)
 *   - PR-B: 인쇄 토글 (print-only-css-toggle) — 평소 접힘·인쇄 자동 펼침
 *   - PR-C: doneeId → Heir.id select UI (영리법인 매핑)
 *   - PR-D: 별지 11호 → 9호 부표 1·5 인용 정정 (KoreanLaw MCP 검증)
 */

import { useState } from "react";
import { ExpandToggleButton } from "./shared/ExpandToggleButton";
import type {
  PriorGift,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { isWithin13Cutoff } from "@/lib/tax-engine/inheritance-gift-common";
import { startupAggregationCitation } from "@/lib/tax-engine/special-treatment-citation";
import { familyBusinessAppliesStartupCitation } from "@/lib/tax-engine/special-treatment-citation";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import {
  getPropertyCategoryLabel,
  inferPropertyKindCode,
} from "@/components/calc/results/inheritance-filing-form-helpers";

// ⚠️ `Record<string, string>`이라 키 커버리지 가드가 없다 — `DonorRelation` 확장 시 함께 볼 것.
const RELATION_LABEL: Record<string, string> = {
  spouse: "배우자",
  lineal_ascendant_adult: "직계존속(성인)",
  lineal_ascendant_minor: "직계존속(미성년)",
  lineal_descendant: "직계비속",
  other_relative: "기타친족",
  none: "비친족",
};

interface Props {
  priorGifts: PriorGift[];
  heirs?: Heir[];
  /** 엔진 결과 — 합계 행에 사용 */
  priorGiftAggregated: number;
  /** 상속개시일 — cutoff 도과 판정용 (PR-A) */
  deathDate: string;
}

export function InheritanceFilingFormTable({
  priorGifts,
  heirs,
  priorGiftAggregated,
  deathDate,
}: Props) {
  // PR-B: 인쇄 토글 — 평소 접힘 (`hidden`), 인쇄 시 자동 펼침 (`print:block`)
  // useState는 early return 이전에 호출 (react-hooks/rules-of-hooks).
  const [open, setOpen] = useState(false);

  if (priorGifts.length === 0) return null;

  // PR-A: §13 cutoff로 가산 / 도과 분리. 도과 행은 별도 참고 섹션에 표시.
  const includedGifts = priorGifts.filter((g) => isWithin13Cutoff(g, deathDate));
  const excludedGifts = priorGifts.filter((g) => !isWithin13Cutoff(g, deathDate));

  if (includedGifts.length === 0 && excludedGifts.length === 0) return null;

  const heirById = new Map((heirs ?? []).map((h) => [h.id, h]));

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 overflow-hidden">
      <div className="px-4 py-3 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-gray-800 dark:text-gray-200">
            사전증여재산 명세 (상증법 §13)
          </p>
          <p className="text-caption text-gray-600 dark:text-gray-400 mt-0.5">
            상속세 및 증여세법 시행규칙 별지 제9호서식 부표 1 (가산하는 증여재산가액) 보조 명세
          </p>
        </div>
        <ExpandToggleButton open={open} onClick={() => setOpen((p) => !p)} tone="slate" />
      </div>

      <div className={open ? "block" : "hidden print:block"}>
        {/* 인쇄 시 흰 배경 강제 */}
        <div className="print:bg-white print:text-black">

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th className="px-3 py-2 text-left font-medium">증여일</th>
              <th className="px-3 py-2 text-left font-medium">수증자</th>
              <th className="px-3 py-2 text-left font-medium">관계</th>
              <th className="px-3 py-2 text-left font-medium">재산종류</th>
              <th className="px-3 py-2 text-right font-medium">평가가액</th>
              <th className="px-3 py-2 text-right font-medium">증여세 산출세액</th>
              <th className="px-3 py-2 text-right font-medium">기납부 증여세 (§28)</th>
              <th className="px-3 py-2 text-left font-medium">비고</th>
            </tr>
          </thead>
          <tbody>
            {includedGifts.map((gift, i) =>
              renderGiftRow(gift, i, heirById, /* dimmed */ false, deathDate),
            )}
          </tbody>
          <tfoot className="bg-gray-50 dark:bg-gray-800 border-t-2 border-gray-300 dark:border-gray-600 font-semibold">
            <tr>
              <td className="px-3 py-2" colSpan={4}>
                합계 (상속세 과세가액 가산)
              </td>
              <td className="px-3 py-2 text-right font-mono tabular-nums">
                {formatKRW(priorGiftAggregated)}
              </td>
              <td className="px-3 py-2" colSpan={3}></td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* PR-A: §13 cutoff 도과 행 — 참고 표시 (합산 제외) */}
      {excludedGifts.length > 0 && (
        <div className="border-t border-gray-200 dark:border-gray-700">
          <div className="px-4 py-2 bg-amber-50/60 dark:bg-amber-900/10 border-b border-amber-200 dark:border-amber-800">
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
              ⓘ §13 합산 기간 도과 — 참고 표시 (상속세 과세가액에 포함되지 않음)
            </p>
            <p className="text-micro text-amber-700 dark:text-amber-400 mt-0.5">
              상속인 10년 / 비상속인·영리법인 5년 도과 행. 영리법인은 §28 공제도 미발동.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50/60 dark:bg-gray-800/60 text-gray-600 dark:text-gray-400">
                <tr className="border-b border-gray-200 dark:border-gray-700">
                  <th className="px-3 py-2 text-left font-medium">증여일</th>
                  <th className="px-3 py-2 text-left font-medium">수증자</th>
                  <th className="px-3 py-2 text-left font-medium">관계</th>
                  <th className="px-3 py-2 text-left font-medium">재산종류</th>
                  <th className="px-3 py-2 text-right font-medium">평가가액</th>
                  <th className="px-3 py-2 text-right font-medium">증여세 산출세액</th>
                  <th className="px-3 py-2 text-right font-medium">기납부 증여세</th>
                  <th className="px-3 py-2 text-left font-medium">비고</th>
                </tr>
              </thead>
              <tbody>
                {excludedGifts.map((gift, i) =>
                  renderGiftRow(gift, i, heirById, /* dimmed */ true, deathDate),
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>
      </div>
    </div>
  );
}

// ============================================================
// 행 렌더링 헬퍼 — included/excluded 양쪽에서 재사용
// ============================================================

function renderGiftRow(
  gift: PriorGift,
  index: number,
  heirById: Map<string, Heir>,
  dimmed: boolean,
  deathDate: string,
) {
  const isCorporate = gift.beneficiaryType === "corporate";
  const recipient = gift.doneeId
    ? heirById.get(gift.doneeId)?.name ?? gift.propertyLocation ?? "—"
    : gift.manualDoneeName?.trim() || (gift.propertyLocation ?? "—");
  const relationLabel = isCorporate
    ? "영리법인"
    : gift.doneeRelation
      ? RELATION_LABEL[gift.doneeRelation] ?? "—"
      : "—";
  // PR 3 (2026-05-22): 헬퍼 사용 — 토지I/II 부수토지 토글 분기 포함
  const categoryLabel = getPropertyCategoryLabel(gift);
  // 조특법 특례(§30의5 A23·§30의6 A24) 재산구분코드 — specialTreatmentType 전달 필수
  const kindCode = inferPropertyKindCode(gift, gift.specialTreatmentType);
  // 일반 행은 그 회차 산출세액(giftTaxPaid — 엔진 ⑫a·형제 표 PriorGiftSummaryTable과 같은 값). computedTax는 이력에서만 채워지는
  // 앞 회차 합산 ⑦이라 쓰지 않는다. 특례 행은 종전대로 둔다.
  const computedTax = isCorporate
    ? gift.corporateGiftComputedTax ?? 0
    : gift.specialTreatmentType
      ? gift.computedTax ?? 0
      : gift.giftTaxPaid;
  // §28① 단서 — 부과제척기간 만료분은 공제하지 않는다(기간 도과 행은 가산·공제 대상이 아니라 표시하지 않음)
  const timeBarred = !dimmed && gift.giftTaxTimeBarred === true;

  const baseClass = dimmed
    ? "border-b border-gray-100 dark:border-gray-800 text-gray-600 dark:text-gray-400"
    : "border-b border-gray-100 dark:border-gray-800";
  const corporateBg =
    isCorporate && !dimmed
      ? " bg-violet-50/30 dark:bg-violet-900/10"
      : "";

  return (
    <tr key={index} className={baseClass + corporateBg}>
      <td className="px-3 py-2 font-mono">{gift.giftDate}</td>
      <td className="px-3 py-2">
        {recipient}
        {isCorporate && (
          <span className="ml-1 inline-flex items-center gap-0.5 text-micro bg-violet-200 text-violet-800 rounded px-1.5 py-0.5">
            🏢
          </span>
        )}
      </td>
      <td className="px-3 py-2">{relationLabel}</td>
      <td className="px-3 py-2">{categoryLabel}</td>
      <td className="px-3 py-2 text-right font-mono tabular-nums">
        {formatKRW(gift.giftAmount)}
      </td>
      <td className="px-3 py-2 text-right font-mono tabular-nums">
        {computedTax > 0 ? formatKRW(computedTax) : "—"}
      </td>
      <td className="px-3 py-2 text-right font-mono tabular-nums">
        {isCorporate ? (
          <span className="text-micro">— (§4의2③ 비과세)</span>
        ) : (
          formatKRW(gift.giftTaxPaid)
        )}
      </td>
      <td className="px-3 py-2 text-micro">
        {/* PR 3 (2026-05-22): 재산구분코드 표시 (A21/A22 등) */}
        <span className="inline-block bg-gray-100 dark:bg-gray-800 rounded px-1 mr-1 font-mono">
          {kindCode}
        </span>
        {dimmed
          ? "§13 합산 기간 도과"
          : isCorporate
            ? `🏢 §13①2호${timeBarred ? "" : " · §28 공제"}`
            : ""}
        {timeBarred && (
          <span className="ml-1 inline-block bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 rounded px-1">
            부과제척기간 만료 · 증여세액공제 제외({TAX_CREDIT.GIFT_TAX_CREDIT}① 단서)
          </span>
        )}
        {/* 조특법 특례 라벨 — §30의5⑨·§30의6⑤ 기간 무관 가산 (상속세 경로 전용) */}
        {!dimmed && !isCorporate && gift.specialTreatmentType === "startup" && (
          <span className="ml-1 inline-block bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 rounded px-1">
            {/* 기간 무관 가산은 현행 ⑨(2022.12.31.까지 개시분 ⑧ — 상속개시일 시행본 번호) — 현행 ⑧은 §3의2① 상속재산 가산 간주 조항 (RO2612 pdf-besshi-inheritance-08) */}
            {startupAggregationCitation(deathDate)} 기간무관 가산
          </span>
        )}
        {!dimmed && !isCorporate && gift.specialTreatmentType === "family_business" && (
          <span className="ml-1 inline-block bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 rounded px-1">
            {familyBusinessAppliesStartupCitation(deathDate)} 준용
          </span>
        )}
        {/* [B] 과세표준 출처 라벨 — 이력 링크는 과세표준을 고치면 풀리므로 직접 입력보다 먼저 본다 */}
        {!isCorporate && !dimmed && !gift.specialTreatmentType && (
          gift.giftTaxBase != null ? (
            <span className="ml-1 inline-block bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 rounded px-1">
              {gift.sourceCalculationId
                ? "이력에서 가져온 과세표준"
                : gift.priorGiftTaxBaseInputMode === "manual"
                  ? "직접 입력 과세표준"
                  : "저장된 과세표준"}
            </span>
          ) : (
            <span className="ml-1 inline-block bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 rounded px-1">
              자동 도출(§53)
            </span>
          )
        )}
      </td>
    </tr>
  );
}
