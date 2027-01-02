/**
 * 기타자산(「소득세법」 §94①4호)에 쓰는 §55① 기본세율표 — **양도일 당시** 시행본.
 *
 * 표는 부동산과 같은 시드(`data/transfer-rate-seed*.ts`)에서 고른다. 따로 적어 두면 두 세목이 어긋난다.
 * 2009~2022년 시행본 §55① 원문과 시드 대조: `docs/00-pm/stock-facility-membership.plan.md` §9.2.
 *
 * 2023.1.1. 이후는 `stock-rate-tables.ts`의 현행표를 **그대로**(같은 배열) 돌려준다.
 */
import { historicalSeeds } from "../data/transfer-rate-seed-historical";
import { BASIC_PROGRESSIVE_BRACKETS, NBL_HEAVY_CORP_BRACKETS } from "./stock-rate-tables";
import { isNbl2028Era } from "../data/nbl-surcharge-rate-history";

export type ProgressiveBrackets = readonly { max?: number; rate: number; deduction: number }[];

const CURRENT_TABLE_FROM = "2023-01-01";

interface EraRow {
  from: string;
  basic: ProgressiveBrackets;
  nbl: ProgressiveBrackets;
}

/** 시행일 내림차순 */
const HISTORICAL: readonly EraRow[] = historicalSeeds
  .filter((s) => s.category === "progressive_rate")
  .map((s) => {
    const { brackets } = s.rate_table as { brackets: readonly { max?: number; rate: number; deduction: number }[] };
    const basic = brackets.map((b) => ({ max: b.max, rate: b.rate, deduction: b.deduction }));
    return {
      from: s.effective_date,
      basic,
      // §104①9호 = 기본세율 + 10%p(누진공제 동일). 세율은 정수(%p)를 거쳐 오차를 없앤다.
      nbl: basic.map((b) => ({ ...b, rate: Math.round(b.rate * 100 + 10) / 100 })),
    };
  })
  .sort((a, b) => (a.from < b.from ? 1 : -1));

function historicalRow(transferDate: Date): EraRow | undefined {
  const day = transferDate.toISOString().slice(0, 10);
  if (day >= CURRENT_TABLE_FROM) return undefined;
  return HISTORICAL.find((r) => r.from <= day) ?? HISTORICAL[HISTORICAL.length - 1];
}

/** §55① 기본세율표(양도일 기준) */
export function basicProgressiveBracketsFor(transferDate: Date): ProgressiveBrackets {
  return historicalRow(transferDate)?.basic ?? BASIC_PROGRESSIVE_BRACKETS;
}

/** §104①9호 세율표(양도일 기준) — 비사업용 토지 과다소유법인 주식 */
export function nblHeavyCorpBracketsFor(transferDate: Date): ProgressiveBrackets {
  // 2028.1.1. 이후 양도는 §104①8호의 +20%p 표를 따른다 — 기본세율에서 파생한다(정수 %p 경유).
  if (isNbl2028Era(transferDate))
    return BASIC_PROGRESSIVE_BRACKETS.map((b) => ({ max: b.max, rate: Math.round(b.rate * 100 + 20) / 100, deduction: b.deduction }));
  return historicalRow(transferDate)?.nbl ?? NBL_HEAVY_CORP_BRACKETS;
}
