/**
 * 쪽 분류(LLM 1차) 스키마 + 문서 묶기 + 문서 세트 점검(결정론) — 설계 §7.3 · 계획 §3.2.
 *
 * - 파일 1개당 LLM 1회(파일 전체). 인접한 같은 종류·같은 연도(기준일) 쪽을 한 문서로 묶는다.
 * - 날짜는 문자열 그대로 둔다(`YYYY-MM-DD`) — 엔진 입력으로 갈 때만 `lib/api/date-coerce.ts`로 바꾼다(PR-3).
 * - 직전 3개 사업연도 누락 판정은 **추출한 사업연도 종료일**로 한다(12월 결산 가정 기본값으로 판정하지 않는다 — 2회차 R-12).
 */
import { z } from "zod";
import { UNLISTED_AI_DOC_KINDS, type UnlistedAiDocKind } from "./route-contract";
import type { ExtractedDocument } from "./document-schemas";
import type { CrossCheckFinding } from "./cross-check";
import { UNLISTED_AI_DOC_LABELS } from "@/lib/calc/unlisted-stock-ai-labels";

export const classifyPagesSchema = z.object({
  pages: z.array(
    z.object({
      page: z.number(),
      kind: z.enum(UNLISTED_AI_DOC_KINDS),
      /** 같은 쪽에 함께 있는 다른 문서 종류(V-1 실측: 평가차이 자료와 기타사항이 한 쪽에 같이 있다) */
      alsoContains: z.array(z.enum(UNLISTED_AI_DOC_KINDS)),
      fiscalYearEnd: z.string(),
      baseDate: z.string(),
      corpName: z.string(),
      bizNo: z.string(),
    }),
  ),
});
export type ClassifiedPage = z.infer<typeof classifyPagesSchema>["pages"][number];

export type ClassifiedDocument = {
  docKey: string;
  kind: Exclude<UnlistedAiDocKind, "other">;
  fileIndex: number;
  /** 파일 안 쪽 번호(1부터) */
  pages: number[];
  fiscalYearEnd: string;
  baseDate: string;
};

const period = (p: { fiscalYearEnd: string; baseDate: string }) => p.fiscalYearEnd || p.baseDate || "-";

/**
 * 인접(쪽 번호 연속)·같은 종류·같은 연도 쪽을 묶는다. 한 쪽이 여러 종류(`alsoContains`)면 그 종류마다 문서에 들어간다.
 * 쪽 번호가 범위 밖이거나 중복이면 버린다. 같은 종류·같은 연도가 떨어져 다시 나오면 다른 문서(`#2`) — 중복 점검이 잡는다.
 */
export function groupDocuments(fileIndex: number, pages: readonly ClassifiedPage[], pageCount: number): ClassifiedDocument[] {
  const seen = new Set<number>();
  const valid = [...pages]
    .filter((p) => Number.isInteger(p.page) && p.page >= 1 && p.page <= pageCount && !seen.has(p.page) && seen.add(p.page))
    .sort((a, b) => a.page - b.page);
  const docs: ClassifiedDocument[] = [];
  const keyCount = new Map<string, number>();
  const open = new Map<string, ClassifiedDocument>(); // kind → 이어 붙일 수 있는 문서
  for (const p of valid) {
    const kinds = [...new Set([p.kind, ...p.alsoContains])].filter((k): k is ClassifiedDocument["kind"] => k !== "other");
    for (const kind of [...open.keys()]) if (!kinds.includes(kind as ClassifiedDocument["kind"])) open.delete(kind);
    for (const kind of kinds) {
      const cur = open.get(kind);
      // 기준일이 비어 있는 쪽은 옆 쪽 문서의 이어짐으로 본다(V-1 실측: 기타사항 첫 쪽엔 기준일이 없다)
      const samePeriod = cur && (period(cur) === period(p) || period(cur) === "-" || period(p) === "-");
      if (cur && samePeriod && cur.pages[cur.pages.length - 1] === p.page - 1) {
        cur.pages.push(p.page);
        if (!cur.fiscalYearEnd) cur.fiscalYearEnd = p.fiscalYearEnd;
        if (!cur.baseDate) cur.baseDate = p.baseDate;
        continue;
      }
      const base: string = `${kind}:${period(p)}:${fileIndex}`;
      const n: number = (keyCount.get(base) ?? 0) + 1;
      keyCount.set(base, n);
      const doc: ClassifiedDocument = {
        docKey: n === 1 ? base : `${base}#${n}`,
        kind,
        fileIndex,
        pages: [p.page],
        fiscalYearEnd: p.fiscalYearEnd,
        baseDate: p.baseDate,
      };
      docs.push(doc);
      open.set(kind, doc);
    }
  }
  return docs;
}

