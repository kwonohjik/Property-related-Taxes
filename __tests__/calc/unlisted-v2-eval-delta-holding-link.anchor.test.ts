/**
 * U-13 후속 anchor — 평가차액 자산 행 «보유주식 연결»(linkedHoldingId) + 주입 대상 연결 확정 차단(⑧·⑫·도구).
 *
 * 리뷰: docs/review/unlisted-stock-valuation-review-2026-11-28.md 「U-13」 후속
 * 결함: 엔진(unlisted-orchestrator STEP 6) ② = 사용자 평가차액 + 상호출자·10% 초과 보유주식 주입액.
 *   같은 주식 평가차액을 행에 또 넣으면 두 번 더해진다(마 1,300,000,000 → 1,800,000,000). 종전 ⑧ null · ⑫ 통과
 *   (그리고 z.object가 linkedHoldingId를 조용히 지웠다).
 * 수정: 행이 «주입 대상»(selectCrossHoldingInjectionTargets — 엔진 술어)에 연결되면 ⑧ error · ⑫ issue · 도구 차단.
 *   비대상·삭제된 보유주식·부채 행·연결 없음은 통과(엔진 수치 그대로).
 *
 * 시나리오(U-13 문서): 자산 10억·부채 2억, B법인 50% 보유(장부 1억)·상대 입력(순자산 20억−부채 5억·10만주·순손익 0),
 * 평가차액 행 「B법인 주식」 평가 6억·장부 1억.
 */
import { describe } from "vitest";
import { it } from "vitest";
import { expect } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedV2LinkedInjectionRowError } from "@/lib/calc/inheritance-validate-unlisted";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { giftSimultaneousRequestSchema } from "@/lib/validators/property-valuation-input";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import { selectCrossHoldingInjectionTargets } from "@/lib/tax-engine/property-valuation/cross-holding-equations";
import { findLinkedInjectionConflicts } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { linkedInjectionConflictMessage } from "@/lib/tax-engine/property-valuation/evaluation-delta-holding-link";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { validateStep } from "@/components/calc/gift-tax-form-shared";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM as INH_INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { normalizeRestoredFormDates } from "@/components/calc/inheritance/normalize-restored-form-dates";
import { filterUnlistedStockCandidates } from "@/lib/calc/unlisted-stock-valuation-lookup";
import { candidateToUnlistedStockInput } from "@/lib/calc/unlisted-stock-valuation-lookup";
import { toDate } from "@/lib/api/date-coerce";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { OtherUnlistedHolding } from "@/lib/tax-engine/property-valuation/other-unlisted-holdings";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

const COUNTERPARTY = {
  netAssetExStock: 2_000_000_000, totalLiabilities: 500_000_000, issuedShares: 100_000,
  netIncomePerShare: 0, isRealEstateHeavy: false, netAssetOnly: false, crossHeldOfTarget: 0,
};

/** 주입 대상 — 상대 입력 + 50% 보유 */
const B_TARGET: OtherUnlistedHolding = {
  rowId: "b", issuerCorpName: "B법인", holdingShares: 50_000, totalShares: 100_000, bookValue: 100_000_000,
  counterparty: COUNTERPARTY,
};
/** 비대상 — 10% 이하(상대 남아 있음) */
const B_LE10: OtherUnlistedHolding = { ...B_TARGET, holdingShares: 10_000 };
/** 비대상 — 10% 초과·상대 미입력 */
const B_NO_CP: OtherUnlistedHolding = { ...B_TARGET, counterparty: undefined };
/** 대상이지만 주입 0 — 장부 50억 ≥ 보충적 */
const B_ZERO_INJ: OtherUnlistedHolding = { ...B_TARGET, bookValue: 5_000_000_000 };
/** 참 상호출자 a > 0 */
const B_CROSS: OtherUnlistedHolding = { ...B_TARGET, counterparty: { ...COUNTERPARTY, crossHeldOfTarget: 20_000 } };

function row(linkedHoldingId?: string, over: Partial<EvaluationDeltaRow> = {}): EvaluationDeltaRow {
  return {
    rowId: "r1", category: "asset", accountName: "B법인 주식", evaluationAmount: 600_000_000, bookAmount: 100_000_000,
    ...(linkedHoldingId !== undefined ? { linkedHoldingId } : {}),
    ...over,
  };
}

