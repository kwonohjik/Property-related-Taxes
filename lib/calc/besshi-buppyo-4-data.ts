/**
 * 별지 제9호서식 부표 4(갑)(을) 「상속개시전 1(2)년 이내 처분재산ㆍ채무부담내역 및 사용처소명명세서」 변환 함수.
 *
 * 화면(BesshiBuppyo4Section)과 PDF(InheritanceBuppyo4PdfDocument)가 이 결과만 읽는다.
 * 금액은 모두 엔진 결과(`presumedInheritanceDetail`)에서 옮긴다 — 여기서 추정상속재산을 다시 계산하지 않는다.
 * 계획서: docs/00-pm/inheritance-besshi-9-buppyo-4.plan.md
 */
import { hasPresumedAmount, presumedReasonLines, presumedUsesTotal } from "@/lib/tax-engine/presumed-inheritance";
import type {
  InheritanceTaxResult,
  PresumedCategory,
  PresumedFilingDetail,
  PresumedInheritanceItemResult,
  PresumedLender,
} from "@/lib/tax-engine/types/inheritance-gift.types";

export type Buppyo4AssetCode = "01" | "02" | "03";

/** (갑) 가·나 한 줄의 금액 칸 — null은 서식에서 빈칸. 칸 번호는 가. / 나. */
export interface Buppyo4Summary {
  /** ② 처분(인출) 금액 합계 / ⑪ 차입금액 합계 */
  amount: number | null;
  /** ③ / ⑫ 1년 이내 2억·2년 이내 5억 이상 여부 */
  threshold: boolean | null;
  /** ④ / ⑬ 소명금액 합계 */
  verified: number | null;
  /** ⑤ / ⑭ 미소명금액 합계 */
  unverified: number | null;
  /** ⑥ / ⑮ 차감가액 */
  deduction: number | null;
  /** ⑦ / ⑯ 상속추정여부 */
  presumed: boolean | null;
  /** ⑧ / ⑰ 추정상속재산가액 */
  added: number | null;
}
export interface Buppyo4AssetSummary extends Buppyo4Summary {
  code: Buppyo4AssetCode;
}

/** (을) 한 줄 — 받은 돈(부담한 채무) 1건 */
export interface Buppyo4DetailRow {
  /** ① 재산종류코드 — 채무는 없음 */
  code?: Buppyo4AssetCode;
  /** ⑪ 금융기관등 차입여부 — 채무만, 고르지 않았으면 없음 */
  lender?: PresumedLender;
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
  /** ⑤~⑨·⑫⑭⑮·⑰~㉑ */
  detail?: PresumedFilingDetail;
}