export type DocumentSetCheck = { findings: CrossCheckFinding[]; blockers: string[] };

const INSURANCE_ACCOUNT = /책임준비금|비상위험준비금/;

export const BS_VALUATION_MISSING_BLOCKER = "평가기준일 현재(가결산) 재무상태표가 없습니다 — 순자산가액은 평가기준일 재무상태표로만 계산합니다(D-12).";

/**
 * 문서 세트 점검 — 중복 · 직전 3개 사업연도(제3호·제15호) · 평가기준일 재무상태표(D-12) · 제50호(을) 기준일 · 보험업(D-14).
 * 재무상태표 기준일 ↔ 평가기준일 대조는 첫 화면 평가기준일로 `buildFragment`가 한다(계획 v3 §3.3 ⑦ — 회사 기본정보가 없어도 본다).
 * `blockers`가 있으면 종목을 만들지 않는다(화면이 사유를 보인다).
 */
export function checkDocumentSet(classified: readonly ClassifiedDocument[], extracted: readonly ExtractedDocument[]): DocumentSetCheck {
  const findings: CrossCheckFinding[] = [];
  const blockers: string[] = [];

  const byKindPeriod = new Map<string, ClassifiedDocument[]>();
  for (const d of classified) {
    const k = `${d.kind}:${period(d)}`;
    byKindPeriod.set(k, [...(byKindPeriod.get(k) ?? []), d]);
  }
  for (const [k, list] of byKindPeriod) {
    if (list.length > 1) {
      findings.push({
        id: `duplicate_document:${k}`,
        kind: "duplicate_document",
        severity: "mismatch",
        docRefs: list.map((d) => d.docKey),
        message: `같은 문서가 ${list.length}번 있습니다(${k}) — 어느 것을 쓸지 확인하세요`,
      });
    }
  }

  for (const kind of ["form3", "form15"] as const) {
    const years = new Set(classified.filter((d) => d.kind === kind && d.fiscalYearEnd).map((d) => d.fiscalYearEnd));
    if (years.size < 3) {
      findings.push({
        id: `missing_fiscal_year:${kind}`,
        kind: "missing_fiscal_year",
        severity: "mismatch",
        docRefs: [],
        message: `${kind === "form3" ? "법인세 과세표준 및 세액조정계산서" : "소득금액조정합계표"}가 ${years.size}개 사업연도뿐입니다 — 직전 3개 사업연도가 필요합니다(${[...years].sort().join(", ") || "없음"})`,
      });
    }
  }

  const valuationBs = extracted.find((d): d is Extract<ExtractedDocument, { kind: "bs_fiscal" | "bs_valuation" }> => d.kind === "bs_valuation");
  if (!valuationBs) blockers.push(BS_VALUATION_MISSING_BLOCKER);
  const f50 = extracted.find((d): d is Extract<ExtractedDocument, { kind: "form50eul" }> => d.kind === "form50eul");
  if (f50 && valuationBs && f50.data.baseDate && valuationBs.data.baseDate && f50.data.baseDate !== valuationBs.data.baseDate) {
    findings.push({
      id: "basis_date_mismatch:form50eul+bs_valuation",
      kind: "basis_date_mismatch",
      severity: "mismatch",
      docRefs: [f50.docKey, valuationBs.docKey],
      message: `자본금과 적립금조정명세서(을) 기준일(${f50.data.baseDate})이 재무상태표 기준일(${valuationBs.data.baseDate})과 다릅니다`,
    });
  }
  const insurance = extracted.some(
    (d) => (d.kind === "bs_valuation" || d.kind === "bs_fiscal") && d.data.lines.some((l) => INSURANCE_ACCOUNT.test(l.account)),
  );
  if (insurance) blockers.push("보험업 법인의 계정(책임준비금·비상위험준비금)이 있습니다 — 보험업 법인은 이 기능의 범위 밖입니다(D-14).");
  return { findings, blockers };
}

