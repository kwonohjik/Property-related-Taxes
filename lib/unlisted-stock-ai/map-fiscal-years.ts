/**
 * 별지 부표3 제6쪽(각 사업연도 순손익액 ①~㉒) 기계 매핑 — 계획 §3.5 · 설계 §7.6. 순수 함수.
 *
 * - 칸 값은 **문서에서 옮긴 것만** 담는다. 판단이 필요한 자리(J-n)·금액이 없는 자리는 `pending`으로 남긴다(D-3).
 * - ⑧ = 제3호 21(= 18 − 19 + 20, 법인세 가산세 포함) + 41(토지등 양도소득 법인세) + 61·62(미환류소득 법인세). **18 + 45가 아니다**
 *   (45는 기납부세액을 뺀 납부액 — 사례 K 2022는 45가 인쇄 오기). 07 ≠ 0이면 21 대신 J-14 · 29·63 ≠ 0이면 진행 차단(V-15).
 * - ⑨ = 기타사항 연도별 지방소득세 + 농어촌특별세(총결정세액). 코드 17(감면세액)은 넣지 않는다.
 * - ⑦·㉒ = 0(V-27) — 칸을 만들지 않는다.
 * - 인쇄 문자열(quote)이 금액과 맞지 않는 출처는 칸에 넣지 않고 J-12로 남긴다(인쇄 오기를 조용히 쓰지 않는다).
 * - 사업연도 = 평가기준일 전에 끝난 제3호 사업연도 중 최근 3개(종료일 최신순 = ×3·×2·×1). 모자라면 그 자리는 null.
 * - 질문은 문서에 근거가 있을 때만(D-18). 서식으로 판정할 수 없는 J-9·J-10·J-15는 전체 1회(`outsideDocuments`).
 * - 조문이 「빼지 않음」을 정하는 행(P-1 충당금·준비금·평가손실 · P-2 익금산입 항목 · P-3 제3호 05와 같은 기부금 한도초과 행)은
 *   질문 대신 자동 판정(`auto`)으로 남긴다 — 계획 `unlisted-stock-pdf-net-asset-automation.plan.md` §9.
 */
import type { ExtractedDocument, Form15Doc, Form3Doc, SourcedAmount } from "./document-schemas";
import { matchForm15Rule, isOtherOutflow, needsJ4, isDepreciationReversal, autoNoneJ4, isDonationExcessRow, isForexRow, type FyAmountField, type Form15Side } from "./mapping-dictionary";
import { quoteAgreesWithAmount } from "./evidence";
import type { PendingItem } from "./pending";

export type AmountSource = { docKey: string; path: string; page: number; amount: number };

export type MappedFiscalYear = {
  fiscalYearStart: string;
  fiscalYearEnd: string;
  values: Partial<Record<FyAmountField, number>>;
  sources: Partial<Record<FyAmountField, AmountSource[]>>;
};

export type FiscalYearMapping = {
  years: [MappedFiscalYear | null, MappedFiscalYear | null, MappedFiscalYear | null];
  pending: PendingItem[];
  blockers: string[];
};

type DocOf<K extends ExtractedDocument["kind"]> = Extract<ExtractedDocument, { kind: K }>;

/** 숫자 없는 빈 칸(quote "" · amount 0)은 출처가 아니다 */
const isBlank = (s: SourcedAmount) => s.amount === 0 && !/\d/.test(s.quote);

class YearBuilder {
  readonly year: MappedFiscalYear;
  constructor(
    start: string,
    end: string,
    private readonly pending: PendingItem[],
  ) {
    this.year = { fiscalYearStart: start, fiscalYearEnd: end, values: {}, sources: {} };
  }

  /** 출처를 칸에 더한다. 인쇄 문자열이 금액과 다르면 넣지 않고 J-12. 칸 하나에 나쁜 출처가 있으면 칸 전체를 비운다. */
  add(field: FyAmountField, docKey: string, path: string, s: SourcedAmount): void {
    if (isBlank(s)) return;
    const end = this.year.fiscalYearEnd;
    if (quoteAgreesWithAmount(s.quote, s.amount) !== "ok") {
      this.pending.push({ id: `J-12:${docKey}:${path}`, code: "J-12", fiscalYearEnd: end, docKey, path, field, quote: s.quote, amount: null });
      this.poisoned.add(field);
      return;
    }
    (this.year.sources[field] ??= []).push({ docKey, path, page: s.page, amount: s.amount });
    this.year.values[field] = (this.year.values[field] ?? 0) + s.amount;
  }

