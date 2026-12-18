/**
 * 직접 작성 자료 입력란(회사 기본정보 · 평가차이 자료) — 계획 `unlisted-stock-pdf-v3-kind-and-missing-forms.plan.md` §3. 순수 함수.
 *
 * - 두 자료는 정해진 서식이 없어 사용자가 따로 작성한다(Q-3). 분석 결과 화면 맨 위 입력란이 그 자료를 받고, 올린 자료가 있으면 채워 둔다.
 * - 입력란 → 묶음의 `corp_info`·`delta_data` 문서를 바꾼다(`applyManualDocs`). 매핑·질문은 지금 경로 그대로 돈다.
 * - 인쇄 숫자가 금액과 어긋난 칸은 빈 칸으로 두고 인쇄 문자열을 보인다(§3.3 ②) — 값은 입력란 한 곳에서 고친다.
 * - 표가 비었으면 「있음 / 없음」을 골라야 한다(Q-6 (a)). 필수 칸이 빈 행부터는 문서에 넣지 않는다 — 행 번호(질문 id)가 밀리지 않게 앞에서부터만 넣는다.
 */
import type { CrossCheckFinding } from "./cross-check";
import { checkDeltaBookVsBs } from "./cross-check";
import type { ExtractedDocument, SourcedAmount } from "./document-schemas";
import { quoteAgreesWithAmount } from "./evidence";
import type { DraftCapitalChange } from "./map-net-asset";
import type { UnlistedAiAnswers } from "./answers";

/** 금액 칸 — value null = 빈 칸 · printed = 문서 인쇄가 금액과 어긋나 비워 둔 칸의 인쇄 문자열 */
export type Cell = { value: number | null; page: number; printed?: string };
export type CapitalKind = DraftCapitalChange["changeType"];

export type CapitalRowDraft = { kind: CapitalKind | ""; date: string; shares: Cell; price: Cell };
export type CorpDraft = {
  /** 올린 자료(없으면 직접 입력) */
  source?: { docKey: string; pages: number[] };
  corpName: string;
  representative: string;
  bizNo: string;
  businessStartDate: string;
  faceValue: Cell;
  totalShares: Cell;
  capital: Cell;
  /** 자본금 변동 있음/없음 — 미선택 null(Q-6) */
  hasCapitalChanges: boolean | null;
  capitalChanges: CapitalRowDraft[];
  /** 문서에 적힌 평가기준일 — 고치지 않는다(다르면 고지만, D-19) */
  documentEvaluationDate: string;
};

export type RealEstateDraft = {
  kind: "land" | "building" | "other" | "";
  label: string;
  acquisitionDate: string;
  book: Cell;
  standardPrice: Cell;
  mortgage: Cell;
  acquisitionCost: Cell;
  depreciation: Cell;
};
export type SecurityDraft = { issuer: string; shares: Cell; ratio: string; acquisitionCost: Cell; book: Cell; supplementary: Cell };
export type OtherDraft = { category: "asset" | "liability" | ""; bsAccount: string; label: string; book: Cell; evaluation: Cell };
export type DeltaDraft = {
  source?: { docKey: string; pages: number[] };
  /** 평가차이 있음/없음 — 미선택 null(Q-6) */
  has: boolean | null;
  realEstate: RealEstateDraft[];
  securities: SecurityDraft[];
  others: OtherDraft[];
};
export type ManualDocsDraft = { corp: CorpDraft; delta: DeltaDraft };

/** 입력란 필수 칸 문장 + 그 칸(화면이 「그 칸으로 이동」에 쓴다) */
export type ManualDocsIssue = { text: string; testId: string };

type DocOf<K extends ExtractedDocument["kind"]> = Extract<ExtractedDocument, { kind: K }>;

const MANUAL_CORP_KEY = "manual:corp_info";
const MANUAL_DELTA_KEY = "manual:delta_data";

export const emptyCell = (): Cell => ({ value: null, page: 0 });
const isBlank = (s: SourcedAmount) => s.amount === 0 && !/\d/.test(s.quote);

/** 문서 금액 → 칸. 빈 칸은 빈 칸, 인쇄와 어긋나면 빈 칸 + 인쇄 문자열 */
export function cellFrom(s: SourcedAmount): Cell {
  if (isBlank(s)) return emptyCell();
  if (quoteAgreesWithAmount(s.quote, s.amount) === "ok") return { value: s.amount, page: s.page };
  return { value: null, page: s.page, printed: s.quote };
}

/** 칸 → 문서 금액(빈 칸 = 「문서에 없음」 표현) */
function amountOf(c: Cell): SourcedAmount {
  return c.value === null ? { amount: 0, quote: "", page: 0 } : { amount: c.value, quote: c.value.toLocaleString("en-US"), page: c.page };
}