export type MissingDocument = {
  kind: Exclude<ExtractedDocument["kind"], "bs_fiscal" | "income_stmt">;
  /** block = 종목을 만들 수 없음 · confirm = 확인 질문(제50호(을)) · input = 맨 위 입력란에 직접 넣음 · notice = 질문으로 보충 */
  level: "block" | "confirm" | "input" | "notice";
  text: string;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const yearOf = (e: string) => e.slice(0, 4);

/**
 * 빠진 서식 — 분석 결과 「빠진 서식」 카드 한 곳에 모은다(계획 v3 §2.2). 순수 함수.
 * 사업연도는 12월로 가정하지 않는다(R-12) — 추출한 종료일만 본다. 엔진이 쓰는 연도(평가기준일 전에 끝난 제3호 중 최근 3개)와 같은 규칙.
 * 제3호가 3개 미만이면 제3호·제15호 종료일을 합친 최근 3개 중 제3호에 없는 연도를 밝힌다. 밝힐 수 없으면 「있는 연도」만 적는다.
 */
export function missingDocuments(extracted: readonly ExtractedDocument[], evaluationDate: string): MissingDocument[] {
  const out: MissingDocument[] = [];
  const ends = (kind: "form3" | "form15") =>
    [...new Set(extracted.flatMap((d) => (d.kind === kind && ISO.test(d.data.fiscalYearEnd) && d.data.fiscalYearEnd < evaluationDate ? [d.data.fiscalYearEnd] : [])))].sort().reverse();
  const f3 = ends("form3");
  const f15 = ends("form15");
  const expected = [...new Set([...f3, ...f15])].sort().reverse().slice(0, 3);
  const picked = f3.slice(0, 3);
  /** base(기대 연도 3개) 중 own에 없는 연도를 밝힌다 — 기대 연도가 3개가 안 되면 있는 연도만 */
  const yearsLine = (kind: "form3" | "form15", own: string[], base: string[]) => {
    const label = UNLISTED_AI_DOC_LABELS[kind];
    const missing = base.filter((e) => !own.includes(e)).sort();
    if (base.length === 3) {
      if (missing.length) out.push({ kind, level: "block", text: `${label} — ${missing.map(yearOf).join("·")} 사업연도가 없습니다` });
      return;
    }
    out.push({ kind, level: "block", text: `${label} — 직전 3개 사업연도가 필요합니다(있는 연도: ${own.length ? [...own].sort().map(yearOf).join(", ") : "없음"})` });
  };
  if (!extracted.some((d) => d.kind === "bs_valuation")) out.push({ kind: "bs_valuation", level: "block", text: BS_VALUATION_MISSING_BLOCKER });
  if (picked.length < 3) yearsLine("form3", f3, expected);
  yearsLine("form15", f15, picked.length === 3 ? picked : expected);
  if (!extracted.some((d) => d.kind === "form50eul")) {
    out.push({ kind: "form50eul", level: "confirm", text: `${UNLISTED_AI_DOC_LABELS.form50eul} — 서식을 올리지 않았습니다. 아래 질문에서 유보 금액이 없는지 확인하세요` });
  }
  for (const kind of ["corp_info", "delta_data"] as const) {
    if (!extracted.some((d) => d.kind === kind)) out.push({ kind, level: "input", text: `${UNLISTED_AI_DOC_LABELS[kind]}를 올리지 않았습니다 — 맨 위 입력란에 직접 넣으세요` });
  }
  if (!extracted.some((d) => d.kind === "misc_notes")) {
    out.push({ kind: "misc_notes", level: "notice", text: `${UNLISTED_AI_DOC_LABELS.misc_notes}이 없습니다 — 필요한 금액은 질문으로 묻습니다` });
  }
  return out;
}
