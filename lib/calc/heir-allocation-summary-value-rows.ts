/**
 * 상속인별 상속세부담액 집계 표 — 「asset」·「value」 그룹 앞부분 행(자산 4분류 · ① · ㉠ · ㉡ · ② · ③ · 넘는 금액 · ④).
 *
 * heir-allocation-summary.ts에서 분리(File Size Policy — 756줄, 2026-12-09). 엔진 echo만 조립, 자체 산식 0.
 * 행 순서(rowId)는 화면·PDF가 함께 쓰므로 그대로 둔다.
 */

import type { Heir, HeirTaxBreakdown, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { SummaryTableRow } from "@/lib/calc/heir-allocation-summary";
import { isForProfitCorporate } from "@/lib/tax-engine/inheritance-gift-common";

/**
 * 유증받은 영리법인의 *1·*2 금액 — 합계에 법인 몫이 들어 있어 칸에도 적는다(사용자 결정 2027-01-01). 유증 없이 사전증여만 받은 법인은 null.
 * *2의 사전증여 몫은 수유자로 본 결과(corporateLegateeGiftTaxShare echo)에만 합계에 들어 있다.
 */
export function corporateLegateeTaxableValue(h: Heir, p: HeirTaxBreakdown | undefined) {
  if (!p || p.isTaxPayer !== false || !isForProfitCorporate(h) || p.directEstateAmount + p.presumedAmount <= 0) return null;
  const gift = p.corporateLegateeGiftTaxShare === undefined ? 0 : p.priorGiftAmount;
  const bequest = p.taxableValueShare - p.priorGiftAmount;
  return { bequest, gift, total: bequest + gift };
}

export interface ValueRowsContext {
  result: InheritanceTaxResult;
  /** 상속인 정렬 순서대로 셀 값(영리법인·비상속인 포함 — 행별 가드는 accessor가 한다) */
  perHeirOf: (accessor: (h: Heir) => number | null | undefined) => Record<string, number | null>;
  get: (id: string) => HeirTaxBreakdown | undefined;
  /** 법정상속분을 가진 상속인이 있는가 — 없으면(수유자·비영리법인·포기자만) 「법정상속분 안분」이라고 적지 않는다 */
  hasStatutoryHeir: boolean;
}

export function buildValueRows({ result, perHeirOf, get, hasStatutoryHeir }: ValueRowsContext): SummaryTableRow[] {
  const perHeirEngine = result.heirAllocationResult?.perHeir ?? {};
  const summary = result.summaryTable;
  const sumPerHeir = (getter: (p: HeirTaxBreakdown | undefined) => number | undefined) =>
    Object.values(perHeirEngine).reduce((s, p) => s + (getter(p) ?? 0), 0);
  const rows: SummaryTableRow[] = [];

  // 자산 4분류 4행 (corp는 0)
  const catKeys: Array<{
    key: "financial" | "realEstate" | "stock" | "other";
    label: string;
  }> = [
    { key: "financial", label: "상속재산 — 금융" },
    { key: "realEstate", label: "상속재산 — 부동산" },
    { key: "stock", label: "상속재산 — 주식" },
    { key: "other", label: "상속재산 — 기타 (퇴직·보험 포함)" },
  ];
  for (const c of catKeys) {
    rows.push({
      rowId: `row-asset-${c.key}`,
      groupId: "asset",
      label: c.label,
      total: summary?.categoryTotals[c.key] ?? null,
      perHeir: perHeirOf((h) => get(h.id)?.categoryBreakdown?.[c.key]),
    });
  }

  // ① 총상속재산
  rows.push({
    rowId: "row-1-gross",
    groupId: "asset",
    rowNo: "①",
    label: "총상속재산 (채무공제 전)",
    isHeaderGroup: true,
    total: summary
      ? summary.categoryTotals.financial +
        summary.categoryTotals.realEstate +
        summary.categoryTotals.stock +
        summary.categoryTotals.other
      : null,
    perHeir: perHeirOf((h) => get(h.id)?.grossInheritance),
  });

  // ㉠ 과세제외 분리 — 비과세(§11·§12) / 과세가액 불산입(§16·§17). rowNo 생략(원문자 충돌 회피).

  rows.push({
    rowId: "row-a-nontaxable",
    groupId: "value",
    rowNo: "㉠",
    label: "비과세 재산 (§11·§12)",
    total: sumPerHeir((p) => p?.nonTaxableShare) || null,
    perHeir: perHeirOf((h) => get(h.id)?.nonTaxableShare),
  });
  rows.push({
    rowId: "row-a-notincluded",
    groupId: "value",
    rowNo: "㉠",
    label: "과세가액 불산입 (§16·§17)",
    total: sumPerHeir((p) => p?.notIncludedShare) || null,
    perHeir: perHeirOf((h) => get(h.id)?.notIncludedShare),
  });

  // ㉡ 채무·공과·장례비 분리 — 채무(§14①3호) / 공과금(§14①1호) / 장례비(§14①2호). 그룹 원문자 ㉡ 반복.
  rows.push({
    rowId: "row-b-debt-principal",
    groupId: "value",
    rowNo: "㉡",
    label: "채무 (§14①3호)",
    total: sumPerHeir((p) => p?.debtPrincipalShare) || null,
    perHeir: perHeirOf((h) => get(h.id)?.debtPrincipalShare),
  });
  rows.push({
    rowId: "row-b-debt-publiccharge",
    groupId: "value",
    rowNo: "㉡",
    label: "공과금 (§14①1호)",
    total: sumPerHeir((p) => p?.publicChargeShare) || null,
    perHeir: perHeirOf((h) => get(h.id)?.publicChargeShare),
  });
  rows.push({
    rowId: "row-b-debt-funeral",
    groupId: "value",
    rowNo: "㉡",
    label: "장례비 (§14①2호)",
    total: sumPerHeir((p) => p?.funeralShare) || null,
    perHeir: perHeirOf((h) => get(h.id)?.funeralShare),
  });
  // ㉡ 공과금·채무 합산 입력 — 협의분할 채무 항목 없이 합계로 넣은 공과금·채무를 엔진이 법정상속분(민법 §1009)으로 배분.
  //   공과금·채무 구분이 없어 위 두 행에 섞지 않는다. 표시 조건은 엔진 echo(합산 입력 존재) — 반올림 잔차로 행이 생기지 않게.
  const aggregateDebtTotal = result.heirAllocationResult?.aggregateDebtTotal ?? 0;
  if (aggregateDebtTotal > 0) {
    rows.push({
      rowId: "row-b-debt-aggregate",
      groupId: "value",
      rowNo: "㉡",
      label: `공과금·채무 합산 입력 (${(result.heirAllocationResult?.debtsByReceivedTotal ?? 0) > 0 ? "받은 재산 비율" : "법정상속분"} 배분)`,
      total: aggregateDebtTotal,
      // 다른 ㉡ 행과 같은 칸 정책 — 분리 echo가 있는 행(상속인·영리법인)은 0 포함, 없는 행(비상속인 자연인)은 빈칸
      perHeir: perHeirOf((h) => {
        const p = get(h.id);
        return p?.debtPrincipalShare === undefined ? null : (p.aggregateDebtShare ?? 0);
      }),
    });
  }

  // ② 사전증여
  // 2-A 수정: total을 인별 합(doneeId 없으면 0) 대신 엔진 echo priorGiftAggregated로 교체.
  //   - 수정 전: Σ perHeir.priorGiftAmount → doneeId 미지정 시 0 → ② 합계열 누락(Bug #2).
  //   - 수정 후: result.priorGiftAggregated (§13 cutoff 적용 합계) → ④ 합계열과 정합.
  //   - 한계: 2-A는 합계열 표시 전용. 인별 ④(taxableValueShare)는 2-B(doneeId select) 완료 후 정합.
  //     doneeId 미지정 시 인별 셀은 0 유지 → UI에서 "수증자 미지정 — 인별 배부 생략" 배지 표시 예정.
  const priorGiftTotal = result.priorGiftAggregated ?? 0;
  rows.push({
    rowId: "row-2-priorGift",
    groupId: "value",
    rowNo: "②",
    label: "사전증여재산",
    total: priorGiftTotal || null,
    perHeir: perHeirOf((h) => get(h.id)?.priorGiftAmount),
  });

  // ③ 추정상속
  const presumedTotal = Object.values(perHeirEngine).reduce(
    (s, p) => s + (p?.presumedAmount ?? 0),
    0,
  );
  rows.push({
    rowId: "row-3-presumed",
    groupId: "value",
    rowNo: "③",
    label: hasStatutoryHeir ? "추정상속재산 (법정상속분 안분)" : "추정상속재산",
    total: presumedTotal || null,
    perHeir: perHeirOf((h) => get(h.id)?.presumedAmount),
  });

  // ㉡ 중 상속재산가액을 넘는 금액 — §13①(2000.1.1. 이후 개시분) 없는 것으로 봄. 상속인별로는 나누지 않는다(합계만).
  const debtExcess = result.debtExcessDisregarded ?? 0;
  if (debtExcess > 0) {
    rows.push({
      rowId: "row-b-debt-excess",
      groupId: "value",
      label: "㉡ 중 상속재산가액을 넘는 금액 (없는 것으로 봄)",
      total: debtExcess,
      perHeir: perHeirOf(() => null),
    });
  }

  // ④ 과세가액
  rows.push({
    rowId: "row-4-taxableEstate",
    groupId: "value",
    rowNo: "④",
    label:
      debtExcess > 0
        ? "상속세 과세가액 (① − ㉠ − ㉡ + 넘는 금액 + ② + ③)"
        : "상속세 과세가액 (① − ㉠ − ㉡ + ② + ③)",
    isHeaderGroup: true,
    total: result.taxableEstateValue ?? null,
    perHeir: perHeirOf((h) => get(h.id)?.taxableValueShare),
  });

  return rows;
}
