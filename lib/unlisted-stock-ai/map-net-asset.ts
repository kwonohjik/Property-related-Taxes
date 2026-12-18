/**
 * 별지 부표3 제1쪽·제2~4쪽(순자산가액) 기계 매핑 — 계획 §3.5 · 설계 §7.6. 순수 함수.
 *
 * 자동(질문 없음):
 * - ① 자산총계 · ⑨ 부채총계 ← 평가기준일 재무상태표(D-12 — 없으면 classify가 차단) · ④ 유상증자 등 = 0(D-12)
 * - ⑥ ← 재무상태표 「개발비」(상증칙 §17의2 2호 → 법인세령 §24①2호바목, V-13)
 * - ⑭ ← 기타사항 퇴직급여추계액 · 그때 재무상태표 퇴직급여충당부채 → ⑰(상증칙 §17의2 3호 다)
 * - ⑯ ← 재무상태표 부채의 준비금 합계(보험업은 classify가 차단, D-14) · ⑱ ← 이연법인세부채 · 이연법인세자산 → 평가차액 행 평가액 0(V-13)
 * 질문으로 남김: ③ 행별 J-1(작성방법이 답을 정하는 행은 `reserved-rules.ts`가 자동 판정으로 옮긴다) · 부동산 행 J-2·J-7·J-8 · 주식 행 J-3/J-3b ·
 * 충당금 J-5(행 전부를 한 질문으로) · ⑤ J-6 · J-11 · ⑬ J-17(작성방법 11 조건이 문서로 서면 자동) · ⑩⑪⑫ J-18 · ⑭ 없으면 J-19 · ⑮ J-20 · 자본금 변동 J-22 · 사업개시일 F-7 · 액면가 F-8.
 * 값을 기본값으로 채우지 않는다. 질문은 **문서에 근거가 있을 때만** 낸다(D-18) — 담보 채권액이 적힌 행만 J-8, 평가액 < 장부가액인 행만 J-2,
 * 자본금 변동 기록이 있을 때만 J-22 등. 서식으로 판정할 수 없는 J-7(평가기간 내 시가)·J-20(상속만)은 전체 1회(`outsideDocuments`).
 */
import type { UnlistedNetAssetCalculation } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { BalanceSheetDoc, ExtractedDocument, SourcedAmount } from "./document-schemas";
import { normalizeAccount } from "./mapping-dictionary";
import { quoteAgreesWithAmount } from "./evidence";
import type { AmountSource } from "./map-fiscal-years";
import type { PendingItem } from "./pending";

export type NetAssetField = keyof Pick<
  UnlistedNetAssetCalculation,
  | "bsTotalAssets" | "bsTotalLiabilities" | "paidInCapitalIncrease" | "prepaidExpenses" | "corporateTaxPayable" | "farmingSurtax"
  | "localIncomeTax" | "dividendPayable" | "retirementProvision" | "otherProvision" | "reserveExcluded" | "allowanceExcluded"
  | "deferredTaxAdjustment" | "otherEarnedRights" | "preGiftRetainedEarnings"
>;

/** 평가액이 답에 달린 행은 `evaluationAmount: null` */
export type DraftDeltaRow = Omit<EvaluationDeltaRow, "evaluationAmount"> & { evaluationAmount: number | null; source: AmountSource };
export type DraftReservedRow = { rowId: string; accountName: string; endingBalance: number; source: AmountSource };
export type DraftCapitalChange = { changeType: "paid_in" | "free_issue" | "capital_reduction" | "free_reduction"; changeDate: string; sharesIssued: number; pricePerShare?: number };

export type Page1Mapping = {
  corpName?: string;
  representative?: string;
  businessRegistrationNumber?: string;
  evaluationDate?: string;
  capital?: number;
  totalShares?: number;
  faceValuePerShare?: number;
  capitalChanges: DraftCapitalChange[];
};

export type NetAssetMapping = {
  page1: Page1Mapping;
  values: Partial<Record<NetAssetField, number>>;
  sources: Partial<Record<NetAssetField, AmountSource[]>>;
  reservedRows: DraftReservedRow[];
  deltaRows: DraftDeltaRow[];
  pending: PendingItem[];
};

type DocOf<K extends ExtractedDocument["kind"]> = Extract<ExtractedDocument, { kind: K }>;
type Line = BalanceSheetDoc["lines"][number];

