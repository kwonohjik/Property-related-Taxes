/**
 * 추출 결과 + 첫 화면 입력 + 질문 답 → 엔진 입력(`UnlistedStockValuationInput`) — 설계 §7.6~7.8. 순수 함수(화면이 답할 때마다 다시 돌린다).
 *
 * 1. J-12 답(인쇄 오기 값 · 검산 불일치 값)으로 추출 결과를 고친 사본을 만든다 → 매핑(PR-3a·3b) → 분석 뒤 질문(PR-3c·3d).
 * 2. 질문마다 답을 반영한다. 답이 없거나 맞지 않으면 그 질문은 미답 — **미답이 1건이라도 있거나 차단 사유가 있으면 입력을 만들지 않는다**(D-11).
 * 3. 문서에 근거가 없어 질문하지 않은 칸은 0이다(D-18 — 문서가 정한 자리). 기본값으로 판단을 채우지 않는다.
 * 4. 작성방법 문언·조문이 답을 정하는 자리(`PendingItem.auto`)는 질문이 아니라 「자동 판정」으로 돌려준다(Q-A) — 사용자 답이 있으면 그 답이 이긴다.
 */
import type { UnlistedStockValuationInput, FiscalYearAdjustment } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { UNLISTED_STATUTORY_CAPITALIZATION_RATE } from "@/lib/tax-engine/legal-codes/inheritance-gift-valuation";
import { toDate } from "@/lib/api/date-coerce";
import type { CrossCheckFinding } from "./cross-check";
import type { ExtractedDocument, SourcedAmount } from "./document-schemas";
import { mapFiscalYears, type MappedFiscalYear } from "./map-fiscal-years";
import { mapNetAsset, type NetAssetField } from "./map-net-asset";
import type { FyAmountField } from "./mapping-dictionary";
import { postAnalysisQuestions } from "./post-questions";
import type { PendingItem } from "./pending";
import type { UnlistedAiAnswer, UnlistedAiAnswers, UnlistedAiBasics } from "./answers";
import { isValidAnswer } from "./answer-validate";
import { accountKey, judgeReserved } from "./reserved-rules";
import { BS_VALUATION_MISSING_BLOCKER } from "./classify";

/** 빠진 서식 차단 문구 — 화면이 「빠진 서식」 카드와 겹치는 차단 줄을 가린다(계획 v3 §2.2 ③) */
export const FORM3_MISSING_BLOCKER = "직전 3개 사업연도의 법인세 과세표준 및 세액조정계산서가 모두 있어야 합니다.";
const form15MissingBlocker = (end: string) => `${end} 사업연도 소득금액조정합계표가 없습니다 — 그 문서를 함께 올리세요.`;
export function missingFormBlockerKind(text: string): "bs_valuation" | "form3" | "form15" | null {
  if (text === BS_VALUATION_MISSING_BLOCKER) return "bs_valuation";
  if (text === FORM3_MISSING_BLOCKER) return "form3";
  return /사업연도 소득금액조정합계표가 없습니다 — 그 문서를 함께 올리세요\.$/.test(text) ? "form15" : null;
}

export type BuildFragmentResult = {
  /** 미답·차단이 없을 때만 */
  input: UnlistedStockValuationInput | null;
  questions: PendingItem[];
  /** 작성방법 문언·조문이 답을 정한 자리 — 근거와 함께 보이고 「바꾸기」로 답을 넣을 수 있다 */
  autoDecisions: PendingItem[];
  unanswered: PendingItem[];
  blockers: string[];
  notices: string[];
};

type Answered<C extends UnlistedAiAnswer["code"]> = Extract<UnlistedAiAnswer, { code: C }>;

/** `codes.41` · `rows[3].amount` 경로의 SourcedAmount를 답 값으로 바꾼다(사본에) */
function patchAmount(data: unknown, path: string, value: number): void {
  const segs = path.split(/\.|\[(\d+)\]/).filter((s) => s !== undefined && s !== "");
  let cur = data as Record<string, unknown>;
  for (const s of segs.slice(0, -1)) cur = cur?.[s] as Record<string, unknown>;
  const last = segs[segs.length - 1];
  const old = cur?.[last] as SourcedAmount | undefined;
  if (cur) cur[last] = { amount: value, quote: value.toLocaleString("en-US"), page: old?.page ?? 0 };
}