  private readonly poisoned = new Set<FyAmountField>();

  finish(): MappedFiscalYear {
    for (const f of this.poisoned) {
      delete this.year.values[f];
      delete this.year.sources[f];
    }
    return this.year;
  }
}

function mapForm3(b: YearBuilder, f3: DocOf<"form3">, pending: PendingItem[], blockers: string[]): void {
  const c = (code: string) => f3.data.codes[code];
  const end = f3.data.fiscalYearEnd;
  const put = (field: FyAmountField, code: string) => {
    const s = c(code);
    if (s) b.add(field, f3.docKey, `codes.${code}`, s);
  };
  if (c("06")) put("taxableIncome", "06");
  else pending.push({ id: `missing_amount:${end}:taxableIncome`, code: "missing_amount", fiscalYearEnd: end, docKey: f3.docKey, field: "taxableIncome" });
  put("addCarriedDonation", "54");
  put("subDonationExcess", "05");

  for (const code of ["29", "63"]) {
    if ((c(code)?.amount ?? 0) !== 0) {
      blockers.push(`${end} 사업연도 제3호 ${code}의 금액이 있습니다 — ⑧(법인세) 산입 근거를 확인하지 못해 이 기능에서는 진행하지 않습니다(V-15).`);
    }
  }
  if ((c("07")?.amount ?? 0) !== 0) {
    // 21 대신 J-14(이월결손금 공제 전 소득 기준 세액) — 서식 08·09가 0으로 적혀 있을 수 있어 칸값으로 다시 계산하지 않는다
    pending.push({ id: `J-14:${end}`, code: "J-14", fiscalYearEnd: end, docKey: f3.docKey, field: "subCorporateTax", amount: c("21")?.amount ?? null });
  } else if (c("21")) put("subCorporateTax", "21");
  else pending.push({ id: `missing_amount:${end}:subCorporateTax`, code: "missing_amount", fiscalYearEnd: end, docKey: f3.docKey, field: "subCorporateTax" });
  for (const code of ["41", "61", "62"]) put("subCorporateTax", code);
}

const NONE = { code: "J-4" as const, target: "none" as const };
const SIDE_LABEL: Record<Form15Side, string> = { addback: "익금산입·손금불산입", deduction: "손금산입·익금불산입" };

function mapForm15(b: YearBuilder, f15: Form15Doc & { docKey: string }, pending: PendingItem[], reversals: { label: string; amount: number }[], form3Code05: number): void {
  const end = b.year.fiscalYearEnd;
  f15.rows.forEach((row, i) => {
    const side = row.side as Form15Side;
    const rule = matchForm15Rule(side, row.account);
    const path = `rows[${i}].amount`;
    const base = { fiscalYearEnd: end, docKey: f15.docKey, rowIndex: i, account: row.account, disposition: row.disposition };
    const agreed = quoteAgreesWithAmount(row.amount.quote, row.amount.amount) === "ok";
    const amountOrNull = agreed ? row.amount.amount : null;
    if (!rule) {
      if ((isDepreciationReversal(side, row.account) || isForexRow(row.account)) && amountOrNull !== null) {
        reversals.push({ label: `${end.slice(0, 4)} 제15호 ${row.account}(${SIDE_LABEL[side]})`, amount: amountOrNull });
      }
      if (!needsJ4(side, row.account, row.disposition)) return;
      const none = autoNoneJ4(side, row.account, row.disposition);
      const doubled = isDonationExcessRow(side, row.account) && amountOrNull !== null && form3Code05 !== 0 && amountOrNull === form3Code05;
      const auto = none
        ? { answer: NONE, ...none }
        : doubled
          ? { answer: NONE, basis: "기부금 한도초과액은 제3호 05로 ⑮에 이미 들어갔습니다(작성방법 9) — 같은 금액을 다시 빼지 않습니다" }
          : undefined;
      pending.push({ id: `J-4:${f15.docKey}:${i}`, code: "J-4", ...base, amount: amountOrNull, quote: row.amount.quote, ...(auto ? { auto } : {}) });
      return;
    }
    switch (rule.mode) {
      case "exclude":
        return;
      case "auto":
        b.add(rule.target, f15.docKey, path, row.amount);
        return;
      case "auto_if_other_outflow":
        if (isOtherOutflow(row.disposition)) b.add(rule.target, f15.docKey, path, row.amount);
        else pending.push({ id: `J-13:${f15.docKey}:${i}`, code: "J-13", ...base, field: rule.target, amount: amountOrNull, quote: row.amount.quote });
        return;
      case "j4_suggest":
        pending.push({ id: `J-4:${f15.docKey}:${i}`, code: "J-4", ...base, field: rule.target, amount: amountOrNull, quote: row.amount.quote });
        return;
    }
  });
}