export const emptyCapitalRow = (): CapitalRowDraft => ({ kind: "", date: "", shares: emptyCell(), price: emptyCell() });
export const emptyRealEstateRow = (): RealEstateDraft => ({
  kind: "", label: "", acquisitionDate: "", book: emptyCell(), standardPrice: emptyCell(), mortgage: emptyCell(), acquisitionCost: emptyCell(), depreciation: emptyCell(),
});
export const emptySecurityRow = (): SecurityDraft => ({ issuer: "", shares: emptyCell(), ratio: "", acquisitionCost: emptyCell(), book: emptyCell(), supplementary: emptyCell() });
export const emptyOtherRow = (): OtherDraft => ({ category: "", bsAccount: "", label: "", book: emptyCell(), evaluation: emptyCell() });

export const isPaidKind = (k: CapitalKind | "") => k === "paid_in" || k === "capital_reduction";

/** 분석이 끝날 때 한 번 — 올린 자료가 있으면 채우고, 없으면 빈 입력란 */
export function draftFromBundle(bundle: readonly ExtractedDocument[]): ManualDocsDraft {
  const corp = bundle.find((d): d is DocOf<"corp_info"> => d.kind === "corp_info");
  const delta = bundle.find((d): d is DocOf<"delta_data"> => d.kind === "delta_data");
  const amount = (key: "totalShares" | "faceValue" | "capital") => {
    const x = corp?.data.amounts.find((a) => a.key === key);
    return x ? cellFrom(x.amount) : emptyCell();
  };
  const changes = corp?.data.capitalChanges ?? [];
  const re = delta?.data.realEstateRows ?? [];
  const sec = delta?.data.securitiesRows ?? [];
  const oth = delta?.data.otherRows ?? [];
  return {
    corp: {
      ...(corp ? { source: { docKey: corp.docKey, pages: corp.pages } } : {}),
      corpName: corp?.data.corpName ?? "",
      representative: corp?.data.representative ?? "",
      bizNo: corp?.data.bizNo ?? "",
      businessStartDate: /^\d{4}-\d{2}-\d{2}$/.test(corp?.data.businessStartDate ?? "") ? corp!.data.businessStartDate : "",
      faceValue: amount("faceValue"),
      totalShares: amount("totalShares"),
      capital: amount("capital"),
      hasCapitalChanges: changes.length > 0 ? true : null,
      capitalChanges: changes.map((x) => ({ kind: x.kind, date: /^\d{4}-\d{2}-\d{2}$/.test(x.date) ? x.date : "", shares: cellFrom(x.shares), price: isPaidKind(x.kind) ? cellFrom(x.pricePerShare) : emptyCell() })),
      documentEvaluationDate: corp?.data.evaluationDate ?? "",
    },
    delta: {
      ...(delta ? { source: { docKey: delta.docKey, pages: delta.pages } } : {}),
      has: re.length + sec.length + oth.length > 0 ? true : null,
      realEstate: re.map((r) => ({
        kind: r.kind, label: r.label, acquisitionDate: r.acquisitionDate, book: cellFrom(r.bookAmount), standardPrice: cellFrom(r.standardPrice),
        mortgage: cellFrom(r.mortgageAmount), acquisitionCost: cellFrom(r.acquisitionCost), depreciation: cellFrom(r.accumulatedDepreciation),
      })),
      securities: sec.map((r) => ({ issuer: r.issuer, shares: cellFrom(r.shares), ratio: r.ratio, acquisitionCost: cellFrom(r.acquisitionCost), book: cellFrom(r.bookAmount), supplementary: cellFrom(r.supplementaryValue) })),
      others: oth.map((r) => ({ category: r.category, bsAccount: r.bsAccount, label: r.label, book: cellFrom(r.bookAmount), evaluation: cellFrom(r.evaluationAmount) })),
    },
  };
}

// ── 필수 칸 ──

