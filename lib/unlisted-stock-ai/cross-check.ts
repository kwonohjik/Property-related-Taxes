/**
 * 결정론 검산 (LLM 없음 · 설계 §7.5 · 계획 §2.2·§3.4) — **값을 고쳐 넣지 않는다.** 어긋나면 finding만 낸다.
 *
 * - `mismatch`: 추출 오류인지 원본 인쇄 오기인지 사용자에게 묻는다(PR-3 J-12 질문).
 * - `info`: 텍스트 층에서 숫자를 못 찾음(V-7 — 굵은 글씨는 텍스트 층에 없다)처럼 질문까지는 하지 않는 것.
 * 등식 목록은 평가셋 자체 검산기(저장소 밖 `tools/selfcheck.mjs`)와 같다 — 30칸이 비어도 46은 (21 − 28 + 29) + 45 + 64.
 */
import type { ExtractedDocument, Form3Doc, Form15Doc, Form50eulDoc, BalanceSheetDoc, SourcedAmount } from "./document-schemas";
import { quoteAgreesWithAmount, textCheck } from "./evidence";

export type CrossCheckKind =
  | "form3_identity"
  | "form15_row_sum"
  | "form15_vs_form3"
  | "form50eul_row"
  | "form50eul_total"
  | "bs_section_sum"
  | "bs_balance"
  | "income_vs_form3"
  | "delta_book_vs_bs"
  | "identity_mismatch"
  | "quote_unparseable"
  | "quote_amount_mismatch"
  | "amount_without_quote"
  | "text_layer_not_found"
  // 분류·추출 단계(classify.ts · pipeline.ts)
  | "duplicate_document"
  | "missing_fiscal_year"
  | "basis_date_mismatch"
  | "extraction_failed";

export type CrossCheckFinding = {
  id: string;
  kind: CrossCheckKind;
  severity: "mismatch" | "info";
  docRefs: string[];
  expected?: number;
  actual?: number;
  diff?: number;
  message: string;
};

const v = (x: SourcedAmount | undefined): number => x?.amount ?? 0;

function eq(
  out: CrossCheckFinding[],
  kind: CrossCheckKind,
  docRefs: string[],
  label: string,
  expected: number,
  actual: number,
): void {
  if (expected === actual) return;
  out.push({
    id: `${kind}:${docRefs.join("+")}:${label}`,
    kind,
    severity: "mismatch",
    docRefs,
    expected,
    actual,
    diff: actual - expected,
    message: `${label} — 적힌 값 ${expected.toLocaleString("ko-KR")} · 계산 값 ${actual.toLocaleString("ko-KR")}`,
  });
}

export function checkForm3Identities(docKey: string, d: Form3Doc): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  const c = (k: string) => v(d.codes[k]);
  const r = [docKey];
  eq(out, "form3_identity", r, "제3호 01 + 02 − 03 = 04", c("04"), c("01") + c("02") - c("03"));
  eq(out, "form3_identity", r, "제3호 04 + 05 − 54 = 06", c("06"), c("04") + c("05") - c("54"));
  eq(out, "form3_identity", r, "제3호 21 = 18 − 19 + 20", c("21"), c("18") - c("19") + c("20"));
  eq(out, "form3_identity", r, "제3호 28 = 26 + 27", c("28"), c("26") + c("27"));
  eq(out, "form3_identity", r, "제3호 46 = (21 − 28 + 29) + 45 + 64", c("46"), c("21") - c("28") + c("29") + c("45") + c("64"));
  eq(out, "form3_identity", r, "제3호 41 = 38 − 39 + 58 + 40", c("41"), c("38") - c("39") + c("58") + c("40"));
  eq(out, "form3_identity", r, "제3호 45 = 41 − 44", c("45"), c("41") - c("44"));
  return out;
}

const SIDE_LABEL = { addback: "익금산입·손금불산입", deduction: "손금산입·익금불산입" } as const;

export function checkForm15RowSums(docKey: string, d: Form15Doc): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  for (const side of ["addback", "deduction"] as const) {
    const total = d.totals[side];
    if (!total) continue;
    const sum = d.rows.filter((row) => row.side === side).reduce((a, row) => a + row.amount.amount, 0);
    eq(out, "form15_row_sum", [docKey], `제15호 ${SIDE_LABEL[side]} 행 합 = 합계`, total.amount, sum);
  }
  return out;
}

export function checkForm15VsForm3(f15Key: string, f15: Form15Doc, f3Key: string, f3: Form3Doc): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  const refs = [f15Key, f3Key];
  if (f15.totals.addback) eq(out, "form15_vs_form3", refs, "제15호 익금산입 합계 = 제3호 02", v(f3.codes["02"]), f15.totals.addback.amount);
  if (f15.totals.deduction) eq(out, "form15_vs_form3", refs, "제15호 손금산입 합계 = 제3호 03", v(f3.codes["03"]), f15.totals.deduction.amount);
  return out;
}

