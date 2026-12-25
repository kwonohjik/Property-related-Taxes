/**
 * 다필지 토지 — 상세명세서 취득가액·필요경비 줄 문구 (단건·함께 양도 공용).
 *
 * 다필지 결과는 필지마다 산정방식이 달라 자산 단위 `usedEstimatedAcquisition`이 항상 false다. 그 플래그만 보면 환산 필지가 「실제 거래가액」,
 * 개산공제가 「양도비」로 적힌다. 그래서 필지별 엔진 echo(`parcelDetails`)를 그대로 읽는다 — 금액을 다시 계산하지 않는다.
 * 계획서: docs/00-pm/parcel-estimated-acq-label.plan.md §5.1
 */
import { NECESSARY_EXPENSE } from "@/lib/tax-engine/legal-codes/transfer-necessary-expense";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { splitAcqModeLabel } from "@/lib/tax-engine/transfer-tax-split-display";
import { SPLIT_CAUSE_VALUE_LABEL } from "@/lib/tax-engine/transfer-tax-split-display";
import { SPLIT_SEC164_VALUE_LABEL } from "@/lib/tax-engine/transfer-tax-split-display";
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";

type Parcel = NonNullable<TransferTaxResult["parcelDetails"]>[number];
type ParcelBasis = "swap" | "estimated" | "sec164" | "reported" | "actual";

const fmt = (n: number) => n.toLocaleString("ko-KR");
const sum = (parcels: Parcel[], pick: (p: Parcel) => number) => parcels.reduce((s, p) => s + pick(p), 0);
const uniq = (xs: string[]) => [...new Set(xs)].join(" · ");

/** 필지 취득가액의 산정 근거. `standardAtAcq`는 환산 필지(§163⑨ 비교에서 ③ 환산이 채택된 필지 포함)에만 실린다. */
function basisOf(p: Parcel): ParcelBasis {
  if (p.swapApplied) return "swap";
  if (p.standardAtAcq !== undefined && p.standardAtAcq !== null) return "estimated";
  if (p.sec163_9Proviso1?.selected === "sec164") return "sec164";
  if (p.acquisitionCause || p.sec163_9Proviso1) return "reported";
  return "actual";
}

/** 집계 소제목용 산정방식 — 단서(swap) 필지는 일반 자산과 같이 실가 축이다. */
export function parcelAcqModes(parcels: Parcel[]): ("actual" | "estimated")[] {
  return parcels.map((p) => (basisOf(p) === "estimated" ? "estimated" : "actual"));
}

function acqLabel(p: Parcel, basis: ParcelBasis): string {
  if (basis === "estimated") return splitAcqModeLabel("estimated");
  if (basis === "sec164") return SPLIT_SEC164_VALUE_LABEL;
  if (basis === "reported") return p.acquisitionCause ? SPLIT_CAUSE_VALUE_LABEL[p.acquisitionCause] : "평가액";
  return splitAcqModeLabel("actual");
}

/**
 * 취득가액 줄 — 「취득가액 X = 필지 1 환산취득가 a + 필지 2 실거래가 b — 근거」.
 * 전 필지가 실거래가이거나 필지 합이 줄 금액과 다르면 `undefined`(호출부 종전 문구).
 */
export function parcelAcqFormulaText(parcels: Parcel[] | undefined, shown: number): string | undefined {
  if (!parcels?.length || sum(parcels, (p) => p.acquisitionPrice) !== shown) return undefined;
  const rows = parcels.map((p, i) => ({ p, no: `필지 ${i + 1}`, basis: basisOf(p) }));
  if (rows.every((r) => r.basis === "actual")) return undefined;
  const swapped = rows.filter((r) => r.basis === "swap").map((r) => r.no);
  const items = rows
    .filter((r) => r.basis !== "swap")
    .map(({ p, no, basis }) => `${no} ${acqLabel(p, basis)} ${fmt(p.acquisitionPrice)}${p.sec163_9Proviso1?.incidental?.added ? "(취득세 등 부대비용 포함)" : ""}`);
  const laws = uniq(
    rows.flatMap(({ p, basis }) => {
      if (basis === "actual") return ["소득세법 §97①1호 가목"];
      if (basis === "sec164" || basis === "reported") return [p.sec163_9Proviso1?.legalBasis ?? TRANSFER.INHERITED_AFTER_DEEMED];
      if (basis === "estimated") return [p.sec163_9Proviso1?.legalBasis ?? "소득세법 §97①1호 나목 · 시행령 §176의2②"];
      return [];
    }),
  );
  const swapNote = swapped.length
    ? `${swapped.join("·")}: 자본적지출·양도비를 필요경비로 적용해 환산취득가액은 차감하지 않습니다(${NECESSARY_EXPENSE.SWAP_PROVISO})`
    : "";
  if (items.length === 0) return `취득가액 ${fmt(shown)} — ${swapNote}`;
  return `취득가액 ${fmt(shown)} = ${items.join(" + ")} — ${laws}${swapNote ? ` ※ ${swapNote}` : ""}`;
}

/**
 * 필요경비 줄 — 환산 필지는 개산공제, 그 밖은 자본적지출·양도비. 구성 echo(`capitalExpenditure`)가 없으면 둘을 묶어 적는다.
 * 필요경비가 없거나 필지 합이 줄 금액과 다르면 `undefined`(호출부 종전 문구).
 */
export function parcelExpenseFormulaText(parcels: Parcel[] | undefined, shown: number): string | undefined {
  if (!parcels?.length || shown <= 0 || sum(parcels, (p) => p.expenses + p.estimatedDeduction) !== shown) return undefined;
  const items: string[] = [];
  const laws: string[] = [];
  const add = (no: string, label: string, amount: number, ...basis: string[]) => {
    if (amount <= 0) return;
    items.push(`${no} ${label} ${fmt(amount)}`);
    laws.push(...basis);
  };
  parcels.forEach((p, i) => {
    const no = `필지 ${i + 1}`;
    add(no, "개산공제", p.estimatedDeduction, NECESSARY_EXPENSE.LUMP_DEDUCTION);
    if (p.capitalExpenditure === undefined || p.capitalExpenditure === null) {
      add(no, "자본적지출·양도비", p.expenses, NECESSARY_EXPENSE.CAPITAL_EXPENDITURE, NECESSARY_EXPENSE.TRANSFER_COST);
    } else {
      add(no, "자본적지출", p.capitalExpenditure, NECESSARY_EXPENSE.CAPITAL_EXPENDITURE);
      add(no, "양도비", p.expenses - p.capitalExpenditure, NECESSARY_EXPENSE.TRANSFER_COST);
    }
    if (p.swapApplied) laws.push(NECESSARY_EXPENSE.SWAP_PROVISO);
  });
  return `필요경비 ${fmt(shown)} = ${items.join(" + ")} — ${uniq(laws)}`;
}

/** 환산 본문이라 차감하지 않은 자본적지출·양도비 합 — 필지 입력 + 함께 양도의 총 양도비 배분액. 신고서 항목 주석용. */
export function parcelNotDeductedExpense(parcels: Parcel[] | undefined): number {
  return sum(parcels ?? [], (p) => (basisOf(p) === "estimated" ? (p.notDeductedExpense ?? 0) + (p.commonTransferExpenseShare ?? 0) : 0));
}