const has = (c: Cell) => c.value !== null;
const positive = (c: Cell) => c.value !== null && c.value > 0;
const iso = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/** 행의 빠진 필수 칸 — 이름 + 칸 testId 꼬리(""이면 행 자체 — 선택 칸이 행의 첫 입력). 빈 배열 = 완전한 행 */
type Missing = { label: string; field: string }[];
const need = (ok: boolean, label: string, field: string): Missing => (ok ? [] : [{ label, field }]);
function capitalRowMissing(r: CapitalRowDraft): Missing {
  return [
    ...need(!!r.kind, "종류", ""),
    ...need(iso(r.date), "일자", "-date"),
    ...need(positive(r.shares), "주식수", "-shares"),
    ...need(!isPaidKind(r.kind) || positive(r.price), r.kind === "paid_in" ? "1주당 납입액" : "1주당 지급액", "-price"),
  ];
}
const realEstateMissing = (r: RealEstateDraft): Missing => [...need(!!r.kind, "구분", ""), ...need(!!r.label.trim(), "자산명", "-label"), ...need(has(r.book), "장부가액", "-book"), ...need(has(r.standardPrice), "기준시가", "-price")];
const securityMissing = (r: SecurityDraft): Missing => [...need(!!r.issuer.trim(), "발행법인", "-issuer"), ...need(positive(r.shares), "보유주식수", "-shares"), ...need(!!r.ratio.trim(), "지분율", "-ratio"), ...need(has(r.book), "장부가액", "-book")];
/** 그 밖의 행 장부가액은 빈 칸 = 장부에 없음(0) — 매핑 규칙 그대로(`map-net-asset.ts` 그 밖의 행) */
const otherMissing = (r: OtherDraft): Missing => [...need(!!r.category, "자산/부채", ""), ...need(!!r.label.trim(), "내용", "-label"), ...need(has(r.evaluation), "평가액", "-eval")];

/** 앞에서부터 완전한 행만 — 빈 행 뒤의 행은 그 행을 채운 뒤에 들어간다(행 번호가 밀리지 않게) */
function completePrefix<T>(rows: readonly T[], missing: (r: T) => Missing): T[] {
  const i = rows.findIndex((r) => missing(r).length > 0);
  return i < 0 ? [...rows] : rows.slice(0, i);
}

export const MANUAL_TID = {
  corp: "unlisted-pdf-corp",
  delta: "unlisted-pdf-delta",
} as const;

export function manualDocsIssues(d: ManualDocsDraft): ManualDocsIssue[] {
  const out: ManualDocsIssue[] = [];
  const c = d.corp;
  const corp = (text: string, field: string) => out.push({ text: `회사 기본정보 — ${text}`, testId: `${MANUAL_TID.corp}-${field}` });
  if (!c.corpName.trim()) corp("법인명을 넣으세요", "name");
  if (!iso(c.businessStartDate)) corp("사업개시일을 넣으세요", "start");
  if (!positive(c.faceValue)) corp("1주당 액면가액을 넣으세요", "face");
  if (!positive(c.totalShares)) corp("발행주식총수를 넣으세요", "total");
  if (c.hasCapitalChanges === null) corp("자본금 변동(증자·감자)이 있는지 고르세요", "changes");
  else if (c.hasCapitalChanges) {
    if (c.capitalChanges.length === 0) corp("자본금 변동 행을 넣거나 「없음」을 고르세요", "changes");
    c.capitalChanges.forEach((r, i) => {
      const m = capitalRowMissing(r);
      if (m.length) corp(`자본금 변동 ${i + 1}행 빈 칸 — ${m.map((x) => x.label).join("·")}`, `change-${i}${m[0].field}`);
    });
  }
  const t = d.delta;
  const delta = (text: string, field: string) => out.push({ text: `평가차이 자료 — ${text}`, testId: `${MANUAL_TID.delta}-${field}` });
  if (t.has === null) delta("토지·건물·주식 등 평가차이가 있는지 고르세요", "has");
  else if (t.has) {
    if (t.realEstate.length + t.securities.length + t.others.length === 0) delta("행을 넣거나 「없음」을 고르세요", "has");
    const rows = <T,>(list: T[], missing: (r: T) => Missing, name: string, prefix: string) =>
      list.forEach((r, i) => { const m = missing(r); if (m.length) delta(`${name} ${i + 1}행 빈 칸 — ${m.map((x) => x.label).join("·")}`, `${prefix}-${i}${m[0].field}`); });
    rows(t.realEstate, realEstateMissing, "부동산", "re");
    rows(t.securities, securityMissing, "주식", "sec");
    rows(t.others, otherMissing, "그 밖의 자산·부채", "oth");
  }
  return out;
}

// ── 묶음 바꾸기 ──

function corpDoc(c: CorpDraft): DocOf<"corp_info"> {
  const changes = c.hasCapitalChanges ? completePrefix(c.capitalChanges, capitalRowMissing) : [];
  return {
    docKey: c.source?.docKey ?? MANUAL_CORP_KEY,
    fileIndex: -1,
    pages: c.source?.pages ?? [],
    kind: "corp_info",
    data: {
      corpName: c.corpName.trim(),
      bizNo: c.bizNo.trim(),
      representative: c.representative.trim(),
      evaluationDate: c.documentEvaluationDate,
      businessStartDate: c.businessStartDate,
      fiscalYearStartMonthDay: "",
      isSme: "not_stated",
      amounts: [
        { key: "totalShares", amount: amountOf(c.totalShares) },
        { key: "faceValue", amount: amountOf(c.faceValue) },
        { key: "capital", amount: amountOf(c.capital) },
      ],
      capitalChanges: changes.map((r) => ({
        date: r.date,
        kind: r.kind as CapitalKind,
        shares: amountOf(r.shares),
        // 무상이면 금액을 남기지 않는다(§1.3 ③)
        pricePerShare: isPaidKind(r.kind) ? amountOf(r.price) : amountOf(emptyCell()),
      })),
    },
  };
}