function makeV2(
  holdings: OtherUnlistedHolding[] | undefined,
  raw: Partial<UnlistedStockValuationInput["netAssetValueRaw"]> = {},
): UnlistedStockValuationInput {
  return {
    corpName: "A법인",
    businessStartDate: toDate("2000-01-01", "businessStartDate"),
    evaluationDate: toDate("2024-01-20", "evaluationDate"),
    faceValuePerShare: 5_000,
    totalShares: 100_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    fiscalYears: [
      { fiscalYearLabel: "2023", fiscalYearEndDate: toDate("2023-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
      { fiscalYearLabel: "2022", fiscalYearEndDate: toDate("2022-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
      { fiscalYearLabel: "2021", fiscalYearEndDate: toDate("2021-12-31", "fiscalYearEndDate"), taxableIncome: 0 },
    ],
    capitalChanges: [],
    netAssetValueRaw: { ...ZERO_RAW, bsTotalAssets: 1_000_000_000, bsTotalLiabilities: 200_000_000, ...raw },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "small",
    otherUnlistedHoldings: holdings,
  };
}

const withRows = (holdings: OtherUnlistedHolding[] | undefined, rows: EvaluationDeltaRow[]) =>
  makeV2(holdings, { evaluationDeltaRows: rows });

const item = (v2: UnlistedStockValuationInput): EstateItem =>
  ({
    id: "u",
    category: "unlisted_stock",
    name: "A법인 주식",
    unlistedValuationMode: "formal",
    unlistedStockValuationV2: v2,
  }) as unknown as EstateItem;

const BODY =
  "평가차액 자산 행 「B법인 주식」에 연결한 「B법인」 주식은 「다른 비상장법인 주식 보유」에 상호출자·10% 초과 " +
  "보유주식으로 입력되어, 그 평가차액(적용액 − 장부가액)이 ② 평가차액에 자동으로 더해집니다(상증령 §55 ① — " +
  "한 자산의 평가차액은 한 번만 넣습니다). 이 행을 지우세요. 이 행이 그 주식의 평가차액이 아니면 연결을 " +
  "「연결 안 함」으로 바꾸세요.";
const FE8 = `비상장주식 "A법인 주식" — ${BODY}`;
const LINK_PATH = "netAssetValueRaw.evaluationDeltaRows.0.linkedHoldingId";

function zodIssues(v2: UnlistedStockValuationInput) {
  const r = unlistedStockValuationV2Schema.safeParse(v2);
  return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
}

// ── 증여 ⑧·⑫ 헬퍼 (본 건·동시증여 추가 건) ──
function giftForm(stockItems: EstateItem[], over: Partial<FormState> = {}): FormState {
  return { ...INITIAL_FORM, giftDate: "2024-01-20", donor: "father", stockItems, ...over };
}
function giftSub(stockItems: EstateItem[]): GiftSubFormState {
  const { simultaneousGiftForms: _omit, ...base } = INITIAL_FORM;
  return { ...base, giftDate: "2024-01-20", donor: "grandparent", stockItems };
}
const cash = { id: "m", category: "cash", name: "현금", marketValue: 100_000_000 } as EstateItem;
function giftZodMessages(f: FormState): string[] {
  const r = giftTaxInputSchema.safeParse(buildGiftTaxInput(f));
  return r.success ? [] : r.error.issues.map((i) => i.message);
}
function giftSimZodMessages(f: FormState, s: GiftSubFormState): string[] {
  const body = { ...buildGiftTaxInput(f), simultaneousGiftForms: [buildGiftTaxInput(s as FormState)] };
  const r = giftSimultaneousRequestSchema.safeParse(body);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}
const inhStep1 = (v2: UnlistedStockValuationInput) =>
  collectStepErrors(1, { ...INH_INITIAL_FORM, deathDate: "2024-01-20", stockItems: [item(v2)] });

/** 전 경로 ⑧·⑫·도구 결과를 한 번에 — 케이스마다 같은 축을 모두 잰다 */
function allLayers(v2: UnlistedStockValuationInput) {
  const it = item(v2);
  const sub = giftSub([it]);
  const simForm = giftForm([], { giftItems: [cash], simultaneousGiftForms: [sub] });
  const tool = buildStockValuationResult([it], "2024-01-20");
  return {
    inh8: validateUnlistedStockV2(it, { evaluationDateFallback: "2024-01-20" }),
    inhStep1: inhStep1(v2),
    gift8: validateStep(1, giftForm([it])),
    giftSim8: validateStep(3, simForm),
    zod: zodIssues(v2),
    giftZod: giftZodMessages(giftForm([it])),
    giftSimZod: giftSimZodMessages(simForm, sub),
    toolErrors: tool.errors.map((e) => e.message),
    toolItems: tool.items.length,
  };
}

const PASS = {
  inh8: null, inhStep1: [], gift8: null, giftSim8: null, zod: [], giftZod: [], giftSimZod: [], toolErrors: [], toolItems: 1,
};

describe("C1·C11 — 연결 없음(종전 레코드 포함)은 막지 않는다 · 이중 가산은 남은 한계(안내만)", () => {
  it("C1 연결 없음 + 대상 B: 전 경로 통과 · 엔진 마 1,800,000,000(기존 이중 가산)", () => {
    const v2 = withRows([B_TARGET], [row()]);
    expect(allLayers(v2)).toEqual(PASS);
    const r = evaluateUnlistedStockV2(v2);
    expect(r.netAssetTotal).toBe(1_800_000_000);
    expect(r.totalValuation).toBe(144_000_000);
  });

  it("C11 종전 레코드(키 없음) → 연결 없음 — ⑫ 파싱 결과에도 키가 생기지 않는다", () => {
    const v2 = withRows([B_TARGET], [row()]);
    expect("linkedHoldingId" in v2.netAssetValueRaw.evaluationDeltaRows![0]).toBe(false);
    const parsed = unlistedStockValuationV2Schema.parse(v2);
    expect(parsed.netAssetValueRaw.evaluationDeltaRows![0].linkedHoldingId).toBeUndefined();
  });
});

describe("C2 — 주입 대상에 연결: ⑧(상속·증여 본 건·동시증여) · ⑫(V2·증여·동시증여) · 도구 모두 같은 문구로 차단", () => {
  const v2 = withRows([B_TARGET], [row("b")]);

  it("🔑 ⑧ 상속·증여 본 건·동시증여 추가 건 = 같은 문구", () => {
    const l = allLayers(v2);
    expect(l.inh8).toBe(FE8);
    expect(l.inhStep1).toEqual([FE8]);
    expect(l.gift8).toBe(FE8);
    expect(l.giftSim8).toBe(`동시증여 건 1: ${FE8}`);
  });

  it("🔑 ⑫ issue — path …evaluationDeltaRows.0.linkedHoldingId · 본문 = ⑧ (V2·증여·동시증여 스키마)", () => {
    expect(zodIssues(v2)).toEqual([{ path: LINK_PATH, message: BODY }]);
    const l = allLayers(v2);
    expect(l.giftZod).toEqual([BODY]);
    expect(l.giftSimZod).toEqual([BODY]);
  });

  it("🔑 주식 평가 도구 — errors 1 · items 0", () => {
    const l = allLayers(v2);
    expect(l.toolErrors).toEqual([FE8]);
    expect(l.toolItems).toBe(0);
    expect(unlistedV2LinkedInjectionRowError(item(v2))).toBe(FE8);
  });

  it("연결 필드는 금액을 바꾸지 않는다 — 엔진 = C1(마 1,800,000,000) · 경고 추가 없음", () => {
    const linked = evaluateUnlistedStockV2(v2);
    const plain = evaluateUnlistedStockV2(withRows([B_TARGET], [row()]));
    expect(linked.netAssetTotal).toBe(1_800_000_000);
    expect(linked.totalValuation).toBe(plain.totalValuation);
    expect(linked.warnings).toEqual(plain.warnings);
  });

  it("연결을 해제하고 행을 지우면(주입만) 마 1,300,000,000 · 총평가액 104,000,000", () => {
    const r = evaluateUnlistedStockV2(makeV2([B_TARGET]));
    expect(r.crossHoldingReflection?.assetValuationDeltaInjection).toBe(500_000_000);
    expect(r.netAssetTotal).toBe(1_300_000_000);
    expect(r.totalValuation).toBe(104_000_000);
  });
});

describe("C3 — 주입 대상이 아닌 보유주식에 연결은 허용(사용자 행이 유일한 반영)", () => {
  it("C3a 10% 이하 보유(상대 남음)에 연결: 통과 · 주입 없음 · 마 1,300,000,000(행 5억만)", () => {
    const v2 = withRows([B_LE10], [row("b")]);
    expect(allLayers(v2)).toEqual(PASS);
    const r = evaluateUnlistedStockV2(v2);
    expect(r.crossHoldingReflection).toBeUndefined();
    expect(r.netAssetTotal).toBe(1_300_000_000);
  });

  it("C3b 10% 초과·상대 미입력에 연결: 통과 · 주입 없음 · 마 1,300,000,000(행 5억만)", () => {
    const v2 = withRows([B_NO_CP], [row("b")]);
    expect(allLayers(v2)).toEqual(PASS);
    const r = evaluateUnlistedStockV2(v2);
    expect(r.crossHoldingReflection).toBeUndefined();
    expect(r.netAssetTotal).toBe(1_300_000_000);
  });
});

describe("C4 — 삭제된 보유주식 id에 연결 = 연결 없음(읽는 쪽에서 무시 · 저장값은 보존)", () => {
  it("통과 · ⑫ 파싱 결과에 저장값이 남는다", () => {
    const v2 = withRows([B_TARGET], [row("deleted-id")]);
    expect(allLayers(v2)).toEqual(PASS);
    const parsed = unlistedStockValuationV2Schema.parse(v2);
    expect(parsed.netAssetValueRaw.evaluationDeltaRows![0].linkedHoldingId).toBe("deleted-id");
  });

  it("보유주식 목록 자체가 비었어도 같다", () => {
    expect(allLayers(withRows(undefined, [row("b")]))).toEqual(PASS);
  });

  it("빈 문자열 연결 = 연결 없음(⑫ min(1) 없음)", () => {
    expect(allLayers(withRows([B_TARGET], [row("")]))).toEqual(PASS);
  });
});

describe("C5 — 총액 모드는 식별 불가 → 막지 않는다(안내만)", () => {
  it("총액 5억 + 대상: 통과 · 마 1,800,000,000", () => {
    const v2 = makeV2([B_TARGET], { assetValuationDelta: 500_000_000 });
    expect(allLayers(v2)).toEqual(PASS);
    expect(evaluateUnlistedStockV2(v2).netAssetTotal).toBe(1_800_000_000);
  });
});

describe("C6·C10 — 판정은 금액이 아니라 엔진 술어", () => {
  it("C6 주입 0 대상(장부 50억 ≥ 보충적)에 연결도 차단 — 엔진 주입 0", () => {
    const v2 = withRows([B_ZERO_INJ], [row("b")]);
    const l = allLayers(v2);
    expect(l.inh8).toBe(FE8);
    expect(l.gift8).toBe(FE8);
    expect(l.zod).toEqual([{ path: LINK_PATH, message: BODY }]);
    expect(l.toolErrors).toEqual([FE8]);
    expect(evaluateUnlistedStockV2(v2).crossHoldingReflection?.assetValuationDeltaInjection).toBe(0);
  });

  it("C10 참 상호출자(a = 20,000) 대상에 연결도 차단", () => {
    const v2 = withRows([B_CROSS], [row("b")]);
    const l = allLayers(v2);
    expect(l.inh8).toBe(FE8);
    expect(l.giftSim8).toBe(`동시증여 건 1: ${FE8}`);
    expect(l.zod).toEqual([{ path: LINK_PATH, message: BODY }]);
    expect(l.toolItems).toBe(0);
  });
});

describe("C7 — 부채 행의 연결은 뜻이 없다(직접 API 포함 통과)", () => {
  it("부채 행에 대상 id: 통과", () => {
    const v2 = withRows([B_TARGET], [row("b", { category: "liability", accountName: "B법인 차입금" })]);
    expect(allLayers(v2)).toEqual(PASS);
  });
});

describe("C7b — 「자산 N번째 행」 순번은 자산 행만 센다(부채 행이 앞에 있어도)", () => {
  it("부채 1행 + 계정과목 빈 자산 행(대상 연결) → 「자산 1번째 행」", () => {
    const rows = [
      row(undefined, { rowId: "l1", category: "liability", accountName: "차입금" }),
      row("b", { rowId: "a1", accountName: "" }),
    ];
    const [c] = findLinkedInjectionConflicts(rows, [B_TARGET]);
    expect(c.rowIndex).toBe(1);
    expect(linkedInjectionConflictMessage(c)).toContain("평가차액 자산 행 「자산 1번째 행」에 연결한");
  });

  it("🔑 ⑫ issue path = 전체 배열 인덱스(부채 행이 앞이면 …evaluationDeltaRows.1) — 자산 순번(0)이 아니다", () => {
    const rows = [
      row(undefined, { rowId: "l1", category: "liability", accountName: "차입금" }),
      row("b", { rowId: "a1" }),
    ];
    expect(zodIssues(withRows([B_TARGET], rows))).toEqual([
      { path: "netAssetValueRaw.evaluationDeltaRows.1.linkedHoldingId", message: BODY },
    ]);
  });
});

describe("C13 — 간편평가 모드에 숨은 V2(④가 걷어 내 엔진·⑫ 미도달)는 연결 차단을 하지 않는다", () => {
  const hidden = (v2: UnlistedStockValuationInput): EstateItem =>
    ({
      ...item(v2),
      unlistedValuationMode: "simple",
      unlistedStockData: { totalShares: 100_000, ownedShares: 10_000 },
    }) as unknown as EstateItem;

  it("🔑 상속 ⑧·단계 1·증여 ⑧·도구 모두 연결 문구 없음 (정식으로 바꾸면 다시 막힌다)", () => {
    const v2 = withRows([B_TARGET], [row("b")]);
    const it0 = hidden(v2);
    expect(unlistedV2LinkedInjectionRowError(it0)).toBeNull();
    expect(validateUnlistedStockV2(it0, { evaluationDateFallback: "2024-01-20" })).toBeNull();
    expect(
      collectStepErrors(1, { ...INH_INITIAL_FORM, deathDate: "2024-01-20", stockItems: [it0] }),
    ).toEqual([]);
    expect(validateStep(1, giftForm([it0]))).toBeNull();
    expect(buildStockValuationResult([it0], "2024-01-20").errors).toEqual([]);
    // 같은 V2를 정식평가로 돌리면 차단
    expect(unlistedV2LinkedInjectionRowError({ ...it0, unlistedValuationMode: "formal" } as EstateItem)).toBe(FE8);
  });
});

describe("C8 — 대상 술어 = 엔진 appliedHoldings (상대 OFF·비율 ≤ 10%면 차단이 풀린다)", () => {
  it.each([
    ["상대 OFF", B_NO_CP],
    ["비율 ≤ 10%(상대 남음)", B_LE10],
  ])("%s → 연결 그대로 두어도 통과 · 엔진 주입 대상 아님", (_label, holding) => {
    const v2 = withRows([holding], [row("b")]);
    expect(validateUnlistedStockV2(item(v2))).toBeNull();
    expect(zodIssues(v2)).toEqual([]);
    expect(selectCrossHoldingInjectionTargets([holding])).toEqual([]);
    expect(evaluateUnlistedStockV2(v2).crossHoldingReflection?.appliedHoldings ?? []).toEqual([]);
  });

  it("충돌 행 = 엔진 appliedHoldings에 든 보유주식에 연결된 자산 행뿐(여러 보유·여러 행)", () => {
    const C: OtherUnlistedHolding = { ...B_TARGET, rowId: "c", issuerCorpName: "C법인", holdingShares: 5_000 };
    const holdings = [B_TARGET, C];
    const rows = [
      row(undefined, { rowId: "x", accountName: "매출채권" }),
      row("c", { rowId: "y", accountName: "C법인 주식" }),
      row("b", { rowId: "z", accountName: "" }),
    ];
    const v2 = withRows(holdings, rows);
    const applied = evaluateUnlistedStockV2(v2).crossHoldingReflection?.appliedHoldings.map((h) => h.rowId);
    expect(applied).toEqual(["b"]);
    const conflicts = findLinkedInjectionConflicts(rows, holdings);
    expect(conflicts.map((c) => c.rowIndex)).toEqual([2]);
    // 계정과목이 비면 「자산 N번째 행」
    expect(linkedInjectionConflictMessage(conflicts[0])).toContain("평가차액 자산 행 「자산 3번째 행」에 연결한 「B법인」");
    // (빈 계정과목은 ⑫ accountName min(1)도 따로 낸다 — 연결 issue만 본다)
    expect(zodIssues(v2).map((i) => i.path).filter((p) => p.endsWith("linkedHoldingId"))).toEqual([
      "netAssetValueRaw.evaluationDeltaRows.2.linkedHoldingId",
    ]);
  });
});

describe("C9 — 대상 발행법인명 공백: ⑧은 이름 검사에서 먼저 막고, ⑫ superRefine은 「발행법인 N」 대체 이름", () => {
  it("⑧ = 발행법인명 오류 · ⑫ = 이름 issue + 연결 issue(「발행법인 1」)", () => {
    const v2 = withRows([{ ...B_TARGET, issuerCorpName: "" }], [row("b")]);
    expect(validateUnlistedStockV2(item(v2))).toBe(
      `비상장주식 "A법인 주식" — 보유 다른 비상장주식 1번째 발행법인명이 비어 있습니다.`,
    );
    const issues = zodIssues(v2);
    expect(issues.some((i) => i.path === "otherUnlistedHoldings.0.issuerCorpName")).toBe(true);
    expect(issues.find((i) => i.path === LINK_PATH)?.message).toContain("연결한 「발행법인 1」 주식은");
  });
});

describe("C11·C12 — 복원 경로가 새 키를 지우지 않는다 · 이력 채움의 남은 연결은 무시", () => {
  it("C11 세션 복원(normalizeRestoredFormDates) — JSON 왕복 뒤에도 연결 키 보존 → ⑧ 차단 유지", () => {
    const v2 = withRows([B_TARGET], [row("b")]);
    const restored = normalizeRestoredFormDates(JSON.parse(JSON.stringify({ stockItems: [item(v2)] })));
    const it0 = restored.stockItems![0];
    expect(it0.unlistedStockValuationV2!.netAssetValueRaw.evaluationDeltaRows![0].linkedHoldingId).toBe("b");
    expect(validateUnlistedStockV2(it0)).toBe(FE8);
  });

  it("C12 이력 채움 — 행·연결은 복사, 보유주식은 복사 안 함 → 남은 연결은 «연결 없음»(통과)", () => {
    const src = withRows([B_TARGET], [row("b")]);
    const jsonV2 = JSON.parse(JSON.stringify(src));
    const record = {
      id: "r1", userId: "local-user", taxType: "inheritance", title: "이력",
      inputData: { estateItems: [{ id: "s1", category: "unlisted_stock", unlistedStockValuationV2: jsonV2 }] },
      resultData: {}, taxLawVersion: "2024-01-01", linkedCalculationId: null, clientId: null,
      createdAt: "2024-01-21T00:00:00.000Z", updatedAt: "2024-01-21T00:00:00.000Z",
    } as unknown as CalculationRecord;
    const { candidates } = filterUnlistedStockCandidates([record], null, undefined, []);
    expect(candidates).toHaveLength(1);
    const partial = candidateToUnlistedStockInput(candidates[0]);
    expect(partial.netAssetValueRaw?.evaluationDeltaRows?.[0].linkedHoldingId).toBe("b");
    expect("otherUnlistedHoldings" in partial).toBe(false);
    // 현재 카드에 다른 보유주식(새 rowId)만 있는 상태로 채움 = UnlistedStockV2Card.handleHistorySelect({...input, ...partial})
    const current = makeV2([{ ...B_TARGET, rowId: "new-b" }]);
    const filled = { ...current, ...partial } as UnlistedStockValuationInput;
    expect(allLayers(filled)).toEqual(PASS);
  });
});