const isBlank = (s: SourcedAmount) => s.amount === 0 && !/\d/.test(s.quote);
const RETIREMENT = /^퇴직급여충당(부채|금)$/;
const ALLOWANCE = /충당(금|부채)/;
const MISC_ITEM = /법인세|농어촌특별세|지방소득세|퇴직급여추계|배당|상여/;

class Collector {
  readonly pending: PendingItem[] = [];
  readonly values: Partial<Record<NetAssetField, number>> = {};
  readonly sources: Partial<Record<NetAssetField, AmountSource[]>> = {};

  /** 인쇄 문자열이 금액과 맞으면 금액, 아니면 null + J-12 */
  checked(docKey: string, path: string, s: SourcedAmount): number | null {
    if (quoteAgreesWithAmount(s.quote, s.amount) === "ok") return s.amount;
    this.pending.push({ id: `J-12:${docKey}:${path}`, code: "J-12", docKey, path, quote: s.quote, amount: null });
    return null;
  }

  add(field: NetAssetField, docKey: string, path: string, s: SourcedAmount): void {
    if (isBlank(s)) return;
    const v = this.checked(docKey, path, s);
    if (v === null) return;
    (this.sources[field] ??= []).push({ docKey, path, page: s.page, amount: v });
    this.values[field] = (this.values[field] ?? 0) + v;
  }
}

type AllowanceRow = NonNullable<PendingItem["rows"]>[number];

function mapBalanceSheet(c: Collector, bs: DocOf<"bs_fiscal" | "bs_valuation">, deltaRows: DraftDeltaRow[], hasRetirementEstimate: boolean): AllowanceRow[] {
  const allowances: AllowanceRow[] = [];
  const t = bs.data.totals;
  for (const [field, key] of [["bsTotalAssets", "totalAssets"], ["bsTotalLiabilities", "totalLiabilities"]] as const) {
    const s = t[key];
    if (s) c.add(field, bs.docKey, `totals.${key}`, s);
    else c.pending.push({ id: `missing_amount:${field}`, code: "missing_amount", docKey: bs.docKey, field });
  }
  c.values.paidInCapitalIncrease = 0;

  const lines = bs.data.lines;
  lines.forEach((l: Line, i) => {
    if (l.isSubtotal) return;
    const a = normalizeAccount(l.account);
    const path = `lines[${i}].amount`;
    if (l.section === "asset" && !l.isContra && a === "개발비") c.add("prepaidExpenses", bs.docKey, path, l.amount);
    else if (l.section === "asset" && !l.isContra && a === "이연법인세자산" && !isBlank(l.amount)) {
      const book = c.checked(bs.docKey, path, l.amount);
      if (book !== null) {
        deltaRows.push({ rowId: `bs-${i}`, category: "asset", accountName: l.account, evaluationAmount: 0, bookAmount: book, source: { docKey: bs.docKey, path, page: l.amount.page, amount: book } });
      }
    } else if (l.section === "liability" && a === "이연법인세부채") c.add("deferredTaxAdjustment", bs.docKey, path, l.amount);
    else if (l.section === "liability" && /준비금/.test(a)) c.add("reserveExcluded", bs.docKey, path, l.amount);
    else if (l.section === "liability" && RETIREMENT.test(a)) {
      if (hasRetirementEstimate) c.add("allowanceExcluded", bs.docKey, path, l.amount);
    } else if (ALLOWANCE.test(a) && (l.isContra || l.section === "liability") && !isBlank(l.amount)) {
      // J-5: 비용 확정분인가 — 아니면 자산 차감계정은 평가차액 행으로 되돌림 · 부채 계상분은 ⑰
      const parent = l.isContra ? [...lines.slice(0, i)].reverse().find((p) => !p.isContra && !p.isSubtotal) : undefined;
      allowances.push({ key: `${bs.docKey}:${i}`, account: l.account, amount: c.checked(bs.docKey, path, l.amount), ...(parent ? { parent: { label: parent.account, amount: parent.amount.amount } } : {}) });
    }
  });
  return allowances;
}

/** J-19 답(추계액)을 넣을 때 ⑰로 옮길 재무상태표 퇴직급여충당부채 */
const retirementLines = (bs: DocOf<"bs_fiscal" | "bs_valuation"> | undefined) =>
  (bs?.data.lines ?? [])
    .filter((l) => l.section === "liability" && !l.isSubtotal && RETIREMENT.test(normalizeAccount(l.account)) && !isBlank(l.amount))
    .map((l) => ({ label: l.account, amount: l.amount.amount }));