export interface Buppyo4Data {
  assets: Buppyo4AssetSummary[];
  /** ⑨ 계 — 처분재산 입력이 없으면 null */
  assetTotal: number | null;
  /** 부담채무Ⅰ — 국가·지자체·금융기관 */
  debtInstitution: Buppyo4Summary;
  /** 부담채무Ⅱ — 그 밖의 채권자. ⑫·⑮는 서식이 막아 둔 칸이라 항상 null */
  debtOther: Buppyo4Summary;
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
  "2002.12.31. 이전에 상속이 개시되어 차감가액(⑥·⑮)을 빼지 않습니다. 미소명금액이 기준금액(처분·차입금액의 20%와 2억원 중 적은 금액) 이상이면 전액을 추정상속재산으로 봅니다.";
const NOTE_DEBT_NO_LENDER =
  "채권자 구분을 고르지 않은 채무가 있어 부담채무Ⅰ·Ⅱ 줄을 비우고 ⑱ 계만 적었습니다. 추정상속재산의 채무 편집 창에서 채권자 구분을 모두 고르면 줄별로 적습니다.";
const NOTE_DEBT_COMBINED =
  "국가·지자체·금융기관이 아닌 채권자의 채무가 있어 ⑮~⑰은 비웠습니다. ⑫와 ⑱은 모든 채무를 합친 금액으로 판정·계산했습니다(상증법 §15①2호).";
const NOTE_DEBT_15_2 =
  "금융기관 등이 아닌 채권자의 채무 중 상속인이 갚을 의무가 없는 것으로 추정되는 금액(상증법 §15②)은 계산에 넣지 않았습니다.";

/** (갑) ②에 적는 금액 — 추정 대상이면 소명대상, 기준 미달이면 2년 이내 합계 */
function reportedAmount(r: PresumedInheritanceItemResult): number {
  return r.thresholdTriggered ? r.scrutinyAmount : r.amountWithin1Y + r.amountWithin2Y;
}

/**
 * (을) 줄 — (갑) ②에 들어간 기간의 명세 + 합계 칸 입력분 한 줄.
 * 작성방법 1·2: (갑) ②④⑤·⑪⑬⑭는 (을)의 합계다. 그래서 1년 2억만 이상이면 1년 초과~2년 이내 줄은 싣지 않는다.
 * 기준 미달이면 (갑) ④⑤는 비우지만 (을)에는 소명한 사용처와 미소명금액을 적는다(교재 「서식의 작성」 예제 3).
 */
function detailRows(r: PresumedInheritanceItemResult, code?: Buppyo4AssetCode): Buppyo4DetailRow[] {
  const amount = reportedAmount(r);
  const includes2Y = amount === r.amountWithin1Y + r.amountWithin2Y;
  const listed = (r.rows ?? []).filter((x) => x.period === "within_1y" || (includes2Y && x.period === "within_2y"));
  const toRow = (
    name: string,
    date: string,
    amt: number,
    verified: number,
    lender?: PresumedLender,
    detail?: PresumedFilingDetail,
  ): Buppyo4DetailRow => ({
    ...(code ? { code } : {}),
    ...(lender ? { lender } : {}),
    ...(detail ? { detail } : {}),
    name,
    date,
    amount: amt,
    verified: r.thresholdTriggered || verified > 0 ? verified : null,
    unverified: amt - verified,
  });
  const rows = listed.map((x) => toRow(x.name, x.receivedDate, x.amount, x.verifiedUseAmount, x.lender, x));
  const lump = amount - listed.reduce((s, x) => s + x.amount, 0);
  if (lump > 0) {
    const lumpVerified = (r.thresholdTriggered ? r.verifiedApplied : r.verifiedUseAmount) - listed.reduce((s, x) => s + x.verifiedUseAmount, 0);
    const d = r.lumpDetail;
    // 1년 2억만 발동해 합계 칸 확인액을 1년 이내분만 뺀 경우 — 사용처를 기간별로 나눌 수 없어 ⑤~⑨를 비운다
    const uses = d?.uses && presumedUsesTotal(d.uses) === lumpVerified ? d.uses : undefined;
    const row = toRow(
      d?.name || (r.category === "deposit" ? DEPOSIT_LUMP_NAME : LUMP_NAME),
      d?.date ?? "",
      lump,
      lumpVerified,
      r.lumpLender,
      d ? { ...d, uses } : undefined,
    );
    // 현금·예금 인출액은 유가증권 처분 명세보다 위에 적는다
    if (r.category === "deposit") rows.unshift(row);
    else rows.push(row);
  }
  return rows;
}

const BLANK: Buppyo4Summary = {
  amount: null, threshold: null, verified: null, unverified: null, deduction: null, presumed: null, added: null,
};

function summary(r: PresumedInheritanceItemResult | undefined): Buppyo4Summary {
  if (!r) return BLANK;
  if (!r.thresholdTriggered) return { ...BLANK, amount: reportedAmount(r), threshold: false };
  return {
    amount: reportedAmount(r),
    threshold: true,
    verified: r.verifiedApplied,
    unverified: r.unverifiedAmount,
    deduction: r.baseDeductionApplied ? r.baseDeduction : null,
    presumed: r.outcome === "added",
    added: r.addedAmount,
  };
}

/**
 * 부담채무Ⅰ·Ⅱ 줄 (계획서 §2-3). 법은 모든 채무를 합쳐 한 번 계산하는데(§15①2호) 서식은 채권자별로 줄을 나눈다.
 * 모두 금융기관 등이면 Ⅰ 줄이 곧 그 계산이다. 그 밖의 채권자가 있으면 줄별 금액(⑪⑬⑭)만 적고, 줄별로 다시 계산하지 않는다.
 */
function debtSummaries(r: PresumedInheritanceItemResult | undefined, rows: Buppyo4DetailRow[]) {
  const blank = { institution: BLANK, other: BLANK, notes: [] as string[] };
  if (!r || rows.length === 0) return blank;
  if (rows.some((x) => !x.lender)) return { ...blank, notes: [NOTE_DEBT_NO_LENDER, NOTE_DEBT_15_2] };
  if (rows.every((x) => x.lender === "institution")) return { ...blank, institution: summary(r) };

  const lineOf = (lender: PresumedLender): Buppyo4Summary => {
    const own = rows.filter((x) => x.lender === lender);
    if (own.length === 0) return BLANK;
    const sum = (k: "amount" | "verified" | "unverified") => own.reduce((s, x) => s + (x[k] ?? 0), 0);
    return {
      ...BLANK,
      amount: sum("amount"),
      threshold: lender === "institution" ? r.thresholdTriggered : null,
      ...(r.thresholdTriggered ? { verified: sum("verified"), unverified: sum("unverified") } : {}),
    };
  };
  return {
    institution: lineOf("institution"),
    other: lineOf("other"),
    notes: [...(r.thresholdTriggered ? [NOTE_DEBT_COMBINED] : []), NOTE_DEBT_15_2],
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
  const debtRows = debt ? detailRows(debt) : [];
  const debtLines = debtSummaries(debt, debtRows);

  const notes = [
    ...entered.flatMap((k) => presumedReasonLines(k.result).map((line) => `${k.noteLabel}: ${line}`)),
    ...(debt ? presumedReasonLines(debt).map((line) => `부담채무: ${line}`) : []),
    ...(items.some((r) => r.thresholdTriggered && !r.baseDeductionApplied) ? [NOTE_NO_DEDUCTION] : []),
    ...debtLines.notes,
  ];

  return {
    assets: kinds.map((k) => ({ code: k.code, ...summary(k.result) })),
    assetTotal: entered.length > 0 ? entered.reduce((s, k) => s + k.result.addedAmount, 0) : null,
    debtInstitution: debtLines.institution,
    debtOther: debtLines.other,
    debtTotal: debt ? debt.addedAmount : null,
    total: detail.total,
    assetRows: entered.flatMap((k) => detailRows(k.result, k.code)),
    debtRows,
    notes,
  };
}
