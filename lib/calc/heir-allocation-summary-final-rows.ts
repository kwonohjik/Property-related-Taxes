/**
 * 상속인별 상속세부담액 집계 표 — 「final」 그룹 행(⑫c 초과분 재배부 · §29·§30 안분 · ⑬ · 징수유예 · ⑭ · ⑮).
 *
 * heir-allocation-summary.ts에서 분리(File Size Policy — 747줄, 2026-12-08). 엔진 echo만 조립, 자체 산식 0.
 */

import type { HeirTaxBreakdown, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { SummaryTableRow } from "@/lib/calc/heir-allocation-summary";
import { ratePercent } from "@/lib/tax-engine/tax-utils";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { INH } from "@/lib/tax-engine/legal-codes";
import { FILING_CREDIT_NOT_ON_TIME_LABEL } from "@/lib/tax-engine/credits/filing-credit";

export interface FinalRowsContext {
  result: InheritanceTaxResult;
  /** 납세의무자만 합산(영리법인·비상속인 자연인 제외) */
  sumByHeirNoCorp: (getter: (id: string) => number | undefined) => number;
  /** 납세의무자만 값, 비납세의무자 셀은 null */
  perHeirOf: (accessor: (id: string) => number | null | undefined) => Record<string, number | null>;
  get: (id: string) => HeirTaxBreakdown | undefined;
}

export interface FinalRows {
  rows: SummaryTableRow[];
  priorGiftOverflowShareTotal: number;
  otherCreditAllocatedTotal: number;
  overDistributedTotal: number;
  culturalDeferralTotal: number;
  /** ⑭ 신고분 비율 — SummaryTableData.filingCreditReportedPortion */
  filingCreditReportedPortion: { base: number; total: number } | null;
}

export function buildFinalRows({ result, sumByHeirNoCorp, perHeirOf, get }: FinalRowsContext): FinalRows {
  const rows: SummaryTableRow[] = [];

  // ⑫c 초과분 재배부 — 특례 증여세가 수증 상속인 세액을 넘어 다른 납세의무자에게 납부비율로 배부한 금액 (⑫c 다음)
  const priorGiftOverflowShareTotal = sumByHeirNoCorp((id) => get(id)?.priorGiftOverflowShare);
  if (priorGiftOverflowShareTotal > 0) {
    rows.push({
      rowId: "row-prior-gift-overflow",
      groupId: "final",
      label: "특례 증여세 초과분 재배부 (납부비율)",
      total: priorGiftOverflowShareTotal,
      perHeir: perHeirOf((id) => get(id)?.priorGiftOverflowShare),
    });
  }

  // §29·§30 세액공제 납부비율 안분 — 안분액이 있을 때만 (⑫c와 ⑬ 사이)
  const otherCreditAllocatedTotal = sumByHeirNoCorp((id) => get(id)?.otherCreditShare);
  if (otherCreditAllocatedTotal > 0) {
    rows.push({
      rowId: "row-other-credit-alloc",
      groupId: "final",
      label: `${TAX_CREDIT.INH_FOREIGN_SHORT_TERM} 세액공제 안분 (납부비율)`,
      total: otherCreditAllocatedTotal,
      perHeir: perHeirOf((id) => get(id)?.otherCreditShare),
    });
  }

  // ⑪ 합계가 배부할 산출세액보다 큰 구성에서 ⑮ 합계를 결정세액에 맞춘 조정 — 세액공제가 아니라 따로 적는다
  const overDistributedTotal = sumByHeirNoCorp((id) => get(id)?.overDistributedTaxAdjustment);
  if (overDistributedTotal > 0) {
    rows.push({
      rowId: "row-over-distributed-adjustment",
      groupId: "final",
      label: "산출세액보다 더 배부된 ⑪ 조정 (납부비율)",
      total: overDistributedTotal,
      perHeir: perHeirOf((id) => get(id)?.overDistributedTaxAdjustment),
    });
  }

  // ⑬ 합계가 음수가 되는 구성에서 음수 ⑬을 0 쪽으로 올린 금액
  const restoredTotal = sumByHeirNoCorp((id) => get(id)?.negativeTaxRestored);
  if (restoredTotal > 0) {
    rows.push({
      rowId: "row-negative-tax-restored",
      groupId: "final",
      label: "음수 ⑬ 조정 (합계 0원까지)",
      total: restoredTotal,
      perHeir: perHeirOf((id) => get(id)?.negativeTaxRestored),
    });
  }

  // ⑬ 차가감세액
  rows.push({
    rowId: "row-13-preFiling",
    groupId: "final",
    rowNo: "⑬",
    label: `차가감세액 (⑪ + *4 − ⑫c${priorGiftOverflowShareTotal > 0 ? " − 특례 초과분 재배부" : ""}${
      otherCreditAllocatedTotal > 0 ? ` − ${TAX_CREDIT.INH_FOREIGN_SHORT_TERM} 안분` : ""
    }${overDistributedTotal > 0 ? " − ⑪ 조정" : ""}${restoredTotal > 0 ? " + 음수 ⑬ 조정" : ""})`,
    total: sumByHeirNoCorp((id) => get(id)?.preFilingCreditTax) || null,
    perHeir: perHeirOf((id) => get(id)?.preFilingCreditTax),
  });

  // §69①1호 — §74 징수유예 상속인별 몫(⑬과 ⑭ 사이, 몫이 있을 때만). ⑮ = ⑬ − ⑭는 그대로(결정세액에서는 빼지 않음).
  const culturalDeferralTotal = sumByHeirNoCorp((id) => get(id)?.culturalDeferralShare);
  if (culturalDeferralTotal > 0) {
    rows.push({
      rowId: "row-cultural-deferral",
      groupId: "final",
      label: `문화유산 등 징수유예 (${TAX_CREDIT.FILING_CREDIT_CULTURAL_DEFERRAL} · ${INH.CULTURAL_HERITAGE_DEFERRAL})`,
      total: culturalDeferralTotal,
      perHeir: perHeirOf((id) => get(id)?.culturalDeferralShare),
    });
  }

  // ⑭ 신고세액공제
  // §69 율은 상속개시일별(10·7·5·3%) — 엔진 연도율 echo를 쓴다 (RO2612 view-inheritance-12, IG-158 형제)
  // 합계 = 총액(Σ기준) × 율 원 미만 반올림, 상속인별 값은 그 총액을 1원 단위로 나눈 몫(inheritance-allocation-filing-credit.ts
  //   최대잔여법) — 상속인별 「⑬ × 율」과 1원 다를 수 있다. 라벨은 산식의 뜻(⑬에 율)만 적는다.
  const filingRate = `${ratePercent(result.creditDetail?.filingCreditRate ?? 0.03)}%`;
  // 과소신고 — ⑭에 신고분 비율(신고분 기준 ÷ 결정 전체 기준)을 곱했다. 두 기준이 같으면 엔진이 다시 나누지 않는다(비율 1 — 적지 않음)
  const filedBase = result.creditDetail?.filingCreditReported?.base;
  const wholeBase = result.creditDetail?.filingCreditBase ?? 0;
  const filingCreditReportedPortion = filedBase !== undefined && filedBase < wholeBase ? { base: filedBase, total: wholeBase } : null;
  const filedPart = filingCreditReportedPortion ? " × 신고분 비율" : "";
  // 기한 내 신고가 아니면 §69 공제 자체가 없다 — 산식 라벨은 0원과 맞지 않는다(세액공제 리뷰 N-62)
  const notOnTime = result.creditDetail?.breakdown?.some((s) => s.label === FILING_CREDIT_NOT_ON_TIME_LABEL) ?? false;
  rows.push({
    rowId: "row-14-filingCredit",
    groupId: "final",
    rowNo: "⑭",
    label: notOnTime
      ? "신고세액공제 (법정신고기한 내 신고가 아니라 공제 없음)"
      : culturalDeferralTotal > 0
        ? `신고세액공제 ((⑬ − 징수유예)${filedPart} × ${filingRate})`
        : `신고세액공제 (⑬${filedPart} × ${filingRate})`,
    total: sumByHeirNoCorp((id) => get(id)?.filingCredit) || null,
    perHeir: perHeirOf((id) => get(id)?.filingCredit),
  });

  // ⑮ 차감자진납부세액 (강조)
  rows.push({
    rowId: "row-15-finalTax",
    groupId: "final",
    rowNo: "⑮",
    label: "차감자진납부세액 (⑬ − ⑭)",
    isBoldFinal: true,
    total: sumByHeirNoCorp((id) => get(id)?.finalTax) || null,
    perHeir: perHeirOf((id) => get(id)?.finalTax),
  });

  return { rows, priorGiftOverflowShareTotal, otherCreditAllocatedTotal, overDistributedTotal, culturalDeferralTotal, filingCreditReportedPortion };
}