export function checkForm50eul(docKey: string, d: Form50eulDoc): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  d.rows.forEach((row, i) =>
    eq(out, "form50eul_row", [docKey], `제50호(을) ${i + 1}행 「${row.account}」 기초 − 감소 + 증가 = 기말`, row.ending.amount, row.opening.amount - row.decrease.amount + row.increase.amount),
  );
  const cols = ["opening", "decrease", "increase", "ending"] as const;
  const rowSum = (col: (typeof cols)[number]) => d.rows.reduce((a, row) => a + row[col].amount, 0);
  const off = cols.filter((col) => d.totals[col] && d.totals[col]!.amount !== rowSum(col));
  // N-1: 행 등식이 전부 맞고 한 열 합계만 어긋나며, 그 열을 행 합으로 바꾸면 합계 줄 「기초 − 감소 + 증가 = 기말」이 맞는다 → 원문 합계 인쇄 오류
  const used = (col: (typeof cols)[number]) => (col === off[0] ? rowSum(col) : (d.totals[col]?.amount ?? rowSum(col)));
  const printTypo = out.length === 0 && off.length === 1 && used("opening") - used("decrease") + used("increase") === used("ending");
  for (const col of cols) {
    const total = d.totals[col];
    if (!total) continue;
    if (printTypo && col === off[0]) {
      const sum = rowSum(col);
      out.push({
        id: `form50eul_total:${docKey}:제50호(을) ${COL_LABEL[col]} 행 합 = 합계`, kind: "form50eul_total", severity: "mismatch", docRefs: [docKey],
        expected: total.amount, actual: sum, diff: sum - total.amount,
        message: `제50호(을) ${COL_LABEL[col]} 합계 — 원문 합계 인쇄 오류로 보입니다(원문 ${total.quote || total.amount.toLocaleString("ko-KR")} · 행 합 ${sum.toLocaleString("ko-KR")} · 기초 − 감소 + 증가 = 기말 검산 일치). 평가에는 행 값을 씁니다`,
      });
      continue;
    }
    eq(out, "form50eul_total", [docKey], `제50호(을) ${COL_LABEL[col]} 행 합 = 합계`, total.amount, rowSum(col));
  }
  return out;
}
const COL_LABEL = { opening: "기초", decrease: "감소", increase: "증가", ending: "기말" } as const;

const SECTION_LABEL = { asset: "자산", liability: "부채", equity: "자본" } as const;
const SECTION_TOTAL = { asset: "totalAssets", liability: "totalLiabilities", equity: "totalEquity" } as const;

export function checkBalanceSheet(docKey: string, d: BalanceSheetDoc): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  for (const section of ["asset", "liability", "equity"] as const) {
    const total = d.totals[SECTION_TOTAL[section]];
    if (!total) continue;
    const sum = d.lines
      .filter((l) => l.section === section && !l.isSubtotal)
      .reduce((a, l) => a + (l.isContra ? -l.amount.amount : l.amount.amount), 0);
    eq(out, "bs_section_sum", [docKey], `재무상태표 ${SECTION_LABEL[section]} 계정 합 = ${SECTION_LABEL[section]}총계`, total.amount, sum);
  }
  const { totalAssets, totalLiabilities, totalEquity, totalLiabilitiesAndEquity } = d.totals;
  if (totalAssets && totalLiabilities && totalEquity) {
    eq(out, "bs_balance", [docKey], "재무상태표 자산 = 부채 + 자본", totalAssets.amount, totalLiabilities.amount + totalEquity.amount);
  }
  if (totalAssets && totalLiabilitiesAndEquity) {
    eq(out, "bs_balance", [docKey], "재무상태표 자산총계 = 부채와 자본총계", totalAssets.amount, totalLiabilitiesAndEquity.amount);
  }
  return out;
}

/** 계정 순액 = 그 줄 − 바로 아래 이어지는 차감 계정들(대손충당금·감가상각누계액 등) */
function bsNetByPattern(d: BalanceSheetDoc, pattern: RegExp): number | null {
  const assets = d.lines.filter((l) => l.section === "asset" && !l.isSubtotal);
  let found = false;
  let net = 0;
  assets.forEach((l, i) => {
    if (l.isContra || !pattern.test(l.account)) return;
    found = true;
    net += l.amount.amount;
    for (let j = i + 1; j < assets.length && assets[j].isContra; j++) net -= assets[j].amount.amount;
  });
  return found ? net : null;
}

const DELTA_BS = [
  { kind: "land", label: "토지", pattern: /토지/ },
  { kind: "building", label: "건물", pattern: /건물/ },
] as const;