function patchBundle(bundle: readonly ExtractedDocument[], first: PendingItem[], answers: UnlistedAiAnswers): ExtractedDocument[] {
  const copy = structuredClone(bundle) as ExtractedDocument[];
  const byKey = new Map(copy.map((d) => [d.docKey, d]));
  for (const p of first) {
    const a = answers[p.id];
    if (p.code !== "J-12" || !p.docKey || !isValidAnswer(p, a) || a.code !== "J-12") continue;
    const doc = byKey.get(p.docKey);
    if (!doc) continue;
    if ("value" in a && p.path) patchAmount(doc.data, p.path, a.value);
    if ("overrides" in a) for (const [path, v] of Object.entries(a.overrides)) patchAmount(doc.data, path, v);
  }
  return copy;
}

/** R-3 — 상증법으로 평가한 자산·부채(문서 평가차이 행 + J-11·J-16 답으로 생긴 행) */
function valuedAccounts(na: ReturnType<typeof mapNetAsset>, answers: UnlistedAiAnswers) {
  const valuedAssets = new Set<string>();
  const revaluedLiabilities = new Set<string>();
  const put = (category: "asset" | "liability", name: string) => (category === "asset" ? valuedAssets : revaluedLiabilities).add(accountKey(name));
  for (const d of na.deltaRows) put(d.category, d.accountName);
  for (const id of ["J-11", "J-16"]) {
    const a = answers[id];
    if (a && (a.code === "J-11" || a.code === "J-16")) for (const r of a.rows) if (r.accountName.trim()) put(r.category, r.accountName);
  }
  return { valuedAssets, revaluedLiabilities };
}

/** J-12 카드가 어느 서식인지 — 그 문서의 쪽 · 제3호·제15호면 사업연도 */
function locate(p: PendingItem, doc: ExtractedDocument | undefined): PendingItem {
  if (!doc) return p;
  const end = p.fiscalYearEnd ?? (doc.kind === "form3" || doc.kind === "form15" ? doc.data.fiscalYearEnd : undefined);
  return { ...p, pages: doc.pages, ...(end ? { fiscalYearEnd: end } : {}) };
}

function collect(bundle: readonly ExtractedDocument[], findings: readonly CrossCheckFinding[], basics: UnlistedAiBasics, answers: UnlistedAiAnswers) {
  const fy = mapFiscalYears(bundle, basics.evaluationDate);
  const na = mapNetAsset(bundle, basics.evaluationDate);
  const post = postAnalysisQuestions(bundle, findings, fy, na, basics.evaluationDate);
  const byKey = new Map(bundle.map((d) => [d.docKey, d]));
  // 제50호(을)이 없으면 그 서식 없이 계산해도 되는지 묻는다(계획 v3 Q-3 (b)) — 문서 근거 질문 맨 위
  const missingDoc: PendingItem[] = bundle.some((d) => d.kind === "form50eul") ? [] : [{ id: "missing_doc:form50eul", code: "missing_doc" }];
  const all = [...missingDoc, ...fy.pending, ...judgeReserved(na.pending, bundle, valuedAccounts(na, answers)), ...post.pending]
    .filter((p) => !(p.code === "J-20" && basics.purpose !== "inheritance"))
    .map((p) => (p.code === "J-12" && p.docKey ? locate(p, byKey.get(p.docKey)) : p));
  return { fy, na, post, all, questions: all.filter((p) => !p.auto), autoDecisions: all.filter((p) => p.auto) };
}