/** 기타사항 문서에 이미 있는 금액은 한 번만 보인다 */
const mergeRefs = (base: { label: string; amount: number }[], extra: { label: string; amount: number }[]) => [
  ...base,
  ...extra.filter((x) => !base.some((b) => b.amount === x.amount)),
];

/** ⑬ 자동(작성방법 11 「평가기준일 현재 주주총회에서 처분결의된 … 배당금 및 임원에 대한 상여금」) — 기타사항이 확정 배당·상여를 적고, 결의일이 없거나 평가기준일 이전이고, 재무상태표에 미지급 계정이 없을 때 */
const PAYABLE_ON_BS = /미지급배당금|미지급상여금/;

export function mapNetAsset(bundle: readonly ExtractedDocument[], evaluationDate = ""): NetAssetMapping {
  const c = new Collector();
  const find = <K extends ExtractedDocument["kind"]>(kind: K) => bundle.find((d): d is DocOf<K> => d.kind === kind);
  const corp = find("corp_info");
  const misc = find("misc_notes");
  const bs = bundle.find((d): d is DocOf<"bs_fiscal" | "bs_valuation"> => d.kind === "bs_valuation");
  const f50 = find("form50eul");
  const delta = find("delta_data");
  const deltaRows: DraftDeltaRow[] = [];
  const reservedRows: DraftReservedRow[] = [];
  const movedToMisc: { label: string; amount: number }[] = [];
  const item = (key: string) => misc?.data.items.findIndex((x) => x.key === key) ?? -1;

  // ── 제1쪽 ──
  const page1: Page1Mapping = { capitalChanges: [] };
  const capitalRows: NonNullable<PendingItem["capitalRows"]> = [];
  if (corp) {
    const d = corp.data;
    page1.corpName = d.corpName || undefined;
    page1.representative = d.representative || undefined;
    page1.businessRegistrationNumber = d.bizNo || undefined;
    page1.evaluationDate = d.evaluationDate || undefined;
    d.amounts.forEach((x, i) => {
      if (isBlank(x.amount)) return;
      const v = c.checked(corp.docKey, `amounts[${i}].amount`, x.amount);
      if (v === null) return;
      if (x.key === "totalShares") page1.totalShares = v;
      else if (x.key === "faceValue") page1.faceValuePerShare = v;
      else page1.capital = v;
    });
    d.capitalChanges.forEach((x, i) => {
      const shares = c.checked(corp.docKey, `capitalChanges[${i}].shares`, x.shares);
      const price = isBlank(x.pricePerShare) ? undefined : c.checked(corp.docKey, `capitalChanges[${i}].pricePerShare`, x.pricePerShare);
      if (shares === null || price === null) return;
      const change: DraftCapitalChange = { changeType: x.kind, changeDate: x.date, sharesIssued: shares, ...(price !== undefined ? { pricePerShare: price } : {}) };
      page1.capitalChanges.push(change);
      capitalRows.push({ ...change, page: x.shares.page });
    });
    // 사업개시일은 확인 질문의 초기값일 뿐 — 그대로 넣지 않는다(설계 §7.4)
    c.pending.push({ id: "F-7", code: "F-7", docKey: corp.docKey, note: d.businessStartDate });
  } else {
    c.pending.push({ id: "F-7", code: "F-7" });
  }
  if (page1.faceValuePerShare === undefined) c.pending.push({ id: "F-8", code: "F-8" });
  if ((corp?.data.capitalChanges.length ?? 0) > 0) c.pending.push({ id: "J-22", code: "J-22", note: String(corp!.data.capitalChanges.length), capitalRows });

  // ── 제2~4쪽 ──
  const bsLine = (re: RegExp) => bs?.data.lines.some((l) => !l.isSubtotal && !isBlank(l.amount) && l.amount.amount !== 0 && re.test(normalizeAccount(l.account))) ?? false;
  const retirementIdx = item("retirementEstimate");
  if (misc && retirementIdx >= 0) c.add("retirementProvision", misc.docKey, `items[${retirementIdx}].amount`, misc.data.items[retirementIdx].amount);
  // 추계액이 없고 재무상태표에 퇴직급여 관련 계정이 있을 때만 묻는다
  else if (bsLine(/퇴직/)) c.pending.push({ id: "J-19", code: "J-19", field: "retirementProvision", related: retirementLines(bs) });
  const allowances = bs ? mapBalanceSheet(c, bs, deltaRows, c.values.retirementProvision !== undefined) : [];
  // J-5: 충당금 행 전부를 한 질문으로(Q-C) — 확정 여부는 문서 밖 사실이라 묻는다(D-3)
  if (allowances.length) c.pending.push({ id: "J-5", code: "J-5", docKey: bs!.docKey, rows: allowances });

  if (f50) {
    f50.data.rows.forEach((r, i) => {
      if (isBlank(r.ending) || r.ending.amount === 0) return; // 0원 행은 ③에 영향이 없다 — 묻지 않는다
      const v = c.checked(f50.docKey, `rows[${i}].ending`, r.ending);
      if (v === null) return;
      const rowId = `r-${i}`;
      reservedRows.push({ rowId, accountName: r.account, endingBalance: v, source: { docKey: f50.docKey, path: `rows[${i}].ending`, page: r.ending.page, amount: v } });
      c.pending.push({ id: `J-1:${rowId}`, code: "J-1", docKey: f50.docKey, rowIndex: i, account: r.account, amount: v });
    });
  }

  if (delta) {
    delta.data.realEstateRows.forEach((r, i) => {
      const path = `realEstateRows[${i}]`;
      const book = c.checked(delta.docKey, `${path}.bookAmount`, r.bookAmount);
      const price = c.checked(delta.docKey, `${path}.standardPrice`, r.standardPrice);
      if (book === null) return;
      const rowId = `re-${i}`;
      deltaRows.push({
        rowId, category: "asset", accountName: r.label, evaluationAmount: price, bookAmount: book, assetValuationBasis: "supplementary",
        source: { docKey: delta.docKey, path: `${path}.standardPrice`, page: r.standardPrice.page, amount: price ?? 0 },
      });
      const related = [
        ...(isBlank(r.acquisitionCost) ? [] : [{ label: "취득가액", amount: r.acquisitionCost.amount }]),
        ...(isBlank(r.accumulatedDepreciation) ? [] : [{ label: "감가상각누계액", amount: r.accumulatedDepreciation.amount }]),
      ];
      // J-2: §55① 장부가액 = 취득가액 − 감가상각누계액(재무상태표 금액과 다를 수 있다 — 대법원 2024두41069 · 엔진 PR-0b가 필수로 받는다).
      // 문서에 취득가액이 있고 평가액이 그 이상이면 하한이 걸리지 않으므로 묻지 않고 그 금액을 넣는다. 그 밖에는 묻는다(D-18 정정).
      const statutory = isBlank(r.acquisitionCost) ? null : r.acquisitionCost.amount - (isBlank(r.accumulatedDepreciation) ? 0 : r.accumulatedDepreciation.amount);
      if (statutory !== null && price !== null && price >= statutory) {
        deltaRows[deltaRows.length - 1].bookFloor = { statutoryBookAmount: statutory };
      } else {
        c.pending.push({ id: `J-2:${rowId}`, code: "J-2", docKey: delta.docKey, account: r.label, amount: statutory ?? book, related: related.length ? related : undefined, note: r.acquisitionDate });
      }
      if (!isBlank(r.mortgageAmount)) c.pending.push({ id: `J-8:${rowId}`, code: "J-8", docKey: delta.docKey, account: r.label, amount: r.mortgageAmount.amount });
    });
    delta.data.securitiesRows.forEach((r, i) => {
      const path = `securitiesRows[${i}]`;
      const book = c.checked(delta.docKey, `${path}.bookAmount`, r.bookAmount);
      if (book === null) return;
      const rowId = `sec-${i}`;
      deltaRows.push({ rowId, category: "asset", accountName: r.issuer, evaluationAmount: null, bookAmount: book, source: { docKey: delta.docKey, path: `${path}.bookAmount`, page: r.bookAmount.page, amount: book } });
      const ratio = Number(r.ratio.replace(/[^\d.]/g, ""));
      // 지분율을 못 읽으면 10% 초과 쪽(1주당 평가액 질문)으로 — 10% 이하 방법(취득가액 등)을 근거 없이 열지 않는다
      const code = Number.isFinite(ratio) && r.ratio.trim() !== "" && ratio <= 10 ? "J-3" : "J-3b";
      c.pending.push({
        id: `${code}:${rowId}`, code, docKey: delta.docKey, account: r.issuer, amount: isBlank(r.supplementaryValue) ? undefined : r.supplementaryValue.amount,
        note: r.ratio, related: [{ label: "보유주식수", amount: r.shares.amount }, { label: "취득원가", amount: r.acquisitionCost.amount }],
      });
    });
    delta.data.otherRows.forEach((r, i) => {
      const path = `otherRows[${i}]`;
      // 기타사항 항목(평가기준일까지 법인세 등·퇴직급여추계액·확정 배당)은 ⑩~⑭ 칸으로 간다 — 평가차액 행으로 만들면 이중 차감
      // (V-1 실측: 사례 K 「평가기준일까지의 법인세 결정세액」 80,000,000이 그 밖의 행 부채로도 추출됐다)
      if (MISC_ITEM.test(normalizeAccount(`${r.bsAccount}${r.label}`))) {
        if (!isBlank(r.evaluationAmount)) movedToMisc.push({ label: r.label, amount: r.evaluationAmount.amount });
        return;
      }
      const book = isBlank(r.bookAmount) ? 0 : c.checked(delta.docKey, `${path}.bookAmount`, r.bookAmount);
      const ev = c.checked(delta.docKey, `${path}.evaluationAmount`, r.evaluationAmount);
      if (book === null || ev === null) return;
      deltaRows.push({
        rowId: `oth-${i}`, category: r.category, accountName: r.bsAccount ? `${r.bsAccount}(${r.label})` : r.label, evaluationAmount: ev, bookAmount: book,
        source: { docKey: delta.docKey, path: `${path}.evaluationAmount`, page: r.evaluationAmount.page, amount: ev },
      });
    });
  }

  // 문서에 적힌 참고 금액과 함께 묻는다 — 재무상태표 계상분을 빼는 것은 답(D-3)
  const refs = (...keys: string[]) =>
    keys.flatMap((k) => {
      const i = item(k);
      return i >= 0 && misc && !isBlank(misc.data.items[i].amount) ? [{ label: k, amount: misc.data.items[i].amount.amount }] : [];
    });
  const rights = refs("confirmedRights");
  if (rights.length) c.pending.push({ id: "J-6", code: "J-6", field: "otherEarnedRights", related: rights });
  if (bsLine(/^선급비용$|예금|금융상품|미수수익/)) c.pending.push({ id: "J-11", code: "J-11", field: "prepaidExpenses" });
  const payables = refs("dividend", "officerBonus", "otherConfirmedPayable");
  if (payables.length || bsLine(/미지급배당금/)) {
    const resolution = misc?.data.payableResolutionDate ?? "";
    const autoOk =
      payables.length > 0 && payables.every((x) => x.label !== "otherConfirmedPayable") && !bsLine(PAYABLE_ON_BS) &&
      (resolution === "" || (/^\d{4}-\d{2}-\d{2}$/.test(resolution) && evaluationDate !== "" && resolution <= evaluationDate));
    const total = payables.reduce((s, x) => s + x.amount, 0);
    c.pending.push({
      id: "J-17", code: "J-17", field: "dividendPayable", related: payables, note: resolution || undefined,
      ...(autoOk ? { auto: { answer: { code: "J-17" as const, amount: total }, basis: "작성방법 11 — 기타사항에 평가기준일 현재 확정된 배당금·상여금으로 적혀 있고 재무상태표에 미지급 계정이 없습니다" } } : {}),
    });
  }
  const taxes = mergeRefs(refs("corporateTax", "farmSurtax", "localIncomeTax"), movedToMisc);
  if (taxes.length || bsLine(/미지급(법인)?세/)) c.pending.push({ id: "J-18", code: "J-18", field: "corporateTaxPayable", related: taxes });
  // 서식으로 판정할 수 없는 사항(D-18) — 전체 1회
  if (bs) c.pending.push({ id: "J-7", code: "J-7", outsideDocuments: true });
  c.pending.push({ id: "J-20", code: "J-20", field: "otherProvision", outsideDocuments: true, note: "상속만" });

  return { page1, values: c.values, sources: c.sources, reservedRows, deltaRows, pending: c.pending };
}
