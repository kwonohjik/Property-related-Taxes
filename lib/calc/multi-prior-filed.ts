import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";

/**
 * 다건 양도세 — 신고일 비교 필터 (§103·§111③).
 *
 * 가장 늦은 신고일(확정신고분)보다 신고일이 빠른 자산 = 기신고분(예정신고).
 * 기신고 양도소득금액(FilingFormTableAggregateHelpers.priorIncome)과 기납부세액이
 * 동일한 대상 자산 집합을 쓰도록 필터 로직을 단일 출처로 둔다.
 */

/** 신고일이 가장 늦은 자산(확정신고분)보다 빠른 자산의 인덱스 (strict <). 빈 신고일은 제외. */
export function selectPriorFiledIndices(filingDates: string[]): number[] {
  const maxFilingDate = [...filingDates].filter(Boolean).sort().at(-1) ?? "";
  return filingDates.flatMap((d, i) => (d && maxFilingDate && d < maxFilingDate ? [i] : []));
}

/**
 * 기납부세액(예정신고, §111③) 자동 산정 — 기신고분 자산들의 standalone 예정신고 세액 합.
 * 신고일 = form.filingDate → 없으면 statutoryFilingDeadline(법정신고기한) fallback.
 * 세액 basis = 이력 불러오기 시 포착한 자산별 실제 결정세액(국세·지방).
 */
export function computeAutoPriorPaid(properties: PropertyItem[]): {
  national: number;
  local: number;
} {
  const filingDates = properties.map(
    (p) => p.form.filingDate || p.form.statutoryFilingDeadline || "",
  );
  const priorIdx = new Set(selectPriorFiledIndices(filingDates));
  let national = 0;
  let local = 0;
  properties.forEach((p, i) => {
    if (priorIdx.has(i)) {
      national += p.priorPaidNational ?? 0;
      local += p.priorPaidLocal ?? 0;
    }
  });
  return { national, local };
}

/**
 * SR1225-57(사용자 결정 Q-34) — 자동 합계에서 빠진 「신고일이 가장 늦은 건」(확정신고분으로 본 건) 고지. 자동값은 그대로 둔다.
 * 가장 늦은 날이 같은 건이 여럿이면 모두 빠진다(`selectPriorFiledIndices`의 strict <). 신고일이 비어 법정신고기한으로 읽힌 건은 그렇게 적는다.
 * 건이 하나뿐이거나 빠진 세액이 없으면 `undefined`.
 */
export function lastFiledExcludedNotice(properties: PropertyItem[]): string | undefined {
  if (properties.length < 2) return undefined;
  const dates = properties.map((p) => p.form.filingDate || p.form.statutoryFilingDeadline || "");
  const prior = new Set(selectPriorFiledIndices(dates));
  const last = properties.flatMap((p, i) => (dates[i] && !prior.has(i) ? [{ p, date: dates[i] }] : []));
  const national = last.reduce((s, x) => s + (x.p.priorPaidNational ?? 0), 0);
  const local = last.reduce((s, x) => s + (x.p.priorPaidLocal ?? 0), 0);
  if (national + local <= 0) return undefined;
  const names = last.map((x) => `${x.p.propertyLabel}(${x.p.form.filingDate ? "신고일" : "법정신고기한"} ${x.date})`).join(" · ");
  return (
    `신고일이 가장 늦은 ${names}은 확정신고분으로 보아 자동 합계에 넣지 않았습니다(빠진 세액 양도소득세 ${national.toLocaleString("ko-KR")}원 · 지방소득세 ${local.toLocaleString("ko-KR")}원). ` +
    "그 건도 예정신고를 했으면 그 세액을 더해 입력하세요(소득세법 §111③)."
  );
}
