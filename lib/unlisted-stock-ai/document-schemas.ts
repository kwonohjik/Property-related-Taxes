/**
 * 문서별 추출 스키마(LLM 구조화 출력) + 정규화(검산·매핑이 쓰는 모양). 화면·서버 공용(순수).
 * 설계 §7.4 · 계획 §3.3.
 *
 * - 금액은 전부 `SourcedAmount { amount; quote; page }` — 근거는 인쇄된 그대로의 `quote`다. 빈 칸은 `quote: ""`·`amount: 0`.
 * - 구조화 출력 호환(선례 1주택 `extraction-schema.ts`)을 위해 optional·nullable을 쓰지 않는다 — 없을 수 있는 금액은
 *   「키 + 금액」 목록으로 받고(없으면 빠진다), 없는 문자열은 "".
 * - 추출 호출에는 그 문서의 쪽만 잘라 보낸다(D-17) → 응답의 `page`(잘린 PDF 기준 1부터)를 정규화가 원래 파일 쪽으로 되돌린다.
 */
import { z } from "zod";
import type { UnlistedAiDocKind } from "./route-contract";

export const sourcedAmountSchema = z.object({
  /** 정수 원(주식 수는 주) — △·▲·- 는 음수. 재무상태표 괄호(차감)는 양수로 두고 isContra */
  amount: z.number(),
  /** 인쇄된 그대로 — 고쳐 쓰지 않는다. 빈 칸이면 "" */
  quote: z.string(),
  /** 보낸 PDF 안의 쪽 번호(1부터) */
  page: z.number(),
});
export type SourcedAmount = z.infer<typeof sourcedAmountSchema>;

/** 제3호에서 옮기는 코드 — 28 = 26 + 27 검산 때문에 26·27 포함(설계 목록 보완) */
export const FORM3_CODES = [
  "01", "02", "03", "04", "05", "54", "06", "07", "17", "18", "19", "20", "21", "26", "27", "28", "29", "30",
  "38", "39", "40", "41", "44", "45", "46", "58", "59", "60", "61", "62", "63", "64",
] as const;

export const form3Schema = z.object({
  fiscalYearStart: z.string(),
  fiscalYearEnd: z.string(),
  corpName: z.string(),
  bizNo: z.string(),
  codes: z.array(z.object({ code: z.string(), item: sourcedAmountSchema })),
});

const side = z.enum(["addback", "deduction"]);
export const form15Schema = z.object({
  fiscalYearStart: z.string(),
  fiscalYearEnd: z.string(),
  bizNo: z.string(),
  rows: z.array(z.object({ side, account: z.string(), amount: sourcedAmountSchema, disposition: z.string(), code: z.string() })),
  totals: z.array(z.object({ side, amount: sourcedAmountSchema })),
});

const column50 = z.enum(["opening", "decrease", "increase", "ending"]);
export const form50eulSchema = z.object({
  periodStart: z.string(),
  baseDate: z.string(),
  bizNo: z.string(),
  rows: z.array(
    z.object({
      account: z.string(),
      opening: sourcedAmountSchema,
      decrease: sourcedAmountSchema,
      increase: sourcedAmountSchema,
      ending: sourcedAmountSchema,
    }),
  ),
  totals: z.array(z.object({ column: column50, amount: sourcedAmountSchema })),
});

const bsTotalKey = z.enum(["totalAssets", "totalLiabilities", "totalEquity", "totalLiabilitiesAndEquity"]);
export const balanceSheetSchema = z.object({
  baseDate: z.string(),
  corpName: z.string(),
  lines: z.array(
    z.object({
      section: z.enum(["asset", "liability", "equity"]),
      account: z.string(),
      amount: sourcedAmountSchema,
      /** 대손충당금·감가상각누계액·국고보조금 등 바로 위 계정에서 빼는 계정 */
      isContra: z.boolean(),
      /** 유동자산·이익잉여금처럼 아래 계정들을 합친 소계 줄 */
      isSubtotal: z.boolean(),
    }),
  ),
  totals: z.array(z.object({ key: bsTotalKey, amount: sourcedAmountSchema })),
});

export const incomeStmtSchema = z.object({
  fiscalYearStart: z.string(),
  fiscalYearEnd: z.string(),
  items: z.array(
    z.object({
      key: z.enum(["netIncome", "forexGain", "forexLoss", "incomeTaxExpense", "revenue"]),
      amount: sourcedAmountSchema,
    }),
  ),
});