export function mapFiscalYears(bundle: readonly ExtractedDocument[], evaluationDate: string): FiscalYearMapping {
  const pending: PendingItem[] = [];
  const blockers: string[] = [];
  const firstBy = <K extends ExtractedDocument["kind"]>(kind: K, end: string) =>
    bundle.find((d): d is DocOf<K> => d.kind === kind && (d.data as { fiscalYearEnd?: string }).fiscalYearEnd === end);

  // 같은 종료일이 여럿이면 첫 문서(중복은 classify의 duplicate_document finding이 따로 묻는다)
  const ends = [
    ...new Set(
      bundle
        .filter((d): d is DocOf<"form3"> => d.kind === "form3")
        .map((d) => d.data.fiscalYearEnd)
        .filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e) && (!evaluationDate || e < evaluationDate)),
    ),
  ]
    .sort()
    .reverse()
    .slice(0, 3);

  const misc = bundle.find((d): d is DocOf<"misc_notes"> => d.kind === "misc_notes");
  const reversals: { label: string; amount: number }[] = [];
  const years = ([0, 1, 2] as const).map((slot) => {
    const end = ends[slot];
    if (!end) return null;
    const f3 = firstBy("form3", end)!;
    const b = new YearBuilder((f3.data as Form3Doc).fiscalYearStart, end, pending);
    mapForm3(b, f3, pending, blockers);

    const f15 = firstBy("form15", end);
    if (f15) mapForm15(b, { ...(f15.data as Form15Doc), docKey: f15.docKey }, pending, reversals, (f3.data as Form3Doc).codes["05"]?.amount ?? 0);
    else pending.push({ id: `missing_amount:${end}:form15`, code: "missing_amount", fiscalYearEnd: end });

    const local = misc?.data.yearlyLocalTaxes.findIndex((t) => t.fiscalYearEnd === end) ?? -1;
    if (misc && local >= 0) {
      const t = misc.data.yearlyLocalTaxes[local];
      b.add("subAdditionalTaxes", misc.docKey, `yearlyLocalTaxes[${local}].localIncomeTax`, t.localIncomeTax);
      b.add("subAdditionalTaxes", misc.docKey, `yearlyLocalTaxes[${local}].farmSurtax`, t.farmSurtax);
    } else {
      pending.push({ id: `missing_amount:${end}:subAdditionalTaxes`, code: "missing_amount", fiscalYearEnd: end, field: "subAdditionalTaxes" });
    }
    return b.finish();
  });
  // 서식으로 판정할 수 없는 사항 — 연도별이 아니라 전체 1회(D-18). 「있음」이면 연도별 금액을 받는다(답 반영 PR-3d)
  if (ends.length > 0) {
    pending.push({ id: "J-9", code: "J-9", outsideDocuments: true, related: reversals.length ? reversals : undefined });
    pending.push({ id: "J-10", code: "J-10", outsideDocuments: true });
    // P-5: 외국법인세액(§56④2가 괄호 — §57 세액공제분 · §18의4 대상 배당분) — 공제감면세액(제3호 17·19)이 0이고 수입배당금 행이 없는 연도는 0.
    // 모든 연도가 그렇다면 묻지 않는다(외국납부세액공제가 17·19 중 어디에 들어가는지 서식 작성방법이 말하지 않아 둘 다 본다 — V-5)
    const dividends = ends.flatMap((end) => {
      const f15 = firstBy("form15", end);
      return f15 ? (f15.data as Form15Doc).rows.filter((r) => /수입배당금/.test(r.account)).map((r) => ({ label: `${end.slice(0, 4)} 제15호 ${r.account}`, amount: r.amount.amount })) : [];
    });
    const foreignPossible = ends.some((end) => {
      const c = (firstBy("form3", end)!.data as Form3Doc).codes;
      return (c["17"]?.amount ?? 0) !== 0 || (c["19"]?.amount ?? 0) !== 0 || !firstBy("form15", end);
    });
    if (foreignPossible || dividends.length) pending.push({ id: "J-15", code: "J-15", outsideDocuments: true, related: dividends.length ? dividends : undefined });
  }
  return { years: [years[0], years[1], years[2]], pending, blockers };
}
