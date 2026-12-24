/**
 * 별지 제9호서식 부표 4(갑)(을) 「상속개시전 1(2)년 이내 처분재산ㆍ채무부담내역 및 사용처소명명세서」 변환 함수.
 *
 * 화면(BesshiBuppyo4Section)과 PDF(InheritanceBuppyo4PdfDocument)가 이 결과만 읽는다.
 * 금액은 모두 엔진 결과(`presumedInheritanceDetail`)에서 옮긴다 — 여기서 추정상속재산을 다시 계산하지 않는다.
 * 계획서: docs/00-pm/inheritance-besshi-9-buppyo-4.plan.md
 */
import { hasPresumedAmount, presumedReasonLines } from "@/lib/tax-engine/presumed-inheritance";
import type {
  InheritanceTaxResult,
  PresumedCategory,
  PresumedInheritanceItemResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";

export type Buppyo4AssetCode = "01" | "02" | "03";

/** (갑) 가. 한 줄 — null은 서식에서 빈칸 */
export interface Buppyo4AssetSummary {
  code: Buppyo4AssetCode;
  /** ② 처분(인출) 금액 합계 */
  amount: number | null;
  /** ③ 1년 이내 2억·2년 이내 5억 이상 여부 */
  threshold: boolean | null;
  /** ④ 소명금액 합계 */
  verified: number | null;
  /** ⑤ 미소명금액 합계 */
  unverified: number | null;
  /** ⑥ 차감가액 */
  deduction: number | null;
  /** ⑦ 상속추정여부 */
  presumed: boolean | null;
  /** ⑧ 추정상속재산가액 */
  added: number | null;
}

/** (을) 한 줄 — 받은 돈(부담한 채무) 1건 */
export interface Buppyo4DetailRow {
  /** ① 재산종류코드 — 채무는 없음 */
  code?: Buppyo4AssetCode;
  /** ② 재산 소재지 / ⑫ 채권자 성명(상호) */
  name: string;
  /** ③ 처분일 / ⑬ 차입일 (YYYY-MM-DD) — 합계 칸 입력분은 빈 문자열 */
  date: string;
  /** ④ / ⑯ */
  amount: number;
  /** ⑦ / ⑲ */
  verified: number | null;
  /** ⑩ / ㉒ */
  unverified: number | null;
}

export interface Buppyo4Data {
  assets: Buppyo4AssetSummary[];
  /** ⑨ 계 — 처분재산 입력이 없으면 null */
  assetTotal: number | null;
  /** ⑱ 계 — 채무 입력이 없으면 null */
  debtTotal: number | null;
  /** 다. 추정상속재산가액 합계액 */
  total: number;
  assetRows: Buppyo4DetailRow[];
  debtRows: Buppyo4DetailRow[];
  /** 서식 테두리 아래 주석 */
  notes: string[];
}

const ASSET_KINDS: { code: Buppyo4AssetCode; category: PresumedCategory; noteLabel: string }[] = [
  { code: "01", category: "deposit", noteLabel: "현금ㆍ예금 및 유가증권" },
  { code: "02", category: "real_estate", noteLabel: "부동산 및 부동산에 관한 권리" },
  { code: "03", category: "other_asset", noteLabel: "기타재산" },
];

const LUMP_NAME = "기간별 합계로 입력한 금액";
const DEPOSIT_LUMP_NAME = "예금 인출액 등 합계";

const NOTE_NO_DEDUCTION =
  "2002.12.31. 이전에 상속이 개시되어 ⑥ 차감가액을 빼지 않습니다. 미소명금액이 기준금액(처분금액의 20%와 2억원 중 적은 금액) 이상이면 전액을 추정상속재산으로 봅니다.";
const NOTE_DEBT_LENDER =
  "채무는 채권자가 금융기관인지 입력받지 않으므로 부담채무Ⅰ·Ⅱ 줄과 ⑪ 차입여부를 비우고 ⑱ 계만 적었습니다. ⑱은 모든 채무를 합쳐 계산한 금액입니다(상증법 §15①2호).";
const NOTE_DEBT_15_2 =
  "금융기관 등이 아닌 채권자의 채무 중 상속인이 갚을 의무가 없는 것으로 추정되는 금액(상증법 §15②)은 계산에 넣지 않았습니다.";

/** (갑) ②에 적는 금액 — 추정 대상이면 소명대상, 기준 미달이면 2년 이내 합계 */
function reportedAmount(r: PresumedInheritanceItemResult): number {
  return r.thresholdTriggered ? r.scrutinyAmount : r.amountWithin1Y + r.amountWithin2Y;
}

/**
 * (을) 줄 — (갑) ②에 들어간 기간의 명세 + 합계 칸 입력분 한 줄.
 * 작성방법 1·2: (갑) ②④⑤·⑪⑬⑭는 (을)의 합계다. 그래서 1년 2억만 이상이면 1년 초과~2년 이내 줄은 싣지 않는다.
 */
function detailRows(r: PresumedInheritanceItemResult, code?: Buppyo4AssetCode): Buppyo4DetailRow[] {
  const amount = reportedAmount(r);
  const includes2Y = amount === r.amountWithin1Y + r.amountWithin2Y;
  const listed = (r.rows ?? []).filter((x) => x.period === "within_1y" || (includes2Y && x.period === "within_2y"));
  const toRow = (name: string, date: string, amt: number, verified: number): Buppyo4DetailRow => ({
    ...(code ? { code } : {}),
    name,
    date,
    amount: amt,
    verified: r.thresholdTriggered ? verified : null,
    unverified: r.thresholdTriggered ? amt - verified : null,
  });
  const rows = listed.map((x) => toRow(x.name, x.receivedDate, x.amount, x.verifiedUseAmount));
  const lump = amount - listed.reduce((s, x) => s + x.amount, 0);
  if (lump > 0) {
    const lumpVerified = r.verifiedApplied - listed.reduce((s, x) => s + x.verifiedUseAmount, 0);
    rows.push(toRow(r.category === "deposit" ? DEPOSIT_LUMP_NAME : LUMP_NAME, "", lump, lumpVerified));
  }
  return rows;
}

function assetSummary(code: Buppyo4AssetCode, r: PresumedInheritanceItemResult | undefined): Buppyo4AssetSummary {
  const blank = { verified: null, unverified: null, deduction: null, presumed: null, added: null };
  if (!r) return { code, amount: null, threshold: null, ...blank };
  if (!r.thresholdTriggered) return { code, amount: reportedAmount(r), threshold: false, ...blank };
  return {
    code,
    amount: reportedAmount(r),
    threshold: true,
    verified: r.verifiedApplied,
    unverified: r.unverifiedAmount,
    deduction: r.baseDeductionApplied ? r.baseDeduction : null,
    presumed: r.outcome === "added",
    added: r.addedAmount,
  };
}

/** 추정상속재산에 금액이나 명세가 하나도 없으면 null — 화면 표시와 인쇄 선택 조건이 이 값 하나를 본다 */
export function buildBuppyo4Data(result: Pick<InheritanceTaxResult, "presumedInheritanceDetail">): Buppyo4Data | null {
  const detail = result.presumedInheritanceDetail;
  const items = (detail?.items ?? []).filter(hasPresumedAmount);
  if (!detail || items.length === 0) return null;

  const find = (category: PresumedCategory) => items.find((r) => r.category === category);
  const kinds = ASSET_KINDS.map((k) => ({ ...k, result: find(k.category) }));
  const entered = kinds.flatMap((k) => (k.result ? [{ ...k, result: k.result }] : []));
  const debt = find("financial_debt");

  const notes = [
    ...entered.flatMap((k) => presumedReasonLines(k.result).map((line) => `${k.noteLabel}: ${line}`)),
    ...(debt ? presumedReasonLines(debt).map((line) => `부담채무: ${line}`) : []),
    ...(items.some((r) => r.thresholdTriggered && !r.baseDeductionApplied) ? [NOTE_NO_DEDUCTION] : []),
    ...(debt ? [NOTE_DEBT_LENDER, NOTE_DEBT_15_2] : []),
  ];

  return {
    assets: kinds.map((k) => assetSummary(k.code, k.result)),
    assetTotal: entered.length > 0 ? entered.reduce((s, k) => s + k.result.addedAmount, 0) : null,
    debtTotal: debt ? debt.addedAmount : null,
    total: detail.total,
    assetRows: entered.flatMap((k) => detailRows(k.result, k.code)),
    debtRows: debt ? detailRows(debt) : [],
    notes,
  };
}