export function checkDeltaBookVsBs(
  deltaKey: string,
  delta: Extract<ExtractedDocument, { kind: "delta_data" }>["data"],
  bsKey: string,
  bs: BalanceSheetDoc,
): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  for (const { kind, label, pattern } of DELTA_BS) {
    const rows = delta.realEstateRows.filter((r) => r.kind === kind);
    if (rows.length === 0) continue;
    const net = bsNetByPattern(bs, pattern);
    if (net === null) continue;
    eq(out, "delta_book_vs_bs", [deltaKey, bsKey], `평가차이 자료 ${label} 장부가액 합 = 재무상태표 ${label}(순액)`, net, rows.reduce((a, r) => a + r.bookAmount.amount, 0));
  }
  return out;
}

const normBizNo = (s: string) => s.replace(/[^\d*]/g, "");
const normCorp = (s: string) => s.replace(/㈜/g, "(주)").replace(/주식회사/g, "(주)").replace(/\s/g, "");

/** 사업자등록번호는 두 값이 모두 숫자인 자리만 비교한다(가린 자리 「*」는 건너뜀) */
function bizNoConflicts(a: string, b: string): boolean {
  const x = normBizNo(a);
  const y = normBizNo(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== "*" && y[i] !== "*" && x[i] !== y[i]) return true;
  }
  return false;
}

function docIdentity(d: ExtractedDocument): { corpName: string; bizNo: string } {
  const x = d.data as { corpName?: string; bizNo?: string };
  return { corpName: x.corpName ?? "", bizNo: x.bizNo ?? "" };
}

/** 쪽 번호 표기 — 이어진 쪽은 「4~8」, 떨어진 쪽은 「·」 */
export function pagesLabel(pages: number[]): string {
  const ps = [...new Set(pages)].sort((x, y) => x - y);
  const runs: string[] = [];
  for (let i = 0; i < ps.length; i++) {
    let j = i;
    while (j + 1 < ps.length && ps[j + 1] === ps[j] + 1) j++;
    runs.push(j > i ? `${ps[i]}~${ps[j]}` : `${ps[i]}`);
    i = j;
  }
  return `${runs.join("·")}쪽`;
}

export function checkIdentity(docs: readonly ExtractedDocument[]): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  // N-2: 서로 맞는 번호끼리 묶어 한 줄로 — 어느 쪽이 어느 번호인지 쪽 번호를 붙인다(가린 자리 「*」는 건너뜀)
  const groups: { bizNo: string; docs: ExtractedDocument[] }[] = [];
  for (const d of docs.filter((x) => normBizNo(docIdentity(x).bizNo).length > 0)) {
    const g = groups.find((x) => !bizNoConflicts(x.bizNo, docIdentity(d).bizNo));
    if (g) g.docs.push(d);
    else groups.push({ bizNo: docIdentity(d).bizNo, docs: [d] });
  }
  if (groups.length > 1) {
    out.push({
      id: `identity_mismatch:${groups.map((g) => g.docs[0].docKey).join("+")}:bizNo`,
      kind: "identity_mismatch",
      severity: "mismatch",
      docRefs: groups.flatMap((g) => g.docs.map((d) => d.docKey)),
      message: `사업자등록번호가 문서마다 다릅니다 — ${groups.map((g) => `${g.bizNo}(${pagesLabel(g.docs.flatMap((d) => d.pages))})`).join(" · ")}. 같은 법인의 서류인지 확인하세요 — 숫자 계산에는 쓰지 않습니다`,
    });
  }
  const withName = docs.filter((d) => normCorp(docIdentity(d).corpName).length > 0);
  const nameBase = withName[0];
  for (const d of withName.slice(1)) {
    if (normCorp(docIdentity(nameBase).corpName) !== normCorp(docIdentity(d).corpName)) {
      out.push({
        id: `identity_mismatch:${nameBase.docKey}+${d.docKey}:corpName`,
        kind: "identity_mismatch",
        severity: "mismatch",
        docRefs: [nameBase.docKey, d.docKey],
        message: `법인명이 다릅니다 — ${docIdentity(nameBase).corpName} · ${docIdentity(d).corpName}`,
      });
    }
  }
  return out;
}

/** 문서 안의 SourcedAmount 전부(경로 포함) */
export function sourcedAmounts(value: unknown, path = ""): { path: string; amount: SourcedAmount }[] {
  if (Array.isArray(value)) return value.flatMap((x, i) => sourcedAmounts(x, `${path}[${i}]`));
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (typeof o.amount === "number" && typeof o.quote === "string" && typeof o.page === "number") {
      return [{ path, amount: o as SourcedAmount }];
    }
    return Object.entries(o).flatMap(([k, x]) => sourcedAmounts(x, path ? `${path}.${k}` : k));
  }
  return [];
}