function deltaDoc(t: DeltaDraft): DocOf<"delta_data"> {
  return {
    docKey: t.source?.docKey ?? MANUAL_DELTA_KEY,
    fileIndex: -1,
    pages: t.source?.pages ?? [],
    kind: "delta_data",
    data: {
      realEstateRows: completePrefix(t.realEstate, realEstateMissing).map((r) => ({
        kind: r.kind as "land" | "building" | "other", label: r.label.trim(), acquisitionDate: r.acquisitionDate, bookAmount: amountOf(r.book), standardPrice: amountOf(r.standardPrice),
        mortgageAmount: amountOf(r.mortgage), acquisitionCost: amountOf(r.acquisitionCost), accumulatedDepreciation: amountOf(r.depreciation),
      })),
      securitiesRows: completePrefix(t.securities, securityMissing).map((r) => ({
        issuer: r.issuer.trim(), shares: amountOf(r.shares), ratio: r.ratio.trim(), acquisitionCost: amountOf(r.acquisitionCost), bookAmount: amountOf(r.book),
        supplementaryValue: amountOf(r.supplementary), hasMarketPrice: "not_stated" as const,
      })),
      otherRows: completePrefix(t.others, otherMissing).map((r) => ({
        category: r.category as "asset" | "liability", bsAccount: r.bsAccount.trim(), label: r.label.trim(), bookAmount: amountOf(r.book), evaluationAmount: amountOf(r.evaluation), basis: "",
      })),
    },
  };
}

/**
 * 입력란으로 묶음을 바꾼다 — `corp_info`는 늘 입력란 문서, `delta_data`는 「있음」일 때만.
 * 토지·건물 장부가액 합 대조(서버가 올린 자료로 한 번 함)는 입력란 값으로 다시 한다(§3.3 ③).
 */
export function applyManualDocs(
  result: { bundle: readonly ExtractedDocument[]; findings: readonly CrossCheckFinding[] },
  draft: ManualDocsDraft,
): { bundle: ExtractedDocument[]; findings: CrossCheckFinding[] } {
  const rest = result.bundle.filter((d) => d.kind !== "corp_info" && d.kind !== "delta_data");
  const delta = draft.delta.has ? deltaDoc(draft.delta) : null;
  const bundle: ExtractedDocument[] = [...rest, corpDoc(draft.corp), ...(delta ? [delta] : [])];
  const findings = result.findings.filter((f) => f.kind !== "delta_book_vs_bs");
  const bs = rest.find((d): d is DocOf<"bs_fiscal" | "bs_valuation"> => d.kind === "bs_valuation");
  if (delta && bs) findings.push(...checkDeltaBookVsBs(delta.docKey, delta.data, bs.docKey, bs.data));
  return { bundle, findings };
}

/**
 * 평가차이 행을 지울 때 답을 옮긴다(§3.3 ⑥) — 질문 id는 행 번호를 쓴다(`J-2:re-1` · `J-3:sec-0` · J-7 답의 `rowId`).
 * 지운 행의 답은 버리고 뒤 행 답의 번호를 하나씩 당긴다.
 */
export function shiftRowAnswers(answers: UnlistedAiAnswers, prefix: "re" | "sec" | "oth", removed: number): UnlistedAiAnswers {
  const rowRe = new RegExp(`^${prefix}-(\\d+)$`);
  const shift = (rowId: string): string | null => {
    const m = rowRe.exec(rowId);
    if (!m) return rowId;
    const n = Number(m[1]);
    if (n === removed) return null;
    return n > removed ? `${prefix}-${n - 1}` : rowId;
  };
  const out: UnlistedAiAnswers = {};
  for (const [id, a] of Object.entries(answers)) {
    const i = id.lastIndexOf(":");
    const next = i < 0 ? id : (() => { const r = shift(id.slice(i + 1)); return r === null ? null : `${id.slice(0, i + 1)}${r}`; })();
    if (next === null) continue;
    out[next] = a && a.code === "J-7" ? { ...a, rows: a.rows.flatMap((r) => { const s = shift(r.rowId); return s === null ? [] : [{ ...r, rowId: s }]; }) } : a;
  }
  return out;
}