export function buildFragment(opts: {
  bundle: readonly ExtractedDocument[];
  findings: readonly CrossCheckFinding[];
  blockers: readonly string[];
  basics: UnlistedAiBasics;
  answers: UnlistedAiAnswers;
}): BuildFragmentResult {
  const { basics, answers } = opts;
  const first = collect(opts.bundle, opts.findings, basics, answers);
  const { fy, na, post, all, questions, autoDecisions } = collect(patchBundle(opts.bundle, first.questions, answers), opts.findings, basics, answers);
  const blockers = [...opts.blockers, ...fy.blockers];
  const notices = [...post.notices];
  const unanswered: PendingItem[] = [];
  const got = <C extends UnlistedAiAnswer["code"]>(p: PendingItem): Answered<C> | undefined => {
    const a = answers[p.id];
    if (isValidAnswer(p, a)) return a as Answered<C>;
    if (p.auto) return p.auto.answer as Answered<C>;
    unanswered.push(p);
    return undefined;
  };

  // ── 제6쪽 ──
  const years = fy.years.map((y) => (y ? { ...y, values: { ...y.values } } : null));
  const yearOf = (end?: string) => years.find((y) => y?.fiscalYearEnd === end) ?? undefined;
  const addFy = (y: MappedFiscalYear | undefined | null, f: FyAmountField, n: number) => {
    if (y && n !== 0) y.values[f] = (y.values[f] ?? 0) + n;
  };
  // ── 순자산 ──
  const net: Partial<Record<NetAssetField, number>> = { ...na.values };
  const addNet = (f: NetAssetField, n: number) => (net[f] = (net[f] ?? 0) + n);
  const extraRows: EvaluationDeltaRow[] = [];
  const addRow = (r: Omit<EvaluationDeltaRow, "rowId">) => extraRows.push({ rowId: `ans-${extraRows.length}`, ...r });
  const drafts = na.deltaRows.map((r) => ({ ...r }));
  const reserved = na.reservedRows.map((r) => ({ rowId: r.rowId, accountName: r.accountName, endingBalance: r.endingBalance, treatment: undefined as Answered<"J-1">["treatment"] | undefined }));
  const page1 = { ...na.page1 };
  const goodwill: NonNullable<UnlistedStockValuationInput["goodwillInputs"]> = {};
  let isRealEstateHeavy: boolean | undefined;
  let netAssetOnlyReason: UnlistedStockValuationInput["netAssetOnlyReason"] | null | undefined;
  const draftById = (rowId: string) => drafts.find((d) => d.rowId === rowId);
  const rowOf = (p: PendingItem) => p.id.split(":")[1];

  for (const p of all) {
    switch (p.code) {
      case "J-1": { const a = got<"J-1">(p); const r = reserved.find((x) => x.rowId === rowOf(p)); if (a && r) r.treatment = a.treatment; break; }
      case "J-2": { const a = got<"J-2">(p); const d = draftById(rowOf(p)); if (a && d) d.bookFloor = { statutoryBookAmount: a.statutoryBookAmount, justification: a.justification }; break; }
      case "J-3": { const a = got<"J-3">(p); const d = draftById(rowOf(p)); if (a && d) d.evaluationAmount = a.amount; break; }
      case "J-3b": {
        const a = got<"J-3b">(p); const d = draftById(rowOf(p));
        if (a?.crossHolding) blockers.push(`「${p.account}」이 평가 대상 법인 주식을 보유합니다(상호보유) — 이 기능은 지원하지 않습니다.`);
        else if (a && d) d.evaluationAmount = a.perShare * (p.related?.find((x) => x.label === "보유주식수")?.amount ?? 0);
        break;
      }
      case "J-4": { const a = got<"J-4">(p); if (a && a.target !== "none") addFy(yearOf(p.fiscalYearEnd), a.target, p.amount ?? a.amount ?? 0); break; }
      case "J-13": { const a = got<"J-13">(p); if (a?.section25) addFy(yearOf(p.fiscalYearEnd), "subEntertainmentExcess", p.amount ?? 0); break; }
      case "J-14": { const a = got<"J-14">(p); if (a) addFy(yearOf(p.fiscalYearEnd), "subCorporateTax", a.amount); break; }
      case "J-5": {
        const a = got<"J-5">(p);
        for (const r of p.rows ?? []) {
          if (!a || a.confirmed[r.key] !== false || r.amount == null) continue; // 확정분 → 어느 칸에도 넣지 않는다
          // 자산 차감계정 → 평가차액 행(평가액 = 차감 전, 장부 = 순액) · 부채 계상 충당금 → ⑰
          if (r.parent) addRow({ category: "asset", accountName: r.parent.label, evaluationAmount: r.parent.amount, bookAmount: r.parent.amount - r.amount });
          else addNet("allowanceExcluded", r.amount);
        }
        break;
      }
      case "J-6": { const a = got<"J-6">(p); if (a) net.otherEarnedRights = a.amount; break; }
      case "J-7": { const a = got<"J-7">(p); for (const r of a?.rows ?? []) { const d = draftById(r.rowId); if (d) { d.evaluationAmount = r.marketValue; d.assetValuationBasis = "market"; } } break; }
      case "J-8": { const a = got<"J-8">(p); const d = draftById(rowOf(p)); if (a && d) d.evaluationAmount = Math.max(d.evaluationAmount ?? 0, a.securedAmount); break; }
      case "J-9": {
        const a = got<"J-9">(p);
        for (const y of a?.years ?? []) {
          addFy(yearOf(y.fiscalYearEnd), "subDepreciationShortage", y.shortage - y.reversal);
          addFy(yearOf(y.fiscalYearEnd), "addForexValuationGain", y.forexGain);
          addFy(yearOf(y.fiscalYearEnd), "subForexValuationLoss", y.forexLoss);
        }
        break;
      }
      case "J-10": {
        // 경정·수정신고 후 세액이 ⑧(외국법인세액 제외)·⑨를 대신한다 — J-15는 그 뒤에 더한다
        const a = got<"J-10">(p);
        for (const y of a?.years ?? []) { const t = yearOf(y.fiscalYearEnd); if (t) { t.values.subCorporateTax = y.corporateTax; t.values.subAdditionalTaxes = y.additionalTaxes; } }
        break;
      }
      case "J-11": { const a = got<"J-11">(p); if (a) { addNet("prepaidExpenses", a.prepaidConfirmed); a.rows.forEach(addRow); } break; }
      case "J-12": {
        const a = got<"J-12">(p);
        // 평가차이 자료 장부 합 ≠ 재무상태표 — 재무상태표 금액을 쓰면 차이를 장부 조정 행으로
        if (a && "useBalanceSheet" in a && a.useBalanceSheet) {
          const [bsAmt, deltaAmt] = [p.related?.[0]?.amount ?? 0, p.related?.[1]?.amount ?? 0];
          addRow({ category: "asset", accountName: `장부가액 차이(재무상태표 기준) — ${p.note ?? ""}`, evaluationAmount: 0, bookAmount: bsAmt - deltaAmt });
        }
        break;
      }
      case "J-15": { const a = got<"J-15">(p); for (const y of a?.years ?? []) addFy(yearOf(y.fiscalYearEnd), "subCorporateTax", y.amount); break; }
      case "J-16": { const a = got<"J-16">(p); a?.rows.forEach(addRow); break; }
      case "J-17": { const a = got<"J-17">(p); if (a) net.dividendPayable = a.amount; break; }
      case "J-18": { const a = got<"J-18">(p); if (a) { net.corporateTaxPayable = a.corporateTax; net.farmingSurtax = a.farmSurtax; net.localIncomeTax = a.localIncomeTax; } break; }
      case "J-19": {
        const a = got<"J-19">(p);
        if (a) { net.retirementProvision = a.amount; for (const r of p.related ?? []) addNet("allowanceExcluded", r.amount); }
        break;
      }
      case "J-20": { const a = got<"J-20">(p); if (a) net.otherProvision = a.amount; break; }
      case "J-21": { const a = got<"J-21">(p); if (a) net.preGiftRetainedEarnings = a.amount; break; }
      case "J-23": { const a = got<"J-23">(p); if (a) goodwill.purchasedIntangibleNet = a.amount; break; }
      case "J-24": {
        const a = got<"J-24">(p);
        if (a?.applies) {
          goodwill.section55_3_2Proviso = true;
          const slot = (i: number) => (a.personalAmounts[i] == null ? null : { amount: a.personalAmounts[i]! });
          goodwill.personalPeriodSlots = [slot(0), slot(1), slot(2)];
        }
        break;
      }
      case "F-4": { const a = got<"F-4">(p); if (a) isRealEstateHeavy = a.isRealEstateHeavy; break; }
      case "F-6": { const a = got<"F-6">(p); if (a) netAssetOnlyReason = a.reason === "none" ? null : a.reason; break; }
      case "missing_doc": got<"missing_doc">(p); break;
      case "missing_amount": {
        if (!p.field) { blockers.push(form15MissingBlocker(p.fiscalYearEnd ?? "")); break; }
        const a = got<"missing_amount">(p);
        if (a && p.fiscalYearEnd) { const t = yearOf(p.fiscalYearEnd); if (t) t.values[p.field as FyAmountField] = a.amount; }
        else if (a) net[p.field as NetAssetField] = a.amount;
        break;
      }
    }
  }

  if (years.some((y) => !y)) blockers.push(FORM3_MISSING_BLOCKER);
  // D-12 — 평가기준일 재무상태표는 첫 화면 평가기준일(D-19)과 맞아야 한다. 회사 기본정보 유무와 관계없이 본다(계획 v3 §3.3 ⑦)
  const bsDate = opts.bundle.find((d): d is Extract<ExtractedDocument, { kind: "bs_fiscal" | "bs_valuation" }> => d.kind === "bs_valuation")?.data.baseDate ?? "";
  if (bsDate && bsDate !== basics.evaluationDate) {
    blockers.push(`재무상태표 기준일(${bsDate})이 평가기준일(${basics.evaluationDate})과 다릅니다 — 평가기준일 재무상태표가 필요합니다(D-12).`);
  }
  if (post.continuousLoss3y === true && basics.evaluationDate < "2018-02-13") {
    blockers.push("평가기준일 2018.2.13. 전 3년 계속 결손 법인은 순자산가치로만 평가합니다(구 상증령 §54④3호) — 이 기능은 지원하지 않습니다.");
  }
  const result = { questions, autoDecisions, unanswered, blockers, notices };
  if (unanswered.length > 0 || blockers.length > 0) return { input: null, ...result };

  const fiscalYear = (y: MappedFiscalYear): FiscalYearAdjustment => {
    const { taxableIncome = 0, ...rest } = y.values;
    return {
      fiscalYearLabel: `${y.fiscalYearStart}~${y.fiscalYearEnd}`,
      fiscalYearStartDate: y.fiscalYearStart ? toDate(y.fiscalYearStart, "fiscalYearStart") : undefined,
      fiscalYearEndDate: toDate(y.fiscalYearEnd, "fiscalYearEnd"),
      taxableIncome,
      ...rest,
    };
  };
  const deltaRows: EvaluationDeltaRow[] = [
    ...drafts.map(({ source: _s, evaluationAmount, ...r }) => ({ ...r, evaluationAmount: evaluationAmount ?? 0 })),
    ...extraRows,
  ];
  const n = (f: NetAssetField) => net[f] ?? 0;
  const input: UnlistedStockValuationInput = {
    corpName: page1.corpName ?? "",
    representative: page1.representative,
    businessRegistrationNumber: page1.businessRegistrationNumber,
    capital: page1.capital,
    businessStartDate: page1.businessStartDate ? toDate(page1.businessStartDate, "businessStartDate") : undefined,
    evaluationDate: toDate(basics.evaluationDate, "evaluationDate"),
    faceValuePerShare: page1.faceValuePerShare ?? 0,
    totalShares: page1.totalShares ?? 0,
    ownedShares: basics.ownedShares,
    isRealEstateHeavy: isRealEstateHeavy ?? false,
    ...(netAssetOnlyReason ? { netAssetOnlyReason } : {}),
    fiscalYears: [fiscalYear(years[0]!), fiscalYear(years[1]!), fiscalYear(years[2]!)],
    capitalChanges: page1.capitalChanges.map((c) => ({ changeType: c.changeType, changeDate: toDate(c.changeDate, "changeDate"), sharesIssued: c.sharesIssued, pricePerShare: c.pricePerShare })),
    netAssetValueRaw: {
      bsTotalAssets: n("bsTotalAssets"), assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0,
      otherEarnedRights: n("otherEarnedRights"), prepaidExpenses: n("prepaidExpenses"), preGiftRetainedEarnings: n("preGiftRetainedEarnings"),
      bsTotalLiabilities: n("bsTotalLiabilities"), corporateTaxPayable: n("corporateTaxPayable"), farmingSurtax: n("farmingSurtax"),
      localIncomeTax: n("localIncomeTax"), dividendPayable: n("dividendPayable"), retirementProvision: n("retirementProvision"),
      otherProvision: n("otherProvision"), reserveExcluded: n("reserveExcluded"), allowanceExcluded: n("allowanceExcluded"),
      deferredTaxAdjustment: n("deferredTaxAdjustment"),
      evaluationDeltaRows: deltaRows,
      corpTaxReservedRows: reserved,
    },
    isContinuousLossLastThreeYears: post.continuousLoss3y === true,
    capitalizationRate: UNLISTED_STATUTORY_CAPITALIZATION_RATE,
    ...(Object.keys(goodwill).length ? { goodwillInputs: goodwill } : {}),
    isMaxShareholder: basics.isMaxShareholder,
    companySize: basics.companySize,
    ...(basics.isMaxShareholderOver50 !== undefined ? { isMaxShareholderOver50: basics.isMaxShareholderOver50 } : {}),
    ...(basics.premiumExclusionReason !== "none" ? { premiumExclusionReason: basics.premiumExclusionReason } : {}),
    ...(basics.section53_8_2 ? { section53_8_2: basics.section53_8_2 } : {}),
  };
  return { input, ...result };
}