export function checkQuotes(d: ExtractedDocument): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  for (const { path, amount } of sourcedAmounts(d.data)) {
    const base = { docRefs: [d.docKey] };
    if (amount.quote.trim() === "") {
      if (amount.amount !== 0) {
        out.push({ ...base, id: `amount_without_quote:${d.docKey}:${path}`, kind: "amount_without_quote", severity: "mismatch", actual: amount.amount, message: `${path} — 인쇄 근거 없이 금액 ${amount.amount.toLocaleString("ko-KR")}이 옮겨졌습니다` });
      }
      continue;
    }
    const agree = quoteAgreesWithAmount(amount.quote, amount.amount);
    if (agree === "unparseable") {
      out.push({ ...base, id: `quote_unparseable:${d.docKey}:${path}`, kind: "quote_unparseable", severity: "mismatch", actual: amount.amount, message: `${path} — 인쇄된 숫자 「${amount.quote}」를 읽을 수 없습니다(콤마 자리가 맞지 않음 — 인쇄 오기일 수 있음)` });
    } else if (agree === "differs") {
      out.push({ ...base, id: `quote_amount_mismatch:${d.docKey}:${path}`, kind: "quote_amount_mismatch", severity: "mismatch", actual: amount.amount, message: `${path} — 옮긴 금액 ${amount.amount.toLocaleString("ko-KR")}이 인쇄 「${amount.quote}」와 다릅니다` });
    }
  }
  return out;
}

export type PageLookup = (fileIndex: number, page: number) => { hasTextLayer: boolean; text: string } | undefined;

/** 텍스트 층이 있는 쪽에서 숫자를 못 찾으면 정보(질문 아님 — V-7: 굵은 글씨는 텍스트 층에 없다) */
export function checkTextLayer(d: ExtractedDocument, pages: PageLookup): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  for (const { path, amount } of sourcedAmounts(d.data)) {
    // 숫자 없는 인쇄(빈 칸·「-」)는 텍스트에서 찾을 것이 없다
    if (!/\d/.test(amount.quote) || amount.page <= 0) continue;
    if (textCheck(amount.quote, pages(d.fileIndex, amount.page)) === "mismatch") {
      out.push({ id: `text_layer_not_found:${d.docKey}:${path}`, kind: "text_layer_not_found", severity: "info", docRefs: [d.docKey], message: `${path} — 「${amount.quote}」를 ${amount.page}쪽 텍스트에서 찾지 못했습니다(굵은 글씨·이미지 숫자일 수 있음)` });
    }
  }
  return out;
}

/** 전 문서 검산 — 연도는 추출한 사업연도 종료일 문자열로 짝짓는다 */
export function runCrossCheck(docs: readonly ExtractedDocument[], pages?: PageLookup): CrossCheckFinding[] {
  const out: CrossCheckFinding[] = [];
  const form3 = docs.filter((d): d is Extract<ExtractedDocument, { kind: "form3" }> => d.kind === "form3");
  for (const d of docs) {
    out.push(...checkQuotes(d));
    if (pages) out.push(...checkTextLayer(d, pages));
    if (d.kind === "form3") out.push(...checkForm3Identities(d.docKey, d.data));
    if (d.kind === "form15") {
      out.push(...checkForm15RowSums(d.docKey, d.data));
      const f3 = form3.find((x) => x.data.fiscalYearEnd === d.data.fiscalYearEnd);
      if (f3) out.push(...checkForm15VsForm3(d.docKey, d.data, f3.docKey, f3.data));
    }
    if (d.kind === "form50eul") out.push(...checkForm50eul(d.docKey, d.data));
    if (d.kind === "bs_fiscal" || d.kind === "bs_valuation") out.push(...checkBalanceSheet(d.docKey, d.data));
    if (d.kind === "income_stmt") {
      const f3 = form3.find((x) => x.data.fiscalYearEnd === d.data.fiscalYearEnd);
      if (f3 && d.data.items.netIncome) eq(out, "income_vs_form3", [d.docKey, f3.docKey], "손익계산서 당기순이익 = 제3호 01", v(f3.data.codes["01"]), d.data.items.netIncome.amount);
    }
  }
  const delta = docs.find((d): d is Extract<ExtractedDocument, { kind: "delta_data" }> => d.kind === "delta_data");
  // 평가기준일 재무상태표(D-12)와 대조한다
  const bs = docs.find((d): d is Extract<ExtractedDocument, { kind: "bs_fiscal" | "bs_valuation" }> => d.kind === "bs_valuation");
  if (delta && bs) out.push(...checkDeltaBookVsBs(delta.docKey, delta.data, bs.docKey, bs.data));
  out.push(...checkIdentity(docs));
  return out;
}