export const corpInfoSchema = z.object({
  corpName: z.string(),
  bizNo: z.string(),
  representative: z.string(),
  evaluationDate: z.string(),
  businessStartDate: z.string(),
  /** 사업연도 개시 월·일(MM-DD) — 문서에 없으면 "" */
  fiscalYearStartMonthDay: z.string(),
  /** 문서에 적힌 중소기업 여부 — 적혀 있지 않으면 not_stated(판단은 질문으로) */
  isSme: z.enum(["yes", "no", "not_stated"]),
  amounts: z.array(z.object({ key: z.enum(["totalShares", "faceValue", "capital"]), amount: sourcedAmountSchema })),
  capitalChanges: z.array(
    z.object({
      date: z.string(),
      kind: z.enum(["paid_in", "free_issue", "capital_reduction", "free_reduction"]),
      shares: sourcedAmountSchema,
      /** 유상증자 1주당 납입금액(발행가) · 유상감자 1주당 지급액 — 액면가가 아니다. 무상이면 빈 칸 */
      pricePerShare: sourcedAmountSchema,
    }),
  ),
});

export const deltaDataSchema = z.object({
  realEstateRows: z.array(
    z.object({
      kind: z.enum(["land", "building", "other"]),
      label: z.string(),
      acquisitionDate: z.string(),
      bookAmount: sourcedAmountSchema,
      standardPrice: sourcedAmountSchema,
      mortgageAmount: sourcedAmountSchema,
      acquisitionCost: sourcedAmountSchema,
      accumulatedDepreciation: sourcedAmountSchema,
    }),
  ),
  securitiesRows: z.array(
    z.object({
      issuer: z.string(),
      shares: sourcedAmountSchema,
      /** 인쇄된 지분율 그대로(예: 「20%」) */
      ratio: z.string(),
      acquisitionCost: sourcedAmountSchema,
      bookAmount: sourcedAmountSchema,
      supplementaryValue: sourcedAmountSchema,
      hasMarketPrice: z.enum(["yes", "no", "not_stated"]),
    }),
  ),
  otherRows: z.array(
    z.object({
      category: z.enum(["asset", "liability"]),
      bsAccount: z.string(),
      label: z.string(),
      bookAmount: sourcedAmountSchema,
      evaluationAmount: sourcedAmountSchema,
      basis: z.string(),
    }),
  ),
});

export const miscNotesSchema = z.object({
  items: z.array(
    z.object({
      key: z.enum([
        "corporateTax",
        "farmSurtax",
        "localIncomeTax",
        "retirementEstimate",
        "dividend",
        "officerBonus",
        "otherConfirmedPayable",
        "confirmedRights",
      ]),
      amount: sourcedAmountSchema,
    }),
  ),
  /** 배당·상여 등 지급의무 확정(결의)일 — 없으면 "" */
  payableResolutionDate: z.string(),
  yearlyLocalTaxes: z.array(z.object({ fiscalYearEnd: z.string(), localIncomeTax: sourcedAmountSchema, farmSurtax: sourcedAmountSchema })),
});

export const DOCUMENT_SCHEMAS = {
  form3: form3Schema,
  form15: form15Schema,
  form50eul: form50eulSchema,
  bs_fiscal: balanceSheetSchema,
  bs_valuation: balanceSheetSchema,
  income_stmt: incomeStmtSchema,
  corp_info: corpInfoSchema,
  delta_data: deltaDataSchema,
  misc_notes: miscNotesSchema,
} as const;

export type ExtractableKind = keyof typeof DOCUMENT_SCHEMAS;
type Raw<K extends ExtractableKind> = z.infer<(typeof DOCUMENT_SCHEMAS)[K]>;

// ── 정규화 ────────────────────────────────────────────────

export type Form3Doc = Omit<Raw<"form3">, "codes"> & { codes: Partial<Record<string, SourcedAmount>> };
export type Form15Doc = Omit<Raw<"form15">, "totals"> & { totals: Partial<Record<"addback" | "deduction", SourcedAmount>> };
export type Form50eulDoc = Omit<Raw<"form50eul">, "totals"> & {
  totals: Partial<Record<"opening" | "decrease" | "increase" | "ending", SourcedAmount>>;
};
export type BalanceSheetDoc = Omit<Raw<"bs_valuation">, "totals"> & {
  totals: Partial<Record<z.infer<typeof bsTotalKey>, SourcedAmount>>;
};
export type IncomeStmtDoc = Omit<Raw<"income_stmt">, "items"> & {
  items: Partial<Record<Raw<"income_stmt">["items"][number]["key"], SourcedAmount>>;
};

