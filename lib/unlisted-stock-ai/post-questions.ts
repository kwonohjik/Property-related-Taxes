/**
 * 매핑 뒤에 더하는 질문 — 검산 불일치 중 **칸에 쓰는 값에 닿는 것만** J-12(D-18) · F-4·F-6(문서 금액을 참고로) ·
 * J-16(하단 묶음) · J-21·J-23·J-24(문서 근거가 있을 때) · F-5 자동 판정. 순수 함수.
 *
 * 칸에 쓰지 않는 값의 불일치(제15호 합계 행 · 사업자등록번호 · 제50호(을) 합계 등)는 질문이 아니라 고지(notices)다.
 */
import type { CrossCheckFinding } from "./cross-check";
import type { ExtractedDocument } from "./document-schemas";
import type { FiscalYearMapping } from "./map-fiscal-years";
import type { NetAssetMapping } from "./map-net-asset";
import { matchForm15Rule, normalizeAccount, type Form15Side } from "./mapping-dictionary";
import type { PendingItem } from "./pending";

/** ⑧·①·④·⑮에 쓰는 제3호 코드 */
const USED_FORM3_CODES = ["06", "21", "41", "54", "05", "61", "62"];
const INTANGIBLE = /영업권|산업재산권|특허권|상표권|실용신안권|디자인권|무형자산/;
/** 상증령 §55③2호 단서 신설(2015.2.3.) — 그 전은 3년 미만이면 영업권 제외만(PR-0d) */
const PROVISO_FROM = "2015-02-03";

type DocOf<K extends ExtractedDocument["kind"]> = Extract<ExtractedDocument, { kind: K }>;

const yearsBefore = (date: string, years: number) => `${Number(date.slice(0, 4)) - years}${date.slice(4)}`;

export type PostAnalysis = { pending: PendingItem[]; notices: string[]; continuousLoss3y: boolean | null };

export function postAnalysisQuestions(
  bundle: readonly ExtractedDocument[],
  findings: readonly CrossCheckFinding[],
  fy: FiscalYearMapping,
  na: NetAssetMapping,
  evaluationDate: string,
): PostAnalysis {
  const pending: PendingItem[] = [];
  const notices: string[] = [];
  const byKey = new Map(bundle.map((d) => [d.docKey, d]));

  // ── 검산 불일치 → 칸에 쓰는 값에 닿으면 J-12, 아니면 고지 ──
  const form3Groups = new Map<string, CrossCheckFinding[]>();
  for (const f of findings) {
    if (f.severity !== "mismatch") continue;
    if (f.kind === "form3_identity" && USED_FORM3_CODES.some((c) => new RegExp(`(^|\\D)${c}(\\D|$)`).test(f.message))) {
      const k = f.docRefs[0];
      form3Groups.set(k, [...(form3Groups.get(k) ?? []), f]);
    } else if (f.kind === "delta_book_vs_bs") {
      pending.push({ id: `J-12:${f.id}`, code: "J-12", docKey: f.docRefs[0], note: f.message, related: [{ label: "재무상태표", amount: f.expected ?? 0 }, { label: "평가차이 자료 합", amount: f.actual ?? 0 }] });
    } else if (f.kind === "form15_row_sum") {
      const doc = byKey.get(f.docRefs[0]);
      const side: Form15Side = /손금산입/.test(f.message) ? "deduction" : "addback";
      const used = doc?.kind === "form15" ? doc.data.rows.flatMap((r, i) => (r.side === side && matchForm15Rule(side, r.account)?.mode.startsWith("auto") ? [{ i, r }] : [])) : [];
      if (used.length) {
        pending.push({
          id: `J-12:${f.id}`, code: "J-12", docKey: f.docRefs[0], note: f.message,
          related: used.map(({ i, r }) => ({ label: `${r.account}(${i + 1}번째 행)`, amount: r.amount.amount, path: `rows[${i}].amount` })),
        });
      } else notices.push(`${f.message} — 칸에 쓰는 행이 없어 계산에는 영향이 없습니다.`);
    } else if (f.kind !== "quote_unparseable" && f.kind !== "quote_amount_mismatch" && f.kind !== "amount_without_quote" && f.kind !== "text_layer_not_found") {
      // 인쇄 문자열 문제는 칸에 쓰는 값이면 매핑이 이미 J-12로 남겼다
      notices.push(f.message);
    }
  }
  for (const [docKey, list] of form3Groups) {
    const doc = byKey.get(docKey) as DocOf<"form3"> | undefined;
    pending.push({
      id: `J-12:form3:${docKey}`, code: "J-12", docKey, note: list.map((f) => f.message).join(" / "),
      related: USED_FORM3_CODES.flatMap((c) => (doc?.data.codes[c] ? [{ label: `코드 ${c}`, amount: doc.data.codes[c]!.amount, path: `codes.${c}` }] : [])),
    });
  }

  // ── F-5 3년 계속 결손 — 제3호 ①로 판정(질문 없음) ──
  const incomes = fy.years.map((y) => y?.values.taxableIncome);
  const continuousLoss3y = incomes.every((v) => v !== undefined) ? incomes.every((v) => (v as number) < 0) : null;

  // ── F-4·F-6 — 문서 금액을 참고로(비율 산식은 확인 필요 — 화면이 「참고」로만 보인다) ──
  const bs = bundle.find((d): d is DocOf<"bs_fiscal" | "bs_valuation"> => d.kind === "bs_valuation");
  const bsRefs = (re: RegExp) =>
    (bs?.data.lines ?? []).filter((l) => !l.isSubtotal && !l.isContra && l.section === "asset" && re.test(normalizeAccount(l.account))).map((l) => ({ label: l.account, amount: l.amount.amount }));
  const total = na.values.bsTotalAssets;
  const totalRef = total !== undefined ? [{ label: "자산총계", amount: total }] : [];
  pending.push({ id: "F-4", code: "F-4", related: [...bsRefs(/^(토지|건물|구축물)$/), ...totalRef] });
  pending.push({ id: "F-6", code: "F-6", related: [...bsRefs(/^(토지|건물|구축물)$|증권|주식|출자금/), ...totalRef] });

  // ── J-16 하단 묶음 · J-21·J-23·J-24 문서 근거 ──
  if (bs) pending.push({ id: "J-16", code: "J-16", outsideDocuments: true });
  if (na.page1.capitalChanges.some((c) => c.changeType === "paid_in")) pending.push({ id: "J-21", code: "J-21", field: "preGiftRetainedEarnings" });
  const intangible = bsRefs(INTANGIBLE).filter((x) => x.amount !== 0);
  if (intangible.length) pending.push({ id: "J-23", code: "J-23", related: intangible });
  const corp = bundle.find((d): d is DocOf<"corp_info"> => d.kind === "corp_info");
  const start = corp?.data.businessStartDate ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(start) && evaluationDate >= PROVISO_FROM && start > yearsBefore(evaluationDate, 3)) {
    pending.push({ id: "J-24", code: "J-24", note: start });
  }
  if (na.page1.totalShares === undefined) pending.push({ id: "missing_amount:totalShares", code: "missing_amount", note: "발행주식총수" });
  if (corp?.data.evaluationDate && corp.data.evaluationDate !== evaluationDate) {
    notices.push(`문서의 평가기준일(${corp.data.evaluationDate})이 입력한 평가기준일(${evaluationDate})과 다릅니다 — 입력한 날짜로 계산합니다.`);
  }
  return { pending, notices, continuousLoss3y };
}