export type ExtractedDocument =
  | { docKey: string; fileIndex: number; pages: number[]; kind: "form3"; data: Form3Doc }
  | { docKey: string; fileIndex: number; pages: number[]; kind: "form15"; data: Form15Doc }
  | { docKey: string; fileIndex: number; pages: number[]; kind: "form50eul"; data: Form50eulDoc }
  | { docKey: string; fileIndex: number; pages: number[]; kind: "bs_fiscal" | "bs_valuation"; data: BalanceSheetDoc }
  | { docKey: string; fileIndex: number; pages: number[]; kind: "income_stmt"; data: IncomeStmtDoc }
  | { docKey: string; fileIndex: number; pages: number[]; kind: "corp_info"; data: Raw<"corp_info"> }
  | { docKey: string; fileIndex: number; pages: number[]; kind: "delta_data"; data: Raw<"delta_data"> }
  | { docKey: string; fileIndex: number; pages: number[]; kind: "misc_notes"; data: Raw<"misc_notes"> };

/** 보낸 PDF 안 쪽 번호 → 원래 파일 쪽 번호. 범위 밖이면 0(쪽 모름 — 텍스트 대조를 하지 않는다) */
function toFilePage(page: number, sentPages: readonly number[]): number {
  return Number.isInteger(page) && page >= 1 && page <= sentPages.length ? sentPages[page - 1] : 0;
}

/** 객체 안의 SourcedAmount 전부의 page를 파일 쪽으로 바꾼 깊은 복사 */
function remapPages<T>(value: T, sentPages: readonly number[]): T {
  if (Array.isArray(value)) return value.map((v) => remapPages(v, sentPages)) as T;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (typeof o.amount === "number" && typeof o.quote === "string" && typeof o.page === "number") {
      return { ...o, page: toFilePage(o.page, sentPages) } as T;
    }
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, remapPages(v, sentPages)])) as T;
  }
  return value;
}

/** 같은 키가 두 번 오면 앞의 것을 쓴다(뒤의 것은 버린다 — 검산이 모순을 잡는다) */
function toRecord<K extends string>(list: readonly { amount: SourcedAmount }[], key: (x: never) => K): Partial<Record<K, SourcedAmount>> {
  const out: Partial<Record<K, SourcedAmount>> = {};
  for (const x of list) {
    const k = key(x as never);
    if (!(k in out)) out[k] = x.amount;
  }
  return out;
}

export function normalizeDocument(
  kind: ExtractableKind,
  raw: unknown,
  meta: { docKey: string; fileIndex: number; pages: number[] },
): ExtractedDocument {
  const r = remapPages(raw, meta.pages) as Record<string, unknown>;
  switch (kind) {
    case "form3": {
      const d = r as Raw<"form3">;
      const codes: Partial<Record<string, SourcedAmount>> = {};
      for (const c of d.codes) if (!(c.code in codes)) codes[c.code] = c.item;
      return { ...meta, kind, data: { ...d, codes } };
    }
    case "form15": {
      const d = r as Raw<"form15">;
      return { ...meta, kind, data: { ...d, totals: toRecord(d.totals, (t: { side: "addback" | "deduction" }) => t.side) } };
    }
    case "form50eul": {
      const d = r as Raw<"form50eul">;
      return { ...meta, kind, data: { ...d, totals: toRecord(d.totals, (t: { column: "opening" | "decrease" | "increase" | "ending" }) => t.column) } };
    }
    case "bs_fiscal":
    case "bs_valuation": {
      const d = r as Raw<"bs_valuation">;
      return { ...meta, kind, data: { ...d, totals: toRecord(d.totals, (t: { key: z.infer<typeof bsTotalKey> }) => t.key) } };
    }
    case "income_stmt": {
      const d = r as Raw<"income_stmt">;
      return { ...meta, kind, data: { ...d, items: toRecord(d.items, (t: { key: Raw<"income_stmt">["items"][number]["key"] }) => t.key) } };
    }
    case "corp_info":
      return { ...meta, kind, data: r as Raw<"corp_info"> };
    case "delta_data":
      return { ...meta, kind, data: r as Raw<"delta_data"> };
    case "misc_notes":
      return { ...meta, kind, data: r as Raw<"misc_notes"> };
  }
}

/** 추출 대상 문서 종류인가(분류 결과 중 `other`는 추출하지 않는다) */
export function isExtractableKind(kind: UnlistedAiDocKind): kind is ExtractableKind {
  return kind !== "other";
}
